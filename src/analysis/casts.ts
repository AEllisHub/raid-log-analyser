/**
 * What each player pressed on each boss kill, kept small enough to save with the night:
 * every cast as [tenths of a second from the pull, index into Analysis.abil], flattened.
 * Also learns each cooldown's length from the logs (the shortest gap anyone left between two uses in one fight).
 */
import type { RawReport } from '../api/fetchReport';
import { COOLDOWNS } from '../config/game';
import { union } from './rotation';
import type { Row } from './types';

/** Started casts that are never paired with a finish in the log: wand and bow auto-attacks. */
const NO_CANCEL = new Set(['Shoot', 'Auto Shot', 'Shoot Bow', 'Shoot Gun', 'Shoot Crossbow']);

interface Rep { fights: RawReport['fights']; index: number; id2name: Record<number, string> }

export function attachCasts(reps: Rep[], rows: Row[], icon: (name: string, file?: string) => void, isDot: (cls: string, ability: string) => boolean): { abil: string[]; cdGap: Record<string, number>; hasCasts: boolean; hasWipeCasts: boolean; hasHits: boolean } {
  const abil: string[] = [], idx: Record<string, number> = {};
  const id = (n: string) => (idx[n] ??= abil.push(n) - 1);
  const cdNames = new Set(Object.values(COOLDOWNS).flat());
  const gaps: Record<string, number[]> = {}, own: Record<string, number[]> = {};
  const rowOf: Record<string, Row> = {};
  rows.forEach(r => { rowOf[`${r.report}|${r.fightId}|${r.player}`] = r; });
  let hasCasts = false, hasWipeCasts = false, hasHits = false;
  const started: { row: Row; a: string; ok: boolean }[] = [];
  reps.forEach(r => r.fights.forEach(f => {
    const evs = f.casts || f.wipeCasts;
    if (!evs) return;
    if (f.wipeCasts) hasWipeCasts = true;
    const last: Record<string, number> = {};
    const res: Record<string, number[][]> = {};
    [...evs].sort((a: any, b: any) => a.timestamp - b.timestamp).forEach((c: any) => {
      const n = r.id2name[c.sourceID], a = c.ability?.name;
      if (!n || !a || c.type !== 'cast') return;
      const row = rowOf[`${r.index}|${f.id}|${n}`];
      if (cdNames.has(a)) {
        const k = `${n}\t${a}`;
        if (last[k] !== undefined) {
          const g = (c.timestamp - last[k]) / 1000;
          (gaps[a] = gaps[a] || []).push(g);
          // talents change a cooldown's length (Rapid Fire is 5 minutes, 3 with a marksman talent), so it is also learnt per player and per spec
          if (row) { (own[`${row.team}|${row.player}\t${a}`] ||= []).push(g); (own[`${row.spec}\t${a}`] ||= []).push(g); }
        }
        last[k] = c.timestamp;
      }
      if (!row) return;
      hasCasts = true;
      icon(a, c.ability.abilityIcon);
      (row.casts = row.casts || []).push(Math.max(0, Math.round((c.timestamp - f.start_time) / 100)), id(a));
      // wipes carry a slimmed reading (`r`); kills still have the full event
      const full = c.resourceActor === 1 ? (c.classResources || []).find((x: any) => x.type === 1 || x.type === 3) : undefined;
      const rr: number[] | undefined = c.r || (full ? [full.amount, full.max, full.type, full.cost || 0] : undefined);
      if (rr) (res[`${r.index}|${f.id}|${n}`] = res[`${r.index}|${f.id}|${n}`] || []).push([c.timestamp / 1000, rr[0], rr[1], rr[2], rr[3]]);
    });
    Object.entries(res).forEach(([k, list]) => { const cap = capOf(list); if (cap) rowOf[k].cap = cap; });
    // cancelled casts: a spell that was started and never finished before the same player started the next one
    if (f.begins) {
      hasHits = true;
      const done: Record<string, number[]> = {};
      evs.forEach((c: any) => { if (c.type === 'cast' && !c.fromBuff) (done[`${c.sourceID}|${c.ability?.name}`] ||= []).push(c.timestamp); });
      const bySrc: Record<number, any[]> = {};
      f.begins.forEach((b: any) => { (bySrc[b.sourceID] ||= []).push(b); });
      Object.entries(bySrc).forEach(([sid, list]) => {
        const row = rowOf[`${r.index}|${f.id}|${r.id2name[Number(sid)]}`]; if (!row) return;
        list.sort((a: any, b: any) => a.timestamp - b.timestamp);
        if (row.cls === 'Hunter') return;                                    // shots log their start and finish in a way that can't be paired
        list.forEach((b: any, i: number) => {
          const a = b.ability?.name;
          if (!a || NO_CANCEL.has(a) || b.timestamp > f.end_time - 3500) return; // the fight ended before it could finish
          const until = Math.min(list[i + 1]?.timestamp ?? Infinity, b.timestamp + 12000);
          const ok = (done[`${sid}|${a}`] || []).some(t => t >= b.timestamp && t <= until);
          started.push({ row, a, ok });
        });
      });
    }
    if (f.missed) {
      hasHits = true;
      const col: Record<number, number> = { 0: 0, 7: 1, 8: 2, 14: 3 };
      f.missed.forEach((m: any) => {
        const row = rowOf[`${r.index}|${f.id}|${r.id2name[m.sourceID]}`], a = m.ability?.name, c = col[m.hitType];
        if (!row || !a || c === undefined || m.targetIsFriendly === true) return;
        ((row.avoided ||= {})[a] ||= [0, 0, 0, 0])[c]++;
      });
    }
    // DoT bands on wipes (kills get theirs from the rotation pass): on any enemy, joined up
    if (f.wipeDebuffs) {
      const open: Record<string, number> = {}, iv: Record<string, [number, number][]> = {};
      [...f.wipeDebuffs].sort((a: any, b: any) => a.timestamp - b.timestamp).forEach((e: any) => {
        const n = r.id2name[e.sourceID], a = e.ability?.name, row = n ? rowOf[`${r.index}|${f.id}|${n}`] : undefined;
        if (!row || !a || !isDot(row.cls, a)) return;
        const key = `${n}\t${a}\t${e.targetID}:${e.targetInstance || 0}`;
        if (e.type === 'removedebuff') { (iv[key] = iv[key] || []).push([open[key] ?? f.start_time, e.timestamp]); delete open[key]; }
        else if (open[key] === undefined) open[key] = e.timestamp;
      });
      Object.keys(open).forEach(key => { (iv[key] = iv[key] || []).push([open[key], f.end_time]); });
      const perAb: Record<string, [number, number][]> = {};
      Object.entries(iv).forEach(([key, list]) => { const [n, a] = key.split('\t'); (perAb[`${n}\t${a}`] = perAb[`${n}\t${a}`] || []).push(...list); });
      Object.entries(perAb).forEach(([key, list]) => {
        const [n, a] = key.split('\t'), row = rowOf[`${r.index}|${f.id}|${n}`];
        (row.dotBands = row.dotBands || {})[a] = union(list).flatMap(([s, e]) => [Math.round((s - f.start_time) / 100), Math.round((e - f.start_time) / 100)]);
      });
    }
  }));
  const cdGap: Record<string, number> = {};
  // two or more gaps seen, and at least 20 seconds: shorter than that is a rotation button, not a cooldown
  Object.entries(gaps).forEach(([a, g]) => { const m = Math.min(...g); if (g.length >= 2 && m >= 20) { const grid = Math.round(m / 30) * 30; cdGap[a] = Math.abs(grid - m) <= 8 ? grid : Math.round(m); } });
  const snap = (m: number) => { const grid = Math.round(m / 30) * 30; return Math.abs(grid - m) <= 8 ? grid : Math.round(m); };
  // per player and per spec: the shortest gap seen can only be as long as the real cooldown or longer, so one gap is safe to use
  Object.entries(own).forEach(([k, g]) => { const m = Math.min(...g); if (m >= 20) cdGap[k] = snap(m); });
  // A spell that "never finishes" for most people who start it is one whose finish the log doesn't write down, so it is left out.
  const seen: Record<string, [number, number]> = {};
  started.forEach(x => { const v = (seen[x.a] ||= [0, 0]); v[1]++; if (!x.ok) v[0]++; });
  const unpaired = new Set(Object.keys(seen).filter(k => seen[k][1] >= 20 && seen[k][0] / seen[k][1] >= 0.5));
  const per = new Map<Row, { n: number; of: number; which: Record<string, number> }>();
  started.forEach(x => {
    if (unpaired.has(x.a)) return;
    const v = per.get(x.row) || { n: 0, of: 0, which: {} }; per.set(x.row, v);
    v.of++; if (!x.ok) { v.n++; v.which[x.a] = (v.which[x.a] || 0) + 1; }
  });
  per.forEach((v, row) => { row.cancel = { n: v.n, of: v.of, top: Object.entries(v.which).sort((a, b) => b[1] - a[1])[0]?.[0] }; });
  return { abil, cdGap, hasCasts, hasWipeCasts, hasHits };
}

