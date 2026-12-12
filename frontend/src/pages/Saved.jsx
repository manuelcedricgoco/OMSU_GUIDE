import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Notice, PageHeader } from '../components/Bits.jsx';
import { EmptyState, Loading } from '../components/States.jsx';
import { useConfirm } from '../lib/confirm.js';
import { formatDateTime, formatFileSize, plural } from '../lib/format.js';
import { useTitle } from '../lib/hooks.js';
import { msg, t } from '../lib/i18n.js';
import { canSavePages, removeSavedPages, savedPages } from '../lib/offline.js';

const GROUPS = [
  { kind: 'curriculum', title: msg('Curricula') },
  { kind: 'program', title: msg('Programs') },
  { kind: 'subject', title: msg('Subjects') },
  { kind: 'department', title: msg('Departments') },
];

const NOTHING = { pages: [], others: 0, bytes: 0 };

export default function Saved() {
  useTitle(t('Saved on this device'));
  const confirm = useConfirm();
  // Null while the saved pages are being read.
  const [saved, setSaved] = useState(null);
  const [removed, setRemoved] = useState(false);

  useEffect(() => {
    let current = true;
    savedPages().then(
      (found) => current && setSaved(found),
      () => current && setSaved(NOTHING),
    );
    return () => {
      current = false;
    };
  }, []);

  async function remove() {
    const sure = await confirm({
      title: t('Remove the saved pages?'),
      message: t('They are removed from this device only. Pages you open again while online are saved again.'),
      confirmLabel: t('Remove them'),
      tone: 'danger',
    });
    if (!sure) return;
    await removeSavedPages();
    setSaved(NOTHING);
    setRemoved(true);
  }

  const empty = saved && saved.pages.length === 0 && saved.others === 0;
  return (
    <div className="page pb-10">
      <PageHeader
        title={t('Saved on this device')}
        intro={t(
          'OMSU-GUIDE keeps a copy of the public pages you open, so you can read them again without internet. It keeps only public information, never what you type.',
        )}
      />
      {!canSavePages() && (
        <Notice className="mt-6 max-w-3xl">
          <p>{t('This browser does not keep pages to read offline, so pages open only while you are online.')}</p>
        </Notice>
      )}
      {removed && (
        <p role="status" className="mt-6 font-bold text-navy-900">
          {t('Saved pages removed.')}
        </p>
      )}

      {saved === null ? (
        <Loading label={t('Looking for saved pages')} />
      ) : empty ? (
        <EmptyState title={t('Nothing saved yet')}>
          {t('Open a program, a curriculum or a subject while you are online, and it is saved here to read offline.')}
        </EmptyState>
      ) : (
        <>
          {GROUPS.map((group) => {
            const pages = saved.pages.filter((page) => page.kind === group.kind);
            if (pages.length === 0) return null;
            return (
              <section key={group.kind} aria-labelledby={`saved-${group.kind}`} className="mt-10 max-w-3xl">
                <h2 id={`saved-${group.kind}`} className="text-2xl">
                  {t(group.title)}
                </h2>
                <ul className="mt-3 divide-y divide-rule border-y border-rule">
                  {pages.map((page) => (
                    <li key={page.to} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-3">
                      <Link to={page.to} className="link font-bold">
                        {page.title}
                      </Link>
                      {page.savedAt && (
                        <span className="text-sm text-muted">{t('Saved {date}', { date: formatDateTime(page.savedAt) })}</span>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
          <div className="mt-8 max-w-3xl space-y-1 text-muted">
            {saved.others > 0 && (
              <p>{t('Also saved: {parts}.', { parts: plural(saved.others, 'other part of the site', 'other parts of the site') })}</p>
            )}
            {saved.bytes > 0 && <p>{t('Space used: about {size}.', { size: formatFileSize(saved.bytes) })}</p>}
          </div>
          <button type="button" className="btn btn-quiet mt-6" onClick={remove}>
            {t('Remove saved pages')}
          </button>
        </>
      )}
    </div>
  );
}
