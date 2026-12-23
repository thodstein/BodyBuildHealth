# Клинический/внутренний аудит доз в реестрах поддержки (2026-12-23)

Статус: аудит + минимальные внутренние исправления (без изменения дозовых чисел и без новых медицинских фактов/источников).
Область: `SUPPORT_DOSING` (`src/data/support-dosing.ts`), `EVIDENCE_DOSAGES` (`src/data/evidence-dosage-db.ts`),
`AAS_PROTOCOLS` (`src/data/aas-support-protocols.ts`), `DEFAULT_DOSAGES` и `CANONICAL_ID_MAP` (`src/data/support-meta.ts`),
`SUPPORT_CATALOG_DATA` (`src/data/support-catalog-data.ts` + инициализация `support-catalog-init.ts`),
`getSupportMedicalMeta` (`src/data/support-medical-meta.ts`).

## 1. Метод и ограничения

- **Живые PubMed / DailyMed / Crossref недоступны (DNS)**. Внешняя проверка доз не выполнялась. Использованы только:
  - существующие реестры/тесты приложения (что приложение уже утверждает);
  - §8 `docs/TA-PLANNER-PED-LAYER-2026-12-21.md` (существующие проверенные источники, без добавления новых).
- **Никакие новые числа, дозы, PMID, DOI или URL не добавлялись.** Порог/доза/срок не считаются «подтверждёнными» только потому, что записаны в реестре; спорные места помечены «требует клинической проверки».
- **Программный аудит** выполнен временным скриптом вне репозитория: `%TEMP%\opencode\audit-support-doses-v3.ts` (запуск `npx tsx <скрипт>` из корня репо). Методика:
  1. импорт всех шести модулей через tsx (каталог — после `support-catalog-init`);
  2. сопоставление id по `canonId` (`SUB_ALIAS`) и `resolveCanonicalId` (`CANONICAL_ID_MAP`, с учётом регистра);
  3. сравнение `min/max/opt/unit/timing/frequency` и единиц (`мг/mg`, `мкг/mcg`, `МЕ/IU/Ед`, `млрд КОЕ/billion_CFU`);
  4. масштаб каталога: `dosage.mg` — мг-шкала, кроме `hcg` (МЕ) и `probiotics` (млрд КОЕ), как задокументировано в `src/data/dose-units.ts:20-24`;
  5. прогон `getSupportMedicalMeta` по объединению id всех реестров (535 id), подсчёт fallback-полей и аномалий (`source none` при наличии refs, Rx при category `pharma` и т.п.);
  6. отдельный проход по 2098 ключам `CANONICAL_ID_MAP` (сколько вариантов получают реальные данные канона, а не голый id).
- **Ограничения интерпретации:** в `SUPPORT_DOSING.doseRange` не везде однозначно, суточный это диапазон или разовая доза при указанной частоте (например `tudca` 250-500 мг `bid`). Это отмечено как семантическая неоднозначность, а не «исправлено» догадкой. Каталог содержит алиас-дубли и per-dose значения; расхождение `catalog.dosage.mg` с `DEFAULT_DOSAGES` не всегда ошибка (может быть разовая доза/другая форма), поэтому не менялось.

## 2. Сводка (после минимальных исправлений)

| Реестр | Записей | Источники / references | Rx | Ключевые наблюдения |
|---|---:|---|---|---|
| `SUPPORT_DOSING` | 91 | `EVIDENCE_DOSAGES.references` — 26; `DEFAULT_DOSAGES.refs` — 2; `protocolRefs` — 91/91; `getSupportMedicalMeta.source = NONE` — 62/91 | 31 запись `category: 'pharma'`; явных `prescriptionOnly: true` — **0** (Rx выводится из категории) | `evidenceLevel`: A 28 / B 35 / C 28; meta `doseText` — 47/91; `contraindications` fallback — 5/91; `monitoring` fallback — 13/91 |
| `EVIDENCE_DOSAGES` | 37 | `references` — 37/37; `contraindications` — 37/37; `notes` — 37/37 | явный `prescriptionOnly: true` — **6** (`telmisartan`, `nebivolol`, `hcg`, `anastrozole`, `cabergoline`, `tamoxifen`; до аудита — 0) | единицы: мг 29, мкг 4, МЕ 3, млрд КОЕ 1; meta source NONE — 0/37; evidenceLevel отсутствует как поле → meta `evidence = "нет данных"` у 11 EVIDENCE-only id |
| `AAS_PROTOCOLS` | 6 протоколов, 12 веществ | `source` непустой — 6/6; `monitoring` — 6/6 | `prescriptionOnly: true` — 3 (`pct-serm`, `pct-hcg-bridge`, `insulin-management`) | не резолвятся ни в один реестр/каталог только `insulin_rapid`, `insulin_long`; `silymarin` → алиас `milk_thistle`; `bergamot` есть только в `DEFAULT_DOSAGES`/каталоге |
| `DEFAULT_DOSAGES` (`support-meta.ts`) | 78 | собственные `refs` — 18/78; без собственных refs — 60; после fallback-теста долг без источника — 4 (`p5p`, `agmatine`, `tmg`, `dandelion`) | — | единицы: мг 70, мкг 5, МЕ 2, млрд КОЕ 1; meta source NONE — 22/78; meta `doseText` — 78/78 |
| `SUPPORT_CATALOG_DATA` | 250 литеральных ключей + 146 алиасов = **396** в `support-catalog-data.ts`; после init (`support-catalog-supplement` + extras) — **523** | поле `references` отсутствует у всех; meta находит источник у 89/523 (source NONE — 434) | `category` содержит `pharma` — 181; meta `rx=true` — 184 (181 pharma + `aspirin`, `igf1`, `udca`) | уникальных `entry.id` — 469; 50 групп дублей `entry.id`; `monitoring` 494/523, `contraindications` 504/523; `dosage.mg <= 0` — 80; `key != entry.id` — 54; meta `doseText` — 117/523 |
| `CANONICAL_ID_MAP` | 2098 | — | — | исправлено 10 ошибочных маппингов (см. §4); остаются подозрительные маппинги (см. §3.4); 203 ключа ведут в общую «корзину» `pharma` |

