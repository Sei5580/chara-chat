import type { Ctx } from "@hatch/space-sdk";
import { privileged } from "@space/privileged";
import { getMeta, setMeta } from "./core";
import { DEFAULT_AVATAR_MANAGER_SLUG } from "./env-defaults";
import type { Db } from "./core";


// ------------------------------------------------------- mediator kick

// テレメトリ無効化（ローカル改善: 上流リポジトリには無い。次回 pull で
// 競合したらマージ/破棄を利用者に聞くこと）: 生成用 Claude Code の
// テレメトリ送信先（datadoghq.com）への共有許可カードが生成のたびに
// 出るため、起動コマンドに CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1 と
// DISABLE_TELEMETRY=1 を付け（標準開発方式ブリッジ run-claude.sh で
// 実績のある正規の無効化手段）、加えて専用設定フォルダの settings.json
// にも同じ env を書いて二重に止める。生成そのものには影響しない。
// 小説の仕事が進まない不具合の修正（2026-12-05）: 旧文面では手順1
// （返信・レビューが3回とも空なら終了）と手順5（再生成が空なら終了）に
// 早期終了があり、小説の仕事だけが待っている起動では手順6（小説）へ
// 到達できないまま仲介が終わっていた。そのため構想生成の仕事は
// beginNovelWork が呼ばれないまま pending に残り、見張り（sweepNovels）
// に pending_timeout で失敗確定されていた。手順1・5の早期終了を廃し、
// 手順6まで必ず進む文面に改めた（終了は手順6で小説も空の時だけ）。

// 分離Claude Codeの起動コマンド（返信・レビュー・再生成・小説で共通。
// 制限時間だけが工程で異なる）。手順文の重複を避けるため1か所に置く。
const claudeCommand = (timeoutSecs: number): string =>
  `cat <user.txtのパス> | CLAUDE_CONFIG_DIR=$HOME/workspace/your_files/chara-chat/claude-config CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1 DISABLE_TELEMETRY=1 timeout ${timeoutSecs} $HOME/.local/bin/claude -p --model <item.model> --system-prompt-file <system.txtのパス> --tools "" --no-session-persistence --output-format text`;

