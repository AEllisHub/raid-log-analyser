/**
 * Game rules for WoW Classic Forever.
 * Everything the analyser "knows" about consumables, buffs, debuffs and gear lives here,
 * so an officer can add a new elixir or debuff without touching the analysis code.
 * These lists match the guild's Google Sheet script (Code.gs, December 2026).
 */

export const FLASK = new Set([
  'Flask of the Titans', 'Distilled Wisdom', 'Supreme Power', 'Chromatic Resistance', 'Flask of Petrification',
  'Flask of Distilled Wisdom', 'Flask of Supreme Power', 'Flask of Chromatic Resistance',
  // New in Forever (Hyjal): +Stamina everywhere, plus a bonus in Mount Hyjal, Hyjal Summit and the Barrow Deeps.
  'Flask of Natural Accuracy', 'Flask of Natural Aggression', 'Flask of Natural Precision', 'Flask of Natural Swiftness',
]);

export const BATTLE_ELIXIR = new Set([
  'Elixir of the Mongoose', 'Greater Agility', 'Elixir of Strength', 'Juju Power', 'Greater Strength', 'Arcane Elixir',
  'Greater Arcane Elixir', 'Lesser Arcane Elixir', 'Elixir of Nature Power', 'Shadow Power', 'Fire Power', 'Elixir of Sages',
  'Elixir of Minor Force', 'Winterfall Firewater', "Greater Cleric's Elixir", 'Elixir of the Giants', 'Strike of the Scorpok', 'Mighty Rage',
  // New in Forever
  'Elixir of the Grizzly', 'Elixir of Ferocity', 'Elixir of Cunning', 'Distilled Firewater', 'Elixir of Greater Agility', 'Elixir of Greater Strength',
  'Elixir of Shadow Power', 'Elixir of Fire Power', 'Elixir of Frost Power', 'Greater Firepower', 'Frost Power',
]);

export const GUARDIAN_ELIXIR = new Set([
  'Elixir of the Phalanx', 'Greater Armor', 'Elixir of the Owl', 'Elixir of Greater Fortitude', 'Health II',
  'Elixir of the Whale', 'Greater Mageblood Elixir', 'Lesser Mageblood Elixir', 'Greater Stoneshield', "Troll's Blood Elixir",
  'Gift of Arthas', 'Rumsey Rum Black Label', 'Rumsey Rum Dark',
  // New in Forever
  'Elixir of Brute Force', 'Elixir of Superior Defense', 'Elixir of Wicked Regeneration', "Major Troll's Blood Elixir", 'Mana Regeneration',
]);

/** "Well Fed XP Boost" is a Forever levelling buff, not food, so it is deliberately left out. */
export const FOOD = new Set(['Well Fed', 'Savory Deviate Delight', 'Savory Whimsyfin Delight', 'Trail Snack']);

/** Potions that show as a buff when drunk (counted per pull). */
export const POTION = new Set([
  'Major Frenzy Potion', 'Greater Frenzy Potion', 'Frenzy Potion', 'Major Spellblasting Potion', 'Superior Spellblasting Potion',
  'Mighty Rage', 'Fire Protection', 'Arcane Protection', 'Nature Protection', 'Greater Stoneshield',
  // New in Forever
  "Major Mender's Potion", 'Dragonfire Potion', 'Potion of Beast Slaying', 'Potion of Elemental Purging', 'Potion of Venomous Blood',
  'Caustic Smog Potion', 'Magic Resistance',
]);

/** Shaman weapon imbues count as the "weapon" consumable for shamans. */
export const IMBUE = new Set(['Flametongue Weapon', 'Windfury Weapon', 'Rockbiter Weapon', 'Frostbrand Weapon']);

/** All consumables rebuilt from the whole night's buff events. */
export const CONSUMABLES = new Set([...FLASK, ...BATTLE_ELIXIR, ...GUARDIAN_ELIXIR, ...FOOD]);

