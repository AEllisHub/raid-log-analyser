/** Checks on the rules people rely on. Run with `npm test`; the publish workflow runs them before every release. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addBuffCasts } from '../src/api/fetchReport';
import { buildComp, diffLines, layoutOf, objective, parseRota, scoreOf, suggestSwaps, tryAnother } from '../src/analysis/comp';
import { prepList } from '../src/analysis/prep';
import { potKind, potionsOf } from '../src/analysis/potions';
import { applySelfBuffs, classifySelfBuffs } from '../src/analysis/selfbuffs';
import { mechanicsFor } from '../src/analysis/mechanics';
import { cdLen, reviewKill } from '../src/analysis/review';
import { union } from '../src/analysis/rotation';
import type { Analysis, PlayerSummary, Pull, Row } from '../src/analysis/types';
import { coverage, wipeCut } from '../src/analysis/util';
import { OFFICER_TABS, checkLock, makeLock } from '../src/ui/officer';

const row = (o: Partial<Row>): Row => ({
  report: 0, team: 'Blind', boss: 'Test Boss', pull: 1, pullKey: '0|1', kill: true, size: 20, fightId: 1, player: 'A', member: 'A', cls: 'Warrior', spec: 'Warrior-Fury', role: 'Melee', dur: 200,
  dps: 500, hps: 0, perf: 1, pct: 50, overheal: 0, active: 0.95, died: false, deathS: null, flask: 'Flask of the Titans', battle: 'Elixir of the Mongoose', guardian: '', food: 'Well Fed', weapon: 'Stone', potions: 0,
  buffs: {}, taken: {}, takenTotal: 0, wfDmg: 0, whiteDmg: 0, debuffsGot: {}, ilvl: 60, ...o,
});
const pull = (o: Partial<Pull>): Pull => ({ key: '0|1', report: 0, fightId: 1, team: 'Blind', boss: 'Test Boss', pull: 1, kill: true, size: 20, start: 0, end: 200000, dur: 200, raidDps: 0, raidHps: 0, deaths: [], firstDeath: null, wipeDeaths: [], hpLeft: null, gapBefore: null, players: 20, phase: null, bossCasts: {}, ...o });
const player = (o: Partial<PlayerSummary>): PlayerSummary => ({ key: 'Blind|A', report: 0, team: 'Blind', player: 'A', member: 'A', cls: 'Warrior', spec: 'Warrior-Fury', role: 'Melee', pulls: 1, kills: 1, perf: 1, bestKill: '', lowestKill: '', pct: 50, bestPct: 50, medianPct: 50, active: 0.95, deaths: 0, killDeaths: 0, overheal: null, flaskPct: 1, elixirPct: 1, foodPct: 1, weaponPct: 1, consScore: 1, consMissing: '', ilvl: 60, enchantPct: 1, buffs: {}, takenTotal: 0, flags: [], ...o } as PlayerSummary);
const night = (rows: Row[], pulls: Pull[], players: PlayerSummary[], extra: Partial<Analysis> = {}): Analysis => ({
  version: 2, createdAt: 0, mode: 'teams', reports: [{ code: 'x', label: 'Blind', title: '', owner: '', start: 0, end: 1, date: '2026-12-16', zoneName: '', index: 0 }], sections: [], pulls, timeline: [], debuffs: [], rows, players, healers: [],
  icons: {}, buffsSeen: [], bossOrder: ['Test Boss'], bossIds: {}, bosses: [], hasCasts: true, abil: ['Bloodthirst', 'Death Wish', 'Blood Fury'], cdGap: { 'Death Wish': 180, 'Blood Fury': 120 }, ...extra,
});
/** casts as [seconds, ability index] pairs -> the stored form */
const casts = (list: [number, number][]) => list.flatMap(([t, i]) => [t * 10, i]);

test('overlapping intervals are joined before uptime is counted', () => {
  assert.deepEqual(union([[0, 10], [5, 20], [30, 40]]), [[0, 20], [30, 40]]);
  assert.equal(coverage([[0, 10], [5, 20]], 0, 40), 0.5);
});

test('deaths stop counting once a wipe is under way', () => {
  const rule = { share: 0.25, min: 3, burstShare: 0.2, burstMin: 3, burstWindowS: 10 };
  assert.equal(wipeCut([10, 50, 90, 130, 170, 171, 172], 20, rule), 5, 'a quarter of 20 is the cap');
  assert.equal(wipeCut([10, 60, 61, 62, 63, 64], 20, rule), 2, 'four deaths inside ten seconds is the wipe starting');
  assert.equal(wipeCut([10, 80], 20, rule), 2, 'two spread-out deaths all count');
});

test('the officer lock accepts only the right password and never stores it', async () => {
  const lock = await makeLock('four random test words');
  assert.ok(!lock.includes('four random'));
  assert.equal(await checkLock(lock, 'four random test words'), true);
  assert.equal(await checkLock(lock, 'four random test word'), false);
  assert.equal(await checkLock('', 'anything'), false);
  assert.deepEqual(OFFICER_TABS, ['talking', 'loot', 'discord']);
});

test('a cooldown the player never pressed all night (a racial they may not have) is not held against them', () => {
  const r = row({ casts: casts([[1, 0], [5, 0], [9, 0], [13, 0], [17, 0], [21, 0]]) });
  const peer = row({ player: 'B', member: 'B', team: 'Behind', dps: 900, pullKey: '1|1', casts: casts([[1, 2], [2, 0], [6, 0], [10, 0], [14, 0], [130, 2]]) });
  const a = night([r, peer], [pull({})], [player({}), player({ key: 'Behind|B', player: 'B', member: 'B', team: 'Behind' })]);
  const v = reviewKill(a, a.players[0], r, {});
  assert.ok(!v.suggestions.some(s => /Blood Fury/.test(s.what)), v.suggestions.map(s => s.what).join('; '));
  assert.ok(!v.rules.some(x => x.id === 'cds'));
});