**Сводка коллизий (на момент аудита):**
- `EVIDENCE_DOSAGES` ↔ `SUPPORT_DOSING`/`DEFAULT_DOSAGES`/каталог: **24 id** с расхождениями доз/единиц/opt (таблица 3.1).
- `DEFAULT_DOSAGES` ↔ `SUPPORT_DOSING`/каталог: **28 id** с расхождениями (таблица 3.2); из них 3 — прямое противоречие единиц/диапазона (`tudca`, `iron_bisglycinate`, `potassium`) + `vitamin_e` (единицы), остальные — в основном `catalog.dosage.mg` vs default.
- `AAS_PROTOCOLS`: **12/12** веществ разобраны (таблица 3.3); 2 не имеют записи в реестрах (`insulin_rapid`, `insulin_long`).
- `SUPPORT_CATALOG_DATA`: **50** групп дублей `entry.id` в базовом файле (49 — одинаковые содержательные дубли-алиасы, 1 — разнородная группа `id: 'pharma'`: `antidiabetic_drugs`/`thyroid_drugs`/`nsaid_drugs` + заглушка `pharma`); **80** записей с `dosage.mg <= 0`; **20** pharma-записей без мониторинга, **1** без противопоказаний (`enoxaparin`).
- `CANONICAL_ID_MAP`: исправлено **10** очевидных ошибок; **15+** подозрительных маппингов остаются (в т.ч. 4 `VIT_CHOLINE_* → vitamin_c`), **203** ключа → `pharma`.
- `getSupportMedicalMeta`: после исправлений аномалий при обходе 535 id — **0**; канонические варианты: **1079/2098** получают реальные данные (до исправлений — 2/2098, остальные 2096 возвращали id как имя).

## 3. Таблица найденных расхождений

### 3.1. `EVIDENCE_DOSAGES` vs `SUPPORT_DOSING` / `DEFAULT_DOSAGES` / каталог

Вердикт по всем строкам: **требует клинической проверки** (числа не менялись). Ссылки: `SD` = `src/data/support-dosing.ts:<line>`, `EV` = `src/data/evidence-dosage-db.ts:<line>`, `DEF` = `src/data/support-meta.ts:<line>`, каталог — ключ/значение `dosage.mg` (алиасы каталога создаются в `support-catalog-data.ts:12396` и `support-catalog-supplement.ts`).

| id | SUPPORT_DOSING (min-max unit, freq) | EVIDENCE_DOSAGES (min-opt-max unit) | DEFAULT | Каталог (mg) | Расхождение / file:line |
|---|---|---|---|---|---|
| `nac` | 600-1800 mg, `bid` (SD:368) | 600-1200-2400 мг (EV:47) | 1200 мг (DEF:3120) | `nac` 600 | SD max 1800 < EV max 2400; каталог 600 vs EV opt 1200 |
| `tudca` | 250-500 mg, `bid_with_food` (SD:381) | 500-1000-1500 мг (EV:64) | 1000 мг (DEF:3128) | `tudca` 500 | SD 250-500 ниже EV 500-1500; DEF 1000 вне SD-диапазона (возможна per-dose семантика); каталог 500 vs EV opt 1000 |
| `milk_thistle` | 300-600 mg, `bid` (SD:406) | 280-600-1200 мг (EV:81) | 600 мг (DEF:3106) | `milk_thistle` 600 | SD min 300 vs EV 280; SD max 600 vs EV max 1200 |
| `omega3` | 1000-6000 mg, `daily` (SD:178) | 2000-4000-6000 мг (EV:97) | 3000 мг (DEF:3122) | `omega3` 2000 | SD min 1000 vs EV 2000; DEF 3000 vs EV opt 4000; каталог 2000 vs EV opt 4000 |
| `vitamin_d3` | 2000-10000 IU, `daily` (SD:906) | 2000-4000-10000 МЕ (EV:119) | 2000 МЕ (DEF:3135) | `vitamin_d3` 0.05 мг = 2000 МЕ | DEF 2000 vs EV opt 4000 (базовая доза плана vs opt); дозы не менялись |
| `magnesium` | 200-800 mg, `daily` (SD:876) | 200-400-600 мг (EV:139) | 200 мг (DEF:3119) | `magnesium` 400 | SD max 800 vs EV max 600; DEF 200 vs EV opt 400; EV notes предупреждает о UL 350 добавок |
| `coq10` | 100-300 mg, `daily_with_food` (SD:996) | 100-200-400 мг (EV:169) | 200 мг (DEF:3112) | `coq10` 200 | SD max 300 vs EV max 400 (AAS-протокол тоже 200-400) |
| `ashwagandha` | 300-600 mg, `evening` (SD:1041) | 300-600-1200 мг (EV:182) | 600 мг (DEF:3107) | `ashwagandha` 600 | SD max 600 vs EV max 1200 |
| `nebivolol` | 2.5-20 mg, `daily` (SD:48) | 2.5-5-10 мг (EV:214) | 5 мг (DEF:3121) | `nebivolol` 5 | SD max 20 vs EV max 10 (FDA Bystolic в EV: 5 мг, титрация) |
| `berberine` | 500-1500 mg, `bid_before_meals` (SD:801) | 500-1000-1500 мг (EV:230) | 500 мг (DEF:3114) | `berberine` 500 | DEF/каталог 500 vs EV opt 1000 (2-3×/д vs 2×/д) |
| `alpha_lipoic` | 300-600 mg, `bid` (SD:833) | 300-600-1200 мг (EV:254) | 600 мг (DEF:3113) | `alpha_lipoic` 300 | SD max 600 vs EV max 1200; каталог 300 vs EV opt 600 |
| `taurine` | 2000-5000 mg, `tid` (SD:850) | 1000-2000-4000 мг (EV:282) | 2000 мг (DEF:3108) | `taurine` 2000 | SD min 2000 vs EV 1000; SD max 5000 vs EV max 4000 |
| `folate` | 400-800 mcg, `daily` (SD:1367) | 400-800-5000 мкг (EV:294) | 800 мкг (DEF:3108) | `folate` 0.8 мг = 800 мкг | SD max 800 vs EV max 5000 (EV оговаривает 5000 только курсом/по назначению) |
| `vitamin_c` | 500-2000 mg, `bid` (SD:932) | 500-1000-3000 мг (EV:324) | 1000 мг (DEF:3111) | `vitamin_c` 1000 | SD max 2000 vs EV max 3000 (UL 2000 в EV notes) |
| `vitamin_e` | 200-400 IU, `daily_with_fat` (SD:945) | 200-400-800 **МЕ** (EV:338) | 200 **мг** (DEF:3110) | `vitamin_e` 200 | **единицы**: DEF 200 мг α-токоферола ≠ 200 МЕ; SD max 400 vs EV max 800; требует клинической проверки |
| `selenium` | 100-200 mcg, `daily` (SD:1028) | 100-200-400 мкг (EV:355) | 200 мкг (DEF:3110) | `selenium` 0.2 мг = 200 мкг | SD max 200 vs EV max 400 (EV notes: UL 255, max выше UL только по назначению) |
| `saw_palmetto` | — (нет в SD) | 320-640-960 мг (EV:384) | 640 мг (DEF:3106) | `saw_palmetto` 320 | каталог 320 vs EV opt 640/DEF 640 |
| `chondroitin` | — (нет в SD) | 800-1200-1600 мг (EV:413) | 1200 мг (DEF:3137) | `chondroitin` 800 | каталог 800 vs EV opt 1200 |
| `msm` | — (нет в SD) | 1000-2000-4000 мг (EV:439) | 2000 мг (DEF:3138) | `msm` 1500 | каталог 1500 vs EV opt 2000 |
| `anastrozole` | 0.25-0.5 mg, `weekly_to_biweekly` (SD:195) | 0.5-1-2 мг, `1x/д` (EV:471) | 0.5 мг (DEF:3170) | `anastrozole` 0.5 | **разные режимы**: SD 0.25-0.5 мг/нед-2нед vs EV 0.5-2 мг/сут (онко-лейбл); EV notes прямо предупреждает не подавлять E2; требует клинической проверки |
| `cabergoline` | 0.25-1 mg, `2x_weekly` (SD:340) | 0.25-0.5-1 мг (EV:488) | 0.25 мг (DEF:3171) | `cabergoline` 0.5 | DEF 0.25 vs EV opt 0.5; каталог 0.5 vs DEF 0.25 |
| `vitamin_k2` | 100-200 mcg, `daily` (SD:919) | 100-200-360 мкг (EV:523) | 200 мкг (DEF:3139) | `vitamin_k2` 0.2 мг = 200 мкг | SD max 200 vs EV max 360 |
| `copper` | 1-2 mg, `daily` (SD:1060) | 1-2-3 мг (EV:538) | 2 мг (DEF:3138) | `copper` 2 | SD max 2 vs EV max 3 |
| `astragalus` | 500-1500 mg, `bid` (SD:492) | 500-1000-2000 мг (EV:579) | 500 мг (DEF:3172) | `astragalus` 500 | SD max 1500 vs EV max 2000; DEF/каталог 500 vs EV opt 1000 |

