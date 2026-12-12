import { Link } from 'react-router';
import { Section } from '../components/Bits.jsx';
import { disclaimer } from '../lib/disclaimer.js';
import { useScrollToHash, useSite, useTitle } from '../lib/hooks.js';
import { msg, rich, t } from '../lib/i18n.js';

const REVIEW_STEPS = [
  {
    title: msg('A department enters it'),
    text: msg('A representative of the academic department enters the information from the department’s official records. When AI reads an official file for them, they check every row before it is saved.'),
  },
  {
    title: msg('It is sent for review'),
    text: msg('Until it is reviewed, the information is not shown on OMSU-GUIDE.'),
  },
  {
    title: msg('A content administrator checks it'),
    text: msg('A different person compares it with the official documents. No one can approve their own work.'),
  },
  {
    title: msg('Mistakes go back for correction'),
    text: msg('If something does not match, it is returned to the department with notes, corrected, and checked again.'),
  },
  {
    title: msg('It is published'),
    text: msg('Only approved information appears here. Every change is recorded, including who made it and when.'),
  },
];

export default function About() {
  useTitle(t('About OMSU-GUIDE'));
  const site = useSite();
  useScrollToHash(!site.isPending);
  const university = site.data?.university_name || 'Occidental Mindoro State University';
  const campus = site.data?.campus_name || 'Mamburao Campus';

  return (
    <div className="page">
      <header className="max-w-3xl pt-8">
        <h1 className="page-title">{t('About OMSU-GUIDE')}</h1>
        <p className="reading mt-4">
          {t(
            'OMSU-GUIDE helps Grade 12 students, new college students and their families understand the academic programs of {university}, {campus}: what each program teaches, how its subjects are arranged term by term, and where it can lead.',
            { university, campus },
          )}
        </p>
      </header>

      <div className="mt-14 max-w-3xl space-y-16">
        <Section title={t('How information is checked')}>
          <p className="reading">{t('Programs, subjects, curricula and careers go through the same review before they appear here.')}</p>
          <ol className="mt-6 space-y-5">
            {REVIEW_STEPS.map((step, index) => (
              <li key={step.title} className="grid grid-cols-[2.25rem_minmax(0,1fr)] gap-3">
                <span
                  aria-hidden="true"
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-navy-900 font-bold text-white"
                >
                  {index + 1}
                </span>
                <div>
                  <h3 className="font-sans text-lg font-bold">{t(step.title)}</h3>
                  <p className="mt-0.5">{t(step.text)}</p>
                </div>
              </li>
            ))}
          </ol>
          <p className="mt-6">
            {t('Curricula keep their history. When a new curriculum version is published, the previous one is archived and can still be viewed, so students who started under it can check their subjects.')}
          </p>
        </Section>

        <Section id="sample-content" title={t('Sample content')}>
          <p>
            {rich(
              'Records marked <sample>Sample</sample> are realistic examples that show how OMSU-GUIDE works while official records are being entered. They are not official university information, and they are replaced or removed once the department provides the official version.',
              { sample: (text) => <span className="tag tag-sample">{text}</span> },
            )}
          </p>
        </Section>

        <Section title={t('Please confirm official requirements')}>
          <p className="rounded-lg border border-rule bg-white p-5">{disclaimer(site.data)}</p>
        </Section>

        <Section id="privacy" title={t('Privacy')}>
          <p>
            {t('OMSU-GUIDE follows the Data Privacy Act of 2012 (Republic Act No. 10173) and collects as little personal information as it can.')}
          </p>
          <ul className="mt-4 list-disc space-y-2 pl-6">
            <li>{t('You can use OMSU-GUIDE without an account, and it never asks for your name.')}</li>
            <li>
              {t('Your interest check answers are used once to work out suggestions and are not saved. The questions are about what you enjoy, never about sensitive personal matters.')}
            </li>
            <li>
              {t('If you report a mistake, we keep what you write, the page it is about and, only if you give it, your email address, so staff can reply.')}
            </li>
            <li>{t('Only authorized staff can read reports, and they use them only to correct and improve the information here.')}</li>
            <li>{t('Questions you ask are used once to find an answer. OMSU-GUIDE does not save them.')}</li>
            {site.data?.ai_answers && (
              <li>
                {t('If you are 18 or older and choose answers written by AI, your question is also sent to Google’s Gemini, and people who work at Google may read it. Nothing is sent to Google unless you choose this, so leave out your name and other personal details.')}
              </li>
            )}
            <li>
              {rich(
                'To let you read pages offline, your browser keeps copies of the public pages you open. They stay on your device, and you can remove them on the <a>Saved on this device</a> page.',
                {
                  a: (text) => (
                    <Link to="/saved" className="link">
                      {text}
                    </Link>
                  ),
                },
              )}
            </li>
            <li>{t('The name and notes you put on a program guide stay in your browser tab and are never sent to OMSU-GUIDE.')}</li>
          </ul>
          {site.data?.contact_email && (
            <p className="mt-4">
              {rich(
                'Questions about your information can be sent to <mail>{email}</mail>.',
                {
                  mail: (text) => (
                    <a className="link" href={`mailto:${site.data.contact_email}`}>
                      {text}
                    </a>
                  ),
                },
                { email: site.data.contact_email },
              )}
            </p>
          )}
        </Section>

        <Section title={t('Found something wrong?')}>
          <p>
            {rich('If any information looks incorrect or out of date, <a>report it</a>. Staff check every report against the official records.', {
              a: (text) => (
                <Link to="/feedback" className="link">
                  {text}
                </Link>
              ),
            })}
          </p>
        </Section>
      </div>
    </div>
  );
}
