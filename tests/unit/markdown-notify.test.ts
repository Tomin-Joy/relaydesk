import { describe, expect, it } from "vitest";
import { renderMarkdown } from "@/lib/client/markdown";
import type { Message, RequestInfo } from "@/lib/core/types";
import { buildPayload, plainText } from "@/lib/notify";
import { ntfyHeaderValue } from "@/lib/notify/ntfy";

describe("markdown renderer", () => {
  it("escapes html so nothing injected runs", () => {
    const html = renderMarkdown('<img src=x onerror=alert(1)> **bold** <script>alert(2)</script>');
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<script");
    expect(html).toContain("&lt;img src=x onerror=alert(1)&gt;");
    expect(html).toContain("<strong>bold</strong>");
  });

  it("renders code, lists, links and paragraphs", () => {
    const html = renderMarkdown("Run `npm test`.\n\n- one\n- two\n\nSee https://example.com/x?y=1 now\n\n```sh\nls -la\n```");
    expect(html).toContain("<code>npm test</code>");
    expect(html).toContain("<ul><li>one</li><li>two</li></ul>");
    expect(html).toContain('<a href="https://example.com/x?y=1" target="_blank" rel="noopener noreferrer">');
    expect(html).toContain("<pre><code>ls -la</code></pre>");
    expect(html.startsWith("<p>")).toBe(true);
  });

  it("does not turn javascript: urls into links", () => {
    expect(renderMarkdown("javascript:alert(1)")).not.toContain("<a ");
  });
});

const thread = { id: 7, title: "Import tool" };
const message = (over: Partial<Message>): Message => ({
  id: 1,
  threadId: 7,
  sender: "agent",
  kind: "text",
  body: "hello",
  meta: {},
  createdAt: "2026-11-30T10:00:00.000Z",
  ...over,
});
const request = (over: Partial<RequestInfo>): RequestInfo => ({
  id: 3,
  threadId: 7,
  messageId: 1,
  question: "Which format?",
  options: ["A", "B"],
  allowText: true,
  status: "pending",
  answerChoice: null,
  answerText: null,
  answerMessageId: null,
  expiresAt: null,
  createdAt: "2026-11-30T10:00:00.000Z",
  resolvedAt: null,
  ...over,
});

describe("notification payloads", () => {
  it("flattens markdown and truncates for the lock screen", () => {
    const text = plainText("**Done**: run `npm test`\n- a\n- b\n```\ncode\n```", 60);
    expect(text).toContain("Done: run npm test");
    expect(text).not.toContain("`");
    expect(plainText("x".repeat(500)).length).toBe(240);
  });

  it("marks questions high priority with action buttons only when every option is short", () => {
    const q = message({ kind: "request", body: "Which format?" });
    const payload = buildPayload(thread, q, request({ options: ["DD/MM/YYYY", "MM/DD/YYYY"] }));
    expect(payload.kind).toBe("request");
    expect(payload.priority).toBe("high");
    expect(payload.requestId).toBe(3);
    expect(payload.options).toEqual(["DD/MM/YYYY", "MM/DD/YYYY"]);
    expect(payload.url).toBe("/t/7");
    expect(payload.tag).toBe("thread-7");

    const long = buildPayload(thread, q, request({ options: ["A fairly long option label here", "B"] }));
    expect(long.options).toBeUndefined();
  });

  it("treats plain agent text as a normal-priority update", () => {
    const payload = buildPayload(thread, message({ body: "Tests pass." }), null);
    expect(payload.kind).toBe("update");
    expect(payload.priority).toBe("normal");
    expect(payload.title).toBe("Import tool");
    expect(payload.body).toBe("Tests pass.");
  });

  it("encodes non-ascii ntfy header values", () => {
    expect(ntfyHeaderValue("Plain title")).toBe("Plain title");
    expect(ntfyHeaderValue("Fråga")).toMatch(/^=\?UTF-8\?B\?.+\?=$/);
  });
});
