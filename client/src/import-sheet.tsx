import { useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "./api";
import { TEXTS as T } from "./display-texts";
import { extractProfileImageUrl, errMsg, useImportStatus, useCategoryPushStatus, FIELDS, formatElapsed, elapsedSecondsSince } from "./shared";
import { SheetHeader } from "./sheets";


export function ImportSheet({ onClose, onCreateNew }: { onClose: () => void; onCreateNew: () => void }) {
  const queryClient = useQueryClient();
  const [json, setJson] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [fileBusy, setFileBusy] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const importChar = useMutation({
    mutationFn: async (text: string) => await api.importCharacter({ json: text, image_url: extractProfileImageUrl(text) }),
    onSuccess: (r) => {
      setDone(r.is_new ? T.importSheet.addedNotice(r.display_name) : T.importSheet.updatedNotice(r.display_name));
      setJson("");
      queryClient.invalidateQueries({ queryKey: ["home"] });
    },
    onError: (e) => setError(errMsg(e, T.importSheet.importFailed)),
  });
  // ファイル取り込み: 選んだ .json ファイルの内容を読み取り、貼り付けと
  // 同じ取り込み処理（importCharacter）へそのまま渡す。複数人分のJSON
  // （配列、または profiles 配列を持つ一括形式）が入ったファイルは、
  // 1人分ずつ同じ処理で順に取り込む。1件の失敗で全体は止めず、失敗した
  // キャラ名を集めて結果に表示する。
  const importFromFile = async (file: File) => {
    setError("");
    setDone("");
    let text: string;
    try {
      text = await file.text();
    } catch {
      setError(T.importSheet.fileReadFailed);
      return;
    }
    if (!text.trim()) {
      setError(T.importSheet.jsonRequired);
      return;
    }
    let entries: unknown[] | null = null;
    try {
      const parsed = JSON.parse(text) as unknown;
      if (Array.isArray(parsed)) {
        entries = parsed;
      } else if (parsed && typeof parsed === "object" && Array.isArray((parsed as { profiles?: unknown }).profiles)) {
        entries = (parsed as { profiles: unknown[] }).profiles;
      }
    } catch {
      // JSONとして読めない場合は単発フローへ渡し、サーバ側の検証エラーに委ねる。
    }
    if (!entries) {
      importChar.mutate(text);
      return;
    }
    if (entries.length === 0) {
      setError(T.importSheet.fileNoCharacters);
      return;
    }
    if (entries.length === 1) {
      importChar.mutate(typeof entries[0] === "string" ? (entries[0] as string) : JSON.stringify(entries[0]));
      return;
    }
    setFileBusy(true);
    let added = 0;
    let updated = 0;
    const failedNames: string[] = [];
    for (const entry of entries) {
      const entryText = typeof entry === "string" ? entry : JSON.stringify(entry);
      try {
        const r = await api.importCharacter({ json: entryText, image_url: extractProfileImageUrl(entryText) });
        if (r.is_new) added += 1;
        else updated += 1;
      } catch {
        const nm = entry && typeof entry === "object" && typeof (entry as { name?: unknown }).name === "string"
          ? ((entry as { name: string }).name)
          : "";
        failedNames.push(nm || "?");
      }
    }
    setFileBusy(false);
    queryClient.invalidateQueries({ queryKey: ["home"] });
    if (failedNames.length > 0) {
      setError(T.importSheet.multiPartial(added, updated, failedNames));
    } else {
      setDone(T.importSheet.multiDone(added, updated));
    }
  };
  const { importKick, importStatus, now: sheetNow } = useImportStatus();
  const { pushKick, pushStatus, now: pushNow } = useCategoryPushStatus();
  return (
    // 閉じる操作は右上の×と、シート外（オーバーレイ）のクリックのみ。
    // 下部の「閉じる」ボタンは置かない（2026-12-12 利用者要望）。
    <div
      className="sheet-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={T.importSheet.title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="max-h-full w-full max-w-md overflow-y-auto rounded-3xl p-5" style={{ background: "var(--surface)" }}>
        <SheetHeader title={T.importSheet.title} closeAria={T.common.close} onClose={onClose} />
        <p className="mt-2 text-sm leading-relaxed" style={{ color: "var(--dim)" }}>
          {T.importSheet.description}
        </p>
        <button
          type="button"
          onClick={onCreateNew}
          className="mt-4 w-full rounded-full px-4 py-2.5 font-bold"
          style={{ background: "var(--surface-alt)", color: "var(--text)" }}
        >
          {T.importSheet.createNewButton}
        </button>
        <label className="mt-5 block border-t pt-4 text-sm font-bold" style={{ color: "var(--text)", borderColor: "var(--border)" }} htmlFor="import-json">
          {T.importSheet.jsonLabel}
        </label>
        <textarea
          id="import-json"
          {...FIELDS.importCharacter.json}
          value={json}
          onChange={(e) => { setJson(e.target.value); setError(""); setDone(""); }}
          rows={8}
          placeholder='{"format": "avatar-profile", ...}'
          className="mt-1 w-full rounded-2xl p-3 text-xs"
          style={{ background: "var(--surface-alt)", color: "var(--text)", border: "1px solid var(--border)" }}
        />
        {error && <p className="mt-2 text-sm" style={{ color: "var(--danger)" }}>{error}</p>}
        {done && <p className="mt-2 text-sm" style={{ color: "var(--gold)" }}>{done}</p>}
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          className="hidden"
          aria-label={T.importSheet.fileButton}
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void importFromFile(f);
          }}
        />
        <button
          type="button"
          disabled={importChar.isPending || fileBusy}
          onClick={() => fileInputRef.current?.click()}
          className="mt-3 w-full rounded-full px-4 py-2.5 font-bold disabled:opacity-50"
          style={{ background: "var(--surface-alt)", color: "var(--text)", border: "1px solid var(--border)" }}
        >
          {fileBusy ? T.importSheet.fileImporting : T.importSheet.fileButton}
        </button>
        <button
          type="button"
          disabled={importChar.isPending || fileBusy}
          onClick={() => {
            if (!json.trim()) { setError(T.importSheet.jsonRequired); return; }
            importChar.mutate(json);
          }}
          className="mt-4 w-full rounded-full px-4 py-2.5 font-bold text-white disabled:opacity-50"
          style={{ background: "var(--accent)" }}
        >
          {T.importSheet.importButton}
        </button>
        <div className="mt-5 border-t pt-4" style={{ borderColor: "var(--border)" }}>
          <button
            type="button"
            onClick={() => importKick.mutate()}
            disabled={importKick.isPending || importStatus.data?.state === "running"}
            className="w-full rounded-full px-4 py-2.5 font-bold disabled:opacity-50"
            style={{ background: "var(--surface-alt)", color: "var(--text)" }}
          >
            {importStatus.data?.state === "running" ? T.importStatus.running : T.importSheet.bulkImportWithImages}
          </button>
          {importStatus.data?.state === "running" && (
            <p className="mt-2 text-xs" style={{ color: "var(--dim)" }} role="status">
              {T.importStatus.runningBanner(
                importStatus.data.started_at
                  ? formatElapsed(elapsedSecondsSince(importStatus.data.started_at, sheetNow))
                  : "",
              )} {T.importStatus.runningNote}
            </p>
          )}
          {importStatus.data?.state === "done" && (
            <p className="mt-2 text-xs" style={{ color: "var(--dim)" }} role="status">{T.importStatus.doneBanner(importStatus.data.note)}</p>
          )}
          {importStatus.data?.state === "failed" && (
            <p className="mt-2 text-xs" style={{ color: "var(--danger)" }} role="alert">{T.importStatus.failedBanner(importStatus.data.note)}</p>
          )}
          {importStatus.data && importStatus.data.image_failures.length > 0 && (
            <p className="mt-2 text-xs font-bold" style={{ color: "var(--danger)" }} role="alert">{T.importStatus.imageFailedNotice(importStatus.data.image_failures.length)}</p>
          )}
          {importKick.isSuccess && importStatus.data?.state !== "running" && importStatus.data?.state !== "done" && importStatus.data?.state !== "failed" && (
            <p className="mt-2 text-xs" style={{ color: "var(--dim)" }}>{T.home.importStartedShort}</p>
          )}
        </div>
        <div className="mt-5 border-t pt-4" style={{ borderColor: "var(--border)" }}>
          <p className="text-xs leading-relaxed" style={{ color: "var(--dim)" }}>{T.categoryPush.desc}</p>
          <button
            type="button"
            onClick={() => pushKick.mutate()}
            disabled={pushKick.isPending || pushStatus.data?.state === "running"}
            className="mt-2 w-full rounded-full px-4 py-2.5 font-bold disabled:opacity-50"
            style={{ background: "var(--surface-alt)", color: "var(--text)" }}
          >
            {pushStatus.data?.state === "running" ? T.categoryPush.running : T.categoryPush.button}
          </button>
          {pushStatus.data?.state === "running" && (
            <p className="mt-2 text-xs" style={{ color: "var(--dim)" }} role="status">
              {T.categoryPush.runningBanner(
                pushStatus.data.started_at
                  ? formatElapsed(elapsedSecondsSince(pushStatus.data.started_at, pushNow))
                  : "",
              )} {T.categoryPush.runningNote}
            </p>
          )}
          {pushStatus.data?.state === "done" && (
            <p className="mt-2 text-xs" style={{ color: "var(--dim)" }} role="status">{T.categoryPush.doneBanner(pushStatus.data.note)}</p>
          )}
          {pushStatus.data?.state === "failed" && (
            <p className="mt-2 text-xs" style={{ color: "var(--danger)" }} role="alert">{T.categoryPush.failedBanner(pushStatus.data.note)}</p>
          )}
          {pushKick.isSuccess && pushStatus.data?.state !== "running" && pushStatus.data?.state !== "done" && pushStatus.data?.state !== "failed" && (
            <p className="mt-2 text-xs" style={{ color: "var(--dim)" }}>{T.categoryPush.started}</p>
          )}
        </div>
      </div>
    </div>
  );
}
