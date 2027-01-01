/**
 * AppearanceSetupCard.tsx — тема и акцент APK (Lumen Ledger v2, A-21/A-04).
 * ТОЛЬКО native (монтируется в ProfileSettingsTab §4.4 за isNativeApp()-гейтом).
 * Telegram/web этот компонент не импортируют.
 *
 * Вёрстка — на kit-классах и v2-токенах (--bg/--surface-1/--ink/--accent):
 * ноль inline-стилей, hex и эмодзи. В светлой теме доступен только светлый
 * AA-акцент: палитра и «Системный» скрыты (A-04).
 */

import React, { useState } from 'react';
import { Icon, LxBadge, LxButton } from '../kit';
import { haptics, initNativeChrome } from '../../core/native-bridge';
import { getLocale } from '../../data/interactions-labels';
import {
  getApkTheme,
  setApkTheme,
  getApkAccent,
  setApkAccent,
  applySystemAccentFromDevice,
  themeMetaColor,
  APK_ACCENTS,
  type ApkTheme,
  type ApkAccent,
} from './appearance';

type ThemeIcon = 'moon' | 'sun';

const THEMES_RU: { id: ApkTheme; label: string; hint: string; icon?: ThemeIcon }[] = [
  { id: '', label: 'Тёмная', hint: 'графит', icon: 'moon' },
  { id: 'amoled', label: 'AMOLED', hint: 'чистый чёрный' },
  { id: 'light', label: 'Светлая', hint: 'фарфор', icon: 'sun' },
];

const THEMES_EN: { id: ApkTheme; label: string; hint: string; icon?: ThemeIcon }[] = [
  { id: '', label: 'Dark', hint: 'graphite', icon: 'moon' },
  { id: 'amoled', label: 'AMOLED', hint: 'pure black' },
  { id: 'light', label: 'Light', hint: 'porcelain', icon: 'sun' },
];

const ACCENT_EN: Record<string, string> = {
  '': 'Lime',
  mint: 'Mint',
  sky: 'Sky',
  violet: 'Violet',
  amber: 'Amber',
  system: 'System',
};

function strings() {
  if (getLocale() === 'en') {
    return {
      themes: THEMES_EN,
      cardLabel: 'APK appearance',
      title: 'Appearance',
      sub: 'Theme & accent · applied instantly',
      themeSection: 'Theme',
      themeGroup: 'Theme',
      accentSection: 'Accent',
      accentGroup: 'Accent',
      systemTitle: 'Wallpaper color (Android 12+)',
      sysOk: 'System accent applied',
      sysFail: 'System unavailable — Android 12+ with Material You needed. Kept previous accent',
      sysErr: 'Could not read system palette',
      systemChip: 'System',
      lightAccentLabel: 'Green',
      lightAccentNote: 'Light theme uses the high-contrast green (AA)',
      previewTitle: 'Preview',
      previewButton: 'Button',
      previewChip: 'Chip',
      previewSample: '12 480',
      previewLine: 'Light, glass and rulers of Lumen Ledger',
    };
  }
  return {
    themes: THEMES_RU,
    cardLabel: 'Оформление APK',
    title: 'Оформление',
    sub: 'Тема и акцент · применяются мгновенно',
    themeSection: 'Тема',
    themeGroup: 'Тема',
    accentSection: 'Акцент',
    accentGroup: 'Акцент',
    systemTitle: 'Цвет из обоев (Android 12+)',
    sysOk: 'Системный акцент применён',
    sysFail: 'Система недоступна — нужен Android 12+ с Material You. Остался прежний акцент',
    sysErr: 'Не получилось прочитать палитру системы',
    systemChip: 'Системный',
    lightAccentLabel: 'Зелёный',
    lightAccentNote: 'В светлой теме — контрастный зелёный (AA)',
    previewTitle: 'Предпросмотр',
    previewButton: 'Кнопка',
    previewChip: 'Чип',
    previewSample: '12 480',
    previewLine: 'Свет, стекло и линейки Lumen Ledger',
  };
}

function accentLabel(id: ApkAccent, fallback: string): string {
  try {
    if (getLocale() !== 'en') return fallback;
  } catch {
    return fallback;
  }
  return ACCENT_EN[id] ?? fallback;
}

