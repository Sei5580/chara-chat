// 環境固有の既定値（差し替え可能なもの）。
//
// 連携先（アバター総合管理）のスペース slug の既定値。別の Muse へ
// 移した場合は環境変数 CHARA_CHAT_AVATAR_MANAGER_SLUG で上書きする
// （解決は privileged.ts の resolveMediatorPaths）。仲介手順文の組み立て
// （mediator.ts）とホスト側の解決（privileged.ts）の両方から参照する
// ため、ここに1つだけ置く。
export const DEFAULT_AVATAR_MANAGER_SLUG = "abatazong-he-guan-li";
