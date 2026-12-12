import { createContext, useContext, useSyncExternalStore } from 'react';
import { apiRequest } from './api.js';
import { getLanguage, t } from './i18n.js';

/*
 * The questions a visitor asked and the answers they got. The Ask page and
 * the Ask panel share them. They stay on this page only: closing or reloading
 * it forgets them.
 */
const REMEMBERED = 3; // earlier questions sent along, so that "How about second year?" makes sense
const AI_CHOICE = 'omsu-guide.ai-answers';

const listeners = new Set();
let turns = [];
let nextId = 1;
let choice = null; // for browsers that keep nothing

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function tell() {
  for (const listener of listeners) listener();
}

function change(next) {
  turns = next;
  tell();
}

/** The questions so far: [{ id, question, program, ai, status: asking | answered | failed, reply, error }]. */
export const useConversation = () => useSyncExternalStore(subscribe, () => turns);

export function forgetConversation() {
  change([]);
}

/**
 * Asks a question.
 * @param program the program whose page the visitor is reading
 * @param ai whether the visitor agreed to an answer written by AI
 */
export async function ask({ question, program = null, ai = false }) {
  const id = nextId;
  nextId += 1;
  const history = turns
    .filter((turn) => turn.status === 'answered')
    .slice(-REMEMBERED)
    .map((turn) => ({ question: turn.question, answer: turn.reply.answer ?? '' }));
  const finish = (result) => change(turns.map((turn) => (turn.id === id ? { ...turn, ...result } : turn)));

  change([...turns.filter((turn) => turn.status !== 'failed'), { id, question, program, ai, status: 'asking' }]);
  try {
    const { data } = await apiRequest('/assistant/ask', {
      method: 'POST',
      body: { question, program, ai, history, language: getLanguage() },
    });
    finish({ status: 'answered', reply: data });
  } catch (error) {
    finish({ status: 'failed', error });
  }
}

// ---------------------------------------------------------------- answers from AI

function savedChoice() {
  try {
    return sessionStorage.getItem(AI_CHOICE) ?? choice;
  } catch {
    return choice;
  }
}

/** Whether this visitor wants answers written by AI: "yes", "no", or null before they were asked. */
export const useAiChoice = () => useSyncExternalStore(subscribe, savedChoice);

/** Remembers it until the tab is closed, because the next person on this computer may choose differently. */
export function chooseAi(next) {
  choice = next;
  try {
    sessionStorage.setItem(AI_CHOICE, next);
  } catch {
    // It still applies until the page is closed.
  }
  tell();
}

/** What visitors must know before their question goes to Google. */
export const aiQuestion = () => ({
  title: t('Let AI write the answers?'),
  message: [
    t('An AI made by Google, named Gemini, reads what OMSU-GUIDE says and writes an answer to your question. It can make mistakes.'),
    t('Your question is sent to Google, and people who work there may read it. Leave out your name and other personal details.'),
    t('Google allows only people who are 18 or older to use it.'),
  ],
  confirmLabel: t('I am 18 or older, use AI'),
  cancelLabel: t('No, only search OMSU-GUIDE'),
});

// ------------------------------------------------------------------ the Ask panel

/** Opens the Ask panel. */
export const AskContext = createContext(() => {});
export const useAskPanel = () => useContext(AskContext);
