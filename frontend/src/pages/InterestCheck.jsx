import { useMutation } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Notice } from '../components/Bits.jsx';
import { ErrorState, Loading } from '../components/States.jsx';
import { apiRequest } from '../lib/api.js';
import { useConfirm, useLeaveWarning } from '../lib/confirm.js';
import { useApi, useTitle } from '../lib/hooks.js';
import { formatList } from '../lib/format.js';
import { rich, t } from '../lib/i18n.js';

const leaveQuestion = () => ({
  title: t('Leave the interest check?'),
  message: t('Your answers so far are not saved, so you would start again.'),
  confirmLabel: t('Leave'),
  cancelLabel: t('Keep answering'),
});

export default function InterestCheck() {
  useTitle(t('Interest check'));
  const assessment = useApi('/assessment', undefined, { staleTime: 30 * 60 * 1000 });
  const [stage, setStage] = useState('intro');
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState({});
  const scoring = useMutation({
    mutationFn: (payload) => apiRequest('/assessment/results', { method: 'POST', body: payload }),
  });
  const headingRef = useRef(null);
  const confirm = useConfirm();
  const answered = Object.values(answers).filter((ids) => ids.length > 0).length;
  useLeaveWarning(stage === 'questions' && answered > 0, leaveQuestion);

  // Each new question or the results take focus, so screen readers announce them.
  useEffect(() => {
    if (stage !== 'intro') headingRef.current?.focus();
  }, [stage, step, scoring.isSuccess]);

  if (assessment.isPending) {
    return (
      <div className="page">
        <Loading label={t('Loading the interest check')} />
      </div>
    );
  }
  if (assessment.isError) {
    return (
      <div className="page">
        <ErrorState error={assessment.error} onRetry={assessment.refetch} />
      </div>
    );
  }

  const { questions, note } = assessment.data;

  function choose(question, optionId) {
    setAnswers((current) => {
      const chosen = current[question.id] ?? [];
      if (!question.allow_multiple) return { ...current, [question.id]: [optionId] };
      if (chosen.includes(optionId)) return { ...current, [question.id]: chosen.filter((id) => id !== optionId) };
      const max = question.max_choices ?? question.options.length;
      return chosen.length >= max ? current : { ...current, [question.id]: [...chosen, optionId] };
    });
  }

  function finish(finalAnswers) {
    const payload = Object.entries(finalAnswers)
      .filter(([, ids]) => ids.length > 0)
      .map(([question_id, option_ids]) => ({ question_id, option_ids }));
    setStage('results');
    if (payload.length) scoring.mutate({ answers: payload });
    else scoring.reset();
  }

  function next() {
    if (step + 1 < questions.length) setStep(step + 1);
    else finish(answers);
  }

  function skip() {
    const without = { ...answers };
    delete without[questions[step].id];
    setAnswers(without);
    if (step + 1 < questions.length) setStep(step + 1);
    else finish(without);
  }

  function restart() {
    setAnswers({});
    setStep(0);
    scoring.reset();
    setStage('intro');
  }

  async function startOver() {
    const sure = await confirm({
      title: t('Start over?'),
      message: t('Your answers and these suggestions are cleared.'),
      confirmLabel: t('Start over'),
      tone: 'danger',
    });
    if (sure) restart();
  }

  if (stage === 'intro') {
    return (
      <div className="page">
        <section className="max-w-3xl py-12">
          <h1 className="page-title">{t('Interest check')}</h1>
          <p className="reading mt-4">
            {t(
              'Answer {count} short questions about what you enjoy. You will see which programs connect with your interests, and you can open any of them to see the subjects and careers.',
              { count: questions.length },
            )}
          </p>
          <ul className="mt-6 list-disc space-y-2 pl-6">
            <li>{t('It takes about two minutes, and you can skip any question.')}</li>
            <li>{t('You do not need to sign in or give your name. Your answers are used once to work out suggestions and are not saved.')}</li>
            <li>{t('It is not an exam or an admission test.')}</li>
          </ul>
          <button type="button" className="btn btn-royal mt-8 text-lg" onClick={() => setStage('questions')}>
            {t('Start the interest check')}
          </button>
        </section>
      </div>
    );
  }

  if (stage === 'questions') {
    const question = questions[step];
    return (
      <div className="page">
        <QuestionStep
          key={question.id}
          question={question}
          number={step + 1}
          total={questions.length}
          selected={answers[question.id] ?? []}
          headingRef={headingRef}
          onChoose={(optionId) => choose(question, optionId)}
          onBack={() => (step === 0 ? setStage('intro') : setStep(step - 1))}
          onSkip={skip}
          onNext={next}
        />
      </div>
    );
  }

  return (
    <div className="page">
      {answered === 0 ? (
        <section className="max-w-3xl py-12">
          <h1 ref={headingRef} tabIndex={-1} className="page-title outline-none">
            {t('No answers yet')}
          </h1>
          <p className="mt-4 text-lg">{t('Answer at least one question to see programs that match your interests.')}</p>
          <button type="button" className="btn btn-royal mt-6" onClick={restart}>
            {t('Start again')}
          </button>
        </section>
      ) : scoring.isPending || scoring.isIdle ? (
        <Loading label={t('Working out your suggestions')} />
      ) : scoring.isError ? (
        <ErrorState
          error={scoring.error}
          title={scoring.error?.status === 429 ? t('Please wait a few minutes') : t('Your suggestions could not be worked out')}
          onRetry={() => finish(answers)}
        />
      ) : (
        <Results
          result={scoring.data.data}
          note={note}
          headingRef={headingRef}
          onReview={() => {
            setStep(0);
            setStage('questions');
          }}
          onRestart={startOver}
        />
      )}
    </div>
  );
}

