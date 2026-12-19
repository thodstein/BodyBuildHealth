/**
 * manual-backup-dnd.test.tsx — drag-and-drop файла бэкапа планировщика:
 * подсветка только в раскрытой карточке и только для файлов; drop валидного
 * .json даёт предпросмотр БЕЗ записи в storage (можно отменить или
 * восстановить); файл больше лимита — честный alert; из нескольких файлов
 * берётся первый; подсказка «перетащите» есть только в раскрытой карточке.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { UserProgram } from '../../../../engines/user-program/user-program.types';
import {
  MANUAL_BACKUP_FILE_MAX_BYTES,
  MANUAL_BACKUP_KIND,
  MANUAL_BACKUP_VERSION,
  USER_PROGRAMS_KEY,
} from '../manual-backup';
import { ManualBackupCard } from '../ManualBackupCard';

interface FakeFile {
  name: string;
  size: number;
  type?: string;
  text: () => Promise<string>;
}

function fakeFile(name: string, text: string, type = 'application/json'): FakeFile {
  return { name, size: text.length, type, text: async () => text };
}

function makeProgram(id = 'prog_backup', title = 'Бэкап-программа'): UserProgram {
  return {
    meta: {
      id,
      title,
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
              id: `ses_${id}`,
              name: 'День 1: Ноги',
              focus: '',
              blocks: [
                {
                  id: `blk_${id}`,
                  type: 'compound',
                  exerciseName: 'Приседания',
                  muscle: 'quads',
                  role: 'primary',
                  sets: [{ reps: 5, rir: 2, weight: 120 }],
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

function backupJson(keys: Record<string, string>): string {
  return JSON.stringify({
    app: 'bodybuildhealth',
    kind: MANUAL_BACKUP_KIND,
    version: MANUAL_BACKUP_VERSION,
    createdAt: '2026-12-04T00:00:00.000Z',
    keys,
    droppedPrograms: 0,
  });
}

/** Раскрыть карточку бэкапа кликом по заголовку (drop работает только в open). */
function openBackupCard(container: HTMLElement): HTMLElement {
  const toggle = container.querySelector('[data-manual-backup-toggle]') as HTMLElement | null;
  expect(toggle).toBeTruthy();
  fireEvent.click(toggle!);
  const card = container.querySelector('[data-manual-backup]') as HTMLElement | null;
  expect(card).toBeTruthy();
  expect(card!.getAttribute('data-manual-backup')).toBe('open');
  return card!;
}

function dropFiles(target: HTMLElement, files: FakeFile[], types: string[] = ['Files']) {
  fireEvent.drop(target, { dataTransfer: { files, types } });
}

