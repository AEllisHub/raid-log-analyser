/**
 * Fight by fight: one player's breakdown of every boss attempt, in the style of xivanalysis.
 * Bosses fold open to their attempts; each attempt folds open to a checklist with scores,
 * suggestions ranked by how much they matter, and a timeline of what was pressed.
 */
import { useMemo, useState } from 'react';
import { prepList } from '../../../analysis/prep';
import { castTimes, reviewKill, type KillReview, type Rule, type Severity, type Suggestion } from '../../../analysis/review';
import type { Analysis, DeathInfo, PlayerSummary, Row } from '../../../analysis/types';
import { mean, mmss } from '../../../analysis/util';
import { CLASS_COLOUR } from '../../../config/game';
import { useTip } from '../../components/charts';
import { BossIcon, Card, Icon, PctText, Stat, fmtK, fmtNum, fmtPct } from '../../components/ui';
import { useApp } from '../../state';

const scoreTone = (s: number | null, officer: boolean) => (s === null ? 'var(--faint)' : s >= 90 ? 'var(--good)' : s >= 75 ? (officer ? 'var(--warn)' : 'var(--accent)') : officer ? 'var(--bad)' : 'var(--accent)');

function Score({ value, officer, big }: { value: number | null; officer: boolean; big?: boolean }) {
  return (
    <span className={`score ${big ? 'big' : ''}`} style={{ borderColor: scoreTone(value, officer) }} title={value === null ? 'Not scored: too short, or almost nothing was pressed' : 'How close each checklist line came to its target, averaged'}>
      <b style={{ color: scoreTone(value, officer) }}>{value === null ? '–' : value}</b>{value !== null && <span className="faint">/100</span>}
    </span>
  );
}

const SEV: Record<Severity, { officer: string; raider: string; cls: string }> = {
  major: { officer: 'Major', raider: 'Biggest gain', cls: 'improve' },
  medium: { officer: 'Medium', raider: 'Worth a look', cls: 'watch' },
  minor: { officer: 'Minor', raider: 'Small gain', cls: 'neutral' },
};

function Suggestions({ items, officer, v }: { items: Suggestion[]; officer: boolean; v: KillReview }) {
  if (!items.length) return <p className="muted" style={{ margin: 0 }}><span className="tone good">✓</span> Nothing to suggest on this attempt.{v.top ? ` Top ${v.row.spec.replace('-', ' ')} on this boss across both teams.` : ''}</p>;
  return (
    <div className="stack" style={{ gap: 0 }}>
      {items.map((s, i) => (
        <div key={i} className="sugg">
          <Icon file={s.icon} size={30} />
          <div style={{ minWidth: 0 }}>
            <div className="row" style={{ gap: 8 }}><b>{s.what}</b><span className={`tone ${officer ? SEV[s.severity].cls : s.severity === 'major' ? 'accent' : 'neutral'}`}>{officer ? SEV[s.severity].officer : SEV[s.severity].raider}</span></div>
            <div className="muted" style={{ fontSize: 13 }}>{s.why}</div>
          </div>
        </div>
      ))}
    </div>
  );
}

