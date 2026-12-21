import type { Analysis } from '../../../analysis/types';
import { sum } from '../../../analysis/util';
import { Card, DataTable, TeamTag, Tone, Who, fmtNum, fmtPct, fmtTime } from '../../components/ui';
import { teamIndex } from '../../derive';

export function HealersTab({ a, openPlayer }: { a: Analysis; openPlayer: (k: string) => void }) {
  const ps = a.players.filter(p => p.role === 'Healer');
  const timingTone = (t: string) => (t.startsWith('Well') ? 'good' : t.startsWith('Out') || t.startsWith('Died') ? 'improve' : t.includes('unused') ? 'watch' : 'neutral');
  return (
    <div className="stack">
      <Card className="flush" title="Healers" fold="healers:healers" sub="Kills only. vs average is against the median healer of the same team. Healing per mana = effective healing ÷ mana spent. MT healers and druids naturally differ, so compare within class where you can.">
        <DataTable rowKey={p => p.key} rows={ps} onRow={p => openPlayer(p.key)} initialSort="perf" columns={[
          { key: 'w', label: 'Healer', value: p => p.member, render: p => <Who member={p.member} player={p.player} cls={p.cls} spec={p.spec} sub={p.spec} /> },
          { key: 't', label: 'Team', value: p => p.team, render: p => <TeamTag team={p.team} index={teamIndex(a, p.team)} /> },
          { key: 'perf', label: 'vs average', num: true, value: p => p.perf, render: p => fmtPct(p.perf) },
          { key: 'oh', label: 'Overheal', num: true, value: p => p.overheal, render: p => <span style={{ color: (p.overheal || 0) >= 0.4 ? 'var(--bad)' : undefined }}>{fmtPct(p.overheal)}</span> },
          { key: 'hpm', label: 'Heal per mana', num: true, value: p => p.healer?.hpm ?? null, render: p => (p.healer ? p.healer.hpm.toFixed(2) : '–') },
          { key: 'end', label: 'Mana left', num: true, title: 'Average mana left as the boss died', value: p => p.healer?.end ?? null, render: p => fmtPct(p.healer?.end ?? null) },
          { key: 'oom', label: 'OOM kills', num: true, title: 'Kills spent 20s+ out of mana', value: p => p.healer?.oom20 ?? null, render: p => <span style={{ color: (p.healer?.oom20 || 0) >= 2 ? 'var(--bad)' : undefined }}>{p.healer?.oom20 ?? '–'}</span> },
          { key: 'pots', label: 'Pots', num: true, value: p => p.healer?.pots ?? null },
          { key: 'runes', label: 'Runes', num: true, value: p => p.healer?.runes ?? null },
          { key: 'inn', label: 'Innervates', num: true, title: 'Innervates received', value: p => sum(a.healers.filter(h => h.team === p.team && h.player === p.player).map(h => h.innervate)) },
          { key: 'top', label: 'Most overheal from', wrap: true, value: p => p.healer?.top, render: p => <span className="small muted">{p.healer?.top}</span> },
          { key: 'tim', label: 'Mana timing', wrap: true, value: p => p.healer?.timing, render: p => <span className="small">{p.healer?.timing}</span> },
        ]} />
      </Card>
      <Card className="flush" title="Every kill" fold="healers:every kill" sub="Ideal: 0–15% mana as the boss dies without having run dry. Died = shown with the mana left at death.">
        <DataTable rowKey={h => h.pullKey + h.player} rows={a.healers} columns={[
          { key: 'b', label: 'Kill', value: h => h.boss },
          { key: 'w', label: 'Healer', value: h => h.member, render: h => <Who member={h.member} cls={h.cls} sub={h.team} /> },
          { key: 'hps', label: 'HPS', num: true, value: h => h.hps, render: h => fmtNum(h.hps) },
          { key: 'cpm', label: 'Casts/min', num: true, value: h => h.cpm, render: h => h.cpm.toFixed(1) },
          { key: 'oh', label: 'Overheal', num: true, value: h => h.overheal, render: h => fmtPct(h.overheal) },
          { key: 'spent', label: 'Mana spent', num: true, value: h => h.spent, render: h => fmtNum(h.spent) },
          { key: 'hpm', label: 'HPM', num: true, value: h => h.hpm, render: h => (h.hpm ? h.hpm.toFixed(2) : '–') },
          { key: 'end', label: 'Mana left', num: true, value: h => h.end, render: h => fmtPct(h.end) },
          { key: 'oom', label: 'OOM', num: true, value: h => h.oom, render: h => (h.oom ? `${h.oom}s` : '–') },
          { key: 'items', label: 'Pots / runes / innervate / tide', value: h => h.pots + h.runes + h.innervate + h.tide, render: h => `${h.pots} / ${h.runes} / ${h.innervate} / ${h.tide}` },
          { key: 'died', label: 'Died', num: true, value: h => h.died, render: h => fmtTime(h.died) },
          { key: 't', label: 'Timing', value: h => h.timing, render: h => <Tone tone={timingTone(h.timing)}>{h.timing}</Tone> },
        ]} />
      </Card>
    </div>
  );
}
