import { Ask } from '../components/Ask.jsx';
import { PageHeader } from '../components/Bits.jsx';
import { useTitle } from '../lib/hooks.js';
import { t } from '../lib/i18n.js';

export default function AskPage() {
  useTitle(t('Ask a question'));
  return (
    <div className="page">
      <PageHeader title={t('Ask a question')} />
      <Ask className="mt-5 max-w-3xl" />
    </div>
  );
}
