import { ChevronDown, ExternalLink } from 'lucide-react';
import { PageHeader, SampleTag, Section } from '../components/Bits.jsx';
import { ErrorState, Loading } from '../components/States.jsx';
import { ANNOUNCEMENT_CATEGORIES, FAQ_CATEGORIES, LINK_CATEGORIES, formatDate } from '../lib/format.js';
import { useApi, useScrollToHash, useTitle } from '../lib/hooks.js';
import { msg, rich, t } from '../lib/i18n.js';

const SECTIONS = [
  { id: 'announcements', title: msg('Announcements') },
  { id: 'questions', title: msg('Common questions') },
  { id: 'glossary', title: msg('Glossary') },
  { id: 'links', title: msg('Useful links') },
];

/** Groups rows by `key` in the order of `labels`, then any unknown keys last. */
function groupBy(rows, key, labels) {
  const groups = new Map(Object.keys(labels).map((name) => [name, []]));
  for (const row of rows) {
    const name = groups.has(row[key]) ? row[key] : 'other';
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push(row);
  }
  return [...groups.entries()]
    .filter(([, items]) => items.length > 0)
    .map(([name, items]) => ({ name, label: t(labels[name] ?? 'Other'), items }));
}

function hostOf(url) {
  try {
    return new URL(url).host.replace(/^www\./, '');
  } catch {
    return '';
  }
}

function Block({ result, label, children }) {
  if (result.isPending) return <Loading label={label} />;
  if (result.isError) return <ErrorState error={result.error} onRetry={result.refetch} />;
  return children(result.data);
}

export default function Info() {
  useTitle(t('Information'));
  const announcements = useApi('/announcements');
  const faqs = useApi('/faqs');
  const glossary = useApi('/glossary');
  const links = useApi('/links');
  useScrollToHash(!announcements.isPending && !faqs.isPending && !glossary.isPending && !links.isPending);

  return (
    <div className="page">
      <PageHeader
        title={t('Information')}
        intro={t('Announcements from the campus, answers to common questions, the meaning of school terms, and links to official pages.')}
      />
      <nav aria-label={t('On this page')} className="mt-6 flex flex-wrap gap-x-6 gap-y-2 font-bold">
        {SECTIONS.map((section) => (
          <a key={section.id} href={`#${section.id}`} className="link">
            {t(section.title)}
          </a>
        ))}
      </nav>

      <div className="mt-6 space-y-16">
        <Section id="announcements" title={t('Announcements')} className="border-t-2 border-navy-900 pt-6">
          <Block result={announcements} label={t('Loading announcements')}>
            {(items) => <Announcements items={items} />}
          </Block>
        </Section>

        <Section id="questions" title={t('Common questions')} className="border-t-2 border-navy-900 pt-6">
          <Block result={faqs} label={t('Loading questions')}>
            {(items) => <Questions items={items} />}
          </Block>
        </Section>

        <Section id="glossary" title={t('Glossary')} className="border-t-2 border-navy-900 pt-6">
          <Block result={glossary} label={t('Loading the glossary')}>
            {(items) => <Glossary items={items} />}
          </Block>
        </Section>

        <Section id="links" title={t('Useful links')} className="border-t-2 border-navy-900 pt-6">
          <Block result={links} label={t('Loading links')}>
            {(items) => <Links items={items} />}
          </Block>
        </Section>
      </div>
    </div>
  );
}

