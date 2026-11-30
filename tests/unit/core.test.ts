import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { agentAuthorized, rotateAgentToken } from "@/lib/auth/agent";
import { createSession, destroySession, parseCookies, sessionFromToken } from "@/lib/auth/session";
import { resetDbForTests } from "@/lib/db";
import { addMessage, agentInbox, listMessages, listMessagesAfter, markUserRead } from "@/lib/core/messages";
import {
  answerRequest,
  cancelRequest,
  createRequest,
  expireDueRequests,
  getRequest,
  listPendingRequests,
  requestForMessage,
} from "@/lib/core/requests";
import { getSetting, setSetting } from "@/lib/core/settings";
import { createThread, deleteThread, getThread, listThreads, renameThread, setThreadStatus } from "@/lib/core/threads";
import { waitForInbox, waitForRequest } from "@/lib/core/wait";
import { HttpError } from "@/lib/http";

beforeAll(async () => {
  await resetDbForTests();
});
afterAll(async () => {
  await resetDbForTests();
});

describe("settings", () => {
  it("returns defaults, stores and overwrites values", async () => {
    expect(await getSetting("ntfy_url")).toBe("https://ntfy.sh");
    expect(await getSetting("nothing_here")).toBeNull();
    await setSetting("ntfy_topic", "relaydesk-abc");
    await setSetting("ntfy_topic", "relaydesk-def");
    expect(await getSetting("ntfy_topic")).toBe("relaydesk-def");
  });
});

describe("threads and messages", () => {
  it("creates a thread with an opener and lists it with counters", async () => {
    const thread = await createThread("  Build   the import tool ", { sender: "agent", body: "Starting." });
    expect(thread.title).toBe("Build the import tool");
    expect(thread.unread).toBe(1);
    expect(thread.pending).toBe(0);
    expect(thread.last?.body).toBe("Starting.");
    const all = await listThreads();
    expect(all.map((t) => t.id)).toContain(thread.id);
  });

  it("rejects empty titles", async () => {
    await expect(createThread("   ")).rejects.toBeInstanceOf(HttpError);
  });

  it("marks everything read when the user writes, and tracks the agent cursor separately", async () => {
    const thread = await createThread("Cursors");
    await addMessage(thread.id, "agent", "text", "one");
    await addMessage(thread.id, "agent", "text", "two");
    expect((await getThread(thread.id))?.unread).toBe(2);
    const reply = await addMessage(thread.id, "user", "text", "got it");
    const after = await getThread(thread.id);
    expect(after?.unread).toBe(0);
    expect(after?.unreadForAgent).toBe(1);

    const inbox = await agentInbox(thread.id, true);
    expect(inbox.map((m) => m.id)).toEqual([reply.id]);
    expect(await agentInbox(thread.id, true)).toEqual([]);
    expect((await getThread(thread.id))?.unreadForAgent).toBe(0);

    await addMessage(thread.id, "agent", "text", "three");
    await markUserRead(thread.id, 999_999);
    expect((await getThread(thread.id))?.unread).toBe(0);
  });

  it("renames, archives and deletes, leaving system events behind", async () => {
    const thread = await createThread("Old name");
    await renameThread(thread.id, "New name", "user");
    const archived = await setThreadStatus(thread.id, "archived", "agent");
    expect(archived.title).toBe("New name");
    expect(archived.status).toBe("archived");
    const events = (await listMessages(thread.id)).filter((m) => m.kind === "event");
    expect(events.map((e) => e.meta.event)).toEqual(["renamed", "archived"]);
    expect((await listThreads()).some((t) => t.id === thread.id)).toBe(false);
    expect((await listThreads({ includeArchived: true })).some((t) => t.id === thread.id)).toBe(true);
    await deleteThread(thread.id);
    expect(await getThread(thread.id)).toBeNull();
    expect(await listMessages(thread.id)).toEqual([]);
  });
});

