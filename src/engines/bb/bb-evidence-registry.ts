/**
 * bb-evidence-registry.ts — единый реестр доказательности ББ-авто (M-02, 2026-12-21).
 *
 * Зачем: до этого «источник» методики был строкой-комментарием, а часть формулировок
 * устарела/переоценивала данные. Теперь у каждого методического утверждения/константы
 * есть id записи с уровнем доказательности и проверяемым идентификатором (PMID/DOI)
 * либо честной пометкой «эвристика/практика/нет данных». Реестр — чистые данные без
 * DOM и без времени выполнения: детерминизм сборки плана не страдает.
 *
 * Уровни (по навыку `research`):
 *  - meta       — систематический обзор / мета-анализ
 *  - rct        — рандомизированное контролируемое исследование
 *  - review     — повествовательный/umbrella-обзор
 *  - position   — консенсус/позиция сообщества/общества
 *  - practitioner — практическая методика/тренерская школа без прямых РКИ превосходства
 *  - heuristic  — инженерная/практическая эвристика проекта (не доказанный порог)
 *  - none       — данных нет (честно указываем)
 */

export type BBEvidenceLevel = 'meta' | 'rct' | 'review' | 'position' | 'practitioner' | 'heuristic' | 'none';

export interface BBEvidenceEntry {
  id: string;
  claimRu: string;
  level: BBEvidenceLevel;
  /** Короткая ссылка для печати/UI: автор, год, журнал. */
  citation?: string;
  pmid?: number;
  doi?: string;
  url?: string;
  /** Что именно это означает для плана (практический вывод). */
  implicationRu: string;
  /** Дата последней сверки реестра. */
  updatedAt: string;
}

export const BB_EVIDENCE_UPDATED_AT = '2026-12-21';

