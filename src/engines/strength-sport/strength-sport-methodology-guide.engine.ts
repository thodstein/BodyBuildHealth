/**
 * strength-sport-methodology-guide.engine.ts — справочник методики, периодизации
 * и доказательности ТА/стронга (Волна 7).
 *
 * Чистые данные/функции без DOM и storage. Все числа и положения — из уже
 * проверенных источников репозитория (`strength-sport-ta-methodology.ts`,
 * `strength-sport-evidence.ts`, `strength-sport-taper.engine.ts`,
 * `strength-sport-attempts.engine.ts`, `docs/TA-PLANNER-AUDIT-2026-11.md` §6,
 * `docs/TA-SM-PLANNER-PRO-2026-12.md`, `docs/TA-PLANNER-TOP-GAP-ANALYSIS-2026-12.md`).
 * PMID-ы не переписываются вручную: реестр доказательности строится из
 * `strength-sport-evidence.ts`, уровень/текст берутся из исходных констант.
 *
 * Методика — образовательный ориентир приложения, не медицинская рекомендация.
 */

import type { StrengthSportEvidenceTag } from './strength-sport.types';
import {
  EVIDENCE_ACWR,
  EVIDENCE_BAR_PATH,
  EVIDENCE_E1RM,
  EVIDENCE_HRV,
  EVIDENCE_LEVEL_RU,
  EVIDENCE_OPENER,
  EVIDENCE_POSE,
  EVIDENCE_TAPER,
  EVIDENCE_VBT20,
  EVIDENCE_WEIGHT_CUT,
  evidenceTagText,
} from './strength-sport-evidence';
import { VARIANT_PM_FACTOR } from './strength-sport-pool.engine';

export type StrengthSportEvidenceLevel = StrengthSportEvidenceTag['level'];
export type MgGuideLevel = StrengthSportEvidenceLevel | 'method' | 'no_data';

export type MgSectionId =
  | 'phases'
  | 'intensity'
  | 'volume'
  | 'taper'
  | 'attempts'
  | 'autoregulation'
  | 'special'
  | 'strongman'
  | 'evidence'
  | 'beginner';

export interface MgSection {
  id: MgSectionId;
  title: string;
  subtitle: string;
}

export interface MgGuideItem {
  id: string;
  section: MgSectionId;
  title: string;
  body: string;
  /** Конкретный файл/док/секция репозитория (без PMID/URL). */
  source: string;
  level?: MgGuideLevel;
}

export interface MgEvidenceRow {
  /** Имя тега (как в тестах реестра: VBT20/ACWR/HRV/E1RM/TAPER/WEIGHT_CUT/POSE/BAR_PATH/OPENER). */
  id: string;
  /** Имя экспортируемой константы в strength-sport-evidence.ts. */
  constName: string;
  label: string;
  level: StrengthSportEvidenceLevel;
  levelText: string;
  /** Точный текст evidenceTagText из strength-sport-evidence.ts. */
  text: string;
  /** Ровно PMID-ы, найденные в source исходного тега (порядок сохранён). */
  pmids: string[];
  honesty: string;
  source: 'strength-sport-evidence.ts';
}

export const MG_LEVEL_RU: Record<MgGuideLevel, string> = {
  ...EVIDENCE_LEVEL_RU,
  method: 'методический ориентир',
  no_data: 'нет данных',
};

export const MG_SECTIONS: MgSection[] = [
  {
    id: 'phases',
    title: 'Фазы и периодизация',
    subtitle: 'накопление → интенсификация → пик → тейпер, block 3/3/3/1, делод',
  },
  {
    id: 'intensity',
    title: 'Интенсивность и коридоры',
    subtitle: '% ПМ × коэффициент варианта, тяги, мягкая проверка соотношений',
  },
  {
    id: 'volume',
    title: 'Объём, волна и делод',
    subtitle: 'тяжёлая/средняя/лёгкая недели, кламп −30%, делод 45–50%',
  },
  {
    id: 'taper',
    title: 'Тейпер и подводка',
    subtitle: 'WL_TAPER, длительность по полу, cessation, границы доказательности',
  },
  {
    id: 'attempts',
    title: 'Попытки и старт',
    subtitle: 'стратегии 90/95/100 · 92/97/102 · 93/98/102, шаг 1 кг, 20-кг правило',
  },
  {
    id: 'autoregulation',
    title: 'Авторегуляция',
    subtitle: 'RIR/RPE, RPE-cap −2.5%, VBT/HRV/ACWR/e1RM — совет, не автоправка',
  },
  {
    id: 'special',
    title: 'Женщины, мастера, юниоры',
    subtitle: 'скрининг и ориентиры без новых норм и доз',
  },
  {
    id: 'strongman',
    title: 'Стронг: ивенты и тейпер',
    subtitle: 'формат контеста, step-тейпер Winwood, cessation, фазы и ошибки',
  },
  {
    id: 'evidence',
    title: 'Доказательность: как читать уровни',
    subtitle: '6 уровней, 9 тегов реестра, честные «нет данных»',
  },
  {
    id: 'beginner',
    title: 'Новичку: типичные ошибки',
    subtitle: 'готовность IWF L1, техника прежде веса, дневник, без гонки объёма',
  },
];

