/**
 * Loot priority. For every raid drop: who in this raid should get it next.
 * Rule, in order: (1) the rank Wowhead's best-in-slot guide gives the item for that player's spec,
 * (2) the item-level gain over the weakest thing they wear in that slot in the logs, (3) who has fewer raid pieces.
 * Specs whose Wowhead guide has no raid items yet are matched on armour, weapon type and role instead, and listed after.
 */
import { BIS, LOOT_BOSSES, LOOT_ITEMS } from '../config/lootData';
import type { PlayerSummary } from './types';

export interface LootItem { id: number; name: string; raid: string; boss: string; slot: string; ilvl: number; est?: number; type?: string; token?: string; roles?: string }
export interface LootBoss { raid: string; boss: string; alias: string[] }
export interface SpecList { url?: string; updated?: string; preraid?: number; partial?: string; t: Record<string, number[]>; set: Record<string, number[]>; slots: string[] }

export interface Worn { name: string; ilvl: number; tier: number }
export interface LootCandidate {
  key: string; player: string; member: string; cls: string; spec: string; team: string;
  /** Wowhead rank for this spec: 4 BiS, 3 Great, 2 Good, 1 Option. 0 = matched on armour and role (no Wowhead raid list). */
  tier: number; basis: 'wowhead' | 'fit';
  /** The weakest thing they wear in that slot now; null = nothing there. */
  replaces: Worn | null; ilvlGain: number; tierGain: number; raidPieces: number; lowerArmour?: string;
}
export interface LootRow { item: LootItem; cands: LootCandidate[]; owners: string[]; better: number }

export const TIER_LABEL = (t: number) => (t >= 4 ? 'BiS' : t >= 3 ? 'Great' : t >= 2 ? 'Good' : t > 0 ? 'Option' : 'Can use');
export const wowheadItem = (id: number) => `https://www.wowhead.com/forever/item=${id}`;
export const specKey = (spec: string) => spec.replace(' ', '-');
export const specList = (spec: string): SpecList | undefined => BIS[specKey(spec)];

const ARMOUR = ['Cloth', 'Leather', 'Mail', 'Plate'];
const TOP_ARMOUR: Record<string, string> = { Warrior: 'Plate', Paladin: 'Plate', Hunter: 'Mail', Shaman: 'Mail', Rogue: 'Leather', Druid: 'Leather', Priest: 'Cloth', Mage: 'Cloth', Warlock: 'Cloth' };
const WEAPONS: Record<string, string[]> = {
  Warrior: ['Axe', 'Sword', 'Mace', 'Dagger', 'Fist', 'Polearm', 'Staff', 'Bow', 'Crossbow', 'Thrown', 'Shield'],
  Paladin: ['Axe', 'Sword', 'Mace', 'Polearm', 'Shield', 'Libram'],
  Hunter: ['Axe', 'Sword', 'Dagger', 'Fist', 'Polearm', 'Staff', 'Bow', 'Crossbow', 'Thrown'],
  Rogue: ['Axe', 'Sword', 'Mace', 'Dagger', 'Fist', 'Bow', 'Crossbow', 'Thrown'],
  Priest: ['Mace', 'Dagger', 'Staff', 'Wand'],
  Shaman: ['Axe', 'Mace', 'Dagger', 'Fist', 'Staff', 'Shield', 'Totem'],
  Mage: ['Sword', 'Dagger', 'Staff', 'Wand'],
  Warlock: ['Sword', 'Dagger', 'Staff', 'Wand'],
  Druid: ['Mace', 'Dagger', 'Fist', 'Staff', 'Polearm', 'Idol'],
};
const TOKEN_CLASSES: Record<string, string[]> = { Warden: ['Hunter', 'Mage', 'Druid'], Sentinel: ['Paladin', 'Rogue', 'Priest'], Harbinger: ['Warrior', 'Shaman', 'Warlock'] };
/** Equipment slots (Warcraft Logs numbering) an item of each loot slot can go in. */
const EQUIP: Record<string, number[]> = {
  Head: [0], Neck: [1], Shoulder: [2], Chest: [4], Waist: [5], Legs: [6], Feet: [7], Wrist: [8], Hands: [9], Finger: [10, 11], Trinket: [12, 13], Back: [14],
  MainHand: [15], TwoHand: [15], OneHand: [15], OffHand: [16], Shield: [16], HeldOffHand: [16], Ranged: [17], Relic: [17],
};
const DUAL_WIELD = ['Rogue-', 'Warrior-Fury', 'Hunter-'];
/** The slot names a guide files an item under, for knowing whether the guide covers that slot at all. */
const GUIDE_SLOTS: Record<string, string[]> = {
  MainHand: ['MainHand', 'OneHand'], OneHand: ['OneHand', 'MainHand', 'OffHand'], OffHand: ['OffHand', 'OneHand'], Shield: ['Shield', 'OffHand'],
  HeldOffHand: ['OffHand'], TwoHand: ['TwoHand'], Ranged: ['Ranged'], Relic: ['Relic', 'Ranged'],
};