export const BB_EVIDENCE_REGISTRY: Readonly<Record<string, BBEvidenceEntry>> = Object.freeze({
  /* ── Объём и частота ──────────────────────────────────────────────── */
  volume_dose_response: {
    id: 'volume_dose_response',
    claimRu:
      'Недельный объём связан с гипертрофией градуированно: каждое доп. сечение ассоциировано с +0.37% прироста, high vs low — +3.9% (мета-регрессия 15 исследований).',
    level: 'meta',
    citation: 'Schoenfeld 2017, J Sports Sci',
    pmid: 27433992,
    doi: '10.1080/02640414.2016.1210197',
    implicationRu: 'Объём — главный управляемый рычаг, но связь нелинейная и индивидуальная.',
    updatedAt: BB_EVIDENCE_UPDATED_AT,
  },
  volume_start_range: {
    id: 'volume_start_range',
    claimRu:
      'Для тренированных 12–20 рабочих сетов на мышцу в неделю — защитимый стартовый диапазон; связь объём–гипертрофия нелинейная.',
    level: 'review',
    citation: 'Tsartsapakis 2026, J Funct Morphol Kinesiol (narrative review 2020–2026)',
    pmid: 43081354,
    doi: '10.3390/jfmk11040454',
    implicationRu: 'Показывать 12–20 как стартовый ориентир с оговоркой «индивидуально», а не как норму.',
    updatedAt: BB_EVIDENCE_UPDATED_AT,
  },
  volume_minimum: {
    id: 'volume_minimum',
    claimRu:
      'Umbrella-обзор 14 мета-анализов: не менее 10 сетов в неделю на мышечную группу оптимально для гипертрофии.',
    level: 'review',
    citation: 'Bernárdez-Vázquez 2022, Front Sports Act Living (umbrella review)',
    pmid: 35873210,
    doi: '10.3389/fspor.2022.949021',
    implicationRu: 'Нижняя граница ориентира; не заменяет индивидуальную калибровку MEV.',
    updatedAt: BB_EVIDENCE_UPDATED_AT,
  },
  frequency_volume_equated: {
    id: 'frequency_volume_equated',
    claimRu:
      'При уравненном недельном объёме частота тренировок мышцы значимо не меняет гипертрофию; без уравнения объёма более высокая частота даёт умеренное преимущество.',
    level: 'meta',
    citation: 'Schoenfeld 2019, J Sports Sci (25 исследований); Schoenfeld 2016, Sports Med',
    pmid: 30558493,
    doi: '10.1080/02640414.2018.1555906',
    implicationRu:
      'Частота — способ распределить объём и снизить утомление за сессию, а не отдельный «ключевой фактор».',
    updatedAt: BB_EVIDENCE_UPDATED_AT,
  },
  load_spectrum: {
    id: 'load_spectrum',
    claimRu:
      'Гипертрофия сходна при низких (≤60% 1ПМ) и высоких (>60% 1ПМ) нагрузках, если сеты выполняются близко к отказу; сила больше растёт от высоких нагрузок.',
    level: 'meta',
    citation: 'Schoenfeld 2017, J Strength Cond Res (21 исследование)',
    pmid: 28834797,
    doi: '10.1519/JSC.0000000000002200',
    implicationRu: 'Диапазоны 6–20+ повторов допустимы; высокие нагрузки — приоритет для силы/гибрида.',
    updatedAt: BB_EVIDENCE_UPDATED_AT,
  },
  sets_quantify_volume: {
    id: 'sets_quantify_volume',
    claimRu:
      'Общее число сетов, выполненных до отказа или близко к нему в диапазоне 6–20+ повторов, — адекватный способ quantификации объёма гипертрофии.',
    level: 'review',
    citation: 'Baz-Valle 2021, J Strength Cond Res (systematic review)',
    pmid: 30063555,
    doi: '10.1519/JSC.0000000000002776',
    implicationRu: 'Учитываем рабочие сеты, а не только тоннаж; warm-up не смешиваем с рабочими.',
    updatedAt: BB_EVIDENCE_UPDATED_AT,
  },

  /* ── Усилие, отдых, ауторегуляция ─────────────────────────────────── */
  proximity_to_failure: {
    id: 'proximity_to_failure',
    claimRu:
      'Отказ не обязателен для гипертрофии: преимущество «до отказа» vs «не до отказа» тривиально (ES 0.19, 95% CI 0.00–0.37), а мгновенный отказ не превосходит не-отказ (ES 0.12, −0.13–0.37).',
    level: 'meta',
    citation: 'Refalo 2023, Sports Med (15 исследований)',
    pmid: 36334240,
    doi: '10.1007/s40279-022-01784-y',
    implicationRu: 'Цели RIR 1–3 по умолчанию; отказ — опция, не догма.',
    updatedAt: BB_EVIDENCE_UPDATED_AT,
  },
  rir_dose_response: {
    id: 'rir_dose_response',
    claimRu:
      'Мета-регрессии: гипертрофия улучшается при сетах ближе к отказу; сила сходна в широком диапазоне RIR; анализ исследовательский, точная зависимость не установлена.',
    level: 'meta',
    citation: 'Robinson 2024, Sports Med (meta-regressions; exploratory)',
    pmid: 38970765,
    doi: '10.1007/s40279-024-02069-2',
    implicationRu: 'RIR-цели и мониторинг, но без жёстких «доказанных» порогов и с поправкой на ошибку оценки RIR.',
    updatedAt: BB_EVIDENCE_UPDATED_AT,
  },
  rpe_rir_validity: {
    id: 'rpe_rir_validity',
    claimRu:
      'RPE/RIR-шкала — валидный инструмент мониторинга и назначения нагрузки; RPE-программы сопоставимы с процентными при равных сетах/повторах.',
    level: 'review',
    citation: 'Helms 2016, Strength Cond J; Helms 2018, Front Physiol (RCT)',
    pmid: 29628895,
    doi: '10.3389/fphys.2018.00247',
    implicationRu:
      'RIR в плане и дневнике — основа ауторегуляции; оценка RIR имеет погрешность (обучать/уточнять по факту).',
    updatedAt: BB_EVIDENCE_UPDATED_AT,
  },
  rest_intervals: {
    id: 'rest_intervals',
    claimRu:
      'Байесовский мета-анализ 9 исследований: небольшое преимущество отдыха >60 с; при отдыхе >90 с значимых различий не обнаружено; гетерогенность высокая. РКИ: 3 мин > 1 мин для силы и гипертрофии квадрицепса.',
    level: 'meta',
    citation: 'Singer 2024, Front Sports Act Living; Schoenfeld 2016, J Strength Cond Res',
    pmid: 39205815,
    doi: '10.3389/fspor.2024.1429789',
    implicationRu: 'База — 90–180 с; короткие паузы в памп-методиках — осознанный компромисс плотности.',
    updatedAt: BB_EVIDENCE_UPDATED_AT,
  },
  vbt_optional: {
    id: 'vbt_optional',
    claimRu:
      'Скоростная потеря 25–40% обсуждается как маркер близости к отказу; VBT-пороги не доказали превосходства над RIR для гипертрофии.',
    level: 'review',
    citation: 'Tsartsapakis 2026, J Funct Morphol Kinesiol (narrative review)',
    pmid: 43081354,
    doi: '10.3390/jfmk11040454',
    implicationRu: 'VBT-вход — опциональная подсказка, а не обязательный контур.',
    updatedAt: BB_EVIDENCE_UPDATED_AT,
  },

  /* ── Периодизация, делод, амплитуда, методики ─────────────────────── */
  periodization_hypertrophy: {
    id: 'periodization_hypertrophy',
    claimRu:
      'При уравненном объёме периодизация не меняет гипертрофию (ES 0.13, ns), но улучшает 1ПМ (ES 0.31); undulating > linear для 1ПМ у тренированных (ES 0.61). LP и UP сопоставимы по составу тела.',
    level: 'meta',
    citation: 'Moesgaard 2022, Sports Med (35 исследований); Zhang 2026, Front Public Health (29 исследований)',
    pmid: 35044672,
    doi: '10.1007/s40279-021-01636-1',
    implicationRu:
      'DUP — предпочтение для силы/гибрида; для гипертрофии честно: не обязательный драйвер при равном объёме.',
    updatedAt: BB_EVIDENCE_UPDATED_AT,
  },
  deload_weak_evidence: {
    id: 'deload_weak_evidence',
    claimRu:
      'РКИ на 19 нетренированных мужчинах: уменьшение объёма/частоты на 4 и 8 неделях не ухудшило гипертрофию/выносливость. РКИ у тренированных с разными протоколами делода — нет данных.',
    level: 'rct',
    citation: 'Pancar 2026, Sci Rep (n=19, untrained, within-subject)',
    pmid: 41730991,
    doi: '10.1038/s41598-026-40612-5',
    implicationRu:
      'Делод — инструмент управления утомлением с низким уровнем доказательности, не «доказанная необходимость».',
    updatedAt: BB_EVIDENCE_UPDATED_AT,
  },
  acwr_heuristic: {
    id: 'acwr_heuristic',
    claimRu:
      'ACWR (острое/хроническое отношение нагрузки) — практическая эвристика мониторинга нагрузки; доказательной валидации как медицинского предиктора травм нет.',
    level: 'heuristic',
    implicationRu: 'Показывать как подсказку «эвристика», не как медицинский порог и не как автоматический запрет.',
    updatedAt: BB_EVIDENCE_UPDATED_AT,
  },
  rom_lengthened_partials: {
    id: 'rom_lengthened_partials',
    claimRu:
      'Данные по частичной амплитуде в длинном положении смешанные: у нетренированных женщин — региональный плюс (Pedrosa 2022); у тренированных в верхнем теле — сходные адаптации с полной амплитудой (Wolf 2025); в сгибателях локтя — скромное преимущество в одной точке, сила лучше при полной амплитуде (Havers 2025).',
    level: 'rct',
    citation: 'Pedrosa 2022, Eur J Sport Sci; Wolf 2025, PeerJ; Havers 2025, Eur J Sport Sci',
    pmid: 39959841,
    doi: '10.7717/peerj.18904',
    implicationRu: 'Полная амплитуда — дефолт; растянутые частичные — опция/акцент без обещания превосходства.',
    updatedAt: BB_EVIDENCE_UPDATED_AT,
  },
  exercise_order_small_effect: {
    id: 'exercise_order_small_effect',
    claimRu:
      'Порядок упражнений, время дня и тип периодизации не влияют напрямую на величину гипертрофии; первое упражнение выигрывает в силе.',
    level: 'review',
    citation: 'Bernárdez-Vázquez 2022, Front Sports Act Living (umbrella review)',
    pmid: 35873210,
    doi: '10.3389/fspor.2022.949021',
    implicationRu: 'Приоритетные мышцы — раньше в своей группе; не продавать порядок как «рост».',
    updatedAt: BB_EVIDENCE_UPDATED_AT,
  },
  advanced_methods_no_superiority: {
    id: 'advanced_methods_no_superiority',
    claimRu:
      'Продвинутые методы (дроп-сеты, rest-pause, cluster, BFR, VBT и др.) дают контекстные различия, но обзоры не показывают общего превосходства над базовыми переменными; качество доказательств низкое.',
    level: 'review',
    citation:
      'Rios 2026, Sports (narrative, 40 исследований); Pang 2026, Life (umbrella 33 обзора, 30/33 критически низкое доверие)',
    pmid: 42646886,
    doi: '10.3390/sports14080348',
    implicationRu: 'Методики — инструменты плотности/комфорта/приоритизации с честной пометкой уровня.',
    updatedAt: BB_EVIDENCE_UPDATED_AT,
  },
  mev_landmarks_heuristic: {
    id: 'mev_landmarks_heuristic',
    claimRu:
      'MEV/MAV/MRV — практическая рамка (Israetel) для стартовых ориентиров объёма; прямых РКИ-валидированных «порогов» для конкретных мышц нет.',
    level: 'heuristic',
    implicationRu: 'Диапазоны и капы — эвристика с индивидуальной калибровкой, а не медицинская норма.',
    updatedAt: BB_EVIDENCE_UPDATED_AT,
  },

  /* ── Методики (METHODOLOGY_SPECS) ─────────────────────────────────── */
  meth_compound_first: {
    id: 'meth_compound_first',
    claimRu:
      'Базовые многосуставные первыми, изоляция после; порядок почти не влияет на гипертрофию, но первое упражнение сильнее растёт в силе.',
    level: 'review',
    citation: 'Bernárdez-Vázquez 2022, Front Sports Act Living; Nunes 2020 (pubmed 32077380)',
    pmid: 35873210,
    implicationRu: 'Тяжёлая база первой — для силы/техники; порядок не «магия роста».',
    updatedAt: BB_EVIDENCE_UPDATED_AT,
  },
  meth_pre_exhaust: {
    id: 'meth_pre_exhaust',
    claimRu:
      'Предутомление (изоляция перед базой) не усиливает стимул в 12-недельных сравнениях; вес базы −10% при реальной изоляции впереди — инструмент ощущения мышцы/техники.',
    level: 'practitioner',
    citation: 'Gentil 2014 (pubmed 25092528); Augustsson 2003 (снижение веса базы) — из исходного evidence-спека',
    implicationRu: 'Не обещать «больше роста»; honestNote уже говорит об этом.',
    updatedAt: BB_EVIDENCE_UPDATED_AT,
  },
  meth_post_exhaust: {
    id: 'meth_post_exhaust',
    claimRu:
      'Добивка изоляцией после базы — способ добрать объём за то же время; при равном числе сетов стимул сопоставим с обычным порядком.',
    level: 'review',
    citation: 'Rios 2026, Sports; Sødal 2023 (drop-set ≈ traditional, из evidence-спека)',
    pmid: 42646886,
    doi: '10.3390/sports14080348',
    implicationRu: 'Инструмент плотности/бюджета времени, без обещания превосходства.',
    updatedAt: BB_EVIDENCE_UPDATED_AT,
  },
  meth_mountain_dog: {
    id: 'meth_mountain_dog',
    claimRu:
      'Фазовая структура дня (активация → база → памп → loaded stretch, Mountain Dog) — практическая школа; отдельного преимущества в гипертрофии при равном объёме не показано.',
    level: 'practitioner',
    citation: 'John Meadows (Mountain Dog); Bernárdez-Vázquez 2022 (exercise order)',
    implicationRu: 'Помечать как практику, а не доказанный протокол.',
    updatedAt: BB_EVIDENCE_UPDATED_AT,
  },
  meth_fst7: {
    id: 'meth_fst7',
    claimRu:
      'FST-7 (7-сетовый финишер, короткие паузы) — способ добрать объём мышцы за короткое время; при равном объёме не превосходит обычный тренинг.',
    level: 'practitioner',
    citation: 'Hany Rambod (FST-7); Rios 2026, Sports (обзор методов)',
    pmid: 42646886,
    doi: '10.3390/sports14080348',
    implicationRu: 'Гейт enhanced/без joint-guard и проверка влезания в MRV недели; честная оговорка.',
    updatedAt: BB_EVIDENCE_UPDATED_AT,
  },
  meth_hyperemia: {
    id: 'meth_hyperemia',
    claimRu:
      'Памп-подходы и короткие паузы (−15 с, пол 45 с) — про ощущение и плотность; отдых >60 с в мета-анализе 2024 даёт чуть больше гипертрофии.',
    level: 'meta',
    citation: 'Singer 2024, Front Sports Act Living (Bayesian meta-analysis)',
    pmid: 39205815,
    doi: '10.3389/fspor.2024.1429789',
    implicationRu: 'Плотность — осознанный компромисс, не «больше роста».',
    updatedAt: BB_EVIDENCE_UPDATED_AT,
  },
  meth_hit_heavy_duty: {
    id: 'meth_hit_heavy_duty',
    claimRu:
      'HIT/Heavy Duty (1–2 предельных сета, длинный отдых) экономит время; при равном недельном объёме не превосходит классику и требует прогрессивного перегруза.',
    level: 'practitioner',
    citation: 'Dorian Yates HIT; Mentzer; Schoenfeld 2017 volume dose-response',
    pmid: 27433992,
    doi: '10.1080/02640414.2016.1210197',
    implicationRu: 'Низкообъёмный инструмент с пометкой практики; внимание к усталости/технике.',
    updatedAt: BB_EVIDENCE_UPDATED_AT,
  },
  meth_smh_lengthened: {
    id: 'meth_smh_lengthened',
    claimRu:
      'Растянутые частичные и акцент на длинной позиции: данные смешанные — региональная польза у нетренированных (Pedrosa 2022), сходство с полной амплитудой у тренированных в верхнем теле (Wolf 2025), скромный/неоднородный эффект в сгибателях локтя (Havers 2025).',
    level: 'rct',
    citation: 'Pedrosa 2022 (PMID 33977835); Wolf 2025 (PMID 39959841); Havers 2025 (PMID 41247250)',
    pmid: 39959841,
    doi: '10.7717/peerj.18904',
    implicationRu:
      'Полная амплитуда — дефолт; lengthened partials — опция/акцент, не «мета-анализ доказал преимущество».',
    updatedAt: BB_EVIDENCE_UPDATED_AT,
  },
  meth_myo_rep_match: {
    id: 'meth_myo_rep_match',
    claimRu:
      'Myo-rep match (активационный сет + мини-сеты) — тайм-эффективный практический метод; строгих доказательств «вдвое быстрее без потери результата» нет.',
    level: 'practitioner',
    citation: 'Børge Fagerli Myo-Reps; Rios 2026, Sports',
    pmid: 42646886,
    doi: '10.3390/sports14080348',
    implicationRu: 'Честная оговорка: метод практики/плотности, а не доказанное превосходство.',
    updatedAt: BB_EVIDENCE_UPDATED_AT,
  },

  /* ── Состав тела, питание, женщинам, PED, контест ─────────────────── */
  protein_target: {
    id: 'protein_target',
    claimRu:
      'При добавке белка прирост FFM +0.30 кг; выше ~1.62 г/кг/сут дополнительного прироста FFM нет. Для рекомпозиции ориентир ~1.6–2.4 г/кг/сут.',
    level: 'meta',
    citation: 'Morton 2018, Br J Sports Med (meta-regression); Naddafha 2026, J Int Soc Sports Nutr (review)',
    pmid: 28698222,
    doi: '10.1136/bjsports-2017-097608',
    implicationRu: 'Диапазон 1.6–2.4 г/кг — ориентир, не персональное назначение; связывать с дневником питания.',
    updatedAt: BB_EVIDENCE_UPDATED_AT,
  },
  energy_surplus_unknown: {
    id: 'energy_surplus_unknown',
    claimRu:
      'Конкретный «оптимальный» профицит калорий для гипертрофии не валидирован в RT-популяции; цифры 250–500 ккал — практическая эвристика, не установленный оптимум.',
    level: 'review',
    citation: 'Slater 2019, Front Nutr (narrative review)',
    pmid: 31482093,
    doi: '10.3389/fnut.2019.00131',
    implicationRu: 'Убрать формулировку «оптимальный рост»; показывать как ориентир с «точный оптимум неизвестен».',
    updatedAt: BB_EVIDENCE_UPDATED_AT,
  },
  body_recomposition: {
    id: 'body_recomposition',
    claimRu:
      'Рекомпозиция возможна при силовых тренировках, белке ~1.6–2.4 г/кг и умеренном дефиците; эффекты наибольшие у нетренированных/с высокой жировой массой и скромные у тренированных/стройных.',
    level: 'review',
    citation: 'Naddafha 2026, J Int Soc Sports Nutr (structured narrative review)',
    pmid: 43007655,
    doi: '10.1080/15502783.2026.2743880',
    implicationRu: 'Ожидания — честные, мониторинг состава тела; без обещаний «минус жир плюс мышцы всем».',
    updatedAt: BB_EVIDENCE_UPDATED_AT,
  },
  deficit_rate: {
    id: 'deficit_rate',
    claimRu:
      'Потеря 0.5–1%/массы тела в неделю рекомендуется для сохранения мышц; в РКИ 0.7%/нед сохраняло/прибавляло LBM (+2.1%), тогда как быстрое снижение — нет (−0.2%).',
    level: 'rct',
    citation: 'Garthe 2011, Int J Sport Nutr Exerc Metab (RCT, n=24); Helms 2014, J Int Soc Sports Nutr',
    pmid: 21558571,
    doi: '10.1123/ijsnem.21.2.97',
    implicationRu: 'Guardrail темпа дефицита в плане; не медицинское назначение.',
    updatedAt: BB_EVIDENCE_UPDATED_AT,
  },
  menstrual_cycle: {
    id: 'menstrual_cycle',
    claimRu:
      'Влияние фазы менструального цикла на результативность тривиально/неоднородно, качество доказательств низкое; рекомендован индивидуальный подход, а не универсальная поправка.',
    level: 'meta',
    citation: 'McNulty 2020, Sports Med (low-quality evidence)',
    pmid: 32661839,
    doi: '10.1007/s40279-020-01393-7',
    implicationRu: 'Лютеиновая ×0.95 — opt-in эвристика, не автоматическая поправка.',
    updatedAt: BB_EVIDENCE_UPDATED_AT,
  },
  ped_testosterone_effects: {
    id: 'ped_testosterone_effects',
    claimRu:
      'РКИ 43 мужчин: 600 мг тестостерона энантата/нед 10 нед + тренировки → наибольший прирост FFM (+6.1 кг) и силы; без тренировок — тоже рост мышц/силы (коротко, малая выборка; вред не оценивался).',
    level: 'rct',
    citation: 'Bhasin 1996, N Engl J Med',
    pmid: 8637535,
    doi: '10.1056/NEJM199607043350101',
    implicationRu: 'Контекст эффекта, не руководство к дозированию/оптимизации.',
    updatedAt: BB_EVIDENCE_UPDATED_AT,
  },
  ped_harms: {
    id: 'ped_harms',
    claimRu:
      'Endocrine Society statement: вред здоровью от PED реален, большинство пользователей — не элитные спортсмены, представление о «безопасности/управляемости» ошибочно.',
    level: 'position',
    citation: 'Pope 2014, Endocr Rev (Endocrine Society scientific statement)',
    pmid: 24423981,
    doi: '10.1210/er.2013-1058',
    implicationRu:
      'PED-слой — harm-reduction и предупреждения, не назначение доз; женская безопасность и гейт <18 сохраняются.',
    updatedAt: BB_EVIDENCE_UPDATED_AT,
  },
  creatine: {
    id: 'creatine',
    claimRu:
      'Креатин: ISSN position stand — безопасен и эффективен, повышает внутримышечный креатин и адаптации к высокоинтенсивным тренировкам.',
    level: 'position',
    citation: 'Kreider 2017, J Int Soc Sports Nutr (ISSN position stand)',
    pmid: 28615996,
    doi: '10.1186/s12970-017-0173-z',
    implicationRu: 'Можно упоминать как БАД с доказательной базой вне плана дозирования PED.',
    updatedAt: BB_EVIDENCE_UPDATED_AT,
  },
  contest_peak_week_unknown: {
    id: 'contest_peak_week_unknown',
    claimRu:
      'Дегидратация и электролитные манипуляции в финальные дни могут быть опасны и не улучшить внешний вид; карб-лоадинг теоретичен и малоизучен; риск РПП в эстетических видах спорта требует доступа к специалистам. «Пик-неделя» как гарантия — нет данных.',
    level: 'review',
    citation: 'Helms 2014, J Int Soc Sports Nutr (evidence-based prep recommendations)',
    pmid: 24864135,
    doi: '10.1186/1550-2783-11-20',
    implicationRu: 'Явные предупреждения в контест-препе и ярлык «нет данных/индивидуально» для peak week.',
    updatedAt: BB_EVIDENCE_UPDATED_AT,
  },
  contest_bodybuilding_periods: {
    id: 'contest_bodybuilding_periods',
    claimRu:
      'Обзор 14 исследований практик бодибилдеров: 4 периода (межсезонье, предсоревновательный, пик-неделя, пост-соревновательный); в межсезонье выше нагрузки, меньше повторов, длиннее отдых, чем перед стартом.',
    level: 'review',
    citation: 'Alves 2020, Sports (narrative review)',
    pmid: 33218168,
    doi: '10.3390/sports8110149',
    implicationRu: 'Ориентир для структуры преп-цикла, но не доказательство конкретных протоколов.',
    updatedAt: BB_EVIDENCE_UPDATED_AT,
  },
  luteal_volume_heuristic: {
    id: 'luteal_volume_heuristic',
    claimRu:
      'Автоматическое снижение объёма в лютеиновую фазу (×0.95) — эвристика проекта, не выведенная из мета-анализа (см. menstrual_cycle).',
    level: 'heuristic',
    citation: 'McNulty 2020 (PMID 32661839) — индивидуальный подход',
    pmid: 32661839,
    implicationRu: 'По умолчанию множитель 1.0; включение — только осознанным opt-in.',
    updatedAt: BB_EVIDENCE_UPDATED_AT,
  },
  cardio_guardrail_heuristic: {
    id: 'cardio_guardrail_heuristic',
    claimRu:
      'Универсальной «доказанной» дозы кардио для гипертрофии/сушки нет: кардио — инструмент расхода энергии и здоровья, дозируется индивидуально с учётом восстановления; конкретные минуты/шаги — практическая эвристика.',
    level: 'heuristic',
    implicationRu:
      'Показывать ориентир как эвристику для cut/recomp и «нет данных» для универсальной дозы; не медицинское назначение.',
    updatedAt: BB_EVIDENCE_UPDATED_AT,
  },
  deficit_guardrail: {
    id: 'deficit_guardrail',
    claimRu:
      'Темп снижения веса 0.5–1%/нед рекомендуется для сохранения мышц (Garthe 2011 — 0.7%/нед; Helms 2014 — 0.5–1%/нед).',
    level: 'rct',
    citation: 'Garthe 2011 (PMID 21558571); Helms 2014 (PMID 24864135)',
    pmid: 21558571,
    implicationRu: 'Guardrail темпа дефицита в UI/плане, не персональное назначение.',
    updatedAt: BB_EVIDENCE_UPDATED_AT,
  },
});

