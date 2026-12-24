/**
 * macrocycle-panel-arm-profile.test.tsx — ARM-блок годовой сборки получает
 * профиль атлета (возраст/сон/стресс) и дисциплину через opts сборки, а не
 * строится «как у свежего атлета». Config блока профилем не мутируется
 * (configHash → stale), явная дисциплина из селекта не перетирается сборкой.
 */
import React from 'react';
import { describe, expect, it, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MacrocyclePanel } from '../MacrocyclePanel';
import { loadAnnualTrainingPlan } from '../../../../engines/annual-training/annual-training-storage';
import { serializeMacro, type Macrocycle } from '../../../../engines/lms/macrocycle.engine';
import type { ArmPlan } from '../../../../engines/arm/arm-types';

vi.mock('../../../../core/profile-manager', () => ({
  getProfile: () => ({
    settings: {
      personal: { age: 41, weight: 92, sex: 'male', bodyFat: 18 },
      lifestyle: { sleepHours: 6.5, stressLevel: 7 },
      training: {
        daysPerWeek: 4,
        equipment: ['gym'],
        workMax: { wrist_flexors: 60, chest: 120 },
        favoriteExercises: ['wrist_curl_db'],
        excludedExercises: ['wrist_ext_bb'],
      },
      health: {
        injuries: [{ location: 'elbow', painLevel: 4 }],
        mobilityRestrictions: ['wrist-flexion'],
      },
      goals: {},
    },
  }),
}));

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

/** ПЛ-макроцикл с 3 блоками: ARM ставим на силовой блок (нед 7–12). */
function buildPlMacroFixture(): Macrocycle {
  return {
    blocks: [
      { phase: 'endurance', weeks: 6, weekOffset: 1, kind: 'SRC', cycleId: 'cycle-01', description: 'Выносливость' },
      { phase: 'strength', weeks: 6, weekOffset: 7, kind: 'BB', description: 'Силовой BB' },
      { phase: 'transition', weeks: 2, weekOffset: 13, kind: 'SRC', cycleId: 'cycle-01', description: 'Переход' },
    ],
    totalWeeks: 14,
    rationale: [],
  };
}

/** Открыть панель настроек ARM-блока (силовой блок, недели 7–12). */
async function openArmBlock(): Promise<void> {
  localStorage.setItem('he_pl_macro', serializeMacro(buildPlMacroFixture()));
  render(<MacrocyclePanel level="II-KMS" goal="powerlifting" onApplyCycle={() => {}} />);
  await waitFor(() => expect(screen.getByText('Сборка года по конструкторам')).toBeTruthy());
  fireEvent.click(screen.getByLabelText(/^Блок .*недели 7-12/));
  await waitFor(() => expect(screen.getByText('💪 Арм (арм-авто)')).toBeTruthy());
  fireEvent.click(screen.getByText('💪 Арм (арм-авто)'));
  await waitFor(() => expect(screen.getByText(/Конструктор блока изменён на .*Арм/)).toBeTruthy());
}

