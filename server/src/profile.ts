import * as schema from "./schema";
import { objVal, strVal, parseJsonRecord } from "./core";

export { parseJsonRecord };
import type { CharacterRow, Db } from "./core";


// ------------------------------------------------------- profile conversion

export type ProfileParts = { name: string; settingsText: string; relationText: string; sourceProfileId: string | null; sourceUpdatedAt: string | null; themeColor: string};

function section(title: string, body: unknown): string | null {
if (body == null) return null;
const s = String(body).trim();
if (!s) return null;
return `「${title}」\n${s}`;
}

/** avatar-profile v1.0 JSON → 設定本文＋関係・呼び方（配信ツールの変換仕様と同一）。 */
export function profileToParts(profile: Record<string, unknown>): ProfileParts {
if (!profile || profile["format"]!== "avatar-profile") {
throw new Error("avatar-profile 形式ではないJSONです（アバター総合管理アプリの書き出しを使ってください）");
}
const parts: (string | null)[] = [];
parts.push(section("名前", profile["name"]));
parts.push(section("概要", profile["summary"]));
parts.push(section("挨拶の例", profile["greeting"]));
const bg = objVal(profile["background"]);
const bgText = strVal(bg["text"]);
parts.push(section("人物設定", bgText? bgText.slice(0, 4000): ""));
parts.push(section("参考情報の要約", bg["link_summary"]));
// 演じる姿・状況（v3.0）: portrayal_focus_status が "failed" の時は、資料に
// 当たる部分が無いと判定済みで指定は無効のため、含めない。
const portrayalFocus = strVal(bg["portrayal_focus"]).trim();
if (portrayalFocus && strVal(bg["portrayal_focus_status"])!== "failed") {
parts.push(
`「演じる姿・状況」\n${portrayalFocus}\n（この姿・状況を前提として応答してください。口調・言葉遣い・態度・知識・振る舞いも、その姿・状況に合わせてください）`,
);
}
const relationParts: (string | null)[] = [];
relationParts.push(section("対話相手との関係", bg["user_relationship"]));
relationParts.push(section("対話相手の呼び方", profile["call_user_as"]));
const speech = objVal(profile["speech"]);
parts.push(section("話し方", speech["style"]));
const st = objVal(speech["structured"]);
const structuredLines = [
strVal(st["first_person"])? `一人称: ${strVal(st["first_person"])}`: null,
strVal(st["second_person"])? `二人称: ${strVal(st["second_person"])}`: null,
strVal(st["catchphrase"])? `口癖: ${strVal(st["catchphrase"])}`: null,
strVal(st["memo"])? `話し方のメモ: ${strVal(st["memo"])}`: null,
].filter(Boolean);
if (structuredLines.length) parts.push(`「話し方の要点」\n${structuredLines.join("\n")}`);
// 口調の参考資料（v3.0）: 参考動画の台詞から得た所見。参考資料であり、
// 台詞や言い回しの正本ではない旨を明記して区別する。
const videoNotes = strVal(bg["video_notes"]).trim();
if (videoNotes) {
parts.push(
`「口調の参考資料」\n（以下は参考動画の台詞から得た口調の所見です。参考資料であり、このキャラクターの台詞や言い回しの正本ではありません）\n${videoNotes}`,
);
}
const flavor = objVal(profile["flavor"]);
// 実効頻度（v3.0）: 書き出しJSONに effective_frequency があればそれを正とし、
// 無ければ frequency ?? level（level の既定は新形式の既定値 3）。
const flavorLevel = typeof flavor["level"] === "number"? (flavor["level"] as number): 3;
const traitsRaw = Array.isArray(flavor["traits"])? flavor["traits"]: [];
const traits = traitsRaw
.map((t) => objVal(t))
.filter((t) => t["enabled"]!== false)
.map((t) => {
const eff =
typeof t["effective_frequency"] === "number"
? (t["effective_frequency"] as number)
: typeof t["frequency"] === "number"
? (t["frequency"] as number)
: flavorLevel;
const ex = (Array.isArray(t["examples"])? t["examples"]: []).filter((e): e is string => typeof e === "string" &&!!e);
const scenes = (Array.isArray(t["scenes"])? t["scenes"]: []).filter((e): e is string => typeof e === "string" &&!!e);
const meta = [`頻度: ${eff}/5`, ...(scenes.length? [`場面: ${scenes.join("・")}`]: [])].join("、");
const label = strVal(t["label"]).trim();
return { eff, line: label? `- ${label}（${meta}）${ex.length? `（例: ${ex.map((e) => `「${e}」`).join(" ")}）`: ""}`: "" };
})
// 実効頻度 0 は無効同然として除外する。ラベルが空の項目も除外する。
.filter((t) => t.eff > 0 && t.line!== "")
.map((t) => t.line);
if (traits.length) {
parts.push(
`「性格の特徴」\n（頻度は0〜5で、大きいほどよく表れます。場面が指定されている特徴は、その場面で特に表れます）\n${traits.join("\n")}`,
);
}
parts.push(section("固有の記憶", profile["avatar_memory"]));
const settingsText = parts.filter(Boolean).join("\n\n");
if (!settingsText) throw new Error("プロフィールから設定テキストを構築できませんでした");
const name = strVal(profile["name"]).trim() || "名称なし";
return {
name,
settingsText,
relationText: relationParts.filter(Boolean).join("\n\n"),
sourceProfileId: typeof profile["id"] === "string" && profile["id"]? (profile["id"] as string): null,
sourceUpdatedAt: typeof profile["updated_at"] === "string" && profile["updated_at"]? (profile["updated_at"] as string): null,
themeColor: strVal(profile["theme_color"]),
};
}

