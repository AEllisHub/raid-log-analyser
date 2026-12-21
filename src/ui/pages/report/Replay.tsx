/**
 * Replay of one pull, top-down: where everyone stood, their health, deaths and the boss's casts,
 * with play, pause, speed and a time slider. Loaded only when asked for (about six requests per pull).
 * Warcraft Logs has no map art for Forever's raids, so the room is drawn from where people have
 * stood on this boss, remembered in this browser and sharpened by every pull that is replayed.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Analysis, Pull } from '../../../analysis/types';
import { fetchReplay, type Replay, type ReplayActor } from '../../../api/fetchReplay';
import { Wcl } from '../../../api/wcl';
import { CLASS_COLOUR } from '../../../config/game';
import { GUILD } from '../../../config/guild';
import { load, remove, save } from '../../../store/db';
import { Card, TeamTag, Tone, fmtNum, fmtPct, fmtTime } from '../../components/ui';
import { teamIndex } from '../../derive';
import { useApp } from '../../state';

const CELL = 2.5; // yards per floor cell
const KEEP = 10; // replays kept in this browser
const SPEEDS = [0.5, 1, 2, 4, 8];

interface Unit { a: ReplayActor; member: string; role: string; colour: string; key: string; deaths: { t: number; until: number; cause: string; counted: boolean }[] }
interface Mark { t: number; kind: 'cast' | 'death' | 'wipe'; text: string; who?: string }

/** Index of the last sample at or before t (-1 if none). Samples are 5 numbers wide. */
function at(pts: number[], t: number) {
  let lo = 0, hi = pts.length / 5 - 1, r = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (pts[m * 5] <= t) { r = m; lo = m + 1; } else hi = m - 1; }
  return r;
}
/** Position and health at t: straight line between samples up to 8 s apart, otherwise the last known spot. */
function where(a: ReplayActor, t: number) {
  const p = a.pts, n = p.length / 5, i = at(p, t);
  if (i < 0) return { x: p[1], y: p[2], hp: p[3], f: p[4], age: p[0] - t, first: true };
  const j = i + 1;
  if (j < n && p[j * 5] - p[i * 5] <= 8) {
    const k = (t - p[i * 5]) / Math.max(0.001, p[j * 5] - p[i * 5]);
    return { x: p[i * 5 + 1] + (p[j * 5 + 1] - p[i * 5 + 1]) * k, y: p[i * 5 + 2] + (p[j * 5 + 2] - p[i * 5 + 2]) * k, hp: p[i * 5 + 3], f: p[i * 5 + 4], age: 0, first: false };
  }
  return { x: p[i * 5 + 1], y: p[i * 5 + 2], hp: p[i * 5 + 3], f: p[i * 5 + 4], age: t - p[i * 5], first: false };
}

async function loadReplay(apiKey: string, a: Analysis, pull: Pull): Promise<Replay> {
  const code = a.reports[pull.report].code, id = `replay|${code}|${pull.fightId}`;
  const saved = await load<Replay | null>(id, null);
  if (saved && saved.version === 1) return saved;
  const wcl = new Wcl({ apiBase: GUILD.apiBase, apiKey: apiKey || GUILD.defaultApiKey, concurrency: 3 });
  const r = await fetchReplay(wcl, code, pull.fightId, pull.start, pull.end, pull.boss);
  if (!r.actors.some(x => x.kind === 'player')) throw new Error('This log has no positions for that pull, so there is nothing to replay.');
  const index = (await load<string[]>('replayIndex', [])).filter(k => k !== id);
  index.push(id);
  while (index.length > KEEP) await remove(index.shift()!);
  await save('replayIndex', index);
  await save(id, r);
  return r;
}

