import { Link, useSearchParams } from 'react-router';
import { PageHeader, Pagination, SampleTag } from '../components/Bits.jsx';
import { EmptyState, ErrorState, Loading } from '../components/States.jsx';
import { CATEGORY_LABELS, categoryLabel, formatUnits, plural } from '../lib/format.js';
import { useApi, useTitle } from '../lib/hooks.js';
import { t } from '../lib/i18n.js';

export default function Subjects() {
  useTitle(t('Subjects'));
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const category = params.get('category') ?? '';
  const department = params.get('department') ?? '';
  const page = Math.max(1, Number(params.get('page')) || 1);
  const departments = useApi('/departments');
  const subjects = useApi(
    '/subjects',
    { q: q || undefined, category: category || undefined, department: department || undefined, page, page_size: 30 },
    { keepPrevious: true },
  );

  // Changing a filter starts again at page 1.
  function update(next) {
    const merged = { q, category, department, page: '', ...next };
    setParams(
      Object.fromEntries(Object.entries(merged).filter(([key, value]) => value && !(key === 'page' && Number(value) <= 1))),
      { replace: !('page' in next) },
    );
  }

  const list = subjects.data ?? [];
  const total = plural(subjects.meta?.total ?? list.length, 'subject');

  return (
    <div className="page">
      <PageHeader
        title={t('Subjects')}
        intro={t('Look up a subject: what it covers in plain words, its units, and the programs that include it.')}
      />

      <form
        role="search"
        className="mt-8 grid gap-4 border-y border-rule py-5 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto] md:items-end"
        onSubmit={(event) => {
          event.preventDefault();
          update({ q: String(new FormData(event.currentTarget).get('q') ?? '').trim() });
        }}
      >
        <div>
          <label htmlFor="subject-q" className="field-label">
            {t('Search subjects')}
          </label>
          <input
            id="subject-q"
            name="q"
            key={q}
            defaultValue={q}
            type="search"
            className="field"
            placeholder={t('Code or name, for example IT 101 or accounting')}
          />
        </div>
        <div>
          <label htmlFor="subject-category" className="field-label">
            {t('Category')}
          </label>
          <select
            id="subject-category"
            className="field"
            value={category}
            onChange={(event) => update({ category: event.target.value })}
          >
            <option value="">{t('All categories')}</option>
            {Object.keys(CATEGORY_LABELS).map((value) => (
              <option key={value} value={value}>
                {categoryLabel(value)}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="subject-department" className="field-label">
            {t('Department')}
          </label>
          <select
            id="subject-department"
            className="field"
            value={department}
            onChange={(event) => update({ department: event.target.value })}
          >
            <option value="">{t('All departments')}</option>
            {(departments.data ?? []).map((item) => (
              <option key={item.id} value={item.code}>
                {item.name}
              </option>
            ))}
          </select>
        </div>
        <button type="submit" className="btn">
          {t('Search')}
        </button>
      </form>

      <div id="results">
        {subjects.isPending ? (
          <Loading label={t('Loading subjects')} />
        ) : subjects.isError ? (
          <ErrorState error={subjects.error} onRetry={subjects.refetch} />
        ) : list.length === 0 ? (
          <EmptyState
            title={q ? t('No subjects match “{q}”', { q }) : t('No subjects found')}
            action={
              <button type="button" className="btn btn-quiet" onClick={() => setParams({}, { replace: true })}>
                {t('Clear the search')}
              </button>
            }
          >
            {t('Try part of the subject name, or its code with a space, such as GEC 1.')}
          </EmptyState>
        ) : (
          <>
            <p className="mt-6 text-sm text-muted" aria-live="polite">
              {q ? t('{subjects} matching “{q}”', { subjects: total, q }) : total}
            </p>
            <ul
              className={`mt-2 divide-y divide-rule border-y border-rule transition-opacity ${subjects.isPlaceholderData ? 'opacity-60' : ''}`}
            >
              {list.map((subject) => (
                <li key={subject.id} className="grid gap-x-6 gap-y-1 py-4 sm:grid-cols-[6.5rem_minmax(0,1fr)_auto]">
                  <p className="font-extrabold text-navy-900">{subject.subject_code}</p>
                  <div className="min-w-0">
                    <Link
                      to={`/subjects/${subject.id}`}
                      className="font-bold text-navy-900 underline decoration-sky-300 underline-offset-4 hover:decoration-current"
                    >
                      {subject.subject_name}
                    </Link>{' '}
                    <SampleTag show={subject.is_sample} />
                    {subject.simplified_description && (
                      <p className="mt-1 line-clamp-2 max-w-prose text-sm text-muted">{subject.simplified_description}</p>
                    )}
                    <p className="mt-1 flex flex-wrap gap-x-4 text-xs font-bold text-muted">
                      <span>{categoryLabel(subject.category)}</span>
                      {subject.department && <span>{subject.department.name}</span>}
                    </p>
                  </div>
                  <p className="text-sm font-bold text-navy-900 sm:text-right">{formatUnits(subject.units)}</p>
                </li>
              ))}
            </ul>
            <Pagination
              meta={subjects.meta}
              onPage={(next) => {
                update({ page: next });
                document.getElementById('results')?.scrollIntoView({ block: 'start' });
              }}
            />
          </>
        )}
      </div>
    </div>
  );
}
