/**
 * volume-optimizer-labs.test.tsx — лабораторная поправка объёма и типизированные
 * читатели профиля в VolumeOptimizerTab:
 *  - linked labAnalysis из data-link доходит до quality (предупреждения + MRV ×множитель);
 *  - старый profile.settings.labs (сводка) не подменяет LabCompositeResult и не даёт мусора;
 *  - readVolumeWeakPoints/readVolumeEquipment безопасны для legacy/битых данных.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import type { UserProfile } from '../../../../core/types';
import type { LabCompositeResult } from '../../../../engines/lab-analysis.engine';
import type { ProExerciseRow } from '../../../../engines/volume-optimizer-pro.engine';

const linkState = vi.hoisted(() => ({
  profile: { settings: {} } as unknown,
  labAnalysis: null as unknown,
}));

vi.mock('../../../../core/data-link', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../core/data-link')>();
  return { ...actual, useDataLink: () => linkState };
});

import { VolumeOptimizerTab, readVolumeEquipment, readVolumeWeakPoints } from '../VolumeOptimizerTab';

// 18 сетов груди за 2 сессии (9+9): популяционно 18 ≤ MRV 20;
// при лабораторном множителе 0.85 (liverStress 80) MRV = 17 → превышение.
const CHEST_18: ProExerciseRow[] = [
  { id: 'c1', exerciseId: 'bench_bar', week: 1, day: 1, weight: 80, reps: 8, sets: 9, rpe: 8 },
  { id: 'c2', exerciseId: 'bench_bar', week: 1, day: 3, weight: 80, reps: 8, sets: 9, rpe: 8 },
];

function makeProfile(settings: Record<string, unknown>): UserProfile {
  return { id: 'u-volume', name: 'Тест', role: 'user', settings } as unknown as UserProfile;
}

function makeLab(patch: Partial<LabCompositeResult> = {}): LabCompositeResult {
  return {
    homaIR: null,
    liverStress: null,
    cardioRisk: null,
    inflammation: null,
    kidneyStress: null,
    hormoneScore: null,
    interpretations: [],
    ...patch,
  };
}

const qualityText = (c: HTMLElement): string => c.querySelector('[data-v="quality-card"]')?.textContent ?? '';
const scoreText = (c: HTMLElement): string => c.querySelector('[data-v="quality-score"]')?.textContent ?? '';

beforeEach(() => {
  localStorage.clear();
  linkState.profile = makeProfile({ trainingLevel: 'intermediate', training: {} });
  linkState.labAnalysis = null;
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('VolumeOptimizerTab — лабораторная поправка через data-link', () => {
  it('без labAnalysis: 18 сетов груди ≤ MRV 20 — нет предупреждений и превышения', () => {
    const { container } = render(<VolumeOptimizerTab rows={CHEST_18} />);
    const text = qualityText(container);
    expect(scoreText(container)).toBe('100/100');
    expect(text).not.toContain('Превышение MRV');
    expect(text).not.toContain('🧪');
  });

  it('linked labAnalysis (liverStress 80) доходит до quality: предупреждение и MRV ×0.85 → превышение', () => {
    linkState.labAnalysis = makeLab({ liverStress: 80 });
    const { container } = render(<VolumeOptimizerTab rows={CHEST_18} />);
    const text = qualityText(container);
    expect(text).toContain('🧪 Печёночный стресс 80/100: снизить объём на ~15%, меньше отказных подходов.');
    expect(text).toContain('Превышение MRV: Грудь');
    expect(scoreText(container)).toBe('88/100');
    expect(container.textContent ?? '').not.toContain('NaN');
  });

  it('linked labAnalysis (inflammation 70) доходит до quality: предупреждение и MRV ×0.8 → превышение', () => {
    linkState.labAnalysis = makeLab({ inflammation: 70 });
    const { container } = render(<VolumeOptimizerTab rows={CHEST_18} />);
    const text = qualityText(container);
    expect(text).toContain('🧪 Воспаление (CRP) 70/100: рекомендуется разгрузочная неделя, снизить объём на ~20%.');
    expect(text).toContain('Превышение MRV: Грудь');
    expect(scoreText(container)).toBe('88/100');
  });

  it('старый profile.settings.labs (сводка) без linked labAnalysis не даёт предупреждений и NaN', () => {
    linkState.profile = makeProfile({
      trainingLevel: 'intermediate',
      training: {},
      labs: {
        lastEnteredDate: '2026-01-01',
        enteredCount: 2,
        status: 'complete',
        summary: {
          ALT: { value: 999, date: '2026-01-01', unit: 'U/L' },
          CRP: { value: 50, date: '2026-01-01', unit: 'mg/L' },
        },
      },
    });
    // Мок хука без поля labAnalysis — проверяем и guard `labAnalysis ?? null`.
    linkState.labAnalysis = undefined;
    const { container } = render(<VolumeOptimizerTab rows={CHEST_18} />);
    const text = qualityText(container);
    expect(scoreText(container)).toBe('100/100');
    expect(text).not.toContain('Превышение MRV');
    expect(text).not.toContain('🧪');
    expect(container.textContent ?? '').not.toContain('NaN');
  });
});

describe('VolumeOptimizerTab — типизированные читатели профиля', () => {
  it('weakPoints из профиля фильтруются и отображаются в quality', () => {
    linkState.profile = makeProfile({
      trainingLevel: 'intermediate',
      training: { weakPoints: ['chest', 42, null, '', '   ', 'back', { group: 'legs' }] },
    });
    const { container } = render(<VolumeOptimizerTab rows={CHEST_18} />);
    const text = qualityText(container);
    expect(text).toContain('✅ Слабые покрыты: Грудь');
    expect(text).toContain('Слабые не покрыты: Спина');
  });
});

describe('readVolumeWeakPoints', () => {
  it('отсутствующие/legacy-данные → []', () => {
    expect(readVolumeWeakPoints(null)).toEqual([]);
    expect(readVolumeWeakPoints(undefined)).toEqual([]);
    expect(readVolumeWeakPoints({})).toEqual([]);
    expect(readVolumeWeakPoints({ settings: {} })).toEqual([]);
    expect(readVolumeWeakPoints({ settings: { training: {} } })).toEqual([]);
    expect(readVolumeWeakPoints({ settings: { training: { weakPoints: 'chest' } } })).toEqual([]);
  });

  it('оставляет только непустые строки в исходном порядке', () => {
    expect(
      readVolumeWeakPoints({
        settings: { training: { weakPoints: ['chest', 42, null, '', '   ', 'back', { group: 'legs' }] } },
      }),
    ).toEqual(['chest', 'back']);
    expect(readVolumeWeakPoints(makeProfile({ training: { weakPoints: ['legs', 'back'] } }))).toEqual(['legs', 'back']);
  });
});

describe('readVolumeEquipment', () => {
  it('settings.training.equipment: String + filter(Boolean), пусто → undefined', () => {
    expect(
      readVolumeEquipment({ settings: { training: { equipment: ['barbell', '', 'dumbbell', 'cable'] } } }),
    ).toEqual(['barbell', 'dumbbell', 'cable']);
    expect(readVolumeEquipment({ settings: { training: { equipment: [] } } })).toBeUndefined();
    expect(readVolumeEquipment({ settings: { training: { equipment: ['', ''] } } })).toBeUndefined();
  });

  it('legacy-фолбэк training.equipment и приоритет settings.training.equipment', () => {
    expect(readVolumeEquipment({ training: { equipment: ['barbell', 'bodyweight'] } })).toEqual([
      'barbell',
      'bodyweight',
    ]);
    expect(
      readVolumeEquipment({
        settings: { training: { equipment: ['machine'] } },
        training: { equipment: ['barbell'] },
      }),
    ).toEqual(['machine']);
    // Не-массив в settings не перекрывается legacy-полем (как и раньше: ?? не срабатывает на строку).
    expect(
      readVolumeEquipment({
        settings: { training: { equipment: 'barbell' } },
        training: { equipment: ['barbell'] },
      }),
    ).toBeUndefined();
  });

  it('отсутствующие/битые данные → undefined', () => {
    expect(readVolumeEquipment(null)).toBeUndefined();
    expect(readVolumeEquipment(undefined)).toBeUndefined();
    expect(readVolumeEquipment({})).toBeUndefined();
    expect(readVolumeEquipment({ settings: {} })).toBeUndefined();
    expect(readVolumeEquipment({ settings: { training: { equipment: 'barbell' } } })).toBeUndefined();
  });
});
