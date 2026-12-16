# ARM: исследование и сверка с движком (2026-12)

Повторный аудит арм-планировщика: что говорит литература и практика, что из этого
уже в коде, что изменено, а что сознательно оставлено как «практика/эвристика».
Все PMID/DOI проверены через Crossref/OpenAlex (`evidence_citation`); у каждого
утверждения указан уровень доказательности.

## 1. Вопросы и источники

### Q1. Баланс ротаторов плеча у армрестлеров

**Gonzaga LLS, Pascoa MA, Moreira PR, et al. Analysis of shoulder rotator training
by arm wrestlers. Acta Ortop Bras. 2026;34(1). PMID 41696553, PMC12904635,
doi:10.1590/1413-785220263401e296294.**

- 17 армрестлеров международного уровня, изокинетический Biodex (сила и мощность).
- ER/IR (внешняя/внутренняя ротация) = **57% в power-тесте** против норматива **66%**
  (p=0.001) и **58% в strength-тесте** против **64%** (p=0.064).
- Вывод авторов: внутренние ротаторы доминируют, внешняя ротация отстаёт.
- Уровень: поперечное исследование (Level 4); нормативы 64/66% — из той же работы.
- Что это меняет: порог «риск» для ARM — **<0.64**, «внимание» — **0.64–<0.66**;
  прежний общий порог 0.75 (IJSPT-2023) в PubMed не подтверждён и убран.

**Ismaily HA, et al. Shoulder-Focused Exercise for External-Rotator Capacity and
Rotator-Cuff Strength Balance in Overhead Athletes: SR/MA. Med Sci (Basel).
2026;14(7):696. PMID 43091336.**

- 10 РКИ; ER-сила SMD 0.25 (95% CI −0.48…0.98, very low certainty), ER:IR MD 0.06
  (95% CI −0.54…0.65, very low certainty) — все интервалы включают ноль.
- Вывод: доказательств, что ER-упражнения улучшают ER-силу/ER:IR, недостаточно.
- Что это меняет: рекомендация ER-работы остаётся (низкий риск), но в коде/UI
  помечена «практика», без обещания доказанного эффекта.

### Q2. Перелом плеча в армрестлинге: поза и ось

**Öğümsöğütlü E, Özcan S. Trunk rotation and hand-elbow-shoulder axis disruption
increase the risk of humeral shaft fractures during arm wrestling: a video analysis
study. BMC Sports Sci Med Rehabil. 2026. PMID 42204597.**

- 74 видео переломов + 74 соперника без травмы; две ортопедические оценки.
- Переломы чаще в защите — 62.2%; значимы поворот туловища в сторону атаки
  (p<0.001) и нарушение оси кисть–локоть–плечо (81.1%, p<0.001), кисть позади плеча.
- Уровень: ретроспективное сравнительное наблюдение (Level 4).
- Что это меняет: наш `axisCheck` (trunkRotatedTowardAttack / wristElbowShoulderAligned /
  wristBehindShoulder / defense+sideMax) соответствует факторам риска; добавлен PMID
  в комментарии, поведение не менялось (без числовых порогов из видео).

**Kruczyński J, et al. Radiological and biomechanical analysis of humeral fractures
occurring during arm wrestling. Med Sci Monit. 2012. PMID 22534710, PMC3560640.**

- 9 случаев + FEM-модель: максимальное напряжение при торсионной нагрузке ~60 МПа
  на 115 мм выше локтя, медиально-задняя сторона.
- Уровень: серия случаев + биомеханическая модель (Level 4–5).
- Что это меняет: обоснование torsional-механики перелома; не используется как
  числовой порог.

### Q3. Травмы и техника (hook)

**Melkonyan A, Petrosyan T. Injury patterns and technique-specific determinants in
competitive arm wrestling. J Sports Med Phys Fitness. 2026. PMID 42741895.**

- 46 соревнующихся, анонимный опрос; без клинической/рентген-верификации.
- Локоть — 54.3%, плечо 23.9%, кисть 13.0%; мышцы/связки 45.6%, переломы 34.8%.
- Hook ассоциирован с травмой локтя: OR 2.5 (95% CI 1.1–5.8, p=0.03), но авторы
  прямо называют это exploratory (малая выборка).
