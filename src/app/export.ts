import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { native } from './rhythm';

/** Hands a file to the browser's own download. */
export function download(blob: Blob, name: string): string {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.style.display = 'none';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return name;
}

/** Save a Markdown document via native macOS save dialog in Tauri, or browser file download otherwise.
 *  Returns the saved file name, or `null` if the user cancelled the save dialog. */
export async function exportMarkdown(name: string, content: string): Promise<string | null> {
  if (native()) {
    return invoke<string | null>('export_markdown', { name, content });
  }
  return download(new Blob([content], { type: 'text/markdown;charset=utf-8' }), name);
}

/** Binds laid-out pages into a PDF. `binding` is called once a place has been picked and the work begins.
 *  Outside the app the browser's own print window takes over, and there is no name to answer with. */
export async function exportBook(name: string, html: string, spec: string, binding: () => void): Promise<string | null> {
  if (!native()) {
    binding();
    await print(html);
    return null;
  }
  const off = await listen('book-binding', binding);
  try {
    return await invoke<string | null>('export_book', { name, html, spec });
  } finally {
    off();
  }
}

function print(html: string): Promise<void> {
  return new Promise((done) => {
    const frame = document.createElement('iframe');
    frame.style.cssText = 'position:fixed;left:-9999px;width:420px;height:595px;border:0;';
    frame.setAttribute('aria-hidden', 'true');
    frame.onload = () => {
      const w = frame.contentWindow!;
      void w.document.fonts.ready.then(() => {
        w.print();
        done();
        setTimeout(() => frame.remove(), 60_000);
      });
    };
    frame.srcdoc = html;
    document.body.append(frame);
  });
}

/** Shows the file saved last in the Finder. */
export const revealExport = () => invoke<void>('reveal_export');

/** Copy plain text to the clipboard with a fallback when `navigator.clipboard` is unavailable. */
export async function copyText(text: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const el = document.createElement('textarea');
  el.value = text;
  el.setAttribute('readonly', '');
  el.style.position = 'fixed';
  el.style.opacity = '0';
  document.body.append(el);
  el.select();
  const ok = document.execCommand('copy');
  el.remove();
  if (!ok) throw new Error('Clipboard unavailable');
}
