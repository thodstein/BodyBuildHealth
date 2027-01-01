# UI v2 · Волна 28 — доноры D-A1 (D-01…D-05)

Дата: 2027-01-02. Ветка `main`. Закрыты доноры D-01 (напоминания БАД как medTimer),
D-02 (аллергены «мои» + предупреждения), D-03 (OFF-теги vegan/vegetarian/palm-oil,
добавки, Eco-Score + «подходит мне»), D-04 (импорт рецепта из JSON-LD/HTML schema.org),
D-05 (рендер «Пищевая ценность» + авто-КБЖУ из этикетки).

## D-01 — напоминания БАД «как medTimer»

- `src/core/support-reminders.ts`: расширен `SupReminderSettings` (обратно совместимо —
  новые поля опциональны): `refill { amount, threshold, unit }`, `expiresAt`,
  `weekendDays` + `weekendStart/weekendEnd`, `windowStart/windowEnd/windowEveryHours`,
  `snoozeMinutes`. Клэмпы: N часов 1–24, порог ≥ 0, snooze 1–240 мин, слотов окна ≤ 48.
- Чистые декораторы: `applyWeekendShift(date, settings)` (перенос из выходного окна на его
  конец, включая переход через полночь), `needsRefill(remaining)`,
  `windowedSlots(settings, date)`, `expirationScheduling(settings, now)`,
  `snoozeUntil(now, minutes)`, `nextSupportReminderFire`, `resolveWeekendConfig`,
  `resolveWindowConfig`, нормализаторы. Старые ключи и `rescheduleStoredReminderAlarms`
  не менялись.
- В планировании: `supportReminderSlotItems` при валидном окне раскладывает напоминание в
  слоты `43010..43057`; `buildSupportWebPushJobs` применяет weekend-shift после quiet-часов
  и дедуплицирует ключи; `missedSupportReminders` учитывает weekend-shift (в т.ч. перенос
  со вчера через полночь); `syncSupportDiaryNativeReminders` снимает диапазон оконных id.
- `src/core/support-reminder-simulator.ts` (новый): `SchedulingSimulator` +
  `runSchedulingSimulation` — фейковое время, прогон N дней, срабатывания (reminder/snooze),
  предупреждения `refill`/`expiry`; полностью детерминирован (без `Date.now`/таймеров).
- UI: `SupplementComplianceCard.tsx` — бейджи `SupMedTimerBadges` («Заканчивается…»,
  «Истекает/Истёк срок годности»), опциональный проп `reminderSettings`;
  `SupportDiaryView.tsx` — блок `data-sup="medtimer-settings"` (остаток/порог/единица,
  срок годности, snooze, дни недели + окно выходных, окно-интервал + превью слотов),
  кнопка «Отложить на N мин» в пропущенном баннере, weekend-aware таймеры.
- `SUP_EXPIRY_WARN_DAYS = 7` — продуктовый порог предупреждения (не медицинский факт),
  вынесен в экспортируемую константу.
- Тесты: `support-reminders-medtimer.test.ts` (30), `sup-medtimer-ui.test.tsx` (6),
  существующие `support-reminders`/`sup-reminders`/`support-diary-logic` — зелёные.
- Ограничения (честно): нативные ежедневные повторы APK/Windows (`scheduleDailyReminders`)
  не умеют «будни/выходные» (weekend-режим применяется в web-push/пропущенных/таймерах/
  симуляторе); snooze в UI — таймер открытого приложения, после перезагрузки недоснузенное
  срабатывание не восстанавливается; CSV-экспорт истории доз не менялся (старый тест
  фиксирует заголовок).

## D-02 — аллергены «мои» + предупреждения

- `src/engines/allergen-match.ts` (новый, чистый): 15 общих аллергенов (EU 14 + гречка),
  нормализация (lower-case, ё→е, синонимы RU/EN), `matchAllergens` →
  `match | maybe_traces | clear | unknown` (пустые/мусорные теги → `unknown`, ложный бейдж
  не рисуется); `readMyAllergens` (профиль `unified-profile` → legacy `he_food_allergens`,
  только чтение); `syncAllergensForSavedProducts` (чистая) и `runSavedOffAllergenSync`
  (читает `he_off_cache`, пишет `he_off_allergen_sync_v1`) — только по кнопке.
