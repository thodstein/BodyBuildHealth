# Биомеханика · 3D и видео: инструменты, навыки и редактор 3D-роликов (27.12.2026)

Задача: проанализировать имеющиеся инструменты/навыки для 3D, создания и редактирования видео (особое внимание —
биомеханика), подобрать инструменты с GitHub или создать свои, чтобы можно было делать/редактировать 3D-ролики:
менять положение локтей/туловища, динамику и траекторию упражнения, увеличивать тумбу при зашагивании — качественно
и офлайн, в web/APK.

## 1. Критерии приёмки

| #   | Критерий                                                                                                            | Чем доказано                                                                                   |
| --- | ------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| 1   | Инвентаризация существующих 3D/видео-инструментов и навыков, разрыв относительно запроса                            | этот документ §2–§3 + `project_route`                                                          |
| 2   | Обзор GitHub/npm-кандидатов с лицензиями и решением adopt/reject                                                    | §4 (метаданные GitHub API/npm получены 27.12.2026)                                            |
| 3   | Редактируемый 3D-клип: положение локтя/туловища/суставов, динамика, траектория, высота тумбы                        | `src/engines/biomechanics/clip-edit.ts`, `clip-edit.test.ts` (15), `biomechanics-clip-editor.test.tsx` (8) |
| 4   | Асимметричные (LEFT/RIGHT) кривые — зашагивание одной ногой                                                         | `side` в `full-body.ts` + `full-body.test.ts` (42, +5 новых), `step-up.spec.json`             |
| 5   | 3D-сцена: риг + тумба-оборудование + перенос таза; тумба — не заглушка вместо анатомии                              | `BiomechanicsFullBody3D.tsx` (`equipmentBox`, `rootOffset`, `capture`, `onSceneReady`)         |
| 6   | UI-редактор «3D-ролик» в Биомеханика-лаборатории + экспорт видео/PNG/JSON локально                                  | `BiomechanicsClipEditor.tsx/.css`, секция `clip` в `BiomechanicsLabHub.tsx`                    |
| 7   | Офлайн/детерминизм/PULL-only/без выдуманной физиологии; честные fallback-и                                           | guard `verify:biomechanics`, тесты детерминизма, `assumptions`/`limitations` в спеке           |
| 8   | Зелёные проверки                                                                                                    | `npm run type-check`, `test:biomechanics` 28 файлов / 547 тестов (история итерации 15; в итерации 16 — 32 файла / 606 тестов; итерация 17 — 33 файла / 640 тестов, guard 67 prod, см. раздел ниже), `verify:biomechanics`, `verify:apk-design`, валидаторы спек |
| 9   | Навык + память                                                                                                      | `.opencode/skills/biomechanics-clip-editor/SKILL.md`, обновления `biomechanics-motion-sim` / `biomechanics-3d-ui`, `project.learn` |

## 2. Что уже было (инвентаризация)

### 3D-стек

| Инструмент | Где | Что умеет |
| --- | --- | --- |
| `three@0.160.x` (MIT) + GLTFLoader + MeshoptDecoder | `package.json`, `BiomechanicsFullBody3D.tsx`, `Biomechanics3DView.tsx`, `BiomechanicsOpenAnatomy3D.tsx` | WebGL2 PBR, риг, анатомия, OrbitControls |
| Риг `anatomy_athlete.glb` | `public/models/` (2.44 МБ, 35 костей, 107 `muscle_*`, 109 sub-mesh) | Поза из `FullBodyFrame` (`computeFullBodyPose`), кости/мышцы/скин |
| HQ Open Anatomy 3D | `open-anatomy-{male,female}.glb` (7.61/8.13 МБ, 147 структур / 41 группа мышц, CC BY 4.0) | Статичная анатомия + Heatmap по 41 группе, raycast |
| `BiomechanicsFullBody3D` | `src/ui/screens/TrainingScreen_parts/` | Кинематика 35/107 по фазам, Heatmap, линии тяги PULL, ЦМ, подписи, орбита, dispose |
| Motion Studio (`BiomechanicsMotionSim`) | тот же каталог | 5 табов, HQ/Кинематика/SVG-фолбэк, таймлайн, фазы, график, 101 кадр `simulateFullBodyCurve` |
| 3D-вьюер упражнений (`Biomechanics3DView`) | тот же каталог | Legacy `SimulationFrame` (7 суставов/32 упражнения), силы/GRF, траектория, Ghost, слои, HUD |
| TalkToFit 3D (MIT) | `talktofit-player/`, `public/biomechanics/talktofit/` | 29 клипов, 2 рига, 33 оборудования, живая 3D-анимация 32 упражнений |
| Движок полного тела | `src/engines/biomechanics/full-body.ts` | `FullBodyMotionSpec`, 35 суставов/8 регионов, 107 пучков, PULL, ЦМ, контакты, валидатор |

### Видео-стек

| Инструмент | Где | Что умеет |
| --- | --- | --- |
| Видео-студия CV | `BiomechanicsVideoPanel.tsx` + `Stage` + `Overlay` + `Studio.css` | Импорт MP4/MOV, MediaPipe Pose 33 точки (local WASM), VBT, дефекты, Split-Screen 3D, live VBT |
| Burn-in видео | `recordBurnInCanvas` в `BiomechanicsVideoPanel.tsx`; `recordBurnInVideo` в `export.ts` | `canvas.captureStream` + `MediaRecorder`, 960×540/30 FPS, mp4→webm, отмена, гонки запусков |
| Экспорт телеметрии | `src/engines/biomechanics/export.ts` | JSON/CSV/SVG/PDF/PNG, `shareBiomechFile` (APK: Documents+Share; web: Blob) |
| Позы и позы-оценка | `BiomechanicsPosesPanel.tsx`, `poses.ts` | 9 поз, измерения без вердикта, экспорт JSON/CSV |
| Видео-контент упражнений | `public/exercise-media/` (183 файла, 32.12 MiB), `scripts/sync-exercise-media.mjs` | Локальные клипы/постеры, лицензии/атрибуция, офлайн |

### Навыки (до задачи)

`biomechanics-motion-sim`, `body-map`, `biomechanics-engine`, `biomechanics-cv-video`, `biomechanics-anatomy-content`,
`biomechanics-scoring-rehab`, `biomechanics-testing-qa`, `biomechanics-data-export`, `biomechanics-3d-ui`,
`biomechanics-safety-medical`, `biomechanics-integrations`, `biomechanics-i18n`, `biomechanics-video-content`,
`biomechanics-clip-editor` (новый), `asset-sync`, `ui-design`, `app-design-quality`, `research`, `orchestration`.

## 3. Разрыв (что мешало запросу)

1. **Нет параметрического редактирования клипа.** `FullBodyMotionSpec` — статичная спека: нельзя на лету менять кривую
   сустава (локоть/туловище), длительность, паузу, траекторию таза.
2. **Нет асимметрии LEFT/RIGHT.** Одна кривая сустава применялась к обеим сторонам → нельзя смоделировать зашагивание
   одной ногой, выпад, жим одной рукой (в `straight-punch` асимметрии по суставам тоже не было — только по ролям).
3. **Нет клипа-зашагивания и оборудования-тумбы.** В каталоге 32 упражнения без зашагивания; `equipment_atlas.glb`
   содержит только гриф/диск/гантель/скамью/блок; в 3D-сцене нет тумбы и переноса таза (root motion).
