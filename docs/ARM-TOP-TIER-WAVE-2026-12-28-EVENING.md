# ARM — волна 28.12.2026 (вечер): полный остаток — атлеты за столом, Supabase v2, meshopt, RU/EN/ES, raycast

Продолжение волн 28.12.2026 (`docs/ARM-TOP-TIER-WAVE-2026-12-28-P2-5-MESHES.md`,
`docs/ARM-TOP-TIER-WAVE-2026-12-28-MORNING.md`). Закрывает «остаток» из отчёта дневной волны:
люди за столом в 3D-сцене борьбы, серверные/UI-ограничения Supabase-клуба, meshopt-сжатие GLB,
языки сверх RU/EN (третий язык — испанский + полная EN/ES локализация ARM-модуля), raycast-тест.

## 1. 3D-сцена «Борьба за столом»: стол и два полных атлета (корпус работает)

- `ArmWrestlingMatch3D.tsx` переписана: вместо двух отдельных рук — **два полных атлета за столом**
  из локального риггированного `public/models/anatomy_athlete.glb` (35 костей, 107 мышечных пучков
  `muscle_*`, `body_skin_surface`; 63 104 треуг.). Клонирование соперника — `SkeletonUtils.clone`
  (корректная перевязка SkinnedMesh на свои кости).
- `arm-match-athlete.ts` (новый): `prepareArmAthlete` (кости/мышцы/кожа из сцены),
  `ARM_KEY_TO_ATHLETE_MUSCLES` — карта 18 ARM-мышц (+ `pectoralis`) на **реальные пучки полного тела**,
  включая корпус: `back_pressure` → широчайшие/разгибатели спины/трапеция/ромбовидная/подостная/
  подлопаточная, `core_anchor` → прямая/косые/поперечная живота + квадратная поясницы + подвздошно-
  поясничная; `armMatchAthleteDrive(p, wobble)` — детерминированная поза корпуса (наклон вперёд,
  боковой наклон и скрутка к рабочей руке растут при атаке, при защите — назад/раскрытие);
  `poseArmMatchAthlete` — посадка на стул (таз/бёдра/голени/стопы), установка правого плеча в цель,
  2-звенный IK борющейся руки (кисть в захвате, локоть тянется к подушке), левая рука — упор в край
  стола (IK с полюсом). Возвращает мировые позиции суставов + `armReachDelta` (промах IK).
- Сцена: стол 0.92×0.72 м на высоте 0.74 м с ножками/фартуком, подушки (зелёная — вы, красная —
  соперник), центральная линия, два стула под атлетами, пол-круг; камера/свет/туман перенастроены
  под полный рост (портрет 390×844 и десктоп 1440×900 — вписано, проверено скриншотами).
- Подсветка: слабые точки техники → мышцы руки **и корпуса** по уровню нагрузки (только свой атлет,
  max-severity, как раньше); когда поединок идёт (`state.t > 0`) мышцы спины и кора дополнительно
  подсвечиваются как работающие (базовый `ok`, яркость растёт с запасом сил, слабая точка всегда
  приоритетнее). Соперник — нейтральный сине-серый тон; кожа — полупрозрачная оболочка (0.13).
- HUD `data-testid="armw-match-body"`: «Корпус в борьбе: вы — наклон/бок/скрутка · соперник — …»
  (`data-own-lean`, `data-own-side`, `data-own-twist`, `data-opp-lean`) + пояснение, что корпус
  работает (спина/кор) и что это эвристика, не измерение силы. Тексты сцены — RU/EN/ES
  (`armL/armPick/armLocalize`, партиция `ui-07`).
- Тесты: `arm-match-athletes.test.tsx` (8) — 107 пучков/кости в GLB, карта мышц (включая корпус),
  IK для прогресса −1…+1 (кисть в захвате, локоть у подушки ≤0.2 м, вторая рука на столе, стопы у пола,
  таз на сиденье, голова выше плеч), `armMatchAthleteDrive` (атака/защита/клэмп/NaN/детерминизм),
  HUD корпуса меняется в поединке, RU/EN/ES без кириллицы в EN/ES.

## 2. Supabase v2 (применено live): owner-флаг, инвайты, имена, анти-сибил рейтингов

