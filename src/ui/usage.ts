/**
 * Visit counter (GoatCounter). Off until GUILD.usageCode holds the guild's site code.
 * Sends: which screen was opened, whether the officer screens were unlocked, and the character picked under
 * "Which one is you?" (Andrea chose names on 21 Dec 2026). Never sends log data, keys, the rota or the password.
 * Each request is a 1x1 picture from https://<code>.goatcounter.com/count, so it needs no script from outside.
 */
import { GUILD } from '../config/guild';

const code = /^[a-z0-9-]{1,60}$/.test(GUILD.usageCode) ? GUILD.usageCode : '';
const live = () => !!code && /^https?:$/.test(window.location.protocol) && !/^(localhost|127\.|\[::1\])/.test(window.location.hostname);

function send(path: string, title: string, event: boolean) {
  if (!live()) return;
  try {
    const q = new URLSearchParams({ p: path, t: title, rnd: Math.random().toString(36).slice(2) });
    if (event) q.set('e', 'true');
    new Image().src = `https://${code}.goatcounter.com/count?${q}`;
  } catch { /* counting must never break the page */ }
}

/** True the first time `key` is seen today in this browser. */
function firstToday(key: string) {
  try {
    const k = `usage:${key}`, day = new Date().toISOString().slice(0, 10);
    if (window.localStorage.getItem(k) === day) return false;
    window.localStorage.setItem(k, day);
    return true;
  } catch { return true; }
}

let last = '';
/** A screen was opened. `screen` is a page or report tab, never a player's name. */
export function countScreen(screen: string) {
  if (screen === last) return;
  last = screen;
  send(`/${screen}`, screen, false);
}

/** Once a day per browser: which view is in use, and the character the visitor says they are. */
export function countVisitor(officer: boolean, me: string) {
  if (firstToday(officer ? 'officer' : 'raider')) send(officer ? 'view/officer' : 'view/raider', officer ? 'Officer view' : 'Raider view', true);
  const name = me.trim().slice(0, 40);
  if (name && firstToday(`who:${name}`)) send(`who/${name}`, name, true);
}
