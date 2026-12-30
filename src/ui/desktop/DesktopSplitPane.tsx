/**
 * DesktopSplitPane.tsx — сплит рабочего пространства на две панели
 * (Precision Glass Workspace §11.4.4): resizable divider 1px с зоной захвата
 * 8px, клавиатурная альтернатива (стрелки ±2%, Home/End, двойной клик — 50/50),
 * активная панель получает accent-кромку.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { pick, useLocale } from '../../data/interactions-labels';
import type { WorkspacePaneId } from '../../core/desktop-workspace';

export interface DesktopSplitPaneProps {
  /** Доля левой (основной) панели, 0.2..0.8. */
  ratio: number;
  onChangeRatio: (ratio: number) => void;
  onResetRatio?: () => void;
  activePane: WorkspacePaneId;
  onActivatePane: (pane: WorkspacePaneId) => void;
  primary: React.ReactNode;
  secondary: React.ReactNode;
  minRatio?: number;
  maxRatio?: number;
}

const KEYBOARD_STEP = 0.02;

export const DesktopSplitPane: React.FC<DesktopSplitPaneProps> = ({
  ratio,
  onChangeRatio,
  onResetRatio,
  activePane,
  onActivatePane,
  primary,
  secondary,
  minRatio = 0.2,
  maxRatio = 0.8,
}) => {
  const locale = useLocale();
  const containerRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);

  const clampRatio = useCallback(
    (value: number) => {
      if (!Number.isFinite(value)) return ratio;
      return Math.min(maxRatio, Math.max(minRatio, Math.round(value * 1000) / 1000));
    },
    [maxRatio, minRatio, ratio],
  );

  const applyFromClientX = useCallback(
    (clientX: number) => {
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0) return;
      onChangeRatio(clampRatio((clientX - rect.left) / rect.width));
    },
    [clampRatio, onChangeRatio],
  );

  useEffect(() => {
    if (!dragging) return;
    const onMove = (event: PointerEvent) => {
      applyFromClientX(event.clientX);
    };
    const onUp = () => setDragging(false);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [dragging, applyFromClientX]);

  const percent = Math.round(ratio * 100);
  const separatorLabel = pick(locale, 'Разделитель панелей', 'Pane divider');

  return (
    <div
      className={'d-split' + (dragging ? ' is-dragging' : '')}
      ref={containerRef}
      data-desktop="split"
      data-active-pane={activePane}
      style={{ ['--d-split-a' as string]: `${percent}%` }}
    >
      <section
        className={'d-pane' + (activePane === 'p1' ? ' is-active' : '')}
        data-pane="p1"
        id="d-pane-p1"
        aria-label={pick(locale, 'Основная панель', 'Primary pane')}
        tabIndex={-1}
        onPointerDownCapture={() => {
          if (activePane !== 'p1') onActivatePane('p1');
        }}
      >
        <div className="d-pane-body" id="d-pane-body-p1">
          {primary}
        </div>
      </section>
      <div
        className="d-split-divider"
        role="separator"
        aria-orientation="vertical"
        aria-label={separatorLabel}
        aria-valuemin={Math.round(minRatio * 100)}
        aria-valuemax={Math.round(maxRatio * 100)}
        aria-valuenow={percent}
        tabIndex={0}
        onPointerDown={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDoubleClick={() => {
          if (onResetRatio) onResetRatio();
          else onChangeRatio(0.5);
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowLeft') {
            event.preventDefault();
            onChangeRatio(clampRatio(ratio - KEYBOARD_STEP));
          } else if (event.key === 'ArrowRight') {
            event.preventDefault();
            onChangeRatio(clampRatio(ratio + KEYBOARD_STEP));
          } else if (event.key === 'Home') {
            event.preventDefault();
            onChangeRatio(minRatio);
          } else if (event.key === 'End') {
            event.preventDefault();
            onChangeRatio(maxRatio);
          } else if (event.key === 'Enter') {
            event.preventDefault();
            onChangeRatio(0.5);
          }
        }}
      />
      <section
        className={'d-pane' + (activePane === 'p2' ? ' is-active' : '')}
        data-pane="p2"
        id="d-pane-p2"
        aria-label={pick(locale, 'Дополнительная панель', 'Secondary pane')}
        tabIndex={-1}
        onPointerDownCapture={() => {
          if (activePane !== 'p2') onActivatePane('p2');
        }}
      >
        <div className="d-pane-body" id="d-pane-body-p2">
          {secondary}
        </div>
      </section>
    </div>
  );
};

export default DesktopSplitPane;
