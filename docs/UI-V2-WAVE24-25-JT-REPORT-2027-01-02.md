# UI v2 · Волны 24–25 — JT W0–W9: раздел «Триггерные точки» студии «Суставы»

Дата: 2027-01-02. Ветка `main`. Закрыты JT W0–W9 мастер-плана (§7): реестр и оболочка,
импорт-пайплайн MyofascialPain.com (JSON + медиа), данные/маппинг/RU, движки
`trigger-point-*`, 7 вкладок раздела, RU/EN-хром, QA.

## W0 — реестр и оболочка

- `training-studios.ts`: `JointsSectionId = 'joints' | 'trigger_points'`; второй раздел
  «Триггерные точки» (`labelEn: 'Trigger points'`, `icon: 'target'`, `desc`/`descEn`, 21 ключевое слово:
  триггерные точки/миофасциальный/отражённая боль/спазм/где болит/trigger point/myofascial…,
  `badgeKeys: ['trigger_points']`, `legacyModes: { trigger_points: {} }`); `STUDIO_SECTION_COUNT` 20 → **21**.
- `TrainingStudioHub.tsx`: ленивый `StudioTriggerPoints`, `case 'trigger_points'` c `onOpenStudio={(tab) => openExternal(tab)}`;
  блок внешних ссылок «Открыть в Студии диагностики / Биомеханике» перенесён в общий (многораздельный) рендер «Суставов».
- `TrainingIntelligenceDashboard.tsx`: `SECTION_ALIAS.trigger_points = 'trigger_points'`.
- Тесты-замки обновлены: `training-studios` (21 раздел, `sectionsOfStudio('joints')`, поиск),
  `training-studio-hub` (2 раздела «Суставов»: 2 оглавления/таблицы, переход в `trigger_points`),
  `training-studio-recovery` (21), `training-studio-dashboard` (21 ссылка, «7 студий · 21 калькуляторов»),
  `studio-modules` (21 раздел модулей), `health-studio-v2-guard` (21).

## W1 — импорт MyofascialPain.com (`npm run import:myofascial`)

- `scripts/import-myofascialpain.mjs` (parserVersion 1): `--samples` (сырые HTML/JS-сэмплы для разведки),
  полный импорт и `--no-media`/`--reuse-media`. `scripts/myofascial-mapping.mjs`: RU-названия 119 мышц,
  мышца → пучки `full-body-muscles.json` (107) и группы `human-muscle-rig-meta.json` (44),
  регионы упражнений (8) → 16 областей, RU-подписи секций.
- Источники: JSON-эндпоинты сайта (`/data/muscle-catalog/en.json`, `/data/muscles/en/<slug>.json`,
  `/data/muscle-clinical/en/<slug>.json`, `/data/worse-with/en.json`, `/data/exercise-catalogue/en.json`,
  `/data/exercises/en/<slug>.json`), HTML гайдов/исследований/диагностики/лечения/упражнений/мышц,
  JS-чанк `atlasReferralIndex` (области отражённой боли по каждой ТТ) через `workflow` на GitHub Actions
  (`.github/workflows/import-myofascial.yml`, запуск `full`, run 53169529375).
- Результат (`src/data/myofascial/`): `_meta.json` (источник/атрибуция/версия/счётчики),
  `muscles.json` (119), `trigger-points.json` (250), `locator.json` (16 областей),
  `exercises.json` (258), `guides-index.json` + `guides/*.json` (225), `studies.json` (547),
  `diagnose.json` / `treat.json` (по 6 страниц), `import-report.json`.
- Медиа (`public/myofascial/`, оригинальное качество, без пережатия): 1872 файла ≈ 205 МБ —
  `pain-maps/` 115, `tiles/` 119, `covers/` 290, `exercises/` 65, `videos/` 231, `figures/` 1052.
- Пропуски перечислены в `import-report.json` (18): 6 клинических JSON — 404 у источника
  (`abductor-pollicis-longus`, `extensor-pollicis-brevis`, `mentalis`, `obturator-externus`,
  `quadratus-femoris`, `transversus-abdominis`), 12 pain-map отсутствуют у источника. Ошибок: 0.
- Детерминизм: массивы и JSON-ключи стабильны; `_meta.importedAt`/`import-report.importedAt` — единственное
  изменяемое поле; повторный импорт даёт те же файлы (кроме даты).

## W2 — данные, маппинг, RU, движки

- `src/data/myofascial/types.ts` — модель (`BodyPainRegionId` 16, `TriggerPointDef`, `TriggerMuscleDef`,
  `StudyDef`, `TpExerciseDef`, `LocatorData`, `TpBlock` и др.).
