import { useI18n } from '../lib/i18n';

function LanguageSwitcher() {
  const { language, setLanguage, languageOptions, ts } = useI18n();

  return (
    <div
      style={{
        position: 'fixed',
        top: 14,
        right: 16,
        zIndex: 1200,
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        border: '1px solid #d4ded7',
        borderRadius: 12,
        background: 'rgba(250, 253, 251, 0.92)',
        boxShadow: '0 8px 18px rgba(92, 108, 131, 0.12)',
        padding: '6px 10px',
        backdropFilter: 'blur(6px)',
      }}
    >
      <span style={{ fontSize: 12, fontWeight: 700, color: '#567268' }}>
        {ts('Language')}
      </span>
      <select
        value={language}
        onChange={(event) => setLanguage(event.target.value as typeof language)}
        style={{
          border: '1px solid #cad8cf',
          borderRadius: 8,
          background: '#f7fbf7',
          color: '#4d665b',
          fontSize: 12,
          fontWeight: 600,
          padding: '5px 8px',
          fontFamily: 'inherit',
        }}
        aria-label={ts('Language')}
      >
        {languageOptions.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}

export default LanguageSwitcher;

