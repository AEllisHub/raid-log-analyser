import type { TrackedBuff } from '../config/game';
import { TRACKED_BUFFS } from '../config/game';
import type { RawFight, RawReport } from '../api/fetchReport';
import { coverage } from './util';

/**
 * When each class buff was up on each player, pull by pull.
 *
 * Forever's logs record a class buff being lost, but often not being gained: raid buffs (Fortitude, Mark, blessings,
 * Intellect) almost never show a cast, and shouts and auras picked up again after a wipe are missed about half the time.
 * Counting gains alone therefore makes every buff look far too low. This evidence is used instead:
 *  1. The pull snapshot, which lists raid buffs on logs from about 18 Dec 2026, settles whether one was up at the pull.
 *  2. A loss with no gain before it proves the buff was up until then, back to the end of the fight it was last lost in
 *     (gains during a fight are always logged), to the player's last death, or for as long as one cast can last.
 *  3. Dying always logs the loss of every buff, so a death without one proves the buff wasn't up. For raid buffs, which
 *     nobody steps out of range of, that also holds for a later death with nothing logged in between.
 * When none of them speaks for a pull the answer is null, "the log can't tell", and never 0.
 *
 * Checked on 23 Dec 2026. Raid buffs: rules 2 and 3 alone agree with 98% of the snapshots of 18 to 20 Dec, and the
 * result matches Warcraft Logs' own per-player table. Shouts and auras: with a fight's own events hidden, rule 2 was
 * right about the start of that fight 702 of 702 times for Leader of the Pack, 419 of 421 for Trueshot Aura and
 * 203 of 238 for Battle Shout.
 */
type Ev = { t: number; kind: 'gain' | 'loss' | 'refresh'; aura: string };
type Span = [number, number];
/** A death and the losses it causes are logged within this long of each other. */
const DEATH_MS = 3000;

export interface ClassBuffReader {
  /** Share of the pull (up to `to`: the player's death or the end) the buff was up, or null when the log can't tell. */
  uptime(f: RawFight, player: string, buff: TrackedBuff, to: number, died: boolean): number | null;
}

