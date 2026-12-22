import { ROLES, type Role } from '../config/game';
import type { Roster } from './types';

const isRole = (x: string): x is Role => (ROLES as readonly string[]).includes(x);

/**
 * Reads rows copied from the Raid Rota tab (columns I to Q):
 * Nick, Main, Role, Class, Off role, Offspec, Alt, Alt role, Alt class.
 * Paste them tab-separated (straight from Google Sheets) or comma-separated.
 */
export function parseRota(rows: string[][]): Roster {
  const out: Roster = {};
  rows.forEach(r => {
    const [nk, main, role, cls, off, , alt, altRole, altCls] = r.map(x => String(x || '').trim());
    if (!nk || nk.toUpperCase() === 'VACANT' || !main) return;
    if (isRole(role)) out[main] = { nick: nk, role, cls, offRole: isRole(off) ? off : undefined };
    if (alt && alt !== 'TBC' && alt !== main && isRole(altRole)) out[alt] = { nick: nk, role: altRole, cls: altCls, alt: true };
  });
  return out;
}

/**
 * Reads a paste from the Raid Rota tab however much of it was copied: the whole tab (Ctrl+A), a block that
 * includes the header row, or just the member rows. With a header (Main, Role, Class) the columns are found by
 * name; without one, each row is read from the first cell that is followed by a character name and a role.
 */
export function parsePastedRota(text: string): Roster {
  const lines = text.split(/\r?\n/).filter(l => l.trim());
  const rows = lines.map(l => (l.includes('\t') ? l.split('\t') : l.split(',')).map(x => x.trim()));
  const head = rows.findIndex(r => r.includes('Main') && r.includes('Role') && r.includes('Class'));
  if (head >= 0) {
    const h = rows[head], main = h.indexOf('Main');
    // Nick is the column before Main; Off_R, the offspec class, Alt and its role and class follow Class
    const out = parseRota(rows.slice(head + 1).filter(r => r.length > main).map(r => r.slice(Math.max(0, main - 1), main + 8)));
    if (Object.keys(out).length) return out;
  }
  const aligned = rows.map(r => { const i = r.findIndex((_, k) => k + 2 < r.length && !!r[k] && !!r[k + 1] && isRole(r[k + 2])); return i > 0 ? r.slice(i) : r; });
  return parseRota(aligned);
}