- Уровень: поперечное исследование (Level 4), exploratory.
- Что это меняет: hook-кап **12 сетов/нед** остаётся, но помечен «практика/эвристика»;
  риск локтя при hook — Melkonyan 2026, ЭМГ-нагрузка flexor-pronator — Marotta 2026.

**Marotta N, Lopresti E, Zangari F, et al. The Role of Kinematic and
Electromyographic Analysis of the Elbow in Arm Wrestlers. Applied Sciences.
2026;16(2):713. doi:10.3390/app16020713.**

- 11 мужчин-hook-специалистов с медиальным эпикондилитом, 10-сессионная реабилитация
  (мануальная терапия + high-power laser), sEMG + инерциальный сенсор.
- PT concentric 30.14→127.3 µV, бицепс −9.1 п.п., разгибатель пальцев −6.4 п.п.;
  авторы трактуют как перераспределение нагрузки с медиального эпикондилеза.
- Уровень: single-group pre–post (Level 4), малая выборка; не РКИ.
- В PubMed/Europe PMC не индексирована, но Crossref подтверждает DOI.
- Что это меняет: подтверждает flexor-pronator нагрузку hook; hook-кап 12 из статьи
  не следует — остаётся практикой.

### Q4. Делод

**Pancar Z, et al. Effects of deload periods in resistance training on muscle
hypertrophy and strength endurance in untrained young men using a randomized
within-subject design. Sci Rep. 2026. PMID 41730991.**

- 19 нетренированных мужчин, 8 недель; делод в недели 4 и 8: 1 сессия/нед, 2 сета
  на упражнение против 2 сессий/нед, 6–8 сетов.
- Разницы по толщине мышц и 10RM между условиями нет (все Δ CI включают ноль;
  единственное исключение — латеральная головка, p=0.073).
- Уровень: РКИ, within-subject, малая выборка, нетренированные (Level 2 с оговорками).
- Что это меняет: наш делод `weekMult 0.6` (−40% объёма) — консервативный;
  снижать частоту в делод-неделю не обязательно. Числа не менялись, добавлен источник.

**Практика (ArmProgress, 2026-09):** 4-недельный блок = 3 недели нагрузки + 1 лёгкая
неделя с −⅓ объёма и без живого стола. Уровень: мнение/практика (Level 5), не РКИ.

### Q5. Тейпер к старту

**Winwood PW, et al. Tapering and Peaking in the Weight Lifting Sports: A Systematic
Review of Athletes' Self-Reported Strategies. Sports Med. 2026;56(12):3099-3123.
PMID 42611173.**

- 7 исследований высокой методологической оценки (опросы/интервью; weightlifting,
  powerlifting, strongman, CrossFit, Highland Games).
- Тейпер обычно 5–9 дней; объём −40–45%; peak volume за 4–6 недель, intensity —
  2–3 недели до старта; прекращение тренировки 1.5–4 дня.
- Уровень: SR самоотчётов (Level 3–4), не РКИ исходов.
- Что это меняет: наш WAF-тейпер A=3 недели — **практика**, длиннее типичного
  weightlifting-тейпера; число не менялось без продуктового решения, добавлен источник
  и честная пометка.

### Q6. Частота тренировок

**Boutagy AG, McKean M. Resistance Training Frequency and Muscle Hypertrophy: a
Systematic Review and Meta-Analysis of Volume-Equated Trials. 2026. PREPRINT
doi:10.64898/2026.10.07.26365015.**

- При уравненном недельном объёме частота 1–3×/мышцу/нед даёт близкий результат;
  объём — основной драйвер.
- Уровень: препринт SR/MA (Level 2, не прошёл peer review).
- Что это меняет: дефолт 6/24 не меняется; `coveragePriority` (+2 упражнения/+4 сета)
  — осознанная опция, которая добавляет объём, а не «научную необходимость 2×».

**Практика (ArmProgress, 2026-09):** 2–3 тяжёлые сессии/нед, 2 — если есть отдельный
зал; прогрессия — все сеты у верхней границы при RIR 1–2 две сессии подряд.
Уровень: практика (Level 5).

