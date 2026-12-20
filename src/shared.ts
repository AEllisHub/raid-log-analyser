/**
 * "Share this night as a file": the app can save a copy of itself with one night's analysis built in,
 * which anyone can open with a double-click (no key, no requests). This module reads that built-in
 * night, and keeps a clean copy of the page so a new share file can be made from it.
 */
import type { Analysis } from './analysis/types';

const DATA_ID = 'raid-data';

function readShared(): Analysis | null {
  const el = document.getElementById(DATA_ID);
  if (!el?.textContent) return null;
  try { return JSON.parse(el.textContent) as Analysis; } catch { return null; }
}

/** The page's own HTML as loaded, before React draws anything and without any built-in night. */
const SOURCE = (() => {
  const doc = document.documentElement.cloneNode(true) as HTMLElement;
  doc.querySelector('#' + DATA_ID)?.remove();
  const root = doc.querySelector('#root');
  if (root) root.innerHTML = '';
  return '<!doctype html>\n' + doc.outerHTML;
})();

export const SHARED = readShared();

export function shareFile(a: Analysis): Blob {
  const json = JSON.stringify(a).replace(/</g, '\\u003c');
  const tag = `<script id="${DATA_ID}" type="application/json">${json}</script>`;
  // The code inside the page also contains the text "</body>", so insert before the last one.
  const at = SOURCE.lastIndexOf('</body>');
  const html = at >= 0 ? SOURCE.slice(0, at) + tag + '\n' + SOURCE.slice(at) : SOURCE + tag;
  return new Blob([html], { type: 'text/html' });
}
