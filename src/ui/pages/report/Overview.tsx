import { TimeSplit } from '../../components/fightCharts';
import { hm, plural } from '../../../analysis/util';
import type { Analysis } from '../../../analysis/types';
import { mean, sum } from '../../../analysis/util';
import { NightTimeline } from '../../components/charts';
import { BossIcon, Card, DataTable, PctText, Stat, TeamTag, Tone, Who, fmtNum, fmtPct, fmtTime, teamColourOf } from '../../components/ui';
import { teamIndex, useDerived } from '../../derive';
import type { ReportTab } from '../Report';
import { useApp } from '../../state';

export function Overview({ a, openPlayer, openBoss, go }: { a: Analysis; openPlayer: (k: string) => void; openBoss: (b: string) => void; go: (t: ReportTab) => void }) {
  const d = useDerived(a);
  const { officer } = useApp();
  const teams = [...new Set(a.sections.map(s => s.team))];
  const shout = d.points.filter(p => p.type === 'Shout out');
  const talk = d.points.filter(p => p.type === 'Conversation');
  const dps = a.players.filter(p => (p.role === 'Melee' || p.role === 'Ranged') && p.perf !== null && p.kills >= 2).sort((x, y) => y.perf! - x.perf!).slice(0, 6);
  const heal = a.players.filter(p => p.role === 'Healer' && p.perf !== null && p.kills >= 2).sort((x, y) => y.perf! - x.perf!).slice(0, 4);
  return (
    <div className="stack">
      {teams.map(team => {
        const secs = a.sections.filter(s => s.team === team);
        const ps = a.players.filter(p => p.team === team || (team === 'Both (40)' && false));
        const idx = teamIndex(a, team);
        const colour = teamColourOf(team, idx);
        const pcts = ps.filter(p => p.pct !== null).map(p => p.pct!);
        return secs.map(s => (
          <Card key={`${team}-${s.section}`} title={<span className="row" style={{ gap: 10 }}><TeamTag team={team} index={idx} />{s.section}</span>} sub={`${plural(s.pulls, 'pull')} over ${hm(s.spanMin)} · ${a.reports[s.report].title}`}>
            <div className="grid tiles">
              <Stat label="Bosses killed" value={`${s.kills} / ${new Set(a.pulls.filter(p => p.team === team && p.size === s.size).map(p => p.boss)).size}`} sub={`${s.wipes} wipes`} tone={s.wipes === 0 ? 'good' : undefined} />
              <Stat label="Downtime" value={fmtPct(s.downtimePct)} sub={`${Math.round(s.idleMin)} min between pulls`} tone={s.downtimePct >= 0.35 ? 'improve' : s.downtimePct <= 0.2 ? 'good' : 'watch'} title="Time from the first to the last pull that wasn't spent fighting a boss or trash." />
              <Stat label="Deaths per pull" value={s.deathsPerPull.toFixed(1)} sub={`${s.deaths} counted${s.wipeDeaths ? ` · ${s.wipeDeaths} more once wipes were under way` : ''}`} title="On a wipe, deaths stop counting once a quarter of the raid is dead or several die within 10 seconds. See Help." tone={s.deathsPerPull >= 3.5 ? 'improve' : s.deathsPerPull <= 1.5 ? 'good' : 'watch'} />
              <Stat label="Raid DPS on kills" value={fmtNum(s.avgKillDps)} sub="average per kill" />
              {s.size < 40 && ps.length > 0 && <>
                <Stat label="Consumables" value={fmtPct(mean(ps.map(p => p.consScore)))} sub={`${ps.filter(p => p.consScore >= 0.9).length} of ${ps.length} at 90%+`} tone={(mean(ps.map(p => p.consScore)) || 0) >= 0.9 ? 'good' : 'improve'} />
                <Stat label="Enchanted" value={fmtPct(mean(ps.filter(p => p.enchantPct !== null).map(p => p.enchantPct!)))} sub={`${ps.filter(p => p.gear && p.gear.missing.length).length} missing at least one`} tone={ps.filter(p => p.gear && p.gear.missing.length).length <= 2 ? 'good' : 'improve'} />
                <Stat label="WCL percentile" value={pcts.length ? Math.round(mean(pcts)!) : '–'} sub="raid average on kills" title="Average Warcraft Logs percentile of everyone on kills" />
              </>}
            </div>
            <div style={{ marginTop: 14 }}><TimeSplit section={s} pulls={a.pulls} colour={colour} /></div>
            <div style={{ marginTop: 14 }}><NightTimeline items={a.timeline.filter(t => t.report === s.report)} pulls={a.pulls.filter(p => p.report === s.report)} section={s} colour={colour} /></div>
          </Card>
        ));
      })}

      <div className="grid two">
        {officer && <Card title="Raid-wide points" sub="Worked out from the logs. Use them for the post-raid chat." actions={<button className="btn small" onClick={() => go('talking')}>All talking points</button>}>
          <div>
            {d.raid.filter(p => p.area !== 'Progress').slice(0, 14).map((p, i) => (
              <div className="insight" key={i}>
                <div className="area">{p.area}</div>
                <div><Tone tone={p.tone} /> {teams.length > 1 && <span className="muted small">{p.team} · </span>}{p.fact}{p.next && <div className="next">{p.next}</div>}</div>
              </div>
            ))}
          </div>
        </Card>}
        <div className={officer ? 'stack' : 'contents'}>
          <Card title="Top DPS" sub="Against our median for the same class on each boss kill, both logs together. WCL is the Warcraft Logs percentile.">
            {dps.map(p => (
              <div key={p.key} className="row" style={{ justifyContent: 'space-between', padding: '4px 0' }}>
                <Who member={p.member} player={p.player} cls={p.cls} spec={p.spec} sub={p.team} onClick={() => openPlayer(p.key)} />
                <span className="row" style={{ gap: 14 }}><span className="muted small">WCL <PctText p={p.pct} /></span><b className="num">{fmtPct(p.perf)}</b></span>
              </div>
            ))}
          </Card>
          <Card title="Top healers" sub="Against the median healer of their own team.">
            {heal.map(p => (
              <div key={p.key} className="row" style={{ justifyContent: 'space-between', padding: '4px 0' }}>
                <Who member={p.member} player={p.player} cls={p.cls} spec={p.spec} sub={p.team} onClick={() => openPlayer(p.key)} />
                <span className="row" style={{ gap: 14 }}><span className="muted small">{p.overheal !== null ? `${fmtPct(p.overheal)} overheal` : ''}</span><b className="num">{fmtPct(p.perf)}</b></span>
              </div>
            ))}
          </Card>
          {officer && <Card title="Talking points" sub={`${shout.length} shout-outs and ${talk.length} conversations suggested.`}>
            <div className="row" style={{ gap: 8 }}>
              {shout.map(p => <button key={p.key} className="btn small" onClick={() => openPlayer(p.key)}>✓ {p.member}</button>)}
              {talk.map(p => <button key={p.key} className="btn small" onClick={() => openPlayer(p.key)} style={{ borderColor: 'rgba(242,85,90,.5)' }}>! {p.member}</button>)}
            </div>
          </Card>}
        </div>
      </div>

      <Card title="Bosses" sub="Click a boss for what it does and how each team handled it." className="flush">
        <DataTable rowKey={b => b.boss} rows={a.bosses} onRow={b => openBoss(b.boss)} columns={[
          { key: 'boss', label: 'Boss', value: b => a.bossOrder.indexOf(b.boss), render: b => <span className="who"><BossIcon id={a.bossIds[b.boss]} /> <b>{b.boss}</b>{b.size >= 40 && <span className="tag">40</span>}</span> },
          { key: 'pulls', label: 'Pulls', num: true, value: b => b.pulls },
          { key: 'kills', label: 'Kills', num: true, value: b => b.kills, render: b => b.kills ? <span className="cell-yes">{b.kills} ✓</span> : <span className="cell-no">0 ✗</span> },
          { key: 'best', label: 'Best kill', num: true, value: b => b.bestKill?.dur ?? null, render: b => b.bestKill ? <>{fmtTime(b.bestKill.dur)} <span className="muted small">{b.bestKill.team}</span></> : '–' },
          { key: 'deaths', label: 'Deaths', num: true, value: b => sum(b.deathCauses.map(c => c.count)) },
          { key: 'cause', label: 'Top cause of death', value: b => b.deathCauses[0]?.cause, render: b => b.deathCauses[0] ? `${b.deathCauses[0].cause} (${b.deathCauses[0].count})` : '–' },
          { key: 'hurt', label: 'Hurts most', value: b => b.abilities[0]?.name, render: b => b.abilities[0] ? `${b.abilities[0].name} (${fmtPct(b.abilities[0].share)} of damage taken)` : '–' },
        ]} />
      </Card>
    </div>
  );
}
