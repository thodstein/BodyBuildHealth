/** MixPresetsCard.tsx — Пресеты здоровья (тренировочные миксы оздоровительной направленности).
 *  Калькулятор-карточка в зоне «Интеллект тренировки»: 7 готовых составов pre/intra/post
 *  (жиросжигание, суставы, ЖКТ, сон, гидратация, противовоспалительный, иммунитет).
 *  REUSE: training-mix-scoring.engine (MIX_TEMPLATES, getDefaultTemplate, resolveTemplateItems),
 *  support-plan-bridge (pushSubsToPlan), training-profile, TrainingPopups (PopupNumber). */
import React, { useState, useMemo, useEffect } from 'react';
import { useDataLink } from '../../../core/data-link';
import {
  MIX_TEMPLATES, resolveTemplateItems, calculateMixScore, type MixTemplate, type MixRenderItem,
} from '../../../engines/training-mix-scoring.engine';
import { mixSafetyGates } from '../../../engines/mix-safety-gates.engine';
import { loadTrainingProfile } from './training-profile';
import { pushSubsToPlan } from './support-plan-bridge';
import { PopupNumber } from '../SRCBBScreen_parts/TrainingPopups';
import {
  saveMixToDiaryAndFavorites, queueMixToSupportPlan,
  type SaveMixResult, type PlanSubstance,
} from '../../../engines/training-plan-save.engine';

const ACCENT = '#00e68a';
const DIM = '#fff';
const CARD: React.CSSProperties = { padding: 14, borderRadius: 12, background: 'rgba(24,24,27,0.4)', border: '1px solid rgba(255,255,255,0.05)', marginBottom: 12 };
const H: React.CSSProperties = { fontSize: 13, fontWeight: 700, color: '#fff', margin: '0 0 8px' };

const TIMING_RU: Record<string, string> = { pre: 'До тренировки', intra: 'Во время', post: 'После' };

/** ID пресетов здоровья (в порядке из MIX_TEMPLATES). */
const HEALTH_GOALS = ['fat_loss', 'joint', 'gut', 'sleep', 'hydration', 'antiinflammatory', 'immunity'];