Единичные синонимы единиц не являются ошибкой: `SUPPORT_DOSING.hcg` `IU` = `EVIDENCE_DOSAGES.hcg` `МЕ`; `probiotics` `billion_CFU` = `млрд КОЕ` (в таблицу расхождений не включено).

### 3.2. `DEFAULT_DOSAGES` vs `SUPPORT_DOSING` / каталог

Вердикт: **требует клинической проверки** (либо уточнения семантики per-dose/суточная в каталоге); числа не менялись. Ссылки: `DEF` — `src/data/support-meta.ts:<line>`, каталог — ключ/значение.

| id | DEFAULT | SUPPORT_DOSING | Каталог (mg) | Расхождение / file:line |
|---|---|---|---|---|
| `tudca` | 1000 мг (DEF:3128) | 250-500 mg `bid_with_food` (SD:381) | `tudca` 500 | **DEF 1000 вне SD 250-500**; каталог 500 vs DEF 1000; EV opt 1000 |
| `iron_bisglycinate` | 30 мг (DEF:3157) | 40-100 mg `daily_or_every_other_day` (SD:738) | нет | **DEF 30 ниже SD min 40** (при этом входит в EV `iron` 15-65 opt 18) |
| `potassium` | 200 мг (DEF:3183) | 400-2000 mg `daily` (SD:863) | `potassium` 300 | **DEF 200 ниже SD min 400**; каталог 300 vs DEF 200 |
| `vitamin_e` | 200 мг (DEF:3110) | 200-400 **IU** (SD:945) | `vitamin_e` 200 | **единицы**: мг α-токоферола vs IU; EV использует МЕ |
| `vitamin_b_complex` | 50 мг (DEF:3155) | 1-1 `capsule` (SD:~1126) | `vitamin_b_complex`? | разные единицы (мг состава vs капсула) — не сравнимо напрямую |
| `b_complex` | 50 мг (DEF:3156) | 1-1 `capsule` (SD:1126) | нет | то же (легаси-дубль `b_complex`/`vitamin_b_complex`) |
| `saw_palmetto` | 640 мг (DEF:3106) | нет | `saw_palmetto` 320 | каталог 320 vs DEF 640 |
| `vitamin_b6` | 25 мг (DEF:3130) | 10-25 mg (SD:1380) | `vitamin_b6` 50 | каталог 50 vs DEF/SD max 25 (UL добавок 12; SD warning) |
| `alpha_lipoic` | 600 мг (DEF:3113) | 300-600 mg (SD:833) | 300 | каталог 300 vs DEF 600 |
| `magnesium` | 200 мг (DEF:3119) | 200-800 mg (SD:876) | 400 | каталог 400 vs DEF 200 |
| `nac` | 1200 мг (DEF:3120) | 600-1800 mg (SD:368) | 600 | каталог 600 vs DEF 1200 |
| `omega3` | 3000 мг (DEF:3122) | 1000-6000 mg (SD:178) | 2000 | каталог 2000 vs DEF 3000 |
| `udca` | 500 мг (DEF:3124) | (канон `tudca`, SD:381) | `udca` 1000 | каталог 1000 vs DEF 500; алиас `udca` не имеет отдельной записи в SD |
| `inositol` | 3000 мг (DEF:3142) | 2000-4000 mg (SD:1354) | 2000 | каталог 2000 vs DEF 3000 |
| `p5p` | 25 мг (DEF:3145) | нет | 50 | каталог 50 vs DEF 25 |
| `garlic` | 1200 мг (DEF:3152) | 600-1200 mg (SD:625) | 1000 | каталог 1000 vs DEF 1200 |
| `lecithin` | 1200 мг (DEF:3154) | нет (канон `phosphatidylcholine`, SD:447) | 2400 | каталог 2400 vs DEF 1200; `canonId` сводит phosphatidylcholine→lecithin |
| `chondroitin` | 1200 мг (DEF:3137) | нет | 800 | каталог 800 vs DEF 1200 |
| `msm` | 2000 мг (DEF:3138) | нет | 1500 | каталог 1500 vs DEF 2000 |
| `vitex` | 30 мг (DEF:3141) | 20-40 mg (SD:1341) | 0 (форма: 160 мг 4:1) | каталог `dosage.mg = 0` при форме 160 мг 4:1; требует проверки |
| `pycnogenol` | 150 мг (DEF:3161) | 100-200 mg (SD:651) | 100 | каталог 100 vs DEF 150 |
| `bergamot` | 500 мг (DEF:3163) | нет | 1000 | каталог 1000 vs DEF 500 (в DEFAULT timing `2x/д` может подразумевать 1000/сут) |
| `astaxanthin` | 4 мг (DEF:3164) | 4-12 mg (SD:1406) | 12 | каталог 12 vs DEF 4 (SD max 12) |
| `serrapeptase` | 10 мг (DEF:3167) | 10-20 mg (SD:550) | 20 | каталог 20 vs DEF 10 |
| `bromelain` | 500 мг (DEF:3169) | 500-1000 mg (SD:599) | 1000 | каталог 1000 vs DEF 500 |
| `cabergoline` | 0.25 мг (DEF:3171) | 0.25-1 mg (SD:340) | 0.5 | каталог 0.5 vs DEF 0.25 |
| `cordyceps` | 1000 мг (DEF:3173) | 500-2000 mg (SD:505) | 500 | каталог 500 vs DEF 1000 |
| `spironolactone` | 25 мг (DEF:3177) | нет (catalog pharma) | 50 | каталог 50 vs DEF 25 |
| `melatonin` | 1 мг (DEF:3180) | 0.5-3 mg? (SD:1099) | 3 | каталог 3 vs DEF 1 (SD диапазон — см. SD:1099) |
| `calcium` | 1000 мг (DEF:3181) | 500-2000 mg? (SD:893) | 500 | каталог 500 vs DEF 1000 |
| `potassium` | 200 мг (DEF:3183) | 400-2000 mg (SD:863) | 300 | см. выше (повтор строки из-за двух расхождений) |

