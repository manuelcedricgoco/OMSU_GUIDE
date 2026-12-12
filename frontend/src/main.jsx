import '@fontsource-variable/atkinson-hyperlegible-next';
import '@fontsource-variable/literata/wght.css';
import './styles.css';
import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router/dom';
import { startLanguage } from './lib/i18n.js';
import { reloadAfterUpdates, startSavingPages } from './lib/offline.js';
import { queryClient } from './lib/queryClient.js';
import { createRouter } from './router.jsx';

reloadAfterUpdates();
startSavingPages(queryClient);

async function start() {
  // First, so the page never appears in one language and then changes to the other.
  await startLanguage();
  const router = createRouter();
  createRoot(document.getElementById('root')).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </StrictMode>,
  );
}

start();