const roleCode = (p: { role: string; cls: string }) => (p.role === 'Tank' ? 'T' : p.role === 'Healer' ? 'H' : p.role === 'Melee' || p.cls === 'Hunter' ? 'P' : 'C');
const SPEC_ROLE = (spec: string) => (/Protection|Guardian/.test(spec) ? 'T' : /Holy|Restoration|Discipline/.test(spec) ? 'H' : /Warrior|Rogue|Hunter|Retribution|Enhancement|Feral/.test(spec) ? 'P' : 'C');

const ITEM_BY_ID: Record<number, LootItem> = {};
const ITEM_BY_NAME: Record<string, LootItem> = {};
LOOT_ITEMS.forEach(i => { if (i.id) ITEM_BY_ID[i.id] = i; ITEM_BY_NAME[i.name.toLowerCase()] = i; });
const SET_IDS = new Set<number>(Object.values(BIS).flatMap(b => Object.values(b.set).flat()));
/** Roles each item is for: the loot tables' notes, plus the roles of every spec whose Wowhead list names it. */
const ITEM_ROLES: Record<number, string> = {};
LOOT_ITEMS.forEach(i => {
  let r = i.roles || '';
  Object.entries(BIS).forEach(([spec, b]) => { if (i.id && b.t[i.id] && !r.includes(SPEC_ROLE(spec))) r += SPEC_ROLE(spec); });
  if (i.id) ITEM_ROLES[i.id] = r;
});
const rolesOf = (i: LootItem) => (i.id ? ITEM_ROLES[i.id] : i.roles) || '';

export function canUse(cls: string, item: LootItem): boolean {
  if (item.token) return (TOKEN_CLASSES[item.token] || []).includes(cls);
  const t = item.type;
  if (t && ARMOUR.includes(t)) return ARMOUR.indexOf(t) <= ARMOUR.indexOf(TOP_ARMOUR[cls] || 'Cloth');
  if (item.slot === 'HeldOffHand') return ['Priest', 'Mage', 'Warlock', 'Druid', 'Shaman', 'Paladin'].includes(cls);
  if (item.slot === 'TwoHand') {
    if (cls === 'Rogue') return false;
    if (['Priest', 'Mage', 'Warlock'].includes(cls)) return t === 'Staff';
  }
  if (t) return (WEAPONS[cls] || []).includes(t);
  return true;
}

interface Gear { id?: number; slot: number; name: string; itemLevel: number }
const gearOf = (p: PlayerSummary): Gear[] => p.gear?.items || [];
const idOf = (g: Gear) => g.id || ITEM_BY_NAME[g.name.toLowerCase()]?.id || 0;

/** True when the analysis carries item ids (nights analysed before the Loot screen existed don't). */
export const hasItemIds = (players: PlayerSummary[]) => players.some(p => gearOf(p).some(g => g.id));

/** Item levels as the logs show them, which beats any table. */
export function seenLevels(players: PlayerSummary[]): Record<number, number> {
  const out: Record<number, number> = {};
  players.forEach(p => gearOf(p).forEach(g => { const id = idOf(g); if (id && g.itemLevel > (out[id] || 0)) out[id] = g.itemLevel; }));
  return out;
}

