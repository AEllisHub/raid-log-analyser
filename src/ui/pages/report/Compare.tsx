import type { ReactNode } from 'react';
import type { Analysis, PlayerSummary } from '../../../analysis/types';
import { mean, perfPctGap, sum } from '../../../analysis/util';
import { Card, DataTable, PctText, TeamTag, Who, fmtNum, fmtPct, fmtTime } from '../../components/ui';
import { useDerived } from '../../derive';

const Delta = ({ v, pct = true, invert = false, d = 0 }: { v: number | null; pct?: boolean; invert?: boolean; d?: number }) => {
  if (v === null || isNaN(v)) return <span className="faint">–</span>;
  const good = invert ? v < 0 : v > 0;
  const txt = pct ? `${v > 0 ? '+' : ''}${(v * 100).toFixed(d)}` : `${v > 0 ? '+' : ''}${v.toFixed(Math.abs(v) >= 10 ? 0 : d)}`;
  return <span style={{ color: Math.abs(v) < (pct ? 0.005 : 0.05) ? 'var(--muted)' : good ? 'var(--good)' : 'var(--bad)', fontWeight: 600 }}>{txt}{pct ? ' pts' : ''}</span>;
};

export function CompareTab({ a, openPlayer }: { a: Analysis; openPlayer: (k: string) => void }) {
  const d = useDerived(a);
  const groups = a.reports.map(r => ({ r, team: r.label, secs: a.sections.filter(s => s.report === r.index && (a.mode === 'nights' || s.size < 40)), ps: a.players.filter(p => p.team === r.label) }));
  const metric = (label: string, f: (g: typeof groups[0]) => number | null, fmt: (v: number | null) => ReactNode, invert = false, pct = true) => ({ label, vals: groups.map(f), fmt, invert, pct });
  const metrics = [
    metric('Bosses killed', g => new Set(a.pulls.filter(p => p.report === g.r.index && p.kill && p.size < 40).map(p => p.boss)).size, v => v ?? '–', false, false),
    metric('Pulls', g => sum(g.secs.map(s => s.pulls)), v => v ?? '–', true, false),
    metric('Downtime', g => (g.secs[0] ? g.secs[0].downtimePct : null), v => fmtPct(v), true),
    metric('Deaths per pull', g => (g.secs[0] ? g.secs[0].deathsPerPull : null), v => (v === null ? '–' : v.toFixed(1)), true, false),
    metric('Raid DPS on kills', g => (g.secs[0] ? g.secs[0].avgKillDps : null), v => fmtNum(v), false, false),
    metric('Consumables', g => mean(g.ps.map(p => p.consScore)), v => fmtPct(v)),
    metric('Enchanted', g => mean(g.ps.filter(p => p.enchantPct !== null).map(p => p.enchantPct!)), v => fmtPct(v)),
    metric('WCL percentile', g => mean(g.ps.filter(p => p.pct !== null).map(p => p.pct!)), v => (v === null ? '–' : Math.round(v)), false, false),
    metric('Avoidable damage per player per pull', g => mean(g.ps.map(p => d.avoid.perPull[p.key] || 0)), v => (v === null ? '–' : fmtNum(v)), true, false),
  ];
  // bosses both logs fought
  const shared = a.bossOrder.filter(b => a.reports.every(r => a.pulls.some(p => p.report === r.index && p.boss === b && (a.mode === 'nights' || p.size < 40))));
  // members in both logs (different nights) or the previous night they played (any team)
  const byMember: Record<string, PlayerSummary[]> = {};
  a.players.forEach(p => { (byMember[p.member] = byMember[p.member] || []).push(p); });
  const both = Object.entries(byMember).filter(([, l]) => l.length >= 2 && a.mode === 'nights');
  const prevRows = a.players.map(p => {
    const t = d.earlierTimeline[p.member];
    const last = t && t[t.length - 1];
    return { p, last };
  }).filter(x => x.last);
  return (
    <div className="stack">
      {groups.length >= 2 && (
        <Card title={a.mode === 'teams' ? 'Team against team' : 'Night against night'} sub={a.mode === 'teams' ? 'The teams or groups on the same night (a shared 40-man is left out).' : 'The same measures for each night.'}>
          <div className="table-wrap">
            <table className="data">
              <thead><tr><th>Measure</th>{groups.map(g => <th key={g.team} className="num"><TeamTag team={g.team} index={g.r.index} /></th>)}{groups.length === 2 && <th className="num">Difference</th>}</tr></thead>
              <tbody>
                {metrics.map(m => (
                  <tr key={m.label}>
                    <td>{m.label}</td>
                    {m.vals.map((v, i) => <td key={i} className="num">{m.fmt(v)}</td>)}
                    {groups.length === 2 && <td className="num">{m.vals[0] !== null && m.vals[1] !== null ? <Delta v={(m.vals[1] as number) - (m.vals[0] as number)} pct={m.pct} invert={m.invert} d={m.pct ? 0 : 1} /> : '–'}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {groups.length === 2 && <p className="muted small">Difference is {groups[1].team} minus {groups[0].team}; green means better.</p>}
        </Card>
      )}
      {groups.length >= 2 && shared.length > 0 && (
        <Card className="flush" title="Same bosses" fold="compare:same bosses" sub="Bosses every log fought.">
          <DataTable rowKey={b => b} rows={shared} columns={[
            { key: 'b', label: 'Boss', value: b => a.bossOrder.indexOf(b), render: b => b },
            ...groups.flatMap(g => [
              { key: g.team + 'k', label: `${g.team} result`, value: (b: string) => a.pulls.filter(p => p.report === g.r.index && p.boss === b).length, render: (b: string) => { const ps = a.pulls.filter(p => p.report === g.r.index && p.boss === b); const k = ps.find(p => p.kill); return k ? <span className="cell-yes">kill on pull {k.pull} · {fmtTime(k.dur)}</span> : <span className="cell-no">{ps.length} wipes</span>; } },
              { key: g.team + 'd', label: `${g.team} deaths`, num: true, value: (b: string) => sum(a.pulls.filter(p => p.report === g.r.index && p.boss === b).map(p => p.deaths.length)) },
              { key: g.team + 'dps', label: `${g.team} kill DPS`, num: true, value: (b: string) => a.pulls.find(p => p.report === g.r.index && p.boss === b && p.kill)?.raidDps ?? null, render: (b: string) => fmtNum(a.pulls.find(p => p.report === g.r.index && p.boss === b && p.kill)?.raidDps ?? null) },
            ]),
          ]} />
        </Card>
      )}
      {both.length > 0 && (
        <Card className="flush" title="Members in both logs" fold="compare:members in both logs" sub="Whichever team they raided with.">
          <DataTable rowKey={([m]) => m} rows={both} initialSort="dperf" columns={[
            { key: 'm', label: 'Member', value: ([m]) => m, render: ([m, l]) => <Who member={m} cls={l[0].cls} spec={l[0].spec} sub={l.map(x => `${x.team}: ${x.player}`).join(' · ')} /> },
            { key: 'p0', label: `vs avg ${groups[0]?.team}`, num: true, value: ([, l]) => l[0].perf, render: ([, l]) => fmtPct(l[0].perf) },
            { key: 'p1', label: `vs avg ${groups[1]?.team}`, num: true, value: ([, l]) => l[1].perf, render: ([, l]) => fmtPct(l[1].perf) },
            { key: 'dperf', label: 'Change', num: true, value: ([, l]) => (l[0].perf !== null && l[1].perf !== null ? l[1].perf - l[0].perf : null), render: ([, l]) => <Delta v={l[0].perf !== null && l[1].perf !== null ? l[1].perf - l[0].perf : null} /> },
            { key: 'pc', label: 'WCL', num: true, value: ([, l]) => l[1].pct, render: ([, l]) => <><PctText p={l[0].pct} /> → <PctText p={l[1].pct} /></> },
            { key: 'cons', label: 'Consumables', num: true, value: ([, l]) => l[1].consScore - l[0].consScore, render: ([, l]) => <>{fmtPct(l[0].consScore)} → {fmtPct(l[1].consScore)}</> },
            { key: 'kd', label: 'Deaths on kills', num: true, value: ([, l]) => l[1].killDeaths - l[0].killDeaths, render: ([, l]) => `${l[0].killDeaths} → ${l[1].killDeaths}` },
          ]} />
        </Card>
      )}
      <Card className="flush" title="Against their last night" fold="compare:against their last night" sub={prevRows.length ? 'Each member against the last night analysed on this computer before this one, whichever team they were in. vs average is relative to that night\'s raid; the WCL percentile is against every guild, so both together show whether a change was personal or raid-wide.' : 'No earlier nights saved on this computer yet. Analyse earlier logs (or import history in Settings) to compare members over time.'}>
        {prevRows.length > 0 && (
          <DataTable rowKey={x => x.p.key} rows={prevRows} initialSort="dperf" onRow={x => openPlayer(x.p.key)} columns={[
            { key: 'm', label: 'Member', value: x => x.p.member, render: x => <Who member={x.p.member} player={x.p.player} cls={x.p.cls} spec={x.p.spec} sub={`${x.last!.entry.team} ${x.last!.entry.date} → ${x.p.team}`} /> },
            { key: 'r', label: 'Role', value: x => x.p.role },
            { key: 'perf', label: 'vs avg now', num: true, value: x => x.p.perf, render: x => fmtPct(x.p.perf) },
            { key: 'dperf', label: 'Change', num: true, value: x => (x.p.perf !== null && x.last!.p.perf !== null ? x.p.perf - x.last!.p.perf : null), render: x => <Delta v={x.p.perf !== null && x.last!.p.perf !== null ? x.p.perf - x.last!.p.perf : null} /> },
            { key: 'pct', label: 'WCL now', num: true, value: x => x.p.pct, render: x => <PctText p={x.p.pct} /> },
            { key: 'dpct', label: 'Change', num: true, value: x => (x.p.pct !== null && x.last!.p.pct !== null ? x.p.pct - x.last!.p.pct : null), render: x => <Delta v={x.p.pct !== null && x.last!.p.pct !== null ? x.p.pct - x.last!.p.pct : null} pct={false} /> },
            { key: 'gap', label: 'Avg − percentile', title: 'vs average (as points above or below 100%) minus how far the WCL percentile is from 50. Positive = stronger in the raid than against other guilds.', num: true, value: x => perfPctGap(x.p.perf, x.p.pct), render: x => perfPctGap(x.p.perf, x.p.pct) ?? '–' },
            { key: 'cons', label: 'Consumables', num: true, value: x => x.p.consScore - x.last!.p.consScore, render: x => <Delta v={x.p.consScore - x.last!.p.consScore} /> },
            { key: 'kd', label: 'Deaths on kills', num: true, value: x => x.p.killDeaths - x.last!.p.killDeaths, render: x => <Delta v={x.p.killDeaths - x.last!.p.killDeaths} pct={false} invert /> },
            { key: 'av', label: 'Avoidable /pull', num: true, value: x => (d.avoid.perPull[x.p.key] || 0) - x.last!.p.avoidPerPull, render: x => <Delta v={((d.avoid.perPull[x.p.key] || 0) - x.last!.p.avoidPerPull) / 1000} pct={false} invert d={1} /> },
          ]} />
        )}
      </Card>
      {a.mode === 'teams' && groups.length >= 2 && (
        <Card className="flush" title="Same spec, each team" fold="compare:same spec, both teams" sub="Every spec that more than one team brought, side by side.">
          <DataTable rowKey={x => x.spec} rows={[...new Set(a.players.filter(p => p.role !== 'Tank' && p.perf !== null).map(p => p.spec))].map(spec => ({ spec, l: a.players.filter(p => p.spec === spec && p.perf !== null && p.team !== '40-man only') })).filter(x => new Set(x.l.map(p => p.team)).size >= 2)} columns={[
            { key: 's', label: 'Spec', value: x => x.spec },
            ...groups.map(g => ({ key: g.team, label: g.team, render: (x: { spec: string; l: PlayerSummary[] }) => <span className="small">{x.l.filter(p => p.team === g.team).sort((p, q) => q.perf! - p.perf!).map(p => `${p.member} ${fmtPct(p.perf)}${p.pct !== null ? ` (${Math.round(p.pct)})` : ''}`).join(' · ')}</span> })),
          ]} />
        </Card>
      )}
      {groups.length < 2 && <p className="muted">Analyse two or more logs to compare them side by side.</p>}
    </div>
  );
}
