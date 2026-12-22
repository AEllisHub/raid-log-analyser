import { useEffect, useMemo, useRef, useState } from 'react';
import logo from '../../../assets/logo.webp';
import { discordPost, discordText, type DiscordPost, type Shout } from '../../../analysis/discord';
import type { Analysis } from '../../../analysis/types';
import { plural } from '../../../analysis/util';
import { CLASS_COLOUR } from '../../../config/game';
import { GUILD } from '../../../config/guild';
import { load, save } from '../../../store/db';
import { Card } from '../../components/ui';
import { useDerived } from '../../derive';
import { copyPng, copyText, downloadBlob, nodeToPng } from '../../image';
import { useApp } from '../../state';

const analysisId = (a: Analysis) => a.reports.map(r => r.code).join('+');

/** Pill colours on the graphic: the guild's brand shades, with readable ink on each. */
function pill(team: string, index: number) {
  const bg = GUILD.teamBrand[team] || (team === 'Both (40)' ? GUILD.accent : index === 0 ? GUILD.teamBrand.Blind : index === 1 ? GUILD.teamBrand.Behind : index === 2 ? '#1F6F66' : index === 3 ? '#2F5F8F' : '#555');
  const dark = ['#DD7E6B', GUILD.accent.toUpperCase()].includes(bg.toUpperCase());
  return { background: bg, color: dark ? '#1a1a1a' : '#ffffff' };
}