function candidate(p: PlayerSummary, item: LootItem, ilvl: number): LootCandidate | 'owner' | 'better' | null {
  const gear = gearOf(p);
  if (!gear.length) return null;
  const key = specKey(p.spec), list = BIS[key];
  if (item.id ? gear.some(g => idOf(g) === item.id) : gear.some(g => g.name === item.name)) return 'owner';
  const tierOfWorn = (g: Gear) => (list?.t[idOf(g)] || [0, 99]);
  let tier = 0, order = 99, basis: 'wowhead' | 'fit' = 'fit';

  if (item.token) {
    if (!canUse(p.cls, item)) return null;
    const clsSets = Object.entries(BIS).filter(([s]) => s.startsWith(p.cls + '-')).flatMap(([, b]) => b.set[item.slot] || []);
    if (gear.some(g => EQUIP[item.slot].includes(g.slot) && (clsSets.includes(idOf(g)) || SET_IDS.has(idOf(g))))) return 'owner';
    const mine = (list?.set[item.slot] || []).map(id => list!.t[id]).filter(Boolean).sort((a, b) => b[0] - a[0] || a[1] - b[1])[0];
    if (mine) { tier = mine[0]; order = mine[1]; basis = 'wowhead'; }
    else if (list && !list.preraid && list.slots.includes(item.slot)) return null;          // the guide covers the slot and doesn't rate the set piece
  } else {
    const hit = item.id ? list?.t[item.id] : undefined;
    if (hit) { tier = hit[0]; order = hit[1]; basis = 'wowhead'; }
    else {
      const covered = list && !list.preraid && (GUIDE_SLOTS[item.slot] || [item.slot]).some(s => list.slots.includes(s));
      if (covered) return null;                                                             // Wowhead rates this slot for the spec and leaves the item out
      if (!canUse(p.cls, item)) return null;
      const roles = rolesOf(item);
      if (roles ? !roles.includes(roleCode(p)) : !!item.type && ARMOUR.includes(item.type) && item.type !== TOP_ARMOUR[p.cls]) return null;
    }
  }

  let slots = EQUIP[item.slot] || [];
  const offHand = gear.find(g => g.slot === 16);
  if (item.slot === 'OneHand' && offHand && DUAL_WIELD.some(s => key.startsWith(s))) slots = [15, 16];
  // No off hand worn means a two-hander: an off-hand piece isn't a like-for-like swap, so only Wowhead-rated ones are offered.
  if (slots[0] === 16 && !offHand && basis === 'fit') return null;
  const worn = slots.map(s => gear.find(g => g.slot === s));
  const empty = worn.some(w => !w);
  let cur: Gear | undefined;
  if (!empty) cur = (worn as Gear[]).slice().sort((a, b) => tierOfWorn(a)[0] - tierOfWorn(b)[0] || tierOfWorn(b)[1] - tierOfWorn(a)[1] || a.itemLevel - b.itemLevel)[0];
  const [curTier, curOrder] = cur ? tierOfWorn(cur) : [0, 99];
  const curIlvl = cur ? cur.itemLevel : 0;
  if (cur) {
    if (basis === 'wowhead') {
      if (curTier > tier || (curTier === tier && curOrder <= order)) return 'better';
      if (!curTier && tier <= 2 && curIlvl >= ilvl + 5) return 'better';
    } else if (curTier >= 3 || curIlvl >= ilvl) return 'better';
  }
  const raidPieces = gear.filter(g => { const id = idOf(g); return !!id && (!!ITEM_BY_ID[id] || SET_IDS.has(id)); }).length;
  const lowerArmour = item.type && ARMOUR.includes(item.type) && item.type !== TOP_ARMOUR[p.cls] ? item.type : undefined;
  return {
    key: p.key, player: p.player, member: p.member, cls: p.cls, spec: p.spec, team: p.team, tier, basis,
    replaces: cur ? { name: cur.name, ilvl: curIlvl, tier: curTier } : null,
    ilvlGain: cur ? ilvl - curIlvl : ilvl, tierGain: tier - curTier, raidPieces, lowerArmour,
  };
}

export type LootSort = 'rank' | 'gain';
const order = (sort: LootSort) => (a: LootCandidate, b: LootCandidate) =>
  sort === 'gain'
    ? b.ilvlGain - a.ilvlGain || b.tier - a.tier || a.raidPieces - b.raidPieces || a.member.localeCompare(b.member)
    : b.tier - a.tier || (a.tier ? 0 : Number(!!a.lowerArmour) - Number(!!b.lowerArmour)) || b.ilvlGain - a.ilvlGain || a.raidPieces - b.raidPieces || a.member.localeCompare(b.member);

/** One row per drop of a raid, with the ordered list of who should get it. Characters are counted once (their latest gear). */
export function lootRows(players: PlayerSummary[], raid: string, sort: LootSort = 'rank'): LootRow[] {
  const seen = seenLevels(players);
  const uniq = Object.values(Object.fromEntries(players.filter(p => p.gear).map(p => [p.player, p])));
  return LOOT_ITEMS.filter(i => i.raid === raid).map(raw => {
    const item = raw.id && seen[raw.id] ? { ...raw, ilvl: seen[raw.id], est: undefined } : raw;
    const row: LootRow = { item, cands: [], owners: [], better: 0 };
    uniq.forEach(p => {
      const c = candidate(p, item, item.ilvl);
      if (c === 'owner') row.owners.push(p.member); else if (c === 'better') row.better++; else if (c) row.cands.push(c);
    });
    row.cands.sort(order(sort));
    return row;
  });
}

