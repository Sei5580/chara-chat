import type { Ctx } from "@hatch/space-sdk";
import { and, asc, eq, sql } from "drizzle-orm";
import * as schema from "./schema";
import { addAppLog } from "./app-log";
import type { Db } from "./core";
import { sweepTimeouts, sweepStalePending, releaseAuthHeldRequestsAndReviews, releaseRateHeldRequestsAndReviews } from "./failures";
import { kickMediator } from "./mediator";
import { sweepRegenTimeouts, releaseAuthHeldRegenerations, releaseRateHeldRegenerations } from "./regen";
import { activeRequest, clearDraft, latestRequest } from "./requests";
import { sweepReviewTimeouts } from "./reviews";
import { evaluateSchedules } from "./scheduling";
import { sweepExpiredGroups } from "./group-retention";
import { chatUnreplied, groupUnreplied } from "./state-builders";
import { sweepStaleTopics, scanAutoTopics, releaseAuthHeldTopics, releaseRateHeldTopics } from "./topics";
import { handleWorkFailure, kickWriting, unfinishedWork, releaseDueRateHeldNovelWork, appendNovelWorkLog } from "./novel";
import { NOVEL_TIMEOUT_MS, PENDING_STALE_MS, PENDING_MAX_KICKS } from "./core";


/**
 * 発言の保存直後に呼ぶ自動返信の開始処理（v1.4）。
 * 既存の pending があれば upto_seq を最新発言まで進めて統合し、
 * processing 中なら次の pending を作成し、それ以外は新規に pending を作る。
 * 作成・統合したリクエストIDを返す（仲介の起動ヒント用）。
 */
async function ensureAutoRequest(db: Db, kind: "chat" | "group", targetId: number): Promise<number> {
  const un = kind === "chat" ? await chatUnreplied(db, targetId) : await groupUnreplied(db, targetId);
  const active = await activeRequest(db, kind, targetId);
  if (active && (active.status === "auth_wait" || active.status === "rate_wait")) {
    // ログイン切れ保留中・使用量上限の制限待ち中のリクエストには、新しい
    // 発言分を統合して保留のままにする（別建ての pending を作ると、保留と
    // 並行して生成が試行されてしまうため）。再開後にまとめて返信が生成される。
    if (un.lastUserSeq > active.uptoSeq) {
      await db.update(schema.replyRequests).set({ uptoSeq: un.lastUserSeq }).where(eq(schema.replyRequests.id, active.id));
    }
    return active.id;
  }
  if (active && active.status === "pending") {
    if (un.lastUserSeq > active.uptoSeq) {
      await db.update(schema.replyRequests).set({ uptoSeq: un.lastUserSeq }).where(eq(schema.replyRequests.id, active.id));
    }
    return active.id;
  }
  const ins = await db
    .insert(schema.replyRequests)
    .values({ targetKind: kind, targetId, uptoSeq: un.lastUserSeq, status: "pending" })
    .returning({ id: schema.replyRequests.id });
  return ins[0]!.id;
}

/**
 * 投稿の保存直後の共通後処理（1対1／グループ／議題で同一の末尾一式）:
 * 戻し下書きの消去→利用者送信ログ→自動リクエストの確保→合図実行。
 * ログが不要な経路（議題の投稿）では log を渡さない。作成・統合した
 * リクエストIDを返す。
 * 送信はレビューモードの ON/OFF に関係なく常に同じ扱いである（レビュー
 * モード中の自動レビューは 2026-12-03 に廃止。送信で自動レビューが
 * 登録されることは無い）。
 */
export async function finishPost(
  ctx: Ctx,
  db: Db,
  kind: "chat" | "group",
  targetId: number,
  log?: { title: string; body: string; relatedType: string; relatedId: number },
): Promise<number> {
  await clearDraft(db, kind, targetId);
  if (log) await addAppLog(db, "user_send", log.title, log.body, log.relatedType, log.relatedId);
  const requestId = await ensureAutoRequest(db, kind, targetId);
  ctx.invalidateQueries();
  // 生成の開始は signalAll と同一の共通経路（runSignalAll）を通す（v1.4.1）。
  // 投稿対象については ensureAutoRequest が直前に pending を確保済みなので、
  // その情報を渡して runSignalAll 内での再判定（未返信判定＋有効リクエスト
  // 取得のやり直し）を省略する（冗長性レビュー B-2）。
  await runSignalAll(ctx, db, { kind, targetId, requestId });
  return requestId;
}

