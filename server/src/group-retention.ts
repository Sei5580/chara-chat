import { and, eq, inArray, sql } from "drizzle-orm";
import * as schema from "./schema";
import { addAppLog } from "./app-log";
import { getMeta, setMeta } from "./core";
import type { Db } from "./core";
import { GROUP_RETENTION_LAST_SWEEP_KEY, readGlobalPrefs } from "./global-prefs";

// 古いグループチャットの自動削除（2026-12-16 追加）。
// 全体設定で ON にした時だけ、保持期間（7 / 30 / 60 / 90 / 180日）を過ぎた
// グループを削除する。既定は OFF で、OFF の間は何も消えない。
// 判定基準は最終活動時刻（最後の発言時刻。発言が無いグループは作成時刻）。
// 次のグループは保持期間を過ぎていても削除しない:
// - お気に入りのグループ
// - 既存グループ型スケジュールの対象になっているグループ
//   （有効・無効を問わない。スケジュールの対象を勝手に消さないため）
// - 生成待ち／生成中のグループ（返信リクエスト・再生成が
//   pending / processing / auth_wait / rate_wait のもの、議題の準備中・
//   ログイン待ち・制限待ちのもの）
// 実行は signalAll の共通経路（runSignalAll）に相乗りし、走査は最大で
// 6時間に1回へ間引く（保持期間の単位が日のため十分。全体設定で
// 自動削除まわりを変更した時は間引きをリセットし、次の signalAll で
// 即座に判定する）。削除した場合は全体ログへ、消したグループ名とID・
// 最終活動時刻の一覧を1件にまとめて記録する。

const SWEEP_INTERVAL_MS = 6 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const ACTIVE_STATUSES = ["pending", "processing", "auth_wait", "rate_wait"] as const;

type GroupCandidate = {
  id: number;
  name: string;
  isFavorite: number;
  createdAt: Date;
};

/**
 * 削除対象の選定（純関数。検証で直接使えるよう分離する）。
 * lastActivityByGroup に無いグループは作成時刻を最終活動とする。
 */
export function selectExpiredGroups(args: {
  groups: GroupCandidate[];
  lastActivityByGroup: Map<number, number>;
  scheduleTargetGroupIds: Set<number>;
  busyGroupIds: Set<number>;
  retentionDays: number;
  nowMs: number;
}): { group: GroupCandidate; lastActivityMs: number }[] {
  const cutoff = args.nowMs - args.retentionDays * DAY_MS;
  const expired: { group: GroupCandidate; lastActivityMs: number }[] = [];
  for (const g of args.groups) {
    if (g.isFavorite === 1) continue;
    if (args.scheduleTargetGroupIds.has(g.id)) continue;
    if (args.busyGroupIds.has(g.id)) continue;
    const lastActivityMs = args.lastActivityByGroup.get(g.id) ?? g.createdAt.getTime();
    if (lastActivityMs < cutoff) expired.push({ group: g, lastActivityMs });
  }
  return expired;
}

/** 議題の準備中・ログイン待ち・制限待ちのグループID集合（meta の印から）。 */
async function topicBusyGroupIds(db: Db): Promise<Set<number>> {
  const rows = await db
    .select({ key: schema.meta.key, value: schema.meta.value })
    .from(schema.meta)
    .where(
      sql`(${schema.meta.key} LIKE 'topic_pending:group:%'
        OR ${schema.meta.key} LIKE 'topic_auth_wait:group:%'
        OR ${schema.meta.key} LIKE 'topic_rate_wait:group:%')
        AND ${schema.meta.value} != ''`,
    );
  const ids = new Set<number>();
  for (const r of rows) {
    const m = /^topic_(?:pending|auth_wait|rate_wait):group:(\d+)$/.exec(r.key);
    if (m) ids.add(Number(m[1]));
  }
  return ids;
}

/**
 * 保持期間を過ぎたグループを削除し、削除件数を返す。
 * 自動削除が OFF の時と、前回走査から6時間経っていない時は何もしない。
 * nowMs は検証用に差し替え可能（通常は現在時刻）。
 */
