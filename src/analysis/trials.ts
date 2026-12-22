/**
 * Trial tracking: everything the saved nights hold about a trial member, boiled down to a few indicators.
 * Works only from History (nights already analysed), so it costs no Warcraft Logs requests.
 * Thresholds are the guild's to tune: they live in TRIAL_TARGETS.
 */
import type { HistoryEntry, HistoryPlayer } from './history';
import { memberTimeline } from './history';

export type TrialStatus = 'On trial' | 'Extended' | 'Passed' | 'Ended';
export interface TrialInfo { since?: string; note?: string; status?: TrialStatus }
/** Keyed by the member's roster name. */
export type Trials = Record<string, TrialInfo>;

export type Level = 'good' | 'ok' | 'work' | 'none';
export interface Indicator {
  id: string; label: string; value: number | null; text: string; level: Level; target: string;
  /** Last night against the first: better, worse or about the same. Null with fewer than two nights. */
  trend: 'better' | 'worse' | 'same' | null;
  points: (number | null)[]; why: string;
}
export interface TrialNight { date: string; team: string; code: string; p: HistoryPlayer; avoidRatio: number | null; deathRatio: number | null }
export interface TrialReport {
  member: string; cls: string; spec: string; role: string; since: string | null;
  nights: TrialNight[]; attended: number; raidNights: number;
  indicators: Indicator[]; verdict: { level: Level; text: string }; flags: [string, number][];
}

/** [good from, ok from]; for "lower is better" measures the numbers are upper limits. */
export const TRIAL_TARGETS = {
  attendance: [0.75, 0.5], pct: [50, 30], perf: [0.95, 0.8], active: [0.9, 0.8],
  deaths: [1.0, 1.5], avoid: [1.0, 1.5], cons: [0.9, 0.7], enchant: [0.95, 0.8],
} as const;

