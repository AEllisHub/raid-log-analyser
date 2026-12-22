import { useMemo, useState, type ReactNode } from 'react';
import { Safe } from './Safe';
import { CLASS_COLOUR } from '../../config/game';
import { GUILD } from '../../config/guild';

const ASSETS = 'https://assets.rpglogs.com/img/warcraft';

/** Colour for a team label; unknown labels use the colour of their position (up to four logs). */
export function teamColourOf(team: string, index?: number) {
  if (GUILD.teamColour[team]) return GUILD.teamColour[team];
  if (index === 0) return 'var(--blind)';
  if (index === 1) return 'var(--behind)';
  if (index === 2) return 'var(--third)';
  if (index === 3) return 'var(--fourth)';
  return '#8a8a8a';
}

/** Open or closed state of a foldable card, remembered in this browser. */
function useFold(fold: string | undefined, startOpen: boolean): [boolean, () => void] {
  const key = fold ? 'fold:' + fold : '';
  const [open, setOpen] = useState(() => {
    if (!key) return true;
    try { const v = localStorage.getItem(key); return v === null ? startOpen : v === '1'; } catch { return startOpen; }
  });
  return [open, () => { const next = !open; setOpen(next); try { localStorage.setItem(key, next ? '1' : '0'); } catch { /* private mode: just not remembered */ } }];
}

/**
 * A panel. With `fold` (a name that stays the same between visits) the heading becomes a button that folds the
 * panel away; the choice is remembered in this browser. `closed` starts it folded for sections that are reference only.
 */
export function Card({ title, sub, actions, children, className = '', id, fold, closed }: { title?: ReactNode; sub?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; id?: string; fold?: string; closed?: boolean }) {
  const [open, toggle] = useFold(fold, !closed);
  const head = fold
    ? <button type="button" className="fold-toggle" aria-expanded={open} onClick={toggle}><span className="chev" aria-hidden="true">{open ? '▾' : '▸'}</span><h2>{title}</h2></button>
    : title && <h2>{title}</h2>;
  return (
    <section className={`card ${className} ${fold && !open ? 'card-folded' : ''}`} id={id}>
      {(title || actions) && (
        <div className="card-head">
          <div>{head}{sub && open && <p className="muted small">{sub}</p>}</div>
          {actions && open && <div className="row no-print">{actions}</div>}
        </div>
      )}
      {open && <Safe label={typeof title === 'string' ? title : undefined}>{children}</Safe>}
    </section>
  );
}

export function Stat({ label, value, sub, tone, title }: { label: string; value: ReactNode; sub?: ReactNode; tone?: 'good' | 'improve' | 'watch'; title?: string }) {
  return (
    <div className={`stat ${tone || ''}`} title={title}>
      <div className="label">{label}</div>
      <div className="value">{value}</div>
      {sub && <div className="sub">{sub}</div>}
    </div>
  );
}

export function Tone({ tone, children }: { tone: 'good' | 'improve' | 'watch' | 'neutral'; children?: ReactNode }) {
  const sym = tone === 'good' ? '✓' : tone === 'improve' ? '!' : tone === 'watch' ? '•' : '–';
  const word = tone === 'good' ? 'Good' : tone === 'improve' ? 'Improve' : tone === 'watch' ? 'Watch' : '';
  return <span className={`tone ${tone}`}><span aria-hidden="true">{sym}</span>{children ?? word}</span>;
}

export function TeamTag({ team, index }: { team: string; index?: number }) {
  return <span className="tag"><span className="dot" style={{ background: teamColourOf(team, index) }} />{team}</span>;
}

export function Icon({ file, size = 20, alt = '', kind = 'abilities' }: { file?: string; size?: number; alt?: string; kind?: 'abilities' | 'icons' | 'icons/large' }) {
  const [bad, setBad] = useState(false);
  if (!file || bad) return <span className="icon fallback" style={{ width: size, height: size, background: '#3a3a40' }} aria-hidden="true" />;
  return <img className="icon" src={`${ASSETS}/${kind}/${file}`} width={size} height={size} alt={alt} loading="lazy" onError={() => setBad(true)} />;
}

export function BossIcon({ id, size = 28 }: { id?: number; size?: number }) {
  const [bad, setBad] = useState(false);
  if (!id || bad) return <span className="icon fallback" style={{ width: size, height: size }} aria-hidden="true" />;
  return <img className="icon" src={`${ASSETS}/bosses/${id}-icon.jpg`} width={size} height={size} alt="" loading="lazy" onError={() => setBad(true)} />;
}

export function SpecIcon({ spec, cls, size = 22 }: { spec?: string; cls: string; size?: number }) {
  const [bad, setBad] = useState(false);
  const file = (spec || cls).replace(' ', '-');
  if (bad || !file) return <span className="icon fallback" style={{ width: size, height: size, background: CLASS_COLOUR[cls] || '#888' }} aria-hidden="true">{cls[0]}</span>;
  return <img className="icon" src={`${ASSETS}/icons/large/${file}.jpg`} width={size} height={size} alt="" loading="lazy" onError={() => setBad(true)} />;
}

export function Who({ member, player, cls, spec, sub, onClick }: { member: string; player?: string; cls: string; spec?: string; sub?: ReactNode; onClick?: () => void }) {
  const inner = (
    <span className="who">
      <SpecIcon spec={spec} cls={cls} />
      <span style={{ minWidth: 0 }}>
        <span className="name" style={{ color: CLASS_COLOUR[cls] || 'var(--text)' }}>{member}</span>
        {(sub || (player && player !== member)) && <div className="char">{sub ?? player}</div>}
      </span>
    </span>
  );
  return onClick ? <button onClick={onClick} style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer', textAlign: 'left' }}>{inner}</button> : inner;
}

