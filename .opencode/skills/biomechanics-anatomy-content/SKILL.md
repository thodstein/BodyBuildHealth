---
name: Biomechanics Anatomy Content (анатомический контент полного тела и каталога)
description: 'Наполнение полного тела и каталога упражнений биомеханики BodyBuildHealth: 35 суставов/DOF в 8 регионах, 107 пучков (34 existing + 73 proposed), HQ Open Anatomy 3D (147 структур/41 группа мышц, open-anatomy-map, CC BY 4.0), протокол источников (Terminologia Anatomica, OpenSim-модели, BIOMECH, PubMed/OpenAlex через research), требования к moment_arm_curve/length_tension_curve/PCSA, схема MuscleBundleConfig/JointAngle/Active joints, каталог 32 упражнения и генератор build-biomechanics-exercises, проверки build/verify/test:biomechanics. Используй, когда добавляешь сустав/DOF/пучок/ROM/кривые/упражнение, расширяешь каталог, редактируешь full-body-*.json или open-anatomy-map/каталог HQ-анатомии.'
---

# Анатомический контент и каталог биомеханики

Навык отвечает за **данные** модуля биомеханики: таксономию полного тела, наполнение
`src/engines/biomechanics/{types,muscles,exercises}.ts`, генератор каталога
`scripts/build-biomechanics-exercises.mjs`, каталог/маппинг HQ-анатомии (`open-anatomy-catalog.json`,
`open-anatomy-map.ts`) и правила доказательности. Движок/симулятор — в
`biomechanics-engine`, 3D-риг/HQ-анатомия — в `body-map`, спецификации движения — в `biomechanics-motion-sim`.

## Когда применять

- «Добавь сустав/DOF/мышечный пучок в полное тело», «заполни `full-body-*.json`», «расширь каталог
  упражнений», «добавь ROM/moment arm/PCSA/кривую сила–длина», «добавь/поправь маппинг HQ-анатомии».
- Правки `src/data/biomechanics/exercises.json` (только через генератор), `muscles.ts`,
  `types.ts` (`JointKey`, `MuscleBundleConfig`, `JointAngle`), `full-body-joints.json`,
  `full-body-muscles.json`, `open-anatomy-catalog.json`, `open-anatomy-map.ts`,
  `scripts/build-biomechanics-exercises.mjs`.
- Ревью контента: новые числа без источника, proposed выдан за реализованное, рассинхрон каталога и
  `MUSCLE_CATALOG`/манифеста/маппинга HQ-групп.

## Фактическая база (сверено 2026-12-26)

