# Волна «Открытые доноры» — отчёт (30.12.2026)

> ⚠️ **АРХИВ / ДУБЛЬ (30.12.2026). Не редактировать и не брать задачи отсюда:** отчёт о внедрении волны 1; план-остаток — MASTER-PLAN §3.
> Единственный актуальный план — [`docs/MASTER-PLAN-2026-12-30.md`](MASTER-PLAN-2026-12-30.md) (на него переведены остатки, риски, VBT, диагностика, доноры, редизайн и навигация).
> Файл сохранён как история/источник — на него ссылаются скиллы, гарды и память репозитория.

> Задача (`/max`): составить список доноров (open-source аналоги BodyBuildHealth), проанализировать
> открытый код и взять максимум фич/оформления/функционала; копирование разрешено, лицензия не барьер.
> Полный каталог доноров по всем модулям — `docs/OPEN-SOURCE-DONORS-2026-12-30.md`.
> Предыдущие волны доноров: `docs/TRAINING-INTELLIGENCE-STUDIOS-RESEARCH-2026-12-30.md`,
> `docs/TRAINING-EXTERNAL-SOURCES-ANALYSIS-PLAN-2026-12-25.md`, `docs/PROVENANCE-TRAINING-STUDIOS.md`.

## 1. Что исследовано

- **GitHub API (30.12.2026):** метаданные 39 репозиториев (`license.spdx_id`, ★, описание) + 9 поисковых
  запросов (OpenTracks, FitoTrack, OpenPowerlifting, MyoSuite, steroid/PCT/half-life калькуляторы,
  lab-results parser, medical calculator). Результаты — в каталоге `docs/OPEN-SOURCE-DONORS-2026-12-30.md`.
- **Домены:** тренировки/планирование/сила/аналитика, питание и состав продуктов, кардио/выносливость,
  пауэрлифтинг-нормативы, лаборатория/OCR/документы, биомеханика/CV/3D, фарма/ААС/БАДы, дизайн/UI/графики,
  PWA/офлайн/инфраструктура, AI/MCP/локальные модели, тестирование/качество, медиа/данные упражнений.
- **Вывод:** значительная часть ключевых фич уже внедрена (студии 0–7, биомеханика, диагностика, питание,
  лаборатория, поддержка, кардио). Реальные пробелы, найденные при сверке кода с донорами, закрыты ниже.

## 2. Донор → что взято → где внедрено → проверка

| Донор (лицензия) | Что взято | Файлы | Проверка |
|---|---|---|---|
| **Open Food Facts** (данные ODbL; сервер AGPL-3.0) | «Паспорт продукта»: Nutri-Score (A–E), группа NOVA (1–4), `nutrient_levels` (жиры / насыщ. жиры / сахара / соль; живой OFF отдаёт `moderate` → нормализуем в `medium`), аллергены, следы, метки, состав. В запрос v2-продукта добавлены поля `nutriscore_grade, nova_group, nutrient_levels, allergens, traces, labels, ingredients_text`; нормализация/валидация без выдумок (нет поля → бейджа нет); бейджи в карточке штрихкода (лист «Добавить» — полный и incomplete-случай; сканер — найденный товар и incomplete-ветка) | `src/engines/off-passport.ts` (новый: типы, парсеры, `offPassport`), `src/engines/openfoodfacts.engine.ts` (поля `OFFProduct`, `PRODUCT_FIELDS`, `normalizeProduct`, ре-экспорт), `src/ui/screens/NutritionScreen_parts/diary/OffPassportBadges.tsx` (новый), `src/ui/screens/NutritionScreen_parts/diary/AddFoodPanel.tsx`, `src/ui/components/BarcodeScanner.tsx` | `openfoodfacts.passport.test.ts` — 15 passed; `off-passport-badges.test.tsx` — 6; `addfood-off-passport.test.tsx` — 2; `barcode-scanner-off-passport.test.tsx` — 3 (вкл. incomplete-ветку сканера); регресс: `openfoodfacts.engine.test.ts` 22, `openfoodfacts.slots.test.ts` 1, `barcode-lookup.engine.test.ts` 10, `addfood-barcode-typing/incomplete` 1+2, `barcode-scanner-desktop/apk/custom-local/custom-food-guard/photo-flow` 5+11+1+3+2, `add-to-base-modal` 6, `nutrition-diary-addsheet` 15 — passed |
| **strong-statistics** (MIT) + **openGym** (AGPL-3.0) | «Рекорды по диапазонам повторов» (rep ranges): лучший подход в каждом диапазоне 1 / 2–3 / 4–5 / 6–8 / 9–10 / 11–12 / 13–15 повторов с e1RM (существующий консенсус `estimate1RMConsensus`) и датой; детерминированный выбор (e1RM → вес → ранняя дата); диапазоны только с данными (подходы с reps > 15 и дробными повторами в диапазоны не попадают) | `src/engines/studios/strength-history.engine.ts` (`RepRangeDef`, `STRENGTH_REP_RANGES`, `RepRangeBest`, `ExerciseHistorySummary.repRangeBests`), `src/ui/screens/TrainingScreen_parts/StudioStrengthExtras.tsx` (Worksheet «По диапазонам повторов» с `LedgerTable`) | `strength-history.rep-ranges.test.ts` — 15 passed (вкл. адаптер `loadStrengthHistoryFromStorage` / `he_workout_log_v2` с `rirMissing`/RPE); регресс `strength-history.engine.test.ts` 16; `studio-rep-range-prs.test.tsx` — 3; регресс `studio-strength-extras.test.tsx` 16 — passed |

