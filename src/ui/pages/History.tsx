import { useMemo, useState } from 'react';
import { memberTimeline, type HistoryEntry, type HistoryPlayer } from '../../analysis/history';
import { mean, perfPctGap } from '../../analysis/util';
import { Trend } from '../components/charts';
import { Card, DataTable, PctText, TeamTag, Who, fmtNum, fmtPct, scoreColour, teamColourOf } from '../components/ui';
import { useApp } from '../state';

type Line = { entry: HistoryEntry; p: HistoryPlayer };
const dateLabel = (e: HistoryEntry) => e.date.slice(5).split('-').reverse().join('/');
const avg = (xs: (number | null | undefined)[]) => { const v = xs.filter((x): x is number => x !== null && x !== undefined && !isNaN(x)); return v.length ? mean(v) : null; };

/** A tiny line of the last few values, for the members table. */
function Spark({ values }: { values: (number | null)[] }) {
  const v = values.map(x => (x === null ? null : Math.max(0.4, Math.min(1.6, x))));
  const pts = v.map((y, i) => (y === null ? null : [4 + (i * 72) / Math.max(1, v.length - 1), 22 - ((y - 0.4) / 1.2) * 20] as const)).filter(Boolean) as (readonly [number, number])[];
  if (pts.length < 2) return <span className="faint small">–</span>;
  return (
    <svg width="80" height="24" viewBox="0 0 80 24" aria-hidden="true">
      <line x1="0" x2="80" y1={22 - ((1 - 0.4) / 1.2) * 20} y2={22 - ((1 - 0.4) / 1.2) * 20} stroke="#44444c" strokeDasharray="2 3" />
      <polyline fill="none" stroke="var(--accent)" strokeWidth="2" points={pts.map(p => p.join(',')).join(' ')} />
      <circle cx={pts[pts.length - 1][0]} cy={pts[pts.length - 1][1]} r="3" fill="var(--accent)" />
    </svg>
  );
}

