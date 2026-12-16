/**
 * strength-sport-evidence.ts — реестр доказательности порогов/рекомендаций ТА и стронга.
 *
 * Каждый тег: источник (PMID из docs/TA-PLANNER-TOP-GAP-ANALYSIS-2026-12.md §9.3),
 * дизайн, уровень и оговорка. Уровни — упрощённая шкала отчёта; пороги приложения
 * (VBT 20%, ACWR, тренд e1RM) помечены как эвристика и не являются автоправкой веса.
 */

import type { StrengthSportEvidenceTag } from './strength-sport.types';

export type { StrengthSportEvidenceTag } from './strength-sport.types';

export const EVIDENCE_LEVEL_RU: Record<StrengthSportEvidenceTag['level'], string> = {
  high: 'высокий',
  moderate: 'средний',
  low: 'низкий',
  very_low: 'очень низкий',
  expert: 'экспертное/правила',
  heuristic: 'эвристика',
};

/** Компактная строка тега: `источник · дизайн · уровень: <RU>` (+ note, если есть). */
export function evidenceTagText(tag: StrengthSportEvidenceTag): string {
  const base = `${tag.source} · ${tag.design} · уровень: ${EVIDENCE_LEVEL_RU[tag.level]}`;
  return tag.note ? `${base} · ${tag.note}` : base;
}

export const EVIDENCE_VBT20: StrengthSportEvidenceTag = {
  source:
    'Pareja-Blanco 2017 (PMID 27038416); VL≤25%→1RM: 2022 SR/MA (PMID 35038063); низкий VL→прыжки/спринт: 36178597',
  design: 'РКИ/SR-MA (resistance training, не соревновательная ТА)',
  level: 'low',
  note: 'порог 20% — эвристика приложения, не норма; не автоправка веса.',
};

export const EVIDENCE_ACWR: StrengthSportEvidenceTag = {
  source: 'Правило приложения (эвристика); сводка нагрузки за 21 д: PMID 33276325 (наблюдательное, элита ТА)',
  design: 'эвристика/наблюдательное',
  level: 'heuristic',
  note: 'нет РКИ в ТА.',
};

export const EVIDENCE_HRV: StrengthSportEvidenceTag = {
  source: 'SR/MA HRV-guided: PMID 34639599; наблюдения: PMID 33383719 (n=12), PMID 21273908 (n=7)',
  design: 'SR/MA (выносливость) + малые наблюдения',
  level: 'low',
  note: 'advisory, не автоправка веса.',
};

export const EVIDENCE_E1RM: StrengthSportEvidenceTag = {
  source:
    'Тренд дневника (эвристика приложения); PMID 41710435 (VBT-прогноз 1RM рывка: ошибка 2.6–4.1 кг, подростки n=14)',
  design: 'эвристика/малое исследование',
  level: 'heuristic',
  note: 'не персональный прогноз.',
};

export const EVIDENCE_TAPER: StrengthSportEvidenceTag = {
  source: 'Опрос ТА (n=146): PMID 35976755; Winwood 2026 SR: PMID 42611173; кейс-серия: PMID 31373973',
  design: 'опрос/SR/серия случаев (РКИ в ТА нет)',
  level: 'low',
  note: 'диапазоны практики, пик не гарантируется.',
};

export const EVIDENCE_WEIGHT_CUT: StrengthSportEvidenceTag = {
  source: 'Опрос ТА: PMID 37729517; малые исследования: PMID 26701827/28475465; IWF TCRR 2025 (взвешивание за 2 ч)',
  design: 'опрос/малые исследования/правила федерации',
  level: 'low',
  note: 'образовательно/предупреждения, не мед. рекомендация.',
};

export const EVIDENCE_POSE: StrengthSportEvidenceTag = {
  source:
    'Валидация видео-позы (Theia3D vs Vicon): PMID 39807293 (4.7–5.7 см, 11.2–13.6°); 2D-трекер штанги: PMID 35089977, 32079484',
  design: 'валидационные малые выборки',
  level: 'low',
  note: 'ориентир/тренд, не диагноз.',
};

export const EVIDENCE_BAR_PATH: StrengthSportEvidenceTag = {
  source:
    'Кинематика рывка ЧМ-2015/PA-2017: PMID 32854406 (единого «идеального» барпаса нет); разные профили; 35089977/32079484',
  design: 'описательное + валидации',
  level: 'low',
  note: 'оценка — ориентир от личного baseline, не «оптимальность».',
};

export const EVIDENCE_OPENER: StrengthSportEvidenceTag = {
  source: 'IWF ЧМ 2011–2023: PMID 39543189; PL-аналогии: PMID 33095691, 33721983, 41160036',
  design: 'описательное/ретроспективные (PL-аналогии)',
  level: 'low',
  note: 'ориентир, не персональный прогноз.',
};
