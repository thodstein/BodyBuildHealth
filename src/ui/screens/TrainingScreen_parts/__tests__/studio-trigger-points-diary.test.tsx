import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { TriggerMuscleDef } from '../../../../data/myofascial/types';
import { TP_LOG_KEY } from '../../../../engines/studios/trigger-point-log.engine';
import { JOINT_SYMPTOM_LOG_KEY } from '../../../../engines/studios/joint-symptom-log.engine';

const saveTextFileApk = vi.fn(async () => 'saved');
vi.mock('../../../../core/apk-share', () => ({
  saveTextFileApk: (...args: unknown[]) => saveTextFileApk(...args),
}));

import { TpDiaryPanel } from '../StudioTriggerPointsDiary';

function muscle(id: string, name: string, nameRu: string): TriggerMuscleDef {
  return {
    id,
    slug: id,
    name,
    nameRu,
    regionIds: ['neck'],
    referralRegionIds: ['neck'],
    bundleIds: [],
    hmrGroupIds: [],
    triggerPoints: [],
    trpCount: 1,
    sections: [],
    complaints: [],
    aggravators: [],
    selfCare: [],
    cautions: [],
    redFlags: [],
    relatedMuscleIds: [],
    partnerMuscleIds: [],
    studyIds: [],
    exerciseRefs: [],
    searchTerms: [],
    sourceUrl: 'https://example.test',
  };
}

const MUSCLES = new Map<string, TriggerMuscleDef>([
  ['trapezius', muscle('trapezius', 'Trapezius', 'Трапециевидная мышца')],
  ['piriformis', muscle('piriformis', 'Piriformis', 'Грушевидная мышца')],
]);

beforeEach(() => {
  localStorage.clear();
  saveTextFileApk.mockClear();
});

afterEach(() => {
  cleanup();
});

