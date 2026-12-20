/**
 * Interactive charts for bosses, players and the night. Plain SVG with hover (and keyboard focus) tooltips.
 * Colour follows a fixed meaning: team colour = a kill, red = a wipe or a death, class colours = the player's class,
 * WCL colours = Warcraft Logs' own percentile bands. Text always uses the text colours.
 */
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { Pull, Row, Section } from '../../analysis/types';
import { CLASS_COLOUR } from '../../config/game';
import { fmtK, fmtTime, pctColour } from './ui';
import { useTip } from './charts';

const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : 0; };
const niceMax = (v: number) => { const p = Math.pow(10, Math.floor(Math.log10(Math.max(1, v)))); const n = v / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p; };
const pct = (v: number) => `${Math.round(v * 100)}%`;
/** The width the chart actually has, so text stays at its real size on a phone and on a wide screen. */
function useWidth(fallback: number, min = 300) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(fallback);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const set = (v: number) => { if (v > 0) setW(Math.max(min, Math.round(v))); };
    set(el.clientWidth);
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(es => set(es[0].contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, [min]);
  return [ref, w] as const;
}
const focusProps = (show: (e: React.MouseEvent | React.FocusEvent) => void, hide: () => void) => ({ tabIndex: 0, onMouseMove: show, onFocus: show, onMouseLeave: hide, onBlur: hide });

/** How far each attempt got: one bar per pull, full height for a kill. */
export function AttemptsChart({ pulls, colourOf }: { pulls: Pull[]; colourOf: (team: string) => string }) {
  const tip = useTip();
  const [ref, W] = useWidth(640);
  const H = 230, L = 44, R = 10, T = 24, B = 40;
  const n = Math.max(1, pulls.length);
  const band = (W - L - R) / n, bw = Math.max(8, Math.min(44, band - 8));
  const cx = (i: number) => L + (i + 0.5) * band;
  const sy = (v: number) => T + (1 - v) * (H - T - B);
  const teams = [...new Set(pulls.map(p => p.team))];
  return (
    <div ref={ref}>
      <svg className="chart" viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={`How far each of ${pulls.length} attempts got`}>
        {[0, 0.25, 0.5, 0.75, 1].map(v => <g key={v}><line className="grid-line" x1={L} x2={W - R} y1={sy(v)} y2={sy(v)} /><text x={L - 6} y={sy(v) + 4} textAnchor="end">{pct(v)}</text></g>)}
        <text x={12} y={(T + H - B) / 2} textAnchor="middle" transform={`rotate(-90 12 ${(T + H - B) / 2})`}>Boss health removed</text>
        {pulls.map((p, i) => {
          const done = p.kill ? 1 : p.hpLeft === null ? 0 : 1 - p.hpLeft;
          const first = [...p.deaths].sort((x, y) => x.t - y.t)[0];
          const body = (
            <><b>{p.team} · pull {p.pull}</b>: {p.kill ? 'kill' : `wipe${p.hpLeft !== null ? ` with the boss at ${pct(p.hpLeft)}` : ''}`}{p.phase ? ` (${p.phase})` : ''}<br />
              {fmtTime(p.dur)} long · {p.deaths.length} death{p.deaths.length === 1 ? '' : 's'} counted{p.wipeDeaths?.length ? `, ${p.wipeDeaths.length} more in the wipe` : ''} · raid DPS {fmtK(p.raidDps)}
              {first && <><br />First death {fmtTime(first.t)}: {first.member} ({first.cause})</>}</>
          );
          const show = (e: React.MouseEvent | React.FocusEvent) => tip.show(e, body);
          const h = Math.max(2, sy(0) - sy(done));
          return (
            <g key={p.key} {...focusProps(show, tip.hide)}>
              <rect x={cx(i) - band / 2} y={T} width={band} height={H - T - B} fill="transparent" />
              <rect x={cx(i) - bw / 2} y={sy(0) - h} width={bw} height={h} rx={4}
                fill={p.kill ? colourOf(p.team) : 'rgba(242,85,90,.28)'} stroke={p.kill ? 'none' : 'var(--bad)'} strokeWidth={p.kill ? 0 : 2} />
              {p.deaths.length > 0 && <text x={cx(i)} y={sy(0) - h - 6} textAnchor="middle" style={{ fill: p.deaths.length >= 4 ? 'var(--bad)' : undefined }}>{p.deaths.length}</text>}
              <rect x={cx(i) - 6} y={H - B + 8} width={12} height={4} rx={2} fill={colourOf(p.team)} />
              <text x={cx(i)} y={H - B + 26} textAnchor="middle">{p.pull}</text>
            </g>
          );
        })}
      </svg>
      <div className="legend">
        {teams.map(t => <span key={t}><i style={{ background: colourOf(t) }} />{t} kill</span>)}
        <span><i style={{ background: 'rgba(242,85,90,.28)', border: '2px solid var(--bad)', width: 8, height: 8 }} />Wipe</span>
        <span className="faint">Number above a bar = counted deaths. Pull number below. Hover for details.</span>
      </div>
      {tip.node}
    </div>
  );
}

