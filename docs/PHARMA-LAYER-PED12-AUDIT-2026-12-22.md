# PED-12 — ревизия фарм-слоя (`repo_pharma`/поддерживающие базы) по §4.7 (2026-12-22)

> Закрывает отложенный пункт `PED-12` (P3) из `docs/TA-PLANNER-PED-LAYER-2026-12-21.md` §4.7/§6.
> Планировщик ТА/стронгмена не дозирует ПЭД (`mrvMult = 1.00`, дозы не назначаются); этот документ —
> отдельная фарм-волна с evidence-проверкой. **Образовательный слой, не медицинская рекомендация.**

## 1. Метод и ограничения проверки

- Живые `evidence_literature` (PubMed) и `evidence_drug_label` (DailyMed) 22.12.2026 недоступны из среды
  (`getaddrinfo ENOTFOUND eutils.ncbi.nlm.nih.gov`) — новых PMID/DOI/URL/медицинских чисел не добавлялось.
- Использованы только источники, уже проверенные 21.12.2026 в `docs/TA-PLANNER-PED-LAYER-2026-12-21.md` §8
  (PubMed + OpenAlex `is_retracted=false` + Crossref):

| Код | Источник | PMID / DOI | Что подтверждает |
|---|---|---|---|
| [24] | Grant B, et al. Society for Endocrinology position statement. Endocr Connect 2026;15(9):e260361 | PMID 42696286 · DOI 10.1530/EC-26-0361 | Рутинная ПКТ (ХГЧ/ИА/SERM) не рекомендуется; доказательства низкого качества |
| [25] | Smit DL, et al. PCT after androgen abuse: narrative review. Endocr Connect 2026;15(9):e260319 | PMID 42644333 · DOI 10.1530/EC-26-0319 | ПКТ после ААС — обзор, ограниченные/низкокачественные данные |
| [28] | Rahnema CD, et al. ASIH: diagnosis and treatment. Fertil Steril 2014;101(5):1271-9 | PMID 24636400 · DOI 10.1016/j.fertnstert.2014.02.002 | Обзор/экспертное мнение; не РКИ ПКТ после ААС |
| [29] | Huijben M, et al. Clomiphene citrate for men with hypogonadism: SR/MA. Andrology 2022;10(3):451-469 | PMID 34933414 · DOI 10.1111/andr.13146 | Кломифен изучен при мужском гипогонадизме, не при ПКТ после ААС |
| [30] | Hohl A, et al. Clomiphene or enclomiphene for male hypogonadism: SR/MA RCTs. Arch Endocrinol Metab 2025;69(5):e250093 | PMID 41066380 · DOI 10.20945/2359-4292-2025-0093 | То же: другая популяция/показание |
| [64] | Piatkowski T, et al. Trenbolone, psychological distress, aggression. Int J Drug Policy 2024;134:104636 | PMID 39486244 · DOI 10.1016/j.drugpo.2024.104636 | Опрос (n=282), самоотчёт; жалобы при тренболоне |
| [65] | Bonenti B, et al. The Trenbolo(g)ne Sandwich. Drug Alcohol Rev 2026;45(4):e70162 | PMID 42037159 · DOI 10.1111/dar.70162 | Сравнение вреда: больше жалоб у пользователей тренболона |
| [66] | Patane FG, et al. Nandrolone Decanoate: Use, Abuse and Side Effects. Medicina 2020;56(11):606 | PMID 33187340 · DOI 10.3390/medicina56110606 | Систематический обзор: побочные эффекты/вред нандролона |

> Вывод пилюли: заявления «укрепление суставов/синтез коллагена», «экстремальный рост массы и силы 1.0»,
> «уровень A» у ПКТ-препаратов и конкретные интервалы/пороги мониторинга не подтверждаются этими источниками —
> они убраны или переформулированы как «данные ограничены / по назначению врача».

## 2. Что изменено (по файлам)

### 2.1. `src/core/pharma-db/nandrolone.ts`

- `npp`/`deca`: эффекты `Укрепление суставов (0.9)` и `Синтез коллагена (0.8)` заменены на нейтральный
  `Анаболический эффект (доказательства ограничены) 0.8`; `COLLAGEN_SYNTHESIS` убран из `targetMechanisms`.
- `caberg` убран из `linkedSubstances`/`conflicts` (рутинный «контроль пролактина каберголином» не обоснован);
  конфликт с антикоагулянтами сохранён.
- `specialInstructions`: «Контроль пролактина каждые 4 нед» → «Мониторинг пролактина — только по назначению
  врача (интервалы не установлены)»; «Комбинировать с тестостероном для либидо» → «Не использовать без
  наблюдения врача»; «Инъекции 1-2x/нед» оставлено как справочная частота.
- `trest_acet`/`trest_enan`: «Экстремальный набор массы (7-10кг)» и производные заявления убраны (нет источника
  на 7–10 кг); `specialInstructions` с интервалом «каждые 4 нед» переформулированы; `caberg` убран из
  `linkedSubstances`.

### 2.2. `src/core/pharma-db/trenbolone.ts`

- `tren_acet`/`tren_enan`/`tren_hex`: `Экстремальный рост массы и силы (1.0)` → `Анаболический эффект
  (РКИ у людей нет; данные наблюдательные) 0.8`; остальные эффекты-обещания убраны.
