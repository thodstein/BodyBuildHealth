# ARM — WAF 2026 и научный контекст для наполнения планировщика (2026-12-17)

Волна 8: исследование перед правками. Все факты ниже получены из первичных
источников в этой сессии; поисковые движки (DuckDuckGo HTML — капча, Bing — пустая
выдача, встроенный `websearch` — ошибка) были недоступны, поэтому использованы
прямые `webfetch` первоисточников и PubMed MCP. `evidence_citation` в этой сессии
не отработал (DNS `eutils.ncbi.nlm.nih.gov`), метаданные статей взяты из
`pubmed_search_articles` + `pubmed_fetch_articles` (PubMed E-utilities).

## 1. WAF Rules & Regulations (version 2026) — официальный PDF

Источник: https://www.waf-armwrestling.com/wp-content/uploads/2026/10/2026-WAF-Rules.pdf
(страница правил: https://www.waf-armwrestling.com/armwrestling-rules/rules/ — ссылка
«2026 WAF Rules»). PDF выгружен локально, текст извлечён `pdfjs-dist` (19 страниц,
«Page 2 / 18» … «Page 18 / 18»). Цитируемые разделы (печатные страницы / PDF-страницы):
1.3 (весовые, стр. 3–4 / PDF 4–5), 1.4 (взвешивание, стр. 4–5 / PDF 5–6),
1.5 (возрастные группы, стр. 5 / PDF 6), 2.1–2.3 (стол/накладки, стр. 6 / PDF 7),
5.4 (правила Para-армрестлинга), 8.5 (ремни).

### 1.3 Весовые категории (RIGHT & LEFT ARM)

| Дивизион | Мужчины | Женщины |
|---|---|---|
| Senior | 55, 60, 65, 70, 75, 80, 85, 90, 100, 110, +110 (11) | 50, 55, 60, 65, 70, 80, 90, +90 (8) |
| Master 40+ | 60, 70, 80, 90, 100, 110, +110 (7) | 60, 70, 80, +80 (4) |
| Grand Master 50+ | 70, 80, 90, 100, +100 (5) | 60, 70, 80, +80 (4) |
| Senior Grand Master 60+ | 70, 80, 90, 100, +100 (5) | **не указаны в правилах** |
| Senior Super Grand Master 70+ | **Open (1)** | **не указаны в правилах** |
| Sub-Junior 14–15 (Boys/Girls) | 45, 50, 55, 60, 65, 70, 70+ (7) | 40, 45, 50, 55, 60, 70, 70+ (7) |
| Junior 16–18 (Boys/Girls) | 50, 55, 60, 65, 70, 75, 80, 90, +90 (9) | 45, 50, 55, 60, 65, 70, +70 (7) |
| Youth 23 (19–23) | как Senior (11) | как Senior (8) |

### Para-armwrestling (RIGHT & LEFT ARM)

| Класс | Мужчины | Женщины | Junior 23 |
|---|---|---|---|
| PID (sit-down) | 55, 65, 75, 100, +100 (5) | 55, 65, +65 (3) | Boys open; Girls open |
| PIU (stand-up) | 60, 70, 80, 90, +90 (5) | 55, 65, +65 (3) | Boys 55, 65, +65; Girls 50, +50 |
| PIDH (sit-down, upper limbs) | 80, +80 (2) | — | — |
| PIUH (stand-up) | 85, +85 (2) | 65, +65 (2) | Boys 60, +60 |
| VI (stand-up) | 60, 70, 80, 90, 100, +100 (6) | 60, 70, +70 (3) | Boys 55, 65, +65; Girls 50, +50 |
| HI (stand-up) | как VI (6) | как VI (3) | Boys 55, 65, +65; Girls 50, +50 |
| CPD (cerebral palsy, sit-down) | 55, 65, +65 (в тексте «(4)», перечислено 3 границы) | — | — |
| CPU (stand-up) | 60, 70, 80, +80 (4) | Open (1) | — |

### 1.4 Взвешивание

- 1.4: без скидки на одежду; вес должен регистрироваться в ноль (70 кг → 70.0 кг);
  протезы/конечности — взвешивание с ними, если соревнуется с ними.
- 1.4.2: взвешивание — в окне **24–30 часов** до старта первого дня соревнований
  (не раньше чем за 30 и не позже чем за 24 часа).
- 1.4.6: спортсмен может взвеситься в своей весовой или перейти **на одну** весовую
  выше.
- 1.4.7 (множественные заявки): Sub-Junior 15 — нельзя в другие классы; Junior 18 —
  нельзя в Youth 23; Junior 18 и Youth 23 — можно в Seniors; Masters / Grand Masters /
  Senior Grand Masters / Super Senior Grand Masters — только свой возрастной зачёт
  или Seniors; Para-атлеты — нельзя в able-bodied классы.

### 1.5 Возрастные группы (одинаково для мужчин и женщин; возраст — по календарному году)

Sub-Junior 14–15; Junior 18 — 16–18; Youth 23 — 19–23; Senior — любой возраст;
Masters — 40+; Grand Master — 50+; Senior Grand Master — 60+; Super Senior Grand
Master — 70+.

### 2.1–2.3 Оборудование (стр. 6)