describe('MacrocyclePanel — ARM профиль и дисциплина', () => {
  it('карточка ARM-блока показывает профиль, который пойдёт в блок', async () => {
    await openArmBlock();
    await waitFor(() => expect(screen.getByText('профиль: возраст 41 · сон 6.5 ч · стресс 7/10')).toBeTruthy());
    expect(document.querySelector('[data-arm="arm-profile"]')).toBeTruthy();
  });

  it('«⚙️ Собрать блок» передаёт возраст/сон/стресс в собранный ARM-план', async () => {
    await openArmBlock();
    fireEvent.click(screen.getByText('⚙️ Собрать блок'));
    await waitFor(() => expect(loadAnnualTrainingPlan()?.blocks[1].status).toBe('built'), { timeout: 30000 });
    const block = loadAnnualTrainingPlan()!.blocks[1];
    const snap = (block.result?.armPlan as ArmPlan | null | undefined)?.inputSnapshot;
    expect(snap).toBeTruthy();
    expect(snap!.ageYears).toBe(41);
    expect(snap!.bodyFat).toBe(18);
    expect(snap!.sleepHours).toBe(6.5);
    expect(snap!.stressLevel).toBe(7);
    expect(snap!.sex).toBe('male');
    expect(snap!.equipment).toContain('gym');
    expect(snap!.favoriteExercises).toContain('wrist_curl_db');
    expect(snap!.excludedExercises).toContain('wrist_ext_bb');
    expect((snap!.workMax as any)?.wrist_flexors).toBe(60);
    expect((snap!.workMax as any)?.chest).toBeUndefined();
    expect((snap!.mobilityRestrictions as string[]) || []).toContain('wrist-flexion');
    expect(snap!.injuries?.some((i) => i.muscle === 'elbow')).toBe(true);
    // Дисциплина по умолчанию — армрестлинг (fallback opts для ARM-года).
    expect(snap!.discipline).toBe('armwrestling');
  });

  it('«📦 Собрать весь год» доносит профиль до ARM-блока', async () => {
    await openArmBlock();
    fireEvent.click(screen.getByText('📦 Собрать весь год'));
    await waitFor(() => expect(loadAnnualTrainingPlan()?.status).toBe('built'), { timeout: 30000 });
    const arm = loadAnnualTrainingPlan()!.blocks.find((b) => b.ref.kind === 'ARM');
    expect(arm).toBeTruthy();
    const snap = (arm!.result?.armPlan as ArmPlan | null | undefined)?.inputSnapshot;
    expect(snap).toBeTruthy();
    expect(snap!.ageYears).toBe(41);
    expect(snap!.sleepHours).toBe(6.5);
    expect(snap!.stressLevel).toBe(7);
    expect(snap!.discipline).toBe('armwrestling');
  });

  it('дисциплина: селект пишет конфиг, явный выбор не перетирается сборкой', async () => {
    await openArmBlock();
    // По умолчанию показан армрестлинг (failsafe для ARM-года без конструктора).
    expect(screen.getByText('Армрестлинг')).toBeTruthy();
    fireEvent.click(screen.getByText('Дисциплина блока'));
    fireEvent.click(screen.getByText('Армлифтинг'));
    await waitFor(() => expect(loadAnnualTrainingPlan()?.blocks[1].config.discipline).toBe('armlifting'));
    fireEvent.click(screen.getByText('⚙️ Собрать блок'));
    await waitFor(() => expect(loadAnnualTrainingPlan()?.blocks[1].status).toBe('built'), { timeout: 30000 });
    const block = loadAnnualTrainingPlan()!.blocks[1];
    expect(block.config.discipline).toBe('armlifting');
    const snap = (block.result?.armPlan as ArmPlan | null | undefined)?.inputSnapshot;
    expect(snap?.discipline).toBe('armlifting');
  });

  it('«Дисциплина всех ARM» пишет все ARM-блоки, не-ARM не трогает', async () => {
    await openArmBlock();
    // Второй ARM-блок: переключаем базовый блок (нед 1–6) на арм-конструктор.
    fireEvent.click(screen.getByLabelText(/^Блок .*недели 1-6/));
    await waitFor(() => expect(screen.queryByText('Дисциплина блока')).toBeNull());
    fireEvent.click(screen.getByText('💪 Арм (арм-авто)'));
    await waitFor(() => expect(loadAnnualTrainingPlan()?.blocks.filter((b) => b.ref.kind === 'ARM').length).toBe(2));

    const before = loadAnnualTrainingPlan()!;
    const nonArmBefore = before.blocks
      .filter((b) => b.ref.kind !== 'ARM')
      .map((b) => ({ key: b.ref.blockKey, discipline: b.config.discipline }));
    expect(nonArmBefore.length).toBeGreaterThan(0);

    const bulk = document.querySelector('[data-arm="arm-discipline-all"]');
    expect(bulk).toBeTruthy();
    fireEvent.click(within(bulk as HTMLElement).getByText('Дисциплина всех ARM'));
    fireEvent.click(screen.getByText('Армлифтинг'));

    await waitFor(() => {
      const plan = loadAnnualTrainingPlan()!;
      const arm = plan.blocks.filter((b) => b.ref.kind === 'ARM');
      expect(arm.length).toBe(2);
      expect(arm.every((b) => b.config.discipline === 'armlifting')).toBe(true);
      const nonArm = plan.blocks.filter((b) => b.ref.kind !== 'ARM');
      expect(nonArm.map((b) => ({ key: b.ref.blockKey, discipline: b.config.discipline }))).toEqual(nonArmBefore);
      expect(nonArm.every((b) => b.config.discipline === undefined)).toBe(true);
    });
    await waitFor(() => expect(screen.getByText(/Дисциплина всех ARM: армлифтинг/)).toBeTruthy());
  });

  it('дневник sRPE с VBT/болью доходит до ARM-плана (velocityLossPct/elbowPain/wristPain)', async () => {
    localStorage.setItem(
      'he_srpe_sessions',
      JSON.stringify([
        { date: '2026-12-01', sRPE: 7, durationMin: 60, velocityLossPct: 25, elbowPain: 2, wristPain: 3 },
      ]),
    );
    await openArmBlock();
    fireEvent.click(screen.getByText('⚙️ Собрать блок'));
    await waitFor(() => expect(loadAnnualTrainingPlan()?.blocks[1].status).toBe('built'), { timeout: 30000 });
    const block = loadAnnualTrainingPlan()!.blocks[1];
    const snap = (block.result?.armPlan as ArmPlan | null | undefined)?.inputSnapshot;
    expect(Array.isArray(snap?.diary)).toBe(true);
    expect(snap!.diary![0].velocityLossPct).toBe(25);
    expect(snap!.diary![0].elbowPain).toBe(2);
    expect(snap!.diary![0].wristPain).toBe(3);
  });
});
