/**
 * studio-body-map-stage.test.tsx — L-V3 «Карта тела: объём / восстановление / без нагрузки».
 * Движковые источники: volume-canonical (effectiveVolumeByMuscle), volume-landmarks (MEV/MAV/MRV),
 * volume-sra (sraForMuscle: недельная сумма сетов за 7 дней), body-map (highlights) + дневник hub-diary.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import {
  StudioBodyMapStage,
  buildBodyMapHighlightsForMode,
  buildBodyMapStageData,
  recoveryMuscles,
  untrainedMuscles,
  type BodyMapVolumeRow,
} from '../StudioBodyMapStage';
import { VolumeHub } from '../VolumeHub';
import { getVolumeLandmarks } from '../../../../engines/volume-landmarks.engine';
import { sraForMuscle } from '../../../../engines/volume-sra.engine';
import { MUSCLE_COLORS, VOLUME_STATUS_COLOR } from '../../../../engines/workout-summary.engine';
import type { HubDiarySession } from '../../../../engines/hub-diary.engine';

const TODAY = '2026-12-30';

function mkSession(
  date: string,
  exerciseName: string,
  sets: number,
  opts?: { muscleGroup?: string; weightKg?: number; reps?: number },
): HubDiarySession {
  return {
    date,
    exercises: [
      {
        exerciseName,
        muscleGroup: opts?.muscleGroup,
        sets: Array.from({ length: sets }, () => ({
          weight: opts?.weightKg ?? 80,
          reps: opts?.reps ?? 8,
        })),
      },
    ],
  };
}

function rowEl(table: HTMLElement, label: string): HTMLElement {
  const cell = within(table).getByText(label);
  const tr = cell.closest('tr');
  if (!tr) throw new Error(`Не найдена строка таблицы для «${label}»`);
  return tr;
}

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

/* ── Чистые функции: объём, ориентиры, SRA, подсветка ───────────────────── */