- `specialInstructions`: «Контроль пролактина каждые 4 нед» и «Курс не более 8 нед без перерыва» →
  «Мониторинг пролактина и печени — только по назначению врача (интервалы не установлены)» / «Длительность и
  перерывы не установлены; не использовать вне назначения врача».
- `caberg` убран из `linkedSubstances` и конфликта «Снижение нейротоксичности» (не доказано); `nac` и конфликт с
  антипсихотиками сохранены; `pk`/`pd` числа не менялись.

### 2.3. `src/core/pharma-db/class-defaults.ts`

- `nandrolone.description`: убраны «анаболический индекс ~12:1», «стимулирует синтез коллагена I/III типов»,
  «T½=4 дня/14 дней» как утверждения; добавлено: данные о пользе для суставов/коллагена не подтверждены, обзор
  описывает вред (Patane 2020, PMID 33187340), T½ в `pk` — внутренние справочные значения; `COLLAGEN_SYNTHESIS`
  убран из `mechanisms`.
- `trenbolone.description`: вступление переписано на «аффинность к AR в модели 3× (справочно); РКИ у людей нет;
  опросы сообщают о повышенной частоте жалоб (Piatkowski 2024 PMID 39486244; Bonenti 2026 PMID 42037159)».
- `dht_inject.description`: «контроль ОАК каждые 4 нед» → «мониторинг ОАК — по назначению врача»; точные
  «T½~2/4.5/14 сут» и частота инъекций убраны из описания → «Эфиры и T½ в pk — внутренние справочные ориентиры
  (не верифицированы для дозирования); инъекции и длительность — только по назначению врача».
  `testosterone`: «Полицитемия — повышение HCT >50%» → «повышение гематокрита», «Полицитемия (HCT>54%)» →
  «Полицитемия»; `trenbolone` side effect «за 2-4 недели» → «Выраженное подавление HPTA»; `oral_17aa` «4-16 ч» →
  «справочно; см. pk».

### 2.4. `src/core/pharma-db/oral-17aa.ts` и остальные `pharma-db/*.ts`

- `trena.name` → `Туринабол (Turinabol, 4-хлородегидрометилтестостерон)` — латинский алиас, чтобы `repo_pharma`
  находил вещество (id `trena` и `resolvePedAlias('turinabol') → 'trena'` сохранены; дубль ключа не добавлялся).
- `oral-17aa.ts` (все 17α-оралы): «Курс не более 6/4 нед», «Контроль АЛТ/АСТ каждые 2 нед» → «Длительность и
  мониторинг АЛТ/АСТ — только по назначению врача (интервалы не установлены)».
- `testosterone.ts`: «Контроль E2, HCT, PSA каждые 8 нед», «Не превышать 600 мг/нед без контроля», «HCT>54%» →
  нейтральные формулировки «только по назначению врача» / «Не использовать вне назначения врача» / «Полицитемия».
- `boldenone.ts`: «Контроль HCT каждые 4 нед», «Курс 10-14/не более 16 нед» → «Мониторинг HCT — …» / «Длительность
  — по назначению врача».
- `glp1-aux.ts`: hGH «Укрепление связок/суставов» → «Влияние на соединительную ткань (доказательства ограничены)»;
  интервалы глюкозы/HbA1c, IGF-1, ТТГ/T3/T4, ТТГ/T4, «ежедневно» K⁺/ЧСС/АД, кленбутерол «2 недели/2 недели» →
  «по назначению врача» / «обсудить с врачом».
- `drostanolone.ts`, `primobolan.ts`, `sarm.ts`, `peptides-gh.ts`: «Курс 8-12 / 12-16 нед, перерыв 4 нед» →
  «Длительность — по назначению врача» / «Длительность и перерывы — по назначению врача»; дополнительно
  `mesterolone` «Курс до 12 нед» → «Длительность — по назначению врача»; `sarm.ts` «Прервать при АЛТ/АСТ >100 Ед/л»
  → «При выраженном повышении АЛТ/АСТ — обсудить с врачом».
- `src/data/support-category-data.ts` (поддерживающий каталог, тот же тезис): у `deca` убрано «↑ синтез коллагена»,
  оставлено «данные о пользе для суставов/коллагена не подтверждены».
- `pharma-database.ts`: комментарий о том, что `pk.halfLifeHours` — внутренние справочные ориентиры (не
  верифицированы для дозирования, планировщиком не используются).
- **Совместимость с `repo_pharma`:** `pharma-db/*.ts` намеренно оставлены в исходном однострочном формате
  записей (парсер `.opencode/plugins/repo-knowledge.ts` читает `id` и `name` с одной строки). Формат не менялся,
  менялись только значения.

### 2.5. `src/data/support-dosing.ts`

- `evidenceLevel` для ПКТ/гормональных препаратов понижен с `A`/`B` до `C`: `anastrozole`, `letrozole`,
  `exemestane`, `tamoxifen`, `clomiphene`, `enclomiphene`, `hcg`, `cabergoline`.
- В `warnings` добавлены коды `off_label_pct_or_e2_control`, `pct_evidence_low_quality_not_routinely_recommended`.
- Числовые дозы/частоты не менялись (их проверяют существующие тесты); изменения — только уровень доказательности
  и предупреждения.

### 2.6. `src/data/aas-support-protocols.ts`

- `pct-serm`: уровень `A` → `C`; `evidenceNote` — РКИ/мета-анализы кломифена относятся к мужскому гипогонадизму,
  а не к ПКТ после ААС, рутинная ПКТ не рекомендуется; `source` — верифицированные PMID 42696286, 42644333,
  24636400, 34933414, 41066380; добавлено предупреждение off-label.
