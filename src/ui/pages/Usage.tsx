import { useState } from 'react';
import { GUILD } from '../../config/guild';
import { Card } from '../components/ui';

const KEY = 'usageToken';
const read = () => { try { return window.localStorage.getItem(KEY) || ''; } catch { return ''; } };
/** Accepts the bare token or a whole dashboard link that holds it. */
const tokenOf = (text: string) => {
  const t = text.trim();
  const m = t.match(/access-token=([^&#\s]+)/);
  const v = m ? decodeURIComponent(m[1]) : t;
  return /^[A-Za-z0-9_-]{6,200}$/.test(v) ? v : '';
};

/** Officer-only: the guild's visit counter, shown inside the analyser. The token stays in this browser, never in the public code. */
export function UsagePage() {
  const [token, setToken] = useState(read);
  const [draft, setDraft] = useState('');
  const [bad, setBad] = useState(false);
  const site = `https://${GUILD.usageCode}.goatcounter.com`;
  if (!GUILD.usageCode) return <Card title="Usage"><p className="muted">The visit counter is switched off for this copy of the analyser.</p></Card>;
  const keep = () => {
    const t = tokenOf(draft);
    setBad(!t);
    if (!t) return;
    try { window.localStorage.setItem(KEY, t); } catch { /* still works until the page is closed */ }
    setToken(t); setDraft('');
  };
  const forget = () => { try { window.localStorage.removeItem(KEY); } catch { /* nothing kept */ } setToken(''); };
  return (
    <>
      <Card title="Usage" sub="Who is opening the analyser and which screens they use. Counted by GoatCounter; ad blockers stop some visits, so read these as a minimum."
        actions={<a className="btn small" href={site} target="_blank" rel="noreferrer">Open in GoatCounter</a>}>
        <ul className="small" style={{ margin: '0 0 10px 18px' }}>
          <li><b>Pages</b> such as <code>/report/overview</code> or <code>/report/card</code> are screens opened.</li>
          <li><b>who/Name</b> is the character a visitor picked under "Which one is you?", once a day per browser.</li>
          <li><b>view/officer</b> and <b>view/raider</b> show which view was in use, once a day per browser.</li>
        </ul>
        {token ? (
          <>
            <iframe className="usage-frame" title="Usage statistics" src={`${site}?access-token=${encodeURIComponent(token)}&hideui=1`} loading="lazy" referrerPolicy="no-referrer" />
            <p className="small muted" style={{ marginTop: 8 }}>Blank or asking you to sign in? In GoatCounter's Settings, add <code>aellishub.github.io</code> under "Sites that can embed GoatCounter" and check the token. <button className="btn small" onClick={forget}>Forget the token in this browser</button></p>
          </>
        ) : (
          <>
            <p className="small">To show the numbers here, paste the dashboard's secret token (or the whole link that contains it). It is kept in this browser only.</p>
            <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
              <input type="password" autoComplete="off" aria-label="GoatCounter secret token" placeholder="Secret token or link" value={draft} onChange={e => { setDraft(e.target.value); setBad(false); }} style={{ minWidth: 260, flex: '1 1 260px' }} />
              <button className="btn primary" onClick={keep} disabled={!draft.trim()}>Show stats</button>
            </div>
            {bad && <p className="small" role="alert" style={{ color: 'var(--bad, #e06c6c)' }}>That doesn't look like a token. Copy it from GoatCounter's Settings, under "Dashboard viewable by".</p>}
          </>
        )}
      </Card>
    </>
  );
}
