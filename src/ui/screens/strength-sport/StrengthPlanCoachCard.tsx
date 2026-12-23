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
import { useSsT } from './strength-sport-i18n';

const cardStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
  fontSize: 12,
  color: 'var(--text, #f8fafc)',
  lineHeight: 1.45,
};

const tipStyle: React.CSSProperties = {
  border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
  borderRadius: 12,
  padding: '8px 10px',
  display: 'flex',
  flexDirection: 'column',
  gap: 4,
  background: 'var(--surface-2, #181d26)',
};

const lineStyle: React.CSSProperties = {
  fontSize: 12,
  color: 'var(--text, #f8fafc)',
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
  const { L } = useSsT();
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
    ? L(
        'Пока нет плана — соберите план, и коуч разберёт его поля и журнал.',
        'No plan yet — build a plan and the coach will review its fields and log.',
      )
    : report.tips.length === 0
      ? L(
          'Критичных подсказок нет — план выглядит согласованным; проверьте свежим взглядом и подтвердите ПМ.',
          'No critical tips — the plan looks consistent; review it with fresh eyes and confirm your 1RM.',
        )
      : '';

  return (
    <div data-ss="plan-coach">
      <SectionCard
        icon="🧠"
        title={L('Коуч по плану', 'Plan coach')}
        subtitle={L(
          'что проверить в текущем плане · данные · объём · тейпер · журнал',
          'what to check in the current plan · data · volume · taper · log',
        )}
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
                    <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text, #f8fafc)', lineHeight: 1.3 }}>{tip.title}</span>
                    <Badge
                      style={{
                        fontSize: 10,
                        padding: '3px 8px',
                        lineHeight: 1.3,
                        color: tip.severity === 'warn' ? '#ff9f0a' : '#38bdf8',
                      }}
                    >
                      {tip.severity === 'warn' ? L('важно', 'important') : L('к сведению', 'for info')}
                    </Badge>
                  </div>
                  <div style={lineStyle}>{tip.text}</div>
                  <div style={{ fontSize: 10.5, color: TEXT_3, lineHeight: 1.45, opacity: 0.85 }}>
                    <b>{L('Источник:', 'Source:')}</b> {tip.source}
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
