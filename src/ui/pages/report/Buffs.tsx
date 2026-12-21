import { useState } from 'react';
import type { Analysis } from '../../../analysis/types';
import { mean } from '../../../analysis/util';
import { BOSS_DEBUFFS } from '../../../config/game';
import { Card, DataTable, Icon, TeamTag, Who, fmtPct } from '../../components/ui';
import { teamIndex } from '../../derive';

/** A short column heading for a boss: its first telling word. */
const short = (boss: string) => (boss.replace(/^The /, '').split(/[ ,]/).find(w => w.length > 3 && !/^(the|and|old)$/i.test(w)) || boss).slice(0, 6);
/** A square's colours: a tinted background with readable text, so the number and the colour say the same thing. */
const cell = (u: number): React.CSSProperties => (u >= 0.85 ? { background: 'rgba(76,195,138,.22)', color: '#7fe0b0' } : u >= 0.6 ? { background: 'rgba(245,196,81,.22)', color: '#f5c451' } : u > 0 ? { background: 'rgba(242,85,90,.24)', color: '#ff8f93' } : { background: 'var(--panel2)', color: 'var(--faint)' });
const upColour = (u: number) => (u >= 0.85 ? 'var(--good)' : u >= 0.6 ? 'var(--warn)' : u > 0 ? 'var(--bad)' : 'var(--faint)');

export function BuffsTab({ a, openPlayer }: { a: Analysis; openPlayer: (k: string) => void }) {
  const teams = [...new Set(a.debuffs.map(d => d.team))];
  const [team, setTeam] = useState(a.players[0]?.team || '');
  const used = BOSS_DEBUFFS.filter(db => a.debuffs.some(d => (d.uptime[db.name] || 0) > 0) || ['Sunder Armor', 'Faerie Fire', 'Curse of Recklessness', 'Curse of the Elements', 'Shadow Weaving'].includes(db.name));
  const ps = a.players.filter(p => p.team === team);
  return (
    <div className="stack">
      <div className="grid heat-cards">
        {teams.map(t => {
          const ks = a.debuffs.filter(d => d.team === t);
          return (
            <Card key={t} title={<span className="row" style={{ gap: 10 }}>Debuffs on the boss <TeamTag team={t} index={teamIndex(a, t)} /></span>} sub="Uptime on each kill, in percent. Green 85 or more, yellow 60 to 85, red below, grey not applied. Hover or tap a square for the boss.">
              <div className="table-wrap">
                <div className="heat" role="table" aria-label={`Debuff uptime on each kill for ${t}`} style={{ gridTemplateColumns: `minmax(140px, 210px) repeat(${ks.length + 1}, 40px)` }}>
                  <div className="heat-h" role="columnheader" style={{ textAlign: 'left' }}>Debuff</div>
                  <div className="heat-h" role="columnheader">Avg</div>
                  {ks.map(k => <div key={k.pullKey} className="heat-h" role="columnheader" title={k.boss}>{short(k.boss)}</div>)}
                  {used.map(db => {
                    const avg = mean(ks.map(k => k.uptime[db.name] || 0)) || 0;
                    return (
                      <div key={db.name} role="row" style={{ display: 'contents' }}>
                        <div className="heat-l" role="rowheader" title={`${db.name} (${db.group})`}><Icon file={a.icons[db.name]} size={18} /><span>{db.name}</span></div>
                        <div className="heat-c avg" role="cell" style={cell(avg)} title={`${db.name}: ${fmtPct(avg)} on average`}>{avg > 0 ? Math.round(avg * 100) : '–'}</div>
                        {ks.map(k => { const u = k.uptime[db.name] || 0; return <div key={k.pullKey} className="heat-c" role="cell" tabIndex={0} style={cell(u)} title={`${db.name} on ${k.boss}: ${u > 0 ? fmtPct(u) : 'not applied'}`}>{u > 0 ? Math.round(u * 100) : '–'}</div>; })}
                      </div>
                    );
                  })}
                </div>
              </div>
            </Card>
          );
        })}
      </div>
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
