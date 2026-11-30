"use client";

import { useEffect } from "react";

/** Registers the service worker (push + notification taps). Silently does nothing where unsupported. */
export default function ServiceWorkerRegister() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => undefined);
  }, []);
  return null;
}
