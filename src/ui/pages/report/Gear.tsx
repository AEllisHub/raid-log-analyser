import { useState } from 'react';
import type { Analysis } from '../../../analysis/types';
import { countBy } from '../../../analysis/util';
import { Bars } from '../../components/charts';
import { Card, DataTable, Who, fmtPct, scoreColour } from '../../components/ui';

export function GearTab({ a, openPlayer }: { a: Analysis; openPlayer: (k: string) => void }) {
  const [team, setTeam] = useState('All');
  const teams = ['All', ...new Set(a.players.map(p => p.team))];
  const ps = a.players.filter(p => p.gear && (team === 'All' || p.team === team));
  const slots = countBy(ps.flatMap(p => p.gear!.missing), s => s);
  return (
    <div className="stack">
      <div className="row"><span className="muted">Team:</span>{teams.map(t => <button key={t} className={`btn small ${team === t ? 'primary' : ''}`} onClick={() => setTeam(t)}>{t}</button>)}</div>
      <div className="grid two">
        <Card title="Most often missing" fold="gear:most often missing" sub="Expected slots are learnt from the raid: a slot counts when at least half the raid enchants it (Forever has neck and off-hand enchants). A ranged scope is expected for hunters only.">
          <Bars items={Object.entries(slots).sort((x, y) => y[1] - x[1]).map(([s, n]) => ({ key: s, label: s, value: n, colour: 'var(--bad)' }))} format={v => `${v} player${v === 1 ? '' : 's'}`} />
          {!Object.keys(slots).length && <p className="cell-yes">Everyone has every expected enchant.</p>}
        </Card>
        <Card title="Summary" fold="gear:summary">
          <p style={{ marginTop: 0 }}>{ps.filter(p => !p.gear!.missing.length).length} of {ps.length} fully enchanted · {ps.filter(p => p.gear!.wrong.length).length} with a wrong-stat enchant · {ps.filter(p => p.gear!.upgrades.length).length} with enchant upgrades · {ps.filter(p => p.gear!.weak.length).length} with a weak item.</p>
          <p className="muted small">Wrong-stat = caster stats on Warriors, Rogues, Hunters and Feral Druids, or physical stats on casters and healers. Retribution and Protection Paladins and Enhancement Shamans aren't checked, because they use spell power on Forever. Weak items = green or white below the player's average item level, or anything 12+ below it (trinkets ignored).</p>
        </Card>
      </div>
      <Card className="flush" title="Gear check" fold="gear:gear check">
        <DataTable rowKey={p => p.key} rows={ps} onRow={p => openPlayer(p.key)} initialSort="ench" initialDir="asc" columns={[
          { key: 'w', label: 'Player', value: p => p.member, render: p => <Who member={p.member} player={p.player} cls={p.cls} spec={p.spec} sub={`${p.team} · ${p.spec}`} /> },
          { key: 'ilvl', label: 'ilvl', num: true, value: p => p.ilvl },
          { key: 'ench', label: 'Enchanted', num: true, value: p => p.enchantPct, render: p => <span style={{ color: scoreColour(p.enchantPct, 1, 0.8) }}>{p.gear!.done}/{p.gear!.expected} ({fmtPct(p.enchantPct)})</span> },
          { key: 'miss', label: 'Missing', wrap: true, value: p => p.gear!.missing.join(', '), render: p => <span className="cell-no">{p.gear!.missing.join(', ')}</span> },
          { key: 'wrong', label: 'Wrong stat', wrap: true, value: p => p.gear!.wrong.length, render: p => <span className="small">{p.gear!.wrong.join('; ')}</span> },
          { key: 'up', label: 'Enchant upgrades', wrap: true, value: p => p.gear!.upgrades.length, render: p => <span className="small muted">{p.gear!.upgrades.join('; ')}</span> },
          { key: 'weak', label: 'Weakest items', wrap: true, value: p => p.gear!.weak.length, render: p => <span className="small muted">{p.gear!.weak.join('; ')}</span> },
          { key: 'fix', label: 'Fix', wrap: true, value: p => p.gear!.fix, render: p => <span className="small">{p.gear!.fix}</span> },
        ]} />
      </Card>
    </div>
  );
}
