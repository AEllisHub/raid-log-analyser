/**
 * One player's breakdown of one boss kill, in the style of xivanalysis and WoWAnalyzer:
 * a checklist of the basics with a score each, suggestions ranked by how much they matter,
 * and the data for a cast timeline. Everything comes from the saved night (no extra look-ups),
 * and every comparison is with the best player of the same spec on the same boss.
 */
import { COOLDOWNS, DUTY } from '../config/game';
import { avoidableOf } from './avoidable';
import type { Analysis, HealerKill, PlayerSummary, Pull, Row } from './types';
import { median, mmss } from './util';

export type Severity = 'major' | 'medium' | 'minor';
export interface RuleItem { label: string; icon?: string; value: number; text: string; na?: boolean }
export interface Rule { id: string; name: string; why: string; value: number; target: number; items: RuleItem[] }
export interface Suggestion { severity: Severity; icon?: string; what: string; why: string }
export interface Lane { ability: string; icon?: string; times: number[] }
export interface DotLane { ability: string; icon?: string; bands: [number, number][]; uptime: number }
export interface KillReview {
  row: Row; pull?: Pull; dur: number; alive: number; dps: boolean;
  peer?: { member: string; row: Row };
  top: boolean;
  /** 0..100: how close each checklist line came to its target, averaged. Null when the attempt was too short or has no cast data. */
  score: number | null;
  hasCasts: boolean;
  rules: Rule[]; suggestions: Suggestion[];
  cds: Lane[]; lanes: Lane[]; dots: DotLane[]; gaps: [number, number][]; boss: Lane[];
  castsPerMin: number; avoidable: number; avoidableMedian: number; healer?: HealerKill;
}

/** Things that show up as casts but say nothing about a rotation. */
const NOT_ROTATION = /^(Auto Shot|Shoot|Attack|Blessed Water|Boiling Water|Trail Snack|Restore Mana|Replenish Mana|Healthstone|Battle Stance|Berserker Stance|Defensive Stance|Cat Form|Bear Form|Dire Bear Form|Maelstrom Ready!|Analyzing Weaknesses|.* Potion|.* Rune|Bandage.*|Totemic Call|Sprint|Vanish|Life Tap|Bloodrage|Feign Death)$/;
const AUTO = new Set(['Auto Shot', 'Shoot', 'Attack']);
const RACIAL = new Set(['Blood Fury', 'Berserking']);

const pc = (x: number) => `${Math.round(100 * x)}%`;
const perMin = (n: number, s: number) => (s > 0 ? (n * 60) / s : 0);

/** Row.casts -> ability -> times in seconds. */
export function castTimes(a: Analysis, r: Row): Record<string, number[]> {
  const out: Record<string, number[]> = {};
  const c = r.casts || [], names = a.abil || [];
  for (let i = 0; i + 1 < c.length; i += 2) { const n = names[c[i + 1]]; if (n) (out[n] = out[n] || []).push(c[i] / 10); }
  return out;
}
const bandsOf = (flat: number[]): [number, number][] => { const o: [number, number][] = []; for (let i = 0; i + 1 < flat.length; i += 2) o.push([flat[i] / 10, flat[i + 1] / 10]); return o; };
const cover = (bands: [number, number][], end: number) => (end > 0 ? Math.min(1, bands.reduce((t, [s, e]) => t + Math.max(0, Math.min(e, end) - s), 0) / end) : 0);

