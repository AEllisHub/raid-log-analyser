/**
 * Talking points: plain-English, factual points an officer can raise with a raider or the raid.
 * Every point comes from a number in the logs; the wording stays neutral because it gets quoted.
 */
import { BOSS_DEBUFFS } from '../config/game';
import { avoidableByPlayer, avoidableSets, type AvoidOverrides } from './avoidable';
import type { Analysis, PlayerSummary } from './types';
import { countBy, mean, sum, topKey, plural } from './util';

export type Area = 'Output' | 'Percentile' | 'Survival' | 'Activity' | 'Consumables' | 'Gear' | 'Mechanics' | 'Mana' | 'Healing' | 'Buffs' | 'Rotation';
export interface Insight { area: Area; tone: 'good' | 'improve' | 'watch'; fact: string; next?: string; weight: number }
export type PointType = 'Shout out' | 'Conversation' | 'Watch next week' | 'On track';
export interface TalkingPoint { type: PointType; member: string; player: string; team: string; key: string; insights: Insight[]; summary: string }
export interface RaidPoint { team: string; tone: 'good' | 'improve' | 'watch'; area: string; fact: string; next?: string }

export interface Ctx { a: Analysis; ov: AvoidOverrides; previousFlags?: Record<string, string[]> }

const P = (x: number) => `${Math.round(100 * x)}%`;
const k = (n: number) => (n >= 10000 ? `${Math.round(n / 1000)}k` : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : `${Math.round(n)}`);

