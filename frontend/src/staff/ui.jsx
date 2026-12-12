import { CheckCircle2 } from 'lucide-react';
import { Fragment } from 'react';
import { Link } from 'react-router';
import { Notice, SampleTag } from '../components/Bits.jsx';
import { fieldErrors } from '../lib/api.js';
import { useConfirm } from '../lib/confirm.js';
import { t } from '../lib/i18n.js';
import { officialQuestion, splitLabel, statusInfo } from './labels.js';

export function StatusTag({ status, kind }) {
  const { label, className } = statusInfo(status, kind);
  return <span className={`tag ${className}`}>{label}</span>;
}

/** A record's name with its code standing out. */
export function RecordLabel({ label }) {
  const { code, name } = splitLabel(label);
  if (!code) return name;
  return (
    <>
      <span className="font-extrabold">{code}</span> {name}
    </>
  );
}

/** Title row of a staff page, with the way back, status tags and main actions. */
export function StaffHeader({ title, back, tags, intro, actions }) {
  return (
    <header className="mb-6">
      {back && (
        <p className="mb-2 text-sm">
          <Link to={back.to} className="link">
            {back.label}
          </Link>
        </p>
      )}
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className="text-3xl">{title}</h1>
          {tags && <div className="mt-2 flex flex-wrap items-center gap-2">{tags}</div>}
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
      {intro && <p className="mt-3 max-w-prose text-muted">{intro}</p>}
    </header>
  );
}