| Слой                                                      | Факт                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Где                                                                                                                                         |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Суставы (каталог движения)                                | **35 суставов/DOF-групп в 8 регионах** (`head_neck`, `trunk`, `pelvis`, `shoulder_girdle`, `upper_limb`, `hand`, `lower_limb`, `foot`); `engine.supported: true` только у **7** legacy `JointKey`/`LEGACY_JOINT_KEYS` (`ANKLE`, `KNEE`, `HIP`, `LUMBAR_L4_L5`, `SHOULDER`, `ELBOW`, `WRIST`) и только для их **primary DOF**; остальные 28 суставов и все не-основные DOF — `requiresEngineExtension: true`. В `types.ts`: `LEGACY_JOINT_KEYS` (7), `FullBodyJointKey` (35 ID, включает 7 legacy), `JointKey = FullBodyJointKey` (алиас); копии каталога — `src/data/biomechanics/full-body-joints.json`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | `.opencode/skills/biomechanics-motion-sim/references/full-body-joints.json`                                                                 |
| Пучки (каталог движения)                                  | **107 пучков**: 34 `engine: "existing"` (синхронно с `MUSCLE_CATALOG`) + 73 `proposed`; только ID/группы/суставы/слой, без moment arms/активаций; копия — `src/data/biomechanics/full-body-muscles.json`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | `.../references/full-body-muscles.json`, `src/engines/biomechanics/muscles.ts`                                                              |
| Каталог упражнений                                        | **32 конфигурации**, `schemaVersion: 1`, `generatedBy: scripts/build-biomechanics-exercises.mjs`; копии в `src/data/biomechanics/exercises.json` и `public/biomechanics/exercises.json`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | `src/data/biomechanics/exercises.json`                                                                                                      |
| HQ Open Anatomy 3D                                        | open-anatomy-3d: `open-anatomy-male.glb` 7 614 076 Б (128 мешей) / `open-anatomy-female.glb` 8 134 732 Б (133 меша; у female +5 женских органов) (glTF 2.0 + `EXT_meshopt_compression` + `KHR_mesh_quantization`, ~1.03 млн треуг., 128 (male) / 133 (female) мешей, 147 структур: skin 1, skeleton 28, muscles 41, organs 41, vessels 22, nerves 2, joints 12; статическая поза без рига); каталог 147 + русские подписи и маппинг 41 группы ↔ `groupId` наших 107 пучков (групповой, часть proposed-групп без меша; `shoulder: []` — teres_major/coracobrachialis без меша, дельты `deltoids` → `deltoid_l/r`), `ANATOMY_CATEGORY_LABELS_RU`/`anatomyCategoryRu` (12 русских категорий), `comToOpenAnatomyPosition` (`{x:-z,y,z:x}`, без зеркалирования, `z>0` справа → `x<0`); **CC BY 4.0**: BodyParts3D (DBCLS), HuBMAP, MakeHuman; атрибуция в `public/models/OPEN_ANATOMY_ATTRIBUTION.md`; GLB/каталог/атрибуция проверяются guard и 2 файловыми тестами `biomechanics-open-anatomy.test.tsx`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | `public/models/open-anatomy-*.glb`, `OPEN_ANATOMY_ATTRIBUTION.md`, `src/data/biomechanics/open-anatomy-catalog.json`, `open-anatomy-map.ts` |
| 3D-риг                                                    | 35 костей (17 прежних Humanoid + 18 новых: `Pelvis, Jaw, Left/RightClavicle, Left/RightScapula, Left/RightFootArch, Left/RightToe, Left/RightThumb1, Left/RightThumb2, Left/RightFingers1, Left/RightFingers2`), 107 `muscle_*` (109 sub-mesh), 35 суставов скина, 109 PBR-материалов, 3 текстуры, `anatomy_athlete.glb` 2.44 МБ (2 560 240 байт); соответствует каталогу 35/107; используется в опциональной «Кинематике» (анимация по фазам) и режиме `exercise`; 73 proposed — параметрические loft-приближения                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | `public/biomechanics/anatomy_rig_manifest.json`, `docs/biomechanics-execution-report.md`                                                    |
| Итерация 15 (HMR)                                         | `human-muscle-rig` v1.2.0: GLB M/F в `public/models/` + `human-muscle-rig-map.ts` (28/28 групп, 102/107 пучков; 5 unmapped), guard `check_human_muscle_rig`; ROM-справочник 33/65 DOF (`rom-reference.ts`, 18 источников); реестр PCSA/Fmax/Lopt 58/73 proposed (`muscle-source-registry.ts`, 289 значений); de Leva Table 4 + 3 радиуса + `sub-trunk` данные                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Итерация 16 (ретаргет, ROM, PCSA UI; история итерации 16) | `hmr-retarget.ts` — приближённый aim-ретаргет 35-суставных фаз на живой риг HMR (22 aim-кости, 16/35 суставов, 19 не поддержаны; rest-позиции HMR CC BY 4.0 вшиты; `pelvisPosition` ±0.4 м; мышцы/Heatmap не ретаргетятся — LBS-скиннинг HMR; `HMR_RETARGET_NOTE_RU/_EN`); ROM-справочник 35/65 DOF (22 сустава, 66 направлений, 20 источников; `yamada2025` L4–L5 2 направления, `tani2023` КПС; 30 DOF без проверенных данных; `rom-reference.ts` не менялся, реестр заморожен); реестр PCSA/Fmax/Lopt 58/73 (289 значений, 14 источников, 15 `NOT_FOUND`) показан в UI Motion Studio справочно (`biomechanics-muscle-source.ts`, `motion-muscle-source`, `NOT_IN_REGISTRY` для existing); `anthropometry.ts` — provenance σ (30 Н/см² не менялось: Erskine 2009 30±5; разброс 15–61; реестр к активации не подключён); тесты 32 файла / 606 тестов, guard 66 prod-файлов                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Итерация 17 (HMR пальцы/пояс, ROM 44/65)                  | `hmr-retarget.ts`: 48 aim-костей (spine_01..05, neck_01/02, head; girdle/acromion/scapula l/r; upper_arm/forearm/hand l/r; index/middle/ring/little `_01/_02` l/r; thumb `_01/_02` l/r; thigh/shin/foot/toes l/r; `*_03` identity), 24 из 35 суставов задают цели, 11 не поддержаны (список — `HMR_UNSUPPORTED_JOINTS`), пальцы/пояс — приближённо, rest-позиции HMR v1.2.0; ROM-справочник **44/65 DOF** (26 суставов, 85 направлений, 27 источников, 21 непокрытый DOF; +9 DOF и 7 источников по полным текстам OA: `theisen2010`, `jiang2026`, `bloemhof2025` (гольфисты), `ruiziban2020`, `eldridge2024`, `zandiyeh2024` (контрлатеральные плечи — не норма), `jankowicz2022` (MTP/TOE_IP); не включены `[ABS]` Morita/Shin, Chang 2019 whole-neck, ВНЧС в мм и др.); EN-поля `full-body.ts`/5 спек; `cv-rep-analysis.ts` + `video-analysis-profiles.json` (docs/2-дополнение; пороги иллюстративны); EN `biomechanics-cv-en.ts`/`biomechanics-motion-en.ts`; coverage `test:biomechanics:coverage` (движок 89.04% (замер до WS-D: 15/331 и 32/606) statements/lines, полный набор 87.78%; branches/functions <85%); тесты **34 файла / 698 тестов** (17/383 + 17/315), guard **67 prod-файлов** (39 TS движка + 4 data `.ts` + 20 UI + 3 скрипта + `thermal-native.ts`)                                                                                                                                                                                                                                                                                                                                                                           |
| Guard                                                     | Rust CLI `tools/he-verify/src/biomechanics.rs` (`scripts/he-verify.mjs biomechanics`; `scripts/verify-biomechanics-guards.mjs` — алиас): 0 `.py/.pyc`, нет `Math.random`, маркеров незавершённости и `NotImplementedError` в production-модуле (**67 prod-файлов**: 39 TS движка (вкл. 4 файла `talktofit-player/`, `clip-edit.ts`, `video-whatif.ts`, `rom-reference.ts`, `muscle-source-registry.ts`, `hmr-retarget.ts`, `cv-rep-analysis.ts`) включая `poses.ts`/`index.ts` + 4 data `.ts` (`arm-anatomy-map`, `arm-muscle-meshes`, `human-muscle-rig-map`, `open-anatomy-map`) + 20 UI (18 `Biomechanics*.tsx` + `BiomechanicsVideoOverlay.ts` + `BiomechanicsI18n.ts`; lowercase `biomechanics-*.ts` вкл. `biomechanics-cv-en.ts`/`biomechanics-motion-en.ts` guard-регексом `Biomechanics[A-Za-z0-9]*` не считаются; `video-analysis-profiles.json` не считается) + `thermal-native.ts` + 3 build-скрипта); каталог ≥24 упражнений (32), манифест ≥107 пучков и ≥35 костей (все имена манифеста есть в GLB); риг-GLB ≤35 МБ, заголовок `buf.len() ≥ 20` + JSON-чанк `0x4E4F534A`, skin с ≥35 суставами, ≥107 `muscle_*`, 109 PBR-материалов с `normalTexture` у всех, 3 встроенные текстуры, accessor внутри `bufferView`, 0 primitive-мешей; **HQ-валидация:** `open-anatomy-male/female.glb` (≤35 МБ, glTF 2.0, `buf.len() ≥ 20` + JSON-чанк `0x4E4F534A`, `meshes ≥120` — фактически 128/133, `extensionsUsed` содержит `EXT_meshopt_compression` и `KHR_mesh_quantization`), `open-anatomy-catalog.json` (≥147, `system=="muscles"` ≥41, непустые уникальные `key`), `OPEN_ANATOMY_ATTRIBUTION.md` (`CC BY 4.0`, `BodyParts3D`, `MakeHuman`) | `tools/he-verify/src/biomechanics.rs`                                                                                                       |

