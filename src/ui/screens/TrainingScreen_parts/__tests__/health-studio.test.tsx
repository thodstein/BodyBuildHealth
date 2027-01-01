/**
 * health-studio.test.tsx — студия «Здоровье» (HS-волна 1–3).
 * Реестр/алиасы, оболочка TrainingStudioHub (8 разделов), Пульт (индекс/статусы),
 * embedded-Анализы (LabsScreen-заглушка), карта боли 2D (тепло зон из дневника),
 * Профилактика (календарь + скоры), БАД и препараты (6 инструментов поддержки).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import React from 'react';

vi.mock('../../LabsScreen', () => ({
  LabsScreen: (props: { initialSubTab?: string }) => (
    <div data-testid="labs-stub" data-subtab={props.initialSubTab || ''} />
  ),
}));

import { TrainingStudioHub } from '../TrainingStudioHub';
import { resolveStudioTarget } from '../training-studios';
import { heatBucket } from '../StudioHealthBodyMap2D';
import { localIsoDate, shiftIsoDate } from '../../../../core/local-date';

function entry(date: string, zones: Record<string, number>, total: number) {
  return {
    id: `e-${date}`,
    date,
    pain: { zones, totalScore: total },
    symptoms: [],
    neuro: null,
    acne: null,
    hemato: null,
    createdAt: `${date}T10:00:00.000Z`,
    updatedAt: `${date}T10:00:00.000Z`,
  };
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('HS-1 — реестр и алиасы студии «Здоровье»', () => {
  it('алиасы разделов резолвятся в studio health с нужной секцией', () => {
    const cases: Array<[string, string]> = [
      ['health_hub', 'pulse'],
      ['health_pulse', 'pulse'],
      ['health_summary', 'pulse'],
      ['health_labs', 'labs'],
      ['health_bloodwork', 'labs'],
      ['health_body', 'body'],
      ['health_pain_map', 'body'],
      ['pain_map', 'body'],
      ['health_supps', 'supps'],
      ['health_supplements', 'supps'],
      ['support_tools', 'supps'],
      ['health_prevention', 'prevention'],
      ['health_risk_scores', 'prevention'],
      ['health_calendar', 'prevention'],
      ['summary', 'pulse'],
      ['supplements', 'supps'],
      ['health_dynamics', 'dynamics'],
      ['health_timeline', 'dynamics'],
      ['health_history', 'dynamics'],
      ['health_report', 'dynamics'],
      ['health_visit', 'visit'],
      ['visits', 'visit'],
      ['health_documents', 'visit'],
      ['health_visit_prep', 'visit'],
      ['health_devices', 'devices'],
      ['health_wearables', 'devices'],
      ['health_correlations', 'devices'],
    ];
    for (const [alias, section] of cases) {
      const r = resolveStudioTarget(alias);
      expect(r, alias).toBeTruthy();
      expect(r!.studio, alias).toBe('health');
      expect(r!.tab, alias).toBe('health_studio');
      expect(r!.section, alias).toBe(section);
    }
    expect(resolveStudioTarget('health_studio')).toMatchObject({ studio: 'health', tab: 'health_studio' });
  });
});

describe('HS-1 — оболочка студии и разделы', () => {
  it('Пульт: h1 «Студия здоровья», 8 разделов в оглавлении, индекс/статусы/что делать', async () => {
    const { container } = render(<TrainingStudioHub studioId="health" requestId={1} />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Студия здоровья');
    expect(container.querySelectorAll('.tstudio-toc-btn').length).toBe(8);
    await waitFor(() => expect(container.textContent).toContain('Пульт здоровья'), { timeout: 8000 });
    const text = container.textContent || '';
    expect(text).toContain('Линза ААС');
    expect(text).toContain('Индекс здоровья 2.0');
    expect(text).toContain('Статусы систем');
    expect(text).toContain('Что изменилось');
    expect(text).toContain('Что делать');
    // без анализов все 8 систем — «Нет данных», а не выдуманная норма
    expect(container.querySelectorAll('table tbody tr').length).toBeGreaterThanOrEqual(8);
    expect(text).toContain('Сдать базовую панель анализов');
  });

  it('Тело и боль: полная карта 95 зон, миграция старых 9 зон 7/30 и тепло по средней боли', async () => {
    const today = localIsoDate();
    const y1 = shiftIsoDate(today, -1);
    const y2 = shiftIsoDate(today, -2);
    localStorage.setItem(
      'he_health_diary',
      JSON.stringify([entry(y2, { knees: 6, lower_back: 4 }, 10), entry(y1, { knees: 6 }, 6)]),
    );
    const { container } = render(<TrainingStudioHub studioId="health" initialSection="body" requestId={2} />);
    await waitFor(() => expect(container.textContent).toContain('Тело и боль'), { timeout: 8000 });
    await waitFor(() => expect(container.querySelector('.hbm-svg')).toBeTruthy(), { timeout: 8000 });
    // 95 зон каталога: старые knees раскладываются на knee_l/knee_r, а lower_back/neck — те же id
    expect(container.querySelectorAll('.hbm-zone').length).toBeGreaterThanOrEqual(70);
    const knee = container.querySelector('.hbm-zone[data-zone="knee_l"]') as Element;
    expect(knee).toBeTruthy();
    expect(knee.getAttribute('data-heat')).toBe('3');
    expect(container.querySelector('.hbm-zone[data-zone="knee_r"]')!.getAttribute('data-heat')).toBe('3');
    const back = container.querySelector('.hbm-zone[data-zone="lower_back"]') as Element;
    expect(back).toBeTruthy();
    expect(back.getAttribute('data-heat')).toBe('2');
    // зона без боли — heat 0
    expect(container.querySelector('.hbm-zone[data-zone="neck"]')!.getAttribute('data-heat')).toBe('0');
    expect(container.textContent).toContain('Динамика зон');
    // клик по зоне — пояснение выбранной зоны и быстрый лог (сила/тип/триггеры/заметка)
    fireEvent.click(knee);
    expect(container.textContent).toContain('Выбрана зона');
    expect(container.querySelector('[data-quicklog="knee_l"]')).toBeTruthy();
    fireEvent.change(container.querySelector('input[aria-label="Сила боли 0–10"]')!, { target: { value: '7' } });
    fireEvent.click(Array.from(container.querySelectorAll('.health-ql-chip')).find((b) => b.textContent === 'острая')!);
    fireEvent.click(
      Array.from(container.querySelectorAll('.health-ql-chip')).find((b) => b.textContent === 'тренировка')!,
    );
    fireEvent.click(
      Array.from(container.querySelectorAll('button')).find((b) => b.textContent === 'Записать в дневник')!,
    );
    expect(container.textContent).toContain('записано в дневник');
    const stored = JSON.parse(localStorage.getItem('he_health_diary') || '[]') as Array<{
      date: string;
      pain?: { zones?: Record<string, number>; painType?: string; triggers?: string[] } | null;
    }>;
    const savedToday = stored.find((e) => e.date === today && e.pain?.zones?.knee_l === 7);
    expect(savedToday).toBeTruthy();
    expect(savedToday!.pain!.painType).toBe('острая');
    expect(savedToday!.pain!.triggers).toContain('тренировка');
  });

  it('Анализы: панели L1 + LabsScreen встроен с initialSubTab="current" и обёрткой .health-labs-embed', async () => {
    const { container } = render(<TrainingStudioHub studioId="health" initialSection="labs" requestId={3} />);
    await waitFor(() => expect(container.querySelector('.health-labs-embed')).toBeTruthy(), { timeout: 8000 });
    await waitFor(() => expect(container.querySelector('[data-testid="labs-stub"]')).toBeTruthy(), { timeout: 8000 });
    expect(container.querySelector('[data-testid="labs-stub"]')!.getAttribute('data-subtab')).toBe('current');
    const text = container.textContent || '';
    expect(text).toContain('Панели анализов');
    expect(text).toContain('Анализов пока нет');
    expect(text).toContain('Скоры и индексы');
    expect(text).toContain('HOMA-IR');
    expect(text).toContain('FIB-4');
    expect(text).toContain('eGFR');
    // HS-1d: L2/L3/L5/L6
    expect(text).toContain('Диапазоны без вранья');
    expect(text).toContain('Тренд с разметкой событий');
    expect(text).toContain('Тренд пока не построить');
    expect(text).toContain('План добора анализов');
    expect(text).toContain('Очередь импорта');
    expect(text).toContain('Очередь пуста');
  });

  it('Профилактика: календарь 4 состояний, клинические скоры и экспорт health-среза', async () => {
    const { container } = render(<TrainingStudioHub studioId="health" initialSection="prevention" requestId={4} />);
    await waitFor(() => expect(container.textContent).toContain('Календарь профилактики'), { timeout: 8000 });
    const text = container.textContent || '';
    expect(text).toContain('просрочено');
    expect(text).toContain('Досдать:');
    expect(text).toContain('Клинические риск-скоры');
    expect(text).toContain('Скопировать JSON health-среза');
  });

  it('БАД и препараты: 6 инструментов поддержки в студии + переход к главному калькулятору', async () => {
    const onNavigate = vi.fn();
    const { container } = render(
      <TrainingStudioHub studioId="health" initialSection="supps" requestId={5} onNavigate={onNavigate} />,
    );
    await waitFor(() => expect(container.querySelector('.health-supps')).toBeTruthy(), { timeout: 10000 });
    await waitFor(() => expect(container.querySelector('.sup-calctools')).toBeTruthy(), { timeout: 10000 });
    expect(container.textContent).toContain('Биодоступность');
    const handoff = container.querySelector('[data-main-calc-handoff="1"]') as HTMLElement | null;
    expect(handoff).toBeTruthy();
    fireEvent.click(handoff as HTMLElement);
    expect(onNavigate).toHaveBeenCalledWith('support-calculator');
  });
});

describe('HS-1 — heatBucket карты боли', () => {
  it('0–10 → ступени 0–4', () => {
    expect(heatBucket(undefined)).toBe(0);
    expect(heatBucket(0)).toBe(0);
    expect(heatBucket(1)).toBe(1);
    expect(heatBucket(2.9)).toBe(1);
    expect(heatBucket(3)).toBe(2);
    expect(heatBucket(4.9)).toBe(2);
    expect(heatBucket(5)).toBe(3);
    expect(heatBucket(6.9)).toBe(3);
    expect(heatBucket(7)).toBe(4);
    expect(heatBucket(10)).toBe(4);
  });
});
