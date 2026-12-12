import { Copy, Plus } from 'lucide-react';
import { useState } from 'react';
import { Notice } from '../components/Bits.jsx';
import { Async, EmptyState } from '../components/States.jsx';
import { fieldErrors } from '../lib/api.js';
import { useConfirm, useDiscard } from '../lib/confirm.js';
import { useTitle } from '../lib/hooks.js';
import { msg, t } from '../lib/i18n.js';
import { focusFirstError, useRecordForm, useUnsavedWarning } from './form.js';
import { ROLE_DESCRIPTIONS, ROLE_LABELS } from './labels.js';
import { temporaryPassword } from './passwords.js';
import { FilterSelect, SearchBox } from './RecordList.jsx';
import { toChoices } from './records.js';
import { useFilters, useMe, useStaff, useStaffAction } from './session.js';
import { ConfirmButton, DataTable, FormError, FormFields, ManageRow, Saved, StaffHeader, StatusTag } from './ui.jsx';

const ROLE_CHOICES = Object.entries(ROLE_LABELS).map(([value, label]) => ({ value, label }));
const isRep = (values) => values.role === 'department_rep';

const NAME_FIELD = { name: 'full_name', label: msg('Full name'), type: 'text', required: true, maxLength: 120 };
const ROLE_FIELDS = [
  { name: 'role', label: msg('Role'), type: 'select', required: true, width: 'half', options: ROLE_CHOICES },
  { name: 'department_id', label: msg('Department'), type: 'select', required: true, width: 'half', showIf: isRep },
];
const NEW_FIELDS = [NAME_FIELD, { name: 'email', label: msg('Email'), type: 'email', required: true }, ...ROLE_FIELDS];
const EDIT_FIELDS = [NAME_FIELD, ...ROLE_FIELDS, { name: 'is_active', label: msg('Can sign in'), type: 'checkbox' }];

function useDepartmentChoices() {
  const departments = useStaff('/departments');
  return { department_id: toChoices(departments.data?.filter((department) => department.is_active), (department) => department.name) };
}

function RoleHelp({ role }) {
  return ROLE_DESCRIPTIONS[role] ? <p className="mt-4 max-w-prose text-sm text-muted">{t(ROLE_DESCRIPTIONS[role])}</p> : null;
}

/** A temporary password, shown once to the administrator who hands it over. */
function IssuedPassword({ name, password, onDone }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(password);
      setCopied(true);
    } catch {
      // Without clipboard access, the password on screen can still be selected.
      setCopied(false);
    }
  }

  return (
    <div className="rounded-lg border-2 border-navy-900 bg-white p-5">
      <h2 className="text-xl">{t('Temporary password for {name}', { name })}</h2>
      <p className="mt-3 text-2xl font-bold tracking-wider text-navy-900 select-all">{password}</p>
      <p className="mt-3 max-w-prose">
        {t(
          'Give it to {name} in person or by phone, not by group chat. They choose their own password when they sign in. It is not shown again after you close this.',
          { name },
        )}
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button type="button" className="btn btn-quiet btn-sm" onClick={copy}>
          <Copy size={16} aria-hidden="true" /> {t('Copy')}
        </button>
        <button type="button" className="btn btn-sm" onClick={onDone}>
          {t('Done')}
        </button>
        <Saved>{copied ? t('Copied.') : null}</Saved>
      </div>
    </div>
  );
}