- `pct-hcg-bridge`: уровень `B` → `C`; `evidenceNote` — одобренные показания/низкое качество для ПКТ; убрано
  «не дольше 4 нед»; `source` — PMID 42696286, 42644333.

### 2.7. `src/data/evidence-dosage-db.ts`

- `hcg`, `anastrozole`, `cabergoline`, `tamoxifen`: в `notes` добавлена оговорка, что ПКТ/восстановление после ААС
  — off-label, доказательства низкого качества, рутинно не рекомендуется; дозы относятся к одобренным
  показаниям/клиническим ориентирам. `tamoxifen.duration` — без «4-6 нед» ПКТ; `hcg.notes` — без «на курсе 500 МЕ
  2x/нед»; `hcg.timing` — «По назначению врача (одобренные показания)» вместо «3 нед приём — 1 нед отдых».
  Числа/`references` сохранены (проверяются тестами `e2-one-scale`, `evidence-dosage-ul-refs`,
  `support-dose-source-debt`).

### 2.8. `src/data/ped-class-matrix.ts`, `src/data/drug-interactions.ts`, `src/engines/pharma-interactions.engine.ts`

- `ped-class-matrix.ts`: строки `freq` с «каждые 2/4 нед», «не дольше 6-8 нед», «ежедневно» заменены на «частота
  мониторинга — по назначению врача (доказанные интервалы не установлены)»; пороги `cabergoline (PRL >25)` →
  «только по назначению врача при подтверждённом PRL; lab-gated»; `HCT >54%, ♀ >52%` у болденона → «по назначению
  врача»; `anastrozole (E2 >60)` → «только по назначению врача при подтверждённом E2; lab-gated»; `АЛТ/АСТ >2×ВГН
  (♂ >80 / ♀ >62)` → «Выраженное повышение АЛТ/АСТ → обсудить с врачом»; `небиволол (ЧСС >90)` → «ЧСС; осторожно:
  β-антагонизм; только по назначению врача». Списки `labs`/`mechs`/`mandatory` не менялись.
- `drug-interactions.ts`: «Контроль PRL каждые 4 нед» (anastrozole+cabergoline) → «по назначению врача (интервал
  не установлен)»; «Мониторинг липидограммы и E2 каждые 4 нед» (anastrozole+statin) → «по назначению врача
  (интервал не установлен)».
- `pharma-interactions.engine.ts` (расширено в финальном проходе): переписаны `recommendation` у всех 22 алертов,
  `instructions`/`warnings` всех классов и `items`/`title` в `getCourseRecommendations` — убраны конкретные дозы,
  схемы, «каждые N нед/дней/ч», пороги HCT/E2/PRL/АЛТ/ЧСС/АД/температуры, флеботомия/аспирин/донации и наборы
  поддержки (TUDCA/NAC/CoQ10/магний/телмисартан и т.п.) → врач-направленные формулировки и красные флаги. Типы
  алертов (`critical`), `drugs`, условия срабатывания, `classId`/`className`/`monitoring` сохранены.
- `assistant.engine.ts`: все Q/A-ответы и ctx-строки переписаны без доз/расписаний/ПКТ-схем/порогов (вопросы и
  `tags` сохранены, поиск/tfidf/экспорт не менялись); учебные формулы (RIR/TDEE/HOMA-IR) и маркеры-вопросы без
  дозирования оставлены.
- `support-category-data.ts`: в `PHARMA_DETAILS` записи AAS/ПКТ (`test_enan`, `tren_acet`, `oxan`, `anastro`,
  `caberg`, `clomi`, `deca`, `stan`) без неподтверждённых claims/T½/доз-режимов/«золотого стандарта ПКТ»;
  `ostarine` помечен «не рекомендуется / запрещён WADA S2»; структурные `dosageRange` оставлены как справочный
  реестр приложения (не схема планировщика).
- `ped-class-matrix.ts` (дополнительно): `TSAT <20%`, `HbA1c >6`, «доза >4 МЕ», `ТТГ <0.1` → качественные
  врач-направленные формулировки; `labs`/`mechs`/`id` не менялись.
- Финальный добор (23.12.2026): в `pharma-interactions.engine.ts` убраны оставшиеся проценты в `mechanism`
  («SARMs … SHBG на 40–70%», «повышение концентрации стероидов на 30–80%», «SARMs снижают SHBG на 40–70%») и
  интервал «HbA1c каждые 4 нед» в `monitoring` инсулина → «HbA1c — по назначению врача»; `ped-class-matrix.ts`
  отформатирован Prettier; по ревью дополнительно убраны последние протокол-строки: `labs` IGF-1 «глюкоза
  3р/сут (1-я нед)» → «глюкоза — контроль по назначению врача», `assayWarnings` тренболона «дневник ежедневно» →
  «дневник самонаблюдения»; тест-гард расширен проверкой `PHARMA_DETAILS` AAS/ПКТ записей
  (`support-category-data.ts`) и запретом «ежедневно» в `conditional`/`assayWarnings` (числовые `N р/сут` уже
  ловятся `NUMERIC_ADVICE_RE`).