- Миграция `supabase/migrations/20261228_arm_club_server_v2.sql` (additive/идемпотентна; тот же блок
  дописан в конец `supabase/bootstrap.sql`) **применена к живому проекту** `dbdavxlgbextipxpdibk`
  (повторное применение exit 0).
- `arm_club_members_list()`: + `is_self boolean`, `caller_role text` (в конец колонок); UI показывает
  owner-действия только owner'у, на своей строке — переименование/«Выйти» без смены роли/удаления.
- `arm_club_invites_list()`: активные инвайты клубов owner/coach (`club_id, code, role, created_at,
  expires_at`, без токенов); UI — секция «Активные приглашения» (код/роль/срок, «Отозвать» — owner/coach,
  см. §8).
- `arm_club_accept_invite(p_code, p_display_name default '')` (старый 1-арг вызов совместим),
  `arm_club_set_display_name(p_display_name)` (`invalid_display_name`, trim 1..40, без управляющих
  символов), `arm_club_invite_revoke` разрешён также coach своего клуба.
- `arm_program_rate`: allowlist `program_id` `^[a-z0-9][a-z0-9_-]{2,47}$` (`invalid_program_id`),
  лимит 20 новых оценок/час и 100/сутки на `member_token` (таблица `arm_rating_events` под RLS без
  политик/грантов; переоценка лимит не расходует; `rate_limited`), сохранены потолок 500/программа,
  `votes/avg` без токенов, запрет `__proto__/constructor/prototype`, `stars` 1..5. Advisory-lock'и
  и `NOT VALID`-CHECK добавлены по ревью (см. §8).
- UI: даты `joinedAt/expiresAt` локально (RU `ДД.ММ.ГГГГ`, EN/ES ISO; невалидная — как есть);
  новые коды ошибок локализованы (RU/EN/ES).
- Живая проверка: **73 проверки PASS** (v2-колонки/caller_role, инвайты только owner/coach без токенов,
  accept с именем/без, set_display_name и валидация, запрет чужого переименования, 20 новых оценок ok →
  21-я `rate_limited`, переоценка ok, `invalid_program_id`/`invalid stars`, v1-регресс, запрет прямого
  select `arm_rating_events`); тестовые строки удалены (0/0/0/0).
- Тесты (итог после §8): `arm-club-roles-sql.test.ts` (29), `arm-club-server.test.ts` (29),
  `arm-program-ratings.test.ts` (23), `arm-v3-club-roster.test.tsx` (25),
  `arm-program-ratings-ui.test.tsx` (9).

## 3. Meshopt-сжатие `arm-muscles.glb`

- `scripts/build-arm-muscles-glb.mjs`: `EXT_meshopt_compression` + `KHR_mesh_quantization` (индексы
  TRIANGLES uint16, позиции EXPONENTIAL 16-bit, нормали OCTAHEDRAL int8; через `meshoptimizer` 0.18.1 из
  `node_modules`; узлы остаются identity — клоны/имена мешей не меняются).
- `public/models/arm-muscles.glb`: **9 481 072 Б (9.48 МБ) → 2 394 092 Б (2.39 МБ)** (−74.7%),
  120 мешей / 400 706 треуг. / 291 644 вершин без потерь; имена `<base>_r`/`_l` сохранены;
  `arm-muscles-meta.json` дополнена `fileBytes` и `compression`; `ARM_MUSCLES_ATTRIBUTION.md` обновлён.
- `ArmMuscles3D.tsx`: `loader.setMeshoptDecoder(MeshoptDecoder)` (локальный
  `three/examples/jsm/libs/meshopt_decoder.module.js`, офлайн). Сцена борьбы использует
  `anatomy_athlete.glb` (без meshopt), декодер там не нужен.
- Тест `arm-muscles-glb.test.ts` (4): расширения/размер ≤4 МБ, структура буферов/аксессоров, декодирование
  всех потоков настоящим `MeshoptDecoder` (без NaN, индексы в диапазоне, нормали единичные), загрузка
  `THREE.GLTFLoader` 0.160.1 с декодером (120 мешей, совпадение счётчиков с meta).
- `arm-muscles-3d.test.tsx` (10) и e2e `arm-3d-visual` — PASS.

## 4. Языки ARM: RU / EN / ES (третий язык — испанский)

