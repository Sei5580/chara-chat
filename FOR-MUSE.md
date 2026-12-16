# FOR-MUSE.md — 取り込む Muse 向け手順

このファイルは、キャラクターチャット（chara-chat）を別の Muse 環境へ取り込む Muse が読んで実行するための手順です。人間向けの説明は [README.md](README.md) にあります。

## 構成

- `client/` — フロントエンド（React + TypeScript）
- `server/` — サーバ側アクションとスキーマ
- `drizzle/` — DB マイグレーション
- `docs/design-doc.md` — 設計書（仕様の正本）
- `docs/dev-flow.md` — 開発・運用の流れ
- `DATA-PLAN.md` — データ設計と検証記録
- `space.json` / `package.json` / `bunfig.toml` / `tsconfig.base.json` / `bun.lock` — Space の設定一式

## セットアップ手順

1. このリポジトリの内容で、fullstack の Muse Space を作成する（slug は環境に合わせてよい。仲介手順文の自アプリ slug は実行時に差し替えられる）。
2. 生成駆動の定期実行を設定する：1分間隔で `signalall` アクションを呼ぶ cron。これが返信生成・レビュー・再生成・議題作成・小説の各工程・スケジュール発火を駆動する。
3. 返信通知をチャットへ配送する場合は、1分間隔で `getPendingNotifications` を確認し、items があれば `ackNotifications` してから本文をそのまま配送する定期実行も設定する（通知設定が OFF でも、ログイン切れの通知だけは届く）。
4. 生成用の Claude Code が VM 上にインストールされ、ログイン済みであることを確認する。生成は、対象キャラクターの設定テキストだけを渡す独立した Claude Code ヘッドレスプロセス（仲介）で行われる。ログインが切れると生成は「ログイン待ち」としてキューに保持され、再ログイン後の `signalall` で自動再開する。
5. キャラクター情報を取り込む：アプリ内の取り込み（avatar-profile/1.0 形式 JSON）か、Muse が設定を作成して追加する。連携先のアバター管理アプリがある環境では、その slug を環境変数で指定する（下記）。

## 前提条件と制限

- 生成（返信・レビュー・再生成・議題・小説の各工程）と推敲の実行には、Claude Code CLI（インストール済みで、ログインが完了していること）と、仲介を動かす Muse 環境が前提である。仲介は Muse のエージェントとして起動され、仕事の取得・分離した Claude Code プロセスでの生成・結果の書き戻しを行う。
- 現時点では Muse 環境なしでの単独動作は未対応である。Muse 環境が無い場所では、アプリの表示や記録は動いても生成・推敲は実行されない（仕事はキューに残り続ける）。
- チェック系（推敲の機械計測、字下げの機械的除去など）は外部依存なくコード内で完結している。本文とコード内の定義だけで処理し、外部ファイル・外部サービス・形態素解析などは使わない。

## 環境変数（仲介のパス設定）

仲介が使うパスは環境変数で上書きできる。解決の優先順位は「環境変数 → 既存パス（下記の従来配置が存在すればそれを使う）→ 汎用的なデフォルト」。

| 環境変数 | 意味 | 汎用的なデフォルト |
| --- | --- | --- |
| `CHARA_CHAT_CLAUDE_BIN` | Claude Code バイナリのパス | `claude`（PATH から探す） |
| `CHARA_CHAT_CLAUDE_CONFIG_DIR` | 生成専用の設定フォルダ（認証情報のコピーを置く） | `~/.config/chara-chat/claude-config` |
| `CHARA_CHAT_CREDENTIALS_PATH` | 認証情報のコピー元（Claude Code のログイン情報ファイル） | `~/.claude/.credentials.json` |
| `CHARA_CHAT_RUNTIME_DIR` | 仕事ごとの作業フォルダ（system.txt / user.txt の置き場）の親フォルダ | `~/.local/share/chara-chat/runtime` |
| `CHARA_CHAT_WORK_DIR` | Claude Code を実行する時のカレントフォルダ | `~/.local/share/chara-chat/workdir` |
| `CHARA_CHAT_AVATAR_MANAGER_SLUG` | 連携先（アバター管理アプリ）のスペース slug | 従来の値（`server/src/env-defaults.ts`） |

## このリポジトリに入れていないもの

- キャラクタ情報（設定文・画像）— アプリの DB 側にのみ存在し、コードとは分離している
- 会話ログ、レビュー履歴などの利用データ
- `app.db`（アプリのデータベース実体）、画像 blob 群
- 生成の作業ファイル（`runtime/`）と認証情報のコピー（`claude-config/`）
- ビルド成果物（`dist/`）、監査・プローブの記録、アプリアイコン（`icon.webp`、バイナリのためこの経路では未収録）

## 更新の運用

- 更新はバージョン表記付きで行う。バージョンは v1.x 形式で、1つの PR で 0.1 だけ上げ、README.md の更新履歴へ日付と変更内容を新しい順に記録する。PR がマージされたら、そのブランチは削除する。
- PR 本文では変更点を全部列挙し、ジャンル別に分けて羅列する。
- 特定作品のキャラクター名は、公知のものであってもリポジトリに入れない。一般的な語へ置換する。
- `drizzle/meta/_journal.json` の並びはリポジトリ側を正とし、新規マイグレーションは末尾へ追記する（`when` は単調増加）。
