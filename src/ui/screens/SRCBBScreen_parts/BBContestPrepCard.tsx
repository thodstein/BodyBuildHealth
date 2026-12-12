/**
 * BBContestPrepCard.tsx — единая read-only карточка статуса тапера ББ.
 *
 * Э0: единственный компонент статуса (ранее дубль с BBContestPrepActiveCard —
 * теперь ActiveCard делегирует сюда в compact-режиме). Читает единый план
 * (goals.bbContestPrepPlan → legacy bbPeakConfig → legacy поля).
 * Вставляется как:
 *
 *   <BBContestPrepCard
 *     competition={{ name: c.name, week: c.week, date: c.date }}
 *     onOpenConfig={() => { /* переход на «🏁 Тапер ББ» в питании или «🏆 Шоу ББ» * / }}
 *   />
 *
 * Без onOpenConfig кнопка использует дефолт: переключает активную вкладку
 * планировщика питания на «🏁 Тапер ББ» (he_plan_active_tab) и уведомляет
 * пользователя тостом.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { getProfile } from '../../../core/profile-manager';
import {
  deserializeBBPrepConfig, legacyConfigFromProfile,
  buildBBContestPrep, CONTEST_CATEGORY_LABELS, PEAK_PHASE_COLORS, isoDiffDays, isoToday,
  planFromStored, configFromPlan, prepPhaseForDate, PREP_PHASE_LABELS, PREP_PHASE_COLORS,
  type BBContestPrepConfig, type BBContestPrepPlan,
} from '../../../engines/bb/bb-contest-prep.engine';
import { CONTEST_PREP_UPDATED_EVENT } from '../../../engines/bb/bb-contest-prep-sync';

const defaultOpenConfig = () => {
  try {
    localStorage.setItem('he_plan_active_tab', 'peak');
    try { window.dispatchEvent(new StorageEvent('storage', { key: 'he_plan_active_tab' })); } catch {}
  } catch {}
  const toast = (window as any).showToast;
  if (typeof toast === 'function') {
    toast('Откройте блок «Питание» → планировщик → вкладка «🏁 Тапер ББ»', 'info');
  }
};

export const BBContestPrepCard: React.FC<{
  competition?: { name: string; week: number; date?: string };
  compact?: boolean;
  onOpenConfig?: () => void;
}> = ({ competition, compact, onOpenConfig }) => {
  const [rev, setRev] = useState(0);
  useEffect(() => {
    const h = () => setRev(r => r + 1);
    window.addEventListener(CONTEST_PREP_UPDATED_EVENT, h);
    return () => window.removeEventListener(CONTEST_PREP_UPDATED_EVENT, h);
  }, []);
  const plan: BBContestPrepPlan | null = useMemo(() => {
    try {
      const s = getProfile().settings as any;
      return planFromStored(s?.goals?.bbContestPrepPlan, s?.goals?.bbPeakConfig, s?.goals, s?.personal);
    } catch { return null; }
  }, [rev]);

  const cfg: BBContestPrepConfig | null = useMemo(() => {
    if (plan) return configFromPlan(plan);
    try {
      const s = getProfile().settings as any;
      const raw = s?.goals?.bbPeakConfig;
      if (raw) {
        const parsed = deserializeBBPrepConfig(raw);
        if (parsed) return parsed;
      }
      return legacyConfigFromProfile(s?.goals, s?.personal);
    } catch { return null; }
  }, [plan, rev]);

  const summary = useMemo(() => {
    if (!cfg) return null;
    try { return buildBBContestPrep(cfg); } catch { return null; }
  }, [cfg]);

  const phaseNow = useMemo(() => {
    if (!plan) return null;
    try { return prepPhaseForDate(plan, isoToday()); } catch { return null; }
  }, [plan]);

  const totalPrepWeeks = plan ? plan.phases.reduce((m, p) => Math.max(m, p.weekEnd), 0) : 0;
  const currentPrepWeek = useMemo(() => {
    if (!plan || !plan.preparation?.startDate || totalPrepWeeks <= 0) return phaseNow?.weekStart ?? 1;
    try {
      const diff = isoDiffDays(plan.preparation.startDate, isoToday());
      return Math.max(1, Math.min(totalPrepWeeks, Math.floor(diff / 7) + 1));
    } catch { return phaseNow?.weekStart ?? 1; }
  }, [plan, totalPrepWeeks, phaseNow]);

  const statusColor = cfg ? '#22c55e' : '#fff';

  const daysLeft = useMemo(() => {
    if (!cfg) return null;
    try { return isoDiffDays(isoToday(), cfg.showDate); } catch { return null; }
  }, [cfg]);
  const countdown = daysLeft == null ? null : daysLeft < 0
    ? { text: `🎬 прошло (${-daysLeft} дн)`, color: '#94a3b8' }
    : daysLeft === 0
      ? { text: '🎬 сегодня!', color: '#fbbf24' }
      : daysLeft <= 7
        ? { text: `⏳ ${daysLeft} дн`, color: '#f87171' }
        : { text: `⏳ ${daysLeft} дн`, color: '#4ade80' };

  return (
    <div className="pl-contestprep" style={{
      marginTop: 6, padding: 10, borderRadius: 10,
      background: 'linear-gradient(135deg, rgba(245,158,11,0.08), rgba(24,24,27,0.5))',
      border: '1px dashed rgba(245,158,11,0.4)',
      fontSize: 10, color: '#fff', lineHeight: 1.5,
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginBottom: 2 }}>
        <span style={{ fontSize: 12 }}>🏁</span>
        <b style={{ color: '#f59e0b' }}>Тапер ББ</b>
        {countdown && (
          <span style={{ fontSize: 9, fontWeight: 800, color: countdown.color, padding: '1px 6px', borderRadius: 999, background: countdown.color + '18', border: `1px solid ${countdown.color}44` }}>
            {countdown.text}
          </span>
        )}
        {cfg && (
          <span style={{ marginLeft: 'auto', fontSize: 9, fontWeight: 700, color: statusColor, padding: '1px 6px', borderRadius: 999, background: 'rgba(34,197,94,0.12)', border: '1px solid rgba(34,197,94,0.3)' }}>
            ● активен
          </span>
        )}
      </div>
      {cfg ? (
        <>
          <div>
            Шоу <b style={{ color: '#fff' }}>{cfg.showDate}</b> · {CONTEST_CATEGORY_LABELS[cfg.category] ?? cfg.category} · {cfg.weightKg} кг
          </div>
          {plan && (
            <div style={{ color: 'var(--text, #fff)', marginTop: 2 }}>
              {plan.preparation.weeks} нед подготовки · тапер {plan.taper.weeks} нед · пик-неделя 7 дн
              {phaseNow && (
                <span style={{ fontWeight: 700, color: PREP_PHASE_COLORS[phaseNow.key], marginLeft: 6 }}>
                  📍 {PREP_PHASE_LABELS[phaseNow.key]}{phaseNow.key !== 'show_day' ? ` (нед ${currentPrepWeek} из ${totalPrepWeeks})` : ''}
                </span>
              )}
            </div>
          )}
          {!plan && (() => {
            const protoRu: Record<string, string> = { maintain_intensity: 'интенсивность', pump_deplete: 'деплеция', minimal: 'минимальный' };
            const carbRu: Record<string, string> = { front: 'впереди', back: 'в конце', mid: 'в середине', steady: 'ровно' };
            const wsRu: Record<string, string> = { stable: 'ровно', mild_taper: 'мягкий', moderate: 'умеренный', aggressive: 'агрессивный' };
            return (
              <div style={{ color: 'var(--text, #fff)' }}>
                Тапер {cfg.weeksOut} нед ({protoRu[cfg.trainingProtocol] || cfg.trainingProtocol}) · углеводы {carbRu[cfg.carbLoadStrategy] || cfg.carbLoadStrategy} · вода {wsRu[cfg.waterStrategy] || cfg.waterStrategy} · натрий {wsRu[cfg.sodiumStrategy] || cfg.sodiumStrategy}
              </div>
            );
          })()}
          {plan && !compact && (
            <div style={{ display: 'flex', gap: 1, alignItems: 'center', marginTop: 5 }} title="Фазы цикла по неделям">
              {(() => {
                const maxWeek = totalPrepWeeks;
                const cells = [] as { color: string; label: string; week: number }[];
                for (let wk = 1; wk <= maxWeek; wk++) {
                  const p = plan.phases.find(q => q.key !== 'show_day' && wk >= q.weekStart && wk <= q.weekEnd);
                  cells.push({ color: p?.color ?? 'rgba(255,255,255,0.06)', label: p ? `${PREP_PHASE_LABELS[p.key]} ${wk}` : `Нед ${wk}`, week: wk });
                }
                return cells.map((c, i) => (
                  <span key={i} title={c.label} style={{
                    width: 5, height: 12, borderRadius: 1, flexShrink: 0,
                    background: c.color,
                    boxShadow: phaseNow && currentPrepWeek === c.week ? '0 0 5px #fff' : 'none',
                    opacity: 0.9,
                  }} />
                ));
              })()}
            </div>
          )}
          {plan && compact && (
            <div style={{ color: '#fff', marginTop: 2 }}>
              Режим: объём {Math.round((plan.preparation.volumeMult ?? 1) * 100)}% · темп {plan.preparation.targetRatePctPerWeek}%/нед · ккал {plan.preparation.currentCalories}
            </div>
          )}
          {summary && compact && (
            <div style={{ color: '#fff', marginTop: 2 }}>
              Пик-неделя: {summary.peakWeek[0]?.phaseLabel} → {summary.peakWeek[6]?.phaseLabel} ({summary.peakWeek[6]?.kcal} ккал в день шоу)
            </div>
          )}
          {summary && (
            <div style={{ display: 'flex', gap: 4, alignItems: 'center', marginTop: 5 }} title="Фазы пик-недели: деплеция → загрузка → пик → шоу">
              {summary.peakWeek.map(d => (
                <span key={d.day} title={`D-${7 - d.day}: ${d.phaseLabel}`} style={{
                  width: 10, height: 10, borderRadius: 3, flexShrink: 0,
                  background: PEAK_PHASE_COLORS[d.phase],
                  boxShadow: d.day === 7 ? `0 0 6px ${PEAK_PHASE_COLORS[d.phase]}` : 'none',
                  opacity: 0.9,
                }} />
              ))}
            </div>
          )}
          {competition && cfg.showDate && (
            <div style={{ color: '#fff', marginTop: 2 }}>
              Соревнование «{competition.name}» (нед {competition.week}) — пик-неделя завершается в день шоу.
            </div>
          )}
        </>
      ) : (
        <div>
          Не настроен. Создайте протокол пикинг-недели — тренировочный тапер наложится на последние недели цикла,
          а план питания получит карбс/воду/натрий по дням до шоу.
        </div>
      )}
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); (onOpenConfig || defaultOpenConfig)(); }}
        style={{
          width: '100%', marginTop: 8, padding: '9px 10px', minHeight: 44, borderRadius: 10, cursor: 'pointer',
          fontSize: 10, fontWeight: 800, border: '1px solid rgba(245,158,11,0.45)', background: 'rgba(245,158,11,0.12)', color: '#f59e0b',
          transition: 'all 0.15s',
        }}
      >
        ⚙ {cfg ? 'Настроить тапер ББ' : 'Создать тапер ББ'}
      </button>
    </div>
  );
};

export default BBContestPrepCard;
