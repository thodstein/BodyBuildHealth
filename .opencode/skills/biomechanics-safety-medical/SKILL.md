---
name: Biomechanics Safety & Medical (границы «не диагноз / не лечение», Safe Zone/Rehab)
description: 'Медицинские границы модуля биомеханики BodyBuildHealth: не диагноз и не лечение, red flags/травмы/реабилитация, Safe Zone/Rehab (safe-zone.ts, RehabRestrictions, RehabSafeLimits, зоны и флаги), дисклеймеры RU/EN, когда остановить анализ и направить к врачу, запрет дозировок и лечебных чисел без источника; связка с aas-medicine, research, strength-sports. Используй при правках Safe Zone/Rehab, скоринга/вердиктов/CV-эвристик, реабилитационных текстов, дисклеймеров и медицинских формулировок.'
---

# Биомеханика: медицинские границы и безопасность

Модуль биомеханики — **биомеханическая модель и скрининг техники**, а не медицинское изделие, не
диагностика и не назначение лечения. Навык задаёт, где заканчивается расчёт и начинается медицина, как
устроены `Safe Zone/Rehab`, какие дисклеймеры обязательны и когда анализ нужно остановить.

## Когда применять

- Правки `src/engines/biomechanics/safe-zone.ts`, `RehabRestrictions`/`RehabSafeLimits` (`types.ts`),
  rehab-веток `scoring.ts`, `whatif.ts`, `matchmaker.ts`, `cv-pipeline.ts`.
- UI/тексты Safe Zone/Rehab в `BiomechanicsLabHub.tsx` и `BiomechanicsVideoPanel.tsx`, вердикты
  «Вердикт тренера», дефекты, советы (`advice`), экспорты (PDF/CSV/JSON).
- Новые пороги, «безопасные» диапазоны, реабилитационные рекомендации, формулировки про боль/травму.
- Ревью: нет ли диагностики, лечения, дозировок, обещаний безопасности или медицинских чисел без
  источника.

## Базовая позиция (инварианты)

- **Не диагноз.** Оценка 0–100, дефекты (`BUTT_WINK`, `GOOD_MORNING`, `KNEE_VALGUS`, `HEEL_LIFT`,
  `EXCESSIVE_SHEAR`, `EXCESSIVE_COMPRESSION` и др. из `scoring.ts`), CV-эвристики и Safe Zone — это
  скрининговые/модельные ориентиры. В `docs/biomechanics-execution-report.md` §3.8 прямо зафиксировано:
  эвристики CV — скрининговые оценки, не медицинская диагностика.
- **Не лечение.** Не назначать ЛФК, сроки, нагрузки, ROM-коридоры, процедуры, препараты, дозировки,
  не отменять и не менять назначения врача. При травме/боли — safety gate и направление к специалисту
  (как в `strength-sports` и `aas-medicine`).
- **Нет источника — нет числа.** Любое медицинское/физиологическое число (дозы, сроки, пороги, ROM,
  силы) — только через `research` (PubMed/Europe PMC/OpenAlex, `evidence_citation` перед DOI/PMID) и с
  уровнем доказательности; иначе «нет данных» или явная пометка «модельная оценка».
- **Пороги движка — не медицинские нормы.** `DEFAULT_SAFE_ZONE_LIMITS`, `rehab_safe_limits` в
  `exercises.json`, `error_rules` — программные константы модели. Менять их без источника, теста и
  записи в отчёте запрещено; в UI/текстах называть «лимит модели/Safe Zone», а не «безопасный для
  всех угол».

## Что уже есть в коде (факты)