Оба изменения — **собственный код** (без копирования чужого кода/логотипов); данные OFF — уже
используемый открытый источник (ODbL), фиксируется в интерфейсе строкой «Данные Open Food Facts (ODbL) ·
маркировка упаковки, не медицинская оценка». Новые медицинские пороги/числа не вводились.

## 3. Технические решения и честные границы

- **`off-passport.ts` отдельным модулем:** существующие тесты массово мокают `openfoodfacts.engine`
  (сетевой движок) без новых экспортов; чистые парсеры/`offPassport` вынесены в отдельный модуль без
  зависимостей, движок их ре-экспортирует. UI импортирует `offPassport` из `off-passport.ts` — моки
  движка не ломаются.
- **`moderate` → `medium`:** живой OFF отдаёт в `nutrient_levels` значение `"moderate"` (проверено
  read-only запросами к `world.openfoodfacts.org/api/v2/product/…`, напр. `4600680251387`), а не
  `"medium"`; `normalizeNutrientLevel` принимает оба и нормализует к канону `low|medium|high`
  (покрыто тестом `openfoodfacts.passport.test.ts`).
- **`OffPassportBadges`:** валидирует поля через `parseNutriScore`/`parseNovaGroup`/`parseNutrientLevels`
  (мусор/вне диапазона → бейдж не рисуется); если OFF не отдал ни одного поля — блок не рисуется
  (никаких выдуманных «A/NOVA 1»); при `showEmpty` — честное «нет данных». Текст чипов — токеном темы
  (`--text`), плашки A–E — насыщенные оттенки (700-е) с белой буквой (контраст ≥ 4.5:1), не «фирменная
  палитра». `ingredientsText` — в нативном `<details>` (44px `<summary>`).
- **`repRangeBests`:** поле добавлено в `ExerciseHistorySummary` (в UI-структурном типе —
  опциональное, старые фикстуры/данные без поля рендерят пустое состояние).
- **Не трогались frozen-файлы** (`Biomechanics*`, `Diagnostic*`, `engines/biomechanics/**`, `engines/cv/**`,
  `NutritionScreen.tsx`, `TrainingTimelineCard.tsx`) и чужие незакоммиченные WIP-правки (biomechanics и пр.).

## 4. Проверки

- **Тесты (новые/расширенные):** 6 файлов / 44 теста passed
  (`openfoodfacts.passport.test.ts` 15, `off-passport-badges.test.tsx` 6, `addfood-off-passport.test.tsx` 2,
  `barcode-scanner-off-passport.test.tsx` 3, `strength-history.rep-ranges.test.ts` 15, `studio-rep-range-prs.test.tsx` 3).
