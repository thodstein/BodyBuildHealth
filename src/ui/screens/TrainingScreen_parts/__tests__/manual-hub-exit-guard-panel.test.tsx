/**
 * manual-hub-exit-guard-panel.test.tsx — ProgramManagerPanel с облегчённым
 * редактором: guard выхода/APK back, сброс pendingAutoFill, тост в редакторе и
 * «Итоге», черновики числовых полей ICS, stepOverride/скролл к шагу, гонка
 * быстрых шаблонов.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ProgramManagerPanelWithProvider, isLatestQuickTemplateRequest } from '../ProgramManagerPanel';
import { getAllPrograms } from '../../../../engines/complete-program-library.engine';
import { cloneFromLibrary, loadUserPrograms, saveUserProgram } from '../../../../engines/user-program/program-store';
import type { UserProgram } from '../../../../engines/user-program/user-program.types';
import { requestConstructorExit } from '../constructor-exit-guard';
import { runBackInterceptors } from '../../../../core/native-bridge';

const quickBuildMock = vi.hoisted(() => vi.fn());

vi.mock('../auto-fill-draft', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../auto-fill-draft')>();
  return { ...actual, buildBBUserProgramFromProfileAsync: quickBuildMock };
});

vi.mock('../ProgramEditorView', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../ProgramEditorView')>();
  const ReactMod = await import('react');
  const FakeEditor = (props: any) => {
    const [dirty, setDirty] = ReactMod.useState(false);
    const [exitOpen, setExitOpen] = ReactMod.useState(false);
    const stateRef = ReactMod.useRef({ dirty: false });
    stateRef.current.dirty = dirty;
    const pendingRef = ReactMod.useRef<any>(null);
    const requestExitRef = ReactMod.useRef<() => Promise<boolean>>(() => Promise.resolve(true));
    requestExitRef.current = () => {
      if (!stateRef.current.dirty) {
        props.onBack?.();
        return Promise.resolve(true);
      }
      if (pendingRef.current) return pendingRef.current.promise;
      let resolveExit!: (exited: boolean) => void;
      const promise = new Promise<boolean>((resolve) => {
        resolveExit = resolve;
      });
      pendingRef.current = { promise, resolve: resolveExit };
      setExitOpen(true);
      return promise;
    };
    ReactMod.useEffect(() => {
      if (!props.onExitHandlerChange) return;
      props.onExitHandlerChange(() => requestExitRef.current());
      return () => props.onExitHandlerChange(null);
    }, [props.onExitHandlerChange]);
    const closeExit = (exited: boolean) => {
      setExitOpen(false);
      const pending = pendingRef.current;
      pendingRef.current = null;
      pending?.resolve(exited);
      if (exited) props.onBack?.();
    };
    return ReactMod.createElement(
      'div',
      { className: 'manual-constructor--editor', 'data-fake-editor': '1' },
      ReactMod.createElement('div', { 'data-fake-title': '1' }, props.program?.meta?.title ?? ''),
      ReactMod.createElement('div', { 'data-fake-autofill': String(Boolean(props.autoFillOnMount)) }),
      ReactMod.createElement('div', {
        'data-fake-step-override': props.stepOverride ? `${props.stepOverride.step}:${props.stepOverride.nonce}` : '',
      }),
      ReactMod.createElement(
        'button',
        {
          type: 'button',
          'data-fake-dirty': '1',
          onClick: () => {
            setDirty(true);
            props.onDirtyChange?.(true);
          },
        },
        'dirty',
      ),
      ReactMod.createElement(
        'button',
        {
          type: 'button',
          'data-fake-clean': '1',
          onClick: () => {
            setDirty(false);
            props.onDirtyChange?.(false);
          },
        },
        'clean',
      ),
      ReactMod.createElement(
        'button',
        { type: 'button', 'data-fake-autofill-done': '1', onClick: () => props.onAutoFillDone?.() },
        'autofill-done',
      ),
      ReactMod.createElement(
        'button',
        { type: 'button', 'data-fake-save': '1', onClick: () => props.onSave?.('Тест') },
        'save',
      ),
      exitOpen
        ? ReactMod.createElement(
            'div',
            { role: 'dialog', 'aria-modal': 'true', className: 'train-confirm', 'data-fake-exit-dialog': '1' },
            ReactMod.createElement('div', null, '⚠ Несохранённые изменения'),
            ReactMod.createElement(
              'button',
              { type: 'button', onClick: () => closeExit(true) },
              'Выйти без сохранения',
            ),
            ReactMod.createElement(
              'button',
              {
                type: 'button',
                onClick: () => {
                  props.onSave?.('Ручная правка');
                  closeExit(true);
                },
              },
              '💾 Сохранить и выйти',
            ),
            ReactMod.createElement(
              'button',
              { type: 'button', onClick: () => closeExit(false) },
              'Остаться в редакторе',
            ),
          )
        : null,
    );
  };
  return { ...actual, ProgramEditor: FakeEditor };
});

function seedProgram(title: string, index = 0, mutate?: (p: UserProgram) => void): UserProgram {
  const p = cloneFromLibrary(getAllPrograms()[index]);
  p.meta.title = title;
  mutate?.(p);
  const saved = saveUserProgram(p, 'seed');
  return saved.find((x) => x.meta.id === p.meta.id) ?? p;
}

const fakeEditor = (root: ParentNode = document) => root.querySelector('[data-fake-editor]') as HTMLElement | null;

function clickStep(container: HTMLElement, label: string) {
  const btn = Array.from(container.querySelectorAll('.manual-stepper button')).find((b) =>
    (b.textContent || '').includes(label),
  ) as HTMLElement | undefined;
  expect(btn, `нет кнопки шага ${label}`).toBeTruthy();
  fireEvent.click(btn!);
}

beforeEach(() => {
  localStorage.clear();
  quickBuildMock.mockReset();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  localStorage.clear();
});

describe('guard выхода из редактора (ProgramManagerPanel)', () => {
  it('clean выходит без диалога; dirty показывает единый диалог: «Остаться» — false, «Выйти» — true', async () => {
    seedProgram('Программа A');
    const { container } = render(<ProgramManagerPanelWithProvider />);
    fireEvent.click(screen.getByLabelText('Открыть программу'));
    await waitFor(() => expect(fakeEditor(container)).toBeTruthy());

    let res: boolean | null = null;
    await act(async () => {
      res = await requestConstructorExit();
    });
    expect(res).toBe(true);
    await waitFor(() => expect(container.querySelector('.manual-prog-list')).toBeTruthy());

    // Открыть снова и пометить редактор «грязным»
    fireEvent.click(screen.getByLabelText('Открыть программу'));
    await waitFor(() => expect(fakeEditor(container)).toBeTruthy());
    fireEvent.click(container.querySelector('[data-fake-dirty]') as HTMLElement);

    let pending!: Promise<boolean>;
    await act(async () => {
      pending = requestConstructorExit();
    });
    expect(await screen.findByText(/Несохранённые изменения/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Остаться в редакторе' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Выйти без сохранения' })).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Остаться в редакторе' }));
      expect(await pending).toBe(false);
    });
    expect(fakeEditor(container)).toBeTruthy();

    await act(async () => {
      pending = requestConstructorExit();
    });
    const leaveBtn = await screen.findByRole('button', { name: 'Выйти без сохранения' });
    await act(async () => {
      fireEvent.click(leaveBtn);
      expect(await pending).toBe(true);
    });
    await waitFor(() => expect(fakeEditor(container)).toBeNull());
    expect(container.querySelector('.manual-prog-list')).toBeTruthy();
  });

  it('APK back в редакторе: единый диалог; отказ остаётся, согласие выходит в список', async () => {
    seedProgram('Программа A');
    const { container } = render(<ProgramManagerPanelWithProvider />);
    fireEvent.click(screen.getByLabelText('Открыть программу'));
    await waitFor(() => expect(fakeEditor(container)).toBeTruthy());
    fireEvent.click(container.querySelector('[data-fake-dirty]') as HTMLElement);

    act(() => {
      runBackInterceptors();
    });
    expect(await screen.findByText(/Несохранённые изменения/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Остаться в редакторе' }));
    await waitFor(() => expect(screen.queryByText(/Несохранённые изменения/)).toBeNull());
    expect(fakeEditor(container)).toBeTruthy();

    act(() => {
      runBackInterceptors();
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Выйти без сохранения' }));
    await waitFor(() => expect(fakeEditor(container)).toBeNull());
    expect(container.querySelector('.manual-prog-list')).toBeTruthy();
  });

  it('пилюля «1 Выбор» при dirty показывает единый диалог, при clean выходит сразу', async () => {
    seedProgram('Программа A');
    const { container } = render(<ProgramManagerPanelWithProvider />);
    fireEvent.click(screen.getByLabelText('Открыть программу'));
    await waitFor(() => expect(fakeEditor(container)).toBeTruthy());

    // clean
    clickStep(container, '1 Выбор');
    await waitFor(() => expect(container.querySelector('.manual-prog-list')).toBeTruthy());

    // dirty
    fireEvent.click(screen.getByLabelText('Открыть программу'));
    await waitFor(() => expect(fakeEditor(container)).toBeTruthy());
    fireEvent.click(container.querySelector('[data-fake-dirty]') as HTMLElement);
    clickStep(container, '1 Выбор');
    expect(await screen.findByText(/Несохранённые изменения/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Остаться в редакторе' }));
    expect(fakeEditor(container)).toBeTruthy();
    clickStep(container, '1 Выбор');
    fireEvent.click(await screen.findByRole('button', { name: 'Выйти без сохранения' }));
    await waitFor(() => expect(fakeEditor(container)).toBeNull());
  });
});

describe('pendingAutoFill: сброс после авто-заполнения и на всех выходах', () => {
  it('onAutoFillDone снимает флаг; повторный вход в редактор не авто-заполняет', async () => {
    seedProgram('Существующая');
    const { container } = render(<ProgramManagerPanelWithProvider />);
    fireEvent.click(container.querySelector('[data-manual-action="new-pl"]') as HTMLElement);
    await waitFor(() => expect(fakeEditor(container)).toBeTruthy());
    expect(container.querySelector('[data-fake-autofill]')!.getAttribute('data-fake-autofill')).toBe('true');

    fireEvent.click(container.querySelector('[data-fake-autofill-done]') as HTMLElement);
    await waitFor(() =>
      expect(container.querySelector('[data-fake-autofill]')!.getAttribute('data-fake-autofill')).toBe('false'),
    );
    // В «Итог» и назад: редактор монтируется заново, флаг не вернулся.
    clickStep(container, '3 Итог');
    await waitFor(() => expect(screen.getByText('💾 Сохранить и завершить')).toBeTruthy());
    fireEvent.click(screen.getByText('← Назад к редактору'));
    await waitFor(() => expect(fakeEditor(container)).toBeTruthy());
    expect(container.querySelector('[data-fake-autofill]')!.getAttribute('data-fake-autofill')).toBe('false');
  });

  it('«✕ К списку без сохр.» сбрасывает pendingAutoFill: следующая программа не авто-заполняется', async () => {
    seedProgram('Существующая');
    const { container } = render(<ProgramManagerPanelWithProvider />);
    fireEvent.click(container.querySelector('[data-manual-action="new-pl"]') as HTMLElement);
    await waitFor(() => expect(fakeEditor(container)).toBeTruthy());
    expect(container.querySelector('[data-fake-autofill]')!.getAttribute('data-fake-autofill')).toBe('true');

    clickStep(container, '3 Итог');
    await waitFor(() => expect(screen.getByText('✕ К списку без сохр.')).toBeTruthy());
    fireEvent.click(screen.getByText('✕ К списку без сохр.'));
    await waitFor(() => expect(container.querySelector('.manual-prog-list')).toBeTruthy());

    fireEvent.click(screen.getByLabelText('Открыть программу'));
    await waitFor(() => expect(fakeEditor(container)).toBeTruthy());
    expect(container.querySelector('[data-fake-autofill]')!.getAttribute('data-fake-autofill')).toBe('false');
  });
});

describe('тост flash(): виден в редакторе и на шаге «Итог»', () => {
  it('ошибка сохранения (сбой записи) показывает role=status toast в обеих ветках', async () => {
    seedProgram('Программа A');
    const realSetItem = localStorage.setItem.bind(localStorage);
    vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === 'he_user_programs') throw new DOMException('quota', 'QuotaExceededError');
      realSetItem(key, value);
    });
    const { container } = render(<ProgramManagerPanelWithProvider />);
    fireEvent.click(screen.getByLabelText('Открыть программу'));
    await waitFor(() => expect(fakeEditor(container)).toBeTruthy());

    fireEvent.click(container.querySelector('[data-fake-save]') as HTMLElement);
    const toastEditor = container.querySelector('[data-manual-toast]') as HTMLElement | null;
    expect(toastEditor, 'тост не виден в редакторе').toBeTruthy();
    expect(toastEditor!.getAttribute('role')).toBe('status');
    expect(toastEditor!.getAttribute('aria-live')).toBe('polite');
    expect(toastEditor!.textContent).toContain('Не сохранено');
    expect(toastEditor!.style.position).toBe('fixed');

    clickStep(container, '3 Итог');
    await waitFor(() => expect(screen.getByText('💾 Сохранить и завершить')).toBeTruthy());
    fireEvent.click(screen.getByText('💾 Сохранить и завершить'));
    const toastFinal = container.querySelector('[data-manual-toast]') as HTMLElement | null;
    expect(toastFinal, 'тост не виден на шаге Итог').toBeTruthy();
    expect(toastFinal!.textContent).toContain('Не сохранено');
    expect(container.querySelectorAll('[data-manual-toast]').length).toBe(1);
  });

  it('новый flash отменяет таймер предыдущего (старый не гасит новый тост)', () => {
    vi.useFakeTimers();
    try {
      seedProgram('Таймер тоста', 0);
      const { container } = render(<ProgramManagerPanelWithProvider />);
      const cloneBtn = () => container.querySelector('button[aria-label="Клонировать программу"]') as HTMLElement;
      fireEvent.click(cloneBtn());
      expect(container.querySelector('[data-manual-toast]')).toBeTruthy();
      act(() => {
        vi.advanceTimersByTime(1500);
      });
      fireEvent.click(cloneBtn());
      expect(container.querySelector('[data-manual-toast]')).toBeTruthy();
      // 2500 мс от первого: старый таймер уже погасил бы тост, если бы не был отменён.
      act(() => {
        vi.advanceTimersByTime(1000);
      });
      expect(container.querySelector('[data-manual-toast]')).toBeTruthy();
      act(() => {
        vi.advanceTimersByTime(1300);
      });
      expect(container.querySelector('[data-manual-toast]')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('числовые поля «Итог»: без клампа на каждом нажатии', () => {
  it('ввод «20» часов и «45» минут проходит посимвольно; blur клампит только невалидное', async () => {
    seedProgram('Программа A');
    const { container } = render(<ProgramManagerPanelWithProvider />);
    fireEvent.click(screen.getByLabelText('Открыть программу'));
    await waitFor(() => expect(fakeEditor(container)).toBeTruthy());
    clickStep(container, '3 Итог');
    await waitFor(() => expect(screen.getByLabelText('Длительность тренировки, минут')).toBeTruthy());

    const hour = screen.getByLabelText('Час начала тренировки') as HTMLInputElement;
    const dur = screen.getByLabelText('Длительность тренировки, минут') as HTMLInputElement;

    fireEvent.change(hour, { target: { value: '2' } });
    fireEvent.change(hour, { target: { value: '20' } });
    expect(hour.value).toBe('20');
    fireEvent.blur(hour);
    expect(hour.value).toBe('20');

    fireEvent.change(dur, { target: { value: '4' } });
    fireEvent.change(dur, { target: { value: '45' } });
    expect(dur.value).toBe('45');
    fireEvent.blur(dur);
    expect(dur.value).toBe('45');

    fireEvent.change(dur, { target: { value: '999' } });
    fireEvent.blur(dur);
    expect(dur.value).toBe('180');
    fireEvent.change(hour, { target: { value: '' } });
    fireEvent.blur(hour);
    expect(hour.value).toBe('20');
  });
});

describe('навигация по шагам: скролл наверх и stepOverride', () => {
  it('смена программы/шага скроллит .tp-cbody наверх; «К параметрам →» передаёт stepOverride', async () => {
    // Пустой заголовок → ошибка NO_TITLE в «Итоге» с кнопкой «К параметрам →».
    const p = seedProgram(' ', 0, (prog) => {
      prog.meta.title = '';
    });
    expect(p.meta.id).toBeTruthy();
    const { container } = render(
      <div className="tp-cbody">
        <ProgramManagerPanelWithProvider />
      </div>,
    );
    const scroller = container.querySelector('.tp-cbody') as HTMLElement;
    const scrollTo = vi.fn();
    (scroller as any).scrollTo = scrollTo;

    scroller.scrollTop = 150;
    fireEvent.click(screen.getByLabelText('Открыть программу'));
    await waitFor(() => expect(fakeEditor(container)).toBeTruthy());
    expect(scrollTo).toHaveBeenCalledWith({ top: 0 });

    scrollTo.mockClear();
    scroller.scrollTop = 90;
    clickStep(container, '3 Итог');
    await waitFor(() => expect(screen.getByText('💾 Сохранить и завершить')).toBeTruthy());
    expect(scrollTo).toHaveBeenCalledWith({ top: 0 });

    const fixButtons = screen.getAllByRole('button', { name: 'К параметрам →' });
    expect(fixButtons.length).toBeGreaterThan(0);
    fireEvent.click(fixButtons[0]);
    await waitFor(() => expect(fakeEditor(container)).toBeTruthy());
    const override = container.querySelector('[data-fake-step-override]')!.getAttribute('data-fake-step-override');
    expect(override).toMatch(/^params:\d+$/);
  });
});

describe('гонка быстрых шаблонов', () => {
  it('хелпер: результат принимается только для последнего запроса', () => {
    const first = 1;
    const latest = 2;
    expect(isLatestQuickTemplateRequest(first, latest)).toBe(false);
    expect(isLatestQuickTemplateRequest(latest, latest)).toBe(true);
  });

  it('во время сборки плитки disabled, двойной тап не запускает две сборки', async () => {
    let resolveBuild!: (p: UserProgram) => void;
    quickBuildMock.mockImplementationOnce(
      () =>
        new Promise<UserProgram>((resolve) => {
          resolveBuild = resolve;
        }),
    );
    const { container } = render(<ProgramManagerPanelWithProvider />);

    fireEvent.click(container.querySelector('[data-quick-tpl="mass3"]') as HTMLElement);
    const mass3 = container.querySelector('[data-quick-tpl="mass3"]') as HTMLButtonElement;
    const mass4 = container.querySelector('[data-quick-tpl="mass4"]') as HTMLButtonElement;
    expect(mass3.disabled).toBe(true);
    expect(mass4.disabled).toBe(true);
    fireEvent.click(mass4);
    expect(quickBuildMock).toHaveBeenCalledTimes(1);

    const built = cloneFromLibrary(getAllPrograms()[1]);
    built.meta.title = 'Собранный шаблон';
    await act(async () => {
      resolveBuild(built);
      await Promise.resolve();
    });
    await waitFor(() => expect(fakeEditor(container)).toBeTruthy());
    expect(container.querySelector('[data-fake-title]')!.textContent).toBe('Собранный шаблон');
  });

  it('поздний результат сборки не перетирает программу, открытую пользователем', async () => {
    seedProgram('Открытая вручную');
    localStorage.setItem('he_manual_quick_collapsed', '0');
    let resolveBuild!: (p: UserProgram) => void;
    quickBuildMock.mockImplementationOnce(
      () =>
        new Promise<UserProgram>((resolve) => {
          resolveBuild = resolve;
        }),
    );
    const { container } = render(<ProgramManagerPanelWithProvider />);
    fireEvent.click(container.querySelector('[data-quick-tpl="mass3"]') as HTMLElement);
    expect(quickBuildMock).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByLabelText('Открыть программу'));
    await waitFor(() => expect(fakeEditor(container)).toBeTruthy());
    expect(container.querySelector('[data-fake-title]')!.textContent).toBe('Открытая вручную');

    const built = cloneFromLibrary(getAllPrograms()[1]);
    built.meta.title = 'Поздний шаблон';
    await act(async () => {
      resolveBuild(built);
      await Promise.resolve();
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
    expect(container.querySelector('[data-fake-title]')!.textContent).toBe('Открытая вручную');
    expect(loadUserPrograms()).toHaveLength(1);
  });
});