export const MG_GUIDE_ITEMS: MgGuideItem[] = [
  // ——— phases ———
  {
    id: 'phases-block',
    section: 'phases',
    title: 'Block-модель 3/3/3/1',
    body:
      'Для 10-недельного цикла: накопление 3 нед → интенсификация 3 нед → пик 3 нед → делод/тейпер 1 нед. ' +
      'Короткие циклы получают адаптивное распределение фаз: 8–9 нед — 3/3/1–2/1, 4 нед — 2/1/1.',
    source:
      'strength-sport-progression.ts:153-240 (buildPhaseDistribution/phaseForWeek); docs/TA-SM-PLANNER-PRO-2026-12.md §2; strength-sport-ta-methodology.ts:24-33',
    level: 'method',
  },
  {
    id: 'phases-intensity-corridors',
    section: 'phases',
    title: 'Фазы и коридоры интенсивности',
    body:
      'Накопление 65–80% → интенсификация 75–90% → пик 85–100% → тейпер (IWF L1). ' +
      'Вес недели берётся из % ПМ, а не «на глаз»; фаза задаёт характер недели, а не гарантию результата.',
    source: 'docs/TA-PLANNER-AUDIT-2026-11.md §6.2; strength-sport-ta-methodology.ts:24-33',
    level: 'method',
  },
  {
    id: 'phases-deload-cadence',
    section: 'phases',
    title: 'Делод каждые 3–4 недели и авто-делод',
    body:
      'Делод — лёгкая неделя (~45–50% рабочей, Helms). В движке авто-делод — кандидаты 4, 7, 11 ' +
      '(только недели меньше totalWeeks); он не ставится поверх пика/тейпера и не дублирует финальный делод.',
    source:
      'strength-sport-taper.engine.ts:129-136 (autoDeloadWeeks); strength-sport-builder.engine.ts:727-808; docs/TA-SM-PLANNER-PRO-2026-12.md §3',
    level: 'method',
  },
  {
    id: 'phases-goal-modes',
    section: 'phases',
    title: 'Цели и режимы меняют раскладку фаз',
    body:
      'Раскладку фаз считает buildPhaseDistribution: goal=technique держит накопление дольше (10 нед → 5/4/1 нед: ' +
      'накопление / интенсификация / делод); goal=peaking → тейпер обязателен. Стронг 12+ нед — 5 фаз ' +
      'GPP / Strength / Event Integration / Peak / Taper+deload (12 нед → 3/3/2/3/1 нед до добавления делода; ' +
      'остаток уходит в Peak). Это настройки приложения, а не догма.',
    source: 'strength-sport-progression.ts:154-235 (buildPhaseDistribution); docs/TA-PLANNER-AUDIT-2026-11.md §6.2',
    level: 'method',
  },

  // ——— intensity ———
  {
    id: 'intensity-variant-factor',
    section: 'intensity',
    title: 'Вес = % ПМ × коэффициент варианта',
    body:
      'Недельный процент применяется к ПМ конкретного движения; для вариантов классики используется ' +
      'коэффициент варианта: power snatch = ' +
      `${VARIANT_PM_FACTOR.power_snatch}, power clean = ${VARIANT_PM_FACTOR.power_clean}, ` +
      `muscle snatch = ${VARIANT_PM_FACTOR.muscle_snatch}, muscle clean = ${VARIANT_PM_FACTOR.muscle_clean}, ` +
      `push jerk = ${VARIANT_PM_FACTOR.push_jerk}, OHS (коэффициент к рывку) = ${VARIANT_PM_FACTOR.overhead_squat_v2}; ` +
      `тяги snatch_pull/clean_pull тяжелее классики — ${VARIANT_PM_FACTOR.snatch_pull}.`,
    source:
      'strength-sport-pool.engine.ts:647-691 (VARIANT_PM_FACTOR, variantPmFactor); docs/TA-SM-PLANNER-PRO-2026-12.md §2',
    level: 'method',
  },
  {
    id: 'intensity-corridors',
    section: 'intensity',
    title: 'Коридоры вариантов и тяг',
    body:
      'Ориентиры: power snatch 0.80–0.85, power clean 0.80–0.90, фронт-присед 0.85–0.93, OHS/присед 0.65–0.70, ' +
      'рывковая/толчковая тяга 0.80–1.05 классики (рабочий коридор плана 90–110%). ' +
      'Это коридоры методики, а не норматив федерации.',
    source:
      'strength-sport-ta-methodology.ts:34-43; docs/TA-PLANNER-AUDIT-2026-11.md §6.3; G. Everett (Catalyst Athletics, 2013)',
    level: 'method',
  },
  {
    id: 'intensity-ratio-check',
    section: 'intensity',
    title: 'Проверка соотношений лифтов — мягкая',
    body:
      'Чекер сверяет рывок/толчок (0.75–0.90), толчок/присед (0.70–0.90), фронт/бэк (0.80–0.95) и ' +
      'толчок/становую (0.60–0.85) и только предупреждает: ПМ автоматически не корректируется. ' +
      'Универсального «магического» отношения фронт/бэк нет.',
    source: 'strength-sport-ta-ratios.engine.ts:17-47, 76-100; docs/TA-PLANNER-AUDIT-2026-11.md §6.3',
    level: 'method',
  },
  {
    id: 'intensity-pm-progress',
    section: 'intensity',
    title: 'ПМ недели растёт по кривой, а не скачком',
    body:
      'ПМ недели = PM0 × (1+k)^(нед−1) с потолком (1.25–1.5 в зависимости от k) и per-lift коэффициентом: ' +
      'рывок техничнее и растёт медленнее приседа. Шаг округления 0.5 кг; кривая — ориентир планирования, ' +
      'а не гарантия прироста.',
    source:
      'strength-sport-progression.ts:1-99 (pmForWeek, pmCap, LIFT_K_FACTOR); docs/TA-PLANNER-AUDIT-2026-11.md §6.4',
    level: 'method',
  },

  // ——— volume ———
  {
    id: 'volume-wave',
    section: 'volume',
    title: 'Волна по лифтам: тяжёлая/средняя/лёгкая',
    body:
      'Объём и интенсивность ведутся по неделям волной (тяжёлая/средняя/лёгкая). Ориентиры Haff 2011: ' +
      '«высокая» неделя ≥200 сетов, «низкая» ≤100 — для подготовленных, не норма для новичка.',
    source: 'docs/TA-PLANNER-AUDIT-2026-11.md §6.2; strength-sport-ta-methodology.ts:44-52',
    level: 'method',
  },
  {
    id: 'volume-clamp',
    section: 'volume',
    title: 'Защита от тройного снижения: кламп −30%',
    body:
      'Пайплайн объёма (волна + фаза + masters) за один расчёт не опускает объём ниже −30% (factor ≥ 0.7). ' +
      'Если запрошено глубже, применяется предел и печатается «ограничено −30%» — факт, а не обещание.',
    source:
      'strength-sport-volume-wave.engine.ts:237-277; strength-sport-builder.engine.ts:1559, 1722; docs/TA-SM-PLANNER-PRO-2026-12.md §9в',
    level: 'method',
  },
  {
    id: 'volume-deload',
    section: 'volume',
    title: 'Делод ≈45–50% рабочей недели',
    body:
      'Ориентир Helms: объём делода 45–50% средней рабочей недели. Финализатор предупреждает, если делод ' +
      'больше 60% рабочей недели; тейпер-недели не входят в базу среднего.',
    source:
      'strength-sport-finalize.engine.ts:227-237; docs/TA-SM-PLANNER-PRO-2026-12.md §10; strength-sport-ta-methodology.ts:44-52',
    level: 'method',
  },

  // ——— taper ———
  {
    id: 'taper-wl',
    section: 'taper',
    title: 'WL_TAPER: W-2 и W-1',
    body:
      'Тейпер ТА: W-2 — объём ×0.70 / вес ×0.92; W-1 — объём ×0.60 / вес ×0.90; assistance reduced. ' +
      'Тяжёлая классика прекращается по таблице TAPER_CESSATION_DAYS (рывок/толчок 5 д, присед 6 д; ' +
      'cessationDaysFor добавляет мужчинам +1 д → 6/7 д), а не по фиксированным «4 дням». ' +
      'За 10–14 дней — последний максимальный C&J, за 7–10 — рывок (Everett 2016).',
    source:
      'strength-sport-taper.engine.ts:20-70, 105-121, 147-155, 197-207; docs/TA-PLANNER-AUDIT-2026-11.md §6.5; strength-sport-ta-methodology.ts:72-81',
    level: 'method',
  },
  {
    id: 'taper-duration-sex',
    section: 'taper',
    title: 'Длительность дат-тейпера по полу',
    body:
      'taperLengthDaysFor: ТА — 8 д (♂) / 5 д (♀); стронг — 8 д (муж) / 10 д (жен); гибрид/другое — 7 д. ' +
      'Это измеренное различие (Winwood 2018), а не правило «женщине всегда меньше».',
    source: 'strength-sport-taper.engine.ts:72-83; docs/TA-SM-PLANNER-PRO-2026-12.md §2-4',
    level: 'method',
  },
  {
    id: 'taper-evidence-limits',
    section: 'taper',
    title: 'Тейпер — диапазоны практики, не гарантия пика',
    body:
      'РКИ в соревновательной ТА нет: тейпер опирается на опрос, SR и кейс-серию — 8.0±4.4 дня, ' +
      'объём −43.1±14.6%, прекращение 1.5±0.6 дня; Bosquet 2007 (2 нед, объём −41–60%) — общая практика. ' +
      'Новичкам тейпер почти не нужен; пик не гарантируется.',
    source:
      'docs/TA-PLANNER-AUDIT-2026-11.md §6.5; strength-sport-evidence.ts (EVIDENCE_TAPER); strength-sport-ta-methodology.ts:72-81',
    level: 'low',
  },
  {
    id: 'taper-winwood',
    section: 'taper',
    title: 'Step-тейпер Winwood для стронга',
    body:
      'Winwood 2018 (n=454): step 52%, объём −45.5% (±12.9), cessation 3.9±1.8 д. WINWOOD_TAPER: ' +
      'W-2 — объём 55% / интенсивность 75% / assist reduced; W-1 — объём 45% / интенсивность 50% / assist none.',
    source: 'strength-sport-taper.engine.ts:85-103, 211-219; docs/TA-PLANNER-AUDIT-2026-11.md §6.5',
    level: 'method',
  },

  // ——— attempts ———
  {
    id: 'attempts-strategies',
    section: 'attempts',
    title: 'Три стратегии попыток',
    body:
      'От ПМ: conservative 90/95/100%, balanced 92/97/102%, aggressive 93/98/102%. Шаг веса 1 кг; ' +
      'следующая попытка не ниже предыдущей; после удачной попытки вес автоматически +1 кг. ' +
      'Проценты стратегий — эвристика приложения, а не правило федерации.',
    source: 'strength-sport-attempts.engine.ts:11-32, 189-202; docs/TA-PLANNER-AUDIT-2026-11.md §6.6',
    level: 'method',
  },
  {
    id: 'attempts-iwf-rules',
    section: 'attempts',
    title: 'Правила IWF: шаг 1 кг, +1 кг, 20-кг правило',
    body:
      '3 + 3 попытки; минимальный шаг 1 кг; после успешной попытки автоматически +1 кг; сумма первых попыток ' +
      'рывка и толчка ≥ заявленного тотала − 20 кг. Взвешивание начинается за 2 ч до старта; при взвешивании ' +
      'за 2 ч опенер корректируется на −2%.',
    source:
      'strength-sport-attempts.engine.ts:17-20, 230-301; docs/TA-PLANNER-AUDIT-2026-11.md §6.9; IWF TCRR 2025 §6.6.2–6.6.5',
    level: 'expert',
  },
  {
    id: 'attempts-heuristics',
    section: 'attempts',
    title: 'Прыжки и opener — coaching heuristics',
    body:
      'Прыжок >6 кг в рывке при opener <140 кг и >8 кг в толчке — coaching heuristic (Everett 2016), не ' +
      'правило IWF. Opener <85% заявленного максимума или третья >105% — предупреждение о риске; ' +
      'консервативная схема — для первого старта.',
    source: 'strength-sport-attempts.engine.ts:246-264, 347-361; docs/TA-PLANNER-AUDIT-2026-11.md §6.6',
    level: 'method',
  },
  {
    id: 'attempts-success-bands',
    section: 'attempts',
    title: 'Зачёт попыток у медалистов — ориентир элиты',
    body:
      'IWF ЧМ 2011–2023 (Erdağı 2024): 1-я ~80–92% (рывок) / 81–92% (толчок), 2-я ~64–85% / 67–81%, ' +
      '3-я ~48–70% / 44–60%. Зачёт снижается от 1-й к 3-й; решают 2-я и 3-я попытки. Это групповые доли ' +
      'элиты, не прогноз конкретной попытки; для юношеских категорий — оговорка, что группы взрослые.',
    source:
      'strength-sport-attempts.engine.ts:36-180; strength-sport-evidence.ts (EVIDENCE_OPENER); docs/TA-PLANNER-TOP-GAP-ANALYSIS-2026-12.md §4.1',
    level: 'low',
  },

  // ——— autoregulation ———
  {
    id: 'auto-rpe-rir',
    section: 'autoregulation',
    title: 'RIR/RPE — ориентир, не замена весу',
    body:
      'RIR задаёт запас повторений в подходе; RPE = 10 − RIR. RIR/RPE валидированы для приседа и аксессуаров ' +
      '(Zourdos 2016), но не заменяют назначение веса по % ПМ: для ТА это ориентир усилия, а не автоправка.',
    source:
      'docs/TA-PLANNER-AUDIT-2026-11.md §6.8; strength-sport-ta-methodology.ts:63-71; strength-sport-progression.ts:101-104',
    level: 'method',
  },
  {
    id: 'auto-rpe-cap',
    section: 'autoregulation',
    title: 'RPE-cap: топ-сингл ≥ cap → вес −2.5%',
    body:
      'Если топ-сингл primary с RIR≤1 достигает RPE-cap (по умолчанию 9.5), вес снижается на 2.5% ' +
      '(округление к 2.5 кг). Это правило builder (MyStrengthBook) — эвристика, а не доказанный закон.',
    source:
      'strength-sport-builder.engine.ts:735-736, 1152-1160; strength-sport-planner-pro.engine.ts:66-75; docs/TA-PLANNER-AUDIT-2026-11.md §6.8',
    level: 'heuristic',
  },
  {
    id: 'auto-vbt-hrv',
    section: 'autoregulation',
    title: 'VBT и HRV — совет, не автоправка',
    body:
      'Потеря скорости 20% (VBT) — порог-эвристика приложения (не норма и не автоправка веса); HRV — ' +
      'только совет/advisory; ACWR и тренд e1RM по дневнику — эвристики/наблюдательные, не персональный прогноз.',
    source:
      'strength-sport-evidence.ts (EVIDENCE_VBT20, EVIDENCE_HRV, EVIDENCE_ACWR, EVIDENCE_E1RM); docs/TA-PLANNER-AUDIT-2026-11.md §6.8',
    level: 'heuristic',
  },
  {
    id: 'auto-trends-limits',
    section: 'autoregulation',
    title: 'Границы прогнозов: ACWR, e1RM и VBT-ошибка',
    body:
      'ACWR — сводка нагрузки за 21 день: резкий рост/падение — повод пересмотреть план, а не автокоррекция. ' +
      'VBT-прогноз 1RM рывка в малом исследовании подростков имел ошибку 2.6–4.1 кг; тренд e1RM — эвристика ' +
      'приложения, не персональный прогноз.',
    source:
      'docs/TA-PLANNER-TOP-GAP-ANALYSIS-2026-12.md §4.1; strength-sport-evidence.ts (EVIDENCE_ACWR, EVIDENCE_E1RM); docs/TA-PLANNER-AUDIT-2026-11.md §6.8',
    level: 'low',
  },

  // ——— special ———
  {
    id: 'special-women',
    section: 'special',
    title: 'Женщины: те же принципы, фазы — индивидуально',
    body:
      'Интенсивность/объём — те же принципы (Kraemer 2025). Фазовые коррекции по календарю по умолчанию не ' +
      'применяются: мета-анализ не находит систематического влияния фазы на силу (ES −0.06, McNulty 2020), ' +
      'РКИ фазовой периодизации различий не дал (D’Souza 2026). Режим «по симптомам» — авторегуляция по ' +
      'жалобам, не фазовая норма. После 5×5 у женщин больше утомления (McLellan 2018) — не добавлять объём.',
    source:
      'strength-sport-ta-female.engine.ts:57-60, 99-145; docs/TA-PLANNER-AUDIT-2026-11.md §6.7; strength-sport-ta-methodology.ts:93-102',
    level: 'low',
  },
  {
    id: 'special-women-screening',
    section: 'special',
    title: 'Женский скрининг: ферритин <40, RED-S, тазовое дно',
    body:
      'Ориентир ферритина <40 µg/L — повод проверить железо, дозу назначает врач. RED-S (IOC 2023): резкое ' +
      'снижение веса, отсутствие менструаций, усталость, частые переломы — к врачу. Недержание у ' +
      'тяжелоатлеток 36.6–54.1% — не норма, тазовое дно тренируется и лечится. ACL-риск именно в ножницах ' +
      'данными не подтверждён.',
    source:
      'strength-sport-ta-female.engine.ts:6-60, 147-175; docs/TA-SM-PLANNER-PRO-2026-12.md §9в; strength-sport-ta-methodology.ts:93-102',
    level: 'low',
  },
  {
    id: 'special-masters-juniors',
    section: 'special',
    title: 'Мастера 35+ и юниоры',
    body:
      'Мастера: IWF Masters с 35 лет, 5-летние группы; типично 3–4 сессии/нед по 1–2 ч (50+: cap 3/нед муж, ' +
      '4/нед жен); тейпер 5–9 дней, объём −40–45%; доля результата от 35 лет ≈0.947/0.952 в 40 и 0.723/0.604 ' +
      'в 60 (Huebner 2019) — ориентир, не норматив; данных о сетах/% для masters нет. Юниоры: техника и ' +
      'техническая готовность прежде веса.',
    source:
      'strength-sport-ta-masters.engine.ts:1-83; docs/TA-PLANNER-AUDIT-2026-11.md §6.7, §6.9; strength-sport-ta-methodology.ts:93-102',
    level: 'low',
  },

  // ——— strongman ———
  {
    id: 'strongman-format',
    section: 'strongman',
    title: 'Формат контеста определяет попытки',
    body:
      'Max-ивенты — 3 попытки; повторы/медли/высота — без попыток (рабочий ориентир 85% ПМ); покрышка — ' +
      'фиксированная масса снаряда, прогрессия повторами/сетами; йок — потолок 3–4×BW. Вес машины из ' +
      'контеста не становится рабочим весом: потолок снаряда 4×BW.',
    source:
      'strength-sport-ta-methodology.ts:104-113; docs/TA-SM-PLANNER-PRO-2026-12.md §2-4; strength-sport-event-types.ts',
    level: 'method',
  },
  {
    id: 'strongman-cessation',
    section: 'strongman',
    title: 'Cessation по ивентам',
    body:
      'Дней до старта прекратить тяжёлые: йок/камень/становая — 7; присед — 6; ' +
      'аксель-тяга/рама/хусафелл/колесо/щит — 6; лог/аксель-жим/фермер — 5; покрышка/броски — 4; сани — 3. ' +
      'Для мужчин cessationDaysFor добавляет +1 день к базе таблицы.',
    source:
      'strength-sport-taper.engine.ts:20-70, 147-153; docs/TA-PLANNER-AUDIT-2026-11.md §6.5; docs/TA-SM-PLANNER-PRO-2026-12.md §9в',
    level: 'low',
  },
  {
    id: 'strongman-phases-errors',
    section: 'strongman',
    title: '16 фаз и 18 тегов ошибок стронга',
    body:
      'SM_BIOMECH: 16 фаз — лог 4, йок 3, фермер 3, камень 3, хват, кор, кондиция. SM_ERROR_TAG_RU: 18 тегов ' +
      'ошибок (например, «Подсед вперёд», «Кругление на съёме», «Пропуск lap (рывок вверх)», «Мягкий brace»). ' +
      'Ориентиры: дип лога 8–12 см, lap 2 с; ошибка — повод снизить вес и взять коррекцию, а не «дожать».',
    source: 'strength-sport-sm-biomechanics.engine.ts:18-51, 357-389; strength-sport-sm-corrective.engine.ts:896-945',
    level: 'method',
  },

  // ——— evidence ———
  {
    id: 'evidence-levels',
    section: 'evidence',
    title: 'Шкала уровней доказательности',
    body:
      'Шесть уровней: высокий, средний, низкий, очень низкий, экспертное/правила, эвристика. Уровень относится ' +
      'к тегу/порогу, а не ко всему плану; для ТА большинство тегов — низкий или эвристика. ' +
      '«Экспертное/правила» — это IWF TCRR/правила федерации, а не доказательство эффекта.',
    source: 'strength-sport-evidence.ts:13-26; docs/TA-PLANNER-TOP-GAP-ANALYSIS-2026-12.md §4.2',
    level: 'method',
  },
  {
    id: 'evidence-registry',
    section: 'evidence',
    title: 'Реестр 9 тегов: откуда берутся строки',
    body:
      'Полный реестр — блок «Реестр доказательности» ниже: VBT20, ACWR, HRV, E1RM, TAPER, WEIGHT_CUT, POSE, ' +
      'BAR_PATH, OPENER — с источником, дизайном, уровнем, PMID и оговоркой. Строки строятся из ' +
      'strength-sport-evidence.ts; PMID-ы извлекаются из исходных source, а не переписываются вручную.',
    source: 'strength-sport-evidence.ts:28-93; docs/TA-PLANNER-TOP-GAP-ANALYSIS-2026-12.md §9.3',
    level: 'method',
  },
  {
    id: 'evidence-no-rct',
    section: 'evidence',
    title: 'Честные границы: РКИ в соревновательной ТА нет',
    body:
      'По тейперу/пику, выбору попыток, VBT-порогам в рывке/толчке, HRV-управлению, фазовой периодизации ' +
      'у элиты, мастерам/юниорам и весогонке прямых РКИ в соревновательной ТА нет — «нет данных». Часть ' +
      'параметров — настройки/эвристики приложения; пороги VBT 20% / ACWR / тренд e1RM — не автоправка веса ' +
      'и не персональный прогноз. Это образовательный ориентир, не медицинская рекомендация.',
    source:
      'docs/TA-PLANNER-TOP-GAP-ANALYSIS-2026-12.md §4.2; docs/TA-CONTENT-METHODOLOGY-2026-12.md §3; strength-sport-evidence.ts:1-7',
    level: 'no_data',
  },

  // ——— beginner ———
  {
    id: 'beginner-readiness',
    section: 'beginner',
    title: 'Готовность к полным движениям (IWF L1)',
    body:
      'Перед полными рывком и толчком — освоить power clean, power snatch, power jerk и snatch balance ' +
      '(4 обязательных пункта); overhead squat — рекомендательный маркер и не блокирует. Пока не готово — ' +
      'силовые варианты с лёгким весом. Это скрининг, не допуск к соревнованиям; технику контролирует тренер.',
    source: 'strength-sport-ta-readiness.engine.ts:1-54; docs/TA-PLANNER-AUDIT-2026-11.md §6.1',
    level: 'method',
  },
  {
    id: 'beginner-progression',
    section: 'beginner',
    title: 'Сначала техника и дневник, потом вес',
    body:
      'Старт 2 сессии/нед → 3 при переносимости, день отдыха между. Базовые 4×5, сложные 5×3; вес растёт, ' +
      'пока держится техника; частые максимальные синглы не рекомендуются. Ведите дневник подходов и RIR, ' +
      'чтобы видеть тренд, а не угадывать.',
    source:
      'docs/TA-PLANNER-AUDIT-2026-11.md §6.1; docs/TA-CONTENT-METHODOLOGY-2026-12.md §2.2; strength-sport-progression.ts:101-104',
    level: 'method',
  },
  {
    id: 'beginner-common-mistakes',
    section: 'beginner',
    title: 'Частые ошибки: вес раньше техники и гонка объёма',
    body:
      'Не форсировать вес на сломанной технике. Не гнать объём: «высокая» неделя ≥200 сетов и «низкая» ≤100 — ' +
      'ориентиры для подготовленных, а не цель новичка. Не добавлять объём «на всякий случай»; не превращать ' +
      'тейпер в обязательный ритуал (новичкам он почти не нужен) и не ждать от эвристик точного прогноза.',
    source:
      'docs/TA-PLANNER-AUDIT-2026-11.md §6.1, §6.2, §6.5; docs/TA-PLANNER-TOP-GAP-ANALYSIS-2026-12.md §4.2; strength-sport-ta-methodology.ts:44-52, 73-81',
    level: 'method',
  },
  {
    id: 'beginner-error-tags',
    section: 'beginner',
    title: 'Разбор ошибок по фазам и тегам',
    body:
      'В ТА — 16 слабых точек (рывок 5, взятие 3, толчок 3, присед 2, тяга 2, жим 1) с коррекциями; в стронге — ' +
      '16 фаз SM_BIOMECH и 18 тегов SM_ERROR_TAG_RU. Ошибка — повод снизить вес и сделать коррекцию, ' +
      'а не «дожать» повтор.',
    source:
      'strength-sport-weakpoint.ts:13-70; strength-sport-sm-biomechanics.engine.ts:51-276; strength-sport-sm-corrective.engine.ts:896-945',
    level: 'method',
  },
];

