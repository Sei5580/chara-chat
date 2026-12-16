import { getMetaMany, setMeta } from "./core";
import type { Db } from "./core";
import * as schema from "./schema";

// 全体設定のうち、デバイスによらない3項目（2026-12-16 追加）。
// いずれも meta に保持する:
// - グループの自動削除: 既定 OFF（"1" の時だけ ON。壊れた値で勝手に
//   消えないようにする）
// - 保持期間: 既定 90日（選択肢は 7 / 30 / 60 / 90 / 180日）
// - アバター管理との連携: 既定 OFF（2026-12-16 利用者要望で既定を
//   ON から OFF へ変更）。ただし既存環境の現在の状態は維持する:
//   設定が未保存でも既存データ（キャラまたはグループ）がある環境は、
//   従来どおり連携 ON として扱い、その時点で "1" を明示保存して
//   固定する。データが無い新規環境は OFF として扱い "0" を保存する
//   （後から手動取り込みでキャラが増えても勝手に ON へ倒れない）。
export const GROUP_AUTO_DELETE_KEY = "pref_group_auto_delete";
export const GROUP_RETENTION_DAYS_KEY = "pref_group_retention_days";
export const AVATAR_LINK_KEY = "pref_avatar_link_enabled";
// 自動削除の掃除を最後に実行した時刻（ms文字列）。signalAll のたびに
// 全グループを走査しないための間引き用で、全体設定で自動削除まわりを
// 変更した時は空に戻して次の signalAll で即座に判定させる。
export const GROUP_RETENTION_LAST_SWEEP_KEY = "group_retention_last_sweep_at";

export const GROUP_RETENTION_DAY_OPTIONS = [7, 30, 60, 90, 180] as const;
export type GroupRetentionDays = (typeof GROUP_RETENTION_DAY_OPTIONS)[number];
export const GROUP_RETENTION_DEFAULT_DAYS: GroupRetentionDays = 90;

export type GlobalPrefs = {
  groupAutoDeleteEnabled: boolean;
  groupRetentionDays: GroupRetentionDays;
  avatarLinkEnabled: boolean;
};

/** 保持期間の保存値を選択肢へ正規化する（選択肢外・未保存は既定の90日）。 */
export function normalizeRetentionDays(raw: string | undefined): GroupRetentionDays {
  const n = Number(raw);
  return (GROUP_RETENTION_DAY_OPTIONS as readonly number[]).includes(n)
    ? (n as GroupRetentionDays)
    : GROUP_RETENTION_DEFAULT_DAYS;
}

/**
 * 連携設定が未保存の時の既定値の決め方（純関数。検証で直接使えるよう分離）。
 * 既存データがある環境は従来どおり ON、データが無い新規環境は OFF。
 */
export function defaultAvatarLinkEnabled(hasExistingData: boolean): boolean {
  return hasExistingData;
}

/**
 * アバター管理との連携の有効・無効を決める。保存値（"1" / "0"）があれば
 * それが正。未保存の場合は既存データの有無で既定を決め、その値を明示
 * 保存して固定する（既存環境が既定変更で勝手に OFF へ倒れないためと、
 * 新規環境で後からデータが増えても勝手に ON へ倒れないため）。
 */
async function resolveAvatarLinkEnabled(db: Db, raw: string | undefined): Promise<boolean> {
  if (raw === "1") return true;
  if (raw === "0") return false;
  const [charRows, groupRows] = await Promise.all([
    db.select({ id: schema.characters.id }).from(schema.characters).limit(1),
    db.select({ id: schema.groups.id }).from(schema.groups).limit(1),
  ]);
  const enabled = defaultAvatarLinkEnabled(charRows.length > 0 || groupRows.length > 0);
  await setMeta(db, AVATAR_LINK_KEY, enabled ? "1" : "0");
  return enabled;
}

/** 全体設定3項目をまとめて読む（meta への1クエリ＋連携未保存時の移行）。 */
export async function readGlobalPrefs(db: Db): Promise<GlobalPrefs> {
  const values = await getMetaMany(db, [GROUP_AUTO_DELETE_KEY, GROUP_RETENTION_DAYS_KEY, AVATAR_LINK_KEY]);
  return {
    groupAutoDeleteEnabled: values.get(GROUP_AUTO_DELETE_KEY) === "1",
    groupRetentionDays: normalizeRetentionDays(values.get(GROUP_RETENTION_DAYS_KEY)),
    avatarLinkEnabled: await resolveAvatarLinkEnabled(db, values.get(AVATAR_LINK_KEY)),
  };
}

/** アバター管理との連携が有効か（既定 OFF、既存データのある環境は ON を維持）。 */
export async function isAvatarLinkEnabled(db: Db): Promise<boolean> {
  return (await readGlobalPrefs(db)).avatarLinkEnabled;
}

export const AVATAR_LINK_DISABLED_MESSAGE =
  "アバター管理との連携が無効になっています。全体設定で「アバター管理との連携」をONにしてください。";

/** 連携が無効なら、その旨のエラーで拒否する（一括取り込みの受け口用）。 */
export async function assertAvatarLinkEnabled(db: Db): Promise<void> {
  if (!(await isAvatarLinkEnabled(db))) throw new Error(AVATAR_LINK_DISABLED_MESSAGE);
}

/**
 * 連携キック系アクション（requestImport / kickInitialImport /
 * requestCategoryPush）の共通応答。従来の { ok: true } に、開始したか
 * （started）と連携の有効・無効（avatar_link_enabled）を追加した形で、
 * 連携が無効な時は仲介を開始せず started=false と理由文を返す。
 * 既存の呼び出し側は ok だけ見ても従来どおり動く。
 */
export type AvatarLinkKickResult = {
  ok: true;
  started: boolean;
  avatar_link_enabled: boolean;
  message: string;
};

export function avatarLinkDisabledResult(): AvatarLinkKickResult {
  return {
    ok: true,
    started: false,
    avatar_link_enabled: false,
    message: AVATAR_LINK_DISABLED_MESSAGE,
  };
}

export function avatarLinkStartedResult(): AvatarLinkKickResult {
  return { ok: true, started: true, avatar_link_enabled: true, message: "" };
}

/** 自動削除まわりの設定変更時に、次回 signalAll で即座に判定させる。 */
export async function resetGroupRetentionSweep(db: Db): Promise<void> {
  await setMeta(db, GROUP_RETENTION_LAST_SWEEP_KEY, "");
}
