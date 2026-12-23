/**
 * RecoveryPanel.tsx — T8/BB13: восстановление + readiness + мобилити/преабил (Этап INT5).
 * REUSE recovery-optimization.engine (analyzeRecovery/shouldTrain) + federation-grip-mobility.engine (getMobilityFlows/getAllCorrectives).
 */
import React, { useMemo, useState } from 'react';
import { analyzeRecovery, shouldTrain, type RecoveryOutput } from '../../../engines/recovery-optimization.engine';
import { getMobilityFlows, getAllCorrectives } from '../../../engines/federation-grip-mobility.engine';
import { DeloadProtocolCard } from '../TrainingScreen_parts/DeloadProtocolCard';
import { getProfile, updateSection } from '../../../core/profile-manager';
import { localIsoDate } from '../../../core/local-date';
import { useEditorToast } from '../TrainingScreen_parts/EditorToast';

const CARD: React.CSSProperties = { background: 'var(--surface-1, #12161d)', border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', borderRadius: 'var(--ath-radius, 14px)', padding: 12, margin: '6px 0', boxShadow: 'var(--ath-shadow-card, 0 1px 0 rgba(255,255,255,0.04) inset, 0 8px 24px rgba(0,0,0,0.28))' };
const ACCENT = 'var(--accent, #00e68a)';
const IN: React.CSSProperties = { background: 'var(--surface-2, #181d26)', color: 'var(--text, #f8fafc)', border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', borderRadius: 'var(--ath-radius-sm, 10px)', padding: '8px', minHeight: 48, width: '100%', boxSizing: 'border-box' as const };
const SEL: React.CSSProperties = { ...IN, minHeight: 44 };
const LABEL: React.CSSProperties = { color: 'var(--text, #f8fafc)', fontSize: 11, margin: '4px 0 2px' };
const H: React.CSSProperties = { color: 'var(--text, #f8fafc)', fontSize: 14, fontWeight: 600, margin: '4px 0 6px' };
const SMALL: React.CSSProperties = { color: 'var(--text, #f8fafc)', fontSize: 12, lineHeight: 1.4 };
const ROW: React.CSSProperties = { display: 'flex', justifyContent: 'space-between', padding: '4px 0', borderBottom: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', fontSize: 12, color: 'var(--text, #f8fafc)' };

const labelColor = (l: string) => l === 'Отлично' ? ACCENT : l === 'Хорошо' ? 'var(--accent, #00e68a)' : l === 'Средне' ? 'var(--warning, #ffa502)' : l === 'Низко' ? 'var(--warning, #ffa502)' : 'var(--danger, #ff4757)';

export const RecoveryPanel: React.FC = () => {
  // Тосты — канонический хук TrainingScreen_parts (alert() заменён, см. §4 плана).
  const { showToast, ToastNode } = useEditorToast();
  // ── Локальный state (поля остаются локальными) ──
  const [sleepHours, setSleepHours] = useState(7.5);
  const [sleepQuality, setSleepQuality] = useState(4);
  const [rmssd, setRmssd] = useState(55);
  const [restingHR, setRestingHR] = useState(58);
  const [readiness, setReadiness] = useState(70);
  const [fatigue, setFatigue] = useState(30);
  const [trainDays, setTrainDays] = useState(4);
  const [phase, setPhase] = useState<'accumulation' | 'intensification' | 'peaking' | 'deload'>('accumulation');
  const [recentPR, setRecentPR] = useState(false);
  const [injuries, setInjuries] = useState('');
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null);

  // ── Кнопка «📋 Из профиля» — однократная загрузка из UnifiedSettings в локальный state ──
  const autofillFromProfile = () => {
    try {
      const p = getProfile();
      const s = (p.settings || {}) as any;
      if (s.lifestyle?.sleepHours !== undefined) setSleepHours(s.lifestyle.sleepHours);
      if (s.lifestyle?.sleepQuality) {
        const map: Record<string, number> = { good: 5, fair: 3, poor: 1 };
        setSleepQuality(map[s.lifestyle.sleepQuality] ?? 3);
      }
      if (s.lifestyle?.restingHR) setRestingHR(s.lifestyle.restingHR);
      if (s.lifestyle?.morningHRV) setRmssd(s.lifestyle.morningHRV);
      if (s.lifestyle?.fatigueLevel !== undefined) setFatigue(s.lifestyle.fatigueLevel * 10); // шкала 1-10 → 0-100
      if (s.training?.daysPerWeek) setTrainDays(s.training.daysPerWeek);
    } catch (e) { console.error('[RecoveryPanel.autofillFromProfile]', e); }
  };

  // ── Кнопка «💾 Сохранить в профиль» — явная запись обратно ──
  const saveToProfile = () => {
    try {
      updateSection('lifestyle', {
        sleepHours,
        sleepQuality: sleepQuality >= 4 ? 'good' : sleepQuality >= 2 ? 'fair' : 'poor',
        restingHR,
        morningHRV: rmssd,
        baselineHrvRatio: 1.0, // можно уточнить, если нужно
        fatigueLevel: Math.min(10, Math.max(1, Math.round(fatigue / 10))),
      });
      updateSection('training', { daysPerWeek: trainDays });
      if (injuries.trim()) {
        // Травмы из строки → массив {location, type, ...} (минимум для записей)
        const list = injuries.split(',').map(s => s.trim()).filter(Boolean);
        const existing = getProfile().settings?.health?.injuries || [];
        const merged = [
          ...existing,
          ...list.filter(loc => !existing.some((e: any) => e.location === loc))
            .map(loc => ({ id: 'rec_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6), location: loc, type: 'muscle' as const, painLevel: 3, movementLimit: 'mild' as const, side: 'both' as const, chronic: false, date: localIsoDate() })),
        ];
        updateSection('health', { injuries: merged });
      }
      setLastSavedAt(Date.now());
      showToast('✓ Сохранено в профиль', 'success');
    } catch (e) {
      console.error('[RecoveryPanel.saveToProfile]', e);
      showToast('Ошибка сохранения: ' + (e as Error).message, 'error');
    }
  };

  const flows = useMemo(() => getMobilityFlows(), []);
  const correctives = useMemo(() => getAllCorrectives().slice(0, 12), []);

  const out: RecoveryOutput | null = useMemo(() => {
    try {
      return analyzeRecovery({
        sleep: { hours: sleepHours, quality: sleepQuality, bedtime: '23:00', wakeTime: '07:00', latencyMin: 10, awakenings: 1 },
        hrv: { rmssd, sdnn: 50, restingHR, readinessScore: readiness },
        fatigueScore: fatigue / 100,
        trainingDaysThisWeek: trainDays,
        currentWeek: 4,
        periodizationPhase: phase,
        recentPR,
        injuryHistory: injuries.split(',').map(s => s.trim()).filter(Boolean),
      });
    } catch { return null; }
  }, [sleepHours, sleepQuality, rmssd, restingHR, readiness, fatigue, trainDays, phase, recentPR, injuries]);

  const verdict = useMemo(() => out ? shouldTrain(out.overallRecoveryIndex, fatigue / 100) : null, [out, fatigue]);

  return (
    <div className="pl-recovery">
      {ToastNode}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
        <div><div style={LABEL}>Сон, часы</div><input style={{ ...(IN), minHeight: 48 }} type="number" min={0} max={12} step={0.5} value={sleepHours} onChange={e => setSleepHours(+e.target.value)} /></div>
        <div><div style={LABEL}>Качество сна 1-5</div><input style={{ ...(IN), minHeight: 48 }} type="number" min={1} max={5} value={sleepQuality} onChange={e => setSleepQuality(+e.target.value)} /></div>
        <div><div style={LABEL}>HRV (rmssd), мс</div><input style={{ ...(IN), minHeight: 48 }} type="number" value={rmssd} onChange={e => setRmssd(+e.target.value)} /></div>
        <div><div style={LABEL}>Пульс покоя</div><input style={{ ...(IN), minHeight: 48 }} type="number" value={restingHR} onChange={e => setRestingHR(+e.target.value)} /></div>
        <div><div style={LABEL}>Readiness 0-100</div><input style={{ ...(IN), minHeight: 48 }} type="number" min={0} max={100} value={readiness} onChange={e => setReadiness(+e.target.value)} /></div>
        <div><div style={LABEL}>Усталость 0-100</div><input style={{ ...(IN), minHeight: 48 }} type="number" min={0} max={100} value={fatigue} onChange={e => setFatigue(+e.target.value)} /></div>
        <div><div style={LABEL}>Тренировок на неделе</div><input style={{ ...(IN), minHeight: 48 }} type="number" min={0} max={7} value={trainDays} onChange={e => setTrainDays(+e.target.value)} /></div>
        <div><div style={LABEL}>Фаза</div><select style={SEL} value={phase} onChange={e => setPhase(e.target.value as any)}>
          {['accumulation','intensification','peaking','deload'].map(p => <option key={p} value={p}>{p}</option>)}
        </select></div>
        <div><div style={LABEL}>Недавний PR</div><select style={SEL} value={recentPR ? '1' : '0'} onChange={e => setRecentPR(e.target.value === '1')}><option value="0">Нет</option><option value="1">Да</option></select></div>
        <div style={{ gridColumn: 'span 3' }}><div style={LABEL}>Травмы (через запятую: knee, spine, shoulder…)</div><input style={{ ...(IN), minHeight: 48 }} value={injuries} onChange={e => setInjuries(e.target.value)} placeholder="например: knee, lower_back" /></div>
      </div>

      <div style={{ display: 'flex', gap: 8, margin: '10px 0', flexWrap: 'wrap' }}>
        <button
          onClick={autofillFromProfile}
          aria-label="Загрузить из Профиля"
          style={{
            flex: 1, minHeight: 44, padding: '10px 14px', borderRadius: 8, cursor: 'pointer',
            background: 'var(--surface-2, #181d26)', color: 'var(--accent-purple, #a78bfa)', fontWeight: 700, fontSize: 12,
            border: '1px solid var(--accent-purple, #a78bfa)',
          }}
        >📋 Из профиля</button>
        <button
          onClick={saveToProfile}
          aria-label="Сохранить в Профиль"
          style={{
            flex: 1, minHeight: 44, padding: '10px 14px', borderRadius: 8, cursor: 'pointer',
            background: 'var(--accent-soft, rgba(0,230,138,0.14))', color: 'var(--accent, #00e68a)', fontWeight: 700, fontSize: 12,
            border: '1px solid var(--accent-line, rgba(0,230,138,0.45))',
          }}
        >💾 Сохранить в профиль</button>
      </div>
      {lastSavedAt && (
        <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)', marginBottom: 6, textAlign: 'center' }}>
          ✓ Сохранено: {new Date(lastSavedAt).toLocaleTimeString('ru')}
        </div>
      )}

      {out && verdict && (
        <div>
          <div style={{ ...CARD, borderColor: labelColor(out.readinessLabel) }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={H}>🔋 Восстановление</div>
              <div style={{ color: labelColor(out.readinessLabel), fontWeight: 700, fontSize: 16 }}>{out.overallRecoveryIndex}/100 · {out.readinessLabel}</div>
            </div>
            <div style={ROW}><span>Сон</span><span style={{ color: ACCENT }}>{out.sleepScore}</span></div>
            <div style={ROW}><span>HRV</span><span style={{ color: ACCENT }}>{out.hrvScore}</span></div>
            <div style={ROW}><span>Readiness</span><span style={{ color: ACCENT }}>{out.readinessScore}</span></div>
            <div style={ROW}><span>Риск перетрена</span><span style={{ color: out.overtrainingRisk > 60 ? 'var(--danger, #ff4757)' : ACCENT }}>{out.overtrainingRisk}/100</span></div>
            <div style={ROW}><span>Суперкомпенсация</span><span>~{out.supercompensationHours}ч</span></div>
            {out.deloadRecommended && <div style={{ ...SMALL, color: 'var(--warning, #ffa502)', marginTop: 6 }}>⚠ Разгрузка рекомендована: {out.deloadReason}</div>}
            {out.deloadRecommended && (
              <div style={{ marginTop: 8 }}>
                <DeloadProtocolCard ctx={{
                  acwr: 1.3, weeksSinceDeload: 6, fatigue: fatigue, recovery: readiness,
                  hasCompetitionSoon: false, jointPain: injuries.length > 0, cnsFatigue: out.overtrainingRisk > 50,
                  goal: 'hypertrophy',
                }} />
              </div>
            )}
          </div>

          <div style={{ ...CARD, borderColor: verdict.train ? ACCENT : 'var(--danger, #ff4757)' }}>
            <div style={H}>{verdict.train ? '✅ Тренироваться' : '🛑 Отдых'}</div>
            <div style={SMALL}>{verdict.message}</div>
            {verdict.train && <div style={SMALL}>Модификатор интенсивности: {verdict.intensityMod > 0 ? '+' : ''}{Math.round(verdict.intensityMod * 100)}%</div>}
          </div>

          {out.recommendations.length > 0 && <div style={CARD}><div style={H}>📋 Рекомендации</div>{out.recommendations.map((r, i) => <div key={i} style={SMALL}>• {r}</div>)}</div>}

          <div style={CARD}>
            <div style={H}>🤸 Мобилити-флоу (разминка/преабил)</div>
            {flows.slice(0, 4).map(f => (
              <div key={f.name} style={{ padding: '6px 0', borderBottom: '1px solid var(--border-subtle, rgba(255,255,255,0.08))' }}>
                <div style={{ color: 'var(--text, #f8fafc)', fontSize: 12, fontWeight: 600 }}>{f.name} <span style={{ color: 'var(--text, #f8fafc)' }}>· {f.durationMin}мин · {f.targetAreas.join(', ')}</span></div>
                <div style={{ ...SMALL, color: 'var(--text, #f8fafc)' }}>{f.exercises.slice(0, 4).map(e => e.name).join(' · ')}</div>
              </div>
            ))}
          </div>

          <div style={CARD}>
            <div style={H}>🩹 Корректирующие упражнения</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
              {correctives.map((c, i) => <span key={i} style={{ fontSize: 10, padding: '3px 6px', borderRadius: 6, background: 'var(--accent-soft, rgba(0,230,138,0.14))', color: ACCENT }}>{c}</span>)}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default RecoveryPanel;
