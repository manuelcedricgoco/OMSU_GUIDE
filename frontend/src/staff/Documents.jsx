import { Upload } from 'lucide-react';
import { useState } from 'react';
import { Notice } from '../components/Bits.jsx';
import { Async, EmptyState } from '../components/States.jsx';
import { fieldErrors } from '../lib/api.js';
import { useConfirm, useDiscard } from '../lib/confirm.js';
import { DOCUMENT_TYPES, formatFileSize } from '../lib/format.js';
import { useTitle } from '../lib/hooks.js';
import { msg, t } from '../lib/i18n.js';
import { AiReadings, OpenFile } from './DocumentParts.jsx';
import { DOCUMENT_FIELDS } from './fields.js';
import { focusFirstError, useRecordForm, useUnsavedWarning } from './form.js';
import { byAndOn } from './labels.js';
import { toChoices } from './records.js';
import { FilterSelect, SearchBox } from './RecordList.jsx';
import { useFilters, useMe, useStaff, useStaffAction } from './session.js';
import { ConfirmButton, DataTable, FormError, FormFields, ManageRow, Saved, StaffHeader, StatusTag } from './ui.jsx';

const MAX_BYTES = 10 * 1024 * 1024;
const ACCEPT = '.pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg';
const STATUSES = ['pending', 'verified', 'rejected'];
const STATUS_CHOICES = [
  { value: 'pending', label: msg('Waiting for verification') },
  { value: 'verified', label: msg('Verified') },
  { value: 'rejected', label: msg('Returned') },
];

const programChoices = (programs) => toChoices(programs, (program) => `${program.program_code}, ${program.program_name}`);

// ---------------------------------------------------------------------------
// Uploading
// ---------------------------------------------------------------------------
function fileProblem(file) {
  if (!file) return t('Choose a file.');
  if (file.size > MAX_BYTES) return t('The file is larger than 10 MB. Save a smaller copy, then try again.');
  return null;
}

