/**
 * One player's breakdown of one boss kill, in the style of xivanalysis and WoWAnalyzer:
 * a checklist of the basics with a score each, suggestions ranked by how much they matter,
 * and the data for a cast timeline. Everything comes from the saved night (no extra look-ups),
 * and every comparison is with the best player of the same spec on the same boss.
 */
import { POTION_CD, POT_LABEL, SHARED, potionsOf, type PotStats, type PotUse } from './potions';
import { CLEAVE_ONLY, COOLDOWNS, CORE_ABILITIES, DUTY, MULTI_TARGET_SHARE, NOT_A_COOLDOWN } from '../config/game';
import { avoidableOf } from './avoidable';
import type { Analysis, HealerKill, PlayerSummary, Pull, Row } from './types';
import { median, mmss } from './util';

export type Severity = 'major' | 'medium' | 'minor';
export interface RuleItem { label: string; icon?: string; value: number; text: string; na?: boolean }
export interface Rule { id: string; name: string; why: string; value: number; target: number; items: RuleItem[]; /** Shown for reference: not part of the score. */ info?: boolean }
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
  /** Almost nothing was pressed (false pull or waiting): not scored. */
  idle?: boolean;
  cds: Lane[]; lanes: Lane[]; procs: Lane[]; pots: Lane[]; dots: DotLane[]; gaps: [number, number][]; boss: Lane[];
  castsPerMin: number; avoidable: number; avoidableMedian: number; healer?: HealerKill;
}

/** Things that show up as casts but say nothing about a rotation. */
const NOT_ROTATION = /^(Auto Shot|Shoot|Attack|Blessed Water|Boiling Water|Trail Snack|Restore Mana|Replenish Mana|Healthstone|Battle Stance|Berserker Stance|Defensive Stance|Cat Form|Bear Form|Dire Bear Form|Maelstrom Ready!|Missile Barrage|Heating Up|Clearcasting|Analyzing Weaknesses|.* Potion|.* Rune|Bandage.*|Totemic Call|Sprint|Vanish|Life Tap|Bloodrage|Feign Death)$/;
const AUTO = new Set(['Auto Shot', 'Shoot', 'Attack']);
const RACIAL = new Set(['Blood Fury', 'Berserking']);

/** Buttons that are right to press ahead of the core ability, or that don't share its global cooldown. */
/** Procs that the log records as a button press. They are shown with the procs, never as buttons. */
const PROC_CAST = /^(Missile Barrage|Maelstrom Ready!|Heating Up|Clearcasting)$/;
const NOT_A_DELAY = new Set(['Execute', 'Heroic Strike', 'Cleave', 'Bloodrage', 'Berserker Rage', 'Pummel', 'Shield Block', 'Taunt', 'Kick', 'Counterspell', 'Earth Shock']);

/** How long each core ability takes to come back, read from this night: the shortest gap anyone left between two uses. */
const coreGaps = new WeakMap<Analysis, Record<string, number>>();
function coreGapOf(a: Analysis): Record<string, number> {
  let out = coreGaps.get(a);
  if (out) return out;
  const names = new Set(Object.values(CORE_ABILITIES).flat()), gaps: Record<string, number[]> = {};
  a.rows.forEach(r => { if (!r.casts) return; Object.entries(castTimes(a, r)).forEach(([n, t]) => { if (!names.has(n)) return; for (let i = 1; i < t.length; i++) (gaps[n] = gaps[n] || []).push(t[i] - t[i - 1]); }); });
  out = {};
  for (const [n, g] of Object.entries(gaps)) { g.sort((x, y) => x - y); const m = g[Math.min(g.length - 1, 2)]; if (g.length >= 8 && m >= 3 && m <= 30) out[n] = Math.round(m * 2) / 2; }   // third-shortest: one odd log line can't set it
  coreGaps.set(a, out);
  return out;
}

/**
 * How long a cooldown takes to come back for this player: learnt from their own presses first, then from players of
 * the same spec. Never from another spec, because talents change it (a marksman's Rapid Fire is 3 minutes, a melee
 * hunter's is 5). Nights saved before this was tracked only hold one length per button, so they use that.
 */
