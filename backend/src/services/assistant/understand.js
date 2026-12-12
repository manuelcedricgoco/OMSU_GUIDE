/*
 * Finds the pieces of information that a question is about, without AI. AI
 * answers start from these pieces, and visitors who do not use AI see them.
 */

/** Letters and numbers only, so that "BS-IT?" and "bs it" compare the same. */
export const plain = (text) =>
  String(text)
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

// Words that say nothing about the topic: common Tagalog ones (the database knows
// the English ones), and those that fit every page of this site.
const SMALL_WORDS = new Set(
  ('ang ng sa na mga ba po ako ko mo ka ano anong ilan ilang may mayroon meron wala para kung kapag pag at o ay ito iyan yan yung paano pano saan ' +
    'sino kailan gusto pwede puwede pwedeng puwedeng lang lng din rin naman nga pala kasi daw raw ni si kay kayo kami tayo sila siya nila namin natin ' +
    'nito niya nyo ninyo dito doon yun iyon hindi oo opo lahat bawat mas pinaka tungkol tell please know want ' +
    'program programs programa subject subjects campus university omsu student students').split(' '),
);

// What visitors call things in Tagalog → the English words the site uses.
const IN_ENGLISH = new Map(
  Object.entries({
    trabaho: 'job career work',
    hanapbuhay: 'job career work',
    papasukan: 'job career work',
    lisensya: 'license licensure',
    kurso: 'program course',
    bayad: 'tuition fee',
    bayarin: 'tuition fee',
    matrikula: 'tuition fee',
    guro: 'teacher teaching',
    titser: 'teacher teaching',
    magturo: 'teacher teaching',
    kompyuter: 'computer computing',
    negosyo: 'business',
    opisina: 'office',
    oras: 'hours',
    iskolar: 'scholarship',
    iskolarship: 'scholarship',
    scholar: 'scholarship',
    pumasok: 'admission',
    makapasok: 'admission',
    pagpasok: 'admission',
    kailangan: 'requirements',
    taon: 'year',
    semestre: 'semester',
    sem: 'semester',
    unang: 'first',
    ikalawang: 'second',
    pangalawang: 'second',
    ikatlong: 'third',
    pangatlong: 'third',
    ikaapat: 'fourth',
    pangapat: 'fourth',
    ojt: 'practicum',
    anunsyo: 'announcement',
    balita: 'announcement',
    kontak: 'contact phone email',
    numero: 'phone',
    telepono: 'phone',
    departamento: 'department',
    unibersidad: 'university',
    kagamitan: 'facility',
    silid: 'facility',
    aklatan: 'library',
    matututunan: 'learn skills',
    kakayahan: 'skills',
    prereq: 'prerequisite',
    prereqs: 'prerequisite',
  }),
);

/** The words to look up, for the database's text search: "job or career or work or bsit". */
export function searchWords(question) {
  const words = plain(question)
    .split(' ')
    .filter((word) => word.length > 1 && !SMALL_WORDS.has(word))
    .flatMap((word) => [word, ...(IN_ENGLISH.get(word)?.split(' ') ?? [])]);
  return [...new Set(words)].slice(0, 40).join(' or ');
}

/** Whether `text` (already plain, with spaces around it) has the name in it as whole words. */
function says(text, name) {
  const words = plain(name);
  if (!words) return false;
  if (text.includes(` ${words} `)) return true;
  // Codes are often typed differently: "IT101" for IT 101, "BS IT" for BSIT.
  if (/^[a-z]+ \d+[a-z]?$/.test(words)) return text.includes(` ${words.replace(' ', '')} `);
  return /^b[sae][a-z]{1,8}$/.test(words) && text.includes(` ${words.slice(0, 2)} ${words.slice(2)} `);
}