**Правило честности:** полный каталог (35 суставов/107 пучков) ≠ полная физика. Физическое ядро
(обратная динамика) реально считает 7 legacy-суставов и 34 пучка; слой полного тела `full-body.ts`
даёт кинематику 35 суставов и нормированную модельную оценку 107 пучков (0..1, PULL — не Ньютоны и не
физиологическая сила), а 3D-риг содержит 35 костей/107 `muscle_*` (73 proposed — параметрические
loft-приближения). 3D полного тела в Motion Studio: HQ Open Anatomy статична (Heatmap/выбор по 41 группе —
групповой маппинг, не по 107 пучкам), анимация фаз — в опциональной «Кинематике» на синтетическом риге;
с итерации 16 в «Анатомия · 3D → Live rig → Поза по движению» есть **приближённый** aim-ретаргет фаз на живой
риг HMR (`hmr-retarget.ts`: итерация 17 — 48 aim-костей, 24 из 35 суставов задают цели, 11 не поддержаны (пальцы/пояс — приближённо: 4 пальца по одной линии, пояс по 1 aim-кости, `*_03` identity), не суставная точность;
мышцы/Heatmap не ретаргетятся — LBS-скиннинг HMR). Всё остальное — таксономия/расширение до реализации с тестами.

## Разделение existing / proposed

