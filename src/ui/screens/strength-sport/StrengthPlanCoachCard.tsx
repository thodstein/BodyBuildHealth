/**
 * StrengthPlanCoachCard.tsx — «Коуч по плану» (Волна 8, 2026-12).
 *
 * Карточка коуч-подсказок по уже собранному плану ТА/стронга и журналу
 * сессий. Только отображение `buildPlanCoach` (существующие поля/тексты/
 * пороги движков): не автоправка весов, не медицинская рекомендация.
 * Если logs/checkins не переданы — читает локальный журнал и чек-ины
 * (try/catch); переданные значения (включая пустые массивы) приоритетны.
 */
import React from 'react';
import type { StrengthSportPlan } from '../../../engines/strength-sport/strength-sport.types';
import { buildPlanCoach } from '../../../engines/strength-sport/strength-sport-plan-coach.engine';
import {
  loadSessionLog,
  type SSessionSetLog,
} from '../../../engines/strength-sport/strength-sport-session-runner.engine';
import { loadCheckins } from '../../../engines/strength-sport/strength-sport-planner-pro.engine';
import { Badge, BTN_SMALL, SectionCard, TEXT_3 } from './StrengthUI';

const cardStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
  fontSize: 12,
  color: '#fff',
  lineHeight: 1.45,
};

const statusStyle: React.CSSProperties = {
  fontSize: 11,
  color: TEXT_3,
  lineHeight: 1.45,
  fontWeight: 600,
};

const emptyStyle: React.CSSProperties = {
  fontSize: 12,
  color: TEXT_3,
  lineHeight: 1.45,
  padding: '8px 10px',
  borderRadius: 12,
  border: '0.5px solid rgba(84,84,88,0.34)',
  background: 'rgba(58,58,60,0.30)',
};

const entryStyle: React.CSSProperties = {
  border: '0.5px solid rgba(84,84,88,0.34)',
  borderRadius: 12,
  padding: '8px 10px',
  display: 'flex',
  flexDirection: 'column',
  gap: 4,
  background: 'rgba(58,58,60,0.30)',
};

const sourceStyle: React.CSSProperties = {
  fontSize: 10,
  color: TEXT_3,
  lineHeight: 1.4,
  opacity: 0.78,
  overflowWrap: 'anywhere',
};

const disclaimerStyle: React.CSSProperties = {
  fontSize: 10.5,
  color: TEXT_3,
  lineHeight: 1.45,
  opacity: 0.85,
};

export interface StrengthPlanCoachCardProps {
  plan: StrengthSportPlan | null | undefined;
  logs?: SSessionSetLog[];
  checkins?: unknown[];
  /** Тик обновления: при undefined logs/checkins перечитывает localStorage (после раннера/чек-ина). */
  refreshTick?: number;
  onOpenStep?: (step: 'params' | 'athlete' | 'quality' | 'plan') => void;
  defaultOpen?: boolean;
}

export const StrengthPlanCoachCard: React.FC<StrengthPlanCoachCardProps> = ({
  plan,
  logs,
  checkins,
  refreshTick,
  onOpenStep,
  defaultOpen = true,
}) => {
  const resolvedLogs = React.useMemo<SSessionSetLog[]>(() => {
    if (logs !== undefined) return logs;
    try {
      return loadSessionLog();
    } catch {
      return [];
    }
    // refreshTick намеренно в зависимостях: перечитывание localStorage после сессии/чек-ина.
  }, [logs, refreshTick]);

  const resolvedCheckins = React.useMemo<unknown[]>(() => {
    if (checkins !== undefined) return checkins;
    try {
      return loadCheckins();
    } catch {
      return [];
    }
  }, [checkins, refreshTick]);

  const report = React.useMemo(
    () => buildPlanCoach(plan, { logs: resolvedLogs, checkins: resolvedCheckins }),
    [plan, resolvedLogs, resolvedCheckins],
  );

  const hasPlan = plan != null;
  const hasTips = report.tips.length > 0;
  const summary = !hasPlan
    ? report.summary
    : hasTips
      ? `${report.tips.length} подсказок: ${report.counts.warn} важных · ${report.counts.info} к сведению`
      : 'Критичных подсказок нет — план выглядит согласованным';

  return (
    <div data-ss="plan-coach">
      <SectionCard
        icon="🧠"
        title="Коуч по плану"
        subtitle="что проверить в текущем плане · данные · объём · тейпер · журнал"
        collapsible
        lazyBody
        defaultOpen={defaultOpen}
        summary={summary}
      >
        <div style={cardStyle}>
          <div data-ss="plan-coach-status" role="status" aria-live="polite" style={statusStyle}>
            {`${report.tips.length} подсказок: ${report.counts.warn} важных · ${report.counts.info} к сведению`}
          </div>

          {!hasTips && (
            <div data-ss="plan-coach-empty" role="status" style={emptyStyle}>
              {hasPlan
                ? 'Критичных подсказок нет — план выглядит согласованным; проверьте свежим взглядом и подтвердите ПМ.'
                : 'Пока нет плана — соберите план, и коуч разберёт его.'}
            </div>
          )}

          {hasTips && (
            <div data-ss="plan-coach-list" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {report.tips.map((tip) => {
                const warn = tip.severity === 'warn';
                return (
                  <div
                    key={tip.id}
                    data-ss="plan-coach-tip"
                    data-coach-tip={tip.id}
                    data-coach-severity={tip.severity}
                    data-coach-section={tip.section}
                    style={{
                      ...entryStyle,
                      borderColor: warn ? 'rgba(255,159,10,0.30)' : 'rgba(56,189,248,0.30)',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <Badge
                        color={warn ? '#ff9f0a' : '#38bdf8'}
                        bg={warn ? 'rgba(255,159,10,0.12)' : 'rgba(56,189,248,0.10)'}
                        border={warn ? 'rgba(255,159,10,0.24)' : 'rgba(56,189,248,0.20)'}
                        style={{ fontSize: 10, padding: '3px 8px', lineHeight: 1.3 }}
                      >
                        {warn ? 'важно' : 'к сведению'}
                      </Badge>
                      <span style={{ fontSize: 12, fontWeight: 700, color: '#fff', lineHeight: 1.3 }}>{tip.title}</span>
                    </div>
                    <div style={{ fontSize: 12, color: '#fff', lineHeight: 1.45, overflowWrap: 'anywhere' }}>
                      {tip.text}
                    </div>
                    <div data-ss="plan-coach-source" style={sourceStyle}>
                      Источник: {tip.source}
                    </div>
                    {tip.action && onOpenStep && (
                      <div>
                        <button
                          type="button"
                          data-ss="plan-coach-action"
                          data-coach-action={tip.action.step}
                          aria-label={tip.action.label}
                          onClick={() => onOpenStep(tip.action!.step)}
                          style={{ ...BTN_SMALL, minHeight: 44 }}
                        >
                          {tip.action.label}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          <div data-ss="plan-coach-disclaimer" style={disclaimerStyle}>
            {report.disclaimer}
          </div>
        </div>
      </SectionCard>
    </div>
  );
};