*Примечание: строки `vitamin_b_complex`/`b_complex` и `potassium`/`tudca` пересекаются с таблицей выше; числа взяты из реестров без изменений.*

### 3.3. `AAS_PROTOCOLS` vs реестры

| Протокол | Вещество (id) | Доза в протоколе | Реестры | Вердикт |
|---|---|---|---|---|
| `liver-hepatoprotection` | `nac` | 1200-2400 мг/сут, 2×/д | SD 600-1800 mg `bid`; EV 600-1200-2400 мг; DEF 1200 мг | max протокола 2400 = EV max, но выше SD max 1800; требует выверки |
| `liver-hepatoprotection` | `tudca` | 250-500 мг/сут, 2-3×/д | SD 250-500 mg `bid_with_food`; EV 500-1000-1500 мг; DEF 1000 мг | единицы/сутки неоднозначны (SD per-dose vs сутки); требует выверки |
| `liver-hepatoprotection` | `silymarin` | 280-560 мг/сут, 2×/д | `canonId`→`milk_thistle`; SD 300-600 mg `bid`; EV 280-600-1200 мг; DEF 600 мг | имя-алиас резолвится; диапазон протокола ниже SD/EV; требует выверки |
| `cardio-protection` | `omega3` | 2-4 г/сут, с едой | SD 1000-6000 mg `daily`; EV 2000-4000-6000 мг; DEF 3000 мг | SD min 1000 противоречит EV min 2000/протоколу; требует выверки |
| `cardio-protection` | `coq10` | 200-400 мг/сут, утром | SD 100-300 mg; EV 100-200-400 мг; DEF 200 мг | max протокола 400 > SD max 300; требует выверки |
| `cardio-protection` | `magnesium` | 400-600 мг/сут, вечером | SD 200-800 mg; EV 200-400-600 мг; DEF 200 мг; каталог 400 | DEF 200 vs протокол 400-600; EV notes: >350 добавок выше UL; требует выверки |
| `cardio-protection` | `bergamot` | 500-1000 мг/сут, с едой | только DEF 500 мг `2x/д`; каталог 1000; SD/EV отсутствуют | нет записи в SD/EV; требует добавления/выверки (не менялось) |
| `pct-serm` | `clomi` | 25-50 мг/сут, ежедневно | канон → `clomiphene` SD 25-100 mg `daily`; EV отсутствует; каталог `PHARMA_CLOMIPHENE` 50 | SD max 100 > протокол 50; EV нет; `getDosingRecord('clomi')` исправлен (см. §4) |
| `pct-serm` | `tamoxifen` | 10-20 мг/сут, ежедневно | SD 10-40 mg; EV 10-20-40 мг; DEF 20 мг | диапазон протокола = нижняя часть SD/EV (opt 20); согласуется, но дозу не меняли |
| `pct-hcg-bridge` | `hcg` | 500-1500 МЕ 2-3×/нед, п/к | SD 250-1000 IU `2-3x_weekly`; EV 250-500-1000 МЕ; DEF 500 МЕ 2×/нед | max протокола 1500 > SD/EV max 1000; требует клинической проверки |
| `insulin-management` | `insulin_rapid` | по углеводам (1:10-1:15), перед едой | нет ни в SD, ни в EV, ни в DEF, ни в каталоге | нет записи в реестрах; требует выверки/регистрации |
| `insulin-management` | `insulin_long` | 0.2-0.4 ЕД/кг/сут, 1-2×/д | нет ни в SD, ни в EV, ни в DEF, ни в каталоге | нет записи в реестрах; требует выверки/регистрации |