Стол sit-down: 71.1 см (28") от пола до столешницы; stand-up: 101.6 см (40").
Столешница 91.4 см × 66.0 см (36"×26"). Накладка под локоть 17.8 × 17.8 см
(7"×7"), толщина 5.1 см (2").

### Что это меняет в коде

- `src/engines/arm/arm-waf.engine.ts`: официальные сетки 2026 вместо упрощённых
  (70+ Men — официально Open; корректные CPD/CPU; Para Junior 23; метки `+N`),
  `simplified/approxNote` только для не определённых правилами женских 60+/70+,
  женских PIDH/CPD и не перечисленных Para Junior 23 (для них — Open/фолбэк с
  пометкой «уточните у организаторов»); `WAF_RULES_2026_SOURCE`,
  `WAF_WEIGH_IN_WINDOW_HOURS`, `wafMultiEntryNote`.
- `src/engines/arm/arm-rulebook.ts`: `WAF_2026_SNAPSHOT` (источник — PDF 2026,
  разделы 1.3–1.5, 2.1–2.3) рядом с историческим `WAF_2025_SNAPSHOT`.

## 2. PubMed — доказательная база для риск-образования и контекста

Запросы: `("arm wrestling"[tiab] OR armwrestling[tiab] OR "arm-wrestling"[tiab]) AND
(training[tiab] OR strength[tiab] OR biomechanics[tiab] OR injury*[tiab] OR
tendon[tiab] OR elbow[tiab])` — 45 совпадений, просмотрены релевантные; также
`armwrestling training strength`, `arm wrestling injuries elbow`,
`grip strength training armwrestling athletes` (0 совпадений).
Europe PMC в этой сессии отдавал HTTP 503.

| PMID | Статья | Журнал/год | Ключевые факты (из абстракта) | Уровень |
|---|---|---|---|---|
| 33996446 | Injuries associated with arm wrestling: A narrative review | J Clin Orthop Trauma, 2021 | систематический поиск по 7 базам + обзор ортопедических учебников; описание распространённых травм в армрестлинге | нарративный обзор |
| 35528993 | Fracture-Separation of the Medial Humeral Epicondyle Caused by Arm Wrestling: A Systematic Review | Orthop J Sports Med, 2022 (doi:10.1177/23259671221087606, PMC9073127) | систематический обзор отрывных переломов медиального надмыщелка плеча при армрестлинге, в т.ч. у детей; LOE 4 | систематический обзор, уровень 4 |
| 29309719 | Humeral Fractures Sustained During Arm Wrestling: A Retrospective Cohort Analysis and Review of the Literature | Orthopedics, 2018 (doi:10.3928/01477447-20180102-05) | 9 из 93 закрытых переломов диафиза плеча (2009–2017, консервативное лечение) получены на армрестлинге; все — спиральные переломы дистальной трети; среднее сращение 13.6 нед (95% CI в абстракте) | ретроспективная когорта |
| 41696553 | Analysis of Shoulder Rotator Training by Arm Wrestlers | Acta Ortop Bras, 2026 (doi:10.1590/1413-785220263401e296294, PMC12904635) | 17 атлетов международного уровня; изокинетическая динамометрия Biodex: баланс агонист/антагонист ротаторов плеча (сила/мощность) в сравнении с нормативом 64% / 66% | поперечное, n=17 |

Также в выдаче: 22534710 (радиолого-биомеханический анализ переломов плеча при
армрестлинге, Med Sci Monit 2012), 23393920 (биомеханическое исследование переломов
плеча, Acta Biomed 2012), 35685497 (перелом медиального надмыщелка у детей и
carrying angle, Int J Clin Pract 2022), 34981137 (переломы плеча при армрестлинге,
Eur J Trauma Emerg Surg 2022), 37278079 (серия случаев травм армрестлинга,
Ulus Travma Acil Cerrahi Derg 2023), 34966490 (перелом диафиза плеча, Malays
Orthop J 2021), 36312623 (спиральный перелом плеча, Cureus 2022), 20517803
(11 случаев травм, Sportverletz Sportschaden 2010) — использованы только как
контекст, в код не переносились.

## 3. Контекст (не доказательство): Wikipedia «Arm wrestling»

Использовано как указатель практики (в коде помечается `practice`/контекст):
три техники — hook, toproll, press; движения — cupping, pronation, supination,
rising, side pressure, back pressure, posting; тренировка = table time + силовая
работа, при этом «значительные дебаты… ограниченные эмпирические исследования
именно этого вида спорта»; опасная «break arm» позиция (плечо впереди кисти /
press без ухода корпуса за руку); спиральные переломы — типичная травма, чаще у
новичков.

## 4. Ограничения исследования

- Поисковики недоступны (капча/пустая выдача) — веб-контекст ограничен прямыми
  первоисточниками (WAF PDF, Википедия) и PubMed.
- РКИ по тренировочным протоколам именно армрестлинга в PubMed не найдено
  (`grip strength training armwrestling athletes` — 0); поэтому тренировочные
  рекомендации в коде помечаются «практика/эвристика», а медицинские факты
  (травмы, баланс ротаторов) — с PMID и уровнем.
- WAF 2026 PDF: раздел 5.4 (Para-правила) и 8.5 (ремни) в этой волне в код не
  переносились — только классификации, взвешивание, возраст, оборудование.
- Число границ CPD в PDF указано как «(4)» при трёх перечисленных — в коде
  используются перечисленные границы; при расхождении спорных случаев — честная
  пометка «уточните у организаторов».

## 5. PubMed 2024–2026: обновление доказательной базы (2026-12-18)

Источник: PubMed MCP (`pubmed_search_articles`, запрос 2024–2026, 11 совпадений) —
абстракты получены в этой сессии; полные тексты не читались. Числа ниже перенесены
в `src/engines/arm/arm-autocoach.engine.ts` (волна 14, 4 новые подсказки:
`risk_elbow_hook_survey`, `risk_humerus_video_axis`, `risk_adolescent_carrying_angle`,
`perf_isometric_elbow_flexors`).

| PMID | Статья | Журнал/год, DOI | Ключевые числа (из абстракта) | Оговорки | Уровень |
|---|---|---|---|---|---|
| 42741895 | Melkonyan A, Petrosyan T. Injury patterns and technique-specific determinants in competitive arm wrestling | J Sports Med Phys Fitness, 2026; doi:10.23736/S0022-4707.26.18112-2 | онлайн-опрос 46 соревнующихся армрестлеров (без независимой клинической/рентген-верификации): мышечно-связочные 45.6%, переломы 34.8%, вывихи 19.6%; локоть 54.3%, плечо 23.9%, кисть 13.0%; hook — 52.2% и связь с травмой локтя (Fisher p=0.041; OR 2.5, 95% CI 1.1–5.8, p=0.03); менее опытные чаще сообщали о переломах, опытные — о мягкотканных травмах | самоотчёт, n=46, exploratory; малая выборка, неравномерные подгруппы; не доказанный фактор риска (авторы: exploratory-индикатор); вывод авторов — оптимизация техники, нейромышечный контроль, постепенное управление нагрузкой | поперечное, самоотчёт (`cross_sectional`) |
| 42204597 | Öğümsöğütlü E, Özcan S. Trunk rotation and hand-elbow-shoulder axis disruption increase the risk of humeral shaft fractures during arm wrestling: a video analysis study | BMC Sports Sci Med Rehabil, 2026; doi:10.1186/s13102-026-01763-0 | ретроспективный видео-анализ 74 переломов диафиза плеча vs 74 соперников без травмы (n=148), оценка двух ортопедов: защитная зона 62.2% (46/74), атакующая 37.8% (28/74); поворот корпуса в сторону атаки p<0.001; нарушение оси кисть–локоть–плечо и кисть позади плеча 81.1% (p<0.001); угловая зона травмы p=0.032 | ретроспективное наблюдательное исследование (видео-анализ), не РКИ; причинность не доказана; в уровне движка — ближайший доступный `cohort`, в тексте явно «наблюдательное» | ретроспективное наблюдательное (video) |
| 43114372 | Park I, et al. Adolescent arm wrestling–related medial epicondyle fractures: carrying angle and body mass index as associated anatomic and anthropometric factors | J Orthop Surg Res, 2026; doi:10.1186/s13018-026-07234-z | многоцентровое case-control (6 больниц, 2010–2024): 19 подростков с переломом медиального надмыщелка при армрестлинге vs 19 сверстников (по возрасту/полу) с supracondylar-переломом; carrying angle 18.78° ± 2.91° против 14.28° ± 2.55° (Cohen d=1.64); ИМТ 21.01 ± 2.33 против 17.10 ± 2.42 кг/м²; скорректированные OR: 1.593 (95% CI 1.060–2.393) и 1.858 (95% CI 1.081–3.196); возраст/рост/скелетная зрелость не различались | case-control всего n=38 (19 случаев), наблюдательное; ассоциация, не причинность и не порог скрининга; в уровне движка — ближайший доступный `cohort` | case-control, наблюдательное |
| 40030076 | Coletta F, et al. Comparative Analysis of Elbow Flexor Morphology, Physiology, and Performance Between Arm Wrestlers and Strength-Trained Athletes | J Strength Cond Res, 2025; doi:10.1519/JSC.0000000000005071 | сравнительное поперечное: 9 национальных/международных армрестлеров vs 9 силовых атлетов; больше гипертрофия предплечья (p=0.005, ES=1.54), без разницы в обхвате руки, бицепсе и нормированной толщине дистального сухожилия; выше пиковый момент в изометрии 3×3 с и 3×20 с (p<0.05, умеренно-большие ES), выше RFD в коротком тесте-1 (p<0.005); больше снижение оксигенации бицепса за 20-с тест (p=0.025, ES=0.277) | поперечное, малая выборка n=9 vs 9; не причинность, перенос на результат не доказан | поперечное (`cross_sectional`) |

Примечание: union `ArmAutocoachLevel` (`practice | review | cohort | systematic_review | cross_sectional`)
не расширялся; для наблюдательного видео-анализа и case-control выбран ближайший `cohort`,
честная методологическая пометка — в тексте советов и в таблице выше. Пороги/дозировки
из этих работ в движок не переносились; новые подсказки статические (общий набор),
приоритеты `buildArmAutocoach` не менялись.

## 6. Веб-проверка 2026-12-19: WAF 2026 PDF, страница правил и PubMed

### 6.1 Официальный PDF, страница правил и WP media check

- PDF: https://www.waf-armwrestling.com/wp-content/uploads/2026/10/2026-WAF-Rules.pdf —
  HTTP 200, `Last-Modified: Fri, 23 Oct 2026 14:51:03 GMT`, 457056 байт, 19 PDF-страниц
  (внутренняя пагинация «Page 2 / 18» … «Page 18 / 18»). Файл скачан в этой сессии,
  текст извлечён `pdfjs-dist`.
- Официальная страница правил: https://www.waf-armwrestling.com/armwrestling-rules/rules/ —
  HTTP 200; ссылка «2026 WAF Rules» ведёт на октябрьский PDF (`…/2026/10/2026-WAF-Rules.pdf`).
- WP media check: на странице правил также осталась ссылка-картинка на старый майский файл
  `https://www.waf-armwrestling.com/wp-content/uploads/2026/05/2026-WAF-Rules.pdf` — HTTP 404;
  актуальный октябрьский файл отдаёт 200. Исторический PDF 2025
  (`…/2025/05/2025-WAF-Rules.pdf`) по-прежнему отдаёт 200.
- Поправки: на странице правил упоминаний поправок нет; поиск по сайту WAF через WP REST
  (`/wp-json/wp/v2/search?search=amendment`) — 0 совпадений. На 2026-12-19 поправок к
  WAF 2026 не найдено.
- Нумерация в PDF: в §5.3 есть опечатки — после п. 5.3.2 (back pressure) идут пункты с
  номерами 5.2.3, 5.2.4 и повторный 5.3.1, а на следующей странице номер 5.3.2 встречается
  второй раз (pin). Перенесённые пункты сопоставлены по тексту и порядку.

### 6.2 Проверенные правила WAF 2026 (дословно по PDF)

| § | Оригинал (PDF) | Перенос в код |
|---|---|---|
| 1.2 Number in a Team | «Up to two competitors per Country in each right and left arm categories. This includes Senior, Masters, Grand Masters, Disabled and Youth Divisions.» | `WAF_2026_GENERAL_RULES` id `general-1-2` (group `team`) |
| 2.13 Straps | «When used, they will be of a standard 2,5 cm (1") style with a plastic or metal buckle and not of velcro. The straps used by WAF will be 2,5 cm (1") wide.» | `general-2-13` (`straps`) |
| 4.1.4 | «Wrist wraps, straps, elbow bandages/supports or cups, protective wraps, rings or bangles are not permitted on arms. An arm is defined as that portion of the body starting from the shoulder and continuing on and ending at the fingertips.» | `general-4-1-4` (`equipment`) |
| 4.1.4.1 | «Where religious rules apply, the elbow may be covered with a stretch sleeve, preferable opposite colour than the elbow-pad in order to be visible. The equipment must be approved by the Executive Board before competition.» | `general-4-1-4-1` (`equipment`) |
| 5.3.2 | «Back pressure to the extent that it pulls your opponent arm across the marked centre of the table will not be allowed. This infraction will be deemed the same as a false start.» | `general-5-3-2` (`match`) |
| 5.3.4 | «In the event of an injury during competition, the competitor's name will continue to be brought forward until he/she has fulfilled the two-loss commitment. The match that a competitor was injured in will be regarded as a loss.» | `general-5-3-4` (`injury`) + `WAF_2026_INJURY_SAFETY_NOTE` |
| 5.3.6 | «Competitors can start a match in strap or in referee's grip or in referee's grip in the strap if both agree to do this.» | `general-5-3-6` (`match`) |

Что изменено в коде:

- `src/engines/arm/arm-rulebook.ts`: новые `Waf2026GeneralRuleGroup` / `Waf2026GeneralRule`,
  `WAF_2026_GENERAL_RULES` (7 пунктов), `WAF_2026_INJURY_SAFETY_NOTE`; `generalRules`
  добавлен в `Waf2026RulesSections`, `WAF_2026_RULES_SECTIONS`, `WafRuleset` и `WAF_2026_RULES`;
  `WAF_2026_SOURCE.sections` и `WAF_2026_RULES.sourceSections` дополнены `1.2`, `2.13`,
  `4.1.4`, `4.1.4.1`, `5.3.2`, `5.3.4`, `5.3.6`; `verifiedAt` → `2026-12-19`; `limitations`
  описывают опечатки §5.3, отсутствие поправок, 404 старой майской ссылки и приоритет здоровья.
  Существующие `WAF_2026_WARNINGS` (§7–8), `WAF_2026_FOULS` (§8), `WAF_2026_UNIVERSAL_WORDS` (§6)
  и `WAF_2026_PARA_RULES` (§5.4) не менялись — их §-контракты сохранены.
- `src/ui/screens/TrainingScreen_parts/arm-rulebook-panel.tsx`: в карточке WAF 2026
  (`fouls-rules`, только ветка армрестлинга) добавлен блок «Общие правила WAF 2026 (§1.2, 2.13,
  4.1.4, 4.1.4.1, 5.3.2, 5.3.4, 5.3.6)» с `data-arm="waf-general-item"`; у §5.3.4 выводится
  предупреждающий баннер `waf-injury-safety-note`; summary — `4 предупреждений · 5 разделов · 7 правил`;
  строка источника — `§1.2, 2.13, 4.1.4, 4.1.4.1, 5.3.2, 5.3.4, 5.3.6, 5.4, 6–8`.
- Безопасность: §5.3.4 — спортивное последствие травмы, а не медицинская рекомендация.
  `WAF_2026_INJURY_SAFETY_NOTE` явно говорит, что здоровье важнее правила WAF о двух поражениях,
  при травме нужно остановиться и обратиться к врачу; приложение не поощряет продолжать соревнование с травмой.

### 6.3 Новые PubMed-источники (DOI проверены через Crossref API, 2026-12-19)

Проверка: `https://api.crossref.org/works/<doi>` (заголовок, журнал, авторы, дата) +
Europe PMC (`EXT_ID:<pmid> AND SRC:MED`, абстракт и выпуск). В `arm-autocoach.engine.ts` не
добавлялись (ротатор PMID 41696553 уже есть); это исследовательский контекст.

| PMID | Статья | Журнал/год, DOI | Что в абстракте (проверено) | Оговорки | Уровень |
|---|---|---|---|---|---|
| 41211474 | Niitsu F, Tanaka M, Joko I, Uchida M, Kasuga K, Uchiyama S. Scapholunate Dissociation due to an Atypical Biomechanical Mechanism in Arm Wrestling: A Case Report | Case Rep Orthop, 2025;2025:3823464; doi:10.1155/cro/3823464 (Crossref: Case Reports in Orthopedics, vol. 2025, issue 1, article 3823464, published 2025-01) | 28-летний мужчина: боль в запястье, когда он вот-вот должен был проиграть матч по армрестлингу; затем стойкий щелчок в правом запястье, диагностирована scapholunate dissociation. Авторы предполагают механизм: снижение крутящего момента на плечевой кости из-за вынужденного разгибания локтя (проигрывающий игрок в конце матча) могло сконцентрировать реактивную силу на запястье, а не на плечевой кости; призывают к ранней диагностике | единичное наблюдение (n=1), механизм — гипотеза авторов, не доказательство причинности | серия случаев / case report |
| 42037886 | Mirchandani A, Espinosa J, Lucerna A. Spiral Humeral Fracture Sustained During an Arm-Wrestling Match: A Case Report | Cureus, 2026;18(3):e105857; doi:10.7759/cureus.105857 (Crossref: Cureus, published 2026-03-25; Europe PMC: vol. 18, issue 3, e105857) | 25-летний мужчина: спиральный перелом правой плечевой кости во время матча по армрестлингу; диагноз подтверждён рентгенографически; лечился консервативно — закрытая репозиция и иммобилизация задней длинной лонгетой на плечо (posterior long arm splint) | единичное наблюдение (n=1), не РКИ и не когорта; вывод об эффективности консервативного ведения ограничен одним случаем | серия случаев / case report |

## 7. Веб-проверка IronMind / Armlifting USA и смежная PubMed-литература (2026-12-19)

### 7.1 IronMind — проверено live (страницы правил/рекордов, 2026-12-19)

Официальные страницы IronMind (HTML, live-загрузка):

- Rolling Thunder: https://ironmind.com/product-info/certification/rolling-thunder/rules-and-world-records/ — **M 130.5 кг** (Alexey Tyukalov, 30.06.2013), **F 77.2 кг** (Ludmilla Gaiduchenko, 22.09.2012). Мужской прошлый рекорд Mark Felix 136.53 кг (18.01.2008) — на Rolling Thunder V1 (не текущая модель). **80.0 кг Hafsa Mason на странице IronMind отсутствует**, но официальный класс-лидерборд Armlifting USA (W80+, Rolling Thunder; Google Sheets, live 2026-12-19) указывает Hafsa Mason 80.0 — т.е. это признание AUSA, не IronMind (см. §7.2). В коде `wrNote`/комментариях помечено честно (`arm-pro5-platform-rules.engine.ts`, `arm-implement-ladder.engine.ts`), канон `PLATFORM_WR` (80.0) не менялся.
- Apollon's Axle: https://ironmind.com/product-info/certification/apollons-axle/rules-and-world-records/ — **M 237.5 кг** (Carl Myerscough, 16.12.2022), **F 137.9 кг** (Lyudmila Gaiduchenko, 02.03.2019) — совпадает с `PLATFORM_WR`.
- IronMind Hub: https://ironmind.com/product-info/certification/ironmind-hub/rules-and-world-records/ — **M 44.80 кг** (Harri Tolonen, 10.02.2019), **F 28.51 кг** (Anzhela Kulagina, 20.12.2021) — совпадает.
- IronMind Block: https://ironmind.com/product-info/certification/block-buster-pinch-grip-block/rules-world-records/ — **M 51.40 кг** (Harri Tolonen, 09.06.2018), **F 31.55 кг** (Rebecca Roberts, 13.05.2017) — совпадает; внутренний `pinch_block` 80/45 — не этот WR.
- CoC Silver Bullet (live 2026-12-19, https://ironmind.com/product-info/certification/coc-silver-bullet/rules-and-world-records/): WR М №3 — Dmitriy Suhovarov **58.53 с** (14.05.2016); М №4 — Tanner Merkle **30.98 с** (27.01.2019); **Ж №2 — Lyudmila Gaiduchenko 47.17 с (17.11.2026)** — обновление против Wayback-снимка 2026-09-21 (там ещё Amy Wattles 45.42, 26.01.2014; 45.42 остаётся лидербордом AUSA Women #2). IronMind live-правила WR: гриппер CoC №2 (Ж) / №3–4 (М) новый в нераспечатанной упаковке, обычный мел (жидкий запрещён), диск Silver Bullet или калиброванные 2.5 кг; 3 раунда по 30 с — это AUSA-hosted PDF «Silver Bullet Rules v2019» (https://drive.google.com/uc?export=download&id=1EM_nfsy5L7gtC1WbQZ4KlbNoTb2MdtTz), а не IronMind live. Лидерборд AUSA (Google Sheets, live 2026-12-19): М №3 Kody Burns 57.15 (2015; прошлый WR IronMind), М №4 Tanner Merkle 31.71 (2/21), Ж №1 Melissa Dingey 59.28 (5/19), Ж №2 Amy Wattles 45.42 (7/14), Ж №3 Amy Wattles 3.25 (12/18). В коде `silverRefNote('2')` обновлён на 47.17/Гайдученко (волна 18).
- Правила (общие для четырёх снарядов): аутентичный снаряд, калиброванные/проверенные диски; **1 минута после вызова, неограниченное число попыток в эту минуту**; полный лок-аут (спина прямая, ноги/таз заперты), контроль **1 с** до down-signal, возврат веса на пол с сохранением контакта; только обычный карбонат магния (жидкий мел запрещён); шаг WR ≥1 кг; extra attempt — только победителю соревнования, сразу после последней попытки, с тем же оборудованием/судьёй; видео WR — спереди и минимум один сбоку (https://ironmind.com/product-info/certification/world-records/extra-attempts/). Rolling Thunder: свободно вращающаяся ручка, thumbless запрещён; Apollon: полноразмерные 450 мм IWF/IPF диски, только DOH, thumbless/hook запрещены, сумо разрешено; Hub: все 5 пальцев на базе, вес включает Hub+pin+карабин = 5 lb/2.26 кг; Block: хват по центру, вес включает Block+pin+карабин = 7.5 lb/3.4 кг.
- Уточнение (live 2026-12-19): контроль **1 с** до down-signal и «1 минута после вызова / без лимита попыток в минуту» присутствуют на **всех четырёх** live-страницах IronMind (RT, Apollon's Axle, Hub, Block). AUSA-hosted PDF для Axle/Hub явного 1 с не прописывают, а фраза «fail = no further attempts» для RT есть в AUSA-hosted RT PDF, но не в текущем IronMind HTML. В `arm-pro5-platform-rules.engine.ts` и `armlift-failure-modes.engine.ts` источники размечены раздельно (IronMind live vs AUSA-hosted PDF), 1 с — для IronMind-снарядов (RT/Axle/Hub/Block). Оговорка приложения: `pinch_block` — обобщённый пинч-блок хаба (ориентир 80/45, не IronMind Block 51.40/31.55; см. выше), отдельного имплемента IronMind Block в `ArmliftDiagImplement` нет, поэтому cue «1 с»/«Стойка 1с» в диагностике показывается для RT/Axle/Hub, а `pinch_block` остаётся с down-сигналом без секунды (ограничение модели хаба, не утверждение об IronMind Block).
- Новых правил/amendments 2025–2026 на этих страницах не найдено (футер © 2025; Rule PDF датированы 2019), кроме обновления женского WR Silver Bullet выше.

### 7.2 Armlifting USA — проверено через Wayback (snapshots 2026-09-05) + официальные Google Docs/PDF/Sheets (live 2026-12-19)

**Доступ.** Live-сайт 2026-12-19 по-прежнему недоступен: `GET https://armliftingusa.com/rules` отдаёт HTTP 200, но передача обрывается на ~14 925 из 207 212 байт (curl 28, 20 с). Использованы официальные Wayback-снимки (`id_`, HTTP 200):

- `https://web.archive.org/web/20260905060038id_/https://armliftingusa.com/rules` — 2026-09-05 06:00:38 UTC, 205 407 байт HTML (ссылки на официальные Google Docs / Drive PDF: General Rules, RT, Apollon's Axle, Saxon, Hub, GFC/Hilt, Country Crush, Raptor, Blue Fat Gripz, SSE Anvil, Country Crush, Silver Bullet, BBPB и др.).
- `https://web.archive.org/web/20260905043954id_/https://armliftingusa.com/2026-world-championships` — 2026-09-05 04:39:54 UTC, 182 313 байт.
- `https://web.archive.org/web/20260905052349id_/https://armliftingusa.com/world-super-series-rules-1` — 2026-09-05 05:23:49 UTC, 172 794 байт.
- `https://web.archive.org/web/20260905044931id_/https://armliftingusa.com/records-%26-leaderboards` — 2026-09-05 04:49:31 UTC, 170 292 байт; CDX не показывает более поздних 2026-снимков `/rules` и `/2026-world-championships` (есть более ранние Feb/May 2026).

Связанные официальные Google Docs / Drive PDF / Google Sheets получены **live 2026-12-19** (HTTP 200; PDF распарсены pdfjs-dist, Sheets — published CSV). Это официальные документы, на которые ссылаются архивные страницы; их содержимое на 2026-12-19 отдельно не архивировалось.

**General Rules** (Google Doc «Armlifting USA - General Rules», финальная строка «Edited 12/7/25»): возрастные категории — Open с 13 лет; Teen с 13 лет до конца календарного года, в котором исполняется 19; Master I 50–59, Master II 60–69, Master III 70–79, Master IV 80+ (календарные годы); «Novice» упомянут в перечне, но не определён. Весовые категории: мужчины 60/70/80/90/100/110/125/125+, женщины 55/60/70/80/90/100/100+; организаторы вправе объединять классы. Форматы: LAST MAN STANDING (открывающий вес обязателен; 1 минута после вызова; в эту минуту число попыток не ограничено; промах = дальнейших попыток нет), RISING BAR (до 4 успешных попыток; заявки на следующий вес после успеха; промах = выбыл), FLIGHTS AND ROUNDS (3 раунда, флайты ≤14; 2-я/3-я попытки заявляются в течение минуты; при отсутствии заявки +2,5 кг (5#) к следующей попытке). Wrist wraps запрещены во всех дисциплинах; обычный мел (магния карбонат) разрешён на кистях; снаряды нельзя опирать на тело; hitching к лок-ауту запрещён; при движении вниз — повтор попытки, если позволяет время; минимальный шаг рекорда .25 кг или .1 lb; диски для рекордов калиброванные или взвешенные; видео-протестов/оспаривания решения судьи нет. Традиционные дисциплины: Round — DOH Axle DL / rolling handle / similar; Rectangle — Saxon Bar / pinch block; Vertical lift — Rogue Grandfather Clock / Anvil; Hub, Silver Bullet или medley могут добавляться.

**2026 World Championships** (архивная страница: Sep 25–26, Las Vegas). Точный список событий: 1) **60mm Axle (2 3/8") for max**; 2) **Staniewicz (SSE) Anvil for max**; 3) **2"×5" Saxon Bar DL Medley**. Grandfather Clock в списке 2026 Worlds нет.

- **60mm Axle** (Drive PDF): 60 мм (2 3/8") Axle + диски полного диаметра IWF/IPF 450 мм; «Time starts when the athlete is called; the athletes have 60 seconds to complete the lift»; DOH, костяшки вперёд; thumbless и hook запрещены; переразгибание коленей на лок-ауте запрещено; видео-апелляций нет. **Пункта про «unlimited attempts» и про «miss = eliminated» в документе нет.**
- **SSE (Staniewicz) Anvil** (Drive PDF): официальный SSE Anvil, Olympic loading pin ≤15", карабин; thumbless запрещён; экстремально широкая сумо-стойка запрещена; свободная рука не касается тела; вес может вращаться, но при вращении на лок-ауте down-signal не даётся; случайное касание ногами/дисками допустимо, опора веса на ноги запрещена; **1 минута после вызова, число попыток в эту минуту не ограничено; промах = дальнейших попыток нет**; блоки под ноги разрешены; видео-апелляций нет.
- **2"×5" Saxon Bar DL Medley** (Google Doc): 2"×5" Saxon Bar, диски IWF/IPF 450 мм калиброванные/взвешенные; «Time starts when the athlete is called; the athletes have 60 seconds to complete the lift»; DOH, костяшки вперёд; пальцы/кисти **нельзя** заводить под гриф (нарушение = дисквалификация из события); голова вверх, таз/колени заперты, плечи назад, ждать down-signal. Medley: обычно 3 loading pin/бара; по «GO» — 1-й пин; при неудаче на 2-м можно вернуться к 1-му и делать повторы; «1 rep on the second pin beats 100 reps on the first pin/bar»; тайм-лимит обычно 60 с. Подсчёт: больше реализованных снарядов всегда выше; после 3-го снаряда повторы на финальном снаряде повышают счёт до максимума 100 очков; 50/70/80 очков за 1-й/2-й/3-й завершённый снаряд, лучший в группе получает 100.

**2026 World Super Series** (архивная страница). Формат: «All for max weight in one minute. When you miss, you are done and may not go to a lower weight». Stage 1: **One Hand 1.75" Raptor DL; 3"×4" Saxon Bar DL; Rogue Grandfather Clock DL**. Stage 2: **2" Country Crush DL; Two Hand DOH Blue Fat Gripz DL; Grip Genie/IronMind Hub (Freestyle) DL**. Попытки: «An unlimited of attempts is allowed. However, the venue host must disclose if the number of attempts is limited». Прибавки: «There is no minimum weight for increases. However, the venue host must disclose if the weight increases are limited». Загрузочный пин — любой бренд 10–15". Калиброванные диски — рекомендуется. Видео топ-лифтов — предоставляется (для всех лифтов).

**Правила по снарядам (официальные PDF/Docs, live 2026-12-19; расхождения с прежними утверждениями репозитория):**

| Снаряд | Подтверждено | Чего в правилах НЕТ / было неверно |
|---|---|---|
| Rolling Thunder | Аутентичный RT IronMind, pin 15" + карабин; центр ручки, ручка ~параллельна; thumbless запрещён; контакт с непроворачивающейся частью — дисквалификация; проводка по ноге = No lift; **1 с контроль до down-signal**; 1 мин после вызова, без лимита попыток в минуту, промах = дальнейших попыток нет; только мел | «Заявки только вверх» в правилах RT не прописаны (зависит от формата) |
| Apollon's Axle | Аутентичный Apollon's Axle IronMind + 450 мм диски; IronMind live (2026-12-19): 1 минута после вызова, без лимита попыток в минуту, контроль 1 с до down-signal; AUSA-hosted PDF: «Time starts when the Axle is loaded; the athletes have 60 seconds to begin the lift»; DOH, костяшки вперёд; thumbless и hook запрещены; колени/таз заперты, плечи назад, ждать down-signal, вернуть на помост с сохранением хвата; отдых на бёдрах и движение вниз — дисквалификация; сумо разрешено | В **AUSA-hosted PDF** нет явного 1 с и нет лимита «до 4 заявок»/шага 5/10 кг, но **IronMind live требует 1 с**; 2026 Worlds — отдельный 60 мм Axle (60 с на завершение, без unlimited-пункта) |
| Saxon Bar 3"×4" | Прямоугольник 3"×4" (80×100 мм); DOH, костяшки вперёд; кисти/пальцы нельзя заводить под гриф; переразгибание коленей запрещено; PDF: 60 с начать после загрузки грифа; Google Doc: 60 с завершить после вызова; Super Series: unlimited (хост может ограничить), промах = без дальнейших попыток и нельзя вниз, минимального шага нет (хост может раскрыть лимит) | **Нет** запрета thumbless именно в Saxon-правилах; **нет** шага 2,5 кг; Worlds 2"×5" Medley — отдельный формат (возврат к пину, очки 50/70/80→100) |
| IronMind Hub | Pin 15"; на старте все 5 кончиков пальцев касаются диска у основания Hub; хват «как дверная ручка» запрещён; Hub ~параллелен; IronMind live (2026-12-19): 1 минута после вызова, без лимита попыток в минуту, контроль 1 с до down-signal; AUSA-hosted PDF: 1 мин после вызова, без лимита попыток | В **AUSA-hosted PDF** нет явного 1 с контроля, нет явного пункта «промах = без дальнейших попыток», нет лимита 4 заявок, но **IronMind live требует 1 с**. Freestyle Hub (Super Series Stage 2, Google Doc) — любая комбинация пальцев выше фланца / вокруг периметра (не внутрь круга), не все пальцы обязаны касаться на старте; pin 10–15"; 1 мин без лимита попыток |
| Grandfather Clock / Hilt | Аутентичный Rogue Grandfather Clock или Grip Genie Hilt; pin ≤15"; thumbless запрещён; пальцы не под низ; свободная рука не касается тела; вес может вращаться, но без down-signal при вращении на лок-ауте; случайное касание ног/дисков допустимо, опора на ноги запрещена; **1 мин после вызова, без лимита попыток, промах = дальнейших попыток нет**; блоки под ноги можно; видео-апелляций нет; Super Series: промах = done / нельзя вниз / минимальной прибавки нет (хост может раскрыть лимит) | **Нет** «three increasing weights», **нет** шага 2,5 кг, **нет** упоминания «Arnold» |
| SSE (Staniewicz) Anvil | См. выше (Worlds): 1 мин, без лимита попыток, промах = дальнейших попыток нет; thumbless и широкая сумо запрещены; свободная рука без контакта с телом; спин на лок-ауте без down-signal; блоки под ноги можно; без видео-апелляций | **Нет** лимита «до 4 заявок»; SSE Anvil ≠ Rogue Anvil (отдельная модель/лидерборд, отдельной таблицы рекордов SSE Anvil на странице рекордов не найдено) |
| 2" Country Crush | Аутентичная рукоять; pin 15"; центр/~параллель; thumbless запрещён; контакт с телом запрещён, кроме случайного; проводка по ноге = No lift; 1 мин, без лимита попыток, промах = дальнейших попыток нет | **Нет** «2 платформ (лёгкая/тяжёлая) по весу атлета», **нет** шага 2,5/5 кг |
| 1.75" Raptor | Аутентичная модель; pin 10–15"; центр/~параллель; thumbless НЕ разрешён; hook НЕ разрешён; свободная рука в стороне; контакт с непроворачивающейся частью — дисквалификация; проводка по ноге = No lift; «The athlete has 60 seconds to complete the lift once their name is called»; Super Series: unlimited (хост может ограничить), промах = done / нельзя вниз | В документе Raptor нет формулировок LMS/unlimited/«только вверх»; на странице рекордов AUSA есть лидерборд 1.75" Raptor |
| Blue Fat Gripz DOH | Официальное событие Super Series Stage 2 («Two Hand DOH Blue Fat Gripz DL») с письменными правилами: аутентичные Blue Fat Gripz; гриф 20 кг или 45 lb диаметром ≥27 мм; DOH костяшки вперёд; thumbless и hook запрещены; отдых на бёдрах и движение вниз — дисквалификация; сумо разрешено | Лидерборда на странице рекордов не найдено — «ориентира нет» честно, но это не просто «тренажёрный снаряд» |
| Silver Bullet | **AUSA-hosted PDF «Silver Bullet Rules v2019»**: 3 раунда; 30 с с объявления на валидное время в раунде; нельзя менять гриппер внутри раунда; лучший результат на самом тяжёлом гриппере; для WR — новый нераспечатанный гриппер. **IronMind live** (2026-12-19): WR только CoC №2 (Ж) / №3–4 (М), новый гриппер в нераспечатанной упаковке, обычный мел, диск 2.5 кг / Silver Bullet; 3-раундового формата и 30-секундного правила на странице IronMind нет (см. §7.1) | — |
| Blockbuster Pinch Block (BBPB) | 1 мин после вызова; без лимита попыток; thumbless запрещён; pin 15" IronMind; ~параллель; ждать down-signal; только мел | — |

**Официальные лидерборды AUSA** (Google Sheets со страницы `/records-%26-leaderboards`; live 2026-12-19). Все таблицы **классовые** («World» и «USA» колонки по весовым категориям) — единственного абсолютного WR нет; даты обновления вкладок различаются; master-вкладки местами конфликтуют с индивидуальными (примеры: RT W60 master Kyra Condie 60 / individual Sardana Osipova 50.0; Saxon 3×4 W60 master Corinne Lalonde 60 / individual Kyra Condie 57.5; Country Crush master 220.4 vs individual 220.0; Raptor master добавляет Carl Myerscough 127.5 к 125.0). Ключевые верхние значения «World»:

- **Rolling Thunder**: M125+ Alexey Tyukalov 130.5 (6/13); W80+ **Hafsa Mason 80.0** (1/25); M100 Tanner Merkle 125.0.
- **Apollon's Axle**: M125+ Carl Myerscough 237.5 (12/22); W80+ **Sarah Chappelow 132.5** (3/22) — IronMind F 137.9 в таблице AUSA не указан.
- **Rogue Axle**: M125+ Carl Myerscough / Cim Johansson 248; W100+ Gabi Dixson 142; отдельная модель от IronMind Apollon's Axle.
- **3"×4" Saxon Bar**: M125+ Carl Myerscough 142.5; W90+ Gabi Dixson 83. **2"×5" Saxon Bar**: M125+ Carl Myerscough 140.6; W100+ Amy Wattles 78.0. **60mm Saxon Bar**: отдельная вкладка (W90 Emma Hunt 85.3; M70 Chris de Stefano 92.8 и др.).
- **Rogue Grandfather Clock**: M125+ Jack Wadman 137.2 (4/26); W80+ **Sarah Chappelow 100.2** (11/23). **Rogue Anvil**: M125 Alexey Tyukalov 117.9; W100 Sarah Chappelow 90.7 (не SSE Anvil).
- **Hub (Traditional Grip)**: M125+ Clay Edgin 40.8 (1/19); W75+ Alisha Martin 23.0 (2/24) — ниже IronMind WR (44.80/28.51).
- **IronMind Block**: M90 Tanner Merkle 46.49 (9/19); W80 Christina Petit 21.1 (6/19) — ниже IronMind WR (51.40/31.55).
- **2" Country Crush**: master M125+ Alexey Tyukalov 220.4 (6/24); W80+ Sarah Chappelow 132.5 (12/22); individual 125+ tab Carl Myerscough 220.0 (12/19) — прежняя оценка «~198» устарела.
- **1.75" Raptor**: master M125+ Carl Myerscough 127.5 (3/23), M125 Alexey Tyukalov 125.0; W80+ Sarah Chappelow / Gabi Dixson 82.5 (3/23).

**Что исправлено в репозитории (волна 17):** `arm-rulebook.ts` — протоколы AUSA 2026 переписаны под факты выше (60mm Axle без unlimited-пункта; SSE Anvil — unlimited/60 с/промах = выбыл; GFC — unlimited в минуту, промах = без дальнейших попыток; добавлены Super Series Stage 1/2, Worlds Medley, Freestyle Hub; `globalRulesDefined: true` + краткие General Rules; `verifiedAt: 2026-12-19`; в limitations — Wayback/live-источники). `arm-pro5-platform-rules.engine.ts` — тексты правил по снарядам и `LMS_RULES_2026` приведены к источникам (убраны неподтверждённые «1 с», «до 4 заявок», «шаг 2.5/5 кг», «thumbless запрещён» для Saxon, «2 платформы» Country Crush, «2.5 кг» GFC, «Arnold»); 80.0 Mason подписан и как официальный класс-лидерборд AUSA W80+ (и отличие от страницы IronMind 77.2). `arm-platform.engine.ts`/`arm-implement-ladder.engine.ts` — числовые `PLATFORM_WR`/`LADDER_WR` не менялись (зависят % и тесты), но `wrRef`/комментарии честно разделяют IronMind WR, официальные класс-лидерборды AUSA и внутренние ориентиры хаба; обновлены устаревшие заметки (Country Crush ~198 → 220.4/132.5; Rogue GFC 137.2/100.2; Rogue Anvil 117.9/90.7 отдельно от SSE Anvil; Saxon 3×4 142.5/83 и 2×5 140.6/78; Raptor 1.75" 127.5/82.5). `arm-medley.engine.ts` и `armlift-failure-modes.engine.ts` — оговорки, что шаблоны/формулировки — упрощённая модель приложения, а последствия промаха зависят от формата (LMS/Super Series — 60 с, промах = done; Worlds medley — можно вернуться к предыдущему пину; Flights/Rounds — 3 попытки).

### 7.3 Смежная PubMed-литература 2024–2026 (новых РКИ по тренировкам армрестлинга нет)

Проверено Europe PMC (`TITLE_ABS` arm wrestling/armwrestling/armlift, 2024–2026): новых РКИ/когорт по силовой подготовке армрестлеров нет; новые прямые публикации — только case reports/technical note, плюс педиатрические работы по переломам медиального надмыщелка:

- **PMID 41210037** (doi:10.7759/cureus.93985; Cureus 2025;17(10):e93985; Crossref проверен): n=1, взрослый любитель-армрестлер с остаточной болью в переднем плече и слабостью внутренней ротации после SLAP-деб­ридмента; гидродиссекция нижнего подлопаточного нерва + физиотерапия (активация подлопаточной + нейромобилизация) → NRS 7→3 сразу, 0 через месяц, MMT 3→5, возврат к соревнованиям через 4 мес. Оговорка: единичное наблюдение, без контроля, не стандарт возврата в спорт.
- **PMID 39556818** (doi:10.3171/CASE24596; J Neurosurg Case Lessons 2024;8(21):CASE24596; Crossref 429/метаданные Europe PMC): n=1, 23-летний после перелома дистального плеча на армрестлинге, консервативно, varus malunion → ulnar neuropathy + snapping triceps, диагностировано через 8 лет. Оговорка: единичный случай, не частота/не тренировочная рекомендация.
- **PMID 42190372** (doi:10.1016/j.injury.2026.113372; Injury 2026;57(7):113372; Crossref проверен): техническое описание anterior MIPO distal window для Holstein-Lewis-подобных переломов плеча (n в абстракте не указан; механизм — torsional arm-wrestling practice). Оговорка: техническая заметка/предварительная серия, без сравнительных исходов.
- **PMID 40327343** (doi:10.1001/jamanetworkopen.2025.8479; JAMA Netw Open 2025;8(5):e258479; Crossref проверен): РКИ n=72, дети 7–16 с displaced medial epicondyle fracture: QDASH через 12 мес 1.73 (95% CI 0.65–2.81) операция vs 2.71 (0.52–4.90) гипс, разница −0.98 (−2.95…0.98) — noninferiority гипса; косметика favor cast (−8.9, −16.6…−1.2). **Не специфично для армрестлинга** — только смежный педиатрический контекст (уровень I).
- **PMID 43006059** (doi:10.2106/JBJS.OA.26.00298; JBJS Open Access 2026;11(4):e26.00298; Crossref проверен): 24-мес follow-up того же РКИ, 66/72 (92%) завершили: QDASH 1.4 ORIF vs 0.6 cast, разница 0.8 (−0.2…1.8) в пределах noninferiority; 4 удаления импланта ORIF, 1 реконструкция MCL в гипсе. Уровень I, педиатрия, не ARM-тренинг.

В `arm-autocoach.engine.ts` эти пункты не добавлялись (единичные наблюдения/технические/педиатрия не тянут тренировочную рекомендацию; контекст — только research-док).

## 8. Веб-проверка 2026-12-19 (волна 18): точные ссылки AUSA, IronMind live, PubMed

### 8.1 Официальные документы Armlifting USA (из Wayback `/rules`, `/2026-world-championships`, `/world-super-series-rules-1`, `/records-%26-leaderboards`; все live HTTP 200 на 2026-12-19)

- **General Rules** (Google Doc, «Edited 12/7/25», ~215 819 байт): https://docs.google.com/document/d/e/2PACX-1vRRbEAHqoNH_JR9np5guU59drJMsCKMisxeEC2wlqVkI6hJNqj4zMyRCUxItpfgSueqFR844SB5iarH/pub
- **Event Rules (`/rules`)**: Rolling Thunder PDF https://drive.google.com/file/d/1VEcSFy1DgG1gcWICfDTGJ5iU5gSCr_1n/view?usp=sharing · Apollon's Axle PDF https://drive.google.com/file/d/1Zr1IzcsRaaEga6hNVDRllRAoNE63e_S8/view?usp=sharing · Silver Bullet PDF https://drive.google.com/open?id=1EM_nfsy5L7gtC1WbQZ4KlbNoTb2MdtTz · Hub PDF https://drive.google.com/open?id=1wvhN6djNjpsovUxQWVc3de4z6UNgdG7F · Blockbuster Pinch Block PDF https://drive.google.com/open?id=1rBuyZJ_k_ev5o6icf3knTKMc0DY8ID5f · Saxon Bar PDF https://drive.google.com/open?id=1WGqpXeuCTTZIa6SGYCr9aqBXE1fvfq3E · Country Crush PDF https://drive.google.com/open?id=1oRFOqcTnD46_cJJ8eOnrbCwRco-Qwg7w · 3" Saxon Block Doc https://docs.google.com/document/d/e/2PACX-1vRGPxrs8rcD56KTSvEE2QLx9CxvgZQ1LfxCTGg-ZuPTKRJBtO-GM0TjCBuJ7tlxaB35hwC6muUv35Yo/pub
- **2026 Worlds** (Sep 25–26, Las Vegas): 60mm Axle rules https://drive.google.com/file/d/1DY_fSGJ2ADBemJhBR-OGqivEuwwjkUuN/view?usp=sharing · SSE Anvil rules https://drive.google.com/file/d/16Jg04qWs-ud5pXPkbnmMLiKjm5CVuQoS/view?usp=sharing · 2"×5" Saxon Bar DL Medley rules https://docs.google.com/document/d/e/2PACX-1vSrf_ygrXwbm7EA0EBs5dR_iYfGthYmtG4XFsk2gmwYZexcE2g_cAEtoydd0BG2S72tvPwnQM8611Xb/pub · Medley scoring https://docs.google.com/document/d/e/2PACX-1vS1RPLtntAYsdOmUV-nFHZPD8Ph2ZORM9QzRvIsr-0WbqYLgCrNUhKx9WY5ZZBhVMgGLDI8Q6u49gHP/pub · schedule https://docs.google.com/document/d/e/2PACX-1vRjpyxRTJFLeCfUCHdyAgfToDio8VnlO4FtPK7mJN3pX-XcZAynyIqClWFgl5-yc7ubOAI59ag7yFyG/pub
- **2026 World Super Series**: Raptor 1.75" rules https://docs.google.com/document/d/e/2PACX-1vT8T0ALESoPkkommwwtBnlz1gf5YcKCMyhWwJmD3w0U2qPg7ir7c2z8UZTRAATQvxKlJMXddco7HUkI/pub · 3"×4" Saxon rules https://docs.google.com/document/d/e/2PACX-1vRhDKQMzxrhrSPr7aqcEG2Xw6mNWBAb-oEf2ndZ0EzrCtZ8zh4_XIse7PnQlhvaOXcB1vKFPrRl14vM/pub · GFC/Hilt rules https://docs.google.com/document/d/e/2PACX-1vTVHaKxDySM4924CdjZftw88A-tFQAYcs4RVucSU0e--p5w8evO2jRcpNxYKLJb22MUvVHxbVREb4kI/pub · 2" Country Crush rules https://docs.google.com/document/d/e/2PACX-1vRRHvdgxqrwTIsfuQq83h4U8JCT_ePatEKzzuA7BQX-xH4pmJr8kr87axI8yRal-nP4dJmDrODb4WBC/pub · Blue Fat Gripz rules https://docs.google.com/document/d/e/2PACX-1vSpgzif2OCinW1wTD1X0911CZLb_1Mseg7fJ2UBVsA9ZIkGzb4rO4XaWI_5_gj5LPVGB1jCrO0Hyow8/pub · Freestyle Hub rules https://docs.google.com/document/d/e/2PACX-1vTz4zQ10VmeEAzbNVNVLg_hfNN-8X3JHD4MvcTfPaj3-xraB565aujb7_URSMM1KBT7Z-UvpuLrZTcz/pub
- **Records master sheet** («Armlifting World Records 7 21 24»): https://docs.google.com/spreadsheets/d/e/2PACX-1vQtX3L7-2tsvFIKbITIgJjfNLfn-gHFM3vju3f7QZyKa4b6llRvQemTAi-R46T5OyhnGHT8gqVdkoDc/pubhtml · ключевые лидерборды: Rolling Thunder https://docs.google.com/spreadsheets/d/e/2PACX-1vSzrIG2xYAW9JS57Rby1dYELYavCRn7ENltc0jPQPk55tdLlfvXcQmQnpidWcrif8oTncxrTg5g9Egb/pubhtml · Apollon's Axle https://docs.google.com/spreadsheets/d/e/2PACX-1vS8SmoaAdcg-gPPW6Gh8LFuxHCjFmNOU-8v-GjJxtzdhUx0HKxO-vc-1gwt-IKXY-Hr6GtOnxDDBZHK/pubhtml · 3"×4" Saxon https://docs.google.com/spreadsheets/d/e/2PACX-1vT6ABLWXWd-Hpyf5sIxphZTTpsrK_9SW26krDYE4IW53vDSUnhjVbGj3SpHpXAsYU4adrBOfdZM53Zh/pubhtml · 2"×5" Saxon https://docs.google.com/spreadsheets/d/e/2PACX-1vSVgHp4DJd5t3g4E2lSfZqQ9sVGnS6raAPK_e-jSb8ba5HB2n1G5dIhopItjLXBebQMJpTcZRnjzprr/pubhtml · Rogue GFC https://docs.google.com/spreadsheets/d/e/2PACX-1vQaOc3CsY8nxaHo6m8H_MTAWdtjBVK7bkUsscg6y8PLMDFpzyj3ibLAJvwKesAKAol2nczq3m9O-BEM/pubhtml · Rogue Anvil https://docs.google.com/spreadsheets/d/e/2PACX-1vRQmsGey98WVV8yALdXx1B-Hxz3Ghh2MY5Gvdvq4zGu7mdLfSvxMOdW4KNjjSSp-L52wLCMTU2KUdj5/pubhtml · Hub (Traditional Grip) https://docs.google.com/spreadsheets/d/e/2PACX-1vQC-G2P1sQGfB5Ubq_eDD2YHGRJAX2H9Dt6-vmNBLehhIf88onFWLeegq4MTBmYElFlQDSMDGj-VtcZ/pubhtml · 2" Country Crush https://docs.google.com/spreadsheets/d/e/2PACX-1vTTAkjK8ML2gPadx8m_kzNxIIwAadhVkJstQpqxiWwKXCr-7_8HgvDhHu-LYSpVSdajF7ha7jMWVFs-/pubhtml · 1.75" Raptor https://docs.google.com/spreadsheets/d/e/2PACX-1vSOPjOIXNZhHrY9WENnypRzOha2m9V50W-N1Ln3u-uTICtpXYE1t0zSsX0oVLCZqjiCSOnZ34jSY-80/pubhtml · Silver Bullet https://docs.google.com/spreadsheets/d/e/2PACX-1vQA4JLiy2KgWBASfapV5FkihMwzFf3PPaboiCY8ScrCVcCnMFvla2-nKE6o4mJbecSuBkQrjgMMnZxW/pubhtml · IronMind Block https://docs.google.com/spreadsheets/d/e/2PACX-1vReFgv6CNA6ZMfzt1tkXdnVkW2P39L7mkQvmYGLDdBLt7QhcMIpaZtxmFfK8zOqs0I-K7BoOFjlZ9Tx/pubhtml
- CDX 2026-09-01…2026-12-31: более поздних 200-снимков `/rules`, `/2026-world-championships`, `/world-super-series-rules-1`, `/records-%26-leaderboards` нет (только 2026-09-05); live `/rules` снова оборвался на 14 925 / 207 212 байт (curl 28, 20 с).
- General Rules (live 2026-12-19) дополнительно содержат (в волне 18 кратко добавлены в `ARMLIFTING_USA_2026_GENERAL_RULES`): общий зачёт в процентах от лучшего результата события (100 очков победителю), тай-брейк по меньшему весу на взвешивании (в документе две формулировки тай-брейка), таблицу Silver Bullet 1–100 (пропорция сложности/граница по 11 грипперам), требование официального оборудования для лидербордов/рекордов, допуск случайного контакта снаряда с телом на лок-ауте при запрете переразгибать ноги для опоры. Детали Flights & Rounds (компенсация времени для малых групп, порядок по весу и жребию, замена первого веса) остаются в документе и не кодируются.

### 8.2 IronMind live recheck (2026-12-19)

- Rolling Thunder / Apollon's Axle / Hub / Block: значения WR и правила совпали с §7.1 (RT M 130.5/F 77.2; Axle 237.5/137.9; Hub 44.80/28.51; Block 51.40/31.55; extra attempts: шаг ≥1 кг, только победителю, то же оборудование/судья, видео спереди + сбоку). Live-страницы **всех четырёх** требуют контроль **1 с** до down-signal и 1 минуту после вызова с неограниченным числом попыток в эту минуту.
- Silver Bullet: М №3 Suhovarov 58.53 (14.05.2016), М №4 Merkle 30.98 (27.01.2019) — без изменений; **Ж №2 Gaiduchenko 47.17 (17.11.2026)** — новый WR IronMind (Wayback 2026-09-21 ещё показывал Amy Wattles 45.42). В коде обновлены `silverRefNote('2')` и тест `armlifting-pro4`; в `arm-pro5-platform-rules`/`armlift-failure-modes` разделены IronMind live и AUSA-hosted PDF (1 с — для RT/Axle/Hub/Block на IronMind live; в приложении cue «1 с» — у RT/Axle/Hub, т.к. `pinch_block` — обобщённый блок хаба 80/45, не IronMind Block, см. §7.1).
- Armlifting USA General Rules URL и статус — см. §8.1; AUSA-hosted PDFs (RT/Axle/Hub/Silver Bullet и т.д.) live 200.

### 8.3 PubMed / Europe PMC recheck (2026-12-19)

- NCBI E-utilities из среды недоступны (DNS); использован Europe PMC REST. Запрос `TITLE_ABS:"arm wrestling" OR armwrestling OR "arm-wrestling" OR armlifting OR armwrestler*`, 2025-01-01…2026-12-31: **10 совпадений** — все уже в этом документе (§5/§6.3/§7.3), плюс **41075196** (Wiad Lek 2025, когнитивные процессы у курсантов, армрестлинг лишь одна из 9 групп активности) — **нерелевантно**. 2024–2026: 11 совпадений (те же + 39556818). `TITLE_ABS:armlifting` 2020–2026 — 0. Новых релевантных РКИ/когорт/кейсов нет.
- Отзывов (retraction) ключевых PMID нет. Есть коллективная поправка (Erratum) к обзору **PMID 33996446** (*Injuries associated with arm wrestling: A narrative review*, J Clin Orthop Trauma 2021) — **Erratum PMID 34405084** (J Clin Orthop Trauma 2021;20:101539; doi:10.1016/j.jcot.2021.101539), без указанного изменения данных.
