# UI v2 · Волна 33 — финал: R-05/R-06, S-04/S-05, полировка и итоговые проверки

Дата: 2027-01-02. Ветка `main`. Закрыты R-05, R-06, S-04, S-05 (MASTER-PLAN §1.1, §1.x), обновлён
`docs/DESIGN-V2.md` (дополнение волн 24–34), выполнены финальные проверки.

## R-05 — `VolumeOptimizerTab.tsx` (P3)

- Убраны 2 `any`: `upd(..., val: any, opts?)` → generic `<K extends keyof ProExerciseRow>(…,
  field: K, val: ProExerciseRow[K], …)`, `(cur as any)[field]` → типизированные `getRowField`/
  `setRowField`. Prettier-проход выполнен (файл уже был Prettier-clean — sha256 до/после совпал),
  фактический diff — только типы (+22 −3). Логика не менялась.
- Тесты `volume-*` (10 файлов / 89 тестов) зелёные.
- Осталось (вне R-05): 3 пре-существующих `any` в этом же файле (строки 369/370/375:
  `weakPoints`/`labAnalysis`/`profileEquipment`); латентный дефект `labAnalysis = profile.settings.labs`
  (сводка) в `labTrainingAdjust` (ожидает `LabCompositeResult`) — исправление изменило бы логику,
  вынесено в риски.

## R-06 — `StudioGymSummaryCard` и `QualityHub`: общий источник

- Новый `src/ui/screens/TrainingScreen_parts/useGymSummary.ts`: хук `useGymSummary` + чистые
  `readActiveGym`, `isDefaultGymProfile`, `gymSummaryParts`, `gymEquipmentLine` (state,
  storage-подписка, сводка/оборудование).
- `StudioGymSummaryCard.tsx` и `QualityHub.tsx` переведены на общий хук; разметка, `data-*` и aria
  не изменены. Дубли удалены (`+10 −53` и `+8 −49`).
- Тесты: новый `use-gym-summary.test.ts` + `quality-hub-gym`, `studio-gym-summary`,
  `program-share-ui` (шаринг программ не затронут), плюс 5 файлов потребителей
  `StudioGymSummaryCard` — зелёные (126 + 119 + 27).
- Вне R-06: `PlateCalcTab.tsx:73` содержит свою `readActiveGym` — кандидат на переиспользование.

## S-04 — `SRCBBScreen.tsx`: инвентаризация и план (без удаления)

- Отчёт-план: `docs/S-04-SRCBB-INVENTORY-2027-01-02.md`.
- Факты: `SRCBBScreen.tsx` (5 033 стр.) достижим — единственный импортёр `PlannerPlAuto.tsx` ←
  lazy `TrainingScreen.tsx` (Тренировки → Планирование → ПЛ-авто). `SRCBBScreen_parts`: 56 prod-файлов
  / 40 243 стр.: 42 shared с v2 (27 697 стр., включая SessionPlayer-семейство 28 файлов / 17 216 стр.,
  `TrainingPopups` 55 импортёров, `MacrocyclePanel` 6 659 стр.), 13 legacy-only (11 266 стр.),
  1 orphan `PeakingPanel` (1 280 стр., `@deprecated`).
- План: этап 1 — гард/заморозка роста; этап 2 — вынос shared с re-export и перевод ПЛ-авто на
  v2-инструменты (`PeriodizationHub`/`CycleCatalog`/`TaperPlannerTab`/`PeakingProtocolTab(s)`/
  `PlNormsCalcTab`/`ExecutionZone`) по паритет-чек-листу; этап 3 — архив/удаление только после нуля
  импортов. В этой волне ничего не удалялось и не перемещалось, маршрутизация не менялась.
- Риск (в отчёте): `TrainingScreen.tsx:1987` — смешанный импорт `SessionPlayer` (значение не
  используется, нужен только тип `PlayerDay`) — бандл/шаг этапа 2.
- Тесты: 7 файлов / 143 теста (focus-player, session-player-hardening, session-player-save-honesty,
  session-player-units, pl-plan-view, pl-competition-tab, pl-p2-data-hygiene) зелёные.

## S-05 — указатель на план

