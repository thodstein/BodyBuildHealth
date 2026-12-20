/**
 * ManualBbProToolsCard.tsx — контейнер PRO-инструментов ручного ББ/hybrid-контура:
 * командировка (TravelWeekCard), коррекции выполнения (ExecutionCorrectionsCard),
 * калибровка весов (BbWeightCalibrationCard).
 *
 * Резолвит недели через `manualBbWeeksOf(program)` (`bb.weeks` / `hybrid.bbWeeks`),
 * а изменения возвращает через `onChange(withManualBbWeeks(program, nextWeeks))` —
 * исходная программа не мутируется. Для не-BB направлений и пустых недель — заглушка.
 * Каждая карточка — сворачиваемая секция (по умолчанию свёрнута), чтобы не раздувать шаг «Недели».
 */
import React from 'react';
import type { UserProgram, UserWeek } from '../../../engines/user-program/user-program.types';
import { manualBbWeeksOf, withManualBbWeeks } from '../../../engines/manual-constructor/manual-bb-shared';
import { TravelWeekCard } from './TravelWeekCard';
import { ExecutionCorrectionsCard } from './ExecutionCorrectionsCard';
import { BbWeightCalibrationCard } from './BbWeightCalibrationCard';
import { ACCENT, CARD, DIM } from './training-ui';

export interface ManualBbProToolsCardProps {
  program: UserProgram;
  onChange: (next: UserProgram) => void;
  showToast?: (msg: string) => void;
}

export const ManualBbProToolsCard: React.FC<ManualBbProToolsCardProps> = ({ program, onChange, showToast }) => {
  const weeks = manualBbWeeksOf(program);
  if (!weeks || weeks.length === 0) {
    return (
      <section
        data-manual-bb-pro-tools=""
        aria-label="PRO-инструменты ББ"
        style={{
          ...CARD,
          padding: 10,
          minWidth: 0,
          maxWidth: '100%',
          boxSizing: 'border-box',
        }}
      >
        <div style={{ fontSize: 12, fontWeight: 800, color: ACCENT }}>🛠 PRO-инструменты ББ</div>
        <div
          style={{
            fontSize: 10.5,
            color: DIM,
            lineHeight: 1.45,
            marginTop: 4,
            overflowWrap: 'anywhere',
          }}
        >
          Сначала создайте недели BB — после этого станут доступны командировка, коррекции выполнения и калибровка
          весов.
        </div>
      </section>
    );
  }

  const level = String(program.meta?.level || 'intermediate');
  const applyWeeks = (nextWeeks: UserWeek[]) => {
    onChange(withManualBbWeeks(program, nextWeeks));
  };

  return (
    <div
      data-manual-bb-pro-tools=""
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 0,
        minWidth: 0,
        maxWidth: '100%',
        boxSizing: 'border-box',
      }}
    >
      <TravelWeekCard weeks={weeks} onChange={applyWeeks} showToast={showToast} level={level} />
      <ExecutionCorrectionsCard weeks={weeks} onChange={applyWeeks} showToast={showToast} />
      <BbWeightCalibrationCard weeks={weeks} onChange={applyWeeks} showToast={showToast} />
    </div>
  );
};

export default ManualBbProToolsCard;
