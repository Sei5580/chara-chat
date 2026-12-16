import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./api";
import { TEXTS as T } from "./display-texts";
import { LastReadNovelFooter, NovelListSection } from "./novel";
import { charMatchesFilter, CategoryFilterSelect, CategoryManageSheet, CategoryAssignSheet } from "./categories";
import type { CategoryItem, CategoryFilter } from "./categories";
import { MenuSheet, GearIcon, CharacterMenuSheet } from "./character-menu";
import { CreateGroupSheet } from "./create-group";
import { ImageEditSheet } from "./image-edit";
import { ImportSheet } from "./import-sheet";
import { SchedulingSection, ScheduleEditSheet } from "./scheduling";
import { CharacterCreateSheet, CharacterSettingsEditSheet, RenameCharacterSheet } from "./settings-form";
import { deviceKey, sortCharactersBy, saveFile, exportFolderName, imageExtFromMime, buildZipBlob, errMsg, useImportStatus, normalizeKanaForSearch, formatElapsed, elapsedSecondsSince, scrollToPageTop, FIELDS } from "./shared";
import type { CharSort, CharSortDir, GroupItem, CharacterItem, SaveFileResult, View, ScheduleItem, GlobalSettings, Home } from "./shared";
import { ConfirmSheet, TopActionBar } from "./sheets";
import { CharacterCheckList, SelectedCharacterIcons, autoFrameActive, Avatar, UnreadBadge, AutoRemainingBadge, CategoryChips, StatusBadge, UnrepliedBadge, PageNav } from "./widgets";


// 並び替え・簡易表示の選択の保持は「サーバ保存値（meta）＋セッション内
// （モジュールスコープ）ストア」に一本化した（冗長性レビュー B-7: 以前は
// useState／モジュール変数／localStorage／サーバ値／React Query キャッシュ
// への setQueryData の5系統で保持していた）。localStorage は埋め込み表示で
// 保持されず実質的に初期値しか返さなかったため、その読み書きを撤去しても
// 表示の挙動は変わらない。セッション内ストアは、画面遷移で HomeView が
// アンマウントされても選択が失われず、一覧へ戻った時に即座にその並びで
// 表示するために残す（設計書 v1.8 / 4.8章）。永続化の正はサーバ値で、
// 一覧データ取得後に（この画面で変更していなければ）反映される。
let sessionSort: CharSort | null = null;
let sessionSortDir: CharSortDir | null = null;
let sessionCompact: boolean | null = null;

// グループ一覧のページ位置（10件/ページ、設計書 v2.0 / A）。画面遷移で失われないようセッション内に保持する。
let sessionGroupPage = 0;

// グループ一覧の「お気に入りのみ表示」絞り込み（2026-12-16）。既定は OFF
// （全件表示、従来どおり）。画面遷移で失われないようセッション内に保持する。
let sessionGroupFavoritesOnly = false;

// 個人一覧のページ位置（100人/ページ、2026-12-11 利用者要望）。100人以下では
// ページ送り自体を出さない。画面遷移で失われないようセッション内に保持する。
let sessionCharPage = 0;

// 一覧上部のタブ（個人 / グループ）。選択中タブのチャットだけを一覧に表示する。
// 画面遷移で失われないようセッション内に保持する。
let sessionHomeTab: "personal" | "group" | "novel" = "personal";

// 個人タブの初回表示（2026-12-11、利用者要望／2026-12-12 変更）:
// 全件取得（listHome）の完了を待たず、サーバが最終表示順のまま返す
// listHomeCharacters で表示中ページ分を取得して先に表示する。
// 以前は6人→8人ずつ追加表示していたが、開くたびに一覧全体の
// 再描画が何度も走り、チカつき後に表示が消える問題の引き金に
// なり得るため、ページ分（100人）を1回で取得して1回だけ描く形に
// 戻した。全件取得が届いたら通常表示へ切り替わる（セルは同じ
// 高さ・同じキーで引き継ぐ）。
const CHAR_CHUNK_FIRST = 100;
const CHAR_CHUNK_STEP = 100;

// 個人一覧の1ページの人数（2026-12-11、利用者要望）。検索・カテゴリ
// 絞り込み・並び替えを適用した後の列をこの人数ごとにページ分けし、
// 初回取得はそのページ分を1回で取る。
const CHAR_PAGE_SIZE = 100;

/** 逐次取得の条件。sort / sortDir が undefined の時は保存済みの表示設定を
 * サーバ側で使う（初回表示で画面がまだ設定を知らないため）。 */
type ChunkParams = {
  search: string;
  categoryFilter: CategoryFilter;
  sort: CharSort | undefined;
  sortDir: CharSortDir | undefined;
  // 表示中のページ（0始まり）。逐次取得はこのページの範囲だけを取る。
  page: number;
};

/** 逐次取得の途中状態。items は最終表示順の先頭から届いた分。 */
type ChunkLoad = {
  params: ChunkParams;
  items: CharacterItem[];
  total: number | null;
  totalCharacters: number | null;
  categories: CategoryItem[];
  prefs: { sort: CharSort; dir: CharSortDir; compact: boolean } | null;
  done: boolean;
  failed: boolean;
};

/** グループ一覧の各行から開く小さなメニュー（ローカル改善: 上流リポジトリには無い）。
 * 控えめなボトムシートで、赤字の「削除」だけを置く。実際の削除は呼び出し側が
 * 既存の確認ダイアログを挟んでから deleteGroup を呼ぶ。 */
function GroupListMenuSheet({
  group,
  onClose,
  onDelete,
}: {
  group: GroupItem;
  onClose: () => void;
  onDelete: () => void;
}) {
  return (
    <MenuSheet
      title={T.home.groupMenuTitle(group.name)}
      ariaLabel={T.home.groupMenuAria(group.name)}
      titleTruncate
      items={[{ label: T.home.groupDelete, description: T.home.groupDeleteDesc, onSelect: onDelete, danger: true }]}
      onClose={onClose}
    />
  );
}

/** 個人タブの「その他」メニュー。項目は今後ここへ追加していく。
 * テーマカラーはここから開く（2026-12-12 利用者要望: 個人タブの
 * 「その他」の中に入れる想定だったため、全体設定の下部から移した）。
 * アバター管理からの一括取り込みもここにある（2026-12-16 利用者要望で
 * 「キャラを追加」メニューから移設）。連携が OFF の時は項目自体を出さない。 */
function OtherMenuSheet({ onClose, onExportCharacters, onCategoryManage, onThemeColor, avatarLinkEnabled, importRunning, onBulkImport }: { onClose: () => void; onExportCharacters: () => void; onCategoryManage: () => void; onThemeColor: () => void; avatarLinkEnabled: boolean; importRunning: boolean; onBulkImport: () => void }) {
  const items: { label: string; description: string; onSelect: () => void; disabled?: boolean }[] = [
    ...(avatarLinkEnabled
      ? [{
          label: importRunning ? T.importStatus.running : T.home.bulkImport,
          description: T.home.bulkImportDesc,
          onSelect: onBulkImport,
          disabled: importRunning,
        }]
      : []),
    { label: T.home.themeColor, description: T.home.themeColorDesc, onSelect: onThemeColor },
    { label: T.home.exportCharacters, description: T.home.exportCharactersDesc, onSelect: onExportCharacters },
    { label: T.categoryManage.title, description: T.home.categoryManageDesc, onSelect: onCategoryManage },
  ];
  return (
    <MenuSheet title={T.home.otherMenuTitle} ariaLabel={T.home.otherMenuAria} items={items} onClose={onClose} />
  );
}

/** テーマカラーの選択シート（個人タブ「その他」→「テーマカラー」）。
 * 選んだ瞬間にアプリ全体へ反映され、選択はサーバに保存される。 */
function ThemeColorSheet({
  value,
  disabled,
  saveFailed,
  onChange,
  onClose,
}: {
  value: GlobalSettings["theme_color"];
  disabled: boolean;
  saveFailed: boolean;
  onChange: (v: GlobalSettings["theme_color"]) => void;
  onClose: () => void;
}) {
  const options: { value: GlobalSettings["theme_color"]; label: string }[] = [
    { value: "default", label: T.home.themeColorDefault },
    { value: "light", label: T.home.themeColorLight },
    { value: "light2", label: T.home.themeColorLight2 },
    { value: "dark", label: T.home.themeColorDark },
    { value: "dark2", label: T.home.themeColorDark2 },
  ];
  return (
    <div className="sheet-overlay" role="dialog" aria-modal="true" aria-label={T.home.themeColor}>
      <div className="max-h-full w-full max-w-md overflow-y-auto rounded-3xl p-5" style={{ background: "var(--surface)" }}>
        <h2 className="font-display text-lg font-bold" style={{ color: "var(--text)" }}>{T.home.themeColor}</h2>
        <div className="mt-4 flex flex-col gap-2" role="radiogroup" aria-label={T.home.themeColor}>
          {options.map((o) => (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={value === o.value}
              disabled={disabled}
              onClick={() => onChange(o.value)}
              className="flex w-full items-center justify-between rounded-2xl px-4 py-3 text-left font-bold disabled:opacity-50"
              style={{
                background: "var(--surface-alt)",
                color: "var(--text)",
                border: value === o.value ? "2px solid var(--accent)" : "2px solid transparent",
              }}
            >
              <span>{o.label}</span>
              {value === o.value && <span aria-hidden="true" style={{ color: "var(--accent)" }}>✓</span>}
            </button>
          ))}
        </div>
        {saveFailed && (
          <p className="mt-3 text-xs font-bold" role="alert" style={{ color: "var(--danger)" }}>{T.home.globalSettingsSaveFailed}</p>
        )}
        <button
          type="button"
          onClick={onClose}
          className="mt-4 w-full rounded-full px-4 py-2.5 font-bold"
          style={{ background: "var(--surface)", color: "var(--text)", border: "1px solid var(--border)" }}
        >
          {T.common.close}
        </button>
      </div>
    </div>
  );
}

/** キャラ情報の出力シート。キャラを複数選択でき、「画像も書き出す」が
 * オフの時はフォルダ分けせず「キャラ名.json」をまとめた zip、オンの時は
 * 各キャラのフォルダへ character.json と画像ファイルを入れた zip で出力する。
 * どちらも単体・複数で同じ形にする。
 * 一覧の並びは個人チャット一覧で現在設定されている並び方（sort）に一致させ、
 * 他のキャラ選択画面と同じカテゴリ絞り込みも持つ。絞り込みで隠れたキャラの
 * 選択状態は保持する（selected は表示対象とは独立に保持される）。 */
