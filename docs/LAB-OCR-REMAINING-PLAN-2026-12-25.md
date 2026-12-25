# План улучшений распознавателя анализов РФ (2026-12-25)

## Статус: Волны 1–3 (пп. 1–9) ВЫПОЛНЕНЫ

Все базовые этапы 1–6 и все оставшиеся пункты плана (P0, P1, P2) реализованы и проверены:
- Единый слой провайдеров РФ (`src/core/lab-providers.ts`): 11 лабораторий (`invitro`, `gemotest`, `helix`, `kdl`, `cmd`, `citilab`, `dnkom`, `labquest`, `synevo`, `emias`, `medsi`, `unknown`), очистка кодов услуг с сохранением `\t`, безопасная очистка флагов (`+`/`++`/`-`/`--`/`↑`/`↓`/`*`) без потери дробной части, приоритетное извлечение даты исследования.
- Расширение `UCUM_MAP` (+13 РФ-маркеров), `CODE_ALIAS`, `labs-synonyms.json` (664 уникальных ключа, 13 дублей удалены), исправление `unitKey` (`Ед/л` → `u/l`, степени `10^9/л`/`x10*9/л`/`10^12/л`) и 10× ошибки `HGB` в `normalizedRatio`.
- Геометрический PDF-парсер (`src/engines/pdf-parser.engine.ts`), изоляция секций кровь/моча (ОАМ), многострочная склейка Гемотеста, сбор комментариев «Смотри текст», парное разделение лейкоформулы (`*_ABS` vs `%`), фикс `api/ocr-scanned-pdf.ts` (`groupPdfTextItemsToLines`).
- **P0.1 (готово):** дедупликация `DIVERGENT`-пар (`PROG`/`PROGESTERONE`, `P`/`PHOSPHORUS`) в `mergeParsedResults` и `parseLabTextAllWays` (`src/core/ocr-engine.ts`) без поломки `UCUM_MAP` и гарда `ucum-same-name-single-range.test.ts`.
- **P0.2 (готово):** сквозной тест реального 2-страничного бинарного PDF через `pdfjs-dist` + `parsePDF` и unit-тест `groupPdfTextItemsToLines` (`src/core/__tests__/lab-binary-pdf-e2e.test.ts`).
- **P1.3 (готово):** расширены проверенные пресеты РФ-лабораторий с HTTP-200 URL и цитатами в `«…»` (`src/data/lab-reference-presets.ts`): `gemotest` (25), `helix` (20, было 5), `kdl` (20), `invitro` (16), `cmd` (10, было 5) — всего 91 пресет; расширен `PRESET_CODE_ALIAS`.
- **P1.4 (готово):** клиентские сканированные PDF (`enhanceOcrCanvas` / `enhanceOcrCanvasInPlace` в `src/engines/pdf-parser.engine.ts`) переведены на адаптивную бинаризацию Bradley–Roth (`adaptiveThresholdGray`), добавлены синтетические тесты (тень/свет/низкий контраст) в `src/engines/__tests__/ocr-preprocess.test.ts`.
- **P1.5 (готово):** расширены обезличенные шаблоны ИНВИТРО, CMD, Ситилаб, ДНКОМ, ЕМИАС, КДЛ и Хеликс `[06-003]` в `src/core/__tests__/fixtures/ru-labs-fixtures.ts` и `src/core/__tests__/lab-ru-golden-benchmark.test.ts`.
- **P1.6 (готово):** сквозная прозрачность provenance (`refSource`, `rawValue`, `rawUnit`) в дневнике анализов (`src/engines/lab-diary.engine.ts`, `src/ui/screens/LabsScreen_parts/LabDiaryTab.tsx`) и отчёте врача (`src/engines/comprehensive-report.engine.ts`).
- **P2.7 (готово):** сложные контекстные референсы в `src/core/lab-reference-adapter.ts` — триместры беременности (исключение для небеременных, выбор 1/2/3 при отметке), постменопауза, собственная единица измерения внутри комментария (`refUnit`).
- **P2.8 (готово):** UX модалки импорта в `src/ui/screens/LabsScreen.tsx` — построчный переключатель источника нормы (`Бланк` / `Пресет` / `Норма прил.`) и кнопка `+ Добавить` в блоке нераспознанных строк с автоподстановкой в ручной ввод.
- **P2.9 (готово):** устранён `stderr`-шум `HTMLCanvasElement.prototype.getContext` в jsdom-тестах (`prepareImageForServer` в `src/core/ocr-engine.ts`).
- **Что остаётся вне локального окружения:** финальная проверка реальной APK-сборки на физическом Android-устройстве через `.github/workflows/android-apk.yml` (локального Android SDK/Gradle нет).

