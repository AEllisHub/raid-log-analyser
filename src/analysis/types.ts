import type { Role } from '../config/game';

export interface RosterEntry { nick: string; role?: Role; cls?: string; alt?: boolean; offRole?: Role }
/** Character name -> roster entry. */
export type Roster = Record<string, RosterEntry>;

export interface ReportMeta {
  code: string; label: string; title: string; owner: string; start: number; end: number; date: string; zoneName: string; index: number;
  /** This log's pull snapshots leave out the new Forever flasks, so a missing flask can't be confirmed. */
  flaskBlind?: boolean;
}

export interface Section {
  report: number; team: string; section: string; size: number; pulls: number; kills: number; wipes: number;
  spanMin: number; bossMin: number; trashMin: number; idleMin: number; downtimePct: number; deaths: number; deathsPerPull: number; wipeDeaths: number;
  avgKillDps: number | null; firstPull: number; lastEnd: number;
}

export interface DeathInfo {
  player: string; member: string; t: number; cause: string; killingBlow: boolean;
  /**
   * The seconds before the death, as Warcraft Logs' own death table gives them: how long the window was, the damage taken in it
   * by ability (largest first), the healing received, and any healthstone or healing potion used. Missing on nights analysed before this existed.
   */
  recap?: { win: number; total: number; took: [string, number][]; healed: number; saves: string[] };
}

export interface Pull {
  key: string; report: number; fightId: number; team: string; boss: string; pull: number; kill: boolean; size: number;
  start: number; end: number; dur: number; raidDps: number; raidHps: number; deaths: DeathInfo[]; firstDeath: number | null;
  /** Deaths after a wipe was already under way: shown on the boss page, never counted against anyone. */
  wipeDeaths: DeathInfo[];
  hpLeft: number | null; gapBefore: number | null; players: number; phase: string | null;
  /** Boss casts in this pull: ability -> seconds from the pull. */
  bossCasts: Record<string, number[]>;
  /** Share of the raid's damage that went to anything other than the main target (0 = pure single target). Missing on nights saved before this was tracked. */
  addShare?: number;
}

export interface TimelineItem { report: number; start: number; end: number; boss: boolean; name: string; kill: boolean; size: number }

export interface DebuffKill { report: number; team: string; boss: string; pullKey: string; uptime: Record<string, number> }

export interface Row {
  report: number; team: string; boss: string; pull: number; pullKey: string; kill: boolean; size: number; fightId: number;
  player: string; member: string; cls: string; spec: string; role: Role; dur: number;
  dps: number; hps: number; perf: number | null; perfVs?: string; perfPeers?: number; pct: number | null; overheal: number; active: number; died: boolean; deathS: number | null;
  /** Died only as part of a wipe that was already under way (not counted as a death). */
  wiped?: boolean;
  flask: string; battle: string; guardian: string; food: string; weapon: string; potions: number;
  /** Tracked buff label -> share of the time alive on this pull it was up, or null when the log can't tell. */
  buffs: Record<string, number | null>;
  /** Damage taken by enemy ability (melee and self-damage excluded). */
  taken: Record<string, number>;
  takenTotal: number;
  /** Windfury Totem proc damage and white (auto-attack) damage, for the Windfury estimate. */
  wfDmg: number; whiteDmg: number;
  /** Debuffs enemies put on this player: name -> applications. */
  debuffsGot: Record<string, number>;
  ilvl: number;
  /** Damage done (healing done, for healers) by ability in this attempt, largest first, top eight. Missing on nights analysed before this existed. */
  by?: [string, number][];
  /** Spells with a cast time: `of` were started and `n` of those never finished (cancelled or interrupted); `top` is the spell cancelled most. */
  cancel?: { n: number; of: number; top?: string };
  /** Attacks that did not land, by ability ("Melee" is white hits): [missed, dodged, parried, resisted]. */
  avoided?: Record<string, [number, number, number, number]>;
  /** Every cast as [tenths of a second from the pull, index into Analysis.abil], flattened. */
  casts?: number[];
  /**
   * Rage or energy sitting at its cap, read from the value logged with each button press: `n` of `of` presses were made
   * at the cap and about `sec` seconds were spent there. Energy lost is worked out from its steady regeneration;
   * rage lost can't be, because rage from white hits isn't logged.
   */
  cap?: { kind: 'rage' | 'energy'; n: number; of: number; sec: number; wasted?: number };
  /** Procs gained in this attempt: name -> times in tenths of a second. Only on nights analysed since procs were tracked. */
  procs?: Record<string, number[]>;
  /** When each of this player's DoTs was ticking on any enemy, as [start, end] in tenths of a second, flattened. */
  dotBands?: Record<string, number[]>;
}

export interface HealerKill {
  report: number; team: string; player: string; member: string; cls: string; boss: string; pullKey: string; dur: number;
  spent: number; hpm: number | null; pots: number; runes: number; innervate: number; tide: number; casts: number; cpm: number;
  hps: number; overheal: number; end: number | null; oom: number; died: number | null; timing: string; topSpell: string;
  spells: Record<string, { oh: number; tot: number }>;
}

