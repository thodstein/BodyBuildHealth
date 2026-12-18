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

- Rolling Thunder: https://ironmind.com/product-info/certification/rolling-thunder/rules-and-world-records/ — **M 130.5 кг** (Alexey Tyukalov, 30.06.2013), **F 77.2 кг** (Ludmilla Gaiduchenko, 22.09.2012). Мужской прошлый рекорд Mark Felix 136.53 кг (18.01.2008) — на Rolling Thunder V1 (не текущая модель). **80.0 кг Hafsa Mason (2024) на странице IronMind отсутствует** — это альтернативное признание; в коде `wrNote`/комментариях помечено честно (`arm-pro5-platform-rules.engine.ts`, `arm-implement-ladder.engine.ts`), канон `PLATFORM_WR` (80.0) не менялся.
- Apollon's Axle: https://ironmind.com/product-info/certification/apollons-axle/rules-and-world-records/ — **M 237.5 кг** (Carl Myerscough, 16.12.2022), **F 137.9 кг** (Lyudmila Gaiduchenko, 02.03.2019) — совпадает с `PLATFORM_WR`.
- IronMind Hub: https://ironmind.com/product-info/certification/ironmind-hub/rules-and-world-records/ — **M 44.80 кг** (Harri Tolonen, 10.02.2019), **F 28.51 кг** (Anzhela Kulagina, 20.12.2021) — совпадает.
- IronMind Block: https://ironmind.com/product-info/certification/block-buster-pinch-grip-block/rules-world-records/ — **M 51.40 кг** (Harri Tolonen, 09.06.2018), **F 31.55 кг** (Rebecca Roberts, 13.05.2017) — совпадает; внутренний `pinch_block` 80/45 — не этот WR.
- Правила (общие для четырёх снарядов): аутентичный снаряд, калиброванные/проверенные диски; **1 минута после вызова, неограниченное число попыток в эту минуту**; полный лок-аут (спина прямая, ноги/таз заперты), контроль **1 с** до down-signal, возврат веса на пол с сохранением контакта; только обычный карбонат магния (жидкий мел запрещён); шаг WR ≥1 кг; extra attempt — только победителю соревнования, сразу после последней попытки, с тем же оборудованием/судьёй; видео WR — спереди и минимум один сбоку (https://ironmind.com/product-info/certification/world-records/extra-attempts/). Rolling Thunder: свободно вращающаяся ручка, thumbless запрещён; Apollon: полноразмерные 450 мм IWF/IPF диски, только DOH, thumbless/hook запрещены, сумо разрешено; Hub: все 5 пальцев на базе, вес включает Hub+pin+карабин = 5 lb/2.26 кг; Block: хват по центру, вес включает Block+pin+карабин = 7.5 lb/3.4 кг.
- Новых правил/amendments 2025–2026 на этих страницах не найдено (футер © 2025; Rule PDF датированы 2019).

### 7.2 Armlifting USA — НЕ проверено (сайт недоступен стабильно)

- 2026-12-19 `https://armliftingusa.com/rules`, `/2026-world-championships`, `/world-super-series-rules-1` отдают HTTP 200, но передача обрывается (~14–15 КБ из 170–207 КБ за 25 с; с `--compressed`/180 с также не завершилось). `records-&-leaderboards` буквально даёт 404; канонический `records-%26-leaderboards` в поисковой выдаче, но не загружен.
- Поэтому дивизионы/классы/форматы попыток Armlifting USA 2026 (записи `arm-rulebook.ts` `verifiedAt: 2026-09-25`, включая «до 4 заявок») **не подтверждены и не опровергнуты** 2026-12-19; оставлены как есть с пометкой в комментарии движка. Не выдумывать.

### 7.3 Смежная PubMed-литература 2024–2026 (новых РКИ по тренировкам армрестлинга нет)

Проверено Europe PMC (`TITLE_ABS` arm wrestling/armwrestling/armlift, 2024–2026): новых РКИ/когорт по силовой подготовке армрестлеров нет; новые прямые публикации — только case reports/technical note, плюс педиатрические работы по переломам медиального надмыщелка:

- **PMID 41210037** (doi:10.7759/cureus.93985; Cureus 2025;17(10):e93985; Crossref проверен): n=1, взрослый любитель-армрестлер с остаточной болью в переднем плече и слабостью внутренней ротации после SLAP-деб­ридмента; гидродиссекция нижнего подлопаточного нерва + физиотерапия (активация подлопаточной + нейромобилизация) → NRS 7→3 сразу, 0 через месяц, MMT 3→5, возврат к соревнованиям через 4 мес. Оговорка: единичное наблюдение, без контроля, не стандарт возврата в спорт.
- **PMID 39556818** (doi:10.3171/CASE24596; J Neurosurg Case Lessons 2024;8(21):CASE24596; Crossref 429/метаданные Europe PMC): n=1, 23-летний после перелома дистального плеча на армрестлинге, консервативно, varus malunion → ulnar neuropathy + snapping triceps, диагностировано через 8 лет. Оговорка: единичный случай, не частота/не тренировочная рекомендация.
- **PMID 42190372** (doi:10.1016/j.injury.2026.113372; Injury 2026;57(7):113372; Crossref проверен): техническое описание anterior MIPO distal window для Holstein-Lewis-подобных переломов плеча (n в абстракте не указан; механизм — torsional arm-wrestling practice). Оговорка: техническая заметка/предварительная серия, без сравнительных исходов.
- **PMID 40327343** (doi:10.1001/jamanetworkopen.2025.8479; JAMA Netw Open 2025;8(5):e258479; Crossref проверен): РКИ n=72, дети 7–16 с displaced medial epicondyle fracture: QDASH через 12 мес 1.73 (95% CI 0.65–2.81) операция vs 2.71 (0.52–4.90) гипс, разница −0.98 (−2.95…0.98) — noninferiority гипса; косметика favor cast (−8.9, −16.6…−1.2). **Не специфично для армрестлинга** — только смежный педиатрический контекст (уровень I).
- **PMID 43006059** (doi:10.2106/JBJS.OA.26.00298; JBJS Open Access 2026;11(4):e26.00298; Crossref проверен): 24-мес follow-up того же РКИ, 66/72 (92%) завершили: QDASH 1.4 ORIF vs 0.6 cast, разница 0.8 (−0.2…1.8) в пределах noninferiority; 4 удаления импланта ORIF, 1 реконструкция MCL в гипсе. Уровень I, педиатрия, не ARM-тренинг.

В `arm-autocoach.engine.ts` эти пункты не добавлялись (единичные наблюдения/технические/педиатрия не тянут тренировочную рекомендацию; контекст — только research-док).
