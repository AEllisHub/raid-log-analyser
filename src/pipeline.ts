/** Runs a full analysis in the browser: fetch both reports, analyse, fetch healer spells and percentiles, analyse again. */
import { duplicateFortyMan, fetchFightList, fetchHealerSpells, fetchParses, fetchReport, type ParseStatus } from './api/fetchReport';
import { Wcl } from './api/wcl';
import { analyse } from './analysis/night';
import type { Analysis, Roster } from './analysis/types';
import { GUILD } from './config/guild';
import { MIN_RAID_SIZE } from './config/game';
import { browserCache, touchReports } from './store/db';

export interface RunProgress { step: string; done: number; cached: number; queued: number }

export async function runAnalysis(inputs: { code: string; label?: string }[], apiKey: string, roster: Roster, onProgress: (p: RunProgress) => void, percentiles: 'main' | 'all' | 'off' = 'main'): Promise<Analysis> {
  let step = 'Starting';
  let stats = { done: 0, cached: 0, queued: 0 };
  const emit = () => onProgress({ step, ...stats });
  const wcl = new Wcl({ apiBase: GUILD.apiBase, apiKey: apiKey || GUILD.defaultApiKey, cache: browserCache(), concurrency: 6, onRequest: s => { stats = s; emit(); } });
  const progress = (m: string) => { step = m; emit(); };
  await touchReports(inputs.map(i => i.code));
  progress('Fight lists');
  const lists = await Promise.all(inputs.map(i => fetchFightList(wcl, i.code)));
  const skips = duplicateFortyMan(lists);
  const raws = await Promise.all(inputs.map((inp, i) => fetchReport(wcl, inp.code, lists[i], skips[i], progress)));
  progress('Working out roles and healers');
  const first = analyse(raws.map((raw, i) => ({ raw, label: inputs[i].label })), roster);
  progress('Healer spells');
  try {
    await Promise.all(raws.map((raw, i) => fetchHealerSpells(wcl, raw, [...new Set(first.healers.filter(h => h.report === i).map(h => h.player))])));
  } catch { /* optional extra (top overheal spell): carry on without it */ }
  let pct: ParseStatus | undefined;
  if (percentiles !== 'off') {
    // Tanks are left out: a tank's DPS percentile says little and the look-ups are scarce.
    const charsPer = raws.map((_, i) => [...new Map(first.rows.filter(r => r.report === i && r.kill && r.role !== 'Tank').map(r => [r.player, { name: r.player, healer: first.players.some(p => p.player === r.player && p.role === 'Healer') }])).values()]);
    pct = await fetchParses(wcl, raws, charsPer, percentiles, progress);
  }
  progress('Analysing');
  const a = analyse(raws.map((raw, i) => ({ raw, label: inputs[i].label })), roster);
  if (pct) a.pctStatus = pct;
  // Say so plainly when a link adds nothing, which is the usual reason a team seems to be missing.
  lists.forEach((fj, i) => {
    const raid = fj.fights.filter(f => f.boss && (f.size || 0) >= MIN_RAID_SIZE);
    const left = raid.filter(f => !skips[i].has(f.id));
    const name = `Log ${i + 1} ("${fj.title}" by ${fj.owner})`;
    if (!raid.length) a.notes = [...(a.notes || []), `${name} has no raid boss pulls, so nothing from it is shown.`];
    else if (!left.length) {
      const only40 = raid.every(f => f.size === 40);
      a.notes = [...(a.notes || []), only40
        ? `${name} only contains the 40-man that is already counted from an earlier log, so it adds no team. If that team also raided a 20-man or 10-man that night, it will be in a different log: pick it from Recent guild logs on the Analyse page.`
        : `${name} is the same raid as an earlier log (the same pulls at the same times, logged by someone else), so only one team is shown. Paste the other team's log instead.`];
    } else if (raid.some(f => f.size !== 40 && skips[i].has(f.id))) a.notes = [...(a.notes || []), `${name} shares some pulls with an earlier log; those are counted once.`];
  });
  return a;
}
