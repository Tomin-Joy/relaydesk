# RelayDesk

RelayDesk is a small, secured chat web app between **you** and **your Claude Code sessions**. You tell Claude to do
a task and leave. When Claude needs a decision, it posts a question with option buttons into RelayDesk, your phone
gets a notification, you tap an answer (or type one), and Claude's waiting call returns with it. Claude also posts
progress updates and results there, and reads instructions you leave for it. Every session has its own thread,
like a remote control for your sessions.

- **Stack:** Next.js 16 (App Router, TypeScript), Postgres (Neon / Vercel Postgres / Render Postgres in production;
  an embedded Postgres, PGlite, locally), Web Push (VAPID) plus optional ntfy for notifications, installable PWA.
- **Hosting:** built for Vercel (recommended) or Render. Also runs on this PC for local use.
- **Security:** one password (scrypt-hashed), server-side sessions in HttpOnly/Secure cookies, login rate
  limiting, bearer token for Claude (only its hash is stored), origin check on every browser write, strict
  content-security policy and security headers, nothing third-party in the page.
- **Claude's side:** no CLI install and no MCP server needed. A Claude Code *skill* (installed by the setup
  script) carries a zero-dependency Node script that calls the app's HTTP API.

Plan and decisions: `C:\Users\290553\OneDrive - UST\Documents\Aidlc\Claude test\artifacts\plans\2026-11-30-relaydesk-implementation-plan.md`

## How it works

```
 Claude Code session ──relay.mjs (HTTPS, bearer token)──► RelayDesk API ──► Postgres
        ▲    "ask" / "post" / "inbox" / "wait"                │
        │                                                    ├──► Web Push ──► your phone (PWA)
        └──── answer / instruction (long-poll returns) ◄──────┤
                                                             └──► ntfy (optional) ──► ntfy app
 You (phone / PC browser) ◄── live updates (server-sent events) ── RelayDesk web UI
```

1. A session runs `relay.mjs new --title "..."` and gets a thread.
2. `relay.mjs ask --thread 3 --question "..." --option A --option B --wait forever` stores the question, notifies
   your phone, and blocks until you answer. Waits are chained 50-second long-polls, so they fit serverless limits.
3. You open the notification, tap an option (on Android you can tap it right on the notification), or type.
4. The waiting call returns `{"status":"answered","answer":{"choice":"A"}}` and Claude continues.
5. `relay.mjs post --thread 3 --body "..."` posts updates; `relay.mjs inbox --thread 3` reads what you wrote.

## Setup on this PC (once)

Needs Node.js 22.13 or newer (you have Node 26).

```powershell
powershell -ExecutionPolicy Bypass -File "C:\Users\290553\OneDrive - UST\Documents\Aidlc\relaydesk\scripts\setup.ps1"
```

The script installs the pinned packages, creates `%USERPROFILE%\.relaydesk` (local database and the agent
credentials; outside OneDrive on purpose), installs the Claude skill to `%USERPROFILE%\.claude\skills\relaydesk`
and prints a diagnostics report.

### Run it locally

Double-click **`Start RelayDesk.cmd`** in this folder, or:

```powershell
powershell -ExecutionPolicy Bypass -File "C:\Users\290553\OneDrive - UST\Documents\Aidlc\relaydesk\scripts\run.ps1"
```

Open http://localhost:3000/setup, choose a password, and copy the **agent token** shown once. Store it for Claude
with the command the page shows (it writes `%USERPROFILE%\.relaydesk\config.json`):

```powershell
node "$env:USERPROFILE\.claude\skills\relaydesk\scripts\relay.mjs" config --url "http://localhost:3000" --token "rd_..."
```

Locally the database is an embedded Postgres in `%USERPROFILE%\.relaydesk\data\pglite`. `-Lan` makes the server
listen on your Wi-Fi too (`run.ps1 -Lan`, then `http://<PC IP>:3000` on the phone). Push notifications need https,
so over plain http use ntfy (below).

## Deploy to Vercel (recommended)

Vercel gives you https, a public URL, no server to keep awake, and a free Postgres through its marketplace.

1. **Put the project on GitHub.** In this folder: `git init`, commit, create a repository on GitHub and push.
   (Vercel can also deploy from the `vercel` CLI without GitHub.)
2. **Import it in Vercel** (vercel.com, *Add New* → *Project*). Framework preset: Next.js. Keep the defaults.
3. **Add a database:** in the project, *Storage* → *Create Database* → **Neon** (Postgres, free tier) → connect it
   to the project. This sets `DATABASE_URL` for you. (Any Postgres works: paste its connection string as
   `DATABASE_URL` instead.)
