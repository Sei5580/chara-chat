// Privileged (host-side) handlers for キャラクターチャット.
//
// resolveHostAddresses: 取り込み時の画像取得（server/src/images-fetch.ts の
// fetchImageBytesDetailed）が、取得先ホスト名の名前解決を内部アドレス遮断の判定に
// 使うための口。アクションのワーカーからは Node/Bun のホストモジュール
// （node:dns）を import できないため、名前解決だけをここへ置く。判定そのもの
// （解決先アドレスがプライベート／ループバック／リンクローカル／予約済みか）
// は actions.ts 側で行う。解決に失敗・超過した場合は ok=false を返し、
// 呼び出し側は取得しない側へ倒す（fail closed）。
//
// resolveMediatorPaths（公開リポジトリ向け対策1、2026-12-08）: 仲介手順文
// （mediator.ts の MEDIATOR_MESSAGE）に埋め込まれていた環境固有の絶対パスを、
// 環境変数で上書き可能にするための解決口。環境変数の読み取りとパスの存在
// 確認はホスト側でしかできないため、解決そのものをここへ置き、アクション
// 側は結果の文字列だけを受け取って手順文へ差し込む。解決の優先順位は
// 「環境変数（CHARA_CHAT_ 接頭辞）→ この環境の既存パス（存在すれば）→
// 汎用的なデフォルト」。この環境では既存パスがそのまま返るため、従来の
// 動作は変わらない。

import { definePrivilegedContracts, definePrivilegedHandlers, z } from "@hatch/space-sdk";
import { existsSync } from "node:fs";
import { lookup } from "node:dns/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { DEFAULT_AVATAR_MANAGER_SLUG } from "./env-defaults";

export const privileged = definePrivilegedContracts({
  resolveHostAddresses: {
    request: z.object({
      // 解決するホスト名（IP リテラルは呼び出し側で判定済みのため渡ってこない）。
      hostname: z.string().min(1).max(253),
    }),
    response: z.object({
      // 解決できたかどうか。false は失敗・タイムアウト（アドレスは空）。
      ok: z.boolean(),
      // 解決先アドレス（IPv4 / IPv6 の文字列）の一覧。
      addresses: z.array(z.string().max(64)).max(64),
    }),
  },

  resolveMediatorPaths: {
    request: z.object({}),
    response: z.object({
      // Claude Code バイナリ（環境変数 CHARA_CHAT_CLAUDE_BIN）。
      claude_bin: z.string().min(1).max(1024),
      // 生成専用の設定フォルダ（CHARA_CHAT_CLAUDE_CONFIG_DIR）。
      config_dir: z.string().min(1).max(1024),
      // 認証情報のコピー元（CHARA_CHAT_CREDENTIALS_PATH）。
      credentials_path: z.string().min(1).max(1024),
      // 仕事ごとの作業フォルダの親（CHARA_CHAT_RUNTIME_DIR）。
      runtime_dir: z.string().min(1).max(1024),
      // Claude Code の実行時カレントフォルダ（CHARA_CHAT_WORK_DIR）。
      work_dir: z.string().min(1).max(1024),
      // 連携先（アバター総合管理）のスペース slug
      // （CHARA_CHAT_AVATAR_MANAGER_SLUG。未設定時は従来の値）。
      avatar_manager_slug: z.string().min(1).max(128),
    }),
  },
});

const DNS_LOOKUP_TIMEOUT_MS = 10_000;

export const privilegedHandlers = definePrivilegedHandlers(privileged, {
  async resolveHostAddresses(args) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const addresses = await Promise.race([
        lookup(args.hostname, { all: true, verbatim: true }),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error("dns lookup timeout")), DNS_LOOKUP_TIMEOUT_MS);
        }),
      ]);
      return { ok: true, addresses: addresses.map((a) => a.address) };
    } catch {
      return { ok: false, addresses: [] };
    } finally {
      if (timer) clearTimeout(timer);
    }
  },

  async resolveMediatorPaths() {
    const home = process.env.HOME?.trim() || homedir();
    // 環境変数の値が ~/ や $HOME/ で始まる場合は絶対パスへ展開する
    // （手順文へ差し込んだ先でシェルを経由しない箇所でも使えるように）。
    const expandHome = (v: string): string => {
      if (v.startsWith("~/")) return join(home, v.slice(2));
      if (v.startsWith("$HOME/")) return join(home, v.slice(6));
      return v;
    };
    // 優先順位: 環境変数 → 既存パス（存在すれば）→ 汎用デフォルト。
    const pick = (envName: string, existing: string, fallback: string): string => {
      const v = process.env[envName]?.trim();
      if (v) return expandHome(v);
      return existsSync(existing) ? existing : fallback;
    };
    const legacyBase = join(home, "workspace", "your_files", "chara-chat");
    const genericBase = join(home, ".local", "share", "chara-chat");
    return {
      claude_bin: pick("CHARA_CHAT_CLAUDE_BIN", join(home, ".local", "bin", "claude"), "claude"),
      config_dir: pick("CHARA_CHAT_CLAUDE_CONFIG_DIR", join(legacyBase, "claude-config"), join(home, ".config", "chara-chat", "claude-config")),
      credentials_path: pick("CHARA_CHAT_CREDENTIALS_PATH", join(home, ".claude", ".credentials.json"), join(home, ".claude", ".credentials.json")),
      runtime_dir: pick("CHARA_CHAT_RUNTIME_DIR", join(legacyBase, "runtime"), join(genericBase, "runtime")),
      work_dir: pick("CHARA_CHAT_WORK_DIR", join(legacyBase, "workdir"), join(genericBase, "workdir")),
      avatar_manager_slug:
        process.env.CHARA_CHAT_AVATAR_MANAGER_SLUG?.trim() || DEFAULT_AVATAR_MANAGER_SLUG,
    };
  },
});
