/**
 * Fetches everything the analyser needs for one report from Warcraft Logs (v1 API).
 * Nothing here interprets the data; see src/analysis for that.
 *
 * Warcraft Logs allows about 800 requests an hour per key, so whole-night event streams are used
 * wherever possible (one request per few thousand events) instead of one request per pull.
 */
import { CONSUMABLES, COOLDOWNS, IMBUE, MIN_RAID_SIZE, POTION, TRACKED_BUFFS } from '../config/game';
import { Wcl } from './wcl';

export interface Friendly { id: number; guid: number; name: string; type: string; icon?: string; server?: string; region?: string; fights: { id: number }[] }
export interface FightInfo {
  id: number; boss: number; name: string; size: number; kill?: boolean; start_time: number; end_time: number;
  fightPercentage?: number; bossPercentage?: number; difficulty?: number; lastPhaseAsAbsoluteIndex?: number;
}
export interface FightList {
  title: string; owner: string; start: number; end: number; zone: number;
  fights: (FightInfo & { boss: number })[]; friendlies: Friendly[]; enemies: any[]; friendlyPets: any[];
  phases?: { boss: number; phases: string[] }[];
}
export interface TableEntry { name: string; id: number; guid: number; type: string; icon?: string; itemLevel?: number; total: number; activeTime?: number; overheal?: number; abilities?: { name: string; guid: number; total: number; type: number; icon?: string }[]; gear?: any[] }
export interface RawFight extends FightInfo {
  damage: { entries: TableEntry[]; totalTime: number };
  healing: { entries: TableEntry[]; totalTime: number };
  taken: { entries: TableEntry[]; totalTime: number };
  /** Debuffs on the boss (kills, and wipes of half a minute or more). */
  debuffs: { auras: { name: string; guid: number; totalUptime: number; abilityIcon?: string; bands?: { startTime: number; endTime: number }[] }[]; totalTime: number };
  deaths: { entries: any[] };
  ci: any[];
  /** Friendly casts with mana readings (kills only). */
  casts?: any[];
  /** Tracked class buff events inside the pull. */
  buffEvents: any[];
  /** What the boss and its adds cast. */
  enemyCasts: any[];
  /** Debuffs that enemies put on players. */
  enemyDebuffs: any[];
  /** Buffs each player put on themselves in this fight (gains and losses). Missing on nights fetched before this was tracked. */
  selfBuffs?: any[];
  /** Every spell a player started to cast in this fight (to find cancelled casts). Missing on nights fetched before this was tracked. */
  begins?: any[];
  /** Attacks that missed, were dodged, parried or fully resisted (hitType 0, 7, 8, 14). Missing on nights fetched before this was tracked. */
  missed?: any[];
  /** Debuffs players put on enemies, with who applied them (kills only; absent in nights fetched before DoT uptime existed). */
  playerDebuffs?: any[];
  /** The same two streams for wipes of 30 seconds or more (absent in nights fetched before attempt breakdowns existed). */
  wipeCasts?: any[];
  wipeDebuffs?: any[];
}
export interface RawReport {
  code: string;
  fj: FightList;
  fights: RawFight[];
  /** Whole-night consumable, potion and imbue buff events. */
  consEvents: any[];
  /** Whole-night class buff events (Battle Shout, Fortitude...), so a buff cast before a pull still counts in it. */
  trackedEvents?: any[];
  /** Aura guid -> name for the whole report (fills names the pull snapshot leaves out). */
  auraNames: Record<string, string>;
  /** Encounter id -> Warcraft Logs zone id. */
  encounterZone: Record<number, number>;
  /** Character -> metric -> parse list (with percentiles). */
  parses: Record<string, Record<string, any[]>>;
  /** Healer -> spell -> {total, overheal} over the night's boss kills. */
  healerSpells: Record<string, Record<string, { total: number; overheal: number }>>;
  /** True when Warcraft Logs stopped the percentile look-ups part way (some players have none). */
  parsesLimited?: boolean;
  fetchedAt: number;
}

export type Progress = (msg: string) => void;

