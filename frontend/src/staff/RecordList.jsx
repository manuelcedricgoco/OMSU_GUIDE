import { Plus, Search } from 'lucide-react';
import { useId } from 'react';
import { Link } from 'react-router';
import { Pagination, SampleTag } from '../components/Bits.jsx';
import { Async, EmptyState } from '../components/States.jsx';
import { categoryLabel, formatNumber, formatUnits } from '../lib/format.js';
import { useTitle } from '../lib/hooks.js';
import { msg, t } from '../lib/i18n.js';
import { statusInfo } from './labels.js';
import { RECORDS, toChoices } from './records.js';
import { useFilters, useMe, useStaff } from './session.js';
import { DataTable, StaffHeader, StatusTag } from './ui.jsx';

export function SearchBox({ label, value, onSearch }) {
  const id = useId();
  return (
    <form
      role="search"
      key={value}
      className="flex min-w-0 flex-1 basis-64 gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        onSearch(new FormData(event.currentTarget).get('q').trim());
      }}
    >
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <input id={id} name="q" type="search" className="field" placeholder={label} defaultValue={value} autoComplete="off" />
      <button type="submit" className="btn btn-quiet" aria-label={t('Search')}>
        <Search size={18} aria-hidden="true" />
      </button>
    </form>
  );
}

export function FilterSelect({ label, value, onChange, choices, all }) {
  const id = useId();
  return (
    <div className="min-w-0 flex-1 basis-44">
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <select id={id} className="field" value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">{all}</option>
        {choices.map((choice) => (
          <option key={choice.value} value={choice.value}>
            {t(choice.label)}
          </option>
        ))}
      </select>
    </div>
  );
}

function Row({ kind, record }) {
  const config = RECORDS[kind];
  return (
    <tr>
      <td className="font-extrabold whitespace-nowrap text-navy-900">{config.code(record)}</td>
      <td>
        <div className="tagged">
          <Link to={`${config.path}/${record.id}`} className="link font-bold">
            {config.heading(record)}
          </Link>
          <SampleTag show={record.is_sample} />
        </div>
        {config.detail(record) && <p className="text-sm text-muted">{config.detail(record)}</p>}
      </td>
      {kind === 'subject' && (
        <td className="whitespace-nowrap">
          {record.units === null ? '—' : formatUnits(record.units)}
          <p className="text-sm text-muted">{categoryLabel(record.category)}</p>
        </td>
      )}
      <td>
        <div className="flex flex-wrap gap-1.5">
          <StatusTag status={record.status} />
          {record.open_review && <StatusTag status={record.open_review.status} kind="review" />}
        </div>
      </td>
    </tr>
  );
}

const HEADS = {
  program: [msg('Code'), msg('Program'), msg('Status')],
  subject: [msg('Code'), msg('Subject'), msg('Units'), msg('Status')],
  career_pathway: [msg('Program'), msg('Career'), msg('Status')],
};

export function RecordList({ kind }) {
  const config = RECORDS[kind];
  const title = t(config.title);
  const what = title.toLowerCase();
  useTitle(title);
  const [filter, setFilter] = useFilters();
  const me = useMe().data;
  const isRep = me.role === 'department_rep';
  const departments = useStaff('/departments', undefined, { enabled: !isRep && kind !== 'career_pathway' });
  const programs = useStaff('/programs', undefined, { enabled: kind === 'career_pathway' });
  const filters = {
    q: filter('q'),
    status: filter('status'),
    ...(kind === 'career_pathway' ? { program_id: filter('program_id') } : { department_id: filter('department_id') }),
    ...(kind === 'subject' ? { page: filter('page') } : {}),
  };
  const result = useStaff(config.api, filters, { keepPrevious: true });
  const filtering = Object.values(filters).some(Boolean);
  const canAdd = me.permissions.edit_academic_content;

  return (
    <>
      <StaffHeader
        title={title}
        actions={
          canAdd && (
            <Link to={`${config.path}/new`} className="btn btn-royal">
              <Plus size={18} aria-hidden="true" /> {t(config.addLabel)}
            </Link>
          )
        }
      />
      <div className="mb-5 flex flex-wrap gap-3">
        <SearchBox label={t(config.searchLabel)} value={filters.q} onSearch={(q) => setFilter({ q })} />
        <FilterSelect
          label={t('Status')}
          all={t('Any status')}
          value={filters.status}
          onChange={(status) => setFilter({ status })}
          choices={config.statuses.map((status) => ({ value: status, label: statusInfo(status).label }))}
        />
        {kind !== 'career_pathway' && !isRep && (
          <FilterSelect
            label={t('Department')}
            all={t('All departments')}
            value={filters.department_id}
            onChange={(departmentId) => setFilter({ department_id: departmentId })}
            choices={toChoices(departments.data, (department) => department.name)}
          />
        )}
        {kind === 'career_pathway' && (
          <FilterSelect
            label={t('Program')}
            all={t('All programs')}
            value={filters.program_id}
            onChange={(programId) => setFilter({ program_id: programId })}
            choices={toChoices(programs.data, (program) => `${program.program_code}, ${program.program_name}`)}
          />
        )}
      </div>
      <Async result={result} label={t('Loading {what}', { what })}>
        {(rows, meta) =>
          rows.length === 0 ? (
            <EmptyState
              title={filtering ? t('No {what} match', { what }) : t('No {what} yet', { what })}
              action={
                filtering ? (
                  <button
                    type="button"
                    className="btn btn-quiet"
                    onClick={() => setFilter(Object.fromEntries(Object.keys(filters).map((name) => [name, ''])))}
                  >
                    {t('Show all')}
                  </button>
                ) : null
              }
            />
          ) : (
            <>
              <DataTable caption={title} head={HEADS[kind]}>
                {rows.map((record) => (
                  <Row key={record.id} kind={kind} record={record} />
                ))}
              </DataTable>
              {meta && <p className="mt-3 text-sm text-muted">{t('{count} in total', { count: formatNumber(meta.total) })}</p>}
              <Pagination meta={meta} onPage={(page) => setFilter({ page: page > 1 ? String(page) : '' })} />
            </>
          )
        }
      </Async>
      {me.role === 'department_rep' && kind === 'subject' && (
        <p className="mt-6 text-sm text-muted">
          {t('You see your department’s subjects, shared subjects and everything already published. You can edit your department’s own.')}
        </p>
      )}
    </>
  );
}