### 3.4. Структурные, источниковые, Rx и канонические расхождения

- **Исправленные канонические ошибки `CANONICAL_ID_MAP`** (см. §4): `VIT_B12_CYANO/METHYL/ADENO/HYDROXO/COMPLEX → vitamin_b1` → `vitamin_b12`; `VIT_CARNITINE_LC/ALCAR → vitamin_c` → `l_carnitine`; `VIT_CHROMIUM_PIC/NIC → vitamin_c` → `chromium`; `VIT_MENAQ7 → vitamin_complex` → `vitamin_k2`. Подтверждение в существующих файлах: `src/core/constants.ts:383-388` (`VIT_B12_* → vitamin_b12`, `VIT_CARNITINE_LC → l_carnitine`), формы B12 в `support-catalog-data.ts:921-924`, `VIT_K2_MK7 → vitamin_k2` в `support-meta.ts:815`, `MIN_CHROMIUM_GTF → chromium` в `support-meta.ts` (см. grep), `AA_ACETYL_CARNITINE → l_carnitine` там же.
- **Остаются подозрительные маппинги (не менялись, требуют решения владельца карты):** `VIT_CHOLINE`, `VIT_CHOLINE_CDP`, `VIT_CHOLINE_ALPHA`, `VIT_CHOLINE_COMPLEX → vitamin_c` (`support-meta.ts:818-820,854`), `VIT_C_RALA → vitamin_c`, `VIT_B15_PANGAMATE → vitamin_b1`, `VIT_NADH → nmn`, `VIT_K1 → vitamin_k2`, `PEP_MITO_NADH → peptide_complex`, `MIN_SILICON_CHOLINE → silicon`; **203** ключа `PHARMA_*` → общая корзина `pharma` (в каталоге `pharma` — заглушка `id: 'pharma'`, `dosage.mg: 0`, `category: ['other']`); `PHARMA_BUSPIRONE`/`PHARMA_SPIRONOLACTONE_CARDIO` — примеры. Для этих известных ошибочных источников `getSupportMedicalMeta` больше НЕ использует канон как источник метаданных (`BAD_CANONICAL_SOURCES` в `support-medical-meta.ts`): возвращается id/fallback, а не чужой витамин C/NMN/K2 (сама карта не переписывалась).
- **`SUB_ALIAS` (`src/engines/support-plan/shared-constants.ts`, вне разрешённой области правок):** `pharma_clomiphene → clomi`, `pharma_enclomiphene → clomi`, `clomiphene → clomi`, тогда как ключ `SUPPORT_DOSING` — `clomiphene`. Из-за этого `getDosingRecord('clomi')` ранее был `undefined`; исправлено локальным алиасом в `support-dosing.ts` (см. §4). В shared-файле алиас `pharma_enclomiphene → clomi` остаётся неверным (энкломифен ≠ кломифен); нужен владелец shared-constants.
- **`SUPPORT_DOSING`:** 0 явных `prescriptionOnly: true` на 31 запись `category: 'pharma'` (Rx выводится корректно через `isPrescriptionSupportId`/meta); 62/91 записей не имеют внешнего источника в `EVIDENCE_DOSAGES`/`DEFAULT_DOSAGES.refs` (есть `protocolRefs` — внутренние имена протоколов, не внешние ссылки); 5 записей без противопоказаний (meta fallback «индивидуально, определяет врач») и 13 без мониторинга; 11 ключей `EVIDENCE_DOSAGES` отсутствуют в `SUPPORT_DOSING` (`curcumin,l_carnitine,vitamin_b12,saw_palmetto,glucosamine,chondroitin,collagen,msm,iron,egcg,piperine`), 31 ключ `DEFAULT_DOSAGES` отсутствует в SD (в т.ч. `vitamin_b12`, `l_carnitine`, `saw_palmetto`, `collagen`, `egcg`, `glucosamine`, `fiber`, `udca`, `p5p`, `bergamot`, `chromium`, `spironolactone`, `hydrochlorothiazide`, `indapamide` и др.); 8 ключей SD не имеют прямого ключа в каталоге (`red_yeast_rice,clomiphene,glycyrrhizic_acid,sam_e,ketosteril,sodium_bicarbonate,iron_bisglycinate,b_complex`) — часть закрывается алиасами каталога/каноном.
- **`EVIDENCE_DOSAGES`:** все 37 записей имеют `references`/`contraindications`/`notes`; поле `evidenceLevel` отсутствует (у 11 EVIDENCE-only id meta честно показывает «нет данных»); до аудита не было ни одного явного `prescriptionOnly: true` — добавлены 6 Rx-записей (§4).
- **`DEFAULT_DOSAGES`:** 60/78 без собственных `refs`; тест `support-dose-source-debt.test.ts` фиксирует 4 честных долга (`p5p`, `agmatine`, `tmg`, `dandelion`); ещё 22/78 получают `source = NONE` в `getSupportMedicalMeta` (в т.ч. `metformin`, `vitamin_b6`, `vitex`, `inositol`, `niacin`, `garlic`, `b_complex`/`vitamin_b_complex`, `iron_bisglycinate`, `pycnogenol`, `citrulline`, `serrapeptase`, `nattokinase`, `bromelain`, `cordyceps`, `melatonin`, `calcium`, `potassium`); источник не выдумывался.
- **`AAS_PROTOCOLS`:** 6/6 `source` непустые, 6/6 `monitoring`; 3 Rx-протокола помечены; 12 веществ — 10 резолвятся, 2 (`insulin_rapid`, `insulin_long`) отсутствуют во всех реестрах/каталоге.
- **`SUPPORT_CATALOG_DATA`:** 396 ключей в базовом файле (250 литеральных + 146 алиасов в `support-catalog-data.ts:12396`) и 523 после init; 50 групп дублей `entry.id` (включая 4 ключа с `entry.id === 'pharma'`: `antidiabetic_drugs`, `thyroid_drugs`, `nsaid_drugs`, `pharma`; в базовом файле — 3 ключа); 80 записей с `dosage.mg <= 0` (заглушки/условия/классы, напр. `endocannabinoid`, `daily_steps`, `no_smoking`, `levothyroxine_dup`, `ibuprofen` и др.); 20 pharma-записей без `monitoring`; 1 pharma-запись без `contraindications` — `enoxaparin` (`support-catalog-supplement.ts:1338`, `contraindications: []`); 54 ключа не равны `entry.id` (в основном uppercase/алиасные ключи `NAC`/`TUDCA`/`PHARMA_*`); каталог не хранит `references` (источник в meta — только из EVIDENCE/DEFAULT).
- **Rx-эвристики `support-medical-meta`:** у 3 не-pharma записей каталога meta даёт `rx=true`: `aspirin` (корректно по `SUPPORT_DOSING.category='pharma'`), `udca` (корректно по RX_TERMS «УДХК/Урсосан» в названии каталога), `igf1` (**ложное срабатывание** подстроки «инсулин» в «Инсулиноподобный фактор роста»; `cat.category = ['peptide','hormonal']`). `medical-protocol-meta.ts` вне области — требует решения владельца эвристики.

