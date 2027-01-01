/**
 * health-dynamics.test.tsx — раздел «Динамика» студии «Здоровье» (HS-2, волна 23).
 * D1 таймлайн (события/фильтры/переходы/обновление по storage), D2 сравнение
 * периодов (пресеты/дефолты/свои даты), D3 отчёт (печать/CSV/статус),
 * D4 эпизоды (список/details/статусы/пусто).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import React from 'react';
import { localIsoDate, shiftIsoDate } from '../../../../core/local-date';

vi.mock('../../../../core/apk-share', () => ({
  printHtmlApk: vi.fn(async () => 'saved'),
  saveCsvApk: vi.fn(async () => 'saved'),
}));

import { printHtmlApk, saveCsvApk } from '../../../../core/apk-share';
import { StudioHealthDynamicsSection } from '../StudioHealthDynamicsSection';

const printMock = vi.mocked(printHtmlApk);
const csvMock = vi.mocked(saveCsvApk);

function today(): string {
  return localIsoDate();
}
function day(offset: number): string {
  return shiftIsoDate(today(), offset);
}

function diaryEntry(
  date: string,
  over: {
    zones?: Record<string, number>;
    total?: number;
    symptoms?: Array<{ name: string; severity: number }>;
  } = {},
) {
  return {
    id: `e-${date}`,
    date,
    pain: over.zones || over.total != null ? { zones: over.zones || {}, totalScore: over.total ?? 0 } : null,
    symptoms: (over.symptoms || []).map((s, i) => ({ id: `s-${date}-${i}`, name: s.name, severity: s.severity })),
    neuro: null,
    acne: null,
    hemato: null,
    createdAt: `${date}T10:00:00.000Z`,
    updatedAt: `${date}T10:00:00.000Z`,
  };
}

function rowText(table: HTMLElement, label: string): string {
  const tr = Array.from(table.querySelectorAll('tbody tr')).find((r) => (r.textContent || '').includes(label));
  return tr ? tr.textContent || '' : '';
}

beforeEach(() => {
  localStorage.clear();
  printMock.mockReset();
  csvMock.mockReset();
  printMock.mockResolvedValue('saved');
  csvMock.mockResolvedValue('saved');
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('StudioHealthDynamicsSection — D1 единый таймлайн', () => {
  it('пустое состояние, события из localStorage, фильтры диапазона и вида', () => {
    const first = render(<StudioHealthDynamicsSection />);
    expect(first.container.querySelector('.health-dynamics')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'Динамика' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'D1 · Таймлайн' }).getAttribute('aria-selected')).toBe('true');
    expect(first.container.textContent).toContain('Событий нет');
    cleanup();

    localStorage.setItem(
      'he_health_diary',
      JSON.stringify([
        diaryEntry(day(-1), {
          zones: { knees: 6 },
          total: 6,
          symptoms: [{ name: 'Головная боль', severity: 3 }],
        }),
        diaryEntry(day(-45), { zones: { neck: 3 }, total: 3 }),
      ]),
    );
    localStorage.setItem(
      'he_weight_log',
      JSON.stringify([
        { date: day(-2), weight: 82.5 },
        { date: day(-1), weight: 83.1 },
      ]),
    );
    localStorage.setItem(
      'he_support_diary',
      JSON.stringify([{ date: day(-3), substances: { creatine: { taken: true } } }]),
    );

    const { container } = render(<StudioHealthDynamicsSection />);
    const text = () => container.textContent || '';
    // 30 дней по умолчанию: старый день (-45) вне окна; профилактика агрегирована одним событием
    expect(text()).toContain('Событий:');
    expect(text()).toContain('Вес: 83.1 кг');
    expect(text()).toContain('Боль 6/10');
    expect(text()).toContain('БАД: creatine (старт)');
    expect(text()).toContain('Профилактика: просрочено');
    expect(text()).not.toContain('Шея 3/10');
    expect(container.querySelectorAll('.hdt-event').length).toBe(5);

    // 90 дней — появляется старый день с болью в шее
    fireEvent.click(screen.getByRole('tab', { name: '90 дней' }));
    expect(text()).toContain('Шея 3/10');
    expect(container.querySelectorAll('.hdt-event').length).toBe(6);

    // фильтр вида «Вес» — только точки веса
    fireEvent.click(screen.getByRole('tab', { name: 'Вес' }));
    expect(container.querySelectorAll('.hdt-event').length).toBe(2);
    expect(text()).toContain('Вес: 83.1 кг');
    expect(text()).not.toContain('Боль 6/10');
    expect(text()).not.toContain('БАД: creatine');

    // фильтр «Анализы» без данных — пустое состояние
    fireEvent.click(screen.getByRole('tab', { name: 'Анализы' }));
    expect(text()).toContain('Событий нет');
    expect(container.querySelectorAll('.hdt-event').length).toBe(0);

    // вернуть вид «Все» → снова все события 90-дневного окна
    fireEvent.click(screen.getByRole('tab', { name: 'Все' }));
    expect(container.querySelectorAll('.hdt-event').length).toBe(6);

    // диапазон 7 дней: вес -2/-1, запись -1, БАД -3 и профилактика (сегодня) попадают; старый день -45 — нет
    fireEvent.click(screen.getByRole('tab', { name: '7 дней' }));
    expect(container.querySelectorAll('.hdt-event').length).toBe(5);
    expect(text()).toContain('БАД: creatine (старт)');
    expect(text()).not.toContain('Шея 3/10');
  });

  it('обновляется по storage-событию, переходы onOpenSection работают', async () => {
    localStorage.setItem('he_weight_log', JSON.stringify([{ date: day(-1), weight: 82 }]));
    const onOpenSection = vi.fn();
    const { container } = render(<StudioHealthDynamicsSection onOpenSection={onOpenSection} />);
    expect(container.textContent).toContain('Вес: 82 кг');

    localStorage.setItem(
      'he_weight_log',
      JSON.stringify([
        { date: day(-1), weight: 82 },
        { date: today(), weight: 84 },
      ]),
    );
    window.dispatchEvent(new StorageEvent('storage', { key: 'he_weight_log' }));
    await waitFor(() => expect(container.textContent).toContain('Вес: 84 кг'));

    fireEvent.click(screen.getByRole('button', { name: 'Открыть анализы' }));
    fireEvent.click(screen.getByRole('button', { name: 'Открыть карту боли' }));
    fireEvent.click(screen.getByRole('button', { name: 'Открыть профилактику' }));
    expect(onOpenSection.mock.calls.map((c) => c[0])).toEqual(['labs', 'body', 'prevention']);
  });
});

describe('StudioHealthDynamicsSection — D2 сравнение периодов', () => {
  beforeEach(() => {
    localStorage.setItem(
      'he_health_diary',
      JSON.stringify([
        diaryEntry(day(-3), { zones: { neck: 2 }, total: 2 }),
        diaryEntry(day(-35), { zones: { neck: 8 }, total: 8, symptoms: [{ name: 'Тошнота', severity: 2 }] }),
      ]),
    );
    localStorage.setItem(
      'he_weight_log',
      JSON.stringify([
        { date: day(-45), weight: 82 },
        { date: day(-40), weight: 80 },
        { date: day(-2), weight: 83 },
        { date: day(-1), weight: 85 },
      ]),
    );
    localStorage.setItem(
      'he_wearable_history_v1',
      JSON.stringify([
        { date: day(-40), morningHRV: 50, steps: 6000, sleepHours: 6 },
        { date: day(-1), morningHRV: 65, steps: 9000, sleepHours: 8 },
      ]),
    );
  });

  it('пресет 30 к 30: дельты, направления, вес — без оценки, нет данных — «—»', () => {
    const { container } = render(<StudioHealthDynamicsSection />);
    fireEvent.click(screen.getByRole('tab', { name: 'D2 · Сравнение' }));
    expect(screen.getByRole('tablist', { name: 'Режим сравнения периодов' })).toBeTruthy();
    const table = screen.getByRole('table', { name: 'Сравнение метрик здоровья по двум периодам' });
    const text = container.textContent || '';
    expect(text).toContain(`Период A: ${day(-59)} — ${day(-30)} (30 дн.)`);
    expect(text).toContain(`Период B: ${day(-29)} — ${today()} (30 дн.)`);

    const pain = rowText(table, 'Боль · средняя');
    expect(pain).toContain('8');
    expect(pain).toContain('2');
    expect(pain).toContain('-6');
    expect(pain).toContain('лучше');

    const weight = rowText(table, 'Вес · средний');
    expect(weight).toContain('81');
    expect(weight).toContain('84');
    expect(weight).toContain('+3');
    expect(weight).toContain('без оценки');
    expect(weight).not.toContain('лучше');
    expect(weight).not.toContain('хуже');

    expect(rowText(table, 'Дней с симптомами')).toContain('лучше');
    expect(rowText(table, 'HRV · средний')).toContain('лучше');
    expect(rowText(table, 'Сон · средний')).toContain('лучше');
    expect(rowText(table, 'Шаги · средние')).toContain('лучше');

    const labs = rowText(table, 'Маркеров вне нормы');
    expect(labs).toContain('—');
    expect(labs).toContain('нет данных');
  });

  it('свои даты: 4 поля type=date, пустой период B → «нет данных» и предупреждение', () => {
    const { container } = render(<StudioHealthDynamicsSection />);
    fireEvent.click(screen.getByRole('tab', { name: 'D2 · Сравнение' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Свои даты' }));
    const inputs = Array.from(container.querySelectorAll<HTMLInputElement>('input[type="date"]'));
    expect(inputs.length).toBe(4);
    expect(inputs.map((i) => i.value)).toEqual([day(-59), day(-30), day(-29), today()]);

    const table = screen.getByRole('table', { name: 'Сравнение метрик здоровья по двум периодам' });
    expect(rowText(table, 'Боль · средняя')).toContain('лучше');

    // B → далёкое пустое прошлое: сравнение невозможно
    fireEvent.change(screen.getByLabelText('Период B: с'), { target: { value: '2000-01-01' } });
    fireEvent.change(screen.getByLabelText('Период B: по'), { target: { value: '2000-01-10' } });
    const table2 = screen.getByRole('table', { name: 'Сравнение метрик здоровья по двум периодам' });
    const pain = rowText(table2, 'Боль · средняя');
    expect(pain).toContain('нет данных');
    expect(container.textContent).toContain('Недостаточно данных для сравнения');
  });
});

describe('StudioHealthDynamicsSection — D3 отчёт за период', () => {
  beforeEach(() => {
    localStorage.setItem(
      'he_health_diary',
      JSON.stringify([
        diaryEntry(day(-2), { zones: { knees: 5 }, total: 5, symptoms: [{ name: 'Головная боль', severity: 3 }] }),
        diaryEntry(day(-40), { zones: { neck: 4 }, total: 4 }),
      ]),
    );
    localStorage.setItem('he_weight_log', JSON.stringify([{ date: day(-1), weight: 83 }]));
  });

  it('структура отчёта 30/90, выводы, печать HTML/PDF и CSV с role=status', async () => {
    const { container } = render(<StudioHealthDynamicsSection />);
    fireEvent.click(screen.getByRole('tab', { name: 'D3 · Отчёт' }));
    const text = () => container.textContent || '';
    expect(text()).toContain('D3 · Отчёт за период');
    expect(text()).toContain(`Период: ${day(-29)} — ${today()} · 30 дн.`);
    expect(text()).toContain('Динамика к прошлому периоду');
    expect(text()).toContain('Топ-3 изменения');
    expect(text()).toContain('Анализы вне нормы');
    expect(text()).toContain('Топ зон боли');
    expect(text()).toContain('Профилактика');
    expect(text()).toContain('Выводы и рекомендации');
    const conclusions = screen.getByRole('list', { name: 'Выводы по отчёту за период' });
    const conclusionItems = conclusions.querySelectorAll('li');
    expect(conclusionItems.length).toBeGreaterThanOrEqual(3);
    expect(conclusionItems.length).toBeLessThanOrEqual(5);
    expect(container.textContent).toContain('Колено слева');
    expect(container.textContent).toContain('Симптомы: 1 день с симптомами');

    // CSV за 30 дней
    fireEvent.click(screen.getByRole('button', { name: 'CSV' }));
    await waitFor(() => expect(csvMock).toHaveBeenCalledTimes(1));
    expect(csvMock.mock.calls[0][0]).toBe('health-report-30.csv');
    expect(String(csvMock.mock.calls[0][1])).toContain('секция,id,показатель');
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('CSV отчёта за 30 дн. сохранён.'));

    // Печать/PDF за 30 дней
    fireEvent.click(screen.getByRole('button', { name: 'Печать / PDF' }));
    await waitFor(() => expect(printMock).toHaveBeenCalledTimes(1));
    const [html, filename, fallback] = printMock.mock.calls[0] as [string, string, string];
    expect(filename).toBe('health-report-30.html');
    expect(html).toContain('<!DOCTYPE html>');
    expect(html).toContain('Отчёт «Здоровье» за 30 дн.');
    expect(html).toContain('data-report-section="conclusions"');
    expect(fallback).toContain('Отчёт «Здоровье» за 30 дн.');
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('открыт для печати'));

    // Переключение на 90 дней сбрасывает статус и меняет файлы
    fireEvent.click(screen.getByRole('tab', { name: '90 дней' }));
    expect(screen.queryByRole('status')).toBeNull();
    expect(text()).toContain(`Период: ${day(-89)} — ${today()} · 90 дн.`);
    fireEvent.click(screen.getByRole('button', { name: 'CSV' }));
    await waitFor(() => expect(csvMock).toHaveBeenCalledTimes(2));
    expect(csvMock.mock.calls[1][0]).toBe('health-report-90.csv');
    fireEvent.click(screen.getByRole('button', { name: 'Печать / PDF' }));
    await waitFor(() => expect(printMock).toHaveBeenCalledTimes(2));
    expect(printMock.mock.calls[1][1]).toBe('health-report-90.html');
  });

  it('ошибки/фолбэк экспорта показываются в role=status', async () => {
    csvMock.mockResolvedValueOnce('failed');
    printMock.mockResolvedValueOnce('copied');
    render(<StudioHealthDynamicsSection />);
    fireEvent.click(screen.getByRole('tab', { name: 'D3 · Отчёт' }));
    fireEvent.click(screen.getByRole('button', { name: 'CSV' }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Не удалось сохранить CSV'));
    fireEvent.click(screen.getByRole('button', { name: 'Печать / PDF' }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('текст отчёта скопирован'));
  });
});

describe('StudioHealthDynamicsSection — D4 эпизоды', () => {
  it('эпизоды по дневнику: статусы, счётчик, details с зонами и симптомами', () => {
    localStorage.setItem(
      'he_health_diary',
      JSON.stringify([
        diaryEntry(day(-42), { zones: { neck: 6 }, total: 6 }),
        diaryEntry(day(-40), { zones: { neck: 4 }, total: 4 }),
        diaryEntry(day(-20), { symptoms: [{ name: 'Слабость', severity: 2 }] }),
        diaryEntry(day(-10), { zones: { knees: 5 }, total: 5 }),
        diaryEntry(day(-1), {
          zones: { knees: 7 },
          total: 7,
          symptoms: [{ name: 'Головная боль', severity: 3 }],
        }),
      ]),
    );
    const { container } = render(<StudioHealthDynamicsSection />);
    fireEvent.click(screen.getByRole('tab', { name: 'D4 · Эпизоды' }));
    const text = container.textContent || '';
    expect(text).toContain('Всего эпизодов: 4');
    expect(text).toContain('активных: 1');
    expect(text).toContain('недавних: 2');
    expect(text).toContain('завершённых: 1');
    expect(container.querySelectorAll('.hdt-episode').length).toBe(4);
    expect(container.querySelectorAll('.hdt-episode details').length).toBe(4);
    expect(container.querySelectorAll('.hdt-episode[data-status="active"]').length).toBe(1);
    expect(container.querySelectorAll('.hdt-episode[data-status="recent"]').length).toBe(2);
    expect(container.querySelectorAll('.hdt-episode[data-status="resolved"]').length).toBe(1);

    const active = container.querySelector('.hdt-episode[data-status="active"]') as HTMLElement;
    expect(active.textContent).toContain('активный');
    expect(active.textContent).toContain('пик 7/10');
    expect(active.textContent).toContain('Колено слева');
    expect(active.textContent).toContain('Зоны:');
    expect(active.textContent).toContain('Симптомы:');
    expect(active.textContent).toContain('Головная боль');
  });

  it('пустой дневник → пустое состояние и нулевой счётчик', () => {
    const { container } = render(<StudioHealthDynamicsSection />);
    fireEvent.click(screen.getByRole('tab', { name: 'D4 · Эпизоды' }));
    const text = container.textContent || '';
    expect(text).toContain('Всего эпизодов: 0');
    expect(text).toContain('Эпизодов нет');
    expect(container.querySelectorAll('.hdt-episode').length).toBe(0);
  });
});
