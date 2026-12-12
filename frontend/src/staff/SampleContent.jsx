import { Link } from 'react-router';
import { Notice } from '../components/Bits.jsx';
import { Async, EmptyState } from '../components/States.jsx';
import { useTitle } from '../lib/hooks.js';
import { t } from '../lib/i18n.js';
import { tablePath } from './contentTypes.js';
import { officialQuestion } from './labels.js';
import { useStaff, useStaffAction } from './session.js';
import { ConfirmButton, RecordLabel, StaffHeader, StatusTag } from './ui.jsx';

function Item({ table, item, action }) {
  const path = tablePath(table, item.id);
  const busy = action.isPending && action.variables?.body?.id === item.id;
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-2.5">
      <p className="flex min-w-0 flex-wrap items-center gap-2">
        <Link to={path} className="link">
          <RecordLabel label={item.label} />
        </Link>
        {item.status && <StatusTag status={item.status} />}
      </p>
      <ConfirmButton
        {...officialQuestion()}
        busy={action.isPending}
        onConfirm={() => action.mutate({ path: '/sample-data/verify', body: { table, id: item.id } })}
      >
        {busy ? t('Saving…') : t('Mark as official')}
        <span className="sr-only">: {item.label}</span>
      </ConfirmButton>
    </li>
  );
}

export default function SampleContent() {
  useTitle(t('Sample content'));
  const result = useStaff('/sample-data');
  const action = useStaffAction();
  return (
    <>
      <StaffHeader
        title={t('Sample content')}
        intro={t('Examples that came with the site, so it could be tried out before the official records were encoded. Visitors see a notice while any of it is public.')}
      />
      <Notice tone="caution" className="mb-8 max-w-prose">
        <p>
          {t('Open each record and replace it with the official information, or delete it. Mark it as official only after checking it against the university’s documents.')}
        </p>
      </Notice>
      {action.isError && (
        <Notice tone="danger" className="mb-6">
          <p role="alert">{action.error.message}</p>
        </Notice>
      )}
      <Async result={result} label={t('Loading sample content')}>
        {({ tables }) => {
          const filled = tables.filter((group) => group.count > 0);
          if (filled.length === 0) return <EmptyState title={t('No sample content is left')} />;
          return (
            <div className="space-y-4">
              {filled.map((group) => (
                <details key={group.table} className="rounded-lg border border-rule bg-white px-5 py-3">
                  <summary className="cursor-pointer text-lg font-bold text-navy-900">
                    {t(group.label)} <span className="font-normal text-muted">({group.count})</span>
                  </summary>
                  <ul className="mt-2 divide-y divide-rule">
                    {group.items.map((item) => (
                      <Item key={item.id} table={group.table} item={item} action={action} />
                    ))}
                  </ul>
                  {group.count > group.items.length && (
                    <p className="py-2 text-sm text-muted">{t('The first {count} are listed.', { count: group.items.length })}</p>
                  )}
                </details>
              ))}
            </div>
          );
        }}
      </Async>
    </>
  );
}
