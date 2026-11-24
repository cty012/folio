"use client";
import { useEffect, useState } from "react";
import { ASSETS_CACHE, PAGES_CACHE, offlineKey, offlineSupported } from "@/lib/offline";
import { fill, isoDate } from "@/lib/format";
import { Icon } from "./Icons";
import { useLabels } from "./Labels";

/** Saves every chapter of a novel for reading without a connection, or removes the saved copy. */
export default function OfflineCopy({ novelId, chapters }: { novelId: string; chapters: number[] }) {
  const t = useLabels();
  const [supported, setSupported] = useState(false);
  const [saved, setSaved] = useState<{ at: string } | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [failed, setFailed] = useState(false);
  const pages = [`/novels/${novelId}/`, `/novels/${novelId}/search.json`, ...chapters.map(number => `/novels/${novelId}/chapter-${number}/`)];
  useEffect(() => {
    setSupported(offlineSupported());
    try { setSaved(JSON.parse(localStorage.getItem(offlineKey(novelId)) || "null")); } catch { /* Not saved. */ }
  }, [novelId]);
  if (!supported) return null;

  async function save() {
    setFailed(false); setProgress({ done: 0, total: pages.length });
    const cache = await caches.open(PAGES_CACHE), assets = await caches.open(ASSETS_CACHE);
    let done = 0, errors = 0, assetsKept = false;
    const queue = [...pages];
    const worker = async () => {
      for (let url = queue.shift(); url; url = queue.shift()) {
        try {
          const response = await fetch(url, { cache: "no-cache" });
          if (!response.ok) throw new Error(String(response.status));
          // Keep the scripts and styles a chapter page needs, so saved pages also work as pages.
          if (url.includes("/chapter-") && !assetsKept) {
            assetsKept = true;
            const html = await response.clone().text();
            await Promise.all([...new Set(html.match(/\/_next\/static\/[^"'\s)]+/g) ?? [])].map(async asset => { if (!await assets.match(asset)) await assets.add(asset).catch(() => {}); }));
          }
          await cache.put(new URL(url, location.href).href, response);
        } catch { errors++; }
        setProgress({ done: ++done, total: pages.length });
      }
    };
    await Promise.all(Array.from({ length: 4 }, worker));
    setProgress(null);
    if (errors) { setFailed(true); return; }
    const record = { at: new Date().toISOString() };
    try { localStorage.setItem(offlineKey(novelId), JSON.stringify(record)); } catch { /* Saved, but not remembered as saved. */ }
    setSaved(record);
  }
  async function remove() {
    const cache = await caches.open(PAGES_CACHE);
    await Promise.all(pages.map(url => cache.delete(new URL(url, location.href).href)));
    try { localStorage.removeItem(offlineKey(novelId)); } catch { /* Already gone. */ }
    setSaved(null);
  }

  if (progress) return <span className="offline-copy" role="status"><Icon name="download" size={15} />{fill(t.saving_offline, progress)}</span>;
  if (saved) return <span className="offline-copy saved">
    <Icon name="check" size={15} /><span>{fill(t.saved_offline, { date: isoDate(saved.at) })}</span>
    <button className="text-button" onClick={save}>{t.update_offline}</button>
    <button className="text-button" onClick={remove}>{t.remove_offline}</button>
  </span>;
  return <>
    <button className="button subtle" onClick={save}><Icon name="download" size={15} />{t.save_offline}</button>
    {failed && <span className="offline-copy failed" role="alert">{t.offline_failed}</span>}
  </>;
}
