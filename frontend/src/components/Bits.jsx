import { ChevronLeft, ChevronRight, Download, FileText, Info, TriangleAlert } from 'lucide-react';
import { useId, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { apiRequest } from '../lib/api.js';
import { DOCUMENT_TYPES, formatDateTime, formatFileSize } from '../lib/format.js';
import { rich, t } from '../lib/i18n.js';

export function SampleTag({ show, className = '' }) {
  if (!show) return null;
  return (
    <span className={`tag tag-sample ${className}`} title={t('Example content for demonstration, not official university information')}>
      {t('Sample')}
    </span>
  );
}

export function Breadcrumbs({ items }) {
  return (
    <nav aria-label={t('Breadcrumb')} className="breadcrumbs no-print pt-6">
      <ol>
        {items.map((item) => (
          <li key={`${item.label}-${item.to ?? 'current'}`}>
            {item.to ? (
              <Link to={item.to} className="link">
                {item.label}
              </Link>
            ) : (
              <span aria-current="page">{item.label}</span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

export function PageHeader({ title, intro, children }) {
  return (
    <header className="pt-8">
      <h1 className="page-title">{title}</h1>
      {intro && <p className="mt-3 max-w-2xl text-lg text-muted">{intro}</p>}
      {children}
    </header>
  );
}

export function Section({ title, children, className = '', id }) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className={className} id={id}>
      <h2 id={headingId} className="text-2xl">
        {title}
      </h2>
      <div className="mt-3">{children}</div>
    </section>
  );
}

export function Fact({ label, children }) {
  return (
    <div>
      <dt className="label">{label}</dt>
      <dd className="mt-0.5 text-lg font-bold text-navy-900">{children}</dd>
    </div>
  );
}

const NOTICE_ICONS = { info: Info, caution: TriangleAlert, danger: TriangleAlert, ok: Info };

export function Notice({ tone = 'info', children, className = '' }) {
  const Icon = NOTICE_ICONS[tone] ?? Info;
  return (
    <div className={`notice ${tone === 'info' ? '' : `notice-${tone}`} ${className}`}>
      <Icon size={20} aria-hidden="true" className="mt-0.5 shrink-0" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/** Says that a page shows the copy saved on this device, and how old it is. */
export function SavedCopy({ at, className = '' }) {
  if (!at) return null;
  return (
    <Notice tone="caution" className={className}>
      <p>
        {rich(
          'OMSU-GUIDE could not be reached just now, so this is the copy saved on this device on {date}. It may be out of date. <a>See saved pages</a>',
          {
            a: (text) => (
              <Link to="/saved" className="no-print font-bold underline">
                {text}
              </Link>
            ),
          },
          { date: formatDateTime(at) },
        )}
      </p>
    </Notice>
  );
}

/** Location, hours, email and phone of an office or department; rows without a value are left out. */
export function ContactDetails({ location, hours, email, phone, className = '' }) {
  const rows = [
    location && { label: t('Location'), value: location },
    hours && { label: t('Office hours'), value: hours },
    email && {
      label: t('Email'),
      value: (
        <a className="link break-all" href={`mailto:${email}`}>
          {email}
        </a>
      ),
    },
    phone && {
      label: t('Phone'),
      value: (
        <a className="link" href={`tel:${phone.replace(/[^\d+]/g, '')}`}>
          {phone}
        </a>
      ),
    },
  ].filter(Boolean);
  if (rows.length === 0) return null;
  return (
    <dl className={`space-y-2.5 text-sm ${className}`}>
      {rows.map((row) => (
        <div key={row.label}>
          <dt className="label">{row.label}</dt>
          <dd className="whitespace-pre-line">{row.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function ReportLink({ type = 'page', id, label, className = '' }) {
  const { pathname, search } = useLocation();
  const params = new URLSearchParams({ type });
  if (id) params.set('id', id);
  if (label) params.set('label', label);
  params.set('from', `${pathname}${search}`);
  return (
    <Link to={`/feedback?${params}`} className={`link no-print text-sm ${className}`}>
      {t('Report a mistake on this page')}
    </Link>
  );
}

/** Opens or downloads a verified public document through a short-lived link. */
export function DocumentLink({ document }) {
  const [state, setState] = useState({ busy: false, error: null });

  async function open(download) {
    setState({ busy: true, error: null });
    // Open the tab during the click so browsers do not block it, then point it at the file.
    const tab = download ? null : window.open('about:blank', '_blank');
    try {
      const { data } = await apiRequest(`/documents/${document.id}/download`, {
        params: download ? { download: 'true' } : undefined,
      });
      if (tab) {
        tab.opener = null;
        tab.location.href = data.url;
      } else {
        window.location.href = data.url;
      }
      setState({ busy: false, error: null });
    } catch (error) {
      tab?.close();
      setState({ busy: false, error: error.message });
    }
  }

  const details = [t(DOCUMENT_TYPES[document.document_type] ?? ''), formatFileSize(document.file_size), document.mime_type === 'application/pdf' ? 'PDF' : null]
    .filter(Boolean)
    .join(', ');

  return (
    <div>
      <p className="font-bold text-navy-900">{document.title}</p>
      {details && <p className="text-sm text-muted">{details}</p>}
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" className="btn btn-quiet btn-sm" onClick={() => open(false)} disabled={state.busy}>
          <FileText size={16} aria-hidden="true" /> {t('Open')}
        </button>
        <button type="button" className="btn btn-quiet btn-sm" onClick={() => open(true)} disabled={state.busy}>
          <Download size={16} aria-hidden="true" /> {t('Download')}
        </button>
      </div>
      {state.error && (
        <p role="alert" className="field-error">
          {state.error}
        </p>
      )}
    </div>
  );
}

export function Pagination({ meta, onPage }) {
  if (!meta || meta.total_pages <= 1) return null;
  return (
    <nav aria-label={t('Pages')} className="mt-8 flex items-center justify-between gap-4">
      <button type="button" className="btn btn-quiet btn-sm" disabled={meta.page <= 1} onClick={() => onPage(meta.page - 1)}>
        <ChevronLeft size={16} aria-hidden="true" /> {t('Previous')}
      </button>
      <p className="text-sm text-muted">
        {t('Page {page} of {total}', { page: meta.page, total: meta.total_pages })}
      </p>
      <button
        type="button"
        className="btn btn-quiet btn-sm"
        disabled={meta.page >= meta.total_pages}
        onClick={() => onPage(meta.page + 1)}
      >
        {t('Next')} <ChevronRight size={16} aria-hidden="true" />
      </button>
    </nav>
  );
}
