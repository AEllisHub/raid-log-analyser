# Blind & Behind raid analyser

A Warcraft Logs analyser for **WoW Classic Forever**. An officer pastes the two report links (Team Blind and Team Behind), presses Analyse, and gets the whole night: pulls and downtime, deaths, consumables, enchants, buff and debuff uptime, boss mechanics, healer mana, DPS against the raid and against Warcraft Logs percentiles, comparisons across nights for every rostered member, talking points, and a Discord shout-out picture.

Everything comes from Warcraft Logs. There is no server, no AI and nothing to install.

## Using it

1. Open `raid-analyser.html` (double-click it; any modern browser works).
2. Paste the Blind link in **Log 1** and the Behind link in **Log 2**, then press **Analyse**. A full night takes a minute or two.
3. Read **Overview**, then **Talking points**. Click any player for their report card.
4. **Discord post** builds the shout-out picture. Edit any line, then copy it, download it, or post it straight to a channel with a webhook (Settings).
5. **Share as a file** (top right of a report) saves that night as one HTML file anyone can open, with no key and no requests. Drop it in Discord for raiders.

Two logs from different nights are compared night against night instead of team against team.

The screen **Help** explains how every number is worked out.

## Saved data

Settings, roster, history and saved nights stay in the browser on that computer (IndexedDB). **Settings › Export backup** saves them to a file, and **Import backup** loads another officer's backup (their history is added to yours).

## Warcraft Logs requests

Warcraft Logs allows **800 requests an hour per key**, shared by everyone using that key. A full two-log night uses about 250. The file has the guild's public read-only key built in (the same one the officer sheet uses). Officers who analyse often should paste their own free key in **Settings** (warcraftlogs.com › profile › Web API › V1 Client Key).

Answers are saved in the browser, so opening or re-running a finished night costs nothing. Logs that ended under 30 minutes ago aren't saved, in case pulls are still uploading.

## Changing the rules

All guild-specific settings are plain text files in `src/config/`:

| File | What it holds |
|---|---|
| `guild.ts` | Guild name, team names and colours, Warcraft Logs site and the built-in key |
| `game.ts` | Consumables, weapon oils, boss debuffs, class buffs, mana items, duty spells, roles |
| `mechanics.ts` | Abilities that always count as avoidable on a boss, and ones that never do |
| `defaultRoster.ts` | The starting roster (officers normally edit the roster in the app) |

The analysis itself is in `src/analysis/` (one file per subject: consumables, gear, healers, boss knowledge, talking points, Discord). Thresholds for talking points are in `talking.ts`.

## Building

Needs Node.js 20 or newer.

```bash
npm install
npm run build        # writes dist/index.html, the whole app in one file
npm run typecheck
npm run dev          # live preview while editing
```

Rename `dist/index.html` to `raid-analyser.html` to hand it out.

## Hosting (optional)

The file works on its own, but to give the team a link (handy on phones), host `dist/index.html` on any static host: GitHub Pages, Netlify or Cloudflare Pages. The page only talks to `forever.warcraftlogs.com`, `assets.rpglogs.com` (icons) and Discord when someone presses Post.

## Developer scripts

`scripts/full.ts` runs the same steps as the app in Node and writes `.raw/analysis.json`, for checking numbers against real logs:

```bash
NODE_USE_ENV_PROXY=1 npx tsx scripts/full.ts <blindCode> <behindCode>
npx tsx scripts/points.ts   # print talking points and the Discord post
```

Answers are cached in `.cache/` (ignored by git).
