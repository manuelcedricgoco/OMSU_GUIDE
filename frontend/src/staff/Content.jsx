import { Plus } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { SampleTag } from '../components/Bits.jsx';
import { Async, EmptyState } from '../components/States.jsx';
import { fieldErrors } from '../lib/api.js';
import { useConfirm } from '../lib/confirm.js';
import { useTitle } from '../lib/hooks.js';
import { msg, t } from '../lib/i18n.js';
import { contentType } from './contentTypes.js';
import { focusFirstError, useRecordForm, useUnsavedWarning } from './form.js';
import { toChoices } from './records.js';
import { SearchBox } from './RecordList.jsx';
import { useFilters, useMe, useStaff, useStaffAction } from './session.js';
import { ConfirmButton, DataTable, FormError, FormFields, SampleNotice, StaffHeader, StatusTag } from './ui.jsx';

function UnknownType() {
  useTitle(t('Page not found'));
  return (
    <EmptyState
      title={t('Page not found')}
      action={
        <Link to="/staff" className="btn btn-quiet">
          {t('Go to the overview')}
        </Link>
      }
    />
  );
}

function List({ type, config }) {
  const title = t(config.title);
  const what = title.toLowerCase();
  const one = t(config.one);
  useTitle(title);
  const [filter, setFilter] = useFilters();
  const q = filter('q');
  const result = useStaff(config.api, { q }, { keepPrevious: true });
  return (
    <>
      <StaffHeader
        title={title}
        actions={
          <Link to={`/staff/content/${type}/new`} className="btn btn-royal">
            <Plus size={18} aria-hidden="true" /> {t(config.addLabel)}
          </Link>
        }
      />
      <div className="mb-5 flex max-w-xl">
        <SearchBox label={t('Search {what}', { what })} value={q} onSearch={(value) => setFilter({ q: value })} />
      </div>
      <Async result={result} label={t('Loading {what}', { what })}>
        {(rows) =>
          rows.length === 0 ? (
            <EmptyState
              title={q ? t('Nothing matches') : t('No {what} yet', { what })}
              action={
                q ? (
                  <button type="button" className="btn btn-quiet" onClick={() => setFilter({ q: '' })}>
                    {t('Show all')}
                  </button>
                ) : null
              }
            />
          ) : (
            <DataTable caption={title} head={[one.charAt(0).toUpperCase() + one.slice(1), msg('Status')]}>
              {rows.map((row) => {
                const status = config.status(row);
                return (
                  <tr key={row.id}>
                    <td>
                      <div className="tagged">
                        <Link to={`/staff/content/${type}/${row.id}`} className="link font-bold">
                          {config.heading(row)}
                        </Link>
                        <SampleTag show={row.is_sample} />
                      </div>
                      <p className="line-clamp-2 max-w-prose text-sm break-words text-muted">{config.detail(row)}</p>
                    </td>
                    <td className="w-28">{status && <StatusTag status={status} />}</td>
                  </tr>
                );
              })}
            </DataTable>
          )
        }
      </Async>
    </>
  );
}

/** What visitors cannot see: hidden entries, drafts and archived announcements. */
const isShown = (config, record) => !['hidden', 'draft', 'archived'].includes(config.status(record));