const quote = (names: Iterable<string>) => '("' + [...names].map(n => n.replace(/"/g, '\\"')).join('","') + '")';
const isLive = (fj: FightList) => Date.now() - fj.end < 30 * 60e3;

let zonesCache: Promise<Record<number, number>> | null = null;
export function encounterZones(wcl: Wcl): Promise<Record<number, number>> {
  if (!zonesCache) {
    zonesCache = wcl.get<any[]>('zones').then(zs => {
      const m: Record<number, number> = {};
      zs.forEach(z => (z.encounters || []).forEach((e: any) => { m[e.id] = z.id; }));
      return m;
    });
    zonesCache.catch(() => { zonesCache = null; });
  }
  return zonesCache;
}

/** The fight list of a log that is still being uploaded keeps growing, so it is never cached. */
export const fetchFightList = (wcl: Wcl, code: string) => wcl.get<FightList>(`report/fights/${code}`, {}, false);

/**
 * skip: boss fight ids not to fetch (the 40-man that is already in the other team's log).
 */
export async function fetchReport(wcl: Wcl, code: string, fj: FightList, skip: Set<number>, progress: Progress = () => {}): Promise<RawReport> {
  const cacheable = !isLive(fj);
  const bosses = fj.fights.filter(f => f.boss && (f.size || 0) >= MIN_RAID_SIZE && !skip.has(f.id));
  const bossIds = new Set(bosses.map(f => f.id));
  const encounterZone = await encounterZones(wcl);
  const whole = { start: 0, end: fj.end - fj.start };
  const byFight = (events: any[]) => { const m: Record<number, any[]> = {}; events.forEach(e => { if (bossIds.has(e.fight)) (m[e.fight] = m[e.fight] || []).push(e); }); return m; };

  progress(`${code}: ${bosses.length} boss pulls`);
  const trackedNames = new Set(TRACKED_BUFFS.flatMap(b => b.auras));
  // Some cooldowns (Combustion on Forever) log no button press at all, only the buff they put on the player,
  // so the cooldown names ride along on the same whole-night buff request.
  const cdNames = new Set(Object.values(COOLDOWNS).flat());
  const buffNames = new Set([...CONSUMABLES, ...POTION, ...IMBUE, ...trackedNames, ...cdNames]);
  const [buffEv, summary, enemyCasts, enemyDebuffs, deathsAll, buffTable, selfAll, beginAll, missAll] = await Promise.all([
    wcl.events('buffs', code, whole.start, whole.end, { filter: `ability.name in ${quote(buffNames)}` }, cacheable),
    wcl.events('summary', code, whole.start, whole.end, { filter: 'type = "combatantinfo"' }, cacheable),
    wcl.events('casts', code, whole.start, whole.end, { hostility: 1, filter: 'type = "cast"' }, cacheable),
    wcl.events('debuffs', code, whole.start, whole.end, { filter: 'source.disposition = "enemy"' }, cacheable),
    allDeaths(wcl, code, whole.start, whole.end, cacheable),
    wcl.get(`report/tables/buffs/${code}`, whole, cacheable),
    // every buff a player put on themselves: finds cooldowns and procs that log no button press (not kept in the cache: it is large)
    wcl.events('buffs', code, whole.start, whole.end, { filter: 'type in ("applybuff","removebuff") and source.id = target.id and source.type = "player"' }, false).catch(() => [] as any[]),
    // every spell a player started to cast, to find the ones that were cancelled (large, so not kept in the cache)
    wcl.events('casts', code, whole.start, whole.end, { filter: 'type = "begincast"' }, false).catch(() => null),
    // every attack that missed, was dodged, parried or resisted (the filter's own numbering; checked against Warcraft Logs' hit tables)
    wcl.events('damage-done', code, whole.start, whole.end, { filter: 'hitType = 0 or hitType = 7 or hitType = 8 or hitType = 14' }, false).catch(() => null),
  ]);
  const beginBy = byFight((beginAll || []).map((e: any) => ({ timestamp: e.timestamp, sourceID: e.sourceID, fight: e.fight, ability: { name: e.ability?.name } })));
  const missBy = byFight((missAll || []).filter((e: any) => e.sourceIsFriendly === true && e.targetIsFriendly === false).map((e: any) => ({ sourceID: e.sourceID, fight: e.fight, hitType: e.hitType, ability: { name: e.ability?.name } })));
  const selfBy = byFight(selfAll.filter((e: any) => e.sourceID !== undefined).map((e: any) => ({ timestamp: e.timestamp, type: e.type, sourceID: e.sourceID, fight: e.fight, ability: { name: e.ability?.name, abilityIcon: e.ability?.abilityIcon } })));
  const ciBy = byFight(summary), ecBy = byFight(enemyCasts), edBy = byFight(enemyDebuffs);
  const tracked = buffEv.filter(e => trackedNames.has(e.ability?.name));
  const cdBuffs = buffEv.filter(e => e.type === 'applybuff' && e.sourceID === e.targetID && cdNames.has(e.ability?.name));
  const deathBy: Record<number, any[]> = {};
  deathsAll.forEach((d: any) => { (deathBy[d.fight] = deathBy[d.fight] || []).push(d); });

  const fights: RawFight[] = await Promise.all(bosses.map(async f => {
    const p = { start: f.start_time, end: f.end_time };
    // wipes of half a minute or more get the same detail as kills
    const longWipe = !f.kill && f.end_time - f.start_time >= 30000;
    const [damage, healing, taken, debuffs, casts, playerDebuffs] = await Promise.all([
      wcl.get(`report/tables/damage-done/${code}`, p, cacheable),
      wcl.get(`report/tables/healing/${code}`, p, cacheable),
      wcl.get(`report/tables/damage-taken/${code}`, p, cacheable),
      f.kill || longWipe ? wcl.get(`report/tables/debuffs/${code}`, { ...p, hostility: 1 }, cacheable) : Promise.resolve({ auras: [], totalTime: 1 }),
      f.kill ? wcl.events('casts', code, f.start_time, f.end_time, { filter: 'type = "cast"' }, cacheable) : Promise.resolve(undefined),
      f.kill ? wcl.events('debuffs', code, f.start_time, f.end_time, { hostility: 1 }, cacheable).then(slimDebuffs) : Promise.resolve(undefined),
    ]);
    // a wipe's cast-by-cast detail is kept apart so the kill-only sums don't change
    const [wipeCasts, wipeDebuffs] = longWipe ? await Promise.all([
      wcl.events('casts', code, f.start_time, f.end_time, { filter: 'type = "cast"' }, cacheable).then(slimCasts),
      wcl.events('debuffs', code, f.start_time, f.end_time, { hostility: 1 }, cacheable).then(slimDebuffs),
    ]) : [undefined, undefined];
    const withBuffCasts = (list: any[] | undefined) => list && addBuffCasts(list, cdBuffs, f.start_time, f.end_time);
    return {
      ...f, damage, healing, taken, debuffs, casts: withBuffCasts(casts), playerDebuffs, wipeCasts: withBuffCasts(wipeCasts), wipeDebuffs, deaths: { entries: deathBy[f.id] || [] },
      ci: (ciBy[f.id] || []).filter(e => e.timestamp <= f.start_time + 5000),
      buffEvents: tracked.filter(e => e.timestamp >= f.start_time && e.timestamp <= f.end_time),
      enemyCasts: ecBy[f.id] || [], enemyDebuffs: edBy[f.id] || [], selfBuffs: selfAll.length ? selfBy[f.id] || [] : undefined,
      begins: beginAll ? beginBy[f.id] || [] : undefined, missed: missAll ? missBy[f.id] || [] : undefined,
    } as RawFight;
  }));

  const auraNames: Record<string, string> = {};
  (buffTable.auras || []).forEach((a: any) => { auraNames[String(a.guid)] = a.name; });
  const consNames = new Set([...CONSUMABLES, ...POTION, ...IMBUE]);
  return { code, fj, fights, consEvents: buffEv.filter(e => consNames.has(e.ability?.name)), trackedEvents: tracked, auraNames, encounterZone, parses: {}, healerSpells: {}, fetchedAt: Date.now() };
}

/** Keeps only what DoT uptime needs from each debuff event, so a saved night stays small. */
/** Casts kept small; `r` is the caster's rage or energy as the button was pressed: [amount, max, type (1 rage, 3 energy), cost]. */
/**
 * A cooldown that shows only as a self-buff counts as pressed when the buff goes on: one cast is added for each
 * time it was gained in the fight, unless the log already has a press of that name by that player in the fight.
 */
export function addBuffCasts(casts: any[], cdBuffs: any[], start: number, end: number): any[] {
  const pressed = new Set(casts.map(c => `${c.sourceID}|${c.ability?.name}`));
  const extra = cdBuffs
    .filter(e => e.timestamp >= start && e.timestamp <= end && !pressed.has(`${e.sourceID}|${e.ability?.name}`))
    .map(e => ({ timestamp: e.timestamp, type: 'cast', sourceID: e.sourceID, fromBuff: true, ability: { name: e.ability?.name, abilityIcon: e.ability?.abilityIcon } }));
  return extra.length ? [...casts, ...extra].sort((x, y) => x.timestamp - y.timestamp) : casts;
}

const slimCasts = (evs: any[]) => evs.map(e => {
  const cr = e.resourceActor === 1 ? (e.classResources || []).find((c: any) => c.type === 1 || c.type === 3) : undefined;
  return { timestamp: e.timestamp, type: e.type, sourceID: e.sourceID, ability: { name: e.ability?.name, abilityIcon: e.ability?.abilityIcon }, ...(cr ? { r: [cr.amount, cr.max, cr.type, cr.cost || 0] } : {}) };
});
const slimDebuffs = (evs: any[]) => evs.map(e => ({ timestamp: e.timestamp, type: e.type, sourceID: e.sourceID, targetID: e.targetID, targetInstance: e.targetInstance, ability: { name: e.ability?.name, abilityIcon: e.ability?.abilityIcon } }));

/** The deaths table returns at most 200 deaths, so a long night is read in parts. */
async function allDeaths(wcl: Wcl, code: string, start: number, end: number, cacheable: boolean) {
  const seen = new Set<string>();
  const out: any[] = [];
  let cur = start;
  for (let guard = 0; guard < 30; guard++) {
    const d = await wcl.get<any>(`report/tables/deaths/${code}`, { start: cur, end }, cacheable);
    const list: any[] = d.entries || [];
    let added = 0;
    list.forEach(e => { const k = `${e.name}|${e.timestamp}`; if (!seen.has(k)) { seen.add(k); out.push(e); added++; } });
    if (list.length < 200 || !added) break;
    cur = Math.max(...list.map(e => e.timestamp));
  }
  return out;
}

/** Second pass: healing by spell for each healer over the night's boss kills (for "top overheal spell"). */
export async function fetchHealerSpells(wcl: Wcl, raw: RawReport, healers: string[]) {
  const idOf: Record<string, number> = {};
  raw.fj.friendlies.forEach(f => { idOf[f.name] = f.id; });
  const kills = raw.fights.filter(f => f.kill).map(f => f.id);
  if (!kills.length) return;
  await Promise.all(healers.map(async h => {
    const id = idOf[h];
    if (id === undefined) return;
    const d = await wcl.get(`report/tables/healing/${raw.code}`, { start: 0, end: raw.fj.end - raw.fj.start, sourceid: id, filter: `fight in (${kills.join(',')})` }, !isLive(raw.fj));
    const m: Record<string, { total: number; overheal: number }> = {};
    (d.entries || []).forEach((e: any) => { m[e.name] = { total: e.total || 0, overheal: e.overheal || 0 }; });
    raw.healerSpells[h] = m;
  }));
}

export interface ParseStatus { wanted: number; done: number; limited: boolean }

/**
 * Second pass: Warcraft Logs parses (percentiles) for every character, across all the night's logs at once.
 * One request per character per raid zone (a character in both logs is asked for once); 'main' only asks for
 * each log's zone with the most pulls. Percentile look-ups have a much smaller allowance than other requests,
 * so they run two at a time and stop as soon as Warcraft Logs says no. Answers are saved, so running the night
 * again only asks for the ones still missing.
 */
export async function fetchParses(wcl: Wcl, raws: RawReport[], charsPer: { name: string; healer: boolean }[][], scope: 'main' | 'all', progress: Progress = () => {}): Promise<ParseStatus> {
  type Job = { name: string; server: string; region: string; zone: number; metric: 'dps' | 'hps'; tag: string; into: RawReport[] };
  const jobs = new Map<string, Job>();
  raws.forEach((raw, i) => {
    raw.parsesLimited = false;
    const counts: Record<number, number> = {};
    raw.fights.forEach(f => { const z = raw.encounterZone[f.boss]; if (z) counts[z] = (counts[z] || 0) + 1; });
    const zones = Object.keys(counts).map(Number).sort((a, b) => counts[b] - counts[a]).slice(0, scope === 'main' ? 1 : 9);
    const byName: Record<string, Friendly> = {};
    raw.fj.friendlies.forEach(f => { byName[f.name] = f; });
    // A character's parses cover every night in the zone, and Warcraft Logs ranks kills a while after upload.
    // So they are saved for the rest of the day, and for good once the log is two days old.
    const tag = Date.now() - raw.fj.end > 2 * 86400e3 ? 'final' : new Date().toISOString().slice(0, 10);
    (charsPer[i] || []).forEach(c => {
      const fr = byName[c.name];
      if (!fr || !fr.server) return;
      const metric = c.healer ? 'hps' : 'dps';
      zones.forEach(zone => {
        const key = `${c.name}|${fr.server}|${zone}|${metric}`;
        const j = jobs.get(key);
        if (j) { if (!j.into.includes(raw)) j.into.push(raw); if (tag !== 'final') j.tag = tag; }
        else jobs.set(key, { name: c.name, server: fr.server!, region: fr.region || 'EU', zone, metric, tag, into: [raw] });
      });
    });
  });
  const list = [...jobs.values()];
  const status: ParseStatus = { wanted: list.length, done: 0, limited: false };
  progress(`Warcraft Logs percentiles for ${list.length} players`);
  const run = async (j: Job) => {
    try {
      const got = await wcl.get<any[]>(`parses/character/${encodeURIComponent(j.name)}/${encodeURIComponent(j.server)}/${encodeURIComponent(j.region)}`, { zone: j.zone, metric: j.metric }, true, j.tag);
      j.into.forEach(raw => { const m = (raw.parses[j.name] = raw.parses[j.name] || {}); m[j.metric] = (m[j.metric] || []).concat(Array.isArray(got) ? got : []); });
      status.done++;
    } catch (e: any) {
      if (e && e.status === 429) { status.limited = true; j.into.forEach(raw => { raw.parsesLimited = true; }); }
      else status.done++; // a character with no rankings answers with an error; nothing more to fetch
    }
    progress(`Warcraft Logs percentiles: ${status.done} of ${status.wanted}`);
  };
  let next = 0;
  const worker = async () => { while (next < list.length && !status.limited) await run(list[next++]); };
  await Promise.all([worker(), worker()]);
  return status;
}

/** Decide which 40-man fights in later logs are the same raid as one already in an earlier log. */
export function duplicateFortyMan(lists: FightList[]): Set<number>[] {
  const seen: { name: string; abs: number; end: number; size: number; who: Set<string> }[] = [];
  return lists.map(fj => {
    const skip = new Set<number>();
    fj.fights.forEach(f => {
      // The 40-man is in both teams' logs. A smaller raid can also be logged twice (two people logging the same run):
      // that needs the same boss at the same moment with mostly the same players, since two groups can pull the same boss at once.
      if (!f.boss || (f.size || 0) < MIN_RAID_SIZE) return;
      const abs = fj.start + f.start_time, end = fj.start + f.end_time;
      const who = new Set(fj.friendlies.filter(fr => fr.type !== 'Pet' && fr.type !== 'NPC' && fr.fights.some(x => x.id === f.id)).map(fr => fr.name));
      const same = seen.some(s => {
        if (s.name !== f.name) return false;
        if (f.size === 40) return Math.abs(s.abs - abs) < 120e3;
        if (Math.abs(s.abs - abs) > 15e3 || Math.abs(s.end - end) > 15e3) return false;
        const shared = [...who].filter(n => s.who.has(n)).length;
        return shared >= 0.6 * Math.max(1, Math.min(who.size, s.who.size));
      });
      if (same) skip.add(f.id);
      else seen.push({ name: f.name, abs, end, size: f.size || 0, who });
    });
    return skip;
  });
}