describe('buildBodyMapStageData — объём, ориентиры и SRA из движков', () => {
  const rows: BodyMapVolumeRow[] = [
    { exerciseId: 'bench_bar', day: 1, sets: 4 },
    { exerciseId: 'squat', day: 3, sets: 4 },
  ];

  it('объём = effectiveVolumeByMuscle (direct + indirect), ориентиры = getVolumeLandmarks уровня', () => {
    const data = buildBodyMapStageData({ rows, level: 'intermediate', sessions: [], today: TODAY });
    const byMuscle = Object.fromEntries(data.rows.map((r) => [r.muscle, r]));
    const chestLm = getVolumeLandmarks('intermediate', 'chest')!;
    const legsLm = getVolumeLandmarks('intermediate', 'legs')!;

    expect(data.hasVolumeData).toBe(true);
    expect(data.hasDiaryHistory).toBe(false);

    expect(byMuscle.chest.effectiveSets).toBe(4);
    expect(byMuscle.chest.landmarks).toEqual(chestLm);
    expect(byMuscle.chest.volumeState).toBe('below_mev');
    expect(byMuscle.chest.volumeLabel).toBe('ниже MEV');
    // Интенсивность 1..100 = эффективные сеты/нед к MRV уровня (как buildBodyMapHighlights).
    expect(byMuscle.chest.intensity).toBe(Math.round((4 / chestLm.mrv) * 100));

    // Жим лёжа → вторичные: трицепс 0.45, плечи 0.20; присед → ягодицы 0.40, бицепс бедра 0.25.
    expect(byMuscle.triceps.effectiveSets).toBe(1.8);
    expect(byMuscle.shoulders.effectiveSets).toBe(0.8);
    expect(byMuscle.legs.effectiveSets).toBe(4);
    expect(byMuscle.legs.landmarks).toEqual(legsLm);
    expect(byMuscle.legs.intensity).toBe(Math.round((4 / legsLm.mrv) * 100));
    expect(byMuscle.glutes.effectiveSets).toBe(1.6);
    expect(byMuscle.hamstrings.effectiveSets).toBe(1);

    // Без истории в дневнике SRA-часы не выдумываются.
    expect(byMuscle.chest.hasHistory).toBe(false);
    expect(byMuscle.chest.weeklySets).toBe(0);
    expect(byMuscle.chest.sraHours).toBeNull();
    expect(byMuscle.chest.recoveryState).toBe('no_data');
    expect(byMuscle.chest.recoveryLabel).toBe('нет данных');
  });

  it('level=null → «нет ориентира» без интенсивности и без подсветки объёма', () => {
    const data = buildBodyMapStageData({ rows, level: null, sessions: [], today: TODAY });
    const chest = data.rows.find((r) => r.muscle === 'chest')!;
    expect(chest.landmarks).toBeNull();
    expect(chest.intensity).toBeNull();
    expect(chest.volumeState).toBe('no_landmark');
    expect(chest.volumeLabel).toBe('нет ориентира');
    expect(buildBodyMapHighlightsForMode('volume', data.rows, data.coveredGroups)).toEqual([]);
  });

  it('подсветка «Объём»: цвет MUSCLE_COLORS, композит legs зажигает ножные маски по max', () => {
    const data = buildBodyMapStageData({ rows, level: 'intermediate', sessions: [], today: TODAY });
    const highlights = buildBodyMapHighlightsForMode('volume', data.rows, data.coveredGroups);
    const byGroup = Object.fromEntries(highlights.map((h) => [h.group, h]));

    expect(byGroup.chest.intensity).toBe(Math.round((4 / 20) * 100));
    expect(byGroup.chest.color).toBe(MUSCLE_COLORS.chest);
    for (const group of ['quads', 'hamstrings', 'glutes', 'calves'] as const) {
      expect(byGroup[group]).toBeTruthy();
      expect(byGroup[group].intensity).toBe(Math.round((4 / 36) * 100));
      expect(byGroup[group].color).toBe(MUSCLE_COLORS.legs);
    }
    expect(byGroup.abs).toBeUndefined();
  });

  it('SRA: последняя дата, часы sraForMuscle, «ещё восстанавливается» vs «восстановилась» vs «нет данных»', () => {
    const sessions: HubDiarySession[] = [
      mkSession('2026-12-29', 'Жим штанги лёжа', 4, { weightKg: 80, reps: 8, muscleGroup: 'chest' }),
      mkSession('2026-12-20', 'Тяга штанги в наклоне', 4, { weightKg: 60, reps: 8, muscleGroup: 'back' }),
    ];
    const data = buildBodyMapStageData({ rows, level: 'intermediate', sessions, today: TODAY });
    const byMuscle = Object.fromEntries(data.rows.map((r) => [r.muscle, r]));
    const expectedChest = sraForMuscle('chest', 'intermediate', 4, 0).recoveryHours;
    // Спина тренировалась 10 дней назад — вне 7-дневного окна, недельная сумма 0 (окно = base.min).
    const expectedBack = sraForMuscle('back', 'intermediate', 0, 0).recoveryHours;

    expect(byMuscle.chest.lastTrainedDate).toBe('2026-12-29');
    expect(byMuscle.chest.daysSinceLast).toBe(1);
    expect(byMuscle.chest.elapsedHours).toBe(24);
    expect(byMuscle.chest.weeklySets).toBe(4);
    expect(byMuscle.chest.weeklyHeavySets).toBe(0);
    expect(byMuscle.chest.sraHours).toBe(expectedChest);
    expect(byMuscle.chest.recoveryState).toBe('recovering');
    expect(byMuscle.chest.recoveryLabel).toBe('ещё восстанавливается');

    expect(byMuscle.back.lastTrainedDate).toBe('2026-12-20');
    expect(byMuscle.back.weeklySets).toBe(0);
    expect(byMuscle.back.sraHours).toBe(expectedBack);
    expect(byMuscle.back.recoveryState).toBe('recovered');
    expect(byMuscle.back.recoveryLabel).toBe('восстановилась');

    expect(byMuscle.shoulders.hasHistory).toBe(false);
    expect(byMuscle.shoulders.sraHours).toBeNull();
    expect(byMuscle.shoulders.recoveryState).toBe('no_data');
  });

  it('SRA получает НЕДЕЛЬНУЮ сумму рабочих и тяжёлых сетов за 7 дней [today−6..today], а не только последнюю сессию', () => {
    const sessions: HubDiarySession[] = [
      mkSession('2026-12-24', 'Жим штанги лёжа', 3, { weightKg: 80, reps: 8, muscleGroup: 'chest' }),
      mkSession('2026-12-29', 'Жим штанги лёжа', 2, { weightKg: 120, reps: 3, muscleGroup: 'chest' }),
      // 2026-12-20 — вне окна [2026-12-24..2026-12-30], в недельную сумму не входит.
      mkSession('2026-12-20', 'Жим штанги лёжа', 4, { weightKg: 80, reps: 8, muscleGroup: 'chest' }),
    ];
    const data = buildBodyMapStageData({ rows: [], level: 'intermediate', sessions, today: TODAY });
    const chest = data.rows.find((r) => r.muscle === 'chest')!;
    const weekly = sraForMuscle('chest', 'intermediate', 5, 2).recoveryHours;
    const lastOnly = sraForMuscle('chest', 'intermediate', 2, 0).recoveryHours;

    expect(chest.lastTrainedDate).toBe('2026-12-29');
    expect(chest.elapsedHours).toBe(24);
    expect(chest.weeklySets).toBe(5); // 3 (24-е) + 2 (29-е), старая сессия 20-го отсечена
    expect(chest.weeklyHeavySets).toBe(2); // 120×3 ≥85% 1RM по Epley
    expect(chest.sraHours).toBe(weekly);
    expect(chest.sraHours!).toBeGreaterThan(lastOnly);
    expect(chest.recoveryState).toBe('recovering');
  });

  it('SRA: level=null — «нет ориентира» без intermediate-фолбэка', () => {
    const sessions: HubDiarySession[] = [
      mkSession('2026-12-29', 'Жим штанги лёжа', 4, { weightKg: 80, reps: 8, muscleGroup: 'chest' }),
    ];
    const data = buildBodyMapStageData({ rows: [], level: null, sessions, today: TODAY });
    const chest = data.rows.find((r) => r.muscle === 'chest')!;

    expect(chest.hasHistory).toBe(true);
    expect(chest.lastTrainedDate).toBe('2026-12-29');
    expect(chest.weeklySets).toBe(4);
    expect(chest.sraHours).toBeNull();
    expect(chest.recoveryState).toBe('no_landmark');
    expect(chest.recoveryLabel).toBe('нет ориентира');
    expect(buildBodyMapHighlightsForMode('recovery', data.rows, data.coveredGroups)).toEqual([]);
  });

  it('SRA композита: только собственные упражнения, без двойного счёта дочерних мышц', () => {
    const sessions: HubDiarySession[] = [
      mkSession('2026-12-29', 'Упражнение без названия', 2, { weightKg: 80, reps: 8, muscleGroup: 'legs' }),
    ];
    const data = buildBodyMapStageData({ rows: [], level: 'intermediate', sessions, today: TODAY });
    const byMuscle = Object.fromEntries(data.rows.map((r) => [r.muscle, r]));

    expect(byMuscle.legs.hasHistory).toBe(true);
    expect(byMuscle.legs.weeklySets).toBe(2); // не 4×2=8 по дочерним
    expect(byMuscle.legs.sraHours).toBe(sraForMuscle('legs', 'intermediate', 2, 0).recoveryHours);
    expect(byMuscle.legs.recoveryState).toBe('recovering');
    for (const child of ['quads', 'hamstrings', 'glutes', 'calves'] as const) {
      expect(byMuscle[child].hasHistory).toBe(false);
      expect(byMuscle[child].weeklySets).toBe(0);
      expect(byMuscle[child].sraHours).toBeNull();
    }
    expect(recoveryMuscles(data).some((r) => r.muscle === 'legs')).toBe(true);

    const highlights = buildBodyMapHighlightsForMode('recovery', data.rows, data.coveredGroups);
    const byGroup = Object.fromEntries(highlights.map((h) => [h.group, h]));
    for (const group of ['quads', 'hamstrings', 'glutes', 'calves'] as const) {
      expect(byGroup[group].color).toBe(VOLUME_STATUS_COLOR.approaching_mrv);
    }
  });

  it('подсветка «Восстановление»: recovering — approaching_mrv, recovered — optimal; recovering важнее на общей маске', () => {
    const sessions: HubDiarySession[] = [
      mkSession('2026-12-29', 'Жим штанги лёжа', 4, { weightKg: 80, reps: 8, muscleGroup: 'chest' }),
      mkSession('2026-12-29', 'Тяга штанги в наклоне', 4, { weightKg: 60, reps: 8, muscleGroup: 'back' }),
      // Трапеции восстановились (10 дней назад), но делят upper_back со спиной (она ещё восстанавливается).
      mkSession('2026-12-20', 'Шраги со штангой', 4, { weightKg: 60, reps: 10, muscleGroup: 'traps' }),
    ];
    const data = buildBodyMapStageData({ rows: [], level: 'intermediate', sessions, today: TODAY });
    const byMuscle = Object.fromEntries(data.rows.map((r) => [r.muscle, r]));
    expect(byMuscle.back.recoveryState).toBe('recovering');
    expect(byMuscle.traps.recoveryState).toBe('recovered');

    const highlights = buildBodyMapHighlightsForMode('recovery', data.rows, data.coveredGroups);
    const byGroup = Object.fromEntries(highlights.map((h) => [h.group, h]));
    const backSra = byMuscle.back.sraHours!;
    const backIntensity = Math.max(1, Math.round((1 - 24 / backSra) * 100));

    expect(byGroup.chest.color).toBe(VOLUME_STATUS_COLOR.approaching_mrv);
    expect(byGroup.chest.intensity).toBe(Math.max(1, Math.round((1 - 24 / byMuscle.chest.sraHours!) * 100)));
    // upper_back: recovering (спина) всегда побеждает recovered (трапеции), max — только внутри состояния.
    expect(byGroup.upper_back.color).toBe(VOLUME_STATUS_COLOR.approaching_mrv);
    expect(byGroup.upper_back.intensity).toBe(backIntensity);
    expect(byGroup.lats.color).toBe(VOLUME_STATUS_COLOR.approaching_mrv);
    expect(byGroup.lower_back.color).toBe(VOLUME_STATUS_COLOR.approaching_mrv);
    // Плечи не тренировались — без подсветки.
    expect(byGroup.shoulders).toBeUndefined();

    // Если спина восстановилась/не тренировалась, upper_back от трапеций — зелёный recovered 35.
    const onlyTraps = buildBodyMapStageData({
      rows: [],
      level: 'intermediate',
      sessions: [mkSession('2026-12-20', 'Шраги со штангой', 4, { weightKg: 60, reps: 10, muscleGroup: 'traps' })],
      today: TODAY,
    });
    const trapsHl = buildBodyMapHighlightsForMode('recovery', onlyTraps.rows, onlyTraps.coveredGroups);
    const trapsByGroup = Object.fromEntries(trapsHl.map((h) => [h.group, h]));
    expect(trapsByGroup.upper_back.color).toBe(VOLUME_STATUS_COLOR.optimal);
    expect(trapsByGroup.upper_back.intensity).toBe(35);
  });

  it('«Без нагрузки»: один предикат таблицы и подсветки (back без нагрузки + traps закрыты → lats/lower_back, без upper_back)', () => {
    const data = buildBodyMapStageData({
      rows: [{ exerciseId: 'bench_bar', day: 1, sets: 4 }],
      level: 'intermediate',
      sessions: [],
      today: TODAY,
    });
    // Сценарий: трапеции закрывают upper_back (нагрузка), спина — нет (0 сетов).
    const covered = [...data.coveredGroups, 'upper_back' as const];
    const withTrapsCovered = { ...data, coveredGroups: covered };

    const untrained = untrainedMuscles(withTrapsCovered);
    const backRow = untrained.find((r) => r.muscle === 'back');
    expect(backRow).toBeTruthy(); // спина в таблице: lats/lower_back не закрыты
    expect(untrained.some((r) => r.muscle === 'traps')).toBe(false); // трапеции закрыты upper_back

    const highlights = buildBodyMapHighlightsForMode('untrained', data.rows, covered);
    const groups = highlights.map((h) => h.group);
    expect(groups).toContain('lats');
    expect(groups).toContain('lower_back');
    expect(groups).not.toContain('upper_back');
    expect(groups).toContain('abs');

    // Строка в таблице ⇔ есть подсвеченная маска; подсвеченные маски принадлежат строкам таблицы.
    const untrainedGroupSet = new Set(untrained.flatMap((r) => r.groups));
    expect(groups.every((g) => untrainedGroupSet.has(g))).toBe(true);
    expect(groups.some((g) => g === 'chest')).toBe(false); // грудь загружена
    for (const r of untrained) {
      expect(r.groups.some((g) => groups.includes(g))).toBe(true);
    }
  });
});