- **Регрессия затронутых зон:** 9 файлов / 97 тестов passed = 6 новых файлов (44) + `openfoodfacts.engine` 22 +
  `strength-history.engine` 16 + `studio-strength-extras` 16; отдельный прогон 11 файлов / 57 тестов passed
  (`openfoodfacts.slots` 1, `barcode-lookup.engine` 10, `addfood-barcode-typing` 1, `addfood-barcode-incomplete` 2,
  `barcode-scanner-desktop` 5, `barcode-scanner-apk` 11, `barcode-scanner-custom-local` 1,
  `barcode-scanner-custom-food-guard` 3, `barcode-photo-flow` 2, `add-to-base-modal` 6, `nutrition-diary-addsheet` 15).
- `npm run type-check` → **exit 0**.
- `npm run verify:apk-design` → `[check-apk-markers] OK: all APK design markers in place.`
- `npx prettier --check` по 13 изменённым/новым code-файлам → `All matched files use Prettier code style!`.
- `git diff --check` по нашим файлам → чисто; в diff нет TODO/FIXME/console.log/заглушек/новых пустых catch.
- **Production `npm run build`:**
  - до правок ревью: **exit 0**, `✓ built in 6m 29s`, PWA v1.0.3 precache 461 entries (105104.55 KiB);
  - после финальных правок (ревью): **exit 0**, `✓ built in 1m 28s`, PWA v1.0.3 `precache 461 entries (105105.18 KiB)`,
    `files generated: dist/sw.js, dist/workbox-2d2bed46.js`.
- **Read-only reviewer** (P0–P3): вердикт `fix first` из-за P1 (`moderate` терялся) + P3-замечания; все
  исправлено: `moderate→medium` (+тест), защитная валидация в `OffPassportBadges` (+тест на мусорный
  Nutri-Score/дробную NOVA), контрастные цвета/токены тем, подпись «на 100 г / 100 мл», паспорт в
  incomplete-ветке сканера (+тест), тест адаптера `loadStrengthHistoryFromStorage` для диапазонов,
  обновлены доки.
- **Независимый verifier:** **PASS** (пп. 1–7): целевые тесты — `Test Files 9 passed (9)`, `Tests 97 passed (97)`
  (новые 6 файлов / 43 на момент прогона, после добавления incomplete-теста — 44; регресс 22/16/16);
  регрессионный прогон — `11 passed (11)`, `57 passed (57)`; `tsgo --noEmit` exit 0; `verify:apk-design` OK;
  Prettier clean (13 файлов); `git diff --check` пусто, мусора/TODO/новых пустых catch нет; donor-факты и
  отсутствие медицинских порогов подтверждены. Замеченные verifier'ом устаревшие счётчики в доках
  (14/5/14/6, «12 файлов», агрегаты «8/70» и «7/67», «~400 файлов» precache) — исправлены в этой версии
  отчёта и каталога (`15/6/15/3`, 13 файлов, 97/57, 461).

## 5. Остаток / кандидаты следующих волн

- **AI-коуч BYOK / локальный Ollama** (gymcoach, IronM, GL-APP, openGym), **MCP-сервер своих данных**
  (hevy-mcp, MCP TS SDK) — осознанно не в этой волне (нужны ключи/сеть/политика подтверждений).
- **PaddleOCR/RapidOCR** для табличных лабораторных бланков; **Health Connect/Apple Health** расширенно;
  **ExerciseDB/exercises-dataset/3d-exercise-db** — опциональные медиа-пакеты (бюджет APK).
- **Open Food Facts:** паспорт показывается в карточках штрихкода (лист «Добавить» + сканер); в списке
  поиска по имени OFF-полей паспорта нет (search-a-licious их не отдаёт без отдельного запроса по коду).
- **Дизайн/UI:** новых экранов не добавляли — бейджи встроены в существующие карточки; отдельного
  визуального QA со скриншотами в этой волне не было (проверка — jsdom-тесты, `verify:apk-design`, type-check, build).