export function playerInsights(ctx: Ctx, p: PlayerSummary): Insight[] {
  const { a } = ctx;
  const out: Insight[] = [];
  const rows = a.rows.filter(r => r.team === p.team && r.player === p.player);
  const kills = rows.filter(r => r.kill);
  const dps = p.role === 'Melee' || p.role === 'Ranged';
  const roleWord = p.role === 'Healer' ? 'team healer' : p.perfVs || p.role.toLowerCase();

  // ---- output: Warcraft Logs percentile first (against every guild on Forever), then against our own class average
  const hasPct = p.pct !== null && p.kills >= 2;
  if (hasPct) {
    if (p.pct! >= 75) out.push({ area: 'Percentile', tone: 'good', fact: `Average Warcraft Logs percentile ${Math.round(p.pct!)} on kills (best ${Math.round(p.bestPct!)}), against every ${p.spec} on Forever.`, weight: 4 });
    else if (p.pct! < 25 && p.role !== 'Tank') out.push({ area: 'Percentile', tone: 'improve', fact: `Average Warcraft Logs percentile ${Math.round(p.pct!)} on kills, against every ${p.spec} on Forever.`, next: p.perf !== null && p.perf >= 1 ? `At or above our ${roleWord} average, so part of the gap is raid-wide (buffs, debuffs, kill speed) as well as personal.` : 'Compare a kill with a top-percentile log of the same spec on Warcraft Logs.', weight: 4 });
  }
  if (p.perf !== null && p.kills >= 2) {
    const w = hasPct ? 2 : 3;
    if (p.perf >= 1.15) out.push({ area: 'Output', tone: 'good', fact: `${P(p.perf)} of our ${roleWord} average on kills (best ${p.bestKill}).`, weight: w });
    else if (p.perf < 0.85) {
      const why = p.explain?.reasons.slice(0, 2).join('; ');
      out.push({ area: 'Output', tone: 'improve', fact: `${P(p.perf)} of our ${roleWord} average on kills (lowest ${p.lowestKill}).`, next: why ? `From the logs: ${why}.` : 'Review rotation, gear and uptime together.', weight: w });
    }
  }
  // ---- survival
  if (p.killDeaths >= 2) {
    const causes = countBy(kills.filter(r => r.died), r => a.pulls.find(x => x.key === r.pullKey)?.deaths.find(d => d.player === r.player)?.cause);
    const top = Object.entries(causes).sort((x, y) => y[1] - x[1]).slice(0, 2).map(([c, n]) => `${c}${n > 1 ? ` ×${n}` : ''}`).join(', ');
    out.push({ area: 'Survival', tone: 'improve', fact: `Died on ${p.killDeaths} of ${p.kills} kills (${top}).`, next: 'A death costs all the damage or healing after it. Check the boss page for when these hit.', weight: 3 });
  } else if (p.kills >= 3 && p.killDeaths === 0) out.push({ area: 'Survival', tone: 'good', fact: `Survived all ${p.kills} kills.`, weight: 1 });
  const early = rows.filter(r => r.died && r.deathS !== null && r.deathS <= 45).length;
  if (early >= 2) out.push({ area: 'Survival', tone: 'watch', fact: `Died in the first 45 seconds on ${early} pulls.`, next: 'Early deaths often decide a wipe. Check the opening positions on the boss page.', weight: 2 });
  // ---- activity
  if (dps && p.active !== null && p.kills >= 2) {
    if (p.active < 0.88) out.push({ area: 'Activity', tone: 'improve', fact: `Active ${P(p.active)} of the time alive on kills.`, next: 'Fewer gaps: keep attacking or casting while moving, and pre-position for mechanics.', weight: 2 });
    else if (p.active >= 0.97) out.push({ area: 'Activity', tone: 'good', fact: `Active ${P(p.active)} of the time alive.`, weight: 1 });
  }
  // ---- rotation: DoT uptime and cooldown use (see rotation.ts)
  (p.rotation?.notes || []).forEach(n => out.push({ area: 'Rotation', tone: n.tone, fact: n.fact, next: n.next, weight: n.tone === 'improve' ? 2 : 1 }));
  // ---- consumables
  if (p.consScore >= 0.99) out.push({ area: 'Consumables', tone: 'good', fact: 'Full consumables on every pull.', weight: 2 });
  else if (p.consScore < 0.9) out.push({ area: 'Consumables', tone: 'improve', fact: `Consumables ${P(p.consScore)}: ${p.consMissing}.`, next: p.consUpgrade || 'Flask, elixir, food and weapon oil before every pull.', weight: 2 });
  else if (p.consUpgrade) out.push({ area: 'Consumables', tone: 'watch', fact: `Consumables ${P(p.consScore)}.`, next: p.consUpgrade + '.', weight: 1 });
  // ---- gear
  const g = p.gear;
  if (g) {
    if (g.missing.length) out.push({ area: 'Gear', tone: 'improve', fact: `Missing enchant${g.missing.length > 1 ? 's' : ''}: ${g.missing.join(', ')}.`, next: g.fix, weight: g.missing.length >= 3 ? 3 : 2 });
    if (g.wrong.length) out.push({ area: 'Gear', tone: 'improve', fact: `Wrong-stat enchant${g.wrong.length > 1 ? 's' : ''}: ${g.wrong.join('; ')}.`, weight: 2 });
    if (!g.missing.length && !g.wrong.length && g.expected) out.push({ area: 'Gear', tone: 'good', fact: 'Fully enchanted.', weight: 1 });
    if (g.weak.length) out.push({ area: 'Gear', tone: 'watch', fact: `Weakest item${g.weak.length > 1 ? 's' : ''}: ${g.weak.join('; ')}.`, next: 'Worth prioritising for loot or a crafted upgrade.', weight: 1 });
    if (!g.missing.length && g.upgrades.length) out.push({ area: 'Gear', tone: 'watch', fact: `${g.upgrades.length} enchant upgrade${g.upgrades.length > 1 ? 's' : ''} available: ${g.upgrades.slice(0, 2).join('; ')}.`, weight: 1 });
  }
  // ---- mechanics (avoidable damage)
  const sets = avoidableSets(a, ctx.ov);
  const av = avoidableByPlayer(a, sets);
  const mine = av.byKey[p.key];
  const perPull = av.perPull[p.key] || 0;
  if (mine && p.pulls >= 3) {
    if (perPull >= Math.max(1500, 2 * av.median) && p.role !== 'Tank') {
      const top = Object.entries(mine.abilities).sort((x, y) => y[1] - x[1]).slice(0, 2).map(([n, v]) => `${n} ${k(v)}`).join(', ');
      out.push({ area: 'Mechanics', tone: 'improve', fact: `Took ${k(perPull)} avoidable damage per pull, ${(perPull / Math.max(1, av.median)).toFixed(1)}× the raid median (${top}).`, next: 'Review where to stand for these abilities on the boss page.', weight: 3 });
    } else if (perPull === 0 && p.pulls >= 5) out.push({ area: 'Mechanics', tone: 'good', fact: 'Took no avoidable damage all night.', weight: 2 });
  }
  // ---- healers
  if (p.healer) {
    const h = p.healer;
    if (h.oom20 >= 2) out.push({ area: 'Mana', tone: 'improve', fact: `Out of mana for 20s+ on ${h.oom20} of ${p.kills} kills.`, next: `${h.pots + h.runes ? `Used ${h.pots} mana potions and ${h.runes} runes. ` : 'No mana potions or runes used. '}Use them on cooldown from early in the fight${p.overheal && p.overheal > 0.3 ? ', and trim overheal' : ''}.`, weight: 3 });
    else if (h.end !== null && h.end >= 0.4 && p.kills >= 2) out.push({ area: 'Mana', tone: 'watch', fact: `Finished kills with ${P(h.end)} mana left on average.`, next: 'There is room to heal more or help with damage.', weight: 1 });
    else if (h.end !== null && h.end <= 0.15 && h.oom20 === 0 && p.kills >= 2) out.push({ area: 'Mana', tone: 'good', fact: 'Mana well timed: little left at the kill without running dry.', weight: 2 });
    if (p.overheal !== null && p.overheal >= 0.4) out.push({ area: 'Healing', tone: 'improve', fact: `${P(p.overheal)} overheal on kills${h.top ? `, mostly ${h.top}` : ''}.`, next: 'Cancel casts on full-health targets and use a smaller rank where it fits.', weight: 2 });
    else if (p.overheal !== null && p.overheal <= 0.15 && p.kills >= 2) out.push({ area: 'Healing', tone: 'good', fact: `Only ${P(p.overheal)} overheal on kills.`, weight: 2 });
  }
  // ---- buffs that are about group placement
  if ((p.role === 'Melee' || p.role === 'Tank') && a.buffsSeen.includes('Battle Shout') && p.buffs['Battle Shout'] !== undefined && p.buffs['Battle Shout'] < 0.5)
    out.push({ area: 'Buffs', tone: 'watch', fact: `Battle Shout up ${P(p.buffs['Battle Shout'])} of the time.`, next: 'Usually group placement: put melee with a warrior.', weight: 1 });
  if (p.role === 'Melee' && a.buffsSeen.includes('Windfury') && p.buffs.Windfury !== undefined && p.buffs.Windfury < 0.5)
    out.push({ area: 'Buffs', tone: 'watch', fact: `Windfury on about ${P(p.buffs.Windfury)} of the time (estimated from procs).`, next: 'Usually group placement: put melee in a group with a shaman who drops Windfury Totem.', weight: 1 });
  const prev = ctx.previousFlags?.[p.member];
  if (prev && prev.length) out.forEach(i => { if (i.tone === 'improve' && prev.some(f => f.toLowerCase().includes(i.area.toLowerCase()))) i.fact += ' Also flagged last time.'; });
  return out.sort((x, y) => (x.tone === y.tone ? y.weight - x.weight : x.tone === 'improve' ? -1 : y.tone === 'improve' ? 1 : x.tone === 'watch' ? -1 : 1));
}

