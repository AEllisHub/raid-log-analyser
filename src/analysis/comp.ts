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
  /** Rota nickname: the key for fixed players, roles and groups. */ nick: string;
  /** What is shown: the first name of the character being played. */ name: string; char: string; cls: string; role: CompRole; mainRole: CompRole;
  how: 'main' | 'offspec' | 'alt' | 'suggested offspec' | 'set'; pinned: boolean; last: number | null; perf: number | null; moved: boolean;
  /** Healing against the median healer, and share of pulls survived, on the night that is open. */
  heal: number | null; survive: number | null; group?: number;
  /** The other role this player can cover, from the rota (their offspec, or their main spec when they are in on offspec). */ off: CompRole | null;
  /** Named as the team's stand-by 5th healer or 3rd tank. */ flex?: 'Healer' | 'Tank';
}
/** A team's predicted scores. 100 = a full team where everyone plays to the average of the open night. */
export interface TeamScore { damage: number | null; healing: number | null; survive: number | null; damageFrom: [number, number]; healingFrom: [number, number]; surviveFrom: [number, number] }
export interface CompTeam { /** Who steps in as the 5th healer or 3rd tank when a fight needs one (rota nickname), if anyone in the team can. */ flex: { Healer: string | null; Tank: string | null };
  /** Which of those an officer picked (the rest are the app's suggestion). */ flexSet: { Healer: boolean; Tank: boolean }; score: TeamScore; slots: Slot[]; buffs: { name: string; have: number; need: number }[]; perf: number | null; short: Partial<Record<'Tank' | 'Healer' | 'DPS', number>> }
export interface Comp { teams: CompTeam[]; healers: number; spare: Slot[]; out: { nick: string; status: string }[]; couldOffspec: Record<CompRole, string[]>; notes: string[]; available: number }
export interface Hint { team: number | null; perf: number | null; heal?: number | null; survive?: number | null }
export interface CompOptions { date: string; healers: number; pins: Record<string, number>; hint: (char: string, nick: string) => Hint | undefined; teamNames: string[];
  /** Roles an officer set by hand, by rota nickname. */ roles?: Record<string, CompRole>;
  /** Teams set by hand (rota nickname -> team). When given, those players stay exactly there and nothing is swapped. */ layout?: Record<string, number>;
  /** How many raids to build. Left out, it is two teams when more than 25 are in and one raid otherwise. */ teams?: 1 | 2;
  /** Stand-by 5th healer and 3rd tank picked by an officer, per team (rota nicknames). */ flex?: Record<number, { Healer?: string; Tank?: string }>;
  /** Friendship groups (rota nicknames): kept in the same team wherever the roles allow it. */ groups?: string[][] }

const OUT = /^(OUT|X|-|BENCH|NO|N)$/i;
/** "Zod Forever" -> "Zod". */
export const firstName = (char: string) => char.trim().split(/\s+/)[0] || '';
const group = (r: CompRole) => (r === 'Tank' || r === 'Healer' ? r : 'DPS');
const avg = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : null);

function buffsOf(slots: Slot[]) { return BUFF_RULES.map(b => ({ name: b.name, need: b.need, have: slots.filter(s => b.gives(s.cls, s.role)).length })); }
const gaps = (slots: Slot[]) => buffsOf(slots).reduce((t, b) => t + Math.max(0, b.need - b.have), 0);
const dpsPerf = (slots: Slot[]) => avg(slots.filter(s => group(s.role) === 'DPS' && s.perf !== null).map(s => s.perf!));

/**
 * Predicted scores for a team, from the night that is open. Damage and healing: each player's figure against the
 * average (1 = average) added up over the planned slots, so an empty slot counts as nothing and a player with no log
 * in that role counts as average. Survivability: the share of pulls the team's players lived through.
 */
/**
 * The stand-by 5th healer and 3rd tank: damage dealers in the team whose other role on the rota covers it.
 * Where there is a choice, the one whose damage the team would miss least. Two different people.
 */
export function flexOf(slots: Slot[]): { Healer: Slot | null; Tank: Slot | null } {
  const can = (r: 'Healer' | 'Tank') => slots.filter(s => group(s.role) === 'DPS' && s.off === r).sort((a, b) => (a.perf ?? 1) - (b.perf ?? 1) || a.nick.localeCompare(b.nick));
  const h = can('Healer'), t = can('Tank');
  // tanks first when the only healer candidate is also the only tank candidate: a third tank is the rarer cover
  const tank = t.find(s => h.length > 1 || s !== h[0]) || t[0] || null;
  return { Tank: tank, Healer: h.find(s => s !== tank) || null };
}
const flexGaps = (slots: Slot[]) => { const f = flexOf(slots); return +!f.Healer + +!f.Tank; };

