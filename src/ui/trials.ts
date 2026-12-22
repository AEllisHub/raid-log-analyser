import { useEffect, useState } from 'react';
import type { Trials, TrialInfo } from '../analysis/trials';
import { load, save } from '../store/db';

/** Who is on trial, kept in this browser (and in officer backups) under the member's roster name. */
export function useTrials() {
  const [trials, setT] = useState<Trials>({});
  const [ready, setReady] = useState(false);
  useEffect(() => { load<Trials>('trials', {}).then(t => { setT(t); setReady(true); }); }, []);
  const write = (t: Trials) => { setT(t); save('trials', t); };
  return {
    trials, ready,
    set: (member: string, info: Partial<TrialInfo>) => write({ ...trials, [member]: { ...trials[member], ...info } }),
    start: (member: string) => write({ ...trials, [member]: { since: new Date().toISOString().slice(0, 10), status: 'On trial', ...trials[member] } }),
    end: (member: string) => { const t = { ...trials }; delete t[member]; write(t); },
  };
}
