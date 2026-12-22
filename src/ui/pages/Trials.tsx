import { useMemo, useState } from 'react';
import { trialReport, type Indicator, type Level, type TrialReport, type TrialStatus } from '../../analysis/trials';
import { CLASS_COLOUR } from '../../config/game';
import { Card, PctText, SpecIcon, TeamTag, fmtNum, fmtPct } from '../components/ui';
import { useApp } from '../state';
import { useTrials } from '../trials';

const WORD: Record<Level, string> = { good: 'On target', ok: 'Close', work: 'Below the line', none: 'Not judged' };
const ARROW = { better: '▲', worse: '▼', same: '▬' } as const;
const TREND = { better: 'improving', worse: 'slipping', same: 'steady' } as const;
const STATUSES: TrialStatus[] = ['On trial', 'Extended', 'Passed', 'Ended'];
const nice = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

/** A tiny line of one indicator across the trial's nights. */
function Spark({ points, level }: { points: (number | null)[]; level: Level }) {
  const l = points.map((v, i) => ({ v, i })).filter((x): x is { v: number; i: number } => x.v !== null);
  if (l.length < 2) return <span className="trial-spark" aria-hidden="true" />;
  const lo = Math.min(...l.map(x => x.v)), hi = Math.max(...l.map(x => x.v)), n = points.length - 1 || 1;
  const xy = (x: { v: number; i: number }) => `${(4 + (x.i / n) * 72).toFixed(1)},${(20 - (hi === lo ? 0.5 : (x.v - lo) / (hi - lo)) * 16).toFixed(1)}`;
  return (
    <svg className={`trial-spark ${level}`} viewBox="0 0 80 24" width="80" height="24" role="img" aria-label={`${l.length} nights`}>
      <polyline points={l.map(xy).join(' ')} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
      {l.map(x => { const [cx, cy] = xy(x).split(','); return <circle key={x.i} cx={cx} cy={cy} r="2.4" fill="currentColor" />; })}
    </svg>
  );
}

function Tile({ i }: { i: Indicator }) {
  return (
    <div className={`trial-tile ${i.level}`} title={i.why}>
      <div className="trial-tile-top"><span className="trial-dot" aria-hidden="true" /><span className="trial-label">{i.label}</span></div>
      <div className="trial-value">{i.text}</div>
      <div className="trial-sub">{WORD[i.level]} · target {i.target}</div>
      {i.trend && <div className={`trial-trend ${i.trend}`} title="Their latest night against their first">{TREND[i.trend]} since their first night</div>}
      <Spark points={i.points} level={i.level} />
    </div>
  );
}

