import { WINDFURY_CLASSES } from '../config/game';
import type { PlayerSummary, Row } from './types';
import { sum } from './util';

/** White damage a player needs before their Windfury procs say anything: about 20 to 40 swings. */
export const WINDFURY_MIN_WHITE = 20000;

/** Windfury proc damage per point of white damage, or null when there were too few swings to tell. */
export function windfuryRatio(rs: Row[]): number | null {
  const white = sum(rs.map(r => r.whiteDmg || 0));
  return white > WINDFURY_MIN_WHITE ? sum(rs.map(r => r.wfDmg || 0)) / white : null;
}

export const canWindfury = (p: PlayerSummary) => WINDFURY_CLASSES.has(p.cls) && (p.role === 'Melee' || p.role === 'Tank');

/**
 * Windfury is a weapon enchant, so Forever's logs show no buff for it: uptime is estimated from the procs. A player's
 * Windfury-to-white damage ratio is compared with what the best-placed players of the same class got (90th percentile)
 * on the pulls where they had it, taken as about 100% uptime. Only those pulls count towards the reference: over a whole
 * night, a class where everybody had it for one boss in four would otherwise make that quarter look like 100%. Same
 * class, because weapon speed and dual-wielding change the ratio. Returns the ratio that stands for 100% for each class,
 * or null when nobody had Windfury.
 */
export function windfuryFull(players: PlayerSummary[], rows: Row[]): ((cls: string) => number) | null {
  const list = players.filter(canWindfury).map(p => ({ cls: p.cls, r: windfuryRatio(rows.filter(x => x.team === p.team && x.player === p.player && (x.wfDmg || 0) > 0)) }));
  const refOf = (xs: (number | null)[]) => {
    const had = xs.filter((r): r is number => r !== null && r > 0.01).sort((a, b) => a - b);
    return had.length < 2 ? null : had[Math.min(had.length - 1, Math.floor(0.9 * (had.length - 1) + 0.5))];
  };
  const all = refOf(list.map(x => x.r));
  if (all === null) return null;
  const byClass: Record<string, number | null> = {};
  [...new Set(list.map(x => x.cls))].forEach(c => { byClass[c] = refOf(list.filter(x => x.cls === c).map(x => x.r)); });
  return cls => byClass[cls] ?? all;
}

/** Writes each player's Windfury estimate for the night; false when nobody had it. Also run when a saved night is opened, so an old one follows the current method. */
export function applyWindfury(a: { players: PlayerSummary[]; rows: Row[] }): boolean {
  const full = windfuryFull(a.players, a.rows);
  if (!full) return false;
  a.players.filter(canWindfury).forEach(p => {
    const r = windfuryRatio(a.rows.filter(x => x.team === p.team && x.player === p.player));
    p.buffs.Windfury = r === null ? null : Math.min(1, r / full(p.cls));
  });
  return true;
}
