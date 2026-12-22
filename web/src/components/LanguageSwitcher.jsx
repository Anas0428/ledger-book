import { useTranslation } from 'react-i18next';
import { Languages } from 'lucide-react';
import { SUPPORTED_LANGUAGES, currentLanguage, changeLanguage } from '../i18n/index.js';

export default function LanguageSwitcher({ compact = false, className = '' }) {
  const { t, i18n } = useTranslation();
  const language = currentLanguage();

  async function handleChange(event) {
    await changeLanguage(event.target.value);
  }

  return (
    <label className={`language-switcher ${compact ? 'compact' : ''} ${className}`.trim()} title={t('common.language')}>
      <Languages size={16} aria-hidden="true" />
      <span className="sr-only">{t('common.language')}</span>
      <select
        value={language}
        onChange={handleChange}
        aria-label={t('common.language')}
        data-i18n-ignore="true"
      >
        {SUPPORTED_LANGUAGES.map((item) => (
          <option key={item.code} value={item.code}>
            {i18n.language === 'ur' ? item.nativeLabel : item.label}
          </option>
        ))}
      </select>
    </label>
  );
}
