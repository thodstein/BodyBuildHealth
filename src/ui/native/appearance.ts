/**
 * appearance.ts — тема оформления APK (dark / amoled / light).
 * ТОЛЬКО native: вне Capacitor WebView все функции — no-op.
 * Telegram Mini App и web не затрагиваются (атрибут data-apk-theme
 * читается исключительно селекторами `html.app-native[...]`).
 *
 * Ключ: he_apk_theme_v1. Дефолт — системная тёмная ('' = без атрибута).
 */

import { isCapacitorNative } from '../../core/app-platform';

export type ApkTheme = '' | 'amoled' | 'light';

/** Акцент: '' = фирменный лайм (дефолт). Слой var-изирован (§58–59). */
export type ApkAccent = '' | 'mint' | 'sky' | 'violet' | 'amber' | 'system';

export const APK_ACCENTS: { id: ApkAccent; label: string; swatch: string }[] = [
  { id: '', label: 'Лайм', swatch: '#c9f73a' },
  { id: 'mint', label: 'Минт', swatch: '#00e68a' },
  { id: 'sky', label: 'Небо', swatch: '#38bdf8' },
  { id: 'violet', label: 'Фиолет', swatch: '#a78bfa' },
  { id: 'amber', label: 'Янтарь', swatch: '#fbbf24' },
  { id: 'system', label: 'Системный', swatch: '#94a3b8' },
];

const KEY = 'he_apk_theme_v1';
const ACCENT_KEY = 'he_apk_accent_v1';
/** Последний удачный системный акцент (для boot-применения без опроса ОС). */
const SYSTEM_HEX_KEY = 'he_apk_system_hex_v1';

function readStored(): ApkTheme {
  try {
    const v = localStorage.getItem(KEY);
    if (v === 'amoled' || v === 'light') return v;
  } catch {
    /* ignore */
  }
  return '';
}

/** Текущая тема APK (в TG/web всегда '' — дефолт без визуального эффекта). */
export function getApkTheme(): ApkTheme {
  try {
    return readStored();
  } catch {
    return '';
  }
}

/** Светлая тема APK: единственный AA-акцент на #f3f1ec (5.71:1). */
export const LIGHT_ACCENT = '#366b00';

/**
 * theme-color для chrome recent-apps/task switcher: 1-в-1 с --bg темы
 * (v2 Lumen Ledger: dark #0b0d11, amoled #000000, light #f3f1ec).
 */
export function themeMetaColor(theme: ApkTheme): string {
  if (theme === 'light') return '#f3f1ec';
  if (theme === 'amoled') return '#000000';
  return '#0b0d11';
}

/** Текущая тема APK: живой data-apk-theme важнее персиста (boot/смена темы). */
function currentApkTheme(): ApkTheme {
  try {
    const attr = document.documentElement.getAttribute('data-apk-theme');
    if (attr === 'light' || attr === 'amoled') return attr;
  } catch {
    /* ignore */
  }
  return readStored();
}

/**
 * Применить тему: ставит/снимает data-apk-theme на <html> + красит
 * theme-color под фон (recent-apps не спорит с приложением) и
 * пересинхронизирует акцент (в light инлайн системного акцента снимается).
 * Вне native — no-op для DOM (возвращает персист).
 */
export function applyApkTheme(theme?: ApkTheme): ApkTheme {
  const next = theme === undefined ? readStored() : theme;
  try {
    if (!isCapacitorNative()) return next;
    const root = document.documentElement;
    if (next) root.setAttribute('data-apk-theme', next);
    else root.removeAttribute('data-apk-theme');
    try {
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute('content', themeMetaColor(next));
    } catch {
      /* ignore */
    }
    applyApkAccent();
  } catch {
    /* non-DOM окружение (тесты) */
  }
  return next;
}

