import { invoke } from '@tauri-apps/api/core';
import type { EditorView } from 'prosemirror-view';
import type { Mark } from 'prosemirror-model';
import { S, L } from '../../app/store';
import { report, native } from '../../app/rhythm';
import { schema } from './markdown';

export function attachment(href: string) {
  return /^\.\.\/attachments\/[a-f0-9-]+(?:\.[a-z0-9]+)?$/.test(href) ? href.slice(3) : null;
}
export function linkView(mark: Mark) {
  const dom = document.createElement('a');
  dom.className = 'n-tok n-link';
  const href = String(mark.attrs.href);
  dom.dataset.href = href;
  const file = attachment(href);
  if (!file) {
    dom.href = href;
    if (mark.attrs.title) dom.title = mark.attrs.title;
    return { dom, contentDOM: dom };
  }
  dom.title = L('在访达中查看', 'Reveal in Finder');
  dom.classList.add('n-attachment');
  const label = document.createElement('span');
  if (/\.(png|jpe?g|gif|webp)$/.test(file)) {
    const img = document.createElement('img');
    img.src = S.backend!.fileUrl(file);
    img.loading = 'lazy';
    img.alt = '';
    img.contentEditable = 'false';
    dom.append(img);
  }
  dom.append(label);
  dom.onclick = (e) => {
    e.preventDefault();
    if (native()) void invoke('show_attachment', { rel: file }).catch(report);
    else window.open(S.backend!.fileUrl(file), '_blank', 'noopener');
  };
  return { dom, contentDOM: label };
}
export async function attach(view: EditorView, files: File[]) {
  const backend = S.backend!;
  try {
    const links = [];
    for (const f of files) {
      const ext = /\.[a-z0-9]+$/i.exec(f.name)?.[0].toLowerCase() || '';
      const path = 'attachments/' + crypto.randomUUID() + ext;
      const bytes = new Uint8Array(await f.arrayBuffer());
      if (S.backend !== backend) throw Error(L('日记本换了一本', 'You switched journals'));
      await backend.writeBinary(path, bytes);
      if (links.length) links.push(schema.text(' '));
      links.push(
        schema.text(f.name.replace(/[[\]\\\r\n]/g, '_') || 'file', [
          schema.marks.link.create({ href: '../' + path }),
        ]),
      );
    }
    if (view.isDestroyed || S.backend !== backend)
      throw Error(L('附件存好了，在原来那本日记的文件夹里', 'Saved, in the folder of the journal you came from'));
    view.dispatch(
      view.state.tr.replaceWith(view.state.selection.from, view.state.selection.to, links).scrollIntoView(),
    );
    view.focus();
  } catch (err) {
    report(err);
  }
}
