/**
 * A small Warcraft Logs v1 client.
 * - Runs requests a few at a time (so the API isn't flooded).
 * - Retries when Warcraft Logs is busy or rate-limits us.
 * - Caches finished reports, so analysing the same log again costs nothing.
 */

export interface Cache {
  get(key: string): Promise<unknown | undefined>;
  set(key: string, value: unknown): Promise<void>;
}

export interface WclOptions {
  apiBase: string;
  apiKey: string;
  concurrency?: number;
  cache?: Cache;
  onRequest?: (stats: { done: number; queued: number; cached: number }) => void;
  fetchImpl?: typeof fetch;
}

export class WclError extends Error {
  constructor(message: string, public status?: number) {
    super(message);
  }
}

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

export class Wcl {
  private active = 0;
  private waiting: (() => void)[] = [];
  stats = { done: 0, queued: 0, cached: 0 };
  constructor(private o: WclOptions) {}

  private async slot<T>(fn: () => Promise<T>): Promise<T> {
    const max = this.o.concurrency ?? 6;
    if (this.active >= max) await new Promise<void>(r => this.waiting.push(r));
    this.active++;
    try {
      return await fn();
    } finally {
      this.active--;
      const next = this.waiting.shift();
      if (next) next();
    }
  }

  private report() {
    this.o.onRequest?.({ ...this.stats });
  }

  /**
   * GET a v1 path such as "report/fights/ABC". `cacheable` is false for live (still being logged) reports.
   * `cacheTag` is added to the saved answer's name only, so an answer that changes over time (percentiles)
   * can be saved for a day at a time.
   */
  async get<T = any>(path: string, params: Record<string, string | number> = {}, cacheable = true, cacheTag = ''): Promise<T> {
    const qs = Object.keys(params).sort().map(k => `${encodeURIComponent(k)}=${encodeURIComponent(String(params[k]))}`).join('&');
    const key = `${path}?${qs}${cacheTag ? '#' + cacheTag : ''}`;
    if (cacheable && this.o.cache) {
      const hit = await this.o.cache.get(key);
      if (hit !== undefined) {
        this.stats.cached++;
        this.report();
        return hit as T;
      }
    }
    this.stats.queued++;
    this.report();
    const url = `${this.o.apiBase}/${path}?${qs}${qs ? '&' : ''}api_key=${encodeURIComponent(this.o.apiKey)}`;
    const f = this.o.fetchImpl ?? fetch;
    const data = await this.slot(async () => {
      let last = '';
      for (let attempt = 0; attempt < 6; attempt++) {
        let res: Response;
        const ctl = new AbortController();
        const timer = setTimeout(() => ctl.abort(), 60000);
        try {
          res = await f(url, { signal: ctl.signal });
        } catch (e) {
          clearTimeout(timer);
          last = 'network error: ' + (e as Error).message;
          await sleep(1500 * (attempt + 1));
          continue;
        }
        clearTimeout(timer);
        if (res.ok) return res.json();
        const body = (await res.text()).slice(0, 200);
        if (res.status === 401) throw new WclError('Warcraft Logs rejected the API key. Check the key in Settings.', 401);
        if (res.status === 403) throw new WclError('This report is private. Ask the uploader to make it public or unlisted.', 403);
        if (res.status === 400 || res.status === 404) throw new WclError(`Warcraft Logs could not find that (${res.status}): ${body}`, res.status);
        if (res.status === 429) {
          // In a browser the retry-after header usually can't be read (Warcraft Logs doesn't expose it to other sites),
          // so the two limits are told apart by the message: "point limit" is the small percentile allowance,
          // anything else is the hourly request limit for the key.
          const ra = Number(res.headers.get('retry-after'));
          if (/point limit/i.test(body)) throw new WclError('Warcraft Logs is limiting percentile look-ups right now (database point limit). Try again in a few minutes.', 429);
          if (ra > 90 || (!(ra > 0) && attempt >= 1)) {
            const at = ra > 0 ? `at about ${new Date(Date.now() + ra * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : 'within the hour';
            throw new WclError(`The shared Warcraft Logs key has used its 800 requests for this hour. It resets ${at}. Nights already analysed in this browser still open. To carry on now, use your own free key (Analyse page, "Use your own key").`, 429);
          }
          last = 'rate limit';
          await sleep(ra > 0 ? ra * 1000 : 5000);
          continue;
        }
        last = `${res.status} ${body}`;
        await sleep(2000 * (attempt + 1));
      }
      if (last === 'rate limit') throw new WclError('Warcraft Logs request limit reached. Wait a few minutes and try again; finished requests are cached.', 429);
      throw new WclError(`Warcraft Logs did not answer (${last}).`);
    });
    this.stats.done++;
    this.report();
    if (cacheable && this.o.cache) await this.o.cache.set(key, data);
    return data as T;
  }

  /** Page through an event stream between two report-relative times. */
  async events(view: string, code: string, start: number, end: number, params: Record<string, string | number> = {}, cacheable = true): Promise<any[]> {
    const all: any[] = [];
    let cur = start;
    for (let guard = 0; guard < 500; guard++) {
      const d = await this.get(`report/events/${view}/${code}`, { ...params, start: cur, end }, cacheable);
      for (const e of d.events || []) all.push(e);
      const n = d.nextPageTimestamp;
      if (!n || n >= end || n <= cur) break;
      cur = n;
    }
    return all;
  }
}

/** Pull the report code out of a link such as https://forever.warcraftlogs.com/reports/AbC123#fight=3 */
export function reportCode(link: string): string | null {
  const s = String(link || '').trim();
  const m = s.match(/reports\/([A-Za-z0-9]{8,})/) || s.match(/^([A-Za-z0-9]{16})$/);
  return m ? m[1] : null;
}
