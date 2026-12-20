/** Usage: npx tsx scripts/analyse.ts — re-analyses .raw/raws.json (written by full.ts) without any requests and prints a summary to compare with the sheet. */
import { readFileSync, writeFileSync } from 'node:fs';
import { analyse } from '../src/analysis/night';
import { DEFAULT_ROSTER } from '../src/config/defaultRoster';

const raws = JSON.parse(readFileSync('.raw/raws.json', 'utf8'));
const a = analyse(raws.map((raw: any) => ({ raw })), DEFAULT_ROSTER);
writeFileSync('.raw/analysis.json', JSON.stringify(a));
console.log('mode', a.mode, a.reports.map(r => r.label + ' ' + r.date).join(' | '));
for (const s of a.sections) console.log(s.team.padEnd(10), s.section, 'pulls', s.pulls, 'kills', s.kills, 'span', s.spanMin, 'boss', s.bossMin, 'trash', s.trashMin, 'idle', s.idleMin, 'down%', s.downtimePct.toFixed(3), 'deaths', s.deaths, 'dpp', s.deathsPerPull.toFixed(2), 'killDps', s.avgKillDps);
console.log('rows', a.rows.length, 'players', a.players.length, 'healers', a.healers.length, 'buffsSeen', a.buffsSeen.join(','));
for (const p of a.players.slice(0, 12)) console.log(p.team.padEnd(7), p.member.padEnd(12), p.role.padEnd(7), 'perf', p.perf?.toFixed(3), 'pct', p.pct?.toFixed(0), 'cons', p.consScore.toFixed(3), p.consMissing, '| ench', p.enchantPct?.toFixed(2), p.gear?.missing.join(','), '| flags', p.flags.join(','));
