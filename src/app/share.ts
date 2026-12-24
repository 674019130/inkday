/* One day leaving the app: which things are in it, and the three ways it can be carried away. */
import { invoke } from '@tauri-apps/api/core';
import { tokenize } from '../core/inline';
import { asEmoji, asHtml, asText, compose, spoken, thingText, withStops, type Piece, type Thing } from '../core/sentence';
import { emojiOf } from '../core/iconsCatalog';
import { S, personOf } from './store';
import { lex } from './actions';
import { useIcons } from './organize';
import { native } from './rhythm';
import { copyText, download } from './export';

/** The day's things in reading order, each with its spoken words and its icon. Ones moved to another day are out. */
export function useThings(date: string): Thing[] {
  const d = S.vault.days[date];
  const live = [
    ...(d?.first ?? []).map((t) => ({ t, top: true })),
    ...(d?.second ?? []).map((t) => ({ t, top: false })),
  ].filter((x) => !x.t.forwarded);
  const names = lex();
  const lang = spoken(live.map((x) => x.t.text), S.settings.lang);
  const texts = live.map(({ t }) => thingText(tokenize(t.text, names, { today: date }), (w) => personOf(w.id ?? w.v)?.name ?? w.v, lang));
  const icons = useIcons(texts);
  return live.map(({ t, top }, i) => ({ id: t.id, st: t.st, top, icon: icons[i].icon, pending: icons[i].pending, ...withStops(texts[i], icons[i].stops, icons[i].at) }));
}

/** The language a day is told in. */
export const langOf = (things: Thing[]) => spoken(things.map((t) => t.text), S.settings.lang);

export const sentenceOf = (things: Thing[], date: string): Piece[] => compose(things, date, S.today, langOf(things));

export const emojiText = (pieces: Piece[]) => asEmoji(pieces, emojiOf);

/** Formatted for whoever can take it, clean words for whoever cannot. */
export async function copyFormatted(pieces: Piece[]): Promise<void> {
  const [html, text] = [asHtml(pieces), asText(pieces)];
  if (native()) return invoke('copy_rich', { html, text });
  if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) return copyText(text);
  const part = (type: string, s: string) => new Blob([s], { type });
  await navigator.clipboard.write([
    new ClipboardItem({ 'text/html': part('text/html', html), 'text/plain': part('text/plain', text) }),
  ]);
}

const bytesOf = async (png: Promise<Blob>) => new Uint8Array(await (await png).arrayBuffer());

export async function copyPicture(png: Promise<Blob>): Promise<void> {
  if (native()) return invoke('copy_image', await bytesOf(png));
  // Safari only allows this inside the click, so the picture goes in as a promise.
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
}

/** The saved name, or null when the dialog was cancelled. */
export async function savePicture(png: Promise<Blob>, name: string): Promise<string | null> {
  if (native()) return invoke('export_image', await bytesOf(png), { headers: { 'x-name': name } });
  return download(await png, name);
}
