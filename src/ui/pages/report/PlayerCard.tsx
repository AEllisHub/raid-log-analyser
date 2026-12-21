import { potionsOf } from '../../../analysis/potions';
import type { Insight } from '../../../analysis/talking';
import { useApp } from '../../state';
import { LootWishlist } from './Loot';
import { RotationCard } from './Rotation';
import { FightBreakdown, NextRaid } from './FightReview';
import { KillBars } from '../../components/fightCharts';
import { useRef, useState } from 'react';
import { avoidableOf } from '../../../analysis/avoidable';
import type { Analysis } from '../../../analysis/types';
import { mean } from '../../../analysis/util';
import { Trend } from '../../components/charts';
import { Card, DataTable, Icon, PctText, Stat, TeamTag, Who, fmtK, fmtNum, fmtPct, fmtTime } from '../../components/ui';
import { teamIndex, useDerived } from '../../derive';
import { InsightList, insightText } from './Talking';
import { copyText, downloadBlob, nodeToPng } from '../../image';

const yes = (s: string) => (s ? <span className="cell-yes" title={s}>✓</span> : <span className="cell-no">✗</span>);

/** Raider view: red "improve" colouring becomes neutral, so the card reads as support rather than a telling-off. */
const soft = (officer: boolean, tone: 'good' | 'improve' | 'watch' | undefined) => (officer || tone === 'good' ? tone : undefined);

/** Raider view: the same facts as the officer DPS note, without the verdict in front. */
const gentle = (s: string) => s.replace(/^Below average because: /, 'Where there is DPS to gain: ').replace(/^Around average\. Small gaps: /, 'Close to the class average. Small things to gain: ').replace(/^Around average\.$/, 'Close to the class average.').replace(/^Above average: /, 'Strong night: ').replace(/\. Watch: /, '. Still to gain: ').replace(/^Where there is DPS to gain: (.)/, (_m, c) => 'Where there is DPS to gain: ' + c);

/** Raider view of the night's notes: what went well, then practical things to try, with no ratings attached. */
function Highlights({ items }: { items: Insight[] }) {
  const good = items.filter(i => i.tone === 'good'), tips = items.filter(i => i.tone !== 'good');
  return (
    <div className="stack" style={{ gap: 10 }}>
      {good.length > 0 && <div><div className="area" style={{ marginBottom: 4 }}>Went well</div>{good.map((i, n) => <div key={n} style={{ padding: '3px 0' }}><span className="tone good"><span aria-hidden="true">✓</span></span> {i.fact}</div>)}</div>}
      {tips.length > 0 && <div><div className="area" style={{ marginBottom: 4 }}>Quick wins for next raid</div>{tips.map((i, n) => <div key={n} style={{ padding: '3px 0' }}><span className="muted" aria-hidden="true">→</span> {i.fact}{i.next && <div className="next">{i.next}</div>}</div>)}</div>}
      {!items.length && <p className="muted" style={{ margin: 0 }}>Nothing stands out from this night.</p>}
    </div>
  );
}

