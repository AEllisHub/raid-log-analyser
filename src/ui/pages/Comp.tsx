/**
 * Officer page: suggested raid comps for the next raid, from the raid rota sheet.
 * The rota is pasted in (or read from its link) and kept in this browser only; it is never part of the app's code.
 */
import { useEffect, useMemo, useState } from 'react';
import { BUFF_RULES, buildComp, parseRota, type Comp, type CompRole, type Rota, type Slot, type TeamScore } from '../../analysis/comp';
import { CLASS_COLOUR } from '../../config/game';
import { GUILD } from '../../config/guild';
import { load, save } from '../../store/db';
import { Card, TeamTag, fmtPct, teamColourOf } from '../components/ui';
import { useApp } from '../state';

interface Saved { text: string; link: string; date: string; pins: Record<string, number>; pinsSet?: boolean; roles?: Record<string, CompRole>; groups?: string[][]; /** Teams arranged by hand, for one raid date. */ layout?: Record<string, number>; layoutDate?: string }
/** The players each team always keeps, as the officers set them up. Change them with the Fix buttons. */
const DEFAULT_PINS: Record<string, number> = { Kak: 0, Baby: 0, Arch: 0, Turn: 0, Zod: 1, Senmetsu: 1 };
const ROLE_LABEL: Record<CompRole, string> = { Tank: 'Tanks', Healer: 'Healers', Melee: 'Melee', Ranged: 'Ranged' };

