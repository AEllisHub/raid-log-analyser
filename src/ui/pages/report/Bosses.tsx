import { AttemptsChart, ClassStrip, FightDeaths } from '../../components/fightCharts';
import { avoidInfo } from '../../../analysis/avoidable';
import type { Analysis, BossKnowledge } from '../../../analysis/types';
import { sum } from '../../../analysis/util';
import { Bars } from '../../components/charts';
import { BossIcon, Card, DataTable, Icon, PctText, Stat, TeamTag, Tone, Who, fmtK, fmtNum, fmtPct, fmtTime, teamColourOf } from '../../components/ui';
import { teamIndex } from '../../derive';
import { useApp } from '../../state';
import { MechanicsCard } from './Mechanics';
import { BossBuffsCard } from './Buffs';

export function BossesTab({ a, boss, openBoss, openPlayer, openReplay }: { a: Analysis; boss?: string; openBoss: (b: string) => void; openPlayer: (k: string) => void; openReplay: (pullKey: string) => void }) {
  const b = a.bosses.find(x => x.boss === boss);
  if (b) return <BossPage a={a} b={b} back={() => openBoss('')} openPlayer={openPlayer} openReplay={openReplay} />;
  return (
    <div className="grid three">
      {a.bosses.map(x => (
        <button key={x.boss} className="card" style={{ textAlign: 'left', cursor: 'pointer' }} onClick={() => openBoss(x.boss)}>
          <div className="row" style={{ gap: 10, flexWrap: 'nowrap' }}>
            <BossIcon id={a.bossIds[x.boss]} size={40} />
            <div><h2 style={{ fontSize: 17 }}>{x.boss}</h2><div className="muted small">{x.pulls} pulls · {x.kills} kills{x.bestKill ? ` · best ${fmtTime(x.bestKill.dur)}` : ''}</div></div>
          </div>
          <div className="small" style={{ marginTop: 10 }}>
            {x.abilities.slice(0, 3).map(ab => <div key={ab.name} className="row" style={{ justifyContent: 'space-between', gap: 6 }}><span><Icon file={a.icons[ab.name]} size={16} /> {ab.name}</span><span className="muted">{fmtPct(ab.share)} of damage</span></div>)}
            {x.deathCauses[0] && <div className="muted" style={{ marginTop: 6 }}>Top killer: {x.deathCauses[0].cause} ({x.deathCauses[0].count})</div>}
          </div>
        </button>
      ))}
    </div>
  );
}