describe("questions (requests)", () => {
  it("asks, shows pending, answers by option, and refuses a second answer", async () => {
    const thread = await createThread("Decision");
    const { request, message } = await createRequest(thread.id, {
      question: "Which database?",
      options: ["Postgres", "postgres ", "SQLite", ""],
      context: "Deploying to Vercel.",
    });
    expect(request.options).toEqual(["Postgres", "SQLite"]);
    expect(message.kind).toBe("request");
    expect(message.meta.requestId).toBe(request.id);
    expect((await getThread(thread.id))?.pending).toBe(1);
    expect((await listPendingRequests(thread.id)).map((r) => r.id)).toEqual([request.id]);
    expect((await requestForMessage(message))?.id).toBe(request.id);

    await expect(answerRequest(request.id, { choice: "MySQL" })).rejects.toMatchObject({ status: 400 });
    const answered = await answerRequest(request.id, { choice: "Postgres" });
    expect(answered.request.status).toBe("answered");
    expect(answered.request.answerChoice).toBe("Postgres");
    expect(answered.message.kind).toBe("answer");
    expect(answered.message.sender).toBe("user");
    expect((await getThread(thread.id))?.pending).toBe(0);
    expect((await requestForMessage(answered.message))?.id).toBe(request.id);

    await expect(answerRequest(request.id, { text: "again" })).rejects.toMatchObject({ status: 409 });
  });

  it("enforces options-only questions and requires some answer", async () => {
    const thread = await createThread("Strict");
    await expect(createRequest(thread.id, { question: "?", options: [], allowText: false })).rejects.toMatchObject({ status: 400 });
    const { request } = await createRequest(thread.id, { question: "Go?", options: ["Yes", "No"], allowText: false });
    await expect(answerRequest(request.id, { text: "maybe" })).rejects.toMatchObject({ status: 400 });
    await expect(answerRequest(request.id, {})).rejects.toMatchObject({ status: 400 });
    const ok = await answerRequest(request.id, { choice: "No", text: "not today" });
    expect(ok.message.body).toBe("No\nnot today");
  });

  it("cancels and expires with a note in the thread", async () => {
    const thread = await createThread("Lifecycle");
    const a = await createRequest(thread.id, { question: "A?" });
    const cancelled = await cancelRequest(a.request.id, "moved on");
    expect(cancelled.request.status).toBe("cancelled");
    expect(cancelled.message?.body).toContain("moved on");
    expect((await cancelRequest(a.request.id)).message).toBeNull();

    const b = await createRequest(thread.id, { question: "B?", expiresInSec: 1 });
    await new Promise((r) => setTimeout(r, 1200));
    const expired = await expireDueRequests();
    expect(expired.map((r) => r.id)).toContain(b.request.id);
    expect((await getRequest(b.request.id))?.status).toBe("expired");
    const events = (await listMessages(thread.id)).filter((m) => m.kind === "event").map((m) => m.meta.event);
    expect(events).toEqual(["cancelled", "expired"]);
  });

  it("waitForRequest returns the answer, or the user's free message, or pending on timeout", async () => {
    const thread = await createThread("Waiting");
    const { request } = await createRequest(thread.id, { question: "Ready?", options: ["Yes"] });
    const pending = await waitForRequest(request.id, 0, true);
    expect(pending.status).toBe("pending");

    const pendingPromise = waitForRequest(request.id, 10, true);
    await new Promise((r) => setTimeout(r, 100));
    await answerRequest(request.id, { choice: "Yes" });
    const result = await pendingPromise;
    expect(result.status).toBe("answered");
    expect(result.answer).toEqual({ choice: "Yes", text: null });
    // The answer was acknowledged for the agent: nothing left in the inbox.
    expect(await agentInbox(thread.id, false)).toEqual([]);

    const second = await createRequest(thread.id, { question: "Next?" });
    const waiting = waitForRequest(second.request.id, 10, true);
    await new Promise((r) => setTimeout(r, 100));
    await addMessage(thread.id, "user", "text", "stop and summarise instead");
    const viaMessage = await waiting;
    expect(viaMessage.status).toBe("message");
    expect(viaMessage.messages.map((m) => m.body)).toEqual(["stop and summarise instead"]);
    expect((await getRequest(second.request.id))?.status).toBe("pending");
  });

  it("waitForInbox wakes up on a new user message", async () => {
    const thread = await createThread("Inbox");
    expect(await waitForInbox(thread.id, 0, true)).toEqual([]);
    const waiting = waitForInbox(thread.id, 10, true);
    await new Promise((r) => setTimeout(r, 100));
    await addMessage(thread.id, "user", "text", "hello");
    expect((await waiting).map((m) => m.body)).toEqual(["hello"]);
  });

  it("streams new messages across threads in id order", async () => {
    const before = (await listMessagesAfter(0, 1000)).at(-1)?.id ?? 0;
    const t1 = await createThread("S1");
    const t2 = await createThread("S2");
    const m1 = await addMessage(t1.id, "agent", "text", "x");
    const m2 = await addMessage(t2.id, "agent", "text", "y");
    expect((await listMessagesAfter(before)).map((m) => m.id)).toEqual([m1.id, m2.id]);
  });
});

describe("sessions and agent token", () => {
  it("creates, reads and destroys sessions", async () => {
    const { token } = await createSession("vitest");
    expect(await sessionFromToken(token)).not.toBeNull();
    expect(await sessionFromToken("x".repeat(40))).toBeNull();
    expect(await sessionFromToken("")).toBeNull();
    await destroySession(token);
    expect(await sessionFromToken(token)).toBeNull();
    expect(parseCookies("a=1; rd_session=abc%20d; b")).toEqual({ a: "1", rd_session: "abc d" });
  });

  it("authorises only the current bearer token", async () => {
    const first = await rotateAgentToken();
    const auth = (t: string | null) => agentAuthorized(new Request("http://x/", { headers: t ? { authorization: t } : {} }));
    expect(await auth(`Bearer ${first}`)).toBe(true);
    expect(await auth(`bearer ${first}`)).toBe(true);
    expect(await auth(`Bearer ${first}x`)).toBe(false);
    expect(await auth(null)).toBe(false);
    const second = await rotateAgentToken();
    expect(await auth(`Bearer ${first}`)).toBe(false);
    expect(await auth(`Bearer ${second}`)).toBe(true);
  });
});