export const AppearanceSetupCard: React.FC = () => {
  const [theme, setTheme] = useState<ApkTheme>(() => getApkTheme());
  const [accent, setAccent] = useState<ApkAccent>(() => getApkAccent());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const T = strings();
  const lightTheme = theme === 'light';
  // A-04: в светлой теме — только контрастный зелёный; палитра и «Системный»
  // на светлом фоне не добирают AA (< 3:1), поэтому не предлагаются.
  const visibleAccents = lightTheme ? APK_ACCENTS.filter((a) => a.id === '') : APK_ACCENTS;
  const accentActive = (id: ApkAccent) => (lightTheme ? id === '' : accent === id);

  const tap = () => {
    try {
      void haptics('light');
    } catch {
      /* ignore */
    }
  };

  const pickTheme = (t: ApkTheme) => {
    tap();
    setTheme(t);
    setMsg(null);
    try {
      // setApkTheme → applyApkTheme пересинхронизирует акцент: в light
      // инлайн системной палитры снимается, действует табличный AA-зелёный.
      setApkTheme(t);
    } catch {
      /* ignore */
    }
    // Нативный chrome следует за темой: цвет = --bg (themeMetaColor),
    // светлая — тёмные иконки баров (SystemBars LIGHT), тёмные/amoled — DARK.
    try {
      void initNativeChrome(themeMetaColor(t), t === 'light' ? 'light' : 'dark');
    } catch {
      /* ignore */
    }
  };

  const pickAccent = (a: ApkAccent) => {
    tap();
    if (a === 'system') {
      void pickSystem();
      return;
    }
    const next: ApkAccent = lightTheme ? '' : a;
    setAccent(next);
    setMsg(null);
    try {
      setApkAccent(next);
    } catch {
      /* ignore */
    }
  };

  const pickSystem = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const ok = await applySystemAccentFromDevice();
      if (ok) {
        setAccent('system');
        setMsg(T.sysOk);
      } else {
        setMsg(T.sysFail);
      }
    } catch {
      setMsg(T.sysErr);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="lx-hub-card" aria-label={T.cardLabel} data-testid="appearance-setup-card">
      <div className="lx-hub-card__top">
        <span className="lx-hub-card__icon" aria-hidden="true">
          <Icon name="sliders" size={20} />
        </span>
        <div>
          <div className="lx-hub-card__overline">{T.cardLabel}</div>
          <h3 className="lx-hub-card__title">{T.title}</h3>
        </div>
      </div>
      <div className="lx-hub-card__hint">{T.sub}</div>

      <div className="lx-overline">{T.themeSection}</div>
      <div className="native-feature-actions" role="radiogroup" aria-label={T.themeGroup}>
        {T.themes.map((t) => (
          <LxButton
            key={t.id || 'dark'}
            role="radio"
            aria-checked={theme === t.id}
            variant={theme === t.id ? 'primary' : 'default'}
            size="sm"
            icon={t.icon}
            onClick={() => pickTheme(t.id)}
            title={t.hint}
          >
            {t.label}
          </LxButton>
        ))}
      </div>

      <div className="lx-overline">{T.accentSection}</div>
      <div className="native-feature-actions" role="radiogroup" aria-label={T.accentGroup}>
        {visibleAccents.map((a) => (
          <LxButton
            key={a.id || 'lime'}
            role="radio"
            aria-checked={accentActive(a.id)}
            variant={accentActive(a.id) ? 'primary' : 'default'}
            size="sm"
            icon={a.id === 'system' ? 'phone' : undefined}
            onClick={() => pickAccent(a.id)}
            disabled={busy}
            title={a.id === 'system' ? T.systemTitle : accentLabel(a.id, a.label)}
          >
            {a.id === 'system'
              ? T.systemChip
              : lightTheme && a.id === ''
                ? T.lightAccentLabel
                : accentLabel(a.id, a.label)}
          </LxButton>
        ))}
      </div>
      {lightTheme && <div className="lx-hub-card__hint">{T.lightAccentNote}</div>}
      {msg && (
        <div className="lx-hub-card__reading" role="status">
          {msg}
        </div>
      )}

      <div className="lx-overline">{T.previewTitle}</div>
      <div className="lx-hub-card" aria-hidden="true" data-testid="appearance-preview">
        <div className="lx-hub-card__top">
          <span className="lx-hub-card__icon">
            <Icon name="sun" size={18} />
          </span>
          <span className="lx-display lx-num">{T.previewSample}</span>
        </div>
        <div className="lx-hub-card__reading">{T.previewLine}</div>
        <div className="native-feature-actions">
          <span className="lx-btn lx-btn--primary lx-btn--sm">{T.previewButton}</span>
          <LxBadge tone="accent">{T.previewChip}</LxBadge>
        </div>
      </div>
    </section>
  );
};
