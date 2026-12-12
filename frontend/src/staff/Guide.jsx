import { Printer } from 'lucide-react';
import { Markdown } from '../components/Markdown.jsx';
import { useTitle } from '../lib/hooks.js';
import { t, useLanguage } from '../lib/i18n.js';
import english from './guide/en.md?raw';
import tagalog from './guide/fil.md?raw';
import { StaffHeader } from './ui.jsx';

const GUIDES = { en: english, fil: tagalog };

/** How to use the staff portal, for every role, in the language the portal is shown in. */
export default function Guide() {
  useTitle(t('Staff guide'));
  const language = useLanguage();
  return (
    <>
      <StaffHeader
        title={t('Staff guide')}
        actions={
          <button type="button" className="btn btn-quiet no-print" onClick={() => window.print()}>
            <Printer size={18} aria-hidden="true" /> {t('Print or save as PDF')}
          </button>
        }
      />
      <Markdown text={GUIDES[language] ?? english} links headings className="staff-guide max-w-prose" />
    </>
  );
}
