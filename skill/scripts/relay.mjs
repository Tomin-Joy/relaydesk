#!/usr/bin/env node
/**
 * RelayDesk relay for Claude Code sessions. Zero dependencies (Node 18+). Prints JSON.
 *
 *   node relay.mjs config --url https://relaydesk.example --token rd_...
 *   node relay.mjs ping
 *   node relay.mjs threads [--all] [--unread]
 *   node relay.mjs new --title "Build the import tool" [--message "Starting now"]
 *   node relay.mjs post --thread 3 --body "Tests pass, deploying" [--quiet]
 *   node relay.mjs ask --thread 3 --question "Use Postgres or SQLite?" --option Postgres --option SQLite
 *                      [--no-text] [--context "..."] [--expires-in 86400] [--wait 1800 | --wait forever]
 *   node relay.mjs wait --request 7 [--timeout 1800]          (default: until answered)
 *   node relay.mjs inbox --thread 3 [--wait 600] [--no-ack]
 *   node relay.mjs cancel --request 7 [--reason "moved on"]
 *   node relay.mjs show --thread 3
 *
 * Exit codes: 0 ok / answered, 2 still pending (timeout), 3 cancelled or expired, 1 error.
 * Credentials: RELAYDESK_URL + RELAYDESK_TOKEN, else %USERPROFILE%\.relaydesk\config.json (written by `config`).
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const SERVER_WAIT_SEC = 50; // one long-poll; the server caps at 55 s (serverless limit)

export function configPath() {
  return path.join(process.env.RELAYDESK_DATA_DIR || path.join(os.homedir(), ".relaydesk"), "config.json");
}

/** --flag value, --flag=value, repeated flags collect into arrays, --no-x sets x=false, bare words are positional. */
export function parseArgs(argv) {
  const out = { _: [], flags: {} };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (!a.startsWith("--")) {
      out._.push(a);
      continue;
    }
    let key = a.slice(2);
    let value;
    const eq = key.indexOf("=");
    if (eq >= 0) {
      value = key.slice(eq + 1);
      key = key.slice(0, eq);
    } else if (key.startsWith("no-")) {
      out.flags[camel(key.slice(3))] = false;
      continue;
    } else if (i + 1 < argv.length && !argv[i + 1].startsWith("--")) {
      value = argv[i + 1];
      i += 1;
    } else {
      value = true;
    }
    key = camel(key);
    if (key in out.flags && out.flags[key] !== true && out.flags[key] !== false) {
      out.flags[key] = [].concat(out.flags[key], value);
    } else {
      out.flags[key] = value;
    }
  }
  return out;
}

function camel(s) {
  return s.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
}

export function loadConfig(flags = {}) {
  let file = {};
  try {
    file = JSON.parse(fs.readFileSync(configPath(), "utf8"));
  } catch {
    /* no config yet */
  }
  const url = (flags.url || process.env.RELAYDESK_URL || file.url || "").replace(/\/+$/, "");
  const token = flags.token || process.env.RELAYDESK_TOKEN || file.token || "";
  return { url, token };
}

function saveConfig(url, token) {
  const file = configPath();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ url: url.replace(/\/+$/, ""), token }, null, 2) + "\n", { mode: 0o600 });
  return file;
}

function fail(message, code = 1, extra = {}) {
  process.stderr.write(JSON.stringify({ error: message, ...extra }) + "\n");
  process.exit(code);
}

function print(data) {
  process.stdout.write(JSON.stringify(data, null, 2) + "\n");
}