4. **Add the setup secret:** *Settings* → *Environment Variables* → `RELAYDESK_SETUP_SECRET` = a long random
   string, e.g. the output of
   `node -e "console.log(require('crypto').randomBytes(24).toString('base64url'))"`.
   Optional: `RELAYDESK_PUBLIC_URL` = `https://<your-app>.vercel.app` (used for links in ntfy messages;
   detected automatically otherwise).
5. **Deploy** (redeploy after adding the variables). The database schema is created on first request.
6. Open `https://<your-app>.vercel.app/setup`, enter the setup secret and your password. Copy the agent token and
   run the `relay.mjs config --url https://<your-app>.vercel.app --token ...` command on your PC.
7. On the phone: open the URL, sign in, **add to Home Screen**, open it from there, then *Settings* →
   *Enable push notifications* → *Send a test*.

Notes: the free Hobby plan is for personal, non-commercial use. The app keeps every request under 60 seconds
(the limit on every Vercel plan); the browser and the relay script reconnect transparently. Neon's free database
suspends when idle and wakes in well under a second.

## Deploy to Render (alternative)

Render runs the app as an ordinary Node web service. The free tier sleeps after 15 minutes of inactivity and
takes about a minute to wake, which delays the first notification; the paid tier does not sleep.

1. Create a **Postgres** database on Render (or use Neon) and copy its connection string.
2. *New* → *Web Service* from your GitHub repository. Build command `npm ci && npm run build`, start command
   `npm start`. Node version is taken from `package.json` (`>=22.13`).
3. Environment variables: `DATABASE_URL`, `RELAYDESK_SETUP_SECRET`; for Render's own Postgres set
   `DATABASE_SSL=no-verify` when the internal connection string is used.
4. Then the same `/setup` → token → `relay.mjs config` steps as above.

## Phone setup and notifications

- **Install as an app:** Android Chrome: menu → *Add to Home screen*. iPhone Safari: Share → *Add to Home Screen*.
  Push on iPhone only works from the Home Screen app (iOS 16.4+), never from a Safari tab.
- **Push notifications:** *Settings* → *Enable push notifications* on each device. Questions arrive as
  high-priority notifications with up to three option buttons (Android); tapping a button answers without
  opening the app. The VAPID keys are generated once and stored in the database (or set `VAPID_PUBLIC_KEY`,
  `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` in the environment).
- **ntfy (fallback that works without https):** install the ntfy app (Android / iOS), press *Generate* in
  Settings to get a random topic, save, subscribe to the same topic in the ntfy app. Use a self-hosted ntfy
  server or a protected topic with an access token if you prefer not to use the public ntfy.sh.
- **What gets notified:** questions always (unless switched off), updates optionally. Claude can post quiet
  progress notes (`--quiet`) that do not buzz the phone.

## How Claude uses it

The skill at `%USERPROFILE%\.claude\skills\relaydesk\SKILL.md` (source: `skill/` in this repo) tells every
Claude Code session when and how to use RelayDesk: open a thread per session, ask questions with options and wait,
post milestone updates, read the inbox before finishing. The relay script:

```powershell
node "$env:USERPROFILE\.claude\skills\relaydesk\scripts\relay.mjs" <command> [flags]
```

| Command | Purpose |
|---|---|
| `config --url --token` | store credentials in `%USERPROFILE%\.relaydesk\config.json` |
| `ping` | check connection and token |
| `threads [--all] [--unread]` | list threads with pending / unread counters |
| `new --title [--message]` | open a thread |
| `post --thread --body [--quiet]` | post an update (markdown: bold, code, lists, fences) |
| `ask --thread --question [--option ...] [--no-text] [--context] [--expires-in s] [--wait s\|forever]` | ask and optionally wait |
| `wait --request [--timeout s]` | resume waiting for an answer |
| `inbox --thread [--wait s] [--no-ack]` | read your messages |
| `cancel --request [--reason]` | withdraw a question |
| `show --thread` | thread summary, recent messages, open questions |

Exit codes: 0 answered / ok, 2 still pending after the timeout, 3 cancelled or expired, 1 error. Environment
variables `RELAYDESK_URL` and `RELAYDESK_TOKEN` override the config file.

A good line for your own `CLAUDE.md`: *"When I say I am leaving, or a task will take long, use the relaydesk skill:
open a thread, ask me there when you need a decision, and post a summary when you finish."*

### HTTP API (what the script calls)

All agent routes need `Authorization: Bearer <token>`.

