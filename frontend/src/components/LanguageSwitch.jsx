import { Languages } from 'lucide-react';
import { useConfirm } from '../lib/confirm.js';
import { LANGUAGES, setLanguage, t, useLanguage } from '../lib/i18n.js';

/** Shows the whole site in the other language. Its label is in that language, for people who cannot read this one. */
export function LanguageSwitch({ className = '' }) {
  const other = useLanguage() === 'en' ? 'fil' : 'en';
  const confirm = useConfirm();

  async function change() {
    try {
      await setLanguage(other);
    } catch {
      // The words are downloaded the first time someone picks the language.
      const again = await confirm({
        title: t('Tagalog is not available right now'),
        message: t('Check your internet connection, then try again.'),
        confirmLabel: t('Try again'),
      });
      if (again) change();
    }
  }

  return (
    <button type="button" lang={other} className={`inline-flex cursor-pointer items-center gap-1.5 ${className}`} onClick={change}>
      <Languages size={17} aria-hidden="true" className="shrink-0" /> {LANGUAGES[other]}
    </button>
  );
}
