/**
 * bb-hub-next-actions-card.tsx — карточка «Что делать дальше» (BB-G-08).
 *
 * Чистая презентация: шаги приходят из `bb-diag-next-actions.engine`, здесь
 * только разметка и переход по месту шага. Разметка (`data-bb="next-action"`,
 * `data-action`, `data-target-type`) — контракт для jsdom-локов хаба, поэтому
 * переезд в отдельный файл её не меняет.
 */
import React from "react";
import type { NextAction } from "../../../engines/bb/bb-diag-next-actions.engine";

export interface BbNextActionsCardProps {
  actions: NextAction[];
  /** Честное «почему шагов нет» — показываем только если действий ровно ноль. */
  note?: string | null;
  onGoScreen: (id: string) => void;
  onGoTab: (id: string) => void;
}

export const BbNextActionsCard: React.FC<BbNextActionsCardProps> = ({
  actions,
  note,
  onGoScreen,
  onGoTab,
}) => {
  if (actions.length === 0 && !note) return null;

  return (
    <section
      className="bb-lab-panel bb-lab-next"
      data-bb="next-actions"
      aria-labelledby="bb-lab-next-title"
    >
      <div className="bb-lab-panel__head bb-lab-next__head">
        <div className="bb-lab-next__title-wrap">
          <div className="bb-lab-kicker">Следующий шаг</div>
          <div className="bb-lab-panel-title" id="bb-lab-next-title" role="heading" aria-level={3}>
            Что делать дальше
          </div>
        </div>
        <span className="bb-lab-next__hint">из данных, не из шаблона</span>
      </div>
      <div className="bb-lab-next__list">
        {actions.map((a, i) => {
          const inner = (
            <>
              <span className="bb-lab-step__num" aria-hidden="true">
                {i + 1}
              </span>
              <span className="bb-lab-step__text">
                <span className="bb-lab-step__title">{a.title}</span>
                <span className="bb-lab-step__why">{a.why}</span>
              </span>
              {/* Место шага — визуальный чип; имя кнопки = сам шаг (а не название раздела). */}
              {a.target && (
                <span className="bb-lab-step__go" aria-hidden="true">
                  {a.target.label} →
                </span>
              )}
            </>
          );
          return a.target ? (
            <button
              key={a.id}
              type="button"
              className="bb-lab-step bb-lab-step--link"
              data-bb="next-action"
              data-action={a.id}
              data-zone={a.zone}
              data-target={a.target.id}
              data-target-type={a.target.type}
              title={`Перейти: ${a.target.label}`}
              aria-label={a.title}
              onClick={() => {
                if (a.target!.type === "screen") onGoScreen(a.target!.id);
                else onGoTab(a.target!.id);
              }}
            >
              {inner}
            </button>
          ) : (
            <div
              key={a.id}
              className="bb-lab-step"
              data-bb="next-action"
              data-action={a.id}
              data-zone={a.zone}
            >
              {inner}
            </div>
          );
        })}
      </div>
      {actions.length === 0 && note && (
        <div className="bb-lab-next__note">{note}</div>
      )}
    </section>
  );
};

export default BbNextActionsCard;