### Q7. Сухожилия и эксцентрика

**Manieu Seguel J, et al. Tendon morphological and mechanical responses to eccentric
and heavy-slow resistance training in Achilles and patellar tendinopathy: a scoping
review. BMC Sports Sci Med Rehabil. 2026. PMID 43108098.**

- Эксцентрика и HSRT — распространённые стратегии нагрузки при тендинопатии
  Ахилла/надколенника; доказательства гетерогенны, прямых данных по локтю/армрестлингу нет.
- Уровень: scoping review (Level 3–4), не локоть.
- Что это меняет: эксцентрик flexor-pronator остаётся «практикой», без заявления
  доказанного эффекта; наши tendon-капы — эвристика, не РКИ.

**Практика (ArmProgress, 2026-11):** 10–15 мин разминки, не повышать нагрузку
скачком, 2–3 тяжёлые сессии/нед, баланс экстензоров/супинации, избегать «плечо
отведено от кисти» и разогнутой кисти под нагрузкой, осторожно с 100% стола.
Уровень: практика (Level 5).

### Q8. Оценка 1RM и RIR

**García-Ramos A, et al. Concentric-Only Versus Touch-and-Go Bench Press 1RM.
Sports Health. 2021. PMID 33541232.** — точность предсказания 1RM по повторам
зависит от упражнения, пола, истории тренировок и числа повторов. Уровень: Level 2–3.
**Holmes G, et al. Accuracy of different methods for predicting proximity to failure.
J Sports Sci. 2026. PMID 43034269.** — RIR/RPE не идеальны; RIR тренируем, но
систематически смещён. Уровень: РКИ (Level 2).
- Что это меняет: Epley остаётся практической формулой; кламп ≤10 эффективных
  повторов и пометка «оценка» — обоснованы, числа не менялись.

## 2. Что исправлено в коде по итогам исследования

- `arm-shoulder-erir.engine.ts`: авторство Gonzaga/Pascoa 2026 (PMID 41696553);
  убраны неподтверждённые сырые Nm и норма IJSPT-2023; порог 0.75 → **0.66**
  (power-норматив Gonzaga), risk <0.64; ER-работа помечена «практика» + оговорка
  Ismaily 2026 (PMID 43091336); механика перелома — Kruczyński 2012 (PMID 22534710).
- `arm-pro5-safety.engine.ts`: Marotta 2026 переподписан по DOI
  (10.3390/app16020713; в PubMed/EPMC не индексирована) — flexor-pronator/hook ЭМГ;
  hook-кап 12 — «практика/эвристика»; риск локтя — Melkonyan 2026 (PMID 42741895,
  exploratory); эксцентрик — практика + PMID 43108098; «ретроспектива AMC 2023» —
  практика.
- `arm-finalize.engine.ts`: rationale hook-капа — Melkonyan 2026 (PMID 42741895)
  + Marotta 2026 (DOI 10.3390/app16020713, flexor-pronator) + «кап — практика».
- `arm-builder.engine.ts`: атрибуция ER/IR — Gonzaga/Pascoa 2026; делод — Pancar 2026
  (PMID 41730991) + практика −⅓; тейпер — Winwood 2026 (PMID 42611173).
- `arm-annual.ts`: WAF-тейпер 3 нед — практика (Winwood 2026: 5–9 дней, −40–45%).
- `arm-calibration.engine.ts`: Epley — практика; точность reps-to-failure — García-Ramos
  2021 (PMID 33541232); RIR — Holmes 2026 (PMID 43034269).
- `arm-bridge-payload` / `arm-diagnostics-hub` / `arm-selector` / `arm-types`: атрибуция
  Gonzaga/Pascoa 2026 + PMID.
- Новый `arm-citation-integrity.test.ts`: Marotta подписан DOI 10.3390/app16020713,
  есть PMID 41696553/42741895/41730991/Melkonyan.
- `arm-shoulder-erir.test.ts`: границы 0.64/0.66, строка с PMID 41696553.

## 3. Что сознательно НЕ менялось

