/**
 * Turns the raw data of one or two reports into everything the screens show.
 * Ported from the officer sheet's Apps Script (computeNight) and extended with buffs,
 * mechanics and Warcraft Logs percentiles.
 */
import { BATTLE_ELIXIR, BOSS_DEBUFFS, FLASK, FOOD, GUARDIAN_ELIXIR, IMBUE, MIN_RAID_SIZE, PERF_MIN_PEERS, WIPE, POTION, PULL_WINDOW_MS, TEMP_ENCHANT, TRACKED_BUFFS, WEAPON_UPGRADE, WINDFURY_CLASSES, WINDFURY_PROC, roleFromSpec, type Role } from '../config/game';
import { GUILD } from '../config/guild';
import { NEVER_AVOIDABLE } from '../config/mechanics';
import { duplicateFortyMan, type RawFight, type RawReport } from '../api/fetchReport';
import { consumableIntervals, fightBuffIntervals, indexTracked, snapshotMissesNewConsumables, trackedFightIntervals } from './consumables';
import { explainDps } from './explain';
import { addShareOf, rotationByPlayer } from './rotation';
import { attachCasts } from './casts';
import { applySelfBuffs } from './selfbuffs';
import { gearAudit } from './gear';
import { healerKills, healerTiming, topSpell } from './healers';
import { bossKnowledge } from './boss';
import type { Analysis, DebuffKill, DeathInfo, PlayerSummary, Pull, ReportMeta, Roster, Row, Section, TimelineItem } from './types';
import { coverage, dayOf, mean, median, niceDate, rnd, sum, topKey, wipeCut } from './util';

export interface AnalyseInput { raw: RawReport; label?: string }

/** Things a player presses to save themselves, as they appear in the healing received before a death. */
const SELF_SAVE = /Healthstone|Healing Potion|Mender's Potion|Lifestone|Whipper Root|Rejuvenation Potion/;
/** An ability's ranks and its direct and periodic parts share a name: they are added together, then the top eight are kept. */
function byName(list: any[], icon: (n: string, f?: string) => void): [string, number][] {
  const m: Record<string, number> = {};
  list.forEach(x => { if (x.total > 0 && x.name) { m[x.name] = (m[x.name] || 0) + x.total; icon(x.name, x.icon); } });
  return Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 8);
}
const MANA_CLASSES = new Set(['Mage', 'Warlock', 'Priest', 'Druid', 'Shaman', 'Paladin', 'Hunter']);

export function defaultLabels(raws: RawReport[]): { mode: 'teams' | 'nights'; labels: string[] } {
  const days = raws.map(r => dayOf(r.fj.start, GUILD.timeZone));
  const mode = days.every(d => d === days[0]) ? 'teams' : 'nights';
  // Blind and Behind are the two 20-man teams. A night of 10-man runs is groups, which officers can rename.
  const big = Math.max(0, ...raws.flatMap(r => r.fj.fights.filter(f => f.boss && f.size !== 40).map(f => f.size || 0)));
  const names = big > 0 && big < 20 ? raws.map((_, i) => `Group ${i + 1}`) : GUILD.teams;
  const labels = raws.map((r, i) => mode === 'teams' ? (names[i] ?? `Log ${i + 1}`) : niceDate(r.fj.start, GUILD.timeZone).replace(/ \d{4}$/, ''));
  return { mode, labels };
}

