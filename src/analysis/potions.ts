/**
 * Potions and other combat items, read from the button presses of each attempt (kills and wipes of 30 s or more).
 * On Forever every potion shares one two-minute cooldown (checked in the logs: no two potions by one player were
 * ever closer than 120 s), so "possible" is one potion at the pull and one more for each two minutes alive.
 * Runes, mana gems, healthstones and explosives have their own cooldowns and are counted apart.
 */
import type { Analysis, Row } from './types';

export type PotKind = 'damage' | 'mana' | 'healing' | 'defensive' | 'rune' | 'gem' | 'healthstone' | 'explosive';
export const POT_LABEL: Record<PotKind, string> = { damage: 'Damage potions', mana: 'Mana potions', healing: 'Healing potions', defensive: 'Defensive potions', rune: 'Runes', gem: 'Mana gems', healthstone: 'Healthstones', explosive: 'Explosives' };
/** The kinds that share the potion cooldown. */
export const SHARED: PotKind[] = ['damage', 'mana', 'healing', 'defensive'];
export const POTION_CD = 120;

export function potKind(name: string): PotKind | null {
  if (/^Create |^Conjure /.test(name)) return null;
  if (/^Restore Mana$|Mana Potion/.test(name)) return 'mana';
  if (/^Replenish Mana$/.test(name)) return 'gem';
  if (/^(Demonic|Dark) Rune$/.test(name)) return 'rune';
  if (/Healthstone$|^Whipper Root Tuber$/.test(name)) return 'healthstone';
  if (/^Healing Potion$|Mender's Potion|Rejuvenation Potion/.test(name)) return 'healing';
  if (/^Mighty Rage$|Rage Potion|Frenzy Potion|Spellblasting Potion|Dragonfire Potion|Potion of Beast Slaying|Potion of Venomous Blood|Caustic Smog Potion/.test(name)) return 'damage';
  if (/Stoneshield|^(Fire|Arcane|Nature|Shadow|Frost|Holy) Protection$|Potion of Elemental Purging|^Magic Resistance$|Invulnerability|^Free Action$|Restorative Potion|Purification Potion|Petrification/.test(name)) return 'defensive';
  if (/Sapper Charge|Dynamite|Bomb$|Grenade$|Stratholme Holy Water/.test(name)) return 'explosive';
  if (/ Potion$|^Potion of /.test(name)) return 'defensive';
  return null;
}

export interface PotUse { name: string; kind: PotKind; t: number }
export interface PotStats { uses: PotUse[]; by: Record<PotKind, number>; potions: number; possible: number; alive: number }

const aliveOf = (row: Row) => ((row.died || row.wiped) && row.deathS !== null && row.deathS !== undefined ? Math.min(row.dur, row.deathS) : row.dur);

/** Null when the attempt has no button presses saved (an older night, or a wipe under 30 s). */
export function potionsOf(a: Analysis, row: Row): PotStats | null {
  if (!row.casts) return null;
  const names = a.abil || [], c = row.casts, uses: PotUse[] = [];
  for (let i = 0; i + 1 < c.length; i += 2) { const n = names[c[i + 1]], k = n ? potKind(n) : null; if (k) uses.push({ name: n, kind: k, t: c[i] / 10 }); }
  const by = { damage: 0, mana: 0, healing: 0, defensive: 0, rune: 0, gem: 0, healthstone: 0, explosive: 0 } as Record<PotKind, number>;
  uses.forEach(u => { by[u.kind]++; });
  const alive = aliveOf(row), potions = SHARED.reduce((t, k) => t + by[k], 0);
  return { uses, by, potions, possible: Math.max(potions, 1 + Math.floor(alive / POTION_CD)), alive };
}

export interface PotNight { attempts: number; kills: number; by: Record<PotKind, number>; potions: number; possible: number; killPotions: number; killPossible: number; names: Record<string, number> }

/** A player's potion use across the night; null when no attempt has presses saved. */
export function potionNight(a: Analysis, rows: Row[]): PotNight | null {
  const out: PotNight = { attempts: 0, kills: 0, by: { damage: 0, mana: 0, healing: 0, defensive: 0, rune: 0, gem: 0, healthstone: 0, explosive: 0 }, potions: 0, possible: 0, killPotions: 0, killPossible: 0, names: {} };
  rows.forEach(r => {
    const p = potionsOf(a, r);
    if (!p) return;
    out.attempts++; out.potions += p.potions; out.possible += p.possible;
    if (r.kill) { out.kills++; out.killPotions += p.potions; out.killPossible += p.possible; }
    (Object.keys(p.by) as PotKind[]).forEach(k => { out.by[k] += p.by[k]; });
    p.uses.forEach(u => { out.names[u.name] = (out.names[u.name] || 0) + 1; });
  });
  return out.attempts ? out : null;
}