/** Weapon temporary enchant id (from gear) -> name. */
export const TEMP_ENCHANT: Record<number, string> = {
  1643: 'Dense Sharpening Stone', 1703: 'Dense Weightstone', 2627: 'Wizard Oil', 2625: 'Lesser Mana Oil', 2624: 'Minor Mana Oil',
  25: 'Shadow Oil', 2628: 'Brilliant Wizard Oil', 2629: 'Brilliant Mana Oil', 2626: 'Lesser Wizard Oil', 2623: 'Minor Wizard Oil',
  2506: 'Elemental Sharpening Stone',
};

/** Better versions of a weapon oil or stone. Brilliant Wizard Oil can't be got on Forever for now (Andrea, 21 Dec 2026), so it is never suggested. */
export const WEAPON_UPGRADE: Record<string, string> = {
  'Dense Sharpening Stone': 'Elemental Sharpening Stone', 'Lesser Mana Oil': 'Brilliant Mana Oil',
  'Minor Mana Oil': 'Brilliant Mana Oil', 'Dense Weightstone': 'Elemental Sharpening Stone',
};

/** How long a consumable lasts (ms). Flasks default to 2 hours, everything else to 1 hour. */
export const DURATION_MS: Record<string, number> = {
  'Well Fed': 900e3, 'Savory Deviate Delight': 900e3, 'Savory Whimsyfin Delight': 900e3, 'Trail Snack': 900e3,
  'Winterfall Firewater': 1200e3, 'Juju Power': 1800e3, 'Rumsey Rum Black Label': 900e3, 'Rumsey Rum Dark': 900e3,
  'Strike of the Scorpok': 3600e3, 'Gift of Arthas': 1800e3, 'Distilled Firewater': 1200e3,
};
export const durationOf = (name: string) => DURATION_MS[name] ?? (FLASK.has(name) ? 7200e3 : 3600e3);

/** A consumable counts at a pull if it was up at any point in the first 20 seconds. */
export const PULL_WINDOW_MS = 20000;

/** Aura ids that Forever's pull snapshot sometimes leaves unnamed. */
export const AURA_NAME: Record<string, string> = {
  '1251932': 'Major Spellblasting Potion', '1250972': 'Elixir of Nature Power', '1250920': 'Elixir of the Phalanx', '1248421': 'Well Fed',
  '8213': 'Savory Deviate Delight', '11334': 'Greater Agility', '17038': 'Winterfall Firewater', '1249520': 'Well Fed', '1250984': 'Elixir of Strength',
  '11390': 'Arcane Elixir', '16323': 'Juju Power', '17627': 'Distilled Wisdom', '1252576': 'Savory Whimsyfin Delight', '1250926': "Greater Cleric's Elixir",
  '17543': 'Fire Protection', '1248422': 'Well Fed', '1250986': 'Elixir of the Grizzly', '1251940': 'Major Frenzy Potion', '17628': 'Supreme Power',
  '11474': 'Shadow Power', '1302113': 'Trail Snack', '1249523': 'Well Fed', '436432': 'Trail Snack', '1248420': 'Well Fed', '1250948': 'Greater Mageblood Elixir',
  '1250931': 'Elixir of Greater Fortitude', '25722': 'Rumsey Rum Dark', '3223': "Troll's Blood Elixir", '25804': 'Rumsey Rum Black Label',
  '1250981': 'Elixir of the Whale', '1249927': 'Well Fed', '1250941': 'Elixir of Sages', '17626': 'Flask of the Titans', '17539': 'Greater Arcane Elixir',
  '7844': 'Fire Power', '17528': 'Mighty Rage', '1250940': 'Elixir of the Owl', '11405': 'Greater Strength', '10669': 'Strike of the Scorpok',
  '1250944': 'Lesser Mageblood Elixir', '11348': 'Greater Armor', '1248406': 'Well Fed', '17540': 'Greater Stoneshield', '17538': 'Elixir of the Mongoose',
  '1245249': 'Elixir of Minor Force', '436519': 'Flametongue Weapon', '11371': 'Gift of Arthas', '3593': 'Health II', '1251937': 'Greater Frenzy Potion',
  '17546': 'Nature Protection', '17549': 'Arcane Protection', '1251931': 'Superior Spellblasting Potion', '1250971': 'Lesser Arcane Elixir',
  '1249926': 'Well Fed', '1251936': 'Frenzy Potion', '7254': 'Nature Protection', '1243969': 'Well Fed XP Boost',
  '1293741': 'Flask of Natural Aggression', '1293742': 'Flask of Natural Precision', '1252554': 'Dragonfire Potion',
  '1252558': 'Potion of Elemental Purging', '1252559': 'Potion of Beast Slaying',
};

