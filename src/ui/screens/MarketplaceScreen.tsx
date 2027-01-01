/**
 * MarketplaceScreen — витрина и корзина (Lumen Ledger v2, волна W2d).
 * Только kit/токены: ScreenHeader, Icon, LxBadge/LxButton-классы; без hex-палитры
 * механизмов (тона — data-атрибуты → var(--chart-*) в styles.css §127.24).
 * Функциональность сохранена: localStorage `supportCart`, фильтр/сортировка/поиск
 * (поиск — только native), партнёрские ссылки generateAffiliateLink.
 */
import React, { useEffect, useState, useMemo } from 'react';
import { MOCK_MARKETPLACE_DB, getBestPrice, generateAffiliateLink } from '../../engines/marketplace.engine';
import type { MarketplaceItem, PurchaseOption } from '../../core/types';
import { isNativeApp } from '../../core/app-platform';
import { copyOrShareText, shareOutcomeLabel, type ApkShareOutcome } from '../../core/apk-share';
import { Icon, LxBadge, ScreenHeader, type IconName } from '../kit';

type CategoryFilter = 'all' | 'pharma' | 'supplement' | 'vitamin';
type SortMode = 'price' | 'category' | 'name';
type ShopTab = 'catalog' | 'cart';

/** Позиция корзины в localStorage `supportCart` (общий ключ с экраном поддержки). */
export interface CartEntry {
  id: string;
  name: string;
  dose?: string;
  timing?: string;
}

const CART_KEY = 'supportCart';

const CATEGORY_LABELS: Record<CategoryFilter, string> = {
  all: 'Все',
  pharma: 'Фарма',
  supplement: 'Добавки',
  vitamin: 'Витамины',
};

const CATEGORY_ICON: Record<string, IconName> = {
  pharma: 'pill',
  supplement: 'flask',
  vitamin: 'leaf',
};

const MECHANISM_LABELS: Record<string, string> = {
  cardio: 'Сердце',
  hepatic: 'Печень',
  renal: 'Почки',
  neuro: 'Нейро',
  endocrine: 'Эндокринная',
  hematologic: 'Кровь',
  reproductive: 'Репродуктивная',
  glucose: 'Глюкоза',
};

function mechanismPrefix(mechanism: string): string {
  return mechanism.split('_')[0];
}

function mechanismLabel(mechanism: string): string {
  const prefix = mechanismPrefix(mechanism);
  return MECHANISM_LABELS[prefix] || prefix;
}

/** Безопасное чтение корзины: битый JSON / чужие записи не роняют экран. */
export function readMarketplaceCart(): CartEntry[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(CART_KEY) || '[]');
    if (!Array.isArray(raw)) return [];
    const out: CartEntry[] = [];
    for (const entry of raw) {
      if (!entry || typeof entry !== 'object') continue;
      const rec = entry as Record<string, unknown>;
      if (typeof rec.id !== 'string' || typeof rec.name !== 'string') continue;
      if (!rec.id || !rec.name) continue;
      out.push({
        id: rec.id,
        name: rec.name,
        dose: typeof rec.dose === 'string' && rec.dose ? rec.dose : undefined,
        timing: typeof rec.timing === 'string' && rec.timing ? rec.timing : undefined,
      });
    }
    return out;
  } catch {
    return [];
  }
}

function writeMarketplaceCart(cart: CartEntry[]): void {
  try {
    localStorage.setItem(CART_KEY, JSON.stringify(cart));
  } catch {
    /* quota — корзина остаётся в памяти сессии */
  }
}

/** Текст «Поделиться списком» — без эмодзи (требование W2d). */
export function marketplaceShareText(cart: CartEntry[]): string {
  const lines = cart.map((c) => `• ${c.name}${c.dose ? ` (${c.dose})` : ''}`);
  return `Мой список покупок:\n${lines.join('\n')}`;
}

