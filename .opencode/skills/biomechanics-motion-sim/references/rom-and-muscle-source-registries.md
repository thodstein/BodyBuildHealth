# ROM-ориентиры и реестр мышечных параметров (полное тело, итерации 15–17)

Два справочных реестра (ROM — итерация 15, расширен в итерациях 16 и 17; PCSA/Fmax/Lopt — итерация 15, показан в UI в итерации 16).
Оба — **источник с provenance**, не норматив, не порог скоринга; движок активации/скоринга их не использует.
Числа ниже — из фактических данных репозитория; research-кандидаты, не прошедшие критерий включения, перечислены
отдельно и в JSON не добавлены.

## 1. ROM-справочник — `src/data/biomechanics/full-body-rom-reference.json` + `src/engines/biomechanics/rom-reference.ts`

- Покрытие (итерация 17): **44 DOF из 65** (26 суставов каталога), **85 направлений**, **27 источников** (DOI/PMID/PMCID),
  **21 непокрытый DOF** (перечисляются в `ROM_REFERENCE_COVERAGE.uncoveredDofKeys`). История итерации 16: 35/65 DOF
  (22 сустава, 66 направлений, 20 источников, 30 непокрытых).
- API: `getDofRomReference(jointId, dofId)` (копия/`null`), `romReferenceSource(sourceId)`,
  `formatDofRomReference(ref, 'ru' | 'en')` (`—` при `null`), `DOF_ROM_REFERENCES`,
  `ROM_REFERENCE_COVERAGE = { totalDof: 65, coveredDof: 44, uncoveredDof: 21, coveredJointIds: 26, directionsTotal: 85, sourcesTotal: 27 }`,
  `ROM_REFERENCE_DISCLAIMER_RU/EN`. `rom-reference.ts` в итерациях 16–17 не менялся (coverage вычисляется из данных);
  реестр заморожен вместе с `directions`/`coverage`.
- UI: колонка «ROM-ориентир» в таблице «Суставы» Motion Studio (`motion-rom-<JOINT>-<dof>`),
  `data-rom-covered="true|false"` на строке `motion-angle-*`, подсказка `motion-rom-hint`; title ячейки — дисклеймер.
- Модель direction: `valueDeg` (mean/median), `sdDeg`, `iqrDeg [lo,hi]`, `degRangeDeg [lo,hi]`,
  `activeDeg`/`passiveDeg`, `mode` ∈ `ACTIVE | PASSIVE | MIXED | UNSPECIFIED`, `sourceId`, `noteRu/En`.
- Источники (кратко): Moromizato 2016 (пассивная ROM, 78 молодых взрослых, крупные суставы и туловище),
  Indian J Plast Surg 2024 (пальцы, активная, n=195), Cureus 2022 (большой палец, median/IQR, n=137),
  van Loon 2026 (пронация/супинация, контрлатеральная сторона), Fan 2019 (лучевое/локтевое отклонение),
  Troke 2001 (поясница, 405 чел., возрастные диапазоны), Nakanishi 2024 (сегментарный латеральный наклон),
  J Phys Ther Sci 2024 (ротация грудного отдела), Wolan-Nieroda 2025 (Zebris, шея, n=61; альтернатива — гониометрия
  Farooq 2016 в note), Pérez-Fernández 2020 (CCFT, краниоцервикальное сгибание), Clin Radiol 2002 (атланто-аксиальная
  ротация, МРТ, n=28), Özkan 2024 (приведение плеча), Muaidi 2017 (ротация колена, прибор KRKD — с оговоркой),
  Goto 2009 (подтаранная инверсия/эверсия, МРТ-кинематика, n=4).
- **Новые источники итерации 16 (история):**
  - `yamada2025` — Yamada T. et al., Spine Surg Relat Res 9(1):87–92, 2025, DOI 10.22603/ssrr.2024-0087, PMID 39935984,
    PMC11808234: 639 бессимптомных добровольцев 20–79 лет, flexion-extension рентгенография в положении лёжа;
    Table 2 L4/5 по Pfirrmann: M grade 1 12.9±4.1° … grade 5 8.6±3.7°, F 14.7±5.1° … 8.9±4.1° (полный текст проверен).
    → `LUMBAR_L4_L5.flexion_extension`, 2 направления (male/female grade 1), остальные grade — в `note`.
  - `tani2023` — Tani T. et al., Int J Comput Assist Radiol Surg 18(1):79–84, 2023, DOI 10.1007/s11548-022-02806-w,
    PMID 36565369, PMC9883344: upright MRI лёжа→стоя, n=19 (10M/9F, средний возраст 23.9); сагиттальная ротация
    крестцово-подвздошного сочленения: M −0.9±0.7°, F −1.7±0.8°, половой диморфизм p=0.04 (abstract проверен через
    Europe PMC). → `SACROILIAC.nutation_counternutation`, значения по модулю 0.9±0.7 и 1.7±0.8, знак «минус = задняя
    ротация» в `note`; это нагрузочный ответ/суррогат, а не произвольная ROM; `mode: UNSPECIFIED`.
