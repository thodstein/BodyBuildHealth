/**
 * profile-en-w30-weight.test.tsx — EN-локализация дневника веса и замеров (волна 30):
 *  • WeightDiary: шапка/меню/вкладки/кнопки/подсказки/пустые состояния/тосты/aria/даты;
 *  • единицы: metric → kg/cm, imperial → lb/in, канон кг/см и конвертация wave26 целы;
 *  • подкомпоненты принимают locale?: Locale (RU-дефолт байт-в-байт, EN — английские подписи).
 */
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WeightDiary } from '../diaries/WeightDiary/WeightDiary';
import { OverlayChart, ChartLegend } from '../diaries/WeightDiary/WeightChart';
import { BodyRecompVelocity } from '../diaries/WeightDiary/BodyRecompVelocity';
import { FfmiBmiTrend } from '../diaries/WeightDiary/FfmiBmiTrend';
import { PhaseInsights } from '../diaries/WeightDiary/PhaseInsights';
import { PhotoTimeline } from '../diaries/WeightDiary/PhotoTimeline';
import { RecompScatter } from '../diaries/WeightDiary/RecompScatter';
import { WeeklyHistogramImproved } from '../diaries/WeightDiary/WeeklyHistogramImproved';
import { WaistHeightRatio } from '../diaries/WeightDiary/WaistHeightRatio';
import { BodyDiagram } from '../diaries/WeightDiary/BodyDiagram';
import { MeasurementRatios } from '../diaries/WeightDiary/MeasurementRatios';
import { CompletenessIndicator } from '../diaries/WeightDiary/CompletenessIndicator';
import { WeightDiaryVisuals } from '../diaries/WeightDiary/WeightDiary.visuals';
import { setLocale } from '../../../../data/interactions-labels';
import { _resetProfileModuleStateForTests } from '../../../../core/profile-manager';
import { activateHomeSpace, _resetDataSpaceCache } from '../../../../core/data-space';
import { memoryStore } from '../../../../engines/weight-photo-store';
import { toastStore, type Toast } from '../../../../core/toast';
import { todayIso } from '../diary-helpers';

const noop = () => {};
const CYRILLIC = /[\u0400-\u04FF]/;

function seedProfile(preferredUnits: 'metric' | 'imperial' = 'metric') {
  localStorage.setItem(
    'he_profile_v2',
    JSON.stringify({
      name: 'Test',
      id: 't1',
      role: 'user',
      settings: {
        personal: { age: 30, sex: 'male', height: 180, weight: 80, bodyFat: 15 },
        training: {},
        pharma: {},
        health: {},
        nutrition: {},
        lifestyle: {},
        system: { preferredUnits },
        goals: { targetWeight: 75 },
        labs: { summary: [] },
        symptoms: { recent: [] },
      },
    }),
  );
  _resetProfileModuleStateForTests();
}

function seedLog() {
  localStorage.setItem('he_diary_goals', JSON.stringify({ weightKg: 75, sleepHours: 8, systolicTarget: 120 }));
  localStorage.setItem(
    'he_weight_log',
    JSON.stringify([
      {
        date: '2026-09-01',
        weight: 80,
        bodyFat: 15,
        muscleMass: 36,
        waistCm: 82,
        chestCm: 100,
        hipCm: 95,
        notes: 'morning',
        timeOfDay: 'morning',
      },
      {
        date: '2026-09-08',
        weight: 79.4,
        bodyFat: 14.6,
        muscleMass: 36.2,
        waistCm: 81,
        chestCm: 100,
        hipCm: 94,
        notes: 'after gym',
        timeOfDay: 'evening',
      },
    ]),
  );
}

const toasts: Toast[] = [];
let stopToasts: (() => void) | null = null;

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  memoryStore.clear();
  _resetDataSpaceCache();
  activateHomeSpace();
  _resetDataSpaceCache();
  _resetProfileModuleStateForTests();
  setLocale('ru');
  window.confirm = vi.fn(() => true);
  // AnimatedCounter мутирует textContent React-ноды; в jsdom это ломает
  // последующий ре-рендер (NotFoundError). В тестах анимация не нужна.
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => {});
  toasts.length = 0;
  stopToasts = toastStore.subscribe((t) => toasts.push(t));
});

