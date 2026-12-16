import type { Ctx } from "@hatch/space-sdk";
import { setMeta, getMetaMany } from "./core";
import type { Db } from "./core";
import { IMPORT_MESSAGE, buildSlugMessage } from "./mediator";


// ------------------------------------------------------- 一括取り込みのステータス（ローカル改善4の復元）
// 取り込み状態は meta に保持する（import_state / import_started_at /
// import_finished_at / import_note）。kickImport が running を記録し、
// 実施中は二重起動しない。仲介は最後に reportImportResult で done /
// failed と追加・更新・スキップ件数を含む note を記録する。
// running のまま20分を超えたら時間切れとして failed に確定させる。
export const IMPORT_TIMEOUT_MS = 20 * 60 * 1000;
const IMPORT_TIMEOUT_NOTE = "取り込みが20分以上終わらなかったため、時間切れとして終了しました。もう一度お試しください。";

export type ImportStatusData = {
  state: "idle" | "running" | "done" | "failed";
  started_at: string | null;
  finished_at: string | null;
  note: string;
};

/** 取り込みステータスの meta 書き込み（状態・終了時刻・note をまとめて書く）。
 * 開始時は startedAt と clearFinished を渡す（開始時刻を記録し、終了時刻を消す）。 */
export async function writeImportStatus(
  db: Db,
  state: "running" | "done" | "failed",
  note: string,
  opts?: { startedAt?: number; clearFinished?: boolean },
) {
  await setMeta(db, "import_state", state);
  if (opts?.startedAt !== undefined) await setMeta(db, "import_started_at", String(opts.startedAt));
  await setMeta(db, "import_finished_at", opts?.clearFinished ? "" : String(Date.now()));
  await setMeta(db, "import_note", note);
}

export async function readImportStatus(db: Db): Promise<ImportStatusData> {
  const m = await getMetaMany(db, ["import_state", "import_started_at", "import_finished_at", "import_note"]);
  const rawState = m.get("import_state") ?? "";
  const startedRaw = Number(m.get("import_started_at") || "0");
  const finishedRaw = Number(m.get("import_finished_at") || "0");
  const note = m.get("import_note") ?? "";
  const state: ImportStatusData["state"] =
    rawState === "running" || rawState === "done" || rawState === "failed" ? rawState : "idle";
  if (state === "running" && startedRaw > 0 && Date.now() - startedRaw > IMPORT_TIMEOUT_MS) {
    await writeImportStatus(db, "failed", IMPORT_TIMEOUT_NOTE);
    return {
      state: "failed",
      started_at: new Date(startedRaw).toISOString(),
      finished_at: new Date().toISOString(),
      note: IMPORT_TIMEOUT_NOTE,
    };
  }
  return {
    state,
    started_at: startedRaw > 0 ? new Date(startedRaw).toISOString() : null,
    finished_at: finishedRaw > 0 ? new Date(finishedRaw).toISOString() : null,
    note: state === "idle" ? "" : note,
  };
}

export async function kickImport(ctx: Ctx, db: Db): Promise<boolean> {
  const current = await readImportStatus(db);
  if (current.state === "running") return false;
  const now = Date.now();
  await writeImportStatus(db, "running", "", { startedAt: now, clearFinished: true });
  try {
    const message = await buildSlugMessage(ctx, db, IMPORT_MESSAGE);
    await ctx.agent.spawnTask(`${message}\n\n（batch_id: import-${now}）`);
    return true;
  } catch {
    await writeImportStatus(db, "failed", "取り込みの開始に失敗しました。もう一度お試しください。");
    return false;
  }
}