/** Сохранить выбор пользователя и применить сразу. Вне native — только персист. */
export function setApkTheme(theme: ApkTheme): ApkTheme {
  try {
    if (theme) localStorage.setItem(KEY, theme);
    else localStorage.removeItem(KEY);
  } catch {
    /* quota/SSR — применяем без персиста */
  }
  return applyApkTheme(theme);
}

/**
 * Вызывать один раз на старте (main.tsx) до первого рендера.
 * В Telegram/web — мгновенный no-op, вёрстка Mini App 1-в-1.
 */
export function initApkAppearance(): ApkTheme {
  try {
    // Boot-override из index.html отработал до paint — снимаем, дальше
    // рулят живые data-apk-*. Иначе переживший атрибут спорил бы со сменой темы.
    try {
      document.documentElement.removeAttribute('data-boot-theme');
      document.documentElement.style.removeProperty('--boot-spin');
    } catch {
      /* ignore */
    }
    // applyApkTheme сам пересинхронизирует акцент после установки темы:
    // в light инлайн-переменные системного акцента не перекрывают #366b00.
    return applyApkTheme();
  } catch {
    return '';
  }
}

function readStoredAccent(): ApkAccent {
  try {
    const v = localStorage.getItem(ACCENT_KEY);
    if (v === 'mint' || v === 'sky' || v === 'violet' || v === 'amber' || v === 'system') return v;
  } catch {
    /* ignore */
  }
  return '';
}