- **Hook-кап 12** — число не из РКИ; снижать/поднимать без данных нельзя.
- **Делод 0.6** — консервативнее практики −⅓ и РКИ Pancar; менять число без
  продуктового решения не стали.
- **WAF-тейпер A=3 нед** — расходится с weightlifting-самоотчётами (5–9 дней),
  но это спортивная практика WAF; изменение требует решения тренера/продукта.
- **Частота 6/24 по умолчанию** — препринт подтверждает приоритет объёма; опция
  `coveragePriority` остаётся осознанной.
- **Бенчмарки** (GripStrength/IronMind) — вендорские ориентиры, не научные нормы;
  так и подписаны.
- **Armlifting** — рецензируемых протоколов Rolling Thunder/Axle не найдено;
  канон клуба остаётся «практика».

## 4. Ограничения исследования

- PubMed E-utilities в этой сети периодически отдавал HTTP 429; использован Europe PMC
  (полные абстракты) и Crossref/OpenAlex для проверки ссылок.
- Веб-поиск DuckDuckGo в этой сессии не отдавал результатов; практика взята с
  ArmProgress (открытые статьи 2026) и max-arm.com (Max Polishchuk), это Level 5.
- Полные тексты читались только там, где они открыты; сырые Nm из Gonzaga 2026
  не использованы, потому что абстракт их не содержит.
- Прямых РКИ по армрестлингу/армлифтингу почти нет: большинство чисел движка —
  практика/эвристика, и теперь это явно помечено.

## 5. Дополнительные источники (2026-12-16, паритет с BB-Auto)

Все PMID/DOI проверены Crossref/OpenAlex (`evidence_citation`).

- **Moloney DP, Feeley I, Hughes AJ, et al. Injuries associated with arm wrestling:
  a narrative review. J Clin Orthop Trauma. 2021;18:30-37. PMID 33996446,
  doi:10.1016/j.jcot.2021.04.010.** — обзор спектра травм локтя/плеча/кисти;
  Level 4 (narrative review). Используется в методике как обоснование техники/разминки
  и границы «не диагноз».
- **Robinson ZP, Pelland JC, Remmert JF, et al. Exploring the Dose–Response
  Relationship Between Estimated Resistance Training Proximity to Failure, Strength
  Gain, and Muscle Hypertrophy: A Series of Meta-Regressions. Sports Med.
  2024;54(9):2209-2231. PMID 38970765, doi:10.1007/s40279-024-02069-2.** — Level 2
  (meta-regressions): близость к отказу — управляемая переменная; RIR 1–2 остаётся
  практическим коридором, числа движка не менялись.
- **Refalo MC, Helms ER, Robinson ZP, et al. Similar muscle hypertrophy following
  eight weeks of resistance training to momentary muscular failure or with
  repetitions-in-reserve in resistance-trained individuals. J Sports Sci.
  2024;42(1):85-101. PMID 38393985, doi:10.1080/02640414.2024.2321021.** — РКИ,
  Level 2: тренировка с RIR даёт сопоставимую гипертрофию; поддерживает отказ от
  «всегда до отказа».
- **Zourdos MC, Klemp A, Dolan C, et al. Novel Resistance Training–Specific Rating
  of Perceived Exertion Scale Measuring Repetitions in Reserve. J Strength Cond Res.
  2016;30(1):267-275. PMID 26049792, doi:10.1519/JSC.0000000000001049.** — Level 2–3:
  шкала RIR/RPE; основа практической калибровки.
- **Suchomel TJ, Nimphius S, Bellon CR, et al. Training for Muscular Strength:
  Methods for Monitoring and Adjusting Training Intensity. Sports Med.
  2021;51(10):2051-2066. PMID 34101157, doi:10.1007/s40279-021-01488-9.** — обзор
  методов мониторинга интенсивности; Level 3.
- **Coletta F, Cesanelli L, Kamandulis S, Conte D. Comparative Analysis of Elbow
  Flexor Morphology, Physiology, and Performance Between Arm Wrestlers and
  Strength-Trained Athletes. J Strength Cond Res. 2025;39(5):579-586.
  PMID 40030076, doi:10.1519/JSC.0000000000005071.** — Level 4: сгибатели локтя —
  ключевой детерминант у армрестлеров; поддерживает объём/акцент на сгибателях.

