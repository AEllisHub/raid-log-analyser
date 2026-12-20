/** Usage: npx tsx scripts/ledgercheck.ts earlier-raws.json... current-raws.json — prints attendance and drops received. */
import { readFileSync } from 'node:fs';
import { analyse } from '../src/analysis/night';
import { toHistory } from '../src/analysis/history';
import { DEFAULT_ROSTER } from '../src/config/defaultRoster';
import { lootLedger } from '../src/analysis/loot';

const files = process.argv.slice(2);
const nights = files.map(f => analyse(JSON.parse(readFileSync(f, 'utf8')).map((raw: any) => ({ raw })), DEFAULT_ROSTER));
const cur = nights[nights.length - 1];
const saved = nights.slice(0, -1).flatMap(a => toHistory(a, {} as any));
const led = lootLedger(saved, { codes: cur.reports.map(r => r.code), date: cur.reports[0].date, start: Math.min(...cur.reports.map(r => r.start)), players: cur.players });
const rows = Object.values(led).sort((a, b) => b.gained.length - a.gained.length);
console.log('members', rows.length, 'nights', rows[0]?.ofNights, 'with new pieces', rows.filter(r => r.gained.length).length);
rows.slice(0, 25).forEach(r => console.log(r.member.padEnd(16), `${r.nights}/${r.ofNights}`, 'worn', String(r.worn).padStart(2), 'tracked', r.tracked, 'new', r.gained.length, r.gained.map(g => `${g.name} (${g.date}, ${g.player})`).join('; ')));
