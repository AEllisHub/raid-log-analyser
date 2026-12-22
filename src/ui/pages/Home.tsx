import { useState } from 'react';
import { reportCode } from '../../api/wcl';
import { GUILD } from '../../config/guild';
import type { RunProgress } from '../../pipeline';
import { analyseAndStore } from '../run';
import { load } from '../../store/db';
import type { Analysis } from '../../analysis/types';
import { useApp } from '../state';
import { Card, TeamTag } from '../components/ui';
import { GuildLogs, LogPreview, OwnKey } from './GuildLogs';
import logo from '../../assets/logo.webp';

export function Home({ open }: { open: (a: Analysis) => void }) {
  const app = useApp();
  const [links, setLinks] = useState(['', '', '', '']);
  const [labels, setLabels] = useState(['', '', '', '']);
  // Logs 3 and 4 are for nights with more than two groups (four 10-man runs); they stay folded away until asked for.
  const [extra, setExtra] = useState(false);
  const slots = extra || links[2].trim() || links[3].trim() ? 4 : 2;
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
      const a = await analyseAndStore(app, inputs, setProg);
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
      <Card className="hero" title={<span className="row" style={{ gap: 14 }}><img src={logo} alt={`${GUILD.name} logo`} width={64} height={64} style={{ objectFit: 'contain' }} />Analyse a raid night</span>} sub="Paste the Warcraft Logs links for both teams (or two nights to compare). Up to four logs, for nights with more groups. Everything comes from Warcraft Logs.">
        <form className="stack" onSubmit={e => { e.preventDefault(); go(); }}>
          {[0, 1, 2, 3].slice(0, slots).map(i => (
            <div key={i}>
            <div className="row" style={{ alignItems: 'flex-end' }}>
              <label className="field grow" style={{ minWidth: 260 }}>
                <span>Log {i + 1}{i === 0 ? '' : ' (optional)'}</span>
                <input className="input" value={links[i]} placeholder={`${GUILD.siteBase}/reports/…`} onChange={e => setLinks(l => l.map((x, j) => (j === i ? e.target.value : x)))} aria-invalid={!!links[i] && !codes[i]} />
              </label>
              <label className="field" style={{ width: 180 }}>
                <span>Label</span>
                <input className="input" value={labels[i]} placeholder={app.settings.teams[i] || 'Auto'} onChange={e => setLabels(l => l.map((x, j) => (j === i ? e.target.value : x)))} />
              </label>
            </div>
            <LogPreview code={codes[i]} />
            </div>
          ))}
          {slots < 4 && <div><button type="button" className="btn small" onClick={() => setExtra(true)}>Add a third and fourth log</button> <span className="muted small">for four 10-man groups, or any night with more than two logs</span></div>}
          <GuildLogs slots={slots} picked={codes} pick={(slot, code) => setLinks(l => l.map((x, j) => (j === slot ? `${GUILD.siteBase}/reports/${code}` : x)))} />
          <OwnKey />
          <p className="muted small" style={{ margin: 0 }}>Logs from the same night are treated as teams (the shared 40-man is counted once; 10-man runs are called Group 1 to 4). Logs from different nights are compared night against night. Leave the label empty to use {app.settings.teams.join(' / ')} or the date.</p>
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
                  <button className="btn small" onClick={() => { setLinks(r.codes.map(c => `${GUILD.siteBase}/reports/${c}`).concat(['', '', '', '']).slice(0, 4)); setLabels(['', '', '', '']); }}>Re-run</button>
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
