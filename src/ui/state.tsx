import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { AvoidOverrides } from '../analysis/avoidable';
import type { HistoryEntry } from '../analysis/history';
import type { Analysis, Roster } from '../analysis/types';
import { DEFAULT_ROSTER } from '../config/defaultRoster';
import { GUILD } from '../config/guild';
import { load, save } from '../store/db';
import { SHARED } from '../shared';

export interface Settings {
  apiKey: string;
  teams: string[];
  percentiles: 'main' | 'all' | 'off';
  webhook: string;
  avoid: AvoidOverrides;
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
}
const Ctx = createContext<AppState | null>(null);
export const useApp = () => { const c = useContext(Ctx); if (!c) throw new Error('no app state'); return c; };

export function AppProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [settings, setSettingsS] = useState<Settings>(defaultSettings);
  const [roster, setRosterS] = useState<Roster>(DEFAULT_ROSTER);
  const [history, setHistoryS] = useState<HistoryEntry[]>([]);
  const [recent, setRecentS] = useState<Recent[]>([]);
  const [analysis, setAnalysis] = useState<Analysis | null>(SHARED);
  useEffect(() => {
    (async () => {
      setSettingsS({ ...defaultSettings, ...(await load<Partial<Settings>>('settings', {})) });
      setRosterS(await load('roster', DEFAULT_ROSTER));
      setHistoryS(await load('history', []));
      const rec = await load<Recent[]>('recent', []);
      setRecentS(rec);
      if (rec[0] && !SHARED) setAnalysis(await load<Analysis | null>('analysis:' + rec[0].id, null));
      setReady(true);
    })();
  }, []);
  const v: AppState = {
    ready, analysis, setAnalysis,
    settings, setSettings: s => { setSettingsS(s); save('settings', s); },
    roster, setRoster: r => { setRosterS(r); save('roster', r); },
    history, setHistory: h => { setHistoryS(h); save('history', h); },
    recent, setRecent: r => { setRecentS(r); save('recent', r); },
  };
  return <Ctx.Provider value={v}>{children}</Ctx.Provider>;
}
