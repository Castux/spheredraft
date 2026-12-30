/* The Help dialog: docs/guide.md, built into the page and shown with a table of contents. */
import GUIDE from '../../docs/guide.md?raw';
import { parseBlocks, parseInline } from '../core/markdown.js';
import { $, el } from './dom.js';

const inline = (s) =>
  parseInline(s).map((n) =>
    n.t === 'b'
      ? el('strong', {}, n.text)
      : n.t === 'code'
        ? el('code', {}, n.text)
        : n.t === 'a'
          ? /^https?:/.test(n.href)
            ? el('a', { href: n.href, target: '_blank', rel: 'noopener' }, n.text)
            : n.text // links inside the repository mean nothing here
          : n.text,
  );
function render(body) {
  const blocks = parseBlocks(GUIDE);
  const toc = el('ul', { class: 'toc' });
  const content = blocks.map((b, i) => {
    if (b.t === 'h') {
      // the guide's title is the dialog's; its sections start at h3
      const h = el(['h2', 'h3', 'h4'][b.level - 1], { id: 'guide-' + i }, inline(b.text));
      if (b.level === 2) {
        const go = () => h.scrollIntoView({ block: 'start' });
        toc.append(el('li', {}, el('button', { type: 'button', class: 'link', onclick: go }, b.text)));
      }
      return h;
    }
    if (b.t === 'p') return el('p', {}, inline(b.text));
    if (b.t === 'ul')
      return el(
        'ul',
        {},
        b.items.map((t) => el('li', {}, inline(t))),
      );
    return el(
      'table',
      {},
      el(
        'thead',
        {},
        el(
          'tr',
          {},
          b.head.map((c) => el('th', {}, inline(c))),
        ),
      ),
      el(
        'tbody',
        {},
        b.rows.map((r) =>
          el(
            'tr',
            {},
            r.map((c) => el('td', {}, inline(c))),
          ),
        ),
      ),
    );
  });
  // the contents go after the introduction, before the first section
  const first = blocks.findIndex((b) => b.t === 'h' && b.level === 2);
  content.splice(first < 0 ? content.length : first, 0, el('nav', { 'aria-label': 'Contents' }, toc));
  body.replaceChildren(...content);
}
export function openHelp() {
  const body = $('helpbody');
  if (!body.childElementCount) render(body);
  $('helpd').showModal();
  body.scrollTop = 0;
}
