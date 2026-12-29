/**
 * BiomechanicsArmPanelShared.tsx — общие UI-примитивы вкладок «Армрестлинг» и
 * «Армлифтинг» в «Биомеханика-лаборатории» (BiomechanicsLabHub).
 *
 * Токены темы (`var(--accent|surface|text|border-subtle)`), тап-таргеты >=44px,
 * aria-атрибуты, без внешних URL, без анимаций (prefers-reduced-motion отключать
 * нечего) и без сетевых вызовов — разделы работают офлайн.
 */
import React from 'react';
import { armLocalize, useArmLang } from '../../../data/arm-i18n';

export const ARM_BTN: React.CSSProperties = {
  minHeight: 44,
  minWidth: 44,
  padding: '8px 12px',
  borderRadius: 10,
  borderWidth: 1,
  borderStyle: 'solid',
  borderColor: 'var(--border-subtle, rgba(255,255,255,0.12))',
  background: 'var(--surface-2, rgba(255,255,255,0.06))',
  color: 'var(--text, #f8fafc)',
  fontSize: 12,
  fontWeight: 700,
  cursor: 'pointer',
  textAlign: 'left',
};

export const ARM_BTN_ON: React.CSSProperties = {
  ...ARM_BTN,
  borderColor: 'var(--accent, #00e68a)',
  color: 'var(--accent, #00e68a)',
};

export const ARM_CARD: React.CSSProperties = {
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.1))',
  background: 'var(--surface-1, rgba(255,255,255,0.04))',
  borderRadius: 14,
  padding: 12,
  marginBottom: 10,
};

export const ARM_H: React.CSSProperties = {
  fontSize: 13,
  fontWeight: 800,
  color: 'var(--accent, #00e68a)',
  margin: '0 0 6px',
};

export const ARM_SMALL: React.CSSProperties = {
  fontSize: 11,
  color: 'var(--text-muted, #94a3b8)',
  lineHeight: 1.45,
};

export const ARM_ROW: React.CSSProperties = {
  display: 'flex',
  gap: 6,
  flexWrap: 'wrap',
  alignItems: 'center',
};

export const ARM_INPUT: React.CSSProperties = {
  minHeight: 44,
  width: '100%',
  boxSizing: 'border-box',
  padding: '6px 10px',
  borderRadius: 10,
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.14))',
  background: 'var(--surface-2, rgba(255,255,255,0.05))',
  color: 'var(--text, #f8fafc)',
  fontSize: 12,
};

export const ARM_TAG: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  padding: '2px 8px',
  borderRadius: 999,
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.14))',
  background: 'var(--surface-2, rgba(255,255,255,0.05))',
  color: 'var(--text-muted, #94a3b8)',
  fontSize: 10,
  fontWeight: 700,
  lineHeight: 1.5,
};

export const ArmPanelHeader: React.FC<{
  kicker: string;
  title: string;
  subtitle: string;
  chips: string[];
}> = ({ kicker, title, subtitle, chips }) => {
  const lang = useArmLang();
  return (
    <div style={{ ...ARM_CARD, padding: '12px 14px' }}>
      <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: 0.6, color: 'var(--text-muted, #94a3b8)' }}>
        {kicker}
      </div>
      <h3 style={{ fontSize: 17, fontWeight: 900, color: 'var(--text, #f8fafc)', margin: '2px 0 4px' }}>{title}</h3>
      <div style={ARM_SMALL}>{subtitle}</div>
      <div
        style={{ ...ARM_ROW, marginTop: 8 }}
        role="group"
        aria-label={armLocalize(lang, 'Особенности раздела', 'Section features')}
      >
        {chips.map((chip) => (
          <span key={chip} style={ARM_TAG}>
            {chip}
          </span>
        ))}
      </div>
    </div>
  );
};

export const ArmMetricBox: React.FC<{ label: string; value: string; testId?: string }> = ({ label, value, testId }) => (
  <div
    style={{ background: 'var(--surface-2, rgba(255,255,255,0.04))', borderRadius: 8, padding: '6px 8px' }}
    data-testid={testId}
  >
    <div style={{ fontSize: 10, color: 'var(--text-muted, #94a3b8)' }}>{label}</div>
    <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text, #f8fafc)' }}>{value}</div>
  </div>
);

export const ArmNumField: React.FC<{
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  testId?: string;
  ariaLabel?: string;
  step?: string;
}> = ({ label, value, onChange, placeholder, testId, ariaLabel, step }) => (
  <label
    style={{
      display: 'flex',
      flexDirection: 'column',
      gap: 4,
      minWidth: 96,
      flex: '1 1 96px',
      fontSize: 11,
      color: 'var(--text-muted, #94a3b8)',
    }}
  >
    <span>{label}</span>
    <input
      type="number"
      inputMode="decimal"
      step={step ?? 'any'}
      min={0}
      value={value}
      placeholder={placeholder}
      aria-label={ariaLabel ?? label}
      data-testid={testId}
      onChange={(e) => onChange(e.target.value)}
      style={ARM_INPUT}
    />
  </label>
);

export const ArmBulletList: React.FC<{ items: string[]; mark: string; color?: string }> = ({ items, mark, color }) => (
  <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
    {items.map((item, i) => (
      <div key={`${i}-${item}`} style={{ ...ARM_SMALL, color: color ?? ARM_SMALL.color }}>
        <span aria-hidden="true">{mark}</span> {item}
      </div>
    ))}
  </div>
);
