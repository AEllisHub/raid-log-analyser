/**
 * Avoidable damage, per boss.
 * The Mechanics screen lists every ability that hit the raid. Abilities named here are counted as
 * "avoidable" straight away; officers can tick more in the app (saved in their browser).
 * Add an ability here to make it the default for everyone who gets a new copy of the file.
 * Use "*" for abilities that are avoidable on every boss.
 */
export const AVOIDABLE: Record<string, string[]> = {
  '*': [],
  'Gharalis the Abyssal': ['Rotting Spit', 'Boiling Water'],
  'Ancient of Decay': ['Spore Explosion'],
};

/** Abilities never counted as avoidable (they're the player's own or plain boss melee). */
export const NEVER_AVOIDABLE = new Set(['Melee', 'Goblin Sapper Charge', 'Demonic Rune', 'Dark Rune', 'Life Tap', 'Hellfire', 'Shadow Word: Death', 'Bloodrage']);
