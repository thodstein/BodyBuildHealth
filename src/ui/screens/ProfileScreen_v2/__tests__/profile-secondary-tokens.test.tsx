/**
 * profile-secondary-tokens.test.tsx — W22-D: вторичные экраны профиля.
 *
 * 1) Тёмный ink на акцентных градиентах/плашках следует --accent-contrast
 *    (в APK light-теме accent тёмный, ink должен стать белым), а не остаётся
 *    прямым литералом #06231a/#04120c/#04222a.
 * 2) Секции «Пользователь» и SyncLinkSection используют цветовые токены
 *    (colors.green/colors.primary + withAlpha) вместо сырых зелёных hex/rgba.
 * 3) ProfileAvatarButton: нижний лист учитывает safe-area (env + --tg-safe-bottom),
 *    тач-цели ≥44px, фокус не отключён.
 * 4) Reports: минимальный шрифт ≥10px, превью ProfileReportsTab учитывает
 *    safe-area, accent-ink кнопок на colors.primary — var(--accent-contrast, #000).
 */
import React from 'react';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { ProfileHero } from '../ProfileHero';
import { ProfileUserTab } from '../ProfileUserTab';
import { ProfileAvatarButton } from '../ProfileAvatarButton';
import { ProfileReportsTab } from '../ProfileReportsTab';
import { _resetProfileModuleStateForTests } from '../../../../core/profile-manager';

vi.mock('../../../../engines/comprehensive-report.engine', () => ({
  generateComprehensiveReport: vi.fn(async () => ({
    meta: { userName: 'Тест', age: 30, sex: 'male', dateFrom: '2026-08-01', dateTo: '2026-08-07' },
    sections: [],
    support: {
      course: { isActive: false, startDate: '', weekCurrent: 0, weekTotal: 0, phase: '', substances: [] },
      supplements: [],
      monitoring: [],
      pillBurden: { totalSubstances: 0, pillsPerDay: 0, feasibility: 'Низкая' },
    },
    recommendations: [],
    userNotes: '',
    photos: [],
  })),
}));

const SRC = path.join(process.cwd(), 'src', 'ui', 'screens', 'ProfileScreen_v2');
const read = (rel: string) => fs.readFileSync(path.join(SRC, rel), 'utf8');

const ACCENT_INK_FILES = [
  'ProfileHero.tsx',
  'ProfileUserTab.tsx',
  'ProfileAvatarButton.tsx',
  'ProfileCoachTab.tsx',
  'CoachLockSettingsCard.tsx',
  'CoachDeviceInviteCard.tsx',
  'CoachReportSheet.tsx',
  'CoachAssignmentsCard.tsx',
  'sections/UserPersonalSection.tsx',
  'sections/UserGoalsSection.tsx',
  'sections/UserHealthSection.tsx',
  'sections/UserDietSection.tsx',
];

const TOKEN_GREEN_FILES = [
  'SyncLinkSection.tsx',
  'sections/UserPersonalSection.tsx',
  'sections/UserGoalsSection.tsx',
  'sections/UserHealthSection.tsx',
  'sections/UserDietSection.tsx',
];

const RAW_GREEN =
  /#(?:22c55e|4ade80|16a34a|34c759|10b981|34d399|84cc16)\b|rgba?\(\s*(?:52\s*,\s*211\s*,\s*153|34\s*,\s*197\s*,\s*94|74\s*,\s*222\s*,\s*128)/i;

/** Переменные из CSS-блока (комментарии вырезаны); ключи с префиксом `--`. */
function cssVars(css: string, selector: RegExp): Record<string, string> {
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, ' ');
  const m = selector.exec(clean);
  if (!m) throw new Error(`cssVars: блок не найден (${selector})`);
  const open = clean.indexOf('{', m.index);
  const close = clean.indexOf('}', open);
  const out: Record<string, string> = {};
  for (const d of clean.slice(open + 1, close).matchAll(/--([\w-]+)\s*:\s*([^;]+);/g)) {
    out[`--${d[1]}`] = d[2].trim();
  }
  return out;
}

function hexLuminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

function hexContrast(a: string, b: string): number {
  const [hi, lo] = [hexLuminance(a), hexLuminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
  _resetProfileModuleStateForTests();
});

afterEach(() => {
  cleanup();
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
  _resetProfileModuleStateForTests();
});

