# Quota Glance

Quota Glanceは、Codexの利用状況を小さな常駐ウィンドウで確認できる、Windows向けの非公式フリーソフトです。5時間枠と週間枠を同時に表示し、Codexがアイドル中でもアカウントの残量を取得します。

> Quota GlanceはVOLCANEが独立して開発した非公式ツールです。OpenAIによる提供、承認、後援を受けた製品ではありません。

## 主な機能

- 残高・残りクレジット
- 5時間利用上限の残り割合と状態色（緑・黄・赤）
- 週間利用上限の残り割合と状態色（緑・黄・赤）
- 各制限枠のリセット日時（日本時間）と残り時間
- 確定リセット告知の予定・実施中・実施済み表示（予測は行いません）
- Windows通知、設定可能な事前通知（既定30分・10分前）、予定変更・実施済み通知
- 制限解除時の緑の発光演出と、リセット予定のWindows通知表示時の黄色の発光演出（下から上へ2回通過。クレジット増加時は演出しません）
- 指定のMP3による通知音（Windows標準音とは重ねず、同時通知でも音を重ねません）
- 日本語・英語の表示切替と設定保存
- ファイル変更監視と1〜60秒で変更できるリアルタイム自動更新（既定5秒）
- 常に手前に表示
- 残高と各利用枠を要約するミニマムモード。下部に5時間枠（時間:分）・週間枠（日数）の大きなカウントダウンを表示し、週間の日数の横に日本時間・24時間制のリセット時刻を表示します。リセット予定がなければ上に詰め、ウィンドウは残クレジットまで高さを縮小できます。
- 通常ウィンドウの既定サイズは372×800。設定全体は折り畳み可能で、展開時は画面内で必要な高さまで拡大
- リセットスケジュールは週間情報とは独立したカードに表示。告知がない場合はカードを表示しません
- 閉じる・最小化でタスクトレイに常駐
- 使用率に応じたトレイインジケータ
- 二重起動防止と既存ウィンドウの再表示

同じ通常リセットの時刻到達と、その後の100%回復は一回のWindows通知として扱います。発光演出は初回読み込みや同じ値の再取得では再生せず、通常・ミニマム表示に対応します。Windowsのモーション軽減設定では短いフェードに切り替わります。

## 対応環境

- Windows 10またはWindows 11（64ビット）
- CodexデスクトップアプリまたはCodex CLIを利用し、ローカルセッションが保存されている環境

## 使い方