/** The debuffs every kill should have: shown even when nobody applied them, so a gap is visible. */
export const CORE_DEBUFFS = ['Sunder Armor', 'Faerie Fire', 'Curse of Recklessness', 'Curse of the Elements', 'Shadow Weaving'];
/** Debuffs the raid should keep on the boss. Fire Vulnerability is left out on purpose (officer request). */
export const BOSS_DEBUFFS: { name: string; group: string; note?: string }[] = [
  { name: 'Sunder Armor', group: 'Armour' },
  { name: 'Expose Armor', group: 'Armour' },
  { name: 'Faerie Fire', group: 'Armour' },
  { name: 'Curse of Recklessness', group: 'Curses' },
  { name: 'Curse of the Elements', group: 'Curses' },
  { name: 'Shadow Weaving', group: 'Spell', note: 'Needs a Shadow Priest' },
  { name: 'Shadow Vulnerability', group: 'Spell' },
  { name: 'Judgement of Wisdom', group: 'Judgements' },
  { name: 'Judgement of Light', group: 'Judgements' },
  { name: 'Judgement of the Crusader', group: 'Judgements' },
  { name: 'Demoralizing Shout', group: 'Mitigation' },
  { name: 'Thunder Clap', group: 'Mitigation' },
  { name: "Hunter's Mark", group: 'Physical' },
];

export interface TrackedBuff {
  label: string; auras: string[]; who: 'all' | 'melee' | 'physical' | 'mana';
  /** A raid buff: listed in the pull snapshot (logs from about 18 Dec 2026). Shouts and auras never are. */
  raid?: boolean;
  /** Longest it can last from one cast, in minutes. Auras have none: they last while you stand in range. */
  minutes?: number;
}
/**
 * Class buffs tracked for uptime on each pull (see analysis/classBuffs.ts for how each is read).
 * A buff that nobody in the logs shows is hidden rather than shown as 0%.
 */
export const TRACKED_BUFFS: TrackedBuff[] = [
  { label: 'Battle Shout', auras: ['Battle Shout'], who: 'melee', minutes: 6 },
  { label: 'Leader of the Pack', auras: ['Leader of the Pack'], who: 'melee' },
  { label: 'Trueshot Aura', auras: ['Trueshot Aura'], who: 'physical' },
  { label: 'Fortitude', auras: ['Prayer of Fortitude', 'Power Word: Fortitude'], who: 'all', raid: true, minutes: 60 },
  { label: 'Mark of the Wild', auras: ['Gift of the Wild', 'Mark of the Wild'], who: 'all', raid: true, minutes: 60 },
  { label: 'Kings', auras: ['Blessing of Kings', 'Greater Blessing of Kings'], who: 'all', raid: true, minutes: 60 },
  { label: 'Might', auras: ['Blessing of Might', 'Greater Blessing of Might'], who: 'melee', raid: true, minutes: 60 },
  { label: 'Wisdom', auras: ['Blessing of Wisdom', 'Greater Blessing of Wisdom'], who: 'mana', raid: true, minutes: 60 },
  { label: 'Intellect', auras: ['Arcane Intellect', 'Arcane Brilliance'], who: 'mana', raid: true, minutes: 60 },
  { label: 'Moonkin Aura', auras: ['Moonkin Aura'], who: 'mana' },
];

export const MANA_POTS = new Set(['Restore Mana', 'Major Mana Potion', 'Superior Mana Potion', 'Mana Potion', 'Greater Mana Potion']);
export const RUNES = new Set(['Demonic Rune', 'Dark Rune']);
/** Casts that are "debuff duty" and cost a DPS player global cooldowns. */
export const DUTY = new Set(['Sunder Armor', 'Expose Armor', 'Faerie Fire', 'Faerie Fire (Feral)', 'Curse of Recklessness', 'Curse of the Elements',
  'Curse of Shadow', 'Curse of Tongues', "Hunter's Mark", 'Demoralizing Shout', 'Thunder Clap']);
