import { useState } from 'react';
import type { Analysis, Row } from '../../../analysis/types';
import { countBy, topKey } from '../../../analysis/util';
import { Card, DataTable, Meter, TeamTag, Who, fmtPct, scoreColour } from '../../components/ui';
import { teamIndex } from '../../derive';

const most = (rows: Row[], f: (r: Row) => string) => topKey(countBy(rows.flatMap(r => f(r).split(', ')), x => x || null)) || '';

export function ConsumablesTab({ a, openPlayer }: { a: Analysis; openPlayer: (k: string) => void }) {
  const [team, setTeam] = useState(a.players[0]?.team || '');
  const teams = [...new Set(a.players.map(p => p.team))];
  const ps = a.players.filter(p => p.team === team);
  const pulls = a.pulls.filter(p => a.rows.some(r => r.pullKey === p.key && r.team === team));
  const blind = a.reports.filter(r => r.flaskBlind);
  const cell = (r: Row | undefined, cls: string, noFlask = false) => {
    if (!r) return <span className="cell-na">·</span>;
    const bits: [string, boolean | null][] = [['F', cls === 'Hunter' || noFlask ? null : !!r.flask], ['E', !!(r.battle || r.guardian)], ['Fo', !!r.food], ['W', cls === 'Hunter' ? null : !!r.weapon]];
    return <span className="small" title={`Flask: ${r.flask || '–'}\nElixir: ${[r.battle, r.guardian].filter(Boolean).join(', ') || '–'}\nFood: ${r.food || '–'}\nWeapon: ${r.weapon || '–'}${r.potions ? `\nPotions: ${r.potions}` : ''}`}>
      {bits.map(([k, v]) => <span key={k} className={v === null ? 'cell-na' : v ? 'cell-yes' : 'cell-no'} style={{ marginRight: 2 }}>{v === null ? '·' : v ? '●' : '○'}</span>)}
    </span>;
  };
  return (
    <div className="stack">
      <div className="row"><span className="muted">Team:</span>{teams.map(t => <button key={t} className={`btn small ${team === t ? 'primary' : ''}`} onClick={() => setTeam(t)}>{t}</button>)}</div>
      {blind.length > 0 && (
        <p className="notice" role="status">
          <b>Flasks can't be fully checked on {blind.length === a.reports.length ? 'this night' : `${blind.map(r => r.label).join(' and ')}'s log`}.</b> Warcraft Logs' start-of-pull snapshot for {blind.length === 1 ? 'this log' : 'these logs'} leaves out the new Natural flasks (logs before about 18 Dec did), so one drunk before the raid and never lost doesn't show at all. Where no flask shows for a player it reads "can't tell" and isn't counted against them. The older flasks (Titans, Supreme Power, Distilled Wisdom) are seen as normal.
        </p>
      )}
      <Card className="flush" title="Consumables by player" sub="A consumable counts on a pull if it was up in the first 20 seconds. Forever misses many 'drank it' events, so each one is rebuilt from the whole night: a buff that drops (for example on death) proves it was up before. Hunters aren't expected to flask; healers' elixirs are optional; hunters' and feral druids' weapons aren't counted.">
        <DataTable rowKey={p => p.key} rows={ps} onRow={p => openPlayer(p.key)} initialSort="score" initialDir="asc" columns={[
          { key: 'w', label: 'Player', value: p => p.member, render: p => <Who member={p.member} player={p.player} cls={p.cls} spec={p.spec} sub={p.role} /> },
          { key: 'score', label: 'Score', num: true, value: p => p.consScore, render: p => <Meter value={p.consScore} colour={scoreColour(p.consScore, 0.99, 0.9)} /> },
          { key: 'f', label: 'Flask', num: true, value: p => p.flaskPct, render: p => (p.flaskUnknown ? <span className="cell-na" title="No flask shows for this player, but this log can't see the new Natural flasks unless one is drunk or lost during the raid. Not counted in the score.">can't tell</span> : p.flaskPct === null ? <span className="cell-na">n/a</span> : fmtPct(p.flaskPct)) },
          { key: 'e', label: 'Elixir', num: true, value: p => p.elixirPct, render: p => fmtPct(p.elixirPct) },
          { key: 'fo', label: 'Food', num: true, value: p => p.foodPct, render: p => fmtPct(p.foodPct) },
          { key: 'wp', label: 'Weapon', num: true, value: p => p.weaponPct, render: p => (p.weaponPct === null ? <span className="cell-na">n/a</span> : fmtPct(p.weaponPct)) },
          { key: 'used', label: 'Usually used', wrap: true, render: p => { const rs = a.rows.filter(r => r.team === p.team && r.player === p.player); return <span className="small muted">{[most(rs, r => r.flask), most(rs, r => r.battle), most(rs, r => r.guardian), most(rs, r => r.food), most(rs, r => r.weapon)].filter(Boolean).join(' · ')}</span>; } },
          { key: 'pot', label: 'Potions', num: true, title: 'Combat potions drunk on boss pulls', value: p => a.rows.filter(r => r.team === p.team && r.player === p.player).reduce((x, r) => x + r.potions, 0) },
          { key: 'miss', label: 'Missing', wrap: true, value: p => p.consMissing, render: p => <span className={p.consMissing === 'All covered' ? 'cell-yes small' : 'small'}>{p.consMissing}</span> },
          { key: 'up', label: 'Upgrade', wrap: true, value: p => p.consUpgrade, render: p => <span className="small muted">{p.consUpgrade}</span> },
        ]} />
      </Card>
      <Card className="flush" title="Pull by pull" sub="● had it · ○ missing · in the order Flask, Elixir, Food, Weapon. Hover a cell for the names.">
        <div className="table-wrap">
          <table className="data cgrid">
            <thead><tr><th>Player</th>{pulls.map(p => <th key={p.key} className="small" title={`${p.boss} pull ${p.pull}`} style={{ textAlign: 'center' }}>{p.boss.split(/[ ,]/)[0]}<br /><span className={p.kill ? 'cell-yes' : 'cell-no'}>{p.kill ? 'kill' : `w${p.pull}`}</span></th>)}</tr></thead>
            <tbody>
              {ps.map(p => (
                <tr key={p.key}>
                  <td><Who member={p.member} cls={p.cls} spec={p.spec} /></td>
                  {pulls.map(pl => <td key={pl.key} className="c">{cell(a.rows.find(r => r.pullKey === pl.key && r.player === p.player), p.cls, !!p.flaskUnknown)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      <p className="muted small">Team: <TeamTag team={team} index={teamIndex(a, team)} /> · Mana and healing potions aren't logged as buffs on Forever, so they're counted on the Healers tab from casts instead.</p>
    </div>
  );
}
