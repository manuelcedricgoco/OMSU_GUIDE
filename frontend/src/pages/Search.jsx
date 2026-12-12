import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { SearchForm } from '../components/SearchForm.jsx';
import { EmptyState, ErrorState, Loading } from '../components/States.jsx';
import { plural } from '../lib/format.js';
import { useApi, useTitle } from '../lib/hooks.js';
import { msg, t } from '../lib/i18n.js';
import { searchResultLink } from '../lib/links.js';

const GROUPS = [
  { type: 'program', title: msg('Programs'), all: msg('Show all {count} programs') },
  { type: 'subject', title: msg('Subjects'), all: msg('Show all {count} subjects') },
  { type: 'career', title: msg('Careers'), all: msg('Show all {count} careers') },
  { type: 'department', title: msg('Departments'), all: msg('Show all {count} departments') },
  { type: 'office', title: msg('Campus offices'), all: msg('Show all {count} offices') },
  { type: 'faq', title: msg('Common questions'), all: msg('Show all {count} questions') },
  { type: 'glossary', title: msg('Glossary'), all: msg('Show all {count} terms') },
];

// Long groups show their best matches first, so the other kinds of results stay in reach.
const PREVIEW_SIZE = 8;

function resultDetail(result) {
  switch (result.result_type) {
    case 'subject':
    case 'department':
      return null; // the subtitle repeats the code shown beside the title
    case 'career':
      // "BSIT · Information technology": the program code is already shown.
      return result.subtitle?.split(' · ').slice(1).join(' · ') || null;
    default:
      return result.subtitle;
  }
}

export default function Search() {
  const [params] = useSearchParams();
  const q = (params.get('q') ?? '').trim();
  useTitle(q ? t('Search: {q}', { q }) : t('Search'));
  const search = useApi('/search', { q }, { enabled: q.length >= 2 });

  return (
    <div className="page">
      <header className="pt-8">
        <h1 className="page-title">{t('Search')}</h1>
        <SearchForm key={q} defaultValue={q} autoFocus={!q} size="lg" className="mt-5 max-w-2xl" inputId="search-page-q" />
      </header>

      {!q ? (
        <p className="mt-6 max-w-prose text-muted">
          {t('Search by program name or code, subject code such as GEC 1, job title, office, or any school term you want explained.')}
        </p>
      ) : q.length < 2 ? (
        <p className="mt-6 text-muted">{t('Type at least 2 characters to search.')}</p>
      ) : search.isPending ? (
        <Loading label={t('Searching')} />
      ) : search.isError ? (
        <ErrorState error={search.error} onRetry={search.refetch} />
      ) : search.data.length === 0 ? (
        <EmptyState
          title={t('Nothing found for “{q}”', { q })}
          action={
            <Link to="/programs" className="btn btn-quiet">
              {t('Browse all programs')}
            </Link>
          }
        >
          {t('Check the spelling, or try a shorter or more general word. Program and subject codes work too.')}
        </EmptyState>
      ) : (
        <Results results={search.data} q={q} />
      )}
    </div>
  );
}

function Results({ results, q }) {
  const groups = GROUPS.map((group) => ({
    ...group,
    items: results.filter((result) => result.result_type === group.type),
  })).filter((group) => group.items.length > 0);

  return (
    <>
      <p className="mt-6 text-sm text-muted" aria-live="polite">
        {t('{results} for “{q}”', { results: plural(results.length, 'result'), q })}
      </p>
      <div className="mt-4 space-y-10">
        {groups.map((group) => (
          <ResultGroup key={group.type} group={group} />
        ))}
      </div>
    </>
  );
}

function ResultGroup({ group }) {
  const [expanded, setExpanded] = useState(false);
  const shown = expanded ? group.items : group.items.slice(0, PREVIEW_SIZE);
  return (
    <section aria-labelledby={`results-${group.type}`}>
      <h2 id={`results-${group.type}`} className="border-b-2 border-navy-900 pb-2 text-2xl">
        {t(group.title)} <span className="font-sans text-base font-normal text-muted">({group.items.length})</span>
      </h2>
      <ul className="divide-y divide-rule">
        {shown.map((result) => {
          const detail = resultDetail(result);
          return (
            <li key={`${result.result_type}-${result.result_id}`} className="grid gap-x-5 py-3.5 sm:grid-cols-[6.5rem_minmax(0,1fr)]">
              <span className="font-extrabold text-navy-900">{result.code}</span>
              <div className="min-w-0">
                <Link
                  to={searchResultLink(result)}
                  className="font-bold text-navy-900 underline decoration-sky-300 underline-offset-4 hover:decoration-current"
                >
                  {result.title}
                </Link>
                {detail && <p className="mt-0.5 line-clamp-2 max-w-prose text-sm text-muted">{detail}</p>}
              </div>
            </li>
          );
        })}
      </ul>
      {shown.length < group.items.length && (
        <button type="button" className="link mt-3 cursor-pointer text-sm font-bold" onClick={() => setExpanded(true)}>
          {t(group.all, { count: group.items.length })}
        </button>
      )}
    </section>
  );
}
