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
import { SHARED, shareFile } from '../../shared';
import { useApp } from '../state';
import { analyseAndStore } from '../run';
import { downloadBlob } from '../image';
import { OFFICER_TABS } from '../officer';

export type ReportTab = 'overview' | 'talking' | 'players' | 'bosses' | 'pulls' | 'consumables' | 'buffs' | 'rotation' | 'gear' | 'loot' | 'healers' | 'compare' | 'discord';
const TABS: { id: ReportTab; label: string }[] = [
  { id: 'overview', label: 'Overview' }, { id: 'talking', label: 'Talking points' }, { id: 'players', label: 'Players' },
  { id: 'bosses', label: 'Bosses' }, { id: 'pulls', label: 'Pulls & downtime' }, { id: 'consumables', label: 'Consumables' },
  { id: 'buffs', label: 'Buffs & debuffs' }, { id: 'rotation', label: 'Rotation' }, { id: 'gear', label: 'Gear' }, { id: 'loot', label: 'Loot' }, { id: 'healers', label: 'Healers' },
  { id: 'compare', label: 'Compare' }, { id: 'discord', label: 'Discord post' },
];

export interface Nav { tab: ReportTab; player?: string; boss?: string }

export function Report({ a, nav, go }: { a: Analysis; nav: Nav; go: (n: Nav) => void }) {
  useEffect(() => { window.scrollTo({ top: 0 }); }, [nav.tab, nav.boss]);
  const { officer } = useApp();
  const openPlayer = (key: string) => go({ ...nav, player: key });
  const openBoss = (boss: string) => go({ tab: 'bosses', boss });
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
          <span className="muted small">Analysed {new Date(a.createdAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}</span>
          <button className="btn small no-print" title="Saves this night as one file anyone can open with a double-click, without a key" onClick={() => downloadBlob(shareFile(a), `raid-night-${a.reports[0]?.date || 'report'}.html`)}>Share as a file</button>
          <button className="btn small no-print" onClick={() => window.print()}>Print</button>
        </div>
      </div>
      {(a.notes || []).map((n, i) => <p key={i} className="notice small no-print" role="status">{n}</p>)}
      <PercentileStatus a={a} />
      <Tabs tabs={officer ? TABS : TABS.filter(t => !OFFICER_TABS.includes(t.id))} value={nav.tab} onChange={t => go({ tab: t })} />
      {nav.tab === 'overview' && <Overview a={a} openPlayer={openPlayer} openBoss={openBoss} go={t => go({ tab: t })} />}
      {nav.tab === 'talking' && <TalkingTab a={a} openPlayer={openPlayer} />}
      {nav.tab === 'players' && <PlayersTab a={a} openPlayer={openPlayer} />}
      {nav.tab === 'bosses' && <BossesTab a={a} boss={nav.boss} openBoss={b => go({ tab: 'bosses', boss: b })} openPlayer={openPlayer} />}
      {nav.tab === 'pulls' && <PullsTab a={a} openBoss={openBoss} />}
      {nav.tab === 'consumables' && <ConsumablesTab a={a} openPlayer={openPlayer} />}
      {nav.tab === 'buffs' && <BuffsTab a={a} openPlayer={openPlayer} />}
      {nav.tab === 'rotation' && <RotationTab a={a} openPlayer={openPlayer} />}
      {nav.tab === 'gear' && <GearTab a={a} openPlayer={openPlayer} />}
      {nav.tab === 'loot' && <LootTab a={a} openPlayer={openPlayer} />}
      {nav.tab === 'healers' && <HealersTab a={a} openPlayer={openPlayer} />}
      {nav.tab === 'compare' && <CompareTab a={a} openPlayer={openPlayer} />}
      {nav.tab === 'discord' && <DiscordTab a={a} />}
      {nav.player && <PlayerCard a={a} playerKey={nav.player} close={() => go({ ...nav, player: undefined })} openBoss={openBoss} />}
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