export function reviewKill(a: Analysis, p: PlayerSummary, row: Row, sets: Record<string, Set<string>>): KillReview {
  const pull = a.pulls.find(x => x.key === row.pullKey);
  const dur = row.dur, alive = (row.died || row.wiped) && row.deathS !== null && row.deathS !== undefined ? Math.min(dur, row.deathS) : dur;
  const dps = row.role === 'Melee' || row.role === 'Ranged';
  const mine = castTimes(a, row);
  const count = (m: Record<string, number[]>, n: string) => m[n]?.length || 0;
  const rules: Rule[] = [], sug: Suggestion[] = [];
  const icon = (n: string) => a.icons[n];

  // ---- who to compare with: the best of the same spec on this boss, either team
  const others = a.rows.filter(r => r.kill && r.boss === row.boss && r.spec === row.spec && r.role === row.role && r.casts && !(r.team === row.team && r.player === row.player) && !r.died);
  const best = [...others].sort((x, y) => (dps ? y.dps - x.dps : y.hps - x.hps))[0];
  const hasCasts = !!row.casts?.length;
  const ahead = best && hasCasts && (dps ? !row.kill || best.dps > row.dps : false);
  const peer = ahead ? { member: best.member, row: best } : undefined;
  const top = dps && row.kill && hasCasts && !!best && !ahead;
  const theirs = peer ? castTimes(a, peer.row) : {};
  const peerAlive = peer ? peer.row.dur : 0;

  // ---- always be casting
  const allTimes = Object.entries(mine).filter(([n]) => !AUTO.has(n)).flatMap(([, t]) => t).sort((x, y) => x - y);
  const minGap = row.role === 'Melee' ? 10 : 6;
  const gaps: [number, number][] = [];
  if (dps && allTimes.length >= 5) {
    let prev = allTimes[0];   // waiting for the tank at the pull isn't a pause
    [...allTimes.filter(t => t <= alive), alive].forEach(t => { if (t - prev >= minGap) gaps.push([prev, t]); prev = t; });
  }
  if (dps) {
    const longest = [...gaps].sort((x, y) => (y[1] - y[0]) - (x[1] - x[0])).slice(0, 3);
    rules.push({
      id: 'abc', name: 'Always be casting', target: 0.9, value: row.active,
      why: 'Every second without a cast or a swing is damage lost. Warcraft Logs counts the share of the time alive that something was being done.',
      items: [{ label: 'Active time', value: row.active, text: pc(row.active) },
        ...longest.map(g => ({ label: `Pause at ${mmss(g[0])}`, value: 0, text: `${Math.round(g[1] - g[0])}s with nothing pressed`, na: true }))],
    });
    if (row.active < 0.92) sug.push({
      severity: row.active < 0.75 ? 'major' : row.active < 0.85 ? 'medium' : 'minor',
      what: 'Keep something casting the whole fight',
      why: `Active for ${pc(row.active)} of the time alive.${longest.length ? ` Longest pauses: ${longest.map(g => `${mmss(g[0])} (${Math.round(g[1] - g[0])}s)`).join(', ')}.` : ''} If a mechanic forces movement, instant casts and DoT refreshes keep the damage going.`,
    });
  }

  // ---- DoTs
  const dots: DotLane[] = Object.entries(dps ? row.dotBands || {} : {}).map(([n, flat]) => { const b = bandsOf(flat); return { ability: n, icon: icon(n), bands: b, uptime: cover(b, alive) }; }).sort((x, y) => y.uptime - x.uptime);
  const nightDots = p.rotation?.dots || [];
  // a DoT they normally keep up that never went on this fight
  if (hasCasts && dps) nightDots.forEach(d => { if (d.kills >= d.ofKills * 0.5 && !dots.some(x => x.ability === d.ability)) dots.push({ ability: d.ability, icon: d.icon || icon(d.ability), bands: [], uptime: 0 }); });
  if (dots.length) {
    rules.push({
      id: 'dots', name: 'Keep your DoTs up', target: 0.85, value: dots.reduce((t, d) => t + d.uptime, 0) / dots.length,
      why: 'A damage-over-time effect only pays while it is on the boss. The score is the share of the time alive it was ticking on an enemy.',
      items: dots.map(d => ({ label: d.ability, icon: d.icon, value: d.uptime, text: pc(d.uptime) })),
    });
    dots.forEach(d => {
      const pb = peer?.row.dotBands?.[d.ability];
      const benchKill = pb ? cover(bandsOf(pb), peerAlive) : null;
      const night = nightDots.find(x => x.ability === d.ability)?.peer;
      const bench = benchKill ?? night?.uptime ?? null, who = benchKill !== null ? peer!.member : night?.member;
      if (bench === null || bench < 0.6 || d.uptime >= bench - 0.1 || d.uptime >= 0.9) return;
      const gap = bench - d.uptime;
      sug.push({ severity: gap >= 0.3 ? 'major' : gap >= 0.15 ? 'medium' : 'minor', icon: d.icon, what: `Keep ${d.ability} up for longer`,
        why: `It was ticking ${pc(d.uptime)} of the time. ${who}, same spec, kept it up ${pc(bench)}${benchKill !== null ? ' on this boss' : ' on kills'}. Refresh it just as it runs out.` });
    });
  }

  // ---- cooldowns
  const cds: Lane[] = [];
  if (dps && hasCasts) {
    const known = COOLDOWNS[row.cls] || [];
    const regular = (n: string) => a.players.some(o => o.key !== p.key && o.spec === p.spec && (o.rotation?.cds || []).some(c => c.ability === n && c.ofKills >= 3 && c.kills / c.ofKills >= 0.75));
    // only cooldowns this player pressed at least once this night count: racials and talents differ from player to player
    const has = new Set((p.rotation?.cds || []).map(c => c.ability));
    Object.keys(mine).forEach(n => has.add(n));
    const items: RuleItem[] = []; let used = 0, could = 0;
    known.forEach(n => {
      const u = count(mine, n), gap = a.cdGap?.[n];
      if (u) cds.push({ ability: n, icon: icon(n), times: mine[n] });
      if (!has.has(n)) {
        if (!RACIAL.has(n) && regular(n) && row.kill) sug.push({ severity: 'minor', icon: icon(n), what: `${n} wasn't used all night`, why: `Others playing ${p.spec} press it on most kills. Worth checking whether your build has it.` });
        return;
      }
      if (!u && !gap && !(p.rotation?.cds || []).some(c => c.ability === n && c.kills / c.ofKills >= 0.75)) return;   // a long cooldown that can't be pressed every fight
      const possible = Math.max(u, gap ? 1 + Math.floor(Math.max(0, alive - 20) / gap) : 1);
      used += u; could += possible;
      items.push({ label: n, icon: icon(n), value: Math.min(1, u / possible), text: `${u} of ${possible}${gap ? ` · ${gap >= 60 ? `${Math.round(gap / 60)} min` : `${gap}s`} cooldown` : ''}${u ? ` · first at ${mmss(mine[n][0])}` : ''}` });
      if (u < possible) {
        const pu = count(theirs, n);
        sug.push({ severity: u === 0 ? (possible >= 2 ? 'major' : 'medium') : 'minor', icon: icon(n), what: u === 0 ? `Use ${n}` : `Fit in another ${n}`,
          why: `Used ${u} of a possible ${possible} in ${mmss(alive)}${gap ? ` (it comes back every ${gap >= 60 ? `${Math.round(gap / 60)} min` : `${gap}s`})` : ''}.${peer && pu > u ? ` ${peer.member} used it ${pu} time${pu === 1 ? '' : 's'} on this boss.` : ''} Press it early so it comes back before the fight ends.` });
      } else if (u && gap && mine[n][0] > 30 && alive - mine[n][0] > 60 && possible > 1 + Math.floor(Math.max(0, alive - mine[n][0] - 20) / gap) + (u - 1)) {
        sug.push({ severity: 'minor', icon: icon(n), what: `Press ${n} earlier`, why: `First used at ${mmss(mine[n][0])}. Starting it in the opening seconds leaves room for one more before the kill.` });
      }
    });
    if (items.length) rules.push({ id: 'cds', name: 'Use your cooldowns', target: 1, value: could ? used / could : 1, items,
      why: 'A cooldown left unpressed is damage that never comes back. How many uses fit is worked out from how long each one takes to return in these logs.' });
  }

  // ---- how often each button was pressed, against the best of the spec
  if (dps && peer && alive >= 30) {
    const skip = new Set([...(COOLDOWNS[row.cls] || []), ...dots.map(d => d.ability)]);
    const picks = Object.entries(theirs).filter(([n, t]) => t.length >= 4 && perMin(t.length, peerAlive) >= 1.5 && !NOT_ROTATION.test(n) && !skip.has(n) && !DUTY.has(n))
      .map(([n, t]) => ({ n, theirs: perMin(t.length, peerAlive), mine: perMin(count(mine, n), alive), raw: count(mine, n) }))
      .filter(x => x.mine < 0.6 * x.theirs).sort((x, y) => (y.theirs - y.mine) - (x.theirs - x.mine)).slice(0, 2);
    picks.filter(x => x.raw > 0).forEach(x => sug.push(x.raw === 0
      ? { severity: 'minor', icon: icon(x.n), what: `${x.n} wasn't used`, why: `${peer.member}, the best ${p.spec} on this boss, pressed it ${x.theirs.toFixed(1)} times a minute. Worth checking it fits your build.` }
      : { severity: x.mine < 0.4 * x.theirs ? 'medium' : 'minor', icon: icon(x.n), what: `Use ${x.n} more often`, why: `${x.raw} casts (${x.mine.toFixed(1)} a minute). ${peer.member}, the best ${p.spec} on this boss, managed ${x.theirs.toFixed(1)} a minute.` }));
  }

  // ---- prepared
  {
    const items: RuleItem[] = [];
    const add = (label: string, have: string, expected: boolean, unknown = false) => { if (expected) items.push({ label, value: have ? 1 : 0, text: have || (unknown ? "can't tell from this log" : 'missing'), na: !have && unknown }); };
    add('Flask', row.flask, row.cls !== 'Hunter', !!p.flaskUnknown || !!a.reports[row.report]?.flaskBlind);
    add('Elixir', row.battle || row.guardian, row.role !== 'Healer');
    add('Food', row.food, true);
    add('Weapon oil or stone', row.weapon, p.weaponPct !== null);
    const counted = items.filter(i => !i.na);
    if (counted.length) {
      rules.push({ id: 'prep', name: 'Come prepared', target: 1, value: counted.reduce((t, i) => t + i.value, 0) / counted.length, items,
        why: 'Flask, elixir, food and a weapon buff are free throughput before the pull even starts.' });
      const miss = counted.filter(i => !i.value).map(i => i.label.toLowerCase());
      if (miss.length) sug.push({ severity: miss.length >= 2 ? 'medium' : 'minor', what: 'Top up consumables before the pull', why: `Not seen on this pull: ${miss.join(', ')}.` });
    }
  }

  // ---- stay alive
  {
    const d0 = pull?.deaths.find(x => x.player === row.player);
    const d = d0 && /not logged/i.test(d0.cause || '') ? { ...d0, cause: '' } : d0;
    const counted = row.died && !row.wiped;
    const v = counted && dur ? alive / dur : 1;
    rules.push({ id: 'alive', name: 'Stay alive', target: 1, value: v, why: 'Nothing costs more than the part of the fight spent dead. Going down once a wipe is already under way is not counted.',
      items: [{ label: counted ? `Died at ${mmss(alive)}${d?.cause ? ` to ${d.cause}` : ''}` : row.wiped ? 'Went down with the wipe (not counted)' : row.kill ? 'Alive for the whole kill' : 'Alive until the wipe', value: v, text: counted ? `${pc(1 - alive / dur)} of the attempt missed` : '100%' }] });
    if (counted && dur - alive > 5) sug.push({ severity: (dur - alive) / dur >= 0.25 ? 'major' : 'medium', icon: d?.cause ? icon(d.cause) : undefined, what: 'Survive the whole fight',
      why: `Died at ${mmss(alive)}${d?.cause ? ` to ${d.cause}` : ''} and missed the last ${pc(1 - alive / dur)} of the ${row.kill ? 'kill' : 'attempt, before the wipe began'}.` });
  }

  // ---- avoidable damage
  const avoidable = avoidableOf(row, sets);
  const same = a.rows.filter(r => r.pullKey === row.pullKey && r.role !== 'Tank').map(r => avoidableOf(r, sets));
  const avoidableMedian = median(same) || 0;
  if (row.role !== 'Tank' && avoidable > 1000 && avoidable > avoidableMedian * 1.5) {
    const names = Object.keys(row.taken).filter(n => sets[row.boss]?.has(n)).sort((x, y) => row.taken[y] - row.taken[x]).slice(0, 3);
    sug.push({ severity: avoidable > avoidableMedian * 3 && avoidable > 2500 ? 'medium' : 'minor', icon: icon(names[0]), what: 'Take less avoidable damage',
      why: `Took ${Math.round(avoidable).toLocaleString('en-GB')} from ${names.join(', ')}. The middle of the raid on this pull took ${Math.round(avoidableMedian).toLocaleString('en-GB')}.` });
  }

  // ---- healers: mana
  const healer = a.healers.find(h => h.pullKey === row.pullKey && h.player === row.player && h.team === row.team);
  if (healer) {
    if (healer.oom >= 20) sug.push({ severity: healer.oom >= 45 ? 'major' : 'medium', what: 'Stretch your mana to the end', why: `Out of mana for ${Math.round(healer.oom)}s of this kill. Mana potions ${healer.pots}, runes ${healer.runes}. Use them early so they come back, and lean on cheaper heals when the raid is stable.` });
    else if (healer.end !== null && healer.end >= 0.4 && healer.died === null) sug.push({ severity: 'minor', what: 'There was mana to spare', why: `${pc(healer.end)} mana left as the boss died. That is room for bigger heals or some damage in quiet moments.` });
    if (healer.overheal >= 0.55 && healer.topSpell) sug.push({ severity: 'minor', icon: icon(healer.topSpell), what: 'Trim the overhealing', why: `${pc(healer.overheal)} of the healing landed on full health bars, most of it from ${healer.topSpell}.` });
  }

  // ---- lanes for the timeline
  const cdSet = new Set(cds.map(c => c.ability)), dotSet = new Set(dots.map(d => d.ability));
  const lanes: Lane[] = Object.entries(mine).filter(([n]) => !AUTO.has(n) && !cdSet.has(n)).sort((x, y) => y[1].length - x[1].length).slice(0, 9)
    .map(([n, t]) => ({ ability: n, icon: icon(n), times: t }));
  // DoT casts sit with their bands, so drop a lane that only repeats one
  const boss: Lane[] = Object.entries(pull?.bossCasts || {}).filter(([, t]) => t.length >= 1).sort((x, y) => y[1].length - x[1].length).slice(0, 4).map(([n, t]) => ({ ability: n, icon: icon(n), times: t }));
  const order: Record<Severity, number> = { major: 0, medium: 1, minor: 2 };
  sug.sort((x, y) => order[x.severity] - order[y.severity]);
  void dotSet;
  const score = dur >= 30 && rules.length ? Math.round(100 * rules.reduce((t, r) => t + Math.min(1, r.target ? r.value / r.target : 1), 0) / rules.length) : null;
  return { row, pull, dur, alive, dps, peer, top, score, hasCasts, rules, suggestions: sug, cds, lanes, dots, gaps, boss, castsPerMin: perMin(allTimes.length, alive), avoidable, avoidableMedian, healer };
}