/** 投稿の保存直後の後処理のうち、リクエスト作成を含まない前段（下書き消去＋送信ログ）。
 * なりきり発言への返信のように、リクエストの作り方が通常と異なる経路で使う。 */
export async function recordUserPost(
  db: Db,
  kind: "chat" | "group",
  targetId: number,
  log: { title: string; body: string; relatedType: string; relatedId: number },
) {
  await clearDraft(db, kind, targetId);
  await addAppLog(db, "user_send", log.title, log.body, log.relatedType, log.relatedId);
}

/**
 * 生成開始の共通経路（v1.4.1）。signalAll アクションの本体であり、postMessage /
 * postGroupPrompt も発言保存後にこの関数を呼ぶ。本番で signalAll 経由の起動だけが
 * 機能した事象への対策として、発言系アクションは独自のキック経路を持たず、
 * 必ずこの経路（未返信のある全対象の走査 → リクエスト作成・統合 → 仲介起動）を
 * 通すことで、起動の仕組みを signalAll と完全に同一にする。
 * failed のまま新着発言が無い対象と、生成中・解散済みは除く。
 *
 * ensured（冗長性レビュー B-2）: 投稿側がこの呼び出しの直前に、その対象の
 * pending リクエストを作成・統合済みである場合に、その対象とリクエストIDを
 * 渡す。渡された対象については、走査側の判定（未返信判定＋有効リクエスト
 * 取得→pending として対象に含め、upto_seq は前進のみ）をやり直しても結果が
 * 同じになることが直前の処理で保証されている（ensureAutoRequest が upto_seq
 * を最新発言まで進めた pending を返した直後であり、その間に同じ対象への
 * 投稿は「返信待ちの間は投稿不可」のサーバ側ガードで入らない）ため、再判定を
 * 省略して対象として数えるだけにする。それ以外の対象・見張り・スケジュール
 * 発火・レビューの走査は従来どおり全件行う（v1.4.1 の「signalAll と同一経路」
 * という堅牢性は、投稿対象以外の拾い漏れ防止として維持する）。
 */
/**
 * 小説の生成の見張りと発火（小説機能 設計書 v0.5 / 6章・10.3）。
 * - ログイン待ち（auth_wait）の仕事は合図のたびに pending へ戻す（返信と同じ）。
 * - 制限待ち（rate_wait）の仕事は、再開予定時刻を過ぎたものだけ pending へ戻す。
 * - processing のまま15分を超えた仕事は timeout として失敗処理へ回す
 *   （小説だけ15分。理由は core.ts の NOVEL_TIMEOUT_MS 参照）。
 * - pending のまま3分開始されない仕事は仲介を叩き直し（最大2回）、
 *   それでも始まらなければ失敗処理へ回す。
 * - 執筆待ちで次回予定が到来した作品、執筆中・推敲中で仕事が途絶えた作品は、
 *   kickWriting で次の仕事を入れ直す。
 * 戻り値は「pending の小説の仕事があるか」（仲介起動の判定用）。
 */
