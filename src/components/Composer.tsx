"use client";

import { useEffect, useRef, useState } from "react";
import type { RequestInfo } from "@/lib/core/types";
import Icon from "./Icon";

export default function Composer({
  onSend,
  replyingTo,
  onDetach,
  disabled,
}: {
  onSend: (text: string) => Promise<void>;
  replyingTo: RequestInfo | null;
  onDetach: () => void;
  disabled?: boolean;
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [touch, setTouch] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    setTouch(window.matchMedia("(pointer: coarse)").matches);
  }, []);

  function resize() {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }

  async function send() {
    const t = text.trim();
    if (!t || busy) return;
    setBusy(true);
    try {
      await onSend(t);
      setText("");
      requestAnimationFrame(resize);
    } finally {
      setBusy(false);
      ref.current?.focus();
    }
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    // Desktop: Enter sends, Shift+Enter breaks the line. Touch keyboards: Enter breaks the line, the button sends.
    if (e.key === "Enter" && !e.shiftKey && (!touch || e.ctrlKey)) {
      e.preventDefault();
      void send();
    }
  }

  return (
    <div className="composer">
      {replyingTo ? (
        <div className="composer-chip">
          <span>Answering: {replyingTo.question}</span>
          <button
            type="button"
            className="icon-btn"
            style={{ minWidth: 28, height: 28 }}
            onClick={onDetach}
            aria-label="Send as a separate message instead"
            title="Send as a separate message instead"
          >
            <Icon name="close" size={16} />
          </button>
        </div>
      ) : null}
      <div className="composer-row">
        <textarea
          ref={ref}
          className="textarea"
          rows={1}
          placeholder={replyingTo ? "Type your answer..." : "Message or instruction for Claude..."}
          value={text}
          disabled={disabled}
          onChange={(e) => {
            setText(e.target.value);
            resize();
          }}
          onKeyDown={onKeyDown}
        />
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => void send()}
          disabled={disabled || busy || !text.trim()}
          aria-label="Send"
        >
          <Icon name="send" />
        </button>
      </div>
    </div>
  );
}
