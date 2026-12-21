/**
 * support-calendar-widget.test.ts — F-04: календарь виджета (collectCalendar →
 * agenda:supplements) не помечает день выполненным, пока не принят весь план
 * (ручные вещества вне плана не закрывают план; частичные слоты доз — тоже).
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { collectCalendar } from '../widget-sync';
import { localIsoDate } from '../../../core/local-date';

const today = () => localIsoDate();

describe('collectCalendar: прогресс БАДов по плану (F-04)', () => {
  beforeEach(() => {
    localStorage.clear();
  });
  afterEach(() => {
    localStorage.clear();
  });

  it('план 2, принято 1 (+ ручное вне плана) → события дня не done; весь план — done', () => {
    const iso = today();
    localStorage.setItem('he_support_plan_result', JSON.stringify(['creatine', 'caffeine']));
    localStorage.setItem(
      'he_support_diary',
      JSON.stringify([{ date: iso, substances: { creatine: { taken: true }, manual_x: { taken: true } } }]),
    );
    const partial = collectCalendar().items.filter((i) => i.id.startsWith(`agenda:supplements:${iso}:`));
    expect(partial.length).toBeGreaterThan(0);
    // Слоты по времени приёма — отдельные события: день не закрыт, пока не отмечен
    // хотя бы один плановый слот (ручное вещество вне плана его не закрывает).
    expect(partial.some((i) => i.done === false)).toBe(true);

    localStorage.setItem(
      'he_support_diary',
      JSON.stringify([{ date: iso, substances: { creatine: { taken: true }, caffeine: { taken: true } } }]),
    );
    const full = collectCalendar().items.filter((i) => i.id.startsWith(`agenda:supplements:${iso}:`));
    expect(full.length).toBeGreaterThan(0);
    expect(full.every((i) => i.done === true)).toBe(true);
  });

  it('слоты доз: принят один слот из двух → не done; приняты все — done', () => {
    const iso = today();
    localStorage.setItem('he_support_plan_result', JSON.stringify(['creatine']));
    localStorage.setItem(
      'he_support_diary',
      JSON.stringify([
        {
          date: iso,
          substances: {
            creatine: {
              taken: true,
              doses: [
                { slot: 'morning', taken: true },
                { slot: 'evening', taken: false },
              ],
            },
          },
        },
      ]),
    );
    const partial = collectCalendar().items.filter((i) => i.id.startsWith(`agenda:supplements:${iso}:`));
    expect(partial.length).toBeGreaterThan(0);
    expect(partial.every((i) => i.done === false)).toBe(true);

    localStorage.setItem(
      'he_support_diary',
      JSON.stringify([
        {
          date: iso,
          substances: {
            creatine: {
              taken: true,
              doses: [
                { slot: 'morning', taken: true },
                { slot: 'evening', taken: true },
              ],
            },
          },
        },
      ]),
    );
    const full = collectCalendar().items.filter((i) => i.id.startsWith(`agenda:supplements:${iso}:`));
    expect(full.length).toBeGreaterThan(0);
    expect(full.every((i) => i.done === true)).toBe(true);
  });
});
