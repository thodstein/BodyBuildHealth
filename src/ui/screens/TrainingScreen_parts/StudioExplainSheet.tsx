/** StudioExplainSheet.tsx — «как считается?» для чисел студий (L-P6).
 *
 * Только пояснения к формулам, которые уже есть в движках приложения.
 * Никаких новых порогов: текст формулы/источника/ограничений — статическая
 * библиотека, подстановка значений детерминированная. Внутренний лист
 * (InlineSheet) с role="dialog", закрытие по Escape/кнопке/фону.
 */
import React, { useState } from 'react';
import { InlineSheet, Note } from './StudioKit';
import './TrainingStudio.css';

export interface ExplainFormula {
  id: string;
  title: string;
  formula: string;
  source: string;
  limitations: string;
}

export const EXPLAIN_LIBRARY: Record<string, ExplainFormula> = {
  acwr: {
    id: 'acwr',
    title: 'ACWR — острая / хроническая нагрузка',
    formula:
      'ACWR = EWMA(острая нагрузка, 7 дн) / EWMA(хроническая нагрузка, 28 дн без острой недели) = {acute} / {chronic} = {ratio}',
    source: 'Williams et al. 2017, EWMA uncoupled; training-load.engine.ts',
    limitations:
      'Эвристика мониторинга нагрузки, а не предсказание травмы; решение принимается по совокупности сигналов. Тонкая база (хроническая нагрузка ниже порога) помечается lowBase и не даёт красную зону. Окно 0.8–1.3 в литературе оспорено.',
  },
  readiness: {
    id: 'readiness',
    title: 'Готовность — сон, DOMS, стресс',
    formula:
      'SleepScore = min({sleepHours}, 9) / 8 × 40 + clamp({sleepQuality}, 1, 10) / 10 × 30 + max(0, 20 − 4 × nightAwakenings) + chrono; Recovery = SleepScore × 0.4 + hrvRatio × 100 × 0.3 − {doms} × 2 − {stress} (clamp 0–100; × 0.9 при DOMS > 8)',
    source: 'readiness.engine.ts, calcReadiness',
    limitations:
      'Не диагноз. Показатели, которых нет в чек-ине (HRV, пробуждения, питание), подставляются нейтральными значениями и не участвуют в решении; шкала качества сна в движке 1–10 (в чек-ине 1–5 умножается на 2).',
  },
  e1rm: {
    id: 'e1rm',
    title: 'e1RM — оценка разового максимума',
    formula:
      "Epley: 1RM = {weight} × (1 + {reps} / 30); консенсус — медиана применимых формул (Epley, Brzycki, Lander, Lombardi, Mayhew, O'Conner, Wathen), повторы зажимаются к 1–15",
    source: 'estimate1rm.engine.ts, формулы Epley 1985 и др.',
    limitations:
      'Формулы применимы только на своём диапазоне повторов (1–10 / 1–12 / 1–15); оценка по одному подходу, разброс между формулами показывается отдельно (spread). Это оценка, а не измеренный 1ПМ.',
  },
  dots: {
    id: 'dots',
    title: 'DOTS — очки относительной силы',
    formula: 'DOTS = {total} × 500 / (a × bw⁴ + b × bw³ + c × bw² + d × bw + e), коэффициенты a…e зависят от пола',
    source: 'BVDK 2019; relative-strength.engine.ts',
    limitations:
      'Сравнивает результаты в рамках одной федерации/экипировки; не медицинская норма и не оценка здоровья.',
  },
  wilks: {
    id: 'wilks',
    title: 'Wilks — оригинальный коэффициент 1994',
    formula: 'Wilks = {total} × 500 / полином(bw) 5-й степени (отдельные коэффициенты для М/Ж)',
    source: 'Wilks 1994',
    limitations: 'Оригинальный Wilks 1994 устарел и заменён IPF GL; полином 5-й степени чувствителен к весу тела.',
  },
  ipf_gl: {
    id: 'ipf_gl',
    title: 'IPF GL Points — очки IPF 2020',
    formula:
      'IPF GL = {total} × 100 / (A − B × e^(−C × {bw})), коэффициенты A/B/C — пол, экипировка и вид (троеборье/жим)',
    source: 'IPF GL 2020',
    limitations: 'Официальные коэффициенты IPF 2020 (классика/экипировка); спортивный рейтинг, а не норма здоровья.',
  },
  mev: {
    id: 'mev',
    title: 'MEV / MAV / MRV — объёмные ориентиры',
    formula:
      'MV < MEV ≤ MAV ≤ MRV: {sets} прямых сетов в неделю → статус по таблице (ниже MV, поддержание, оптимально, близко к MRV, превышен MRV); session-MAV гейт — 10 сетов одной мышцы за сессию',
    source: 'Israetel et al., MEV/MAV/MRV; volume-canonical.engine.ts',
    limitations:
      'Практические ориентиры RP/Israetel, а не жёсткая физиология: индивидуальный отклик и восстановление варьируют.',
  },
  micronutrients: {
    id: 'micronutrients',
    title: 'Микронутриенты — средние против ориентиров',
    formula:
      'Среднее по дням, где нутриент записан (пропуски не считаются нулём): avg = Σ(значения) / N дней с данными; статус: ниже нормы, если avg < RDA, выше верхней границы, если avg > UL; ориентиры — NIH ODS / EU NRV 2019 по полу и возрасту',
    source: 'NIH ODS / EU NRV 2019; micronutrient-report.engine.ts',
    limitations:
      'Ориентиры для здоровых взрослых, не индивидуальная норма и не диагноз. Дневник может не содержать микронутриентов блюда — такие дни не учитываются; цели врача приоритетнее.',
  },
  bodymeasure: {
    id: 'bodymeasure',
    title: 'Замеры, Navy %жира и waist-to-height',
    formula:
      'waist-to-height = талия (см) / рост (см); Navy %жира — формула ВМФ США по обхватам (шея, талия, бёдра; пол); FFMI = тощая масса (кг) / рост (м)²; тренд веса — по датам замеров',
    source: 'body-composition.engine.ts; US Navy circumference method; body-composition.engine.ts',
    limitations:
      'Антропометрические оценки имеют погрешность (несколько % жира) и не заменяют DEXA/врача; вода и еда меняют обхваты. FFMI — ориентация, не норма.',
  },
  quality: {
    id: 'quality',
    title: 'Качество программы — 0–100',
    formula:
      'Оценка = сумма баллов за объём по мышцам против MEV/MAV/MRV (Israetel), частоту, баланс push/pull, покрытие паттернов, SFR, ПЕД/лабораторные поправки; V2-скор собирает quality-score-v2, PRO-поправка добавляет паттерны/углы/растяжку',
    source: 'plan-quality.engine.ts, quality-score-v2.engine.ts, volume-canonical.engine.ts',
    limitations:
      'Оценочная эвристика приложения на основе практических ориентиров, а не медицинская норма и не диагноз. Не заменяет индивидуальное восстановление и тренерскую оценку; вход ограничен выбранной программой и настройками.',
  },
  strength_score: {
    id: 'strength_score',
    title: 'Оценка силы — агрегат перцентилей',
    formula:
      'StrengthScore = агрегат перцентилей getStrengthPercentile по движениям (0–100) относительно популяционной таблицы приложения',
    source: 'агрегат перцентилей приложения getStrengthPercentile; orientation, не норма',
    limitations:
      'Ориентир приложения по популяционным таблицам, а не медицинская норма и не диагноз; не заменяет тест 1ПМ.',
  },
  symmetry: {
    id: 'symmetry',
    title: 'Пропорции силы — соотношения движений',
    formula:
      'Squat/Deadlift = {squat}/{deadlift}×100; Bench/Squat = {bench}/{squat}×100; Push/Pull = ({bench}+{overhead})/{deadlift}×100; ориентиры анализа: присед/тяга >85 или <65, жим/присед <55 или >80, push/pull >65',
    source: 'calculateRatios/analyzeRatios; performance-analytics.engine.ts',
    limitations:
      'Коэффициенты — эвристика приложения; пропорции зависят от техники, рычагов и антропометрии, поэтому это повод для проверки, а не диагноз.',
  },
  weekly_review: {
    id: 'weekly_review',
    title: 'Недельный разбор — 7-дневное окно',
    formula:
      'Окно 7 дней: ACWR, готовность, Δ веса, средние ккал/белок и топ прироста силы по e1RM; флаги и подсказки — эвристики приложения',
    source: 'эвристика приложения на 7-дневном окне',
    limitations:
      'Эвристика на коротком окне: корреляция не равна причине, а пропуски в дневнике/чек-инах честно показываются прочерком.',
  },
  protein_cap: {
    id: 'protein_cap',
    title: 'Белок и почки — ориентир по СКФ',
    formula:
      'CKD-EPI 2021 (race-free) → рСКФ; cap белка: известная ХБП или СКФ < 60 → 0.8 г/кг; верх доказательности — 3.2 г/кг; альбуминурия по UACR (KDIGO 2024)',
    source: 'CKD-EPI 2021 / KDIGO 2024; protein-kidney-tolerance.engine.ts',
    limitations:
      'Не диагноз и не назначение: при ХБП или отклонениях лаборатории решение принимает врач. Cap — ориентир приложения, а не терапия.',
  },
  kidney_stage: {
    id: 'kidney_stage',
    title: 'Стадия/сетка KDIGO: как читается',
    formula:
      'Сетка KDIGO 2024 (KDIGO_GRID_META): 6 строк СКФ (G1, G2, G3a, G3b, G4, G5) × 3 столбца альбуминурии (A1, A2, A3) = 18 ячеек; пересечение — категория риска (low / moderate / high / very_high). Активная ячейка «● текущее» — категории СКФ и альбуминурии из результата protein-kidney-tolerance.engine (CKD-EPI 2021 race-free; альбуминурия по UACR/UPCR, KDIGO 2024)',
    source:
      'KDIGO 2024 CKD guideline; kidney-view-model.engine.ts (KDIGO_GRID_META); protein-kidney-tolerance.engine.ts',
    limitations:
      'Не диагноз и не медицинская рекомендация: сетка — ориентир для самонаблюдения, интерпретация врача. Без анализов СКФ/альбуминурии активной ячейки нет. При СКФ <60, стойкой протеинурии, гематурии, мочевине >12 или любых симптомах — врач/нефролог; не отменяйте назначения самостоятельно.',
  },
  supplement_dose: {
    id: 'supplement_dose',
    title: 'Откуда дозы и предупреждения в таймлайне добавок',
    formula:
      'Доза = EVIDENCE_DOSES[id].stdMg (для perKg — stdMg × вес тела, по умолчанию 80 кг, если вес не указан), затем min(доза, capMg); нет записи в EVIDENCE_DOSES → «по инструкции». Кофеин — referenceMg по весу, кап 400 мг/сут (EFSA); суммарный кофеин и гейты безопасности (цинк, витамин C, омега-3, мелатонин, инсулин) считает mix-safety-gates.engine',
    source:
      'mix-evidence-doses.engine.ts (EVIDENCE_DOSES, referenceMg; грейды A/B/C/WADA); mix-safety-gates.engine.ts; supplement-timeline.engine.ts',
    limitations:
      'Не назначение и не медицинская рекомендация: дозы — справочные ориентиры из литературы (ISSN/EFSA/Examine), а не персональный рецепт. Учитывайте инструкции, противопоказания и взаимодействия; при беременности, гипертонии, антикоагулянтах и заболеваниях — к врачу. Для добавок без эталонной дозы таймлайн честно пишет «по инструкции».',
  },
  peri_pre_post: {
    id: 'peri_pre_post',
    title: 'Питание до/после тренировки: откуда граммы и продукты',
    formula:
      'Углеводы/белок до/после — computePeriWorkoutNutrition (nutrition-periworkout.engine.ts); жидкости/натрий — расчётная подсказка движка (sodiumMgPerH), не медицинская норма; подсказки продуктов — peri-suggestions.engine.ts; кофеин — ISSN 2021 (3–6 мг/кг, кап 400 мг — из движка)',
    source:
      'nutrition-periworkout.engine.ts (computePeriWorkoutNutrition: sodiumMgPerH); peri-suggestions.engine.ts; ISSN position stand 2021 (caffeine)',
    limitations:
      'Не медицинская рекомендация и не назначение: граммы — расчётные ориентиры от веса/тоннажа/длительности, а не персональный план; без данных сессии граммы честно не показываются. Инсулин/ГР/ИФР-1 в профиле — не меняйте углеводы по карточке, только с врачом (safetyWarnings движка).',
  },
};

