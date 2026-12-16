/**
 * manual-backup-program-extras.test.tsx — CSV-экспорт метрик программы:
 * экранирование ячеек (кавычки/запятые/переводы строк), защита от формульных
 * инъекций Excel, честный диапазон повторений («8-12», не «812») и
 * APK-безопасное сохранение через `saveCsvApk` с честным тостом.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react';
import type { UserProgram } from '../../../../engines/user-program/user-program.types';
import { ProgramMetricsCSV } from '../ProgramExtras';

const saveCsvApkMock = vi.hoisted(() => vi.fn());
vi.mock('../../../../core/apk-share', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../core/apk-share')>();
  return { ...actual, saveCsvApk: saveCsvApkMock };
});

function makeProgram(): UserProgram {
  return {
    meta: {
      id: 'prog_csv',
      title: 'План',
      author: 'Тест',
      goal: 'hypertrophy',
      level: 'intermediate',
      daysPerWeek: 1,
      weeks: 1,
      direction: 'bb',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      source: 'custom',
    },
    bb: {
      direction: 'bb',
      microcycleTemplate: { daySlots: [] },
      weeks: [
        {
          week: 1,
          phase: 'accumulation',
          deload: false,
          sessions: [
            {
              id: 'ses_1',
              name: '=SUM(A1), "день"',
              dayOfWeek: 1,
              focus: '',
              blocks: [
                {
                  id: 'blk_1',
                  type: 'compound',
                  exerciseName: 'Жим "лёжа", тест',
                  muscle: 'chest',
                  role: 'primary',
                  tempoSpec: '2-0-1',
                  character: 'тяж',
                  sets: [
                    { reps: '8-12', rir: 2, weight: 60, tempo: '3-1-1', restSec: 90 },
                    { reps: 'AMRAP', rir: 1, weight: 50 },
                  ],
                },
              ],
            },
          ],
        },
      ],
      volumeBudget: {},
      progression: { loadStrategy: 'double_progression', deloadProtocol: 'pump', intensityTechniques: ['none'] },
      constraints: { equipment: [] },
    },
  };
}

describe('ProgramMetricsCSV — экранирование, повторы и APK-сохранение', () => {
  beforeEach(() => {
    saveCsvApkMock.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('экранирует CSV, защищает от формул и сохраняет диапазон «8-12» как есть', async () => {
    saveCsvApkMock.mockResolvedValue('saved');
    const onToast = vi.fn();
    const { container } = render(createElement(ProgramMetricsCSV, { program: makeProgram(), dir: 'bb', onToast }));
    fireEvent.click(container.querySelector('.extra-csv') as HTMLElement);

    await waitFor(() => expect(saveCsvApkMock).toHaveBeenCalledTimes(1));
    const [filename, csv] = saveCsvApkMock.mock.calls[0];
    expect(filename).toMatch(/^bodybuildhealth-program-План-\d{4}-\d{2}-\d{2}\.csv$/);
    const lines = csv.split('\n');
    expect(lines).toHaveLength(3);
    expect(lines[0]).toBe('Неделя,День,Упражнение,Группа,Сеты,Повторения,RIR,Вес,Темп,Отдых,Характер');
    expect(lines[1]).toBe('1,"\'=SUM(A1), ""день""","Жим ""лёжа"", тест",Грудь,1,8-12,2,60,3-1-1,90,тяж');
    expect(lines[2]).toBe('1,"\'=SUM(A1), ""день""","Жим ""лёжа"", тест",Грудь,1,AMRAP,1,50,2-0-1,,тяж');
    expect(onToast).toHaveBeenCalledWith(expect.stringContaining('Сохранено'));
  });

  it('формулы = + - @ в названии упражнения гасятся апострофом', async () => {
    const program = makeProgram();
    const session = program.bb!.weeks[0].sessions[0];
    const template = session.blocks[0];
    session.blocks = ['=cmd', '+1', '-2', '@sum'].map((name, i) => ({
      ...template,
      id: `blk_${i}`,
      exerciseName: name,
      sets: [{ reps: 8, rir: 2 }],
    }));
    saveCsvApkMock.mockResolvedValue('saved');
    const { container } = render(createElement(ProgramMetricsCSV, { program, dir: 'bb' }));
    fireEvent.click(container.querySelector('.extra-csv') as HTMLElement);

    await waitFor(() => expect(saveCsvApkMock).toHaveBeenCalledTimes(1));
    const csv: string = saveCsvApkMock.mock.calls[0][1];
    for (const bad of ["'=cmd", "'+1", "'-2", "'@sum"]) {
      expect(csv).toContain(`,${bad},`);
    }
  });

  it('отказ сохранения — тост об ошибке, а не «скачан»', async () => {
    saveCsvApkMock.mockResolvedValue('failed');
    const onToast = vi.fn();
    const { container } = render(createElement(ProgramMetricsCSV, { program: makeProgram(), dir: 'bb', onToast }));
    fireEvent.click(container.querySelector('.extra-csv') as HTMLElement);

    await waitFor(() => expect(onToast).toHaveBeenCalled());
    const last = onToast.mock.calls[onToast.mock.calls.length - 1][0] as string;
    expect(last).toContain('Не удалось сохранить CSV');
    expect(last).not.toContain('скачан');
  });
});