/** Classes with no mana bar, for whom a mana potion is never the alternative to a damage potion. */
const NO_MANA = new Set(['Warrior', 'Rogue']);

export function cdLen(a: Analysis, playerKey: string, rowSpec: string, spec: string, ability: string): number | undefined {
  const g = a.cdGap || {};
  const bySpec = Object.keys(g).some(k => k.includes('\t'));
  return g[`${playerKey}\t${ability}`] ?? g[`${rowSpec}\t${ability}`] ?? g[`${spec}\t${ability}`] ?? (bySpec ? undefined : g[ability]);
}

/** Pulls of half a minute or more where the middle player pressed fewer than eight buttons a minute: a false pull, not an attempt. Needs five players in the pull to judge it. */
const idleSets = new WeakMap<Analysis, Set<string>>();
function idlePulls(a: Analysis): Set<string> {
  let out = idleSets.get(a);
  if (out) return out;
  const by: Record<string, number[]> = {};
  if (a.hasCasts) a.rows.forEach(r => { if (r.dur >= 30) (by[r.pullKey] ||= []).push(((r.casts?.length || 0) / 2) * 60 / r.dur); });
  out = new Set(Object.keys(by).filter(k => by[k].length >= 5 && by[k].some(n => n > 0) && (median(by[k]) ?? 0) < 8));   // a real attempt runs at 20 or more a minute
  idleSets.set(a, out);
  return out;
}

/**
 * Buttons that players of three or more classes pressed in this night. A class ability belongs to one class
 * (two at most), so these are boss mechanics (Emerald Weakness), items and racials: never rotation advice.
 */
const sharedBtns = new WeakMap<Analysis, Set<string>>();
function sharedButtons(a: Analysis): Set<string> {
  let out = sharedBtns.get(a);
  if (out) return out;
  const by: Record<string, Set<string>> = {};
  a.rows.forEach(r => { if (r.casts) Object.keys(castTimes(a, r)).forEach(n => (by[n] ||= new Set()).add(r.cls)); });
  out = new Set(Object.keys(by).filter(n => by[n].size >= 3));
  sharedBtns.set(a, out);
  return out;
}

/**
 * Long-cooldown buttons found in this night's logs, per class: ability -> seconds to come back (0 when nobody
 * pressed it twice in one fight). Only damage dealers' casts count, and only buttons that take 45 s or more.
 */