export function talkingPoints(ctx: Ctx): TalkingPoint[] {
  const scored = ctx.a.players.map(p => {
    const ins = playerInsights(ctx, p);
    const imp = ins.filter(i => i.tone === 'improve'), good = ins.filter(i => i.tone === 'good');
    return { p, ins, imp, good, impW: sum(imp.map(i => i.weight)), goodW: sum(good.map(i => i.weight)) };
  });
  // About 5 shout outs and up to 9 conversations a night, like the officer sheet.
  const shout = new Set(scored.filter(s => s.goodW - s.impW >= 3 && s.impW <= 2).sort((a, b) => (b.goodW - b.impW) - (a.goodW - a.impW)).slice(0, 5).map(s => s.p.key));
  const talk = new Set(scored.filter(s => s.impW >= 4 && !shout.has(s.p.key)).sort((a, b) => b.impW - a.impW).slice(0, 9).map(s => s.p.key));
  return scored.map(({ p, ins, imp, good }) => {
    const type: PointType = shout.has(p.key) ? 'Shout out' : talk.has(p.key) ? 'Conversation' : imp.length || ins.some(i => i.tone === 'watch') ? 'Watch next week' : 'On track';
    const summary = type === 'Shout out' || type === 'On track' ? good.slice(0, 2).map(i => i.fact).join(' ') : imp.length ? imp.slice(0, 2).map(i => i.fact).join(' ') : ins.filter(i => i.tone === 'watch').slice(0, 1).map(i => i.fact).join('');
    return { type, member: p.member, player: p.player, team: p.team, key: p.key, insights: ins, summary };
  });
}

