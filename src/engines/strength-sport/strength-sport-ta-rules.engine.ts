/**
 * strength-sport-ta-rules.engine.ts — справочник правил соревнований ТА (IWF Rules Pro, Волна 7).
 *
 * Только проверенные факты репозитория: выдержки IWF TCRR 2025 из
 * `docs/TA-PLANNER-AUDIT-2026-11.md` §6.9 (проверены 28.11.2026), константы
 * существующих движков (попытки, карточка/таймеры, диски, Sinclair, тейпер,
 * взвешивание, день старта) и docs/TA-SM-PLANNER-PRO-2026-12.md §9д.
 * Robi points / BVDG / официальные рекорды — честно «нет данных» (как в репо).
 * Первоисточник iwf.sport в среде недоступен (403); приложение — образовательный
 * справочник, не официальный документ федерации. Чистый движок, без DOM/storage.
 */

import {
  IWF_ENTRY_TOTAL_MARGIN_KG,
  IWF_MIN_INCREMENT_KG,
  WL_STRATEGY_PCT_LABEL,
  nextAttemptAfterMake,
} from './strength-sport-attempts.engine';
import {
  IWF_CARD_SOURCE,
  IWF_FINAL_CALL_SEC,
  IWF_MAX_WEIGHT_CHANGES,
  IWF_TIME_ALLOWANCE_FOLLOWING_SELF_SEC,
  IWF_TIME_ALLOWANCE_SEC,
  attemptCardLine,
  buildAttemptCardGuide,
} from './strength-sport-ta-card.engine';
import { BAR_FEMALE_KG, BAR_MALE_KG, COLLAR_KG, IWF_PLATES_KG } from './strength-sport-plates.engine';
import { SINCLAIR_2528_MEN, SINCLAIR_2528_WOMEN, SINCLAIR_CURRENT_CYCLE } from './strength-sport-ta-progress.engine';
import { TAPER_CESSATION_DAYS, WL_TAPER, taperLengthDaysFor } from './strength-sport-taper.engine';
import { WEIGHT_CUT_DISCLAIMER, getWeighInTypeForDisciplineSS } from './strength-sport-weight-cut.engine';
import { buildMeetDayPlan } from './strength-sport-ta-meet-day.engine';

export type TaRulesSectionId =
  'categories' | 'attempts' | 'timers' | 'weigh_in' | 'scoring' | 'equipment' | 'taper_and_meet' | 'limits';

export interface TaRulesSection {
  id: TaRulesSectionId;
  title: string;
  subtitle: string;
}

export interface TaRuleRow {
  id: string;
  section: TaRulesSectionId;
  sectionTitle: string;
  title: string;
  body: string;
  detail?: string;
  source: string;
  evidence: 'official' | 'repo' | 'no_data' | string;
}

export const TA_RULES_VERSION_NOTE =
  'По выдержкам IWF TCRR 2025 в репозитории (проверены 28.11.2026); первоисточник iwf.sport в среде недоступен; Robi/BVDG/рекорды — нет данных. Приложение — образовательный справочник, не официальный документ федерации.';

/** Подписи evidence для UI/печати (official — правило TCRR из выдержки репо, repo — факт/методика приложения). */
export const TA_RULE_EVIDENCE_LABEL: Record<string, string> = {
  official: 'официальное правило (выдержка репо)',
  repo: 'факт/методика приложения (репо)',
  no_data: 'нет данных',
};

export function taRuleEvidenceLabel(evidence: string): string {
  return TA_RULE_EVIDENCE_LABEL[evidence] || String(evidence || '');
}