- `src/data/myofascial/mapping.ts` — 16 областей ↔ 9 зон `PAIN_ZONE_LIST` ↔ 8 суставов `JointId`,
  RU/EN подписи и ключевые слова, `EXERCISE_REGION_RU`, `regionsForJoint`, `zonesForRegion`.
- `src/data/myofascial/loader.ts` — ленивые динамические импорты JSON + `import.meta.glob` для per-guide JSON.
- `trigger-point-locator.engine.ts`: область → мышцы в порядке референса; кандидаты по 1–3 областям без дублей;
  поиск по фразе (токены: имя EN/RU, ключевые слова, паттерны ТТ, области); фильтр мышц; «12 самых частых»
  (метод приложения — по числу областей отражённой боли, помечен).
- `trigger-point-screening.engine.ts`: 4 шага, red-flag скрин **2 уровней** (`urgent` — «срочно сегодня»,
  `clinician` — «к врачу в течение дней»; тексты из Diagnose → Red flags / When to seek assessment),
  `evaluateTriggerScreening`: при любом флаге — стоп и пустые кандидаты, иначе — кандидаты областей.
- `trigger-point-log.engine.ts`: `he_trigger_point_log_v1` (валидация/upsert/удаление), тренд 14 дн. (Δ7,
  средняя 7 дн., направление), статистика/частая область, экспорт JSON/текста с дисклеймером.
- `trigger-point-evidence.engine.ts`: поиск и фильтры по 547 исследованиям (тип дизайна, тема, мышца, годы),
  сортировки, фасеты, RU-подписи типов; числовой evidence score референса не используется.

## W3–W7, W9 — 7 вкладок (`StudioTriggerPoints.tsx` + панели, `StudioTriggerPoints.css`)

- Шапка: заголовок, дисклеймер «справочно, не диагноз», чипы-счётчики (16 / 119 / 250 / 258 / 225 / 547),
  `SegTextTabs` (idPrefix `tpt`), подвал с атрибуцией MyofascialPain.com.
- **«Где болит»** (`StudioTriggerPointsMap.tsx`): поиск по фразе + `Ctrl/⌘+K`, силуэт (13 областей с координатами
  референса) + список 16 областей ≥44px; кандидаты с паттерном и чипами ТТ; «Порядок — не вероятность»;
  пустое состояние; «Паттерны по ситуациям» (diagnose/situations) + ссылки на гайды red-flags/when-to-see-doctor;
  переход в «Проверку».
- **«Мышцы»** (`StudioTriggerPointsMuscle.tsx`): 119 мышц, фильтр по 16 областям, «12 самых частых», поиск;
  досье: карты боли (front/side из `public/myofascial/pain-maps`), все ТТ (локация, отражение, паттерн,
  ощущения, жалобы, усилители), практические первые шаги (доза/частота из источника), секции (анатомия,
  пальпация, тесты, дифференциалы, лечение, повторная оценка, тест дома, релиз, день за днём, симптомы,
  причины, источники, исследования, связанные), ссылки: упражнения мышцы, Биомеханика → Анатомия,
  Студия диагностики, первоисточник.
- **«Проверка»** (`StudioTriggerPointsCheck.tsx`): 4 шага (области 1–3 → чипы ощущений/усилителей/длительности →
  red flags 2 уровней → результат); стоп-экран при флаге (мышцы не показываются); из результата — досье,
  в дневник (предзаполнение областей), Диагностика, Биомеханика.
- **«Лечение и упражнения»** (`StudioTriggerPointsExercises.tsx`): 258 упражнений — шаги, доза, осторожности,
  регрессия/прогрессия, обоснование, постер, локальное `<video preload="none">`, целевые мышцы (→ досье),
  переход в студию «Упражнение», оригинал; поиск/фильтр по области/мышце; **Treat** — 6 страниц с
  дисклеймером «справочно, не назначение».
- **«Гайды»** (`StudioTriggerPointsGuides.tsx`): 225 гайдов, поиск, ленивая загрузка per-guide JSON,
  рендер блоков (`StudioTriggerPointsBlocks.tsx`), ссылка на оригинал.
- **«Наука»** (`StudioTriggerPointsStudies.tsx`): 547 исследований — поиск, фасеты типов/тем, сортировки,
  карточка (авторы, журнал, год, тип, темы, DOI, резюме, мышцы), пагинация.
