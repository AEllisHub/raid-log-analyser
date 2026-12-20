import { AVOIDABLE, NEVER_AVOIDABLE } from '../config/mechanics';
import type { Analysis, Row } from './types';
import { median, sum } from './util';

/** boss -> ability -> true (count it) / false (don't). Saved per browser in Settings. */
export type AvoidOverrides = Record<string, Record<string, boolean>>;

export interface AvoidInfo { on: boolean; source: 'officer' | 'guild list' | 'auto' | 'off' }

/** Is this ability counted as avoidable on this boss, and why? */
export function avoidInfo(a: Analysis, ov: AvoidOverrides, boss: string, ability: string): AvoidInfo {
  if (NEVER_AVOIDABLE.has(ability)) return { on: false, source: 'off' };
  const o = ov[boss]?.[ability];
  if (o !== undefined) return { on: o, source: o ? 'officer' : 'off' };
  if ((AVOIDABLE[boss] || []).includes(ability) || (AVOIDABLE['*'] || []).includes(ability)) return { on: true, source: 'guild list' };
  const k = a.bosses.find(b => b.boss === boss)?.abilities.find(x => x.name === ability);
  if (k && k.kind === 'Likely avoidable' && k.share >= 0.005) return { on: true, source: 'auto' };
  return { on: false, source: 'off' };
}

export function avoidableSets(a: Analysis, ov: AvoidOverrides): Record<string, Set<string>> {
  const out: Record<string, Set<string>> = {};
  a.bosses.forEach(b => { out[b.boss] = new Set(b.abilities.map(x => x.name).filter(n => avoidInfo(a, ov, b.boss, n).on)); });
  return out;
}

export const avoidableOf = (r: Row, sets: Record<string, Set<string>>) => sum(Object.keys(r.taken).filter(n => sets[r.boss]?.has(n)).map(n => r.taken[n]));

/** Per player (team|character): avoidable damage per pull and how that compares with the raid median per pull. */
export function avoidableByPlayer(a: Analysis, sets: Record<string, Set<string>>) {
  const perPull: Record<string, number> = {};
  const byKey: Record<string, { total: number; pulls: number; abilities: Record<string, number> }> = {};
  a.rows.forEach(r => {
    const k = `${r.team}|${r.player}`;
    const v = avoidableOf(r, sets);
    const x = (byKey[k] = byKey[k] || { total: 0, pulls: 0, abilities: {} });
    x.total += v; x.pulls++;
    Object.keys(r.taken).forEach(n => { if (sets[r.boss]?.has(n)) x.abilities[n] = (x.abilities[n] || 0) + r.taken[n]; });
  });
  Object.keys(byKey).forEach(k => { perPull[k] = byKey[k].total / Math.max(1, byKey[k].pulls); });
  const med = median(Object.values(perPull).filter(v => v > 0)) || 0;
  return { byKey, perPull, median: med };
}
