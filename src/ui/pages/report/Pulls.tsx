import { useState } from 'react';
import { hm } from '../../../analysis/util';
import type { Analysis } from '../../../analysis/types';
import { NightTimeline } from '../../components/charts';
import { Card, DataTable, TeamTag, Tone, fmtNum, fmtPct, fmtTime, teamColourOf } from '../../components/ui';
import { teamIndex } from '../../derive';

export function PullsTab({ a, openBoss, openReplay }: { a: Analysis; openBoss: (b: string) => void; openReplay: (pullKey: string) => void }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <div className="stack">
      {a.sections.map(s => (
        <Card key={`${s.report}-${s.section}`} title={<span className="row" style={{ gap: 10 }}><TeamTag team={s.team} index={teamIndex(a, s.team)} />{s.section}</span>}
          sub={`From the first pull to the last: ${hm(s.spanMin)}. Bosses ${Math.round(s.bossMin)} min, trash ${Math.round(s.trashMin)} min, between pulls ${Math.round(s.idleMin)} min (${fmtPct(s.downtimePct)}).`}>
          <NightTimeline items={a.timeline.filter(t => t.report === s.report)} pulls={a.pulls.filter(p => p.report === s.report)} section={s} colour={teamColourOf(s.team, teamIndex(a, s.team))} />
        </Card>
      ))}
      <Card className="flush" title="Every pull" fold="pulls:every pull" sub="Click a row for the deaths in that pull, or Replay to see it from above. Gap before = minutes since the previous fight (trash or boss) ended.">
        <DataTable rowKey={p => p.key} rows={a.pulls} onRow={p => setOpen(open === p.key ? null : p.key)} columns={[
          { key: 'team', label: 'Team', value: p => p.team, render: p => <TeamTag team={p.team} index={teamIndex(a, p.team)} /> },
          { key: 'boss', label: 'Boss', value: p => p.boss, render: p => <button className="btn small" onClick={e => { e.stopPropagation(); openBoss(p.boss); }}>{p.boss}</button> },
          { key: 'pull', label: 'Pull', num: true, value: p => p.pull },
          { key: 'rep', label: 'Replay', title: 'See this pull from above: where everyone stood, health, deaths and boss casts', render: p => <button className="btn small" onClick={e => { e.stopPropagation(); openReplay(p.key); }}>▶ Replay</button> },
          { key: 'res', label: 'Result', value: p => (p.kill ? 1 : 0), render: p => (p.kill ? <Tone tone="good">Kill</Tone> : <Tone tone="improve">Wipe{p.hpLeft !== null ? ` ${fmtPct(p.hpLeft)}` : ''}</Tone>) },
          { key: 'dur', label: 'Length', num: true, value: p => p.dur, render: p => fmtTime(p.dur) },
          { key: 'gap', label: 'Gap before', num: true, value: p => p.gapBefore, render: p => (p.gapBefore === null ? '–' : <span style={{ color: p.gapBefore >= 8 ? 'var(--warn)' : undefined }}>{p.gapBefore} min</span>) },
          { key: 'dps', label: 'Raid DPS', num: true, value: p => p.raidDps, render: p => fmtNum(p.raidDps) },
          { key: 'hps', label: 'Raid HPS', num: true, value: p => p.raidHps, render: p => fmtNum(p.raidHps) },
          { key: 'd', label: 'Deaths', title: 'Counted deaths (deaths once a wipe was under way are left out)', num: true, value: p => p.deaths.length, render: p => <>{p.deaths.length}{p.wipeDeaths?.length ? <span className="faint"> +{p.wipeDeaths.length}</span> : null}</> },
          { key: 'list', label: 'Deaths (who, when, what)', wrap: true, render: p => (open === p.key ? <span className="small">{[...p.deaths].sort((x, y) => x.t - y.t).map(d => `${d.member} ${fmtTime(d.t)} (${d.cause})`).join('; ') || 'None'}</span> : <span className="small muted">{p.deaths.length ? [...p.deaths].sort((x, y) => x.t - y.t).slice(0, 2).map(d => `${d.member} ${fmtTime(d.t)}`).join(', ') + (p.deaths.length > 2 ? ' …' : '') : 'None'}</span>) },
        ]} />
      </Card>
    </div>
  );
}
