import { useState } from 'react';
import { parsePastedRota } from '../../analysis/roster';
import type { Roster, RosterEntry } from '../../analysis/types';
import { CLASS_COLOUR, ROLES, type Role } from '../../config/game';
import { DEFAULT_ROSTER } from '../../config/defaultRoster';
import { Card } from '../components/ui';
import { useApp } from '../state';
import { useTrials } from '../trials';

const CLASSES = Object.keys(CLASS_COLOUR);

export function RosterPage() {
  const { roster, setRoster } = useApp();
  const trials = useTrials();
  const [paste, setPaste] = useState('');
  const [msg, setMsg] = useState('');
  const [filter, setFilter] = useState('');
  const [add, setAdd] = useState({ char: '', nick: '', role: 'Melee' as Role, cls: '' });
  const parsed = paste.trim() ? parsePastedRota(paste) : null;
  const entries = Object.entries(roster).sort((a, b) => a[1].nick.localeCompare(b[1].nick) || Number(!!a[1].alt) - Number(!!b[1].alt));
  const shown = entries.filter(([c, e]) => !filter || (c + ' ' + e.nick).toLowerCase().includes(filter.toLowerCase()));
  const members = new Set(Object.values(roster).map(e => e.nick)).size;
  const set = (char: string, e: Partial<RosterEntry>) => setRoster({ ...roster, [char]: { ...roster[char], ...e } });
  const drop = (char: string) => { const r: Roster = { ...roster }; delete r[char]; setRoster(r); };

  return (
    <div className="stack">
      <Card title="Roster" sub="Links characters to a member so alts count towards their main, and sets each character's role. Names and roles for anyone not listed come straight from the logs.">
        <div className="row">
          <span className="tag">{members} members</span><span className="tag">{entries.length} characters</span>
          <span className="grow" />
          <button className="btn small" onClick={() => { if (window.confirm('Replace the roster with the built-in copy of the Raid Rota (21 Dec 2026)?')) { setRoster(DEFAULT_ROSTER); setMsg('Roster reset to the built-in rota.'); } }}>Reset to built-in rota</button>
          <button className="btn small" onClick={() => { if (window.confirm('Clear the roster? Names and roles will then come only from the logs.')) { setRoster({}); setMsg('Roster cleared.'); } }}>Clear roster</button>
        </div>
        <p className="muted small">Changes apply the next time a night is analysed (re-running a saved night uses saved Warcraft Logs answers, so it is quick).</p>
        {msg && <p className="notice small" role="status">{msg}</p>}
      </Card>

      <Card title="Paste from the Raid Rota" sub="In the Raid Rota sheet, press Ctrl+A then Ctrl+C and paste here. The whole tab works, and so does just the member rows (Nick, Main, Role, Class, Off role, Offspec, Alt, Alt role, Alt class). Only names, roles and classes are read.">
        <textarea className="input" rows={5} value={paste} onChange={e => setPaste(e.target.value)} placeholder={'Kak\tKakarot\tTank\tWarrior\tMelee\t…'} aria-label="Rota rows" />
        {parsed && (
          <div className="row" style={{ marginTop: 10 }}>
            <span className="muted small">Found {Object.keys(parsed).length} characters for {new Set(Object.values(parsed).map(e => e.nick)).size} members.</span>
            <button className="btn small primary" disabled={!Object.keys(parsed).length} onClick={() => { setRoster(parsed); setPaste(''); setMsg(`Roster replaced: ${Object.keys(parsed).length} characters.`); }}>Replace roster</button>
            <button className="btn small" disabled={!Object.keys(parsed).length} onClick={() => { setRoster({ ...roster, ...parsed }); setPaste(''); setMsg(`Added or updated ${Object.keys(parsed).length} characters.`); }}>Add to roster</button>
          </div>
        )}
      </Card>

      <Card title="Characters" fold="roster:characters" actions={<input className="input" style={{ width: 200 }} placeholder="Search" value={filter} onChange={e => setFilter(e.target.value)} aria-label="Search the roster" />}>
        <div className="table-wrap" style={{ maxHeight: 620, overflowY: 'auto' }}>
          <table className="data">
            <thead><tr><th>Character</th><th>Member</th><th>Role</th><th>Off role</th><th>Class</th><th>Alt</th><th title="On trial: their progress shows on the Trials page. Applies to the member, so all their characters.">Trial</th><th /></tr></thead>
            <tbody>
              {shown.map(([c, e]) => (
                <tr key={c}>
                  <td><b style={{ color: CLASS_COLOUR[e.cls || ''] || 'var(--text)' }}>{c}</b></td>
                  <td><input className="input" style={{ padding: '4px 8px', width: 140 }} value={e.nick} onChange={ev => set(c, { nick: ev.target.value })} aria-label={`Member for ${c}`} /></td>
                  <td><select className="input" style={{ padding: '4px 8px', width: 110 }} value={e.role || ''} onChange={ev => set(c, { role: (ev.target.value || undefined) as Role | undefined })} aria-label={`Role for ${c}`}>
                    <option value="">From logs</option>{ROLES.map(r => <option key={r}>{r}</option>)}</select></td>
                  <td><select className="input" style={{ padding: '4px 8px', width: 110 }} value={e.offRole || ''} onChange={ev => set(c, { offRole: (ev.target.value || undefined) as Role | undefined })} aria-label={`Off role for ${c}`}>
                    <option value="">None</option>{ROLES.map(r => <option key={r}>{r}</option>)}</select></td>
                  <td className="small muted">{e.cls || '–'}</td>
                  <td><input type="checkbox" checked={!!e.alt} onChange={ev => set(c, { alt: ev.target.checked })} aria-label={`${c} is an alt`} /></td>
                  <td><input type="checkbox" checked={!!trials.trials[e.nick.replace(/ \(alt\)$/, '')]} onChange={ev => { const m = e.nick.replace(/ \(alt\)$/, ''); if (ev.target.checked) trials.start(m); else if (window.confirm(`Take ${m} off the trial list? Their trial notes are removed.`)) trials.end(m); }} aria-label={`${e.nick} is on trial`} /></td>
                  <td><button className="btn small" onClick={() => drop(c)} aria-label={`Remove ${c}`}>✕</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <form className="row" style={{ marginTop: 12, gap: 8 }} onSubmit={e => { e.preventDefault(); if (!add.char.trim() || !add.nick.trim()) return; setRoster({ ...roster, [add.char.trim()]: { nick: add.nick.trim(), role: add.role, cls: add.cls || undefined, alt: Object.values(roster).some(x => x.nick === add.nick.trim()) } }); setAdd({ char: '', nick: '', role: add.role, cls: '' }); }}>
          <input className="input" style={{ width: 170 }} placeholder="Character name" value={add.char} onChange={e => setAdd({ ...add, char: e.target.value })} aria-label="New character name" />
          <input className="input" style={{ width: 140 }} placeholder="Member" value={add.nick} onChange={e => setAdd({ ...add, nick: e.target.value })} aria-label="Member name" list="roster-members" />
          <datalist id="roster-members">{[...new Set(Object.values(roster).map(x => x.nick))].map(n => <option key={n} value={n} />)}</datalist>
          <select className="input" style={{ width: 110 }} value={add.role} onChange={e => setAdd({ ...add, role: e.target.value as Role })} aria-label="Role">{ROLES.map(r => <option key={r}>{r}</option>)}</select>
          <select className="input" style={{ width: 120 }} value={add.cls} onChange={e => setAdd({ ...add, cls: e.target.value })} aria-label="Class"><option value="">Class</option>{CLASSES.map(c => <option key={c}>{c}</option>)}</select>
          <button className="btn small" type="submit">Add character</button>
        </form>
      </Card>
    </div>
  );
}
