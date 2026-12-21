/** Officer sign-in, raider preview and the tool that makes the officer lock line. */
import { useState, type FormEvent } from 'react';
import { GUILD } from '../../config/guild';
import { Card } from '../components/ui';
import { copyText } from '../image';
import { makeLock } from '../officer';
import { useApp } from '../state';

/** What a raider sees on the Settings address: just the sign-in. */
export function OfficerSignIn() {
  const app = useApp();
  const [pw, setPw] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  if (app.unlocked && app.raiderPreview) {
    return (
      <Card title="Raider view" sub="You are previewing what raiders see. Officer screens are hidden.">
        <button className="btn primary" onClick={() => app.setRaiderPreview(false)}>Back to officer view</button>
      </Card>
    );
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setMsg('');
    try { setMsg((await app.unlock(pw)) ? '' : "That isn't the officer password."); } catch (err: any) { setMsg(err?.message || String(err)); } finally { setBusy(false); setPw(''); }
  }
  return (
    <Card title="Officer sign-in" sub="Officers: enter the officer password to open the officer screens in this browser. It stays signed in here until you lock it.">
      <form className="row" style={{ gap: 8, maxWidth: 460 }} onSubmit={submit}>
        <input className="input" type="password" autoComplete="current-password" aria-label="Officer password" placeholder="Officer password" value={pw} onChange={e => setPw(e.target.value)} />
        <button className="btn primary" type="submit" disabled={busy || !pw}>{busy ? 'Checking…' : 'Sign in'}</button>
      </form>
      {msg && <p className="small" role="alert" style={{ color: 'var(--bad)', marginBottom: 0 }}>{msg}</p>}
    </Card>
  );
}

/** Officer side of Settings: state of the lock, raider preview, and making a new lock line. */
export function OfficerLockCard() {
  const app = useApp();
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const [line, setLine] = useState('');
  const [msg, setMsg] = useState('');
  const locked = !!GUILD.officerLock;
  const weak = a.length > 0 && a.length < 12;
  async function make(e: FormEvent) {
    e.preventDefault();
    setMsg('');
    if (a !== b) { setMsg("The two passwords don't match."); return; }
    try { setLine(await makeLock(a)); setA(''); setB(''); } catch (err: any) { setMsg(err?.message || String(err)); }
  }
  return (
    <Card title="Officer password and raider view" fold="officerlock:officer password and raider view"
      sub={locked ? 'An officer password is set. Anyone without it gets the raider view: no talking points, Discord post, loot order, roster or settings.' : 'No officer password is set yet, so everyone who opens the app sees the officer screens. Create one below to switch the raider view on.'}>
      <div className="stack" style={{ gap: 12 }}>
        <div className="row" style={{ gap: 8 }}>
          <button className="btn" onClick={() => { app.setRaiderPreview(true); window.location.hash = '#/report/overview'; }}>Preview the raider view</button>
          {locked && <button className="btn" onClick={() => app.lock()}>Lock this browser</button>}
        </div>
        <form className="stack" style={{ gap: 8, maxWidth: 520 }} onSubmit={make}>
          <b>{locked ? 'Change the officer password' : 'Create the officer password'}</b>
          <input className="input" type="password" autoComplete="new-password" aria-label="New officer password" placeholder="New officer password (12 characters or more)" value={a} onChange={e => setA(e.target.value)} />
          <input className="input" type="password" autoComplete="new-password" aria-label="Repeat the password" placeholder="Repeat it" value={b} onChange={e => setB(e.target.value)} />
          {weak && <span className="small" style={{ color: 'var(--warn)' }}>Use 12 characters or more, for example four random words. A short password can be guessed from the lock line.</span>}
          <div><button className="btn primary" type="submit" disabled={a.length < 12 || !b}>Make the lock line</button></div>
        </form>
        {msg && <p className="small" role="alert" style={{ color: 'var(--bad)', margin: 0 }}>{msg}</p>}
        {line && (
          <div className="stack" style={{ gap: 6 }}>
            <p className="small" style={{ margin: 0 }}>This lock line is a scrambled fingerprint of the password, not the password, so it is safe to send. Copy it and send it to whoever maintains the app (for Blind &amp; Behind: paste it into the project chat with Claude). The password starts working once the app is republished with it.</p>
            <code style={{ display: 'block', wordBreak: 'break-all', background: '#101012', padding: '8px 10px', borderRadius: 8, border: '1px solid var(--border)' }}>{line}</code>
            <div><button className="btn small" onClick={async () => setMsg((await copyText(line)) ? 'Lock line copied.' : 'This browser blocked copying. Select the line and copy it.')}>Copy the lock line</button></div>
          </div>
        )}
        <p className="small muted" style={{ margin: 0 }}>Good to know: this keeps the officer screens out of sight for raiders using the app. It isn't encryption. The app and the logs are public, so a raider who reads the source code could work the same notes out from the same logs.</p>
      </div>
    </Card>
  );
}
