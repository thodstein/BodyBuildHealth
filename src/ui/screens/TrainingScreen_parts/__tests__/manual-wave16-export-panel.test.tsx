/**
 * manual-wave16-export-panel.test.tsx — волна 16: разгрузка топбара редактора.
 *  - экспортные контролы скрыты до клика по «📤 Экспорт» (progressive disclosure);
 *  - в панели — все форматы (PDF/HTML/CSV/XLSX/JSON, ICS с часом/длительностью,
 *    «Данные»), кнопки ≥44px, группировка и подсказка «JSON в буфер; импорта по QR нет»;
 *  - панель закрывается повтором клика и Escape (фокус возвращается на toggle);
 *  - при протухшем PL-цикле warning и блокировка HTML/CSV/XLSX/ICS внутри панели;
 *  - «🚚 К вып.», Undo/Redo остаются в топбаре без открытия панели;
 *  - клик по экспорту закрывает панель, busy не залипает (в т.ч. при ошибке),
 *    во время busy повторно открытая панель показывает disabled-кнопки;
 *  - переключатель «📋 Таблица/✏️ Редактор» виден и для PL-программы.
 */
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ProgramEditor } from '../ProgramEditorView';
import { ConfirmDialogProvider } from '../ConfirmDialog';
import { createBlank } from '../../../../engines/user-program/program-store';
import { MANUAL_STORAGE_KEYS } from '../../../../engines/manual-constructor/manual-storage';
import type { UserProgram } from '../../../../engines/user-program/user-program.types';
import type { ApkShareOutcome } from '../../../../core/apk-share';

const downloadCsvMock = vi.hoisted(() => vi.fn());
vi.mock('../ManualExportPro', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../ManualExportPro')>();
  return { ...actual, downloadCsv: downloadCsvMock };
});

function makeBB(id: string): UserProgram {
  const p = createBlank('bb');
  p.meta.id = id;
  p.meta.createdAt = '2026-01-01T00:00:00.000Z';
  p.meta.title = 'Программа экспорта';
  return p;
}

function makePL(id: string, customWeeks: boolean): UserProgram {
  const p = createBlank('pl');
  p.meta.id = id;
  p.meta.createdAt = '2026-01-01T00:00:00.000Z';
  p.pl!.sourceCycleId = customWeeks ? null : 'no-such-cycle';
  p.pl!.customWeeks = customWeeks
    ? [
        {
          week: 1,
          phase: 'accumulation',
          deload: false,
          days: [
            {
              name: 'День A',
              dayOfWeek: 0,
              exercises: [{ name: 'Присед', lift: 'squat', sets: [{ pct: 0.75, reps: 5, sets: 3, rir: 2 }] }],
            },
          ],
        },
      ]
    : [];
  p.pl!.schedule = [];
  return p;
}

function renderEditor(program: UserProgram) {
  sessionStorage.setItem(MANUAL_STORAGE_KEYS.EDITOR_STEP, JSON.stringify({ id: program.meta.id, step: 'weeks' }));
  function Harness() {
    const [p, setP] = useState(program);
    return (
      <ConfirmDialogProvider>
        <ProgramEditor
          program={p}
          onChange={setP}
          onReplace={setP}
          onSave={() => true}
          onBack={vi.fn()}
          mode="standard"
          onMode={() => undefined}
        />
      </ConfirmDialogProvider>
    );
  }
  return render(<Harness />);
}

async function waitForExportCall() {
  await waitFor(() => expect(downloadCsvMock).toHaveBeenCalledTimes(1));
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  downloadCsvMock.mockReset();
});