function TrialCard({ r, status, note, onInfo, onEnd, openCard }: { r: TrialReport; status: TrialStatus; note: string; onInfo: (i: { since?: string; note?: string; status?: TrialStatus }) => void; onEnd: () => void; openCard?: () => void }) {
  return (
    <Card id={`trial-${r.member}`} fold={`trials:${r.member}`}
      title={<span className="row" style={{ gap: 10 }}>{r.cls && <SpecIcon spec={r.spec} cls={r.cls} />}<span style={{ color: CLASS_COLOUR[r.cls] || 'var(--text)' }}>{r.member}</span><span className={`trial-verdict ${r.verdict.level}`}>{r.verdict.level === 'good' ? 'On track' : r.verdict.level === 'ok' ? 'Mixed' : r.verdict.level === 'work' ? 'Needs a conversation' : 'No data yet'}</span></span>}
      sub={<>{r.spec || 'No logs yet'}{r.role ? ` · ${r.role}` : ''} · {status}{r.since ? ` since ${nice(r.since)}` : ''} · {r.attended} of {r.raidNights} analysed night{r.raidNights === 1 ? '' : 's'}</>}
      actions={openCard && <button className="btn small" onClick={openCard}>Latest report card</button>}>
      <p className={`trial-summary ${r.verdict.level}`}>{r.verdict.text}</p>
      <div className="trial-tiles">{r.indicators.map(i => <Tile key={i.id} i={i} />)}</div>

      {r.nights.length > 0 && (
        <div className="table-wrap" style={{ marginTop: 14 }}>
          <table className="data">
            <thead><tr><th>Night</th><th>Team</th><th>Played</th><th className="num">Pulls</th><th className="num">WCL pct</th><th className="num">vs avg</th><th className="num">Active</th><th className="num">Deaths</th><th className="num">Avoidable /pull</th><th className="num">Consumables</th><th className="num">Enchants</th><th>Flagged for</th></tr></thead>
            <tbody>
              {r.nights.map((n, k) => (
                <tr key={k}>
                  <td>{nice(n.date)}</td><td><TeamTag team={n.team} /></td><td className="small">{n.p.spec}</td>
                  <td className="num">{n.p.pulls}</td><td className="num"><PctText p={n.p.pct} /></td><td className="num">{fmtPct(n.p.perf)}</td>
                  <td className="num">{fmtPct(n.p.active)}</td><td className="num">{n.p.deaths}{n.deathRatio !== null && <span className="muted small"> ({n.deathRatio.toFixed(1)}×)</span>}</td>
                  <td className="num">{fmtNum(n.p.avoidPerPull)}{n.avoidRatio !== null && <span className="muted small"> ({n.avoidRatio.toFixed(1)}×)</span>}</td>
                  <td className="num">{fmtPct(n.p.consScore)}</td><td className="num">{fmtPct(n.p.enchantPct)}</td>
                  <td className="small muted">{n.p.flags.join(', ') || '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {r.flags.length > 0 && <p className="small" style={{ marginTop: 10 }}><b>Came up more than once:</b> {r.flags.filter(f => f[1] > 1).map(f => `${f[0]} (${f[1]} nights)`).join(', ') || 'nothing yet'}</p>}

      <div className="trial-admin">
        <label className="field"><span>Trial started</span><input className="input" type="date" value={r.since || ''} onChange={e => onInfo({ since: e.target.value || undefined })} /></label>
        <label className="field"><span>Status</span><select className="input" value={status} onChange={e => onInfo({ status: e.target.value as TrialStatus })}>{STATUSES.map(s => <option key={s}>{s}</option>)}</select></label>
        <label className="field grow"><span>Officer notes (kept in this browser and in backups)</span><textarea className="input" rows={2} value={note} onChange={e => onInfo({ note: e.target.value })} placeholder="What was agreed, who is mentoring, what to look at next raid…" /></label>
        <button className="btn small" onClick={() => { if (window.confirm(`Take ${r.member} off the trial list? Their notes here are removed; their saved nights are kept.`)) onEnd(); }}>Remove from trials</button>
      </div>
    </Card>
  );
}

/** Officer-only: every trial member's progress in one place, from the nights saved in History. */
export function TrialsPage() {
  const app = useApp();
  const t = useTrials();
  const [pick, setPick] = useState('');
  const members = useMemo(() => [...new Set([...Object.values(app.roster).map(e => e.nick.replace(/ \(alt\)$/, '')), ...app.history.flatMap(h => h.players.map(p => p.member))])].filter(m => m && !t.trials[m]).sort((a, b) => a.localeCompare(b)), [app.roster, app.history, t.trials]);
  const reports = useMemo(() => Object.entries(t.trials).map(([m, info]) => ({ info, r: trialReport(m, info, app.history) })).sort((a, b) => a.r.member.localeCompare(b.r.member)), [t.trials, app.history]);
  const cardOf = (m: string) => { const p = app.analysis?.players.find(x => x.member === m); return p ? () => { window.location.hash = `#/report/players?p=${encodeURIComponent(p.key)}`; } : undefined; };
  if (!t.ready) return <p className="muted">Loading…</p>;
  return (
    <div className="stack">
      <Card title="Trials" sub="Every trial member's progress in one place, built from the nights saved in History. Nothing here is shown to raiders.">
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <select className="input" style={{ width: 240, flex: '0 1 240px' }} value={pick} onChange={e => setPick(e.target.value)} aria-label="Member to put on trial"><option value="">Pick a member…</option>{members.map(m => <option key={m}>{m}</option>)}</select>
          <button className="btn primary" disabled={!pick} onClick={() => { t.start(pick); setPick(''); }}>Mark as trial</button>
          <span className="muted small">You can also tick Trial beside a name on the Roster page. The start date defaults to today; move it back to count earlier nights.</span>
        </div>
        {reports.length > 0 && (
          <div className="table-wrap" style={{ marginTop: 14 }}>
            <table className="data trial-grid">
              <thead><tr><th>Trial</th><th>Overall</th>{reports[0].r.indicators.map(i => <th key={i.id} className="num" title={i.why}>{i.label}</th>)}</tr></thead>
              <tbody>
                {reports.map(({ r, info }) => (
                  <tr key={r.member}>
                    <td><a href={`#/trials`} onClick={e => { e.preventDefault(); document.getElementById(`trial-${r.member}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }} style={{ color: CLASS_COLOUR[r.cls] || 'var(--text)', fontWeight: 700 }}>{r.member}</a><div className="small muted">{info.status || 'On trial'}</div></td>
                    <td><span className={`trial-verdict ${r.verdict.level}`}>{r.verdict.level === 'good' ? 'On track' : r.verdict.level === 'ok' ? 'Mixed' : r.verdict.level === 'work' ? 'Needs a conversation' : 'No data yet'}</span></td>
                    {r.indicators.map(i => <td key={i.id} className="num"><span className={`trial-cell ${i.level}`} title={`${WORD[i.level]} · target ${i.target}`}>{i.text}{i.trend && i.trend !== 'same' ? <span className={`trial-arrow ${i.trend}`} title={`${TREND[i.trend]} since their first night`}>{ARROW[i.trend]}</span> : null}</span></td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {!reports.length && <p className="muted" style={{ marginTop: 12 }}>Nobody is marked as a trial yet.</p>}
        <p className="muted small" style={{ marginTop: 10 }}>Green is on target, amber is close, red is below the line, grey is not judged (tanks' damage, or no data). A green arrow means improving since their first night, a red one slipping. Hover any figure for how it is worked out. Only analysed nights count, so analyse each raid night to keep this current.</p>
      </Card>
      {reports.map(({ r, info }) => <TrialCard key={r.member} r={r} status={info.status || 'On trial'} note={info.note || ''} onInfo={i => t.set(r.member, i)} onEnd={() => t.end(r.member)} openCard={cardOf(r.member)} />)}
    </div>
  );
}
