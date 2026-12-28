---
name: Body Map (карта мышц и 3D-модель тела)
description: Когда и как делать карту мышц/модель тела — 2D js-rich-body-highlighter, 3D-риг anatomy_athlete.glb (Three.js/Biomechanics3DView) и HQ Open Anatomy 3D (open-anatomy-3d, 147 структур/41 группа, CC BY 4.0; BiomechanicsOpenAnatomy3D/BiomechanicsAnatomyPanel), маппинг MuscleKey и пучков, полное тело, совместная работа с biomechanics-motion-sim, стиль/лицензии/доступность/APK-офлайн/тесты
---

# Body Map (карта мышц / 3D-модель тела)

Используй этот навык для любых задач «карта тела», «карта мышц», heatmap мышц, силуэт front/back, визуализация подходов по мышцам, шаринг-карточка с телом, а также если просят «модель бодибилдера» в дневнике/итогах/аналитике. Для 3D-анатомии/рига/полного тела и симуляции движения этот навык работает **в паре с `biomechanics-motion-sim`**: сначала загрузи оба навыка.

## Совместная работа с `biomechanics-motion-sim` (обязательно для 3D/полного тела)

- **`biomechanics-motion-sim`** — движение: `MovementSimSpec` (полное тело: 8 регионов, 35 суставов/DOF,
  107 пучков), фазы, таймлайн, мышцы только с тягой, валидатор `scripts/validate-motion-spec.mjs`,
  `full-body.ts` (кинематико-нормированный слой) и Motion Studio `BiomechanicsMotionSim` (5 табов; сцена —
  HQ Open Anatomy 3D по умолчанию / «Кинематика» / SVG-фолбэк; инспектор, график).
- **живая 3D-анимация упражнений TalkToFit (итерация 10, MIT):** `src/engines/biomechanics/talktofit-player/` (плеер
  asset/paint/skin/index, three.js, динамический import) + `BiomechanicsTalkToFit3D.tsx/.css` + офлайн-ассеты
  `public/biomechanics/talktofit/` (29 клипов male / 2 рига / скин / 33 оборудования, 15.03 MiB, собираются
  `scripts/build-biomechanics-talktofit.mjs` из `assets-src/biomechanics/talktofit/`); переключатель в LabHub
  `biomech-3d-source-own|talktofit` (один WebGL); это риггированная 3D-модель человека TalkToFit (не open-anatomy),
  атрибуция TalkToFit + gym3d (MIT) в UI (`talktofit-attribution`).
- **`body-map` (этот навык)** — анатомия/визуал: 2D-карта `js-rich-body-highlighter`, 3D-риг
  `public/models/anatomy_athlete.glb` (Three.js, `Biomechanics3DView`/`BiomechanicsLabHub`), HQ Open Anatomy 3D
  (`public/models/open-anatomy-{male,female}.glb`, open-anatomy-3d, `BiomechanicsOpenAnatomy3D`,
  `BiomechanicsAnatomyPanel`, `open-anatomy-catalog.json`/`open-anatomy-map.ts` — включая
  `comToOpenAnatomyPosition`, `ANATOMY_CATEGORY_LABELS_RU`/`anatomyCategoryRu`), маппинг
  `MuscleKey` ↔ `MUSCLE_CATALOG`/`full-body-muscles.json` ↔ кости/меши, лицензии/ассеты, доступность,
  APK/офлайн, визуальный QA.
- Полный контракт 3D-рига, HQ-анатомии, полного тела и пайплайна ассетов: `references/3d-anatomy-rig.md`.
- Профильные навыки рядом: `biomechanics-3d-ui` (UX/производительность 3D-вьюера/Motion Studio/«Анатомии»/«Поз»),
  `biomechanics-anatomy-content` (источники/наполнение рига, HQ-каталога и пучков), `biomechanics-engine`
  (инварианты движка) — загружай по вопросу.
