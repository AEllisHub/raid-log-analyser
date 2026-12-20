/** Mechanic checks on a boss page: each team folds open to its mechanics, each mechanic to its pulls. */
import { useMemo, useState } from 'react';
import { mechanicsFor, type MechTeam, type Mechanic, type Verdict } from '../../../analysis/mechanics';
import type { Analysis, BossKnowledge } from '../../../analysis/types';
import { CLASS_COLOUR } from '../../../config/game';
import { Card, Icon, TeamTag, fmtK, fmtTime } from '../../components/ui';
import { teamIndex } from '../../derive';
import { useApp } from '../../state';

const V: Record<Verdict, { label: string; colour: string; cls: string }> = {
  perfect: { label: 'Perfect', colour: 'var(--good)', cls: 'good' },
  clean: { label: 'Clean', colour: '#8fd6b3', cls: 'good' },
  slipped: { label: 'Slipped', colour: 'var(--warn)', cls: 'watch' },
  failed: { label: 'Failed', colour: 'var(--bad)', cls: 'improve' },
  unseen: { label: 'Not reached', colour: 'var(--panel3)', cls: 'neutral' },
};
const worst = (vs: Verdict[]): Verdict => (['failed', 'slipped', 'clean', 'perfect'] as Verdict[]).find(v => vs.includes(v)) || 'unseen';

function summary(m: Mechanic, t: MechTeam) {
  if (!t.seen) return 'not reached';
  const bits = [`${V.perfect.label.toLowerCase()} on ${t.perfect} of ${t.seen} pull${t.seen === 1 ? '' : 's'}`];
  if (m.kind === 'dodge' && t.hitPerPull > 0) bits.push(`${t.hitPerPull.toFixed(1)} hit a pull`);
  if (t.deaths) bits.push(`${t.deaths} death${t.deaths === 1 ? '' : 's'}`);
  return bits.join(' · ');
}

