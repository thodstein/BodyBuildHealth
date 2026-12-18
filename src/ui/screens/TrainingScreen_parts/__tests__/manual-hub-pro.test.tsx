/**
 * manual-hub-pro.test.tsx — PRO-операции ручного планировщика:
 *  - импорт CSV: одна сводка «что перенеслось» + явный список потерь формата;
 *  - бэкап: предпросмотр «что восстановится / что перезапишется», запись только
 *    по кнопке «Восстановить», «Отмена» очищает выбор;
 *  - «Показать инструкцию снова»: сброс he_manual_onboarding_done;
 *  - массовые операции: кнопки-чекбоксы (aria-pressed, без input[checkbox]),
 *    «Выбрать все», экспорт и удаление выбранных.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ProgramManagerPanelWithProvider } from '../ProgramManagerPanel';
import { ManualImportCard } from '../ManualImportCard';
import { ManualBackupCard } from '../ManualBackupCard';
import { getAllPrograms } from '../../../../engines/complete-program-library.engine';
import { cloneFromLibrary, loadUserPrograms, saveUserProgram } from '../../../../engines/user-program/program-store';
import type { UserProgram } from '../../../../engines/user-program/user-program.types';
import { MANUAL_BACKUP_KIND, MANUAL_BACKUP_VERSION, USER_PROGRAMS_KEY } from '../manual-backup';

const saveTextFileApkMock = vi.hoisted(() => vi.fn());
vi.mock('../../../../core/apk-share', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../core/apk-share')>();
  return { ...actual, saveTextFileApk: saveTextFileApkMock };
});

/** Файл для `<input type="file">`: jsdom не умеет создавать File с текстом сам. */
function fakeFile(name: string, text: string, type = 'application/json') {
  return { name, size: text.length, type, text: async () => text };
}

function chooseFile(input: HTMLInputElement, file: ReturnType<typeof fakeFile>) {
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  fireEvent.change(input);
}

function backupText(programs: UserProgram[]): string {
  return JSON.stringify({
    app: 'bodybuildhealth',
    kind: MANUAL_BACKUP_KIND,
    version: MANUAL_BACKUP_VERSION,
    createdAt: '2026-12-01T10:00:00.000Z',
    keys: { [USER_PROGRAMS_KEY]: JSON.stringify(programs) },
    droppedPrograms: 0,
  });
}