**Что это меняет:** новых медицинских чисел/дозировок нет; добавлены принципы
методики (`arm-methodology.ts`) с уровнями доказательности и честными пометками
«практика/эвристика» там, где прямых данных по армрестлингу нет.

## 6. Новые источники (2026-12-16, топ-уровень волны 2)

Дополнение к §5: переломы плеча и возврат в спорт, подростковый медиальный
эпикондилез, доза–ответ «объём/частота». Все PMID/DOI сверены Crossref/OpenAlex
(`evidence_citation`); абстракты получены через Europe PMC/PubMed (полные тексты не
читались). Прямых РКИ по армрестлингу по-прежнему нет: это ретроспективные серии
случаев, focused review и многоцентровое case-control по травмам, плюс
мета-регрессии по общему силовому тренингу (не армрестлинг).

**Karadeniz E, Demiroz A, Oktem F, Memisoglu K, Kesemenli C. Humeral fractures
sustained during arm wrestling. Eur J Trauma Emerg Surg. 2022;48(4):3109-3114.
PMID 34981137, doi:10.1007/s00068-021-01852-4.**

- Ретроспектива 2000–2020: 19 пациентов с переломом диафиза плеча в армрестлинге;
  у всех — спиральный перелом дистальной трети доминантной (правой) руки; медиальный
  бабочковидный фрагмент — 11 (57.9%); оперативно — 7 (36.8%); радиальный паралич
  при поступлении — 5 (26.3%), к последнему осмотру неврологического дефицита и
  значимой потери объёма движений нет; консервативное и оперативное лечение дали
  удовлетворительные результаты.
- Уровень: ретроспективная серия случаев (Level 4; в статье Level of evidence IV).
- Что это меняет: принцип `humeral-fracture-return` — перелом плеча в армрестлинге
  реальная костная травма с риском радиального паралича; числа движка не менялись.

**Şahbat Y, Kütük E, Çat G, Ünsalan O, Kart H, Topkar OM, Baysal Ö, Erol B.
An unusual injury pattern: arm wrestling injury, treatment modalities, clinical
outcomes, and return to sport. Ulus Travma Acil Cerrahi Derg. 2023;29(6):733-740.
PMID 37278079, PMC10315927, doi:10.14744/tjtes.2023.34247.**

- Ретроспектива 2008–2020: 22 пациента (18 мужчин / 4 женщины, средний возраст
  20±6.1 года, диапазон 12–33; 2 профессионала). DASH при переломе диафиза плеча на
  последнем осмотре (в среднем через 4 года) — 0.57 (min 0, max 1.7). Пациенты с
  изолированными мягкотканными травмами вернулись в спорт в течение 1 месяца;
  переломы диафиза плеча — позже и с более низким функциональным баллом (p<0.05).
  Долгосрочной нетрудоспособности не было; пациенты с мягкотканными травмами
  продолжали армрестлинг чаще, чем с костными (p<0.001).
- Уровень: ретроспективная серия случаев (Level 4).
- Что это меняет: принцип `humeral-fracture-return` — возврат после костной травмы
  медленнее, чем после мягкотканной, но конкретных сроков возврата после перелома
  статья не даёт (только «позже»); в плане возврат — медицинское решение, не
  самопропись, числа движка не менялись.

**Fares MY, Abboud JA. Humeral Fracture in a Female Arm Wrestler: A Patient-Centered
Focused Review. Clin Med Res. 2023;21(2):105-111. PMID 37407215, PMC10321728,
doi:10.3121/cmr.2023.1787.**

- Focused review + случай у женщины-армрестлера: вращательная нагрузка передаёт
  стресс в дистальный отдел плеча, вызывая спиральный перелом; возможные осложнения —
  радиальный паралич и бабочковидные фрагменты; тактика зависит от случая: смещённые
  переломы часто оперируют, несмещённые — консервативно; прогноз часто благоприятный.
- Уровень: focused review + случай (Level 4–5).
- Что это меняет: принцип `humeral-fracture-return` — механизм, осложнения и тактика
  для обоснования «стоп до врача»; числа движка не менялись.

