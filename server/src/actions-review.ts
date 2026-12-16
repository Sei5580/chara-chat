import { defineAction, z } from "@hatch/space-sdk";
import { and, asc, eq, inArray } from "drizzle-orm";
import * as schema from "./schema";
import { okResponse } from "./action-shared";
import { addAppLog } from "./app-log";
import { getDb, getCharacterOrThrow, findCharacter } from "./core";
import { parseAvatarProfile } from "./profile";
import { sweepReviewTimeouts, reviewHistoryEntryOut, reviewHistoryEntry, applyProfileToCharacter } from "./reviews";
import { runSignalAll } from "./signal";
export const reviewActions = {

  submitReview: defineAction({
    description: "レビューを登録します: キャラの発言（1対1またはグループ）を指定し、グッド／バッドの評価とあわせて保存します。バッドは従来通り設定と異なっている点の指摘（必須）を保存し、見直し処理の開始は signalAll と同一の共通経路（runSignalAll）を通します（設計書 v1.5）。グッドは良かった理由（feedback、必須: プルダウンのプリセット文言か「自分で入力」の自由記入）を記録するだけで設定の見直しは行わず、レビューは status=good で即完了し、見直しの対象にはなりません（2026-12-04）。",
    request: z.object({
      target_kind: z.enum(["chat", "group"]),
      target_id: z.number().int().positive(),
      message_id: z.number().int().positive(),
      // グッド／バッドの二択（2026-12-04）: 送信前に利用者が選ぶ評価。
      verdict: z.enum(["good", "bad"]),
      // バッドでは改善点の指摘、グッドでは良かった理由。どちらも必須で、
      // ハンドラで検証する（グッドの理由は後から集計できるよう必ず残す）。
      feedback: z.string().trim().max(2000),
    }),
    response: z.object({ review_id: z.number() }),
    async handler(ctx, args) {
      const db = getDb(ctx);
      await sweepReviewTimeouts(db);
      if (args.verdict === "bad" && !args.feedback) {
        throw new Error("指摘を入力してください。");
      }
      if (args.verdict === "good" && !args.feedback) {
        throw new Error("良かった理由を選んでください。");
      }
      let characterId: number;
      let messageBody: string;
      if (args.target_kind === "chat") {
        const rows = await db.select().from(schema.messages).where(eq(schema.messages.id, args.message_id));
        const m = rows[0];
        if (!m || m.characterId !== args.target_id || m.speaker !== "character") {
          throw new Error("レビュー対象の発言が見つかりません（キャラクターの発言だけが対象です）");
        }
        characterId = m.characterId;
        messageBody = m.body;
      } else {
        const rows = await db.select().from(schema.groupMessages).where(eq(schema.groupMessages.id, args.message_id));
        const m = rows[0];
        if (!m || m.groupId !== args.target_id || m.kind !== "character" || m.characterId == null) {
          throw new Error("レビュー対象の発言が見つかりません（キャラクターの発言だけが対象です）");
        }
        characterId = m.characterId;
        messageBody = m.body;
      }
      const crows = await db.select().from(schema.characters).where(eq(schema.characters.id, characterId));
      if (!crows[0]) throw new Error("対象のキャラクターが見つかりません");
      const isGood = args.verdict === "good";
      const ins = await db
        .insert(schema.reviews)
        .values({
          characterId,
          targetKind: args.target_kind,
          targetId: args.target_id,
          messageId: args.message_id,
          messageBody,
          feedback: args.feedback,
          verdict: args.verdict,
          // グッドは記録専用: 見直しを走らせないため pending にはせず、
          // 登録時点で完了状態（good）にする。バッドは従来通り pending。
          status: isGood ? "good" : "pending",
          ...(isGood ? { finishedAt: new Date() } : {}),
        })
        .returning({ id: schema.reviews.id });
      // 全体ログ（設計書 v2.0 / D）: レビューの登録を、グッド／バッドの
      // 区別が分かる形で記録する。
      await addAppLog(
        db,
        "review",
        isGood ? `レビュー登録（グッド）: ${crows[0].displayName}` : `レビュー登録（バッド）: ${crows[0].displayName}`,
        isGood
          ? `対象の発言: ${messageBody}\n評価: グッド（設定の見直しは行いません）${args.feedback ? `\n良かった点: ${args.feedback}` : "\n良かった点: （記入なし）"}`
          : `対象の発言: ${messageBody}\n評価: バッド\n指摘: ${args.feedback}`,
        "character",
        characterId,
      );
      ctx.invalidateQueries();
      if (!isGood) {
        // 見直しの開始も signalAll と同一の共通経路を通す（未処理レビューが走査対象）。
        // グッドは見直しの対象が無いため起動しない。
        await runSignalAll(ctx, db);
      }
      return { review_id: ins[0]!.id };
    },
  }),

  submitSettingsReview: defineAction({
    description: "設定全体へのレビューを登録します: 特定の発言ではなく、キャラクターの設定全体に対する指摘を保存します。見直し・差分記録・自動適用・取り消しは通常のレビューと同一の流れで処理されます。",
    request: z.object({
      character_id: z.number().int().positive(),
      feedback: z.string().trim().min(1).max(2000),
    }),
    response: z.object({ review_id: z.number() }),
    async handler(ctx, args) {
      const db = getDb(ctx);
      await sweepReviewTimeouts(db);
      const crows = await db.select().from(schema.characters).where(eq(schema.characters.id, args.character_id));
      const c = crows[0];
      if (!c) throw new Error("対象のキャラクターが見つかりません");
      const ins = await db
        .insert(schema.reviews)
        .values({
          characterId: c.id,
          targetKind: "settings",
          // 設定全体レビューでは対象はキャラ自身。発言は無いため messageId は null、
          // messageBody は空（履歴表示側は target_kind で見分ける）。
          targetId: c.id,
          messageId: null,
          messageBody: "",
          feedback: args.feedback,
          status: "pending",
        })
        .returning({ id: schema.reviews.id });
      await addAppLog(
        db,
        "review",
        `レビュー登録: ${c.displayName}`,
        `対象: 設定全体\n指摘: ${args.feedback}`,
        "character",
        c.id,
      );
      ctx.invalidateQueries();
      // 見直しの開始も signalAll と同一の共通経路を通す（未処理レビューが走査対象）。
      await runSignalAll(ctx, db);
      return { review_id: ins[0]!.id };
    },
  }),

  submitReReview: defineAction({
    description: "再レビューを登録します: 終了したレビュー（変更あり・変更なし）を親として、そのレビューの結果に対する再見直しの要望を保存します。見直しの材料は親レビューのレスポンス・改訂の意図・変更内容・対象の発言（あれば）だけで、その他のチャット履歴は渡しません。見直し・差分記録・自動適用・取り消しは通常のレビューと同一の流れで処理されます。",
    request: z.object({
      review_id: z.number().int().positive(),
      feedback: z.string().trim().min(1).max(2000),
    }),
    response: z.object({ review_id: z.number() }),
    async handler(ctx, args) {
      const db = getDb(ctx);
      await sweepReviewTimeouts(db);
      const prows = await db.select().from(schema.reviews).where(eq(schema.reviews.id, args.review_id));
      const parent = prows[0];
      if (!parent) throw new Error("再レビューの元になるレビューが見つかりません");
      if (parent.status !== "done" && parent.status !== "no_change") {
        throw new Error("再レビューは、見直しが終わったレビュー（変更あり・変更なし）に対してだけ行えます");
      }
      const crows = await db.select().from(schema.characters).where(eq(schema.characters.id, parent.characterId));
      const c = crows[0];
      if (!c) throw new Error("対象のキャラクターが見つかりません");
      const ins = await db
        .insert(schema.reviews)
        .values({
          characterId: parent.characterId,
          reviewKind: "rereview",
          parentReviewId: parent.id,
          // 対象は親レビューと同一（発言の複写も引き継ぐ）。材料の組み立ては
          // getReviewWorkItems が親レビューから行う。
          targetKind: parent.targetKind,
          targetId: parent.targetId,
          messageId: parent.messageId,
          messageBody: parent.messageBody,
          batchText: parent.batchText,
          feedback: args.feedback,
          status: "pending",
        })
        .returning({ id: schema.reviews.id });
      await addAppLog(
        db,
        "review",
        `再レビュー登録: ${c.displayName}`,
        `元のレビュー: #${parent.id}（${parent.status === "done" ? "変更あり" : "変更なし"}）\n要望: ${args.feedback}`,
        "character",
        c.id,
      );
      ctx.invalidateQueries();
      // 見直しの開始も signalAll と同一の共通経路を通す（未処理レビューが走査対象）。
      await runSignalAll(ctx, db);
      return { review_id: ins[0]!.id };
    },
  }),

  getReviewHistory: defineAction({
    description: "キャラクターごとのレビュー履歴を新しい順に返します（種別・対象発言の抜粋・指摘・状態・改訂の意図・差分・変更前後の設定JSON全文・取り消し状態つき）。各エントリにはグッド／バッドの区別（verdict。手動の発言レビューだけが good / bad を持ち、それ以外は空）も含まれます。グッドのレビューは status=good で、設定の見直し・改訂は行われていません。intent は見直し生成が出力した改訂の意図（変更なしの場合は変更しなかった理由）で、この機能より前のレビューでは空です。target_kind が settings のものは特定の発言ではなく設定全体へのレビューで、message_body は空です。review_kind が auto のものは自動レビューで、対象は batch_text（その回に送られた利用者のメッセージの複写）です。review_kind が rereview のものは再レビューで、parent_review_id が元のレビューを指します。自動レビューと再レビューには生記録として prompt_text（見直しAIへ送ったプロンプト全文）と response_text（返ってきたレスポンス全文）も含まれます（手動レビュー・設定全体レビューでは常に空）。自動適用と履歴からの取り消しは手動レビューと同じ扱いです。",
    request: z.object({ character_id: z.number().int().positive() }),
    response: z.object({
      character: z.object({ id: z.number(), name: z.string(), display_name: z.string() }),
      reviews: z.array(reviewHistoryEntryOut),
    }),
    async handler(ctx, args) {
      const db = getDb(ctx);
      await sweepReviewTimeouts(db);
      const c = await getCharacterOrThrow(db, args.character_id);
      const rows = await db
        .select()
        .from(schema.reviews)
        .where(eq(schema.reviews.characterId, c.id))
        .orderBy(asc(schema.reviews.id));
      const revRows = await db
        .select()
        .from(schema.settingRevisions)
        .where(eq(schema.settingRevisions.characterId, c.id));
      const revByReview = new Map(revRows.map((r) => [r.reviewId, r]));
      const reviews = [...rows].reverse().map((r) => reviewHistoryEntry(r, revByReview.get(r.id), c.displayName));
      return { character: { id: c.id, name: c.name, display_name: c.displayName }, reviews };
    },
  }),

  getConversationReviewHistory: defineAction({
    description: "会話（1対1チャットまたはグループ）に対するレビュー履歴を新しい順に返します。その会話の発言を対象にしたレビューと、その会話で走った自動レビュー・再レビューが対象で、キャラをまたいで返します（character_name つき）。設定全体へのレビューは含みません。各エントリには対象の発言のID（message_id。対象の発言が無いレビューでは null）が含まれ、会話画面では対象の発言ごとに絞り込んで表示します。",
    request: z.object({
      target_kind: z.enum(["chat", "group"]),
      target_id: z.number().int().positive(),
    }),
    response: z.object({
      reviews: z.array(reviewHistoryEntryOut),
    }),
    async handler(ctx, args) {
      const db = getDb(ctx);
      await sweepReviewTimeouts(db);
      const rows = await db
        .select()
        .from(schema.reviews)
        .where(and(eq(schema.reviews.targetKind, args.target_kind), eq(schema.reviews.targetId, args.target_id)))
        .orderBy(asc(schema.reviews.id));
      if (!rows.length) return { reviews: [] };
      const charIds = [...new Set(rows.map((r) => r.characterId))];
      const chars = await db.select().from(schema.characters).where(inArray(schema.characters.id, charIds));
      const nameById = new Map(chars.map((c) => [c.id, c.displayName]));
      const revRows = await db
        .select()
        .from(schema.settingRevisions)
        .where(inArray(schema.settingRevisions.characterId, charIds));
      const revByReview = new Map(revRows.map((r) => [r.reviewId, r]));
      const reviews = [...rows]
        .reverse()
        .map((r) => reviewHistoryEntry(r, revByReview.get(r.id), nameById.get(r.characterId) ?? "（削除済みのキャラクター）"));
      return { reviews };
    },
  }),

  revertRevision: defineAction({
    description: "適用済みの設定改訂を取り消します: その改訂の変更前JSONでキャラクター設定を上書きして戻し、取り消した事実を履歴に残します（設計書 v1.5）。",
    request: z.object({ revision_id: z.number().int().positive() }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const db = getDb(ctx);
      const rows = await db.select().from(schema.settingRevisions).where(eq(schema.settingRevisions.id, args.revision_id));
      const rev = rows[0];
      if (!rev) throw new Error("改訂が見つかりません");
      if (rev.revertedAt) throw new Error("この改訂はすでに取り消し済みです");
      const c = await findCharacter(db, rev.characterId);
      if (!c) throw new Error("キャラクターが見つかりません");
      try {
        JSON.parse(rev.beforeJson);
      } catch {
        throw new Error("変更前の設定JSONを読み取れませんでした");
      }
      const profile = parseAvatarProfile(rev.beforeJson);
      // 形式検証は従来通り profileToParts（applyProfileToCharacter 内）でも行われる。
      if (!profile) throw new Error("avatar-profile 形式ではないJSONです（アバター総合管理アプリの書き出しを使ってください）");
      await applyProfileToCharacter(db, c, profile, rev.beforeJson);
      await db
        .update(schema.settingRevisions)
        .set({ revertedAt: new Date() })
        .where(eq(schema.settingRevisions.id, rev.id));
      await addAppLog(db, "settings", `キャラ設定を変更: ${c.displayName}`, "レビューによる設定改訂を取り消し、変更前の設定に戻しました。", "character", c.id);
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),
};