- Правило честности: 3D-риг покрывает каталог полного тела (35 костей, 107 `muscle_*`, 109 sub-mesh, 2.44 МБ;
  73 proposed — параметрические loft-приближения), а HQ Open Anatomy 3D — 147 структур/41 группу мышц
  (128 (male) / 133 (female) мешей, ~1.03 млн треуг., статическая поза без рига, Heatmap по 41 группе vs 107 пучков — маппинг групповой,
  часть proposed-групп без меша; GLB/каталог/атрибуция проверяются guard (67 prod) и 2 файловыми тестами). Итерация 15: добавлен живой риг `human-muscle-rig` v1.2.0 (GLB M/F 2.17/2.19 МБ в `public/models/`, LBS 118 суставов, 4 слоя, 8 клипов, палитра 512 ячеек; `human-muscle-rig-map.ts` — 28/28 групп движка, 102/107 пучков, 5 пучков без структур: `longus_colli`, `diaphragm`, `subclavius`, `fibularis_tertius`, `plantaris`; `BiomechanicsLiveAnatomy3D` + `anatomy-mode-live` в AnatomyPanel; guard `check_human_muscle_rig`). Итерация 16: приближённый aim-ретаргет 35-суставных фаз на живой риг HMR (`hmr-retarget.ts`; мышцы/Heatmap не ретаргетятся — LBS-скиннинг HMR; не суставная точность); в «Анатомии» — `live-anatomy-pose-controls` (тумблер, 5 FULL_BODY-спек, фаза 0–100, reset, note RU/EN), `data-pose-source` (motion > clip > rest). **Итерация 17:** `hmr-retarget.ts` расширен на пояс и пальцы — **48 aim-костей** (`spine_01..05`, `neck_01/02`, `head`; `girdle/acromion/scapula l/r`; `upper_arm/forearm/hand l/r`; `index/middle/ring/little _01/_02 l/r`; `thumb _01/_02 l/r`; `thigh/shin/foot/toes l/r`; `*_03` identity), **24 из 35** суставов задают цели, **11 не поддержаны** (`TEMPOROMANDIBULAR`, `COSTOVERTEBRAL`, `PUBIC_SYMPHYSIS`, `PROXIMAL_RADIOULNAR`, `DISTAL_RADIOULNAR`, `PATELLOFEMORAL`, `PROXIMAL_TIBIOFIBULAR`, `DISTAL_TIBIOFIBULAR`, `SUBTALAR`, `MIDTARSAL`, `TARSOMETATARSAL`; ротация предплечья/radius twist намеренно не сделана); rest-позиции HMR v1.2.0 (`girdle_r`, `acromion_r`, `scapula_r`, фаланги `index/middle/ring/little/thumb _01.._03_r`, `_l` — зеркало X; JSON в репо не входит, CC BY 4.0); координаты `(x вперёд, y вверх, z вправо) → HMR (−z, y, x)`; `pelvisPosition` ±0.4 м; маппинг пояса `girdle ← STERNOCLAVICULAR→ACROMIOCLAVICULAR`, `acromion ← ACROMIOCLAVICULAR→SCAPULOTHORACIC`, `scapula ← SCAPULOTHORACIC→SHOULDER` — после позвоночника/шеи и до цикла конечностей; пальцы после `hand` (`_01 ← FINGER_MCP→FINGER_PIP`, `_02 ← FINGER_PIP→FINGER_DIP`, 4 пальца по одной линии — приближение; `thumb_01 ← THUMB_CMC→THUMB_MCP`, `thumb_02 ← THUMB_MCP→THUMB_IP`); приближения — пояс по 1 aim-кости на кость, стопа/носки; ретаргет — в `body-map/references/3d-anatomy-rig.md`. В Motion Studio 3D полного тела: HQ — статична (меняются Heatmap/выбор),
  анимация фаз — только в опциональной «Кинематике» на синтетическом риге; без WebGL — SVG-фолбэк.
  `Biomechanics3DView` (режим `exercise`) ставит позу/силы упражнения из legacy `SimulationFrame`
  (`fullBodyFrame` — опциональный хук Heatmap, не передаётся; `selectedBundleId` передаётся для HUD).
  Слой `full-body.ts` — кинематико-нормированный (не полная физика ОД); не выдавай HQ/2D-фолбэк за
  анимированную анатомию, а `requiresEngineExtension` в спеке — за готовую физику.

## Стек (уже установлен)

