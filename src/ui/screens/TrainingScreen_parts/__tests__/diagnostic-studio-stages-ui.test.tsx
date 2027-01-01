import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { emptySnapshot, type DiagDirectionSnapshot } from '../diagnostic-studio-stages';
import { DIAG_CASES_KEY, loadDiagCases } from '../diagnostic-studio-case';

vi.mock('../BBDiagnosticsHub', async () => {
  const R = await import('react');
  return {
    BBDiagnosticsHub: ({ initialTab }: { initialTab?: string }) =>
      R.createElement('div', { 'data-testid': 'stub-bb', 'data-initial-tab': initialTab ?? '' }, 'BB stub'),
  };
});
vi.mock('../DiagnosticsHub', async () => {
  const R = await import('react');
  return {
    DiagnosticsHub: () => R.createElement('div', { 'data-testid': 'stub-movement' }, 'Movement stub'),
  };
});
vi.mock('../WLDiagnosticsHub', async () => {
  const R = await import('react');
  return {
    WLDiagnosticsHub: ({ initialTab }: { initialTab?: string }) =>
      R.createElement('div', { 'data-testid': 'stub-wl', 'data-initial-tab': initialTab ?? '' }, 'WL stub'),
  };
});
vi.mock('../StrongmanDiagnosticsHub', async () => {
  const R = await import('react');
  return {
    StrongmanDiagnosticsHub: () => R.createElement('div', { 'data-testid': 'stub-strongman' }, 'SM stub'),
  };
});
vi.mock('../ArmDiagnosticsHub', async () => {
  const R = await import('react');
  return {
    ArmDiagnosticsHub: () => R.createElement('div', { 'data-testid': 'stub-arm' }, 'Arm stub'),
  };
});
vi.mock('../ArmliftingDiagnosticsHub', async () => {
  const R = await import('react');
  return {
    ArmliftingDiagnosticsHub: () => R.createElement('div', { 'data-testid': 'stub-armlift' }, 'Armlift stub'),
  };
});

const { loadSnap } = vi.hoisted(() => ({ loadSnap: vi.fn() }));
vi.mock('../diagnostic-studio-adapters', () => ({ loadDirectionSnapshot: loadSnap }));

import { DiagnosticStudioHub } from '../DiagnosticStudioHub';

const bbSnapshot = (): DiagDirectionSnapshot => ({
  ...emptySnapshot('bb', new Date('2026-12-28T11:00:00.000Z')),
  facts: [
    {
      id: 'weak:chest',
      kind: 'test',
      label: 'Слабая зона: Грудь',
      value: 'отмечена',
      sourceRef: 'he_bb_diagnostics_hub_v1',
    },
    { id: 'ohs', kind: 'test', label: 'OHS', value: '4/6', numeric: 4, unit: 'из 6' },
  ],
  gaps: [{ id: 'plan', label: 'План ББ не найден', tab: 'weak' }],
  hypotheses: [
    {
      id: 'cause:chest',
      label: 'Грудь: Не хватает объёма — объём ниже MEV',
      confidence: 'medium',
      supporting: ['объём 6 сетов/нед'],
      contradicting: ['мало данных дневника'],
      causeRef: 'bb:volume',
    },
  ],
  corrections: [
    {
      id: 'corr:chest:incline_db',
      priority: 1,
      title: 'Грудь · Жим гантелей на наклонной',
      goal: 'Добрать объём груди',
      dose: '3×10 @ RIR 2',
      cue: 'Локти под 45°',
      why: 'движок: volume',
      regression: '2×10',
      progression: '4×10',
      targetTab: 'weak',
      exerciseId: 'incline_db',
      sourceRef: 'bb-correction-rank.engine.ts',
    },
  ],
  exercises: [
    {
      id: 'ex:chest:incline_db',
      title: 'Жим гантелей на наклонной',
      target: 'грудь',
      dosage: '3×10',
      cue: 'Локти под 45°',
    },
  ],
  technique: {
    error: 'Локти разведены',
    cue: 'Локти ближе к корпусу',
    drill: 'Жим с паузой',
    recheck: 'Видео через 2 недели',
  },
  dynamics: {
    series: [
      {
        id: 'ohs',
        label: 'OHS-скрининг',
        unit: 'из 6',
        points: [
          { at: '2026-12-01', value: 3 },
          { at: '2026-12-28', value: 4 },
        ],
      },
    ],
    deltas: [{ id: 'ohs', label: 'OHS-тренд', text: 'Δ +1/6 за 2 замеров', tone: 'ok' }],
    retests: [{ id: 'screening', label: 'Скрининг', tab: 'screening', hint: 'Повтори OHS и односторонние' }],
  },
  evidenceIds: ['acsm-preparticipation-2015', 'nasm-ces'],
});

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* noop */
  }
  loadSnap.mockReset();
});
afterEach(() => {
  cleanup();
  try {
    localStorage.clear();
  } catch {
    /* noop */
  }
});