async function sweepNovels(ctx: Ctx, db: Db): Promise<boolean> {
  const now = Date.now();
  // ログイン待ちの再開。
  await db
    .update(schema.novelWorkItems)
    .set({ status: "pending", startedAt: null })
    .where(eq(schema.novelWorkItems.status, "auth_wait"));
  // 制限待ちの再開（再開予定時刻を過ぎたものだけ）。
  await releaseDueRateHeldNovelWork(db);
  // processing のタイムアウト。
  const staleProcessing = await db
    .select()
    .from(schema.novelWorkItems)
    .where(
      and(
        eq(schema.novelWorkItems.status, "processing"),
        sql`${schema.novelWorkItems.startedAt} IS NOT NULL AND ${schema.novelWorkItems.startedAt} < ${now - NOVEL_TIMEOUT_MS}`,
      ),
    );
  for (const w of staleProcessing) {
    await db
      .update(schema.novelWorkItems)
      .set({ status: "failed", failReason: "timeout", failDetail: "生成開始から15分を超えても完了しなかったため、タイムアウトとして失敗に確定しました。", finishedAt: new Date() })
      .where(and(eq(schema.novelWorkItems.id, w.id), eq(schema.novelWorkItems.status, "processing")));
    // 失敗の理由も生成ログへ追記する（チャットの見張り失敗と同じ形。
    // これが無いとログはリクエストだけで終わり、結果が分からない）。
    await appendNovelWorkLog(db, w, "失敗", "理由: timeout\n生成開始から15分を超えても完了しませんでした。");
    const nrows = await db.select().from(schema.novels).where(eq(schema.novels.id, w.novelId));
    if (nrows[0]) await handleWorkFailure(db, nrows[0], w, "timeout", "生成開始から15分を超えても完了しませんでした。");
  }
  // pending 放置の叩き直し。
  let kickKey = "";
  const stalePending = await db
    .select()
    .from(schema.novelWorkItems)
    .where(
      and(
        eq(schema.novelWorkItems.status, "pending"),
        sql`${schema.novelWorkItems.createdAt} < ${now - PENDING_STALE_MS}`,
      ),
    )
    .orderBy(asc(schema.novelWorkItems.id));
  for (const w of stalePending) {
    const base = Math.max(w.lastKickAt?.getTime() ?? 0, w.createdAt.getTime());
    if (now - base < PENDING_STALE_MS) continue;
    if (w.kickCount < PENDING_MAX_KICKS) {
      const res = await db
        .update(schema.novelWorkItems)
        .set({ kickCount: w.kickCount + 1, lastKickAt: new Date(now) })
        .where(and(eq(schema.novelWorkItems.id, w.id), eq(schema.novelWorkItems.status, "pending")))
        .returning({ id: schema.novelWorkItems.id });
      if (res.length && !kickKey) kickKey = `chara-mediator-watchdog-novel-${w.id}-${w.kickCount + 1}`;
    } else {
      await db
        .update(schema.novelWorkItems)
        .set({ status: "failed", failReason: "pending_timeout", failDetail: "生成が開始されないまま時間が過ぎたため、失敗として確定しました。", finishedAt: new Date() })
        .where(and(eq(schema.novelWorkItems.id, w.id), eq(schema.novelWorkItems.status, "pending")));
      await appendNovelWorkLog(db, w, "失敗", "理由: pending_timeout\n生成が開始されませんでした。");
      const nrows = await db.select().from(schema.novels).where(eq(schema.novels.id, w.novelId));
      if (nrows[0]) await handleWorkFailure(db, nrows[0], w, "pending_timeout", "生成が開始されませんでした。");
    }
  }
  if (kickKey) {
    await kickMediator(ctx, db, 0, { force: true, dedupeKey: kickKey });
  }
  // 発火と連鎖の回復。
  const novelRows = await db.select().from(schema.novels).orderBy(asc(schema.novels.id));
  for (const n of novelRows) {
    if (n.needsAttention === 1) continue;
    // 失敗の自動再試行待ち（failStage が残り status=waiting で次回予定が
    // 再試行時刻になっている作品）は、予定到来で発火させる。それ以外の
    // 失敗が残る作品は連鎖の回復対象にしない。
    if (n.failStage !== "" && n.status !== "waiting") continue;
    if (n.status === "waiting" && n.nextRunAt && n.nextRunAt.getTime() <= now) {
      if (!(await unfinishedWork(db, n.id))) {
        await db.update(schema.novels).set({ status: "writing", nextRunAt: null }).where(eq(schema.novels.id, n.id));
        const fresh = (await db.select().from(schema.novels).where(eq(schema.novels.id, n.id)))[0];
        if (fresh) await kickWriting(db, fresh);
      }
    } else if (n.status === "writing" || n.status === "polishing") {
      if (!(await unfinishedWork(db, n.id))) await kickWriting(db, n);
    }
  }
  const pendingNovel = await db
    .select({ id: schema.novelWorkItems.id })
    .from(schema.novelWorkItems)
    .where(eq(schema.novelWorkItems.status, "pending"))
    .limit(1);
  return pendingNovel.length > 0;
}

