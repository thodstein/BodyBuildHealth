# UI v2 · Волна 32 — VBT (окно биомеханики): V-01…V-05

Дата: 2027-01-02. Ветка `main`. Окно биомеханики: закрыты V-01 (quality-gate трекинга/калибровки),
V-02 (единый скоростной слой: MPV, один реестр MVT, скоростной e1RM), V-03 (устойчивая сегментация
повторов), V-04 (set-level VBT-отчёт в видео-хаб/ПЛ-студию, профиль жима), V-05 (эталонные
сценарии CV-стека). Загружены навыки `biomechanics-cv-video`, `biomechanics-engine`,
`biomechanics-motion-sim`, `body-map`.

## V-01 — Quality-gate трекинга и калибровки

- `cv-bar-tracker.ts`: `scaleFromDiscSamples(diametersPx, opts?)` — медиана, IQR-разброс, диапазон
  мм/px, n сэмплов, опц. кросс-чек по 50 мм рукаву (расхождение ≤20 %), предупреждения (сэмплов <5,
  spread >12 %, вне 0.5–3.0 мм/px) — ориентиры VBT-ТЗ помечены как эвристики; `scaleFromDisc`
  не изменён. `trackBarHybrid` (`auto`) собирает диаметры диска по первым кадрам
  (`discCalibFrames`, деф. 30) → `calibrationSamples`; `tap` — односэмпловая калибровка.
- `cv-pipeline.ts`: `CvAnalysisResult.trackQuality = { detectionRate, occludedPct, meanConfidence,
  spreadPct, sourceMix, gapCount }`; калибровка диска по массиву (`discDiametersPx`,
  `sleeveDiameterPx/Mm`), приоритет диск → рост; проброс `trackQuality`/`detected` в `analyzeVbt`;
  предупреждения: `detectionRate < 0.7` («Качество трекинга низкое: обнаружено N% кадров (< 70%) —
  метрики могут быть ненадёжны»), мало сэмплов/spread/диапазон/кросс-чек, `unanalyzed`-повторы.
- `vbt.ts`: `TrackQuality`, `VbtSummary.trackQuality?`, `VbtOptions.gapLimitFrames?`,
  `unanalyzedRepCount?`; серия пропусков >5 кадров → повтор `unanalyzed` (остаётся в `reps`,
  исключается из агрегатов сета).
- UI `BiomechanicsVideoPanel.tsx`: карточка `biomech-track-quality` (Detection %, Occluded %,
  Mean confidence, Gaps, Calibration spread) + предупреждение `biomech-track-quality-low` при
  `detectionRate < 0.7`; RU/EN через `L()`.

## V-03 — Устойчивая сегментация повторов

- `vbt.ts`: слияние CONC-интервалов через паузу/реверс < 0.18 с (`VBT_MERGE_PAUSE_SEC`); min ROM
  по slug `minRomForSlug` (bench/жим 0.15 м, squat/присед 0.25 м, deadlift/тяга 0.30 м, иначе 0.03 м);
  «дамп» `< −2.5 м/с` ≥3 сэмпла → `dumpFlag` (`VBT_DUMP_VELOCITY_MPS`); опциональный
  prominence-детектор (`prominenceDetector`, 0.6×min_disp, 20/40 см, ≥0.5 с, по умолчанию выкл).
- Исправлен `bottomIdx`: при ECC→CONC без PAUSE нижняя точка — `concStart` (ранее `eccStart`,
  что давало мусорные «повторы»). Golden-числа существующих тестов не менялись и зелёные.

## V-05 — Эталонные сценарии CV-стека (TS/Vitest, без Python)

- `src/engines/biomechanics/__tests__/cv-reference-scenarios.test.ts` (15 тестов): «падающий блин»
  (a ≈ 9.81 ±5 %), «50 см → ROM ±2 см» (49.9 см), «5 репов = 5» (+шум ±0.15 см), «MCV убывает, VL>0»,
  V-03 merge/ROM/dump/prominence, V-01 `scaleFromDiscSamples`, trackQuality, unanalyzed,
  detectionRate < 0.7. Ассетов в APK нет (только синтетика).

## V-02 — Единый скоростной слой

- `vbt.ts`: `VbtRep.mpvMps` (+`mpvFallback`) — средняя скорость до первого кадра с
  `a < −9.81 м/с²` после пика (нет торможения → MPV = MCV + флаг); `VbtSummary.mpvMps` (среднее по
  валидным репам), `mpvFirstMps?`.
- Один реестр MVT: `minVelocityThresholdFor(slug)` делегирует в `mvtForLift` (`pro/vbt.engine.ts`,
  без цикла; канон — `pro/vbt.engine.ts`); `vbtLiftForSlug`/`vbtLiftFromMvt`. Осознанные изменения
  порогов: deadlift 0.20→0.16, row 0.25→0.20 (bench 0.15, ohp 0.15, default/squat 0.25 прежние).
- Одиночный e1RM: `estimateOneRmFromVelocity` переведён с якоря «0.7 м/с → 60 %» на
  `pctForVelocity` (`LOAD_VELOCITY_PROFILE`), возвращает `method` и `r2` (`VbtSummary.estimateR2`);
  bench 100 кг @0.5 м/с → 128.7 кг, squat 100 @0.5 → 113.8 кг (зафиксировано в тесте).
- `video-hub-bridge.ts` + `strength-history.engine.ts`: `e1rmVelocityKg` /
  `e1rmVelocityMethod` (`LVP`/`VELOCITY_SINGLE`/`NONE`) / `e1rmVelocityR2` рядом с формульным
  `e1rmKg` (не перетирается), `mpvMps`, `vlByMcvPct`; при отсутствии скоростных данных новые
  ключи не появляются.