export const MixPresetsCard: React.FC = () => {
  const linked = useDataLink();
  const prof = useMemo(() => loadTrainingProfile(), []);
  const [goal, setGoal] = useState<string>(() => {
    try { return (JSON.parse(localStorage.getItem('he_mix_preset_v1') || '{}').goal) || 'fat_loss'; } catch { return 'fat_loss'; }
  });
  const [bwInput, setBwInput] = useState<number>(() => {
    try { return Number(JSON.parse(localStorage.getItem('he_mix_preset_v1') || '{}').bw) || prof.bodyWeight || 80; } catch { return prof.bodyWeight || 80; }
  });
  const [mult, setMult] = useState<number>(() => {
    try { const m = Number(JSON.parse(localStorage.getItem('he_mix_preset_v1') || '{}').mult); return m >= 0.5 && m <= 2 ? m : 1; } catch { return 1; }
  });
  const [pushed, setPushed] = useState(false);
  const [savePopup, setSavePopup] = useState<{ step: 'confirm' | 'done'; toPlan: boolean; result: SaveMixResult | null } | null>(null);

  // только пресеты здоровья, по id (goal у antiinflammatory/immunity совпадает — ловим по id)
  const tpls: MixTemplate[] = useMemo(
    () => HEALTH_GOALS.map(id => MIX_TEMPLATES.find(t => t.id === id)).filter(Boolean) as MixTemplate[],
    [],
  );
  const tpl = useMemo(() => tpls.find(t => t.id === goal) || tpls[0], [tpls, goal]);

  const phases = useMemo(() => {
    if (!tpl) return null;
    return {
      pre: resolveTemplateItems(tpl.pre, mult, bwInput),
      intra: resolveTemplateItems(tpl.intra, mult, bwInput),
      post: resolveTemplateItems(tpl.post, mult, bwInput),
    };
  }, [tpl, mult, bwInput]);

  const allIds = useMemo(() => {
    if (!phases) return [] as string[];
    return (['pre', 'intra', 'post'] as const).flatMap(t => phases[t].map(r => r.id)).filter(Boolean);
  }, [phases]);

  const planSubstances: PlanSubstance[] = useMemo(() => {
    if (!phases) return [] as PlanSubstance[];
    return (['pre', 'intra', 'post'] as const).flatMap(t =>
      phases[t].map(r => ({
        id: r.id, name: r.name, dose: String(r.dose ?? ''), unit: r.unit || 'мг', mg: r.mg, note: r.note, timing: t,
      })),
    );
  }, [phases]);

  const presetTitle = tpl ? tpl.name.replace(/^[^\s]+\s/, '') : goal;

  useEffect(() => {
    try { localStorage.setItem('he_mix_preset_v1', JSON.stringify({ goal, bw: bwInput, mult })); } catch {}
  }, [goal, bwInput, mult]);

  // Эпик B+C: скор пресетов + гейты (цинк/вит.C/омега/мелатонин)
  const presetScore = useMemo(() => {
    if (!phases) return null;
    try {
      const subs = (['pre', 'intra', 'post'] as const).flatMap(t => phases[t].map(r => ({ id: r.id, name: r.name, doseMg: r.mg })));
      const withDose = subs.filter(s => s.doseMg > 0);
      if (withDose.length === 0) return null;
      return calculateMixScore(withDose, {
        goal: (tpl?.goal as any) || 'recovery', timing: 'post', weightKg: bwInput, isOnCycle: false,
        drugs: { insulin: false, igf: false, gh: false, mgf: false, glp1: false },
        hasNandrolone: false,
        userElectrolytes: { sodiumMmolL: 140, potassiumMmolL: 4.2, chlorideMmolL: 102 },
        workoutType: 'moderate', timeOfDay: 'morning', workoutDurationMin: 90,
      });
    } catch { return null; }
  }, [phases, tpl, bwInput]);

  const presetGates = useMemo(() => {
    if (!phases) return [];
    try {
      const items = (['pre', 'intra', 'post'] as const).flatMap(t => phases[t].map(r => ({ id: r.id, mg: r.mg })));
      const zinc = items.filter(i => i.id === 'zinc').reduce((a, s) => a + (s.mg || 0), 0);
      const vc = items.filter(i => i.id === 'vitamin_c').reduce((a, s) => a + (s.mg || 0), 0);
      const om = items.filter(i => i.id === 'omega3').reduce((a, s) => a + (s.mg || 0), 0);
      const mel = items.filter(i => i.id === 'melatonin').reduce((a, s) => a + (s.mg || 0), 0);
      const s: any = (linked.profile?.settings as any) || {};
      const personal = s.personal || {};
      const goals = s.goals || {};
      const age = Number(personal.age ?? s.age) || undefined;
      const sex = String(personal.sex ?? s.sex ?? '').toLowerCase();
      const lifeStage = String(goals.lifeStage ?? '').toLowerCase();
      const courseIds = (linked.course || []).map((c: any) => String(c.substanceId || '').toLowerCase()).join(' ');
      return mixSafetyGates(items, {
        caffeineMg: 0, bwKg: bwInput, hasInsulin: false,
        zincMgTotal: zinc, vitaminCMgTotal: vc, omega3MgTotal: om, melatoninMg: mel,
        ageYears: age, isTeen: age != null && age < 18,
        isPregnant: sex === 'female' && /pregnan|беремен|lactat|лактация/.test(lifeStage),
        takesAnticoagulant: /aspirin|warfarin|heparin|clopidogrel|apixaban|rivaroxaban|dabigatran|anticoag|аспирин|варфарин|гепарин/.test(courseIds),
      });
    } catch { return []; }
  }, [phases, bwInput, linked.profile?.settings, linked.course]);

  const chip = (active: boolean) => ({
    padding: '6px 10px', borderRadius: 10, cursor: 'pointer', fontSize: 10, fontWeight: 700,
    background: active ? 'rgba(0,230,138,0.15)' : 'rgba(255,255,255,0.04)',
    border: active ? `1px solid ${ACCENT}` : '1px solid rgba(255,255,255,0.08)',
    color: active ? ACCENT : '#fff', transition: 'all 0.15s', textAlign: 'center' as const,
    whiteSpace: 'nowrap' as const, overflow: 'hidden' as const, textOverflow: 'ellipsis' as const,
  });

  const onPush = () => {
    const n = pushSubsToPlan(allIds, 'mix', `Микс: ${tpl?.name || goal}`);
    if (n > 0) { setPushed(true); setTimeout(() => setPushed(false), 1800); }
    else {
      try { (window as any).showToast?.('Все вещества микса — питание — в план поддержки не добавлены.', 'info'); } catch {}
    }
  };

  const Item: React.FC<{ r: MixRenderItem }> = ({ r }) => (
    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, padding: '6px 0', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
      <div style={{ flex: '1 1 auto', minWidth: 0 }}>
        <div style={{ fontSize: 11, color: '#fff', fontWeight: 700, wordBreak: 'break-word' }}>{r.name}</div>
        <div style={{ fontSize: 10, color: DIM, wordBreak: 'break-word' }}>{r.note}</div>
      </div>
      <div style={{ flex: '0 0 auto', textAlign: 'right', whiteSpace: 'nowrap' }}>
        <div style={{ fontSize: 11, color: ACCENT, fontWeight: 700 }}>{r.dose}{r.unit}</div>
        <div style={{ fontSize: 10, color: DIM, whiteSpace: 'nowrap' }}>{r.mg > 0 ? (r.mg >= 1000 ? (r.mg / 1000).toFixed(1) + 'г' : r.mg + 'мг') : 'доза в упаковке'}</div>
      </div>
    </div>
  );

  return (
    <div className="train-mixpresets" style={{ maxWidth: 720, margin: '0 auto', padding: 12, color: '#fff' }}>
      <div style={H}>🧪 Пресеты здоровья</div>
      <div style={{ fontSize: 10, color: DIM, marginBottom: 10 }}>
        Готовые составы pre/intra/post: жиросжигание, суставы, ЖКТ, сон, гидратация, противовоспалительный, иммунитет. Выберите цель, подгоните вес и множитель дозы.
      </div>

      <div style={CARD}>
        <div style={H}>🎯 Цель пресета</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 6, marginBottom: 8 }}>
          {tpls.map(t => {
            const label = t.name.replace(/^[^\s]+\s/, ''); // убрать эмодзи-префикс
            return <div key={t.id} onClick={() => setGoal(t.id)} style={chip(goal === t.id)}>{label}</div>;
          })}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <PopupNumber label="⚖️ Вес тела" value={bwInput} min={30} max={250} suffix=" кг" onChange={setBwInput} />
          <PopupNumber label="Множитель дозы" value={mult} min={0.5} max={2} step={0.1} suffix="×" onChange={setMult} />
        </div>
      </div>

      {tpl && phases && (
        <div style={CARD}>
          <div style={{ fontSize: 13, fontWeight: 700, color: '#fff', margin: '0 0 4px' }}>{tpl.name}</div>
          <div style={{ fontSize: 10, color: DIM, marginBottom: 8 }}>{tpl.description}</div>
          {presetScore && (
            <div style={{ marginBottom: 6 }}>
              <div style={{ fontSize: 12, color: presetScore.color, fontWeight: 800 }}>
                Скор покрытия: {presetScore.compositeScore} · {presetScore.label}
              </div>
              <div style={{ fontSize: 10, color: '#fff' }}>ориентир покрытия, не прогноз эффекта</div>
            </div>
          )}
          {presetGates.length > 0 && (
            <div style={{ marginBottom: 6 }} role="alert">
              {presetGates.map((g, i) => (
                <div key={i} style={{ fontSize: 11, color: g.level === 'block' ? '#ef4444' : '#f59e0b' }}>• {g.text}</div>
              ))}
            </div>
          )}
          {(['pre', 'intra', 'post'] as const).map(t => {
            const items = phases[t];
            if (!items || items.length === 0) {
              if (tpl && tpl.id === 'sleep' && t === 'intra') {
                return <div key={t} style={{ fontSize: 11, color: '#fff', margin: '6px 0 4px' }}>⏱️ Во время: интра не нужен — сон-пресет принимается до/после сна.</div>;
              }
              return null;
            }
            return (
              <div key={t} style={{ marginBottom: 10 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: '#fff', margin: '6px 0 4px' }}>⏱️ {TIMING_RU[t]} ({items.length})</div>
                {items.map((r, i) => <Item key={i} r={r} />)}
              </div>
            );
          })}
        </div>
      )}

      <div style={{ marginTop: 8, padding: 10, borderRadius: 10, background: 'rgba(0,230,138,0.06)', border: '1px solid rgba(0,230,138,0.2)' }}>
        <div style={{ fontSize: 10, color: '#fff', marginBottom: 8 }}>
          Сохранение пресета: запись в дневник тренировок + вещества в избранное БАД + рекомендации. Также можно отправить все вещества пресета «{presetTitle}» напрямую в план поддержки.
        </div>
        <button type="button" onClick={() => { if (planSubstances.length > 0) setSavePopup({ step: 'confirm', toPlan: false, result: null }); }}
          style={{ width: '100%', padding: 12, borderRadius: 10, border: 'none', cursor: 'pointer', background: 'linear-gradient(135deg,#00e68a,#00c853)', color: '#000', fontWeight: 800, fontSize: 13, minHeight: 44, marginBottom: 8 }}>
          💾 Сохранить в дневник и избранное
        </button>
        <button type="button" onClick={onPush} style={{ width: '100%', padding: 12, borderRadius: 10, border: 'none', cursor: 'pointer', background: pushed ? 'rgba(0,230,138,0.9)' : 'linear-gradient(135deg,#8b5cf6,#7c3aed)', color: '#fff', fontWeight: 800, fontSize: 13, minHeight: 44 }}>
          {pushed ? '✓ Добавлено в план поддержки' : '📋 В план поддержки'}
        </button>
      </div>

      {savePopup && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.65)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 999, padding: 16 }} onClick={e => { if (e.target === e.currentTarget && savePopup.step === 'done') setSavePopup(null); }}>
          <div style={{ maxWidth: 420, width: '100%', background: '#1a1a1f', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 14, padding: 16, boxShadow: '0 12px 40px rgba(0,0,0,0.5)' }}>
            {savePopup.step === 'confirm' ? (
              <>
                <div style={{ fontSize: 15, fontWeight: 800, color: '#fff', marginBottom: 10 }}>💾 Сохранение пресета «{presetTitle}»</div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 12, color: '#fff', padding: '6px 0', borderBottom: '1px solid rgba(255,255,255,0.05)' }}><span>📓</span><span><b>Дневник тренировок</b> — запись с составом ({planSubstances.length} веществ) и дозами.</span></div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 12, color: '#fff', padding: '6px 0', borderBottom: '1px solid rgba(255,255,255,0.05)' }}><span>⭐</span><span><b>Избранное БАД</b> — добавятся вещества набора (без дублей).</span></div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 12, color: '#fff', padding: '6px 0', borderBottom: '1px solid rgba(255,255,255,0.05)' }}><span>💊</span><span><b>Рекомендации</b> — анализ препаратов: дозы, предупреждения, мониторинг, конфликты. Сохранятся в избранном БАД.</span></div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={savePopup.toPlan}
                  onClick={() => setSavePopup(prev => prev ? { ...prev, toPlan: !prev.toPlan } : prev)}
                  style={{
                    width: '100%',
                    minHeight: 44,
                    display: 'flex',
                    gap: 8,
                    alignItems: 'flex-start',
                    margin: '10px 0',
                    padding: 10,
                    borderRadius: 8,
                    background: savePopup.toPlan ? 'rgba(0,230,138,0.12)' : 'rgba(255,255,255,0.03)',
                    border: `1px solid ${savePopup.toPlan ? 'rgba(0,230,138,0.4)' : 'rgba(255,255,255,0.12)'}`,
                    cursor: 'pointer',
                    fontSize: 12,
                    color: '#fff',
                    textAlign: 'left',
                  }}
                >
                  <span style={{ display: 'inline-flex', width: 20, height: 20, flexShrink: 0, borderRadius: 6, alignItems: 'center', justifyContent: 'center', background: savePopup.toPlan ? '#00e68a' : 'rgba(255,255,255,0.12)', color: '#000', fontSize: 11, fontWeight: 800, marginTop: 2 }}>{savePopup.toPlan ? '✓' : ''}</span>
                  <span>🧮 <b>Внести в план поддержки</b> — вещества попадут в калькулятор поддержки: расчёт рисков, дозировок и карточка «Тренировочные миксы и пресеты здоровья».</span>
                </button>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="button" onClick={() => setSavePopup(null)} style={{ flex: 1, padding: '10px 14px', borderRadius: 8, border: 'none', cursor: 'pointer', fontWeight: 700, fontSize: 13, background: 'rgba(255,255,255,0.08)', color: '#fff', minHeight: 44 }}>Отмена</button>
                  <button type="button" onClick={() => {
                    try {
                      const input = {
                        title: `Пресет: ${presetTitle}`,
                        kind: 'preset' as const,
                        goal,
                        score: undefined as number | undefined,
                        label: undefined as string | undefined,
                        weightKg: bwInput,
                        substances: planSubstances,
                        course: (linked.course || []).map((c: any) => ({ id: c.substanceId || '', name: c.name || c.substanceId })),
                      };
                      const result = saveMixToDiaryAndFavorites(input);
                      if (savePopup.toPlan) queueMixToSupportPlan(result.rec);
                      setSavePopup({ step: 'done', toPlan: savePopup.toPlan, result });
                    } catch { /* ignore */ }
                  }} style={{ flex: 1, padding: '10px 14px', borderRadius: 8, border: 'none', cursor: 'pointer', fontWeight: 700, fontSize: 13, background: 'linear-gradient(135deg,#00e68a,#00c853)', color: '#000', minHeight: 44 }}>Сохранить</button>
                </div>
              </>
            ) : (
              <>
                <div style={{ fontSize: 15, fontWeight: 800, color: '#00e68a', marginBottom: 10 }}>✅ Сохранено</div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 12, color: '#fff', padding: '6px 0', borderBottom: '1px solid rgba(255,255,255,0.05)' }}><span>📓</span><span>Запись «{presetTitle}» добавлена в <b>дневник тренировок</b> ({planSubstances.length} веществ).</span></div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 12, color: '#fff', padding: '6px 0', borderBottom: '1px solid rgba(255,255,255,0.05)' }}><span>⭐</span><span>В <b>избранное БАД</b> добавлено{savePopup.result && savePopup.result.addedFavCount > 0 ? ` новых веществ: +${savePopup.result.addedFavCount}` : ' новых веществ: 0 (уже в избранном)'}.</span></div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 12, color: '#fff', padding: '6px 0', borderBottom: '1px solid rgba(255,255,255,0.05)' }}><span>💊</span><span><b>Рекомендации сохранены</b>: {savePopup.result ? savePopup.result.rec.substances.length : 0} препаратов проанализировано.</span></div>
                {savePopup.toPlan && <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 12, color: '#fff', padding: '6px 0', borderBottom: '1px solid rgba(255,255,255,0.05)' }}><span>🧮</span><span>Внесено в <b>план поддержки</b> — карточка «Тренировочные миксы и пресеты здоровья» в калькуляторе.</span></div>}
                <button type="button" onClick={() => setSavePopup(null)} style={{ marginTop: 12, width: '100%', padding: '10px 14px', borderRadius: 8, border: 'none', cursor: 'pointer', fontWeight: 700, fontSize: 13, background: 'linear-gradient(135deg,#00e68a,#00c853)', color: '#000', minHeight: 44 }}>Готово</button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default MixPresetsCard;