4. **Нет экспорта 3D-клипа в видео с HUD.** Burn-in умел только 2D-оверлей поверх реального видео/синтетической
   сцены; 3D-сцену (WebGL) в файл не записывали.
5. **Нет 3D-редактора как UI-инструмента** и навыка, который бы связывал «параметры клипа → 3D-сцена → видео».

## 4. GitHub / npm-ландшафт (проверено 27.12.2026)

Метаданные — GitHub REST API (`/repos/...`) и npm registry (`/latest`) на 27.12.2026. Звёзды/дата пуша — снимок на
эту дату. Решение — с учётом offline-first/APK WebView, размера бандла и того, что в проекте уже есть Three.js-рендер.

| Репозиторий / пакет | ★ | Лицензия | Push / версия | Решение | Причина |
| --- | ---: | --- | --- | --- | --- |
| `mrdoob/three.js` | 122 846 | MIT | 2026-12-26; npm 0.188.0 | **используем** (0.160.x) | Уже рендер проекта; обновление — отдельная задача, не в этой волне |
| `cihataykas/talktofit-3d-exercises` | 1 024 | MIT | 2026-12-24 | **используем** | Уже интегрирован (29 клипов, риг, 33 оборудования) |
| `open-anatomy-3d` (npm) | — | MIT AND CC-BY-4.0 | npm 0.1.0, 15.8 МБ unpacked | **используем** | HQ-анатомия 147/41, CC BY 4.0, атрибуция на месте |
| `google-ai-edge/mediapipe` | 38 350 | Apache-2.0 | 2026-12-25; tasks-vision 1.5.0 | **используем** | Pose 33 точки офлайн-WASM (в проекте 1.0.1) |
| `remotion-dev/remotion` | 81 755 | NOASSERTION (Remotion License) | 2026-12-25 | отклонено | Не OSI-лицензия для бизнеса, React-рендер через headless Chrome/browser — вне WebView/APK |
| `motion-canvas/motion-canvas` | 21 689 | MIT | 2026-07-02 | не сейчас | Мощный motion-design, но тянет свой редактор/среду сборки; наши сцены уже Three.js + canvas |
| `redotvideo/revideo` | 4 316 | MIT | 2026-07-15 | не сейчас | Программное видео на Node/React, нужен сервер/рендер-ферма; offline APK — нет |
| `theatre-js/theatre` | 13 447 | Apache-2.0 | 2024-08-14 | **идея взята** | Концепт keyframe-инспектора; сам редактор тяжёлый и давно не обновлялся — реализовали свой scoped-редактор |
| `ffmpegwasm/ffmpeg.wasm` | 18 122 | MIT (сборка FFmpeg — LGPL/GPL) | 2026-12-23; `@ffmpeg/ffmpeg` 0.13.0 | не сейчас | +20–30 МБ WASM и лицензионные вопросы кодеков; MediaRecorder уже работает в WebView |
| `Vanilagy/mediabunny` | 7 707 | MPL-2.0 | 2026-12-16; npm 1.66.8, 12.0 МБ | **кандидат на будущее** | WebCodecs-муксинг/конвертация для покадрового детерминированного экспорта MP4 |
| `Vanilagy/mp4-muxer` | 621 | MIT | 2025-09-21; npm 5.2.2, ~156 КБ | **кандидат на будущее** | Лёгкий MP4-муксер (WebCodecs) — если понадобится кадр-в-кадр MP4 |
| `Vanilagy/webm-muxer` | 341 | MIT | 2025-07-03; npm 5.1.4, ~148 КБ | **кандидат на будущее** | То же для WebM |
| `hughfenghen/WebAV` | 2 108 | MIT | 2026-01-10 | не сейчас | WebCodecs SDK монтажа; для нашей задачи хватает MediaRecorder-композита |
| `heygen-com/hyperframes` | 114 505 | Apache-2.0 | 2026-12-27 | наблюдать | Новый AI-видеоредактор (Claude Code/Codex-пайплайн); тяжёлый стек, не для WebView |
| `BabylonJS/Babylon.js` | 26 820 | Apache-2.0 | 2026-12-27 | отклонено | Второй 3D-движок при уже работающем Three.js-рендере/риге — дублирование и вес |
| `pmndrs/drei`, `pmndrs/three-stdlib` | 10 356 / 865 | MIT | 2026-12-08 / 2026-06-26 | не нужны | Проект не на react-three-fiber |
| `google/model-viewer` | 8 482 | Apache-2.0 | 2026-12-23 | не нужен | Свой WebGL-вьюер уже есть |
| `pixiv/three-vrm` | 2 424 | MIT | 2026-12-22 | не нужен | VRM-аватары, у нас собственный риг/GLB |
| `opensim-org/opensim-core` | 1 191 | Apache-2.0 | 2026-12-27 | отклонено | C++/Java/Python desktop/CLI, не встраивается в WebView; `OpenSim/OpenSim` (305★) — другой проект (виртуальные миры) |
| `opensim-org/opensim-moco` | 73 | Apache-2.0 | 2025-04-10 | отклонено | Оптимальное управление, только desktop |
| `google-deepmind/mujoco` | 19 307 | Apache-2.0 | 2026-12-23 | не сейчас | Физика/контакт, не рендер-редактор; для модели «стопа–тумба» можно рассматривать позже |
| `yuhonas/free-exercise-db` | 2 304 | Unlicense | 2026-12-24 | данные/справочно | Каталог упражнений; не про рендер |
| `movekit-dev/exercise-database` | 522 | CC-BY-4.0 | 2026-12-24 | наблюдать | 711+ 3D-анимаций (MoveKit), лицензия CC-BY-4.0; видеоклипы MoveKit ранее отклонены (watermark), данные — возможный источник |
| `AssiamahS/opengym3d` | 36 | MIT | 2026-09-15 | наблюдать | Маленькая 3D-библиотека упражнений (Blender→Three.js); TalkToFit уже покрывает нашу потребность |
| `robin38n/human-muscle-rig` | 58 | MIT | 2026-12-26 | наблюдать | Риг мышц человека (male/female); наш `anatomy_athlete.glb` + HQ Open Anatomy уже закрывают задачу |
| `designcombo/react-video-editor` | 1 859 | NOASSERTION | 2026-06-30 | отклонено | Построен на Remotion → та же лицензионная проблема |
| `wger-project/wger` | 7 463 | AGPL-3.0 | 2026-12-26 | отклонено | AGPL-3.0 + серверный трекер, не нужен |

**Вывод по GitHub.** Ни один внешний «видеоредактор» не даёт лучшего соотношения «качество/офлайн/APK», чем связка
уже имеющегося Three.js-рендера, полного тела и `MediaRecorder`-композита. Взято:
1. идея keyframe-инспектора (Theatre.js / Motion Canvas) → собственный лёгкий редактор параметров клипа;
2. `mp4-muxer`/`webm-muxer`/`mediabunny` — зафиксированы как путь к кадр-в-кадр MP4 через WebCodecs, когда/если
   MediaRecorder-тайминг окажется недостаточным (лицензии MIT/MPL-2.0 совместимы);
3. внешние данные/риги (MoveKit database, human-muscle-rig) — только как источник вдохновения/данных, не как
   зависимость (офлайн-бюджет APK и лицензии/атрибуция уже учтены в существующих ассетах).

