import { Fragment, createElement, useSyncExternalStore } from 'react';

/*
 * The site's words in English and Tagalog. The English text is also the key:
 *
 *   t('Save')                          → "Save" or "I-save"
 *   t('{count} subjects', { count })   → fills in the blanks
 *   rich('Read <a>this</a>.', { a: (text) => <Link to="/about">{text}</Link> })
 *   msg('Programs')                    → marks words kept in a constant; t() translates them when they are shown
 *
 * Text without a Tagalog version stays in English, and tests/i18n.test.js fails.
 * What staff encode (programs, subjects, announcements) is shown as written.
 */
export const LANGUAGES = { en: 'English', fil: 'Tagalog' };
const STORAGE_KEY = 'omsu-guide.language';

// Downloaded only by people who read the site in Tagalog.
const DICTIONARIES = {
  public: () => import('../i18n/tagalog.js'),
  staff: () => import('../i18n/tagalog-staff.js'),
};

let language = 'en';
let words = {};
const needed = new Set(['public']);
const loaded = new Set();
const listeners = new Set();

const fill = (text, values) =>
  values ? text.replace(/\{(\w+)\}/g, (blank, name) => (Object.hasOwn(values, name) ? String(values[name]) : blank)) : text;

/** Text in the visitor's language. */
export function t(text, values) {
  return fill(language === 'en' ? text : (words[text] ?? text), values);
}

/** Marks text in a constant, so it is translated where it is shown. */
export const msg = (text) => text;

/** Text with parts drawn by `parts`, such as links: <name>…</name> becomes parts.name('…'). */
export function rich(text, parts, values) {
  return t(text, values)
    .split(/(<(\w+)>.*?<\/\2>)/)
    .flatMap((piece, position, pieces) => {
      // Splitting on two groups leaves [text, match, name, text, …]; the name is only there for matching.
      if (position % 3 === 2) return [];
      const match = position % 3 === 1 ? /^<(\w+)>(.*)<\/\1>$/.exec(pieces[position]) : null;
      const content = match && parts[match[1]] ? parts[match[1]](match[2]) : piece;
      return [createElement(Fragment, { key: position }, content)];
    });
}

export const getLanguage = () => language;
/** For dates and numbers. */
export const getLocale = () => (language === 'fil' ? 'fil-PH' : 'en-PH');

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The current language; a component that uses it is drawn again when the language changes. */
export const useLanguage = () => useSyncExternalStore(subscribe, getLanguage);

/** A page that follows the language. Everything it draws follows along, and keeps what people typed. */
export function translated(Page) {
  return function TranslatedPage(props) {
    useLanguage();
    return createElement(Page, props);
  };
}

async function loadWords() {
  for (const part of needed) {
    if (loaded.has(part)) continue;
    const { default: more } = await DICTIONARIES[part]();
    words = { ...words, ...more };
    loaded.add(part);
  }
}

/** Gets a part of the site's words ready: "staff" for the staff portal. */
export async function needWords(part) {
  needed.add(part);
  if (language === 'en') return;
  // Without them (for example, offline) the page still works, in English.
  await loadWords().catch(() => {});
}

function savedLanguage() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved && Object.hasOwn(LANGUAGES, saved)) return saved;
  } catch {
    // Storage can be off, such as in private windows.
  }
  return /^(fil|tl)\b/i.test(navigator.languages?.[0] ?? navigator.language ?? '') ? 'fil' : 'en';
}

async function apply(next) {
  if (next !== 'en') await loadWords();
  language = next;
  document.documentElement.lang = next;
  for (const listener of listeners) listener();
}

/** Changes the language of the whole site and remembers it on this device. */
export async function setLanguage(next) {
  await apply(next);
  try {
    localStorage.setItem(STORAGE_KEY, next);
  } catch {
    // It still applies until the page is closed.
  }
}

/** Starts in the language chosen before, or else the browser's. */
export async function startLanguage() {
  try {
    await apply(savedLanguage());
  } catch {
    await apply('en');
  }
}
