# ТА/стронгмен планировщик — долгосрочный горизонт W27 (26.12.2026)

> Закрытие долгосрочного горизонта из `docs/TA-SM-PLANNER-TOP-DEVELOPMENT-PLAN-2026-12-25.md`:
> медиа для всех 121 упражнений, фильтры инвентаря/здоровья, быстрое продолжение сохранённого плана.

## Что сделано

1. **Медиа-пак для всех 121 упражнения ТА/стронга (без fallback-заглушек и без «палок»)**
   - Источник правды: `assets-src/exercise-media/` (154 файла, 14.75 MiB): 27 видео CC0 `namnq/workout-free-videos` v2.2.0 (MP4, без водяных знаков) + 127 WebP `LibreFitOrg/LibreFit` @ `d89aecaa` (2 кадра старт/финиш, у `Suitcase_Carry` 1 кадр — честно).
   - Карта покрытия: `src/data/exercise-media-map.ts` — **121/121** (28 упражнений с видео, 93 — 2 кадра; 58 помечены `variant: true` + `note` как базовая/вариантная демонстрация, показывается в подписи).
   - Манифест/хэши: `assets-src/exercise-media/manifest.json`, `SHA256SUMS`; TS-манифест `src/data/exercise-media-manifest.ts` (без внешних URL); бандл `src/data/exercise-media-bundle.ts` (154 уникальных пути, 27 видео + 127 WebP).
   - Синк/проверки: `scripts/sync-exercise-media.mjs` (`--from-repo`, `--check`, `--pull-upstream` по pinned URL с проверкой sha256), `public/exercise-media/` генерируется и в `.gitignore`; сборка запускает `npm run sync:exercise-media` (package.json: `sync:exercise-media`, `check:exercise-media`).
   - UI: `ExerciseMedia.tsx` — видео lazily (`IntersectionObserver`, muted/loop/playsInline/controls, `preload=metadata`), 2 кадра WebP (`loading=lazy`, `decoding=async`, фикс. размеры 520×344, alt), подпись с источником/лицензией и «не эталон техники», variant-примечание; встроено в карточку библиотеки (`StrengthExerciseLibraryScreen`).
   - Лицензии/атрибуция: namnq CC0-1.0 (AI-генерация); LibreFit README image declaration (AI-generated, provided without restriction / as is); код/бренд LibreFit не копировались; free-exercise-db не использован для фото.
2. **Фильтры библиотеки**: инвентарь (штанга/гантели/гиря/блок/тренажёр/эспандер/вес тела/стронг-снаряд/прочее), здоровье по существующей карте `isMobilityRestricted` (колено/плечо/поясница/бедро/запястье) и «без осевой нагрузки» (`isAxialLoadExerciseSS`) — с подписью «ориентир, не диагноз».
3. **Продолжить сохранённый план**: на шаге «Параметры» при сохранённом плане показывается карточка `plan-continue-card` с кнопкой `continue-plan` (≥44px, aria-label) → открывает шаг «План» (недели).
4. **Тесты/CI**: +3 файла (`exercise-media-manifest`, `ss-exercise-media-ui`, `ss-plan-continue`) и расширены проверки библиотеки (инвентарь/здоровье/медиа); CI TA/Strong-список дополнен нашими тестами.

## Проверки

- `npx vitest run` (5 файлов: media-manifest, media-ui, library engine/UI, plan-continue) → **18 тестов passed** (плюс регресс `ss-w23-two-paths-ui` 17 тестов — passed).
- `npm run type-check` (`tsgo --noEmit`) → без ошибок.
- `node scripts/sync-exercise-media.mjs --from-repo` → OK: 154 файла, 14.75 MiB; `--check` → OK: 121 упражнение, внешних URL в UI-данных 0.
- `npm run verify:apk-design` → OK.
- **Остаточный риск/окружение:** `e2e/ta-planner-smoke.mjs` дополнен проверкой медиа (kind/caption/кадры), но в этом проходе Playwright в окружении сменил требуемую ревизию Chromium (1234 vs установленная 1260; запуск через системный Chrome завис на `page.goto`). Прогон e2e нужно повторить после `npx playwright install chromium` (или `E2E_CHROME_PATH`); код e2e и медиа-ассеты к прогону готовы. Остальные целевые проверки зелёные.
