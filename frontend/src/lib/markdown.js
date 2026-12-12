/*
 * The small part of Markdown this site needs, for the answers AI writes and
 * for the staff guide. The result is data, never HTML, so nothing written by
 * AI can run on the page.
 */

const HEADING = /^(#{1,4})\s+(.+)$/;
const LIST_ITEM = /^\s*([-*•]|\d+[.)])\s+(.+)$/;
const INLINE = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^()\s]+\))/;

const tableCells = (line) =>
  line
    .replace(/^\||\|$/g, '')
    .split('|')
    .map((cell) => cell.trim());

/** Splits a text into blocks: headings, paragraphs, lists, notes and tables. */
export function parseMarkdown(text) {
  const blocks = [];
  let open = false; // whether the next line can belong to the last block

  for (const raw of String(text ?? '').split(/\r?\n/)) {
    const line = raw.trim();
    const last = blocks.at(-1);
    if (!line) {
      open = false;
      continue;
    }
    const heading = HEADING.exec(line);
    const item = LIST_ITEM.exec(raw);
    if (heading) {
      blocks.push({ type: 'heading', level: heading[1].length, text: heading[2] });
      open = false;
      continue;
    }
    if (item) {
      const ordered = /^\d/.test(item[1]);
      // A blank line between its items does not end a list.
      if (last?.type === 'list' && last.ordered === ordered) last.items.push(item[2].trim());
      else blocks.push({ type: 'list', ordered, items: [item[2].trim()] });
    } else if (line.startsWith('>')) {
      const note = line.replace(/^>\s?/, '');
      if (open && last?.type === 'note') last.text += `\n${note}`;
      else blocks.push({ type: 'note', text: note });
    } else if (line.startsWith('|')) {
      if (!open || last?.type !== 'table') blocks.push({ type: 'table', head: tableCells(line), rows: [] });
      else if (!/^[|\s:-]+$/.test(line)) last.rows.push(tableCells(line));
    } else if (open && last?.type === 'list' && /^\s{2,}/.test(raw)) {
      last.items.push(`${last.items.pop()} ${line}`);
    } else if (open && last?.type === 'paragraph') {
      last.text += `\n${line}`;
    } else {
      blocks.push({ type: 'paragraph', text: line });
    }
    open = true;
  }
  return blocks;
}

/** Splits a line into plain, bold, code and link parts. */
export function parseInline(text) {
  return text
    .split(INLINE)
    .filter(Boolean)
    .map((part) => {
      const [, bold] = /^\*\*(.+)\*\*$/.exec(part) ?? [];
      if (bold) return { type: 'bold', text: bold };
      const [, code] = /^`(.+)`$/.exec(part) ?? [];
      if (code) return { type: 'code', text: code };
      const [, label, url] = /^\[(.+)\]\((.+)\)$/.exec(part) ?? [];
      if (label) return { type: 'link', text: label, url };
      return { type: 'text', text: part };
    });
}

/** The address of a heading on its page: "Sign in" → "sign-in". */
export const headingId = (text) =>
  text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