/* ── UI: режим «Объём» ─────────────────────────────────────────────────── */

describe('StudioBodyMapStage — режим «Объём»', () => {
  it('карта с ролью img, вкладки с aria-selected, таблица-источник правды, RU-уровень и выбор мышцы', () => {
    render(
      <StudioBodyMapStage
        rows={[{ exerciseId: 'bench_bar', day: 1, sets: 4 }]}
        level="intermediate"
        sessions={[]}
        today={TODAY}
      />,
    );

    expect(screen.getByRole('heading', { level: 2, name: 'Карта тела' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Объём' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Восстановление' })).toHaveAttribute('aria-selected', 'false');
    expect(screen.getByRole('tab', { name: 'Без нагрузки' })).toHaveAttribute('aria-selected', 'false');

    // Уровень — по-русски, без сырого 'intermediate'.
    expect(screen.getByText(/С нагрузкой: 3 мышцы из 14 · ориентир: средний/)).toBeInTheDocument();
    expect(screen.queryByText(/intermediate/)).toBeNull();
    // Подсказка про гранулярность даты — только в режиме восстановления.
    expect(screen.queryByText(/SRA по дате без времени/)).toBeNull();

    const img = screen.getByRole('img', { name: /Модель тела/ });
    expect(img.getAttribute('aria-label')).toContain('Грудь');

    const table = screen.getByRole('table', { name: 'Карта тела: объём по мышцам' });
    const chestRow = rowEl(table, 'Грудь');
    expect(within(chestRow).getByText('4')).toBeInTheDocument();
    expect(within(chestRow).getByText('8 / 14 / 20')).toBeInTheDocument();
    expect(within(chestRow).getByText('ниже MEV')).toBeInTheDocument();

    // Вторичный объём жима (трицепс 0.45 × 4 = 1.8) — дробное число с запятой.
    const tricepsRow = rowEl(table, 'Трицепс');
    expect(within(tricepsRow).getByText('1,8')).toBeInTheDocument();
    expect(within(tricepsRow).getByText('4 / 8 / 14')).toBeInTheDocument();

    // Мышцы без нагрузки в таблицу объёма не попадают.
    expect(within(table).queryByText('Икры')).toBeNull();

    // Тап по строке → детали мышцы: сеты, ориентиры, состояние; SRA без истории — «нет данных».
    expect(screen.queryByRole('region', { name: /Детали мышцы/ })).toBeNull();
    fireEvent.click(chestRow);
    const detail = screen.getByRole('region', { name: 'Детали мышцы: Грудь' });
    expect(within(detail).getByText('Эффективные сеты/нед')).toBeInTheDocument();
    expect(within(detail).getByText('4')).toBeInTheDocument();
    expect(within(detail).getByText('4 / 0')).toBeInTheDocument();
    expect(within(detail).getByText('8 / 14 / 20')).toBeInTheDocument();
    expect(within(detail).getAllByText('ниже MEV').length).toBeGreaterThanOrEqual(1);
    expect(within(detail).getAllByText('нет данных').length).toBeGreaterThanOrEqual(2);
    expect(within(detail).queryByText(/\d+ ч/)).toBeNull();
    expect(within(detail).getByText(/Группы карты: Грудь/)).toBeInTheDocument();

    fireEvent.click(within(detail).getByRole('button', { name: 'Скрыть' }));
    expect(screen.queryByRole('region', { name: /Детали мышцы/ })).toBeNull();
  });

  it('композитная строка (Ноги) без собственных упражнений дневника: SRA в деталях скрыт', () => {
    render(
      <StudioBodyMapStage
        rows={[{ exerciseId: 'squat', day: 3, sets: 4 }]}
        level="intermediate"
        sessions={[]}
        today={TODAY}
      />,
    );
    const table = screen.getByRole('table', { name: 'Карта тела: объём по мышцам' });
    const legsRow = rowEl(table, 'Ноги');
    fireEvent.click(legsRow);
    const detail = screen.getByRole('region', { name: 'Детали мышцы: Ноги' });
    expect(within(detail).queryByText('SRA-ориентир')).toBeNull();
    expect(within(detail).queryByText('Восстановление')).toBeNull();
    expect(within(detail).getByText(/только по собственным упражнениям дневника/)).toBeInTheDocument();
    // Объёмная часть композита на месте.
    expect(within(detail).getByText('14 / 24 / 36')).toBeInTheDocument();
  });

  it('стрелки клавиатуры переключают режимы (SegTextTabs)', () => {
    render(
      <StudioBodyMapStage
        rows={[{ exerciseId: 'bench_bar', day: 1, sets: 4 }]}
        level="intermediate"
        sessions={[]}
        today={TODAY}
      />,
    );
    const volTab = screen.getByRole('tab', { name: 'Объём' });
    volTab.focus();
    fireEvent.keyDown(volTab, { key: 'ArrowRight' });
    expect(screen.getByRole('tab', { name: 'Восстановление' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Объём' })).toHaveAttribute('aria-selected', 'false');
  });
});

/* ── UI: режим «Восстановление (SRA)» ──────────────────────────────────── */

describe('StudioBodyMapStage — режим «Восстановление (SRA)»', () => {
  it('показывает дату, часы движка, статус, подсказку о гранулярности даты; без истории — «нет данных»', () => {
    const sessions: HubDiarySession[] = [
      mkSession('2026-12-29', 'Жим штанги лёжа', 4, { weightKg: 80, reps: 8, muscleGroup: 'chest' }),
      mkSession('2026-12-20', 'Тяга штанги в наклоне', 4, { weightKg: 60, reps: 8, muscleGroup: 'back' }),
    ];
    const expectedChest = sraForMuscle('chest', 'intermediate', 4, 0).recoveryHours;
    const expectedBack = sraForMuscle('back', 'intermediate', 0, 0).recoveryHours;

    render(
      <StudioBodyMapStage
        rows={[{ exerciseId: 'bench_bar', day: 1, sets: 4 }]}
        level="intermediate"
        sessions={sessions}
        today={TODAY}
      />,
    );
    fireEvent.click(screen.getByRole('tab', { name: 'Восстановление' }));
    expect(screen.getByRole('tab', { name: 'Восстановление' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText(/SRA по дате без времени — ориентир/)).toBeInTheDocument();

    const table = screen.getByRole('table', { name: 'Карта тела: восстановление (SRA)' });
    const chestRow = rowEl(table, 'Грудь');
    expect(within(chestRow).getByText('2026-12-29 · 1 дн.')).toBeInTheDocument();
    expect(within(chestRow).getByText(String(expectedChest))).toBeInTheDocument();
    expect(within(chestRow).getByText('ещё восстанавливается')).toBeInTheDocument();

    const backRow = rowEl(table, 'Спина');
    expect(within(backRow).getByText('2026-12-20 · 10 дн.')).toBeInTheDocument();
    expect(within(backRow).getByText(String(expectedBack))).toBeInTheDocument();
    expect(within(backRow).getByText('восстановилась')).toBeInTheDocument();

    const shouldersRow = rowEl(table, 'Плечи');
    expect(within(shouldersRow).getAllByText('нет данных').length).toBeGreaterThanOrEqual(2);
    expect(within(shouldersRow).getByText('—')).toBeInTheDocument();
    expect(within(shouldersRow).queryByText(/восстанавливается|восстановилась/)).toBeNull();

    // Карта режима восстановления: грудь — оранжевая (идёт SRA), спина — зелёная (восстановилась).
    expect(screen.getByRole('button', { name: /^Грудь: интенсивность,/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Верх спины: интенсивность, 35%$/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Плечи: интенсивность,/ })).toBeNull();

    // Детали выбранной мышцы показывают SRA-часы, недельную сумму (SRA) и дату.
    fireEvent.click(chestRow);
    const detail = screen.getByRole('region', { name: 'Детали мышцы: Грудь' });
    expect(within(detail).getByText(`${expectedChest} ч`)).toBeInTheDocument();
    expect(within(detail).getByText('4 · тяжёлых 0')).toBeInTheDocument();
    expect(within(detail).getByText('2026-12-29 · 1 дн. назад')).toBeInTheDocument();
    expect(within(detail).getByText('ещё восстанавливается')).toBeInTheDocument();
  });

  it('level=null → «нет ориентира» в SRA-часах и статусе вместо intermediate-расчёта', () => {
    const sessions: HubDiarySession[] = [
      mkSession('2026-12-29', 'Жим штанги лёжа', 4, { weightKg: 80, reps: 8, muscleGroup: 'chest' }),
    ];
    render(
      <StudioBodyMapStage
        rows={[{ exerciseId: 'bench_bar', day: 1, sets: 4 }]}
        level={null}
        sessions={sessions}
        today={TODAY}
      />,
    );
    fireEvent.click(screen.getByRole('tab', { name: 'Восстановление' }));
    expect(screen.getByText(/Уровень не задан — SRA-ориентир не рассчитывается/)).toBeInTheDocument();

    const table = screen.getByRole('table', { name: 'Карта тела: восстановление (SRA)' });
    const chestRow = rowEl(table, 'Грудь');
    expect(within(chestRow).getByText('2026-12-29 · 1 дн.')).toBeInTheDocument();
    expect(within(chestRow).getAllByText('нет ориентира').length).toBe(2);
    expect(within(chestRow).queryByText(/восстанавливается|восстановилась/)).toBeNull();
    expect(within(chestRow).queryByText(/^\d+$/)).toBeNull();
    expect(
      screen.getByText(/Уровень не задан — SRA-ориентир и статус восстановления показывают «нет ориентира»/),
    ).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: /Модель тела/ })).toBeNull();
  });

  it('нет записей в дневнике → честное пустое состояние, а не нули', () => {
    render(
      <StudioBodyMapStage
        rows={[{ exerciseId: 'bench_bar', day: 1, sets: 4 }]}
        level="intermediate"
        sessions={[]}
        today={TODAY}
      />,
    );
    fireEvent.click(screen.getByRole('tab', { name: 'Восстановление' }));
    expect(
      screen.getByText('Нет данных о нагрузке — карта появится после первых тренировок в дневнике'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('table', { name: 'Карта тела: восстановление (SRA)' })).toBeNull();
  });

  it('storage-событие после записи дневника обновляет восстановление без ремаунта', () => {
    render(
      <StudioBodyMapStage rows={[{ exerciseId: 'bench_bar', day: 1, sets: 4 }]} level="intermediate" today={TODAY} />,
    );
    fireEvent.click(screen.getByRole('tab', { name: 'Восстановление' }));
    expect(
      screen.getByText('Нет данных о нагрузке — карта появится после первых тренировок в дневнике'),
    ).toBeInTheDocument();

    localStorage.setItem(
      'he_workout_log_v2',
      JSON.stringify([
        {
          date: '2026-12-29',
          exercises: [{ exerciseName: 'Жим штанги лёжа', muscleGroup: 'chest', sets: [{ weightKg: 80, reps: 8 }] }],
        },
        {
          date: '2026-12-28',
          exercises: [
            {
              exerciseName: 'Жим штанги лёжа',
              muscleGroup: 'chest',
              sets: [
                { weightKg: 80, reps: 8 },
                { weightKg: 80, reps: 8 },
              ],
            },
          ],
        },
      ]),
    );
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'he_workout_log_v2' }));
    });

    const table = screen.getByRole('table', { name: 'Карта тела: восстановление (SRA)' });
    const chestRow = rowEl(table, 'Грудь');
    // Недельная сумма 1 + 2 = 3 сета → sraForMuscle(…, 3, 0).
    const expected = sraForMuscle('chest', 'intermediate', 3, 0).recoveryHours;
    expect(within(chestRow).getByText('2026-12-29 · 1 дн.')).toBeInTheDocument();
    expect(within(chestRow).getByText(String(expected))).toBeInTheDocument();
    expect(within(chestRow).getByText('ещё восстанавливается')).toBeInTheDocument();
  });
});