describe('ProgramEditor: панель экспорта (progressive disclosure)', () => {
  it('до клика экспортных контролов нет, кнопка «📤 Экспорт» закрыта', () => {
    const { container } = renderEditor(makeBB('w16-export-closed'));
    expect(screen.queryByText('📊 XLSX')).toBeNull();
    expect(screen.queryByText('📄 CSV')).toBeNull();
    expect(container.querySelector('[data-editor-export-panel]')).toBeNull();

    const toggle = container.querySelector('[data-editor-export-toggle]') as HTMLButtonElement | null;
    expect(toggle, 'нет кнопки «📤 Экспорт»').toBeTruthy();
    expect(toggle!.textContent).toContain('📤 Экспорт');
    expect(toggle!.getAttribute('aria-expanded')).toBe('false');
    expect(toggle!.getAttribute('aria-haspopup')).toBe('dialog');
    expect(toggle!.style.minHeight).toBe('44px');
  });

  it('клик раскрывает панель со всеми 9 контролами, группами и 44px-кнопками', () => {
    const { container } = renderEditor(makeBB('w16-export-open'));
    const toggle = container.querySelector('[data-editor-export-toggle]') as HTMLButtonElement;
    fireEvent.click(toggle);

    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    const panel = container.querySelector('[data-editor-export-panel="open"]') as HTMLElement | null;
    expect(panel, 'панель экспорта не открылась').toBeTruthy();

    for (const name of ['🖨 PDF', '🖨 HTML', '📄 CSV', '📊 XLSX', '📤 JSON', '📅 ICS', '🔗 Данные']) {
      expect(within(panel!).getByRole('button', { name }), `нет кнопки ${name}`).toBeInTheDocument();
    }
    expect(within(panel!).getByLabelText('Час начала тренировки')).toBeInTheDocument();
    expect(within(panel!).getByLabelText('Длительность мин')).toBeInTheDocument();

    // Группировка и подсказка про данные.
    expect(within(panel!).getByText('📁 Файлы')).toBeInTheDocument();
    expect(within(panel!).getByText('📅 Календарь (ICS)')).toBeInTheDocument();
    expect(within(panel!).getByText('JSON в буфер; импорта по QR нет')).toBeInTheDocument();

    // Тач-норма 44px у кнопок панели.
    for (const name of ['🖨 PDF', '📄 CSV', '📅 ICS', '🔗 Данные']) {
      const btn = within(panel!).getByRole('button', { name }) as HTMLButtonElement;
      expect(btn.style.minHeight, name).toBe('44px');
    }
  });

  it('повторный клик закрывает панель; Escape закрывает и возвращает фокус на toggle', () => {
    const { container } = renderEditor(makeBB('w16-export-close'));
    const toggle = container.querySelector('[data-editor-export-toggle]') as HTMLButtonElement;
    fireEvent.click(toggle);
    expect(container.querySelector('[data-editor-export-panel="open"]')).toBeTruthy();

    fireEvent.click(toggle);
    expect(container.querySelector('[data-editor-export-panel="open"]')).toBeNull();
    expect(toggle.getAttribute('aria-expanded')).toBe('false');

    fireEvent.click(toggle);
    const panel = container.querySelector('[data-editor-export-panel="open"]') as HTMLElement;
    const csv = within(panel).getByRole('button', { name: '📄 CSV' }) as HTMLButtonElement;
    csv.focus();
    expect(document.activeElement).toBe(csv);

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(container.querySelector('[data-editor-export-panel="open"]')).toBeNull();
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(toggle);
  });

  it('PL без цикла: внутри панели warning, HTML/CSV/XLSX/ICS disabled', () => {
    const { container } = renderEditor(makePL('w16-export-missing-cycle', false));
    fireEvent.click(container.querySelector('[data-editor-export-toggle]') as HTMLElement);
    const panel = container.querySelector('[data-editor-export-panel="open"]') as HTMLElement;

    expect(within(panel).getByText('⚠ Цикл не найден — недели CSV/XLSX/HTML/ICS недоступны')).toBeInTheDocument();
    for (const name of ['🖨 HTML', '📄 CSV', '📊 XLSX', '📅 ICS']) {
      const btn = within(panel).getByRole('button', { name }) as HTMLButtonElement;
      expect(btn.disabled, name).toBe(true);
    }
    for (const name of ['🖨 PDF', '📤 JSON', '🔗 Данные']) {
      const btn = within(panel).getByRole('button', { name }) as HTMLButtonElement;
      expect(btn.disabled, name).toBe(false);
    }
  });

  it('«🚚 К вып.» и Undo/Redo на месте без открытия панели', () => {
    const { container } = renderEditor(makeBB('w16-export-topbar'));
    expect(screen.getByLabelText('Отменить последнее изменение')).toBeInTheDocument();
    expect(screen.getByLabelText('Повторить отменённое изменение')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /🚚 К вып\./ })).toBeInTheDocument();
    expect(container.querySelector('[data-editor-export-panel="open"]')).toBeNull();
  });

  it('клик по CSV закрывает панель; во время экспорта повторное открытие показывает disabled-кнопки, busy не залипает', async () => {
    let resolveDownload!: (outcome: ApkShareOutcome) => void;
    downloadCsvMock.mockImplementation(
      () =>
        new Promise<ApkShareOutcome>((resolve) => {
          resolveDownload = resolve;
        }),
    );
    const { container } = renderEditor(makeBB('w16-export-busy-csv'));
    const toggle = container.querySelector('[data-editor-export-toggle]') as HTMLButtonElement;
    fireEvent.click(toggle);
    const panel = container.querySelector('[data-editor-export-panel="open"]') as HTMLElement;
    fireEvent.click(within(panel).getByRole('button', { name: '📄 CSV' }));

    await waitForExportCall();
    // Панель закрылась сразу после старта экспорта; busy виден на toggle.
    expect(container.querySelector('[data-editor-export-panel]')).toBeNull();
    expect(screen.queryByText('📄 CSV')).toBeNull();
    expect(toggle.textContent).toContain('⏳ Экспорт');
    expect(toggle.disabled).toBe(false);

    // Повторное открытие во время busy: все экспортные кнопки disabled,
    // а активный CSV показывает busy-подпись (прежние title сохранены).
    fireEvent.click(toggle);
    const busyPanel = container.querySelector('[data-editor-export-panel="open"]') as HTMLElement;
    expect(within(busyPanel).getByText('⏳ CSV')).toBeInTheDocument();
    for (const title of [
      'Печать / PDF (на APK — файл + Share)',
      'Скачать HTML файл для печати/отправки',
      'Скачать CSV (Неделя,День,Упражнение,Сеты×Повт,RIR,кг,%1RM,tempo)',
      'Скачать XLSX (лист Программа + Сводка)',
      'JSON для тренера (enriched + volume analysis)',
      'Скачать календарь (.ics)',
      'Скопировать данные плана (JSON). Импорта по QR нет',
    ]) {
      const btn = within(busyPanel).getByTitle(title) as HTMLButtonElement;
      expect(btn.disabled, title).toBe(true);
    }

    await act(async () => {
      resolveDownload('saved');
    });
    await waitFor(() => expect(toggle.textContent).toContain('📤 Экспорт'));
    // Busy снят: в открытой панели кнопки снова активны.
    await waitFor(() => {
      const csvBtn = within(busyPanel).getByRole('button', { name: '📄 CSV' }) as HTMLButtonElement;
      expect(csvBtn.disabled).toBe(false);
    });
  });

  it('ошибка экспорта не залипает в busy: панель закрыта, toggle возвращается в «📤 Экспорт», кнопки активны', async () => {
    downloadCsvMock.mockRejectedValue(new Error('boom'));
    const { container } = renderEditor(makeBB('w16-export-error-csv'));
    const toggle = container.querySelector('[data-editor-export-toggle]') as HTMLButtonElement;
    fireEvent.click(toggle);
    const panel = container.querySelector('[data-editor-export-panel="open"]') as HTMLElement;
    fireEvent.click(within(panel).getByRole('button', { name: '📄 CSV' }));

    await waitForExportCall();
    await waitFor(() => expect(toggle.textContent).toContain('📤 Экспорт'));
    expect(container.querySelector('[data-editor-export-panel]')).toBeNull();

    fireEvent.click(toggle);
    const reopened = container.querySelector('[data-editor-export-panel="open"]') as HTMLElement;
    expect((within(reopened).getByRole('button', { name: '📄 CSV' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('PL-программа: переключатель «📋 Таблица/✏️ Редактор» виден и меняет title', () => {
    // Содержимое PL-таблицы зависит от WS-TABLE (summary.tsx); здесь проверяем
    // только доступность переключателя для не-ББ направления и смену title.
    renderEditor(makePL('w16-export-pl-table', true));
    const tableBtn = screen.getByTitle('Показать таблицу плана');
    expect(tableBtn.textContent).toContain('📋 Таблица');
    fireEvent.click(tableBtn);
    expect(screen.getByTitle('Переключить в редактор')).toBeInTheDocument();
    expect(screen.getByTitle('Переключить в редактор').textContent).toContain('✏️ Редактор');
  });
});
