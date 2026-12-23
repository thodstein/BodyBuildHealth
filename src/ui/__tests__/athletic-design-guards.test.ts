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