function Checklist({ rules, officer }: { rules: Rule[]; officer: boolean }) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  return (
    <div className="stack" style={{ gap: 6 }}>
      {rules.map(r => {
        const met = r.value >= r.target - 0.005, isOpen = open[r.id] ?? (r.info ? r.items.length > 1 : !met);
        const colour = r.info ? '#8a8fa3' : met ? 'var(--good)' : officer ? (r.value >= r.target * 0.8 ? 'var(--warn)' : 'var(--bad)') : 'var(--accent)';
        return (
          <div key={r.id} className="rule">
            <button className="rule-head" aria-expanded={isOpen} onClick={() => setOpen(o => ({ ...o, [r.id]: !isOpen }))}>
              <span className="chev" aria-hidden="true">{isOpen ? '▾' : '▸'}</span>
              <span style={{ color: met && !r.info ? 'var(--good)' : 'var(--muted)', width: 14 }} aria-hidden="true">{r.info ? 'i' : met ? '✓' : '○'}</span>
              <span className="rule-name">{r.name}</span>
              <span className="rule-bar"><span className="track"><span className="fill" style={{ width: `${Math.min(1, r.value) * 100}%`, background: colour }} /><span className="mark" style={{ left: `${Math.min(1, r.target) * 100}%` }} title={`Target ${fmtPct(r.target)}`} /></span></span>
              <b className="num" style={{ width: 42, textAlign: 'right' }}>{fmtPct(r.value)}</b>
            </button>
            {isOpen && (
              <div className="rule-body">
                <div className="muted small" style={{ marginBottom: 4 }}>{r.why}{r.info ? '' : ` Target: ${fmtPct(r.target)}.`}</div>
                {r.items.map((it, i) => (
                  <div key={i} className="row" style={{ gap: 8, padding: '2px 0', flexWrap: 'wrap' }}>
                    {it.icon !== undefined && <Icon file={it.icon} size={16} />}
                    <span style={{ flex: '1 0 auto' }}>{it.label}</span>
                    <span className={it.na ? 'faint' : it.value >= r.target - 0.005 ? 'cell-yes' : 'muted'} style={{ textAlign: 'right', marginLeft: 'auto' }}>{it.text}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** What was pressed and when: boss abilities, cooldowns, DoT bands and each button on its own line. */
function CastTimeline({ v }: { v: KillReview }) {
  const tip = useTip();
  const colour = CLASS_COLOUR[v.row.cls] || '#ccc';
  const rows: { kind: 'head' | 'boss' | 'cd' | 'dot' | 'cast' | 'proc'; label: string; icon?: string; times?: number[]; bands?: [number, number][] }[] = [];
  if (v.boss.length) { rows.push({ kind: 'head', label: 'Boss' }); v.boss.forEach(l => rows.push({ kind: 'boss', label: l.ability, icon: l.icon, times: l.times })); }
  if (v.cds.length) { rows.push({ kind: 'head', label: 'Cooldowns' }); v.cds.forEach(l => rows.push({ kind: 'cd', label: l.ability, icon: l.icon, times: l.times })); }
  if (v.dots.length) { rows.push({ kind: 'head', label: 'DoTs ticking' }); v.dots.forEach(l => rows.push({ kind: 'dot', label: l.ability, icon: l.icon, bands: l.bands })); }
  if (v.pots?.length) { rows.push({ kind: 'head', label: 'Potions and items' }); v.pots.forEach(l => rows.push({ kind: 'cd', label: l.ability, icon: l.icon, times: l.times })); }
  if (v.procs?.length) { rows.push({ kind: 'head', label: 'Procs' }); v.procs.forEach(l => rows.push({ kind: 'proc', label: `${l.ability} ×${l.times.length}`, icon: l.icon, times: l.times })); }
  if (v.lanes.length) { rows.push({ kind: 'head', label: 'Casts' }); v.lanes.forEach(l => rows.push({ kind: 'cast', label: l.ability, icon: l.icon, times: l.times })); }
  const H = 22, AX = 20, pps = Math.max(3.2, Math.min(8, 900 / Math.max(30, v.dur)));
  const W = Math.ceil(v.dur * pps) + 16, x = (t: number) => 4 + t * pps;
  const y = (i: number) => AX + i * H;
  const total = AX + rows.length * H + 4;
  const step = v.dur > 420 ? 60 : v.dur > 150 ? 30 : 15;
  const ticks: number[] = []; for (let t = 0; t <= v.dur; t += step) ticks.push(t);
  const castTop = rows.findIndex(r => r.kind === 'cast'), castN = rows.filter(r => r.kind === 'cast').length;
  const on = (body: React.ReactNode) => ({ onMouseMove: (e: React.MouseEvent) => tip.show(e, body), onMouseLeave: tip.hide, onClick: (e: React.MouseEvent) => tip.show(e, body) });
  if (!rows.length) return null;
  return (
    <div className="tl">
      <div className="tl-labels" aria-hidden="true">
        <div style={{ height: AX }} />
        {rows.map((r, i) => r.kind === 'head'
          ? <div key={i} className="tl-head" style={{ height: H }}>{r.label}</div>
          : <div key={i} className="tl-label" style={{ height: H }} title={r.label}><Icon file={r.icon} size={14} /><span>{r.label}</span></div>)}
      </div>
      <div className="tl-scroll" tabIndex={0} role="img" aria-label={`Timeline of ${v.row.member}'s casts on ${v.row.boss}, ${mmss(v.dur)} long`}>
        <svg className="chart" width={W} height={total} viewBox={`0 0 ${W} ${total}`}>
          {ticks.map(t => <g key={t}><line className="grid-line" x1={x(t)} x2={x(t)} y1={AX - 4} y2={total} /><text x={x(t) + 3} y={12}>{mmss(t)}</text></g>)}
          {rows.map((r, i) => r.kind !== 'head' && <rect key={`bg${i}`} x={0} y={y(i) + 2} width={W} height={H - 4} fill="rgba(255,255,255,.025)" rx={3} />)}
          {castTop >= 0 && v.gaps.map(([s, e], i) => (
            <rect key={`g${i}`} x={x(s)} y={y(castTop)} width={(e - s) * pps} height={castN * H} fill="rgba(242,85,90,.13)" stroke="rgba(242,85,90,.35)" strokeDasharray="3 3" rx={3}
              {...on(<><b>Nothing pressed for {Math.round(e - s)}s</b><br />{mmss(s)} to {mmss(e)}</>)} />
          ))}
          {rows.map((r, i) => {
            if (r.kind === 'head') return null;
            if (r.kind === 'dot') return (r.bands || []).map(([s, e], k) => (
              <rect key={`${i}-${k}`} x={x(s)} y={y(i) + 6} width={Math.max(2, (Math.min(e, v.dur) - s) * pps - 1)} height={H - 12} rx={3} fill={colour} opacity={0.85}
                {...on(<><b>{r.label}</b> ticking<br />{mmss(s)} to {mmss(e)} ({Math.round(e - s)}s)</>)} />
            ));
            const c = r.kind === 'boss' ? '#f2555a' : r.kind === 'cd' ? '#ff9900' : colour;
            if (r.kind === 'proc') return (r.times || []).map((t, k) => (
              <circle key={`${i}-${k}`} cx={x(t)} cy={y(i) + H / 2} r={3.5} fill="#5fd0c5" {...on(<><b>{r.label.replace(/ ×\d+$/, '')}</b> came up at {mmss(t)}<br />A proc, not a button</>)} />
            ));
            return (r.times || []).map((t, k) => r.kind === 'cd'
              ? <path key={`${i}-${k}`} d={`M${x(t)} ${y(i) + 4} l6 ${H / 2 - 4} l-6 ${H / 2 - 4} l-6 -${H / 2 - 4} z`} fill={c} {...on(<><b>{r.label}</b> pressed at {mmss(t)}</>)} />
              : <rect key={`${i}-${k}`} x={x(t) - 1.5} y={y(i) + 5} width={3} height={H - 10} rx={1.5} fill={c} {...on(<><b>{r.label}</b> at {mmss(t)}{r.kind === 'boss' ? ' (boss)' : ''}</>)} />);
          })}
          {(v.row.died || v.row.wiped) && v.alive < v.dur && <g><line x1={x(v.alive)} x2={x(v.alive)} y1={AX - 4} y2={total} stroke="#f2555a" strokeWidth={2} /><text x={x(v.alive) + 4} y={total - 4} style={{ fill: '#f2555a' }}>{v.row.wiped ? 'down (wipe)' : 'died'}</text></g>}
        </svg>
      </div>
      {tip.node}
    </div>
  );
}

/** Where the damage (or healing) came from on this attempt: share of the total, the amount, and how often it was pressed. */
function ByAbility({ a, v }: { a: Analysis; v: KillReview }) {
  const r = v.row, list = r.by || [], total = r.role === 'Healer' ? r.hps * r.dur : r.dps * r.dur, top = Math.max(1, ...list.map(x => x[1]));
  const times = useMemo(() => castTimes(a, r), [a, r]);
  return (
    <div className="byabil">
      {list.map(([name, amt]) => {
        const n = times[name]?.length || 0;
        return (
          <div key={name} className="byabil-row" title={`${name}: ${fmtNum(amt)} in total${n ? `, pressed ${n} time${n === 1 ? '' : 's'} (${fmtNum(Math.round(amt / n))} each)` : ''}`}>
            <Icon file={a.icons[name]} size={20} />
            <span className="byabil-name">{name}</span>
            <span className="byabil-bar"><span style={{ width: `${(amt / top) * 100}%` }} /></span>
            <span className="num small">{total > 0 ? fmtPct(Math.min(1, amt / total)) : ''}</span>
            <span className="num small muted">{fmtK(amt)}</span>
            <span className="num small faint">{n ? `×${n}` : ''}</span>
          </div>
        );
      })}
    </div>
  );
}

/** The last seconds before a death, from Warcraft Logs' own death table. */
function DeathRecap({ a, d, wiped }: { a: Analysis; d: DeathInfo; wiped: boolean }) {
  const c = d.recap!;
  return (
    <div className="recap">
      <p style={{ margin: '0 0 6px' }}>Went down at <b>{mmss(d.t)}</b>{d.killingBlow ? <> to <b>{d.cause}</b></> : ''}.{wiped ? ' The wipe was already under way, so this one is not counted.' : ''}</p>
      <p className="small muted" style={{ margin: '0 0 6px' }}>In the last {c.win >= 10 ? Math.round(c.win) : c.win.toFixed(1)} seconds: <b style={{ color: 'var(--text)' }}>{fmtK(c.total)}</b> damage taken, <b style={{ color: 'var(--text)' }}>{fmtK(c.healed)}</b> healing received.</p>
      {c.took.map(([name, amt]) => (
        <div key={name} className="byabil-row recap-row"><Icon file={a.icons[name]} size={20} /><span className="byabil-name">{name}</span><span className="byabil-bar bad"><span style={{ width: `${(amt / Math.max(1, c.took[0][1])) * 100}%` }} /></span><span className="num small">{fmtK(amt)}</span></div>
      ))}
      <p className="small" style={{ margin: '8px 0 0' }}>{c.saves.length ? <><span className="tone good">✓</span> Used {[...new Set(c.saves)].join(' and ')} before going down.</> : <span className="muted">No healthstone or healing potion in that window.</span>}</p>
    </div>
  );
}

function Attempt({ a, v, officer }: { a: Analysis; v: KillReview; officer: boolean }) {
  const r = v.row;
  const death = v.pull ? [...v.pull.deaths, ...(v.pull.wipeDeaths || [])].find(d => d.player === r.player) : undefined;
  return (
    <div className="stack" style={{ gap: 14, padding: '4px 0 10px' }}>
      {v.idle && <p className="muted small" style={{ margin: 0 }}>Almost nothing was pressed on this attempt, which usually means a false pull or waiting out a reset. It isn't scored and has no suggestions.</p>}
      <div className="grid tiles">
        <Stat label={r.role === 'Healer' ? 'HPS' : 'DPS'} value={fmtNum(r.role === 'Healer' ? r.hps : r.dps)} sub={r.perf !== null ? `${fmtPct(r.perf)} of ${r.perfVs || 'class'} average` : undefined} />
        {r.kill && <Stat label="WCL percentile" value={<PctText p={r.pct} />} sub="same spec, all of Forever" />}
        {v.dps && <Stat label="Active" value={fmtPct(r.active)} sub="of the time alive" />}
        {v.hasCasts && <Stat label="Casts a minute" value={v.castsPerMin.toFixed(1)} sub={v.peer ? `compared with ${v.peer.member}` : v.top ? 'top of the spec here' : undefined} />}
        <Stat label="Avoidable damage" value={fmtK(v.avoidable)} sub={`raid middle ${fmtK(v.avoidableMedian)}`} />
        {v.healer && <Stat label="Mana left" value={fmtPct(v.healer.end)} sub={v.healer.timing} />}
      </div>
      <div className="grid two">
        <div><div className="area" style={{ marginBottom: 6 }}>Checklist</div><Checklist rules={v.rules} officer={officer} /></div>
        <div><div className="area" style={{ marginBottom: 6 }}>Suggestions{v.peer ? <span className="faint" style={{ textTransform: 'none', letterSpacing: 0 }}> · measured against {v.peer.member}, best {r.spec.replace('-', ' ')} on this boss</span> : ''}</div><Suggestions items={v.suggestions} officer={officer} v={v} /></div>
      </div>
      {(r.by?.length || death?.recap) && (
        <div className="grid two">
          {r.by?.length ? <div><div className="area" style={{ marginBottom: 6 }}>{r.role === 'Healer' ? 'Healing by spell' : 'Damage by ability'}</div><ByAbility a={a} v={v} /></div> : <div />}
          {death?.recap && <div><div className="area" style={{ marginBottom: 6 }}>Death recap</div><DeathRecap a={a} d={death} wiped={!r.died} /></div>}
        </div>
      )}
      {v.hasCasts
        ? <div><div className="area" style={{ marginBottom: 6 }}>Timeline <span className="faint" style={{ textTransform: 'none', letterSpacing: 0 }}>· hover or tap a mark · red boxes are pauses</span></div><CastTimeline v={v} /></div>
        : <p className="muted small" style={{ margin: 0 }}>{r.dur < 30 ? 'Attempts under 30 seconds have no cast timeline.' : a.hasCasts && !r.kill && !a.hasWipeCasts ? 'This night was analysed before wipes had cast timelines. Run it again on Analyse to add them.' : 'No casts were logged for this attempt.'}</p>}
    </div>
  );
}

export function FightBreakdown({ a, p, rows, sets, openBoss, openReplay }: { a: Analysis; p: PlayerSummary; rows: Row[]; sets: Record<string, Set<string>>; openBoss?: (b: string) => void; openReplay?: (pullKey: string) => void }) {
  const { officer } = useApp();
  const [openB, setOpenB] = useState<Record<string, boolean>>({});
  const [openA, setOpenA] = useState<Record<string, boolean>>({});
  const bosses = useMemo(() => {
    const names = a.bossOrder.filter(b => rows.some(r => r.boss === b));
    return names.map(b => {
      const at = rows.filter(r => r.boss === b).sort((x, y) => x.pull - y.pull).map(r => reviewKill(a, p, r, sets));
      return { boss: b, attempts: at, avg: mean(at.filter(v => v.score !== null).map(v => v.score!)), kills: at.filter(v => v.row.kill).length };
    });
  }, [a, p, rows, sets]);
  if (!a.hasCasts) return (
    <Card title="Fight by fight"><p className="muted" style={{ margin: 0 }}>This night was analysed before the fight-by-fight breakdown existed. Paste the same links on Analyse and run it again to fill this in.</p></Card>
  );
  if (!bosses.length) return null;
  const all = (open: boolean) => { setOpenB(Object.fromEntries(bosses.map(b => [b.boss, open]))); if (!open) setOpenA({}); };
  const night = mean(bosses.filter(b => b.avg !== null).map(b => b.avg!));
  return (
    <Card title="Fight by fight" sub="Every boss attempt on its own: a checklist of the basics with a score, suggestions in order of how much they matter, and a timeline of what was pressed. Open a boss, then an attempt."
      actions={<span className="row no-print" style={{ gap: 6 }}><Score value={night === null ? null : Math.round(night)} officer={officer} /><button className="btn small" onClick={() => all(true)}>Expand all</button><button className="btn small" onClick={() => all(false)}>Collapse all</button></span>}>
      <div className="stack" style={{ gap: 8 }}>
        {bosses.map(b => {
          const isOpen = !!openB[b.boss];
          return (
            <div key={b.boss} className={`fold ${isOpen ? 'open' : ''}`}>
              <button className="fold-head" aria-expanded={isOpen} onClick={() => setOpenB(o => ({ ...o, [b.boss]: !isOpen }))}>
                <span className="chev" aria-hidden="true">{isOpen ? '▾' : '▸'}</span>
                <BossIcon id={a.bossIds[b.boss]} size={26} />
                <span className="fold-title">{b.boss}</span>
                <span className="muted small">{b.attempts.length} attempt{b.attempts.length === 1 ? '' : 's'} · {b.kills ? `${b.kills} kill${b.kills === 1 ? '' : 's'}` : 'no kill'}</span>
                <span style={{ flex: 1 }} />
                <span className="row" style={{ gap: 4, flexWrap: 'nowrap' }} aria-hidden="true">{b.attempts.map(v => <span key={v.row.pullKey} className="pip" style={{ background: scoreTone(v.score, officer), opacity: v.row.kill ? 1 : 0.55 }} title={`Pull ${v.row.pull}: ${v.row.kill ? 'kill' : 'wipe'}${v.score !== null ? `, score ${v.score}` : ''}`} />)}</span>
                <span className="muted small hide-phone">average</span>
                <Score value={b.avg === null ? null : Math.round(b.avg)} officer={officer} big />
              </button>
              {isOpen && (
                <div className="fold-body">
                  {b.attempts.map(v => {
                    const r = v.row, k = r.pullKey, o = openA[k] ?? b.attempts.length === 1;
                    const top = v.suggestions[0];
                    return (
                      <div key={k} className={`fold inner ${o ? 'open' : ''}`}>
                        <button className="fold-head" aria-expanded={o} onClick={() => setOpenA(s => ({ ...s, [k]: !o }))}>
                          <span className="chev" aria-hidden="true">{o ? '▾' : '▸'}</span>
                          <span className="fold-title">Pull {r.pull}</span>
                          <span className={r.kill ? 'cell-yes' : 'muted'}>{r.kill ? 'Kill' : `Wipe${v.pull?.hpLeft !== null && v.pull?.hpLeft !== undefined ? ` at ${fmtPct(v.pull.hpLeft)}` : ''}`}</span>
                          <span className="muted small">{mmss(r.dur)}{r.role !== 'Tank' ? ` · ${fmtNum(r.role === 'Healer' ? r.hps : r.dps)} ${r.role === 'Healer' ? 'HPS' : 'DPS'}` : ''}{r.died && !r.wiped ? ` · died ${mmss(v.alive)}` : ''}</span>
                          <span style={{ flex: 1 }} />
                          {!o && top && <span className="muted small hide-phone" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 320 }}>{top.what}{v.suggestions.length > 1 ? ` +${v.suggestions.length - 1}` : ''}</span>}
                          <Score value={v.score} officer={officer} />
                        </button>
                        {o && <div className="fold-body">{openReplay && <button className="btn small no-print" style={{ marginBottom: 10 }} onClick={() => openReplay(v.row.pullKey)}>▶ Replay this attempt</button>}<Attempt a={a} v={v} officer={officer} /></div>}
                      </div>
                    );
                  })}
                  {openBoss && <button className="linklike small no-print" style={{ fontWeight: 500 }} onClick={() => openBoss(b.boss)}>Open the boss page for {b.boss}</button>}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </Card>
  );
}

/** "Before your next raid": the handful of things that would help most, gathered from every attempt of the night. */
export function NextRaid({ a, p, rows, sets }: { a: Analysis; p: PlayerSummary; rows: Row[]; sets: Record<string, Set<string>> }) {
  const items = useMemo(() => {
    const reviews = a.hasCasts ? rows.map(r => reviewKill(a, p, r, sets)) : [];
    const keys = new Set(rows.map(r => r.pullKey));
    return prepList(p, reviews, a.pulls.filter(x => keys.has(x.key)), p.gear);
  }, [a, p, rows, sets]);
  const TONE: Record<string, string> = { Prepare: 'accent', Play: 'neutral', Survive: 'neutral' };
  return (
    <Card title="Before your next raid" fold="playercard:before your next raid" sub="The few things that would help most, in order, gathered from every attempt of the night. The detail for each is in Fight by fight below.">
      {items.length === 0
        ? <p className="muted" style={{ margin: 0 }}><span className="tone good">✓</span> Nothing stands out. Consumables, enchants and the basics were all in place on this night.</p>
        : <div className="stack" style={{ gap: 0 }}>
          {items.map((x, i) => (
            <div key={i} className="sugg">
              <span className="prep-n">{i + 1}</span>
              <div style={{ minWidth: 0 }}>
                <div className="row" style={{ gap: 8 }}>{x.icon && <Icon file={x.icon} size={20} />}<b>{x.what}</b><span className={`tone ${TONE[x.kind]}`}>{x.kind}</span></div>
                <div className="muted" style={{ fontSize: 13 }}>{x.why}</div>
              </div>
            </div>
          ))}
        </div>}
    </Card>
  );
}
