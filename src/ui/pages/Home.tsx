import { useState } from 'react';
import { reportCode } from '../../api/wcl';
import { toHistory } from '../../analysis/history';
import { GUILD } from '../../config/guild';
import { runAnalysis, type RunProgress } from '../../pipeline';
import { load, save } from '../../store/db';
import type { Analysis } from '../../analysis/types';
import { useApp } from '../state';
import { Card, TeamTag } from '../components/ui';

export function Home({ open }: { open: (a: Analysis) => void }) {
  const app = useApp();
  const [links, setLinks] = useState(['', '']);
  const [labels, setLabels] = useState(['', '']);
  const [busy, setBusy] = useState(false);
  const [prog, setProg] = useState<RunProgress | null>(null);
  const [err, setErr] = useState('');
  const codes = links.map(reportCode);

  async function go() {
    setErr('');
    const inputs = links.map((_, i) => ({ code: codes[i]!, label: labels[i] || undefined })).filter((x, i) => links[i].trim() && x.code);
    if (!inputs.length) { setErr('Paste at least one Warcraft Logs report link.'); return; }
    if (links.some((l, i) => l.trim() && !codes[i])) { setErr("One of the links doesn't look like a Warcraft Logs report link (…warcraftlogs.com/reports/XXXX)."); return; }
    setBusy(true);
    try {
      const a = await runAnalysis(inputs, app.settings.apiKey, app.roster, setProg, app.settings.percentiles);
      // Team names from Settings apply when both logs are from the same night.
      if (a.mode === 'teams') a.reports.forEach((r, i) => { if (!labels[i] && app.settings.teams[i] && app.settings.teams[i] !== r.label) relabel(a, r.label, app.settings.teams[i]); });
      const id = a.reports.map(r => r.code).join('+');
      await save('analysis:' + id, a);
      const rec = [{ id, codes: a.reports.map(r => r.code), labels: a.reports.map(r => r.label), title: a.reports.map(r => r.title).join(' / '), date: a.reports[0].date, createdAt: Date.now() }, ...app.recent.filter(r => r.id !== id)].slice(0, 20);
      app.setRecent(rec);
      const entries = toHistory(a, app.settings.avoid);
      app.setHistory([...app.history.filter(h => !entries.some(e => e.code === h.code && e.team === h.team)), ...entries]);
      open(a);
    } catch (e: any) {
      setErr(e?.message || String(e));
    } finally {
      setBusy(false);
    }
  }

  const step = prog ? Math.min(0.97, prog.done / Math.max(1, prog.queued)) : 0;
  return (
    <div className="stack">
      <Card className="hero" title="Analyse a raid night" sub="Paste the Warcraft Logs links for both teams (or two nights to compare). Everything comes from Warcraft Logs.">
        <form className="stack" onSubmit={e => { e.preventDefault(); go(); }}>
          {[0, 1].map(i => (
            <div key={i} className="row" style={{ alignItems: 'flex-end' }}>
              <label className="field grow" style={{ minWidth: 260 }}>
                <span>Log {i + 1}{i === 0 ? '' : ' (optional)'}</span>
                <input className="input" value={links[i]} placeholder={`${GUILD.siteBase}/reports/…`} onChange={e => setLinks(l => l.map((x, j) => (j === i ? e.target.value : x)))} aria-invalid={!!links[i] && !codes[i]} />
              </label>
              <label className="field" style={{ width: 180 }}>
                <span>Label</span>
                <input className="input" value={labels[i]} placeholder={app.settings.teams[i] || 'Auto'} onChange={e => setLabels(l => l.map((x, j) => (j === i ? e.target.value : x)))} />
              </label>
            </div>
          ))}
          <p className="muted small" style={{ margin: 0 }}>Two logs from the same night are treated as two teams (the shared 40-man is counted once). Logs from different nights are compared night against night. Leave the label empty to use {app.settings.teams.join(' / ')} or the date.</p>
          <div className="row">
            <button className="btn primary" type="submit" disabled={busy}>{busy ? 'Analysing…' : 'Analyse'}</button>
            {busy && prog && <span className="muted small">{prog.step} · {prog.done} of {prog.queued} requests{prog.cached ? `, ${prog.cached} from saved data` : ''}</span>}
          </div>
          {busy && <div className="progress" aria-hidden="true"><div style={{ width: `${step * 100}%` }} /></div>}
          {err && <div className="notice bad" role="alert">{err}</div>}
        </form>
      </Card>

      {app.recent.length > 0 && (
        <Card title="Recent analyses" sub="Saved on this computer. Opening one doesn't use any Warcraft Logs requests.">
          <div className="stack">
            {app.recent.map(r => (
              <div key={r.id} className="row" style={{ justifyContent: 'space-between', borderTop: '1px solid #26262b', paddingTop: 10 }}>
                <div className="row" style={{ gap: 8 }}>
                  <b>{r.date}</b>
                  {r.labels.map((l, i) => <TeamTag key={i} team={l} index={i} />)}
                  <span className="muted small">{r.title}</span>
                </div>
                <div className="row" style={{ gap: 8 }}>
                  <button className="btn small" onClick={async () => { const a = await load<Analysis | null>('analysis:' + r.id, null); if (a) open(a); }}>Open</button>
                  <button className="btn small" onClick={() => { setLinks(r.codes.map(c => `${GUILD.siteBase}/reports/${c}`).concat(['', '']).slice(0, 2)); setLabels(['', '']); }}>Re-run</button>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}

/** Rename a team label everywhere in an analysis. */
export function relabel(a: Analysis, from: string, to: string) {
  const fix = (o: { team: string }) => { if (o.team === from) o.team = to; };
  a.reports.forEach(r => { if (r.label === from) r.label = to; });
  [a.sections, a.pulls, a.debuffs, a.rows, a.healers].forEach(list => (list as { team: string }[]).forEach(fix));
  a.players.forEach(p => { if (p.team === from) { p.team = to; p.key = `${to}|${p.player}`; } });
  a.bosses.forEach(b => { if (b.bestKill) fix(b.bestKill); b.wipes.forEach(fix); });
}