async function findPreview(container: HTMLElement): Promise<HTMLElement> {
  return waitFor(() => {
    const el = container.querySelector('[data-manual-backup-preview="open"]') as HTMLElement | null;
    expect(el).toBeTruthy();
    return el!;
  });
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('ManualBackupCard — drag-and-drop файла бэкапа', () => {
  it('dragEnter/dragOver с файлами в раскрытой карточке → drop="over", dragLeave → idle; свёрнутая drop игнорирует; text/plain не подсвечивает', async () => {
    const onRestored = vi.fn();
    const { container } = render(createElement(ManualBackupCard, { onRestored }));
    const validJson = backupJson({ [USER_PROGRAMS_KEY]: JSON.stringify([makeProgram()]) });
    const collapsed = container.querySelector('[data-manual-backup]') as HTMLElement;
    expect(collapsed.getAttribute('data-manual-backup-drop')).toBe('idle');

    // Свёрнутая карточка не принимает drop и не открывает превью/статус.
    fireEvent.dragOver(collapsed, {
      dataTransfer: { files: [fakeFile('backup.json', validJson)], types: ['Files'] },
    });
    dropFiles(collapsed, [fakeFile('backup.json', validJson)]);
    await act(async () => {
      await Promise.resolve();
    });
    expect(collapsed.getAttribute('data-manual-backup-drop')).toBe('idle');
    expect(container.querySelector('[data-manual-backup-preview]')).toBeNull();
    expect(container.querySelector('[data-manual-backup-status]')).toBeNull();
    expect(localStorage.getItem(USER_PROGRAMS_KEY)).toBeNull();
    expect(onRestored).not.toHaveBeenCalled();

    const card = openBackupCard(container);

    // Обычный текст (не файлы) не перехватываем и не подсвечиваем.
    fireEvent.dragOver(card, { dataTransfer: { files: [], types: ['text/plain'] } });
    expect(container.querySelector('[data-manual-backup]')!.getAttribute('data-manual-backup-drop')).toBe('idle');
    fireEvent.dragEnter(card, { dataTransfer: { files: [], types: ['text/plain'] } });
    expect(container.querySelector('[data-manual-backup]')!.getAttribute('data-manual-backup-drop')).toBe('idle');

    fireEvent.dragOver(card, { dataTransfer: { files: [], types: ['Files'] } });
    expect(container.querySelector('[data-manual-backup]')!.getAttribute('data-manual-backup-drop')).toBe('over');

    fireEvent.dragLeave(card);
    expect(container.querySelector('[data-manual-backup]')!.getAttribute('data-manual-backup-drop')).toBe('idle');

    fireEvent.dragEnter(card, { dataTransfer: { files: [fakeFile('backup.json', validJson)], types: ['Files'] } });
    expect(container.querySelector('[data-manual-backup]')!.getAttribute('data-manual-backup-drop')).toBe('over');

    dropFiles(card, [fakeFile('backup.json', validJson)]);
    await findPreview(container);
    expect(container.querySelector('[data-manual-backup]')!.getAttribute('data-manual-backup-drop')).toBe('idle');
    expect(localStorage.getItem(USER_PROGRAMS_KEY)).toBeNull();
    expect(onRestored).not.toHaveBeenCalled();
  });

  it('drop валидного .json: превью без записи в storage; можно отменить или восстановить', async () => {
    const onRestored = vi.fn();
    const { container } = render(createElement(ManualBackupCard, { onRestored }));
    const card = openBackupCard(container);
    const json = backupJson({ [USER_PROGRAMS_KEY]: JSON.stringify([makeProgram('p_drop', 'Из дропа')]) });

    dropFiles(card, [fakeFile('backup.json', json)]);
    const preview = await findPreview(container);
    expect(preview.getAttribute('role')).toBe('group');
    expect(preview.textContent).toContain('Из дропа');
    expect(preview.textContent).toContain('1 программа');
    // Файл только разобран: записи в storage и колбэка восстановления ещё нет.
    expect(localStorage.getItem(USER_PROGRAMS_KEY)).toBeNull();
    expect(onRestored).not.toHaveBeenCalled();

    fireEvent.click(preview.querySelector('[data-manual-backup-cancel]') as HTMLElement);
    expect(container.querySelector('[data-manual-backup-preview]')).toBeNull();
    expect(localStorage.getItem(USER_PROGRAMS_KEY)).toBeNull();
    expect(onRestored).not.toHaveBeenCalled();
    const cancelStatus = container.querySelector('[data-manual-backup-status="info"]') as HTMLElement;
    expect(cancelStatus.textContent).toContain('Восстановление отменено');

    // Повторный drop и «Восстановить»: запись происходит только по кнопке.
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    dropFiles(card, [fakeFile('backup.json', json)]);
    const preview2 = await findPreview(container);
    expect(localStorage.getItem(USER_PROGRAMS_KEY)).toBeNull();
    fireEvent.click(preview2.querySelector('[data-manual-backup-restore]') as HTMLElement);

    await waitFor(() => expect(onRestored).toHaveBeenCalledWith(true));
    const stored = JSON.parse(localStorage.getItem(USER_PROGRAMS_KEY) ?? '[]');
    expect(stored).toHaveLength(1);
    expect(stored[0].meta.id).toBe('p_drop');
    expect(container.querySelector('[data-manual-backup-preview]')).toBeNull();
  });

  it('drop файла больше MANUAL_BACKUP_FILE_MAX_BYTES — role="alert" без падения и без чтения файла', async () => {
    const onRestored = vi.fn();
    const { container } = render(createElement(ManualBackupCard, { onRestored }));
    const card = openBackupCard(container);
    const read = vi.fn(async () => '{}');
    const big: FakeFile = {
      name: 'huge.json',
      size: MANUAL_BACKUP_FILE_MAX_BYTES + 1,
      type: 'application/json',
      text: read,
    };

    dropFiles(card, [big]);
    const alert = await screen.findByRole('alert');
    expect(alert.getAttribute('data-manual-backup-status')).toBe('error');
    expect(alert.textContent).toContain('больше лимита');
    expect(read).not.toHaveBeenCalled();
    expect(container.querySelector('[data-manual-backup-preview]')).toBeNull();
    expect(localStorage.getItem(USER_PROGRAMS_KEY)).toBeNull();
    expect(onRestored).not.toHaveBeenCalled();
    expect(container.querySelector('[data-manual-backup]')!.getAttribute('data-manual-backup-drop')).toBe('idle');
  });

  it('несколько файлов: берётся первый; подсказка drag-and-drop только в раскрытой карточке', async () => {
    const { container } = render(createElement(ManualBackupCard, { onRestored: vi.fn() }));
    expect(container.querySelector('[data-manual-backup-drop-hint]')).toBeNull();

    const card = openBackupCard(container);
    const hint = container.querySelector('[data-manual-backup-drop-hint]') as HTMLElement | null;
    expect(hint).toBeTruthy();
    expect(hint!.textContent).toContain('перетащите');
    expect(hint!.textContent).toContain('если файлов несколько — берётся первый');
    // Секция-карточка не получает tabindex/role: клавиатурный путь — кнопка выбора файла.
    expect(card.getAttribute('tabindex')).toBeNull();
    expect(card.getAttribute('role')).toBeNull();

    const first = backupJson({ [USER_PROGRAMS_KEY]: JSON.stringify([makeProgram('p_first', 'Первый файл')]) });
    dropFiles(card, [fakeFile('first.json', first), fakeFile('second.json', 'не json')]);

    const preview = await findPreview(container);
    expect(preview.textContent).toContain('Первый файл');
    const status = container.querySelector('[data-manual-backup-status="info"]') as HTMLElement | null;
    expect(status).toBeTruthy();
    expect(status!.textContent).toContain('Файл разобран');
    expect(localStorage.getItem(USER_PROGRAMS_KEY)).toBeNull();
  });

  it('toggle карточки сбрасывает подсветку dragOver', () => {
    const { container } = render(createElement(ManualBackupCard, { onRestored: vi.fn() }));
    const card = openBackupCard(container);

    fireEvent.dragOver(card, { dataTransfer: { files: [], types: ['Files'] } });
    expect(card.getAttribute('data-manual-backup-drop')).toBe('over');

    fireEvent.click(card.querySelector('[data-manual-backup-toggle]') as HTMLElement);
    expect(card.getAttribute('data-manual-backup')).toBe('collapsed');
    expect(card.getAttribute('data-manual-backup-drop')).toBe('idle');
  });

  it('во время чтения файла (busy) drop не принимается: dragOver не перехватывается, dropEffect="none", подсветки нет', async () => {
    const { container } = render(createElement(ManualBackupCard, { onRestored: vi.fn() }));
    const card = openBackupCard(container);

    // В обычном состоянии dragOver перехватывается и показывает копирование.
    const idleDt = { files: [fakeFile('a.json', '{}')], types: ['Files'], dropEffect: '' };
    expect(fireEvent.dragOver(card, { dataTransfer: idleDt })).toBe(false);
    expect(idleDt.dropEffect).toBe('copy');
    expect(card.getAttribute('data-manual-backup-drop')).toBe('over');
    fireEvent.dragLeave(card);
    expect(card.getAttribute('data-manual-backup-drop')).toBe('idle');

    // Файл ещё читается (text() не завершён) → busy.
    let resolveText!: (v: string) => void;
    const pending: FakeFile = {
      name: 'pending.json',
      size: 10,
      type: 'application/json',
      text: () =>
        new Promise<string>((resolve) => {
          resolveText = resolve;
        }),
    };
    await act(async () => {
      dropFiles(card, [pending]);
    });

    const busyDt = { files: [fakeFile('b.json', '{}')], types: ['Files'], dropEffect: '' };
    // preventDefault НЕ вызывается (drop в браузере не разрешён), курсор — запрет.
    expect(fireEvent.dragOver(card, { dataTransfer: busyDt })).toBe(true);
    expect(busyDt.dropEffect).toBe('none');
    expect(card.getAttribute('data-manual-backup-drop')).toBe('idle');

    const busyEnterDt = { files: [fakeFile('c.json', '{}')], types: ['Files'], dropEffect: '' };
    expect(fireEvent.dragEnter(card, { dataTransfer: busyEnterDt })).toBe(true);
    expect(card.getAttribute('data-manual-backup-drop')).toBe('idle');

    // Drop поверх busy молча игнорируется — второй файл не читается и не открывает превью.
    dropFiles(card, [fakeFile('ignored.json', backupJson({ [USER_PROGRAMS_KEY]: JSON.stringify([makeProgram()]) }))]);
    await act(async () => {
      await Promise.resolve();
    });
    expect(container.querySelector('[data-manual-backup-preview]')).toBeNull();

    // Завершаем первое чтение: файл невалиден → error-статус, busy снят.
    await act(async () => {
      resolveText('{not-json');
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(container.querySelector('[data-manual-backup-status="error"]')).toBeTruthy();
    });
    expect(container.querySelector('[data-manual-backup-preview]')).toBeNull();
    expect(localStorage.getItem(USER_PROGRAMS_KEY)).toBeNull();

    // После завершения dragOver снова показывает копирование.
    const afterDt = { files: [fakeFile('d.json', '{}')], types: ['Files'], dropEffect: '' };
    expect(fireEvent.dragOver(card, { dataTransfer: afterDt })).toBe(false);
    expect(afterDt.dropEffect).toBe('copy');
  });
});
