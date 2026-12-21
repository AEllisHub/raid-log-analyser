/**
 * Cooldowns and procs that the logs show only as a buff on the player, with no button press of that name.
 * Forever logs Combustion this way, and the same goes for some on-use items. From every self-buff of the night:
 *  - cooldown: lasts 5 to 60 s, and either never comes back inside 90 s or is
 *    only ever gained once a fight across three fights or more. Each gain is added as a press.
 *  - proc: anything else that lasts 45 s or less. Kept per player and attempt, never treated as a button.
 * A proc with a hidden cooldown under 90 s can't be told from a pressed button, so it stays a proc.
 */
import type { RawReport } from '../api/fetchReport';
import { CONSUMABLES, IMBUE, NOT_A_COOLDOWN, POTION, TRACKED_BUFFS } from '../config/game';

interface Rep { raw: RawReport; fights: RawReport['fights']; index: number; id2name: Record<number, string> }
export type SelfKind = 'cd' | 'proc';

/** Self-buffs that are neither a cooldown nor a proc worth showing: movement, stealth, deaths and boss effects. */
const NOT_A_PROC = /Soulstone|Stealth|Plainsrunning|Divine Protection|Fractured Soul|The Quick and the Dead|Spirit of Redemption|Ghost Wolf|Prowl/;

const median = (v: number[]) => { const s = [...v].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : 0; };

export function classifySelfBuffs(reps: Rep[]): Record<string, SelfKind> {
  const known = new Set<string>([...CONSUMABLES, ...POTION, ...IMBUE, ...TRACKED_BUFFS.flatMap(b => b.auras)]);
  const pressed: Record<string, Set<string>> = {};
  const st: Record<string, { dur: number[]; gaps: number[]; fights: number; gains: number }> = {};
  reps.forEach(r => {
    const cls: Record<number, string> = {};
    (r.raw.fj.friendlies || []).forEach((f: any) => { cls[f.id] = f.type; });
    r.fights.forEach(f => {
      (f.casts || f.wipeCasts || []).forEach((c: any) => { const k = cls[c.sourceID]; if (k && c.ability?.name && !c.fromBuff) (pressed[k] ||= new Set()).add(c.ability.name); });
      const by: Record<string, any[]> = {};
      (f.selfBuffs || []).forEach((e: any) => { if (cls[e.sourceID] && r.id2name[e.sourceID] && e.ability?.name) (by[`${e.sourceID}\t${e.ability.name}`] ||= []).push(e); });
      Object.entries(by).forEach(([key, es]) => {
        const [sid, name] = key.split('\t');
        const ap = es.filter(e => e.type === 'applybuff').map(e => e.timestamp);
        if (!ap.length) return;
        const x = (st[`${cls[+sid]}\t${name}`] ||= { dur: [], gaps: [], fights: 0, gains: 0 });
        x.fights++; x.gains += ap.length;
        for (let i = 1; i < ap.length; i++) x.gaps.push((ap[i] - ap[i - 1]) / 1000);
        ap.forEach(t => { const off = es.find(e => e.type === 'removebuff' && e.timestamp >= t); if (off) x.dur.push((off.timestamp - t) / 1000); });
      });
    });
  });
  const out: Record<string, SelfKind> = {};
  Object.entries(st).forEach(([key, x]) => {
    const [cls, name] = key.split('\t');
    if (known.has(name) || pressed[cls]?.has(name) || x.fights < 2 || !x.dur.length) return;
    const dur = median(x.dur), minGap = x.gaps.length ? Math.min(...x.gaps) : null;
    const cd = dur >= 5 && dur <= 60 && !NOT_A_COOLDOWN.test(name) && (minGap !== null ? minGap >= 90 : x.fights >= 3);
    if (cd) out[key] = 'cd'; else if (dur <= 45 && !NOT_A_PROC.test(name)) out[key] = 'proc';
  });
  return out;
}

/**
 * Adds a press for every gain of a buff-only cooldown, and returns each player's procs per attempt:
 * key `report index|fight id|player` -> proc name -> times (tenths of a second from the pull).
 */
export function applySelfBuffs(reps: Rep[], icon: (name: string, file?: string) => void): { procs: Record<string, Record<string, number[]>>; kinds: Record<string, SelfKind>; has: boolean } {
  const kinds = classifySelfBuffs(reps), procs: Record<string, Record<string, number[]>> = {};
  let has = false;
  reps.forEach(r => {
    const cls: Record<number, string> = {};
    (r.raw.fj.friendlies || []).forEach((f: any) => { cls[f.id] = f.type; });
    r.fights = r.fights.map(f => {
      if (!f.selfBuffs) return f;
      has = true;
      const gains = f.selfBuffs.filter((e: any) => e.type === 'applybuff' && r.id2name[e.sourceID]);
      const extra: any[] = [];
      gains.forEach((e: any) => {
        const kind = kinds[`${cls[e.sourceID]}\t${e.ability?.name}`];
        if (kind === 'cd') extra.push({ timestamp: e.timestamp, type: 'cast', sourceID: e.sourceID, fromBuff: true, ability: { name: e.ability.name, abilityIcon: e.ability.abilityIcon } });
        else if (kind === 'proc') {
          icon(e.ability.name, e.ability.abilityIcon);
          ((procs[`${r.index}|${f.id}|${r.id2name[e.sourceID]}`] ||= {})[e.ability.name] ||= []).push(Math.max(0, Math.round((e.timestamp - f.start_time) / 100)));
        }
      });
      if (!extra.length) return f;
      const add = (list: any[] | undefined) => list && [...list, ...extra].sort((a, b) => a.timestamp - b.timestamp);
      return { ...f, casts: add(f.casts), wipeCasts: add(f.wipeCasts) };
    });
  });
  return { procs, kinds, has };
}