/** The raid drops that would be a step up for one player, best first. */
export function playerUpgrades(p: PlayerSummary, all: PlayerSummary[]): { item: LootItem; c: LootCandidate }[] {
  const seen = seenLevels(all);
  const out: { item: LootItem; c: LootCandidate }[] = [];
  LOOT_ITEMS.forEach(raw => {
    const item = raw.id && seen[raw.id] ? { ...raw, ilvl: seen[raw.id], est: undefined } : raw;
    const c = candidate(p, item, item.ilvl);
    if (c && c !== 'owner' && c !== 'better') out.push({ item, c });
  });
  return out.sort((a, b) => order('rank')(a.c, b.c));
}

export const RAIDS = [...new Set(LOOT_BOSSES.map(b => b.raid))];
/** Loot-table boss for a Warcraft Logs encounter name. */
export function lootBoss(name: string): LootBoss | undefined {
  const n = name.toLowerCase();
  return LOOT_BOSSES.find(b => b.boss.toLowerCase() === n) || LOOT_BOSSES.find(b => b.alias.some(a => n.includes(a)));
}
/** The raid most of this night's bosses belong to. */
export function nightRaid(bossNames: string[]): string {
  const n: Record<string, number> = {};
  bossNames.forEach(b => { const lb = lootBoss(b); if (lb) n[lb.raid] = (n[lb.raid] || 0) + 1; });
  return Object.entries(n).sort((a, b) => b[1] - a[1])[0]?.[0] || RAIDS[0];
}
export const bossesOf = (raid: string) => LOOT_BOSSES.filter(b => b.raid === raid);
export { BIS, LOOT_ITEMS };

// ---------------------------------------------------------------- loot received and attendance (from saved nights)

/** Ids of the raid drops (and tier pieces) a character wore in the logs. */
export function raidItemsWorn(p: PlayerSummary): number[] {
  return [...new Set(gearOf(p).map(idOf).filter((id): id is number => !!id && (!!ITEM_BY_ID[id] || SET_IDS.has(id))))];
}

interface NightLike { code: string; date: string; start: number; players: { member: string; player: string; cls: string; raidItems?: number[] }[] }
export interface LedgerRow {
  member: string; cls: string;
  /** Saved raid nights this member appears in, out of all saved nights (this one included). */
  nights: number; ofNights: number;
  /** Raid drops first seen on them after their first tracked night. */
  gained: { id: number; name: string; date: string; player: string }[];
  lastGain: string | null; worn: number;
  /** Nights with gear on record; under 2 means nothing can be said about new pieces yet. */
  tracked: number;
}

/**
 * Who has been turning up and who has picked up raid drops, worked out only from gear worn in saved nights:
 * a raid drop counts as received on the first night a character is seen wearing it, after their first night on record.
 */
export function lootLedger(saved: NightLike[], current: { codes: string[]; date: string; start: number; players: PlayerSummary[] }): Record<string, LedgerRow> {
  const now: NightLike = {
    code: current.codes.join('+'), date: current.date, start: current.start,
    players: current.players.map(p => ({ member: p.member, player: p.player, cls: p.cls, raidItems: p.gear && hasItemIds([p]) ? raidItemsWorn(p) : undefined })),
  };
  const names: Record<number, string> = {};
  current.players.forEach(p => gearOf(p).forEach(g => { if (g.id) names[g.id] = g.name; }));
  const nameOf = (id: number) => ITEM_BY_ID[id]?.name || names[id] || 'Tier set piece';
  const all = [...saved.filter(h => !current.codes.includes(h.code)), now].sort((a, b) => a.start - b.start);
  const dates = new Set(all.map(e => e.date));
  const out: Record<string, LedgerRow> = {};
  const attended: Record<string, Set<string>> = {}, trackedDates: Record<string, Set<string>> = {};
  const seen: Record<string, Set<number>> = {};   // per character
  all.forEach(e => e.players.forEach(p => {
    const row = (out[p.member] = out[p.member] || { member: p.member, cls: p.cls, nights: 0, ofNights: dates.size, gained: [], lastGain: null, worn: 0, tracked: 0 });
    (attended[p.member] = attended[p.member] || new Set()).add(e.date);
    if (!p.raidItems) return;
    (trackedDates[p.member] = trackedDates[p.member] || new Set()).add(e.date);
    const first = !seen[p.player];
    const s = (seen[p.player] = seen[p.player] || new Set());
    p.raidItems.forEach(id => {
      if (!s.has(id) && !first && !row.gained.some(g => g.id === id && g.player === p.player)) { row.gained.push({ id, name: nameOf(id), date: e.date, player: p.player }); row.lastGain = e.date; }
      s.add(id);
    });
    if (e === now) row.worn = Math.max(row.worn, p.raidItems.length);
  }));
  Object.values(out).forEach(r => { r.nights = attended[r.member].size; r.tracked = trackedDates[r.member]?.size || 0; });
  return out;
}
