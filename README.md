# Error 404 — LeetCode Team Tracker

A private, read-only dashboard for the four team profiles. It reads public profile totals and recent accepted submissions from LeetCode's GraphQL interface. The app does not ask for LeetCode credentials and does not store data.

## Run privately on your computer

1. Install Node.js 20 or newer.
2. Open a terminal in this folder and run `node server.js`.
3. Open `http://127.0.0.1:4173` on that computer.

The server binds to `127.0.0.1` by default, so it is accessible only on the same computer. `PORT` and `HOST` can be set for a private server, for example `PORT=4173 HOST=0.0.0.0 node server.js` on a private network.

## Keep a deployed copy private

Deploy the Node app only to infrastructure you control, then put it behind your organization's VPN, private network, or an identity-aware access gateway. Do not publish the raw app on a public URL: this app has no built-in login. The browser page calls only the app's `/api/team` endpoint; the server makes the LeetCode requests.

## Data and refresh behavior

- Unique solved total comes from LeetCode's `submitStats.acSubmissionNum` All count.
- Today means the Asia/Kolkata calendar day. Recent accepted submissions are deduplicated by problem and converted to problem numbers through LeetCode's question endpoint. No problem names are shown.
- The page refreshes every five minutes, and the Refresh button runs it immediately.
- LeetCode's public recent accepted submission query currently returns at most 20 items. When all 20 are from today, the app cannot prove that it has the complete day's list, so it shows today's count/list as unavailable instead of presenting a potentially incomplete value as exact.
- If a profile is missing, private, or temporarily unreachable, that member displays an error. Team totals are shown only when all four individual totals are available.
- This uses LeetCode's undocumented public GraphQL interface; LeetCode can change or rate-limit it. If that happens, the dashboard shows unavailable data rather than sample values.
