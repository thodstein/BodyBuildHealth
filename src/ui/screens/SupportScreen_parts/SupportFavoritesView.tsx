// @ts-nocheck
import React from 'react';
import { ruCount, RU_SUPPLEMENTS } from '../../../engines/ru-plural';
import { readSupportStacks } from '../../../engines/stack-storage';
import { ALL_INTERACTIONS, SUPPORT_CATALOG_DATA } from '../../../data/support-database';
import { CATEGORY_LABELS } from './SupportScreenData';
import { getMergedExternalSubIds } from '../TrainingScreen_parts/support-plan-bridge';
import { readFavRecommendations, deleteFavRecommendation, queueMixToSupportPlan } from '../../../engines/training-plan-save.engine';
import { readSupportArr, readSupportStrArr, writeSupportJSON } from './support-storage';
import { writePendingScenarioLoad } from '../../../engines/support-plan/scenarios';
import { DEFAULT_DOSAGES } from '../../../data/support-database';
import { formatDefaultDose, formatDoseFromMg } from '../../../data/dose-units';

export const SupportFavoritesView: React.FC<{ s: Record<string, any> }> = ({ s }) => {
  const {
    catalogSubstances,
    favTab, setFavTab,
    favSearch, setFavSearch,
    favRefresh, setFavRefresh,
    SUPPORT_LEVELS, supportLevel,
    calcSupport,
    setPlanSaved,
    planSubTab, setPlanSubTab,
    archivedPlans, setArchivedPlans,
    expandedArchiveId, setExpandedArchiveId,
    cartItems, setCartItems,
    setCalcResult, setCalcDone,
    setSupportLevel,
    setCourseWeekState,
    setBoostEnabled,
    setJointMode,
    setEnhancedSubs,
    setMyPlansRefresh,
    effectiveLevel, enhancedSubs, showToast,
    jointMode, boostEnabled, setShowModal,
    courseWeekState,
    reportGenerated, setReportGenerated,    mixGoals, setMixGoals,
    mixWorkoutType, setMixWorkoutType,
    mixTimeOfDay, setMixTimeOfDay,
    setSection, setTab, setSupportView, setCalcView, setGenTab,
    linked,
  } = s;
  // Инлайн-выбор стека для добавления в план (без prompt/reload)
  const [stackPickerOpen, setStackPickerOpen] = React.useState(false);
  // Живой план из движка — единый источник для таба «План» и кнопок «В план».
  // SUPPORT_LEVELS — статическая заготовка без веществ, читать её нельзя.
  const livePlanSubs: string[] = (effectiveLevel?.subs as string[] | undefined) || [];
  const livePlanDosages: Record<string, { mg: number; timing: string }> =
    (effectiveLevel?.dosages as Record<string, { mg: number; timing: string }> | undefined) || {};

  const favIds: string[] = readSupportStrArr('he_support_favorites');
  const favSubstances = favIds.map((id: string) => catalogSubstances.find((sub: any) => sub.id === id)).filter(Boolean);
  const filtered = favSearch ? favSubstances.filter((sub: any) => (sub?.name||'').toLowerCase().includes(favSearch.toLowerCase())) : favSubstances;

  return (
    <div className="sup-fav">
      <div style={{ display:'flex', gap:4, marginBottom:8, overflowX:'auto', scrollbarWidth:'none', flexWrap:'wrap' }}>
        {[['favorites','⭐ Избранное'],['mySubstances','💊 Мои препараты'],['myStacks','📦 Мои стеки'],['calculator','🧮 Расчёты'],['mixes','🎯 Миксы'],['plan','📋 План'],['reports','📊 Отчеты']].map(([id,label]:any) => (
          <button key={id} className="support-pill" data-active={favTab === id} aria-pressed={favTab === id} onClick={() => setFavTab(id)} style={{
            padding:'7px 14px', borderRadius:20, fontSize:10, fontWeight:700, whiteSpace:'nowrap', cursor:'pointer', flexShrink:0,
            background: favTab === id ? 'var(--accent)' : 'var(--bg-secondary)',
            color: favTab === id ? '#000' : 'var(--text-dim)',
            border: '1px solid ' + (favTab === id ? 'var(--accent)' : 'var(--border)'),
          }}>{label}</button>
        ))}
      </div>

      {/* === FAVORITES TAB === */}
      {favTab === 'favorites' && (
      <div>
        <input value={favSearch} onChange={e => setFavSearch(e.target.value)}
          placeholder="🔍 Поиск в избранном..."
          style={{ width:'100%', padding:'8px 12px', borderRadius:8, border:'1px solid var(--border)', background:'var(--bg-secondary)', color:'var(--text)', fontSize:11, boxSizing:'border-box', marginBottom:8 }} />
        {filtered.length === 0 ? (
          <div style={{ padding:24, textAlign:'center' }}>
            <div style={{ fontSize:24, marginBottom:6 }}>⭐</div>
            <div style={{ fontSize:11, color:'var(--text-dim)' }}>Нет избранных препаратов.</div>
            <div style={{ fontSize:9, color:'var(--text-dim)', marginTop:2 }}>Добавьте из каталога ➕</div>
          </div>
        ) : (
          filtered.map((sub: any) => (
            <div key={sub.id} style={{ display:'flex', alignItems:'center', gap:4, padding:'8px 10px', background:'var(--bg-secondary)', borderRadius:8, border:'1px solid var(--border)', marginBottom:4 }}>
              <div style={{ flex:1 }}>
                <div style={{ fontSize:10, fontWeight:600, color:'var(--text-light)' }}>{sub.name||sub.id}</div>
                <div style={{ display:'flex', gap:2, flexWrap:'wrap', marginTop:2 }}>
                  {(sub.categories||[]).slice(0,3).map((c: string) => <span key={c} style={{ fontSize:8, padding:'1px 4px', borderRadius:3, background:'rgba(255,255,255,0.06)', color:'rgba(255,255,255,0.85)' }}>{CATEGORY_LABELS[c]?.label || c}</span>)}
                </div>
              </div>
              <button onClick={() => {
                const f: string[] = readSupportStrArr('he_support_favorites');
                const idx = f.indexOf(sub.id);
                if (idx >= 0) f.splice(idx, 1);
                writeSupportJSON('he_support_favorites', f);
                setFavRefresh((prev:number) => prev + 1);
              }} style={{ padding:'10px 12px', borderRadius:12, fontSize:12, minHeight:44, cursor:'pointer', background:'rgba(239,68,68,0.1)', border:'1px solid rgba(239,68,68,0.3)', color:'#ef4444', fontWeight:700, whiteSpace:'nowrap', flexShrink:0 }}>★ Убрать</button>
            </div>
          ))
        )}

        {/* Рекомендации из сохранённых миксов/пресетов */}
        {(() => {
          const recs = readFavRecommendations();
          if (recs.length === 0) return null;
          return (
            <div style={{ marginTop: 12 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: '#a78bfa', marginBottom: 6 }}>💊 Рекомендации тренировочных миксов и пресетов ({recs.length})</div>
              {recs.slice(0, 10).map(rec => (
                <div key={rec.id} style={{ padding: '8px 10px', background: 'rgba(139,92,246,0.06)', borderRadius: 8, border: '1px solid rgba(139,92,246,0.2)', marginBottom: 4 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                    <div style={{ fontSize: 10, fontWeight: 700, color: '#fff' }}>{rec.title}</div>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button onClick={() => {
                        queueMixToSupportPlan(rec);
                        // P0-фикс навигации: раньше section='info' не проходил гейт калькулятора
                        // (нужен section='generator' + tab='calculator') — кнопка не работала.
                        setSection('generator'); setTab('calculator'); if (setGenTab) setGenTab('calculator'); setSupportView('calc'); setCalcView('calculator');
                      }}
                        style={{ fontSize: 12, minHeight: 44, color: '#00e68a', background: 'none', border: '1px solid rgba(0,230,138,0.3)', borderRadius: 12, cursor: 'pointer', padding: '10px 12px', whiteSpace: 'nowrap' }}>🧮 В калькулятор</button>
                      <button onClick={() => { deleteFavRecommendation(rec.id); setFavRefresh((prev: number) => prev + 1); }}
                        style={{ fontSize: 12, minHeight: 44, color: '#ef4444', background: 'none', border: 'none', cursor: 'pointer', whiteSpace: 'nowrap', padding: '10px 8px' }}>✕ Убрать</button>
                    </div>
                  </div>
                  <div style={{ fontSize: 8, color: 'var(--text-dim)', marginTop: 2 }}>
                    {new Date(rec.ts).toLocaleDateString('ru-RU')} · {rec.substances.length} препаратов · конфликтов: {rec.interactions.length}
                  </div>
                  {rec.general.slice(0, 2).map((g, i) => (
                    <div key={i} style={{ fontSize: 9, color: 'rgba(255,255,255,0.7)', marginTop: 3, lineHeight: 1.35 }}>• {g}</div>
                  ))}
                  {rec.interactions.length > 0 && (
                    <div style={{ fontSize: 9, color: '#f59e0b', marginTop: 3 }}>
                      {rec.interactions.slice(0, 2).map((x, i) => (
                        <div key={i}>⚠️ {x.a} ↔ {x.b}: {x.effect}</div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          );
        })()}
      </div>
      )}

      {/* === MY SUBSTANCES TAB === */}
      {favTab === 'mySubstances' && (
      <div style={{ paddingBottom: 'var(--tabbar-clear, 140px)' }}>
        <div style={{ display:'flex', gap:4, marginBottom:8 }}>
          <input value={favSearch} onChange={e => setFavSearch(e.target.value)}
            placeholder="🔍 Поиск в Моих препаратах..."
            style={{ flex:1, padding:'8px 12px', borderRadius:8, border:'1px solid var(--border)', background:'var(--bg-secondary)', color:'var(--text)', fontSize:11, boxSizing:'border-box' }} />
        </div>
        {(() => {
          const mySubs: any[] = readSupportArr('he_my_substances');
          const filteredSubs = favSearch ? mySubs.filter((sub:any) => (sub.name||sub.id||'').toLowerCase().includes(favSearch.toLowerCase())) : mySubs;
          if (filteredSubs.length === 0) return (
            <div style={{ padding:24, textAlign:'center' }}>
              <div style={{ fontSize:24, marginBottom:6 }}>💊</div>
              <div style={{ fontSize:11, color:'var(--text-dim)' }}>Нет сохранённых препаратов.</div>
              <div style={{ fontSize:9, color:'var(--text-dim)', marginTop:2 }}>Добавьте из каталога или сохранённых стеков.</div>
            </div>
          );
          return (
            <div style={{ display:'flex', flexDirection:'column', gap:4 }}>
              {filteredSubs.map((sub: any) => (
                <div key={sub.id} style={{ display:'flex', alignItems:'center', gap:4, padding:'8px 10px', background:'var(--bg-secondary)', borderRadius:8, border:'1px solid var(--border)', marginBottom:4 }}>
                  <div style={{ flex:1 }}>
                    <div style={{ fontSize:10, fontWeight:600, color:'var(--text-light)' }}>{sub.name || sub.id}</div>
                    {sub.dose && <div style={{ fontSize:8, color:'var(--text-dim)' }}>{sub.dose}</div>}
                    {sub.source && <div style={{ fontSize:8, color:'rgba(0,230,138,0.6)' }}>📌 {sub.source}</div>}
                  </div>
                  <button onClick={() => {
                    const arr: any[] = readSupportArr('he_my_substances');
                    writeSupportJSON('he_my_substances', arr.filter((x:any) => x.id !== sub.id));
                    setFavRefresh((prev:number) => prev + 1);
                  }} style={{ padding:'10px 12px', borderRadius:12, fontSize:12, minHeight:44, cursor:'pointer', background:'rgba(239,68,68,0.1)', border:'1px solid rgba(239,68,68,0.3)', color:'#ef4444', fontWeight:700, whiteSpace:'nowrap', flexShrink:0 }}>✕ Убрать</button>
                </div>
              ))}
            </div>
          );
        })()}
      </div>
      )}

      {/* === MY STACKS TAB === */}
      {favTab === 'myStacks' && (
      <div style={{ paddingBottom: 'var(--tabbar-clear, 140px)' }}>
        <div style={{ display:'flex', gap:4, marginBottom:8 }}>
          <input value={favSearch} onChange={e => setFavSearch(e.target.value)}
            placeholder="🔍 Поиск в Моих стеках..."
            style={{ flex:1, padding:'8px 12px', borderRadius:8, border:'1px solid var(--border)', background:'var(--bg-secondary)', color:'var(--text)', fontSize:11, boxSizing:'border-box' }} />
        </div>
        {(() => {
          const myStacksArr: any[] = readSupportArr('he_my_stacks');
          const filteredStacks = favSearch ? myStacksArr.filter((st:any) => (st.name||st.id||'').toLowerCase().includes(favSearch.toLowerCase())) : myStacksArr;
          if (filteredStacks.length === 0) return (
            <div style={{ padding:24, textAlign:'center' }}>
              <div style={{ fontSize:24, marginBottom:6 }}>📦</div>
              <div style={{ fontSize:11, color:'var(--text-dim)' }}>Нет сохранённых стеков.</div>
              <div style={{ fontSize:9, color:'var(--text-dim)', marginTop:2 }}>Добавьте из каталога готовых стеков или сохранённых стеков.</div>
            </div>
          );
          return (
            <div style={{ display:'flex', flexDirection:'column', gap:4 }}>
              {filteredStacks.map((st: any) => (
                <div key={st.id} style={{ padding:'8px 10px', background:'var(--bg-secondary)', borderRadius:8, border:'1px solid var(--border)', marginBottom:4 }}>
                  <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:4 }}>
                    <div>
                      <div style={{ fontSize:10, fontWeight:600, color:'var(--text-light)' }}>{st.name || st.id}</div>
                      <div style={{ fontSize:8, color:'var(--text-dim)' }}>{st.subs?.length || 0} препаратов · {st.system || '—'}</div>
                    </div>
                    <button onClick={() => {
                      const arr: any[] = readSupportArr('he_my_stacks');
                      writeSupportJSON('he_my_stacks', arr.filter((x:any) => x.id !== st.id));
                      setFavRefresh((prev:number) => prev + 1);
                    }} style={{ padding:'10px 12px', borderRadius:12, fontSize:12, minHeight:44, cursor:'pointer', background:'rgba(239,68,68,0.1)', border:'1px solid rgba(239,68,68,0.3)', color:'#ef4444', fontWeight:700, whiteSpace:'nowrap', flexShrink:0 }}>✕ Удалить</button>
                  </div>
                  {st.description && <div style={{ fontSize:8, color:'var(--text-dim)', marginBottom:4, lineHeight:1.3 }}>{st.description.slice(0, 120)}{st.description.length > 120 ? '...' : ''}</div>}
                  {st.subs && st.subs.length > 0 && (
                    <div style={{ display:'flex', gap:2, flexWrap:'wrap' }}>
                      {(st.subs as string[]).slice(0, 6).map((sid: string) => {
                        const cn = catalogSubstances.find((c:any) => c.id === sid);
                        return <span key={sid} style={{ fontSize:7, padding:'1px 5px', borderRadius:3, background:'rgba(0,230,138,0.08)', color:'#00e68a' }}>{cn?.name || sid}</span>;
                      })}
                      {st.subs.length > 6 && <span style={{ fontSize:7, color:'var(--text-dim)' }}>+{st.subs.length - 6}</span>}
                    </div>
                  )}
                  <button onClick={() => {
                    const fresh = (st.subs || []).filter((id: string) => !livePlanSubs.includes(id));
                    if (fresh.length === 0) { showToast('Все препараты стека уже в плане'); return; }
                    setEnhancedSubs([...(enhancedSubs || []), ...fresh]);
                    showToast(`✅ ${ruCount(fresh.length, RU_SUPPLEMENTS)} добавлено в план`);
                  }} style={{ marginTop:4, padding:'10px 12px', borderRadius:12, fontSize:12, minHeight:44, cursor:'pointer', background:'rgba(0,230,138,0.1)', border:'1px solid rgba(0,230,138,0.3)', color:'#00e68a', fontWeight:700 }}>📋 В план</button>
                </div>
              ))}
            </div>
          );
        })()}
      </div>
      )}

      {/* === PLAN TAB === */}
      {favTab === 'plan' && (
        <div style={{ padding:'0 0 80px' }}>
          <div style={{ display:'flex', gap:6, marginBottom:8, flexWrap:'wrap' }}>
            <button onClick={() => setPlanSubTab('active')} className="support-pill" data-active={planSubTab === 'active'} aria-pressed={planSubTab === 'active'} style={{ padding:'6px 16px', borderRadius:20, fontSize:11, fontWeight:700, cursor:'pointer', background: planSubTab === 'active' ? 'var(--accent)' : 'var(--bg-secondary)', color: planSubTab === 'active' ? '#000' : 'var(--text-dim)', border: `1px solid ${planSubTab === 'active' ? 'var(--accent)' : 'var(--border)'}` }}>✅ Действующий план</button>
            <button onClick={() => setPlanSubTab('myplans')} className="support-pill" data-active={planSubTab === 'myplans'} aria-pressed={planSubTab === 'myplans'} style={{ padding:'6px 16px', borderRadius:20, fontSize:11, fontWeight:700, cursor:'pointer', background: planSubTab === 'myplans' ? 'var(--accent)' : 'var(--bg-secondary)', color: planSubTab === 'myplans' ? '#000' : 'var(--text-dim)', border: `1px solid ${planSubTab === 'myplans' ? 'var(--accent)' : 'var(--border)'}` }}>📋 Мои планы</button>
            <button onClick={() => setPlanSubTab('archive')} className="support-pill" data-active={planSubTab === 'archive'} aria-pressed={planSubTab === 'archive'} style={{ padding:'6px 16px', borderRadius:20, fontSize:11, fontWeight:700, cursor:'pointer', background: planSubTab === 'archive' ? 'var(--accent)' : 'var(--bg-secondary)', color: planSubTab === 'archive' ? '#000' : 'var(--text-dim)', border: `1px solid ${planSubTab === 'archive' ? 'var(--accent)' : 'var(--border)'}` }}>📦 Архив ({archivedPlans.length})</button>
          </div>

          {planSubTab === 'active' && (() => {
            // Действующий план — посчитанный движком (livePlanSubs/livePlanDosages).
            // SUPPORT_LEVELS — статическая заготовка без веществ: таб был вечно пуст,
            // а «Из моих стеков» мутировал её in-memory и тут же всё сносил reload'ом.
            const level = SUPPORT_LEVELS[supportLevel];
            const subs: string[] = livePlanSubs;
            const dosages: Record<string, { mg: number; timing: string }> = livePlanDosages;
            const getInfo = (id: string) => {
              const sub = catalogSubstances.find((s:any) => s.id === id);
              const d = dosages[id];
              // Движок не всегда отдаёт дозу (режим/уровень без расчёта) — честный
              // фолбэк на каталожную дозировку вместо прочерка «—».
              // ВАЖНО: `d.mg` — натуральная единица вещества (мкг/МЕ), а
              // `catDose.mg` — миллиграммы каталога. Подписываем разными
              // форматтерами, иначе селен показывался как «200 мг» (1000×).
              const catDose = (SUPPORT_CATALOG_DATA as any)?.[id]?.dosage;
              const amount = d?.mg ?? 0;
              const doseStr = amount > 0
                ? formatDefaultDose(id, amount)
                : catDose?.mg ? formatDoseFromMg(id, catDose.mg) : '—';
              const timing = d?.timing || catDose?.timing || '';
              return { id, name: sub?.name || id.replace(/_/g, ' '), dose: doseStr, timing, desc: sub?.description || '' };
            };
            return (
              <>
                {/* Шапка плана: уровень, состав, режимы и управление — одним взглядом */}
                <div style={{ borderRadius:'var(--ath-radius, 14px)', padding:'12px 14px', marginBottom:10, background:'var(--surface-1, #12161d)', border:'1px solid var(--border-subtle, rgba(255,255,255,0.08))', boxShadow:'var(--ath-shadow-card, 0 1px 0 rgba(255,255,255,0.04) inset, 0 8px 24px rgba(0,0,0,0.28))' }}>
                  <div style={{ display:'flex', alignItems:'center', gap:8, marginBottom:8 }}>
                    <div style={{ flex:1, minWidth:0 }}>
                      <div style={{ fontSize:13, fontWeight:800, color:'#fff', letterSpacing:'-0.2px' }}>📋 Действующий план поддержки</div>
                      <div style={{ fontSize:9, color:'var(--text-dim)', marginTop:2 }}>Уровень: {level?.label || supportLevel} · {subs.length} препаратов</div>
                    </div>
                    <span style={{ fontSize:16, fontWeight:800, color:'#00e68a', background:'rgba(0,230,138,0.10)', border:'1px solid rgba(0,230,138,0.25)', padding:'6px 10px', borderRadius:12, flexShrink:0 }}>{subs.length}</span>
                  </div>
                  {/* Режимы плана: раньше включались только из модалки, которую ничто не открывало */}
                  <div style={{ display:'flex', gap:6, flexWrap:'wrap', alignItems:'center' }}>
                    {jointMode && <span style={{ fontSize:9, fontWeight:700, padding:'4px 10px', borderRadius:20, background:'rgba(139,92,246,0.12)', border:'1px solid rgba(139,92,246,0.3)', color:'#a78bfa' }}>🦴 Суставы</span>}
                    {boostEnabled && <span style={{ fontSize:9, fontWeight:700, padding:'4px 10px', borderRadius:20, background:'rgba(239,68,68,0.12)', border:'1px solid rgba(239,68,68,0.3)', color:'#fca5a5' }}>🔥 Усиление</span>}
                     <button onClick={() => setShowModal('intel')} style={{ padding:'10px 14px', borderRadius:20, fontSize:12, minHeight:44, cursor:'pointer', background:'rgba(255,255,255,0.05)', border:'1px solid var(--border)', color:'var(--text-light)', fontWeight:700, whiteSpace:'nowrap' }}>⚙️ Уровень и режимы</button>
                     <button onClick={() => setShowModal('weekSelect')} style={{ padding:'10px 14px', borderRadius:20, fontSize:12, minHeight:44, cursor:'pointer', background:'rgba(255,255,255,0.05)', border:'1px solid var(--border)', color:'var(--text-light)', fontWeight:700, whiteSpace:'nowrap' }}>📅 Неделя {courseWeekState ?? '—'}</button>
                  </div>
                </div>

                {/* Action buttons */}
                <div style={{ display:'flex', gap:4, marginBottom:10, flexWrap:'wrap' }}>
                   <button data-sup-io="from-stacks" onClick={() => setStackPickerOpen(o => !o)} style={{ flex:'1 1 140px', padding:'10px 12px', borderRadius:12, fontSize:12, minHeight:48, cursor:'pointer', background:'rgba(139,92,246,0.15)', border:'1px solid rgba(139,92,246,0.3)', color:'#8b5cf6', fontWeight:700 }}>📦 Из моих стеков</button>
                  <button onClick={() => {
                    const items = subs.map((id: string) => { const info = getInfo(id); return { id, name: info.name, dose: info.dose, timing: info.timing }; });
                    const existing: any[] = readSupportArr('supportCart');
                    writeSupportJSON('supportCart', [...existing, ...items]);
                    setCartItems([...cartItems, ...items]);
                    showToast('✅ Добавлено в корзину');
                  }} style={{ flex:'1 1 140px', padding:'10px 12px', borderRadius:12, fontSize:12, minHeight:48, cursor:'pointer', background:'rgba(255,152,0,0.15)', border:'1px solid rgba(255,152,0,0.3)', color:'#ff9800', fontWeight:700 }}>🛒 В корзину</button>
                </div>

                {/* Инлайн-пикер стеков: добавление идёт через setEnhancedSubs в живой план */}
                {stackPickerOpen && (() => {
                  const stacks = readSupportStacks();
                  if (stacks.length === 0) return (
                    <div style={{ fontSize:10, color:'var(--text-dim)', marginBottom:8 }}>Нет сохранённых стеков. Соберите стек в «🧮 Расчёты» или каталоге.</div>
                  );
                  return (
                    <div style={{ display:'flex', flexDirection:'column', gap:4, marginBottom:8 }}>
                      {stacks.map((st: any) => {
                        const fresh = (st.subs || []).filter((id: string) => !subs.includes(id));
                        return (
                          <div key={st.id} style={{ display:'flex', justifyContent:'space-between', alignItems:'center', gap:6, padding:'6px 10px', borderRadius:8, background:'rgba(139,92,246,0.06)', border:'1px solid rgba(139,92,246,0.2)' }}>
                            <div style={{ flex:1, minWidth:0 }}>
                              <div style={{ fontSize:10, fontWeight:600, color:'var(--text-light)', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{st.name || st.id}</div>
                              <div style={{ fontSize:8, color:'var(--text-dim)' }}>{(st.subs || []).length} препаратов</div>
                            </div>
                            <button disabled={fresh.length === 0} onClick={() => {
                              setEnhancedSubs([...(enhancedSubs || []), ...fresh]);
                              showToast(`✅ В план добавлено: ${fresh.length}`);
                              setStackPickerOpen(false);
                            }} style={{ padding:'10px 12px', borderRadius:12, fontSize:12, minHeight:48, cursor: fresh.length === 0 ? 'default' : 'pointer', background: fresh.length === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(0,230,138,0.12)', border:'1px solid rgba(0,230,138,0.3)', color: fresh.length === 0 ? 'var(--text-dim)' : '#00e68a', fontWeight:700, whiteSpace:'nowrap', flexShrink:0, opacity: fresh.length === 0 ? 0.5 : 1 }}>
                              {fresh.length === 0 ? '✓ Всё в плане' : `＋ Добавить (${fresh.length})`}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}

                {/* Timing table */}
                {subs.length > 0 && (
                  <div style={{ marginBottom:8, padding:'8px 10px', borderRadius:8, background:'rgba(0,230,138,0.04)', border:'1px solid rgba(0,230,138,0.12)' }}>
                    <div style={{ fontSize:10, fontWeight:700, color:'#00e68a', marginBottom:6 }}>📋 Таблица приёма</div>
                    <table style={{ width:'100%', fontSize:8, borderCollapse:'collapse' }}>
                      <thead><tr style={{ background:'rgba(0,0,0,0.1)' }}>
                        <th style={{ padding:'3px 5px', textAlign:'left' }}>Время</th>
                        <th style={{ padding:'3px 5px', textAlign:'left' }}>Препарат</th>
                        <th style={{ padding:'3px 5px', textAlign:'left' }}>Доза</th>
                      </tr></thead>
                      <tbody>
                        {subs.map((id: string) => {
                          // Строка видна всегда: вещества из движка/ручных добавлений
                          // может не быть в каталоге — тогда честные фолбэки, а не пропуск.
                          const sub = catalogSubstances.find((s:any) => s.id === id);
                          const d = dosages[id];
                          const catDose = (SUPPORT_CATALOG_DATA as any)?.[id]?.dosage;
                          const effTiming = d?.timing || catDose?.timing || '';
                          // `d.mg` — натуральная единица, `catDose.mg` — мг каталога.
                          const dispDose = d?.mg
                            ? formatDefaultDose(id, d.mg)
                            : catDose?.mg ? formatDoseFromMg(id, catDose.mg) : '—';
                          return (
                            <tr key={id} style={{ borderBottom:'1px solid var(--border)' }}>
                              <td style={{ padding:'3px 5px', color:'var(--text-dim)' }}>{effTiming || '—'}</td>
                              <td style={{ padding:'3px 5px', fontWeight:600, color:'var(--text-light)' }}>{sub?.name || id.replace(/_/g, ' ')}</td>
                              <td style={{ padding:'3px 5px', color:'#00e68a' }}>{dispDose}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
                {subs.length === 0 && <div style={{ fontSize:10, color:'var(--text-dim)' }}>Нет препаратов в плане. Сначала выполните расчёт в калькуляторе.</div>}

                {/* Save plan */}
                <div style={{ display:'flex', gap:6, marginTop:6 }}>
                  <button onClick={() => {
                    const plan = { level:supportLevel, date:new Date().toISOString(), subs, dosages, label:supportLevel||level?.label, budget: supportLevel };
                    const existing: any[] = readSupportArr('he_saved_support_plans');
                    existing.push({ id:Date.now(), date:new Date().toISOString(), plan });
                    writeSupportJSON('he_saved_support_plans', existing);
                    setPlanSaved(true);
                  }} style={{ flex:1, padding:'12px', borderRadius:12, border:'none', cursor:'pointer', background:'var(--accent, #00e68a)', color:'var(--accent-contrast, #06281c)', fontWeight:800, fontSize:13, minHeight:52 }}>💾 Сохранить план</button>
                </div>
                {planSubTab === 'active' && setPlanSaved && s.planSaved && <div style={{ textAlign:'center', fontSize:10, color:'#22c55e', marginTop:4 }}>✅ План сохранён</div>}

                {/* My plans */}
                {(() => {
                  const savedPlans: any[] = readSupportArr('he_saved_support_plans');
                  if (savedPlans.length === 0) return null;
                  return (
                    <div style={{ marginTop:8 }}>
                      <div style={{ fontSize:11, fontWeight:700, color:'var(--accent)', marginBottom:4 }}>📋 Мои планы</div>
                      {[...savedPlans].reverse().map((sp: any, i: any) => {
                        const p = sp.plan || {};
                        const pSubs = p.subs || [];
                        return (
                          <div key={sp.id || i} style={{ padding:'6px 10px', marginBottom:4, background:'var(--bg-secondary)', borderRadius:8, border:'1px solid var(--border)', display:'flex', justifyContent:'space-between', alignItems:'center' }}>
                            <div>
                              <div style={{ fontSize:10, fontWeight:600, color:'var(--text-light)' }}>{p.levelLabel || 'План'} · {pSubs.length} препаратов</div>
                              <div style={{ fontSize:8, color:'var(--text-dim)' }}>{new Date(sp.date).toLocaleDateString('ru-RU')}</div>
                            </div>
                            <div style={{ display:'flex', gap:4 }}>
                              <button onClick={() => {
                                const lvl = (p.level || 'mid') as 'basic' | 'mid' | 'max' | 'boost';
                                setSupportLevel(lvl);
                                calcSupport(lvl, pSubs);
                                setPlanSaved(`✅ Загружен: ${p.levelLabel || lvl}`);
                                setTimeout(() => setPlanSaved(''), 3000);
                              }} style={{ padding:'6px 10px', borderRadius:10, fontSize:12, minHeight:44, minWidth:44, cursor:'pointer', background:'rgba(96,165,250,0.1)', border:'1px solid rgba(96,165,250,0.3)', color:'#60a5fa' }}>📂</button>
                              <button onClick={() => {
                                const saved: any[] = readSupportArr('he_saved_support_plans');
                                writeSupportJSON('he_saved_support_plans', saved.filter((x:any) => x.id !== sp.id));
                                setFavRefresh((prev:number) => prev + 1);
                              }} style={{ padding:'6px 10px', borderRadius:10, fontSize:12, minHeight:44, minWidth:44, cursor:'pointer', background:'rgba(239,68,68,0.1)', border:'1px solid rgba(239,68,68,0.3)', color:'#ef4444' }}>🗑</button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
              </>
            );
          })()}

          {/* Archive */}
          {planSubTab === 'archive' && (
            <div>
              <div style={{ fontSize:13, fontWeight:700, color:'var(--accent)', marginBottom:6 }}>📦 Архив планов</div>
              {archivedPlans.length === 0 ? (
                <div style={{ fontSize:10, color:'var(--text-dim)' }}>Архив пуст. При сохранении нового плана старый автоматически помещается в архив.</div>
              ) : (
                [...archivedPlans].reverse().map((plan: any, idx: any) => {
                  const planId = `arch_${idx}_${plan.archivedAt || plan.date}`;
                  const isExpanded = expandedArchiveId === planId;
                  const planSubs = plan.subs || [];
                  const planDosages = plan.dosages || {};
                  return (
                    <div key={planId} style={{ marginBottom:8, background:'var(--bg-secondary)', borderRadius:10, border:'1px solid var(--border)', overflow:'hidden' }}>
                      <div onClick={() => setExpandedArchiveId(isExpanded ? null : planId)} style={{ padding:'8px 12px', cursor:'pointer', display:'flex', justifyContent:'space-between', alignItems:'center', borderBottom: isExpanded ? '1px solid var(--border)' : 'none' }}>
                        <div>
                          <div style={{ fontSize:11, fontWeight:600, color:'var(--text-light)' }}>{plan.label || 'План'}</div>
                          <div style={{ fontSize:9, color:'var(--text-dim)', marginTop:2 }}>{new Date(plan.archivedAt || plan.date).toLocaleDateString('ru-RU')} · {planSubs.length} препаратов</div>
                        </div>
                        <span style={{ fontSize:12, color:'var(--text-dim)' }}>{isExpanded ? '▲' : '▼'}</span>
                      </div>
                      {isExpanded && (
                        <div style={{ padding:'8px 12px' }}>
                          {planSubs.length > 0 && (
                            <table style={{ width:'100%', fontSize:8, borderCollapse:'collapse' }}>
                              <thead><tr style={{ background:'rgba(0,0,0,0.1)' }}>
                                <th style={{ padding:'3px 5px', textAlign:'left' }}>Препарат</th>
                                <th style={{ padding:'3px 5px', textAlign:'left' }}>Доза</th>
                                <th style={{ padding:'3px 5px', textAlign:'left' }}>Время</th>
                              </tr></thead>
                              <tbody>
                                {planSubs.map((id: string) => {
                                  const sub = catalogSubstances.find((s: any) => s.id === id);
                                  const d = planDosages[id];
                                  const catDose = (SUPPORT_CATALOG_DATA as any)?.[id]?.dosage;
                                  const mg = d?.mg || catDose?.mg || 0;
                                  const timing = d?.timing || catDose?.timing || '';
                                  return (
                                    <tr key={id} style={{ borderBottom:'1px solid var(--border)' }}>
                                      <td style={{ padding:'3px 5px', fontWeight:600, color:'var(--text-light)' }}>{sub?.name || id.replace(/_/g, ' ')}</td>
                                      <td style={{ padding:'3px 5px', color:'#00e68a' }}>{mg ? `${mg}мг` : '—'}</td>
                                      <td style={{ padding:'3px 5px', color:'var(--text-dim)' }}>{timing || '—'}</td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          )}
                          <button onClick={() => {
                            const archive: any[] = readSupportArr('supportPlanArchive');
                            const key = [...archivedPlans].reverse()[idx];
                            const realIdx = archivedPlans.indexOf(key);
                            if (realIdx >= 0) { archive.splice(realIdx, 1); writeSupportJSON('supportPlanArchive', archive); setArchivedPlans(archive); }
                          }} style={{ marginTop:6, padding:'10px 12px', borderRadius:12, fontSize:12, minHeight:48, cursor:'pointer', background:'rgba(239,68,68,0.1)', border:'1px solid rgba(239,68,68,0.3)', color:'#ef4444', fontWeight:700 }}>🗑 Удалить из архива</button>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* === MY SAVED PLANS === */}
          {planSubTab === 'myplans' && (
            <div>
              <div style={{ fontSize:13, fontWeight:700, color:'var(--accent)', marginBottom:4 }}>📋 Мои планы поддержки</div>
              <div style={{ fontSize:9, color:'var(--text-dim)', marginBottom:8, lineHeight:1.3 }}>Сохранённые планы с уровнем, составом и рисками. Можно загрузить в калькулятор.</div>
              {(() => {
                const myPlans: any[] = readSupportArr('he_my_plans');
                if (myPlans.length === 0) return (
                  <div style={{ padding:24, textAlign:'center' }}>
                    <div style={{ fontSize:24, marginBottom:6 }}>📋</div>
                    <div style={{ fontSize:11, color:'var(--text-dim)' }}>Нет сохранённых планов.</div>
                    <div style={{ fontSize:9, color:'var(--text-dim)', marginTop:2 }}>Выполните расчёт и сохраните его через кнопку «Сохранить план в Мои планы».</div>
                  </div>
                );
                return (
                  <div style={{ display:'flex', flexDirection:'column', gap:4 }}>
                    {[...myPlans].reverse().map((p: any, i: any) => (
                      <div key={p.id || i} style={{ padding:'8px 10px', borderRadius:8, background:'var(--bg-secondary)', border:'1px solid var(--border)' }}>
                        <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:4 }}>
                          <div>
                            <div style={{ fontSize:10, fontWeight:600, color:'var(--text-light)' }}>{p.name}</div>
                            <div style={{ fontSize:8, color:'var(--text-dim)' }}>{new Date(p.date).toLocaleDateString('ru-RU')} · ур. {p.level}{p.week ? ` · нед. ${p.week}` : ''}</div>
                          </div>
                          <div style={{ display:'flex', gap:4 }}>
                            <button onClick={() => {
                              if (p.level) setSupportLevel(p.level);
                              if (p.week) setCourseWeekState(p.week);
                              if (p.boostEnabled !== undefined) setBoostEnabled(p.boostEnabled);
                              if (p.jointMode !== undefined) setJointMode(p.jointMode);
                              if (p.enhancedSubs) setEnhancedSubs(p.enhancedSubs);
                              setPlanSaved('✅ План загружен в калькулятор');
                              setTimeout(() => setPlanSaved(''), 3000);
                            }} style={{ padding:'6px 10px', borderRadius:10, fontSize:12, minHeight:44, minWidth:44, cursor:'pointer', background:'rgba(96,165,250,0.1)', border:'1px solid rgba(96,165,250,0.3)', color:'#60a5fa' }}>📂</button>
                              <button onClick={() => {
                                const arr: any[] = readSupportArr('he_my_plans');
                                writeSupportJSON('he_my_plans', arr.filter((x: any) => x.id !== p.id));
                                setMyPlansRefresh((prev:number) => prev + 1);
                              }} style={{ padding:'6px 10px', borderRadius:10, fontSize:12, minHeight:44, minWidth:44, cursor:'pointer', background:'rgba(239,68,68,0.1)', border:'1px solid rgba(239,68,68,0.3)', color:'#ef4444' }}>🗑</button>
                          </div>
                        </div>
                        <div style={{ fontSize:8, color:'var(--text-dim)' }}>
                          {p.subs?.length || 0} препаратов · Риск: {Math.round(Number(p.riskBefore) || 0)}% → {Math.round(Number(p.riskAfter) || 0)}% · Снижение риска: {Number.isFinite(p.supportScore) ? Math.round(p.supportScore) : Math.round(100 - (Number(p.riskAfter) || 0))}/100
                        </div>
                        {/* Покрытие механизмов — отдельная величина (доля механизмов риска,
                            закрытых поддержкой). В старых планах поля нет — молчим. */}
                        {p.mechanismCoverage && p.mechanismCoverage.total > 0 && Number.isFinite(p.mechanismCoverage.percent) && (
                          <div style={{ fontSize:8, color:'var(--text-dim)', marginTop:2 }}>
                            Механизмы: {p.mechanismCoverage.percent}% ({p.mechanismCoverage.covered} из {p.mechanismCoverage.total})
                          </div>
                        )}
                        {/* Честность сохранённого расчёта: старые планы поля не имеют — молчим. */}
                        {p.riskStatus && p.riskStatus !== 'ok' && (
                          <div style={{ fontSize:8, color:'#f59e0b', marginTop:2 }}>
                            ⚠ Риск неполный{Array.isArray(p.unmodeledDrugs) && p.unmodeledDrugs.length > 0 ? `: не смоделированы — ${p.unmodeledDrugs.join(', ')}` : ' — часть препаратов не смоделирована'}
                          </div>
                        )}
                        {Array.isArray(p.derivedSupport) && p.derivedSupport.length > 0 && (
                          <div style={{ fontSize:8, color:'#a78bfa', marginTop:2 }}>
                            ℹ Оценочное покрытие (q=C): {p.derivedSupport.join(', ')}
                          </div>
                        )}
                        {/* UL по фактическим дозам: сохранённый план не выглядит «чистым»,
                            если расчёт выходил за предел и дозу срезал кап. */}
                        {Array.isArray(p.ulWarnings) && p.ulWarnings.length > 0 && (
                          <div style={{ fontSize:8, color:'#f59e0b', marginTop:2 }}>
                            {p.ulWarnings.some((w: any) => w?.limitKind === 'SafeLevel')
                              ? '⚠ Пределы доз по фактическим дозам'
                              : '⚠ UL по фактическим дозам'}: {p.ulWarnings.length} — {p.ulWarnings
                              .slice(0, 4)
                              .map((w: any) => SUPPORT_CATALOG_DATA[w?.substanceId]?.nameRu || w?.substanceId)
                              .join(', ')}{p.ulWarnings.length > 4 ? ' …' : ''}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                );
              })()}
            </div>
          )}
        </div>
      )}

      {/* === CALCULATOR SAVED DATA === */}
      {favTab === 'calculator' && (
        <div style={{ paddingBottom: 'var(--tabbar-clear, 140px)' }}>
          <div style={{ fontSize:13, fontWeight:700, color:'var(--accent)', marginBottom:4 }}>🧮 Сохранённые расчёты калькулятора</div>
          <div style={{ fontSize:9, color:'var(--text-dim)', marginBottom:8, lineHeight:1.3 }}>Здесь хранятся расчёты поддержки — результат + уровень + неделя. Можно загрузить обратно в калькулятор.</div>
          {(() => {
            const saved: any[] = readSupportArr('he_saved_calc_results');
            if (saved.length === 0) return (
              <div style={{ padding:24, textAlign:'center' }}>
                <div style={{ fontSize:24, marginBottom:6 }}>🧮</div>
                <div style={{ fontSize:11, color:'var(--text-dim)' }}>Нет сохранённых расчётов.</div>
                <div style={{ fontSize:9, color:'var(--text-dim)', marginTop:2 }}>Выполните расчёт и сохраните его через кнопку в карточке расчёта.</div>
              </div>
            );
            return (
              <div style={{ display:'flex', flexDirection:'column', gap:4 }}>
                {[...saved].reverse().map((r: any, i: any) => (
                  <div key={r.id || i} style={{ padding:'8px 10px', borderRadius:8, background:'var(--bg-secondary)', border:'1px solid var(--border)' }}>
                    <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:4 }}>
                      <div>
                        {r.source === 'scenario' || r.scenarioName ? (
                          <div data-favorite-scenario style={{ fontSize:11, fontWeight:700, color:'#93c5fd' }}>🗂 Сценарий: {r.scenarioName || 'сценарий'}</div>
                        ) : (
                          <div style={{ fontSize:10, fontWeight:600, color:'var(--text-light)' }}>Уровень: {r.supportLevel || '—'}</div>
                        )}
                        <div style={{ fontSize:9, color:'var(--text-dim)' }}>{new Date(r.timestamp || r.date).toLocaleDateString('ru-RU')}</div>
                      </div>
                      <div style={{ display:'flex', gap:4 }}>
                        <button data-favorite-load={r.source === 'scenario' ? 'scenario' : 'calc'} onClick={() => {
                          if (r.supportLevel) setSupportLevel(r.supportLevel);
                          if (r.calcResult) { setCalcResult(r.calcResult); setCalcDone(true); }
                          if (r.boostEnabled !== undefined) setBoostEnabled(r.boostEnabled);
                          if (r.jointMode !== undefined) setJointMode(r.jointMode);
                          if (r.courseWeekState) setCourseWeekState(r.courseWeekState);
                          // Состав: раньше читался только `enhancedSubs`, которого в
                          // сохранённых записях не было → загрузка восстанавливала НИЧЕГО.
                          const restored: string[] = Array.isArray(r.subs)
                            ? r.subs
                            : Array.isArray(r.enhancedSubs) ? r.enhancedSubs : [];
                          if (restored.length > 0) setEnhancedSubs(restored);
                          // H6: сценарий из избранного кладёт полный снимок в одноразовый ключ —
                          // AutoCalculator заберёт его при монтировании (профиль, фаза, анализы, опции).
                          const hasScenarioState = !!(r.state && typeof r.state === 'object');
                          if (hasScenarioState) {
                            writePendingScenarioLoad({ state: r.state, courseWeek: r.courseWeek, name: r.scenarioName });
                          }
                          // Переводим на калькулятор, чтобы пользователь увидел план
                          // и нажал «Рассчитать поддержку» (пересчёт по новым данным).
                          setSection('generator'); setTab('calculator');
                          if (typeof setGenTab === 'function') setGenTab('calculator');
                          setSupportView('calc'); setCalcView('calculator');
                          setPlanSaved(hasScenarioState
                            ? `✅ Сценарий «${r.scenarioName || 'снимок'}» загружается в калькулятор`
                            : `✅ Загружено ${restored.length} веществ — нажмите «Рассчитать поддержку»`);
                          setTimeout(() => setPlanSaved(''), 4000);
                        }} style={{ padding:'6px 10px', borderRadius:10, fontSize:12, minHeight:44, minWidth:44, cursor:'pointer', background:'rgba(96,165,250,0.1)', border:'1px solid rgba(96,165,250,0.3)', color:'#60a5fa' }}>📂</button>
                        <button onClick={() => {
                          const arr: any[] = readSupportArr('he_saved_calc_results');
                          writeSupportJSON('he_saved_calc_results', arr.filter((x: any) => x.id !== r.id));
                          setFavRefresh((prev:number) => prev + 1);
                        }} style={{ padding:'6px 10px', borderRadius:10, fontSize:12, minHeight:44, minWidth:44, cursor:'pointer', background:'rgba(239,68,68,0.1)', border:'1px solid rgba(239,68,68,0.3)', color:'#ef4444' }}>🗑</button>
                      </div>
                    </div>
                    {r.calcResult && (
                      <div style={{ fontSize:9, color:'var(--text-dim)' }}>
                        Риск: {Math.round(r.calcResult.riskBeforeSupport)}% → {Math.round(r.calcResult.riskAfterSupport)}% · Снижение риска: {Math.round(r.calcResult.supportScore)}/100
                        {r.calcResult.mechanismCoverage && r.calcResult.mechanismCoverage.total > 0 && Number.isFinite(r.calcResult.mechanismCoverage.percent)
                          ? ` · Механизмы: ${r.calcResult.mechanismCoverage.percent}% (${r.calcResult.mechanismCoverage.covered} из ${r.calcResult.mechanismCoverage.total})`
                          : ''}
                        {/* Старые записи (без riskStatus) писались до появления честного
                            статуса: подписываем, чтобы проценты не читались как полный расчёт. */}
                        {r.calcResult.riskStatus === 'partial' || r.calcResult.riskStatus === 'no_data'
                          ? ` · ⚠ риск неполный${Array.isArray(r.calcResult.unmodeledDrugs) && r.calcResult.unmodeledDrugs.length ? `: ${r.calcResult.unmodeledDrugs.join(', ')}` : ''}`
                          : !r.calcResult.riskStatus
                            ? ' · ℹ расчёт без статуса риска (старый формат)'
                            : ''}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            );
          })()}
        </div>
      )}

      {/* === MIXES TAB === */}
      {favTab === 'mixes' && (
        <div style={{ paddingBottom: 'var(--tabbar-clear, 140px)' }}>
          <div style={{ fontSize:13, fontWeight:700, color:'var(--accent)', marginBottom:4 }}>🎯 Сохранённые комплекты миксов</div>
          <div style={{ fontSize:9, color:'var(--text-dim)', marginBottom:8, lineHeight:1.3 }}>Полные комплекты (пред + интра + пост), сохранённые из калькулятора тренировочных миксов.</div>
          {(() => {
            const saved: any[] = readSupportArr('he_saved_calc_results').filter((x: any) => x.type === 'mix');
            if (saved.length === 0) return (
              <div style={{ padding:24, textAlign:'center' }}>
                <div style={{ fontSize:24, marginBottom:6 }}>🎯</div>
                <div style={{ fontSize:11, color:'var(--text-dim)' }}>Нет сохранённых комплектов.</div>
                <div style={{ fontSize:9, color:'var(--text-dim)', marginTop:2 }}>Соберите микс и нажмите «💾 Комплект» в карточке расчёта.</div>
              </div>
            );
            return (
              <div style={{ display:'flex', flexDirection:'column', gap:6 }}>
                {[...saved].reverse().map((kit: any, i: number) => (
                  <div key={kit.id || i} style={{ padding:'8px 10px', borderRadius:8, background:'var(--bg-secondary)', border:'1px solid var(--border)' }}>
                    <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:4 }}>
                      <div>
                        <div style={{ fontSize:10, fontWeight:700, color:'var(--accent)' }}>{kit.goal}</div>
                        <div style={{ fontSize:8, color:'var(--text-dim)' }}>
                          {kit.workoutType} · {kit.timeOfDay} · {kit.isOnCycle ? 'курс' : 'натурал'}
                          · {new Date(kit.date).toLocaleDateString('ru-RU')}
                        </div>
                      </div>
                      <div style={{ display:'flex', gap:4 }}>
                        <button onClick={() => {
                          // P0-фикс навигации: раньше вёл в несуществующий вид 'mixcalc' (пустой экран),
                          // а mix-настройки никто не читал. Теперь: вещества комплекта — в очередь
                          // калькулятора поддержки + переход в калькулятор.
                          const kitIds = (kit.stack || []).filter((x: any) => x && x.id && x.mg !== 0).map((x: any) => x.id);
                          if (kitIds.length > 0) {
                            queueMixToSupportPlan({
                              id: `kit:${kit.id || kit.date}`,
                              title: `Комплект: ${kit.goal || ''}`.trim(),
                              kind: 'mix',
                              goal: kit.goal || '',
                              substances: kitIds.map((id: string) => ({ id, found: true })),
                            } as any);
                            setPlanSaved(`✅ Комплект в очереди калькулятора (${kitIds.length})`);
                          } else {
                            setPlanSaved('⚠ В комплекте нет распознанных веществ');
                          }
                          setTimeout(() => setPlanSaved(''), 3000);
                          setSection('generator'); setTab('calculator'); if (setGenTab) setGenTab('calculator'); setSupportView('calc'); setCalcView('calculator');
                        }} style={{ padding:'6px 10px', borderRadius:10, fontSize:12, minHeight:44, minWidth:44, cursor:'pointer', background:'rgba(96,165,250,0.1)', border:'1px solid rgba(96,165,250,0.3)', color:'#60a5fa' }}>📂</button>
                        <button onClick={() => {
                          const arr: any[] = readSupportArr('he_saved_calc_results');
                          writeSupportJSON('he_saved_calc_results', arr.filter((x: any) => x.id !== kit.id));
                          setFavRefresh((p:number) => p + 1);
                        }} style={{ padding:'6px 10px', borderRadius:10, fontSize:12, minHeight:44, minWidth:44, cursor:'pointer', background:'rgba(239,68,68,0.1)', border:'1px solid rgba(239,68,68,0.3)', color:'#ef4444' }}>🗑</button>
                      </div>
                    </div>
                    <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr 1fr', gap:4, fontSize:7, color:'var(--text-dim)' }}>
                      <div><b style={{color:'#f97316'}}>🔥 Pre:</b> {(kit.pre||[]).length} веществ</div>
                      <div><b style={{color:'#06b6d4'}}>💧 Intra:</b> {(kit.intra||[]).length} веществ</div>
                      <div><b style={{color:'#22c55e'}}>🍗 Post:</b> {(kit.post||[]).length} веществ</div>
                    </div>
                    <div style={{ marginTop:4, fontSize:7, lineHeight:1.3, color:'rgba(255,255,255,0.6)' }}>
                      <div><b>Pre:</b> {(kit.pre||[]).slice(0,5).map((s:any)=>s.name).join(', ')}{(kit.pre||[]).length>5?` +${kit.pre.length-5}`:''}</div>
                      <div><b>Intra:</b> {(kit.intra||[]).slice(0,4).map((s:any)=>s.name).join(', ')}{(kit.intra||[]).length>4?` +${kit.intra.length-4}`:''}</div>
                      <div><b>Post:</b> {(kit.post||[]).slice(0,5).map((s:any)=>s.name).join(', ')}{(kit.post||[]).length>5?` +${kit.post.length-5}`:''}</div>
                    </div>
                  </div>
                ))}
              </div>
            );
          })()}
        </div>
      )}

      {/* === REPORTS TAB === */}
      {favTab === 'reports' && (
        <div style={{ paddingBottom: 'var(--tabbar-clear, 140px)' }}>
          <div style={{ fontSize:13, fontWeight:700, color:'var(--accent)', marginBottom:4 }}>📊 Отчёты поддержки</div>
          <div style={{ fontSize:9, color:'var(--text-dim)', marginBottom:8, lineHeight:1.3 }}>Полный отчёт по рискам, поддержке, взаимодействиям и курсу. Сохраняется в архив.</div>

          <button onClick={() => {
            const profile = linked.profile;
            const course = linked.course || [];
            const weightKg = profile?.settings?.weight ?? 80;
            const age = profile?.settings?.age ?? 30;
            const sex = profile?.settings?.sex ?? 'male';
            // ПЛАН 1 (калькулятор): risk-driven + ручные правки ∪ уровень
            const computedIds: string[] = readSupportStrArr('he_support_plan_result');
            const calcSubIds = [...new Set([...(SUPPORT_LEVELS[supportLevel]?.subs || []), ...computedIds])];
             // ПЛАН 2 (общий): внешние вещества (миксы/питание), которых нет в плане калькулятора
            let extIds: string[] = [];
            try {
              const generalData: unknown[] = readSupportArr('he_general_plan');
              if (generalData.length > 0) extIds = (generalData as string[]).filter((id: string) => !calcSubIds.includes(id));
              else extIds = getMergedExternalSubIds();
            } catch { try { extIds = getMergedExternalSubIds(); } catch {} }
            const levelSubIds = [...new Set([...calcSubIds, ...extIds])];
            const planItems = levelSubIds.map((id:string) => {
              const sub = catalogSubstances.find((s:any) => s.id === id);
              // Реальная доза из справочника; если её нет — честное «—», а не
              // выдуманные «500 мг, с едой» у каждого вещества отчёта.
              const dos = DEFAULT_DOSAGES[id] || DEFAULT_DOSAGES[id.toLowerCase()] || null;
              const plan = calcSubIds.includes(id) ? 'calc' : 'general';
              return { id, name:sub?.name||id, dose: dos ? formatDefaultDose(id, dos.mg) : '—', timing: dos?.timing || '', categories:sub?.categories||[], mechanisms:sub?.mechanisms||[], plan };
            });
            const report = {
              id: Date.now().toString(),
              date: new Date().toISOString(), level:supportLevel, items:planItems,
              substanceCount: catalogSubstances.length, interactionCount: ALL_INTERACTIONS.length,
              timestamp: Date.now()
            };
const archive: any[] = readSupportArr('he_support_reports_archive');
archive.unshift(report);
writeSupportJSON('he_support_reports_archive', archive);
writeSupportJSON('he_support_report_current', report);
// 26 сен 2026 (E0.12): удалены ДВА write-only ключа — дубли срезов одного и того же
// массива отчётов (имена намеренно не привожу, иначе source-guard по «запрещённым
// литералам» ловил бы сам себя в комментарии; суть — в тексте ниже).
// Оба писали срезы массива, который уже сохраняется в `he_support_reports_archive`
// (этот ключ читается при следующей генерации отчёта) — то есть дублировали данные,
// которые никто не читает, причём с РАЗНЫМИ кэшами (20 против 10 записей), из-за
// чего три источника разъезжались.
// Практический вред: cloud-kv перехватывает setItem, то есть каждая такая запись
// ещё и улетала в облако целиком, съедая квоту и трафик ради данных, которые
// невозможно прочитать. Канон хранения: один источник на сущность.
setReportGenerated(true);
          }} style={{ width:'100%', padding:'10px', borderRadius:8, border:'none', cursor:'pointer', background:'var(--accent, #00e68a)', color:'var(--accent-contrast, #06281c)', fontWeight:700, fontSize:11 }}>📊 Сгенерировать отчёт</button>

          {/* Archive */}
          {(() => {
            const archive: any[] = readSupportArr('he_support_reports_archive');
            if (archive.length === 0) return null;
            return (
              <div style={{ marginTop:8 }}>
                <div style={{ fontSize:10, fontWeight:600, color:'var(--text-dim)', marginBottom:4 }}>Архив отчётов</div>
                {archive.slice(0,10).map((r: any, i: any) => (
                  <div key={i} style={{ display:'flex', justifyContent:'space-between', alignItems:'center', padding:'6px 10px', marginBottom:4, background:'var(--bg-secondary)', borderRadius:8, border:'1px solid var(--border)' }}>
                    <div>
                      <div style={{ fontSize:9, color:'var(--text-light)' }}>Отчёт {r.level || ''} · {r.items?.length || 0} препаратов</div>
                      {(() => {
                        const calcN = (r.items || []).filter((it: any) => it.plan !== 'general').length;
                        const genN = (r.items || []).filter((it: any) => it.plan === 'general').length;
                        return genN > 0 ? (
                          <div style={{ fontSize:8, color:'var(--text-dim)' }}>Калькулятор: {calcN} · Общий (+внешние): {genN}</div>
                        ) : null;
                      })()}
                      <div style={{ fontSize:8, color:'var(--text-dim)' }}>{new Date(r.date).toLocaleDateString('ru-RU')}</div>
                    </div>
                    <button onClick={() => {
                      const arch: any[] = readSupportArr('he_support_reports_archive');
                      const realIdx = arch.findIndex((x: any) => x.id === r.id);
                      if (realIdx >= 0) { arch.splice(realIdx, 1); writeSupportJSON('he_support_reports_archive', arch); setFavRefresh((prev:number) => prev + 1); }
                    }} style={{ padding:'6px 10px', borderRadius:10, fontSize:12, minHeight:44, minWidth:44, cursor:'pointer', background:'rgba(239,68,68,0.1)', border:'1px solid rgba(239,68,68,0.3)', color:'#ef4444' }}>🗑</button>
                  </div>
                ))}
              </div>
            );
          })()}
        </div>
      )}
    </div>
  );
};
