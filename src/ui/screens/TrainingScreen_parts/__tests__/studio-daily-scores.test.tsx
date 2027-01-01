/**
 * studio-daily-scores.test.tsx — карточка «Daily scores» (3 SVG-кольца),
 * share через copyOrShareText/фолбэк, монтаж в живом разделе «Тело и боль»
 * (HealthPainCorrelationWorksheet), праздничный эффект (HolidayEffect):
 * показ только в праздничные даты, закрытие на сезон в he_holiday_effect_dismissed_v1,
 * prefers-reduced-motion, CSS/TSX-ограничения (токены, scoped, без эмодзи/any/console).
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import fs from 'node:fs';
import path from 'node:path';

const { copyOrShareTextMock } = vi.hoisted(() => ({ copyOrShareTextMock: vi.fn() }));

vi.mock('../../../../core/apk-share', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../core/apk-share')>();
  return {
    ...actual,
    copyOrShareText: (...args: unknown[]) => copyOrShareTextMock(...args),
  };
});

import {
  DAILY_SCORES_DISCLAIMER,
  buildDailyScoresShareText,
  type DailyScores,
  type RingScore,
} from '../../../../engines/studios/daily-scores.engine';
import { StudioDailyScoresCard } from '../StudioDailyScoresCard';
import { HealthPainCorrelationWorksheet } from '../StudioHealthBodyExtras';
import {
  HOLIDAYS,
  HOLIDAY_DISMISS_KEY,
  HolidayEffect,
  buildHolidayParticles,
  holidayForDate,
  holidaySeasonKey,
} from '../../../components/HolidayEffect';

const ORIGINAL_MATCH_MEDIA = window.matchMedia;

function makeRing(score: number, label = 'хорошее'): RingScore {
  return { score, frac: score / 100, label };
}

const FULL_SCORES: DailyScores = {
  date: '2026-03-10',
  recovery: makeRing(78, 'хорошее'),
  strain: makeRing(50, 'умеренная'),
  sleep: makeRing(85, 'хороший'),
  missing: [],
  note: DAILY_SCORES_DISCLAIMER,
};

const EMPTY_SCORES: DailyScores = {
  date: '2026-03-10',
  recovery: null,
  strain: null,
  sleep: null,
  missing: ['recovery', 'strain', 'sleep'],
  note: DAILY_SCORES_DISCLAIMER,
};

function stubMatchMedia(reducedMotion: boolean): void {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: (query: string) => ({
      matches: reducedMotion && query.includes('prefers-reduced-motion'),
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }),
  });
}

function restoreMatchMedia(): void {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: ORIGINAL_MATCH_MEDIA,
  });
}

beforeEach(() => {
  localStorage.clear();
  copyOrShareTextMock.mockReset();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  restoreMatchMedia();
});

describe('StudioDailyScoresCard — 3 SVG-кольца', () => {
  it('все данные: три кольца с aria-label, значениями, подписями и дисклеймером', () => {
    const { container } = render(<StudioDailyScoresCard scores={FULL_SCORES} today="2026-06-15" />);

    expect(screen.getByText('Daily scores')).toBeTruthy();
    expect(screen.getByText('10.03.2026')).toBeTruthy();
    expect(container.querySelector('.tstudio-daily')?.getAttribute('data-date')).toBe('2026-03-10');

    const rings = screen.getAllByRole('img');
    expect(rings).toHaveLength(3);
    expect(rings.map((r) => r.getAttribute('aria-label'))).toEqual([
      'Восстановление: 78 из 100, хорошее',
      'Нагрузка: 50 из 100, умеренная',
      'Сон: 85 из 100, хороший',
    ]);

    expect(screen.getByText('Восстановление')).toBeTruthy();
    expect(screen.getByText('Нагрузка')).toBeTruthy();
    expect(screen.getByText('Сон')).toBeTruthy();
    expect(container.querySelectorAll('.tstudio-daily-ring-fill').length).toBe(3);
    expect(container.querySelector('[data-ring="recovery"]')?.getAttribute('data-missing')).toBe('false');
    expect(container.querySelector('[data-ring="sleep"] .tstudio-daily-ring-value')?.textContent).toBe('85');
    expect(screen.getByText(DAILY_SCORES_DISCLAIMER)).toBeTruthy();
    expect(container.textContent).not.toMatch(/NaN|undefined|Infinity/);
  });

  it('нет данных: пустые кольца с «—», подпись «нет данных», без заливки', () => {
    const { container } = render(<StudioDailyScoresCard scores={EMPTY_SCORES} today="2026-06-15" />);

    const rings = screen.getAllByRole('img');
    expect(rings).toHaveLength(3);
    expect(rings.map((r) => r.getAttribute('aria-label'))).toEqual([
      'Восстановление: нет данных',
      'Нагрузка: нет данных',
      'Сон: нет данных',
    ]);
    const values = Array.from(container.querySelectorAll('.tstudio-daily-ring-value'));
    expect(values).toHaveLength(3);
    expect(values.every((el) => el.textContent === '—')).toBe(true);
    expect(screen.getAllByText('нет данных').length).toBe(3);
    expect(container.querySelectorAll('.tstudio-daily-ring-fill').length).toBe(0);
    expect(container.querySelectorAll('[data-missing="true"]').length).toBe(3);
    expect(screen.getByText(DAILY_SCORES_DISCLAIMER)).toBeTruthy();
  });

  it('без пропа scores читает localStorage на дату (he_sleep_diary → кольцо сна)', () => {
    localStorage.setItem('he_sleep_diary', JSON.stringify([{ date: '2026-03-10', hours: 7, quality: 3 }]));
    render(<StudioDailyScoresCard date="2026-03-10" today="2026-06-15" />);
    const rings = screen.getAllByRole('img');
    expect(rings[2].getAttribute('aria-label')).toBe('Сон: 80 из 100, хороший');
    expect(rings[1].getAttribute('aria-label')).toBe('Нагрузка: нет данных');
    expect(rings[0].getAttribute('aria-label')).toContain('Восстановление:');
  });
});

describe('StudioDailyScoresCard — «Поделиться»', () => {
  it('вызывает copyOrShareText с share-текстом и показывает «Скопировано в буфер»', async () => {
    copyOrShareTextMock.mockResolvedValue('copied');
    render(<StudioDailyScoresCard scores={FULL_SCORES} today="2026-06-15" />);

    fireEvent.click(screen.getByRole('button', { name: 'Поделиться' }));

    await waitFor(() => expect(copyOrShareTextMock).toHaveBeenCalledTimes(1));
    const [text, title] = copyOrShareTextMock.mock.calls[0] as [string, string];
    expect(text).toBe(buildDailyScoresShareText(FULL_SCORES));
    expect(text).toContain('wellness-эвристика, не диагноз');
    expect(title).toContain('Daily scores');

    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Скопировано в буфер'));
    expect(screen.getByRole('status').getAttribute('data-share-outcome')).toBe('copied');
  });

  it('исход failed → честное сообщение в role=status', async () => {
    copyOrShareTextMock.mockResolvedValue('failed');
    render(<StudioDailyScoresCard scores={FULL_SCORES} today="2026-06-15" />);
    fireEvent.click(screen.getByRole('button', { name: 'Поделиться' }));
    await waitFor(() => {
      const status = screen.getByRole('status');
      expect(status.getAttribute('data-share-outcome')).toBe('failed');
      expect(status.textContent).toContain('Не удалось поделиться');
    });
  });

  it('отклонённый промис → тот же фолбэк failed, без исключений', async () => {
    copyOrShareTextMock.mockRejectedValue(new Error('clipboard denied'));
    render(<StudioDailyScoresCard scores={FULL_SCORES} today="2026-06-15" />);
    fireEvent.click(screen.getByRole('button', { name: 'Поделиться' }));
    await waitFor(() => expect(screen.getByRole('status').getAttribute('data-share-outcome')).toBe('failed'));
    expect(screen.getByRole('status').textContent).toContain('Не удалось поделиться');
  });

  it('до клика role=status не рендерится (не конфликтует с другими status на экране)', () => {
    render(<StudioDailyScoresCard scores={FULL_SCORES} today="2026-06-15" />);
    expect(screen.queryByRole('status')).toBeNull();
  });
});

describe('StudioDailyScoresCard — монтаж в живом разделе «Тело и боль»', () => {
  it('HealthPainCorrelationWorksheet рендерит карточку внутри .health-paincorr', () => {
    const { container } = render(<HealthPainCorrelationWorksheet entries={[]} sessions={[]} />);
    const root = container.querySelector('.health-paincorr') as HTMLElement;
    expect(root).toBeTruthy();
    expect(root.querySelector('.tstudio-daily')).toBeTruthy();
    expect(root.textContent).toContain('Daily scores');
    expect(container.querySelectorAll('.tstudio-daily-ring').length).toBe(3);
    expect(screen.getByRole('button', { name: 'Поделиться' })).toBeTruthy();
  });
});

describe('HolidayEffect — праздничные даты, закрытие на сезон, reduced motion', () => {
  it('список праздников: RU-названия и уникальные ключи; даты определяются верно', () => {
    expect(HOLIDAYS.length).toBeGreaterThanOrEqual(6);
    expect(new Set(HOLIDAYS.map((h) => h.key)).size).toBe(HOLIDAYS.length);
    for (const h of HOLIDAYS) {
      expect(h.label.length).toBeGreaterThan(0);
      expect(/[А-Яа-яЁё]/.test(h.label)).toBe(true);
    }
    expect(holidayForDate('2026-12-31')?.key).toBe('new_year');
    expect(holidayForDate('2027-01-02')?.key).toBe('new_year');
    expect(holidayForDate('2027-01-07')?.key).toBe('new_year');
    expect(holidayForDate('2027-01-08')).toBeNull();
    expect(holidayForDate('2027-02-23')?.key).toBe('defender_day');
    expect(holidayForDate('2027-03-08')?.key).toBe('womens_day');
    expect(holidayForDate('2027-04-12')?.key).toBe('cosmonautics_day');
    expect(holidayForDate('2027-05-01')?.key).toBe('spring_labor_day');
    expect(holidayForDate('2027-05-09')?.key).toBe('victory_day');
    expect(holidayForDate('2026-06-15')).toBeNull();
    expect(holidayForDate('bad')).toBeNull();
  });

  it('сезонный ключ: 31.12 и 01–07.01 — один сезон, другие даты — свой год', () => {
    const ny = HOLIDAYS[0];
    expect(holidaySeasonKey(ny, '2026-12-31')).toBe('new_year:2027');
    expect(holidaySeasonKey(ny, '2027-01-02')).toBe('new_year:2027');
    expect(holidaySeasonKey(ny, '2027-12-31')).toBe('new_year:2028');
    const wd = HOLIDAYS.find((h) => h.key === 'womens_day');
    expect(wd).toBeTruthy();
    expect(holidaySeasonKey(wd!, '2027-03-08')).toBe('womens_day:2027');
  });

  it('частицы детерминированы (без Math.random)', () => {
    const h = HOLIDAYS[0];
    const a = buildHolidayParticles(h);
    const b = buildHolidayParticles(h);
    expect(a).toEqual(b);
    expect(a).toHaveLength(14);
    for (const p of a) {
      expect(p.leftPct).toBeGreaterThanOrEqual(0);
      expect(p.leftPct).toBeLessThan(100);
      expect(p.sizePx).toBeGreaterThan(0);
      expect(p.opacity).toBeGreaterThan(0);
      expect(p.opacity).toBeLessThanOrEqual(1);
    }
  });

  it('праздничная дата → декор показан (aria-hidden, 14 частиц, кнопка закрытия); обычная → ничего', () => {
    const festive = render(<HolidayEffect today="2027-01-02" />);
    const root = festive.container.querySelector('.holiday-root') as HTMLElement;
    expect(root).toBeTruthy();
    expect(root.getAttribute('data-holiday')).toBe('new_year');
    expect(root.getAttribute('data-holiday-season')).toBe('new_year:2027');
    expect(root.getAttribute('data-reduced-motion')).toBe('false');
    expect(festive.container.querySelectorAll('.holiday-particle').length).toBe(14);
    const layer = festive.container.querySelector('.holiday-layer') as HTMLElement;
    expect(layer.getAttribute('aria-hidden')).toBe('true');
    expect(screen.getByRole('button', { name: 'Скрыть праздничное оформление' })).toBeTruthy();
    expect(festive.container.textContent).toContain('Новогодние праздники');
    cleanup();

    const plain = render(<HolidayEffect today="2026-06-15" />);
    expect(plain.container.querySelector('.holiday-root')).toBeNull();
    expect(plain.container.textContent).toBe('');
  });

  it('закрытие → скрыт, ключ сезона записан в he_holiday_effect_dismissed_v1; другой сезон показывается', () => {
    const first = render(<HolidayEffect today="2027-01-02" />);
    fireEvent.click(screen.getByRole('button', { name: 'Скрыть праздничное оформление' }));
    expect(first.container.querySelector('.holiday-root')).toBeNull();
    const stored = JSON.parse(localStorage.getItem(HOLIDAY_DISMISS_KEY) || '[]') as string[];
    expect(stored).toContain('new_year:2027');
    first.unmount();

    const sameSeason = render(<HolidayEffect today="2027-01-06" />);
    expect(sameSeason.container.querySelector('.holiday-root')).toBeNull();
    sameSeason.unmount();

    const nextSeason = render(<HolidayEffect today="2027-12-31" />);
    const root = nextSeason.container.querySelector('.holiday-root') as HTMLElement;
    expect(root).toBeTruthy();
    expect(root.getAttribute('data-holiday-season')).toBe('new_year:2028');
  });

  it('предпраздничная дата другого праздника (08.03) показывается, если не закрыта', () => {
    const { container } = render(<HolidayEffect today="2027-03-08" />);
    expect(container.querySelector('.holiday-root')?.getAttribute('data-holiday')).toBe('womens_day');
    expect(container.querySelector('.holiday-root')?.getAttribute('data-holiday-season')).toBe('womens_day:2027');
  });

  it('prefers-reduced-motion: reduce → data-reduced-motion="true" и CSS отключает анимацию', () => {
    stubMatchMedia(true);
    const { container } = render(<HolidayEffect today="2027-03-08" />);
    expect(container.querySelector('.holiday-root')?.getAttribute('data-reduced-motion')).toBe('true');

    const css = fs.readFileSync(path.join(process.cwd(), 'src/ui/components/HolidayEffect.css'), 'utf8');
    expect(css).toMatch(/@media \(prefers-reduced-motion:\s*reduce\)/);
    expect(css).toContain("[data-reduced-motion='true'] .holiday-particle");
    expect(css).toMatch(/animation:\s*none/);
  });

  it('карточка монтирует праздничный эффект: 02.01 → есть, 15.06 → нет', () => {
    const festive = render(<StudioDailyScoresCard scores={FULL_SCORES} today="2027-01-02" />);
    expect(festive.container.querySelector('.holiday-root')).toBeTruthy();
    festive.unmount();
    const plain = render(<StudioDailyScoresCard scores={FULL_SCORES} today="2026-06-15" />);
    expect(plain.container.querySelector('.holiday-root')).toBeNull();
  });
});

describe('Daily scores + HolidayEffect — ограничения качества', () => {
  const dailyCss = fs.readFileSync(
    path.join(process.cwd(), 'src/ui/screens/TrainingScreen_parts/StudioDailyScoresCard.css'),
    'utf8',
  );
  const holidayCss = fs.readFileSync(path.join(process.cwd(), 'src/ui/components/HolidayEffect.css'), 'utf8');
  const cardTsx = fs.readFileSync(
    path.join(process.cwd(), 'src/ui/screens/TrainingScreen_parts/StudioDailyScoresCard.tsx'),
    'utf8',
  );
  const holidayTsx = fs.readFileSync(path.join(process.cwd(), 'src/ui/components/HolidayEffect.tsx'), 'utf8');
  const engineTs = fs.readFileSync(path.join(process.cwd(), 'src/engines/studios/daily-scores.engine.ts'), 'utf8');
  const EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

  function stripComments(src: string): string {
    return src.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
  }

  function unscopedSelectors(src: string, prefix: RegExp): string[] {
    const clean = stripComments(src);
    const out: string[] = [];
    const re = /([^{}]+)\{/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(clean))) {
      const sel = m[1].trim().replace(/\s+/g, ' ');
      if (!sel || sel.startsWith('@')) continue;
      if (/^(from|to|\d+%)$/.test(sel)) continue;
      if (!prefix.test(sel)) out.push(sel.slice(0, 90));
    }
    return out;
  }

  it('CSS: только токены, без hex/rgb/градиентов/!important/backdrop, селекторы scoped, reduced-motion', () => {
    for (const [name, css, prefix] of [
      ['StudioDailyScoresCard.css', dailyCss, /\.tstudio-daily/],
      ['HolidayEffect.css', holidayCss, /\.holiday-/],
    ] as const) {
      const clean = stripComments(css);
      expect(clean, name).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
      expect(clean, name).not.toMatch(/\brgba?\(\s*\d/);
      expect(clean, name).not.toMatch(/gradient\s*\(/i);
      expect(clean, name).not.toMatch(/backdrop-filter/i);
      expect(clean, name).not.toMatch(/!important/);
      expect(css, name).toMatch(/prefers-reduced-motion:\s*reduce/);
      expect(unscopedSelectors(css, prefix), name).toEqual([]);
    }
    expect(holidayCss).toContain('pointer-events: none');
    expect(holidayCss).toContain('pointer-events: auto');
    expect(dailyCss).toMatch(/min-height:\s*44px/);
  });

  it('TSX/движок: без эмодзи, console, TODO/FIXME, any и сырых h2–h4', () => {
    for (const [name, src] of [
      ['StudioDailyScoresCard.tsx', cardTsx],
      ['HolidayEffect.tsx', holidayTsx],
      ['daily-scores.engine.ts', engineTs],
    ] as const) {
      expect(src, name).not.toMatch(EMOJI_RE);
      expect(src, name).not.toMatch(/console\.(log|debug|warn|error)\(|debugger/);
      expect(src, name).not.toMatch(/\b(TODO|FIXME|XXX)\b/);
      expect(src, name).not.toMatch(/:\s*any\b|\bas\s+any\b/);
    }
    expect(cardTsx).not.toMatch(/<h[234][\s>]/);
    expect(holidayTsx).not.toMatch(/<h[234][\s>]/);
    expect(cardTsx).toContain('copyOrShareText');
    expect(cardTsx).toContain('HolidayEffect');
  });

  it('карточка реально смонтирована в StudioHealthBodyExtras (импорт + рендер)', () => {
    const extras = fs.readFileSync(
      path.join(process.cwd(), 'src/ui/screens/TrainingScreen_parts/StudioHealthBodyExtras.tsx'),
      'utf8',
    );
    expect(extras).toContain("import { StudioDailyScoresCard } from './StudioDailyScoresCard';");
    expect(extras).toContain('<StudioDailyScoresCard />');
  });
});
