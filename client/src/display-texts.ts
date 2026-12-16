// 表示文専用ファイル（設計書 v3.3）
//
// このアプリの画面に表示される静的な文章は、全てこのファイルに名前付きの
// 定数として集約する。画面側（App.tsx 等）はこのファイルだけを参照し、
// 文言を直接書かない。文言を変えたい時はこのファイルだけを編集すればよい。
//
// 対象外: キャラ名・発言本文・日付などの動的データそのもの、生成プロンプト、
// サーバ側で組み立てる通知文。動的な値を埋め込む文は、値を引数に取る
// 関数として置く（例: characterSettingsTitle）。
//
// 構成は画面・部品ごとに名前空間を分けてある。同じ文言が複数箇所で使われる
// 場合は common などへ寄せて一本化してある。

// 複数の名前空間にまたがって使う同一文言は、表記のずれを防ぐため定数へ
// 寄せて参照する。
const GENERATION_FAILED = "生成に失敗しました";
const IMPORT_DONE = "取り込みが完了しました。";
const IMPORT_FAILED = "取り込みに失敗しました。";
const GROUP_DELETE_DESC = "このグループを削除します。元には戻せません";
const SCHEDULE_CREATE = "スケジュールを作成";
// レビューまわりで名前空間をまたいで使う同一文言（通常レビュー・設定全体
// レビュー・レビュー履歴・自動レビューの結果で共通）。
const REVIEW_REGISTERED =
  "レビューを登録しました。見直しが終わると設定へ自動で反映されます。結果はレビュー履歴で確認できます。";
const REVIEW_FAILED = "レビューの送信に失敗しました";
const REVIEW_REQUIRED = "指摘を入力してください。";
const REVIEW_SUBMIT = "レビューを送る";
const REVIEW_SENDING = "送信中…";
const REVIEW_GOOD_REGISTERED =
  "グッドとして記録しました。設定の見直しは行いません。";
const REVIEW_NO_CHANGE_NOTE = "見直しの結果、設定の変更はありませんでした。";
const REVIEW_FAILED_NOTE_SUFFIX = "（設定は変更されていません）";
const REVIEW_INTENT_HEADING = "改訂の意図";
const REVIEW_DIFF_HEADING = (n: number) => `設定の差分（${n}件）`;
// グループ名の表示（スケジュール一覧と「自動」シートで共通）。
const GROUP_TARGET_NAME = (name: string) => `グループ「${name}」`;
// 「自動」の設定まわりの見出し（メニュー・シート・グループメニューで共通）。
const AUTO_TOPIC_SETTINGS = "自動設定";

