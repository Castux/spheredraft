/* Reads the small part of Markdown that docs/guide.md uses, into blocks the Help dialog can show.
   Headings (#, ##, ###), paragraphs, "- " lists, tables, and inline **bold**, `code` and [links](url).
   Anything else is read as plain text. */

/* Returns [{t: 'h', level, text} | {t: 'p', text} | {t: 'ul', items} | {t: 'table', head, rows}] */
export function parseBlocks(md) {
  const out = [];
  let para = null;
  let list = null;
  let table = null;
  const end = () => {
    para = list = table = null;
  };
  const cells = (line) =>
    line
      .trim()
      .replace(/^\||\|$/g, '')
      .split('|')
      .map((c) => c.trim());
  for (const raw of md.split(/\r?\n/)) {
    const line = raw.trimEnd();
    const h = /^(#{1,3}) (.*)$/.exec(line);
    if (!line.trim()) end();
    else if (h) {
      end();
      out.push({ t: 'h', level: h[1].length, text: h[2] });
    } else if (line.startsWith('|')) {
      if (!table) {
        end();
        out.push((table = { t: 'table', head: cells(line), rows: [] }));
      } else if (!/^\|[\s:|-]+\|$/.test(line)) table.rows.push(cells(line));
    } else if (line.startsWith('- ')) {
      if (!list) {
        end();
        out.push((list = { t: 'ul', items: [] }));
      }
      list.items.push(line.slice(2));
    } else if (list && /^\s+\S/.test(raw)) {
      list.items[list.items.length - 1] += ' ' + line.trim();
    } else if (para) para.text += ' ' + line.trim();
    else {
      end();
      out.push((para = { t: 'p', text: line.trim() }));
    }
  }
  return out;
}

/* Returns [{t: 'text' | 'b' | 'code', text} | {t: 'a', text, href}] */
export function parseInline(s) {
  const out = [];
  const re = /\*\*(.+?)\*\*|`([^`]+)`|\[([^\]]+)\]\(([^)\s]+)\)/g;
  let at = 0;
  for (let m; (m = re.exec(s));) {
    if (m.index > at) out.push({ t: 'text', text: s.slice(at, m.index) });
    if (m[1] != null) out.push({ t: 'b', text: m[1] });
    else if (m[2] != null) out.push({ t: 'code', text: m[2] });
    else out.push({ t: 'a', text: m[3], href: m[4] });
    at = re.lastIndex;
  }
  if (at < s.length) out.push({ t: 'text', text: s.slice(at) });
  return out;
}