Архитектура: глобальный `Locale` приложения **не менялся** (`'ru' | 'en'`, экраны вне ARM — прежние).
Добавлен ARM-слой `src/data/arm-i18n.ts`:

- `ArmLang = 'ru' | 'en' | 'es'`; `he_arm_lang_v1` — явный выбор ARM-языка; без него ARM следует
  глобальному локалю; смена глобального языка из профиля сбрасывает ARM-переопределение.
- `armL(ru, en?)`, `armLocalize(lang, ru, en?)`, `armPick(lang, ru, en)`, `armLDeep(value)`,
  `useArmLang()`, `useArmL()`, `useArmI18n()`, `setArmLang/clearArmLang/getArmLang`, `armDictLookup`.
  RU-ветка возвращает строку байт-в-байт. EN: `en`-аргумент → EN-словарь → RU; ES: ES-словарь → `en`
  → EN-словарь → RU. Шаблонные ключи с `{0}`, `{1}` (интерполяция): точное совпадение → нормализация
  пробелов → шаблон; аргументы шаблона тоже переводятся (вложенно ≤2 уровней). Компиляция шаблонов
  (после ревью, §8): литерал с ≥2 буквами — обычные захваты `(.+?)`; с 1 буквой (`{0} с`, `Н{0}`,
  `{0}–{1} ч`) — только цифровые захваты (`\d+`), чтобы «Нет»/«Нагрузка» не сматчились; без букв
  (`{0}°`, `{0}{1}`) — не компилируются. Поиск по словарю prototype-safe (`hasOwnProperty`).
- Словари: `src/data/arm-i18n/{en,es}/` — 20 партиций × 2 (`ui-01…ui-07` — экраны ARM,
  `eng-01…eng-12` — все 192 файла движка ARM, 7 867 уникальных русских строк движка,
  `catalog-01` — 47 имён упражнений и 11 целевых мышц каталога, которых не было в партициях,
  см. §8), агрегатор `index.ts` (**EN-партиции раскладываются раньше UI: при конфликте ключей
  приоритет у UI-строк**), манифест `partitions.json`, тест паритета `arm-i18n-parity.test.ts`
  (каждая русская строка исходников партиций есть в EN- и ES-словаре; значения непустые и без
  кириллицы; доля совпадений ES=EN < 25%; шаблонный ключ `{0}` разрешается с подстановкой; все
  167 имён и 51 целевая мышца каталога ARM переведены в EN и ES). Итог: **EN 10 866 / ES 11 037
  уникальных ключей**, кириллицы/пустых значений — 0.
- Тумблер языка ARM `arm-locale-toggle.tsx` (RU/EN/ES, `data-arm="arm-lang-toggle"`,
  aria-pressed, ≥44px) — в шапке `ArmAutoConstructor`.
- Экраны переведены на `useArmLang/armPick/armL/armLDeep`: все ARM UI-файлы, кроме 4 файлов
  чужого незакоммиченного WIP (см. §7). Движки не менялись — переводы движковых строк применяются
  на отображении через словари `eng-*`; `arm-labels-ru.ts` (`armT/armRu/armLocale/...`) стал
  ES-осведомлённым; `arm-program-library-v2.tsx` (tri-выбор RU/EN/ES для названий/описаний/недель/
  сессий/подсказок, `compatReasonRu/humanizeArmText/levelLabel/armProgramRatingErrorText` для ES),
  `arm-club-roster-card.tsx`, `VideoHubLinkCard.tsx` (общие RU-дефолты локализованы).
- Тесты языков: `arm-i18n-third-lang.test.tsx` (15: стор, фолбэки, шаблоны — включая короткие
  `кг`/`с`/`Н3`, prototype-safe, `armLDeep`, тумблер; см. §8), `arm-i18n-constructor.test.tsx` (6),
  `arm-i18n-hub2.test.tsx` (8), `arm-i18n-small-screens.test.tsx` (7),
  `arm-i18n-planner-group.test.tsx` (6), `arm-i18n-cards-group.test.tsx` (8),
  `arm-i18n-biomech-arm-panels.test.tsx` (9), `arm-i18n-ui07-club-library.test.tsx` (3),
  `arm-i18n-parity.test.ts` (4, включая покрытие каталога EN/ES) — RU-база байт-в-байт, EN/ES-рендер
  без кириллицы, реактивность RU→EN→ES→RU, следование `setLocale('en'/'ru')`, сброс
  ARM-переопределения.