/** Every pull as a lane in fight time, with each death as a dot and the chosen boss ability as ticks. */
export function FightDeaths({ pulls, abilities, colourOf }: { pulls: Pull[]; abilities: string[]; colourOf: (team: string) => string }) {
  const tip = useTip();
  const [ab, setAb] = useState(abilities[0] || '');
  const [ref, W] = useWidth(1000);
  const lane = 26, L = 92, R = 14, T = 8, B = 28;
  const H = T + pulls.length * lane + B;
  const maxDur = Math.max(30, ...pulls.map(p => p.dur));
  const sx = (s: number) => L + (s / maxDur) * (W - L - R);
  const perSec = (W - L - R) / maxDur;
  const step = [15, 30, 60, 120, 300].find(x => x * perSec >= 52) || 600;
  const ticks: number[] = [];
  for (let s = 0; s <= maxDur; s += step) ticks.push(s);
  return (
    <div ref={ref}>
      {abilities.length > 0 && (
        <label className="row small muted" style={{ gap: 8, marginBottom: 8 }}>
          Show when the boss casts:
          <select className="input" style={{ width: 'auto', padding: '4px 8px' }} value={ab} onChange={e => setAb(e.target.value)}>
            <option value="">Nothing</option>
            {abilities.map(x => <option key={x} value={x}>{x}</option>)}
          </select>
        </label>
      )}
      <svg className="chart" viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={`Deaths over fight time on ${pulls.length} pulls`}>
        {ticks.map(s => <g key={s}><line className="grid-line" x1={sx(s)} x2={sx(s)} y1={T} y2={H - B} /><text x={sx(s)} y={H - B + 16} textAnchor={s === 0 ? 'start' : 'middle'}>{fmtTime(s)}</text></g>)}
        {pulls.map((p, i) => {
          const y = T + i * lane + lane / 2;
          const deaths = [...p.deaths].sort((x, y2) => x.t - y2.t);
          const casts = ab ? p.bossCasts?.[ab] || [] : [];
          const late = p.wipeDeaths || [];
          return (
            <g key={p.key}>
              <rect x={4} y={y - 5} width={4} height={10} rx={2} fill={colourOf(p.team)} />
              <text x={12} y={y + 4} style={{ fill: 'var(--text)' }}>{p.team} {p.pull}</text>
              <rect x={sx(0)} y={y - 7} width={Math.max(2, sx(p.dur) - sx(0))} height={14} rx={4} fill="#26262b" />
              {casts.map((t, k) => <line key={k} x1={sx(t)} x2={sx(t)} y1={y - 9} y2={y + 9} stroke="var(--accent)" strokeWidth={2} strokeLinecap="round"
                {...focusProps(e => tip.show(e, <><b>{ab}</b> at {fmtTime(t)}<br />{p.team} pull {p.pull}</>), tip.hide)} />)}
              <g {...focusProps(e => tip.show(e, <><b>{p.team} pull {p.pull}</b>: {p.kill ? 'kill' : `wipe${p.hpLeft !== null ? ` at ${pct(p.hpLeft)}` : ''}`} after {fmtTime(p.dur)}</>), tip.hide)}>
                {p.kill
                  ? <circle cx={sx(p.dur)} cy={y} r={5} fill={colourOf(p.team)} />
                  : <path d={`M${sx(p.dur) - 4},${y - 4} L${sx(p.dur) + 4},${y + 4} M${sx(p.dur) + 4},${y - 4} L${sx(p.dur) - 4},${y + 4}`} stroke="var(--bad)" strokeWidth={2.5} strokeLinecap="round" />}
              </g>
              {late.map((d, k) => (
                <circle key={'w' + k} cx={sx(d.t)} cy={y} r={3.5} fill="none" stroke="var(--bad)" strokeWidth={1.5} opacity={0.55}
                  {...focusProps(e => tip.show(e, <><b>{d.member}</b> died at {fmtTime(d.t)} once the wipe was under way (not counted)<br />{d.cause}</>), tip.hide)} />
              ))}
              {deaths.map((d, k) => (
                <circle key={k} cx={sx(d.t)} cy={y} r={k === 0 ? 6 : 4.5} fill="var(--bad)" stroke={k === 0 ? 'var(--text)' : 'var(--panel)'} strokeWidth={k === 0 ? 1.5 : 2}
                  {...focusProps(e => tip.show(e, <><b>{d.member}</b> died at {fmtTime(d.t)}{k === 0 ? ' (first death)' : ''}<br />{d.cause}{d.killingBlow ? '' : ' (biggest hit before death)'}<br />{p.team} pull {p.pull}</>), tip.hide)} />
              ))}
            </g>
          );
        })}
      </svg>
      <div className="legend">
        <span><i style={{ background: 'var(--bad)', borderRadius: 6 }} />Death</span>
        <span><i style={{ background: 'var(--bad)', borderRadius: 6, outline: '1.5px solid var(--text)' }} />First death</span>
        <span><i style={{ border: '1.5px solid var(--bad)', borderRadius: 6, width: 7, height: 7, opacity: 0.6 }} />Wipe under way (not counted)</span>
        {ab && <span><i style={{ background: 'var(--accent)', width: 3 }} />{ab}</span>}
        <span><i style={{ background: 'var(--muted)', borderRadius: 6 }} />Kill (team colour)</span>
        <span style={{ color: 'var(--bad)' }}>✕ <span className="muted">Wipe</span></span>
        <span className="faint">Seconds from the pull. Hover a dot for who and what.</span>
      </div>
      {tip.node}
    </div>
  );
}

