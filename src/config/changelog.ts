/**
 * What changed and when, newest first. Shown on the "What's new" page.
 * Add an entry for every fix or change before publishing. `officer: true` hides a line from the raider view,
 * so anything about officer-only screens (Raid comp, Usage, talking points, Discord, Loot, Roster, Settings) must carry it.
 */
export type ChangeKind = 'New' | 'Improved' | 'Fixed';
export interface Change { kind: ChangeKind; text: string; officer?: boolean }
export interface ChangeDay { date: string; changes: Change[] }

export const CHANGELOG: ChangeDay[] = [
  {
    date: '2026-12-23',
    changes: [
      { kind: 'New', text: 'Buffs and debuffs on individual bosses. Every boss page has a "Buffs and debuffs on this boss" section, the Buffs tab can show one boss at a time, and every report card lists that player\'s class buffs boss by boss. Debuffs are shown pull by pull, wipes included.' },
      { kind: 'Fixed', text: 'Class buffs (Fortitude, Mark of the Wild, blessings, Intellect, shouts and auras) used to read far too low. Forever\'s logs show a buff being lost but often not being cast, so they are now read from the buffs each player had at the pull, when each was lost, and deaths. Where the log doesn\'t say, you see a question mark instead of a low number. Nights saved before today need a re-run to show class buffs.' },
      { kind: 'Fixed', text: 'Windfury read too high for rogues and paladins on nights when only a few of them had it. It is now measured against pulls where Windfury was really up. Nights already saved are corrected when you open them.' },
      { kind: 'Improved', text: 'The colour grids on the Buffs tab fit a phone screen without scrolling sideways, and tapping a square shows what it means.' },
    ],
  },
  {
    date: '2026-12-22',
    changes: [
      { kind: 'New', text: 'Trials page: every trial member\'s progress in one place, with indicators for attendance, percentile, output, active time, deaths, avoidable damage, consumables and enchants, a night-by-night table and officer notes. Tick Trial on the Roster page to add someone.', officer: true },
      { kind: 'Fixed', text: 'Roster: pasting the whole Raid Rota tab now works (before, only an exact selection of columns I to Q did). The built-in roster is refreshed, which corrects Maedz and Tibast, whose character names had changed.', officer: true },
      { kind: 'New', text: 'This page: every fix and change from now on is listed here.' },
      { kind: 'New', text: 'Up to four logs in one night, for four 10-man Barrow Deeps groups. Press "Add a third and fourth log" on the Analyse page. Each group gets its own name and colour, and the Compare tab shows them side by side.' },
      { kind: 'Improved', text: 'The potion tip now treats a mana potion (or any other potion) as a fair use of the shared potion cooldown. It only appears when no potion was drunk on a kill, and for classes with mana it reads "Use your potion: damage or mana".' },
    ],
  },
  {
    date: '2026-12-21',
    changes: [
      { kind: 'New', text: 'Usage page: who is opening the analyser and which screens they use.', officer: true },
      { kind: 'New', text: 'The page counts visits, and the character picked under "Which one is you?" once a day. See Help for what is counted.' },
      { kind: 'Fixed', text: 'Attacks that did not land: only your own attacks on enemies are counted. Procs from items, enchants and auras sit on a separate line.' },
      { kind: 'New', text: 'Fight by fight: cancelled casts, and misses, dodges, parries and resists on each attempt.' },
      { kind: 'New', text: 'Report cards: a "Before your next raid" list, damage by ability and a death recap on each attempt.' },
      { kind: 'New', text: 'Raid comp board: Blind, Behind and Bench, drag and drop, fixed players, friendship groups, saved plans, swap suggestions and live scores.', officer: true },
      { kind: 'New', text: 'Potions and combat items are tracked on every attempt and on the Consumables tab.' },
      { kind: 'Fixed', text: 'Cooldown length is learnt per player and spec, so a melee hunter\'s Rapid Fire counts as five minutes.' },
      { kind: 'Fixed', text: 'Combustion and other cooldowns that only show as a buff are now picked up. Procs are shown as procs, never as buttons.' },
      { kind: 'Improved', text: 'Cooldowns are tracked for every class, talented or baseline.' },
      { kind: 'New', text: 'Fight by fight: overcapping rage and energy, core ability use against what was possible, and no cleave tips on single-target fights.' },
      { kind: 'New', text: 'Pull replay with the room drawn from the logs.' },
      { kind: 'Improved', text: 'Brilliant Wizard Oil is no longer suggested as an upgrade while it cannot be obtained.' },
    ],
  },
  {
    date: '2026-12-20',
    changes: [
      { kind: 'New', text: 'Mechanics check on every boss page, per team and per pull.' },
      { kind: 'New', text: 'Fight by fight breakdown on every report card, with a score for each attempt and boss.' },
      { kind: 'New', text: 'Rotation tab: DoT uptime and cooldown use.' },
      { kind: 'New', text: 'Raider view and officer sign-in.' },
      { kind: 'New', text: 'Loot priority for Hyjal Summit and Barrow Deeps.', officer: true },
      { kind: 'New', text: 'Warcraft Logs percentiles, wipe deaths left out of the counts, and the first version of the analyser on the team link.' },
    ],
  },
];
