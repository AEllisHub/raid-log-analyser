import { useEffect } from 'react';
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
import { HealersTab } from './report/Healers';
import { CompareTab } from './report/Compare';
import { DiscordTab } from './report/Discord';
import { PlayerCard } from './report/PlayerCard';
import { shareFile } from '../../shared';
import { downloadBlob } from '../image';

export type ReportTab = 'overview' | 'talking' | 'players' | 'bosses' | 'pulls' | 'consumables' | 'buffs' | 'gear' | 'healers' | 'compare' | 'discord';
const TABS: { id: ReportTab; label: string }[] = [
  { id: 'overview', label: 'Overview' }, { id: 'talking', label: 'Talking points' }, { id: 'players', label: 'Players' },
  { id: 'bosses', label: 'Bosses' }, { id: 'pulls', label: 'Pulls & downtime' }, { id: 'consumables', label: 'Consumables' },
  { id: 'buffs', label: 'Buffs & debuffs' }, { id: 'gear', label: 'Gear' }, { id: 'healers', label: 'Healers' },
  { id: 'compare', label: 'Compare' }, { id: 'discord', label: 'Discord post' },
];

export interface Nav { tab: ReportTab; player?: string; boss?: string }

export function Report({ a, nav, go }: { a: Analysis; nav: Nav; go: (n: Nav) => void }) {
  useEffect(() => { window.scrollTo({ top: 0 }); }, [nav.tab, nav.boss]);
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
      <Tabs tabs={TABS} value={nav.tab} onChange={t => go({ tab: t })} />
      {nav.tab === 'overview' && <Overview a={a} openPlayer={openPlayer} openBoss={openBoss} go={t => go({ tab: t })} />}
      {nav.tab === 'talking' && <TalkingTab a={a} openPlayer={openPlayer} />}
      {nav.tab === 'players' && <PlayersTab a={a} openPlayer={openPlayer} />}
      {nav.tab === 'bosses' && <BossesTab a={a} boss={nav.boss} openBoss={b => go({ tab: 'bosses', boss: b })} openPlayer={openPlayer} />}
      {nav.tab === 'pulls' && <PullsTab a={a} openBoss={openBoss} />}
      {nav.tab === 'consumables' && <ConsumablesTab a={a} openPlayer={openPlayer} />}
      {nav.tab === 'buffs' && <BuffsTab a={a} openPlayer={openPlayer} />}
      {nav.tab === 'gear' && <GearTab a={a} openPlayer={openPlayer} />}
      {nav.tab === 'healers' && <HealersTab a={a} openPlayer={openPlayer} />}
      {nav.tab === 'compare' && <CompareTab a={a} openPlayer={openPlayer} />}
      {nav.tab === 'discord' && <DiscordTab a={a} />}
      {nav.player && <PlayerCard a={a} playerKey={nav.player} close={() => go({ ...nav, player: undefined })} openBoss={openBoss} />}
    </div>
  );
}
