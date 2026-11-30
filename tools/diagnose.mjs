// RelayDesk diagnostics: environment, database reachability, notification configuration. Exit 1 on problems.
// Run: npm run diagnose   (or: node tools/diagnose.mjs)
import { existsSync, mkdirSync, accessSync, constants, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const problems = [];
const lines = [];

function ok(label, detail = "") {
  lines.push(`  OK   ${label}${detail ? `: ${detail}` : ""}`);
}
function warn(label, detail = "") {
  lines.push(`  WARN ${label}${detail ? `: ${detail}` : ""}`);
}
function bad(label, detail = "") {
  lines.push(`  FAIL ${label}${detail ? `: ${detail}` : ""}`);
  problems.push(label);
}

// Node
const [major, minor] = process.versions.node.split(".").map(Number);
if (major > 22 || (major === 22 && minor >= 13)) ok("Node.js", process.versions.node);
else bad("Node.js", `${process.versions.node} (need 22.13 or newer)`);

// Packages
for (const pkg of ["next", "react", "pg", "@electric-sql/pglite", "web-push", "zod"]) {
  try {
    // Read the file directly: some packages (PGlite) do not expose package.json through their exports map.
    const v = JSON.parse(readFileSync(path.join(root, "node_modules", pkg, "package.json"), "utf8")).version;
    ok(`package ${pkg}`, v);
  } catch {
    bad(`package ${pkg}`, "not installed - run scripts\\setup.ps1");
  }
}

// Data dir
const dataDir = process.env.RELAYDESK_DATA_DIR || path.join(os.homedir(), ".relaydesk");
try {
  mkdirSync(path.join(dataDir, "data"), { recursive: true });
  accessSync(dataDir, constants.W_OK);
  ok("data folder", dataDir);
  if (/OneDrive/i.test(dataDir)) warn("data folder is inside OneDrive", "database files should not sync");
} catch (err) {
  bad("data folder", `${dataDir} not writable (${err.message})`);
}

// Database
const databaseUrl = (process.env.DATABASE_URL || "").trim();
if (databaseUrl) {
  try {
    const pg = (await import("pg")).default;
    const u = new URL(databaseUrl);
    u.searchParams.delete("sslmode");
    u.searchParams.delete("channel_binding");
    const local = ["localhost", "127.0.0.1"].includes(u.hostname);
    const mode = (process.env.DATABASE_SSL || "").toLowerCase() || (local ? "disable" : "verify");
    const client = new pg.Client({
      connectionString: u.toString(),
      ssl: mode === "disable" ? false : { rejectUnauthorized: mode !== "no-verify" },
      connectionTimeoutMillis: 10000,
    });
    await client.connect();
    const r = await client.query("SELECT version() AS v");
    await client.end();
    ok("Postgres", `${u.hostname} (${String(r.rows[0].v).split(",")[0]})`);
  } catch (err) {
    bad("Postgres", err.message);
  }
} else {
  try {
    const { PGlite } = await import("@electric-sql/pglite");
    const dir = path.join(dataDir, "data", "pglite");
    const db = new PGlite(dir);
    await db.waitReady;
    const r = await db.query("SELECT version() AS v");
    await db.close();
    ok("embedded Postgres (PGlite)", `${dir} (${String(r.rows[0].v).split(",")[0]})`);
    warn("DATABASE_URL not set", "fine locally; on Vercel/Render you need a hosted Postgres");
  } catch (err) {
    bad("embedded Postgres (PGlite)", err.message);
  }
}

// Setup secret / public URL
if (process.env.RELAYDESK_SETUP_SECRET) ok("RELAYDESK_SETUP_SECRET", "set");
else warn("RELAYDESK_SETUP_SECRET not set", "setup page only works from localhost");
if (process.env.RELAYDESK_PUBLIC_URL) ok("RELAYDESK_PUBLIC_URL", process.env.RELAYDESK_PUBLIC_URL);

// Build / skill
if (existsSync(path.join(root, ".next", "BUILD_ID"))) ok("production build", "present");
else warn("production build", "none yet (run.ps1 builds on first start)");
const skill = path.join(os.homedir(), ".claude", "skills", "relaydesk", "SKILL.md");
if (existsSync(skill)) ok("Claude skill installed", skill);
else warn("Claude skill not installed", "run scripts\\setup.ps1 to copy it to ~/.claude/skills/relaydesk");
const cfg = path.join(dataDir, "config.json");
if (existsSync(cfg)) ok("agent config", cfg);
else warn("agent config missing", `${cfg} - create it with the command shown after setup (relay.mjs config ...)`);

console.log("RelayDesk diagnostics");
console.log(lines.join("\n"));
if (problems.length) {
  console.log(`\n${problems.length} problem(s): ${problems.join(", ")}`);
  process.exit(1);
}
console.log("\nNo problems found.");
