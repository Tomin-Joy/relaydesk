"use client";

import { useEffect, useRef } from "react";
import type { EventPayload } from "@/lib/core/types";

/**
 * Subscribes to /api/events while the page is visible. The server closes the stream every ~50 s (serverless
 * limit); EventSource reconnects on its own and the cursor keeps the gap closed. When the tab comes back into
 * view, onResume lets the screen refetch what it missed.
 */
export function useLiveEvents(onEvent: (payload: EventPayload) => void, onResume?: () => void): void {
  const eventRef = useRef(onEvent);
  const resumeRef = useRef(onResume);
  eventRef.current = onEvent;
  resumeRef.current = onResume;

  useEffect(() => {
    let source: EventSource | null = null;
    let closed = false;
    let lastId = -1;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;

    const connect = () => {
      if (closed || source || document.visibilityState === "hidden") return;
      source = new EventSource(`/api/events?after=${lastId}`);
      source.addEventListener("ready", (ev) => {
        try {
          const data = JSON.parse((ev as MessageEvent).data) as { cursor: number };
          if (lastId < 0) lastId = data.cursor;
        } catch {
          /* ignore */
        }
      });
      source.addEventListener("message", (ev) => {
        try {
          const payload = JSON.parse((ev as MessageEvent).data) as EventPayload;
          lastId = Math.max(lastId, payload.message.id);
          eventRef.current(payload);
        } catch {
          /* ignore malformed event */
        }
      });
      source.onerror = () => {
        // Let EventSource retry on its own for ordinary drops; rebuild it when it gave up (CLOSED).
        if (source && source.readyState === EventSource.CLOSED) {
          source = null;
          if (!closed) retryTimer = setTimeout(connect, 3000);
        }
      };
    };

    const disconnect = () => {
      if (retryTimer) clearTimeout(retryTimer);
      source?.close();
      source = null;
    };

    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        if (!source) {
          connect();
          resumeRef.current?.();
        }
      } else {
        disconnect();
      }
    };

    connect();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("online", onVisibility);
    window.addEventListener("focus", onVisibility);
    return () => {
      closed = true;
      disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("online", onVisibility);
      window.removeEventListener("focus", onVisibility);
    };
  }, []);
}
