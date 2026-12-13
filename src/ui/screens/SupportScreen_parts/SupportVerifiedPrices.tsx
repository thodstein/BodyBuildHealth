/**
 * SupportVerifiedPrices.tsx — цены у продавцов с источником и датой проверки.
 *
 * Зачем: смета курса должна опираться на реальные карточки товаров, а не на «примерно 500 ₽».
 * Данные берутся только из `src/data/support-prices-verified.ts` (снимок витрин с датой).
 *
 * Что показываем честно:
 *  - источник (Wildberries / Ozon / apteka.ru), дату и ссылку на карточку;
 *  - цену упаковки и ₽/единицу — только если количество есть в названии карточки;
 *  - если записей нет — «нет данных», без подстановки оценки.
 */
import React from 'react';
import { S } from './SupportShared';
import {
  PRICE_CHECKED_AT,
  PRICE_SOURCE_LABEL,
  PRICE_SOURCE_STATUS,
  packLabelRu,
  unitPriceRub,
  verifiedOffersFor,
  type VerifiedOffer,
} from '../../../data/support-prices-verified';

const SOURCE_COLOR: Record<string, string> = {
  wildberries: '#c084fc',
  ozon: '#60a5fa',
  apteka: '#34d399',
  eapteka: '#f472b6',
  usmall: '#fbbf24',
};

export function dateRu(iso: string): string {
  const [y, m, d] = (iso || '').split('-');
  if (!y || !m || !d) return iso || '';
  return `${d}.${m}.${y}`;
}