const PLACEHOLDER_RE = /\{([a-zA-Z0-9_]+)\}/g;

/** Подставляет значения в `{name}`-плейсхолдеры формулы. Неизвестная тема → null.
 *  Без values (или если ни один плейсхолдер не заменён) substitution пустая. */
export function explainFormula(
  topic: string,
  values?: Record<string, string | number>,
): { formula: string; substitution: string } | null {
  const entry = EXPLAIN_LIBRARY[topic];
  if (!entry) return null;
  const formula = entry.formula;
  if (!values) return { formula, substitution: '' };
  let replaced = false;
  const substitution = formula.replace(PLACEHOLDER_RE, (match, key: string) => {
    if (!Object.prototype.hasOwnProperty.call(values, key)) return match;
    const value = values[key];
    if (value === undefined || value === null) return match;
    replaced = true;
    return String(value);
  });
  return { formula, substitution: replaced ? substitution : '' };
}

const CODE_BOX: React.CSSProperties = {
  display: 'block',
  margin: '4px 0 12px',
  padding: '10px 12px',
  borderLeft: '2px solid var(--ts-signal)',
  background: 'var(--ts-surface-2)',
  color: 'var(--ts-text)',
  fontSize: 13,
  lineHeight: 1.5,
  whiteSpace: 'pre-wrap',
  overflowWrap: 'anywhere',
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
};

