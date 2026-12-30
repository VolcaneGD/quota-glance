# プライバシーポリシー / Privacy Policy

最終更新日: 2026年12月5日

## 日本語

Quota Glanceは、利用者の個人情報・利用統計を開発者へ送信しません。広告、テレメトリー、クラッシュレポート、アクセス解析機能はありません。任意で登録するX APIトークンはWindowsで暗号化して端末内に保存し、X APIへの認証にだけ送信します。

本ソフトウェアは、利用状況を表示するため、利用者の端末内にあるCodexのローカルセッションファイルを読み取ります。読み取った内容から利用上限、リセット日時、クレジット状態に関する`rate_limits`情報だけを抽出し、端末内の画面とタスクトレイに表示します。セッション本文、プロンプト、回答、認証トークン、APIキーを外部へ送信することはありません。

アイドル中の残量取得には、インストール済みCodexのapp-serverを利用します。Codex自身が既存のログイン情報でOpenAIに認証し、読み取り専用のアカウント残量を取得します。Quota Glance自身は認証情報を読み取り・複製・保存せず、チャット本文や推論リクエストを送信しません。OpenAIにはCodexによる通常の認証・接続情報が届きます。取得した残量は端末内でのみ使用します。

ウィンドウ・表示設定、告知キャッシュ、通知設定と重複防止履歴は端末内に保存します。公開JSON・公式ステータスRSSを取得し、任意のX API設定時はX APIに接続します。配信元には通常の接続情報（IPアドレスなど）が届きますが、Codexセッション本文・利用量・端末識別子は送信しません。公開フィードには原典URL・作者・公開日時・対象・予定時刻などの構造化メタデータを含みます。投稿全文・画像・返信・APIトークン・Googleアラートの非公開RSS URLは公開しません。

OpenTheRankの公開リセット予告ページも取得します。この取得にはアカウント情報や利用量を含めません。

回復判定では `account/read` で取得したメールアドレス、利用プラン、取得可能なワークスペース等の情報を端末内で照合します。識別用にランダムな値とそれを使ったハッシュ、各枠の判定状態・観測時刻・回復確定時刻を端末内に保存します。照合に使ったメールアドレスやワークスペース名は保存・外部配信しません。外部配信は既定でオフで、送信先は設定されていません。任意でGitHub配信を有効にすると、利用者が指定した非公開リポジトリにGitHub CLIの既存認証でブランチとPRを作成します。GitHubには通常の投稿者情報も記録されます。回復イベントとしては、イベントID、枠の種別、回復の観測時刻（UTC）だけを送信し、未確認の配信は再試行のため端末内に保存します。

## English

Quota Glance sends no personal information or usage analytics to its publisher. It contains no advertising, telemetry, crash reporting, or analytics. An optional user-owned X API token is stored locally with Windows encryption and sent only to X API for authentication.

To display usage information, the software reads Codex session files stored locally on the user's device. It extracts only `rate_limits` information related to usage limits, reset times, and credit status for local display in the window and system tray. It does not transmit session content, prompts, responses, authentication tokens, or API keys.

Idle polling uses the installed Codex app-server. Codex authenticates with OpenAI using its existing login and retrieves read-only account quota data. Quota Glance does not read, copy or store those credentials, start conversations, or send inference requests. OpenAI receives Codex's ordinary authentication and connection information; retrieved usage values remain on the device.

Window preferences, announcement cache, notification settings and deduplication history remain on the device. The app retrieves a public JSON feed and official status RSS, and optionally connects to X API. Hosts receive ordinary connection data such as an IP address, but no Codex session content, usage values or device identifiers. Public schema-v3 metadata includes source URL, author, publication time, scope and announced timing. Full text, media, replies, tokens and private Alerts URLs are never published.

The app also retrieves the public OpenTheRank reset tracker without sending account or usage data.

Recovery detection compares email, plan and available workspace information from `account/read` locally. It stores a random salt, a salted account hash and per-window status, observation and confirmation times on the device. It does not persist or forward the email or workspace name used for comparison. External delivery is off by default and no destination is configured. If enabled, the app uses the authenticated GitHub CLI to create a branch and PR in the selected private repository. The event contains only the event ID, quota window and UTC recovery observation time. GitHub also records its usual author and connection metadata. Unacknowledged events are stored locally for retry.

Publisher: VOLCANE

Website: https://volcane.pages.dev/