- **Новые источники итерации 17 (+9 DOF, +7 источников; все проверены по полному тексту Europe PMC `fullTextXML`; RU/EN-поля без кириллицы в EN):**
  - `theisen2010` — BMC Musculoskelet Disord 11:135; DOI 10.1186/1471-2474-11-135; PMID 20587014; PMC2903509;
    n=39 контроль без патологии плеча, 56.1±10.3 г., 38–79; сидя, CMS 20 Zebris; таблица 5.
    → `THORACIC_SPINE.flexion_extension`: сгибание 19.8±9.5°, разгибание 14.9±7.6°.
  - `jiang2026` — J Back Musculoskelet Rehabil 39(1):242–250; DOI 10.1177/10538127251357101; PMID 40696871; PMC12783374;
    n=28 здоровых 22.9±4.5 г.; стоя, baseline bubble inclinometer.
    → `THORACIC_SPINE.flexion_extension`: сгибание 14.5±10.5°, разгибание 19.0±9.2° (Vicon 13.0±10.4 / 14.9±8.5 — в note).
  - `bloemhof2025` — S Afr J Sports Med 37(1):v37i1a21108; DOI 10.17159/2078-516x/2025/v37i1a21108; PMID 40772113;
    PMC12327880; 98 конкурентных гольфистов-мужчин ≥18 лет; сидя, EasyAngle — выборка спортсменов (не популяционная норма).
    → `THORACIC_SPINE.lateral_flexion`: влево 16.9±6.9° (медиана 17.0; −2…33), вправо 18.2±7.7° (медиана 18.0; −3…41);
    `THORACIC_SPINE.flexion_extension` 32.5±11.7° — только в note (не смешан).
  - `ruiziban2020` — J Exp Orthop 7(1):31; DOI 10.1186/s40634-020-00238-6; PMID 32405717; PMC7221052;
    n=25 здоровых (13М/12Ж, 37±11.1 г.; 50 плеч); SHoW Motion 3D, активное поднятие 0–120°, смещение от покоя.
    → `SCAPULOTHORACIC.upward_downward_rotation`: при 120° сгибания плеча 25.2±5.44° (при 120° отведения 24.0±5.29;
    90°: 18.6±4.26 / 18.1±4.10); `SCAPULOTHORACIC.tilt`: 12.9±6.65° (120° сгибания) / 10.3±6.01° (120° отведения;
    90°: 8.00±5.71 / 7.35±5.32).
  - `eldridge2024` — Int Biomech 11(1):1–8; DOI 10.1080/23335432.2024.2332212; PMID 38501436; PMC10953777;
    n=50 здоровых 30.4±8.5 г.; Qualisys 3D + AMC-кластер, подъём руки ≥160° в лопаточной плоскости, unloaded.
    → `SCAPULOTHORACIC.elevation_depression`: 21.7±8.2° (подъём лопатки при подъёме руки ≥160°, не изолированный shrug;
    upward rotation у Eldridge 80.8±10.4° — другая методика, не смешано).
  - `zandiyeh2024` — Orthop J Sports Med 12(10):23259671241274707; DOI 10.1177/23259671241274707; PMID 39469115;
    PMC11514120; n=11 контрлатеральных неповреждённых плеч пациентов с односторонней травмой АКС (2Ж; 40±12 г.;
    Rockwood III/V); DSX + КТ; **НЕ популяционная норма**.
    → `ACROMIOCLAVICULAR.upward_downward_rotation`: 23.1±10.4° (отведение; scaption 22.2±9.9; сгибание 21.71±8.8);
    `ACROMIOCLAVICULAR.tilt`: задний наклон 23.9±9.5° (scaption 21.3±8.0; сгибание 20.2±7.8) — контрлатеральные плечи.
  - `jankowicz2022` — Sci Rep 12:18338; DOI 10.1038/s41598-022-23113-z; PMID 36316449; PMC9622853; G3 — 31 женщина
    <60 лет с правильным положением пальцев стоп (без вальгусной деформации), 47.03±4.61 г., без боли; гониометр;
    mode UNSPECIFIED — активное/пассивное не указано.
    → `MTP.flexion_extension`: подошвенное сгибание L 43.23±8.71° (медиана 42; 21–63), R 44.10±7.95° (42; 27–60);
    тыльное разгибание L 50.04±8.29° (49.0; 33.3–63.5), R 50.38±8.86° (50.1; 31.0–71.0);
    `TOE_IP.flexion_extension`: подошвенное сгибание L 43.61±13.31° (42; 9–72), R 44.52±13.87° (48; 8–70),
    разгибание — нет данных. Note у `THORACIC_SPINE.axial_rotation` обновлён (flex/ext и lateral теперь покрыты отдельными записями).