export function HistoryPage() {
  const { history, setHistory, officer } = useApp();
  const [role, setRole] = useState('All');
  const [member, setMember] = useState<string | null>(null);
  const tl = useMemo(() => memberTimeline(history), [history]);
  const nights = [...history].sort((a, b) => b.start - a.start);
  const members = Object.entries(tl).map(([m, list]) => {
    const last = list[list.length - 1], prev = list[list.length - 2];
    const perfs = list.map(l => l.p.perf);
    return {
      member: m, list, last: last.p, cls: last.p.cls, spec: last.p.spec, role: last.p.role,
      nights: list.length, teams: [...new Set(list.map(l => l.entry.team))],
      latest: last.p.perf, change: last.p.perf !== null && prev?.p.perf !== null && prev ? last.p.perf - prev.p.perf! : null,
      avgPerf: avg(perfs), avgPct: avg(list.map(l => l.p.pct)), cons: avg(list.map(l => l.p.consScore)),
      deaths: avg(list.map(l => l.p.killDeaths / Math.max(1, l.p.kills))),
      repeat: (() => { const c: Record<string, number> = {}; list.slice(-4).forEach(l => l.p.flags.forEach(f => { c[f] = (c[f] || 0) + 1; })); return Object.entries(c).filter(([, n]) => n >= 2).map(([f]) => f); })(),
      spark: perfs.slice(-8),
    };
  }).filter(m => role === 'All' || m.role === role);
  const roles = ['All', ...new Set(Object.values(tl).map(l => l[l.length - 1].p.role))];
  const sel = member ? tl[member] : null;

  if (!history.length) return (
    <Card title="History" sub="Every night you analyse is added here, so you can follow each member across nights and teams.">
      <p className="muted">Nothing saved yet. Analyse a night and it will show up here.</p>
    </Card>
  );

  return (
    <div className="stack">
      {sel && member && <MemberDetail member={member} list={sel} close={() => setMember(null)} />}
      <Card title="Members across nights" fold="history:members across nights" sub="Every rostered member, whichever team they raided with. Alts count towards their main. Click a member for their trend.">
        <div className="row small" style={{ marginBottom: 10 }}>
          <span className="muted">Role:</span>
          {roles.map(r => <button key={r} className={`btn small ${role === r ? 'primary' : ''}`} onClick={() => setRole(r)}>{r}</button>)}
        </div>
        <DataTable rowKey={r => r.member} rows={members} initialSort="nights" onRow={r => { setMember(r.member); window.scrollTo({ top: 0, behavior: 'smooth' }); }} maxHeight={640}
          columns={[
            { key: 'member', label: 'Member', value: r => r.member, render: r => <Who member={r.member} cls={r.cls} spec={r.spec} sub={`${r.spec || r.cls} · ${r.role}`} /> },
            { key: 'teams', label: 'Teams', render: r => <span className="row" style={{ gap: 4 }}>{r.teams.map(t => <TeamTag key={t} team={t} />)}</span> },
            { key: 'nights', label: 'Logs', num: true, value: r => r.nights },
            { key: 'latest', label: 'Latest vs avg', num: true, value: r => r.latest, render: r => <span style={{ color: scoreColour(r.latest) }}>{fmtPct(r.latest)}</span>, title: 'DPS against our class average (healers: their team) on the latest night' },
            { key: 'change', label: 'Change', num: true, value: r => r.change, render: r => r.change === null ? <span className="faint">–</span> : <span style={{ color: r.change >= 0.05 ? 'var(--good)' : r.change <= -0.05 ? 'var(--bad)' : 'var(--muted)' }}>{r.change > 0 ? '▲' : r.change < 0 ? '▼' : ''} {Math.abs(Math.round(r.change * 100))}</span>, title: 'Points up or down on their previous log' },
            { key: 'spark', label: 'Trend', render: r => <Spark values={r.spark} /> },
            { key: 'avgPerf', label: 'Average', num: true, value: r => r.avgPerf, render: r => fmtPct(r.avgPerf) },
            { key: 'avgPct', label: 'Avg percentile', num: true, value: r => r.avgPct, render: r => <PctText p={r.avgPct} /> },
            { key: 'gap', label: 'Avg − pct', num: true, value: r => perfPctGap(r.avgPerf, r.avgPct), render: r => perfPctGap(r.avgPerf, r.avgPct) ?? '–', title: 'vs average (as points above or below 100%) minus how far the WCL percentile is from 50. Positive = stronger in our raid than against other guilds; negative = the reverse.' },
            { key: 'cons', label: 'Consumables', num: true, value: r => r.cons, render: r => <span style={{ color: scoreColour(r.cons, 0.99, 0.9) }}>{fmtPct(r.cons)}</span> },
            { key: 'deaths', label: 'Deaths per kill', num: true, value: r => r.deaths, render: r => (r.deaths === null ? '–' : r.deaths.toFixed(2)) },
            ...(officer ? [{ key: 'repeat', label: 'Repeated flags', wrap: true, render: (r: any) => r.repeat.length ? <span className="small" style={{ color: 'var(--warn)' }}>{r.repeat.join(', ')}</span> : <span className="faint">–</span> }] : []),
          ]} />
      </Card>

      <Card title="Nights saved" fold="history:nights saved" sub="One line per team per night. Remove a line to leave it out of trends.">
        <DataTable rowKey={e => e.code + e.team} rows={nights} initialSort="date"
          columns={[
            { key: 'date', label: 'Date', value: e => e.start, render: e => e.date },
            { key: 'team', label: 'Team', value: e => e.team, render: e => <TeamTag team={e.team} /> },
            { key: 'kills', label: 'Kills', num: true, value: e => e.kills, render: e => `${e.kills} / ${e.pulls}`, title: 'Kills / pulls (20-man)' },
            { key: 'bosses', label: 'Bosses killed', wrap: true, render: e => <span className="small muted">{e.bossesKilled.join(', ')}</span> },
            { key: 'down', label: 'Downtime', num: true, value: e => e.downtimePct, render: e => fmtPct(e.downtimePct) },
            { key: 'dpp', label: 'Deaths / pull', num: true, value: e => e.deathsPerPull, render: e => e.deathsPerPull.toFixed(1) },
            { key: 'dps', label: 'Kill DPS', num: true, value: e => e.avgKillDps, render: e => fmtNum(e.avgKillDps) },
            { key: 'players', label: 'Players', num: true, value: e => e.players.length },
            { key: 'x', label: '', render: e => <button className="btn small" onClick={ev => { ev.stopPropagation(); if (confirmRemove(e)) setHistory(history.filter(h => !(h.code === e.code && h.team === e.team))); }}>Remove</button> },
          ]} />
      </Card>

      <NightTrend nights={nights} />
    </div>
  );
}

function confirmRemove(e: HistoryEntry) {
  return window.confirm(`Remove ${e.team} on ${e.date} from history? You can add it back by analysing that log again.`);
}