function Announcements({ items }) {
  if (items.length === 0) return <p className="text-muted">{t('There are no announcements right now.')}</p>;
  return (
    <ul className="max-w-3xl divide-y divide-rule">
      {items.map((announcement) => (
        <li key={announcement.id} id={`announcement-${announcement.id}`} className="py-6 first:pt-2">
          <p className="flex flex-wrap items-center gap-2 text-sm text-muted">
            <span className="tag">{t(ANNOUNCEMENT_CATEGORIES[announcement.category] ?? ANNOUNCEMENT_CATEGORIES.general)}</span>
            <time dateTime={announcement.start_date}>{formatDate(announcement.start_date)}</time>
            <SampleTag show={announcement.is_sample} />
          </p>
          <h3 className="mt-2 text-xl">{announcement.title}</h3>
          <p className="mt-2 whitespace-pre-line">{announcement.content}</p>
          {announcement.expiry_date && (
            <p className="mt-2 text-sm text-muted">
              {rich(
                'Posted until <date>{date}</date>',
                { date: (text) => <time dateTime={announcement.expiry_date}>{text}</time> },
                { date: formatDate(announcement.expiry_date) },
              )}
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}

function Questions({ items }) {
  if (items.length === 0) return <p className="text-muted">{t('No questions have been added yet.')}</p>;
  return (
    <div className="grid gap-10 lg:grid-cols-2">
      {groupBy(items, 'category', FAQ_CATEGORIES).map((group) => (
        <div key={group.name}>
          <h3 className="font-sans text-base font-bold text-muted">{group.label}</h3>
          <div className="mt-2 border-t border-rule">
            {group.items.map((faq) => (
              <details key={faq.id} id={`faq-${faq.id}`} className="group border-b border-rule">
                <summary className="flex cursor-pointer list-none items-start justify-between gap-4 py-3.5 font-bold text-navy-900 [&::-webkit-details-marker]:hidden">
                  <span>
                    {faq.question} <SampleTag show={faq.is_sample} />
                  </span>
                  <ChevronDown size={20} aria-hidden="true" className="mt-0.5 shrink-0 transition-transform group-open:rotate-180" />
                </summary>
                <p className="whitespace-pre-line pb-4 pr-8">{faq.answer}</p>
              </details>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function Glossary({ items }) {
  if (items.length === 0) return <p className="text-muted">{t('No terms have been added yet.')}</p>;
  const idsByTerm = new Map(items.map((item) => [item.term.toLowerCase(), item.id]));
  return (
    <dl className="grid max-w-5xl gap-x-12 md:grid-cols-2">
      {items.map((item) => (
        <div key={item.id} id={`term-${item.id}`} className="border-b border-rule py-4">
          <dt className="font-display text-lg font-semibold text-navy-900">
            {item.term} <SampleTag show={item.is_sample} />
          </dt>
          <dd className="mt-1">
            {item.definition}
            {item.related_terms?.length > 0 && (
              <span className="mt-1.5 block text-sm text-muted">
                {t('See also:')}{' '}
                {item.related_terms.map((related, position) => {
                  const id = idsByTerm.get(related.toLowerCase());
                  return (
                    <span key={related}>
                      {position > 0 && ', '}
                      {id ? (
                        <a href={`#term-${id}`} className="link">
                          {related}
                        </a>
                      ) : (
                        related
                      )}
                    </span>
                  );
                })}
              </span>
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function Links({ items }) {
  if (items.length === 0) return <p className="text-muted">{t('No links have been added yet.')}</p>;
  return (
    <div className="grid gap-10 md:grid-cols-2">
      {groupBy(items, 'category', LINK_CATEGORIES).map((group) => (
        <div key={group.name}>
          <h3 className="font-sans text-base font-bold text-muted">{group.label}</h3>
          <ul className="mt-2 space-y-4">
            {group.items.map((link) => (
              <li key={link.id}>
                <a href={link.url} target="_blank" rel="noopener noreferrer" className="link inline-flex items-center gap-1.5 font-bold">
                  {link.label} <ExternalLink size={15} aria-hidden="true" />
                  <span className="sr-only">{t('(opens in a new tab)')}</span>
                </a>{' '}
                <SampleTag show={link.is_sample} />
                <span className="block text-xs text-muted">{hostOf(link.url)}</span>
                {link.description && <p className="mt-1 text-sm">{link.description}</p>}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
