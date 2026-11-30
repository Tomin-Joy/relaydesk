"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, errorMessage } from "@/lib/client/api";
import { useLiveEvents } from "@/lib/client/events";
import { dayKey, formatDay, formatTime } from "@/lib/client/time";
import type { EventPayload, Message, RequestInfo, ThreadDetail } from "@/lib/core/types";
import Composer from "./Composer";
import Icon from "./Icon";
import Markdown from "./Markdown";
import RequestCard from "./RequestCard";
import TopBar from "./TopBar";

type AnswerResult = { message: Message; request: RequestInfo | null };

export default function ThreadScreen({ id }: { id: number }) {
  const router = useRouter();
  const [detail, setDetail] = useState<ThreadDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [detachedFrom, setDetachedFrom] = useState<number | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  const lastReadSent = useRef(0);

  const markRead = useCallback(
    (upTo: number) => {
      if (upTo <= lastReadSent.current) return;
      lastReadSent.current = upTo;
      void api(`/api/threads/${id}/read`, { method: "POST", json: { upTo } }).catch(() => undefined);
    },
    [id],
  );

  const load = useCallback(async () => {
    try {
      const data = await api<ThreadDetail>(`/api/threads/${id}`);
      setDetail(data);
      setError(null);
      const last = data.messages[data.messages.length - 1];
      if (last) markRead(last.id);
    } catch (err) {
      setError(errorMessage(err));
    }
  }, [id, markRead]);

  useEffect(() => {
    void load();
  }, [load]);

  /** Merge one message (and the request it touches) into the local state, de-duplicated by id. */
  const merge = useCallback((message: Message, request: RequestInfo | null) => {
    setDetail((prev) => {
      if (!prev) return prev;
      const messages = prev.messages.some((m) => m.id === message.id)
        ? prev.messages.map((m) => (m.id === message.id ? message : m))
        : [...prev.messages, message].sort((a, b) => a.id - b.id);
      let requests = prev.requests;
      if (request) {
        requests = prev.requests.some((r) => r.id === request.id)
          ? prev.requests.map((r) => (r.id === request.id ? request : r))
          : [...prev.requests, request];
      }
      return { ...prev, messages, requests };
    });
  }, []);

  useLiveEvents(
    (payload: EventPayload) => {
      if (payload.message.threadId !== id) return;
      merge(payload.message, payload.request);
      if (payload.message.sender !== "user") markRead(payload.message.id);
      const event = payload.message.meta.event;
      if (event === "renamed" || event === "archived" || event === "active") void load();
    },
    () => void load(),
  );

  // Keep the view pinned to the newest message unless the user scrolled up.
  const count = detail?.messages.length ?? 0;
  useEffect(() => {
    const el = listRef.current;
    if (el && atBottom.current) requestAnimationFrame(() => el.scrollTo({ top: el.scrollHeight }));
  }, [count]);

  const requestsByMessage = useMemo(() => {
    const map = new Map<number, RequestInfo>();
    for (const r of detail?.requests ?? []) map.set(r.messageId, r);
    return map;
  }, [detail?.requests]);

  const pending = useMemo(() => (detail?.requests ?? []).filter((r) => r.status === "pending"), [detail?.requests]);
  const replyingTo = pending.length ? pending[pending.length - 1] : null;
  const activeReply = replyingTo && detachedFrom !== replyingTo.id ? replyingTo : null;

  async function send(text: string) {
    setBusy(true);
    try {
      const result = await api<AnswerResult>(`/api/threads/${id}/messages`, {
        method: "POST",
        json: activeReply ? { body: text, answersRequestId: activeReply.id } : { body: text },
      });
      merge(result.message, result.request);
      setDetachedFrom(null);
      setError(null);
    } catch (err) {
      setError(errorMessage(err));
      throw err;
    } finally {
      setBusy(false);
    }
  }

  async function answer(requestId: number, choice: string | null, text: string | null) {
    setBusy(true);
    try {
      const result = await api<AnswerResult>(`/api/requests/${requestId}/answer`, {
        method: "POST",
        json: { choice, text },
      });
      merge(result.message, result.request);
      setError(null);
    } catch (err) {
      setError(errorMessage(err));
      void load();
    } finally {
      setBusy(false);
    }
  }

  async function rename() {
    setMenuOpen(false);
    const title = window.prompt("Thread title", detail?.thread.title ?? "");
    if (!title || !title.trim()) return;
    try {
      await api(`/api/threads/${id}`, { method: "PATCH", json: { title: title.trim() } });
      void load();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  async function toggleArchive() {
    setMenuOpen(false);
    const status = detail?.thread.status === "archived" ? "active" : "archived";
    try {
      await api(`/api/threads/${id}`, { method: "PATCH", json: { status } });
      void load();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  async function remove() {
    setMenuOpen(false);
    if (!window.confirm("Delete this thread and all its messages?")) return;
    try {
      await api(`/api/threads/${id}`, { method: "DELETE" });
      router.replace("/");
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  const thread = detail?.thread;
  const subtitle = thread
    ? thread.status === "archived"
      ? "Archived"
      : pending.length
        ? `${pending.length} question${pending.length > 1 ? "s" : ""} waiting`
        : undefined
    : undefined;

  return (
    <div className="app">
      <TopBar
        title={thread?.title ?? "Thread"}
        subtitle={subtitle}
        onTitleClick={thread ? rename : undefined}
        left={
          <Link href="/" className="icon-btn" aria-label="Back to threads">
            <Icon name="back" />
          </Link>
        }
        right={
          <div className="menu-wrap">
            <button className="icon-btn" aria-label="Thread menu" onClick={() => setMenuOpen((v) => !v)}>
              <Icon name="more" />
            </button>
            {menuOpen ? (
              <div className="menu" onMouseLeave={() => setMenuOpen(false)}>
                <button onClick={rename}>Rename</button>
                <button onClick={toggleArchive}>{thread?.status === "archived" ? "Reopen" : "Archive"}</button>
                <button className="danger" onClick={remove}>
                  Delete
                </button>
              </div>
            ) : null}
          </div>
        }
      />
      <main
        className="content"
        ref={listRef}
        onScroll={(e) => {
          const el = e.currentTarget;
          atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
      >
        {error ? (
          <div className="container" style={{ paddingBottom: 0 }}>
            <div className="error">{error}</div>
          </div>
        ) : null}
        {!detail ? (
          <div className="loading">
            <div className="spinner" />
          </div>
        ) : detail.messages.length === 0 ? (
          <div className="empty">Nothing here yet. Write an instruction below; Claude reads it when it checks this thread.</div>
        ) : (
          <div className="messages">
            {detail.messages.map((m, i) => {
              const prev = detail.messages[i - 1];
              const showDay = !prev || dayKey(prev.createdAt) !== dayKey(m.createdAt);
              return (
                <MessageRow
                  key={m.id}
                  message={m}
                  request={requestsByMessage.get(m.id) ?? null}
                  showDay={showDay}
                  busy={busy}
                  onAnswer={answer}
                />
              );
            })}
          </div>
        )}
      </main>
      <Composer
        onSend={send}
        replyingTo={activeReply}
        onDetach={() => setDetachedFrom(replyingTo?.id ?? null)}
        disabled={!detail}
      />
    </div>
  );
}

function MessageRow({
  message,
  request,
  showDay,
  busy,
  onAnswer,
}: {
  message: Message;
  request: RequestInfo | null;
  showDay: boolean;
  busy: boolean;
  onAnswer: (requestId: number, choice: string | null, text: string | null) => Promise<void>;
}) {
  const day = showDay ? <div className="day-sep">{formatDay(message.createdAt)}</div> : null;
  if (message.sender === "system" || message.kind === "event") {
    return (
      <>
        {day}
        <div className="msg msg-system">{message.body}</div>
      </>
    );
  }
  if (message.kind === "request") {
    return (
      <>
        {day}
        <div className="msg msg-agent">
          <RequestCard
            message={message}
            request={request}
            busy={busy}
            onAnswer={(choice, text) => onAnswer(request?.id ?? Number(message.meta.requestId), choice, text)}
          />
          <div className="msg-time">{formatTime(message.createdAt)}</div>
        </div>
      </>
    );
  }
  const mine = message.sender === "user";
  return (
    <>
      {day}
      <div className={`msg ${mine ? "msg-user" : "msg-agent"}`}>
        <div className="bubble">
          {message.kind === "answer" && typeof message.meta.choice === "string" ? (
            <div>
              <strong>{message.meta.choice}</strong>
              {typeof message.meta.text === "string" && message.meta.text ? <div>{message.meta.text}</div> : null}
            </div>
          ) : (
            <Markdown text={message.body} />
          )}
        </div>
        <div className="msg-time">{formatTime(message.createdAt)}</div>
      </div>
    </>
  );
}
