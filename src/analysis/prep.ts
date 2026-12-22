/**
 * "Before your next raid": the few things that would help a player most, gathered from the whole night.
 * Nothing new is measured here. It counts how often each fight-by-fight suggestion came up, and adds the
 * preparation gaps (consumables, enchants) and the death that happened most, so one list answers "what do I do first?".
 */
import type { KillReview, Severity } from './review';
import type { GearAudit, PlayerSummary, Pull } from './types';

export interface PrepItem { kind: 'Prepare' | 'Play' | 'Survive'; icon?: string; what: string; why: string; weight: number }

const SEV: Record<Severity, number> = { major: 3, medium: 2, minor: 1 };
/** Suggestions the dedicated lines below already cover, so they aren't said twice. */
/** Suggestions that are about what to bring, not how to play. */
const PREPARE = new Set(['Add a damage potion', 'Use your potion: damage or mana', 'Reach for a healthstone or healing potion', 'Look for more hit', 'Look for more spell hit']);
const COVERED = new Set(['Top up consumables before the pull', 'Survive the whole fight']);

export function prepList(p: PlayerSummary, reviews: KillReview[], pulls: Pull[], gear: GearAudit | undefined, max = 5): PrepItem[] {
  const out: PrepItem[] = [];
  const scored = reviews.filter(v => !v.idle && v.dur >= 30);

  // preparation: what was missing from the bags and the gear
  if (p.consScore < 0.99 && p.consMissing) out.push({ kind: 'Prepare', what: 'Bring every consumable', why: `Missing on some pulls: ${p.consMissing}.`, weight: 4 + (1 - p.consScore) * 10 });
  if (gear && gear.missing.length) out.push({ kind: 'Prepare', what: `Enchant ${gear.missing.length === 1 ? 'the last slot' : `${gear.missing.length} more slots`}`, why: `No enchant on: ${gear.missing.join(', ')}.`, weight: 3 + gear.missing.length });

  // play: the suggestions that came up again and again
  const seen: Record<string, { n: number; sev: number; icon?: string; why: string; whySev: number }> = {};
  scored.forEach(v => v.suggestions.forEach(s => {
    if (COVERED.has(s.what)) return;
    const e = (seen[s.what] ||= { n: 0, sev: 0, icon: s.icon, why: s.why, whySev: 0 });
    e.n++; e.sev += SEV[s.severity];
    if (SEV[s.severity] > e.whySev) { e.whySev = SEV[s.severity]; e.why = s.why; e.icon = s.icon || e.icon; }
  }));
  Object.entries(seen).forEach(([what, e]) => {
    if (e.n < 2 && e.whySev < 3 && scored.length >= 3) return;                  // a one-off small note isn't a habit
    out.push({ kind: PREPARE.has(what) ? 'Prepare' : 'Play', icon: e.icon, what, why: `Came up on ${e.n} of ${scored.length} attempt${scored.length === 1 ? '' : 's'}. For example: ${e.why}`, weight: e.sev });
  });

  // survive: the deaths that counted, and what caused most of them
  const mine = pulls.flatMap(pl => pl.deaths.filter(d => d.player === p.player).map(d => ({ d, boss: pl.boss })));
  if (mine.length >= 2) {
    const by: Record<string, number> = {};
    mine.forEach(x => { by[x.d.cause] = (by[x.d.cause] || 0) + 1; });
    const [cause, n] = Object.entries(by).sort((a, b) => b[1] - a[1])[0];
    const unsaved = mine.filter(x => x.d.recap && x.d.recap.saves.length === 0).length, withRecap = mine.filter(x => x.d.recap).length;
    out.push({ kind: 'Survive', what: 'Stay alive for the whole fight', weight: 3 + mine.length * 1.5,
      why: `${mine.length} deaths that counted (wipes already under way are left out). ${n >= 2 ? `${cause} was behind ${n} of them.` : 'Each had a different cause.'}${withRecap && unsaved ? ` No healthstone or healing potion was used before ${unsaved} of ${withRecap}.` : ''}` });
  }
  return out.sort((a, b) => b.weight - a.weight).slice(0, max);
}
