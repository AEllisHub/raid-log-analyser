/**
 * Officer page: the raid comp board. Two teams and a bench built from the raid rota, with the facts a comp lead
 * needs on every player, what each move changes, saved plans, and suggestions that leave the officer in charge.
 * The rota is pasted in (or read from its link) and kept in this browser only; it is never part of the app's code.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { buildComp, diffLines, firstName, layoutOf, parseRota, suggestSwaps, teamFacts, tryAnother, type Comp, type CompOptions, type CompRole, type CompTeam, type Facts, type Rota, type Slot, type SwapIdea, type TeamScore } from '../../analysis/comp';
import { CLASS_COLOUR } from '../../config/game';
import { GUILD } from '../../config/guild';
import { load, save } from '../../store/db';
import { Card, SpecIcon, TeamTag, fmtPct, teamColourOf } from '../components/ui';
import { useApp } from '../state';

interface Plan { name: string; layout: Record<string, number>; roles: Record<string, CompRole>; flex: Record<number, { Healer?: string; Tank?: string }> }
interface Saved {
  text: string; link: string; date: string; pins: Record<string, number>; pinsSet?: boolean; roles?: Record<string, CompRole>; groups?: string[][];
  /** Teams arranged by hand, for one raid date. */ layout?: Record<string, number>; layoutDate?: string;
  flex?: Record<number, { Healer?: string; Tank?: string }>;
  /** Players sat on the bench by an officer, by raid date. They stay benched when the teams are rebuilt. */ bench?: Record<string, string[]>;
  /** Saved line-ups, by raid date. */ plans?: Record<string, Plan[]>;
}
/** The players each team always keeps, as the officers set them up. Change them with the Fix buttons. */
const DEFAULT_PINS: Record<string, number> = { Kak: 0, Baby: 0, Arch: 0, Turn: 0, Zod: 1, Senmetsu: 1 };
const ROLES: CompRole[] = ['Tank', 'Healer', 'Melee', 'Ranged'];
const ROLE_LABEL: Record<CompRole, string> = { Tank: 'Tanks', Healer: 'Healers', Melee: 'Melee', Ranged: 'Ranged' };
const BENCH = 2;