## 5. Что реализовано

### 5.1 `side`-кривые полного тела (`src/engines/biomechanics/full-body.ts`)

- `FullBodyJointCurve.side?: 'LEFT' | 'RIGHT'` (только для парных суставов). Side-кривая перекрывает general-кривую
  того же DOF **только для своей стороны**; остальные стороны используют general или остаются `specified:false`.
- `applicableCurves()` в `resolveAllTransforms` → разные кватернионы/позиции LEFT/RIGHT в одном кадре.
- Кадр по-прежнему содержит все 35 уникальных суставов (недостающие стороны — `specified:false`).
- Валидаторы (TS `validateFullBodyMotionSpec` и CLI `validate-motion-spec.mjs`) проверяют `side`:
  `LEFT|RIGHT`, только `bilateral`, дубликаты ключа с учётом стороны.
- Тесты: `full-body.test.ts` — 5 новых (42 всего): разные углы/позиции LEFT/RIGHT, перекрытие general, односторонняя
  кривая → `specified:false` на другой стороне, side-кривая на не-основном DOF (отсутствующая сторона получает
  `specified:false` с тем же DOF), негативные кейсы валидатора. `engineExtensions.dofs` адресует DOF без стороны
  (`JOINT.dof`), в TS- и CLI-валидаторах.

### 5.2 Спека зашагивания `src/data/biomechanics/motion-sim/step-up.spec.json`

- `FULL_BODY`, 8/8 регионов, 7 фаз (стойка → перенос стопы → постановка → подъём → верхняя точка → сход → возврат),
  `durationSec: 3.2`, `pullOnly: true`.
- 15 записей суставов/DOF (10 поддержано 7 legacy-DOF движка, 5 extension), 26 пучков (18 existing + 8 proposed),
  6 side-кривых (KNEE/HIP/ANKLE × LEFT/RIGHT).
- CLI-валидатор: `OK: step_up_right — FULL_BODY, тело 8/8, 7 фаз, 15 суставов/DOF (поддерживаемых 10), 26 мышц, 3.2s, pullOnly=true`.
- Углы — иллюстративные для модели; `minDeg/maxDeg` — границы модели, а не клинические нормы; это зафиксировано в
  `assumptions`/`limitations`.

### 5.3 Движок редактора `src/engines/biomechanics/clip-edit.ts` (+ экспорт из `index.ts`)

Возможности:

- **Высота тумбы** (`equipment.heightCm`, 20–90 см) → `stepUpGeometryForHeight()` — 2-звенный рычаг по антропометрии
  (бедро/голень из `normalizeAnthropometry`) даёт модельный ориентир сгибания ТБС/колена; кривые KNEE/HIP/ANKLE
  масштабируются относительно базы 40 см, углы ограничиваются `minDeg/maxDeg` с предупреждением. Предел 2-звенной
  модели зависит от антропометрии (≈60–75 см для типичного роста): выше — `reachable:false`, **предельный монотонный
  ориентир** (ТБС 130°, колено 145°, без падения сгибания с ростом высоты) и предупреждение `resolveClip`.
  `resolveClip(edit, anthropometry?)` использует **антропометрию профиля** для масштаба кривых (как и для
  `clip-geometry-note`), а не дефолтные 178 см.
- **Правки суставов** (`joints[]`: `joint`, `dof?`, `peakDeltaDeg` −60..60, `amplitudeScale` 0.4..1.5) — для локтя,
  плеча, туловища (THORACIC_SPINE), ТБС, колена, голеностопа; с clamp и предупреждениями. Округление углов
  bound-safe (`boundDeg`: не выходит за `minDeg/maxDeg` даже при дробных границах).
- **Динамика**: `dynamics.durationSec` (1.5–8 с), `holdPeakSec` (0–2 с) — пауза на пиковой фазе (75%): плато
  вставляется в кривые, траекторию таза и **маркеры фаз** (`warpKeysForHold`, `warpRootPointsForHold`,
  `warpPhaseMarkersForHold`); максимум паузы = `clipMaxHoldSec()` = 21% таймлайна (шаг 0.05 с) — UI-слайдер,
  clamp, `summarizeClip` и JSON (`derived.effectiveHoldSec`) согласованы.
- **Траектория таза**: `trajectory.forwardCm` (0–90 см; по умолчанию **50 см**) и `riseFactor` (0–1.2 × высота
  тумбы для зашагивания) → `rootPath` (кадры фаз) + `sampleClipRootOffsetCm()`; для удара — перенос вперёд без
  подъёма. Для зашагивания перенос не меньше `minStepUpForwardCm()` = `0.86·стопа + глубина/2 + 3 см` (модельный
  минимум, чтобы стопа не входила в тумбу при `rootOffset=0`); если слайдер меньше — перенос поднимается до
  минимума с предупреждением в `warnings` (тумба и `rootPath` используют эффективное значение).
- **Пресеты**: стандарт, «Высокая тумба 60 см», «Глубже амплитуда», «Медленно · пауза» (+ punch-пресеты).
- **Сводка**: `summarizeClip()` — длительность, тумба, перенос/подъём/путь таза, ROM и L/R-разброс по каждому
  редактируемому суставу, модельная пометка.
- **HUD**: `clipJointAngle()`, `clipHudValues()` — углы в кадре, тумба, таз; `clipEquipmentBoxModel()` — тумба в
  координатах модели (x — в стороны, y — вверх, z — вперёд, метры).
- **Проект JSON**: `buildClipProjectJson(edit, anthropometry?)` (схема `biomechanics.clip.v1`, детерминированно,
  без времени, `derived.effectiveHoldSec`), `parseClipProjectJson()`, `clipProjectFileName()` →
  `biomech-clip-<slug>.json`.
- **Симуляция**: `simulateClipCurve()` (шаг 0.5–25%, по умолчанию 5), `simulateClipFrame()`.
- Инварианты: без сети, без `Math.random`/`Date.now`, PULL-only, углы клампятся, предупреждения возвращаются
  списком `warnings`, а не молча теряются.
- Тесты: `clip-edit.test.ts` — 15 (валидность/детерминизм, геометрия тумбы и масштаб кривых, правки суставов и
  clamp, пауза/длительность, punch, HUD/сводка, JSON round-trip и мусор, пресеты/clamp, нормализация кривых,
  валидность при всех высотах 20..90 и крайних правках, файл спеки, минимум переноса вперёд, `clipMaxHoldSec`/
  маркеры фаз, антропометрия профиля, перебор MIME в `recordBurnInVideo` с отбраковкой пустого mp4-blob).

### 5.4 3D-сцена `BiomechanicsFullBody3D.tsx`

Добавлены опциональные пропы (существующие вызовы не меняются):

| Проп | Назначение |
| --- | --- |
| `equipmentBox?: { heightCm; widthCm?; depthCm?; forwardCm? }` | Тумба-оборудование: unit-box + рёбра + cyan верхняя пластина; это инвентарь, а не замена анатомии |
| `rootOffset?: [x, y, z]` | Сдвиг модели в координатах модели (метры): x — в стороны, y — вверх, z — вперёд |
| `capture?: boolean` | `preserveDrawingBuffer: true` для покадрового экспорта из canvas |
| `onSceneReady?: (api: FullBody3DSceneApi \| null) => void` | `api.isReady()`, `api.renderFrame(frame, rootOffset?, exportSize?)` (синхронно ставит позу/корень и рисует; `exportSize` временно переводит рендер на 1280×720/16:9), `api.resetViewport()` (возврат размера/аспекта к контейнеру), `api.getCanvas()`; `null` при dispose |
| `badgeText?`, `hintText?` | Тексты бейджа/подсказки сцены (в редакторе — про 3D-клип, без «клик по мышце») |

