import { useState, type ReactNode } from 'react';
import type { Pull, Section, TimelineItem } from '../../analysis/types';
import { fmtTime } from './ui';

/** A small hover tooltip that follows the pointer. */
export function useTip() {
  const [tip, setTip] = useState<{ x: number; y: number; body: ReactNode } | null>(null);
  const show = (e: React.MouseEvent | React.FocusEvent, body: ReactNode) => {
    const r = (e.target as Element).getBoundingClientRect();
    const x = 'clientX' in e ? e.clientX : r.left + r.width / 2, y = 'clientY' in e ? e.clientY : r.top;
    setTip({ x: Math.min(x + 14, window.innerWidth - 330), y: y + 14, body });
  };
  const node = tip ? <div className="tooltip" style={{ left: tip.x, top: tip.y }}>{tip.body}</div> : null;
  return { show, hide: () => setTip(null), node };
}

/** The night as a strip: boss pulls (kill or wipe), trash, and the gaps in between (downtime). */
export function NightTimeline({ items, pulls, section, colour, height = 46 }: { items: TimelineItem[]; pulls: Pull[]; section: Section; colour: string; height?: number }) {
  const tip = useTip();
  const t0 = section.firstPull - 60e3, t1 = section.lastEnd + 60e3;
  const W = 1000, x = (t: number) => ((t - t0) / (t1 - t0)) * W;
  const inRange = items.filter(i => i.end >= t0 && i.start <= t1 && (i.boss ? i.size === section.size : true));
  const ticks: number[] = [];
  const step = section.spanMin > 120 ? 30 : section.spanMin > 40 ? 15 : 5;
  for (let m = 0; section.firstPull + m * 60e3 < t1; m += step) ticks.push(section.firstPull + m * 60e3);
  const pullOf = (i: TimelineItem) => pulls.find(p => p.report === i.report && p.start === i.start && p.boss === i.name);
  return (
    <div>
      <svg className="chart" viewBox={`0 0 ${W} ${height + 18}`} width="100%" role="img" aria-label={`Timeline of the ${section.section}: ${section.pulls} pulls, ${Math.round(section.downtimePct * 100)}% downtime`}>
        <rect x={0} y={8} width={W} height={height - 16} rx={4} fill="#26262b" />
        {inRange.filter(i => !i.boss).map((i, n) => (
          <rect key={'t' + n} x={x(i.start)} y={14} width={Math.max(1.5, x(i.end) - x(i.start))} height={height - 28} fill="#5a5a63"
            onMouseMove={e => tip.show(e, <><b>Trash</b>: {i.name}<br />{fmtTime((i.end - i.start) / 1000)}</>)} onMouseLeave={tip.hide} />
        ))}
        {inRange.filter(i => i.boss).map((i, n) => {
          const p = pullOf(i);
          return (
            <rect key={'b' + n} x={x(i.start)} y={4} width={Math.max(3, x(i.end) - x(i.start) - 1)} height={height - 8} rx={3}
              fill={i.kill ? colour : 'transparent'} stroke={i.kill ? colour : 'var(--bad)'} strokeWidth={2}
              onMouseMove={e => tip.show(e, <><b>{i.name}</b> {i.kill ? '✓ kill' : '✗ wipe'}{p ? ` (pull ${p.pull})` : ''}<br />{fmtTime((i.end - i.start) / 1000)} long{p ? <>, {p.deaths.length} deaths{p.hpLeft ? `, boss at ${Math.round(p.hpLeft * 100)}%` : ''}{p.gapBefore !== null ? <><br />{p.gapBefore} min since the last fight</> : null}</> : null}</>)} onMouseLeave={tip.hide} />
          );
        })}
        {ticks.map((t, i) => (
          <g key={t}>
            <line x1={x(t)} x2={x(t)} y1={height - 4} y2={height + 2} stroke="#55555c" />
            <text x={x(t)} y={height + 14} textAnchor={i === 0 ? 'start' : 'middle'}>{Math.round((t - section.firstPull) / 60e3)}m</text>
          </g>
        ))}
      </svg>
      <div className="legend"><span><i style={{ background: colour }} />Kill</span><span><i style={{ border: '2px solid var(--bad)', width: 8, height: 8 }} />Wipe</span><span><i style={{ background: '#5a5a63' }} />Trash</span><span><i style={{ background: '#26262b', border: '1px solid #444' }} />Between pulls (downtime)</span><span className="faint">Minutes from the first pull. Hover for details.</span></div>
      {tip.node}
    </div>
  );
}