/** A Google Sheets address -> the address of that tab as CSV. Works only when the sheet is shared with "anyone with the link can view". */
export function csvLink(url: string): string | null {
  const id = /\/spreadsheets\/d\/([A-Za-z0-9_-]+)/.exec(url)?.[1], gid = /[#?&]gid=(\d+)/.exec(url)?.[1];
  return id ? `https://docs.google.com/spreadsheets/d/${id}/export?format=csv${gid ? `&gid=${gid}` : ''}` : null;
}

/** Small role marks drawn here, so they never depend on an outside image. */
function RoleIcon({ role, size = 16 }: { role: CompRole; size?: number }) {
  const p = { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true };
  if (role === 'Tank') return <svg {...p}><path d="M8 1.8 13 3.6v4.2c0 3-2.1 5.3-5 6.4-2.9-1.1-5-3.4-5-6.4V3.6z" /></svg>;
  if (role === 'Healer') return <svg {...p}><path d="M8 3v10M3 8h10" strokeWidth={2.4} /></svg>;
  if (role === 'Melee') return <svg {...p}><path d="M13.5 2.5 6 10M4.5 8.5l3 3M3.2 12.8l1.6-1.6M13.5 2.5h-3M13.5 2.5v3" /></svg>;
  return <svg {...p}><path d="M3 13C3 7 7 3 13 3M3 13 13 3M10 3h3v3" /></svg>;
}
const ROLE_COLOUR: Record<CompRole, string> = { Tank: '#7fb2ff', Healer: '#4cc38a', Melee: '#f2555a', Ranged: '#c79bff' };

interface Acts {
  pin: (nick: string, team: number | null) => void; setRole: (nick: string, role: CompRole | null) => void;
  move: (nick: string, to: number) => void; setFlex: (team: number, role: 'Healer' | 'Tank', nick: string) => void;
}

/** Everything the saved nights say about a player, for the hover on their row. */
function factText(s: Slot): string {
  const f = s.facts, lines = [`${s.char} · ${s.nick} on the rota · ${s.cls} ${s.role.toLowerCase()}${s.off ? ` · can also ${s.off.toLowerCase()}` : ''}`];
  if (f && f.nights.length) {
    lines.push(`From ${f.nights.length} saved night${f.nights.length === 1 ? '' : 's'}: ${f.nights.join(', ')}`);
    if (f.perf !== null) lines.push(`Damage against class average: ${fmtPct(f.perf)}`);
    if (f.heal !== null) lines.push(`Healing against their team's median healer: ${fmtPct(f.heal)}`);
    if (f.pulls) lines.push(`Deaths: ${f.deaths} in ${f.pulls} pulls (lived through ${fmtPct(1 - f.deaths / f.pulls)})`);
    if (f.cons !== null) lines.push(`Consumables: ${fmtPct(f.cons)}`);
  } else lines.push('No saved night for this character yet, so they count as average.');
  lines.push(`Benched ${s.benched} time${s.benched === 1 ? '' : 's'} on the rota · status for this date: ${s.status || 'blank'}`);
  return lines.join('\n');
}

function MoveSelect({ s, at, teams, names, acts }: { s: Slot; at: number; teams: number; names: string[]; acts: Acts }) {
  const to = [...Array(teams).keys(), BENCH].filter(t => t !== at);
  return (
    <select className="input small comp-movesel" aria-label={`Move ${s.name}`} title="Move to another team or the bench" value="" onChange={e => { if (e.target.value !== '') acts.move(s.nick, Number(e.target.value)); }}>
      <option value="">⇄</option>
      {to.map(t => <option key={t} value={t}>{t === BENCH ? 'To the bench' : `To ${teams > 1 ? names[t] : 'the raid'}`}</option>)}
    </select>
  );
}

function SlotRow({ s, at, teams, names, acts }: { s: Slot; at: number; teams: number; names: string[]; acts: Acts }) {
  const bench = at === BENCH;
  return (
    <div className={`comp-row ${bench ? 'comp-benchrow' : ''} ${s.pinned ? '' : 'comp-drag'}`} draggable={!s.pinned} title={factText(s)}
      onDragStart={e => { e.dataTransfer.setData('text/plain', s.nick); e.dataTransfer.effectAllowed = 'move'; }}>
      <SpecIcon cls={s.cls} size={22} />
      <span className="comp-name"><b style={{ color: CLASS_COLOUR[s.cls] || undefined }}>{s.name}</b> <span className="faint small">{s.cls}{s.how === 'alt' ? ' · alt' : ''}</span></span>
      <span className="comp-tags small">
        {s.flex && !bench && <span className="tag comp-flex">{s.flex === 'Healer' ? '5th healer' : '3rd tank'}</span>}
        {s.how === 'offspec' && <span className="tag" title="Marked OFFSPEC on the rota for this date">offspec</span>}
        {s.how === 'set' && <button className="tag comp-set" title="Role set by an officer. Press to go back to the rota's role." onClick={() => acts.setRole(s.nick, null)}>role set ✕</button>}
        {s.group !== undefined && <span className="tag" title="In a friendship group: kept with the others where the roles allow it">group {s.group + 1}</span>}
        {s.moved && !bench && <span className="tag" title="Raided with the other team last time">moved</span>}
      </span>
      {s.perf !== null && s.role !== 'Tank' && s.role !== 'Healer' ? <span className="comp-val num small" style={{ color: s.perf >= 1.05 ? 'var(--good)' : s.perf < 0.9 ? 'var(--warn)' : 'var(--muted)' }}>{fmtPct(s.perf)}</span>
        : s.heal !== null && s.role === 'Healer' ? <span className="comp-val num small" style={{ color: s.heal >= 1.05 ? 'var(--good)' : s.heal < 0.9 ? 'var(--warn)' : 'var(--muted)' }}>{fmtPct(s.heal)}</span>
          : <span className="comp-val faint small">{s.role === 'Tank' ? '' : 'no log'}</span>}
      <select className="input small comp-role" aria-label={`Role for ${s.name}`} title="Change this player's role for this comp" value={s.role} onChange={e => acts.setRole(s.nick, e.target.value as CompRole)}>
        {ROLES.map(r => <option key={r} value={r}>{r}</option>)}
      </select>
      {s.pinned ? <span /> : <MoveSelect s={s} at={at} teams={teams} names={names} acts={acts} />}
      {!bench && (teams > 1 ? <button className={`btn small comp-fix ${s.pinned ? 'primary' : ''}`} aria-pressed={s.pinned} title={s.pinned ? 'Fixed in this team. Press to release.' : 'Keep this player in this team every time'} onClick={() => acts.pin(s.nick, s.pinned ? null : at)}>{s.pinned ? 'Fixed' : 'Fix'}</button> : <span />)}
    </div>
  );
}

function Scores({ sc }: { sc: TeamScore }) {
  const tile = (label: string, v: number | null, from: [number, number], what: string) => (
    <div className="comp-score" title={`${what}\nBased on ${from[0]} of ${from[1]} players with a saved night in that role.`}>
      <div className="comp-score-n num" style={{ color: v === null ? 'var(--muted)' : v >= 100 ? 'var(--good)' : v >= 90 ? 'var(--text)' : 'var(--warn)' }}>{v === null ? 'n/a' : v}</div>
      <div className="small muted">{label}</div>
      <div className="small faint">{from[0]} of {from[1]} logged</div>
    </div>
  );
  return (
    <div className="comp-scores">
      {tile('Damage', sc.damage, sc.damageFrom, '100 = a full set of damage dealers all playing to their class average. An empty slot counts as nothing; a player with no damage log counts as average.')}
      {tile('Healing', sc.healing, sc.healingFrom, '100 = four healers all at the median of the team they healed in. A healer with no healing log counts as average.')}
      {tile('Survivability', sc.survive, sc.surviveFrom, 'The share of pulls these players lived through on their last few saved nights (deaths once a wipe was under way are not counted).')}
    </div>
  );
}

/** A drop target: a team or the bench. */
function Drop({ to, has, acts, className, style, children }: { to: number; has: (nick: string) => boolean; acts: Acts; className: string; style?: React.CSSProperties; children: ReactNode }) {
  const [over, setOver] = useState(false);
  return (
    <div className={`${className} ${over ? 'comp-over' : ''}`} style={style}
      onDragOver={e => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; if (!over) setOver(true); }}
      onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false); }}
      onDrop={e => { e.preventDefault(); setOver(false); const n = e.dataTransfer.getData('text/plain'); if (n && !has(n)) acts.move(n, to); }}>
      {children}
    </div>
  );
}

