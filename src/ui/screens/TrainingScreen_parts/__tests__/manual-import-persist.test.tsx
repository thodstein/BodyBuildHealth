/**
 * manual-import-persist.test.tsx — отчёт импорта CSV/XLSX переживает переход
 * пустая ветка → список программ: статус поднят в ProgramManagerPanel и
 * передаётся карточке в обычной ветке, а не теряется с размонтированием.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, waitFor } from '@testing-library/react';
import { ProgramManagerPanelWithProvider } from '../ProgramManagerPanel';
import { loadUserPrograms } from '../../../../engines/user-program/program-store';

/** Файл для `<input type="file">`: jsdom не умеет создавать File с текстом сам. */
function fakeFile(name: string, text: string, type = 'text/csv') {
  return { name, size: text.length, type, text: async () => text };
}

function chooseFile(input: HTMLInputElement, file: ReturnType<typeof fakeFile>) {
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  fireEvent.change(input);
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  localStorage.clear();
});

describe('отчёт импорта CSV/XLSX после перехода в список программ', () => {
  it('после первого импорта сводка и потери остаются в DOM в обычной ветке', async () => {
    const { container } = render(<ProgramManagerPanelWithProvider />);
    expect(loadUserPrograms()).toHaveLength(0);

    const input = container.querySelector('input[data-manual-import-input]') as HTMLInputElement;
    expect(input).toBeTruthy();
    const csv = ['Неделя,День,Упражнение,Сеты,Повт', '1,День 1,Жим лёжа,3,8', '1,День 2,Приседания,4,5'].join('\n');
    chooseFile(input, fakeFile('plan.csv', csv));

    // Сначала предпросмотр: запись — только по кнопке подтверждения.
    const preview = await waitFor(() => {
      const el = container.querySelector('[data-manual-import-preview="open"]') as HTMLElement | null;
      expect(el).toBeTruthy();
      return el!;
    });
    expect(loadUserPrograms()).toHaveLength(0);
    fireEvent.click(preview.querySelector('[data-manual-import-confirm]') as HTMLElement);

    await waitFor(() => expect(loadUserPrograms()).toHaveLength(1));

    // Список программ заменил empty-state: карточка импорта теперь в обычной ветке.
    const importCard = container.querySelector('[data-manual-import]') as HTMLElement | null;
    expect(importCard).toBeTruthy();
    expect(container.querySelectorAll('[data-manual-import]').length).toBe(1);

    const status = await waitFor(() => {
      const el = container.querySelector('[data-import-status="ok"]') as HTMLElement | null;
      expect(el).toBeTruthy();
      return el!;
    });

    const summary = status.querySelector('[data-import-summary]') as HTMLElement | null;
    expect(summary).toBeTruthy();
    expect(summary!.textContent).toContain('plan');
    expect(summary!.textContent).toContain('1 программа');
    expect(summary!.textContent).toContain('1 неделя');
    expect(summary!.textContent).toContain('2 сессии');
    expect(summary!.textContent).toContain('7 подходов');

    const lossKeys = Array.from(status.querySelectorAll('[data-import-loss]')).map((el) =>
      el.getAttribute('data-import-loss'),
    );
    expect(lossKeys).toEqual(expect.arrayContaining(['supersets', 'direction', 'block-type', 'roles']));
    const lossesText = status.querySelector('[data-import-losses]')?.textContent ?? '';
    expect(lossesText).toContain('Суперсеты не переносятся');
    expect(lossesText).toContain('Направление программы не переносится');
    expect(lossesText).toContain('2 блока');
    expect(lossesText).toContain('Роль блока не переносится');

    // Undo созданной программы доступен и в обычной ветке (статус поднят в панель):
    // удаление возвращает пустую ветку, а info-статус переживает перемонтирование.
    const undo = status.querySelector('[data-import-undo]') as HTMLElement | null;
    expect(undo).toBeTruthy();
    fireEvent.click(undo!);
    await waitFor(() => expect(loadUserPrograms()).toHaveLength(0));
    const info = await waitFor(() => {
      const el = container.querySelector('[data-import-status="info"]') as HTMLElement | null;
      expect(el).toBeTruthy();
      return el!;
    });
    expect(info.textContent).toContain('Импорт отменён: созданная программа удалена');
    expect(container.querySelectorAll('[data-manual-import]').length).toBe(1);
  });
});
