"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api, errorMessage } from "@/lib/client/api";
import { currentSubscription, isIos, isStandalone, pushSupported, subscribePush, unsubscribePush } from "@/lib/client/push";
import type { PublicSettings } from "@/lib/core/types";
import AgentTokenReveal from "./AgentTokenReveal";
import Icon from "./Icon";
import TopBar from "./TopBar";

type PushState = "unknown" | "unsupported" | "denied" | "off" | "on";

interface NotifyResult {
  push: { sent: number; failed: number; removed: number };
  ntfy: "sent" | "skipped" | "failed";
}

export default function SettingsScreen() {
  const [s, setS] = useState<PublicSettings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pushState, setPushState] = useState<PushState>("unknown");
  const [pushBusy, setPushBusy] = useState(false);
  const [ntfyUrl, setNtfyUrl] = useState("");
  const [ntfyTopic, setNtfyTopic] = useState("");
  const [ntfyToken, setNtfyToken] = useState("");
  const [publicUrl, setPublicUrl] = useState("");
  const [saving, setSaving] = useState(false);
  const [curPw, setCurPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [confirmPw, setConfirmPw] = useState("");
  const [newToken, setNewToken] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await api<PublicSettings>("/api/settings");
      setS(data);
      setNtfyUrl(data.ntfyUrl);
      setNtfyTopic(data.ntfyTopic);
      setPublicUrl(data.publicUrl);
      setError(null);
    } catch (err) {
      setError(errorMessage(err));
    }
  }, []);

  const detectPush = useCallback(async () => {
    if (!pushSupported()) {
      setPushState("unsupported");
      return;
    }
    if (Notification.permission === "denied") {
      setPushState("denied");
      return;
    }
    setPushState((await currentSubscription()) ? "on" : "off");
  }, []);

  useEffect(() => {
    void load();
    void detectPush();
  }, [load, detectPush]);

  function flash(message: string) {
    setNotice(message);
    setError(null);
    setTimeout(() => setNotice(null), 4000);
  }

  async function togglePush() {
    setPushBusy(true);
    try {
      if (pushState === "on") {
        await unsubscribePush();
        flash("This device will no longer get push notifications.");
      } else {
        await subscribePush();
        flash("Push notifications are on for this device.");
      }
      await detectPush();
      await load();
    } catch (err) {
      setError(errorMessage(err));
      await detectPush();
    } finally {
      setPushBusy(false);
    }
  }

  async function sendTest() {
    try {
      const r = await api<NotifyResult>("/api/push/test", { method: "POST" });
      flash(`Test sent: ${r.push.sent} push device(s)${r.push.removed ? `, ${r.push.removed} stale removed` : ""}; ntfy ${r.ntfy}.`);
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  async function saveNtfy(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const data = await api<PublicSettings>("/api/settings", {
        method: "PATCH",
        json: { ntfyUrl, ntfyTopic, ntfyToken: ntfyToken ? ntfyToken : null, publicUrl },
      });
      setS(data);
      setNtfyToken("");
      flash("Saved.");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function clearNtfyToken() {
    try {
      setS(await api<PublicSettings>("/api/settings", { method: "PATCH", json: { ntfyToken: "" } }));
      flash("ntfy token removed.");
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  function generateTopic() {
    const alphabet = "abcdefghijkmnpqrstuvwxyz23456789";
    const bytes = crypto.getRandomValues(new Uint8Array(14));
    let topic = "relaydesk-";
    bytes.forEach((b) => {
      topic += alphabet[b % alphabet.length];
    });
    setNtfyTopic(topic);
  }

  async function savePref(patch: { notifyRequests?: boolean; notifyUpdates?: boolean }) {
    try {
      setS(await api<PublicSettings>("/api/settings", { method: "PATCH", json: patch }));
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  async function changePassword(e: React.FormEvent) {
    e.preventDefault();
    if (newPw !== confirmPw) {
      setError("The new passwords do not match.");
      return;
    }
    setSaving(true);
    try {
      await api("/api/auth/password", { method: "POST", json: { current: curPw, next: newPw } });
      setCurPw("");
      setNewPw("");
      setConfirmPw("");
      flash("Password changed. Other devices were signed out.");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function rotateToken() {
    if (s?.agentTokenHint && !window.confirm("Generate a new agent token? The old one stops working immediately.")) return;
    try {
      const r = await api<{ token: string }>("/api/settings/agent-token", { method: "POST" });
      setNewToken(r.token);
      await load();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  async function signOut() {
    await api("/api/auth/logout", { method: "POST" }).catch(() => undefined);
    window.location.href = "/login";
  }

  const pushHelp: Record<PushState, string> = {
    unknown: "Checking this browser...",
    unsupported: isIos()
      ? isStandalone()
        ? "This iPhone browser cannot receive push here. Make sure the app is opened from the Home Screen icon over https."
        : "On iPhone, add RelayDesk to the Home Screen first (Share, then Add to Home Screen), open it from there and enable push."
      : "Push needs https (or localhost) and a modern browser. Over plain http, use ntfy below instead.",
    denied: "Notifications are blocked for this site in the browser settings. Allow them there, then try again.",
    off: "Get a notification on this device whenever Claude asks you something.",
    on: "This device receives push notifications.",
  };

  return (
    <div className="app">
      <TopBar
        title="Settings"
        left={
          <Link href="/" className="icon-btn" aria-label="Back">
            <Icon name="back" />
          </Link>
        }
      />
      <main className="content">
        <div className="container">
          {error ? <div className="error">{error}</div> : null}
          {notice ? <div className="notice">{notice}</div> : null}
          {!s ? (
            <div className="loading">
              <div className="spinner" />
            </div>
          ) : (
            <>
              <section className="card">
                <h2 className="section-title">Notifications on this device</h2>
                <p className="help" style={{ marginTop: 0 }}>
                  {pushHelp[pushState]}
                </p>
                <div className="row">
                  <button
                    className={`btn ${pushState === "on" ? "" : "btn-primary"}`}
                    disabled={pushBusy || pushState === "unsupported" || pushState === "denied" || pushState === "unknown"}
                    onClick={togglePush}
                  >
                    {pushState === "on" ? "Turn off on this device" : "Enable push notifications"}
                  </button>
                  <button className="btn" onClick={sendTest} disabled={s.pushDevices === 0 && !s.ntfyTopic}>
                    Send a test
                  </button>
                </div>
                <p className="help">
                  {s.pushDevices} device{s.pushDevices === 1 ? "" : "s"} registered for push.
                </p>
              </section>

              <section className="card">
                <h2 className="section-title">What to notify about</h2>
                <label className="switch">
                  <span>Questions that need my answer</span>
                  <input
                    type="checkbox"
                    checked={s.notifyRequests}
                    onChange={(e) => void savePref({ notifyRequests: e.target.checked })}
                  />
                </label>
                <label className="switch">
                  <span>Progress updates and results</span>
                  <input
                    type="checkbox"
                    checked={s.notifyUpdates}
                    onChange={(e) => void savePref({ notifyUpdates: e.target.checked })}
                  />
                </label>
              </section>

              <form className="card" onSubmit={saveNtfy}>
                <h2 className="section-title">ntfy (works without https)</h2>
                <p className="help" style={{ marginTop: 0 }}>
                  Install the free ntfy app on your phone, subscribe to the topic below, and RelayDesk posts a
                  notification there too. Keep the topic long and random: anyone who knows it can read it.
                </p>
                <div className="field">
                  <label className="label" htmlFor="ntfyTopic">
                    Topic
                  </label>
                  <div className="row">
                    <input
                      id="ntfyTopic"
                      className="input grow"
                      value={ntfyTopic}
                      placeholder="empty = ntfy off"
                      onChange={(e) => setNtfyTopic(e.target.value)}
                    />
                    <button type="button" className="btn btn-sm" onClick={generateTopic}>
                      Generate
                    </button>
                  </div>
                </div>
                <div className="field">
                  <label className="label" htmlFor="ntfyUrl">
                    Server
                  </label>
                  <input id="ntfyUrl" className="input" value={ntfyUrl} onChange={(e) => setNtfyUrl(e.target.value)} />
                </div>
                <div className="field">
                  <label className="label" htmlFor="ntfyToken">
                    Access token (optional) {s.ntfyTokenSet ? <span className="ok small">set</span> : null}
                  </label>
                  <div className="row">
                    <input
                      id="ntfyToken"
                      className="input grow"
                      type="password"
                      autoComplete="off"
                      value={ntfyToken}
                      placeholder={s.ntfyTokenSet ? "leave empty to keep the current token" : "only for protected topics"}
                      onChange={(e) => setNtfyToken(e.target.value)}
                    />
                    {s.ntfyTokenSet ? (
                      <button type="button" className="btn btn-sm" onClick={clearNtfyToken}>
                        Remove
                      </button>
                    ) : null}
                  </div>
                </div>
                <div className="field">
                  <label className="label" htmlFor="publicUrl">
                    Public URL of this app (for links in ntfy)
                  </label>
                  <input
                    id="publicUrl"
                    className="input"
                    value={publicUrl}
                    placeholder="empty = detect from the request"
                    onChange={(e) => setPublicUrl(e.target.value)}
                  />
                </div>
                <button className="btn btn-primary" disabled={saving}>
                  Save
                </button>
              </form>

              <section className="card">
                <h2 className="section-title">Agent access</h2>
                <p className="help" style={{ marginTop: 0 }}>
                  Claude authenticates with a bearer token.{" "}
                  {s.agentTokenHint ? (
                    <>
                      Current token ends in <span className="mono">{s.agentTokenHint}</span>.
                    </>
                  ) : (
                    "No token yet."
                  )}
                </p>
                {newToken ? <AgentTokenReveal token={newToken} /> : null}
                <button className="btn" onClick={rotateToken}>
                  {s.agentTokenHint ? "Generate a new token" : "Generate token"}
                </button>
              </section>

              <form className="card" onSubmit={changePassword}>
                <h2 className="section-title">Password</h2>
                <div className="field">
                  <label className="label" htmlFor="curPw">
                    Current password
                  </label>
                  <input
                    id="curPw"
                    className="input"
                    type="password"
                    autoComplete="current-password"
                    value={curPw}
                    onChange={(e) => setCurPw(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label className="label" htmlFor="newPw">
                    New password
                  </label>
                  <input
                    id="newPw"
                    className="input"
                    type="password"
                    autoComplete="new-password"
                    value={newPw}
                    onChange={(e) => setNewPw(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label className="label" htmlFor="confirmPw">
                    Repeat new password
                  </label>
                  <input
                    id="confirmPw"
                    className="input"
                    type="password"
                    autoComplete="new-password"
                    value={confirmPw}
                    onChange={(e) => setConfirmPw(e.target.value)}
                  />
                </div>
                <div className="row row-between">
                  <button className="btn btn-primary" disabled={saving || !curPw || !newPw || !confirmPw}>
                    Change password
                  </button>
                  <button type="button" className="btn btn-ghost" onClick={signOut}>
                    Sign out
                  </button>
                </div>
              </form>

              <p className="help" style={{ textAlign: "center" }}>
                RelayDesk {s.version} &middot; database: {s.dbMode}
              </p>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