function CharacterExportSheet({ characters, categories, sort, sortDir, onClose }: { characters: CharacterItem[]; categories: CategoryItem[]; sort: CharSort; sortDir: CharSortDir; onClose: () => void }) {
  const [step, setStep] = useState<1 | 2>(1);
  const [selected, setSelected] = useState<number[]>([]);
  const [includeImages, setIncludeImages] = useState(false);
  const [error, setError] = useState("");
  // ファイル保存も共有も使えない端末向けのフォールバック: 1人・画像なしの
  // 出力の時だけ、JSON本文をそのまま表示してコピーできるようにする
  // （それ以外は zip がバイナリのため対象外で、保存失敗はエラー表示にする）。
  const [fallbackJson, setFallbackJson] = useState<string | null>(null);
  const [copyMsg, setCopyMsg] = useState("");
  const [catFilter, setCatFilter] = useState<CategoryFilter>("all");
  const visibleCharacters = sortCharactersBy(
    characters.filter((c) => charMatchesFilter(c, categories, catFilter)),
    sort,
    sortDir,
  );
  const toggle = (id: number) =>
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  const copyFallback = async () => {
    if (fallbackJson === null) return;
    try {
      await navigator.clipboard.writeText(fallbackJson);
      setCopyMsg(T.characterExport.exportCopied);
    } catch {
      setCopyMsg(T.characterExport.exportCopyFailed);
    }
  };
  const runExport = useMutation({
    // 保存は全体ログのダウンロードと同じ saveFile を使う（iOS では通常の
    // ダウンロードが効かないため、共有対応端末では共有シート経由で保存する）。
    // 戻り値は保存結果と、保存できなかった時のフォールバック用 JSON 本文。
    mutationFn: async (): Promise<{ result: SaveFileResult; fallbackJson: string | null }> => {
      const res = await api.exportCharactersData({ character_ids: selected });
      const enc = new TextEncoder();
      const byId = new Map(characters.map((c) => [c.id, c]));
      // 画像なし: フォルダ分けせず「キャラ名.json」をまとめた zip にする
      // （1人でも複数でも同じ形。同名は連番で分ける）。
      if (!includeImages) {
        const usedNames = new Set<string>();
        const entries: { name: string; data: Uint8Array }[] = [];
        for (const item of res.items) {
          const base = exportFolderName(item.display_name);
          let fileBase = base;
          for (let n = 2; usedNames.has(fileBase); n++) fileBase = `${base} (${n})`;
          usedNames.add(fileBase);
          entries.push({ name: `${fileBase}.json`, data: enc.encode(item.json) });
        }
        const result = await saveFile(buildZipBlob(entries), "characters.zip");
        return { result, fallbackJson: res.items.length === 1 ? res.items[0]!.json : null };
      }
      // 画像あり: 従来通り「キャラ名」フォルダに character.json と画像を入れる。
      const usedFolders = new Set<string>();
      const entries: { name: string; data: Uint8Array }[] = [];
      for (const item of res.items) {
        const base = exportFolderName(item.display_name);
        let folder = base;
        for (let n = 2; usedFolders.has(folder); n++) folder = `${base} (${n})`;
        usedFolders.add(folder);
        entries.push({ name: `${folder}/character.json`, data: enc.encode(item.json) });
        const ch = byId.get(item.character_id);
        if (ch?.image_url) {
          try {
            const r = await fetch(ch.image_url);
            if (r.ok) {
              const buf = new Uint8Array(await r.arrayBuffer());
              const ext = imageExtFromMime(r.headers.get("content-type") ?? "");
              entries.push({ name: `${folder}/character.${ext}`, data: buf });
            }
          } catch {
            // 画像が取得できないキャラは JSON だけを入れる。
          }
        }
      }
      const result = await saveFile(buildZipBlob(entries), "characters.zip");
      return { result, fallbackJson: null };
    },
    onSuccess: ({ result, fallbackJson: fb }) => {
      if (result === "shared" || result === "downloaded") {
        setError("");
        setFallbackJson(null);
        setCopyMsg("");
        onClose();
        return;
      }
      // 共有シートを自分で閉じた場合は失敗ではないので、シートを開いたままにする。
      if (result === "cancelled") return;
      // 保存も共有もできなかった場合: 1人・画像なしなら本文表示へフォールバックし、
      // zip の時はエラー表示にする。
      if (fb !== null) {
        setError("");
        setFallbackJson(fb);
        setCopyMsg("");
      } else {
        setError(T.characterExport.saveFailed);
      }
    },
    onError: (e) => setError(errMsg(e, T.characterExport.failed)),
  });
  const doExport = () => {
    if (selected.length < 1) { setError(T.characterExport.selectRequired); setStep(1); return; }
    setError("");
    setFallbackJson(null);
    setCopyMsg("");
    runExport.mutate();
  };
  const goNext = () => {
    if (selected.length < 1) { setError(T.characterExport.selectRequired); return; }
    setError("");
    setStep(2);
  };
  return (
    <div className="sheet-overlay" role="dialog" aria-modal="true" aria-label={T.characterExport.title}>
      <div className="flex max-h-full w-full max-w-md flex-col overflow-hidden rounded-3xl" style={{ background: "var(--surface)" }}>
        {step === 1 ? (
          <TopActionBar
            title={T.characterExport.title}
            stepLabel={`${T.common.stepIndicator(1, 2)} ${T.common.stepCharacters}`}
            leftLabel={T.common.cancel}
            onLeft={onClose}
            rightLabel={T.common.next}
            onRight={goNext}
            rightDisabled={selected.length < 1}
          />
        ) : (
          <TopActionBar
            title={T.characterExport.title}
            stepLabel={`${T.common.stepIndicator(2, 2)} ${T.common.stepOutput}`}
            leftLabel={T.common.back}
            onLeft={() => setStep(1)}
            rightLabel={runExport.isPending ? T.characterExport.preparing : T.characterExport.exportButton(selected.length)}
            onRight={doExport}
            rightDisabled={runExport.isPending}
          />
        )}
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {step === 1 ? (
            <>
              <p className="text-sm leading-relaxed" style={{ color: "var(--dim)" }}>
                {T.characterExport.description}
              </p>
              <SelectedCharacterIcons
                characters={selected
                  .map((id) => characters.find((c) => c.id === id))
                  .filter((c): c is CharacterItem => c != null)}
              />
              <div className="mt-3 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelected((prev) => [...new Set([...prev, ...visibleCharacters.map((c) => c.id)])])}
                  className="rounded-full px-3 py-1.5 text-sm font-bold"
                  style={{ background: "var(--surface-alt)", color: "var(--text)" }}
                >
                  {T.characterExport.selectAll}
                </button>
                <button
                  type="button"
                  onClick={() => setSelected([])}
                  className="rounded-full px-3 py-1.5 text-sm font-bold"
                  style={{ background: "var(--surface-alt)", color: "var(--text)" }}
                >
                  {T.characterExport.clearAll}
                </button>
                <span className="text-xs" style={{ color: "var(--dim)" }}>{T.common.selectedCount(selected.length)}</span>
              </div>
              {categories.length > 0 && (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <CategoryFilterSelect id="char-export-category-filter" categories={categories} value={catFilter} onChange={setCatFilter} />
                </div>
              )}
              <CharacterCheckList
                characters={visibleCharacters}
                selected={selected}
                onToggle={toggle}
                ariaLabel={(c) => T.characterExport.selectAria(c.display_name)}
                badge={(c) => (!c.image_url ? <span className="text-xs" style={{ color: "var(--dim)" }}>{T.characterExport.noImageNote}</span> : null)}
              />
            </>
          ) : (
            <>
              <p className="text-xs font-bold" style={{ color: "var(--dim)" }}>{T.common.stepCharacters}</p>
              <p className="mt-1 text-sm" style={{ color: "var(--text)" }}>{T.common.selectedCount(selected.length)}</p>
              <SelectedCharacterIcons
                characters={selected
                  .map((id) => characters.find((c) => c.id === id))
                  .filter((c): c is CharacterItem => c != null)}
              />
              <label className="mt-4 flex cursor-pointer items-start gap-2.5 rounded-2xl px-3 py-2.5" style={{ background: "var(--surface-alt)" }}>
                <input
                  type="checkbox"
                  checked={includeImages}
                  onChange={(e) => setIncludeImages(e.target.checked)}
                  aria-label={T.characterExport.includeImages}
                  className="mt-0.5 h-5 w-5 shrink-0"
                />
                <span>
                  <span className="block text-sm font-bold" style={{ color: "var(--text)" }}>{T.characterExport.includeImages}</span>
                  <span className="mt-0.5 block text-xs leading-relaxed" style={{ color: "var(--dim)" }}>{T.characterExport.includeImagesDesc}</span>
                </span>
              </label>
              {fallbackJson !== null && (
                <div className="mt-3 rounded-2xl p-3" style={{ background: "var(--surface-alt)" }}>
                  <p className="text-sm leading-relaxed" style={{ color: "var(--text)" }}>{T.characterExport.exportFallbackNote}</p>
                  <textarea
                    readOnly
                    value={fallbackJson}
                    aria-label={T.characterExport.exportTextAria}
                    rows={10}
                    className="mt-2 w-full rounded-xl p-2 text-xs leading-relaxed"
                    style={{ background: "var(--surface)", color: "var(--text)", border: "1px solid var(--border)" }}
                    onFocus={(e) => e.target.select()}
                  />
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void copyFallback()}
                      className="rounded-full px-4 py-2 text-sm font-bold"
                      style={{ background: "var(--accent)", color: "#fff" }}
                    >
                      {T.characterExport.exportCopyButton}
                    </button>
                    <button
                      type="button"
                      onClick={() => { setFallbackJson(null); setCopyMsg(""); }}
                      className="rounded-full px-4 py-2 text-sm font-bold"
                      style={{ background: "var(--surface)", color: "var(--text)" }}
                    >
                      {T.common.close}
                    </button>
                    {copyMsg && <span className="text-sm" style={{ color: "var(--dim)" }}>{copyMsg}</span>}
                  </div>
                </div>
              )}
            </>
          )}
          {error && <p className="mt-3 text-sm" role="alert" style={{ color: "var(--danger)" }}>{error}</p>}
        </div>
      </div>
    </div>
  );
}