/** A horizontal meter. value and mark are 0..1 of max. */
export function Meter({ value, max = 1, colour = 'var(--accent)', mark, label }: { value: number | null; max?: number; colour?: string; mark?: number; label?: string }) {
  if (value === null || value === undefined || isNaN(value)) return <span className="faint">–</span>;
  const w = Math.max(0, Math.min(1, value / max));
  return (
    <span className="meter" title={label}>
      <span className="track">
        <span className="fill" style={{ width: `${w * 100}%`, background: colour, display: 'block' }} />
        {mark !== undefined && <span className="mark" style={{ left: `${Math.min(1, mark / max) * 100}%` }} />}
      </span>
      <span className="val">{label ?? `${Math.round(value * 100)}%`}</span>
    </span>
  );
}

/** Colour for a 0..1+ score where 1 means "as expected". */
export const scoreColour = (x: number | null, good = 1.0, bad = 0.85) => (x === null ? 'var(--faint)' : x >= good ? 'var(--good)' : x >= bad ? 'var(--warn)' : 'var(--bad)');

export interface Column<T> {
  key: string; label: ReactNode; title?: string; num?: boolean; wrap?: boolean;
  value?: (r: T) => number | string | null | undefined; render?: (r: T) => ReactNode; sortable?: boolean;
}

export function DataTable<T>({ columns, rows, initialSort, initialDir = 'desc', onRow, rowKey, maxHeight, caption }: {
  columns: Column<T>[]; rows: T[]; initialSort?: string; initialDir?: 'asc' | 'desc'; onRow?: (r: T) => void; rowKey: (r: T) => string; maxHeight?: number; caption?: string;
}) {
  const [sort, setSort] = useState<{ key?: string; dir: 'asc' | 'desc' }>({ key: initialSort, dir: initialDir });
  const sorted = useMemo(() => {
    const col = columns.find(c => c.key === sort.key);
    if (!col || !col.value) return rows;
    const v = col.value;
    return [...rows].sort((a, b) => {
      const x = v(a), y = v(b);
      if (x === y) return 0;
      if (x === null || x === undefined || x === '') return 1;
      if (y === null || y === undefined || y === '') return -1;
      const c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y));
      return sort.dir === 'asc' ? c : -c;
    });
  }, [rows, sort, columns]);
  const click = (c: Column<T>) => { if (!c.value || c.sortable === false) return; setSort(s => ({ key: c.key, dir: s.key === c.key && s.dir === 'desc' ? 'asc' : 'desc' })); };
  return (
    <div className="table-wrap" style={maxHeight ? { maxHeight, overflowY: 'auto' } : undefined}>
      <table className="data">
        {caption && <caption className="sr-only" style={{ position: 'absolute', left: -9999 }}>{caption}</caption>}
        <thead>
          <tr>
            {columns.map(c => (
              <th key={c.key} className={`${c.num ? 'num' : ''} ${c.value && c.sortable !== false ? 'sortable' : ''}`} title={c.title}
                onClick={() => click(c)} aria-sort={sort.key === c.key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined}
                tabIndex={c.value && c.sortable !== false ? 0 : undefined} onKeyDown={e => { if (e.key === 'Enter') click(c); }}>
                {c.label}{sort.key === c.key ? (sort.dir === 'asc' ? ' ▲' : ' ▼') : ''}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map(r => (
            <tr key={rowKey(r)} className={onRow ? 'clickable' : ''} onClick={onRow ? () => onRow(r) : undefined} tabIndex={onRow ? 0 : undefined} onKeyDown={onRow ? e => { if (e.key === 'Enter') onRow(r); } : undefined}>
              {columns.map(c => <td key={c.key} className={`${c.num ? 'num' : ''} ${c.wrap ? 'wrap' : ''}`}>{c.render ? c.render(r) : String(c.value?.(r) ?? '')}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
      {!rows.length && <p className="muted" style={{ padding: 12 }}>Nothing to show.</p>}
    </div>
  );
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: string }[]; value: T; onChange: (t: T) => void }) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map(t => <button key={t.id} role="tab" aria-selected={value === t.id} onClick={() => onChange(t.id)}>{t.label}</button>)}
    </div>
  );
}

export const fmtPct = (x: number | null | undefined, d = 0) => (x === null || x === undefined || isNaN(x) ? '–' : `${(100 * x).toFixed(d)}%`);
export const fmtNum = (x: number | null | undefined) => (x === null || x === undefined || isNaN(x) ? '–' : Math.round(x).toLocaleString('en-GB'));
export const fmtK = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}m` : n >= 10000 ? `${Math.round(n / 1000)}k` : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : `${Math.round(n)}`);
export const fmtTime = (s: number | null | undefined) => { if (s === null || s === undefined) return '–'; const r = Math.round(s); return `${Math.floor(r / 60)}:${String(r % 60).padStart(2, '0')}`; };
export const pctColour = (p: number | null) => (p === null ? 'var(--faint)' : p >= 99 ? '#e5cc80' : p >= 95 ? '#ff8000' : p >= 75 ? '#a335ee' : p >= 50 ? '#0070ff' : p >= 25 ? '#1eff00' : '#9d9d9d');
export function PctText({ p }: { p: number | null }) {
  return p === null ? <span className="faint">–</span> : <b style={{ color: pctColour(p) }}>{Math.round(p)}</b>;
}