/** DPS on a boss's kills, one column per class, with our class median: what "vs class avg" is measured against. */
export function ClassStrip({ rows, teamOf }: { rows: Row[]; teamOf?: (r: Row) => ReactNode }) {
  const tip = useTip();
  const dps = rows.filter(r => r.kill && (r.role === 'Melee' || r.role === 'Ranged') && r.dps > 0);
  const roles: Record<string, Set<string>> = {};
  dps.forEach(r => { (roles[r.cls] = roles[r.cls] || new Set()).add(r.role); });
  const catOf = (r: Row) => (roles[r.cls].size > 1 ? `${r.cls} (${r.role.toLowerCase()})` : r.cls);
  const groups: Record<string, Row[]> = {};
  dps.forEach(r => { (groups[catOf(r)] = groups[catOf(r)] || []).push(r); });
  const cats = Object.keys(groups).sort((x, y) => median(groups[y].map(r => r.dps)) - median(groups[x].map(r => r.dps)));
  const [ref, W] = useWidth(640);
  if (!cats.length) return <p className="muted small">No DPS on kills to show.</p>;
  const H = 300, L = 52, R = 10, T = 12, B = 56;
  const top = niceMax(Math.max(...dps.map(r => r.dps)) * 1.05);
  const band = (W - L - R) / cats.length;
  const sy = (v: number) => T + (1 - v / top) * (H - T - B);
  const yt = [0, 0.25, 0.5, 0.75, 1].map(f => f * top);
  return (
    <div ref={ref}>
      <svg className="chart" viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={`DPS on kills by class for ${dps.length} players`}>
        {yt.map(v => <g key={v}><line className="grid-line" x1={L} x2={W - R} y1={sy(v)} y2={sy(v)} /><text x={L - 6} y={sy(v) + 4} textAnchor="end">{fmtK(v)}</text></g>)}
        <text x={12} y={(T + H - B) / 2} textAnchor="middle" transform={`rotate(-90 12 ${(T + H - B) / 2})`}>DPS on the kill</text>
        {cats.map((c, ci) => {
          const x0 = L + ci * band, mid = x0 + band / 2;
          const g = [...groups[c]].sort((a, b) => a.dps - b.dps);
          const m = median(g.map(r => r.dps));
          const cls = g[0].cls;
          return (
            <g key={c}>
              <line x1={mid - band * 0.32} x2={mid + band * 0.32} y1={sy(m)} y2={sy(m)} stroke="var(--text)" strokeWidth={2} strokeLinecap="round" opacity={0.8}
                {...focusProps(e => tip.show(e, <><b>{c}</b>: median {fmtK(m)} DPS from {g.length} kill{g.length === 1 ? '' : 's'}<br />{g.length >= 3 ? 'This is the line "vs class avg" is measured against.' : 'Fewer than 3, so these players are compared with all ' + g[0].role.toLowerCase() + ' instead.'}</>), tip.hide)} />
              {g.map((r, k) => {
                const off = g.length === 1 ? 0 : ((k / (g.length - 1)) - 0.5) * Math.min(band * 0.5, 10 * g.length);
                return (
                  <circle key={r.pullKey + r.player} cx={mid + off} cy={sy(r.dps)} r={5.5} fill={CLASS_COLOUR[cls] || '#aaa'} stroke="var(--panel)" strokeWidth={2}
                    {...focusProps(e => tip.show(e, <><b>{r.member}</b> {teamOf ? teamOf(r) : r.team} · pull {r.pull}<br />{fmtK(r.dps)} DPS{r.perf !== null ? ` · ${pct(r.perf)} of our ${r.perfVs || 'class'} average` : ''}{r.pct !== null ? <> · WCL <b style={{ color: pctColour(r.pct) }}>{Math.round(r.pct)}</b></> : ''}</>), tip.hide)} />
                );
              })}
              {band >= 62
                ? <><text x={mid} y={H - B + 16} textAnchor="middle" style={{ fill: 'var(--text)' }}>{c.replace(' (melee)', ' M').replace(' (ranged)', ' R')}</text>
                  <text x={mid} y={H - B + 30} textAnchor="middle">{g.length}</text></>
                : <text x={mid} y={H - B + 12} textAnchor="end" transform={`rotate(-40 ${mid} ${H - B + 12})`} style={{ fill: 'var(--text)' }}>{c.replace(' (melee)', ' M').replace(' (ranged)', ' R')} ({g.length})</text>}
            </g>
          );
        })}
      </svg>
      <div className="legend">
        <span><i style={{ background: 'var(--text)', height: 2, width: 14 }} />Our median for that class</span>
        <span>Dots: each player on each kill, in class colour</span>
        <span className="faint">M/R = melee or ranged where a class plays both. The number with each class = kills counted.</span>
      </div>
      {tip.node}
    </div>
  );
}

