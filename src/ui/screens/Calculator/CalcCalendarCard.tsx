/**
 * CalcCalendarCard.tsx — H11: экспорт расписания приёма и графика анализов K0–K10
 * в календарь (`.ics`, RFC 5545, UTC-время + VALARM внутри файла).
 *
 * Даты и дозы не выдумываются: расписание берётся из плана (`PlanResult.schedule`
 * или `buildScheduleFromPlan(plan.substances)`), карточки анализов — из
 * `phaseCardsFor` (тот же движок K0–K10). Якорная дата — выбор пользователя.
 */
import React, { useCallback, useState } from 'react';
import type { CalculatorState, PlanResult } from '../../../engines/support-plan';
import { runSupportUnified } from '../../../engines/support-plan';
import { buildScheduleFromPlan } from '../../../engines/support-plan/substances';
import { buildLabGraphIcs, buildScheduleIcs, parseAnchorDate } from '../../../engines/support-plan/calendar-ics';
import { addonsFor, isInjectableCourse, phaseCardsFor } from '../../../engines/support-phase-labs.engine';
import type { PhaseKey } from '../../../engines/tz-bridge-phase';
import { classifyPed, derivePEDFlags } from '../../../data/ped-potency-table';
import { downloadTextFile } from './download-export';
import { useCalcT } from '../support-calc-i18n';

export interface CalcCalendarCardProps {
  state: CalculatorState;
  courseWeek?: number;
  planResult?: PlanResult;
}

