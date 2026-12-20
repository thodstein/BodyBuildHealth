/**
 * diary-data-center.test.tsx — «Центр данных» дневника (E1/E2/E3/E4):
 * счётчики, ZIP через saveBlobApk, CSV-пресеты, импорт файла с dry-run
 * превью/стратегией/отменой, откат последнего импорта, проверка данных,
 * честный статус Health Connect, единицы профиля; без a.download/window.open/
 * window.confirm/alert/<select>/checkbox.
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { cleanup, render, screen, fireEvent, waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { WorkoutLog } from '../../../../core/types';
import { createDiaryBackupV2FromData, clearRollbackSnapshot } from '../../../../engines/diary-backup-v2';
import { _resetProfileModuleStateForTests } from '../../../../core/profile-manager';
import { getProfileUnits } from '../../../../core/profile-units';

vi.mock('../../../../core/apk-share', async (importOriginal) => {
  const actual = await importOriginal<any>();
  return {
    ...actual,
    saveBlobApk: vi.fn(async () => 'saved'),
    saveCsvApk: vi.fn(async () => 'saved'),
  };
});

import { DiaryDataCenter } from '../DiaryDataCenter';
import { saveBlobApk, saveCsvApk } from '../../../../core/apk-share';

const mkWorkout = (id: string, date: string, weight = 80, reps = 8): WorkoutLog => ({
  id,
  date,
  duration: 55,
  split: 'Верх',
  overallRPE: 8,
  recoveryBefore: 4,
  notes: '',
  exercises: [
    {
      id: `${id}_ex`,
      date,
      exerciseId: 'bench_press',
      exerciseName: 'Жим штанги лёжа',
      sets: [{ weight, reps, rir: 2, rpe: 8 }],
      totalVolume: weight * reps,
      estimated1RM: 100,
      isCompound: true,
    },
  ],
});

function makeFakeDiary(initial: WorkoutLog[] = []) {
  let logs: WorkoutLog[] = JSON.parse(JSON.stringify(initial));
  return {
    log: () => logs,
    getWorkoutLogs: async () => JSON.parse(JSON.stringify(logs)),
    saveWorkoutLog: async (w: WorkoutLog) => {
      const copy = JSON.parse(JSON.stringify(w));
      const idx = logs.findIndex((l) => l.id === w.id);
      if (idx >= 0) logs[idx] = copy;
      else logs.push(copy);
    },
    deleteWorkoutLog: async (id: string) => {
      const before = logs.length;
      logs = logs.filter((l) => l.id !== id);
      return logs.length !== before;
    },
  };
}

function makeHub(diary: ReturnType<typeof makeFakeDiary>, historyWorkouts: WorkoutLog[]) {
  return {
    diary,
    historyWorkouts,
    onRefresh: vi.fn(),
  } as any;
}

beforeEach(() => {
  localStorage.clear();
  clearRollbackSnapshot();
  vi.clearAllMocks();
  _resetProfileModuleStateForTests();
});

afterEach(() => {
  cleanup();
  clearRollbackSnapshot();
  localStorage.clear();
  _resetProfileModuleStateForTests();
});

/** Дождаться первичной загрузки счётчиков (иначе setState после useEffect вне act). */
const waitCountsLoaded = () => waitFor(() => expect(screen.queryAllByText('…')).toHaveLength(0));