- `safe-zone.ts`:
  - `SafeZoneLimits`: `maxShearForceRehabN`, `maxCompressionRehabN`, `maxKneeFlexionRehabDeg`,
    `maxKneeValgusDeg`, `maxHeelLiftCm`, `maxPfjRehabN`.
  - `DEFAULT_SAFE_ZONE_LIMITS`: 1200 Н сдвиг, 6000 Н компрессия, 95° сгибание колена, 5° вальгус,
    1.5 см подъём пятки, 3500 Н PFJ — дефолты движка.
  - `resolveSafeZoneLimits(exercise, restrictions)`: берёт `rehab_safe_limits` упражнения, ужесточает
    по пользовательским лимитам (clamp: сдвиг 400–1800 Н, компрессия 1500–8000 Н, сгибание 40–120°) и
    по зонам: `L4_L5`/`L5_S1`, `PATELLOFEMORAL`, `KNEE`.
  - `SafeZonePhaseFlag['codes']`: `L4_L5_SHEAR`, `L4_L5_COMPRESSION`, `KNEE_FLEXION`, `KNEE_VALGUS`,
    `HEEL_LIFT`, `PFJ_LOAD`; `evaluateSafeZoneSamples/Frames/Telemetry/Curve`; `severity`; `advice[]`;
    `worstPhase`; `passed`; `clampMobilityForRehab` (при `KNEE`/`PATELLOFEMORAL` ограничивает
    `hipFlexionMaxDeg` до ≤100); `rehabShearLimitOrDefault`.
  - Safe Zone активен по формуле `restrictions.active ?? (zones.length > 0)`: явный `active: false`
    выключает режим даже при непустых `zones`; `active: true` включает; если `active` не задан —
    активен при непустых `zones`. Без данных зон/`active` не считать режим включённым.
- `types.ts`:
  - `RehabRestrictions`: `zones[]` из `L4_L5`, `L5_S1`, `PATELLOFEMORAL`, `KNEE`,
    `SHOULDER_IMPINGEMENT`, `ELBOW_LIGAMENTS`; опциональные `maxShearForceRehabN`,
    `maxCompressionRehabN`, `maxKneeFlexionRehabDeg`, `active?`.
  - `RehabSafeLimits`: `max_shear_force_rehab_newtons`, `max_knee_flexion_rehab_deg` — есть в каждой
    конфигурации упражнения.
  - **Честное ограничение:** для `SHOULDER_IMPINGEMENT` и `ELBOW_LIGAMENTS` в `resolveSafeZoneLimits`
    отдельного ужесточения нет — не утверждать, что порог/зоны реально учитываются, пока не
    реализовано и не покрыто тестом.
- Куда встроено: `BiomechanicsLabHub.tsx` (секция «Safe Zone / Rehab · Травмы и суставные
  ограничения»: тумблер, зоны, ползунки, «Активные лимиты: …»), `BiomechanicsVideoPanel.tsx`
  (получает `rehab`, прокидывает в CV), `cv-pipeline.ts` → `evaluateSafeZoneTelemetry` (фронтальные
  флаги вальгуса/пятки), `whatif.ts` (штраф/фильтр кандидатов), `matchmaker.ts` (снижение скора и
  пометка Safe Zone), `store.ts` (`rehab_restrictions_json` в антропометрии).
