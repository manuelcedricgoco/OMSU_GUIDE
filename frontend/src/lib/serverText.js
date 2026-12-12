import { getLanguage, msg, t } from './i18n.js';

/** Sentences the API completes with a name or number. Longer ones come before those they contain. */
const SENTENCES = [
  msg('Each {label} must be at most {max} characters.'),
  msg('List at most {max} {label}s.'),
  msg('{label} must be at least {min} characters.'),
  msg('{label} must be at most {max} characters.'),
  msg('{label} must be a whole number.'),
  msg('{label} must be a number.'),
  msg('{label} cannot be less than {min}.'),
  msg('{label} cannot be more than {max}.'),
  msg('{label} is required.'),
  msg('{what} not found.'),
  msg('Choose only one answer for "{question}".'),
  msg('Choose up to {max} answers for "{question}".'),
  msg('{term} has {units} units, which is more than {max}.'),
  msg('{code} has no unit value.'),
  msg('{code} is a new subject; it will be published together with this curriculum.'),
].map((sentence) => ({
  sentence,
  names: [...sentence.matchAll(/\{(\w+)\}/g)].map(([, name]) => name),
  pattern: new RegExp(`^${sentence.replace(/[.?]/g, '\\$&').replace(/\{\w+\}/g, '(.+?)')}$`),
}));

/** "First Year, First Semester" in the visitor's language, one part at a time. */
const inWords = (value) =>
  value
    .split(', ')
    .map((part) => t(part))
    .join(', ');

/** What the API says, in the visitor's language. Anything without a translation stays in English. */
export function serverText(text) {
  if (getLanguage() === 'en' || typeof text !== 'string') return text;
  const translation = t(text);
  if (translation !== text) return translation;
  for (const { sentence, names, pattern } of SENTENCES) {
    const match = pattern.exec(text);
    if (match) return t(sentence, Object.fromEntries(names.map((name, position) => [name, inWords(match[position + 1])])));
  }
  return text;
}