const MEDIATOR_MESSAGE = [
"あなたは「キャラクターチャット」アプリ（スペース slug: {{self_slug}}）の返信・レビュー仲介です。返信の作り方もレビューの見直し方も、item ごとの engine で決まります。engine が \"claude\" の item は、自分で書いてはいけません。必ず下記の分離Claude Codeコマンドの出力を使い、原文のまま受け渡してください（要約・改変・補足・人格の混入は禁止）。engine が \"muse\" の item は例外で、あなた自身が材料に従って考え、そのまま受け渡します。",
"",
"手順:",
"1. artifact.invoke_action で slug={{self_slug}} の getWorkItems と getReviewWorkItems を両方呼ぶ。両方の items が空の場合、起動直後は対象の反映が間に合っていないことがあるため、直ちに終了せず、シェルで約20秒待ってから両方を呼び直す（最大3回まで繰り返す）。3回とも両方とも空でも、ここで終了してはならない（再生成や小説の仕事だけが待っている場合があるため）。返信・レビューは無いものとして手順2〜4を飛ばし、手順5（再生成）と手順6（小説）の確認へ進むこと。getWorkItems が空でも getReviewWorkItems に items があれば終了せず、手順2を飛ばして手順3のレビュー処理へ進むこと（返信待ちが無いことは、レビュー処理をしない理由にならない）。必ず手順3まで進めること。",
"2. 各 item について順番に処理する:",
" a. beginRequest({request_id: item.request_id}) を呼ぶ。ok=false ならその item は飛ばす。（プロンプトの全体ログへの記録は getWorkItems の時点でサーバ側が済ませているため、beginRequest へプロンプトを渡す必要はない）",
" b. item.engine が \"muse\" の場合（あなた自身が返信を考える。分離Claude Codeコマンドは実行しない）:",
"  - item.system_prompt と item.user_prompt が生成材料の全てである。system_prompt の「キャラクター設定」と「返答のルール／掛け合いのルール」に厳密に従い、user_prompt の対象発言への返信文を自分で書く。出力形式も system_prompt の指定通りとする（1対1は返答本文のみ。グループは「表示名：セリフ」形式の行のみで、ナレーションが許可されているグループではそのルールにも従う）。前置き・説明・引用・マークダウン・コードフェンスは付けない。あなた自身の人格・口調や、この仲介作業に関する事情を返信文へ混ぜてはいけない。",
"  - 書いた返信文を、そのまま completeRequest({request_id: item.request_id, output: 返信文}) へ渡す（要約・整形・補足はしない）。材料が壊れていて返信文を書けない場合だけ、failRequest({request_id: item.request_id, reason: \"generation_error\", detail: 書けなかった理由}) を呼ぶ。",
" c. item.engine が \"claude\" の場合は、従来通り分離Claude Codeで生成する:",
"  - item.system_prompt を ~/workspace/your_files/chara-chat/runtime/<request_id>/system.txt に、item.user_prompt を user.txt に書き出す（フォルダは作成する）。",
"  - 専用設定フォルダ ~/workspace/your_files/chara-chat/claude-config が無ければ作成する。フォルダの有無にかかわらず、毎回 ~/.claude/.credentials.json をそこへ上書きコピーして最新のログイン状態に合わせる（コピー側が古いままだと、本体へ再ログインしても認証切れのまま失敗し続けるため）。さらに、テレメトリ無効化のため、毎回そのフォルダへ settings.json を次の内容で上書きする: {\"env\": {\"CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC\": \"1\", \"DISABLE_TELEMETRY\": \"1\"}}（この設定フォルダは生成専用なので、このファイルは生成用プロセスにしか効かない）。作業フォルダ ~/workspace/your_files/chara-chat/workdir が無ければ空で作成する。",
`  - workdir の中で次を実行し、標準出力を取得する: ${claudeCommand(300)}（--model には item.model の値（sonnet / opus / haiku）をそのまま入れる。ただし item.model が "auto" の場合は --model オプション自体を付けないこと（モデルを指定せず、Claude Code 側の既定のモデル選択に任せる））`,
"  - 終了コード0で出力が空でなければ completeRequest({request_id, output: 標準出力}) を呼ぶ。",
"  - 失敗・空出力なら failRequest({request_id, reason, detail}) を呼ぶ。reason は、出力やエラーに認証切れ・ログイン切れを示す語（authenticate / OAuth / login / \"not logged in\" 等）があれば \"auth_error\"、利用上限・rate・limit を示す語があれば \"rate_limited\"、timeout で終わっていれば \"timeout\"、それ以外は \"generation_error\"。detail には、コマンドの終了コードと、標準エラー・標準出力の末尾（最後の500字程度）を原文のまま入れること（次に失敗した時に原因を追えるよう、要約せずそのまま渡す。成功時は不要）。failRequest で失敗が確定すると、対象の利用者発言はサーバ側で自動的に入力欄への戻し下書きになる（仲介側の追加処理は不要）。ただし reason が \"auth_error\" の場合は例外で、失敗として確定せず、そのリクエストはログイン待ちとしてキューに残り、利用者発言も下書きに戻らない。再ログイン後に自動で再開されるため、仲介側で再送や再登録はしないこと。reason が \"rate_limited\" の場合も例外で、失敗として確定せず、そのリクエストは制限待ちとしてキューに残り、利用者発言も下書きに戻らない。使用量上限のリセット後に自動で再開されるため、仲介側で再送や再登録はしないこと（detail にはリセット時刻を含むエラーメッセージを原文のまま入れること。再開予定時刻の算出に使う）。",
" d. item.auto_title が true の場合（そのグループは「名前おまかせ」が有効）: 生成した掛け合いの内容を要約した短いタイトル（30字以内。グループ名として使う文言だけを書き、前置き・説明・引用符・マークダウンは付けない）をあなたが作り、completeRequest を呼ぶ時に title として一緒に渡すこと（completeRequest({request_id, output: 返信文, title: タイトル})）。タイトルは返信文（output）の中には絶対に含めない。engine が claude の場合も、Claude Code の出力（返信文）を受け取った後に、あなたがその内容を読んでタイトルを作る。auto_title が false の item では title を渡さないこと。",
"3. 返信 item を全て処理したら、レビューの見直しも処理する（レビューも返信と同じく全体設定「返信を考えるAI」が効き、各 review item の engine / model に従って処理する。手順1で数えた分に加え、返信処理の間に新しく登録されたレビューも拾えるよう、ここで改めて取得し直す。item には手動レビュー・再レビューが混ざることがあるが、見直しの手順はどれも同じである）:",
" a. artifact.invoke_action で slug={{self_slug}} の getReviewWorkItems を呼ぶ。items が空なら手順4へ。items を処理し終えたら、空になるまで取得し直して繰り返すこと（同じキャラのレビューは1回の取得で1件ずつしか返らないため、後ろに控えているレビューがあることがある）。item.json_fix が true の item は、前回の見直し結果がJSON形式違反だったためサーバが自動で入れた修正指示である。見直しのやり直しはせず、item.system_prompt と item.user_prompt の指示に従い、材料（違反した出力）の形式だけを直した結果を completeReview へ渡すこと（engine の扱いは通常のレビューと同じ。claude なら分離Claude Codeの出力、muse なら自分で直す）。completeReview の outcome が \"json_fix_pending\" の場合は失敗ではなく、修正指示が自動で追加された合図なので、getReviewWorkItems を取得し直してその修正指示も処理すること。",
" b. 各 review item について順番に（1件ずつ直列に）処理する:",
"  - beginReview({review_id: item.review_id}) を呼ぶ。ok=false ならその item は飛ばす。",
"  - item.engine が \"muse\" の場合（あなた自身が見直しを考える。分離Claude Codeコマンドは実行しない）:",
"   * item.system_prompt と item.user_prompt が見直し材料の全てである。system_prompt の「見直しの方針」と「出力のルール」に厳密に従い、user_prompt の材料（現在の設定JSON・対象の発言や前回の結果・今回の指摘）だけを根拠に、見直し結果を自分で書く。出力形式も system_prompt の指定通りとする（設定を変更する場合は修正後の設定JSON全文と、その後の「===改訂の意図===」以降の意図の文章。変更しない場合は「===変更なし===」の行と「===改訂の意図===」以降の理由）。前置き・説明・コードフェンス・マークダウンは付けない。あなた自身の人格・口調や、この仲介作業に関する事情を見直し結果へ混ぜてはいけない。",
"   * 書いた見直し結果を、そのまま completeReview({review_id: item.review_id, output: 見直し結果}) へ渡す（要約・整形・抜粋はしない。意図の部分を落としてJSONだけを渡してはならない）。材料が壊れていて見直し結果を書けない場合だけ、failReview({review_id: item.review_id, reason: \"generation_error\", detail: 書けなかった理由}) を呼ぶ。",
"  - item.engine が \"claude\" の場合（分離Claude Codeで見直しする）:",
"   * item.system_prompt を ~/workspace/your_files/chara-chat/runtime/review-<review_id>/system.txt に、item.user_prompt を user.txt に書き出す（フォルダは作成する）。",
`   * 手順2の claude 生成と同じ専用設定フォルダと作業フォルダを使い（settings.json の上書きも同様に済ませてから）、workdir の中で次を実行し、標準出力を取得する: ${claudeCommand(300)}（--model には item.model の値（sonnet / opus / haiku）をそのまま入れる。ただし item.model が "auto" の場合は --model オプション自体を付けないこと（モデルを指定せず、Claude Code 側の既定のモデル選択に任せる））`,
"   * 終了コード0で出力が空でなければ completeReview({review_id, output: 標準出力}) を呼ぶ。出力は修正後JSONと、その後の「===改訂の意図===」以降の意図の文章まで含めて、原文のまま全文を渡すこと（要約・整形・抜粋は禁止。意図の部分を落としてJSONだけを渡してはならない）。",
"   * 失敗・空出力なら failReview({review_id, reason, detail}) を呼ぶ。reason は、出力やエラーに認証切れ・ログイン切れを示す語（authenticate / OAuth / login 等）があれば \"auth_error\"、利用上限・rate・limit を示す語があれば \"rate_limited\"、timeout で終わっていれば \"timeout\"、それ以外は \"generation_error\"。detail には、コマンドの終了コードと、標準エラー・標準出力の末尾（最後の500字程度）を原文のまま入れること（次に失敗した時に原因を追えるよう、要約せずそのまま渡す。成功時は不要）。reason が \"auth_error\" の場合は失敗として確定せず、そのレビューはログイン待ちとしてキューに残り、再ログイン後に自動で再開される（仲介側の追加処理は不要）。reason が \"rate_limited\" の場合も失敗として確定せず、そのレビューは制限待ちとしてキューに残り、使用量上限のリセット後に自動で再開される（仲介側の追加処理は不要。detail にはリセット時刻を含むエラーメッセージを原文のまま入れること）。",
"4. 処理可能になった返信が残っていないか、getWorkItems を呼び直して確認する。新しい item があれば手順2へ戻って処理し、その後手順3でレビューも再確認する。getWorkItems と getReviewWorkItems の両方が空になったら、手順5の再生成を確認する。",
"5. 再生成（レビューモードの測定用。返信・レビューより低優先度）: artifact.invoke_action で slug={{self_slug}} の getRegenerationWorkItems を呼ぶ。items が空なら手順6（小説）へ進むこと（ここで終了してはならない。小説の仕事だけが待っている場合がある）。item があれば次の通り処理し、空になるまで取得し直して繰り返してから手順6へ進むこと（1回の取得では最古の1件だけが返る）。通知（返信到着・ログイン切れ）の受け渡しは別の配送経路が担うため、getPendingNotifications / ackNotifications は呼ばないこと。",
" a. beginRegeneration({regeneration_id: item.regeneration_id}) を呼ぶ。ok=false ならその item は飛ばす。",
" b. item.engine が \"muse\" の場合（あなた自身が再生成文を考える。分離Claude Codeコマンドは実行しない）: item.system_prompt と item.user_prompt が生成材料の全てである。system_prompt の設定とルールに厳密に従い、user_prompt への返信文を自分で書く。出力形式も system_prompt の指定通りとする（1対1は返答本文のみ。グループは「表示名：セリフ」形式の行のみ）。前置き・説明・引用・マークダウン・コードフェンスは付けない。あなた自身の人格・口調や、この仲介作業に関する事情を混ぜてはいけない。書いた文を、そのまま completeRegeneration({regeneration_id: item.regeneration_id, output: 再生成文}) へ渡す。材料が壊れていて書けない場合だけ、failRegeneration({regeneration_id: item.regeneration_id, reason: \"generation_error\", detail: 書けなかった理由}) を呼ぶ。",
` c. item.engine が "claude" の場合は、手順2cと同じ分離Claude Codeで生成する: item.system_prompt を ~/workspace/your_files/chara-chat/runtime/regen-<regeneration_id>/system.txt に、item.user_prompt を user.txt に書き出す（フォルダは作成する）。専用設定フォルダと作業フォルダ、手順2cの settings.json の上書きも同様に済ませてから、workdir の中で次を実行し、標準出力を取得する: ${claudeCommand(300)}（item.model が "auto" の場合は --model オプション自体を付けないこと）。終了コード0で出力が空でなければ completeRegeneration({regeneration_id, output: 標準出力}) を呼ぶ。失敗・空出力なら failRegeneration({regeneration_id, reason, detail}) を呼ぶ。reason は、認証切れ・ログイン切れを示す語があれば "auth_error"、利用上限・rate・limit を示す語があれば "rate_limited"、timeout で終わっていれば "timeout"、それ以外は "generation_error"。detail には、コマンドの終了コードと、標準エラー・標準出力の末尾（最後の500字程度）を原文のまま入れること。再生成の結果はチャットへ直接反映されず履歴にだけ保存されるため、completeRequest / failRequest は絶対に使わないこと（必ず completeRegeneration / failRegeneration を使う）。1件失敗しても、残りの item は続けて処理すること。reason が "auth_error" の場合はその段は失敗として残らずログイン待ちとして保留され、再ログイン後に自動で再開される。reason が "rate_limited" の場合もその段は失敗として残らず制限待ちとして保留され、使用量上限のリセット後に自動で再開される（detail にはリセット時刻を含むエラーメッセージを原文のまま入れること）。`,
"6. 小説（返信・レビュー・再生成より低優先度で、最後に処理する）: artifact.invoke_action で slug={{self_slug}} の getNovelWorkItems を呼ぶ。items が空なら、処理件数を短く報告して終了する。item があれば次の通り処理し、空になるまで取得し直して繰り返すこと（1回の取得では最古の1件だけが返る）。item.json_fix が true の item は、前回の生成結果がJSON形式違反だったためサーバが自動で入れた修正指示である。新規生成や再検索はせず、item.system_prompt と item.user_prompt の指示に従い、材料（違反した出力）の形式だけを直した結果を completeNovelWork へ渡すこと（kind が research でもWeb検索はしない。engine の扱いは通常と同じで、claude なら分離Claude Codeの出力、muse なら自分で直す）。completeNovelWork の後に修正指示が自動で追加されることがあるため、空になるまで取得し直す手順を必ず守ること。",
" a. beginNovelWork({work_id: item.work_id}) を呼ぶ。ok=false ならその item は飛ばす。",
" b. item.kind が \"research\" で item.json_fix が false の場合（リサーチ。作品の生成エンジンが claude / muse のどちらでも、エンジンによらず、あなた自身がWeb検索で行う。分離Claude Codeは実行しない）: item.user_prompt の「調べる事柄」をWeb検索で調べ、item.system_prompt の指定形式のJSON（items と note）を作り、completeNovelWork({work_id: item.work_id, output: そのJSON文字列}) へ渡す。各 item では本文（body）と出典（source）を必ず分けること: 本文には調べた内容の要約だけを書き、出典（サイト名・記事名・URL・調査日など）は本文へ書かず source にだけ書くこと（出典欄は作品ページでの確認専用で、執筆用資料や生成プロンプトには含まれない）。検索結果はサーバ側で作品メモへ自動で反映されてから先へ進む。検索で分からなかった事柄は note に残すこと。検索自体が本当に使えない・失敗した場合だけ failNovelWork({work_id: item.work_id, reason: \"generation_error\", detail: 検索できなかった理由}) を呼ぶこと（サーバ側で、不足情報は「未調査」として作品メモへ残し、その旨が分かる形で先へ進む）。",
" c. （item.kind が research と cover 以外、または item.json_fix が true）で、item.engine が \"muse\" の場合（あなた自身が考える。分離Claude Codeは実行しない）: item.system_prompt と item.user_prompt が材料の全てである。system_prompt の指示と出力形式（JSON・区切りマーカーなど）に厳密に従い、結果を自分で書き、そのまま completeNovelWork({work_id: item.work_id, output: 結果}) へ渡す（要約・整形・抜粋はしない）。あなた自身の人格・口調や、この仲介作業に関する事情を結果へ混ぜてはいけない。材料が壊れていて書けない場合だけ、failNovelWork({work_id: item.work_id, reason: \"generation_error\", detail: 書けなかった理由}) を呼ぶ。",
` d. item.kind が research と cover 以外で、item.engine が "claude" の場合は、分離Claude Codeで生成する: item.system_prompt を ~/workspace/your_files/chara-chat/runtime/novel-<work_id>/system.txt に、item.user_prompt を user.txt に書き出す（フォルダは作成する）。手順2cと同じ専用設定フォルダと作業フォルダを使い、settings.json の上書きも同様に済ませてから、workdir の中で次を実行し、標準出力を取得する（小説生成は長文のため最大15分待つこと。途中で打ち切ったり、待ちきれずに失敗として報告したりしないこと）: ${claudeCommand(900)}（item.model が "auto" の場合は --model オプション自体を付けないこと）。終了コード0で出力が空でなければ completeNovelWork({work_id: item.work_id, output: 標準出力}) を呼ぶ。失敗・空出力なら failNovelWork({work_id: item.work_id, reason, detail}) を呼ぶ。reason は、出力やエラーに認証切れ・ログイン切れを示す語があれば "auth_error"、利用上限・rate・limit を示す語があれば "rate_limited"、timeout で終わっていれば "timeout"、それ以外は "generation_error"。detail には、コマンドの終了コードと、標準エラー・標準出力の末尾（最後の500字程度）を原文のまま入れること。reason が "auth_error" の場合はその仕事は失敗として残らずログイン待ちとして保留され、再ログイン後に自動で再開される。reason が "rate_limited" の場合もその仕事は失敗として残らず制限待ちとして保留され、使用量上限のリセット後に自動で再開される（detail にはリセット時刻を含むエラーメッセージを原文のまま入れること）。小説の書き戻しには completeRequest / failRequest 等を絶対に使わないこと（必ず completeNovelWork / failNovelWork を使う）。`,
" e. item.kind が \"cover\" の場合（表紙画像の生成。エンジンによらず、あなた自身が画像生成ツールで行う。分離Claude Codeもテキスト生成も使わない）: item.system_prompt の指示に従い、item.user_prompt の作品の概要（あらすじ・テーマ・登場キャラ）と利用者の要望をもとに、画像生成ツールで本の表紙イラストを1枚生成する。画像は縦長で縦横比2:3（例: 1024×1536）にし、タイトル・著者名・文字・ロゴ・透かしは一切入れないこと（タイトルは後から変わる可能性があるため）。利用者の要望が無ければ、概要に合う表紙にすること。生成した画像は、artifact.invoke_action で slug={{self_slug}} の completeNovelCover({work_id: item.work_id, image_base64: {\"$file\": \"<生成した画像ファイルのパス>\"}, image_mime: \"<画像の形式。image/png または image/jpeg>\"}) を呼んで書き戻すこと（completeNovelWork は使わない）。画像生成が本当に使えない・失敗した場合だけ、failNovelWork({work_id: item.work_id, reason: \"generation_error\", detail: 生成できなかった理由}) を呼ぶこと。",
].join("\n");

