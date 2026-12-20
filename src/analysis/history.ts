/**
 * History: a compact record of every analysed report, so members can be compared across
 * nights whichever team they raided with.
 */
import { avoidableByPlayer, avoidableSets, type AvoidOverrides } from './avoidable';
import type { Role } from '../config/game';
import { hasItemIds, raidItemsWorn } from './loot';
import type { Analysis } from './types';

export interface HistoryPlayer {
  member: string; player: string; cls: string; spec: string; role: Role; pulls: number; kills: number;
  perf: number | null; pct: number | null; active: number | null; deaths: number; killDeaths: number;
  consScore: number; enchantPct: number | null; ilvl: number; overheal: number | null; hpm: number | null; oom20: number | null;
  avoidPerPull: number; flags: string[];
  /** Ids of raid drops worn that night (absent on nights saved before loot tracking, or with no gear ids). */
  raidItems?: number[];
}
export interface HistoryEntry {
  code: string; label: string; team: string; date: string; start: number; analysedAt: number;
  pulls: number; kills: number; downtimePct: number; deathsPerPull: number; avgKillDps: number | null;
  bossesKilled: string[]; players: HistoryPlayer[];
}

/** One entry per report and team label (the 40-man appears under each player's own team). */
export function toHistory(a: Analysis, ov: AvoidOverrides): HistoryEntry[] {
  const av = avoidableByPlayer(a, avoidableSets(a, ov));
  return a.reports.map(r => {
    const secs = a.sections.filter(s => s.report === r.index && s.size < 40);
    const players = a.players.filter(p => p.team === r.label);
    return {
      code: r.code, label: r.label, team: r.label, date: r.date, start: r.start, analysedAt: Date.now(),
      pulls: secs.reduce((x, s) => x + s.pulls, 0), kills: secs.reduce((x, s) => x + s.kills, 0),
      downtimePct: secs.length ? secs[0].downtimePct : 0, deathsPerPull: secs.length ? secs[0].deathsPerPull : 0, avgKillDps: secs.length ? secs[0].avgKillDps : null,
      bossesKilled: [...new Set(a.pulls.filter(p => p.report === r.index && p.kill).map(p => p.boss))],
      players: players.map(p => ({
        member: p.member, player: p.player, cls: p.cls, spec: p.spec, role: p.role, pulls: p.pulls, kills: p.kills, perf: p.perf, pct: p.pct,
        active: p.active, deaths: p.deaths, killDeaths: p.killDeaths, consScore: p.consScore, enchantPct: p.enchantPct, ilvl: p.ilvl,
        overheal: p.overheal, hpm: p.healer ? p.healer.hpm : null, oom20: p.healer ? p.healer.oom20 : null, avoidPerPull: av.perPull[p.key] || 0, flags: p.flags,
        ...(p.gear && hasItemIds([p]) ? { raidItems: raidItemsWorn(p) } : {}),
      })),
    };
  });
}

/** member -> entries in date order (one per report they appear in). */
export function memberTimeline(history: HistoryEntry[]) {
  const out: Record<string, { entry: HistoryEntry; p: HistoryPlayer }[]> = {};
  [...history].sort((a, b) => a.start - b.start).forEach(e => e.players.forEach(p => { (out[p.member] = out[p.member] || []).push({ entry: e, p }); }));
  return out;
}
