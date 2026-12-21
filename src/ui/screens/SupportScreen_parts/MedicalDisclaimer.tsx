/**
 * MedicalDisclaimer.tsx — единая медицинская рамка для хаба «Расчёты выбора препаратов».
 *
 * Зачем: ни хаб, ни «Расчёт дозы» до этого не содержали ни «не назначение», ни «не для
 * самолечения» (аудит фарма-слоя P0-1/P0-2). Текст не новый — берётся из
 * `AAS_MEDICAL_DISCLAIMER` (`src/data/aas-support-protocols.ts:100-103`), чтобы не
 * разводить две разные формулировки на разных экранах.
 *
 * `compact` — для шапки точечного помощника: одна строка, без полного текста протоколов.
 * H9: EN-версия дисклеймера — точный перевод тех же формулировок (RU остаётся дефолтом).
 */
import React from 'react';
import { AAS_MEDICAL_DISCLAIMER } from '../../../data/aas-support-protocols';
import { useCalcT } from '../support-calc-i18n';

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

const EN_FULL =
  'This is harm-reduction reference information, not a medical prescription. ' +
  'PCT protocols, doses and support are selected by a doctor based on lab tests. ' +
  'If symptoms occur, consult a specialist. Do not use for self-treatment.';

export const MedicalDisclaimer: React.FC<{ compact?: boolean }> = ({ compact }) => {
  const { t, locale } = useCalcT();
  const fullText = locale === 'en' ? EN_FULL : AAS_MEDICAL_DISCLAIMER;
  const compactText =
    locale === 'en'
      ? t(
          'Справочный расчёт, а не медицинская рекомендация. Дозы и поддержку подбирает врач по анализам; при симптомах — к специалисту.',
        )
      : 'Справочный расчёт, а не медицинская рекомендация. Дозы и поддержку подбирает врач по анализам; при симптомах — к специалисту.';
  return (
    <div role="note" data-disclaimer="1" style={BOX}>
      <b style={{ color: '#f59e0b' }}>{t('Не назначение.')}</b> {compact ? compactText : fullText}
    </div>
  );
};

export default MedicalDisclaimer;
