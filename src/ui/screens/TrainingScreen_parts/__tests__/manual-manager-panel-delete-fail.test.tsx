/**
 * manual-manager-panel-delete-fail.test.tsx — удаление программы в панели при
 * битом raw и недоступном бэкап-ключе: `deleteUserProgramChecked` возвращает
 * `ok:false`, панель не врёт «Удалено» и не чистит чекпоинты/историю.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ProgramManagerPanelWithProvider } from '../ProgramManagerPanel';
import { createBlank, loadUserPrograms } from '../../../../engines/user-program/program-store';
import { loadCheckpoints, saveCheckpoint } from '../checkpoints';
import type { UserProgram } from '../../../../engines/user-program/user-program.types';

const PROGRAMS_KEY = 'he_user_programs';
const BACKUP_KEY = 'he_user_programs_backup_corrupt';
const HISTORY_KEY = 'he_editor_history:corrupt-keep';

function makeProgram(id: string): UserProgram {
  const p = createBlank('bb');
  p.meta.id = id;
  p.meta.createdAt = '2026-01-01T00:00:00.000Z';
  p.meta.title = 'Живая программа';
  p.meta.weeks = 1;
  p.meta.daysPerWeek = 1;
  p.bb!.weeks = [
    {
      week: 1,
      phase: 'accumulation',
      deload: false,
      sessions: [
        {
          id: id + '-s1',
          name: 'День 1',
          focus: 'chest',
          dayOfWeek: 0,
          blocks: [
            {
              id: id + '-b1',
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
  return p;
}

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('ProgramManagerPanel: удаление при битом raw + бросающем backup', () => {
  it('не показывает «Удалено» и не трогает чекпоинты/историю', async () => {
    const program = makeProgram('corrupt-keep');
    // Валидная запись + битая: readStoredPrograms помечает raw как corrupt,
    // но loadUserPrograms возвращает живую программу для списка.
    const raw = JSON.stringify([program, { broken: true }]);
    localStorage.setItem(PROGRAMS_KEY, raw);
    expect(loadUserPrograms().some((p) => p.meta.id === 'corrupt-keep')).toBe(true);
    expect(saveCheckpoint(program, 'точка', localStorage).ok).toBe(true);
    localStorage.setItem(HISTORY_KEY, JSON.stringify({ past: ['{"meta":{"id":"corrupt-keep"}}'], future: [] }));

    const realSetItem = localStorage.setItem.bind(localStorage);
    vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === BACKUP_KEY) throw new DOMException('quota', 'QuotaExceededError');
      realSetItem(key, value);
    });

    const { container } = render(<ProgramManagerPanelWithProvider />);
    const del = container.querySelector('.manual-prog-row button[title="Удалить"]');
    expect(del, 'нет кнопки удаления у сохранённой программы').toBeTruthy();
    fireEvent.click(del as HTMLElement);
    await waitFor(() => expect(screen.getByText(/Удалить программу безвозвратно/)).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'Удалить' }));

    await waitFor(() =>
      expect(screen.getByText(/Не удалось удалить программу: хранилище недоступно/)).toBeInTheDocument(),
    );
    expect(screen.queryByText(/🗑 Удалено/)).toBeNull();
    // Живая программа, её чекпоинт и undo-история не тронуты.
    expect(loadUserPrograms().some((p) => p.meta.id === 'corrupt-keep')).toBe(true);
    expect(loadCheckpoints('corrupt-keep')).toHaveLength(1);
    expect(localStorage.getItem(HISTORY_KEY)).not.toBeNull();
    expect(localStorage.getItem(PROGRAMS_KEY)).toBe(raw);
  });
});
