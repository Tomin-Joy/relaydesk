import { describe, expect, it } from "vitest";
import { evaluateAttempts } from "@/lib/auth/ratelimit";
import { constantTimeEqual, randomToken, sha256Hex, tokenHint } from "@/lib/auth/tokens";

describe("tokens", () => {
  it("makes long, unique, url-safe tokens", () => {
    const a = randomToken();
    const b = randomToken();
    expect(a).not.toEqual(b);
    expect(a.length).toBeGreaterThanOrEqual(43);
    expect(a).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it("hashes deterministically and compares in constant time", () => {
    expect(sha256Hex("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    expect(constantTimeEqual("same", "same")).toBe(true);
    expect(constantTimeEqual("same", "sam")).toBe(false);
    expect(constantTimeEqual("same", "samf")).toBe(false);
  });

  it("hints only the last four characters", () => {
    expect(tokenHint("rd_abcdefgh1234")).toBe("…1234");
    expect(tokenHint("ab")).toBe("****");
  });
});

describe("login rate limit", () => {
  const now = new Date("2026-11-30T12:00:00Z");
  const minutesAgo = (m: number) => new Date(now.getTime() - m * 60_000);

  it("allows until the limit inside the window", () => {
    const attempts = [1, 2, 3].map(minutesAgo);
    expect(evaluateAttempts(attempts, now, 8, 15 * 60_000)).toEqual({ allowed: true, retryAfterSec: 0 });
  });

  it("blocks at the limit and says when to retry", () => {
    const attempts = [14, 10, 8, 6, 5, 4, 3, 1].map(minutesAgo);
    const result = evaluateAttempts(attempts, now, 8, 15 * 60_000);
    expect(result.allowed).toBe(false);
    // The oldest counted attempt was 14 minutes ago; it leaves the 15-minute window in 60 s.
    expect(result.retryAfterSec).toBe(60);
  });

  it("ignores attempts older than the window", () => {
    const attempts = [...[20, 19, 18, 17, 16].map(minutesAgo), ...[3, 2, 1].map(minutesAgo)];
    expect(evaluateAttempts(attempts, now, 8, 15 * 60_000).allowed).toBe(true);
  });
});
