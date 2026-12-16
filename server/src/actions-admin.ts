import { defineAction, z } from "@hatch/space-sdk";
import { asc, eq } from "drizzle-orm";
import * as schema from "./schema";
import { deviceKeyArg, okResponse } from "./action-shared";
import { APP_LOG_KINDS, APP_LOG_LIMIT } from "./app-log";
import { deviceMetaKey, getDb, getDeviceMeta, getMeta, setMeta } from "./core";
import {
  AVATAR_LINK_KEY,
  GROUP_AUTO_DELETE_KEY,
  GROUP_RETENTION_DAY_OPTIONS,
  GROUP_RETENTION_DAYS_KEY,
  readGlobalPrefs,
  resetGroupRetentionSweep,
} from "./global-prefs";
import { collectQueueItems, cancelQueueItem } from "./queue";
import { diffEntryOut, parseRevisionDiff } from "./diff";
import type { DiffEntry } from "./diff";
import { registerFlavorHistory } from "./flavor-history";
import { REPLY_ENGINES, CLAUDE_MODELS, readReplyAiSettings, REPLY_ENGINE_KEY, CLAUDE_MODEL_KEY } from "./reply-ai";
import { scheduleOutSchema, scheduleToOut, scheduleInputSchema, validateScheduleInput, scheduleInputToValues, scheduleRowToInput } from "./schedule-io";
// アプリ全体のテーマカラー。保存値・応答・検証で共用する。
const THEME_COLORS = ["default", "light", "light2", "dark", "dark2"] as const;
type ThemeColor = (typeof THEME_COLORS)[number];
const THEME_COLOR_META_KEY = "pref_theme_color";