function localDateIso(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export const CalcCalendarCard: React.FC<CalcCalendarCardProps> = ({ state, courseWeek, planResult }) => {
  const { t, tf } = useCalcT();
  const [anchor, setAnchor] = useState(() => localDateIso(new Date()));
  const [flash, setFlash] = useState('');

  const showFlash = useCallback((msg: string) => {
    setFlash(msg);
    setTimeout(() => setFlash(''), 3500);
  }, []);

  const getPlan = useCallback((): PlanResult => {
    if (planResult) return planResult;
    return runSupportUnified({ ...state, courseWeek } as CalculatorState);
  }, [planResult, state, courseWeek]);

  const handleSchedule = useCallback(() => {
    try {
      const plan = getPlan();
      const schedule = (plan.schedule || []).some((b) => (b.substances || []).length > 0)
        ? plan.schedule
        : buildScheduleFromPlan(plan.substances || []);
      const res = buildScheduleIcs(schedule, {
        anchorDate: parseAnchorDate(anchor),
        horizonDays: 14,
        alarmMinutesBefore: 15,
      });
      if (res.eventCount === 0) {
        showFlash(t('⏰ Расписание приёма ещё не рассчитано — нажмите «Применить»/пересчитайте план.'));
        return;
      }
      const filename = 'support-schedule.ics';
      const ok = downloadTextFile(filename, res.ics, 'text/calendar;charset=utf-8');
      showFlash(
        ok ? tf('Скачано: {name} ({n} событий)', { name: filename, n: res.eventCount }) : t('Не удалось скачать файл'),
      );
    } catch {
      showFlash(t('Не удалось скачать файл'));
    }
  }, [anchor, getPlan, showFlash, t, tf]);

  const handleLabs = useCallback(() => {
    try {
      const plan = getPlan();
      const aas = state.pharma?.aas || [];
      const peds = aas.map((a: any) => ({ id: a.id, pClass: classifyPed(a.id) }));
      const flags = derivePEDFlags(peds as any);
      const injectable = isInjectableCourse(peds as any, flags as any);
      const phase = String(state.pharma?.phase || 'course') as PhaseKey;
      const cards = phaseCardsFor(flags as any, phase, { injectable });
      const classes: string[] = [
        ...aas.map((a: any) => String(a.id)),
        ...((plan.substances || []).map((s) => String(s.id)) || []),
      ];
      const addons = addonsFor(classes);
      const res = buildLabGraphIcs(cards, addons, {
        anchorDate: parseAnchorDate(anchor),
        horizonDays: 365,
        alarmMinutesBefore: 1440,
      });
      if (res.eventCount === 0) {
        showFlash(t('Нет активных карточек анализов для экспорта.'));
        return;
      }
      const filename = 'support-lab-schedule.ics';
      const ok = downloadTextFile(filename, res.ics, 'text/calendar;charset=utf-8');
      showFlash(
        ok ? tf('Скачано: {name} ({n} событий)', { name: filename, n: res.eventCount }) : t('Не удалось скачать файл'),
      );
    } catch {
      showFlash(t('Не удалось скачать файл'));
    }
  }, [anchor, getPlan, showFlash, state.pharma, t, tf]);

  return (
    <div
      data-calc="calendar"
      style={{
        marginBottom: 10,
        borderRadius: 14,
        background: 'linear-gradient(135deg, rgba(245,158,11,0.06), rgba(96,165,250,0.04))',
        border: '1.5px solid rgba(245,158,11,0.18)',
        padding: '10px 12px',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          flexWrap: 'wrap',
          marginBottom: 6,
        }}
      >
        <span style={{ fontSize: 11, fontWeight: 800, color: '#fbbf24', letterSpacing: '-0.2px' }}>
          {t('📅 Календарь и напоминания')}
        </span>
        <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 10, color: 'rgba(255,255,255,0.75)' }}>
          <span>{t('Дата-ориентир: ')}</span>
          <input
            type="date"
            data-calendar-anchor
            aria-label={t('Дата-ориентир')}
            value={anchor}
            onChange={(e) => setAnchor(e.target.value)}
            style={{
              minHeight: 44,
              padding: '6px 8px',
              borderRadius: 8,
              border: '1px solid rgba(255,255,255,0.18)',
              background: 'rgba(0,0,0,0.3)',
              color: '#fff',
              fontSize: 11,
            }}
          />
        </label>
      </div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <button
          type="button"
          data-calendar-action="schedule"
          onClick={handleSchedule}
          title={t('Скачать расписание приёма для календаря (14 дней, напоминание за 15 мин).')}
          style={{
            flex: '1 1 140px',
            minWidth: 0,
            minHeight: 44,
            padding: '8px 10px',
            borderRadius: 10,
            fontSize: 10,
            fontWeight: 700,
            cursor: 'pointer',
            background: 'rgba(0,230,138,0.10)',
            border: '1px solid rgba(0,230,138,0.3)',
            color: '#00e68a',
            textAlign: 'center',
          }}
        >
          {t('📅 Расписание в календарь')}
        </button>
        <button
          type="button"
          data-calendar-action="labs"
          onClick={handleLabs}
          title={t('Скачать график анализов K0–K10 для календаря (напоминание за сутки).')}
          style={{
            flex: '1 1 140px',
            minWidth: 0,
            minHeight: 44,
            padding: '8px 10px',
            borderRadius: 10,
            fontSize: 10,
            fontWeight: 700,
            cursor: 'pointer',
            background: 'rgba(96,165,250,0.10)',
            border: '1px solid rgba(96,165,250,0.3)',
            color: '#93c5fd',
            textAlign: 'center',
          }}
        >
          {t('График анализов K0–K10 (.ics)')}
        </button>
      </div>
      <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.65)', lineHeight: 1.45, marginTop: 6 }}>
        {t(
          'Время приёма и даты анализов — ориентир; календарь можно поправить. Напоминания — внутри .ics, системные уведомления приложения не дублируются.',
        )}
      </div>
      {flash ? (
        <div
          data-calendar-status
          role="status"
          aria-live="polite"
          style={{ fontSize: 10, color: '#a5b4fc', marginTop: 5, lineHeight: 1.4 }}
        >
          {flash}
        </div>
      ) : null}
    </div>
  );
};

export default CalcCalendarCard;
