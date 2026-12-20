import { DUTY, IGNORE_CAST, WINDFURY } from '../config/game';
import type { RawReport } from '../api/fetchReport';
import type { Explain, Row } from './types';
import { mean, rnd, sum, topKey } from './util';

interface Agg { secs: number; alive: number; abil: Record<string, number>; casts: Record<string, number> }

/**
 * Why is each DPS player above or below average? Compares them with the best player of the same spec
 * across both logs, on the bosses both killed. Wording is kept factual because officers quote it to raiders.
 */
export function explainDps(reps: { raw: RawReport; fights: RawReport['fights']; allName: Record<number, string> }[], rows: Row[], nick: (p: string) => string): Record<string, Explain> {
  const P: Record<string, { secs: number; alive: number; dead: number; ilvl: number[]; spec: Record<string, number>; casts: Record<string, number>; boss: Record<string, Agg> }> = {};
  const get = (p: string) => (P[p] = P[p] || { secs: 0, alive: 0, dead: 0, ilvl: [], spec: {}, casts: {}, boss: {} });
  const getB = (p: string, b: string) => (get(p).boss[b] = get(p).boss[b] || { secs: 0, alive: 0, abil: {}, casts: {} });
  const add = (c: Record<string, number>, k: string, n = 1) => { c[k] = (c[k] || 0) + n; };
  reps.forEach(r => r.fights.filter(f => f.kill).forEach(f => {
    const dur = (f.end_time - f.start_time) / 1000, deaths: Record<string, number> = {};
    f.deaths.entries.forEach((d: any) => { if (!(d.name in deaths)) deaths[d.name] = (d.timestamp - f.start_time) / 1000; });
    f.damage.entries.forEach(e => {
      const p = get(e.name); p.secs += dur;
      const alive = e.name in deaths ? deaths[e.name] : dur; p.alive += alive; p.dead += dur - alive;
      p.ilvl.push(e.itemLevel || 0); if (e.icon) add(p.spec, e.icon);
      const b = getB(e.name, f.name); b.secs += dur; b.alive += alive;
      (e.abilities || []).forEach(a => add(b.abil, a.name, a.total));
    });
    (f.casts || []).forEach((c: any) => {
      if (c.type !== 'cast') return;
      const n = r.allName[c.sourceID]; if (!n || !P[n]) return;
      const an = (c.ability && c.ability.name) || '?';
      add(P[n].casts, an); add(getB(n, f.name).casts, an);
    });
  }));
  const perf: Record<string, number[]> = {}, act: Record<string, number[]> = {}, battle: Record<string, boolean[]> = {};
  rows.forEach(r => {
    if (r.kill && r.perf && (r.role === 'Melee' || r.role === 'Ranged')) (perf[r.player] = perf[r.player] || []).push(r.perf);
    if (r.kill) (act[r.player] = act[r.player] || []).push(r.active);
    (battle[r.player] = battle[r.player] || []).push(!!r.battle);
  });
  const dps: Record<string, number> = {};
  Object.keys(perf).forEach(p => { dps[p] = Math.round(100 * mean(perf[p])!); });
  const spec = (p: string) => (P[p] && topKey(P[p].spec)) || '?';
  const ilvl = (p: string) => (P[p] && P[p].ilvl.length ? Math.round(mean(P[p].ilvl)!) : 0);
  const cls: Record<string, string> = {};
  rows.forEach(r => { cls[r.player] = r.cls; });
  const agg = (p: string, bosses: string[]): Agg => {
    const a: Agg = { secs: 0, alive: 0, abil: {}, casts: {} };
    bosses.forEach(b => {
      const x = P[p].boss[b]; a.secs += x.secs; a.alive += x.alive;
      Object.keys(x.abil).forEach(k => add(a.abil, k, x.abil[k]));
      Object.keys(x.casts).forEach(k => add(a.casts, k, x.casts[k]));
    });
    return a;
  };
  const bySpec: Record<string, string[]> = {};
  Object.keys(dps).forEach(p => { (bySpec[spec(p)] = bySpec[spec(p)] || []).push(p); });
  const out: Record<string, Explain> = {};
  Object.keys(dps).forEach(p => {
    if (!P[p]) return;
    const pf = dps[p], sp = spec(p);
    let peers = (bySpec[sp] || []).filter(q => q !== p).sort((a, b) => dps[b] - dps[a]), diff = false;
    if (!peers.length) {
      const c = sp.split('-')[0];
      peers = Object.keys(dps).filter(q => q !== p && spec(q).split('-')[0] === c).sort((a, b) => dps[b] - dps[a]);
      diff = peers.length > 0;
    }
    const peer = peers[0];
    const reasons: string[] = [], strengths: string[] = [];
    const deadPct = P[p].secs ? Math.round(100 * P[p].dead / P[p].secs) : 0;
    const a = act[p] ? Math.round(100 * mean(act[p])!) : null;
    const duty: Record<string, number> = {};
    Object.keys(P[p].casts).forEach(k => { if (DUTY.has(k) && P[p].alive) { const v = P[p].casts[k] / (P[p].alive / 60); if (v >= 0.5) duty[k] = rnd(v, 1); } });
    if (deadPct >= 8) reasons.push(`dead for ${deadPct}% of kill time, which cuts DPS directly`);
    if (a !== null && a < 88) reasons.push(`active only ${a}% of the time alive (gaps in casting or attacking)`);
    if (sum(Object.values(duty)) >= 2) reasons.push('debuff duty takes GCDs (' + Object.keys(duty).sort((x, y) => duty[y] - duty[x]).map(k => `${k} ${duty[k].toFixed(1)}/min`).join(', ') + ')');
    let peerTxt = 'only one of this spec, so compared with the average only';
    if (peer) {
      const common = Object.keys(P[p].boss).filter(b => b in P[peer].boss);
      const A = agg(p, common), B = agg(peer, common);
      const adps = (X: Agg, k: string) => (X.secs ? (X.abil[k] || 0) / X.secs : 0);
      const cpm = (X: Agg, k: string) => (X.alive ? (X.casts[k] || 0) / (X.alive / 60) : 0);
      const pn = nick(peer);
      peerTxt = `${pn} (${dps[peer]}%)` + (diff ? `, ${spec(peer).split('-').pop()} (different spec)` : '');
      const gi = ilvl(peer) - ilvl(p);
      if (gi >= 2) reasons.push(`item level ${ilvl(p)} vs ${pn}'s ${ilvl(peer)}`);
      else if (gi <= -2) strengths.push(`item level ${ilvl(p)} vs ${pn}'s ${ilvl(peer)}`);
      const wf = sum([...WINDFURY].map(k => adps(B, k))) - sum([...WINDFURY].map(k => adps(A, k)));
      if (wf >= 15 && !diff) reasons.push(`less Windfury damage than ${pn} (${Math.round(wf)} DPS) because of party placement, not play`);
      const abil = [...new Set(Object.keys(A.abil).concat(Object.keys(B.abil)))].filter(k => !WINDFURY.has(k));
      const gaps = abil.map(k => [adps(B, k) - adps(A, k), k] as [number, string]).sort((x, y) => y[0] - x[0]);
      if (!diff) gaps.filter(([g, k]) => g >= 8 && !(adps(A, k) === 0 && cpm(A, k) > 0)).slice(0, 2).forEach(([, k]) => {
        const cm = cpm(A, k), cp = cpm(B, k);
        let t = `${k} ${Math.round(adps(A, k))} DPS vs ${pn}'s ${Math.round(adps(B, k))}`;
        if (!IGNORE_CAST.has(k) && cp >= 0.5 && cm < 0.8 * cp) t += ` (cast ${cm.toFixed(1)}/min vs ${cp.toFixed(1)}/min)`;
        else if (IGNORE_CAST.has(k)) t += ' (white damage: weapon, crit/hit, uptime)';
        else if (cp >= 0.5 && cm >= 0.8 * cp) {
          const ratio = cm && adps(B, k) ? (adps(A, k) / cm) / (adps(B, k) / cp) : 1;
          const w = k === 'Execute' ? 'Execute damage depends on rage spent' : ratio < 0.5 ? 'check talents, spell rank or weapon' : 'gear, spell power or crit';
          t += ` (similar casts, ${cm.toFixed(1)} vs ${cp.toFixed(1)}/min, so less damage per cast: ${w})`;
        }
        reasons.push(t);
      });
      const skip = (k: string) => ['Stance', 'Potion', 'Rune', 'Restore', 'Blood Fury', 'Berserking', 'Protection', 'Totem'].some(x => k.includes(x)) || IGNORE_CAST.has(k) || DUTY.has(k);
      const missing = Object.keys(B.casts).filter(k => !skip(k) && cpm(B, k) >= 0.5 && cpm(A, k) === 0).sort((x, y) => cpm(B, y) - cpm(B, x)).slice(0, 2);
      if (missing.length && !diff) reasons.push('never used ' + missing.map(k => `${k} (${pn} ${cpm(B, k).toFixed(1)}/min)`).join(', '));
      if (!diff) gaps.slice().reverse().filter(([g]) => g <= -8).slice(0, 1).forEach(([, k]) => strengths.push(`${k} ${Math.round(adps(A, k))} DPS vs ${pn}'s ${Math.round(adps(B, k))}`));
    }
    if (battle[p] && battle[p].filter(x => !x).length / battle[p].length > 0.5 && cls[p] !== 'Hunter') reasons.push('no battle elixir on most pulls');
    if (pf >= 110 && !strengths.length) strengths.push('high uptime and few deaths');
    let s: string;
    if (pf >= 105) s = 'Above average: ' + (strengths.length ? strengths : ['strong rotation']).join('; ') + (reasons.length ? '. Watch: ' + reasons.slice(0, 2).join('; ') : '.');
    else if (pf >= 95) s = 'Around average.' + (reasons.length ? ' Small gaps: ' + reasons.slice(0, 3).join('; ') + '.' : '');
    else s = 'Below average because: ' + (reasons.length ? reasons.slice(0, 4).join('; ') : 'no single clear cause in the logs; review gear and rotation together') + '.';
    out[p] = { peer: peerTxt, summary: s[0].toUpperCase() + s.slice(1), reasons, strengths };
  });
  return out;
}