`applyVisuals(overrideFrame?, overrideRoot?)` поддерживает разовый override кадра/корня (для экспорта без
React-перерисовок); React-эффект по-прежнему применяет пропы. `rootOffset` применяется не только к модели, но и к
оверлеям: ЦМ, линии тяги/лента выбранного пучка, маркер сустава и подписи сдвигаются вместе с телом; камера
сдвигается на дельту `rootOffset` (и пресеты учитывают накопленный сдвиг) — высокий подъём таза не уводит фигуру из
кадра, маркеры не «отстают». При размонтировании — `onSceneReady(null)` + полный `dispose()` (геометрия тумбы/рёбра/
материалы входят в `disposeObjectTree`).

### 5.5 UI: «3D-ролик» (`BiomechanicsClipEditor.tsx` + `.css`)

Секция `clip` в `BiomechanicsLabHub.tsx` (третья по порядку, всего 10 секций; `data-biomech-section="clip"`;
секции взаимоисключающие, один WebGL-контекст). Превью — ровно один кадр текущей фазы
(`simulateClipFrame(resolved, phase, anthropometry)`), сводка — по кривой с шагом 5%; при перетаскивании слайдеров
не пересчитываются 101 кадр и не создаются новые объекты пропов сцены (`useMemo` для `boxForStage`/`rootOffsetModel`,
общий `NO_LABELS`).

Возможности UI:

- шаблоны `clip-template-step_up` / `clip-template-straight_punch`;
- сцена `biomech-clip-3d` (`BiomechanicsFullBody3D` + `equipmentBox` + `rootOffset` + `capture`; в jsdom/без WebGL —
  честный `biomech-clip-3d-fallback`);
- таймлайн: `clip-play` (disabled в reduced-motion), `clip-step-back/forward` ±2%, `clip-speed` 0.5×/1×,
  `clip-phase` (range 0–100), 7 кнопок фаз, статус `clip-phase-status` (`aria-live`);
- камера: `clip-view-oblique|side|front`, `clip-zoom-in/out/fit`;
- HUD-список `clip-hud-*` (локоть, туловище, ТБС/колено/голеностоп ведущей ноги, тумба, таз) — дублирует 3D-подписи
  текстом (доступность);
- Controls:
  - тумба: `clip-box-height` (20–90), `clip-box-depth` (30–80), `clip-geometry-note` (модельный ориентир);
  - сустав: кнопки `clip-joint-btn-*`, `clip-joint-peak` (−60…60), `clip-joint-amplitude` (40–150%),
    `clip-joint-reset`, `clip-reset-all`;
  - динамика: `clip-duration` (1.5–8 с), `clip-hold` (0…`clipMaxHoldSec`, ≤ 2 с), `clip-trajectory-forward`
    (0–90 см), `clip-trajectory-rise` (0–120% высоты тумбы);
  - пресеты `clip-preset-*`;
  - экспорт: `clip-export-video` (1280×720, 30 FPS, MediaRecorder, mp4/webm — что поддержит WebView),
    `clip-export-png` (композит 1280×720 с HUD), `clip-export-json` (`biomech-clip-<slug>.json`), статус
    `clip-export-msg`; всё локально через `shareBiomechFile` (APK: Documents+Share; web: Blob-скачивание);
  - сводка `clip-summary-*`, ROM/разброс `clip-summary-ranges`, предупреждения `clip-warnings`,
    модельная пометка `clip-model-note`.

Экспорт видео: `recordBurnInVideo` (`canvas.captureStream + MediaRecorder`) поверх скрытого 2D-canvas 1280×720.
На каждом кадре: `simulateClipFrame(resolved, p)` → `api.renderFrame(frame, rootModel, { width: 1280, height: 720 })`
(экспортный рендер 16:9 — фигура не обрезается на мобильном портретном контейнере) → `drawClipExportFrame(ctx,
webglCanvas, …)` (contain-вписывание без обрезки + HUD: заголовок, фаза/время, строки углов, прогресс-бар,
дисклеймер) → запись. После записи: `api.resetViewport()` + повторный рендер кадра фазы 0 (сцена не остаётся на
последнем экспортном кадре). `drawClipOverlay`/`drawClipExportFrame` экспортируются и покрыты тестами с подменённым
2D-контекстом (включая contain-геометрию 400×400 → 1280×720). На время экспорта все контролы `disabled`, есть
`exportRunRef` (устаревший запуск не пишет статус/файл) и страховочный `exportAbortRef` при смене шаблона/unmount.
Без WebGL/MediaRecorder — честные сообщения, файл не подменяется.

**Исправленная ловушка MIME в `recordBurnInVideo` (`export.ts`):** `preferredVideoMime()` раньше предлагал
`video/mp4;codecs=avc1.42E01E,mp4a.40.2` (видео+аудио), и на video-only потоке `canvas.captureStream` Chromium
создавал `MediaRecorder`, но выдавал **пустой blob** (0 байт) — браузерный QA это поймал. Теперь кандидаты
только видео-кодеки (`video/mp4;codecs=avc1.42E01E`, `video/mp4`, `video/webm;codecs=vp9|vp8`, `video/webm`),
`recordBurnInVideo` перебирает их и отбраковывает пустой blob (плюс последняя попытка без явного mime).
Метод `recordBurnInCanvas` в видео-студии не менялся.

Доступность/APK: кнопки/слайдеры ≥44px (CSS `min-height: 44px`), нет нативных `select`/`checkbox`/`datalist`,
`role="status"`/`aria-live` для фазы и статуса экспорта, `aria-pressed` на переключателях, `focus-visible`,
`prefers-reduced-motion` (автоплей отключён, ручной шаг работает), CSS scoped `.bce-*` с тёмным blueprint-фоном,
`overflow-x: hidden`, сетка 1 колонка на мобильном и 2 на ≥980px.

### 5.6 Тесты

- `src/engines/biomechanics/__tests__/clip-edit.test.ts` — 15
- `src/engines/biomechanics/__tests__/full-body.test.ts` — 42 (+5 side-кривых)
- `src/ui/screens/TrainingScreen_parts/__tests__/biomechanics-clip-editor.test.tsx` — 8
- `biomechanics-lab-hub.test.tsx` — 18 (+ новый тест секции `clip`; обновлено 9→10 секций)
- `biomechanics-open-anatomy.test.tsx` — 15 (обновлено 9→10 секций)
- `package.json` `test:biomechanics` включает новый UI-файл.

## 6. Проверки (фактические выводы)

