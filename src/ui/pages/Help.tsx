import { useApp } from '../state';
import type { ReactNode } from 'react';
import { Card } from '../components/ui';

const Item = ({ t, children }: { t: string; children: ReactNode }) => (
  <div className="insight"><div className="area">{t}</div><div>{children}</div></div>
);

/** How every number is worked out, so officers can explain it to raiders without asking anyone. */
export function HelpPage() {
  const { officer } = useApp();
  return (
    <div className="stack">
      <Card title="How to use it" sub="Two links in, everything out. No AI and no spreadsheets: every number comes from your Warcraft Logs reports.">
        <ol style={{ margin: 0, paddingLeft: 18, lineHeight: 1.8 }}>
          <li>On <b>Analyse</b>, paste the Team Blind link first and the Team Behind link second, then press Analyse. A full night takes a minute or two.</li>
          {officer ? <li>Start on <b>Overview</b>, then <b>Talking points</b> for who to praise and who to talk to. Click any player for their report card.</li> : <li>Start on <b>Overview</b>, then click any player (yourself included) for their report card.</li>}
          <li>Use <b>Bosses</b> to see what each fight does, what kills people and who takes avoidable damage.</li>
          {officer && <li>Open <b>Discord post</b>, check the lines, and copy or post the picture.</li>}
          <li><b>History</b> builds up as you analyse nights.{officer && ' Use Settings › Export backup to share it with another officer.'}</li>
          <li>Two logs from different nights are compared night against night instead of team against team.</li>
        </ol>
      </Card>

      <Card title="How players are compared" sub="Two scores for every DPS and healer. Use them together to see what a number is really telling you.">
        <Item t="Finding your own report card">On any night, pick your name in "Which one is you?" at the top right of the report. This browser remembers it, so every night after that has a My report card button. Your card holds your numbers, highlights, the fight-by-fight breakdown with a score for every boss attempt, your rotation and your gear.</Item>
        <Item t="1. WCL percentile (the main measure)">Straight from Warcraft Logs. Each kill is ranked against <b>every logged kill of that boss by the same class and spec on Forever</b>, from every guild. A percentile of 80 means that kill's DPS (or HPS for healers) beat 80% of them. 50 is the middle; 75+ is strong; under 25 has the most room to grow. The app shows the average over a player's kills and their best. Kill time isn't adjusted separately: DPS already includes it, so a slow, messy kill pulls everyone's percentile down.</Item>
        <Item t="2. vs class average (our own raid)">A player's DPS on a kill against the middle (median) of <b>our</b> players of the same class on the same boss that night, across both teams. 100% is the middle of our rogues, our warlocks and so on. If fewer than 3 of that class killed the boss, they are compared with all our melee or all our ranged instead (hover the number to see which). Healers are compared with their own team's healers, because healing depends on the damage the team takes.</Item>
        <Item t="Reading them together">
          <div className="table-wrap" style={{ marginTop: 6 }}>
            <table className="data">
              <thead><tr><th>Percentile</th><th>vs class avg</th><th>What it usually means</th></tr></thead>
              <tbody>
                <tr><td>Low</td><td>Low</td><td>Personal: rotation, gear, enchants, consumables, uptime or deaths. Start with the player's report card.</td></tr>
                <tr><td>Low</td><td>Fine or high</td><td>Raid-wide: slow kills, missing buffs or debuffs, group setup (Windfury, totems) or a long fight. Fix it as a team.</td></tr>
                <tr><td>Fine or high</td><td>Low</td><td>Our others of that class are very strong, or the player had a job that costs DPS (curses, Sunder, interrupts).</td></tr>
                <tr><td>High</td><td>High</td><td>Shout out.</td></tr>
              </tbody>
            </table>
          </div>
        </Item>
        <Item t="Good to know">Only kills that Warcraft Logs ranks have a percentile, and ranking can take a little while after upload. Tanks are left out of both scores. Warcraft Logs allows only a small number of percentile look-ups an hour, so on a busy night some fill in later with the "Fill in percentiles" button on the report.</Item>
      </Card>

      <Card title="How the numbers work">
        <Item t="vs class average">See How players are compared above. The median DPS of the same class and role on that boss across both teams, averaged over a player's kills; fewer than 3 of the class falls back to melee or ranged. Healers: their own team's healers. Tanks are left out.</Item>
        <Item t="WCL percentile">See How players are compared above. Warcraft Logs' own ranking of each kill against every player of the same spec on Forever, averaged over kills.</Item>
        <Item t="Avg − pct">vs class average as points above or below 100%, minus how far the percentile is from 50. Positive means stronger inside our raid than against other guilds, which usually points to raid-wide limits (kill speed, buffs, debuffs). Negative means the reverse.</Item>
        <Item t="Active time">Time spent casting or attacking divided by time alive on kills. Under 88% is flagged.</Item>
        <Item t="Consumables">A flask, battle and guardian elixir (or a flask), food and a weapon oil or stone, checked at the first 20 seconds of every boss pull. Forever's own snapshot misses many buffs, so each one is rebuilt from the whole night's buff events: a buff that fades proves it was up before that, for up to its duration. Elixirs are optional for healers, hunters aren't expected to flask, and the weapon isn't counted for hunters or feral druids.</Item>
        <Item t="Enchants">Uses each player's most complete gear record. A slot is expected when at least half the raid enchants it (Forever has neck and off-hand enchants). Upgrades are a higher version of the same enchant that someone in the raid already has. Wrong-stat means caster stats on physical classes or the reverse (Retribution, Protection and Enhancement are not checked).</Item>
        <Item t="Flasks that can't be seen">Warcraft Logs only knows about a buff if it is in the start-of-pull snapshot or if it is gained or lost while logging. In logs before about 18 December 2026 the snapshot left out the new Natural flasks, so one drunk before the raid and never lost is invisible. On those nights a player with no flask on record shows "can't tell" and it isn't counted against them. Later logs include the Natural flasks in the snapshot, so "no flask" there means Warcraft Logs has none on any pull.</Item>
{officer && <Item t="Loot priority">The Loot tab lists every drop from Hyjal Summit, Barrow Deeps and Onyxia, with who should get it next. The order is: the rank Wowhead's best-in-slot guide gives the item for that player's spec (BiS, Great, Good, Option), then the biggest item-level gain over the weakest item they wear in that slot, then whoever has fewer raid pieces. A player is left out when they already wear the item or something Wowhead rates as good or better. "Can use" means that spec's Wowhead guide has no raid drops yet, so the match is on armour, weapon type and role. Gear comes from the logs; the loot tables and Wowhead lists are built into the app and dated on the Loot tab. Beside it, "Attendance and drops received" shows how many saved raid nights each member attended and which raid drops first appeared on them, taken from the gear worn in the nights saved in this browser. Those are shown for officers to weigh and don't change the order, so treat it as a starting point for loot council.</Item>}
        <Item t="Deaths">Counted once per player per pull. <b>On a wipe, deaths stop counting once the attempt is lost</b>: when a quarter of the raid is dead (5 in a 20-man, 3 in a 10-man), or as soon as 4 or more die within 10 seconds of each other (3 in a 10-man). The deaths before that point, and the first of a quick run, still count, because they are the ones that caused the wipe. The rest show as hollow dots on the boss page and are never held against anyone. Kills count every death. A priest's Spirit of Redemption isn't counted twice. Early deaths are within 45 seconds of the pull.</Item>
        <Item t="Downtime">Time from the first to the last 20-man boss pull, minus all time in combat (bosses and trash). Over 35% is flagged.</Item>
        <Item t="Healer mana">From cast events on kills: mana spent, healing per mana, mana left at the kill and time out of mana (from 5% or less until back over 10%). Ideal is 0–15% left without running dry. Mana potions, Demonic and Dark Runes, Innervate and Mana Tide are counted.</Item>
        <Item t="Rotation: DoT uptime">For each boss kill, the share of the fight (while alive) that a player's damage-over-time effects were ticking on any enemy (the boss or an add), from Warcraft Logs' debuff events. Which effects count is learnt from the logs, not from a fixed list: the effect deals damage, is applied by a cast, and one cast keeps it up for 8 seconds or more. That leaves out procs, channels and spammed spells with a side effect. Players are compared with the best of the same spec in the same logs. A note only appears when that player kept it up at least 15 points longer.</Item>
        <Item t="Fight by fight (on every report card)">Each boss opens to its attempts, kills and wipes of 30 seconds or more. Every attempt has a checklist: always be casting (target 90% active), keep your DoTs up (85%), use your cooldowns (every use that fitted), come prepared (flask, elixir, food, weapon buff) and stay alive. The score out of 100 is how close each line came to its target, averaged; a boss's score is the average of its attempts. Suggestions are ordered by how much they matter and only compare with the best player of the same spec on the same boss. How many cooldown uses fit is worked out from the shortest gap anyone left between two uses in these logs, and only cooldowns the player pressed at least once that night are counted, so a racial or talent they don't have is never held against them. Going down once a wipe is under way doesn't lower the score. The timeline shows boss abilities, cooldowns, DoT bands and each button pressed; red boxes are pauses with nothing pressed (6 seconds for ranged, 10 for melee).</Item>
        <Item t="Core ability, overcapping and single-target fights (in Fight by fight)">Three checks that came from raider feedback. <b>Core ability on cooldown</b>: for Mortal Strike, Bloodthirst, Mind Blast, Stormstrike and Crusader Strike, how many times it was pressed against how many its cooldown allowed (for example 22 of 25), and how often another button was pressed while it was ready. Nobody reaches every one in a real fight, so the target is what the best player of the same spec managed on that boss. <b>Don't sit at full rage or energy</b>: the logs give rage or energy at each button press, so the app counts presses made at the cap and estimates the time spent there. Energy lost is worked out from its steady regeneration; exact rage lost can't be measured, because rage from white hits isn't logged. <b>Single target</b>: cleave buttons such as Sweeping Strikes and Blade Flurry are left out completely on fights where under 5% of the raid's damage went to a second target, and on fights with adds they are shown but never scored. These need a night analysed after 21 December; re-run an older night once to fill them in. <b>Cooldowns for every class</b>: besides the named damage cooldowns (Death Wish, Arcane Power, Lightning Mastery, Rage of the Farseer and so on), the app finds every other button a damage dealer presses that takes 45 seconds or more to come back, so talents, on-use trinkets and Forever's own abilities appear on the checklist and the timeline without anyone listing them. Those found this way are shown for reference and not scored. A cooldown only appears for a player who pressed it at least once that night, so one that was never pressed all night can't be seen.</Item>
        <Item t="Replay (▶ Replay on any pull)">See a pull from above: every player as a class-coloured dot with a health bar, the boss as an orange diamond, deaths as crosses. Play, pause, change speed or drag the slider; the marks under it are boss casts and deaths, and clicking one jumps there. Click a dot or a name to follow that player: their health, what they pressed and what hit them, with a trail of their last few seconds. Drag the map to move it and use + and − (or the mouse wheel) to zoom. It is on the Pulls tab, on each boss page's Pulls table and inside each attempt on a report card. Warcraft Logs has no maps for Forever's raids, so the room is drawn from where people have stood on that boss and fills in as more pulls are replayed. Each replay asks Warcraft Logs for about six requests the first time and is then kept in this browser.</Item>
        <Item t="Mechanics check (on every boss page)">For each team, every tracked mechanic with a verdict per pull. Dodge mechanics are the abilities counted as avoidable on that boss (the guild list, anything an officer ticks under What hurts, and abilities that only ever hit part of the raid). Survive mechanics are abilities that killed two or more people. Tanks are left out. Perfect: nobody was hit and nobody died to it. Clean: up to 10% of the raid hit, no deaths. Slipped: up to 30% hit, or one death. Failed: more than 30% hit, or two or more deaths. If an ability hits at least the same few players on every one of three or more pulls, it picks targets, so that number is not counted. Not reached means the pull ended before the ability came out. Raiders see the counts; officers also see who was hit.</Item>
        <Item t="Rotation: cooldowns">Counts the boss kills each damage cooldown was used on. A player is only compared with someone of the same spec who used it on at least three quarters of their kills, so a long cooldown nobody can press every fight isn't held against anyone.</Item>
        <Item t="Windfury">Forever doesn't log Windfury Totem as a buff (it's a weapon enchant), so it is estimated from the procs: each warrior, rogue and paladin's Windfury damage per point of auto-attack damage, against the best-placed players of the same class that night (taken as about 100%). Low Windfury is almost always group placement, not play.</Item>
        <Item t="Flasks">All flasks count, including the new Hyjal flasks (Natural Accuracy, Aggression, Precision and Swiftness). The list of flasks, elixirs, food and potions is in src/config/game.ts.</Item>
        <Item t="Buffs and debuffs">Boss debuff uptime (Sunder, Faerie Fire, curses, Shadow Weaving and more) is the share of kill time each was on the boss. Class buffs are uptime on each player over the pull.</Item>
        <Item t="Why this DPS">Each DPS is compared with the best player of the same spec on the same kills: time dead, active time, duty casts (Sunder, curses and so on), item level, Windfury, the biggest ability gaps and abilities they never use.</Item>
      </Card>

      <Card title="Boss knowledge and avoidable damage">
        <Item t="What hurts">For every boss the app learns from your own logs which abilities do damage, how many players each hits and who takes it. An ability that hits most of the raid is <b>Raid-wide</b>, one that mostly hits tanks is <b>Tank</b>, and one that only some players take is <b>Likely avoidable</b>.</Item>
        <Item t="Avoidable">Damage counts as avoidable when the guild list marks it, an officer ticks it on the Bosses screen, or it is "likely avoidable" and at least 0.5% of the damage taken. Melee hits and self-damage (runes, Life Tap and so on) never count. A player is flagged when they take at least twice the raid median per pull.</Item>
        <Item t="Casts">What the boss casts on most pulls, when it first casts it and how often after that, plus the debuffs it puts on players and what kills people on wipes and kills.</Item>
      </Card>

      {officer && <>
      <Card title="Talking points">
        <Item t="How they're picked">Each player gets facts that went well and facts to work on, each with a weight. Players with a clear positive balance become <b>Shout outs</b> (up to 5), players with the most to work on become <b>Conversations</b> (up to 9), and the rest are <b>Watch next week</b> or <b>On track</b>. Anything flagged on their previous night is marked "Also flagged last time".</Item>
        <Item t="Tone">The wording is factual and neutral so officers can quote it directly. Give context first: curse, interrupt or main-tank healing duties lower raw numbers, and one kill is a small sample.</Item>
        <Item t="Discord">Shout outs name players. Key takeaways and improvements never name or single out anyone.</Item>
      </Card>
      <Card title="Officer and raider views">
        <Item t="Two views">Without the officer password the app shows the raider view: the night, bosses, pulls, consumables, buffs, gear, healers, history and everyone's report card. Talking points, the Discord post, loot order, roster and settings only show after an officer signs in (the "Officer sign-in" link at the bottom of the page).</Item>
        <Item t="Report cards for raiders">In the raider view a report card lists what went well and "quick wins for next raid". It has no shout-out, conversation or watch labels, and nothing is coloured as a failing.</Item>
        <Item t="The password">Set or change it in Settings › Officer password. Only a scrambled fingerprint of it is stored in the app, never the password. Use Settings › Preview the raider view to check what raiders see.</Item>
        <Item t="Its limit">It keeps officer screens out of sight; it isn't encryption. The app and the logs are public, so someone who reads the source code could work the same notes out.</Item>
      </Card>
      </>}

      <Card title="Limits and privacy">
        <Item t="Requests">Warcraft Logs allows 800 requests an hour per key, shared by everyone using that key (the officer sheet uses the same guild key). A two-log night uses about 250. Answers are saved on this computer, so opening or re-running a finished night costs nothing. Officers who analyse often should add their own free key in Settings.</Item>
        <Item t="Live logs">A log that ended under 30 minutes ago isn't saved, in case more pulls are still being uploaded.</Item>
        <Item t="Your data">Everything stays in this browser. The app only talks to Warcraft Logs, its picture server for icons, and Discord when you press Post.</Item>
      </Card>
    </div>
  );
}
