import { Outlet } from 'react-router';
import { SessionProvider } from './SessionProvider.jsx';

/** Everything under /staff shares one sign-in session. */
export default function StaffRoot() {
  return (
    <SessionProvider>
      <Outlet />
    </SessionProvider>
  );
}