export function ReplayPage({ a, pullKey, select, close, open, openPlayer }: { a: Analysis; pullKey: string; select?: string; close: () => void; open: (pullKey: string) => void; openPlayer: (k: string) => void }) {
  const app = useApp();
  const pull = a.pulls.find(p => p.key === pullKey);
  const [rep, setRep] = useState<Replay | null>(null);
  const [err, setErr] = useState('');
  const [floor, setFloor] = useState<Set<string>>(new Set());
  useEffect(() => {
    let live = true;
    setRep(null); setErr('');
    if (!pull) return;
    (async () => {
      try {
        const r = await loadReplay(app.settings.apiKey, a, pull);
        const fkey = `floor|${pull.boss}`;
        const cells = new Set<string>(await load<string[]>(fkey, []));
        const before = cells.size;
        for (const x of r.actors) if (x.kind === 'player') for (let i = 0; i < x.pts.length; i += 5) cells.add(`${Math.round(x.pts[i + 1] / CELL)},${Math.round(x.pts[i + 2] / CELL)}`);
        if (cells.size !== before && cells.size < 20000) save(fkey, [...cells]);
        if (live) { setFloor(cells); setRep(r); }
      } catch (e: any) { if (live) setErr(e?.message || String(e)); }
    })();
    return () => { live = false; };
  }, [pullKey]);

  if (!pull) return <Card title="Replay"><p className="muted">That pull isn't in this night.</p><button className="btn" onClick={close}>Back</button></Card>;
  const same = a.pulls.filter(p => p.boss === pull.boss && p.team === pull.team);
  const idx = same.findIndex(p => p.key === pull.key);
  return (
    <div className="stack">
      <div className="row" style={{ justifyContent: 'space-between', gap: 10 }}>
        <div className="row" style={{ gap: 10 }}>
          <button className="btn small" onClick={close}>← Back</button>
          <h2 style={{ fontSize: 20 }}>Replay · {pull.boss}</h2>
          <TeamTag team={pull.team} index={teamIndex(a, pull.team)} />
          <span className="muted">Pull {pull.pull}</span>
          {pull.kill ? <Tone tone="good">Kill</Tone> : <Tone tone="neutral">Wipe{pull.hpLeft !== null ? ` at ${fmtPct(pull.hpLeft)}` : ''}</Tone>}
        </div>
        <div className="row" style={{ gap: 6 }}>
          <button className="btn small" disabled={idx <= 0} onClick={() => open(same[idx - 1].key)}>Previous attempt</button>
          <button className="btn small" disabled={idx < 0 || idx >= same.length - 1} onClick={() => open(same[idx + 1].key)}>Next attempt</button>
        </div>
      </div>
      {err && <Card title="Couldn't load this replay"><p role="alert" style={{ color: 'var(--warn)' }}>{err}</p><p className="muted small">A replay asks Warcraft Logs for the pull's positions, so it needs a connection and a little of the hourly allowance.</p></Card>}
      {!rep && !err && <Card title="Loading the replay"><p className="muted" role="status">Asking Warcraft Logs where everyone stood in this pull…</p></Card>}
      {rep && <Player key={pullKey} a={a} pull={pull} rep={rep} floor={floor} select={select} openPlayer={openPlayer} />}
    </div>
  );
}

function Player({ a, pull, rep, floor, select, openPlayer }: { a: Analysis; pull: Pull; rep: Replay; floor: Set<string>; select?: string; openPlayer: (k: string) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(2);
  const [names, setNames] = useState(true);
  const [size, setSize] = useState({ w: 800, h: 560 });
  const tRef = useRef(0);

  const units = useMemo<Unit[]>(() => {
    const rows = a.rows.filter(r => r.pullKey === pull.key);
    const dead = [...pull.deaths.map(d => ({ ...d, counted: true })), ...(pull.wipeDeaths || []).map(d => ({ ...d, counted: false }))];
    return rep.actors.map(x => {
      const row = rows.find(r => r.player === x.name);
      const deaths = x.kind !== 'player' ? [] : dead.filter(d => d.player === x.name).map(d => {
        // Back up only if the log shows them alive again later (a battle res).
        let until = Infinity;
        for (let i = 0; i < x.pts.length; i += 5) if (x.pts[i] > d.t + 3 && x.pts[i + 3] > 0) { until = x.pts[i]; break; }
        return { t: d.t, until, cause: d.cause, counted: d.counted };
      });
      return { a: x, member: row?.member || x.name, role: row?.role || '', colour: x.kind === 'player' ? CLASS_COLOUR[row?.cls || x.cls] || '#ddd' : x.kind === 'boss' ? '#ff9900' : '#d9534f', key: `${pull.team}|${x.name}`, deaths };
    });
  }, [rep, pull.key]);
  const players = useMemo(() => units.filter(u => u.a.kind === 'player').sort((x, y) => roleOrder(x.role) - roleOrder(y.role) || x.member.localeCompare(y.member)), [units]);
  const boss = useMemo(() => units.filter(u => u.a.kind === 'boss').sort((x, y) => y.a.maxHp - x.a.maxHp)[0], [units]);
  const [sel, setSel] = useState<string | null>(() => units.find(u => u.key === select)?.a.key || null);
  const selected = units.find(u => u.a.key === sel) || null;

  const marks = useMemo<Mark[]>(() => {
    const m: Mark[] = [];
    Object.entries(pull.bossCasts || {}).forEach(([name, ts]) => ts.forEach(s => m.push({ t: s, kind: 'cast', text: name })));
    pull.deaths.forEach(d => m.push({ t: d.t, kind: 'death', text: `${d.member} died${d.cause ? ` (${d.cause})` : ''}`, who: d.player }));
    (pull.wipeDeaths || []).forEach(d => m.push({ t: d.t, kind: 'wipe', text: `${d.member} went down in the wipe`, who: d.player }));
    return m.filter(x => x.t >= 0 && x.t <= rep.dur).sort((x, y) => x.t - y.t);
  }, [rep, pull.key]);

  // The floor to draw: cells with at least two neighbours, so one stray step doesn't leave a lone blob.
  const cells = useMemo(() => {
    const out: [number, number][] = [];
    floor.forEach(c => {
      const [cx, cy] = c.split(',').map(Number);
      let n = 0;
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) if ((dx || dy) && floor.has(`${cx + dx},${cy + dy}`)) n++;
      if (n >= 2) out.push([cx * CELL, cy * CELL]);
    });
    return out;
  }, [floor]);

  // World (x north, y west, in yards) to a top-down view with north up. The view frames where the raid
  // spent the pull (2nd to 98th percentile), so a corpse run or one far-off player can't shrink everyone to a dot.
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const view = useMemo(() => {
    const xs: number[] = [], ys: number[] = [];
    for (const u of rep.actors) if (u.kind === 'player') for (let i = 0; i < u.pts.length; i += 5) { xs.push(u.pts[i + 1]); ys.push(u.pts[i + 2]); }
    xs.sort((m, n) => m - n); ys.sort((m, n) => m - n);
    const q = (v: number[], f: number) => v[Math.min(v.length - 1, Math.max(0, Math.round((v.length - 1) * f)))] ?? 0;
    const pad = 12, x0 = q(xs, 0.02) - pad, x1 = q(xs, 0.98) + pad, y0 = q(ys, 0.02) - pad, y1 = q(ys, 0.98) + pad;
    const scale = Math.min(size.w / (y1 - y0), size.h / (x1 - x0)) * zoom;
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    return { scale, sx: (wy: number) => size.w / 2 + pan.x + (cy - wy) * scale, sy: (wx: number) => size.h / 2 + pan.y + (cx - wx) * scale };
  }, [rep, size.w, size.h, zoom, pan.x, pan.y]);
  const zoomBy = (f: number) => setZoom(z => { const n = Math.max(0.5, Math.min(8, z * f)); setPan(p => ({ x: p.x * (n / z), y: p.y * (n / z) })); return n; });
  const drag = useRef<{ x: number; y: number; px: number; py: number; moved: boolean } | null>(null);

  // Size the canvas to its box.
  useEffect(() => {
    const el = canvas.current?.parentElement;
    if (!el) return;
    const fit = () => { const w = el.clientWidth; setSize({ w, h: Math.round(Math.max(300, Math.min(w * 0.72, window.innerHeight * 0.68))) }); };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Wheel zooms the map without also scrolling the page.
  useEffect(() => {
    const cv = canvas.current;
    if (!cv) return;
    const on = (e: WheelEvent) => { e.preventDefault(); zoomBy(e.deltaY < 0 ? 1.2 : 1 / 1.2); };
    cv.addEventListener('wheel', on, { passive: false });
    return () => cv.removeEventListener('wheel', on);
  }, []);

  // The clock.
  useEffect(() => {
    if (!playing) return;
    let raf = 0, prev = performance.now();
    const tick = (now: number) => {
      const next = Math.min(rep.dur, tRef.current + ((now - prev) / 1000) * speed);
      prev = now; tRef.current = next; setT(next);
      if (next >= rep.dur) { setPlaying(false); return; }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, speed, rep.dur]);
  const seek = (v: number) => { const c = Math.max(0, Math.min(rep.dur, v)); tRef.current = c; setT(c); };
  const toggle = () => { if (!playing && tRef.current >= rep.dur) seek(0); setPlaying(p => !p); };

  // Keyboard: space plays or pauses, arrows step 5 seconds (only when not typing or on a button).
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || tag === 'BUTTON' || tag === 'A') return;
      if (e.key === ' ') { e.preventDefault(); toggle(); }
      else if (e.key === 'ArrowLeft') seek(tRef.current - 5);
      else if (e.key === 'ArrowRight') seek(tRef.current + 5);
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  });

  const stateOf = (u: Unit, time: number) => {
    const w = where(u.a, time);
    const d = u.deaths.find(x => time >= x.t && time < x.until);
    return { ...w, dead: !!d || (u.a.kind !== 'player' && w.hp <= 0 && !w.first), death: d };
  };
  /** Enemies appear from their first sample and leave a few seconds after their last. */
  const shown = (u: Unit, time: number) => u.a.kind === 'player' || (time >= u.a.pts[0] - 1 && time <= u.a.pts[u.a.pts.length - 5] + (u.a.kind === 'boss' ? 1e9 : 4));

  // Draw.
  useEffect(() => {
    const cv = canvas.current;
    if (!cv) return;
    const dpr = window.devicePixelRatio || 1;
    if (cv.width !== Math.round(size.w * dpr) || cv.height !== Math.round(size.h * dpr)) { cv.width = Math.round(size.w * dpr); cv.height = Math.round(size.h * dpr); }
    const g = cv.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = '#131316'; g.fillRect(0, 0, size.w, size.h);
    // The room: every spot someone has stood, drawn as overlapping discs with a lighter rim.
    const r = CELL * 1.5 * view.scale, TAU = Math.PI * 2;
    const spots = cells.map(([wx, wy]) => [view.sx(wy), view.sy(wx)]).filter(([x, y]) => x > -r - 4 && y > -r - 4 && x < size.w + r + 4 && y < size.h + r + 4);
    g.fillStyle = '#3d3d47'; g.beginPath(); spots.forEach(([x, y]) => { g.moveTo(x + r + 2.5, y); g.arc(x, y, r + 2.5, 0, TAU); }); g.fill();
    g.fillStyle = '#25252b'; g.beginPath(); spots.forEach(([x, y]) => { g.moveTo(x + r, y); g.arc(x, y, r, 0, TAU); }); g.fill();
    // 10-yard grid and scale bar.
    g.strokeStyle = 'rgba(255,255,255,.035)'; g.lineWidth = 1; g.beginPath();
    const step = 10 * view.scale;
    for (let x = (view.sx(0) % step + step) % step; x < size.w; x += step) { g.moveTo(x, 0); g.lineTo(x, size.h); }
    for (let y = (view.sy(0) % step + step) % step; y < size.h; y += step) { g.moveTo(0, y); g.lineTo(size.w, y); }
    g.stroke();
    g.strokeStyle = '#8a8a94'; g.lineWidth = 2; g.beginPath(); g.moveTo(14, size.h - 14); g.lineTo(14 + step, size.h - 14); g.stroke();
    g.fillStyle = '#8a8a94'; g.font = '11px Montserrat, system-ui, sans-serif'; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.fillText('10 yards', 14, size.h - 20);
    g.fillText('N ↑', 14, 20);

    const label = (text: string, x: number, y: number, colour: string, bold = false) => {
      g.font = `${bold ? '600 ' : ''}11px Montserrat, system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
      g.lineWidth = 3; g.strokeStyle = 'rgba(10,10,12,.85)'; g.strokeText(text, x, y); g.fillStyle = colour; g.fillText(text, x, y);
    };
    // The selected player's last 12 seconds as a trail.
    if (selected) {
      g.strokeStyle = selected.colour; g.globalAlpha = 0.55; g.lineWidth = 2; g.beginPath();
      let started = false;
      for (let s = Math.max(0, t - 12); s <= t; s += 0.25) { const w = where(selected.a, s); const x = view.sx(w.y), y = view.sy(w.x); if (started) g.lineTo(x, y); else { g.moveTo(x, y); started = true; } }
      g.stroke(); g.globalAlpha = 1;
    }
    const order = [...units].sort((x, y) => rank(x, sel) - rank(y, sel));
    for (const u of order) {
      if (!shown(u, t)) continue;
      const s = stateOf(u, t);
      const x = view.sx(s.y), y = view.sy(s.x);
      if (x < -20 || y < -20 || x > size.w + 20 || y > size.h + 20) continue;
      const isSel = u.a.key === sel;
      if (u.a.kind === 'player') {
        const rad = isSel ? 8.5 : 7;
        if (s.dead) {
          g.strokeStyle = u.colour; g.globalAlpha = 0.6; g.lineWidth = 2.5; g.beginPath(); g.moveTo(x - 5, y - 5); g.lineTo(x + 5, y + 5); g.moveTo(x + 5, y - 5); g.lineTo(x - 5, y + 5); g.stroke(); g.globalAlpha = 1;
        } else {
          g.fillStyle = u.colour; g.beginPath(); g.arc(x, y, rad, 0, 7); g.fill();
          g.lineWidth = isSel ? 2.5 : 1.5; g.strokeStyle = isSel ? '#fff' : '#0e0e10'; g.stroke();
          if (s.hp < 0.995) { g.fillStyle = '#0e0e10'; g.fillRect(x - 10, y + rad + 3, 20, 4); g.fillStyle = s.hp > 0.5 ? '#4cc38a' : s.hp > 0.25 ? '#f5c451' : '#f2555a'; g.fillRect(x - 9, y + rad + 4, 18 * s.hp, 2); }
        }
        if (isSel) { g.strokeStyle = '#fff'; g.lineWidth = 1; g.globalAlpha = 0.5; g.beginPath(); g.arc(x, y, 14, 0, 7); g.stroke(); g.globalAlpha = 1; }
        if (names || isSel) label(u.member, x, y - rad - 5, s.dead ? '#8a8a94' : '#ececec', isSel);
      } else {
        const big = u.a.kind === 'boss', rad = big ? 13 : 7;
        g.globalAlpha = s.dead ? 0.35 : 1;
        g.fillStyle = u.colour; g.beginPath(); g.moveTo(x, y - rad); g.lineTo(x + rad, y); g.lineTo(x, y + rad); g.lineTo(x - rad, y); g.closePath(); g.fill();
        g.lineWidth = isSel ? 2.5 : 1.5; g.strokeStyle = isSel ? '#fff' : '#0e0e10'; g.stroke();
        if (big && !s.dead) { // facing: 0 is north, turning towards west
          g.strokeStyle = '#ffd08a'; g.lineWidth = 2; g.beginPath(); g.moveTo(x, y); g.lineTo(x - Math.sin(s.f) * 22, y - Math.cos(s.f) * 22); g.stroke();
        }
        g.globalAlpha = 1;
        if (big || isSel || names) label(`${u.a.name}${s.dead ? '' : ` ${Math.round(s.hp * 100)}%`}`, x, y + rad + 14, big ? '#ffb347' : '#e9a09d', big);
        if (big) {
          const c = marks.filter(m => m.kind === 'cast' && m.t <= t && t - m.t < 3).pop();
          if (c) { g.strokeStyle = '#ff9900'; g.globalAlpha = 1 - (t - c.t) / 3; g.lineWidth = 2; g.beginPath(); g.arc(x, y, 16 + (t - c.t) * 14, 0, 7); g.stroke(); g.globalAlpha = 1; label(c.text, x, y - rad - 8, '#ffd08a', true); }
        }
      }
    }
  }, [t, size.w, size.h, view, units, sel, names, cells]);

  const pick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (drag.current?.moved) return;
    const box = e.currentTarget.getBoundingClientRect(), mx = e.clientX - box.left, my = e.clientY - box.top;
    let best: Unit | null = null, bd = 18;
    for (const u of units) { if (!shown(u, t)) continue; const s = stateOf(u, t); const d = Math.hypot(view.sx(s.y) - mx, view.sy(s.x) - my); if (d < bd) { bd = d; best = u; } }
    setSel(best ? best.a.key : null);
  };

  const recent = marks.filter(m => m.t <= t).slice(-4).reverse();
  const next = marks.find(m => m.t > t);
  const alive = players.filter(u => !stateOf(u, t).dead).length;
  const bossNow = boss && shown(boss, t) ? stateOf(boss, t) : null;
  const selState = selected ? stateOf(selected, t) : null;
  const selLog = selected ? selected.a.log.filter(l => l[0] <= t && l[0] > t - 20).slice(-9).reverse() : [];

  return (
    <div className="replay">
      <div className="replay-main">
        <div className="replay-stage" style={{ position: 'relative' }}>
          <div className="replay-zoom no-print">
            <button className="btn small" onClick={() => zoomBy(1.4)} aria-label="Zoom in">+</button>
            <button className="btn small" onClick={() => zoomBy(1 / 1.4)} aria-label="Zoom out">−</button>
            <button className="btn small" onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); }}>Fit</button>
          </div>
          <canvas ref={canvas} style={{ width: '100%', height: size.h, display: 'block', borderRadius: 8, cursor: 'grab', touchAction: 'none' }} onClick={pick} role="img"
            onPointerDown={e => { drag.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y, moved: false }; e.currentTarget.setPointerCapture(e.pointerId); }}
            onPointerMove={e => { const d = drag.current; if (!d || !(e.buttons & 1) && e.pointerType === 'mouse') return; const dx = e.clientX - d.x, dy = e.clientY - d.y; if (d.moved || Math.hypot(dx, dy) > 5) { d.moved = true; setPan({ x: d.px + dx, y: d.py + dy }); } }}
            onPointerUp={() => { const d = drag.current; if (d) setTimeout(() => { if (drag.current === d) drag.current = null; }, 0); }}
            aria-label={`Top-down replay of ${pull.boss}, ${fmtTime(t)} of ${fmtTime(rep.dur)}. ${alive} of ${players.length} players alive.`} />
        </div>
        <div className="replay-bar">
          <button className="btn primary" onClick={toggle} aria-label={playing ? 'Pause' : 'Play'} style={{ minWidth: 76 }}>{playing ? '❚❚ Pause' : '▶ Play'}</button>
          <span className="replay-time">{fmtTime(t)} <span className="faint">/ {fmtTime(rep.dur)}</span></span>
          <div className="replay-seek">
            <input type="range" min={0} max={rep.dur} step={0.1} value={t} onChange={e => seek(Number(e.target.value))} aria-label="Time in the pull" />
            <div className="replay-marks" aria-hidden="true">
              {marks.map((m, i) => <button key={i} tabIndex={-1} className={`replay-mark ${m.kind}`} style={{ left: `${(m.t / rep.dur) * 100}%` }} title={`${fmtTime(m.t)} ${m.text}`} onClick={() => { seek(Math.max(0, m.t - 2)); if (m.who) { const u = units.find(x => x.a.name === m.who); if (u) setSel(u.a.key); } }} />)}
            </div>
          </div>
          <label className="row small muted" style={{ gap: 4 }}>Speed
            <select className="input small" value={speed} onChange={e => setSpeed(Number(e.target.value))}>{SPEEDS.map(s => <option key={s} value={s}>{s}×</option>)}</select>
          </label>
          <label className="row small muted" style={{ gap: 4 }}><input type="checkbox" checked={names} onChange={e => setNames(e.target.checked)} /> Names</label>
        </div>
        <div className="replay-feed" aria-live="off">
          <span className="muted small">Marks under the slider: <span style={{ color: 'var(--accent)' }}>orange</span> boss casts, <span style={{ color: 'var(--bad)' }}>red</span> deaths, grey deaths once a wipe was under way. Click one to jump there. Space plays or pauses, the arrow keys step 5 seconds. Drag the map to move it; the mouse wheel or + and − zoom.</span>
          <div className="replay-events">
            {next && <div className="faint small">Next: {fmtTime(next.t)} {next.text}</div>}
            {recent.map((m, i) => <button key={`${m.t}${m.text}${i}`} className="linklike small" style={{ display: 'block', textAlign: 'left', color: m.kind === 'cast' ? 'var(--accent)' : m.kind === 'death' ? 'var(--bad)' : 'var(--muted)', opacity: 1 - i * 0.18 }} onClick={() => seek(Math.max(0, m.t - 2))}>{fmtTime(m.t)} {m.text}</button>)}
          </div>
        </div>
      </div>
      <div className="replay-side">
        <Card title={selected ? (selected.a.kind === 'player' ? selected.member : selected.a.name) : 'Pick a player'} sub={selected ? (selected.a.kind === 'player' ? `${selected.a.name} · ${selected.a.cls}${selected.role ? ` · ${selected.role}` : ''}` : selected.a.kind === 'boss' ? 'Boss' : 'Enemy') : 'Click a dot on the map or a name below to follow them: health, what they pressed and what hit them.'}>
          {selected && selState && (
            <div className="stack" style={{ gap: 8 }}>
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <span>{selState.dead ? <b style={{ color: 'var(--muted)' }}>{selected.a.kind === 'player' ? `Down since ${fmtTime(selState.death?.t)}${selState.death?.cause ? ` (${selState.death.cause})` : ''}` : 'Dead'}</b> : <>Health <b>{Math.round(selState.hp * 100)}%</b>{selected.a.maxHp ? <span className="muted small"> of {fmtNum(selected.a.maxHp)}</span> : null}</>}</span>
                <span className="row" style={{ gap: 6 }}>
                  {selected.a.kind === 'player' && <button className="btn small" onClick={() => openPlayer(selected.key)}>Report card</button>}
                  <button className="btn small" onClick={() => setSel(null)} aria-label="Stop following">✕</button>
                </span>
              </div>
              <div className="replay-hp" style={{ height: 8 }}><span style={{ width: `${selState.dead ? 0 : selState.hp * 100}%`, background: selState.hp > 0.5 ? 'var(--good)' : selState.hp > 0.25 ? 'var(--warn)' : 'var(--bad)' }} /></div>
              <div className="small">
                {selLog.length === 0 && <span className="faint">Nothing in the last 20 seconds.</span>}
                {selLog.map((l, i) => <div key={i} className="row" style={{ justifyContent: 'space-between', gap: 8, flexWrap: 'nowrap', opacity: 1 - i * 0.08 }}><span><span className="faint">{fmtTime(l[0])}</span> {l[1] === 'c' ? 'Used ' : 'Hit by '}<span style={{ color: l[1] === 'c' ? 'var(--text)' : '#ff8f93' }}>{l[2]}</span></span>{l[3] > 0 && <b style={{ color: '#ff8f93' }}>{fmtNum(l[3])}</b>}</div>)}
              </div>
            </div>
          )}
        </Card>
        <Card title="Raid" sub={`${alive} of ${players.length} alive${bossNow ? ` · boss ${bossNow.dead ? 'dead' : `${Math.round(bossNow.hp * 100)}%`}` : ''}`}>
          <div className="replay-roster">
            {boss && <RosterRow u={boss} label={boss.a.name} s={stateOf(boss, t)} on={sel === boss.a.key} pick={() => setSel(boss.a.key)} />}
            {players.map(u => <RosterRow key={u.a.key} u={u} label={u.member} s={stateOf(u, t)} on={sel === u.a.key} pick={() => setSel(sel === u.a.key ? null : u.a.key)} />)}
          </div>
        </Card>
        <p className="muted small" style={{ margin: 0 }}>The room is drawn from where people have stood on this boss, so it fills in as more pulls are replayed. Positions only update when someone does or takes something, so a player who stands still and idle may lag a little.</p>
      </div>
    </div>
  );
}

const roleOrder = (r: string) => (r === 'Tank' ? 0 : r === 'Healer' ? 1 : r === 'Melee' ? 2 : 3);
/** Draw order: enemies under players, the selected unit last. */
const rank = (u: Unit, sel: string | null) => (u.a.key === sel ? 3 : u.a.kind === 'player' ? 2 : u.a.kind === 'boss' ? 1 : 0);

function RosterRow({ u, label, s, on, pick }: { u: Unit; label: string; s: { hp: number; dead: boolean }; on: boolean; pick: () => void }) {
  return (
    <button className={`replay-row ${on ? 'on' : ''}`} onClick={pick} aria-pressed={on} title={u.a.kind === 'player' ? `${u.a.name} (${u.role || u.a.cls})` : u.a.name}>
      <span className="replay-dot" style={{ background: u.colour, borderRadius: u.a.kind === 'player' ? '50%' : 2, transform: u.a.kind === 'player' ? undefined : 'rotate(45deg)' }} />
      <span className="replay-name" style={{ color: s.dead ? 'var(--faint)' : u.colour, textDecoration: s.dead ? 'line-through' : undefined }}>{label}</span>
      <span className="replay-hp"><span style={{ width: `${s.dead ? 0 : s.hp * 100}%`, background: s.hp > 0.5 ? 'var(--good)' : s.hp > 0.25 ? 'var(--warn)' : 'var(--bad)' }} /></span>
    </button>
  );
}
