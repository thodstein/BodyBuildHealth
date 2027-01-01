/**
 * health-score-cards.engine.ts — L7 «Скоры и индексы карточками» студии «Здоровье» (HS-1).
 *
 * Карточки-HOMA-IR, FIB-4, eGFR (CKD-EPI 2021), ступени HCT и ИМТ — из уже
 * существующих формул приложения (`labAnalysis.homaIR`, `egfrFromCreatinine`,
 * `HCT_STEPS`), без собственных порогов и без выдуманных чисел: нет данных —
 * карточка «Нет данных».
 */
import type { LabPoint } from '../../core/types';
import type { LabCompositeResult } from '../lab-analysis.engine';
import { egfrFromCreatinine, HCT_STEPS } from '../lab-norms.engine';

export type HealthScoreCardStatus = 'ok' | 'watch' | 'alert' | 'unknown';

export interface HealthScoreCard {
  id: 'homa' | 'fib4' | 'egfr' | 'hct' | 'bmi';
  label: string;
  /** Основное значение (строка — уже отформатировано) или «—». */
  value: string;
  unit?: string;
  hint: string;
  status: HealthScoreCardStatus;
}

export interface HealthScoreCardsInput {
  labs?: LabPoint[];
  labAnalysis?: LabCompositeResult | null;
  age?: number | null;
  sex?: 'male' | 'female' | null;
  weightKg?: number | null;
  heightCm?: number | null;
}

/** Последнее значение маркера по дате (labs_log). */
export function latestLabValue(labs: LabPoint[] | undefined | null, codes: string[]): number | undefined {
  const set = new Set(codes.map((c) => c.toUpperCase()));
  let best: { date: string; value: number } | null = null;
  for (const p of labs || []) {
    const code = String(p?.code || '').toUpperCase();
    if (!set.has(code)) continue;
    const v = Number(p.value);
    if (!Number.isFinite(v)) continue;
    const d = String(p.date || '');
    if (!best || d > best.date) best = { date: d, value: v };
  }
  return best?.value;
}

function fmt(v: number, digits = 1): string {
  return Number.isFinite(v) ? String(Math.round(v * 10 ** digits) / 10 ** digits) : '—';
}

/**
 * Пять карточек: HOMA-IR, FIB-4, eGFR (CKD-EPI), HCT-ступени, ИМТ.
 * Пороги — из существующих контуров (HOMA <2.5 норма; FIB-4 <1.3 / >2.67;
 * eGFR ≥90 / 60–89 / <60; HCT_STEPS; ВОЗ 18.5–24.9 / 25–29.9 / ≥30).
 */