describe('TpDiaryPanel — запись, тренд, heatmap, экспорт', () => {
  it('пустой дневник: пустые состояния и подсказки', () => {
    render(<TpDiaryPanel musclesById={MUSCLES} now="2027-01-12" />);
    expect(screen.getByText('Записей пока нет')).toBeTruthy();
    expect(screen.getByText('Записей за 14 дней нет')).toBeTruthy();
    expect(document.querySelector('.tp-diary')?.textContent).toContain('не диагноз');
  });

  it('валидация: без области запись не сохраняется, ошибки показываются', () => {
    render(<TpDiaryPanel musclesById={MUSCLES} now="2027-01-12" />);
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить запись' }));
    const alert = document.querySelector('.tp-errors');
    expect(alert?.textContent).toContain('Укажите хотя бы одну область боли');
    expect(JSON.parse(localStorage.getItem(TP_LOG_KEY) || '[]')).toHaveLength(0);
  });

  it('сохранение записи: список, localStorage, статус, сигнал he-intel-updated', () => {
    const onIntel = vi.fn();
    window.addEventListener('he-intel-updated', onIntel);
    render(<TpDiaryPanel musclesById={MUSCLES} now="2027-01-12" />);
    fireEvent.click(document.querySelector('[data-tp-diary-area="neck"]') as HTMLButtonElement);
    fireEvent.change(document.getElementById('tp-diary-helped') as HTMLInputElement, {
      target: { value: 'массаж мячом' },
    });
    fireEvent.change(document.getElementById('tp-diary-note') as HTMLTextAreaElement, {
      target: { value: 'легче к вечеру' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить запись' }));

    expect(screen.getByText('Запись сохранена в дневник.')).toBeTruthy();
    const stored = JSON.parse(localStorage.getItem(TP_LOG_KEY) || '[]');
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({
      date: '2027-01-12',
      areas: ['neck'],
      pain: 3,
      helped: 'массаж мячом',
      note: 'легче к вечеру',
    });
    expect(onIntel).toHaveBeenCalled();
    expect(document.querySelectorAll('[data-tp-entry]').length).toBe(1);
    expect(document.querySelector('.tp-heat-cell[data-tp-heat="neck"]')?.getAttribute('data-level')).toBe('3');
    expect(document.querySelector('.tp-diary')?.textContent).toContain('Частая область:');
    window.removeEventListener('he-intel-updated', onIntel);
  });

  it('предзаполненные области из «Проверки» и выбор мышцы поиском', async () => {
    render(<TpDiaryPanel musclesById={MUSCLES} now="2027-01-12" initialAreas={['knee', 'hip', 'neck']} />);
    expect(document.querySelector('[data-tp-diary-area="knee"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(document.querySelector('[data-tp-diary-area="hip"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(document.querySelector('[data-tp-diary-area="neck"]')?.getAttribute('aria-pressed')).toBe('true');
    // четвёртая область блокируется (уже выбрано 3)
    expect((document.querySelector('[data-tp-diary-area="head"]') as HTMLButtonElement).disabled).toBe(true);

    fireEvent.change(document.getElementById('tp-diary-muscle') as HTMLInputElement, { target: { value: 'грушев' } });
    fireEvent.click(screen.getByRole('button', { name: 'Грушевидная мышца' }));
    expect(document.querySelector('.tp-selected')?.textContent).toContain('Грушевидная мышца');
    fireEvent.click(screen.getByRole('button', { name: 'Убрать' }));
    expect(document.querySelector('.tp-selected')).toBeNull();
  });

  it('тренд 14 дней: метрики, Δ7, направление и график при нескольких записях', () => {
    localStorage.setItem(
      TP_LOG_KEY,
      JSON.stringify([
        { id: '2027-01-01|neck', date: '2027-01-01', areas: ['neck'], pain: 8 },
        { id: '2027-01-08|neck', date: '2027-01-08', areas: ['neck'], pain: 6 },
        { id: '2027-01-11|neck', date: '2027-01-11', areas: ['neck'], pain: 3 },
      ]),
    );
    render(<TpDiaryPanel musclesById={MUSCLES} now="2027-01-12" />);
    const metrics = document.querySelector('.tp-metrics');
    expect(metrics?.textContent).toContain('Последняя боль');
    expect(metrics?.textContent).toContain('3/10');
    expect(metrics?.textContent).toContain('улучшение');
    // ближайшая к 2027-01-04 запись — 2027-01-01 (8) → Δ7 = 3 − 8 = −5
    expect(document.querySelector('.tp-metrics')?.textContent).toContain('-5');
    expect(document.querySelector('.tstudio-barchart')).not.toBeNull();
    expect(document.querySelectorAll('.tstudio-barchart-col').length).toBe(3);
    expect(document.querySelector('.tp-heat-cell[data-tp-heat="neck"]')?.textContent).toContain('3×');
    expect(document.querySelector('.tp-diary')?.textContent).toContain('Частая область:');
    expect(document.querySelector('.tp-diary')?.textContent).toContain('Шея');
  });

  it('удаление записи', () => {
    localStorage.setItem(
      TP_LOG_KEY,
      JSON.stringify([{ id: '2027-01-10|neck', date: '2027-01-10', areas: ['neck'], pain: 5 }]),
    );
    render(<TpDiaryPanel musclesById={MUSCLES} now="2027-01-12" />);
    expect(document.querySelectorAll('[data-tp-entry]').length).toBe(1);
    fireEvent.click(screen.getByRole('button', { name: 'Удалить' }));
    expect(document.querySelectorAll('[data-tp-entry]').length).toBe(0);
    expect(JSON.parse(localStorage.getItem(TP_LOG_KEY) || '[]')).toHaveLength(0);
    expect(screen.getByText('Запись удалена.')).toBeTruthy();
  });

  it('экспорт JSON и текстовой сводки (с дисклеймером)', async () => {
    localStorage.setItem(
      TP_LOG_KEY,
      JSON.stringify([
        {
          id: '2027-01-10|neck',
          date: '2027-01-10',
          areas: ['neck', 'head'],
          pain: 6,
          muscleId: 'trapezius',
          helped: 'тепло',
        },
      ]),
    );
    render(<TpDiaryPanel musclesById={MUSCLES} now="2027-01-12" />);
    fireEvent.click(screen.getByRole('button', { name: 'Экспорт JSON' }));
    await waitFor(() => expect(saveTextFileApk).toHaveBeenCalledTimes(1));
    const [name1, content1, mime1] = saveTextFileApk.mock.calls[0] as unknown as [string, string, string];
    expect(name1).toBe('trigger-point-diary.json');
    expect(mime1).toContain('application/json');
    const parsed = JSON.parse(content1);
    expect(parsed.version).toBe(1);
    expect(parsed.disclaimer).toContain('не диагноз');
    expect(parsed.entries).toHaveLength(1);
    await waitFor(() => expect(screen.getByText('JSON дневника сохранён.')).toBeTruthy());

    fireEvent.click(screen.getByRole('button', { name: 'Сводка для врача/тренера (текст)' }));
    await waitFor(() => expect(saveTextFileApk).toHaveBeenCalledTimes(2));
    const [name2, content2] = saveTextFileApk.mock.calls[1] as unknown as [string, string];
    expect(name2).toBe('trigger-point-summary.txt');
    expect(content2).toContain('Сводка дневника триггерных точек');
    expect(content2).toContain('2027-01-10');
    expect(content2).toContain('Обсудите эти записи с врачом');
    await waitFor(() => expect(screen.getByText('Сводка для врача/тренера сохранена.')).toBeTruthy());
  });

  it('«в дневник симптомов сустава»: область knee → запись в he_joint_symptom_log_v1', () => {
    render(<TpDiaryPanel musclesById={MUSCLES} now="2027-01-12" />);
    fireEvent.click(document.querySelector('[data-tp-diary-area="knee"]') as HTMLButtonElement);
    fireEvent.click(screen.getByRole('button', { name: 'Записать в дневник симптомов сустава' }));
    const stored = JSON.parse(localStorage.getItem(JOINT_SYMPTOM_LOG_KEY) || '[]');
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({ date: '2027-01-12', joint: 'knee', pain: 3 });
    expect(document.querySelector('.tp-status')?.textContent).toContain('дневник симптомов сустава');
  });

  it('область без сустава → честное сообщение, запись в сустав не создаётся', () => {
    render(<TpDiaryPanel musclesById={MUSCLES} now="2027-01-12" />);
    fireEvent.click(document.querySelector('[data-tp-diary-area="head"]') as HTMLButtonElement);
    fireEvent.click(screen.getByRole('button', { name: 'Записать в дневник симптомов сустава' }));
    expect(localStorage.getItem(JOINT_SYMPTOM_LOG_KEY)).toBeNull();
    expect(document.querySelector('.tp-status')?.textContent).toContain('не привязаны к суставу');
  });
});