export async function runSignalAll(
  ctx: Ctx,
  db: Db,
  ensured?: { kind: "chat" | "group"; targetId: number; requestId: number },
): Promise<{ created: number; targets: string[]; review_targets: string[] }> {
  await sweepTimeouts(db);
  await sweepReviewTimeouts(db);
  // pending のまま仲介に拾われていないリクエスト／レビューの見張り
  // （叩き直しと、最終的な失敗確定）。通常の走査・キックより前に行い、
  // ここで失敗確定した対象はこの後の走査で新規リクエスト化しない
  // （latest が failed で未返信が増えていない対象は従来どおり対象外）。
  await sweepStalePending(ctx, db);
  // 議題の「準備中」の見張り（PR #6 取り込み）。走査・自動投下より前に行い、
  // ここで失敗確定した準備中はこの後の scanAutoTopics で再投下しない
  // （失敗時刻のクールダウンで抑える）。
  await sweepStaleTopics(ctx, db);
  // 再生成の見張り（設計書 v0.2）: processing のまま10分を超えた段を失敗に確定する。
  await sweepRegenTimeouts(db);
  // ログイン切れ保留（auth_wait、2026-12-02）の再開判定: 保留中の仕事を
  // 由来（手動／自動／スケジュール）や経過時間によらず pending へ戻す
  // （2026-12-04 修正で時間条件を廃止。理由は failures.ts の auth_wait
  // 節の修正コメント参照）。戻した仕事はこの後の通常の走査（対象・
  // レビュー・再生成の pending 検出と仲介起動）がそのまま拾うため、
  // 再ログイン後は自動で生成が再開する。まだログイン切れなら、仲介の
  // fail 系が再び保留へ戻すだけで、仕事は消費されない。議題は専用の
  // 蹴り直しで再開する。
  await releaseAuthHeldRequestsAndReviews(db);
  // 使用量上限の制限待ち（rate_wait、2026-12-08）の再開判定: 再開予定
  // 時刻（失敗の詳細のリセット時刻。解釈できなければ保留から60分後）を
  // 過ぎた制限待ちだけを pending へ戻す。予定前のものは残し、次の合図で
  // 改めて判定する。戻した仕事はこの後の通常の走査がそのまま拾う。
  await releaseRateHeldRequestsAndReviews(db);
  const novelPending = await sweepNovels(ctx, db);
  await releaseAuthHeldRegenerations(db);
  await releaseRateHeldRegenerations(db);
  await releaseAuthHeldTopics(ctx, db);
  await releaseRateHeldTopics(ctx, db);
  // 古いグループの自動削除（2026-12-16）: 全体設定で ON の時だけ、
  // 保持期間を過ぎたグループを削除する（既定 OFF では何もしない。
  // 走査は最大6時間に1回へ間引く）。生成待ち・議題準備中の見張りと
  // 保留の再開判定の後に行い、ここで失敗確定・再開した仕事の有無が
  // 除外判定へ正しく反映されるようにする。削除したグループはこの後の
  // 走査対象から自然に外れる。
  const autoDeletedGroups = await sweepExpiredGroups(db);
  if (autoDeletedGroups > 0) ctx.invalidateQueries();
  const targets: string[] = [];
  let firstRequestId = 0;
  const chars = await db.select().from(schema.characters).orderBy(asc(schema.characters.id));
  for (const c of chars) {
    if (ensured?.kind === "chat" && ensured.targetId === c.id) {
      // 投稿直後で pending 確保済みの対象: 再判定しても「pending として対象に
      // 含まれ、upto_seq の前進は不要」という同じ結果になるため、対象として
      // 数えるだけにする（B-2）。
      targets.push(`${c.displayName}（1対1）`);
      if (!firstRequestId) firstRequestId = ensured.requestId;
      continue;
    }
    const un = await chatUnreplied(db, c.id);
    if (un.count === 0) continue;
    const active = await activeRequest(db, "chat", c.id);
    // ログイン切れ保留中・制限待ち中は対象に含めない（再開は保留の再開
    // 判定が担い、ここで新規リクエストを作ると保留と二重になる）。
    if (active?.status === "auth_wait" || active?.status === "rate_wait") continue;
    if (active?.status === "processing") continue;
    if (active?.status === "pending") {
      // upto_seq は前進だけさせる（なりきり発言への返信など別経路で進んだ位置を戻さない）。
      if (un.lastUserSeq > active.uptoSeq) {
        await db.update(schema.replyRequests).set({ uptoSeq: un.lastUserSeq }).where(eq(schema.replyRequests.id, active.id));
      }
      targets.push(`${c.displayName}（1対1）`);
      if (!firstRequestId) firstRequestId = active.id;
      continue;
    }
    const latest = await latestRequest(db, "chat", c.id);
    if (latest?.status === "failed" && un.lastUserSeq <= latest.uptoSeq) continue;
    const ins = await db
      .insert(schema.replyRequests)
      .values({ targetKind: "chat", targetId: c.id, uptoSeq: un.lastUserSeq, status: "pending" })
      .returning({ id: schema.replyRequests.id });
    targets.push(`${c.displayName}（1対1）`);
    if (!firstRequestId) firstRequestId = ins[0]!.id;
  }
  const groupRows = await db.select().from(schema.groups).where(eq(schema.groups.status, "active")).orderBy(asc(schema.groups.id));
  for (const g of groupRows) {
    if (ensured?.kind === "group" && ensured.targetId === g.id) {
      // 投稿直後で pending 確保済みの対象: 1対1側と同じ理由で再判定を省略し、
      // 対象として数えるだけにする（B-2）。投稿時にグループが active である
      // ことは投稿側で確認済み。
      targets.push(`${g.name}（グループ）`);
      if (!firstRequestId) firstRequestId = ensured.requestId;
      continue;
    }
    const active = await activeRequest(db, "group", g.id);
    // ログイン切れ保留中・制限待ち中は対象に含めない（1対1側と同じ）。
    if (active?.status === "auth_wait" || active?.status === "rate_wait") continue;
    if (active?.status === "processing") continue;
    if (active?.status === "pending") {
      // pending があれば対象に含める。なりきり発言への返信リクエストは未返信の
      // 話題が無くても（un.count === 0 でも）仲介を起動する必要があるため、
      // 未返信チェックより先に判定する。upto_seq は前進だけさせる
      // （なりきり発言への返信リクエストの位置を戻さない）。
      const un = await groupUnreplied(db, g.id);
      if (un.lastUserSeq > active.uptoSeq) {
        await db.update(schema.replyRequests).set({ uptoSeq: un.lastUserSeq }).where(eq(schema.replyRequests.id, active.id));
      }
      targets.push(`${g.name}（グループ）`);
      if (!firstRequestId) firstRequestId = active.id;
      continue;
    }
    const un = await groupUnreplied(db, g.id);
    if (un.count === 0) continue;
    const latest = await latestRequest(db, "group", g.id);
    if (latest?.status === "failed" && un.lastUserSeq <= latest.uptoSeq) continue;
    const ins = await db
      .insert(schema.replyRequests)
      .values({ targetKind: "group", targetId: g.id, uptoSeq: un.lastUserSeq, status: "pending" })
      .returning({ id: schema.replyRequests.id });
    targets.push(`${g.name}（グループ）`);
    if (!firstRequestId) firstRequestId = ins[0]!.id;
  }
  // レビューの見直しも同じ仲介で処理する（設計書 v1.5: signalall の走査対象に
  // 未処理レビューを含め、2分間隔の定期実行でも処理が進むようにする）。
  // 応答の review_targets にも含め、走査対象であることが応答から分かるようにする。
  const pendingReviews = await db
    .select({ id: schema.reviews.id, characterId: schema.reviews.characterId })
    .from(schema.reviews)
    .where(eq(schema.reviews.status, "pending"))
    .orderBy(asc(schema.reviews.id))
    .limit(10);
  const reviewTargets: string[] = [];
  for (const r of pendingReviews) {
    const c = chars.find((x) => x.id === r.characterId);
    reviewTargets.push(`${c ? c.displayName : "不明なキャラ"}（レビュー見直し #${r.id}）`);
  }
  // スケジューリングの発火判定（設計書 v2.0 / B）: 有効なスケジュールの最新の
  // 未処理スロットを判定し、発火したら auto リクエストを作成する。発火した
  // 対象は targets に含めて仲介を起動する（生成の優先順位は getWorkItems 側で
  // 通常返信・レビューを先にし、自動生成を末尾にする）。
  const autoFired = await evaluateSchedules(ctx, db);
  targets.push(...autoFired);
  // 再生成（設計書 v0.2）: pending の段があれば仲介の起動対象に含める
  // （優先度は仲介側の手順で返信・レビューの後ろ）。
  const pendingRegens = await db
    .select({ id: schema.regenerations.id })
    .from(schema.regenerations)
    .where(eq(schema.regenerations.status, "pending"))
    .limit(1);
  // 通知（notify_outbox）の配送は v2.3 から専用の配送cronが担い、仲介は
  // 通知に触れないため、未送信の通知だけが残っている場合は仲介を起動しない。
  if (targets.length || reviewTargets.length || pendingRegens.length || novelPending) {
    ctx.invalidateQueries();
    await kickMediator(ctx, db, firstRequestId);
  }
  // 自動議題の自動投稿もこの定期の流れに相乗りさせる（ローカル改善）。
  await scanAutoTopics(ctx, db);
  return { created: targets.length, targets, review_targets: reviewTargets };
}
