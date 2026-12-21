/** DoT uptime, cooldown use and rotation notes: a tab for the raid, and a card for one player. */
import { CLEAVE_ONLY } from '../../../config/game';
import { useState } from 'react';
import type { Analysis, PlayerSummary } from '../../../analysis/types';
import type { RotationNote } from '../../../analysis/rotation';
import { Card, DataTable, Icon, Meter, TeamTag, Who, fmtPct, scoreColour } from '../../components/ui';
import { teamIndex } from '../../derive';
import { useApp } from '../../state';

const RERUN = 'This night was analysed before DoT uptime existed. Paste the same links on Analyse and run it again to fill this in.';
const upColour = (u: number, officer: boolean) => (officer ? scoreColour(u, 0.85, 0.6) : 'var(--accent)');

function Notes({ notes, officer }: { notes: RotationNote[]; officer: boolean }) {
  if (!notes.length) return null;
  return (
    <div className="stack" style={{ gap: 4 }}>
      {notes.map((n, i) => (
        <div key={i}>
          {n.tone === 'good' ? <span className="tone good"><span aria-hidden="true">✓</span></span> : officer ? <span className={`tone ${n.tone}`}><span aria-hidden="true">{n.tone === 'improve' ? '!' : '•'}</span></span> : <span className="muted" aria-hidden="true">→</span>}
          {' '}{n.fact}{n.next && <div className="next">{n.next}</div>}
        </div>
      ))}
    </div>
  );
}

/** The player card's rotation section. */
export function RotationCard({ a, p }: { a: Analysis; p: PlayerSummary }) {
  const { officer } = useApp();
  const r = p.rotation;
  if (!a.hasRotation) return p.role === 'Melee' || p.role === 'Ranged' ? <Card title="Rotation"><p className="muted" style={{ margin: 0 }}>{RERUN}</p></Card> : null;
  if (!r) return null;
  return (
    <Card title="Rotation" sub="From the logs on boss kills. Uptime is the share of the fight (while alive) that the effect was ticking on an enemy.">
      <div className="stack" style={{ gap: 14 }}>
        {r.dots.length > 0 && (
          <div>
            <div className="area" style={{ marginBottom: 6 }}>DoTs and effects kept up</div>
            {r.dots.map(d => (
              <div key={d.ability} className="row rot-row" style={{ gap: 10, padding: '3px 0', flexWrap: 'nowrap' }}>
                <span className="row rot-name" style={{ gap: 6, width: 190, flex: 'none', flexWrap: 'nowrap' }}><Icon file={d.icon} size={18} /><span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{d.ability}</span></span>
                <span style={{ flex: 1, minWidth: 80 }}><Meter value={d.uptime} colour={upColour(d.uptime, officer)} mark={d.peer?.uptime} label={d.peer ? `${d.peer.member} (same spec): ${fmtPct(d.peer.uptime)}` : undefined} /></span>
                <b className="num" style={{ width: 44, textAlign: 'right' }}>{fmtPct(d.uptime)}</b>
                <span className="muted small rot-peer" style={{ width: 150, flex: 'none' }}>{d.kills < d.ofKills ? `on ${d.kills} of ${d.ofKills} kills` : ''}{d.peer ? `${d.kills < d.ofKills ? ' · ' : ''}${d.peer.member} ${fmtPct(d.peer.uptime)}` : ''}</span>
              </div>
            ))}
          </div>
        )}
        {r.cds.length > 0 && (
          <div>
            <div className="area" style={{ marginBottom: 6 }}>Cooldowns used</div>
            <div className="row" style={{ gap: 8 }}>
              {r.cds.map(c => <span key={c.ability} className="tag" title={`${c.uses} uses in total${c.peer ? `. ${c.peer.member} (same spec): ${c.peer.kills} of ${c.peer.ofKills} kills` : ''}`}>{c.ability} · {CLEAVE_ONLY.has(c.ability) ? `${c.kills} kill${c.kills === 1 ? '' : 's'} with adds` : `${c.kills} of ${c.ofKills} kills`}</span>)}
            </div>
          </div>
        )}
        <Notes notes={r.notes} officer={officer} />
      </div>
    </Card>
  );
}

