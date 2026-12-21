import { useMemo, useState } from 'react';
import type { Analysis, PlayerSummary } from '../../../analysis/types';
import { BIS, RAIDS, TIER_LABEL, bossesOf, hasItemIds, lootBoss, lootLedger, lootRows, nightRaid, playerUpgrades, specKey, specList, wowheadItem, type LedgerRow, type LootCandidate, type LootItem, type LootRow, type LootSort } from '../../../analysis/loot';
import { CLASS_COLOUR } from '../../../config/game';
import { LOOT_COMPILED } from '../../../config/lootData';
import { Card, DataTable, Who } from '../../components/ui';
import { useApp } from '../../state';

const SLOT_WORD: Record<string, string> = { MainHand: 'Main hand', OneHand: 'One-hand', OffHand: 'Off hand', TwoHand: 'Two-hand', HeldOffHand: 'Held in off hand', Finger: 'Ring' };
const meta = (i: LootItem) => [i.token ? `${i.token} token (${SLOT_WORD[i.slot] || i.slot})` : SLOT_WORD[i.slot] || i.slot, i.token ? '' : i.type && i.type !== i.slot ? i.type : '', `ilvl ${i.est ? '~' : ''}${i.ilvl}`].filter(Boolean).join(' · ');
const day = (d?: string) => { const m = (d || '').match(/(\d{4})\D(\d{1,2})\D(\d{1,2})/); return m ? `${+m[3]} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+m[2] - 1]} ${m[1]}` : d || ''; };
const gain = (c: LootCandidate) => (c.replaces ? `${c.ilvlGain >= 0 ? '+' : '−'}${Math.abs(c.ilvlGain)} ilvl` : 'empty slot');

export function TierBadge({ tier, spec }: { tier: number; spec?: string }) {
  const url = spec ? specList(spec)?.url : undefined;
  const cls = `tier t${tier >= 4 ? 4 : tier >= 3 ? 3 : tier >= 2 ? 2 : tier > 0 ? 1 : 0}`;
  const title = tier ? `Wowhead rates this ${TIER_LABEL(tier)} for ${spec || 'this spec'}` : 'No Wowhead raid list for this spec yet: matched on armour, weapon type and role';
  return url && tier ? <a className={cls} href={url} target="_blank" rel="noreferrer" title={`${title}. Opens the Wowhead guide.`}>{TIER_LABEL(tier)}</a> : <span className={cls} title={title}>{TIER_LABEL(tier)}</span>;
}

export function ItemLink({ item }: { item: LootItem }) {
  return item.id ? <a className="loot-link" href={wowheadItem(item.id)} target="_blank" rel="noreferrer" title="Open on Wowhead">{item.name}</a> : <span className="loot-link">{item.name}</span>;
}