test('a cooldown the player does use is counted against how many uses fitted', () => {
  const r = row({ dur: 400, casts: casts([[2, 1], [3, 0], [8, 0], [12, 0], [16, 0], [20, 0]]) });
  const a = night([r], [pull({ dur: 400 })], [player({})]);
  const v = reviewKill(a, a.players[0], r, {});
  const cd = v.rules.find(x => x.id === 'cds')!;
  assert.equal(cd.items[0].text.startsWith('1 of 3'), true, cd.items[0].text);   // 0:02, 3:02 and 6:02 would all have fitted in 6:40
  assert.ok(v.suggestions.some(s => s.what === 'Fit in another Death Wish'));
});

test('going down in a wipe does not lower the score, a real death does', () => {
  const wiped = row({ kill: false, wiped: true, deathS: 150, casts: casts([[1, 0], [5, 0], [9, 0], [13, 0], [17, 0]]) });
  const died = row({ died: true, deathS: 100, casts: casts([[1, 0], [5, 0], [9, 0], [13, 0], [17, 0]]) });
  const a = night([wiped], [pull({ kill: false })], [player({})]);
  assert.equal(reviewKill(a, a.players[0], wiped, {}).rules.find(x => x.id === 'alive')!.value, 1);
  const b = night([died], [pull({ deaths: [{ player: 'A', member: 'A', t: 100, cause: 'Cleave', killingBlow: true }] })], [player({})]);
  const v = reviewKill(b, b.players[0], died, {});
  assert.equal(v.rules.find(x => x.id === 'alive')!.value, 0.5);
  assert.equal(v.suggestions[0].severity, 'major');
});

test('a flask that the log cannot see is "can\'t tell", not missing', () => {
  const r = row({ flask: '' });
  const a = night([r], [pull({})], [player({})]);
  a.reports[0].flaskBlind = true;
  const prep = reviewKill(a, a.players[0], r, {}).rules.find(x => x.id === 'prep')!;
  assert.equal(prep.value, 1);
  assert.ok(prep.items[0].na);
});

test('mechanic verdicts: perfect, clean, slipped, failed, and tanks are left out', () => {
  const mk = (pullNo: number, hit: number, deaths = 0) => {
    const key = `0|${pullNo}`;
    const rows = Array.from({ length: 20 }, (_, i) => row({ player: `P${i}`, member: `P${i}`, pull: pullNo, pullKey: key, role: i < 2 ? 'Tank' : 'Melee', taken: i < 2 || i - 2 < hit ? { Fire: 1000 } : {} }));
    return { rows, pull: pull({ key, pull: pullNo, kill: false, deaths: Array.from({ length: deaths }, (_, i) => ({ player: `P${i + 2}`, member: `P${i + 2}`, t: 50, cause: 'Fire', killingBlow: true })) }) };
  };
  const ps = [mk(1, 0), mk(2, 1), mk(3, 3), mk(4, 8), mk(5, 1, 2)];
  const a = night(ps.flatMap(p => p.rows), ps.map(p => p.pull), []);
  const b = { boss: 'Test Boss', size: 20, pulls: 5, kills: 0, bestKill: null, wipes: [], abilities: [{ name: 'Fire', damage: 1, share: 1, perPull: 1, hitShare: 0.2, tankShare: 0.1, pullsSeen: 5, deaths: 2, kind: 'Likely avoidable' as const, top: [] }], casts: [], debuffs: [], deathCauses: [{ cause: 'Fire', count: 2, onKills: 0 }], kill: null, wipe: null };
  const m = mechanicsFor(a, b, new Set(['Fire']))[0];
  assert.deepEqual(m.teams[0].pulls.map(p => p.verdict), ['perfect', 'clean', 'slipped', 'failed', 'failed']);
  assert.equal(m.teams[0].pulls[1].present, 18);
});

test('rage and energy capping is read from the value logged at each press', async () => {
  const { capOf } = await import('../src/analysis/casts');
  // energy: 100 max, spends 40 at t=0 (60 left); back to full after 4 s; next press at 10 s was capped for 6 s = 60 energy lost
  const e = capOf([[0, 100, 100, 3, 40], [10, 100, 100, 3, 40], [12, 80, 100, 3, 40], [14, 60, 100, 3, 40], [16, 40, 100, 3, 40]])!;
  assert.equal(e.kind, 'energy'); assert.equal(e.n, 2); assert.equal(e.sec, 6); assert.equal(e.wasted, 60);
  // rage (logged x10): one press at full rage after a 4 s gap counts half the gap
  const r = capOf([[0, 300, 1000, 1, 250], [4, 1000, 1000, 1, 300], [6, 500, 1000, 1, 300], [8, 400, 1000, 1, 0], [10, 300, 1000, 1, 0]])!;
  assert.equal(r.kind, 'rage'); assert.equal(r.n, 1); assert.equal(r.sec, 2); assert.equal(r.wasted, undefined);
  assert.equal(capOf([[0, 100, 100, 3, 0]]), undefined);
});

test('a cooldown seen only as a self-buff counts as a press, once per gain, and never doubles a logged press', () => {
  const casts = [
    { timestamp: 1000, type: 'cast', sourceID: 1, ability: { name: 'Fireball' } },
    { timestamp: 2000, type: 'cast', sourceID: 2, ability: { name: 'Berserking' } },
  ];
  const buffs = [
    { timestamp: 1500, type: 'applybuff', sourceID: 1, targetID: 1, ability: { name: 'Combustion' } },
    { timestamp: 9000, type: 'applybuff', sourceID: 1, targetID: 1, ability: { name: 'Combustion' } },
    { timestamp: 2000, type: 'applybuff', sourceID: 2, targetID: 2, ability: { name: 'Berserking' } },
    { timestamp: 99000, type: 'applybuff', sourceID: 1, targetID: 1, ability: { name: 'Combustion' } },
  ];
  const out = addBuffCasts(casts, buffs, 0, 10000);
  assert.deepEqual(out.map(c => `${c.sourceID}:${c.ability.name}@${c.timestamp}`), ['1:Fireball@1000', '1:Combustion@1500', '2:Berserking@2000', '1:Combustion@9000']);
});

