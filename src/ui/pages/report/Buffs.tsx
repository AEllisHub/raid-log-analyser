import { useMemo, type ReactNode } from 'react';
import type { Analysis, DebuffKill, PlayerSummary } from '../../../analysis/types';
import { mean, mmss, sum } from '../../../analysis/util';
import { bossBuffs, shownBuffs, windfuryWord, type BuffTimes } from '../../../analysis/bossBuffs';
import { BOSS_DEBUFFS, CORE_DEBUFFS } from '../../../config/game';
import { useTip } from '../../components/charts';
import { Card, Icon, TeamTag, Who, fmtPct } from '../../components/ui';
import { teamIndex } from '../../derive';

/** A short column heading for a boss: its first telling word. */
const short = (boss: string) => (boss.replace(/^The /, '').split(/[ ,]/).find(w => w.length > 3 && !/^(the|and|old)$/i.test(w)) || boss).slice(0, 8);
/** A square's colours: a tinted background with readable text, so the number and the colour say the same thing. */
const cell = (u: number): React.CSSProperties => (u >= 0.85 ? { background: 'rgba(76,195,138,.22)', color: '#7fe0b0' } : u >= 0.6 ? { background: 'rgba(245,196,81,.22)', color: '#f5c451' } : u > 0 ? { background: 'rgba(242,85,90,.24)', color: '#ff8f93' } : { background: 'var(--panel2)', color: 'var(--faint)' });
/** Standard icons for the class buffs, used when the log's own ability list doesn't carry one. */
const BUFF_ICON: Record<string, string> = {
  Windfury: 'spell_nature_windfury.jpg', 'Battle Shout': 'ability_warrior_battleshout.jpg', 'Leader of the Pack': 'spell_nature_unyeildingstamina.jpg',
  'Trueshot Aura': 'ability_trueshot.jpg', Fortitude: 'spell_holy_wordfortitude.jpg', 'Mark of the Wild': 'spell_nature_regeneration.jpg',
  Kings: 'spell_magic_magearmor.jpg', Might: 'spell_holy_fistofjustice.jpg', Wisdom: 'spell_holy_sealofwisdom.jpg',
  Intellect: 'spell_holy_magicalsentry.jpg', 'Moonkin Aura': 'spell_nature_moonglow.jpg',
};

/** The shell of a grid of squares. A square's details show on hover and focus, and on tap for touch screens, which have no hover. */
function Heat({ kind, label, squares, children }: { kind: string; label: string; squares: number; children: ReactNode }) {
  const tip = useTip();
  const at = (e: React.MouseEvent | React.FocusEvent) => { const text = (e.target as Element).closest('[data-tip]')?.getAttribute('data-tip'); if (text) tip.show(e, text); else tip.hide(); };
  return (
    <div className="table-wrap">
      <div className={`heat ${kind}`} role="table" aria-label={label} style={{ '--n': squares } as React.CSSProperties} onMouseOver={at} onMouseLeave={tip.hide} onFocus={at} onBlur={tip.hide} onClick={at}>{children}</div>
      {tip.node}
    </div>
  );
}
/** One coloured square with its details. */
const Cell = ({ style, tip, className = '', children }: { style?: React.CSSProperties; tip: string; className?: string; children?: ReactNode }) => <div className={`heat-c ${className}`} role="cell" tabIndex={className === 'none' ? undefined : 0} style={style} data-tip={tip} aria-label={tip}>{children}</div>;
/** One square: a percentage, or a dash when the thing was never there. */
const Square = ({ u, tip, avg }: { u: number; tip: string; avg?: boolean }) => <Cell className={avg ? 'avg' : ''} style={cell(u)} tip={tip}>{u > 0 ? Math.round(u * 100) : '–'}</Cell>;

/** One square of a class buff: blank when not expected, "?" when the log can't tell, a word for Windfury on a single boss. */
function BuffSquare({ buff, u, on, rough }: { buff: string; u: number | null | undefined; on: string; rough?: boolean }) {
  const wf = buff === 'Windfury';
  if (u === undefined) return <Cell className="none" tip={`${buff}: not expected for ${on}`} />;
  if (u === null) return <Cell style={cell(0)} tip={`${buff} on ${on}: ${wf ? 'too few swings to tell' : "the log doesn't say"}`}>?</Cell>;
  if (!wf) return <Square u={u} tip={`${buff} on ${on}: ${u > 0 ? fmtPct(u) : 'never up'}`} />;
  if (!rough) return <Square u={u} tip={`Windfury on ${on}: ${u > 0 ? `about ${fmtPct(u)}, estimated from procs` : 'no procs'}`} />;
  const w = windfuryWord(u);
  return <Cell className="word" style={cell(w === 'Yes' ? 1 : w === 'Part' ? 0.7 : 0)} tip={`Windfury on ${on}: ${w === 'Yes' ? 'up for half of it or more' : w === 'Part' ? 'up for less than half of it' : 'no procs'} (estimated from procs)`}>{w === 'None' ? '–' : w}</Cell>;
}

