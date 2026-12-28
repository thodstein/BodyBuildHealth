import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { analyzeEatingWindow, formatDurationMinutes, getFastingProfileOptions } from '../eating-window';
import { EatingWindowCard } from '../EatingWindowCard';

const dayWithTimes = (times: Array<[string, string]>) => ({
  Приёмы: times.map(([time, name]) => ({ name, time, kcal: 100, p: 10, f: 2, c: 10 })),
});

afterEach(() => cleanup());

describe('eating-window: окно питания и голод', () => {
  it('обычный день: 08:00–19:00 → окно 11 ч, голод ≈13 ч', () => {
    const res = analyzeEatingWindow({
      Завтрак: [{ name: 'Овсянка', time: '08:00' }],
      Обед: [{ name: 'Курица', time: '12:30' }],
      Ужин: [{ name: 'Рыба', time: '19:00' }],
    });
    expect(res.status).toBe('ok');
    expect(res.firstTime).toBe('08:00');
    expect(res.lastTime).toBe('19:00');
    expect(res.windowMinutes).toBe(660);
    expect(res.crossesMidnight).toBe(false);
    expect(res.fastingHours).toBe(13);
    expect(res.windowLabel).toContain('08:00–19:00');
    expect(res.windowLabel).toContain('11 ч');
  });

  it('переход через полночь: 12:00 → 00:30 — окно 12.5 ч, а не 23 часа', () => {
    const res = analyzeEatingWindow(
      dayWithTimes([
        ['00:30', 'Ночной перекус'],
        ['12:00', 'Обед'],
        ['16:00', 'Полдник'],
      ]),
    );
    expect(res.status).toBe('ok');
    expect(res.firstTime).toBe('12:00');
    expect(res.lastTime).toBe('00:30');
    expect(res.crossesMidnight).toBe(true);
    expect(res.windowMinutes).toBe(750);
    expect(res.fastingHours).toBe(11.5);
    expect(res.windowLabel).toContain('через полночь');
  });

  it('два приёма через полночь (23:00 и 01:00) → окно 2 ч', () => {
    const res = analyzeEatingWindow(
      dayWithTimes([
        ['23:00', 'Ужин'],
        ['01:00', 'Перекус'],
      ]),
    );
    expect(res.windowMinutes).toBe(120);
    expect(res.crossesMidnight).toBe(true);
    expect(res.firstTime).toBe('23:00');
    expect(res.lastTime).toBe('01:00');
  });

  it('нет времени у записей → no_time, не выдумывает окно', () => {
    const res = analyzeEatingWindow({ Завтрак: [{ name: 'Овсянка' }, { name: 'Чай' }] });
    expect(res.status).toBe('no_time');
    expect(res.totalItems).toBe(2);
    expect(res.timedCount).toBe(0);
    expect(res.windowMinutes).toBeNull();
    expect(res.note).toContain('Нет данных о времени');
  });

  it('пустой день → no_time «Приёмов за день нет»', () => {
    const res = analyzeEatingWindow({});
    expect(res.status).toBe('no_time');
    expect(res.note).toContain('Приёмов за день нет');
  });

  it('один приём с временем → insufficient', () => {
    const res = analyzeEatingWindow(dayWithTimes([['09:00', 'Завтрак']]));
    expect(res.status).toBe('insufficient');
    expect(res.windowMinutes).toBeNull();
    expect(res.note).toContain('одного приёма');
  });

  it('цель 16/8: окно 11 ч шире 8 ч → overTarget и предупреждение', () => {
    const res = analyzeEatingWindow(
      dayWithTimes([
        ['08:00', 'Завтрак'],
        ['19:00', 'Ужин'],
      ]),
      {
        fastingTargetHours: 16,
      },
    );
    expect(res.overTarget).toBe(true);
    expect(res.targetWindowMinutes).toBe(480);
    expect(res.note).toContain('шире цели 16 ч');
    const ok = analyzeEatingWindow(
      dayWithTimes([
        ['10:00', 'Завтрак'],
        ['17:00', 'Ужин'],
      ]),
      {
        fastingTargetHours: 16,
      },
    );
    expect(ok.windowMinutes).toBe(420);
    expect(ok.overTarget).toBe(false);
    expect(ok.note).toContain('укладывается в цель 16 ч');
  });

  it('поздние приёмы относительно времени сна', () => {
    const res = analyzeEatingWindow(
      dayWithTimes([
        ['08:00', 'Завтрак'],
        ['19:00', 'Ужин'],
        ['21:30', 'Поздний перекус'],
        ['00:30', 'Ночной'],
      ]),
      { bedtime: '23:00' },
    );
    expect(res.lateMeals.map((l) => l.time)).toEqual(['21:30', '00:30']);
    expect(res.note).toContain('Поздние приёмы');
    // Без времени сна порог не выдумывается.
    const noBed = analyzeEatingWindow(dayWithTimes([['21:30', 'Поздний перекус']]));
    expect(noBed.lateMeals).toEqual([]);
  });

  it('формат длительности', () => {
    expect(formatDurationMinutes(660)).toBe('11 ч');
    expect(formatDurationMinutes(750)).toBe('12 ч 30 мин');
    expect(formatDurationMinutes(45)).toBe('45 мин');
    expect(formatDurationMinutes(null)).toBe('—');
  });
});