- Честные границы: методики и выборки различаются (например, шея: Zebris vs гониометр — расхождение 1.5–2×;
  Troke vs Moromizato для туловища; грудной отдел flex/ext — разные методики до 1.5–3×; Theisen сидя/Zebris vs
  Jiang стоя/инклинометр vs Bloemhof гольфисты/EasyAngle — не смешаны, а записаны раздельно/direction-полями);
  часть значений — median/IQR или диапазоны, а не mean±SD; для `van Loon 2026` контрлатеральная сторона пациентов —
  не популяционная норма; `zandiyeh2024` — контрлатеральные плечи пациентов с травмой АКС (n=11), НЕ норма;
  `bloemhof2025` — 98 гольфистов-мужчин, выборка спортсменов; `jankowicz2022` — 31 женщина <60 лет без вальгусной
  деформации, mode UNSPECIFIED; subtalar/knee rotation — инструментальные измерения; `tani2023` — нагрузочный ответ,
  не ROM; `yamada2025` — лёжа, бессимптомные добровольцы; **21 DOF без проверенных данных**.
- **НЕ включено в итерации 17 (честно):** Chang 2019 (`CRANIO_CERVICAL` — по протоколу активная ROM всей шеи, а не
  изолированная C0–C2; смешение с CCFT 13.4±4.2 недопустимо); Morita 2014 (PMC3940794) и Shin 2013 (PMC3843802) —
  только abstract (`[ABS]`), Europe PMC `fullTextXML` отдаёт HTTP 500, `isOpenAccess: N`; ВНЧС — только мм
  (Beltran-Alacreu 2014, Li 2017), градусов нет; `SCAPULOTHORACIC.protraction_retraction` — отрицательные средние
  (не ROM > 0); `FINGER_MCP.abduction_adduction`/`THUMB_CMC.opposition` — см/deg²; `THUMB_MCP.extension` — первичных
  OA-чисел нет; `SUBTALAR`/`MIDTARSAL` — только инструментальная динамика gait (малые выборки), не клиническая ROM;
  `TARSOMETATARSAL` — мм; `PATELLOFEMORAL`/`TIBIOFIBULAR`/`COSTOVERTEBRAL`/`PUBIC_SYMPHYSIS`/`STERNOCLAVICULAR`/
  `MTP.abduction_adduction`/`TOE_IP` extension — нет OA в градусах.
- Не покрыто (нет проверенных OA-чисел): ВНЧС, рёберно-позвоночные, лонное сочленение,
  ключично-грудинный, надколенниково-бедренный, межберцовые, средний предплюсны/TMT, противопоставление CMC и
  разгибание/отведение MCP большого пальца, протракция/ретракция лопатки, отдельные направления TOE_IP/MTP,
  и др. — актуальный список из `ROM_REFERENCE_COVERAGE.uncoveredDofKeys` (21 DOF).
- **Research-кандидаты итерации 16, НЕ включённые в JSON (история):**
  - грудной отдел flex/ext: Morita 2014 (PMC3940794, пассивная, MDCT, n=50 клиническая выборка),
    Hajibozorgi 2016 (PMID 26422120, активная, инерционные сенсоры, 20.5±6.5°), Edmondston 2011 (PMID 21335925, фото,
    стоя), Pan 2018 (PMID 30100219, синтез) — методики различаются в 1.5–3×;
  - craniocervical: Como 2024 (PMID 39084063, biplane-радиография, n=20, не OA);
  - ВНЧС в мм: Li 2017 (PMID 30895024, OA, MMO 52.02±5.09 мм) — мм не в формате градусов; Beltran-Alacreu 2014
    (PMC4085221, мм, не извлечено);
  - scapulothoracic/clavicular кривые: Ruiz Ibán 2020 (PMC7221052, OA — включён в итерации 17), Zhu 2024 (PMID 38197156);
  - мелкие DOF (costovertebral, pubic symphysis, sternoclavicular, patellofemoral, tibiofibular,
    midtarsal/tarsometatarsal/MTP/TOE_IP, thumb opposition, thumb MCP ext/abd, MCP abduction) — OA-чисел нет →
    «нет данных» (MTP/TOE_IP закрыты в итерации 17 по Jankowicz 2022).

