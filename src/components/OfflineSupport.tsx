"use client";
import { useEffect } from "react";
import { offlineSupported } from "@/lib/offline";

/** Registers the service worker that keeps read pages available offline. Exported site only. */
export default function OfflineSupport() {
  useEffect(() => {
    if (offlineSupported()) navigator.serviceWorker.register("/sw.js").catch(() => { /* Reading works online regardless. */ });
  }, []);
  return null;
}