test('self-buffs with no button press: a rare long one is a cooldown, a frequent one is a proc, a pressed one is neither', () => {
  const ab = (name: string) => ({ name });
  const fight = (id: number) => {
    const t0 = id * 1e6, ev: any[] = [];
    // Combustion: once at 15 s and again at 215 s, 12 s long. Heating Up: every 20 s, 5 s long. Berserking: pressed.
    [15, 215].forEach(s => ev.push({ timestamp: t0 + s * 1000, type: 'applybuff', sourceID: 1, ability: ab('Hidden Burn') }, { timestamp: t0 + (s + 12) * 1000, type: 'removebuff', sourceID: 1, ability: ab('Hidden Burn') }));
    for (let s = 5; s < 240; s += 20) ev.push({ timestamp: t0 + s * 1000, type: 'applybuff', sourceID: 1, ability: ab('Hot Streak') }, { timestamp: t0 + (s + 5) * 1000, type: 'removebuff', sourceID: 1, ability: ab('Hot Streak') });
    ev.push({ timestamp: t0 + 16000, type: 'applybuff', sourceID: 1, ability: ab('Berserking') }, { timestamp: t0 + 26000, type: 'removebuff', sourceID: 1, ability: ab('Berserking') });
    return { id, start_time: t0, end_time: t0 + 240000, selfBuffs: ev, casts: [{ timestamp: t0 + 16000, type: 'cast', sourceID: 1, ability: ab('Berserking') }] };
  };
  const reps: any[] = [{ index: 0, id2name: { 1: 'Mage A' }, raw: { fj: { friendlies: [{ id: 1, type: 'Mage', name: 'Mage A' }] } }, fights: [fight(1), fight(2)] }];
  assert.deepEqual(classifySelfBuffs(reps), { 'Mage\tHidden Burn': 'cd', 'Mage\tHot Streak': 'proc' });
  const out = applySelfBuffs(reps, () => {});
  assert.equal(reps[0].fights[0].casts.filter((c: any) => c.ability.name === 'Hidden Burn' && c.fromBuff).length, 2);
  assert.equal(out.procs['0|1|Mage A']['Hot Streak'].length, 12);
});

test('potions: kinds, the shared two-minute cooldown and what was possible', () => {
  assert.equal(potKind('Mighty Rage'), 'damage');
  assert.equal(potKind('Restore Mana'), 'mana');
  assert.equal(potKind('Healing Potion'), 'healing');
  assert.equal(potKind('Major Healthstone'), 'healthstone');
  assert.equal(potKind('Create Healthstone'), null);
  assert.equal(potKind('Demonic Rune'), 'rune');
  assert.equal(potKind('Goblin Sapper Charge'), 'explosive');
  assert.equal(potKind('Greater Stoneshield'), 'defensive');
  assert.equal(potKind('Mortal Strike'), null);
  const abil = ['Mighty Rage', 'Mortal Strike', 'Major Healthstone', 'Healing Potion'];
  const r = row({ dur: 250, casts: [50, 0, 60, 1, 900, 2, 1300, 3] });
  const p = potionsOf({ abil } as unknown as Analysis, r)!;
  assert.deepEqual([p.potions, p.possible, p.by.damage, p.by.healing, p.by.healthstone], [2, 3, 1, 1, 1]);
  assert.equal(potionsOf({ abil } as unknown as Analysis, row({ dur: 250 })), null);
});

