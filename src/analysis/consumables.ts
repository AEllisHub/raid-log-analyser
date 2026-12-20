import { AURA_NAME, CONSUMABLES, durationOf } from '../config/game';
import type { RawReport } from '../api/fetchReport';

/**
 * Rebuilds when each consumable was up for each player, across the whole night.
 * Forever logs often miss the moment a flask or elixir is drunk, but a later "removed" event
 * (for example on death) proves it was up before then, for up to its duration.
 * Returns player -> [aura, intervals[]].
 */
export function consumableIntervals(raw: RawReport, id2name: Record<number, string>): Record<string, [string, [number, number][]][]> {
  const ev: [number, string, string, 'on' | 'off'][] = [];
  raw.consEvents.forEach(e => {
    const n = e.ability && e.ability.name, p = id2name[e.targetID];
    if (n && p && CONSUMABLES.has(n)) ev.push([e.timestamp, p, n, e.type === 'removebuff' ? 'off' : 'on']);
  });
  raw.fights.forEach(f => f.ci.forEach(ci => {
    const p = id2name[ci.sourceID];
    (ci.auras || []).forEach((a: any) => {
      const n = a.name || AURA_NAME[String(a.ability)] || raw.auraNames[String(a.ability)];
      if (p && n && CONSUMABLES.has(n)) ev.push([f.start_time, p, n, 'on']);
    });
  }));
  const cmp = (x: string, y: string) => (x < y ? -1 : x > y ? 1 : 0);
  ev.sort((a, b) => a[0] - b[0] || cmp(a[1], b[1]) || cmp(a[2], b[2]) || cmp(a[3], b[3]));
  const CI: Record<string, [number, number][]> = {}, state: Record<string, [number, number]> = {}, lastOff: Record<string, number> = {};
  ev.forEach(([t, p, n, k]) => {
    const key = p + '|' + n;
    if (k === 'on') { if (!state[key]) state[key] = [t, t]; state[key][1] = t; }
    else {
      const st = state[key]; delete state[key];
      const start = st ? st[0] : Math.max(t - durationOf(n), lastOff[key] || 0);
      (CI[key] = CI[key] || []).push([start, t]); lastOff[key] = t;
    }
  });
  Object.keys(state).forEach(key => { const n = key.split('|')[1]; (CI[key] = CI[key] || []).push([state[key][0], state[key][1] + durationOf(n)]); });
  const out: Record<string, [string, [number, number][]][]> = {};
  Object.keys(CI).forEach(key => { const i = key.indexOf('|'); const p = key.slice(0, i), n = key.slice(i + 1); (out[p] = out[p] || []).push([n, CI[key]]); });
  return out;
}

/**
 * True when this log's pull snapshots leave out the new Forever consumables (the Natural flasks and Elixir of the Phalanx).
 * Logs before about 18 Dec 2026 did: a Natural flask drunk before logging started and never lost is then invisible,
 * so "no flask" can't be told apart from "Natural flask".
 */
const NEW_IN_SNAPSHOT = /^Flask of Natural |^Elixir of the Phalanx$/;
export function snapshotMissesNewConsumables(raw: RawReport): boolean {
  let any = false;
  for (const f of raw.fights) for (const ci of f.ci || []) { any = true; for (const a of ci.auras || []) { const n = a.name || AURA_NAME[String(a.ability)] || raw.auraNames[String(a.ability)]; if (n && NEW_IN_SNAPSHOT.test(n)) return false; } }
  return any;
}

/** Intervals of tracked class buffs within one fight, from that fight's buff events plus the pull snapshot. */
export function fightBuffIntervals(events: any[], ci: any[], fstart: number, fend: number, id2name: Record<number, string>, names: Record<string, string>) {
  const state: Record<string, number> = {};
  const out: Record<string, [number, number][]> = {};
  ci.forEach(c => {
    const p = id2name[c.sourceID];
    (c.auras || []).forEach((a: any) => { const n = a.name || names[String(a.ability)]; if (p && n) state[p + '|' + n] = fstart; });
  });
  [...events].sort((a, b) => a.timestamp - b.timestamp).forEach(e => {
    const p = id2name[e.targetID], n = e.ability && e.ability.name;
    if (!p || !n) return;
    const key = p + '|' + n;
    if (e.type === 'applybuff' || e.type === 'refreshbuff' || e.type === 'applybuffstack') { if (state[key] === undefined) state[key] = e.timestamp; }
    else if (e.type === 'removebuff') {
      const on = state[key] ?? fstart; delete state[key];
      (out[key] = out[key] || []).push([on, e.timestamp]);
    }
  });
  Object.keys(state).forEach(key => { (out[key] = out[key] || []).push([state[key], fend]); });
  return out;
}

/**
 * Tracked class buff intervals for one fight, using the whole night's events: a buff cast before the pull
 * (an apply before it, or a "removed" after it with no apply in between) counts from the start of the pull.
 * byKey: player|aura -> that key's whole-night events in time order (see indexTracked).
 */
export function trackedFightIntervals(byKey: Record<string, any[]>, fstart: number, fend: number) {
  const out: Record<string, [number, number][]> = {};
  const on = (t: string) => t === 'applybuff' || t === 'refreshbuff' || t === 'applybuffstack';
  Object.entries(byKey).forEach(([key, evs]) => {
    let i = 0;
    while (i < evs.length && evs[i].timestamp < fstart) i++;
    const before = i > 0 ? evs[i - 1] : null;
    const after = i < evs.length ? evs[i] : null;
    let since: number | null = (before && on(before.type)) || (!before && after && after.type === 'removebuff') ? fstart : null;
    for (; i < evs.length && evs[i].timestamp <= fend; i++) {
      const e = evs[i];
      if (on(e.type)) { if (since === null) since = e.timestamp; }
      else if (e.type === 'removebuff') { (out[key] = out[key] || []).push([since ?? fstart, e.timestamp]); since = null; }
    }
    if (since !== null) (out[key] = out[key] || []).push([since, fend]);
  });
  return out;
}

/** Groups whole-night class buff events by player|aura, in time order. */
export function indexTracked(events: any[], id2name: Record<number, string>) {
  const byKey: Record<string, any[]> = {};
  [...events].sort((a, b) => a.timestamp - b.timestamp).forEach(e => {
    const p = id2name[e.targetID], n = e.ability && e.ability.name;
    if (p && n) (byKey[p + '|' + n] = byKey[p + '|' + n] || []).push(e);
  });
  return byKey;
}