export const MarketplaceScreen: React.FC = () => {
  const [items, setItems] = useState<MarketplaceItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [filter, setFilter] = useState<CategoryFilter>('all');
  const [sort, setSort] = useState<SortMode>('category');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [shopTab, setShopTab] = useState<ShopTab>('catalog');
  const [query, setQuery] = useState('');
  const [cart, setCart] = useState<CartEntry[]>(() => readMarketplaceCart());
  const [shareStatus, setShareStatus] = useState('');

  useEffect(() => {
    setLoading(false);
    setItems(MOCK_MARKETPLACE_DB);
  }, []);

  const updateCart = (newCart: CartEntry[]) => {
    setCart(newCart);
    writeMarketplaceCart(newCart);
  };

  const removeFromCart = (idx: number) => {
    const next = cart.filter((_, i) => i !== idx);
    updateCart(next);
    setShareStatus('');
  };

  const toggleCartItem = (item: MarketplaceItem) => {
    const existing = cart.some((c) => c.id === item.id);
    if (existing) {
      updateCart(cart.filter((c) => c.id !== item.id));
    } else {
      updateCart([...cart, { id: item.id, name: item.name, dose: item.dailyDose, timing: '' }]);
    }
    setShareStatus('');
  };

  const shareCart = async () => {
    try {
      const outcome: ApkShareOutcome = await copyOrShareText(marketplaceShareText(cart), 'Список покупок');
      setShareStatus(shareOutcomeLabel(outcome, 'ru'));
    } catch {
      setShareStatus('Не удалось поделиться');
    }
  };

  const filtered = useMemo(() => {
    let list = filter === 'all' ? items : items.filter((i) => i.category === filter);
    const q = query.trim().toLowerCase();
    if (q) list = list.filter((i) => i.name.toLowerCase().includes(q));
    return [...list].sort((a, b) => {
      if (sort === 'price') {
        const pa = getBestPrice(a.purchaseOptions)?.price ?? Infinity;
        const pb = getBestPrice(b.purchaseOptions)?.price ?? Infinity;
        return pa - pb;
      }
      if (sort === 'category') return a.category.localeCompare(b.category) || a.name.localeCompare(b.name);
      return a.name.localeCompare(b.name);
    });
  }, [items, filter, sort, query]);

  const nativeUi = isNativeApp();

  if (loading) {
    return (
      <div className="screen marketplace market-root w2d-market">
        <div className="market-loading" role="status">
          <Icon name="bag" size={22} />
          <span>Загрузка Маркетплейс…</span>
        </div>
      </div>
    );
  }

  return (
    <div className="screen marketplace market-root w2d-market">
      <ScreenHeader
        className="market-head"
        overline="Витрина"
        title="Магазин"
        subtitle={`${items.length} товаров · лучшие цены · партнёрские ссылки`}
        actions={
          <LxBadge plain className="market-found-count">
            {filtered.length} найдено
          </LxBadge>
        }
      />

      <div className="market-tabs lx-rail" role="tablist" aria-label="Разделы магазина">
        <button
          type="button"
          role="tab"
          aria-selected={shopTab === 'catalog'}
          className="market-tab lx-rail__item"
          data-active={shopTab === 'catalog'}
          onClick={() => setShopTab('catalog')}
        >
          <Icon name="grid" size={16} />
          <span>Каталог</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={shopTab === 'cart'}
          className="market-tab lx-rail__item"
          data-active={shopTab === 'cart'}
          onClick={() => setShopTab('cart')}
        >
          <Icon name="cart" size={16} />
          <span>Корзина</span>
          {cart.length > 0 && <span className="market-count lx-rail__badge lx-num">{cart.length}</span>}
        </button>
      </div>

      {shopTab === 'catalog' && (
        <div className="market-body">
          <div className="market-filters">
            {nativeUi && (
              <div className="market-search">
                <span className="market-search__icon" aria-hidden="true">
                  <Icon name="search" size={16} />
                </span>
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Поиск по названию..."
                  aria-label="Поиск по каталогу"
                  className="market-search__input"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    aria-label="Очистить поиск"
                    className="market-search__clear lx-btn lx-btn--ghost lx-btn--icon"
                  >
                    <Icon name="x" size={15} />
                  </button>
                )}
              </div>
            )}
            <div className="market-filter-row" role="group" aria-label="Категории товаров">
              {(Object.keys(CATEGORY_LABELS) as CategoryFilter[]).map((key) => {
                const active = filter === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setFilter(key)}
                    className="market-filter w2d-chip"
                    data-active={active}
                    aria-pressed={active}
                  >
                    {CATEGORY_LABELS[key]}
                  </button>
                );
              })}
            </div>
            <div className="market-sortbar">
              <span className="market-sortbar__count">
                Найдено <b className="lx-num">{filtered.length}</b>
              </span>
              <div className="market-sortbar__modes" role="group" aria-label="Сортировка">
                {(
                  [
                    ['price', 'Цена'],
                    ['category', 'Категория'],
                    ['name', 'Название'],
                  ] as [SortMode, string][]
                ).map(([mode, label]) => {
                  const active = sort === mode;
                  return (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setSort(mode)}
                      className="market-sort w2d-chip w2d-chip--sm"
                      data-active={active}
                      aria-pressed={active}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="market-list">
            {filtered.map((item) => {
              const best = getBestPrice(item.purchaseOptions);
              const isExpanded = expandedId === item.id;
              const inCart = cart.some((c) => c.id === item.id);
              const cat = item.category;
              return (
                <div key={item.id} className="market-card" data-expanded={isExpanded} data-cat={cat} data-cart={inCart}>
                  <div className="market-card__rule" aria-hidden="true" />
                  <div
                    className="market-card__head"
                    role="button"
                    tabIndex={0}
                    aria-expanded={isExpanded}
                    aria-label={`${item.name} — подробнее`}
                    onClick={() => setExpandedId(isExpanded ? null : item.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setExpandedId(isExpanded ? null : item.id);
                      }
                    }}
                  >
                    <span className="market-card__icon" aria-hidden="true">
                      <Icon name={CATEGORY_ICON[cat] || 'pill'} size={15} />
                    </span>
                    <span className="market-card__title-wrap">
                      <span className="market-card__title">{item.name}</span>
                      <span className="market-card__badges">
                        <span className="market-card__cat">{CATEGORY_LABELS[cat as CategoryFilter] || cat}</span>
                        {best && (
                          <span className="market-best">
                            от {best.price} {best.currency}
                          </span>
                        )}
                      </span>
                    </span>
                    <span className="market-card__chev" aria-hidden="true">
                      <Icon name="chevronDown" size={14} />
                    </span>
                  </div>

                  {item.dailyDose && (
                    <div className="market-card__dose">
                      <span className="market-card__dose-dot" aria-hidden="true" />
                      <span>{item.dailyDose}</span>
                    </div>
                  )}
                  {item.mechanisms && item.mechanisms.length > 0 && (
                    <div className="market-card__mechs">
                      {item.mechanisms.map((m) => (
                        <span key={m} className="market-mech" data-mech={mechanismPrefix(m)}>
                          {mechanismLabel(m)}
                        </span>
                      ))}
                    </div>
                  )}
                  {item.synergy && (
                    <div className="market-card__synergy">
                      <Icon name="zap" size={13} />
                      <span>{item.synergy}</span>
                    </div>
                  )}

                  {isExpanded && (
                    <div className="market-offers">
                      <div className="market-offers__label">Где купить</div>
                      {item.purchaseOptions.map((opt: PurchaseOption, idx: number) => {
                        const isBest = Boolean(best && opt.platform === best.platform && opt.price === best.price);
                        return (
                          <div key={`${opt.platform}-${idx}`} className="market-offer">
                            <span className="market-offer__info">
                              <span className="market-offer__platform">{opt.platform}</span>
                              <span className="market-offer__price">
                                {opt.price} {opt.currency}
                              </span>
                              {isBest && (
                                <LxBadge tone="accent" plain className="market-offer__best" icon="check">
                                  Лучшая
                                </LxBadge>
                              )}
                            </span>
                            <a
                              href={generateAffiliateLink(opt)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="market-buy"
                            >
                              <span>Купить</span>
                              <Icon name="chevronRight" size={13} />
                            </a>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <div className="market-card__actions">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleCartItem(item);
                      }}
                      className={'market-add w2d-btn' + (inCart ? ' market-add--in w2d-btn--danger' : ' w2d-btn--soft')}
                      aria-pressed={inCart}
                    >
                      <Icon name={inCart ? 'x' : 'plus'} size={14} />
                      <span>{inCart ? 'Убрать из корзины' : 'В корзину'}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {filtered.length === 0 && (
            <div className="market-empty">
              <span className="market-empty__icon" aria-hidden="true">
                <Icon name="search" size={26} />
              </span>
              <span className="market-empty__title">Ничего не найдено</span>
              <span className="market-empty__text">Попробуйте сменить фильтр или сортировку</span>
            </div>
          )}
        </div>
      )}

      {shopTab === 'cart' && (
        <div className="market-body market-cart">
          <div className="market-cart__bar">
            <span className="market-cart__count">{cart.length} позиций в корзине</span>
            {cart.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  updateCart([]);
                  setShareStatus('');
                }}
                className="w2d-btn w2d-btn--danger w2d-btn--sm"
              >
                Очистить
              </button>
            )}
          </div>
          {cart.length === 0 ? (
            <div className="market-empty market-empty--cart">
              <span className="market-empty__icon" aria-hidden="true">
                <Icon name="cart" size={28} />
              </span>
              <span className="market-empty__title">Корзина пуста</span>
              <span className="market-empty__text">
                Добавьте препараты из каталога или из плана поддержки — соберём список покупок
              </span>
              <button type="button" onClick={() => setShopTab('catalog')} className="w2d-btn w2d-btn--primary">
                <span>Перейти в каталог</span>
                <Icon name="chevronRight" size={14} />
              </button>
            </div>
          ) : (
            <>
              <div className="market-cart__list">
                {cart.map((item, idx) => (
                  <div key={`${item.id}-${idx}`} className="market-cart__item">
                    <span className="market-cart__item-icon" aria-hidden="true">
                      <Icon name="pill" size={17} />
                    </span>
                    <span className="market-cart__item-text">
                      <span className="market-cart__item-name">{item.name}</span>
                      <span className="market-cart__item-meta">
                        {item.dose || '—'}
                        {item.timing ? ` · ${item.timing}` : ''}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => removeFromCart(idx)}
                      className="w2d-btn w2d-btn--danger w2d-btn--sm"
                      aria-label={`Удалить ${item.name}`}
                    >
                      <Icon name="trash" size={13} />
                      <span>Удалить</span>
                    </button>
                  </div>
                ))}
              </div>
              <div className="market-cart__total">
                <div className="market-cart__total-row">
                  <span className="market-cart__total-label">Итого</span>
                  <span className="market-cart__total-value lx-num">
                    {cart.length} <span>шт</span>
                  </span>
                </div>
                <div className="market-cart__divider" aria-hidden="true" />
                <div className="market-cart__actions">
                  <button
                    type="button"
                    onClick={() => void shareCart()}
                    className="w2d-btn w2d-btn--primary market-share"
                  >
                    <Icon name="share" size={14} />
                    <span>Поделиться списком</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      updateCart([]);
                      setShareStatus('');
                    }}
                    className="w2d-btn w2d-btn--danger"
                    aria-label="Очистить корзину"
                  >
                    <Icon name="trash" size={14} />
                  </button>
                </div>
                {shareStatus && (
                  <div className="market-cart__status" role="status">
                    {shareStatus}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
