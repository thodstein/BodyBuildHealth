/**
 * ExecOtherPlanCard.tsx — компактная карточка «чужого» плана (единоборства,
 * кардио) в хабе проведения: сегодня / далее + вход в свой конструктор.
 *
 * Почему отдельный memo-компонент: стоит в самом верху экрана и не должен
 * перерисовываться от тиков таймеров и раскрытых панелей. Данные приходят
 * готовыми (`readCombatPlanSummary` / `readCardioPlanSummary`), колбэк —
 * стабильный `useCallback` родителя.
 */
import React from 'react';
import type { OtherPlanSummary } from './other-plans';
import { EXEC_ACCENT, EXEC_CARD, EXEC_FAINT, EXEC_MUTED, EXEC_TEXT } from './exec-styles';

export const ExecOtherPlanCard = React.memo(function ExecOtherPlanCard({
  summary,
  onOpen,
}: {
  summary: OtherPlanSummary;
  onOpen: () => void;
}) {
  return (
    <section data-other-plan={summary.kind} aria-label={summary.title} style={{ ...EXEC_CARD, padding: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
        <span style={{ fontSize: 12, fontWeight: 800, color: EXEC_ACCENT, flex: 1, minWidth: 0 }}>{summary.title}</span>
        <span style={{ fontSize: 9, color: EXEC_FAINT, whiteSpace: 'nowrap' }}>{summary.meta}</span>
      </div>
      <div style={{ fontSize: 10, color: EXEC_TEXT, marginTop: 4 }}>{summary.todayText}</div>
      <div style={{ fontSize: 9, color: EXEC_MUTED, marginTop: 2 }}>Далее: {summary.nextText}</div>
      <button
        type="button"
        data-act="other-plan-open"
        data-other-plan-action={summary.kind}
        onClick={onOpen}
        style={{
          marginTop: 8,
          minHeight: 44,
          width: '100%',
          borderRadius: 10,
          border: '1px solid rgba(var(--train-accent-rgb, 0,230,138),0.28)',
          background: 'rgba(var(--train-accent-rgb, 0,230,138),0.10)',
          color: EXEC_TEXT,
          fontSize: 11,
          fontWeight: 800,
          cursor: 'pointer',
        }}
      >
        {summary.actionLabel}
      </button>
    </section>
  );
});
