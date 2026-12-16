/**
 * manual-manager-panel-export-names.test.tsx — имена файлов экспорта из шага «Итог»:
 *  - название из одних эмодзи/пунктуации/пробелов не даёт скрытый '.json'/'.ics'
 *    (после санитизации пусто → 'program');
 *  - читаемое название (включая кириллицу) сохраняется;
 *  - экспорт идёт через прежний путь сохранения (JSON — saveTextFileApk, ICS — downloadIcs).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createBlank, saveUserProgram } from '../../../../engines/user-program/program-store';
import type { UserProgram, UserWeek } from '../../../../engines/user-program/user-program.types';
import { ProgramManagerPanelWithProvider, programExportBaseName } from '../ProgramManagerPanel';

const saveTextFileApkMock = vi.hoisted(() => vi.fn());
vi.mock('../../../../core/apk-share', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../core/apk-share')>();
  return { ...actual, saveTextFileApk: saveTextFileApkMock };
});

const downloadIcsMock = vi.hoisted(() => vi.fn());
vi.mock('../ManualExport', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../ManualExport')>();
  return { ...actual, downloadIcs: downloadIcsMock };
});

function makeProgram(id: string, title: string): UserProgram {
  const p = createBlank('bb');
  p.meta.id = id;
  p.meta.title = title;
  p.meta.weeks = 1;
  p.meta.daysPerWeek = 1;
  p.meta.level = 'intermediate';
  p.meta.goal = 'hypertrophy';
  const weeks: UserWeek[] = [
    {
      week: 1,
      phase: 'accumulation',
      deload: false,
      sessions: [
        {
          id: `${id}-s1`,
          name: 'День 1',
          focus: 'chest',
          dayOfWeek: 0,
          blocks: [
            {
              id: `${id}-b1`,
              type: 'compound',
              exerciseName: 'Жим лёжа',
              muscle: 'chest',
              role: 'primary',
              sets: [{ reps: 8, rir: 2, weight: 60, restSec: 120 }],
            },
          ],
        },
      ],
    },
  ];
  p.bb = { ...p.bb!, weeks };
  return p;
}

function buttonWithText(container: HTMLElement, text: string): HTMLButtonElement | undefined {
  return Array.from(container.querySelectorAll('button')).find((b) => (b.textContent || '').includes(text)) as
    HTMLButtonElement | undefined;
}

async function openToFinal(container: HTMLElement) {
  fireEvent.click(screen.getByLabelText('Открыть программу'));
  await waitFor(() => {
    const btn = Array.from(container.querySelectorAll('.manual-stepper button')).find((b) =>
      (b.textContent || '').includes('Итог'),
    ) as HTMLButtonElement | undefined;
    expect(btn).toBeTruthy();
    expect(btn!.disabled).toBe(false);
  });
  const finalBtn = Array.from(container.querySelectorAll('.manual-stepper button')).find((b) =>
    (b.textContent || '').includes('Итог'),
  ) as HTMLButtonElement;
  fireEvent.click(finalBtn);
  await waitFor(() => expect(container.querySelector('.manual-final')).toBeTruthy());
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  saveTextFileApkMock.mockReset();
  downloadIcsMock.mockReset();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

describe('programExportBaseName: fallback и читаемые названия', () => {
  it('эмодзи/пунктуация/пробелы/пусто → program; кириллица сохраняется', () => {
    expect(programExportBaseName('🔥🔥')).toBe('program');
    expect(programExportBaseName('!!!')).toBe('program');
    expect(programExportBaseName('   ')).toBe('program');
    expect(programExportBaseName('')).toBe('program');
    expect(programExportBaseName(undefined)).toBe('program');
    expect(programExportBaseName('Моя программа')).toBe('Моя программа');
    expect(programExportBaseName('  Сила и масса  ')).toBe('Сила и масса');
  });
});

describe('экспорт из «Итога»: имя файла не скрытое', () => {
  it('JSON и ICS используют saveTextFileApk/downloadIcs с расширением', async () => {
    saveTextFileApkMock.mockResolvedValue('saved');
    downloadIcsMock.mockResolvedValue('saved');
    saveUserProgram(makeProgram('exp-names-normal', 'Моя программа'), 'seed');
    const { container } = render(<ProgramManagerPanelWithProvider />);
    await openToFinal(container);

    const jsonBtn = buttonWithText(container, 'JSON') as HTMLButtonElement;
    expect(jsonBtn).toBeTruthy();
    fireEvent.click(jsonBtn);
    await waitFor(() => expect(saveTextFileApkMock).toHaveBeenCalledTimes(1));
    expect(saveTextFileApkMock.mock.calls[0][0]).toBe('Моя программа.json');
    const jsonMime = saveTextFileApkMock.mock.calls[0][2] as string;
    expect(jsonMime).toContain('application/json');

    const icsBtn = buttonWithText(container, 'ICS') as HTMLButtonElement;
    expect(icsBtn).toBeTruthy();
    await waitFor(() => expect(icsBtn.disabled).toBe(false));
    fireEvent.click(icsBtn);
    await waitFor(() => expect(downloadIcsMock).toHaveBeenCalledTimes(1));
    expect(downloadIcsMock.mock.calls[0][0]).toBe('Моя программа.ics');
  });

  it.each(['🔥🔥', '!!!'])('title %s даёт непустое базовое имя program.json/program.ics', async (title) => {
    saveTextFileApkMock.mockResolvedValue('saved');
    downloadIcsMock.mockResolvedValue('saved');
    saveUserProgram(makeProgram(`exp-names-${title}`, title), 'seed');
    const { container } = render(<ProgramManagerPanelWithProvider />);
    await openToFinal(container);

    const jsonBtn = buttonWithText(container, 'JSON') as HTMLButtonElement;
    expect(jsonBtn).toBeTruthy();
    fireEvent.click(jsonBtn);
    await waitFor(() => expect(saveTextFileApkMock).toHaveBeenCalledTimes(1));
    const jsonName = saveTextFileApkMock.mock.calls[0][0] as string;
    expect(jsonName).toBe('program.json');
    expect(jsonName.startsWith('.')).toBe(false);

    const icsBtn = buttonWithText(container, 'ICS') as HTMLButtonElement;
    expect(icsBtn).toBeTruthy();
    await waitFor(() => expect(icsBtn.disabled).toBe(false));
    fireEvent.click(icsBtn);
    await waitFor(() => expect(downloadIcsMock).toHaveBeenCalledTimes(1));
    const icsName = downloadIcsMock.mock.calls[0][0] as string;
    expect(icsName).toBe('program.ics');
    expect(icsName.startsWith('.')).toBe(false);
  });
});
