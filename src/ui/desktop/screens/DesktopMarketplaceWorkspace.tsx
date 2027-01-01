/**
 * DesktopMarketplaceWorkspace.tsx — desktop-раскладка экрана «Магазин»
 * (W5-45): list-detail — слева каталог с поиском, категориями и сортировкой,
 * справа детали выбранного товара и сравнение до 3 позиций. Данные и цены —
 * только из `marketplace.engine` (`MOCK_MARKETPLACE_DB`, `getBestPrice`,
 * `generateAffiliateLink`). Тексты — RU/EN через `pick(locale, ...)`.
 * «Классический вид» (`data-desktop-classic-toggle`) монтирует legacy-экран
 * (`children`); в нативной раскладке children не монтируется.
 */
import React, { useMemo, useState } from 'react';
import type { MarketplaceItem } from '../../../core/types';
import { MOCK_MARKETPLACE_DB, generateAffiliateLink, getBestPrice } from '../../../engines/marketplace.engine';
import { pick, useLocale, type Locale } from '../../../data/interactions-labels';
import { DesktopScreenShell, type DesktopScreenWrapperProps } from '../DesktopScreenShell';
import { DesktopEmptyState } from '../DesktopEmptyState';
import { DesktopIcon } from '../DesktopIcons';
import './DesktopMarketplaceWorkspace.css';

export type DesktopMarketplaceWorkspaceProps = DesktopScreenWrapperProps;

const MAX_COMPARE = 3;
const ALL_CATEGORIES = 'all';
const CATEGORIES: string[] = [ALL_CATEGORIES, ...Array.from(new Set(MOCK_MARKETPLACE_DB.map((item) => item.category)))];

type SortMode = 'price' | 'name';

const CATEGORY_LABELS: Record<string, { ru: string; en: string }> = {
  pharma: { ru: 'Фарма', en: 'Pharma' },
  supplement: { ru: 'Добавки', en: 'Supplements' },
  vitamin: { ru: 'Витамины', en: 'Vitamins' },
};

const MECHANISM_LABELS: Record<string, { ru: string; en: string }> = {
  cardio: { ru: 'Сердце', en: 'Heart' },
  hepatic: { ru: 'Печень', en: 'Liver' },
  renal: { ru: 'Почки', en: 'Kidneys' },
  neuro: { ru: 'Нейро', en: 'Neuro' },
  endocrine: { ru: 'Эндокринная', en: 'Endocrine' },
  hematologic: { ru: 'Кровь', en: 'Blood' },
  reproductive: { ru: 'Репродуктивная', en: 'Reproductive' },
  glucose: { ru: 'Глюкоза', en: 'Glucose' },
};

function categoryLabel(locale: Locale, category: string): string {
  if (category === ALL_CATEGORIES) return pick(locale, 'Все', 'All');
  const known = CATEGORY_LABELS[category];
  return known ? pick(locale, known.ru, known.en) : category;
}

function mechanismLabel(locale: Locale, mechanism: string): string {
  const prefix = mechanism.split('_')[0];
  const known = MECHANISM_LABELS[prefix];
  return known ? pick(locale, known.ru, known.en) : prefix;
}

function formatPrice(price: number, currency: string): string {
  return `${price} ${currency}`;
}

function itemSearchText(locale: Locale, item: MarketplaceItem): string {
  return [item.name, item.dailyDose ?? '', categoryLabel(locale, item.category)].join(' ').toLowerCase();
}