- **Где дисклеймеры уже есть (26.12.2026):** `BiomechanicsVideoPanel` (`biomech-video-disclaimer`:
  «Скрининг по позе и CV-эвристикам… не диагноз и не медицинская рекомендация…», `aria-label` «скрининг, не
  диагноз»), Motion Studio (`motion-model-note`: «не диагноз / не медицинская рекомендация»), вкладка
  «Анатомия» (`OPEN_ANATOMY_DISCLAIMER_RU`: «анатомическая справка; не диагноз»; чип «статичная поза» и
  fallback «3D-сцена отключена; … список мышц и карточка» — без подмены примитивами), вкладка «Позы»
  (`BiomechanicsPosesPanel`: «не судейская оценка и не медицинская диагностика»; при `valueDeg === null`
  подсказка «Угол не рассчитан — проверьте кадр и видимость точек…» без ложных «согните/раскройте»; 9 поз —
  2 reference с ориентирами прототипа, у `double_biceps_back` пороги **явно помечены как перенесённые с
  переднего ракурса**; 6 measure-поз — `verdict: 'neutral'`, `criteria: []`, подпись «Ориентиры не
  калиброваны; только измерения, без оценки», headline «Измерения позы (без вердикта)», Δ>15° — только
  эвристическое предупреждение, без выдуманных порогов; подсказки ракурса выбранной позы
  (`viewHintRu`/`poseViewHintRu` — спереди/сзади/сбоку/произвольный); экспорт JSON/CSV локально
  (в APK — `saveTextFileApk`, на web — `Blob` + отложенный `revokeObjectURL`) и содержит `sourceNoteRu`,
  `disclaimerRu`, `disclaimerSubRu`),
  `Biomechanics3DView` HUD («выбран в 3D-сцене · модельная оценка»). **Остаётся проверить при UI-правках:**
  `BiomechanicsLabHub` и `Biomechanics3DView` (режим `exercise`) не имеют отдельного видимого текста
  дисклеймера — добавляй рядом с оценкой/вердиктом/Safe Zone/экспортом и фиксируй тестом. Вкладка «Позы» не
  является судейской оценкой, а «Анатомия» — медицинской рекомендацией; ориентации double biceps (локоть
  60–110°, плечо ≥140°) — из референсного прототипа, симметрия ≤15° — скрининговая эвристика приложения, не
  норматив; measure-позы намеренно без вердикта и без порогов.

## Red flags: когда остановить анализ и направить к врачу

- **Остановить разбор и не давать тренировочных выводов**, если пользователь сообщает или в данных
  видны: острая боль во время движения, травма/щелчок/подозрение на разрыв, выраженный отёк или
  деформация, онемение/слабость, неспособность продолжать движение, недавняя операция. Показать
  сообщение: остановиться, не продолжать нагрузку, обратиться к врачу/специалисту; при
  угрожающих симптомах (боль в груди, одышка, потеря сознания) — экстренная помощь.
- Конкретные экстренные формулировки и ред-флаги не изобретать: брать из `aas-medicine`
  (`supportProtocolEmergency.tsx`, `src/data/medical-protocol-meta.ts`), `lab-ocr`/`cardio-red-flags`,
  `research`. В биомеханике — только общий safety gate + referral.
- **Не ставить диагноз по видео/2 кадрам/2D-pose.** Формулировки — «признак/ориентир/скрининг:
  проверьте технику/обсудите с тренером или врачом», не «у вас вальгус/грыжа/разрыв».
- Травма/реабилитация: не выдавать «можно тренироваться с такой травмой» и не подбирать лечение;
  `RehabRestrictions` — пользовательское ограничение для расчёта, а не медицинское разрешение.
- Нет данных о состоянии/зонах — не подставлять «здоров» и не считать Safe Zone пройденным.

## Дисклеймеры RU/EN (примеры без обещаний)

Опирайся на существующие формулировки проекта: `MEDICAL_DISCLAIMER_RU` из
`src/data/medical-protocol-meta.ts` («Справочная информация, не медицинская рекомендация и не
назначение…»), `«Скрининг, не диагноз»` в диагностических хабах, `«не медицинская рекомендация»` в
силовых движках, `aas-medicine` — «это информация, а не медицинская рекомендация» + эскалация к врачу.

- RU (у оценки/вердикта): «Биомеханическая оценка — справочная информация и скрининг, не диагноз и не
  медицинская рекомендация. Решения по тренировкам и лечению принимает специалист; при боли или травме
  остановитесь и обратитесь к врачу.»
- RU (Safe Zone/Rehab): «Лимиты Safe Zone — настройка модели для планирования, а не назначение
  реабилитации; ограничения и допуск к нагрузке согласуйте с врачом/реабилитологом.»
- RU (CV/видео): «Поза и эвристики CV — модельная оценка по видео, возможны ошибки; это не
  медицинская диагностика.»
- EN (score/verdict): «Biomechanical output is a screening and model estimate, not a medical diagnosis
  or treatment advice. Stop if you feel pain and consult a healthcare professional.»