export const TA_RULES_SECTIONS: TaRulesSection[] = [
  {
    id: 'categories',
    title: 'Весовые категории',
    subtitle: 'сеньоры с 01.08.2026 · youth 13–17 · LA28 · Masters',
  },
  {
    id: 'attempts',
    title: 'Попытки и заявки',
    subtitle: `3 + 3 · шаг ${IWF_MIN_INCREMENT_KG} кг · +${IWF_MIN_INCREMENT_KG} кг после успеха · 20-кг правило`,
  },
  {
    id: 'timers',
    title: 'Таймеры и карточка попытки',
    subtitle: `${IWF_TIME_ALLOWANCE_SEC}/${IWF_TIME_ALLOWANCE_FOLLOWING_SELF_SEC} с · последний вызов ${IWF_FINAL_CALL_SEC} с · ${IWF_MAX_WEIGHT_CHANGES} изменения`,
  },
  {
    id: 'weigh_in',
    title: 'Взвешивание и весогонка',
    subtitle: 'за 2 ч, окно 1 ч · образовательно, не медицинская рекомендация',
  },
  {
    id: 'scoring',
    title: 'Очки и рейтинги',
    subtitle: 'Sinclair 2025–2028 · GAMX · Q-Points/Q-Masters · Robi/BVDG — нет данных',
  },
  {
    id: 'equipment',
    title: 'Оборудование и диски',
    subtitle: `гриф ${BAR_MALE_KG}/${BAR_FEMALE_KG} кг · замки 2×${COLLAR_KG} кг · диски ${IWF_PLATES_KG[0]}…${IWF_PLATES_KG[IWF_PLATES_KG.length - 1]} кг`,
  },
  {
    id: 'taper_and_meet',
    title: 'Тейпер и день старта',
    subtitle: 'методика cessation · разминка · перерыв 10 мин',
  },
  {
    id: 'limits',
    title: 'Границы справочника',
    subtitle: 'что не подтверждено в репозитории и чего нет',
  },
];

const WL_WEIGH_IN_MODE = getWeighInTypeForDisciplineSS('weightlifting');
const MEET_DAY_WARMUP_TIMELINE = buildMeetDayPlan({ snatchOpener: 100, cleanJerkOpener: 120 })
  .snatch.map((s) => s.minutesBefore)
  .join(' → ');
const CARD_LINE_DEFAULT = attemptCardLine();
const CARD_LINE_FOLLOWING = attemptCardLine({ followingSelf: true });
const FOLLOWING_WARNING_SEC = buildAttemptCardGuide({ followingSelf: true, declaredWithin30s: true }).warningSec.join(
  ' и ',
);
const TAPER_MALE_DAYS = taperLengthDaysFor('weightlifting', 'male');
const TAPER_FEMALE_DAYS = taperLengthDaysFor('weightlifting', 'female');

type TaRuleDraft = Omit<TaRuleRow, 'sectionTitle'>;