export function analyse(inputs: AnalyseInput[], roster: Roster): Analysis {
  const raws = inputs.map(i => i.raw);
  const auto = defaultLabels(raws);
  const mode = auto.mode;
  const labels = inputs.map((inp, i) => inp.label?.trim() || auto.labels[i]);
  const nickOf = (p: string) => roster[p]?.nick?.replace(/ \(alt\)$/, '') || p.split(' ')[0];
  const icons: Record<string, string> = {};
  const icon = (name: string, file?: string) => { if (name && file && !icons[name]) icons[name] = file; };

  // ---------------------------------------------------------------- per-report set-up
  const reps = raws.map((raw, index) => {
    const id2name: Record<number, string> = {}, id2class: Record<string, string> = {}, specOf: Record<string, string> = {}, allName: Record<number, string> = {};
    raw.fj.friendlies.forEach(fr => {
      allName[fr.id] = fr.name;
      if (fr.type !== 'Pet' && fr.type !== 'NPC') { id2name[fr.id] = fr.name; id2class[fr.name] = fr.type; if (fr.icon) specOf[fr.name] = fr.icon; }
    });
    (raw.fj.friendlyPets || []).forEach((p: any) => { allName[p.id] = p.name; });
    return { raw, index, label: labels[index], id2name, id2class, specOf, allName, fights: [] as RawFight[], skipped: new Set<number>() };
  });

  // The 40-man (Onyxia) is run with both teams and logged in both reports: count it once.
  duplicateFortyMan(raws.map(r => r.fj)).forEach((skip, i) => skip.forEach(id => reps[i].skipped.add(id)));
  reps.forEach(r => { r.fights = r.raw.fights.filter(f => !r.skipped.has(f.id) && (f.size || 0) >= MIN_RAID_SIZE); });
  // cooldowns that only show as a buff become presses before anything reads the casts; procs are kept per attempt
  const self = applySelfBuffs(reps, icon);

  // Team of each character from the 20-man fights (teams mode); 40-man raiders who weren't in either smaller raid are "40-man only".
  const TEAM_OF: Record<string, string> = {};
  reps.forEach(r => r.raw.fj.fights.forEach(f => {
    if (f.boss && f.size && f.size < 40 && f.size >= MIN_RAID_SIZE) r.raw.fj.friendlies.forEach(fr => {
      if (fr.type !== 'Pet' && fr.type !== 'NPC' && fr.fights.some(x => x.id === f.id) && !(fr.name in TEAM_OF)) TEAM_OF[fr.name] = r.label;
    });
  }));
  const pullTeam = (r: typeof reps[0], f: RawFight) => (f.size === 40 && mode === 'teams' ? 'Both (40)' : r.label);
  const rowTeam = (r: typeof reps[0], f: RawFight, p: string) => (f.size === 40 && mode === 'teams' ? TEAM_OF[p] || '40-man only' : r.label);

  const reports: ReportMeta[] = reps.map(r => ({
    code: r.raw.code, label: r.label, title: r.raw.fj.title, owner: r.raw.fj.owner, start: r.raw.fj.start, end: r.raw.fj.end,
    date: dayOf(r.raw.fj.start, GUILD.timeZone), zoneName: r.raw.fj.title, index: r.index,
    ...(snapshotMissesNewConsumables(r.raw) ? { flaskBlind: true } : {}),
  }));

  const rows: Row[] = [], pulls: Pull[] = [], debuffs: DebuffKill[] = [], timeline: TimelineItem[] = [], sections: Section[] = [];
  const gearBest: Record<string, { entry: any; n: number }> = {};
  const bossOrder: string[] = [];
  const bossIds: Record<string, number> = {};
  const trackedNames = new Set(TRACKED_BUFFS.flatMap(b => b.auras));

  reps.forEach(r => {
    const allFights = r.raw.fj.fights;
    if (!r.fights.length) return;
    // ---- timeline: boss pulls and trash inside the raid's span
    const s0 = Math.min(...r.fights.map(f => f.start_time)), s1 = Math.max(...r.fights.map(f => f.end_time));
    allFights.forEach(f => {
      if (f.end_time < s0 || f.start_time > s1) return;
      if (f.boss && r.skipped.has(f.id)) return;
      if (f.boss && (f.size || 0) < MIN_RAID_SIZE) return;
      timeline.push({ report: r.index, start: f.start_time, end: f.end_time, boss: !!f.boss, name: f.name, kill: !!f.kill, size: f.size || 0 });
    });

    // ---- consumables over the whole night
    const CI = consumableIntervals(r.raw, r.id2name);
    const trackedIdx = r.raw.trackedEvents ? indexTracked(r.raw.trackedEvents, r.id2name) : null;
    let prevEnd: number | null = null;
    allFights.forEach(fi => {
      if (!fi.boss) { prevEnd = fi.end_time; return; }
      const f = r.fights.find(x => x.id === fi.id);
      if (!f) return;
      if (!bossOrder.includes(f.name)) bossOrder.push(f.name);
      bossIds[f.name] = f.boss;
      const s = f.start_time, e = f.end_time, dur = (e - s) / 1000;
      const dmg: Record<string, any> = {}, heal: Record<string, any> = {}, taken: Record<string, any> = {};
      f.damage.entries.forEach(x => { dmg[x.name] = x; (x.abilities || []).forEach(a => icon(a.name, a.icon)); });
      f.healing.entries.forEach(x => { heal[x.name] = x; (x.abilities || []).forEach(a => icon(a.name, a.icon)); });
      f.taken.entries.forEach(x => { taken[x.name] = x; (x.abilities || []).forEach(a => icon(a.name, a.icon)); });
      f.debuffs.auras.forEach(a => icon(a.name, a.abilityIcon));
      const players = Object.keys(r.id2class).filter(p => p in dmg || p in heal).sort();
      [f.damage.entries, f.healing.entries].forEach(list => list.forEach(x => {
        if (x.gear && r.id2class[x.name]) {
          const n = x.gear.filter((g: any) => g.permanentEnchant).length;
          if (!gearBest[x.name] || n >= gearBest[x.name].n) gearBest[x.name] = { entry: x, n };
        }
      }));
      const pullAuras: Record<string, Set<string>> = {}, gear: Record<string, any[]> = {};
      f.ci.forEach(ci => {
        const p = r.id2name[ci.sourceID]; if (!p) return;
        pullAuras[p] = new Set((ci.auras || []).map((a: any) => a.name || r.raw.auraNames[String(a.ability)] || ''));
        gear[p] = ci.gear || [];
      });
      const buffIv = trackedIdx ? trackedFightIntervals(trackedIdx, s, e) : fightBuffIntervals(f.buffEvents, f.ci.map(c => ({ ...c, auras: (c.auras || []).filter((a: any) => trackedNames.has(a.name || r.raw.auraNames[String(a.ability)])) })), s, e, r.id2name, r.raw.auraNames);
      const pots: Record<string, number> = {};
      r.raw.consEvents.forEach(x => {
        if (x.type === 'applybuff' && x.timestamp >= s && x.timestamp <= e && x.ability && POTION.has(x.ability.name)) { const p = r.id2name[x.targetID]; if (p) pots[p] = (pots[p] || 0) + 1; }
      });
      // deaths (a priest's Spirit of Redemption ending is not a second death)
      const deaths: any[] = [], seenD = new Set<string>();
      [...f.deaths.entries].sort((a, b) => a.timestamp - b.timestamp).forEach(d => {
        if (seenD.has(d.name) && !(d.killingBlow && d.killingBlow.name)) return;
        seenD.add(d.name); deaths.push(d);
      });
      const pullNo = allFights.filter(g => g.boss && g.name === f.name && g.start_time <= s).length;
      const pteam = pullTeam(r, f);
      const key = `${r.index}:${f.id}`;
      const td = deaths.filter(d => players.includes(d.name));
      const phaseList = (r.raw.fj.phases || []).find(x => x.boss === f.boss)?.phases;
      const phase = phaseList && typeof f.lastPhaseAsAbsoluteIndex === 'number' ? phaseList[f.lastPhaseAsAbsoluteIndex] || null : null;
      const bossCasts: Record<string, number[]> = {};
      (f.enemyCasts || []).forEach((c: any) => {
        if (c.type !== 'cast' || !c.ability || c.ability.name === 'Melee') return;
        icon(c.ability.name, c.ability.abilityIcon);
        (bossCasts[c.ability.name] = bossCasts[c.ability.name] || []).push(Math.round((c.timestamp - s) / 100) / 10);
      });
      const debuffGot: Record<string, Record<string, number>> = {};
      (f.enemyDebuffs || []).forEach((d: any) => {
        if (d.type !== 'applydebuff' || !d.ability) return;
        const p = r.id2name[d.targetID]; if (!p) return;
        icon(d.ability.name, d.ability.abilityIcon);
        const m = (debuffGot[p] = debuffGot[p] || {}); m[d.ability.name] = (m[d.ability.name] || 0) + 1;
      });
      const deathInfo: DeathInfo[] = td.map(d => {
        const kb = d.killingBlow && d.killingBlow.name;
        const recap = ((d.damage && d.damage.abilities) || []).slice().sort((a: any, b: any) => b.total - a.total)[0];
        if (d.killingBlow) icon(d.killingBlow.name, d.killingBlow.abilityIcon || d.killingBlow.icon);
        const took: [string, number][] = ((d.damage && d.damage.abilities) || []).slice().sort((a: any, b: any) => b.total - a.total).slice(0, 4).map((x: any) => { icon(x.name, x.icon); return [x.name, x.total] as [string, number]; });
        const saves: string[] = ((d.healing && d.healing.abilities) || []).map((x: any) => x.name as string).filter((n: string) => SELF_SAVE.test(n));
        const info: DeathInfo = { player: d.name, member: nickOf(d.name), t: Math.round((d.timestamp - s) / 1000), cause: kb || (recap ? recap.name : 'cause not logged'), killingBlow: !!kb };
        if (d.damage && typeof d.deathWindow === 'number') info.recap = { win: Math.round(d.deathWindow / 100) / 10, total: d.damage.total || 0, took, healed: (d.healing && d.healing.total) || 0, saves };
        return info;
      });
      // On a wipe, the deaths after the attempt was already lost are kept apart and not counted.
      const cut = f.kill ? deathInfo.length : wipeCut(deathInfo.map(d => d.t), players.length, WIPE);
      const counted = deathInfo.slice(0, cut), wipeDeaths = deathInfo.slice(cut);
      const countedNames = new Set(counted.map(d => d.player));
      pulls.push({
        key, report: r.index, fightId: f.id, team: pteam, boss: f.name, pull: pullNo, kill: !!f.kill, size: f.size, start: s, end: e, dur,
        raidDps: Math.round(sum(players.map(p => (dmg[p] ? dmg[p].total : 0))) / dur), raidHps: Math.round(sum(players.map(p => (heal[p] ? heal[p].total : 0))) / dur),
        deaths: counted, wipeDeaths, firstDeath: counted.length ? Math.min(...counted.map(d => d.t)) : null,
        hpLeft: f.kill ? 0 : typeof f.fightPercentage === 'number' ? f.fightPercentage / 10000 : null,
        gapBefore: prevEnd !== null ? rnd((s - prevEnd) / 60e3, 1) : null, players: players.length, phase, bossCasts, addShare: addShareOf(f),
      });
      prevEnd = e;
      if (f.kill) {
        const tot = f.debuffs.totalTime || 1, upt: Record<string, number> = {};
        f.debuffs.auras.forEach(a => { upt[a.name] = a.totalUptime / tot; });
        const uptime: Record<string, number> = {};
        BOSS_DEBUFFS.forEach(k => { uptime[k.name] = rnd(upt[k.name] || 0, 3); });
        debuffs.push({ report: r.index, team: pteam, boss: f.name, pullKey: key, uptime });
      }
      players.forEach(p => {
        const rr = roster[p];
        const cls = r.id2class[p] || rr?.cls || '';
        const specIcon = dmg[p]?.icon || heal[p]?.icon || r.specOf[p] || cls;
        const dd = dmg[p] ? dmg[p].total : 0, hh = heal[p] ? heal[p].total : 0;
        let role: Role = rr?.role || roleFromSpec(specIcon, cls);
        if (dd + hh > 50000 && role !== 'Tank') {
          if (role === 'Healer' && dd > hh) role = ['Druid', 'Priest', 'Shaman'].includes(cls) ? 'Ranged' : 'Melee';
          else if (role !== 'Healer' && hh > 3 * dd) role = 'Healer';
        }
        const dth = deaths.find(d => d.name === p);
        const dt = dth ? dth.timestamp : e;
        const act = Math.min(1, Math.max(dmg[p]?.activeTime || 0, heal[p]?.activeTime || 0) / Math.max(1, dt - s));
        const aur = new Set(pullAuras[p] || []);
        (CI[p] || []).forEach(([n, ivs]) => { if (ivs.some(([a, b]) => a <= s + PULL_WINDOW_MS && b >= s)) aur.add(n); });
        const g = gear[p] || [];
        const mh = g.length > 15 ? g[15].temporaryEnchant : null;
        const imb = [...aur].filter(n => IMBUE.has(n));
        const has = (S: Set<string>) => [...aur].filter(n => S.has(n)).sort().join(', ');
        const oh = heal[p] ? heal[p].overheal || 0 : 0;
        const buffs: Record<string, number> = {};
        TRACKED_BUFFS.forEach(b => {
          const iv = b.auras.flatMap(a => buffIv[p + '|' + a] || []);
          buffs[b.label] = rnd(coverage(iv, s, dth ? dt : e), 3);
        });
        const tk: Record<string, number> = {};
        ((taken[p] && taken[p].abilities) || []).forEach((a: any) => { if (!NEVER_AVOIDABLE.has(a.name)) tk[a.name] = (tk[a.name] || 0) + a.total; });
        rows.push({
          report: r.index, team: rowTeam(r, f, p), boss: f.name, pull: pullNo, pullKey: key, kill: !!f.kill, size: f.size, fightId: f.id,
          player: p, member: nickOf(p), cls, spec: specIcon, role, dur,
          dps: Math.round(dd / dur), hps: Math.round(hh / dur), perf: null, pct: null, overheal: hh + oh ? oh / (hh + oh) : 0, active: act,
          died: countedNames.has(p), wiped: !!dth && !countedNames.has(p), deathS: dth ? Math.round((dth.timestamp - s) / 1000) : null,
          flask: has(FLASK), battle: has(BATTLE_ELIXIR), guardian: has(GUARDIAN_ELIXIR), food: has(FOOD),
          weapon: mh ? TEMP_ENCHANT[mh] || 'Enchant ' + mh : imb.join(', '), potions: pots[p] || 0,
          buffs, taken: tk, takenTotal: taken[p] ? taken[p].total : 0, debuffsGot: debuffGot[p] || {}, ilvl: dmg[p]?.itemLevel || heal[p]?.itemLevel || 0,
          by: byName(((role === 'Healer' ? heal[p] : dmg[p])?.abilities || []) as any[], icon),
          wfDmg: sum(((dmg[p] && dmg[p].abilities) || []).filter((x: any) => WINDFURY_PROC.has(x.name)).map((x: any) => x.total)),
          whiteDmg: sum(((dmg[p] && dmg[p].abilities) || []).filter((x: any) => x.name === 'Melee').map((x: any) => x.total)),
        });
        // Warcraft Logs percentile for this pull
        if (f.kill) {
          const metric = role === 'Healer' ? 'hps' : 'dps';
          const list = (r.raw.parses[p] || {})[metric] || [];
          const abs = r.raw.fj.start + s;
          const hit = list.find((x: any) => x.reportID === r.raw.code && x.fightID === f.id) || list.find((x: any) => x.encounterID === f.boss && Math.abs(x.startTime - abs) < 120e3);
          if (hit && typeof hit.percentile === 'number') rows[rows.length - 1].pct = hit.percentile;
        }
      });
    });

    // ---- time per raid section (20-man, 40-man)
    const sizes = [...new Set(r.fights.map(f => f.size))].sort((a, b) => a - b);
    sizes.forEach(size => {
      const bosses = r.fights.filter(f => f.size === size).sort((a, b) => a.start_time - b.start_time);
      const a0 = bosses[0].start_time, a1 = bosses[bosses.length - 1].end_time;
      const allc = allFights.filter(f => f.start_time >= a0 && f.start_time <= a1 && !(f.boss && r.skipped.has(f.id)));
      const combat = sum(allc.map(f => f.end_time - f.start_time)), bossc = sum(bosses.map(f => f.end_time - f.start_time));
      const team = size === 40 && mode === 'teams' ? 'Both (40)' : r.label;
      const pp = pulls.filter(p => p.report === r.index && p.size === size);
      const deaths = sum(pp.map(p => p.deaths.length));
      const killsDps = pp.filter(p => p.kill).map(p => p.raidDps);
      const span = (a1 - a0) / 60e3, idle = Math.max(0, (a1 - a0 - combat) / 60e3);
      sections.push({
        report: r.index, team, section: `${size}-man`, size, pulls: bosses.length, kills: bosses.filter(b => b.kill).length, wipes: bosses.filter(b => !b.kill).length,
        spanMin: rnd(span, 1), bossMin: rnd(bossc / 60e3, 1), trashMin: rnd((combat - bossc) / 60e3, 1), idleMin: rnd(idle, 1), downtimePct: span ? idle / span : 0,
        deaths, wipeDeaths: sum(pp.map(p => p.wipeDeaths.length)), deathsPerPull: bosses.length ? deaths / bosses.length : 0, avgKillDps: killsDps.length ? Math.round(mean(killsDps)!) : null, firstPull: a0, lastEnd: a1,
      });
    });
  });

  // ---------------------------------------------------------------- performance vs average on kills
  // DPS: against the median of the same class (and role) on that boss across both logs. With fewer than
  // PERF_MIN_PEERS of that class on the kill, against the same role (melee or ranged), then all DPS.
  // Healers: within their own team (40-man pooled).
  const grp: Record<string, number[]> = {};
  const push = (k: string, v: number) => (grp[k] = grp[k] || []).push(v);
  const healKey = (r: Row) => `${r.boss}|hps|${r.size === 40 ? '' : r.team}`;
  rows.forEach(r => {
    if (!r.kill || r.role === 'Tank') return;
    if (r.role === 'Healer') push(healKey(r), r.hps);
    else { push(`${r.boss}|cls|${r.cls}|${r.role}`, r.dps); push(`${r.boss}|role|${r.role}`, r.dps); push(`${r.boss}|dps`, r.dps); }
  });
  rows.forEach(r => {
    if (!r.kill || r.role === 'Tank') return;
    let g: number[] | undefined, vs = '';
    if (r.role === 'Healer') { g = grp[healKey(r)]; vs = 'team healer'; }
    else {
      const c = grp[`${r.boss}|cls|${r.cls}|${r.role}`], ro = grp[`${r.boss}|role|${r.role}`];
      if (c && c.length >= PERF_MIN_PEERS) { g = c; vs = r.cls; }
      else if (ro && ro.length >= PERF_MIN_PEERS) { g = ro; vs = r.role.toLowerCase(); }
      else { g = grp[`${r.boss}|dps`]; vs = 'DPS'; }
    }
    const m = g ? median(g) : 0;
    r.perf = m ? (r.role === 'Healer' ? r.hps : r.dps) / m : null;
    r.perfVs = vs; r.perfPeers = g ? g.length : 0;
  });

  const fightReps = reps.map(r => ({ raw: r.raw, fights: r.fights, allName: r.allName, index: r.index }));
  const healers = healerKills(fightReps, rows);
  const gear = gearAudit(gearBest, rows);
  const why = explainDps(fightReps, rows, nickOf);
  const rot = rotationByPlayer(reps.map(r => ({ raw: r.raw, fights: r.fights, index: r.index, id2name: r.id2name })), rows, nickOf);
  rot.bands.forEach(b => { (b.row.dotBands = b.row.dotBands || {})[b.ability] = b.list; });
  const cast = attachCasts(reps, rows, icon, rot.isDot);
  rows.forEach(r => { const pr = self.procs[`${r.report}|${r.fightId}|${r.player}`]; if (pr) r.procs = pr; });

  // ---------------------------------------------------------------- per player per team
  const byPlayer: Record<string, Row[]> = {};
  rows.forEach(r => { const k = `${r.team}|${r.player}`; (byPlayer[k] = byPlayer[k] || []).push(r); });
  const players: PlayerSummary[] = Object.keys(byPlayer).map(k => {
    const rs = byPlayer[k], kills = rs.filter(r => r.kill), n = rs.length;
    const rc: Record<string, number> = {};
    rs.forEach(r => { rc[r.role] = (rc[r.role] || 0) + 1; });
    const role = topKey(rc) as Role;
    const cls = rs[0].cls, ch = rs[0].player;
    const perf = kills.filter(r => r.perf).map(r => r.perf!);
    const cons = { flask: rs.filter(r => r.flask).length, food: rs.filter(r => r.food).length, weapon: rs.filter(r => r.weapon).length, elixir: rs.filter(r => r.battle || r.guardian).length };
    const noWeapon = cls === 'Hunter' || (cls === 'Druid' && role === 'Melee');
    const flaskUnknown = cls !== 'Hunter' && cons.flask === 0 && !!reports[rs[0].report]?.flaskBlind;
    const need: (keyof typeof cons)[] = [...(cls !== 'Hunter' && !flaskUnknown ? ['flask' as const] : []), 'food', ...(role !== 'Healer' ? ['elixir' as const] : []), ...(!noWeapon ? ['weapon' as const] : [])];
    const score = need.length ? sum(need.map(x => cons[x])) / (need.length * n) : 1;
    const pc = (x: keyof typeof cons) => cons[x] / n;
    const miss: string[] = [];
    ([['flask', 'flask'], ['elixir', 'elixir'], ['food', 'food'], ['weapon', 'weapon oil/stone']] as const).forEach(([x, label]) => {
      if (x === 'flask' && (cls === 'Hunter' || flaskUnknown)) return;
      if (x === 'weapon' && noWeapon) return;
      if (x === 'elixir' && role === 'Healer') { if (!cons[x]) miss.push('no elixir (optional)'); return; }
      if (pc(x) < 1) miss.push(cons[x] ? `${label} (${Math.round(100 * pc(x))}%)` : `no ${label}`);
    });
    const wc: Record<string, number> = {};
    rs.forEach(r => { if (r.weapon) wc[r.weapon] = (wc[r.weapon] || 0) + 1; });
    const w = topKey(wc) || '';
    let upg = '';
    if (!(cls === 'Hunter' && role === 'Ranged') && !(cls === 'Druid' && role === 'Melee')) {
      const plusW = WEAPON_UPGRADE[w] ? '; ' + WEAPON_UPGRADE[w] : '';
      if (role !== 'Healer' && !cons.elixir) upg = 'Add a battle elixir' + plusW;
      else if (!cons.food) upg = 'Food every pull' + plusW;
      else if (role === 'Healer' && pc('elixir') < 0.5) upg = "Add Mageblood or Cleric's elixir" + plusW;
      else if (WEAPON_UPGRADE[w]) upg = `Upgrade ${w} to ${WEAPON_UPGRADE[w]}`;
    }
    const best = kills.filter(r => r.perf).sort((a, b) => b.perf! - a.perf!);
    const g = gear[ch];
    const hs = healers.filter(h => h.player === ch && h.team === rs[0].team);
    let healer: PlayerSummary['healer'];
    if (hs.length) {
      const alive = hs.filter(h => h.died === null && h.end !== null);
      const m: Record<string, { oh: number; tot: number }> = {};
      const rawSp = raws[rs[0].report]?.healerSpells[ch] || {};
      Object.keys(rawSp).forEach(nm => { m[nm] = { oh: rawSp[nm].overheal, tot: rawSp[nm].total }; });
      healer = {
        hpm: sum(hs.map(h => h.hps * h.dur)) / Math.max(1, sum(hs.map(h => h.spent))),
        end: mean((alive.length ? alive : hs).map(h => h.end || 0)), oom20: hs.filter(h => h.oom >= 20).length,
        pots: sum(hs.map(h => h.pots)), runes: sum(hs.map(h => h.runes)), timing: healerTiming(hs), top: topSpell(m, true),
      };
    }
    const avgPerf = perf.length ? mean(perf) : null;
    const vsCount: Record<string, number> = {};
    kills.forEach(r => { if (r.perfVs) vsCount[r.perfVs] = (vsCount[r.perfVs] || 0) + 1; });
    const perfVs = Object.keys(vsCount).sort((x, y) => vsCount[y] - vsCount[x])[0] || '';
    const pcts = kills.filter(r => r.pct !== null).map(r => r.pct!);
    const activeK = kills.length ? mean(kills.map(r => r.active)) : null;
    const killDeaths = kills.filter(r => r.died).length;
    const buffs: Record<string, number> = {};
    TRACKED_BUFFS.forEach(b => {
      const applies = b.who === 'all' || (b.who === 'melee' && (role === 'Melee' || role === 'Tank')) || (b.who === 'physical' && (role === 'Melee' || role === 'Tank' || cls === 'Hunter')) || (b.who === 'mana' && MANA_CLASSES.has(cls) && !(cls === 'Paladin' && role !== 'Healer'));
      if (applies) buffs[b.label] = mean(rs.map(r => r.buffs[b.label] || 0)) || 0;
    });
    const flags: string[] = [];
    if (avgPerf && kills.length >= 2 && avgPerf >= 1.15) flags.push('Standout');
    if (avgPerf && kills.length >= 2 && avgPerf < 0.85) flags.push('Below average');
    if (activeK !== null && kills.length >= 2 && (role === 'Melee' || role === 'Ranged') && activeK < 0.88) flags.push('Gaps in activity');
    if (score < 0.9) flags.push('Consumables');
    if (killDeaths >= 2) flags.push('Deaths on kills');
    if (g && g.missing.length >= 3) flags.push('Enchants');
    return {
      key: k, report: rs[0].report, team: rs[0].team, player: ch, member: rs[0].member, cls, spec: g?.spec || rs[0].spec.replace('-', ' '), role,
      pulls: n, kills: kills.length, perf: avgPerf, perfVs,
      bestKill: best.length ? `${Math.round(100 * best[0].perf!)}% ${best[0].boss}` : '', lowestKill: best.length ? `${Math.round(100 * best[best.length - 1].perf!)}% ${best[best.length - 1].boss}` : '',
      pct: pcts.length ? mean(pcts) : null, bestPct: pcts.length ? Math.max(...pcts) : null, medianPct: pcts.length ? median(pcts) : null,
      active: activeK, deaths: rs.filter(r => r.died).length, killDeaths, overheal: role === 'Healer' && kills.length ? mean(kills.map(r => r.overheal)) : null,
      flaskPct: cls === 'Hunter' || flaskUnknown ? null : pc('flask'), ...(flaskUnknown ? { flaskUnknown } : {}), elixirPct: pc('elixir'), foodPct: pc('food'), weaponPct: noWeapon ? null : pc('weapon'),
      consScore: score, consMissing: miss.join(', ') || 'All covered', consUpgrade: upg,
      ilvl: g?.ilvl || Math.round(mean(rs.map(r => r.ilvl)) || 0), enchantPct: g && g.expected ? g.done / g.expected : null, gear: g, explain: why[ch],
      ...(rot.by[k] ? { rotation: rot.by[k] } : {}),
      healer, buffs, takenTotal: sum(rs.map(r => r.takenTotal)), flags,
    };
  });
  const order = (t: string) => { const i = labels.indexOf(t); return i < 0 ? 9 : i; };
  players.sort((a, b) => order(a.team) - order(b.team) || a.member.localeCompare(b.member));

  const buffsSeen = TRACKED_BUFFS.map(b => b.label).filter(l => rows.some(r => (r.buffs[l] || 0) > 0));
  if (windfuryEstimate(players, rows)) buffsSeen.unshift('Windfury');
  const bosses = bossOrder.map(b => bossKnowledge(b, pulls, rows));
  return { version: 2, createdAt: Date.now(), mode, hasRotation: rot.hasData, hasCasts: cast.hasCasts, hasWipeCasts: cast.hasWipeCasts, hasSelfBuffs: self.has, hasHits: cast.hasHits, abil: cast.abil, cdGap: cast.cdGap, reports, sections, pulls, timeline, debuffs, rows, players, healers, icons, buffsSeen, bossOrder, bossIds, bosses };
}

