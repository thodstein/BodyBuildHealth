import React, { useEffect, useState, useMemo } from 'react';
import { MOCK_MARKETPLACE_DB, getBestPrice, generateAffiliateLink } from '../../engines/marketplace.engine';
import type { MarketplaceItem, PurchaseOption } from '../../core/types';
import { isNativeApp } from '../../core/app-platform';
import { NativeIcon } from '../native/NativeIcons';
import { makeFill } from '../native/accent';

/** Витринный акцент: в APK идёт за темой, в TG/web — фирменный минт. */
const SHOP_ACC = 'var(--shop-accent, #00e68a)';
const SHOP_RGB = 'var(--shop-accent-rgb, 0,230,138)';
// Лениво: прямой вызов на топ-левеле ронял прод-билд (TDZ — makeFill живёт
// в main-чанке; порядок evaluation чанков не гарантирован).
let shopACache: ((alpha: number) => string) | null = null;
const shopA = (alpha: number): string => {
  if (!shopACache) shopACache = makeFill(SHOP_RGB);
  return shopACache(alpha);
};

type CategoryFilter = 'all' | 'pharma' | 'supplement' | 'vitamin';
type SortMode = 'price' | 'category' | 'name';
type ShopTab = 'catalog' | 'cart';

const FONT = "-apple-system, BlinkMacSystemFont, 'SF Pro Display', 'Segoe UI', sans-serif";

const CATEGORY_LABELS: Record<CategoryFilter, string> = {
  all: 'Все', pharma: 'Фарма', supplement: 'Добавки', vitamin: 'Витамины'
};

const MECHANISM_COLORS: Record<string, string> = {
  cardio: '#e74c3c', hepatic: '#f39c12', renal: '#3498db',
  neuro: '#9b59b6', endocrine: '#2ecc71', hematologic: '#e67e22',
  reproductive: '#1abc9c', glucose: '#e91e63'
};

function getMechanismColor(mechanism: string): string {
  const prefix = mechanism.split('_')[0];
  return MECHANISM_COLORS[prefix] || '#95a5a6';
}

function getMechanismLabel(mechanism: string): string {
  const labels: Record<string, string> = {
    cardio: 'Сердце', hepatic: 'Печень', renal: 'Почки',
    neuro: 'Нейро', endocrine: 'Эндокринная', hematologic: 'Кровь',
    reproductive: 'Репродуктивная', glucose: 'Глюкоза'
  };
  const prefix = mechanism.split('_')[0];
  return `${labels[prefix] || prefix}`;
}