- **Пересмотр 23.12.2026 (уточнение пользователя: дозы/схемы должны ОСТАТЬСЯ в правильном медицинском виде):**
  `RECOMMENDATIONS_DB` — все 46 ранее «очищенных» `text` восстановлены дословно (дозы/схемы/числа на месте:
  Аспирин 100 мг/день, ХГЧ 500 МЕ 2р/нед (3/1), Анастрозол 0.25-0.5 мг, Кровопускание 450 мл, Финастерид/ПСА и т.д.)
  и дополнены медицинским обрамлением через новый `src/data/medical-protocol-meta.ts` (`appendMedicalFrame`):
  показание, статус (Rx — только по назначению врача / справочно), противопоказания, мониторинг, доказательность,
  источник, дисклеймер «не назначение; самолечение опасно». 28 записей получили Rx-статус, 18 — справочный;
  `recId`/`riskId`/`level`/`title`/порядок и остальные 40 записей не менялись. В `Recommendation` добавлены
  опциональные поля `rx`/`indication`/`contraindications`/`monitoring`/`evidence`/`source`/`disclaimer`;
  `RiskOverview` рендерит под каждой рекомендацией блок `data-rec-medical` с тем же мед-обрамлением.
- **Пересмотр 23.12.2026 (вторая часть, `/max` 14:30): возврат дозовых/схемных ориентиров в мед-форме.**
  - `pharma-interactions.engine.ts`: все 22 `recommendation` вернули конкретные дозы/схемы/пороги из pre-PED-12
    (19-nor → контроль PRL каждые 2 нед + каберголин 0.25 мг 2р/нед при PRL >20 нг/мл; оралы + высокий тест →
    TUDCA 1000 мг + NAC 1200 мг/сут, контроль АЛТ/АСТ/ГГТ/ЩФ каждые 2 нед; SARMs + ИА → анастрозол 0.25 мг 2р/нед
    при E2 >40 пг/мл, Э2 через 10 дней; болденон + трен → HCT >54% (♀ >52%), кровопускание 300–500 мл, L-теанин
    200 мг + магний 400 мг/сут; 2+ орала → TUDCA 1000 + NAC 1800 + силимарин 280 мг/сут; GH + инсулин → контроль
    глюкозы/HbA1c каждые 4 нед, пик GH 3–5 ч; высокий тест + GH → натрий <3 г/сут, спиронолактон 25 мг/сут
    (осторожно калий); SERM + ароматизация → E2 >50 пг/мл, анастрозол 0.25 мг 2р/нед, тамоксифен 20 мг/сут;
    инсулин + неселективный β-блокатор → контроль глюкозы каждые 2 ч и т.д.). `getClassInstructions` (8 классов:
    testosterone, trenbolone, nandrolone, boldenone, oral_17aa, sarm, insulin, gh_peptides) и
    `getCourseRecommendations` (4 блока: защита органов, план лабораторного мониторинга, высокодозный курс,
    множественные инъекционные) вернули дозы/схемы/интервалы из pre-PED-12, обёрнутые через `appendMedicalFrame`
    (`mf()`): показание, Rx/справочно, противопоказания, мониторинг, доказательность (`нет данных в реестре
    приложения`), источник (`источник/доказательность не указаны`), дисклеймер. Типы алертов, `drugs`, условия
    срабатывания, `classId`/`className`/`monitoring`, число алертов/рекомендаций не менялись; опровергнутые
    утверждения (польза для суставов/коллагена, точные T½, «снизить дозу на 50%» как самоинструкция) не возвращены.
  - `assistant.engine.ts`: 19 Q/A — 15 дозовых/пороговых ответов вернули дозы/схемы/интервалы через
    `framedMedical` (PRL/макропролактин 3–4 нед + каберголин 0.25 мг 1–2р/нед Rx; HCT ≥54% / флеботомия 350–450 мл,
    ОАК через 7 дней; NAC 600–1200 мг + TUDCA 500–1000 мг или УДХК 10–15 мг/кг/сут 6–8 нед; телмисартан
    20–40 → макс. 80 мг/сут; ПКТ кломифен 50→25 мг/день + HCG 500 МЕ 2р/нед + TT/LH/FSH через 6 нед; ЭхоКГ
    12–16 нед, EF<50%, ЛЖМ>140 г; HOMA-IR >2.5/>3.0; ферритин ~30–300 мкг/л; бергамот 1000 мг + псиллиум 10–15 г/сут;
    eGFR 8–12 нед, питьё 40 мл/кг; ПКТ длинных эфиров 14–18 дней, кломифен 50→25 мг/день; анастрозол 0.25-0.5 мг
    2р/нед и тамоксифен 20 мг/день Rx; CoQ10 100–200 мг, таурин 1–2 г, ЭхоКГ раз в 12 нед). RIR/TDEE/ГСПГ/EC50
    оставлены без доз (неподтверждённые EC50-числа не возвращены). `buildContextualAdvice` — строки orals/19-nor
    в мед-форме (NAC 1200 мг + TUDCA 1000 мг; каберголин 0.25мг 2р/нед при PRL >25 нг/мл).
  - `ped-class-matrix.ts`: все 13 `freq` вернули интервалы (E2/HCT/липиды каждые 4 нед; PRL/E2 каждые 4 нед;
    ЧСС/АД ежедневно; ОАК 2-4 нед; LFT каждые 2 нед, не дольше 6-8 нед; глюкоза/HbA1c 4 нед; IGF-1 6-8 нед;
    глюкоза 3р/сут первую неделю → еженедельно; K⁺ 4 нед; электролиты 2 нед; ТТГ/T3/T4 4 нед), а
    `conditional`/`assayWarnings` — пороги/условия (анастрозол E2 >60; каберголин PRL >25 lab-gated; флеботомия
    HCT >54%, ♀ >52%; метформин HbA1c >6 врач; небиволол ЧСС >90 осторожно β-антагонизм; HDL ↓ до 50%;
    АЛТ/АСТ >2×ВГН ♂ >80 / ♀ >62; TSAT <20% при ферритине ↑; глюкоза при дозе >4 МЕ; ТТГ <0.1) через `mf()`.
  - `src/data/__tests__/pharma-layer-ped12.test.ts`: блок PED-12 follow-up (запрет любых доз) заменён контрактом
    «дозы/схемы присутствуют — и каждая запись с числом/интервалом/порогом обязана нести медицинское обрамление
    (Показание/Статус/Противопоказания/Мониторинг/Доказательность/Источник/дисклеймер); выдуманные PMID/URL
    запрещены». Прежние тесты §2.1–2.7 и 43-тестовый блок RECOMMENDATIONS_DB сохранены.