1. [GitHub Releases](https://github.com/VolcaneGD/quota-glance/releases/latest)から`Quota-Glance-Windows-x64.exe`をダウンロードします。
2. 任意の場所から実行します。インストールは不要です。
3. 右上の`EN`または`JA`で表示言語を切り替えます。
4. `更新頻度`スライダーで自動更新を1〜60秒に調整できます。
5. 閉じるボタンまたは最小化ボタンで通知領域に格納します。
6. 通知領域のインジケータをクリックすると再表示されます。

完全に終了する場合は、通知領域のインジケータを右クリックして`終了`または`Quit`を選択してください。

## データ取得と制約

Quota Glance自身は認証トークンやAPIキーを読みません。インストール済みのCodex CLIまたはCodexデスクトップ付属のapp-serverを起動し、公式の読み取り専用RPC `account/rateLimits/read` で残量を取得します。認証はCodex自身が既存のログイン情報で処理します。チャットや推論リクエストは開始しません。テレメトリー、広告、解析機能はありません。

アカウント取得は最短15秒間隔（更新頻度が15秒より長い場合はその間隔）で行い、Codexでのチャット操作を必要としません。取得に失敗した場合は最後の有効な値を保持し、60秒後以降に再試行します。通信・認証に問題がある場合や対応app-serverが見つからない場合は、`%CODEX_HOME%\sessions`（未設定時は`%USERPROFILE%\.codex\sessions`）などのローカル記録を併用します。各項目の最新の観測値を採用し、リセット時刻だけを根拠に100%へ書き換えることはありません。Codexや取得形式の変更、通信障害により更新できない場合があります。

通常リセット時刻と告知の事前通知は、Codexの操作とは独立した1秒間隔の通知タイマーで判定します。遅いWindows通知処理には最新の情報だけを引き継ぎ、古い更新を大量にキューへ積み上げません。告知取得中でもタイマーは動作します。スリープ中・PCの電源が切れている間は実行できず、Windowsの通知設定・応答不可によって表示や音が抑制される場合があります。

### 確定リセット告知とWindows通知

公開JSON、OpenAI公式ステータスRSS、[OpenTheRankのCodex Reset Tracker](https://opentherank.com/codex-reset/)を60秒ごとに確認します。OpenTheRankに掲載された予告は参考情報として表示します。GoogleアラートRSSは補助検知用であり、検索結果の本文だけで「確定」と判定しません。任意のX APIを設定すると、自分のトークンで監視対象アカウントの原文と作者を確認できます（X側の料金が発生する場合があります）。トークンはWindowsで暗号化し、X API以外には送信しません。

直近3日以内の投稿だけを採用します。信頼できる原典で、リセット実施と対象範囲が明記され、推測表現を含まない場合に確定とします。予定は時刻・時間範囲・日付表現が必要です。時刻のない表現やタイムゾーン不明の時刻から予定時刻を推測しません。明示時刻はJST、相対時間は範囲で表示します。予定時刻を過ぎても実施済みとは自動判定しません。

通知は既定で確定告知のみです。「告知・Windows通知」を開くと検知時、事前通知の分数、実施済み・ローカル回復、参考情報の通知を設定できます。参考情報を通知するには「確定告知のみ」を解除し、「参考情報も通知」を有効にします。Windowsの通知テストもできます。通知をクリックするとアプリを開きます。同じ告知・通知種別は再起動しても繰り返し通知しません。設定・履歴は端末内に保存します。

5時間枠と週間枠の通知はそれぞれ有効・無効を切り替えられます。通常のリセット時刻到達とアカウント情報での回復通知も個別設定に従います。時刻到達の通知は実際の利用枠回復を断定しません。告知に対象枠が書かれていない場合は共通告知として扱い、どちらかの枠が有効なら一度通知します。両方が無効なら告知通知も送りません。通常時刻はアプリが事前に記録した予定に限り、10分以上遅れて起動した場合は過去の時刻到達通知を出しません。

告知がない場合はカードを表示しません。カードは最初の取得から48時間で閉じます。予定カードは取得時点の残り100%だけでは閉じず、実施中・実施済みのカードも週間枠の回復確定後に閉じます。個人の利用枠の回復は、OpenAI全体のリセット完了の証拠にはしません。

公開フィード（schema v3）には原典URL、作者、公開・検知日時、対象範囲、状態、時刻・範囲、確定度と改訂情報を含めます。投稿全文、画像、返信、RSS URL、APIトークンは公開しません。監視対象は `src/announcement-sources.json` で外部化しています。公式ステータスRSSと任意のX APIを監視し、Googleアラートに公式ページが含まれた場合は原典の本文・公開日を確認します。Help Center・ブログの監視ページは `officialPages` に追加できます。公式コミュニティの一般ユーザー投稿は自動で公式扱いにしません。Discord/Webhookは今回のWindows通知版には含みません。

GoogleアラートやGitHub Actionsには配信・実行の遅延があります。告知が出た瞬間の検知は保証できません。

フィードを運用する開発者は、リポジトリの`GOOGLE_ALERT_RSS_URL` Actions secretを設定してください。RSS URLはGitHub Actions内でのみ使用し、生成される公開フィードには含まれません。

### Dot向け利用枠回復イベント

5時間枠・週間枠ごとに、同一アカウントで消費を確認した後、公式の `account/rateLimits/read` の codex 枠で使用率が厳密に0の応答が30秒以上にわたり連続した場合に回復を確定します。Windowsの回復通知、発光、Dot配信はこの判定を共用します。表示用のローカル記録では確定しません。取得失敗、対象の欠損、90秒を超える取得間隔、再起動で確認をやり直します。同一枠で確定後15分以内に始まった再回復は反映中の揺れとしてまとめます。アカウントを識別できない場合や、確認前に再び消費した場合は回復通知が出ません。通常の時刻到達通知は別に動作します。初回の100%、キャッシュ、予告、時刻の経過、取得失敗だけでは送信しません。Windows通知と音は個別に設定できます。

1. 通知専用の非公開GitHubリポジトリを用意し、WindowsでGitHub CLI（`gh`）にログインします。専用リポジトリでブランチとPRを作成できるアカウントを使用してください。
2. 個人Dotの会話で、そのリポジトリの新規PRを受けるGitHubイベントタスクを作成します。DotのActivityに登録されたことを確認し、PR本文の `eventId`、`window`、`observedAt` を受信した後の動作をDot側で指定します。
3. 通常表示の「設定」→「Dotへの外部配信」を開きます。非公開GitHubリポジトリを owner/repository 形式で入力し、「回復イベントを送信」をオンにします。オフにする場合も同じチェックを外します。変更はすぐに反映され、次回起動時にも保持されます。初回はオフです。以前の起動ファイルで有効にしていた配信先と状態は初回に引き継ぎます。

各イベントのPR本文はイベントID、枠（`fiveHour` / `weekly`）、回復を確認したUTC時刻のJSONです。同じIDには同じブランチを使い、再送時は終了済みを含む既存PRの内容を確認します。GitHubの受領後はDot側のタスクが処理を担当します。配信先の変更または無効化時には、以前の未送信イベントを取り消します。PRとブランチは専用リポジトリに残ります。

## Windowsの警告について

現在の配布版はコード署名されていません。Windows SmartScreenが警告を表示する場合があります。配布ページに掲載されたSHA-256チェックサムとダウンロードファイルの値を照合してください。

## 開発

```powershell
npm.cmd install
npm.cmd test
npm.cmd start
```

公開用実行ファイルとチェックサムを生成する場合：

```powershell
npm.cmd run release
```

## ライセンス

[MIT License](LICENSE) © 2026 VOLCANE

プライバシーについては[PRIVACY.md](PRIVACY.md)、商標と非公式ツールの表示については[NOTICE.md](NOTICE.md)を参照してください。

---

## English

Quota Glance is an unofficial freeware utility for Windows that displays Codex account usage in a compact always-available window, including while Codex is idle.

It shows the remaining credit balance, five-hour and weekly usage windows, separate reset times, and countdowns. When a qualifying public announcement is available, it can also show a reset advisory card. The interface and tray menu can be switched between Japanese and English. Quota Glance does not read authentication tokens or use analytics.

The installed Codex CLI or desktop-bundled app-server handles existing authentication and serves the documented read-only `account/rateLimits/read` RPC. No conversations or inference turns are started. Account polling runs at most once every 15 seconds, or at the selected refresh interval if longer. Failures retain real observations and back off for 60 seconds. Local session records remain a fallback; reset times alone never fabricate a 100% balance. An independent one-second notification clock handles regular deadlines and cached announcement reminders, even while account/feed requests are pending. Windows notification settings and sleep/power state still apply.

Reset Announcement Watcher checks the public schema-v3 feed and official status RSS every 60 seconds. Google Alerts is a supplementary sensor and cannot independently confirm a reset. An optional user-owned X API token allows direct verification of configured accounts. Only posts published in the preceding three days are accepted. Explicit dates and timezones are preserved; relative times remain windows, and unspecified times are never predicted. Scheduled, active, completed, official incomplete and secondary information are distinguished.

Native Windows notifications default to confirmed announcements only. Detection, configurable 30/10-minute reminders, revisions, completion and local quota recovery are supported, with persistent deduplication. Local recovery is not proof of a global reset. Cards expire 48 hours after first acquisition; scheduled cards are not dismissed just because the quota was already full. Active/completed cards close on confirmed weekly recovery. No card appears without an announcement. Public metadata includes source, author, publication/detection times and classification, but never full post text, media, tokens or the private Alerts URL. Delivery depends on source and scheduler latency. Discord/Webhook delivery is not included in this release.

Quota Glance is independently developed by VOLCANE. It is not provided, endorsed, sponsored, or supported by OpenAI. See [PRIVACY.md](PRIVACY.md), [NOTICE.md](NOTICE.md), and [LICENSE](LICENSE) for details.

After observed use, each window requires consecutive exact zero usage readings from the same Codex account and codex bucket spanning at least 30 seconds. Cached or local display data cannot confirm recovery. Failed or missing readings, gaps over 90 seconds and restarts interrupt confirmation. Recoveries starting within 15 minutes of confirmation are merged per window. Unidentified accounts or renewed usage before confirmation can prevent notification. Regular deadline alerts remain independent.

Optional recovery delivery uses a dedicated private GitHub repository and is disabled by default. Configure a GitHub PR event task in your personal dot, enter owner/repository under Settings → External delivery to Dot, and turn on Send quota recovery events. Changes apply immediately and persist across restarts. The GitHub CLI must be authenticated. Each recovery creates one PR containing the event ID, quota window and UTC observation time.

Download the latest Windows build from [GitHub Releases](https://github.com/VolcaneGD/quota-glance/releases/latest).
