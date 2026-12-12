import { Outlet } from 'react-router';
import { t } from '../lib/i18n.js';
import { useOnline } from '../lib/offline.js';
import { useSlowServer } from '../lib/wakeUp.js';
import { ConfirmProvider } from './Confirm.jsx';

/** Shown while a request to the API has been waiting for a while, as when the server was asleep. */
export function WakingUp() {
  const slow = useSlowServer();
  const online = useOnline();
  // Offline, the offline notice explains it instead.
  if (!slow || !online) return null;
  return (
    <div className="no-print bg-sky-100 text-navy-900" role="status">
      <p className="page py-2 text-sm">
        <strong>{t('The server is waking up.')}</strong>{' '}
        {t('After a quiet time it takes up to a minute to start. Please keep this page open.')}
      </p>
    </div>
  );
}

/** Around every page, public and staff. */
export function Root() {
  return (
    <ConfirmProvider>
      <WakingUp />
      <Outlet />
    </ConfirmProvider>
  );
}
