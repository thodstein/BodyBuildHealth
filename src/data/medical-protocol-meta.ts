/**
 * medical-protocol-meta.ts — единый медицинский формат справочных протоколов/доз (2026-12-23).
 *
 * Правило проекта после ревизии: дозы и схемы НЕ удаляются из справочных материалов,
 * но каждая рекомендация/позиция должна иметь медицинское обрамление:
 *  - показание/условие;
 *  - статус: Rx — только по назначению врача (или «справочно, не назначение»);
 *  - противопоказания и мониторинг (если в реестре нет данных — честно «индивидуально, определяет врач»);
 *  - доказательность/источник (если нет — «нет данных / источник не указан»);
 *  - дисклеймер «не назначение; самолечение опасно».
 *
 * Здесь только чистые форматтеры/heuristics — без новых медицинских чисел и без выдуманных фактов.
 */

export const MEDICAL_DISCLAIMER_RU =
  'Справочная информация, не медицинская рекомендация и не назначение. Дозы, схемы и длительность — только по назначению врача после осмотра, оценки противопоказаний и анализов; самолечение опасно для жизни.';

export const MEDICAL_NOT_PRESCRIPTION_SHORT = 'Справочно, не назначение; дозу/схему определяет врач.';
export const MEDICAL_NO_DATA = 'нет данных в реестре приложения';
export const MEDICAL_SOURCE_NONE = 'источник/доказательность не указаны в реестре приложения';
export const MEDICAL_INDIVIDUAL = 'индивидуально, определяет врач';

export interface MedicalFrame {
  /** Показание/условие (например, риск-профиль или лабораторный триггер). */
  indication?: string;
  /** true — рецептурный/врачебный статус; false — справочная/безрецептурная поддержка. */
  rx?: boolean | null;
  contraindications?: string;
  monitoring?: string;
  evidence?: string;
  source?: string;
  disclaimer?: string;
}

/** Названия/классы, для которых в приложении действует статус «только по назначению врача». */
const RX_TERMS =
  /аспирин|ацетилсалицил|ХГЧ|hcg|хорионическ|анастрозол|кломид|кломифен|тамоксифен|каберголин|финастерид|статин|аторвастатин|розувастатин|симвастатин|метформин|УДХК|урсосан|антикоагулянт|гепатопротектор|антидепрессант|фенибут|НПВС|телмисартан|небиволол|амлодипин|эзетимиб|пентоксифиллин|икозапент|инсулин|тироксин|BPC-157|кровопускание|флеботомия/i;

export function isRxProtocolText(text: string | null | undefined): boolean {
  return RX_TERMS.test(String(text || ''));
}

export function medicalStatusLabel(rx?: boolean | null): string {
  return rx
    ? 'Rx — только по назначению врача (доза/схема — справочно, не назначение)'
    : 'Справочно, не назначение (согласуйте с врачом)';
}

/** Текстовый блок медицинского обрамления (для карточек/рекомендаций/печати). */
export function formatMedicalFrame(f: MedicalFrame = {}): string {
  const parts = [
    `Показание: ${f.indication?.trim() || 'уточняется врачом'}`,
    `Статус: ${medicalStatusLabel(f.rx)}`,
    `Противопоказания: ${f.contraindications?.trim() || MEDICAL_INDIVIDUAL}`,
    `Мониторинг: ${f.monitoring?.trim() || MEDICAL_INDIVIDUAL}`,
    `Доказательность: ${f.evidence?.trim() || MEDICAL_NO_DATA}`,
    `Источник: ${f.source?.trim() || MEDICAL_SOURCE_NONE}`,
    `Дисклеймер: ${f.disclaimer?.trim() || MEDICAL_DISCLAIMER_RU}`,
  ];
  return `${parts.join('. ')}.`;
}

/** Ядро рекомендации/схемы + медицинское обрамление (доза/схема в core не удаляется). */
export function appendMedicalFrame(core: string, f: MedicalFrame = {}): string {
  return `${String(core || '').trim()} — ${formatMedicalFrame(f)}`;
}

/** Короткая подпись для UI-строки протокола/плана: Rx-бейдж + «не назначение». */
export function medicalRowNote(x: {
  name?: string;
  note?: string;
  rx?: boolean | null;
  evidence?: string;
  source?: string;
}): string {
  const rx = x.rx == null ? isRxProtocolText(`${x.name || ''} ${x.note || ''}`) : !!x.rx;
  const evidence = String(x.evidence || '').trim();
  const source = String(x.source || '').trim();
  const tail =
    evidence || source ? ` Доказательность/источник: ${[evidence, source].filter(Boolean).join(' · ')}.` : '';
  return `${
    rx ? '💊 Rx — только по назначению врача.' : 'Справочно, не назначение.'
  } Дозу/схему, противопоказания и мониторинг определяет врач.${tail}`;
}
