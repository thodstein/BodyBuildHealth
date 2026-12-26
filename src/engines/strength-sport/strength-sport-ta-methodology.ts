/**
 * strength-sport-ta-methodology.ts — методика тренинга тяжёлой атлетики и стронга
 * «что / зачем / почему» для плана (паритет с BB-Auto: у ББ есть Exercise Lab +
 * инструкции, у ТА — этот слой + strength-sport-exercise-why.ts).
 *
 * Все числа и положения — из уже проверенных источников репозитория
 * (`docs/TA-PLANNER-AUDIT-2026-11.md` §6, `docs/TA-SM-PLANNER-PRO-2026-12.md` §9–10),
 * новых медицинских чисел здесь нет.
 */

import { taperCessationSummary } from './strength-sport-taper.engine';

export type TaMethodologyMode = 'weightlifting' | 'strongman' | 'hybrid';

export interface TaMethodologyRow {
  id: string;
  title: string;
  body: string;
  /** Источник (проверяемый, из docs/TA-*.md). */
  source: string;
  /** Для каких режимов строка применима; undefined — для всех. */
  modes?: TaMethodologyMode[];
}

const ROWS: TaMethodologyRow[] = [
  {
    id: 'phases',
    title: 'Фазы и блоки',
    body:
      'Накопление (объём, 65–80%) → интенсификация (75–90%) → пик (85–100%) → тейпер; ' +
      'делод каждые 3–4 недели; block-модель 3/3/3/1 с тейпером. Вес недели берётся из % ПМ, ' +
      'а не «на глаз».',
    source:
      'IWF Club Coach Manual Level 1; docs/TA-PLANNER-AUDIT-2026-11.md §6.2; block 3/3/3/1 — strength-sport-progression.ts (phaseForWeek); авто-делод — strength-sport-taper.engine.ts (autoDeloadWeeks)',
  },
  {
    id: 'intensity',
    title: 'Интенсивность и коридоры весов',
    body:
      'Вес = % ПМ × коэффициент варианта: power snatch 0.80–0.85, power clean 0.80–0.90, ' +
      'фронт-присед 0.85–0.93, OHS 0.65–0.70, рывковая/толчковая тяга 0.80–1.05 классики ' +
      '(рабочий коридор плана 90–110%). Проверка соотношений лифтов — мягкая, без автокоррекции ПМ.',
    source:
      'G. Everett (Catalyst Athletics, 2013); Zecchin 2023 (PMID 36728004); docs/TA-SM-PLANNER-PRO-2026-12.md §2 (VARIANT_PM_FACTOR)',
  },
  {
    id: 'volume',
    title: 'Объём и волна',
    body:
      'Волна по лифтам: тяжёлая/средняя/лёгкая недели; снижение объёма ограничено −30% ' +
      '(защита от тройного снижения). Ориентиры Haff 2011: «высокая» неделя ≥200 сетов, ' +
      '«низкая» ≤100; делод ~45–50% рабочей недели.',
    source: 'docs/TA-PLANNER-AUDIT-2026-11.md §6.2; docs/TA-SM-PLANNER-PRO-2026-12.md §9в, §10; Haff 2011; Helms',
  },
  {
    id: 'variants',
    title: 'Варианты классики',
    body:
      'Power / hang / muscle / дефицит / блоки / паузы — каждый вариант учит своей фазе движения. ' +
      'Силовые варианты (масл-рывок/масл-взятие) — техника и тяга для новичков и разгрузочных ' +
      'недель, а не второй соревновательный лифт.',
    source: 'G. Everett (Catalyst Athletics, 2013); docs/TA-SM-PLANNER-PRO-2026-12.md §2; VARIANT_PM_FACTOR (pool)',
  },
  {
    id: 'rpe',
    title: 'RIR / авторегуляция',
    body:
      'RIR-ориентир в подходах плана; RPE-cap: топ-сингл ≥cap → вес −2.5% (правило builder, ' +
      'MyStrengthBook). RIR/RPE валидирован для приседа и аксессуаров (Zourdos 2016), но не заменяет ' +
      'назначение веса; HRV — только совет, не автоправка.',
    source:
      'docs/TA-PLANNER-AUDIT-2026-11.md §6.8; strength-sport-builder.engine.ts (RPE-cap); Zourdos 2016; MyStrengthBook',
  },
  {
    id: 'taper',
    title: 'Тейпер',
    body:
      `WL_TAPER: W-2 объём ×0.70 / вес ×0.92; ${taperCessationSummary()} (таблица TAPER_CESSATION_DAYS). ` +
      'Мужчинам cessationDaysFor добавляет +1 д к значениям таблицы; дат-тейпер по ' +
      'taperLengthDaysFor — 8 д (♂) / 5 д (♀). Последний максимальный C&J — за 10–14 дней, рывок — за 7–10; ' +
      'новичкам тейпер почти не нужен.',
    source:
      'docs/TA-PLANNER-AUDIT-2026-11.md §6.5; strength-sport-taper.engine.ts (WL_TAPER, taperCessationSummary); Bosquet 2007; Winwood 2023; Everett 2016',
  },
  {
    id: 'attempts',
    title: 'Попытки и старт (IWF)',
    body:
      '3 + 3 попытки, шаг 1 кг; после успешной попытки автоматически +1 кг; 20-кг правило: сумма ' +
      'первых попыток ≥ заявленного тотала −20 кг. Консервативная схема ~92/97/102 — эвристика, ' +
      'движок проверяет правило. Калькулятор дисков: гриф 20/15 кг, замки 2×2.5 кг, диски 25…0.5 кг.',
    source:
      'IWF TCRR 2025 §§6.4.1, 6.6.2–6.6.13; docs/TA-PLANNER-AUDIT-2026-11.md §6.6, §6.9; docs/TA-SM-PLANNER-PRO-2026-12.md §9д',
  },
  {
    id: 'special',
    title: 'Женщины, мастера, юниоры',
    body:
      'Женщины: те же принципы интенсивности/объёма (Kraemer 2025), фазы — индивидуально ' +
      "(McNulty 2020; D'Souza 2026), ферритин <40 — скрининг, RED-S — подсказка (IOC 2023). " +
      'Мастера: 3–4 тренировки/нед, возрастные коэффициенты Huebner 2019, IMWA Q-Masters. ' +
      'Юниоры: техника и техническая готовность прежде веса.',
    source:
      'docs/TA-PLANNER-AUDIT-2026-11.md §6.1, §6.7, §6.9; docs/TA-SM-PLANNER-PRO-2026-12.md §7–9г; Huebner 2019/2023; IOC 2023 (PMID 37752011)',
  },
  {
    id: 'strongman',
    title: 'Стронг-ивенты',
    body:
      'Формат контеста определяет попытки: max — 3 попытки, повторы/медли/высота — без попыток ' +
      '(рабочий 85% ПМ). Покрышка — фиксированная масса снаряда (прогрессия повторами/сетами); ' +
      'йок — потолок 3–4×BW; step-тейпер Winwood — cessation по ивентам (йок/камень 7–8 д, лог/фермер 5–6 д).',
    source:
      'Winwood 2018 (JSCR 32(5):1181-1196); Winwood 2026 (PMID 42611173); docs/TA-SM-PLANNER-PRO-2026-12.md §2–4, §9в; strength-sport-taper.engine.ts (cessationDaysFor)',
    modes: ['strongman', 'hybrid'],
  },
];

/** Методика для режима плана (strongman-строка — только для стронга/гибрида). */
export function taMethodologyRows(mode?: TaMethodologyMode): TaMethodologyRow[] {
  if (!mode || mode === 'weightlifting') return ROWS.filter((r) => !r.modes || r.modes.includes('weightlifting'));
  return ROWS.filter((r) => !r.modes || r.modes.includes(mode));
}
