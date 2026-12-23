/**
 * CardioDiarySlot.tsx — кардио-слой дня для дневника (п.6 плана).
 * Автономная секция без пропсов: активный цикл + журнал.
 * TrainingDiaryHub.tsx НЕ тронут (чужая зона): владелец монтирует слот
 * в нужном месте хаба одной строкой (<CardioDiarySlot />) по своему решению.
 * План на сегодня — cardioSessionsForDate, факт — loadCardioLog за дату,
 * итог недели — cardioWeekFact.
 */
import React, { useEffect, useMemo, useState } from 'react';
import {
  loadActiveCardioCycle, cardioSessionsForDate, cardioWeekForDate,
  cardioEquipmentLabel, CARDIO_PHASE_LABELS } from '../../../engines/lms/cardio.engine';
import { loadCardioLog, CARDIO_LOG_EVENT } from '../../../engines/lms/cardio-diary.engine';
import { CARD, ROW, LABEL, Badge, HINT_SM, EmptyState } from './CardioUI';

const TYPE_LABEL: Record<string, string> = { zone2: 'Zone 2', miss: 'MISS', hiit: 'HIIT', recovery: 'Rec' };

function localToday(): string {
  const n = new Date();
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
}

export const CardioDiarySlot: React.FC = () => {
  // Журнал живёт вне этого компонента: подписываемся на изменения, иначе
  // «факт» оставался из первого рендера до перемонтирования.
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const bump = () => setRevision(v => v + 1);
    window.addEventListener(CARDIO_LOG_EVENT, bump);
    window.addEventListener('storage', bump);
    return () => {
      window.removeEventListener(CARDIO_LOG_EVENT, bump);
      window.removeEventListener('storage', bump);
    };
  }, []);
  const data = useMemo(() => {
    try {
      const cycle = loadActiveCardioCycle();
      if (!cycle) return null;
      const today = localToday();
      const day = cardioSessionsForDate(cycle, today, cycle.startDate);
      const week = cardioWeekForDate(cycle, today, cycle.startDate);
      const start = cycle.startDate ? String(cycle.startDate) : '';
      // Три разных состояния — три разных текста: план закончился («не
      // запланировано» тут врало), план ещё не начался, план идёт.
      const lifecycle: 'active' | 'finished' | 'upcoming' = start && today < start ? 'upcoming' : week ? 'active' : 'finished';
      const log = loadCardioLog().filter(e => e.date === today);
      const factMin = log.reduce((s, e) => s + (e.durationMin || 0), 0);
      const factKcal = log.reduce((s, e) => s + (e.calories || 0), 0);
      return { cycle, day, week, log, factMin, factKcal, lifecycle, start };
    } catch { return null; }
  }, [revision]);
  if (!data) {
    return (
      <div style={CARD}>
        <div style={LABEL}>🏃 Кардио сегодня</div>
        <EmptyState icon="🏃" title="Нет активного цикла" desc="Соберите цикл в кардио-конструкторе — слой дня появится здесь." />
      </div>
    );
  }
  const { cycle, day, week, log, factMin, factKcal, lifecycle, start } = data;
  // План дня — ровно те занятия, что попали на эту дату (раскладка уже
  // развернула weeklyFrequency в отдельные дни), без повторного ×frequency.
  const planMin = day ? day.sessions.reduce((s, x) => s + x.durationMin, 0) : 0;
  return (
    <div style={CARD} data-testid="cardio-diary-slot">
      <div style={ROW}>
        <span style={LABEL}>🏃 Кардио сегодня</span>
        {week && <Badge>{CARDIO_PHASE_LABELS[week.phase] ?? week.phase} · нед {week.week}</Badge>}
        {lifecycle === 'finished' && <Badge>завершён</Badge>}
      </div>
      {lifecycle === 'finished' ? (
        <div style={{ fontSize: 12, color: '#fbbf24' }}>
          🏁 Цикл «{cycle.name}» завершён ({cycle.totalWeeks} нед) — соберите новый блок в кардио-конструкторе.
          {log.length > 0 ? ` Сегодня внепланово записано ${factMin} мин${factKcal > 0 ? ` · ${factKcal} ккал` : ''}.` : ''}
        </div>
      ) : lifecycle === 'upcoming' ? (
        <div style={{ fontSize: 12, color: '#93c5fd' }}>▶ Цикл начнётся {start} — до старта плана на сегодня нет.</div>
      ) : day && day.sessions.length > 0 ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {day.sessions.map((s, i) => (
            <div key={i} style={{ fontSize: 12, color: 'var(--text)' }}>
              {TYPE_LABEL[s.type] ?? s.type} {s.durationMin} мин{s.equipment ? ` · ${cardioEquipmentLabel(s.equipment)}` : ''}
            </div>
          ))}
          <div style={{ fontSize: 11, color: 'var(--text)' }}>План: {planMin} мин · факт: {factMin} мин{factKcal > 0 ? ` · ${factKcal} ккал` : ''}</div>
        </div>
      ) : (
        <div style={{ fontSize: 12, color: 'var(--text)' }}>На сегодня кардио не запланировано{log.length > 0 ? `, но записано ${factMin} мин — внеплановая активность.` : '.'}</div>
      )}
      {lifecycle === 'active' && log.length === 0 && <div style={HINT_SM}>Отметьте выполнение в дневнике кардио (шаг «Дневник» конструктора).</div>}
      <div style={HINT_SM}>{cycle.name}</div>
    </div>
  );
};
