import { useApp } from '../../state';
import { useState } from 'react';
import type { Analysis, PlayerSummary } from '../../../analysis/types';
import { Scatter } from '../../components/charts';
import { Card, DataTable, Meter, PctText, TeamTag, Tone, Who, fmtK, fmtPct, scoreColour, teamColourOf } from '../../components/ui';
import { teamIndex, useDerived } from '../../derive';

export function PlayersTab({ a, openPlayer }: { a: Analysis; openPlayer: (k: string) => void }) {
  const d = useDerived(a);
  const { officer } = useApp();
  const [role, setRole] = useState('All');
  const [team, setTeam] = useState('All');
  const teams = ['All', ...new Set(a.players.map(p => p.team))];
  const rows = a.players.filter(p => (role === 'All' || p.role === role) && (team === 'All' || p.team === team));
  const typeOf = (p: PlayerSummary) => d.points.find(x => x.key === p.key)?.type;
  const pts = a.players.filter(p => p.perf !== null && p.pct !== null && p.role !== 'Tank' && (team === 'All' || p.team === team) && (role === 'All' || p.role === role));
  return (
    <div className="stack">
      <div className="row">
        <span className="muted">Role:</span>
        {['All', 'Tank', 'Healer', 'Melee', 'Ranged'].map(r => <button key={r} className={`btn small ${role === r ? 'primary' : ''}`} onClick={() => setRole(r)}>{r}</button>)}
        <span className="muted" style={{ marginLeft: 12 }}>Team:</span>
        {teams.map(t => <button key={t} className={`btn small ${team === t ? 'primary' : ''}`} onClick={() => setTeam(t)}>{t}</button>)}
      </div>
      <Card className="flush" title="Players" fold="players:players" sub="Click a player for their report card. vs class avg = DPS against the median of the same class on each kill, both teams together (fewer than 3 of the class: against all melee or ranged). Healers are against their own team's healers. WCL = Warcraft Logs percentile on kills, against every player of the same spec on Forever who killed that boss.">
        <DataTable rowKey={p => p.key} rows={rows} onRow={p => openPlayer(p.key)} initialSort={a.players.some(p => p.pct !== null) ? 'pct' : 'perf'} columns={[
          { key: 'who', label: 'Player', value: p => p.member, render: p => <Who member={p.member} player={p.player} cls={p.cls} spec={p.spec} sub={`${p.spec} · ${p.player}`} /> },
          { key: 'team', label: 'Team', value: p => p.team, render: p => <TeamTag team={p.team} index={teamIndex(a, p.team)} /> },
          { key: 'role', label: 'Role', value: p => p.role },
          { key: 'kills', label: 'Kills', num: true, value: p => p.kills, render: p => `${p.kills}/${p.pulls}` },
          { key: 'pct', label: 'WCL avg', title: 'Average Warcraft Logs percentile on kills: against every player of the same spec on Forever who killed that boss', num: true, value: p => p.pct, render: p => <PctText p={p.pct} /> },
          { key: 'best', label: 'WCL best', num: true, value: p => p.bestPct, render: p => <PctText p={p.bestPct} /> },
          { key: 'perf', label: 'vs class avg', title: 'DPS against the same class on each kill (healers: their team\'s healers)', num: true, value: p => p.perf, render: p => <Meter value={p.perf} max={1.5} mark={1 / 1.5 * 1.5} colour={scoreColour(p.perf, 1, 0.85)} label={fmtPct(p.perf)} /> },
          { key: 'active', label: 'Active', num: true, title: 'Active time divided by time alive, on kills', value: p => p.active, render: p => fmtPct(p.active) },
          { key: 'deaths', label: 'Deaths', num: true, title: 'All pulls (on kills)', value: p => p.deaths, render: p => <>{p.deaths} <span className="faint">({p.killDeaths})</span></> },
          { key: 'avoid', label: 'Avoidable', num: true, title: 'Avoidable damage taken per pull', value: p => d.avoid.perPull[p.key] || 0, render: p => { const v = d.avoid.perPull[p.key] || 0; return <span style={{ color: v >= 2 * d.avoid.median && v > 1500 ? 'var(--bad)' : undefined }}>{fmtK(v)}</span>; } },
          { key: 'cons', label: 'Consumables', num: true, value: p => p.consScore, render: p => <Meter value={p.consScore} colour={scoreColour(p.consScore, 0.99, 0.9)} /> },
          { key: 'ench', label: 'Enchants', num: true, value: p => p.enchantPct, render: p => <span style={{ color: scoreColour(p.enchantPct, 1, 0.8) }}>{fmtPct(p.enchantPct)}</span> },
          { key: 'ilvl', label: 'ilvl', num: true, value: p => p.ilvl },
          ...(!officer ? [] : [{ key: 'point', label: 'Talking point', value: (p: any) => typeOf(p), render: (p: any) => { const t = typeOf(p); return t === 'Shout out' ? <Tone tone="good">Shout out</Tone> : t === 'Conversation' ? <Tone tone="improve">Talk</Tone> : t === 'Watch next week' ? <Tone tone="watch">Watch</Tone> : <Tone tone="neutral">On track</Tone>; } }]),
        ]} />
      </Card>
      <Card title="Average against percentile" fold="players:average against percentile" sub="Right = above our own players of the same class. Up = high against every guild on Forever (WCL percentile). Bottom-right means strong for the raid but the raid as a whole has room to grow; top-left means strong globally on fewer kills or with weaker raid support.">
        <Scatter xLabel="vs our class average" yLabel="WCL percentile" xDomain={[0.4, 1.6]} yDomain={[0, 100]} xRef={1} yRef={50}
          points={pts.map(p => ({ x: p.perf!, y: p.pct!, label: p.member, colour: teamColourOf(p.team, teamIndex(a, p.team)), detail: <><b>{p.member}</b> ({p.team}, {p.spec})<br />vs {p.perfVs || 'raid'} average {fmtPct(p.perf)} · WCL {Math.round(p.pct!)}<br />{p.kills} kills</> }))} />
        <div className="legend">{[...new Set(pts.map(p => p.team))].map(t => <span key={t}><i style={{ background: teamColourOf(t, teamIndex(a, t)) }} />{t}</span>)}</div>
      </Card>
    </div>
  );
}