describe('DiaryDataCenter: source-guard и базовый рендер', () => {
  it('source-guard: без a.download/window.open/confirm/alert/<select>/checkbox, через apk-share', () => {
    const src = readFileSync(join(process.cwd(), 'src/ui/screens/TrainingScreen_parts/DiaryDataCenter.tsx'), 'utf8');
    expect(src).not.toMatch(/a\.download\s*=/);
    expect(src).not.toMatch(/window\.open\s*\(/);
    expect(src).not.toMatch(/window\.confirm\s*\(/);
    expect(src).not.toMatch(/\balert\s*\(/);
    expect(src).not.toMatch(/<select\b/);
    expect(src).not.toMatch(/type=\s*["']checkbox["']/);
    expect(src).toContain('saveBlobApk');
    expect(src).toContain('saveCsvApk');
    expect(src).toContain('shareOutcomeLabel');
    expect(src).toContain('getHealthBridgeAvailability');
  });

  it('счётчики разделов и кнопки на месте; заметки/сон/практики учитываются', async () => {
    localStorage.setItem('he_weight_log', JSON.stringify([{ date: '2026-12-01', weight: 80 }]));
    localStorage.setItem('he_warmup_diary', JSON.stringify([{ id: 'w1', date: '2026-12-01', done: true, quality: 4 }]));
    localStorage.setItem(
      'he_coach_notes',
      JSON.stringify({ version: 1, items: [{ id: 'n1', title: 'Заметка', body: 'x' }] }),
    );
    const diary = makeFakeDiary([mkWorkout('w1', '2026-12-01')]);
    const hub = makeHub(diary, [mkWorkout('w1', '2026-12-01')]);
    render(<DiaryDataCenter hub={hub} />);
    expect(screen.getByText('📊 Центр данных')).toBeTruthy();
    expect(screen.getByText('🔄 Обновить')).toBeTruthy();
    expect(screen.getByTestId('data-center-zip')).toBeTruthy();
    expect(screen.getByText('📤 CSV расширенный')).toBeTruthy();
    expect(screen.getByText('📤 CSV Strong-вид')).toBeTruthy();
    expect(screen.getByText('📤 CSV Hevy-вид')).toBeTruthy();
    expect(screen.getByText('📥 Импорт файла')).toBeTruthy();
    expect(screen.getByText('🩺 Проверка данных')).toBeTruthy();
    expect(screen.getByText('❤️ Health Connect')).toBeTruthy();
    const huaweiBox = document.querySelector('[data-health="huawei-connect"]') as HTMLElement | null;
    expect(huaweiBox).not.toBeNull();
    expect(huaweiBox!.textContent).toContain('Huawei Health');
    expect(huaweiBox!.textContent).toContain('Health Connect');
    expect(huaweiBox!.textContent).toContain('CSV/JSON');
    expect(huaweiBox!.textContent).toContain('Прямое облако Huawei Health Kit не используется');
    expect(screen.getByText('⚖️ Единицы измерения')).toBeTruthy();
    expect(document.body.textContent).toContain(
      'Отображение и ввод — в выбранных единицах; хранение и экспорт (ZIP/CSV) всегда в кг/см.',
    );
    await waitFor(() => expect(screen.getByText('заметки').previousElementSibling?.textContent).toBe('1'));
    expect(screen.getByText('сон').previousElementSibling?.textContent).toBe('0');
    expect(screen.getByText('практики').previousElementSibling?.textContent).toBe('1');
  });
});

describe('DiaryDataCenter: ZIP и CSV-экспорт', () => {
  it('«Скачать всё (ZIP)» вызывает saveBlobApk с application/zip и показывает честный статус', async () => {
    const w = mkWorkout('w1', '2026-12-01');
    const diary = makeFakeDiary([w]);
    render(<DiaryDataCenter hub={makeHub(diary, [w])} />);
    await waitCountsLoaded();
    fireEvent.click(screen.getByTestId('data-center-zip'));
    await waitFor(() => expect(saveBlobApk).toHaveBeenCalledTimes(1));
    const [filename, blob] = vi.mocked(saveBlobApk).mock.calls[0];
    expect(filename).toMatch(/^diary_full_\d{4}-\d{2}-\d{2}\.zip$/);
    expect(blob).toBeInstanceOf(Blob);
    expect((blob as Blob).type).toBe('application/zip');
    expect((blob as Blob).size).toBeGreaterThan(100);
    const status = await screen.findByTestId('data-center-status');
    expect(status.textContent).toContain('ZIP:');
    expect(status.textContent).toContain('Сохранено');
  });

  it('CSV-пресеты (расширенный/Strong/Hevy) идут через saveCsvApk со своими именами', async () => {
    const w = mkWorkout('w1', '2026-12-01');
    const diary = makeFakeDiary([w]);
    render(<DiaryDataCenter hub={makeHub(diary, [w])} />);
    await waitCountsLoaded();
    fireEvent.click(screen.getByText('📤 CSV расширенный'));
    fireEvent.click(screen.getByText('📤 CSV Strong-вид'));
    fireEvent.click(screen.getByText('📤 CSV Hevy-вид'));
    await waitFor(() => expect(saveCsvApk).toHaveBeenCalledTimes(3));
    const names = vi.mocked(saveCsvApk).mock.calls.map((c) => c[0]);
    expect(names[0]).toMatch(/^diary_workouts_\d{4}-\d{2}-\d{2}\.csv$/);
    expect(names[1]).toMatch(/^diary_strong_\d{4}-\d{2}-\d{2}\.csv$/);
    expect(names[2]).toMatch(/^diary_hevy_\d{4}-\d{2}-\d{2}\.csv$/);
    expect(String(vi.mocked(saveCsvApk).mock.calls[0][1])).toContain('date,workoutId,workoutName');
    expect(String(vi.mocked(saveCsvApk).mock.calls[1][1])).toContain('Date,Workout Name,Duration,Exercise Name');
    expect(String(vi.mocked(saveCsvApk).mock.calls[2][1])).toContain('title,start_time,end_time');
    const status = await screen.findByTestId('data-center-status');
    expect(status.textContent).toContain('Сохранено');
  });
});

describe('DiaryDataCenter: импорт файла, превью, откат', () => {
  const uploadFile = (file: File) => {
    const input = screen.getByLabelText('Файл для импорта') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });
  };

  it('JSON v2: dry-run превью → отмена → импорт → откат последнего импорта', async () => {
    const existing = mkWorkout('w_exist', '2026-12-01');
    const incoming = mkWorkout('w_new', '2026-12-02');
    const diary = makeFakeDiary([existing]);
    const hub = makeHub(diary, [existing]);
    const backup = createDiaryBackupV2FromData(
      { workouts: [incoming], weightLog: [{ date: '2026-12-02', weight: 81 }] },
      { appVersion: '3.0.5', exportedAt: '2026-12-20T10:00:00.000Z' },
    );
    render(<DiaryDataCenter hub={hub} />);
    await waitCountsLoaded();

    uploadFile(new File([JSON.stringify(backup)], 'diary_backup.json', { type: 'application/json' }));
    const preview = await screen.findByTestId('import-preview');
    expect(preview.textContent).toContain('diary_backup.json');
    expect(preview.textContent).toContain('Бэкап v2');
    expect(preview.textContent).toContain('Добавить: 2');
    expect(preview.textContent).toContain('Обновить: 0');
    expect(preview.textContent).toContain('Пропустить: 0');
    expect(preview.textContent).toContain('Конфликтов: 0');
    expect(diary.log()).toHaveLength(1); // dry-run ничего не записал

    // Отмена очищает превью и не пишет данные
    fireEvent.click(screen.getByText('Отмена'));
    expect(screen.queryByTestId('import-preview')).toBeNull();
    expect(diary.log()).toHaveLength(1);

    // Повторная загрузка и импорт
    uploadFile(new File([JSON.stringify(backup)], 'diary_backup.json', { type: 'application/json' }));
    await screen.findByTestId('import-preview');
    fireEvent.click(screen.getByText('✅ Импортировать'));
    await waitFor(() => expect(diary.log()).toHaveLength(2));
    const status = await screen.findByTestId('data-center-status');
    await waitFor(() => expect(status.textContent).toContain('Импортировано'));
    expect(hub.onRefresh).toHaveBeenCalled();

    // Появился откат
    const rollbackBtn = await screen.findByText('↩ Откатить последний импорт');
    fireEvent.click(rollbackBtn);
    await waitFor(() => expect(diary.log()).toHaveLength(1));
    expect(diary.log()[0].id).toBe('w_exist');
    await waitFor(() => expect(screen.getByTestId('data-center-status').textContent).toContain('откачен'));
    // Вес, добавленный импортом, откатился
    const weightRaw = JSON.parse(localStorage.getItem('he_weight_log') || '[]');
    expect(weightRaw.some((e: any) => e.date === '2026-12-02')).toBe(false);
  });

  it('бэкап v1 помечается как неполный и сообщает, каких разделов нет', async () => {
    const backup = {
      version: 1,
      date: '2026-06-01T10:00:00.000Z',
      workouts: [mkWorkout('old1', '2026-06-01')],
      measurements: [],
      reports: [],
      rirCalibration: null,
      mmc: [],
      warmupDiary: [],
      cooldownDiary: [],
      stretchSessions: [],
      mindsetChecks: [],
      mobilityChecks: [],
    };
    const diary = makeFakeDiary([]);
    render(<DiaryDataCenter hub={makeHub(diary, [])} />);
    await waitCountsLoaded();
    uploadFile(new File([JSON.stringify(backup)], 'old_backup_v1.json', { type: 'application/json' }));
    const preview = await screen.findByTestId('import-preview');
    expect(preview.textContent).toContain('Бэкап v1');
    expect(preview.textContent).toContain('неполный');
    expect(preview.textContent).toContain('weightLog');
    expect(preview.textContent).toContain('Добавить: 1');
    fireEvent.click(screen.getByText('Отмена'));
  });

  it('CSV Hevy-подобный: формат/счётчики в превью, lbs→кг и RPE→RIR учтены', async () => {
    const csv = `title,start_time,exercise_title,set_index,set_type,weight_kg,reps,rpe,notes
Push,2026-12-05T10:00:00Z,Bench Press,0,normal,80,5,8,рабочий`;
    const diary = makeFakeDiary([]);
    render(<DiaryDataCenter hub={makeHub(diary, [])} />);
    await waitCountsLoaded();
    uploadFile(new File([csv], 'hevy.csv', { type: 'text/csv' }));
    const preview = await screen.findByTestId('import-preview');
    expect(preview.textContent).toContain('CSV · Hevy-подобный CSV');
    expect(preview.textContent).toContain('тренировок: 1');
    expect(preview.textContent).toContain('подходов: 1');
    expect(preview.textContent).toContain('RIR из RPE: 1');
    expect(preview.textContent).toContain('Добавить: 1');
  });

  it('битый JSON отклоняется честным сообщением, без падения', async () => {
    const diary = makeFakeDiary([]);
    render(<DiaryDataCenter hub={makeHub(diary, [])} />);
    await waitCountsLoaded();
    uploadFile(new File(['{не json'], 'broken.json', { type: 'application/json' }));
    const status = await screen.findByTestId('data-center-status');
    expect(status.textContent).toMatch(/JSON|повреждён|Бэкап/);
    expect(screen.queryByTestId('import-preview')).toBeNull();
  });
});

describe('DiaryDataCenter: проверка данных, Health Connect, единицы', () => {
  it('«Проверка данных» показывает дубли, 0 подходов, будущую дату и отсутствие длительности — без правок', async () => {
    const w1 = mkWorkout('w1', '2026-12-01');
    const w2 = mkWorkout('w2', '2026-12-01'); // тот же контент → дубль
    const empty = { ...mkWorkout('w3', '2026-12-02'), exercises: [] };
    const future = { ...mkWorkout('w4', '2099-01-01'), duration: 0 };
    const list = [w1, w2, empty, future];
    const snapshot = JSON.stringify(list);
    const diary = makeFakeDiary(list);
    render(<DiaryDataCenter hub={makeHub(diary, list)} />);
    await waitCountsLoaded();
    fireEvent.click(screen.getByText('🔍 Проверить данные'));
    const box = await screen.findByTestId('data-check-list');
    expect(box.textContent).toContain('Дубли тренировок');
    expect(box.textContent).toContain('Тренировка без подходов');
    expect(box.textContent).toContain('Дата в будущем');
    expect(box.textContent).toContain('Не указана длительность');
    // без молчаливых правок
    expect(JSON.stringify(diary.log())).toBe(snapshot);
  });

  it('Health Connect: честный статус без плагина, кнопка синхронизации не имитируется', async () => {
    const diary = makeFakeDiary([]);
    render(<DiaryDataCenter hub={makeHub(diary, [])} />);
    await waitCountsLoaded();
    expect(screen.getByText(/Плагин не подключён/)).toBeTruthy();
    expect(document.body.textContent).toContain('Запись тренировок в Health Connect не подтверждена');
    expect(screen.queryByText(/Синхронизировать HRV/)).toBeNull();
  });

  it('единицы профиля: кг/фунты читаются и пишутся через settings.system.preferredUnits', async () => {
    const diary = makeFakeDiary([]);
    render(<DiaryDataCenter hub={makeHub(diary, [])} />);
    await waitCountsLoaded();
    expect(getProfileUnits()).toBe('metric');
    fireEvent.click(screen.getByText('Фунты (lb)'));
    await waitFor(() => expect(getProfileUnits()).toBe('imperial'));
    const status = await screen.findByTestId('data-center-status');
    expect(status.textContent).toContain('фунты');
    fireEvent.click(screen.getByText('Килограммы (кг)'));
    await waitFor(() => expect(getProfileUnits()).toBe('metric'));
    expect(screen.getByText('Килограммы (кг)').getAttribute('data-active')).toBe('true');
  });
});