describe('getFastingProfileOptions', () => {
  it('dietType intermittent_fasting без часов → 16 ч', () => {
    expect(getFastingProfileOptions({ nutrition: { dietType: 'intermittent_fasting' } })).toEqual({
      fastingTargetHours: 16,
      bedtime: null,
    });
  });
  it('явный fastingWindow и время сна', () => {
    expect(
      getFastingProfileOptions({
        settings: { nutrition: { fastingWindow: 18, dietType: 'standard' }, lifestyle: { bedtime: '23:15' } },
      }),
    ).toEqual({ fastingTargetHours: 18, bedtime: '23:15' });
  });
  it('обычный рацион без цели и битый bedtime', () => {
    expect(getFastingProfileOptions({ nutrition: { dietType: 'standard' }, lifestyle: { bedtime: '25:99' } })).toEqual({
      fastingTargetHours: null,
      bedtime: null,
    });
  });
});

describe('EatingWindowCard', () => {
  it('показывает окно, голод и предупреждение о позднем приёме', () => {
    render(
      <EatingWindowCard
        dayMeals={dayWithTimes([
          ['10:00', 'Завтрак'],
          ['21:30', 'Поздний ужин'],
        ])}
        profileSettings={{ nutrition: { dietType: 'intermittent_fasting' }, lifestyle: { bedtime: '23:00' } }}
      />,
    );
    const card = document.querySelector('.nd-eating-window') as HTMLElement;
    expect(card.getAttribute('data-status')).toBe('ok');
    expect(card.getAttribute('data-over-target')).toBe('true');
    expect(card.getAttribute('data-late')).toBe('true');
    expect(card.textContent).toContain('10:00–21:30');
    expect(card.textContent).toContain('цель 16 ч');
    expect(card.textContent).toContain('Поздние приёмы');
    expect(screen.getByText(/Окно питания/)).toBeTruthy();
  });

  it('без времени у записей честно сообщает «нет данных»', () => {
    render(<EatingWindowCard dayMeals={{ Завтрак: [{ name: 'Каша', kcal: 200 }] }} profileSettings={{}} />);
    const card = document.querySelector('.nd-eating-window') as HTMLElement;
    expect(card.getAttribute('data-status')).toBe('no_time');
    expect(card.textContent).toContain('нет данных');
    expect(card.textContent).toContain('время ставится при добавлении');
  });

  it('пустой день не рендерится', () => {
    const { container } = render(<EatingWindowCard dayMeals={{}} />);
    expect(container.querySelector('.nd-eating-window')).toBeNull();
  });
});