/** A Google Sheets address -> the address of that tab as CSV. Works only when the sheet is shared with "anyone with the link can view". */
export function csvLink(url: string): string | null {
  const id = /\/spreadsheets\/d\/([A-Za-z0-9_-]+)/.exec(url)?.[1], gid = /[#?&]gid=(\d+)/.exec(url)?.[1];
  return id ? `https://docs.google.com/spreadsheets/d/${id}/export?format=csv${gid ? `&gid=${gid}` : ''}` : null;
}

const ROLES: CompRole[] = ['Tank', 'Healer', 'Melee', 'Ranged'];
interface Acts { pin: (nick: string, team: number | null) => void; setRole: (nick: string, role: CompRole | null) => void; move: (nick: string, team: number) => void; optimise: () => void; byHand: boolean }

function SlotRow({ s, team, acts }: { s: Slot; team: number | null; acts: Acts }) {
  return (
    <div className={`comp-row ${s.pinned ? '' : 'comp-drag'}`} draggable={!s.pinned && team !== null} title={s.pinned ? 'Fixed in this team. Release it to move it.' : 'Drag to the other team'}
      onDragStart={e => { e.dataTransfer.setData('text/plain', s.nick); e.dataTransfer.effectAllowed = 'move'; }}>
      <span className="comp-cls" style={{ background: CLASS_COLOUR[s.cls] || '#888' }} aria-hidden="true" />
      <span className="comp-name"><b style={{ color: CLASS_COLOUR[s.cls] || undefined }}>{s.nick}</b> <span className="faint small">{s.cls}{s.char !== s.nick && s.how === 'alt' ? ` · ${s.char}` : ''}</span></span>
      <span className="comp-tags small">
        {s.flex && <span className="tag comp-flex" title={s.flex === 'Healer' ? 'Steps in as the 5th healer when a fight needs one: their other role on the rota is healer.' : 'Steps in as the 3rd tank when a fight needs one: their other role on the rota is tank.'}>{s.flex === 'Healer' ? '5th healer' : '3rd tank'}</span>}
        {s.how === 'offspec' && <span className="tag" title="Marked OFFSPEC on the rota for this date">offspec</span>}
        {s.how === 'alt' && <span className="tag" title="Marked ALT on the rota for this date">alt</span>}
        {s.how === 'suggested offspec' && <span className="tag" style={{ borderColor: 'var(--accent)', color: 'var(--accent)' }} title={`Normally ${s.mainRole.toLowerCase()}. Suggested here because the role is short and their rota offspec covers it.`}>suggested offspec</span>}
        {s.how === 'set' && <button className="tag comp-set" title="Role set by an officer. Press to go back to the rota's role." onClick={() => acts.setRole(s.nick, null)}>role set ✕</button>}
        {s.group !== undefined && <span className="tag" title="In a friendship group: kept with the others where the roles allow it">group {s.group + 1}</span>}
        {s.moved && <span className="tag" title="Raided with the other team on the night that is open">moved</span>}
        {s.perf !== null && s.role !== 'Tank' && s.role !== 'Healer' && <span className="faint num" title="Damage against the class average on the night that is open">{fmtPct(s.perf)}</span>}
        {s.heal !== null && s.role === 'Healer' && <span className="faint num" title="Healing against the median healer of their team on the night that is open">{fmtPct(s.heal)}</span>}
      </span>
      <select className="input small comp-role" aria-label={`Role for ${s.nick}`} title="Change this player's role for this comp" value={s.role} onChange={e => acts.setRole(s.nick, e.target.value as CompRole)}>
        {ROLES.map(r => <option key={r} value={r}>{r}</option>)}
      </select>
      {team !== null && !s.pinned && <button className="btn small comp-move" aria-label={`Move ${s.nick} to the other team`} title="Move to the other team" onClick={() => acts.move(s.nick, 1 - team)}>⇄</button>}
      {team !== null && <button className={`btn small ${s.pinned ? 'primary' : ''}`} aria-pressed={s.pinned} title={s.pinned ? 'Fixed in this team. Press to release.' : 'Keep this player in this team every time'} onClick={() => acts.pin(s.nick, s.pinned ? null : team)}>{s.pinned ? 'Fixed' : 'Fix'}</button>}
    </div>
  );
}

function Scores({ sc }: { sc: TeamScore }) {
  const tile = (label: string, v: number | null, from: [number, number], what: string) => (
    <div className="comp-score" title={`${what} Based on ${from[0]} of ${from[1]} players with a log in that role.`}>
      <div className="comp-score-n num" style={{ color: v === null ? 'var(--muted)' : v >= 100 ? 'var(--good)' : v >= 90 ? 'var(--text)' : 'var(--warn)' }}>{v === null ? 'n/a' : v}</div>
      <div className="small muted">{label}</div>
      <div className="small faint">{from[0]} of {from[1]} logged</div>
    </div>
  );
  return (
    <div className="comp-scores">
      {tile('Damage', sc.damage, sc.damageFrom, '100 = a full set of damage dealers all playing to their class average. An empty slot counts as nothing; a player with no damage log counts as average.')}
      {tile('Healing', sc.healing, sc.healingFrom, '100 = four healers all at the median of the team they healed in. A healer with no healing log counts as average.')}
      {tile('Survivability', sc.survive, sc.surviveFrom, 'The share of pulls these players lived through on the night that is open (deaths once a wipe was under way are not counted).')}
    </div>
  );
}

function CompView({ c, names, acts }: { c: Comp; names: string[]; acts: Acts }) {
  const [over, setOver] = useState<number | null>(null);
  return (
    <Card title="Suggested teams" fold="comp:suggested teams" sub="2 tanks, 4 healers and 14 damage dealers in each 20, with one damage dealer named to step in as a 5th healer and one as a 3rd tank when a fight needs it. Drag a player to the other team (or press ⇄), and change a role with the drop-down beside a name; the scores update as you go."
      actions={<button className="btn primary" onClick={acts.optimise} disabled={!acts.byHand} title="Rebuild both teams for the best buff cover and damage balance, keeping your fixed players, roles and friendship groups">Optimise</button>}>
      {acts.byHand && <p className="small" role="status" style={{ marginTop: 0, color: 'var(--warn)' }}>Arranged by hand: nothing moves unless you move it. Optimise rebuilds both teams around your fixed players, roles and friendship groups.</p>}
      <div className="grid two">
        {c.teams.map((t, i) => (
          <div key={i} className={`comp-team ${over === i ? 'comp-over' : ''}`} style={{ borderTopColor: teamColourOf(names[i], i) }}
            onDragOver={e => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; if (over !== i) setOver(i); }} onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(null); }}
            onDrop={e => { e.preventDefault(); setOver(null); const n = e.dataTransfer.getData('text/plain'); if (n && !t.slots.some(x => x.nick === n)) acts.move(n, i); }}>
            <div className="row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
              <TeamTag team={names[i]} index={i} />
              <span className="small" style={{ color: t.slots.length > 20 ? 'var(--warn)' : 'var(--muted)' }}>{t.slots.length} of 20</span>
            </div>
            <Scores sc={t.score} />
            <p className="small" style={{ margin: '8px 0 0' }}>
              <span className="muted">5th healer when needed:</span> {t.flex.Healer ? <b>{t.flex.Healer}</b> : <span className="cell-no">nobody in this team can</span>}
              <span className="muted"> · 3rd tank when needed:</span> {t.flex.Tank ? <b>{t.flex.Tank}</b> : <span className="cell-no">nobody in this team can</span>}
            </p>
            {ROLES.map(r => {
              const list = t.slots.filter(s => s.role === r);
              return (
                <div key={r}>
                  <div className="area" style={{ margin: '8px 0 2px' }}>{ROLE_LABEL[r]} <span className="faint">{list.length}</span></div>
                  {list.map(s => <SlotRow key={s.nick} s={s} team={i} acts={acts} />)}
                  {(r === 'Tank' || r === 'Healer') && t.short[r] ? <div className="comp-row comp-open">Open slot ×{t.short[r]}: no {r.toLowerCase()} left on the rota for it</div> : null}
                  {r === 'Ranged' && t.short.DPS ? <div className="comp-row comp-open">Open slot ×{t.short.DPS}: no damage dealer left on the rota for it</div> : null}
                </div>
              );
            })}
            <div className="area" style={{ margin: '12px 0 4px' }}>Buffs and debuffs</div>
            <div className="comp-buffs">
              {t.buffs.map(b => <span key={b.name} className={b.have >= b.need ? 'cell-yes' : 'cell-no'} title={`${b.have} in the team, ${b.need} needed`}>{b.have >= b.need ? '✓' : '✗'} {b.name}{b.need > 1 || b.have < b.need ? ` ${b.have}/${b.need}` : ''}</span>)}
            </div>
          </div>
        ))}
      </div>
      {c.spare.length > 0 && <p className="small" style={{ marginBottom: 0 }}><b>Not placed ({c.spare.length}):</b> {c.spare.map(s => `${s.nick} (${s.role.toLowerCase()})`).join(', ')}. <span className="muted">More people are in than there are slots. Those benched least so far are suggested to sit out first.</span></p>}
    </Card>
  );
}