export const ExplainSheet: React.FC<{
  open: boolean;
  onClose: () => void;
  topic: string;
  values?: Record<string, string | number>;
  title?: string;
}> = ({ open, onClose, topic, values, title }) => {
  const entry = EXPLAIN_LIBRARY[topic];
  const explained = explainFormula(topic, values);
  const heading = title || entry?.title || 'Пояснение формулы';

  return (
    <InlineSheet open={open} onClose={onClose} title={heading} closeLabel="Закрыть">
      {!entry || !explained ? (
        <Note>Описание формулы пока не добавлено.</Note>
      ) : (
        <div>
          <p className="tstudio-small tstudio-muted">Формула</p>
          <code style={CODE_BOX}>{explained.formula}</code>
          {explained.substitution ? (
            <>
              <p className="tstudio-small tstudio-muted">Подстановка</p>
              <code style={CODE_BOX}>{explained.substitution}</code>
            </>
          ) : null}
          <div className="tstudio-kv">
            <span className="tstudio-kv-k">Источник</span>
            <span className="tstudio-kv-v">{entry.source}</span>
          </div>
          <p className="tstudio-small tstudio-muted">Ограничения</p>
          <p className="tstudio-small">{entry.limitations}</p>
          <Note>
            Расчёт детерминированный: формула объясняет число в приложении и не является диагнозом или медицинской
            нормой.
          </Note>
        </div>
      )}
    </InlineSheet>
  );
};

export const ExplainButton: React.FC<{
  topic: string;
  label?: string;
  values?: Record<string, string | number>;
}> = ({ topic, label, values }) => {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="tstudio-link" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        {label || 'Как считается?'}
      </button>
      <ExplainSheet open={open} onClose={() => setOpen(false)} topic={topic} values={values} />
    </>
  );
};

export default ExplainSheet;
