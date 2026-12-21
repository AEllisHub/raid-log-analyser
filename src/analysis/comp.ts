/**
 * Raid comp suggestion for officers, from the guild's raid rota sheet (pasted in, or read from its link).
 * Nothing here comes from the logs except two optional hints taken from the night that is open: which team each
 * character last raided with (so people stay put where they can) and their "vs class average" (to balance the teams).
 *
 * The rota layout it reads: a header row with Main / Role / Class / Off_R / Alt / Role / Class, the nickname in the
 * column before Main, a row of dates (dd-mm) above the header, and one status per player per date:
 * IN or blank = in on main spec, OFFSPEC = in on the Off_R role, ALT = in on the alt, anything else = not available.
 */
export type CompRole = 'Tank' | 'Healer' | 'Melee' | 'Ranged';
const ROLES: CompRole[] = ['Tank', 'Healer', 'Melee', 'Ranged'];
const asRole = (s: string): CompRole | null => ROLES.find(r => r.toLowerCase() === (s || '').trim().toLowerCase()) || null;

export interface RotaPlayer {
  nick: string; main: string; role: CompRole; cls: string; offRole: CompRole | null;
  alt: string; altRole: CompRole | null; altCls: string; benched: number; casual: boolean; status: Record<string, string>;
}
export interface Rota { dates: { key: string; confirmed: boolean | null }[]; players: RotaPlayer[] }

/** Tab- or comma-separated text with quoted cells (what a copy from Google Sheets or a CSV export gives). */
export function cells(text: string): string[][] {
  const sep = text.includes('\t') ? '\t' : ',';
  const rows: string[][] = []; let row: string[] = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"' && cur === '') q = true;
    else if (c === sep) { row.push(cur); cur = ''; }
    else if (c === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; }
    else if (c !== '\r') cur += c;
  }
  if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
  return rows;
}

export function parseRota(text: string): Rota {
  const g = cells(text), t = (r: number, c: number) => (g[r]?.[c] ?? '').trim();
  const h = g.findIndex(r => { const x = r.map(v => v.trim()); return x.includes('Main') && x.includes('Role') && x.includes('Class'); });
  if (h < 0) throw new Error("Couldn't find the header row. Copy the Raid Rota tab from its top-left cell, including the row with Main, Role, Class and Off_R.");
  const head = g[h].map(v => v.trim());
  const cMain = head.indexOf('Main'), cRole = head.indexOf('Role', cMain), cCls = head.indexOf('Class', cMain), cOff = head.indexOf('Off_R');
  const cAlt = head.indexOf('Alt'), cAltRole = cAlt >= 0 ? head.indexOf('Role', cAlt) : -1, cAltCls = cAlt >= 0 ? head.indexOf('Class', cAlt) : -1;
  const cBench = (() => { for (let r = h - 1; r >= 0; r--) { const i = g[r].findIndex(v => v.trim() === 'Bench'); if (i >= 0) return i; } return -1; })();
  // the row of dates sits above the header
  let dr = -1;
  for (let r = h - 1; r >= 0 && dr < 0; r--) if (g[r].filter(v => /^\d{1,2}[-/.]\d{1,2}$/.test(v.trim())).length >= 2) dr = r;
  if (dr < 0) throw new Error("Couldn't find the row of raid dates (like 23-12) above the header.");
  const dateCols = g[dr].map((v, i) => ({ key: v.trim(), i })).filter(x => /^\d{1,2}[-/.]\d{1,2}$/.test(x.key));
  const conf = g.slice(dr + 1, h + 1).find(r => dateCols.some(d => /^(TRUE|FALSE)$/i.test((r[d.i] || '').trim())));
  const dates = dateCols.map(d => ({ key: d.key, confirmed: conf ? /^TRUE$/i.test((conf[d.i] || '').trim()) : null }));
  const players: RotaPlayer[] = []; let casual = false;
  for (let r = h + 1; r < g.length; r++) {
    const line = g[r].map(v => v.trim());
    if (line.some(v => /^Roster \(In\)$/i.test(v) || /^Raid Buffs/i.test(v))) break;
    if (line.includes('CASUALS')) { casual = true; continue; }
    const main = t(r, cMain), nick = t(r, cMain - 1) || main, role = asRole(t(r, cRole));
    if (!main || !role || /^VACANT$/i.test(nick)) continue;
    const status: Record<string, string> = {};
    dateCols.forEach(d => { status[d.key] = t(r, d.i); });
    players.push({ nick, main, role, cls: t(r, cCls), offRole: cOff >= 0 ? asRole(t(r, cOff)) : null, alt: cAlt >= 0 ? t(r, cAlt) : '', altRole: cAltRole >= 0 ? asRole(t(r, cAltRole)) : null, altCls: cAltCls >= 0 ? t(r, cAltCls) : '', benched: cBench >= 0 ? +t(r, cBench) || 0 : 0, casual, status });
  }
  if (!players.length) throw new Error('The header row was found but no players under it.');
  return { dates, players };
}