## 5. Raycast-клик по мышце (тест)

- `arm-muscle-pick.ts`: `pickArmMuscleAt(raycaster, candidates, locale)` — чистый выбор ближайшей
  видимой мышцы (`*_r`/`*_l`, group='muscle'); кости/скрытые меши пропускаются (после ревью —
  `visible` проверяется и у всех предков, §8), промах → null. `ArmMuscles3D.tsx` делегирует
  pointer-up выбор в этот helper (подпись RU/EN).
- `arm-muscle-pick.test.ts` (5): попадание в ближайшую мышцу, RU/EN-подпись, промах/пустой список/
  только кости → null, скрытая мышца не выбирается, скрытый родитель → null (§8).

## 6. Проверки волны (итог после доработок ревью, §8)

- `npm run type-check` (tsgo `--noEmit`) — EXIT 0.
- ARM-движок (Vitest threads, 6 чанков): **203 файла / 2971 тест passed**
  (684 + 653 + 618 + 553 + 442 + 21).
- ARM UI (4 чанка по 34): **136 файлов / 1157 тестов passed** (378 + 279 + 221 + 279);
  `biomechanics-lab-hub.test.tsx` — 27 passed отдельно; `arm-constructor-wave6/8/10/11`,
  `arm-program-library`, `arm-plan-correction`, `arm-plan-fact-ui`, `arm-plan-persist`,
  `arm-rfd-honesty` — зелёные (ожидания source-guard обновлены под законное оборачивание строк
  `armL/armPick`, смысл проверок сохранён).
- `npx prettier --check` по нашим изменённым/новым файлам — clean (122 prettier-совместимых файла
  из 125: кода/ассеты/доки батчами; вне проверки — `.glb` и 2 `.sql`);
  `verify:apk-design` — OK; `verify:apk-ci` — OK; `verify:biomechanics` — OK (67 prod-файлов).
- Production Vite build до доработок ревью (`node --max-old-space-size=6144 ... vite build`) — **EXIT 0**,
  `built in 5m 38s`, PWA precache **400 entries, 101 598.62 KiB**. После доработок ревью повторная
  сборка: трансформация и бандлинг завершены (`✓ built in 6m 18s`, `dist` обновлён), но финальный шаг
  PWA-плагина (генерация `sw.js`/precache) прерван внешним завершением процесса (exit -1) из-за
  нехватки RAM на машине (8 ГБ, параллельные сессии); TS-часть после правок проверена `tsgo` и
  полными наборами тестов, CI пересоберёт `dist` с `sw.js`.
- E2E (по `dist` до доработок ревью): `node e2e/arm-auto-smoke.mjs` — **PASS**
  (`home/library/detail/fast/plan/why/analysis/export/pro/ped/backup-merge-preview/club-roster`);
  `node e2e/arm-auto-visual.mjs` — **PASS** (84 PNG, `%TEMP%\arm-auto-visual-EgQmHM`);
  `node e2e/arm-3d-visual.mjs` — **PASS** (5 прогонов, **40 PNG**, вкл. сцену борьбы с двумя полными
  атлетами; `%TEMP%\arm-3d-visual-CxAit1`); визуально проверены кадры сцены борьбы 1440×900 и 390×844.
- Живой Supabase: 73/73 проверок PASS до ревью; после правок SQL — миграция v2 пере-применена live
  (`db query --linked --file`, exit 0), проверено: advisory-lock'и в `arm_program_rate`,
  `convalidated=false` у program_id-CHECK, версия 20261228 на месте, таблицы пусты (0/0/0/0); живой
  гонко-тест 30 параллельных `arm_program_rate` одним токеном — ровно **20 accepted / 10
  `rate_limited`**, тестовые строки удалены.

## 7. Остаток / риски (честно)

- **4 ARM-файла не были локализованы в этой волне — ЗАКРЫТО 29.12.2026 (день):** `ArmDiagnosticsHub.tsx`,
  `ArmliftingDiagnosticsHub.tsx`, `arm-hub-panels.tsx`, `arm-hub-tabs1.tsx` (в волне 28.12 в дереве лежали
  незакоммиченные правки другой сессии — Diagnostic Studio). Локализация EN/ES применена после коммита
  `47552960b`: партиции `ui-08…ui-11`, `armL`/`useArmLang`, см. §10 и `docs/ARM-I18N-WAVE-2026-12-29.md`.