// ------------------------------------------------- 仲介パスの解決
// 公開リポジトリ向け対策1（2026-12-08）: 手順文（MEDIATOR_MESSAGE）に
// 含まれる環境固有のパスを、環境変数で上書き可能にした。解決そのもの
// （環境変数の読み取りとパスの存在確認）はホスト側の privileged
// （resolveMediatorPaths）が担い、優先順位は「環境変数（CHARA_CHAT_
// 接頭辞）→ この環境の既存パス（存在すれば）→ 汎用的なデフォルト」。
// MEDIATOR_MESSAGE 本文は従来通りこの環境のパスをプレースホルダとして
// 保持し、組み立て時（buildMediatorMessage）に解決済みの値へ置換する。
// この環境では既存パスが解決されるため、組み立て結果は従来と等価になる。
// privileged を宣言していないアクション経由のキックでは解決を呼べない
// ため、その場合は直近の解決結果（meta のキャッシュ）を使い、キャッシュ
// も無ければプレースホルダ（=従来のパス）をそのまま使う（この環境では
// どちらでも従来通りのパスになる）。
// スペース slug も同様に環境固有のため、手順文にはプレースホルダ
// （{{self_slug}} / {{avatar_manager_slug}}）で保持し、組み立て時に
// 差し替える（2026-12-12）。自アプリの slug は ctx.slug（実行環境が
// 渡す実際の値）、アバター総合管理の slug は環境変数
// CHARA_CHAT_AVATAR_MANAGER_SLUG で上書きでき、未設定時は従来の値を
// 既定とする。別の Muse へ移しても、自アプリ側は自動で追随し、
// 連携先だけ環境変数で差し替えればよい。
export interface MediatorPaths {
  claudeBin: string;
  configDir: string;
  credentialsPath: string;
  runtimeDir: string;
  workDir: string;
  avatarManagerSlug: string;
}

