import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { TrainingDiaryHub } from '../TrainingDiaryHub';

const baseProps: any = {
  diary: {},
  diaryStats: [],
  diaryProgress: [],
  historyWorkouts: [],
  macrocycle: null,
  selectedWeek: 1,
  level: 'intermediate',
  onRefresh: () => {},
  trainingOutput: null,
  goal: 'bulk',
  daysPerWeek: 4,
  splitType: 'auto',
  periodizationType: 'auto',
  mesoLength: 12,
  tprofile: {
    weakPoints: [],
    bodyWeight: 80,
    onCourse: false,
    courseIntensity: 1,
    goal: 'bulk',
    level: 'intermediate',
  },
  linked: { profile: { settings: { personal: { height: 175 } } } },
};

describe('Дневник — IA топ-уровня (5 разделов + Ещё)', () => {
  it('record: 5 разделов, без сырого mode-бейджа и без старой ленты из 11 вкладок', () => {
    const html = renderToStaticMarkup(<TrainingDiaryHub {...baseProps} initialMode="record" />);
    for (const label of ['Сегодня', 'История', 'Итоги', 'Прогресс', 'Ещё']) {
      expect(html).toContain(label);
    }
    expect(html).not.toContain('>record<');
    expect(html).not.toContain('Рекоменд.');
    expect(html).not.toContain('Соревн.');
    expect(html).toContain('Сегодня · история · итоги · прогресс · ещё');
  });

  it('more: глубокие разделы доступны одним листом, включая Данные и бэкап', () => {
    const html = renderToStaticMarkup(<TrainingDiaryHub {...baseProps} initialMode="more" />);
    expect(html).toContain('Ещё разделы дневника');
    for (const title of ['Аналитика', 'Ритуалы', 'Соревнования', 'Сводный отчёт', 'Данные и бэкап', 'Инструменты']) {
      expect(html).toContain(title);
    }
    expect(html).toContain('data-act="more-data"');
  });

  it('summary (legacy deep-link): отчёт остаётся, 13 блоков спрятаны в «Настроить блоки», пресеты видны', () => {
    const html = renderToStaticMarkup(<TrainingDiaryHub {...baseProps} initialMode="summary" />);
    expect(html).toContain('Охват отчёта');
    expect(html).toContain('Кратко');
    expect(html).toContain('Стандарт');
    expect(html).toContain('Показать всё');
    expect(html).toContain('report-blocks-details');
    expect(html).toContain('Настроить блоки');
    expect(html).toContain('Сводный отчёт');
  });

  it('results: «Итоги» рендерятся без ошибок на пустой истории', () => {
    const html = renderToStaticMarkup(<TrainingDiaryHub {...baseProps} initialMode="results" />);
    expect(html.length).toBeGreaterThan(200);
    expect(html).toContain('Итоги');
    expect(html).not.toMatch(/NaN|Infinity/);
  });
});