- **Вне ARM-модуля** язык приложения остаётся RU/EN (`Locale` не расширялся) — ES действует на
  ARM-экраны; не-ARM экраны в режиме ES показывают RU (глобальный `pick` не менялся).
- **Словари:** при совпадении ключей в разных партициях побеждает партиция, раскладываемая позже
  (UI после движка; внутри UI — больший номер; `catalog-01` — в конце, конфликтов нет). Расхождения
  формулировок между партициями (≈150–170 ключей на язык, в основном синонимы) сведены приоритетом
  UI; отдельной ручной сверки всех дубликатов не было.
- **Шаблонные переводы** (`{0}`): компилируются литералы с ≥2 буквами и однобуквенные с цифровыми
  аргументами. Шаблоны с 1 буквой и нецифровым аргументом (напр. `Н{0}: {1}` при текстовом `{1}`)
  и динамические строки, собранные конкатенацией вне словарных ключей, остаются без перевода
  (EN-фолбэк или RU-fallback для `armL` без EN-аргумента). Автотесты рендера проверяют ключевые
  экраны; полный обход всех веток движка в ES не автоматизирован.
- **`humanizeArmText` ES:** переводит исходную строку по словарю и заменяет enum-токены на
  ES-подписи; если словарного ES-перевода исходной строки нет — честный EN-fallback.
- **Сохранённые в план комментарии замены:** `ArmAutoConstructor.applyArmEdits` пишет в `comment`
  строку `🔄 Замена: <RU-имя>…`; при отображении она проходит `armLDeep`, но имя упражнения внутри
  такой сохранённой фразы может остаться RU в EN/ES (данные плана не мутируем).
- **`shareOutcomeLabel` для ES:** в `core/apk-share` только `'ru' | 'en'`, поэтому ES показывает
  EN-фолбэк статуса экспорта.
- **Клуб:** с 29.12 coach удаляет `athlete/viewer` в UI (как `arm_club_member_remove`), смена роли —
  owner-only; coach отзывает инвайты и создаёт `athlete/viewer` (см. §8, §9).
- **meshopt:** с 29.12 `meshoptimizer ^0.18.1` заявлен в `devDependencies` (`package.json` +
  `package-lock.json`, тот же 0.18.1, что и раньше транзитивно), см. §9. FPS/RAM на физическом
  Android не измерялись.
- **Сцена борьбы:** кинематическая постановка полного тела без физики тканей; нагрузка — эвристика
  по углу; подсветка корпуса «как работающего» в стойке — методическая эвристика (помечено в HUD);
  текстуры gltf-материалов освобождаются на unmount (с 29.12, §9); `arm-match-athlete.ts` создаёт
  временные `Vector3`/`Quaternion` в IK на каждый вызов (GC-шум; FPS/RAM на Android не измерялись).
- **Supabase:** аутентификации нет (личность = sync-токен); суточное окно 100 оценок проверено
  статически/юнит-тестом (live — часовое 20/час гонкой и переоценка); потолок 500/программа live
  не гонялся (защищён advisory-lock'ом program); рост таблиц ограничен ретенцией событий (2 суток,
  глобально) и чисткой истёкших инвайтов (с 29.12, §9); `arm_program_ratings` растёт только в
  пределах 500 строк на известный `program_id` (произвольные slug'и теоретически возможны — allowlist
  в SQL только regex, клиент шлёт id из `ARM_READY_PROGRAMS`).

## 8. Доработки по независимому ревью (29.12.2026)

Ревью волны нашло 3 major и ряд minor/nit — всё закрыто точечно, покрыто тестами:

- **i18n-ядро (`src/data/arm-i18n.ts`):** `compilePatterns` больше не режет шаблоны с литералом ≥2
  букв (`{0} кг`, `Сеты {0}`, `Нед {0}: {1}`, … — +150 шаблонов), однобуквенные компилируются только с
  цифровыми захватами (`{0} с` → `{0} s`, `Н{0}` → `W{0}`/`S{0}`), без букв — пропуск; доступ к
  словарю prototype-safe (`dictGet` на `hasOwnProperty`; `armLDeep` не копирует
  `__proto__/constructor/prototype`); `_patternCache` ограничен (4000); `setLocale` тем же значением
  не сбрасывает ARM-переопределение; `useArmL`/`useArmI18n` стабильны на локаль (`useCallback`/`useMemo`).
  Тесты: `arm-i18n-third-lang.test.tsx` (15), `arm-i18n-parity.test.ts` (4).