/** Links that switch between lists; the current one is marked for everyone. */
export function Tabs({ label, items }) {
  return (
    <nav aria-label={label} className="tabs mb-5">
      <ul>
        {items.map((item) => (
          <li key={item.label}>
            <Link to={item.to} aria-current={item.current ? 'page' : undefined} preventScrollReset>
              {item.label} {item.count ? <span className="count">{item.count}</span> : null}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

// ---------------------------------------------------------------------------
// Forms
// ---------------------------------------------------------------------------
const SPANS = { half: 'sm:col-span-3', third: 'sm:col-span-2' };
const INPUT_TYPES = { email: 'email', url: 'url', datetime: 'datetime-local' };

function FormField({ field, value, onChange, error, choices, disabled, idPrefix }) {
  const id = `${idPrefix}-${field.name}`;
  const hint = field.hint ? t(field.hint) : field.type === 'list' ? t('One per line.') : null;
  const common = {
    id,
    name: field.name,
    disabled,
    'aria-invalid': error ? 'true' : undefined,
    'aria-describedby': [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined,
  };
  const help = (
    <>
      {hint && (
        <p id={`${id}-hint`} className="field-hint">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="field-error">
          {error}
        </p>
      )}
    </>
  );

  if (field.type === 'checkbox') {
    return (
      <div>
        <label className="flex items-start gap-3">
          <input type="checkbox" className="check mt-1 shrink-0" checked={value} onChange={(event) => onChange(event.target.checked)} {...common} />
          <span className="font-bold text-navy-900">{t(field.label)}</span>
        </label>
        {help}
      </div>
    );
  }

  let control;
  if (field.type === 'textarea' || field.type === 'list') {
    control = (
      <textarea
        className="field"
        rows={field.rows ?? 4}
        maxLength={field.maxLength}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        {...common}
      />
    );
  } else if (field.type === 'select') {
    const known = choices.some((choice) => choice.value === value);
    control = (
      <select className="field" value={value} onChange={(event) => onChange(event.target.value)} {...common}>
        {!field.nullable && value === '' && (
          <option value="" disabled>
            {t('Choose…')}
          </option>
        )}
        {field.nullable && <option value="">{t(field.emptyLabel ?? 'None')}</option>}
        {value !== '' && !known && <option value={value}>{t('Current choice')}</option>}
        {choices.map((choice) => (
          <option key={choice.value} value={choice.value}>
            {t(choice.label)}
          </option>
        ))}
      </select>
    );
  } else {
    control = (
      <input
        className="field"
        type={INPUT_TYPES[field.type] ?? 'text'}
        inputMode={field.type === 'number' ? 'decimal' : undefined}
        maxLength={field.maxLength}
        autoComplete="off"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        {...common}
      />
    );
  }

  return (
    <div>
      <label htmlFor={id} className="field-label">
        {t(field.label)}
        {!field.required && <span className="font-normal text-muted"> {t('(optional)')}</span>}
      </label>
      {control}
      {help}
    </div>
  );
}

/**
 * The inputs of a form. `form` comes from useRecordForm(); `choices` gives
 * the options of selects that depend on data, by field name.
 */
export function FormFields({ fields, form, errors = {}, choices = {}, disabled, idPrefix }) {
  return (
    <div className="grid gap-x-5 gap-y-5 sm:grid-cols-6">
      {fields.map((field) =>
        field.showIf && !field.showIf(form.values) ? null : (
          <div key={field.name} className={SPANS[field.width] ?? 'sm:col-span-6'}>
            <FormField
              field={field}
              value={form.values[field.name]}
              onChange={(value) => form.set(field.name, value)}
              error={errors[field.name]}
              choices={choices[field.name] ?? field.options ?? []}
              disabled={disabled}
              idPrefix={idPrefix}
            />
          </div>
        ),
      )}
    </div>
  );
}

/** Why saving failed, unless every problem is already shown next to its field. */
export function FormError({ error, fields = [] }) {
  if (!error) return null;
  const errors = fieldErrors(error);
  const names = Object.keys(errors);
  const elsewhere = names.filter((name) => !fields.some((field) => field.name === name)).map((name) => errors[name]);
  const message = elsewhere.length > 0 ? elsewhere.join(' ') : names.length > 0 ? t('Check the marked fields, then save again.') : error.message;
  return (
    <Notice tone="danger" className="mt-5">
      <p role="alert">{message}</p>
    </Notice>
  );
}

/** Confirms that something was saved, without moving the page. */
export function Saved({ children }) {
  return (
    <p role="status" className="inline-flex items-center gap-1.5 text-sm font-bold text-ok">
      {children && (
        <>
          <CheckCircle2 size={16} aria-hidden="true" /> {children}
        </>
      )}
    </p>
  );
}

/** A button that asks before it does something. `detail` says what happens next. */
export function ConfirmButton({ children, question, detail, confirmLabel, onConfirm, busy, className = 'btn btn-quiet btn-sm', tone = 'danger' }) {
  const confirm = useConfirm();
  return (
    <button
      type="button"
      className={className}
      disabled={busy}
      onClick={async () => {
        if (await confirm({ title: question, message: detail, confirmLabel, tone })) onConfirm();
      }}
    >
      {children}
    </button>
  );
}

/**
 * A table. On phones each row becomes a block of its own, unless `stack` is false:
 * cells that need their heading to make sense there can name it in `data-label`.
 */
export function DataTable({ caption, head, children, stack = true }) {
  return (
    <div className="overflow-x-auto">
      <table className={`data-table ${stack ? 'stack-table' : ''}`}>
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            {head.map((heading) => (
              <th key={heading} scope="col">
                {heading === 'Actions' ? <span className="sr-only">{t(heading)}</span> : t(heading)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

/** A table row that opens a panel below itself for changing the record. `span` is the number of columns, the button's included. */
export function ManageRow({ name, span, open, onToggle, panel, children, label = t('Manage') }) {
  return (
    <Fragment>
      <tr className={open ? 'row-open' : undefined}>
        {children}
        <td className="sm:text-right">
          <button type="button" className="btn btn-quiet btn-sm" aria-expanded={open} onClick={onToggle}>
            {open ? t('Close') : label} <span className="sr-only">{name}</span>
          </button>
        </td>
      </tr>
      {open && (
        <tr>
          <td colSpan={span} className="panel-cell">
            <div className="rounded-lg border border-rule bg-white p-4 sm:p-6">{panel}</div>
          </td>
        </tr>
      )}
    </Fragment>
  );
}

/** Sample marker plus, for content administrators, the button that confirms a record is official. */
export function SampleNotice({ show, canVerify, onVerify, busy, error }) {
  if (!show) return null;
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-caution-bg px-4 py-3 text-caution">
      <p className="min-w-0 flex-1">
        <SampleTag show className="mr-2" />
        {t('This is example content. Check it against the university’s official records before it counts as real information.')}
      </p>
      {canVerify && (
        <ConfirmButton {...officialQuestion()} busy={busy} onConfirm={onVerify}>
          {t('Mark as official')}
        </ConfirmButton>
      )}
      {error && (
        <p role="alert" className="w-full text-sm font-bold">
          {error.message}
        </p>
      )}
    </div>
  );
}
