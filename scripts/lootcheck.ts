/** Usage: npx tsx scripts/lootcheck.ts raws.json [raid] — re-analyses saved raw logs and prints the loot priority. */
import { readFileSync, writeFileSync } from 'node:fs';
import { analyse } from '../src/analysis/night';
import { DEFAULT_ROSTER } from '../src/config/defaultRoster';
import { lootRows, nightRaid, playerUpgrades, TIER_LABEL } from '../src/analysis/loot';

const raws = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const a = analyse(raws.map((raw: any) => ({ raw })), DEFAULT_ROSTER);
if (process.argv[4]) writeFileSync(process.argv[4], JSON.stringify(a));
const raid = process.argv[3] || nightRaid(a.bossOrder);
const rows = lootRows(a.players, raid);
console.log(raid, 'items', rows.length, 'with candidates', rows.filter(r => r.cands.length).length, 'players', a.players.length);
const basis: Record<string, number> = {};
rows.forEach(r => r.cands.forEach(c => { basis[c.basis] = (basis[c.basis] || 0) + 1; }));
console.log('candidate rows by basis', basis, 'avg per item', (rows.reduce((s, r) => s + r.cands.length, 0) / rows.length).toFixed(1));
rows.slice(0, 400).forEach(r => console.log(`${r.item.boss.slice(0, 14).padEnd(14)} ${r.item.name.padEnd(34)} ${String(r.item.ilvl).padStart(2)} ${(r.item.type || r.item.token || '').padEnd(8)} own ${r.owners.length} better ${r.better} | ` +
  r.cands.slice(0, 5).map(c => `${c.member}[${c.spec.split(' ').map(w => w.slice(0, 3)).join('')}] ${TIER_LABEL(c.tier)} +${c.ilvlGain}`).join(', ') + (r.cands.length > 5 ? ` +${r.cands.length - 5}` : '')));
const p = a.players.find(x => x.spec.includes('Fury'))!;
console.log('\nUpgrades for', p.member, p.spec);
playerUpgrades(p, a.players).slice(0, 12).forEach(u => console.log(' ', TIER_LABEL(u.c.tier).padEnd(7), u.item.name.padEnd(34), u.item.boss.padEnd(26), 'replaces', u.c.replaces?.name, u.c.replaces?.ilvl, '+' + u.c.ilvlGain));
