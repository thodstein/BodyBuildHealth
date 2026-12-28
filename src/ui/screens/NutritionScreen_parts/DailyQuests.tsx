import React, { useState, useEffect, useMemo } from 'react';
import { useTodayIso } from '../../../core/use-today-iso';
import { readDiaryV2 } from './diary-storage-v2';
import { getProfile } from '../../../core/profile-manager';
import { resolveWaterTargetMl } from './water-target';
import { readPlanForDiary } from './IndividualPlan/plan-day-targets';
import { findFoodById } from '../../../core/nutrition-database';
import { fiberTargetG } from '../../../core/fiber-target';
import { loadCustomTargets } from '../../../engines/meal-custom-food';
import { readPlanTargets } from './IndividualPlan/plan-targets-bridge';
import { ModernHero } from './nutrition-modern-kit';

/** Выполненные квесты за конкретный день (ключ в хранилище — сама дата). */
const readCompleted = (date: string): string[] => {
  try {
    const raw = JSON.parse(localStorage.getItem('he_quests_completed') || '{}');
    return Array.isArray(raw?.[date]) ? raw[date] : [];
  } catch {
    return [];
  }
};

function readTodayMetrics(date: string) {
  let protein = 0;
  let fiber = 0;
  let kcal = 0;
  let items = 0;
  let omega3Mg = 0;
  let iodineMcg = 0;
  let waterMl = 0;
  try {
    const diary = readDiaryV2();
    const meals = diary?.[date]?.meals || {};
    Object.values(meals).forEach((list: any) => {
      (Array.isArray(list) ? list : []).forEach((it: any) => {
        items += 1;
        kcal += Number(it?.kcal) || 0;
        protein += Number(it?.p) || 0;
        const m = it?.micros || {};
        const grams = Number(it?.qty) || Number(it?.amount) || 100;
        const db = it?.foodId || it?.id ? findFoodById(it.foodId || it.id) : undefined;
        const itemFiber = Number(it?.fiber) || Number(m.fiber_g) || (db?.fiber ? (db.fiber * grams) / 100 : 0);
        fiber += itemFiber;
        omega3Mg += Number(m.omega3_mg) || Number(m.Omega3) || 0;
        iodineMcg += Number(m.iodine_mcg) || Number(m.I) || 0;
      });
    });
  } catch {}
  try {
    const wLog = JSON.parse(localStorage.getItem('he_water_log') || '[]');
    if (Array.isArray(wLog)) {
      const row = wLog.find((r: any) => r?.date === date);
      if (row) waterMl = Number(row.amountMl) || 0;
    }
  } catch {}
  return {
    kcal: Math.round(kcal),
    protein: Math.round(protein * 10) / 10,
    fiber: Math.round(fiber * 10) / 10,
    omega3Mg: Math.round(omega3Mg),
    iodineMcg: Math.round(iodineMcg),
    waterMl: Math.round(waterMl),
    items,
  };
}

const QUESTS = [
  { id: 'protein_target', text: '🥩 Достигните целевой нормы белка за день', icon: '🥩' },
  { id: 'fiber_target', text: '🌾 Употребите не менее 30 г клетчатки', icon: '🌾' },
  { id: 'water_target', text: '💧 Выпейте не менее 2000 мл воды', icon: '💧' },
  { id: 'omega_ratio', text: '🐟 Омега-3 ≥ 1000 мг за день', icon: '🐟' },
  { id: 'detox_high', text: '🌿 Добавьте ≥ 3 приёмов/продуктов из дневника', icon: '🌿' },
  { id: 'avoid_athero', text: '🚫 Соберите сбалансированный день без перебора', icon: '🚫' },
  { id: 'iodine_100', text: '🧂 Потребление йода > 100 мкг', icon: '🧂' },
];

