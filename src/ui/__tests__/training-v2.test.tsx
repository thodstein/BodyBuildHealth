/**
 * training-v2.test.tsx — гард волны 19 / UI-W3a (инкремент 1):
 * hero «Тренировки» и окно «Планирование» на v2-разметке и токенах;
 * сохранены контрактные классы/хуки (.training-hero, 5 зон, .tp-head/.tp-step,
 * data-track/data-active), нет inline-градиентов/backdrop-blur в этих блоках.
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = fs.readFileSync(path.join(process.cwd(), 'src', 'ui', 'screens', 'TrainingScreen.tsx'), 'utf8');
const WEB_CSS = fs.readFileSync(path.join(process.cwd(), 'src', 'styles.css'), 'utf8');
const NATIVE_CSS = fs.readFileSync(path.join(process.cwd(), 'src', 'styles-native.css'), 'utf8');

const heroStart = SRC.indexOf('{/* ─── HERO PAGE ─── */}');
const planningStart = SRC.indexOf('{/* ─── PLANNING WINDOW');
const constructorStart = SRC.indexOf('{/* ─── CONSTRUCTOR WINDOW');
const heroBlock = SRC.slice(heroStart, planningStart);
const planningBlock = SRC.slice(planningStart, constructorStart);

describe('UI-W3a-1 — TrainingScreen hero + planning на v2', () => {
  it('hero: HeroImg, 5 зон по ZONE_ORDER, классы/хуки сохранены', () => {
    expect(heroStart).toBeGreaterThan(0);
    expect(heroBlock).toContain('<HeroImg');
    expect(heroBlock).toContain('webp="/training-hero.webp"');
    expect(heroBlock).toContain('src="/training-hero.jpg"');
    expect(heroBlock).toContain('className="training-hero"');
    expect(heroBlock).toContain('className="training-hero-zone native-fade-up"');
    expect(heroBlock).toContain('ZONE_ORDER.map');
    expect(heroBlock).toContain('data-zone={z}');
    expect(heroBlock).toContain('isNativeApp() && <TrainingHeroStats />');
    expect(heroBlock).toContain('name="chevronRight"');
    // инлайн-легаси (градиенты/hex/backdrop-blur) в hero не вернулись
    expect(heroBlock).not.toMatch(/linear-gradient|backdropFilter|#[0-9a-f]{6}/i);
  });

  it('planning: .tp-head в потоке, 7 режимов, data-track/active, кнопка «← На главную» и «Шаг 2/3»', () => {
    expect(planningBlock).toContain('className="tp-head"');
    expect(planningBlock).toContain("position: 'relative'");
    expect(planningBlock).toContain('PLANNER_MODES.map');
    expect(planningBlock).toContain('data-track={m.id}');
    expect(planningBlock).toContain("data-active={active ? 'true' : 'false'}");
    expect(planningBlock).toContain('← На главную');
    expect(planningBlock).toContain('Шаг 2/3');
    expect(planningBlock).toContain('className="tp-step"');
    expect(planningBlock).not.toMatch(/linear-gradient|backdropFilter|#[0-9a-f]{6}/i);
  });

  it('CSS: §127.18 (web) и §127.17 (APK) описывают hero/planning, hero — тёмная обложка', () => {
    const webIdx = WEB_CSS.indexOf('127.18. Волна 19 / UI-W3a');
    const nativeIdx = NATIVE_CSS.indexOf('127.17. Волна 19 / UI-W3a');
    expect(webIdx).toBeGreaterThan(0);
    expect(nativeIdx).toBeGreaterThan(0);
    const webBlock = WEB_CSS.slice(webIdx);
    const nativeBlock = NATIVE_CSS.slice(nativeIdx);
    expect(webBlock).toContain('.training-screen .training-hero');
    expect(webBlock).toContain('.training-screen .training-planning .tp-card[data-track');
    expect(webBlock).toContain('.training-hero-scrim');
    expect(webBlock).toContain("[data-theme='light'] .training-screen .training-planning");
    expect(nativeBlock).toContain('html.app-native .training-screen .training-hero');
    expect(nativeBlock).toContain('html.app-native .training-screen .training-planning');
    expect(nativeBlock).toContain('backdrop-filter: none !important');
  });
});
