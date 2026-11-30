---
name: relaydesk
description: Reach the user on their phone through RelayDesk while they are away - ask a question with option buttons and wait for the answer, post progress updates and results, or read instructions they left. Use when the user says they are leaving, asks to be notified or asked on their phone, or when a long autonomous task needs a decision only they can make.
---

# RelayDesk: talk to the user on their phone

RelayDesk is the user's own web app (Next.js, deployed for them). Every Claude Code session gets its **own
thread** there. You post into it over HTTPS with a bearer token through the bundled script
`scripts/relay.mjs` (Node, no dependencies). The user gets a push notification on their phone, taps a
button or types a reply, and your waiting call returns with the answer.

Credentials are already on this PC in `%USERPROFILE%\.relaydesk\config.json` (written once with the
`config` command). Never print the token.

## How to run it

PowerShell tool (preferred):

```powershell
node "$env:USERPROFILE\.claude\skills\relaydesk\scripts\relay.mjs" ping
```

Bash tool: `node "$HOME/.claude/skills/relaydesk/scripts/relay.mjs" ping`

Output is JSON on stdout. Exit codes: 0 ok / answered, 2 still pending (timed out), 3 cancelled or expired,
1 error (details on stderr).

## The pattern for an autonomous task

1. **Open one thread per session**, titled after the task, at the moment you start working unattended:
   ```powershell
   node "$env:USERPROFILE\.claude\skills\relaydesk\scripts\relay.mjs" new --title "Import tool for Q3 data" --message "Started. I will ask here when I need you."
   ```
   Remember the returned `thread.id`; reuse it for the whole session. If the user named an existing thread,
   list them with `threads` and pick it.

2. **Ask, then wait.** Give short options whenever the decision is a choice; keep free text allowed unless
   only the options make sense (`--no-text`). Put what you were doing in `--context`, keep the question itself
   one sentence.
   ```powershell
   node "$env:USERPROFILE\.claude\skills\relaydesk\scripts\relay.mjs" ask --thread 3 --question "The spreadsheet has two date formats. Which one is right?" --option "DD/MM/YYYY" --option "MM/DD/YYYY" --context "Rows 1-40 look like day-first, rows 41+ month-first." --wait forever
   ```
   - `--wait <seconds>` or `--wait forever` blocks until the answer. Waits longer than the tool timeout go in
     the background: run the command with `run_in_background: true`; you are woken when it exits, then read
     its output file. Up to about 9 minutes can run in the foreground with `timeout: 600000`.
   - The result has `status` (`answered`, `message`, `pending`, `cancelled`, `expired`) and `answer`
     (`choice`, `text`). `status: "message"` means the user wrote something in the thread instead of
     answering the card: read `messages[]`, treat it as their reply or instruction, and if your question is
     still open, cancel it or ask again.
   - To resume waiting on a question later: `wait --request <id> [--timeout <seconds>]`.
   - Withdraw a question you no longer need: `cancel --request <id> --reason "..."`.

3. **Post updates at milestones**, not on every step: when something is finished, when a plan changes, when
   you are blocked, and a final summary with what was done and what is left. Prefix nothing; write as you
   would in chat (light markdown: **bold**, `code`, lists, ```fences```). Frequent progress notes use
   `--quiet` so the phone does not buzz.
   ```powershell
   node "$env:USERPROFILE\.claude\skills\relaydesk\scripts\relay.mjs" post --thread 3 --body "Import tool done: 1,240 rows, 3 rejected (listed in rejects.csv). Tests pass."
   ```

4. **Read instructions the user left** before finishing, and whenever you reach a natural pause:
   ```powershell
   node "$env:USERPROFILE\.claude\skills\relaydesk\scripts\relay.mjs" inbox --thread 3
   ```
   `inbox --wait 600` blocks until they write. Messages are acknowledged as read unless `--no-ack`.

5. When the task is over, post the final summary. Archive only if the user asks (`PATCH` is not exposed in the
   script; leave threads active).

## Behaviour rules

- One question at a time per thread; wait for it before asking the next.
- Questions are for decisions only the user can make. Everything you can find out yourself, find out.
- Phone notifications show the first ~240 characters: put the decision in the first sentence.
- Never paste secrets, tokens or personal data into a thread; the thread is readable from the phone.
- If RelayDesk is unreachable (network error after retries), fall back to the normal in-app question tools and
  say so in your final message.
- If `config.json` is missing, ask the user for the RelayDesk URL and an agent token (Settings page), then run
  `config --url ... --token ...` once.

## Commands

| Command | Flags | Returns |
|---|---|---|
| `config` | `--url --token` | saves credentials, pings |
| `ping` | | `{ok, version}` |
| `threads` | `--all --unread` | `{threads[]}` with `pending`, `unreadForAgent` |
| `new` | `--title [--message]` | `{thread}` |
| `post` | `--thread --body [--quiet]` | `{message, notified}` |
| `ask` | `--thread --question [--option ...] [--no-text] [--context] [--expires-in sec] [--wait sec\|forever]` | `{status, request, answer, messages, message}` |
| `wait` | `--request [--timeout sec]` | same as `ask` |
| `inbox` | `--thread [--wait sec\|forever] [--no-ack]` | `{status, messages[]}` |
| `cancel` | `--request [--reason]` | `{request}` |
| `show` | `--thread [--limit]` | `{thread, messages[], pending[]}` |
