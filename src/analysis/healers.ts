import { MANA_POTS, RUNES } from '../config/game';
import type { RawReport } from '../api/fetchReport';
import type { HealerKill, Row } from './types';
import { mmss, sum } from './util';

/** Healer mana on kills, read from each cast's mana cost and the mana left after it. */
export function healerKills(reps: { raw: RawReport; fights: RawReport['fights']; allName: Record<number, string>; index: number }[], rows: Row[]): HealerKill[] {
  const healerRows: Record<string, Row> = {};
  rows.forEach(r => { if (r.role === 'Healer' && r.kill) healerRows[`${r.report}|${r.player}|${r.fightId}`] = r; });
  const H: HealerKill[] = [];
  reps.forEach(r => r.fights.filter(f => f.kill).forEach(f => {
    const dur = (f.end_time - f.start_time) / 1000, endMs = f.end_time;
    const per: Record<string, { spent: number; pots: number; runes: number; innervate: number; tide: number; casts: number; last: number | null; dryAt: number | null; oom: number }> = {};
    const P = (p: string) => (per[p] = per[p] || { spent: 0, pots: 0, runes: 0, innervate: 0, tide: 0, casts: 0, last: null, dryAt: null, oom: 0 });
    (f.casts || []).forEach((e: any) => {
      if (e.type !== 'cast') return;
      const p = r.allName[e.sourceID]; if (!p) return;
      const an = (e.ability && e.ability.name) || '';
      const m = P(p);
      if (MANA_POTS.has(an)) m.pots++; else if (RUNES.has(an)) m.runes++; else if (an === 'Mana Tide Totem') m.tide++; else m.casts++;
      if (an === 'Innervate') { const t = r.allName[e.targetID]; if (t) P(t).innervate++; }
      (e.classResources || []).forEach((cr: any) => {
        if (cr.type === 0 && cr.max) {
          m.spent += cr.cost || 0;
          const after = Math.max(0, cr.amount - (cr.cost || 0)) / cr.max;
          m.last = after;
          if (m.dryAt !== null && cr.amount / cr.max > 0.1) { m.oom += e.timestamp - m.dryAt; m.dryAt = null; }
          if (after <= 0.05 && m.dryAt === null) m.dryAt = e.timestamp;
        }
      });
    });
    Object.keys(per).forEach(p => {
      const m = per[p];
      if (m.dryAt !== null) m.oom += endMs - m.dryAt;
      const hr = healerRows[`${r.index}|${p}|${f.id}`]; if (!hr) return;
      const healing = hr.hps * hr.dur;
      const spells: Record<string, { oh: number; tot: number }> = {};
      const h: HealerKill = {
        report: r.index, team: hr.team, player: p, member: hr.member, cls: hr.cls, boss: f.name, pullKey: hr.pullKey, dur,
        spent: m.spent, hpm: m.spent ? healing / m.spent : null, pots: m.pots, runes: m.runes, innervate: m.innervate, tide: m.tide,
        casts: m.casts, cpm: (m.casts / dur) * 60, hps: hr.hps, overheal: hr.overheal, end: m.last, oom: Math.round(m.oom / 1000),
        died: hr.died ? hr.deathS : null, timing: '', topSpell: '', spells,
      };
      h.timing = killTiming(h);
      H.push(h);
    });
  }));
  return H;
}

export function topSpell(spells: Record<string, { oh: number; tot: number }>, withShare: boolean) {
  const names = Object.keys(spells).filter(n => spells[n].oh > 0);
  if (!names.length) return '';
  names.sort((a, b) => spells[b].oh - spells[a].oh);
  const t = spells[names[0]], all = sum(names.map(n => spells[n].oh));
  const wasted = Math.round((100 * t.oh) / Math.max(1, t.oh + t.tot));
  return `${names[0]} (${wasted}% of it overhealed${withShare ? `; ${Math.round((100 * t.oh) / Math.max(1, all))}% of all overheal` : ''})`;
}

/** Ideal is 0–15% mana as the boss dies, without having run dry. */
export const killTiming = (h: HealerKill) =>
  h.died !== null ? `Died at ${mmss(h.died)} (${Math.round(100 * (h.end || 0))}% mana left)`
    : h.oom >= 20 ? `Out of mana for ${h.oom}s`
      : (h.end || 0) >= 0.4 ? `${Math.round(100 * (h.end || 0))}% mana unused`
        : (h.end || 0) <= 0.15 ? 'Well timed' : 'OK';

export function healerTiming(hs: HealerKill[]) {
  const k = hs.length, bits: string[] = [];
  const oom = hs.filter(h => h.oom >= 20), alive = hs.filter(h => h.died === null);
  if (oom.length) bits.push(`out of mana for 20s+ on ${oom.length} of ${k} kills (${sum(oom.map(h => h.oom))}s in total)`);
  const lots = alive.filter(h => (h.end || 0) >= 0.4).length;
  if (lots) bits.push(`finished ${lots} of ${k} kills with 40%+ mana unused`);
  const died = hs.filter(h => h.died !== null).length;
  if (died) bits.push(`died on ${died} of ${k} kills`);
  const well = alive.filter(h => (h.end || 0) <= 0.15 && h.oom < 20).length;
  if (well) bits.push(`well timed on ${well} of ${k} kills`);
  const t = bits.join('; ') || 'no clear pattern';
  return t[0].toUpperCase() + t.slice(1) + '.';
}