- UI: `OffPassportBadges.tsx` — бейджи «Аллерген: …» / «Следы: …» (danger/warn);
  `BarcodeScanner.tsx` — аллергены/диета профиля прокинуты в обе ветки
  `OffPassportBadges`; `AddFoodPanel.tsx` — кнопка «Сверить аллергены сохранённых OFF»
  и строка результата.

## D-03 — OFF-теги и «подходит мне»

- `openfoodfacts.engine.ts`: в `PRODUCT_FIELDS` добавлены `ingredients_analysis_tags`,
  `additives_tags`, `additives_n`, `ecoscore_grade`; `normalizeProduct` парсит строку/
  массив/число, мусор не сохраняет.
- `off-passport.ts`: опциональные tri-state поля `vegan`, `vegetarian`, `palmOilFree`
  (true/false/unknown), `ecoScore` (a–e/unknown), `additives { count, tags }`; парсеры
  `parseEcoScore`, `parseAdditivesCount`, `parseOffTriState`, `parseOffAdditives`; мусор и
  конфликты тегов → `unknown` (бейдж не рисуется).
- `src/engines/off-match.ts` (новый, чистый): «подходит мне» — mandatory-фильтр (мои
  аллергены + vegan/vegetarian/gluten-free/dairy-free из профиля), необязательные сигналы
  весом 0.5 (пальмовое масло, Eco-Score, добавки), результат
  `match | unknown | no-match` + причины; без «рейтинга здоровья с потолка».
- UI: `OffPassportBadges.tsx` — бейджи vegan/vegetarian/palm-oil/Eco-Score/добавки и
  «Подходит вам / Не подходит / Недостаточно данных»; `AddFoodPanel.tsx` и `BarcodeScanner.tsx`
  — паспорт в обеих ветках штрихкода.
- Тесты: `allergen-match.test.ts`, `off-match.test.ts`, обновлён
  `openfoodfacts.passport.test.ts`, `off-passport-badges.test.tsx`,
  `addfood-off-passport.test.tsx`.

## D-04 — импорт рецепта из JSON-LD/HTML (schema.org), без сети

- `src/engines/studios/recipe-import.engine.ts` (новый, чистый): `extractRecipeCandidates`
  (`<script type="application/ld+json">`, JSON, `@graph`, массивы, `mainEntity`),
  `parseSchemaRecipe` (`Recipe`, `name`, `recipeIngredient[]`, `recipeInstructions` —
  строка / `HowToStep` / `HowToSection`, `recipeYield`, ISO-8601 `prepTime/cookTime/
  totalTime`, 11 полей `nutrition` с кДж→ккал и мг/г, `image`, category/cuisine),
  `parseRecipeImport` с честными ошибками, `parseSchemaIngredientLine` (г/кг/мл/л/шт/ст.л./
  ч.л./стакан/дроби; «2 яйца» → `pcs`), `buildRecipeDraftFromSchema(schema, yield?,
  nutritionBasis 'serving'|'total')`.
- UI `RecipeCreateModal.tsx`: блок «Вставить из JSON-LD/HTML (schema.org)» — textarea,
  «Разобрать», предпросмотр (название, выход, время, ингредиенты, шаги, КБЖУ на порцию),
  переключатель «КБЖУ в источнике на всё блюдо (÷ yield)», «Заполнить форму», ошибки.
  Сохранение и ключи (`he_recipes`/`he_user_recipes`) не менялись.
- Ограничение: `nutrition` schema.org по умолчанию трактуется как «на порцию» (стандарт);
  «на всё блюдо» — явным переключателем (надёжного признака в разметке нет).

## D-05 — «Пищевая ценность» + авто-КБЖУ из этикетки