- `engine: "existing"` в `full-body-muscles.json` — пучок есть в `MUSCLE_CATALOG` (`muscles.ts`) и
  физическом ядре; `engine: "proposed"` — кандидат вне `MUSCLE_CATALOG`: в 3D-риге ему соответствует
  параметрический `muscle_*` меш, а в `full-body.ts` — нормированная модельная оценка (не физическая
  сила).
- `engine.supported: true` в `full-body-joints.json` — только 7 legacy `JointKey` + `primaryDof`. Любой
  другой сустав или не-основной DOF обязан иметь `requiresEngineExtension: true`; в `full-body.ts` они
  считаются кинематически (35 суставов), но не полной обратной динамикой.
- В `MovementSimSpec` (см. `biomechanics-motion-sim/references/spec-schema.md`):
  - proposed-пучок → `engineExtensions.muscleBundles` + `requiresEngineExtension: true`;
  - новый сустав (не из 7 legacy) → `engineExtensions.joints`;
  - не-основной DOF существующего сустава → `engineExtensions.dofs` строкой `"JOINT.dof"`;
  - `requiresEngineExtension: true` у поддерживаемого legacy primary DOF — ошибка валидатора.
- **Запрещено** выдавать proposed за физическое ядро/полную физику: менять `engine`/`supported` на
  `true` можно только после появления сустава/DOF/пучка в физическом ядре (`types.ts`/`muscles.ts`/
  `kinematics.ts`/`inverse-dynamics.ts`/`simulator.ts`), тестов и зелёного `verify:biomechanics`. До этого —
  честная пометка в спеке, UI и отчёте (кинематика/нормированная оценка — не Ньютоны).
- **HQ Open Anatomy 3D** — отдельный визуальный слой (open-anatomy-3d, 41 группа мышц), а не наш
  `MUSCLE_CATALOG`/107 пучков: `open-anatomy-map.ts` связывает `groupId` каталога с ключами групп
  (chest→chest_muscles, deltoid, upper_arm_muscles, forearm_muscles, hand_muscles, back_muscles,
  trapezius, abdominal_muscles, intercostals/chest, neck_muscles, rotator_cuff, shoulder_muscles,
  quadriceps, hamstrings, gluteal, adductors, iliopsoas, pelvic_floor, calf, shin_muscles, foot_muscles);
  **группы без меша не подсвечиваются** (не придумывать соответствие): `shoulder` (`teres_major`/
  `coracobrachialis`) — `[]`, дельты — `deltoids: ['deltoid_l','deltoid_r']`, `mastication`,
  `deep_hip_rotators`, `hip` — `[]`. Покрытие 107 пучков считается из данных:
  `OPEN_ANATOMY_BUNDLE_COVERAGE` (92 mapped на 41 группу мышц, 15 unmapped в 4 группах без меша),
  `bundleIdsForGroupId`, `bundleIdsForAnatomyKey` (в порядке `FULL_BODY_BUNDLE_IDS`); в UI —
  `anatomy-selected-bundles` («Пучки движка (N)» в карточке) и `anatomy-bundle-coverage` в футере
  (без интерактива/URL). Там же `ANATOMY_CATEGORY_LABELS_RU`/`anatomyCategoryRu` (12 русских
  категорий), `ANATOMY_SYSTEM_LABELS_RU`/`anatomySystemRu` и `comToOpenAnatomyPosition` (`{x:-z,y,z:x}`:
  ЦМ не зеркалится; `z>0` — правая сторона → `x<0`). Новый/изменённый `groupId` — проверить
  `activationByAnatomyKey`, `anatomyKeysForGroupId`, `representativeBundleIdForAnatomyKey` и тест
  `biomechanics-open-anatomy.test.tsx` (18, включая 2 файловых теста GLB 128/133, каталог 147/41/уникальные; + `human-muscle-rig.test.ts` 11 и `biomechanics-live-anatomy.test.tsx` 5 — итерация 15
  ключи, атрибуцию CC BY 4.0 и покрытие 92/15 + `bundleIdsForAnatomyKey`). В панели «Анатомия» `chooseSex` без setState в updater,
  сбрасывает `readyInfo`/`unavailableReason`, `key={sex}`, чип «статичная поза»; fallback-текст
  «3D-сцена отключена; … список мышц и карточка»; OrbitControls `target` сбрасывается только при смене
  ракурса/Fit (`resetDir`), pan сохраняется.

