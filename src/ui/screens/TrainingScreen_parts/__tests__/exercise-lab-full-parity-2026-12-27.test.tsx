/**
 * exercise-lab-full-parity-2026-12-27.test.tsx — доступность и качество описаний полного каталога:
 *  - все 681 упражнение EXERCISE_CATALOG_FULL имеет technique ≥60 и comments ≥40 (без шаблонов/дублей);
 *  - группы triceps/calves нормализуются в broad-группы и доступны во всех шагах лаборатории;
 *  - supplement-only упражнение восстанавливается из localStorage в ExerciseLabMerged (FULL, не база);
 *  - у каждого упражнения есть bio/target/замены/регион/профиль нагрузки.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { EXERCISE_CATALOG_FULL, getSubstitutesFull } from '../../../../core/exercise-catalog';
import { EXERCISE_LAB_CATALOG } from '../../../../core/exercise-catalog-lab';
import { ARM_EXERCISES } from '../../../../core/exercise-catalog-arm';
import { getExerciseBio } from '../../../../data/exercise-biomechanics-db';
import { getTargetMuscleForExerciseFull } from '../../../../data/target-muscle-db';
import { getLabResistanceProfile } from '../../../../engines/lab-exercise-profile.engine';
import ExerciseLabMerged from '../ExerciseLabMerged';
import TechniqueTab from '../ExerciseLabTechnique';
import { EQUIP_RU, GROUPS, REGION_MAP, broadGroupOf, equipmentListOf, getExerciseRegion } from '../ExerciseLabShared';

const FULL = EXERCISE_CATALOG_FULL;
const MUSCLE_GROUPS = ['chest', 'back', 'legs', 'shoulders', 'arms', 'core'];

beforeEach(() => {
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('2026-12-27: описания каталога на топ-уровне', () => {
  it('FULL 681: technique ≥60, comments ≥40, нет пустых/дублей', () => {
    expect(FULL).toHaveLength(681);
    const shortT = FULL.filter((e) => String(e.technique || '').trim().length < 60);
    const shortC = FULL.filter((e) => String(e.comments || '').trim().length < 40);
    expect(shortT.map((e) => e.id)).toEqual([]);
    expect(shortC.map((e) => e.id)).toEqual([]);
    const uniqT = new Set(FULL.map((e) => String(e.technique || '').trim()));
    const uniqC = new Set(FULL.map((e) => String(e.comments || '').trim()));
    expect(uniqT.size).toBe(FULL.length);
    expect(uniqC.size).toBe(FULL.length);
    const badEncoding = FULL.filter((e) =>
      /РџР|Ð|вЂ|�|\bTODO\b|undefined|null/i.test(`${e.technique || ''} ${e.comments || ''} ${e.name || ''}`),
    );
    expect(badEncoding.map((e) => e.id)).toEqual([]);
  });

  it('ARM 167: technique ≥60, comments ≥40, уникальные описания', () => {
    expect(ARM_EXERCISES).toHaveLength(167);
    expect(ARM_EXERCISES.filter((e) => String(e.technique || '').trim().length < 60).map((e) => e.id)).toEqual([]);
    expect(ARM_EXERCISES.filter((e) => String(e.comments || '').trim().length < 40).map((e) => e.id)).toEqual([]);
    expect(new Set(ARM_EXERCISES.map((e) => String(e.technique).trim())).size).toBe(ARM_EXERCISES.length);
    expect(new Set(ARM_EXERCISES.map((e) => String(e.comments).trim())).size).toBe(ARM_EXERCISES.length);
  });
});

describe('2026-12-27: Exercise Lab покрывает все 681 упражнение', () => {
  it('broad-группы, инвентарь, регион, bio/target/замены/профиль есть у всех', () => {
    const badGroup = FULL.filter((e) => !MUSCLE_GROUPS.includes(broadGroupOf(e.group)));
    expect(badGroup.map((e) => e.id)).toEqual([]);
    const badEquip = FULL.flatMap((e) =>
      equipmentListOf(e)
        .filter((eq) => !EQUIP_RU[eq])
        .map((eq) => `${e.id}:${eq}`),
    );
    expect(badEquip).toEqual([]);
    const missing: string[] = [];
    for (const e of FULL) {
      if (!getExerciseBio(e.id)) missing.push(`bio:${e.id}`);
      if (!getTargetMuscleForExerciseFull(e.id)) missing.push(`target:${e.id}`);
      if (!getSubstitutesFull(e.id)?.substitutes?.length) missing.push(`subs:${e.id}`);
      if (!getLabResistanceProfile({ id: e.id, name: e.name })) missing.push(`profile:${e.id}`);
      const g = broadGroupOf(e.group);
      const valid = new Set(['all', ...(REGION_MAP[g] || []).map((r) => r.id)]);
      if (!valid.has(getExerciseRegion(e.id, e.group))) missing.push(`region:${e.id}`);
    }
    expect(missing).toEqual([]);
  });

  it('triceps-упражнение доступно в broad-группе «Руки» в TechniqueTab (Списком)', () => {
    const tricepsEx = FULL.find((e) => e.group === 'triceps')!;
    // 2026-12-27: TechniqueTab считает по объединённому каталогу (FULL + ARM-only).
    const armsTotal = EXERCISE_LAB_CATALOG.filter((e) => broadGroupOf(e.group) === 'arms').length;
    const { container } = render(<TechniqueTab selectedId={tricepsEx.id} />);
    fireEvent.click(screen.getByText(/Списком/));
    expect(screen.getAllByText(tricepsEx.name).length).toBeGreaterThan(0);
    expect(container.textContent || '').toContain(`${armsTotal} из ${armsTotal} упражнений`);
    expect(container.textContent || '').toContain('Руки');
  });

  it('calves-упражнение доступно в broad-группе «Ноги» в TechniqueTab (Списком)', () => {
    const calvesEx = FULL.find((e) => e.group === 'calves')!;
    const legsTotal = EXERCISE_LAB_CATALOG.filter((e) => broadGroupOf(e.group) === 'legs').length;
    const { container } = render(<TechniqueTab selectedId={calvesEx.id} />);
    fireEvent.click(screen.getByText(/Списком/));
    expect(screen.getAllByText(calvesEx.name).length).toBeGreaterThan(0);
    expect(container.textContent || '').toContain(`${legsTotal} из ${legsTotal} упражнений`);
    expect(container.textContent || '').toContain('Ноги');
  });

  it('supplement-only упражнение восстанавливается из localStorage в ExerciseLabMerged (FULL)', async () => {
    const supp = FULL.find((e) => e.id === 'deficit_snatch')!;
    localStorage.setItem('he_exercise_lab_v1', JSON.stringify({ selectedId: supp.id }));
    render(<ExerciseLabMerged />);
    await waitFor(() => {
      expect(document.body.textContent || '').toContain(supp.name);
    });
    expect(GROUPS).toContain('arms');
  });
});