function UploadForm({ programs, onDone }) {
  const action = useStaffAction();
  const form = useRecordForm(DOCUMENT_FIELDS, null);
  const [file, setFile] = useState(null);
  const [errors, setErrors] = useState({});
  const cancel = useDiscard(form.dirty || Boolean(file), () => onDone(null));
  useUnsavedWarning(form.dirty || Boolean(file));

  function submit(event) {
    event.preventDefault();
    const found = form.missing();
    const problem = fileProblem(file);
    if (problem) found.file = problem;
    setErrors(found);
    if (Object.keys(found).length > 0) {
      focusFirstError([{ name: 'file' }, ...DOCUMENT_FIELDS], found, 'upload');
      return;
    }
    const body = new FormData();
    for (const [name, value] of Object.entries(form.payload())) {
      if (value !== null) body.append(name, value);
    }
    body.append('file', file);
    action.mutate(
      { path: '/documents', body },
      {
        onSuccess: () => onDone(t('Uploaded. A content administrator verifies it before visitors can open it.')),
        onError: (error) => focusFirstError(DOCUMENT_FIELDS, fieldErrors(error), 'upload'),
      },
    );
  }

  return (
    <form noValidate onSubmit={submit} className="mb-8 max-w-3xl rounded-lg border border-rule bg-white p-5">
      <h2 className="text-xl">{t('Upload a document')}</h2>
      <div className="mt-4">
        <label htmlFor="upload-file" className="field-label">
          {t('File')}
        </label>
        <input
          id="upload-file"
          type="file"
          accept={ACCEPT}
          className="field"
          aria-invalid={errors.file ? 'true' : undefined}
          aria-describedby={errors.file ? 'upload-file-hint upload-file-error' : 'upload-file-hint'}
          disabled={action.isPending}
          onChange={(event) => setFile(event.target.files?.[0] ?? null)}
        />
        <p id="upload-file-hint" className="field-hint">
          {t('PDF, PNG or JPEG, up to 10 MB.')}
        </p>
        {errors.file && (
          <p id="upload-file-error" className="field-error">
            {errors.file}
          </p>
        )}
      </div>
      <div className="mt-5">
        <FormFields
          fields={DOCUMENT_FIELDS}
          form={form}
          errors={{ ...fieldErrors(action.error), ...errors }}
          choices={{ program_id: programChoices(programs) }}
          disabled={action.isPending}
          idPrefix="upload"
        />
      </div>
      <FormError error={action.error} fields={DOCUMENT_FIELDS} />
      <div className="form-actions">
        <button type="submit" className="btn btn-royal" disabled={action.isPending}>
          {action.isPending ? t('Uploading…') : t('Upload')}
        </button>
        <button type="button" className="btn btn-quiet" disabled={action.isPending} onClick={cancel}>
          {t('Cancel')}
        </button>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// One document
// ---------------------------------------------------------------------------
function Verification({ document, action, run }) {
  const [isPublic, setIsPublic] = useState(false);
  const [notes, setNotes] = useState('');
  const [problem, setProblem] = useState(null);
  const confirm = useConfirm();
  const id = `return-${document.id}`;

  async function verify() {
    const sure = await confirm({
      title: t('Verify this document?'),
      message: (
        <>
          <p>{t('This says that {title} is the official document.', { title: document.title })}</p>
          <p>{isPublic ? t('Visitors can open it right away.') : t('Only staff can open it until you let visitors open it.')}</p>
        </>
      ),
      confirmLabel: t('Verify'),
    });
    if (sure) run({ path: `/documents/${document.id}/verify`, body: { is_public: isPublic } });
  }

  async function giveBack(event) {
    event.preventDefault();
    if (notes.trim().length < 5) {
      setProblem(t('Say what is wrong with it, so the department can fix it.'));
      return;
    }
    const sure = await confirm({
      title: t('Return this document?'),
      message: t('The department gets your notes and can upload a corrected file.'),
      confirmLabel: t('Return it'),
    });
    if (sure) run({ path: `/documents/${document.id}/reject`, body: { review_notes: notes.trim() } });
  }

  return (
    <div className="grid gap-x-10 gap-y-6 lg:grid-cols-2">
      <div>
        <h3 className="text-lg">{t('It is the official document')}</h3>
        <label className="mt-3 flex items-start gap-3">
          <input type="checkbox" className="check mt-1 shrink-0" checked={isPublic} onChange={(event) => setIsPublic(event.target.checked)} />
          <span>{t('Visitors may open it')}</span>
        </label>
        <button
          type="button"
          className="btn btn-royal mt-4"
          disabled={action.isPending}
          onClick={verify}
        >
          {t('Verify')}
        </button>
      </div>
      {document.verification_status === 'pending' && (
        <form noValidate onSubmit={giveBack}>
          <h3 className="text-lg">{t('Something is wrong with it')}</h3>
          <label htmlFor={id} className="field-label mt-3">
            {t('What needs to be corrected')}
          </label>
          <textarea
            id={id}
            className="field"
            rows={3}
            maxLength={1000}
            value={notes}
            aria-invalid={problem ? 'true' : undefined}
            aria-describedby={problem ? `${id}-error` : undefined}
            onChange={(event) => {
              setNotes(event.target.value);
              setProblem(null);
            }}
          />
          {problem && (
            <p id={`${id}-error`} className="field-error">
              {problem}
            </p>
          )}
          <button type="submit" className="btn btn-quiet mt-3" disabled={action.isPending}>
            {t('Return to the department')}
          </button>
        </form>
      )}
    </div>
  );
}

function EditDetails({ document, programs }) {
  const action = useStaffAction();
  const form = useRecordForm(DOCUMENT_FIELDS, document);
  const [errors, setErrors] = useState({});
  const [saved, setSaved] = useState(false);

  function submit(event) {
    event.preventDefault();
    setSaved(false);
    const missing = form.missing();
    setErrors(missing);
    if (Object.keys(missing).length > 0) return;
    const sent = form.values;
    action.mutate(
      { path: `/documents/${document.id}`, method: 'PATCH', body: form.changes() },
      {
        onSuccess: () => {
          form.markSaved(sent);
          setSaved(true);
        },
      },
    );
  }

  return (
    <form noValidate onSubmit={submit} className="max-w-2xl">
      <FormFields
        fields={DOCUMENT_FIELDS}
        form={form}
        errors={{ ...fieldErrors(action.error), ...errors }}
        choices={{ program_id: programChoices(programs) }}
        disabled={action.isPending}
        idPrefix={`document-${document.id}`}
      />
      <FormError error={action.error} fields={DOCUMENT_FIELDS} />
      <div className="mt-4 flex flex-wrap items-center gap-4">
        <button type="submit" className="btn btn-sm" disabled={!form.dirty || action.isPending}>
          {t('Save details')}
        </button>
        <Saved>{saved && !form.dirty ? t('Saved.') : null}</Saved>
      </div>
    </form>
  );
}

function Panel({ document, me, programs, removal, onDelete }) {
  const action = useStaffAction();
  const run = (request) => action.mutate(request);
  const problem = action.error ?? removal.error;
  const isVerifier = me.permissions.verify_documents;
  const verified = document.verification_status === 'verified';
  const canEdit = me.permissions.edit_academic_content && (isVerifier || !verified);

  return (
    <div className="space-y-6">
      <p className="text-sm text-muted">
        {document.original_filename}, {formatFileSize(document.file_size)}.{' '}
        {byAndOn(t('Uploaded'), document.uploaded_by_name, document.created_at)}.
        {verified && document.verified_by_name ? ` ${byAndOn(t('Verified'), document.verified_by_name, document.verified_at)}.` : ''}
      </p>
      {document.review_notes && (
        <Notice tone={document.verification_status === 'rejected' ? 'danger' : 'info'}>
          <p className="font-bold">{t('Reviewer’s notes')}</p>
          <p className="whitespace-pre-line">{document.review_notes}</p>
        </Notice>
      )}
      {problem && (
        <Notice tone="danger">
          <p role="alert">{problem.message}</p>
        </Notice>
      )}
      {isVerifier && !verified && <Verification document={document} action={action} run={run} />}
      {isVerifier && verified && (
        <ConfirmButton
          question={document.is_public ? t('Hide this document from visitors?') : t('Let visitors open this document?')}
          detail={
            document.is_public ? t('Links to it disappear from the public site. Staff can still open it.') : t('Anyone can open or download it right away.')
          }
          confirmLabel={document.is_public ? t('Hide it') : t('Let them open it')}
          tone={document.is_public ? 'danger' : 'plain'}
          className="btn btn-quiet"
          busy={action.isPending}
          onConfirm={() => run({ path: `/documents/${document.id}/visibility`, method: 'PATCH', body: { is_public: !document.is_public } })}
        >
          {document.is_public ? t('Hide it from visitors') : t('Let visitors open it')}
        </ConfirmButton>
      )}
      <AiReadings document={document} me={me} />
      {canEdit && (
        <div className="border-t border-rule pt-6">
          <EditDetails document={document} programs={programs} />
        </div>
      )}
      {me.permissions.edit_academic_content && !verified && (
        <ConfirmButton
          question={t('Delete {title}?', { title: document.title })}
          detail={t('The file cannot be recovered.')}
          confirmLabel={t('Delete it')}
          busy={action.isPending || removal.isPending}
          onConfirm={onDelete}
        >
          {t('Delete')}
        </ConfirmButton>
      )}
    </div>
  );
}

export default function Documents() {
  useTitle(t('Documents'));
  const [filter, setFilter] = useFilters();
  const me = useMe().data;
  const programs = useStaff('/programs').data;
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState(null);
  const [openId, setOpenId] = useState(null);
  // Held here because a deleted document's own panel is gone before the request finishes.
  const removal = useStaffAction();

  function toggle(id) {
    setOpenId(openId === id ? null : id);
    removal.reset();
  }

  const status = STATUSES.includes(filter('status')) ? filter('status') : '';
  const type = Object.hasOwn(DOCUMENT_TYPES, filter('type')) ? filter('type') : '';
  const filters = { q: filter('q'), status, document_type: type, program_id: filter('program_id') };
  const result = useStaff('/documents', filters, { keepPrevious: true });
  const filtering = Object.values(filters).some(Boolean);

  return (
    <>
      <StaffHeader
        title={t('Documents')}
        intro={t('Official files such as curricula and memoranda. Visitors can open a document only after it is verified and made public.')}
        actions={
          !uploading && (
            <button
              type="button"
              className="btn btn-royal"
              onClick={() => {
                setUploading(true);
                setMessage(null);
              }}
            >
              <Upload size={18} aria-hidden="true" /> {t('Upload a document')}
            </button>
          )
        }
      />
      {message && (
        <Notice tone="ok" className="mb-6">
          <p role="status">{message}</p>
        </Notice>
      )}
      {uploading && (
        <UploadForm
          programs={programs}
          onDone={(text) => {
            setUploading(false);
            setMessage(text);
          }}
        />
      )}
      <div className="mb-5 flex flex-wrap gap-3">
        <SearchBox label={t('Search documents by title')} value={filters.q} onSearch={(q) => setFilter({ q })} />
        <FilterSelect label={t('Status')} all={t('Any status')} value={status} onChange={(value) => setFilter({ status: value })} choices={STATUS_CHOICES} />
        <FilterSelect
          label={t('Kind')}
          all={t('Every kind')}
          value={type}
          onChange={(value) => setFilter({ type: value })}
          choices={Object.entries(DOCUMENT_TYPES).map(([value, label]) => ({ value, label }))}
        />
        <FilterSelect
          label={t('Program')}
          all={t('All programs')}
          value={filters.program_id}
          onChange={(value) => setFilter({ program_id: value })}
          choices={programChoices(programs)}
        />
      </div>
      <Async result={result} label={t('Loading documents')}>
        {(documents) =>
          documents.length === 0 ? (
            <EmptyState
              title={filtering ? t('No documents match') : t('No documents yet')}
              action={
                filtering ? (
                  <button type="button" className="btn btn-quiet" onClick={() => setFilter({ q: '', status: '', type: '', program_id: '' })}>
                    {t('Show all')}
                  </button>
                ) : null
              }
            />
          ) : (
            <DataTable caption={t('Documents')} head={[msg('Document'), msg('Program'), msg('Status'), msg('Actions')]}>
              {documents.map((document) => (
                <ManageRow
                  key={document.id}
                  name={document.title}
                  span={4}
                  open={openId === document.id}
                  onToggle={() => toggle(document.id)}
                  panel={
                    <Panel
                      key={document.verification_status}
                      document={document}
                      me={me}
                      programs={programs}
                      removal={removal}
                      onDelete={() =>
                        removal.mutate(
                          { path: `/documents/${document.id}`, method: 'DELETE' },
                          {
                            onSuccess: () => {
                              setOpenId(null);
                              setMessage(t('Document deleted.'));
                            },
                          },
                        )
                      }
                    />
                  }
                >
                  <td>
                    <OpenFile document={document} />
                    <p className="text-sm text-muted">{t(DOCUMENT_TYPES[document.document_type])}</p>
                  </td>
                  <td>{document.program?.program_code ?? document.department?.code ?? '—'}</td>
                  <td>
                    <div className="flex flex-wrap gap-1.5">
                      <StatusTag status={document.verification_status} kind="document" />
                      {document.is_public && <span className="tag">{t('Public')}</span>}
                    </div>
                  </td>
                </ManageRow>
              ))}
            </DataTable>
          )
        }
      </Async>
    </>
  );
}
