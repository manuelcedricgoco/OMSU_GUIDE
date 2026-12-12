import { useState } from 'react';
import { Pagination } from '../components/Bits.jsx';
import { Async, EmptyState } from '../components/States.jsx';
import { formatDateTime, plural } from '../lib/format.js';
import { useTitle } from '../lib/hooks.js';
import { msg, t } from '../lib/i18n.js';
import { TABLE_LABELS, auditAction, auditSentence, columnLabel } from './labels.js';
import { FilterSelect } from './RecordList.jsx';
import { useFilters, useStaff } from './session.js';
import { DataTable, ManageRow, RecordLabel, StaffHeader } from './ui.jsx';

const ACTIONS = ['create', 'update', 'delete', 'status:submitted', 'status:approved', 'status:rejected', 'status:published', 'status:archived'];
// Bookkeeping that repeats what the row already shows.
const BOOKKEEPING = ['id', 'created_at', 'created_by', 'updated_at', 'updated_by'];

/** A day typed as 2026-12-11 → the moment it starts (or ends) in this computer's time zone. */
function dayEdge(day, end) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return undefined;
  const date = new Date(`${day}T${end ? '23:59:59.999' : '00:00:00'}`);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

function readable(value) {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'boolean') return value ? t('Yes') : t('No');
  if (Array.isArray(value)) return value.length > 0 ? value.map(readable).join('; ') : '—';
  if (typeof value === 'object') return Object.entries(value).map(([key, item]) => `${columnLabel(key)}: ${readable(item)}`).join('; ') || '—';
  return String(value);
}

function Details({ id }) {
  const result = useStaff(`/audit-logs/${id}`);
  return (
    <Async result={result} label={t('Loading details')}>
      {(entry) => {
        const before = entry.old_values;
        const after = entry.new_values;
        const columns = Object.keys(after ?? before ?? {}).filter((column) => !BOOKKEEPING.includes(column));
        const changed = Boolean(before && after);
        if (columns.length === 0) return <p className="text-muted">{t('No other details were recorded.')}</p>;
        return (
          <DataTable caption={t('Recorded values')} stack={false} head={changed ? [msg('Field'), msg('Before'), msg('After')] : [msg('Field'), msg('Value')]}>
            {columns.map((column) => (
              <tr key={column}>
                <td className="font-bold">{columnLabel(column)}</td>
                {changed && <td className="max-w-sm break-words whitespace-pre-line">{readable(before[column])}</td>}
                <td className="max-w-sm break-words whitespace-pre-line">{readable((after ?? before)[column])}</td>
              </tr>
            ))}
          </DataTable>
        );
      }}
    </Async>
  );
}

function DayFilter({ id, label, value, onChange }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm">
        {label}
      </label>
      <input id={id} type="date" className="field" value={value} onChange={(event) => onChange(event.target.value)} />
    </div>
  );
}

export default function AuditLog() {
  useTitle(t('Audit log'));
  const [filter, setFilter] = useFilters();
  const [openId, setOpenId] = useState(null);
  const kind = Object.hasOwn(TABLE_LABELS, filter('kind')) ? filter('kind') : '';
  const action = ACTIONS.includes(filter('action')) ? filter('action') : '';
  const from = filter('from');
  const to = filter('to');
  const result = useStaff(
    '/audit-logs',
    { entity_type: kind, action, from: dayEdge(from, false), to: dayEdge(to, true), page: filter('page') },
    { keepPrevious: true },
  );

  return (
    <>
      <StaffHeader title={t('Audit log')} intro={t('Every change that staff made, recorded by the database. Entries cannot be edited or deleted.')} />
      <div className="mb-5 flex flex-wrap items-end gap-3">
        <FilterSelect
          label={t('Kind of record')}
          all={t('Every kind of record')}
          value={kind}
          onChange={(value) => setFilter({ kind: value })}
          choices={Object.entries(TABLE_LABELS).map(([value, label]) => ({ value, label }))}
        />
        <FilterSelect
          label={t('Action')}
          all={t('Every action')}
          value={action}
          onChange={(value) => setFilter({ action: value })}
          choices={ACTIONS.map((value) => ({ value, label: auditAction(value) }))}
        />
        <DayFilter id="audit-from" label={t('From')} value={from} onChange={(value) => setFilter({ from: value })} />
        <DayFilter id="audit-to" label={t('To')} value={to} onChange={(value) => setFilter({ to: value })} />
      </div>
      <Async result={result} label={t('Loading the audit log')}>
        {(entries, meta) =>
          entries.length === 0 ? (
            <EmptyState title={t('No entries match')} />
          ) : (
            <>
              <DataTable caption={t('Audit log')} head={[msg('When'), msg('Who'), msg('What'), msg('Actions')]}>
                {entries.map((entry) => (
                  <ManageRow
                    key={entry.id}
                    name={auditSentence(entry)}
                    label={t('Details')}
                    span={4}
                    open={openId === entry.id}
                    onToggle={() => setOpenId(openId === entry.id ? null : entry.id)}
                    panel={<Details id={entry.id} />}
                  >
                    <td className="whitespace-nowrap">
                      <time dateTime={entry.created_at}>{formatDateTime(entry.created_at)}</time>
                    </td>
                    <td>{t(entry.user_name)}</td>
                    <td>
                      <p className="font-bold text-navy-900">{auditSentence(entry)}</p>
                      {entry.label && (
                        <p>
                          <RecordLabel label={entry.label} />
                        </p>
                      )}
                      {entry.changed_fields.length > 0 && (
                        <p className="text-sm text-muted">{entry.changed_fields.map((column) => columnLabel(column).toLowerCase()).join(', ')}</p>
                      )}
                    </td>
                  </ManageRow>
                ))}
              </DataTable>
              {meta && <p className="mt-3 text-sm text-muted">{plural(meta.total, 'entry', 'entries')}</p>}
              <Pagination meta={meta} onPage={(page) => setFilter({ page: page > 1 ? String(page) : '' })} />
            </>
          )
        }
      </Async>
    </>
  );
}
