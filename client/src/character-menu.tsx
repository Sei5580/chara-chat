import { useState } from "react";
import type { ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "./api";
import type { ApiResponse } from "./api";
import { TEXTS as T } from "./display-texts";
import { ReviewHistorySheet, ReviewStatusBadge, ReviewOutcome, DiffList, ReviewPromptResponse } from "./review";
import { errMsg, FIELDS } from "./shared";
import type { CharacterItem } from "./shared";
import { SheetHeader } from "./sheets";
import { Avatar } from "./widgets";


// ------------------------------------------------------------------ character settings menu (v1.8)

export function GearIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="3.2" />
      <path d="M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3M5.5 5.5l2.1 2.1M16.4 16.4l2.1 2.1M18.5 5.5l-2.1 2.1M7.6 16.4l-2.1 2.1" />
    </svg>
  );
}

type MenuSheetItem = { label: string; description: string; onSelect: () => void; danger?: boolean; disabled?: boolean };

/** メニューシート共通の土台（タイトル＋項目ボタン列＋閉じるボタン）。
 * leading はタイトル左に置く要素（キャラのアバターなど）。titleTruncate は
 * 長いタイトルを1行で省略表示するかどうか。 */
export function MenuSheet({
  title,
  ariaLabel,
  leading,
  titleTruncate,
  items,
  onClose,
}: {
  title: string;
  ariaLabel: string;
  leading?: ReactNode;
  titleTruncate?: boolean;
  items: MenuSheetItem[];
  onClose: () => void;
}) {
  return (
    <div className="sheet-overlay" role="dialog" aria-modal="true" aria-label={ariaLabel}>
      <div className="max-h-full w-full max-w-md overflow-y-auto rounded-3xl p-5" style={{ background: "var(--surface)" }}>
        {leading ? (
          <div className="flex items-center gap-3">
            {leading}
            <h2 className="font-display min-w-0 flex-1 truncate text-lg font-bold" style={{ color: "var(--text)" }}>{title}</h2>
          </div>
        ) : (
          <h2 className={`font-display text-lg font-bold${titleTruncate ? " min-w-0 truncate" : ""}`} style={{ color: "var(--text)" }}>{title}</h2>
        )}
        <div className="mt-4 flex flex-col gap-2">
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              disabled={item.disabled}
              onClick={item.onSelect}
              className="w-full rounded-2xl px-4 py-3 text-left disabled:opacity-50"
              style={{ background: "var(--surface-alt)", color: "var(--text)" }}
            >
              <span className="block font-bold" style={item.danger ? { color: "var(--danger)" } : undefined}>{item.label}</span>
              <span className="mt-0.5 block text-xs" style={{ color: "var(--dim)" }}>{item.description}</span>
            </button>
          ))}
        </div>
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

export function CharacterMenuSheet({
  character,
  onClose,
  onEditSettings,
  onEditImage,
  onRename,
  onSetCategory,
  onDelete,
}: {
  character: CharacterItem;
  onClose: () => void;
  onEditSettings: () => void;
  onEditImage: () => void;
  onRename: () => void;
  onSetCategory: () => void;
  onDelete: () => void;
}) {
  const items: { label: string; description: string; onSelect: () => void; danger?: boolean }[] = [
    { label: T.characterMenu.editSettings, description: T.characterMenu.editSettingsDesc, onSelect: onEditSettings },
    { label: T.characterMenu.editImage, description: T.characterMenu.editImageDesc, onSelect: onEditImage },
    { label: T.characterMenu.rename, description: T.characterMenu.renameDesc, onSelect: onRename },
    { label: T.characterMenu.setCategory, description: T.characterMenu.setCategoryDesc, onSelect: onSetCategory },
    { label: T.characterMenu.deleteCharacter, description: T.characterMenu.deleteCharacterDesc, onSelect: onDelete, danger: true },
  ];
  return (
    <MenuSheet
      title={T.characterMenu.title(character.display_name)}
      ariaLabel={T.characterMenu.menuAria(character.display_name)}
      leading={<Avatar imageUrl={character.image_url} name={character.display_name} themeColor={character.theme_color} size={40} />}
      items={items}
      onClose={onClose}
    />
  );
}

/** 設定全体へのレビューのフォーム（「設定を編集する」画面の詳細設定画面に置く）。
 * 特定の発言ではなく設定全体への指摘を送ると、通常のレビューと同じ流れで
 * 見直し・自動適用され、結果はレビュー履歴に残る。 */