- `diary/nutrition-label-parser.ts` (новый): парсер текста этикетки RU/EN (белки/жиры/
  углеводы/ккал/кДж, запятая/точка, пары кДж/ккал, «на 100 г» / «на порцию»),
  `LabelNutrition { basis: '100g'|'portion'|'unknown', kcal?, protein?, fat?, carbs?,
  satFat?, salt?, sugar?, portionGrams?, raw[] }`, `parseNutritionLabel`,
  `canScaleLabelToGrams`, `scaleLabelToGrams`; NaN/мусор → пустые поля, а не нули;
  для порции без массы масштаб не выдумывается.
- `diary/LabelNutritionPanel.tsx`: файл уже существовал (OCR-панель сканирования упаковки)
  — старый режим сохранён без изменений; добавлен второй режим по пропсу `onApply`:
  textarea, таблица «Пищевая ценность» своей вёрсткой (`<table>`, пустые поля «—»),
  нормировка на 100 г, кнопка «Подставить КБЖУ». Подключён в `RecipeCreateModal.tsx`
  (блок «КБЖУ из этикетки» → заполняет Ккал/Белки/Жиры/Углеводы формы).
- Тесты: `nutrition-label.test.tsx` (22: парсер + панель + интеграция модалки).

## Файлы

- Новые: `src/core/support-reminder-simulator.ts`, `src/engines/allergen-match.ts`,
  `src/engines/off-match.ts`, `src/engines/studios/recipe-import.engine.ts`,
  `src/ui/screens/NutritionScreen_parts/diary/nutrition-label-parser.ts` + тесты.
- Изменены: `src/core/support-reminders.ts`, `src/ui/screens/SupportScreen_parts/
  SupportDiaryView.tsx`, `SupplementComplianceCard.tsx`, `src/engines/off-passport.ts`,
  `src/engines/openfoodfacts.engine.ts`, `src/ui/components/BarcodeScanner.tsx`,
  `src/ui/screens/NutritionScreen_parts/diary/{OffPassportBadges,AddFoodPanel,
  RecipeCreateModal,LabelNutritionPanel}.tsx`.

## Проверки

| Команда | Результат |
|---|---|
| vitest (батчи волны 28, 11 файлов) | `B0: 4 files / 62 tests`, `B1: 5 files / 72 tests`, `B2: 2 files / 37 tests` — все passed (171 тест) |
| регресс воркеров (support-diary, openfoodfacts, barcode, recipe-to-diary, recipe-engine, user-recipes) | зелёные (см. отчёты воркеров: 50+3, 22, 27, 202) |
| `npx tsgo --noEmit -p tsconfig.json` | ошибок в файлах волны 28 нет (в прогоне были только: незавершённый на тот момент `src/core/reminders.ts` воркера D-13 и чужая WIP-ошибка `ProfileScreen_v2/ToolScreenShell.tsx(36,50)`) |
| `npm run verify:apk-design` | `OK: all APK design markers in place` |
| prettier `--check` (55 файлов волн 28–29) | `All matched files use Prettier code style!` |

## Остатки и риски

- Полный `npm run type-check` в среде с параллельными агентами периодически падал по OOM
  (`VirtualAlloc errno 1455`), не по коду; в состоявшемся полном прогоне ошибок в файлах
  волны 28 нет (остальные — незавершённый файл воркера D-13 и чужая WIP-ошибка).
- Браузерный визуальный QA новых блоков (medTimer-настройки, OFF-бейджи, импорт рецепта,
  этикетка) не проводился в этой волне — jsdom-тесты + `verify:apk-design`; визуальный
  свип этих блоков входит в финальную волну 33.
- D-01: нативные ежедневные повторы APK/Windows не поддерживают weekend-режим; snooze не
  переживает перезагрузку.
- D-02: строки интернет-поиска OFF мапятся в `FoodItem` без паспорта (бейджи аллергенов —
  в штрихкод-карточке и сохранённых OFF).
- D-03: «подходит мне» использует только те диетические предпочтения, что реально есть в
  профиле; значения тегов сверены на фикстурах, не на живом продукте (сеть в тестах не
  используется).
- D-05: `LabelNutritionPanel` — dual-mode (OCR-режим + новый текстовый), а не замена файла.