- **Каталог упражнений в EN/ES:** новые партиции `src/data/arm-i18n/{en,es}/catalog.ts` (47 имён
  упражнений + 11 целевых мышц каталога, ранее отсутствовавших в словарях; EN — из
  `arm-exercises-en.ts`, ES — переводы), подключены в `index.ts`, манифест `partitions.json`
  (`catalog-01`), parity-тест проверяет все 167 имён и 51 целевую мышцу каталога в EN и ES.
  Итог словарей: **EN 10 866 / ES 11 037** ключей.
- **Отображение имён в плане/UI:** `arm-plan-viewer-v2.tsx` (20 мест: имя, aria-кнопки, toasts),
  `ArmAutoConstructor.tsx` (бейдж и поиск), `arm-exercise-library-v2.tsx` (имя/мышца + ES-поиск),
  `arm-ex-swap-sheet.tsx` (карточка/haystack/сортировка), `arm-live-log-card.tsx`, `arm-ped-ui.tsx`,
  `arm-planner-v2.tsx` — через `armLocalize` (RU байт-в-байт, хранимые данные не мутируются).
- **ES-хвосты библиотеки:** `arm-program-library-v2.tsx` — сводка оценок
  `★ avg · N valoración/valoraciones` напрямую для ES, тост сборки `Programa «…» compilada
  (exacta/adaptada).`, ES в поиске/сортировке; тест ES-сводки в `arm-program-ratings-ui.test.tsx` (9).
- **Клуб (`arm-club-roster-card.tsx`):** `callerRole`/`isOwner`/`canManageRow` считаются **по клубу**
  строки (`armClubAccessFor`/`armClubIdsOf`; owner в клубе A + athlete в B → на строках B нет
  owner-кнопок, инвайты грузятся только для клубов owner/coach); ES-роли/дисклеймер через
  `armLocalize` (+ ключ дисклеймера в `en/es/ui-07.ts`), `shareOutcomeLabel` для ES → `'en'`,
  тон уведомлений структурный (`{ tone, text }`, не regex по RU/EN); coach видит «Отозвать» и может
  создавать инвайты только `athlete/viewer` (как `arm_club_invite_create`). Тесты:
  `arm-v3-club-roster.test.tsx` (25: сценарий owner-A/athlete-B, только-athlete клубы, ES-роли,
  ES-ошибка → warn), `arm-i18n-ui07-club-library.test.tsx` (3, ES-проверка расширена ролями/дисклеймером).
- **SQL v2 (пере-применено live):** `arm_program_rate` берёт
  `pg_advisory_xact_lock(hashtext('arm_rate_member:' || token))` → `… 'arm_rate_program:' || program_id`
  до любых select/delete/insert (гонка check-then-insert закрыта; порядок исключает дедлоки);
  строгий CHECK `arm_program_ratings.program_id` пересоздаётся `NOT VALID` (legacy-строки v1 не
  ломают миграцию, новые пишутся под CHECK); `supabase/bootstrap.sql` — хвост байт-в-байт равен
  миграции. Тест `arm-club-roles-sql.test.ts` (29) проверяет locks, порядок, `not valid`, равенство
  хвоста.