- EN (Safe Zone/Rehab): «Safe Zone limits are planning settings of the model, not a rehabilitation
  prescription; confirm restrictions and return-to-training decisions with your clinician.»
- EN (CV/video): «Pose and CV heuristics are model estimates from video and may be wrong; this is not a
  medical diagnosis.»

Правила формулировок: без обещаний («безопасно», «вылечит», «гарантирует», «можно при травме»); всегда
рядом с оценкой/Safe Zone/вердиктом/экспортом; RU/EN парно (i18n — `biomechanics-i18n`); не подменять
дисклеймером отсутствие safety gate.

## Запреты

- Дозировки, схемы, сроки, лечебные нагрузки, ROM-«нормы» и медицинские пороги без источника и врача.
- Диагностические ярлыки и «назначения» по видео/симуляции; обещания безопасности/результата.
- Менять `DEFAULT_SAFE_ZONE_LIMITS`, `rehab_safe_limits`, `error_rules`, `advice` так, чтобы они
  звучали как медицинское предписание, без источника, теста и пометки «модель».
- Использовать `RehabRestrictions` как разрешение тренироваться при травме; скрывать, что зона
  `SHOULDER_IMPINGEMENT`/`ELBOW_LIGAMENTS` пока не ужесточает лимиты в `resolveSafeZoneLimits`.
- Дублировать фарма-контент/дозировки в биомеханике — это слой `aas-medicine`.

## Связка с другими навыками

- `aas-medicine` — вещества/дозы/ПКТ/лаб-нормы, медицинский дисклеймер и экстренные состояния
  (`supportProtocolEmergency.tsx`); биомеханика не повторяет и не заменяет его.
- `research` — источники, уровни доказательности, `evidence_citation`; «нет источника — нет числа».
- `strength-sports` — injury/rehab флаги, safety gate, rehab не клонируется как обычная неделя.
- `biomechanics-engine` — инварианты `safe-zone.ts`/`scoring.ts`; `biomechanics-scoring-rehab` —
  веса/дефекты/What-If; `biomechanics-cv-video` — CV-эвристики и их границы.

- **ROM-справочник (итерации 15–17):** `rom-reference.ts` — **44/65 DOF** из открытых источников (26 суставов, 85 направлений, 27 источников; 21 DOF без проверенных данных; итерация 17 — +9 DOF/7 источников: `theisen2010`, `jiang2026`, `bloemhof2025`, `ruiziban2020`, `eldridge2024`, `zandiyeh2024`, `jankowicz2022`; история итерации 16 — 35/65, 22 сустава, 66 направлений, 20 источников; 30 DOF без данных), только ориентир («не норматив, не диагноз, не порог скоринга»), дисклеймеры RU/EN, в скоринг/Safe Zone не подключён. **Осторожно с выборками:** `zandiyeh2024` (n=11) — контрлатеральные неповреждённые плечи пациентов с травмой АКС (Rockwood III/V), это **не популяционная норма**; `bloemhof2025` — 98 конкурентных гольфистов-мужчин (выборка спортсменов); `jankowicz2022` — 31 женщина <60 лет без вальгусной деформации, mode UNSPECIFIED; `theisen2010` / `jiang2026` — разные методики (сидя/Zebris vs стоя/инклинометр), не смешивать. Не включены `[ABS]` Morita 2014/Shin 2013, Chang 2019 whole-neck, ВНЧС в мм и др. σ в `anthropometry.ts` (`MUSCLE_SPECIFIC_TENSION_N_PER_CM2 = 30`) не менялось — только provenance-комментарий: Erskine 2009 30±5 Н/см², разброс по литературе 15–61 Н/см²; реестр PCSA к активации не подключён.
- **Чек-лист повторов видео (итерация 17, docs/2-дополнение):** пороги `t_bar_row` и др. **иллюстративны** (3 порога из референс-спеки: локоть внизу ≥145°, вверху ≤85°, lowering 1500–2000 мс; остальные — значения профиля; `illustrativeThresholds: true`), это **не норматив и не диагноз**; статусы green/yellow/red и балл 0–100/≥50/<50 — **скрининговые** (относительная шкала); T-Bar Row — профиль видеоанализа, не 33-е упражнение каталога; `DIAGONAL`/`SIDE_FRONT` → `cameraAngle: 'unknown'`, `hipsDisplacementCm` только при видимых ТБС (иначе `na`), последний повтор `squeezeMs` — `na`. Правка локтей/суставов по-прежнему пересчитывает нагрузку/мышцы существующим механизмом; `repAnalysis` — read-only производный от `result`.
- **Полное тело (итерация 13):** `evaluateFullBodySafeZone` оценивает только суставы с существующими лимитами
  (колено/голеностоп/L4–L5/PFJ при наличии сил); остальные id каталога — `unassessedJoints` (порогов нет, не PASS), `noteRu`
  «Скрининг, не диагноз»; CV-метрики полного тела (`computeCvFullBodyMetrics`) — описательные, без порогов и вердикта.

