/**
 * athletic-design-guards.test.ts — контракт Athletic Precision:
 * темы APK light/AMOLED, читаемость docked-nav, поля без !important-диктата,
 * семантические карточки не затираются, плавающих sticky-шапок нет.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const athletic = readFileSync('src/styles-athletic.css', 'utf8');
const native = readFileSync('src/styles-native.css', 'utf8');
const labsDue = readFileSync('src/ui/screens/Calculator/LabsDueBanner.tsx', 'utf8');

describe('Athletic Precision: темы и каскад', () => {
  it('APK light/AMOLED токены привязаны к data-apk-theme и .ath-scope light читаем', () => {
    expect(athletic).toContain("html.app-native[data-apk-theme='amoled']");
    expect(athletic).toContain("html.app-native[data-apk-theme='light']");
    expect(athletic).toContain("html.app-native[data-apk-theme='light'] .ath-scope");
    expect(athletic).toMatch(/html\.app-native\[data-apk-theme='light'\] \.ath-scope\s*\{[^}]*--text:\s*#0f172a/);
  });

  it('docked-nav не белый на белом: .app и light задают ink-токены', () => {
    expect(athletic).toMatch(/\.app\s*\{[^}]*--text-muted:/);
    expect(athletic).toMatch(/\[data-theme='light'\] \.app\s*\{[^}]*--text-muted:\s*rgba\(15, 23, 42/);
    expect(athletic).toMatch(/html\.app-native\[data-apk-theme='light'\] \.app\s*\{[^}]*--text-muted:/);
  });

  it('поля ввода: низкая специфичность :where, без !important-диктата и с шевроном select', () => {
    expect(athletic).toContain('.app :where(input:not(');
    expect(athletic).not.toContain('.app input:not(');
    expect(athletic).toMatch(/\.app :where\(select\)\s*\{[^}]*background-image:\s*url\("data:image\/svg\+xml/);
    expect(athletic).not.toMatch(/min-height:\s*44px\s*!important;\s*\n\s*box-sizing:\s*border-box;/);
  });

  it('семантические .card с inline-стилями не затираются (risk/alert границы живы)', () => {
    expect(athletic).toContain('.card:not([style])');
    expect(athletic).not.toMatch(/\.card,\s*\n\.glass-card[^{]*\{[^}]*background:\s*var\(--surface-1[^}]*!important/);
    expect(athletic).not.toMatch(/\.badge,\s*\n\.tag/);
  });

  it('APK docked tabs: safe-area fallback ≥28px и landscape padding', () => {
    expect(native).toContain('html.app-native nav.tabs');
    expect(native).toMatch(/max\(env\(safe-area-inset-bottom, 0px\), 28px\)/);
    expect(native).toContain('116c. DOCKED TABS');
  });

  it('нижние sticky-панели разрешены, но LabsDueBanner больше не липнет сверху', () => {
    expect(labsDue).toContain("position: 'static'");
    expect(labsDue).not.toContain("position: pinned ? 'sticky'");
  });

  it('nested CSS comment в styles-athletic.css не ломает cardio-правила', () => {
    expect(athletic).not.toMatch(/\/\*\s*=+\s*\n\s*\/\* Cardio Studio/);
  });
});

describe('Athletic Precision: APK-полировка (hero, скроллбары, карточки)', () => {
  const appTsx = readFileSync('src/App.tsx', 'utf8');
  const labsScreen = readFileSync('src/ui/screens/LabsScreen.tsx', 'utf8');
  const profileHero = readFileSync('src/ui/screens/ProfileScreen_v2/ProfileHero.tsx', 'utf8');
  const nativeSupport = readFileSync('src/styles-native-support.css', 'utf8');

  it('APK: классические скроллбары скрыты (нет 15px gutter), thin-полос не осталось', () => {
    expect(native).toContain('116e. APK SCROLLBARS');
    expect(native).toMatch(/html\.app-native ::-webkit-scrollbar\s*\{[^}]*display:\s*none !important/);
    expect(native).toMatch(/html\.app-native \*\s*\{[^}]*scrollbar-width:\s*none !important/);
    expect(native).not.toContain('scrollbar-width: thin !important');
    expect(nativeSupport).not.toContain('scrollbar-width: thin !important');
  });

  it('APK Главная: hero стартует ниже системных кнопок (--app-safe-top)', () => {
    expect(native).toMatch(
      /html\.app-native \.native-home-bg\s*\{[^}]*top:\s*calc\(var\(--app-safe-top, 32px\) \+ 52px\)/,
    );
    expect(native).toMatch(
      /html\.app-native \.native-home\s*\{[^}]*top:\s*calc\(var\(--app-safe-top, 32px\) \+ 52px\) !important/,
    );
    expect(native).toMatch(/html\.app-native \.support-hero > img\s*\{[^}]*opacity:\s*0\.58/);
  });

  it('APK: быстрые действия живут в доке (не парят над плитками Главной); карточки хабов плотные', () => {
    // UI-W1: глобальный FAB снят с App — «＋» стал центральным слотом дока
    // (AppChrome), поэтому перекрытие плиток Главной исключено конструкцией.
    const appChrome = readFileSync('src/ui/shell/AppChrome.tsx', 'utf8');
    expect(appTsx).not.toContain('<NativeFab');
    expect(appTsx).toContain('<AppOverlays');
    expect(appChrome).toContain('lx-rail--dock');
    expect(appChrome).toContain('lx-dock__plus');
    expect(native).toContain('116d. FLAT HUB CARDS');
    for (const sel of ['.support-hero-card', '.profile-hero-card', '.nutrition-hero-card', '.articles-hero-card']) {
      expect(native).toContain(`html.app-native ${sel},`);
    }
  });

  it('подписи hero-карточек Лаборатории и Профиля переносятся на 2 строки (не режутся)', () => {
    // Форматирование пробела после двоеточия не важно — важен сам clamp на 2 строки.
    expect(labsScreen).toMatch(/WebkitLineClamp:\s*2\b/);
    expect(profileHero).toMatch(/WebkitLineClamp:\s*2\b/);
  });

  it('APK hero-хабы резервируют нижнюю полосу под FAB «+» (padding-bottom 96px)', () => {
    expect(native).toContain('116g. APK HUB FAB CLEARANCE');
    for (const sel of [
      '.training-hero',
      '.nutrition-hero',
      '.labs-hero',
      '.risk-hero',
      '.pharma-hero',
      '.support-hero',
      '.articles-hero',
    ]) {
      expect(native).toContain(`html.app-native ${sel},`);
    }
    expect(native).toMatch(/html\.app-native \.articles-hero\s*\{[^}]*padding-bottom:\s*96px !important/);
  });

  it('APK Профиль: дубль-иконка шапки скрыта, 3–4-колоночные поля → 2 колонки', () => {
    expect(native).toMatch(/html\.app-native \.pf-head-icon\s*\{[^}]*display:\s*none !important/);
    expect(native).toMatch(
      /html\.app-native \.profile-fieldrow\[data-cols='4'\]\s*\{[^}]*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\) !important/,
    );
    const profileUi = readFileSync('src/ui/screens/ProfileScreen_v2/ui.tsx', 'utf8');
    expect(profileUi).toContain('WebkitLineClamp: 2');
  });
});