```text
npx tsgo --noEmit                                → EXIT=0
npm run test:biomechanics                        → Test Files 28 passed (28), Tests 547 passed (547)  # история итерации 15; в итерации 16 — 32/606, в итерации 17 — 33/640, в итерации 18 — 34/698
npm run verify:biomechanics                      → OK: 0 Python files · 64 prod-файлов без заглушек/Math.random  # история итерации 15; в итерации 16 — 66 prod, в итерации 17 — 67 prod · каталог 32 упражнений · манифест 35 костей / 107 пучков · anatomy_athlete.glb 107 muscle_* sub-mesh / 35 суставов скина / 109 PBR-материалов · equip_barbell OK · open-anatomy.glb 128/133 мешей / 147 структур / 41 группа мышц (CC BY 4.0) OK · human-muscle-rig.glb 4/4 примитивов / 118/118 суставов скина OK
npm run verify:apk-design                        → OK: all APK design markers in place
validator step-up.spec.json                      → OK: step_up_right — FULL_BODY, тело 8/8, 7 фаз, 15 суставов/DOF (поддерживаемых 10), 26 мышц, 3.2s, pullOnly=true
validator straight-punch.spec.json               → OK: straight_punch_right — FULL_BODY, тело 8/8, 6 фаз, 20 суставов/DOF (поддерживаемых 7), 31 мышц, 1.6s, pullOnly=true
npx prettier --check <изменённые файлы>          → All matched files use Prettier code style!
git diff --check                                 → DIFFCHECK_EXIT=0 (чисто)
```

## 7. Как пользоваться

1. «Интеллектуальные тренировки» → «🧬 Биомеханика · пучки мышц · видеоанализ» → секция **«🎬 3D-ролик»**.
2. Шаблон «Зашагивание на тумбу»: двигайте **высоту тумбы** (20–90 см) — кривые сгибания и подъём таза
   пересчитываются; выберите сустав (по умолчанию «Локоть») и меняйте **смещение пика** / **амплитуду**;
   настройте **длительность**, **паузу на пике**, **траекторию таза**; проверьте пресеты.
3. Таймлайн: Play/пауза, ±2%, слайдер, чипы фаз; камера 3/4/сбоку/спереди + зум/Fit.
4. Экспорт: «🎬 Видео 1280×720 · 30 FPS» (WebM/MP4, локально), «🖼 PNG-кадр», «📦 Проект JSON».
5. Шаблон «Прямой удар правой» — тот же редактор без тумбы (ротация туловища, локоть, плечо, перенос таза).

Для разработчика: `import { resolveClip, simulateClipCurve, simulateClipFrame, clipHudValues, summarizeClip } from
'src/engines/biomechanics/clip-edit'`; свой шаблон — новая `FullBodyMotionSpec` + запись в `CLIP_TEMPLATES` и
`defaultClipEdit`/`applyClipPreset` (см. навык `biomechanics-clip-editor`).

## 8. Браузерный QA (27.12.2026, Playwright + headless Chromium + SwiftShader)

Скрипт: временный `tmp_scripts/bce-qa.mjs` (удалён после прогона); Vite dev на `127.0.0.1:4317`; путь
«Тренировки → Биомеханика → 3D-ролик». Сцена из 10 секций открылась, `biomech-clip-3d-fallback` отсутствует,
`motion-3d-stage[data-model-ready=true]`, WebGL-canvas 789×430 (CSS 787×428).

| Проверка | Результат |
| --- | --- |
| Дефолт | «🎬 Зашагивание на тумбу», тумба 40 см, HUD: колено 170°, локоть 165°, таз 0/0 см |
| Фаза 30% + тумба 60 см | колено 71.7°, локоть 143.2°, таз +9.2 см вперёд / +8.2 см вверх (на 30% при тумбе 60 см) |
| Правка «Локоть +20°» | локоть 143.2° → 162.2° (HUD обновился) |
| Траектория 50 см + фаза 75% | таз: вперёд 50 см · вверх 60 см (высота 60 × riseFactor 1.0) |
| Видео-экспорт | `biomech-clip-step_up_right.webm`, скачан локально, 13 736 Б, `video/webm;codecs=vp9`, статус «1280×720 · 30 FPS · 3.2 с»; после экспорта HUD/таз вернулись на фазу 0, canvas снова 789×430 (сброс viewport) |
| PNG на 390×844 | `biomech-clip-step_up_right-frame.png`, 362 249 Б, 1280×720, скачан; overflow 0 (`docScrollWidth=390`, root 360×client 360) |
| Консоль | ошибок нашего кода нет; один внешний `ERR_CONNECTION_TIMED_OUT` (не из редактора: в компоненте нет внешних URL) |
| Скриншоты | `%TEMP%\bce-qa-390.png`; три десктопных скриншота 1440×900 упёрлись в таймаут Playwright 12 с (программный WebGL в headless медленный — не ошибка приложения) |

Найденный и исправленный по итогам QA дефект: пустой WebM из-за MIME с аудио-кодеком на video-only потоке (см. §5.5).
Ограничение: запись шла в программном SwiftShader (кадров мало, поэтому файл 13.7 КБ) — реальный FPS/битрейт на GPU
и Android не измерен.

## 9. Честные ограничения и риски

- **Реальная запись видео на устройстве**: браузерный QA (SwiftShader) получил непустой WebM и PNG; jsdom-тесты
  проверяют только честные отказы и композит HUD. Замер FPS/битрейта на физическом GPU/Android и воспроизведение
  файла в WebView — открытый пункт.
- **Модельная геометрия тумбы** — 2-звенный рычаг по антропометрии, не физиологический расчёт шага; выше предела
  модели (зависит от роста, ≈60–75 см) — `reachable:false`, предельный монотонный ориентир (ТБС 130°, колено 145°) и
  предупреждение `resolveClip`. Углы — иллюстративные, не норматив техники; `tensionNorm`/`activationNorm` —
  безразмерные модельные оценки 0..1 (не Ньютоны).
- **Перенос таза** — модельная траектория слоя клипа (`rootPath`), контактная задача «стопа–тумба» не решается;
  положение тумбы привязано к `trajectory.forwardCm`; модельный минимум `minStepUpForwardCm` лишь не даёт стопе
  входить в тумбу на старте (0.86·стопа + глубина/2 + 3 см), это не кинематика шага.
- **Side-кривые** — расширение формата `FullBodyMotionSpec`, поддержано для парных суставов; 28 суставов/73 пучка
  остаются кинематико-нормированным слоем, не полной обратной динамикой. Известное ограничение модели: при
  side-кривых мышцы оцениваются по обеим сторонам сразу (`evaluateMuscleMetrics` суммирует кривые сустава, а
  existing-пучки берут первую кривую сустава) — на углы/позиции/UI не влияет, но `tensionNorm`/режим для
  асимметричных клипов приблизительны.
- **Тумба в 3D** — unit-box + рёбра + верхняя пластина (это оборудование, не анатомия); отдельного GLB-ассета тумбы
  нет; `equipment_atlas.glb` не менялся.
- **GitHub-метаданные** — снимок на 27.12.2026; звёзды/лицензии могут измениться.
- **Редактор не добавляет шаблоны в каталог 32 упражнений** (он про 3D-клипы полного тела); `FullBodyMotionSpec`
  для зашагивания — в `src/data/biomechanics/motion-sim/step-up.spec.json`.
- **Известные P3-наблюдения ревью:** `recordBurnInVideo` пишет в реальном времени (rAF), без кадр-в-кадр WebCodecs;
  при пустом первом MIME-кандидате перебор идёт последовательными попытками полной длительности; у профилей
  ≥ ~190 см дефолтный перенос 50 см меньше `minStepUpForwardCm` → `resolveClip` честно поднимает перенос с
  предупреждением. `RoomEnvironment` после PMREM теперь освобождается (`disposeObjectTree`), утечка закрыта.