export const TEXTS = {
  // ------------------------------------------------------------ 共通
  common: {
    cancel: "キャンセル",
    close: "閉じる",
    save: "保存する",
    saving: "保存中…",
    loading: "読み込み中…",
    loadFailed: "読み込みに失敗しました。",
    renderFailed: "表示に失敗しました。",
    reload: "再読み込み",
    delete: "削除",
    deleteConfirm: "削除する",
    deleteFailed: "削除に失敗しました",
    change: "変更する",
    edit: "編集",
    backToList: "一覧へ戻る",
    saveFailed: "保存に失敗しました",
    changeFailed: "変更に失敗しました",
    selected: "選択中",
    all: "すべて",
    uncategorized: "未分類",
    category: "カテゴリ",
    memberCount: (n: number) => `${n}人`,
    selectedCount: (n: number) => `選択中 ${n}人`,
    categoryEmpty: "このカテゴリのキャラクターはいません。",
    noCategoriesYet:
      "まだカテゴリが登録されていません。「その他」メニューの「カテゴリ管理」からカテゴリを追加してください。",
    categoryAria: (name: string) => `カテゴリ「${name}」`,
    categoryFilterGroupAria: "カテゴリの選択（複数選択可）",
    // キャラ選択を使う作成・編集画面のステップ分けと上部固定バー（2026-12-06）。
    // 一覧をスクロールしても戻る／次へ／保存などの操作は上部に残る。
    next: "次へ",
    back: "戻る",
    stepIndicator: (current: number, total: number) => `${current} / ${total}`,
    stepCharacters: "キャラクター選択",
    stepSettings: "設定",
    stepOutput: "出力の設定",
    // 開閉できる枠（CollapsibleFrame）の見出しボタンの読み上げ名。
    sectionToggleAria: (title: string, open: boolean) => `「${title}」を${open ? "閉じる" : "開く"}`,
  },

  // ------------------------------------------------------------ 失敗通知（setFailureNoticeText）
  notice: {
    inputCheck: "入力内容を確認してください。",
    genericFailure: "うまくいきませんでした。もう一度お試しください。",
  },

  // ------------------------------------------------------------ 生成の失敗理由
  failReasons: {
    timeout: "タイムアウト（10分以内に生成が終わりませんでした）",
    pendingTimeout: "返信の生成が始まらないまま時間切れになりました。時間をおいて再度お試しください",
    rateLimited: "Claudeの利用上限に達しました。時間をおいて再度お試しください",
    authError: "生成に使うClaudeのログインセッションが切れています。再ログインしてください。",
    generationError: GENERATION_FAILED,
    fallback: GENERATION_FAILED,
    withDetail: (reason: string) => `生成に失敗しました（${reason}）`,
  },

  // ------------------------------------------------------------ 経過時間の表記
  elapsed: {
    seconds: (n: number) => `${n}秒`,
    minutes: (n: number) => `${n}分`,
    hoursMinutes: (h: number, m: number) => `${h}時間${m}分`,
  },

  // ------------------------------------------------------------ 一覧の状態バッジ
  status: {
    pending: "返信待ち",
    processing: "生成中",
    failed: "失敗",
    unreplied: (n: number) => `未返信 ${n}`,
  },

  // ------------------------------------------------------------ 返信リクエストのバナー
  requestBanner: {
    replyWord: "返信",
    groupWord: "掛け合い",
    failedSuffix: "。送った文章は入力欄に戻してあります。",
    generating: (word: string, elapsed: string) => `${word}を生成中です…（${elapsed}経過）`,
    waiting: (word: string, elapsed: string) =>
      `${word}待ちです（発言から${elapsed}）。生成には数分かかることがあります。`,
  },

  // ------------------------------------------------------------ 区切り表示
  divider: {
    newMessages: "新着",
    newMessagesAria: "ここから新着の返信です",
  },

  // ------------------------------------------------------------ 区間（履歴の区切り・フレーム表示）
  segment: {
    bandAria: (date: string | null) =>
      date
        ? `ここからは過去の履歴を参照せずに生成された会話です（この区間の最初の生成は${date}）`
        : "ここからは過去の履歴を参照せずに生成された会話です",
  },

  // ------------------------------------------------------------ 全文出力シート
  exportSheet: {
    closeAria: "全文出力を閉じる",
    description:
      "このチャットの全履歴を時系列順に並べたプレーンテキストです。「キャラ名表示」をOFFにすると、各行の発言者名が外れて文章だけになります。",
    textLabel: "チャット全文",
    copyFailed:
      "コピーできませんでした。上のテキストを長押し（または全選択）してコピーしてください。",
    copy: "全文をコピー",
    copied: "コピーしました",
    showNames: "キャラ名表示",
    showNamesOn: "キャラ名表示 ON",
    showNamesOff: "キャラ名表示 OFF",
    chatTitle: (name: string) => `${name}とのチャット全文`,
    groupTitle: (name: string) => `グループ「${name}」の全文`,
  },

  // ------------------------------------------------------------ 画像変更シート
  imageEdit: {
    title: (name: string) => `${name}の画像を変更`,
    description:
      "画像ファイルを選ぶか、画像URLを指定して取得して保存します。",
    fileInputAria: "画像ファイルを選ぶ",
    chooseFile: "画像ファイルを選ぶ",
    chooseAnother: "別の画像を選ぶ",
    urlLabel: "画像URLから取得",
    urlPlaceholder: "https://…",
    urlInputAria: "画像URL",
    fetchFromUrl: "URLから取得",
    fetchingFromUrl: "URLから取得中…",
    fetchedFromUrlName: "URLから取得した画像",
    fetchFromUrlFailed: "URLから画像を取得できませんでした。",
    urlEmpty: "画像URLを入力してください。",
    cropAreaAria: "トリミング範囲。ドラッグで位置を調整できます",
    croppingAlt: "トリミング中の画像",
    zoom: "拡大・縮小",
    previewNote: "ドラッグで位置を調整できます。",
    currentAlt: (name: string) => `${name}の現在の画像`,
    currentNote: "現在の画像です。新しい画像を選ぶと差し替わります。",
    saveCropped: "トリミングして保存",
    notImageFile: "画像ファイルを選んでください。",
    loadImageFailed: "画像を読み込めませんでした。別のファイルをお試しください。",
    processFailed: "画像の処理に失敗しました。",
  },

  // ------------------------------------------------------------ キャラ設定メニュー
  characterMenu: {
    menuAria: (name: string) => `${name}の設定メニュー`,
    title: (name: string) => `${name}の設定`,
    editSettings: "設定を編集する",
    editSettingsDesc: "概要の確認と、項目ごとの入力欄での設定の書き換えをします",
    editImage: "画像を変更",
    editImageDesc: "画像を選んでトリミングして差し替えます",
    rename: "表示名を変更",
    renameDesc: "表示される名前だけを変えます",
    setCategory: "カテゴリを設定",
    setCategoryDesc: "カテゴリを選んで分類します（複数選択可）",
    deleteCharacter: "キャラを削除する",
    deleteCharacterDesc: "このキャラクターと会話ログを削除します。元には戻せません",
  },

  // ------------------------------------------------------------ キャラ設定の閲覧シート
  characterSettings: {
    displayName: "表示名",
    originalName: "元の名前",
    sourceProfileId: "取り込み元ID",
    createdAt: "登録日時",
    settingsTextHeading: "設定本文（生成に使われる内容）",
    relationTextHeading: "関係・呼び方",
    footerNote:
      "発言への指摘はチャット画面のレビューモードから行えます。",
    reviewHeading: "設定全体へのレビュー",
    reviewDesc:
      "このキャラクターの設定全体に対する指摘を送れます。送信すると、AIが設定全体を見直して自動で適用します。結果と差分はレビュー履歴に残り、履歴から取り消せます。",
    reviewLabel: "設定全体への指摘",
    reviewPlaceholder: "例: 一人称は「オレ」のはずが「ボク」になっている",
    reviewRequired: REVIEW_REQUIRED,
    reviewSubmit: REVIEW_SUBMIT,
    reviewSending: REVIEW_SENDING,
    reviewRegistered: REVIEW_REGISTERED,
    reviewFailed: REVIEW_FAILED,
    reviewOpenHistory: "レビュー履歴を見る",
  },

  // ------------------------------------------------------------ 設定の編集フォーム
  settingsEdit: {
    sheetAria: (name: string) => `${name}の設定を編集する`,
    title: "設定を編集する",
    notEditable:
      "このキャラクターは設定データ（avatar-profile形式）を保持していないため、ここからは編集できません。",
    intro:
      "保存すると、このアプリ内の設定が書き換わり、次の返信から反映されます。",
    sectionOverview: "概要",
    overviewNote:
      "生成に使われる設定本文と関係・呼び方は、上の項目を保存すると自動で組み直されます。",
    showOutput: "出力を確認する",
    hideOutput: "出力を閉じる",
    advancedButton: "詳細設定",
    advancedTitle: "詳細設定",
    advancedAria: (name: string) => `${name}の詳細設定`,
    advancedBack: "設定の編集に戻る",
    advancedIntro:
      "レビューに関する設定です。ここでの変更は、この画面でそのまま保存されます。",
    nameRequired: "名前を入力してください。",
    sectionBasic: "基本",
    sectionBackground: "背景",
    sectionSpeech: "話し方",
    sectionRelation: "相手との関係",
    sectionAppearance: "見た目の要素",
    sectionTraits: "フレーバー特性",
    labelName: "名前",
    labelSummary: "概要",
    labelGreeting: "挨拶の例",
    labelAvatarMemory: "固有の記憶",
    labelBackgroundText: "背景（本文）",
    labelLinks: "関連リンク",
    labelLinkSummary: "つながりの要約",
    labelPortrayalFocus: "演じる姿・状況",
    labelVideoUrls: "参考動画URL",
    labelSpeechStyle: "話し方の説明",
    labelFirstPerson: "一人称",
    labelSecondPerson: "二人称",
    labelCatchphrase: "口癖",
    labelSpeechMemo: "話し方のメモ",
    labelVideoNotes: "口調の参考資料（参考動画の所見）",
    labelUserRelationship: "相手との関係",
    labelCallUserAs: "相手の呼び方",
    hintOnePerLine: "1行に1件ずつ入力してください。",
    hintPortrayalFocus: "このキャラクターを演じる前提の姿・状況です。空欄なら指定なしです。",
    hintVideoNotes:
      "参考動画の台詞から得た口調の所見です。参考資料であり正本ではありません。",
    elementKeyAria: (i: number) => `見た目の要素${i + 1}の項目名`,
    elementValueAria: (i: number) => `見た目の要素${i + 1}の内容`,
    elementDeleteAria: (i: number) => `見た目の要素${i + 1}を削除`,
    elementKeyPlaceholder: "項目名（例: 髪）",
    elementValuePlaceholder: "内容",
    addElement: "＋ 要素を追加",
    traitNameAria: (i: number) => `フレーバー特性${i + 1}の名前`,
    traitDeleteAria: (i: number) => `フレーバー特性${i + 1}を削除`,
    traitNamePlaceholder: "特性の名前",
    traitExamplesLabel: "例（1行に1件）",
    traitEnabled: "この特性を有効にする",
    addTrait: "＋ 特性を追加",
  },

  // ------------------------------------------------------------ 表示名の変更シート
  renameCharacter: {
    title: "表示名を変更",
    description: "一覧やチャットで表示される名前を変えます（設定には影響しません）。",
    label: "表示名",
    nameRequired: "表示名を入力してください。",
  },

  // ------------------------------------------------------------ カテゴリ管理シート
  categoryManage: {
    title: "カテゴリ管理",
    closeAria: "カテゴリ管理を閉じる",
    description:
      "カテゴリはキャラ一覧の絞り込みに使います。\n1キャラに複数のカテゴリを設定でき、各キャラへの割り当てはキャラの設定メニュー「カテゴリを設定」から行います。",
    newNameLabel: "新しいカテゴリ名",
    namePlaceholder: "例: ゲーム",
    parentLabel: "親カテゴリ",
    topLevelOption: "Root",
    add: "追加",
    adding: "追加中…",
    empty: "まだカテゴリがありません。",
    nameLabel: "カテゴリ名",
    parentNote: "自分自身と自分の子カテゴリは親に選べません。",
    parentDisplay: (name: string | null) => (name != null ? `親: ${name}` : "最上位"),
    unknownParent: "（不明）",
    deleteConfirmPrefix: "削除しますか？",
    deleteChildMoveNote: (dest: string) => `子カテゴリは${dest}の下へ移動します。`,
    deleteDestTop: "最上位",
    deleteDestNamed: (name: string) => `「${name}」`,
    cancelDelete: "やめる",
    editAria: (name: string) => `カテゴリ「${name}」を編集`,
    deleteAria: (name: string) => `カテゴリ「${name}」を削除`,
    nameRequired: "カテゴリ名を入力してください。",
    addFailed: "追加に失敗しました",
  },

  // ------------------------------------------------------------ カテゴリ割り当てシート
  categoryAssign: {
    sheetAria: (name: string) => `${name}のカテゴリを設定`,
    title: (name: string) => `${name}のカテゴリ`,
    description:
      "複数のカテゴリを選べます。複数に登録したキャラは、どのカテゴリで絞り込んでも表示されます。何も選ばなければ未分類になります。",
    blockedByChild: (name: string) => `子カテゴリ「${name}」を選択中のため選べません`,
    currentlyUncategorized: "現在は未分類です（カテゴリ未選択）。",
    setFailed: "設定に失敗しました",
  },

  // ------------------------------------------------------------ 一括取り込みのステータス（ローカル改善4の復元）
  importStatus: {
    running: "取り込み中…",
    runningBanner: (elapsed: string) =>
      elapsed ? `アバター管理から一括取り込み中です…（${elapsed}経過）` : "アバター管理から一括取り込み中です…",
    runningNote: "取り込み中です。完了するまでしばらくお待ちください。このシートを閉じても取り込みは続きます。",
    doneBanner: (note: string) => (note ? `${IMPORT_DONE}${note}` : IMPORT_DONE),
    failedBanner: (note: string) => (note ? `${IMPORT_FAILED}${note}` : IMPORT_FAILED),
    doneNote: (note: string) => (note ? note : IMPORT_DONE),
    failedNote: (note: string) => (note ? note : IMPORT_FAILED),
    dismissAria: "取り込み結果の表示を閉じる",
    imageFailedNotice: (count: number) => `画像を取得できなかったキャラが${count}件あります`,
  },

  // ------------------------------------------------------------ カテゴリのアバター管理への反映
  categoryPush: {
    button: "カテゴリをアバター管理へ反映",
    desc: "このアプリで登録したカテゴリ割り当てを、アバター管理の同名プロファイルへ適用します（カテゴリ以外は変更しません）。",
    running: "反映中…",
    runningBanner: (elapsed: string) =>
      elapsed ? `カテゴリをアバター管理へ反映中です…（${elapsed}経過）` : "カテゴリをアバター管理へ反映中です…",
    runningNote: "反映中です。完了するまでしばらくお待ちください。このシートを閉じても反映は続きます。",
    doneBanner: (note: string) => (note ? `カテゴリの反映が完了しました。${note}` : "カテゴリの反映が完了しました。"),
    failedBanner: (note: string) => (note ? `カテゴリの反映に失敗しました。${note}` : "カテゴリの反映に失敗しました。"),
    started: "反映を開始しました。完了まで少し時間がかかります。",
  },

  // ------------------------------------------------------------ お気に入り
  favorite: {
    add: "お気に入りに登録",
    remove: "お気に入りを解除",
    addDesc: "お気に入り登録をすると、一覧で優先して表示されます",
    removeDesc: "お気に入り登録を解除します",
    saveFailed: "お気に入りの切り替えに失敗しました",
  },

  // ------------------------------------------------------------ レビュー
  review: {
    statusLabels: {
      pending: "処理待ち",
      processing: "見直し中",
      done: "完了（自動適用済み）",
      no_change: "変更なし",
      failed: "失敗",
      cancelled: "取りやめ",
      good: "グッド",
    } as Record<string, string>,
    failReasons: {
      timeout: "タイムアウト（10分以内に見直しが終わりませんでした）",
      pending_timeout: "見直しが始まらないまま時間切れになりました",
      auth_error: "生成に使うClaudeのログインセッションが切れています。再ログインすると直ります",
      rate_limited: "Claudeの利用上限に達しました",
      generation_error: "生成に失敗しました",
      invalid_json: "見直し結果がJSONとして読み取れませんでした",
      invalid_format: "見直し結果の形式が avatar-profile ではありませんでした",
      name_mismatch: "見直し結果のキャラクター名が対象と一致しませんでした",
      id_mismatch: "見直し結果のプロファイルIDが元のものと変わっていました",
      invalid_profile: "見直し結果から設定を構築できませんでした",
      no_source_json: "元の設定JSONが保持されていないため、見直しできませんでした",
      character_not_found: "キャラクターが見つかりませんでした",
    } as Record<string, string>,
    failFallback: "見直しに失敗しました",
    failWithDetail: (reason: string) => `見直しに失敗しました（${reason}）`,
    modeToggle: (active: boolean) => (active ? "レビューモード ON" : "レビューモード"),
    panelAria: "レビューの指摘を書く",
    targetLabel: (speakerName: string) => `レビュー対象（${speakerName}の発言）`,
    cancelSelectionAria: "レビューの選択をやめる",
    feedbackLabel: "設定と異なっている点",
    feedbackPlaceholder: "例: 一人称は「私」のはずが「ボク」になっている",
    feedbackRequired: REVIEW_REQUIRED,
    sending: REVIEW_SENDING,
    submit: REVIEW_SUBMIT,
    // バッド選択時の送信ボタンは「要望を送る」と表示する。
    badSubmit: "要望を送る",
    // グッド／バッドの二択（2026-12-04）: レビュー入力の前に選ばせる。
    verdictPrompt: "この発言はどうでしたか？",
    goodButton: "グッド",
    badButton: "バッド",
    goodButtonAria: "良かった（グッド）として送る",
    badButtonAria: "悪い点がある（バッド）として送る",
    // グッドの理由はプルダウンで選ばせる（2026-12-04）: 選ぶまで送信できない。
    // 「自分で入力」を選んだ時だけ自由記入欄を出す。
    goodReasonLabel: "良かった理由",
    goodReasonUnselected: "理由を選んでください",
    goodReasonOptions: ["面白い", "素晴らしい", "このキャラっぽい", "丁度いい", "期待を超えた", "自分で入力"],
    goodReasonCustomOption: "自分で入力",
    goodReasonCustomLabel: "良かった点",
    goodReasonPlaceholder: "例: 語尾や一人称が設定通りで、らしさが出ていた",
    goodReasonRequired: "良かった理由を選んでください。",
    goodNote:
      "送信すると良かった点として記録されます。",
    goodRegisteredNotice: REVIEW_GOOD_REGISTERED,
    openHistoryForChar: "このキャラのレビュー履歴",
    panelNote:
      "送信するとAIがキャラ設定を見直して自動で適用します。結果と差分、改訂の意図はレビュー履歴に残ります。",
    selectMessageAria: (excerpt: string) => `この発言をレビュー対象に選ぶ: ${excerpt}`,
    registeredNotice: REVIEW_REGISTERED,
    submitFailed: REVIEW_FAILED,
    reviewModeSaveFailed: "レビューモードの切り替えを保存できませんでした。表示を元の状態に戻しました。",
    chatBanner: "レビューモード中です。キャラの発言をタップして選ぶと、設定と違う点を指摘できます。",
    groupBanner:
      "レビューモード中です。キャラの発言をタップして選ぶと設定への指摘ができます。",
    historyButton: "レビュー履歴",
  },

  // ------------------------------------------------------------ レビュー履歴シート
  reviewHistory: {
    title: (name: string) => `${name}のレビュー履歴`,
    closeAria: "レビュー履歴を閉じる",
    description:
      "指摘を受けてAIが見直した結果です。差分があった見直しは自動で設定に適用されます。",
    empty:
      "まだレビューはありません。レビューモードで指摘をするとここに記録されます。",
    revertFailed: "取り消しに失敗しました",
    articleAria: (date: string) => `レビュー ${date}`,
    revertedBadge: "取り消し済み",
    autoBadge: "自動",
    // グッド／バッドのバッジ（2026-12-04）: 手動の発言レビューにだけ付く。
    goodBadge: "グッド",
    badBadge: "バッド",
    goodFeedbackHeading: "良かった理由",
    goodNoReason: "（良かった理由の記入なし）",
    goodNote: "グッドとして記録されました。設定の見直しは行われていません。",
    groupMessage: "グループでの発言",
    chatMessage: "1対1での発言",
    settingsMessage: "設定全体へのレビュー",
    novelMessage: "小説作品からのレビュー",
    novelTargetBody: (body: string) => body || "（対象作品）",
    targetHeading: "対象の発言",
    autoTargetHeading: "今回の利用者のメッセージ",
    autoFeedbackHeading: "自動レビューの方針",
    settingsTargetBody: "（特定の発言ではなく、設定全体へのレビューです）",
    feedbackHeading: "指摘",
    intentHeading: REVIEW_INTENT_HEADING,
    failedNoteSuffix: REVIEW_FAILED_NOTE_SUFFIX,
    failDetailLabel: (detail: string) => `詳細: ${detail}`,
    noChangeNote: REVIEW_NO_CHANGE_NOTE,
    diffHeading: REVIEW_DIFF_HEADING,
    diffEmpty: "（なし）",
    diffDeleted: "（削除）",
    diffBefore: "変更前: ",
    diffAfter: "変更後: ",
    diffChangedPart: "変わった部分",
    diffFullSummary: "変更前・変更後の全文",
    beforeJsonSummary: "変更前の設定JSON全文",
    fullJsonSummary: "再出力された設定JSON全文（変更後）",
    copyJson: "JSONをコピー",
    copied: "コピーしました",
    revertConfirm:
      "この改訂を取り消して、変更前の設定に戻しますか？（この改訂より後の見直しも上書きされます）",
    revertCancel: "やめる",
    revertDo: "取り消す",
    revertButton: "この改訂を取り消す",
    revertedNote: (date: string) => `${date} に取り消され、変更前の設定に戻っています。`,
    rereviewBadge: "再レビュー",
    // ------------------------------------------------ 再レビュー欄
    rereviewFeedbackHeading: "再レビューの要望",
    rereviewOpen: "再レビューする",
    rereviewHeading: "再レビュー",
    rereviewDesc:
      "前回の結果が意図通りでなかった時に、前回のレスポンス・改訂の意図・変更内容と対象の発言だけを材料にもう一度見直しを求めます。",
    rereviewFeedbackLabel: "どう直してほしいか",
    rereviewPlaceholder: "例: 一人称は直ったが、語尾まで変わってしまった。語尾は元のままにしてほしい",
    rereviewRequired: "どう直してほしいかを書いてください",
    rereviewSubmit: "再レビューを送る",
    rereviewSending: REVIEW_SENDING,
    rereviewRegistered: "再レビューを登録しました。見直しが終わると、この履歴に結果が追加されます。",
    rereviewFailed: "再レビューの登録に失敗しました",
    revertBeforeButton: "変更前に戻す",
    revertBeforeConfirm:
      "このレビューの変更前に戻しますか？（このレビューより後の見直しも上書きされます）",
  },

  // ------------------------------------------------------------ 発言ごとのレビュー履歴シート
  conversationReviews: {
    messageTitle: "この発言のレビュー履歴",
    messageCloseAria: "この発言のレビュー履歴を閉じる",
    messageDescription:
      "この発言に対して行ったレビューとその結果です。再レビューや変更前に戻す操作もここから行えます。",
    messageEmpty: "この発言に対するレビューはまだありません。",
    messageButtonAria: "この発言のレビュー履歴を見る",
  },

  // ------------------------------------------------------------ 自動レビューの結果（会話画面）
  autoReview: {
    resultButton: "レビュー結果",
    resultButtonAria: "この回の自動レビューの結果を見る",
    resultTitle: "自動レビューの結果",
    closeAria: "自動レビューの結果を閉じる",
    statusLabels: {
      pending: "実行待ち",
      processing: "実行中",
      done: "変更あり",
      no_change: "変更なし",
      failed: "失敗",
      cancelled: "取りやめ",
    } as Record<string, string>,
    waitingNote: "まだ見直しが終わっていません。終わると結果がここに表示されます。",
    noChangeNote: REVIEW_NO_CHANGE_NOTE,
    failedNoteSuffix: REVIEW_FAILED_NOTE_SUFFIX,
    intentHeading: REVIEW_INTENT_HEADING,
    diffHeading: REVIEW_DIFF_HEADING,
    revertedNote: "この改訂はレビュー履歴から取り消されています。",
    historyHint: "差分の詳細と取り消しは、各キャラのレビュー履歴から行えます。",
  },

  // ------------------------------------------------------------ 再生成（レビューモード）
  regen: {
    button: "再生成",
    buttonAria: (hasHistory: boolean) => (hasHistory ? "この生成を再生成する" : "この生成を再生成する"),
    historyButton: "再生成履歴",
    runningLabel: "再生成中…",
    sheetTitle: "再生成",
    sheetAria: "再生成の設定",
    sheetDesc:
      "今のキャラクター設定を使い、元の生成の時と同じ条件でもう一度生成します。結果は再生成履歴に保存されます。",
    countLabel: "再生成の回数",
    countAria: "再生成の回数",
    countSuffix: (n: number) => `${n}回`,
    slotHeading: (i: number) => `${i + 1}回目の生成`,
    engineLabel: "AI",
    engineAria: (i: number) => `${i + 1}回目の生成で使うAI`,
    modelLabel: "モデル",
    modelAria: (i: number) => `${i + 1}回目の生成で使うClaudeのモデル`,
    engineClaude: "Claude",
    engineMuse: "Muse",
    modelAuto: "自動（auto）",
    modelSonnet: "Sonnet",
    modelOpus: "Opus",
    modelHaiku: "Haiku",
    start: "生成",
    starting: "開始中…",
    startFailed: "再生成を開始できませんでした",
    historyTitle: "再生成履歴",
    historyAria: "再生成履歴",
    historyDesc:
      "1回目の生成と、再生成されたテキストの一覧です。「選び直す」を押すと、そのテキストがこの生成として反映されます。",
    originalLabel: "1回目の生成",
    regenLabel: (n: number) => `再生成 ${n}回目`,
    adoptedBadge: "採用中",
    orphanedBadge: "対象が破棄済み",
    failedLabel: "失敗",
    pendingLabel: "生成待ち",
    processingLabel: "生成中",
    authWaitLabel: "ログイン待ち（Claudeのログイン切れで保留中。再ログイン後に自動で再開します）",
    rateWaitLabel: "制限待ち（Claudeの使用量上限で保留中。リセット後に自動で再開します）",
    cancelledLabel: "キャンセル",
    nonIsolatedNote: "（分離されていない生成）",
    contextSnapshot: "文脈: スナップショット",
    contextLog: "文脈: ログから復元",
    choicesHeading: "次の返事の候補",
    adopt: "選び直す",
    adopting: "反映中…",
    adoptFailed: "選び直しに失敗しました",
    empty: "まだ再生成の履歴がありません。",
    loadFailed: "再生成履歴の読み込みに失敗しました。",
    confirmTitle: "続きのテキストは破棄されます",
    confirmBody: (messages: number, batches: number) =>
      `この生成より後の続き（${messages}件の発言・${batches}件の生成分）は破棄されます。破棄した内容は元に戻せません。`,
    confirmActiveNote: "続きの範囲で処理中・待機中の生成は取り消されます。",
    confirmDo: "破棄して選び直す",
    confirmCancel: "やめる",
    deleteButton: "削除",
    deleteAria: "この生成とその後の会話を削除する",
    deleteTitle: "この生成とその後の会話を削除",
    deleteBody: (messages: number, batches: number) =>
      `この生成と、その後の会話（${messages}件の発言・${batches}件の生成分）をすべて削除します。削除した内容は元に戻せません。`,
    deleteActiveNote: "処理中・待機中の生成は取り消されます。",
    deleteDo: "削除する",
    deleting: "削除中…",
    deleteFailed: "削除に失敗しました",
  },

  // ------------------------------------------------------------ ホーム（一覧）
  home: {
    tabListAria: "チャットの種類",
    tabPersonal: "個人",
    tabGroup: "グループ",
    tabNovel: "小説",
    charactersSectionAria: "個人チャット",
    charactersHeading: "個人チャット",
    addCharacter: "キャラを追加",
    other: "その他",
    otherMenuAria: "その他のメニュー",
    otherMenuTitle: "その他",
    exportCharacters: "キャラ情報を出力",
    exportCharactersDesc: "キャラクターを選んで、設定JSONをファイルに書き出します",
    categoryManageDesc: "カテゴリの追加・名前変更・削除と、親子関係の設定をします",
    sortLabel: "並び替え",
    searchLabel: "キャラ名で検索",
    searchPlaceholder: "キャラ名で検索",
    searchEmpty: "検索に一致するキャラクターはいません。",
    sortAdded: "追加順",
    sortGojuon: "五十音順",
    sortRecent: "最近使用した順",
    sortDirLabel: "並び順の向き",
    sortAsc: "昇順",
    sortDesc: "降順",
    compactToggle: (on: boolean) => (on ? "簡易表示" : "通常表示"),
    openChatAria: (name: string, unread: number) =>
      `${name}とのチャットを開く${unread > 0 ? `（未読の返信${unread}件）` : ""}`,
    favoriteMarkAria: "お気に入り",
    settingsAria: (name: string) => `${name}の設定`,
    noCharacters:
      "まだキャラクターがいません。アバター総合管理のプロファイルを取り込むか、書き出しJSONを貼って追加できます。",
    bulkImport: "アバター管理から一括取り込み",
    bulkImportDesc: "アバター総合管理の現在のプロファイルをまとめて取り込みます（画像つき）",
    importStarted:
      "取り込みを開始しました。反映まで少し時間がかかります。この画面は自動で更新されます。",
    importStartedShort: "取り込みを開始しました。反映まで少し時間がかかります。",
    addByJson: "書き出しJSONで追加",
    categoryFilterEmpty:
      "このカテゴリのキャラクターはいません。キャラの設定メニュー「カテゴリを設定」から分類できます。",
    groupsSectionAria: "グループチャット",
    groupsHeading: "グループチャット",
    createGroup: "グループを作る",
    randomCreateNow: "今すぐランダム作成",
    randomCreating: "作成中…",
    randomCreateNowDesc: "押した瞬間にランダムな顔ぶれで作ります",
    randomCreateBySchedule: "スケジュールで自動作成",
    randomCreateByScheduleDesc: "決めた時刻に自動で作り続けます",
    randomCreateNeedChars: (n: number) =>
      `グループを自動作成するにはキャラクターが3人以上必要です（現在${n}人）。キャラを追加してください。`,
    groupCreateFailed: "グループの作成に失敗しました",
    noGroups:
      "グループはまだありません。",
    favoritesOnly: "お気に入りのみ表示",
    favoritesOnlyEmpty:
      "お気に入りのグループはまだありません。グループを開いて設定からお気に入りに登録できます。",
    openGroupAria: (name: string, unread: number) =>
      `グループ「${name}」を開く${unread > 0 ? `（未読の返信${unread}件）` : ""}`,
    groupMenuAria: (name: string) => `グループ「${name}」のメニュー`,
    groupMenuTitle: (name: string) => `グループ「${name}」`,
    groupDelete: "削除",
    groupDeleteDesc: GROUP_DELETE_DESC,
    groupDeleteFailed: "グループの削除に失敗しました",
    groupDissolved: "解散済み（ログの閲覧のみ）",
    // 一覧（個人・グループ共通）で「自動設定」が有効で、自動投稿の
    // 残り回数が1回以上ある行に付ける表示。「自動：N」の N は残り回数。
    // 残りが0になった行にはバッジも枠色も付けず、通常表示に戻す
    // （表示側で出し分けるため、ここでは残り回数を受け取る関数にする）。
    autoOnBadge: (remaining: number) => `自動：${remaining}`,
    // グループ一覧で、そのグループを対象にするスケジュールが1個以上ある
    // グループの行に付ける表示。自動のバッジと併記できる。
    scheduleOnBadge: "スケジュール",
    prevPage: "前のページ",
    nextPage: "次のページ",
    pageIndicator: (page: number, count: number, total: number) =>
      `${page} / ${count} ページ（全${total}件）`,
    footerNote:
      "発言を送るとAIが自動で返信を書きます（数分かかることがあります）。生成に渡される履歴は直近20発言までで、それより前の会話は参照されません。",
    globalSettingsAria: "全体設定",
    globalSettingsHeading: "全体設定",
    notifyReply: "返信が届いたらMuseに通知する",
    notifyReplyDesc:
      "ONにすると、キャラからの返信が届いた時に、Muse側へメッセージが送られます。なお、Claudeのトークン切れで生成に失敗した場合はOFFでも通知されます。",
    replyEngine: "返信を考えるAI",
    replyEngineDesc:
      "すべてのチャットの返信生成と、レビューの見直しに使うAIです。自動の議題作成には影響しません。",
    engineClaude: "Claude",
    engineMuse: "Muse",
    claudeModel: "Claudeのモデル",
    claudeModelAuto: "自動（auto）",
    claudeModelSonnet: "Sonnet",
    claudeModelOpus: "Opus",
    claudeModelHaiku: "Haiku",
    engineClaudeCaution:
      "Claudeの注意点: 生成にはClaudeの契約とログインが必要です。ログインが切れると返信が作れなくなります。生成は履歴とは完全に切り離されたヘッドレス実行で行われるため、普段の会話の記憶や人格がキャラの返信に混ざることはありません。キャラ設定と会話履歴だけを材料に返信を作ります。",
    engineMuseCaution:
      "Museの注意点: 生成は実行側のMuseがそのまま自分で考えて行います。実行側は生成専用ではなくエージェント側で要約されて渡ることもあるため、専用の生成プロセスで作るClaudeよりキャラの再現精度が落ちることがあります。また、実行側のモデルは選べません。",
    globalSettingsSaveFailed: "設定の保存に失敗しました。もう一度お試しください。",
    avatarLink: "アバター管理との連携",
    avatarLinkDesc:
      "ONの時は、アバター管理からの一括取り込みとカテゴリの反映が使えます。OFFにするとそれらの導線が消え、連携先からの受け取りも止まります。書き出しJSONを貼る手動の取り込みはOFFでも使えます。",
    groupAutoDelete: "古いグループチャットを自動削除",
    groupAutoDeleteDesc:
      "ONにすると、最後の発言（発言が無いグループは作成）から保持期間を過ぎたグループチャットが自動で削除されます。お気に入りのグループ、スケジュールの対象になっているグループ、生成待ち・生成中のグループは削除されません。削除した時は全体ログに記録されます。",
    groupRetention: "保持期間",
    groupRetentionDesc: "自動削除がONの時に使われます。期間は自動削除をONにする前に選んでおけます。",
    groupRetentionDays: (days: number) => `${days}日`,
    themeColor: "テーマカラー",
    themeColorDesc: "システム全体の色を変更します。",
    themeColorDefault: "デフォルト",
    themeColorLight: "ライト1",
    themeColorLight2: "ライト2",
    themeColorDark: "ダーク1",
    themeColorDark2: "ダーク2",
    logsLink: "履歴（全体ログ）",
    deleteCharacterTitle: (name: string) => `${name}を削除しますか？`,
    deleteCharacterBody:
      "このキャラクターとの会話ログも一緒に削除されます。参加しているグループからは除外され、過去の発言は名前を残して保持されます。",
  },

  // ------------------------------------------------------------ スケジューリング
  schedule: {
    weekdayLabels: ["日", "月", "火", "水", "木", "金", "土"],
    freqDaily: "毎日",
    freqWeekly: (days: string) => `毎週 ${days}`,
    targetExisting: GROUP_TARGET_NAME,
    targetMissing: "（対象グループなし）",
    targetNew: "毎回新規チャット",
    drawFromCategories: (min: number, max: number) => `カテゴリから${min}〜${max}人を抽選`,
    drawFromAll: (min: number, max: number) => `全キャラから${min}〜${max}人を抽選`,
    guestsOn: "ゲストあり",
    mobsOn: "モブあり",
    narrationOn: "ナレーションあり",
    topicStartOn: "冒頭に議題を自動投稿",
    sectionAria: "スケジューリング",
    heading: "スケジューリング",
    create: SCHEDULE_CREATE,
    description:
      "決まった時刻になると、対象のグループチャットでキャラクター同士の会話を自動で生成します。",
    loadFailed: "スケジュールの読み込みに失敗しました。",
    empty: "まだスケジュールがありません。「スケジュールを作成」から追加できます。",
    enabledAria: (name: string) => `スケジュール「${name}」の有効・無効`,
    enabled: "有効",
    disabled: "無効",
    toggleFailed: "切り替えに失敗しました",
    deleteTitle: (name: string) => `スケジュール「${name}」を削除しますか？`,
    deleteBody: "このスケジュールでの自動生成は止まります。作成済みのグループや履歴は残ります。",
  },

  // ------------------------------------------------------------ スケジュール作成・編集シート
  scheduleEdit: {
    titleEdit: "スケジュールを編集",
    titleCreate: SCHEDULE_CREATE,
    nameLabel: "スケジュール名（必須）",
    namePlaceholder: "例: 朝の雑談",
    enableLabel: "このスケジュールを有効にする",
    frequencyHeading: "生成スケジュール",
    frequencyAria: "頻度",
    freqDaily: "毎日",
    freqWeekly: "毎週",
    weekdaysAria: "曜日（複数選択可）",
    weekdayAria: (label: string) => `曜日: ${label}`,
    timesHeading: "生成時刻（複数選択可・日本時間）",
    timeAria: (i: number) => `生成時刻${i + 1}`,
    timeDeleteAria: (i: number) => `生成時刻${i + 1}を削除`,
    addTime: "＋ 時刻を追加",
    targetHeading: "対象",
    targetTypeAria: "対象の種類",
    targetExistingLabel: "既存のグループチャット",
    targetExistingDesc:
      "選んだグループの設定を使って、その中で会話を生成します",
    targetNewLabel: "毎回新規チャット",
    targetNewDesc: "実行のたびに新しいグループを作り、カテゴリから抽選したキャラで会話を生成します",
    targetGroupLabel: "対象のグループチャット",
    targetGroupPlaceholder: "選んでください",
    targetGroupNote:
      "なりきり設定が有効なグループは対象にできません。フレーバーはグループ側の設定を使います。",
    targetGroupUnavailable: (name: string) => `${name}（現在は対象に選べません）`,
    unknownGroup: "（不明なグループ）",
    // 新規チャット型の設定は4つの開閉枠にまとめる（2026-12-08、利用者要望）。
    // 枠の見出しは短い名前にし、補足は枠の中の説明文で出す。
    drawCategoriesTitle: "抽選するカテゴリ",
    gaugesTitle: "友好度・トーン",
    drawCategoriesNote:
      "指定なし＝全キャラが対象です。カテゴリを選んだ場合は、そのカテゴリ（子カテゴリを含む）に属するキャラクターの中から抽選します。",
    noCategorySelected: "指定なし＝全キャラが対象です",
    membersLabel: "人数",
    minMembersAria: "人数の最小",
    maxMembersAria: "人数の最大",
    autoTopicStartLabel: "冒頭に議題を自動投稿",
    autoTopicStartNote:
      "オンにすると、発火したとき通常の冒頭生成の代わりに、会話の冒頭で自動ボタンが押されたときと同じ処理を行います。議題を生成して投稿します。",
    automationSettingsButton: "自動化の設定",
    guestMobNarrationTitle: "ゲスト・モブ・ナレーション",
    guestMobNarrationNote: "作成されるグループに引き継がれます。",
    flavorsTitle: "フレーバー",
    flavorsNote:
      "ここで指定したフレーバー一式が正で、作成されるグループへそのまま引き継がれます。",
    nameRequired: "スケジュール名を入力してください。",
    timeRequired: "生成時刻を1つ以上入れてください。",
    weekdayRequired: "曜日を1つ以上選んでください。",
    targetGroupRequired: "対象のグループチャットを選んでください。",
    membersRangeError: "人数の最小は最大以下にしてください。",
    create: "作成する",
  },

  // ------------------------------------------------------------ 小説
  novel: {
    sectionAria: "小説",
    heading: "小説",
    createButton: "新規作成",
    sortLabel: "並び替え",
    sortCreated: "作成順",
    sortViewed: "閲覧順",
    sortName: "名前順",
    sortDirLabel: "並び順の向き",
    sortAsc: "昇順",
    sortDesc: "降順",
    empty: "まだ作品がありません。「新規作成」から最初の作品を作れます。",
    listLoadFailed: "作品一覧の読み込みに失敗しました。",
    statusLabels: {
      planning: "構想中",
      researching: "リサーチ中",
      reviewing: "レビュー中",
      waiting: "執筆待ち",
      writing: "執筆中",
      paused: "一時停止",
      polishing: "推敲中",
      done: "完成",
    } as Record<string, string>,
    workLabels: {
      plan: "構想生成",
      plan_chapter: "構想生成（章別シーン割り）",
      plan_review: "構想の再生成",
      research: "リサーチ",
      material: "執筆用資料の生成",
      scene: "シーン生成",
      summary: "要約生成",
      polish_overall: "推敲（全体チェック）",
      polish_style: "推敲（文体チェック）",
      polish_fix: "推敲（修正）",
      blurb: "紹介文の生成",
      cover: "表紙画像の生成",
    } as Record<string, string>,
    workStatus: (label: string) => `生成中: ${label}`,
    workAuthWait: (label: string) => `ログイン待ち: ${label}（再ログイン後に自動で再開します）`,
    workRateWait: (label: string, when: string) =>
      when ? `制限待ち: ${label}（${when}に自動で再開します）` : `制限待ち: ${label}（使用量上限のリセット後に自動で再開します）`,
    workPending: (label: string) => `生成待ち: ${label}`,
    rateWaitList: (when: string) => `制限待ち（${when} 再開予定）`,
    progress: (done: number, total: number) => `${done} / ${total} シーン`,
    // 完成した作品では全シーンが揃っているため、進捗ではなくシーン数
    // だけを示す（一覧・作品ページの本文欄で使う）。
    progressDone: (total: number) => `${total} シーン`,
    nextRun: (label: string) => `次回生成: ${label}`,
    needsAttention: "要対応",
    retryWait: "再試行待ち",
    // 構想が出来上がり、利用者の確認・操作を待っている作品にだけ付ける
    // 目立つバッジ（チャット一覧の未読バッジ相当）。生成中（未完了の仕事が
    // ある間）や要対応の作品には付けない。判定はサーバ側の
    // awaiting_confirmation（status=reviewing かつ未完了の仕事なし かつ
    // 要対応でない）が正。
    awaitingConfirmation: "確認待ち",
    openNovelAria: (title: string, awaiting: boolean) =>
      awaiting ? `${title}を開く（確認待ち）` : `${title}を開く`,
    favoriteAria: (title: string, fav: boolean) => `「${title}」を${fav ? "お気に入りから外す" : "お気に入りにする"}`,
    untitled: "（タイトル未定）",
    // 作成画面
    createTitle: "小説を新規作成",
    createHeading: "新規作成",
    mainCharacters: "メインの登場人物",
    mainCharactersDesc: "登録キャラクターから選びます（最大16人）。他に物語に必要な人物は、構想の時にAIが追加します。",
    mainCharactersEmpty: "キャラクターがまだ登録されていません。",
    selectedCount: (n: number) => `${n}人選択中（最大16人）`,
    searchCharacters: "キャラ名で検索",
    length: "長さ",
    lengthTiers: {
      scene: "シーン級",
      short: "短編",
      medium: "中編",
      long: "長編",
    } as Record<string, string>,
    // 作成フォームの長さ選択肢に添える目標文字数の目安。区分ごとの既定の
    // 目標（サーバ側の区分ラベルと同値）。長編は下限と構想方式を併記する。
    // 概要など区分名だけを出す場所では使わない。
    lengthTierTargets: {
      scene: "〜2,000字",
      short: "〜10,000字",
      medium: "〜30,000字",
      long: "30,000字～ シーン別構想",
    } as Record<string, string>,
    // 完成した作品では、区分名の後ろに本文の実文字数（生成済みシーンの
    // 本文合計）を付けて表示する（例: 中編（12,345文字））。
    lengthTierWithChars: (label: string, chars: number) => `${label}（${chars.toLocaleString("ja-JP")}文字）`,
    targetChars: "目標文字数（任意・上限なし）",
    targetCharsPlaceholder: "例: 15000",
    theme: "テーマ",
    themeUnspecified: "未指定（AIに任せる）",
    seed: "物語の種（任意）",
    seedPlaceholder: "舞台、描きたい出来事など。未入力の場合はメインキャラとテーマからAIが提案します",
    style: "文体",
    stylePresets: {
      objective: { label: "客観的", desc: "感情表現を抑え、事実と状況を正確に伝える文章。出来事の経緯や設定の説明が明快で、誰の目線にも寄りすぎない" },
      emotional: { label: "感情的", desc: "情景描写と感情の機微を豊かに描く文章。比喩や感覚的な表現が多く、余韻のある読み味になる" },
      subjective: { label: "主観的", desc: "視点キャラの内面と感覚に密着した文章。そのキャラがどう感じ、どう受け取ったかを中心に進む" },
      minimal: { label: "ミニマル", desc: "短い文で描写を削ぎ落とした文章。説明を最小限にし、行間と余白で見せる" },
    } as Record<string, { label: string; desc: string }>,
    viewpoint: "視点",
    viewpointCharacter: "視点キャラ",
    viewpointUnspecified: "特定しない",
    viewpointDefaultNote: "未指定の場合は三人称で、視点キャラはメインキャラの先頭になります",
    personFirst: "一人称",
    personThird: "三人称",
    interval: "生成間隔",
    intervalImmediate: "都度生成（前のシーンが終わったらすぐ次へ）",
    intervalMinutes: "時間単位",
    intervalWeekly: "曜日・時刻指定",
    intervalMinutesOptions: { "5": "5分", "30": "30分", "60": "1時間", "360": "6時間", "720": "12時間", "1440": "24時間" } as Record<string, string>,
    weekdays: ["日", "月", "火", "水", "木", "金", "土"],
    intervalNotNeeded: "シーン級は一括生成のため、生成間隔は指定しません",
    skipReview: "構想レビューをスキップ",
    skipReviewDesc: "構想が揃った時点で、確認を待たず自動で確定して執筆へ進みます。",
    aiSetting: "生成に使うAI",
    aiFollowGlobal: "全体設定に従う",
    aiClaude: "Claude",
    aiMuse: "Muse",
    createSubmit: "構想を作る",
    creating: "作成中…",
    errNoCharacter: "メインの登場人物を1人以上選んでください",
    errTooManyCharacters: "メインの登場人物は最大16人です",
    errIntervalRequired: "構想レビューをスキップする場合は、生成間隔を指定してください",
    errWeekly: "曜日を1つ以上と時刻を指定してください",
    createFailed: "作成に失敗しました",
    // 作品画面
    backToList: "一覧へ戻る",
    detailLoadFailed: "作品の読み込みに失敗しました。",
    // 作品ページの段階表示（上部を先に表示し、残りは読み込み次第表示）。
    detailSectionsLoading: "続きを読み込み中…",
    detailSectionsLoadFailed: "続きの読み込みに失敗しました。",
    titleEditAria: "タイトルを書き直す",
    titleSave: "保存",
    titleCancel: "やめる",
    metaLine: (tier: string, theme: string, style: string) => `${tier}／テーマ: ${theme}／文体: ${style}`,
    themeUnspecifiedShort: "未指定",
    failBanner: (stage: string, reason: string) => `生成が止まっています（${stage}）。${reason}`,
    retryButton: "再試行する",
    missingCharactersTitle: "確定前に削除されたキャラクターが含まれています",
    missingCharactersBody: "この作品は停止しています。作品の設定から該当キャラを外す／差し替えてください。AI追加キャラの場合は、構想レビューで削除や差し替えを指摘しても復帰できます。",
    confirmPlanButton: "構想を確定する",
    confirming: "確定中…",
    generateNowButton: "続きを今すぐ生成",
    pauseButton: "一時停止",
    resumeButton: "生成を再開",
    planHeading: "構想",
    // 構想の中の開閉項目の見出し。最初の項目はタイトル案から登場キャラ
    // 一覧までの範囲をまとめたもので、見出しは「概要」とだけ出す
    // （2026-12-08 利用者要望。章立て・シーン割りは既存の
    // chaptersHeading / scenesHeading を使う）。
    planOverviewHeading: "概要",
    planVersion: (v: number, when: string) => `第${v}版（${when}）`,
    planTitleDraft: "タイトル案",
    synopsis: "あらすじ",
    ending: "結末",
    viewpointLabel: "視点",
    planCharacters: "登場キャラ一覧",
    charMain: "メイン",
    charAdded: "AI追加",
    charReason: (r: string) => `追加理由: ${r}`,
    charDeleted: "（削除済み）",
    chaptersHeading: "章立て",
    // 章タイトル自体に「第N章」の表記が含まれている場合は二重になるため、
    // 表示時にタイトル先頭の章数表記を取り除く（「第1章「第1章 名前」」→
    // 「第1章「名前」」）。漢数字の「第一章」のようなタイトル自体は対象外。
    // 取り除いた結果が空になる場合は元のタイトルをそのまま使う。
    chapterDesign: (no: number, title: string) => {
      const stripped = title.replace(/^第[0-9０-９]+章[\s　]*[：:]?[\s　]*/, "").trim();
      return `第${no}章「${stripped || title}」`;
    },
    // なぜこの話にしたか（2026-12-10）: 構想をまとめた AI の思考を
    // 利用者が読むための別枠。表示専用で、生成には使われない。
    planReasoningHeading: "なぜこの話にしたか",
    // 開示の設計（2026-12-10）: 物語の仕組みごとの開示時期の設計。
    planDisclosuresHeading: "開示の設計",
    disclosureKnownFrom: (s: string) => `語り手が知る時期: ${s}`,
    disclosureFalseBelief: (s: string) => `それまでの誤った理解: ${s}`,
    scenesHeading: "シーン割り",
    sceneDesign: (no: number) => `シーン${no}`,
    scenePurpose: (p: string) => `目的: ${p}`,
    scenePlaceTime: (p: string) => `場所と時間: ${p}`,
    sceneTurning: (p: string) => `転換点: ${p}`,
    sceneTargetChars: (n: number) => `目安 ${n}字`,
    sceneBelief: (s: string) => `語り手が信じていること: ${s}`,
    sceneErrand: (s: string) => `まだ済んでいない用事: ${s}`,
    sceneSurroundings: (s: string) => `今、目の前にあるもの: ${s}`,
    // シーン生成の対象範囲（まとまり単位、2026-12-11）。
    sceneRange: (nos: number[]) =>
      nos.length === 0 ? "" : nos.length === 1 ? `（シーン${nos[0]}）` : `（シーン${nos[0]}〜${nos[nos.length - 1]}）`,
    missingInfo: "不足情報",
    planVersionsLabel: "構想の版",
    currentVersionBadge: "現在の版",
    diffHeading: "前版との差分",
    diffEmpty: "前版との差分はありません。",
    reviewHeading: "構想レビュー",
    reviewDesc: "指摘を送ると、AIが構想全体を練り直します。修正の意図と変更差分は履歴に残ります。",
    reviewPlaceholder: "例: 結末を変える、シーンを増やす、特定キャラの出番を増やす",
    reviewSubmit: "指摘を送る",
    reviewLocked: "生成中は指摘できません",
    reviewHistoryHeading: "レビュー履歴",
    reviewKindReview: "レビュー",
    reviewKindRevert: "版の復帰",
    reviewToVersion: (v: number) => `第${v}版へ`,
    reviewFailed: "再生成に失敗しました",
    reviewIntent: "修正の意図",
    revertButton: "この版に戻す",
    revertConfirmTitle: "構想を前の版に戻しますか",
    revertConfirmBody: "戻した版が現在の構想になります。復帰の操作は履歴に残り、後の版も履歴からは消えません。戻した版の不足情報について再リサーチを行います。",
    memoReviewHeading: "作品メモへの指摘（再リサーチ）",
    memoReviewDesc: "不足や誤りがあれば、調べ直してほしい事を書いてください。AIがWeb検索で調べ直し、作品メモを更新します。執筆中の場合は、次のシーンの生成は再リサーチの完了まで待たせます。",
    memoReviewPlaceholder: "例: 舞台になる駅の構造を調べてほしい",
    memoReviewSubmit: "再リサーチを依頼する",
    memoHeading: "作品メモ",
    memoVersion: (v: number) => `第${v}版`,
    memoTotalChars: (n: number) => `合計 約${n}文字（上限の目安 約2,000文字）`,
    memoEmpty: "作品メモはまだありません。",
    memoOriginLabels: { plan: "構想の提案", research: "リサーチ", user: "直接編集" } as Record<string, string>,
    memoEditButton: "作品メモを編集する",
    memoEditTitle: "作品メモの編集",
    memoEditDesc: "編集内容は新しい版として記録されます。執筆用資料は次の生成前に作り直されます。出典は本文とは別の「出典」欄に書いてください。出典欄は確認用で、執筆用資料や生成には使われません。",
    memoItemHeading: "見出し",
    memoItemBody: "本文",
    memoItemSource: "出典",
    memoItemSourcePlaceholder: "出典（サイト名・記事名など）",
    memoSourceLabel: "出典",
    memoItemAdd: "項目を追加",
    memoItemDelete: "削除",
    memoHistoryHeading: "作品メモの履歴",
    memoChangeKinds: { plan: "構想の提案", research: "リサーチ", review: "レビュー経由", user: "直接編集", revert: "版の復帰", confirm: "構想確定" } as Record<string, string>,
    memoViewLabel: "表示するメモ",
    memoViewAfter: "確定後",
    memoViewBefore: "確定前",
    frozenMemoDesc: "構想を確定した時点の作品メモです。読み取り専用で、生成には使われません。",
    frozenMemoEmpty: "確定時のメモはありません。",
    materialHeading: "執筆用資料",
    styleSample: "文体見本（任意）",
    styleSampleDesc: "真似てほしい文章を貼ると、シーン生成の時の手本として渡します。参考にするのは文の長さと文体だけで内容や固有名詞は真似ません。本文の文体が見本によって変化します。文字の目安は1,200字以内です。",
    styleSamplePlaceholder: "手本にしたい文章（原作の試し読みなど）",
    styleSampleHeading: "文体見本",
    styleSampleEmpty: "文体見本は未設定です。「作品の設定」から設定できます。",
    blurbHeading: "紹介文",
    blurbGenerateButton: "紹介文を生成する",
    blurbEmpty: "紹介文はまだ生成されていません。",
    // 表紙画像（Kindle風の一覧グリッドと作品ページの表紙設定）
    coverAlt: (title: string) => `${title}の表紙`,
    // 作品ページの表紙をタップして原寸を大きく表示する拡大表示用。
    coverExpandAria: (title: string) => `${title}の表紙を大きく表示`,
    coverExpandLoadFailed: "表紙画像を読み込めませんでした。",
    coverSetButton: "表紙を設定",
    coverSheetTitle: "表紙の設定",
    coverUploadButton: "画像を選んで設定",
    coverUploading: "設定中…",
    coverUploadNote: "選んだ画像は、切り取る範囲を指定してから縦長（2:3）で設定します。",
    coverCropConfirm: "この範囲で設定",
    coverRemoveButton: "表紙を外す",
    coverGenerateHeading: "表紙の生成をリクエスト",
    coverGenerateDesc: "作品の概要とリクエストを一緒に送り、表紙が生成されます。",
    coverRequestLabel: "どういう画像にしたいか（任意）",
    coverRequestPlaceholder: "例: 雨の駅で傘を差す少女、青を基調に静かな雰囲気で",
    coverGenerateButton: "生成をリクエスト",
    coverGenerating: "表紙の生成を依頼済みです。生成が終わると自動で差し替わります。",
    coverLoadFailed: "画像を読み込めませんでした。別の画像でお試しください。",
    coverExportFailed: "表紙画像を取得できなかったため、JSON出力を中止しました。もう一度お試しください。",
    coverSaveButton: "表紙画像を保存",
    coverSaving: "保存中…",
    coverSaveFailed: "表紙画像を保存できませんでした。もう一度お試しください。",
    bodyHeading: "本文",
    bodyEmpty: "本文はまだ生成されていません。",
    readBodyButton: "本文を読む",
    // 作品ページの本文欄に出す、最後に本文ページで開いた章の表示。
    lastReadChapter: (title: string) => `最後に読んだ章："${title}"`,
    // 目次ページの戻るボタンの aria-label（作品ページから入った時）。
    // 「作品ページに移動」ボタンは廃止し、戻るボタンで戻る形にした
    // （2026-12-08 利用者要望）ため、文言も「戻る」に合わせる。
    readerBackToNovel: "作品ページに戻る",
    // 目次ページ・本文ページ（章単位の閲覧）
    tocHeading: "目次",
    tocBackToToc: "目次へ戻る",
    tocWholeTitle: "全体",
    tocNotGenerated: "未生成",
    tocChapterProgress: (done: number, total: number) => `${done} / ${total} シーン生成済み`,
    tocOpenChapterAria: (label: string) => `${label}を読む`,
    // 目次ページ上部の「続きから読む」ボタン（一度でも章を読んだ時だけ表示）
    tocContinueReading: "続きから読む",
    tocContinueReadingAria: (label: string) => `続きから読む（${label}）`,
    // 一覧ページ下部の「最後に読んだ小説」セル
    lastReadNovelOpenAria: (title: string, chapter: string) => `「${title}」の続きを読む（${chapter}）`,
    lastReadNovelDismissAria: "最後に読んだ小説の表示を閉じる",
    // 章タイトルの横に出す進捗％（割り出せない時は出さない）
    lastReadNovelProgress: (percent: number) => `· ${percent}%`,
    lastReadNovelChapterWithProgress: (chapter: string, percent: number) =>
      `${chapter} · ${percent}%`,
    tocSummaryToggleAria: (expanded: boolean) => (expanded ? "要約を閉じる" : "要約を全文表示する"),
    prevChapterButton: "前の章に戻る",
    nextChapterButton: "次の章に進む",
    generateNextSceneButton: "続きを生成する",
    generatingScene: "生成中…",
    // 本文ページの設定（表示オプション）
    readerSettingsButton: "設定",
    readerSettingsTitle: "設定",
    readerDisplayOption: "表示オプション",
    readerDisplayNormal: "通常",
    readerDisplayDetail: "詳細",
    readerDisplayJson: "JSON",
    readerSceneHeading: (no: number) => `シーン${no}`,
    // 縦書きの章の始まりに出す見出し（横書きでは出さない）
    readerChapterHeading: (no: number) => `第${no}章`,
    readerDisplaySaveFailed: "表示オプションを保存できませんでした。",
    // 本文ページ上部の小さいボタンと、文字の向き（縦書きページ送り）
    readerTocButton: "目次",
    readerOrientationOption: "文字の向き",
    readerOrientationHorizontal: "横書き",
    readerOrientationVertical: "縦書き",
    readerOrientationSaveFailed: "文字の向きを保存できませんでした。",
    readerNextPageAria: "次のページへ",
    readerPrevPageAria: "前のページへ",
    readerPageIndicator: (page: number, total: number) => `${page} / ${total}`,
    // スライダーを押している間だけ上に出る吹き出しのページ表示
    readerPageBubble: (page: number, total: number) => `${page} / ${total} ページ`,
    readerPageSliderAria: "ページ移動",
    readerFontOption: "フォント",
    readerTypographyFor: (orientationLabel: string) => `（${orientationLabel}用）`,
    readerFontStandard: "標準",
    readerFontGothic: "ゴシック",
    readerFontMincho: "明朝体",
    readerFontMaru: "丸ゴシック",
    readerFontSaveFailed: "フォントを保存できませんでした。",
    readerFontSizeOption: "文字サイズ",
    readerFontSizeValue: (size: number) => `${size}px`,
    readerFontSizeSaveFailed: "文字サイズを保存できませんでした。",
    readerLineHeightOption: "行間",
    readerLineHeightValue: (value: number) => value.toFixed(1),
    readerLineHeightSaveFailed: "行間を保存できませんでした。",
    readerChromeToggleAria: (visible: boolean) => (visible ? "メニューを隠す" : "メニューを表示する"),
    // 生成設定（生成間隔とAIだけを後から変更するシート）
    genSettingsButton: "生成設定",
    genSettingsTitle: "生成設定",
    genSettingsDesc: "生成間隔と生成に使うAIを変更できます。変更は次の生成から反映されます。",
    completedSettingsNote: "完成した作品では、生成間隔・文体・生成に使うAIは変更できません。文体見本は変更できます。",
    sectionToggleAria: (title: string, open: boolean) => `「${title}」を${open ? "閉じる" : "開く"}`,
    polishHeading: "推敲",
    polishStageLabels: { overall: "全体チェック", style: "文体チェック", fix: "修正" } as Record<string, string>,
    polishStageNow: (s: string) => `現在の段: ${s}`,
    polishEmpty: "推敲はまだ始まっていません。",
    polishIntent: "意図",
    polishDetail: "内容",
    polishBeforeBody: "修正前の本文",
    polishScene: (no: number) => `シーン${no}`,
    polishChapter: (no: number) => `第${no}章`,
    // 再推敲（完成後に指示を添えて推敲をやり直す。章の指定もできる）
    rePolishHeading: "再推敲",
    rePolishDesc: "直してほしい点を書いて送信すると、その指示を踏まえて全体チェックから推敲をやり直します。章を選ぶと、その章だけが推敲の対象になります（指示と併用できます）。指示・対象の章・再推敲の結果は推敲履歴に残ります。",
    rePolishPlaceholder: "例: 終盤の会話が説明的になっているので、もっと自然なやり取りにしてほしい",
    rePolishSubmit: "この指示で再推敲する",
    rePolishSubmitChapterOnly: "この章だけ再推敲する",
    rePolishChapterLabel: "対象の章",
    rePolishChapterAll: "作品全体",
    rePolishChapterOption: (no: number, title: string) => `第${no}章「${title}」`,
    // 未完了の生成仕事がある間は再推敲を開始できない。その理由を
    // 再推敲フォームの中に表示する（ボタンも無効化する）。
    rePolishBlocked: (label: string) => `${label}中です。終わってから再推敲できます。`,
    rePolishBlockedAuthWait: (label: string) => `${label}がログイン待ちです。再ログインして、その作業が終わってから再推敲できます。`,
    rePolishBlockedRateWait: (label: string, when: string) =>
      when
        ? `${label}が制限待ちです。${when}に再開して、その作業が終わってから再推敲できます。`
        : `${label}が制限待ちです。再開して、その作業が終わってから再推敲できます。`,
    // 完成作品へのレビュー（作品レビュー）
    workReviewHeading: "作品レビュー",
    workReviewDesc: "完成した作品へのレビューを残せます。これにより作品内容が書き換わる事はありません。",
    workReviewVerdictPrompt: "この作品はどうでしたか？",
    workReviewGoodButton: "グッド",
    workReviewBadButton: "バッド",
    workReviewGoodButtonAria: "良かった（グッド）として送る",
    workReviewBadButtonAria: "悪い点がある（バッド）として送る",
    workReviewCharacterLabel: "対象の登場キャラ（任意）",
    workReviewCharacterNone: "選ばない（作品へのレビューとして残す）",
    workReviewCharacterNote: "選ぶと、そのキャラの設定に対する指摘として見直しが行われます。選ばない場合は記録だけが残ります。",
    workReviewNovelOnlyNote: "この小説限りのキャラは選べません。",
    workReviewSceneLabel: "対象のシーン（任意）",
    workReviewSceneNone: "選ばない",
    workReviewSceneNote: "どのシーンへの指摘か選べます。キャラを選んだ場合、選んだシーンの情報も設定見直しの材料に含めます。",
    workReviewSceneOption: (no: number, purpose: string) => purpose ? `シーン${no}（${purpose}）` : `シーン${no}`,
    workReviewSceneHistory: (no: number) => `シーン${no}`,
    workReviewSceneWhole: "作品全体",
    workReviewFeedbackGoodLabel: "良かった点",
    workReviewFeedbackBadCharLabel: "設定に対する指摘",
    workReviewFeedbackBadWorkLabel: "作品へのレビュー内容",
    workReviewFeedbackPlaceholder: "例: 終盤の盛り上がりが良かった",
    workReviewFeedbackCharPlaceholder: "例: 一人称は「私」のはずが「ボク」になっている",
    workReviewFeedbackRequired: "レビュー内容を入力してください。",
    workReviewSubmit: "レビューを送る",
    workReviewSubmitting: "送信中…",
    workReviewRegistered: "レビューを記録しました。",
    workReviewRegisteredChar: "レビューを記録しキャラ設定の見直しを開始しました。結果は履歴で確認できます。",
    workReviewHistoryHeading: "作品レビューの履歴",
    workReviewEmpty: "まだ作品レビューはありません。",
    workReviewRecordOnlyNote: "記録のみ（改善は行いません）",
    workReviewLinkedNote: (status: string) => `キャラ設定の見直し: ${status}`,
    workReviewTargetHeading: "対象作品",
    settingsHeading: "作品の設定",
    settingsEditButton: "設定を変更する",
    settingsTitle: "作品の設定",
    settingsStructuralNote: "長さ・テーマ・物語の種・メインキャラの変更は、構想のレビュー中だけできます。変更すると構想を作り直します。",
    settingsRebuildPlanNote: "保存すると構想が作り直されます。",
    snapshotLabel: (engine: string, names: string) => `生成条件スナップショット: ${engine}／キャラ: ${names}`,
    returnToPlanButton: "構想に戻す",
    returnToPlanTitle: "構想に戻しますか",
    returnToPlanBody: "生成済みの本文・章要約・推敲履歴は破棄記録へ保存してから削除します。作品メモは保持します。再確定の時に生成条件スナップショットを取り直します。実行中の生成がある間は戻せません。",
    duplicateForRewriteButton: "執筆前に戻して複製",
    duplicateForRewriteTitle: "執筆前に戻して複製しますか",
    duplicateForRewriteBody: "この作品のコピーを作り一覧に加えます。コピー側は構想のレビュー中の状態に戻り、作品設定・構想・作品メモは引き継ぎます。元の作品はそのまま残ります。",
    exportHeading: "ファイル出力",
    exportTxt: "txtで出力",
    exportMd: "mdで出力",
    exportJson: "JSONで出力",
    exportJsonIncludeCover: "JSONに表紙画像を埋め込む",
    exportJsonDesc: "作品設定・構想・作品メモ・紹介文・本文全文を含むJSONです。小説一覧から取り込めます。",
    // 小説JSONの取り込み（一覧から）
    importButton: "JSONを取り込む",
    importTitle: "小説JSONを取り込む",
    importDesc: "完成した作品を「JSONで出力」したファイルを取り込むと完成済みの作品として再現されます。JSONに表紙画像が含まれていれば再現されます。登場キャラは登録キャラとIDまたは名前で対応付けます。",
    importFileButton: ".jsonファイルを選ぶ",
    importJsonLabel: "書き出しJSON",
    importJsonPlaceholder: '{"format": "chara-chat-novel/1.0", ...}',
    importSubmit: "取り込む",
    importImporting: "取り込み中…",
    importRequired: "JSONを貼るか、ファイルを選んでください。",
    importFileReadFailed: "ファイルの読み取りに失敗しました",
    importFailed: "取り込みに失敗しました",
    deleteButton: "この作品を削除する",
    deleteTitle: "作品を完全に削除しますか",
    deleteBody: "すべての情報を削除します。元に戻せません。",
    saveSettings: "保存する",
    actionFailed: "操作に失敗しました",
  },

  // ------------------------------------------------------------ 全体ログ
  logs: {
    kindLabels: {
      user_send: "送信",
      generation: "生成",
      regeneration: "再生成",
      review: "レビュー",
      settings: "設定変更",
      auto: "自動生成",
      import: "取り込み",
      novel: "小説",
    } as Record<string, string>,
    bodyLoadFailed: "本文の読み込みに失敗しました。",
    bodyEmpty: "（本文なし）",
    requestHeading: "リクエスト（AIへ送った内容）",
    responseHeading: "レスポンス（AIから貰った返信）",
    requestHeadingJsonFix: "リクエスト（JSON形式の修正指示）",
    responseHeadingJsonFix: "レスポンス（JSON形式の修正指示の返信）",
    filterGroupAria: "ログの種別で絞り込む",
    filterAll: "すべて",
    filterAria: (label: string) => `「${label}」のログだけ表示`,
    title: "履歴（全体ログ）",
    description:
      "あなたの送信、生成・再生成・小説の各工程に使ったプロンプトと生レスポンス、レビュー、キャラクター設定の変更、自動生成、取り込みの記録です。新しい順に最大500件まで残ります（古い物から消えます）。上のボタンで種別ごとに絞り込めます。",
    empty:
      "まだログがありません。チャットで送信したり、設定を変更したりすると、ここに記録されます。",
    emptyForKind: (label: string) => `「${label}」のログはまだありません。`,
    toggleAria: (title: string, open: boolean) => `ログ「${title}」の本文を${open ? "閉じる" : "開く"}`,
    exportButton: "全てのログをファイルでダウンロード",
    exportFailed: "ログファイルの作成に失敗しました",
    exportHeading: (count: number, when: string) => `全体ログ（全${count}件、${when} 時点）`,
    exportFallbackNote:
      "この端末ではファイルとして保存できませんでした。下の本文をコピーして保存してください。",
    exportTextAria: "ダウンロードできなかったログ本文",
    exportCopyButton: "本文をコピーする",
    exportCopied: "コピーしました。",
    exportCopyFailed: "コピーできませんでした。本文を長押し（または選択）してコピーしてください。",
    exportClose: "閉じる",
    queueButton: "生成待ちキューを見る",
  },

  // ------------------------------------------------------------ 生成待ちキュー
  queue: {
    title: "生成待ちキュー",
    description:
      "いま生成を待っている・生成の途中のものの一覧です。古い順に並びます。終わったものは自動で消えます。「ログイン待ち」はClaudeのログイン切れで止まっているもので、再ログイン後に自動で再開します。「制限待ち」はClaudeの使用量上限で止まっているもので、表示の時刻に自動で再開します。各項目はキャンセルできます。",
    empty: "いま生成待ちのものはありません。",
    kindLabels: {
      reply: "返信生成",
      review: "レビュー",
      regen: "再生成",
      topic: "議題作成",
      novel: "小説生成",
    } as Record<string, string>,
    statusLabels: {
      pending: "待機中",
      processing: "処理中",
      auth_wait: "ログイン待ち",
      rate_wait: "制限待ち",
    } as Record<string, string>,
    originLabels: {
      manual: "手動",
      auto: "自動",
      schedule: "スケジュール",
    } as Record<string, string>,
    originLabel: (origin: string) => `由来: ${origin}`,
    queuedAtLabel: (when: string) => `投入: ${when}`,
    resumeAtLabel: (when: string) => `再開予定: ${when}`,
    scheduleDetail: (name: string) => `スケジュール「${name}」`,
    regenDetail: (seq: number) => `候補 ${seq}`,
    settingsReviewNote: "設定全体のレビュー",
    cancelButton: "キャンセル",
    cancelAllButton: "全てキャンセル",
    cancelConfirmTitle: "全てキャンセルしますか",
    cancelConfirmBody: (count: number) =>
      `生成待ちの${count}件を全てキャンセルします。返信生成をキャンセルすると、対象の発言は下書きに戻ります。この操作は取り消せません。`,
    cancelConfirmDo: "全てキャンセルする",
    cancelConfirmBack: "戻る",
  },

  // ------------------------------------------------------------ キャラ取り込みシート
  importSheet: {
    title: "キャラクターを追加",
    description:
      "書き出しJSONを貼るか、端末の .json ファイルを選ぶとキャラクターを追加できます。複数人分が入ったファイルもそのまま取り込めます。",
    jsonLabel: "書き出しJSON",
    addedNotice: (name: string) => `「${name}」を追加しました。`,
    updatedNotice: (name: string) =>
      `「${name}」の設定を更新しました（会話履歴は保持されています）。`,
    importFailed: "取り込みに失敗しました",
    jsonRequired: "JSONを貼ってください。",
    importButton: "取り込む",
    fileButton: "ファイルから選ぶ（.json）",
    fileImporting: "ファイルを取り込んでいます…",
    fileReadFailed: "ファイルを読み取れませんでした。",
    fileNoCharacters: "ファイルに取り込めるキャラクターが含まれていません。",
    multiDone: (added: number, updated: number) =>
      `ファイルから取り込みました（追加 ${added}件・更新 ${updated}件）。`,
    multiPartial: (added: number, updated: number, failedNames: string[]) =>
      `追加 ${added}件・更新 ${updated}件を取り込みましたが、${failedNames.length}件は取り込めませんでした（${failedNames.join("、")}）。`,
    avatarLinkOffNote:
      "アバター管理との連携はOFFです（全体設定で変更できます）。書き出しJSONでの取り込みはそのまま使えます。",
    createNewButton: "一から作成する",
  },

  // ------------------------------------------------------------ キャラ新規作成シート
  createCharacter: {
    title: "キャラクターを作成",
    sheetAria: "キャラクターを一から作成する",
    intro:
      "名前だけ必須で、他の項目は空でも作成できます。作成したキャラクターは、取り込んだキャラクターと同じようにチャット・カテゴリ・レビューの対象になり、キャラ情報の出力でJSONも書き出せます。",
    submit: "作成する",
    submitting: "作成中…",
  },

  // ------------------------------------------------------------ キャラ情報の出力シート
  characterExport: {
    title: "キャラ情報を出力",
    description:
      "選んだキャラクターの設定JSONを書き出します。「画像も書き出す」がオンの場合は画像も入れたzipファイルとして出力します。",
    selectAll: "全て選択",
    clearAll: "選択を解除",
    includeImages: "画像も書き出す",
    includeImagesDesc:
      "オンにすると、各キャラクターのフォルダにJSONとキャラ画像ファイルが入ります。",
    noImageNote: "（画像なし）",
    selectRequired: "キャラクターを1人以上選んでください。",
    failed: "出力に失敗しました",
    saveFailed: "ファイルを保存できませんでした。",
    exportFallbackNote:
      "この端末ではファイルとして保存できませんでした。下のJSONをコピーして保存してください。",
    exportTextAria: "保存できなかったキャラ情報のJSON",
    exportCopyButton: "JSONをコピーする",
    exportCopied: "コピーしました。",
    exportCopyFailed: "コピーできませんでした。本文を長押し（または選択）してコピーしてください。",
    preparing: "出力中…",
    exportButton: (n: number) => (n > 0 ? `${n}人を出力する` : "出力する"),
    selectAria: (name: string) => `${name}を出力対象にする`,
  },

  // ------------------------------------------------------------ グループ作成シート
  createGroup: {
    title: "グループを作る",
    nameLabel: "グループ名（任意）",
    namePlaceholder: "空欄なら参加キャラ名から自動で付けます",
    autoTitleLabel: "グループ名はおまかせ",
    membersHeading: "参加キャラクター（1〜8人）",
    joinAria: (name: string) => `${name}を参加させる`,
    maxMembersError: "グループは最大8人までです。",
    selectRequired: "キャラクターを1人以上選んでください。",
    createFailed: "作成に失敗しました",
    create: "作成する",
    // 作成2ページ目の開閉枠の見出し（2026-12-08、利用者要望）: 全体の
    // ゲージとメンバー別のゲージを2つの枠に分ける。
    overallSettingsHeading: "グループ全体の設定",
    memberSettingsHeading: "メンバー別の設定",
  },

  // ------------------------------------------------------------ ゲスト・モブ許可の共通ラベル
  guestMob: {
    allowGuestsAria: "ゲストを許可する",
    allowMobsAria: "モブを許可する",
    allowNarrationAria: "ナレーションを許可する",
  },

  // ------------------------------------------------------------ 「自動」（議題の自動投下・自動投稿）
  autoTopic: {
    sourceLabels: {
      news: "時事ネタ",
      interest: "キャラの興味",
      profile: "プロフィール",
      muse: "Museの出来事",
      context: "会話の流れ",
      season: "季節・今日は何の日",
      hypothetical: "もしも・二択",
      contrast: "キャラ対比",
    } as Record<string, string>,
    hint: "トークの前ならランダムな議題、トーク中なら会話にちなんだ議題を出します。たまに無関係な話も出ます。",
    cardHeading: (label: string | undefined) => (label ? `自動（${label}）` : "自動"),
    sheetAria: AUTO_TOPIC_SETTINGS,
    sheetTitle: AUTO_TOPIC_SETTINGS,
    sheetIntro: (hint: string) =>
      `「自動」は、話題を自動で出してくれる機能です。${hint}出所は、時事ネタ（人気記事から）・キャラのプロフィールや興味・季節や今日は何の日・もしも、二択・キャラ同士の対比などです。`,
    sheetAutoPostDesc:
      "自動投稿をオンにすると、あなたの入力待ちのまま30分動きがなかった時に議題が自動で投稿されてキャラクターが反応します。あなたの発言がないままの自動投稿は連続3回までで止まります。生成中・返信待ちの間は投稿されません。",
    autoPostToggleAria: "自動の自動投稿をオンにする",
    autoPostLabel: "自動投稿",
    autoPostDesc: "入力待ちが30分続いたら、議題を自動で投稿します（既定はオフ）。",
    // 関係ない話題の頻度（2026-11-29）: スライダーの見出しと4段階のラベル。
    // 説明文は付けない（利用者の指定）。
    unrelatedLabel: "関係ない話題",
    unrelatedAria: "関係ない話題の頻度",
    unrelatedLevels: ["無し", "時々", "多い", "常に"],
    requestLabel: "リクエスト",
    requestAria: "リクエスト",
    requestPlaceholder: "例: 旅行の話をしてほしい",
    requestDesc: "自動で生成する文章について、どういう物を生成してほしいかを書けます。",
    automationSettingsButton: "自動化の設定",
    automationSettingsTitle: "自動化の設定",
    automationSettingsAria: "自動化の設定",
    postFailed: "議題の投下に失敗しました",
    pendingBanner: "議題を準備中です…少し待つと議題が投稿されます。",
    buttonAria: "自動で議題を投下する",
    buttonLabel: "自動",
    chatTargetName: (name: string) => `${name}とのチャット`,
    groupTargetName: GROUP_TARGET_NAME,
  },

  // ------------------------------------------------------------ 1対1チャット
  chat: {
    settings: "設定",
    settingsAria: "チャット設定",
    export: "全文出力",
    historyToggleAria: "過去の履歴を使うかどうかを切り替える",
    historyOn: "履歴 ON",
    historyOff: "履歴 OFF",
    historyOffNote: "履歴がオフのため、生成では過去の会話を参照しません。",
    emptyLine1: "まだ会話がありません。下の入力欄から話しかけてみてください。",
    emptyLine2: "送信すると、自動で返信が届きます。",
    cancelSend: "送信を取り消す",
    cancelSendAria: "この送信を取り消す",
    closeNoticeAria: "通知を閉じる",
    inputLabel: "メッセージ",
    waitingPlaceholder: "返信待ちです（返信が来るまで送信できません）",
    inputPlaceholder: "メッセージを書く",
    send: "送信",
    cancelDoneNotice: "送信を取り消しました。文章を入力欄に戻しました。",
    cancelTooLateNotice: "生成が始まっているため、取り消せませんでした。",
    sendFailed: "送信に失敗しました",
    cancelFailed: "取り消しに失敗しました",
    historyChangeFailed: "履歴設定の変更に失敗しました",
    waitingError: "返信が来るまで送信できません。",
    emptyMessageError: "メッセージを入力してください。",
    clearConfirmTitle: "履歴をクリアしますか？",
    clearConfirmBody: "このキャラクターとの会話ログが全て消えます。元には戻せません。",
    clearConfirm: "クリアする",
  },

  // ------------------------------------------------------------ 1対1チャットの設定メニュー
  chatMenu: {
    menuAria: "チャット設定メニュー",
    title: (name: string) => `${name}の設定`,
    autoTopic: AUTO_TOPIC_SETTINGS,
    autoTopicDesc:
      "トークの前ならランダム、トーク中なら会話にちなんだ議題を自動で出します。入力待ちが30分続いた時の自動投稿もここで設定します",
    exportDesc: "このチャットとの全履歴をプレーンテキストで表示し、全文コピーできます",
    clearHistory: "チャット履歴を削除",
    clearHistoryDesc: "このキャラクターとの会話ログを全て消します（元には戻せません）",
  },

  // ------------------------------------------------------------ なりきり設定シート
  roleplay: {
    title: "なりきり設定",
    description:
      "自分がなりきるキャラクターを選ぶと、あなたの送信がそのキャラクター自身の発言になります。",
    characterHeading: "なりきるキャラクター",
    noneAria: "なりきらない",
    noneLabel: "なりきらない（未選択）",
    asAria: (name: string) => `${name}になりきる`,
    linesHeading: "なりきりキャラの台詞",
    aiAlsoLabel: "AIも演じる",
    aiAlsoDesc:
      "続きのなりきりキャラの台詞もAIが考えて続けます。なりきりキャラはあなたとAIの共同になります。",
    selfOnlyLabel: "自分だけが演じる",
    selfOnlyDesc:
      "AIは他のキャラだけで返信して続けます。なりきりキャラの台詞はAIは書きません。",
    selfJoinLabel: "自分も会話に入る",
    selfJoinAria: "自分も会話に入る",
    selfJoinDesc: "あなた自身が参加者の一人として会話に入ります",
    selfJoinDisabledNote:
      "なりきるキャラクターを選んでいる間は使えません（なりきりが優先されます）。",
    selfNameLabel: "あなたの名前",
    selfNamePlaceholder: "名前（空欄なら名前なしで参加）",
    selfProfileLabel: "あなたの設定",
    selfProfilePlaceholder: "設定（空欄なら設定なしで参加）",
    apply: "設定する",
  },

  // ------------------------------------------------------------ グループ設定メニュー
  groupMenu: {
    menuAria: "グループ設定メニュー",
    title: (name: string) => `${name}の設定`,
    rename: "グループチャットの名前を変える",
    renameDesc: "このグループの表示名を変更します",
    editMembers: "グループチャットの参加者を変える",
    editMembersDesc:
      "参加キャラクターを1〜8人の間で増やしたり減らしたりできます",
    friendliness: "友好度設定",
    friendlinessDesc: "グループの友好度を設定します",
    tone: "雰囲気設定",
    toneDesc: "グループのトーン(シリアス⇔コメディ)を設定します",
    guestMob: "オプション設定",
    guestMobDesc:
      "会話生成のルールを設定します。",
    autoTopic: AUTO_TOPIC_SETTINGS,
    autoTopicDesc:
      "トーク前ならランダム、トーク中なら会話にちなんだ議題を自動で出します。入力待ちが30分続いた時の自動投稿もここで設定します。",
    exportDesc: "このグループの全履歴をプレーンテキストで表示し、全文コピーできます",
    deleteGroup: "グループを削除",
    deleteGroupDesc: GROUP_DELETE_DESC,
  },

  // ------------------------------------------------------------ 生成内容の設定シート（ゲスト・モブ・ナレーション）
  groupGuestMob: {
    title: "オプション設定",
    intro: "生成される会話に細かい設定を組み込む事が出来ます",
    guestLabel: "ゲスト",
    guestDesc:
      "参加していないキャラクターが会話に入ることがあります。同じカテゴリのキャラクター達の設定も同時に送信します。",
    mobLabel: "モブ",
    mobDesc: "名前のない人々が会話に入ることがあります。",
    narrationLabel: "ナレーション",
    narrationDesc:
      "背景説明や時間経過の説明が、誰の台詞でもない形で入ることがあります。",
  },

  // ------------------------------------------------------------ 友好度（2026-12-07）
  friendliness: {
    // レベルの短いラベル（1=殺伐 〜 5=和気あいあい）。3 は「未指定」として
    // 扱うため（2026-12-08 利用者要望）、設定画面の現在値バッジ等では
    // 「ふつう(未指定)」と出す。グループ画面の常時表示インジケーターと
    // メンバー別バッジでは、3 の項目自体を表示しない。
    labels: { 1: "殺伐", 2: "ピリピリ", 3: "ふつう(未指定)", 4: "和やか", 5: "和気あいあい" } as Record<number, string>,
    indicatorLabel: (level: number, label: string) => `友好度 ${level} ${label}`,
    indicatorAria: (level: number, label: string) =>
      `現在の友好度はレベル${level}（${label}）です。設定から変更できます`,
    meterAria: (level: number) => `友好度メーター: 5段階中の${level}`,
    segmentAria: (level: number, label: string) => `友好度レベル${level}（${label}）`,
    overallHeading: "友好度（全体）",
    overallDesc: "グループの友好度を設定します",
    overallAria: "グループ全体の友好度",
    memberHeading: "メンバー別の友好度",
    memberDesc:
      "メンバーごとに上書きできます。「未設定」のメンバーは全体の友好度に従います。実効レベルがそのメンバーへの実際の効き方です。",
    unsetOption: "未設定（全体に従う）",
    levelOption: (level: number, label: string) => `${level} ${label}`,
    memberOverrideAria: (name: string) => `${name}の友好度の上書き`,
    effectiveLabel: (level: number, label: string) => `実効: ${level} ${label}`,
    saveFailed: "友好度の保存に失敗しました",
    // スライダー形式（2026-12-07 追加要望）: 番号選択をやめ、1〜5のゲージを
    // スライドさせる形に統一した。現在値のラベルはスライダーの横に常時出す。
    currentLabel: (level: number, label: string) => `${level} ${label}`,
    unsetButton: "未設定に戻す",
    unsetState: "未設定（全体に従う）",
    createHeading: "友好度",
    createDesc: "グループの友好度を設定します",
    createAria: "作成するグループの友好度",
    randomButton: "🎲 ランダム",
    randomAria: "友好度のランダムを有効／解除する",
    // ランダム有効中の表示（2026-12-07 変更）: ランダムは「有効化」のトグルで、
    // 有効中は値がまだ決まっていないため、スライダー側のバッジは具体的な
    // 数字ではなく「ランダム」と出す。スケジュール一覧の要約でも同じ語を使う。
    randomBadge: "ランダム",
    randomEffectiveLabel: "実効: ランダム",
    scheduleRandomSummary: "友好度 ランダム",
    // 作成時のメンバー別上書き（2026-12-07 追加要望）: 初期状態は全員
    // 「未設定（全体に合わせる）」で、スライダーを動かしたメンバーだけが
    // 上書きとして作成に反映される。「未設定に戻す」で未設定へ戻せる。
    createMemberHeading: "メンバー別の友好度",
    // 説明文は1行に省略（2026-12-08、利用者指定）。
    createMemberDesc:
      "未設定のメンバーは全体の友好度に合わせます。",
    createMemberUnset: "未設定（全体に合わせる）",
    createMemberOverrideAria: (name: string) => `${name}の友好度の上書き（作成時）`,
    // 専用シート「友好度設定」（2026-12-07 追加要望）: 全体レベルとメンバー別
    // 上書きをここへ一本化した。全体は保存ボタンで確定し、メンバー別は
    // 動かした時点でその場で保存される（参加者変更シート時代と同じ扱い）。
    sheetTitle: "友好度設定",
    sheetDesc: "グループの友好度を設定します",
    sheetOverallAria: "グループ全体の友好度（友好度設定）",
    // スケジュール作成時の全体友好度（2026-12-07 追加要望）: 新規チャット型の
    // スケジュールが作るグループの全体レベル。メンバーは決まらないため
    // メンバー別上書きは無い。
    scheduleHeading: "友好度（作成されるグループ全体）",
    scheduleDesc: "グループの友好度を設定します",
    scheduleAria: "スケジュールが作るグループの友好度",
    scheduleSummary: (level: number, label: string) => `友好度 ${level} ${label}`,
  },

  // ------------------------------------------------------------ トーン（2026-12-07）
  // 友好度とは独立した第2のゲージ（シリアス⇔コメディ）。文言の構成は
  // friendliness 名前空間と対称にし、ラベルだけが異なる。
  tone: {
    // レベルの短いラベル（1=シリアス 〜 5=コメディ）。3 は友好度と同じく
    // 「ふつう(未指定)」と出す（2026-12-08 利用者要望）。
    labels: { 1: "シリアス", 2: "ややシリアス", 3: "ふつう(未指定)", 4: "ややコメディ", 5: "コメディ" } as Record<number, string>,
    indicatorLabel: (level: number, label: string) => `トーン ${level} ${label}`,
    indicatorAria: (level: number, label: string) =>
      `現在のトーンはレベル${level}（${label}）です。設定から変更できます`,
    meterAria: (level: number) => `トーンメーター: 5段階中の${level}`,
    segmentAria: (level: number, label: string) => `トーンレベル${level}（${label}）`,
    overallHeading: "トーン（全体）",
    overallDesc: "グループのトーン(シリアス⇔コメディ)を設定します",
    overallAria: "グループ全体のトーン",
    memberHeading: "メンバー別のトーン",
    memberDesc:
      "メンバーごとに上書きできます。「未設定」のメンバーは全体のトーンに従います。実効レベルがそのメンバーへの実際の効き方です。",
    unsetOption: "未設定（全体に従う）",
    levelOption: (level: number, label: string) => `${level} ${label}`,
    memberOverrideAria: (name: string) => `${name}のトーンの上書き`,
    effectiveLabel: (level: number, label: string) => `実効: ${level} ${label}`,
    saveFailed: "トーンの保存に失敗しました",
    currentLabel: (level: number, label: string) => `${level} ${label}`,
    unsetButton: "未設定に戻す",
    unsetState: "未設定（全体に従う）",
    createHeading: "トーン",
    createDesc: "グループのトーン(シリアス⇔コメディ)を設定します",
    createAria: "作成するグループのトーン",
    randomButton: "🎲 ランダム",
    randomAria: "トーンのランダムを有効／解除する",
    // ランダム有効中の表示（2026-12-07 変更）: 友好度と同じ規則。
    randomBadge: "ランダム",
    randomEffectiveLabel: "実効: ランダム",
    scheduleRandomSummary: "トーン ランダム",
    createMemberHeading: "メンバー別のトーン",
    // 説明文は1行に省略（2026-12-08、利用者指定）。
    createMemberDesc:
      "未設定のメンバーは全体のトーンに合わせます。",
    createMemberUnset: "未設定（全体に合わせる）",
    createMemberOverrideAria: (name: string) => `${name}のトーンの上書き（作成時）`,
    // 専用シート「雰囲気設定」: 友好度設定シートと対称。全体は保存ボタンで
    // 確定し、メンバー別は動かした時点でその場で保存される。
    sheetTitle: "雰囲気設定",
    sheetDesc: "グループのトーン(シリアス⇔コメディ)を設定します",
    sheetOverallAria: "グループ全体のトーン（雰囲気設定）",
    // スケジュール作成時の全体トーン: 新規チャット型のスケジュールが作る
    // グループの全体レベル。メンバー別上書きは無い。
    scheduleHeading: "トーン（作成されるグループ全体）",
    scheduleDesc: "グループのトーン(シリアス⇔コメディ)を設定します",
    scheduleAria: "スケジュールが作るグループのトーン",
    scheduleSummary: (level: number, label: string) => `トーン ${level} ${label}`,
  },

  // ------------------------------------------------------------ メンバー別ゲージの簡潔表示（2026-12-07 変更要望）
  // キャラごとの友好度・トーンは、アイコンの横に [友:3 ト:3] の形式で
  // 実効レベルを並べる小さなバッジで出す（以前の「名前: 実効: 3 和やか」
  // チップやメーターは場所を取り、スマホで隠れやすかったための変更）。
  // グループ全体の表示は従来どおりで、このバッジはメンバー別表示専用。
  // 値 3 の項目は「未指定」として出さず、両方 3 ならバッジ自体を出さない
  // （2026-12-08 利用者要望）。
  memberGauge: {
    badge: (friendliness: string, tone: string) => `[友:${friendliness} ト:${tone}]`,
    // 値 3 は「未指定」としてその項目を出さない（2026-12-08 利用者要望）。
    // 片方だけが 3 の時は、残る片方だけのバッジになる。両方 3 なら
    // バッジ自体を出さない（MemberGaugeBadge が null を返す）。
    badgeFriendlinessOnly: (friendliness: string) => `[友:${friendliness}]`,
    badgeToneOnly: (tone: string) => `[ト:${tone}]`,
    aria: (name: string, parts: string[]) => `${name}の実効レベル: ${parts.join("、")}`,
    friendlinessRandomPart: "友好度はランダム",
    toneRandomPart: "トーンはランダム",
  },

  // ------------------------------------------------------------ フレーバー（旧「背景情報」）
  flavors: {
    button: "フレーバー",
    buttonWithCount: (n: number) => `フレーバー（${n}）`,
    buttonAria: "フレーバーを選ぶ",
    title: "フレーバー",
    description:
      "このチャットの生成のルールを加えます。過去の会話が内容に沿っていなくても、今後は必ず内容が優先されます。",
    currentHeading: "指定中のフレーバー",
    empty: "まだフレーバーは指定されていません。",
    remove: "外す",
    removeAria: (title: string) => `フレーバー「${title}」を外す`,
    showText: "本文を見る",
    hideText: "本文を隠す",
    addHeading: "フレーバーを追加",
    pasteLabel: "フレーバーのテキスト",
    pastePlaceholder: "フレーバーツールの出力テキストを貼り付け",
    addButton: "追加する",
    emptyPasteError: "フレーバーのテキストを貼ってください。",
    alreadyAddedError: "そのフレーバーはすでに指定されています。",
    saveFailed: "フレーバーの保存に失敗しました",
    historyHeading: "フレーバー履歴",
    historyNote:
      "新しく指定したフレーバーが、アプリ全体で最大10件まで残ります。選ぶと、このチャットに追加されます。",
    historyEmpty: "履歴はまだありません。",
    historyAddAria: (title: string) => `履歴から「${title}」を追加`,
    historyAdded: "指定中",
  },

  // ------------------------------------------------------------ グループ名変更シート
  renameGroup: {
    title: "グループチャットの名前を変える",
    description: "一覧やグループ画面で表示される名前を変えます。参加者や会話履歴には影響しません。",
    label: "グループ名",
    nameRequired: "グループ名を入力してください。",
    autoTitleLabel: "名前はおまかせ",
    autoTitleDesc:
      "オンにすると、返信が生成されるたびに内容を要約したタイトルがグループ名に代入されます。",
  },

  // ------------------------------------------------------------ 参加者変更シート
  groupMembers: {
    title: "グループチャットの参加者を変える",
    description:
      "参加キャラクターは1〜8人です。外したキャラクターは会話に参加しなくなりますが、過去の発言は名前と画像つきで会話履歴にそのまま残ります。",
    membersHeading: (n: number) => `参加キャラクター（現在 ${n}人）`,
    charactersLoadFailed: "キャラクター一覧の読み込みに失敗しました。",
    inGroupBadge: "参加中",
    roleplayRemovedWarning: (name: string) =>
      `なりきり中の「${name}」を外すと、なりきりは解除され未選択に戻ります。`,
    roleplayClearedNotice:
      "参加者を変更しました。なりきり中のキャラクターが外れたため、なりきりは解除されました。",
    minMembersError: "参加者は1人以上選んでください。",
    overMembersError: "参加者は8人までです。",
  },

  // ------------------------------------------------------------ グループチャット
  group: {
    fallbackName: "グループ",
    settingsAria: "グループ設定",
    settings: "設定",
    historyTab: (on: boolean) => `履歴 ${on ? "ON" : "OFF"}`,
    export: "全文出力",
    roleplayButton: "なりきり",
    deletedSuffix: "（削除済み）",
    roleplayChip: (name: string, mode: string) => `なりきり中: ${name}（${mode}）`,
    selfJoinChip: (name: string) => `参加中: ${name}（あなた）`,
    selfJoinChipAnon: "参加中: あなた",
    dissolvedNote:
      "このグループは解散済みです（参加キャラクターが2人未満になりました）。ログの閲覧のみできます。",
    empty: "まだ掛け合いがありません。下の入力欄に話題や指示を書いて投稿すると、自動で掛け合いが始まります。",
    topicTime: (clock: string) => `話題 ${clock}`,
    rawHeading: "分割できなかった出力",
    historyOffNote: "履歴がオフのため、生成では過去の会話を参照しません。",
    inputLabel: "話題・指示",
    choicesLabel: "次の返事の候補（タップでそのまま送信）",
    waitingPlaceholder: "掛け合い待ちです（届くまで投稿できません）",
    roleplayPlaceholder: (name: string) => `${name}として発言する`,
    selfJoinPlaceholder: "参加者として発言する",
    inputPlaceholder: "話題や指示を書く（例: 初めて会った時の話をして）",
    post: "投稿",
    speak: "発言",
    waitingError: "掛け合いが来るまで投稿できません。",
    emptySpeechError: "発言を入力してください。",
    emptyTopicError: "話題や指示を入力してください。",
    deleteConfirmTitle: "グループを削除しますか？",
    deleteConfirmBody: "グループと掛け合いログが全て消えます。元には戻せません。",
  },
} as const;
