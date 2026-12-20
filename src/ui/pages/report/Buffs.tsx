import { useState } from 'react';
import type { Analysis } from '../../../analysis/types';
import { mean } from '../../../analysis/util';
import { BOSS_DEBUFFS } from '../../../config/game';
import { Card, DataTable, Icon, TeamTag, Who, fmtPct } from '../../components/ui';
import { teamIndex } from '../../derive';

const upColour = (u: number) => (u >= 0.85 ? 'var(--good)' : u >= 0.6 ? 'var(--warn)' : u > 0 ? 'var(--bad)' : 'var(--faint)');

export function BuffsTab({ a, openPlayer }: { a: Analysis; openPlayer: (k: string) => void }) {
  const teams = [...new Set(a.debuffs.map(d => d.team))];
  const [team, setTeam] = useState(a.players[0]?.team || '');
  const used = BOSS_DEBUFFS.filter(db => a.debuffs.some(d => (d.uptime[db.name] || 0) > 0) || ['Sunder Armor', 'Faerie Fire', 'Curse of Recklessness', 'Curse of the Elements', 'Shadow Weaving'].includes(db.name));
  const ps = a.players.filter(p => p.team === team);
  return (
    <div className="stack">
      {teams.map(t => {
        const ks = a.debuffs.filter(d => d.team === t);
        return (
          <Card key={t} className="flush" title={<span className="row" style={{ gap: 10 }}>Debuffs on the boss <TeamTag team={t} index={teamIndex(a, t)} /></span>} sub="Uptime over each kill. Green 85%+, yellow 60–85%, red below. Shadow Weaving needs a Shadow Priest.">
            <div className="table-wrap">
              <table className="data">
                <thead><tr><th>Debuff</th><th className="num">Average</th>{ks.map(k => <th key={k.pullKey} className="num small" title={k.boss}>{k.boss.split(/[ ,]/)[0]}</th>)}</tr></thead>
                <tbody>
                  {used.map(db => {
                    const avg = mean(ks.map(k => k.uptime[db.name] || 0)) || 0;
                    return (
                      <tr key={db.name}>
                        <td><span className="who"><Icon file={a.icons[db.name]} /> {db.name} <span className="faint small">{db.group}</span></span></td>
                        <td className="num"><b style={{ color: upColour(avg) }}>{fmtPct(avg)}</b></td>
                        {ks.map(k => <td key={k.pullKey} className="num" style={{ color: upColour(k.uptime[db.name] || 0) }}>{(k.uptime[db.name] || 0) > 0 ? fmtPct(k.uptime[db.name]) : '–'}</td>)}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
        );
      })}
      <div className="row"><span className="muted">Buffs for team:</span>{[...new Set(a.players.map(p => p.team))].map(t => <button key={t} className={`btn small ${team === t ? 'primary' : ''}`} onClick={() => setTeam(t)}>{t}</button>)}</div>
      <Card className="flush" title="Class buffs on players" sub={`Uptime over boss pulls for the class buffs Forever logs (${a.buffsSeen.join(', ') || 'none found'}). Fortitude, Kings and Mark of the Wild often don't appear in Forever logs, so a missing column isn't a missing buff. Windfury is estimated from procs (see Help). Low uptime is usually group placement.`}>
        <DataTable rowKey={p => p.key} rows={ps} onRow={p => openPlayer(p.key)} columns={[
          { key: 'w', label: 'Player', value: p => p.member, render: p => <Who member={p.member} cls={p.cls} spec={p.spec} sub={p.role} /> },
          ...a.buffsSeen.map(b => ({ key: b, label: b, num: true, value: (p: typeof ps[0]) => p.buffs[b] ?? null, render: (p: typeof ps[0]) => (p.buffs[b] === undefined ? <span className="faint">n/a</span> : <span style={{ color: upColour(p.buffs[b]) }}>{fmtPct(p.buffs[b])}</span>) })),
        ]} />
      </Card>
    </div>
  );
}