function SettingsReviewSection({ characterId, characterName }: { characterId: number; characterName: string }) {
  const queryClient = useQueryClient();
  const [reviewText, setReviewText] = useState("");
  const [reviewError, setReviewError] = useState("");
  const [reviewDone, setReviewDone] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const submitSettingsReview = useMutation({
    mutationFn: async (feedback: string) => await api.submitSettingsReview({ character_id: characterId, feedback }),
    onSuccess: () => {
      setReviewText("");
      setReviewError("");
      setReviewDone(true);
      queryClient.invalidateQueries({ queryKey: ["reviewHistory", characterId] });
    },
    onError: (e) => {
      setReviewDone(false);
      setReviewError(errMsg(e, T.characterSettings.reviewFailed));
    },
  });
  return (
    <>
      <div className="rounded-2xl p-3" style={{ background: "var(--surface-alt)" }}>
        <h3 className="text-sm font-bold" style={{ color: "var(--text)" }}>{T.characterSettings.reviewHeading}</h3>
        <p className="mt-1 text-xs leading-relaxed" style={{ color: "var(--dim)" }}>
          {T.characterSettings.reviewDesc}
        </p>
        <label className="mt-3 block text-sm font-bold" style={{ color: "var(--text)" }} htmlFor="settings-review-feedback">
          {T.characterSettings.reviewLabel}
        </label>
        <textarea
          id="settings-review-feedback"
          {...FIELDS.submitSettingsReview.feedback}
          value={reviewText}
          onChange={(e) => { setReviewText(e.target.value); setReviewError(""); setReviewDone(false); }}
          rows={3}
          placeholder={T.characterSettings.reviewPlaceholder}
          className="mt-1 w-full rounded-2xl p-3 text-sm"
          style={{ background: "var(--surface)", color: "var(--text)", border: "1px solid var(--border)" }}
        />
        {reviewError && <p className="mt-1 text-sm" style={{ color: "var(--danger)" }}>{reviewError}</p>}
        {reviewDone && (
          <p className="mt-1 text-sm" style={{ color: "var(--text)" }} role="status">{T.characterSettings.reviewRegistered}</p>
        )}
        <div className="mt-3 flex items-center gap-2">
          <button
            type="button"
            disabled={submitSettingsReview.isPending}
            onClick={() => {
              if (!reviewText.trim()) { setReviewError(T.characterSettings.reviewRequired); return; }
              submitSettingsReview.mutate(reviewText.trim());
            }}
            className="rounded-full px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
            style={{ background: "var(--accent)" }}
          >
            {submitSettingsReview.isPending ? T.characterSettings.reviewSending : T.characterSettings.reviewSubmit}
          </button>
          <button
            type="button"
            onClick={() => setShowHistory(true)}
            className="rounded-full px-3 py-2 text-xs font-bold"
            style={{ background: "var(--surface)", color: "var(--dim)" }}
          >
            {T.characterSettings.reviewOpenHistory}
          </button>
        </div>
      </div>
      {showHistory && (
        <ReviewHistorySheet characterId={characterId} characterName={characterName} onClose={() => setShowHistory(false)} />
      )}
    </>
  );
}

/** 詳細設定の画面（「設定を編集する」画面の保存ボタンの上にある「詳細設定」
 * ボタンから移動する）。レビュー関連の項目（設定全体へのレビュー）だけを
 * 集めた画面で、この画面で変更してそのまま保存できる（レビューは送信
 * ボタン）。本体の編集フォームとは独立しており、戻ると編集画面へ戻る。
 * 自動レビューの ON/OFF はここには無い: 自動レビューはキャラ設定ではなく、
 * チャット画面のレビューモードを ON にして送信した時に実行される。 */
export function CharacterAdvancedSettingsSheet({
  character,
  onBack,
  onClose,
}: {
  character: CharacterItem;
  onBack: () => void;
  onClose: () => void;
}) {
  return (
    <div className="sheet-overlay" role="dialog" aria-modal="true" aria-label={T.settingsEdit.advancedAria(character.display_name)}>
      <div className="max-h-full w-full max-w-md overflow-y-auto rounded-3xl p-5" style={{ background: "var(--surface)" }}>
        <SheetHeader title={T.settingsEdit.advancedTitle} closeAria={T.common.close} onClose={onClose} />
        <p className="mt-2 text-sm leading-relaxed" style={{ color: "var(--dim)" }}>
          {T.settingsEdit.advancedIntro}
        </p>
        <div className="mt-4">
          <SettingsReviewSection characterId={character.id} characterName={character.display_name} />
        </div>
        <button
          type="button"
          onClick={onBack}
          className="mt-5 w-full rounded-full px-4 py-2.5 font-bold"
          style={{ background: "var(--surface-alt)", color: "var(--text)" }}
        >
          {T.settingsEdit.advancedBack}
        </button>
      </div>
    </div>
  );
}

