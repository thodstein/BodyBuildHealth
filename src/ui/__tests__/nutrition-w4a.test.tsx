/**
 * nutrition-w4a.test.tsx — гард волны 20 / UI-W4a (Питание):
 *  hero «Питание» на классах/токенах v2 (тёмная обложка, HeroImg, 4 карточки
 *  разделов, native-only статистика), рельс 4 разделов SegmentedRail,
 *  CSS-слой §127.21 (web + APK) и сохранность меню/сирот EXTRA_SECTION_TABS.
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = fs.readFileSync(path.join(process.cwd(), 'src', 'ui', 'screens', 'NutritionScreen.tsx'), 'utf8');
const WEB_CSS = fs.readFileSync(path.join(process.cwd(), 'src', 'styles.css'), 'utf8');
const NATIVE_CSS = fs.readFileSync(path.join(process.cwd(), 'src', 'styles-native.css'), 'utf8');

const heroStart = SRC.indexOf("  if (page === 'hero') {");
const heroEnd = SRC.indexOf(
  '  return (\n    <div\n      className="screen nutrition nutrition-screen nutrition-tabs ath-scope"',
  heroStart,
);
const heroBlock = heroStart >= 0 && heroEnd > heroStart ? SRC.slice(heroStart, heroEnd) : '';
const railIdx = SRC.indexOf('const SECTION_RAIL_ITEMS');
const railBlock = railIdx >= 0 ? SRC.slice(railIdx, railIdx + 900) : '';

describe('UI-W4a — Питание: hero и рельс разделов', () => {
  it('hero: HeroImg webp/jpg, 4 карточки data-section, native-only NutritionHeroStats, без inline-hex и эмодзи', () => {
    expect(heroBlock).toContain('className="nutrition-hero ath-scope"');
    expect(heroBlock).toContain(
      '<HeroImg webp="/nutrition-hero.webp" src="/nutrition-hero.jpg" alt="" className="nutrition-hero-img" />',
    );
    expect(heroBlock).toContain('className="nutrition-hero-scrim"');
    expect(heroBlock).toContain('nutrition-hero-body');
    expect(heroBlock).toContain('nutrition-hero-kicker');
    expect(heroBlock).toContain('nutrition-hero-title');
    expect(heroBlock).toContain('className="nutrition-hero-quick-btn"');
    expect(heroBlock).toContain('name="plus"');
    expect(heroBlock).toContain('isNativeApp() && (');
    expect(heroBlock).toContain('<NutritionHeroStats');
    expect(heroBlock).toContain('className="nutrition-hero-cards"');
    expect(heroBlock).toContain('className="nutrition-hero-card"');
    expect(heroBlock).toContain('data-section={card.section}');
    expect(heroBlock).toContain('name="chevronRight"');
    // 4 раздела-карточки: diary / ration / kitchen / analysis
    for (const s of ["section: 'diary'", "section: 'ration'", "section: 'kitchen'", "section: 'analysis'"]) {
      expect(heroBlock, s).toContain(s);
    }
    // без инлайновых цветов/градиентов и эмодзи
    expect(heroBlock).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    expect(heroBlock).not.toMatch(/linear-gradient|rgba?\(/i);
    expect(heroBlock).not.toMatch(/💧|→/u);
  });

  it('рельс: SegmentedRail из 4 разделов, сироты EXTRA_SECTION_TABS сохранены', () => {
    // S-03 добавила LxButton в тот же импорт kit — проверяем наличие нужных имён.
    expect(SRC).toContain("from '../kit';");
    expect(SRC).toContain('SegmentedRail');
    expect(SRC).toContain('type SegmentedRailItem');
    expect(railBlock).toContain("id: 'diary'");
    expect(railBlock).toContain("id: 'ration'");
    expect(railBlock).toContain("id: 'kitchen'");
    expect(railBlock).toContain("id: 'analysis'");
    expect(railBlock).toContain("return 'all';");
    expect(SRC).toContain('<SegmentedRail<NutritionSection>');
    expect(SRC).toContain('className="nutrition-section-rail"');
    expect(SRC).toContain('ariaLabel="Разделы питания"');
    expect(SRC).toContain('items={SECTION_RAIL_ITEMS}');
    expect(SRC).toContain('value={railSectionForTab(tab)}');
    expect(SRC).toContain(
      "const EXTRA_SECTION_TABS: ActiveTab[] = ['overview', 'progress', 'nutria', 'visualize', 'achievements', 'quests'];",
    );
    // старые быстрые вкладки заменены рельсом
    expect(SRC).not.toContain('nutrition-quick-tabs');
  });

  it('CSS §127.21: web и APK описывают hero и рельс на v2-токенах, без raw-акцентов', () => {
    const webIdx = WEB_CSS.indexOf('127.21. Волна 20 / UI-W4a');
    const nativeIdx = NATIVE_CSS.indexOf('127.21. Волна 20 / UI-W4a');
    expect(webIdx).toBeGreaterThan(0);
    expect(nativeIdx).toBeGreaterThan(0);
    const web = WEB_CSS.slice(webIdx);
    expect(web).toContain('.nutrition-hero .nutrition-hero-scrim');
    expect(web).toContain(".nutrition-hero .nutrition-hero-card[data-section='ration']");
    expect(web).toContain('background: rgba(18, 21, 28, 0.92)');
    expect(web).toContain('.nutrition-tabs .nutrition-tabs-head .nutrition-section-rail');
    expect(web).toContain('background: var(--accent)');
    expect(web).not.toContain('#c9f73a');
    const native = NATIVE_CSS.slice(nativeIdx);
    expect(native).toContain('html.app-native .nutrition-hero .nutrition-hero-title');
    expect(native).toContain('font-family: var(--font-display');
    expect(native).toContain('html.app-native .nutrition-hero .nutrition-hero-card');
    expect(native).toContain('backdrop-filter: none !important');
    expect(native).not.toContain('#c9f73a');
  });
});