## Обязательные ограничения

- **Zero PII:** ни одного ФИО, даты рождения, адреса или номера заказа реальных бланков в коде, фикстурах и тестах.
- **Один источник норм (`docs/LAB-NORMS-SINGLE-SOURCE.md`):** канонические коды через `mapToUcumCode`; клинические пороги действий (`LAB_TIERS`, `HCT_THRESHOLDS`, `criticalHigh`) никогда не перезаписываются цифрами с бланка; пресеты лабораторий добавляются только с проверяемой цитатой и `sourceUrl`.
- **APK-совместимость:** оффлайн-Tesseract должен работать без сервера; после UI-правок обязателен `npm run verify:apk-design`.
- **Репозиторий:** не делать `git commit`, `amend` или `push` без явного запроса.

---

## Что осталось сделать

### P0 — критичные доработки точности и защиты от регрессий

#### 1. Дедупликация `DIVERGENT`-пар (`PROG`/`PROGESTERONE`, `P`/`PHOSPHORUS`) при OCR-слиянии
- **Где:** `src/core/ocr-engine.ts` (`mergeParsedResults`), `src/core/__tests__/lab-ru-golden-benchmark.test.ts`.
- **Проблема:** на одной строке «Прогестерон 35.4 нмоль/л» `pdf-parser.engine.ts` отдаёт `PROG`, а `lab-auto-parser.ts` (через `src/data/labs-synonyms.json`) — `PROGESTERONE`. В результате `mergeParsedResults` выпускает обе записи в `labs[]` (дубль в превью и при сохранении). Аналогичный риск существует для `P` и `PHOSPHORUS`.
- **Решение:** не ломая `UCUM_MAP` и гард `src/core/__tests__/ucum-same-name-single-range.test.ts` (где эти пары зафиксированы как `DIVERGENT` по §4 `docs/LAB-NORMS-SINGLE-SOURCE.md`), добавить в `mergeParsedResults` дедупликацию по исходной строке / нормализованному имени показателя с приоритетом более полной записи (наличие референса, единицы, уверенности). Отдельный вариант — оформить клиническое решение по выравниванию в §4.
- **Критерий готовности:** в `lab-ru-golden-benchmark.test.ts` проверено отсутствие дублей `PROG`+`PROGESTERONE` и `P`+`PHOSPHORUS` на одном бланке; `ucum-same-name-single-range.test.ts` остаётся зелёным.

#### 2. E2E-тесты реального бинарного PDF (`parsePDF` и `api/ocr-scanned-pdf.ts`)
- **Где:** `src/engines/pdf-parser.engine.ts`, `api/ocr-scanned-pdf.ts`, новый тест в `src/core/__tests__/` или `src/engines/__tests__/`.
- **Проблема:** текущий golden-бенчмарк прогоняет текстовые `File(..., { type: 'text/plain' })`, поэтому координатная сборка `groupByRows` + `formatPdfRowsColumnAware` из реального PDF-потока (`pdfjs-dist`) и таб-группировка в `api/ocr-scanned-pdf.ts` не покрыты прямым сквозным тестом.
- **Решение:** добавить генератор обезличенных синтетических бинарных PDF-фикстур (с реальными X/Y-координатами таблиц Гемотест / ИНВИТРО / Хеликс, многостраничностью, переносами строк) и автотесты напрямую через `parsePDF`, плюс unit-тесты для координатной сборки в `api/ocr-scanned-pdf.ts`.
- **Критерий готовности:** многостраничные бинарные PDF собираются в ожидаемые строки и значения без смешивания колонок и потерь.

---

### P1 — максимальное покрытие РФ-лабораторий, сканов и прозрачности данных

