/**
 * exercise-lab-arm-catalog-2026-12-27.test.tsx — интеграция ARM-каталога
 * (армрестлинг/армлифтинг, `ARM_EXERCISES`, 167 упражнений) в «Лабораторию упражнений»:
 *  - объединённый каталог FULL (681) + ARM-only без дублей id (приоритет основного каталога);
 *  - getLabExerciseById находит все 167 ARM id, источник main/arm различается;
 *  - фильтр источника в каталоге показывает ARM-only (кол-во совпадает), бейдж ARM,
 *    карточка ARM-упражнения раскрывается с техникой и комментариями;
 *  - выбор ARM-упражнения сохраняется и восстанавливается через getLabExerciseById;
 *  - замены ARM берутся из ARM-каталога, поведение FULL не меняется;
 *  - ARM-упражнение работает в шагах 1–4 (Подбор/Техника/ПРО+Замена/Сравнение).
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { EXERCISE_CATALOG_FULL, getSubstitutesFull } from '../../../../core/exercise-catalog';
import { ARM_EXERCISES } from '../../../../core/exercise-catalog-arm';
import {
  ARM_ONLY_LAB_IDS,
  EXERCISE_LAB_CATALOG,
  LAB_ARM_ONLY_COUNT,
  LAB_MAIN_COUNT,
  canLabReplace,
  getLabExerciseById,
  getLabExerciseSource,
  getLabSubstitutes,
  isArmOnlyLabExercise,
} from '../../../../core/exercise-catalog-lab';
import { getExerciseBio } from '../../../../data/exercise-biomechanics-db';
import ExerciseLabCatalog from '../ExerciseLabCatalog';
import ExerciseLabMerged from '../ExerciseLabMerged';
import PrescriptionTab from '../ExerciseLabPrescription';
import TechniqueTab from '../ExerciseLabTechnique';
import ProSubstituteTab from '../ExerciseLabProSubstitute';
import CompareTab from '../ExerciseLabCompare';
import { broadGroupOf } from '../ExerciseLabShared';

const FULL = EXERCISE_CATALOG_FULL;
const ARM = ARM_EXERCISES;
const FULL_IDS = new Set(FULL.map((e) => e.id));
const ARM_ONLY = ARM.filter((e) => !FULL_IDS.has(e.id));
const SHARED = ARM.filter((e) => FULL_IDS.has(e.id));
const SAMPLE_ARM_ID = 'wrist_curl_belt';
const SAMPLE_ARM = ARM.find((e) => e.id === SAMPLE_ARM_ID)!;

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

afterEach(() => {
  cleanup();
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

describe('ARM-каталог в Exercise Lab: объединённый список и поиск', () => {
  it('EXERCISE_LAB_CATALOG = FULL (681) + ARM-only без дублей id, приоритет основного каталога', () => {
    expect(FULL).toHaveLength(681);
    expect(ARM).toHaveLength(167);
    expect(LAB_MAIN_COUNT).toBe(FULL.length);
    expect(SHARED.map((e) => e.id).sort()).toEqual([
      'hub_pinch',
      'reverse_curl_cable',
      'wrist_curl_db',
      'wrist_roller',
      'zottman_curl',
    ]);
    expect(ARM_ONLY.length).toBe(ARM.length - SHARED.length);
    expect(LAB_ARM_ONLY_COUNT).toBe(ARM_ONLY.length);
    expect(ARM_ONLY_LAB_IDS.size).toBe(ARM_ONLY.length);
    expect(EXERCISE_LAB_CATALOG).toHaveLength(FULL.length + ARM_ONLY.length);
    expect(EXERCISE_LAB_CATALOG).toHaveLength(843);
    // Дублей id нет.
    expect(new Set(EXERCISE_LAB_CATALOG.map((e) => e.id)).size).toBe(EXERCISE_LAB_CATALOG.length);
    // На пересечениях (5 id) берётся запись FULL, а не ARM-версия.
    for (const id of SHARED.map((e) => e.id)) {
      const fullEx = FULL.find((e) => e.id === id)!;
      expect(EXERCISE_LAB_CATALOG.filter((e) => e.id === id)).toHaveLength(1);
      expect(getLabExerciseById(id)).toEqual(fullEx);
      expect(isArmOnlyLabExercise(id)).toBe(false);
      expect(isArmOnlyLabExercise(fullEx)).toBe(false);
      expect(getLabExerciseSource(id)).toBe('main');
    }
  });

  it('getLabExerciseById находит все 167 ARM id; ARM-only имеют источник arm', () => {
    for (const ex of ARM) {
      expect(getLabExerciseById(ex.id), ex.id).toBeTruthy();
    }
    for (const ex of ARM_ONLY) {
      expect(ARM_ONLY_LAB_IDS.has(ex.id), ex.id).toBe(true);
      expect(getLabExerciseById(ex.id)?.id).toBe(ex.id);
      expect(isArmOnlyLabExercise(ex)).toBe(true);
      expect(getLabExerciseSource(ex)).toBe('arm');
      expect(
        EXERCISE_LAB_CATALOG.some((x) => x.id === ex.id),
        ex.id,
      ).toBe(true);
    }
    expect(getLabExerciseById('no_such_exercise_xyz')).toBeUndefined();
  });
});

describe('ARM-каталог в Exercise Lab: каталог, фильтр источника и карточка', () => {
  it('фильтр источника: «Все» / «Основной каталог (681)» / ARM-only — кол-во ARM-only совпадает', () => {
    const { container } = render(<ExerciseLabCatalog />);

    expect(screen.getByTestId('lab-source-chips').getAttribute('aria-label')).toBe('Фильтр по источнику каталога');
    const allChip = screen.getByTestId('lab-source-chip-all');
    const mainChip = screen.getByTestId('lab-source-chip-main');
    const armChip = screen.getByTestId('lab-source-chip-arm');

    expect(allChip.getAttribute('type')).toBe('button');
    expect(allChip.getAttribute('aria-pressed')).toBe('true');
    expect(allChip.getAttribute('aria-label')).toBe(`Все (${EXERCISE_LAB_CATALOG.length})`);
    expect(allChip.textContent).toContain(String(EXERCISE_LAB_CATALOG.length));
    expect(mainChip.getAttribute('aria-label')).toBe(`Основной каталог (${FULL.length})`);
    expect(mainChip.textContent).toContain(String(FULL.length));
    expect(armChip.getAttribute('aria-label')).toBe('Армрестлинг и армлифтинг (ARM-only)');
    expect(armChip.textContent).toContain(String(ARM_ONLY_LAB_IDS.size));
    for (const chip of [allChip, mainChip, armChip]) {
      expect(Number.parseInt(chip.style.minHeight || '0', 10)).toBeGreaterThanOrEqual(44);
    }
    // Счётчики групп/интро — по объединённому каталогу.
    expect(container.textContent).toContain(`Полный каталог упражнений (${EXERCISE_LAB_CATALOG.length})`);
    const armsExpected = EXERCISE_LAB_CATALOG.filter((e) => broadGroupOf(e.group) === 'arms').length;
    expect(screen.getByTestId('lab-group-chip-arms').textContent).toContain(String(armsExpected));

    // ARM-only: ровно ARM_ONLY_LAB_IDS.size карточек, у каждой бейдж «🤼 ARM».
    fireEvent.click(armChip);
    expect(armChip.getAttribute('aria-pressed')).toBe('true');
    expect(allChip.getAttribute('aria-pressed')).toBe('false');
    const armCards = container.querySelectorAll('.lib-excard');
    expect(armCards).toHaveLength(ARM_ONLY_LAB_IDS.size);
    expect(container.querySelectorAll('.lib-excard [data-arm-badge="true"]')).toHaveLength(ARM_ONLY_LAB_IDS.size);
    expect(container.querySelector('.lib-filter-toggle')?.textContent).toContain(`${ARM_ONLY_LAB_IDS.size} упр.`);

    // Основной каталог: счётчик фильтра = FULL (681), ARM-бейджей среди видимых нет.
    fireEvent.click(mainChip);
    expect(mainChip.getAttribute('aria-pressed')).toBe('true');
    expect(armChip.getAttribute('aria-pressed')).toBe('false');
    expect(container.querySelector('.lib-filter-toggle')?.textContent).toContain(`${FULL.length} упр.`);
    expect(container.querySelectorAll('.lib-excard [data-arm-badge="true"]')).toHaveLength(0);

    // Сброс возвращает «Все».
    fireEvent.click(screen.getByRole('button', { name: /Сбросить фильтры/ }));
    expect(screen.getByTestId('lab-source-chip-all').getAttribute('aria-pressed')).toBe('true');
    expect(container.querySelector('.lib-filter-toggle')?.textContent).toContain(`${EXERCISE_LAB_CATALOG.length} упр.`);
  });

  it('карточка ARM-упражнения раскрывается: бейдж ARM, техника/комментарии и русская подпись паттерна', () => {
    const { container } = render(<ExerciseLabCatalog />);
    fireEvent.click(screen.getByTestId('lab-source-chip-arm'));

    const card = Array.from(container.querySelectorAll('.lib-excard')).find((el) =>
      el.textContent?.includes(SAMPLE_ARM.name),
    ) as HTMLElement | undefined;
    expect(card).toBeTruthy();
    expect(within(card as HTMLElement).getByText('🤼 ARM')).toBeTruthy();

    fireEvent.click(card as HTMLElement);
    expect(card?.getAttribute('aria-expanded')).toBe('true');
    const text = card?.textContent || '';
    expect(text).toContain('🎯 Техника:');
    expect(text).toContain('💡 Комментарии:');
    expect(String(SAMPLE_ARM.technique || '').trim().length).toBeGreaterThan(0);
    expect(String(SAMPLE_ARM.comments || '').trim().length).toBeGreaterThan(0);
    expect(text).toContain(String(SAMPLE_ARM.technique).slice(0, 24));
    expect(text).toContain(String(SAMPLE_ARM.comments).slice(0, 24));
    // PATTERN_RU: cupping → «Сгибание кисти (cup)», а не сырой ключ.
    expect(text).toContain('Сгибание кисти (cup)');
  });
});

describe('ARM-каталог в Exercise Lab: выбор и замены', () => {
  it('выбор ARM-упражнения сохраняется в he_exercise_lab_v1 и восстанавливается через getLabExerciseById', async () => {
    const first = render(<ExerciseLabMerged />);
    fireEvent.click(screen.getByText(/📚 Каталог/));
    fireEvent.click(screen.getByTestId('lab-source-chip-arm'));

    const card = Array.from(document.querySelectorAll('.lib-excard')).find((el) =>
      el.textContent?.includes(SAMPLE_ARM.name),
    ) as HTMLElement | undefined;
    expect(card).toBeTruthy();
    fireEvent.click(card as HTMLElement);
    fireEvent.click(screen.getByText('✓ Выбрать это упражнение'));

    const saved = JSON.parse(localStorage.getItem('he_exercise_lab_v1') || 'null');
    expect(saved?.selectedId).toBe(SAMPLE_ARM.id);
    expect(document.body.textContent).toContain(SAMPLE_ARM.name);
    first.unmount();

    // Повторный маунт: loadLabSelected() проверяет id через getLabExerciseById (ARM-only).
    render(<ExerciseLabMerged />);
    await waitFor(() => {
      expect(document.body.textContent).toContain(SAMPLE_ARM.name);
    });
  });

  it('замены ARM берутся из ARM-каталога, а для FULL поведение getSubstitutesFull не меняется', () => {
    const subs = getLabSubstitutes(SAMPLE_ARM.id);
    expect(subs).toBeTruthy();
    expect(subs!.exerciseId).toBe(SAMPLE_ARM.id);
    expect(subs!.substitutes.length).toBeGreaterThan(0);
    expect(subs!.substitutes.map((s) => s.id)).toContain('wrist_curl_bb');
    for (const s of subs!.substitutes) {
      expect(
        ARM.some((a) => a.id === s.id),
        s.id,
      ).toBe(true);
      expect(getLabExerciseById(s.id)).toBeTruthy();
      expect(canLabReplace(SAMPLE_ARM.id, s.id), s.id).toBe(true);
    }
    for (const f of subs!.forbidden) {
      expect(SAMPLE_ARM.cannotReplace).toContain(f.id);
    }
    // У каждого ARM-only упражнения есть хотя бы одна замена из ARM-каталога.
    expect(ARM_ONLY.filter((e) => !(getLabSubstitutes(e.id)?.substitutes.length || 0)).map((e) => e.id)).toEqual([]);
    // FULL-упражнения (включая пересекающиеся с ARM id) отдают прежний getSubstitutesFull.
    for (const id of ['squat', 'bench_bar', 'deficit_snatch', 'wrist_curl_db']) {
      expect(getLabSubstitutes(id)).toEqual(getSubstitutesFull(id));
    }
  });
});

describe('ARM-каталог в Exercise Lab: шаги 1–4', () => {
  it('Шаг 1 (PrescriptionTab): ARM-упражнение рассчитывается, карточка не пустая', async () => {
    render(<PrescriptionTab selectedId={SAMPLE_ARM.id} />);
    await waitFor(() => {
      expect(screen.getByText(/Как читать графики Шага 1/)).toBeTruthy();
    });
    expect(screen.queryByText(/Выберите упражнение выше/)).toBeNull();
    expect(screen.getByText(/Профиль сопротивления/)).toBeTruthy();
    // getExerciseBio для ARM-only отдаёт fallback, а не ломает рендер.
    expect(getExerciseBio(SAMPLE_ARM.id)).toBeTruthy();
  });

  it('Шаг 2 (TechniqueTab): ARM-упражнение находится в группе «Руки» (Списком)', () => {
    const { container } = render(<TechniqueTab selectedId={SAMPLE_ARM.id} />);
    fireEvent.click(screen.getByText(/Списком/));
    expect(screen.getAllByText(SAMPLE_ARM.name).length).toBeGreaterThan(0);
    const armsTotal = EXERCISE_LAB_CATALOG.filter((e) => broadGroupOf(e.group) === 'arms').length;
    expect(container.textContent || '').toContain(`${armsTotal} из ${armsTotal} упражнений`);
    expect(container.textContent || '').toContain('Руки');
  });

  it('Шаг 3 (ProSubstituteTab): ARM-упражнение синхронизировано, замены из ARM-каталога видны', async () => {
    render(<ProSubstituteTab selectedId={SAMPLE_ARM.id} />);
    await waitFor(() => {
      expect(screen.getByText(/Force-векторы · Руки/)).toBeTruthy();
    });
    expect(screen.getAllByText(SAMPLE_ARM.name).length).toBeGreaterThan(0);
    expect(screen.getByText(/Допустимые \(/)).toBeTruthy();
    const firstSub = getLabExerciseById(getLabSubstitutes(SAMPLE_ARM.id)!.substitutes[0].id);
    expect(firstSub).toBeTruthy();
    expect(screen.getAllByText(firstSub!.name).length).toBeGreaterThan(0);
  });

  it('Шаг 4 (CompareTab): ARM-упражнение сравнивается с основным', () => {
    render(<CompareTab initialId1={SAMPLE_ARM.id} initialId2="bench_bar" />);
    expect(screen.getAllByText(SAMPLE_ARM.name).length).toBeGreaterThan(0);
    expect(screen.queryByText('Выберите упражнение')).toBeNull();
  });
});