type Ledger = Record<string, LedgerRow>;
function Line({ r, open, toggle, openPlayer, ledger }: { r: LootRow; open: boolean; toggle: () => void; openPlayer: (k: string) => void; ledger: Ledger }) {
  const n = r.cands.length;
  return (
    <div className="loot-item">
      <div className="loot-head">
        <div className="loot-name"><ItemLink item={r.item} /><div className="small muted">{meta(r.item)}</div></div>
        <div className="loot-next">
          {r.cands.slice(0, 3).map((c, i) => (
            <button key={c.key} className="loot-chip" onClick={() => openPlayer(c.key)} title={`${c.player} · ${c.spec} · ${c.team}. ${c.replaces ? `Replaces ${c.replaces.name} (ilvl ${c.replaces.ilvl})` : 'Nothing in that slot'}`}>
              <span className="rank">{i + 1}</span><span style={{ color: CLASS_COLOUR[c.cls] || 'inherit', fontWeight: 600 }}>{c.member}</span><TierBadgeText tier={c.tier} /><span className="muted">{gain(c)}</span>
            </button>
          ))}
          {!n && <span className="faint small">{r.owners.length || r.better ? 'Nobody here needs it' : 'Nobody here can use it'}</span>}
        </div>
        {n > 0 && <button className="btn small" aria-expanded={open} onClick={toggle}>{open ? 'Hide' : n > 3 ? `All ${n}` : 'Details'}</button>}
      </div>
      {open && (
        <div className="table-wrap loot-table">
          <table className="data">
            <thead><tr><th className="num">#</th><th>Player</th><th>Wowhead rank</th><th>Wearing now</th><th className="num">Gain</th><th className="num">Raid pieces</th><th className="num" title="Saved raid nights attended">Nights</th><th title="The last night a new raid drop first showed on them">Last new piece</th></tr></thead>
            <tbody>
              {r.cands.map((c, i) => (
                <tr key={c.key} className="clickable" onClick={() => openPlayer(c.key)}>
                  <td className="num">{i + 1}</td>
                  <td><Who member={c.member} player={c.player} cls={c.cls} spec={c.spec} sub={`${c.team} · ${c.spec}`} /></td>
                  <td onClick={e => e.stopPropagation()}><TierBadge tier={c.tier} spec={c.spec} />{c.lowerArmour && <span className="small muted"> {c.lowerArmour.toLowerCase()}</span>}</td>
                  <td>{c.replaces ? <>{c.replaces.name} <span className="muted small">ilvl {c.replaces.ilvl}{c.replaces.tier ? ` · Wowhead ${TIER_LABEL(c.replaces.tier)}` : ''}</span></> : <span className="muted">Nothing in that slot</span>}</td>
                  <td className="num">{gain(c)}</td>
                  <td className="num">{c.raidPieces}</td>
                  <td className="num">{ledger[c.member] ? `${ledger[c.member].nights}/${ledger[c.member].ofNights}` : '–'}</td>
                  <td className="small">{ledger[c.member]?.lastGain ? day(ledger[c.member].lastGain!) : <span className="faint">{(ledger[c.member]?.tracked || 0) < 2 ? 'not known yet' : 'none seen'}</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="small muted" style={{ margin: '8px 10px' }}>
            {r.owners.length > 0 && <>Already have it: {r.owners.join(', ')}. </>}
            {r.better > 0 && <>{r.better} other{r.better === 1 ? '' : 's'} already wear{r.better === 1 ? 's' : ''} something as good or better in that slot.</>}
          </p>
        </div>
      )}
    </div>
  );
}

const TierBadgeText = ({ tier }: { tier: number }) => <span className={`tier t${tier >= 4 ? 4 : tier >= 3 ? 3 : tier >= 2 ? 2 : tier > 0 ? 1 : 0}`}>{TIER_LABEL(tier)}</span>;

export function LootTab({ a, openPlayer }: { a: Analysis; openPlayer: (k: string) => void }) {
  const [raid, setRaid] = useState(() => nightRaid(a.bossOrder));
  const [team, setTeam] = useState('All');
  const [sort, setSort] = useState<LootSort>('rank');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [shut, setShut] = useState<Record<string, boolean>>({});
  const { history } = useApp();
  const ledger = useMemo(() => lootLedger(history, { codes: a.reports.map(r => r.code), date: a.reports[0]?.date || '', start: Math.min(...a.reports.map(r => r.start)), players: a.players }), [history, a]);
  const ledgerRows = useMemo(() => { const here = new Set(a.players.filter(p => team === 'All' || p.team === team).map(p => p.member)); return Object.values(ledger).filter(l => here.has(l.member)); }, [ledger, a, team]);
  const nightsSaved = ledgerRows[0]?.ofNights || 1;
  const teams = ['All', ...new Set(a.players.filter(p => p.gear).map(p => p.team))];
  const players = useMemo(() => a.players.filter(p => team === 'All' || p.team === team), [a, team]);
  const rows = useMemo(() => lootRows(players, raid, sort), [players, raid, sort]);
  const killed = new Set(a.bosses.filter(b => b.kills > 0).map(b => lootBoss(b.boss)?.boss));
  const needle = q.trim().toLowerCase();
  const match = (r: LootRow) => !needle || r.item.name.toLowerCase().includes(needle) || r.item.slot.toLowerCase().includes(needle) || (r.item.type || '').toLowerCase().includes(needle)
    || r.cands.some(c => c.member.toLowerCase().includes(needle) || c.player.toLowerCase().includes(needle));
  const specs = [...new Set(players.filter(p => p.gear).map(p => p.spec))].sort();
  const rated = specs.filter(s => { const l = specList(s); return l && !l.preraid; });
  const unrated = specs.filter(s => !rated.includes(s));
  return (
    <div className="stack">
      {!hasItemIds(a.players) && <p className="notice" role="status">This night was analysed before the Loot screen existed, so worn items are matched by name only. Paste the same links on Analyse and run it again for an exact order.</p>}
      <div className="row" style={{ gap: 14, rowGap: 8 }}>
        <div className="row"><span className="muted">Raid:</span>{RAIDS.map(r => <button key={r} className={`btn small ${raid === r ? 'primary' : ''}`} aria-pressed={raid === r} onClick={() => setRaid(r)}>{r}</button>)}</div>
        <div className="row"><span className="muted">Team:</span>{teams.map(t => <button key={t} className={`btn small ${team === t ? 'primary' : ''}`} aria-pressed={team === t} onClick={() => setTeam(t)}>{t}</button>)}</div>
        <div className="row"><span className="muted">Order by:</span>
          <button className={`btn small ${sort === 'rank' ? 'primary' : ''}`} aria-pressed={sort === 'rank'} onClick={() => setSort('rank')}>Wowhead rank</button>
          <button className={`btn small ${sort === 'gain' ? 'primary' : ''}`} aria-pressed={sort === 'gain'} onClick={() => setSort('gain')}>Biggest gain</button>
        </div>
        <input className="input" style={{ maxWidth: 240 }} placeholder="Find an item, slot or player" aria-label="Find an item, slot or player" value={q} onChange={e => setQ(e.target.value)} />
      </div>

      <Card title="How the order is worked out" fold="loot:how the order is worked out" closed sub="A starting point for loot council, from what each character wore in these logs.">
        <ol className="loot-rule">
          <li><b>Wowhead rank for their spec.</b> Each spec's Wowhead best-in-slot guide rates items <TierBadgeText tier={4} /> <TierBadgeText tier={3} /> <TierBadgeText tier={2} /> <TierBadgeText tier={1} />. A player is only in line if the item beats what Wowhead says they already wear in that slot.</li>
          <li><b>Biggest gain.</b> Within the same rank, the larger item-level step over the weakest item in that slot goes first.</li>
          <li><b>Fewest raid pieces.</b> Ties go to whoever wears fewer raid drops.</li>
        </ol>
        <p className="small muted" style={{ marginBottom: 6 }}>
          <TierBadgeText tier={0} /> means that spec's Wowhead guide lists no raid drops yet{unrated.length ? ` (${unrated.join(', ')})` : ''}, so the player is matched on armour, weapon type and role, and listed after the Wowhead-rated players. Attendance and drops already received are shown beside it (below, and in each item's details) for officers to weigh; they don't change the order.
        </p>
        <p className="small muted" style={{ margin: 0 }}>
          Wowhead lists used: {rated.map((s, i) => { const l = specList(s)!; return <span key={s}>{i > 0 && ' · '}<a href={l.url} target="_blank" rel="noreferrer">{s}</a> ({day(l.updated)}{l.partial ? ', part read' : ''})</span>; })}.
          {' '}Loot tables put together on {day(LOOT_COMPILED)} from public loot lists; item levels come from the logs where someone already wears the item, and ~ marks an estimate.
        </p>
      </Card>

      <Card className="flush" title="Attendance and drops received" fold="loot:attendance and drops received" sub={nightsSaved < 2 ? 'Only this night is saved in this browser so far. Analyse more nights (or import a backup in Settings) and this fills in.' : `From the ${nightsSaved} raid nights saved in this browser. A drop counts as received on the first night a character is seen wearing it, so a piece kept in bags doesn't show. Nights saved before 20 Dec need analysing once more to be counted.`}>
        <DataTable rowKey={l => l.member} rows={ledgerRows} initialSort="g" maxHeight={420} columns={[
          { key: 'm', label: 'Member', value: l => l.member, render: l => <span style={{ color: CLASS_COLOUR[l.cls] || 'inherit', fontWeight: 600 }}>{l.member}</span> },
          { key: 'n', label: 'Nights', num: true, value: l => l.nights, render: l => `${l.nights}/${l.ofNights}` },
          { key: 'w', label: 'Raid pieces worn', num: true, value: l => l.worn },
          { key: 'g', label: 'New pieces', num: true, value: l => (l.tracked < 2 ? null : l.gained.length), render: l => (l.tracked < 2 ? <span className="faint">–</span> : l.gained.length) },
          { key: 'l', label: 'Last new piece', value: l => l.lastGain || '', render: l => (l.lastGain ? day(l.lastGain) : <span className="faint">{l.tracked < 2 ? 'needs 2 nights with gear' : 'none seen'}</span>) },
          { key: 'i', label: 'What', value: l => l.gained.length, render: l => <span className="small muted" style={{ display: 'inline-block', minWidth: l.gained.length ? 260 : 0 }}>{l.gained.slice(-4).reverse().map(g => `${g.name} (${day(g.date)})`).join(' · ')}{l.gained.length > 4 ? ` · +${l.gained.length - 4} more` : ''}</span> },
        ]} />
      </Card>

      <div className="row no-print" style={{ justifyContent: 'space-between' }}>
        <span className="muted small">Click a boss name to fold its drops away.</span>
        <span className="row" style={{ gap: 6 }}>
          <button type="button" className="btn small" onClick={() => setShut(Object.fromEntries(bossesOf(raid).map(b => [raid + '|' + b.boss, true])))}>Collapse all</button>
          <button type="button" className="btn small" onClick={() => setShut({})}>Expand all</button>
        </span>
      </div>

      {bossesOf(raid).map(b => {
        const items = rows.filter(r => r.item.boss === b.boss && match(r));
        if (!items.length) return null;
        const waiting = items.filter(r => r.cands.length).length;
        const bk = raid + '|' + b.boss;
        const closed = !!shut[bk] && !needle;
        return (
          <Card key={b.boss} className={`flush ${closed ? 'loot-closed' : ''}`}
            title={<button type="button" className="loot-toggle" aria-expanded={!closed} onClick={() => setShut({ ...shut, [bk]: !shut[bk] })}><span className="chev" aria-hidden="true">{closed ? '▸' : '▾'}</span>{b.boss}{killed.has(b.boss) && <span className="tag">Killed this night</span>}</button>}
            sub={`${items.length} drop${items.length === 1 ? '' : 's'} · ${waiting} with someone in line`}>
            {!closed && items.map(r => { const k = r.item.boss + r.item.name; return <Line key={k} r={r} open={!!open[k] || (!!needle && r.cands.length <= 6)} toggle={() => setOpen({ ...open, [k]: !open[k] })} openPlayer={openPlayer} ledger={ledger} />; })}
          </Card>
        );
      })}
    </div>
  );
}

/** For the player card: the raid drops that would be a step up for this player. */
export function LootWishlist({ p, all }: { p: PlayerSummary; all: PlayerSummary[] }) {
  const ups = useMemo(() => playerUpgrades(p, all), [p, all]);
  const [more, setMore] = useState(false);
  if (!p.gear || !ups.length) return null;
  const list = specList(p.spec), key = specKey(p.spec);
  const shown = more ? ups : ups.slice(0, 8);
  return (
    <Card title="Loot to look out for" fold="loot:loot to look out for" sub={list && !list.preraid
      ? <>Raid drops that beat what they wear now, by <a href={list.url} target="_blank" rel="noreferrer">Wowhead's {p.spec} list</a> ({day(list.updated)}).</>
      : `Wowhead has no raid list for ${BIS[key] ? p.spec : 'this spec'} yet, so these are matched on armour, weapon type and role.`}>
      <div className="grid two" style={{ gap: 6 }}>
        {shown.map(u => (
          <div key={u.item.boss + u.item.name} className="row" style={{ gap: 8, flexWrap: 'nowrap', alignItems: 'baseline' }}>
            <TierBadgeText tier={u.c.tier} />
            <div style={{ minWidth: 0 }}>
              <ItemLink item={u.item} /> <span className="small muted">{u.item.boss}{u.item.raid === "Onyxia's Lair" ? '' : `, ${u.item.raid}`}</span>
              <div className="small muted">{meta(u.item)} · {u.c.replaces ? `replaces ${u.c.replaces.name} (${gain(u.c)})` : 'nothing in that slot'}</div>
            </div>
          </div>
        ))}
      </div>
      {ups.length > 8 && <button className="btn small" style={{ marginTop: 10 }} onClick={() => setMore(!more)}>{more ? 'Show fewer' : `Show all ${ups.length}`}</button>}
    </Card>
  );
}