/* ── UI: режим «Без нагрузки» ──────────────────────────────────────────── */

describe('StudioBodyMapStage — режим «Без нагрузки»', () => {
  it('список и подсветка мышц с нулевым объёмом; загруженные не попадают', () => {
    render(
      <StudioBodyMapStage
        rows={[{ exerciseId: 'bench_bar', day: 1, sets: 4 }]}
        level="intermediate"
        sessions={[]}
        today={TODAY}
      />,
    );
    fireEvent.click(screen.getByRole('tab', { name: 'Без нагрузки' }));

    const table = screen.getByRole('table', { name: 'Карта тела: мышцы без нагрузки' });
    expect(rowEl(table, 'Спина')).toBeTruthy();
    expect(within(rowEl(table, 'Спина')).getByText('без нагрузки')).toBeInTheDocument();
    expect(rowEl(table, 'Кор')).toBeTruthy();
    expect(within(table).queryByText('Грудь')).toBeNull();
    expect(within(table).queryByText('Трицепс')).toBeNull();

    // Подсветка «без нагрузки»: группы core (abs/obliques) подсвечены цветом below_mev.
    const absBtn = screen.getByRole('button', { name: /^Пресс: интенсивность, 70%$/ });
    expect(absBtn).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Грудь: интенсивность,/ })).toBeNull();
  });

  it('нет данных о нагрузке за неделю → Note без выдуманных мышц и цифр', () => {
    render(<StudioBodyMapStage rows={[]} level="intermediate" sessions={[]} today={TODAY} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Без нагрузки' }));
    expect(
      screen.getByText('Нет данных о нагрузке за неделю — карта появится после первых тренировок в дневнике'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.queryByRole('img', { name: /Модель тела/ })).toBeNull();
  });
});