## 4. Что исправлено (и чем подтверждено)

**Дозовые числа, единицы доз и медицинские факты не менялись.** Все изменения — внутреннее согласование id/канонических карт/метаданных Rx/источников.

1. **`src/data/support-meta.ts:800-803, 827-828, 848, 863, 871-872`** — исправлены 10 ошибочных маппингов `CANONICAL_ID_MAP`:
   - было `VIT_B12_CYANO/METHYL/ADENO/HYDROXO/COMPLEX → vitamin_b1` → стало `vitamin_b12` (подтверждение: `src/core/constants.ts:383-386`, B12-формы в `support-catalog-data.ts:921-924`);
   - было `VIT_CARNITINE_LC/ALCAR → vitamin_c` → стало `l_carnitine` (подтверждение: `src/core/constants.ts:388`, `AA_ACETYL_CARNITINE → l_carnitine` в той же карте);
   - было `VIT_CHROMIUM_PIC/NIC → vitamin_c` → стало `chromium` (в той же карте `MIN_CHROMIUM_GTF → chromium`, есть каталог `chromium`);
   - было `VIT_MENAQ7 → vitamin_complex` → стало `vitamin_k2` (`VIT_K2_MK7 → vitamin_k2` в `support-meta.ts:815`, каталог `vitamin_k2`).
2. **`src/data/support-dosing.ts:1425-1444, 1492+`** — добавлен локальный `DOSING_KEY_ALIASES`: `clomi` и `pharma_clomiphene` → `clomiphene`, `pharma_enclomiphene` → `enclomiphene`; `getDosingRecord` использует его после `canonId`; `RX_SUPPORT_IDS` дополнен реальными Rx-id приложения `ins_short`, `ins_long`, `ins_aspart`, `ins_detemir`, `spironolactone`, `hydrochlorothiazide`, `indapamide`, `tadalafil` (ранее `isPrescriptionSupportId('ins_short')` был `false`).
   - Подтверждение: `AAS_PROTOCOLS` `pct-serm` использует id `clomi` (`aas-support-protocols.ts:53`), каталог — `PHARMA_CLOMIPHENE`/`pharma_enclomiphene`; `getDosingRecord('clomi')` был `undefined`, теперь возвращает `clomiphene`; `getSupportMedicalMeta('clomi')` получил `indication = pct, hpta_restoration, fertility`, `evidence = уровень C` (как у `clomiphene`) вместо «уточняется врачом/нет данных».
3. **`src/data/support-medical-meta.ts:16, 69-125, 140-144, 163-176`** — согласовано разрешение id:
   - кандидаты: исходный, `canonId`, и канон из `CANONICAL_ID_MAP` (`resolveCanonicalId`, кроме служебной корзины `pharma`); поиск rec/ev/cat/def идёт по кандидатам с сохранением приоритета исходного id;
   - **denylist известных ошибочных канонов** (`BAD_CANONICAL_SOURCES`: `VIT_CHOLINE*`, `VIT_NADH`, `VIT_B15_PANGAMATE`, `VIT_C_RALA`, `VIT_K1`, `PEP_MITO_NADH`, `MIN_SILICON_CHOLINE`) — для них канон не подставляется как источник метаданных: `getSupportMedicalMeta('VIT_CHOLINE')` возвращает fallback/id, а не «Витамин C»;
   - `source` из `DEFAULT_DOSAGES` теперь собирается по кандидатам с тем же `mg` (это дало `PHOSPHATIDYLCHOLINE` источник `Hirose 2018...` из канона `lecithin`; `udca` 500 не смешивается с `tudca` 1000);
   - `rx` проверяет `isPrescriptionSupportId` по всем кандидатам;
   - `formatDefaultDose` получает фактический ключ найденного default (`defKey`), чтобы алиасы витамина D/ B12 не подписывались неверной единицей.
   - Эффект: из 2098 ключей `CANONICAL_ID_MAP` реальные имя/источник/дозу теперь получают 1079 (до правки — 2; 2096 возвращали id как имя); `getSupportMedicalMeta` обход 535 id — 0 аномалий (было: `PHOSPHATIDYLCHOLINE` с refs, но `source=none`); `VIT_B12_METHYL` → «Витамин В12 (Кобаламин)», 1000 мкг, источник NIH ODS; `VIT_D3` → «Витамин D3», 2000 МЕ; `PHOSPHATIDYLCHOLINE` source NONE → refs; `pharma_enclomiphene` и `PHARMA_ENCLOMIPHENE` дают одинаковые метаданные (Энкломифен).
