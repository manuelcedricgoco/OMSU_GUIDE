import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { parseAst } from 'vite';

const ROOT = join(import.meta.dirname, '../../..');
const TRANSLATES = new Set(['t', 'msg', 'rich']);

// Attributes that nobody reads or hears.
const HIDDEN_ATTRIBUTES = new Set(
  ('className to href id key htmlFor type name role rel target idPrefix aria-controls aria-labelledby aria-describedby aria-hidden aria-live ' +
    'tone status kind side swatch scope size value autoComplete inputMode enterKeyHint lang accept').split(' '),
);

/** Every JavaScript file of a folder of the project, with its parsed code. */
function readCode(folder, skip = () => false) {
  return readdirSync(join(ROOT, folder), { recursive: true })
    .map((name) => name.replace(/\\/g, '/'))
    .filter((name) => /\.jsx?$/.test(name) && !skip(name))
    .map((name) => {
      const code = readFileSync(join(ROOT, folder, name), 'utf8');
      return { name, code, tree: parseAst(code, { lang: 'jsx' }) };
    });
}

const children = (node) =>
  Object.entries(node)
    .filter(([key]) => key !== 'parent')
    .flatMap(([, value]) => value)
    .filter((value) => value && typeof value.type === 'string');

function walk(node, visit) {
  // visit() returns the nodes to look into instead of all children, if it wants to choose.
  for (const child of visit(node) ?? children(node)) walk(child, visit);
}

/** The texts an expression can be: one for a plain string, several for `open ? 'Close' : 'Open'`. */
function texts(node) {
  if (node?.type === 'Literal' && typeof node.value === 'string') return [node.value];
  if (node?.type === 'TemplateLiteral' && node.expressions.length === 0) return [node.quasis[0].value.cooked];
  if (node?.type === 'ConditionalExpression') return [...texts(node.consequent), ...texts(node.alternate)];
  if (node?.type === 'LogicalExpression') return [...texts(node.left), ...texts(node.right)];
  return [];
}

const isCall = (node, names) => node.type === 'CallExpression' && node.callee.type === 'Identifier' && names.has(node.callee.name);

/** Every text of the site that can be translated: [{ text, file }]. */
export function translatableTexts() {
  const found = [];
  for (const { name, tree } of readCode('frontend/src', (file) => file.startsWith('i18n/'))) {
    walk(tree, (node) => {
      if (isCall(node, TRANSLATES)) for (const text of texts(node.arguments[0])) found.push({ text, file: name });
      if (isCall(node, new Set(['plural']))) {
        for (const one of texts(node.arguments[1])) {
          found.push({ text: one, file: name });
          if (!node.arguments[2]) found.push({ text: `${one}s`, file: name });
        }
        for (const many of texts(node.arguments[2])) found.push({ text: many, file: name });
      }
    });
  }
  return found.filter(({ text }) => text);
}

/** Looks like words for people rather than a code, an address or a class name. */
function readsLikeWords(text) {
  const words = text.trim();
  if (/^[A-Z][a-z]+/.test(words)) return true;
  return /\s/.test(words) && /[A-Za-z]{2,}/.test(words) && !/^[a-z0-9:.\-/[\]()_,%#!*&<>= ]+$/.test(words);
}

/** Text that is shown as it is, whatever the language: ["Shell.jsx:12 Sign out"]. */
export function untranslatedTexts() {
  const found = [];
  for (const { name, code, tree } of readCode('frontend/src', (file) => file.startsWith('i18n/'))) {
    const report = (node, text) => found.push(`${name}:${code.slice(0, node.start).split('\n').length} ${text.trim()}`);
    walk(tree, (node) => {
      if (/^(Import|Export)/.test(node.type) && node.source) return [];
      if (node.type === 'JSXAttribute' && HIDDEN_ATTRIBUTES.has(node.name.name)) return [];
      // What fills the blanks of a translated text can still hold words of its own.
      if (isCall(node, TRANSLATES)) return node.arguments.slice(1);
      if (isCall(node, new Set(['plural']))) return node.arguments.slice(0, 1);
      if (node.type === 'JSXText' && /[A-Za-z]{2,}/.test(node.value)) report(node, node.value);
      if (node.type === 'Literal' && typeof node.value === 'string' && readsLikeWords(node.value)) report(node, node.value);
      if (node.type === 'TemplateLiteral') {
        const text = node.quasis.map((part) => part.value.cooked).join('…');
        if (readsLikeWords(text)) report(node, text);
      }
      return undefined;
    });
  }
  return found;
}

/** Sentences the API or the database can answer with. */
export function serverSentences() {
  const found = new Set();
  // Not what these write: log lines, the email, and what AI is told.
  const skip = (file) => /^(server|config\/env|services\/passwordEmail|services\/assistant\/\w+)\.js$/.test(file);
  for (const { tree } of readCode('backend/src', skip)) {
    walk(tree, (node) => {
      if (node.type === 'Literal' && typeof node.value === 'string' && /^[A-Z].*\s.*\.$/s.test(node.value)) found.add(node.value);
    });
  }
  const migrations = join(ROOT, 'supabase/migrations');
  for (const name of readdirSync(migrations)) {
    const sql = readFileSync(join(migrations, name), 'utf8');
    for (const [, text] of sql.matchAll(/raise\s+exception\s+'((?:[^']|'')+)'/gi)) {
      // Messages with a % are for programmers: they say which record type the code got wrong.
      if (!text.includes('%')) found.add(text.replace(/''/g, "'"));
    }
  }
  return [...found];
}

/** The parts of a text that every language must keep: its {blanks} and <links>. */
export const marks = (text) => [...text.matchAll(/\{\w+\}|<\/?\w+>/g)].map(([mark]) => mark).sort();
