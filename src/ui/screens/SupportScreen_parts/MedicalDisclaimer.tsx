/**
 * MedicalDisclaimer.tsx — единая медицинская рамка для хаба «Расчёты выбора препаратов».
 *
 * Зачем: ни хаб, ни «Расчёт дозы» до этого не содержали ни «не назначение», ни «не для
 * самолечения» (аудит фарма-слоя P0-1/P0-2). Текст не новый — берётся из
 * `AAS_MEDICAL_DISCLAIMER` (`src/data/aas-support-protocols.ts:100-103`), чтобы не
 * разводить две разные формулировки на разных экранах.
 *
 * `compact` — для шапки точечного помощника: одна строка, без полного текста протоколов.
 */
import React from 'react';
import { AAS_MEDICAL_DISCLAIMER } from '../../../data/aas-support-protocols';

const BOX: React.CSSProperties = {
  padding: '8px 10px',
  borderRadius: 10,
  background: 'rgba(245,158,11,0.08)',
  border: '1px solid rgba(245,158,11,0.22)',
  color: 'rgba(255,255,255,0.86)',
  fontSize: 10,
  lineHeight: 1.45,
  textAlign: 'left',
};

export const MedicalDisclaimer: React.FC<{ compact?: boolean }> = ({ compact }) => (
  <div role="note" data-disclaimer="1" style={BOX}>
    <b style={{ color: '#f59e0b' }}>Не назначение.</b>{' '}
    {compact
      ? 'Справочный расчёт, а не медицинская рекомендация. Дозы и поддержку подбирает врач по анализам; при симптомах — к специалисту.'
      : AAS_MEDICAL_DISCLAIMER}
  </div>
);

export default MedicalDisclaimer;