#### 3. Расширение проверенных пресетов РФ-лабораторий
- **Где:** `src/data/lab-reference-presets.ts`, `src/data/__tests__/lab-reference-presets.test.ts`.
- **Текущее покрытие:** `gemotest` (25), `kdl` (20), `invitro` (16), `helix` (5), `cmd` (5). Для `citilab`, `dnkom`, `labquest`, `synevo`, `medsi`, `emias` пресетов пока нет.
- **Решение:** довести покрытие `helix` и `cmd` (плюс ключевые пробелы `invitro` и `kdl`) до 20–25+ маркеров базовых панелей (ОАК, биохимия, липиды, щитовидная железа, обмен железа, базовые гормоны) строго с проверяемыми `sourceUrl` и цитатами «…» со страниц самих лабораторий. Не выдумывать числа там, где нет подтверждённого двустороннего интервала.
- **Критерий готовности:** все новые записи проходят `src/data/__tests__/lab-reference-presets.test.ts` (код в `UCUM_MAP`, совпадающая единица, `lln < uln`, цитата в «», домен `sourceUrl` совпадает с `LAB_HOST[lab]`).

#### 4. Адаптивная бинаризация для клиентских сканированных PDF + бенчмарк фото-OCR
- **Где:** `src/engines/pdf-parser.engine.ts` (`enhanceOcrCanvas`, `enhanceOcrCanvasInPlace`, `ocrScannedPdf`), `src/engines/ocr-preprocess.ts`, `src/engines/__tests__/ocr-preprocess.test.ts`.
- **Проблема:** в `src/engines/ocr-preprocess.ts` и `api/ocr-image.ts` уже внедрён O(N) Bradley–Roth (`adaptiveThresholdGray`), но `enhanceOcrCanvas` / `enhanceOcrCanvasInPlace` в `pdf-parser.engine.ts` (клиентский путь сканированных PDF, в том числе в APK) всё ещё используют фиксированный порог `gray < 160` / `gray < 170`.
- **Решение:** перевести `ocrScannedPdf` на адаптивную бинаризацию Bradley–Roth (либо второй проход при слабом контрасте) и добавить регрессионный тест качества на синтетических изображениях (тень, градиент фона, низкий контраст, мелкий шрифт).
- **Критерий готовности:** клиентский путь сканированных PDF использует адаптивную бинаризацию без ухудшения скорости на мобильном WebView; тесты `ocr-preprocess.test.ts` и `lab-apk-pdf.test.ts` зелёные.

#### 5. Калибровка на реальных обезличенных шаблонах остальных топ-лабораторий РФ
- **Где:** `src/core/__tests__/fixtures/ru-labs-fixtures.ts`, `src/core/__tests__/lab-ru-golden-benchmark.test.ts`.
- **Проблема:** на реальных многостраничных PDF пока откалиброван Гемотест (классический и 2026); остальные лаборатории покрыты короткими синтетическими примерами.
- **Решение:** добавить обезличенные реальные шаблоны и откалибровать под них парсеры:
  - **ИНВИТРО** (многострочные референсы с половозрастной и фазовой сеткой);
  - **Хеликс** (коды `[06-003]` и развёрнутые комментарии);
  - **КДЛ** (`см. комм.` и многостраничные таблицы);
  - **CMD**, **Ситилаб**, **ЕМИАС** (поликлинические выгрузки с `мккат/л` и сокращениями).
- **Критерий готовности:** все реальные шаблоны добавлены без ПДн и разбираются с точным совпадением значений, единиц, дат и референсов.

#### 6. Прозрачность provenance (`rawValue`/`rawUnit`, `refSource`) в Дневнике, Истории и Печати для врача
- **Где:** `src/engines/lab-diary.engine.ts`, `src/ui/screens/LabsScreen_parts/LabDiaryTab.tsx`, `src/ui/screens/ProfileScreen_v2/report-export.ts` (и/или `ProtocolExport`, где печатаются анализы).
- **Проблема:** сейчас `rawValue`/`rawUnit`/`refSource` видны в модалке импорта (`LabsScreen.tsx`) и частично на карточке результата (`LabsResults.tsx`), но не отображаются в дневнике анализов и не попадают в печатный отчёт врача.
- **Решение:** отображать источник референса (`бланк` / `пресет` / `норма прил.`) и исходное значение бланка при конвертации единиц в дневнике и печатном отчёте врача с соблюдением всех правил `docs/LAB-NORMS-SINGLE-SOURCE.md`.
- **Критерий готовности:** в дневнике и экспорте видно происхождение нормы и исходную единицу при пересчёте; тесты `lab-diary-bound`, `lab-diary-norms`, `lab-diary-bound-visible` зелёные.