- `js-rich-body-highlighter@0.1.1` (MIT, React wrapper, ~30 КБ gzip JS, 8 WebP-иллюстраций ~0.67 МБ всего; видимая ~64–106 КБ). Пакет в `package.json`; при повторной установке: `npm install js-rich-body-highlighter@0.1.1`.
- React 18, Vite, TypeScript. Плагины визуальной работы уже стоят: `opencode-design-system@1.1.0` (скиллы `opencode-design-visual-direction`, `opencode-design-interface-craft`, `opencode-design-token-accessibility`, тулы `design_system.preview/analyze/screen_spec`), `@frontendxlab/opencode-visual-inspector@1.5.1`, глобальные `frontend-design`, `no-slop-ui`, `a11y-debugging`, `chrome-devtools`, `playwright-cli`. Дополнительные OpenCode-плагины для карты тела не нужны.
- `three@0.160.1` уже есть в проекте. Для 2D-карты в дневнике/итогах 3D не обязателен; для 3D-анатомии в «Интеллектуальных тренировках» уже работает модуль `BiomechanicsLabHub`/`Biomechanics3DView` (Three.js PBR, `GLTFLoader`, `anatomy_athlete.glb` 2.44 МБ, 109 sub-mesh, 35 костей, 107 пучков), а для HQ-анатомии — `BiomechanicsOpenAnatomy3D`/`BiomechanicsAnatomyPanel` (open-anatomy-3d, `open-anatomy-male.glb` 7.61 МБ / `open-anatomy-female.glb` 8.13 МБ, `GLTFLoader`+`MeshoptDecoder`, 147 структур/41 группа, ~1.03 млн треуг.) — используй их, а не отдельный 3D-стек. Детали — `references/3d-anatomy-rig.md`.

## API (проверено по `node_modules/js-rich-body-highlighter/dist/*.d.ts`)

```tsx
import { MuscleMap } from 'js-rich-body-highlighter/react';

<MuscleMap
  gender="male" // 'male' | 'female', default 'male'
  view="front" // 'front' | 'back'
  theme="dark" // 'light' | 'dark' — выбирай под тему приложения
  width="100%" // number | string, default '100%'
  highlights={[{ group: 'chest', intensity: 72, color: accent }]}
  color="#ff0000" // глобальный цвет highlight, если не задан в элементе
  blendMode="multiply" // default 'multiply' — цвет «ложится» в рельеф мышц (3D-эффект)
  hoverHighlight
  onMuscleClick={(m) => setSelected(m.group)} // m: { id, group, name }
/>;
```

- `highlights`: `{ group?, id?, intensity: 0..100, color? }[]`; `group` зажигает все маски группы в текущем поле;`id` — одну маску; дубликаты схлопываются по max intensity. Группы: `chest, shoulders, biceps, triceps, forearms, abs, obliques, upper_back, lats, lower_back, glutes, quads, hamstrings, calves`.
- Ядро без React: `import { MuscleMap, MUSCLE_GROUPS, MUSCLES, getMuscles } from 'js-rich-body-highlighter'` (36 масок в дефолтном реестре — male/female × front/back).
- Свои картинки/маски: `bodySrc?: string | { front?, back? }` и `registry?: MuscleDefinition[]` (viewBox исходника 1365×2048 px = 0 0 361.16 541.87; кастомные пути трассировать в этом viewBox). `npm run check` не требуется, но `npm run build` должен успешно эмитить webp-ассеты.

## Маппинг канонических `MuscleKey` → группы библиотеки

Канон: `src/engines/workout-summary.engine.ts` (`MuscleKey`, `MUSCLE_LABELS`, `MUSCLE_COLORS`). Маппинг держать в одной чистой функции-адаптере (например, `src/engines/body-map.engine.ts`), покрыть юнит-тестами:

| MuscleKey                            | Группы библиотеки                                                               |
| ------------------------------------ | ------------------------------------------------------------------------------- |
| chest                                | chest                                                                           |
| back                                 | upper_back, lats, lower_back (все три — одна интенсивность)                     |
| shoulders                            | shoulders                                                                       |
| biceps / triceps / forearms          | biceps / triceps / forearms                                                     |
| core                                 | abs, obliques                                                                   |
| quads / hamstrings / glutes / calves | одноимённые                                                                     |
| traps                                | upper_back (отдельной маски нет; при merge брать max/сумму по правилу адаптера) |
| arms                                 | biceps, triceps, forearms                                                       |
| legs                                 | quads, hamstrings, glutes, calves                                               |
| fullbody, other                      | на карту не выводить, показать в легенде/таблице «Прочее»                       |