export interface GearAudit {
  spec: string; ilvl: number; done: number; expected: number; missing: string[]; upgrades: string[]; wrong: string[]; weak: string[];
  optional: string[]; fix: string; items: { id?: number; slot: number; slotName: string; name: string; icon?: string; itemLevel: number; quality: number; enchant?: string; temp?: string }[];
}

export interface Explain { peer: string; summary: string; reasons: string[]; strengths: string[] }

export interface PlayerSummary {
  key: string; report: number; team: string; player: string; member: string; cls: string; spec: string; role: Role;
  pulls: number; kills: number; perf: number | null; perfVs?: string; bestKill: string; lowestKill: string; pct: number | null; bestPct: number | null; medianPct: number | null;
  active: number | null; deaths: number; killDeaths: number; overheal: number | null;
  flaskPct: number | null; /** No flask seen, in a log that can't see the new Natural flasks: unknown, not counted. */ flaskUnknown?: boolean; elixirPct: number; foodPct: number; weaponPct: number | null; consScore: number; consMissing: string; consUpgrade: string;
  ilvl: number; enchantPct: number | null; gear?: GearAudit; explain?: Explain;
  /** DoT uptime, cooldown use and rotation notes (absent when the night was fetched before these existed). */
  rotation?: import('./rotation').Rotation;
  healer?: { hpm: number; end: number | null; oom20: number; pots: number; runes: number; timing: string; top: string };
  /** Expected buffs only: uptime over the time alive on boss pulls, or null when the log can't tell. */
  buffs: Record<string, number | null>;
  takenTotal: number;
  flags: string[];
}

export type AbilityKind = 'Raid-wide' | 'Tank' | 'Likely avoidable' | 'Targeted';
export interface BossAbility {
  name: string; damage: number; share: number; perPull: number; hitShare: number; tankShare: number; pullsSeen: number;
  deaths: number; kind: AbilityKind; top: { member: string; player: string; damage: number }[];
}
export interface BossCast { name: string; perPull: number; firstAt: number | null; every: number | null }
export interface BossDebuff { name: string; perPull: number; playersPerPull: number; top: { member: string; count: number }[] }
export interface BossKnowledge {
  boss: string; size: number; pulls: number; kills: number; bestKill: { dur: number; team: string; pullKey: string } | null;
  wipes: { pullKey: string; team: string; dur: number; hpLeft: number | null; phase: string | null }[];
  abilities: BossAbility[]; casts: BossCast[]; debuffs: BossDebuff[]; deathCauses: { cause: string; count: number; onKills: number }[];
  kill: { pulls: number; avgDur: number; raidDps: number; deathsPerPull: number; early: number } | null;
  wipe: { pulls: number; avgDur: number; raidDps: number; deathsPerPull: number; early: number } | null;
}

export interface Analysis {
  version: number;
  createdAt: number;
  mode: 'teams' | 'nights';
  reports: ReportMeta[];
  sections: Section[];
  pulls: Pull[];
  timeline: TimelineItem[];
  /** Boss debuffs on kills. */
  debuffs: DebuffKill[];
  /** Boss debuffs on wipes of 30 seconds or more (absent on nights saved before 23 Dec 2026). */
  debuffWipes?: DebuffKill[];
  rows: Row[];
  players: PlayerSummary[];
  healers: HealerKill[];
  /** True when the logs carried per-player debuff events, so DoT uptime could be worked out. */
  hasRotation?: boolean;
  /** True when casts were kept per kill, so the fight-by-fight breakdown can be shown. */
  hasCasts?: boolean;
  /** True when wipes carry casts too (nights fetched after attempt breakdowns were added). */
  hasWipeCasts?: boolean;
  /** True when class buffs were read from snapshots, losses and deaths (23 Dec 2026). Nights without it read them far too low. */
  buffEvidence?: boolean;
  /** True when the night carries each player's self-buffs, so buff-only cooldowns and procs are covered. */
  hasSelfBuffs?: boolean;
  /** True when the night carries cancelled casts and missed attacks. */
  hasHits?: boolean;
  /** Ability names that Row.casts points into. */
  abil?: string[];
  /** Cooldown -> its length in seconds, learnt from the shortest gap between two uses in one fight. */
  cdGap?: Record<string, number>;
  /** Ability name -> icon file, for anything shown with an icon. */
  icons: Record<string, string>;
  /** Tracked buff labels that anyone in the logs actually had. */
  buffsSeen: string[];
  /** Which raid sizes / bosses appear in which order. */
  bossOrder: string[];
  /** Boss name -> Warcraft Logs encounter id (for icons and links). */
  bossIds: Record<string, number>;
  bosses: BossKnowledge[];
  /** Anything the officer should know about this analysis (for example, percentiles were limited). */
  notes?: string[];
  /** How many Warcraft Logs percentile look-ups were wanted and done (they have a small hourly allowance). */
  pctStatus?: { wanted: number; done: number; limited: boolean };
}
