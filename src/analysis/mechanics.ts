/**
 * Mechanic checks per boss and team, from the logs only: for each ability that can be dodged (the avoidable list:
 * the guild list, officer ticks, and abilities that only ever hit part of the raid) and each ability that killed people,
 * how every pull went. "Perfect" means nobody outside the tanks was hit and nobody died to it.
 */
import { NEVER_AVOIDABLE } from '../config/mechanics';
import type { Analysis, BossKnowledge } from './types';
import { sum } from './util';

export type Verdict = 'perfect' | 'clean' | 'slipped' | 'failed' | 'unseen';
export interface MechPull {
  pullKey: string; pull: number; kill: boolean; dur: number; present: number; verdict: Verdict;
  hit: { key: string; member: string; cls: string; dmg: number }[]; damage: number; deaths: string[];
}
export interface MechTeam { team: string; pulls: MechPull[]; seen: number; perfect: number; failed: number; hitPerPull: number; deaths: number; onKill: Verdict | null }
export interface Mechanic { name: string; kind: 'dodge' | 'survive'; teams: MechTeam[]; damage: number; /** Players it hits on every pull whatever the raid does (it picks targets): not counted against anyone. */ floor: number }

export function mechanicsFor(a: Analysis, b: BossKnowledge, avoid: Set<string>): Mechanic[] {
  const pulls = a.pulls.filter(p => p.boss === b.boss);
  const rows = a.rows.filter(r => r.boss === b.boss);
  const teams = [...new Set(pulls.map(p => p.team))];
  const byPull: Record<string, typeof rows> = {};
  rows.forEach(r => { (byPull[r.pullKey] = byPull[r.pullKey] || []).push(r); });
  const tankOnly = new Set(b.abilities.filter(x => x.kind === 'Tank').map(x => x.name));
  const killers = b.deathCauses.filter(c => c.count >= 2 && !NEVER_AVOIDABLE.has(c.cause) && !tankOnly.has(c.cause) && !/not logged/i.test(c.cause)).map(c => c.cause);
  const names = [...new Set([...avoid, ...killers])].filter(n => b.abilities.some(x => x.name === n) || killers.includes(n));
  const firstCast = (n: string) => b.casts.find(c => c.name === n)?.firstAt ?? null;

  return names.map(name => {
    const kind: Mechanic['kind'] = avoid.has(name) ? 'dodge' : 'survive';
    // the shortest pull in which it touched anyone: shorter pulls may never have reached it
    const touched = pulls.filter(p => (byPull[p.key] || []).some(r => r.taken[name]) || p.deaths.some(d => d.cause === name));
    const reachAt = firstCast(name) ?? (touched.length ? Math.min(...touched.map(p => p.dur)) * 0.5 : Infinity);
    // an ability that picks targets hits the same few players every pull: with three or more pulls to go on, the fewest ever hit is that floor
    const counts = pulls.filter(p => p.dur >= reachAt || (byPull[p.key] || []).some(r => r.taken[name])).map(p => (byPull[p.key] || []).filter(r => r.role !== 'Tank' && r.taken[name]).length);
    const floor = kind === 'dodge' && counts.length >= 3 ? Math.min(...counts) : 0;
    const mt: MechTeam[] = teams.map(team => {
      const ps: MechPull[] = pulls.filter(p => p.team === team).sort((x, y) => x.pull - y.pull).map(p => {
        const rs = (byPull[p.key] || []).filter(r => r.role !== 'Tank');
        const hit = rs.filter(r => r.taken[name]).map(r => ({ key: `${r.team}|${r.player}`, member: r.member, cls: r.cls, dmg: r.taken[name] })).sort((x, y) => y.dmg - x.dmg);
        const deaths = p.deaths.filter(d => d.cause === name).map(d => d.member);
        const present = Math.max(1, rs.length), extra = Math.max(0, hit.length - floor), share = extra / present;
        const seenCast = !!p.bossCasts[name]?.length;
        let verdict: Verdict;
        if (!hit.length && !deaths.length && !seenCast && p.dur < reachAt) verdict = 'unseen';
        else if (kind === 'survive') verdict = deaths.length === 0 ? 'perfect' : deaths.length === 1 ? 'slipped' : 'failed';
        else verdict = deaths.length >= 2 || share > 0.3 ? 'failed' : deaths.length === 1 || share > 0.1 ? 'slipped' : extra ? 'clean' : 'perfect';
        return { pullKey: p.key, pull: p.pull, kill: p.kill, dur: p.dur, present, verdict, hit, damage: sum(hit.map(h => h.dmg)), deaths };
      });
      const seen = ps.filter(p => p.verdict !== 'unseen');
      const killPull = [...ps].reverse().find(p => p.kill);
      return {
        team, pulls: ps, seen: seen.length, perfect: seen.filter(p => p.verdict === 'perfect').length, failed: seen.filter(p => p.verdict === 'failed').length,
        hitPerPull: seen.length ? sum(seen.map(p => p.hit.length)) / seen.length : 0, deaths: sum(ps.map(p => p.deaths.length)),
        onKill: killPull ? killPull.verdict : null,
      };
    });
    return { name, kind, floor, teams: mt, damage: b.abilities.find(x => x.name === name)?.damage || 0 };
  }).filter(m => m.teams.some(t => t.seen > 0)).sort((x, y) => sum(y.teams.map(t => t.deaths)) - sum(x.teams.map(t => t.deaths)) || y.damage - x.damage);
}
