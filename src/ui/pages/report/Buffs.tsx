import type { Analysis } from '../../../analysis/types';
import { mean } from '../../../analysis/util';
import { BOSS_DEBUFFS } from '../../../config/game';
import { Card, Icon, TeamTag, Who, fmtPct } from '../../components/ui';
import { teamIndex } from '../../derive';

/** A short column heading for a boss: its first telling word. */
const short = (boss: string) => (boss.replace(/^The /, '').split(/[ ,]/).find(w => w.length > 3 && !/^(the|and|old)$/i.test(w)) || boss).slice(0, 6);
/** A square's colours: a tinted background with readable text, so the number and the colour say the same thing. */
const cell = (u: number): React.CSSProperties => (u >= 0.85 ? { background: 'rgba(76,195,138,.22)', color: '#7fe0b0' } : u >= 0.6 ? { background: 'rgba(245,196,81,.22)', color: '#f5c451' } : u > 0 ? { background: 'rgba(242,85,90,.24)', color: '#ff8f93' } : { background: 'var(--panel2)', color: 'var(--faint)' });
/** Standard icons for the class buffs, used when the log's own ability list doesn't carry one. */
const BUFF_ICON: Record<string, string> = {
  Windfury: 'spell_nature_windfury.jpg', 'Battle Shout': 'ability_warrior_battleshout.jpg', 'Leader of the Pack': 'spell_nature_unyeildingstamina.jpg',
  'Trueshot Aura': 'ability_trueshot.jpg', Fortitude: 'spell_holy_wordfortitude.jpg', 'Mark of the Wild': 'spell_nature_regeneration.jpg',
  Kings: 'spell_magic_magearmor.jpg', Might: 'spell_holy_fistofjustice.jpg', Wisdom: 'spell_holy_sealofwisdom.jpg',
  Intellect: 'spell_holy_magicalsentry.jpg', 'Moonkin Aura': 'spell_nature_moonglow.jpg',
};

export function BuffsTab({ a, openPlayer }: { a: Analysis; openPlayer: (k: string) => void }) {
  const teams = [...new Set(a.debuffs.map(d => d.team))];
  const buffTeams = [...new Set(a.players.map(p => p.team))];
  const used = BOSS_DEBUFFS.filter(db => a.debuffs.some(d => (d.uptime[db.name] || 0) > 0) || ['Sunder Armor', 'Faerie Fire', 'Curse of Recklessness', 'Curse of the Elements', 'Shadow Weaving'].includes(db.name));
  return (
    <div className="stack">
      <div className="grid heat-cards">
        {teams.map(t => {
          const ks = a.debuffs.filter(d => d.team === t);
          return (
            <Card key={t} title={<span className="row" style={{ gap: 10 }}>Debuffs on the boss <TeamTag team={t} index={teamIndex(a, t)} /></span>} sub="Uptime on each kill, in percent. Green 85 or more, yellow 60 to 85, red below, grey not applied. Hover or tap a square for the boss.">
              <div className="table-wrap">
                <div className="heat heat-fit" role="table" aria-label={`Debuff uptime on each kill for ${t}`} style={{ gridTemplateColumns: `minmax(130px, 210px) repeat(${ks.length + 1}, minmax(32px, 40px))` }}>
                  <div className="heat-h" role="columnheader" style={{ textAlign: 'left' }}>Debuff</div>
                  <div className="heat-h" role="columnheader">Avg</div>
                  {ks.map(k => <div key={k.pullKey} className="heat-h" role="columnheader" title={k.boss}>{short(k.boss)}</div>)}
                  {used.map(db => {
                    const avg = mean(ks.map(k => k.uptime[db.name] || 0)) || 0;
                    return (
                      <div key={db.name} role="row" style={{ display: 'contents' }}>
                        <div className="heat-l" role="rowheader" title={`${db.name} (${db.group})`}><Icon file={a.icons[db.name]} size={18} /><span>{db.name}</span></div>
                        <div className="heat-c avg" role="cell" style={cell(avg)} title={`${db.name}: ${fmtPct(avg)} on average`}>{avg > 0 ? Math.round(avg * 100) : '–'}</div>
                        {ks.map(k => { const u = k.uptime[db.name] || 0; return <div key={k.pullKey} className="heat-c" role="cell" tabIndex={0} style={cell(u)} title={`${db.name} on ${k.boss}: ${u > 0 ? fmtPct(u) : 'not applied'}`}>{u > 0 ? Math.round(u * 100) : '–'}</div>; })}
                      </div>
                    );
                  })}
                </div>
              </div>
            </Card>
          );
        })}
      </div>
      <div className="grid heat-cards">
        {buffTeams.map(t => {
          const ps = a.players.filter(p => p.team === t && a.buffsSeen.some(b => p.buffs[b] !== undefined));
          return (
            <Card key={t} title={<span className="row" style={{ gap: 10 }}>Class buffs on players <TeamTag team={t} index={teamIndex(a, t)} /></span>} sub="Uptime over boss pulls, in percent. Same colours as above; blank means the buff isn't expected for that player. Hover or tap a square for details, or a name for the report card.">
              <div className="table-wrap">
                <div className="heat heat-fit" role="table" aria-label={`Class buff uptime for ${t}`} style={{ gridTemplateColumns: `minmax(116px, 1fr) repeat(${a.buffsSeen.length}, minmax(38px, 54px))` }}>
                  <div className="heat-h" role="columnheader" style={{ textAlign: 'left', alignSelf: 'end' }}>Player</div>
                  {a.buffsSeen.map(b => <div key={b} className="heat-h heat-hb" role="columnheader" title={b}><Icon file={a.icons[b] || BUFF_ICON[b]} size={24} alt="" /><span>{b}</span></div>)}
                  {ps.map(p => (
                    <div key={p.key} role="row" style={{ display: 'contents' }}>
                      <div className="heat-l" role="rowheader"><Who member={p.member} cls={p.cls} spec={p.spec} onClick={() => openPlayer(p.key)} /></div>
                      {a.buffsSeen.map(b => { const u = p.buffs[b]; return u === undefined
                        ? <div key={b} className="heat-c none" role="cell" title={`${b}: not expected for ${p.member}`} />
                        : <div key={b} className="heat-c" role="cell" tabIndex={0} style={cell(u)} title={`${b} on ${p.member}: ${u > 0 ? fmtPct(u) : 'not seen'}`}>{u > 0 ? Math.round(u * 100) : '–'}</div>; })}
                    </div>
                  ))}
                </div>
              </div>
            </Card>
          );
        })}
      </div>
      <p className="muted" style={{ margin: 0, fontSize: 13 }}>Fortitude, Kings and Mark of the Wild often don't appear in Forever logs, so a missing column isn't a missing buff. Windfury is estimated from procs (see Help). Low uptime is usually group placement.</p>
    </div>
  );
}
