"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, errorMessage } from "@/lib/client/api";
import { useLiveEvents } from "@/lib/client/events";
import { relativeTime } from "@/lib/client/time";
import type { ThreadSummary } from "@/lib/core/types";
import Icon from "./Icon";
import TopBar from "./TopBar";

export default function ThreadsScreen() {
  const router = useRouter();
  const [threads, setThreads] = useState<ThreadSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const archivedRef = useRef(showArchived);
  archivedRef.current = showArchived;

  const load = useCallback(async () => {
    try {
      const data = await api<{ threads: ThreadSummary[] }>(`/api/threads?archived=${archivedRef.current ? 1 : 0}`);
      setThreads(data.threads);
      setError(null);
    } catch (err) {
      setError(errorMessage(err));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, showArchived]);

  // Any new message changes previews and badges; reload once per burst.
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useLiveEvents(
    () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void load(), 150);
    },
    () => void load(),
  );

  async function createThread(e: React.FormEvent) {
    e.preventDefault();
    const title = newTitle.trim();
    if (!title) return;
    setBusy(true);
    try {
      const { thread } = await api<{ thread: ThreadSummary }>("/api/threads", { method: "POST", json: { title } });
      setNewTitle("");
      setCreating(false);
      router.push(`/t/${thread.id}`);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="app">
      <TopBar
        title="RelayDesk"
        right={
          <>
            <button
              className="icon-btn"
              aria-pressed={showArchived}
              onClick={() => setShowArchived((v) => !v)}
              title={showArchived ? "Showing archived threads too" : "Show archived threads"}
            >
              {showArchived ? "All" : "Active"}
            </button>
            <Link className="icon-btn" href="/settings" aria-label="Settings">
              <Icon name="gear" />
            </Link>
          </>
        }
      />
      <main className="content">
        <div className="container">
          {error ? <div className="error">{error}</div> : null}
          {creating ? (
            <form className="new-thread" onSubmit={createThread}>
              <input
                className="input"
                autoFocus
                placeholder="What is this thread about?"
                value={newTitle}
                maxLength={120}
                onChange={(e) => setNewTitle(e.target.value)}
              />
              <button className="btn btn-primary" disabled={busy || !newTitle.trim()}>
                Create
              </button>
              <button type="button" className="btn" onClick={() => setCreating(false)}>
                Cancel
              </button>
            </form>
          ) : (
            <div className="new-thread">
              <button className="btn btn-block" onClick={() => setCreating(true)}>
                + New thread
              </button>
            </div>
          )}

          {threads === null ? (
            <div className="loading">
              <div className="spinner" />
            </div>
          ) : threads.length === 0 ? (
            <div className="empty">
              <p>No threads yet.</p>
              <p className="small">
                Each Claude session opens its own thread when it needs you. You can also start one to leave
                instructions for the next session.
              </p>
            </div>
          ) : (
            <div className="thread-list">
              {threads.map((t) => (
                <ThreadItem key={t.id} thread={t} />
              ))}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}

function ThreadItem({ thread }: { thread: ThreadSummary }) {
  const last = thread.last;
  let preview = "No messages yet";
  if (last) {
    const prefix = last.kind === "request" ? "Question: " : last.sender === "user" ? "You: " : "";
    preview = prefix + last.body.replace(/\s+/g, " ");
  }
  return (
    <Link href={`/t/${thread.id}`} className="thread-item">
      <div className="thread-item-main">
        <div className="thread-title">{thread.title}</div>
        <div className="thread-preview">{preview}</div>
      </div>
      <div className="thread-meta">
        <span>{relativeTime(thread.updatedAt)}</span>
        {thread.pending > 0 ? <span className="badge badge-pending">Needs you</span> : null}
        {thread.pending === 0 && thread.unread > 0 ? <span className="badge badge-unread">{thread.unread}</span> : null}
        {thread.status === "archived" ? <span className="badge badge-archived">Archived</span> : null}
      </div>
    </Link>
  );
}
