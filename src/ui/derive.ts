import { useMemo } from 'react';
import { avoidableByPlayer, avoidableSets } from '../analysis/avoidable';
import { memberTimeline } from '../analysis/history';
import { raidPoints, talkingPoints } from '../analysis/talking';
import type { Analysis } from '../analysis/types';
import { useApp } from './state';

/** Everything worked out from an analysis plus this browser's settings (avoidable abilities, history). */
export function useDerived(a: Analysis) {
  const { settings, history } = useApp();
  return useMemo(() => {
    const codes = new Set(a.reports.map(r => r.code));
    const earlier = history.filter(h => !codes.has(h.code) && h.start < Math.min(...a.reports.map(r => r.start)));
    const timeline = memberTimeline(earlier);
    const previousFlags: Record<string, string[]> = {}, previousPerf: Record<string, number> = {};
    Object.entries(timeline).forEach(([m, list]) => {
      const last = list[list.length - 1];
      if (last) { previousFlags[m] = last.p.flags; if (last.p.perf !== null) previousPerf[m] = last.p.perf; }
    });
    const sets = avoidableSets(a, settings.avoid);
    return {
      sets,
      avoid: avoidableByPlayer(a, sets),
      points: talkingPoints({ a, ov: settings.avoid, previousFlags }),
      raid: raidPoints(a, settings.avoid),
      previousPerf,
      earlierTimeline: timeline,
    };
  }, [a, settings.avoid, history]);
}

export const teamIndex = (a: Analysis, team: string) => a.reports.findIndex(r => r.label === team);
