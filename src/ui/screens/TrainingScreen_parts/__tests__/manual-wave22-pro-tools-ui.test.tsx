/**
 * manual-wave22-pro-tools-ui.test.tsx — новые фичи карточек ручных PRO-инструментов (волна 22):
 *  - BbWeightCalibrationCard: явное «💾 Сохранить в профиль» (workMaxByExercise по id каталога
 *    через updateSection('training')), никакой записи в профиль на mount/apply/«Из дневника»/сброс;
 *    свежая установка не сохраняет seeded-демо-дефолты; нет id / пусто → disabled; ошибка
 *    updateSection → alert, профиль не повреждён; 44px/aria-label;
 *  - TravelWeekCard: режимы «Одна неделя» / «Диапазон недель», выбор from/to с нормализацией,
 *    числовые чипы from/to ≥44×44, суммарное превью, применение диапазона одним onChange,
 *    повтор — no-op без onChange; пустой диапазон (недели исчезли) → disabled/честный текст;
 *    single-режим сохраняет прежние атрибуты/поведение; 390px-safe, без select/checkbox;
 *  - ExecutionCorrectionsCard: ROM выставляет структурные pauseSeconds=1 (по умолчанию;
 *    существующее значение сохраняется)/stretchPhase=true у блоков, обновлённая честная
 *    подпись/статус без безусловного pauseSeconds=1, идемпотентность, 44px.
 */