const mean = (l: number[]) => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : null);
const median = (l: number[]) => { if (!l.length) return null; const s = [...l].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const level = (v: number | null, [good, ok]: readonly [number, number], lowerBetter = false): Level =>
  v === null ? 'none' : (lowerBetter ? v <= good : v >= good) ? 'good' : (lowerBetter ? v <= ok : v >= ok) ? 'ok' : 'work';
const pc = (v: number | null) => (v === null ? '–' : `${Math.round(v * 100)}%`);

function trendOf(points: (number | null)[], step: number, lowerBetter = false): Indicator['trend'] {
  const l = points.filter((x): x is number => x !== null);
  if (l.length < 2) return null;
  const d = l[l.length - 1] - l[0];
  if (Math.abs(d) < step) return 'same';
  return (d > 0) !== lowerBetter ? 'better' : 'worse';
}

export function trialReport(member: string, info: TrialInfo, history: HistoryEntry[]): TrialReport {
  const since = info.since || null;
  const inRange = (e: HistoryEntry) => !since || e.date >= since;
  const mine = (memberTimeline(history)[member] || []).filter(x => inRange(x.entry));
  const nights: TrialNight[] = mine.map(({ entry, p }) => {
    const med = median(entry.players.filter(q => q.role !== 'Tank' && q.pulls > 0).map(q => q.avoidPerPull));
    // deaths against the raid's own night: a wipe-heavy night is not held against one person
    const dmed = median(entry.players.filter(q => q.pulls > 0).map(q => q.deaths / q.pulls));
    const mineD = p.pulls ? p.deaths / p.pulls : null;
    return { date: entry.date, team: entry.team, code: entry.code, p, avoidRatio: med && med > 0 ? p.avoidPerPull / med : null,
      deathRatio: mineD === null || dmed === null ? null : dmed > 0 ? mineD / dmed : mineD > 0 ? 2 : 1 };
  });
  const raidDates = new Set(history.filter(inRange).map(e => e.date)), myDates = new Set(nights.map(n => n.date));
  const last = nights[nights.length - 1]?.p;
  const T = TRIAL_TARGETS;
  const ps = nights.map(n => n.p);
  const pulls = ps.reduce((a, p) => a + p.pulls, 0), deaths = ps.reduce((a, p) => a + p.deaths, 0);
  const tank = last?.role === 'Tank';

  const att = raidDates.size ? myDates.size / raidDates.size : null;
  const pctPts = ps.map(p => p.pct), perfPts = ps.map(p => p.perf), actPts = ps.map(p => p.active);
  const dPts = nights.map(n => n.deathRatio), avPts = nights.map(n => n.avoidRatio);
  const cPts = ps.map(p => p.consScore), ePts = ps.map(p => p.enchantPct);
  const avg = (l: (number | null)[]) => mean(l.filter((x): x is number => x !== null));
  const pctV = avg(pctPts), perfV = avg(perfPts), actV = avg(actPts), dV = avg(dPts), dRaw = pulls ? deaths / pulls : null, avV = avg(avPts), cV = avg(cPts);
  const eV = last ? last.enchantPct : null;

  const ind: Indicator[] = [
    { id: 'attendance', label: 'Nights attended', value: att, text: raidDates.size ? `${myDates.size} of ${raidDates.size}` : '–', level: level(att, T.attendance), target: `${pc(T.attendance[0])} or more`, trend: null, points: [],
      why: `Raid nights saved in History${since ? ` since ${since}` : ''} that this member appears in. Only nights that have been analysed count.` },
    { id: 'pct', label: 'WCL percentile', value: pctV, text: pctV === null ? '–' : `${Math.round(pctV)}`, level: tank ? 'none' : level(pctV, T.pct), target: `${T.pct[0]} or more`, trend: trendOf(pctPts, 5), points: pctPts,
      why: 'Average Warcraft Logs percentile on kills, against the same class and spec in every guild. Not judged for tanks.' },
    { id: 'perf', label: last?.role === 'Healer' ? 'vs healer average' : 'vs class average', value: perfV, text: pc(perfV), level: tank ? 'none' : level(perfV, T.perf), target: `${pc(T.perf[0])} or more`, trend: trendOf(perfPts, 0.05), points: perfPts,
      why: 'Output on kills against the middle of our own players of the same class (healers: the middle healer of their team). Not judged for tanks.' },
    { id: 'active', label: 'Active time', value: actV, text: pc(actV), level: level(actV, T.active), target: `${pc(T.active[0])} or more`, trend: trendOf(actPts, 0.03), points: actPts,
      why: 'Share of the time alive spent casting or attacking.' },
    { id: 'deaths', label: 'Deaths', value: dV, text: dV === null ? '–' : `${dV.toFixed(1)}× raid`, level: level(dV, T.deaths, true), target: 'at or below the raid\'s middle', trend: trendOf(dPts, 0.2, true), points: dPts,
      why: `Deaths per pull against the middle raider on the same night, so a night of wipes is not held against one person. 1.0× is typical; lower is better.${dRaw === null ? '' : ` Their own figure: ${dRaw.toFixed(2)} deaths per pull.`}` },
    { id: 'avoid', label: 'Avoidable damage', value: avV, text: avV === null ? '–' : `${avV.toFixed(1)}× raid`, level: tank ? 'none' : level(avV, T.avoid, true), target: 'at or below the raid\'s middle', trend: trendOf(avPts, 0.2, true), points: avPts,
      why: 'Avoidable damage taken per pull, against the middle non-tank raider on the same night. 1.0× is typical; lower is better.' },
    { id: 'cons', label: 'Consumables', value: cV, text: pc(cV), level: level(cV, T.cons), target: `${pc(T.cons[0])} or more`, trend: trendOf(cPts, 0.05), points: cPts,
      why: 'Share of expected consumables that were up on pulls.' },
    { id: 'enchant', label: 'Enchants', value: eV, text: pc(eV), level: level(eV, T.enchant), target: 'everything enchanted', trend: trendOf(ePts, 0.03), points: ePts,
      why: 'Enchanted slots on the most recent night (gear gets fixed, so the latest night is what counts).' },
  ];

  const scored = ind.filter(i => i.level !== 'none'), work = scored.filter(i => i.level === 'work'), good = scored.filter(i => i.level === 'good');
  const close = scored.filter(i => i.level === 'ok');
  const early = myDates.size < 2 ? ' Early days: one night is a small sample.' : '';
  const verdict: TrialReport['verdict'] = !nights.length ? { level: 'none', text: `No analysed nights${since ? ` since ${since}` : ''} yet.` }
    : work.length >= 3 ? { level: 'work', text: `Needs a conversation: ${work.map(i => i.label.toLowerCase()).join(', ')}.${early}` }
    : work.length ? { level: 'ok', text: `Mostly fine, with ${work.map(i => i.label.toLowerCase()).join(' and ')} to work on.${early}` }
    : { level: 'good', text: `On track: ${good.length} of ${scored.length} indicators at target, none below the line.${close.length ? ` Close but not there yet: ${close.map(i => i.label.toLowerCase()).join(', ')}.` : ''}${early}` };

  const fl: Record<string, number> = {};
  ps.forEach(p => p.flags.forEach(f => { fl[f] = (fl[f] || 0) + 1; }));
  return {
    member, cls: last?.cls || '', spec: last?.spec || '', role: last?.role || '', since,
    nights, attended: myDates.size, raidNights: raidDates.size, indicators: ind, verdict,
    flags: Object.entries(fl).sort((a, b) => b[1] - a[1]),
  };
}