export function scoreOf(slots: Slot[], healers: number): TeamScore {
  const part = (list: Slot[], f: (s: Slot) => number | null, planned: number): [number | null, [number, number]] => {
    const known = list.filter(s => f(s) !== null);
    if (!list.length || !known.length) return [null, [known.length, list.length]];
    const total = list.reduce((t, s) => t + (f(s) ?? 1), 0);
    return [Math.round(100 * total / Math.max(planned, list.length)), [known.length, list.length]];
  };
  const [damage, damageFrom] = part(slots.filter(s => group(s.role) === 'DPS'), s => s.perf, 18 - healers);
  const [healing, healingFrom] = part(slots.filter(s => s.role === 'Healer'), s => s.heal, healers);
  const lived = slots.filter(s => s.survive !== null);
  return { damage, healing, survive: lived.length ? Math.round(100 * lived.reduce((t, s) => t + s.survive!, 0) / lived.length) : null, damageFrom, healingFrom, surviveFrom: [lived.length, slots.length] };
}

export function buildComp(rota: Rota, o: CompOptions): Comp {
  const notes: string[] = [], out: Comp['out'] = [], pool: Slot[] = [];
  const groupOf: Record<string, number> = {};
  (o.groups || []).forEach((g, i) => g.forEach(n => { groupOf[n] ??= i; }));
  rota.players.forEach(p => {
    const raw = (p.status[o.date] || '').trim(), s = raw.toUpperCase();
    // a blank is no answer, not a yes: the rota's own "Roster (In)" count leaves blanks out
    if (OUT.test(s) || s === '') { if (!p.casual) out.push({ nick: firstName(p.main) || p.nick, status: raw || 'no answer' }); return; }
    let role = p.role, cls = p.cls, char = p.main, how: Slot['how'] = 'main';
    if (s === 'OFFSPEC') { if (p.offRole) { role = p.offRole; how = 'offspec'; } else notes.push(`${firstName(p.main) || p.nick} is marked OFFSPEC but has no offspec role on the rota, so they are placed on their main spec.`); }
    else if (s === 'ALT') { if (p.alt && p.altRole) { role = p.altRole; cls = p.altCls || p.cls; char = p.alt; how = 'alt'; } else notes.push(`${firstName(p.main) || p.nick} is marked ALT but has no alt with a role on the rota, so they are placed on their main.`); }
    else if (s !== '' && s !== 'IN' && s !== 'YES' && s !== 'Y') { notes.push(`${firstName(p.main) || p.nick} has "${raw}" for this date, which isn't a status this reads, so they are left out.`); out.push({ nick: firstName(p.main) || p.nick, status: raw }); return; }
    const set = o.roles?.[p.nick];
    if (set && set !== role) { role = set; how = 'set'; }
    const h = o.hint(char, p.nick), dps = role === 'Melee' || role === 'Ranged';
    // a figure only counts in the role it was logged in: a healer set to melee has no damage log to go on
    pool.push({ nick: p.nick, name: firstName(char) || p.nick, char, cls, role, mainRole: p.role, how, pinned: o.pins[p.nick] !== undefined, last: h?.team ?? null, perf: dps ? h?.perf ?? null : null, heal: role === 'Healer' ? h?.heal ?? null : null, survive: h?.survive ?? null, group: groupOf[p.nick], off: role === p.role ? (p.offRole && p.offRole !== role ? p.offRole : null) : p.role, moved: false });
  });
  // 25 or fewer in is one raid, not two half-empty ones
  const nTeams = o.teams ?? (pool.length > 25 ? 2 : 1), size = 20 * nTeams;
  const need = { Tank: 2 * nTeams, Healer: o.healers * nTeams, DPS: size - (2 + o.healers) * nTeams };
  const count = (g: string) => pool.filter(s => group(s.role) === g).length;
  const rp = (nick: string) => rota.players.find(p => p.nick === nick)!;
  const tn = (i: number) => (nTeams === 1 ? 'The raid' : o.teamNames[i] || `Team ${i + 1}`);
  if (nTeams === 1) notes.push(`Only ${pool.length} are in for this date, so this is one raid, not two teams.`);
  // who could cover a role from their offspec
  const couldOffspec = { Tank: [], Healer: [], Melee: [], Ranged: [] } as Record<CompRole, string[]>;
  pool.forEach(s => { const off = rp(s.nick).offRole; if (s.how === 'main' && off && off !== s.role) couldOffspec[off].push(s.name); });
  // nobody is switched to an offspec by the app: a short role stays open, with who could cover it, for an officer to decide
  (['Tank', 'Healer'] as const).forEach(g => {
    if (count(g) >= need[g]) return;
    const c = couldOffspec[g];
    notes.push(`Only ${count(g)} of ${need[g]} ${g.toLowerCase()}s are in.${c.length ? ` On their rota offspec, ${c.join(', ')} could cover: change the role beside their name.` : ` Nobody who is in has a ${g.toLowerCase()} offspec on the rota.`}`);
  });
  // more in than there are slots: the people benched least so far sit out first
  const spare: Slot[] = [];
  (['DPS', 'Healer', 'Tank'] as const).forEach(g => {
    const over = Math.min(count(g) - need[g], pool.length - size);   // nobody sits out while there are empty slots
    if (over <= 0) return;
    const c = pool.filter(s => group(s.role) === g && !s.pinned).sort((a, b) => rp(a.nick).benched - rp(b.nick).benched || (a.perf ?? 1) - (b.perf ?? 1) || a.nick.localeCompare(b.nick)).slice(0, over);
    c.forEach(s => { spare.push(s); pool.splice(pool.indexOf(s), 1); });
  });
  // deal out: fixed players, then people staying with their last team, then whoever spreads the classes best
  const teams: Slot[][] = [[], []], cap = { Tank: 2, Healer: o.healers, DPS: 18 - o.healers };
  const room = (t: number, g: string) => teams[t].filter(s => group(s.role) === g).length < cap[g as 'Tank' | 'Healer' | 'DPS'];
  const put = (s: Slot, t: number) => { teams[t].push(s); };
  // a friendship group goes where its fixed member is, else where most of it raided last, else wherever its first member lands
  const gTeam: Record<number, number> = {};
  (o.groups || []).forEach((_g, i) => {
    const mem = pool.filter(s => s.group === i), fixed = [...new Set(mem.filter(s => s.pinned).map(s => o.pins[s.nick]))];
    if (fixed.length > 1) notes.push(`${mem.map(s => s.name).join(', ')} are a friendship group, but its fixed players are in different teams, so it can't all stay together.`);
    if (fixed.length) { gTeam[i] = fixed[0]; return; }
    const n = [0, 1].map(t => mem.filter(s => s.last === t).length);
    if (n[0] !== n[1]) gTeam[i] = n[0] > n[1] ? 0 : 1;
  });
  const order = [...pool].sort((a, b) => +b.pinned - +a.pinned || +(b.group !== undefined) - +(a.group !== undefined) || +(b.last !== null) - +(a.last !== null) || a.cls.localeCompare(b.cls) || (b.perf ?? 1) - (a.perf ?? 1) || a.nick.localeCompare(b.nick));
  order.forEach(s => {
    const g = group(s.role), want = s.pinned ? o.pins[s.nick] : s.group !== undefined && gTeam[s.group] !== undefined ? gTeam[s.group] : s.last;
    const placed = (t: number) => { put(s, t); if (s.group !== undefined) gTeam[s.group] ??= t; };
    if (nTeams === 1) { if (teams[0].length < 20 || s.pinned) placed(0); else spare.push(s); return; }
    if (s.pinned && (want === 0 || want === 1)) { placed(want); return; }   // a fixed player goes in even if it overfills the role
    const hand = o.layout?.[s.nick];
    if (hand === 0 || hand === 1) { placed(hand); return; }                 // put there by an officer
    if ((want === 0 || want === 1) && room(want, g)) { placed(want); return; }
    let open = [0, 1].filter(t => room(t, g));
    if (!open.length) open = [0, 1].filter(t => teams[t].length < 20);   // the role is full but the raid isn't: an extra healer beats an empty slot
    if (!open.length) { spare.push(s); return; }
    const sc = (t: number) => teams[t].filter(x => x.cls === s.cls).length * 10 + teams[t].filter(x => group(x.role) === g).length;
    placed(open.sort((a, b) => sc(a) - sc(b) || a - b)[0]);
  });
  // even out the head count when the raid is short: move a damage dealer who isn't fixed from the bigger team
  for (let n = 0; n < 6 && !o.layout && nTeams === 2 && Math.abs(teams[0].length - teams[1].length) >= 2; n++) {
    const big = teams[0].length > teams[1].length ? 0 : 1, free = teams[big].filter(s => !s.pinned && s.group === undefined && group(s.role) === 'DPS'), c = free.filter(s => s.last !== big)[0] || free.pop();
    if (!c) break;
    teams[big].splice(teams[big].indexOf(c), 1); teams[1 - big].push(c);
  }
  // then swap like-for-like between the teams while it closes a buff gap or evens out the damage
  const split = () => (o.groups || []).reduce((t, _g, i) => { const n = [0, 1].map(k => teams[k].filter(s => s.group === i).length); return t + Math.min(n[0], n[1]); }, 0);
  const cost = () => {
    const p0 = dpsPerf(teams[0]), p1 = dpsPerf(teams[1]);
    // melee and ranged are spread evenly: one apart is fine (odd numbers), more than that costs more than any damage difference
    const apart = (r: CompRole) => Math.max(0, Math.abs(teams[0].filter(s => s.role === r).length - teams[1].filter(s => s.role === r).length) - 1);
    return 5000 * split() + 1000 * (gaps(teams[0]) + gaps(teams[1])) + 800 * (flexGaps(teams[0]) + flexGaps(teams[1])) + (p0 !== null && p1 !== null ? 400 * Math.abs(p0 - p1) : 0) + 250 * (apart('Melee') + apart('Ranged'))
      + 3 * [0, 1].reduce((t, i) => t + teams[i].filter(s => s.last !== null && s.last !== i).length, 0);
  };
  for (let pass = 0; pass < 6 && !o.layout && nTeams === 2; pass++) {
    let better = false;
    for (let i = 0; i < teams[0].length; i++) for (let j = 0; j < teams[1].length; j++) {
      const a = teams[0][i], b = teams[1][j];
      if (a.pinned || b.pinned || group(a.role) !== group(b.role)) continue;
      const before = cost();
      teams[0][i] = b; teams[1][j] = a;
      if (cost() < before - 1e-9) better = true; else { teams[0][i] = a; teams[1][j] = b; }
    }
    // a friendship group can change teams as one block, trading places with players in the same roles (or with another whole group)
    const where = (x: Slot) => (teams[0].includes(x) ? 0 : 1);
    const swap = (a: Slot, b: Slot) => { const ta = where(a), tb = where(b); teams[ta][teams[ta].indexOf(a)] = b; teams[tb][teams[tb].indexOf(b)] = a; };
    (o.groups || []).forEach((_g, gi) => {
      const loc = [0, 1].map(k => teams[k].filter(x => x.group === gi));
      if (!!loc[0].length === !!loc[1].length) return;                       // split already, or nobody in
      const from = loc[0].length ? 0 : 1, to = 1 - from, mem = loc[from];
      if (mem.some(x => x.pinned)) return;
      const before = cost(), keep = [teams[0].slice(), teams[1].slice()];
      const undo = () => { teams[0] = keep[0]; teams[1] = keep[1]; };
      for (const m of mem) {
        const cands = teams[to].filter(x => !x.pinned && x.group !== gi && group(x.role) === group(m.role));
        if (!cands.length) { undo(); return; }
        let best = cands[0], low = Infinity;
        cands.forEach(c => { swap(m, c); const v = cost(); if (v < low) { low = v; best = c; } swap(m, c); });
        swap(m, best);
      }
      if (cost() < before - 1e-9) better = true; else undo();
    });
    // two whole groups can also trade teams with each other when their roles match up
    const gs = o.groups || [];
    for (let ga = 0; ga < gs.length; ga++) for (let gb = ga + 1; gb < gs.length; gb++) {
      const A = [...teams[0], ...teams[1]].filter(x => x.group === ga), B = [...teams[0], ...teams[1]].filter(x => x.group === gb);
      if (!A.length || A.length !== B.length || [...A, ...B].some(x => x.pinned)) continue;
      const ta = new Set(A.map(where)), tb = new Set(B.map(where));
      if (ta.size !== 1 || tb.size !== 1 || [...ta][0] === [...tb][0]) continue;
      const left = [...B], pairs: [Slot, Slot][] = [];
      for (const m of A) { const k = left.findIndex(x => group(x.role) === group(m.role)); if (k < 0) break; pairs.push([m, left.splice(k, 1)[0]]); }
      if (pairs.length !== A.length) continue;
      const before = cost();
      pairs.forEach(([x, y]) => swap(x, y));
      if (cost() < before - 1e-9) better = true; else pairs.forEach(([x, y]) => swap(x, y));
    }
    if (!better) break;
  }
  const sortTeam = (v: Slot[]) => v.sort((a, b) => ROLES.indexOf(a.role) - ROLES.indexOf(b.role) || a.cls.localeCompare(b.cls) || a.nick.localeCompare(b.nick));
  const built: CompTeam[] = teams.slice(0, nTeams).map((v, i) => {
    v.forEach(s => { s.moved = s.last !== null && s.last !== i; });
    const short: CompTeam['short'] = {};
    (['Tank', 'Healer'] as const).forEach(g => { const n = cap[g] - v.filter(s => group(s.role) === g).length; if (n > 0) short[g] = n; });
    const open = 20 - v.length - (short.Tank || 0) - (short.Healer || 0);
    if (open > 0) short.DPS = open;
    const fx = flexOf(v), flexSet = { Healer: false, Tank: false };
    // an officer's pick wins while that player is still in this team and not already in that role
    (['Tank', 'Healer'] as const).forEach(r => {
      const pick = v.find(x => x.nick === o.flex?.[i]?.[r] && x.role !== r);
      if (!pick) return;
      fx[r] = pick; flexSet[r] = true;
      const other = r === 'Tank' ? 'Healer' : 'Tank';
      if (fx[other] === pick && !flexSet[other]) fx[other] = v.filter(x => group(x.role) === 'DPS' && x.off === other && x !== pick).sort((a, b) => (a.perf ?? 1) - (b.perf ?? 1) || a.nick.localeCompare(b.nick))[0] || null;
    });
    if (fx.Healer) fx.Healer.flex = 'Healer';
    if (fx.Tank && fx.Tank !== fx.Healer) fx.Tank.flex = 'Tank';
    return { flexSet, flex: { Healer: fx.Healer?.nick ?? null, Tank: fx.Tank?.nick ?? null }, score: scoreOf(v, o.healers), slots: sortTeam(v), buffs: buffsOf(v), perf: dpsPerf(v), short };
  });
  built.forEach((t, i) => (['Tank', 'Healer'] as const).forEach(g => {
    const n = t.slots.filter(s => group(s.role) === g).length;
    if (n > cap[g]) notes.push(`${tn(i)} has ${n} ${g.toLowerCase()}s, not ${cap[g]}: there are open slots, so the extra one plays instead of sitting out.`);
  }));
  built.forEach((t, i) => { if (t.slots.length > 20) notes.push(`${tn(i)} has ${t.slots.length} players, which is ${t.slots.length - 20} over a 20-man raid.`); });
  built.forEach((t, i) => (['Healer', 'Tank'] as const).forEach(r => {
    if (!t.flex[r]) notes.push(`${tn(i)} has nobody to step in as ${r === 'Healer' ? 'a 5th healer' : 'a 3rd tank'}: no damage dealer in the team has ${r === 'Healer' ? 'a healer' : 'a tank'} offspec on the rota.`);
  }));
  (o.groups || []).forEach((_g, i) => {
    if (nTeams === 1) return;
    const n = [0, 1].map(k => built[k].slots.filter(s => s.group === i).map(s => s.name));
    if (n[0].length && n[1].length) notes.push(`Friendship group split: ${n[0].join(', ')} in ${o.teamNames[0] || 'Team 1'} and ${n[1].join(', ')} in ${o.teamNames[1] || 'Team 2'}. Their roles or fixed players left no room to keep them together.`);
  });
  built.forEach((t, i) => t.buffs.filter(b => b.have < b.need).forEach(b => {
    const all = built.reduce((n, x) => n + x.buffs.find(y => y.name === b.name)!.have, 0);
    notes.push(`${tn(i)} is short on ${b.name} (${b.have} of ${b.need}).${nTeams === 2 && all < b.need * 2 ? ` Only ${all} who can give it ${all === 1 ? 'is' : 'are'} in for this date, so both teams can't be covered.` : ''}`);
  }));
  return { teams: built, healers: o.healers, spare: sortTeam(spare), out, couldOffspec, notes, available: pool.length + spare.length };
}