function QuestionStep({ question, number, total, selected, headingRef, onChoose, onBack, onSkip, onNext }) {
  const multiple = question.allow_multiple;
  const max = multiple ? (question.max_choices ?? question.options.length) : 1;
  const hint = question.help_text || (multiple ? t('Choose up to {max}.', { max }) : t('Choose one.'));
  return (
    <section aria-labelledby="question-heading" className="max-w-3xl py-10">
      <h1 className="font-sans text-base font-bold text-muted">{t('Interest check')}</h1>
      <p className="mt-1 text-sm font-bold text-navy-900">
        {t('Question {number} of {total}', { number, total })}
      </p>
      <div className="mt-2 h-1.5 rounded-full bg-sky-100" aria-hidden="true">
        <div className="h-full rounded-full bg-royal-600" style={{ width: `${(number / total) * 100}%` }} />
      </div>
      <h2 id="question-heading" ref={headingRef} tabIndex={-1} className="mt-8 text-3xl outline-none sm:text-4xl">
        {question.prompt}
      </h2>
      <p className="mt-2 text-muted">{hint}</p>
      <fieldset className="mt-6">
        <legend className="sr-only">{question.prompt}</legend>
        <div className="grid gap-3">
          {question.options.map((option) => {
            const checked = selected.includes(option.id);
            const disabled = multiple && !checked && selected.length >= max;
            return (
              <label
                key={option.id}
                className={`flex items-center gap-4 rounded-lg border-2 px-4 py-3.5 text-lg ${checked ? 'border-royal-600 bg-sky-50' : 'border-rule bg-white'} ${disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer hover:border-sky-300'}`}
              >
                <input
                  type={multiple ? 'checkbox' : 'radio'}
                  name={question.id}
                  className="check shrink-0"
                  checked={checked}
                  disabled={disabled}
                  onChange={() => onChoose(option.id)}
                />
                <span>{option.label}</span>
              </label>
            );
          })}
        </div>
      </fieldset>
      <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
        <button type="button" className="btn btn-quiet" onClick={onBack}>
          {t('Back')}
        </button>
        <div className="flex flex-wrap gap-3">
          <button type="button" className="btn btn-quiet" onClick={onSkip}>
            {t('Skip')}
          </button>
          <button type="button" className="btn btn-royal" disabled={selected.length === 0} onClick={onNext}>
            {number === total ? t('See my results') : t('Next question')}
          </button>
        </div>
      </div>
    </section>
  );
}