export const IGNORE_CAST = new Set(['Melee', 'Auto Shot', 'Shoot']);
export const WINDFURY = new Set(['Windfury Totem', 'Windfury Attack', 'Windfury Weapon']);
/**
 * Windfury Totem puts a weapon enchant on the shaman's group, which Forever doesn't log as a buff.
 * So its uptime is estimated from the procs: Windfury damage per point of white damage, against the
 * best-placed melee of the same team (who had it close to all the time). Classes that can get it:
 */
export const WINDFURY_CLASSES = new Set(['Warrior', 'Rogue', 'Paladin']);
/** The damage-table names of a Windfury Totem proc (Forever logs it as "Windfury Totem"). */
export const WINDFURY_PROC = new Set(['Windfury Totem', 'Windfury Attack']);

export const SLOT_NAME: Record<number, string> = {
  0: 'Head', 1: 'Neck', 2: 'Shoulder', 3: 'Shirt', 4: 'Chest', 5: 'Waist', 6: 'Legs', 7: 'Feet', 8: 'Wrist', 9: 'Hands',
  10: 'Ring', 11: 'Ring', 12: 'Trinket', 13: 'Trinket', 14: 'Back', 15: 'Main hand', 16: 'Off hand', 17: 'Ranged', 18: 'Tabard',
};

export const ROLES = ['Tank', 'Healer', 'Melee', 'Ranged'] as const;
export type Role = (typeof ROLES)[number];

export const CLASS_COLOUR: Record<string, string> = {
  Warrior: '#C69B6D', Paladin: '#F48CBA', Hunter: '#AAD372', Rogue: '#FFF468', Priest: '#FFFFFF', Shaman: '#0070DD',
  Mage: '#3FC7EB', Warlock: '#8788EE', Druid: '#FF7C0A',
};

/** Default role for a spec icon such as "Warrior-Protection" when the roster doesn't say. */
export function roleFromSpec(icon: string | undefined, cls: string): Role {
  const spec = (icon || '').split('-')[1] || '';
  if (['Protection', 'Guardian'].includes(spec)) return 'Tank';
  if (['Holy', 'Discipline', 'Restoration'].includes(spec)) return 'Healer';
  if (['Mage', 'Warlock', 'Hunter'].includes(cls)) return 'Ranged';
  if (cls === 'Priest' || (cls === 'Druid' && spec === 'Balance') || (cls === 'Shaman' && spec === 'Elemental')) return 'Ranged';
  return 'Melee';
}

/** Raid sizes that count as a raid. Smaller boss fights in the log (dungeons) are ignored. */
export const MIN_RAID_SIZE = 10;
/**
 * When a wipe is under way, the deaths that follow say nothing about the players, so they are not counted.
 * On a wipe pull the attempt is treated as lost once a quarter of the raid is dead (at least 3),
 * or as soon as a fifth of the raid (at least 3) die within 10 seconds of each other.
 * The deaths up to that point (and the first of a quick run) still count. Kills always count every death.
 */
export const WIPE = { share: 0.25, min: 3, burstShare: 0.2, burstMin: 3, burstWindowS: 10 };
/** DPS are compared with their own class on each kill when at least this many of the class (both teams) killed it; otherwise with all melee or ranged. */
export const PERF_MIN_PEERS = 3;

/**
 * Damage cooldowns worth pressing on most boss kills. Only the names are used: whether one is really usable
 * every fight is learnt from the logs (someone has to manage it on most of their kills before anyone is compared).
 */
export const COOLDOWNS: Record<string, string[]> = {
  Warrior: ['Death Wish', 'Recklessness', 'Blood Fury', 'Berserking', 'Sweeping Strikes'],
  Rogue: ['Adrenaline Rush', 'Blade Flurry', 'Cold Blood', 'Blood Fury', 'Berserking'],
  Mage: ['Arcane Power', 'Combustion', 'Presence of Mind', 'Icy Veins', 'Berserking'],
  Hunter: ['Rapid Fire', 'Bestial Wrath', 'Blood Fury', 'Berserking'],
  Shaman: ['Elemental Mastery', 'Lightning Mastery', 'Rage of the Farseer', 'Bloodlust', 'Blood Fury', 'Berserking'],
  Priest: ['Inner Focus', 'Power Infusion', 'Shadowfiend', 'Berserking'],
  Warlock: ['Amplify Curse', 'Blood Fury', 'Demonic Sacrifice'],
  Druid: ['Berserk', "Tiger's Fury", "Nature's Swiftness"],
  Paladin: ['Avenging Wrath'],
};