---

### P2 — сложные контекстные референсы, UX и мобильный QA

#### 7. Сложные контекстные референсы в `src/core/lab-reference-adapter.ts`
- **Где:** `src/core/lab-reference-adapter.ts`, `src/core/__tests__/lab-reference-adapter.test.ts`.
- **Задачи:**
  - Исключать строки триместров беременности для небеременных (и выбирать нужный триместр при явном флаге в контексте).
  - Учитывать постменопаузу (по профилю или возрасту при наличии явных строк «постменопауза» / «менопауза» без конфликта с репродуктивными строками).
  - Распознавать собственную единицу измерения внутри текстового комментария («Смотри текст»), если она отличается от единицы в основной строке результата (например, основная строка в `пг/мл`, комментарий в `пмоль/л`).
- **Критерий готовности:** добавлены unit-тесты на все 3 сценария в `lab-reference-adapter.test.ts`.

#### 8. UX-улучшения модалки импорта (`src/ui/screens/LabsScreen.tsx`)
- **Где:** `src/ui/screens/LabsScreen.tsx`, `src/ui/__tests__/lab-ref-source-ui.test.ts`.
- **Задачи:**
  - Кнопка «Добавить показатель» прямо из блока «Нераспознанные строки с числами» с автоподстановкой исходного текста/числа в форму ручного ввода.
  - Построчный переключатель источника референса в превью импорта (`бланк` ↔ `пресет лаборатории` ↔ `норма приложения`) до сохранения в базу.
- **Критерий готовности:** ручная модалка и маркеры `lab-ref-source-ui.test.ts` не сломаны; `npm run verify:apk-design` проходит.

#### 9. Мобильный/APK QA и гигиена тестов
- **Задачи:**
  - Проверить вёрстку обновлённой модалки импорта на узких экранах (360–412 px) и реальную APK-сборку через `.github/workflows/android-apk.yml` (локального Android SDK/Gradle нет).
  - Устранить `stderr`-шум `HTMLCanvasElement.prototype.getContext` в jsdom-тестах: `src/core/__tests__/lab-apk-pdf.test.ts`, `src/core/__tests__/lab-apk-offline.test.ts`, `src/engines/__tests__/ocr-preprocess.test.ts`.
- **Критерий готовности:** чистый вывод vitest без jsdom `not-implemented` stderr, зелёный APK-чек в CI и корректное отображение на 360–412 px.

---

## Рекомендуемый порядок выполнения (волнами)

1. **Волна 1 (P0):** пункты 1 и 2 — закрываем дубли `DIVERGENT`-пар и страхуем бинарный PDF-путь настоящими тестами `parsePDF` / `api/ocr-scanned-pdf.ts`.
2. **Волна 2 (P1):** пункты 3, 4, 5, 6 — расширяем пресеты РФ-лабораторий, переводим сканированные PDF на Bradley–Roth, калибруем реальные шаблоны остальных лабораторий и доводим provenance до дневника и печати.
3. **Волна 3 (P2):** пункты 7, 8, 9 — сложные контекстные референсы (триместры/менопауза/единица в комментарии), UX модалки импорта, мобильный/APK QA и очистка jsdom-шума.

## Обязательная проверка после каждой волны

- `npx vitest run` по затронутым наборам (`lab-ru-golden-benchmark`, `lab-reference-adapter`, `lab-parser-bound-values`, `ocr-full-cycle`, `lab-provider-e2e`, `lab-providers-full`, `lab-ocr-russian`, `lab-reference-presets`, `ucum-same-name-single-range`, `lab-apk-offline`, `lab-apk-pdf`, `ocr-preprocess`, UI-наборы `LabsScreen_parts/__tests__` и `lab-ref-source-ui`).
- `npm run type-check`
- `npm run verify:apk-design` (при любых UI-правках)
- `npm run build`
- Проверка отсутствия ПДн (`git grep`) в новых фикстурах.