/**
 * 保持JSONが無いキャラの書き出し用に、現在の設定から avatar-profile 形式の
 * JSONを組み立てる（exportCharactersData のフォールバック）。設定本文は
 * background.text へ入れ、関係・呼び方は保持している relationText を
 * 「対話相手との関係」「対話相手の呼び方」の節へ分解して入れる
 * （分解できない場合は関係欄へそのまま入れる）。
 */
export function buildExportProfileJson(c: CharacterRow): string {
  let userRelationship = "";
  let callUserAs: string | null = null;
  const rel = c.relationText.trim();
  if (rel) {
    const relHead = "「対話相手との関係」";
    const callHead = "「対話相手の呼び方」";
    const callIdx = rel.indexOf(callHead);
    if (rel.startsWith(relHead) && callIdx !== 0) {
      userRelationship = (callIdx >= 0 ? rel.slice(relHead.length, callIdx) : rel.slice(relHead.length)).trim();
      if (callIdx >= 0) callUserAs = rel.slice(callIdx + callHead.length).trim() || null;
    } else {
      userRelationship = rel;
    }
  }
  const profile: Record<string, unknown> = {
    format: "avatar-profile",
    format_version: "1.0",
    name: c.name,
    background: {
      text: c.settingsText,
      user_relationship: userRelationship || null,
    },
    call_user_as: callUserAs,
  };
  if (c.themeColor) profile["theme_color"] = c.themeColor;
  return JSON.stringify(profile, null, 2);
}

/** 表示名をアプリ全体で一意にする（重複時は連番）。 */
export async function uniqueDisplayName(db: Db, base: string, excludeId?: number): Promise<string> {
const rows = await db.select().from(schema.characters);
const taken = new Set(rows.filter((r) => r.id!== excludeId).map((r) => r.displayName));
if (!taken.has(base)) return base;
for (let i = 2; i < 1000; i++) {
const cand = `${base}${i}`;
if (!taken.has(cand)) return cand;
}
return `${base}-${Date.now()}`;
}

/** avatar-profile JSON 文字列を解釈する（形式が avatar-profile でなければ null）。
 * エラー文言は呼び出し側が文脈に合わせて出す（この関数は成否だけを返す）。 */
export function parseAvatarProfile(text: string): Record<string, unknown> | null {
  const rec = parseJsonRecord(text);
  return rec && rec["format"] === "avatar-profile" ? rec : null;
}
