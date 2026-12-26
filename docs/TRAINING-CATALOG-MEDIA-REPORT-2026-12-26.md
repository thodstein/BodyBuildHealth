# Медиа основного каталога тренировок — отчёт о выполнении (26.12.2026)

**План:** `docs/TRAINING-EXTERNAL-SOURCES-ANALYSIS-PLAN-2026-12-25.md` (§5 P0/P1/P2, §6 проверки).
**Контекст:** продолжение после обрыва: сначала закоммичена вторая волна ТА-медиа (MoveKit/Gym visual,
121 упр.), затем выполнен P0 для основного каталога (Exercise Lab / BB-план).

## Что сделано

### 1. ТА/стронг (завершение прерванной волны)
- `feat(ta-planner): MoveKit/Gym visual 3D media for 121 exercises (motion 93 -> 28)` — `assets-src/exercise-media/`
  (28 namnq + 61 movekit + 4 gymvisual + 28 motion), `scripts/sync-exercise-media.mjs`,
  `scripts/build-exercise-media-data.mjs`, `src/data/exercise-media-*`, `ExerciseMedia.tsx` (strength-sport),
  тесты, `e2e/ta-planner-smoke.mjs`.
- `docs(training-media): ...` — план, отчёт TA, навык `biomechanics-video-content`.

### 2. Основной каталог — P0-1/P0-2/P0-3/P0-4/P0-5
- **Ассеты:** `assets-src/exercise-catalog-media/` — 159 упражнений каталога:
  - **106** — видео `namnq` (CC0-1.0, MP4 1280×720, sha256 из v2.2.0), маппинг v1 (slug → catalogId);
  - **53** — пары фото LibreFit (2 кадра WebP, max-side 560, q72, 105 файлов; для упражнений без видео);
  - `manifest.json` v1 (bytes/sha256/width/height/durationSec/sourceUrl/license/attribution), `SHA256SUMS`.
  - Вес: 44,5 МБ (видео 43,8 + фото 0,6); бандл `public/exercise-catalog-media` = 44,39 MiB (в `.gitignore`).
- **Скрипты:** `scripts/sync-exercise-catalog-media.mjs` (`--from-repo`/`--check`/`--pull-upstream`),
  `scripts/build-exercise-catalog-media-data.mjs` (TS+SHA из манифеста, `--check`); `package.json`:
  `sync:exercise-catalog-media`, `check:exercise-catalog-media` (в `build`/`vercel-build`).
- **Данные:** `src/data/exercise-catalog-media.ts` (159 записей + 211 метаданных ассетов, без URL),
  `src/data/exercise-biomech-3d-map.ts` (26 catalogId → slug 3D-каталога биомеханики).
- **UI:** `src/ui/screens/TrainingScreen_parts/ExerciseMedia.tsx` — приоритет: видео namnq → 2 кадра LibreFit →
  `BbExerciseIllustration`; lazy (IntersectionObserver), muted/loop/playsInline/preload=none, fallback по ошибке,
  подпись «не эталон техники» + источник; чип «3D-разбор» (deep-link `biomechanics_lab`). Встроен в
  `ExerciseLabTechnique.tsx`, `ExerciseLabCatalog.tsx`, `bb-step-plan.tsx` (резолв по имени упражнения).
- **Синк:** `.github/workflows/sync-exercise-media.yml` (cron 1×/нед + dispatch → `--pull-upstream` → PR).
- **P0-5:** `docs/SPEEDIANCE-MCP-USAGE.md` (внешний MCP, не встраивать; офлайн-импорт — P1-3).
- **Тесты:** `src/data/__tests__/exercise-catalog-media.test.ts`, `src/ui/screens/TrainingScreen_parts/__tests__/bb-exercise-media.test.tsx`,
  обновлён source-guard `bb-wave-2026-12-21.test.tsx` (bb-step-plan → `<ExerciseMedia exerciseName={e.name}`).

## Проверки

| Проверка | Результат |
|---|---|
| `node scripts/build-exercise-catalog-media-data.mjs --check` | OK: 211 ассетов, 159 упражнений |
| `node scripts/sync-exercise-catalog-media.mjs --check` | OK: 159 упражнений, бандл 211 файлов 44.39 MiB, внешних URL 0, TS/SHA синхронны |
| `npm run type-check` | EXIT 0 |
| `npm run verify:apk-design` | OK |
| `npx prettier --check` (новые/изменённые файлы) | OK |
| Точечный vitest | **PASS**: 5 файлов / 44 теста (`bb-wave-2026-12-21` 15, `bb-catalog-consistency` 15, `bb-exercise-media` 7, `exercise-catalog-media` 3, `bb-interactive-2026-12-21` 4); + `exercise-media-manifest` 5 + `exercise-catalog-media` 3 (8/8). Найдены и исправлены: `exercise-biomech-3d-map` (убран catalogId `clean`, которого нет в каталоге), `act()` в lazy-тесте, movekit-каст в TA-тесте manifest |
| `npm run type-check` / `type-check:tests` | main EXIT 0; `type-check:tests` — ошибки только в чужих файлах (ARM-тесты), в наших чистых |
| `npm run build` | **EXIT 0**, `✓ built in 18m 28s`; PWA precache 364 entries 94,8 MiB; `dist` 348,4 MB / 840 файлов (`dist/exercise-catalog-media` 211 файлов 44,4 MB, `dist/exercise-media` 183 файла 31,5 MB) |
| Браузерный QA (видеоплеер, 390×844 / 1440×900) | **частично**: preview 127.0.0.1, приложение грузится (0 pageerror; только внешний шум supabase/404), клик «Тренинг» → «Интеллект тренировки» → «Лаборатория упражнений» работает; интерактивный прогон видео/фото в каталоге (`.lib-search` → карточка → `<video>`/фото) в headless не доведён до конца — перепроверить вручную/повторным прогоном |

## Осталось (P1/P2)

- P1-1: полный маппинг 920 LibreFit → 681 FULL + 94 ARM, новые упражнения (free-exercise-db Unlicense).
- P1-2: UX-паттерны LibreFit (фильтр-чипы/вкладки) — не делались.
- P1-3: офлайн-импорт Speediance JSON (`speediance-import.engine.ts`) — не делался.
- P2: GIF-резерв hasaneyldrm, MCP для агентов, curated memory, полный перевод инструкций.