function Team({ t, i, c, names, acts }: { t: CompTeam; i: number; c: Comp; names: string[]; acts: Acts }) {
  const many = c.teams.length > 1, colour = many ? teamColourOf(names[i], i) : 'var(--accent)';
  const want: Record<CompRole, number | null> = { Tank: 2, Healer: c.healers, Melee: null, Ranged: null };
  return (
    <Drop to={i} has={n => t.slots.some(x => x.nick === n)} acts={acts} className="comp-team" style={{ borderTopColor: colour }}>
      <div className="comp-teamhead">
        {many ? <TeamTag team={names[i]} index={i} /> : <span className="tag">One raid</span>}
        <span className="small" style={{ color: t.slots.length > 20 ? 'var(--warn)' : 'var(--muted)' }}><b className="num" style={{ color: 'var(--text)' }}>{t.slots.length}</b> of 20</span>
      </div>
      <Scores sc={t.score} />
      <div className="comp-flexrow">
        {(['Healer', 'Tank'] as const).map(r => {
          const auto = t.flexSet[r] ? null : t.flex[r], nameOf = (n: string | null) => t.slots.find(x => x.nick === n)?.name;
          return (
            <label key={r} className="row" style={{ gap: 6 }}><span style={{ color: ROLE_COLOUR[r], display: 'inline-flex' }}><RoleIcon role={r} size={14} /></span><span className="muted small">{r === 'Healer' ? '5th healer' : '3rd tank'}</span>
              <select className="input small" value={t.flexSet[r] ? t.flex[r] || '' : ''} onChange={e => acts.setFlex(i, r, e.target.value)} title={`Who steps in as ${r === 'Healer' ? 'a 5th healer' : 'a 3rd tank'} when a fight needs one. Suggested from the rota's offspecs; pick anyone to set it yourself.`}>
                <option value="">{auto ? `${nameOf(auto)} (suggested)` : t.flexSet[r] ? 'Back to suggested' : 'Nobody with that offspec'}</option>
                {t.slots.filter(x => x.role !== r).map(x => <option key={x.nick} value={x.nick}>{x.name}</option>)}
              </select>
            </label>
          );
        })}
      </div>
      {ROLES.map(r => {
        const list = t.slots.filter(s => s.role === r), w = want[r];
        return (
          <div key={r}>
            <div className="comp-rolehead"><span style={{ color: ROLE_COLOUR[r], display: 'inline-flex' }}><RoleIcon role={r} /></span>{ROLE_LABEL[r]}<span className="faint num">{list.length}{w !== null ? ` of ${w}` : ''}</span></div>
            {list.map(s => <SlotRow key={s.nick} s={s} at={i} teams={c.teams.length} names={names} acts={acts} />)}
            {(r === 'Tank' || r === 'Healer') && t.short[r] ? <div className="comp-open">Open slot ×{t.short[r]}: drag someone in, or change a role</div> : null}
            {r === 'Ranged' && t.short.DPS ? <div className="comp-open">Open slot ×{t.short.DPS}: no damage dealer placed for it</div> : null}
          </div>
        );
      })}
      <div className="comp-rolehead" style={{ marginTop: 12 }}>Buffs and debuffs</div>
      <div className="comp-buffs">
        {t.buffs.map(b => <span key={b.name} className={`comp-buff ${b.have >= b.need ? 'ok' : 'gap'}`} title={`${b.have} in the team, ${b.need} needed`}>{b.have >= b.need ? '✓' : '✗'} {b.name}{b.need > 1 || b.have < b.need ? ` ${b.have}/${b.need}` : ''}</span>)}
      </div>
    </Drop>
  );
}