export const MarketplaceScreen: React.FC = () => {
  const [items, setItems] = useState<MarketplaceItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [filter, setFilter] = useState<CategoryFilter>('all');
  const [sort, setSort] = useState<SortMode>('category');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [shopTab, setShopTab] = useState<ShopTab>('catalog');
  const [query, setQuery] = useState('');
  const [cart, setCart] = useState<any[]>(() => {
    try { return JSON.parse(localStorage.getItem('supportCart') || '[]'); } catch { return []; }
  });

  useEffect(() => {
    setLoading(false);
    setItems(MOCK_MARKETPLACE_DB);
  }, []);

  const updateCart = (newCart: any[]) => {
    setCart(newCart);
    localStorage.setItem('supportCart', JSON.stringify(newCart));
  };

  const removeFromCart = (idx: number) => {
    const c = [...cart];
    c.splice(idx, 1);
    updateCart(c);
  };

  const filtered = useMemo(() => {
    let list = filter === 'all' ? items : items.filter(i => i.category === filter);
    const q = query.trim().toLowerCase();
    if (q) list = list.filter(i => i.name.toLowerCase().includes(q));
    return list.sort((a, b) => {
      if (sort === 'price') {
        const pa = getBestPrice(a.purchaseOptions)?.price ?? Infinity;
        const pb = getBestPrice(b.purchaseOptions)?.price ?? Infinity;
        return pa - pb;
      }
      if (sort === 'category') return a.category.localeCompare(b.category) || a.name.localeCompare(b.name);
      return a.name.localeCompare(b.name);
    });
  }, [items, filter, sort, query]);

  if (loading) {
    return <div className="screen marketplace ath-scope" style={{ padding: 24, color: 'var(--text, #f8fafc)', fontFamily: FONT }}>Загрузка Маркетплейс…</div>;
  }

  return (
    <div className="screen marketplace market-root ath-scope" style={{ paddingBottom: 0, fontFamily: FONT, background:'transparent' }}>
      {/* premium header */}
      <div className="market-head" style={{ padding:'12px 12px 10px', display:'flex', alignItems:'center', gap:10, background:'var(--surface-1, #12161d)', margin:'-6px -6px 0', borderBottom:'1px solid var(--border-subtle, rgba(255,255,255,0.08))' }}>
        <div style={{ width:34, height:34, borderRadius:'var(--ath-radius-sm, 10px)', background:'var(--accent-soft, rgba(0,230,138,0.14))', border:'1px solid var(--accent-line, rgba(0,230,138,0.35))', display:'flex', alignItems:'center', justifyContent:'center', color:SHOP_ACC }}><NativeIcon name="bag" size={17} /></div>
        <div style={{ flex:1, minWidth:0 }}>
          <h2 style={{ margin:0, fontSize:17, fontWeight:800, color:'var(--text, #f8fafc)', letterSpacing:'-0.02em', lineHeight:1 }}>Магазин</h2>
          <div style={{ fontSize:10, color:'var(--text-dim, rgba(248,250,252,0.68))', fontWeight:600, letterSpacing:'0.02em' }}>{items.length} товаров · лучшие цены · партнёрские ссылки</div>
        </div>
        <span style={{ padding:'5px 10px', borderRadius:999, background:'var(--surface-3, #202733)', border:'1px solid var(--border-subtle, rgba(255,255,255,0.08))', fontSize:10, fontWeight:800, color:'var(--text-secondary, rgba(248,250,252,0.82))' }}>{filtered.length} найдено</span>
      </div>

      {/* Tab pills — premium */}
      <div className="market-tabs" style={{ padding:'10px 12px 8px', display:'flex', gap:8 }}>
        <button onClick={() => setShopTab('catalog')} className="market-tab" data-active={shopTab === 'catalog'} style={{
          flex:1, padding:'11px 12px', borderRadius:12, fontSize:12, fontWeight:800, cursor:'pointer', fontFamily: FONT, letterSpacing:'-0.01em',
          background: shopTab === 'catalog' ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--surface-2, #181d26)',
          border: shopTab === 'catalog' ? '1px solid var(--accent-line, rgba(0,230,138,0.45))' : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
          color: shopTab === 'catalog' ? SHOP_ACC : 'var(--text-secondary, rgba(248,250,252,0.82))',
          boxShadow: 'none',
          transition:'background-color 0.18s ease, border-color 0.18s ease',
        }}> <span style={{ display:'inline-flex', verticalAlign:'-2px', marginRight:6 }}><NativeIcon name="grid" size={12} /></span>Каталог</button>
        <button onClick={() => setShopTab('cart')} className="market-tab" data-active={shopTab === 'cart'} style={{
          flex:1, padding:'11px 12px', borderRadius:12, fontSize:12, fontWeight:800, cursor:'pointer', fontFamily: FONT, letterSpacing:'-0.01em',
          background: shopTab === 'cart' ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--surface-2, #181d26)',
          border: shopTab === 'cart' ? '1px solid var(--accent-line, rgba(0,230,138,0.45))' : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
          color: shopTab === 'cart' ? SHOP_ACC : 'var(--text-secondary, rgba(248,250,252,0.82))',
          boxShadow: 'none',
          transition:'background-color 0.18s ease, border-color 0.18s ease',
        }}><span style={{ display:'inline-flex', verticalAlign:'-2px', marginRight:6 }}><NativeIcon name="cart" size={12} /></span>Корзина {cart.length > 0 && <span className="market-count" style={{ marginLeft:6, padding:'2px 7px', borderRadius:999, background:'var(--accent, #00e68a)', color:'var(--accent-contrast, #06281c)', fontSize:10, fontWeight:900 }}>{cart.length}</span>}</button>
      </div>

      {shopTab === 'catalog' && (
        <div className="market-body" style={{ padding:'0 12px 84px', overflowY:'auto' }}>
          {/* Filters — premium chips */}
          <div className="market-filters" style={{ display:'flex', gap:6, marginBottom:10, flexWrap:'wrap' }}>
            {isNativeApp() && (
              <div className="market-search" style={{ position:'relative', flex:'1 1 100%', marginBottom:2 }}>
                <input
                  type="text"
                  value={query}
                  onChange={e => setQuery(e.target.value)}
                  placeholder="Поиск по названию..."
                  aria-label="Поиск по каталогу"
                  style={{
                    width:'100%', padding:'10px 36px 10px 14px', borderRadius:'var(--ath-radius-sm, 10px)',
                    background:'var(--surface-2, #181d26)', border:'1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    color:'var(--text, #f8fafc)', fontSize:13, outline:'none', fontFamily: FONT, boxSizing:'border-box',
                  }}
                />
                {query && (
                  <button onClick={() => setQuery('')} aria-label="Очистить поиск" style={{ position:'absolute', right:8, top:'50%', transform:'translateY(-50%)', width:26, height:26, borderRadius:999, background:'var(--surface-3, #202733)', border:'1px solid var(--border-subtle, rgba(255,255,255,0.08))', color:'var(--text-secondary, rgba(248,250,252,0.82))', cursor:'pointer', fontSize:11 }}>✕</button>
                )}
              </div>
            )}
            {(Object.keys(CATEGORY_LABELS) as CategoryFilter[]).map(key => {
              const active = filter === key;
              return (
                <button key={key} onClick={() => setFilter(key)} className="market-filter" data-active={active} style={{
                  padding:'7px 13px', borderRadius:999, fontSize:11, cursor:'pointer', fontWeight: active ? 800 : 600, fontFamily: FONT,
                  background: active ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--surface-2, #181d26)',
                  border: active ? '1px solid var(--accent-line, rgba(0,230,138,0.45))' : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  color: active ? SHOP_ACC : 'var(--text-secondary, rgba(248,250,252,0.82))',
                  boxShadow: 'none',
                  transition:'background-color 0.18s ease, border-color 0.18s ease',
                }}>{CATEGORY_LABELS[key]}</button>
              );
            })}
          </div>
          {/* Sort + count — flat surface */}
          <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:10, padding:'7px 8px', borderRadius:'var(--ath-radius-sm, 10px)', background:'var(--surface-1, #12161d)', border:'1px solid var(--border-subtle, rgba(255,255,255,0.08))' }}>
            <span style={{ fontSize:11, color:'var(--text-secondary, rgba(248,250,252,0.82))', fontWeight:700 }}>Найдено <b style={{ color:'var(--text, #f8fafc)' }}>{filtered.length}</b></span>
            <div style={{ display:'flex', gap:5 }}>
              {([['price','Цена'],['category','Категория'],['name','Название']] as [SortMode,string][]).map(([mode,label]) => (
                <button key={mode} onClick={() => setSort(mode)} style={{
                  padding:'5px 10px', borderRadius:999, fontSize:10, cursor:'pointer', fontWeight:700, fontFamily: FONT,
                  background: sort === mode ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'transparent',
                  border: sort === mode ? '1px solid var(--accent-line, rgba(0,230,138,0.45))' : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  color: sort === mode ? SHOP_ACC : 'var(--text-secondary, rgba(248,250,252,0.82))',
                }}>{label}</button>
              ))}
            </div>
          </div>
          {/* Product list — premium cards */}
          <div style={{ display:'flex', flexDirection:'column', gap:10 }}>
            {filtered.map(item => {
              const best = getBestPrice(item.purchaseOptions);
              const isExpanded = expandedId === item.id;
              const inCart = cart.some((c: any) => c.id === item.id);
              const catAccent = item.category==='pharma' ? 'var(--danger, #ef4444)' : item.category==='supplement' ? SHOP_ACC : 'var(--accent-cyan, #38bdf8)';
              return (
                <div key={item.id} className="market-card" data-expanded={isExpanded} style={{
                  background:'var(--surface-1, #12161d)', borderRadius:'var(--ath-radius, 14px)', padding:0, overflow:'hidden',
                  border: isExpanded ? '1px solid var(--accent-line, rgba(0,230,138,0.45))' : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  boxShadow:'var(--ath-shadow-card, 0 8px 24px rgba(0,0,0,0.18))',
                  transition:'border-color 0.18s ease, background-color 0.18s ease',
                  position:'relative',
                }}>
                  <div style={{ height:3, background: catAccent, opacity:0.8 }} />
                  <div onClick={() => setExpandedId(isExpanded ? null : item.id)} style={{ cursor:'pointer', padding:'12px 12px 10px', position:'relative' }}>
                    <div style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-start', gap:8 }}>
                      <div style={{ flex:1, minWidth:0 }}>
                        <div style={{ fontSize:13.5, fontWeight:800, color:'var(--text, #f8fafc)', letterSpacing:'-0.02em', lineHeight:1.25, display:'flex', alignItems:'center', gap:7 }}>
                          <span style={{ width:28, height:28, borderRadius:9, background: item.category==='pharma' ? 'rgba(239,68,68,0.14)' : item.category==='supplement' ? `${shopA(0.14)}` : 'rgba(56,189,248,0.14)', border:`1px solid ${item.category==='pharma'?'rgba(239,68,68,0.22)':item.category==='supplement'?`${shopA(0.22)}`:'rgba(56,189,248,0.22)'}`, display:'inline-flex', alignItems:'center', justifyContent:'center', color: item.category==='pharma' ? 'var(--danger, #f87171)' : item.category==='supplement' ? SHOP_ACC : 'var(--accent-cyan, #38bdf8)', flexShrink:0 }}><NativeIcon name={item.category==='pharma'?'pill':item.category==='supplement'?'flask':'gem'} size={14} /></span>
                          <span style={{ minWidth:0, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{item.name}</span>
                        </div>
                        <div style={{ display:'flex', gap:6, marginTop:6, flexWrap:'wrap', alignItems:'center' }}>
                          <span style={{ padding:'3px 9px', borderRadius:999, fontSize:10, fontWeight:800,
                            background:'var(--surface-3, #202733)', color:'var(--text-secondary, rgba(248,250,252,0.82))', border:'1px solid var(--border-subtle, rgba(255,255,255,0.08))', letterSpacing:'0.02em'
                          }}>{CATEGORY_LABELS[item.category as CategoryFilter]}</span>
                          {best && <span className="market-best" style={{ fontSize:11, fontWeight:800, color:SHOP_ACC, background:'var(--accent-soft, rgba(0,230,138,0.14))', border:'1px solid var(--accent-line, rgba(0,230,138,0.35))', padding:'3px 9px', borderRadius:999 }}>от {best.price} {best.currency}</span>}
                        </div>
                      </div>
                      <span style={{ width:28, height:28, borderRadius:999, background:'var(--surface-3, #202733)', border:'1px solid var(--border-subtle, rgba(255,255,255,0.08))', display:'flex', alignItems:'center', justifyContent:'center', color:'var(--text-secondary, rgba(248,250,252,0.82))', transform: isExpanded ? 'rotate(180deg)' : 'none', transition:'transform 0.22s', flexShrink:0 }}><NativeIcon name="chevronDown" size={12} /></span>
                    </div>
                    {item.dailyDose && <div style={{ fontSize:11, color:'var(--text, #f8fafc)', marginTop:7, display:'flex', alignItems:'center', gap:6, position:'relative' }}><span style={{ width:6, height:6, borderRadius:'50%', background:SHOP_ACC, display:'inline-block' }} /> {item.dailyDose}</div>}
                    {item.mechanisms && item.mechanisms.length > 0 && (
                      <div style={{ display:'flex', gap:5, marginTop:7, flexWrap:'wrap', position:'relative' }}>
                        {item.mechanisms.map(m => (
                          <span key={m} style={{ fontSize:10, padding:'3px 8px', borderRadius:999, background: 'var(--surface-3, #202733)', color: getMechanismColor(m), fontWeight:700, border:`1px solid ${getMechanismColor(m)}33` }}>{getMechanismLabel(m)}</span>
                        ))}
                      </div>
                    )}
                    {item.synergy && <div style={{ fontSize:11, color:'var(--accent-purple, #a78bfa)', marginTop:6, background:'var(--info-soft, rgba(139,92,246,0.12))', border:'1px solid var(--border-subtle, rgba(255,255,255,0.08))', padding:'6px 8px', borderRadius:'var(--ath-radius-sm, 10px)', display:'flex', gap:6, position:'relative' }}><span>⚡</span> <span style={{ lineHeight:1.35 }}>{item.synergy}</span></div>}
                  </div>
                  {isExpanded && (
                    <div style={{ margin:'0 12px 12px', padding:'10px 10px 8px', borderRadius:'var(--ath-radius-sm, 10px)', background:'var(--surface-2, #181d26)', border:'1px solid var(--border-subtle, rgba(255,255,255,0.08))', position:'relative' }}>
                      <div style={{ fontSize:10, fontWeight:800, color:'var(--text-muted, rgba(248,250,252,0.58))', letterSpacing:'0.06em', textTransform:'uppercase', marginBottom:6 }}>Где купить</div>
                      {item.purchaseOptions.map((opt, idx) => {
                        const isBest = best && opt.platform === best.platform && opt.price === best.price;
                        return (
                          <div key={idx} style={{ display:'flex', justifyContent:'space-between', alignItems:'center', padding:'8px 0', borderBottom: idx < item.purchaseOptions.length - 1 ? '1px solid var(--border-subtle, rgba(255,255,255,0.08))' : 'none' }}>
                            <div style={{ display:'flex', alignItems:'center', gap:7 }}>
                              <span style={{ fontWeight:800, color:'var(--text, #f8fafc)', fontSize:12 }}>{opt.platform}</span>
                              <span style={{ color:'var(--text-secondary, rgba(248,250,252,0.82))', fontSize:12, fontWeight:700 }}>{opt.price} {opt.currency}</span>
                              {isBest && <span style={{ marginLeft:2, padding:'2px 7px', borderRadius:999, background:'var(--accent-soft, rgba(0,230,138,0.14))', color:SHOP_ACC, fontSize:9, fontWeight:800, border:'1px solid var(--accent-line, rgba(0,230,138,0.35))' }}>✓ Лучшая</span>}
                            </div>
                            <a href={generateAffiliateLink(opt)} target="_blank" rel="noopener noreferrer" className="market-buy" style={{
                              padding:'6px 13px', borderRadius:999, background:'var(--accent, #00e68a)',
                              color:'var(--accent-contrast, #06281c)', fontSize:11, fontWeight:800, textDecoration:'none',
                            }}>Купить →</a>
                          </div>
                        );
                      })}
                    </div>
                  )}
                  <div style={{ padding:'0 12px 12px', position:'relative' }}>
                    <button onClick={e => { e.stopPropagation(); if (inCart) { const c = cart.filter((c: any) => c.id !== item.id); updateCart(c); } else { updateCart([...cart, { id: item.id, name: item.name, dose: item.dailyDose, timing: '' }]); } }} style={{
                      width:'100%', padding:'10px 12px', borderRadius:12, fontSize:12, fontWeight:800, cursor:'pointer', fontFamily: FONT,
                      background: inCart ? 'var(--danger-soft, rgba(239,68,68,0.12))' : 'var(--accent-soft, rgba(0,230,138,0.14))',
                      border: inCart ? '1px solid rgba(239,68,68,0.35)' : '1px solid var(--accent-line, rgba(0,230,138,0.45))',
                      color: inCart ? 'var(--danger, #f87171)' : SHOP_ACC,
                      boxShadow: 'none', transition:'background-color 0.18s ease, border-color 0.18s ease',
                    }}>{inCart ? '✕ Убрать из корзины' : '+ В корзину'}</button>
                  </div>
                </div>
              );
            })}
          </div>
          {filtered.length===0 && (
            <div style={{ marginTop:14, padding:'30px 16px', borderRadius:'var(--ath-radius, 14px)', background:'var(--surface-1, #12161d)', border:'1px dashed var(--border-strong, rgba(255,255,255,0.16))', textAlign:'center' }}>
              <div style={{ fontSize:28, marginBottom:6, color:'var(--text, #f8fafc)', display:'flex', justifyContent:'center' }}><NativeIcon name="search" size={28} /></div>
              <div style={{ fontSize:13, fontWeight:800, color:'var(--text, #f8fafc)' }}>Ничего не найдено</div>
              <div style={{ fontSize:11, color:'var(--text, #f8fafc)', marginTop:4 }}>Попробуйте сменить фильтр или сортировку</div>
            </div>
          )}
        </div>
      )}

      {shopTab === 'cart' && (
        <div style={{ padding:'0 12px 84px' }}>
          <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', margin:'10px 0 10px', padding:'8px 10px', borderRadius:'var(--ath-radius-sm, 10px)', background:'var(--surface-1, #12161d)', border:'1px solid var(--border-subtle, rgba(255,255,255,0.08))' }}>
            <span style={{ fontSize:11, color:'var(--text, #f8fafc)', fontWeight:700 }}>{cart.length} позиций в корзине</span>
            {cart.length > 0 && (
              <button onClick={() => updateCart([])} style={{
                padding:'7px 12px', borderRadius:999, fontSize:11, cursor:'pointer', fontWeight:700, fontFamily: FONT,
                background: 'var(--danger-soft, rgba(239,68,68,0.12))', border: '1px solid rgba(239,68,68,0.35)', color: 'var(--danger, #f87171)',
              }}>Очистить</button>
            )}
          </div>
          {cart.length === 0 ? (
            <div style={{ textAlign:'center', padding:'48px 20px', borderRadius:'var(--ath-radius, 14px)', background:'var(--surface-1, #12161d)', border:'1px solid var(--border-subtle, rgba(255,255,255,0.08))' }}>
              <div style={{ width:64, height:64, borderRadius:18, margin:'0 auto 12px', background:'var(--accent-soft, rgba(0,230,138,0.14))', border:'1px solid var(--accent-line, rgba(0,230,138,0.35))', display:'flex', alignItems:'center', justifyContent:'center', color:SHOP_ACC }}><NativeIcon name="cart" size={28} /></div>
              <div style={{ fontSize:15, fontWeight:800, color:'var(--text, #f8fafc)', letterSpacing:'-0.02em' }}>Корзина пуста</div>
              <div style={{ fontSize:11, color:'var(--text, #f8fafc)', lineHeight:1.5, marginTop:6 }}>
                Добавьте препараты из каталога<br/>или из плана поддержки — соберём список покупок
              </div>
              <button onClick={()=>setShopTab('catalog')} style={{ marginTop:14, padding:'9px 16px', borderRadius:999, background:'var(--accent, #00e68a)', color:'var(--accent-contrast, #06281c)', border:'none', fontWeight:800, fontSize:12, cursor:'pointer', fontFamily: FONT }}>Перейти в каталог →</button>
            </div>
          ) : (
            <>
              <div style={{ display:'flex', flexDirection:'column', gap:8 }}>
                {cart.map((item: any, idx: number) => (
                  <div key={idx} style={{
                    display:'flex', alignItems:'center', gap:11, padding:'11px 12px',
                    background:'var(--surface-1, #12161d)', borderRadius:'var(--ath-radius, 14px)',
                    border:'1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    boxShadow:'var(--ath-shadow-card, 0 6px 18px rgba(0,0,0,0.18))',
                  }}>
                    <div style={{ width:38, height:38, borderRadius:'var(--ath-radius-sm, 10px)', display:'flex', alignItems:'center', justifyContent:'center', background:'var(--accent-soft, rgba(0,230,138,0.14))', border:'1px solid var(--accent-line, rgba(0,230,138,0.35))', color:SHOP_ACC, flexShrink:0 }}><NativeIcon name="pill" size={17} /></div>
                    <div style={{ flex:1, minWidth:0 }}>
                      <div style={{ fontSize:12, fontWeight:800, color:'var(--text, #f8fafc)', letterSpacing:'-0.01em', whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis' }}>{item.name}</div>
                      <div style={{ fontSize:10, color:'var(--text, #f8fafc)', marginTop:2 }}>{item.dose || '—'}{item.timing ? ` · ${item.timing}` : ''}</div>
                    </div>
                    <button onClick={() => removeFromCart(idx)} style={{
                      padding:'7px 11px', borderRadius:999, fontSize:10, cursor:'pointer', fontFamily: FONT, fontWeight:700,
                      background: 'var(--danger-soft, rgba(239,68,68,0.12))', border: '1px solid rgba(239,68,68,0.35)', color: 'var(--danger, #f87171)',
                    }}>✕ Удалить</button>
                  </div>
                ))}
              </div>
              <div style={{ marginTop:14, padding:14, background:'var(--surface-1, #12161d)', borderRadius:'var(--ath-radius, 14px)', border:'1px solid var(--border-subtle, rgba(255,255,255,0.08))', boxShadow:'var(--ath-shadow-card, 0 10px 28px rgba(0,0,0,0.22))' }}>
                <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:10 }}>
                  <span style={{ fontSize:11, color:'var(--text, #f8fafc)', fontWeight:700, letterSpacing:'0.04em', textTransform:'uppercase' }}>Итого</span>
                  <span style={{ fontSize:18, fontWeight:900, color:SHOP_ACC, letterSpacing:'-0.03em' }}>{cart.length} <span style={{ fontSize:11, color:'var(--text, #f8fafc)', fontWeight:700 }}>шт</span></span>
                </div>
                <div style={{ height:1, background:'var(--border-subtle, rgba(255,255,255,0.08))', marginBottom:12 }} />
                <div style={{ display:'flex', gap:8 }}>
                  <button onClick={() => {
                    const itemsStr = cart.map((c: any) => `• ${c.name}${c.dose ? ` (${c.dose})` : ''}`).join('\n');
                    const tg = (window as any).Telegram?.WebApp;
                    const text = `📋 Мой список покупок:\n${itemsStr}`;
                    if (tg?.openTelegramLink) tg.openTelegramLink(`https://t.me/share/url?url=&text=${encodeURIComponent(text)}`);
                    else { navigator.clipboard.writeText(text); alert('Список скопирован в буфер'); }
                  }} style={{
                    flex:1, padding:'11px 12px', borderRadius:12, border:'none', cursor:'pointer', fontWeight:800, fontSize:12, fontFamily: FONT,
                    background:'var(--accent-gradient, linear-gradient(135deg, var(--shop-accent, #00e68a), var(--accent-2, #00c97a)))', color:'var(--accent-contrast, #06281c)', boxShadow:'none',
                  }}><span style={{ display:'inline-flex', verticalAlign:'-2px', marginRight:6 }}><NativeIcon name="share" size={12} /></span>Поделиться списком</button>
                  <button onClick={() => updateCart([])} style={{
                    padding:'11px 14px', borderRadius:12, cursor:'pointer', fontWeight:700, fontSize:12, fontFamily: FONT,
                    background: 'var(--danger-soft, rgba(239,68,68,0.12))', border: '1px solid rgba(239,68,68,0.35)', color: 'var(--danger, #f87171)',
                  }}><span style={{ display:'inline-flex', verticalAlign:'-1px' }}><NativeIcon name="trash" size={12} /></span></button>
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
