/**
 * Officer page: suggested raid comps for the next raid, from the raid rota sheet.
 * The rota is pasted in (or read from its link) and kept in this browser only; it is never part of the app's code.
 */
import { useEffect, useMemo, useState } from 'react';
import { BUFF_RULES, buildComp, parseRota, type Comp, type CompRole, type Rota, type Slot } from '../../analysis/comp';
import { CLASS_COLOUR } from '../../config/game';
import { GUILD } from '../../config/guild';
import { load, save } from '../../store/db';
import { Card, TeamTag, fmtPct, teamColourOf } from '../components/ui';
import { useApp } from '../state';

interface Saved { text: string; link: string; date: string; pins: Record<string, number>; pinsSet?: boolean }
/** The players each team always keeps, as the officers set them up. Change them with the Fix buttons. */
const DEFAULT_PINS: Record<string, number> = { Kak: 0, Baby: 0, Arch: 0, Turn: 0, Zod: 1, Senmetsu: 1 };
const ROLE_LABEL: Record<CompRole, string> = { Tank: 'Tanks', Healer: 'Healers', Melee: 'Melee', Ranged: 'Ranged' };

/** A Google Sheets address -> the address of that tab as CSV. Works only when the sheet is shared with "anyone with the link can view". */
export function csvLink(url: string): string | null {
  const id = /\/spreadsheets\/d\/([A-Za-z0-9_-]+)/.exec(url)?.[1], gid = /[#?&]gid=(\d+)/.exec(url)?.[1];
  return id ? `https://docs.google.com/spreadsheets/d/${id}/export?format=csv${gid ? `&gid=${gid}` : ''}` : null;
}

function SlotRow({ s, team, pin }: { s: Slot; team: number | null; pin: (nick: string, team: number | null) => void }) {
  return (
    <div className="comp-row">
      <span className="comp-cls" style={{ background: CLASS_COLOUR[s.cls] || '#888' }} aria-hidden="true" />
      <span className="comp-name"><b style={{ color: CLASS_COLOUR[s.cls] || undefined }}>{s.nick}</b> <span className="faint small">{s.cls}{s.char !== s.nick && s.how === 'alt' ? ` · ${s.char}` : ''}</span></span>
      <span className="comp-tags small">
        {s.how === 'offspec' && <span className="tag" title="Marked OFFSPEC on the rota for this date">offspec</span>}
        {s.how === 'alt' && <span className="tag" title="Marked ALT on the rota for this date">alt</span>}
        {s.how === 'suggested offspec' && <span className="tag" style={{ borderColor: 'var(--accent)', color: 'var(--accent)' }} title={`Normally ${s.mainRole.toLowerCase()}. Suggested here because the role is short and their rota offspec covers it.`}>suggested offspec</span>}
        {s.moved && <span className="tag" title="Raided with the other team on the night that is open">moved</span>}
        {s.perf !== null && s.role !== 'Tank' && s.role !== 'Healer' && <span className="faint num" title="Damage against the class average on the night that is open">{fmtPct(s.perf)}</span>}
      </span>
      {team !== null && <button className={`btn small ${s.pinned ? 'primary' : ''}`} aria-pressed={s.pinned} title={s.pinned ? 'Fixed in this team. Press to release.' : 'Keep this player in this team every time'} onClick={() => pin(s.nick, s.pinned ? null : team)}>{s.pinned ? 'Fixed' : 'Fix'}</button>}
    </div>
  );
}

function CompView({ c, names, pin }: { c: Comp; names: string[]; pin: (nick: string, team: number | null) => void }) {
  const diff = c.teams[0].perf !== null && c.teams[1].perf !== null ? Math.abs(c.teams[0].perf - c.teams[1].perf) : null;
  return (
    <Card title={`${c.healers} healers a team`} fold={`comp:${c.healers} healers`} sub={`2 tanks, ${c.healers} healers and ${18 - c.healers} damage dealers in each 20.${diff !== null ? ` Damage balance: the teams are ${Math.round(diff * 100)} points apart on "vs class average".` : ''}`}>
      <div className="grid two">
        {c.teams.map((t, i) => (
          <div key={i} className="comp-team" style={{ borderTopColor: teamColourOf(names[i], i) }}>
            <div className="row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
              <TeamTag team={names[i]} index={i} />
              <span className="muted small">{t.slots.length} of 20{t.perf !== null ? ` · damage ${fmtPct(t.perf)}` : ''}</span>
            </div>
            {(['Tank', 'Healer', 'Melee', 'Ranged'] as CompRole[]).map(r => {
              const list = t.slots.filter(s => s.role === r);
              return (
                <div key={r}>
                  <div className="area" style={{ margin: '8px 0 2px' }}>{ROLE_LABEL[r]} <span className="faint">{list.length}</span></div>
                  {list.map(s => <SlotRow key={s.nick} s={s} team={i} pin={pin} />)}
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
    const by: Record<string, { team: number | null; perf: number | null }> = {};
    a?.players.forEach(p => { const t = names.indexOf(p.team); const v = { team: t >= 0 ? t : null, perf: p.role === 'Melee' || p.role === 'Ranged' ? p.perf : null }; by[p.player.toLowerCase()] ??= v; by[p.member.toLowerCase()] ??= v; });
    return (char: string, nick: string) => by[char.toLowerCase()] || by[nick.toLowerCase()];
  }, [a, names.join('|')]);
  const comps = useMemo(() => (rota && st ? [4, 5].map(h => buildComp(rota, { date, healers: h, pins: st.pins, hint, teamNames: names })) : []), [rota, date, st?.pins, hint]);
  if (!st) return <p className="muted">Loading…</p>;
  const pin = (nick: string, team: number | null) => { const pins = { ...st.pins }; if (team === null) delete pins[nick]; else pins[nick] = team; set({ pins, pinsSet: true }); };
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
      <Card title="Raid comp" sub="Suggested teams for a raid date, built from your raid rota: who is in, who is on offspec or an alt, and who could cover a short role from their offspec. Shown for 4 and for 5 healers a team. Officers only; the rota stays in this browser.">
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
          {comps.map(c => <CompView key={c.healers} c={c} names={names} pin={pin} />)}
          <Card title="Offspecs, absences and notes" fold="comp:offspecs, absences and notes">
            <p className="small" style={{ marginTop: 0 }}><b>Who could offspec</b> (in on main spec, with that role as their rota offspec):</p>
            {(['Tank', 'Healer', 'Melee', 'Ranged'] as CompRole[]).map(r => <p key={r} className="small" style={{ margin: '2px 0' }}><span className="muted">{ROLE_LABEL[r]}:</span> {c0.couldOffspec[r].join(', ') || 'nobody'}</p>)}
            <p className="small"><b>Not available on {date}:</b> {c0.out.map(o => `${o.nick} (${o.status})`).join(', ') || 'nobody'}</p>
            {comps.map(c => c.notes.length > 0 && <div key={c.healers} className="small"><b>With {c.healers} healers:</b><ul style={{ margin: '4px 0 8px' }}>{c.notes.map((n, i) => <li key={i}>{n}</li>)}</ul></div>)}
            <p className="small muted" style={{ marginBottom: 0 }}>How it works: fixed players go in first, then everyone stays with the team they last raided in where there is room, and the rest are dealt out to spread the classes. Like-for-like swaps are then made only where they close a buff gap or even out the damage. The buff list is the one on the rota's Buff Setup tab ({BUFF_RULES.length} checks). It is a suggestion to start from, not a decision.</p>
          </Card>
        </>
      )}
    </div>
  );
}
