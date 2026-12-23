import type { Analysis, PlayerSummary, Row } from './types';
import { sum } from './util';
import { canWindfury, windfuryFull, windfuryRatio } from './windfury';

/** Buff -> uptime 0..1, or null when the log can't tell. A buff that isn't expected for the player has no entry. */
export type BuffTimes = Record<string, number | null>;

/** Uptime of one class buff over several pulls, weighted by time alive. Pulls where the log can't tell are left out; null when none can. */
export function buffUptime(rs: Row[], label: string): number | null {
  const known = rs.filter(r => typeof r.buffs[label] === 'number').map(r => ({ u: r.buffs[label] as number, t: Math.max(1, r.deathS ?? r.dur) }));
  const t = sum(known.map(x => x.t));
  return t ? sum(known.map(x => x.u * x.t)) / t : null;
}

/** The buffs worth showing for a night: one saved before class buffs were read properly only has Windfury to offer. */
export const shownBuffs = (a: Analysis) => (a.buffEvidence ? a.buffsSeen : a.buffsSeen.filter(b => b === 'Windfury'));

/**
 * Class buffs for each player on one boss, over that boss's pulls: player key -> buff -> uptime (null = can't tell).
 * Only the buffs expected for the player appear. Windfury is estimated against the whole night's reference, and with
 * the few swings of one boss it only supports "half or more", "part" or "none" (see windfuryWord).
 * With `only`, just that player is worked out.
 */
export function bossBuffs(a: Analysis, boss: string, only?: PlayerSummary): Record<string, BuffTimes> {
  const out: Record<string, BuffTimes> = {}, full = windfuryFull(a.players, a.rows), labels = shownBuffs(a);
  const mine = (p: PlayerSummary) => a.rows.filter(r => r.boss === boss && r.team === p.team && r.player === p.player);
  (only ? [only] : a.players).forEach(p => {
    const rs = mine(p);
    if (!rs.length) return;
    const b: BuffTimes = {};
    labels.forEach(label => {
      if (label === 'Windfury') { if (full && canWindfury(p)) { const r = windfuryRatio(rs); b[label] = r === null ? null : Math.min(1, r / full(p.cls)); } }
      else if (p.buffs[label] !== undefined) b[label] = buffUptime(rs, label);
    });
    out[p.key] = b;
  });
  return out;
}

/** How a one-boss Windfury estimate is worded: even on players who had it all night it swings by about 40% either way, so no percentage. */
export const windfuryWord = (u: number): 'Yes' | 'Part' | 'None' => (u >= 0.5 ? 'Yes' : u > 0 ? 'Part' : 'None');