/** The Rotation tab: every damage dealer's DoT uptime and cooldown use side by side. */
export function RotationTab({ a, openPlayer }: { a: Analysis; openPlayer: (k: string) => void }) {
  const { officer } = useApp();
  const teams = ['All', ...new Set(a.players.map(p => p.team))];
  const [team, setTeam] = useState('All');
  if (!a.hasRotation) return <p className="notice" role="status">{RERUN}</p>;
  const ps = a.players.filter(p => p.rotation && (team === 'All' || p.team === team));
  const dotters = ps.filter(p => p.rotation!.dots.length);
  const avg = (p: PlayerSummary) => { const d = p.rotation!.dots; return d.length ? d.reduce((t, x) => t + x.uptime, 0) / d.length : null; };
  return (
    <div className="stack">
      <div className="row"><span className="muted">Team:</span>{teams.map(t => <button key={t} className={`btn small ${team === t ? 'primary' : ''}`} aria-pressed={team === t} onClick={() => setTeam(t)}>{t}</button>)}</div>
      <Card className="flush" title="DoT uptime" fold="rotation:dot uptime" sub="How much of each boss kill (while alive) a player's damage-over-time effects were ticking on an enemy. Which effects count is learnt from the logs: they deal damage, are applied by a cast, and one cast lasts 8 seconds or more. Fights with target swaps lower everyone's number, so compare players of the same spec.">
        <DataTable rowKey={p => p.key} rows={dotters} initialSort="spec" initialDir="asc" onRow={p => openPlayer(p.key)} columns={[
          { key: 'p', label: 'Player', value: p => p.member, render: p => <Who member={p.member} player={p.player} cls={p.cls} spec={p.spec} sub={p.spec} /> },
          { key: 'spec', label: 'Team', value: p => p.spec + p.member, render: p => <TeamTag team={p.team} index={teamIndex(a, p.team)} /> },
          { key: 'avg', label: 'Average', num: true, value: p => avg(p), render: p => fmtPct(avg(p)) },
          { key: 'dots', label: 'Each effect', wrap: true, render: p => (
            <span className="row" style={{ gap: 6 }}>
              {p.rotation!.dots.map(d => <span key={d.ability} className="tag" style={{ borderColor: 'var(--border)' }} title={`${d.ability}: up ${fmtPct(d.uptime)} on ${d.kills} of ${d.ofKills} kills${d.peer ? `. Best of the same spec: ${d.peer.member} ${fmtPct(d.peer.uptime)}` : ''}`}><Icon file={d.icon} size={14} /> {d.ability} <b style={{ color: upColour(d.uptime, officer) }}>{fmtPct(d.uptime)}</b></span>)}
            </span>) },
        ]} />
        {!dotters.length && <p className="muted" style={{ padding: '0 18px 14px' }}>Nobody here kept a damage-over-time effect up on kills.</p>}
      </Card>
      <Card className="flush" title="Cooldowns" fold="rotation:cooldowns" sub="Damage cooldowns and how many boss kills each was used on. A player is only compared with someone of the same spec who managed it on most kills, so long cooldowns that nobody can use every fight aren't held against anyone.">
        <DataTable rowKey={p => p.key} rows={ps.filter(p => p.rotation!.cds.length)} initialSort="spec" initialDir="asc" onRow={p => openPlayer(p.key)} columns={[
          { key: 'p', label: 'Player', value: p => p.member, render: p => <Who member={p.member} player={p.player} cls={p.cls} spec={p.spec} sub={p.spec} /> },
          { key: 'spec', label: 'Team', value: p => p.spec + p.member, render: p => <TeamTag team={p.team} index={teamIndex(a, p.team)} /> },
          { key: 'cds', label: 'Used on', wrap: true, render: p => <span className="row" style={{ gap: 6 }}>{p.rotation!.cds.map(c => <span key={c.ability} className="tag" title={`${c.uses} uses in total`}>{c.ability} <b>{CLEAVE_ONLY.has(c.ability) ? `${c.kills} with adds` : `${c.kills}/${c.ofKills}`}</b></span>)}</span> },
        ]} />
      </Card>
      {officer && (
      <Card title="Things to try" fold="rotation:things to try" sub="Only where the logs show a clear gap against someone of the same spec, or a DoT that was up well under the whole fight.">
        {ps.filter(p => p.rotation!.notes.some(n => n.tone !== 'good')).map(p => (
          <div key={p.key} className="insight">
            <div className="area"><button className="linklike" onClick={() => openPlayer(p.key)}>{p.member}</button></div>
            <Notes notes={p.rotation!.notes.filter(n => n.tone !== 'good')} officer={officer} />
          </div>
        ))}
        {!ps.some(p => p.rotation!.notes.some(n => n.tone !== 'good')) && <p className="muted" style={{ margin: 0 }}>Nothing stands out.</p>}
      </Card>
      )}
    </div>
  );
}