test('raid comp: reads the rota layout, honours statuses and fixed players, and checks buffs', () => {
  const head = ['', '', '', 'Bench', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', ''].join('\t');
  const dates = [...Array(18).fill(''), '23-12', '27-12'].join('\t');
  const conf = ['confirmed?', ...Array(17).fill(''), 'TRUE', 'FALSE'].join('\t');
  const cols = ['5', '', '', '', 'TANKS', '', '', 'LV', '', 'Main', 'Role', 'Class', 'Off_R', 'Offspec', 'Alt', 'Role', 'Class', 'Joined', '40', '40'].join('\t');
  const p = (nick: string, role: string, cls: string, off: string, st: string, alt = '', altRole = '', altCls = '') => ['New', '0', '0', '0', '', '', '', '60', nick, nick + ' Char', role, cls, off, cls, alt, altRole, altCls, 'Day1', 'IN', st].join('\t');
  const text = [head, dates, conf, cols,
    p('T1', 'Tank', 'Warrior', 'Melee', 'IN'), p('T2', 'Tank', 'Paladin', 'Melee', 'IN'), p('B1', 'Melee', 'Rogue', 'Tank', ''), p('T3', 'Tank', 'Druid', 'Melee', 'IN'),
    p('H1', 'Healer', 'Priest', 'Ranged', 'IN'), p('H2', 'Healer', 'Shaman', 'Ranged', 'OUT'),
    p('M1', 'Melee', 'Warrior', 'Tank', 'IN'), p('M2', 'Melee', 'Rogue', 'Healer', 'IN'), p('R1', 'Ranged', 'Priest', 'Healer', 'OFFSPEC'), p('R2', 'Ranged', 'Mage', 'Ranged', 'ALT', 'Altlock', 'Ranged', 'Warlock'),
    ['6', '', '', '', 'CASUALS'].join('\t'), p('C1', 'Ranged', 'Warlock', 'Ranged', ''), 'Roster (In)'].join('\n');
  const rota = parseRota(text);
  assert.deepEqual(rota.dates, [{ key: '23-12', confirmed: true }, { key: '27-12', confirmed: false }]);
  assert.equal(rota.players.length, 11);
  const c = buildComp(rota, { date: '27-12', healers: 4, teams: 2, pins: { T3: 1, M1: 1 }, hint: () => undefined, teamNames: ['Blind', 'Behind'] });
  const all = [...c.teams[0].slots, ...c.teams[1].slots], of = (n: string) => all.find(s => s.nick === n)!;
  assert.deepEqual(c.out.map(o => `${o.nick}:${o.status}`), ['B1:no answer', 'H2:OUT']);   // a blank is no answer, OUT is out; a casual with no status isn't listed
  assert.equal(all.some(s => s.nick === 'C1'), false);
  assert.equal(of('R1').role, 'Healer'); assert.equal(of('R1').how, 'offspec');
  assert.equal(of('R2').cls, 'Warlock'); assert.equal(of('R2').char, 'Altlock');
  assert.ok(c.teams[1].slots.some(s => s.nick === 'T3' && s.pinned) && c.teams[1].slots.some(s => s.nick === 'M1' && s.pinned));
  assert.equal(of('M2').role, 'Melee');                                  // nobody is switched to an offspec by the app
  assert.ok(c.notes.some(n => /healers are in/.test(n) && n.includes('M2')));   // the short role says who could cover it
  assert.equal(all.filter(s => s.role === 'Tank').length, 3);            // a fixed player is never moved to an offspec by the app
  assert.ok(c.teams[0].buffs.find(b => b.name === 'Curses')!.have + c.teams[1].buffs.find(b => b.name === 'Curses')!.have === 1);
  // a role set by an officer wins over the rota, and a friendship group stays in one team
  const hint = (_c: string, n: string) => ({ team: n === 'T1' ? 0 : n === 'R2' ? 1 : null, perf: n === 'M1' ? 1.2 : null, heal: n === 'H1' ? 0.9 : null, survive: 0.8 });
  const d = buildComp(rota, { date: '27-12', healers: 4, teams: 2, pins: { T3: 1 }, roles: { T1: 'Melee' }, groups: [['T1', 'R2'], ['H1', 'M2']], hint, teamNames: ['Blind', 'Behind'] });
  const both = [...d.teams[0].slots, ...d.teams[1].slots], at = (n: string) => d.teams.findIndex(t => t.slots.some(x => x.nick === n));
  assert.equal(both.find(x => x.nick === 'T1')!.role, 'Melee'); assert.equal(both.find(x => x.nick === 'T1')!.how, 'set');
  assert.equal(at('T1'), at('R2')); assert.equal(at('H1'), at('M2'));
  assert.equal(d.notes.some(n => n.startsWith('Friendship group split')), false);
  // the stand-by tank and healer are damage dealers whose other rota role covers it, and never the same person
  d.teams.forEach(t => { if (t.flex.Tank && t.flex.Healer) assert.notEqual(t.flex.Tank, t.flex.Healer); });
  const m1 = both.find(x => x.nick === 'M1')!;
  assert.equal(d.teams[at('M1')].flex.Tank, m1.role === 'Melee' ? 'M1' : d.teams[at('M1')].flex.Tank);
  // teams arranged by hand stay exactly as placed: nothing is swapped back, and a fixed player still wins
  const lay: Record<string, number> = {}; both.forEach(x => { lay[x.nick] = at(x.nick); }); lay.R2 = 1 - at('R2'); lay.T3 = 0;
  const e = buildComp(rota, { date: '27-12', healers: 4, teams: 2, pins: { T3: 1 }, roles: { T1: 'Melee' }, groups: [['T1', 'R2']], layout: lay, hint, teamNames: ['Blind', 'Behind'] });
  const at2 = (n: string) => e.teams.findIndex(t => t.slots.some(x => x.nick === n));
  both.filter(x => x.nick !== 'T3').forEach(x => assert.equal(at2(x.nick), lay[x.nick], x.nick));
  assert.equal(at2('T3'), 1);
  assert.ok(e.notes.some(n => n.startsWith('Friendship group split')));   // moving R2 away from T1 is allowed, and said
  // few people in is one raid, shown under the first name of the character; an officer's stand-by pick wins
  const one = buildComp(rota, { date: '27-12', healers: 4, pins: {}, flex: { 0: { Tank: 'R2' } }, hint, teamNames: ['Blind', 'Behind'] });
  assert.equal(one.teams.length, 1); assert.equal(one.teams[0].flex.Tank, 'R2'); assert.equal(one.teams[0].flexSet.Tank, true);
  assert.equal(one.teams[0].slots.find(x => x.nick === 'T1')!.name, 'T1'); assert.equal(one.teams[0].slots.find(x => x.nick === 'R2')!.name, 'Altlock');
  // scores: an empty slot counts as nothing, an unlogged player as average, and only a log in that role counts
  const sc = scoreOf([{ ...m1, role: 'Melee', perf: 1.2 }, { ...m1, nick: 'x', role: 'Ranged', perf: null }, { ...m1, nick: 'h', role: 'Healer', heal: 0.9, perf: null }], 4);
  assert.equal(sc.damage, Math.round(100 * 2.2 / 14)); assert.deepEqual(sc.damageFrom, [1, 2]);
  assert.equal(sc.healing, Math.round(100 * 0.9 / 4)); assert.equal(sc.survive, 80);
});

test('a cooldown\'s length is learnt per player and spec, never borrowed from another spec', () => {
  const a = night([], [], [], { cdGap: { 'Rapid Fire': 180, 'Hunter-Marksmanship\tRapid Fire': 180, 'Behind|N\tRapid Fire': 300, 'Hunter-Survival\tRapid Fire': 300 } });
  assert.equal(cdLen(a, 'Behind|N', 'Hunter-Survival', 'Hunter-Survival', 'Rapid Fire'), 300);     // their own presses
  assert.equal(cdLen(a, 'Blind|M', 'Hunter-Survival', 'Hunter-Survival', 'Rapid Fire'), 300);      // same spec
  assert.equal(cdLen(a, 'Blind|B', 'Hunter-BeastMastery', 'Hunter-BeastMastery', 'Rapid Fire'), undefined);   // no evidence: nothing is assumed
  const old = night([], [], [], { cdGap: { 'Rapid Fire': 180 } });
  assert.equal(cdLen(old, 'Blind|B', 'x', 'x', 'Rapid Fire'), 180);                                // nights saved before this
});

test('raid comp: melee and ranged are spread evenly, and a friendship group changes team as one block', () => {
  const row = (nick: string, role: string, cls: string) => ['New', '0', '0', '0', '', '', '', '60', nick, nick + ' Char', role, cls, '', '', '', '', '', 'Day1', 'IN', 'IN'].join('\t');
  const names: [string, string, string][] = [];
  for (let i = 0; i < 4; i++) names.push(['T' + i, 'Tank', 'Warrior']);
  for (let i = 0; i < 8; i++) names.push(['H' + i, 'Healer', 'Priest']);
  for (let i = 0; i < 14; i++) names.push(['M' + i, 'Melee', 'Rogue']);
  for (let i = 0; i < 14; i++) names.push(['R' + i, 'Ranged', 'Mage']);
  const text = [['', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '27-12', '30-12'].join('\t'), ['5', '', '', '', 'TANKS', '', '', 'LV', '', 'Main', 'Role', 'Class', 'Off_R', 'Offspec', 'Alt', 'Role', 'Class', 'Joined', '40', '40'].join('\t'), ...names.map(n => row(...n)), 'Roster (In)'].join('\n');
  // last night every melee raided in the first team and every ranged in the second
  const hint = (_c: string, n: string) => ({ team: n[0] === 'M' ? 0 : n[0] === 'R' ? 1 : null, perf: 1 });
  const c = buildComp(parseRota(text), { date: '30-12', healers: 4, pins: {}, groups: [['M0', 'M1', 'M2']], hint, teamNames: ['Blind', 'Behind'] });
  const n = (t: number, r: string) => c.teams[t].slots.filter(x => x.role === r).length;
  assert.ok(Math.abs(n(0, 'Melee') - n(1, 'Melee')) <= 1, `melee ${n(0, 'Melee')} v ${n(1, 'Melee')}`);
  assert.ok(Math.abs(n(0, 'Ranged') - n(1, 'Ranged')) <= 1, `ranged ${n(0, 'Ranged')} v ${n(1, 'Ranged')}`);
  const at = ['M0', 'M1', 'M2'].map(k => c.teams.findIndex(t => t.slots.some(x => x.nick === k)));
  assert.ok(at[0] === at[1] && at[1] === at[2]);
  assert.equal(c.teams[0].slots.length, 20); assert.equal(c.teams[1].slots.length, 20);
});

test('raid comp workbench: the bench, what a move changed, swap ideas and another line-up', () => {
  const row = (nick: string, role: string, cls: string) => ['New', '0', '0', '0', '', '', '', '60', nick, nick + ' Char', role, cls, '', '', '', '', '', 'Day1', 'IN', 'IN'].join('\t');
  const people: [string, string, string][] = [];
  for (let i = 0; i < 4; i++) people.push(['T' + i, 'Tank', 'Warrior']);
  for (let i = 0; i < 8; i++) people.push(['H' + i, 'Healer', 'Priest']);
  for (let i = 0; i < 14; i++) people.push(['M' + i, 'Melee', 'Rogue']);
  for (let i = 0; i < 14; i++) people.push(['R' + i, 'Ranged', 'Mage']);
  const text = [['', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '27-12', '30-12'].join('\t'), ['5', '', '', '', 'TANKS', '', '', 'LV', '', 'Main', 'Role', 'Class', 'Off_R', 'Offspec', 'Alt', 'Role', 'Class', 'Joined', '40', '40'].join('\t'), ...people.map(p => row(...p))].join('\n');
  const rota = parseRota(text);
  // one strong damage dealer, everyone else average
  const hint = (_c: string, n: string) => ({ team: null, perf: n === 'M0' ? 1.6 : 1 });
  const o = { date: '30-12', healers: 4, pins: { T0: 0 }, hint, teamNames: ['Blind', 'Behind'] };
  const base = buildComp(rota, o), lay = layoutOf(base);
  assert.equal(base.spare.length, 0);

  // benching a player by hand: they leave their team, nobody else moves, and the change is described
  const from = lay.M3, benched = buildComp(rota, { ...o, layout: { ...lay, M3: 2 } });
  assert.deepEqual(benched.spare.map(s => s.nick), ['M3']);
  assert.equal(benched.teams[from].slots.length, 19);
  assert.equal(Object.keys(lay).filter(n => n !== 'M3').every(n => layoutOf(benched)[n] === lay[n]), true);
  const said = diffLines(base, benched, o.teamNames).join(' | ');
  assert.match(said, /melee \d+ to \d+/); assert.match(said, /Bench: 0 to 1/);
  assert.deepEqual(diffLines(base, base, o.teamNames), []);

  // a benched player stays benched when the teams are rebuilt, and a fixed player can't be benched
  assert.deepEqual(buildComp(rota, { ...o, bench: ['M3'] }).spare.map(s => s.nick), ['M3']);
  assert.equal(buildComp(rota, { ...o, bench: ['T0'] }).teams[0].slots.some(s => s.nick === 'T0'), true);

  // a lopsided board by hand: the ideas are real improvements, never touch the fixed player, and each lowers the cost
  const bad = { ...lay }; let moved = 0;
  Object.keys(bad).forEach(n => { if (n[0] === 'M' && bad[n] === 1 && moved < 3) { const r = Object.keys(bad).find(k => k[0] === 'R' && bad[k] === 0)!; bad[n] = 0; bad[r] = 1; moved++; } });
  const lop = { ...o, layout: bad }, ideas = suggestSwaps(rota, lop);
  assert.ok(ideas.length >= 1 && ideas.length <= 3);
  ideas.forEach(i => {
    assert.ok(!i.a.pinned && !i.b.pinned);
    assert.ok(objective(buildComp(rota, { ...lop, layout: i.layout })) < objective(buildComp(rota, lop)));
  });
  assert.deepEqual(suggestSwaps(rota, o).filter(i => i.gain > 50), []);         // nothing big left to gain on the optimised board

  // another line-up: different people, same rules kept, fixed player where they were
  let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const other = tryAnother(rota, o, rnd), next = buildComp(rota, { ...o, layout: other });
  assert.ok(Object.keys(lay).some(n => other[n] !== lay[n]));
  assert.equal(other.T0, 0);
  assert.ok(objective(next) <= objective(base) + 20);
  assert.equal(next.teams[0].slots.length, 20); assert.equal(next.teams[1].slots.length, 20);
});

test('before your next raid: repeated suggestions, preparation gaps and repeated deaths, most important first', () => {
  const v = (sug: [string, 'major' | 'medium' | 'minor'][], idle = false) => ({ idle, dur: 120, suggestions: sug.map(([what, severity]) => ({ what, severity, why: 'why ' + what })) }) as any;
  const reviews = [v([['Use Recklessness', 'major'], ['Press Bloodthirst every time it is ready', 'minor']]), v([['Use Recklessness', 'major'], ['Trim something once', 'minor']]), v([['Use Recklessness', 'medium'], ['Top up consumables before the pull', 'medium']]), v([['Ignored on a false pull', 'major']], true)];
  const p = player({ player: 'A', consScore: 0.7, consMissing: 'flask on 3 pulls' });
  const death = (cause: string, saves: string[]) => ({ player: 'A', member: 'A', t: 50, cause, killingBlow: true, recap: { win: 6, total: 9000, took: [[cause, 9000]] as [string, number][], healed: 0, saves } });
  const pulls = [pull({ key: '0:1', deaths: [death('Fire', [])] }), pull({ key: '0:2', deaths: [death('Fire', ['Major Healthstone'])] })];
  const list = prepList(p, reviews, pulls, { missing: ['Cloak'] } as any);
  const whats = list.map(x => x.what);
  assert.equal(whats[0], 'Use Recklessness');                                  // three attempts, two of them major
  assert.match(list[0].why, /3 of 3 attempts/);                                // the false pull isn't counted
  assert.ok(whats.includes('Bring every consumable') && whats.includes('Enchant the last slot') && whats.includes('Stay alive for the whole fight'));
  assert.ok(!whats.includes('Trim something once') && !whats.includes('Top up consumables before the pull') && !whats.includes('Ignored on a false pull'));
  assert.match(list.find(x => x.kind === 'Survive')!.why, /Fire was behind 2 of them\. No healthstone or healing potion was used before 1 of 2/);
  assert.ok(list.length <= 5);
  // a clean night gives an empty list
  assert.deepEqual(prepList(player({ consScore: 1, consMissing: '' }), [v([])], [], { missing: [] } as any), []);
});

test('cancelled casts and attacks that did not land are counted per attempt', async () => {
  const { attachCasts } = await import('../src/analysis/casts');
  const mage = row({ player: 'M', cls: 'Mage', role: 'Ranged', report: 0, fightId: 1 }), hunter = row({ player: 'H', cls: 'Hunter', role: 'Ranged', report: 0, fightId: 1 }), war = row({ player: 'W', cls: 'Warrior', role: 'Melee', report: 0, fightId: 1 });
  const cast = (t: number, sourceID: number, name: string) => ({ timestamp: t, type: 'cast', sourceID, ability: { name } });
  const begin = (t: number, sourceID: number, name: string) => ({ timestamp: t, sourceID, ability: { name } });
  const miss = (sourceID: number, hitType: number, name: string) => ({ sourceID, hitType, ability: { name } });
  const fight: any = {
    id: 1, start_time: 0, end_time: 100000, kill: true,
    // the mage starts four Fireballs and finishes two; a wand shot and a cast started as the fight ends don't count
    casts: [cast(3000, 1, 'Fireball'), cast(13000, 1, 'Fireball'), cast(1000, 3, 'Mortal Strike')],
    begins: [begin(0, 1, 'Fireball'), begin(4000, 1, 'Fireball'), begin(6000, 1, 'Fireball'), begin(10000, 1, 'Fireball'), begin(20000, 1, 'Shoot'), begin(99000, 1, 'Fireball'), begin(0, 2, 'Aimed Shot'), begin(5000, 2, 'Aimed Shot')],
    missed: [miss(3, 8, 'Melee'), miss(3, 8, 'Melee'), miss(3, 7, 'Mortal Strike'), miss(3, 0, 'Melee'), miss(1, 14, 'Fireball'), miss(3, 10, 'Charge Stun'), miss(99, 0, 'Bite')],
  };
  const out = attachCasts([{ fights: [fight], index: 0, id2name: { 1: 'M', 2: 'H', 3: 'W' } }], [mage, hunter, war], () => {}, () => false);
  assert.equal(out.hasHits, true);
  assert.deepEqual(mage.cancel, { n: 2, of: 4, top: 'Fireball' });
  assert.equal(hunter.cancel, undefined);                                      // hunter shots can't be paired, so nothing is claimed
  assert.deepEqual(war.avoided, { Melee: [1, 0, 2, 0], 'Mortal Strike': [0, 1, 0, 0] });   // immune and a pet's miss are left out
  assert.deepEqual(mage.avoided, { Fireball: [0, 0, 0, 1] });
});

test('attacks that did not land: only white hits and pressed buttons are the player\'s own, item procs are grouped apart', () => {
  // index 0 is the first ability of the test night (pressed six times); "Shadow Bolt" is a weapon proc the player never pressed
  const r = row({ dur: 400, casts: casts([[3, 0], [8, 0], [12, 0], [16, 0], [20, 0], [24, 0]]), avoided: { Melee: [1, 0, 5, 0], 'Shadow Bolt': [3, 0, 0, 0] } });
  const a = night([r], [pull({ dur: 400 })], [player({})]);
  const pressed = a.abil![0];
  r.avoided![pressed] = [0, 1, 0, 0];
  const v = reviewKill(a, a.players[0], r, {});
  const rule = v.rules.find(x => x.id === 'landed')!;
  assert.equal(rule.info, true);
  const labels = rule.items.map(i => i.label);
  assert.ok(labels.includes('White hits') && labels.includes(pressed));
  assert.ok(!labels.includes('Shadow Bolt'));
  assert.match(rule.items.find(i => i.label.startsWith('Procs'))!.text, /^3 did not land/);
  assert.ok(v.suggestions.some(s => s.what === 'Attack from behind the boss' && /^5 attacks were parried/.test(s.why)));
});

test('changelog: lines raiders can read never mention officer-only screens, and days run newest first', async () => {
  const { CHANGELOG } = await import('../src/config/changelog');
  const officerOnly = /talking point|raid comp|usage page|discord|loot|roster|settings|watch|concern/i;
  CHANGELOG.forEach(d => d.changes.filter(c => !c.officer).forEach(c => assert.ok(!officerOnly.test(c.text), `raider line mentions an officer screen: ${c.text}`)));
  const dates = CHANGELOG.map(d => d.date);
  assert.deepEqual(dates, [...dates].sort().reverse());
  assert.ok(CHANGELOG.every(d => /^\d{4}-\d{2}-\d{2}$/.test(d.date) && d.changes.length > 0));
});

test('trials: indicators, trend and verdict come from the saved nights since the start date', async () => {
  const { trialReport } = await import('../src/analysis/trials');
  const hp = (o: any) => ({ member: 'Newbie', player: 'Newbie', cls: 'Mage', spec: 'Mage Fire', role: 'Ranged', pulls: 10, kills: 5, perf: 1, pct: 60, active: 0.95, deaths: 1, killDeaths: 0, consScore: 0.95, enchantPct: 1, ilvl: 60, overheal: null, hpm: null, oom20: null, avoidPerPull: 1000, flags: [], ...o });
  const other = (n: number) => Array.from({ length: n }, (_, i) => hp({ member: `M${i}`, player: `M${i}`, avoidPerPull: 1000 }));
  const night = (date: string, players: any[]) => ({ code: date, label: 'Blind', team: 'Blind', date, start: Date.parse(date), analysedAt: 0, pulls: 10, kills: 5, downtimePct: 0.4, deathsPerPull: 1, avgKillDps: 1, bossesKilled: [], players });
  const history: any[] = [
    night('2026-12-01', [...other(5), hp({ pct: 5, perf: 0.5 })]),                       // before the trial started: ignored
    night('2026-12-10', [...other(5), hp({ pct: 40, perf: 0.85, flags: ['Consumables'], consScore: 0.6 })]),
    night('2026-12-13', other(5)),                                                         // missed
    night('2026-12-16', [...other(5), hp({ pct: 70, perf: 1.05, flags: ['Consumables'], consScore: 0.6, avoidPerPull: 2500 })]),
  ];
  const r = trialReport('Newbie', { since: '2026-12-05' }, history);
  const of = (id: string) => r.indicators.find(i => i.id === id)!;
  assert.equal(r.nights.length, 2);
  assert.equal(of('attendance').text, '2 of 3');
  assert.equal(of('deaths').level, 'good');       // one death in ten pulls, the same as everyone else those nights
  assert.equal(of('attendance').level, 'ok');
  assert.equal(of('pct').value, 55);
  assert.equal(of('pct').level, 'good');
  assert.equal(of('pct').trend, 'better');
  assert.equal(of('cons').level, 'work');
  assert.equal(of('avoid').level, 'work');         // 1.0x then 2.5x of the raid's middle: 1.75x on average, and amber stops at 1.5x
  assert.equal(r.verdict.level, 'ok');
  assert.deepEqual(r.flags[0], ['Consumables', 2]);
  const none = trialReport('Nobody', {}, history);
  assert.equal(none.verdict.level, 'none');
  assert.ok(none.indicators.every(i => i.id === 'attendance' || i.level === 'none'));
});

test('roster paste: the whole rota tab, rows with leading columns and plain member rows all read the same', async () => {
  const { parsePastedRota } = await import('../src/analysis/roster');
  const member = 'Mae\tMae Ktx\tRanged\tWarlock\tRanged\tWarlock\tMae Alt\tHealer\tPriest';
  const plain = parsePastedRota(member);
  assert.deepEqual(plain['Mae Ktx'], { nick: 'Mae', role: 'Ranged', cls: 'Warlock', offRole: 'Ranged' });
  assert.equal(plain['Mae Alt'].alt, true);
  const lead = parsePastedRota(`New (3/8)\t0\t0\t0\t\t\t\t60\t${member}\t\t\tIN\tIN`);
  assert.deepEqual(lead, plain);
  const tab = parsePastedRota(`Raid Rota\n\t\t\t\t\t\t\t\t\t\t\t\t\t\t\t\t\t\t10-12\nStatus\tA\tB\tC\t\t\t\tLvl\tNick\tMain\tRole\tClass\tOff_R\tOff_C\tAlt\tAlt_R\tAlt_C\tNote\t10-12\n17\t\t\t\tRANGED\nNew (3/8)\t0\t0\t0\t\t\t\t60\t${member}\t\tIN\n\t0\t0\t0\t\t\t\t60\tVACANT`);
  assert.deepEqual(tab, plain);
});

test('class buffs are read from snapshots, losses and deaths, and an unproven pull is null, never 0', async () => {
  const { readClassBuffs } = await import('../src/analysis/classBuffs');
  const { TRACKED_BUFFS } = await import('../src/config/game');
  const buff = (l: string) => TRACKED_BUFFS.find(b => b.label === l)!;
  const MIN = 60e3, names = { 1: 'Ann', 2: 'Bob', 3: 'Shouter', 4: 'Other' };
  const ev = (type: string, name: string, targetID: number, t: number, sourceID = 9) => ({ type, ability: { name }, targetID, sourceID, timestamp: t });
  // three pulls: 0 to 100 s, 200 to 300 s, 400 to 500 s
  const night = (o: { events: any[]; deaths?: Record<number, any[]>; ci?: Record<number, any[]> }): any => ({
    auraNames: {}, trackedEvents: o.events,
    fights: [0, 1, 2].map(k => ({ id: k, start_time: k * 200e3, end_time: k * 200e3 + 100e3, deaths: { entries: o.deaths?.[k] || [] }, ci: o.ci?.[k] || [] })),
  });
  const read = (n: any, k: number, player: string, label: string, to?: number, died = false) => readClassBuffs(n, names).uptime(n.fights[k], player, buff(label), to ?? n.fights[k].end_time, died);

  // a loss with no gain logged proves it was up before, on the pulls leading to it, but not for longer than one cast lasts
  const lost = night({ events: [ev('removebuff', 'Prayer of Fortitude', 1, 450e3)], deaths: { 2: [{ name: 'Ann', timestamp: 450e3 }] } });
  assert.equal(read(lost, 0, 'Ann', 'Fortitude'), 1);
  assert.equal(read(lost, 2, 'Ann', 'Fortitude', 450e3, true), 1);
  const late = night({ events: [ev('removebuff', 'Prayer of Fortitude', 1, 70 * MIN)] });
  assert.equal(read(late, 0, 'Ann', 'Fortitude'), null);
  // dying with nothing lost means it wasn't up, on that pull and on the ones before it
  const none = night({ events: [ev('removebuff', 'Prayer of Fortitude', 2, 450e3)], deaths: { 1: [{ name: 'Ann', timestamp: 250e3 }] } });
  assert.equal(read(none, 1, 'Ann', 'Fortitude', 250e3, true), 0);
  assert.equal(read(none, 0, 'Ann', 'Fortitude'), 0);
  assert.equal(read(none, 2, 'Ann', 'Fortitude'), null);
  // the pull snapshot settles it when the log carries one
  const snap = (id: number, ...has: string[]) => ({ sourceID: id, auras: has.map(name => ({ name })) });
  const shot = night({ events: [], ci: { 0: [snap(1, 'Gift of the Wild'), snap(2)] } });
  assert.equal(read(shot, 0, 'Ann', 'Mark of the Wild'), 1);
  assert.equal(read(shot, 0, 'Bob', 'Mark of the Wild'), 0);
  // an aura lost mid-fight and not regained stays down for that fight, even though it is next seen being lost again
  const range = night({ events: [ev('applybuff', 'Leader of the Pack', 1, 1), ev('removebuff', 'Leader of the Pack', 1, 40e3), ev('removebuff', 'Leader of the Pack', 1, 290e3)] });
  assert.ok(Math.abs(read(range, 0, 'Ann', 'Leader of the Pack')! - 0.4) < 0.001);
  assert.ok(Math.abs(read(range, 1, 'Ann', 'Leader of the Pack')! - 0.9) < 0.001);
  // one warrior's shout replacing another's is not a gap
  const two = night({ events: [ev('applybuff', 'Battle Shout', 1, 0, 3), ev('applybuff', 'Battle Shout', 1, 50e3, 4), ev('removebuff', 'Battle Shout', 1, 50e3, 3), ev('removebuff', 'Battle Shout', 1, 100e3, 4)] });
  assert.equal(read(two, 0, 'Ann', 'Battle Shout'), 1);
  // a priest's Spirit of Redemption: buffs go 15 s before the logged death, which is not time spent without them
  const spirit = night({ events: ['Prayer of Fortitude', 'Greater Blessing of Kings'].map(n => ev('removebuff', n, 1, 60e3)), deaths: { 0: [{ name: 'Ann', timestamp: 75e3 }] } });
  assert.equal(read(spirit, 0, 'Ann', 'Fortitude', 75e3, true), 1);
});

test('buffs on one boss: weighted by time alive, unknown pulls left out, Windfury against the night\'s reference', async () => {
  const { bossBuffs, buffUptime, shownBuffs, windfuryWord } = await import('../src/analysis/bossBuffs');
  const row = (player: string, boss: string, dur: number, bs: number | null, wf: number, white: number, deathS?: number): any => ({ boss, team: 'Blind', player, dur, deathS, buffs: { 'Battle Shout': bs }, wfDmg: wf, whiteDmg: white });
  const who = (player: string, buffs: any): any => ({ key: `Blind|${player}`, team: 'Blind', player, cls: 'Rogue', role: 'Melee', buffs });
  const a: any = {
    buffEvidence: true, buffsSeen: ['Windfury', 'Battle Shout'],
    players: [who('A', { 'Battle Shout': 0.6, Windfury: 1 }), who('B', { 'Battle Shout': 0.5, Windfury: 1 }), who('C', {})],
    rows: [row('A', 'One', 100, 1, 5000, 30000), row('A', 'One', 400, 0.5, 5000, 30000, 300), row('A', 'One', 100, null, 0, 0), row('A', 'Two', 100, null, 0, 40000), row('B', 'One', 100, 0.5, 8000, 40000), row('B', 'Two', 100, 0, 100, 5000)],
  };
  const one = bossBuffs(a, 'One'), two = bossBuffs(a, 'Two');
  assert.equal(one['Blind|A']['Battle Shout'], (1 * 100 + 0.5 * 300) / 400); // 400 s pull counts for the 300 s alive
  assert.equal(two['Blind|A']['Battle Shout'], null);
  assert.equal(buffUptime([], 'Battle Shout'), null);
  assert.equal(windfuryWord(one['Blind|A'].Windfury!), 'Yes');
  assert.equal(two['Blind|A'].Windfury, 0); // plenty of swings, no procs
  assert.equal(two['Blind|B'].Windfury, null); // too few swings to say
  assert.equal(one['Blind|C'], undefined);
  assert.deepEqual(Object.keys(bossBuffs(a, 'One', a.players[1])), ['Blind|B']);
  // a night saved before class buffs were read properly only shows Windfury
  assert.deepEqual(shownBuffs({ ...a, buffEvidence: undefined }), ['Windfury']);
});
