/** ARM EN словарь — партиция eng-10. Ключ: точная русская строка, значение: перевод. */
const DICT: Record<string, string> = {
  'StrengthLog 8-week (стол + база)': 'StrengthLog 8-week (table + base)',
  'Ф1 RPE 7–8, Ф2 RPE 8–9': 'Phase 1 RPE 7–8, Phase 2 RPE 8–9',
  'Объём −1 сет на базе в Ф2, специфика не режется': 'Volume −1 set on the base in Phase 2, specificity is not cut',
  'Ф1 (1–4) база умеренно, Ф2 (5–8) +5–10% на базе при закрытых повторах. Стол 1×/нед 20–30 мин не в отказ.':
    'Phase 1 (1–4) moderate base, Phase 2 (5–8) +5–10% on the base when reps are completed. Table 1×/wk 20–30 min not to failure.',
  'Table-Ready 12-week (сухожилия → стол)': 'Table-Ready 12-week (tendons → table)',
  'Ф1 RPE 6–7, Ф2 RPE 7–8, Ф3 RPE 9 (+isometrics)': 'Phase 1 RPE 6–7, Phase 2 RPE 7–8, Phase 3 RPE 9 (+isometrics)',
  'W12: объём −40%, интенсивность держать, без максимума': 'W12: volume −40%, keep intensity, no max',
  'Ф1 2×/нед tendon conditioning + лёгкий стол; Ф2 3×/нед нагрузка паттернов; Ф3 table-power (взрыв + pin-hold 10–15с).':
    'Phase 1 2×/wk tendon conditioning + light table; Phase 2 3×/wk pattern loading; Phase 3 table-power (explosive + pin-hold 10–15s).',
  'По заданию: failure значит failure, RIR значит RIR': 'As prescribed: failure means failure, RIR means RIR',
  'К 7-й нед (старт): день 1 −10%, день 2 −30%': 'By week 7 (start): day 1 −10%, day 2 −30%',
  'Верховик: пронация + rising + back pressure. Стол 1×/нед жёстко, после зала (уставшим — как в бою).':
    'Toproll: pronation + rising + back pressure. Table 1×/wk hard, after the gym (fatigued — like in a bout).',
  'СРЦ №4 верховик (12 микроциклов, силовой)': 'SRC #4 toproll (12 microcycles, strength)',
  'Силовой: разминка/заминка ≤6 повт, волна нагрузки': 'Strength: warm-up/cool-down ≤6 reps, load wave',
  'Каждая 4-я — делоад; микровеса': 'Every 4th — deload; microweights',
  'Пн Вт Чт Сб. Вариативность + волнообразное циклирование. Точность ПМ 1–3 кг. Требует блок + ременная/толстая/угловая ручки.':
    'Mon Tue Thu Sat. Variability + wave cycling. 1RM accuracy 1–3 kg. Requires a block + strap/thick/angle handles.',
  'Кузница/Антонов (6 база + 8 предсоревн)': 'Kuznitsa/Antonov (6 base + 8 pre-contest)',
  'База RPE 7, предсоревн RPE 8–9': 'Base RPE 7, pre-contest RPE 8–9',
  'W14 лёгкая; для 1р–КМС→МС без слабых мест': 'W14 light; for 1st category–CMS→MS with no weak points',
  'База 6н 3×/нед → предсоревн+соревн 8н 4×/нед. МСМК — только индивидуально.':
    'Base 6 wks 3×/wk → pre-contest+contest 8 wks 4×/wk. MSIC — individual only.',
  'Доброрезов 12-мес (12+12+8+12)': 'Dobrorezov 12-month (12+12+8+12)',
  'Подгот RPE 6–7 → база 7–8 → сила 8–9 → специализация по технике':
    'Prep RPE 6–7 → base 7–8 → strength 8–9 → technique specialization',
  'Делоад каждая 4-я внутри блоков': 'Deload every 4th within blocks',
  'Годичный каркас нач→сред: подгот 12 + база 12 + сила 8 + специализация 12. Для годового плана.':
    'Annual framework beginner→intermediate: prep 12 + base 12 + strength 8 + specialization 12. For an annual plan.',
  'Grinder Hybrid 12 (full-body + хват)': 'Grinder Hybrid 12 (full-body + grip)',
  'W1–4 объём, W5–8 топ-сеты 3–5, W9–12 дубли/синглы': 'W1–4 volume, W5–8 top sets 3–5, W9–12 doubles/singles',
  'W12 тест-неделя опционально: RT max, Hub hold, Farmer hold': 'W12 test week optional: RT max, Hub hold, Farmer hold',
  'Pull+хват / Ноги+хват / Push+хват + 1–2 grip-mini. Плюс дефицит/блоки/темп в силе.':
    'Pull+grip / Legs+grip / Push+grip + 1–2 grip-mini. Plus deficit/blocks/tempo in strength.',
  'Рабочий RPE 7–8, вызов — негативы/партиалы': 'Working RPE 7–8, challenge — negatives/partials',
  'W4 и W8: −40% объёма, без max и негативов': 'W4 and W8: −40% volume, no max and no negatives',
  'База объёма + пик интенсивности. Эспандеры на разгибатели каждую сессию. Щипок/толстый гриф — обязательная подсобка, не аксессуар.':
    'Volume base + intensity peak. Extensor grippers every session. Pinch/thick bar — mandatory assistance, not an accessory.',
  'Н9–11 скоростные закрытия + удержания-изометрии 5–8с RPE 9–10': 'W9–11 speed closes + isometric holds 5–8s RPE 9–10',
  'W4/W8/W12 делоады −40%; тест после 48–72ч отдыха': 'W4/W8/W12 deloads −40%; test after 48–72h rest',
  'Сертификационный трек. Тяжёлые/объёмные дни при 3×/нед. Мел — магнезия, не жидкий (правила IronMind).':
    'Certification track. Heavy/volume days at 3×/wk. Chalk — magnesium, not liquid (IronMind rules).',
  'Н1 перегрузка RPE 8–9 11 сессий утро/вечер, Н2 откат −60%':
    'W1 overload RPE 8–9, 11 sessions morning/evening, W2 rollback −60%',
  'Н2 1–2 хвата/нед; ретест на 10–14 день': 'W2 1–2 grip sessions/wk; retest on day 10–14',
  'Только продвинутый/на курс с чистыми ЦНС/сухожилиями. Специализация — один домен, остальное поддержка.':
    'Advanced only / on cycle with clean CNS/tendons. Specialization — one domain, the rest is support.',
  'Brzenk 1+1 (стол + лёгкий зал)': 'Brzenk 1+1 (table + light gym)',
  'Стол ~1ч все углы не в отказ; зал 1×10–12 легко': 'Table ~1h all angles not to failure; gym 1×10–12 easy',
  'Последний жёсткий стол за 2 нед, лёгкий зал до −1 нед': 'Last hard table 2 wks out, light gym until −1 wk',
  'Минимализм элиты: сила — на столе, зал — ровный. Генетика/техника > объёма. Не для новичков без базы.':
    'Elite minimalism: strength at the table, gym steady. Genetics/technique > volume. Not for beginners without a base.',
  'Ларратт (стол 2× + кровоток)': 'Larratt (table 2× + blood flow)',
  'Стол макс 2×; вне стола кровоток ~100 повт × ~9 кг': 'Table max 2×; off-table blood flow ~100 reps × ~9 kg',
  'Без PR в цикле; 17–18 тяжёлых синглов (высокая/низкая пронация + кистевой подъём) только свежими':
    'No PR in the cycle; 17–18 heavy singles (high/low pronation + wrist rise) only fresh',
  'Восходящее давление/пронация/давление спиной/кистевой подъём + большой палец. Тыквенная рука при однополом зачёте. Никогда не срываться — техника чистая.':
    'Rising pressure/pronation/back pressure/wrist rise + thumb. Pumpkin hand in a same-sex division. Never slip — clean technique.',
  'Синглы KTA (Кинни/Хорн, 6д/нед)': 'KTA singles (Kinney/Horne, 6 days/wk)',
  'Синглы RPE 8–10; объём 40–50 → 70–80 синглов/нед': 'Singles RPE 8–10; volume 40–50 → 70–80 singles/wk',
  'Н7–8 пик через день; негативы/пережим/удержания с ремнём + динамический большой палец каждую сессию':
    'W7–8 peak every other day; negatives/overcrush/strap holds + dynamic thumb every session',
  'Классика сертификации CoC: негативы + пережим + удержания с ремнём 5–7с. 6 дней подряд — только с чистыми сухожилиями, иначе тендинопатия.':
    'CoC certification classic: negatives + overcrush + strap holds 5–7s. 6 days in a row — only with clean tendons, otherwise tendinopathy.',
  'PULL/ PUSH, жимы пирамидой 8-6-4-2-1 (макс в конце)': 'PULL/PUSH, presses as a pyramid 8-6-4-2-1 (max at the end)',
  'W6 лёгкая; Ср — общая сила/восстановление, Вс — стол/спарринг':
    'W6 light; Wed — general strength/recovery, Sun — table/sparring',
  'Пн PULL / Вт PUSH / Ср ОФП / Чт PULL / Пт PUSH / Вс стол. Side press wrist-wrench 3×10–15, жим/армейский пирамидой.':
    'Mon PULL / Tue PUSH / Wed GPP / Thu PULL / Fri PUSH / Sun table. Side press wrist-wrench 3×10–15, press/army press as a pyramid.',
  'Ivakin ARM/HAND 4× (эталон топролла)': 'Ivakin ARM/HAND 4× (toproll gold standard)',
  'Руки 4–8 повт (Скотт 6–7×6–8), кисть 6–8 повт (5–6 сетов)':
    'Arms 4–8 reps (Scott 6–7×6–8), wrist 6–8 reps (5–6 sets)',
  'Пн/Чт руки, Вт/Пт кисть; стол 1×/нед отдельно': 'Mon/Thu arms, Tue/Fri wrist; table 1×/wk separately',
  'Тарас Ивакин (золотой стандарт топролла по Ларратту): руки и кисть в разные дни. Трицепс 4×6–8 обязателен (антагонист локтя).':
    'Taras Ivakin (toproll gold standard per Larratt): arms and wrist on different days. Triceps 4×6–8 mandatory (elbow antagonist).',
  'GodsOfGrip RT-6 (% от max)': 'GodsOfGrip RT-6 (% of max)',
  'Проценты от текущего max: повторы + холды на время': 'Percentages of current max: reps + timed holds',
  'W6 тест-макс; таблица считает веса от введённого max (spreadsheet-методика)':
    'W6 max test; the table calculates weights from the entered max (spreadsheet method)',
  'Платный spreadsheet-метод: вводишь max — получаешь веса (разминка + работа). Холды легче повторов — вес для повторов снижать.':
    'Paid spreadsheet method: enter max — get weights (warm-up + work). Holds are easier than reps — lower the weight for reps.',
  'Horne basic 12 (3×/нед pinch/curl/wrist)': 'Horne basic 12 (3×/wk pinch/curl/wrist)',
  'База RPE 6–7: pinch 3×20с, curls 3×15, wrist 3×15': 'Base RPE 6–7: pinch 3×20s, curls 3×15, wrist 3×15',
  'Делоад каждая 4-я; перчатки на щипок (кожа!), вес + по самочувствию — марафон, не спринт':
    'Deload every 4th; gloves for pinch (skin!), weight + by feel — marathon, not sprint',
  'David Horne (многократный чемпион мира по хвату): 4 упражнения после обычной тренировки или отдельно. Снаряжение — минимум.':
    'David Horne (multiple-time world grip champion): 4 exercises after a regular workout or standalone. Equipment — minimal.',
  'Levan pyramid 4× (%1RM, 3ч)': 'Levan pyramid 4× (%1RM, 3h)',
  'Пирамида %1RM: x20@50 → x10@65 → x7@80 → x3@90; отдых 5–10 мин':
    'Pyramid %1RM: x20@50 → x10@65 → x7@80 → x3@90; rest 5–10 min',
  'Стол 1×/мес; полная + частичная амплитуда; грудь/спина для общей силы':
    'Table 1×/month; full + partial range; chest/back for general strength',
  'Saginashvili: база не меняется с 2010-х — бицепс+кисть+пронация тяжёлыми пирамидами. Объём элитный: масштабировать вниз, становая бьёт по запястьям.':
    'Saginashvili: base unchanged since the 2010s — biceps+wrist+pronation with heavy pyramids. Elite volume: scale down, deadlift hits the wrists.',
  'День макс-силы + день динамики + день спецвыносливости (RPE/%1RM)':
    'Max-strength day + dynamics day + special-endurance day (RPE/%1RM)',
  'Делоад каждая 4–6н: объём вниз, связки/эксцентрика лёгкая + мобильность':
    'Deload every 4–6 wks: volume down, light ligaments/eccentrics + mobility',
  'Сессии с точной целью (пронация / back pressure / hook-статика), углы как на старте. Медиальный локоть — лимитер частоты.':
    'Sessions with a precise goal (pronation / back pressure / hook isometrics), angles as at the start. Medial elbow — frequency limiter.',
  'Межсезонье 10 (GPP → база → сила)': 'Off-season 10 (GPP → base → strength)',
  'GPP RPE 6–7 → база 7–8 → сила 8': 'GPP RPE 6–7 → base 7–8 → strength 8',
  'Н4/Н8 разгрузка 60%; стол 1×/нед втягивающий, без максимумов':
    'W4/W8 unloading 60%; table 1×/wk introductory, no maxes',
  'Каркас межсезонья: 3 нед GPP (связки/техника/восстановление) → 4 нед базы (объём, база-якорь LegsCore) → втягивание в силу. Без синглов и отказных подходов.':
    'Off-season framework: 3 wks GPP (ligaments/technique/recovery) → 4 wks base (volume, LegsCore anchor base) → introduction to strength. No singles and no failure sets.',
  'связки, техника, аэробная база, бытовая готовность': 'ligaments, technique, aerobic base, daily-life readiness',
  База: 'Base',
  'объём предплечья/хвата, база-якорь, стол-техника': 'forearm/grip volume, anchor base, table technique',
  'Силовой старт': 'Strength start',
  'интенсивность 8 RPE, подготовка к силовому блоку': 'intensity 8 RPE, preparation for the strength block',
  'Kingsmove 8 (защита: кисть-назад + containment)': 'Kingsmove 8 (defense: wrist back + containment)',
  'Н1–3 объём защиты 7–8; Н5–7 изо-удержания 8–9; Н8 пик': 'W1–3 defense volume 7–8; W5–7 iso holds 8–9; W8 peak',
  'Н4 −40% (кисть-назад только лёгкие изо); Н8 свежесть: 60% объёма, техника стола':
    'W4 −40% (wrist back only light iso); W8 freshness: 60% volume, table technique',
  'Специализация обороны: разгибатели кисти (kingsmove), containment пальцев, back pressure. 2 стола/нед — один защитный (сопротивление), один спарринг. Локоть — лимитер: при боли ≥4 только изометрия.':
    'Defense specialization: wrist extensors (kingsmove), finger containment, back pressure. 2 table sessions/wk — one defensive (resistance), one sparring. Elbow — limiter: at pain ≥4 only isometrics.',
  'База выносливости': 'Endurance base',
  'разгибатели кисти, containment, изо 15–20с': 'wrist extensors, containment, iso 15–20s',
  'Сила защиты': 'Defense strength',
  'кисть-назад под нагрузкой, back pressure 5–8': 'wrist back under load, back pressure 5–8',
  Пик: 'Peak',
  'свежесть, табличный стейт, без отказа': 'freshness, table state, no failure',
  'Hook + Press 8 (внутренний + боковой)': 'Hook + Press 8 (inside + side)',
  'Н1–3 cup/супинация 7–8; Н5–7 hook-тяга и press 8–9; Н8 пик':
    'W1–3 cup/supination 7–8; W5–7 hook pull and press 8–9; W8 peak',
  'Н4 −40%; side — только изометрия/ремень; Н8 без максимумов бокового':
    'W4 −40%; side — isometrics/strap only; W8 no side maxes',
  'Гибридная атака: hook (cup+супинация+брахиалис) и press-цепь (боковое, трицепс, плечо). Humerus-guard активен: side ≤ капа, RIR≥2. Стол 1×/нед с фокусом на старт из крюка.':
    'Hybrid attack: hook (cup+supination+brachialis) and press chain (side, triceps, shoulder). Humerus-guard active: side ≤ cap, RIR≥2. Table 1×/wk focused on the start from the hook.',
  'Объём hook/press': 'Hook/press volume',
  'cup/супинация объём + press-цепь база': 'cup/supination volume + press chain base',
  'Сила цепи': 'Chain strength',
  'hook-тяга 5–8, press 8–10, старты': 'hook pull 5–8, press 8–10, starts',
  'стартовая специфика, свежесть': 'start specificity, freshness',
  'Сезон WAF 16 (база → специфика → тейпер → пик)': 'WAF season 16 (base → specificity → taper → peak)',
  'Н1–6 база 6–7/7–8; Н7–14 специфика 8–9; Н15–16 тейпер/пик 5–7':
    'W1–6 base 6–7/7–8; W7–14 specificity 8–9; W15–16 taper/peak 5–7',
  'Н4/Н11/Н15 разгрузки; Н16 пик 45% объёма, только старты и техника':
    'W4/W11/W15 unloading; W16 peak 45% volume, only starts and technique',
  'Полный сезон к Worlds: база 6 нед (GPP+объём) → специфика 8 нед (углы старта, матчапы) → тейпер 1 нед + пик. 2 стола/нед в специфике, 1 в базе. После старта — восстановительная неделя вместо Н1 нового цикла.':
    'Full season to Worlds: base 6 wks (GPP+volume) → specificity 8 wks (start angles, matchups) → taper 1 wk + peak. 2 table sessions/wk in specificity, 1 in base. After the contest — a recovery week instead of W1 of the new cycle.',
  'GPP, объём, база-якорь, техника старта': 'GPP, volume, anchor base, start technique',
  Специфика: 'Specificity',
  'углы и матчапы, интенсивность 8–9, стол 2×': 'angles and matchups, intensity 8–9, table 2×',
  Сила: 'Strength',
  'пиковые веса 5–6, скорость/strain': 'peak weights 5–6, speed/strain',
  'Тейпер/Пик': 'Taper/Peak',
  'разгрузка + стейт к дате старта': 'unloading + state for the contest date',
  'RT-лестница 8 (% от max, Rolling Thunder)': 'RT ladder 8 (% of max, Rolling Thunder)',
  'Vol Н1–3: 70–80%×6–8; Int Н5–7: 85–95%×3–5 + синглы; Н8 тест':
    'Vol W1–3: 70–80%×6–8; Int W5–7: 85–95%×3–5 + singles; W8 test',
  'Н4 −40% (техника хвата); Н8 тест-макс после 48–72ч отдыха':
    'W4 −40% (grip technique); W8 max test after 48–72h rest',
  'Классическая %-лестница Rolling Thunder от текущего максимума: объём → интенсивность → синглы → тест. Каждая тяга DOH без лямок, магнезия; хват-экстензоры и pinch — обязательная подсобка, не аксессуар.':
    'Classic Rolling Thunder % ladder from current max: volume → intensity → singles → test. Every pull DOH without straps, magnesium; grip extensors and pinch — mandatory assistance, not an accessory.',
  'Объём RT': 'RT volume',
  '70–80% базовый объём, кожура/техника хвата': '70–80% basic volume, skin/grip technique',
  '% лестница': '% ladder',
  '85–95% тройки → синглы, пик силы хвата': '85–95% triples → singles, grip strength peak',
  'Тест-пик': 'Test peak',
  'макс RT, стейт, разгрузка перед тестом': 'RT max, state, unloading before the test',
  'Axle + Pinch 10 (двухснарядный)': 'Axle + Pinch 10 (two-implement)',
  'Н1–3 Axle 70–80%, Saxon/Hub 5–8; Н5–8 85–95% тройки; Н10 тест':
    'W1–3 Axle 70–80%, Saxon/Hub 5–8; W5–8 85–95% triples; W10 test',
  'Н4/Н9 −40%; Axle и Pinch в разные дни, кожа рук — лимитер частоты':
    'W4/W9 −40%; Axle and Pinch on different days, hand skin — frequency limiter',
  'Двухснарядная подготовка Axle + Saxon/Pinch: две несовместимые адаптации (support DOH и щипок) развиваются параллельно на разных днях. Hub/Euro — подсобка. Тест обоих снарядов в Н10 с 72ч отдыха.':
    'Two-implement Axle + Saxon/Pinch preparation: two incompatible adaptations (support DOH and pinch) develop in parallel on different days. Hub/Euro — assistance. Test of both implements in W10 with 72h rest.',
  'Axle база': 'Axle base',
  'DOH тяга 70–80%, хват-поддержка объём': 'DOH pull 70–80%, grip-support volume',
  'щипок 5–8, Hub/Euro подсобка, % рост': 'pinch 5–8, Hub/Euro assistance, % growth',
  'Пик/тест': 'Peak/test',
  'разгрузка + тест Axle и Pinch': 'unloading + Axle and Pinch test',
  'Женская база 8 (предплечье + хват)': "Women's base 8 (forearm + grip)",
  'RPE 6–7 база, без отказа; стол 1×/нед техника': 'RPE 6–7 base, no failure; table 1×/wk technique',
  'Н4 −40%; цикл — объём мягче на 15–20% (сухожилия/связки), железо-контроль при дефиците':
    'W4 −40%; cycle — volume gentler by 15–20% (tendons/ligaments), iron control on a deficit',
  'Стартовая женская база: техника стола, cup/supination/хват без отказных подходов, база-якорь для side-цепи. Если на дефиците (подготовка к сцене) — объём по нижней границе, белок ≥2 г/кг, контроль железа/ферритина.':
    "Starting women's base: table technique, cup/supination/grip without failure sets, anchor base for the side chain. If on a deficit (stage prep) — volume at the lower bound, protein ≥2 g/kg, iron/ferritin control.",
  Втягивание: 'Introduction',
  'техника хвата и стола, связки, RPE 6–7': 'grip and table technique, ligaments, RPE 6–7',
  'объём предплечья/хвата, база-якорь, лёгкая сила': 'forearm/grip volume, anchor base, light strength',
  'Возврат после травмы 6 (tendon-first)': 'Return after injury 6 (tendon-first)',
  'RPE 5–6, без отказа и синглов; боль ≤3 по ходу и <3 утром':
    'RPE 5–6, no failure and no singles; pain ≤3 during and <3 in the morning',
  'Н4 разгрузка; при боли >3 — шаг назад на 1 неделю (PMM-принцип)':
    'W4 unloading; at pain >3 — step back 1 week (PMM principle)',
  'Возврат после травмы локтя/кисти: изометрии и лёгкая изотоническая работа, эксцентрика 3с, никаких максимумов и стола. Прогресс = безболезненное повторение; при рецидиве — к врачу, не «дотерпеть».':
    'Return after elbow/wrist injury: isometrics and light isotonic work, 3s eccentrics, no maxes and no table. Progress = pain-free repetition; if it recurs — see a doctor, do not "push through".',
  Реадаптация: 'Readaptation',
  'изометрия 20–30с, лёгкая эксцентрика, контроль боли': 'isometrics 20–30s, light eccentrics, pain control',
  'лёгкая сила 5–8, связки, техника без стола': 'light strength 5–8, ligaments, technique without the table',
  'Цикл не найден — пропуск (strict_skip).': 'Cycle not found — skipped (strict_skip).',
  'Цикл {0}: exact {1} нед.': 'Cycle {0}: exact {1} wks.',
  'Окно {0} > цикла {1}: требуется согласие на растяжение фаз (exact — первые {2} нед).':
    'Window {0} > cycle {1}: consent required to stretch phases (exact — first {2} wks).',
  'Окно {0} < цикла {1}: требуется согласие на сжатие (exact — весь цикл {2} нед, окно будет переписано).':
    'Window {0} < cycle {1}: consent required to compress (exact — the whole cycle {2} wks, the window will be rewritten).',
  'консенсус экспертов': 'expert consensus',
  обзор: 'review',
  'позиция общества': 'society position',
  наблюдательное: 'observational',
  'Это не медицинская рекомендация, не диагноз и не персональный план питания: приложение не рассчитывает и не назначает':
    'This is not medical advice, not a diagnosis and not a personal nutrition plan: the app does not calculate or prescribe',
  'калории, граммы белка, добавки или препараты. Числа из исследований приведены как цитата источника, а не как ваша норма.':
    'calories, grams of protein, supplements or medications. Numbers from studies are cited from the source, not given as your norm.',
  'При стойкой усталости, болях, травмах или расстройстве пищевого поведения — обратитесь к врачу/спортивному диетологу.':
    'With persistent fatigue, pain, injuries or an eating disorder — consult a doctor/sports dietitian.',
  'ARM-специфичных РКИ по сну и питанию нет; перенос общих рекомендаций на армрестлинг ограничен.':
    'There are no ARM-specific RCTs on sleep and nutrition; transferring general recommendations to armwrestling is limited.',
  'Walsh 2021 · консенсус экспертов по сну атлетов': 'Walsh 2021 · expert consensus on athlete sleep',
  'Элитные атлеты часто спят <7 ч/ночь и с фрагментацией сна; одна ночь без сна снижает результативность,':
    'Elite athletes often sleep <7 h/night with fragmented sleep; one night without sleep reduces performance,',
  'а влияние частичного ограничения сна 1–3 ночи изучено недостаточно. Универсальные «7–9 ч» для всех вряд ли оптимальны —':
    'and the effect of partial sleep restriction for 1–3 nights is insufficiently studied. Universal "7–9 h" for everyone is unlikely to be optimal —',
  'рекомендуют индивидуальный подход с учётом ощущаемой потребности во сне.':
    'an individual approach is recommended taking into account perceived sleep need.',
  'Консенсус экспертов (не РКИ): авторы отмечают нехватку контролируемых исследований и данных по женщинам; это не норма сна для конкретного человека.':
    'Expert consensus (not an RCT): the authors note a lack of controlled studies and data on women; this is not a sleep norm for a specific person.',
  'Milewski 2014 · сон и травмы у подростков-атлетов': 'Milewski 2014 · sleep and injuries in adolescent athletes',
  'В выборке 112 подростков-атлетов (12–18 лет) спящие в среднем <8 ч/ночь в 1,7 раза чаще имели спортивную травму,':
    'In a sample of 112 adolescent athletes (12–18 years), those sleeping on average <8 h/night had a sports injury 1.7 times more often',
  'чем спящие ≥8 ч (95% ДИ 1,0–3,0; P=0,04; многофакторный анализ); часы сна и класс школы — лучшие независимые предикторы травм.':
    'than those sleeping ≥8 h (95% CI 1.0–3.0; P=0.04; multivariate analysis); sleep hours and school grade — the best independent predictors of injuries.',
  'Одношкольный опрос + ретроспективные записи травм (Level III): связь, а не причинность; сон по самоотчёту.':
    'Single-school survey + retrospective injury records (Level III): association, not causation; self-reported sleep.',
  'Charest & Grandner 2020 · обзор «сон и результативность»':
    'Charest & Grandner 2020 · "sleep and performance" review',
  'Сон — часть оптимизации результативности: влияет на физическую и когнитивную работоспособность, риск травм,':
    'Sleep is part of performance optimization: it affects physical and cognitive performance, injury risk,',
  'восстановление и психическое здоровье; плохой сон у элитных атлетов распространён.':
    'recovery and mental health; poor sleep is common in elite athletes.',
  'Нарративный обзор, не РКИ и не ARM-специфичное исследование.':
    'Narrative review, not an RCT and not an ARM-specific study.',
  'Относительный энергодефицит в спорте (REDs) — синдром неблагоприятных последствий для здоровья и результативности':
    'Relative energy deficiency in sport (REDs) is a syndrome of adverse health and performance consequences',
  'у женщин и мужчин при низкой энергодиступности (энергия рациона не покрывает энерготраты тренировок). В консенсусе —':
    'in women and men with low energy availability (dietary energy does not cover training energy expenditure). The consensus includes —',
  'обновлённые модели REDs, рекомендации по безопасной оценке состава тела и клинический инструмент REDs CAT2.':
    'updated REDs models, recommendations for safe body composition assessment and the REDs CAT2 clinical tool.',
  'Консенсус IOC; REDs CAT2 — клинический инструмент (скрининг и врач), а не самодиагностика; приложение не ставит диагноз и не назначает лечение.':
    'IOC consensus; REDs CAT2 is a clinical tool (screening and doctor), not self-diagnosis; the app does not diagnose or prescribe treatment.',
  'Torstveit 2023 · профилактика REDs (IOC)': 'Torstveit 2023 · REDs prevention (IOC)',
  'Профилактика REDs строится на снижении воздействия проблемной низкой энергодиступности: образование, отказ от':
    'REDs prevention is built on reducing exposure to problematic low energy availability: education, avoiding',
  'переоценки веса и «сухости» (особенно у молодых и субэлитных атлетов) и раннее выявление признаков.':
    'overvaluation of weight and "dryness" (especially in young and sub-elite athletes) and early detection of signs.',
  'Нарративный обзор подгруппы IOC; не персональный план питания и не диагностический чек-лист.':
    'Narrative review of an IOC subgroup; not a personal nutrition plan and not a diagnostic checklist.',
  'Единого валидированного диагностического теста REDs нет. REDs CAT2 — трёхшаговый процесс: скрининг →':
    'There is no single validated diagnostic test for REDs. REDs CAT2 is a three-step process: screening →',
  'стратификация тяжести/риска → диагноз и план лечения у врача вместе с атлетом, тренером и командой.':
    'severity/risk stratification → diagnosis and treatment plan by a doctor together with the athlete, coach and team.',
  'Клинический инструмент; без врача не используется для диагноза и не заменяет обследование.':
    'Clinical tool; without a doctor it is not used for diagnosis and does not replace an examination.',
  'Delany 2025 · обзор консенсусов по массе/составу тела':
    'Delany 2025 · review of consensus statements on body mass/composition',
  'Обзор 73 документов экспертных групп: индивидуальные, реалистичные и здоровье-ориентированные цели; постепенные изменения':
    'Review of 73 expert group documents: individual, realistic and health-oriented goals; gradual changes',
  '(пример из источников — потеря жира 0,5–1,0 кг/нед); поддержание энергодиступности выше 30 ккал/кг тощей массы/сут;':
    '(example from the sources — fat loss 0.5–1.0 kg/wk); maintaining energy availability above 30 kcal/kg fat-free mass/day;',
  'белок 1,6–2,4 г/кг/сут за 4–6 приёмов; углеводы 3–12 г/кг/сут под тренировочные задачи.':
    'protein 1.6–2.4 g/kg/day across 4–6 meals; carbohydrates 3–12 g/kg/day for training demands.',
  'Свод экспертных рекомендаций, а не индивидуальная прескрипция; числа приведены как в источнике и не являются назначением приложения.':
    'A summary of expert recommendations, not an individual prescription; numbers are given as in the source and are not an app prescription.',
  'Для большинства тренирующихся достаточно 1,4–2,0 г белка/кг/сут; в гипокалорийных периодах силовым атлетам может':
    'For most trainees 1.4–2.0 g protein/kg/day is enough; in hypocaloric periods strength athletes may',
  'требоваться 2,3–3,1 г/кг/сут для сохранения тощей массы; приёмы белка распределяют каждые 3–4 ч.':
    'need 2.3–3.1 g/kg/day to preserve fat-free mass; protein meals are distributed every 3–4 h.',
  'Позиция ISSN (обзор литературы), не персональная дозировка; приложение не считает граммы и не назначает добавки.':
    'ISSN position (literature review), not personal dosing; the app does not count grams and does not prescribe supplements.',
  'Вид, количество и время приёма еды, жидкости и добавок влияют на здоровье, результативность и восстановление;':
    'The type, amount and timing of food, fluid and supplements affect health, performance and recovery;',
  'стратегии питания подбираются под спортсмена и вид спорта.':
    'nutrition strategies are selected for the athlete and the sport.',
  'Общее спортивное питание (не армрестлинг-специфично); не персональный план и не дозирование добавок.':
    'General sports nutrition (not armwrestling-specific); not a personal plan and not supplement dosing.',
  'Диеты для снижения массы различаются величиной и линейностью дефицита энергии и составом БЖУ; факторы подбирают':
    'Diets for weight loss differ in the size and linearity of the energy deficit and in macronutrient composition; factors are chosen',
  'индивидуально под предпочтения, переносимость и цели. Позиция не рассматривает острую дегидратационную сгонку, препараты и бариатрию.':
    'individually according to preferences, tolerance and goals. The position does not consider acute dehydration weight cutting, drugs or bariatrics.',
  'Позиция ISSN 2026; не протокол сгонки к взвешиванию и не персональная прескрипция.':
    'ISSN 2026 position; not a protocol for weigh-in weight cutting and not a personal prescription.',
  'Öğümsöğütlü 2026 · переломы плеча в армрестлинге (видеоанализ)':
    'Öğümsöğütlü 2026 · humerus fractures in armwrestling (video analysis)',
  '74 видео переломов диафиза плеча в армрестлинге сравнили с 74 травмированными соперниками: переломы чаще возникали':
    '74 videos of humeral shaft fractures in armwrestling were compared with 74 injured opponents: fractures occurred more often',
  'при повороте туловища в сторону атаки (p<0,001) и при нарушении оси «кисть–локоть–плечо»/заднем положении кисти':
    'when the torso rotated toward the attack side (p<0.001) and when the "wrist–elbow–shoulder" axis was broken / the wrist was behind',
  'относительно плеча (81,1% случаев; p<0,001); в защитной зоне — 62,2% переломов.':
    'relative to the shoulder (81.1% of cases; p<0.001); in the defensive zone — 62.2% of fractures.',
  'Наблюдательное видеоисследование (Level 4): связь, а не доказательство причинности; это не медицинская рекомендация и не «безопасная техника».':
    'Observational video study (Level 4): association, not proof of causation; this is not medical advice and not a "safe technique".',
  'Сон и восстановление': 'Sleep and recovery',
  'Сон — базовая часть восстановления и профилактики травм. Универсальной «нормы часов» нет: ориентир индивидуализируют':
    'Sleep is a basic part of recovery and injury prevention. There is no universal "hour norm": the guide is individualized',
  'под ощущаемую потребность во сне, а хронический недосып бьёт по результативности и риску травм.':
    'to the perceived need for sleep, and chronic sleep deprivation hits performance and injury risk.',
  'Держите стабильное время подъёма и отхода ко сну — особенно в недели пиковых нагрузок и перед стартом.':
    'Keep a stable wake and bed time — especially in peak load weeks and before a contest.',
  'Не жертвуйте сном ради лишней тренировки или «добивки» объёма: недосып снижает результативность и повышает риск травм.':
    'Do not sacrifice sleep for an extra workout or "extra" volume: sleep deprivation reduces performance and increases injury risk.',
  'Подросткам (<18) высыпаться особенно важно: в исследовании сон <8 ч/ночь ассоциировался с травмами (связь, не причинность).':
    'Sleep is especially important for adolescents (<18): in the study, sleep <8 h/night was associated with injuries (association, not causation).',
  'Если сон хронически короткий или фрагментированный — наладьте гигиену сна и обсудите это с врачом, а не компенсируйте кофеином.':
    'If sleep is chronically short or fragmented — fix sleep hygiene and discuss it with a doctor instead of compensating with caffeine.',
  'Энергодиступность и REDs': 'Energy availability and REDs',
  'Хроническая низкая энергодиступность (еда не покрывает тренировочные энерготраты) ухудшает здоровье и результативность':
    'Chronic low energy availability (food does not cover training energy expenditure) worsens health and performance',
  'у женщин и мужчин. Профилактика и раннее выявление — приоритет; приложение не диагностирует REDs.':
    'in women and men. Prevention and early detection are a priority; the app does not diagnose REDs.',
  'В фазе снижения веса следите за самочувствием: постоянная усталость, падение результатов, частые травмы, проблемы со сном или настроением — повод остановить дефицит и обратиться к врачу или спортивному диетологу.':
    'In the weight loss phase monitor how you feel: constant fatigue, falling results, frequent injuries, sleep or mood problems — a reason to stop the deficit and consult a doctor or sports dietitian.',
  'Не копируйте «сгонку» из соцсетей и не урезайте питание «до минимума»: это зона риска REDs.':
    'Do not copy "cutting" from social media and do not cut nutrition "to the minimum": this is the REDs risk zone.',
  'Оценку REDs и состава тела проводит специалист (REDs CAT2 — клинический инструмент); диагноз ставит врач, а не приложение.':
    'REDs and body composition assessment is performed by a specialist (REDs CAT2 is a clinical tool); the diagnosis is made by a doctor, not the app.',
  'Не переоценивайте вес и «сухость»: экспертные группы советуют здоровье-ориентированные цели и постепенные изменения.':
    'Do not overvalue weight and "dryness": expert groups advise health-oriented goals and gradual changes.',
  'Состав тела: измерения без фанатизма': 'Body composition: measurements without fanaticism',
  'Состав тела — инструмент контроля динамики, а не самоцель. Экспертные группы советуют постепенные, реалистичные и':
    'Body composition is a tool for tracking dynamics, not an end in itself. Expert groups advise gradual, realistic and',
  'здоровье-ориентированные цели, а не гонку за цифрой на весах.':
    'health-oriented goals, not a race for the number on the scale.',
  'Меряйте в одинаковых условиях (одно устройство, время дня, режим воды и еды) и смотрите на тренд за недели, а не на один замер.':
    'Measure under the same conditions (same device, time of day, water and food schedule) and look at the trend over weeks, not a single measurement.',
  'Резкие изменения рациона и «сушки» без специалиста — риск для силы, сухожилий и здоровья; цели должны быть постепенными.':
    'Sharp diet changes and "cutting" without a specialist are a risk to strength, tendons and health; goals should be gradual.',
  'Быстрые отвесы и «сгонка» воды не равны потере жира и не делают технику безопаснее.':
    'Fast drops and water "cutting" are not equal to fat loss and do not make technique safer.',
  'Для оценки состава тела и плана снижения веса используйте рекомендации спортивного диетолога/врача, а не приложение.':
    'For body composition assessment and a weight loss plan use the recommendations of a sports dietitian/doctor, not the app.',
  'Белок и топливо для тренировок': 'Protein and fuel for training',
  'Экспертные позиции сходятся: важнее достаточный белок и энергия в течение дня, чем «волшебное окно» или конкретная диета.':
    'Expert positions agree: sufficient protein and energy throughout the day matter more than a "magic window" or a specific diet.',
  'Числа из источников — ориентир специалистов, а не персональное назначение приложения.':
    "Numbers from the sources are a specialist's guide, not a personal prescription from the app.",
  'Распределяйте белок по нескольким приёмам пищи в течение дня, а не одной большой порцией вечером.':
    'Distribute protein across several meals during the day, not one large portion in the evening.',
  'В период снижения веса белок и энергия особенно важны для сохранения мышц — обсудите рацион со специалистом.':
    'During weight loss, protein and energy are especially important for preserving muscle — discuss your diet with a specialist.',
  'Добавки — не магия: приложение не назначает дозы и препараты; любые добавки — с врачом/диетологом и проверкой состава.':
    'Supplements are not magic: the app does not prescribe doses and medications; any supplements — with a doctor/dietitian and checking the composition.',
  'Нужны цифры под ваш вес и цель — к спортивному диетологу: приложение осознанно не считает калории и граммы белка.':
    'Need numbers for your weight and goal — see a sports dietitian: the app deliberately does not count calories and grams of protein.',
  'Плечо в армрестлинге: опасные положения': 'The shoulder in armwrestling: dangerous positions',
  'Видеоанализ 74 переломов диафиза плеча в армрестлинге связывает травмы с поворотом туловища в сторону атаки и':
    'Video analysis of 74 humeral shaft fractures in armwrestling links injuries to torso rotation toward the attack side and',
  'нарушением оси «кисть–локоть–плечо». Это фактор риска из наблюдений, а не «безопасная техника».':
    'breaking the "wrist–elbow–shoulder" axis. This is a risk factor from observations, not a "safe technique".',
  'Держите кисть, локоть и плечо в одной плоскости и не «скручивайте» корпус в сторону атаки через руку.':
    'Keep the wrist, elbow and shoulder in one plane and do not "twist" the torso toward the attack side through the arm.',
  'При резкой боли или хрусте в плече во время борьбы — немедленно прекратите нагрузку и обратитесь за медицинской помощью.':
    'With sharp pain or a crunch in the shoulder during a bout — immediately stop the load and seek medical help.',
  'Разбирайте технику с тренером; это наблюдение о факторах риска, а не гарантия безопасности и не медицинская рекомендация.':
    'Review technique with a coach; this is an observation about risk factors, not a safety guarantee and not medical advice.',
  'Практика армлифтинга: снарядные протоколы и тренировочные схемы на упражнениях каталога ARM; не медицинская норма и не клиническое исследование.':
    'Armlifting practice: implement protocols and training schemes using ARM catalog exercises; not a medical standard and not a clinical study.',
  'Методика проекта: структура собрана из фаз ARM-планировщика и каталога упражнений; не медицинская норма и не клиническое исследование.':
    'Project methodology: the structure is assembled from ARM planner phases and the exercise catalog; not a medical standard and not a clinical study.',
  'Rolling Thunder — база': 'Rolling Thunder — base',
  'Поддержка хвата на вращающейся ручке и предплечье': 'Grip support on a rotating handle and forearm',
  'Rolling Thunder — тяжёлая': 'Rolling Thunder — heavy',
  'Тяга RT на 3–5 повторов, RIR 1–2': 'RT pulls for 3–5 reps, RIR 1–2',
  'Толстый гриф + поддержка': 'Thick bar + support',
  'Fat bar, фермер и предплечье для общей базы хвата': 'Fat bar, farmer and forearm for a general grip base',
  'Хват — техника': 'Grip — technique',
  'RT в техническом режиме, разгибатели и containment': 'RT in technical mode, extensors and containment',
  'Rolling Thunder — выносливость': 'Rolling Thunder — endurance',
  'Длинные подходы RT, ролик и containment': 'Long RT sets, roller and containment',
  'Apollon Axle — база': 'Apollon Axle — base',
  'Толстый гриф 2″ без лямок, умеренные повторы': 'Thick 2″ bar without straps, moderate reps',
  'Apollon Axle — тяжёлая': 'Apollon Axle — heavy',
  'Axle 3–5 повторов + fat bar как объёмная база': 'Axle 3–5 reps + fat bar as volume base',
  'Axle — поддержка': 'Axle — support',
  'Толстый гриф, фермер и сгибатели локтя': 'Thick bar, farmer and elbow flexors',
  'Axle — техника': 'Axle — technique',
  'Технические подходы на 2″ грифе и разгибатели': 'Technical sets on a 2″ bar and extensors',
  'Щипок — база': 'Pinch — base',
  'Saxon bar и удержание блинов в умеренном объёме': 'Saxon bar and plate holds in moderate volume',
  'Щипок — Saxon тяжёлый': 'Pinch — heavy Saxon',
  'Saxon bar на 3–5 повторов + удержание блинов': 'Saxon bar for 3–5 reps + plate holds',
  'Щипок — блок 80мм': 'Pinch — 80 mm block',
  'Pinch Block 80 мм и удержание, контроль пальцев': 'Pinch Block 80 mm and holds, finger control',
  'Щипок — поддержка': 'Pinch — support',
  'Удержание блинов, предплечье и большой палец': 'Plate holds, forearm and thumb',
  'Hub — база': 'Hub — base',
  'Hub-щипок и блины, умеренные холды': 'Hub pinch and plates, moderate holds',
  'Hub — тяжёлый': 'Hub — heavy',
  'Hub и Little Big Horn: холды максимальной плотности': 'Hub and Little Big Horn: maximum-density holds',
  'Hub — поддержка': 'Hub — support',
  'Anvil Hub, предплечье и сгибатель локтя': 'Anvil Hub, forearm and elbow flexor',
  'Hub — выносливость': 'Hub — endurance',
  'Длинные холды Hub/блинов, гиря и ролик': 'Long Hub/plate holds, kettlebell and roller',
  'IronMind Block — база': 'IronMind Block — base',
  'Country Crush и Blockbuster в базовом объёме': 'Country Crush and Blockbuster in basic volume',
  'IronMind Block — тяжёлый': 'IronMind Block — heavy',
  'Pinch Block 80 и Blockbuster на плотный щипок': 'Pinch Block 80 and Blockbuster for tight pinch',
  'IronMind Block — поддержка': 'IronMind Block — support',
  'Блины, предплечье, сгибатель локтя и большой палец': 'Plates, forearm, elbow flexor and thumb',
  'CoC — база': 'CoC — base',
  'CoC Trainer, предплечье и разгибатели без отказа': 'CoC Trainer, forearm and extensors without failure',
  'CoC — сила дробления': 'CoC — crush strength',
  'CoC Gripper на 3–5 повторов + брахиорадиалис': 'CoC Gripper for 3–5 reps + brachioradialis',
  'CoC — тяжёлый': 'CoC — heavy',
  'CoC No.1.5/No.2 и Gripper: сила дробления': 'CoC No.1.5/No.2 and Gripper: crush strength',
  'CoC — поддержка': 'CoC — support',
  'CoC Trainer, предплечье и плечо без перегруза локтя': 'CoC Trainer, forearm and shoulder without elbow overload',
  'Silver Bullet — холд': 'Silver Bullet — hold',
  'Silver Bullet hold и CoC Gripper для плотности хвата': 'Silver Bullet hold and CoC Gripper for grip density',
  'Medley — поддержка (RT)': 'Medley — support (RT)',
  'Rolling Thunder и тяга в позиции стола': 'Rolling Thunder and drag in table position',
  'Medley — щипок (Saxon)': 'Medley — pinch (Saxon)',
  'Saxon bar и удержание блинов': 'Saxon bar and plate holds',
  'Medley — дробление (CoC)': 'Medley — crush (CoC)',
  'CoC Gripper, предплечье и разгибатели': 'CoC Gripper, forearm and extensors',
  'Hub и блины: щипок и большой палец': 'Hub and plates: pinch and thumb',
  'Medley — база и кор': 'Medley — base and core',
  'Axle, тяга, молот и кор для общей базы': 'Axle, drag, hammer and core for a general base',
  'Дом — хват-база': 'Home — grip base',
  'Fat Gripz, фермер и предплечье без спецснарядов': 'Fat Gripz, farmer and forearm without special equipment',
  'Дом — поддержка': 'Home — support',
  'Fat Gripz-сгибания, фермер, блины и предплечье': 'Fat Gripz curls, farmer, plates and forearm',
  'Дом — щипок': 'Home — pinch',
  'Блины, палец, разгибатели и containment резинкой': 'Plates, thumb, extensors and containment with a band',
  'Rolling Thunder: база (4 нед)': 'Rolling Thunder: base (4 wk)',
  'RT — старт': 'RT — start',
  армлифтинг: 'armlifting',
  новичок: 'beginner',
  сила: 'strength',
  '4 недели': '4 weeks',
  'Вход в Rolling Thunder: техника вращающейся ручки и база предплечья':
    'Entry into Rolling Thunder: rotating handle technique and forearm base',
  'Rolling Thunder: силовой блок (8 нед)': 'Rolling Thunder: strength block (8 wk)',
  'RT — сила': 'RT — strength',
  средний: 'intermediate',
  '8 недель': '8 weeks',
  'Тяжёлый RT + толстый гриф, техника и щипок как поддержка': 'Heavy RT + thick bar, technique and pinch as support',
  'Rolling Thunder: подводка к старту (6 нед)': 'Rolling Thunder: meet peaking (6 wk)',
  'RT — пик': 'RT — peak',
  продвинутый: 'advanced',
  пик: 'peak',
  '6 недель': '6 weeks',
  '6-недельная подводка RT: объём, разгрузка и пиковая неделя': '6-week RT peaking: volume, deload and peak week',
  'Дом/минимум: армлифтинг без спецснарядов (6 нед)': 'Home/minimal: armlifting without special equipment (6 wk)',
  'Домашний минимум': 'Home minimal',
  дом: 'home',
  минимум: 'minimal',
  масса: 'volume',
  'Только гантели и резинки: поддержка, щипок и предплечье без RT/Axle/CoC':
    'Dumbbells and bands only: support, pinch and forearm without RT/Axle/CoC',
  'Rolling Thunder: выносливость (8 нед)': 'Rolling Thunder: endurance (8 wk)',
  'RT — длинные подходы': 'RT — long sets',
  выносливость: 'endurance',
  'Длинные подходы RT, ролик и containment для ёмкости хвата': 'Long RT sets, roller and containment for grip capacity',
  'Apollon Axle: база (4 нед)': 'Apollon Axle: base (4 wk)',
  'Axle — старт': 'Axle — start',
  'Толстый гриф 2″: умеренные повторы, техника и база предплечья':
    'Thick 2″ bar: moderate reps, technique and forearm base',
  'Apollon Axle: силовой блок (8 нед)': 'Apollon Axle: strength block (8 wk)',
  'Axle — сила': 'Axle — strength',
  'Тяжёлый Axle и fat bar + техника + щипок как вспомогательный объём':
    'Heavy Axle and fat bar + technique + pinch as auxiliary volume',
  'Apollon Axle: подводка к старту (6 нед)': 'Apollon Axle: meet peaking (6 wk)',
  'Axle — пик': 'Axle — peak',
  '6-недельная подводка Axle: объём, разгрузка и пик': '6-week Axle peaking: volume, deload and peak',
  'Apollon Axle: объём и щипок (6 нед)': 'Apollon Axle: volume and pinch (6 wk)',
  'Axle — гипертрофия': 'Axle — hypertrophy',
  'Axle, техника и щипок: объём хвата и предплечья без перегруза':
    'Axle, technique and pinch: grip and forearm volume without overloading',
  'Щипок: Saxon и блины — база (4 нед)': 'Pinch: Saxon and plates — base (4 wk)',
  'Pinch — старт': 'Pinch — start',
  щипок: 'pinch',
  'База щипка: Saxon bar, удержание блинов, палец и разгибатели':
    'Pinch base: Saxon bar, plate holds, thumb and extensors',
  'Щипок: силовой блок (8 нед)': 'Pinch: strength block (8 wk)',
  'Pinch — сила': 'Pinch — strength',
  'Тяжёлый Saxon + поддержка + Axle/техника без зашкала объёма щипка':
    'Heavy Saxon + support + Axle/technique without excessive pinch volume',
  'Щипок: подводка к старту (6 нед)': 'Pinch: meet peaking (6 wk)',
  'Pinch — пик': 'Pinch — peak',
  'Пик щипка: Saxon + блок 80 мм, разгрузка и пиковая неделя': 'Pinch peak: Saxon + 80 mm block, deload and peak week',
  'IronMind Hub: база (4 нед)': 'IronMind Hub: base (4 wk)',
  'Hub — старт': 'Hub — start',
  'Hub-щипок с умеренными холдами, палец и предплечье': 'Hub pinch with moderate holds, thumb and forearm',
  'IronMind Hub: силовой блок (8 нед)': 'IronMind Hub: strength block (8 wk)',
  'Hub — сила': 'Hub — strength',
  'Hub + Little Big Horn, поддержка и база хвата': 'Hub + Little Big Horn, support and grip base',
  'IronMind Hub: выносливость (6 нед, 2 дн)': 'IronMind Hub: endurance (6 wk, 2 days)',
  'Hub — длинные холды': 'Hub — long holds',
  '2 дня': '2 days',
  '2 дня в неделю: длинные холды Hub/блинов, гиря и ролик':
    '2 days per week: long Hub/plate holds, kettlebell and roller',
  'IronMind Block: база (6 нед)': 'IronMind Block: base (6 wk)',
  'Block — старт': 'Block — start',
  'Блочный щипок: Country Crush, Blockbuster и удержание блинов':
    'Block pinch: Country Crush, Blockbuster and plate holds',
  'IronMind Block: силовой блок (8 нед)': 'IronMind Block: strength block (8 wk)',
  'Block — сила': 'Block — strength',
  'Тяжёлый блок 80 мм + Blockbuster, поддержка и Axle-техника':
    'Heavy 80 mm block + Blockbuster, support and Axle technique',
  'CoC: база дробления (4 нед)': 'CoC: crush base (4 wk)',
  'CoC — старт': 'CoC — start',
  дробление: 'crush',
  'CoC Trainer и база предплечья: техника закрытия без отказа':
    'CoC Trainer and forearm base: closing technique without failure',
  'CoC: силовой блок (8 нед)': 'CoC: strength block (8 wk)',
  'CoC Gripper + поддержка предплечья и щипок для баланса': 'CoC Gripper + forearm support and pinch for balance',
  'CoC: подводка к старту (6 нед)': 'CoC: meet peaking (6 wk)',
  'CoC — пик': 'CoC — peak',
  'Подводка CoC: тяжёлые закрытия, техника и разгрузка': 'CoC peaking: heavy closes, technique and deload',
  'Silver Bullet: холд и дробление (6 нед)': 'Silver Bullet: hold and crush (6 wk)',
  'Silver Bullet — специализация': 'Silver Bullet — specialization',
  'Silver Bullet hold как основной стимул, CoC Gripper и база':
    'Silver Bullet hold as the main stimulus, CoC Gripper and base',
  'Medley: RT + Axle + щипок + Hub + CoC (12 нед)': 'Medley: RT + Axle + pinch + Hub + CoC (12 wk)',
  'Комбинированная подготовка': 'Combined preparation',
  комбинированная: 'combined',
  '5 дней': '5 days',
  '12 недель': '12 weeks',
  '5 снарядных дней: RT, Saxon-щипок, CoC, Hub и общая база — подготовка к medley':
    '5 implement days: RT, Saxon pinch, CoC, Hub and general base — medley preparation',
  'Официальный групповой скоринг Medley (Armlifting USA «Medley Scoring explained», 2026 Worlds): `scoreMedleyGroup`/`simulateMedleyOfficial` — больше снарядов всегда выше; 1/2/3 снаряда = 50/70/80; после 3 снарядов повторы на финальном добавляют до +20 (10 повторов = 100); если 3-й снаряд не сделал никто, лучший результат группы = 100 (сделавшие 2-й — 80–100 пропорционально повторам, только 1-й — 70); без повторов — базовая таблица. Упрощённой остаётся только симуляция попыток/веса `simulateMedley` (miss закрывает событие, сумма лучших кг) и шаблоны медли — они не официальный регламент. Super Series 2026: Stage 1 — 1.75" Raptor DL, 3"×4" Saxon Bar DL, Rogue Grandfather Clock DL; Stage 2 — 2" Country Crush DL, Two Hand DOH Blue Fat Gripz DL, Grip Genie/IronMind Hub (Freestyle) DL; «all for max weight in one minute», промах = закончил / ниже нельзя, без минимального шага (хост объявляет лимиты). Worlds 2026: 60мм Axle (60с на завершение, без miss=eliminate) + SSE Anvil + Saxon 2"×5" medley (3 пина; промах на верхнем не выключает — возврат на предыдущий пин; 1 повтор на 2-м пине > 100 повторов на 1-м; очки 50/70/80, все 3 → повторы до 100).':
    'Official Medley group scoring (Armlifting USA “Medley Scoring explained”, 2026 Worlds): `scoreMedleyGroup`/`simulateMedleyOfficial` — more implements always scores higher; 1/2/3 implements = 50/70/80; after 3 implements, reps on the final one add up to +20 (10 reps = 100); if nobody completed the 3rd implement, the best group result = 100 (those who completed the 2nd — 80–100 proportional to reps, only the 1st — 70); without reps — the base table. Only the attempt/weight simulation `simulateMedley` (miss closes the event, sum of best kg) and medley templates remain simplified — they are not the official rules. Super Series 2026: Stage 1 — 1.75" Raptor DL, 3"×4" Saxon Bar DL, Rogue Grandfather Clock DL; Stage 2 — 2" Country Crush DL, Two Hand DOH Blue Fat Gripz DL, Grip Genie/IronMind Hub (Freestyle) DL; “all for max weight in one minute”, a miss = finished / no lower weight allowed, no minimum step (the host announces limits). Worlds 2026: 60 mm Axle (60s to complete, without miss=eliminate) + SSE Anvil + Saxon 2"×5" medley (3 pins; a miss on the top one does not eliminate — return to the previous pin; 1 rep on the 2nd pin > 100 reps on the 1st; points 50/70/80, all 3 → reps up to 100).',
  'Упрощённая модель приложения: 60мм Axle (60с на завершение; без miss=eliminate) + SSE Anvil max + Saxon 2"×5" medley (3 пина; промах на верхнем не выключает — возврат на предыдущий пин; 1 повтор на 2-м пине > 100 повторов на 1-м; очки 50/70/80, все 3 → повторы до 100).':
    'Simplified app model: 60 mm Axle (60s to complete; without miss=eliminate) + SSE Anvil max + Saxon 2"×5" medley (3 pins; a miss on the top one does not eliminate — return to the previous pin; 1 rep on the 2nd pin > 100 reps on the 1st; points 50/70/80, all 3 → reps up to 100).',
  'Упрощённая модель приложения (не официальный регламент): Rogue Axle DOH + Saxon 3"×4" + Grandfather Clock; 60с; в правилах Grandfather Clock ссылки на Arnold нет.':
    'Simplified app model (not the official rules): Rogue Axle DOH + Saxon 3"×4" + Grandfather Clock; 60s; the Grandfather Clock rules have no references to Arnold.',
  'Упрощённая модель: официально Super Series 2026 Stage 1 — 1.75" Raptor DL, 3"×4" Saxon Bar DL, Rogue Grandfather Clock DL; Stage 2 — 2" Country Crush DL, Two Hand DOH Blue Fat Gripz DL, Hub (Freestyle) DL; «all for max weight in one minute», промах = закончил / ниже нельзя, без минимального шага (хост объявляет лимиты).':
    'Simplified model: officially Super Series 2026 Stage 1 — 1.75" Raptor DL, 3"×4" Saxon Bar DL, Rogue Grandfather Clock DL; Stage 2 — 2" Country Crush DL, Two Hand DOH Blue Fat Gripz DL, Hub (Freestyle) DL; “all for max weight in one minute”, a miss = finished / no lower weight allowed, no minimum step (the host announces limits).',
  'Классика (RT + Saxon + Hub)': 'Classic (RT + Saxon + Hub)',
  'Базовая тройка USA: support → pinch → hub. Hub — удержание на время. Упрощённая модель приложения.':
    'USA base trio: support → pinch → hub. Hub — timed hold. Simplified app model.',
  'Нет результатов — очков нет (официальная модель Armlifting USA Medley Scoring).':
    'No results — no points (official Armlifting USA Medley Scoring model).',
  '3 снаряда сделаны: 1/2/3 = 50/70/80, повторы на 3-м добавляют до +20 (10 повторов = 100)':
    '3 implements completed: 1/2/3 = 50/70/80, reps on the 3rd add up to +20 (10 reps = 100)',
  '3-й снаряд не сделал никто: 2-й — 80–100 пропорционально лучшим повторам, только 1-й — 70':
    'Nobody completed the 3rd implement: 2nd — 80–100 proportional to best reps, only the 1st — 70',
  '2-й снаряд не сделал никто: 1-й — 80–100 пропорционально лучшим повторам (расширение модели; в документе только случай без 3-го снаряда)':
    'Nobody completed the 2nd implement: 1st — 80–100 proportional to best reps (model extension; the document only covers the case without the 3rd implement)',
  'ни одного снаряда не выполнено — 0 очков (в документе не описано)':
    'no implement completed — 0 points (not described in the document)',
  'Повторов на финальном снаряде нет — бонус +20 не начислен, действует базовая таблица.':
    'No reps on the final implement — the +20 bonus is not awarded, the base table applies.',
  'Официальная модель Armlifting USA Medley Scoring (2026 Worlds Google Doc): {0}; лучший результат группы — {1}{2}.{3}':
    'Official Armlifting USA Medley Scoring model (2026 Worlds Google Doc): {0}; best group result — {1}{2}.{3}',
  'Медли не найден.': 'Medley not found.',
  '{0}: лучшие {1} = {2} ({3}, {4}с на выход).': '{0}: best {1} = {2} ({3}, {4}s to complete).',
  'Правило прогрессии нагрузки (Silbernagel, как в BB pain-monitor): ≤5/10 во время и <5 на следующее утро; это не диагноз и не лечение — при стойкой боли 2–3 нед к врачу':
    'Load progression rule (Silbernagel, as in BB pain-monitor): ≤5/10 during and <5 the next morning; this is not a diagnosis or treatment — with persistent pain for 2–3 wks see a doctor',
  'Данных боли нет — правило не применено; заполнить боль до/во время/на утро (0–10).':
    'No pain data — rule not applied; fill in pain before/during/next morning (0–10).',
  'painScale {0} некорректен — используется шкала 0–10.': 'painScale {0} is invalid — the 0–10 scale is used.',
  'шкала {0} приведена к 0–10 (пороги BB/Silbernagel заданы в 0–10).':
    'scale {0} normalized to 0–10 (BB/Silbernagel thresholds are set in 0–10).',
  'Заполнить боль до/во время/на утро (0–10) — без замера правило не применяется.':
    'Fill in pain before/during/next morning (0–10) — without a measurement the rule is not applied.',
  'Данных боли нет: до/во время/на утро не заполнены — вердикт не выдумывается.':
    'No pain data: before/during/next morning not filled in — no verdict is invented.',
  'боль до тренировки: {0}/10': 'pain before training: {0}/10',
  'боль во время: {0}/10': 'pain during: {0}/10',
  'боль на следующее утро: {0}/10': 'pain next morning: {0}/10',
  'День отдыха — тренировки сегодня нет. {0}': 'Rest day — no training today. {0}',
  'день отдыха — тренировка сегодня не планируется': 'rest day — no training planned today',
  'ночная боль': 'night pain',
  'резкая боль': 'sharp pain',
  'Стоп-нагрузка: убрать провоцирующее движение, оставить безболевые варианты; стойкая/ночная/резкая боль — к врачу (это не диагноз).':
    'Load stop: remove the provoking movement, keep pain-free options; persistent/night/sharp pain — see a doctor (this is not a diagnosis).',
  'Стоп-нагрузка: убрать провоцирующее движение, оставить безболевые варианты; ночная/резкая/стойкая боль — к врачу.':
    'Load stop: remove the provoking movement, keep pain-free options; night/sharp/persistent pain — see a doctor.',
  '{0} — красный флаг BB (стоп-нагрузка, не «терпеть»).': '{0} — BB red flag (load stop, do not "push through").',
  'Снизить объём/амплитуду/темп до боли ≤3/10, без отказа; перепроверка 3–7 дней; при боли >2 нед — врач.':
    'Reduce volume/range/tempo to pain ≤3/10, without failure; recheck in 3–7 days; at pain >2 wks — see a doctor.',
  'Снизить объём/амплитуду/темп до боли ≤3/10, без отказа; перепроверка 3–7 дней; при стойкой боли — врач.':
    'Reduce volume/range/tempo to pain ≤3/10, without failure; recheck in 3–7 days; at persistent pain — see a doctor.',
  'боль во время {0}/10 > {1} — красный BB (снизить нагрузку до боли ≤3/10).':
    'pain during {0}/10 > {1} — BB red (reduce load to pain ≤3/10).',
  'Утро не восстанавливается: срезать объём и вес, сон/питание; перепроверка 3–7 дней.':
    'Morning does not recover: cut volume and weight, sleep/nutrition; recheck in 3–7 days.',
  'боль на утро {0}/10 ≥ {1} — красный BB (утро должно быть <5).':
    'morning pain {0}/10 ≥ {1} — BB red (morning must be <5).',
  'Боль до тренировки ≥5/10: как утро ≥5 в правиле BB — срезать объём и вес; перепроверка 3–7 дней.':
    'Pain before training ≥5/10: like morning ≥5 in the BB rule — cut volume and weight; recheck in 3–7 days.',
  'Боль до тренировки ≥5/10 трактуется как утренний замер (24ч): срезать объём и вес; перепроверка 3–7 дней.':
    'Pain before training ≥5/10 is treated as a morning measurement (24h): cut volume and weight; recheck in 3–7 days.',
  'боль до тренировки {0}/10 ≥ {1} — трактуется по правилу утра BB (<5).':
    'pain before training {0}/10 ≥ {1} — treated by the BB morning rule (<5).',
  'Удержать объём и вес 3–7 дней (не повышать), замерить боль во время и на утро; затем перепроверка по правилу.':
    'Hold volume and weight for 3–7 days (do not increase), measure pain during and next morning; then recheck by the rule.',
  'Удержать объём и вес 3–7 дней (не повышать), затем перепроверка по правилу; боль на утро <5 — условие прогрессии.':
    'Hold volume and weight for 3–7 days (do not increase), then recheck by the rule; morning pain <5 is the condition for progression.',
  '«во время» не замерено — правило неполное (жёлтый BB).': '"during" not measured — rule is incomplete (BB yellow).',
  'утро не замерено — зелёный по BB (днём ≤5), перепроверить утром.':
    'morning not measured — green by BB (daytime ≤5), recheck in the morning.',
  'Можно по плану: прогрессия +1 подход или +2.5% при спокойном утре; боль >5 днём или ≥5 утром — стоп-повышение.':
    'OK to proceed as planned: progression +1 set or +2.5% with a calm morning; pain >5 daytime or ≥5 morning — stop progression.',
  'Нагрузку можно: прогрессия +1 подход или +2.5% при спокойном утре; боль >5 днём или ≥5 утром — стоп-повышение.':
    'Load allowed: progression +1 set or +2.5% with a calm morning; pain >5 daytime or ≥5 morning — stop progression.',
  'во время {0}/10 ≤ {1} и утро {2} — зелёный BB.': 'during {0}/10 ≤ {1} and morning {2} — BB green.',
  норма: 'normal',
  осторожно: 'caution',
  разгрузка: 'deload',
  'стоп-нагрузка': 'load stop',
  'нет данных': 'no data',
  'Боль-мониторинг ARM [{0}]: {1}{2}': 'ARM pain monitoring [{0}]: {1}{2}',
  Безопасность: 'Safety',
  Восстановление: 'Recovery',
  'Объём и нагрузка': 'Volume and load',
  'Техника и подходы': 'Technique and sets',
  'План и допуск': 'Plan and clearance',
  Данные: 'Data',
  СТОП: 'STOP',
  ВНИМАНИЕ: 'WARNING',
  ИНФО: 'INFO',
  'Нет плана ARM{0} — соберите мезоцикл в Арм-конструкторе: появятся оценка плана, объём/сухожилия и подсказки по слабым точкам.':
    'No ARM plan{0} — build a mesocycle in the Arm Builder: plan score, volume/tendons and weak-point hints will appear.',
  'План ARM: {0}/100 — {1}. {2}': 'ARM plan: {0}/100 — {1}. {2}',
  'Не удалось оценить план ARM (битый формат) — пересоберите план в Арм-конструкторе.':
    'Could not evaluate the ARM plan (broken format) — rebuild the plan in the Arm Builder.',
  'Факт тяжелее плана — вес не повышать, добавить запас RIR.':
    'Actual is heavier than planned — do not increase the weight, add RIR reserve.',
  '«План ↔ факт»: факт тяжелее плана {0} поз.{1}. {2}{3}':
    '"Plan ↔ actual": actual is heavier than planned at {0} pos.{1}. {2}{3}',
  'Не все плановые сеты выполнены — добрать объём, проверить восстановление.':
    'Not all planned sets completed — make up the volume, check recovery.',
  '«План ↔ факт»: недобор сетов {0} поз.{1} (недобрано {2}). {3}{4}':
    '"Plan ↔ actual": set shortfall at {0} pos.{1} (short by {2}). {3}{4}',
  'Нет строк «план ↔ факт» — заполните дневник тренировок (подходы/повторы/RIR): появятся подсказки по недоборам, тяжести и технике.':
    'No "plan ↔ actual" rows — fill in the training diary (sets/reps/RIR): hints on shortfalls, heaviness and technique will appear.',
  'Нет факта дневника по упражнениям плана ({0} поз.) — заполните дневник тренировок (подходы/повторы/RIR): появятся подсказки «план ↔ факт».{1}':
    'No diary actuals for plan exercises ({0} pos.) — fill in the training diary (sets/reps/RIR): "plan ↔ actual" hints will appear.{1}',
  'Остановить нагрузку и проверить симптомы.': 'Stop the load and check symptoms.',
  'Готовность красная: {0}{1}': 'Readiness red: {0}{1}',
  'Сохранить осторожный объём без накрутки.': 'Keep cautious volume without overreaching.',
  'Готовность жёлтая: {0}{1}': 'Readiness yellow: {0}{1}',
  'Нет сигналов готовности (сон/HRV/боль/sRPE) — заполните чек-ин или дневник: появится статус red/yellow/green и приоритет восстановления.':
    'No readiness signals (sleep/HRV/pain/sRPE) — fill in the check-in or diary: red/yellow/green status and recovery priority will appear.',
  'ACWR не рассчитан — заполните дневник sRPE: появится зона ok/caution/danger и подсказка по наращиванию объёма.':
    'ACWR not calculated — fill in the sRPE diary: ok/caution/danger zone and volume ramp hint will appear.',
  'ACWR {0} — danger (arm-acwr): срезать скачок нагрузки, объём не наращивать, проверить восстановление.':
    'ACWR {0} — danger (arm-acwr): cut the load spike, do not increase volume, check recovery.',
  'ACWR {0} — caution (arm-acwr): объём не наращивать, проверить восстановление.':
    'ACWR {0} — caution (arm-acwr): do not increase volume, check recovery.',
  'Боль-монитор (stop): {0}{1}': 'Pain monitor (stop): {0}{1}',
  'Боль-монитор (deload): {0}{1}': 'Pain monitor (deload): {0}{1}',
  'Боль-монитор (caution): {0}{1}': 'Pain monitor (caution): {0}{1}',
  'Боль-монитор не заполнен — укажите боль до/во время/на утро: появится вердикт правила нагрузки (не диагноз).':
    'Pain monitor not filled in — enter pain before/during/next morning: the load rule verdict will appear (not a diagnosis).',
  'Профиль WAF не заполнен (возраст/вес/пол) — заполните профиль: появятся заметки по возрастной группе, категории и мульти-зачёту.':
    'WAF profile not filled in (age/weight/sex) — fill in the profile: notes on age group, category and multi-class scoring will appear.',
  'Сигналы в норме — критичных рекомендаций нет; продолжайте по плану и следите за дневником.':
    'Signals normal — no critical recommendations; continue as planned and keep the diary.',
  'Сигналы в норме — критичных рекомендаций нет.': 'Signals normal — no critical recommendations.',
  'Данные: план/дневник/готовность/ACWR/боль/WAF проверены.': 'Data: plan/diary/readiness/ACWR/pain/WAF checked.',
  'Рекомендаций ARM нет — данных для разбора не найдено.': 'No ARM recommendations — no data found for analysis.',
  'Рекомендаций ARM: {0} · stop {1} · warn {2} · info {3}.':
    'ARM recommendations: {0} · stop {1} · warn {2} · info {3}.',
  план: 'plan',
  варианты: 'variants',
  заметки: 'notes',
  'чек-ины': 'check-ins',
  'решения по боли': 'pain decisions',
  'профиль силы': 'strength profile',
  'Ключ {0} пропущен: некорректный JSON.': 'Key {0} skipped: invalid JSON.',
  'Ключ {0} пропущен: ожидался объект плана с weeks[].': 'Key {0} skipped: expected a plan object with weeks[].',
  'Ключ {0} пропущен: ожидался массив.': 'Key {0} skipped: expected an array.',
  'Вариант плана без id пропущен.': 'Plan variant without id skipped.',
  'Заметка к упражнению пропущена: некорректная структура.': 'Exercise note skipped: invalid structure.',
  'Заметка к упражнению без id пропущена.': 'Exercise note without id skipped.',
  'Чек-ин пропущен: ожидался объект.': 'Check-in skipped: expected an object.',
  'Чек-ин пропущен: нет id/week/dateIso.': 'Check-in skipped: missing id/week/dateIso.',
  'Решение по боли пропущено: ожидался объект.': 'Pain decision skipped: expected an object.',
  'Решение по боли пропущено: нет id/week/dateIso/action.': 'Pain decision skipped: missing id/week/dateIso/action.',
  'Запись профиля силы пропущена: невалидные поля.': 'Strength profile entry skipped: invalid fields.',
  'Вид «{0}»: дублей одной недели после слияния — оставлен самый свежий (убрано {1}).':
    'Kind "{0}": duplicates of one week after merge — kept the freshest (removed {1}).',
  'Storage недоступен — слияние невозможно.': 'Storage unavailable — merge impossible.',
  'Вид «{0}»: лимит хранения {1} — при слиянии отброшено старых записей: {2}.':
    'Kind "{0}": storage limit {1} — old entries dropped during merge: {2}.',
  'Health-виды (заметки, чек-ины, решения по боли, профиль силы) не сливались: нужно явное согласие ARM на health-данные.':
    'Health kinds (notes, check-ins, pain decisions, strength profile) were not merged: explicit ARM consent for health data is required.',
  'В бэкапе нет ARM-сущностей для слияния (план/варианты/заметки/чек-ины/боль/профиль силы).':
    'The backup has no ARM entities to merge (plan/variants/notes/check-ins/pain/strength profile).',
  'writeArmVariantStore вернул false': 'writeArmVariantStore returned false',
  'Ошибка записи при слиянии: {0}. Изменения откачены.': 'Write error during merge: {0}. Changes rolled back.',
  'Ошибка записи при слиянии: {0}. Откат выполнен неполностью (ключи: {1}).':
    'Write error during merge: {0}. Rollback incomplete (keys: {1}).',
  'неизвестная ошибка': 'unknown error',
  'Слияние не выполнено: {0}': 'Merge not completed: {0}',
  'изменений нет': 'no changes',
  применено: 'applied',
  'предпросмотр (Storage не изменён)': 'preview (Storage not modified)',
  ', предупреждений {0}': ', warnings {0}',
  'Слияние по сущностям: записей {0}, конфликтов {1}; изменено: {2}; {3}{4}.':
    'Merge by entity: records {0}, conflicts {1}; changed: {2}; {3}{4}.',
  'Изометрия 3×3 с': 'Isometric 3×3 s',
  '3 подхода по 3 с · максимальная сила и RFD': '3 sets of 3 s · maximal strength and RFD',
  'Изометрия 3×20 с': 'Isometric 3×20 s',
  '3×20 с · выносливость хвата и удержание': '3×20 s · grip endurance and holding',
  Пронация: 'Pronation',
  'Боковое давление (Side pressure)': 'Side pressure',
  'Тяга на себя (Back pressure)': 'Back pressure (pull toward yourself)',
  'Hammer (молот)': 'Hammer (hammer curl)',
  'наблюдение/практика, не норматив': 'observation/practice, not a standard',
  'n=9 vs 9, элитные vs силовые: выше момент в 3×3 с и 3×20 с, RFD выше только в 3×3 с, сильнее падение оксигенации в 3×20 с — не популяционная норма':
    'n=9 vs 9, elite vs strength: higher torque in 3×3 s and 3×20 s, RFD higher only in 3×3 s, stronger oxygenation drop in 3×20 s — not a population norm',
  'n=17, поперечное; не норматив': 'n=17, cross-sectional; not a standard',
  'наблюдение/практика; без популяционных норм; не диагноз; L/R-асимметрия — ориентир для наблюдения, не медицинский порог':
    'observation/practice; no population norms; not a diagnosis; L/R asymmetry is a guide for observation, not a medical threshold',
  Левая: 'Left',
  Правая: 'Right',
  'Пропущено некорректных записей: {0}.': 'Invalid entries skipped: {0}.',
  'Записей профиля силы нет — сохраните первый тест.': 'No strength profile entries — save the first test.',
  'Недостаточно пары L/R одного протокола для расчёта асимметрии.':
    'Not enough L/R pairs of the same protocol to calculate asymmetry.',
  'Асимметрия L/R {0}% — наблюдение, не диагноз/не норматив.':
    'L/R asymmetry {0}% — observation, not a diagnosis/not a standard.',
  'Асимметрия L/R {0}% — наблюдение.': 'L/R asymmetry {0}% — observation.',
  'Хват «{0}»: асимметрия L/R {1}% — наблюдение, не диагноз/не норматив.':
    'Grip "{0}": L/R asymmetry {1}% — observation, not a diagnosis/not a standard.',
  '{0} · {1}{2}: {3} кг / цель {4} кг ({5}{6}%)': '{0} · {1}{2}: {3} kg / goal {4} kg ({5}{6}%)',
  '{0} · {1}{2}: нет данных (цель {3} кг)': '{0} · {1}{2}: no data (goal {3} kg)',
  Дата: 'Date',
  Протокол: 'Protocol',
  Хват: 'Grip',
  Сторона: 'Side',
  'Вес, кг': 'Weight, kg',
  'RFD, кг/с': 'RFD, kg/s',
  'Удержание, с': 'Hold, s',
  'Вес тела, кг': 'Body weight, kg',
  Заметка: 'Note',
  тяжёлая: 'heavy',
  'статика-lock': 'static lock',
  'пульсы (сухожилие)': 'pulses (tendon)',
  изоляция: 'isolation',
  'стол-ремень': 'table-strap',
  'памп/кровоток': 'pump/blood flow',
  'Антагонист: разгибатели 2×15–20 (tennis elbow)': 'Antagonist: extensors 2×15–20 (tennis elbow)',
  'Антагонист: разгибатели 2×15 (баланс flex/ext)': 'Antagonist: extensors 2×15 (flex/ext balance)',
  'Антагонист: супинация лёгкая 2×12 (баланс ротации)': 'Antagonist: light supination 2×12 (rotation balance)',
  'Антагонист: пронация-пульсы 2×15 (баланс ротации)': 'Antagonist: pronation pulses 2×15 (rotation balance)',
  'Антагонист: наружная ротация 2×15 (манжета)': 'Antagonist: external rotation 2×15 (cuff)',
  'Якорь: антиротация уже в пуле — держать корпус квадрат':
    'Anchor: anti-rotation already in the pool — keep the torso square',
  'Антагонист: экстензоры-раскрытия 2×20–25 (перегруз сгибателей)':
    'Antagonist: extensor openings 2×20–25 (flexor overload)',
  'Реакция на Go (партнёр/таймер)': 'Reaction to Go (partner/timer)',
  '5× старт, не в отказ': '5× start, not to failure',
  'Удержания в ремне 10с (своя слабая фаза)': '10s holds in the strap (your weak phase)',
  '10×10с, отдых 60–90с': '10×10s, rest 60–90s',
  'Короткие схватки 10–15с (сброс хвата между)': 'Short bouts 10–15s (grip reset between)',
  '3–5 раундов, не в отказ': '3–5 rounds, not to failure',
  'Н2: объём +1 сет @65–70%': 'W2: volume +1 set @65–70%',
  'Н3: делод −1 сет, изометрия': 'W3: deload −1 set, isometric',
  'Н1: техника 8–12 @60–65%': 'W1: technique 8–12 @60–65%',
  'strength-side: статика ремнём 3×6, без 5×5 (humerus)': 'strength-side: strap isometric 3×6, no 5×5 (humerus)',
  'tendon: пульсы/high-rep 2 сета, RIR≥3, −5п.п.': 'tendon: pulses/high-rep 2 sets, RIR≥3, −5 p.p.',
  'beginner: RIR≥3, −5п.п.': 'beginner: RIR≥3, −5 p.p.',
  '50+: −1 сет, RIR+1': '50+: −1 set, RIR+1',
  '+ {0} (профилактика)': '+ {0} (prevention)',
  'Ось цела': 'Axis intact',
  'кисть–локоть–плечо на одной линии': 'wrist–elbow–shoulder in one line',
  'Запястье впереди': 'Wrist in front',
  'не позади плеча': 'not behind the shoulder',
  'Плечо не внутрь': 'Shoulder not inward',
  'не ушло внутрь/назад (защита ≠ завал)': 'not drifted inward/back (defense ≠ collapse)',
  'Локоть стоит': 'Elbow holds',
  'не едет по подушке': 'does not slide on the pad',
  'Разминка сделана': 'Warm-up done',
  'кровь в локте/кисти, лёгкие подходы': 'blood in the elbow/wrist, light sets',
  '⛔ broken arm position — стоп: тяжёлый стол сегодня запрещён (сбоит: {0})':
    '⛔ broken arm position — stop: heavy table is forbidden today (failing: {0})',
  'дожим на максимуме в проигрыше — торсия пиковая (сдайся/уйди в ремень, не держи на кости)':
    'finishing the press at max while losing — peak torsion (give up/go to the strap, do not hold on the bone)',
  'локоть ~{0}° <90° под нагрузкой — острый угол + торсия': 'elbow ~{0}° <90° under load — acute angle + torsion',
  'усталость + борьба до конца — моторика плывёт, риск позы':
    'fatigue + fighting to the end — motor control drifts, position risk',
  'ось разбита — момент уходит в кость, а не в мышцы': 'axis broken — torque goes into the bone, not the muscles',
  'пресс на разбитой оси — запрещён (только по оси + tendon≤18)':
    'press on a broken axis — forbidden (only on-axis + tendon≤18)',
  'Teen 14–17: риск не shaft, а medial epicondyle — без отказов и без максимумов в проигрыше.':
    'Teen 14–17: the risk is not the shaft but the medial epicondyle — no failure and no maxes while losing.',
  'Опасной динамики нет.{0}': 'No dangerous dynamics.{0}',
  'wristFlex: нет замера — 3с изометрия сгибания кисти в ремне.':
    'wristFlex: no measurement — 3s wrist flexion isometric in the strap.',
  'pron: нет замера — 3с пронация в ремне.': 'pron: no measurement — 3s pronation in the strap.',
  'rising: нет замера — 3с подъём костяшек в ремне.': 'rising: no measurement — 3s knuckle rise in the strap.',
  'pinHold: нет замера — удержание в слабом углу до отказа.':
    'pinHold: no measurement — hold in the weak angle to failure.',
  'Усталость {0}% (раунд1 {1}с → раунд3 {2}с): выносливость поздних раундов — статика 10–20с + TUT.':
    'Fatigue {0}% (round 1 {1}s → round 3 {2}s): late-round endurance — isometrics 10–20s + TUT.',
  'Силы стола нет — замерь 4 точки: wristFlex/pron/rising (кг, 3с) + pinHold (с). Референс: isokinetic 60°/s сила, 180°/s мощность.':
    'No table strength — measure 4 points: wristFlex/pron/rising (kg, 3s) + pinHold (s). Reference: isokinetic 60°/s strength, 180°/s power.',
  'сгибание кисти': 'wrist flexion',
  пронация: 'pronation',
  райзинг: 'rising',
  'Заполнено {0}/4. Слабое звено стола: {1}.': 'Filled {0}/4. Weak link of the table: {1}.',
  'Усталость к 3-му раунду: {0}%.': 'Fatigue by round 3: {0}%.',
  'Добрать замеров: {0}.': 'Missing measurements: {0}.',
  'Заполнено {0}/4 (только pinHold {1}с). Добавь кг-замеры трёх векторов.':
    'Filled {0}/4 (only pinHold {1}s). Add kg measurements for the three vectors.',
  'Версия RT неизвестна — на рекордных весах вращение версий V1/V2 гуляет (замер тренировочный)':
    'RT version unknown — at record weights rotation varies between V1/V2 versions (training measurement)',
  'RT {0} — на рекордах крутится иначе, чем V3 (замер тренировочный)':
    'RT {0} — at records it rotates differently from V3 (training measurement)',
  'Диски не калиброваны — вес спорный (AUSA: калиброванные или взвешенные)':
    'Plates not calibrated — weight disputed (AUSA: calibrated or weighed)',
  'Поправка дисков {0}{1} кг — вес скорректирован, замер тренировочный':
    'Plate correction {0}{1} kg — weight adjusted, training measurement',
  'Жидкий мел — запрещён IronMind, замер тренировочный': 'Liquid chalk — forbidden by IronMind, training measurement',
  'Холодный зал/снаряд — хват плывёт раньше силы': 'Cold gym/implement — grip slips before strength does',
  'Диаметр {0} мм ≠ канон RT {1} мм — сравнивать %WR нельзя':
    'Diameter {0} mm ≠ RT canon {1} mm — %WR cannot be compared',
  'Условия чистые — замер идёт в зачёт': 'Conditions clean — measurement counts',
  'Замер тренировочный: {0}': 'Training measurement: {0}',
  'Мёртвые точки — баланс': 'Dead points — balance',
  'Асимметрия {0}% ≥12%': 'Asymmetry {0}% ≥12%',
  'Асимметрия ≥12% — критично (cap 49)': 'Asymmetry ≥12% — critical (cap 49)',
  'Асимметрия {0}% ≥7%': 'Asymmetry {0}% ≥7%',
  'Асимметрия {0}% — норма': 'Asymmetry {0}% — normal',
  'Side {0} >6 ранние нед': 'Side {0} >6 early wks',
  'Side {0} — в допуске': 'Side {0} — within allowance',
  'Side: план не подключён — humerus-объём не оценен': 'Side: plan not connected — humerus volume not assessed',
  'Кондиционирование сухожилий {0} >22': 'Tendon conditioning {0} >22',
  'Кондиционирование сухожилий {0} >{1}': 'Tendon conditioning {0} >{1}',
  'Кондиционирование сухожилий {0}/{1} — в допуске': 'Tendon conditioning {0}/{1} — within allowance',
  'Tendon {0} >12 для beginner (лимит новичка 12)': 'Tendon {0} >12 for beginner (beginner limit 12)',
  'Tendon: план не подключён — недельная нагрузка не оценена': 'Tendon: plan not connected — weekly load not assessed',
  Отлично: 'Excellent',
  'Есть лимитер': 'There is a limiter',
  Критично: 'Critical',
  'Новичок: первые 3 месяца только 70% техника, без борьбы в полную силу.':
    'Beginner: first 3 months only 70% technique, no full-strength wrestling.',
  '100% спарринг запрещён в deload.': '100% sparring is forbidden in deload.',
  '100% спарринг запрещён в пиковую неделю.': '100% sparring is forbidden in peak week.',
  'Tendon {0} >18 — только 70% техника.': 'Tendon {0} >18 — only 70% technique.',
  '100% уже был на неделе — второй только 70%.': '100% already done this week — the second only 70%.',
  'Накопление + tendon>14 — снизить до 90%.': 'Accumulation + tendon>14 — reduce to 90%.',
  '90% в deload/пик — снизить до 70%.': '90% in deload/peak — reduce to 70%.',
  'Партнёр {0}{1} кг — вне ±5 кг, только 70%.': 'Partner {0}{1} kg — outside ±5 kg, only 70%.',
  'тяга на себя': 'pull toward yourself',
  бок: 'side',
  'Векторов нет — оцени rising/pron/back/side 0–10 в трёх точках: старт/середина/пин.':
    'No vectors — rate rising/pron/back/side 0–10 at three points: start/mid/pin.',
  'Слабый вектор: {0} (среднее {1}/10).': 'Weak vector: {0} (avg {1}/10).',
  'Слабый вектор не выделяется.': 'No weak vector stands out.',
  'Просадки старт→пин: {0}.': 'Start→pin drops: {0}.',
  'Просадок старт→пин ≥2 нет.': 'No start→pin drops ≥2.',
  'Потеря containment: rising+pron сыплются парой — чинить пальцы/cup первым.':
    'Containment loss: rising+pron drop as a pair — fix fingers/cup first.',
  'Упражнение не найдено в каталоге.': 'Exercise not found in the catalog.',
  'Плато/застой ({0} нед): предложена замена {1} → {2} (та же группа/мышца, SFR-эвристика).':
    'Plateau/stagnation ({0} wks): replacement suggested {1} → {2} (same group/muscle, SFR heuristic).',
  'Подходящей замены в каталоге нет — снизьте нагрузку/объём или смените вариант вручную.':
    'No suitable replacement in the catalog — reduce load/volume or change the variant manually.',
  'Кондиционирование сухожилий {0} > лимита {1} (эвристика уровня) — спортивные сеты не считаются в лимит.':
    'Tendon conditioning {0} > limit {1} (level heuristic) — sport sets are not counted toward the limit.',
  'Сухожилия: кондиционирование {0}/{1} (эвристика), спортивная работа {2} — без валидированного капа.':
    'Tendons: conditioning {0}/{1} (heuristic), sport work {2} — no validated cap.',
  'ACWR {0} — факт': 'ACWR {0} — actual',
  'Tendon ACWR {0} — факт': 'Tendon ACWR {0} — actual',
  'Table {0}% — факт': 'Table {0}% — actual',
  'нет данных (нужен дневник sRPE ≥2 сесс.)': 'no data (sRPE diary with ≥2 sessions required)',
  'элемент каталога не объект': 'catalog item is not an object',
  'дублирующийся id: {0}': 'duplicate id: {0}',
  'Вариант · нед {0}': 'Variant · wk {0}',
};

export default DICT;