## Протокол источников (обязателен для любого физиологического числа)

1. Сформулируй параметр: сустав/DOF или пучок, величина (ROM град, moment arm см, PCSA см², длина
   волокна, угол перистости, кривая сила–длина), сторона/пол/условия (например, угол сустава).
2. Номенклатура: **Terminologia Anatomica** (латинские имена, регион), **OpenSim-модели** (указывай
   модель, версию и файл/DOI), **BIOMECH-данные/модели**, анатомические атласы и первичные статьи.
3. Поиск — через навык `research`: `evidence_literature`/MCP `pubmed` (PubMed/Europe PMC), MCP
   `openalex`, при необходимости `evidence_trials`; перед вставкой DOI/PMID — `evidence_citation`
   (отозванную статью не цитировать). PMID/DOI по памяти не печатать.
4. Зафиксируй провенанс рядом с числом: `source`/DOI/PMID или модель+версия+таблица; уровень
   доказательности — по `research`. **Нет источника — нет числа:** пиши «нет данных» или явно
   «модельная/иллюстративная оценка» и выноси в `assumptions`/`limitations`.
5. Числа, уже лежащие в генераторе (`ARM`, `pcsa_weight`, `FL_DEFAULT`, ROM-диапазоны в `EXERCISES`) —
   **модельные константы приложения**, а не медицинские нормы; не выдавай их за персональные ROM/
   клинические ориентиры и не тиражируй в тексты как факт.

## Схема данных и требования

### `JointAngle` (`active_joints[]`, `types.ts`)

```ts
{ joint: JointKey; min_deg: number; max_deg: number; target_bottom_deg?: number }
```

- `joint` — только 7 legacy-суставов (`VALID_JOINTS` в `exercises.ts`: `ANKLE, KNEE, HIP,
LUMBAR_L4_L5, SHOULDER, ELBOW, WRIST`); `JointKey` в `types.ts` — совместимый алиас на 35
  `FullBodyJointKey`, но каталог упражнений по-прежнему валидирует 7 legacy. `min_deg < max_deg`;
  `target_bottom_deg` внутри `min_deg..max_deg` (иначе `validateExerciseConfig` вернёт ошибку).
- `JointCurve` (`kinematic_model.jointCurves[]`): `joint`, `startDeg`, `bottomDeg`, `endDeg`,
  опционально `keys[]`; 0% — старт, 50% — нижняя точка, 100% — финиш. Диапазон кривой должен лежать
  внутри `active_joints` — **это контракт/требование теста, а не проверка `validateExerciseConfig`**:
  `exercises.ts:148-203` проверяет только наличие `jointCurves`, но не диапазоны значений и не сверку
  с `active_joints`; добавляй отдельный тест или расширение валидатора.

### `MuscleBundleConfig` (`muscle_bundles[]`, `types.ts`)

```ts
{
  bundle_id: string;
  group_id: string;
  layer: 'SUPERFICIAL' | 'DEEP';
  joints: JointKey[];
  pcsa_weight: number;
  moment_arm_curve: Array<{ jointAngle: number; armCm: number }>;
  length_tension_curve: Array<{ normLength: number; forceFactor: number }>;
  biarticular_flag: boolean;
}
```