function BossPage({ a, b, back, openPlayer, openReplay }: { a: Analysis; b: BossKnowledge; back: () => void; openPlayer: (k: string) => void; openReplay: (pullKey: string) => void }) {
  const app = useApp();
  const pulls = a.pulls.filter(p => p.boss === b.boss);
  const teams = [...new Set(pulls.map(p => p.team))];
  const rows = a.rows.filter(r => r.boss === b.boss);
  const toggle = (ability: string, on: boolean) => {
    const avoid = { ...app.settings.avoid, [b.boss]: { ...(app.settings.avoid[b.boss] || {}), [ability]: on } };
    app.setSettings({ ...app.settings, avoid });
  };
  const killRows = rows.filter(r => r.kill && r.role !== 'Tank');
  const avoidSet = new Set(b.abilities.filter(x => avoidInfo(a, app.settings.avoid, b.boss, x.name).on).map(x => x.name));
  const perPlayer: Record<string, { key: string; member: string; cls: string; team: string; v: number; pulls: number }> = {};
  rows.forEach(r => {
    const k = `${r.team}|${r.player}`;
    const v = sum(Object.keys(r.taken).filter(n => avoidSet.has(n)).map(n => r.taken[n]));
    perPlayer[k] = perPlayer[k] || { key: k, member: r.member, cls: r.cls, team: r.team, v: 0, pulls: 0 };
    perPlayer[k].v += v; perPlayer[k].pulls++;
  });
  const avoidList = Object.values(perPlayer).filter(x => x.v > 0).sort((x, y) => y.v / y.pulls - x.v / x.pulls).slice(0, 12);
  return (
    <div className="stack">
      <div className="row"><button className="btn small" onClick={back}>← All bosses</button></div>
      <Card title={<span className="row" style={{ gap: 12 }}><BossIcon id={a.bossIds[b.boss]} size={44} />{b.boss}</span>} sub={`${b.size}-man · learnt from ${b.pulls} pulls in these logs`}>
        <div className="grid tiles">
          {teams.map(t => {
            const tp = pulls.filter(p => p.team === t), k = tp.filter(p => p.kill);
            return <Stat key={t} label={t} value={k.length ? `Killed on pull ${k[0].pull}` : 'Not killed'} sub={`${tp.length} pulls${k.length ? ` · ${fmtTime(Math.min(...k.map(x => x.dur)))}` : ` · best ${fmtPct(Math.min(...tp.map(x => x.hpLeft ?? 1)))} left`}`} tone={k.length ? 'good' : 'improve'} />;
          })}
          {b.kill && <Stat label="Kills" value={fmtTime(b.kill.avgDur)} sub={`avg length · ${b.kill.deathsPerPull.toFixed(1)} deaths, ${b.kill.early.toFixed(1)} in the first minute`} />}
          {b.wipe && <Stat label="Wipes" value={fmtTime(b.wipe.avgDur)} sub={`avg length · ${b.wipe.deathsPerPull.toFixed(1)} deaths, ${b.wipe.early.toFixed(1)} in the first minute`} tone="watch" />}
          {b.kill && b.wipe && <Stat label="Raid DPS" value={fmtNum(b.kill.raidDps)} sub={`on kills, against ${fmtNum(b.wipe.raidDps)} on wipes`} />}
        </div>
        {b.wipes.length > 0 && <p className="muted small" style={{ marginBottom: 0 }}>Wipes: {b.wipes.map(w => `${w.team} ${fmtTime(w.dur)}${w.hpLeft !== null ? ` at ${fmtPct(w.hpLeft)}` : ''}${w.phase ? ` (${w.phase})` : ''}`).join(' · ')}</p>}
      </Card>

      <MechanicsCard a={a} b={b} avoid={avoidSet} openPlayer={openPlayer} />
      <BossBuffsCard a={a} boss={b.boss} openPlayer={openPlayer} />

      <div className="grid two">
        <Card title="Every attempt" fold="bosses:every attempt" sub="How far each pull got, in order. Taller is closer to a kill.">
          <AttemptsChart pulls={pulls} colourOf={t => teamColourOf(t, teamIndex(a, t))} />
        </Card>
        {killRows.some(r => r.role === 'Melee' || r.role === 'Ranged') && <Card title="DPS on the kills by class" fold="bosses:dps on the kills by class" sub="Each dot is a player on a kill. The line is our median for that class: what vs class avg compares with.">
          <ClassStrip rows={killRows} />
        </Card>}
      </div>

      <Card title="When people died" fold="bosses:when people died" sub="Each pull in fight time. Pick a boss ability to see whether deaths line up with it.">
        <FightDeaths pulls={pulls} abilities={b.casts.map(c => c.name)} colourOf={t => teamColourOf(t, teamIndex(a, t))} />
      </Card>

      <div className="grid two">
        <Card title="What it casts" fold="bosses:what it casts" closed sub="From the boss's own casts. Times are seconds from the pull (medians).">
          <DataTable rowKey={c => c.name} rows={b.casts} columns={[
            { key: 'n', label: 'Ability', value: c => c.name, render: c => <span className="who"><Icon file={a.icons[c.name]} /> {c.name}</span> },
            { key: 'first', label: 'First at', num: true, value: c => c.firstAt, render: c => fmtTime(c.firstAt) },
            { key: 'every', label: 'Then every', num: true, value: c => c.every, render: c => (c.every ? `${Math.round(c.every)}s` : '–') },
            { key: 'per', label: 'Per pull', num: true, value: c => c.perPull, render: c => c.perPull.toFixed(1) },
          ]} />
        </Card>
        <Card title="What kills people" fold="bosses:what kills people" sub="Killing blows (or the biggest hit before death when Forever doesn't log one).">
          <Bars items={b.deathCauses.slice(0, 10).map(c => ({ key: c.cause, label: <span className="who"><Icon file={a.icons[c.cause]} size={16} /> {c.cause}</span>, value: c.count, colour: 'var(--bad)', tip: `${c.count} deaths, ${c.onKills} of them on kills` }))} format={v => `${v}`} />
        </Card>
      </div>

      <Card className="flush" title="What hurts" fold="bosses:what hurts" sub="Damage players took from each ability. Tick an ability to count it as avoidable on this boss (saved on this computer). 'Auto' means it only hit some of the raid, which usually means it can be dodged.">
        <DataTable rowKey={x => x.name} rows={b.abilities.slice(0, 25)} initialSort="dmg" columns={[
          { key: 'n', label: 'Ability', value: x => x.name, render: x => <span className="who"><Icon file={a.icons[x.name]} /> {x.name}</span> },
          { key: 'kind', label: 'Type', value: x => x.kind, render: x => <span className="tag">{x.kind}</span> },
          { key: 'dmg', label: 'Share', num: true, value: x => x.share, render: x => fmtPct(x.share) },
          { key: 'pp', label: 'Per pull', num: true, value: x => x.perPull, render: x => fmtK(x.perPull) },
          { key: 'hit', label: 'Raid hit', num: true, title: 'Share of the raid hit by it on a typical pull', value: x => x.hitShare, render: x => fmtPct(x.hitShare) },
          { key: 'd', label: 'Deaths', num: true, value: x => x.deaths },
          { key: 'top', label: 'Took most', value: x => x.top[0]?.member, render: x => <span className="small">{x.top.slice(0, 3).map(t => `${t.member} ${fmtK(t.damage)}`).join(', ')}</span> },
          { key: 'av', label: 'Avoidable', value: x => (avoidInfo(a, app.settings.avoid, b.boss, x.name).on ? 1 : 0), render: x => {
            const info = avoidInfo(a, app.settings.avoid, b.boss, x.name);
            return <label className="row" style={{ gap: 6 }} onClick={e => e.stopPropagation()}><input type="checkbox" checked={info.on} onChange={e => toggle(x.name, e.target.checked)} aria-label={`Count ${x.name} as avoidable`} /><span className="faint small">{info.source === 'off' ? '' : info.source}</span></label>;
          } },
        ]} />
      </Card>

      <div className="grid two">
        <Card title="Debuffs it puts on players" fold="bosses:debuffs it puts on players" closed>
          <DataTable rowKey={x => x.name} rows={b.debuffs.slice(0, 12)} columns={[
            { key: 'n', label: 'Debuff', value: x => x.name, render: x => <span className="who"><Icon file={a.icons[x.name]} /> {x.name}</span> },
            { key: 'pp', label: 'Per pull', num: true, value: x => x.perPull, render: x => x.perPull.toFixed(1) },
            { key: 'pl', label: 'Players', num: true, title: 'Players who got it on a typical pull', value: x => x.playersPerPull, render: x => x.playersPerPull.toFixed(1) },
            { key: 'top', label: 'Got it most', value: x => x.top[0]?.member, render: x => <span className="small">{x.top.slice(0, 3).map(t => `${t.member} ×${t.count}`).join(', ')}</span> },
          ]} />
        </Card>
        <Card title="Avoidable damage by player" fold="bosses:avoidable damage by player" sub={avoidSet.size ? `Counting: ${[...avoidSet].join(', ')}` : 'No abilities are counted as avoidable on this boss yet. Tick some above.'}>
          <Bars items={avoidList.map(x => ({ key: x.key, label: <span style={{ color: 'var(--text)' }}>{x.member} <span className="faint small">{x.team}</span></span>, value: x.v / x.pulls, colour: teamColourOf(x.team, teamIndex(a, x.team)), tip: `${fmtK(x.v)} over ${x.pulls} pulls` }))} format={v => `${fmtK(v)}/pull`} />
        </Card>
      </div>

      <Card className="flush" title="Pulls" fold="bosses:pulls" sub="Press Replay to see a pull from above: where everyone stood, health, deaths and boss casts.">
        <DataTable rowKey={p => p.key} rows={pulls} columns={[
          { key: 't', label: 'Team', value: p => p.team, render: p => <TeamTag team={p.team} index={teamIndex(a, p.team)} /> },
          { key: 'pull', label: 'Pull', num: true, value: p => p.pull },
          { key: 'rep', label: 'Replay', render: p => <button className="btn small" onClick={() => openReplay(p.key)}>▶ Replay</button> },
          { key: 'k', label: 'Result', value: p => (p.kill ? 1 : 0), render: p => (p.kill ? <Tone tone="good">Kill</Tone> : <Tone tone="improve">Wipe{p.hpLeft !== null ? ` at ${fmtPct(p.hpLeft)}` : ''}</Tone>) },
          { key: 'dur', label: 'Length', num: true, value: p => p.dur, render: p => fmtTime(p.dur) },
          { key: 'gap', label: 'Gap before', num: true, title: 'Minutes since the previous fight ended', value: p => p.gapBefore, render: p => (p.gapBefore === null ? '–' : `${p.gapBefore} min`) },
          { key: 'dps', label: 'Raid DPS', num: true, value: p => p.raidDps, render: p => fmtNum(p.raidDps) },
          { key: 'd', label: 'Deaths', num: true, value: p => p.deaths.length },
          { key: 'fd', label: 'First death', wrap: true, value: p => p.firstDeath, render: p => { const f = [...p.deaths].sort((x, y) => x.t - y.t)[0]; return f ? `${fmtTime(f.t)} ${f.member} (${f.cause})` : '–'; } },
        ]} />
      </Card>

      {killRows.length > 0 && <Card className="flush" title="Raid on kills" fold="bosses:raid on kills" closed sub="Each player on this boss's kills.">
        <DataTable rowKey={r => r.pullKey + r.player} rows={killRows} initialSort="perf" onRow={r => openPlayer(`${r.team}|${r.player}`)} columns={[
          { key: 'w', label: 'Player', value: r => r.member, render: r => <Who member={r.member} player={r.player} cls={r.cls} spec={r.spec} sub={r.team} /> },
          { key: 'role', label: 'Role', value: r => r.role },
          { key: 'out', label: 'DPS / HPS', num: true, value: r => (r.role === 'Healer' ? r.hps : r.dps), render: r => fmtNum(r.role === 'Healer' ? r.hps : r.dps) },
          { key: 'perf', label: 'vs avg', num: true, value: r => r.perf, render: r => <span title={r.perfVs ? `Against the median of ${r.perfPeers} ${r.perfVs}${r.perfVs === 'DPS' ? '' : 's'} on this kill` : undefined}>{fmtPct(r.perf)}</span> },
          { key: 'pct', label: 'WCL', num: true, value: r => r.pct, render: r => <PctText p={r.pct} /> },
          { key: 'act', label: 'Active', num: true, value: r => r.active, render: r => fmtPct(r.active) },
          { key: 'died', label: 'Died', value: r => r.deathS, render: r => (r.died ? <span className="cell-no">{fmtTime(r.deathS)}</span> : '') },
        ]} />
      </Card>}
    </div>
  );
}
