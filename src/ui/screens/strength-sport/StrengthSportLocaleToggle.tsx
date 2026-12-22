import React from 'react';
import { useLocale, setLocale } from '../../../data/interactions-labels';

const BTN: React.CSSProperties = {
  minHeight: 44,
  minWidth: 44,
  padding: '8px 10px',
  borderRadius: 10,
  borderWidth: 1,
  borderStyle: 'solid',
  borderColor: 'var(--ss-border, rgba(255,255,255,0.14))',
  background: 'transparent',
  color: 'var(--ss-text, inherit)',
  fontSize: 12,
  fontWeight: 800,
  cursor: 'pointer',
};

const BTN_ACTIVE: React.CSSProperties = {
  background: 'var(--ss-accent-bg, rgba(0,230,138,0.16))',
  borderColor: 'var(--ss-accent-border, rgba(0,230,138,0.6))',
};

/** F-15: переключатель языка RU/EN для силового планировщика (общий locale-store). */
export const StrengthSportLocaleToggle: React.FC = () => {
  const locale = useLocale();
  return (
    <div
      data-ss="ss-locale-toggle"
      role="group"
      aria-label={locale === 'en' ? 'Strength planner interface language' : 'Язык интерфейса силового планировщика'}
      style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
    >
      <button
        type="button"
        data-ss="ss-locale-ru"
        aria-label={locale === 'en' ? 'Switch interface to Russian' : 'Переключить интерфейс на русский'}
        aria-pressed={locale === 'ru'}
        onClick={() => setLocale('ru')}
        style={{ ...BTN, ...(locale === 'ru' ? BTN_ACTIVE : {}) }}
      >
        RU
      </button>
      <button
        type="button"
        data-ss="ss-locale-en"
        aria-label={locale === 'en' ? 'Switch interface to English' : 'Переключить интерфейс на английский'}
        aria-pressed={locale === 'en'}
        onClick={() => setLocale('en')}
        style={{ ...BTN, ...(locale === 'en' ? BTN_ACTIVE : {}) }}
      >
        EN
      </button>
    </div>
  );
};