/** The buff and debuff rules from the rota's Buff Setup tab, and how many each 20-man team needs. */
export const BUFF_RULES: { name: string; need: number; gives: (cls: string, role: CompRole) => boolean }[] = [
  { name: 'Mark of the Wild', need: 1, gives: c => c === 'Druid' },
  { name: 'Fortitude / Shadow Protection / Spirit', need: 1, gives: c => c === 'Priest' },
  { name: 'Arcane Intellect', need: 1, gives: c => c === 'Mage' },
  { name: 'Battle Shout', need: 1, gives: c => c === 'Warrior' },
  { name: 'Blessings', need: 2, gives: c => c === 'Paladin' },
  { name: 'Leader of the Pack / Moonkin Aura', need: 1, gives: (c, r) => c === 'Druid' && r !== 'Healer' },
  { name: 'Totems', need: 1, gives: c => c === 'Shaman' },
  { name: 'Curses', need: 2, gives: c => c === 'Warlock' },
  { name: 'Expose Armor / Sunder', need: 1, gives: c => c === 'Warrior' || c === 'Rogue' },
  { name: 'Demo Shout / Vindication', need: 1, gives: (c, r) => c === 'Warrior' || (c === 'Paladin' && r === 'Melee') || (c === 'Druid' && r === 'Tank') },
  { name: 'Target hit reduction 2%', need: 1, gives: (c, r) => c === 'Hunter' || (c === 'Druid' && r === 'Ranged') },
];

export interface Slot {
  nick: string; char: string; cls: string; role: CompRole; mainRole: CompRole;
  how: 'main' | 'offspec' | 'alt' | 'suggested offspec'; pinned: boolean; last: number | null; perf: number | null; moved: boolean;
}
export interface CompTeam { slots: Slot[]; buffs: { name: string; have: number; need: number }[]; perf: number | null; short: Partial<Record<'Tank' | 'Healer' | 'DPS', number>> }
export interface Comp { teams: CompTeam[]; healers: number; spare: Slot[]; out: { nick: string; status: string }[]; couldOffspec: Record<CompRole, string[]>; notes: string[]; available: number }
export interface Hint { team: number | null; perf: number | null }
export interface CompOptions { date: string; healers: number; pins: Record<string, number>; hint: (char: string, nick: string) => Hint | undefined; teamNames: string[] }

const OUT = /^(OUT|X|-|BENCH|NO|N)$/i;
const group = (r: CompRole) => (r === 'Tank' || r === 'Healer' ? r : 'DPS');
const avg = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : null);

function buffsOf(slots: Slot[]) { return BUFF_RULES.map(b => ({ name: b.name, need: b.need, have: slots.filter(s => b.gives(s.cls, s.role)).length })); }
const gaps = (slots: Slot[]) => buffsOf(slots).reduce((t, b) => t + Math.max(0, b.need - b.have), 0);
const dpsPerf = (slots: Slot[]) => avg(slots.filter(s => group(s.role) === 'DPS' && s.perf !== null).map(s => s.perf!));