const RULE_DRAFTS: TaRuleDraft[] = [
  /* ─── categories ─── */
  {
    id: 'cat_senior_men',
    section: 'categories',
    title: 'Сеньоры, мужчины (с 01.08.2026)',
    body: '60 / 65 / 70 / 75 / 85 / 95 / 110 / +110 кг.',
    detail: 'Набор действует с 01.08.2026; прежний набор 01.06.2025–31.07.2026 устарел.',
    source:
      'docs/TA-PLANNER-AUDIT-2026-11.md §6.9 (L193-195); IWF TCRR 2025 §1.2.1-1.2.2; strength-sport-finalize.engine.ts:62-72 (getIWFCategory)',
    evidence: 'official',
  },
  {
    id: 'cat_senior_women',
    section: 'categories',
    title: 'Сеньоры, женщины (с 01.08.2026)',
    body: '49 / 53 / 57 / 61 / 69 / 77 / 86 / +86 кг.',
    detail: 'Набор действует с 01.08.2026; прежний набор 01.06.2025–31.07.2026 устарел.',
    source:
      'docs/TA-PLANNER-AUDIT-2026-11.md §6.9 (L193-195); IWF TCRR 2025 §1.2.1-1.2.2; strength-sport-finalize.engine.ts:62-72 (getIWFCategory)',
    evidence: 'official',
  },
  {
    id: 'cat_old_2025_2026',
    section: 'categories',
    title: 'Устаревший набор 01.06.2025–31.07.2026',
    body: 'М 60/65/71/79/88/94/110; Ж 48/53/58/63/69/77/86. С 01.08.2026 не используется.',
    source: 'docs/TA-PLANNER-AUDIT-2026-11.md §6.9 (L193-195); IWF TCRR 2025 §1.2.1-1.2.2',
    evidence: 'official',
  },
  {
    id: 'cat_youth_13_17',
    section: 'categories',
    title: 'Youth 13–17 лет',
    body: 'Свой набор: М 55/60/65/70/75/85/95/+95; Ж 45/49/53/57/61/69/77/+77.',
    detail: 'Возраст 13–17 определяется в getIWFCategoryForAge; взрослые и юниоры — по обычной шкале getIWFCategory.',
    source:
      'docs/TA-PLANNER-AUDIT-2026-11.md §6.9 (L196-197); strength-sport-finalize.engine.ts:74-86 (getIWFCategoryForAge); IWF TCRR 2025 §1.2.3-1.2.4',
    evidence: 'official',
  },
  {
    id: 'cat_la28',
    section: 'categories',
    title: 'LA28 — 6 категорий на пол',
    body: 'М 65/75/85/95/110/+110; Ж 53/61/69/77/86/+86.',
    detail:
      'Квалификационные условия отбора на LA28 — нет данных в приложении: в проверенных материалах репозитория есть только состав категорий.',
    source: 'docs/TA-PLANNER-AUDIT-2026-11.md §6.9 (L195-196); IWF «Bodyweight categories for LA28», 03.11.2025',
    evidence: 'official',
  },
  {
    id: 'cat_masters',
    section: 'categories',
    title: 'Masters (IWF Masters / IMWA)',
    body: 'IWF Masters с 35 лет, 5-летние группы M35-39 … M90+, W35-39 … W90+; весовые категории — как у сеньоров.',
    detail:
      'IMWA 2025/26 считает Q-Masters, а не «Sinclair × множитель»; возрастные коэффициенты Q-Masters реализованы в калькуляторах приложения (Q-Points × возрастной коэффициент).',
    source:
      'docs/TA-PLANNER-AUDIT-2026-11.md §6.9 (L207-208); strength-sport-ta-masters.engine.ts:4-5, 78-80; IMWA Handbook 2025/26',
    evidence: 'official',
  },

  /* ─── attempts ─── */
  {
    id: 'attempts_3_3',
    section: 'attempts',
    title: '3 + 3 попытки',
    body: 'В рывке — три попытки, в толчке — три попытки; в тотал идут лучшие успешные попытки каждого лифта.',
    source:
      'docs/TA-PLANNER-AUDIT-2026-11.md §6.9 (L202); IWF TCRR 2025 §6.6.2-6.6.5; strength-sport-attempts.engine.ts:1-7; strength-sport-ta-meet-day.engine.ts:384-388 (meetTotalKg)',
    evidence: 'official',
  },
  {
    id: 'attempt_min_increment',
    section: 'attempts',
    title: `Шаг ${IWF_MIN_INCREMENT_KG} кг`,
    body: `Вес штанги кратен ${IWF_MIN_INCREMENT_KG} кг; следующая попытка не может быть легче предыдущей.`,
    detail:
      'Проверка validateAttemptSequence: дробный вес или понижение между попытками даёт предупреждение (без автокоррекции весов).',
    source:
      'strength-sport-attempts.engine.ts:17-18 (IWF_MIN_INCREMENT_KG), 230-245 (validateAttemptSequence); IWF TCRR 2025 §6.6.2-6.6.5',
    evidence: 'official',
  },
  {
    id: 'attempt_after_make',
    section: 'attempts',
    title: `После успешной попытки — +${IWF_MIN_INCREMENT_KG} кг`,
    body: `После удачной попытки следующая попытка автоматически повышается на ${IWF_MIN_INCREMENT_KG} кг (например, 100 → ${nextAttemptAfterMake(100)} кг).`,
    detail: 'После промаха следующая попытка может повторить вес; вес не снижается ниже предыдущей (см. «Шаг 1 кг»).',
    source:
      'strength-sport-attempts.engine.ts:199-202 (nextAttemptAfterMake); IWF TCRR 2025 §6.6.3; docs/TA-PLANNER-AUDIT-2026-11.md §6.9 (L202)',
    evidence: 'official',
  },
  {
    id: 'attempt_20kg_rule',
    section: 'attempts',
    title: `20-кг правило (заявленный тотал −${IWF_ENTRY_TOTAL_MARGIN_KG} кг)`,
    body: `Сумма первых попыток рывка и толчка должна быть ≥ заявленного тотала − ${IWF_ENTRY_TOTAL_MARGIN_KG} кг.`,
    detail: `Проверка в buildWLMeetPlan: если сумма первых попыток < заявленный тотал − ${IWF_ENTRY_TOTAL_MARGIN_KG} кг, план выдаёт предупреждение (entryRuleWarning); веса не правятся автоматически.`,
    source:
      'strength-sport-attempts.engine.ts:19-20 (IWF_ENTRY_TOTAL_MARGIN_KG), 291-301; IWF TCRR 2025 §6.6.5; docs/TA-PLANNER-AUDIT-2026-11.md §6.9 (L205-206)',
    evidence: 'official',
  },
  {
    id: 'attempt_min_bar_weight',
    section: 'attempts',
    title: 'Минимальный вес штанги',
    body: 'Минимальный вес штанги: мужчины — 26 кг, женщины — 21 кг.',
    source: 'docs/TA-PLANNER-AUDIT-2026-11.md §6.9 (L202-203); IWF TCRR 2025',
    evidence: 'official',
  },
  {
    id: 'attempt_total_both_lifts',
    section: 'attempts',
    title: 'Тотал: нужны оба лифта',
    body: 'В тотале нужно ≥1 успешный рывок и ≥1 успешный толчок.',
    source: 'docs/TA-PLANNER-AUDIT-2026-11.md §6.9 (L206); IWF TCRR 2025',
    evidence: 'official',
  },
  {
    id: 'attempt_strategy_repo',
    section: 'attempts',
    title: 'Стратегия 92/97/102 — эвристика приложения, не правило IWF',
    body: `Схемы заявок приложения: консервативная ${WL_STRATEGY_PCT_LABEL.conservative}, сбалансированная ${WL_STRATEGY_PCT_LABEL.balanced}, агрессивная ${WL_STRATEGY_PCT_LABEL.aggressive}. Это методическая эвристика (округление до ${IWF_MIN_INCREMENT_KG} кг), а не правило федерации.`,
    detail:
      'Прыжки между попытками и проверка рискованной третьей выше 105% заявленного максимума — предупреждения приложения (Everett 2016 / validateAttemptSequence), не дисквалификация IWF.',
    source:
      'strength-sport-attempts.engine.ts:11-15 (WL_STRATEGY_PCT), 246-263, 347-362; docs/TA-PLANNER-AUDIT-2026-11.md §6.6 (L171-173)',
    evidence: 'repo',
  },

  /* ─── timers ─── */
  {
    id: 'timer_allowance',
    section: 'timers',
    title: `Время на подход: ${IWF_TIME_ALLOWANCE_SEC / 60} минута (${IWF_TIME_ALLOWANCE_FOLLOWING_SELF_SEC / 60} минуты при двух подходах подряд)`,
    body: `Обычный подход — ${IWF_TIME_ALLOWANCE_SEC} с от вызова до начала попытки; если спортсмен выполняет два подхода подряд — ${IWF_TIME_ALLOWANCE_FOLLOWING_SELF_SEC} с.`,
    detail: `Предупреждающий сигнал — за ${IWF_FINAL_CALL_SEC} с до конца; в 2-минутном подходе сигналы: ${FOLLOWING_WARNING_SEC} с от старта. Строка карточки: ${CARD_LINE_DEFAULT}; два подхода подряд: ${CARD_LINE_FOLLOWING}.`,
    source: `strength-sport-ta-card.engine.ts:22-24, 57-99 (IWF_TIME_ALLOWANCE_SEC, IWF_TIME_ALLOWANCE_FOLLOWING_SELF_SEC, IWF_FINAL_CALL_SEC); ${IWF_CARD_SOURCE}`,
    evidence: 'official',
  },
  {
    id: 'timer_final_call',
    section: 'timers',
    title: `Последний вызов — за ${IWF_FINAL_CALL_SEC} с`,
    body: `Последний вызов объявляется за ${IWF_FINAL_CALL_SEC} с до конца времени подхода.`,
    source: `strength-sport-ta-card.engine.ts:12, 24 (IWF_FINAL_CALL_SEC); IWF TCRR 2025 §6.6.11; ${IWF_CARD_SOURCE}`,
    evidence: 'official',
  },
  {
    id: 'timer_weight_changes',
    section: 'timers',
    title: `${IWF_MAX_WEIGHT_CHANGES} изменения веса в карточке`,
    body: `Подпись карточки даёт ${IWF_MAX_WEIGHT_CHANGES} изменения заявленного веса; первая декларация после взвешивания входит в эти же ${IWF_MAX_WEIGHT_CHANGES} изменения.`,
    detail: `В 2-минутной ситуации декларация должна быть дана в первые ${IWF_FINAL_CALL_SEC} с, иначе право на ${IWF_MAX_WEIGHT_CHANGES} изменения теряется и остаётся только автопрогрессия +${IWF_MIN_INCREMENT_KG} кг.`,
    source: `strength-sport-ta-card.engine.ts:13-15, 25-27, 63-77 (IWF_MAX_WEIGHT_CHANGES); IWF TCRR 2025 §6.6.10, §6.6.12; ${IWF_CARD_SOURCE}`,
    evidence: 'official',
  },
  {
    id: 'timer_decrease',
    section: 'timers',
    title: 'Уменьшение веса — только до старта таймера',
    body: 'Повышение веса — подписать карточку до последнего вызова; уменьшение веса — только пока таймер спортсмена не запущен.',
    detail: `После старта таймера уменьшение запрещено; при исчерпанных изменениях остаётся автопрогрессия +${IWF_MIN_INCREMENT_KG} кг (TCRR 6.6.10/6.6.12).`,
    source: 'strength-sport-ta-card.engine.ts:9-15, 66-83; IWF TCRR 2025 §6.6.10',
    evidence: 'official',
  },

  /* ─── weigh_in ─── */
  {
    id: 'weigh_in_window',
    section: 'weigh_in',
    title: 'Взвешивание: за 2 ч, окно 1 ч',
    body: `Взвешивание начинается за 2 ч до старта и длится 1 ч. В приложении для ТА режим взвешивания — ${WL_WEIGH_IN_MODE} (в день старта, за 2 ч), не за 24 ч.`,
    detail:
      'IWF TCRR 2025: взвешивание за 2 часа до старта; для weightlifting getWeighInTypeForDisciplineSS возвращает same_day_2h.',
    source:
      'docs/TA-PLANNER-AUDIT-2026-11.md §6.9 (L203); strength-sport-weight-cut.engine.ts:42-53 (getWeighInTypeForDisciplineSS); docs/TA-PLANNER-TOP-GAP-ANALYSIS-2026-12.md §4.3, §5.1 (P0-1)',
    evidence: 'official',
  },
  {
    id: 'weigh_in_weight_cut',
    section: 'weigh_in',
    title: 'Весогонка — образовательно, не медицинская рекомендация',
    body: 'Весогонка в приложении — только образовательный расчёт с предупреждениями; конкретные дозы воды/соли/углеводов не назначаются.',
    detail: WEIGHT_CUT_DISCLAIMER,
    source:
      'strength-sport-weight-cut.engine.ts:12-14 (WEIGHT_CUT_DISCLAIMER), 32-55, 57-87; docs/TA-PLANNER-TOP-GAP-ANALYSIS-2026-12.md §4.1; docs/TA-PLANNER-AUDIT-2026-11.md §6.9',
    evidence: 'repo',
  },

  /* ─── scoring ─── */
  {
    id: 'scoring_sinclair',
    section: 'scoring',
    title: `Sinclair ${SINCLAIR_CURRENT_CYCLE} (Poretti Rev 1.0, 03.03.2025)`,
    body: `М: A=${SINCLAIR_2528_MEN.A}, b=${SINCLAIR_2528_MEN.B}; Ж: A=${SINCLAIR_2528_WOMEN.A}, b=${SINCLAIR_2528_WOMEN.B}. При массе тела выше b коэффициент = 1.`,
    detail:
      'Sinclair — метрика сравнения, не «текущий официальный» показатель IWF: с 22.04.2026 официальная система очков IWF — GAMX.',
    source:
      'strength-sport-ta-progress.engine.ts:19-28 (SINCLAIR_CURRENT_CYCLE, SINCLAIR_2528_MEN/WOMEN); M. Poretti «Sinclair Coefficients 2025–2028» Rev 1.0; docs/TA-PLANNER-AUDIT-2026-11.md §6.9 (L198-201)',
    evidence: 'repo',
  },
  {
    id: 'scoring_gamx',
    section: 'scoring',
    title: 'GAMX — официальная система очков IWF (с 22.04.2026)',
    body: 'GAMX — официальная система очков IWF с 22.04.2026: 1000 = медиана; BCCG-модель по массе тела и полу, параметры senior total (таблицы OWLCMS GAMX2, NPOSL-3.0).',
    detail:
      'В приложении: GAMX senior считается синхронно, возрастные варианты GAMX-A/U17/M доступны по возрасту; вариант выбирает организатор соревнований, авто-правил нет. Таблицы/коэффициенты здесь не приводятся — расчёт в калькуляторе приложения.',
    source:
      'TaReferencePanel.tsx:29-32; strength-sport-gamx.engine.ts:1-16, 30-33; TaGamxCard.tsx:131-166; docs/TA-PLANNER-AUDIT-2026-11.md §6.9 (L200-201); docs/TA-SM-PLANNER-PRO-2026-12.md §9д',
    evidence: 'official',
  },
  {
    id: 'scoring_qpoints_qmasters',
    section: 'scoring',
    title: 'Q-Points и Q-Masters',
    body: 'Q-Points — квантильная регрессия 90-го перцентиля (Huebner/Meltzer/Bjarnason/Perperoglou, MSSE 2023; USAW Best Lifter с 2025); Q-Masters = Q-Points × возрастной коэффициент (Meltzer–Faber M 30–95, Huebner–Meltzer–Faber F 30–90; IMWA 2025), моложе 30 лет не применяется.',
    detail:
      'Формулы и таблицы возрастных коэффициентов реализованы в движке прогресса и калькуляторах приложения (qPoints, qMasterFactor, qMasters); в этом справочнике коэффициенты не дублируются.',
    source:
      'strength-sport-ta-progress.engine.ts:147-230 (qPoints, qMasterFactor, qMasters); strength-sport-calc.engine.ts:61-74; docs/TA-PLANNER-TOP-GAP-ANALYSIS-2026-12.md §9.3',
    evidence: 'repo',
  },
  {
    id: 'scoring_robi_bvdg_records',
    section: 'scoring',
    title: 'Robi points, BVDG, официальные рекорды',
    body: 'Robi points — нет данных: официальная формула IWF не опубликована/не подтверждена в репозитории, упрощённая оценка не используется. BVDG — нет данных: открытых официальных таблиц/формулы в репозитории нет. Официальные рекорды и квалификационные нормативы федераций — нет данных: проверяемого справочника с датой в приложении нет.',
    source:
      'docs/TA-PLANNER-AUDIT-2026-11.md §6.9 (L201, L210-217); strength-sport-calc.engine.ts:76-96 (TA_CALC_AVAILABILITY: unavailable); TaReferencePanel.tsx:38-44',
    evidence: 'no_data',
  },

  /* ─── equipment ─── */
  {
    id: 'equipment_bar',
    section: 'equipment',
    title: 'Гриф',
    body: `Мужской гриф — ${BAR_MALE_KG} кг, женский — ${BAR_FEMALE_KG} кг.`,
    source:
      'strength-sport-plates.engine.ts:15-16 (BAR_MALE_KG, BAR_FEMALE_KG); docs/TA-SM-PLANNER-PRO-2026-12.md §9д; IWF TCRR 2025 (оборудование)',
    evidence: 'official',
  },
  {
    id: 'equipment_collars',
    section: 'equipment',
    title: 'Замки',
    body: `Замки — по ${COLLAR_KG} кг каждый, пара — ${COLLAR_KG * 2} кг.`,
    source:
      'strength-sport-plates.engine.ts:8, 17 (COLLAR_KG); docs/TA-SM-PLANNER-PRO-2026-12.md §9д; IWF TCRR 2025 (оборудование)',
    evidence: 'official',
  },
  {
    id: 'equipment_plates',
    section: 'equipment',
    title: 'Диски',
    body: `Набор дисков (кг): ${IWF_PLATES_KG.join(' / ')}.`,
    detail:
      'Калькулятор дисков (platesFor) даёт раскладку на сторону по убыванию; для веса меньше «гриф + замки» расчёт идёт без замков; если точно не раскладывается, показывается фактическая загрузка и остаток.',
    source:
      'strength-sport-plates.engine.ts:7, 18, 45-98 (IWF_PLATES_KG, platesFor); docs/TA-SM-PLANNER-PRO-2026-12.md §9д (L366-370); IWF TCRR 2025 (оборудование)',
    evidence: 'official',
  },

  /* ─── taper_and_meet ─── */
  {
    id: 'taper_cessation',
    section: 'taper_and_meet',
    title: 'Тейпер и cessation (методика приложения, не правило IWF)',
    body: `Тейпер — методика приложения, а не регламент соревнований: длительность taperLengthDaysFor — ${TAPER_MALE_DAYS} д для мужчин и ${TAPER_FEMALE_DAYS} д для женщин. WL_TAPER: W-1 объём ×${WL_TAPER[1].volumeMult} / вес ×${WL_TAPER[1].intensityPctMult}; W-2 объём ×${WL_TAPER[2].volumeMult} / вес ×${WL_TAPER[2].intensityPctMult}.`,
    detail: `Прекращение тяжёлых (TAPER_CESSATION_DAYS): рывок — ${TAPER_CESSATION_DAYS.snatch} д, толчок — ${TAPER_CESSATION_DAYS.clean_and_jerk} д, фронт-присед — ${TAPER_CESSATION_DAYS.front_squat} д, бэк-присед — ${TAPER_CESSATION_DAYS.back_squat} д; cessationDaysFor(id, 'male') добавляет +1 д.`,
    source:
      'strength-sport-taper.engine.ts:20-70 (TAPER_CESSATION_DAYS), 79-83 (taperLengthDaysFor), 106-121 (WL_TAPER), 149-153 (cessationDaysFor); docs/TA-PLANNER-AUDIT-2026-11.md §6.5 (L161-167)',
    evidence: 'repo',
  },
  {
    id: 'meet_day_warmup',
    section: 'taper_and_meet',
    title: 'Разминка в день старта (ориентир практики)',
    body: `Разминка — ориентир тренерской практики (не правило IWF): ${MEET_DAY_WARMUP_TIMELINE} мин до выхода; последняя разминочная — 90–95% opener; opener — вес на худшем тренировочном дне, не личный максимум.`,
    detail: `Окно между попытками — оценка по размеру потока (≈1 мин/атлет), не гарантия; следи за табло. После успешной попытки — +${IWF_MIN_INCREMENT_KG} кг по IWF; после промаха не поднимай третью выше второй.`,
    source:
      'strength-sport-ta-meet-day.engine.ts:50-58 (STEPS), 75-92 (buildMeetDayPlan); Catalyst Athletics, USAW «Counting Attempts», Takano, OlyLiftPlan 2026; docs/TA-PLANNER-AUDIT-2026-11.md §6.5',
    evidence: 'repo',
  },
  {
    id: 'meet_day_break_after_snatch',
    section: 'taper_and_meet',
    title: 'Перерыв 10 минут после рывка',
    body: 'После рывка — 10-минутный перерыв перед началом толчка.',
    source: 'docs/TA-PLANNER-AUDIT-2026-11.md §6.9 (L206); IWF TCRR 2025',
    evidence: 'official',
  },

  /* ─── limits ─── */
  {
    id: 'limits_source_availability',
    section: 'limits',
    title: 'Доступность первоисточника',
    body: 'Первоисточник IWF TCRR 2025 в среде проверки недоступен: iwf.sport отдаёт 403 автоматическим запросам. Использованы выдержки TCRR 2025 и архивные/зеркальные материалы, зафиксированные в репозитории 28.11.2026.',
    source: 'docs/TA-PLANNER-AUDIT-2026-11.md §6.9 (L188-217); docs/TA-PLANNER-TOP-GAP-ANALYSIS-2026-12.md §1 (L69-70)',
    evidence: 'no_data',
  },
  {
    id: 'limits_not_covered',
    section: 'limits',
    title: 'Что не включено в справочник',
    body: 'В проверенных материалах репозитория нет данных по: форме заявки и документам, составу жюри и судейству, дисквалификациям и процедурным нарушениям, порядку подачи заявок, официальным рекордам и квалификационным нормативам федераций. Эти темы не выдумываются — «нет данных».',
    source:
      'docs/TA-PLANNER-TOP-GAP-ANALYSIS-2026-12.md §4.2, §5.3 (P2-9); strength-sport-calc.engine.ts:12-16; docs/TA-PLANNER-AUDIT-2026-11.md §6.9 (L204-217)',
    evidence: 'no_data',
  },
  {
    id: 'limits_equipment_other',
    section: 'limits',
    title: 'Помост, экипировка, квалификация LA28',
    body: 'Помост, экипировка (форма, обувь, бинты/пояс), сертификация оборудования и квалификационные условия LA28 — нет данных в проверенных материалах репозитория.',
    source:
      'docs/TA-PLANNER-TOP-GAP-ANALYSIS-2026-12.md §1 (L69-70); docs/TA-PLANNER-AUDIT-2026-11.md §6.9 (L190-208); strength-sport-plates.engine.ts:3-13',
    evidence: 'no_data',
  },
];

