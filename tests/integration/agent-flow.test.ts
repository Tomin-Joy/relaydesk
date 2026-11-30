import { describe, expect, it } from "vitest";

/**
 * End-to-end against a RUNNING RelayDesk (local or deployed). Opt-in through the environment:
 *   RELAYDESK_TEST_URL=http://localhost:3000  RELAYDESK_TEST_TOKEN=rd_...  RELAYDESK_TEST_PASSWORD=...
 * The password is used to answer the question the way the phone would. Threads created here are archived at the end.
 */
const url = (process.env.RELAYDESK_TEST_URL || "").replace(/\/+$/, "");
const token = process.env.RELAYDESK_TEST_TOKEN || "";
const password = process.env.RELAYDESK_TEST_PASSWORD || "";
const enabled = Boolean(url && token && password);

const agent = async (method: string, route: string, body?: unknown) => {
  const res = await fetch(url + route, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body !== undefined ? { "Content-Type": "application/json" } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: (await res.json()) as Record<string, any> };
};

describe.skipIf(!enabled)("agent <-> user flow against a running server", () => {
  it("creates a thread, asks, gets the user's answer through the wait call, and reads the inbox", async () => {
    expect((await agent("GET", "/api/agent/ping")).data.ok).toBe(true);

    const created = await agent("POST", "/api/agent/threads", { title: `integration ${new Date().toISOString()}`, message: "hello" });
    expect(created.status).toBe(201);
    const threadId = created.data.thread.id as number;

    const posted = await agent("POST", `/api/agent/threads/${threadId}/post`, { body: "An **update**", notify: false });
    expect(posted.status).toBe(201);

    const asked = await agent("POST", `/api/agent/threads/${threadId}/ask`, { question: "Continue?", options: ["Yes", "No"] });
    expect(asked.status).toBe(201);
    const requestId = asked.data.request.id as number;

    // Sign in like the phone and answer.
    const login = await fetch(`${url}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: url },
      body: JSON.stringify({ password }),
    });
    expect(login.status).toBe(200);
    const cookie = (login.headers.get("set-cookie") || "").split(";")[0];
    expect(cookie.startsWith("rd_session=")).toBe(true);

    const waiting = agent("GET", `/api/agent/requests/${requestId}/wait?timeout=20`);
    const answered = await fetch(`${url}/api/requests/${requestId}/answer`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie, Origin: url },
      body: JSON.stringify({ choice: "Yes" }),
    });
    expect(answered.status).toBe(201);
    const result = await waiting;
    expect(result.data.status).toBe("answered");
    expect(result.data.answer.choice).toBe("Yes");

    const typed = await fetch(`${url}/api/threads/${threadId}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie, Origin: url },
      body: JSON.stringify({ body: "also do the docs" }),
    });
    expect(typed.status).toBe(201);
    const inbox = await agent("GET", `/api/agent/threads/${threadId}/inbox?wait=5`);
    expect(inbox.data.messages.map((m: { body: string }) => m.body)).toEqual(["also do the docs"]);

    // Wrong token is refused.
    const bad = await fetch(`${url}/api/agent/ping`, { headers: { Authorization: "Bearer nope" } });
    expect(bad.status).toBe(401);

    await agent("PATCH", `/api/agent/threads/${threadId}`, { status: "archived" });
  });
});