export const adminActions = {

  // ----------------------------------------------------- scheduling (v2.0 / B)

  listSchedules: defineAction({
    description: "スケジューリング（自動生成）の一覧を返します。各スケジュールの設定値と対象グループ名に加え、対象に選べるグループ（解散しておらず、なりきり設定が有効でないグループ）の一覧も、グループ一覧と同じ最終活動の新しい順で返します。",
    request: z.object({}),
    response: z.object({
      schedules: z.array(scheduleOutSchema),
      eligible_groups: z.array(z.object({ id: z.number(), name: z.string() })),
    }),
    async handler(ctx) {
      const db = getDb(ctx);
      const rows = await db.select().from(schema.schedules).orderBy(asc(schema.schedules.id));
      const groupRows = await db.select().from(schema.groups).orderBy(asc(schema.groups.id));
      const groupNameById = new Map(groupRows.map((g) => [g.id, g.name]));
      // 対象グループの選択肢は、グループ一覧と同じく最終活動の新しい順
      // （最終発言時刻の降順、同点はID昇順）に並べる。最終活動の定義も
      // 一覧側（homeStatsBulk）と同一: 全発言の最新 createdAt、発言が
      // 無ければグループ作成時刻。
      const msgTimes = await db
        .select({ groupId: schema.groupMessages.groupId, createdAt: schema.groupMessages.createdAt })
        .from(schema.groupMessages);
      const lastActivityByGroup = new Map<number, number>();
      for (const m of msgTimes) {
        const t = m.createdAt.getTime();
        const cur = lastActivityByGroup.get(m.groupId);
        if (cur === undefined || t > cur) lastActivityByGroup.set(m.groupId, t);
      }
      const eligible = groupRows
        .filter((g) => g.status === "active" && g.roleplayCharacterId == null)
        .map((g) => ({
          id: g.id,
          name: g.name,
          lastActivity: lastActivityByGroup.get(g.id) ?? g.createdAt.getTime(),
        }))
        .sort((a, b) => b.lastActivity - a.lastActivity || a.id - b.id)
        .map(({ id, name }) => ({ id, name }));
      return {
        schedules: rows.map((s) => scheduleToOut(s, s.targetGroupId != null ? (groupNameById.get(s.targetGroupId) ?? null) : null)),
        eligible_groups: eligible,
      };
    },
  }),

  createSchedule: defineAction({
    description: "自動生成のスケジュールを新規作成します。対象は既存グループ（なりきり設定が有効なグループは選べません）か、毎回新規チャット（カテゴリからランダム抽選。カテゴリ未指定の場合は全キャラから抽選）のどちらかです。新規チャット型では friendliness_level（全体の友好度 1〜5、既定 3）と tone_level（全体のトーン 1〜5、既定 3、友好度とは独立）を指定でき、作成されるグループへそのまま引き継がれます（メンバー別上書きはスケジュール側では決まらないため持ちません）。friendliness_random / tone_random=true のゲージは「ランダム」として保存され、発火してグループを作るたびに 1〜5 を振り直します（レベル側はランダム解除時に戻る固定値として保持されます）。「冒頭に議題を自動投稿」がオンの場合は、発火時に通常の冒頭生成の代わりに、「自動」ボタンと同じ議題の生成・投稿を行い、そこから掛け合いを始めます。",
    request: scheduleInputSchema,
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = getDb(ctx);
      await validateScheduleInput(db, args);
      const ins = await db
        .insert(schema.schedules)
        .values(scheduleInputToValues(args))
        .returning({ id: schema.schedules.id });
      // 新規チャット型で指定されたフレーバーは「新しく指定された」ものとして
      // フレーバー履歴へ登録する（すでに履歴にある同一内容は登録されない）。
      if (args.target_type === "new") await registerFlavorHistory(db, args.flavors);
      ctx.invalidateQueries();
      return { id: ins[0]!.id };
    },
  }),

  updateSchedule: defineAction({
    description: "自動生成のスケジュールの設定を保存します（名前・有効/無効・頻度・曜日・時刻・対象・カテゴリ・人数・ゲスト/モブ/ナレーション・冒頭に議題を自動投稿・フレーバー）。発火済みスロットの記録（last_fired_slot）と前回生成グループは保持されます。",
    request: scheduleInputSchema.extend({ id: z.number().int().positive() }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const db = getDb(ctx);
      const rows = await db.select().from(schema.schedules).where(eq(schema.schedules.id, args.id));
      if (!rows[0]) throw new Error("スケジュールが見つかりません");
      await validateScheduleInput(db, args);
      await db
        .update(schema.schedules)
        .set({ ...scheduleInputToValues(args), updatedAt: new Date() })
        .where(eq(schema.schedules.id, args.id));
      // 作成時と同様、新規チャット型で新しく指定されたフレーバーは履歴へ登録する。
      if (args.target_type === "new") await registerFlavorHistory(db, args.flavors);
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  deleteSchedule: defineAction({
    description: "自動生成のスケジュールを削除します。作成済みのグループや会話履歴には影響しません。",
    request: z.object({ id: z.number().int().positive() }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const db = getDb(ctx);
      await db.delete(schema.schedules).where(eq(schema.schedules.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  setScheduleEnabled: defineAction({
    description: "自動生成のスケジュールの有効/無効を切り替えます。有効化する時は、対象グループのなりきり設定などを再検証します。",
    request: z.object({ id: z.number().int().positive(), enabled: z.boolean() }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const db = getDb(ctx);
      const rows = await db.select().from(schema.schedules).where(eq(schema.schedules.id, args.id));
      const s = rows[0];
      if (!s) throw new Error("スケジュールが見つかりません");
      if (args.enabled) {
        await validateScheduleInput(db, { ...scheduleRowToInput(s), enabled: true });
      }
      await db
        .update(schema.schedules)
        .set({ enabled: args.enabled ? 1 : 0, updatedAt: new Date() })
        .where(eq(schema.schedules.id, s.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  // ----------------------------------------------------- app logs (v2.0 / D)

  listAppLogs: defineAction({
    description: "全体ログの見出し一覧を新しい順に最大500件返します（種別・見出し・時刻のみ。本文は getAppLogBody で個別に取得します）。kind を渡すと、その種別のログだけに絞り込みます（保持上限は全種別合算の最新500件で、絞り込みはその中から行います）。",
    request: z.object({
      kind: z.enum(APP_LOG_KINDS).optional(),
    }),
    response: z.object({
      logs: z.array(
        z.object({
          id: z.number(),
          kind: z.string(),
          title: z.string(),
          created_at: z.string(),
        }),
      ),
    }),
    async handler(ctx, args) {
      const db = getDb(ctx);
      const rows = await db
        .select({ id: schema.appLogs.id, kind: schema.appLogs.kind, title: schema.appLogs.title, createdAt: schema.appLogs.createdAt })
        .from(schema.appLogs)
        .orderBy(asc(schema.appLogs.id));
      const logs = [...rows]
        .reverse()
        .slice(0, APP_LOG_LIMIT)
        .filter((r) => args.kind === undefined || r.kind === args.kind)
        .map((r) => ({
          id: r.id,
          kind: r.kind,
          title: r.title,
          created_at: r.createdAt.toISOString(),
        }));
      return { logs };
    },
  }),

  exportAppLogs: defineAction({
    description: "全体ログの全件（保持上限の最新500件、新しい順）を見出しと本文つきで返します。全体ログ画面の「全てのログをファイルでダウンロード」が使い、クライアント側で1つのテキストファイルに整形して保存します。種別の絞り込みは行わず、保持している全てを返します。",
    request: z.object({}),
    response: z.object({
      logs: z.array(
        z.object({
          id: z.number(),
          kind: z.string(),
          title: z.string(),
          body: z.string(),
          created_at: z.string(),
        }),
      ),
    }),
    async handler(ctx) {
      const db = getDb(ctx);
      const rows = await db
        .select({ id: schema.appLogs.id, kind: schema.appLogs.kind, title: schema.appLogs.title, body: schema.appLogs.body, createdAt: schema.appLogs.createdAt })
        .from(schema.appLogs)
        .orderBy(asc(schema.appLogs.id));
      const logs = [...rows]
        .reverse()
        .slice(0, APP_LOG_LIMIT)
        .map((r) => ({
          id: r.id,
          kind: r.kind,
          title: r.title,
          body: r.body,
          created_at: r.createdAt.toISOString(),
        }));
      return { logs };
    },
  }),

  // ----------------------------------------------------- 生成待ちキュー（2026-12-02）

  listQueue: defineAction({
    description: "現在生成待ち（pending）・処理中（processing）・ログイン待ち（auth_wait）・制限待ち（rate_wait）のものを全種別まとめて古い順に返します。対象は返信生成（reply_requests）、レビュー見直し（reviews、自動レビュー含む）、再生成（regenerations の候補 seq>=1）、議題作成（meta の topic_pending）、小説生成（novel_work_items）の5種別です。各項目には種別・項目ID（id。topic では対象ID）・対象種別（target_kind）・対象の表示名・状態（pending / processing / auth_wait / rate_wait）・由来（manual / auto / schedule）・投入時刻・再開予定時刻（resume_at。制限待ちの時だけ入り、それ以外は空）が入ります。auth_wait はClaudeのログイン切れで失敗とせず保留している状態で、再ログイン後に自動で再開します。rate_wait はClaudeの使用量上限で失敗とせず保留している状態で、resume_at の時刻に自動で再開します。待ちが無ければ items は空です。",
    request: z.object({}),
    response: z.object({
      items: z.array(
        z.object({
          kind: z.enum(["reply", "review", "regen", "topic", "novel"]),
          id: z.number(),
          target_kind: z.string(),
          target_label: z.string(),
          detail: z.string(),
          status: z.enum(["pending", "processing", "auth_wait", "rate_wait"]),
          origin: z.enum(["manual", "auto", "schedule"]),
          created_at: z.string(),
          resume_at: z.string(),
        }),
      ),
    }),
    async handler(ctx) {
      const db = getDb(ctx);
      return { items: await collectQueueItems(db) };
    },
  }),

  cancelQueueItem: defineAction({
    description: "生成待ちキューの1項目を取りやめます（キュー画面の項目ごとのキャンセルボタン用）。kind と id（topic の場合は target_kind と対象ID）で項目を指定します。返信生成を取りやめた場合は「送信を取り消す」と同じ扱いで、対象の利用者発言を取り除いて本文を戻し下書きへ保存します（処理中だった場合は生成結果は破棄され反映されません）。レビュー・再生成・議題作成の取りやめは、その仕事を取りやめるだけで会話データには影響しません。既に終わっていた項目では cancelled=false を返します。",
    request: z.object({
      kind: z.enum(["reply", "review", "regen", "topic", "novel"]),
      id: z.number().int().positive(),
      target_kind: z.string().max(10),
    }),
    response: z.object({ cancelled: z.boolean() }),
    async handler(ctx, args) {
      const db = getDb(ctx);
      const cancelled = await cancelQueueItem(db, args);
      if (cancelled) ctx.invalidateQueries();
      return { cancelled };
    },
  }),

  cancelAllQueueItems: defineAction({
    description: "生成待ちキューの全項目を取りやめます（キュー画面の「全てキャンセル」ボタン用。確認は画面側で行います）。各項目の扱いは cancelQueueItem と同じです。取りやめた件数を返します。",
    request: z.object({}),
    response: z.object({ cancelled_count: z.number() }),
    async handler(ctx) {
      const db = getDb(ctx);
      const items = await collectQueueItems(db);
      let cancelled = 0;
      for (const it of items) {
        if (await cancelQueueItem(db, it)) cancelled++;
      }
      if (cancelled) ctx.invalidateQueries();
      return { cancelled_count: cancelled };
    },
  }),

  // ----------------------------------------------------- 全体設定（v2.1）

  getGlobalSettings: defineAction({
    description: "全体設定を返します。notify_reply は「返信が届いたらMuseに通知する」の ON/OFF です（既定は OFF）。Claudeのログイン切れによる生成失敗の通知は、この設定にかかわらず送られます。reply_engine は「返信を考えるAI」（claude = 分離Claude Code / muse = 見張り役のClaudeが自分で考える、未保存時の既定はこちら）で、全チャット・グループ共通です。claude_model は reply_engine が claude の時に使うモデル（sonnet = 既定 / opus / haiku / auto = モデルを指定せず Claude Code 側の既定の選択に任せる）です。レビューの見直し（手動・自動・再レビュー）も reply_engine / claude_model に従います。「自動」の議題作成は reply_engine の影響を受けません。theme_color はアプリ全体のテーマカラー（default = デフォルト（システムのライト／ダークに合わせ、ダーク側は dark と同じ色） / light = ライト / light2 = ライト2（薄クリーム色） / dark = ダーク / dark2 = ダーク2（紫系）、未保存時と、廃止した「システムに従う」が保存されている場合は default）で、デバイスごとに保持されます。device_key（端末側で作るデバイス識別子のハッシュ）を渡すとそのデバイスの値を返し、デバイス別の値が無い端末では従来の全体共通の値を返します。group_auto_delete_enabled は「古いグループチャットを自動削除」の ON/OFF（既定 OFF）、group_retention_days はその保持期間（7 / 30 / 60 / 90 / 180日、既定 90日）で、ON の時は最終活動（最後の発言時刻、発言が無ければ作成時刻）から保持期間を過ぎたグループが定期処理で削除されます（お気に入り・既存グループ型スケジュールの対象・生成待ち／生成中のグループは除外）。avatar_link_enabled は「アバター管理との連携」の ON/OFF（既定 OFF。ただし設定未保存でも既存データがある環境では従来どおり ON として明示保存され、既存の状態が維持されます）で、OFF の時は一括取り込み・カテゴリ反映の仲介を開始せず、受け口（importCharactersBulk）も拒否します（手動のJSON取り込みは OFF でも使えます）。",
    request: z.object({ device_key: deviceKeyArg }),
    response: z.object({
      notify_reply: z.boolean(),
      reply_engine: z.enum(REPLY_ENGINES),
      claude_model: z.enum(CLAUDE_MODELS),
      theme_color: z.enum(THEME_COLORS),
      group_auto_delete_enabled: z.boolean(),
      group_retention_days: z.union([z.literal(7), z.literal(30), z.literal(60), z.literal(90), z.literal(180)]),
      avatar_link_enabled: z.boolean(),
    }),
    async handler(ctx, args) {
      const db = getDb(ctx);
      const ai = await readReplyAiSettings(db);
      const themeRaw = await getDeviceMeta(db, THEME_COLOR_META_KEY, args.device_key);
      // 廃止した「システムに従う」（system）が保存されている場合は
      // デフォルトとして扱う（2026-12-12 利用者要望）。
      const themeColor: ThemeColor = (THEME_COLORS as readonly string[]).includes(themeRaw ?? "")
        ? (themeRaw as ThemeColor)
        : "default";
      const prefs = await readGlobalPrefs(db);
      return {
        notify_reply: (await getMeta(db, "pref_notify_reply")) === "1",
        reply_engine: ai.engine,
        claude_model: ai.model,
        theme_color: themeColor,
        group_auto_delete_enabled: prefs.groupAutoDeleteEnabled,
        group_retention_days: prefs.groupRetentionDays,
        avatar_link_enabled: prefs.avatarLinkEnabled,
      };
    },
  }),

  saveGlobalSettings: defineAction({
    description: "全体設定を保存します。notify_reply=true で、返信が届いた時にMuseへ通知メッセージを送るようになります。reply_engine / claude_model は「返信を考えるAI」の選択、theme_color はアプリ全体のテーマカラーの選択で、device_key で指定されたデバイス用として保存されます（他のデバイスには影響しません。device_key を省略すると全体共通の値として保存されます）。省略した項目は現在の値を維持します。group_auto_delete_enabled / group_retention_days（7 / 30 / 60 / 90 / 180）は古いグループの自動削除と保持期間、avatar_link_enabled はアバター管理との連携の ON/OFF です。自動削除まわりを変更すると、次の定期処理（signalAll）で即座に判定されます。",
    request: z.object({
      notify_reply: z.boolean(),
      reply_engine: z.enum(REPLY_ENGINES).optional(),
      claude_model: z.enum(CLAUDE_MODELS).optional(),
      theme_color: z.enum(THEME_COLORS).optional(),
      group_auto_delete_enabled: z.boolean().optional(),
      group_retention_days: z
        .union([z.literal(7), z.literal(30), z.literal(60), z.literal(90), z.literal(180)])
        .optional(),
      avatar_link_enabled: z.boolean().optional(),
      device_key: deviceKeyArg,
    }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const db = getDb(ctx);
      await setMeta(db, "pref_notify_reply", args.notify_reply ? "1" : "0");
      if (args.reply_engine !== undefined) await setMeta(db, REPLY_ENGINE_KEY, args.reply_engine);
      if (args.claude_model !== undefined) await setMeta(db, CLAUDE_MODEL_KEY, args.claude_model);
      if (args.theme_color !== undefined) {
        await setMeta(db, deviceMetaKey(THEME_COLOR_META_KEY, args.device_key), args.theme_color);
      }
      if (args.group_auto_delete_enabled !== undefined) {
        await setMeta(db, GROUP_AUTO_DELETE_KEY, args.group_auto_delete_enabled ? "1" : "0");
      }
      if (args.group_retention_days !== undefined) {
        // 選択肢外の値が保存されることはスキーマで防いでいるが、
        // 保存形式の正として選択肢に含まれることもここで確かめる。
        if ((GROUP_RETENTION_DAY_OPTIONS as readonly number[]).includes(args.group_retention_days)) {
          await setMeta(db, GROUP_RETENTION_DAYS_KEY, String(args.group_retention_days));
        }
      }
      if (args.group_auto_delete_enabled !== undefined || args.group_retention_days !== undefined) {
        await resetGroupRetentionSweep(db);
      }
      if (args.avatar_link_enabled !== undefined) {
        await setMeta(db, AVATAR_LINK_KEY, args.avatar_link_enabled ? "1" : "0");
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  getAppLogBody: defineAction({
    description: "全体ログ1件の本文を返します（一覧で見出しを開いた時に呼びます）。レビューによる設定適用のログでは、適用された改訂（項目ごとの変更前→変更後の差分と、変更前後の設定JSON全文）も review_revision としてあわせて返し、ログ側でもレビュー履歴と同等の内容（何の値が入ったか・差分）が見られるようにします。改訂と結び付かないログでは review_revision は null です。レビューに紐付くログでは、そのレビューに生記録（見直しAIへ送ったプロンプト全文と返ってきたレスポンス全文）が残っている場合（自動レビュー分）、review_record としてあわせて返します。記録が無いレビューのログでは review_record は null です。レビューへ紐付けられるログでは review_target（そのレビューのIDと状態）も返し、全体ログ側でもレビュー履歴と同じ再レビュー欄（再レビューの送信と「変更前に戻す」）を出せるようにします。紐付けられないログでは review_target は null です。",
    request: z.object({ id: z.number().int().positive() }),
    response: z.object({
      id: z.number(),
      kind: z.string(),
      title: z.string(),
      body: z.string(),
      created_at: z.string(),
      review_revision: z
        .object({
          id: z.number(),
          diff: z.array(diffEntryOut),
          before_json: z.string(),
          after_json: z.string(),
          reverted_at: z.string().nullable(),
        })
        .nullable(),
      review_record: z
        .object({
          prompt_text: z.string(),
          response_text: z.string(),
        })
        .nullable(),
      review_target: z
        .object({
          review_id: z.number(),
          status: z.string(),
        })
        .nullable(),
    }),
    async handler(ctx, args) {
      const db = getDb(ctx);
      const rows = await db.select().from(schema.appLogs).where(eq(schema.appLogs.id, args.id));
      const r = rows[0];
      if (!r) throw new Error("ログが見つかりません");
      // レビュー適用ログ → 改訂（差分・変更前後の値）の解決。
      // 新しいログは related が ("review", レビューID) で改訂へ直接引ける。
      // それ以前のログ（related が ("character", キャラID)）は、本文の
      // 「変更項目:」一覧と改訂の差分項目が完全一致し、記録時刻も近い
      // 改訂がちょうど1件だけある場合に限り、その改訂として扱う
      // （曖昧な場合は結び付けない）。
      let revisionRow: typeof schema.settingRevisions.$inferSelect | undefined;
      if (r.relatedType === "review" && r.relatedId != null) {
        const revRows = await db
          .select()
          .from(schema.settingRevisions)
          .where(eq(schema.settingRevisions.reviewId, r.relatedId));
        revisionRow = revRows[0];
      } else if (
        r.relatedType === "character" &&
        r.relatedId != null &&
        ((r.kind === "review" && r.title.endsWith("（適用）")) ||
          (r.kind === "settings" && r.body.startsWith("レビューの見直しで設定が自動適用されました。変更項目:")))
      ) {
        const m = /変更項目: ([^\n]+)/.exec(r.body);
        if (m) {
          const pathsText = m[1]!.trim();
          const candidates = await db
            .select()
            .from(schema.settingRevisions)
            .where(eq(schema.settingRevisions.characterId, r.relatedId));
          const matched = candidates.filter((cand) => {
            if (Math.abs(cand.createdAt.getTime() - r.createdAt.getTime()) > 120_000) return false;
            return parseRevisionDiff(cand).map((x) => x.path).join("、") === pathsText;
          });
          if (matched.length === 1) revisionRow = matched[0];
        }
      }
      let reviewRevision: {
        id: number;
        diff: DiffEntry[];
        before_json: string;
        after_json: string;
        reverted_at: string | null;
      } | null = null;
      if (revisionRow) {
        reviewRevision = {
          id: revisionRow.id,
          diff: parseRevisionDiff(revisionRow),
          before_json: revisionRow.beforeJson,
          after_json: revisionRow.afterJson,
          reverted_at: revisionRow.revertedAt ? revisionRow.revertedAt.toISOString() : null,
        };
      }
      // レビュー生記録の解決: レビューIDへ紐付くログでは、そのレビューに
      // 記録されているプロンプト／レスポンス（自動レビュー分）を、レビュー
      // 履歴と同じ形で返せるようにする。記録が無い（手動レビュー等）場合は
      // null のままにし、画面側も何も表示しない。
      let reviewRecord: { prompt_text: string; response_text: string } | null = null;
      if (r.relatedType === "review" && r.relatedId != null) {
        const reviewRows = await db
          .select({ promptText: schema.reviews.promptText, responseText: schema.reviews.responseText })
          .from(schema.reviews)
          .where(eq(schema.reviews.id, r.relatedId));
        const rr = reviewRows[0];
        if (rr && (rr.promptText || rr.responseText)) {
          reviewRecord = { prompt_text: rr.promptText, response_text: rr.responseText };
        }
      }
      // 再レビュー欄用の対象レビュー解決: レビューへ紐付くログ（結果ログ・
      // 適用に伴う設定変更ログ）では、そのレビューのIDと状態を返し、
      // 全体ログ側でもレビュー履歴と同じ再レビュー欄（変更前に戻す含む）を
      // 出せるようにする。紐付け以前の過去ログは、改訂が引けた場合に限り
      // その改訂のレビューを対象とする。
      let reviewTarget: { review_id: number; status: string } | null = null;
      const targetReviewId =
        r.relatedType === "review" && r.relatedId != null ? r.relatedId : (revisionRow?.reviewId ?? null);
      if (targetReviewId != null) {
        const trows = await db
          .select({ id: schema.reviews.id, status: schema.reviews.status })
          .from(schema.reviews)
          .where(eq(schema.reviews.id, targetReviewId));
        const tr = trows[0];
        if (tr) reviewTarget = { review_id: tr.id, status: tr.status };
      }
      return {
        id: r.id,
        kind: r.kind,
        title: r.title,
        body: r.body,
        created_at: r.createdAt.toISOString(),
        review_revision: reviewRevision,
        review_record: reviewRecord,
        review_target: reviewTarget,
      };
    },
  }),
};
