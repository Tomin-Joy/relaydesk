"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, errorMessage } from "@/lib/client/api";
import AgentTokenReveal from "./AgentTokenReveal";

interface SetupInfo {
  done: boolean;
  needsSecret: boolean;
  secretConfigured: boolean;
}

export default function SetupForm() {
  const router = useRouter();
  const [info, setInfo] = useState<SetupInfo | null>(null);
  const [secret, setSecret] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPw, setConfirmPw] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [token, setToken] = useState<string | null>(null);

  useEffect(() => {
    api<SetupInfo>("/api/auth/setup")
      .then(setInfo)
      .catch((err) => setError(errorMessage(err)));
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (password !== confirmPw) {
      setError("The two passwords do not match.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await api<{ agentToken: string }>("/api/auth/setup", { method: "POST", json: { secret, password } });
      setToken(result.agentToken);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (token) {
    return (
      <div className="auth">
        <div className="auth-card">
          <div className="notice">Password saved and you are signed in on this device.</div>
          <AgentTokenReveal
            token={token}
            onDone={() => {
              router.replace("/");
              router.refresh();
            }}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="auth">
      <form className="auth-card card" onSubmit={submit}>
        <div className="auth-logo">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icons/icon-192.png" alt="" />
          Set up RelayDesk
        </div>
        <p className="help" style={{ marginTop: 0 }}>
          Choose the password you will use on your phone and PC. There is one account: yours.
        </p>
        {error ? <div className="error">{error}</div> : null}
        {info?.done ? <div className="notice">RelayDesk is already set up. Go to the sign-in page.</div> : null}
        {info?.needsSecret ? (
          <div className="field">
            <label className="label" htmlFor="secret">
              Setup secret
            </label>
            <input
              id="secret"
              className="input"
              type="password"
              autoComplete="off"
              value={secret}
              onChange={(e) => setSecret(e.target.value)}
            />
            <span className="help">
              {info.secretConfigured
                ? "The value of RELAYDESK_SETUP_SECRET on the server."
                : "The server has no RELAYDESK_SETUP_SECRET yet. Add that environment variable in your hosting dashboard, redeploy, then come back."}
            </span>
          </div>
        ) : null}
        <div className="field">
          <label className="label" htmlFor="password">
            Password
          </label>
          <input
            id="password"
            className="input"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <span className="help">At least 10 characters. A short sentence is easy to type and hard to guess.</span>
        </div>
        <div className="field">
          <label className="label" htmlFor="confirm">
            Repeat password
          </label>
          <input
            id="confirm"
            className="input"
            type="password"
            autoComplete="new-password"
            value={confirmPw}
            onChange={(e) => setConfirmPw(e.target.value)}
          />
        </div>
        <button className="btn btn-primary btn-block" disabled={busy || !password || !confirmPw || Boolean(info?.done)}>
          {busy ? "Saving..." : "Create password"}
        </button>
      </form>
    </div>
  );
}