export function MechanicsCard({ a, b, avoid, openPlayer }: { a: Analysis; b: BossKnowledge; avoid: Set<string>; openPlayer: (k: string) => void }) {
  const { officer } = useApp();
  const mechs = useMemo(() => mechanicsFor(a, b, avoid), [a, b, avoid]);
  const teams = mechs[0]?.teams.map(t => t.team) || [];
  const [openT, setOpenT] = useState<Record<string, boolean>>({});
  const [openM, setOpenM] = useState<Record<string, boolean>>({});
  if (!mechs.length) return (
    <Card title="Mechanics check"><p className="muted" style={{ margin: 0 }}>No dodgeable abilities are counted on this boss yet, and nothing killed two or more people. Tick abilities as avoidable under "What hurts" below to track them here.</p></Card>
  );
  const all = (open: boolean) => { setOpenT(Object.fromEntries(teams.map(t => [t, open]))); setOpenM(open ? Object.fromEntries(teams.flatMap(t => mechs.map(m => [`${t}|${m.name}`, true]))) : {}); };
  return (
    <Card title="Mechanics check" sub="How each team handled each mechanic, pull by pull. Dodge: abilities counted as avoidable (see What hurts below). Survive: abilities that killed two or more people. Perfect means nobody outside the tanks was hit and nobody died to it."
      actions={<span className="row no-print" style={{ gap: 6 }}><button className="btn small" onClick={() => all(true)}>Expand all</button><button className="btn small" onClick={() => all(false)}>Collapse all</button></span>}>
      <div className="stack" style={{ gap: 8 }}>
        {teams.map(team => {
          const mine = mechs.map(m => ({ m, t: m.teams.find(x => x.team === team)! })).filter(x => x.t.seen > 0);
          const isOpen = openT[team] ?? true;
          const perfect = mine.filter(x => x.t.perfect === x.t.seen), failed = mine.filter(x => x.t.failed > 0);
          const kill = mine.some(x => x.t.onKill !== null);
          const onKill = mine.filter(x => x.t.onKill === 'perfect' || x.t.onKill === 'clean').length, killSeen = mine.filter(x => x.t.onKill && x.t.onKill !== 'unseen').length;
          return (
            <div key={team} className={`fold ${isOpen ? 'open' : ''}`}>
              <button className="fold-head" aria-expanded={isOpen} onClick={() => setOpenT(o => ({ ...o, [team]: !isOpen }))}>
                <span className="chev" aria-hidden="true">{isOpen ? '▾' : '▸'}</span>
                <TeamTag team={team} index={teamIndex(a, team)} />
                <span className="muted small">{mine.length} mechanic{mine.length === 1 ? '' : 's'} seen</span>
                <span style={{ flex: 1 }} />
                {perfect.length > 0 && <span className="tone good">{perfect.length} executed perfectly</span>}
                {failed.length > 0 && <span className="tone improve">{failed.length} failed at least once</span>}
                {kill && killSeen > 0 && <span className="tone neutral">{onKill} of {killSeen} clean on the kill</span>}
              </button>
              {isOpen && (
                <div className="fold-body">
                  {!mine.length && <p className="muted small" style={{ margin: '6px 0' }}>No tracked mechanic was reached.</p>}
                  {mine.map(({ m, t }) => {
                    const k = `${team}|${m.name}`, o = !!openM[k];
                    const seen = t.pulls.filter(p => p.verdict !== 'unseen');
                    const w = worst(seen.map(p => p.verdict)), allPerfect = t.perfect === t.seen;
                    return (
                      <div key={k} className={`fold inner ${o ? 'open' : ''}`}>
                        <button className="fold-head" aria-expanded={o} onClick={() => setOpenM(s => ({ ...s, [k]: !o }))}>
                          <span className="chev" aria-hidden="true">{o ? '▾' : '▸'}</span>
                          <Icon file={a.icons[m.name]} size={22} />
                          <span className="fold-title">{m.name}</span>
                          <span className="tag">{m.kind === 'dodge' ? 'Dodge' : 'Survive'}</span>
                          <span className="muted small">{summary(m, t)}{m.floor ? ` · ${m.floor} targeted every pull (not counted)` : ''}</span>
                          <span style={{ flex: 1 }} />
                          <span className="row" style={{ gap: 4, flexWrap: 'nowrap' }}>{t.pulls.map(p => <span key={p.pullKey} className="pip" style={{ background: V[p.verdict].colour, outline: p.kill ? '2px solid var(--text)' : undefined, outlineOffset: 1 }} title={`Pull ${p.pull}${p.kill ? ' (kill)' : ''}: ${V[p.verdict].label}`} />)}</span>
                          <span className={`tone ${allPerfect ? 'good' : V[w].cls}`}>{allPerfect ? 'Executed perfectly' : w === 'clean' ? 'Clean' : w === 'slipped' ? 'Slipped' : 'Failed'}</span>
                        </button>
                        {o && (
                          <div className="fold-body">
                            <div className="table-wrap"><table className="data"><thead><tr><th>Pull</th><th>Result</th><th>Mechanic</th><th className="num">Hit</th><th className="num">Damage</th><th>Deaths to it</th><th>{officer ? 'Who was hit' : ''}</th></tr></thead>
                              <tbody>{t.pulls.map(p => (
                                <tr key={p.pullKey}>
                                  <td>#{p.pull}</td>
                                  <td>{p.kill ? <span className="cell-yes">Kill</span> : <span className="muted">Wipe</span>} <span className="faint">{fmtTime(p.dur)}</span></td>
                                  <td><span className={`tone ${V[p.verdict].cls}`} style={p.verdict === 'clean' ? { color: V.clean.colour } : undefined}>{V[p.verdict].label}</span></td>
                                  <td className="num">{p.verdict === 'unseen' ? '–' : m.kind === 'dodge' ? `${p.hit.length} of ${p.present}` : '–'}</td>
                                  <td className="num">{p.damage ? fmtK(p.damage) : '–'}</td>
                                  <td>{p.deaths.length ? (officer ? p.deaths.join(', ') : `${p.deaths.length}`) : '–'}</td>
                                  <td style={{ whiteSpace: 'normal' }}>{officer && p.hit.slice(0, 12).map((h, i) => <span key={h.key}>{i ? ', ' : ''}<button className="linklike" style={{ color: CLASS_COLOUR[h.cls], fontWeight: 600 }} onClick={() => openPlayer(h.key)}>{h.member}</button> <span className="faint">{fmtK(h.dmg)}</span></span>)}{officer && p.hit.length > 12 ? ` +${p.hit.length - 12} more` : ''}</td>
                                </tr>
                              ))}</tbody></table></div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </Card>
  );
}