## Проверки и ревью

```bash
npm run type-check
npm run test:biomechanics      # 34 файла / 698 тестов (движок 17/383 + UI 17/315); engine.test.ts, review-fixes.test.ts, biomechanics-lab-hub.test.tsx, biomechanics-poses-panel.test.tsx (50), rom-reference.test.ts (23), cv-rep-analysis.test.ts (12), biomechanics-video-studio.test.tsx (40)
npm run verify:biomechanics    # 67 prod-файлов
npm run verify:apk-design      # при UI/APK-правках
npx prettier --check <изменённые файлы>
git diff --check
```

- `quality.medical_safety` (`.opencode/plugins/quality-gates.ts`): ищет медицинские числа (мг/мкг/мл/
  МЕ/доза/курс/инъекция) без disclaimer/red-flag текста (P1), числа без references/source/PMID/DOI
  (P1), прямые инструкции самолечения с числовой схемой (P0). Биомеханика не должна добавлять такие
  паттерны.
- Обязательные тесты при изменении Safe Zone/текстов: ужесточение лимитов по зонам и флагам
  (`engine.test.ts`), телеметрия вальгус/пятка + store (`review-fixes.test.ts`), доступность
  тумблера/лимитов в UI (`biomechanics-lab-hub.test.tsx`); новый дисклеймер/referral — тестом на
  наличие текста и отсутствие обещаний/дозировок.
- Ревью-чеклист: [ ] нет диагноза/лечения/дозировок; [ ] числа с источником или «модельная оценка»;
  [ ] дисклеймер RU/EN виден рядом с оценкой/Safe Zone; [ ] red flags ведут к остановке и врачу;
  [ ] неработающие зоны/пороги честно помечены; [ ] тесты/guard/Prettier зелёные.

## Итерация 18 (29.12.2026)

- Медицинские границы/скоринг/Safe Zone в итерации 18 не менялись; EN-вывод вердикта/дефектов/дисклеймеров в экспорте — через `localizeCvResultForExport`/`translateVideoEngineError`/`buildReportSvg(…, locale)` (RU байт-в-байт).
- **Счётчики/проверки итерации 18:** `test:biomechanics` — **34 файла / 698 тестов** (движок 17/383 + UI 17/315), `npm run type-check` — exit 0, `verify:biomechanics` — **67 prod-файлов** (без изменений), `verify:apk-design` — OK, `test:biomechanics:coverage` — Statements/Lines **90.29%** (51533/57073), Branches **80.28%** (10235/12749), Functions **85.76%** (1380/1609), exit 0 (функции ≥85%; branches <85% честно, без `v8 ignore`); build clean worktree — `✓ built in 1m 46s` промежуточная и финальная `✓ built in 11m 42s` при загруженной машине (PWA 393 entries / 98316.35 KiB); Chrome-QA RU/EN 390×844/1440×900 — `QA_ISSUES=0` (см. `docs/biomechanics-execution-report.md` §2).