import React, { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { BbWeightCalibrationCard } from '../BbWeightCalibrationCard';
import { TravelWeekCard } from '../TravelWeekCard';
import { ExecutionCorrectionsCard } from '../ExecutionCorrectionsCard';
import * as profileMgr from '../../../../core/profile-manager';
import { saveSessions } from '../../../../engines/workout-logger.engine';
import type { UserWeek } from '../../../../engines/user-program/user-program.types';

const PROFILE_KEY = 'he_profile_v2';

function makeWeeks(): UserWeek[] {
  return [1, 2].map((week) => ({
    week,
    phase: 'accumulation' as const,
    deload: false,
    sessions: [
      {
        id: `s-${week}`,
        name: `День ${week}`,
        focus: 'Upper / Lower',
        blocks: [
          {
            id: `bench-${week}`,
            type: 'compound' as const,
            exerciseName: 'Жим штанги лёжа',
            muscle: 'chest',
            role: 'primary' as const,
            sets: [
              { reps: 8, rir: 2, weight: week === 1 ? 80 : 90, weightMode: 'kg' as const, restSec: 120 },
              { reps: 8, rir: 2, weight: week === 1 ? 85 : 95, weightMode: 'kg' as const },
            ],
            warmupSets: [{ load: week === 1 ? 40 : 50, reps: 10 }],
          },
          {
            id: `squat-${week}`,
            type: 'compound' as const,
            exerciseName: 'Присед со штангой на спине',
            muscle: 'quads',
            role: 'primary' as const,
            sets: [{ reps: 6, rir: 2, weight: week === 1 ? 100 : 110, weightMode: 'kg' as const }],
          },
        ],
      },
    ],
  }));
}

function makeTravelWeeks(count = 3): UserWeek[] {
  return Array.from({ length: count }, (_, idx) => {
    const week = idx + 1;
    return {
      week,
      phase: 'accumulation' as const,
      deload: false,
      sessions: [
        {
          id: `ts-${week}`,
          name: `День ${week}`,
          focus: 'Upper',
          blocks: [
            {
              id: `bench-${week}`,
              type: 'compound' as const,
              exerciseName: 'Жим штанги лёжа',
              muscle: 'chest',
              role: 'primary' as const,
              sets: [
                { reps: 8, rir: 2, weight: 80 + idx * 5, weightMode: 'kg' as const },
                { reps: 5, rir: 1, weight: 70, weightMode: 'pct' as const, pctOf1RM: 0.7 },
              ],
              warmupSets: [{ load: 40, reps: 10 }],
            },
            {
              id: `row-${week}`,
              type: 'compound' as const,
              exerciseName: 'Тяга гантели в наклоне одной рукой',
              muscle: 'back',
              role: 'accessory' as const,
              sets: [{ reps: 10, rir: 2, weight: 30, weightMode: 'kg' as const }],
            },
          ],
        },
      ],
    };
  });
}

function makeUnknownOnlyWeeks(): UserWeek[] {
  return [
    {
      week: 1,
      phase: 'accumulation',
      deload: false,
      sessions: [
        {
          id: 's-unknown',
          name: 'День 1',
          focus: 'Chest',
          blocks: [
            {
              id: 'unknown-1',
              type: 'accessory',
              exerciseName: 'Упражнение вне каталога',
              muscle: 'chest',
              role: 'accessory',
              sets: [{ reps: 10, rir: 2, weight: 50, weightMode: 'kg' }],
            },
          ],
        },
      ],
    },
  ];
}

function seedProfile(): string {
  const raw = JSON.stringify({
    id: 'u-wave22',
    name: 'Тест',
    role: 'user',
    settings: {
      personal: { age: 31 },
      training: {
        pmBench: 100,
        workMaxByExercise: { old_ex: 42 },
      },
    },
  });
  localStorage.setItem(PROFILE_KEY, raw);
  return raw;
}

function saveDiaryBenchSession(): void {
  saveSessions([
    {
      sessionId: 'w22-diary-1',
      date: '2026-01-05',
      startTime: '10:00',
      endTime: '11:00',
      durationMin: 60,
      focus: 'Upper',
      exercises: [
        {
          exerciseId: 'bench_bar',
          exerciseName: 'Жим штанги лёжа',
          pattern: '',
          muscleGroup: 'chest',
          order: 0,
          sets: [{ setNumber: 1, weightKg: 80, reps: 8, rpe: 8, rir: 2, isPR: false, notes: '' }],
          totalVolume: 640,
          best1RM: 101,
          avgRPE: 8,
        },
      ],
      totalVolume: 640,
      totalSets: 1,
      totalReps: 8,
      avgIntensity: 8,
      prCount: 0,
      notes: '',
      mesocycleWeek: 1,
    } as never,
  ]);
}

function expectButtons44(container: HTMLElement) {
  for (const btn of Array.from(container.querySelectorAll('button'))) {
    expect(parseFloat(btn.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    expect(btn.getAttribute('type')).toBe('button');
  }
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  localStorage.clear();
});

describe('BbWeightCalibrationCard — сохранение весов в профиль (волна 22)', () => {
  it('mount/apply/«Из дневника»/сброс НЕ пишут в профиль; кнопка 44px/aria-label; пусто → disabled', () => {
    const raw = seedProfile();
    saveDiaryBenchSession();
    const updateSpy = vi.spyOn(profileMgr, 'updateProfile');
    const sectionSpy = vi.spyOn(profileMgr, 'updateSection');
    const onChange = vi.fn();
    const { container } = render(<BbWeightCalibrationCard weeks={makeWeeks()} onChange={onChange} />);

    // Mount: профиль не тронут.
    expect(updateSpy).not.toHaveBeenCalled();
    expect(sectionSpy).not.toHaveBeenCalled();
    expect(localStorage.getItem(PROFILE_KEY)).toBe(raw);

    fireEvent.click(container.querySelector('[data-manual-bb-weights-toggle]') as HTMLElement);
    const saveBtn = container.querySelector('[data-manual-bb-weights-profile-save]') as HTMLButtonElement;
    expect(saveBtn).toBeTruthy();
    expect(saveBtn.textContent).toContain('Сохранить в профиль');
    expect(saveBtn.style.minHeight).toBe('44px');
    expect(saveBtn.getAttribute('aria-label')).toBeTruthy();
    expect(saveBtn.disabled).toBe(true);
    expect(container.querySelector('select')).toBeNull();
    expect(container.querySelector('input[type="checkbox"]')).toBeNull();
    expectButtons44(container);
    const hint = container.querySelector('[data-manual-bb-weights-profile-hint]') as HTMLElement;
    expect(hint.textContent).toContain('id каталога');
    expect(hint.textContent).toContain('заполненных весов');

    const input = container.querySelector('[data-manual-bb-weight-input="Жим штанги лёжа"]') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '0' } });
    expect(saveBtn.disabled).toBe(true);
    fireEvent.change(input, { target: { value: '82,5' } });
    expect(input.value).toBe('82.5');
    expect(saveBtn.disabled).toBe(false);

    // «Применить реальные веса» — onChange, но НЕ профиль.
    fireEvent.click(container.querySelector('[data-manual-bb-weights-apply]') as HTMLButtonElement);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(updateSpy).not.toHaveBeenCalled();
    expect(sectionSpy).not.toHaveBeenCalled();
    expect(localStorage.getItem(PROFILE_KEY)).toBe(raw);

    // «Из дневника» — подстановка, но НЕ профиль.
    fireEvent.click(container.querySelector('[data-manual-bb-weights-diary]') as HTMLButtonElement);
    expect(updateSpy).not.toHaveBeenCalled();
    expect(sectionSpy).not.toHaveBeenCalled();
    expect(localStorage.getItem(PROFILE_KEY)).toBe(raw);

    // Сброс — НЕ профиль.
    fireEvent.click(container.querySelector('[data-manual-bb-weights-reset]') as HTMLButtonElement);
    expect(updateSpy).not.toHaveBeenCalled();
    expect(sectionSpy).not.toHaveBeenCalled();
    expect(localStorage.getItem(PROFILE_KEY)).toBe(raw);
  });

  it('клик «Сохранить в профиль»: workMaxByExercise по id каталога (без нулей/пустых), status ok, onChange не вызван', () => {
    seedProfile();
    const updateProfileSpy = vi.spyOn(profileMgr, 'updateProfile');
    const sectionSpy = vi.spyOn(profileMgr, 'updateSection');
    const onChange = vi.fn();
    const showToast = vi.fn();
    const { container } = render(
      <BbWeightCalibrationCard weeks={makeWeeks()} onChange={onChange} showToast={showToast} />,
    );
    fireEvent.click(container.querySelector('[data-manual-bb-weights-toggle]') as HTMLElement);

    const benchInput = container.querySelector('[data-manual-bb-weight-input="Жим штанги лёжа"]') as HTMLInputElement;
    const squatInput = container.querySelector(
      '[data-manual-bb-weight-input="Присед со штангой на спине"]',
    ) as HTMLInputElement;
    expect(benchInput).toBeTruthy();
    expect(squatInput).toBeTruthy();
    fireEvent.change(benchInput, { target: { value: '100' } });
    fireEvent.change(squatInput, { target: { value: '120' } });

    const saveBtn = container.querySelector('[data-manual-bb-weights-profile-save]') as HTMLButtonElement;
    expect(saveBtn.disabled).toBe(false);
    expect((container.querySelector('[data-manual-bb-weights-profile-hint]') as HTMLElement).textContent).toContain(
      '2',
    );
    fireEvent.click(saveBtn);

    expect(sectionSpy).toHaveBeenCalledTimes(1);
    expect(sectionSpy).toHaveBeenCalledWith('training', {
      workMaxByExercise: { old_ex: 42, bench_bar: 100, squat_bar: 120 },
    });
    expect(updateProfileSpy).not.toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
    const prof = profileMgr.getProfile();
    const workMax = prof.settings.training.workMaxByExercise || {};
    expect(workMax.old_ex).toBe(42);
    expect(workMax.bench_bar).toBe(100);
    expect(workMax.squat_bar).toBe(120);
    expect(Object.keys(workMax).sort()).toEqual(['bench_bar', 'old_ex', 'squat_bar']);
    // Прочие настройки профиля сохранены.
    expect(JSON.parse(localStorage.getItem(PROFILE_KEY) || '{}').settings.personal.age).toBe(31);

    const ok = container.querySelector('[data-manual-bb-weights-status="ok"]') as HTMLElement;
    expect(ok).toBeTruthy();
    expect(ok.getAttribute('role')).toBe('status');
    expect(ok.textContent).toContain('Сохранено в профиль: 2 упражнений');
    expect(ok.textContent).toContain('будущие сборки ББ-авто');
    expect(ok.textContent).toContain('не пересобирается');
    expect(showToast).toHaveBeenCalledTimes(1);
    expect(showToast.mock.calls[0][0]).toContain('Сохранено в профиль');
  });

  it('свежая установка (нет he_profile_v2): сохраняет workMaxByExercise без seeded-демо-дефолтов профиля', () => {
    expect(localStorage.getItem(PROFILE_KEY)).toBeNull();
    expect(profileMgr.hasStoredProfile()).toBe(false);
    const updateProfileSpy = vi.spyOn(profileMgr, 'updateProfile');
    const sectionSpy = vi.spyOn(profileMgr, 'updateSection');
    const onChange = vi.fn();
    const showToast = vi.fn();
    const { container } = render(
      <BbWeightCalibrationCard weeks={makeWeeks()} onChange={onChange} showToast={showToast} />,
    );
    fireEvent.click(container.querySelector('[data-manual-bb-weights-toggle]') as HTMLElement);

    const benchInput = container.querySelector('[data-manual-bb-weight-input="Жим штанги лёжа"]') as HTMLInputElement;
    const squatInput = container.querySelector(
      '[data-manual-bb-weight-input="Присед со штангой на спине"]',
    ) as HTMLInputElement;
    fireEvent.change(benchInput, { target: { value: '100' } });
    fireEvent.change(squatInput, { target: { value: '120' } });
    fireEvent.click(container.querySelector('[data-manual-bb-weights-profile-save]') as HTMLButtonElement);

    expect(sectionSpy).toHaveBeenCalledTimes(1);
    expect(updateProfileSpy).not.toHaveBeenCalled();
    const raw = JSON.parse(localStorage.getItem(PROFILE_KEY) || '{}');
    // Сохранена только секция training с максимумами по id каталога.
    expect(Object.keys(raw.settings)).toEqual(['training']);
    expect(raw.settings.training.workMaxByExercise).toEqual({ bench_bar: 100, squat_bar: 120 });
    // Демо-дефолты seededDefaultProfile (30 лет / 70 кг / 15% / демо-ПМ и workMax) не утекли.
    expect(raw.settings.personal).toBeUndefined();
    expect(raw.settings.personal?.age).toBeUndefined();
    expect(raw.settings.personal?.weight).toBeUndefined();
    expect(raw.settings.personal?.bodyFat).toBeUndefined();
    expect(raw.settings.training.pmSquat).toBeUndefined();
    expect(raw.settings.training.pmBench).toBeUndefined();
    expect(raw.settings.training.pmDeadlift).toBeUndefined();
    expect(raw.settings.training.workMax).toBeUndefined();
    expect(raw.settings.training.level).toBeUndefined();
    expect(raw.settings.training.daysPerWeek).toBeUndefined();
    expect(raw.settings.nutrition).toBeUndefined();
    // Обратное чтение getProfile() подтверждает сохранённые значения.
    expect(profileMgr.getProfile().settings.training.workMaxByExercise).toEqual({ bench_bar: 100, squat_bar: 120 });
    const ok = container.querySelector('[data-manual-bb-weights-status="ok"]') as HTMLElement;
    expect(ok).toBeTruthy();
    expect(ok.getAttribute('role')).toBe('status');
    expect(ok.textContent).toContain('Сохранено в профиль: 2 упражнений');
    expect(showToast).toHaveBeenCalledTimes(1);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('нет упражнений с id каталога: кнопка disabled, подсказка, профиль не изменён', () => {
    const raw = seedProfile();
    const updateSpy = vi.spyOn(profileMgr, 'updateProfile');
    const sectionSpy = vi.spyOn(profileMgr, 'updateSection');
    const { container } = render(<BbWeightCalibrationCard weeks={makeUnknownOnlyWeeks()} onChange={vi.fn()} />);
    fireEvent.click(container.querySelector('[data-manual-bb-weights-toggle]') as HTMLElement);
    const input = container.querySelector(
      '[data-manual-bb-weight-input="Упражнение вне каталога"]',
    ) as HTMLInputElement;
    expect(input).toBeTruthy();
    fireEvent.change(input, { target: { value: '60' } });

    const saveBtn = container.querySelector('[data-manual-bb-weights-profile-save]') as HTMLButtonElement;
    expect(saveBtn.disabled).toBe(true);
    const hint = container.querySelector('[data-manual-bb-weights-profile-hint]') as HTMLElement;
    expect(hint.textContent).toContain('Нет упражнений с id каталога и заполненных весов');
    // «Применить» доступно (вес есть), но профиль не пишется.
    expect((container.querySelector('[data-manual-bb-weights-apply]') as HTMLButtonElement).disabled).toBe(false);
    expect(updateSpy).not.toHaveBeenCalled();
    expect(sectionSpy).not.toHaveBeenCalled();
    expect(localStorage.getItem(PROFILE_KEY)).toBe(raw);
  });

  it('pct-only упражнение (нет kg-опоры): кнопка disabled, профиль не изменён', () => {
    const raw = seedProfile();
    const updateSpy = vi.spyOn(profileMgr, 'updateProfile');
    const sectionSpy = vi.spyOn(profileMgr, 'updateSection');
    const weeks: UserWeek[] = [
      {
        week: 1,
        phase: 'accumulation',
        deload: false,
        sessions: [
          {
            id: 's-pct',
            name: 'День 1',
            focus: 'Upper',
            blocks: [
              {
                id: 'bench-pct',
                type: 'compound',
                exerciseName: 'Жим штанги лёжа',
                muscle: 'chest',
                role: 'primary',
                sets: [{ reps: 5, rir: 1, weight: 100, weightMode: 'pct', pctOf1RM: 0.8 }],
              },
            ],
          },
        ],
      },
    ];
    const { container } = render(<BbWeightCalibrationCard weeks={weeks} onChange={vi.fn()} />);
    fireEvent.click(container.querySelector('[data-manual-bb-weights-toggle]') as HTMLElement);
    const input = container.querySelector('[data-manual-bb-weight-input="Жим штанги лёжа"]') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '120' } });
    const saveBtn = container.querySelector('[data-manual-bb-weights-profile-save]') as HTMLButtonElement;
    expect(saveBtn.disabled).toBe(true);
    expect(updateSpy).not.toHaveBeenCalled();
    expect(sectionSpy).not.toHaveBeenCalled();
    expect(localStorage.getItem(PROFILE_KEY)).toBe(raw);
  });

  it('updateSection бросает → alert «Не удалось сохранить веса в профиль», профиль не повреждён, onChange не вызван', () => {
    const raw = seedProfile();
    const sectionSpy = vi.spyOn(profileMgr, 'updateSection').mockImplementation(() => {
      throw new Error('storage denied');
    });
    const onChange = vi.fn();
    const { container } = render(<BbWeightCalibrationCard weeks={makeWeeks()} onChange={onChange} />);
    fireEvent.click(container.querySelector('[data-manual-bb-weights-toggle]') as HTMLElement);
    const benchInput = container.querySelector('[data-manual-bb-weight-input="Жим штанги лёжа"]') as HTMLInputElement;
    fireEvent.change(benchInput, { target: { value: '100' } });
    fireEvent.click(container.querySelector('[data-manual-bb-weights-profile-save]') as HTMLButtonElement);

    expect(sectionSpy).toHaveBeenCalledTimes(1);
    const alert = container.querySelector('[data-manual-bb-weights-status="error"]') as HTMLElement;
    expect(alert).toBeTruthy();
    expect(alert.getAttribute('role')).toBe('alert');
    expect(alert.textContent).toContain('Не удалось сохранить веса в профиль');
    expect(container.querySelector('[data-manual-bb-weights-status="ok"]')).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
    expect(localStorage.getItem(PROFILE_KEY)).toBe(raw);
    expect(profileMgr.getProfile().settings.training.workMaxByExercise).toEqual({ old_ex: 42 });
  });

  it('updateSection молча не записал (noop) → alert по обратному чтению, без ложного успеха', () => {
    const raw = seedProfile();
    vi.spyOn(profileMgr, 'updateSection').mockImplementation((() => undefined) as never);
    const { container } = render(<BbWeightCalibrationCard weeks={makeWeeks()} onChange={vi.fn()} />);
    fireEvent.click(container.querySelector('[data-manual-bb-weights-toggle]') as HTMLElement);
    const benchInput = container.querySelector('[data-manual-bb-weight-input="Жим штанги лёжа"]') as HTMLInputElement;
    fireEvent.change(benchInput, { target: { value: '100' } });
    fireEvent.click(container.querySelector('[data-manual-bb-weights-profile-save]') as HTMLButtonElement);

    const alert = container.querySelector('[data-manual-bb-weights-status="error"]') as HTMLElement;
    expect(alert).toBeTruthy();
    expect(alert.getAttribute('role')).toBe('alert');
    expect(alert.textContent).toContain('Не удалось сохранить веса в профиль');
    expect(container.querySelector('[data-manual-bb-weights-status="ok"]')).toBeNull();
    expect(localStorage.getItem(PROFILE_KEY)).toBe(raw);
  });
});