interface BuffRow { key: string; head: ReactNode; on: string; buffs: BuffTimes; /** One boss only, so Windfury is a rough reading. */ rough?: boolean; avg?: boolean }
/** Class buffs as a grid of squares: a row per player or per boss, a column per buff. */
function BuffGrid({ a, first, label, rows, labels, mine }: { a: Analysis; first: string; label: string; rows: BuffRow[]; labels: string[]; /** On a report card: rows are bosses. */ mine?: boolean }) {
  return (
    <Heat kind={`buffs${mine ? ' mine' : ''}`} label={label} squares={labels.length}>
      <div className="heat-h" role="columnheader">{first}</div>
      {labels.map(b => <div key={b} className="heat-h heat-hb" role="columnheader" title={b}><Icon file={a.icons[b] || BUFF_ICON[b]} size={24} alt="" /><span>{b}</span></div>)}
      {rows.map(r => (
        <div key={r.key} role="row" style={{ display: 'contents' }}>
          <div className="heat-l" role="rowheader">{r.head}</div>
          {labels.map(b => <BuffSquare key={b} buff={b} u={r.buffs[b]} on={r.on} rough={r.rough} />)}
        </div>
      ))}
    </Heat>
  );
}

/** The class buff grid for one team, for the night or for one boss. */
function TeamBuffs({ a, team, of, boss, openPlayer }: { a: Analysis; team: string; of: (p: PlayerSummary) => BuffTimes | undefined; boss?: string; openPlayer: (k: string) => void }) {
  const labels = shownBuffs(a), rows = a.players.filter(p => p.team === team).flatMap((p): BuffRow[] => {
    const buffs = of(p);
    return buffs && labels.some(b => buffs[b] !== undefined) ? [{ key: p.key, head: <Who member={p.member} cls={p.cls} spec={p.spec} onClick={() => openPlayer(p.key)} />, on: boss ? `${p.member}, ${boss}` : p.member, buffs, rough: !!boss }] : [];
  });
  return rows.length ? <BuffGrid a={a} first="Player" label={`Class buff uptime for ${team}${boss ? ` on ${boss}` : ''}`} rows={rows} labels={labels} /> : null;
}

/** Shown in place of class buffs on a night saved before they were read properly: the old figures were far too low. */
const OldBuffs = () => <div className="notice">This night was saved before class buffs were read properly, so they're hidden here. Press Re-run next to it on the Analyse page, then Analyse, to see them.</div>;

const LEGEND = 'Uptime in percent of the time alive. Green 85 or more, yellow 60 to 85, red below, – never up, ? the log doesn\'t say, blank not expected for that player.';

/** Debuff rows worth a line: everything seen on these pulls, and the core ones even when nobody applied them. */
const debuffRows = (ds: DebuffKill[]) => BOSS_DEBUFFS.filter(db => CORE_DEBUFFS.includes(db.name) || ds.some(d => (d.uptime[db.name] || 0) > 0));

/** Most pulls of one boss shown side by side; the latest are kept. */
const MAX_PULLS = 12;
/** Debuffs on one boss for one team: a column per pull, wipes as well as the kill, with the average weighted by length. */
function BossDebuffs({ a, boss, team, rows }: { a: Analysis; boss: string; team: string; rows: typeof BOSS_DEBUFFS }) {
  const pullOf = new Map(a.pulls.map(p => [p.key, p]));
  const all = [...(a.debuffWipes || []), ...a.debuffs].filter(d => d.boss === boss && d.team === team).flatMap(d => { const p = pullOf.get(d.pullKey); return p ? [{ d, p }] : []; }).sort((x, y) => x.p.start - y.p.start);
  if (!all.length) return <p className="muted small" style={{ margin: 0 }}>No pull of this boss was long enough to measure debuffs.</p>;
  const cols = all.slice(-MAX_PULLS), time = sum(all.map(x => x.p.dur));
  return (
    <>
      <Heat kind="debuffs" label={`Debuff uptime on ${boss} for ${team}`} squares={cols.length + 1}>
        <div className="heat-h" role="columnheader">Debuff</div>
        <div className="heat-h" role="columnheader">Avg</div>
        {cols.map(({ p }) => <div key={p.key} className="heat-h" role="columnheader" title={`Pull ${p.pull}, ${p.kill ? 'kill' : `wipe${p.hpLeft !== null ? ` at ${fmtPct(p.hpLeft)}` : ''}`}, ${mmss(p.dur)}`}>{p.kill ? 'Kill' : p.pull}</div>)}
        {rows.map(db => {
          const avg = sum(all.map(x => (x.d.uptime[db.name] || 0) * x.p.dur)) / time;
          return (
            <div key={db.name} role="row" style={{ display: 'contents' }}>
              <div className="heat-l" role="rowheader" title={`${db.name} (${db.group})`}><Icon file={a.icons[db.name]} size={18} /><span>{db.name}</span></div>
              <Square avg u={avg} tip={`${db.name}: ${avg > 0 ? `${fmtPct(avg)} over these pulls` : 'not applied'}`} />
              {cols.map(({ d, p }) => { const u = d.uptime[db.name] || 0; return <Square key={p.key} u={u} tip={`${db.name}, ${p.kill ? 'kill' : `pull ${p.pull}`}: ${u > 0 ? fmtPct(u) : 'not applied'}`} />; })}
            </div>
          );
        })}
      </Heat>
      {all.length > cols.length && <p className="muted small" style={{ margin: '6px 0 0' }}>The last {cols.length} of {all.length} pulls are shown; the average covers all of them.</p>}
    </>
  );
}

