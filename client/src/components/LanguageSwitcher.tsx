import { useI18n } from '../lib/i18n';
export default function LanguageSwitcher() {
  const { ts, language, setLanguage, languageOptions } = useI18n();
  return (
    <select
      className="language"
      aria-label={ts('Language')}
      value={language}
      onChange={(e) => setLanguage(e.target.value as typeof language)}
    >
      {languageOptions.map((o) => (
        <option value={o.value} key={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}
