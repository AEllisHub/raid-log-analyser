/** Usage: NODE_USE_ENV_PROXY=1 npx tsx scripts/full.ts CODE CODE — the same steps as the app, in Node, writing .raw/analysis.json */
import { writeFileSync } from 'node:fs';
import { duplicateFortyMan, fetchFightList, fetchHealerSpells, fetchParses, fetchReport } from '../src/api/fetchReport';
import { analyse } from '../src/analysis/night';
import { DEFAULT_ROSTER } from '../src/config/defaultRoster';
import { nodeWcl } from './nodeWcl';

const codes = process.argv.slice(2).filter(c => !c.startsWith('-'));
const noPct = process.argv.includes('--no-pct');
const wcl = nodeWcl();
const t = Date.now();
const lists = await Promise.all(codes.map(c => fetchFightList(wcl, c)));
const skips = duplicateFortyMan(lists);
const raws = await Promise.all(codes.map((c, i) => fetchReport(wcl, c, lists[i], skips[i], m => console.error(m))));
writeFileSync('.raw/raws.json', JSON.stringify(raws));
console.error('base fetch', JSON.stringify(wcl.stats));
const first = analyse(raws.map(raw => ({ raw })), DEFAULT_ROSTER);
try { await Promise.all(raws.map((raw, i) => fetchHealerSpells(wcl, raw, [...new Set(first.healers.filter(h => h.report === i).map(h => h.player))]))); } catch (e) { console.error('healer spells failed', (e as Error).message); }
console.error('after healer spells', JSON.stringify(wcl.stats));
if (!noPct) {
  const charsPer = raws.map((_, i) => [...new Map(first.rows.filter(r => r.report === i && r.kill && r.role !== 'Tank').map(r => [r.player, { name: r.player, healer: first.players.some(p => p.player === r.player && p.role === 'Healer') }])).values()]);
  const st = await fetchParses(wcl, raws, charsPer, 'main', m => console.error(m));
  console.error('percentiles', JSON.stringify(st));
}
writeFileSync('.raw/raws.json', JSON.stringify(raws));
if (raws.some(r => r.parsesLimited)) console.error('percentiles were limited by Warcraft Logs');
const a = analyse(raws.map(raw => ({ raw })), DEFAULT_ROSTER);
writeFileSync('.raw/analysis.json', JSON.stringify(a));
console.log('done in', (Date.now() - t) / 1000, 's', JSON.stringify(wcl.stats), 'size', JSON.stringify(a).length);
const withPct = a.rows.filter(r => r.kill && r.pct !== null).length, kills = a.rows.filter(r => r.kill).length;
console.log('percentiles on', withPct, 'of', kills, 'kill rows');
for (const s of a.sections) console.log(s.team.padEnd(10), s.section, 'pulls', s.pulls, 'kills', s.kills, 'span', s.spanMin, 'idle', s.idleMin, 'deaths', s.deaths, 'killDps', s.avgKillDps);
a.players.slice(0, 6).forEach(p => console.log(p.member, p.role, 'perf', p.perf?.toFixed(3), 'cons', p.consScore.toFixed(3), 'pct', p.pct?.toFixed(0), 'healer top', p.healer?.top));