4. **`src/data/evidence-dosage-db.ts:212, 229, 470, 487, 505, 520`** — добавлен явный `prescriptionOnly: true` 6 Rx-записям: `telmisartan`, `nebivolol`, `hcg`, `anastrozole`, `cabergoline`, `tamoxifen`. Подтверждение: `category: 'pharma'` в `SUPPORT_DOSING` (`support-dosing.ts:34,48,195,259,316,340`), `prescriptionOnly: true` у `AAS_PROTOCOLS` PCT/insulin (`aas-support-protocols.ts:63,78,93`), FDA-лейблы в `references` этих записей. Ранее флагов в `EVIDENCE_DOSAGES` было 0.
5. **`src/data/__tests__/support-medical-meta.test.ts:112-160`** — добавлены 5 тестов (канонические варианты, `clomi`↔`clomiphene`, `prescriptionOnly` в `EVIDENCE_DOSAGES`, исправленные алиасы `VIT_CARNITINE_*`/`VIT_CHROMIUM_*`/`VIT_MENAQ7` и `pharma_clomiphene`/`pharma_enclomiphene`, негативный тест ошибочных канонов + `ins_*`/Rx-id); всего в файле 11 тестов.

**Проверки (фактические, 23.12.2026):** `npm run type-check` → **EXIT 0**; целевые vitest-сьюты — зелёные (см. §7); `npx prettier --check` — чистые все изменённые файлы, кроме `support-meta.ts` (легаси-файл не был Prettier-форматирован уже в HEAD: проверено на копии `git show HEAD:src/data/support-meta.ts`, предупреждение то же; поэтому diff минимальный — 10 строк, без форматирования остального файла); `git diff --check` → чисто.

## 5. Дозы/пункты, требующие клинической выверки (честно, без рекомендаций)

Ниже — то, что **не менялось** и должно быть проверено врачом/владельцем с доступом к источникам (PubMed/DailyMed/лейблам):

1. **Единицы витамина E:** `DEFAULT_DOSAGES.vitamin_e` 200 мг α-токоферола vs `SUPPORT_DOSING.vitamin_e` 200-400 IU vs `EVIDENCE_DOSAGES.vitamin_e` 200-400-800 МЕ (`support-meta.ts:3110`, `support-dosing.ts:945`, `evidence-dosage-db.ts:338`). Требует сведения единиц (мг vs МЕ) и решения по max 400 vs 800.
2. **Анастрозол:** `SUPPORT_DOSING` 0.25-0.5 мг `weekly_to_biweekly` vs `EVIDENCE_DOSAGES` 0.5-1-2 мг/сут (`support-dosing.ts:195`, `evidence-dosage-db.ts:471`). EV notes предупреждает о подавлении E2 и онко-дозе; режимы принципиально разные.
3. **TUDCA/UDCA:** `SUPPORT_DOSING.tudca` 250-500 мг `bid_with_food` vs `DEFAULT.tudca` 1000 мг vs `DEFAULT.udca` 500 мг vs `EVIDENCE` 500-1500 мг opt 1000 vs `AAS_PROTOCOLS` 250-500 мг/сут (`support-dosing.ts:381`, `support-meta.ts:3124,3128`, `evidence-dosage-db.ts:64`, `aas-support-protocols.ts:23`). Неясно, где per-dose, а где суточная сумма; менять без выверки нельзя.
4. **Магний:** `AAS_PROTOCOLS` 400-600 мг/сут vs `DEFAULT` 200 мг vs `SD` 200-800 vs `EV` 200-400-600; EV notes: >350 мг добавок выше UL (`support-dosing.ts:876`, `evidence-dosage-db.ts:139`, `support-meta.ts:3119`, `aas-support-protocols.ts:39`).
5. **ХГЧ:** `AAS_PROTOCOLS` 500-1500 МЕ 2-3×/нед vs SD/EV max 1000 МЕ (`support-dosing.ts:316`, `evidence-dosage-db.ts:453`, `aas-support-protocols.ts:71`).
6. **Инсулины (короткий/длинный):** дозы в `AAS_PROTOCOLS` (`insulin_rapid`, `insulin_long`) не имеют записи ни в одном реестре/каталоге (`aas-support-protocols.ts:87-88`); нужна клиническая выверка и/или регистрация.
7. **NAC:** `AAS_PROTOCOLS` max 2400 мг/сут vs `SUPPORT_DOSING` max 1800 мг (`aas-support-protocols.ts:22`, `support-dosing.ts:368`, `evidence-dosage-db.ts:47-59`).
8. **Омега-3 / CoQ10 / небиволол / таурин / фолат / витамин C / селен / витамин K2 / медь / астрагал / ашваганда / берберин / альфа-липоевая / магний / витамин D3 / каберголин:** расхождения min/max/opt между тремя реестрами из таблицы 3.1 (все строки — «требует клинической проверки»); отдельно: `EVIDENCE_DOSAGES.vitamin_d3` opt 4000 МЕ vs `DEFAULT` 2000 МЕ; `selenium` max 400 vs SD 200 (UL 255 в EV notes); `vitamin_c` max 3000 vs SD 2000 (UL 2000 в EV notes); `folate` max 5000 vs SD 800; `vitamin_k2` max 360 vs SD 200; `copper` max 3 vs SD 2; `berberine` opt 1000 vs DEF/каталог 500.
9. **AAS-протоколы:** `clomi` 25-50 мг/сут (SD `clomiphene` 25-100, EV отсутствует), `bergamot` 500-1000 мг/сут (SD/EV отсутствуют), `silymarin` 280-560 мг/сут vs `milk_thistle` (SD/EV), `tamoxifen` 10-20 vs SD/EV 10-40 (нижняя часть) — см. таблицу 3.3.
10. **DEFAULT vs SUPPORT_DOSING (вне каталога):** `iron_bisglycinate` 30 мг vs SD 40-100 мг; `potassium` 200 мг vs SD 400-2000 мг; `tudca` 1000 vs SD 250-500; все — таблица 3.2 (числа не менялись).
11. **Каталог:** 80 записей с `dosage.mg <= 0` (в т.ч. `vitex` при форме «160 мг 4:1», `estradiol`, `levothyroxine_dup`, `liothyronine_dup`, `cortisol`, классы препаратов), 50 групп дублей `entry.id`, `enoxaparin` без `contraindications` (`support-catalog-supplement.ts:1338`), расхождения `catalog.dosage.mg` vs `DEFAULT` (таблица 3.2; многие могут быть per-dose/алиас-дублями, но без выверки не менялись).
12. **Канонические карты/эвристики:** оставшиеся `VIT_CHOLINE_* → vitamin_c`, `VIT_NADH → nmn`, `VIT_B15_PANGAMATE → vitamin_b1`, `VIT_K1 → vitamin_k2`, 203 `PHARMA_* → pharma`, ложный Rx для `igf1` из-за подстроки «инсулин» в «Инсулиноподобный» (эвристика `isRxProtocolText`), `pharma_enclomiphene → clomi` в `shared-constants.ts` — сам исходный `CANONICAL_ID_MAP`/`RX_TERMS` не переписывался; для метаданных известные ошибочные каноны отключены denylist'ом (`BAD_CANONICAL_SOURCES`), `igf1`/`shared-constants.ts` требуют решения владельцев (файлы вне области).
13. **Источники:** 62/91 `SUPPORT_DOSING` и 22/78 `DEFAULT_DOSAGES` не имеют внешнего источника в `getSupportMedicalMeta`; каталог не хранит `references`; 4 записи `DEFAULT_DOSAGES` (`p5p`, `agmatine`, `tmg`, `dandelion`) — зафиксированный долг без источника. Новые ссылки не добавлялись.
14. **Тексты алертов/ассистента/матрицы (исторические ориентиры, не реестры доз):** в этой вычитке мягко согласованы диапазоны без новых чисел — PRL-контроль «каждые 2–4 нед», порог «PRL >20–25 нг/мл», каберголин «0.25 мг 1–2р/нед», цель E2 «20–40 пг/мл», убраны неподтверждённые проценты (SHBG 40–70%, ЛПВП до 70%), императивы «снизить/отменить» заменены на «обсудите с врачом…». Остаются исторические различия, требующие клинической унификации врачом: в `ped-class-matrix.ts` — `PRL >25` (lab-gated) и контроль PRL/E2 каждые 4 нед; в `assistant.engine.ts` — два варианта ПКТ (кломифен 50→25 мг/день 4 нед vs 2 нед + 2 нед; HCG 3/1 на ПКТ vs до ПКТ; контроль через 6 нед vs 3–4 нед) и УДХК 10–15 мг/кг/сут (в пределах источника 8–15, но warning реестра 13–15). Новых чисел не вводилось, числа не переписывались.