export function DiscordTab({ a }: { a: Analysis }) {
  const { settings } = useApp();
  const d = useDerived(a);
  const generated = useMemo(() => discordPost(a, settings.avoid, d.previousPerf), [a, settings.avoid, d.previousPerf]);
  const id = analysisId(a);
  const [post, setPostS] = useState<DiscordPost>(generated);
  const [layout, setLayout] = useState<'all' | 'shouts'>('all');
  const [msg, setMsg] = useState<{ tone: 'good' | 'bad' | ''; text: string }>({ tone: '', text: '' });
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => { load<DiscordPost | null>('discord:' + id, null).then(p => setPostS(p || generated)); }, [id, generated]);
  const setPost = (p: DiscordPost) => { setPostS(p); save('discord:' + id, p); };
  const reset = () => { setPostS(generated); save('discord:' + id, null); setMsg({ tone: '', text: 'Back to the lines worked out from the logs.' }); };

  const teams = a.reports.map((r, i) => ({ label: r.label, index: i }));
  if (a.mode === 'teams' && a.sections.some(s => s.team === 'Both (40)')) teams.push({ label: 'Both (40)', index: 9 });
  const summary = teams.map(t => {
    const secs = a.sections.filter(s => s.team === t.label);
    const pulls = a.pulls.filter(p => p.team === t.label);
    const bosses = new Set(pulls.map(p => p.boss));
    const killed = new Set(pulls.filter(p => p.kill).map(p => p.boss));
    const down = secs.find(s => s.size < 40)?.downtimePct;
    return { ...t, text: `${killed.size}/${bosses.size} ${bosses.size === 1 ? 'boss' : 'bosses'} · ${plural(pulls.length, 'pull')}${down !== undefined ? ` · ${Math.round(100 * down)}% downtime` : ''}` };
  }).filter(t => t.text && !t.text.startsWith('0/0'));

  const clsOf = (member: string, team: string) => {
    const p = a.players.find(x => x.member === member && x.team === team) || a.players.find(x => x.member === member);
    return p ? p.cls : '';
  };
  const text = layout === 'all' ? `**${GUILD.name} · ${post.subtitle}**` : `**${GUILD.name} · ${post.subtitle}**\n\n${discordText(post)}`;
  const fileName = `shout-outs-${a.reports[0]?.date || 'raid'}.png`;

  async function picture() {
    if (!ref.current) throw new Error('nothing to draw');
    return nodeToPng(ref.current, '#202020');
  }
  const run = async (f: () => Promise<string>) => {
    setBusy(true); setMsg({ tone: '', text: '' });
    try { setMsg({ tone: 'good', text: await f() }); } catch (e: any) { setMsg({ tone: 'bad', text: e?.message || String(e) }); } finally { setBusy(false); }
  };
  const download = () => run(async () => { downloadBlob(await picture(), fileName); return `Saved ${fileName}.`; });
  const copyImage = () => run(async () => {
    const ok = await copyPng(await picture());
    if (!ok) throw new Error("This browser won't copy pictures. Use Download picture and drag it into Discord.");
    return 'Picture copied. Paste it into Discord with Ctrl+V.';
  });
  const copyMsg = () => run(async () => { await copyText(layout === 'all' ? discordText(post) : text); return 'Text copied.'; });
  const postHook = () => run(async () => {
    if (!settings.webhook) throw new Error('Add a Discord webhook in Settings first.');
    const fd = new FormData();
    const content = text.length > 1990 ? text.slice(0, 1985) + '…' : text;
    fd.append('payload_json', JSON.stringify({ content, allowed_mentions: { parse: [] }, attachments: [{ id: 0, filename: fileName }] }));
    fd.append('files[0]', await picture(), fileName);
    const r = await fetch(settings.webhook, { method: 'POST', body: fd });
    if (!r.ok) throw new Error(`Discord said no (${r.status}). Check the webhook link in Settings.`);
    return 'Posted to Discord.';
  });

  const editShout = (i: number, s: Partial<Shout>) => setPost({ ...post, shouts: post.shouts.map((x, j) => (j === i ? { ...x, ...s } : x)) });
  const memberList = [...new Set(a.players.map(p => p.member))].sort();

  return (
    <div className="stack">
      <Card title="Discord post" sub="A picture of the shout-outs, successes and improvements, worked out from the logs. Edit any line below, then copy, download or post it."
        actions={<>
          <button className="btn small" onClick={copyImage} disabled={busy}>Copy picture</button>
          <button className="btn small" onClick={download} disabled={busy}>Download picture</button>
          <button className="btn small" onClick={copyMsg} disabled={busy}>Copy text</button>
          <button className="btn small primary" onClick={postHook} disabled={busy || !settings.webhook} title={settings.webhook ? 'Sends the picture and text through the webhook in Settings' : 'Add a webhook in Settings first'}>Post to Discord</button>
        </>}>
        <div className="row small" style={{ marginBottom: 10 }}>
          <span className="muted">Picture shows:</span>
          <button className={`btn small ${layout === 'all' ? 'primary' : ''}`} onClick={() => setLayout('all')}>Shout outs and takeaways</button>
          <button className={`btn small ${layout === 'shouts' ? 'primary' : ''}`} onClick={() => setLayout('shouts')}>Shout outs only (takeaways as text)</button>
          {!settings.webhook && <span className="faint">To post straight to a channel, add a webhook in Settings.</span>}
        </div>
        {msg.text && <p className={`notice small ${msg.tone === 'bad' ? 'bad' : ''}`} role="status">{msg.text}</p>}
        <div className="dc-scroll">
          <div ref={ref} className="dc">
            <div className="dc-head">
              <img className="dc-mark" src={logo} alt="" />
              <div>
                <div className="dc-title">{post.title}</div>
                <div className="dc-sub">{post.subtitle}</div>
              </div>
            </div>
            {summary.length > 0 && (
              <div className="dc-teams">
                {summary.map(t => <span key={t.label} className="dc-pill" style={pill(t.label, t.index)}><b>{t.label}</b> {t.text}</span>)}
              </div>
            )}
            <div className="dc-section">★ Shout outs</div>
            <div className="dc-shouts">
              {post.shouts.map((s, i) => {
                const ti = teams.find(t => t.label === s.team)?.index ?? 0;
                return (
                  <div key={i} className="dc-shout" style={{ borderLeftColor: pill(s.team, ti).background }}>
                    <div className="dc-name"><span style={{ color: CLASS_COLOUR[clsOf(s.member, s.team)] || '#fff' }}>{s.member}</span>
                      {s.team && <span className="dc-pill small" style={pill(s.team, ti)}>{s.team}</span>}</div>
                    <div className="dc-reason">{s.reason}</div>
                  </div>
                );
              })}
            </div>
            {layout === 'all' && (
              <div className="dc-two">
                <div>
                  <div className="dc-section good">✓ Key takeaways</div>
                  <ul>{post.key.map((k, i) => <li key={i}>{k}</li>)}</ul>
                </div>
                <div>
                  <div className="dc-section improve">▲ Improvements for next week</div>
                  <ul>{post.improve.map((k, i) => <li key={i}>{k}</li>)}</ul>
                </div>
              </div>
            )}
            <div className="dc-foot">From the Warcraft Logs reports {a.reports.map(r => r.code).join(' · ')}</div>
          </div>
        </div>
      </Card>

      <div className="grid two">
        <Card title="Edit shout outs" sub="Shout outs name players. Keep each reason to one line." actions={<button className="btn small" onClick={reset}>Reset from logs</button>}>
          <div className="stack">
            {post.shouts.map((s, i) => (
              <div key={i} className="row" style={{ alignItems: 'flex-start', gap: 8 }}>
                <select className="input" style={{ width: 150 }} value={s.member} onChange={e => editShout(i, { member: e.target.value, team: a.players.find(p => p.member === e.target.value)?.team || s.team })} aria-label="Player">
                  {!memberList.includes(s.member) && <option>{s.member}</option>}
                  {memberList.map(m => <option key={m}>{m}</option>)}
                </select>
                <select className="input" style={{ width: 120 }} value={s.team} onChange={e => editShout(i, { team: e.target.value })} aria-label="Team">
                  {teams.map(t => <option key={t.label}>{t.label}</option>)}
                </select>
                <textarea className="input grow" rows={2} style={{ minWidth: 200, flexBasis: 260 }} value={s.reason} onChange={e => editShout(i, { reason: e.target.value })} aria-label="Reason" />
                <button className="btn small" onClick={() => setPost({ ...post, shouts: post.shouts.filter((_, j) => j !== i) })} aria-label={`Remove ${s.member}`}>✕</button>
              </div>
            ))}
            <div><button className="btn small" disabled={post.shouts.length >= 8} onClick={() => setPost({ ...post, shouts: [...post.shouts, { member: memberList[0] || '', team: teams[0]?.label || '', reason: '' }] })}>+ Add a shout out</button></div>
          </div>
        </Card>
        <Card title="Edit takeaways" sub="One line each. These never name a player.">
          <div className="stack">
            <label className="field"><span>Title</span><input className="input" value={post.subtitle} onChange={e => setPost({ ...post, subtitle: e.target.value })} /></label>
            <label className="field"><span>Key takeaways (successes)</span>
              <textarea className="input" rows={6} value={post.key.join('\n')} onChange={e => setPost({ ...post, key: e.target.value.split('\n') })} /></label>
            <label className="field"><span>Improvements</span>
              <textarea className="input" rows={6} value={post.improve.join('\n')} onChange={e => setPost({ ...post, improve: e.target.value.split('\n') })} /></label>
          </div>
        </Card>
      </div>
    </div>
  );
}