- FPS/RAM/Thermal на физическом Android не измерялись в этой волне.

## 10. Следующие шаги

1. Проверить экспорт на физическом Android/WebView: длительность/битрейт/воспроизведение WebM/MP4, FPS/RAM/тепло;
   при необходимости — упростить сцену (меньше подписей/скин) и/или перейти на WebCodecs-муксеры.
2. Кадр-в-кадр MP4: `mp4-muxer`/`webm-muxer` (MIT) + WebCodecs (`VideoEncoder`) вместо `MediaRecorder`-тайминга;
   `mediabunny` (MPL-2.0) — как единый инструмент.
3. Расширить шаблоны: выпад/сплит-присед (side-кривые уже есть), жим одной рукой, наклон корпуса в тяге; связать
   `clip-edit` с `BiomechanicsMotionSim` (кнопка «Открыть в редакторе»).
4. При желании — уточнить мышечную оценку для side-кривых (агрегация по сторонам) и вынести дефолт переноса
   вперёд из антропометрии (чтобы у высоких профилей не было стартового предупреждения).

---

## Итерация 16 (28.12.2026) — что изменилось после этого документа (история итерации 16; актуальные счётчики — в разделе итерации 17 ниже)

- **Счётчики/guard:** `verify:biomechanics` — **66 prod-файлов** вместо 64/65 (в итерации 15 — 64 в чистом worktree / 65 в main из-за `arm-muscle-meshes.ts`; теперь файл в HEAD, а `hmr-retarget.ts` — наш; 38 TS движка + 4 data `.ts` + 20 UI + 3 скрипта + `thermal-native.ts`; новые lowercase-модули `biomechanics-*.ts` guard-регексом `Biomechanics[A-Za-z0-9]*` не считаются); `test:biomechanics` — **32 файла / 606 тестов** (движок 15/331 + UI 17/275; итерация 15 — 28/547, 64 prod); `cargo test` 37 passed (28 + 9 `desktop_ci`).
- **HMR-ретаргет (`src/engines/biomechanics/hmr-retarget.ts`):** приближённый aim-ретаргет кадров полного тела на живой риг `human-muscle-rig` v1.2.0 (HMR, 118 костей): 22 aim-кости, 16 из 35 суставов задают цели, 19 не поддержаны; rest-позиции HMR (CC BY 4.0, robin38n/human-muscle-rig; JSON в репо не входит — константы вшиты), координаты `(x,y,z) → HMR (−z,y,x)`; позвоночник — 5 сегментов, шея/рука/нога — цепями; `pelvisPosition` ±0.4 м; мышцы/Heatmap не ретаргетятся (LBS-скиннинг HMR); `retargetFullBodyFrameToHmr`/`retargetHmrForMotionSpec`, `HMR_RETARGET_NOTE_RU/_EN`; UI — `BiomechanicsLiveAnatomy3D` (`externalPose` → `data-pose-source`, приоритет motion > clip > rest; `poseSource` удалён), `BiomechanicsAnatomyPanel` (`live-anatomy-pose-controls`: тумблер, 5 FULL_BODY-спек, фаза 0–100, reset, note RU/EN).
- **PCSA/Fmax в Motion Studio:** `biomechanics-muscle-source.ts` (`formatMuscleSourceBlock`), блок `motion-muscle-source` в `motion-selected-muscle` (статусы `SOURCED`/`NOT_FOUND`/`NOT_IN_REGISTRY`, 58/73, 289 значений, 14 источников; `NOT_IN_REGISTRY` для existing; справочно — не в активации/скоринге).
- **ROM 35/65:** `full-body-rom-reference.json` — 35 DOF из 65 (22 сустава), 66 направлений, 20 источников; новые `yamada2025` (L4–L5, 2 направления) и `tani2023` (КПС); 30 DOF без проверенных данных; `rom-reference.ts` не менялся.
- **EN движка и видео:** `biomechanics-labhub-en.ts` (EN-ветка секций sim/optimize/match/diary LabHub; `translateCoachVerdict`/`translateDefect*`/`translateSafeZone*`/`translateWhatIf*`/`translateArchetype*`/`translateMatchmaker*`, `LABHUB_EN_DICT`, `BUNDLE_NAME_EN` 34, `exerciseDisplayName`; `data-testid="biomech-sim-verdict"`); `biomechanics-video-whatif-en.ts` (72 ключа, 32 пучка, 15 групп, 9 ошибок, 8 порогов, 11 пресетов; движок `video-whatif.ts` не менялся — RU-поля и JSON `biomechanics.whatif.v1` RU by design); `BiomechanicsVideoPanel.tsx` — экспортируемые EN-трансляторы `videoCalibrationNoteEn` (диск/рост/отрезок), `videoOcclusionMessageEn` (3 варианта), `videoGuardReasonEn` (4 варианта, суффикс низкого заряда), `videoDualSummaryEn` (`analyzeDualProjection().summary`), EN-имена пучков через `nameLatin`, вердикт/дефекты/Safe Zone через `biomechanics-labhub-en.ts` (`translateCoachVerdict`/`translateDefectMessage`/`translateDefectCue`/`translateSafeZone`, вкл. `jumpToDefect`). Честный RU-остаток: `noteRu`/`summaryRu` полного тела, warnings cv-pipeline и voice/live cue, `name_ru` упражнений, экспорт CSV/JSON/PDF/SVG, скрытые панели, неизвестные шаблоны → RU-fallback, экспорт «Поз» JSON/CSV, HQ-подписи `open-anatomy-map`.
- **σ provenance:** `anthropometry.ts` — только комментарий у `MUSCLE_SPECIFIC_TENSION_N_PER_CM2 = 30` (значение не менялось): Erskine 2009 (DOI 10.1007/s00421-009-1085-7, PMID 19468746; 30 ± 5 Н/см², n=27); разброс по литературе 15–61 Н/см² (Montefiori 2020 — 61; Maganaris 2001 — 15.0–15.5; O'Brien 2010 — ~55–60); реестр PCSA/Fmax к активации не подключён.

---


## Итерация 18 (29.12.2026) — что изменилось после этого документа

- **EN видео-студии и экспорта (закрытие остатков итерации 17):** `export.ts` — `locale` в `buildSummaryFromAnalysis`/`buildReportSvg` (RU-дефолт байт-в-байт), PDF-транслитерация `°`→` deg`, `±`, `−`, `→`, `²`, `³`, кавычки, `…`; `BiomechanicsVideoPanel.tsx` — `exerciseDisplayName(locale, exercise)` (`.bv-title`/burn-in/What-If/экспорт), `translateVideoEngineError` во всех 7 catch-статусах, EN-дисциплины, `localizeCvResultForExport` перед JSON/PDF/SVG/PNG; новый `biomechanics-export-en.ts` (verdict/defects/warnings/occlusion/fullBodyMetrics/calibration/score + partial-guards); `biomechanics-cv-en.ts` — `translateVideoEngineError`.
- **EN Motion Studio:** `biomechanics-motion-en.ts` — `MOTION_MUSCLE_NOTE_EN` (115 уникальных `note` 5 спек), `motionMuscleNoteEn`, `motionSimulationErrorEn`; `BiomechanicsMotionSim.tsx` — EN `selectedMuscle.note`/`simulation.error` и **исправленный `locale={locale}` в `BiomechanicsOpenAnatomy3D`** (EN HQ-сцена без RU); `BiomechanicsOpenAnatomy3D.tsx` — `known[raw]` own-key.
- **EN HQ-анатомия/Позы/LabHub:** `open-anatomy-map.ts` — EN-словари 41/7/12, атрибуция/дисклеймер, `anatomyLabelEn/anatomySystemEn/anatomyCategoryEn`; `BiomechanicsAnatomyPanel.tsx` — единый источник; `biomechanics-poses-en.ts` — pattern-переводы `poses.ts` + EN JSON/CSV экспорт (`BiomechanicsPosesPanel.tsx`); `BiomechanicsLabHub.tsx` — EN-профиль/дневник (`name_en`, fallback сохранённое имя); `biomechanics-labhub-en.ts` — `ownDict`.
- **Счётчики/guard/coverage:** `verify:biomechanics` — **67 prod-файлов** (без изменений); `test:biomechanics` — **34 файла / 698 тестов** (движок 17/383 + UI 17/315: `talktofit-player-core` 31, `lab-hub` 28, `motion-sim` 46, `poses-panel` 58, `video-studio` 43, `open-anatomy` 18, `engine` 35); `test:biomechanics:coverage` — Statements/Lines **90.29%** (51533/57073), Branches **80.28%** (10235/12749), Functions **85.76%** (1380/1609), exit 0 (функции ≥85%; branches <85% честно).
- **Build/QA/APK/ревью итерации 18:** clean worktree `%TEMP%\bbh-it18-build` (HEAD `105ff5844` — `origin/main` на старте итерации): `npm run build` exit 0 (`✓ built in 1m 46s` промежуточная; финальная после P3-правок `biomechanics-labhub-en.ts` при загруженной машине — `✓ built in 11m 42s`, PWA v1.0.3 precache 393 entries / 98316.35 KiB); Chrome-QA `biomech-wave18-qa` (390×844 / 1440×900, RU+EN) — `QA_ISSUES=0`, `QA_EXIT=0`, errors 0, 10 PNG: Motion Studio EN HQ `3D anatomy · 147 structures / 41 muscle groups` (0 кириллицы), Анатомия EN `Quadriceps (Front Thigh) (L)`/0 кириллицы, Видео EN `Barbell Back Squat (High-Bar)`, What-If EN `Edits: 0`/32 строки, EN JSON `cyr:false` (`Height 175 cm / 400 px`, `Full target range at the bottom (99/100)`), EN SVG `cyr:false`, overflow 0; EN-скан `clip/poses/optimize/match/diary/armlift` — 0, `wrestling` 40 (честный остаток); debug APK — `npx cap sync android` OK → `gradlew assembleDebug --console=plain --no-daemon "-Dorg.gradle.vfs.watch=false"` → `BUILD SUCCESSFUL in 5m 7s`, `550 actionable tasks: 550 executed`, `app-debug.apk` 457.7 MiB (479 928 905 Б); read-only reviewer — **ship** (P0–P2 нет, P3 исправлены); независимый verifier — **PASS** (независимые прогоны: type-check 0, 34/698, guard 67 prod, verify:apk-design OK, Prettier, QA `issues: []`, build/APK; замечания к докам исправлены).
## Итерация 17 (28.12.2026) — что изменилось после этого документа

- **Счётчики/guard:** `verify:biomechanics` — **67 prod-файлов** (39 TS движка + 4 data `.ts` + 20 UI + 3 скрипта + `thermal-native.ts`; +`cv-rep-analysis.ts`; lowercase `biomechanics-*.ts` вкл. `biomechanics-cv-en.ts`/`biomechanics-motion-en.ts` guard-регексом `Biomechanics[A-Za-z0-9]*` не считаются; `video-analysis-profiles.json` не считается); `test:biomechanics` — **33 файла / 640 тестов** (движок 16/351 + UI 17/289; итерация 16 — 32/606 = 15/331 + 17/275); `cargo test` 37 passed (28 + 9 `desktop_ci`; Rust не менялся); `verify:apk-design` OK; `type-check` exit 0; Prettier/`git diff --check` чисто.
- **HMR-ретаргет (`hmr-retarget.ts`):** +пальцы и пояс верхней конечности: rest-позиции HMR v1.2.0 (`girdle_r`, `acromion_r`, `scapula_r`, фаланги `index/middle/ring/little/thumb _01.._03_r`, `_l` — зеркало X); **48 aim-костей** (spine_01..05, neck_01/02, head; girdle/acromion/scapula l/r; upper_arm/forearm/hand l/r; index/middle/ring/little `_01/_02` l/r; thumb `_01/_02` l/r; thigh/shin/foot/toes l/r; `*_03` identity); **24 из 35** суставов задают цели, **11 не поддержаны** (`TEMPOROMANDIBULAR`, `COSTOVERTEBRAL`, `PUBIC_SYMPHYSIS`, `PROXIMAL_RADIOULNAR`, `DISTAL_RADIOULNAR`, `PATELLOFEMORAL`, `PROXIMAL_TIBIOFIBULAR`, `DISTAL_TIBIOFIBULAR`, `SUBTALAR`, `MIDTARSAL`, `TARSOMETATARSAL`); маппинг пояса `girdle ← STERNOCLAVICULAR→ACROMIOCLAVICULAR`, `acromion ← ACROMIOCLAVICULAR→SCAPULOTHORACIC`, `scapula ← SCAPULOTHORACIC→SHOULDER` (после позвоночника/шеи и до цикла конечностей; локальный `upper_arm` = inv(Δ_scapula)·Δ_upper_arm), пальцы после `hand` (4 пальца по одной линии — приближение; `thumb_01`/`thumb_02`); `HMR_RETARGET_PARENT` дополнен; `HMR_RETARGET_NOTE_RU/_EN` — «24 из 35 … 48 aim-костей … 11 из 35 не поддержаны/упрощены». `BiomechanicsLiveAnatomy3D`/`BiomechanicsAnatomyPanel` не менялись; `live-anatomy.test.tsx` 15 без изменений; `hmr-retarget.test.ts` 14 → 18.
- **ROM 44/65:** `full-body-rom-reference.json` — **44 DOF из 65**, **26 суставов**, **85 направлений**, **27 источников**, **21 непокрытый DOF**; +9 DOF и 7 источников по полным текстам OA (`theisen2010`, `jiang2026`, `bloemhof2025` (гольфисты), `ruiziban2020`, `eldridge2024`, `zandiyeh2024` (контрлатеральные плечи — не норма), `jankowicz2022` (MTP/TOE_IP)); не включены `[ABS]` Morita 2014/Shin 2013, Chang 2019 whole-neck, ВНЧС в мм и др.; `rom-reference.ts` не менялся; `rom-reference.test.ts` 22 → 23; hint Motion Studio — `44 из 65 DOF` / `44 of 65 catalog DOFs`.
- **EN видео-студии и Motion Studio:** `biomechanics-cv-en.ts` (11 шаблонов warnings `cv-pipeline`, `CV_FULL_BODY_NOTE_EN`, `cvOcclusionMessageEn`, `translateLiveCue`, `liveCueSpeakLang`; `live.ts` аддитивно `speakCueQueue(…, { lang })`); `biomechanics-motion-en.ts` (`MOTION_EN_DICT` 38 ключей, `motionEn`/`motionText`/`motionListEn`); `full-body.ts` аддитивно (`labelEn?`, `sourceTextEn?`, `assumptionsEn?`, `limitationsEn?`, `phaseLabelEn?`, `modelNoteEn?`, `resolvePhaseLabelEn`); 5 JSON-спек — 31 `labelEn`, 5 `sourceTextEn`, 19 `assumptionsEn`, 14 `limitationsEn` (RU-поля байт-в-байт; `validate-motion-spec.mjs` — `OK`); `BiomechanicsMotionSim.tsx` EN «Методика», `modelNote`, фазы, «Заявленные пучки», график, сцена, футер; RU-ветка прежняя; `BiomechanicsI18n.ts` не менялся. Осталось RU в EN: VideoPanel — `e.message` движка в catch-статусах, экспортные отчёты CSV/JSON/SVG/PDF/PNG, `exercise.name_ru`, неизвестные шаблоны → RU-fallback; MotionSim — `selectedMuscle.note`, `simulation.error`, fallback-пути.
- **Адаптация `docs/2/biomechanics-video-analysis-spec.md` — дополнение:** `video-analysis-profiles.json` (`t_bar_row` 8 правил — пороги иллюстративны, `illustrativeThresholds: true`, 3 из референс-спеки: локоть внизу ≥145°, вверху ≤85°, lowering 1500–2000 мс; `barbell_row_bent_over`, `barbell_back_squat_high_bar`, `barbell_deadlift_conventional` — `rules: []`); `cv-rep-analysis.ts` (`identifyVideoContext`/`cameraAngleFromPlaneView` — `SAGITTAL→side_view`, `FRONTAL→front_view`, `DIAGONAL`/`SIDE_FRONT` → `unknown`; `analyzeReps`: 4 фазы `lower → stretch → pull → squeeze`, тайминги, чек-лист 0–100, `na` не штрафует, green/yellow/red, средний балл, `mainError`, cue RU/EN; без профиля — `checks: []`/`score: null`/`status: 'na'`; `locateRepAtTime`); `cv-pipeline.ts` аддитивно `identification`/`repAnalysis`/`hipXCm`/`hipYCm` (пересчёт после `applyManualCorrectionWithFrames`); `BiomechanicsVideoPanel.tsx` — карточка `biomech-rep-analysis` (testid: `biomech-rep-identify`, `-empty`, `-select`/`-<i>`, `-average`, `-score`, `-status`, `-phases`, `-timings`, `-timing-{pull,lowering,peak,avg-up,squeeze,vs-rep1}`, `-cue`, `-no-profile`, `-checklist`, `-check-<ruleId>`, `-main-error`, `-note`; чипы `aria-pressed`, без `<select>`; в burn-in `showNumbers: true`); `BiomechanicsVideoStage.tsx` — опциональные `repPhase/repScore/repIndex/repCount/speedMps` → `biomech-video-hud-rep-phase/-score/-speed`; `BiomechanicsVideoOverlay.ts` — `showNumbers?: boolean` (дефолт false — прежний вывод байт-в-байт), `numbersDrawn?`, узлы MediaPipe `0, 11–16, 23–32` с тёмной плашкой. **Сохранение существующего:** `BiomechanicsVideoWhatIfPanel.tsx`, `video-whatif.ts`, `export.ts`, `store.ts`, `vbt.ts`, `scoring.ts`, `cv-bar-tracker.ts`, `BiomechanicsI18n.ts`, `docs/2/*` НЕ менялись; What-If/`MuscleDeltaList`/Heatmap/ручная правка сохранены — правка локтей/суставов пересчитывает нагрузку/мышцы существующим механизмом; `repAnalysis` — read-only производный от `result`; What-If-превью не мутирует `result`. Честные границы: стек TS/React/Capacitor/WASM (без Kotlin/Flutter/Rust/ONNX/SQLite); пороги иллюстративны (не норматив/не диагноз); T-Bar Row — профиль, не 33-е упражнение; `hipsDisplacementCm` только при видимых ТБС (иначе `na`); последний повтор `squeezeMs` — `na`; реальное видео/устройство/60 FPS не проверялись.
- **Coverage:** `@vitest/coverage-v8` `^1.6.1`, скрипт `test:biomechanics:coverage`, `coverage/` в `.gitignore`; замер до WS-D: движок 89.04% statements/lines (branches 78.56%, functions 91.92%), полный набор 87.78% (branches 77.7%, functions 77.34%); statements/lines ≥85% выполнено, branches/functions <85% (честно). Итоговый прогон 33/640: Statements/Lines 88.09% (49569/56265), Branches 78.3% (9269/11837), Functions 78.18% (1247/1595).
- **Build/QA/APK/ревью итерации 17:** clean worktree `%TEMP%\bbh-it17-build` (HEAD `82bd675b3` + наши файлы): `npm run build` exit 0 (`✓ built in 4m 14s`, PWA v1.0.3 precache 393 entries / 98279.56 KiB); Chrome-QA `biomech-wave17-qa` (390×844 / 1440×900 + EN, `QA_ISSUES=0`): live-риг ready, пометки 24/48/11, поза `motion/step_up_right/50` → reset `rest`; Motion Studio `piriformis` `SOURCED`, ROM «44 из 65 DOF», MTP покрыт, «Методика» 4324 RU / 4408 EN; видео-студия: карточка `biomech-rep-analysis` (`data-reps=1`, тайминги, no-profile), HUD фазы/скорости (`Фаза: тяга` / `Phase: pull`), 8 строк активаций; **What-If сохранён** (`whatif-panel`/`whatif-edit-count`/`whatif-top-muscles`/`whatif-muscle-table` 32 строки, пресет → «Правок: 0» → «Правок: 1»); overflow 0, ошибок 0; Android debug APK `BUILD SUCCESSFUL in 6m 4s` (457.7 MiB; без adb-смоука). Ревью/верификация: reviewer — P0–P2 нет, P3 исправлены (own-key lookup словарей `getVideoAnalysisProfile`/`translateCvWarning`/`motionEn`; `elbowOfFrame` только (0, 180]° → `null`/`na`; `roundTo` → `null` при переполнении; валидатор EN-полей `full-body.ts` + экспорт типа `FullBodyMotionPhase`; тест `speakCueQueue(…, { lang })`); verifier — PARTIAL только по док-счётчику `labelEn` 32→31 (исправлено), остальные проверки PASS; после P3-фиксов — повторное ревью P0–P2 нет (P3 закрыты), повторный verifier PASS (33/640, guard 67, worktree = main 30/30 по sha256), пересборка worktree `✓ built in 22m 22s` (PWA 393 entries / 98280.67 KiB), повторный Chrome-QA `QA_ISSUES=0` (`%TEMP%\it17-qa.log`).
- **Тесты:** `hmr-retarget.test.ts` 18, `rom-reference.test.ts` 23, `full-body.test.ts` 54, `biomechanics-motion-sim.test.tsx` 40, `biomechanics-i18n.test.tsx` 18, `cv-rep-analysis.test.ts` 12, `biomechanics-video-studio.test.tsx` 40; 5 JSON-спек `validate-motion-spec.mjs` — `OK`. Итого **33 файла / 640 тестов** (16/351 + 17/289), guard **67 prod-файлов**.
