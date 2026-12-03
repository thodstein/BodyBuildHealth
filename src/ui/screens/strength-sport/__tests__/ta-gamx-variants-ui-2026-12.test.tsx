/**
 * ta-gamx-variants-ui-2026-12.test.tsx — UI-карточка вариантов GAMX.
 * Senior считается синхронно; GAMX-A/U грузятся по клику через fetch (мок маленькой таблицы).
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import { TaGamxCard } from '../TaGamxCard';
import {
  calcGAMX,
  calcGAMXFromRows,
  type GamxAgeRow,
} from '../../../../engines/strength-sport/strength-sport-gamx.engine';
import type { StrengthSportPlan } from '../../../../engines/strength-sport/strength-sport.types';

// 2–3 реальные строки из public/gamx (age 15, bw 81.0–81.2) — мок ленивой загрузки.
const AGE_ROWS: number[][] = [
  [15, 81, 264.068369891696, 0.141182194865159, 3.78758551512387],
  [15, 81.1, 264.19045889264, 0.141195219085583, 3.78509108935211],
  [15, 81.2, 264.312109028887, 0.141208244439066, 3.78259973742682],
];

const U17_ROWS: number[][] = [
  [15, 81, 181.157657785085, 0.148432211813046, 0.206061291788389],
  [15, 81.1, 181.250863809249, 0.14841651807479, 0.207252192392391],
  [15, 81.2, 181.343575530571, 0.148400826037669, 0.208441625466011],
];

const toRows = (raw: number[][]): GamxAgeRow[] => raw.map(([age, bw, mu, sigma, nu]) => ({ age, bw, mu, sigma, nu }));

function makePlan(age?: number, sex: 'male' | 'female' = 'male'): StrengthSportPlan {
  const workMax = { snatch: 100, cleanJerk: 125, clean: 120, backSquat: 170 };
  return {
    id: 'gamx-plan',
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 4,
    patternId: 'test',
    weeksData: [],
    workMax,
    rationale: [],
    inputSnapshot: {
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 4,
      daysPerWeek: 4,
      workMax,
      bodyweight: 81,
      sex,
      ...(age == null ? {} : { age }),
    },
  } as unknown as StrengthSportPlan;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('TaGamxCard: варианты GAMX', () => {
  it('показывает senior score без сети', () => {
    const { container } = render(<TaGamxCard plan={makePlan(15)} />);
    expect(container.querySelector('[data-ss="gamx-variants"]')).not.toBeNull();
    expect(container.querySelector('[data-ss="gamx-variants"]')?.getAttribute('data-gamx-active')).toBe('senior');

    const senior = calcGAMX(225, 81, 'male');
    expect(senior).not.toBeNull();
    expect(screen.getByText((senior as number).toFixed(2))).toBeInTheDocument();
    expect(container.querySelector('[data-gamx-score]')?.getAttribute('data-gamx-score')).toBe(
      (senior as number).toFixed(2),
    );
    expect(screen.getByText(/Вариант выбирает организатор соревнований/)).toBeInTheDocument();
  });

  it('по клику GAMX-A и GAMX-U грузит таблицу и показывает score', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      const body = String(url).includes('params-total-u17') ? U17_ROWS : AGE_ROWS;
      return { ok: true, status: 200, json: async () => body };
    });
    vi.stubGlobal('fetch', fetchMock);

    const { container } = render(<TaGamxCard plan={makePlan(15)} />);
    expect(fetchMock).not.toHaveBeenCalled();

    const scoreAttr = () => container.querySelector('[data-gamx-score]')?.getAttribute('data-gamx-score');

    const expectedA = calcGAMXFromRows(toRows(AGE_ROWS), 225, 81, 15);
    fireEvent.click(screen.getByRole('button', { name: 'GAMX-A' }));
    await waitFor(() => expect(scoreAttr()).toBe((expectedA as number).toFixed(2)));
    expect(container.querySelector('[data-ss="gamx-variants"]')?.getAttribute('data-gamx-active')).toBe('age_adjusted');

    const expectedU = calcGAMXFromRows(toRows(U17_ROWS), 225, 81, 15);
    fireEvent.click(screen.getByRole('button', { name: 'GAMX-U' }));
    await waitFor(() => expect(scoreAttr()).toBe((expectedU as number).toFixed(2)));
    expect(container.querySelector('[data-ss="gamx-variants"]')?.getAttribute('data-gamx-active')).toBe('u17');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('без возраста A/U17/M disabled с подсказкой', () => {
    render(<TaGamxCard plan={makePlan()} />);
    expect(screen.getByRole('button', { name: 'senior' })).not.toBeDisabled();
    for (const label of ['GAMX-A', 'GAMX-U', 'GAMX-M']) {
      const btn = screen.getByRole('button', { name: label });
      expect(btn).toBeDisabled();
      expect(btn).toHaveAttribute('title', 'нужен возраст');
    }
  });

  it('GAMX считается от ПМ, а тотал заявок показан отдельно', () => {
    const plan = makePlan(15);
    (plan as any).wlMeetPlan = { total: 230 };
    const { container } = render(<TaGamxCard plan={plan} />);
    const senior = calcGAMX(225, 81, 'male');
    expect(container.querySelector('[data-gamx-score]')?.getAttribute('data-gamx-score')).toBe(
      (senior as number).toFixed(2),
    );
    expect(screen.getByText('230 кг')).toBeInTheDocument();
  });

  it('показывает возрастные диапазоны, но не переключает вариант автоматически', () => {
    const { container } = render(<TaGamxCard plan={makePlan(30)} />);
    const hint = container.querySelector('[data-gamx-age-hint]');
    expect(hint).toBeTruthy();
    expect(hint!.textContent).toContain('GAMX-A 13–40');
    expect(hint!.textContent).toContain('GAMX-M 30–95');
    expect(container.querySelector('[data-ss="gamx-variants"]')?.getAttribute('data-gamx-active')).toBe('senior');
  });

  it('female masters: диапазон 30–90, не 30–95', () => {
    const { container } = render(<TaGamxCard plan={makePlan(30, 'female')} />);
    const hint = container.querySelector('[data-gamx-age-hint]')!;
    expect(hint.textContent).toContain('GAMX-M 30–90');
    expect(hint.textContent).not.toContain('30–95');
    expect(container.querySelector('[data-ss="gamx-variants"]')?.getAttribute('data-gamx-active')).toBe('senior');
  });

  it('age 15: подходит A и U17, без M', () => {
    const { container } = render(<TaGamxCard plan={makePlan(15)} />);
    const hint = container.querySelector('[data-gamx-age-hint]')!;
    expect(hint.textContent).toContain('GAMX-A 13–40');
    expect(hint.textContent).toContain('GAMX-U 7–20');
    expect(hint.textContent).not.toContain('GAMX-M');
  });

  it('вне диапазонов: честный текст, без автовыбора', () => {
    const { container } = render(<TaGamxCard plan={makePlan(96)} />);
    const hint = container.querySelector('[data-gamx-age-hint]')!;
    expect(hint.textContent).toContain('вне диапазонов');
    expect(container.querySelector('[data-ss="gamx-variants"]')?.getAttribute('data-gamx-active')).toBe('senior');
  });

  it('дробный возраст нормализуется до целого', () => {
    const { container } = render(<TaGamxCard plan={makePlan(30.4)} />);
    const hint = container.querySelector('[data-gamx-age-hint]')!;
    expect(hint.textContent).toContain('Возраст 30');
    expect(hint.textContent).toContain('GAMX-M 30–95');
  });

  it('не weightlifting или без массы/тотала — не рендерится', () => {
    const strongman = { ...makePlan(15), mode: 'strongman' } as unknown as StrengthSportPlan;
    const { container } = render(<TaGamxCard plan={strongman} />);
    expect(container.querySelector('[data-ss="gamx-variants"]')).toBeNull();

    const noBw = makePlan(15);
    (noBw.inputSnapshot as { bodyweight?: number }).bodyweight = 0;
    expect(render(<TaGamxCard plan={noBw} />).container.querySelector('[data-ss="gamx-variants"]')).toBeNull();
  });
});
