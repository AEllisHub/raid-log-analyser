/** Runs an analysis and stores it with the night's history: used by the home page and by "Fill in percentiles". */
import { toHistory } from '../analysis/history';
import type { Analysis } from '../analysis/types';
import { runAnalysis, type RunProgress } from '../pipeline';
import { save } from '../store/db';
import { GUILD } from '../config/guild';
import type { useApp } from './state';

type App = ReturnType<typeof useApp>;

export function relabel(a: Analysis, from: string, to: string) {
  const fix = (o: { team: string }) => { if (o.team === from) o.team = to; };
  a.reports.forEach(r => { if (r.label === from) r.label = to; });
  [a.sections, a.pulls, a.debuffs, a.debuffWipes || [], a.rows, a.healers].forEach(list => (list as { team: string }[]).forEach(fix));
  a.players.forEach(p => { if (p.team === from) { p.team = to; p.key = `${to}|${p.player}`; } });
  a.bosses.forEach(b => { if (b.bestKill) fix(b.bestKill); b.wipes.forEach(fix); });
}

export async function analyseAndStore(app: App, inputs: { code: string; label?: string }[], onProgress: (p: RunProgress) => void): Promise<Analysis> {
  const a = await runAnalysis(inputs, app.settings.apiKey, app.roster, onProgress, app.settings.percentiles);
  // Team names from Settings apply when both logs are from the same night.
  if (a.mode === 'teams') a.reports.forEach((r, i) => { if (!inputs[i]?.label && r.label === (GUILD.teams[i] || `Log ${i + 1}`) && app.settings.teams[i] && app.settings.teams[i] !== r.label) relabel(a, r.label, app.settings.teams[i]); });
  const id = a.reports.map(r => r.code).join('+');
  await save('analysis:' + id, a);
  const rec = [{ id, codes: a.reports.map(r => r.code), labels: a.reports.map(r => r.label), title: a.reports.map(r => r.title).join(' / '), date: a.reports[0].date, createdAt: Date.now() }, ...app.recent.filter(r => r.id !== id)].slice(0, 20);
  app.setRecent(rec);
  const entries = toHistory(a, app.settings.avoid);
  app.setHistory([...app.history.filter(h => !entries.some(e => e.code === h.code && e.team === h.team)), ...entries]);
  return a;
}
