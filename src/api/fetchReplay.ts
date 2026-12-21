/**
 * Replay data for one pull, fetched only when someone presses Replay (four event requests per page of events).
 * Forever's logs carry a position, facing and health on most events; `resourceActor` says whether those
 * belong to the event's source (1) or target (2). Player positions come from their casts, heals and
 * damage taken; enemy positions from the damage done to them and their own casts.
 */
import type { Wcl } from './wcl';

export interface ReplayActor {
  key: string; id: number; name: string; cls: string; kind: 'player' | 'boss' | 'npc'; maxHp: number;
  /** Flattened samples: seconds from the pull, x, y (yards), health 0..1, facing (radians). */
  pts: number[];
  /** What this unit did or took: seconds, 'c' cast / 'h' hit taken / 'd' damage done to it (enemies skip), text, amount. */
  log: [number, 'c' | 'h', string, number][];
}
export interface Replay { version: 1; code: string; fightId: number; dur: number; actors: ReplayActor[]; bounds: [number, number, number, number]; requests: number }

const STEP = 0.2; // keep at most one position sample per unit every 0.2 s
const SKIP_CAST = /^(Melee|Auto Shot|Shoot|Attack)$/;

export async function fetchReplay(wcl: Wcl, code: string, fightId: number, start: number, end: number, bossName: string): Promise<Replay> {
  const before = wcl.stats.done;
  const [fl, casts, taken, heals, done, ecasts] = await Promise.all([
    wcl.get<any>(`report/fights/${code}`),
    wcl.events('casts', code, start, end, {}, false),
    wcl.events('damage-taken', code, start, end, {}, false),
    wcl.events('healing', code, start, end, {}, false),
    wcl.events('damage-done', code, start, end, {}, false),
    wcl.events('casts', code, start, end, { hostility: 1 }, false),
  ]);
  const players = new Map<number, any>((fl.friendlies || []).filter((f: any) => f.type !== 'Pet' && f.type !== 'NPC' && f.type !== 'Unknown').map((f: any) => [f.id, f]));
  const enemies = new Map<number, any>((fl.enemies || []).map((f: any) => [f.id, f]));
  const actors = new Map<string, ReplayActor>();
  const last = new Map<string, number>();
  const sec = (ts: number) => Math.round((ts - start) / 10) / 100;

  const actorFor = (id: number, inst: number, friendly: boolean): ReplayActor | null => {
    const key = friendly ? `p${id}` : `e${id}.${inst || 0}`;
    let a = actors.get(key);
    if (!a) {
      const src = friendly ? players.get(id) : enemies.get(id);
      if (!src) return null;
      a = { key, id, name: src.name, cls: friendly ? src.type : '', kind: friendly ? 'player' : src.type === 'Boss' || src.name === bossName ? 'boss' : 'npc', maxHp: 0, pts: [], log: [] };
      actors.set(key, a);
    }
    return a;
  };
  const sample = (e: any) => {
    if (e.x === undefined || e.y === undefined) return;
    const src = e.resourceActor === 1;
    const id = src ? e.sourceID : e.targetID;
    const friendly = src ? e.sourceIsFriendly : e.targetIsFriendly;
    if (id === undefined) return;
    const a = actorFor(id, src ? e.sourceInstance : e.targetInstance, !!friendly);
    if (!a) return;
    const t = sec(e.timestamp);
    if (e.maxHitPoints > a.maxHp) a.maxHp = e.maxHitPoints;
    if (t - (last.get(a.key) ?? -9) < STEP) return;
    last.set(a.key, t);
    a.pts.push(t, e.x / 100, e.y / 100, e.maxHitPoints ? Math.max(0, Math.min(1, e.hitPoints / e.maxHitPoints)) : 1, (e.facing || 0) / 100);
  };

  const all = [...casts, ...taken, ...heals, ...done, ...ecasts].sort((a, b) => a.timestamp - b.timestamp);
  all.forEach(sample);
  const nameOf = (id: number, friendly: boolean) => (friendly ? players.get(id)?.name : enemies.get(id)?.name) || 'Environment';
  for (const e of casts) {
    if (e.type !== 'cast' || !e.sourceIsFriendly || SKIP_CAST.test(e.ability?.name || '')) continue;
    actors.get(`p${e.sourceID}`)?.log.push([sec(e.timestamp), 'c', e.ability?.name || '?', 0]);
  }
  for (const e of taken) {
    if (e.type !== 'damage' || !e.targetIsFriendly || !(e.amount > 0)) continue;
    actors.get(`p${e.targetID}`)?.log.push([sec(e.timestamp), 'h', `${e.ability?.name || 'Melee'} (${nameOf(e.sourceID, !!e.sourceIsFriendly)})`, e.amount]);
  }
  for (const e of ecasts) {
    if (e.type !== 'cast' || e.sourceIsFriendly) continue;
    actors.get(`e${e.sourceID}.${e.sourceInstance || 0}`)?.log.push([sec(e.timestamp), 'c', e.ability?.name || '?', 0]);
  }
  const list = [...actors.values()].filter(a => a.pts.length >= 5);
  list.forEach(a => a.log.sort((x, y) => x[0] - y[0]));
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const a of list.filter(a => a.kind === 'player')) for (let i = 0; i < a.pts.length; i += 5) { x0 = Math.min(x0, a.pts[i + 1]); x1 = Math.max(x1, a.pts[i + 1]); y0 = Math.min(y0, a.pts[i + 2]); y1 = Math.max(y1, a.pts[i + 2]); }
  return { version: 1, code, fightId, dur: (end - start) / 1000, actors: list, bounds: [x0, x1, y0, y1], requests: wcl.stats.done - before };
}
