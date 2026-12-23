import { useEffect, useState } from 'react';
import type { Analysis } from '../../analysis/types';
import { GUILD } from '../../config/guild';
import { Tabs, TeamTag } from '../components/ui';
import { Overview } from './report/Overview';
import { TalkingTab } from './report/Talking';
import { PlayersTab } from './report/Players';
import { BossesTab } from './report/Bosses';
import { PullsTab } from './report/Pulls';
import { ConsumablesTab } from './report/Consumables';
import { BuffsTab } from './report/Buffs';
import { GearTab } from './report/Gear';
import { LootTab } from './report/Loot';
import { HealersTab } from './report/Healers';
import { CompareTab } from './report/Compare';
import { DiscordTab } from './report/Discord';
import { RotationTab } from './report/Rotation';
import { PlayerCard } from './report/PlayerCard';
import { ReplayPage } from './report/Replay';
import { SHARED, shareFile } from '../../shared';
import { useApp } from '../state';
import { analyseAndStore } from '../run';
import { downloadBlob } from '../image';
import { OFFICER_TABS } from '../officer';
import { Safe } from '../components/Safe';

export type ReportTab = 'overview' | 'talking' | 'players' | 'bosses' | 'pulls' | 'consumables' | 'buffs' | 'rotation' | 'gear' | 'loot' | 'healers' | 'compare' | 'discord';
const TABS: { id: ReportTab; label: string }[] = [
  { id: 'overview', label: 'Overview' }, { id: 'talking', label: 'Talking points' }, { id: 'players', label: 'Players' },
  { id: 'bosses', label: 'Bosses' }, { id: 'pulls', label: 'Pulls & downtime' }, { id: 'consumables', label: 'Consumables' },
  { id: 'buffs', label: 'Buffs & debuffs' }, { id: 'rotation', label: 'Rotation' }, { id: 'gear', label: 'Gear' }, { id: 'loot', label: 'Loot' }, { id: 'healers', label: 'Healers' },
  { id: 'compare', label: 'Compare' }, { id: 'discord', label: 'Discord post' },
];

export const TAB_IDS = TABS.map(t => t.id);

export interface Nav { tab: ReportTab; player?: string; boss?: string; /** Pull key being replayed, and the player to follow in it. */ replay?: string; follow?: string }