## 2. Реестр мышечных параметров proposed-пучков — `src/data/biomechanics/full-body-muscle-sources.json` + `src/engines/biomechanics/muscle-source-registry.ts`

- Покрытие: **58 из 73** proposed-пучков (`SOURCED`), **15 `NOT_FOUND`**, **289 значений**, **14 источников**.
  `byMetric`: `PCSA_CM2 63`, `FMAX_N 70`, `OPTIMAL_FIBER_LENGTH_M 77`, `PENNATION_RAD 51`,
  `MOMENT_ARM_MM 20`, `VOLUME_CM3 4`, `FASCICLE_LENGTH_M 4`.
- API: `MUSCLE_SOURCE_BUNDLES` (73 в порядке `full-body-muscles.json`), `MUSCLE_SOURCE_BY_BUNDLE`,
  `MUSCLE_SOURCE_SOURCES`, `MUSCLE_SOURCE_COVERAGE` (`sourcedBundles: 58`, `notFoundBundles: 15`,
  `notFoundBundleIds`, `valuesTotal: 289`, `byMetric`), `muscleSourceForBundle(id)`, `muscleSourceValues(id, metric)`,
  `muscleSourceCitation(sourceId)` (все читатели возвращают копии).
- `NOT_FOUND` (15): `masseter`, `temporalis`, `rectus_abdominis`, `transversus_abdominis`, `quadratus_lumborum`,
  `multifidus`, `rotatores`, `intercostales`, `diaphragm`, `iliocostalis_lumborum`, `longissimus_thoracis`,
  `thenar_intrinsic`, `hypothenar_intrinsic`, `pelvic_floor`, `intrinsic_foot`.
- Provenance (каждое значение — `sourceId` + `muscleName`/`note`):
  - OpenSim `.osim` (скачаны и распарсены в temp, в репо не лежат): `RajagopalLaiUhlrich2023` (бедро/голень, 80 мышц),
    `Hamner2010` (добавляет `quad_fem`, `gem`, `pect`, `per_tert`, `extobl`, `intobl`), `MoBL-ARMS` (плечо/предплечье/кисть, 50),
    `gait2392` и `wrist.osim` — только для фиксации конфликтов (в values не смешаны);
  - `OpenSim-DSEM` (`TDSEM_AddMuscles.m`): PCSA-суммы групп плечевого пояса/руки (supraspinatus 6.21, infraspinatus 14.32,
    subscapularis 14.31, teres minor 4.97, teres major 6.08, rhomboid lumped 4.34, levator scapulae 1.92,
    pectoralis minor 3.07, serratus anterior 9.47, coracobrachialis 4.63, brachioradialis 1.64, supinator 8.38,
    pronator quadratus 4.70, pronator teres 6.51, trapezius 13.77+1.44, deltoid 28.02+5.05);
  - статьи (PMC full text): Charles 2019 (in-vivo DTI PCSA/Lopt нижней конечности), Zhang 2024 (вращательная манжета:
    PCSA/fascicle/pennation/moment arm, n=20), Ruggiero 2016 (n=1 кадавр 104 лет: глубокие ротаторы бедра, plantaris и др.),
    Goislard de Monsabert 2018 (n=1, предплечье), Synek 2019 (Chao 1989, кисть/пальцы), Roos 2020 (шея, Fmax),
    De La Paz 2023 (шея + subclavius, 4 популяции), Lee 2015 (moment arms пальцев, index).
- Разрешённые конфликты: для `FMAX_N` одного пучка — ровно один `sourceId` (тест); расхождения моделей
  (wrist.osim vs MoBL-ARMS 1.6–8×; Hamner vs Rajagopal) записаны в `notes`; компартменты (gluteus_minimus ×3,
  iliopsoas iliacus+psoas, FDS/FDP/EDC per-finger) не суммируются; lumped `ercspn` не разбит на
  iliocostalis/longissimus; DSEM lumped rhomboid не присвоен раздельным rhomboid_major/minor.