export interface ScatterPoint { x: number; y: number; label: string; colour: string; detail?: ReactNode }

/** Scatter of two scores (for example vs-average against WCL percentile). */
export function Scatter({ points, xLabel, yLabel, xDomain, yDomain, xRef, yRef, height = 320 }: {
  points: ScatterPoint[]; xLabel: string; yLabel: string; xDomain: [number, number]; yDomain: [number, number]; xRef?: number; yRef?: number; height?: number;
}) {
  const tip = useTip();
  const W = 640, H = height, L = 48, R = 12, T = 12, B = 40;
  const sx = (v: number) => L + ((v - xDomain[0]) / (xDomain[1] - xDomain[0])) * (W - L - R);
  const sy = (v: number) => T + (1 - (v - yDomain[0]) / (yDomain[1] - yDomain[0])) * (H - T - B);
  const xt = Array.from({ length: 6 }, (_, i) => xDomain[0] + (i * (xDomain[1] - xDomain[0])) / 5);
  const yt = Array.from({ length: 5 }, (_, i) => yDomain[0] + (i * (yDomain[1] - yDomain[0])) / 4);
  return (
    <div>
      <svg className="chart" viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={`${yLabel} against ${xLabel} for ${points.length} players`}>
        {yt.map(v => <g key={'y' + v}><line className="grid-line" x1={L} x2={W - R} y1={sy(v)} y2={sy(v)} /><text x={L - 6} y={sy(v) + 4} textAnchor="end">{Math.round(v)}</text></g>)}
        {xt.map(v => <g key={'x' + v}><line className="grid-line" x1={sx(v)} x2={sx(v)} y1={T} y2={H - B} /><text x={sx(v)} y={H - B + 16} textAnchor="middle">{Math.round(v * 100)}%</text></g>)}
        {xRef !== undefined && <line x1={sx(xRef)} x2={sx(xRef)} y1={T} y2={H - B} stroke="#77777f" strokeDasharray="4 4" />}
        {yRef !== undefined && <line x1={L} x2={W - R} y1={sy(yRef)} y2={sy(yRef)} stroke="#77777f" strokeDasharray="4 4" />}
        <text x={(L + W - R) / 2} y={H - 6} textAnchor="middle">{xLabel}</text>
        <text x={12} y={(T + H - B) / 2} textAnchor="middle" transform={`rotate(-90 12 ${(T + H - B) / 2})`}>{yLabel}</text>
        {points.map((p, i) => (
          <circle key={i} cx={sx(Math.max(xDomain[0], Math.min(xDomain[1], p.x)))} cy={sy(Math.max(yDomain[0], Math.min(yDomain[1], p.y)))} r={5.5} fill={p.colour} stroke="var(--panel)" strokeWidth={2}
            tabIndex={0} onMouseMove={e => tip.show(e, p.detail ?? p.label)} onFocus={e => tip.show(e, p.detail ?? p.label)} onMouseLeave={tip.hide} onBlur={tip.hide} />
        ))}
      </svg>
      {tip.node}
    </div>
  );
}

export interface TrendSeries { label: string; colour: string; points: { x: number; y: number | null; tip?: ReactNode }[] }