function Meter({ value }) {
  return (
    <div className="mt-2 h-2 rounded-r-[4px] bg-sky-100" aria-hidden="true">
      <div className="h-full rounded-r-[4px] bg-royal-600" style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </div>
  );
}

function Results({ result, note, headingRef, onReview, onRestart }) {
  const top = result.matches.slice(0, 3);
  return (
    <div className="py-10">
      <h1 ref={headingRef} tabIndex={-1} className="page-title outline-none">
        {t('Programs that match your interests')}
      </h1>
      <Notice className="mt-6 max-w-3xl">
        <p>{t(note)}</p>
      </Notice>

      <div className="mt-10 grid gap-14 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <section aria-labelledby="matches-heading">
          <h2 id="matches-heading" className="text-2xl">
            {t('Suggested programs')}
          </h2>
          {result.matches.length === 0 ? (
            <p className="mt-4">
              {rich('No program matched these answers closely. Try answering more questions, or <a>browse all programs</a>.', {
                a: (text) => (
                  <Link to="/programs" className="link">
                    {text}
                  </Link>
                ),
              })}
            </p>
          ) : (
            <ol className="mt-4 space-y-7">
              {result.matches.map((match) => (
                <li key={match.program_id} className="border-t border-rule pt-4">
                  <div className="flex items-baseline justify-between gap-4">
                    <h3 className="text-xl">
                      <Link to={`/programs/${match.program_code}`} className="hover:underline">
                        {match.program_name}
                      </Link>
                    </h3>
                    <p className="shrink-0 font-bold text-navy-900">{t('{percent}% match', { percent: match.match })}</p>
                  </div>
                  <Meter value={match.match} />
                  <p className="mt-2 text-muted">
                    {match.matched_interests.length > 0
                      ? t('Connects with your interest in {interests}.', { interests: formatList(match.matched_interests) })
                      : t('Shares few of the interests you chose, but may still be worth a look.')}
                  </p>
                  <p className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm">
                    <Link className="link font-bold" to={`/programs/${match.program_code}`}>
                      {t('About the program')}
                    </Link>
                    <Link className="link font-bold" to={`/programs/${match.program_code}/curriculum`}>
                      {t('Its curriculum')}
                    </Link>
                  </p>
                </li>
              ))}
            </ol>
          )}
        </section>

        <section aria-labelledby="interests-heading">
          <h2 id="interests-heading" className="text-2xl">
            {t('Your interests')}
          </h2>
          <p className="mt-1 text-sm text-muted">{t('The share of your answers that pointed to each area.')}</p>
          <ul className="mt-4 space-y-5">
            {result.interests.map((interest) => (
              <li key={interest.category_id}>
                <div className="flex justify-between gap-3">
                  <span className="font-bold text-navy-900">{interest.name}</span>
                  <span className="font-bold">{interest.share}%</span>
                </div>
                <Meter value={interest.share} />
                {interest.description && <p className="mt-1 text-sm text-muted">{interest.description}</p>}
              </li>
            ))}
          </ul>
        </section>
      </div>

      <div className="mt-12 flex flex-wrap gap-3">
        {top.length >= 2 && (
          <Link to={`/compare?programs=${top.map((match) => match.program_code).join(',')}`} className="btn btn-royal">
            {t('Compare the top {count}', { count: top.length })}
          </Link>
        )}
        {top.length > 0 && (
          // The results go along in this tab's history only, so the guide can print them; they are not stored.
          <Link
            to={`/guide?programs=${top.map((match) => match.program_code).join(',')}`}
            state={{ interests: { matches: result.matches.slice(0, 5), interests: result.interests, note } }}
            className="btn btn-quiet"
          >
            {t('Make a printable guide')}
          </Link>
        )}
        <button type="button" className="btn btn-quiet" onClick={onReview}>
          {t('Change my answers')}
        </button>
        <button type="button" className="btn btn-quiet" onClick={onRestart}>
          {t('Start over')}
        </button>
      </div>
    </div>
  );
}
