/**
 * health-hub.test.tsx — модель показаний и экран-хаб «Здоровье» (волна UI-W1).
 *
 * Проверяет: пустые состояния без выдуманных нулей, чтение живых ключей
 * localStorage (анализы/риски/фарма/БАДы), битый JSON и чужие форматы,
 * RU/EN-локализацию, клики по всем 4 карточкам-сегментам, data-tab/data-badge
 * и отсутствие записи в localStorage при чтении.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { setLocale } from '../../data/interactions-labels';
import { HEALTH_HUB_KEYS, readHealthHubReadings } from '../health-hub-model';
import { HealthHub } from '../HealthHub';

const SEGMENTS = ['labs', 'risks', 'pharma', 'support'] as const;

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  setLocale('ru');
});

describe('readHealthHubReadings — пустые состояния', () => {
  it('пустой localStorage (RU): все показания empty, без выдуманных нулей', () => {
    const r = readHealthHubReadings('ru');
    expect(r.labs).toEqual({
      value: 'Пока нет записей',
      hint: 'Импортируйте бланк или внесите вручную',
      empty: true,
    });
    expect(r.risks).toEqual({
      value: 'Оценка не рассчитана',
      hint: 'PREVENT · SCORE2 · FIB-4',
      empty: true,
    });
    expect(r.pharma).toEqual({
      value: 'Курс не заведён',
      hint: 'Каталог, PK/PD, дозировки',
      empty: true,
    });
    expect(r.support).toEqual({
      value: 'Стек не собран',
      hint: 'Стек, синергии, расчёты',
      empty: true,
    });
    expect(r.labsBadge).toBe('');
    expect(r.supportBadge).toBe('');
    for (const key of SEGMENTS) {
      expect(r[key].empty, key).toBe(true);
      expect(r[key].value, key).not.toMatch(/\d/);
      expect(r[key].tone, key).toBeUndefined();
    }
  });

  it('пустой localStorage (EN): английские пустые состояния', () => {
    const r = readHealthHubReadings('en');
    expect(r.labs).toEqual({
      value: 'No entries yet',
      hint: 'Import a lab report or add results manually',
      empty: true,
    });
    expect(r.risks).toEqual({ value: 'Not calculated yet', hint: 'PREVENT · SCORE2 · FIB-4', empty: true });
    expect(r.pharma).toEqual({ value: 'No course yet', hint: 'Catalog, PK/PD, dosages', empty: true });
    expect(r.support).toEqual({ value: 'No stack yet', hint: 'Stack, synergy, tools', empty: true });
  });

  it('чтение не пишет в localStorage', () => {
    localStorage.setItem(
      HEALTH_HUB_KEYS.labs,
      JSON.stringify([{ date: '2026-03-14', markers: [], totalMarkers: 12, abnormalCount: 2 }]),
    );
    localStorage.setItem(HEALTH_HUB_KEYS.drugWarnings, JSON.stringify({ highCount: 2 }));
    localStorage.setItem(HEALTH_HUB_KEYS.supportPlan, JSON.stringify(['vitamin_d']));
    const beforeLength = localStorage.length;
    const labsRaw = localStorage.getItem(HEALTH_HUB_KEYS.labs);
    const warningsRaw = localStorage.getItem(HEALTH_HUB_KEYS.drugWarnings);
    const planRaw = localStorage.getItem(HEALTH_HUB_KEYS.supportPlan);
    readHealthHubReadings('ru');
    readHealthHubReadings('en');
    expect(localStorage.length).toBe(beforeLength);
    expect(localStorage.getItem(HEALTH_HUB_KEYS.labs)).toBe(labsRaw);
    expect(localStorage.getItem(HEALTH_HUB_KEYS.drugWarnings)).toBe(warningsRaw);
    expect(localStorage.getItem(HEALTH_HUB_KEYS.supportPlan)).toBe(planRaw);
  });
});

describe('readHealthHubReadings — живые данные', () => {
  it('анализы: последняя по дате запись he_lab_diary (total/abnormal + дата)', () => {
    localStorage.setItem(
      HEALTH_HUB_KEYS.labs,
      JSON.stringify([
        { date: '2025-12-01', markers: [], totalMarkers: 5, abnormalCount: 1 },
        { date: '2026-03-14', markers: [], totalMarkers: 12, abnormalCount: 2 },
        { date: '2026-01-10', markers: [], totalMarkers: 8, abnormalCount: 0 },
      ]),
    );
    const r = readHealthHubReadings('ru');
    expect(r.labs).toEqual({
      value: '12 маркеров · 2 вне нормы · 14.03.2026',
      hint: 'Панели, тренды, скоры',
      empty: false,
      tone: 'warn',
    });
    expect(r.labsBadge).toBe('2');
  });

  it('анализы: без totalMarkers/abnormalCount — счёт по markers и inRange', () => {
    localStorage.setItem(
      HEALTH_HUB_KEYS.labs,
      JSON.stringify([
        {
          date: '2026-01-02',
          markers: [
            { code: 'ALT', inRange: true },
            { code: 'AST', inRange: false },
            { code: 'CRP', inRange: false },
          ],
        },
      ]),
    );
    const r = readHealthHubReadings('ru');
    expect(r.labs.value).toBe('3 маркера · 2 вне нормы · 02.01.2026');
    expect(r.labs.tone).toBe('warn');
    expect(r.labsBadge).toBe('2');
  });

  it('анализы: все в норме — tone ok и пустой бейдж', () => {
    localStorage.setItem(
      HEALTH_HUB_KEYS.labs,
      JSON.stringify([{ date: '2026-01-02', markers: [{ inRange: true }], totalMarkers: 1, abnormalCount: 0 }]),
    );
    const r = readHealthHubReadings('ru');
    expect(r.labs.value).toBe('1 маркер · 0 вне нормы · 02.01.2026');
    expect(r.labs.tone).toBe('ok');
    expect(r.labs.empty).toBe(false);
    expect(r.labsBadge).toBe('');
  });

  it('анализы (EN): формат показания', () => {
    localStorage.setItem(
      HEALTH_HUB_KEYS.labs,
      JSON.stringify([{ date: '2026-01-05', markers: [], totalMarkers: 7, abnormalCount: 1 }]),
    );
    const r = readHealthHubReadings('en');
    expect(r.labs).toEqual({
      value: '7 markers · 1 out of range · 05.01.2026',
      hint: 'Panels, trends, scores',
      empty: false,
      tone: 'warn',
    });
  });

  it('риски: последняя точка risk_history и пороги тона', () => {
    localStorage.setItem(
      HEALTH_HUB_KEYS.riskHistory,
      JSON.stringify([
        { date: '2026-03-01', overallRaw: 40, overallNet: 32 },
        { date: '2026-03-14', overallRaw: 70, overallNet: 58 },
        { date: 'bad', overallRaw: 1, overallNet: 99 },
      ]),
    );
    const r = readHealthHubReadings('ru');
    expect(r.risks).toEqual({
      value: 'Общий риск 58% · 14.03.2026',
      hint: 'PREVENT · SCORE2 · FIB-4',
      empty: false,
      tone: 'warn',
    });

    localStorage.setItem(
      HEALTH_HUB_KEYS.riskHistory,
      JSON.stringify([{ date: '2026-03-14', overallRaw: 80, overallNet: 72 }]),
    );
    // Шкала risk-colors (low <25, moderate <50, high <75, very_high ≥75): 72 — ещё внимание.
    expect(readHealthHubReadings('ru').risks.tone).toBe('warn');
    localStorage.setItem(
      HEALTH_HUB_KEYS.riskHistory,
      JSON.stringify([{ date: '2026-03-14', overallRaw: 85, overallNet: 75 }]),
    );
    expect(readHealthHubReadings('ru').risks.tone).toBe('danger');
    localStorage.setItem(
      HEALTH_HUB_KEYS.riskHistory,
      JSON.stringify([{ date: '2026-03-14', overallRaw: 20, overallNet: 20 }]),
    );
    expect(readHealthHubReadings('ru').risks.tone).toBe('ok');
  });

  it('риски: фолбэк he_risk_report_current, когда истории нет (EN)', () => {
    localStorage.setItem(
      HEALTH_HUB_KEYS.riskReport,
      JSON.stringify({ date: '2026-02-20', overallRaw: 12, overallNet: 29 }),
    );
    const r = readHealthHubReadings('en');
    expect(r.risks).toEqual({
      value: 'Overall risk 29% · 20.02.2026',
      hint: 'PREVENT · SCORE2 · FIB-4',
      empty: false,
      // Шкала risk-colors: 29 — умеренный риск (≥25) → внимание.
      tone: 'warn',
    });
  });

  it('фарма: зеркало курса из he_profile_v2 (settings.pharma.currentSubstances)', () => {
    localStorage.setItem(
      HEALTH_HUB_KEYS.profile,
      JSON.stringify({
        settings: {
          pharma: {
            currentSubstances: [
              { id: 'testosterone', doseMg: 250 },
              { id: 'nandrolone', doseMg: 100 },
            ],
          },
        },
      }),
    );
    const r = readHealthHubReadings('ru');
    expect(r.pharma).toEqual({
      value: '2 вещества в курсе',
      hint: 'Каталог, PK/PD, дозировки',
      empty: false,
      tone: 'info',
    });
  });

  it('фарма: legacy-плоский формат pharma.currentSubstances и один препарат', () => {
    localStorage.setItem(
      HEALTH_HUB_KEYS.profile,
      JSON.stringify({ pharma: { currentSubstances: [{ name: 'Тестостерон' }] } }),
    );
    const r = readHealthHubReadings('ru');
    expect(r.pharma.value).toBe('1 вещество в курсе');
    expect(r.pharma.empty).toBe(false);
  });

  it('фарма: пустой список курса — пустое состояние', () => {
    localStorage.setItem(HEALTH_HUB_KEYS.profile, JSON.stringify({ settings: { pharma: { currentSubstances: [] } } }));
    expect(readHealthHubReadings('ru').pharma.empty).toBe(true);
  });

  it('БАДы: стек из he_support_plan_result (уникальные) + бейдж he_drug_warnings.highCount', () => {
    localStorage.setItem(HEALTH_HUB_KEYS.supportPlan, JSON.stringify(['vitamin_d', 'magnesium', 'vitamin_d']));
    localStorage.setItem(
      HEALTH_HUB_KEYS.drugWarnings,
      JSON.stringify({ date: '2026-09-06', count: 5, highCount: 3, warnings: [] }),
    );
    const r = readHealthHubReadings('ru');
    expect(r.support).toEqual({
      value: '2 позиции в стеке · 3 взаимодействия высокого риска',
      hint: 'Стек, синергии, расчёты',
      empty: false,
      tone: 'danger',
    });
    expect(r.supportBadge).toBe('3');
  });

  it('БАДы: фолбэк he_general_plan и склонения для одного элемента', () => {
    localStorage.setItem(HEALTH_HUB_KEYS.supportPlan, '[]');
    localStorage.setItem(HEALTH_HUB_KEYS.supportGeneral, JSON.stringify(['zinc']));
    localStorage.setItem(HEALTH_HUB_KEYS.drugWarnings, JSON.stringify({ highCount: 1 }));
    const r = readHealthHubReadings('ru');
    expect(r.support.value).toBe('1 позиция в стеке · 1 взаимодействие высокого риска');
    expect(r.supportBadge).toBe('1');
  });

  it('БАДы: только предупреждения без стека — не пусто, тон danger', () => {
    localStorage.setItem(HEALTH_HUB_KEYS.drugWarnings, JSON.stringify({ highCount: 2 }));
    const r = readHealthHubReadings('ru');
    expect(r.support.empty).toBe(false);
    expect(r.support.value).toBe('2 взаимодействия высокого риска');
    expect(r.support.tone).toBe('danger');
    expect(r.supportBadge).toBe('2');
  });

  it('БАДы: только стек — info и пустой бейдж', () => {
    localStorage.setItem(HEALTH_HUB_KEYS.supportPlan, JSON.stringify(['a', 'b']));
    const r = readHealthHubReadings('ru');
    expect(r.support).toEqual({
      value: '2 позиции в стеке',
      hint: 'Стек, синергии, расчёты',
      empty: false,
      tone: 'info',
    });
    expect(r.supportBadge).toBe('');
  });

  it('БАДы (EN): тексты и кап бейджа 99+', () => {
    localStorage.setItem(HEALTH_HUB_KEYS.supportPlan, JSON.stringify(['a']));
    localStorage.setItem(HEALTH_HUB_KEYS.drugWarnings, JSON.stringify({ highCount: 150 }));
    const r = readHealthHubReadings('en');
    expect(r.support.value).toBe('1 item in stack · 150 high-risk interactions');
    expect(r.supportBadge).toBe('99+');
  });
});

describe('readHealthHubReadings — устойчивость к битым данным', () => {
  it('битый JSON во всех ключах → пустые состояния без исключения', () => {
    localStorage.setItem(HEALTH_HUB_KEYS.labs, '{not json');
    localStorage.setItem(HEALTH_HUB_KEYS.riskHistory, '{{{');
    localStorage.setItem(HEALTH_HUB_KEYS.riskReport, 'not-json');
    localStorage.setItem(HEALTH_HUB_KEYS.profile, '{"settings":');
    localStorage.setItem(HEALTH_HUB_KEYS.supportPlan, 'oops');
    localStorage.setItem(HEALTH_HUB_KEYS.supportGeneral, '[1,2');
    localStorage.setItem(HEALTH_HUB_KEYS.drugWarnings, '%%%');
    const readings = readHealthHubReadings('ru');
    for (const key of SEGMENTS) {
      expect(readings[key].empty, key).toBe(true);
    }
    expect(readings.labsBadge).toBe('');
    expect(readings.supportBadge).toBe('');
  });

  it('чужие/неполные форматы → пустые состояния, без «0 маркеров»', () => {
    localStorage.setItem(HEALTH_HUB_KEYS.labs, JSON.stringify({ entries: [] }));
    localStorage.setItem(
      HEALTH_HUB_KEYS.riskHistory,
      JSON.stringify([
        { date: 'bad', overallNet: 10 },
        { date: '2026-01-01', overallNet: 'x' },
      ]),
    );
    localStorage.setItem(
      HEALTH_HUB_KEYS.profile,
      JSON.stringify({ settings: { pharma: { currentSubstances: [{}, '  ', 42] } } }),
    );
    localStorage.setItem(HEALTH_HUB_KEYS.supportPlan, JSON.stringify([1, null, '  ']));
    localStorage.setItem(HEALTH_HUB_KEYS.supportGeneral, JSON.stringify({ subs: ['a'] }));
    localStorage.setItem(HEALTH_HUB_KEYS.drugWarnings, JSON.stringify({ highCount: '3' }));
    const readings = readHealthHubReadings('ru');
    for (const key of SEGMENTS) {
      expect(readings[key].empty, key).toBe(true);
      expect(readings[key].value, key).not.toMatch(/\d/);
    }
  });

  it('анализы: запись без маркеров (0) не превращается в «0 маркеров»', () => {
    localStorage.setItem(
      HEALTH_HUB_KEYS.labs,
      JSON.stringify([{ date: '2026-01-01', markers: [], totalMarkers: 0, abnormalCount: 0 }]),
    );
    const r = readHealthHubReadings('ru');
    expect(r.labs.empty).toBe(true);
    expect(r.labs.value).toBe('Пока нет записей');
  });
});

describe('HealthHub — экран', () => {
  it('рендер (RU): h1 «Здоровье», 4 карточки-кнопки [data-tab] в data-screen="health"', () => {
    const { container } = render(<HealthHub onOpen={vi.fn()} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Здоровье' })).toBeInTheDocument();
    const root = container.querySelector('[data-screen="health"]');
    expect(root).not.toBeNull();
    expect(root?.tagName).toBe('SECTION');
    expect(root?.className).toContain('screen');
    expect(root?.className).toContain('lx-hub');
    expect(container.textContent).toContain('Анализы, риски, фарма и БАДы — в одном хабе');

    const group = screen.getByRole('group', { name: 'Разделы здоровья' });
    expect(group.className).toContain('lx-hub-grid');

    const cards = Array.from(root!.querySelectorAll<HTMLButtonElement>('[data-tab]'));
    expect(cards.map((c) => c.getAttribute('data-tab'))).toEqual(['labs', 'risks', 'pharma', 'support']);
    for (const card of cards) {
      expect(card.tagName).toBe('BUTTON');
      expect(card.getAttribute('type')).toBe('button');
      expect(card.getAttribute('aria-current')).toBeNull();
      expect(card.getAttribute('data-badge')).toBe('');
    }

    // Пустые состояния честные, без выдуманных нулей.
    expect(screen.getByTestId('health-hub-labs').textContent).toContain('Пока нет записей');
    expect(screen.getByTestId('health-hub-risks').textContent).toContain('Оценка не рассчитана');
    expect(screen.getByTestId('health-hub-pharma').textContent).toContain('Курс не заведён');
    expect(screen.getByTestId('health-hub-support').textContent).toContain('Стек не собран');
    expect(container.querySelector('.lx-hub__note')?.textContent).toContain('labs/risks/pharma/support');
  });

  it('клик по каждой из 4 карточек вызывает onOpen с её tab', () => {
    const onOpen = vi.fn();
    render(<HealthHub onOpen={onOpen} />);
    for (const tab of SEGMENTS) {
      fireEvent.click(screen.getByTestId(`health-hub-${tab}`));
    }
    expect(onOpen.mock.calls.map((c) => c[0])).toEqual([...SEGMENTS]);
    expect(onOpen).toHaveBeenCalledTimes(4);
  });

  it('живые данные из localStorage отображаются в карточках; бейджи — у Анализов (вне нормы) и БАДов', () => {
    localStorage.setItem(
      HEALTH_HUB_KEYS.labs,
      JSON.stringify([{ date: '2026-03-14', markers: [], totalMarkers: 12, abnormalCount: 2 }]),
    );
    localStorage.setItem(
      HEALTH_HUB_KEYS.riskHistory,
      JSON.stringify([{ date: '2026-03-14', overallRaw: 70, overallNet: 52 }]),
    );
    localStorage.setItem(
      HEALTH_HUB_KEYS.profile,
      JSON.stringify({ settings: { pharma: { currentSubstances: [{ id: 'testosterone', name: 'Тестостерон' }] } } }),
    );
    localStorage.setItem(HEALTH_HUB_KEYS.supportPlan, JSON.stringify(['vitamin_d', 'magnesium']));
    localStorage.setItem(HEALTH_HUB_KEYS.drugWarnings, JSON.stringify({ count: 4, highCount: 3, warnings: [] }));

    render(<HealthHub onOpen={vi.fn()} />);
    expect(screen.getByTestId('health-hub-labs').textContent).toContain('12 маркеров · 2 вне нормы · 14.03.2026');
    expect(screen.getByTestId('health-hub-risks').textContent).toContain('Общий риск 52% · 14.03.2026');
    expect(screen.getByTestId('health-hub-pharma').textContent).toContain('1 вещество в курсе');
    expect(screen.getByTestId('health-hub-support').textContent).toContain(
      '2 позиции в стеке · 3 взаимодействия высокого риска',
    );
    expect(screen.getByTestId('health-hub-support').getAttribute('data-badge')).toBe('3');
    expect(screen.getByTestId('health-hub-labs').getAttribute('data-badge')).toBe('2');
    for (const tab of ['risks', 'pharma'] as const) {
      expect(screen.getByTestId(`health-hub-${tab}`).getAttribute('data-badge')).toBe('');
    }
  });

  it('EN-локаль: заголовок «Health», карточки и пустые состояния на английском', () => {
    setLocale('en');
    const { container } = render(<HealthHub onOpen={vi.fn()} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Health' })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Health sections' })).toBeInTheDocument();
    expect(screen.getByTestId('health-hub-labs').textContent).toContain('Labs');
    expect(screen.getByTestId('health-hub-risks').textContent).toContain('Risks');
    expect(screen.getByTestId('health-hub-pharma').textContent).toContain('Pharma');
    expect(screen.getByTestId('health-hub-support').textContent).toContain('Supplements');
    expect(screen.getByTestId('health-hub-labs').textContent).toContain('No entries yet');
    expect(screen.getByTestId('health-hub-risks').textContent).toContain('Not calculated yet');
    expect(screen.getByTestId('health-hub-pharma').textContent).toContain('No course yet');
    expect(screen.getByTestId('health-hub-support').textContent).toContain('No stack yet');
    expect(screen.getByTestId('health-hub-support').textContent).toContain('Stack, synergy, tools');
    expect(container.querySelector('.lx-hub__note')?.textContent).toContain('direct links');
    expect(container.textContent).not.toContain('Пока нет записей');
  });

  it('смена локали на лету перерисовывает заголовок', () => {
    render(<HealthHub onOpen={vi.fn()} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Здоровье' })).toBeInTheDocument();
    act(() => {
      setLocale('en');
    });
    expect(screen.getByRole('heading', { level: 1, name: 'Health' })).toBeInTheDocument();
  });
});
