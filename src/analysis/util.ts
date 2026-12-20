export const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
export const mean = (a: number[]): number | null => (a.length ? sum(a) / a.length : null);
export const median = (a: number[]): number | null => {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
export const rnd = (x: number, d = 0) => { const m = 10 ** d; return Math.round(x * m) / m; };
export const mmss = (s: number) => { s = Math.round(s); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
export const pct = (x: number | null | undefined, d = 0) => (x === null || x === undefined || isNaN(x) ? '–' : `${(100 * x).toFixed(d)}%`);
export function countBy<T>(items: T[], key: (t: T) => string | undefined | null) {
  const c: Record<string, number> = {};
  items.forEach(i => { const k = key(i); if (k) c[k] = (c[k] || 0) + 1; });
  return c;
}
export function topKey(c: Record<string, number>): string | null {
  let best: string | null = null, bv = -Infinity;
  for (const k of Object.keys(c)) if (c[k] > bv) { bv = c[k]; best = k; }
  return best;
}
export function groupBy<T>(items: T[], key: (t: T) => string): Record<string, T[]> {
  const g: Record<string, T[]> = {};
  items.forEach(i => { (g[key(i)] = g[key(i)] || []).push(i); });
  return g;
}
/** Total length of the union of [a,b] intervals clipped to [start,end]. */
export function coverage(intervals: [number, number][], start: number, end: number): number {
  const iv = intervals.map(([a, b]) => [Math.max(a, start), Math.min(b, end)] as [number, number]).filter(([a, b]) => b > a).sort((x, y) => x[0] - y[0]);
  let total = 0, cs = -Infinity, ce = -Infinity;
  for (const [a, b] of iv) {
    if (a > ce) { if (ce > cs) total += ce - cs; cs = a; ce = b; } else ce = Math.max(ce, b);
  }
  if (ce > cs) total += ce - cs;
  return end > start ? total / (end - start) : 0;
}
/** Date of a timestamp in the guild's time zone, as YYYY-MM-DD. */
export function dayOf(ms: number, timeZone: string) {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms));
}
export function niceDate(ms: number, timeZone: string) {
  return new Intl.DateTimeFormat('en-GB', { timeZone, weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(ms));
}

/**
 * "Average against percentile": the vs-average score as points above or below 100%, minus how far the
 * WCL percentile is from 50. Positive = stronger inside our raid than against other guilds; negative = the reverse.
 */
export const perfPctGap = (perf: number | null, pct: number | null) => (perf === null || pct === null ? null : Math.round((perf - 1) * 100 - (pct - 50)));

/** "1 pull", "3 pulls". */
/**
 * How many of a wipe pull's deaths count (times in seconds, in order). Deaths from that index on are the wipe itself.
 * rule: {share, min} = the wipe is called once that share of the raid is dead; {burstShare, burstMin, burstWindowS} = or
 * once that many die within the window (the first of them still counts).
 */
export function wipeCut(times: number[], raid: number, rule: { share: number; min: number; burstShare: number; burstMin: number; burstWindowS: number }): number {
  const cap = Math.max(rule.min, Math.ceil(rule.share * raid));
  const burst = Math.max(rule.burstMin, Math.ceil(rule.burstShare * raid));
  let cut = Math.min(times.length, cap);
  for (let i = 0; i + burst - 1 < times.length && i + 1 < cut; i++) {
    if (times[i + burst - 1] - times[i] <= rule.burstWindowS) { cut = i + 1; break; }
  }
  return cut;
}

export const plural = (n: number, word: string, many = word + 's') => `${n} ${n === 1 ? word : many}`;
/** Minutes as "2h 35m" (or "48m" under an hour). */
export const hm = (min: number) => { const m = Math.round(min); return m >= 60 ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m` : `${m}m`; };