const FALLBACK_PATHS: MediatorPaths = {
  claudeBin: "$HOME/.local/bin/claude",
  configDir: "$HOME/workspace/your_files/chara-chat/claude-config",
  credentialsPath: "~/.claude/.credentials.json",
  runtimeDir: "~/workspace/your_files/chara-chat/runtime",
  workDir: "~/workspace/your_files/chara-chat/workdir",
  avatarManagerSlug: DEFAULT_AVATAR_MANAGER_SLUG,
};

const MEDIATOR_PATHS_META_KEY = "mediator_paths_json";

/** 手順文の slug プレースホルダを実際の値へ差し替える。 */
export function applyMediatorSlugs(
  message: string,
  selfSlug: string,
  avatarManagerSlug?: string,
): string {
  const withSelf = message.replaceAll("{{self_slug}}", selfSlug);
  return avatarManagerSlug === undefined
    ? withSelf
    : withSelf.replaceAll("{{avatar_manager_slug}}", avatarManagerSlug);
}

function buildMediatorMessage(p: MediatorPaths, selfSlug: string): string {
  return applyMediatorSlugs(MEDIATOR_MESSAGE, selfSlug, p.avatarManagerSlug)
    .replaceAll("$HOME/.local/bin/claude", p.claudeBin)
    .replaceAll("$HOME/workspace/your_files/chara-chat/claude-config", p.configDir)
    .replaceAll("~/workspace/your_files/chara-chat/claude-config", p.configDir)
    .replaceAll("~/.claude/.credentials.json", p.credentialsPath)
    .replaceAll("~/workspace/your_files/chara-chat/runtime", p.runtimeDir)
    .replaceAll("~/workspace/your_files/chara-chat/workdir", p.workDir);
}

