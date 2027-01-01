/**
 * health-body-extras.test.tsx — R-BODY (HS-2, волна 23): B2 3D-боль (ленивая),
 * B4 «Связь с тренировками», B6 «Карта врачу» (данные/HTML/печать), B8 «Нейро и
 * психика» в разделе «Тело и боль» студии «Здоровье».
 *
 * PainZone3D замокан (jsdom без WebGL); printHtmlApk — шпион исхода печати.
 * Проверяем: 2D-карта и прежние блоки на месте, 3D грузится только по кнопке,
 * виджет 7 базовых зон из 95, честные пустые состояния, обновление по storage.
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, within } from '@testing-library/react';

const { printHtmlApkMock } = vi.hoisted(() => ({ printHtmlApkMock: vi.fn() }));

vi.mock('../../../../core/apk-share', () => ({
  printHtmlApk: (...args: unknown[]) => printHtmlApkMock(...args),
}));

vi.mock('../../ProfileScreen_v2/diaries/HealthDiary/PainZone3D', () => ({
  PainZone3D: (props: {
    zones: Record<string, number>;
    height?: number;
    anchors?: Array<{ id: string }>;
    showChips?: boolean;
  }) => (
    <div
      data-testid="pain-zone3d-mock"
      data-zones={JSON.stringify(props.zones)}
      data-height={props.height}
      data-anchors={props.anchors ? props.anchors.length : 0}
      data-show-chips={String(props.showChips)}
    />
  ),
}));

import { StudioHealthBodySection } from '../StudioHealthBodySection';
import { PAIN3D_BASE_ZONES, aggregateZonesForPain3D } from '../StudioHealthPain3D';
import {
  BODY_MAP_PRINT_DISCLAIMER,
  BodyMapPrintSheet,
  buildBodyMapPrintData,
  renderBodyMapPrintHtml,
  renderBodyMapPrintText,
} from '../BodyMapPrintSheet';
import { PAIN_CORRELATION_DISCLAIMER } from '../../../../engines/studios/pain-correlation.engine';
import { HEALTH_NEURO_DISCLAIMER } from '../../../../engines/studios/health-neuro.engine';
import { localIsoDate, shiftIsoDate } from '../../../../core/local-date';
import type { UnifiedHealthEntry } from '../../../../engines/health-diary.engine';

let seq = 0;

interface EntryOver {
  date: string;
  pain?: Partial<NonNullable<UnifiedHealthEntry['pain']>> | null;
  neuro?: UnifiedHealthEntry['neuro'];
  symptoms?: UnifiedHealthEntry['symptoms'];
}

function makeEntry(over: EntryOver): UnifiedHealthEntry {
  seq += 1;
  return {
    id: `e-${seq}`,
    date: over.date,
    pain:
      over.pain === undefined
        ? null
        : over.pain === null
          ? null
          : {
              zones: over.pain.zones ?? {},
              totalScore: over.pain.totalScore ?? 0,
              ...(over.pain.triggers ? { triggers: over.pain.triggers } : {}),
              ...(over.pain.linkedExercise ? { linkedExercise: over.pain.linkedExercise } : {}),
            },
    symptoms: over.symptoms ?? [],
    neuro: over.neuro ?? null,
    acne: null,
    hemato: null,
    createdAt: `${over.date}T10:00:00.000Z`,
    updatedAt: `${over.date}T10:00:00.000Z`,
  };
}

function seedDiary(entries: UnifiedHealthEntry[]): void {
  localStorage.setItem('he_health_diary', JSON.stringify(entries));
}

function makeSession(date: string) {
  return {
    sessionId: `s-${date}`,
    date,
    startTime: '10:00',
    endTime: '11:00',
    durationMin: 60,
    focus: 'test',
    exercises: [],
    totalVolume: 0,
    totalSets: 0,
    totalReps: 0,
    avgIntensity: 0,
    prCount: 0,
    notes: '',
    mesocycleWeek: 1,
  };
}

beforeEach(() => {
  localStorage.clear();
  printHtmlApkMock.mockReset();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('B2 — aggregateZonesForPain3D: 95 зон → 7 базовых (максимум по сторонам/группам)', () => {
  it('7 базовых ключей, маппинг групп и максимум по сторонам', () => {
    expect([...PAIN3D_BASE_ZONES]).toEqual(['shoulders', 'elbows', 'wrists', 'lower_back', 'hips', 'knees', 'ankles']);
    const out = aggregateZonesForPain3D({
      shoulder_l: 2,
      shoulder_r: 8,
      biceps_l: 5,
      elbow_back_r: 4,
      forearm_l: 3,
      wrist_l: 1,
      hand_r: 6,
      fingers_l: 2,
      lower_back: 4,
      sacrum: 7,
      hip_l: 5,
      glute_r: 9,
      pelvis: 2,
      knee_back_l: 6,
      thigh_r: 3,
      hamstring_l: 4,
      ankle_l: 7,
      foot_r: 8,
      calf_l: 2,
      heel_r: 1,
      // области без 3D-якорей — в 7 базовых не проецируются
      head: 9,
      neck: 6,
      chest_l: 5,
      upper_back: 4,
    });
    expect(out).toEqual({
      shoulders: 8,
      elbows: 4,
      wrists: 6,
      lower_back: 7,
      hips: 9,
      knees: 6,
      ankles: 8,
    });
  });

  it('легаси-9 раскладываются (knees 6 → knee_l/knee_r), кламп 0..10, пусто → нули', () => {
    expect(aggregateZonesForPain3D({ knees: 6, shoulders: 3, ankles: 4 })).toEqual({
      shoulders: 3,
      elbows: 0,
      wrists: 0,
      lower_back: 0,
      hips: 0,
      knees: 6,
      ankles: 4,
    });
    expect(aggregateZonesForPain3D({ knee_l: 15, shoulder_l: -4, ankle_l: Number.NaN })).toEqual({
      shoulders: 0,
      elbows: 0,
      wrists: 0,
      lower_back: 0,
      hips: 0,
      knees: 10,
      ankles: 0,
    });
    expect(aggregateZonesForPain3D(null)).toEqual({
      shoulders: 0,
      elbows: 0,
      wrists: 0,
      lower_back: 0,
      hips: 0,
      knees: 0,
      ankles: 0,
    });
  });
});

describe('B2 — 3D-блок в разделе «Тело и боль»', () => {
  it('2D-карта и прежние блоки на месте; 3D скрыт до кнопки «Показать 3D» (aria-expanded)', async () => {
    const today = localIsoDate();
    const y1 = shiftIsoDate(today, -1);
    seedDiary([
      makeEntry({
        date: y1,
        pain: { zones: { knee_l: 7, lower_back: 4, shoulder_l: 2, shoulder_r: 8 }, totalScore: 12 },
      }),
    ]);
    const { container } = render(<StudioHealthBodySection />);

    // Прежний раздел цел: 2D-карта 95 зон, динамика, дневник.
    expect(container.querySelector('.hbm-svg')).toBeTruthy();
    expect(container.textContent).toContain('Карта боли 2D');
    expect(container.textContent).toContain('Динамика зон');
    expect(container.textContent).toContain('Дневник здоровья');
    expect(container.querySelector('#health-body-map-2d')).toBeTruthy();

    // 3D по умолчанию не смонтирован.
    const toggle = screen.getByRole('button', { name: 'Показать 3D' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(container.querySelector('[data-testid="pain-zone3d-mock"]')).toBeNull();
    expect(container.querySelector('.health-pain3d')).toBeNull();
    expect(container.textContent).toContain('3D строится по всем зонам, отмеченным на 2D-карте (93 зоны');
    expect(container.textContent).toContain('все 93 зоны карты тела');

    // Разворот: ленивый компонент грузится с 93 детальными якорями и 95-зонными значениями.
    fireEvent.click(toggle);
    expect(screen.getByRole('button', { name: 'Скрыть 3D' })).toHaveAttribute('aria-expanded', 'true');
    await waitFor(() => expect(container.querySelector('[data-testid="pain-zone3d-mock"]')).toBeTruthy());
    const mock = container.querySelector('[data-testid="pain-zone3d-mock"]') as HTMLElement;
    const zones = JSON.parse(mock.getAttribute('data-zones') || '{}') as Record<string, number>;
    // Передаются 95-зонные значения (детальные id), без легаси-агрегации в 7 базовых ключей.
    expect(zones.knee_l).toBe(7);
    expect(zones.lower_back).toBe(4);
    expect(zones.shoulder_l).toBe(2);
    expect(zones.shoulder_r).toBe(8);
    expect(zones.knee_r ?? 0).toBe(0);
    expect(zones.shoulders).toBeUndefined();
    expect(zones.knees).toBeUndefined();
    // Якоря — все 93 зоны карты; чипы под сценой скрыты (их заменяет 2D-карта раздела).
    expect(mock.getAttribute('data-anchors')).toBe('93');
    expect(mock.getAttribute('data-show-chips')).toBe('false');
    expect(container.querySelector('.health-pain3d')).toBeTruthy();

    // Кнопка внутри 3D «Показать 2D-карту (95 зон)» сворачивает блок и зовёт onShow2D.
    fireEvent.click(screen.getByRole('button', { name: 'Показать 2D-карту (95 зон)' }));
    await waitFor(() => expect(container.querySelector('[data-testid="pain-zone3d-mock"]')).toBeNull());
    expect(screen.getByRole('button', { name: 'Показать 3D' })).toHaveAttribute('aria-expanded', 'false');
  });
});

describe('B4 — «Связь с тренировками»: метрики, таблицы, дисклеймер, storage', () => {
  const today = localIsoDate();
  const d1 = shiftIsoDate(today, -2);
  const d2 = shiftIsoDate(today, -1);
  const BASE_ENTRIES = [
    makeEntry({
      date: d1,
      pain: { zones: { knee_l: 6 }, totalScore: 6, triggers: ['тренировка'], linkedExercise: 'Приседания' },
    }),
    makeEntry({ date: d2, pain: { zones: { knee_l: 2 }, totalScore: 2 } }),
  ];

  it('тренировки vs отдых vs следующий день: метрики, зоны, триггеры, упражнения', () => {
    seedDiary(BASE_ENTRIES);
    localStorage.setItem('he_workout_log_v2', JSON.stringify([makeSession(d1)]));
    const { container } = render(<StudioHealthBodySection />);

    const root = container.querySelector('.health-paincorr') as HTMLElement;
    expect(root).toBeTruthy();
    expect(root.getAttribute('data-window')).toBe('30');
    expect(root.getAttribute('data-training-days')).toBe('1');
    expect(root.getAttribute('data-training-n')).toBe('1');
    expect(root.getAttribute('data-training-avg')).toBe('6');
    expect(root.getAttribute('data-rest-days')).toBe('1');
    expect(root.getAttribute('data-rest-n')).toBe('1');
    expect(root.getAttribute('data-rest-avg')).toBe('2');
    expect(root.getAttribute('data-next-n')).toBe('1');
    expect(root.getAttribute('data-next-avg')).toBe('2');

    expect(container.textContent).toContain('Связь с тренировками');
    expect(screen.getByText(PAIN_CORRELATION_DISCLAIMER)).toBeInTheDocument();
    expect(root.querySelector('[data-metric="training"]')!.textContent).toContain('6');
    expect(root.querySelector('[data-metric="training"]')!.textContent).toContain('/10');
    expect(root.querySelector('[data-metric="rest"]')!.textContent).toContain('2');
    expect(root.querySelector('[data-metric="next"]')!.textContent).toContain('2');

    const zoneTable = screen.getByRole('table', { name: 'Связь боли с тренировками по зонам' });
    const kneeRow = within(zoneTable).getByText('Колено слева').closest('tr') as HTMLElement;
    expect(within(kneeRow).getByText('4/10')).toBeInTheDocument();
    expect(within(kneeRow).getByText('6/10')).toBeInTheDocument();
    expect(within(kneeRow).getByText('2/10')).toBeInTheDocument();

    const triggerTable = screen.getByRole('table', { name: 'Топ триггеров боли в дневнике' });
    const trigRow = within(triggerTable).getByText('тренировка').closest('tr') as HTMLElement;
    expect(within(trigRow).getByText('6/10')).toBeInTheDocument();

    const exerciseTable = screen.getByRole('table', { name: 'Упражнения, связанные с болью в дневнике' });
    const exRow = within(exerciseTable).getByText('Приседания').closest('tr') as HTMLElement;
    expect(within(exRow).getByText('6/10')).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/NaN|undefined|Infinity/);
  });

  it('storage-событие he_workout_log_v2 пересчитывает блок (вторая тренировка → n=2)', async () => {
    seedDiary(BASE_ENTRIES);
    localStorage.setItem('he_workout_log_v2', JSON.stringify([makeSession(d1)]));
    const { container } = render(<StudioHealthBodySection />);
    const root = () => container.querySelector('.health-paincorr') as HTMLElement;
    expect(root().getAttribute('data-training-days')).toBe('1');

    localStorage.setItem('he_workout_log_v2', JSON.stringify([makeSession(d1), makeSession(d2)]));
    fireEvent(window, new StorageEvent('storage', { key: 'he_workout_log_v2' }));
    await waitFor(() => {
      expect(root().getAttribute('data-training-days')).toBe('2');
      expect(root().getAttribute('data-training-n')).toBe('2');
      expect(root().getAttribute('data-training-avg')).toBe('4');
      expect(root().getAttribute('data-rest-n')).toBe('0');
      expect(root().getAttribute('data-rest-avg')).toBe('—');
    });

    // Чужой ключ не ломает блок.
    fireEvent(window, new StorageEvent('storage', { key: 'some-unrelated-key' }));
    expect(root().getAttribute('data-training-days')).toBe('2');
  });

  it('пустой дневник → честное EmptyState и «—» (не нули)', () => {
    const { container } = render(<StudioHealthBodySection />);
    const root = container.querySelector('.health-paincorr') as HTMLElement;
    expect(root.getAttribute('data-training-n')).toBe('0');
    expect(root.getAttribute('data-training-avg')).toBe('—');
    expect(root.getAttribute('data-rest-avg')).toBe('—');
    expect(root.querySelector('[data-metric="training"]')!.textContent).toContain('—');
    expect(screen.getByText('Нет данных о боли для связи с тренировками')).toBeInTheDocument();
    expect(screen.queryByRole('table', { name: 'Связь боли с тренировками по зонам' })).toBeNull();
    expect(screen.getByText(PAIN_CORRELATION_DISCLAIMER)).toBeInTheDocument();
  });
});

describe('B8 — «Нейро и психика»: сводка, симптомы, дисклеймер, storage', () => {
  const today = localIsoDate();
  const y1 = shiftIsoDate(today, -1);

  it('сводка и топ симптомов с русскими подписями; пусто → EmptyState', () => {
    seedDiary([
      makeEntry({ date: y1, neuro: { symptoms: { anxiety: true }, totalScore: 1 } }),
      makeEntry({ date: today, neuro: { symptoms: { anxiety: true, insomnia: true }, totalScore: 2 } }),
    ]);
    const { container } = render(<StudioHealthBodySection />);
    const root = container.querySelector('.health-neuro') as HTMLElement;
    expect(root).toBeTruthy();
    expect(root.getAttribute('data-days')).toBe('2');
    expect(root.getAttribute('data-avg')).toBe('1.5');
    expect(root.getAttribute('data-max')).toBe('2');
    expect(root.getAttribute('data-recent7')).toBe('2');
    expect(root.getAttribute('data-trend')).toBe('nodata');
    expect(container.textContent).toContain('Нейро и психика');
    expect(screen.getByText(HEALTH_NEURO_DISCLAIMER)).toBeInTheDocument();
    expect(root.textContent).toContain('мало данных');

    const table = screen.getByRole('table', { name: 'Топ нейро-симптомов по дневнику' });
    const anxRow = within(table).getByText('Тревожность').closest('tr') as HTMLElement;
    expect(within(anxRow).getByText('2')).toBeInTheDocument();
    expect(within(anxRow).getByText('100%')).toBeInTheDocument();
    const insRow = within(table).getByText('Бессонница').closest('tr') as HTMLElement;
    expect(within(insRow).getByText('1')).toBeInTheDocument();
    expect(within(insRow).getByText('50%')).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/NaN|undefined|Infinity/);
  });

  it('без neuro-записей → EmptyState «Нейро-записей нет», средние «—»', () => {
    seedDiary([makeEntry({ date: today, pain: { zones: { knee_l: 3 }, totalScore: 3 } })]);
    const { container } = render(<StudioHealthBodySection />);
    const root = container.querySelector('.health-neuro') as HTMLElement;
    expect(root.getAttribute('data-days')).toBe('0');
    expect(root.getAttribute('data-avg')).toBe('—');
    expect(root.getAttribute('data-trend')).toBe('nodata');
    expect(root.textContent).toContain('Нейро-записей нет');
    expect(screen.getByText(HEALTH_NEURO_DISCLAIMER)).toBeInTheDocument();
    expect(screen.queryByRole('table', { name: 'Топ нейро-симптомов по дневнику' })).toBeNull();
  });

  it('storage-событие he_health_diary обновляет нейро-сводку и тренд', async () => {
    seedDiary([makeEntry({ date: today, neuro: { symptoms: { anxiety: true }, totalScore: 2 } })]);
    const { container } = render(<StudioHealthBodySection />);
    const root = () => container.querySelector('.health-neuro') as HTMLElement;
    expect(root().getAttribute('data-days')).toBe('1');

    // Реальное «сегодня» и предыдущие 7 дней: recent (1.5) vs prev (1.0) → up.
    const prevA = shiftIsoDate(today, -8);
    const prevB = shiftIsoDate(today, -9);
    const recB = shiftIsoDate(today, -1);
    seedDiary([
      makeEntry({ date: prevB, neuro: { symptoms: {}, totalScore: 1 } }),
      makeEntry({ date: prevA, neuro: { symptoms: {}, totalScore: 1 } }),
      makeEntry({ date: recB, neuro: { symptoms: { anxiety: true }, totalScore: 1 } }),
      makeEntry({ date: today, neuro: { symptoms: { anxiety: true }, totalScore: 2 } }),
    ]);
    fireEvent(window, new StorageEvent('storage', { key: 'he_health_diary' }));
    await waitFor(() => {
      expect(root().getAttribute('data-days')).toBe('4');
      expect(root().getAttribute('data-trend')).toBe('up');
      expect(root().textContent).toContain('растёт');
    });
  });
});

describe('B6 — «Карта врачу»: данные, HTML, текст, печать', () => {
  const NOW = new Date(2026, 0, 15, 12, 0, 0);
  const PRINT_ENTRIES: UnifiedHealthEntry[] = [
    makeEntry({ date: '2025-12-01', pain: { zones: { knee_l: 10 }, totalScore: 10 } }), // вне окна 30 дн.
    makeEntry({ date: '2026-01-10', pain: { zones: { knee_l: 2 }, totalScore: 2 } }),
    makeEntry({ date: '2026-01-11', pain: { zones: { knees: 3 }, totalScore: 3 } }), // легаси → knee_l/knee_r
    makeEntry({
      date: '2026-01-14',
      pain: { zones: { knee_l: 6, lower_back: 4 }, totalScore: 10 },
      neuro: {
        symptoms: { anxiety: true, insomnia: true, '<script>alert(1)</script>': true },
        totalScore: 3,
      },
    }),
    makeEntry({ date: '2026-01-13', neuro: { symptoms: {}, totalScore: 1 } }),
  ];

  it('buildBodyMapPrintData: топ зон за 30 дн., подписи BODY_ZONE_BY_ID, эпизоды, нейро, notes', () => {
    const data = buildBodyMapPrintData(PRINT_ENTRIES, { now: NOW });
    expect(data.generatedAt).toBe(NOW.toISOString());
    expect(data.windowDays).toBe(30);
    expect(data.zones).toEqual([
      { zone: 'lower_back', label: 'Поясница', side: 'c', avgPain: 4, peakPain: 4, days: 1, lastDate: '2026-01-14' },
      { zone: 'knee_l', label: 'Колено слева', side: 'l', avgPain: 3.7, peakPain: 6, days: 3, lastDate: '2026-01-14' },
      { zone: 'knee_r', label: 'Колено справа', side: 'r', avgPain: 3, peakPain: 3, days: 1, lastDate: '2026-01-11' },
    ]);
    expect(data.episodes).toHaveLength(1);
    expect(data.episodes![0]).toMatchObject({
      start: '2026-01-10',
      end: '2026-01-14',
      days: 3,
      peakPain: 6,
      status: 'active',
      statusLabel: 'активный',
    });
    expect(data.episodes![0].zones[0]).toEqual({ label: 'Колено слева', peak: 6 });
    expect(data.neuro).toBeTruthy();
    expect(data.neuro!.daysWithNeuro).toBe(2);
    expect(data.neuro!.avgScore).toBe(2);
    expect(data.neuro!.maxScore).toBe(3);
    expect(data.notes[0]).toBe(BODY_MAP_PRINT_DISCLAIMER);
    expect(data.notes).toContain(HEALTH_NEURO_DISCLAIMER);
  });

  it('окно 7 дней отсекает старые записи; пустой дневник → пустые зоны и notes с дисклеймером', () => {
    const w7 = buildBodyMapPrintData(PRINT_ENTRIES, { now: NOW, days: 7 });
    expect(w7.windowDays).toBe(7);
    // from = 2026-01-09: Jan 10, 11, 14 остаются
    expect(w7.zones.map((z) => z.zone)).toEqual(['lower_back', 'knee_l', 'knee_r']);
    const empty = buildBodyMapPrintData([], { now: NOW });
    expect(empty.zones).toEqual([]);
    expect(empty.episodes).toBeUndefined();
    expect(empty.neuro).toBeUndefined();
    expect(empty.notes).toEqual([
      BODY_MAP_PRINT_DISCLAIMER,
      'Оценки боли 0–10 и симптомы — самоотчёт пользователя; окно наблюдения — последние 30 дн.',
    ]);
  });

  it('renderBodyMapPrintHtml: автономный HTML, экранирование, @media print, дисклеймер', () => {
    const data = buildBodyMapPrintData(PRINT_ENTRIES, { now: NOW });
    const html = renderBodyMapPrintHtml(data);
    expect(html).toContain('<!DOCTYPE html>');
    expect(html).toContain('data-body-map-print="1"');
    expect(html).toContain('Карта боли к врачу');
    expect(html).toContain('Поясница');
    expect(html).toContain('Колено слева');
    expect(html).toContain('Колено справа');
    expect(html).toContain('Эпизоды за 30 дней');
    expect(html).toContain('активный');
    expect(html).toContain('Нейро и психика');
    expect(html).toContain('Тревожность');
    expect(html).toContain('@media print');
    expect(html).toContain('@page');
    expect(html).toContain('prefers-color-scheme:dark');
    expect(html).toContain('@media print and (prefers-color-scheme:dark)');
    expect(html).toContain(BODY_MAP_PRINT_DISCLAIMER);
    // XSS: неизвестный ключ симптома с HTML экранирован и не исполняется
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    // порядок зон — по средней боли
    expect(html.indexOf('Поясница')).toBeLessThan(html.indexOf('Колено слева'));
    expect(html.indexOf('Колено слева')).toBeLessThan(html.indexOf('Колено справа'));

    const emptyHtml = renderBodyMapPrintHtml(buildBodyMapPrintData([], { now: NOW }));
    expect(emptyHtml).toContain('Записей о боли за 30 дн. нет.');
    expect(emptyHtml).toContain(BODY_MAP_PRINT_DISCLAIMER);
  });

  it('renderBodyMapPrintText: текстовый фолбэк без undefined/NaN', () => {
    const data = buildBodyMapPrintData(PRINT_ENTRIES, { now: NOW });
    const text = renderBodyMapPrintText(data);
    expect(text).toContain('КАРТА БОЛИ К ВРАЧУ');
    expect(text).toContain('Поясница (центр): средняя 4/10, пик 4/10');
    expect(text).toContain('Колено слева (слева): средняя 3.7/10, пик 6/10');
    expect(text).toContain('ЭПИЗОДЫ');
    expect(text).toContain('НЕЙРО И ПСИХИКА');
    expect(text).toContain(BODY_MAP_PRINT_DISCLAIMER);
    expect(text).not.toMatch(/undefined|NaN|Infinity/);
    const emptyText = renderBodyMapPrintText(buildBodyMapPrintData([], { now: NOW }));
    expect(emptyText).toContain('— записей о боли нет');
    expect(emptyText).not.toMatch(/undefined|NaN/);
  });

  it('BodyMapPrintSheet: кнопка «Карта врачу (печать)» → printHtmlApk(html, body-map-doctor.html, text) + role=status', async () => {
    const today = localIsoDate();
    seedDiary([makeEntry({ date: shiftIsoDate(today, -1), pain: { zones: { knee_l: 6 }, totalScore: 6 } })]);
    printHtmlApkMock.mockResolvedValue('saved');
    const { container } = render(<StudioHealthBodySection />);

    const sheet = container.querySelector('.health-body-extras-print') as HTMLElement;
    expect(sheet).toBeTruthy();
    expect(sheet.getAttribute('data-zones')).toBe('1'); // seed: только knee_l

    const btn = screen.getByRole('button', { name: 'Карта врачу: печать или сохранение HTML-файла' });
    expect(btn).toHaveTextContent('Карта врачу (печать)');
    fireEvent.click(btn);
    await waitFor(() => expect(printHtmlApkMock).toHaveBeenCalledTimes(1));
    const [htmlArg, fileName, textArg] = printHtmlApkMock.mock.calls[0] as [string, string, string];
    expect(fileName).toBe('body-map-doctor.html');
    expect(htmlArg).toContain('data-body-map-print="1"');
    expect(htmlArg).toContain('Карта боли к врачу');
    expect(htmlArg).toContain('Колено слева');
    expect(htmlArg).toContain('@media print');
    expect(textArg).toContain('КАРТА БОЛИ К ВРАЧУ');
    expect(textArg).toContain('Колено слева');

    const status = screen.getByRole('status');
    expect(status).toHaveAttribute('data-ok', '1');
    expect(status.textContent).toContain('окно печати открыто');

    // Честный отказ: failed → сообщение и data-ok=0.
    printHtmlApkMock.mockResolvedValueOnce('failed');
    fireEvent.click(btn);
    await waitFor(() => expect(screen.getByRole('status')).toHaveAttribute('data-ok', '0'));
    expect(screen.getByRole('status').textContent).toContain('Не удалось открыть печать');
  });

  it('BodyMapPrintSheet отдельно: пустой дневник — кнопка активна, печать с пустой картой', async () => {
    printHtmlApkMock.mockResolvedValue('copied');
    const { container } = render(<BodyMapPrintSheet entries={[]} now={NOW} />);
    const sheet = container.querySelector('.health-body-extras-print') as HTMLElement;
    expect(sheet.getAttribute('data-zones')).toBe('0');
    expect(sheet.textContent).toContain('зон с болью: 0');
    fireEvent.click(screen.getByRole('button', { name: 'Карта врачу: печать или сохранение HTML-файла' }));
    await waitFor(() => expect(printHtmlApkMock).toHaveBeenCalledTimes(1));
    expect(screen.getByRole('status').textContent).toContain('скопирована в буфер');
  });
});

describe('B5 — триггерные точки: ссылка на студию «Суставы» без дублирования', () => {
  it('без колбэка блок на месте, кнопки нет (честная подсказка)', () => {
    const { container } = render(<StudioHealthBodySection />);
    const block = container.querySelector('[data-body-trigger-link="1"]') as HTMLElement;
    expect(block).toBeTruthy();
    expect(container.textContent).toContain('Триггерные точки не дублируются');
    expect(block.textContent).toContain('в студии «Суставы»');
    expect(block.textContent).toContain('Переход в студию «Суставы» доступен из оболочки студии');
    expect(screen.queryByRole('button', { name: 'Открыть студию «Суставы»' })).toBeNull();
  });

  it('с onOpenStudio кнопка ведёт в joints_studio', () => {
    const onOpenStudio = vi.fn();
    render(<StudioHealthBodySection onOpenStudio={onOpenStudio} />);
    fireEvent.click(screen.getByRole('button', { name: 'Открыть студию «Суставы»' }));
    expect(onOpenStudio).toHaveBeenCalledTimes(1);
    expect(onOpenStudio).toHaveBeenCalledWith('joints_studio');
  });
});
