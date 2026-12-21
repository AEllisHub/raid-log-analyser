/**
 * Rotation checks, in the spirit of WoWAnalyzer, worked out only from the logs:
 *  - DoT and maintained-debuff uptime per player on each boss kill (who applied what, from the debuff events);
 *  - how often each damage cooldown was pressed.
 * Nothing here assumes a rotation. Which debuffs count as "something you keep up" is learnt from the logs
 * (it deals damage, it is applied by a cast, and one application lasts 8 seconds or more), and every
 * comparison is against the best player of the same spec in the same logs.
 */
import type { RawReport } from '../api/fetchReport';
import { CLEAVE_ONLY, COOLDOWNS, DUTY, MULTI_TARGET_SHARE, NOT_A_DOT } from '../config/game';
import type { Row } from './types';
import { mean, median, topKey } from './util';

/** Share of the raid's damage in a fight that went to anything other than the most-damaged enemy. */
export function addShareOf(f: any): number | undefined {
  const by: Record<string, number> = {};
  for (const e of f.damage?.entries || []) for (const t of e.targets || []) by[t.name] = (by[t.name] || 0) + (t.total || 0);
  const v = Object.values(by), tot = v.reduce((a, b) => a + b, 0);
  return v.length && tot > 0 ? Math.round((1 - Math.max(...v) / tot) * 1000) / 1000 : undefined;
}

export interface DotStat { ability: string; icon?: string; uptime: number; kills: number; ofKills: number; peer?: { member: string; uptime: number } }
export interface CdStat { ability: string; kills: number; ofKills: number; uses: number; peer?: { member: string; kills: number; ofKills: number } }
export interface RotationNote { tone: 'good' | 'improve' | 'watch'; fact: string; next?: string }
export interface Rotation { dots: DotStat[]; cds: CdStat[]; notes: RotationNote[] }

interface Rep { raw: RawReport; fights: RawReport['fights']; index: number; id2name: Record<number, string> }
const ON = new Set(['applydebuff', 'refreshdebuff', 'applydebuffstack']);
const pct = (x: number) => `${Math.round(100 * x)}%`;
/** Overlapping intervals joined up, in time order. */
export function union(list: [number, number][]): [number, number][] {
  const out: [number, number][] = [];
  [...list].filter(([s, e]) => e > s).sort((a, b) => a[0] - b[0]).forEach(([s, e]) => { const l = out[out.length - 1]; if (l && s <= l[1]) l[1] = Math.max(l[1], e); else out.push([s, e]); });
  return out;
}