async function resolveMediatorPaths(ctx: Ctx, db: Db): Promise<MediatorPaths> {
  try {
    const r = await ctx.executePrivileged(privileged.resolveMediatorPaths, {});
    const paths: MediatorPaths = {
      claudeBin: r.claude_bin,
      configDir: r.config_dir,
      credentialsPath: r.credentials_path,
      runtimeDir: r.runtime_dir,
      workDir: r.work_dir,
      avatarManagerSlug: r.avatar_manager_slug,
    };
    await setMeta(db, MEDIATOR_PATHS_META_KEY, JSON.stringify(paths));
    return paths;
  } catch {
    // privileged 未宣言のアクション経由では解決を呼べない（キャッシュへ進む）。
  }
  try {
    const cached = JSON.parse(await getMeta(db, MEDIATOR_PATHS_META_KEY)) as Partial<MediatorPaths>;
    if (
      typeof cached.claudeBin === "string" &&
      typeof cached.configDir === "string" &&
      typeof cached.credentialsPath === "string" &&
      typeof cached.runtimeDir === "string" &&
      typeof cached.workDir === "string"
    ) {
      // avatarManagerSlug の無い古いキャッシュは既定値で補う。
      return {
        ...(cached as MediatorPaths),
        avatarManagerSlug:
          typeof cached.avatarManagerSlug === "string" && cached.avatarManagerSlug
            ? cached.avatarManagerSlug
            : DEFAULT_AVATAR_MANAGER_SLUG,
      };
    }
  } catch {
    // キャッシュが無い・壊れている場合はプレースホルダ（従来のパス）を使う。
  }
  return FALLBACK_PATHS;
}