/**
 * Time spent with rage or energy at its cap, from the reading logged with each button press
 * ([seconds, amount, max, type, cost]). Energy comes back at a steady 10 a second, so the moment it
 * capped between two presses can be worked out and the loss counted. Rage has no steady income, so when
 * a press is made at full rage the time capped is taken as half the gap since the previous press
 * (all of it when the previous press left it full too).
 */
export function capOf(list: number[][]): Row['cap'] | undefined {
  const energy = list.filter(x => x[3] === 3).length > list.length / 2;
  const use = list.filter(x => x[3] === (energy ? 3 : 1) && x[2] > 0);
  if (use.length < 5) return undefined;
  const full = (amount: number, max: number) => (energy ? amount >= max - 2 : amount >= max * 0.95);
  let n = 0, sec = 0, wasted = 0;
  use.forEach((x, i) => {
    if (!full(x[1], x[2])) return;
    n++;
    if (!i) return;
    const p = use[i - 1], g = Math.min(15, x[0] - p[0]), after = p[1] - p[4];
    if (g <= 0) return;
    if (energy) { const t = Math.max(0, g - Math.max(0, x[2] - after) / 10); sec += t; wasted += t * 10; }
    else sec += full(after, p[2]) ? g : g / 2;
  });
  return { kind: energy ? 'energy' : 'rage', n, of: use.length, sec: Math.round(sec * 10) / 10, ...(energy ? { wasted: Math.round(wasted) } : {}) };
}
