/**
 * Boss knowledge, learnt from the logs themselves: what the boss casts and when, what hurts,
 * what debuffs it puts on the raid, what kills people, and how kills differ from wipes.
 */
import type { BossAbility, BossKnowledge, Pull, Row } from './types';
import { mean, median, sum } from './util';

export function bossKnowledge(boss: string, pulls: Pull[], rows: Row[]): BossKnowledge {
  const P = pulls.filter(p => p.boss === boss);
  const R = rows.filter(r => r.boss === boss);
  const kills = P.filter(p => p.kill);
  const byPull: Record<string, Row[]> = {};
  R.forEach(r => { (byPull[r.pullKey] = byPull[r.pullKey] || []).push(r); });

  // ---- damage taken by ability
  const names = new Set<string>();
  R.forEach(r => Object.keys(r.taken).forEach(n => names.add(n)));
  const totalTaken = sum(R.map(r => sum(Object.values(r.taken)))) || 1;
  const deathCount: Record<string, number> = {}, deathKill: Record<string, number> = {};
  P.forEach(p => p.deaths.forEach(d => { deathCount[d.cause] = (deathCount[d.cause] || 0) + 1; if (p.kill) deathKill[d.cause] = (deathKill[d.cause] || 0) + 1; }));
  const abilities: BossAbility[] = [...names].map(name => {
    const hit: number[] = [], seen = P.filter(p => (byPull[p.key] || []).some(r => r.taken[name]));
    seen.forEach(p => {
      const rs = byPull[p.key] || [];
      hit.push(rs.filter(r => r.taken[name]).length / Math.max(1, rs.length));
    });
    const dmg = sum(R.map(r => r.taken[name] || 0));
    const tankDmg = sum(R.filter(r => r.role === 'Tank').map(r => r.taken[name] || 0));
    const per: Record<string, { member: string; player: string; damage: number }> = {};
    R.forEach(r => { if (r.taken[name]) { const k = r.player; per[k] = per[k] || { member: r.member, player: r.player, damage: 0 }; per[k].damage += r.taken[name]; } });
    const hitShare = mean(hit) || 0, tankShare = dmg ? tankDmg / dmg : 0;
    const kind: BossAbility['kind'] = tankShare >= 0.6 ? 'Tank' : hitShare >= 0.7 ? 'Raid-wide' : hitShare <= 0.5 ? 'Likely avoidable' : 'Targeted';
    return {
      name, damage: dmg, share: dmg / totalTaken, perPull: seen.length ? dmg / seen.length : 0, hitShare, tankShare, pullsSeen: seen.length,
      deaths: deathCount[name] || 0, kind, top: Object.values(per).sort((a, b) => b.damage - a.damage).slice(0, 5),
    };
  }).filter(a => a.damage > 0).sort((a, b) => b.damage - a.damage);

  // ---- what the boss casts
  const castNames = new Set<string>();
  P.forEach(p => Object.keys(p.bossCasts).forEach(n => castNames.add(n)));
  const casts = [...castNames].map(name => {
    const withIt = P.filter(p => p.bossCasts[name]);
    const firsts = withIt.map(p => p.bossCasts[name][0]);
    const gaps = withIt.flatMap(p => p.bossCasts[name].slice(1).map((t, i) => t - p.bossCasts[name][i])).filter(g => g > 1);
    return { name, perPull: sum(withIt.map(p => p.bossCasts[name].length)) / Math.max(1, P.length), firstAt: median(firsts), every: median(gaps) };
  }).filter(c => c.perPull >= 0.5).sort((a, b) => (a.firstAt ?? 1e9) - (b.firstAt ?? 1e9));

  // ---- debuffs the boss puts on players
  const dn = new Set<string>();
  R.forEach(r => Object.keys(r.debuffsGot).forEach(n => dn.add(n)));
  const debuffs = [...dn].map(name => {
    const per: Record<string, number> = {};
    R.forEach(r => { if (r.debuffsGot[name]) per[r.member] = (per[r.member] || 0) + r.debuffsGot[name]; });
    const playersPerPull = mean(P.map(p => (byPull[p.key] || []).filter(r => r.debuffsGot[name]).length)) || 0;
    return { name, perPull: sum(Object.values(per)) / Math.max(1, P.length), playersPerPull, top: Object.entries(per).map(([member, count]) => ({ member, count })).sort((a, b) => b.count - a.count).slice(0, 5) };
  }).sort((a, b) => b.perPull - a.perPull);

  const stats = (ps: Pull[]) => ps.length ? {
    pulls: ps.length, avgDur: mean(ps.map(p => p.dur))!, raidDps: mean(ps.map(p => p.raidDps))!,
    deathsPerPull: mean(ps.map(p => p.deaths.length))!, early: mean(ps.map(p => p.deaths.filter(d => d.t <= 60).length))!,
  } : null;
  const best = kills.slice().sort((a, b) => a.dur - b.dur)[0];
  return {
    boss, size: P[0]?.size || 0, pulls: P.length, kills: kills.length,
    bestKill: best ? { dur: best.dur, team: best.team, pullKey: best.key } : null,
    wipes: P.filter(p => !p.kill).map(p => ({ pullKey: p.key, team: p.team, dur: p.dur, hpLeft: p.hpLeft, phase: p.phase })),
    abilities, casts, debuffs,
    deathCauses: Object.entries(deathCount).map(([cause, count]) => ({ cause, count, onKills: deathKill[cause] || 0 })).sort((a, b) => b.count - a.count),
    kill: stats(kills), wipe: stats(P.filter(p => !p.kill)),
  };
}