/** A player's kills one by one: Warcraft Logs percentile in WCL colours, or vs class average when percentiles are missing. */
export function KillBars({ rows }: { rows: Row[] }) {
  const tip = useTip();
  const kills = rows.filter(r => r.kill);
  const usePct = kills.some(r => r.pct !== null);
  const [ref, W] = useWidth(960);
  if (!kills.length) return <p className="muted small">No kills on this night.</p>;
  const H = 240, L = 40, R = 10, T = 16, B = 70;
  const band = (W - L - R) / kills.length, bw = Math.max(8, Math.min(40, band - 8));
  const top = usePct ? 100 : 1.6;
  const sy = (v: number) => T + (1 - Math.min(top, v) / top) * (H - T - B);
  const yt = usePct ? [0, 25, 50, 75, 100] : [0, 0.4, 0.8, 1.2, 1.6];
  const room = Math.max(8, Math.floor(band / 4.2) + 6);
  const short = (s: string) => (s.length > room ? s.slice(0, room - 1) + '…' : s);
  return (
    <div ref={ref}>
      <svg className="chart" viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={usePct ? 'Warcraft Logs percentile on each kill' : 'Output against our class average on each kill'}>
        {yt.map(v => <g key={v}><line className="grid-line" x1={L} x2={W - R} y1={sy(v)} y2={sy(v)} /><text x={L - 6} y={sy(v) + 4} textAnchor="end">{usePct ? v : pct(v)}</text></g>)}
        {!usePct && <line x1={L} x2={W - R} y1={sy(1)} y2={sy(1)} stroke="#77777f" strokeDasharray="4 4" />}
        {kills.map((r, i) => {
          const v = usePct ? r.pct : r.perf;
          const x = L + (i + 0.5) * band;
          const h = v === null ? 0 : Math.max(2, sy(0) - sy(v));
          const colour = usePct ? pctColour(r.pct) : (r.perf ?? 0) >= 1 ? 'var(--good)' : (r.perf ?? 0) >= 0.85 ? 'var(--warn)' : 'var(--bad)';
          const body = <><b>{r.boss}</b> · {r.team} pull {r.pull}<br />{r.role === 'Healer' ? `${fmtK(r.hps)} HPS` : `${fmtK(r.dps)} DPS`}{r.perf !== null ? ` · ${pct(r.perf)} of our ${r.perfVs || 'class'} average` : ''}<br />WCL percentile {r.pct === null ? 'not in yet' : Math.round(r.pct)}{r.died ? <><br />Died at {fmtTime(r.deathS)}</> : null}</>;
          return (
            <g key={r.pullKey} {...focusProps(e => tip.show(e, body), tip.hide)}>
              <rect x={x - band / 2} y={T} width={band} height={H - T - B} fill="transparent" />
              {v === null ? <text x={x} y={sy(0) - 6} textAnchor="middle">–</text> : <rect x={x - bw / 2} y={sy(0) - h} width={bw} height={h} rx={4} fill={colour} />}
              {r.died && <circle cx={x} cy={sy(0) - h - 8} r={3.5} fill="var(--bad)" />}
              <text x={x} y={H - B + 14} textAnchor="end" transform={`rotate(-35 ${x} ${H - B + 14})`}>{short(r.boss)}</text>
            </g>
          );
        })}
      </svg>
      <div className="legend">
        {usePct
          ? [[99, '99+'], [95, '95–98'], [75, '75–94'], [50, '50–74'], [25, '25–49'], [0, 'under 25']].map(([v, l]) => <span key={l}><i style={{ background: pctColour(v as number) }} />{l}</span>)
          : <span>Green = above our class average, amber = close, red = well below. Percentiles aren't in yet.</span>}
        <span><i style={{ background: 'var(--bad)', borderRadius: 6 }} />Died on that kill</span>
      </div>
      {tip.node}
    </div>
  );
}

/** Where a team's night went, in minutes: kills, wipes, trash and time between pulls. */
export function TimeSplit({ section, pulls, colour }: { section: Section; pulls: Pull[]; colour: string }) {
  const tip = useTip();
  const ps = pulls.filter(p => p.report === section.report && p.size === section.size && p.team === section.team);
  const killMin = ps.filter(p => p.kill).reduce((t, p) => t + p.dur, 0) / 60, wipeMin = ps.filter(p => !p.kill).reduce((t, p) => t + p.dur, 0) / 60;
  const parts = [
    { label: 'Kills', v: killMin, fill: colour, note: `${ps.filter(p => p.kill).length} kills` },
    { label: 'Wipes', v: wipeMin, fill: 'rgba(242,85,90,.55)', note: `${ps.filter(p => !p.kill).length} wipes` },
    { label: 'Trash', v: section.trashMin, fill: '#5a5a63', note: 'fighting trash' },
    { label: 'Between pulls', v: section.idleMin, fill: '#33333a', note: 'out of combat (downtime)' },
  ].filter(p => p.v > 0.05);
  const total = parts.reduce((t, p) => t + p.v, 0) || 1;
  let acc = 0;
  return (
    <div>
      <div style={{ display: 'flex', height: 26, borderRadius: 6, overflow: 'hidden', gap: 2 }} role="img" aria-label={parts.map(p => `${p.label} ${Math.round(p.v)} minutes`).join(', ')}>
        {parts.map(p => {
          acc += p.v;
          const w = p.v / total;
          const body = <><b>{p.label}</b>: {Math.round(p.v)} min ({pct(w)} of the night)<br />{p.note}</>;
          return (
            <div key={p.label} tabIndex={0} style={{ flex: `${w} 0 0`, background: p.fill, border: p.label === 'Between pulls' ? '1px solid #4a4a52' : undefined, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, color: p.label === 'Kills' ? '#111' : 'var(--text)', fontWeight: 600, minWidth: 2, whiteSpace: 'nowrap', overflow: 'hidden' }}
              onMouseMove={e => tip.show(e, body)} onFocus={e => tip.show(e, body)} onMouseLeave={tip.hide} onBlur={tip.hide}>
              {w > 0.12 ? `${p.label} ${Math.round(p.v)}m` : ''}
            </div>
          );
        })}
      </div>
      <div className="legend" style={{ marginTop: 6 }}>
        {parts.map(p => <span key={p.label}><i style={{ background: p.fill, border: p.label === 'Between pulls' ? '1px solid #4a4a52' : undefined }} />{p.label} {Math.round(p.v)}m ({pct(p.v / total)})</span>)}
      </div>
      {tip.node}
    </div>
  );
}
