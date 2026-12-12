import { useNavigate } from 'react-router';
import { t } from '../lib/i18n.js';

export function SearchForm({ tone = 'light', size = 'md', defaultValue = '', autoFocus = false, className = '', inputId = 'site-search' }) {
  const navigate = useNavigate();
  const large = size === 'lg';

  function submit(event) {
    event.preventDefault();
    const q = String(new FormData(event.currentTarget).get('q') ?? '').trim();
    navigate(q ? `/search?q=${encodeURIComponent(q)}` : '/search');
  }

  return (
    <form role="search" onSubmit={submit} className={`flex gap-2 ${className}`}>
      <label htmlFor={inputId} className="sr-only">
        {t('Search OMSU-GUIDE')}
      </label>
      <input
        id={inputId}
        name="q"
        type="search"
        defaultValue={defaultValue}
        // Only the search page asks for focus, where typing is the next step.
        autoFocus={autoFocus}
        autoComplete="off"
        enterKeyHint="search"
        placeholder={t('Search programs, subjects or careers')}
        className={`field ${large ? 'min-h-[3.25rem] text-lg' : ''}`}
      />
      <button type="submit" className={`btn ${tone === 'navy' ? 'btn-royal' : ''} ${large ? 'min-h-[3.25rem] px-5 text-lg' : ''}`}>
        {t('Search')}
      </button>
    </form>
  );
}