### 2.9. Новый тест-гард

`src/data/__tests__/pharma-layer-ped12.test.ts` (**44 теста**): прежние тесты по §2.1–2.7 сохранены (запрет
«сустав/коллаген», «экстремальный рост», алиас `turinabol`, уровни `C`/маркеры ПКТ, `EVIDENCE_DOSAGES`,
`PHARMA_DB`-описания, PMID только из §8); блок `RECOMMENDATIONS_DB` проверяет: 86 записей/порядок/уровни
сохранены; все 46 восстановленных ядер содержат исходные дозы/схемы; у всех 46 есть
`Показание/Статус/Противопоказания/Мониторинг/Доказательность/Источник/Дисклеймер`, 28 Rx / 18 справочных;
структурированные поля совпадают с `text`; 40 остальных записей не раздуты; source-guard `RiskOverview` на
`data-rec-medical`. После пересмотра 23.12.2026 (вторая часть) блок PED-12 follow-up заменён: проверяется, что
алерты/инструкции классов/курсовые рекомендации/ответы ассистента/матрица классов СОДЕРЖАТ дозовые/схемные
ориентиры, но каждая запись с числом/интервалом/порогом несёт медицинское обрамление
(`Показание/Статус/Противопоказания/Мониторинг/Доказательность/Источник/не назначение|самолечение`), а выдуманных
PMID/URL нет (PMID — только из §8); `support-category-data` AAS/ПКТ остаётся без неподтверждённых
claims/T½/доз-режимов; добавлен тест структуры (типы/`drugs` алертов, `classId`/`className`/`monitoring` 8 классов,
19 вопросов/тегов ассистента, HOMA-IR — справочно, не Rx). Плюс `src/data/__tests__/medical-protocol-meta.test.ts`
(5 тестов) на `isRxProtocolText`/`formatMedicalFrame`/`appendMedicalFrame`/`medicalRowNote`.

### 2.10. Медицинское обрамление протоколов поддержки и калькулятора (23.12.2026)

- `src/data/medical-protocol-meta.ts` (новый): единый формат `MedicalFrame` — показание, статус Rx/справочно,
  противопоказания, мониторинг, доказательность, источник, дисклеймер; fallback-значения честные (`нет данных в
  реестре приложения`, `индивидуально, определяет врач`, `источник/доказательность не указаны`), без выдуманных
  фактов/чисел.
- `src/data/support-medical-meta.ts` (новый): `getSupportMedicalMeta(id, doseText?)` собирает метаданные ТОЛЬКО из
  существующих реестров (`SUPPORT_DOSING`, `EVIDENCE_DOSAGES`, `SUPPORT_CATALOG_DATA`, `DEFAULT_DOSAGES`): Rx,
  показания, противопоказания, мониторинг, уровень доказательности, references; при отсутствии — честные fallback.
  `support-dosing.ts` — `DosingRecord.prescriptionOnly?` + `isPrescriptionSupportId`; `aas-support-protocols.ts` —
  `AASProtocol.prescriptionOnly` у `pct-serm`/`pct-hcg-bridge`/`insulin-management` (дозы/мониторинг/warnings/source
  не менялись); `evidence-dosage-db.ts` — `EvidenceDosage.prescriptionOnly?`.
- Калькулятор поддержки: `PlanSubstance` (`support-plan/types.ts`) получил `prescriptionOnly`/`medicalFields`/
  `medicalSummary`; `buildSubstances` (`substances.ts`) прикрепляет их и `doseDisclaimer` для всех Rx/medicine
  (формульные препараты сохраняют прежнюю подпись + Rx-статус); `engine.ts` добавляет `rx`/`prescriptionOnly` к
  `phaseAssignedDrugs` (причины/триггеры/математика не менялись); `CalcSubstanceDetail.tsx` показывает бейдж
  `💊 Rx` (`data-substance-rx`) и блок `data-substance-medical` (показание/противопоказания/мониторинг/
  доказательность+источник/дисклеймер); `Calc.mapper.tsx` прокидывает поля; `SupportScreen.tsx` рендерит
  `<MedicalDisclaimer compact />` у главного калькулятора.
