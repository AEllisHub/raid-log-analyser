/**
 * Everything the app remembers lives in this browser's IndexedDB:
 * settings, roster, history of analysed nights, saved analyses, and a cache of Warcraft Logs answers.
 * Use Settings > Export to move it to another computer or share it with another officer.
 */
import { clear, createStore, del, entries, get, keys, set } from 'idb-keyval';
import type { Cache } from '../api/wcl';

const cacheStore = createStore('raid-analyser-cache', 'wcl');
const dataStore = createStore('raid-analyser-data', 'data');

/** Keep Warcraft Logs answers for the most recent reports only, so the cache doesn't grow forever. */
const KEEP_REPORTS = 8;
const codeOf = (key: string) => (key.match(/report\/(?:[a-z-]+\/)*([A-Za-z0-9]{16})/) || [])[1];

export function browserCache(): Cache {
  return {
    async get(key) { try { return await get(key, cacheStore); } catch { return undefined; } },
    async set(key, value) { try { await set(key, value, cacheStore); } catch { /* storage full: carry on without caching */ } },
  };
}

export async function touchReports(codes: string[]) {
  const used: Record<string, number> = (await get('cacheUsed', dataStore)) || {};
  codes.forEach(c => { used[c] = Date.now(); });
  const keep = new Set(Object.entries(used).sort((a, b) => b[1] - a[1]).slice(0, KEEP_REPORTS).map(([c]) => c));
  Object.keys(used).forEach(c => { if (!keep.has(c)) delete used[c]; });
  await set('cacheUsed', used, dataStore);
  const all = (await keys(cacheStore)) as string[];
  // Percentiles saved for one day (see fetchParses) are dropped the next day.
  const today = new Date().toISOString().slice(0, 10);
  const stale = (k: string) => { const d = (k.match(/#(\d{4}-\d{2}-\d{2})$/) || [])[1]; return !!d && d < today; };
  await Promise.all(all.filter(k => { const c = codeOf(String(k)); return (c && !keep.has(c)) || stale(String(k)); }).map(k => del(k, cacheStore)));
}

export async function clearCache() { await clear(cacheStore); }

export const load = async <T>(key: string, fallback: T): Promise<T> => { try { const v = await get(key, dataStore); return v === undefined ? fallback : (v as T); } catch { return fallback; } };
export const save = (key: string, value: unknown) => set(key, value, dataStore).catch(() => {});
export const remove = (key: string) => del(key, dataStore).catch(() => {});

/** Everything except the cache, for export. */
export async function exportAll(): Promise<Record<string, unknown>> {
  const out: Record<string, unknown> = {};
  (await entries(dataStore)).forEach(([k, v]) => { if (String(k) !== 'cacheUsed' && !String(k).startsWith('analysis:') && !String(k).startsWith('replay')) out[String(k)] = v; });
  return out;
}
export async function importAll(data: Record<string, unknown>) {
  await Promise.all(Object.entries(data).map(([k, v]) => set(k, v, dataStore)));
}
