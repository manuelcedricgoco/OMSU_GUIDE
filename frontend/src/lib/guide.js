import { msg, t } from './i18n.js';

/** A guide stays a few pages long. */
export const MAX_GUIDE_PROGRAMS = 4;

/** The parts a visitor can put in a program guide, in the order they are printed. */
export const GUIDE_PARTS = [
  { id: 'about', label: msg('About the program') },
  { id: 'admission', label: msg('Admission requirements') },
  { id: 'curriculum', label: msg('Curriculum, term by term') },
  { id: 'careers', label: msg('Careers') },
  { id: 'contact', label: msg('Who to contact') },
  { id: 'interests', label: msg('Your interest check results') },
  { id: 'checklist', label: msg('A checklist of things to do') },
  { id: 'notes', label: msg('Space for your notes') },
];

/** Program codes from the address, "?programs=BSIT,BEEd": each once, as many as a guide holds. */
export function guideCodes(value) {
  const codes = [];
  for (const part of String(value ?? '').split(',')) {
    const code = part.trim();
    if (code && !codes.some((known) => known.toLowerCase() === code.toLowerCase())) codes.push(code);
  }
  return codes.slice(0, MAX_GUIDE_PROGRAMS);
}

/** Things to do before applying, for the programs in a guide. */
export function guideChecklist(programs) {
  const items = [t('Confirm the admission requirements and the application schedule with the Admission Office.')];
  if (programs.some((program) => program.admission_requirements)) {
    items.push(t('Prepare the documents that the admission requirements ask for.'));
  }
  const departments = new Map();
  for (const program of programs) if (program.department) departments.set(program.department.id, program.department);
  for (const department of departments.values()) {
    items.push(t('Ask the {department} which curriculum applies to students who start this school year.', { department: department.name }));
  }
  items.push(t('Read the first-year subjects, so you know what to expect.'));
  items.push(t('Write down your questions, and bring this guide when you visit the campus.'));
  return items;
}

// The name and notes stay in this browser tab only, and go when it is closed.
const DRAFT = 'omsu-guide-program-guide';

export function readGuideDraft() {
  try {
    const draft = JSON.parse(sessionStorage.getItem(DRAFT) ?? '{}');
    return typeof draft === 'object' && draft ? draft : {};
  } catch {
    return {};
  }
}

export function saveGuideDraft(draft) {
  try {
    sessionStorage.setItem(DRAFT, JSON.stringify(draft));
  } catch {
    // Storage is full or turned off: the guide still works until the page is left.
  }
}
