/**
 * Officer lock. The password is never in the code: only a salted, slow fingerprint of it (PBKDF2-SHA256).
 * Typing the right password in Settings unlocks the officer screens in that browser.
 *
 * What this is and isn't: it keeps the officer screens (talking points, Discord post, loot order, roster, settings)
 * out of sight for anyone using the app normally. It is not encryption. The app and the logs are public, so someone
 * who reads the source code can still work the same things out from the same logs.
 */
const ITER = 310000;
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));

async function derive(password: string, salt: Uint8Array, iter: number): Promise<Uint8Array> {
  if (!globalThis.crypto?.subtle) throw new Error("This browser can't check passwords here. Open the team link (https) instead of a local file.");
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations: iter }, key, 256));
}

/** Makes the line that goes in src/config/guild.ts as officerLock. Safe to share: it can't be turned back into the password. */
export async function makeLock(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `v1.${ITER}.${b64(salt)}.${b64(await derive(password, salt, ITER))}`;
}

export async function checkLock(lock: string, password: string): Promise<boolean> {
  const [v, iter, salt, hash] = lock.split('.');
  if (v !== 'v1' || !salt || !hash) return false;
  const got = b64(await derive(password, unb64(salt), +iter));
  let diff = got.length ^ hash.length;
  for (let i = 0; i < Math.min(got.length, hash.length); i++) diff |= got.charCodeAt(i) ^ hash.charCodeAt(i);
  return diff === 0;
}

/** Report tabs only officers see. */
export const OFFICER_TABS = ['talking', 'loot', 'discord'];
