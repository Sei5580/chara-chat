import { defineAction, z } from "@hatch/space-sdk";
import { privileged } from "@space/privileged";
import { asc, eq, sql } from "drizzle-orm";
import * as schema from "./schema";
import { avatarLinkKickResponse, avatarReceiverInfoResponse, okResponse, runRequestImport, imageFailureOutSchema, cleanupExpiredImageUploads, IMAGE_UPLOAD_TTL_MS } from "./action-shared";
import { addAppLog } from "./app-log";
import { kickCategoryPush, readCategoryPushStatus, writeCategoryPushStatus } from "./category-push";
import { getDb, strVal, getCharacterOrThrow } from "./core";
import {
  assertAvatarLinkEnabled,
  avatarLinkDisabledResult,
  avatarLinkStartedResult,
  isAvatarLinkEnabled,
} from "./global-prefs";
import type { AvatarLinkKickResult } from "./global-prefs";
import type { CharacterRow } from "./core";
import { sha256Hex, IMAGE_FETCH_MAX_BYTES, validImageMime } from "./images-fetch";
import { importOneProfile, profileImageUrl, profileImageThumbBase64, listImageFetchFailures, clearImageFetchFailure, saveCharacterImageBlob, replaceCharacterImage } from "./import-profile";
import type { ImportImageStatus } from "./import-profile";
import { readImportStatus, writeImportStatus } from "./import-status";
import { allCategoryRows, categoryIdsByCharacter, categoryNamePath } from "./state-builders";
export const importActions = {

  importCharacter: defineAction({
    description: "avatar-profile v1.0 の書き出しJSON（＋任意で画像base64）からキャラクターを取り込みます。既存キャラの照合はプロファイルIDで行い、IDで見つからない場合はプロファイルの name と完全一致する既存キャラを更新対象とし、そのキャラのプロファイルIDを新しいIDへ付け替えます（取り込み元でIDが作り直されても重複登録されません）。更新時は設定を上書きし（画像は渡された場合のみ差し替え、渡されなければ既存の画像を保持します）、会話履歴・参加グループは保持します。カテゴリは、JSONに共通形式の categories（名前パスの配列の配列）がある場合だけ、その内容で置き換えます（パスを辿って同名・同親のカテゴリを再利用し、無い階層は自動作成して一番深いカテゴリへ割り当て、祖先除外の正規化を適用）。categories が無いJSONではカテゴリを変更しません。batch_id を渡すと、一括取り込み全体の設定変更ログが1件に集約されます。",
    request: z.object({
      json: z.string().min(1).max(2_000_000),
      image_url: z.string().max(2000).optional(),
      image_base64: z.string().max(8_000_000).optional(),
      image_mime: z.string().max(100).optional(),
      batch_id: z.string().trim().min(1).max(100).optional(),
    }),
    response: z.object({ id: z.number(), name: z.string(), display_name: z.string(), is_new: z.boolean(), has_image: z.boolean() }),
    // 画像取得の内部アドレス遮断で、取得先ホスト名の名前解決（privileged）を使う。
    privileged: [privileged.resolveHostAddresses],
    async handler(ctx, args) {
      const db = getDb(ctx);
      // 実体は共通処理 importOneProfile（importCharactersBulk と共用）。
      const { result } = await importOneProfile(ctx, db, {
        json: args.json,
        imageUrl: args.image_url,
        imageBase64: args.image_base64,
        batchId: args.batch_id,
      });
      ctx.invalidateQueries();
      return result;
    },
  }),

  // 一括転送（ローカル改善: 上流リポジトリには無い。次回 pull で競合したら
  // マージ/破棄を利用者に聞くこと）: アバター総合管理の exportAllProfiles の
  // 各エントリ（プロファイルID・更新日時・本体JSON）をまとめて受け取り、
  // 差分判定と取り込みをサーバ側で一括処理する。従来の「仲介が1件ずつ
  // 読んで1件ずつ書く」手順はこの一括手順に置き換えた（importCharacter
  // 自体は互換のため残す）。
  importCharactersBulk: defineAction({
    description: "アバター総合管理の exportAllProfiles の結果（プロファイルID・名前・更新日時・本体JSONの配列）を一括で受け取り、差分判定と取り込みをサーバ側でまとめて行います。既存キャラとの照合は importCharacter と同じ規則（プロファイルID優先、無ければ名前の完全一致で更新対象としIDを付け替え）。記録済みの source_updated_at とエントリの updated_at が一致するもの（および記録の方が新しいもの）はスキップし、新規・変更されたものだけを取り込みます（設定の上書き、画像はプロファイル内の参照からサーバ側で直接取得＋完全性チェック、壊れた画像は保存しない・既存の正常な画像は消さない、会話履歴・参加グループは保持、カテゴリはプロファイルの categories（名前パス）があればその内容で置き換え・無ければ変更しない、source_updated_at を記録）。代表画像オブジェクトに thumb_base64 が含まれている場合は、サーバ側で画像を取得できない時の受け口として使います（通常の画像と同じ検証を通ったものだけ保存）。画像を取得できなかったキャラは理由コードつきで失敗記録に残ります（getImageFetchFailures で参照可能）。応答には追加・更新・スキップ・失敗の件数と、項目ごとの結果に加え、項目ごとの image_status（updated / unchanged / failed_kept_existing / failed）と image_failed_count を常に含みます。1件の失敗で全体は止めず、その項目だけ failed として理由を返します。全体設定でアバター管理との連携が OFF の時は、連携無効のエラーで拒否し何も取り込みません（手動のJSON取り込み importCharacter は OFF でも使えます）。",
    request: z.object({
      entries: z
        .array(
          z.object({
            id: z.string().trim().min(1).max(200),
            name: z.string().max(500).default(""),
            updated_at: z.string().trim().min(1).max(100),
            profile: z.record(z.string(), z.unknown()),
          }),
        )
        .min(1)
        .max(500),
      batch_id: z.string().trim().min(1).max(100).optional(),
    }),
    response: z.object({
      added: z.number(),
      updated: z.number(),
      skipped: z.number(),
      failed: z.number(),
      image_failed_count: z.number(),
      results: z.array(
        z.object({
          profile_id: z.string(),
          name: z.string(),
          status: z.enum(["added", "updated", "skipped", "failed"]),
          character_id: z.number().nullable(),
          reason: z.string(),
          image_status: z.enum(["updated", "unchanged", "failed_kept_existing", "failed"]),
        }),
      ),
    }),
    // 画像取得の内部アドレス遮断で、取得先ホスト名の名前解決（privileged）を使う。
    privileged: [privileged.resolveHostAddresses],
    async handler(ctx, args) {
      const db = getDb(ctx);
      // アバター管理との連携が OFF の時は受け口自体を閉じる（2026-12-16）。
      await assertAvatarLinkEnabled(db);
      const batchId = args.batch_id ?? `import-${Date.now()}`;
      // 照合用の既存キャラ一覧（ID照合・名前照合・差分判定に使う）。
      const allChars = await db.select().from(schema.characters);
      const byProfileId = new Map<string, CharacterRow>();
      const byName = new Map<string, CharacterRow>();
      for (const c of [...allChars].sort((a, b) => a.id - b.id)) {
        if (c.sourceProfileId && !byProfileId.has(c.sourceProfileId)) byProfileId.set(c.sourceProfileId, c);
        if (!byName.has(c.name)) byName.set(c.name, c);
      }
      type BulkResult = { profile_id: string; name: string; status: "added" | "updated" | "skipped" | "failed"; character_id: number | null; reason: string; image_status: ImportImageStatus };
      const results: BulkResult[] = [];
      let added = 0;
      let updated = 0;
      let skipped = 0;
      let failed = 0;
      for (const entry of args.entries) {
        const entryName = entry.name || (typeof entry.profile["name"] === "string" ? (entry.profile["name"] as string) : "");
        try {
          // 差分判定: プロファイルIDで一致する既存キャラがいて、記録済みの
          // source_updated_at があり、エントリの updated_at がそれより
          // 新しくなければスキップ（従来の仲介側の差分判定と同じ規則）。
          // IDで見つからず名前だけで一致する場合は、IDの付け替えを伴う
          // 更新として取り込む（importCharacter の照合規則どおり）。
          const matchedById = byProfileId.get(entry.id) ?? null;
          if (
            matchedById &&
            matchedById.sourceUpdatedAt != null &&
            !(entry.updated_at > matchedById.sourceUpdatedAt)
          ) {
            skipped++;
            results.push({ profile_id: entry.id, name: matchedById.name, status: "skipped", character_id: matchedById.id, reason: "", image_status: "unchanged" });
            continue;
          }
          // 照合はこのマップで完結させる（B-3）: importOneProfile と同じ規則
          // （ID優先、無ければ名前の完全一致で最小IDの行）で既存行を確定し、
          // 照合済みとして渡すことで、取り込み側の DB 再照合を無くす。名前は
          // importOneProfile が profileToParts で導出する値（trim 済み、空なら
          // 「名称なし」）と一致させる。bulk のマップは ID 昇順に走査して
          // 最初の行だけを保持するため、名前照合の「最小IDが正」とも一致する。
          const matchName = strVal(entry.profile["name"]).trim() || "名称なし";
          const matched = matchedById ?? byName.get(matchName) ?? null;
          // 本体JSONへ ID と更新日時をエントリ側の値で確実に載せる
          // （source_profile_id / source_updated_at の記録を差分判定の
          // キーと一致させるため）。
          const profile: Record<string, unknown> = { ...entry.profile, id: entry.id, updated_at: entry.updated_at };
          const json = JSON.stringify(profile);
          const { result, row, imageStatus } = await importOneProfile(ctx, db, {
            json,
            imageUrl: profileImageUrl(profile),
            thumbBase64: profileImageThumbBase64(profile),
            batchId,
            existing: matched,
          });
          if (result.is_new) {
            added++;
            results.push({ profile_id: entry.id, name: result.name, status: "added", character_id: result.id, reason: "", image_status: imageStatus });
          } else {
            updated++;
            results.push({ profile_id: entry.id, name: result.name, status: "updated", character_id: result.id, reason: "", image_status: imageStatus });
          }
          // 同一バッチ内で後続エントリが同じキャラを再照合しても壊れない
          // よう、照合マップへ反映しておく（取り込み後の行は importOneProfile
          // の戻り値をそのまま使う）。
          if (row.sourceProfileId) byProfileId.set(row.sourceProfileId, row);
          byName.set(row.name, row);
        } catch (e) {
          failed++;
          results.push({
            profile_id: entry.id,
            name: entryName,
            status: "failed",
            character_id: null,
            reason: e instanceof Error ? e.message : String(e),
            image_status: "failed",
          });
        }
      }
      const image_failed_count = results.filter((r) => r.image_status === "failed" || r.image_status === "failed_kept_existing").length;
      ctx.invalidateQueries();
      return { added, updated, skipped, failed, image_failed_count, results };
    },
  }),

  // アバター連携の自己紹介（ローカル改善: 上流リポジトリには無い）。
  // 連携先の発見を slug やアプリIDのような環境特有の値に依存させないため、
  // 受け口の特徴（プロトコル名・形式・送信先アクション名）を固定の値で返す。
  // importCharactersBulk / getImportStates / getImportStatus は外部アプリとの
  // 連携の約束事として、名前と引数・応答の形を変えないこと。
  getAvatarReceiverInfo: defineAction({
    description: "アバター連携の自己紹介: このアプリが avatar-profile 形式のプロファイル受け口であることを、プロトコル名・形式・送信先アクション名で返します（読み取り専用、引数なし）。連携側はこの特徴で受け口を発見します。link_enabled は全体設定「アバター管理との連携」の有効・無効で、false の時はこの受け口が無効です（importCharactersBulk は拒否され、requestImport 等も仲介を開始しません）。",
    request: z.object({}),
    response: avatarReceiverInfoResponse,
    async handler(ctx): Promise<z.infer<typeof avatarReceiverInfoResponse>> {
      const db = getDb(ctx);
      return {
        protocol: "avatar-profile-receiver",
        protocol_version: 1,
        format: "avatar-profile",
        format_version: "1.0",
        push_action: "importCharactersBulk",
        states_action: "getImportStates",
        status_action: "getImportStatus",
        link_enabled: await isAvatarLinkEnabled(db),
      };
    },
  }),

  getImportStates: defineAction({
    description: "差分取り込みの突き合わせ用に、取り込み済みキャラの取り込み元プロファイルID・名前・取り込み時点の元プロファイル更新日時だけを軽く返します。source_updated_at が null のキャラは未記録（旧取り込み分）で、変更ありとして扱います。",
    request: z.object({}),
    response: z.object({
      states: z.array(
        z.object({
          source_profile_id: z.string(),
          name: z.string(),
          source_updated_at: z.string().nullable(),
        }),
      ),
    }),
    async handler(ctx) {
      const db = getDb(ctx);
      const rows = await db
        .select({
          sourceProfileId: schema.characters.sourceProfileId,
          name: schema.characters.name,
          sourceUpdatedAt: schema.characters.sourceUpdatedAt,
        })
        .from(schema.characters);
      return {
        states: rows
          .filter((r) => r.sourceProfileId)
          .map((r) => ({
            source_profile_id: r.sourceProfileId as string,
            name: r.name,
            source_updated_at: r.sourceUpdatedAt,
          })),
      };
    },
  }),

  kickInitialImport: defineAction({
    description: "互換用エイリアス: requestImport と同じ実体へ委譲します（アバター総合管理アプリの現在のプロファイルを一括取り込みする仲介タスクを起動します）。全体設定でアバター管理との連携が OFF の時は仲介を開始せず、started=false・avatar_link_enabled=false の結果を返します。",
    request: z.object({}),
    response: avatarLinkKickResponse,
    // 仲介手順文の slug 解決（環境変数化）に privileged を使う。
    privileged: [privileged.resolveMediatorPaths],
    async handler(ctx): Promise<AvatarLinkKickResult> {
      return runRequestImport(ctx);
    },
  }),

  requestImport: defineAction({
    description: "アバター総合管理アプリから最新のプロファイルを再取り込みする仲介タスクを起動します。全体設定でアバター管理との連携が OFF の時は仲介を開始せず、started=false・avatar_link_enabled=false の結果を返します（開始した時は started=true）。",
    request: z.object({}),
    response: avatarLinkKickResponse,
    // 仲介手順文の slug 解決（環境変数化）に privileged を使う。
    privileged: [privileged.resolveMediatorPaths],
    async handler(ctx): Promise<AvatarLinkKickResult> {
      return runRequestImport(ctx);
    },
  }),

  getImportStatus: defineAction({
    description: "一括取り込みの状態を返します（idle / running / done / failed、開始・終了時刻、追加・更新・スキップ件数などを含む報告文）。running のまま20分を超えた場合は時間切れとして failed に確定させて返します。未解消の画像取得の失敗記録（image_failures）も常に含みます。",
    request: z.object({}),
    response: z.object({
      state: z.enum(["idle", "running", "done", "failed"]),
      started_at: z.string().nullable(),
      finished_at: z.string().nullable(),
      note: z.string(),
      image_failures: z.array(imageFailureOutSchema),
    }),
    async handler(ctx) {
      const db = getDb(ctx);
      const base = await readImportStatus(db);
      const image_failures = await listImageFetchFailures(db);
      return { ...base, image_failures };
    },
  }),

  getImageFetchFailures: defineAction({
    description: "画像取得の失敗記録のうち、未解消の一覧を返します（キャラ・取り込み元プロファイルID・URL・理由コード・詳細・二段目の対応メモ）。画像の付け直しが成功したキャラの記録は自動で解消され、ここには残りません。",
    request: z.object({}),
    response: z.object({ failures: z.array(imageFailureOutSchema) }),
    async handler(ctx) {
      const db = getDb(ctx);
      return { failures: await listImageFetchFailures(db) };
    },
  }),

  reportImageFetchFailure: defineAction({
    description: "画像の二段目（付け直しの試行）の結果を、失敗記録の stage2_notes へ追記します。失敗記録が無いキャラでは何もしません（recorded=false）。",
    request: z.object({
      character_id: z.number().int().positive(),
      note: z.string().trim().min(1).max(2000),
    }),
    response: z.object({ ok: z.literal(true), recorded: z.boolean() }),
    async handler(ctx, args): Promise<{ ok: true; recorded: boolean }> {
      const db = getDb(ctx);
      const rows = await db
        .select()
        .from(schema.imageFetchFailures)
        .where(eq(schema.imageFetchFailures.characterId, args.character_id));
      const row = rows[0];
      if (!row) return { ok: true, recorded: false };
      const notes = row.stage2Notes ? `${row.stage2Notes}\n${args.note}` : args.note;
      await db
        .update(schema.imageFetchFailures)
        .set({ stage2Notes: notes, updatedAt: new Date() })
        .where(eq(schema.imageFetchFailures.characterId, args.character_id));
      return { ok: true, recorded: true };
    },
  }),

  // 検証つき分割転送（PR #12 取り込み）: 大きな画像を base64 文字列の
  // チャンク列で受け取り、全体の sha256 照合と画像検証を通した場合だけ
  // キャラの画像を差し替える。begin → append（チャンクごと）→ commit の
  // 3段で、現在画像と同一なら begin の時点で already_current を返す。
  beginImageUpload: defineAction({
    description: "検証つき分割転送の開始: 送りたい画像の total_chars（base64文字列の総文字数）・total_sha256（画像バイト列のsha256）・chunk_count・mime を受けます。現在の画像の sha256 が total_sha256 と一致すれば already_current=true を返しステージングは作りません（失敗記録が残っていれば解消します）。それ以外はステージングを作成して upload_id を返します（同じキャラ・同じ内容の未期限ステージングがあれば再利用し、期限を24時間へ延長します）。",
    request: z.object({
      character_id: z.number().int().positive(),
      total_chars: z.number().int().positive().max(12_000_000),
      total_sha256: z.string().regex(/^[0-9a-f]{64}$/),
      chunk_count: z.number().int().positive().max(2000),
      mime: z.string().trim().min(1).max(100),
    }),
    response: z.object({ already_current: z.boolean(), upload_id: z.number().nullable() }),
    async handler(ctx, args) {
      const db = getDb(ctx);
      await cleanupExpiredImageUploads(db);
      const c = await getCharacterOrThrow(db, args.character_id);
      // 現在の画像の sha256: 記録があればそれを使い、未記録の既存キャラは
      // 現在の画像 blob から計算して記録する（blob の etag がバイト列の
      // sha256 そのもの）。
      let currentSha = c.imageSha256;
      if (!currentSha && c.imageBlobKey) {
        const head = await ctx.blobs.head(c.imageBlobKey).catch(() => null);
        if (head?.etag) {
          currentSha = head.etag;
          await db.update(schema.characters).set({ imageSha256: currentSha }).where(eq(schema.characters.id, c.id));
        }
      }
      if (currentSha && currentSha === args.total_sha256) {
        await clearImageFetchFailure(db, c.id);
        return { already_current: true, upload_id: null };
      }
      const stagings = await db.select().from(schema.imageUploads).where(eq(schema.imageUploads.characterId, c.id));
      const reusable = stagings.find(
        (s) => s.totalChars === args.total_chars && s.totalSha256 === args.total_sha256 && s.chunkCount === args.chunk_count,
      );
      if (reusable) {
        await db
          .update(schema.imageUploads)
          .set({ expiresAt: new Date(Date.now() + IMAGE_UPLOAD_TTL_MS) })
          .where(eq(schema.imageUploads.id, reusable.id));
        return { already_current: false, upload_id: reusable.id };
      }
      // 新しいステージングを作る時は、そのキャラの他の未期限ステージングを削除する。
      if (stagings.length > 0) {
        await db.delete(schema.imageUploads).where(eq(schema.imageUploads.characterId, c.id));
      }
      const ins = await db
        .insert(schema.imageUploads)
        .values({
          characterId: c.id,
          totalChars: args.total_chars,
          totalSha256: args.total_sha256,
          chunkCount: args.chunk_count,
          mime: args.mime,
          chunks: "{}",
          expiresAt: new Date(Date.now() + IMAGE_UPLOAD_TTL_MS),
        })
        .returning({ id: schema.imageUploads.id });
      return { already_current: false, upload_id: ins[0]!.id };
    },
  }),

  appendImageChunk: defineAction({
    description: "分割転送のチャンクを1つ受け取ります。data 文字列そのものの sha256 が chunk_sha256 と一致すれば保存して ok=true を返し、不一致なら保存せず mismatch=true を返します（そのチャンクだけ再送してください）。受領済み合計が total_chars を超える場合はエラーで拒否します。",
    request: z.object({
      upload_id: z.number().int().positive(),
      index: z.number().int().min(0),
      data: z.string().min(1).max(2_000_000),
      chunk_sha256: z.string().regex(/^[0-9a-f]{64}$/),
    }),
    response: z.object({ ok: z.boolean(), mismatch: z.boolean() }),
    async handler(ctx, args) {
      const db = getDb(ctx);
      const rows = await db.select().from(schema.imageUploads).where(eq(schema.imageUploads.id, args.upload_id));
      const up = rows[0];
      if (!up) throw new Error("ステージングが見つかりません（期限切れで削除された可能性があります）");
      if (up.expiresAt.getTime() <= Date.now()) {
        await db.delete(schema.imageUploads).where(eq(schema.imageUploads.id, up.id));
        throw new Error("ステージングの期限が切れています。beginImageUpload からやり直してください");
      }
      if (args.index >= up.chunkCount) throw new Error("チャンクの index が範囲外です");
      const digest = await sha256Hex(args.data);
      if (digest !== args.chunk_sha256) return { ok: false, mismatch: true };
      // chunks への書き込みは json_set の1文で原子的に行う（読み取って
      // 書き戻す方式だと、並行した append が互いを上書きして受領済み
      // チャンクが消える）。受領済み合計が total_chars を超える場合は
      // 同じ文の WHERE で弾き、書き込まない（エラーで拒否）。
      const path = `$."${args.index}"`;
      await db.run(sql`
        UPDATE image_uploads
        SET chunks = json_set(chunks, ${path}, ${args.data})
        WHERE id = ${up.id}
          AND (SELECT COALESCE(SUM(LENGTH(value)), 0) FROM json_each(chunks) WHERE CAST(key AS INTEGER) != ${args.index}) + ${args.data.length} <= total_chars
      `);
      const after = await db
        .select({ chunks: schema.imageUploads.chunks })
        .from(schema.imageUploads)
        .where(eq(schema.imageUploads.id, up.id));
      let saved = false;
      try {
        const parsed = JSON.parse(after[0]?.chunks ?? "{}") as Record<string, string>;
        saved = parsed[String(args.index)] === args.data;
      } catch {
        saved = false;
      }
      if (!saved) throw new Error("受領済みチャンクの合計が total_chars を超えました");
      return { ok: true, mismatch: false };
    },
  }),

  getImageUploadStatus: defineAction({
    description: "分割転送のステージングの受領状況を返します（received / missing の index 一覧と chunk_count）。",
    request: z.object({ upload_id: z.number().int().positive() }),
    response: z.object({
      received: z.array(z.number()),
      missing: z.array(z.number()),
      chunk_count: z.number(),
    }),
    async handler(ctx, args) {
      const db = getDb(ctx);
      await cleanupExpiredImageUploads(db);
      const rows = await db.select().from(schema.imageUploads).where(eq(schema.imageUploads.id, args.upload_id));
      const up = rows[0];
      if (!up) throw new Error("ステージングが見つかりません（期限切れで削除された可能性があります）");
      let chunks: Record<string, string> = {};
      try {
        const parsed = JSON.parse(up.chunks) as unknown;
        if (parsed && typeof parsed === "object") chunks = parsed as Record<string, string>;
      } catch {
        chunks = {};
      }
      const received: number[] = [];
      const missing: number[] = [];
      for (let i = 0; i < up.chunkCount; i++) {
        if (typeof chunks[String(i)] === "string") received.push(i);
        else missing.push(i);
      }
      return { received, missing, chunk_count: up.chunkCount };
    },
  }),

  commitImageUpload: defineAction({
    description: "分割転送の確定: 全チャンクを連結・復号し、全体の sha256 を照合し、画像検証を通った場合だけキャラの画像を原子的に差し替えます。欠落がある場合は reason=missing_chunks（ステージングは残ります）、ハッシュ不一致は reason=hash_mismatch、画像として不正なら reason=invalid_image を返し、いずれも既存画像は保持します（hash_mismatch と invalid_image ではステージングも削除します）。成功時はステージングを削除し ok=true・image_status=updated を返し、画像取得の失敗記録があれば解消します。",
    request: z.object({ upload_id: z.number().int().positive() }),
    response: z.object({
      ok: z.boolean(),
      reason: z.string(),
      image_status: z.enum(["updated"]).nullable(),
    }),
    async handler(ctx, args) {
      const db = getDb(ctx);
      await cleanupExpiredImageUploads(db);
      const rows = await db.select().from(schema.imageUploads).where(eq(schema.imageUploads.id, args.upload_id));
      const up = rows[0];
      if (!up) throw new Error("ステージングが見つかりません（期限切れで削除された可能性があります）");
      const c = await getCharacterOrThrow(db, up.characterId);
      let chunks: Record<string, string> = {};
      try {
        const parsed = JSON.parse(up.chunks) as unknown;
        if (parsed && typeof parsed === "object") chunks = parsed as Record<string, string>;
      } catch {
        chunks = {};
      }
      const parts: string[] = [];
      for (let i = 0; i < up.chunkCount; i++) {
        const part = chunks[String(i)];
        if (typeof part !== "string") return { ok: false, reason: "missing_chunks", image_status: null };
        parts.push(part);
      }
      const bytes = new Uint8Array(Buffer.from(parts.join(""), "base64"));
      const digest = await sha256Hex(bytes);
      if (digest !== up.totalSha256) {
        await db.delete(schema.imageUploads).where(eq(schema.imageUploads.id, up.id));
        return { ok: false, reason: "hash_mismatch", image_status: null };
      }
      const mime = bytes.length > 0 && bytes.length <= IMAGE_FETCH_MAX_BYTES ? validImageMime(bytes) : null;
      if (!mime) {
        await db.delete(schema.imageUploads).where(eq(schema.imageUploads.id, up.id));
        return { ok: false, reason: "invalid_image", image_status: null };
      }
      const key = await saveCharacterImageBlob(ctx, c.sourceProfileId, bytes, mime);
      await replaceCharacterImage(ctx, db, c, key, digest);
      await db.delete(schema.imageUploads).where(eq(schema.imageUploads.id, up.id));
      await addAppLog(db, "import", `キャラ画像を更新: ${c.displayName}`, "検証つき分割転送（commitImageUpload）で画像を差し替えました。", "character", c.id);
      ctx.invalidateQueries();
      return { ok: true, reason: "", image_status: "updated" as const };
    },
  }),

  reportImportResult: defineAction({
    description: "一括取り込み仲介用: 取り込みの完了・失敗を記録します。note には追加・更新・スキップの件数を必ず含めてください。記録された状態は getImportStatus で取得でき、ホームのバナーとキャラ追加シートに表示されます。",
    request: z.object({
      ok: z.boolean(),
      note: z.string().trim().max(2000).default(""),
    }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const db = getDb(ctx);
      await writeImportStatus(db, args.ok ? "done" : "failed", args.note);
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  listCharacterCategoryAssignments: defineAction({
    description: "カテゴリのアバター管理への反映用: カテゴリが1つ以上割り当てられている全キャラについて、名前（name）と現在のカテゴリ割り当てを共通JSON形式の categories（名前パスの配列の配列、直接付けた一番深いカテゴリだけ）で返します。カテゴリ未割り当てのキャラは含みません。読み取り専用です。",
    request: z.object({}),
    response: z.object({
      assignments: z.array(
        z.object({
          name: z.string(),
          categories: z.array(z.array(z.string())),
        }),
      ),
    }),
    async handler(ctx) {
      const db = getDb(ctx);
      const chars = await db.select().from(schema.characters).orderBy(asc(schema.characters.id));
      const catRows = await allCategoryRows(db);
      const catMap = await categoryIdsByCharacter(db);
      const assignments: { name: string; categories: string[][] }[] = [];
      for (const c of chars) {
        const ids = catMap.get(c.id) ?? [];
        if (ids.length === 0) continue;
        assignments.push({ name: c.name, categories: ids.map((id) => categoryNamePath(catRows, id)) });
      }
      return { assignments };
    },
  }),

  requestCategoryPush: defineAction({
    description: "キャラクターチャット側で登録されているカテゴリ割り当てを、アバター総合管理アプリの同名プロファイルへ適用する仲介タスクを起動します（名前パスの解決と割り当て置き換えは仲介がアバター管理側の既存アクションで行います）。反映中は二重起動しません。全体設定でアバター管理との連携が OFF の時は仲介を開始せず、started=false・avatar_link_enabled=false の結果を返します（開始した時は started=true）。",
    request: z.object({}),
    response: avatarLinkKickResponse,
    // 仲介手順文の slug 解決（環境変数化）に privileged を使う。
    privileged: [privileged.resolveMediatorPaths],
    async handler(ctx): Promise<AvatarLinkKickResult> {
      const db = getDb(ctx);
      if (!(await isAvatarLinkEnabled(db))) return avatarLinkDisabledResult();
      await kickCategoryPush(ctx, db);
      ctx.invalidateQueries();
      return avatarLinkStartedResult();
    },
  }),

  getCategoryPushStatus: defineAction({
    description: "カテゴリのアバター管理への反映の状態を返します（idle / running / done / failed、開始・終了時刻、適用・スキップ件数などを含む報告文）。running のまま20分を超えた場合は時間切れとして failed に確定させて返します。",
    request: z.object({}),
    response: z.object({
      state: z.enum(["idle", "running", "done", "failed"]),
      started_at: z.string().nullable(),
      finished_at: z.string().nullable(),
      note: z.string(),
    }),
    async handler(ctx) {
      const db = getDb(ctx);
      return readCategoryPushStatus(db);
    },
  }),

  reportCategoryPushResult: defineAction({
    description: "カテゴリ反映の仲介用: 反映の完了・失敗を記録します。note には適用したプロファイル数・スキップしたキャラ数・新規作成したカテゴリ数を必ず含めてください。記録された状態は getCategoryPushStatus で取得でき、キャラ追加シートに表示されます。",
    request: z.object({
      ok: z.boolean(),
      note: z.string().trim().max(2000).default(""),
    }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const db = getDb(ctx);
      await writeCategoryPushStatus(db, args.ok ? "done" : "failed", args.note);
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),
};
