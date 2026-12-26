/**
 * diary-speediance-import-2026-12-26.test.tsx — UI-импорт JSON Speediance в DiaryToolsView:
 *  • карточка «Импорт из Speediance»: скрытый input (.json), доступная кнопка (minHeight 44, aria),
 *    подсказка про офлайн и невыдуманные RIR/RPE;
 *  • превью (тренировки/кардио/несопоставленные/ошибки/предупреждения) → подтверждение;
 *  • сохранение силовых через diary.saveWorkoutLog, кардио — через importCardioEntriesChecked;
 *  • невалидный JSON → ошибка без сохранения; повторный выбор того же файла (value сброшен);
 *  • без сети (fetch/XMLHttpRequest не вызываются), честный статус при недоступном saveWorkoutLog.
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { cleanup, render, screen, fireEvent, waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { _resetProfileModuleStateForTests } from '../../../../core/profile-manager';

vi.mock('../../../../core/apk-share', async (importOriginal) => {
  const actual = await importOriginal<any>();
  return {
    ...actual,
    saveCsvApk: vi.fn(async () => 'saved'),
    saveTextFileApk: vi.fn(async () => 'saved'),
    printHtmlApk: vi.fn(async () => 'saved'),
  };
});

import { DiaryToolsView } from '../DiaryToolsView';
import { loadCardioLog, saveCardioLogEntry } from '../../../../engines/lms/cardio-diary.engine';

const strengthRecord = (withUnknown = false) => ({
  trainingId: 'spd-1001',
  startTime: '2026-12-20T10:00:00',
  title: 'Push Day',
  durationMin: 55,
  exercises: [
    {
      actionLibraryName: 'Dumbbell Bench Press',
      sets: [
        { weight: 30, reps: 10, rir: 2 },
        { weight: 32.5, reps: 8 },
      ],
    },
    ...(withUnknown ? [{ actionLibraryName: 'Zercher Sled Drag', sets: [{ weight: 40, reps: 12, rir: 3 }] }] : []),
  ],
});

const cardioRecord = () => ({
  trainingId: 'spd-c-2001',
  startTime: '2026-12-21T09:00:00',
  title: 'Rowing HIIT',
  trainingTime: 1800,
  totalDistance: 6500,
  calorie: 320,
  avgHr: 142,
});

const speedianceExport = (opts: { withUnknown?: boolean; withCardio?: boolean; withStrength?: boolean } = {}) => ({
  weightUnit: 'kg',
  workouts: [
    ...(opts.withStrength !== false ? [strengthRecord(!!opts.withUnknown)] : []),
    ...(opts.withCardio !== false ? [cardioRecord()] : []),
  ],
});

function makeHub(opts: { diary?: any; historyWorkouts?: any[]; onRefresh?: () => void } = {}) {
  const savedWorkouts: any[] = [];
  const diary = opts.diary ?? {
    saveWorkoutLog: vi.fn(async (w: any) => {
      savedWorkouts.push(w);
    }),
  };
  const onRefresh = opts.onRefresh ?? vi.fn();
  const hub = {
    diary,
    historyWorkouts: opts.historyWorkouts ?? [],
    macrocycle: null,
    trainingOutput: null,
    goal: 'bulk',
    level: 'intermediate',
    daysPerWeek: 4,
    splitType: 'auto',
    periodizationType: 'auto',
    mesoLength: 12,
    trainingArchive: [],
    setTrainingArchive: () => {},
    trainingReportGenerated: false,
    setTrainingReportGenerated: () => {},
    measurements: [],
    setMeasurements: () => {},
    dupes: [],
    setDupes: () => {},
    dupesBusy: false,
    setDupesBusy: () => {},
    onRefresh,
  } as any;
  return { hub, diary, savedWorkouts, onRefresh };
}

function uploadSpeediance(file: File) {
  const input = screen.getByTestId('speediance-import-file') as HTMLInputElement;
  fireEvent.change(input, { target: { files: [file] } });
}

const jsonFile = (payload: unknown, name = 'speediance-export.json') =>
  new File([typeof payload === 'string' ? payload : JSON.stringify(payload)], name, {
    type: 'application/json',
  });

let fetchMock: ReturnType<typeof vi.fn>;
let originalFetch: unknown;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let xhrOpenSpy: any;

beforeEach(() => {
  localStorage.clear();
  _resetProfileModuleStateForTests();
  vi.clearAllMocks();
  fetchMock = vi.fn();
  originalFetch = (globalThis as any).fetch;
  (globalThis as any).fetch = fetchMock;
  xhrOpenSpy = vi.spyOn(XMLHttpRequest.prototype, 'open').mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  xhrOpenSpy.mockRestore();
  if (originalFetch === undefined) delete (globalThis as any).fetch;
  else (globalThis as any).fetch = originalFetch;
  localStorage.clear();
  _resetProfileModuleStateForTests();
  vi.restoreAllMocks();
});

describe('DiaryToolsView: карточка импорта из Speediance', () => {
  it('рендерит блок, скрытый input .json, доступную кнопку (minHeight 44, aria) и подсказку', () => {
    const { hub } = makeHub();
    render(<DiaryToolsView hub={hub} />);

    expect(screen.getByText('📥 Импорт из Speediance')).toBeTruthy();
    expect(document.body.textContent).toContain(
      'Офлайн JSON из Speediance → силовые/кардио в дневник; RIR/RPE не выдумываются',
    );

    const input = screen.getByTestId('speediance-import-file') as HTMLInputElement;
    expect(input.type).toBe('file');
    expect(input.accept).toBe('.json,application/json');
    expect(input.getAttribute('aria-label')).toContain('Speediance');
    expect(input.style.display).toBe('none');

    const btn = screen.getByRole('button', { name: 'Выбрать JSON-файл экспорта Speediance' });
    expect(btn.getAttribute('type')).toBe('button');
    expect(btn.style.minHeight).toBe('44px');

    // Полный бэкап не сломан и остаётся на месте
    expect(screen.getByText('💾 Полный бэкап')).toBeTruthy();

    const src = readFileSync(join(process.cwd(), 'src/ui/screens/TrainingScreen_parts/DiaryToolsView.tsx'), 'utf8');
    expect(src).toContain('parseSpeedianceExport');
    expect(src).toContain('importCardioEntriesChecked');
    expect(src).toContain('speediance-import-file');
    expect(src).toContain('speediance-import-confirm');
    expect(src).toMatch(/accept="\.json,application\/json"/);
    expect(src).not.toMatch(/\bfetch\s*\(/);
    expect(src).not.toMatch(/XMLHttpRequest/);
    expect(src).not.toMatch(/window\.open\s*\(/);
    expect(src).not.toMatch(/\balert\s*\(/);
    expect(src).not.toMatch(/window\.confirm\s*\(/);
  });

  it('валидный JSON: превью без записи → подтверждение → saveWorkoutLog + кардио + onRefresh + статус', async () => {
    const { hub, diary, savedWorkouts, onRefresh } = makeHub();
    render(<DiaryToolsView hub={hub} />);

    uploadSpeediance(jsonFile(speedianceExport({ withUnknown: true })));

    const preview = await screen.findByTestId('speediance-import-preview');
    expect(preview.textContent).toContain('speediance-export.json');
    expect(preview.textContent).toContain('Тренировки: 1');
    expect(preview.textContent).toContain('Кардио: 1');
    expect(preview.textContent).toContain('Несопоставленные упражнения: 1');
    expect(preview.textContent).toContain('Zercher Sled Drag');

    // До подтверждения ничего не сохранено
    expect(diary.saveWorkoutLog).not.toHaveBeenCalled();
    expect(loadCardioLog()).toHaveLength(0);
    expect(onRefresh).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId('speediance-import-confirm'));

    await waitFor(() => expect(diary.saveWorkoutLog).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(onRefresh).toHaveBeenCalledTimes(1));

    expect(savedWorkouts).toHaveLength(1);
    const saved = savedWorkouts[0];
    expect(saved.id).toBe('spd-1001');
    expect(saved.date).toBe('2026-12-20');
    expect(saved.source).toBe('import');
    expect(saved.provenanceSource).toBe('speediance');
    expect(saved.exercises).toHaveLength(2);
    const bench = saved.exercises[0];
    expect(bench.exerciseId).toBe('bench_db');
    expect(bench.sets).toHaveLength(2);
    expect(bench.sets[0]).toMatchObject({ weight: 30, reps: 10, rir: 2 });
    // RIR не выдуман: без явного RIR/RPE — 0 + rirMissing
    expect(bench.sets[1].rir).toBe(0);
    expect(bench.sets[1].rirMissing).toBe(true);
    expect(saved.exercises[1].exerciseName).toBe('Zercher Sled Drag');

    const cardio = loadCardioLog();
    expect(cardio).toHaveLength(1);
    expect(cardio[0]).toMatchObject({
      id: 'spd-c-2001',
      date: '2026-12-21',
      type: 'hiit',
      sport: 'row',
      durationMin: 30,
      distanceKm: 6.5,
      avgHr: 142,
      calories: 320,
      source: 'import',
      provenanceSource: 'speediance',
    });
    expect(localStorage.getItem('he_cardio_sessions')).toBeTruthy();

    const status = await screen.findByTestId('diary-tools-status');
    await waitFor(() => expect(status.textContent).toContain('добавлено 1 тренировка, 1 кардио, unmatched 1'));
    expect(screen.queryByTestId('speediance-import-preview')).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(xhrOpenSpy).not.toHaveBeenCalled();
  });

  it('невалидный JSON и файл без массива тренировок: ошибка, превью нет, сохранений нет', async () => {
    const { hub, diary, onRefresh } = makeHub();
    render(<DiaryToolsView hub={hub} />);

    uploadSpeediance(jsonFile('{не json', 'broken.json'));
    const status = await screen.findByTestId('diary-tools-status');
    await waitFor(() => expect(status.textContent).toContain('Неверный JSON'));
    expect(status.textContent).toContain('Speediance: ничего не импортировано');
    expect(screen.queryByTestId('speediance-import-preview')).toBeNull();
    expect(diary.saveWorkoutLog).not.toHaveBeenCalled();
    expect(loadCardioLog()).toHaveLength(0);
    expect(onRefresh).not.toHaveBeenCalled();

    uploadSpeediance(jsonFile({ hello: 'world' }, 'not-speediance.json'));
    await waitFor(() => expect(screen.getByTestId('diary-tools-status').textContent).toContain('Не найден массив'));
    expect(screen.queryByTestId('speediance-import-preview')).toBeNull();
    expect(diary.saveWorkoutLog).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(xhrOpenSpy).not.toHaveBeenCalled();
  });

  it('повторный выбор того же файла: input.value сбрасывается, превью открывается снова', async () => {
    const { hub } = makeHub();
    render(<DiaryToolsView hub={hub} />);

    const input = screen.getByTestId('speediance-import-file') as HTMLInputElement;
    const valueSets: string[] = [];
    Object.defineProperty(input, 'value', {
      configurable: true,
      get: () => '',
      set: (v: string) => {
        valueSets.push(String(v));
      },
    });
    const text = JSON.stringify(speedianceExport({ withCardio: false }));
    fireEvent.change(input, { target: { files: [new File([text], 'same.json', { type: 'application/json' })] } });
    await screen.findByTestId('speediance-import-preview');
    // input.value сброшен сразу после выбора — тот же файл можно выбрать повторно
    expect(valueSets).toContain('');

    fireEvent.click(screen.getByRole('button', { name: 'Отменить импорт из Speediance' }));
    expect(screen.queryByTestId('speediance-import-preview')).toBeNull();

    fireEvent.change(input, { target: { files: [new File([text], 'same.json', { type: 'application/json' })] } });
    expect(await screen.findByTestId('speediance-import-preview')).toBeTruthy();
    expect(valueSets.filter((v) => v === '').length).toBeGreaterThanOrEqual(2);
  });

  it('существующее кардио не дублируется (existingCardio в дедупе движка)', async () => {
    saveCardioLogEntry({
      id: 'existing-cardio',
      date: '2026-12-21',
      type: 'hiit',
      durationMin: 30,
      distanceKm: 6.5,
      completed: true,
      sport: 'row',
    });
    const { hub, savedWorkouts } = makeHub();
    render(<DiaryToolsView hub={hub} />);

    uploadSpeediance(jsonFile(speedianceExport({ withUnknown: false })));
    const preview = await screen.findByTestId('speediance-import-preview');
    expect(preview.textContent).toContain('Тренировки: 1');
    expect(preview.textContent).toContain('Кардио: 0');

    fireEvent.click(screen.getByTestId('speediance-import-confirm'));
    await waitFor(() => expect(savedWorkouts).toHaveLength(1));
    const cardio = loadCardioLog();
    expect(cardio).toHaveLength(1);
    expect(cardio[0].id).toBe('existing-cardio');
    const status = await screen.findByTestId('diary-tools-status');
    await waitFor(() => expect(status.textContent).toContain('добавлено 1 тренировка, 0 кардио'));
  });

  it('нет diary.saveWorkoutLog — честная ошибка без падения и без молчаливой потери', async () => {
    const onRefresh = vi.fn();
    const { hub } = makeHub({ diary: {}, onRefresh });
    render(<DiaryToolsView hub={hub} />);

    uploadSpeediance(jsonFile(speedianceExport({ withCardio: false })));
    await screen.findByTestId('speediance-import-preview');
    fireEvent.click(screen.getByTestId('speediance-import-confirm'));

    const status = await screen.findByTestId('diary-tools-status');
    await waitFor(() => expect(status.textContent).toContain('saveWorkoutLog'));
    expect(status.textContent).toContain('недоступно');
    expect(status.textContent).toContain('добавлено 0 тренировок');
    expect(onRefresh).toHaveBeenCalledTimes(1);
    expect(loadCardioLog()).toHaveLength(0);
    expect(screen.queryByTestId('speediance-import-preview')).toBeNull();
  });
});