const YEARS = [
  /\b((first|1st|unang) (year|taon)|freshm[ae]n|year 1)\b/,
  /\b((second|2nd|ikalawang|pangalawang) (year|taon)|sophomore|year 2)\b/,
  /\b((third|3rd|ikatlong|pangatlong) (year|taon)|year 3)\b/,
  /\b((fourth|4th|ikaapat na|pang apat na|last|huling) (year|taon)|year 4)\b/,
  /\b((fifth|5th|ikalimang|panglimang) (year|taon)|year 5)\b/,
];

// What people ask about a program, and the kind of piece that answers it.
const TOPICS = [
  ['careers', /\b(careers?|jobs?|work|employment|trabaho|hanapbuhay|papasukan|licen[cs]e\w*|licensure|lisensya|board|exam\w*|graduates?)\b/],
  ['admission', /\b(admission|admitted|apply\w*|qualif\w*|requirements?|enrol\w*|makapasok|pumasok)\b/],
  ['glance', /\b(units?|ilan|ilang|how (many|long)|total|tagal|gaano|ojt|practicum|internship|summer|curriculum)\b/],
  ['year', /\b(subjects?|courses?|asignatura|prereq\w*|semester|semestre|sem|year|taon)\b/],
  ['about', /\b(about|what is|tungkol|ano ang|overview|focus|skills?|learn|matututunan)\b/],
  ['contact', /\b(contact|email|phone|telephone|number|address|kontak|numero|telepono)\b/],
  ['programs', /\b(programs|kurso|courses|offer\w*|mga programa?|\w*aalok)\b/],
];

/**
 * What the question is about.
 * @param context.program the program whose page the visitor is on
 * @param context.earlier the question before this one, for "How about second year?"
 */
export function understand(question, pieces, { program = null, earlier = '' } = {}) {
  const text = ` ${plain(question)} `;
  const named = (within) =>
    pieces.filter((piece) => piece.kind === 'about' && piece.names.some((name) => says(within, name))).map((piece) => piece.program);

  const onPage = pieces.filter((piece) => piece.kind === 'about' && program && plain(piece.program) === plain(program)).map((piece) => piece.program);
  let programs = named(text);
  if (programs.length === 0) programs = onPage;
  if (programs.length === 0) programs = named(` ${plain(earlier)} `);

  return {
    programs: new Set(programs),
    subjects: new Set(pieces.filter((piece) => piece.type === 'subject' && piece.names.some((name) => says(text, name))).map((piece) => piece.key)),
    years: new Set(YEARS.flatMap((pattern, position) => (pattern.test(text) ? [position + 1] : []))),
    topics: new Set(TOPICS.filter(([, pattern]) => pattern.test(text)).map(([kind]) => kind)),
  };
}

/**
 * The pieces that could answer a question, the most fitting first.
 * @param matches keys of the pieces the database found, best first
 * @param closeness from 0 to 1: leave out pieces that fit this much less well than the best one
 */
export function rank(pieces, about, matches, closeness = 0) {
  const places = new Map(matches.map((key, position) => [key, 1 - position / Math.max(matches.length, 1)]));
  const score = (piece) => {
    let points = places.get(piece.key) ?? 0;
    if (about.subjects.has(piece.key)) points += 4;
    if (piece.program && about.programs.has(piece.program)) {
      points += 1;
      if (about.topics.has(piece.kind)) points += 1;
      if (piece.kind === 'year' && about.years.size > 0) points += about.years.has(piece.year) ? 3 : -1.5;
    } else if (piece.program && about.programs.size > 0) {
      // Another program than the one they asked about.
      points *= 0.3;
    } else if (about.topics.has(piece.kind) && (!piece.program || places.has(piece.key))) {
      points += 0.6;
    }
    return points;
  };
  const scored = pieces
    .map((piece) => ({ piece, points: score(piece) }))
    .filter(({ points }) => points > 0)
    .sort((a, b) => b.points - a.points);
  return scored.filter(({ points }) => points >= scored[0].points * closeness).map(({ piece }) => piece);
}