- Интенсивность 0–100 считать из реальных подходов/неделю (те же `buildWorkoutSummary`/`volumeAdvice`, неделя с понедельника, локальные ISO-даты), нормируя к ориентирам (MEV/MRV) или к максимуму периода; нет данных — нейтральное тело + «нет данных», не выдуманные нули/цвета.
- Цвета брать из токенов/канона (не hex-литералы в разметке); если библиотеке нужен конкретный цвет — резолвить токен в JS или брать `MUSCLE_COLORS`/статусные цвета из движка.

## «Красивая модель бодибилдера» — визуальное направление

- Основа красоты — детализированная иллюстрация + `mix-blend-mode: multiply` (не плоские полигоны). Для тёмной темы APK: `theme="dark"`, карточка-«арена» с мягким радиальным светом, тонкой рамкой и акцентом `var(--accent)`; для светлой — `theme="light"`, светлый фон и контурная тень. Не перекрашивать тело целиком.
- Front и back — рядом на десктопе/широкой карточке, на 390px — переключатель `front/back` (две кнопки ≥44px) или горизонтальный свайп; сохранять пропорции (не растягивать `width/height` вручную).
- Вокруг модели: легенда «мышца · подходы/нед · статус» (ниже MEV / норма / выше MRV), селектор периода, цифры `tabular-nums`. Hover/тап — подсветка группы и краткая сводка, но не единственный способ узнать значение.
- Учитывать `gender` из профиля (male/female), не угадывать; при отсутствии пола — male по умолчанию и явный переключатель не обязателен, если продукт не просит.

## Доступность (обязательно)

- У SVG библиотеки нет ARIA/клавиатуры: клики только pointer. Поэтому визуал помечай как декоративный (`aria-hidden` на обёртке или `role="img" + aria-label`) и дублируй доступной легендой/таблицей: кнопки-строки мышц (≥44×44px), keyboard focus, `aria-pressed`, текст статуса (не только цвет), таблица «мышца — подходы — ориентир — статус».
- Контраст текста AA; `prefers-reduced-motion` для любых анимаций; тап по мелким маскам на теле не считать основным способом выбора.

## Офлайн, APK, производительность

- **Ловушка Vite dev (проверено 2026-12-20):** если оставить пакет в `optimizeDeps` (предсборка `.vite/deps`), `new URL('./bodies/*.webp', import.meta.url)` резолвится в `/node_modules/.vite/deps/bodies/...` и Vite отдаёт `index.html` (200 `text/html`) вместо WebP — модель пустая. В `vite.config.ts` обязательно `optimizeDeps.exclude: ['js-rich-body-highlighter']`; тогда dev отдаёт `/node_modules/js-rich-body-highlighter/dist/bodies/*.webp` (`image/webp`), а `npm run build` должен эмитить webp в `dist/assets` (проверять фактически).
- Библиотека использует `new URL('./bodies/<...>.webp', import.meta.url)`: Vite эмитит 8 webp как отдельные ассеты, в рантайме грузится только видимая (~64–106 КБ). Никаких CDN; всё работает офлайн в APK WebView.
- Тяжёлые расчёты/агрегации — в `useMemo`/движке, не в рендере; при необходимости лениво грузить компонент (`React.lazy`) или рендерить карту только на открытой вкладке «Итоги».
- Проверить `npm run build` (ассеты в `dist/assets`) и в APK WebView: загрузку webp и `mix-blend-mode`; на слабых устройствах не держать одновременно две большие карточки с телом без нужды.

## Тесты и ловушки

