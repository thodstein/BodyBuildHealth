import React from 'react';
import { analyzeEatingWindow, getFastingProfileOptions } from './eating-window';

interface EatingWindowCardProps {
  dayMeals: Record<string, any[]>;
  /** `profile.settings` (или профиль) — оттуда цель голода и время сна. */
  profileSettings?: any;
}

/**
 * EatingWindowCard — компактная карточка «Окно питания» в табе «День»:
 * первый–последний приём, длительность окна, оценка голода против цели профиля
 * (например, 16/8) и отметка поздних приёмов относительно времени сна.
 * При отсутствии времени у записей честно пишет «нет данных», ничего не выдумывает.
 */
export const EatingWindowCard: React.FC<EatingWindowCardProps> = ({ dayMeals, profileSettings }) => {
  const itemsCount = Object.values(dayMeals || {}).reduce((n, arr) => n + (Array.isArray(arr) ? arr.length : 0), 0);
  if (itemsCount === 0) return null;

  const opts = getFastingProfileOptions(profileSettings);
  const res = analyzeEatingWindow(dayMeals, opts);
  const hasWindow = res.status === 'ok' && res.windowLabel;
  const warn = res.overTarget || res.lateMeals.length > 0;

  return (
    <div
      className="nd-eating-window"
      data-status={res.status}
      data-over-target={res.overTarget ? 'true' : undefined}
      data-late={res.lateMeals.length > 0 ? 'true' : undefined}
      style={{
        padding: '10px 12px',
        borderRadius: 14,
        background: warn ? 'rgba(245,158,11,0.06)' : 'rgba(20,184,166,0.05)',
        border: `1px solid ${warn ? 'rgba(245,158,11,0.2)' : 'rgba(20,184,166,0.16)'}`,
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 8,
          flexWrap: 'wrap',
        }}
      >
        <span style={{ fontSize: 11, fontWeight: 700, color: '#5eead4' }}>🕒 Окно питания</span>
        <span style={{ fontSize: 10, fontWeight: 700, color: 'rgba(255,255,255,0.8)' }}>
          {hasWindow ? res.windowLabel : res.status === 'insufficient' ? 'недостаточно данных' : 'нет данных'}
        </span>
      </div>
      {hasWindow && (
        <div style={{ marginTop: 5, display: 'flex', gap: 10, flexWrap: 'wrap', fontSize: 10 }}>
          <span style={{ color: 'rgba(255,255,255,0.62)' }}>
            Приёмов: {res.timedCount}/{res.totalItems} с временем
          </span>
          <span style={{ color: res.overTarget ? '#fbbf24' : 'rgba(255,255,255,0.62)' }}>
            Голод ≈ {res.fastingHours} ч{res.fastingTargetHours !== null ? ` · цель ${res.fastingTargetHours} ч` : ''}
          </span>
        </div>
      )}
      <div
        style={{
          marginTop: 5,
          fontSize: 10,
          lineHeight: 1.4,
          color: warn ? '#fcd34d' : 'rgba(255,255,255,0.55)',
        }}
      >
        {hasWindow ? res.note : res.note}
        {res.status === 'no_time' && (
          <> — время ставится при добавлении записи, его можно поправить в редакторе позиции.</>
        )}
        {res.status === 'ok' && res.lateMeals.length > 0 && (
          <span style={{ display: 'block', marginTop: 2 }}>
            ⚠ Поздние приёмы: {res.lateMeals.map((l) => `${l.time} · ${l.meal}`).join('; ')}
          </span>
        )}
      </div>
    </div>
  );
};
