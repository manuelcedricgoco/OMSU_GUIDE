import { SendHorizontal, X } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { aiQuestion, ask, chooseAi, forgetConversation, useAiChoice, useConversation } from '../lib/assistant.js';
import { useConfirm } from '../lib/confirm.js';
import { useSite } from '../lib/hooks.js';
import { msg, rich, t } from '../lib/i18n.js';
import { SampleTag } from './Bits.jsx';
import { Markdown } from './Markdown.jsx';
import { Loading } from './States.jsx';

const MAX_QUESTION = 500;
const IDEAS = [msg('Which programs can I take here?'), msg('Which programs have a board exam?'), msg('What is a prerequisite?')];
const PROGRAM_IDEAS = [
  msg('How many units is {program}?'),
  msg('What jobs can {program} lead to?'),
  msg('What are the first year subjects of {program}?'),
];

function SourceLink({ source, onLeave }) {
  return (
    <>
      {source.url ? (
        <Link to={source.url} className="link" onClick={onLeave}>
          {source.title}
        </Link>
      ) : (
        source.title
      )}{' '}
      <SampleTag show={source.is_sample} />
    </>
  );
}

function AiAnswer({ reply, onLeave }) {
  return (
    <>
      <Markdown text={reply.answer} />
      {reply.sources.length > 0 && (
        <div className="text-sm">
          <p className="label">{t('From these pages')}</p>
          <ul className="mt-1 space-y-1">
            {reply.sources.map((source) => (
              <li key={`${source.url} ${source.title}`}>
                <SourceLink source={source} onLeave={onLeave} />
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="text-sm text-muted">
        {reply.sources.length > 0
          ? t('Written by AI. It can be wrong, so check the pages it came from.')
          : t('Written by AI. It can be wrong, so check with the university.')}
      </p>
    </>
  );
}

function SearchAnswer({ reply, onLeave }) {
  if (!reply.found) {
    return (
      <p>
        {rich('OMSU-GUIDE has nothing about that yet. Try asking it in other words, or <a>ask an office of the campus</a>.', {
          a: (text) => (
            <Link to="/directory" className="link" onClick={onLeave}>
              {text}
            </Link>
          ),
        })}
      </p>
    );
  }
  return (
    <>
      <p>
        {reply.busy
          ? t('AI cannot answer right now, so here is what OMSU-GUIDE says about it.')
          : t('Here is what OMSU-GUIDE says about it.')}
      </p>
      <div className="divide-y divide-rule border-y border-rule">
        {reply.results.map((result, position) => (
          <details key={`${result.url} ${result.title}`} className="group" open={position === 0}>
            <summary className="flex cursor-pointer list-none items-start justify-between gap-4 py-2.5 font-bold text-navy-900 [&::-webkit-details-marker]:hidden">
              <span>
                {result.title} <SampleTag show={result.is_sample} />
              </span>
              <span aria-hidden="true" className="text-xl leading-none font-normal text-royal-600 transition-transform group-open:rotate-45">
                +
              </span>
            </summary>
            <div className="pb-4">
              <Markdown text={result.text} />
              {result.url && (
                <p className="mt-2">
                  <Link to={result.url} className="link text-sm font-bold" onClick={onLeave}>
                    {t('Open this page')}
                  </Link>
                </p>
              )}
            </div>
          </details>
        ))}
      </div>
    </>
  );
}

function Answer({ turn, onLeave }) {
  if (turn.status === 'asking') return <Loading label={t('Looking for the answer')} className="py-1!" />;
  if (turn.status === 'failed') {
    return (
      <div role="alert">
        <p className="text-danger">{turn.error.message}</p>
        <button type="button" className="btn btn-quiet btn-sm mt-3" onClick={() => ask(turn)}>
          {t('Try again')}
        </button>
      </div>
    );
  }
  const Reply = turn.reply.mode === 'ai' ? AiAnswer : SearchAnswer;
  return <Reply reply={turn.reply} onLeave={onLeave} />;
}

/**
 * Questions and answers about the university's programs.
 * @param program the code of the program the visitor is reading about
 * @param onLeave called when they follow a link in an answer
 */
export function Ask({ program = null, onLeave, className = '' }) {
  const id = useId();
  const turns = useConversation();
  const aiChoice = useAiChoice();
  const aiOffered = Boolean(useSite().data?.ai_answers);
  const confirm = useConfirm();
  const [text, setText] = useState('');
  const [missing, setMissing] = useState(false);
  const inputRef = useRef(null);
  const lastRef = useRef(null);
  const shown = useRef(turns.length);
  const asking = turns.at(-1)?.status === 'asking';

  // Bring a new question to the top, with room for its answer under it.
  useEffect(() => {
    if (turns.length > shown.current) lastRef.current?.scrollIntoView?.({ block: 'start' });
    shown.current = turns.length;
  }, [turns.length]);

  // On a computer, start typing right away. On a phone the keyboard would cover everything.
  useEffect(() => {
    if (window.matchMedia?.('(pointer: fine)').matches) inputRef.current?.focus({ preventScroll: true });
  }, []);

  async function agreeToAi() {
    const { message, ...question } = aiQuestion();
    const yes = await confirm({ ...question, message: message.map((line) => <p key={line}>{line}</p>) });
    chooseAi(yes ? 'yes' : 'no');
    return yes;
  }

  async function send(question) {
    if (asking) return;
    if (question.trim().length < 2) {
      setMissing(true);
      inputRef.current?.focus();
      return;
    }
    setMissing(false);
    const ai = aiOffered && (aiChoice ? aiChoice === 'yes' : await agreeToAi());
    setText('');
    ask({ question: question.trim(), program, ai });
  }

  async function clear() {
    const sure = await confirm({
      title: t('Clear your questions?'),
      message: t('The questions and answers here will be removed.'),
      confirmLabel: t('Clear'),
      tone: 'danger',
    });
    if (sure) forgetConversation();
  }

  return (
    <div className={`ask ${className}`}>
      <div className="ask-turns" role="log" aria-label={t('Questions and answers')}>
        {turns.length === 0 ? (
          <div>
            <p>{t('Ask about programs, subjects, careers or the campus, in English or Tagalog. Answers come from the information on OMSU-GUIDE.')}</p>
            <p className="label mt-5">{t('For example')}</p>
            <ul className="mt-2 flex flex-wrap gap-2">
              {(program ? PROGRAM_IDEAS : IDEAS).map((idea) => (
                <li key={idea}>
                  <button type="button" className="btn btn-quiet btn-sm whitespace-normal! text-left" onClick={() => send(t(idea, { program }))}>
                    {t(idea, { program })}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          turns.map((turn, position) => (
            <section key={turn.id} ref={position === turns.length - 1 ? lastRef : undefined} className="ask-turn">
              <h3 className="font-sans text-lg font-bold">
                <span className="highlight">{turn.question}</span>
              </h3>
              <div className="mt-3 space-y-3">
                <Answer turn={turn} onLeave={onLeave} />
              </div>
            </section>
          ))
        )}
      </div>

      <form
        noValidate
        className="ask-form no-print"
        onSubmit={(event) => {
          event.preventDefault();
          send(text);
        }}
      >
        <label htmlFor={`${id}-question`} className="field-label">
          {t('Your question')}
        </label>
        <div className="flex items-end gap-2">
          <textarea
            ref={inputRef}
            id={`${id}-question`}
            className="field min-h-11! resize-none!"
            rows={2}
            maxLength={MAX_QUESTION}
            enterKeyHint="send"
            value={text}
            aria-invalid={missing ? 'true' : undefined}
            aria-describedby={missing ? `${id}-error` : undefined}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                send(text);
              }
            }}
          />
          <button type="submit" className="btn btn-royal" disabled={asking}>
            <SendHorizontal size={18} aria-hidden="true" /> {t('Ask')}
          </button>
        </div>
        {missing && (
          <p id={`${id}-error`} className="field-error" role="alert">
            {t('Type your question first.')}
          </p>
        )}
        <div className="mt-2 flex flex-wrap justify-between gap-x-6 gap-y-1 text-sm text-muted">
          {aiOffered && aiChoice && (
            <p>
              {aiChoice === 'yes' ? t('AI answers are on.') : t('AI answers are off.')}{' '}
              <button type="button" className="link cursor-pointer" onClick={() => (aiChoice === 'yes' ? chooseAi('no') : agreeToAi())}>
                {aiChoice === 'yes' ? t('Turn off') : t('Turn on')}
              </button>
            </p>
          )}
          {turns.length > 0 && (
            <button type="button" className="link cursor-pointer" onClick={clear}>
              {t('Clear questions')}
            </button>
          )}
        </div>
      </form>
    </div>
  );
}

/** The same beside the page the visitor is reading. */
export function AskPanel({ program, onClose }) {
  const ref = useRef(null);

  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    // Closing it gives the keyboard back to the button that opened it.
    return () => dialog.close();
  }, []);

  return (
    <dialog
      ref={ref}
      className="ask-panel"
      aria-label={t('Ask a question')}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClose={() => {
        if (!ref.current?.open) onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="ask-panel-body">
        <div className="on-navy flex items-center justify-between gap-4 bg-navy-900 px-5 py-2 text-white">
          <h2 className="text-xl text-white!">{t('Ask a question')}</h2>
          <button type="button" className="icon-btn -mr-2" aria-label={t('Close')} onClick={onClose}>
            <X size={22} aria-hidden="true" />
          </button>
        </div>
        <Ask program={program} onLeave={onClose} />
      </div>
    </dialog>
  );
}