export function HomeView({ go }: { go: (v: View) => void }) {
  const queryClient = useQueryClient();
  // 一覧上部のタブ: 個人（キャラとの1対1）/ グループ / 小説。
  const [homeTab, setHomeTab] = useState<"personal" | "group" | "novel">(sessionHomeTab);
  const changeHomeTab = (t: "personal" | "group" | "novel") => {
    sessionHomeTab = t;
    setHomeTab(t);
  };
  // カテゴリ絞り込み: "all" = 全て表示 / "none" = 未分類のみ / 数値 = そのカテゴリのみ。
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>("all");
  // キャラ名検索: 入力がある間だけ、名前に入力文字列を含むキャラに絞る。
  // カテゴリ絞り込み・並び替えと併用する（displayedCharacters の算出で重ねる）。
  const [searchQuery, setSearchQuery] = useState("");
  const [sort, setSort] = useState<CharSort>(() => sessionSort ?? "added");
  const [sortDir, setSortDir] = useState<CharSortDir>(() => sessionSortDir ?? "asc");
  const [compact, setCompact] = useState<boolean>(() => sessionCompact ?? false);
  // 逐次取得の条件と途中状態（初回表示のみ。全件取得が済んだ後は使わない）。
  // 条件の sort / sortDir は、セッション内に選択が無ければ undefined にして
  // 保存済みの表示設定をサーバ側で使わせる。
  const [chunkParams, setChunkParams] = useState<ChunkParams>(() => ({
    search: "",
    categoryFilter: "all",
    sort: sessionSort ?? undefined,
    sortDir: sessionSortDir ?? undefined,
    page: sessionCharPage,
  }));
  const [chunkLoad, setChunkLoad] = useState<ChunkLoad | null>(null);
  // 全件取得（listHome）を始めてよいか。逐次取得が終わるまでは始めず、
  // 先頭の単位の表示を全件取得と競合させない。グループ／小説タブへ
  // 移った時と、逐次取得に失敗した時は待たずに始める。
  const [fullHomeWanted, setFullHomeWanted] = useState(false);
  const home = useQuery({
    queryKey: ["home"],
    queryFn: () => api.listHome({}),
    // 小説タブ表示中はキャラ・グループ一覧の定期再取得を止める
    // （2026-12-11）: 表示していない一覧の取得が小説一覧・表紙の
    // 読み込みと競合するため。タブを戻せば再開する。
    refetchInterval: homeTab === "novel" ? false : 20000,
    // タブ切り替えのたびに取り直さない。直前に取得済みならそのまま使い、
    // 15秒経ってから裏で取り直す（一覧へ戻る時は goHome が明示的に
    // 無効化するため、そちらの最新化は従来通り）。
    staleTime: 15000,
    refetchOnWindowFocus: false,
    enabled: fullHomeWanted || homeTab !== "personal",
  });
  const homeLoaded = home.data != null;
  // 小説タブの先読み（表紙画像の裏読み込み）は撤去した（2026-12-12）。
  // 一覧表示直後に表紙30件分の画像デコードが走り、表示消失の
  // 引き金になり得るため。小説タブを開いた時に通常取得する。
  const [showImport, setShowImport] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [showOtherMenu, setShowOtherMenu] = useState(false);
  const [showCharExport, setShowCharExport] = useState(false);
  const [showCreateGroup, setShowCreateGroup] = useState(false);
  const [confirmDeleteChar, setConfirmDeleteChar] = useState<CharacterItem | null>(null);
  const [menuGroup, setMenuGroup] = useState<GroupItem | null>(null);
  const [confirmDeleteGroup, setConfirmDeleteGroup] = useState<GroupItem | null>(null);
  const [deleteGroupError, setDeleteGroupError] = useState("");
  const [imageEditChar, setImageEditChar] = useState<CharacterItem | null>(null);
  const [menuChar, setMenuChar] = useState<CharacterItem | null>(null);
  const [editSettingsChar, setEditSettingsChar] = useState<CharacterItem | null>(null);
  const [renameChar, setRenameChar] = useState<CharacterItem | null>(null);
  const [categoryAssignChar, setCategoryAssignChar] = useState<CharacterItem | null>(null);
  const [showCategoryManage, setShowCategoryManage] = useState(false);
  const [showThemeColor, setShowThemeColor] = useState(false);
  // グループ一覧のページ（10件/ページ、設計書 v2.0 / A）。
  const [groupPage, setGroupPage] = useState(sessionGroupPage);
  const changeGroupPage = (p: number) => {
    sessionGroupPage = p;
    setGroupPage(p);
  };
  // 「お気に入りのみ表示」トグル。切り替えたら先頭ページへ戻す。
  const [groupFavoritesOnly, setGroupFavoritesOnly] = useState(sessionGroupFavoritesOnly);
  const changeGroupFavoritesOnly = (v: boolean) => {
    sessionGroupFavoritesOnly = v;
    setGroupFavoritesOnly(v);
    changeGroupPage(0);
  };
  // 個人一覧のページ（100人/ページ）。検索・カテゴリ絞り込み・並び替えを
  // 変えた時は先頭ページへ戻す（resetCharPage）。
  const [charPage, setCharPage] = useState(sessionCharPage);
  const resetCharPage = () => {
    sessionCharPage = 0;
    setCharPage(0);
  };
  // 逐次取得の実行: 個人タブで全件データがまだ無い間、条件（chunkParams）の
  // 表示中ページの先頭から単位ごとに取得して追加表示する（100人/ページの
  // ページ分けは検索・絞り込み・並び替え適用後の列に対して行う）。
  // タブを離れたら中断し、戻ったら届いた分から再開する。条件が変わったら
  // そのページの先頭から取り直す。
  // そのページの全単位が届いたら（または失敗したら）全件取得を始める。
  const chunkLoadRef = useRef<ChunkLoad | null>(null);
  chunkLoadRef.current = chunkLoad;
  useEffect(() => {
    if (homeLoaded || homeTab !== "personal") return;
    const prev = chunkLoadRef.current;
    const resumable =
      prev && prev.params === chunkParams && !prev.done && !prev.failed ? prev : null;
    if (prev && prev.params === chunkParams && (prev.done || prev.failed)) return;
    let cancelled = false;
    void (async () => {
      let items: CharacterItem[] = resumable ? [...resumable.items] : [];
      let total: number | null = resumable?.total ?? null;
      // 2単位目以降は、最初の応答で分かった実効の並び替えを明示して
      // 条件を固定する（途中で保存設定が変わっても順番を崩さない）。
      let effectiveSort = resumable?.prefs?.sort ?? chunkParams.sort;
      let effectiveDir = resumable?.prefs?.dir ?? chunkParams.sortDir;
      // このページで取る人数（総数が分かるまでは未定）。
      const pageStart = chunkParams.page * CHAR_PAGE_SIZE;
      const pageTarget = () =>
        total === null ? null : Math.max(0, Math.min(CHAR_PAGE_SIZE, total - pageStart));
      try {
        while (!cancelled && (total === null || items.length < (pageTarget() ?? 0))) {
          const target = pageTarget();
          const limit = Math.min(
            items.length === 0 ? CHAR_CHUNK_FIRST : CHAR_CHUNK_STEP,
            target === null ? CHAR_PAGE_SIZE : target - items.length,
          );
          const res = await api.listHomeCharacters({
            offset: pageStart + items.length,
            limit,
            sort: effectiveSort,
            sort_dir: effectiveDir,
            search: chunkParams.search,
            category_filter: chunkParams.categoryFilter,
          });
          if (cancelled) return;
          effectiveSort = res.char_sort;
          effectiveDir = res.char_sort_dir;
          total = res.total;
          // 保持していたページが総数の範囲外（キャラが減った等）なら、
          // 最終ページへ寄せて取り直す。
          if (total > 0 && pageStart >= total) {
            const lastPage = Math.ceil(total / CHAR_PAGE_SIZE) - 1;
            sessionCharPage = lastPage;
            setCharPage(lastPage);
            setChunkParams((prev) => ({ ...prev, page: lastPage }));
            return;
          }
          const seen = new Set(items.map((c) => c.id));
          items = [...items, ...res.characters.filter((c) => !seen.has(c.id))];
          const done = items.length >= (pageTarget() ?? 0);
          setChunkLoad({
            params: chunkParams,
            items,
            total,
            totalCharacters: res.total_characters,
            categories: res.categories,
            prefs: { sort: res.char_sort, dir: res.char_sort_dir, compact: res.char_compact },
            done,
            failed: false,
          });
          if (done) {
            setFullHomeWanted(true);
            return;
          }
          if (res.characters.length === 0) break;
        }
        // 総数に届かないまま空の単位が返った場合も、全件取得へ切り替える。
        if (!cancelled) setFullHomeWanted(true);
      } catch {
        if (cancelled) return;
        // 逐次取得に失敗したら、全件取得に任せる（表示は読み込み中のまま）。
        setChunkLoad((cur) =>
          cur && cur.params === chunkParams
            ? { ...cur, failed: true }
            : {
                params: chunkParams,
                items,
                total,
                totalCharacters: null,
                categories: [],
                prefs: null,
                done: false,
                failed: true,
              },
        );
        setFullHomeWanted(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [chunkParams, homeTab, homeLoaded]);
  // 逐次取得中に検索・絞り込み・並び替え・ページが変わったら、新しい条件で
  // そのページの先頭から取り直す。全件データがある時は画面側の
  // 絞り込み・並び替え・ページ分けだけで即座に反映できるため何もしない。
  // 逐次取得が終わった後でも全件データがまだ無ければ取り直す
  // （ページ送りで次のページを段階表示するため）。
  const restartChunkLoad = (patch: Partial<ChunkParams>) => {
    if (homeLoaded) return;
    setChunkParams((prev) => ({ ...prev, ...patch }));
  };
  // 個人一覧のページ送り。1ページが長いため、移動したら先頭へ戻す。
  const changeCharPage = (p: number) => {
    sessionCharPage = p;
    setCharPage(p);
    restartChunkLoad({ page: p });
    scrollToPageTop();
  };
  // スケジューリング（設計書 v2.0 / B）: 一覧と編集シート。
  const schedulesQuery = useQuery({ queryKey: ["schedules"], queryFn: () => api.listSchedules({}), refetchInterval: 30000, refetchOnWindowFocus: false, enabled: homeTab === "group" });
  const [scheduleSheet, setScheduleSheet] = useState<{ mode: "create" } | { mode: "edit"; schedule: ScheduleItem } | null>(null);
  // 全体設定（v2.1）: 返信が届いたらClaudeへ通知する ON/OFF。サーバ側（meta）に保存する。
  // 返信を考えるAI（v3.5）: reply_engine（claude / muse）と、claude の時の
  // モデル claude_model も同じ全体設定に含まれる。全項目をまとめて送る。
  const globalSettings = useQuery({ queryKey: ["global-settings"], queryFn: () => api.getGlobalSettings({ device_key: deviceKey() }), staleTime: 60000, refetchOnWindowFocus: false });
  const saveGlobalSettings = useMutation({
    mutationFn: async (
      v: Omit<GlobalSettings, "theme_color"> & { theme_color?: GlobalSettings["theme_color"]; device_key: string },
    ) => await api.saveGlobalSettings(v),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["global-settings"] }),
  });
  const settingsNotify = globalSettings.data?.notify_reply ?? false;
  const settingsEngine = globalSettings.data?.reply_engine ?? "muse";
  const settingsModel = globalSettings.data?.claude_model ?? "sonnet";
  const settingsTheme = globalSettings.data?.theme_color ?? "default";
  // 自動削除（既定 OFF・保持期間90日）とアバター管理連携（既定 OFF。
  // 既存データのある環境ではサーバ側で ON が維持される）は、未取得の間も
  // 既定値で表示する。
  const settingsAutoDelete = globalSettings.data?.group_auto_delete_enabled ?? false;
  const settingsRetentionDays = globalSettings.data?.group_retention_days ?? 90;
  const settingsAvatarLink = globalSettings.data?.avatar_link_enabled ?? false;
  // テーマカラーはデバイスごとに保存するため、テーマ自体を変更した時だけ
  // theme_color を送る（他の設定の保存で、引き継いだテーマがこのデバイス
  // の値として固定されてしまわないようにする）。
  const saveSettings = (patch: Partial<GlobalSettings>) =>
    saveGlobalSettings.mutate({
      notify_reply: settingsNotify,
      reply_engine: settingsEngine,
      claude_model: settingsModel,
      group_auto_delete_enabled: settingsAutoDelete,
      group_retention_days: settingsRetentionDays,
      avatar_link_enabled: settingsAvatarLink,
      ...patch,
      device_key: deviceKey(),
    });
  // テーマカラーは選んだ瞬間に全体へ反映する（App が同じクエリを見て
  // data-theme-color を切り替える）。保存に失敗したら再取得で戻る。
  const changeThemeColor = (v: GlobalSettings["theme_color"]) => {
    queryClient.setQueryData<GlobalSettings>(["global-settings"], (old) =>
      old ? { ...old, theme_color: v } : old,
    );
    saveSettings({ theme_color: v });
  };

  // 並び替え・簡易表示の選択はサーバ側（meta）に保存し、次回開いた時に復元する
  // （永続化の正はサーバ値。B-7 で localStorage の読み書きは撤去した）。
  // 利用者がこの画面で変更した後は、サーバ値で上書きしない（prefsTouchedRef）。
  // 変更時はセッション内ストアと一覧キャッシュにも即時反映し、チャット画面へ
  // 遷移して戻った時も手動更新なしで選択中の並び順で表示されるようにする
  // （設計書 v1.8 / 4.8章）。
  const prefsTouchedRef = useRef(sessionSort !== null || sessionSortDir !== null || sessionCompact !== null);
  const savePrefs = useMutation({
    mutationFn: async (p: { char_sort: CharSort; char_sort_dir: CharSortDir; char_compact: boolean }) =>
      await api.saveListPrefs(p),
  });
  // 表示設定のサーバ値は、全件取得より先に逐次取得の最初の単位でも届く。
  const serverSort = home.data?.char_sort ?? chunkLoad?.prefs?.sort;
  const serverSortDir = home.data?.char_sort_dir ?? chunkLoad?.prefs?.dir;
  const serverCompact = home.data?.char_compact ?? chunkLoad?.prefs?.compact;
  // サーバ保存の並び替え・簡易表示は描画前に反映する（useLayoutEffect）。
  // 描画後だと、初期値（カード表示）のセルが一瞬大きく出てから簡易表示の
  // 行へ縮むチカつきになる（2026-12-11、利用者報告）。
  useLayoutEffect(() => {
    if (prefsTouchedRef.current || serverSort === undefined || serverSortDir === undefined || serverCompact === undefined) return;
    sessionSort = serverSort;
    sessionSortDir = serverSortDir;
    sessionCompact = serverCompact;
    setSort(serverSort);
    setSortDir(serverSortDir);
    setCompact(serverCompact);
  }, [serverSort, serverSortDir, serverCompact]);

  const changeSort = (v: CharSort) => {
    prefsTouchedRef.current = true;
    sessionSort = v;
    setSort(v);
    // 一覧キャッシュにも即時反映する（戻ってきた時に古い値で上書きされないように）。
    queryClient.setQueryData<Home>(["home"], (old) => (old ? { ...old, char_sort: v } : old));
    resetCharPage();
    restartChunkLoad({ sort: v, page: 0 });
    savePrefs.mutate({ char_sort: v, char_sort_dir: sortDir, char_compact: compact });
  };
  const changeSortDir = (v: CharSortDir) => {
    prefsTouchedRef.current = true;
    sessionSortDir = v;
    setSortDir(v);
    queryClient.setQueryData<Home>(["home"], (old) => (old ? { ...old, char_sort_dir: v } : old));
    resetCharPage();
    restartChunkLoad({ sortDir: v, page: 0 });
    savePrefs.mutate({ char_sort: sort, char_sort_dir: v, char_compact: compact });
  };
  const changeCompact = (v: boolean) => {
    prefsTouchedRef.current = true;
    sessionCompact = v;
    setCompact(v);
    queryClient.setQueryData<Home>(["home"], (old) => (old ? { ...old, char_compact: v } : old));
    savePrefs.mutate({ char_sort: sort, char_sort_dir: sortDir, char_compact: v });
  };

  // 検索・カテゴリ絞り込みの変更。逐次取得中は新しい条件で取り直す
  // （検索は入力のたびに取り直さないよう少し待つ）。
  const searchRestartTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const changeSearchQuery = (v: string) => {
    setSearchQuery(v);
    resetCharPage();
    if (searchRestartTimerRef.current) clearTimeout(searchRestartTimerRef.current);
    searchRestartTimerRef.current = setTimeout(() => restartChunkLoad({ search: v, page: 0 }), 300);
  };
  const changeCategoryFilter = (v: CategoryFilter) => {
    setCategoryFilter(v);
    resetCharPage();
    restartChunkLoad({ categoryFilter: v, page: 0 });
  };
  // キャラ情報の出力は全キャラが対象のため、逐次表示中（全件取得前）に
  // 開こうとしたら全件取得を始めて、届いてから開く。
  const [pendingCharExport, setPendingCharExport] = useState(false);
  const openCharExport = () => {
    if (homeLoaded) {
      setShowCharExport(true);
    } else {
      setPendingCharExport(true);
      setFullHomeWanted(true);
    }
  };
  useEffect(() => {
    if (homeLoaded && pendingCharExport) {
      setPendingCharExport(false);
      setShowCharExport(true);
    }
  }, [homeLoaded, pendingCharExport]);

  // 会話を開く時は、一覧キャッシュの未読をその場で0にしてから遷移する。
  // サーバ側の既読化は会話画面の状態取得でも行われるが、一覧へ戻った時に
  // キャッシュの古い未読件数が残ってバッジが消えない事象への対策として、
  // 遷移時点で楽観的に消し、裏で再取得してサーバ値と一致させる。
  const openView = (v: View) => {
    if (v.kind === "chat") {
      queryClient.setQueryData<Home>(["home"], (old) =>
        old ? { ...old, characters: old.characters.map((c) => (c.id === v.characterId ? { ...c, unread_count: 0 } : c)) } : old,
      );
    } else if (v.kind === "group") {
      queryClient.setQueryData<Home>(["home"], (old) =>
        old ? { ...old, groups: old.groups.map((g) => (g.id === v.groupId ? { ...g, unread_count: 0 } : g)) } : old,
      );
    }
    go(v);
  };

  const deleteChar = useMutation({
    mutationFn: async (id: number) => await api.deleteCharacter({ character_id: id }),
    onSuccess: () => {
      setConfirmDeleteChar(null);
      queryClient.invalidateQueries({ queryKey: ["home"] });
    },
  });
  // グループ一覧からの削除（ローカル改善: 上流リポジトリには無い）。
  // 実処理は既存の deleteGroup を使う。生成中などサーバ側の制約で削除できない
  // 場合は、そのエラーを確認ダイアログの下ではなく一覧付近に表示して分かるようにする。
  const deleteGroupFromList = useMutation({
    mutationFn: async (id: number) => await api.deleteGroup({ group_id: id }),
    onSuccess: () => {
      setConfirmDeleteGroup(null);
      setMenuGroup(null);
      setDeleteGroupError("");
      queryClient.invalidateQueries({ queryKey: ["home"] });
      queryClient.invalidateQueries({ queryKey: ["schedules"] });
    },
    onError: (e) => {
      setConfirmDeleteGroup(null);
      setDeleteGroupError(errMsg(e, T.home.groupDeleteFailed));
    },
  });
  // グループの「今すぐランダム作成」（ローカル改善#7改訂: 上流リポジトリには無い）。
  // 抽選・人数決定・ゲスト/モブ/ナレーションのフラグ・自動命名はサーバ側の
  // 共通経路（スケジュールの新規チャット型と同じ createRandomGroup）に任せ、
  // クライアント側では抽選しない。作成のみで生成は開始しない。
  // 成功したらそのグループ画面へ遷移する。
  const [autoCreateError, setAutoCreateError] = useState("");
  const autoCreateGroup = useMutation({
    mutationFn: async () => await api.createRandomGroupNow({}),
    onSuccess: (r) => {
      setAutoCreateError("");
      queryClient.invalidateQueries({ queryKey: ["home"] });
      openView({ kind: "group", groupId: r.id, unreadFromSeq: null });
    },
    onError: (e) => setAutoCreateError(errMsg(e, T.home.groupCreateFailed)),
  });
  // 「スケジュールで自動作成」ボタン: 同じグループタブ内にあるスケジュール
  // 管理セクションへのスクロール先。
  const scheduleSectionRef = useRef<HTMLDivElement>(null);
  const { importKick, importStatus, now: importNow } = useImportStatus();
  const [importBannerDismissedFor, setImportBannerDismissedFor] = useState<string | null>(null);
  const importFinishedKey = importStatus.data?.finished_at ?? null;

  // タブと個人タブのコントロール（見出し・検索・並び替え・カテゴリ）は
  // キャラ一覧の読み込みを待たず先に表示する（2026-12-11、利用者要望）。
  // 読み込み中は同じ大きさのまま無効化して出し、データが届いた時に
  // 位置や大きさが変わらないようにする。仮のセル（骨格）は出さない:
  // 簡易表示かどうかが分かる前に仮セルを出すと、実セルへ切り替わる瞬間に
  // 大きさが変わってチカつくため、一覧の場所には読み込み表示だけを置く。
  const tabBar = (
    <div className="mt-4 flex rounded-full p-1" style={{ background: "var(--surface-alt)" }} role="tablist" aria-label={T.home.tabListAria}>
      {(
        [
          { key: "personal", label: T.home.tabPersonal },
          { key: "group", label: T.home.tabGroup },
          { key: "novel", label: T.home.tabNovel },
        ] as const
      ).map((t) => (
        <button
          key={t.key}
          type="button"
          role="tab"
          aria-selected={homeTab === t.key}
          onClick={() => changeHomeTab(t.key)}
          className="flex-1 rounded-full px-4 py-2 font-bold"
          style={
            homeTab === t.key
              ? { background: "var(--surface)", color: "var(--text)", boxShadow: "0 1px 4px rgba(20,10,40,0.18)" }
              : { background: "transparent", color: "var(--dim)" }
          }
        >
          {t.label}
        </button>
      ))}
    </div>
  );
  const personalControls = (disabled: boolean, cats: CategoryItem[], showFilters: boolean) => (
    <>
      <div className="mt-4 flex items-center justify-between">
        <h2 className="font-display text-xl font-black" style={{ color: "var(--text)" }}>{T.home.charactersHeading}</h2>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            disabled={disabled}
            onClick={() => setShowOtherMenu(true)}
            className="rounded-full px-4 py-2 text-sm font-bold disabled:opacity-50"
            style={{ background: "var(--surface-alt)", color: "var(--text)" }}
          >
            {T.home.other}
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => setShowImport(true)}
            className="rounded-full px-4 py-2 text-sm font-bold disabled:opacity-50"
            style={{ background: "var(--surface-alt)", color: "var(--text)" }}
          >
            {T.home.addCharacter}
          </button>
        </div>
      </div>
      {showFilters && (
        <div className="mt-3">
          <label className="sr-only" htmlFor="char-search">{T.home.searchLabel}</label>
          <input
            id="char-search"
            {...FIELDS.listHomeCharacters.search}
            type="search"
            disabled={disabled}
            value={searchQuery}
            onChange={(e) => changeSearchQuery(e.target.value)}
            placeholder={T.home.searchPlaceholder}
            className="w-full rounded-full px-4 py-2 text-sm disabled:opacity-50"
            style={{ background: "var(--surface)", color: "var(--text)", border: "1px solid var(--border)" }}
          />
        </div>
      )}
      {showFilters && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <label className="text-xs font-bold" style={{ color: "var(--dim)" }} htmlFor="char-sort">{T.home.sortLabel}</label>
          <select
            id="char-sort"
            disabled={disabled}
            value={sort}
            onChange={(e) => changeSort(e.target.value as CharSort)}
            className="rounded-full px-3 py-1.5 text-sm font-bold disabled:opacity-50"
            style={{ background: "var(--surface)", color: "var(--text)", border: "1px solid var(--border)" }}
          >
            <option value="added">{T.home.sortAdded}</option>
            <option value="gojuon">{T.home.sortGojuon}</option>
            <option value="recent">{T.home.sortRecent}</option>
          </select>
          <label className="sr-only" htmlFor="char-sort-dir">{T.home.sortDirLabel}</label>
          <select
            id="char-sort-dir"
            disabled={disabled}
            value={sortDir}
            onChange={(e) => changeSortDir(e.target.value as CharSortDir)}
            className="rounded-full px-3 py-1.5 text-sm font-bold disabled:opacity-50"
            style={{ background: "var(--surface)", color: "var(--text)", border: "1px solid var(--border)" }}
          >
            <option value="asc">{T.home.sortAsc}</option>
            <option value="desc">{T.home.sortDesc}</option>
          </select>
          <button
            type="button"
            disabled={disabled}
            onClick={() => changeCompact(!compact)}
            aria-pressed={compact}
            className="rounded-full px-3 py-1.5 text-sm font-bold disabled:opacity-50"
            style={{
              background: "var(--surface)",
              color: "var(--text)",
              border: "1px solid var(--border)",
            }}
          >
            {T.home.compactToggle(compact)}
          </button>
          <CategoryFilterSelect id="char-category-filter" categories={cats} value={categoryFilter} onChange={changeCategoryFilter} fixedWidth disabled={disabled} />
        </div>
      )}
    </>
  );
  const homeLoadingBlock = (
    <div className="mt-4 flex h-40 items-center justify-center" role="status" aria-label={T.common.loading}>
      <p className="text-sm" style={{ color: "var(--dim)" }}>{T.common.loading}</p>
    </div>
  );
  const importBanners = (
    <>
      {importStatus.data?.state === "running" && (
        <div className="mt-3 rounded-2xl px-4 py-3 text-sm" style={{ background: "var(--accent-soft)", color: "var(--text)" }} role="status">
          {T.importStatus.runningBanner(
            importStatus.data.started_at
              ? formatElapsed(elapsedSecondsSince(importStatus.data.started_at, importNow))
              : "",
          )}
        </div>
      )}
      {importStatus.data && (importStatus.data.state === "done" || importStatus.data.state === "failed") && importFinishedKey && importBannerDismissedFor !== importFinishedKey && importStatus.data.finished_at && Date.now() - new Date(importStatus.data.finished_at).getTime() < 10 * 60 * 1000 && (
        <div className="mt-3 flex items-start gap-2 rounded-2xl px-4 py-3 text-sm" style={{ background: "var(--accent-soft)", color: importStatus.data.state === "failed" ? "var(--danger)" : "var(--text)" }} role="status">
          <p className="min-w-0 flex-1">
            {importStatus.data.state === "done" ? T.importStatus.doneBanner(importStatus.data.note) : T.importStatus.failedBanner(importStatus.data.note)}
          </p>
          <button type="button" onClick={() => setImportBannerDismissedFor(importFinishedKey)} aria-label={T.importStatus.dismissAria} className="shrink-0 text-sm font-bold" style={{ color: "var(--dim)" }}>
            ×
          </button>
        </div>
      )}
      {importStatus.data && importStatus.data.image_failures.length > 0 && (
        <div className="mt-3 rounded-2xl px-4 py-3 text-sm font-bold" style={{ background: "var(--accent-soft)", color: "var(--danger)" }} role="alert">
          {T.importStatus.imageFailedNotice(importStatus.data.image_failures.length)}
        </div>
      )}
    </>
  );
  // お気に入りの印（2026-12-04）: セルの右上に★を重ねて表示する。
  // タップは素通しさせる（pointer-events-none）。
  const renderFavoriteStar = (small: boolean = false) => (
    <span
      className={`pointer-events-none absolute leading-none ${small ? "top-1.5 right-1.5 text-xs" : "top-2 right-2 text-sm"}`}
      role="img"
      aria-label={T.home.favoriteMarkAria}
    >
      ★
    </span>
  );

  // キャラ1件の描画（簡易表示の行／カード表示）。
  // セルの高さは最初から固定する（2026-12-11、チカつき対策）: 行は60px、
  // カードは180px（2026-12-12、下側の余白を詰めて220pxから縮めた。
  // 全カード同じ高さで、キャラごとにばらつかない）。カードでは状態
  // バッジをカテゴリチップと同じ行に置き、本文プレビューが無いキャラは
  // プレビューの空き枠を残さずタグをその位置まで繰り上げる。画像の
  // 読み込み完了や順次表示の追加で大きさが変わることはない。
  const renderCharRow = (c: CharacterItem, categoryNameById: Map<number, string>, eager: boolean = false) => (
    <div
      key={c.id}
      className="list-cell relative flex h-[60px] shrink-0 items-center gap-3 overflow-hidden rounded-2xl px-3 py-2"
      style={{
        background: "var(--surface)",
        // グループ一覧と同じく、自動が有効で残り回数が残っている間だけ
        // 明るい青の枠を付ける。残り0では通常表示に戻る（透明な枠で幅を
        // そろえ、枠の有無でレイアウトがずれないようにする）。
        border: autoFrameActive(c.auto_topic_active, c.auto_topic_remaining)
          ? "2px solid var(--auto-frame)"
          : "2px solid transparent",
      }}
    >
      {c.is_favorite && renderFavoriteStar(true)}
      <button
        type="button"
        onClick={() => openView({ kind: "chat", characterId: c.id, unreadFromSeq: c.first_unread_seq })}
        className="list-cell-main flex h-full min-w-0 flex-1 items-center gap-3 text-left"
        aria-label={T.home.openChatAria(c.display_name, c.unread_count)}
      >
        <span className="relative block h-10 w-10 shrink-0">
          <Avatar imageUrl={c.image_url} name={c.display_name} themeColor={c.theme_color} size={40} eager={eager} />
          <UnreadBadge count={c.unread_count} size="sm" />
        </span>
        <span className="flex h-10 min-w-0 flex-1 flex-col justify-center">
          <span className="flex h-6 min-w-0 shrink-0 items-center gap-2">
            <span className="font-display min-w-0 truncate text-base leading-6 font-bold" style={{ color: "var(--text)" }}>{c.display_name}</span>
            <AutoRemainingBadge active={c.auto_topic_active} remaining={c.auto_topic_remaining} />
          </span>
          <span className="block h-4 shrink-0 truncate text-xs leading-4" style={{ color: "var(--dim)" }}>{c.last_message_preview}</span>
        </span>
        {<CategoryChips ids={c.category_ids} nameById={categoryNameById} align="end" />}
        <StatusBadge status={c.request_status} />
        <UnrepliedBadge count={c.unreplied_count} status={c.request_status} />
      </button>
      <button
        type="button"
        onClick={() => setMenuChar(c)}
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full"
        style={{ background: "var(--surface-alt)", color: "var(--dim)" }}
        aria-label={T.home.settingsAria(c.display_name)}
      >
        <GearIcon />
      </button>
    </div>
  );

  const renderCharCard = (c: CharacterItem, categoryNameById: Map<number, string>, eager: boolean = false) => {
    const hasPreview = c.last_message_preview.trim() !== "";
    const hasTags = c.category_ids.some((id) => categoryNameById.has(id));
    const hasStatus =
      c.request_status === "pending" ||
      c.request_status === "processing" ||
      c.request_status === "failed" ||
      (c.unreplied_count > 0 && c.request_status === "none");
    return (
    <div
      key={c.id}
      className="list-cell relative h-[180px] overflow-hidden rounded-3xl px-3 py-3"
      style={{
        background: "var(--surface)",
        // 簡易表示の行と同じく、自動の残り回数が残っている間だけ枠を付ける。
        border: autoFrameActive(c.auto_topic_active, c.auto_topic_remaining)
          ? "2px solid var(--auto-frame)"
          : "2px solid transparent",
      }}
    >
      {c.is_favorite && renderFavoriteStar()}
      <button
        type="button"
        onClick={() => openView({ kind: "chat", characterId: c.id, unreadFromSeq: c.first_unread_seq })}
        className="list-cell-main flex h-full w-full flex-col items-center gap-1.5 text-center"
        aria-label={T.home.openChatAria(c.display_name, c.unread_count)}
      >
        <span className="relative block h-[72px] w-[72px] shrink-0">
          <Avatar imageUrl={c.image_url} name={c.display_name} themeColor={c.theme_color} size={72} eager={eager} />
          <UnreadBadge count={c.unread_count} size="lg" />
        </span>
        <span className="flex h-6 w-full min-w-0 shrink-0 items-center justify-center gap-2">
          <span className="font-display min-w-0 truncate text-base leading-6 font-bold" style={{ color: "var(--text)" }}>{c.display_name}</span>
          <AutoRemainingBadge active={c.auto_topic_active} remaining={c.auto_topic_remaining} />
        </span>
        {/* 本文が無いキャラは空き枠を残さず、下のタグ行をここまで
            繰り上げる。 */}
        {hasPreview && (
          <span className="block h-4 w-full shrink-0 truncate text-xs leading-4" style={{ color: "var(--dim)" }}>{c.last_message_preview}</span>
        )}
        {/* タグと状態バッジは同じ行に置く。タグが多い・名前が長い時は
            チップを切り詰め、残りは「+N」で示す。どちらも無い時は行
            自体を出さない（最後の行なので、後から状態が付いても上の
            要素の位置は動かない）。 */}
        {(hasTags || hasStatus) && (
          <span className="flex h-5 w-full shrink-0 items-center justify-center gap-1 overflow-hidden">
            {hasTags && <CategoryChips ids={c.category_ids} nameById={categoryNameById} align="center" fit />}
            <StatusBadge status={c.request_status} />
            <UnrepliedBadge count={c.unreplied_count} status={c.request_status} />
          </span>
        )}
      </button>
      <button
        type="button"
        onClick={() => setMenuChar(c)}
        className="absolute top-2 left-2 flex h-9 w-9 items-center justify-center rounded-full"
        style={{ background: "var(--surface-alt)", color: "var(--dim)" }}
        aria-label={T.home.settingsAria(c.display_name)}
      >
        <GearIcon />
      </button>
    </div>
    );
  };

  // シート類は逐次表示中（全件取得前）でも開けるよう、両方の描画で共用する。
  // 全キャラを必要とするシート（出力・グループ作成）は、全件取得が済むまで
  // 開くのを待つ（openCharExport）。それ以外は届いた分のキャラ・カテゴリで足りる。
  const sheetCharacters = home.data?.characters ?? chunkLoad?.items ?? [];
  const sheetCategories = home.data?.categories ?? chunkLoad?.categories ?? [];
  const sheets = (
    <>
      {showImport && (
        <ImportSheet
          onClose={() => setShowImport(false)}
          onCreateNew={() => { setShowImport(false); setShowCreate(true); }}
        />
      )}
      {showCreate && <CharacterCreateSheet onClose={() => setShowCreate(false)} />}
      {showOtherMenu && (
        <OtherMenuSheet
          onClose={() => setShowOtherMenu(false)}
          onThemeColor={() => { setShowThemeColor(true); setShowOtherMenu(false); }}
          onExportCharacters={() => { openCharExport(); setShowOtherMenu(false); }}
          onCategoryManage={() => { setShowCategoryManage(true); setShowOtherMenu(false); }}
          avatarLinkEnabled={settingsAvatarLink}
          importRunning={importKick.isPending || importStatus.data?.state === "running"}
          onBulkImport={() => { importKick.mutate(); setShowOtherMenu(false); }}
        />
      )}
      {showThemeColor && (
        <ThemeColorSheet
          value={settingsTheme}
          disabled={globalSettings.isPending}
          saveFailed={saveGlobalSettings.isError}
          onChange={changeThemeColor}
          onClose={() => setShowThemeColor(false)}
        />
      )}
      {showCharExport && (
        <CharacterExportSheet characters={sheetCharacters} categories={sheetCategories} sort={sort} sortDir={sortDir} onClose={() => setShowCharExport(false)} />
      )}
      {showCreateGroup && (
        <CreateGroupSheet characters={sheetCharacters} categories={sheetCategories} onClose={() => setShowCreateGroup(false)} go={openView} />
      )}
      {scheduleSheet && schedulesQuery.data && (
        <ScheduleEditSheet
          initial={scheduleSheet.mode === "edit" ? scheduleSheet.schedule : null}
          eligibleGroups={schedulesQuery.data.eligible_groups}
          categories={sheetCategories}
          onClose={() => setScheduleSheet(null)}
        />
      )}
      {showCategoryManage && (
        <CategoryManageSheet categories={sheetCategories} onClose={() => setShowCategoryManage(false)} />
      )}
      {menuChar && (
        <CharacterMenuSheet
          character={menuChar}
          onClose={() => setMenuChar(null)}
          onEditSettings={() => { setEditSettingsChar(menuChar); setMenuChar(null); }}
          onEditImage={() => { setImageEditChar(menuChar); setMenuChar(null); }}
          onRename={() => { setRenameChar(menuChar); setMenuChar(null); }}
          onSetCategory={() => { setCategoryAssignChar(menuChar); setMenuChar(null); }}
          onDelete={() => { setConfirmDeleteChar(menuChar); setMenuChar(null); }}
        />
      )}
      {categoryAssignChar && (
        <CategoryAssignSheet
          character={categoryAssignChar}
          categories={sheetCategories}
          onClose={() => setCategoryAssignChar(null)}
        />
      )}
      {editSettingsChar && (
        <CharacterSettingsEditSheet character={editSettingsChar} onClose={() => setEditSettingsChar(null)} />
      )}
      {renameChar && (
        <RenameCharacterSheet character={renameChar} onClose={() => setRenameChar(null)} />
      )}
      {imageEditChar && (
        <ImageEditSheet
          characterId={imageEditChar.id}
          characterName={imageEditChar.display_name}
          currentImageUrl={imageEditChar.image_url}
          sourceImageUrl={imageEditChar.source_image_url}
          onClose={() => setImageEditChar(null)}
        />
      )}
      {confirmDeleteChar && (
        <ConfirmSheet
          title={T.home.deleteCharacterTitle(confirmDeleteChar.display_name)}
          body={T.home.deleteCharacterBody}
          confirmLabel={T.common.deleteConfirm}
          busy={deleteChar.isPending}
          onCancel={() => setConfirmDeleteChar(null)}
          onConfirm={() => deleteChar.mutate(confirmDeleteChar.id)}
        />
      )}
      {menuGroup && (
        <GroupListMenuSheet
          group={menuGroup}
          onClose={() => setMenuGroup(null)}
          onDelete={() => { setConfirmDeleteGroup(menuGroup); setMenuGroup(null); }}
        />
      )}
      {confirmDeleteGroup && (
        <ConfirmSheet
          title={T.group.deleteConfirmTitle}
          body={T.group.deleteConfirmBody}
          confirmLabel={T.common.deleteConfirm}
          busy={deleteGroupFromList.isPending}
          onCancel={() => setConfirmDeleteGroup(null)}
          onConfirm={() => deleteGroupFromList.mutate(confirmDeleteGroup.id)}
        />
      )}
    </>
  );

  // 全件データがまだ無い間: 個人タブは逐次取得で届いた分を上から表示し、
  // グループタブは読み込み表示、小説タブはそのまま一覧を出す。
  // タブ・検索・並び替え・カテゴリは先行表示し、最初の単位が届くまでは
  // 無効化しておく（届いたら操作でき、条件変更で取り直す）。
  if (!home.data) {
    const chunkItems = chunkLoad?.items ?? [];
    const chunkCategories = chunkLoad?.categories ?? [];
    const chunkCategoryNameById = new Map(chunkCategories.map((c) => [c.id, c.name]));
    const chunkReady = chunkLoad != null && !chunkLoad.failed;
    const chunkEmpty =
      chunkLoad != null &&
      chunkLoad.total === 0 &&
      chunkLoad.totalCharacters != null &&
      chunkLoad.totalCharacters > 0;
    // 逐次表示中のページ送り。総数は最初の単位の応答で分かるため、
    // それ以降は100人を超えていればグループ一覧と同じ形で出す。
    // 表示中の項目が属するページは chunkLoad.params.page が正
    // （ページ送り直後、取り直しの最初の単位が届くまでは前のページの
    // 項目が出ているため）。
    const chunkTotal = chunkLoad?.total ?? 0;
    const chunkPageCount = Math.max(1, Math.ceil(chunkTotal / CHAR_PAGE_SIZE));
    const chunkPage = Math.min(chunkLoad?.params.page ?? charPage, chunkPageCount - 1);
    const loadErrorBlock = (
      <div className="px-4 py-12 text-center">
        <p className="text-sm" style={{ color: "var(--danger)" }}>{T.common.loadFailed}</p>
        <button
          type="button"
          onClick={() => {
            // 逐次取得と全件取得の両方をやり直す。
            setChunkLoad(null);
            setChunkParams((prev) => ({ ...prev }));
            setFullHomeWanted(true);
            void home.refetch();
          }}
          className="mt-3 rounded-full px-5 py-2 font-bold"
          style={{ background: "var(--surface-alt)", color: "var(--text)" }}
        >
          {T.common.reload}
        </button>
      </div>
    );
    return (
      <main className="mx-auto w-full max-w-2xl px-4 pb-10">
        {tabBar}
        {importBanners}
        {homeTab === "personal" && (
          <section aria-label={T.home.charactersSectionAria}>
            {personalControls(
              !chunkReady,
              chunkCategories,
              chunkLoad?.totalCharacters == null || chunkLoad.totalCharacters > 0,
            )}
            {home.error && chunkItems.length === 0 ? (
              loadErrorBlock
            ) : chunkEmpty ? (
              <p className="mt-4 rounded-3xl p-5 text-sm" style={{ background: "var(--surface)", color: "var(--dim)" }}>
                {searchQuery.trim() !== "" ? T.home.searchEmpty : T.home.categoryFilterEmpty}
              </p>
            ) : chunkItems.length > 0 ? (
              <>
                {compact ? (
                  <div className="mt-4 flex flex-col gap-2">
                    {chunkItems.map((c, i) => renderCharRow(c, chunkCategoryNameById, i < 10))}
                  </div>
                ) : (
                  <div className="mt-4 grid auto-rows-[180px] grid-cols-2 gap-3 sm:grid-cols-3">
                    {chunkItems.map((c, i) => renderCharCard(c, chunkCategoryNameById, i < 10))}
                  </div>
                )}
                {!chunkLoad?.done && (
                  <p className="mt-4 text-center text-sm" role="status" style={{ color: "var(--dim)" }}>
                    {T.common.loading}
                  </p>
                )}
                <PageNav page={chunkPage} pageCount={chunkPageCount} total={chunkTotal} onChange={changeCharPage} />
                {home.error && (
                  <div className="mt-4 text-center">
                    <p className="text-sm" style={{ color: "var(--danger)" }}>{T.common.loadFailed}</p>
                    <button
                      type="button"
                      onClick={() => void home.refetch()}
                      className="mt-2 rounded-full px-5 py-2 font-bold"
                      style={{ background: "var(--surface-alt)", color: "var(--text)" }}
                    >
                      {T.common.reload}
                    </button>
                  </div>
                )}
              </>
            ) : (
              homeLoadingBlock
            )}
          </section>
        )}
        {homeTab === "group" && (
          <section aria-label={T.home.groupsSectionAria}>
            <div className="mt-4 flex items-center justify-between">
              <h2 className="font-display text-xl font-black" style={{ color: "var(--text)" }}>{T.home.groupsHeading}</h2>
            </div>
            {home.error ? loadErrorBlock : homeLoadingBlock}
          </section>
        )}
        {homeTab === "novel" && <NovelListSection go={go} />}
        <LastReadNovelFooter go={go} />
        {sheets}
      </main>
    );
  }
  const { characters, groups, categories } = home.data;
  const categoryNameById = new Map(categories.map((c) => [c.id, c.name]));

  // グループ一覧は更新された順（最終発言時刻の降順。自動生成分も含む）に並べ、
  // 10件ごとにページ分けする（設計書 v2.0 / A）。個人一覧は100人ごと。
  // お気に入り（2026-12-04）: お気に入りのグループは常に前に並び、
  // お気に入り同士の中では従来通り最終活動順に従う。
  const GROUP_PAGE_SIZE = 10;
  const sortedGroups = [...groups].sort((a, b) => {
    if (a.is_favorite !== b.is_favorite) return a.is_favorite ? -1 : 1;
    return b.last_activity_at !== a.last_activity_at
      ? b.last_activity_at.localeCompare(a.last_activity_at)
      : a.id - b.id;
  });
  // 「お気に入りのみ表示」が ON の間はお気に入りのグループだけに絞る
  // （並び順は従来どおり。OFF では全件表示に戻る）。
  const visibleGroups = groupFavoritesOnly ? sortedGroups.filter((g) => g.is_favorite) : sortedGroups;
  const groupPageCount = Math.max(1, Math.ceil(visibleGroups.length / GROUP_PAGE_SIZE));
  const safeGroupPage = Math.min(groupPage, groupPageCount - 1);
  const pageGroups = visibleGroups.slice(safeGroupPage * GROUP_PAGE_SIZE, safeGroupPage * GROUP_PAGE_SIZE + GROUP_PAGE_SIZE);

  // カテゴリ絞り込み＋並び替えを適用した表示用リスト（v1.25、階層対応 v1.26）。
  // カテゴリは複数設定できるため、絞り込みは「そのカテゴリ（子孫カテゴリを含む）に
  // 属するか」で判定する（charMatchesCategory）。親カテゴリを選ぶと、その子・孫
  // カテゴリのキャラも表示される。「すべて」は全員を並び替えだけでフラットに
  // 表示する。「未分類」はカテゴリが1つも無いキャラ。
  // グループ作成のキャラ選択はこの一覧設定とは独立（シート内でカテゴリ絞り込みを持ち、
  // 並びは常に五十音順。v1.23）。
  // 名前検索はこれらと重ねて適用する: 表示名に入力文字列を含むキャラだけに
  // 絞り、入力が空なら全員が対象になる。照合はひらがなとカタカナを区別しない
  // （検索語と表示名の両方を normalizeKanaForSearch でそろえる）。
  const searchNeedle = normalizeKanaForSearch(searchQuery.trim());
  const displayedCharacters: CharacterItem[] = sortCharactersBy(
    characters.filter(
      (c) =>
        charMatchesFilter(c, categories, categoryFilter) &&
        (searchNeedle === "" || normalizeKanaForSearch(c.display_name).includes(searchNeedle)),
    ),
    sort,
    sortDir,
  );
  // 100人/ページのページ分け（2026-12-11、利用者要望）。検索・カテゴリ
  // 絞り込み・並び替えを適用した後の列に対して分ける。100人以下では
  // ページ送り自体を出さない（PageNav が1ページの時は何も出さない）。
  const charPageCount = Math.max(1, Math.ceil(displayedCharacters.length / CHAR_PAGE_SIZE));
  const safeCharPage = Math.min(charPage, charPageCount - 1);
  const pageCharacters = displayedCharacters.slice(
    safeCharPage * CHAR_PAGE_SIZE,
    safeCharPage * CHAR_PAGE_SIZE + CHAR_PAGE_SIZE,
  );

  // 「今すぐランダム作成」の実行（ローカル改善#7改訂）。キャラが3人未満なら
  // 作成せず、理由と現在の人数を表示する（サーバ側でも同じ文言で弾く）。
  // 3人以上ならサーバ側の共通経路で即作成する（抽選はサーバ側）。
  const handleAutoCreateGroup = () => {
    // 3人未満の時は作成しない。理由と現在の人数は下の注記が常時表示する
    // ため、ここでエラー状態には入れない（入れると表示側の条件で隠れたまま
    // 残り、3人以上になった後に古いエラーが突然表示されてしまう）。
    if (characters.length < 3) return;
    setAutoCreateError("");
    autoCreateGroup.mutate();
  };

  return (
    <main className="mx-auto w-full max-w-2xl px-4 pb-10">
      {tabBar}
      {importBanners}
      {homeTab === "personal" && (
      <section aria-label={T.home.charactersSectionAria}>
        {personalControls(false, categories, characters.length > 0)}

        {characters.length === 0 ? (
          <div className="mt-4 rounded-3xl p-5" style={{ background: "var(--surface)" }}>
            <p className="text-sm leading-relaxed" style={{ color: "var(--dim)" }}>
              {T.home.noCharacters}
            </p>
            <div className="mt-4 flex flex-col gap-2">
              {settingsAvatarLink && (
              <>
              <button
                type="button"
                onClick={() => importKick.mutate()}
                disabled={importKick.isPending || importStatus.data?.state === "running"}
                className="rounded-full px-4 py-2.5 font-bold text-white disabled:opacity-50"
                style={{ background: "var(--accent)" }}
              >
                {importStatus.data?.state === "running" ? T.importStatus.running : T.home.bulkImport}
              </button>
              {importStatus.data?.state === "running" && (
                <p className="text-xs" style={{ color: "var(--dim)" }}>{T.importStatus.runningNote}</p>
              )}
              {importStatus.data?.state === "done" && importStatus.data.note && (
                <p className="text-xs" style={{ color: "var(--dim)" }}>{T.importStatus.doneNote(importStatus.data.note)}</p>
              )}
              {importStatus.data?.state === "failed" && (
                <p className="text-xs" style={{ color: "var(--danger)" }}>{T.importStatus.failedNote(importStatus.data.note)}</p>
              )}
              {importStatus.data && importStatus.data.image_failures.length > 0 && (
                <p className="text-xs font-bold" style={{ color: "var(--danger)" }} role="alert">{T.importStatus.imageFailedNotice(importStatus.data.image_failures.length)}</p>
              )}
              {importKick.isSuccess && importStatus.data?.state !== "running" && !importStatus.data?.note && (
                <p className="text-xs" style={{ color: "var(--dim)" }}>{T.home.importStarted}</p>
              )}
              </>
              )}
              <button
                type="button"
                onClick={() => setShowImport(true)}
                className="rounded-full px-4 py-2.5 font-bold"
                style={{ background: "var(--surface-alt)", color: "var(--text)" }}
              >
                {T.home.addByJson}
              </button>
            </div>
          </div>
        ) : displayedCharacters.length === 0 ? (
          <p className="mt-4 rounded-3xl p-5 text-sm" style={{ background: "var(--surface)", color: "var(--dim)" }}>
            {searchNeedle !== "" ? T.home.searchEmpty : T.home.categoryFilterEmpty}
          </p>
        ) : (
          <>
            {/* そのページの先頭10人の画像は優先的に読み込み、それ以外は遅延読み込み。 */}
            {compact ? (
              <div className="mt-4 flex flex-col gap-2">
                {pageCharacters.map((c, i) => renderCharRow(c, categoryNameById, i < 10))}
              </div>
            ) : (
              <div className="mt-4 grid auto-rows-[180px] grid-cols-2 gap-3 sm:grid-cols-3">
                {pageCharacters.map((c, i) => renderCharCard(c, categoryNameById, i < 10))}
              </div>
            )}
            <PageNav page={safeCharPage} pageCount={charPageCount} total={displayedCharacters.length} onChange={changeCharPage} />
          </>
        )}
      </section>
      )}

      {homeTab === "group" && (
      <>
      <section aria-label={T.home.groupsSectionAria}>
        <div className="mt-4 flex items-center justify-between gap-2">
          <h2 className="font-display text-xl font-black" style={{ color: "var(--text)" }}>{T.home.groupsHeading}</h2>
          {groups.length > 0 && (
            <button
              type="button"
              aria-pressed={groupFavoritesOnly}
              onClick={() => changeGroupFavoritesOnly(!groupFavoritesOnly)}
              className="shrink-0 rounded-full px-3 py-1.5 text-sm font-bold"
              style={
                groupFavoritesOnly
                  ? { background: "var(--accent-soft)", color: "var(--text)", border: "2px solid var(--accent)" }
                  : { background: "var(--surface)", color: "var(--dim)", border: "2px solid var(--border)" }
              }
            >
              ★ {T.home.favoritesOnly}
            </button>
          )}
        </div>
        {/* 作成エリア（ローカル改善#7改訂）: 手動作成の「グループを作る」を主役
            として一番大きく一番上に置き、その下に自動作成の段として一段小さい
            ボタンを2つ横並び・同格で置く（即座／スケジュールの2パターン）。 */}
        <div className="mt-3 rounded-3xl p-4" style={{ background: "var(--surface)", border: "1px solid var(--border)" }}>
          <button
            type="button"
            onClick={() => setShowCreateGroup(true)}
            disabled={characters.length < 1}
            className="w-full rounded-full px-4 py-3 text-base font-bold text-white disabled:opacity-40"
            style={{ background: "var(--accent)" }}
          >
            {T.home.createGroup}
          </button>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleAutoCreateGroup}
              disabled={autoCreateGroup.isPending}
              className="rounded-2xl px-3 py-2.5 text-left disabled:opacity-50"
              style={{ background: "var(--surface-alt)", color: "var(--text)" }}
              aria-label={T.home.randomCreateNow}
            >
              <span className="block text-sm font-bold">{autoCreateGroup.isPending ? T.home.randomCreating : T.home.randomCreateNow}</span>
              <span className="mt-0.5 block text-xs leading-relaxed" style={{ color: "var(--dim)" }}>{T.home.randomCreateNowDesc}</span>
            </button>
            <button
              type="button"
              onClick={() => scheduleSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })}
              className="rounded-2xl px-3 py-2.5 text-left"
              style={{ background: "var(--surface-alt)", color: "var(--text)" }}
              aria-label={T.home.randomCreateBySchedule}
            >
              <span className="block text-sm font-bold">{T.home.randomCreateBySchedule}</span>
              <span className="mt-0.5 block text-xs leading-relaxed" style={{ color: "var(--dim)" }}>{T.home.randomCreateByScheduleDesc}</span>
            </button>
          </div>
          {characters.length < 3 ? (
            <p className="mt-2 text-sm leading-relaxed" role="status" style={{ color: "var(--danger)" }}>
              {T.home.randomCreateNeedChars(characters.length)}
            </p>
          ) : autoCreateError ? (
            <p className="mt-2 text-sm" role="alert" style={{ color: "var(--danger)" }}>{autoCreateError}</p>
          ) : null}
        </div>
        {groups.length === 0 ? (
          <p className="mt-3 text-sm" style={{ color: "var(--dim)" }}>
            {T.home.noGroups}
          </p>
        ) : (
          <>
          {deleteGroupError && (
            <p className="mt-3 text-sm" role="alert" style={{ color: "var(--danger)" }}>{deleteGroupError}</p>
          )}
          {visibleGroups.length === 0 ? (
            <p className="mt-3 rounded-3xl p-5 text-sm" style={{ background: "var(--surface)", color: "var(--dim)" }}>
              {T.home.favoritesOnlyEmpty}
            </p>
          ) : (
          <>
          <div className="mt-3 flex flex-col gap-3">
            {pageGroups.map((g) => (
              <div
                key={g.id}
                className="list-cell relative flex h-20 w-full shrink-0 items-center gap-2 overflow-hidden rounded-3xl p-4"
                style={{
                  background: "var(--surface)",
                  // 「自動設定」が有効で自動投稿の残り回数が残っている
                  // グループ、またはそのグループを対象にするスケジュールが
                  // 1個以上あるグループは、枠色を少し変えて一覧から分かる
                  // ようにする。自動は明るい青、スケジュールはそれより暗い
                  // 青で、両方ある時は自動の色を優先する。自動が有効でも
                  // 残り回数が0になったら自動の枠色は付けず、通常表示に
                  // 戻る（スケジュールの枠色はそのまま効く）。どちらも無い
                  // グループは従来通り枠なし（透明な枠で幅だけそろえ、
                  // 有効な行とレイアウトがずれないようにする）。
                  border: autoFrameActive(g.auto_topic_active, g.auto_topic_remaining)
                    ? "2px solid var(--auto-frame)"
                    : g.scheduled
                      ? "2px solid var(--schedule-frame)"
                      : "2px solid transparent",
                }}
              >
                {g.is_favorite && renderFavoriteStar()}
                <button
                  type="button"
                  onClick={() => openView({ kind: "group", groupId: g.id, unreadFromSeq: g.first_unread_seq })}
                  className="list-cell-main flex h-full min-w-0 flex-1 items-center gap-3 text-left"
                  aria-label={T.home.openGroupAria(g.name, g.unread_count)}
                >
                  <span className="flex h-10 shrink-0 -space-x-3">
                    {g.member_image_urls.slice(0, 3).map((url, i) => (
                      <Avatar key={i} imageUrl={url} name={g.member_names[i] ?? "?"} themeColor="" size={40} />
                    ))}
                  </span>
                  <span className="flex h-11 min-w-0 flex-1 flex-col justify-center">
                    <span className="flex h-6 min-w-0 shrink-0 items-center gap-2">
                      <span className="font-display block min-w-0 truncate leading-6 font-bold" style={{ color: "var(--text)" }}>{g.name}</span>
                      {g.status === "dissolved" && (
                        <span className="shrink-0 text-xs leading-4" style={{ color: "var(--dim)" }}>
                          {T.home.groupDissolved}
                        </span>
                      )}
                      <AutoRemainingBadge active={g.auto_topic_active} remaining={g.auto_topic_remaining} />
                      {g.scheduled ? (
                        <span
                          className="shrink-0 rounded-full px-2 py-0.5 text-xs font-bold"
                          style={{ background: "var(--info-soft)", color: "var(--info)" }}
                        >
                          {T.home.scheduleOnBadge}
                        </span>
                      ) : null}
                    </span>
                    <span className="block h-5 shrink-0 truncate text-sm leading-5" style={{ color: "var(--dim)" }}>
                      {g.last_message_preview !== ""
                        ? g.last_message_speaker !== ""
                          ? `${g.last_message_speaker}：${g.last_message_preview}`
                          : g.last_message_preview
                        : ""}
                    </span>
                  </span>
                  {g.unread_count > 0 && (
                    <span
                      className="flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full px-1 text-xs font-black text-white"
                      style={{ background: "var(--danger)" }}
                    >
                      {g.unread_count}
                    </span>
                  )}
                  <StatusBadge status={g.request_status} />
                  {g.unreplied_count > 0 && g.request_status === "none" && (
                    <span className="shrink-0 rounded-full px-2 py-0.5 text-xs font-bold" style={{ background: "var(--accent-soft)", color: "var(--gold)" }}>
                      {T.status.unreplied(g.unreplied_count)}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => { setDeleteGroupError(""); setMenuGroup(g); }}
                  aria-label={T.home.groupMenuAria(g.name)}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-base leading-none"
                  style={{ background: "var(--surface-alt)", color: "var(--dim)" }}
                >
                  ⋯
                </button>
              </div>
            ))}
          </div>
          <PageNav page={safeGroupPage} pageCount={groupPageCount} total={visibleGroups.length} onChange={changeGroupPage} />
          </>
          )}
          </>
        )}
      </section>

      <div ref={scheduleSectionRef} className="scroll-mt-4">
      <SchedulingSection
        data={schedulesQuery.data}
        isPending={schedulesQuery.isPending}
        isError={!!schedulesQuery.error}
        onRetry={() => schedulesQuery.refetch()}
        onCreate={() => setScheduleSheet({ mode: "create" })}
        onEdit={(s) => setScheduleSheet({ mode: "edit", schedule: s })}
      />
      </div>
      </>
      )}

      {/* 返信の仕組みの説明文は小説タブでは出さない（2026-12-08、利用者要望:
          小説タブの一番上にこの説明は不要）。 */}
      {homeTab !== "novel" && (
        <p className="mt-10 text-xs leading-relaxed" style={{ color: "var(--dim)" }}>
          {T.home.footerNote}
        </p>
      )}

      {homeTab === "novel" && <NovelListSection go={go} />}

      {/* 全体設定（v2.1）: 返信到着時のClaudeへの通知 ON/OFF。 */}
      <section aria-label={T.home.globalSettingsAria} className="mt-10">
        <h2 className="font-display text-base font-black" style={{ color: "var(--text)" }}>{T.home.globalSettingsHeading}</h2>
        <label className="mt-3 flex items-start gap-3">
          <input
            type="checkbox"
            checked={settingsNotify}
            disabled={globalSettings.isPending || saveGlobalSettings.isPending}
            onChange={(e) => saveSettings({ notify_reply: e.target.checked })}
            aria-label={T.home.notifyReply}
            className="mt-0.5 h-5 w-5 shrink-0"
            style={{ accentColor: "var(--accent)" }}
          />
          <span>
            <span className="block text-sm font-bold" style={{ color: "var(--text)" }}>{T.home.notifyReply}</span>
            <span className="mt-1 block text-xs leading-relaxed" style={{ color: "var(--dim)" }}>
              {T.home.notifyReplyDesc}
            </span>
          </span>
        </label>

        {/* 返信を考えるAI（v3.5）: 通知設定の下に置く全体適用の選択。
            Claude の時だけモデルのプルダウンを出し、選択中のAIの注意点を
            その下に表示する。Muse の時はモデル欄自体を出さない
            （実行側のモデルはアプリからは選べないため）。 */}
        <div className="mt-5">
          <label className="text-sm font-bold" style={{ color: "var(--text)" }} htmlFor="reply-engine">{T.home.replyEngine}</label>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <select
              id="reply-engine"
              {...FIELDS.saveGlobalSettings.reply_engine}
              value={settingsEngine}
              disabled={globalSettings.isPending || saveGlobalSettings.isPending}
              onChange={(e) => saveSettings({ reply_engine: e.target.value as "claude" | "muse" })}
              className="rounded-full px-3 py-1.5 text-sm font-bold"
              style={{ background: "var(--surface)", color: "var(--text)", border: "1px solid var(--border)" }}
            >
              <option value="claude">{T.home.engineClaude}</option>
              <option value="muse">{T.home.engineMuse}</option>
            </select>
            {settingsEngine === "claude" && (
              <>
                <label className="text-xs font-bold" style={{ color: "var(--dim)" }} htmlFor="claude-model">{T.home.claudeModel}</label>
                <select
                  id="claude-model"
                  {...FIELDS.saveGlobalSettings.claude_model}
                  value={settingsModel}
                  disabled={globalSettings.isPending || saveGlobalSettings.isPending}
                  onChange={(e) => saveSettings({ claude_model: e.target.value as "sonnet" | "opus" | "haiku" | "auto" })}
                  className="rounded-full px-3 py-1.5 text-sm font-bold"
                  style={{ background: "var(--surface)", color: "var(--text)", border: "1px solid var(--border)" }}
                >
                  <option value="sonnet">{T.home.claudeModelSonnet}</option>
                  <option value="opus">{T.home.claudeModelOpus}</option>
                  <option value="haiku">{T.home.claudeModelHaiku}</option>
                  <option value="auto">{T.home.claudeModelAuto}</option>
                </select>
              </>
            )}
          </div>
          <p className="mt-2 text-xs leading-relaxed" style={{ color: "var(--dim)" }}>
            {T.home.replyEngineDesc}
          </p>
          <p className="mt-2 text-xs leading-relaxed" style={{ color: "var(--dim)" }}>
            {settingsEngine === "muse" ? T.home.engineMuseCaution : T.home.engineClaudeCaution}
          </p>
        </div>
        {/* アバター管理との連携（2026-12-16）: 既定 OFF（既存データの
            ある環境では ON が維持される）。OFF では一括
            取り込み・カテゴリ反映の導線を出さず、受け口も閉じる。
            手動のJSON取り込みは OFF でも使える。 */}
        <label className="mt-5 flex items-start gap-3">
          <input
            type="checkbox"
            checked={settingsAvatarLink}
            disabled={globalSettings.isPending || saveGlobalSettings.isPending}
            onChange={(e) => saveSettings({ avatar_link_enabled: e.target.checked })}
            aria-label={T.home.avatarLink}
            className="mt-0.5 h-5 w-5 shrink-0"
            style={{ accentColor: "var(--accent)" }}
          />
          <span>
            <span className="block text-sm font-bold" style={{ color: "var(--text)" }}>{T.home.avatarLink}</span>
            <span className="mt-1 block text-xs leading-relaxed" style={{ color: "var(--dim)" }}>
              {T.home.avatarLinkDesc}
            </span>
          </span>
        </label>

        {/* 古いグループの自動削除（2026-12-16）: 既定 OFF。保持期間は
            ON にする前に選んでおけるよう、OFF の間も選択できる。 */}
        <label className="mt-5 flex items-start gap-3">
          <input
            type="checkbox"
            checked={settingsAutoDelete}
            disabled={globalSettings.isPending || saveGlobalSettings.isPending}
            onChange={(e) => saveSettings({ group_auto_delete_enabled: e.target.checked })}
            aria-label={T.home.groupAutoDelete}
            className="mt-0.5 h-5 w-5 shrink-0"
            style={{ accentColor: "var(--accent)" }}
          />
          <span>
            <span className="block text-sm font-bold" style={{ color: "var(--text)" }}>{T.home.groupAutoDelete}</span>
            <span className="mt-1 block text-xs leading-relaxed" style={{ color: "var(--dim)" }}>
              {T.home.groupAutoDeleteDesc}
            </span>
          </span>
        </label>
        <div className="mt-3 flex flex-wrap items-center gap-2 pl-8">
          <label className="text-sm font-bold" style={{ color: "var(--text)" }} htmlFor="group-retention-days">{T.home.groupRetention}</label>
          <select
            id="group-retention-days"
            value={settingsRetentionDays}
            disabled={globalSettings.isPending || saveGlobalSettings.isPending}
            onChange={(e) => saveSettings({ group_retention_days: Number(e.target.value) as GlobalSettings["group_retention_days"] })}
            className="rounded-full px-3 py-1.5 text-sm font-bold"
            style={{ background: "var(--surface)", color: "var(--text)", border: "1px solid var(--border)" }}
          >
            {[7, 30, 60, 90, 180].map((days) => (
              <option key={days} value={days}>{T.home.groupRetentionDays(days)}</option>
            ))}
          </select>
          <span className="text-xs leading-relaxed" style={{ color: "var(--dim)" }}>{T.home.groupRetentionDesc}</span>
        </div>
        {saveGlobalSettings.isError && (
          <p className="mt-2 text-xs font-bold" style={{ color: "var(--danger)" }}>{T.home.globalSettingsSaveFailed}</p>
        )}
      </section>

      {/* 全体ログ（履歴ページ）への入口。目立たない形でページ下部に置く（設計書 v2.0 / D）。 */}
      <div className="mt-8 text-center">
        <button
          type="button"
          onClick={() => go({ kind: "logs" })}
          className="px-3 py-1.5 text-xs"
          style={{ color: "var(--dim)", opacity: 0.7 }}
        >
          {T.home.logsLink}
        </button>
      </div>

      <LastReadNovelFooter go={go} />
      {sheets}
    </main>
  );
}