function extractPmids(source: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const match of source.matchAll(/\b\d{7,8}\b/g)) {
    const value = match[0];
    if (!seen.has(value)) {
      seen.add(value);
      out.push(value);
    }
  }
  return out;
}

function makeEvidenceRow(
  id: string,
  constName: string,
  label: string,
  tag: StrengthSportEvidenceTag,
  honesty: string,
): MgEvidenceRow {
  return {
    id,
    constName,
    label,
    level: tag.level,
    levelText: EVIDENCE_LEVEL_RU[tag.level],
    text: evidenceTagText(tag),
    pmids: extractPmids(tag.source),
    honesty,
    source: 'strength-sport-evidence.ts',
  };
}

export const MG_EVIDENCE_ROWS: MgEvidenceRow[] = [
  makeEvidenceRow(
    'VBT20',
    'EVIDENCE_VBT20',
    'VBT: потеря скорости 20% (velocity loss)',
    EVIDENCE_VBT20,
    'Порог 20% — эвристика приложения, не норма; доказательства из resistance training, не из соревновательной ТА; не автоправка веса.',
  ),
  makeEvidenceRow(
    'ACWR',
    'EVIDENCE_ACWR',
    'ACWR — отношение острой и хронической нагрузки',
    EVIDENCE_ACWR,
    'Эвристика приложения + наблюдательное исследование в элите ТА; РКИ в ТА нет; не автоправка веса.',
  ),
  makeEvidenceRow(
    'HRV',
    'EVIDENCE_HRV',
    'HRV-ориентированная авторегуляция',
    EVIDENCE_HRV,
    'Только совет (advisory), не автоправка веса; SR/MA по выносливости + малые наблюдения, для ТА не валидировано.',
  ),
  makeEvidenceRow(
    'E1RM',
    'EVIDENCE_E1RM',
    'Тренд e1RM по дневнику',
    EVIDENCE_E1RM,
    'Эвристика приложения + малое исследование VBT-прогноза у подростков; не персональный прогноз.',
  ),
  makeEvidenceRow(
    'TAPER',
    'EVIDENCE_TAPER',
    'Тейпер и пик (ТА и стронг)',
    EVIDENCE_TAPER,
    'РКИ в соревновательной ТА нет: диапазоны практики (опрос/SR/серия случаев); пик не гарантируется.',
  ),
  makeEvidenceRow(
    'WEIGHT_CUT',
    'EVIDENCE_WEIGHT_CUT',
    'Весогонка и взвешивание',
    EVIDENCE_WEIGHT_CUT,
    'Опрос/малые исследования/правила федерации; образовательно и предупреждения, не медицинская рекомендация.',
  ),
  makeEvidenceRow(
    'POSE',
    'EVIDENCE_POSE',
    'Видео-поза (оценка движения)',
    EVIDENCE_POSE,
    'Валидационные малые выборки; ориентир/тренд, не диагноз.',
  ),
  makeEvidenceRow(
    'BAR_PATH',
    'EVIDENCE_BAR_PATH',
    'Траектория штанги (барпас)',
    EVIDENCE_BAR_PATH,
    'Описательное исследование + валидации; единого «идеального» барпаса нет; оценка — ориентир от личного baseline, не «оптимальность».',
  ),
  makeEvidenceRow(
    'OPENER',
    'EVIDENCE_OPENER',
    'Стартовые попытки (opener)',
    EVIDENCE_OPENER,
    'Описательное + ретроспективные PL-аналогии; ориентир, не персональный прогноз.',
  ),
];

