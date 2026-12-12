import { Link } from 'react-router';
import { t } from '../lib/i18n.js';

export function Loading({ label = t('Loading'), tone = 'light', className = '' }) {
  return (
    <div role="status" className={`flex items-center gap-3 py-12 ${tone === 'navy' ? 'text-sky-100' : 'text-muted'} ${className}`}>
      <span className="loading-bars" aria-hidden="true">
        <span />
        <span />
        <span />
        <span />
      </span>
      <span>{label}…</span>
    </div>
  );
}

/** While the first page's code downloads. */
export function PageLoading() {
  return <Loading className="page" />;
}

function defaultTitle(error) {
  if (error?.status === 404) return t('Not found');
  if (error?.status === 0) return t('You seem to be offline');
  if (error?.status === 429) return t('Please wait a moment');
  return t('This could not be loaded');
}

export function ErrorState({ error, onRetry, title, tone = 'light', children }) {
  const notFound = error?.status === 404;
  return (
    <div role="alert" className="py-10">
      <h2 className={`text-2xl ${tone === 'navy' ? 'text-white' : ''}`}>{title ?? defaultTitle(error)}</h2>
      <p className="mt-2 max-w-prose">{error?.message}</p>
      {children}
      <div className="mt-5 flex flex-wrap gap-3">
        {!notFound && onRetry && (
          <button type="button" className={tone === 'navy' ? 'btn btn-royal' : 'btn'} onClick={() => onRetry()}>
            {t('Try again')}
          </button>
        )}
        {/* Offline, the pages opened before are what can still be read. */}
        {error?.status === 0 ? (
          <Link to="/saved" className="btn btn-quiet">
            {t('See saved pages')}
          </Link>
        ) : (
          <Link to="/" className="btn btn-quiet">
            {t('Go to the home page')}
          </Link>
        )}
      </div>
    </div>
  );
}

export function EmptyState({ title, children, action }) {
  return (
    <div className="py-12">
      <h2 className="text-2xl">{title}</h2>
      {children && <div className="mt-2 max-w-prose text-muted">{children}</div>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

/** Loading and error states for a useApi() result; renders children(data, meta) once loaded. */
export function Async({ result, label, notFoundTitle, children }) {
  if (result.isPending) return <Loading label={label} />;
  // A failed background refresh keeps showing what was already loaded.
  if (result.isError && result.data === undefined) {
    return (
      <ErrorState
        error={result.error}
        onRetry={result.refetch}
        title={result.error?.status === 404 ? notFoundTitle : undefined}
      />
    );
  }
  return children(result.data, result.meta);
}