export function raidPoints(a: Analysis, ov: AvoidOverrides): RaidPoint[] {
  const out: RaidPoint[] = [];
  const sets = avoidableSets(a, ov);
  const teams = [...new Set(a.sections.map(s => s.team))];
  teams.forEach(team => {
    const secs = a.sections.filter(s => s.team === team);
    const pulls = a.pulls.filter(p => p.team === team);
    const bosses = [...new Set(pulls.map(p => p.boss))];
    const killed = bosses.filter(b => pulls.some(p => p.boss === b && p.kill));
    const s = secs[0];
    if (s) out.push({ team, tone: killed.length === bosses.length ? 'good' : 'watch', area: 'Progress', fact: `${killed.length} of ${plural(bosses.length, 'boss', 'bosses')} killed in ${plural(sum(secs.map(x => x.pulls)), 'pull')} (${plural(sum(secs.map(x => x.wipes)), 'wipe')}).` });
    secs.forEach(x => {
      if (x.size >= 40 && x.pulls < 2) return;
      if (x.downtimePct >= 0.35) out.push({ team, tone: 'improve', area: 'Downtime', fact: `${P(x.downtimePct)} of the ${x.section} was between pulls (${Math.round(x.idleMin)} of ${Math.round(x.spanMin)} min).`, next: 'Buff, eat and ready check during trash, and set a target time between pulls.' });
      else if (x.pulls >= 3) out.push({ team, tone: 'good', area: 'Downtime', fact: `Only ${P(x.downtimePct)} downtime in the ${x.section}.` });
    });
    // wipes: what killed people
    const wipeDeaths = pulls.filter(p => !p.kill).flatMap(p => p.deaths.map(d => ({ ...d, boss: p.boss })));
    const byBossCause = countBy(wipeDeaths, d => `${d.boss}|${d.cause}`);
    Object.entries(byBossCause).sort((x, y) => y[1] - x[1]).slice(0, 2).forEach(([bc, n]) => {
      const [boss, cause] = bc.split('|');
      if (n >= 3) out.push({ team, tone: 'improve', area: 'Wipes', fact: `${cause === 'Melee' ? 'Melee hits' : cause} caused ${n} of the first deaths on ${boss} wipes (deaths once a wipe was under way aren't counted).`, next: cause === 'Melee' ? 'Check tank cooldowns, threat on adds and healer assignments.' : `Agree who moves and which cooldowns cover ${cause}.` });
    });
    // early deaths
    const early = pulls.flatMap(p => p.deaths.filter(d => d.t <= 30));
    if (early.length >= 5) out.push({ team, tone: 'watch', area: 'Pull starts', fact: `${early.length} deaths in the first 30 seconds of pulls.`, next: 'Tighten the opening: positions, tank threat and the first mechanic.' });
    // avoidable damage
    const avoid: Record<string, number> = {}, hitBy: Record<string, Set<string>> = {};
    a.rows.filter(r => r.team === team).forEach(r => Object.keys(r.taken).forEach(n => {
      if (sets[r.boss]?.has(n)) { const key = `${r.boss}|${n}`; avoid[key] = (avoid[key] || 0) + r.taken[n]; (hitBy[key] = hitBy[key] || new Set()).add(r.player); }
    }));
    Object.entries(avoid).sort((x, y) => y[1] - x[1]).slice(0, 2).forEach(([bk, v]) => {
      const [boss, n] = bk.split('|');
      out.push({ team, tone: 'improve', area: 'Mechanics', fact: `${n} on ${boss}: ${k(v)} avoidable damage, ${hitBy[bk].size} players hit.`, next: `Call out ${n} and where to stand.` });
    });
    // consumables and enchants
    const ps = a.players.filter(p => p.team === team);
    if (ps.length >= 5) {
      const good = ps.filter(p => p.consScore >= 0.9).length;
      const missWords = countBy(ps.flatMap(p => p.consMissing.split(', ')).filter(m => m && m !== 'All covered' && !m.includes('optional')), m => m.replace(/ \(.*\)$/, '').replace(/^no /, ''));
      const topMiss = topKey(missWords);
      out.push({ team, tone: good / ps.length >= 0.85 ? 'good' : 'improve', area: 'Consumables', fact: `${good} of ${ps.length} raiders scored 90%+ on consumables.${topMiss && good / ps.length < 0.85 ? ` Most often missing: ${topMiss}.` : ''}`, next: good / ps.length < 0.85 ? 'Post a consumables checklist before the raid.' : undefined });
      const missing = ps.filter(p => p.gear && p.gear.missing.length);
      const slots = countBy(missing.flatMap(p => p.gear!.missing), s => s);
      const top = Object.entries(slots).sort((x, y) => y[1] - x[1]).slice(0, 2).map(([s2, n]) => `${s2} (${n})`).join(', ');
      if (missing.length) out.push({ team, tone: missing.length <= 2 ? 'watch' : 'improve', area: 'Enchants', fact: `${missing.length} raiders are missing at least one enchant. Most common: ${top}.`, next: 'Cheap, permanent gains: ask for them before next raid.' });
      else out.push({ team, tone: 'good', area: 'Enchants', fact: 'Everyone is fully enchanted.' });
      const wf = ps.filter(p => p.role === 'Melee' && p.buffs.Windfury !== undefined);
      if (wf.length >= 3) {
        const low = wf.filter(p => p.buffs.Windfury < 0.5).length;
        if (low >= 2) out.push({ team, tone: 'watch', area: 'Windfury', fact: `${low} of ${wf.length} melee had Windfury less than half the time (estimated from procs).`, next: 'Check melee groups against shamans before the first pull.' });
        else if (low === 0) out.push({ team, tone: 'good', area: 'Windfury', fact: `All ${wf.length} melee who can use Windfury had it most of the time.` });
      }
      const oom = ps.filter(p => p.healer && p.healer.oom20 >= 2).length;
      if (oom >= 2) out.push({ team, tone: 'improve', area: 'Healer mana', fact: `${oom} healers ran out of mana for 20s+ on two or more kills.`, next: 'Plan Innervate and Mana Tide, and use potions and runes early.' });
    }
    // boss debuffs on kills
    const dk = a.debuffs.filter(d => d.team === team);
    if (dk.length) {
      BOSS_DEBUFFS.forEach(db => {
        const u = mean(dk.map(d => d.uptime[db.name] || 0)) || 0;
        const anyone = a.debuffs.some(d => (d.uptime[db.name] || 0) > 0);
        if (u === 0 && anyone && ['Sunder Armor', 'Faerie Fire', 'Curse of Recklessness', 'Curse of the Elements', 'Shadow Weaving'].includes(db.name)) out.push({ team, tone: 'improve', area: 'Debuffs', fact: `No ${db.name} on any kill.`, next: db.note || 'Assign it in the raid plan.' });
        else if (u > 0 && u < 0.75 && ['Sunder Armor', 'Faerie Fire', 'Curse of Recklessness', 'Curse of the Elements', 'Shadow Weaving', 'Expose Armor'].includes(db.name)) out.push({ team, tone: 'watch', area: 'Debuffs', fact: `${db.name} up ${P(u)} of kill time.`, next: 'Check who is assigned and keep it up from the pull.' });
      });
      const core = ['Sunder Armor', 'Faerie Fire', 'Curse of Recklessness', 'Curse of the Elements'].map(n => mean(dk.map(d => d.uptime[n] || 0)) || 0).filter(u => u > 0);
      if (core.length && Math.min(...core) >= 0.85) out.push({ team, tone: 'good', area: 'Debuffs', fact: 'Core boss debuffs stayed above 85% on kills.' });
    }
  });
  return out;
}