export const DesktopMarketplaceWorkspace: React.FC<DesktopScreenWrapperProps> = ({ children, onBackHub, actions }) => {
  const locale = useLocale();
  const [classic, setClassic] = useState(false);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<string>(ALL_CATEGORIES);
  const [sort, setSort] = useState<SortMode>('price');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [compareLimit, setCompareLimit] = useState(false);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = MOCK_MARKETPLACE_DB.filter((item) => {
      if (category !== ALL_CATEGORIES && item.category !== category) return false;
      if (!q) return true;
      return itemSearchText(locale, item).includes(q);
    });
    return list.sort((a, b) => {
      if (sort === 'price') {
        const pa = getBestPrice(a.purchaseOptions)?.price ?? Number.POSITIVE_INFINITY;
        const pb = getBestPrice(b.purchaseOptions)?.price ?? Number.POSITIVE_INFINITY;
        if (pa !== pb) return pa - pb;
      }
      return a.name.localeCompare(b.name, locale);
    });
  }, [category, locale, query, sort]);

  const selectedItem = useMemo(
    () => (selectedId ? (MOCK_MARKETPLACE_DB.find((item) => item.id === selectedId) ?? null) : null),
    [selectedId],
  );

  const compareItems = useMemo(
    () =>
      compareIds
        .map((id) => MOCK_MARKETPLACE_DB.find((item) => item.id === id))
        .filter((item): item is MarketplaceItem => Boolean(item)),
    [compareIds],
  );

  const toggleCompare = (id: string) => {
    setCompareLimit(false);
    if (compareIds.includes(id)) {
      setCompareIds(compareIds.filter((itemId) => itemId !== id));
      return;
    }
    if (compareIds.length >= MAX_COMPARE) {
      setCompareLimit(true);
      return;
    }
    setCompareIds([...compareIds, id]);
  };

  const removeCompare = (id: string) => {
    setCompareIds((prev) => prev.filter((itemId) => itemId !== id));
    setCompareLimit(false);
  };

  const clearCompare = () => {
    setCompareIds([]);
    setCompareLimit(false);
  };

  const resetFilters = () => {
    setQuery('');
    setCategory(ALL_CATEGORIES);
  };

  const classicToggle = (
    <button
      type="button"
      className="d-market-btn d-market-classic-toggle"
      data-desktop-classic-toggle=""
      aria-pressed={classic}
      onClick={() => setClassic((prev) => !prev)}
    >
      {pick(locale, 'Классический вид', 'Classic view')}
    </button>
  );

  return (
    <DesktopScreenShell section="marketplace" titleRu="Магазин" titleEn="Store" onBackHub={onBackHub} actions={actions}>
      {classic ? (
        <div className="d-market-classic" data-desktop-layout="marketplace-classic">
          <div className="d-market-classic-bar">{classicToggle}</div>
          <div className="d-market-classic-body">{children}</div>
        </div>
      ) : (
        <div className="d-market" data-desktop-layout="marketplace">
          <section className="d-market-list-pane" aria-label={pick(locale, 'Каталог товаров', 'Product catalog')}>
            <div className="d-market-controls">
              <div className="d-market-topline">
                <div className="d-market-search-wrap">
                  <span className="d-market-search-icon" aria-hidden="true">
                    <DesktopIcon name="search" size={16} />
                  </span>
                  <input
                    type="search"
                    className="d-market-search"
                    data-market-search=""
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder={pick(locale, 'Поиск по названию или категории…', 'Search by name or category…')}
                    aria-label={pick(locale, 'Поиск по каталогу', 'Search the catalog')}
                    autoComplete="off"
                  />
                  {query ? (
                    <button
                      type="button"
                      className="d-market-search-clear"
                      data-market-search-clear=""
                      onClick={() => setQuery('')}
                      aria-label={pick(locale, 'Очистить поиск', 'Clear search')}
                    >
                      <DesktopIcon name="close" size={14} />
                    </button>
                  ) : null}
                </div>
                <span className="d-market-count" data-market-count="" aria-live="polite">
                  {pick(locale, `Найдено: ${filteredItems.length}`, `Found: ${filteredItems.length}`)}
                </span>
                {classicToggle}
              </div>

              <div className="d-market-filter-row">
                <div className="d-market-chips" role="group" aria-label={pick(locale, 'Категории', 'Categories')}>
                  {CATEGORIES.map((key) => (
                    <button
                      key={key}
                      type="button"
                      className="d-market-chip"
                      data-market-category={key}
                      aria-pressed={category === key}
                      onClick={() => setCategory(key)}
                    >
                      {categoryLabel(locale, key)}
                    </button>
                  ))}
                </div>
                <div className="d-market-sort" role="group" aria-label={pick(locale, 'Сортировка', 'Sort')}>
                  {(['price', 'name'] as SortMode[]).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      className="d-market-sort-btn"
                      data-market-sort={mode}
                      aria-pressed={sort === mode}
                      onClick={() => setSort(mode)}
                    >
                      {mode === 'price' ? pick(locale, 'Цена', 'Price') : pick(locale, 'Название', 'Name')}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {filteredItems.length > 0 ? (
              <ul className="d-market-list" data-market-list="" aria-label={pick(locale, 'Товары', 'Products')}>
                {filteredItems.map((item) => {
                  const best = getBestPrice(item.purchaseOptions);
                  const inCompare = compareIds.includes(item.id);
                  const isSelected = selectedId === item.id;
                  const description = item.dailyDose ?? item.synergy ?? '';
                  const offersCount = item.purchaseOptions.length;
                  return (
                    <li
                      key={item.id}
                      className={'d-market-item' + (isSelected ? ' is-selected' : '')}
                      data-market-item={item.id}
                      data-selected={isSelected ? 'true' : undefined}
                    >
                      <button
                        type="button"
                        className="d-market-item-select"
                        data-market-select={item.id}
                        aria-current={isSelected ? 'true' : undefined}
                        onClick={() => setSelectedId(item.id)}
                      >
                        <span className="d-market-item-top">
                          <span className="d-market-item-name">{item.name}</span>
                          <span
                            className={'d-market-item-price' + (best ? '' : ' d-market-item-price--none')}
                            data-market-best-price=""
                          >
                            {best
                              ? `${pick(locale, 'от', 'from')} ${formatPrice(best.price, best.currency)}`
                              : pick(locale, 'нет предложений', 'no offers')}
                          </span>
                        </span>
                        <span className="d-market-item-meta">
                          <span className="d-market-tag" data-category={item.category}>
                            {categoryLabel(locale, item.category)}
                          </span>
                          {offersCount > 0 ? (
                            <span className="d-market-item-offers">
                              {pick(locale, `Предложений: ${offersCount}`, `Offers: ${offersCount}`)}
                            </span>
                          ) : null}
                        </span>
                        {description ? <span className="d-market-item-desc">{description}</span> : null}
                      </button>
                      <div className="d-market-item-side">
                        <button
                          type="button"
                          className="d-market-compare-btn"
                          data-market-compare={item.id}
                          aria-pressed={inCompare}
                          aria-label={pick(locale, `Сравнить: ${item.name}`, `Compare: ${item.name}`)}
                          onClick={() => toggleCompare(item.id)}
                        >
                          <DesktopIcon name={inCompare ? 'check' : 'plus'} size={13} />
                          <span>
                            {inCompare ? pick(locale, 'В сравнении', 'Comparing') : pick(locale, 'Сравнить', 'Compare')}
                          </span>
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <div className="d-market-list-empty" data-market-empty="">
                <DesktopEmptyState
                  icon={<DesktopIcon name="search" size={24} />}
                  title={pick(locale, 'Ничего не найдено', 'Nothing found')}
                  description={pick(
                    locale,
                    'Попробуйте изменить запрос или категорию.',
                    'Try changing the query or category.',
                  )}
                  action={
                    <button type="button" className="d-market-btn" onClick={resetFilters}>
                      {pick(locale, 'Сбросить фильтры', 'Reset filters')}
                    </button>
                  }
                />
              </div>
            )}
          </section>

          <aside
            className="d-market-detail"
            data-market-detail=""
            aria-label={pick(locale, 'Товар и сравнение', 'Product and comparison')}
          >
            <section className="d-market-detail-card" aria-label={pick(locale, 'Детали товара', 'Product details')}>
              {selectedItem ? (
                <>
                  <div className="d-market-detail-head">
                    <h2 className="d-market-detail-title">{selectedItem.name}</h2>
                    <span className="d-market-tag" data-category={selectedItem.category}>
                      {categoryLabel(locale, selectedItem.category)}
                    </span>
                  </div>
                  <dl className="d-market-facts">
                    {selectedItem.dailyDose ? (
                      <div className="d-market-fact">
                        <dt>{pick(locale, 'Приём', 'Dose')}</dt>
                        <dd>{selectedItem.dailyDose}</dd>
                      </div>
                    ) : null}
                    {selectedItem.mechanisms && selectedItem.mechanisms.length > 0 ? (
                      <div className="d-market-fact">
                        <dt>{pick(locale, 'Механизмы', 'Mechanisms')}</dt>
                        <dd className="d-market-mechs">
                          {selectedItem.mechanisms.map((mechanism) => (
                            <span key={mechanism} className="d-market-tag" data-mechanism={mechanism}>
                              {mechanismLabel(locale, mechanism)}
                            </span>
                          ))}
                        </dd>
                      </div>
                    ) : null}
                    {selectedItem.synergy ? (
                      <div className="d-market-fact">
                        <dt>{pick(locale, 'Синергия', 'Synergy')}</dt>
                        <dd>{selectedItem.synergy}</dd>
                      </div>
                    ) : null}
                  </dl>
                  <div className="d-market-detail-actions">
                    <button
                      type="button"
                      className="d-market-compare-btn"
                      data-market-detail-compare=""
                      aria-pressed={compareIds.includes(selectedItem.id)}
                      aria-label={pick(
                        locale,
                        `Сравнить выбранный товар: ${selectedItem.name}`,
                        `Compare selected product: ${selectedItem.name}`,
                      )}
                      onClick={() => toggleCompare(selectedItem.id)}
                    >
                      <DesktopIcon name={compareIds.includes(selectedItem.id) ? 'check' : 'plus'} size={13} />
                      <span>
                        {compareIds.includes(selectedItem.id)
                          ? pick(locale, 'В сравнении', 'Comparing')
                          : pick(locale, 'Сравнить', 'Compare')}
                      </span>
                    </button>
                  </div>
                  <h3 className="d-market-subtitle">
                    {pick(locale, 'Предложения', 'Offers')}{' '}
                    <span className="d-market-subtitle-count">{selectedItem.purchaseOptions.length}</span>
                  </h3>
                  {selectedItem.purchaseOptions.length > 0 ? (
                    <ul className="d-market-offers" data-market-offers="">
                      {selectedItem.purchaseOptions.map((option, index) => {
                        const best = getBestPrice(selectedItem.purchaseOptions);
                        const isBest = Boolean(
                          best && option.platform === best.platform && option.price === best.price,
                        );
                        return (
                          <li
                            key={`${option.platform}-${option.price}-${index}`}
                            className="d-market-offer"
                            data-market-offer={option.platform}
                            data-best={isBest ? 'true' : undefined}
                          >
                            <div className="d-market-offer-main">
                              <span className="d-market-offer-top">
                                <span className="d-market-offer-platform">{option.platform}</span>
                                <span className="d-market-offer-price">
                                  {formatPrice(option.price, option.currency)}
                                </span>
                                {isBest ? (
                                  <span className="d-market-badge-best">
                                    {pick(locale, 'Лучшая цена', 'Best price')}
                                  </span>
                                ) : null}
                              </span>
                              <span className="d-market-offer-meta">
                                {pick(locale, 'Доставка', 'Delivery')}: {option.deliveryDays} {pick(locale, 'дн.', 'd')}
                              </span>
                            </div>
                            <a
                              className="d-market-go"
                              data-market-go={option.platform}
                              href={generateAffiliateLink(option)}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={pick(
                                locale,
                                `Перейти к предложению: ${option.platform} — ${selectedItem.name}`,
                                `Go to offer: ${option.platform} — ${selectedItem.name}`,
                              )}
                            >
                              {pick(locale, 'Перейти', 'Go')}
                              <DesktopIcon name="external" size={13} />
                            </a>
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    <p className="d-market-compare-empty">{pick(locale, 'нет предложений', 'no offers')}</p>
                  )}
                </>
              ) : (
                <DesktopEmptyState
                  icon={<DesktopIcon name="marketplace" size={24} />}
                  title={pick(locale, 'Товар не выбран', 'No product selected')}
                  description={pick(
                    locale,
                    'Выберите товар в списке слева, чтобы увидеть предложения и цены.',
                    'Select a product from the list to see offers and prices.',
                  )}
                />
              )}
            </section>

            <section className="d-market-compare" data-market-compare-panel="" aria-labelledby="d-market-compare-title">
              <div className="d-market-compare-head">
                <h3 className="d-market-panel-title" id="d-market-compare-title">
                  {pick(locale, 'Сравнение', 'Comparison')} ({compareItems.length}/{MAX_COMPARE})
                </h3>
                {compareItems.length > 0 ? (
                  <button
                    type="button"
                    className="d-market-compare-clear"
                    data-market-compare-clear=""
                    onClick={clearCompare}
                  >
                    {pick(locale, 'Очистить сравнение', 'Clear comparison')}
                  </button>
                ) : null}
              </div>
              {compareLimit ? (
                <p className="d-market-compare-alert" role="alert" data-market-compare-alert="">
                  {pick(
                    locale,
                    'В сравнении уже 3 товара — уберите один, чтобы добавить новый.',
                    'Comparison already has 3 products — remove one to add another.',
                  )}
                </p>
              ) : null}
              {compareItems.length === 0 ? (
                <p className="d-market-compare-empty" data-market-compare-empty="">
                  {pick(
                    locale,
                    'Сравнение пусто. Добавьте до 3 товаров кнопкой «Сравнить».',
                    'Comparison is empty. Add up to 3 products with the Compare button.',
                  )}
                </p>
              ) : (
                <div className="d-market-compare-scroll">
                  <table
                    className="d-market-compare-table"
                    data-market-compare-table=""
                    aria-label={pick(locale, 'Таблица сравнения товаров', 'Product comparison table')}
                  >
                    <thead>
                      <tr>
                        <th scope="col">{pick(locale, 'Параметр', 'Spec')}</th>
                        {compareItems.map((item) => (
                          <th key={item.id} scope="col" data-market-compare-col={item.id}>
                            <span className="d-market-compare-product">{item.name}</span>
                            <button
                              type="button"
                              className="d-market-compare-remove"
                              data-market-compare-remove={item.id}
                              aria-label={pick(
                                locale,
                                `Убрать из сравнения: ${item.name}`,
                                `Remove from comparison: ${item.name}`,
                              )}
                              onClick={() => removeCompare(item.id)}
                            >
                              <DesktopIcon name="close" size={12} />
                            </button>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      <tr data-market-compare-row="category">
                        <th scope="row">{pick(locale, 'Категория', 'Category')}</th>
                        {compareItems.map((item) => (
                          <td key={item.id}>{categoryLabel(locale, item.category)}</td>
                        ))}
                      </tr>
                      <tr data-market-compare-row="dose">
                        <th scope="row">{pick(locale, 'Приём', 'Dose')}</th>
                        {compareItems.map((item) => (
                          <td key={item.id}>{item.dailyDose ?? '—'}</td>
                        ))}
                      </tr>
                      <tr data-market-compare-row="mechanisms">
                        <th scope="row">{pick(locale, 'Механизмы', 'Mechanisms')}</th>
                        {compareItems.map((item) => (
                          <td key={item.id}>
                            {item.mechanisms && item.mechanisms.length > 0
                              ? item.mechanisms.map((mechanism) => mechanismLabel(locale, mechanism)).join(', ')
                              : '—'}
                          </td>
                        ))}
                      </tr>
                      <tr data-market-compare-row="price">
                        <th scope="row">{pick(locale, 'Лучшая цена', 'Best price')}</th>
                        {compareItems.map((item) => {
                          const best = getBestPrice(item.purchaseOptions);
                          return (
                            <td key={item.id} data-market-compare-price={item.id}>
                              {best
                                ? formatPrice(best.price, best.currency)
                                : pick(locale, 'нет предложений', 'no offers')}
                            </td>
                          );
                        })}
                      </tr>
                      <tr data-market-compare-row="sellers">
                        <th scope="row">{pick(locale, 'Продавцы', 'Sellers')}</th>
                        {compareItems.map((item) => (
                          <td key={item.id}>
                            {item.purchaseOptions.length > 0 ? (
                              <ul className="d-market-sellers">
                                {item.purchaseOptions.map((option, index) => (
                                  <li key={`${option.platform}-${option.price}-${index}`}>
                                    {option.platform} — {formatPrice(option.price, option.currency)}
                                  </li>
                                ))}
                              </ul>
                            ) : (
                              '—'
                            )}
                          </td>
                        ))}
                      </tr>
                      <tr data-market-compare-row="synergy">
                        <th scope="row">{pick(locale, 'Синергия', 'Synergy')}</th>
                        {compareItems.map((item) => (
                          <td key={item.id}>{item.synergy ?? '—'}</td>
                        ))}
                      </tr>
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </aside>
        </div>
      )}
    </DesktopScreenShell>
  );
};

export default DesktopMarketplaceWorkspace;
