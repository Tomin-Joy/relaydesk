"use client";

import { useState } from "react";
import type { Message, RequestInfo } from "@/lib/core/types";
import Markdown from "./Markdown";

export default function RequestCard({
  message,
  request,
  busy,
  onAnswer,
}: {
  message: Message;
  request: RequestInfo | null;
  busy: boolean;
  onAnswer: (choice: string | null, text: string | null) => Promise<void>;
}) {
  const [other, setOther] = useState(false);
  const [text, setText] = useState("");
  const status = request?.status ?? "pending";
  const options = request?.options ?? ((message.meta.options as string[] | undefined) ?? []);
  const allowText = request?.allowText ?? (message.meta.allowText as boolean | undefined) ?? true;
  const context = typeof message.meta.context === "string" ? message.meta.context : null;
  const resolved = status !== "pending";
  const label =
    status === "pending" ? "Needs your answer" : status === "answered" ? "Answered" : status === "cancelled" ? "Withdrawn" : "Expired";

  async function sendText(e: React.FormEvent) {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    await onAnswer(null, t);
    setText("");
  }

  return (
    <div className={`request-card ${resolved ? "resolved" : ""}`}>
      <div className="request-label">{label}</div>
      <Markdown text={message.body} />
      {context ? (
        <div className="request-context">
          <Markdown text={context} />
        </div>
      ) : null}
      {options.length > 0 ? (
        <div className="options">
          {options.map((o) => (
            <button
              key={o}
              type="button"
              className={`option-btn ${request?.answerChoice === o ? "chosen" : ""}`}
              disabled={resolved || busy}
              onClick={() => void onAnswer(o, null)}
            >
              {o}
            </button>
          ))}
        </div>
      ) : null}
      {!resolved && allowText ? (
        other || options.length === 0 ? (
          <form className="request-other" onSubmit={sendText}>
            <input
              className="input"
              placeholder="Type your answer"
              value={text}
              autoFocus={other}
              onChange={(e) => setText(e.target.value)}
            />
            <button className="btn btn-primary" disabled={busy || !text.trim()}>
              Send
            </button>
          </form>
        ) : (
          <div className="request-other">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOther(true)}>
              Something else...
            </button>
          </div>
        )
      ) : null}
      {status === "answered" && request?.answerText ? (
        <div className="request-status">
          {request.answerChoice ? "Note: " : "Your answer: "}
          {request.answerText}
        </div>
      ) : null}
      {status === "pending" && request?.expiresAt ? (
        <div className="request-status">Expires {new Date(request.expiresAt).toLocaleString()}</div>
      ) : null}
    </div>
  );
}
