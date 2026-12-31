/**
 * DesktopOnboarding.tsx — онбординг-тур Windows-версии (план 3.0 §6.9, W5-28).
 *
 * Карточка с шагом, счётчиком, точками прогресса и кнопками
 * «Назад»/«Пропустить»/«Далее»/«Готово». Управление с клавиатуры: ←/→,
 * Enter — далее, Esc — пропуск. Если у шага задан target и элемент есть в DOM,
 * ему добавляется класс `is-onboarding-target`, а вокруг показывается
 * spotlight-кольцо `.d-onboarding-spot` по getBoundingClientRect.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { pick, useLocale } from '../../data/interactions-labels';
import { ONBOARDING_STEPS, type OnboardingStep } from '../../core/desktop-onboarding';

export interface DesktopOnboardingProps {
  open: boolean;
  onClose: (reason: 'done' | 'skip') => void;
  onDone?: () => void;
  steps?: readonly OnboardingStep[];
}

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

interface SpotRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

export const DesktopOnboarding: React.FC<DesktopOnboardingProps> = ({ open, onClose, onDone, steps: stepsProp }) => {
  const locale = useLocale();
  const steps = stepsProp ?? ONBOARDING_STEPS;
  const total = steps.length;
  const [stepIndex, setStepIndex] = useState(0);
  const [spot, setSpot] = useState<SpotRect | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const prevFocusRef = useRef<HTMLElement | null>(null);

  const safeIndex = total > 0 ? Math.min(Math.max(stepIndex, 0), total - 1) : 0;
  const step = total > 0 ? steps[safeIndex] : null;
  const stepId = step?.id ?? '';
  const stepTarget = step?.target ?? null;
  const isLast = total > 0 ? safeIndex === total - 1 : true;

  // Сброс шага после закрытия, чтобы повторный запуск начинался с первого.
  useEffect(() => {
    if (!open) setStepIndex(0);
  }, [open]);

  // Открытие: запоминаем фокус, фокусируем карточку; закрытие/размонтирование — возврат фокуса.
  useEffect(() => {
    if (!open) return;
    const previous = typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null;
    prevFocusRef.current = previous && previous !== document.body ? previous : null;
    try {
      cardRef.current?.focus();
    } catch {
      /* focus is best-effort */
    }
    return () => {
      const prev = prevFocusRef.current;
      prevFocusRef.current = null;
      try {
        if (prev && prev.isConnected && typeof prev.focus === 'function') prev.focus();
      } catch {
        /* focus return is best-effort */
      }
    };
  }, [open]);

  // Spotlight: класс на целевом элементе + кольцо по его прямоугольнику.
  useEffect(() => {
    if (!open || !stepTarget) {
      setSpot(null);
      return;
    }
    let target: HTMLElement | null = null;
    try {
      target = document.querySelector<HTMLElement>(stepTarget);
    } catch {
      target = null;
    }
    if (!target) {
      setSpot(null);
      return;
    }
    const element = target;
    element.classList.add('is-onboarding-target');
    const measure = () => {
      const rect = element.getBoundingClientRect();
      setSpot({ top: rect.top, left: rect.left, width: rect.width, height: rect.height });
    };
    measure();
    window.addEventListener('resize', measure);
    return () => {
      window.removeEventListener('resize', measure);
      element.classList.remove('is-onboarding-target');
      setSpot(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, stepId, stepTarget]);

  const skip = useCallback(() => onClose('skip'), [onClose]);

  const finish = useCallback(() => {
    onClose('done');
    try {
      onDone?.();
    } catch {
      /* подписчик не должен ломать завершение тура */
    }
  }, [onClose, onDone]);

  const goNext = useCallback(() => {
    if (total === 0) return;
    if (safeIndex >= total - 1) {
      finish();
      return;
    }
    setStepIndex(Math.min(safeIndex + 1, total - 1));
  }, [finish, safeIndex, total]);

  const goPrev = useCallback(() => {
    setStepIndex((index) => Math.max(0, Math.min(index, total - 1) - 1));
  }, [total]);

  useEffect(() => {
    if (!open || total === 0) return;
    const trapTab = (event: KeyboardEvent) => {
      const root = cardRef.current;
      if (!root) return;
      const focusables = Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
      if (focusables.length === 0) {
        event.preventDefault();
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement as HTMLElement | null;
      const atBoundary = !active || active === root || !root.contains(active);
      if (event.shiftKey) {
        if (atBoundary || active === first) {
          event.preventDefault();
          last.focus();
        }
      } else if (atBoundary || active === last) {
        event.preventDefault();
        first.focus();
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      const key = event.key;
      if (key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        skip();
        return;
      }
      if (key === 'ArrowRight') {
        event.preventDefault();
        goNext();
        return;
      }
      if (key === 'ArrowLeft') {
        event.preventDefault();
        goPrev();
        return;
      }
      if (key === 'Enter') {
        const target = event.target as HTMLElement | null;
        const tag = target?.tagName ? String(target.tagName).toUpperCase() : '';
        if (tag === 'BUTTON' || tag === 'A' || tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
          return;
        }
        event.preventDefault();
        goNext();
        return;
      }
      if (key === 'Tab') trapTab(event);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, total, skip, goNext, goPrev]);

  if (!open || total === 0 || !step) return null;

  const title = pick(locale, step.titleRu, step.titleEn);
  const text = pick(locale, step.textRu, step.textEn);
  const countLabel = pick(locale, `Шаг ${safeIndex + 1} из ${total}`, `Step ${safeIndex + 1} of ${total}`);
  const backLabel = pick(locale, 'Назад', 'Back');
  const skipLabel = pick(locale, 'Пропустить', 'Skip');
  const nextLabel = isLast ? pick(locale, 'Готово', 'Done') : pick(locale, 'Далее', 'Next');

  return (
    <div
      className="d-onboarding"
      role="dialog"
      aria-modal="true"
      aria-labelledby="d-onboarding-title"
      data-step={step.id}
    >
      {spot ? (
        <div
          className="d-onboarding-spot"
          aria-hidden="true"
          data-step={step.id}
          style={{
            position: 'fixed',
            top: `${spot.top}px`,
            left: `${spot.left}px`,
            width: `${spot.width}px`,
            height: `${spot.height}px`,
          }}
        />
      ) : null}
      <div className="d-onboarding-card" ref={cardRef} tabIndex={-1}>
        <div className="d-onboarding-count">{countLabel}</div>
        <h2 id="d-onboarding-title" className="d-onboarding-title">
          {title}
        </h2>
        <p className="d-onboarding-text">{text}</p>
        <div className="d-onboarding-dots">
          {steps.map((item, index) => {
            const active = index === safeIndex;
            return (
              <span
                key={item.id}
                className={active ? 'd-onboarding-dot is-active' : 'd-onboarding-dot'}
                aria-current={active ? 'step' : undefined}
              />
            );
          })}
        </div>
        <div className="d-onboarding-actions">
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <button type="button" className="d-btn" disabled={safeIndex === 0} onClick={goPrev}>
              {backLabel}
            </button>
            <button type="button" className="d-btn d-btn-ghost" onClick={skip}>
              {skipLabel}
            </button>
          </div>
          <button type="button" className="d-btn d-btn-primary" onClick={goNext}>
            {nextLabel}
          </button>
        </div>
      </div>
    </div>
  );
};

export default DesktopOnboarding;