Что реально проверяет `validateExerciseConfig` (`exercises.ts:148-203`): `bundle_id` обязателен,
`pcsa_weight > 0`, обе кривые непустые; `id`, `slug`, `name_ru`, `version ≥ 1`, непустые `planes`,
`kinematic_model`, `active_joints` ≥1 (сустав из 7 legacy `VALID_JOINTS`, `min_deg < max_deg`, `target_bottom_deg`
внутри диапазона) и `muscle_bundles` ≥1, `scoring_weights` с суммой `1 ± 0.02`, `error_rules` с
`butt_wink_delta_deg > 0` и `max_shear_force_newtons > 0`, `kinematic_model.jointCurves` ≥1.
**Не проверяются** `rehab_safe_limits` (`max_shear_force_rehab_newtons`,
`max_knee_flexion_rehab_deg`) и диапазоны `jointCurves` относительно `active_joints` — это требования
контракта/тестов; при наполнении добавляй тест или расширение валидатора, не считай их проверенными.

### `MuscleBundleDef` (`MUSCLE_CATALOG`, `muscles.ts`)

- Поля: `id`, `groupId`, `nameLatin`, `nameRu`, `layer`, `joints`, `pcsaCm2`, `biarticular`,
  `optimalAngleDeg`, `stretchPerDeg`, `extraStretch?`, `infoRu`, `defaultMomentArm`,
  `defaultLengthTension`.
- `maxIsometricForceN = pcsaCm2 × MUSCLE_SPECIFIC_TENSION_N_PER_CM2` (`anthropometry.ts`; константа
  `30 Н/см²` — модельная, менять только с источником и тестом; итерация 16 — provenance-комментарий: Erskine 2009
  30±5 Н/см² (DOI 10.1007/s00421-009-1085-7, PMID 19468746), разброс по литературе 15–61 Н/см²; реестр PCSA к
  активации не подключён).
- Единицы: СИ внутри расчётов (м, кг, с, Н, Н·м), моментные плечи наружу и в кривых — **см**, углы —
  градусы (`types.ts`).

### Кривые и PCSA — что проверять

- **`moment_arm_curve`**: ≥1 точки `{ jointAngle, armCm }`, `armCm > 0`; `jointAngle` по возрастанию
  (интерполяция `interpolateCurveX` линейная); домен покрывает рабочий диапазон сустава в упражнении;
  у каждой новой кривой — источник/DOI/PMID или пометка «модельная». Для `proposed`-пучков кривые не
  выдумывать — они появляются только вместе с реализацией в движке.
- **`length_tension_curve`**: ≥1 точки `{ normLength, forceFactor }`; шкала `normLength` (1.0 —
  оптимальная длина), пик в районе 1.0, спад к краям; дефолты `FL_DEFAULT`/`FL_LONG` в `muscles.ts` —
  шаблон, а не физиологическая кривая конкретной мышцы.
- **PCSA**: `pcsaCm2 > 0` в `MUSCLE_CATALOG`, `pcsa_weight > 0` в упражнении (вес композиции пучков, а
  не доля в процентах); новые значения — из источника (анатомические/МРТ/литература) либо явно
  модельные. Не смешивать PCSA (`см²`) и `pcsa_weight` (безразмерный вес).
- Двусуставность: `biarticular_flag` в конфигурации и `biarticular` + `extraStretch` в `muscles.ts`
  должны быть согласованы; `joints` пучка — подмножество `JointKey`.

## Пайплайн: как добавить сустав/DOF/пучок/упражнение

1. **Таксономия.** Новый ID добавляй сначала в
   `.opencode/skills/biomechanics-motion-sim/references/full-body-joints.json` (регион, `side`, `parent`,
   `dof[]` с `plane`/`labelRu`) или `full-body-muscles.json` (`bundleId`, `groupId`, `bodyRegion`,
   `layer`, `joints`, `engine`), в латинской номенклатуре; затем синхронизируй копии
   `src/data/biomechanics/full-body-{joints,muscles}.json`.
2. **Спека движения.** Проверь сценарий через `validate-motion-spec.mjs` (см. `biomechanics-motion-sim`):
   неподдержанное — `requiresEngineExtension` + `engineExtensions`.