- **UI-блок (итерация 16):** `src/ui/screens/TrainingScreen_parts/biomechanics-muscle-source.ts` —
  `formatMuscleSourceBlock(bundleId, 'ru' | 'en')` → `{ kind: 'SOURCED' | 'NOT_FOUND' | 'NOT_IN_REGISTRY', title, coverageLine, disclaimer, rows[], notFoundText? }`.
  Порядок метрик: `PCSA_CM2 → FMAX_N → OPTIMAL_FIBER_LENGTH_M → MOMENT_ARM_MM → VOLUME_CM3 → FASCICLE_LENGTH_M → PENNATION_RAD`;
  значения `String(value)` без переокругления, `± sd`, единицы `cm²`/`cm³`; `sourceText` = компактный `citation.label`
  - `DOI`/`PMID` + короткая оговорка выборки `sample` (голова до « — »/«;», ≤90 симв.; напр. `n=1 (single 104-year-old cadaver)`) + `muscleName` (без URL); покрытие из `MUSCLE_SOURCE_COVERAGE` (58/73, 289, 14); для existing-пучков
    вне 73 proposed — `NOT_IN_REGISTRY` (не «нет данных»); пометка «справочно — не используется в активации и скоринге».
    В `BiomechanicsMotionSim` — блок `motion-muscle-source` внутри `motion-selected-muscle` только на вкладке «Сводка»:
    `data-source-status`, строки `motion-muscle-source-row` с `data-metric`, `motion-muscle-source-empty`,
    `motion-muscle-source-coverage`, `motion-muscle-source-disclaimer`.
- Честные границы: moment arms из `.osim` без OpenSim runtime не извлечены (только статьи — 20 значений);
  PCSA нигде не лежит в `.osim` (вычисление из Fmax требует фиксированного σ и не делалось); Ruggiero/Goislard — n=1;
  DSEM/Roos — модельные значения; реестр не подключён к активации/скорингу (следующий шаг, потребует выбора σ и
  валидации влияния на оценки).
- **15 `NOT_FOUND` — исследование (не закрыто):** числовые PCSA/fiber length в основном в платных таблицах
  (van Eijden 1997 PMID 9214565; McGill 1988 PMID 3384829; Rosatelli 2008 PMID 18627104; Jacobson 1992 PMID 1401784;
  Daggfeldt & Thorstensson 2000 PMID 11064515 / 2003 PMID 12742449; Arora & Rochester 1982 PMID 7061279 / 1987 PMID 3568775;
  pelvic_floor 2024 PMID 39082779) или только диапазоны без привязки к нашим пучкам (Kura 1997 PMID 9294659:
  PCSA 0.28–6.68 см² по 28 мышцам, abstract) → не добавлено, честно «нет данных».
- **Moment arms — исследование (не закрыто):** готовых экспортированных OA-таблиц moment arms не найдено;
  Menegaldo 2004 (J Biomech, DOI 10.1016/j.jbiomech.2003.12.017, PMID 15275854) — closed, полиномы 43
  нижнеконечностных актуаторов; Arnold 2000 (PMID 10862133) — closed, n=3 кадавра; Ramsay 2009/2010 (PMID 19185304) — closed;
  Rankin & Neptune 2012 (J Biomech, DOI 10.1016/j.jbiomech.2012.03.010, PMID 22520587, PMC3358406) — green OA, полиномы
  32 актуаторов верхней конечности, но полный текст в этой среде не извлечён. `.osim` XML не содержит moment arms
  (`GeometryPath` считается рантаймом). Возможный путь без OpenSim: MyoSuite `github.com/MyoHub/myo_sim`
  (myoLeg 80 actuators из Rajagopal, myoArm 63 из MoBL; MuJoCo, численная производная длины по q) — таблиц в репо нет.
  «Buford 2003 (arm)» — вероятно ошибочная ссылка (не найдено).
- **σ (specific tension) — provenance:** `anthropometry.ts` `MUSCLE_SPECIFIC_TENSION_N_PER_CM2 = 30` (значение НЕ менялось;
  в итерации 16 добавлен только комментарий-provenance): проверяемый ориентир Erskine 2009 (Eur J Appl Physiol,
  DOI 10.1007/s00421-009-1085-7, PMID 19468746; in vivo m. quadriceps femoris, n=27, 30 ± 5 Н/см²); единого σ нет:
  Arnold 2010 / Wickiewicz 1983 через Montefiori 2020 (DOI 10.1371/journal.pone.0242973) — 61 Н/см²;
  Maganaris 2001 (PMID 11181594) soleus/TA in vivo 15.0–15.5 Н/см²; O'Brien 2010 (PMID 19748968) quadriceps ~55–60 Н/см².
  В реестре PCSA статьи и OpenSim-Fmax из разных источников смешивать нельзя; при подключении PCSA к активации нужен
  отдельный σ-sourced ряд и валидация.