- Протоколы поддержки: `supportProtocolsShared.tsx` — `isRxItem`/`evidenceLevelFromNote`/`medicalLineFor`,
  `RxBadge` (`data-rx-badge`), `data-medical-note` в `ItemRow`/`ItemRowTriage`/`renderRow`/`renderPhase`,
  `ProtocolMedicalDiscipline` (`data-medical-discipline`: справочник + не назначение + `MEDICAL_DISCLAIMER_RU` +
  легенда Rx); `SupportProtocols.tsx` монтирует `ProtocolMedicalDiscipline` в детальном виде. Все 30 модулей
  протоколов и их дозы/схемы/пороги/тексты не менялись; Rx-бейдж/мед-строка добавляются общими рендерерами
  (модули с собственным inline-рендером получают общий мед-блок в шелле и существующие гейты/дисклеймеры).

### 2.11. Клиническая/внутренняя вычитка реестров поддержки (23.12.2026)

Полный отчёт — `docs/SUPPORT-DOSES-CLINICAL-REVIEW-2026-12-23.md` (метод, сводка по 6 реестрам, таблицы
расхождений `EVIDENCE_DOSAGES`↔`SUPPORT_DOSING`↔`DEFAULT_DOSAGES`↔каталог↔`AAS_PROTOCOLS`, список доз, требующих
клинической выверки). Дозовые числа, единицы доз и медицинские факты не менялись; новые PMID/DOI/URL не
добавлялись (живые PubMed/DailyMed недоступны — DNS, использованы только существующие реестры/§8).

- `src/data/support-meta.ts` — исправлены 10 очевидных ошибок `CANONICAL_ID_MAP`: `VIT_B12_*` → `vitamin_b12`
  (было `vitamin_b1`), `VIT_CARNITINE_LC/ALCAR` → `l_carnitine` (было `vitamin_c`), `VIT_CHROMIUM_PIC/NIC` →
  `chromium` (было `vitamin_c`), `VIT_MENAQ7` → `vitamin_k2` (было `vitamin_complex`); diff минимальный (10 строк),
  файл не переформатировался (легаси-компактный, не Prettier-clean уже на HEAD).
- `src/data/support-dosing.ts` — локальные алиасы `DOSING_KEY_ALIASES`: `clomi`/`pharma_clomiphene` → `clomiphene`,
  `pharma_enclomiphene` → `enclomiphene`; `getDosingRecord('clomi')` теперь находит запись `clomiphene`
  (ранее `undefined`, хотя протокол `pct-serm` использует id `clomi`); `RX_SUPPORT_IDS` дополнен реальными Rx-id
  приложения (`ins_short`, `ins_long`, `ins_aspart`, `ins_detemir`, `spironolactone`, `hydrochlorothiazide`,
  `indapamide`, `tadalafil`).
- `src/data/support-medical-meta.ts` — разрешение id по кандидатам (`raw`/`canonId`/`resolveCanonicalId` из
  `CANONICAL_ID_MAP`, кроме служебной корзины `pharma`), denylist известных ошибочных канонов
  (`BAD_CANONICAL_SOURCES`: `VIT_CHOLINE*`, `VIT_NADH`, `VIT_B15_PANGAMATE`, `VIT_C_RALA`, `VIT_K1`,
  `PEP_MITO_NADH`, `MIN_SILICON_CHOLINE` — чужой канон не подставляется), поиск rec/ev/cat/def по кандидатам,
  `source` из `DEFAULT_DOSAGES` только при совпадении `mg` (не смешивать `udca` 500 и `tudca` 1000), `rx` по всем
  кандидатам, `formatDefaultDose` по фактическому ключу default. Эффект: канонические варианты (`VIT_D3`,
  `VIT_B12_METHYL`, `PHOSPHATIDYLCHOLINE` и др.) получают реальные имя/источник/дозу; `pharma_enclomiphene` и
  `PHARMA_ENCLOMIPHENE` эквивалентны; обход 535 id — 0 аномалий.
- `src/data/evidence-dosage-db.ts` — явный `prescriptionOnly: true` у 6 Rx-записей: `telmisartan`, `nebivolol`,
  `hcg`, `anastrozole`, `cabergoline`, `tamoxifen` (подтверждение: `category: 'pharma'` в `SUPPORT_DOSING`,
  флаги PCT/insulin в `AAS_PROTOCOLS`, FDA-лейблы в `references`).
- `src/data/__tests__/support-medical-meta.test.ts` — +5 тестов (канонические алиасы, `clomi`↔`clomiphene`,
  `prescriptionOnly` в `EVIDENCE_DOSAGES`, исправленные `VIT_CARNITINE_*`/`VIT_CHROMIUM_*`/`VIT_MENAQ7` и
  `pharma_clomiphene`/`pharma_enclomiphene`, негативный тест ошибочных канонов + `ins_*`/Rx-id); всего 11 тестов.
- **По ревью (P2) дожато в этом же проходе:** явный Rx-статус по составу вместо подстроки —
  `alertIsRx(drugs)` в `pharma-interactions.engine.ts` (алерты с ИА/SERM/инсулином/антикоагулянтами/препаратами
  GH-оси/CYP3A4-коррекцией, а также кровопускание/флеботомия/каберголин/тамоксифен/спиронолактон получают Rx), все
  инструкции/предостережения классов — Rx; в `assistant.engine.ts` ответ HOMA-IR помечен `rx: false` (справочно);
  мягко согласованы диапазоны без новых чисел: PRL-контроль «каждые 2–4 нед», порог «PRL >20–25 нг/мл»,
  каберголин «0.25 мг 1–2р/нед», цель E2 «20–40 пг/мл»; убраны неподтверждённые проценты (SHBG 40–70%,
  ЛПВП до 70%); в `ped-class-matrix.ts` императивы «снизить/отменить» заменены на «обсудите с врачом…»,
  Rx-препараты в `conditional` обёрнуты в `mf(..., { rx: true })`.