/**
 * Long-cooldown buttons outside the list above are found in the logs themselves (anything a damage dealer
 * presses that takes 45 seconds or more to come back), so talents, trinkets and Forever's own abilities are
 * tracked without naming them here. These are the ones left out: consumables, defensives, movement, crowd
 * control, utility and buffs, which say nothing about damage cooldown use.
 */
export const NOT_A_COOLDOWN = /Potion|Rune$|Healthstone|Water$|Bandage|First Aid|^Track |^Aspect of|Form$|Form \(|Totem|Rebirth|Resurrection|Redemption|Ancestral Spirit|Innervate|Tranquility|Evocation|Restore |Replenish|Shield|Ice Block|Divine (Shield|Intervention|Protection)|Lay on Hands|Blessing of|Aura$|Ward$|^Fade$|Sprint|^Dash$|Blink|Charge|Intercept|Vanish|Evasion|Feint|War Stomp|Cannibalize|Will of the Forsaken|Hammer of Justice|Kidney Shot|^Kick$|^Bash$|Death Coil|Nova$|Nature's Grasp|Taunt|Shout$|Mocking Blow|Last Stand|Retaliation|Revive|^Flare$|Dynamite|Sapper|Bomb$|Elixir|Rum |Snack|Noggenfogger|Protection$|Purging|Shatter Curse|Barkskin|Righteous Fury|Fortitude|Call of the Elements|Totemic|Second Wind|Stabilized|Drain Soul|Concussion Blow|Cold Snap|Holy Wrath|^Volley$|^Hurricane$|^Blizzard$|Bane of Doom|Mighty Rage|Bloodrage|Berserker Rage|Analyzing Weaknesses|Mana Tide|Stance$|Stealth|Ghost Wolf|Soulstone|Ritual of|Summon|Dismiss|Feign Death|Scare Beast|Freezing Trap|Frost Trap|Distracting Shot|Disarm|Challenging|Fear$|Howl of Terror|Hibernate|Entangling|Polymorph|Counterspell|Pummel|Earth Shock|Silence|Blind$|Gouge|Sap$|Tremor|Grounding/;

/** Cooldowns and buttons that only pay with two or more enemies: never counted or suggested on a single-target fight. */
export const CLEAVE_ONLY = new Set(['Sweeping Strikes', 'Blade Flurry', 'Cleave', 'Thunder Clap', 'Arcane Explosion', 'Blizzard', 'Flamestrike', 'Cone of Cold', 'Rain of Fire', 'Hellfire', 'Volley', 'Hurricane', 'Swipe', 'Holy Nova']);
/** A fight counts as multi-target when at least this share of the raid's damage went to something other than the main target. */
export const MULTI_TARGET_SHARE = 0.05;
/**
 * The button each spec presses whenever it is ready. Its cooldown is read from the logs (the shortest gap
 * anyone left between two uses), so a Forever change to it is picked up without editing this list.
 */
export const CORE_ABILITIES: Record<string, string[]> = {
  Warrior: ['Mortal Strike', 'Bloodthirst'],
  Priest: ['Mind Blast'],
  Shaman: ['Stormstrike'],
  Paladin: ['Crusader Strike'],
};

/** Debuffs left out of DoT uptime: ground effects and anything that isn't one player's job to keep on one target. */
export const NOT_A_DOT = new Set(['Pyroblast', 'Fireball', 'Frostbolt', 'Ignite', 'Mortal Strike', 'Hemorrhage', 'Consecration', 'Hunter\'s Mark', 'Explosive Trap', 'Immolation Trap', 'Rain of Fire', 'Hurricane', 'Blizzard', 'Flamestrike', 'Volley']);
