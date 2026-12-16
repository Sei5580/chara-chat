// キャラクターチャット — サーバーアクション（設計書 v1.4）
//
// 生成そのものはアプリ内では行わない。発言の保存と同一アクションの中で返信リクエスト
// （reply_requests）を作成し、仲介（Muse エージェント / チャット合図を受けた
// メインエージェント）が getWorkItems で材料を受け取り、分離した Claude Code プロセスで
// 生成し、 completeRequest / failRequest で書き戻す。書き戻しは processing の時だけ受理する。
// 生成の開始は全アクション共通の runSignalAll 経路を通す（v1.4.1: postMessage /
// postGroupPrompt が独自に kickMediator を呼ぶ経路では本番で仲介が起動しなかった事象への対策）。
// リクエストが failed に確定した時は、対象だった利用者発言をログから削除し、
// 本文を戻し下書き（drafts）として保持する（画面が入力欄へ復元する）。
//
// pending 放置の見張りと失敗詳細の記録（ローカル改善: 上流リポジトリには無い）:
// pending のまま仲介に拾われないリクエスト／レビューは、runSignalAll の
// sweepStalePending が3分ごとに仲介を叩き直し（最大2回）、それでも始まら
// なければ failed(pending_timeout) に確定する。失敗時は理由コードに加えて
// fail_detail（生成コマンドの終了コード・エラー出力の末尾や、サーバ側で
// 確定した経緯）を残し、次回の失敗で原因を追えるようにする。
// 議題の見張り（PR #6 取り込み、2026-11-27）: 「自動」の議題の「準備中」
// （meta の topic_pending）にも同じ見張りを拡張したもの（sweepStaleTopics）。
// 仲介は生成前に beginTopic で着手を原子的に主張し、主張の無い準備中が
// 3分を超えたら仲介を蹴り直し（最大2回）、主張済みでも10分完了しない
// もの・蹴り直しの上限に達したものは失敗として確定し、全体ログへ理由付き
// で記録する。failTopic でも理由を全体ログへ残す。
//
// ログイン切れ保留（2026-12-02）: 生成・レビュー・再生成・議題作成が
// Claude のログイン切れ（auth_error）で失敗した時は、失敗として確定せず
// 状態 auth_wait（議題は meta の topic_auth_wait）でキューに残し、
// 再ログインを待つ。runSignalAll が保留中の仕事を由来によらず即座に
// pending へ戻して再試行させ（releaseAuthHeld*、2026-12-04 に時間条件を
// 廃止。理由は failures.ts の auth_wait 節の修正コメント参照）、
// 再ログイン済みならそのまま完了する。
// 保留中は各見張りの対象外で、仕事は消費されない。返信リクエストは
// 発言の取り消し・下書き復元もされない。キュー画面では「ログイン待ち」
// と表示され、項目ごとのキャンセルと「全てキャンセル」で任意の待ち仕事
// を取りやめられる（cancelQueueItem / cancelAllQueueItems、queue.ts）。
//
// 使用量上限の制限待ち（2026-12-08）: 生成全般（返信・レビュー・再生成・
// 議題・小説の全工程）が Claude の使用量上限（rate_limited）で失敗した
// 時も、auth_error と同様に失敗として確定せず状態 rate_wait（議題は
// meta の topic_rate_wait）でキューに残す。auth_wait との違いは再開
// 条件で、失敗の詳細に含まれるリセット時刻（解釈できなければ保留から
// 60分後、rate-limit.ts）を過ぎた制限待ちだけを runSignalAll と小説の
// 仕事取得が pending へ戻す（releaseRateHeld*）。制限待ちは各工程の
// 自動再試行の回数に数えず、再び rate_limited になれば回数上限なしに
// 再度制限待ちに入る。キュー画面と小説一覧では「制限待ち」と再開予定
// 時刻を表示する。

// JSON形式の自動修正（2026-12-11）: JSON形式の出力を要求する生成経路
// （小説の構想・章別シーン割り・構想の練り直し・リサーチ・推敲の全体／
// 文体チェック、レビューの設定見直し）で生成結果が形式違反（解釈できない・
// 必須項目の欠落など）だった場合、失敗として確定せず、その出力を材料に
// 形式だけを直す修正指示を自動で1回だけ追加実行する（json-fix.ts）。
// 修正後も形式違反なら従来通りの失敗処理（再試行待ち／要対応）へ進む。
// 修正指示の実行は全体ログに記録し、ログイン待ち・制限待ちの扱いは
// 従来通りで、修正指示の失敗で再試行回数を余分に消費しない。
//
// グループのお気に入り絞り込み・古いグループの自動削除・アバター管理連携の
// ON/OFF（2026-12-16）: お気に入りは既存の setFavorite と一覧の★・優先
// 並び替えに、一覧の「お気に入りのみ表示」トグルを足した。自動削除は全体
// 設定（既定 OFF、保持期間 7/30/60/90/180日・既定90日）で ON の時だけ、
// runSignalAll に相乗りして最終活動から保持期間を過ぎたグループを削除する
// （お気に入り・既存グループ型スケジュールの対象・生成待ち／生成中は除外。
// 削除は全体ログへ記録。group-retention.ts）。アバター管理との連携は全体
// 設定（既定 OFF。ただし設定未保存でも既存データがある環境では ON を明示
// 保存して既存の状態を維持する）で、OFF の時は一括取り込み・カテゴリ反映の
// 導線を出さず、requestImport / kickInitialImport / requestCategoryPush は
// 仲介を開始せず started=false を返し、getAvatarReceiverInfo は追加
// フィールド link_enabled=false を返し、importCharactersBulk は連携無効の
// エラーで拒否する。手動のJSON取り込み（importCharacter）は OFF でも
// 従来どおり使える。一括取り込みの導線は「キャラを追加」メニューから
// 個人タブの「その他」メニューへ移設した。設定の保存先は meta
// （global-prefs.ts）。
//
import type { ActionsModule } from "@hatch/space-sdk";
import { adminActions } from "./actions-admin";
import { chatActions } from "./actions-chat";
import { groupActions } from "./actions-group";
import { homeActions } from "./actions-home";
import { importActions } from "./actions-import";
import { mediatorActions } from "./actions-mediator";
import { regenActions } from "./actions-regen";
import { novelActions } from "./actions-novel";
import { novelMediatorActions } from "./actions-novel-mediator";
import { reviewActions } from "./actions-review";

export const Actions = {
  ...homeActions,
  ...chatActions,
  ...importActions,
  ...groupActions,
  ...reviewActions,
  ...mediatorActions,
  ...adminActions,
  ...regenActions,
  ...novelActions,
  ...novelMediatorActions,
} satisfies ActionsModule;