function Editor({ type, config, record }) {
  const isNew = !record;
  const heading = isNew ? t('New {what}', { what: t(config.one) }) : config.heading(record);
  useTitle(heading);
  const navigate = useNavigate();
  const me = useMe().data;
  const departments = useStaff('/departments', undefined, { enabled: type === 'offices' });
  const save = useStaffAction();
  const remove = useStaffAction();
  const verify = useStaffAction();
  const [errors, setErrors] = useState({});
  const form = useRecordForm(config.fields, record);
  const confirm = useConfirm();
  useUnsavedWarning(form.dirty);
  const listPath = `/staff/content/${type}`;
  const leave = (message) => navigate(listPath, { state: { saved: true, message } });

  async function submit(event) {
    event.preventDefault();
    const missing = form.missing();
    setErrors(missing);
    if (Object.keys(missing).length > 0) {
      focusFirstError(config.fields, missing, 'content');
      return;
    }
    let body = isNew ? form.payload() : form.changes();
    if (config.prepare && (isNew || form.dirty)) body = config.prepare(body, form.values);
    if (Object.keys(body).length === 0) {
      leave(t('Nothing was changed.'));
      return;
    }
    // Nobody reviews these first, so whatever is saved as public is public at once.
    const shows = isShown(config, { ...record, ...body });
    if (shows || (!isNew && isShown(config, record))) {
      const sure = await confirm({
        title: shows ? t('Save this for visitors to see?') : t('Hide this from visitors?'),
        message: shows ? t('The public site shows it right away, without a review.') : t('It stays here, where staff can still edit it.'),
        confirmLabel: shows ? t('Save') : t('Save and hide'),
      });
      if (!sure) return;
    }
    save.mutate(isNew ? { path: config.api, body } : { path: `${config.api}/${record.id}`, method: 'PATCH', body }, {
      onSuccess: () => leave(t('Saved. The public site shows it now, unless it is hidden or a draft.')),
      onError: (error) => focusFirstError(config.fields, fieldErrors(error), 'content'),
    });
  }

  const busy = save.isPending || remove.isPending;
  return (
    <>
      <StaffHeader
        title={heading}
        back={{ to: listPath, label: t('All {what}', { what: t(config.title).toLowerCase() }) }}
        tags={!isNew && config.status(record) ? <StatusTag status={config.status(record)} /> : null}
      />
      {!isNew && (
        <SampleNotice
          show={record.is_sample}
          canVerify={me.permissions.review_submissions}
          busy={verify.isPending}
          error={verify.error}
          onVerify={() => verify.mutate({ path: '/sample-data/verify', body: { table: config.table, id: record.id } })}
        />
      )}
      <form noValidate onSubmit={submit} className="max-w-3xl">
        <FormFields
          fields={config.fields}
          form={form}
          errors={{ ...fieldErrors(save.error), ...errors }}
          choices={type === 'offices' ? { department_id: toChoices(departments.data, (department) => department.name) } : {}}
          disabled={busy}
          idPrefix="content"
        />
        <FormError error={save.error ?? remove.error} fields={config.fields} />
        <div className="form-actions">
          <button type="submit" className="btn btn-royal" disabled={busy || (!isNew && !form.dirty)}>
            {save.isPending ? t('Saving…') : t('Save')}
          </button>
          <Link to={listPath} className="btn btn-quiet">
            {t('Cancel')}
          </Link>
          {!isNew && (
            <div className="sm:ml-auto">
              <ConfirmButton
                question={t('Delete this {what}?', { what: t(config.one) })}
                detail={t('This cannot be undone.')}
                confirmLabel={t('Delete it')}
                className="btn btn-quiet"
                busy={busy}
                onConfirm={() => remove.mutate({ path: `${config.api}/${record.id}`, method: 'DELETE' }, { onSuccess: () => leave(t('Deleted.')) })}
              >
                {t('Delete')}
              </ConfirmButton>
            </div>
          )}
        </div>
      </form>
    </>
  );
}

function ExistingContent({ type, config, id }) {
  const what = t(config.one);
  const result = useStaff(`${config.api}/${id}`);
  return (
    <Async result={result} label={t('Loading the {what}', { what })} notFoundTitle={t('This {what} was not found', { what })}>
      {(record) => <Editor type={type} config={config} record={record} />}
    </Async>
  );
}

export function ContentList() {
  const { type } = useParams();
  const config = contentType(type);
  return config ? <List key={type} type={type} config={config} /> : <UnknownType />;
}

export function ContentEditor() {
  const { type, id } = useParams();
  const config = contentType(type);
  if (!config) return <UnknownType />;
  return id ? <ExistingContent key={id} type={type} config={config} id={id} /> : <Editor key={type} type={type} config={config} record={null} />;
}