function NewAccount({ onClose }) {
  const action = useStaffAction();
  const choices = useDepartmentChoices();
  const form = useRecordForm(NEW_FIELDS, null);
  const [errors, setErrors] = useState({});
  const [password] = useState(temporaryPassword);
  const [created, setCreated] = useState(null);
  const confirm = useConfirm();
  const cancel = useDiscard(form.dirty, onClose);
  useUnsavedWarning(form.dirty && !created);

  async function submit(event) {
    event.preventDefault();
    const missing = form.missing();
    setErrors(missing);
    if (Object.keys(missing).length > 0) {
      focusFirstError(NEW_FIELDS, missing, 'account');
      return;
    }
    const body = form.payload();
    const sure = await confirm({
      title: t('Create this account?'),
      message: (
        <>
          <p>{t('{name} ({email}) will be able to sign in as {role}.', { name: body.full_name, email: body.email, role: t(ROLE_LABELS[body.role]) })}</p>
          <p>{t(ROLE_DESCRIPTIONS[body.role])}</p>
        </>
      ),
      confirmLabel: t('Create account'),
    });
    if (!sure) return;
    action.mutate(
      { path: '/users', body: { ...body, temporary_password: password } },
      {
        onSuccess: ({ data }) => setCreated(data.full_name || data.email),
        onError: (error) => focusFirstError(NEW_FIELDS, fieldErrors(error), 'account'),
      },
    );
  }

  if (created) {
    return (
      <div className="mb-8 max-w-3xl" role="status">
        <IssuedPassword name={created} password={password} onDone={onClose} />
      </div>
    );
  }

  return (
    <form noValidate onSubmit={submit} className="mb-8 max-w-3xl rounded-lg border border-rule bg-white p-5">
      <h2 className="text-xl">{t('Add an account')}</h2>
      <div className="mt-4">
        <FormFields
          fields={NEW_FIELDS}
          form={form}
          errors={{ ...fieldErrors(action.error), ...errors }}
          choices={choices}
          disabled={action.isPending}
          idPrefix="account"
        />
      </div>
      <RoleHelp role={form.values.role} />
      <FormError error={action.error} fields={NEW_FIELDS} />
      <div className="form-actions">
        <button type="submit" className="btn btn-royal" disabled={action.isPending}>
          {action.isPending ? t('Creating…') : t('Create account')}
        </button>
        <button type="button" className="btn btn-quiet" disabled={action.isPending} onClick={cancel}>
          {t('Cancel')}
        </button>
      </div>
      <p className="field-hint mt-4">{t('You get a temporary password to hand over. It works for one sign-in, then they choose their own.')}</p>
    </form>
  );
}

/** What to ask before a change to what someone can do; null when only a name changes. */
function accessQuestion(name, body) {
  const role = body.role && t(ROLE_LABELS[body.role]);
  if (body.is_active === false) {
    return {
      title: t('Turn off this account?'),
      message: t('{name} cannot sign in until it is turned on again.', { name }),
      confirmLabel: t('Turn it off'),
      tone: 'danger',
    };
  }
  if (body.is_active) {
    return {
      title: t('Turn on this account?'),
      message: role ? t('{name} will be able to sign in as {role}.', { name, role }) : t('{name} will be able to sign in.', { name }),
      confirmLabel: t('Turn it on'),
    };
  }
  if (role || body.department_id !== undefined) {
    return {
      title: t('Change what this account can do?'),
      message: role ? (
        <>
          <p>{t('{name} becomes {role}.', { name, role })}</p>
          <p>{t(ROLE_DESCRIPTIONS[body.role])}</p>
        </>
      ) : (
        t('{name} moves to another department.', { name })
      ),
      confirmLabel: t('Change it'),
    };
  }
  return null;
}

function EditAccount({ account, isSelf }) {
  const save = useStaffAction();
  const reset = useStaffAction();
  const choices = useDepartmentChoices();
  const fields = isSelf ? [NAME_FIELD] : EDIT_FIELDS;
  const form = useRecordForm(fields, account);
  const [errors, setErrors] = useState({});
  const [saved, setSaved] = useState(false);
  const [issued, setIssued] = useState(null);
  const confirm = useConfirm();
  const name = account.full_name || account.email;
  const prefix = `account-${account.id}`;

  async function submit(event) {
    event.preventDefault();
    setSaved(false);
    const missing = form.missing();
    setErrors(missing);
    if (Object.keys(missing).length > 0) {
      focusFirstError(fields, missing, prefix);
      return;
    }
    const sent = form.values;
    const body = form.changes();
    // Administrators work for the whole campus, so leaving a department role clears the department.
    if (body.role && body.role !== 'department_rep') body.department_id = null;
    const question = accessQuestion(name, body);
    if (question && !(await confirm(question))) return;
    save.mutate(
      { path: `/users/${account.id}`, method: 'PATCH', body },
      {
        onSuccess: () => {
          form.markSaved(sent);
          setSaved(true);
        },
        onError: (error) => focusFirstError(fields, fieldErrors(error), prefix),
      },
    );
  }

  function resetPassword() {
    const password = temporaryPassword();
    reset.mutate(
      { path: `/users/${account.id}/reset-password`, body: { temporary_password: password } },
      { onSuccess: () => setIssued(password) },
    );
  }

  return (
    <div className="space-y-6">
      <form noValidate onSubmit={submit} className="max-w-2xl">
        <FormFields
          fields={fields}
          form={form}
          errors={{ ...fieldErrors(save.error), ...errors }}
          choices={choices}
          disabled={save.isPending}
          idPrefix={prefix}
        />
        {isSelf ? (
          <p className="mt-4 text-sm text-muted">{t('This is your account. Another system administrator can change your role or turn it off.')}</p>
        ) : (
          <RoleHelp role={form.values.role} />
        )}
        <FormError error={save.error} fields={fields} />
        <div className="mt-5 flex flex-wrap items-center gap-4">
          <button type="submit" className="btn btn-sm" disabled={!form.dirty || save.isPending}>
            {save.isPending ? t('Saving…') : t('Save')}
          </button>
          <Saved>{saved && !form.dirty ? t('Saved.') : null}</Saved>
        </div>
      </form>
      {!isSelf && (
        <div className="border-t border-rule pt-5" role="status">
          {issued ? (
            <IssuedPassword name={name} password={issued} onDone={() => setIssued(null)} />
          ) : (
            <ConfirmButton
              question={t('Set a temporary password for {name}?', { name })}
              detail={t('Their current password stops working, and they choose a new one when they sign in.')}
              confirmLabel={t('Set it')}
              tone="plain"
              busy={reset.isPending}
              onConfirm={resetPassword}
            >
              {t('Set a temporary password')}
            </ConfirmButton>
          )}
          <FormError error={reset.error} />
        </div>
      )}
    </div>
  );
}