/* ── Пустые состояния, «нет ориентира» и выбор ─────────────────────────── */

describe('StudioBodyMapStage — пустые состояния, «нет ориентира» и выбор', () => {
  it('нет строк объёма и дневника → Note, без карты/таблицы/цифр', () => {
    const { container } = render(<StudioBodyMapStage rows={[]} level="intermediate" sessions={[]} today={TODAY} />);
    expect(
      screen.getByText('Нет данных о нагрузке — карта появится после первых тренировок в дневнике'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.queryByRole('img', { name: /Модель тела/ })).toBeNull();
    expect(container.textContent || '').not.toContain('NaN');
    expect(container.textContent || '').not.toContain('undefined');
    // Вкладки остаются доступными.
    expect(screen.getByRole('tab', { name: 'Восстановление' })).toBeInTheDocument();
  });

  it('level=null → строка «нет ориентира», карта без подсветки и честная заметка', () => {
    render(
      <StudioBodyMapStage
        rows={[{ exerciseId: 'bench_bar', day: 1, sets: 4 }]}
        level={null}
        sessions={[]}
        today={TODAY}
      />,
    );
    const table = screen.getByRole('table', { name: 'Карта тела: объём по мышцам' });
    const chestRow = rowEl(table, 'Грудь');
    expect(within(chestRow).getAllByText('нет ориентира').length).toBe(2);
    expect(screen.getByText(/Ориентиры MEV\/MAV\/MRV не заданы/)).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: /Модель тела/ })).toBeNull();
  });

  it('выбор мышцы сбрасывается при смене режима и берётся из строк текущего режима', () => {
    render(
      <StudioBodyMapStage
        rows={[{ exerciseId: 'bench_bar', day: 1, sets: 4 }]}
        level="intermediate"
        sessions={[]}
        today={TODAY}
      />,
    );
    // Объём: выбираем Грудь.
    const volumeTable = screen.getByRole('table', { name: 'Карта тела: объём по мышцам' });
    fireEvent.click(rowEl(volumeTable, 'Грудь'));
    expect(screen.getByRole('region', { name: 'Детали мышцы: Грудь' })).toBeInTheDocument();

    // Переход в «Без нагрузки»: деталь закрыта (Грудь не в строках режима).
    fireEvent.click(screen.getByRole('tab', { name: 'Без нагрузки' }));
    expect(screen.queryByRole('region', { name: /Детали мышцы/ })).toBeNull();

    // Выбираем Кор в «Без нагрузки» → деталь Кора.
    const untrainedTable = screen.getByRole('table', { name: 'Карта тела: мышцы без нагрузки' });
    fireEvent.click(rowEl(untrainedTable, 'Кор'));
    expect(screen.getByRole('region', { name: 'Детали мышцы: Кор' })).toBeInTheDocument();

    // Возврат в «Объём»: выбор сброшен, деталь закрыта.
    fireEvent.click(screen.getByRole('tab', { name: 'Объём' }));
    expect(screen.queryByRole('region', { name: /Детали мышцы/ })).toBeNull();
  });
});

/* ── Встраивание в VolumeHub ───────────────────────────────────────────── */

describe('VolumeHub — встраивание карты тела (L-V3)', () => {
  it('в разделе «Объём» рендерится карта тела с таблицей объёма по строкам хаба', () => {
    render(<VolumeHub initialMode="volume" />);
    expect(screen.getByRole('heading', { level: 2, name: 'Карта тела' })).toBeInTheDocument();
    const table = screen.getByRole('table', { name: 'Карта тела: объём по мышцам' });
    expect(rowEl(table, 'Грудь')).toBeTruthy();
    expect(rowEl(table, 'Ноги')).toBeTruthy();
    // Дефолтные строки хаба: жим 4, тяга 3, присед 4 → у груди 4 эффективных сета, ориентир 8 / 14 / 20.
    expect(within(rowEl(table, 'Грудь')).getByText('4')).toBeInTheDocument();
    expect(within(rowEl(table, 'Грудь')).getByText('8 / 14 / 20')).toBeInTheDocument();
  });
});
