import { z } from "@hatch/space-sdk";
import type { Ctx } from "@hatch/space-sdk";
import { lt } from "drizzle-orm";
import * as schema from "./schema";
import { getDb } from "./core";
import type { Db } from "./core";
import { kickImport } from "./import-status";


export const createCharacterResponse = z.object({ id: z.number(), display_name: z.string() });

// ------------------------------------------------------- actions

export const okResponse = z.object({ ok: z.literal(true) });

/** デバイス別設定のデバイス識別子（クライアントが端末情報から作るハッシュ）。 */
export const deviceKeyArg = z.string().regex(/^[a-z0-9]{8,32}$/).optional();

// beginTopic の応答: 主張できたかどうかで ok が true / false の両方を取り得る。
export const beginTopicResponse = z.object({ ok: z.boolean() });

// 画像取得の失敗記録1件の応答スキーマ（PR #12 取り込み）。
// getImageFetchFailures と getImportStatus の image_failures で共用する。
export const imageFailureOutSchema = z.object({
  character_id: z.number(),
  display_name: z.string(),
  source_profile_id: z.string().nullable(),
  url: z.string(),
  reason: z.string(),
  detail: z.string(),
  stage2_notes: z.string(),
  created_at: z.string(),
  updated_at: z.string(),
});

// 分割転送のステージングの有効期限（作成から24時間、PR #12 取り込み）。
export const IMAGE_UPLOAD_TTL_MS = 24 * 60 * 60 * 1000;

/** 期限切れの分割転送ステージング行を掃除する（begin / status / commit の呼び出し時に行う）。 */
export async function cleanupExpiredImageUploads(db: Db) {
  await db.delete(schema.imageUploads).where(lt(schema.imageUploads.expiresAt, new Date()));
}

// アバター連携の自己紹介（getAvatarReceiverInfo）の応答スキーマ。
// 連携の約束事として固定の値を返す（値はリテラルで固定する）。
export const avatarReceiverInfoResponse = z.object({
  protocol: z.literal("avatar-profile-receiver"),
  protocol_version: z.literal(1),
  format: z.literal("avatar-profile"),
  format_version: z.literal("1.0"),
  push_action: z.literal("importCharactersBulk"),
  states_action: z.literal("getImportStates"),
  status_action: z.literal("getImportStatus"),
});

/**
 * プロファイル再取り込みの実体。requestImport が正で、kickInitialImport は
 * 互換用エイリアスとして同じ実体へ委譲する（公開アクション名は外部から
 * 参照され得るため、名前は両方残す）。
 */
export async function runRequestImport(ctx: Ctx): Promise<{ ok: true }> {
  const db = getDb(ctx);
  await kickImport(ctx, db);
  ctx.invalidateQueries();
  return { ok: true };
}
