/**
 * PeakWeekTab.tsx — под-вкладка «🏁 Тапер ББ» планировщика питания.
 *
 * Единая система пикинг-подготовки (bb-contest-prep.engine):
 * настройка протокола → тапер тренировок (Библиотека методик) → пик-неделя
 * 7 дней (ккал/БЖУ/вода/Na/K/тренировки/позы) → таймлайн дня шоу.
 *
 * «🏁 Применить тапер-план ББ» — сохраняет конфиг в профиль (goals.bbPeakConfig)
 * и перегенерирует план питания с оверлеем по реальной дате шоу.
 *
 * Все выборы — через PopupSelect/PopupNumber/PopupBool (нативные <select> с
 * appearance:none не открываются в Telegram WebView).
 */
import React, { useMemo, useState } from 'react';
import {
  buildBBContestPrep,
  validateBBContestPrepConfig,
  isoToday,
  isoAddDays,
  isoDiffDays,
  CONTEST_CATEGORY_LABELS,
  type BBContestPrepConfig,
  type BBContestCategory,
} from '../../../../engines/bb/bb-contest-prep.engine';
import { ContestPeakWeekCard } from '../../../../ui/components/contest-prep/ContestPeakWeekCard';
import {
  PeakWeekMonitorCard,
  ShowDayEmergencyCard,
  PrepLabsCard,
  ShowSeriesCard,
  ShowCoachCard,
} from '../../../../ui/components/contest-prep/PeakWeekProCard';
import { shareOrCopyText, printPlanHtml, downloadCoachFile } from './planner-day-print';
import { usePlanCtx } from './IndividualPlanContext';
import { getProfile } from '../../../../core/profile-manager';
import { ContestPrepConfigEditor } from '../../../../ui/components/contest-prep/ContestPrepConfigEditor';
import {
  saveContestPrepEverywhere,
  clearContestPrepEverywhere,
  loadContestPrepPlan,
  loadContestPrepConfig,
} from '../../../../engines/bb/bb-contest-prep-sync';
import { loadShowChecklist, toggleShowChecklistItem } from '../../../../engines/bb/bb-contest-prep.engine';

const ACCENT = '#f59e0b';
const DIM = '#fff';
const BTN_PRIMARY: React.CSSProperties = {
  flex: 1,
  padding: 12,
  borderRadius: 12,
  border: 'none',
  cursor: 'pointer',
  fontWeight: 800,
  fontSize: 12,
  minHeight: 48,
  background: 'linear-gradient(135deg,#fbbf24,#d97706)',
  color: '#000',
  boxShadow: '0 4px 18px rgba(245,158,11,0.35)',
};
const BTN_GHOST: React.CSSProperties = {
  flex: 1,
  padding: 11,
  borderRadius: 12,
  cursor: 'pointer',
  fontWeight: 700,
  fontSize: 11,
  minHeight: 44,
  background: 'rgba(255,255,255,0.05)',
  border: '1px solid rgba(255,255,255,0.12)',
  color: '#fff',
};
const CARD: React.CSSProperties = {
  padding: 14,
  borderRadius: 16,
  background: 'linear-gradient(180deg, rgba(28,28,32,0.96), rgba(20,20,23,0.92))',
  border: '1px solid rgba(255,255,255,0.07)',
  borderTop: '2px solid rgba(245,158,11,0.45)',
  marginBottom: 12,
  boxShadow: '0 8px 24px rgba(0,0,0,0.28), inset 0 1px 0 rgba(255,255,255,0.05)',
};
const CARD_TITLE: React.CSSProperties = {
  fontSize: 12,
  fontWeight: 800,
  color: '#fff',
  marginBottom: 8,
  display: 'flex',
  alignItems: 'center',
  gap: 6,
};

const MALE_CATS: BBContestCategory[] = ['mens_physique', 'classic_physique', 'mens_bb', 'bb_212'];
const FEMALE_CATS: BBContestCategory[] = ['bikini', 'figure', 'wellness', 'womens_physique', 'womens_bb'];

function defaultConfig(sex: 'male' | 'female', weightKg: number, bbCategory: string): BBContestPrepConfig {
  const fallback: BBContestCategory = sex === 'female' ? 'bikini' : 'mens_physique';
  const known = (sex === 'female' ? FEMALE_CATS : MALE_CATS).find((c) => c === bbCategory) ?? fallback;
  return {
    sex,
    category: known,
    weightKg: Math.max(40, Math.min(200, weightKg || 80)),
    bodyFatPct: undefined,
    experienceLevel: 'intermediate',
    enhanced: false,
    prepCount: 0,
    showDate: isoAddDays(isoToday(), 28),
    weeksOut: 3,
    trainingProtocol: 'bb',
    carbLoadStrategy: 'moderate',
    waterStrategy: 'stable',
    sodiumStrategy: 'stable',
  };
}