- **Клиент v2:** `armClubServerCreate` нормализует имя через `normalizeArmClubDisplayName`
  (40 символов, C0/DEL/**C1** `\u007f-\u009f`), `normalizeArmClubDisplayName` чистит C1 как серверный
  `[[:cntrl:]]`; `rateArmProgram` перечитывает кэш после `await` (свежий снимок + моя оценка, без
  затирания параллельного sync). Тесты: `arm-club-server.test.ts` (29),
  `arm-program-ratings.test.ts` (23).
- **3D-ниты:** `ArmWrestlingMatch3D.tsx` — убраны неиспользуемые `en`/поля `AthleteVisual`, исходные
  gltf-материалы диспозятся после клонирования (и в cleanup); `ArmMuscles3D.tsx` — удалена мёртвая
  `if (needsRender) schedule()`, pointer-up пикает только после своего pointerdown, добавлен
  `pointercancel`, исходные материалы диспозятся; `arm-muscle-pick.ts` — проверка `visible` по всей
  цепочке предков (`arm-muscle-pick.test.ts` — 5).

## 9. Волна 29.12.2026 (утро): остаток без локализации + контроль роста Supabase

- **Клуб — coach удаляет участников (как сервер):** `arm-club-roster-card.tsx` — `canChangeRole`
  (owner-only) и `canRemoveRow` (owner: coach/athlete/viewer; coach: только athlete/viewer; owner-строка
  и своя строка — нельзя); coach-строки видят только «Удалить» без чипов роли. Тест
  `arm-v3-club-roster.test.tsx` (25) — сценарий coach удаляет athlete, owner/coach-строки без кнопки.
- **3D — текстуры gltf освобождаются:** `ArmWrestlingMatch3D.tsx` и `ArmMuscles3D.tsx` собирают
  `Texture`-карты исходных материалов (`collectMaterialTextures`) и диспозят их в cleanup (и в ветке
  «размонтирован до загрузки»), после всех материалов — текстуры общие с клонами, поэтому только
  после `materials`/`originalMaterials`.
- **meshopt закреплён:** `meshoptimizer: ^0.18.1` добавлен в `devDependencies` `package.json` и в корень
  `package-lock.json` (тот же 0.18.1, что был транзитивно через `@types/three`; `npm ls meshoptimizer`
  — `meshoptimizer@0.18.1`), комментарий в `scripts/build-arm-muscles-glb.mjs` обновлён.
- **Рост Supabase (замер 29.12.2026):** вся БД 23 MB; ARM-таблицы вместе ≈232 kB (вкл. индексы:
  `arm_club_members` 80 kB, `arm_program_ratings` 56 kB, `arm_club_invites` 48 kB, `arm_rating_events`
  48 kB); счётчики 0/0/0/0. Найдено: `arm_rating_events` чистилась только у текущего токена (старые
  события «забытых» токенов копились бы вечно), истёкшие неиспользованные инвайты не удалялись.
  Новая миграция `supabase/migrations/20261229_arm_club_rating_retention.sql` (v2.1, additive,
  `bootstrap.sql` синхронизирован):
  - индекс `idx_arm_rating_events_created (created_at)`;
  - `arm_program_rate` (тело v2 + ретенция): после advisory-lock'ов —
    `delete from public.arm_rating_events e where e.created_at <= now() - interval '2 days'` для ВСЕХ
    токенов (окнам лимита нужны только час и сутки), прежняя чистка своих событий сохранена;
  - `arm_club_invite_create` (тело v1 + ретенция): перед вставкой
    `delete from public.arm_club_invites i where i.expires_at <= now() and i.used_by_token is null`
    (истёкший инвайт принять уже нельзя).
  Применена live (`db query --linked --file`, exit 0), версия `20261229` добавлена в
  `supabase_migrations.schema_migrations`; проверено: индекс есть, `prosrc` функций содержит ретенцию,
  `security definer` + `search_path = public` сохранены. Живой тест ретенции: 9/9 PASS (событие
  3-суточной давности удалено вызовом `arm_program_rate`; строка инвайта с истёкшим сроком удалена
  новым `arm_club_invite_create`; новый инвайт на месте; тестовые строки вычищены — 0/0/0/0).
  Тест `arm-club-roles-sql.test.ts` (34): +6 проверок v2.1 (файл/шапка/идемпотентность, индекс,
  ретенция событий после locks и до select/insert, чистка инвайтов, 2 функции с грантами).
- **Проверки (29.12.2026):** `tsgo --noEmit` — EXIT 0; ARM-движок **203 файла / 2976 тестов passed**
  (689 + 653 + 618 + 553 + 442 + 21); ARM UI **138 файлов / 1168 тестов passed**
  (378 + 279 + 221 + 270 + 20); `verify:apk-design`/`verify:apk-ci`/`verify:biomechanics` — OK;
  prettier по изменённым файлам — clean.
- **Production Vite build (после правок):** `node --max-old-space-size=6144 ... vite build` — **EXIT 0**,
  `built in 10m 8s`, PWA precache **426 entries, 101 935.08 KiB** (включает новые файлы других сессий),
  `dist/sw.js` + `dist/workbox-2d2bed46.js` сгенерированы. E2E по свежему `dist`:
  `arm-auto-smoke` — **PASS** (`home/library/detail/fast/plan/why/analysis/export/pro/ped/backup-merge-preview/club-roster`);
  `arm-auto-visual` — **PASS** (84 PNG, `%TEMP%\arm-auto-visual-B1ZMhM`); `arm-3d-visual` — **PASS**
  (40 PNG, `%TEMP%\arm-3d-visual-BZn9yV`).
- **Остаток после 29.12:** 4 ARM-файла чужого WIP (локализация — вне этой задачи); не-ARM экраны в
  ES показывают RU; шаблоны с 1 буквой и нецифровым аргументом не компилируются; сохранённые
  комментарии замены с RU-именем; `shareOutcomeLabel` в ES → EN-фолбэк; `arm_program_ratings` —
  allowlist program_id в SQL только regex (произвольные slug'и теоретически возможны); IK в
  `arm-match-athlete.ts` создаёт временные векторы на вызов (GC-шум); FPS/RAM на Android не измерялись;
  суточное окно 100 и потолок 500/программа live не гонялись.

## 10. Волна 29.12.2026 (день): локализация 4 ARM-файлов (EN/ES)

Закрытие первого пункта §7 (4 файла не были локализованы в волне 28.12 из-за чужого WIP «Студии
диагностики», закоммиченного в `47552960b`). Подробности — `docs/ARM-I18N-WAVE-2026-12-29.md`.

- **Партиции словарей:** `ui-08` (`arm-hub-tabs1.tsx`, 149 записей), `ui-09` (`arm-hub-panels.tsx`, 144),
  `ui-10` (`ArmDiagnosticsHub.tsx`, 128), `ui-11` (`ArmliftingDiagnosticsHub.tsx`, 345) в
  `src/data/arm-i18n/partitions.json`; новые `en/es/ui-08…ui-11.ts`, подключены в `en/index.ts`/`es/index.ts`
  (после `ui-07`, перед `catalog`). Уникальных ключей: **EN 11 505 / ES 11 676** (+639 на язык).
- **Файлы:** все 4 — `armL` на отображаемые строки/пропсы/aria-label, `useArmLang()` в компонентах;
  композитные строки движков переводятся по частям (`armliftCorrectionTitle`, `armliftCorrectionSource`,
  `armliftSpecFocusLocalized`, `armDiagNextActionsSummaryI18n` в `arm-diag-next-actions.engine.ts`,
  `armRecSummaryLine`, `armPainNoteText`); подписи табов `TAB_DEFS` и префикс WAF-класса `М-/Ж-` → `M-/F-`;
  RU-вывод байт-в-байт.
- **`BiomechanicsArmPanelShared.tsx` (`ArmPanelHeader`):** aria-label переведён на ARM-язык
  (`armLocalize(lang, …)`), файл добавлен в `ui-06`; вкладка «Армрестлинг» биомеханики закреплена
  тестом `biomechanics-armwrestling-en.test.tsx` (EN/ES — 0 кириллицы, live-смена RU → EN).
- **Проверки:** `arm-i18n-parity` — 4 passed; целевые сьюты — 10 файлов / 148 тестов passed;
  `npm run type-check` — exit 0; Prettier — clean; `verify:apk-design`/`verify:biomechanics` — OK;
  EN/ES DOM-сканы (временный vitest, удалён): `ArmliftingDiagnosticsHub` — все 4 вкладки 0 кириллицы;
  `ArmDiagnosticsHub` — 4/6 вкладок 0.
- **Остаток (вне волны):** вкладка «Давление» (`arm-hub-tabs2.tsx:825` — `mvVector.note` без `armL`,
  8 RU-слов в EN/ES); вкладка «Сухожилие/Восстановление» — RU-only `OrthoScreenCard.tsx` (23 RU-слова);
  `ArmMuscles3D.tsx`, `diagnostic-studio-adapter-arm*.ts`, `arm-biomechanics-armlift.ts` (EN через
  `biomechanics-armlifting-en.ts`) в партиции не входили; Chrome/Playwright QA, build и APK в этой
  волне не запускались (машина занята параллельными сессиями).