- В `AGENTS.md` (раздел «Working rules») добавлена строка: «Roadmap UI v2 и доноров (волны 16–34,
  R/S-серии, VBT, VX): `docs/MASTER-PLAN-2026-12-30.md`; отчёты волн — `docs/UI-V2-WAVE*-REPORT-*.md`.»
  Старые ссылки/скиллы не менялись.

## UI-W7 / полировка / документация

- `docs/DESIGN-V2.md` дополнен разделом «Дополнение 02.01.2027 — волны 24–34»: новые scoped-префиксы
  CSS (`.jts-*`, `.tp-*`, `.mv-*`, `.tstudio-daily-*`, `.tstudio-weekly-*`, `.tstudio-joints-*`,
  `.holiday-*`, `.label-nut-*`, `.lab-arch-*`, `.sup-plasma-*`, `.lib-*`), медиа-паки VX и проверки.
- Новые UI-блоки волн 24–34 используют только токены/существующие классы (проверено guard-тестами
  `studio-legacy-style-guard`, `verify:apk-design`, `design-tokens-v2` и профильными тестами);
  сырые hex/градиенты/`!important`/нативные select/checkbox в новых файлах не добавлялись.
- `e2e/a11y-axe-audit.mjs` (D-23) на собранном приложении: 5 экранов — только `meta-viewport`
  (moderate, `index.html` вне области); `e2e/perf-lighthouse.mjs`: тёплый прогон LCP 1312–1816 мс,
  CLS 0.

## Финальные проверки (02.01.2027)

| Команда | Результат |
|---|---|
| `npx tsgo --noEmit -p tsconfig.json` | exit 0 |
| `he-verify.exe apk-design` | `OK: all APK design markers in place` |
| `he-verify.exe biomechanics` | OK (`0 Python files · 68 prod-файлов …`) |
| `npm run test:biomechanics` | 38 файлов / 786 тестов passed |
| vitest батчи волн 32–34 (24 файла) | 56 + 86 + 55 + 78 = **275 тестов passed** |
| prettier `--check` (48 файлов волн 32–34) | `All matched files use Prettier code style!` |
| `node scripts/motion-gauntlet.mjs --json` | ok: 24/24 spec, 375 движений, 0 errors / 0 warnings / 27 infos |

## Честные ограничения

> **Доработка 02.01.2027 (волна 35, `UI-V2-WAVE35-LEFTOVERS-REPORT-2027-01-02.md`):** закрыты `SessionPlayer`
> `vlQuality`/`detectionRate`, `PlateCalcTab` (`readActiveGym`), `VolumeOptimizerTab` (3 `any` + дефект
> `labAnalysis`), долг `date-canon` (4 → 0), все guard-тесты (включая `athletic-design-guards`,
> `profile-w2b-emoji-free`, `apk-w2d-screens`), S-04 этап 1 (Rust-гард `verify:srcbb` + маркеры + `import type
> PlayerDay`), а также выполнен браузерный визуальный QA волн 28–34 (52/52 шагов × 4 матрицы, 0 ошибок).
> Полный репозиторный UI-W7-свип остаётся за APK-дорожкой (Lane A, APK-V4/V5).

- **Полный репозиторный UI-W7-свип** (сплошная замена тысяч эмодзи в легаси-файлах, 4 709
  `!important`, 40 910 inline-стилей по всему легаси) в этой волне не выполнялся: он относится к
  APK-дорожке (`docs/FINAL-MASTER-PLAN-2027-01-02.md`, слоты 3–7) и чужим файлам; в наших волнах
  новые/изменённые поверхности — без эмодзи/сырых стилей (guard-тесты зелёные).
- **Браузерный визуальный QA** новых блоков волн 28–34 (все доноры D/VBT/VX) не проводился в этой
  среде: проверки — jsdom-тесты (более 2000 тестов по волнам), axe на 5 экранах, guard-скрипты,
  `tsgo`. Визуальный свип этих блоков — задача следующего QA-прогона на живом dev/APK.
- 3 пре-существующих `any` в `VolumeOptimizerTab.tsx` и латентный дефект `labAnalysis`
  (`profile.settings.labs` vs `LabCompositeResult`) — не исправлялись (вне R-05, изменили бы логику).
- `PlateCalcTab.tsx` — собственная `readActiveGym` (вне R-06).