afterEach(() => {
  stopToasts?.();
  stopToasts = null;
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  setLocale('ru');
  localStorage.clear();
  activateHomeSpace();
  _resetDataSpaceCache();
  _resetProfileModuleStateForTests();
});

const renderDiary = () =>
  render(
    <WeightDiary
      open
      onClose={noop}
      goals={{ sleepHours: 8, weightKg: 75, systolicTarget: 120 }}
      onDataChange={noop}
      diaryKey="weight"
    />,
  );

describe('WeightDiary — RU-дефолт остаётся байт-в-байт', () => {
  it('без setLocale: русские заголовки, ISO-дата в таблице, кг и подписи', async () => {
    seedProfile('metric');
    seedLog();
    const { container } = renderDiary();

    await waitFor(() => expect(document.querySelector('td[data-label="Дата"]')?.textContent).toContain('2026-09-08'));
    expect(screen.getByRole('dialog', { name: 'Дневник веса и замеров' })).toBeTruthy();
    expect(container.textContent).toContain('Вес и замеры');
    expect(container.textContent).toContain('Журнал');
    expect(container.textContent).toContain('Состав тела');
    expect(container.textContent).toContain('Цель 75.0 кг');
    expect(screen.getByLabelText('Целевой вес')).toBeTruthy();
    expect((screen.getByLabelText('Быстрый ввод веса') as HTMLInputElement).placeholder).toBe('Вес, кг');
    expect(screen.getByRole('radio', { name: 'кг' }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByRole('button', { name: '+ Записать' })).toBeTruthy();
    expect(document.querySelector('td[data-label="Вес"]')?.textContent).toContain('79.4');
  });
});

describe('WeightDiary — EN-локаль', () => {
  it('metric: английские заголовки/кнопки/меню/таблица/подсказки/даты, без кириллицы в UI', async () => {
    seedProfile('metric');
    seedLog();
    act(() => setLocale('en'));
    const { container } = renderDiary();

    await waitFor(() => expect(document.querySelector('td[data-label="Date"]')?.textContent).toContain('09/08/2026'));
    expect(screen.getByRole('dialog', { name: 'Weight and measurement diary' })).toBeTruthy();
    const text = container.textContent || '';
    expect(text).toContain('Weight & measurements');
    expect(text).toContain('Current weight');
    expect(text).toContain('Goal 75.0 kg');
    expect(text).toContain('Body composition');
    expect(text).toContain('Journal');
    expect(text).toContain('Entries: 2');
    expect(text).toContain('Chart');
    expect(text).toContain('MA 7d');
    expect(text).toContain('🌅 Morning vs 🌙 Evening');
    expect(text).toContain('Body composition');
    expect(text).toMatch(/kg\/wk/);

    expect(screen.getByRole('button', { name: 'All' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '7d' })).toBeTruthy();
    expect((screen.getByPlaceholderText('Search') as HTMLInputElement).value).toBe('');
    expect(screen.getByLabelText('Search by date and fields')).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'kg' }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByLabelText('Target weight')).toBeTruthy();
    const quick = screen.getByLabelText('Quick weight entry') as HTMLInputElement;
    expect(quick.placeholder).toBe('Weight, kg');
    expect(screen.getByRole('button', { name: '+ Log' })).toBeTruthy();
    expect(screen.getByRole('radio', { name: '🌅 Morning' }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByRole('radio', { name: '🌙 Evening' })).toBeTruthy();

    // Таблица: локализованные заголовки/подписи ячеек.
    const table = container.querySelector('.wd-table-wrap') as HTMLElement;
    expect(within(table).getByRole('button', { name: /Date/ })).toBeTruthy();
    expect(table.querySelector('td[data-label="Weight"]')?.textContent).toContain('79.4');
    expect(table.querySelector('td[data-label="Waist"]')?.textContent).toContain('81');
    expect(table.querySelector('td[data-label="Note"]')?.textContent).toContain('after gym');
    expect(table.querySelector('td[data-label="Time"]')?.textContent).toContain('🌙 Evening');
    expect(table.querySelector('td[data-label="Actions"]')?.textContent).toContain('Edit');
    expect(table.querySelector('td[data-label="Actions"]')?.textContent).toContain('Delete');

    // Кнопки редактирования/сохранения — EN.
    fireEvent.click(screen.getAllByRole('button', { name: 'Edit' })[0]);
    expect(screen.getByRole('button', { name: 'Save' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeTruthy();
    expect(screen.getByLabelText('Entry date')).toBeTruthy();
    expect(screen.getByLabelText('Note')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    // Меню экспорта: EN-подписи (в т.ч. честные HTML/PDF-формулировки).
    fireEvent.click(screen.getByRole('button', { name: '••• More' }));
    expect(screen.getByRole('menuitem', { name: '📤 Import CSV' })).toBeTruthy();
    expect(screen.getByRole('menuitem', { name: '🖨 Print / HTML (PDF via print)' })).toBeTruthy();
    expect(screen.getByRole('menuitem', { name: '📄 HTML: all diaries (PDF via print)' })).toBeTruthy();
    expect(screen.getByRole('menuitem', { name: '🖼 Reset photos' })).toBeTruthy();
    expect(screen.getByRole('menuitem', { name: '📋 From profile' })).toBeTruthy();
    expect(screen.getByRole('menuitem', { name: '💾 To profile' })).toBeTruthy();
    expect(screen.getByRole('menuitem', { name: '🗑 Clear diary' })).toBeTruthy();
    // Архив пуст — EN пустое состояние.
    fireEvent.click(screen.getByRole('menuitem', { name: '🗄 Archive' }));
    expect(screen.getByText('Archive is empty — entries older than 365 days appear here')).toBeTruthy();

    expect(text).not.toMatch(CYRILLIC);
  });

  it('EN: пустой дневник — английское пустое состояние', async () => {
    seedProfile('metric');
    act(() => setLocale('en'));
    renderDiary();
    await waitFor(() => expect(screen.getByText('No weight entries yet')).toBeTruthy());
    expect(screen.getByText('Add your first entry via “+ Add” or quick entry below')).toBeTruthy();
    expect(screen.getByRole('button', { name: '+ Add entry' })).toBeTruthy();
  });

  it('EN: app-style подтверждение очистки дневника — английские строки', async () => {
    seedProfile('metric');
    seedLog();
    act(() => setLocale('en'));
    renderDiary();
    await waitFor(() => expect(document.querySelector('td[data-label="Date"]')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: '••• More' }));
    fireEvent.click(screen.getByRole('menuitem', { name: '🗑 Clear diary' }));
    const dialog = await screen.findByRole('dialog', { name: /Clear diary/ });
    expect(within(dialog).getByText(/All weight and measurement entries will be deleted/)).toBeTruthy();
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Clear' }));
    await waitFor(() => expect(toasts.some((t) => t.message === '🗑 Diary cleared')).toBe(true));
  });

  it('imperial: lb/in, конвертация wave26 цела, канон кг/см при сохранении', async () => {
    seedProfile('imperial');
    seedLog();
    act(() => setLocale('en'));
    const { container } = renderDiary();

    await waitFor(() => expect(document.querySelector('td[data-label="Date"]')?.textContent).toContain('09/08/2026'));
    const weightCell = () => document.querySelector('td[data-label="Weight"]')?.textContent || '';
    expect(weightCell()).toContain('175.0');
    const goalInput = screen.getByLabelText('Target weight') as HTMLInputElement;
    await waitFor(() => expect(goalInput.value).toBe('165.3'));
    expect((screen.getByLabelText('Quick weight entry') as HTMLInputElement).placeholder).toBe('Weight, lb');
    expect(screen.getByRole('radio', { name: 'lb' }).getAttribute('aria-checked')).toBe('true');
    const text = container.textContent || '';
    expect(text).toMatch(/lb\/wk/);
    expect(text).not.toContain('кг');
    expect(text).not.toContain('дюйм');
    expect(text).not.toContain('см');
    expect(text).toContain('Body diagram');
    // EN-единицы длины: in в WHtR/схеме тела (81 см → 31.9 in).
    expect(text).toContain('31.9 in');

    // Быстрый ввод: 180.8 lb → канон 82 кг (конверсия один раз).
    const quick = screen.getByLabelText('Quick weight entry') as HTMLInputElement;
    fireEvent.change(quick, { target: { value: '180.8' } });
    expect((screen.getByRole('button', { name: '+ Log' }) as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: '+ Log' }));
    await waitFor(() => {
      const log = JSON.parse(localStorage.getItem('he_weight_log') || '[]');
      expect(log.find((e: any) => e.date === todayIso()).weight).toBe(82);
    });
    await waitFor(() => expect(toasts.some((t) => t.message === '✅ Weight logged (morning)')).toBe(true));

    // Цель в lb (154.3 lb → 70 кг) сохраняется в канон кг.
    fireEvent.focus(goalInput);
    fireEvent.change(goalInput, { target: { value: '154.3' } });
    fireEvent.blur(goalInput);
    await waitFor(() => {
      expect(JSON.parse(localStorage.getItem('he_diary_goals') || '{}').weightKg).toBe(70);
    });
  });
});

describe('Подкомпоненты WeightDiary — locale prop (RU-дефолт и EN)', () => {
  const rows = [
    {
      date: '2026-09-01',
      weight: 80,
      bodyFat: 15,
      muscleMass: 36,
      waistCm: 82,
      photos: ['data:image/png;base64,AAAA'],
    },
    { date: '2026-09-08', weight: 79.4, bodyFat: 16, muscleMass: 36.4, waistCm: 81, photos: [] },
  ] as any[];
  const points = [
    { x: 80, y: 15, size: 4, date: '2026-09-01', weight: 80, bf: 15, muscle: 36, color: '#22c55e' },
    { x: 79.4, y: 16, size: 4, date: '2026-09-08', weight: 79.4, bf: 16, muscle: 36.4, color: '#3b82f6' },
  ];

  it('OverlayChart/ChartLegend: RU по умолчанию, EN-подписи и пустое состояние', () => {
    const series = [
      {
        field: 'weight',
        color: '#22c55e',
        points: [
          { date: '2026-09-01', value: 80 },
          { date: '2026-09-08', value: 79.4 },
        ],
      },
    ];
    const ru = render(
      <>
        <OverlayChart series={series} target={75} />
        <ChartLegend series={series} />
      </>,
    );
    expect(ru.container.textContent).toContain('цель 75');
    expect(ru.container.textContent).toContain('Вес');
    ru.unmount();

    const en = render(
      <>
        <OverlayChart series={series} target={75} locale="en" />
        <ChartLegend series={series} locale="en" />
        <OverlayChart series={[]} locale="en" />
      </>,
    );
    expect(en.container.textContent).toContain('goal 75');
    expect(en.container.textContent).toContain('Weight');
    expect(en.container.textContent).toContain('Not enough data for the chart.');
    expect(en.container.querySelector('svg[role="img"]')?.getAttribute('aria-label')).toBe(
      'Weight and measurement chart',
    );
    expect(en.container.textContent).not.toMatch(CYRILLIC);
    en.unmount();
  });

  it('RecompScatter/FfmiBmiTrend/BodyRecompVelocity: RU-дефолт и EN без кириллицы', () => {
    const ru = render(
      <>
        <RecompScatter points={points} />
        <RecompScatter points={[]} />
        <FfmiBmiTrend rows={rows} heightCm={180} sex="male" />
        <BodyRecompVelocity rows={rows} heightCm={180} sex="male" />
      </>,
    );
    expect(ru.container.textContent).toContain('Недостаточно данных. Нужен вес и % жира.');
    expect(ru.container.textContent).toContain('Скорость рекомпозиции');
    expect(ru.container.textContent).toMatch(/Норма|Избыток|Дефицит|Ожирение/);
    ru.unmount();

    const en = render(
      <>
        <RecompScatter points={points} locale="en" />
        <FfmiBmiTrend rows={rows} heightCm={180} sex="male" locale="en" />
        <BodyRecompVelocity rows={rows} heightCm={180} sex="male" locale="en" />
        <RecompScatter points={[]} locale="en" />
      </>,
    );
    expect(en.container.textContent).toContain('Not enough data. Weight and % fat required.');
    expect(en.container.textContent).toContain('Recomposition rate');
    expect(en.container.textContent).toContain('Weight, kg');
    expect(en.container.textContent).toContain('% fat');
    expect(en.container.textContent).not.toMatch(CYRILLIC);
    en.unmount();
  });

  it('PhaseInsights/PhotoTimeline/WeeklyHistogramImproved: RU-дефолт и EN', () => {
    const ru = render(
      <>
        <PhaseInsights rows={rows} />
        <WeeklyHistogramImproved rows={rows} />
        <PhotoTimeline rows={[{ ...rows[0], photos: [] }]} />
      </>,
    );
    expect(ru.container.textContent).toContain('По фазам');
    expect(ru.container.textContent).toContain('Среднее по неделям');
    expect(ru.container.textContent).toContain('Лента прогресса (фото)');
    ru.unmount();

    const en = render(
      <>
        <PhaseInsights rows={rows} locale="en" />
        <WeeklyHistogramImproved rows={rows} locale="en" />
        <PhotoTimeline rows={[{ ...rows[0], photos: [] }]} locale="en" />
      </>,
    );
    expect(en.container.textContent).toContain('By phase');
    expect(en.container.textContent).toContain('Training');
    expect(en.container.textContent).toContain('Weekly average');
    expect(en.container.textContent).toContain('Progress timeline (photos)');
    expect(en.container.textContent).not.toMatch(CYRILLIC);
    en.unmount();

    const photos = render(<PhotoTimeline rows={rows} locale="en" />);
    expect(photos.container.textContent).toContain('Progress timeline');
    expect(photos.container.textContent).toContain('09/01/2026');
    expect(photos.container.textContent).toContain('80.0 kg');
    expect(photos.container.textContent).toContain('15.0% fat');
    expect(photos.container.textContent).toContain('Waist 82.0 cm');
    expect(photos.container.textContent).not.toMatch(CYRILLIC);
    photos.unmount();
  });

  it('WaistHeightRatio/BodyDiagram/MeasurementRatios/CompletenessIndicator/Visuals: RU-дефолт и EN', () => {
    const ru = render(
      <>
        <WaistHeightRatio rows={rows} heightCm={180} sex="male" />
        <BodyDiagram
          measurements={[
            { field: 'waistCm', value: 82 },
            { field: 'hipCm', value: 95 },
          ]}
        />
        <MeasurementRatios ratios={[{ id: 'whtr', label: 'WHtR', value: 0.46, ideal: [0.4, 0.5] }]} />
        <CompletenessIndicator entry={rows[0]} />
        <WeightDiaryVisuals rows={rows} goal={75} heightCm={180} sex="male" />
      </>,
    );
    expect(ru.container.textContent).toContain('Талия / Рост (WHtR)');
    expect(ru.container.textContent).toContain('Схема тела');
    expect(ru.container.textContent).toContain('Пропорции');
    expect(ru.container.textContent).toContain('Рекомпозиция');
    ru.unmount();

    const en = render(
      <>
        <WaistHeightRatio rows={rows} heightCm={180} sex="male" locale="en" />
        <BodyDiagram
          measurements={[
            { field: 'waistCm', value: 82 },
            { field: 'hipCm', value: 95 },
          ]}
          locale="en"
        />
        <MeasurementRatios
          ratios={[{ id: 'waist-hip', label: 'Waist/Hips', value: 0.86, ideal: [0.85, 0.95] }]}
          locale="en"
        />
        <CompletenessIndicator entry={rows[0]} locale="en" />
        <WeightDiaryVisuals rows={rows} goal={75} heightCm={180} sex="male" locale="en" />
      </>,
    );
    const text = en.container.textContent || '';
    expect(text).toContain('Waist / Height (WHtR)');
    expect(text).toContain('Body diagram');
    expect(text).toContain('Proportions');
    expect(text).toContain('Normal');
    expect(text).toContain('ideal 0.85-0.95');
    expect(text).toContain('Recomposition');
    expect(text).toContain('By phase');
    expect(text).toContain('82.0');
    expect(text).toContain('Muscle mass');
    expect(text).not.toMatch(CYRILLIC);
    en.unmount();
  });
});