function TravelHarness({
  initial,
  onChangeSpy,
  showToast,
}: {
  initial: UserWeek[];
  onChangeSpy?: (weeks: UserWeek[]) => void;
  showToast?: (msg: string) => void;
}) {
  const [weeks, setWeeks] = useState(initial);
  return (
    <TravelWeekCard
      weeks={weeks}
      onChange={(next) => {
        onChangeSpy?.(next);
        setWeeks(next);
      }}
      showToast={showToast}
      level="intermediate"
    />
  );
}

describe('TravelWeekCard — диапазон недель N–M (волна 22)', () => {
  it('переключение режима: range-чипы from/to, нормализация from<=to, превью, применение одним onChange, повтор no-op', () => {
    const initial = makeTravelWeeks(3);
    const snapshot = JSON.parse(JSON.stringify(initial));
    const spy = vi.fn();
    const { container } = render(<TravelHarness initial={initial} onChangeSpy={spy} />);
    fireEvent.click(container.querySelector('[data-manual-bb-travel-toggle]') as HTMLElement);

    const singleMode = container.querySelector('[data-manual-bb-travel-mode="single"]') as HTMLButtonElement;
    const rangeMode = container.querySelector('[data-manual-bb-travel-mode="range"]') as HTMLButtonElement;
    expect(singleMode).toBeTruthy();
    expect(rangeMode).toBeTruthy();
    expect(singleMode.getAttribute('aria-pressed')).toBe('true');
    expect(rangeMode.getAttribute('aria-pressed')).toBe('false');
    expect(container.querySelector('[data-manual-bb-travel-week="2"]')).toBeTruthy();
    expect(container.querySelector('[data-manual-bb-travel-from="1"]')).toBeNull();
    expect(container.querySelector('select')).toBeNull();
    expect(container.querySelector('input[type="checkbox"]')).toBeNull();
    expectButtons44(container);

    fireEvent.click(rangeMode);
    expect(rangeMode.getAttribute('aria-pressed')).toBe('true');
    expect(singleMode.getAttribute('aria-pressed')).toBe('false');
    expect(container.querySelector('[data-manual-bb-travel-week="2"]')).toBeNull();
    // По умолчанию диапазон: с текущей недели (1) по последнюю (3).
    expect(container.querySelector('[data-manual-bb-travel-from="1"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(container.querySelector('[data-manual-bb-travel-to="3"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(container.querySelectorAll('[data-manual-bb-travel-from]').length).toBe(3);
    expect(container.querySelectorAll('[data-manual-bb-travel-to]').length).toBe(3);
    // Числовые чипы from/to — не меньше 44×44 (голое число + padding не гарантирует ширину).
    for (const chip of Array.from(
      container.querySelectorAll<HTMLElement>('[data-manual-bb-travel-from], [data-manual-bb-travel-to]'),
    )) {
      expect(parseFloat(chip.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
      expect(parseFloat(chip.style.minWidth || '0')).toBeGreaterThanOrEqual(44);
      expect(chip.style.minWidth).toBe('44px');
    }
    expect(
      (container.querySelector('[data-manual-bb-travel-preview]') as HTMLElement).getAttribute(
        'data-manual-bb-travel-preview',
      ),
    ).toBe('0');
    expectButtons44(container);

    // Сначала «с=2», затем «по=1» (меньше текущей «с») → границы свопаются: 1–2.
    fireEvent.click(container.querySelector('[data-manual-bb-travel-from="2"]') as HTMLElement);
    expect(container.querySelector('[data-manual-bb-travel-from="2"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(container.querySelector('[data-manual-bb-travel-to="3"]')?.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(container.querySelector('[data-manual-bb-travel-to="1"]') as HTMLElement);
    expect(container.querySelector('[data-manual-bb-travel-from="1"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(container.querySelector('[data-manual-bb-travel-to="2"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(container.querySelector('[data-manual-bb-travel-from="2"]')?.getAttribute('aria-pressed')).toBe('false');

    // Инвентарь dumbbell: по 1 замене (жим) на неделю → за 1–2 = 2.
    fireEvent.click(container.querySelector('[data-manual-bb-travel-equip="dumbbell"]') as HTMLElement);
    const preview = container.querySelector('[data-manual-bb-travel-preview]') as HTMLElement;
    expect(preview.getAttribute('data-manual-bb-travel-preview')).toBe('2');
    expect(preview.textContent).toContain('недели 1–2');
    expect(preview.textContent).toContain('недель: 2');
    const adapt = container.querySelector('[data-manual-bb-travel-adapt]') as HTMLButtonElement;
    expect(adapt.disabled).toBe(false);
    expect(adapt.textContent).toContain('Адаптировать недели 1–2');
    expect(adapt.getAttribute('aria-label')).toContain('недели 1–2');

    fireEvent.click(adapt);
    expect(spy).toHaveBeenCalledTimes(1);
    const next = spy.mock.calls[0][0] as UserWeek[];
    // Исходные недели не мутированы.
    expect(JSON.parse(JSON.stringify(initial))).toEqual(snapshot);
    // Недели 1 и 2 адаптированы, неделя 3 не тронута.
    for (const idx of [0, 1]) {
      const bench = next[idx].sessions[0].blocks[0];
      expect(bench.exerciseName).toBe('Жим гантелей лёжа');
      expect(bench.travelAdaptedWeek).toBe(idx + 1);
      expect(bench.sets[0].weight).toBe(Math.max(2, Math.round((80 + idx * 5) * 0.7 * 2) / 2));
      // pct-сет не масштабируется.
      expect(bench.sets[1].weight).toBe(70);
      expect(bench.sets[1].pctOf1RM).toBe(0.7);
      const row = next[idx].sessions[0].blocks[1];
      expect(row.exerciseName).toBe('Тяга гантели в наклоне одной рукой');
      expect(row.travelAdaptedWeek).toBeUndefined();
    }
    expect(next[2]).toEqual(snapshot[2]);

    const ok = container.querySelector('[data-manual-bb-travel-status="ok"]') as HTMLElement;
    expect(ok).toBeTruthy();
    expect(ok.getAttribute('role')).toBe('status');
    expect(ok.textContent).toContain('Недели 1–2 адаптированы');

    // Повтор с тем же инвентарём: replaced 0, onChange не вызывается, info-статус.
    fireEvent.click(container.querySelector('[data-manual-bb-travel-adapt]') as HTMLButtonElement);
    expect(spy).toHaveBeenCalledTimes(1);
    const info = container.querySelector('[data-manual-bb-travel-status="info"]') as HTMLElement;
    expect(info).toBeTruthy();
    expect(info.getAttribute('role')).toBe('status');
    expect(info.textContent).toContain('уже совместимы');
  });

  it('single-режим сохраняет прежнее поведение/атрибуты (неделя 2, превью 1, повтор no-op)', () => {
    const initial = makeTravelWeeks(3);
    const snapshot = JSON.parse(JSON.stringify(initial));
    const spy = vi.fn();
    const { container } = render(<TravelHarness initial={initial} onChangeSpy={spy} />);
    fireEvent.click(container.querySelector('[data-manual-bb-travel-toggle]') as HTMLElement);

    fireEvent.click(container.querySelector('[data-manual-bb-travel-week="2"]') as HTMLElement);
    expect(container.querySelector('[data-manual-bb-travel-week="2"]')?.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(container.querySelector('[data-manual-bb-travel-equip="dumbbell"]') as HTMLElement);
    const preview = container.querySelector('[data-manual-bb-travel-preview]') as HTMLElement;
    expect(preview.getAttribute('data-manual-bb-travel-preview')).toBe('1');
    expect(preview.textContent).toContain('неделя 2');

    const adapt = container.querySelector('[data-manual-bb-travel-adapt]') as HTMLButtonElement;
    expect(adapt.textContent).toContain('Адаптировать неделю 2');
    fireEvent.click(adapt);
    expect(spy).toHaveBeenCalledTimes(1);
    const next = spy.mock.calls[0][0] as UserWeek[];
    expect(JSON.parse(JSON.stringify(initial))).toEqual(snapshot);
    expect(next[0]).toEqual(snapshot[0]);
    expect(next[1].sessions[0].blocks[0].exerciseName).toBe('Жим гантелей лёжа');
    expect(next[1].sessions[0].blocks[0].travelAdaptedWeek).toBe(2);
    expect(next[2]).toEqual(snapshot[2]);
    const ok = container.querySelector('[data-manual-bb-travel-status="ok"]') as HTMLElement;
    expect(ok.textContent).toContain('Неделя 2 адаптирована');

    fireEvent.click(container.querySelector('[data-manual-bb-travel-adapt]') as HTMLButtonElement);
    expect(spy).toHaveBeenCalledTimes(1);
    const info = container.querySelector('[data-manual-bb-travel-status="info"]') as HTMLElement;
    expect(info.textContent).toContain('уже совместима');
  });

  it('range-режим: недели пропали (rerender с пустым weeks) → disabled/честный текст; кнопки ≥44px и без select', () => {
    const onChange = vi.fn();
    const { container, rerender } = render(
      <TravelWeekCard weeks={makeTravelWeeks(2)} onChange={onChange} level="intermediate" />,
    );
    fireEvent.click(container.querySelector('[data-manual-bb-travel-toggle]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-manual-bb-travel-mode="range"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-manual-bb-travel-equip="dumbbell"]') as HTMLElement);
    const adapt = () => container.querySelector('[data-manual-bb-travel-adapt]') as HTMLButtonElement;
    // from=1, to=2 по умолчанию → есть недели; кнопка активна.
    expect(adapt().disabled).toBe(false);
    expect(container.querySelector('[data-manual-bb-travel-from="1"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(container.querySelector('[data-manual-bb-travel-to="2"]')?.getAttribute('aria-pressed')).toBe('true');

    // Тот же инстанс карточки, но недели исчезли: выбранный диапазон 1–2 вне недель.
    rerender(<TravelWeekCard weeks={[]} onChange={onChange} level="intermediate" />);
    expect(adapt().disabled).toBe(true);
    fireEvent.click(adapt());
    expect(onChange).not.toHaveBeenCalled();
    const empty = container.querySelector('[data-manual-bb-travel-preview]') as HTMLElement;
    expect(empty.getAttribute('data-manual-bb-travel-preview')).toBe('0');
    expect(empty.textContent).toContain('В диапазоне');
    expect(empty.textContent).toContain('нет недель программы');
    expect(container.querySelectorAll('[data-manual-bb-travel-from]').length).toBe(0);
    expect(container.querySelectorAll('[data-manual-bb-travel-to]').length).toBe(0);
    expect(adapt().textContent).toContain('Адаптировать недели 1–1');
    expectButtons44(container);
    expect(container.querySelector('select')).toBeNull();
    expect(container.querySelector('input[type="checkbox"]')).toBeNull();
  });
});

function CorrectionsHarness({
  initial,
  onChangeSpy,
}: {
  initial: UserWeek[];
  onChangeSpy?: (weeks: UserWeek[]) => void;
}) {
  const [weeks, setWeeks] = useState(initial);
  return (
    <ExecutionCorrectionsCard
      weeks={weeks}
      onChange={(next) => {
        onChangeSpy?.(next);
        setWeeks(next);
      }}
    />
  );
}

describe('ExecutionCorrectionsCard — структурные ROM-флаги (волна 22)', () => {
  it('ROM: обновлённая честная подпись, применение выставляет pauseSeconds=1/stretchPhase=true, идемпотентность, 44px', () => {
    const initial = makeWeeks();
    const snapshot = JSON.parse(JSON.stringify(initial));
    const spy = vi.fn();
    const { container } = render(<CorrectionsHarness initial={initial} onChangeSpy={spy} />);
    fireEvent.click(container.querySelector('[data-manual-bb-correction-toggle]') as HTMLElement);

    // Обновлённая честная подпись: ROM — структурный флаг, 1 с только по умолчанию,
    // существующее значение pauseSeconds сохраняется; старой формулировки «в ручном контуре» нет.
    expect(container.textContent).toContain('ROM');
    expect(container.textContent).toContain('структурный флаг');
    expect(container.textContent).toContain('pauseSeconds=1');
    expect(container.textContent).toContain('stretchPhase=true');
    expect(container.textContent).toContain('по умолчанию');
    expect(container.textContent).toContain('существующее значение pauseSeconds сохраняется');
    expect(container.textContent).not.toContain('пауза 1 с в растянутой');
    expect(container.textContent).not.toContain('В ручном контуре ROM');
    expect(container.querySelector('select')).toBeNull();
    expect(container.querySelector('input[type="checkbox"]')).toBeNull();
    expectButtons44(container);

    fireEvent.click(container.querySelector('[data-manual-bb-correction-ex="Жим штанги лёжа"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-manual-bb-correction-type="modifyROM"]') as HTMLElement);
    expect(container.textContent).toContain('структурный флаг pauseSeconds/stretchPhase');
    // Значение пусто → дефолт «пауза 1с в растянутой».
    fireEvent.click(container.querySelector('[data-manual-bb-correction-apply]') as HTMLButtonElement);

    expect(spy).toHaveBeenCalledTimes(1);
    const next = spy.mock.calls[0][0] as UserWeek[];
    expect(JSON.parse(JSON.stringify(initial))).toEqual(snapshot);
    for (const wk of next) {
      const bench = wk.sessions[0].blocks[0];
      expect(bench.pauseSeconds).toBe(1);
      expect(bench.stretchPhase).toBe(true);
      expect(bench.comment).toContain('🧬 PROF пауза 1с в растянутой');
      expect(bench.technique).toContain('пауза 1с в растянутой');
      const squat = wk.sessions[0].blocks[1];
      expect(squat.pauseSeconds).toBeUndefined();
      expect(squat.stretchPhase).toBeUndefined();
      expect(squat.comment).toBeUndefined();
    }
    expect(initial[0].sessions[0].blocks[0].pauseSeconds).toBeUndefined();

    const ok = container.querySelector('[data-manual-bb-correction-status="ok"]') as HTMLElement;
    expect(ok).toBeTruthy();
    expect(ok.getAttribute('role')).toBe('status');
    expect(ok.textContent).toContain('Затронуто упражнений: 2');
    expect(ok.textContent).toContain('структурный флаг (pauseSeconds/stretchPhase)');
    expect(ok.textContent).toContain('по умолчанию 1 с');
    expect(ok.textContent).toContain('существующее значение pauseSeconds сохраняется');
    expect(ok.textContent).not.toContain('ROM: пауза 1 с в растянутой');

    // Повтор: уже применено → onChange не вызывается, маркер/поля не дублируются.
    fireEvent.click(container.querySelector('[data-manual-bb-correction-apply]') as HTMLButtonElement);
    expect(spy).toHaveBeenCalledTimes(1);
    const info = container.querySelector('[data-manual-bb-correction-status="info"]') as HTMLElement;
    expect(info).toBeTruthy();
    expect(info.getAttribute('role')).toBe('status');
    expect(info.textContent).toContain('Изменений нет');
    expectButtons44(container);
  });

  it('ROM на блоке с существующим pauseSeconds=2: значение сохраняется, статус не обещает безусловный pauseSeconds=1', () => {
    const initial = makeWeeks();
    initial[0].sessions[0].blocks[0].pauseSeconds = 2;
    const spy = vi.fn();
    const { container } = render(<CorrectionsHarness initial={initial} onChangeSpy={spy} />);
    fireEvent.click(container.querySelector('[data-manual-bb-correction-toggle]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-manual-bb-correction-ex="Жим штанги лёжа"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-manual-bb-correction-type="modifyROM"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-manual-bb-correction-apply]') as HTMLButtonElement);

    expect(spy).toHaveBeenCalledTimes(1);
    const next = spy.mock.calls[0][0] as UserWeek[];
    // Неделя 1: существующая пауза 2 с не перетёрта; stretchPhase выставлен.
    expect(next[0].sessions[0].blocks[0].pauseSeconds).toBe(2);
    expect(next[0].sessions[0].blocks[0].stretchPhase).toBe(true);
    // Неделя 2: паузы не было → дефолт 1 с.
    expect(next[1].sessions[0].blocks[0].pauseSeconds).toBe(1);
    expect(next[1].sessions[0].blocks[0].stretchPhase).toBe(true);

    const ok = container.querySelector('[data-manual-bb-correction-status="ok"]') as HTMLElement;
    expect(ok).toBeTruthy();
    expect(ok.getAttribute('role')).toBe('status');
    expect(ok.textContent).toContain('по умолчанию 1 с');
    expect(ok.textContent).toContain('существующее значение pauseSeconds сохраняется');
    expect(ok.textContent).not.toContain('ROM: пауза 1 с в растянутой');
    expect(container.textContent).not.toContain('структурный флаг паузы 1 с');
    expect(container.textContent).toContain('существующее значение pauseSeconds сохраняется');
  });
});