describe('Студия диагностики: рельс этапов, панель этапа и кейсы', () => {
  it('рельс этапов виден в направлении; клик открывает панель «Причина» и переключает вкладку хаба', async () => {
    loadSnap.mockResolvedValue(bbSnapshot());
    const { container } = render(<DiagnosticStudioHub initialMode="bb" />);
    await screen.findByTestId('stub-bb');

    const rail = container.querySelector('[data-diag-rail="bb"]');
    expect(rail).toBeTruthy();
    expect(container.querySelectorAll('[data-diag-rail-stage]')).toHaveLength(6);
    expect(container.querySelector('[data-diag-stage-panel]')).toBeNull();
    // без этапа хаб открыт на дефолтной вкладке
    expect(screen.getByTestId('stub-bb').getAttribute('data-initial-tab')).toBe('');

    fireEvent.click(container.querySelector('[data-diag-rail-stage="cause"]') as Element);
    await waitFor(() => {
      expect(container.querySelector('[data-diag-stage-panel="cause"]')).toBeTruthy();
    });
    expect(screen.getByTestId('stub-bb').getAttribute('data-initial-tab')).toBe('weak');
    expect(container.querySelector('[data-diag-rail-stage="cause"]')?.getAttribute('aria-pressed')).toBe('true');

    await waitFor(() => expect(container.querySelector('[data-diag-hyp="cause:chest"]')).toBeTruthy());
    const hyp = container.querySelector('[data-diag-hyp="cause:chest"]')?.textContent ?? '';
    expect(hyp).toContain('Не хватает объёма');
    expect(hyp).toContain('уверенность: средняя');
    expect(hyp).toContain('объём 6 сетов/нед');
    expect(container.querySelector('[data-diag-stage-body="cause"]')?.textContent).toContain('Гипотеза — не диагноз');
    // «Объяснение словами» — пересказ фактов без сети (свёрнуто по умолчанию)
    const explain = container.querySelector('[data-diag-explain="1"]') as HTMLDetailsElement;
    expect(explain).toBeTruthy();
    expect(explain.open).toBe(false);
    expect(explain.textContent).toContain('Объяснение словами');
    expect(explain.textContent).toContain('Не диагноз');

    // повторный клик по активному этапу скрывает панель и снимает маппинг вкладки
    fireEvent.click(container.querySelector('[data-diag-rail-stage="cause"]') as Element);
    await waitFor(() => expect(container.querySelector('[data-diag-stage-panel]')).toBeNull());
    expect(screen.getByTestId('stub-bb').getAttribute('data-initial-tab')).toBe('');

    // aria-live сообщает о смене раздела/этапа
    const live = container.querySelector('[data-diag-live="1"]') as HTMLElement;
    expect(live.getAttribute('aria-live')).toBe('polite');
    expect(live.textContent).toContain('Бодибилдинг');
  });

  it('кнопка «Обновить» перезапрашивает снимок этапа', async () => {
    loadSnap.mockResolvedValue(bbSnapshot());
    const { container } = render(<DiagnosticStudioHub initialMode="bb" initialStage="cause" />);
    await waitFor(() => expect(container.querySelector('[data-diag-hyp="cause:chest"]')).toBeTruthy());
    const callsBefore = loadSnap.mock.calls.length;
    fireEvent.click(container.querySelector('[data-diag-stage-action="refresh"]') as Element);
    await waitFor(() => expect(loadSnap.mock.calls.length).toBeGreaterThan(callsBefore));
  });

  it('панель «Диагностика» показывает факты, пробелы и кнопку «Заполнить в хабе»', async () => {
    loadSnap.mockResolvedValue(bbSnapshot());
    const { container } = render(<DiagnosticStudioHub initialMode="bb" initialStage="diagnose" />);
    await waitFor(() => expect(container.querySelector('[data-diag-fact="ohs"]')).toBeTruthy());
    expect(container.querySelector('[data-diag-fact="ohs"]')?.textContent).toContain('4/6');
    expect(container.querySelector('[data-diag-gap="plan"]')?.textContent).toContain('План ББ не найден');
    expect(container.querySelector('[data-diag-gap-action="plan"]')).toBeTruthy();
    expect(container.querySelector('[data-diag-evidence]')).toBeTruthy();
  });

  it('панель «Коррекция»: карточка с дозой, deep-link в лабораторию и вкладку хаба', async () => {
    loadSnap.mockResolvedValue(bbSnapshot());
    const events: string[] = [];
    const onOpen = (ev: Event) => {
      const d = (ev as CustomEvent).detail;
      events.push(typeof d === 'string' ? d : d?.tab);
    };
    window.addEventListener('training-open-tab', onOpen);
    const { container } = render(<DiagnosticStudioHub initialMode="bb" initialStage="correct" />);
    await waitFor(() => expect(container.querySelector('[data-diag-corr="corr:chest:incline_db"]')).toBeTruthy());
    const card = container.querySelector('[data-diag-corr="corr:chest:incline_db"]') as HTMLElement;
    expect(card.textContent).toContain('P1');
    expect(card.textContent).toContain('3×10 @ RIR 2');
    expect(card.textContent).toContain('Регрессия: 2×10');

    fireEvent.click(card.querySelector('[data-diag-corr-action="lab"]') as Element);
    expect(JSON.parse(localStorage.getItem('he_exercise_lab_v1') as string).selectedId).toBe('incline_db');
    expect(events).toContain('exercise_lab');

    fireEvent.click(container.querySelector('[data-diag-rail-stage="exercise"]') as Element);
    await waitFor(() => expect(container.querySelector('[data-diag-ex-action="biomech"]')).toBeTruthy());
    fireEvent.click(container.querySelector('[data-diag-ex-action="biomech"]') as Element);
    expect(events).toContain('biomechanics_lab');
    window.removeEventListener('training-open-tab', onOpen);
  });

  it('панель «Техника» и «Динамика»: сценарий из 4 шагов, серия, дельта и повторный тест', async () => {
    loadSnap.mockResolvedValue(bbSnapshot());
    const opened: string[] = [];
    const onOpen = (ev: Event) => {
      const d = (ev as CustomEvent).detail;
      opened.push(typeof d === 'string' ? d : d?.tab);
    };
    window.addEventListener('training-open-tab', onOpen);
    const { container } = render(<DiagnosticStudioHub initialMode="bb" initialStage="technique" />);
    await waitFor(() => expect(container.querySelector('[data-diag-tech="1"]')).toBeTruthy());
    expect(container.querySelectorAll('.dg-tech-step')).toHaveLength(4);
    expect(container.querySelector('.dg-stage-panel')).toBeTruthy();
    expect(container.querySelector('.dg-rail')).toBeTruthy();
    expect(container.querySelector('[data-diag-tech="1"]')?.textContent).toContain('Локти разведены');
    // CV-помощник — существующая видео-лаборатория через deep-link, не диагноз
    fireEvent.click(container.querySelector('[data-diag-tech-action="video"]') as Element);
    expect(opened).toContain('video_lab_hub');
    window.removeEventListener('training-open-tab', onOpen);

    fireEvent.click(container.querySelector('[data-diag-rail-stage="retest"]') as Element);
    await waitFor(() => expect(container.querySelector('[data-diag-stage-panel="retest"]')).toBeTruthy());
    await waitFor(() => expect(container.querySelector('[data-diag-delta="ohs"]')).toBeTruthy());
    expect(container.querySelector('[data-diag-delta="ohs"]')?.textContent).toContain('Δ +1/6');
    expect(container.querySelector('[data-diag-series="ohs"]')?.textContent).toContain('OHS-скрининг');
    expect(container.querySelector('[data-diag-retest="screening"]')).toBeTruthy();
  });

  it('пустой снимок — честные пустые состояния без выдуманных гипотез', async () => {
    loadSnap.mockResolvedValue(emptySnapshot('wl', new Date('2026-12-28T11:00:00.000Z')));
    const { container } = render(<DiagnosticStudioHub initialMode="wl" initialStage="cause" />);
    await waitFor(() => expect(container.querySelector('[data-diag-stage-empty]')).toBeTruthy());
    expect(container.querySelectorAll('[data-diag-hyp]')).toHaveLength(0);
    expect(container.querySelector('[data-diag-stage-body="cause"]')?.textContent).toContain('Данных недостаточно');
  });

  it('ошибка загрузки адаптера показывается честным сообщением', async () => {
    loadSnap.mockRejectedValue(new Error('boom'));
    const { container } = render(<DiagnosticStudioHub initialMode="wl" initialStage="cause" />);
    await waitFor(() => expect(container.querySelector('[data-diag-stage-error="1"]')).toBeTruthy());
    expect(container.querySelector('[data-diag-stage-error="1"]')?.textContent).toContain('Не удалось собрать сводку');
  });

  it('«Создать кейс из данных»: снимок переносится в кейс, вкладка «Кейсы» показывает его и ретест планируется', async () => {
    loadSnap.mockResolvedValue(bbSnapshot());
    const { container } = render(<DiagnosticStudioHub initialMode="bb" initialStage="correct" />);
    await waitFor(() => expect(container.querySelector('[data-diag-stage-action="to-case"]')).toBeTruthy());
    const btn = container.querySelector('[data-diag-stage-action="to-case"]') as HTMLButtonElement;
    expect(btn.textContent).toContain('Создать кейс из данных');
    await waitFor(() => expect(btn.disabled).toBe(false));
    fireEvent.click(btn);

    await waitFor(() => expect(loadDiagCases()).toHaveLength(1));
    const cases = loadDiagCases();
    expect(cases[0].direction).toBe('bb');
    expect(cases[0].facts.map((f) => f.id)).toEqual(['weak:chest', 'ohs']);
    expect(cases[0].hypotheses[0].label).toContain('Не хватает объёма');
    expect(cases[0].corrections[0].dose).toBe('3×10 @ RIR 2');
    await waitFor(() =>
      expect(container.querySelector('[data-diag-stage-action="to-case"]')?.textContent).toContain('Обновить кейс'),
    );

    // переход на вкладку «Кейсы» и карточка кейса
    fireEvent.click(container.querySelector('[data-diag-tab="cases"]') as Element);
    await waitFor(() => expect(container.querySelector('[data-diag-cases="list"]')).toBeTruthy());
    expect(container.querySelector('[data-case-item]')?.textContent).toContain('Бодибилдинг');
    fireEvent.click(container.querySelector('[data-case-action="open"]') as Element);
    await waitFor(() => expect(container.querySelector('[data-diag-cases="detail"]')).toBeTruthy());
    expect(container.querySelector('[data-case-section="cause"]')?.textContent).toContain('Не хватает объёма');

    // планируем ретест
    fireEvent.change(container.querySelector('[data-case-input="retest-fact"]') as Element, {
      target: { value: 'OHS' },
    });
    fireEvent.change(container.querySelector('[data-case-input="retest-due"]') as Element, {
      target: { value: '2027-01-15' },
    });
    fireEvent.change(container.querySelector('[data-case-input="retest-cond"]') as Element, {
      target: { value: 'утро' },
    });
    fireEvent.click(container.querySelector('[data-case-action="retest-add"]') as Element);
    await waitFor(() => expect(container.querySelector('[data-case-retest]')).toBeTruthy());
    expect(loadDiagCases()[0].retests[0]).toMatchObject({ factId: 'OHS', dueAt: '2027-01-15', conditions: 'утро' });

    // в jsdom локальные уведомления недоступны — «Напомнить» честно сообщает об этом
    fireEvent.click(container.querySelector('[data-case-action="remind"]') as Element);
    await waitFor(() => expect(container.querySelector('[data-case-msg]')?.textContent).toContain('недоступны'));

    // отмечаем выполненным и сохраняем дельту
    fireEvent.click(container.querySelector('[data-case-action="retest-done"]') as Element);
    await waitFor(() => expect(container.querySelector('[data-case-retest]')?.getAttribute('data-done')).toBe('1'));
    fireEvent.change(container.querySelector('[data-case-input="delta"]') as Element, { target: { value: '1.5' } });
    fireEvent.click(container.querySelector('[data-case-action="retest-delta"]') as Element);
    await waitFor(() => expect(loadDiagCases()[0].retests[0].delta).toBe(1.5));
    expect(loadDiagCases()[0].retests[0].doneAt).toBeTruthy();

    // «Собрать из текущих данных» в карточке кейса обновляет кейс снимком адаптера
    const beforeFacts = loadDiagCases()[0].facts.length;
    fireEvent.click(container.querySelector('[data-case-action="collect"]') as Element);
    await waitFor(() => expect(container.querySelector('[data-case-msg]')?.textContent).toContain('обновлён'));
    expect(loadDiagCases()[0].facts.length).toBe(beforeFacts);
  });

  it('кейс: создание с нуля, удаление в два шага, импорт/экспорт JSON без сети', async () => {
    const { container } = render(<DiagnosticStudioHub initialMode="cases" />);
    await waitFor(() => expect(container.querySelector('[data-diag-cases="list"]')).toBeTruthy());
    expect(container.querySelector('[data-diag-cases-empty]')).toBeTruthy();

    fireEvent.click(container.querySelector('[data-case-dir="wl"]') as Element);
    fireEvent.click(container.querySelector('[data-case-action="create"]') as Element);
    await waitFor(() => expect(container.querySelector('[data-diag-cases="detail"]')).toBeTruthy());
    expect(loadDiagCases()[0].direction).toBe('wl');

    // назад к списку — кейс в списке
    fireEvent.click(container.querySelector('[data-case-action="back"]') as Element);
    await waitFor(() => expect(container.querySelector('[data-case-item]')).toBeTruthy());

    // удаление в два шага
    fireEvent.click(container.querySelector('[data-case-action="delete"]') as Element);
    expect(container.querySelector('[data-case-action="delete-yes"]')).toBeTruthy();
    fireEvent.click(container.querySelector('[data-case-action="delete-no"]') as Element);
    expect(loadDiagCases()).toHaveLength(1);
    fireEvent.click(container.querySelector('[data-case-action="delete"]') as Element);
    fireEvent.click(container.querySelector('[data-case-action="delete-yes"]') as Element);
    await waitFor(() => expect(loadDiagCases()).toHaveLength(0));
    expect(localStorage.getItem(DIAG_CASES_KEY)).toBeTruthy();

    // импорт: битый JSON — честная ошибка; валидный JSON — кейс добавлен
    fireEvent.change(container.querySelector('[data-case-input="import"]') as Element, {
      target: { value: '{broken' },
    });
    fireEvent.click(container.querySelector('[data-case-action="import"]') as Element);
    await waitFor(() => expect(container.querySelector('[data-case-msg]')?.textContent).toContain('некорректный JSON'));

    const imported = {
      schema: 'bodybuildhealth.diagcase.v1',
      case: {
        id: 'case_import_1',
        direction: 'armlift',
        createdAt: '2026-12-28T10:00:00.000Z',
        updatedAt: '2026-12-28T10:00:00.000Z',
        status: 'active',
        redFlags: [],
        facts: [],
        hypotheses: [],
        corrections: [],
        exercises: [],
        retests: [],
      },
    };
    fireEvent.change(container.querySelector('[data-case-input="import"]') as Element, {
      target: { value: JSON.stringify(imported) },
    });
    fireEvent.click(container.querySelector('[data-case-action="import"]') as Element);
    await waitFor(() => expect(loadDiagCases()).toHaveLength(1));
    expect(loadDiagCases()[0].id).toBe('case_import_1');
    await waitFor(() => expect(container.querySelector('[data-case-item]')?.textContent).toContain('Армлифтинг'));
  });
});