export function buildComp(rota: Rota, o: CompOptions): Comp {
  const notes: string[] = [], out: Comp['out'] = [], pool: Slot[] = [];
  rota.players.forEach(p => {
    const raw = (p.status[o.date] || '').trim(), s = raw.toUpperCase();
    if (OUT.test(s) || (p.casual && s === '')) { if (!p.casual) out.push({ nick: p.nick, status: raw || 'not in' }); return; }
    let role = p.role, cls = p.cls, char = p.main, how: Slot['how'] = 'main';
    if (s === 'OFFSPEC') { if (p.offRole) { role = p.offRole; how = 'offspec'; } else notes.push(`${p.nick} is marked OFFSPEC but has no offspec role on the rota, so they are placed on their main spec.`); }
    else if (s === 'ALT') { if (p.alt && p.altRole) { role = p.altRole; cls = p.altCls || p.cls; char = p.alt; how = 'alt'; } else notes.push(`${p.nick} is marked ALT but has no alt with a role on the rota, so they are placed on their main.`); }
    else if (s !== '' && s !== 'IN' && s !== 'YES' && s !== 'Y') { notes.push(`${p.nick} has "${raw}" for this date, which isn't a status this reads, so they are left out.`); out.push({ nick: p.nick, status: raw }); return; }
    const h = o.hint(char, p.nick);
    pool.push({ nick: p.nick, char, cls, role, mainRole: p.role, how, pinned: o.pins[p.nick] !== undefined, last: h?.team ?? null, perf: h?.perf ?? null, moved: false });
  });
  const need = { Tank: 4, Healer: o.healers * 2, DPS: 40 - 4 - o.healers * 2 };
  const count = (g: string) => pool.filter(s => group(s.role) === g).length;
  const rp = (nick: string) => rota.players.find(p => p.nick === nick)!;
  // who could cover a role from their offspec (shown whether or not they are needed)
  const couldOffspec = { Tank: [], Healer: [], Melee: [], Ranged: [] } as Record<CompRole, string[]>;
  pool.forEach(s => { const off = rp(s.nick).offRole; if (s.how === 'main' && off && off !== s.role) couldOffspec[off].push(s.nick); });
  // fill short tanks and healers from offspecs, taking from whichever group has the most to spare
  (['Tank', 'Healer'] as const).forEach(g => {
    while (count(g) < need[g]) {
      const cands = pool.filter(s => s.how === 'main' && !s.pinned && rp(s.nick).offRole === g && group(s.role) === 'DPS');
      if (!cands.length) break;
      cands.sort((a, b) => (a.perf ?? 1) - (b.perf ?? 1) || a.nick.localeCompare(b.nick));
      const pick = cands[0];
      notes.push(`${pick.nick} is suggested on their ${g.toLowerCase()} offspec: only ${count(g)} of ${need[g]} ${g.toLowerCase()}s are in.`);
      pick.role = g; pick.how = 'suggested offspec';
    }
  });
  // more than 40: the people benched least so far sit out first
  const spare: Slot[] = [];
  (['DPS', 'Healer', 'Tank'] as const).forEach(g => {
    const over = Math.min(count(g) - need[g], pool.length - 40);   // nobody sits out while there are empty slots
    if (over <= 0) return;
    const c = pool.filter(s => group(s.role) === g && !s.pinned).sort((a, b) => rp(a.nick).benched - rp(b.nick).benched || (a.perf ?? 1) - (b.perf ?? 1) || a.nick.localeCompare(b.nick)).slice(0, over);
    c.forEach(s => { spare.push(s); pool.splice(pool.indexOf(s), 1); });
  });
  // deal out: fixed players, then people staying with their last team, then whoever spreads the classes best
  const teams: Slot[][] = [[], []], cap = { Tank: 2, Healer: o.healers, DPS: 18 - o.healers };
  const room = (t: number, g: string) => teams[t].filter(s => group(s.role) === g).length < cap[g as 'Tank' | 'Healer' | 'DPS'];
  const put = (s: Slot, t: number) => { teams[t].push(s); };
  const order = [...pool].sort((a, b) => +b.pinned - +a.pinned || +(b.last !== null) - +(a.last !== null) || a.cls.localeCompare(b.cls) || (b.perf ?? 1) - (a.perf ?? 1) || a.nick.localeCompare(b.nick));
  order.forEach(s => {
    const g = group(s.role), want = s.pinned ? o.pins[s.nick] : s.last;
    if (s.pinned && (want === 0 || want === 1)) { put(s, want); return; }   // a fixed player goes in even if it overfills the role
    if ((want === 0 || want === 1) && room(want, g)) { put(s, want); return; }
    let open = [0, 1].filter(t => room(t, g));
    if (!open.length) open = [0, 1].filter(t => teams[t].length < 20);   // the role is full but the raid isn't: an extra healer beats an empty slot
    if (!open.length) { spare.push(s); return; }
    const sc = (t: number) => teams[t].filter(x => x.cls === s.cls).length * 10 + teams[t].filter(x => group(x.role) === g).length;
    put(s, open.sort((a, b) => sc(a) - sc(b) || a - b)[0]);
  });
  // even out the head count when the raid is short: move a damage dealer who isn't fixed from the bigger team
  for (let n = 0; n < 6 && Math.abs(teams[0].length - teams[1].length) >= 2; n++) {
    const big = teams[0].length > teams[1].length ? 0 : 1, c = teams[big].filter(s => !s.pinned && group(s.role) === 'DPS' && s.last !== big)[0] || teams[big].filter(s => !s.pinned && group(s.role) === 'DPS').pop();
    if (!c) break;
    teams[big].splice(teams[big].indexOf(c), 1); teams[1 - big].push(c);
  }
  // then swap like-for-like between the teams while it closes a buff gap or evens out the damage
  const cost = () => {
    const p0 = dpsPerf(teams[0]), p1 = dpsPerf(teams[1]);
    const mel = Math.abs(teams[0].filter(s => s.role === 'Melee').length - teams[1].filter(s => s.role === 'Melee').length);
    return 1000 * (gaps(teams[0]) + gaps(teams[1])) + (p0 !== null && p1 !== null ? 400 * Math.abs(p0 - p1) : 0) + 4 * Math.max(0, mel - 2)
      + 3 * [0, 1].reduce((t, i) => t + teams[i].filter(s => s.last !== null && s.last !== i).length, 0);
  };
  for (let pass = 0; pass < 6; pass++) {
    let better = false;
    for (let i = 0; i < teams[0].length; i++) for (let j = 0; j < teams[1].length; j++) {
      const a = teams[0][i], b = teams[1][j];
      if (a.pinned || b.pinned || group(a.role) !== group(b.role)) continue;
      const before = cost();
      teams[0][i] = b; teams[1][j] = a;
      if (cost() < before - 1e-9) better = true; else { teams[0][i] = a; teams[1][j] = b; }
    }
    if (!better) break;
  }
  const sortTeam = (v: Slot[]) => v.sort((a, b) => ROLES.indexOf(a.role) - ROLES.indexOf(b.role) || a.cls.localeCompare(b.cls) || a.nick.localeCompare(b.nick));
  const built: CompTeam[] = teams.map((v, i) => {
    v.forEach(s => { s.moved = s.last !== null && s.last !== i; });
    const short: CompTeam['short'] = {};
    (['Tank', 'Healer'] as const).forEach(g => { const n = cap[g] - v.filter(s => group(s.role) === g).length; if (n > 0) short[g] = n; });
    const open = 20 - v.length - (short.Tank || 0) - (short.Healer || 0);
    if (open > 0) short.DPS = open;
    return { slots: sortTeam(v), buffs: buffsOf(v), perf: dpsPerf(v), short };
  });
  built.forEach((t, i) => (['Tank', 'Healer'] as const).forEach(g => {
    const n = t.slots.filter(s => group(s.role) === g).length;
    if (n > cap[g]) notes.push(`${o.teamNames[i] || `Team ${i + 1}`} has ${n} ${g.toLowerCase()}s, not ${cap[g]}: there are open slots, so the extra one plays instead of sitting out.`);
  }));
  built.forEach((t, i) => t.buffs.filter(b => b.have < b.need).forEach(b => {
    const all = built[0].buffs.find(x => x.name === b.name)!.have + built[1].buffs.find(x => x.name === b.name)!.have;
    notes.push(`${o.teamNames[i] || `Team ${i + 1}`} is short on ${b.name} (${b.have} of ${b.need}).${all < b.need * 2 ? ` Only ${all} who can give it ${all === 1 ? 'is' : 'are'} in for this date, so both teams can't be covered.` : ''}`);
  }));
  return { teams: built, healers: o.healers, spare: sortTeam(spare), out, couldOffspec, notes, available: pool.length + spare.length };
}