/** Buffs and debuffs on one boss: debuffs on every pull for each raid that fought it, then class buffs on each team's players. */
function BossBuffs({ a, boss, openPlayer }: { a: Analysis; boss: string; openPlayer: (k: string) => void }) {
  const bb = useMemo(() => bossBuffs(a, boss), [a, boss]), labels = shownBuffs(a);
  const pulls = a.pulls.filter(p => p.boss === boss), raids = [...new Set(pulls.map(p => p.team))]; // the shared 40-man is one raid of both teams
  const teams = [...new Set(a.players.filter(p => bb[p.key] && labels.some(b => bb[p.key][b] !== undefined)).map(p => p.team))];
  const rows = debuffRows([...a.debuffs, ...(a.debuffWipes || [])].filter(d => d.boss === boss));
  const wipesMissing = !a.debuffWipes && pulls.some(p => !p.kill);
  const title = (text: string, team: string) => <div className="row" style={{ gap: 10, marginBottom: 8 }}><span className="heat-title">{text}</span><TeamTag team={team} index={teamIndex(a, team)} /></div>;
  return (
    <div className="stack">
      <div className="grid heat-cards">
        {raids.map(t => <div key={t}>{title('Debuffs on the boss, pull by pull', t)}<BossDebuffs a={a} boss={boss} team={t} rows={rows} /></div>)}
      </div>
      {!a.buffEvidence && <OldBuffs />}
      <div className="grid heat-cards">
        {teams.map(t => <div key={t}>{title('Class buffs, over all their pulls', t)}<TeamBuffs a={a} team={t} boss={boss} openPlayer={openPlayer} of={p => bb[p.key]} /></div>)}
      </div>
      <p className="muted small" style={{ marginBottom: 0 }}>{LEGEND} Debuffs count pulls of 30 seconds or more.{wipesMissing ? ' On this saved night only kills carry them: re-run it to see wipes too.' : ''}{labels.includes('Windfury') ? ' Windfury is estimated from procs, and one boss has too few swings for a percentage, so it reads Yes (half of it or more), Part, or – for none.' : ''}</p>
    </div>
  );
}

/** The boss page's section. */
export function BossBuffsCard({ a, boss, openPlayer }: { a: Analysis; boss: string; openPlayer: (k: string) => void }) {
  return (
    <Card title="Buffs and debuffs on this boss" fold="bosses:buffs and debuffs" sub="Every debuff and class buff the analyser tracks, for this boss only. Hover or tap a square for details, or a name for the report card.">
      <BossBuffs a={a} boss={boss} openPlayer={openPlayer} />
    </Card>
  );
}

/** One player's class buffs: the night, each boss, and the team for comparison. Used on the report card. */
export function PlayerBuffs({ a, p }: { a: Analysis; p: PlayerSummary }) {
  const labels = shownBuffs(a).filter(b => p.buffs[b] !== undefined);
  const bosses = useMemo(() => a.bossOrder.flatMap(boss => { const buffs = bossBuffs(a, boss, p)[p.key]; return buffs ? [{ boss, buffs }] : []; }), [a, p]);
  const team: BuffTimes = Object.fromEntries(labels.map(b => [b, mean(a.players.filter(x => x.team === p.team && typeof x.buffs[b] === 'number').map(x => x.buffs[b] as number))]));
  if (!labels.length) return a.buffEvidence ? null : <OldBuffs />;
  return (
    <div className="stack">
      {!a.buffEvidence && <OldBuffs />}
      <BuffGrid mine a={a} first="Boss" label={`Class buff uptime for ${p.member}`} labels={labels} rows={[
        { key: ':night', head: <b>The whole night</b>, on: `${p.member}, whole night`, buffs: p.buffs },
        { key: ':team', head: <span className="muted">Average in {p.team}</span>, on: `${p.team} on average`, buffs: team },
        ...bosses.map(({ boss, buffs }) => ({ key: boss, head: <span>{boss}</span>, on: `${p.member}, ${boss}`, buffs, rough: true })),
      ]} />
      <p className="muted small" style={{ marginBottom: 0 }}>{LEGEND.replace(', blank not expected for that player', '')} Low uptime is usually about which group you were in, not something you did.{labels.includes('Windfury') ? ' Windfury is estimated from procs; one boss has too few swings for a percentage, so it reads Yes (half of it or more), Part, or – for none.' : ''}</p>
    </div>
  );
}