/** Lines over time (nights on the x-axis). */
export function Trend({ series, yFormat, yDomain, height = 220, xLabels, refY }: { series: TrendSeries[]; yFormat: (v: number) => string; yDomain: [number, number]; height?: number; xLabels: { x: number; label: string }[]; refY?: number }) {
  const tip = useTip();
  const W = 640, H = height, L = 44, R = 12, T = 10, B = 30;
  const xs = xLabels.map(l => l.x);
  const x0 = Math.min(...xs), x1 = Math.max(...xs);
  const sx = (v: number) => (x1 === x0 ? (L + W - R) / 2 : L + ((v - x0) / (x1 - x0)) * (W - L - R));
  const sy = (v: number) => T + (1 - (v - yDomain[0]) / (yDomain[1] - yDomain[0])) * (H - T - B);
  const yt = Array.from({ length: 5 }, (_, i) => yDomain[0] + (i * (yDomain[1] - yDomain[0])) / 4);
  return (
    <div>
      <svg className="chart" viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={`Trend of ${series.map(s => s.label).join(', ')}`}>
        {yt.map(v => <g key={v}><line className="grid-line" x1={L} x2={W - R} y1={sy(v)} y2={sy(v)} /><text x={L - 6} y={sy(v) + 4} textAnchor="end">{yFormat(v)}</text></g>)}
        {refY !== undefined && <line x1={L} x2={W - R} y1={sy(refY)} y2={sy(refY)} stroke="#77777f" strokeDasharray="4 4" />}
        {xLabels.map(l => <text key={l.x} x={sx(l.x)} y={H - 10} textAnchor="middle">{l.label}</text>)}
        {series.map(s => {
          const pts = s.points.filter(p => p.y !== null) as { x: number; y: number; tip?: ReactNode }[];
          return (
            <g key={s.label}>
              <polyline fill="none" stroke={s.colour} strokeWidth={2} points={pts.map(p => `${sx(p.x)},${sy(Math.max(yDomain[0], Math.min(yDomain[1], p.y)))}`).join(' ')} />
              {pts.map((p, i) => <circle key={i} cx={sx(p.x)} cy={sy(Math.max(yDomain[0], Math.min(yDomain[1], p.y)))} r={4.5} fill={s.colour} stroke="var(--panel)" strokeWidth={2}
                tabIndex={0} onMouseMove={e => tip.show(e, p.tip ?? `${s.label}: ${yFormat(p.y)}`)} onFocus={e => tip.show(e, p.tip ?? `${s.label}: ${yFormat(p.y)}`)} onMouseLeave={tip.hide} onBlur={tip.hide} />)}
            </g>
          );
        })}
      </svg>
      {series.length > 1 && <div className="legend">{series.map(s => <span key={s.label}><i style={{ background: s.colour }} />{s.label}</span>)}</div>}
      {tip.node}
    </div>
  );
}

/** Ranked horizontal bars with labels. */
export function Bars({ items, format, max, height = 22 }: { items: { label: ReactNode; value: number; colour: string; tip?: ReactNode; key: string }[]; format: (v: number) => string; max?: number; height?: number }) {
  const tip = useTip();
  const m = max ?? Math.max(1, ...items.map(i => i.value));
  return (
    <div>
      {items.map(i => (
        <div key={i.key} style={{ display: 'grid', gridTemplateColumns: 'minmax(120px, 34%) 1fr 64px', alignItems: 'center', gap: 10, minHeight: height, margin: '3px 0' }}
          onMouseMove={i.tip ? e => tip.show(e, i.tip) : undefined} onMouseLeave={tip.hide}>
          <div style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{i.label}</div>
          <div style={{ background: 'var(--panel3)', borderRadius: 4, height: 10 }}><div style={{ width: `${Math.max(0, Math.min(1, i.value / m)) * 100}%`, background: i.colour, height: '100%', borderRadius: 4 }} /></div>
          <div className="num small">{format(i.value)}</div>
        </div>
      ))}
      {tip.node}
    </div>
  );
}