- В отчёте честно перечислены расхождения, которые **не менялись** и требуют клинической выверки (единицы
  витамина E мг vs МЕ, разные режимы анастрозола, TUDCA/UDCA, магний, ХГЧ, NAC, инсулины без записи в реестрах,
  разброс min/max/opt между реестрами, 80 записей каталога с `dosage.mg <= 0`, 50 групп дублей `entry.id`,
  `enoxaparin` без противопоказаний, оставшиеся подозрительные маппинги `VIT_CHOLINE_* → vitamin_c`,
  `PHARMA_* → pharma`, ложный Rx для `igf1` из-за подстроки «инсулин», `pharma_enclomiphene → clomi` в
  `shared-constants.ts`).

## 3. Проверки

- `npx vitest run src/data/__tests__/pharma-layer-ped12.test.ts` → **35 passed** (37 после `/max`-добора, **43** после
  пересмотра 23.12.2026); `src/data` — **42 файла / 503 теста passed**; `src/engines/__tests__` + `support-plan`
  (56 файлов поддержки/фармы/рисков) → **1162 passed**; UI-набор (`src/data`, `support-plan`, `support-hub`,
  `SupportScreen_parts/__tests__`, `Calculator`, `RiskScreen_parts`, `risk-recommendations-fix`) → **194 файла /
  1627 тестов** (после фикса `fontSize: 8→10` в новом Rx-бейдже); `e2e/support-hub-smoke.mjs` → OK (vite preview,
  390×844, docScroll 390/390); `e2e/support-a11y-audit.mjs` → `ok: true`, 0 findings; `npm run type-check` → EXIT 0.
- `npx vitest run` по 16 связанным файлам (`pharma-catalog-audit`, `e2-one-scale`, `evidence-dosage-ul-refs`,
  `support-dose-source-debt`, `interactions-calculator`, `support-protocol-audit`, `support-dose-evidence`,
  `support-calc-e2e`, `support-calc-ped-e2e`, `support-phase-labs`, `ped-catalog-audit`, `mapper-female-aas`,
  `support-calc-audit`, `support-new-substances`, `support-dosing-ul-max`, `support-phase-e2e`) → **16 файлов /
  514 тестов passed**.
- Дополнительно 11 связанных файлов (`mech-map-coverage`, `pharma-fixes-verification`, `female-support-layer`,
  `pharma-calc-hub`, `sup-pharma-desc`, `pharma-course-add`, `support-calc-canon-init`, `arm-ped-context`,
  `coach-agenda-cart-ids`, `coach-assignments-card`, `bio-catalog-dedup`) → **11 файлов / 157 тестов passed**.
- После правок по ревью (29 тестов + `mech-map-coverage` + `pharma-fixes-verification` и 16 связанных) →
  **19 файлов / 588 тестов passed**; `npm run type-check` → **EXIT 0**.
- `npm run type-check` → **EXIT 0** (на момент третьего прохода). Финальный добор 23.12.2026: связанный набор
  6 файлов (`pharma-layer-ped12`, `interactions-calculator`, `pharma-fixes-verification`, `support-phase-labs`,
  `support-calc-ped-e2e`, `ped-catalog-audit`) → **288 тестов passed**; полный `npm run type-check` → единственная
  ошибка в постороннем файле `src/ui/screens/TrainingScreen_parts/TempoTab.tsx:886` (коммит `1a2416355`,
  `explosive` в `TempoPayload`) — в файлах PED-12/фарм-слоя ошибок нет.
- `repo_pharma`-совместимость: в 12 файлах `pharma-db/*.ts` — 51 строка записей (включая `t3`/`t4` с
  2-символьными id); парсер `repo-knowledge` видит **49** записей (его regex требует id ≥3 символов) — все снова в
  одной строке на запись (`id`+`name` на строке); `trena` имеет имя `Туринабол (Turinabol, …)`. В текущем процессе
  плагина кэш может быть старым до перезапуска сервера — после перезагрузки `repo_pharma("turinabol")` находит
  `trena` (проверено симуляцией парсера: 49 записей, hit `trena`).
- **Финальный проход 23.12.2026 (вторая часть пересмотра + клиническая вычитка реестров):**
  - `npm run type-check` → **EXIT 0**.
  - `npx vitest run src/data` → **42 файла / 509 тестов passed** (`pharma-layer-ped12.test.ts` — 44,
    `support-medical-meta.test.ts` — 11, `medical-protocol-meta.test.ts` — 5).
  - Связанный набор 6 файлов (`pharma-layer-ped12`, `medical-protocol-meta`, `interactions-calculator`,
    `support-phase-labs`, `pharma-fixes-verification`, `arm-ped-safety`) → **197 тестов passed**.
  - Целевой набор поддержки/фармы/интеракций/support-plan/UI (`src/engines/__tests__/support*`,
    `src/engines/__tests__/pharma*`, `src/engines/__tests__/interactions*`, `src/engines/support-plan`,
    `src/ui/screens/SupportScreen_parts/__tests__`, `src/ui/screens/Calculator`, `src/ui/screens/RiskScreen_parts`)
    → **141 файл / 1011 тестов passed**; 1 файл (`SupportScreen_parts/__tests__/hub-dose-point.test.tsx`, 3 теста)
    падает из-за постороннего незакоммиченного WIP в `src/ui/components/PopupXxx.tsx` (`createPortal` в
    `document.body` — опции попапа вне `container` теста); к файлам этого прохода отношения не имеет, в коммит не
    включается (см. `docs/SUPPORT-DOSES-CLINICAL-REVIEW-2026-12-23.md` §7).
  - `node e2e/support-hub-smoke.mjs` → **OK** (vite preview, 390×844, docScroll 390/390);
    `node e2e/support-a11y-audit.mjs` → **`ok: true`, 0 findings**.
  - `npm run verify:apk-design` → OK; `npm run verify:apk-ci` → OK на момент прогона; `git diff --check` → 0.
    (Позже незакоммиченный WIP других сессий в `src/ui/screens/TrainingScreen_parts/CardioConstructor.tsx:1456`
    даёт `TAP<44` — файл вне этого change set и в коммит не входит.)
  - Prettier: все изменённые файлы clean, кроме `support-meta.ts` (не Prettier-clean уже на HEAD; diff — 10 строк).