/** Алиас → канонический id реестра (для старых строк evidence/методик). */
export const BB_EVIDENCE_ALIASES: Readonly<Record<string, string>> = Object.freeze({
  compound_first: 'meth_compound_first',
  pre_exhaust: 'meth_pre_exhaust',
  post_exhaust: 'meth_post_exhaust',
  mountain_dog: 'meth_mountain_dog',
  fst7: 'meth_fst7',
  hyperemia: 'meth_hyperemia',
  hit_heavy_duty: 'meth_hit_heavy_duty',
  smh_lengthened: 'meth_smh_lengthened',
  myo_rep_match: 'meth_myo_rep_match',
});

export function bbEvidenceEntry(id: string | null | undefined): BBEvidenceEntry | null {
  if (!id) return null;
  const key = BB_EVIDENCE_ALIASES[id] || id;
  return BB_EVIDENCE_REGISTRY[key] || null;
}

export function bbEvidenceLevelLabelRu(level: BBEvidenceLevel): string {
  switch (level) {
    case 'meta':
      return 'мета-анализ / систематический обзор';
    case 'rct':
      return 'РКИ';
    case 'review':
      return 'обзор (низкий/умеренный)';
    case 'position':
      return 'позиция/консенсус';
    case 'practitioner':
      return 'практика (без доказанного превосходства)';
    case 'heuristic':
      return 'эвристика проекта';
    case 'none':
    default:
      return 'нет данных';
  }
}

