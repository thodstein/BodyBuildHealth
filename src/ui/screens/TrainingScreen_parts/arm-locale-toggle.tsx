/**
 * arm-locale-toggle.tsx — переключатель языка ARM-модуля: RU / EN / ES.
 *
 * ES — третий язык ARM (испанский, P2-5): словари `src/data/arm-i18n/es/*`.
 * Выбор хранится в `he_arm_lang_v1` и действует на весь ARM-модуль (конструктор,
 * диагностика, библиотека, биомеханика, клуб); глобальный язык приложения
 * (Профиль → Язык) по-прежнему RU/EN и сбрасывает ARM-переопределение.
 * Тап-таргеты ≥ 44px, aria-pressed, токены темы, без сетевых вызовов.
 */
import React from 'react';
import { setArmLang, useArmLang, type ArmLang } from '../../../data/arm-i18n';

const LANGS: ReadonlyArray<{ id: ArmLang; short: string; name: string }> = [
  { id: 'ru', short: 'RU', name: 'Русский' },
  { id: 'en', short: 'EN', name: 'English' },
  { id: 'es', short: 'ES', name: 'Español' },
];

const BTN: React.CSSProperties = {
  minHeight: 44,
  minWidth: 44,
  padding: '6px 10px',
  borderRadius: 10,
  borderWidth: 1,
  borderStyle: 'solid',
  borderColor: 'var(--border-subtle, rgba(255,255,255,0.14))',
  background: 'var(--surface-2, rgba(255,255,255,0.05))',
  color: 'var(--text-muted, #94a3b8)',
  fontSize: 11,
  fontWeight: 800,
  cursor: 'pointer',
};

const BTN_ON: React.CSSProperties = {
  ...BTN,
  borderColor: 'var(--accent, #00e68a)',
  color: 'var(--accent, #00e68a)',
  background: 'var(--accent-soft, rgba(0,230,138,0.12))',
};

const GROUP_LABEL: Record<ArmLang, string> = {
  ru: 'Язык ARM-разделов',
  en: 'ARM sections language',
  es: 'Idioma de las secciones ARM',
};

const SWITCH_LABEL: Record<ArmLang, (name: string) => string> = {
  ru: (name) => `Переключить язык ARM на ${name}`,
  en: (name) => `Switch ARM language to ${name}`,
  es: (name) => `Cambiar el idioma ARM a ${name}`,
};

export const ArmLangToggle: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const lang = useArmLang();
  return (
    <div
      data-arm="arm-lang-toggle"
      role="group"
      aria-label={GROUP_LABEL[lang]}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 4,
        flexWrap: 'wrap',
        justifyContent: compact ? 'flex-end' : 'flex-start',
      }}
    >
      {LANGS.map((l) => (
        <button
          key={l.id}
          type="button"
          data-arm={`arm-lang-${l.id}`}
          aria-pressed={lang === l.id}
          aria-label={SWITCH_LABEL[lang](l.name)}
          title={l.name}
          onClick={() => setArmLang(l.id)}
          style={lang === l.id ? BTN_ON : BTN}
        >
          {l.short}
        </button>
      ))}
    </div>
  );
};

export default ArmLangToggle;