/** Friendship groups: players the officers want kept in the same team. */
function Groups({ groups, nicks, change }: { groups: string[][]; nicks: string[]; change: (g: string[][]) => void }) {
  const [text, setText] = useState('');
  const [msg, setMsg] = useState('');
  const add = () => {
    const asked = text.split(/[,;\n]+/).map(x => x.trim()).filter(Boolean);
    const found = asked.map(x => nicks.find(n => n.toLowerCase() === x.toLowerCase()));
    const missing = asked.filter((_x, i) => !found[i]), names = [...new Set(found.filter((n): n is string => !!n))];
    const taken = names.filter(n => groups.some(g => g.includes(n)));
    if (missing.length) { setMsg(`Not on the rota: ${missing.join(', ')}. Use the short names from the rota's name column.`); return; }
    if (taken.length) { setMsg(`${taken.join(', ')} ${taken.length === 1 ? 'is' : 'are'} already in a group. Remove them there first.`); return; }
    if (names.length < 2) { setMsg('A group needs at least two names, separated by commas.'); return; }
    change([...groups, names]); setText(''); setMsg('');
  };
  return (
    <Card title="Friendship groups" fold="comp:friendship groups" sub="Players who should raid in the same team. A group follows its fixed player if it has one, otherwise the team most of it raided in last. It is only split when their roles leave no room, and the notes say so.">
      {groups.length === 0 && <p className="small muted" style={{ marginTop: 0 }}>No groups yet.</p>}
      {groups.map((g, i) => (
        <p key={i} className="small" style={{ margin: '4px 0' }}><b>Group {i + 1}</b>
          {g.map(n => <button key={n} className="btn small" style={{ marginLeft: 6 }} title="Take this player out of the group" onClick={() => change(groups.map((x, k) => (k === i ? x.filter(m => m !== n) : x)).filter(x => x.length >= 2))}>{n} ✕</button>)}
          <button className="btn small" style={{ marginLeft: 10 }} onClick={() => change(groups.filter((_x, k) => k !== i))}>Remove group</button>
        </p>
      ))}
      <div className="row" style={{ gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
        <input className="input" style={{ flex: '1 1 260px' }} aria-label="Names for a new friendship group" placeholder="Names separated by commas, for example: Frog, Grim, Lars" value={text} onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') add(); }} />
        <button className="btn" onClick={add} disabled={!text.trim()}>Add group</button>
      </div>
      {msg && <p className="small" role="alert" style={{ color: 'var(--warn)', marginBottom: 0 }}>{msg}</p>}
    </Card>
  );
}

export function CompPage() {
  const app = useApp();
  const [st, setSt] = useState<Saved | null>(null);
  const [msg, setMsg] = useState('');
  useEffect(() => { load<Saved | null>('comp', null).then(v => setSt(v ? { ...v, pins: v.pinsSet ? v.pins : { ...DEFAULT_PINS, ...v.pins } } : { text: '', link: '', date: '', pins: { ...DEFAULT_PINS } })); }, []);
  const set = (patch: Partial<Saved>) => setSt(old => { const next = { ...(old as Saved), ...patch }; save('comp', next); return next; });
  const parsed = useMemo<{ rota?: Rota; error?: string }>(() => { if (!st?.text.trim()) return {}; try { return { rota: parseRota(st.text) }; } catch (e) { return { error: (e as Error).message }; } }, [st?.text]);
  const rota = parsed.rota, names = app.settings.teams.length >= 2 ? app.settings.teams : [...GUILD.teams];
  const date = rota ? (rota.dates.some(d => d.key === st?.date) ? st!.date : (rota.dates.find(d => d.confirmed === false) || rota.dates[rota.dates.length - 1]).key) : '';
  const a = app.analysis;
  const hint = useMemo(() => {
    const by: Record<string, { team: number | null; perf: number | null; heal: number | null; survive: number | null }> = {};
    a?.players.forEach(p => { const t = names.indexOf(p.team); const v = { team: t >= 0 ? t : null, perf: p.role === 'Melee' || p.role === 'Ranged' ? p.perf : null, heal: p.role === 'Healer' ? p.perf : null, survive: p.pulls ? Math.max(0, 1 - p.deaths / p.pulls) : null }; by[p.player.toLowerCase()] ??= v; by[p.member.toLowerCase()] ??= v; });
    return (char: string, nick: string) => by[char.toLowerCase()] || by[nick.toLowerCase()];
  }, [a, names.join('|')]);
  const comps = useMemo(() => (rota && st ? [buildComp(rota, { date, healers: 4, pins: st.pins, roles: st.roles, groups: st.groups, layout: st.layout && st.layoutDate === date ? st.layout : undefined, hint, teamNames: names })] : []), [rota, date, st?.pins, st?.roles, st?.groups, st?.layout, st?.layoutDate, hint]);
  if (!st) return <p className="muted">Loading…</p>;
  const pin = (nick: string, team: number | null) => { const pins = { ...st.pins }; if (team === null) delete pins[nick]; else pins[nick] = team; set({ pins, pinsSet: true }); };
  const setRole = (nick: string, role: CompRole | null) => {
    const roles = { ...(st.roles || {}) }, onRota = rota?.players.find(p => p.nick === nick);
    const status = (onRota?.status[date] || '').trim().toUpperCase();
    // choosing the role the rota already gives them clears the change
    const usual = status === 'OFFSPEC' && onRota?.offRole ? onRota.offRole : status === 'ALT' && onRota?.altRole ? onRota.altRole : onRota?.role;
    if (role === null || role === usual) delete roles[nick]; else roles[nick] = role;
    set({ roles });
  };
  // moving one player by hand freezes everyone where they are shown, so nobody else jumps teams behind the officer's back
  const move = (nick: string, team: number) => {
    const now = comps[0]; if (!now) return;
    const layout: Record<string, number> = {};
    now.teams.forEach((t, i) => t.slots.forEach(x => { layout[x.nick] = i; }));
    layout[nick] = team;
    set({ layout, layoutDate: date });
  };
  const byHand = !!st.layout && st.layoutDate === date;
  const acts: Acts = { pin, setRole, move, optimise: () => set({ layout: undefined, layoutDate: undefined }), byHand };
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
  const c0 = comps[0], fixed = Object.entries(st.pins);
  return (
    <div className="stack">
      <Card title="Raid comp" sub="Suggested teams for a raid date, built from your raid rota: who is in, who is on offspec or an alt, and who could cover a short role from their offspec. Built on 4 healers a team, with a named 5th healer and 3rd tank for when a fight needs one. Officers only; the rota stays in this browser.">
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
        {rota && c0 && (
          <div className="row" style={{ gap: 14, marginTop: 12, flexWrap: 'wrap' }}>
            <label className="row" style={{ gap: 6 }}><span className="muted small">Raid date</span>
              <select className="input small" value={date} onChange={e => set({ date: e.target.value })}>{rota.dates.map(d => <option key={d.key} value={d.key}>{d.key}{d.confirmed === true ? ' (confirmed)' : d.confirmed === false ? ' (not confirmed)' : ''}</option>)}</select>
            </label>
            <span className="small"><b>{c0.available}</b> in · <b>{c0.out.length}</b> not available · {rota.players.filter(p => !p.casual).length} on the rota</span>
            <span className="small muted">{a ? `Team history and damage balance come from the night that is open (${a.reports[0]?.date || 'no date'}).` : 'Open a night first to keep people with their last team and balance the damage.'}</span>
          </div>
        )}
      </Card>
      {rota && c0 && (
        <>
          <Card title="Fixed players" fold="comp:fixed players" sub="Players who always stay in one team. They are placed first, and nothing swaps them. Use the Fix button beside any name below to add one, or release one here.">
            {[0, 1].map(i => (
              <p key={i} className="small" style={{ margin: '2px 0' }}><TeamTag team={names[i]} index={i} /> {fixed.filter(([, t]) => t === i).length ? fixed.filter(([, t]) => t === i).map(([n]) => (
                <button key={n} className="btn small" style={{ marginLeft: 6 }} title="Release this player" onClick={() => pin(n, null)}>{n} ✕</button>
              )) : <span className="muted" style={{ marginLeft: 6 }}>nobody fixed</span>}</p>
            ))}
            {fixed.filter(([n]) => !rota.players.some(p => p.nick === n)).length > 0 && <p className="small muted" style={{ marginBottom: 0 }}>Not on this rota: {fixed.filter(([n]) => !rota.players.some(p => p.nick === n)).map(([n]) => n).join(', ')}.</p>}
          </Card>
          <CompView c={c0} names={names} acts={acts} />
          <Card title="Offspecs, absences and notes" fold="comp:offspecs, absences and notes">
            <p className="small" style={{ marginTop: 0 }}><b>Who could offspec</b> (in on main spec, with that role as their rota offspec):</p>
            {(['Tank', 'Healer', 'Melee', 'Ranged'] as CompRole[]).map(r => <p key={r} className="small" style={{ margin: '2px 0' }}><span className="muted">{ROLE_LABEL[r]}:</span> {c0.couldOffspec[r].join(', ') || 'nobody'}</p>)}
            <p className="small"><b>Not available on {date}:</b> {c0.out.map(o => `${o.nick} (${o.status})`).join(', ') || 'nobody'}</p>
            {c0.notes.length > 0 && <div className="small"><b>Notes:</b><ul style={{ margin: '4px 0 8px' }}>{c0.notes.map((n, i) => <li key={i}>{n}</li>)}</ul></div>}
            <p className="small muted" style={{ marginBottom: 0 }}>How it works: fixed players go in first, then everyone stays with the team they last raided in where there is room, and the rest are dealt out to spread the classes. Like-for-like swaps are then made only where they close a buff gap or even out the damage. The buff list is the one on the rota's Buff Setup tab ({BUFF_RULES.length} checks). It is a suggestion to start from, not a decision.</p>
          </Card>
          <Groups groups={st.groups || []} nicks={rota.players.map(p => p.nick)} change={g => set({ groups: g })} />
        </>
      )}
    </div>
  );
}