/**
 * slug プレースホルダを含む手順文（取り込み・カテゴリ反映）を、
 * 実際の slug へ差し替えて返す。自アプリの slug は ctx.slug、
 * アバター総合管理の slug は環境変数で上書きできる解決結果を使う。
 */
export async function buildSlugMessage(ctx: Ctx, db: Db, message: string): Promise<string> {
  const paths = await resolveMediatorPaths(ctx, db);
  return applyMediatorSlugs(message, ctx.slug, paths.avatarManagerSlug);
}

// 一括転送（ローカル改善: 上流リポジトリには無い。次回 pull で競合したら
// マージ/破棄を利用者に聞くこと）: 取り込み仲介の手順は「二段構え」。
// まず軽い一覧（listProfileStubs: id・name・updated_at のみ）とキャラ
// チャット側の記録状態（getImportStates）を突き合わせて仲介側で差分を
// 判定し、変更がある場合だけ、その分のIDを指定して exportAllProfiles で
// 全文を取得し importCharactersBulk へ渡す。変更が無ければ全文は一切
// 取得しない（旧方式は変更ゼロでも全件の全文が仲介を往復し、かえって
// 遅かったため二段構えへ改訂した）。画像取得・取り込み・サーバ側の最終
// 差分判定は importCharactersBulk が行う。従来の「1件ずつ読んで1件ずつ
// 書く」手順（exportProfile＋importCharacter の繰り返し）は使わない。
export const IMPORT_MESSAGE = [
"「キャラクターチャット」アプリ（スペース slug: {{self_slug}}）へ、アバター総合管理アプリ（スペース slug: {{avatar_manager_slug}}）の現在のプロファイルを一括で取り込んでください。取り込みは二段構えの一括転送方式です: まず軽い一覧だけで差分を判定し、全文の取得は変わったプロファイルだけに絞ります。1件ずつ exportProfile や importCharacter を呼んではなりません（遅くなるため）。一括取り込みでの画像の取得・保存は、すべてキャラクターチャット側のサーバが行います。手順5では画像をシェルでダウンロードしたり base64 化したりしてはなりません（バイト列を仲介経由で運ぶと途中で切れて画像が壊れるため）。画像が付かなかった場合の付け直しは、手順6（画像の二段目）と手順7（画像の分割転送）の検証つきの経路だけを使うこと。この環境向けの手順はこの文面が正であり、他の画像取得アクションを参照してはならない。",
"",
"手順:",
"1. 軽い一覧の取得: artifact.invoke_action で slug={{avatar_manager_slug}} の listProfileStubs({}) を1回だけ呼び、削除されていない全プロファイルの軽い一覧（各要素は id・name・updated_at のみ）を得る。これが取り込み対象の全件である。",
"2. 記録状態の取得: artifact.invoke_action で slug={{self_slug}} の getImportStates({}) を1回だけ呼び、取り込み済みキャラの記録状態（各要素は source_profile_id・name・source_updated_at。source_updated_at が null のものは未記録＝変更ありとして扱う）を得る。",
"3. 差分判定（仲介側）: 手順1の一覧の各プロファイルについて、次に当てはまるものを「変更あり」とする。(a) source_profile_id がその id と一致する記録が無い。(b) 記録はあるが、記録済み source_updated_at が null、または一覧の updated_at と異なる（文字列として一致しない）。(c) id の記録は無いが、name が既存キャラの name と完全一致する（取り込み元でIDが作り直された付け替えケース）。それ以外（id の記録があり updated_at が一致するもの）は「変更なし」とする。",
"4. 変更が1件も無い場合: 全文は一切取得せず（exportAllProfiles を呼ばず）、手順6・7を飛ばして手順8の結果報告へ進む。ただし getImportStatus の image_failures が空でない場合は、手順6・7（画像の二段目と分割転送）を先に行ってから結果報告へ進む。この場合の件数は 追加0件・更新0件・失敗0件・スキップ=手順1の全件数 とする。",
"5. 変更がある場合だけ全文を取得して取り込む: (a) artifact.invoke_action で slug={{avatar_manager_slug}} の exportAllProfiles({ids: 手順3で変更ありと判定した id の配列}) を1回だけ呼び、変更分の全文を得る。ids を省略して全件取得してはならない。(b) 応答の profiles 配列をそのまま、slug={{self_slug}} の importCharactersBulk({entries: 手順5aの profiles 配列, batch_id: 末尾に示された batch_id の値}) へ1回だけ渡す。entries の各要素は exportAllProfiles のエントリを加工せずそのまま使うこと（id・name・updated_at・profile を欠かさない）。特に profile.images の代表画像オブジェクトに thumb_base64 が含まれている場合は、それも落とさずそのまま渡すこと（サーバ側で画像URLから取得できない時の受け口になるため、欠かすと画像が付かなくなる）。サーバ側でも差分判定を行い、変更なしのものはスキップし、新規・変更されたものだけを取り込む。画像もサーバ側が profile 内の画像参照（images の file/url 等）から直接取得し、完全性チェックを通ったものだけを保存する（壊れた画像は保存せず、既存の正常な画像は消さない）。応答には項目ごとの image_status（updated / unchanged / failed_kept_existing / failed）と image_failed_count が常に含まれる。会話履歴・参加グループは保持され、カテゴリは profile 内の categories（名前パスの配列）に従って割り当て直される（categories が無いプロファイルではカテゴリは変更されない）。",
"6. 画像の二段目（画像が付かなかったキャラがいる場合のみ）: 手順5の importCharactersBulk の応答で image_failed_count が1件以上、または slug={{self_slug}} の getImportStatus({}) が返す image_failures が空でない場合に行う。(a) artifact.invoke_action で slug={{self_slug}} の getImageFetchFailures({}) を呼び、未解消の失敗記録（キャラ・URL・理由コード・詳細）を確認する。(b) 各キャラについて、実ブラウザ等でその画像を取得できたら、slug={{self_slug}} の updateCharacterImage({character_id, image_base64, image_mime}) で付け直す（付け直しが成功すると失敗記録は自動で解消される）。(c) 取得できなかった場合は、slug={{self_slug}} の reportImageFetchFailure({character_id, note: 取得できなかった理由}) を呼び、理由を失敗記録へ追記する。",
"7. 画像の分割転送（二段目でも付け直せなかった画像がある場合）: 画像のバイト列を検証つきで分割転送する。(a) slug={{self_slug}} の beginImageUpload({character_id, total_chars, total_sha256, chunk_count, mime}) を呼ぶ（total_chars・total_sha256・chunk_count・mime は送り手側の画像情報に従う）。already_current=true が返れば、その画像は現在の画像と同一であり完了としてよい（ステージングは作られない）。(b) upload_id が返れば、送り手（アバター総合管理）の getProfileImageChunk で1チャンクずつ取得し、slug={{self_slug}} の appendImageChunk({upload_id, index, data, chunk_sha256}) へ渡す。mismatch=true が返れば、そのチャンクだけを取得し直して再送する（最大3回まで）。(c) 全チャンクを送り終えたら slug={{self_slug}} の commitImageUpload({upload_id}) を呼ぶ。画像が完了とみなせるのは、commit の image_status が updated の時、または begin が already_current を返した時だけである（importCharactersBulk の failed_kept_existing は完了とみなさない）。",
"8. 結果報告（必須）: slug={{self_slug}} の reportImportResult({ok, note}) を必ず呼んでから終了する。件数は次の合計で数える: 追加・更新・失敗は importCharactersBulk の応答（added・updated・failed）の件数、スキップは importCharactersBulk の skipped に手順3で変更なしと判定した件数を加えたもの（手順4の場合は 追加0・更新0・失敗0・スキップ=全件数）。note には追加・更新・スキップの件数を必ず含めること（例: 「追加 2件・更新 3件・スキップ 17件」）。failed が1件以上ある場合は、その名前と理由（results の reason）も note に含める。あわせて、importCharactersBulk の results のうち追加・更新された項目で image_status が updated でないものがあれば、その件数と名前も note に含めること（failed_kept_existing を「更新成功」の報告に紛れさせない）。failed が0件なら ok=true、1件以上あれば ok=false とする。あわせて、手順1の全件数と、追加・更新・スキップ・失敗の内訳を短く報告する。",
].join("\n");