function NightTrend({ nights }: { nights: HistoryEntry[] }) {
  const teams = [...new Set(nights.map(n => n.team))].filter(t => nights.filter(n => n.team === t).length >= 2);
  if (!teams.length) return null;
  const xs = [...new Set(nights.map(n => n.start))].sort((a, b) => a - b);
  const labelOf = (x: number) => dateLabel(nights.find(n => n.start === x)!);
  const series = (f: (e: HistoryEntry) => number | null) => teams.map((t, i) => ({
    label: t, colour: teamColourOf(t, i),
    points: nights.filter(n => n.team === t).sort((a, b) => a.start - b.start).map(n => ({ x: n.start, y: f(n), tip: `${t} ${n.date}: ${f(n) === null ? '–' : f(n)!.toFixed(2)}` })),
  }));
  return (
    <div className="grid two">
      <Card title="Downtime by night" fold="history:downtime by night" sub="Share of the raid spent out of combat between the first and last pull. Lower is better.">
        <Trend series={series(n => n.downtimePct)} yDomain={[0, 0.7]} yFormat={v => `${Math.round(v * 100)}%`} xLabels={xs.map(x => ({ x, label: labelOf(x) }))} />
      </Card>
      <Card title="Deaths per pull by night" fold="history:deaths per pull by night" sub="Unique deaths per 20-man pull. Lower is better.">
        <Trend series={series(n => n.deathsPerPull)} yDomain={[0, Math.max(12, ...nights.map(n => Math.ceil(n.deathsPerPull)))]} yFormat={v => v.toFixed(0)} xLabels={xs.map(x => ({ x, label: labelOf(x) }))} />
      </Card>
    </div>
  );
}

function MemberDetail({ member, list, close }: { member: string; list: Line[]; close: () => void }) {
  const { officer } = useApp();
  const last = list[list.length - 1].p;
  const xl = list.map(l => ({ x: l.entry.start, label: dateLabel(l.entry) }));
  const pt = (f: (p: HistoryPlayer) => number | null, fmt: (v: number) => string) => list.map(l => ({ x: l.entry.start, y: f(l.p), tip: <span><b>{l.entry.date}</b> · {l.entry.team} · {l.p.player}<br />{f(l.p) === null ? '–' : fmt(f(l.p)!)}</span> }));
  const healer = last.role === 'Healer';
  return (
    <Card title={<Who member={member} cls={last.cls} spec={last.spec} sub={`${list.length} logs · characters: ${[...new Set(list.map(l => l.p.player))].join(', ')}`} />}
      actions={<button className="btn small" onClick={close} aria-label="Close">✕</button>}>
      <div className="grid two">
        <div>
          <h3>Against our class average</h3>
          <Trend series={[{ label: 'vs average', colour: 'var(--accent)', points: pt(p => p.perf, v => `${Math.round(v * 100)}%`) }]} yDomain={[0.4, 1.6]} refY={1} yFormat={v => `${Math.round(v * 100)}%`} xLabels={xl} height={200} />
        </div>
        <div>
          <h3>Warcraft Logs percentile</h3>
          <Trend series={[{ label: 'percentile', colour: '#a335ee', points: pt(p => p.pct, v => `${Math.round(v)}`) }]} yDomain={[0, 100]} refY={50} yFormat={v => `${Math.round(v)}`} xLabels={xl} height={200} />
        </div>
      </div>
      <DataTable rowKey={l => l.entry.code + l.entry.team} rows={[...list].reverse()}
        columns={[
          { key: 'date', label: 'Date', render: l => l.entry.date },
          { key: 'team', label: 'Team', render: l => <TeamTag team={l.entry.team} /> },
          { key: 'char', label: 'Character', render: l => `${l.p.player} (${l.p.spec || l.p.cls})` },
          { key: 'kills', label: 'Kills', num: true, render: l => l.p.kills },
          { key: 'perf', label: 'vs avg', num: true, render: l => <span style={{ color: scoreColour(l.p.perf) }}>{fmtPct(l.p.perf)}</span> },
          { key: 'pct', label: 'Percentile', num: true, render: l => <PctText p={l.p.pct} /> },
          healer ? { key: 'hpm', label: 'Heal / mana', num: true, render: l => (l.p.hpm === null ? '–' : l.p.hpm.toFixed(1)) } : { key: 'active', label: 'Active', num: true, render: l => fmtPct(l.p.active) },
          healer ? { key: 'oh', label: 'Overheal', num: true, render: l => fmtPct(l.p.overheal) } : { key: 'avoid', label: 'Avoidable / pull', num: true, render: l => fmtNum(l.p.avoidPerPull) },
          { key: 'deaths', label: 'Deaths on kills', num: true, render: l => l.p.killDeaths },
          { key: 'cons', label: 'Consumables', num: true, render: l => <span style={{ color: scoreColour(l.p.consScore, 0.99, 0.9) }}>{fmtPct(l.p.consScore)}</span> },
          { key: 'ench', label: 'Enchants', num: true, render: l => fmtPct(l.p.enchantPct) },
          { key: 'ilvl', label: 'Item level', num: true, render: l => l.p.ilvl },
          ...(officer ? [{ key: 'flags', label: 'Flags', wrap: true, render: (l: any) => <span className="small muted">{l.p.flags.join(', ') || '–'}</span> }] : []),
        ]} />
    </Card>
  );
}