export async function sweepExpiredGroups(db: Db, nowMs: number = Date.now()): Promise<number> {
  const prefs = await readGlobalPrefs(db);
  if (!prefs.groupAutoDeleteEnabled) return 0;
  const lastSweep = Number((await getMeta(db, GROUP_RETENTION_LAST_SWEEP_KEY)) || "0");
  if (Number.isFinite(lastSweep) && lastSweep > 0 && nowMs - lastSweep < SWEEP_INTERVAL_MS) return 0;
  await setMeta(db, GROUP_RETENTION_LAST_SWEEP_KEY, String(nowMs));

  const groupRows = await db
    .select({
      id: schema.groups.id,
      name: schema.groups.name,
      isFavorite: schema.groups.isFavorite,
      createdAt: schema.groups.createdAt,
    })
    .from(schema.groups);
  if (groupRows.length === 0) return 0;

  const [scheduleRows, requestRows, regenRows, topicBusy, lastActivityRows] = await Promise.all([
    db
      .select({ targetGroupId: schema.schedules.targetGroupId })
      .from(schema.schedules)
      .where(eq(schema.schedules.targetType, "existing")),
    db
      .select({ targetId: schema.replyRequests.targetId })
      .from(schema.replyRequests)
      .where(
        and(
          eq(schema.replyRequests.targetKind, "group"),
          inArray(schema.replyRequests.status, [...ACTIVE_STATUSES]),
        ),
      ),
    db
      .select({ targetId: schema.regenerations.targetId })
      .from(schema.regenerations)
      .where(
        and(
          eq(schema.regenerations.targetKind, "group"),
          inArray(schema.regenerations.status, [...ACTIVE_STATUSES]),
        ),
      ),
    topicBusyGroupIds(db),
    db
      .select({
        groupId: schema.groupMessages.groupId,
        lastAt: sql<number | null>`max(${schema.groupMessages.createdAt})`,
      })
      .from(schema.groupMessages)
      .groupBy(schema.groupMessages.groupId),
  ]);

  const scheduleTargetGroupIds = new Set<number>();
  for (const s of scheduleRows) {
    if (s.targetGroupId != null) scheduleTargetGroupIds.add(s.targetGroupId);
  }
  const busyGroupIds = new Set<number>(topicBusy);
  for (const r of requestRows) busyGroupIds.add(r.targetId);
  for (const r of regenRows) busyGroupIds.add(r.targetId);
  const lastActivityByGroup = new Map<number, number>();
  for (const r of lastActivityRows) {
    if (r.lastAt != null) lastActivityByGroup.set(r.groupId, Number(r.lastAt));
  }

  const expired = selectExpiredGroups({
    groups: groupRows,
    lastActivityByGroup,
    scheduleTargetGroupIds,
    busyGroupIds,
    retentionDays: prefs.groupRetentionDays,
    nowMs,
  });
  if (expired.length === 0) return 0;

  for (const { group } of expired) {
    // 手動のグループ削除（deleteGroup）と同じ消え方にする。
    await db.delete(schema.groupMessages).where(eq(schema.groupMessages.groupId, group.id));
    await db.delete(schema.groupMembers).where(eq(schema.groupMembers.groupId, group.id));
    await db
      .delete(schema.replyRequests)
      .where(and(eq(schema.replyRequests.targetKind, "group"), eq(schema.replyRequests.targetId, group.id)));
    await db
      .delete(schema.drafts)
      .where(and(eq(schema.drafts.targetKind, "group"), eq(schema.drafts.targetId, group.id)));
    // 議題・失敗通知の meta の印も残さない（同じIDのグループが将来
    // 作り直されることは無いが、孤児の印を溜めないため）。
    await db
      .delete(schema.meta)
      .where(
        inArray(schema.meta.key, [
          `topic_pending:group:${group.id}`,
          `topic_auto:group:${group.id}`,
          `topic_claimed:group:${group.id}`,
          `topic_kicks:group:${group.id}`,
          `topic_last_kick:group:${group.id}`,
          `topic_failed_at:group:${group.id}`,
          `topic_auth_wait:group:${group.id}`,
          `topic_rate_wait:group:${group.id}`,
          `topic_schedule_id:group:${group.id}`,
          `topic_schedule_unrelated:group:${group.id}`,
          `topic_schedule_request:group:${group.id}`,
          `fail_ack:group:${group.id}`,
        ]),
      );
    await db.delete(schema.groups).where(eq(schema.groups.id, group.id));
  }

  const lines = expired.map(
    ({ group, lastActivityMs }) =>
      `- 「${group.name}」（ID: ${group.id}、最終活動: ${new Date(lastActivityMs).toISOString()}）`,
  );
  await addAppLog(
    db,
    "settings",
    `古いグループを自動削除（${expired.length}件）`,
    `保持期間（${prefs.groupRetentionDays}日）を過ぎたグループチャットを自動削除しました。お気に入り・スケジュールの対象・生成待ち／生成中のグループは対象外です。\n${lines.join("\n")}`,
  );
  return expired.length;
}
