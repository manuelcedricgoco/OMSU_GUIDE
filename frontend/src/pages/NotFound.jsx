import { Link } from 'react-router';
import { SearchForm } from '../components/SearchForm.jsx';
import { useTitle } from '../lib/hooks.js';
import { t } from '../lib/i18n.js';

export default function NotFound() {
  useTitle(t('Page not found'));
  return (
    <div className="page py-16">
      <h1 className="page-title">{t('Page not found')}</h1>
      <p className="mt-3 max-w-prose text-lg">
        {t('The page you are looking for does not exist or has moved. Search for it, or start from the list of programs.')}
      </p>
      <SearchForm className="mt-6 max-w-xl" inputId="not-found-search" />
      <p className="mt-6">
        <Link to="/programs" className="link font-bold">
          {t('See all programs')}
        </Link>
      </p>
    </div>
  );
}
