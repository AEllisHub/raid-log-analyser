/** Node helpers for testing the analyser against real logs (developer use only). */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { GUILD } from '../src/config/guild';
import { Cache, Wcl } from '../src/api/wcl';

const DIR = join(process.cwd(), '.cache');
export const fileCache: Cache = {
  async get(key) {
    const p = join(DIR, createHash('sha1').update(key).digest('hex') + '.json');
    return existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : undefined;
  },
  async set(key, value) {
    mkdirSync(DIR, { recursive: true });
    writeFileSync(join(DIR, createHash('sha1').update(key).digest('hex') + '.json'), JSON.stringify(value));
  },
};

export function nodeWcl() {
  let last = 0;
  return new Wcl({
    apiBase: GUILD.apiBase,
    apiKey: process.env.WCL_KEY || GUILD.defaultApiKey,
    cache: fileCache,
    concurrency: 6,
    onRequest: s => { if (Date.now() - last > 2000) { last = Date.now(); console.error(`requests: ${s.done} done, ${s.cached} cached, ${s.queued - s.done} pending`); } },
  });
}