const chip: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 4,
  padding: '3px 8px',
  borderRadius: 999,
  fontSize: 9,
  fontWeight: 700,
};

export const PeakWeekTab: React.FC = () => {
  const ctx = usePlanCtx();
  const { bbPrepConfig, setBBPrepConfig, applyBBPeakToPlan, weight, sex, bbCategory, setPlanTab } = ctx;

  // PRO-3 Э12: план-первый черновик (единый контур чтения: план → легаси-конфиг → дефолт).
  const [draft, setDraft] = useState<BBContestPrepConfig>(() => {
    try {
      return loadContestPrepConfig() ?? bbPrepConfig ?? defaultConfig(sex, weight, bbCategory);
    } catch {
      return bbPrepConfig ?? defaultConfig(sex, weight, bbCategory);
    }
  });
  const [savedFlash, setSavedFlash] = useState(false);
  const [appliedFlash, setAppliedFlash] = useState(false);
  const [patchFlash, setPatchFlash] = useState(false);
  // Э5: тик обновления персистентного чек-листа готовности.
  const [showTick, setShowTick] = useState(0);
  const showCheckState = useMemo(() => loadShowChecklist(), [showTick, draft.showDate]);

  const patch = (p: Partial<BBContestPrepConfig>) => setDraft((prev) => ({ ...prev, ...p }));

  const validation = useMemo(() => validateBBContestPrepConfig(draft), [draft]);
  const effDraft = useMemo(() => {
    const v = validateBBContestPrepConfig(draft);
    return v.ok ? { ...draft, ...v.forced } : draft;
  }, [draft]);
  const result = useMemo(() => {
    // PRO-3 Э4: превью с персональной дозой trial из сохранённого плана (паритет с живыми целями).
    try {
      const existing = loadContestPrepPlan();
      const dose = existing?.peakWeek.carbDoseGPerKg;
      return buildBBContestPrep(effDraft, dose != null ? { carbDoseGPerKg: dose } : undefined);
    } catch {
      return null;
    }
  }, [effDraft, showTick]);

  const daysToShow = useMemo(() => {
    if (!result) return null;
    return isoDiffDays(isoToday(), result.config.showDate);
  }, [result]);

  // PRO-4: сохранённый единый план (id для монитора/лабов + полный контур для коуча).
  const existingPlan = useMemo(() => {
    try {
      return loadContestPrepPlan();
    } catch {
      return null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showTick, draft.showDate]);

  const autofillFromProfile = () => {
    try {
      const p = getProfile();
      const s = (p.settings || {}) as any;
      const w = Number(s.personal?.weight) || weight || 80;
      const h = Number(s.personal?.height) || 0;
      const sx: 'male' | 'female' = s.personal?.sex === 'female' ? 'female' : 'male';
      const cat = String((s as any)?.goals?.bbCategory || '');
      const known = (sx === 'female' ? FEMALE_CATS : MALE_CATS).find((c) => c === cat);
      const isEnhanced = Array.isArray(s.pharma?.currentSubstances) && s.pharma.currentSubstances.length > 0;
      const profileContras = Array.isArray(s.health?.contraindications)
        ? s.health.contraindications.filter((x: unknown): x is string => typeof x === 'string')
        : undefined;
      let cycleDay: number | undefined;
      if (sx === 'female' && typeof s.lifestyle?.lastPeriodStart === 'string') {
        const ms = Date.parse(s.lifestyle.lastPeriodStart);
        if (Number.isFinite(ms)) {
          const cycleLen = Math.max(21, Math.min(35, Number(s.lifestyle?.cycleLengthDays) || 28));
          cycleDay = ((((Math.floor((Date.now() - ms) / 86400000)) % cycleLen) + cycleLen) % cycleLen) + 1;
        }
      }
      patch({
        sex: sx,
        category: known ?? (sx === 'female' ? 'bikini' : 'mens_physique'),
        weightKg: Math.max(40, Math.min(200, w)),
        heightCm: h > 120 ? Math.min(230, Math.round(h)) : undefined,
        bodyFatPct: Number(s.personal?.bodyFat) > 0 ? Number(s.personal?.bodyFat) : undefined,
        enhanced: isEnhanced || draft.enhanced,
        contraindications: profileContras?.length
          ? Array.from(new Set([...(draft.contraindications || []), ...profileContras]))
          : draft.contraindications,
        cycleDay: cycleDay ?? draft.cycleDay,
        allergens: Array.isArray(s.nutrition?.foodAllergies)
          ? s.nutrition.foodAllergies.filter((x: unknown): x is string => typeof x === 'string')
          : undefined,
      });
      (window as any).showToast?.('📋 Данные подтянуты из профиля', 'success');
    } catch {
      /* ignore */
    }
  };

  const flash = (fn: () => void) => {
    fn();
    setSavedFlash(true);
    window.setTimeout(() => setSavedFlash(false), 1800);
  };

  const applyConfigured = () => {
    if (!validation.ok) return;
    // PRO-3 Э1/Э4: prepWeeks не передаём (carry-over из плана), недели тапера — из черновика.
    const plan = saveContestPrepEverywhere(effDraft, { source: 'planner', taperWeeks: effDraft.weeksOut });
    if (plan) {
      applyBBPeakToPlan(effDraft);
      setShowTick((t) => t + 1);
      setAppliedFlash(true);
      window.setTimeout(() => setAppliedFlash(false), 2600);
      (window as any).showToast?.(`🏁 Тапер-план ББ применён (${effDraft.showDate})`, 'success');
    }
  };
  const saveToProfile = () => {
    if (!validation.ok) return;
    const plan = saveContestPrepEverywhere(effDraft, { source: 'planner', taperWeeks: effDraft.weeksOut });
    if (plan) {
      setBBPrepConfig(effDraft);
      setShowTick((t) => t + 1);
      flash(() => {});
      (window as any).showToast?.('💾 Конфиг тапера сохранён в профиль', 'success');
    }
  };
  const removePrep = () => {
    clearContestPrepEverywhere();
    setBBPrepConfig(null);
    setDraft(defaultConfig(sex, weight, bbCategory));
    setShowTick((t) => t + 1);
    setAppliedFlash(false);
    // FIX B7: раньше план на экране оставался с prep-целями до ручной регенерации —
    // пользователь «удалил преп», а калории/макросы не менялись. Перегенерируем сразу.
    try {
      applyBBPeakToPlan(null as any);
    } catch {
      /* ignore */
    }
    (window as any).showToast?.('🗑 Тапер-режим снят, план обновлён', 'info');
  };

  const [copyFlash, setCopyFlash] = useState(false);
  const copySummary = () => {
    if (!result) return;
    const cfg = result.config;
    const lines: string[] = [
      `🏁 Тапер ББ — сводка (шоу ${cfg.showDate}, категория ${CONTEST_CATEGORY_LABELS[cfg.category]}, ${cfg.weightKg} кг)`,
      `📉 Тапер тренировок (${cfg.weeksOut} нед): ${result.taper.map((t) => `${t.label} ${Math.round(t.volumePct * 100)}%`).join(' → ')}`,
      '— Пик-неделя —',
      ...result.peakWeek.map((d) => {
        const dayLabel = d.day === 7 ? 'Шоу' : `D-${7 - d.day}`;
        return `${dayLabel} (${d.date}) ${d.phaseLabel}: ${d.kcal} ккал · Б${d.proteinG}/У${d.carbsG}/Ж${d.fatG} · 💧${d.waterLiters}л · Na ${d.sodiumMg}мг · ${d.training.minutes ? d.training.type : 'отдых'} · позы ${d.posingMinutes}м`;
      }),
      '— День шоу по часам —',
      ...result.showTimeline.map((t) => `${t.time} — ${t.action}`),
      ...(result.warnings.length ? ['— Предупреждения —', ...result.warnings] : []),
    ];
    const text = lines.join('\n');
    void shareOrCopyText('Тапер ББ — сводка', text).then((ok) => {
      if (ok) {
        setCopyFlash(true);
        window.setTimeout(() => setCopyFlash(false), 1800);
        (window as any).showToast?.('📋 Сводка скопирована', 'success');
      } else {
        (window as any).showToast?.('⚠ Буфер обмена недоступен', 'error');
      }
    });
  };

  const readinessColor = !result
    ? '#60a5fa'
    : result.readiness.verdict === 'behind'
      ? '#f87171'
      : result.readiness.verdict === 'ahead'
        ? '#4ade80'
        : '#60a5fa';
  const countdownChip =
    daysToShow == null
      ? null
      : daysToShow < 0
        ? { text: `🎬 Шоу прошло (${-daysToShow} дн назад)`, color: '#94a3b8' }
        : daysToShow === 0
          ? { text: '🎬 Сегодня шоу!', color: '#fbbf24' }
          : daysToShow <= 7
            ? { text: `⏳ До шоу: ${daysToShow} дн`, color: '#f87171' }
            : daysToShow <= 21
              ? { text: `⏳ До шоу: ${daysToShow} дн`, color: '#fbbf24' }
              : { text: `⏳ До шоу: ${daysToShow} дн`, color: '#4ade80' };

  return (
    <div className="peak-root" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* ── Hero ── */}
      <div
        className="peak-hero"
        style={{
          padding: 14,
          borderRadius: 16,
          position: 'relative',
          overflow: 'hidden',
          background: 'linear-gradient(135deg, rgba(245,158,11,0.14), rgba(24,24,27,0.9) 60%)',
          border: '1px solid rgba(245,158,11,0.3)',
          boxShadow: '0 4px 24px rgba(245,158,11,0.12)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
          <div>
            <div
              style={{ fontSize: 14, fontWeight: 800, color: '#fff', display: 'flex', alignItems: 'center', gap: 6 }}
            >
              🏁 Тапер ББ
              {bbPrepConfig && (
                <span
                  style={{
                    ...chip,
                    background: 'rgba(34,197,94,0.15)',
                    color: '#4ade80',
                    border: '1px solid rgba(34,197,94,0.35)',
                  }}
                >
                  ● активен
                </span>
              )}
            </div>
            <div style={{ fontSize: 9, color: DIM, marginTop: 3, lineHeight: 1.5, maxWidth: 340 }}>
              Пикинг к шоу: тренировочный тапер + пик-неделя 7 дней (карбс/вода/натрий/позы). Накладывается на план
              питания по дате.
            </div>
          </div>
          {countdownChip && (
            <span
              style={{
                ...chip,
                background: countdownChip.color + '22',
                color: countdownChip.color,
                border: `1px solid ${countdownChip.color}55`,
                whiteSpace: 'nowrap',
              }}
            >
              {countdownChip.text}
            </span>
          )}
        </div>
        {result && (
          <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginTop: 10 }}>
            <span
              style={{
                ...chip,
                background: 'rgba(255,255,255,0.06)',
                color: '#fff',
                border: '1px solid rgba(255,255,255,0.12)',
              }}
            >
              📅 {result.config.showDate}
            </span>
            <span
              style={{
                ...chip,
                background: 'rgba(255,255,255,0.06)',
                color: '#fff',
                border: '1px solid rgba(255,255,255,0.12)',
              }}
            >
              {CONTEST_CATEGORY_LABELS[result.config.category]}
            </span>
            <span
              style={{
                ...chip,
                background: 'rgba(255,255,255,0.06)',
                color: '#fff',
                border: '1px solid rgba(255,255,255,0.12)',
              }}
            >
              ⚖ {result.config.weightKg} кг
            </span>
            <span
              style={{
                ...chip,
                background: readinessColor + '22',
                color: readinessColor,
                border: `1px solid ${readinessColor}55`,
              }}
            >
              📊{' '}
              {result.readiness.verdict === 'behind'
                ? 'сушить ещё'
                : result.readiness.verdict === 'ahead'
                  ? 'форма есть'
                  : 'по графику'}
            </span>
          </div>
        )}
      </div>

      <ContestPrepConfigEditor value={draft} onChange={patch} />

      {result && (
        <div style={CARD}>
          <div style={CARD_TITLE}>🗺 Гант-диаграмма фаз</div>
          {(() => {
            const c = result.config;
            const totalWeeks = Math.max(2, Math.ceil((daysToShow ?? 28) / 7));
            const taperW = Math.max(1, Math.min(totalWeeks - 1, c.weeksOut || 3));
            const peakW = 1;
            const rem = Math.max(0, totalWeeks - taperW - peakW);
            const finalW = Math.min(2, rem);
            const prepW = Math.max(0, rem - finalW);
            const phases = [
              { k: 'preparation', label: `Подготовка ${prepW}н`, weeks: prepW, color: '#3b82f6' },
              { k: 'final_preparation', label: `Финал ${finalW}н`, weeks: finalW, color: '#8b5cf6' },
              { k: 'taper', label: `Taper ${taperW}н`, weeks: taperW, color: '#f59e0b' },
              { k: 'peak_week', label: 'Пик 1н', weeks: peakW, color: '#ec4899' },
            ].filter((p) => p.weeks > 0);
            return (
              <>
                <div style={{ display: 'flex', gap: 2, height: 14, marginBottom: 6 }}>
                  {phases.map((p) => (
                    <div key={p.k} title={p.label} style={{ flex: p.weeks, background: p.color, borderRadius: 3, opacity: 0.9 }} />
                  ))}
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', fontSize: 10, color: DIM }}>
                  {phases.map((p) => (
                    <span key={p.k} style={{ color: p.color }}>■ {p.label}</span>
                  ))}
                </div>
              </>
            );
          })()}
        </div>
      )}
      {/* Чек-лист готовности (Э5: персистентный, he_prep_show_checklist) */}
      {result && (
        <div style={CARD}>
          <div style={CARD_TITLE}>✅ Чек-лист готовности</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 10 }}>
            {(
              [
                ['rd_weight', 'Вес записан сегодня (7д среднее)'],
                ['rd_sleep', `Сон ≥7ч, готовность к пику — ${result.readiness.verdict}`],
                ['rd_nutrition', 'Питание по фазам — ккал/БЖУ/вода/Na'],
                ['rd_taper', 'Тренировки — taper применён в ББ-авто'],
                ['rd_posing', 'Позирование 20-30 мин/день'],
              ] as Array<[string, string]>
            ).map(([id, label]) => {
              const key = `${draft.showDate}_${id}`;
              const checked = !!showCheckState[key];
              // P1-UX: нативный чекбокс → строка-тап 44px (role=checkbox)
              return (
                <button
                  key={id}
                  role="checkbox"
                  aria-checked={checked}
                  onClick={() => {
                    try {
                      toggleShowChecklistItem(draft.showDate, id);
                      setShowTick((t) => t + 1);
                    } catch {
                      /* ignore */
                    }
                  }}
                  style={{
                    display: 'flex',
                    gap: 8,
                    alignItems: 'center',
                    width: '100%',
                    minHeight: 44,
                    padding: '6px 8px',
                    borderRadius: 10,
                    cursor: 'pointer',
                    textAlign: 'left',
                    background: 'rgba(255,255,255,0.03)',
                    border: '1px solid rgba(255,255,255,0.08)',
                    color: '#fff',
                    opacity: checked ? 0.65 : 1,
                    fontSize: 10,
                    fontWeight: 500,
                  }}
                >
                  <span
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: 6,
                      flexShrink: 0,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      background: checked ? 'rgba(34,197,94,0.2)' : 'rgba(255,255,255,0.06)',
                      border: checked ? '1px solid rgba(34,197,94,0.5)' : '1px solid rgba(255,255,255,0.15)',
                      color: '#22c55e',
                      fontWeight: 800,
                      fontSize: 12,
                    }}
                  >
                    {checked ? '✓' : ''}
                  </span>
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {result && (
        <>
          <div style={CARD}>
            <div style={CARD_TITLE}>📊 Готовность к пику</div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: 8,
                borderRadius: 10,
                background: readinessColor + '10',
                border: `1px solid ${readinessColor}30`,
              }}
            >
              <span
                style={{
                  width: 10,
                  height: 10,
                  borderRadius: 5,
                  background: readinessColor,
                  flexShrink: 0,
                  boxShadow: `0 0 8px ${readinessColor}`,
                }}
              />
              <span style={{ fontSize: 11, color: readinessColor, lineHeight: 1.5 }}>{result.readiness.note}</span>
            </div>
          </div>

          <div style={CARD}>
            <div style={CARD_TITLE}>
              📉 Тапер тренировок{' '}
              <span style={{ fontSize: 9, fontWeight: 700, color: DIM, marginLeft: 'auto' }}>
                {result.taper.length} нед · Библиотека методик
              </span>
            </div>
            {result.taper.map((t) => (
              <div
                key={t.weekOffset}
                style={{ padding: '7px 0', borderBottom: '1px solid rgba(255,255,255,0.05)', fontSize: 10 }}
              >
                <div
                  style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 3 }}
                >
                  <span>
                    <span style={{ fontWeight: 800, color: '#a855f7' }}>Нед {t.weekOffset}</span>
                    <span style={{ color: '#fff', marginLeft: 6 }}>{t.label}</span>
                  </span>
                  <span style={{ color: DIM }}>
                    RIR {t.rirMin}–{t.rirMax}
                  </span>
                </div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <span style={{ width: 44, fontSize: 9, color: DIM, flexShrink: 0 }}>Объём</span>
                  <div
                    style={{
                      flex: 1,
                      height: 6,
                      borderRadius: 3,
                      background: 'rgba(255,255,255,0.07)',
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        width: `${Math.round(t.volumePct * 100)}%`,
                        height: '100%',
                        borderRadius: 3,
                        background: 'linear-gradient(90deg,#a855f7,#7c3aed)',
                        transition: 'width 0.3s',
                      }}
                    />
                  </div>
                  <span style={{ fontSize: 9, fontWeight: 800, color: '#a855f7', minWidth: 30, textAlign: 'right' }}>
                    {Math.round(t.volumePct * 100)}%
                  </span>
                </div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 2 }}>
                  <span style={{ width: 44, fontSize: 9, color: DIM, flexShrink: 0 }}>Вес</span>
                  <div
                    style={{
                      flex: 1,
                      height: 6,
                      borderRadius: 3,
                      background: 'rgba(255,255,255,0.07)',
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        width: `${Math.round(t.intensityPct * 100)}%`,
                        height: '100%',
                        borderRadius: 3,
                        background: 'linear-gradient(90deg,#f59e0b,#d97706)',
                        transition: 'width 0.3s',
                      }}
                    />
                  </div>
                  <span style={{ fontSize: 9, fontWeight: 800, color: '#f59e0b', minWidth: 30, textAlign: 'right' }}>
                    {Math.round(t.intensityPct * 100)}%
                  </span>
                </div>
                <div style={{ color: DIM, fontSize: 9, marginTop: 2 }}>{t.focus}</div>
              </div>
            ))}
          </div>

          <div style={CARD}>
            <div style={CARD_TITLE}>
              🍚 Пик-неделя{' '}
              <span style={{ fontSize: 9, fontWeight: 700, color: DIM, marginLeft: 'auto' }}>
                7 дней · шоу {result.config.showDate}
              </span>
            </div>
            {/* Единый рендер протокола (Э0.3): ContestPeakWeekCard */}
            <ContestPeakWeekCard
              bare
              result={result}
              showRationale={false}
              showWarnings={false}
              showPotassiumNote={false}
            />
            <div style={{ marginTop: 6, fontSize: 9, color: DIM }}>
              K {result.peakWeek[0]?.potassiumMg} мг — не снижается всю неделю. Белок {result.peakWeek[0]?.proteinG} г —
              постоянный.
            </div>
          </div>

          {/* PRO-4: монитор пик-недели (ежедневные чек-ины → тренд-советы) */}
          <PeakWeekMonitorCard
            planId={existingPlan?.id ?? ''}
            peakDays={result.peakWeek}
            plan={existingPlan ?? null}
            onVisualSync={(visual, deltaCarbsG) => {
              try {
                const waterDeltaMl = visual === 'spill' ? -500 : 0;
                const sodiumDeltaMg = visual === 'spill' ? -400 : visual === 'flat' ? 250 : 0;
                const payload = {
                  visual,
                  deltaCarbsG,
                  waterDeltaMl,
                  sodiumDeltaMg,
                  date: isoToday(),
                  planId: existingPlan?.id ?? '',
                  at: new Date().toISOString(),
                };
                try {
                  localStorage.setItem('he_peak_visual_sync_v1', JSON.stringify(payload));
                } catch {}
                try {
                  window.dispatchEvent(new CustomEvent('he-peak-visual-sync', { detail: payload }));
                } catch {}
                if (typeof (window as any).showToast === 'function') {
                  (window as any).showToast(
                    `👁 Визуал (${visual}) синхронизирован: угли ${deltaCarbsG >= 0 ? '+' : ''}${deltaCarbsG}г`,
                    'success',
                  );
                }
              } catch {}
            }}
          />

          {/* PRO-4: коуч-проверка (scoreBBShowPrep + безопасный патч конфига) */}
          {/* FIX button-audit: «Применить патч» правит только ЧЕРНОВИК конфига, но `flash()`
              показывал «✅ Сохранено» на кнопке сохранения в профиль — ложный успех.
              Теперь честная подпись «Патч в черновике» и подсказка, чем сохранить. */}
          <ShowCoachCard
            plan={existingPlan ?? null}
            onApply={(p) => {
              patch(p);
              setPatchFlash(true);
              window.setTimeout(() => setPatchFlash(false), 2400);
            }}
          />
          {patchFlash && (
            <div style={{ fontSize: 9, color: '#fbbf24', marginTop: -4, marginBottom: 6, lineHeight: 1.45 }}>
              ✅ Патч добавлен в черновик — сохраните кнопкой «🏁 Применить тапер-план ББ», чтобы получить план.
            </div>
          )}

          <div style={CARD}>
            <div style={CARD_TITLE}>
              ⏰ День шоу по часам{' '}
              <span style={{ fontSize: 9, fontWeight: 700, color: DIM, marginLeft: 'auto' }}>
                сцена {draft.schedule?.stage || '12:00'}
              </span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
              {result.showTimeline.map((t, i) => (
                <div
                  key={i}
                  style={{ display: 'grid', gridTemplateColumns: '52px 10px 1fr', gap: 8, position: 'relative' }}
                >
                  <span style={{ padding: '6px 0', color: ACCENT, fontWeight: 800, fontSize: 10, textAlign: 'right' }}>
                    {t.time}
                  </span>
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                    <div
                      style={{
                        width: 8,
                        height: 8,
                        borderRadius: 4,
                        background: i === result.showTimeline.length - 1 ? '#fbbf24' : ACCENT,
                        marginTop: 9,
                        boxShadow: `0 0 6px ${i === result.showTimeline.length - 1 ? '#fbbf24' : ACCENT}`,
                      }}
                    />
                    {i < result.showTimeline.length - 1 && (
                      <div style={{ width: 2, flex: 1, background: 'rgba(245,158,11,0.25)' }} />
                    )}
                  </div>
                  <div style={{ padding: '6px 0', fontSize: 10, borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
                    <span style={{ color: '#fff', fontWeight: 700 }}>{t.action}</span>
                    <div style={{ color: DIM }}>{t.detail}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* PRO-4: серия шоу (окна taper/пика), лабы-чекпоинт, экстренная карточка */}
          <ShowSeriesCard
            shows={
              draft.competitions && draft.competitions.length > 0
                ? draft.competitions.map((c) => ({ id: c.id, name: c.name, date: c.date, priority: c.priority }))
                : [{ id: 'main', name: 'Основное шоу', date: draft.showDate, priority: 'A' as const }]
            }
          />
          {existingPlan && <PrepLabsCard planId={existingPlan.id} showDate={result.config.showDate} />}
          <ShowDayEmergencyCard />

          {result.warnings.length > 0 && (
            <div
              style={{
                ...CARD,
                background: 'linear-gradient(180deg, rgba(60,20,20,0.6), rgba(24,24,27,0.7))',
                border: '1px solid rgba(239,68,68,0.25)',
              }}
            >
              <div style={{ ...CARD_TITLE, color: '#f87171' }}>⚠ Предупреждения</div>
              {result.warnings.map((w, i) => (
                <div
                  key={i}
                  style={{
                    fontSize: 9,
                    color: '#fca5a5',
                    lineHeight: 1.5,
                    marginBottom: 3,
                    paddingLeft: 4,
                    borderLeft: '2px solid rgba(239,68,68,0.4)',
                  }}
                >
                  {w}
                </div>
              ))}
            </div>
          )}
        </>
      )}

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button onClick={autofillFromProfile} style={BTN_GHOST}>
          📋 Из профиля
        </button>
        <button
          disabled={!validation.ok}
          onClick={saveToProfile}
          style={{ ...BTN_GHOST, opacity: validation.ok ? 1 : 0.4 }}
        >
          {savedFlash ? '✅ Сохранено' : '💾 Сохранить в профиль'}
        </button>
        {result && (
          <button onClick={copySummary} style={BTN_GHOST}>
            {copyFlash ? '✅ Скопировано' : '📋 Сводка'}
          </button>
        )}
      </div>
      {result && (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => {
              const cfg = result.config;
              const html = `<!doctype html><html><head><meta charset="utf-8"><title>Тапер ББ — ${cfg.showDate}</title><style>body{font-family:system-ui;padding:24px;color:#111}h1{font-size:18px}table{border-collapse:collapse;width:100%;margin-top:8px}td,th{border:1px solid #ddd;padding:6px 8px;font-size:12px}th{background:#f5f5f5;text-align:left}</style></head><body><h1>🏁 Тапер ББ — ${CONTEST_CATEGORY_LABELS[cfg.category]}</h1><p>Шоу: ${cfg.showDate} · Вес: ${cfg.weightKg} кг · Тапер: ${cfg.weeksOut} нед</p><table><tr><th>День</th><th>Дата</th><th>Фаза</th><th>Ккал</th><th>Б/Ж/У</th><th>Вода</th><th>Na</th></tr>${result.peakWeek.map((d) => `<tr><td>${d.day === 7 ? 'Шоу' : `D-${7 - d.day}`}</td><td>${d.date}</td><td>${d.phaseLabel}</td><td>${d.kcal}</td><td>${d.proteinG}/${d.fatG}/${d.carbsG}</td><td>${d.waterLiters}л</td><td>${d.sodiumMg}мг</td></tr>`).join('')}</table></body></html>`;
              void printPlanHtml(`Тапер ББ — ${cfg.showDate}`, html);
            }}
            style={BTN_GHOST}
          >
            🖨 Печать / PDF
          </button>
          <button
            type="button"
            onClick={() => {
              const showDt = result.config.showDate.replace(/-/g, '');
              const nextDt = isoAddDays(result.config.showDate, 1).replace(/-/g, '');
              const ics = [
                'BEGIN:VCALENDAR',
                'VERSION:2.0',
                'PRODID:-//BodyBuildHealth//PeakWeek//RU',
                'BEGIN:VEVENT',
                `UID:peak-${result.config.showDate}@bbh`,
                `DTSTART;VALUE=DATE:${showDt}`,
                `DTEND;VALUE=DATE:${nextDt}`,
                `SUMMARY:🏁 Шоу ББ (${CONTEST_CATEGORY_LABELS[result.config.category]})`,
                `DESCRIPTION:Старт пик-недели: ${isoAddDays(result.config.showDate, -6)}`,
                'END:VEVENT',
                'END:VCALENDAR',
              ].join('\r\n');
              void downloadCoachFile(ics, `peak-week-${result.config.showDate}.ics`).then((ok) =>
                (window as any).showToast?.(ok ? '📅 Календарь .ics готов' : '⚠ Не удалось сохранить .ics', ok ? 'success' : 'error'),
              );
            }}
            style={BTN_GHOST}
          >
            📅 В календарь (.ics)
          </button>
          <button
            type="button"
            onClick={() => {
              const payload = { exportedAt: new Date().toISOString(), config: result.config, taper: result.taper, peakWeek: result.peakWeek, showTimeline: result.showTimeline, warnings: result.warnings };
              void downloadCoachFile(JSON.stringify(payload, null, 2), `peak-week-${result.config.showDate}.json`).then((ok) =>
                (window as any).showToast?.(ok ? '⬇ JSON пик-недели выгружен' : '⚠ Ошибка выгрузки JSON', ok ? 'success' : 'error'),
              );
            }}
            style={BTN_GHOST}
          >
            ⬇ JSON
          </button>
        </div>
      )}
      <div style={{ display: 'flex', gap: 8 }}>
        <button
          disabled={!validation.ok}
          onClick={applyConfigured}
          style={{ ...BTN_PRIMARY, opacity: validation.ok ? 1 : 0.45 }}
        >
          🏁 Применить тапер-план ББ
        </button>
        {bbPrepConfig && (
          <button
            onClick={removePrep}
            style={{
              ...BTN_GHOST,
              borderColor: 'rgba(239,68,68,0.3)',
              color: '#f87171',
              flex: '0 0 auto',
              padding: '11px 14px',
            }}
          >
            🗑 Снять
          </button>
        )}
      </div>
      {appliedFlash && (
        <button
          type="button"
          onClick={() => setPlanTab?.('plan')}
          style={{
            ...BTN_GHOST,
            borderColor: 'rgba(34,197,94,0.45)',
            background: 'rgba(34,197,94,0.14)',
            color: '#4ade80',
          }}
        >
          🥗 Открыть план питания →
        </button>
      )}
      <div style={{ fontSize: 10, color: DIM, textAlign: 'center', paddingBottom: 4 }}>
        Применение накладывает протокол на план питания (вкладка «🥗 План») по реальной дате шоу и сохраняется в профиль
        — его же читает «🏆 Шоу ББ» и сборка ББ-плана.
      </div>
    </div>
  );
};

export default PeakWeekTab;
