/** Runs a full analysis in the browser: fetch both reports, analyse, fetch healer spells and percentiles, analyse again. */
import { duplicateFortyMan, fetchFightList, fetchHealerSpells, fetchParses, fetchReport } from './api/fetchReport';
import { Wcl } from './api/wcl';
import { analyse } from './analysis/night';
import type { Analysis, Roster } from './analysis/types';
import { GUILD } from './config/guild';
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
  if (percentiles !== 'off') {
    await Promise.all(raws.map((raw, i) => {
      const chars = [...new Map(first.rows.filter(r => r.report === i && r.kill).map(r => [r.player, { name: r.player, healer: first.players.some(p => p.player === r.player && p.role === 'Healer') }])).values()];
      return fetchParses(wcl, raw, chars, percentiles, progress);
    }));
  }
  progress('Analysing');
  const a = analyse(raws.map((raw, i) => ({ raw, label: inputs[i].label })), roster);
  if (raws.some(r => r.parsesLimited)) a.notes = [...(a.notes || []), 'Warcraft Logs limited the percentile look-ups, so some players have no percentile. Re-run this night in a few minutes to fill them in (everything else is saved, so it is quick).'];
  return a;
}
