/**
 * Keeps the team link fresh. Browsers and GitHub Pages hold on to an old copy of the page for a while, so on the
 * website the app asks for version.txt (never cached) and, if a newer build is out, loads it.
 * Does nothing for a file opened from disk.
 */
import { useEffect, useState } from 'react';

async function latest(): Promise<string | null> {
  try {
    const r = await fetch(`version.txt?t=${Date.now()}`, { cache: 'no-store' });
    const t = r.ok ? (await r.text()).trim() : '';
    return /^\d{10,}$/.test(t) ? t : null;
  } catch { return null; }
}
const loadNewest = (id: string) => window.location.replace(`${window.location.pathname}?v=${id}${window.location.hash}`);

/** Returns true when a newer version is out and couldn't be loaded automatically (shows a Reload banner). */
export function useNewVersion(): { stale: boolean; reload: () => void } {
  const [id, setId] = useState<string | null>(null);
  useEffect(() => {
    if (!/^https?:$/.test(window.location.protocol)) return;
    let first = true;
    const check = async () => {
      const v = await latest();
      if (!v || +v <= +__BUILD_ID__) return;
      // On opening the page, switch straight to the newest build (once per build, so a slow CDN can't cause a loop).
      let tried = '';
      try { tried = sessionStorage.getItem('triedBuild') || ''; } catch { /* private mode */ }
      if (first && tried !== v) { try { sessionStorage.setItem('triedBuild', v); } catch { /* ignore */ } loadNewest(v); return; }
      setId(v);
    };
    check().finally(() => { first = false; });
    const t = window.setInterval(check, 5 * 60e3);
    const vis = () => { if (document.visibilityState === 'visible') check(); };
    document.addEventListener('visibilitychange', vis);
    return () => { window.clearInterval(t); document.removeEventListener('visibilitychange', vis); };
  }, []);
  return { stale: !!id, reload: () => id && loadNewest(id) };
}
