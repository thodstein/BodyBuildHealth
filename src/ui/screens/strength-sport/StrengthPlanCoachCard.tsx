/**
 * StrengthPlanCoachCard.tsx — план-осознанный коуч ТА/стронга (волна 8).
 * Собирает подсказки из полей готового плана и журнала (buildPlanCoach),
 * показывает приоритеты/источники и (если передан onOpenStep) переходы на шаг.
 * Только kit-контролы, без hostile-API; подсказки — не автоправка весов.
 */
import React from 'react';
import type { StrengthSportPlan } from '../../../engines/strength-sport/strength-sport.types';
import type { SSessionSetLog } from '../../../engines/strength-sport/strength-sport-session-runner.engine';
import { loadSessionLog } from '../../../engines/strength-sport/strength-sport-session-runner.engine';
import { loadCheckins } from '../../../engines/strength-sport/strength-sport-planner-pro.engine';
import {
  buildPlanCoach,
  type PlanCoachStep,
  type PlanCoachTip,
} from '../../../engines/strength-sport/strength-sport-plan-coach.engine';
import { Badge, BTN_SMALL, SectionCard, TEXT_3 } from './StrengthUI';

const cardStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
  fontSize: 12,
  color: '#fff',
  lineHeight: 1.45,
};

const tipStyle: React.CSSProperties = {
  border: '0.5px solid rgba(84,84,88,0.34)',
  borderRadius: 12,
  padding: '8px 10px',
  display: 'flex',
  flexDirection: 'column',
  gap: 4,
  background: 'rgba(58,58,60,0.30)',
};

const lineStyle: React.CSSProperties = {
  fontSize: 12,
  color: '#fff',
  lineHeight: 1.5,
  overflowWrap: 'anywhere',
};

export interface StrengthPlanCoachCardProps {
  plan: StrengthSportPlan | null | undefined;
  /** Явные логи (для тестов/родителя); undefined → читается loadSessionLog(). */
  logs?: SSessionSetLog[];
  /** Явные чек-ины; undefined → читается loadCheckins(). */
  checkins?: unknown[];
  /** Тик обновления: при undefined logs/checkins перечитывает localStorage (после раннера/чек-ина). */
  refreshTick?: number;
  onOpenStep?: (step: PlanCoachStep) => void;
  defaultOpen?: boolean;
}

export const StrengthPlanCoachCard: React.FC<StrengthPlanCoachCardProps> = ({
  plan,
  logs,
  checkins,
  refreshTick,
  onOpenStep,
  defaultOpen = false,
}) => {
  const resolvedLogs = React.useMemo<SSessionSetLog[]>(() => {
    if (logs !== undefined) return logs;
    try {
      return loadSessionLog();
    } catch {
      return [];
    }
  }, [logs, refreshTick]);

  const resolvedCheckins = React.useMemo<unknown[]>(() => {
    if (checkins !== undefined) return checkins;
    try {
      return loadCheckins() as unknown[];
    } catch {
      return [];
    }
  }, [checkins, refreshTick]);

  const report = React.useMemo(
    () => buildPlanCoach(plan ?? null, { logs: resolvedLogs, checkins: resolvedCheckins }),
    [plan, resolvedLogs, resolvedCheckins],
  );

  const emptyText = !plan
    ? 'Пока нет плана — соберите план, и коуч разберёт его поля и журнал.'
    : report.tips.length === 0
      ? 'Критичных подсказок нет — план выглядит согласованным; проверьте свежим взглядом и подтвердите ПМ.'
      : '';

  return (
    <div data-ss="plan-coach">
      <SectionCard
        icon="🧠"
        title="Коуч по плану"
        subtitle="что проверить в текущем плане · данные · объём · тейпер · журнал"
        collapsible
        lazyBody
        defaultOpen={defaultOpen}
        summary={report.summary}
      >
        <div style={cardStyle}>
          <div
            data-ss="plan-coach-status"
            role="status"
            aria-live="polite"
            style={{ fontSize: 11, color: TEXT_3, lineHeight: 1.45 }}
          >
            {report.summary}
          </div>

          {emptyText && (
            <div data-ss="plan-coach-empty" role="status" style={{ fontSize: 12, color: TEXT_3, lineHeight: 1.45 }}>
              {emptyText}
            </div>
          )}

          {report.tips.length > 0 && (
            <div data-ss="plan-coach-list" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {report.tips.map((tip: PlanCoachTip) => (
                <div
                  key={tip.id}
                  data-ss="plan-coach-tip"
                  data-coach-tip={tip.id}
                  data-coach-severity={tip.severity}
                  data-coach-section={tip.section}
                  style={tipStyle}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <span style={{ fontSize: 13, fontWeight: 700, color: '#fff', lineHeight: 1.3 }}>{tip.title}</span>
                    <Badge
                      style={{
                        fontSize: 10,
                        padding: '3px 8px',
                        lineHeight: 1.3,
                        color: tip.severity === 'warn' ? '#ff9f0a' : '#38bdf8',
                      }}
                    >
                      {tip.severity === 'warn' ? 'важно' : 'к сведению'}
                    </Badge>
                  </div>
                  <div style={lineStyle}>{tip.text}</div>
                  <div style={{ fontSize: 10.5, color: TEXT_3, lineHeight: 1.45, opacity: 0.85 }}>
                    <b>Источник:</b> {tip.source}
                  </div>
                  {tip.action && onOpenStep && (
                    <button
                      type="button"
                      data-ss="plan-coach-action"
                      data-coach-action={tip.action.step}
                      aria-label={tip.action.label}
                      onClick={() => onOpenStep(tip.action!.step)}
                      style={{ ...BTN_SMALL, minHeight: 44, alignSelf: 'flex-start' }}
                    >
                      {tip.action.label}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          <div
            data-ss="plan-coach-disclaimer"
            style={{ fontSize: 10.5, color: TEXT_3, lineHeight: 1.45, opacity: 0.85 }}
          >
            {report.disclaimer}
          </div>
        </div>
      </SectionCard>
    </div>
  );
};
