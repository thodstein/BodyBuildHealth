/**
 * manual-wave16-import-preview.test.tsx — импорт CSV/XLSX через предпросмотр:
 * файл сначала разбирается (превью + потери, БЕЗ записи), запись — только по
 * «📥 Импортировать»; «Отмена» ничего не создаёт; «↩ Отменить импорт» удаляет
 * только созданную программу (существующие остаются) и честно говорит о
 * вытесненных лимитом 30; битый парс — сразу alert; кнопки 44px, без
 * нативных select/checkbox.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { readFileSync } from 'node:fs';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ManualImportCard } from '../ManualImportCard';
import { parseProgramCsv } from '../manual-import';
import { loadUserPrograms, trySaveUserProgram } from '../../../../engines/user-program/program-store';
import type { UserProgram } from '../../../../engines/user-program/user-program.types';

function fakeFile(name: string, text: string, type = 'text/csv') {
  return { name, size: text.length, type, text: async () => text };
}

function chooseFile(input: HTMLInputElement, file: ReturnType<typeof fakeFile>) {
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  fireEvent.change(input);
}

const CSV_HEADER = 'Неделя,День,Упражнение,Сеты,Повт';
const VALID_CSV = [CSV_HEADER, '1,День 1,Жим лёжа,3,8', '1,День 2,Приседания,4,5'].join('\n');
const SEED_CSV = [CSV_HEADER, '1,День 1,Приседания,3,8'].join('\n');

function renderCard() {
  const onImported = vi.fn();
  const onImportUndone = vi.fn();
  const view = render(createElement(ManualImportCard, { onImported, onImportUndone }));
  const input = view.container.querySelector('input[data-manual-import-input]') as HTMLInputElement;
  return { ...view, input, onImported, onImportUndone };
}

function seedProgram(id: string, title: string): UserProgram {
  const parsed = parseProgramCsv(SEED_CSV, { title });
  if (!parsed.ok) throw new Error(parsed.error);
  return { ...parsed.program, meta: { ...parsed.program.meta, id } };
}

async function findPreview(container: HTMLElement): Promise<HTMLElement> {
  return waitFor(() => {
    const el = container.querySelector('[data-manual-import-preview="open"]') as HTMLElement | null;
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

describe('ManualImportCard — предпросмотр, подтверждение, отмена и undo импорта', () => {
  it('после выбора валидного CSV: превью с метриками и потерями, запись ещё не сделана', async () => {
    const { container, input, onImported } = renderCard();
    chooseFile(input, fakeFile('plan.csv', VALID_CSV));

    const preview = await findPreview(container);
    expect(preview.getAttribute('role')).toBe('group');
    expect(preview.getAttribute('aria-label')).toBe('Предпросмотр импорта');
    expect(preview.textContent).toContain('plan');
    expect(preview.textContent).toContain('1 неделя');
    expect(preview.textContent).toContain('2 сессии');
    expect(preview.textContent).toContain('2 блока');
    expect(preview.textContent).toContain('7 подходов');
    expect(preview.textContent).toContain('ББ (направление из файла не читается)');

    const lossKeys = Array.from(preview.querySelectorAll('[data-import-loss]')).map((el) =>
      el.getAttribute('data-import-loss'),
    );
    expect(lossKeys).toEqual(
      expect.arrayContaining([
        'supersets',
        'direction',
        'block-type',
        'roles',
        'set-extras',
        'block-extras',
        'schedule-notes',
      ]),
    );
    // Ничего не записано, колбэк импорта не вызван.
    expect(loadUserPrograms()).toHaveLength(0);
    expect(onImported).not.toHaveBeenCalled();
    expect(container.querySelector('[data-import-status]')).toBeNull();
  });

  it('«Отмена» закрывает превью, ничего не пишет и показывает info-статус', async () => {
    const { container, input, onImported } = renderCard();
    chooseFile(input, fakeFile('plan.csv', VALID_CSV));
    const preview = await findPreview(container);

    fireEvent.click(preview.querySelector('[data-manual-import-cancel]') as HTMLElement);

    expect(container.querySelector('[data-manual-import-preview]')).toBeNull();
    const status = screen.getByRole('status');
    expect(status.getAttribute('data-import-status')).toBe('info');
    expect(status.textContent).toContain('Импорт отменён');
    expect(status.textContent).toContain('программа не создана');
    expect(input.value).toBe('');
    expect(loadUserPrograms()).toHaveLength(0);
    expect(onImported).not.toHaveBeenCalled();
  });

  it('«📥 Импортировать» создаёт программу, показывает ok-сводку/потери и кнопку undo', async () => {
    const { container, input, onImported } = renderCard();
    chooseFile(input, fakeFile('plan.csv', VALID_CSV));
    const preview = await findPreview(container);

    fireEvent.click(preview.querySelector('[data-manual-import-confirm]') as HTMLElement);

    const status = await screen.findByRole('status');
    expect(status.getAttribute('data-import-status')).toBe('ok');
    expect(container.querySelector('[data-manual-import-preview]')).toBeNull();
    const summary = status.querySelector('[data-import-summary]') as HTMLElement | null;
    expect(summary?.textContent ?? '').toContain('plan');
    expect(summary?.textContent ?? '').toContain('1 программа');
    expect(summary?.textContent ?? '').toContain('1 неделя');
    expect(summary?.textContent ?? '').toContain('2 сессии');
    expect(summary?.textContent ?? '').toContain('7 подходов');
    const lossesText = status.querySelector('[data-import-losses]')?.textContent ?? '';
    expect(lossesText).toContain('Суперсеты не переносятся');
    expect(lossesText).toContain('Направление программы не переносится');
    expect(status.querySelector('[data-import-undo]')).toBeTruthy();

    const stored = loadUserPrograms();
    expect(stored).toHaveLength(1);
    expect(stored[0].meta.title).toBe('plan');
    expect(onImported).toHaveBeenCalledTimes(1);
    expect(onImported.mock.calls[0][0].meta.id).toBe(stored[0].meta.id);
  });

  it('ошибка записи при confirm: error-статус, превью/pending не потеряны, повтор после восстановления сохраняет', async () => {
    const { container, input, onImported } = renderCard();
    chooseFile(input, fakeFile('plan.csv', VALID_CSV));
    const preview = await findPreview(container);
    const confirm = preview.querySelector('[data-manual-import-confirm]') as HTMLButtonElement;

    const originalSetItem = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === 'he_user_programs') throw new Error('QuotaExceededError');
      originalSetItem(key, value);
    });

    fireEvent.click(confirm);

    const alert = screen.getByRole('alert');
    expect(alert.getAttribute('data-import-status')).toBe('error');
    expect(alert.textContent).toContain('Не сохранено');
    expect(alert.textContent).toContain('нет места в хранилище');
    // Превью и pending не потеряны: кнопка подтверждения снова доступна.
    expect(container.querySelector('[data-manual-import-preview="open"]')).toBeTruthy();
    const retryConfirm = container.querySelector('[data-manual-import-confirm]') as HTMLButtonElement | null;
    expect(retryConfirm).toBeTruthy();
    expect(retryConfirm!.disabled).toBe(false);
    expect(loadUserPrograms()).toHaveLength(0);
    expect(onImported).not.toHaveBeenCalled();

    spy.mockRestore();
    fireEvent.click(retryConfirm!);

    const ok = await screen.findByRole('status');
    expect(ok.getAttribute('data-import-status')).toBe('ok');
    expect(container.querySelector('[data-manual-import-preview]')).toBeNull();
    expect(loadUserPrograms()).toHaveLength(1);
    expect(onImported).toHaveBeenCalledTimes(1);
  });

  it('ошибка удаления при undo: error-статус, программа осталась; повтор после сбоя удаляет', async () => {
    const { container, input, onImportUndone } = renderCard();
    chooseFile(input, fakeFile('plan.csv', VALID_CSV));
    const preview = await findPreview(container);
    fireEvent.click(preview.querySelector('[data-manual-import-confirm]') as HTMLElement);
    const okStatus = await screen.findByRole('status');
    expect(okStatus.getAttribute('data-import-status')).toBe('ok');
    const imported = loadUserPrograms()[0];
    expect(imported).toBeTruthy();

    const originalSetItem = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === 'he_user_programs') throw new Error('QuotaExceededError');
      originalSetItem(key, value);
    });

    fireEvent.click(okStatus.querySelector('[data-import-undo]') as HTMLElement);

    const alert = screen.getByRole('alert');
    expect(alert.getAttribute('data-import-status')).toBe('error');
    expect(alert.textContent).toContain('Не удалось удалить созданную программу');
    expect(loadUserPrograms()).toHaveLength(1);
    expect(onImportUndone).not.toHaveBeenCalled();
    // Кнопка undo остаётся в error-статусе — после снятия сбоя можно повторить.
    const retryUndo = alert.querySelector('[data-import-undo]') as HTMLButtonElement | null;
    expect(retryUndo).toBeTruthy();

    spy.mockRestore();
    fireEvent.click(retryUndo!);

    const info = screen.getByRole('status');
    expect(info.getAttribute('data-import-status')).toBe('info');
    expect(info.textContent).toContain('Импорт отменён: созданная программа удалена');
    expect(onImportUndone).toHaveBeenCalledTimes(1);
    expect(onImportUndone).toHaveBeenCalledWith(imported!.meta.id);
    expect(loadUserPrograms()).toHaveLength(0);
  });

  it('двойной клик по «📥 Импортировать» не создаёт дубль и не вызывает onImported дважды', async () => {
    const { container, input, onImported } = renderCard();
    chooseFile(input, fakeFile('plan.csv', VALID_CSV));
    const preview = await findPreview(container);
    const confirm = preview.querySelector('[data-manual-import-confirm]') as HTMLButtonElement;

    // Два клика в одном синхронном тике (до перерисовки): guard не даёт записать дважды.
    act(() => {
      confirm.click();
      confirm.click();
    });

    const status = await screen.findByRole('status');
    expect(status.getAttribute('data-import-status')).toBe('ok');
    expect(onImported).toHaveBeenCalledTimes(1);
    expect(loadUserPrograms()).toHaveLength(1);
    // Статус не дублируется: в DOM один status-блок.
    expect(container.querySelectorAll('[data-import-status]').length).toBe(1);
  });

  it('«↩ Отменить импорт» удаляет только созданную программу, существующая остаётся', async () => {
    const seed = seedProgram('seed-existing', 'Существующая');
    expect(trySaveUserProgram(seed, 'seed').ok).toBe(true);

    const { container, input, onImportUndone } = renderCard();
    chooseFile(input, fakeFile('plan.csv', VALID_CSV));
    const preview = await findPreview(container);
    fireEvent.click(preview.querySelector('[data-manual-import-confirm]') as HTMLElement);

    const okStatus = await screen.findByRole('status');
    expect(okStatus.getAttribute('data-import-status')).toBe('ok');
    const afterImport = loadUserPrograms();
    expect(afterImport).toHaveLength(2);
    const imported = afterImport.find((program) => program.meta.id !== 'seed-existing');
    expect(imported).toBeTruthy();
    const importedId = imported!.meta.id;

    fireEvent.click(okStatus.querySelector('[data-import-undo]') as HTMLElement);

    const infoStatus = screen.getByRole('status');
    expect(infoStatus.getAttribute('data-import-status')).toBe('info');
    expect(infoStatus.textContent).toContain('Импорт отменён: созданная программа удалена');
    expect(onImportUndone).toHaveBeenCalledTimes(1);
    expect(onImportUndone).toHaveBeenCalledWith(importedId);

    const remaining = loadUserPrograms();
    expect(remaining).toHaveLength(1);
    expect(remaining[0].meta.id).toBe('seed-existing');
  });

  it('вытеснение лимита 30: evicted в потерях, undo не восстанавливает вытесненные и говорит об этом', async () => {
    const base = parseProgramCsv(SEED_CSV);
    if (!base.ok) throw new Error(base.error);
    for (let i = 0; i < 30; i += 1) {
      const seed: UserProgram = {
        ...base.program,
        meta: { ...base.program.meta, id: `seed-${i}`, title: `Seed ${i}` },
      };
      expect(trySaveUserProgram(seed).ok).toBe(true);
    }
    expect(loadUserPrograms()).toHaveLength(30);

    const { container, input, onImported, onImportUndone } = renderCard();
    chooseFile(input, fakeFile('plan.csv', VALID_CSV));
    const preview = await findPreview(container);
    fireEvent.click(preview.querySelector('[data-manual-import-confirm]') as HTMLElement);

    const okStatus = await screen.findByRole('status');
    expect(okStatus.getAttribute('data-import-status')).toBe('ok');
    const evictedLoss = okStatus.querySelector('[data-import-loss="evicted"]');
    expect(evictedLoss?.textContent).toContain('Вытеснено старых программ из-за лимита 30: 1');
    expect(onImported).toHaveBeenCalledTimes(1);
    const afterImport = loadUserPrograms();
    expect(afterImport).toHaveLength(30);
    const imported = afterImport.find((program) => program.meta.title === 'plan');
    expect(imported).toBeTruthy();

    fireEvent.click(okStatus.querySelector('[data-import-undo]') as HTMLElement);

    const infoStatus = screen.getByRole('status');
    expect(infoStatus.getAttribute('data-import-status')).toBe('info');
    expect(infoStatus.textContent).toContain('Импорт отменён: созданная программа удалена');
    expect(infoStatus.textContent?.toLowerCase()).toContain(
      'вытесненные из-за лимита 30 программы не восстанавливаются',
    );
    expect(onImportUndone).toHaveBeenCalledWith(imported!.meta.id);
    const afterUndo = loadUserPrograms();
    expect(afterUndo).toHaveLength(29);
    expect(afterUndo.some((program) => program.meta.id === imported!.meta.id)).toBe(false);
  });

  it('ошибка парса — сразу alert, без превью и без записи', async () => {
    const { container, input, onImported } = renderCard();
    const broken = [CSV_HEADER, '1,День 1,,3,8'].join('\n');
    chooseFile(input, fakeFile('broken.csv', broken));

    const alert = await screen.findByRole('alert');
    expect(alert.getAttribute('data-import-status')).toBe('error');
    expect(alert.textContent).toContain('«Упражнение» пустое');
    expect(container.querySelector('[data-manual-import-preview="open"]')).toBeNull();
    expect(loadUserPrograms()).toHaveLength(0);
    expect(onImported).not.toHaveBeenCalled();
  });

  it('новые кнопки 44px и без нативных select/checkbox', async () => {
    const { container, input } = renderCard();
    chooseFile(input, fakeFile('plan.csv', VALID_CSV));
    const preview = await findPreview(container);

    const confirm = preview.querySelector('[data-manual-import-confirm]') as HTMLButtonElement;
    const cancel = preview.querySelector('[data-manual-import-cancel]') as HTMLButtonElement;
    expect(confirm.style.minHeight).toBe('44px');
    expect(cancel.style.minHeight).toBe('44px');
    expect(confirm.getAttribute('aria-label')).toBe('Импортировать программу');
    expect(cancel.getAttribute('aria-label')).toBe('Отменить импорт');
    expect(container.querySelector('select, input[type="checkbox"]')).toBeNull();

    fireEvent.click(confirm);
    const status = await screen.findByRole('status');
    const undo = status.querySelector('[data-import-undo]') as HTMLButtonElement | null;
    expect(undo).toBeTruthy();
    expect(undo!.style.minHeight).toBe('44px');
    expect(undo!.getAttribute('aria-label')).toBe('Отменить импорт: удалить созданную программу');
    expect(container.querySelector('select, input[type="checkbox"]')).toBeNull();

    const src = readFileSync('src/ui/screens/TrainingScreen_parts/ManualImportCard.tsx', 'utf8');
    const code = src
      .split(/\r?\n/)
      .filter((line) => !/^\s*(\*|\/\/|\/\*)/.test(line))
      .join('\n');
    expect(code).not.toMatch(/<select[\s>]/);
    expect(code).not.toMatch(/type=["']checkbox["']/);
  });
});
