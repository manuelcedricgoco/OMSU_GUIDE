import { Plus } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { SampleTag } from '../components/Bits.jsx';
import { Async, EmptyState } from '../components/States.jsx';
import { fieldErrors } from '../lib/api.js';
import { formatSchoolYear, formatUnits, plural } from '../lib/format.js';
import { useTitle } from '../lib/hooks.js';
import { msg, t } from '../lib/i18n.js';
import { CURRICULUM_FIELDS } from './fields.js';
import { focusFirstError, useRecordForm, useUnsavedWarning } from './form.js';
import { statusInfo } from './labels.js';
import { toChoices } from './records.js';
import { FilterSelect } from './RecordList.jsx';
import { useFilters, useMe, useStaff, useStaffAction } from './session.js';
import { DataTable, FormError, FormFields, StaffHeader, StatusTag } from './ui.jsx';

const STATUSES = ['draft', 'submitted', 'under_review', 'approved', 'rejected', 'published', 'archived'];

export default function Curricula() {
  useTitle(t('Curricula'));
  const [filter, setFilter] = useFilters();
  const me = useMe().data;
  const programs = useStaff('/programs');
  const filters = { program_id: filter('program_id'), status: filter('status') };
  const result = useStaff('/curricula', filters, { keepPrevious: true });
  const filtering = Boolean(filters.program_id || filters.status);

  return (
    <>
      <StaffHeader
        title={t('Curricula')}
        actions={
          me.permissions.edit_academic_content && (
            <Link to="/staff/curricula/new" className="btn btn-royal">
              <Plus size={18} aria-hidden="true" /> {t('Start a curriculum version')}
            </Link>
          )
        }
      />
      <div className="mb-5 flex flex-wrap gap-3">
        <FilterSelect
          label={t('Program')}
          all={t('All programs')}
          value={filters.program_id}
          onChange={(programId) => setFilter({ program_id: programId })}
          choices={toChoices(programs.data, (program) => `${program.program_code}, ${program.program_name}`)}
        />
        <FilterSelect
          label={t('Status')}
          all={t('Any status')}
          value={filters.status}
          onChange={(status) => setFilter({ status })}
          choices={STATUSES.map((status) => ({ value: status, label: statusInfo(status).label }))}
        />
      </div>
      <Async result={result} label={t('Loading curricula')}>
        {(versions) =>
          versions.length === 0 ? (
            <EmptyState
              title={filtering ? t('No curricula match') : t('No curricula yet')}
              action={
                filtering ? (
                  <button type="button" className="btn btn-quiet" onClick={() => setFilter({ program_id: '', status: '' })}>
                    {t('Show all')}
                  </button>
                ) : null
              }
            />
          ) : (
            <DataTable caption={t('Curriculum versions')} head={[msg('Program'), msg('Version'), msg('Size'), msg('Status')]}>
              {versions.map((version) => (
                <tr key={version.id}>
                  <td className="font-extrabold whitespace-nowrap text-navy-900">{version.program?.program_code}</td>
                  <td>
                    <div className="tagged">
                      <Link to={`/staff/curricula/${version.id}`} className="link font-bold">
                        {version.version_name}
                      </Link>
                      <SampleTag show={version.is_sample} />
                    </div>
                    <p className="text-sm text-muted">{t('From school year {year}', { year: formatSchoolYear(version.effective_school_year) })}</p>
                  </td>
                  <td className="whitespace-nowrap">
                    {formatUnits(version.total_units)}
                    <p className="text-sm text-muted">{plural(version.subject_count, 'subject')}</p>
                  </td>
                  <td>
                    <StatusTag status={version.status} />
                  </td>
                </tr>
              ))}
            </DataTable>
          )
        }
      </Async>
    </>
  );
}

const PROGRAM_FIELD = { name: 'program_id', label: msg('Program'), type: 'select', required: true };
const NEW_FIELDS = [PROGRAM_FIELD, ...CURRICULUM_FIELDS];

/** An empty curriculum version. Revising a published one starts from its own page instead. */
export function NewCurriculum() {
  useTitle(t('New curriculum version'));
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const programs = useStaff('/programs');
  const action = useStaffAction();
  const [errors, setErrors] = useState({});
  const programId = params.get('program_id');
  const form = useRecordForm(NEW_FIELDS, programId ? { program_id: programId } : null);
  useUnsavedWarning(form.dirty);

  function submit(event) {
    event.preventDefault();
    const missing = form.missing();
    setErrors(missing);
    if (Object.keys(missing).length > 0) {
      focusFirstError(NEW_FIELDS, missing, 'new');
      return;
    }
    action.mutate(
      { path: '/curricula', body: form.payload() },
      {
        onSuccess: ({ data }) =>
          navigate(`/staff/curricula/${data.id}`, { state: { saved: true, message: t('Draft created. Add its subjects below.') } }),
        onError: (error) => focusFirstError(NEW_FIELDS, fieldErrors(error), 'new'),
      },
    );
  }

  return (
    <>
      <StaffHeader
        title={t('New curriculum version')}
        back={{ to: '/staff/curricula', label: t('All curricula') }}
        intro={t('This starts an empty curriculum. To revise one that already exists, open it and choose Create a new version, so its subjects are copied for you.')}
      />
      <form noValidate onSubmit={submit} className="max-w-3xl">
        <FormFields
          fields={NEW_FIELDS}
          form={form}
          errors={{ ...fieldErrors(action.error), ...errors }}
          choices={{
            program_id: toChoices(
              programs.data?.filter((program) => program.status !== 'archived'),
              (program) => `${program.program_code}, ${program.program_name}`,
            ),
          }}
          disabled={action.isPending}
          idPrefix="new"
        />
        <FormError error={action.error} fields={NEW_FIELDS} />
        <div className="form-actions">
          <button type="submit" className="btn btn-royal" disabled={action.isPending}>
            {action.isPending ? t('Saving…') : t('Create draft')}
          </button>
          <Link to="/staff/curricula" className="btn btn-quiet">
            {t('Cancel')}
          </Link>
        </div>
      </form>
    </>
  );
}