- `MuscleMap` создаёт SVG в `useEffect`: `renderToStaticMarkup` даст только пустую обёртку — для компонента использовать `@testing-library/react` `render` (jsdom), а статическую легенду/таблицу можно проверять `renderToStaticMarkup`.
- Тестировать: маппинг всех `MuscleKey` (включая `fullbody/other` → без масок), расчёт интенсивности (нет данных → без highlight; клип 0..100), число масок/групп для male/female × front/back, `onMuscleClick` возвращает `group/id`, пустое состояние, отсутствие выдуманных цифр.
- Визуальный QA: 390×844 и 1440×900, light/dark, male/female, front/back; проверить загрузку картинок, отсутствие layout shift/overflow, консоль; `design_system.analyze/check` для токенов и `design_system.preview` для показательного HTML.
- 3D/HQ-тесты и QA: `biomechanics-open-anatomy.test.tsx` (18: каталог 147/41 и русские подписи/12 категорий, маппинг `groupId ↔ anatomy-key` и `shoulder: []`/дельты `deltoids`, покрытие 107 пучков `OPEN_ANATOMY_BUNDLE_COVERAGE` 92/15 и `bundleIdsForAnatomyKey`, `comToOpenAnatomyPosition` без зеркалирования, агрегация, fallback «3D-сцена отключена; … список мышц и карточка», панель с `chooseSex`/`key={sex}`/«статичная поза»/`anatomy-selected-bundles`/`anatomy-bundle-coverage`, один WebGL с Motion Studio; 2 файловых теста — GLB `open-anatomy-male/female.glb` glTF 2.0/Meshopt/quantization/128/133 меша/≤35 МБ, каталог 147/41/уникальные ключи, атрибуция CC BY 4.0/BodyParts3D/MakeHuman), `biomechanics-motion-sim.test.tsx` (40: HQ по умолчанию + «Кинематика» + SVG-фолбэк, `tensionNorm` по `tensionNorm`, FullBody3D, сводка 8 регионов и гравитационная сводка `motion-gravity-summary` 13 строк Н·м (итерация 15; ранее 12) + проп `anthropometry`; итерация 16 — блок `motion-muscle-source`; итерация 17 — EN Motion Studio, hint `44 из 65 DOF` / `44 of 65 catalog DOFs`), `biomechanics-live-anatomy.test.tsx` (15: HQ/live, 28 групп, клипы, RU/EN, `live-anatomy-pose-controls`, `data-pose-source`, reduced-motion), `biomechanics-labhub-en.test.tsx` (20), `biomechanics-muscle-source.test.ts` (8), `biomechanics-video-whatif-en.test.tsx` (6), `biomechanics-i18n.test.tsx` (18); полный набор — 34 файла / 698 тестов (движок 17/383 + UI 17/315; история 6/89 → 9/129 → 13/189 → 13/218 → 13/243 → 13/273 → 13/287 → 14/301 → 15/309 → 17/343 → 21/393 → 21/417 → 23/450 → 23/460 → 28/547 → 32/606 → 33/640 → 34/698); guard 67 prod; coverage — 89.04%/87.78% statements/lines (замер до WS-D: 15/331 и 32/606; итоговый прогон 33/640 — 88.09% / 78.3% / 78.18%; branches/functions <85%). QA-волна HQ (Chrome 1440×900/390×844, dark/light/amoled, `%TEMP%\biomech-oan-qa\*`): HQ/фазы/Heatmap/выбор/«Кинематика»/«Анатомия» male+female/слои, overflow 0; волна 9 (`biomech-wave9-qa`, 390×844/1440×900): `motion-gravity-summary` (12 строк, Н·м/Дж, масса 70 кг профиля), `anatomy-bundle-coverage` 92/107, `anatomy-selected-bundles` (4 пучка квадрицепса), темы dark/light/amoled, overflow 0, `QA_ISSUES=[]`; FPS/RAM HQ на физическом GPU/Android не измерялись.
- Лицензия MIT (2D-библиотека): не удалять `LICENSE` пакета; при копировании иллюстраций/реестра в `public/`/репозиторий — сохранить копирайт/MIT-уведомление; чужие картинки из приложений-конкурентов не брать.
- **HQ Open Anatomy 3D — CC BY 4.0** (open-anatomy-3d; адаптированные BodyParts3D © DBCLS, HuBMAP, MakeHuman): атрибуцию не удалять — `public/models/OPEN_ANATOMY_ATTRIBUTION.md`, `OPEN_ANATOMY_ATTRIBUTION_RU`/`anatomy-attribution` в UI; для личного приложения лицензия не блокер, но кредиты обязательны; не подменять модели процедурными примитивами.

