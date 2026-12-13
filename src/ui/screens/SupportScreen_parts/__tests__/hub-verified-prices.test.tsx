/**
 * hub-verified-prices.test.tsx — реестр проверенных цен и его отображение в хабе.
 *
 * Что доказываем:
 *  - каждая запись — реальная карточка: id существует в каталоге, URL нужного домена,
 *    цена положительная, дата проверки зафиксирована;
 *  - количество в упаковке берётся из названия (`parsePack`), а не вписано руками,
 *    поэтому ₽/единица не может разойтись с текстом карточки;
 *  - структура статусов источников совпадает с данными: «blocked» → нет ни одной цены;
 *  - UI показывает цену с источником и датой, а без данных честно пишет «нет данных».
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { render } from '@testing-library/react';
import React from 'react';
import { SupportVerifiedPrices, SupportPriceInline, moneyRu, dateRu } from '../SupportVerifiedPrices';
import {
  PRICE_CHECKED_AT,
  PRICE_SOURCE_LABEL,
  PRICE_SOURCE_STATUS,
  VERIFIED_PRICES,
  packLabelRu,
  parsePack,
  unitPriceRub,
  verifiedCoverage,
  verifiedMinPrice,
  verifiedOffersFor,
} from '../../../../data/support-prices-verified';
import { PRICE_RUB } from '../../../../data/support-pricing';

const URL_RE: Record<string, RegExp> = {
  wildberries: /^https:\/\/www\.wildberries\.ru\/catalog\/\d+\/detail\.aspx$/,
  ozon: /^https:\/\/www\.ozon\.ru\/product\//,
  apteka: /^https:\/\/apteka\.ru\//,
  eapteka: /^https:\/\/www\.eapteka\.ru\/goods\/id\d+\/$/,
  usmall: /^https:\/\/usmall\.ru\/product\//,
};

describe('реестр проверенных цен: целостность', () => {
  it('каждая запись ссылается на существующее вещество каталога', () => {
    const unknown = VERIFIED_PRICES.filter((o) => !(o.id in PRICE_RUB)).map((o) => o.id);
    expect(unknown).toEqual([]);
  });

  it('URL соответствует источнику, цена положительная, дата — ISO', () => {
    for (const o of VERIFIED_PRICES) {
      expect(o.url, `${o.id}: url`).toMatch(URL_RE[o.source]);
      expect(Number.isInteger(o.priceRub), `${o.id}: целая цена`).toBe(true);
      expect(o.priceRub, `${o.id}: цена > 0`).toBeGreaterThan(0);
      expect(o.checkedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(o.checkedAt).toBe(PRICE_CHECKED_AT);
      expect(o.title.trim().length, `${o.id}: название карточки`).toBeGreaterThan(11);
      if (o.listPriceRub !== undefined) {
        expect(o.listPriceRub, `${o.id}: зачёркнутая цена выше`).toBeGreaterThan(o.priceRub);
      }
    }
  });

  it('нет дублей одной и той же карточки у вещества', () => {
    const seen = new Set<string>();
    for (const o of VERIFIED_PRICES) {
      const key = `${o.id}|${o.url}`;
      expect(seen.has(key), `дубль ${key}`).toBe(false);
      seen.add(key);
    }
  });

  it('одна карточка не выдаётся за два разных вещества', () => {
    const byUrl = new Map<string, string>();
    for (const o of VERIFIED_PRICES) {
      const prev = byUrl.get(o.url);
      if (prev !== undefined) expect(prev, `URL под двумя id: ${o.url}`).toBe(o.id);
      byUrl.set(o.url, o.id);
    }
  });

  it('статус источников не врёт: blocked → ни одной цены, ok → цены есть', () => {
    for (const [source, status] of Object.entries(PRICE_SOURCE_STATUS)) {
      const count = VERIFIED_PRICES.filter((o) => o.source === source).length;
      if (status.status === 'blocked') expect(count, `${source} помечен blocked`).toBe(0);
      if (status.status === 'ok') expect(count, `${source} помечен ok`).toBeGreaterThan(0);
      expect(status.checkedAt).toBe(PRICE_CHECKED_AT);
    }
  });

  it('покрытие: десятки веществ, а не один пример', () => {
    const cov = verifiedCoverage();
    expect(cov.substances).toBeGreaterThanOrEqual(40);
    expect(cov.offers).toBe(VERIFIED_PRICES.length);
    expect(cov.sources).toContain('wildberries');
    expect(cov.sources).toContain('ozon');
    expect(cov.sources).toContain('eapteka');
  });

  it('цена USmall всегда с оговоркой «с промокодом»', () => {
    const um = VERIFIED_PRICES.filter((o) => o.source === 'usmall');
    expect(um.length).toBeGreaterThan(0);
    for (const o of um) expect(o.priceNote, o.url).toBe('с промокодом');
  });
});

describe('parsePack: количество из названия карточки', () => {
  it('капсулы, таблетки, штуки', () => {
    expect(parsePack('Магний цитрат 400 мг успокоительное 60 капсул MEDICA MENTE')).toEqual({
      count: 60,
      unit: 'капс',
    });
    expect(parsePack('MSM 1000 мг, для суставов и связок, 90 таблеток Эвалар')).toEqual({ count: 90, unit: 'таб' });
    expect(parsePack('Аквадетрим таблетки растворимые 2000 ме 60 шт Акрихин')).toEqual({ count: 60, unit: 'шт' });
    expect(parsePack('НАК ацетил цистеин NAC 600mg 60 caps 2SN')).toEqual({ count: 60, unit: 'капс' });
    expect(parsePack('Хондроитин максимум таб. №60 VITAMIR PRO')).toEqual({ count: 60, unit: 'таб' });
    expect(parsePack('Закваска для Кефира 10 стиков по 2 г Иван-поле')).toEqual({ count: 10, unit: 'стик' });
  });

  it('прилагательное между числом и единицей не мешает', () => {
    expect(parsePack('NOW NAC 600 мг, N-ацетил-L-цистеин, селен, 100 веганских капсул')).toEqual({
      count: 100,
      unit: 'капс',
    });
    expect(parsePack('Гуперзин А, 250 мкг, 90 растительных капсул California Gold Nutrition')).toEqual({
      count: 90,
      unit: 'капс',
    });
    expect(parsePack('Глютамин аминокислота 500 мг 120 веганских капсул NOW')).toEqual({ count: 120, unit: 'капс' });
    expect(parsePack('Бак-Сет® Форте мульти-пробиотик капсулы №20')).toEqual({ count: 20, unit: 'капс' });
  });

  it('вес и объём не путаются с дозой в мг', () => {
    expect(parsePack('Creatine monohydrate powder (Креатин моногидрат паудер), 1кг PWR ultimate power')).toEqual({
      count: 1000,
      unit: 'г',
    });
    expect(parsePack('Креатин моногидрат порошок, спортивное питание creatine 300г BIOVIN')).toEqual({
      count: 300,
      unit: 'г',
    });
    expect(parsePack('Креатин моногидрат порошок VitaMeal, 300 грамм, без вкуса')).toEqual({ count: 300, unit: 'г' });
    expect(parsePack('Льняное масло холодного отжима 250 мл ФЕРМГРУПП')).toEqual({ count: 250, unit: 'мл' });
    expect(parsePack('Витамин Е 400 МЕ 30 капсул RealCaps')).toEqual({ count: 30, unit: 'капс' });
  });

  it('дозировка «по 0,2 г» — не упаковка', () => {
    expect(parsePack('Масло лимонника, 100 штук по 0,2 г')).toEqual({ count: 100, unit: 'шт' });
    expect(parsePack('Масло лимонника по 0,2 г в капсулах')).toBeNull();
  });

  it('нет количества в названии → null, а не догадка', () => {
    expect(parsePack('Цинка пиколинат («Zinc picolinate») PWR ultimate power')).toBeNull();
    expect(parsePack('Коэнзим Q10 100 мг витамины для сердца VitaMeal')).toBeNull();
  });

  it('₽/единица = цена / количество; без упаковки — null', () => {
    const packOffer = VERIFIED_PRICES.find((o) => o.id === 'magnesium' && parsePack(o.title)?.unit === 'капс')!;
    const pack = parsePack(packOffer.title)!;
    expect(unitPriceRub(packOffer)).toBeCloseTo(packOffer.priceRub / pack.count, 6);
    expect(packLabelRu(packOffer)).toBe(`${pack.count} капс`);

    const noPack = VERIFIED_PRICES.find((o) => o.id === 'zinc' && parsePack(o.title) === null);
    expect(noPack, 'есть карточка без количества').toBeTruthy();
    expect(unitPriceRub(noPack!)).toBeNull();
    expect(packLabelRu(noPack!)).toBeNull();
  });

  it('у большинства карточек количество всё-таки есть', () => {
    const withPack = VERIFIED_PRICES.filter((o) => parsePack(o.title) !== null).length;
    // Часть продавцов не пишет количество в названии: это витрина, а не наш недочёт.
    // Требование — чтобы большинство карточек давало ₽/единицу, остальные честно её не считают.
    expect(withPack / VERIFIED_PRICES.length).toBeGreaterThan(0.6);
  });
});

describe('выборка по веществу', () => {
  it('сортирует по цене и отдаёт минимум', () => {
    const offers = verifiedOffersFor('nac');
    expect(offers.length).toBeGreaterThanOrEqual(3);
    const prices = offers.map((o) => o.priceRub);
    expect([...prices].sort((a, b) => a - b)).toEqual(prices);
    expect(verifiedMinPrice('nac')).toBe(prices[0]);
  });

  it('l_glutamine — синоним glutamine', () => {
    expect(verifiedOffersFor('l_glutamine').map((o) => o.url)).toEqual(
      verifiedOffersFor('glutamine').map((o) => o.url),
    );
    expect(verifiedMinPrice('l_glutamine')).toBe(verifiedMinPrice('glutamine'));
  });

  it('нет данных по веществу → пусто и null (не «примерно»)', () => {
    expect(verifiedOffersFor('ashwagandha')).toEqual([]);
    expect(verifiedMinPrice('ashwagandha')).toBeNull();
    expect(verifiedOffersFor('nope_xyz')).toEqual([]);
  });
});

describe('UI: цена с источником и датой', () => {
  beforeEach(() => {
    try {
      localStorage.clear();
    } catch {
      /* noop */
    }
  });

  it('карточка цены показывает источник, дату и ссылку на карточку товара', () => {
    const { container } = render(<SupportVerifiedPrices substanceId="magnesium" nameRu="Магний" />);
    const card = container.querySelector('[data-verified-prices="1"]')!;
    expect(card).toBeTruthy();
    expect(card.getAttribute('data-price-count')).toBe('3');

    const offers = Array.from(container.querySelectorAll('[data-price-offer="1"]')) as HTMLAnchorElement[];
    expect(offers.length).toBe(3);
    const firstSource = offers[0].getAttribute('data-price-source') as keyof typeof URL_RE;
    expect(offers[0].getAttribute('href')).toMatch(URL_RE[firstSource]);
    expect(offers[0].getAttribute('rel')).toContain('noopener');
    expect(offers[0].textContent).toContain('₽');
    const sources = new Set(offers.map((o) => o.getAttribute('data-price-source')));
    expect(sources.size).toBeGreaterThanOrEqual(1);
    expect(container.textContent).toContain(`проверено ${dateRu(PRICE_CHECKED_AT)}`);
    expect(container.textContent).toContain('не оферта');

    // UI обязан показывать ровно то, что лежит в реестре: иначе цена/ссылка могут разойтись с данными.
    const expected = verifiedOffersFor('magnesium').slice(0, 3);
    expected.forEach((o, i) => {
      expect(offers[i].getAttribute('href')).toBe(o.url);
      expect(offers[i].getAttribute('data-price-source')).toBe(o.source);
      expect(offers[i].textContent).toContain(moneyRu(o.priceRub));
    });
  });

  it('без данных — «нет данных» и статус заблокированных источников', () => {
    const { container } = render(<SupportVerifiedPrices substanceId="ashwagandha" />);
    const empty = container.querySelector('[data-price-empty="1"]')!;
    expect(empty).toBeTruthy();
    expect(empty.textContent).toContain('нет данных');
    expect(container.querySelector('[data-price-offer="1"]')).toBeNull();
    expect(container.querySelector('[data-price-blocked="1"]')).toBeTruthy();
  });

  it('компактная строка для списка аналогов', () => {
    const { container } = render(<SupportPriceInline substanceId="nac" prefix="Упаковка" />);
    const text = container.textContent || '';
    expect(text).toContain('Упаковка: от');
    const cheapest = verifiedOffersFor('nac')[0];
    expect(text).toContain(PRICE_SOURCE_LABEL[cheapest.source]);
    expect(text).toContain(dateRu(PRICE_CHECKED_AT));

    const { container: empty } = render(<SupportPriceInline substanceId="ashwagandha" />);
    expect(empty.querySelector('[data-price-inline="empty"]')).toBeTruthy();
    expect(empty.textContent).toContain('нет данных');
  });

  it('форматтеры', () => {
    expect(moneyRu(1717)).toBe('1 717');
    expect(moneyRu(420)).toBe('420');
    expect(dateRu('2026-12-13')).toBe('13.12.2026');
  });
});
