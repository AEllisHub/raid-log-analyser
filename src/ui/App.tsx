import { useEffect, useState } from 'react';
import type { Analysis } from '../analysis/types';
import { GUILD } from '../config/guild';
import logo from '../assets/logo.webp';
import { SHARED } from '../shared';
import { HelpPage } from './pages/Help';
import { CompPage } from './pages/Comp';
import { HistoryPage } from './pages/History';
import { Home } from './pages/Home';
import { Report, TAB_IDS, type Nav, type ReportTab } from './pages/Report';
import { Safe } from './components/Safe';
import { RosterPage } from './pages/Roster';
import { SettingsPage } from './pages/Settings';
import { useApp } from './state';
import { OFFICER_TABS } from './officer';
import { countScreen, countVisitor } from './usage';
import { UsagePage } from './pages/Usage';
import { TrialsPage } from './pages/Trials';
import { ChangesPage } from './pages/Changes';
import { useNewVersion } from './update';

type Page = 'home' | 'comp' | 'report' | 'history' | 'roster' | 'trials' | 'settings' | 'usage' | 'changes' | 'help';
interface Route { page: Page; nav: Nav }

const PAGES: { id: Page; label: string }[] = [
  { id: 'home', label: 'Analyse' }, { id: 'comp', label: 'Raid comp' }, { id: 'report', label: 'Report' }, { id: 'history', label: 'History' },
  { id: 'roster', label: 'Roster' }, { id: 'trials', label: 'Trials' }, { id: 'settings', label: 'Settings' }, { id: 'usage', label: 'Usage' }, { id: 'changes', label: "What's new" }, { id: 'help', label: 'Help' },
];

/** The address bar remembers where you are, so the browser's Back button works (handy on phones). */
function parseHash(): Route {
  const [path, query = ''] = window.location.hash.replace(/^#\/?/, '').split('?');
  const [page, tab] = path.split('/');
  const q = new URLSearchParams(query);
  const p = (PAGES.some(x => x.id === page) ? page : 'home') as Page;
  return { page: p, nav: { tab: (TAB_IDS.includes(tab as ReportTab) ? tab : 'overview') as ReportTab, boss: q.get('boss') || undefined, player: q.get('p') || undefined, replay: q.get('replay') || undefined, follow: q.get('follow') || undefined } };
}
function toHash(r: Route) {
  if (r.page !== 'report') return `#/${r.page}`;
  const q = new URLSearchParams();
  if (r.nav.boss) q.set('boss', r.nav.boss);
  if (r.nav.player) q.set('p', r.nav.player);
  if (r.nav.replay) q.set('replay', r.nav.replay);
  if (r.nav.replay && r.nav.follow) q.set('follow', r.nav.follow);
  const qs = q.toString();
  return `#/report/${r.nav.tab}${qs ? `?${qs}` : ''}`;
}

export function App() {
  const app = useApp();
  const update = useNewVersion();
  // A shared night opens straight on its report.
  const [route, setRoute] = useState<Route>(() => (SHARED && !window.location.hash ? { page: 'report', nav: { tab: 'overview' } } : parseHash()));
  useEffect(() => {
    const on = () => setRoute(parseHash());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const go = (r: Route) => { const h = toHash(r); if (h !== window.location.hash) window.location.hash = h; else setRoute(r); };
  const open = (a: Analysis) => { app.setAnalysis(a); go({ page: 'report', nav: { tab: 'overview' } }); };
  const page: Page = (route.page === 'report' && !app.analysis) || ((route.page === 'roster' || route.page === 'comp' || route.page === 'usage' || route.page === 'trials') && !app.officer) ? 'home' : route.page;
  const nav: Nav = !app.officer && OFFICER_TABS.includes(route.nav.tab) ? { tab: 'overview' } : route.nav;
  const screen = page !== 'report' ? page : `report/${nav.replay ? 'replay' : nav.player ? 'card' : nav.boss ? 'boss' : nav.tab}`;
  useEffect(() => { countScreen(screen); }, [screen]);
  // Wait a moment so the saved officer unlock and "Which one is you?" have loaded before anything is counted.
  useEffect(() => {
    const t = window.setTimeout(() => countVisitor(app.officer, app.settings.me || ''), 4000);
    return () => window.clearTimeout(t);
  }, [app.officer, app.settings.me]);
  useEffect(() => {
    const a = app.analysis;
    document.title = page === 'report' && a ? `${a.reports[0]?.date || ''} · ${GUILD.name} raid analyser` : `${GUILD.name} raid analyser`;
  }, [page, app.analysis]);

  return (
    <>
      <a href="#main" className="skip">Skip to content</a>
      <header className="topbar">
        <div className="topbar-inner">
          <a className="brand" href="#/home"><img className="mark" src={logo} alt="" width={36} height={36} /><span>{GUILD.name} <b>Raid Analyser</b></span></a>
          <nav className="nav" aria-label="Main">
            {PAGES.filter(p => (p.id !== 'report' || app.analysis) && (app.officer || (p.id !== 'roster' && p.id !== 'settings' && p.id !== 'comp' && p.id !== 'usage' && p.id !== 'trials')) && (p.id !== 'usage' || GUILD.usageCode)).map(p => (
              <button key={p.id} aria-current={page === p.id ? 'page' : undefined} onClick={() => go({ page: p.id, nav: p.id === 'report' ? { tab: route.nav.tab || 'overview' } : route.nav })}>{p.label}</button>
            ))}
          </nav>
        </div>
      </header>
      <main id="main">
        {update.stale && <p className="notice no-print" role="status" style={{ marginTop: 0 }}><b>A newer version of the analyser is out.</b> <button className="btn small primary" onClick={update.reload}>Load it</button></p>}
        {SHARED && page === 'report' && <p className="notice small no-print" style={{ marginTop: 0 }}>A shared copy of this night, saved {new Date(SHARED.createdAt).toLocaleDateString('en-GB', { dateStyle: 'medium' })}. Everything is built into this file, so it works offline.</p>}
        {!app.ready ? <p className="muted">Loading…</p> : (
          <Safe label="This page" resetKey={page}>
            {page === 'home' && <Home open={open} />}
            {page === 'report' && app.analysis && <Report a={app.analysis} nav={nav} go={nav => go({ page: 'report', nav })} />}
            {page === 'comp' && <CompPage />}
            {page === 'history' && <HistoryPage />}
            {page === 'roster' && <RosterPage />}
            {page === 'settings' && <SettingsPage />}
            {page === 'usage' && <UsagePage />}
            {page === 'trials' && <TrialsPage />}
            {page === 'changes' && <ChangesPage />}
            {page === 'help' && <HelpPage />}
          </Safe>
        )}
      </main>
      <footer className="foot muted small">All data from Warcraft Logs (forever.warcraftlogs.com). Saved only in this browser. Not affiliated with Warcraft Logs or Blizzard.{!app.officer && <> <a href="#/settings">Officer sign-in</a>.</>}{location.protocol === 'file:' && <> Latest version: <a href={GUILD.siteUrl} target="_blank" rel="noreferrer">{GUILD.siteUrl.replace(/^https:\/\//, '').replace(/\/$/, '')}</a></>}</footer>
    </>
  );
}
