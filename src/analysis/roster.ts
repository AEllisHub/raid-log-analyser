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

export function parsePastedRota(text: string): Roster {
  const lines = text.split(/\r?\n/).filter(l => l.trim());
  const rows = lines.map(l => (l.includes('\t') ? l.split('\t') : l.split(',')));
  return parseRota(rows);
}
