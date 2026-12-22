/** Helpers for picking the right logs: the guild's recent reports, and a one-line summary of what a pasted log contains. */
import { useEffect, useState } from 'react';
import { Wcl } from '../../api/wcl';
import type { FightList } from '../../api/fetchReport';
import { MIN_RAID_SIZE } from '../../config/game';
import { GUILD } from '../../config/guild';
import { load, save } from '../../store/db';
import { useApp } from '../state';

interface GuildReport { id: string; title: string; owner: string; start: number; end: number; zone: number }

const client = (apiKey: string) => new Wcl({ apiBase: GUILD.apiBase, apiKey: apiKey || GUILD.defaultApiKey, concurrency: 2 });
const day = (ms: number) => new Date(ms).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: GUILD.timeZone });
const time = (ms: number) => new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: GUILD.timeZone });

const previews = new Map<string, Promise<FightList>>();
/** What a log contains, e.g. "20-man: 17 pulls, 9 kills · 40-man: 1 pull, 1 kill". */
export function describe(fj: FightList): string {
  const bySize: Record<number, { pulls: number; kills: number }> = {};
  fj.fights.forEach(f => { if (f.boss && (f.size || 0) >= MIN_RAID_SIZE) { const s = (bySize[f.size!] = bySize[f.size!] || { pulls: 0, kills: 0 }); s.pulls++; if (f.kill) s.kills++; } });
  const parts = Object.keys(bySize).map(Number).sort((a, b) => a - b).map(s => `${s}-man: ${bySize[s].pulls} pull${bySize[s].pulls === 1 ? '' : 's'}, ${bySize[s].kills} kill${bySize[s].kills === 1 ? '' : 's'}`);
  return parts.length ? parts.join(' · ') : 'no raid boss pulls';
}

/** One line under a link box saying whose log it is and what is in it, so a wrong link is obvious before analysing. */
export function LogPreview({ code }: { code: string | null }) {
  const app = useApp();
  const [state, setState] = useState<{ code: string; fj?: FightList; err?: string } | null>(null);
  useEffect(() => {
    if (!code) { setState(null); return; }
    let live = true;
    const t = setTimeout(() => {
      if (!previews.has(code)) previews.set(code, client(app.settings.apiKey).get<FightList>(`report/fights/${code}`, {}, false));
      previews.get(code)!.then(fj => { if (live) setState({ code, fj }); }, e => { previews.delete(code); if (live) setState({ code, err: e?.message || String(e) }); });
    }, 500);
    return () => { live = false; clearTimeout(t); };
  }, [code, app.settings.apiKey]);
  if (!code || !state || state.code !== code) return null;
  if (state.err) return <p className="small muted" style={{ margin: '4px 0 0' }}>Couldn't read this log: {state.err}</p>;
  const fj = state.fj!;
  const text = describe(fj);
  const only40 = /^40-man/.test(text) && !text.includes('·');
  return (
    <p className="small" style={{ margin: '4px 0 0', color: only40 || text.startsWith('no ') ? 'var(--warn)' : 'var(--muted)' }}>
      "{fj.title}" by {fj.owner} · {day(fj.start)} {time(fj.start)} · {text}
      {only40 ? ' · This log is only the 40-man. The team\'s 20-man is in a different log.' : ''}
    </p>
  );
}