/** Returns player key (`${team}|${character}`) -> rotation, and whether any log had the data. */
export function rotationByPlayer(reps: Rep[], rows: Row[], nick: (p: string) => string): { by: Record<string, Rotation>; hasData: boolean; bands: { row: Row; ability: string; list: number[] }[]; isDot: (cls: string, ability: string) => boolean } {
  const rowOf: Record<string, Row> = {};
  rows.forEach(r => { if (r.kill) rowOf[`${r.report}|${r.fightId}|${r.player}`] = r; });
  // per player key -> ability -> uptimes on the kills where they applied it
  const up: Record<string, Record<string, number[]>> = {};
  const kills: Record<string, number> = {}, spec: Record<string, string> = {}, cls: Record<string, string> = {}, dpsRole: Record<string, boolean> = {};
  const specN: Record<string, Record<string, number>> = {}, roleN: Record<string, Record<string, number>> = {};
  const cdUse: Record<string, Record<string, { kills: number; uses: number }>> = {};
  // class|ability -> evidence that it is a DoT someone maintains
  const ev: Record<string, { ticks: boolean; cast: boolean; bands: number[]; perCast: number[]; icon?: string }> = {};
  let hasData = false;
  const rawBands: { row: Row; ability: string; list: number[] }[] = [];

  reps.forEach(r => r.fights.filter(f => f.kill && f.playerDebuffs).forEach(f => {
    hasData = true;
    const present = Object.values(r.id2name).filter(n => rowOf[`${r.index}|${f.id}|${n}`]);
    const ticks: Record<string, Set<string>> = {}, casts: Record<string, Record<string, number>> = {};
    f.damage.entries.forEach(e => { ticks[e.name] = new Set((e.abilities || []).map(a => a.name)); });
    (f.casts || []).forEach((c: any) => { const n = r.id2name[c.sourceID], a = c.ability?.name; if (n && a && c.type === 'cast') { (casts[n] = casts[n] || {})[a] = (casts[n][a] || 0) + 1; } });
    present.forEach(n => {
      const row = rowOf[`${r.index}|${f.id}|${n}`], k = `${row.team}|${n}`;
      kills[k] = (kills[k] || 0) + 1; cls[k] = row.cls;
      (specN[k] = specN[k] || {})[row.spec] = (specN[k][row.spec] || 0) + 1; (roleN[k] = roleN[k] || {})[row.role] = (roleN[k][row.role] || 0) + 1;
      if (row.role === 'Melee' || row.role === 'Ranged') (COOLDOWNS[row.cls] || []).forEach(a => { if (CLEAVE_ONLY.has(a) && !((addShareOf(f) ?? 0) >= MULTI_TARGET_SHARE)) return; const c = casts[n]?.[a] || 0; if (c) { const u = ((cdUse[k] = cdUse[k] || {})[a] = cdUse[k][a] || { kills: 0, uses: 0 }); u.kills++; u.uses += c; } });
    });
    // intervals per source|ability|target
    const open: Record<string, number> = {}, iv: Record<string, [number, number][]> = {};
    [...f.playerDebuffs!].sort((a, b) => a.timestamp - b.timestamp).forEach((e: any) => {
      const n = r.id2name[e.sourceID], a = e.ability?.name;
      if (!n || !a) return;
      const key = `${n}\t${a}\t${e.targetID}:${e.targetInstance || 0}`;
      if (ON.has(e.type)) { if (open[key] === undefined) open[key] = e.timestamp; }
      else if (e.type === 'removedebuff') { (iv[key] = iv[key] || []).push([open[key] ?? f.start_time, e.timestamp]); delete open[key]; }
      const row = rowOf[`${r.index}|${f.id}|${n}`];
      if (row) { const x = (ev[`${row.cls}|${a}`] = ev[`${row.cls}|${a}`] || { ticks: false, cast: false, bands: [], perCast: [] }); if (e.ability.abilityIcon) x.icon = e.ability.abilityIcon; }
    });
    Object.keys(open).forEach(key => { (iv[key] = iv[key] || []).push([open[key], f.end_time]); });
    const best: Record<string, number> = {}, total: Record<string, number> = {}, castN: Record<string, number> = {};
    // every target counts: a player sent to the adds, or a boss that changes body mid-fight, still had the DoT working
    const perAb: Record<string, [number, number][]> = {};
    Object.entries(iv).forEach(([key, list]) => {
      const [n, a] = key.split('\t');
      const row = rowOf[`${r.index}|${f.id}|${n}`];
      if (!row) return;
      const x = ev[`${row.cls}|${a}`];
      list.forEach(([s, e]) => { if (e < f.end_time - 500) x.bands.push(e - s); });   // a band cut off by the kill says nothing about its length
      (perAb[`${n}\t${a}`] = perAb[`${n}\t${a}`] || []).push(...list);
    });
    Object.entries(perAb).forEach(([key, list]) => {
      const [n, a] = key.split('\t');
      const row = rowOf[`${r.index}|${f.id}|${n}`];
      const x = ev[`${row.cls}|${a}`];
      const aliveEnd = row.deathS !== null && row.deathS !== undefined ? f.start_time + row.deathS * 1000 : f.end_time;
      const span = aliveEnd - f.start_time;
      if (ticks[n]?.has(a)) x.ticks = true;
      if (casts[n]?.[a]) x.cast = true;
      const merged = union(list.map(([s, e]) => [Math.max(s, f.start_time), Math.min(e, f.end_time)] as [number, number]));
      rawBands.push({ row, ability: a, list: merged.flatMap(([s, e]) => [Math.round((s - f.start_time) / 100), Math.round((e - f.start_time) / 100)]) });
      if (span < 20000) return;
      const covered = merged.reduce((t, [s, e]) => t + Math.max(0, Math.min(e, aliveEnd) - s), 0);
      const k2 = `${row.team}|${n}\t${a}`;
      total[k2] = covered; castN[k2] = casts[n]?.[a] || 0;
      best[k2] = Math.min(1, covered / span);
    });
    Object.entries(best).forEach(([k2, u]) => {
      const [k, a] = k2.split('\t');
      ((up[k] = up[k] || {})[a] = up[k][a] || []).push(u);
      // how long one cast keeps it on the boss: a real DoT lasts many seconds per cast, a spammed nuke with a side effect doesn't
      if (castN[k2]) ev[`${cls[k]}|${a}`]?.perCast.push(total[k2] / castN[k2]);
    });
  }));

  const isDot = (c: string, a: string) => { const x = ev[`${c}|${a}`]; return !!x && x.ticks && x.cast && !DUTY.has(a) && !NOT_A_DOT.has(a) && (median(x.bands) ?? 0) >= 8000 && (median(x.perCast) ?? 0) >= 8000; };
  const by: Record<string, Rotation> = {};
  const keys = Object.keys(kills);
  // the spec and role a player had on most kills (the icon can flip on a single fight)
  keys.forEach(k => { spec[k] = topKey(specN[k]) || ''; const r = topKey(roleN[k]); dpsRole[k] = r === 'Melee' || r === 'Ranged'; });
  const dotsOf = (k: string): DotStat[] => Object.entries(up[k] || {}).filter(([a, us]) => isDot(cls[k], a) && us.length >= 1 && (us.length >= 2 || us.length >= kills[k] * 0.3))
    .map(([a, us]) => ({ ability: a, icon: ev[`${cls[k]}|${a}`]?.icon, uptime: mean(us)!, kills: us.length, ofKills: kills[k] }));
  const all: Record<string, DotStat[]> = {};
  keys.forEach(k => { all[k] = dotsOf(k); });
  const name = (k: string) => nick(k.slice(k.indexOf('|') + 1));
  /** Best average uptime anyone of the same spec managed with regular use: under 50% means nobody treats it as something to keep up. */
  const classBest = (c: string, a: string) => Math.max(0, ...keys.filter(o => spec[o] === c).map(o => { const d = all[o].find(x => x.ability === a); return d && d.kills >= Math.max(2, d.ofKills * 0.5) ? d.uptime : 0; }));

  keys.forEach(k => {
    const peers = keys.filter(o => o !== k && spec[o] === spec[k]);
    const notes: RotationNote[] = [];
    const dots = all[k].filter(d => d.uptime >= 0.3 || classBest(spec[k], d.ability) >= 0.6).map(d => {
      let peer: DotStat['peer'];
      peers.forEach(o => { const pd = all[o].find(x => x.ability === d.ability); if (pd && pd.kills >= Math.max(2, pd.ofKills * 0.5) && (!peer || pd.uptime > peer.uptime)) peer = { member: name(o), uptime: pd.uptime }; });
      return { ...d, peer };
    }).sort((a, b) => b.kills - a.kills || b.uptime - a.uptime);
    dots.forEach(d => {
      const most = d.kills >= d.ofKills * 0.5;
      if (most && d.uptime >= 0.85) notes.push({ tone: 'good', fact: `Kept ${d.ability} up ${pct(d.uptime)} of the time on kills.` });
      else if (most && d.peer && d.peer.uptime >= 0.6 && d.uptime < d.peer.uptime - 0.15)
        notes.push({ tone: 'improve', fact: `${d.ability} was up ${pct(d.uptime)} of the time on kills (${d.peer.member}, same spec, kept it up ${pct(d.peer.uptime)}).`, next: 'Refresh it just as it runs out. Every gap is damage that never happens.' });
      else if (most && dpsRole[k] && !d.peer && d.uptime >= 0.3 && d.uptime < 0.7)
        notes.push({ tone: 'watch', fact: `${d.ability} was up ${pct(d.uptime)} of the time on kills.`, next: 'If it is meant to stay up for this spec, refresh it just as it runs out.' });
    });
    // something the best player of the spec keeps up that this player barely used
    if (dpsRole[k]) peers.forEach(o => all[o].forEach(pd => {
      if (pd.kills < pd.ofKills * 0.8 || pd.uptime < 0.6 || pd.ofKills < 2) return;
      const mine = (up[k] || {})[pd.ability]?.length || 0;
      if (mine <= kills[k] * 0.2 && kills[k] >= 2 && !notes.some(n => n.fact.includes(pd.ability)))
        notes.push({ tone: 'watch', fact: `${pd.ability} was hardly used (${name(o)}, same spec, kept it up ${pct(pd.uptime)} on kills).`, next: 'Worth checking whether it belongs in the rotation for this spec and build.' });
    }));
    const cds: CdStat[] = Object.entries(cdUse[k] || {}).map(([a, u]) => {
      let peer: CdStat['peer'];
      keys.forEach(o => { const pu = cdUse[o]?.[a]; if (o !== k && spec[o] === spec[k] && pu && kills[o] >= 3 && (!peer || pu.kills / kills[o] > peer.kills / peer.ofKills)) peer = { member: name(o), kills: pu.kills, ofKills: kills[o] }; });
      return { ability: a, kills: u.kills, ofKills: kills[k], uses: u.uses, peer };
    }).sort((a, b) => b.kills - a.kills);
    cds.forEach(c => {
      if (CLEAVE_ONLY.has(c.ability)) return;   // how often it fits depends on the fight, not the player
      const rate = c.kills / c.ofKills;
      if (c.ofKills >= 3 && rate >= 0.9) notes.push({ tone: 'good', fact: `Used ${c.ability} on ${c.kills} of ${c.ofKills} kills.` });
      else if (c.ofKills >= 3 && rate <= 0.6 && c.peer && c.peer.kills / c.peer.ofKills >= 0.75)
        notes.push({ tone: 'improve', fact: `Used ${c.ability} on ${c.kills} of ${c.ofKills} kills (${c.peer.member}, same spec: ${c.peer.kills} of ${c.peer.ofKills}).`, next: 'It is ready for most boss kills: press it early, then again whenever it comes back.' });
    });
    if (dots.length || cds.length || notes.length) by[k] = { dots, cds, notes };
  });
  return { by, hasData, bands: rawBands.filter(b => isDot(b.row.cls, b.ability)), isDot };
}