describe('accent-ink: тёмный литерал только как фолбэк var(--accent-contrast, …)', () => {
  it.each(ACCENT_INK_FILES)('%s не содержит прямых #06231a/#04120c/#04222a', (rel) => {
    const src = read(rel);
    const stripped = src.replace(/var\(--accent-contrast,\s*#[0-9a-fA-F]{6}\)/g, '');
    expect(stripped, rel).not.toMatch(/#(?:06231a|04120c|04222a)/i);
  });

  it('нужные файлы используют var(--accent-contrast, <старый ink>)', () => {
    const expected: Array<[string, string, number]> = [
      ['ProfileHero.tsx', 'var(--accent-contrast, #06231a)', 1],
      ['ProfileUserTab.tsx', 'var(--accent-contrast, #06231a)', 1],
      ['ProfileAvatarButton.tsx', 'var(--accent-contrast, #06231a)', 2],
      ['ProfileCoachTab.tsx', 'var(--accent-contrast, #04222a)', 2],
      ['CoachLockSettingsCard.tsx', 'var(--accent-contrast, #04222a)', 1],
      ['CoachDeviceInviteCard.tsx', 'var(--accent-contrast, #04222a)', 1],
      ['CoachReportSheet.tsx', 'var(--accent-contrast, #04222a)', 1],
      ['CoachAssignmentsCard.tsx', 'var(--accent-contrast, #04222a)', 1],
    ];
    for (const [rel, token, count] of expected) {
      expect((read(rel).match(new RegExp(token.replace(/[()[\]]/g, '\\$&'), 'g')) ?? []).length, rel).toBe(count);
    }
  });

  it('Render: ProfileHero CTA, ProfileUserTab «Развернуть все», ProfileAvatarButton — ink следует токену', () => {
    const hero = render(<ProfileHero onSelectTab={() => {}} onNavigate={() => {}} />);
    const cta = hero.container.querySelector('.profile-hero-cta') as HTMLElement | null;
    expect(cta).not.toBeNull();
    expect(cta?.getAttribute('style') ?? '').toContain('var(--accent-contrast, #06231a)');
    cleanup();

    const user = render(<ProfileUserTab />);
    const expandAll = user.container.querySelector('.pf-toggle-btn') as HTMLElement | null;
    expect(expandAll).not.toBeNull();
    expect(expandAll?.getAttribute('style') ?? '').toContain('var(--accent-contrast, #06231a)');
    expect(parseInt(expandAll?.style.minHeight ?? '', 10)).toBeGreaterThanOrEqual(44);
    cleanup();

    const avatar = render(<ProfileAvatarButton initials="П" />);
    const trigger = avatar.container.querySelector('[data-hero-avatar="btn"]') as HTMLElement | null;
    expect(trigger?.getAttribute('style') ?? '').toContain('var(--accent-contrast, #06231a)');
    fireEvent.click(trigger as HTMLElement);
    const upload = document.body.querySelector('[data-hero-avatar="upload"]') as HTMLElement | null;
    expect(upload?.getAttribute('style') ?? '').toContain('var(--accent-contrast, #06231a)');
  });
});

describe('семантический зелёный в секциях и SyncLinkSection — через токены', () => {
  it.each(TOKEN_GREEN_FILES)('%s: нет сырых зелёных hex/rgba', (rel) => {
    expect(read(rel), rel).not.toMatch(RAW_GREEN);
  });

  it('секции и SyncLinkSection используют withAlpha/colors.green', () => {
    expect(read('SyncLinkSection.tsx')).toContain('withAlpha(colors.green');
    expect(read('sections/UserPersonalSection.tsx')).toContain('withAlpha(colors.green');
    expect((read('sections/UserPersonalSection.tsx').match(/color: colors\.green/g) ?? []).length).toBe(3);
    expect(read('sections/UserGoalsSection.tsx')).toContain("withAlpha(deltaTone, '24')");
    expect(read('sections/UserHealthSection.tsx')).toContain('withAlpha(colors.green');
    expect(read('sections/UserDietSection.tsx')).toContain('withAlpha(colors.green');
  });
});

describe('ProfileAvatarButton — safe-area листа, 44px, фокус', () => {
  it('нижний отступ листа учитывает env и --tg-safe-bottom; кнопки ≥44px и не гасят фокус', () => {
    const src = read('ProfileAvatarButton.tsx');
    expect(src).not.toMatch(/padding:\s*'12px 12px calc\(env\(safe-area-inset-bottom, 0px\) \+ 12px\)'/);
    expect(src).toContain('env(safe-area-inset-bottom, 0px)');
    expect(src).toContain('var(--tg-safe-bottom, 0px)');
    expect(src).not.toMatch(/outline:\s*(?:'none'|'0'|0)\b/);

    const { container } = render(<ProfileAvatarButton initials="П" />);
    fireEvent.click(container.querySelector('[data-hero-avatar="btn"]') as HTMLElement);
    const overlay = document.body.querySelector('[data-hero-avatar="overlay"]') as HTMLElement;
    const padding = overlay.getAttribute('style') ?? '';
    expect(padding).toContain('env(safe-area-inset-bottom, 0px)');
    expect(padding).toContain('var(--tg-safe-bottom, 0px)');
    for (const hook of ['upload', 'close']) {
      const btn = document.body.querySelector(`[data-hero-avatar="${hook}"]`) as HTMLElement;
      expect(parseInt(btn.style.minHeight, 10)).toBeGreaterThanOrEqual(44);
    }
    expect(document.activeElement).toBe(document.body.querySelector('[data-hero-avatar="upload"]'));
  });
});

describe('Reports — шрифт, safe-area превью и accent-ink', () => {
  it('ReportsScreen: нет fontSize 9, accent-ink на colors.primary — var(--accent-contrast, #000)', () => {
    const src = fs.readFileSync(path.join(process.cwd(), 'src', 'ui', 'screens', 'ReportsScreen.tsx'), 'utf8');
    expect(src).not.toMatch(/fontSize:\s*9\b/);
    expect(src).toContain('fontSize: 10, color: colors.textMuted, marginTop: 2');
    expect((src.match(/var\(--accent-contrast, #000\)/g) ?? []).length).toBe(4);
    expect(src).not.toMatch(/#(?:34d399|22c55e|06231a|04120c|04222a|c9f73a|00e68a)/i);
  });

  it('ProfileReportsTab: превью-оверлей учитывает safe-area, без сырых accent-ink', () => {
    const src = read('ProfileReportsTab.tsx');
    expect(src).not.toMatch(/#(?:34d399|22c55e|06231a|04120c|04222a|c9f73a|00e68a)/i);
    expect(src).toContain('var(--app-safe-top, 0px)');
    expect(src).toContain('var(--tg-safe-bottom, 0px)');

    localStorage.setItem(
      'he_profile_reports',
      JSON.stringify([
        {
          id: 'preview-safe-area',
          date: '2026-08-07',
          type: 'weekly',
          title: 'Комплексный отчёт',
          snapshot: { title: 'Комплексный отчёт', period: 'Неделя', text: 'Текст отчёта' },
        },
      ]),
    );
    const { container } = render(<ProfileReportsTab initialView="archive" />);
    fireEvent.click(screen.getByRole('button', { name: /Открыть архив: Комплексный отчёт/ }));
    const backdrop = container.querySelector('.profile-report-preview-backdrop') as HTMLElement;
    const style = backdrop.getAttribute('style') ?? '';
    expect(style).toContain('var(--app-safe-top, 0px)');
    expect(style).toContain('env(safe-area-inset-top, 0px)');
    expect(style).toContain('var(--tg-safe-top, 0px)');
    expect(style).toContain('env(safe-area-inset-bottom, 0px)');
    expect(style).toContain('var(--tg-safe-bottom, 0px)');
  });
});

describe('accent-contrast: реальная пара токенов styles.css (dark/light web) и APK', () => {
  const sharedPath = path.join(process.cwd(), 'src', 'styles.css');
  const nativePath = path.join(process.cwd(), 'src', 'styles-native.css');

  it('светлая тема [data-theme="light"]: --accent-contrast #ffffff на --accent/--accent-2 ≥4.5:1', () => {
    const light = cssVars(fs.readFileSync(sharedPath, 'utf8'), /\[data-theme='light'\]\s*\{/);
    expect(light['--accent']).toBe('#006b45');
    expect(light['--accent-2']).toBe('#005a3a');
    expect(light['--accent-contrast']).toBe('#ffffff');
    // 6.59:1 на --accent и 8.32:1 на --accent-2 (прежний #06281c давал ~2.4:1).
    expect(hexContrast(light['--accent-contrast'], light['--accent'])).toBeGreaterThanOrEqual(4.5);
    expect(hexContrast(light['--accent-contrast'], light['--accent-2'])).toBeGreaterThanOrEqual(4.5);
  });

  it('тёмная база :root и APK light: ink на accent/accent-2 ≥4.5:1 (dark/APK не ослаблены)', () => {
    const dark = cssVars(fs.readFileSync(sharedPath, 'utf8'), /:root\s*\{/);
    expect(hexContrast(dark['--accent-contrast'], dark['--accent'])).toBeGreaterThanOrEqual(4.5);

    const apkLight = cssVars(fs.readFileSync(nativePath, 'utf8'), /html\.app-native\[data-apk-theme='light'\]\s*\{/);
    expect(apkLight['--accent-contrast']).toBe('#ffffff');
    expect(hexContrast(apkLight['--accent-contrast'], apkLight['--accent'])).toBeGreaterThanOrEqual(4.5);
    expect(hexContrast(apkLight['--accent-contrast'], apkLight['--accent-2'])).toBeGreaterThanOrEqual(4.5);
  });
});