/** `boss` picks one boss (kept in the address, so a link or the Back button lands on it); without it the tab covers the night. */
export function BuffsTab({ a, boss, pickBoss, openPlayer }: { a: Analysis; boss?: string; pickBoss: (b?: string) => void; openPlayer: (k: string) => void }) {
  const teams = [...new Set(a.debuffs.map(d => d.team))];
  const bosses = a.bossOrder.filter(b => a.rows.some(r => r.boss === b)), one = boss && bosses.includes(boss) ? boss : '';
  const used = debuffRows(a.debuffs);
  return (
    <div className="stack">
      <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
        <label className="small muted" htmlFor="buff-boss">Show</label>
        <select id="buff-boss" className="input" style={{ width: 'auto', padding: '6px 10px' }} value={one} onChange={e => pickBoss(e.target.value || undefined)}>
          <option value="">The whole night</option>
          {bosses.map(b => <option key={b} value={b}>{b}</option>)}
        </select>
      </div>
      {one ? (
        <Card title={one} sub="Every debuff and class buff the analyser tracks, for this boss only. Hover or tap a square for details, or a name for the report card.">
          <BossBuffs a={a} boss={one} openPlayer={openPlayer} />
        </Card>
      ) : (
        <>
          <div className="grid heat-cards">
            {teams.map(t => {
              const ks = a.debuffs.filter(d => d.team === t);
              return (
                <Card key={t} title={<span className="row" style={{ gap: 10 }}>Debuffs on the boss <TeamTag team={t} index={teamIndex(a, t)} /></span>} sub="Uptime on each kill, in percent. Green 85 or more, yellow 60 to 85, red below, grey not applied. Hover or tap a square for the boss; pick a boss above to see its wipes too.">
                  <Heat kind="debuffs" label={`Debuff uptime on each kill for ${t}`} squares={ks.length + 1}>
                    <div className="heat-h" role="columnheader">Debuff</div>
                    <div className="heat-h" role="columnheader">Avg</div>
                    {ks.map(k => <div key={k.pullKey} className="heat-h heat-hn" role="columnheader" title={k.boss}><span>{short(k.boss)}</span></div>)}
                    {used.map(db => {
                      const avg = mean(ks.map(k => k.uptime[db.name] || 0)) || 0;
                      return (
                        <div key={db.name} role="row" style={{ display: 'contents' }}>
                          <div className="heat-l" role="rowheader" title={`${db.name} (${db.group})`}><Icon file={a.icons[db.name]} size={18} /><span>{db.name}</span></div>
                          <Square avg u={avg} tip={`${db.name}: ${fmtPct(avg)} on average`} />
                          {ks.map(k => { const u = k.uptime[db.name] || 0; return <Square key={k.pullKey} u={u} tip={`${db.name} on ${k.boss}: ${u > 0 ? fmtPct(u) : 'not applied'}`} />; })}
                        </div>
                      );
                    })}
                  </Heat>
                </Card>
              );
            })}
          </div>
          {!a.buffEvidence && <OldBuffs />}
          <div className="grid heat-cards">
            {[...new Set(a.players.map(p => p.team))].map(t => {
              const grid = a.players.some(p => p.team === t && shownBuffs(a).some(b => p.buffs[b] !== undefined));
              return grid && (
                <Card key={t} title={<span className="row" style={{ gap: 10 }}>Class buffs on players <TeamTag team={t} index={teamIndex(a, t)} /></span>} sub={`${LEGEND} Hover or tap a square for details, or a name for the report card.`}>
                  <TeamBuffs a={a} team={t} of={p => p.buffs} openPlayer={openPlayer} />
                </Card>
              );
            })}
          </div>
          <p className="muted small" style={{ marginBottom: 0 }}>Low uptime on a shout, an aura or Windfury is usually group placement. Windfury is estimated from procs. How each buff is read is on the Help page.</p>
        </>
      )}
    </div>
  );
}
