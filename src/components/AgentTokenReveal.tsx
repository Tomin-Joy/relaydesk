"use client";

import { useEffect, useState } from "react";

/** Shows a freshly generated agent token once, with the command that stores it on the PC for Claude. */
export default function AgentTokenReveal({ token, onDone }: { token: string; onDone?: () => void }) {
  const [origin, setOrigin] = useState("https://your-relaydesk-url");
  const [copied, setCopied] = useState<"token" | "cmd" | null>(null);

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  const command = `node "$env:USERPROFILE\\.claude\\skills\\relaydesk\\scripts\\relay.mjs" config --url "${origin}" --token "${token}"`;

  async function copy(what: "token" | "cmd") {
    try {
      await navigator.clipboard.writeText(what === "token" ? token : command);
      setCopied(what);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      window.prompt("Copy this:", what === "token" ? token : command);
    }
  }

  return (
    <div className="card">
      <h2 className="section-title">Agent token (shown once)</h2>
      <p className="help">
        This is what Claude uses to post into RelayDesk. Store it on your PC by running the command below in a
        PowerShell window (the RelayDesk setup script installs that file). If you lose it, generate a new one in
        Settings.
      </p>
      <code className="token-box mono">{token}</code>
      <div className="row" style={{ marginTop: 10 }}>
        <button type="button" className="btn btn-sm" onClick={() => copy("token")}>
          {copied === "token" ? "Copied" : "Copy token"}
        </button>
        <button type="button" className="btn btn-sm" onClick={() => copy("cmd")}>
          {copied === "cmd" ? "Copied" : "Copy PC command"}
        </button>
      </div>
      <pre className="cmd mono">{command}</pre>
      {onDone ? (
        <button type="button" className="btn btn-primary btn-block" style={{ marginTop: 14 }} onClick={onDone}>
          I saved it, continue
        </button>
      ) : null}
    </div>
  );
}