const SECTION_TITLE_BY_ID: Record<string, string> = TA_RULES_SECTIONS.reduce<Record<string, string>>((acc, s) => {
  acc[s.id] = s.title;
  return acc;
}, {});

/** Стабильный порядок: секции идут в порядке TA_RULES_SECTIONS, внутри — порядок объявления. */
export const TA_RULES_ROWS: TaRuleRow[] = RULE_DRAFTS.map((row) => ({
  ...row,
  sectionTitle: SECTION_TITLE_BY_ID[row.section] || row.section,
}));

export function getTaRule(id: string): TaRuleRow | undefined {
  return TA_RULES_ROWS.find((row) => row.id === id);
}

function normalizeTaRulesQuery(value: string): string {
  return String(value ?? '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .trim();
}

/**
 * Поиск по справочнику: case-insensitive, ё→е, AND по словам; пустой запрос → [].
 * Ищет по title/body/detail/sectionTitle (без id и source).
 */
export function searchTaRules(query: string, opts?: { limit?: number }): TaRuleRow[] {
  const normalized = normalizeTaRulesQuery(query);
  if (!normalized) return [];
  const tokens = normalized.split(/\s+/).filter(Boolean);
  if (!tokens.length) return [];
  let out = TA_RULES_ROWS.filter((row) => {
    const text = normalizeTaRulesQuery([row.title, row.body, row.detail || '', row.sectionTitle].join(' '));
    return tokens.every((token) => text.includes(token));
  });
  if (opts && typeof opts.limit === 'number' && Number.isFinite(opts.limit)) {
    out = out.slice(0, Math.max(0, Math.trunc(opts.limit)));
  }
  return out;
}

/** Текст справочника для копирования/печати (только данные, без DOM/storage). */
export function taRulesAsText(): string {
  const lines: string[] = [
    'Правила соревнований ТА — PRO (IWF TCRR 2025, выдержки репозитория)',
    TA_RULES_VERSION_NOTE,
    '',
  ];
  for (const section of TA_RULES_SECTIONS) {
    const rows = TA_RULES_ROWS.filter((row) => row.section === section.id);
    if (!rows.length) continue;
    lines.push(`== ${section.title} ==`);
    for (const row of rows) {
      lines.push(`• ${row.title}`);
      lines.push(`  ${row.body}`);
      if (row.detail) lines.push(`  ${row.detail}`);
      lines.push(`  [${taRuleEvidenceLabel(row.evidence)}] Источник: ${row.source}`);
    }
    lines.push('');
  }
  return lines.join('\n').trimEnd();
}

/**
 * Текст одной строки-правила для копирования: только существующие поля строки
 * (title/body/detail/source/evidence), без новых утверждений. null/undefined → ''.
 */
export function taRuleAsText(row: TaRuleRow | null | undefined): string {
  if (!row) return '';
  const lines: string[] = [];
  if (row.title) lines.push(String(row.title));
  if (row.body) lines.push(String(row.body));
  if (row.detail) lines.push(String(row.detail));
  if (row.source) lines.push(`[${taRuleEvidenceLabel(row.evidence)}] Источник: ${row.source}`);
  return lines.join('\n').trim();
}
