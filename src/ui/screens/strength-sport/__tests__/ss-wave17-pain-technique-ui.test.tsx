/**
 * ss-wave17-pain-technique-ui.test.tsx — волна 17 (UI ТА/стронг):
 *  - P2-4: явная кнопка «0 — боли нет» и первое движение слайдера из null фиксируют
 *    измеренный 0/10; сохранение в localStorage[SS_PAIN_LOG_KEY] — прежний плоский формат;
 *    событие he-ss-pain-updated только после успешного сохранения (сброс замера — без события
 *    и без изменения сохранённой записи до «Сохранить отметку»);
 *  - P3-6: tempo из плана (exercise.tempo / workSets[].tempo) доходит до карточки техники
 *    строкой «Темп плана», не подменяя профильный guidance; без tempo — прежний профильный темп.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { StrengthPainAdvisoryCard } from '../StrengthPainAdvisoryCard';
import { StrengthTechniqueCard } from '../StrengthTechniqueCard';
import {
  SS_PAIN_LOG_KEY,
  assessPainSS,
} from '../../../../engines/strength-sport/strength-sport-safety-advisory.engine';
import { getExerciseInstructions } from '../../../../engines/strength-sport/strength-sport-exercise-instructions.engine';
import type { StrengthSportPlan } from '../../../../engines/strength-sport/strength-sport.types';

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

function readSaved(): any {
  const raw = localStorage.getItem(SS_PAIN_LOG_KEY);
  expect(raw).toBeTruthy();
  return JSON.parse(raw as string);
}

describe('P2-4: измеренный 0/10 боли из «не заполнено»', () => {
  it('старт с null: кнопка pain-during-zero ставит 0, сохранение пишет during010=0 и зелёный с «утро не замерено»', () => {
    const updated = vi.fn();
    window.addEventListener('he-ss-pain-updated', updated);
    try {
      const { container } = render(<StrengthPainAdvisoryCard defaultOpen />);
      const during = screen.getByLabelText('Боль во время нагрузки, 0–10') as HTMLInputElement;
      const morning = screen.getByLabelText('Боль на следующее утро, 0–10') as HTMLInputElement;
      expect(during.value).toBe('0');
      expect(morning.value).toBe('0');
      expect(container.textContent).toContain('Боль-мониторинг: не заполнен');

      const zeroBtn = container.querySelector('[data-ss="pain-during-zero"]') as HTMLButtonElement;
      expect(zeroBtn).toBeTruthy();
      expect(zeroBtn.getAttribute('type')).toBe('button');
      expect(zeroBtn.getAttribute('aria-label') || '').toContain('0 — боли нет');
      expect(zeroBtn.getAttribute('aria-pressed')).toBe('false');
      expect(parseFloat(zeroBtn.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
      expect(zeroBtn.textContent || '').toContain('0 — боли нет');

      fireEvent.click(zeroBtn);
      expect(zeroBtn.getAttribute('aria-pressed')).toBe('true');
      expect(container.textContent).toContain('0/10');
      expect(container.textContent).toMatch(/утро не замерено/i);
      expect(updated).not.toHaveBeenCalled();

      fireEvent.click(screen.getByRole('button', { name: 'Сохранить отметку боли' }));
      const saved = readSaved();
      expect(saved).toEqual({
        location: '',
        during010: 0,
        nextMorning010: null,
        nightPain: false,
        sharp: false,
        weeksRising: false,
        flags: { acutePain: false, swelling: false, numbness: false, jointClickPain: false },
        morningStiffness: null,
        plyoTolerated: null,
      });
      const verdict = assessPainSS({
        location: saved.location,
        during010: saved.during010,
        nextMorning010: saved.nextMorning010,
        nightPain: saved.nightPain,
        sharp: saved.sharp,
        weeksRising: saved.weeksRising,
      });
      expect(verdict.tested).toBe(true);
      expect(verdict.level).toBe('green');
      expect(verdict.text).toMatch(/утро не замерено/i);
      expect(updated).toHaveBeenCalledTimes(1);

      // «Сбросить замер» возвращает null, но не шлёт событие и не меняет сохранённую запись.
      fireEvent.click(screen.getByRole('button', { name: 'Сбросить замер боли во время нагрузки' }));
      expect(zeroBtn.getAttribute('aria-pressed')).toBe('false');
      expect(container.textContent).toContain('не заполнено (0–10)');
      expect(container.textContent).toContain('Боль-мониторинг: не заполнен');
      expect(updated).toHaveBeenCalledTimes(1);
      expect(readSaved().during010).toBe(0);

      fireEvent.click(zeroBtn);
      expect(zeroBtn.getAttribute('aria-pressed')).toBe('true');
      fireEvent.click(screen.getByRole('button', { name: 'Сохранить отметку боли' }));
      expect(readSaved().during010).toBe(0);
      expect(updated).toHaveBeenCalledTimes(2);
    } finally {
      window.removeEventListener('he-ss-pain-updated', updated);
    }
  });

  it('утро: pain-morning-zero ставит 0; с обоими 0 — зелёный «нагрузку можно»', () => {
    const { container } = render(<StrengthPainAdvisoryCard defaultOpen />);
    const zeroMorning = container.querySelector('[data-ss="pain-morning-zero"]') as HTMLButtonElement;
    expect(zeroMorning).toBeTruthy();
    expect(zeroMorning.getAttribute('type')).toBe('button');
    expect(zeroMorning.getAttribute('aria-label') || '').toContain('0 — боли нет');
    expect(zeroMorning.getAttribute('aria-pressed')).toBe('false');
    expect(parseFloat(zeroMorning.style.minHeight || '0')).toBeGreaterThanOrEqual(44);

    fireEvent.click(zeroMorning);
    expect(zeroMorning.getAttribute('aria-pressed')).toBe('true');
    expect(container.textContent).toContain('0/10');
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить отметку боли' }));
    let saved = readSaved();
    expect(saved.nextMorning010).toBe(0);
    expect(saved.during010).toBeNull();
    const partial = assessPainSS(saved);
    expect(partial.tested).toBe(true);
    expect(partial.text).toMatch(/«во время» не замерено/i);

    const zeroDuring = container.querySelector('[data-ss="pain-during-zero"]') as HTMLButtonElement;
    fireEvent.click(zeroDuring);
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить отметку боли' }));
    saved = readSaved();
    expect(saved.during010).toBe(0);
    expect(saved.nextMorning010).toBe(0);
    const green = assessPainSS(saved);
    expect(green.tested).toBe(true);
    expect(green.level).toBe('green');
    expect(green.text).toContain('0/10 днём, 0/10 утром');
    expect(green.text).toContain('нагрузку можно');

    // сброс утра → снова null без события; сохранённая запись меняется только после save
    const updated = vi.fn();
    window.addEventListener('he-ss-pain-updated', updated);
    try {
      fireEvent.click(screen.getByRole('button', { name: 'Сбросить замер боли на следующее утро' }));
      expect(zeroMorning.getAttribute('aria-pressed')).toBe('false');
      expect(updated).not.toHaveBeenCalled();
      expect(readSaved().nextMorning010).toBe(0);

      fireEvent.click(screen.getByRole('button', { name: 'Сохранить отметку боли' }));
      expect(readSaved().nextMorning010).toBeNull();
      expect(readSaved().during010).toBe(0);
      expect(updated).toHaveBeenCalledTimes(1);
    } finally {
      window.removeEventListener('he-ss-pain-updated', updated);
    }
  });

  it('первое движение слайдера из null (pointerDown/keyDown) фиксирует 0/10', () => {
    const { container } = render(<StrengthPainAdvisoryCard defaultOpen />);
    const during = screen.getByLabelText('Боль во время нагрузки, 0–10') as HTMLInputElement;
    expect(container.textContent).toContain('Боль-мониторинг: не заполнен');

    fireEvent.pointerDown(during);
    expect(container.textContent).toContain('0/10');
    expect(container.textContent).toMatch(/утро не замерено/i);
    expect(container.querySelector('[data-ss="pain-during-zero"]')?.getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(screen.getByRole('button', { name: 'Сбросить замер боли во время нагрузки' }));
    expect(container.textContent).toContain('Боль-мониторинг: не заполнен');

    const morning = screen.getByLabelText('Боль на следующее утро, 0–10') as HTMLInputElement;
    fireEvent.keyDown(morning, { key: 'Home' });
    expect(container.querySelector('[data-ss="pain-morning-zero"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(container.textContent).toContain('0/10');
  });
});

function tempoPlan(
  opts: { tempo?: string; workTempo?: string; restSeconds?: number; id?: string; name?: string } = {},
): StrengthSportPlan {
  return {
    id: 'p-wave17-tempo',
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 1,
    patternId: 'pattern-3',
    weeksData: [
      {
        week: 1,
        phase: 'accumulation',
        deload: false,
        sessions: [
          {
            day: 1,
            week: 1,
            sessionTag: 'snatch_day',
            character: 'тяж',
            exercises: [
              {
                id: opts.id || 'back_squat',
                name: opts.name || 'Присед со штангой',
                group: 'legs',
                pattern: 'squat',
                role: 'primary',
                character: 'тяж',
                sets: 1,
                reps: '3',
                rir: 2,
                weight: 100,
                workSets: [
                  {
                    reps: 3,
                    rir: 2,
                    weight: 100,
                    ...(opts.workTempo ? { tempo: opts.workTempo } : {}),
                  },
                ],
                ...(opts.tempo ? { tempo: opts.tempo } : {}),
                ...(opts.restSeconds ? { restSeconds: opts.restSeconds } : {}),
              },
            ],
          },
        ],
      },
    ],
    workMax: {},
  } as unknown as StrengthSportPlan;
}

function openCard(): void {
  fireEvent.click(screen.getByRole('button', { name: /Техника/ }));
}

describe('P3-6: tempo из плана в карточке техники', () => {
  it('exercise.tempo = 2-1-1 → профильный guidance в technique-tempo, «Темп плана: 2-1-1» один раз (и rest)', () => {
    const profile = getExerciseInstructions('back_squat')!.tempo;
    const { container } = render(<StrengthTechniqueCard plan={tempoPlan({ tempo: '2-1-1', restSeconds: 120 })} />);
    openCard();

    const tempoEl = container.querySelector('[data-ss="technique-tempo"]') as HTMLElement;
    expect(tempoEl).toBeTruthy();
    expect(tempoEl.textContent).toContain(profile);
    expect(tempoEl.textContent).not.toContain('2-1-1');
    const planTempo = container.querySelector('[data-ss="technique-plan-tempo"]') as HTMLElement;
    expect(planTempo).toBeTruthy();
    expect(planTempo.textContent).toBe('Темп плана: 2-1-1');
    expect((container.textContent || '').split('2-1-1').length - 1).toBe(1);
    // существующий data-ss техники-rest не ломается
    expect(container.querySelector('[data-ss="technique-rest"]')?.textContent).toBe('Отдых: 120 с');
  });

  it('tempo только в workSets[] — тоже доходит до карточки строкой плана, guidance не подменён', () => {
    const profile = getExerciseInstructions('back_squat')!.tempo;
    const { container } = render(<StrengthTechniqueCard plan={tempoPlan({ workTempo: '3-0-1' })} />);
    openCard();
    const tempoEl = container.querySelector('[data-ss="technique-tempo"]') as HTMLElement;
    expect(tempoEl.textContent).toContain(profile);
    expect(tempoEl.textContent).not.toContain('3-0-1');
    expect(container.querySelector('[data-ss="technique-plan-tempo"]')?.textContent).toBe('Темп плана: 3-0-1');
  });

  it('без tempo в плане — прежнее поведение: профильный темп справочника, строки плана нет', () => {
    const profile = getExerciseInstructions('back_squat')!.tempo;
    const { container } = render(<StrengthTechniqueCard plan={tempoPlan()} />);
    openCard();
    expect(container.querySelector('[data-ss="technique-tempo"]')?.textContent).toContain(profile);
    expect(container.querySelector('[data-ss="technique-plan-tempo"]')).toBeNull();
    expect(container.querySelector('[data-ss="technique-rest"]')).toBeNull();
  });

  it('упражнение без профильного guidance + темп плана → только technique-plan-tempo, пустых блоков нет', () => {
    const { container } = render(
      <StrengthTechniqueCard
        plan={tempoPlan({ id: 'unknown_custom_lift_wave18_ui', name: 'Неизвестный лифт', tempo: '2-1-1' })}
      />,
    );
    openCard();
    expect(container.querySelector('[data-ss="technique-profile"]')).toBeNull();
    expect(container.querySelector('[data-ss="technique-tempo"]')).toBeNull();
    const planTempo = container.querySelector('[data-ss="technique-plan-tempo"]') as HTMLElement;
    expect(planTempo).toBeTruthy();
    expect(planTempo.textContent).toBe('Темп плана: 2-1-1');
  });
});