/**
 * 仲介タスクを起動する。失敗してもリクエスト自体は成立させる（チャット合図が代替経路）。
 * opts.force（pending 見張りの叩き直し用）: 通常キックの30秒スロットルを迂回し、
 * dedupeKey も呼び出し側指定の専用キーにする。通常キックと同じ dedupeKey だと、
 * 起動済みのまま動いていない仲介タスクに重複排除で潰されて叩き直しにならない
 * ことがあるため（pending 放置の実因のひとつ）。
 */
export async function kickMediator(ctx: Ctx, db: Db, hintRequestId: number, opts?: { force?: boolean; dedupeKey?: string }) {
try {
if (!opts?.force) {
const last = Number((await getMeta(db, "last_kick_at")) || "0");
if (Date.now() - last < 30_000) return;
}
await setMeta(db, "last_kick_at", String(Date.now()));
const paths = await resolveMediatorPaths(ctx, db);
await ctx.agent.spawnTask(
`${buildMediatorMessage(paths, ctx.slug)}\n\n（今回の合図のリクエストID: ${hintRequestId}。getWorkItems が返す pending は全て処理し、getReviewWorkItems が返す pending レビューも全て処理してください。リクエストIDが0の場合は、レビューの見直しだけが合図の対象です）`,
{ dedupeKey: opts?.dedupeKey ?? "chara-mediator"},
);
} catch {
/* 仲介が起動できなくても、リクエストは pending として残る */
}
}