export function listMgEvidenceRows(): MgEvidenceRow[] {
  return MG_EVIDENCE_ROWS.slice();
}

function normalizeMg(value: string): string {
  return String(value ?? '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .trim();
}

function wordsOf(query: string): string[] {
  return normalizeMg(query).split(/\s+/).filter(Boolean);
}

function applyLimit<T>(items: T[], limit?: number): T[] {
  if (typeof limit === 'number' && Number.isFinite(limit)) {
    return items.slice(0, Math.max(0, Math.floor(limit)));
  }
  return items;
}

export interface MgSearchOptions {
  limit?: number;
}

/** Поиск по пунктам методики: регистр/ё→е, AND по словам, по title/body/source; пустой запрос → []. */
export function searchMgGuide(query: string, opts?: MgSearchOptions): MgGuideItem[] {
  const words = wordsOf(query);
  if (words.length === 0) return [];
  const matched = MG_GUIDE_ITEMS.filter((item) => {
    const haystack = normalizeMg(`${item.title} ${item.body} ${item.source}`);
    return words.every((word) => haystack.includes(word));
  });
  return applyLimit(matched, opts?.limit);
}

/** Поиск по строкам реестра доказательности (label/text/honesty/id/levelText); пустой запрос → []. */
export function searchMgEvidence(query: string): MgEvidenceRow[] {
  const words = wordsOf(query);
  if (words.length === 0) return [];
  return MG_EVIDENCE_ROWS.filter((row) => {
    const haystack = normalizeMg(`${row.id} ${row.label} ${row.text} ${row.honesty} ${row.levelText}`);
    return words.every((word) => haystack.includes(word));
  });
}

/**
 * Текст одного пункта методики для копирования: только существующие поля
 * (title/body/level/source), без новых утверждений. null/undefined → ''.
 */
export function mgGuideItemAsText(item: MgGuideItem | null | undefined): string {
  if (!item) return '';
  const lines: string[] = [];
  if (item.title) {
    const levelText = item.level ? MG_LEVEL_RU[item.level] : '';
    lines.push(levelText ? `${item.title} [${levelText}]` : String(item.title));
  }
  if (item.body) lines.push(String(item.body));
  if (item.source) lines.push(`Источник: ${item.source}`);
  return lines.join('\n').trim();
}

/** Текстовая версия справочника для печати/копирования (с оговоркой о границах). */
export function methodologyGuideAsText(): string {
  const lines: string[] = [];
  lines.push('Методика и доказательность ТА/стронга — методический ориентир приложения, не медицинская рекомендация.');
  lines.push(
    'Часть параметров — настройки/эвристики; РКИ в соревновательной ТА по большинству тем отсутствуют. PMID-ы приведены только в реестре доказательности из strength-sport-evidence.ts.',
  );
  for (const section of MG_SECTIONS) {
    const items = MG_GUIDE_ITEMS.filter((item) => item.section === section.id);
    lines.push('');
    lines.push(`## ${section.title}`);
    if (section.subtitle) lines.push(section.subtitle);
    for (const item of items) {
      const levelText = item.level ? ` [${MG_LEVEL_RU[item.level]}]` : '';
      lines.push(`- ${item.title}${levelText}: ${item.body} (источник: ${item.source})`);
    }
  }
  lines.push('');
  lines.push(`## Реестр доказательности (${MG_EVIDENCE_ROWS.length} тегов)`);
  for (const row of MG_EVIDENCE_ROWS) {
    const pmids = row.pmids.map((p) => `PMID ${p}`).join(', ');
    lines.push(`- ${row.label} [${row.levelText}]: ${row.text}${pmids ? ` · ${pmids}` : ''} · ${row.honesty}`);
  }
  lines.push('');
  lines.push(
    'Оговорка: методика — образовательный ориентир приложения; часть параметров — настройки/эвристики (РКИ в соревновательной ТА по большинству тем отсутствуют), не медицинская рекомендация.',
  );
  return lines.join('\n');
}