## Альтернативы (проверены, по умолчанию НЕ ставить)

- `react-body-highlighter` (MIT) — плоские SVG-полигоны, проще выглядит; годится только как запасной вариант/референс.
- `body-muscles` (Apache-2.0, 70+ регионов) — техническая анатомическая карта, много мелких зон; сложнее мапить и менее «бодибилдерская» визуально.
- `human-muscle-rig` v1.2.0 (`robin38n/human-muscle-rig`, CC BY 4.0) — **live-риг добавлен в итерации 15** (`anatomy-mode-live`): LBS-скиннинг 118 суставов, 8 клипов, 4 слоя (muscles/bones/connective/shell), 28/28 групп движка и 102/107 пучков; итерация 16 — приближённый aim-ретаргет 35-суставных фаз (`hmr-retarget.ts`; мышцы/Heatmap не ретаргетятся); итерация 17 — **48 aim-костей, 24 из 35 суставов задают цели, 11 не поддержаны** (`TEMPOROMANDIBULAR`, `COSTOVERTEBRAL`, `PUBIC_SYMPHYSIS`, `PROXIMAL_RADIOULNAR`, `DISTAL_RADIOULNAR`, `PATELLOFEMORAL`, `PROXIMAL_TIBIOFIBULAR`, `DISTAL_TIBIOFIBULAR`, `SUBTALAR`, `MIDTARSAL`, `TARSOMETATARSAL`; пальцы/пояс — приближённо, `*_03` identity); остаётся 11 неподдержанных суставов, 5 пучков без структур HMR и объединение с 147-структурным HQ.
- `open-anatomy-3d` — **уже интегрирован** как HQ Open Anatomy 3D (не «альтернатива»): `open-anatomy-{male,female}.glb` (~7.6/8.1 МБ, ~1.03 млн треуг., 128 (male) / 133 (female) мешей, 147 структур/41 группа, Meshopt+quantization, статическая поза, без материалов/текстур), CC BY 4.0 (BodyParts3D/HuBMAP/MakeHuman — атрибуция в `public/models/OPEN_ANATOMY_ATTRIBUTION.md`). Используется во вьюере `BiomechanicsOpenAnatomy3D` на Three.js 0.160.1 + `MeshoptDecoder` (не R3F); GLB/каталог/атрибуция проверяются guard (67 prod) и 2 файловыми тестами; Heatmap групповой 41 vs 107; FPS/RAM ~1.03M треуг. на физическом GPU/Android не измерялись.
- Кастомная «модель бодибилдера»: `bodySrc` + собственный `registry` путей в том же viewBox; не подменять иллюстрацию без перетрассировки масок.

## Итерация 18 (29.12.2026)

- `open-anatomy-map.ts`: EN-словари 41/7/12 + `OPEN_ANATOMY_ATTRIBUTION_EN`/`OPEN_ANATOMY_DISCLAIMER_EN`, `anatomyLabelEn/anatomySystemEn/anatomyCategoryEn` (own-key), RU `anatomySystemRu/anatomyCategoryRu` own-key; `BiomechanicsMotionSim` передаёт `locale={locale}` в `BiomechanicsOpenAnatomy3D`; `BiomechanicsAnatomyPanel` — единый источник EN.
- **Счётчики/проверки итерации 18:** `test:biomechanics` — **34 файла / 698 тестов** (движок 17/383 + UI 17/315), `npm run type-check` — exit 0, `verify:biomechanics` — **67 prod-файлов** (без изменений), `verify:apk-design` — OK, `test:biomechanics:coverage` — Statements/Lines **90.29%** (51533/57073), Branches **80.28%** (10235/12749), Functions **85.76%** (1380/1609), exit 0 (функции ≥85%; branches <85% честно, без `v8 ignore`); build clean worktree — `✓ built in 1m 46s` промежуточная и финальная `✓ built in 11m 42s` при загруженной машине (PWA 393 entries / 98316.35 KiB); Chrome-QA RU/EN 390×844/1440×900 — `QA_ISSUES=0` (см. `docs/biomechanics-execution-report.md` §2).