export default function Accounts() {
  useTitle(t('Staff accounts'));
  const [filter, setFilter] = useFilters();
  const me = useMe().data;
  const [adding, setAdding] = useState(false);
  const [openId, setOpenId] = useState(null);
  const role = Object.hasOwn(ROLE_LABELS, filter('role')) ? filter('role') : '';
  const q = filter('q');
  const result = useStaff('/users', { q, role }, { keepPrevious: true });

  return (
    <>
      <StaffHeader
        title={t('Staff accounts')}
        intro={t('People who can sign in to this portal. Visitors never need an account.')}
        actions={
          !adding && (
            <button type="button" className="btn btn-royal" onClick={() => setAdding(true)}>
              <Plus size={18} aria-hidden="true" /> {t('Add an account')}
            </button>
          )
        }
      />
      {adding && <NewAccount onClose={() => setAdding(false)} />}
      <div className="mb-5 flex flex-wrap gap-3">
        <SearchBox label={t('Search by name or email')} value={q} onSearch={(value) => setFilter({ q: value })} />
        <FilterSelect label={t('Role')} all={t('Every role')} value={role} onChange={(value) => setFilter({ role: value })} choices={ROLE_CHOICES} />
      </div>
      <Async result={result} label={t('Loading accounts')}>
        {(accounts) =>
          accounts.length === 0 ? (
            <EmptyState title={t('No accounts match')} />
          ) : (
            <>
              {accounts.some((account) => !account.role) && (
                <Notice className="mb-5">
                  <p>{t('Accounts without a role cannot open anything. Give one a role and turn it on, or leave it off.')}</p>
                </Notice>
              )}
              <DataTable caption={t('Staff accounts')} head={[msg('Name'), msg('Role'), msg('Status'), msg('Actions')]}>
                {accounts.map((account) => (
                  <ManageRow
                    key={account.id}
                    name={account.full_name || account.email}
                    span={4}
                    open={openId === account.id}
                    onToggle={() => setOpenId(openId === account.id ? null : account.id)}
                    panel={<EditAccount account={account} isSelf={account.id === me.id} />}
                  >
                    <td>
                      <p className="font-bold text-navy-900">{account.full_name || t('No name yet')}</p>
                      <p className="text-sm break-all text-muted">{account.email}</p>
                    </td>
                    <td>
                      {t(ROLE_LABELS[account.role] ?? msg('No role'))}
                      {account.department && <p className="text-sm text-muted">{account.department.name}</p>}
                    </td>
                    <td>
                      <div className="flex flex-wrap gap-1.5">
                        {account.is_active ? <span className="tag tag-ok">{t('Active')}</span> : <StatusTag status="inactive" />}
                        {account.is_active && account.must_change_password && <span className="tag tag-sample">{t('Temporary password')}</span>}
                      </div>
                    </td>
                  </ManageRow>
                ))}
              </DataTable>
            </>
          )
        }
      </Async>
    </>
  );
}