export function buildHealthScoreCards(input: HealthScoreCardsInput): HealthScoreCard[] {
  const cards: HealthScoreCard[] = [];
  const age = Number(input.age);
  const hasAge = Number.isFinite(age) && age >= 14 && age <= 110;
  const sex: 'male' | 'female' = input.sex === 'female' ? 'female' : 'male';

  // 1) HOMA-IR — из разбора анализов (глюкоза+инсулин), если посчитан.
  const homa = input.labAnalysis?.homaIR;
  if (homa != null && Number.isFinite(Number(homa))) {
    const v = Number(homa);
    const status: HealthScoreCardStatus = v < 2.5 ? 'ok' : v < 4 ? 'watch' : 'alert';
    cards.push({
      id: 'homa',
      label: 'HOMA-IR',
      value: fmt(v, 2),
      hint:
        status === 'ok'
          ? 'Норма (<2.5) — чувствительность к инсулину сохранена'
          : status === 'watch'
            ? '2.5–4.0 — инсулинорезистентность вероятна'
            : '≥4.0 — выраженная инсулинорезистентность',
      status,
    });
  } else {
    cards.push({
      id: 'homa',
      label: 'HOMA-IR',
      value: '—',
      hint: 'Нет данных: нужны глюкоза и инсулин',
      status: 'unknown',
    });
  }

  // 2) FIB-4 = (возраст × АСТ) / (тромбоциты × √АЛТ).
  const ast = latestLabValue(input.labs, ['AST', 'ACT']);
  const alt = latestLabValue(input.labs, ['ALT', 'АЛТ']);
  const plt = latestLabValue(input.labs, ['PLT', 'THROMBOCYTES', 'TRBC']);
  if (hasAge && ast != null && alt != null && plt != null && plt > 0 && alt > 0) {
    const fib4 = (age * ast) / (plt * Math.sqrt(alt));
    const status: HealthScoreCardStatus = fib4 < 1.3 ? 'ok' : fib4 <= 2.67 ? 'watch' : 'alert';
    cards.push({
      id: 'fib4',
      label: 'FIB-4',
      value: fmt(fib4, 2),
      hint:
        status === 'ok'
          ? 'Низкий риск фиброза (<1.3)'
          : status === 'watch'
            ? 'Промежуточная зона (1.3–2.67) — наблюдение'
            : 'Высокий риск фиброза (>2.67) — к гепатологу',
      status,
    });
  } else {
    cards.push({
      id: 'fib4',
      label: 'FIB-4',
      value: '—',
      hint: 'Нет данных: нужны возраст, АСТ, АЛТ, тромбоциты',
      status: 'unknown',
    });
  }

  // 3) eGFR (CKD-EPI 2021) — та же функция, что в риск-модели.
  const creat = latestLabValue(input.labs, ['CREATININE', 'CREAT', 'КРЕАТИНИН']);
  const egfr = egfrFromCreatinine(creat, hasAge ? age : undefined, sex);
  if (egfr != null) {
    const status: HealthScoreCardStatus = egfr >= 90 ? 'ok' : egfr >= 60 ? 'watch' : 'alert';
    cards.push({
      id: 'egfr',
      label: 'eGFR (CKD-EPI)',
      value: String(egfr),
      unit: 'мл/мин/1.73м²',
      hint:
        status === 'ok'
          ? 'Фильтрация ≥90 — норма'
          : status === 'watch'
            ? '60–89 — лёгкое снижение, контроль'
            : '<60 — снижение фильтрации, к нефрологу',
      status,
    });
  } else {
    cards.push({
      id: 'egfr',
      label: 'eGFR (CKD-EPI)',
      value: '—',
      hint: 'Нет данных: нужны креатинин (мкмоль/л) и возраст',
      status: 'unknown',
    });
  }

  // 4) HCT-ступени (эритроцитоз → блок → гипервязкость).
  const hct = latestLabValue(input.labs, ['HCT', 'HEMATOCRIT']);
  if (hct != null) {
    const steps = HCT_STEPS[sex];
    const status: HealthScoreCardStatus = hct >= steps[1] ? 'alert' : hct >= steps[0] ? 'watch' : 'ok';
    cards.push({
      id: 'hct',
      label: 'Гематокрит · ступени',
      value: fmt(hct, 1),
      unit: '%',
      hint:
        status === 'ok'
          ? `Ниже эритроцитоза (${steps[0]}%)`
          : status === 'watch'
            ? `Эритроцитоз с ${steps[0]}% · блок с ${steps[1]}%`
            : `Блок с ${steps[1]}% · гипервязкость с ${steps[2]}%`,
      status,
    });
  } else {
    cards.push({
      id: 'hct',
      label: 'Гематокрит · ступени',
      value: '—',
      hint: 'Нет данных: нужен HCT',
      status: 'unknown',
    });
  }

  // 5) ИМТ по весу/росту профиля (ВОЗ).
  const w = Number(input.weightKg);
  const h = Number(input.heightCm);
  if (Number.isFinite(w) && w > 0 && Number.isFinite(h) && h > 0) {
    const bmi = w / Math.pow(h / 100, 2);
    const status: HealthScoreCardStatus = bmi < 18.5 ? 'watch' : bmi < 25 ? 'ok' : bmi < 30 ? 'watch' : 'alert';
    cards.push({
      id: 'bmi',
      label: 'ИМТ',
      value: fmt(bmi, 1),
      unit: 'кг/м²',
      hint:
        status === 'ok'
          ? '18.5–24.9 — норма'
          : bmi < 18.5
            ? '<18.5 — дефицит массы'
            : bmi < 30
              ? '25–29.9 — избыточная масса'
              : '≥30 — ожирение',
      status,
    });
  } else {
    cards.push({
      id: 'bmi',
      label: 'ИМТ',
      value: '—',
      hint: 'Нет данных: вес и рост в профиле',
      status: 'unknown',
    });
  }

  return cards;
}
