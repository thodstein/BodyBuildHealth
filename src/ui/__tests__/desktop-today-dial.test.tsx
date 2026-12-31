/**
 * desktop-today-dial.test.tsx — «Today Dial» «Пульта 3.0»: 4 сегмента-дуги
 * (kcal/protein/water/workouts), честные нули без целей, доли от целей
 * (stroke-dasharray/offset, pathLength=100), aria-label со всеми числами,
 * центр (ккал + приверженность), RU/EN подписи и приоритет locale-пропа.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { setLocale } from '../../data/interactions-labels';
import { DesktopTodayDial } from '../desktop/DesktopTodayDial';

const CYRILLIC = /[А-Яа-яЁё]/;

afterEach(() => {
  cleanup();
  setLocale('ru');
});

function segs(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll('.d-dial-seg')) as HTMLElement[];
}

function seg(container: HTMLElement, key: string): HTMLElement {
  const el = container.querySelector(`.d-dial-seg[data-seg="${key}"]`);
  if (!el) throw new Error(`сегмент ${key} не найден`);
  return el as HTMLElement;
}

function arcLen(el: HTMLElement): number {
  return Number((el.getAttribute('stroke-dasharray') ?? '').split(' ')[0]);
}

describe('DesktopTodayDial: структура и центр', () => {
  it('рисует svg 120×120 с role="img", aria-label со всеми числами и текстом центра', () => {
    const { container } = render(
      <DesktopTodayDial kcal={1840.4} protein={132.6} water={1200} workouts={3} adherence={75} locale="ru" />,
    );
    expect(container.querySelector('.d-home-dial')).not.toBeNull();
    const svg = screen.getByRole('img');
    expect(svg.classList.contains('d-home-dial-ring')).toBe(true);
    expect(svg.getAttribute('viewBox')).toBe('0 0 120 120');
    expect(svg.getAttribute('aria-label')).toBe(
      'Итоги дня: 1840 ккал · белок 133 г · вода 1200 мл · тренировки 3 · приверженность 75%',
    );

    const value = container.querySelector('.d-dial-value') as HTMLElement | null;
    expect(value?.textContent).toBe('1840');
    expect(value?.classList.contains('d-home-dial-value')).toBe(true);
    const caption = container.querySelector('.d-dial-caption') as HTMLElement | null;
    expect(caption?.textContent).toBe('ккал');
    expect(caption?.classList.contains('d-home-dial-caption')).toBe(true);
    expect(container.querySelector('.d-dial-sub')?.textContent).toBe('75%');
  });
});

describe('DesktopTodayDial: 4 сегмента-дуги', () => {
  it('ровно 4 сегмента .d-dial-seg с data-seg kcal/protein/water/workouts и 4 трека на r=46', () => {
    const { container } = render(
      <DesktopTodayDial kcal={1000} protein={80} water={1500} workouts={2} adherence={50} locale="ru" />,
    );
    const all = segs(container);
    expect(all).toHaveLength(4);
    expect(all.map((el) => el.getAttribute('data-seg'))).toEqual(['kcal', 'protein', 'water', 'workouts']);
    const tracks = Array.from(container.querySelectorAll('.d-dial-track')) as HTMLElement[];
    expect(tracks).toHaveLength(4);
    for (const circle of [...all, ...tracks]) {
      expect(circle.tagName.toLowerCase()).toBe('circle');
      expect(circle.getAttribute('r')).toBe('46');
      expect(circle.getAttribute('cx')).toBe('60');
      expect(circle.getAttribute('cy')).toBe('60');
      expect(circle.getAttribute('pathLength')).toBe('100');
      expect(circle.getAttribute('fill')).toBe('none');
      expect(circle.getAttribute('stroke-dasharray')).toBeTruthy();
      expect(circle.getAttribute('stroke-dashoffset')).toBeTruthy();
    }
    expect(tracks.map((el) => el.getAttribute('stroke-dasharray'))).toEqual(['22 100', '22 100', '22 100', '22 100']);
  });

  it('без целей сегменты пустые (0), а центр и aria-label показывают факт', () => {
    const { container } = render(
      <DesktopTodayDial kcal={900} protein={40} water={500} workouts={2} adherence={50} locale="ru" />,
    );
    for (const key of ['kcal', 'protein', 'water', 'workouts']) {
      expect(seg(container, key).getAttribute('stroke-dasharray')).toBe('0 100');
      expect(arcLen(seg(container, key))).toBe(0);
    }
    expect(container.querySelector('.d-dial-value')?.textContent).toBe('900');
    expect(screen.getByRole('img').getAttribute('aria-label')).toBe(
      'Итоги дня: 900 ккал · белок 40 г · вода 500 мл · тренировки 2 · приверженность 50%',
    );
    // Пустой объект целей тоже не выдумывает цели.
    cleanup();
    const empty = render(
      <DesktopTodayDial kcal={900} protein={40} water={500} workouts={2} adherence={50} goals={{}} locale="ru" />,
    );
    for (const key of ['kcal', 'protein', 'water', 'workouts']) {
      expect(seg(empty.container, key).getAttribute('stroke-dasharray')).toBe('0 100');
    }
  });

  it('нулевой день: честные нули в центре и aria-label, все дуги пустые', () => {
    const { container } = render(
      <DesktopTodayDial kcal={0} protein={0} water={0} workouts={0} adherence={0} locale="ru" />,
    );
    expect(screen.getByRole('img').getAttribute('aria-label')).toBe(
      'Итоги дня: 0 ккал · белок 0 г · вода 0 мл · тренировки 0 · приверженность 0%',
    );
    expect(container.querySelector('.d-dial-value')?.textContent).toBe('0');
    expect(container.querySelector('.d-dial-caption')?.textContent).toBe('ккал');
    expect(container.querySelector('.d-dial-sub')?.textContent).toBe('0%');
    for (const key of ['kcal', 'protein', 'water', 'workouts']) {
      expect(seg(container, key).getAttribute('stroke-dasharray')).toBe('0 100');
    }
  });

  it('доля от цели: длина дуги = round2(pct × 22), dashoffset меньше 100 и позиционирует сегмент', () => {
    const { container } = render(
      <DesktopTodayDial
        kcal={1840.4}
        protein={132.6}
        water={1200}
        workouts={3}
        adherence={75}
        goals={{ kcal: 2300, protein: 160, water: 2000, workouts: 6 }}
        locale="ru"
      />,
    );
    const expected: Array<[key: string, arc: number, offset: string]> = [
      ['kcal', Math.round((1840.4 / 2300) * 22 * 100) / 100, '-1.5'],
      ['protein', Math.round((132.6 / 160) * 22 * 100) / 100, '-26.5'],
      ['water', Math.round((1200 / 2000) * 22 * 100) / 100, '-51.5'],
      ['workouts', Math.round((3 / 6) * 22 * 100) / 100, '-76.5'],
    ];
    expect(expected.map(([, arc]) => arc)).toEqual([17.6, 18.23, 13.2, 11]);
    for (const [key, arc, offset] of expected) {
      const el = seg(container, key);
      expect(el.getAttribute('stroke-dasharray')).toBe(`${arc} 100`);
      expect(el.getAttribute('stroke-dashoffset')).toBe(offset);
      expect(Number(el.getAttribute('stroke-dashoffset'))).toBeLessThan(100);
      expect(arcLen(el)).toBeGreaterThan(0);
    }
    expect(screen.getByRole('img').getAttribute('aria-label')).toContain('1840 ккал');
  });

  it('ограничивает долю 100%, отрицательные/NaN значения → 0, нечисловые цели → пустой сегмент', () => {
    const { container } = render(
      <DesktopTodayDial
        kcal={99999}
        protein={-50}
        water={50}
        workouts={5}
        adherence={250}
        goals={{ kcal: 100, protein: 100, water: 0, workouts: null }}
        locale="ru"
      />,
    );
    expect(seg(container, 'kcal').getAttribute('stroke-dasharray')).toBe('22 100');
    expect(seg(container, 'protein').getAttribute('stroke-dasharray')).toBe('0 100');
    expect(seg(container, 'water').getAttribute('stroke-dasharray')).toBe('0 100');
    expect(seg(container, 'workouts').getAttribute('stroke-dasharray')).toBe('0 100');
    expect(container.querySelector('.d-dial-sub')?.textContent).toBe('100%');
    expect(screen.getByRole('img').getAttribute('aria-label')).toContain('приверженность 100%');
    cleanup();

    const nan = render(
      <DesktopTodayDial
        kcal={Number.NaN}
        protein={Number.NaN}
        water={Number.NaN}
        workouts={Number.NaN}
        adherence={Number.NaN}
        locale="ru"
      />,
    );
    expect(nan.container.querySelector('.d-dial-value')?.textContent).toBe('0');
    expect(nan.container.querySelector('.d-dial-sub')?.textContent).toBe('0%');
    for (const key of ['kcal', 'protein', 'water', 'workouts']) {
      expect(seg(nan.container, key).getAttribute('stroke-dasharray')).toBe('0 100');
    }
  });
});

describe('DesktopTodayDial: локализация', () => {
  it('EN: подпись kcal и английский aria-label без кириллицы', () => {
    const { container } = render(
      <DesktopTodayDial kcal={1840.4} protein={132.6} water={1200} workouts={3} adherence={75} locale="en" />,
    );
    const svg = screen.getByRole('img');
    expect(svg.getAttribute('aria-label')).toBe(
      'Today: 1840 kcal · protein 133 g · water 1200 mL · workouts 3 · adherence 75%',
    );
    expect(container.querySelector('.d-dial-caption')?.textContent).toBe('kcal');
    expect(container.textContent ?? '').not.toMatch(CYRILLIC);
    expect(svg.getAttribute('aria-label') ?? '').not.toMatch(CYRILLIC);
  });

  it('явный locale-проп имеет приоритет над глобальным useLocale', () => {
    setLocale('en');
    const explicitRu = render(
      <DesktopTodayDial kcal={100} protein={10} water={100} workouts={1} adherence={50} locale="ru" />,
    );
    expect(explicitRu.container.querySelector('.d-dial-caption')?.textContent).toBe('ккал');
    expect(screen.getByRole('img').getAttribute('aria-label')).toMatch(/^Итоги дня:/);
    cleanup();

    setLocale('ru');
    const explicitEn = render(
      <DesktopTodayDial kcal={100} protein={10} water={100} workouts={1} adherence={50} locale="en" />,
    );
    expect(explicitEn.container.querySelector('.d-dial-caption')?.textContent).toBe('kcal');
    expect(screen.getByRole('img').getAttribute('aria-label')).toMatch(/^Today:/);
  });

  it('без locale-пропа берёт локаль из useLocale()', () => {
    setLocale('en');
    const view = render(<DesktopTodayDial kcal={100} protein={10} water={100} workouts={1} adherence={50} />);
    expect(view.container.querySelector('.d-dial-caption')?.textContent).toBe('kcal');
    expect(screen.getByRole('img').getAttribute('aria-label')).toBe(
      'Today: 100 kcal · protein 10 g · water 100 mL · workouts 1 · adherence 50%',
    );
    cleanup();

    setLocale('ru');
    const ru = render(<DesktopTodayDial kcal={100} protein={10} water={100} workouts={1} adherence={50} />);
    expect(ru.container.querySelector('.d-dial-caption')?.textContent).toBe('ккал');
  });
});