## 4. Остаточные ограничения (честно)

- **t½ эфиров** (`336/384/72/96/… ч`) остаются в `pk.halfLifeHours` как внутренние справочные ориентиры: не
  верифицированы по первичным PK-источникам (живые источники недоступны) и **не используются планировщиком**;
  в `pharma-database.ts` добавлен комментарий, в описаниях класса убраны утверждения о точных T½ (включая
  `dht_inject`: «T½~2/4.5/14 сут» и частота инъекций заменены на справочную пометку).
- **Что осталось в фарм-данных (не советы планировщика):** структурные справочные дозировки приложения
  (`support-dosing.ts`, `evidence-dosage-db.ts`, `aas-support-protocols.ts` `dose`-строки и
  `support-category-data.ts` `dosageRange`) сохранены как реестры доз с существующими тестами; планировщик их не
  использует и ПЭД не дозирует. В `drug-interactions.ts` остались общие интервалы мониторинга для лекарственных
  пар вне AAS/ПКТ (варфарин/МНО, K⁺/АД, тиазиды) — это стандартные напоминания о мониторинге, не схемы ПКТ/ААС.
  Кодовые пороги-триггеры (`doseValue > 500`, `totalDose > 1000` и т.п.) сохранены намеренно как условия
  срабатывания алертов. После второй части пересмотра 23.12.2026 дозовые/схемные ориентиры в
  `pharma-interactions.engine.ts`/`assistant.engine.ts`/`ped-class-matrix.ts` присутствуют в медицинском
  обрамлении (`appendMedicalFrame`/`mf`: показание, статус Rx/справочно, противопоказания, мониторинг,
  доказательность, источник, дисклеймер); `support-category-data.ts` (AAS/ПКТ в `PHARMA_DETAILS`) остаётся без
  неподтверждённых claims/T½/доз-режимов. Дозовые числа в реестрах поддержки при клинической вычитке не менялись;
  исправлены только id/алиасы/канонические карты/Rx-флаги (`docs/SUPPORT-DOSES-CLINICAL-REVIEW-2026-12-23.md` §4).
  Остаточные расхождения доз между реестрами и спорные места (витамин E мг vs МЕ, анастрозол, TUDCA/UDCA, магний,
  ХГЧ, NAC, инсулины и др.) честно перечислены там же (§3, §5) как «требует клинической проверки».
- **Пересмотр политики 23.12.2026 (пользователь):** дозы/схемы НЕ удаляются — они восстановлены в
  `RECOMMENDATIONS_DB` (46 текстов дословно) и сопровождаются медицинским обрамлением; протоколы поддержки и
  калькулятор получили единый медицинский слой (§2.10) при сохранении всех доз/схем/расчётов. Там, где в реестрах
  нет противопоказаний/мониторинга/источника, интерфейс честно пишет «нет данных в реестре приложения» /
  «индивидуально, определяет врач» / «источник не указан» — без выдуманных фактов (живые PubMed/DailyMed из среды
  недоступны: DNS, см. ниже). Вторая часть пересмотра 23.12.2026 вернула дозовые/схемные ориентиры и в
  `pharma-interactions.engine.ts`, `assistant.engine.ts`, `ped-class-matrix.ts` — в медицинском обрамлении
  (`appendMedicalFrame`/`mf`); опровергнутые PED-12 утверждения (суставы/коллаген, точные T½, «снизить дозу на 50%»
  как самоинструкция, EC50-числа) не возвращались. Легаси-дозы в прочих фарм-экранах (`FertilityPCTScreen`,
  `recommendation-engine`, `system-mechanisms`, `support-stacks-*`) не правились — отдельная фарм-волна
  `aas-medicine`. В `drug-interactions.ts` остаются общие интервалы мониторинга для лекарственных пар вне AAS/ПКТ
  (варфарин/МНО, K⁺/АД, тиазиды).
- **Живой PubMed/DailyMed** 22.12.2026 недоступен (DNS) — верификация опирается на уже проверенный список §8
  (`TA-PLANNER-PED-LAYER-2026-12-21.md`, проверено 21.12.2026).
- Уровень `C` у ПКТ-препаратов в `support-dosing.ts` относится к применению по ПКТ/контролю E2/пролактина;
  одобренные показания (гиперпролактинемия, гипогонадизм, фертильность) описаны в `notes`/`source`.