3. **Движок.** Реализация полного тела: `full-body.ts` (кинематика 35 суставов/нормированная оценка 107
   пучков, `FullBodyFrame`) + `types.ts` (`FullBodyJointKey`/`LEGACY_JOINT_KEYS`); физическое ядро:
   `types.ts`/`kinematics.ts`/`inverse-dynamics.ts`/`simulator.ts` + `muscles.ts` (`MUSCLE_CATALOG`, 34
   existing), с проверяемыми источниками; 3D — совместно с `body-map`
   (`scripts/build-biomechanics-assets.mjs` читает 107 записей из `full-body-muscles.json`: 34 existing —
   прежние лофты, 73 proposed — параметрические приближения; имена `muscle_<bundleId>`; `muscle_*` и
   манифест синхронно с `MUSCLE_CATALOG`/`full-body-muscles.json`). Для HQ-анатомии при изменении групп
   правь `src/data/biomechanics/open-anatomy-map.ts` (маппинг/подписи, `ANATOMY_CATEGORY_LABELS_RU`/
   `anatomyCategoryRu`, `comToOpenAnatomyPosition`, `shoulder: []`) и при необходимости каталог;
   модель — из open-anatomy-3d (CC BY 4.0), не руками; атрибуция в `OPEN_ANATOMY_ATTRIBUTION.md`.
   Каждый шаг — тесты + `verify:biomechanics`.
4. **Каталог.** Правь только генератор `scripts/build-biomechanics-exercises.mjs` (`ARM`, `META`,
   `GEOMETRY_MODIFIERS`, `EXERCISES`), **не** `src/data/biomechanics/exercises.json` и
   `public/biomechanics/exercises.json` руками. Затем `node scripts/build-biomechanics-exercises.mjs`
   или `npm run build:biomechanics-assets` (он запускает оба генератора). Отдельного npm-скрипта
   `build:biomechanics-exercises` нет.
5. **Проверки и отчёт.** `npm run verify:biomechanics`, `npm run test:biomechanics`,
   `npm run type-check`, `npx prettier --check <исходники/тесты/скрипты/навыки>`, `git diff --check`;
   4 JSON в `src/data/biomechanics/` (`anatomy-rig-manifest.json`, `exercises.json`, `open-anatomy-catalog.json`, `talktofit-map.json`)
   не форматируются/генерируемые. В отчёте — что добавлено,
   источник каждого числа, что осталось `proposed`/`requiresEngineExtension`.

## Лимиты и инварианты

- Guard (Rust CLI `tools/he-verify/src/biomechanics.rs`, 67 prod-файлов: 39 TS движка (вкл. 4 файла `talktofit-player/`, `clip-edit.ts`, `video-whatif.ts`, `rom-reference.ts`, `muscle-source-registry.ts`, `hmr-retarget.ts`, `cv-rep-analysis.ts`) включая `poses.ts`/`index.ts` + 4 data `.ts` (`arm-anatomy-map.ts`, `arm-muscle-meshes.ts`, `human-muscle-rig-map.ts`, `open-anatomy-map.ts`) + 20 UI (18 `Biomechanics*.tsx` + `BiomechanicsVideoOverlay.ts` + `BiomechanicsI18n.ts`; lowercase `biomechanics-*.ts` вкл. `biomechanics-cv-en.ts`/`biomechanics-motion-en.ts` не считаются; `video-analysis-profiles.json` не считается) + `thermal-native.ts` + 3 build-скрипта; HQ-валидация GLB/каталога/атрибуции + HMR) жёстко проверяет минимальные пороги
  (сейчас 32 упражнения, ≥107 пучков, ≥35 костей, ≥107 `muscle_*`, ≥35 суставов скина, 109 PBR-материалов
  с `normalTexture`, 3 текстуры; для GLB — `buf.len() ≥ 20` + JSON-чанк `0x4E4F534A` в обеих секциях —
  legacy-риг и HQ, иначе честный fail на усечённом/битом файле вместо паники) — растим каталог осознанно, синхронно обновляя `src` и `public`
  генератором; руками не править `public/`.
- `MUSCLE_CATALOG` (34), `engine: "existing"` в `full-body-muscles.json` (34) и 34 existing-лофта в
  `scripts/build-biomechanics-assets.mjs` должны совпадать по ID/группам/слоям/суставам; остальные 73
  proposed строятся параметрическими loft-приближениями по регионам (не анатомически точные формы; без
  выдуманных PCSA/плеч/ROM).
