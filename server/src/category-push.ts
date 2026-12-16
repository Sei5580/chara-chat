import type { Ctx } from "@hatch/space-sdk";
import { setMeta, getMetaMany } from "./core";
import type { Db } from "./core";
import { IMPORT_TIMEOUT_MS } from "./import-status";
import type { ImportStatusData } from "./import-status";
import { buildSlugMessage } from "./mediator";


// ------------------------------------------------------- カテゴリのアバター管理への反映（ローカル改善）
// キャラクターチャット側で登録されているカテゴリ割り当てを、アバター総合管理の
// 同名プロファイルへ適用する一方向の反映。状態は取り込みと別に meta へ
// 保持する（catpush_state / catpush_started_at / catpush_finished_at /
// catpush_note）。実施は仲介タスクが担い、名前パスの解決（同名・同親の
// 再利用、無い階層の作成）と割り当て置き換えはアバター管理側の既存
// アクション（listCategories / createCategory / setProfileCategories）で
// 行う。キャラの設定本文や画像には一切触れない（カテゴリだけを運ぶ）。

const CATEGORY_PUSH_MESSAGE = [
"「キャラクターチャット」アプリ（スペース slug: {{self_slug}}）で登録されているカテゴリ割り当てを、「アバター総合管理」アプリ（スペース slug: {{avatar_manager_slug}}）の同名プロファイルへ適用してください。キャラクターチャット側の割り当てが正であり、アバター管理側の割り当てはそれに合わせて置き換えます。プロファイルの設定本文・画像など、カテゴリ以外には一切触れないでください。手順は次の通りです。",
"",
"手順:",
"1. 割り当て一覧の取得: artifact.invoke_action で slug={{self_slug}} の listCharacterCategoryAssignments({}) を1回だけ呼び、カテゴリが1つ以上割り当てられているキャラの一覧（各要素は name と categories。categories は名前パスの配列の配列で、例: [[\"ゲーム\",\"シリーズ名\",\"キャラ名\"],[\"アニメ\",\"作品名\"]]）を得る。対象が0件なら、適用するものが無い旨を短く報告し、手順5の結果報告（適用0件・スキップ0件・新規作成カテゴリ0件）だけを行って終了する。",
"2. アバター管理側の現状取得: artifact.invoke_action で slug={{avatar_manager_slug}} の listProfileStubs({})（各要素は id・name・updated_at）と listCategories({})（各要素は id・name・parent_id の隣接リスト）を、それぞれ1回だけ呼ぶ。カテゴリツリーは parent_id を辿って組み立てること。",
"3. キャラごとに適用する（手順1の全キャラについて繰り返す）:",
"   a. name が完全一致するプロファイルを手順2の一覧から探す。見つからないキャラはスキップする（プロファイルを新規作成してはならない）。同名のプロファイルが複数ある場合は、その全てに同じ割り当てを適用する。",
"   b. キャラの各カテゴリパスを、アバター管理側のツリーでルートから辿って解決する。各階層で「同じ親の下に同名のカテゴリ」があればその id を使い、無い階層は createCategory({name: その階層の名前, parent_id: 親の id（ルートなら null）}) で作成する。作成したカテゴリは、この後のキャラの解決でも使い回すこと（同じパスを二重に作らない）。",
"   c. 解決した一番深いカテゴリの id の配列（重複は除く）で setProfileCategories({profile_id: プロファイルの id, category_ids: その配列}) を呼び、そのプロファイルの割り当てを置き換える。",
"4. 失敗したキャラ（同名プロファイルが無い場合を除く）があっても、残りのキャラの適用は続けること。スキップ（同名なし）は失敗に数えない。",
"5. 結果報告（必須）: slug={{self_slug}} の reportCategoryPushResult({ok, note}) を必ず呼んでから終了する。note には適用したプロファイル数・スキップしたキャラ数・新規作成したカテゴリ数を必ず含めること（例: 「適用 12件・スキップ 2件・新規作成カテゴリ 3件」）。失敗したキャラが1件以上ある場合は、その名前と理由も note に含め、ok=false とする。失敗が無ければ ok=true とする。あわせて、適用・スキップ・失敗の内訳を短く報告する。",
].join("\n");

type CategoryPushStatusData = ImportStatusData;

export async function writeCategoryPushStatus(
  db: Db,
  state: "running" | "done" | "failed",
  note: string,
  opts?: { startedAt?: number; clearFinished?: boolean },
) {
  await setMeta(db, "catpush_state", state);
  if (opts?.startedAt !== undefined) await setMeta(db, "catpush_started_at", String(opts.startedAt));
  await setMeta(db, "catpush_finished_at", opts?.clearFinished ? "" : String(Date.now()));
  await setMeta(db, "catpush_note", note);
}

export async function readCategoryPushStatus(db: Db): Promise<CategoryPushStatusData> {
  const m = await getMetaMany(db, ["catpush_state", "catpush_started_at", "catpush_finished_at", "catpush_note"]);
  const rawState = m.get("catpush_state") ?? "";
  const startedRaw = Number(m.get("catpush_started_at") || "0");
  const finishedRaw = Number(m.get("catpush_finished_at") || "0");
  const note = m.get("catpush_note") ?? "";
  const state: CategoryPushStatusData["state"] =
    rawState === "running" || rawState === "done" || rawState === "failed" ? rawState : "idle";
  if (state === "running" && startedRaw > 0 && Date.now() - startedRaw > IMPORT_TIMEOUT_MS) {
    const timeoutNote = "カテゴリ反映が20分以上終わらなかったため、時間切れとして終了しました。もう一度お試しください。";
    await writeCategoryPushStatus(db, "failed", timeoutNote);
    return {
      state: "failed",
      started_at: new Date(startedRaw).toISOString(),
      finished_at: new Date().toISOString(),
      note: timeoutNote,
    };
  }
  return {
    state,
    started_at: startedRaw > 0 ? new Date(startedRaw).toISOString() : null,
    finished_at: finishedRaw > 0 ? new Date(finishedRaw).toISOString() : null,
    note: state === "idle" ? "" : note,
  };
}

export async function kickCategoryPush(ctx: Ctx, db: Db): Promise<boolean> {
  const current = await readCategoryPushStatus(db);
  if (current.state === "running") return false;
  const now = Date.now();
  await writeCategoryPushStatus(db, "running", "", { startedAt: now, clearFinished: true });
  try {
    await ctx.agent.spawnTask(await buildSlugMessage(ctx, db, CATEGORY_PUSH_MESSAGE));
    return true;
  } catch {
    await writeCategoryPushStatus(db, "failed", "カテゴリ反映の開始に失敗しました。もう一度お試しください。");
    return false;
  }
}
