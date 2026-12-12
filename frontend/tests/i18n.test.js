import { beforeEach, describe, expect, it, vi } from 'vitest';
import tagalog from '../src/i18n/tagalog.js';
import tagalogStaff from '../src/i18n/tagalog-staff.js';
import { marks, serverSentences, translatableTexts, untranslatedTexts } from './helpers/words.js';

const staffWords = { ...tagalog, ...tagalogStaff };
const has = (words, text) => Object.hasOwn(words, text);

// Names, codes and key names. They read the same in every language.
const SAME_IN_EVERY_LANGUAGE = new Set([
  'OMSU-GUIDE', 'Facebook', 'English', 'Tagalog', 'Occidental Mindoro State University', 'Mamburao Campus',
  '… | OMSU-GUIDE', 'OMSU-GUIDE: …', '… KB', '… MB', 'Escape', 'Enter', 'Content-Type', 'Bearer …', 'ApiError', 'AbortError', 'AuthRetryableFetchError',
]);
// The names of page components, and of a table column that has no heading to read.
const isCodeName = (place, text) => place.startsWith('router.jsx:') || (place.startsWith('staff/ui.jsx:') && text === 'Actions');

describe('Tagalog', () => {
  it('covers every text of the site', () => {
    const missing = translatableTexts().filter(({ text, file }) => !has(file.startsWith('staff/') ? staffWords : tagalog, text));
    expect(missing).toEqual([]);
  });

  it('covers every sentence the API answers with', () => {
    expect(serverSentences().filter((text) => !has(staffWords, text))).toEqual([]);
  });

  it('keeps the blanks and links of the English text', () => {
    const changed = Object.entries(staffWords).filter(([english, filipino]) => marks(english).join() !== marks(filipino).join());
    expect(changed).toEqual([]);
  });

  it('has no text the site does not use', () => {
    const used = new Set([...translatableTexts().map(({ text }) => text), ...serverSentences()]);
    expect(Object.keys(staffWords).filter((text) => !used.has(text))).toEqual([]);
    expect(Object.keys(tagalogStaff).filter((text) => has(tagalog, text))).toEqual([]);
  });

  it('is asked for wherever the site shows words', () => {
    const shownAsWritten = untranslatedTexts().filter((found) => {
      const [, place, text] = /^(\S+) (.*)$/s.exec(found);
      return !SAME_IN_EVERY_LANGUAGE.has(text) && !isCodeName(place, text);
    });
    expect(shownAsWritten).toEqual([]);
  });
});

describe('choosing a language', () => {
  const browserLanguages = (...languages) => vi.spyOn(navigator, 'languages', 'get').mockReturnValue(languages);
  let i18n;

  beforeEach(async () => {
    localStorage.clear();
    vi.restoreAllMocks();
    vi.resetModules();
    i18n = await import('../src/lib/i18n.js');
  });

  it('starts in English', async () => {
    browserLanguages('en-PH', 'fil');
    await i18n.startLanguage();
    expect(i18n.t('Save')).toBe('Save');
    expect(document.documentElement.lang).toBe('en');
  });

  it('starts in Tagalog when the browser is in Filipino', async () => {
    browserLanguages('fil-PH', 'en-US');
    await i18n.startLanguage();
    expect(i18n.t('Programs')).toBe('Mga programa');
    expect(document.documentElement.lang).toBe('fil');
  });

  it('remembers the choice and prefers it over the browser', async () => {
    browserLanguages('en-PH');
    await i18n.setLanguage('fil');
    vi.resetModules();
    const nextVisit = await import('../src/lib/i18n.js');
    await nextVisit.startLanguage();
    expect(nextVisit.getLanguage()).toBe('fil');

    await nextVisit.setLanguage('en');
    expect(nextVisit.t('Programs')).toBe('Programs');
  });

  it('fills in the blanks, in both languages', async () => {
    expect(i18n.t('Page {page} of {total}', { page: 2, total: 5 })).toBe('Page 2 of 5');
    await i18n.setLanguage('fil');
    expect(i18n.t('Page {page} of {total}', { page: 2, total: 5 })).toBe('Pahina 2 ng 5');
  });

  it('gets the words of the staff portal only when they are needed', async () => {
    await i18n.setLanguage('fil');
    expect(i18n.t('Sign out')).toBe('Sign out');
    await i18n.needWords('staff');
    expect(i18n.t('Sign out')).toBe('Mag-sign out');
  });

  it('shows what the API answers in Tagalog too', async () => {
    const { serverText } = await import('../src/lib/serverText.js');
    expect(serverText('Program not found.')).toBe('Program not found.');
    await i18n.setLanguage('fil');
    expect(serverText('Invalid id.')).toBe('Hindi wasto ang id.');
    expect(serverText('Program not found.')).toBe('Hindi nahanap ang Programa.');
    expect(serverText('Unang Taon')).toBe('Unang Taon');
    expect(serverText('Something nobody translated')).toBe('Something nobody translated');
  });
});