export function moneyRu(v: number): string {
  const n = Math.round(v);
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

export function unitPriceText(offer: VerifiedOffer): string | null {
  const up = unitPriceRub(offer);
  if (up === null) return null;
  const pack = packLabelRu(offer);
  const value = up >= 100 ? moneyRu(up) : up.toFixed(2).replace('.', ',');
  return `≈ ${value} ₽ за 1 ед.${pack ? ` · ${pack}` : ''}`;
}

function OfferRow({ offer }: { offer: VerifiedOffer }) {
  const color = SOURCE_COLOR[offer.source] || '#9ca3af';
  const pack = packLabelRu(offer);
  const unit = unitPriceText(offer);
  return (
    <a
      data-price-offer="1"
      data-price-source={offer.source}
      href={offer.url}
      target="_blank"
      rel="noopener noreferrer"
      style={{
        display: 'block',
        padding: '8px 10px',
        borderRadius: 10,
        background: 'rgba(255,255,255,0.03)',
        border: '1px solid rgba(255,255,255,0.07)',
        textDecoration: 'none',
        color: 'inherit',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
        <span
          data-price-source={offer.source}
          style={{
            fontSize: 9,
            fontWeight: 800,
            padding: '2px 6px',
            borderRadius: 6,
            color,
            background: `${color}1a`,
            border: `1px solid ${color}44`,
          }}
        >
          {PRICE_SOURCE_LABEL[offer.source]}
        </span>
        <span style={{ fontSize: 14, fontWeight: 900, color: '#fff' }}>{moneyRu(offer.priceRub)} ₽</span>
        {offer.priceNote ? (
          <span data-price-note="1" style={{ fontSize: 9, color: 'rgba(255,255,255,0.55)' }}>
            {offer.priceNote}
          </span>
        ) : null}
        {offer.listPriceRub && offer.listPriceRub > offer.priceRub ? (
          <span
            style={{ fontSize: 9, color: 'rgba(255,255,255,0.35)', textDecoration: 'line-through' }}
            title="цена продавца до скидки, не проверенная история"
          >
            было {moneyRu(offer.listPriceRub)} ₽
          </span>
        ) : null}
        <span style={{ marginLeft: 'auto', fontSize: 9, fontWeight: 700, color: 'rgba(255,255,255,0.45)' }}>
          открыть ↗
        </span>
      </div>
      <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.85)', lineHeight: 1.35, marginTop: 4 }}>{offer.title}</div>
      <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.5)', marginTop: 3, lineHeight: 1.35 }}>
        {pack ? `упаковка: ${pack}` : 'количество не распознано из названия'}
        {unit ? ` · ${unit}` : ' · ₽/единица не считается'}
        {` · проверено ${dateRu(offer.checkedAt)}`}
      </div>
    </a>
  );
}

export interface SupportVerifiedPricesProps {
  substanceId: string;
  nameRu?: string;
  /** Сколько предложений показывать (по умолчанию 3, дешёвые сверху). */
  max?: number;
}

/** Карточка «Цены продавцов» для точечного расчёта дозы. */
export const SupportVerifiedPrices: React.FC<SupportVerifiedPricesProps> = ({ substanceId, nameRu, max = 3 }) => {
  const limit = Number.isFinite(max) && max > 0 ? Math.floor(max) : 3;
  const offers = verifiedOffersFor(substanceId).slice(0, limit);
  const checkedAt = offers.length > 0 ? offers[0].checkedAt : PRICE_CHECKED_AT;
  const blocked = (Object.keys(PRICE_SOURCE_STATUS) as Array<keyof typeof PRICE_SOURCE_STATUS>)
    .map((id) => PRICE_SOURCE_STATUS[id])
    .filter((s) => s.status === 'blocked');

  return (
    <div
      data-verified-prices="1"
      data-price-count={offers.length}
      style={{ ...S.card, border: '1px solid rgba(192,132,252,0.22)', background: 'rgba(192,132,252,0.05)' }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 6 }}>
        <div style={{ fontSize: 10, fontWeight: 800, color: '#c084fc' }}>🛒 Цены продавцов</div>
        <span
          data-price-date="1"
          style={{
            fontSize: 9,
            padding: '2px 6px',
            borderRadius: 6,
            background: 'rgba(255,255,255,0.06)',
            color: 'rgba(255,255,255,0.7)',
          }}
        >
          проверено {dateRu(checkedAt)}
        </span>
        {nameRu ? (
          <span style={{ fontSize: 9, color: 'rgba(255,255,255,0.45)', marginLeft: 'auto' }}>{nameRu}</span>
        ) : null}
      </div>

      {offers.length === 0 ? (
        <div data-price-empty="1" style={{ fontSize: 10, color: 'var(--text-dim)', lineHeight: 1.45 }}>
          Цены не проверены — <b>нет данных</b>. Приблизительные суммы в других блоках не являются ценой продавца.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {offers.map((o) => (
            <OfferRow key={o.url} offer={o} />
          ))}
        </div>
      )}

      <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.42)', marginTop: 6, lineHeight: 1.45 }}>
        Цена витрины на дату проверки, не оферта: продавец может изменить её в любой момент. Сравниваются разные
        продукты с разной дозой в капсуле — это пример формы, а не рекомендация бренда.
      </div>
      {blocked.length > 0 && (
        <div
          data-price-blocked="1"
          style={{ fontSize: 9, color: 'rgba(245,158,11,0.85)', marginTop: 4, lineHeight: 1.45 }}
        >
          {blocked.map((s) => `Не снято: ${s.note}`).join(' ')}
        </div>
      )}
    </div>
  );
};

export interface SupportPriceInlineProps {
  substanceId: string;
  /** Приставка перед ценой, например «замена». */
  prefix?: string;
}

/** Компактная строка цены для списков сравнения. */
export const SupportPriceInline: React.FC<SupportPriceInlineProps> = ({ substanceId, prefix }) => {
  const offers = verifiedOffersFor(substanceId);
  if (offers.length === 0) {
    return (
      <span data-price-inline="empty" style={{ fontSize: 9, color: 'var(--text-dim)' }}>
        {prefix ? `${prefix}: ` : ''}цены нет данных
      </span>
    );
  }
  const cheapest = offers[0];
  const pack = packLabelRu(cheapest);
  return (
    <a
      data-price-inline="ok"
      data-price-source={cheapest.source}
      href={cheapest.url}
      target="_blank"
      rel="noopener noreferrer"
      style={{ fontSize: 9, color: 'rgba(255,255,255,0.55)', textDecoration: 'none' }}
    >
      {prefix ? `${prefix}: ` : ''}от <b style={{ color: '#fff' }}>{moneyRu(cheapest.priceRub)} ₽</b>
      {pack ? ` за ${pack}` : ' за упаковку'} · {PRICE_SOURCE_LABEL[cheapest.source]} {dateRu(cheapest.checkedAt)}
      {cheapest.priceNote ? ` (${cheapest.priceNote})` : ''} ↗
    </a>
  );
};

export default SupportVerifiedPrices;