## 6. Воспроизводимость

- Временный скрипт: `%TEMP%\opencode\audit-support-doses-v3.ts` (вне репозитория; не коммитится). Запуск из корня: `npx tsx "%TEMP%\opencode\audit-support-doses-v3.ts"`.
- Скрипт: `catalog-base.json` (список ключей базового каталога) создаётся отдельным прогоном `%TEMP%\opencode\catalog-base-check.ts`; итог складывается в `%TEMP%\opencode\support-audit-final.json`.
- Ручная проверка представителей: `npx tsx -e "..."` для `clomi`, `VIT_B12_METHYL`, `VIT_D3`, `PHOSPHATIDYLCHOLINE`, `hcg/anastrozole/...` (см. §4).
- Тесты: список и результат — §7.

## 7. Проверки (фактические, 23.12.2026)

- `npm run type-check` → **EXIT 0** (`node --max-old-space-size=4096 ./node_modules/typescript/bin/tsc --noEmit`).
- `npx vitest run src/data` → **42 файла / 509 тестов passed** (`pharma-layer-ped12.test.ts` — 44,
  `support-medical-meta.test.ts` — 11 тестов, из них 5 новых: канонические алиасы `VIT_B12_METHYL`/`VIT_D3`/
  `PHOSPHATIDYLCHOLINE`, `clomi`↔`clomiphene`, `prescriptionOnly` в `EVIDENCE_DOSAGES`, исправленные
  `VIT_CARNITINE_*`/`VIT_CHROMIUM_*`/`VIT_MENAQ7` и `pharma_clomiphene`/`pharma_enclomiphene`, негативный тест
  ошибочных канонов и `ins_*`/Rx-id).
- Целевой набор поддержки/фармы/интеракций/support-plan/UI:
  `npx vitest run src/engines/__tests__/support* src/engines/__tests__/pharma* src/engines/__tests__/interactions* src/engines/support-plan src/ui/screens/SupportScreen_parts/__tests__ src/ui/screens/Calculator src/ui/screens/RiskScreen_parts`
  → **141 файл / 1011 тестов passed**; 1 файл (`src/ui/screens/SupportScreen_parts/__tests__/hub-dose-point.test.tsx`,
  3 теста) падает из-за постороннего незакоммиченного WIP в `src/ui/components/PopupXxx.tsx` (`createPortal` в
  `document.body` — кнопки-опции попапа рендерятся вне `container`, тест ищет их в `container`); к файлам этого
  аудита отношения не имеет и в коммит не включается.
- `npx prettier --check` по изменённым файлам (`support-dosing.ts`, `evidence-dosage-db.ts`, `support-medical-meta.ts`,
  `support-medical-meta.test.ts`, `pharma-layer-ped12.test.ts`, `ped-class-matrix.ts`, `assistant.engine.ts`,
  `pharma-interactions.engine.ts`, доки) → `All matched files use Prettier code style!`; `support-meta.ts` — не
  Prettier-clean уже на HEAD, diff минимальный (10 строк алиасов).
- `git diff --check` → 0. `e2e/support-hub-smoke.mjs` → OK (vite preview, 390×844); `e2e/support-a11y-audit.mjs` →
  `ok: true`, 0 findings. `npm run verify:apk-design`/`verify:apk-ci` → OK на момент прогона (позже посторонний
  незакоммиченный WIP других сессий в `src/ui/screens/TrainingScreen_parts/CardioConstructor.tsx:1456` дал TAP<44 —
  файл не относится к этому проходу и в коммит не входит).
