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
  // ── Метаболика Pro — 16 режимов (R-08): формулы дословно из metabolic-hub.engine.ts ──
  metabolic_maintenance: {
    id: 'metabolic_maintenance',
    title: 'Поиск нормы — как считается',
    formula:
      'TDEE = средний приём ккал − тренд веса (кг/нед) × плотность / 7 − AT × 0.3; плотность Hall: p × 9400 + (1 − p) × 1800, где p = clamp(0.2 + (%жира − 8) × 0.015, 0.15, 0.85); тренд — регрессия по последним ≤14 взвешиваниям (нужно ≥7 записей и ≥3 дней); AT (Trexler): при тренде < −0.2 кг/нед = min(250, AT_дефицит + 0.5 × потеря_кг × 15), AT_дефицит = clamp(нед × 8, 0, 120) при дефиците >300 ккал и ≥2 нед; уверенность: R² >0.6 и окно ≥14 д → high, R² >0.35 и ≥10 д → medium; без среднего приёма ккал TDEE не считается',
    source:
      'metabolic-hub.engine.ts, calcMaintenanceFinder; Hall 2011 (Lancet, плотность p × 9400 + (1 − p) × 1800); Trexler 2014 (AT); Westerterp DLW ±12%',
    limitations:
      'Ориентир, не диагноз: TDEE по тренду веса шумит от воды и гликогена; нужно ≥7 взвешиваний и факт еды из дневника, окно <14 дней помечается как шумное. Формула — оценка; при плато и эндокринных проблемах — к врачу.',
  },
  metabolic_steps: {
    id: 'metabolic_steps',
    title: 'Шаги — как считается',
    formula:
      'TDEE = BMR (Cunningham/Katch-McArdle при известном % жира; иначе Ten Haaf/Owen/Livingston/Mifflin по BMI и возрасту) × PAL + беременность/лактация; PAL = база (профессия FAO 1.40/1.55/1.75 или бытовая 1.40–1.95) + тренировки (0.04 × дни/нед, кап 0.24; или MET-часы, или тоннаж × 0.018) + кардио (мин/нед ÷ 60 × 0.03, кап 0.15) + шаги (7500 → +0.02, 10000 → +0.04, 15000 → +0.06) + fidget ±, clamp 1.25–2.4; DLW ±12% (Westerterp); шаги до цели: ккал/шаг = clamp(0.04 × вес/70 × (0.415 × рост, м)/0.73, 0.025, 0.07), шаги = clamp((TDEE − BMR×1.2) / ккал/шаг, 3000, 22000), при сушке +20% дефицита (кап 180 ккал) и при массе ×0.9; цель: сушка −18% (clamp 400–750 ккал), масса +10% (clamp 250–450 ккал); TEF 10% — инфо, уже внутри PAL',
    source:
      'metabolic-hub.engine.ts, calcSteps / getEffectivePal; FAO/WHO PAL 2001; Levine 2002 (NEAT); Westerterp DLW ±12%; Morton/ISSN (белок); Pontzer & Trexler 2026 (оговорка к формуле)',
    limitations:
      'Ориентир, не диагноз: формула зависит от точности входов (рост, вес, % жира, шаги, тренировки, профессия). Расход по формуле может отличаться от реального (Pontzer & Trexler 2026) — сверяйте с трендом веса; ААС-модель EXP не peer-reviewed.',
  },
  metabolic_neat: {
    id: 'metabolic_neat',
    title: 'NEAT — как считается',
    formula:
      'NEAT (ккал/сут) = база профессии (FAO: (PAL профессии − 1.4) × 1800, для «auto»/без профессии 120) + стоя × 40 (Levine) + fidget (+90 при высоком, −40 при низком, 0 при среднем) + ходьба = шаги × 0.04 × (вес/70); итог не ниже 80 ккал',
    source: 'metabolic-hub.engine.ts, calcNEATPro / calcNEAT; Levine 1999/2002; FAO/WHO PAL 2001',
    limitations:
      'Ориентир, не диагноз: NEAT сильно индивидуален (±200–500 ккал/сут); оценка по профессии, часам стоя и шагам — приближение, а не измерение.',
  },
  metabolic_at: {
    id: 'metabolic_at',
    title: 'AT — как считается',
    formula:
      'Адаптивный термогенез (Trexler 2014): AT = min(250, AT_дефицит + 0.5 × потеря_кг × 15), где AT_дефицит = clamp(нед_в_дефиците × 8, 0, 120) при дефиците >300 ккал и ≥2 нед; полоса AT 5–15% TDEE: low = 5% TDEE, high = 15% TDEE, оценка mid = max(AT, середина полосы 10% TDEE) с капом на high (флаг aboveBand, если AT выше полосы); persistent = 0.6 × mid при ≥12 нед (Fothergill 2016); reverse-diet (MATADOR Byrne 2017): шаг +150 ккал/нед при тренде < −0.3 кг/нед, +60 при > +0.2, иначе +100 ккал/нед до цели (≤12 нед)',
    source:
      'metabolic-hub.engine.ts, calcAdaptiveThermogenesis / calcATRange / calcReverseDietAuto; Trexler 2014; Byrne MATADOR 2017; Fothergill 2016; Rosenbaum 2010',
    limitations:
      'Ориентир, не диагноз: без недель в дефиците или потерянных кг адаптация не оценивается («нет данных»); AT — популяционная оценка, не измерение RMR. Reverse-diet — не назначение; при плато и симптомах — к врачу.',
  },
  metabolic_break: {
    id: 'metabolic_break',
    title: 'Diet break — как считается',
    formula:
      'Календарь: каждые 6 нед дефицита → 2 нед maintenance (всего = недели дефицита + брейки × 2; после последнего блока брейк не ставится); брейков = floor((нед − 1) / 6); refeed: ≥6 нед дефицита подряд при жире <15% (♂) / <24% (♀) ИЛИ EA <30 ккал/кг FFM → +25% углеводов 1×/нед (Trexler/Helms); carb load (Breno Melo): 1–3 дня × 6–12 г/кг (3 дня 10, 2 дня 8, 1 день 6); Na-загрузка 0–10 г/сут × 1–3 дня',
    source:
      'metabolic-hub.engine.ts, buildDietBreakPlan / countDietBreaks / calcRefeedNeed / calcCarbLoading / calcSodiumLoading; Trexler/Helms; Byrne MATADOR 2017/2018; Breno Melo (carb loading)',
    limitations:
      'Ориентир, не назначение: календарь брейков и пороги refeed — практические эвристики, не медицинская норма; при неизвестных неделях дефицита или % жира refeed честно «нет данных». Загрузка углеводами/натрием — только пиковая неделя, не повседневное питание; при гипертонии Na-загрузка не >6 г/сут и только с контролем врача.',
  },
  metabolic_water: {
    id: 'metabolic_water',
    title: 'Вода — как считается',
    formula:
      'IOM: 35 мл/кг (муж., ≤60 лет) / 33 мл/кг (жен., ≤60 лет) / 30 мл/кг (>60 лет) × вес + пот (недельные часы тренировок × мл/ч пота × 0.85 + кардио-мин × 7) / 7 + климат (жара +600 мл и +8 мл на каждый % влажности >60; холод −150 мл) + стоя × 80 мл/ч + креатин +300 мл (1-я нед загрузки) + беременность/лактация (IOM +300 / +400 / +700 мл); электролиты пота (Baker): Na 900 мг/л ср., Cl ≈ 1.5 × Na, K 180 мг/л, Mg 12 мг/л; ААС (EXP): ×(1 + 0.12 × min(1, 0.4 + 0.6 × доза/800))',
    source:
      'metabolic-hub.engine.ts, calcWater; IOM 2004 (35/33/30 мл/кг), EFSA 2010; Baker 2017 (пот и электролиты); AAS — experimental',
    limitations:
      'Ориентир, не диагноз и не назначение: формула зависит от точности входов (вес, пот, климат, часы тренировок). ААС-надбавка к воде экспериментальная (EXP) и не peer-reviewed; при болезнях почек или сердца объём жидкости согласуйте с врачом.',
  },
  metabolic_fat: {
    id: 'metabolic_fat',
    title: 'Жир — как считается',
    formula:
      'Navy (Hodgdon): ♂ 86.01 × log10(талия − шея) − 70.041 × log10(рост) + 36.76; ♀ 163.205 × log10(талия + бёдра − шея) − 97.684 × log10(рост) − 78.387 (обхваты в дюймах); JP3 (Jackson-Pollock, 3 складки, Siri): 495 / density − 450; Durnin-Womersley (4 складки, Siri); BIA Kyle 2004: FFM = −4.104 + 0.518 × рост²/R + 0.231 × вес + 4.229 × пол; Deurenberg fallback: 1.2 × BMI + 0.23 × возраст − 10.8 × пол − 5.4; приоритет: ручной/пресет (authoritative) → JP3/Durnin/BIA → Navy → ручной → Deurenberg; FFMI = FFM / рост(м)², норм. FFMI + 6.1 × (1.8 − рост); натуральный лимит 26.2 (Helms 2023)',
    source:
      'metabolic-hub.engine.ts, calcBodyFat; US Navy/Hodgdon; Jackson-Pollock 1978/1980; Durnin-Womersley 1974; Kyle BIA 2004; Deurenberg 1991; Helms 2023 (FFMI 26.2)',
    limitations:
      'Оценка с погрешностью (JP3 ±3%, Navy ±3.5%, BIA ±3.5% Kyle, Deurenberg ±4–8% и завышает при BMI >27) — не диагноз и не замена DEXA. Вода и еда меняют обхваты; для трека — одни условия и 3 замера/утро. FFMI — ориентир, не норма.',
  },
  metabolic_sweat: {
    id: 'metabolic_sweat',
    title: 'Пот — как считается',
    formula:
      'Измеренный пот (Baker): rate = (вес до − вес после + выпито, л) / часы, л/ч (валидно 0.1–3.5 л/ч, потеря −1…5 кг); оценка ACSM ±30%: база (легко 0.7 / средне 1.0 / тяжело 1.4) × среда (прохладно 0.75 / умеренно 1.0 / жара 1.5 / жара+влажность 1.9) × clamp(вес/70, 0.75, 1.35) × акклиматизация 1.15, clamp 0.4–2.4 л/ч; электролиты (Baker): Na = л × мг/л (при акклиматизации ×0.6), Cl ≈ 1.5 × Na, K 180 мг/л, Mg 12 мг/л; план: pre = clamp(6 мл/кг, 300–600 мл), during = clamp(75% потерь, 300–1200 мл/ч), post = 150% потерь − during × часы; риск гипонатриемии: ≥4 ч и during ≥900 мл/ч и Na <600 мг/л; BHI-рейтинг напитков (Maughan 2016)',
    source:
      'metabolic-hub.engine.ts, calcSweatTestV2; core/metabolic-constants.ts, calcSweatRate / calcSweatElectrolytes / buildHydrationPlan; core/activity-catalog.ts, estimateSweatRatePopulation / rankBeveragesV2; Baker 2017; ACSM; Hew-Butler 2015; Periard (акклиматизация); Maughan 2016 (BHI)',
    limitations:
      'Ориентир, не диагноз: без взвешивания до/после оценка ±30%; электролиты — средние (Na пота 200–2000 мг/л зависит от человека); план гидратации — не медицинская норма, при болезнях сердца/почек и риске гипонатриемии — врач.',
  },
  metabolic_hematology: {
    id: 'metabolic_hematology',
    title: 'Кровь — как считается',
    formula:
      'HCT (%): шкала ESC/ASA — ♂ эритроцитоз >51, блок/флеботомия >54, критично >58; ♀ >48 / >52 / >56; зона внимания — за 4 п.п. до верхней нормы (♂ 48, ♀ 44); вода: цель = max(вес × 35 мл + добавка 300/500/750 мл по зоне, вес × 35/40/42 мл/кг); железо: выше эритроцитоза — ZERO, зона внимания — кап ≤15 мг, норма 15–18 мг (ферритин <30 — дефицит, но приоритет HCT); донация 300–450 мл (k 0.30 / 0.45); HGB оценка = HCT × 3.4, если нет анализа; вязкость: HCT > эритроцитоз при воде <1.8 л или HCT > блок − 1; nutritionMult 1.0–1.25',
    source:
      'metabolic-hub.engine.ts, calcHematology; HCT_STEPS / HCT_CORRECTION_MARGIN (lab-norms.engine.ts); ESC 2023 (эритроцитоз), ASA (флеботомия >54%); Baker (вода)',
    limitations:
      'Не диагноз и не назначение: пороги — ориентир для самонаблюдения, интерпретация врача. Без HCT шкала слепая («нет данных»); при HCT выше порога блока, симптомах гипервязкости или на ААС — врач/гематолог, назначения самостоятельно не отменяйте.',
  },
  metabolic_kbju: {
    id: 'metabolic_kbju',
    title: 'КБЖУ — как считается',
    formula:
      'TDEE = BMR × PAL (+ лютеин +150–320 ккал в лютеиновой фазе; +340/+452/+500 ккал беременность/лактация IOM); цель: сушка −18% (clamp 400–750 ккал), масса +10% (clamp 250–450), поддержание/здоровье 0; белок: сушка 2.8/2.6/2.4 г/кг по % жира (<12/<18/≥18) + 0.15 при тренировках ≥5/нед, масса 2.0 (+0.1 при ≥5), здоровье 1.8, поддержание 2.1, +0.15 при возрасте >45, × clamp(0.95/DIAAS, 1, 1.3), ААС +0.2–0.5 (EXP); кап 3.1 г/кг LBM (3.4 на ААС); жир: сушка 0.8 г/кг (♀ 0.85), иначе 0.9 (♀ 0.95), минимум 50 г (♀ 45); углеводы = остаток (≥80 г), потолок 7 г/кг (8 при ≥6 тренировок и кардио >120 мин; ААС 8/9); balanceCarbsAndFat: недобор закрывается жиром до 1.5 г/кг (мин 0.7/0.8), остаток — gapKcal; TEF = P×4×0.25 + C×4×0.07 + F×9×0.03 + алкоголь×7.1×0.15 (инфо, в PAL уже); клетчатка 14 г/1000 ккал',
    source:
      'metabolic-hub.engine.ts, calcKBJU / balanceCarbsAndFat; Helms/ISSN 2014/2017; Morton 2018 (кап 3.1 г/кг LBM); Westerterp TEF 2004; FAO DIAAS 2013; Benton 2021 (лютеин)',
    limitations:
      'Ориентир, не назначение: зависит от точности входов (% жира, активности, цели). При болезнях почек, беременности, диабете и на ААС цели согласуйте с врачом; ААС-поправки EXP (не peer-reviewed).',
  },
  metabolic_protein: {
    id: 'metabolic_protein',
    title: 'Белок — как считается',
    formula:
      'Порция = всего белка / число приёмов; лейцин на приём = порция × leucPerG источника DIAAS (whey 0.11, молоко 0.10, яйцо 0.09, мясо/рыба 0.08, соя 0.08, горох/рис 0.07, пшеница 0.06); порог MPS = 2.5 г лейцина (Morton 2018); потолок 0.55 г/кг на приём (0.60 при возрасте ≥60) — выше «waste» (Schoenfeld/Aragon); ориентир Morton 0.40 г/кг/приём × 4 ≈ 32 г на 80 кг; pre-sleep 35 г (40 г при весе ≥90 кг) казеина +0.22 кг LBM (Res 2012); DIAAS FAO 2013',
    source:
      'metabolic-hub.engine.ts, calcProteinTimingPro (и calcProteinTiming); Morton 2018; Schoenfeld/Aragon 2018; Res 2012; FAO DIAAS 2013; Helms/ISSN 2014',
    limitations:
      'Ориентир, не назначение: пороги лейцина и порции — литературные ориентиры для здоровых тренирующихся; при ХБП/заболеваниях почек кап белка определяет врач (см. «Белок и почки»). DIAAS-таблица усреднённая, реальная переваримость зависит от рациона.',
  },
  metabolic_alcohol: {
    id: 'metabolic_alcohol',
    title: 'Алко — как считается',
    formula:
      'Этанол: ккал = г × 7.1 (Atwater); TEF = 15% ккал (Suter 1992, диапазон 10–22%); блок окисления жира (иллюстрация): 0 г → 0%, >0 → 22%, >30 г → 45%, >60 г → 73% (~3 ч), точная оценка ≈ г × 1.2% (clamp 0–80); эквивалент шагов = ккал / 0.04 / (вес/70); доза clamp 0–300 г/сут; хроника: units/нед = г × дни/8 (UK unit 8 г), порог UK CMO 14 units/нед',
    source:
      'metabolic-hub.engine.ts, calcAlcohol / calcAlcoholChronic; Atwater 7.1 ккал/г; Suter 1992 (TEF 15%, блок жира); UK CMO 2016 (14 units/нед)',
    limitations:
      'Ориентир, не диагноз: калории спирта — приём сверх плана (в дневную цель КБЖУ не входят, в TEF учтён только расход ~15%); блок окисления жира — иллюстрация Suter 1992, не точная физиология. Без указанных дней хроника не считается; при зависимости или болезни печени — врач.',
  },
  metabolic_ea: {
    id: 'metabolic_ea',
    title: 'EA — как считается',
    formula:
      'EA = (приём ккал − EEE net) / FFM, ккал/кг FFM/сут; EEE net = gross × 0.85 (Loucks); приём = среднее дневника за 7 дней или цель КБЖУ; EEE недельный = тоннаж × 80 ккал/т (если тоннаж >0), иначе тренировки × 380 ккал + кардио × 7 ккал/мин, ÷ 7; FFM = вес × (1 − % жира) или lean из BMR; пороги Mountjoy 2018: LEA <25 (♂) / <30 (♀), целевой диапазон ≥40 (♂) / ≥45 (♀), между — сниженная EA',
    source:
      'metabolic-hub.engine.ts, calcEnergyAvailability / weeklyExerciseEnergy; IOC RED-S 2014 (Loucks), Mountjoy 2018; ACSM (EEE)',
    limitations:
      'Скрининг, не диагноз: EA зависит от точности дневника, EEE и % жира; EEE — оценка (тоннаж × 80 ккал/т или сессии × 380). LEA <25/30 — повод к врачу и проверке DEXA/гормонов; не назначение.',
  },
  metabolic_cortisol: {
    id: 'metabolic_cortisol',
    title: 'Stress — как считается',
    formula:
      'Stress Load Index (0–100) = 50 + (стресс − 5) × 4.5 + (7 − сон) × 5.5 + (3 − качество сна) × 4 + ACWR: max(0, ACWR − 1.15) × 28 или при ACWR <0.75 (0.75 − ACWR) × 10 + кофеин (>300 мг +4, >600 мг +8) + алкоголь (>30 г +5, >60 г +9) + TSH >4.5 (+6) + FT4 <12 (+4) + лютеиновая фаза (+3); clamp 8–96; ААС ×0.86 (EXP); зоны: <38 низкий, 38–62 норма, 63–78 повышен, >78 высокий',
    source:
      'metabolic-hub.engine.ts, calcStressLoad (алиас calcCortisol); эвристика приложения, доказательность E ⚠️; Clow 2004, Wright 2015 (контекст, не формула)',
    limitations:
      'Screening-эвристика, а НЕ кортизол и не диагноз: веса и шкала 0–100 придуманы для ориентира. Для оценки — PSS-10 + PSQI и кортизол слюны 4 точки (Clow 2004); сон −1 ч ассоциирован с ростом кортизола (Wright 2015). ААС-поправка EXP.',
  },
  metabolic_thyroid: {
    id: 'metabolic_thyroid',
    title: 'Щитовидка — как считается',
    formula:
      'BMR-поправка (Kim 2014): FT4 → mult = clamp(1 + (FT4 − 17) × 0.022, 0.88, 1.18); при TSH >4.5 и FT4 12–22 → min(mult, 0.95); без FT4, но TSH >4.5 → ×0.95; HOMA-IR (Wallace 2004) = (глюкоза ммоль/л × инсулин мкЕд/мл) / 22.5, где глюкоза ммоль = мг/дл / 18.018; зоны: <1.4 оптимально, 1.4–2.5 погранично, ≥2.5 ИР; без инсулина HOMA-IR = null («нет данных»); нелеченый гипотиреоз → BMR ×0.88',
    source:
      'metabolic-hub.engine.ts, calcThyroidImpact / calcHomaIRWrap; Kim 2014 (FT4 ±2.2%/пмоль); Wallace 2004 (HOMA-IR); Endocrine 2024 (нелеченый гипотиреоз −12%)',
    limitations:
      'Не диагноз и не назначение: поправка BMR по FT4/TSH — ориентировочная; HOMA-IR — прокси, требующий глюкозы и инсулина натощак. Интерпретация анализов и лечение — эндокринолог.',
  },
  metabolic_mets: {
    id: 'metabolic_mets',
    title: 'MetS — как считается',
    formula:
      'MetS (ATP III): ≥3 из 5 критериев — талия ≥102 см (♂) / ≥88 (♀), ТГ ≥150 мг/дл, HDL <40 (♂) / <50 (♀), АД ≥130/85, глюкоза ≥100 мг/дл; TyG = ln(ТГ × глюкоза / 2); FIB-4 = (возраст × AST) / (PLT × √ALT); APRI = (AST / AST_ULN / PLT) × 100; QUICKI = 1 / (log10(глюкоза) + log10(инсулин)); TG/HDL ≥3.5 — IR-флаг; LAP = (талия − 65/58) × ТГ ммоль/л, VAI, FMI = жировая масса / рост²; FLI (Bedogni): logit = 0.953 × ln(ТГ) + 0.139 × BMI + 0.718 × ln(GGT) + 0.053 × талия − 15.745',
    source:
      'metabolic-hub.engine.ts, calcMetSWrapper / calcFIB4 / calcAPRI / calcQUICKI / calcTyG / calcFLI; core/metabolic-constants.ts; ATP III; McLaughlin 2003 (TG/HDL); Kahn 2005 (LAP); Bedogni 2006 (FLI)',
    limitations:
      'Скрининг, не диагноз: критерии ATP III и индексы — ориентиры, а не заключение; без лабораторных данных (ТГ, HDL, АД, глюкоза, АСТ/АЛТ/тромбоциты) показатели честно не считаются. Диагноз MetS ставит врач.',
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