export function bbEvidenceLevelLabelEn(level: BBEvidenceLevel): string {
  switch (level) {
    case 'meta':
      return 'meta-analysis / systematic review';
    case 'rct':
      return 'RCT';
    case 'review':
      return 'review (low/moderate certainty)';
    case 'position':
      return 'position/consensus statement';
    case 'practitioner':
      return 'practitioner method (no proven superiority)';
    case 'heuristic':
      return 'project heuristic';
    case 'none':
    default:
      return 'no data';
  }
}

export function bbEvidenceCitation(e: BBEvidenceEntry): string {
  const parts: string[] = [];
  if (e.citation) parts.push(e.citation);
  if (e.pmid) parts.push(`PMID ${e.pmid}`);
  if (e.doi) parts.push(`doi:${e.doi}`);
  if (e.url) parts.push(e.url);
  return parts.join('; ') || 'источник не указан';
}

export function bbEvidenceSourceLine(id: string): string {
  const e = bbEvidenceEntry(id);
  if (!e) return `нет данных [${id}]`;
  return `${bbEvidenceLevelLabelRu(e.level)}: ${e.claimRu} (${bbEvidenceCitation(e)})`;
}

export function bbEvidenceIdsForMethodology(id: string): string[] {
  return bbEvidenceEntry(id) ? [BB_EVIDENCE_ALIASES[id] || id] : [];
}

export const BB_EVIDENCE_IDS: string[] = Object.keys(BB_EVIDENCE_REGISTRY);