export function readClassBuffs(raw: RawReport, id2name: Record<number, string>): ClassBuffReader {
  // ---- gains and losses, kept apart per caster: one warrior's shout replacing another's is not a loss of the buff
  const events: Record<string, Ev[]> = {}, byCaster: Record<string, Record<string, Ev[]>> = {}, seen = new Set<string>();
  [...(raw.trackedEvents ?? raw.fights.flatMap(f => f.buffEvents || []))].sort((a, b) => a.timestamp - b.timestamp).forEach(e => {
    const p = id2name[e.targetID], aura = e.ability?.name;
    const kind = e.type === 'removebuff' ? 'loss' : e.type === 'applybuff' ? 'gain' : e.type === 'refreshbuff' || e.type === 'applybuffstack' ? 'refresh' : null;
    if (!p || !aura || !kind) return;
    const ev: Ev = { t: e.timestamp, kind, aura }, by = (byCaster[`${p}|${aura}`] = byCaster[`${p}|${aura}`] || {}), src = String(e.sourceID ?? '?');
    seen.add(aura);
    (events[p] = events[p] || []).push(ev);
    (by[src] = by[src] || []).push(ev);
  });
  const deaths: Record<string, number[]> = {};
  raw.fights.forEach(f => (f.deaths?.entries || []).forEach((d: any) => { (deaths[d.name] = deaths[d.name] || []).push(d.timestamp); }));
  Object.values(deaths).forEach(d => d.sort((a, b) => a - b));
  const fightEnd = (t: number) => raw.fights.find(f => t >= f.start_time && t <= f.end_time)?.end_time ?? t;

  // ---- pull snapshots
  const snaps: Record<number, Record<string, Set<string>>> = {}, inSnapshots = new Set<string>();
  raw.fights.forEach(f => (f.ci || []).forEach((c: any) => {
    const p = id2name[c.sourceID]; if (!p) return;
    const has = new Set<string>((c.auras || []).map((a: any) => a.name || raw.auraNames[String(a.ability)] || ''));
    (snaps[f.id] = snaps[f.id] || {})[p] = has;
    has.forEach(n => inSnapshots.add(n));
  }));
  const carriesRaidBuffs = TRACKED_BUFFS.some(b => b.raid && b.auras.some(n => inSnapshots.has(n)));

  /** Every stretch the aura was up on the player over the night, as far as gains, losses and deaths show. */
  const memo: Record<string, Span[]> = {};
  const spans = (p: string, aura: string, minutes?: number): Span[] => {
    const key = `${p}|${aura}`;
    if (memo[key]) return memo[key];
    const max = minutes ? minutes * 60e3 : Infinity, died = deaths[p] || [], out: Span[] = [];
    Object.values(byCaster[key] || {}).forEach(evs => {
      let start: number | null = null, floor = 0, last = 0;
      const back = (t: number) => Math.min(t, Math.max(floor, t - max, ...died.filter(d => d < t - DEATH_MS).map(fightEnd)));
      evs.forEach(e => {
        // a death ends whatever was open, even if this caster's loss was not logged
        const d = start !== null ? died.find(x => x > last && x < e.t - DEATH_MS) : undefined;
        if (start !== null && d !== undefined) { out.push([start, d]); start = null; floor = fightEnd(d); }
        if (e.kind === 'loss') { out.push([start ?? back(e.t), e.t]); start = null; floor = fightEnd(e.t); }
        else if (start === null) start = e.kind === 'gain' ? e.t : back(e.t);
        last = e.t;
      });
      if (start !== null) out.push([start, Math.min(last + max, died.find(x => x > last) ?? Infinity)]);
    });
    return (memo[key] = out);
  };

  /** A priest's Spirit of Redemption: the death is logged when the 15-second spirit ends, but every buff goes as it starts. */
  const buffsEnd = (p: string, death: number) => {
    const lost = (events[p] || []).filter(e => e.kind === 'loss' && e.t >= death - 16000 && e.t <= death - 14000);
    return new Set(lost.map(e => e.aura)).size >= 2 ? lost[0].t : death;
  };

  return {
    uptime(f, player, buff, end, died) {
      const s = f.start_time, e = f.end_time, to = died ? buffsEnd(player, end) : end;
      const all = buff.auras.flatMap(n => spans(player, n, buff.minutes));
      const snap = snaps[f.id]?.[player];
      if (buff.raid && carriesRaidBuffs && snap) {
        // A snapshot that misses the buff on the whole raid, while other pulls list it, is a gap in the log and not an answer.
        const listed = Object.values(snaps[f.id]).some(x => buff.auras.some(n => x.has(n)));
        if (listed || !buff.auras.some(n => inSnapshots.has(n))) {
          const iv = all.filter(([a, b]) => (a >= s && a <= e) || (b >= s && b <= e));
          buff.auras.filter(n => snap.has(n)).forEach(n => {
            const lost = (events[player] || []).find(x => x.kind === 'loss' && x.aura === n && x.t >= s && x.t <= e);
            iv.push([s, lost ? lost.t : e]);
          });
          return coverage(iv, s, to);
        }
      }
      const up = coverage(all, s, to);
      if (up > 0) return up;
      if (died) return 0;
      if (!buff.auras.some(n => seen.has(n) || inSnapshots.has(n))) return Object.keys(deaths).length ? 0 : null;
      if (!buff.raid) return null;
      // the next thing the log says about this raid buff on this player: a death that took nothing means it wasn't up
      const next = (events[player] || []).find(x => x.t > e && buff.auras.includes(x.aura)), death = (deaths[player] || []).find(x => x > e);
      return death !== undefined && (!next || next.t > death + DEATH_MS) ? 0 : null;
    },
  };
}