- **«Дневник»** (`StudioTriggerPointsDiary.tsx`): запись/валидация, тренд 14 дн. (`BarChart`, метрики Δ7/средняя),
  heatmap «Моя карта боли», список/удаление, экспорт JSON и текстовой сводки (`saveTextFileApk`),
  «в дневник симптомов сустава» (`saveJointSymptomEntry`), событие `he-intel-updated`; `he_pain_diary` не дублируется.
- **RU/EN** (`trigger-points-i18n.ts`, `useTpI18n`): хром всех компонентов — пары RU/EN; тексты источника
  (досье, гайды, исследования, упражнения) — EN как в референсе.

## Файлы

- Новые: `src/data/myofascial/{types,mapping,loader}.ts`, `src/data/myofascial/{muscles,trigger-points,locator,studies,exercises,guides-index,diagnose,treat,_meta,import-report}.json`,
  `src/data/myofascial/guides/*.json` (225), `scripts/{import-myofascialpain,myofascial-mapping}.mjs`,
  `.github/workflows/import-myofascial.yml`, `public/myofascial/**` (1872 файла),
  `src/engines/studios/trigger-point-{locator,screening,log,evidence}.engine.ts`,
  `src/ui/screens/TrainingScreen_parts/StudioTriggerPoints{,Blocks,Map,Muscle,Check,Diary,Studies,Guides,Exercises}.tsx`,
  `StudioTriggerPoints.css`, `trigger-points-{i18n,data}.ts`;
  тесты: `src/data/myofascial/__tests__/data-validation.test.ts`,
  `src/engines/studios/__tests__/trigger-point-*.test.ts` (4),
  `src/ui/screens/TrainingScreen_parts/__tests__/{studio-trigger-points.test.tsx,studio-trigger-points-diary.test.tsx,trigger-points-v2-guard.test.ts}`.
- Изменённые: `training-studios.ts`, `TrainingStudioHub.tsx`, `TrainingIntelligenceDashboard.tsx`,
  тесты счётчиков (6 файлов), `.gitignore` (исключение `_meta.json`), `docs/PROVENANCE-TRAINING-STUDIOS.md`,
  `package.json` (`import:myofascial`).

## Проверки

| Команда | Результат |
|---|---|
| `npx vitest run` (движки JT + data-validation, 5 файлов) | 73 passed (73) |
| `npx vitest run` (UI JT: studio, diary, guard, 3 файла) | 34 passed (34) |
| `npx vitest run` (регресс реестра/хабов/модулей/guard HS, 7 файлов) | 191 passed (191) |
| `npx tsgo --noEmit -p tsconfig.json` | exit 0 |
| QA `qa-trigger-points.mjs` (390×844 / 1440×900 × dark/light, 44 состояния) | `SHOTS 44 ISSUES 0 PAGEERRORS 0 CONTRAST 0` |
| `npm run verify:apk-design` | см. строку ниже |
| prettier | clean по изменённым/новым файлам (кроме сгенерированных JSON) |

## Остатки и риски (честно)

- Тексты источника (досье мышц, гайды, исследования, упражнения, диагностика, лечение) остаются EN как в
  референсе; RU — интерфейс и подписи. Гайды/исследования — RU-перевод по мере сил (не выдумываем).
- 6 мышц без клинического JSON у источника (`muscle-clinical` 404) — досье без клинических секций (есть ТТ,
  практика, само-помощь, исследования, связанные). 12 мышц без pain-map (у источника отсутствуют) — досье без картинки,
  карта боли не рисуется.
- Координаты силуэта «Где болит» есть у 13 из 16 областей (у `upper_back`/`mid_back`/`lower_back` источник
  не отдаёт разметку — они доступны в списке 16 областей).
- Категории гайдов из хаба `/en/learn/` бедные (Start Here / Learn) — фильтр по категориям не выносится,
  работает поиск.
- Red-flag скрин опирается на тексты Diagnose → «Red flags requiring prompt medical care» и блоки
  «When to seek assessment» досье мышц; формулировки 2 уровней — группировка приложения (помечено в движке).
- **Не входит в эту волну:** W8 (3D-атлас myPhysione + подсветка групп HMR) и W10 (раздел «Движение»,
  OpenCap-подход) — волна 26; W11–W13 — волна 27.
- Локальный `vite build` не гонялся (RAM машины; прод-сборку проверяет CI); dev-сервер в QA запускался
  с `--config .tmp/qa/vite.qa.config.ts` (watcher без `tools/`, `android/`, `public/myofascial/` — обход EBUSY
  от параллельной сборки `tools/he-verify` другим агентом).