const seenCds = new WeakMap<Analysis, Record<string, Record<string, number>>>();
function seenCooldowns(a: Analysis): Record<string, Record<string, number>> {
  let out = seenCds.get(a);
  if (out) return out;
  const st: Record<string, { gaps: number[]; fights: number; casts: number }> = {};
  a.rows.forEach(r => {
    if (!r.casts || (r.role !== 'Melee' && r.role !== 'Ranged')) return;
    Object.entries(castTimes(a, r)).forEach(([n, t]) => {
      const x = (st[`${r.cls}\t${n}`] ||= { gaps: [], fights: 0, casts: 0 });
      x.fights++; x.casts += t.length;
      for (let i = 1; i < t.length; i++) x.gaps.push(t[i] - t[i - 1]);
    });
  });
  out = {};
  for (const [k, x] of Object.entries(st)) {
    const [cls, n] = k.split('\t');
    if (NOT_A_COOLDOWN.test(n) || NOT_ROTATION.test(n) || AUTO.has(n) || DUTY.has(n) || CLEAVE_ONLY.has(n) || (COOLDOWNS[cls] || []).includes(n)) continue;
    const min = x.gaps.length ? Math.min(...x.gaps) : 0;
    // pressed twice in a fight at least twice, never closer than 45 s; or only ever once a fight, in three fights or more
    const twice = x.gaps.length >= 2 && min >= 45, once = !x.gaps.length && x.fights >= 3;
    if ((twice || once) && x.casts / x.fights <= 3) (out[cls] ||= {})[n] = twice ? Math.round(min / 5) * 5 : 0;
  }
  seenCds.set(a, out);
  return out;
}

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
    // cleave cooldowns only make sense with a second target, so they are left out unless this fight clearly had one
    const multi = (pull?.addShare ?? 0) >= MULTI_TARGET_SHARE;
    const known = (COOLDOWNS[row.cls] || []).filter(n => multi || !CLEAVE_ONLY.has(n));
    const regular = (n: string) => a.players.some(o => o.key !== p.key && o.spec === p.spec && (o.rotation?.cds || []).some(c => c.ability === n && c.ofKills >= 3 && c.kills / c.ofKills >= 0.75));
    // only cooldowns this player pressed at least once this night count: racials and talents differ from player to player
    const has = new Set((p.rotation?.cds || []).map(c => c.ability));
    Object.keys(mine).forEach(n => has.add(n));
    const items: RuleItem[] = []; let used = 0, could = 0;
    known.forEach(n => {
      const u = count(mine, n), gap = cdLen(a, p.key, row.spec, p.spec, n);
      if (u) cds.push({ ability: n, icon: icon(n), times: mine[n] });
      if (!has.has(n)) {
        if (!RACIAL.has(n) && !CLEAVE_ONLY.has(n) && regular(n) && row.kill) sug.push({ severity: 'minor', icon: icon(n), what: `${n} wasn't used all night`, why: `Others playing ${p.spec} press it on most kills. Worth checking whether your build has it.` });
        return;
      }
      if (!u && !gap && !(p.rotation?.cds || []).some(c => c.ability === n && c.kills / c.ofKills >= 0.75)) return;   // a long cooldown that can't be pressed every fight
      if (CLEAVE_ONLY.has(n)) { items.push({ label: n, icon: icon(n), value: 1, text: `${u} use${u === 1 ? '' : 's'} · only pays while a second target is in reach, so it isn't scored`, na: true }); return; }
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
    // every other long-cooldown button this player pressed this night (talents, trinkets, Forever's own): shown, not scored
    const extra = seenCooldowns(a)[row.cls] || {};
    const pressed = new Set(a.rows.filter(r => r.team === row.team && r.player === row.player && r.casts).flatMap(r => Object.keys(castTimes(a, r))));
    Object.entries(extra).filter(([n]) => pressed.has(n)).sort((x, y) => x[0].localeCompare(y[0])).forEach(([n, gap]) => {
      const u = count(mine, n);
      if (u) cds.push({ ability: n, icon: icon(n), times: mine[n] });
      items.push({ label: n, icon: icon(n), value: 1, na: true, text: `${u} use${u === 1 ? '' : 's'}${gap ? ` · about ${gap >= 60 ? `${Math.round(gap / 60)} min` : `${gap}s`} cooldown` : ''}${u ? ` · first at ${mmss(mine[n][0])}` : ' · not pressed this attempt'}` });
    });
    if (items.length && !items.some(i => !i.na)) rules.push({ id: 'cdsinfo', name: 'Cooldowns pressed', target: 1, value: 1, items, info: true,
      why: 'Long-cooldown buttons found in the logs for this class, shown for reference. They are not scored, because how often each fits depends on the item or talent.' });
    if (items.some(i => !i.na)) rules.push({ id: 'cds', name: 'Use your cooldowns', target: 1, value: could ? used / could : 1, items,
      why: 'A cooldown left unpressed is damage that never comes back. How many uses fit is worked out from how long each one takes to return in these logs.' });
  }

  // ---- the core button: used as often as its cooldown allowed, and not passed over for something else.
  // A perfect score is out of reach in a real fight (movement, rage, range), so the target is what the best
  // player of the same spec managed on this boss, capped at 85%.
  if (dps && hasCasts && alive >= 30) {
    const gapsBy = coreGapOf(a);
    const stat = (times: number[] | undefined, cd: number, end: number) => {
      const ts = (times || []).filter(t => t <= end);
      if (ts.length < 3) return null;
      const possible = Math.max(ts.length, 1 + Math.floor((end - ts[0]) / cd));
      return { ts, possible, ratio: ts.length / possible };
    };
    const items: RuleItem[] = []; let used = 0, could = 0, target = 0.85, benched = false;
    (CORE_ABILITIES[row.cls] || []).forEach(n => {
      const cd = gapsBy[n], me = cd ? stat(mine[n], cd, alive) : null;
      if (!cd || !me) return;
      // the best anyone of this spec did with it on this boss
      let bench: { member: string; n: number; of: number; ratio: number } | undefined;
      others.forEach(o => { const st = stat(castTimes(a, o)[n], cd, o.dur); if (st && (!bench || st.ratio > bench.ratio)) bench = { member: o.member, n: st.ts.length, of: st.possible, ratio: st.ratio }; });
      if (bench) { target = Math.min(target, Math.max(0.5, bench.ratio)); benched = true; }
      // other buttons pressed after it had come back and before it was pressed again
      const other: Record<string, number> = {};
      const skip = new Set([...(COOLDOWNS[row.cls] || []), n]);
      const rest = Object.entries(mine).filter(([o]) => !skip.has(o) && !sharedButtons(a).has(o) && !AUTO.has(o) && !NOT_ROTATION.test(o) && !NOT_A_DELAY.has(o) && !DUTY.has(o));
      me.ts.forEach((t, i) => { const ready = t + cd + 0.4, until = i + 1 < me.ts.length ? me.ts[i + 1] - 0.1 : alive; rest.forEach(([o, ot]) => ot.forEach(x => { if (x > ready && x < until) other[o] = (other[o] || 0) + 1; })); });
      const passed = Object.values(other).reduce((x, y) => x + y, 0), worst = Object.entries(other).sort((x, y) => y[1] - x[1])[0];
      used += me.ts.length; could += me.possible;
      items.push({ label: n, icon: icon(n), value: me.ratio, text: `${me.ts.length} of ${me.possible} possible · ${cd}s cooldown${passed ? ` · ${passed} other button${passed === 1 ? '' : 's'} pressed while it was ready${worst ? ` (mostly ${worst[0]})` : ''}` : ''}` });
      if (bench) items.push({ label: `Best ${p.spec} on this boss: ${bench.member}`, value: bench.ratio, text: `${bench.n} of ${bench.of}`, na: true });
      const missed = me.possible - me.ts.length, behind = bench ? bench.ratio - me.ratio : 0.7 - me.ratio;   // nobody to compare with: only a clear shortfall is raised
      if (missed >= 2 && behind >= 0.1) sug.push({ severity: behind >= 0.3 ? 'major' : behind >= 0.2 ? 'medium' : 'minor', icon: icon(n), what: `Press ${n} every time it is ready`,
        why: `${me.ts.length} of a possible ${me.possible} in ${mmss(alive)} (it comes back every ${cd}s).${bench ? ` ${bench.member}, same spec, managed ${bench.n} of ${bench.of} on this boss.` : ''}${passed && worst ? ` Something else was pressed ${passed} time${passed === 1 ? '' : 's'} while it was ready, most often ${worst[0]} (${worst[1]}).` : ''}` });
    });
    if (items.length) rules.push({ id: 'core', name: 'Core ability on cooldown', target: benched ? target : 0.75, value: could ? used / could : 1, items,
      why: 'The main button of the spec should go out every time it comes back. Possible uses are counted from the first press to the end, using the cooldown seen in these logs. Nobody reaches every one in a real fight, so the target is what the best player of the same spec managed on this boss.' });
  }

  // ---- rage and energy sitting at the cap
  if (dps && row.cap && alive >= 30) {
    const c = row.cap, share = Math.min(1, c.sec / alive);
    rules.push({ id: 'cap', name: `Don't sit at full ${c.kind}`, target: 0.95, value: 1 - share,
      why: c.kind === 'energy' ? 'Energy that arrives while the bar is full is lost. The loss is worked out from the energy logged at each button press and its steady regeneration.'
        : 'Rage that arrives while the bar is full is lost. The logs give rage at each button press but not the rage from white hits, so the time at the cap is an estimate and the exact rage lost can not be measured.',
      items: [{ label: `Presses made at full ${c.kind}`, value: 1 - c.n / c.of, text: `${c.n} of ${c.of}` },
        { label: `Time at the cap`, value: 1 - share, text: `about ${Math.round(c.sec)}s (${pc(share)})${c.wasted ? ` · about ${c.wasted} energy lost` : ''}` }] });
    if (share >= 0.05 && c.n >= 3) sug.push({ severity: share >= 0.2 ? 'major' : share >= 0.1 ? 'medium' : 'minor', what: `Spend ${c.kind} before it caps`,
      why: `${c.n} of ${c.of} buttons were pressed at full ${c.kind}, about ${Math.round(c.sec)}s of the fight${c.wasted ? ` and roughly ${c.wasted} energy lost` : ''}. ${c.kind === 'rage' ? 'Heroic Strike or an extra Hamstring is better than a full bar.' : 'Pool only as far as the next finisher needs.'}` });
  }

  // ---- how often each button was pressed, against the best of the spec
  if (dps && peer && alive >= 30) {
    const skip = new Set([...(COOLDOWNS[row.cls] || []), ...dots.map(d => d.ability)]);
    const picks = Object.entries(theirs).filter(([n, t]) => t.length >= 4 && perMin(t.length, peerAlive) >= 1.5 && !NOT_ROTATION.test(n) && !skip.has(n) && !DUTY.has(n) && !CLEAVE_ONLY.has(n) && !sharedButtons(a).has(n))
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

  // ---- cancelled casts: spells that were started and never finished
  if (row.cancel && row.cancel.of >= 8 && alive >= 30) {
    const c = row.cancel, share = c.n / c.of, healerRow = row.role === 'Healer';
    rules.push({ id: 'cancel', name: 'Finish the casts you start', target: 0.92, value: 1 - share, info: healerRow || !dps,
      why: healerRow ? 'Spells with a cast time that were started but never finished. Healers often cancel on purpose so a heal does not land on a full health bar, so this is shown for information and is not part of the score.'
        : 'Spells with a cast time that were started but never finished: cancelled by moving, by pressing something else, or interrupted. Each one is casting time with nothing to show for it. Moving for a mechanic is a good reason, so a few are normal.',
      items: [{ label: 'Casts finished', value: 1 - share, text: `${c.of - c.n} of ${c.of} started` }, ...(c.top && c.n ? [{ label: `Cancelled most: ${c.top}`, icon: icon(c.top), value: 1, na: true, text: `${c.n} cancelled in all` }] : [])] });
    if (dps && c.n >= 4 && share >= 0.1) sug.push({ severity: share >= 0.25 ? 'medium' : 'minor', icon: c.top ? icon(c.top) : undefined, what: 'Cancel fewer casts',
      why: `${c.n} of ${c.of} spells that were started never finished${c.top ? `, most often ${c.top}` : ''}. Moving for a mechanic is fine; plan the rest of the movement between casts.` });
  }

  // ---- attacks that did not land: misses, dodges, parries and full resists
  if (row.avoided && row.role !== 'Healer' && alive >= 30) {
    // Only the player's own attacks count: white hits and buttons they pressed in this attempt. Procs from items, enchants and
    // auras (a paladin's "Shadow Bolt" from a weapon proc, Thorns, Touch of the Grave) also miss, but they are not the player's attacks.
    const WHITE = new Set(['Melee', 'Auto Shot', 'Shoot']);
    const av = row.avoided, every = Object.keys(av), names = every.filter(n => WHITE.has(n) || (mine[n]?.length || 0) > 0);
    const procLost = every.filter(n => !names.includes(n)).reduce((x, n) => x + av[n].reduce((y, v) => y + v, 0), 0);
    const tot = [0, 1, 2, 3].map(i => names.reduce((n, k) => n + av[k][i], 0));
    const all = tot[0] + tot[1] + tot[2] + tot[3];
    if (all) {
      const presses = (n: string) => mine[n]?.length || 0;
      const part = (v: number[]) => [v[0] && `${v[0]} missed`, v[1] && `${v[1]} dodged`, v[2] && `${v[2]} parried`, v[3] && `${v[3]} resisted`].filter(Boolean).join(', ');
      const items: RuleItem[] = names.sort((x, y) => av[y].reduce((n, v) => n + v, 0) - av[x].reduce((n, v) => n + v, 0)).slice(0, 6).map(n => {
        const lost = av[n].reduce((x, v) => x + v, 0), of = presses(n);
        return { label: WHITE.has(n) ? (n === 'Melee' ? 'White hits' : n) : n, icon: icon(n), value: 1, na: true, text: `${part(av[n])}${of >= lost && !WHITE.has(n) ? ` of ${of} presses` : ''}` };
      });
      if (procLost) items.push({ label: 'Procs from items, enchants and auras', value: 1, na: true, text: `${procLost} did not land · not your attacks, listed so the totals add up` });
      rules.push({ id: 'landed', name: 'Attacks that did not land', target: 1, value: 1, items, info: true,
        why: 'Counted from every attack by this player on an enemy that the log marks as missed, dodged, parried or fully resisted. Only white hits and buttons the player pressed are listed by name; procs from items, enchants and auras are grouped on one line. Parries only happen from the front, so they point at positioning. Misses and resists come down to hit on gear, and dodges can not be avoided. Shown for information: it is not part of the score.' });
      // parries: only attacks from the front can be parried
      if (row.role === 'Melee' && tot[2] >= 4) sug.push({ severity: tot[2] >= 12 ? 'medium' : 'minor', icon: icon('Melee'), what: 'Attack from behind the boss',
        why: `${tot[2]} attacks were parried. Enemies can only parry attacks from the front, so standing behind removes them where the fight allows it.` });
      // specials and spells that missed or were resisted often enough to point at hit on gear
      const special = names.filter(n => !WHITE.has(n) && presses(n) >= 8);
      const lostS = special.reduce((n, k) => n + av[k][0] + av[k][3], 0), ofS = special.reduce((n, k) => n + presses(k), 0);
      const caster = row.role === 'Ranged' && row.cls !== 'Hunter';
      if (dps && lostS >= 5 && ofS && lostS / ofS >= 0.08) sug.push({ severity: 'minor', what: caster ? 'Look for more spell hit' : 'Look for more hit',
        why: `${lostS} of ${ofS} ${caster ? 'spells missed or were fully resisted' : 'special attacks missed'} (${pc(lostS / ofS)}). That is a gear matter, not a rotation one.` });
    }
  }

  // ---- potions and other combat items: what was pressed and how much of the potion cooldown was used
  const pot = potionsOf(a, row), pots: Lane[] = [];
  if (pot && alive >= 30) {
    const byName: Record<string, PotUse[]> = {};
    pot.uses.forEach(u => (byName[u.name] ||= []).push(u));
    Object.entries(byName).forEach(([n, us]) => pots.push({ ability: n, icon: icon(n), times: us.map(u => u.t) }));
    const items: RuleItem[] = [{ label: 'Potion cooldown used', value: pot.potions / pot.possible, text: `${pot.potions} of ${pot.possible} possible in ${mmss(alive)}` }];
    Object.entries(byName).forEach(([n, us]) => items.push({ label: `${n}${us.length > 1 ? ` ×${us.length}` : ''}`, icon: icon(n), value: 1, na: true, text: `${POT_LABEL[us[0].kind].replace(/s$/, '').toLowerCase()} · at ${us.map(u => mmss(u.t)).join(', ')}` }));
    rules.push({ id: 'pots', name: 'Potions and items', target: 1, value: pot.potions / pot.possible, items, info: true,
      why: 'All potions share one two-minute cooldown, so a fight has room for one at the pull and another every two minutes. Runes, mana gems, healthstones and explosives have their own cooldowns and are listed for reference. Shown for information: it is not part of the score.' });
    // Potions share one cooldown, so a mana potion (or any other potion) is a fair use of it: only raised when the
    // cooldown went unused all kill, and where using it is clearly the raid's habit.
    if (dps && row.kill && alive >= 60 && !pot.potions) {
      const same = a.rows.filter(r => r.pullKey === row.pullKey && r.role === row.role && r !== row).map(r => potionsOf(a, r)).filter((x): x is PotStats => !!x);
      const drank = same.filter(x => x.by.damage > 0).length;
      const mana = !NO_MANA.has(row.cls);
      if (same.length >= 3 && drank / same.length >= 0.34) sug.push({ severity: 'minor', what: mana ? 'Use your potion: damage or mana' : 'Add a damage potion',
        why: `No potion on this kill. ${drank} of the other ${same.length} ${row.role.toLowerCase()} damage dealers drank a damage potion.${mana ? ' A mana potion counts too if you need the mana, as they share one cooldown.' : ''}` });
    }
    if (row.died && !row.wiped && row.deathS !== null && row.deathS >= 20) {
      const saved = pot.uses.some(u => (u.kind === 'healing' || u.kind === 'healthstone') && u.t >= alive - 30), onCd = pot.uses.some(u => SHARED.includes(u.kind) && u.kind !== 'healing' && u.t > alive - POTION_CD);
      if (!saved) sug.push({ severity: 'minor', what: 'Reach for a healthstone or healing potion', why: `Nothing was pressed to self-heal in the 30s before going down at ${mmss(alive)}.${onCd ? ' The potion cooldown was in use, so a healthstone was the option.' : ''}` });
    }
  }

  // ---- lanes for the timeline
  const cdSet = new Set(cds.map(c => c.ability)), dotSet = new Set(dots.map(d => d.ability));
  // procs: buffs that came up on their own, plus the few the log writes down as a "cast" (Missile Barrage)
  const procBy: Record<string, number[]> = {};
  Object.entries(row.procs || {}).forEach(([n, t]) => { procBy[n] = t.map(x => x / 10); });
  Object.entries(mine).forEach(([n, t]) => { if (PROC_CAST.test(n) && !procBy[n]) procBy[n] = t; });
  const procs: Lane[] = Object.entries(procBy).sort((x, y) => y[1].length - x[1].length).slice(0, 6).map(([n, t]) => ({ ability: n, icon: icon(n), times: t }));
  const lanes: Lane[] = Object.entries(mine).filter(([n]) => !AUTO.has(n) && !cdSet.has(n) && !PROC_CAST.test(n)).sort((x, y) => y[1].length - x[1].length).slice(0, 9)
    .map(([n, t]) => ({ ability: n, icon: icon(n), times: t }));
  // DoT casts sit with their bands, so drop a lane that only repeats one
  const boss: Lane[] = Object.entries(pull?.bossCasts || {}).filter(([, t]) => t.length >= 1).sort((x, y) => y[1].length - x[1].length).slice(0, 4).map(([n, t]) => ({ ability: n, icon: icon(n), times: t }));
  const order: Record<Severity, number> = { major: 0, medium: 1, minor: 2 };
  sug.sort((x, y) => order[x.severity] - order[y.severity]);
  void dotSet;
  // An attempt where the player pressed almost nothing in half a minute or more (a false pull, or waiting out
  // a reset) says nothing about how they play: no score, no advice.
  const idle = idlePulls(a).has(row.pullKey) || (!!row.casts && allTimes.length < 3 && alive >= 30);
  if (idle) { rules.length = 0; sug.length = 0; }
  const scored = rules.filter(r => !r.info);
  const score = dur >= 30 && scored.length ? Math.round(100 * scored.reduce((t, r) => t + Math.min(1, r.target ? r.value / r.target : 1), 0) / scored.length) : null;
  return { row, pull, dur, alive, dps, peer, top, score, hasCasts, rules, suggestions: sug, idle, cds, lanes, procs, pots, dots, gaps, boss, castsPerMin: perMin(allTimes.length, alive), avoidable, avoidableMedian, healer };
}