export function Report({ a, nav, go }: { a: Analysis; nav: Nav; go: (n: Nav) => void }) {
  useEffect(() => { window.scrollTo({ top: 0 }); }, [nav.tab, nav.boss, nav.replay]);
  const { officer } = useApp();
  const openPlayer = (key: string) => go({ ...nav, player: key });
  const openBoss = (boss: string) => go({ tab: 'bosses', boss });
  const openReplay = (pullKey: string, follow?: string) => go({ tab: nav.tab, boss: nav.boss, replay: pullKey, follow });
  return (
    <div>
      <div className="row" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
        <div className="row" style={{ gap: 10 }}>
          <h1>{a.mode === 'teams' ? `Raid night · ${a.reports[0].date}` : a.reports.map(r => r.label).join(' vs ')}</h1>
          {a.reports.map(r => (
            <a key={r.code} href={`${GUILD.siteBase}/reports/${r.code}`} target="_blank" rel="noreferrer" title={`${r.title} by ${r.owner}: open on Warcraft Logs`} style={{ textDecoration: 'none' }}>
              <TeamTag team={r.label} index={r.index} />
            </a>
          ))}
        </div>
        <div className="row" style={{ gap: 10 }}>
          <MyCard a={a} open={openPlayer} />
          <span className="muted small">Analysed {new Date(a.createdAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}</span>
          <button className="btn small no-print" title="Saves this night as one file anyone can open with a double-click, without a key" onClick={() => downloadBlob(shareFile(a), `raid-night-${a.reports[0]?.date || 'report'}.html`)}>Share as a file</button>
          <button className="btn small no-print" onClick={() => window.print()}>Print</button>
        </div>
      </div>
      {(a.notes || []).map((n, i) => <p key={i} className="notice small no-print" role="status">{n}</p>)}
      <PercentileStatus a={a} />
      <Tabs tabs={officer ? TABS : TABS.filter(t => !OFFICER_TABS.includes(t.id))} value={nav.tab} onChange={t => go({ tab: t })} />
      {nav.replay && <Safe label="The replay" resetKey={nav.replay}><ReplayPage a={a} pullKey={nav.replay} select={nav.follow} close={() => go({ tab: nav.tab, boss: nav.boss })} open={k => go({ ...nav, player: undefined, replay: k })} openPlayer={openPlayer} /></Safe>}
      {!nav.replay && <Safe label="This tab" resetKey={`${nav.tab}|${nav.boss || ''}`}>
        {nav.tab === 'overview' && <Overview a={a} openPlayer={openPlayer} openBoss={openBoss} go={t => go({ tab: t })} />}
        {nav.tab === 'talking' && <TalkingTab a={a} openPlayer={openPlayer} />}
        {nav.tab === 'players' && <PlayersTab a={a} openPlayer={openPlayer} />}
        {nav.tab === 'bosses' && <BossesTab a={a} boss={nav.boss} openBoss={b => go({ tab: 'bosses', boss: b })} openPlayer={openPlayer} openReplay={openReplay} />}
        {nav.tab === 'pulls' && <PullsTab a={a} openBoss={openBoss} openReplay={openReplay} />}
        {nav.tab === 'consumables' && <ConsumablesTab a={a} openPlayer={openPlayer} />}
        {nav.tab === 'buffs' && <BuffsTab a={a} boss={nav.boss} pickBoss={b => go({ tab: 'buffs', boss: b })} openPlayer={openPlayer} />}
        {nav.tab === 'rotation' && <RotationTab a={a} openPlayer={openPlayer} />}
        {nav.tab === 'gear' && <GearTab a={a} openPlayer={openPlayer} />}
        {nav.tab === 'loot' && <LootTab a={a} openPlayer={openPlayer} />}
        {nav.tab === 'healers' && <HealersTab a={a} openPlayer={openPlayer} />}
        {nav.tab === 'compare' && <CompareTab a={a} openPlayer={openPlayer} />}
        {nav.tab === 'discord' && <DiscordTab a={a} />}
      </Safe>}
      {nav.player && <Safe label="This report card" resetKey={nav.player}><PlayerCard a={a} playerKey={nav.player} close={() => go({ ...nav, player: undefined })} openBoss={openBoss} openReplay={openReplay} /></Safe>}
    </div>
  );
}

/** Warcraft Logs percentiles have a small hourly allowance, so a night can come back with some missing. */
function PercentileStatus({ a }: { a: Analysis }) {
  const app = useApp();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const st = a.pctStatus;
  if (!st || st.done >= st.wanted) return null;
  async function fill() {
    setBusy(true); setMsg('');
    try {
      const b = await analyseAndStore(app, a.reports.map(r => ({ code: r.code, label: r.label })), p => setMsg(p.step));
      app.setAnalysis(b);
      setMsg(b.pctStatus && b.pctStatus.done < b.pctStatus.wanted ? 'Warcraft Logs is still saying no. Try again in a while.' : '');
    } catch (e: any) { setMsg(e?.message || String(e)); } finally { setBusy(false); }
  }
  return (
    <p className="notice small no-print" role="status">
      <b>Warcraft Logs percentiles: {st.done} of {st.wanted} players loaded.</b> Warcraft Logs only allows a small number of percentile look-ups an hour, so the rest come in later. Everything else is saved, so filling them in only asks for the missing ones.{' '}
      {!SHARED && <button className="btn small primary" disabled={busy} onClick={fill}>{busy ? 'Working…' : 'Fill in percentiles'}</button>}
      {msg && <span className="muted"> {msg}</span>}
    </p>
  );
}

/** "Which one is you?" Remembered in this browser, so a raider is one click from their own report card on every night. */
function MyCard({ a, open }: { a: Analysis; open: (key: string) => void }) {
  const app = useApp();
  const me = app.settings.me || '';
  const members = [...new Set(a.players.map(p => p.member))].sort((x, y) => x.localeCompare(y));
  const mine = a.players.filter(p => p.member === me);
  return (
    <span className="row no-print" style={{ gap: 6 }}>
      {mine.length > 0 && <button className="btn small primary" onClick={() => open(mine[0].key)}>My report card</button>}
      <label className="row small muted" style={{ gap: 6 }}>{me ? (mine.length ? '' : `${me} wasn't in this night ·`) : 'Which one is you?'}
        <select className="input small" aria-label="Pick your character to get a shortcut to your report card" value={mine.length ? me : ''} onChange={e => { app.setSettings({ ...app.settings, me: e.target.value }); if (e.target.value) { const p = a.players.find(x => x.member === e.target.value); if (p) open(p.key); } }}>
          <option value="">{me && mine.length ? 'Not me' : 'Pick your name'}</option>
          {members.map(m => <option key={m} value={m}>{m}</option>)}
        </select>
      </label>
    </span>
  );
}