| Method and path | Body / query | Result |
|---|---|---|
| `GET /api/agent/ping` | | `{ok, version}` |
| `GET /api/agent/threads` | `?archived=1&unread=1` | `{threads[]}` |
| `POST /api/agent/threads` | `{title, message?}` | `{thread}` |
| `GET /api/agent/threads/{id}` | `?limit=50` | `{thread, messages[], pending[]}` |
| `PATCH /api/agent/threads/{id}` | `{title?, status?}` | `{thread}` |
| `POST /api/agent/threads/{id}/post` | `{body, notify?}` | `{message, notified}` |
| `POST /api/agent/threads/{id}/ask` | `{question, options?, allowText?, expiresInSec?, context?}` `?wait=50` | `{status, request, answer, messages, message, notified}` |
| `GET /api/agent/threads/{id}/inbox` | `?wait=50&ack=1` | `{status, messages[]}` |
| `GET /api/agent/requests/{id}` | | `{request}` |
| `GET /api/agent/requests/{id}/wait` | `?timeout=50&ack=1` | `{status, request, answer, messages}` |
| `DELETE /api/agent/requests/{id}` | `{reason?}` | `{request, message}` |

`status` is `answered`, `message` (you wrote something else in the thread), `pending` (timeout), `cancelled` or
`expired`.

## Settings

| Setting | Where | Meaning |
|---|---|---|
| Password | Settings → Password | the one account; changing it signs out other devices |
| Push devices | Settings → Notifications on this device | subscribe / unsubscribe this browser, send a test |
| Questions / Updates | Settings → What to notify about | which agent messages notify the phone |
| ntfy topic / server / token | Settings → ntfy | optional second channel |
| Public URL | Settings → ntfy | absolute links in ntfy messages (else `RELAYDESK_PUBLIC_URL`, else detected) |
| Agent token | Settings → Agent access | generate a new token; the old one stops working at once |

Environment variables are listed in `.env.example`.

## Troubleshooting

- **"Set the RELAYDESK_SETUP_SECRET environment variable..." on /setup** — the app is on a public host and no
  secret is configured. Add it in the hosting dashboard, redeploy, reload. On localhost no secret is needed.
- **Push button says blocked / unsupported** — needs https (or localhost) and, on iPhone, the Home Screen app.
  Reset the site's notification permission in the browser, or use ntfy.
- **Notifications stop arriving on one device** — subscriptions expire; open Settings and enable again. Dead
  subscriptions are removed automatically after a push service reports them gone.
- **"Too many attempts"** — 8 failed logins per address (40 overall) in 15 minutes; wait for the time shown.
- **Relay script: 401** — token rotated or wrong URL; run `config` again with a fresh token from Settings.
- **Relay script on a slow connection** — long-polls retry up to 12 times on network errors before giving up.
- **Diagnostics:** `npm run diagnose` in the project folder (Node, packages, database, data folder, skill).

## Development

```powershell
cd "C:\Users\290553\OneDrive - UST\Documents\Aidlc\relaydesk"
npm test                    # unit tests (Vitest, embedded Postgres in memory)
npm run typecheck           # tsc --noEmit
npm run build               # production build (also type-checks)
npm run test:integration    # against a running server: RELAYDESK_TEST_URL, RELAYDESK_TEST_TOKEN, RELAYDESK_TEST_PASSWORD
npm run icons               # regenerate public/icons from tools/make-icons.mjs
```

The unit tests cover password hashing, tokens, rate limiting, markdown safety, notification payloads, request
validation, the thread / question / answer / cancel / expire lifecycle, wait semantics, sessions, agent
authentication and the relay argument parser. The integration test drives the agent API and the user API end
to end against a live server and skips itself when the environment variables are missing.

## Architecture map

```
src/app/                      pages (server components guard the session) and API route handlers
  api/auth/*                  setup, login, logout, password, me
  api/threads/*, api/requests/*, api/events (SSE), api/push/*, api/settings/*   user (cookie) API
  api/agent/*                 Claude (bearer) API: threads, post, ask, inbox, requests, wait
src/components/               client UI: ThreadsScreen, ThreadScreen, RequestCard, Composer, SettingsScreen, forms
src/lib/db/                   query() over PGlite (local / tests) or node-postgres (hosted); idempotent schema
src/lib/auth/                 scrypt passwords, server-side sessions, agent token, login rate limit, page guard
src/lib/core/                 threads, messages, requests (questions), settings, wait loops, shared types
src/lib/notify/               fan-out: Web Push (web-push, VAPID) and ntfy
src/lib/http.ts               route wrappers (user / agent / public), errors, origin check, helpers
src/lib/client/               browser helpers: api(), live events hook, markdown, time, push subscription
public/sw.js                  service worker: push display, action buttons, notification taps
public/manifest.webmanifest   PWA manifest; icons generated by tools/make-icons.mjs
skill/                        the Claude Code skill (SKILL.md + scripts/relay.mjs), installed by setup.ps1
tools/                        diagnose.mjs, make-icons.mjs
tests/unit, tests/integration Vitest
scripts/                      setup.ps1, run.ps1, common.ps1 (ASCII, CRLF)
```