type AutoReviewItem = ApiResponse<typeof api, "getChatState">["auto_reviews"][number];

/** 自動レビューの結果シート。自動レビューが走った回の生成バッチの後ろの
 * 「レビュー結果」ボタンから開く。その回の結果（実行待ち・実行中・変更あり・
 * 変更なし・失敗の状態と、差分・改訂の意図）をキャラごとに表示する。 */
export function AutoReviewResultSheet({ reviews, onClose }: { reviews: AutoReviewItem[]; onClose: () => void }) {
  return (
    <div className="sheet-overlay" role="dialog" aria-modal="true" aria-label={T.autoReview.resultTitle}>
      <div className="max-h-full w-full max-w-md overflow-y-auto rounded-3xl p-5" style={{ background: "var(--surface)" }}>
        <SheetHeader title={T.autoReview.resultTitle} closeAria={T.autoReview.closeAria} onClose={onClose} size="sm" />
        <div className="mt-4 flex flex-col gap-4">
          {reviews.map((r) => (
            <article key={r.review_id} className="rounded-2xl p-3" style={{ background: "var(--surface-alt)" }}>
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold" style={{ color: "var(--text)" }}>{r.character_name}</span>
                <ReviewStatusBadge status={r.status} labels={T.autoReview.statusLabels} />
                {r.reverted_at && (
                  <span className="rounded-full px-2 py-0.5 text-xs font-bold" style={{ background: "var(--surface)", color: "var(--danger)" }}>{T.reviewHistory.revertedBadge}</span>
                )}
              </div>
              {(r.status === "pending" || r.status === "processing") && (
                <p className="mt-2 text-sm" style={{ color: "var(--dim)" }}>{T.autoReview.waitingNote}</p>
              )}
              <ReviewOutcome status={r.status} failReason={r.fail_reason} failDetail={r.fail_detail} intent={r.intent} />
              <DiffList diff={r.diff} />
              {r.reverted_at && (
                <p className="mt-2 text-xs" style={{ color: "var(--dim)" }}>{T.autoReview.revertedNote}</p>
              )}
              <ReviewPromptResponse prompt={r.prompt_text} response={r.response_text} />
            </article>
          ))}
        </div>
        <p className="mt-3 text-xs leading-relaxed" style={{ color: "var(--dim)" }}>{T.autoReview.historyHint}</p>
      </div>
    </div>
  );
}

/** レビュー対象になった発言の吹き出しの下に置く「レビュー履歴」ボタン。
 * その発言に対するレビューだけを絞り込んだ履歴シートを開く。 */
export function MessageReviewHistoryButton({ onOpen }: { onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={T.conversationReviews.messageButtonAria}
      className="mt-1 self-start rounded-full px-3 py-1 text-xs font-bold"
      style={{ background: "var(--surface)", color: "var(--dim)", border: "1px solid var(--border)" }}
    >
      {T.review.historyButton}
    </button>
  );
}

/** その回の生成バッチの後ろに置く「レビュー結果」ボタン。 */
export function AutoReviewResultButton({ onOpen }: { onOpen: () => void }) {
  return (
    <div className="flex justify-center">
      <button
        type="button"
        onClick={onOpen}
        aria-label={T.autoReview.resultButtonAria}
        className="rounded-full px-3.5 py-1.5 text-xs font-bold"
        style={{ background: "var(--surface)", color: "var(--dim)", border: "1px solid var(--border)" }}
      >
        {T.autoReview.resultButton}
      </button>
    </div>
  );
}

// ------------------------------------------------------------------ chat

type AutoReviewBatches = {
  map: Map<number, AutoReviewItem[]>;
  batchEndIds: Set<number>;
};

/** 自動レビューの結果表示用に、生成バッチ（request_id）ごとのレビュー一覧と、
 * バッチの最後の発言IDの集合を作る（1対1・グループで共用）。
 * バッチの最後の発言の後ろに「レビュー結果」ボタンを置くための算出で、
 * 表示の有無はその回に自動レビューが走ったかどうかだけで決まる。 */
export function buildAutoReviewBatches(
  messages: { id: number; request_id: number | null }[],
  autoReviews: AutoReviewItem[],
): AutoReviewBatches {
  const map = new Map<number, AutoReviewItem[]>();
  for (const r of autoReviews) {
    const arr = map.get(r.request_id) ?? [];
    arr.push(r);
    map.set(r.request_id, arr);
  }
  const batchEndIds = new Set<number>();
  messages.forEach((m, i) => {
    if (m.request_id != null && map.has(m.request_id)) {
      const next = messages[i + 1];
      if (!next || next.request_id !== m.request_id) batchEndIds.add(m.id);
    }
  });
  return { map, batchEndIds };
}