- `VBTCalcTab.tsx`: подписи источника e1RM (личный LVP с r² / одиночная по `LOAD_VELOCITY_PROFILE`
  / формульная 1RM), MPV и шкала LVP, MVT из `mvtForLift`; таблица LVP помечена «канон
  `pro/vbt.engine.ts`; MVT vbtcoach — ориентир».

## V-04 — Set-level VBT-отчёт и профиль жима

- `cv-rep-analysis.ts`: VL разделён — `vlByMcvPct` (primary) и `vlByPeakPct` (по пиковой скорости)
  в `RepFatigueDriftPoint`/`RepFatigueSummary` (старые поля сохранены); `RepTimings.pauseMs` +
  `pauseVelocityMps`; `RepAnalysis.tempoLabel` (`formatRepTempoLabel`, формат
  `lower-stretch-pull-squeeze`, например `1.6-0.3-0.8-0.4`); метрики паузы в чек-листе.
- `src/data/biomechanics/video-analysis-profiles.json`: 5-й профиль `barbell_bench_press_flat`
  (алиасы `bench_press`, `competition_bench_press_paused`) — только 2 правила с источником
  (`docs/BIOMECHANICS-TZ-ADDENDUM-2026-12-27.md`: `pauseMs >= 500`, `pauseVelocityMps <= 0.02`),
  `illustrativeThresholds: false`; 4 прежних профиля не тронуты.
- `video-hub-bridge.ts`: `VideoHubSyncedResult` + `mpvMps`, `e1rmKg`, `e1rmMethod`, `e1rmVelocityKg`,
  `e1rmVelocityMethod`, `e1rmVelocityR2`, `trackQuality`, `tempoLabel`, `vlByMcvPct`, `vlByPeakPct`,
  `vlQuality`; `deriveVideoHubVbtFields(cvAnalysis)`, `vlQualityFromTrackQuality`,
  `publishVideoHubResult(..., { cvAnalysis })` выводит поля, не перетирая формульный e1RM.
- `pl-vbt-loop.engine.ts`: VL принимается только с флагом качества: `vlQuality: 'low'|'unknown'`
  (или `detectionRate < 0.7`) → VL не используется в решении (порог/тренд/шаг), помечается
  `vlIgnored` + `vlQualityNote`; без флага — прежнее поведение (`ok`).
- `VBTCalcTab.tsx`: блок «Последний видео-разбор» (read-only `he_cv_reports`, live по событию):
  MPV, e1RM + метод/r², формульная рядом, VL по MCV и по пику, темп, trackQuality, пометка
  «по видео-разбору», предупреждение low/unknown VL; пусто → «Видео-разборов пока нет».
- Follow-up лида: `BiomechanicsVideoPanel.tsx` `handlePublishCvToHub` теперь передаёт
  `cvAnalysis: result` (новые поля реально попадают в хаб); `cv-pipeline.ts` `oneRmEstimateKg`
  считает по slug-aware MVT/профилю (`minVelocityThresholdFor(exercise.slug)` + `slug` в `lvp`).

## Файлы

- Новые: `src/engines/biomechanics/__tests__/cv-reference-scenarios.test.ts`,
  `src/engines/biomechanics/__tests__/vbt-unified.test.ts`,
  `src/engines/cv/__tests__/video-hub-bridge.vbt.test.ts`,
  `src/ui/screens/TrainingScreen_parts/__tests__/vbt-calc-tab.test.tsx`.
- Изменены: `vbt.ts`, `cv-bar-tracker.ts`, `cv-pipeline.ts`, `cv-rep-analysis.ts`,
  `video-hub-bridge.ts`, `strength-history.engine.ts`, `pl-vbt-loop.engine.ts`,
  `video-analysis-profiles.json`, `VBTCalcTab.tsx`, `BiomechanicsVideoPanel.tsx`,
  тесты (`cv`, `cv-rep-analysis`, `engine`, `strength-history`, `pl-vbt-loop`,
  `biomechanics-video-studio`).

## Проверки

| Команда | Результат |
|---|---|
| `npm run test:biomechanics` (после всех правок, вкл. follow-up лида) | **38 файлов / 786 тестов passed** |
| `npx tsgo --noEmit -p tsconfig.json` | exit 0 (39 с) |
| `he-verify.exe biomechanics` | OK: `0 Python files · 68 prod-файлов без заглушек/Math.random` · каталог 69 упражнений · GLB/HQ/HMR OK |
| `he-verify.exe apk-design` | `OK: all APK design markers in place` |
| prettier `--check` | clean (все изменённые/новые файлы) |

## Остатки и риски (честно)

- ПЛ-студия (`SessionPlayer`) не прокидывает `vlQuality`/`detectionRate` из видео-разбора в
  `adviseVBTNextSet` — ручной ввод скорости считается `ok` (обратная совместимость); low-VL из
  видео игнорируется в `pl-vbt-loop.engine`, но UI плеера требует отдельной проводки.
- MPV: определение «до первой фазы торможения a < −9.81 после пика» — общепринятый VBT-ориентир
  (помечено в коде); при отсутствии торможения MPV = MCV с флагом `mpvFallback`.
- `estimateOneRmFromVelocity` одиночная оценка теперь по групповому `LOAD_VELOCITY_PROFILE`
  (ориентир, не персональный замер; r² только у LVP).
- V-05 — синтетика (идеальные треки); реальные видео не прогонялись.
- Визуальный браузерный QA карточки `biomech-track-quality` и блока «Последний видео-разбор» не
  проводился (jsdom-тесты + guard).
