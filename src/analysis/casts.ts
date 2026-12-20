/**
 * What each player pressed on each boss kill, kept small enough to save with the night:
 * every cast as [tenths of a second from the pull, index into Analysis.abil], flattened.
 * Also learns each cooldown's length from the logs (the shortest gap anyone left between two uses in one fight).
 */
import type { RawReport } from '../api/fetchReport';
import { COOLDOWNS } from '../config/game';
import { union } from './rotation';
import type { Row } from './types';

interface Rep { fights: RawReport['fights']; index: number; id2name: Record<number, string> }

export function attachCasts(reps: Rep[], rows: Row[], icon: (name: string, file?: string) => void, isDot: (cls: string, ability: string) => boolean): { abil: string[]; cdGap: Record<string, number>; hasCasts: boolean; hasWipeCasts: boolean } {
  const abil: string[] = [], idx: Record<string, number> = {};
  const id = (n: string) => (idx[n] ??= abil.push(n) - 1);
  const cdNames = new Set(Object.values(COOLDOWNS).flat());
  const gaps: Record<string, number[]> = {};
  const rowOf: Record<string, Row> = {};
  rows.forEach(r => { rowOf[`${r.report}|${r.fightId}|${r.player}`] = r; });
  let hasCasts = false, hasWipeCasts = false;
  reps.forEach(r => r.fights.forEach(f => {
    const evs = f.casts || f.wipeCasts;
    if (!evs) return;
    if (f.wipeCasts) hasWipeCasts = true;
    const last: Record<string, number> = {};
    [...evs].sort((a: any, b: any) => a.timestamp - b.timestamp).forEach((c: any) => {
      const n = r.id2name[c.sourceID], a = c.ability?.name;
      if (!n || !a || c.type !== 'cast') return;
      if (cdNames.has(a)) { const k = `${n}\t${a}`; if (last[k] !== undefined) (gaps[a] = gaps[a] || []).push((c.timestamp - last[k]) / 1000); last[k] = c.timestamp; }
      const row = rowOf[`${r.index}|${f.id}|${n}`];
      if (!row) return;
      hasCasts = true;
      icon(a, c.ability.abilityIcon);
      (row.casts = row.casts || []).push(Math.max(0, Math.round((c.timestamp - f.start_time) / 100)), id(a));
    });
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
  return { abil, cdGap, hasCasts, hasWipeCasts };
}
