import { useRef, useState } from 'react';
import { GUILD } from '../../config/guild';
import { clearCache, exportAll, importAll, load } from '../../store/db';
import { Card } from '../components/ui';
import { downloadBlob } from '../image';
import { useApp, type Settings } from '../state';
import { OfficerLockCard, OfficerSignIn } from './OfficerLock';

const WEBHOOK = /^https:\/\/(?:(?:canary|ptb)\.)?discord(?:app)?\.com\/api\/webhooks\/\d+\/[\w-]+$/;

export function SettingsPage() {
  const app = useApp();
  const s = app.settings;
  const [msg, setMsg] = useState<{ tone: '' | 'bad'; text: string }>({ tone: '', text: '' });
  const [testing, setTesting] = useState(false);
  const [withSecrets, setWithSecrets] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const set = (p: Partial<Settings>) => app.setSettings({ ...s, ...p });
  const ok = (text: string) => setMsg({ tone: '', text });
  const bad = (text: string) => setMsg({ tone: 'bad', text });

  async function testKey() {
    setTesting(true);
    try {
      const r = await fetch(`${GUILD.apiBase}/zones?api_key=${encodeURIComponent(s.apiKey || GUILD.defaultApiKey)}`);
      if (r.ok) ok(`The key works${s.apiKey ? '' : ' (guild key)'}.`);
      else if (r.status === 429) bad('The key is fine but has used all its requests for this hour. Try again later, or use your own key.');
      else bad(`Warcraft Logs refused the key (${r.status}).`);
    } catch { bad("Couldn't reach Warcraft Logs. Check your internet connection."); } finally { setTesting(false); }
  }

  async function exportData() {
    const data = await exportAll();
    if (!withSecrets && data.settings) data.settings = { ...(data.settings as Settings), apiKey: '', webhook: '' };
    const blob = new Blob([JSON.stringify({ app: 'raid-log-analyser', exportedAt: new Date().toISOString(), data }, null, 1)], { type: 'application/json' });
    downloadBlob(blob, `raid-analyser-backup-${new Date().toISOString().slice(0, 10)}.json`);
    ok('Backup downloaded. Another officer can load it with Import.');
  }
  async function importData(f: File) {
    try {
      const j = JSON.parse(await f.text());
      if (j?.app !== 'raid-log-analyser' || typeof j.data !== 'object') throw new Error('not a backup');
      const incoming = j.data as Record<string, unknown>;
      // Keep this computer's own key and webhook unless the backup carries them.
      if (incoming.settings) { const is = incoming.settings as Settings; incoming.settings = { ...is, apiKey: is.apiKey || s.apiKey, webhook: is.webhook || s.webhook }; }
      // Merge history rather than replace it, so nothing analysed here is lost.
      const mine = await load<{ code: string; team: string }[]>('history', []);
      const theirs = (incoming.history as { code: string; team: string }[]) || [];
      incoming.history = [...mine.filter(h => !theirs.some(t => t.code === h.code && t.team === h.team)), ...theirs];
      await importAll(incoming);
      ok('Backup loaded. Reloading…');
      setTimeout(() => window.location.reload(), 600);
    } catch { bad("That file isn't a backup from this app."); }
  }

  if (!app.officer) return <div className="stack"><OfficerSignIn /></div>;
  return (
    <div className="stack">
      <OfficerLockCard />
      {msg.text && <p className={`notice ${msg.tone}`} role="status">{msg.text}</p>}
      <div className="grid two">
        <Card title="Warcraft Logs key" fold="settings:warcraft logs key" sub="Leave empty to use the guild key built into this file. The guild key allows 3,000 requests an hour and a free key 800, shared by everyone using it, and a full two-log night uses about 250. Officers who analyse often should use their own free key.">
          <div className="stack">
            <label className="field"><span>Your v1 API key</span>
              <input className="input" type="password" autoComplete="off" value={s.apiKey} placeholder="Using the guild key" onChange={e => set({ apiKey: e.target.value.trim() })} /></label>
            <div className="row"><button className="btn small" onClick={testKey} disabled={testing}>{testing ? 'Testing…' : 'Test key'}</button>
              <a className="small" href="https://www.warcraftlogs.com/profile" target="_blank" rel="noreferrer">Get a key: warcraftlogs.com › Settings › Web API</a></div>
            <p className="muted small" style={{ margin: 0 }}>Use the "V1 Client Key" from the bottom of the page. It's read-only and can only see public logs.</p>
          </div>
        </Card>

        <Card title="Teams" fold="settings:teams" sub="Labels for each link when the logs are from the same night. Links 3 and 4 are optional; leave them empty to use Log 3 and Log 4 (or Group 3 and 4 on a 10-man night).">
          <div className="row">
            {[0, 1, 2, 3].map(i => (
              <label key={i} className="field grow"><span>Link {i + 1}</span>
                <input className="input" value={s.teams[i] || ''} onChange={e => set({ teams: [0, 1, 2, 3].map(j => (j === i ? e.target.value : s.teams[j] || '')) })} placeholder={GUILD.teams[i] || `Log ${i + 1}`} /></label>
            ))}
          </div>
          <p className="muted small">The 40-man raid with both teams (Onyxia) is counted once, as "Both (40)".</p>
        </Card>

        <Card title="Warcraft Logs percentiles" fold="settings:warcraft logs percentiles" sub="Percentiles cost one extra request per player.">
          <div className="stack">
            {([['main', 'Main raid only (recommended)', 'One request per player, for the raid with the most pulls.'], ['all', 'Every raid in the logs', 'One request per player per raid. Uses more of the hourly limit.'], ['off', 'Off', 'Fastest. The percentile columns stay empty.']] as const).map(([v, l, d]) => (
              <label key={v} className="row" style={{ gap: 10, alignItems: 'flex-start', cursor: 'pointer' }}>
                <input type="radio" name="pct" checked={s.percentiles === v} onChange={() => set({ percentiles: v })} style={{ marginTop: 4 }} />
                <span><b>{l}</b><br /><span className="muted small">{d}</span></span>
              </label>
            ))}
          </div>
        </Card>

        <Card title="Discord webhook" fold="settings:discord webhook" sub="Optional. Lets the Discord post screen send the picture straight to a channel.">
          <div className="stack">
            <label className="field"><span>Webhook link</span>
              <input className="input" type="password" autoComplete="off" value={s.webhook} placeholder="https://discord.com/api/webhooks/…" onChange={e => set({ webhook: e.target.value.trim() })} aria-invalid={!!s.webhook && !WEBHOOK.test(s.webhook)} /></label>
            {s.webhook && !WEBHOOK.test(s.webhook) && <p className="notice bad small">That doesn't look like a Discord webhook link.</p>}
            <p className="muted small" style={{ margin: 0 }}>In Discord: channel settings › Integrations › Webhooks › New Webhook › Copy Webhook URL. Anyone with the link can post to that channel, so keep it to officers.</p>
          </div>
        </Card>

        <Card title="Avoidable damage" fold="settings:avoidable damage" sub="Officer ticks on the Bosses screen that mark an ability as avoidable or not.">
          <p className="muted small">{Object.values(s.avoid).reduce((n, b) => n + Object.keys(b).length, 0)} abilities ticked by hand.</p>
          <button className="btn small" onClick={() => { if (window.confirm('Clear every avoidable-damage tick and go back to the automatic rules?')) { set({ avoid: {} }); ok('Ticks cleared.'); } }}>Clear ticks</button>
        </Card>

        <Card title="Saved data" fold="settings:saved data" sub="Everything is kept in this browser on this computer: settings, roster, history and saved nights. Nothing is sent anywhere except Warcraft Logs (and Discord when you post).">
          <div className="stack">
            <div className="row">
              <button className="btn small" onClick={exportData}>Export backup</button>
              <button className="btn small" onClick={() => file.current?.click()}>Import backup</button>
              <input ref={file} type="file" accept="application/json,.json" hidden onChange={e => { const f = e.target.files?.[0]; if (f) importData(f); e.target.value = ''; }} />
            </div>
            <label className="row small" style={{ gap: 8 }}><input type="checkbox" checked={withSecrets} onChange={e => setWithSecrets(e.target.checked)} /> Include my API key and webhook in the backup</label>
            <p className="muted small" style={{ margin: 0 }}>Import adds the other officer's history to yours and replaces the roster and settings.</p>
            <hr className="sep" />
            <div className="row">
              <button className="btn small" onClick={async () => { await clearCache(); ok('Saved Warcraft Logs answers cleared. The next analysis fetches everything again.'); }}>Clear saved Warcraft Logs answers</button>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