/** The guild's latest reports on Warcraft Logs, grouped by night, with buttons to use one as log 1 or 2. */
export function GuildLogs({ pick, picked, slots = 2 }: { pick: (slot: number, code: string) => void; picked: (string | null)[]; slots?: number }) {
  const app = useApp();
  const [list, setList] = useState<GuildReport[] | null>(null);
  const [zones, setZones] = useState<Record<number, string>>({});
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [asOf, setAsOf] = useState(0);
  const g = GUILD.wclGuild;
  async function loadList() {
    setBusy(true); setErr('');
    // The list is kept for ten minutes so opening it again costs nothing, and the last copy is shown if Warcraft Logs says no.
    const kept = await load<{ at: number; list: GuildReport[]; zones: Record<number, string> } | null>('guildLogs', null);
    const show = (k: NonNullable<typeof kept>) => { setZones(k.zones); setList(k.list); setAsOf(k.at); };
    if (kept && Date.now() - kept.at < 10 * 60e3) { show(kept); setBusy(false); return; }
    try {
      const wcl = client(app.settings.apiKey);
      const [reports, zs] = await Promise.all([
        wcl.get<GuildReport[]>(`reports/guild/${encodeURIComponent(g.name)}/${encodeURIComponent(g.server)}/${encodeURIComponent(g.region)}`, { start: Date.now() - 21 * 86400e3 }, false),
        kept && Object.keys(kept.zones).length ? Promise.resolve(null) : wcl.get<{ id: number; name: string }[]>('zones', {}, false).catch(() => []),
      ]);
      const zn: Record<number, string> = zs ? {} : kept!.zones;
      (zs || []).forEach(z => { zn[z.id] = z.name; });
      const fresh = { at: Date.now(), list: [...(reports || [])].sort((a, b) => b.start - a.start), zones: zn };
      save('guildLogs', fresh); show(fresh);
    } catch (e: any) {
      if (kept) { show(kept); setErr(`Couldn't refresh the list, so this is the one from ${day(kept.at)} ${time(kept.at)}. ${e?.message || e}`); }
      else setErr(e?.message || String(e));
    } finally { setBusy(false); }
  }
  if (!list) {
    return (
      <div className="row">
        <button className="btn small" type="button" disabled={busy} onClick={loadList}>{busy ? 'Loading…' : 'Pick from recent guild logs'}</button>
        <span className="muted small">Lists {g.name}'s logs from the last three weeks, so nobody has to hunt for links.</span>
        {err && <span className="small" style={{ color: 'var(--bad)' }}>{err}</span>}
      </div>
    );
  }
  const nights: Record<string, GuildReport[]> = {};
  list.forEach(r => { (nights[day(r.start)] = nights[day(r.start)] || []).push(r); });
  return (
    <div className="stack" style={{ gap: 6 }}>
      {err && <p className="small" role="status" style={{ margin: 0, color: 'var(--warn)' }}>{err}</p>}
      <p className="muted small" style={{ margin: 0 }}>Recent {g.name} logs{asOf ? `, as of ${time(asOf)}` : ''}. A raid night usually needs one log per team; a log named after its main zone can still hold the whole night.</p>
      <div style={{ maxHeight: 320, overflowY: 'auto', border: '1px solid var(--border)', borderRadius: 8, padding: '4px 10px' }}>
        {Object.entries(nights).map(([d, rs]) => (
          <div key={d} style={{ padding: '6px 0', borderBottom: '1px solid #26262b' }}>
            <div className="small" style={{ fontWeight: 700 }}>{d}</div>
            {rs.map(r => (
              <div key={r.id} className="row" style={{ justifyContent: 'space-between', gap: 8, padding: '3px 0' }}>
                <span className="small">{time(r.start)} · <b>{r.title}</b> <span className="muted">by {r.owner} · {r.end - r.start < 60e3 ? 'empty or still uploading' : `${zones[r.zone] || 'zone not set'} · ${Math.round((r.end - r.start) / 60e3)} min`}</span></span>
                <span className="row" style={{ gap: 6 }}>
                  {[0, 1, 2, 3].slice(0, slots).map(s => <button key={s} type="button" className={`btn small ${picked[s] === r.id ? 'primary' : ''}`} onClick={() => pick(s, r.id)}>Log {s + 1}</button>)}
                </span>
              </div>
            ))}
          </div>
        ))}
        {!list.length && <p className="muted small">No logs in the last three weeks.</p>}
      </div>
    </div>
  );
}

/** Lets anyone (raiders included) use their own free Warcraft Logs key, so the shared guild key's hourly limit isn't theirs to hit. */
export function OwnKey() {
  const app = useApp();
  const has = !!app.settings.apiKey;
  return (
    <details className="small">
      <summary style={{ cursor: 'pointer' }}>{has ? 'Using your own Warcraft Logs key' : 'Use your own key (if the shared one has hit its hourly limit)'}</summary>
      <div className="stack" style={{ gap: 6, marginTop: 8, maxWidth: 520 }}>
        <span className="muted">Everyone shares one guild key, which allows 3,000 requests an hour (a full night uses about 250). A free key of your own gives you 800 more. Get it at <a href="https://www.warcraftlogs.com/profile" target="_blank" rel="noreferrer">warcraftlogs.com › Settings › Web API</a>: copy the "V1 Client Key" at the bottom of the page. It is read-only and stays in this browser.</span>
        <input className="input" type="password" autoComplete="off" aria-label="Your Warcraft Logs v1 key" placeholder="Paste your V1 Client Key (leave empty for the guild key)" value={app.settings.apiKey} onChange={e => app.setSettings({ ...app.settings, apiKey: e.target.value.trim() })} />
      </div>
    </details>
  );
}