export function PlayerCard({ a, playerKey, close, openBoss, openReplay }: { a: Analysis; playerKey: string; close: () => void; openBoss: (b: string) => void; openReplay?: (pullKey: string, follow?: string) => void }) {
  const d = useDerived(a);
  const { officer } = useApp();
  const ref = useRef<HTMLDivElement>(null);
  const [msg, setMsg] = useState('');
  const p = a.players.find(x => x.key === playerKey);
  if (!p) return null;
  const tp = d.points.find(x => x.key === playerKey)!;
  const rows = a.rows.filter(r => r.team === p.team && r.player === p.player);
  const hs = a.healers.filter(h => h.team === p.team && h.player === p.player);
  const av = d.avoid.perPull[p.key] || 0;
  const g = p.gear;
  const hist = (d.earlierTimeline[p.member] || []).slice(-8);
  const xs = [...hist.map(h => ({ x: h.entry.start, label: h.entry.date.slice(5), perf: h.p.perf, pct: h.p.pct, cons: h.p.consScore, team: h.entry.team })), { x: a.reports[p.report]?.start || Date.now(), label: 'This', perf: p.perf, pct: p.pct, cons: p.consScore, team: p.team }];
  const dps = p.role === 'Melee' || p.role === 'Ranged';
  const saveImg = async () => {
    if (!ref.current) return;
    try {
      setMsg('Making the picture…');
      downloadBlob(await nodeToPng(ref.current, '#121214'), `${p.member}-${a.reports[0].date}.png`);
      setMsg('Picture saved.');
    } catch (e: any) { setMsg(e?.message || "Couldn't make the picture. Use Copy text instead."); }
  };
  return (
    <div className="modal-back" onClick={close} role="dialog" aria-modal="true" aria-label={`${p.member} report card`}>
      <div className="modal stack" onClick={e => e.stopPropagation()}>
        <div ref={ref} className="stack" style={{ background: 'var(--bg)', padding: 4, borderRadius: 12 }}>
          <Card title={<Who member={p.member} player={p.player} cls={p.cls} spec={p.spec} sub={`${p.player} · ${p.spec} · ${p.role} · item level ${p.ilvl}`} />}
            actions={<><TeamTag team={p.team} index={teamIndex(a, p.team)} />
              {officer && <button className="btn small" onClick={async () => { setMsg((await copyText(insightText(p.member, tp.insights))) ? 'Copied. Paste it into a Discord DM.' : "This browser blocked copying."); }}>Copy text</button>}
              <button className="btn small" onClick={saveImg}>Save picture</button>
              <button className="btn small" onClick={close} aria-label="Close">✕</button></>}>
            {msg && <p className="notice small no-print">{msg}</p>}
            <div className="grid tiles">
              {p.role !== 'Tank' && <Stat label={p.role === 'Healer' ? 'vs team healers' : `vs ${p.perfVs || 'class'} avg`} value={fmtPct(p.perf)} sub={p.bestKill ? `best ${p.bestKill}` : `${p.kills} kills`} tone={soft(officer, p.perf === null ? undefined : p.perf >= 1.1 ? 'good' : p.perf < 0.85 ? 'improve' : undefined)} />}
              <Stat label="WCL percentile" value={<PctText p={p.pct} />} sub={p.bestPct !== null ? `best ${Math.round(p.bestPct)} · median ${Math.round(p.medianPct!)}` : 'no ranked kills'} />
              {dps && <Stat label="Active" value={fmtPct(p.active)} sub="of time alive on kills" tone={soft(officer, p.active !== null && p.active < 0.88 ? 'improve' : undefined)} />}
              <Stat label="Deaths" value={`${p.deaths}`} sub={`${p.killDeaths} on ${p.kills} kills`} tone={soft(officer, p.killDeaths >= 2 ? 'improve' : p.killDeaths === 0 ? 'good' : undefined)} />
              <Stat label="Consumables" value={fmtPct(p.consScore)} sub={p.consMissing} tone={soft(officer, p.consScore >= 0.99 ? 'good' : p.consScore < 0.9 ? 'improve' : 'watch')} />
              <Stat label="Enchants" value={g && g.expected ? `${g.done}/${g.expected}` : '–'} sub={g && g.missing.length ? `missing ${g.missing.join(', ')}` : 'all expected slots'} tone={soft(officer, g && g.missing.length ? 'improve' : 'good')} />
              <Stat label="Avoidable damage" value={fmtK(av)} sub={`per pull · raid median ${fmtK(d.avoid.median)}`} tone={soft(officer, av >= 2 * d.avoid.median && av > 1500 ? 'improve' : av === 0 ? 'good' : undefined)} />
              {p.healer && <Stat label="Healing per mana" value={p.healer.hpm.toFixed(2)} sub={`${fmtPct(p.overheal)} overheal`} />}
            </div>
          </Card>
          {rows.some(r => r.kill) && p.role !== 'Tank' && (
            <Card title="Kill by kill" fold="playercard:kill by kill" sub={rows.some(r => r.kill && r.pct !== null) ? 'Warcraft Logs percentile on each kill, in Warcraft Logs colours. Hover a bar for DPS and the class comparison.' : 'Against our class average on each kill (percentiles not in yet). Hover a bar for details.'}>
              <KillBars rows={rows} />
            </Card>
          )}
          <NextRaid a={a} p={p} rows={rows} sets={d.sets} />
          <FightBreakdown a={a} p={p} rows={rows} sets={d.sets} openBoss={b => { close(); openBoss(b); }} openReplay={openReplay ? k => openReplay(k, p.key) : undefined} />
          <div className="grid two">
            {officer ? (
              <Card title="Talking points" fold="playercard:talking points" sub="From this night's logs.">
                <InsightList items={tp.insights} />
              </Card>
            ) : (
              <Card title="Highlights and quick wins" fold="playercard:highlights and quick wins" sub="From this night's logs.">
                <Highlights items={tp.insights} />
              </Card>
            )}
            <div className="stack">
              {p.explain && dps && (
                <Card title={officer ? 'Why this DPS?' : 'Where the DPS comes from'} sub={`Compared with ${p.explain.peer}, on the bosses both killed.`}>
                  <p style={{ margin: 0 }}>{officer ? p.explain.summary : gentle(p.explain.summary)}</p>
                </Card>
              )}
              {p.healer && (
                <Card title="Mana on kills" fold="playercard:mana on kills" sub="Ideal: 0–15% mana as the boss dies, without running dry.">
                  <p style={{ marginTop: 0 }}>{p.healer.timing}</p>
                  <p className="muted small">Mana potions {p.healer.pots} · Runes {p.healer.runes} · Average mana left {fmtPct(p.healer.end)}{p.healer.top ? ` · Most overheal: ${p.healer.top}` : ''}</p>
                  <DataTable rowKey={h => h.pullKey} rows={hs} columns={[
                    { key: 'b', label: 'Kill', value: h => h.boss },
                    { key: 'hps', label: 'HPS', num: true, value: h => h.hps },
                    { key: 'oh', label: 'Overheal', num: true, value: h => h.overheal, render: h => fmtPct(h.overheal) },
                    { key: 'hpm', label: 'HPM', num: true, value: h => h.hpm, render: h => (h.hpm ? h.hpm.toFixed(2) : '–') },
                    { key: 'end', label: 'Mana left', num: true, value: h => h.end, render: h => fmtPct(h.end) },
                    { key: 't', label: 'Timing', value: h => h.timing },
                  ]} />
                </Card>
              )}
              {xs.length > 1 && (
                <Card title="Over recent nights" fold="playercard:over recent nights" sub="From nights analysed on this computer, whichever team they played in.">
                  <Trend xLabels={xs.map(x => ({ x: x.x, label: x.label }))} yDomain={[0, 1.6]} refY={1} yFormat={v => `${Math.round(v * 100)}%`}
                    series={[{ label: 'vs average', colour: 'var(--accent)', points: xs.map(x => ({ x: x.x, y: x.perf, tip: `${x.label} (${x.team}): ${fmtPct(x.perf)} vs average` })) },
                      { label: 'Consumables', colour: '#4cc38a', points: xs.map(x => ({ x: x.x, y: x.cons, tip: `${x.label}: consumables ${fmtPct(x.cons)}` })) }]} />
                  <p className="muted small">WCL percentile by night: {xs.map(x => `${x.label} ${x.pct === null ? '–' : Math.round(x.pct)}`).join(' · ')}</p>
                </Card>
              )}
            </div>
          </div>
          <Card title="Boss by boss" fold="playercard:boss by boss" className="flush">
            <DataTable rowKey={r => r.pullKey} rows={rows} onRow={r => { close(); openBoss(r.boss); }} columns={[
              { key: 'boss', label: 'Boss', value: r => r.boss, render: r => <>{r.boss} <span className="faint">#{r.pull}</span></> },
              { key: 'kill', label: '', value: r => (r.kill ? 1 : 0), render: r => (r.kill ? <span className="cell-yes">kill</span> : <span className="cell-no">wipe</span>) },
              { key: 'out', label: p.role === 'Healer' ? 'HPS' : 'DPS', num: true, value: r => (p.role === 'Healer' ? r.hps : r.dps), render: r => fmtNum(p.role === 'Healer' ? r.hps : r.dps) },
              { key: 'perf', label: 'vs avg', num: true, value: r => r.perf, render: r => <span title={r.perfVs ? `Against the median of ${r.perfPeers} ${r.perfVs}${r.perfVs === 'DPS' ? '' : 's'} on this kill` : undefined}>{fmtPct(r.perf)}</span> },
              { key: 'pct', label: 'WCL', num: true, value: r => r.pct, render: r => <PctText p={r.pct} /> },
              { key: 'act', label: 'Active', num: true, value: r => r.active, render: r => fmtPct(r.active) },
              { key: 'died', label: 'Died', value: r => r.deathS, render: r => (r.died ? <span className="cell-no">{fmtTime(r.deathS)} {a.pulls.find(x => x.key === r.pullKey)?.deaths.find(x => x.player === r.player)?.cause}</span> : '') },
              { key: 'f', label: 'Flask', value: r => r.flask, render: r => (p.cls === 'Hunter' ? <span className="cell-na">n/a</span> : p.flaskUnknown ? <span className="cell-na" title="This log can't see the new Natural flasks unless one is drunk or lost during the raid">can't tell</span> : yes(r.flask)) },
              { key: 'e', label: 'Elixir', value: r => r.battle + r.guardian, render: r => yes(r.battle || r.guardian) },
              { key: 'fo', label: 'Food', value: r => r.food, render: r => yes(r.food) },
              { key: 'w', label: 'Weapon', value: r => r.weapon, render: r => yes(r.weapon) },
              { key: 'pot', label: 'Potions and items', wrap: true, value: r => potionsOf(a, r)?.uses.length ?? -1, render: r => { const x = potionsOf(a, r); return x ? <span className="small muted" title={x.uses.map(u => `${u.name} at ${fmtTime(u.t)}`).join('\n')}>{x.uses.length ? Object.entries(x.uses.reduce<Record<string, number>>((m, u) => { m[u.name] = (m[u.name] || 0) + 1; return m; }, {})).map(([n, c]) => (c > 1 ? `${n} ×${c}` : n)).join(', ') : 'none'}</span> : <span className="cell-na">n/a</span>; } },
              { key: 'av', label: 'Avoidable', num: true, value: r => avoidableOf(r, d.sets), render: r => fmtK(avoidableOf(r, d.sets)) },
            ]} />
          </Card>
          {g && (
            <Card title="Gear" fold="playercard:gear" sub={g.fix}>
              <div className="grid three">
                {g.items.sort((x, y) => x.slot - y.slot).map(it => (
                  <div key={it.slot + it.name} className="row" style={{ gap: 8, flexWrap: 'nowrap' }}>
                    <Icon file={it.icon} size={28} />
                    <div style={{ minWidth: 0 }}>
                      <div style={{ color: ['#9d9d9d', '#fff', '#1eff00', '#0070dd', '#a335ee', '#ff8000'][it.quality] || '#fff', fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{it.name}</div>
                      <div className="small muted">{it.slotName} · ilvl {it.itemLevel} · {it.enchant ? <span className="cell-yes">{it.enchant}</span> : g.missing.includes(it.slotName) ? <span className="cell-no">no enchant</span> : <span className="faint">no enchant</span>}</div>
                    </div>
                  </div>
                ))}
              </div>
              {(g.wrong.length > 0 || g.upgrades.length > 0) && <><hr className="sep" />{g.wrong.map(w => <div key={w}><span className={officer ? 'tone improve' : 'muted'}>{officer ? '!' : '→'}</span> {w}</div>)}{g.upgrades.map(u => <div key={u}><span className={officer ? 'tone watch' : 'muted'}>{officer ? '•' : '→'}</span> Upgrade {u}</div>)}</>}
            </Card>
          )}
          <RotationCard a={a} p={p} />
          <LootWishlist p={p} all={a.players} />
          {Object.keys(p.buffs).some(b => a.buffsSeen.includes(b)) && (
            <Card title="Buff uptime" fold="playercard:buff uptime" sub="Class buffs Forever logs, on all pulls. Low uptime is usually about group placement.">
              <div className="grid three">
                {Object.entries(p.buffs).filter(([b]) => a.buffsSeen.includes(b)).map(([b, v]) => (
                  <div key={b} className="row" style={{ justifyContent: 'space-between' }}><span>{b}</span><b className="num">{fmtPct(v)}</b></div>
                ))}
              </div>
              <p className="muted small">Average in {p.team}: {Object.keys(p.buffs).filter(b => a.buffsSeen.includes(b)).map(b => `${b} ${fmtPct(mean(a.players.filter(x => x.team === p.team && x.buffs[b] !== undefined).map(x => x.buffs[b])))}`).join(' · ')}</p>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