/** Friendship groups: players the officers want kept in the same team. */
function Groups({ groups, nicks, change, label }: { groups: string[][]; nicks: string[]; change: (g: string[][]) => void; label: (nick: string) => string }) {
  const [text, setText] = useState('');
  const [msg, setMsg] = useState('');
  const add = () => {
    const asked = text.split(/[,;\n]+/).map(x => x.trim()).filter(Boolean);
    const found = asked.map(x => nicks.find(n => label(n).toLowerCase() === x.toLowerCase()) || nicks.find(n => n.toLowerCase() === x.toLowerCase()));
    const missing = asked.filter((_x, i) => !found[i]), names = [...new Set(found.filter((n): n is string => !!n))];
    const taken = names.filter(n => groups.some(g => g.includes(n)));
    if (missing.length) { setMsg(`Not on the rota: ${missing.join(', ')}. Use the first name of their character, as shown in the teams.`); return; }
    if (taken.length) { setMsg(`${taken.map(label).join(', ')} ${taken.length === 1 ? 'is' : 'are'} already in a group. Remove them there first.`); return; }
    if (names.length < 2) { setMsg('A group needs at least two names, separated by commas.'); return; }
    change([...groups, names]); setText(''); setMsg('');
  };
  return (
    <Card title="Friendship groups" sub="Kept in the same team, and moved as one block. Only split when their roles leave no room, and the notes say so.">
      {groups.length === 0 && <p className="small muted" style={{ marginTop: 0 }}>No groups yet.</p>}
      {groups.map((g, i) => (
        <p key={i} className="small" style={{ margin: '4px 0' }}><b>Group {i + 1}</b>
          {g.map(n => <button key={n} className="btn small" style={{ marginLeft: 6 }} title="Take this player out of the group" onClick={() => change(groups.map((x, k) => (k === i ? x.filter(m => m !== n) : x)).filter(x => x.length >= 2))}>{label(n)} ✕</button>)}
          <button className="btn small" style={{ marginLeft: 10 }} onClick={() => change(groups.filter((_x, k) => k !== i))}>Remove group</button>
        </p>
      ))}
      <div className="row" style={{ gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
        <input className="input" style={{ flex: '1 1 260px' }} aria-label="Names for a new friendship group" placeholder="Names separated by commas, for example: Zod, Baby, Turn" value={text} onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') add(); }} />
        <button className="btn" onClick={add} disabled={!text.trim()}>Add group</button>
      </div>
      {msg && <p className="small" role="alert" style={{ color: 'var(--warn)', marginBottom: 0 }}>{msg}</p>}
    </Card>
  );
}

/** The line-up as text to paste into Discord. */
function discordText(c: Comp, names: string[], date: string): string {
  const out = [`**Raid comp ${date}**`];
  c.teams.forEach((t, i) => {
    out.push('', `**${c.teams.length > 1 ? names[i] : 'Raid'}** (${t.slots.length})`);
    ROLES.forEach(r => { const l = t.slots.filter(s => s.role === r); if (l.length) out.push(`${ROLE_LABEL[r]}: ${l.map(s => s.name).join(', ')}`); });
    const nm = (n: string | null) => t.slots.find(s => s.nick === n)?.name;
    if (t.flex.Healer || t.flex.Tank) out.push(`Stand-by: ${[t.flex.Healer && `5th healer ${nm(t.flex.Healer)}`, t.flex.Tank && `3rd tank ${nm(t.flex.Tank)}`].filter(Boolean).join(', ')}`);
  });
  if (c.spare.length) out.push('', `**Bench**: ${c.spare.map(s => s.name).join(', ')}`);
  return out.join('\n');
}

export function CompPage() {
  const app = useApp();
  const [st, setSt] = useState<Saved | null>(null);
  const [msg, setMsg] = useState('');
  const [note, setNote] = useState<{ title: string; lines: string[] } | null>(null);
  const [ideas, setIdeas] = useState<SwapIdea[] | null>(null);
  const undo = useRef<Saved[]>([]);
  const [undoN, setUndoN] = useState(0);
  useEffect(() => { load<Saved | null>('comp', null).then(v => setSt(v ? { ...v, pins: v.pinsSet ? v.pins : { ...DEFAULT_PINS, ...v.pins } } : { text: '', link: '', date: '', pins: { ...DEFAULT_PINS } })); }, []);
  const set = (patch: Partial<Saved>) => setSt(old => { const next = { ...(old as Saved), ...patch }; save('comp', next); return next; });
  const parsed = useMemo<{ rota?: Rota; error?: string }>(() => { if (!st?.text.trim()) return {}; try { return { rota: parseRota(st.text) }; } catch (e) { return { error: (e as Error).message }; } }, [st?.text]);
  const rota = parsed.rota, names = app.settings.teams.length >= 2 ? app.settings.teams : [...GUILD.teams];
  const date = rota ? (rota.dates.some(d => d.key === st?.date) ? st!.date : (rota.dates.find(d => d.confirmed === false) || rota.dates[rota.dates.length - 1]).key) : '';
  const a = app.analysis;

  // What the saved nights say about each character: their last three nights, whichever team they raided in.
  const hint = useMemo(() => {
    type Night = { date: string; start: number; team: string; role: string; perf: number | null; deaths: number; pulls: number; cons: number | null };
    const by: Record<string, Night[]> = {}, alias: Record<string, string> = {};
    const add = (player: string, member: string, n: Night) => { const k = player.toLowerCase(); (by[k] ||= []).push(n); alias[member.toLowerCase()] ??= k; };
    if (app.history.length) app.history.forEach(h => h.players.forEach(p => add(p.player, p.member, { date: h.date, start: h.start, team: h.team, role: p.role, perf: p.perf, deaths: p.deaths, pulls: p.pulls, cons: p.consScore })));
    else a?.players.forEach(p => add(p.player, p.member, { date: a.reports[p.report]?.date || '', start: a.reports[p.report]?.start || 0, team: p.team, role: p.role, perf: p.perf, deaths: p.deaths, pulls: p.pulls, cons: p.consScore }));
    const mean = (v: (number | null)[]) => { const x = v.filter((n): n is number => n !== null); return x.length ? x.reduce((s, n) => s + n, 0) / x.length : null; };
    const out: Record<string, { team: number | null; perf: number | null; heal: number | null; survive: number | null; facts: Facts }> = {};
    Object.entries(by).forEach(([k, list]) => {
      const last = [...list].sort((x, y) => y.start - x.start).slice(0, 3), t = names.indexOf(last[0].team);
      const deaths = last.reduce((s, n) => s + n.deaths, 0), pulls = last.reduce((s, n) => s + n.pulls, 0);
      const perf = mean(last.filter(n => n.role === 'Melee' || n.role === 'Ranged').map(n => n.perf)), heal = mean(last.filter(n => n.role === 'Healer').map(n => n.perf));
      const survive = pulls ? Math.max(0, 1 - deaths / pulls) : null;
      out[k] = { team: t >= 0 ? t : null, perf, heal, survive, facts: { nights: [...new Set(last.map(n => n.date).filter(Boolean))], perf, heal, survive, cons: mean(last.map(n => n.cons)), deaths, pulls } };
    });
    return (char: string, nick: string) => out[char.toLowerCase()] || out[alias[char.toLowerCase()]] || out[alias[nick.toLowerCase()]];
  }, [a, app.history, names.join('|')]);

  const opts = useMemo<CompOptions | null>(() => (rota && st ? { date, healers: 4, pins: st.pins, roles: st.roles, groups: st.groups, flex: st.flex, layout: st.layout && st.layoutDate === date ? st.layout : undefined, bench: st.bench?.[date], hint, teamNames: names } : null), [rota, date, st?.pins, st?.roles, st?.groups, st?.layout, st?.layoutDate, st?.flex, st?.bench, hint]);
  const c0 = useMemo(() => (rota && opts ? buildComp(rota, opts) : null), [rota, opts]);

  // say what each change did, by comparing the board before and after it
  const prev = useRef<{ comp: Comp; date: string } | null>(null);
  const pending = useRef('');
  useEffect(() => {
    if (!c0) return;
    const p = prev.current;
    if (p && p.date === date && pending.current) { const lines = diffLines(p.comp, c0, names); setNote({ title: pending.current, lines: lines.length ? lines : ['No change to the scores, buffs or balance.'] }); }
    pending.current = ''; prev.current = { comp: c0, date };
  }, [c0]);

  if (!st) return <p className="muted">Loading…</p>;
  const byHand = !!st.layout && st.layoutDate === date;
  /** A change to the board: remembered for Undo, and described once the board has rebuilt. */
  const change = (what: string, patch: Partial<Saved>) => { undo.current.push(st); if (undo.current.length > 30) undo.current.shift(); setUndoN(undo.current.length); pending.current = what; setIdeas(null); set(patch); };
  const label = (nick: string) => c0?.teams.flatMap(t => t.slots).concat(c0.spare).find(s => s.nick === nick)?.name || firstName(rota?.players.find(p => p.nick === nick)?.main || '') || nick;
  const place = (t: number) => (t === BENCH ? 'the bench' : c0 && c0.teams.length > 1 ? names[t] : 'the raid');
  const acts: Acts = {
    pin: (nick, team) => { const pins = { ...st.pins }; if (team === null) delete pins[nick]; else pins[nick] = team; change(team === null ? `${label(nick)} released` : `${label(nick)} fixed in ${place(team)}`, { pins, pinsSet: true }); },
    setRole: (nick, role) => {
      const roles = { ...(st.roles || {}) }, onRota = rota?.players.find(p => p.nick === nick);
      const status = (onRota?.status[date] || '').trim().toUpperCase();
      // choosing the role the rota already gives them clears the change
      const usual = status === 'OFFSPEC' && onRota?.offRole ? onRota.offRole : status === 'ALT' && onRota?.altRole ? onRota.altRole : onRota?.role;
      if (role === null || role === usual) delete roles[nick]; else roles[nick] = role;
      change(`${label(nick)} to ${(role || usual || 'their rota role').toString().toLowerCase()}`, { roles });
    },
    // moving one player by hand freezes everyone where they are shown, so nobody else jumps teams behind the officer's back
    move: (nick, to) => {
      if (!c0) return;
      const was = st.bench?.[date] || [], bench = to === BENCH ? [...new Set([...was, nick])] : was.filter(n => n !== nick);
      change(`${label(nick)} to ${place(to)}`, { layout: { ...layoutOf(c0), [nick]: to }, layoutDate: date, bench: { ...(st.bench || {}), [date]: bench } });
    },
    setFlex: (team, role, nick) => { const flex = { ...(st.flex || {}) }; flex[team] = { ...(flex[team] || {}) }; if (nick) flex[team][role] = nick; else delete flex[team][role]; change(`${role === 'Healer' ? '5th healer' : '3rd tank'} for ${place(team)}: ${nick ? label(nick) : 'back to suggested'}`, { flex }); },
  };
  const optimise = () => { if (byHand) change('Optimised', { layout: undefined, layoutDate: undefined }); else setNote({ title: 'Already optimised', lines: ['The teams rebuild themselves on every change until you move someone by hand.'] }); };
  const another = () => { if (rota && opts) change('Tried another line-up', { layout: tryAnother(rota, opts), layoutDate: date }); };
  const suggest = () => { if (rota && opts) setIdeas(suggestSwaps(rota, opts)); };
  const goBack = () => { const last = undo.current.pop(); if (!last) return; setUndoN(undo.current.length); pending.current = 'Undone'; setIdeas(null); const back = { ...last, plans: st.plans, text: st.text, link: st.link }; setSt(back); save('comp', back); };
  const plans = st.plans?.[date] || [];
  const savePlan = () => {
    if (!c0) return;
    const name = `Plan ${'ABCDEFGH'[plans.length] || plans.length + 1}`;
    set({ plans: { ...(st.plans || {}), [date]: [...plans, { name, layout: layoutOf(c0), roles: { ...(st.roles || {}) }, flex: { ...(st.flex || {}) } }].slice(-8) } });
    setNote({ title: `${name} saved`, lines: ['Load it again from the Plans list under the teams.'] });
  };
  const copy = async () => {
    if (!c0) return;
    try { await navigator.clipboard.writeText(discordText(c0, names, date)); setNote({ title: 'Copied for Discord', lines: ['Paste it into your channel.'] }); }
    catch { setNote({ title: "Couldn't copy", lines: ['Your browser blocked the clipboard. Try again after clicking on the page.'] }); }
  };
  const read = async () => {
    const u = csvLink(st.link);
    if (!u) { setMsg("That doesn't look like a Google Sheets link. Open the Raid Rota tab and copy the address from the browser."); return; }
    setMsg('Reading the sheet…');
    try {
      const r = await fetch(u);
      const text = await r.text();
      if (!r.ok || /^\s*<(!DOCTYPE|html)/i.test(text)) throw new Error('not shared');
      parseRota(text); set({ text }); setMsg('Rota read from the sheet.');
    } catch (e) { setMsg(`Couldn't read the sheet (${(e as Error).message === 'not shared' ? "it isn't shared with anyone who has the link" : (e as Error).message}). Either share it as "Anyone with the link can view", or copy the Raid Rota tab and paste it below.`); }
  };
  const fixed = Object.entries(st.pins);
  const rotaBox = (
    <>
      <div className="grid two">
        <label className="field"><span>Paste the Raid Rota tab</span>
          <textarea className="input" rows={4} placeholder="In Google Sheets: open the Raid Rota tab, press Ctrl+A then Ctrl+C, and paste here with Ctrl+V" value={st.text} onChange={e => set({ text: e.target.value })} />
        </label>
        <div className="stack" style={{ gap: 8 }}>
          <label className="field"><span>Or read it from the sheet's link</span>
            <input className="input" placeholder="https://docs.google.com/spreadsheets/d/…#gid=…" value={st.link} onChange={e => set({ link: e.target.value })} />
          </label>
          <div className="row" style={{ gap: 8 }}><button className="btn" onClick={read} disabled={!st.link.trim()}>Read from the link</button><span className="muted small">Needs the sheet shared as "Anyone with the link can view".</span></div>
          {msg && <p className="small" role="status" style={{ margin: 0 }}>{msg}</p>}
        </div>
      </div>
      {parsed.error && <p className="small" role="alert" style={{ color: 'var(--warn)', marginBottom: 0 }}>{parsed.error}</p>}
    </>
  );
  if (!rota || !c0 || !opts) return <div className="stack"><Card title="Raid comp" sub="A board for building the raid: two teams and a bench from your raid rota, with what the logs say about every player. Officers only; the rota stays in this browser.">{rotaBox}</Card></div>;

  const nights = app.history.length ? `${new Set(app.history.map(h => h.date)).size} saved night${new Set(app.history.map(h => h.date)).size === 1 ? '' : 's'}` : a ? `the night that is open (${a.reports[0]?.date || 'no date'})` : '';
  return (
    <div className="stack">
      <Card title="Raid comp" sub="Drag a name between the teams and the bench, or use ⇄. Hover a name for what the logs say about them. Everything recalculates as you go.">
        <div className="comp-bar">
          <label className="row" style={{ gap: 6 }}><span className="muted small">Raid date</span>
            <select className="input small" aria-label="Raid date" value={date} onChange={e => { setNote(null); setIdeas(null); set({ date: e.target.value }); }}>{rota.dates.map(d => <option key={d.key} value={d.key}>{d.key}{d.confirmed === true ? ' (confirmed)' : d.confirmed === false ? ' (not confirmed)' : ''}</option>)}</select>
          </label>
          <span className="small"><b>{c0.available}</b> in · <b>{c0.out.length}</b> not available</span>
          <span className="small muted" title="Damage, healing and survivability use each character's last three saved nights. Analyse more nights to make them steadier.">{nights ? `Figures from ${nights}` : 'Analyse a night to get scores'}</span>
          <span className="comp-tools">
            <button className="btn" onClick={goBack} disabled={!undoN} title="Take back the last change">Undo</button>
            <button className="btn" onClick={suggest} disabled={c0.teams.length < 2} title="The three swaps between the teams that would improve this line-up most, with what each one changes">Suggest swaps</button>
            <button className="btn" onClick={another} disabled={c0.teams.length < 2} title="A different line-up that still covers the buffs and keeps your fixed players, roles and groups">Try another</button>
            <button className="btn" onClick={savePlan} title="Keep this line-up to compare or come back to">Save plan</button>
            <button className="btn" onClick={copy} title="Copy the line-up as text for Discord">Copy for Discord</button>
            <button className="btn primary" onClick={optimise} title="Rebuild both teams for the best buff cover and balance, keeping your fixed players, roles and friendship groups">Optimise</button>
          </span>
        </div>
        {(note || byHand) && (
          <div className="comp-change" role="status">
            {note && <><b>{note.title}</b>{note.lines.map((l, i) => <span key={i}>{l}</span>)}</>}
            {byHand && <span className="muted">Arranged by hand: nothing moves unless you move it. Optimise rebuilds around your fixed players, roles and groups.</span>}
          </div>
        )}
        {ideas && (
          <div className="comp-ideas">
            <div className="row" style={{ justifyContent: 'space-between' }}><b className="small">Suggested swaps</b><button className="btn small" onClick={() => setIdeas(null)}>Close</button></div>
            {ideas.length === 0 && <p className="small muted" style={{ margin: '6px 0 0' }}>No single swap improves this line-up. It already has the best buff cover and balance the rules can find.</p>}
            {ideas.map((x, i) => (
              <div key={i} className="comp-idea">
                <span className="small"><b style={{ color: CLASS_COLOUR[x.a.cls] }}>{x.a.name}</b> <span className="muted">({names[0]})</span> ⇄ <b style={{ color: CLASS_COLOUR[x.b.cls] }}>{x.b.name}</b> <span className="muted">({names[1]})</span></span>
                <span className="small muted">{x.why.join(' · ') || 'Better damage balance'}</span>
                <button className="btn small" onClick={() => change(`${x.a.name} and ${x.b.name} swapped`, { layout: x.layout, layoutDate: date })}>Do it</button>
              </div>
            ))}
          </div>
        )}
        <div className={`comp-board ${c0.teams.length > 1 ? '' : 'one'}`}>
          {c0.teams.map((t, i) => <Team key={i} t={t} i={i} c={c0} names={names} acts={acts} />)}
          <Drop to={BENCH} has={n => c0.spare.some(x => x.nick === n)} acts={acts} className="comp-team comp-bench">
            <div className="comp-teamhead"><span className="tag">Bench</span><span className="small muted"><b className="num" style={{ color: 'var(--text)' }}>{c0.spare.length}</b> in, not placed</span></div>
            {c0.spare.length === 0 && <p className="small muted" style={{ margin: '6px 0' }}>Nobody. Drag a name here to sit them out.</p>}
            {c0.spare.map(s => <SlotRow key={s.nick} s={s} at={BENCH} teams={c0.teams.length} names={names} acts={acts} />)}
            <div className="comp-rolehead" style={{ marginTop: 12 }}>Not available <span className="faint num">{c0.out.length}</span></div>
            <div className="comp-outlist small">{c0.out.map(o => <span key={o.nick} title={`Rota status: ${o.status}`}>{o.nick} <span className="faint">{o.status}</span></span>)}{c0.out.length === 0 && <span className="muted">Everyone answered in.</span>}</div>
          </Drop>
        </div>
        {c0.notes.length > 0 && <ul className="comp-notes small">{c0.notes.map((n, i) => <li key={i}>{n}</li>)}</ul>}
      </Card>

      {plans.length > 0 && (
        <Card title="Plans" sub={`Line-ups saved for ${date}. The figures show each plan as it stands with today's rota and logs.`}>
          <div className="table-wrap">
            <table className="data">
              <thead><tr><th>Plan</th>{(c0.teams.length > 1 ? names.slice(0, 2) : ['Raid']).map(n => <th key={n} title="Damage · healing · survivability">{n} (dmg · heal · surv)</th>)}<th>Melee / ranged</th><th>Buff gaps</th><th>Bench</th><th /></tr></thead>
              <tbody>
                {plans.map((pl, i) => {
                  const pc = buildComp(rota, { ...opts, layout: pl.layout, roles: pl.roles, flex: pl.flex });
                  const gaps = pc.teams.flatMap((t, k) => t.buffs.filter(b => b.have < b.need).map(b => `${pc.teams.length > 1 ? names[k] + ': ' : ''}${b.name}`));
                  return (
                    <tr key={i}>
                      <td><b>{pl.name}</b></td>
                      {pc.teams.map((t, k) => <td key={k}>{[t.score.damage, t.score.healing, t.score.survive].map(v => (v === null ? 'n/a' : v)).join(' · ')}</td>)}
                      <td>{pc.teams.map(t => { const f = teamFacts(t); return `${f.melee}/${f.ranged}`; }).join('  v  ')}</td>
                      <td className="small">{gaps.length ? <span className="cell-no">{gaps.join(', ')}</span> : <span className="cell-yes">none</span>}</td>
                      <td className="small">{pc.spare.map(s => s.name).join(', ') || 'nobody'}</td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        <button className="btn small" onClick={() => change(`${pl.name} loaded`, { layout: pl.layout, layoutDate: date, roles: pl.roles, flex: pl.flex, bench: { ...(st.bench || {}), [date]: Object.keys(pl.layout).filter(n => pl.layout[n] === BENCH) } })}>Load</button>
                        <button className="btn small" style={{ marginLeft: 6 }} aria-label={`Delete ${pl.name}`} onClick={() => set({ plans: { ...(st.plans || {}), [date]: plans.filter((_x, k) => k !== i) } })}>✕</button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <div className="grid two">
        <Card title="Fixed players" sub="Always stay in their team. Add one with the Fix button beside a name; release one here.">
          {[0, 1].map(i => (
            <p key={i} className="small" style={{ margin: '2px 0' }}><TeamTag team={names[i]} index={i} /> {fixed.filter(([, t]) => t === i).length ? fixed.filter(([, t]) => t === i).map(([n]) => (
              <button key={n} className="btn small" style={{ marginLeft: 6 }} title="Release this player" onClick={() => acts.pin(n, null)}>{label(n)} ✕</button>
            )) : <span className="muted" style={{ marginLeft: 6 }}>nobody fixed</span>}</p>
          ))}
          {fixed.filter(([n]) => !rota.players.some(p => p.nick === n)).length > 0 && <p className="small muted" style={{ marginBottom: 0 }}>Not on this rota: {fixed.filter(([n]) => !rota.players.some(p => p.nick === n)).map(([n]) => n).join(', ')}.</p>}
        </Card>
        <Groups groups={st.groups || []} nicks={rota.players.map(p => p.nick)} change={g => change('Friendship groups changed', { groups: g })} label={label} />
      </div>
      <Card title="Who could offspec" fold="comp:who could offspec" closed sub="In on their main spec, with that role as their rota offspec.">
        {ROLES.map(r => <p key={r} className="small" style={{ margin: '2px 0' }}><span className="muted">{ROLE_LABEL[r]}:</span> {c0.couldOffspec[r].join(', ') || 'nobody'}</p>)}
      </Card>
      <Card title="Raid rota" fold="comp:raid rota" closed sub="Paste a fresh copy of the Raid Rota tab when it changes. It stays in this browser.">{rotaBox}</Card>
    </div>
  );
}
