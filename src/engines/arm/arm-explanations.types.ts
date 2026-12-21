/**
 * arm-explanations.types.ts — типы структурированного слоя объяснений ARM (ARM-R05).
 *
 * Спецификация: docs/ARM-PLANNER-EXPLANATIONS-2026-12-21.md (§2).
 * Чистый модуль типов и констант: без времени, RNG, storage и UI.
 *
 * Уровни: plan → mesocycle → week → session → exercise (+ field/term для полей и глоссария).
 * Все тексты — русские; доменные латинские аббревиатуры объясняются через глоссарий.
 */

/** Уровень доказательности утверждения (честная маркировка, не вероятность эффекта). */
export type ArmEvidenceLevel =
  | 'official_rules' // WAF/AUSA/IronMind — официальные правила (снимок в arm-rulebook.ts)
  | 'evidence_sr_ma' // систематический обзор / мета-анализ
  | 'evidence_rct' // рандомизированное контролируемое исследование
  | 'evidence_observational' // наблюдательное / поперечное / серия случаев
  | 'practice' // практика тренеров/вендоров/каталога
  | 'heuristic' // внутренняя эвристика/правило проекта (честно помечено)
  | 'project_method'; // авторская методика проекта (структура плана/программы)

export type ArmExplanationScope = 'plan' | 'mesocycle' | 'week' | 'session' | 'exercise' | 'field' | 'term';

export type ArmExplanationVisibility = 'all' | 'standard_pro' | 'pro';

export type ArmExplanationConfidence = 'high' | 'medium' | 'low';

export type ArmExplanationGeneratedBy = 'engine' | 'catalog' | 'handbook';

/** Ссылка на источник; PMID/DOI/URL — только из уже существующих модулей репозитория. */
export interface ArmSourceRef {
  /** Короткая подпись (автор/год, модуль или правило). */
  label: string;
  pmid?: string;
  doi?: string;
  url?: string;
  /** Дата проверки URL/официальной страницы (если известна). */
  checkedAt?: string;
  /** Пояснение: «обзор», «официальные правила 2026», «практика» и т.п. */
  note?: string;
}

/** Как выполнять/дозировать: краткие ответы по осям нагрузки. */
export interface ArmExplanationHow {
  load?: string;
  sets?: string;
  reps?: string;
  rir?: string;
  rest?: string;
  tempo?: string;
  hold?: string;
}

export interface ArmExplanationSubstitution {
  when: string;
  to: string[];
  note?: string;
}

export interface ArmExplanation {
  /** Детерминированный id: `scope:refId:ruleId`. */
  id: string;
  scope: ArmExplanationScope;
  /** exerciseId-инстанс, sessionKey, weekIndex, fieldPath, termId. */
  refId?: string;
  title: string;
  /** 1–2 строки для Fast/Standard. */
  summary: string;
  /** Развёрнутое объяснение (Standard/PRO). */
  body?: string;
  bullets?: string[];
  /** Точечно: почему именно в этом плане/неделе/дне. */
  whyHere?: string[];
  how?: ArmExplanationHow;
  progression?: string;
  substitutions?: ArmExplanationSubstitution[];
  risks?: string[];
  mistakes?: string[];
  cues?: string[];
  /** termId из arm-glossary.ts. */
  glossaryRefs?: string[];
  /** Какие входы повлияли (например, 'level', 'goal', 'painMonitor'). */
  inputRefs?: string[];
  /** id правила движка (для аудита). */
  ruleId?: string;
  /** Результат safety/override-правил, если применимо. */
  appliedRuleIds?: string[];
  evidence: ArmEvidenceLevel;
  sources?: ArmSourceRef[];
  /** Уверенность в формулировке (не вероятность эффекта). */
  confidence?: ArmExplanationConfidence;
  visibility: ArmExplanationVisibility;
  generatedBy: ArmExplanationGeneratedBy;
  /** Версия схемы/контента объяснения. */
  version: string;
}

/** Версия схемы объяснений (детерминированная строка, без дат/времени). */
export const ARM_EXPLANATION_VERSION = '1.0';

/** Опции генерации объяснений (обратно совместимы). */
export interface ArmExplanationOptions {
  version?: string;
  includeExercises?: boolean;
  mode?: string;
  detailLevel?: string;
}

/** Объяснение поля ввода (scope: 'field') — помогает UI показать «?» у поля. */
export interface ArmFieldExplanationSpec {
  fieldPath: string;
  title: string;
  summary: string;
  body: string;
  bullets: string[];
  whyHere: string[];
  progression?: string;
  risks?: string[];
  mistakes?: string[];
  cues?: string[];
  glossaryRefs: string[];
  inputRefs: string[];
  ruleId: string;
  evidence: ArmEvidenceLevel;
  confidence: ArmExplanationConfidence;
  visibility: ArmExplanationVisibility;
  sources: ArmSourceRef[];
}