beforeEach(() => {
  localStorage.clear();
  saveTextFileApkMock.mockReset();
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('импорт CSV: что перенеслось и что потеряно', () => {
  it('успешный парс: сводка и потери в одном status-блоке', async () => {
    const onImported = vi.fn();
    const { container } = render(createElement(ManualImportCard, { onImported }));
    const input = container.querySelector('input[data-manual-import-input]') as HTMLInputElement;
    const csv = [
      'Неделя,День,Упражнение,Сеты,Повт,Суперсет',
      '1,День 1,Жим лёжа,3,8,да',
      '1,День 1,Жим лёжа,3,8,',
      '1,День 1,Жим лёжа,3,8,',
      '1,День 2,Приседания,4,5,да',
    ].join('\n');
    chooseFile(input, fakeFile('plan.csv', csv, 'text/csv'));

    // Сначала предпросмотр: в хранилище программа ещё НЕ создана.
    const preview = await screen.findByRole('group', { name: 'Предпросмотр импорта' });
    expect(preview.getAttribute('data-manual-import-preview')).toBe('open');
    expect(loadUserPrograms()).toHaveLength(0);
    expect(onImported).not.toHaveBeenCalled();

    fireEvent.click(preview.querySelector('[data-manual-import-confirm]') as HTMLElement);

    const status = await screen.findByRole('status');
    expect(status.getAttribute('data-import-status')).toBe('ok');

    const summary = status.querySelector('[data-import-summary]') as HTMLElement;
    expect(summary).toBeTruthy();
    // Числа — ровно то, что собрал парсер: 1 программа, 1 неделя, 2 сессии,
    // 3 подхода жима + 4 подхода приседа = 7 подходов.
    expect(summary.textContent).toContain('1 программа');
    expect(summary.textContent).toContain('1 неделя');
    expect(summary.textContent).toContain('2 сессии');
    expect(summary.textContent).toContain('7 подходов');

    const losses = Array.from(status.querySelectorAll('[data-import-loss]')).map((el) => el.textContent ?? '');
    expect(losses.some((text) => text.includes('Суперсеты не переносятся'))).toBe(true);
    expect(losses.some((text) => text.includes('Тип блока не переносится'))).toBe(true);
    // Тип блока известен по распарсенным блокам — 2 блока.
    expect(losses.some((text) => text.includes('2 блока'))).toBe(true);
    // Парсер всегда пишет direction: 'bb' и type/role: 'accessory' — потери
    // направления и ролей тоже видны отдельными пунктами.
    const directionLoss = status.querySelector('[data-import-loss="direction"]');
    expect(directionLoss?.textContent).toContain('Направление программы не переносится');
    expect(directionLoss?.textContent).toContain('ББ-программа');
    expect(directionLoss?.textContent).toContain('нет данных');
    const rolesLoss = status.querySelector('[data-import-loss="roles"]');
    expect(rolesLoss?.textContent).toContain('Роль блока не переносится');
    expect(rolesLoss?.textContent).toContain('аксессуар');
    expect(rolesLoss?.textContent).toContain('нет данных');
    expect(onImported).toHaveBeenCalledTimes(1);
  });

  it('битый файл: только alert об ошибке, без выдуманных потерь', async () => {
    const { container } = render(createElement(ManualImportCard, { onImported: () => undefined }));
    const input = container.querySelector('input[data-manual-import-input]') as HTMLInputElement;
    const csv = ['Неделя,День,Упражнение,Сеты,Повт', '1,День 1,,3,8'].join('\n');
    chooseFile(input, fakeFile('broken.csv', csv, 'text/csv'));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('«Упражнение» пустое');
    expect(alert.querySelectorAll('[data-import-loss]').length).toBe(0);
  });
});

describe('бэкап: предпросмотр восстановления', () => {
  it('после выбора файла показывает «что восстановится», записи ещё нет; «Отмена» очищает выбор', async () => {
    const program = cloneFromLibrary(getAllPrograms()[0]);
    const onRestored = vi.fn();
    const { container } = render(createElement(ManualBackupCard, { onRestored }));
    const input = container.querySelector('input[data-manual-backup-input]') as HTMLInputElement;
    chooseFile(input, fakeFile('backup.json', backupText([program])));

    const preview = await screen.findByRole('group', { name: 'Что будет восстановлено' });
    expect(preview.textContent).toContain(program.meta.title);
    expect(preview.textContent).toContain('Версия 1');
    expect(preview.textContent).toContain('1 программа');
    // `restoreManualBackup` не вызывался: в хранилище пусто.
    expect(localStorage.getItem(USER_PROGRAMS_KEY)).toBeNull();
    expect(onRestored).not.toHaveBeenCalled();

    fireEvent.click(preview.querySelector('[data-manual-backup-cancel]') as HTMLElement);
    expect(screen.queryByRole('group', { name: 'Что будет восстановлено' })).toBeNull();
    expect(localStorage.getItem(USER_PROGRAMS_KEY)).toBeNull();
  });

  it('предупреждает о программах, которых нет в файле: восстановление их удалит', async () => {
    const inBackup = cloneFromLibrary(getAllPrograms()[0]);
    const onlyLocal = cloneFromLibrary(getAllPrograms()[1]);
    localStorage.setItem(USER_PROGRAMS_KEY, JSON.stringify([onlyLocal]));
    const { container } = render(createElement(ManualBackupCard, { onRestored: vi.fn() }));
    const input = container.querySelector('input[data-manual-backup-input]') as HTMLInputElement;
    chooseFile(input, fakeFile('backup.json', backupText([inBackup])));

    const preview = await screen.findByRole('group', { name: 'Что будет восстановлено' });
    const removeNote = preview.querySelector('[data-manual-backup-remove-count]') as HTMLElement;
    expect(removeNote).toBeTruthy();
    expect(removeNote.textContent).toContain('Удалится 1 программа');
    expect(removeNote.textContent).toContain(onlyLocal.meta.title);
  });

  it('«Восстановить» пишет данные и помечает программы, которые перезапишутся по id', async () => {
    const program = cloneFromLibrary(getAllPrograms()[0]);
    localStorage.setItem(USER_PROGRAMS_KEY, JSON.stringify([program]));
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const onRestored = vi.fn();
    const { container } = render(createElement(ManualBackupCard, { onRestored }));
    const input = container.querySelector('input[data-manual-backup-input]') as HTMLInputElement;
    chooseFile(input, fakeFile('backup.json', backupText([program])));

    const preview = await screen.findByRole('group', { name: 'Что будет восстановлено' });
    expect(preview.querySelector('[data-manual-backup-overwrite]')).toBeTruthy();
    expect(preview.textContent).toContain('id уже есть в хранилище');

    fireEvent.click(preview.querySelector('[data-manual-backup-restore]') as HTMLElement);
    await waitFor(() => expect(onRestored).toHaveBeenCalledWith(true));
    expect(JSON.parse(localStorage.getItem(USER_PROGRAMS_KEY) ?? '[]')).toHaveLength(1);
    // Предпросмотр закрыт: повторного восстановления «с тем же файлом» нет.
    expect(screen.queryByRole('group', { name: 'Что будет восстановлено' })).toBeNull();
  });
});

describe('«Показать инструкцию снова»', () => {
  it('сбрасывает флаг he_manual_onboarding_done и раскрывает онбординг', () => {
    localStorage.setItem('he_manual_onboarding_done', '1');
    const { container } = render(<ProgramManagerPanelWithProvider />);
    expect(container.querySelector('.manual-onboard')).toBeNull();

    const reopen = container.querySelector('[data-manual-onboard-reopen]') as HTMLButtonElement;
    expect(reopen).toBeTruthy();
    expect(reopen.getAttribute('aria-label')).toBe('Показать инструкцию снова');
    expect(Number.parseInt(reopen.style.minHeight || '0', 10)).toBeGreaterThanOrEqual(44);

    fireEvent.click(reopen);
    const onboard = container.querySelector('.manual-onboard') as HTMLElement;
    expect(onboard).toBeTruthy();
    expect(onboard.getAttribute('data-manual-onboard')).toBe('expanded');
    expect(container.querySelectorAll('.manual-onboard-card').length).toBe(3);
    expect(localStorage.getItem('he_manual_onboarding_done')).toBeNull();
  });
});

describe('массовые операции над программами', () => {
  function seedTwo(): UserProgram[] {
    const library = getAllPrograms();
    saveUserProgram(cloneFromLibrary(library[0]), 'seed');
    saveUserProgram(cloneFromLibrary(library[1]), 'seed');
    return loadUserPrograms();
  }

  it('режим выбора: кнопки-чекбоксы с aria-pressed, «Выбрать все», экспорт выбранных', async () => {
    saveTextFileApkMock.mockResolvedValue('saved');
    const stored = seedTwo();
    const { container } = render(<ProgramManagerPanelWithProvider />);

    const toggle = container.querySelector('[data-prog-bulk-toggle]') as HTMLButtonElement;
    expect(toggle).toBeTruthy();
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    // Без выбранных панели действий нет.
    expect(container.querySelector('[data-prog-bulk-actions]')).toBeNull();

    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-pressed')).toBe('true');

    const picks = Array.from(container.querySelectorAll('[data-prog-pick]')) as HTMLElement[];
    expect(picks.length).toBe(2);
    for (const pick of picks) {
      // Не `<input type="checkbox">`: кнопка с aria-pressed и тапом 44px.
      expect(pick.tagName).toBe('BUTTON');
      expect(pick.getAttribute('aria-pressed')).toBe('false');
      expect(Number.parseInt(pick.style.minHeight || '0', 10)).toBeGreaterThanOrEqual(44);
    }

    fireEvent.click(picks[0]);
    expect(picks[0].getAttribute('aria-pressed')).toBe('true');
    expect(container.querySelector('[data-prog-bulk-actions]')).toBeTruthy();

    // «Выбрать все» — только видимые (здесь видны обе программы).
    fireEvent.click(container.querySelector('[data-prog-bulk-all]') as HTMLElement);
    expect(container.querySelector('[data-prog-bulk-all]')!.textContent).toContain('Снять выбор');
    expect(container.textContent).toContain('Выбрано: 2');

    fireEvent.click(container.querySelector('[data-prog-bulk-export]') as HTMLElement);
    await waitFor(() => expect(saveTextFileApkMock).toHaveBeenCalledTimes(1));
    const [filename, json] = saveTextFileApkMock.mock.calls[0] as [string, string];
    expect(filename).toMatch(/^bodybuildhealth-programs-selected-\d{4}-\d{2}-\d{2}\.json$/);
    const exported = JSON.parse(json) as UserProgram[];
    expect(exported).toHaveLength(2);
    expect(exported.map((p) => p.meta.id).sort()).toEqual(stored.map((p) => p.meta.id).sort());
    expect(container.querySelector('input[type="checkbox"]')).toBeNull();
  });

  it('«Удалить выбранные» спрашивает подтверждение и удаляет пачкой', async () => {
    seedTwo();
    const { container } = render(<ProgramManagerPanelWithProvider />);
    fireEvent.click(container.querySelector('[data-prog-bulk-toggle]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-prog-bulk-all]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-prog-bulk-delete]') as HTMLElement);

    expect(await screen.findByText(/Удалить 2 программы безвозвратно/)).toBeInTheDocument();
    fireEvent.click(screen.getByText('Удалить'));

    await waitFor(() => expect(loadUserPrograms()).toHaveLength(0));
    expect(container.querySelectorAll('.manual-prog-row').length).toBe(0);
    expect(container.querySelector('[data-prog-bulk-actions]')).toBeNull();
  });

  it('одиночное открытие программы не сломано режимом выбора', () => {
    seedTwo();
    const { container } = render(<ProgramManagerPanelWithProvider />);
    fireEvent.click(container.querySelector('[data-prog-bulk-toggle]') as HTMLElement);
    // Открытие по-прежнему одна кнопка «Открыть» внутри строки.
    fireEvent.click(screen.getAllByText('Открыть')[0]);
    expect(container.querySelector('.manual-constructor--editor')).toBeTruthy();
  });
});