/** #RRGGBB → 'r, g, b' для rgb-триплетов. null при мусоре. */
export function hexToRgbTriplet(hex: string): string | null {
  try {
    const m = /^#([0-9a-fA-F]{6})$/.exec(hex.trim());
    if (!m) return null;
    const n = parseInt(m[1], 16);
    return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`;
  } catch {
    return null;
  }
}

const CONTRAST_LIGHT_INK = '#f4f7ff';
const CONTRAST_DARK_INK = '#0b1526';

/** WCAG 2.x относительная яркость sRGB-канала (0..1). */
function wcagChannel(v: number): number {
  return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

function wcagLuminance(r: number, g: number, b: number): number {
  return 0.2126 * wcagChannel(r) + 0.7152 * wcagChannel(g) + 0.0722 * wcagChannel(b);
}

function wcagContrast(l1: number, l2: number): number {
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * Тёмный или светлый текст поверх акцента (WCAG 2.2 AA ≥4.5:1).
 * Сначала фирменные ink #0b1526/#f4f7ff, если один из них добирает AA;
 * для средних тонов (напр. #e53935), где оба <4.5:1, — строгий #000/#fff.
 */
export function contrastForHex(hex: string): string {
  try {
    const m = /^#([0-9a-fA-F]{6})$/.exec(hex.trim());
    if (!m) return '#0a1a08';
    const n = parseInt(m[1], 16);
    const r = (n >> 16) & 255;
    const g = (n >> 8) & 255;
    const b = n & 255;
    const bg = wcagLuminance(r / 255, g / 255, b / 255);
    const lightLum = wcagLuminance(244 / 255, 247 / 255, 1);
    const darkLum = wcagLuminance(11 / 255, 21 / 255, 38 / 255);
    const lightRatio = wcagContrast(lightLum, bg);
    const darkRatio = wcagContrast(darkLum, bg);
    if (Math.max(lightRatio, darkRatio) >= 4.5) {
      return darkRatio > lightRatio ? CONTRAST_DARK_INK : CONTRAST_LIGHT_INK;
    }
    return wcagContrast(bg, 0) >= wcagContrast(bg, 1) ? '#000000' : '#ffffff';
  } catch {
    return '#0a1a08';
  }
}

/**
 * Инлайн-переменные системного акцента (бьют любое правило таблицы стилей).
 * Без гейта на native — чистая DOM-операция, вызывается только из native-веток.
 * В светлой теме инлайн не пишется (A-04): там действует только AA-акцент
 * #366b00 из таблицы стилей, любая сохранённая палитра снимается.
 */
export function writeSystemVars(accent: string, accent2: string): boolean {
  try {
    if (currentApkTheme() === 'light') {
      clearSystemVars();
      return false;
    }
    const rgb = hexToRgbTriplet(accent);
    const rgb2 = hexToRgbTriplet(accent2);
    if (!rgb || !rgb2) return false;
    const root = document.documentElement;
    root.style.setProperty('--accent', accent);
    root.style.setProperty('--accent-rgb', rgb);
    root.style.setProperty('--accent-2', accent2);
    root.style.setProperty('--accent-2-rgb', rgb2);
    root.style.setProperty('--accent-contrast', contrastForHex(accent));
    return true;
  } catch {
    return false;
  }
}

/** Снять инлайн системного акцента (возврат к таблице стилей). */
export function clearSystemVars(): void {
  try {
    const root = document.documentElement;
    root.style.removeProperty('--accent');
    root.style.removeProperty('--accent-rgb');
    root.style.removeProperty('--accent-2');
    root.style.removeProperty('--accent-2-rgb');
    root.style.removeProperty('--accent-contrast');
  } catch {
    /* ignore */
  }
}

/** Текущий акцент APK (в TG/web всегда '' — дефолт без визуального эффекта). */
export function getApkAccent(): ApkAccent {
  try {
    return readStoredAccent();
  } catch {
    return '';
  }
}

/**
 * Применить акцент: ставит/снимает data-apk-accent на <html>.
 * 'system' дополнительно кладёт инлайн-переменные из сохранённой палитры
 * (boot без опроса ОС). В светлой теме инлайн системного акцента запрещён
 * (A-04): остаётся табличный #366b00, прежние инлайн-переменные снимаются.
 * Вне native — no-op для DOM (возвращает персист).
 */
export function applyApkAccent(accent?: ApkAccent): ApkAccent {
  const next = accent === undefined ? readStoredAccent() : accent;
  try {
    if (!isCapacitorNative()) return next;
    const root = document.documentElement;
    if (next) root.setAttribute('data-apk-accent', next);
    else root.removeAttribute('data-apk-accent');
    if (next === 'system' && currentApkTheme() !== 'light') {
      let applied = false;
      try {
        const raw = localStorage.getItem(SYSTEM_HEX_KEY);
        if (raw) {
          const [a, a2] = raw.split('|');
          if (a) applied = writeSystemVars(a, a2 || a);
        }
      } catch {
        /* ignore */
      }
      if (!applied) clearSystemVars();
    } else {
      clearSystemVars();
    }
  } catch {
    /* non-DOM окружение (тесты) */
  }
  return next;
}

/**
 * Опросить ОС (Material You, Android 12+), сохранить и применить.
 * Возвращает true только при реальном применении. Вне native — false.
 */
export async function applySystemAccentFromDevice(): Promise<boolean> {
  try {
    if (!isCapacitorNative()) return false;
    // В светлой теме системный акцент недоступен (A-04): контраст < 3:1.
    if (currentApkTheme() === 'light') return false;
    const { getSystemDynamicColors } = await import('./dynamic-color');
    const sys = await getSystemDynamicColors();
    if (!sys) return false;
    if (!writeSystemVars(sys.accent, sys.accent2)) return false;
    try {
      localStorage.setItem(SYSTEM_HEX_KEY, `${sys.accent}|${sys.accent2}`);
    } catch {
      /* quota — применяем без персиста */
    }
    setApkAccent('system');
    return true;
  } catch {
    return false;
  }
}

/** Сохранить выбор акцента и применить сразу. Вне native — только персист. */
export function setApkAccent(accent: ApkAccent): ApkAccent {
  try {
    if (accent) localStorage.setItem(ACCENT_KEY, accent);
    else localStorage.removeItem(ACCENT_KEY);
  } catch {
    /* quota/SSR — применяем без персиста */
  }
  return applyApkAccent(accent);
}