**Park I, Cho SH, Park HY, Im JH, Joo SY, Park IJ, Jeong C. Adolescent arm
wrestling–related medial epicondyle fractures: carrying angle and body mass index as
associated anatomic and anthropometric factors. J Orthop Surg Res. 2026;21(1):692.
PMID 43114372, PMC13821905, doi:10.1186/s13018-026-07234-z.**

- Многоцентровое case-control (6 больниц одного академического центра, 2010–2024):
  19 подростков с переломом медиального эпикондилеза при армрестлинге против
  19 age/sex-matched контролей с supracondylar-переломом. В группе перелома больше
  carrying angle (18.78°±2.91° против 14.28°±2.55°, p<0.001, d=1.64) и выше BMI
  (21.01±2.33 против 17.10±2.42 кг/м², p<0.001); возраст, рост и скелетная зрелость
  не различались (все p>0.2). Многофакторная логистическая регрессия: carrying angle
  aOR 1.593 (95% CI 1.060–2.393, p=0.025), BMI aOR 1.858 (95% CI 1.081–3.196,
  p=0.025); McFadden pseudo R²=0.542.
- Уровень: многоцентровое case-control, наблюдательное (Level 3–4).
- Что это меняет: принцип `youth-medial-epicondyle` — у подростков армрестлинг
  связан с переломом медиального эпикондилеза; carrying angle/BMI — ассоциации, а не
  причина и не порог скрининга. Teen-метка (в хабе 14–15; примечание humerus-чеклиста — для 14–17), teen-нота humerus-danger и
  teenNote/режим «Без отказов» в плане остаются практикой/эвристикой (Level 5);
  Park 2026 не задаёт возрастной порог; числа движка не менялись.

**Pelland JC, Remmert JF, Robinson ZP, Hinson SR, Zourdos MC. The Resistance Training
Dose Response: Meta-Regressions Exploring the Effects of Weekly Volume and Frequency
on Muscle Hypertrophy and Strength Gains. Sports Med. 2025;56(2):481-505.
PMID 41343037, doi:10.1007/s40279-025-02344-w.**

- Серия multi-level мета-регрессий: 67 исследований, 2058 участников (средний
  возраст 25.16±5.22 года), поправка на длительность вмешательства и тренированность.
  Объём недельных сетов: posterior probability наклона >0 = 100% и для гипертрофии,
  и для силы — рост увеличивается с объёмом, но с убывающей отдачей (для силы
  убывающая отдача выраженнее). Частота: для гипертрофии posterior probability <100%
  (эффект совместим с пренебрежимым), для силы — 100% (положительный эффект с
  убывающей отдачей). Авторы отмечают важность разделения прямых/непрямых сетов:
  для непрямых сетов 1 при «total», 0.5 при «fractional», 0 при «direct»; лучшая
  по относительным свидетельствам модель — fractional.
- Уровень: мета-регрессии (Level 2).
- Что это меняет: принцип `dose-response-pelland` — объём основной драйвер
  гипертрофии и силы с убывающей отдачей; эффект частоты на гипертрофию невелик,
  на силу — положительный. «Частота 1–3×/мышцу/нед при уравненном объёме» остаётся
  из препринта Boutagy 2026 (Level 2, не peer review), а не из Pelland 2025.
  Числа движка (объём/частота 6/24, coveragePriority) не менялись.

**Ограничения и что не изменилось.** Прямых РКИ по армрестлингу нет: новые
источники — ретроспективные серии случаев, focused review и многоцентровое
case-control (травмы), плюс мета-регрессии по общему силовому тренингу, а не по
армрестлингу. В ходе сессии PubMed E-utilities периодически отдавал HTTP 429,
Europe PMC — таймауты/503; абстракты всех пяти работ получены повторными запросами
через Europe PMC/PubMed, полные тексты не читались. PMID/DOI сверены
Crossref/OpenAlex (`evidence_citation`). Ни один медицинский порог, кап или число
планировщика не менялись — обновлены методика (`arm-methodology.ts`, 10 → 13
принципов) и этот документ; teen-гейты и red-flags остаются практикой/эвристикой.
