import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { AvoidOverrides } from '../analysis/avoidable';
import type { HistoryEntry } from '../analysis/history';
import type { Analysis, Roster } from '../analysis/types';
import { applyWindfury } from '../analysis/windfury';
import { DEFAULT_ROSTER } from '../config/defaultRoster';
import { GUILD } from '../config/guild';
import { load, save } from '../store/db';
import { SHARED } from '../shared';
import { checkLock } from './officer';

export interface Settings {
  apiKey: string;
  teams: string[];
  percentiles: 'main' | 'all' | 'off';
  webhook: string;
  avoid: AvoidOverrides;
  /** The member this browser's user says they are: a shortcut to their own report card. */
  me?: string;
}
export interface Recent { id: string; codes: string[]; labels: string[]; title: string; date: string; createdAt: number }

const defaultSettings: Settings = { apiKey: '', teams: [...GUILD.teams], percentiles: 'main', webhook: '', avoid: {} };

interface AppState {
  ready: boolean;
  settings: Settings; setSettings: (s: Settings) => void;
  roster: Roster; setRoster: (r: Roster) => void;
  history: HistoryEntry[]; setHistory: (h: HistoryEntry[]) => void;
  recent: Recent[]; setRecent: (r: Recent[]) => void;
  analysis: Analysis | null; setAnalysis: (a: Analysis | null) => void;
  /** True when the officer screens should show: no lock is set, or this browser was unlocked with the password (and isn't previewing the raider view). */
  officer: boolean;
  /** This browser holds the officer unlock (even while previewing the raider view). */
  unlocked: boolean;
  unlock: (password: string) => Promise<boolean>;
  lock: () => void;
  raiderPreview: boolean; setRaiderPreview: (on: boolean) => void;
}
const Ctx = createContext<AppState | null>(null);
export const useApp = () => { const c = useContext(Ctx); if (!c) throw new Error('no app state'); return c; };

/** A saved night brought up to the current method where its stored rows allow it (Windfury). Anything else needs a re-run. */
function current(a: Analysis | null) { if (a) applyWindfury(a); return a; }

export function AppProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [settings, setSettingsS] = useState<Settings>(defaultSettings);
  const [roster, setRosterS] = useState<Roster>(DEFAULT_ROSTER);
  const [history, setHistoryS] = useState<HistoryEntry[]>([]);
  const [recent, setRecentS] = useState<Recent[]>([]);
  const [analysis, setAnalysisS] = useState<Analysis | null>(() => current(SHARED));
  const setAnalysis = (a: Analysis | null) => setAnalysisS(current(a));
  const [unlockedWith, setUnlockedWith] = useState('');
  const [raiderPreview, setRaiderPreview] = useState(false);
  useEffect(() => {
    (async () => {
      setSettingsS({ ...defaultSettings, ...(await load<Partial<Settings>>('settings', {})) });
      setRosterS(await load('roster', DEFAULT_ROSTER));
      setHistoryS(await load('history', []));
      setUnlockedWith(await load('officerUnlock', ''));
      const rec = await load<Recent[]>('recent', []);
      setRecentS(rec);
      if (rec[0] && !SHARED) setAnalysis(await load<Analysis | null>('analysis:' + rec[0].id, null));
      setReady(true);
    })();
  }, []);
  const unlocked = !GUILD.officerLock || unlockedWith === GUILD.officerLock;
  const v: AppState = {
    ready, analysis, setAnalysis,
    unlocked, officer: unlocked && !raiderPreview, raiderPreview, setRaiderPreview,
    unlock: async password => { const ok = !!GUILD.officerLock && (await checkLock(GUILD.officerLock, password)); if (ok) { setUnlockedWith(GUILD.officerLock); save('officerUnlock', GUILD.officerLock); setRaiderPreview(false); } return ok; },
    lock: () => { setUnlockedWith(''); save('officerUnlock', ''); },
    settings, setSettings: s => { setSettingsS(s); save('settings', s); },
    roster, setRoster: r => { setRosterS(r); save('roster', r); },
    history, setHistory: h => { setHistoryS(h); save('history', h); },
    recent, setRecent: r => { setRecentS(r); save('recent', r); },
  };
  return <Ctx.Provider value={v}>{children}</Ctx.Provider>;
}