/**
 * Windfury uptime estimate (see WINDFURY_CLASSES in config/game.ts). A player's Windfury-to-white damage
 * ratio is compared with the best-placed players of the same class on the night (90th percentile of those
 * who had any), taken as about 100% uptime. Same class, because weapon speed and dual-wielding change the
 * ratio. Returns true if anyone had Windfury.
 */
function windfuryEstimate(players: PlayerSummary[], rows: Row[]) {
  const ratio = (team: string, player: string) => {
    const rs = rows.filter(r => r.team === team && r.player === player);
    const white = sum(rs.map(r => r.whiteDmg));
    return white > 20000 ? sum(rs.map(r => r.wfDmg)) / white : null;
  };
  const list = players.filter(p => WINDFURY_CLASSES.has(p.cls) && (p.role === 'Melee' || p.role === 'Tank')).map(p => ({ p, r: ratio(p.team, p.player) }));
  const refOf = (xs: (number | null)[]) => {
    const had = xs.filter((r): r is number => r !== null && r > 0.01).sort((a, b) => a - b);
    return had.length < 2 ? null : had[Math.min(had.length - 1, Math.floor(0.9 * (had.length - 1) + 0.5))];
  };
  const all = refOf(list.map(x => x.r));
  if (all === null) return false;
  const byClass: Record<string, number | null> = {};
  [...new Set(list.map(x => x.p.cls))].forEach(c => { byClass[c] = refOf(list.filter(x => x.p.cls === c).map(x => x.r)); });
  list.forEach(({ p, r }) => { if (r !== null) p.buffs.Windfury = Math.min(1, r / (byClass[p.cls] ?? all)); });
  return true;
}