export const DailyQuests: React.FC = () => {
  const today = useTodayIso();
  const [liveTick, setLiveTick] = useState(0);
  useEffect(() => {
    const bump = () => setLiveTick((v) => v + 1);
    window.addEventListener('he-diary-updated', bump);
    window.addEventListener('he-water-updated', bump);
    window.addEventListener('storage', bump);
    return () => {
      window.removeEventListener('he-diary-updated', bump);
      window.removeEventListener('he-water-updated', bump);
      window.removeEventListener('storage', bump);
    };
  }, []);

  const dayOfYear = Math.floor((Date.now() - new Date(new Date().getFullYear(), 0, 0).getTime()) / 86400000);
  const todayQuestIdx = dayOfYear % QUESTS.length;
  const questOfDay = QUESTS[todayQuestIdx];

  const [completed, setCompleted] = useState<string[]>(() => readCompleted(today));
  useEffect(() => {
    setCompleted(readCompleted(today));
  }, [today]);
  const [score, setScore] = useState<number>(() => {
    try {
      return JSON.parse(localStorage.getItem('he_quest_score') || '0');
    } catch {
      return 0;
    }
  });

  const liveMetrics = useMemo(() => readTodayMetrics(today), [today, liveTick]);
  const { kcalTarget, proteinTarget, fiberTarget, waterTargetMl } = useMemo(() => {
    const prof = getProfile();
    const w = Number((prof?.settings as any)?.personal?.weight ?? prof?.settings?.weight) || 80;
    const planT = readPlanTargets();
    const customT = loadCustomTargets();
    const kcal = Math.round(Number(planT?.kcal || customT?.kcal) || w * 30);
    const protein = Math.round(Number(planT?.protein || customT?.protein) || w * 1.8);
    const fiber = Math.round(Number(customT?.fiber) || fiberTargetG(kcal));
    // Вода: план (waterCalc) → профиль (dailyWaterLiters) → фолбэк weight×35.
    const water = resolveWaterTargetMl({
      plan: readPlanForDiary(),
      profile: prof?.settings,
      customWaterMl: Number(customT?.water) || undefined,
      weightKg: w,
    }).ml;
    return { kcalTarget: kcal, proteinTarget: protein, fiberTarget: fiber, waterTargetMl: water };
  }, [liveTick]);

  const dynamicQuests = useMemo(
    () =>
      QUESTS.map((q) => {
        if (q.id === 'protein_target') return { ...q, text: `🥩 Достигните нормы белка (${proteinTarget} г) за день` };
        if (q.id === 'fiber_target') return { ...q, text: `🌾 Употребите не менее ${fiberTarget} г клетчатки` };
        if (q.id === 'water_target') return { ...q, text: `💧 Выпейте не менее ${waterTargetMl} мл воды` };
        if (q.id === 'avoid_athero')
          return { ...q, text: `🚫 Держите калорийность в рамках цели (${kcalTarget} ккал)` };
        return q;
      }),
    [proteinTarget, fiberTarget, waterTargetMl, kcalTarget],
  );
  const questOfDayDynamic = dynamicQuests[todayQuestIdx] || questOfDay;

  const liveProgressByQuest = useMemo<Record<string, { met: boolean; label: string }>>(
    () => ({
      protein_target: { met: liveMetrics.protein >= proteinTarget, label: `${liveMetrics.protein}/${proteinTarget} г` },
      fiber_target: { met: liveMetrics.fiber >= fiberTarget, label: `${liveMetrics.fiber}/${fiberTarget} г` },
      water_target: { met: liveMetrics.waterMl >= waterTargetMl, label: `${liveMetrics.waterMl}/${waterTargetMl} мл` },
      omega_ratio: { met: liveMetrics.omega3Mg >= 1000, label: `${liveMetrics.omega3Mg}/1000 мг` },
      detox_high: { met: liveMetrics.items >= 3, label: `${liveMetrics.items}/3 поз.` },
      avoid_athero: {
        met: liveMetrics.kcal > 0 && liveMetrics.kcal <= Math.round(kcalTarget * 1.1),
        label: `${liveMetrics.kcal}/${kcalTarget} ккал`,
      },
      iodine_100: { met: liveMetrics.iodineMcg >= 100, label: `${liveMetrics.iodineMcg}/100 мкг` },
    }),
    [liveMetrics, proteinTarget, fiberTarget, waterTargetMl, kcalTarget],
  );

  const toggleQuest = (id: string) => {
    const isDone = completed.includes(id);
    const upd = isDone ? completed.filter((c) => c !== id) : [...completed, id];
    setCompleted(upd);
    try {
      const raw = JSON.parse(localStorage.getItem('he_quests_completed') || '{}');
      raw[today] = upd;
      localStorage.setItem('he_quests_completed', JSON.stringify(raw));
    } catch {}
    const ns = isDone ? Math.max(0, score - 10) : score + 10;
    setScore(ns);
    try {
      localStorage.setItem('he_quest_score', JSON.stringify(ns));
    } catch {}
  };

  return (
    <div className="nut-quests" style={{ paddingBottom: 12 }}>
      <ModernHero icon="🎯" title="Квесты" subtitle="Ежедневные задания с живой проверкой по дневнику и воде." />
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: '#f59e0b' }}>🎯 Ежедневные квесты</div>
        <div style={{ fontSize: 11, fontWeight: 700, color: 'rgba(255,255,255,0.9)' }}>🏆 {score} баллов</div>
      </div>

      <div
        style={{
          padding: '12px',
          borderRadius: 12,
          background: 'rgba(249,115,22,0.06)',
          border: '1px solid rgba(249,115,22,0.16)',
          marginBottom: 10,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
          <span style={{ fontSize: 11, fontWeight: 700, color: '#f97316' }}>Квест дня</span>
          {liveProgressByQuest[questOfDay.id] && (
            <span
              style={{
                fontSize: 11,
                color: liveProgressByQuest[questOfDay.id].met ? '#00e68a' : 'rgba(255,255,255,0.7)',
                fontWeight: 700,
              }}
            >
              {liveProgressByQuest[questOfDay.id].label}
            </span>
          )}
        </div>
        <div style={{ fontSize: 13, color: '#fff', fontWeight: 600, marginBottom: 8 }}>{questOfDayDynamic.text}</div>
        <button
          onClick={() => toggleQuest(questOfDay.id)}
          style={{
            padding: '8px 14px',
            minHeight: 44,
            borderRadius: 10,
            fontSize: 12,
            fontWeight: 700,
            cursor: 'pointer',
            background:
              completed.includes(questOfDay.id) || liveProgressByQuest[questOfDay.id]?.met
                ? 'rgba(0,230,138,0.16)'
                : 'rgba(255,255,255,0.06)',
            border:
              completed.includes(questOfDay.id) || liveProgressByQuest[questOfDay.id]?.met
                ? '1px solid rgba(0,230,138,0.35)'
                : '1px solid rgba(255,255,255,0.12)',
            color: completed.includes(questOfDay.id) || liveProgressByQuest[questOfDay.id]?.met ? '#00e68a' : '#fff',
          }}
        >
          {completed.includes(questOfDay.id)
            ? '✅ Выполнено +10'
            : liveProgressByQuest[questOfDay.id]?.met
              ? '✅ Условие выполнено — забрать +10'
              : '○ Отметить'}
        </button>
      </div>

      <div style={{ fontSize: 11, fontWeight: 600, color: 'rgba(255,255,255,0.8)', marginBottom: 6 }}>Все квесты</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {dynamicQuests.map((q) => {
          const live = liveProgressByQuest[q.id];
          const done = completed.includes(q.id) || Boolean(live?.met);
          return (
            <div
              key={q.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '10px 12px',
                minHeight: 44,
                borderRadius: 10,
                background: done ? 'rgba(0,230,138,0.06)' : 'rgba(24,24,27,0.75)',
                border: `1px solid ${done ? 'rgba(0,230,138,0.18)' : 'rgba(255,255,255,0.06)'}`,
                cursor: q.id === questOfDay.id ? 'pointer' : 'default',
                opacity: q.id !== questOfDay.id && !done ? 0.72 : 1,
              }}
              onClick={() => q.id === questOfDay.id && toggleQuest(q.id)}
            >
              <div
                style={{
                  width: 22,
                  height: 22,
                  borderRadius: '50%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  background: done ? 'rgba(0,230,138,0.18)' : 'rgba(255,255,255,0.05)',
                  border: `1px solid ${done ? 'rgba(0,230,138,0.35)' : 'rgba(255,255,255,0.1)'}`,
                  color: done ? '#00e68a' : 'transparent',
                  fontSize: 11,
                  fontWeight: 700,
                  flexShrink: 0,
                }}
              >
                {done ? '✓' : ''}
              </div>
              <div
                style={{
                  flex: 1,
                  fontSize: 12,
                  color: q.id === questOfDay.id || done ? '#fff' : 'rgba(255,255,255,0.72)',
                }}
              >
                {q.text}
              </div>
              {live && (
                <span style={{ fontSize: 10, fontWeight: 700, color: live.met ? '#00e68a' : 'rgba(255,255,255,0.5)' }}>
                  {live.label}
                </span>
              )}
              <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.4)' }}>
                {q.id === questOfDay.id ? '🎯' : done ? '✅' : '🔒'}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};
