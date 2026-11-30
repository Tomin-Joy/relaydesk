import { getSetting, setSetting } from "@/lib/core/settings";
import { constantTimeEqual, randomToken, sha256Hex, tokenHint } from "./tokens";

/** Claude's credential: "Authorization: Bearer rd_...". Only its SHA-256 is stored. */
export async function agentAuthorized(req: Request): Promise<boolean> {
  const header = req.headers.get("authorization") || "";
  const match = /^Bearer\s+(\S+)\s*$/i.exec(header);
  if (!match) return false;
  const storedHash = await getSetting("agent_token_hash");
  if (!storedHash) return false;
  return constantTimeEqual(sha256Hex(match[1]), storedHash);
}

/** Creates a new agent token, invalidating the previous one. Returns the plain token exactly once. */
export async function rotateAgentToken(): Promise<string> {
  const token = "rd_" + randomToken(32);
  await setSetting("agent_token_hash", sha256Hex(token));
  await setSetting("agent_token_hint", tokenHint(token));
  return token;
}

export async function agentTokenHint(): Promise<string | null> {
  return (await getSetting("agent_token_hash")) ? (await getSetting("agent_token_hint")) || "set" : null;
}
