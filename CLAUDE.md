# RelayDesk - notes for Claude Code sessions working in this repo

- Next.js 16 App Router + TypeScript, no CSS framework (plain `src/app/globals.css`), no ORM: SQL through
  `query()` in `src/lib/db`. Locally and in unit tests the database is PGlite (embedded Postgres); hosted it is
  node-postgres over `DATABASE_URL`. Keep SQL Postgres-compatible and cast counts with `::int`.
- Every API handler goes through `userRoute` / `agentRoute` / `publicRoute` in `src/lib/http.ts` (auth, origin
  check, error mapping). Validate bodies with zod via `readJson`.
- Every state change is also a `messages` row (kinds: text, request, answer, event); the live stream
  (`/api/events`) and the agent `wait` loop only read that table. Keep it that way when adding features.
- Serverless limits: keep handlers under 60 s (`maxDuration = 60`); long waits are chained 50 s polls.
- Scripts in `scripts/` and `*.cmd` must stay ASCII with CRLF line endings (Windows PowerShell 5.1).
- Run before handing over: `npm test`, `npm run typecheck`, `npm run build`. Integration tests need a running
  server plus `RELAYDESK_TEST_URL`, `RELAYDESK_TEST_TOKEN`, `RELAYDESK_TEST_PASSWORD`.
- The Claude skill lives in `skill/` and is copied to `%USERPROFILE%\.claude\skills\relaydesk` by
  `scripts/setup.ps1`; change it there, then re-run setup (or copy) so sessions pick it up.
- Secrets never go in the repo: `.env*.local` is ignored; the agent config is `%USERPROFILE%\.relaydesk\config.json`.
