# Changelog

## 1.5.11 - 2027-01-01

- Recover original X post timestamps from post IDs for secondary feeds instead of treating RSS indexing times as publication dates.
- Suppress stale reset previews after confirmed quota recovery, including across application restarts. Do not alert on unclassified events; preserve new announcements and explicit future deadlines.

## 1.5.10 - 2026-12-30

- Confirm five-hour and weekly recovery independently over at least 30 seconds of consecutive full readings from the same Codex account. Ignore transient full values, cached observations and local logs for recovery alerts.
- Use the same confirmation for Windows notifications, sound, glow, announcement cards and Dot delivery. Group repeated recoveries within 15 minutes per window while keeping deadline alerts independent.

## 1.5.9 - 2026-12-05

- Optionally send confirmed five-hour and weekly quota recoveries to a personal Dot through a private GitHub repository. Each event contains its ID, quota window, and UTC observation time. Retries reuse the same event ID.
- Turn external delivery on or off in Settings without restarting. The app saves the choice and repository locally. External delivery starts off for new users.

## 1.5.8 - 2026-12-02

- Fetch Codex reset previews from OpenTheRank as secondary information. Keep the original post link, merge duplicate announcements with official evidence, and display approximate timing without scheduling reminders for an exact time.
- Save and restore separate window sizes and positions for normal and minimum modes. Startup and reset-feed refreshes no longer expand the window.

## 1.5.7 - 2026-10-16

- Show the weekly reset time beside the minimum-mode day countdown in smaller 24-hour `(HH:MM)` text, using Japan time and hiding unknown times.
- Allow minimum-mode windows to shrink to 124px high, leaving the header, system metrics and credit balance visible.

## 1.5.6 - 2026-10-15

- Add large reset countdowns at the bottom of minimum mode: 5-hour hours:minutes on the left and weekly days on the right, with bilingual labels.
- Update countdowns every second; round partial minutes/days up, show zero after the deadline, and keep unknown reset times unavailable without inferring quota recovery.
- Keep a compact gap below the reset announcement and move the countdowns up when no announcement is displayed.
- Increase the minimum-mode window height to fit the countdowns; preserve the narrow 292px layout.

## 1.5.5 - 2026-10-04

- Replace the Windows default notification sound with the user-supplied MP3; play once after toast acceptance, including while the main window is hidden.
- Repeat both green recovery and yellow scheduled-reset glow sweeps twice without delay (0.8 seconds each); reduced-motion fades also repeat twice (0.3 seconds each).

- Poll the installed Codex app-server's read-only account/rateLimits/read RPC without starting chats, so idle quota changes can be observed independently of session writes.
- Preserve local-record fallback and last valid field values; never infer 100% from a deadline alone.
- Run the notification clock independently of account/feed network requests, refresh after resume, and coalesce slow Windows notification updates instead of accumulating stale snapshots.
- Verify cached schedule reminders and regular deadlines while Codex is idle, including duplicate suppression after recovery.

## 1.5.4 - 2026-10-04

- Remove the credit-increase glow effect entirely, preventing delayed wallet balances from producing false recovery effects.
- Keep green sweeps exclusively for 5-hour/weekly quota recovery to 100%, and yellow sweeps for scheduled-reset notifications.

## 1.5.3 - 2026-10-04

- Ignore non-Codex rate-limit buckets so premium records cannot erase the 5-hour/weekly quota or replace the Codex credit balance.
- Preserve each quota window's last valid observation independently through partial records and startup scans, with per-field timestamps across session files.
- Treat missing numeric values as unknown rather than a false zero balance or 100% recovery.

## 1.5.2 - 2026-10-04

- Deduplicate regular reset-time and subsequent quota recovery notifications per window, including across restarts.
- Add a single window-wide green glow sweep when the 5-hour/weekly quota recovers to 100% or the credit balance increases.
- Play the yellow variant when Windows accepts a scheduled-reset notification (detection, reminder or schedule revision), not completion/recovery notifications.
- Merge simultaneous recovery effects, retain baselines through missing data, and respect reduced-motion preferences.
- Add interactive synthetic preview controls for both quota windows and credit increases.

## 1.5.1 - 2026-10-03

- Persist local quota observations so 5-hour/weekly recovery can be detected across restarts.
- Retry rejected Windows recovery/reset-time notifications for up to ten minutes without losing the pending transition.
- Preserve the previous reset deadline when the next cycle arrives; capture usage snapshots before queued notification processing and explicitly request notification sound.

## 1.5.0 - 2026-10-03

- Replaced reset predictions with structured reset announcements (schema v3).
- Distinguished confirmed, official incomplete and secondary information; RSS snippets alone never confirm a reset.
- Added direct official status monitoring, configurable source accounts, explicit timezone/date parsing and relative time windows.
- Added native Windows notifications for detection, configurable 30/10-minute reminders, completion, revisions and local quota recovery.
- Persisted notification history to prevent duplicate delivery after restart.
- Added independent 5-hour/weekly notification switches and recorded regular-reset-time notifications.
- Added bilingual announcement cards and collapsible notification settings in the existing compact UI.
- Kept local quota recovery separate from global announcements; retained the 48-hour card expiry.

## 1.4.6 - 2026-09-01

- Made Google Alerts RSS the default reset-advisory source.
- Added optional encrypted local storage for a user-owned X API Bearer Token.

## 1.4.5 - 2026-09-01

- Made the reset-advisory feed publish only eligible X Post IDs and Quota Glance detection times.
- Removed post text, media, author data, post timestamps, and classification details from the public feed and alert card.

## 1.4.2 - 2026-08-06

- Kept the last successfully collected system metric when a later sample is unavailable.
- Switched CPU and memory collection to independent Windows CIM queries, so one failed metric does not discard the other.

## 1.4.1 - 2026-08-06

- Fixed the opacity range slider so its track fill always follows its own thumb.
- Kept GPU, CPU, MEM, and TEMP visible in minimum mode.
- Increased the compact window height so all remaining-quota cards stay visible.

## 1.4.0 - 2026-08-06

- Added compact GPU, CPU, memory, and NVIDIA temperature monitoring.
- Added color-coded metric values and `--` unavailable states.
- Added a 40–100% window opacity setting and persistent window preferences.
- Reduced Compact View type and padding.

## 1.3.0 - 2026-08-03

- Changed five-hour and weekly cards to show remaining percentage rather than used percentage.
- Added remaining-capacity colors: green at 50% or more, yellow from 31% to 49%, and red at 30% or less.
- Added a saved minimum mode that condenses the balance and both remaining-capacity cards into a small window.

## 1.2.0 - 2026-08-01

- Added a saved 1–60 second refresh interval slider, defaulting to 5 seconds.
- The latest-fetch label now reflects each actual local scan instead of the timestamp embedded in the source record.
- Reduced file-change debounce latency and immediately refreshes after changing the interval.
- Replaced the runtime tray SVG with opaque, high-contrast Windows tray PNG assets.

## 1.1.0 - 2026-07-31

- Added simultaneous display of the Codex five-hour and weekly usage windows.
- Added separate reset times and countdowns for both usage windows.
- Detects each window by its recorded duration, preserving compatibility with older weekly-only session data.
- Updated the tray indicator and tooltip to include the five-hour window when available.

## 1.0.0 - 2026-07-31

- Initial public release of Quota Glance.
- Added local Codex credit balance and weekly usage display.
- Added next reset time and countdown in Japan Standard Time.
- Added Japanese and English UI switching with saved preference.
- Added always-on-top mode, tray residency, and usage indicator.
- Added local-only data access with no telemetry or network transmission.