async function call(cfg, method, route, body, timeoutMs = 70_000) {
  if (!cfg.url || !cfg.token) fail("RelayDesk is not configured. Run: node relay.mjs config --url <url> --token <token>");
  const res = await fetch(cfg.url + route, {
    method,
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      Accept: "application/json",
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text.slice(0, 500) };
  }
  if (!res.ok) {
    const err = new Error((data && data.error) || `HTTP ${res.status}`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

function int(value, name, fallback) {
  if (value === undefined || value === true) {
    if (fallback !== undefined) return fallback;
    fail(`--${name} is required`);
  }
  const n = Number.parseInt(String(value), 10);
  if (!Number.isInteger(n)) fail(`--${name} must be a whole number`);
  return n;
}

function str(value, name, required = true) {
  if (value === undefined || value === true || String(value).trim() === "") {
    if (required) fail(`--${name} is required`);
    return undefined;
  }
  return String(value);
}

/** Seconds to wait overall: undefined/0 = none, "forever" = Infinity. */
function waitBudget(value) {
  if (value === undefined || value === false) return 0;
  if (value === true || String(value).toLowerCase() === "forever") return Infinity;
  const n = Number.parseInt(String(value), 10);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function exitForStatus(result) {
  if (result.status === "answered" || result.status === "message") return 0;
  if (result.status === "pending") return 2;
  return 3;
}

/** Repeats the server's long-poll until a final status or the budget runs out; survives short network blips. */
async function pollRequest(cfg, requestId, budgetSec) {
  const started = Date.now();
  let failures = 0;
  for (;;) {
    const remaining = budgetSec === Infinity ? SERVER_WAIT_SEC : Math.max(0, budgetSec - (Date.now() - started) / 1000);
    const timeout = Math.min(SERVER_WAIT_SEC, Math.ceil(remaining));
    try {
      const result = await call(cfg, "GET", `/api/agent/requests/${requestId}/wait?timeout=${timeout}&ack=1`);
      failures = 0;
      if (result.status !== "pending") return result;
      if (budgetSec !== Infinity && (Date.now() - started) / 1000 >= budgetSec) return result;
    } catch (err) {
      failures += 1;
      if (err.status && err.status < 500 && err.status !== 429) throw err;
      if (failures > 12) throw err;
      process.stderr.write(`relay: ${err.message}; retrying in 5 s\n`);
      await new Promise((r) => setTimeout(r, 5000));
    }
  }
}

async function pollInbox(cfg, threadId, budgetSec, ack) {
  const started = Date.now();
  let failures = 0;
  for (;;) {
    const remaining = budgetSec === Infinity ? SERVER_WAIT_SEC : Math.max(0, budgetSec - (Date.now() - started) / 1000);
    const timeout = Math.min(SERVER_WAIT_SEC, Math.ceil(remaining));
    try {
      const result = await call(cfg, "GET", `/api/agent/threads/${threadId}/inbox?wait=${timeout}&ack=${ack ? 1 : 0}`);
      failures = 0;
      if (result.messages.length) return result;
      if (budgetSec !== Infinity && (Date.now() - started) / 1000 >= budgetSec) return result;
      if (budgetSec === 0) return result;
    } catch (err) {
      failures += 1;
      if (err.status && err.status < 500 && err.status !== 429) throw err;
      if (failures > 12) throw err;
      process.stderr.write(`relay: ${err.message}; retrying in 5 s\n`);
      await new Promise((r) => setTimeout(r, 5000));
    }
  }
}

export async function main(argv) {
  const { _: positional, flags } = parseArgs(argv);
  const command = positional[0] || "help";
  const cfg = loadConfig(flags);

  switch (command) {
    case "help":
      print({
        commands: ["config", "ping", "threads", "new", "post", "ask", "wait", "inbox", "cancel", "show"],
        config: configPath(),
        configured: Boolean(cfg.url && cfg.token),
        url: cfg.url || null,
      });
      return 0;

    case "config": {
      const url = str(flags.url, "url");
      const token = str(flags.token, "token");
      const file = saveConfig(url, token);
      const check = await call({ url, token }, "GET", "/api/agent/ping").catch((err) => ({ ok: false, error: err.message }));
      print({ saved: file, url, ping: check });
      return check.ok ? 0 : 1;
    }

    case "ping":
      print(await call(cfg, "GET", "/api/agent/ping"));
      return 0;

    case "threads": {
      const q = [];
      if (flags.all) q.push("archived=1");
      if (flags.unread) q.push("unread=1");
      print(await call(cfg, "GET", `/api/agent/threads${q.length ? "?" + q.join("&") : ""}`));
      return 0;
    }

    case "new": {
      const body = { title: str(flags.title, "title") };
      const message = str(flags.message, "message", false);
      if (message) body.message = message;
      const result = await call(cfg, "POST", "/api/agent/threads", body);
      print(result);
      return 0;
    }

    case "post": {
      const threadId = int(flags.thread, "thread");
      const body = { body: str(flags.body, "body"), notify: !flags.quiet };
      print(await call(cfg, "POST", `/api/agent/threads/${threadId}/post`, body));
      return 0;
    }

    case "ask": {
      const threadId = int(flags.thread, "thread");
      const body = { question: str(flags.question, "question") };
      if (flags.option !== undefined) body.options = [].concat(flags.option).map(String);
      if (flags.text === false) body.allowText = false;
      const context = str(flags.context, "context", false);
      if (context) body.context = context;
      if (flags.expiresIn !== undefined) body.expiresInSec = int(flags.expiresIn, "expires-in");
      const budget = waitBudget(flags.wait);
      const firstWait = budget > 0 ? Math.min(SERVER_WAIT_SEC, budget === Infinity ? SERVER_WAIT_SEC : Math.ceil(budget)) : 0;
      let result = await call(cfg, "POST", `/api/agent/threads/${threadId}/ask${firstWait ? `?wait=${firstWait}` : ""}`, body);
      if (budget > 0 && result.status === "pending" && (budget === Infinity || budget > firstWait)) {
        const remaining = budget === Infinity ? Infinity : budget - firstWait;
        const final = await pollRequest(cfg, result.request.id, remaining);
        result = { ...final, message: result.message, notified: result.notified };
      }
      print(result);
      return budget > 0 ? exitForStatus(result) : 0;
    }

    case "wait": {
      const requestId = int(flags.request, "request");
      const budget = flags.timeout === undefined ? Infinity : waitBudget(flags.timeout) || Infinity;
      const result = await pollRequest(cfg, requestId, budget);
      print(result);
      return exitForStatus(result);
    }

    case "inbox": {
      const threadId = int(flags.thread, "thread");
      const result = await pollInbox(cfg, threadId, waitBudget(flags.wait), flags.ack !== false);
      print(result);
      return result.messages.length ? 0 : 2;
    }

    case "cancel": {
      const requestId = int(flags.request, "request");
      const reason = str(flags.reason, "reason", false);
      print(await call(cfg, "DELETE", `/api/agent/requests/${requestId}`, reason ? { reason } : {}));
      return 0;
    }

    case "show": {
      const threadId = int(flags.thread, "thread");
      print(await call(cfg, "GET", `/api/agent/threads/${threadId}?limit=${int(flags.limit, "limit", 30)}`));
      return 0;
    }

    default:
      fail(`Unknown command "${command}". Try: node relay.mjs help`);
  }
  return 0;
}

const invokedDirectly = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (invokedDirectly) {
  main(process.argv.slice(2))
    .then((code) => process.exit(code))
    .catch((err) => fail(err.message || String(err), 1, err.status ? { status: err.status, details: err.data } : {}));
}
