/**
 * The Discord post: a shout-out graphic plus key takeaways (successes) and improvements.
 * Shout-outs name players; takeaways and improvements never single anyone out.
 */
import { GUILD } from '../config/guild';
import type { AvoidOverrides } from './avoidable';
import { raidPoints } from './talking';
import type { Analysis } from './types';
import { mmss, niceDate, plural, sum } from './util';

export interface Shout { member: string; team: string; reason: string }
export interface DiscordPost { title: string; subtitle: string; shouts: Shout[]; key: string[]; improve: string[] }

export function discordPost(a: Analysis, ov: AvoidOverrides, previous?: Record<string, number>): DiscordPost {
  const shouts: Shout[] = [];
  const used = new Set<string>();
  const add = (member: string, team: string, reason: string) => { if (used.has(member) || shouts.length >= 6) return; used.add(member); shouts.push({ member, team, reason }); };
  const dps = a.players.filter(p => (p.role === 'Melee' || p.role === 'Ranged') && p.perf !== null && p.kills >= 2);
  const heal = a.players.filter(p => p.role === 'Healer' && p.perf !== null && p.kills >= 2);
  const P = (x: number) => `${Math.round(100 * x)}%`;
  // Warcraft Logs percentiles (against every guild on Forever) come first when they are in.
  const byPct = [...a.players].filter(p => p.pct !== null && p.kills >= 2 && p.role !== 'Tank').sort((x, y) => y.pct! - x.pct!);
  byPct.slice(0, 2).forEach(p => { if (p.pct! >= 75) add(p.member, p.team, `Warcraft Logs percentile ${Math.round(p.pct!)} on average across ${p.kills} kills (best ${Math.round(p.bestPct!)}).`); });
  const top = [...dps].sort((x, y) => y.perf! - x.perf!)[0];
  if (top) add(top.member, top.team, `Top DPS against their class: ${P(top.perf!)} of our ${top.perfVs || top.role.toLowerCase()} average${top.pct !== null ? `, WCL percentile ${Math.round(top.pct)}` : ''}.`);
  (['Melee', 'Ranged'] as const).forEach(role => {
    const t = dps.filter(p => p.role === role).sort((x, y) => y.perf! - x.perf!)[0];
    if (t) add(t.member, t.team, `Top ${role.toLowerCase()}: ${P(t.perf!)} of our ${t.perfVs || role.toLowerCase()} average on ${t.kills} kills${t.consScore >= 0.99 ? ', full consumables' : ''}.`);
  });
  const hp = [...heal].filter(p => p.healer).sort((x, y) => (y.healer!.hpm || 0) - (x.healer!.hpm || 0))[0];
  if (hp) add(hp.member, hp.team, `Most mana-efficient healer: ${hp.healer!.hpm.toFixed(1)} healing per mana, ${P(hp.perf!)} of the team's healer average.`);
  const clean = [...heal].filter(p => p.overheal !== null).sort((x, y) => x.overheal! - y.overheal!)[0];
  if (clean) add(clean.member, clean.team, `Cleanest healing: just ${P(clean.overheal!)} overheal across ${clean.kills} kills.`);
  if (previous) {
    const imp = a.players.filter(p => p.perf !== null && previous[p.member] !== undefined).map(p => ({ p, d: p.perf! - previous[p.member] })).sort((x, y) => y.d - x.d)[0];
    if (imp && imp.d >= 0.1) add(imp.p.member, imp.p.team, `Biggest improvement: up ${Math.round(100 * imp.d)} points on last time's vs-average score.`);
  }
  const prep = a.players.filter(p => p.consScore >= 0.99 && p.gear && !p.gear.missing.length && p.killDeaths === 0 && p.kills >= 3).sort((x, y) => (y.perf || 0) - (x.perf || 0))[0];
  if (prep) add(prep.member, prep.team, 'Perfect prep: full consumables every pull, fully enchanted and no deaths on kills.');

  const rp = raidPoints(a, ov);
  const teams = [...new Set(a.sections.map(s => s.team))];
  const key: string[] = [];
  teams.forEach(t => {
    const secs = a.sections.filter(s => s.team === t);
    const bosses = [...new Set(a.pulls.filter(p => p.team === t).map(p => p.boss))];
    const killed = bosses.filter(b => a.pulls.some(p => p.team === t && p.boss === b && p.kill));
    if (t === 'Both (40)') {
      const k = a.pulls.find(p => p.team === t && p.kill);
      if (k) key.push(`${k.boss} (40-man, both teams) went down on pull ${k.pull} in ${mmss(k.dur)}.`);
    } else key.push(`${t} killed ${killed.length} of ${plural(bosses.length, 'boss', 'bosses')} in ${plural(sum(secs.map(s => s.pulls)), 'pull')}.`);
  });
  rp.filter(p => p.tone === 'good' && p.area !== 'Progress').forEach(p => { if (key.length < 6) key.push((teams.length > 1 ? `${p.team}: ` : '') + p.fact); });
  // Take improvements in turn from each team so one team doesn't fill the list.
  const byTeam = teams.map(t => rp.filter(p => p.team === t && p.tone === 'improve'));
  const improve: string[] = [];
  for (let i = 0; improve.length < 5 && i < 10; i++) byTeam.forEach(list => {
    const p = list[i];
    if (p && improve.length < 5) improve.push((teams.length > 1 ? `${p.team}: ` : '') + p.fact + (p.next && p.fact.length + p.next.length < 150 ? ` ${p.next}` : ''));
  });
  const d = a.reports[0] ? niceDate(a.reports[0].start, GUILD.timeZone) : '';
  return { title: `${GUILD.name.toUpperCase()}  ·  SHOUT OUTS`, subtitle: a.mode === 'teams' ? `Raid night · ${d}` : a.reports.map(r => r.label).join(' vs '), shouts, key: key.slice(0, 6), improve };
}

export function discordText(p: DiscordPost) {
  return ['**📌 Key takeaways**', ...p.key.map(t => `• ${t}`), '', '**🛠️ Improvements for next week**', ...p.improve.map(t => `• ${t}`)].join('\n');
}
