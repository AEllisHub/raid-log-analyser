/**
 * Guild settings. Change these to rename teams, swap colours or point at a different Warcraft Logs site.
 * Officers can also change the API key and team names in the app's Settings screen; what they type there wins.
 */
export const GUILD = {
  name: 'Blind & Behind',
  /** Labels given to the first and second link by default. */
  teams: ['Blind', 'Behind'],
  /** Chart and badge colour for each team label (anything else gets the neutral colour). */
  teamColour: { Blind: '#9E85F2', Behind: '#DD7E6B', 'Both (40)': '#FF9900', '40-man only': '#8A8A8A' } as Record<string, string>,
  /** Darker brand shades used on the Discord graphic. */
  teamBrand: { Blind: '#351C75', Behind: '#DD7E6B' } as Record<string, string>,
  accent: '#FF9900',
  /** Warcraft Logs v1 API for WoW Classic Forever. */
  apiBase: 'https://forever.warcraftlogs.com/v1',
  siteBase: 'https://forever.warcraftlogs.com',
  /**
   * Public read-only key (the same one the officer sheet uses). Anyone with the file can see it.
   * To use your own: warcraftlogs.com > Settings > Web API (v1 client key), then paste it in the app's Settings.
   */
  defaultApiKey: 'adf390a8649f7e2de7844a1c1c9e981a',
  timeZone: 'Europe/London',
  /** The guild on Warcraft Logs, for the list of recent logs on the Analyse page. */
  wclGuild: { name: 'Blind and Behind', server: 'Normal', region: 'EU' },
  /**
   * Officer lock: a scrambled fingerprint of the officer password (never the password itself).
   * Make a new one in the app: Settings > Officer password > Create. Empty = no lock, everyone sees the officer screens.
   */
  officerLock: 'v1.310000._hyXPck-Dmhy-eTvUygZuA.MBr62z7h998piueMK3xJTsGXyDu_-tCZsqv2awLPMz4',
  /**
   * Visit counter: the guild's GoatCounter site code (the part before .goatcounter.com). Empty = nothing is counted.
   * Counts screens opened and the character picked under "Which one is you?". See src/ui/usage.ts.
   */
  usageCode: 'kakbab',
  /** Where the team opens the latest version (GitHub Pages). */
  siteUrl: 'https://aellishub.github.io/raid-log-analyser/',
};

export const teamColour = (team: string) => GUILD.teamColour[team] || '#8A8A8A';