- `full-body-joints.json` `engineJointKeys` (7) = `LEGACY_JOINT_KEYS` в `types.ts` (подмножество
  `JointKey = FullBodyJointKey` 35); новый сустав полного тела — повод обновить `FullBodyJointKey`,
  оба JSON (references + `src/data`), `full-body.ts`, тесты и `requiresEngineExtension` у затронутых DOF;
  новый legacy-сустав физического ядра — отдельное расширение `kinematics.ts`/`inverse-dynamics.ts`.
- HQ-анатомия: 147 структур/41 группа, каталог и маппинг — наши данные (`open-anatomy-catalog.json`,
  `open-anatomy-map.ts`), GLB — адаптированные open-anatomy-3d (CC BY 4.0, атрибуция BodyParts3D/HuBMAP/
  MakeHuman обязательна, `OPEN_ANATOMY_ATTRIBUTION.md`); GLB/каталог/атрибуция проверяются guard и 2 файловыми
  тестами `biomechanics-open-anatomy.test.tsx` (128 (male)/133 (female) мешей, ≤35 МБ, Meshopt/quantization,
  147/41, уникальные ключи, CC BY 4.0); Heatmap — групповая модельная оценка (41 vs 107),
  не по пучкам; HQ-модель статична (без рига).
- Не менять чужие WIP-файлы; коммит/push — только по явной просьбе.

## Ревью-чеклист

- [ ] Новые физиологические числа (ROM, moment arm, PCSA, fiber length, кривые) имеют источник/DOI/
      PMID или явную пометку «модельная оценка».
- [ ] `proposed`/`requiresEngineExtension` не превращены в «реализовано» без кода и тестов.
- [ ] `active_joints`/`jointCurves`/`muscle_bundles` проходят `validateExerciseConfig`.
- [ ] `exercises.json` перегенерирован, `src`/`public` синхронны, `MUSCLE_CATALOG` и манифест
      синхронны.
- [ ] `verify:biomechanics` (Rust CLI, 67 prod), `test:biomechanics` (34 файла / 698 тестов), `test:biomechanics:coverage` (89.04% (замер до WS-D: 15/331 и 32/606)/87.78% statements/lines; branches/functions <85%), `type-check` (tsgo),
      Prettier, `git diff --check` зелёные; guard не ослаблен; атрибуция Open Anatomy (CC BY 4.0) сохранена.
- [ ] В отчёте честно перечислено, какие суставы/DOF/пучки остаются только каталогом, а HQ-Heatmap —
      групповой (41 группа, часть proposed-групп без меша).

## Итерация 18 (29.12.2026)

- `open-anatomy-map.ts`: EN-словари `ANATOMY_SYSTEM_LABELS_EN` (7), `ANATOMY_CATEGORY_LABELS_EN` (12), `ANATOMY_LABELS_EN` (41 = каталожные EN-метки), `OPEN_ANATOMY_ATTRIBUTION_EN`, `OPEN_ANATOMY_DISCLAIMER_EN`; функции `anatomyLabelEn/anatomySystemEn/anatomyCategoryEn` (own-key), RU `anatomySystemRu/anatomyCategoryRu` — тоже own-key; каталог 147/41 не менялся.
- Панели: `BiomechanicsAnatomyPanel.tsx` (единый источник EN-строк), `BiomechanicsOpenAnatomy3D.tsx` (`anatomyLabelEn` для hover/лейблов), `arm-anatomy-map.ts` (EN → `anatomyLabelEn`); `biomechanics-open-anatomy.test.tsx` 16 → 18, `arm-anatomy-3d.test.tsx` (+prototype-ключи `reason` RU/EN).
- **Счётчики/проверки итерации 18:** `test:biomechanics` — **34 файла / 698 тестов** (движок 17/383 + UI 17/315), `npm run type-check` — exit 0, `verify:biomechanics` — **67 prod-файлов** (без изменений), `verify:apk-design` — OK, `test:biomechanics:coverage` — Statements/Lines **90.29%** (51533/57073), Branches **80.28%** (10235/12749), Functions **85.76%** (1380/1609), exit 0 (функции ≥85%; branches <85% честно, без `v8 ignore`); build clean worktree — `✓ built in 1m 46s` промежуточная и финальная `✓ built in 11m 42s` при загруженной машине (PWA 393 entries / 98316.35 KiB); Chrome-QA RU/EN 390×844/1440×900 — `QA_ISSUES=0` (см. `docs/biomechanics-execution-report.md` §2).
