/** Turning a part of the page into a PNG, and getting it onto the clipboard or disk. */
import { toBlob } from 'html-to-image';

export async function nodeToPng(node: HTMLElement, background = '#202020'): Promise<Blob> {
  // Icons that can't be fetched (offline, or blocked) are left blank instead of stopping the picture.
  const blank = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
  const draw = toBlob(node, {
    backgroundColor: background, pixelRatio: 2, imagePlaceholder: blank,
    filter: n => !(n instanceof HTMLElement && n.classList.contains('no-print')),
  });
  const timeout = new Promise<null>((_, no) => setTimeout(() => no(new Error('The picture took too long. Try again, or use Copy text.')), 20000));
  const blob = await Promise.race([draw, timeout]);
  if (!blob) throw new Error('The picture could not be made.');
  return blob;
}

export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url; link.download = name;
  document.body.appendChild(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/** Copies a PNG to the clipboard. Returns false where the browser doesn't allow it. */
export async function copyPng(blob: Blob) {
  try {
    if (!('ClipboardItem' in window) || !navigator.clipboard?.write) return false;
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    return true;
  } catch { return false; }
}

export async function copyText(text: string) {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    const t = document.createElement('textarea');
    t.value = text; t.style.position = 'fixed'; t.style.opacity = '0';
    document.body.appendChild(t); t.select();
    const ok = document.execCommand('copy'); t.remove();
    return ok;
  }
}
