# ARM-планировщик — полный перечень остатка (после волны 20, 2026-12-19)

Состояние: волна 18 — `8ac803521`, марка — `a1951feda`; волна 19 — `f2772f034`
(35 файлов); **волна 20 — в рабочем дереве, не закоммичена** (22 наших файла:
17 `M` + 5 `??`; §31 `ARM-PLANNER-AUDIT-2026-11.md`). Полные сьюты после
фиксов волны 20 (2 раунда review): `src/engines/arm` 164/2337 EXIT=0,
ARM UI 85/729 EXIT=0, `macrocycle-panel-*` 6/91 EXIT=0, `type-check` 0,
`verify:apk-design` OK, Prettier/diff-check clean. `TODO/FIXME/HACK` в ARM-коде отсутствуют (проверено grep). Ниже — всё, что
осознанно отложено, осталось сырым или требует отдельного решения/инфраструктуры.
Приоритеты: **P0** — релиз/проверка, **P1** — честность/баги данных, **P2** —
внедрение функциональности, **P3** — косметика/техдолг.

## P0. Релиз, среда, независимая проверка

1. **APK debug build + эмулятор-smoke (среда теперь есть).** JDK 21
   (`C:\Users\thods\.jdks\jdk21\jdk-21.0.13.1+2`), Android SDK (platforms/
   build-tools 36, platform-tools, emulator) и `android/gradlew.bat` на месте —
   в отличие от прежних волн, локальная сборка debug APK и smoke-прогон
   возможны (навык `android-emulator`). Проверить на устройстве/эмуляторе:
   module Worker (`arm-build-plan-async`/`arm-build-async` идут только в jsdom),
   `inert` в старых WebView, consent-синк localStorage, экспортные кнопки через
   `core/apk-share` (без `a.download`), вёрстку конструктора/хаба 320–390 px,
   `printHtmlApk`. Для Release-APK/IPA — только CI (`.github/workflows/android-apk.yml`).
2. **Пуш и CI.** Волны 18–20 не пушились; волна 20 не закоммичена (рабочее
   дерево, 22 наших файла); CI-APK ни разу не запускался на этих изменениях.
   Команда — по отдельной просьбе пользователя.
3. **Независимый reviewer/verifier для волны 19.** В волне 19 субагентский канал
   упёрся в недельный лимит OpenCode Go (1 `explore` успел, 2 — ошибка лимита),
   поэтому код-ревью и проверки делал лид. После сброса лимита — повторный
   read-only проход `reviewer` + `verifier` (особенно: экспортные строки,
   `platformRuleFor`-алиасы, `arm-hub-shared`, `OrthoScreenCard`).
4. **Armlifting USA live.** Сайт обрывается (14 925 / 207 212 байт), правила
   сверены по Wayback 2026-09-05 + live Google Docs/PDF/Sheets на 2026-12-19.
   При восстановлении сайта — перепроверить `/rules`, `/records-%26-leaderboards`
   и обновить `docs/ARM-WAF-2026-RESEARCH-2026-12.md` §7.2/§8 (плюс PubMed/
   Europe PMC — новых релевантных работ 2024–2026 пока нет; NCBI DNS из среды
   недоступен, используется Europe PMC REST).

## P1. Честность, данные, баги

**Закрыто волной 20 (в рабочем дереве, не закоммичено; см. §31 аудита):**
- `arm-diagnostics-export.engine.ts` — `level`/`technique`/`scoreLevel`/`cause`/
  `matchPoint` переведены на русский (неизвестные — fallback «как есть»);
  CSV-заголовки/ключи остаются машинными;
- `keyJoint` (`arm-biomechanics.engine.ts`) — 12 строк только по-русски,
  эвристики `armAngleValueForWeakPoint` согласованы;
- `arm-export.engine.ts` — печать без дубля «(делод)» на делод-неделе;
- data-wiring/годовой проброс: `painMonitor`, `acwrDangerMuscles`,
  `mevCalibration`, `adaptiveTaper`, `acwrRatio` (гейт `lowBase`/≥8 валидных
  sRPE), `workMaxByExercise` (+ exercise-aware и bench-aware return-to-load
  caps, включая ручную добивку), diary VBT/боль, носимые поверх ручного
  профиля, годовые live-поля и `proAge`, preview тейпера через `taperStateFor`
  (+ `cycleOwnsTaper` 1/1 «не применены»), `MacrocyclePanel` diary VBT/боль.

5. **`pinch_block` vs IronMind Block.** В приложении `pinch_block` — обобщённый
   блок хаба (ориентир 80/45, `PLATFORM_WR.pinch_block.wrRef`), не IronMind
   Block (WR 51.40/31.55); cue «1 с» (`FAIL_LOCKOUT_RT`, «Стойка 1с») поэтому
   только у RT/Axle/Hub. Если IronMind Block нужен как продукт — отдельный
   имплемент: `ArmImplement`/`ARM_IMPLEMENT_LABEL`/`PLATFORM_WR`/
   `ArmliftDiagImplement`/`ARMLIFT_IMPL_RU`/cue «1 с»/тесты (движки
   `armlift-failure-modes`, `armlift-diagnosis`, `arm-pro5-platform-rules`).
6. **Смешанная шкала `%WR`.** `PLATFORM_WR.rolling_thunder.femaleKg = 80.0` —
   класс-лидерборд AUSA W80+, а IronMind WR Ж = 77.2 (в подписях это честно
   разделено, но знаменатель `%` — 80.0). То же по сути для Saxon 133,
   pinch_block 80/45, GFC, Anvil, Country Crush (внутренние ориентиры).
   Решение продуктовое: перейти на 77.2 или ввести раздельные шкалы
   «WR / ориентир» (поменяет `%`, пороги и тесты — отдельная волна).
7. **`platformRuleFor` пока не подключён к UI.** Алиасы ключей готовы
   (`raptor_175`→`raptor_1h`, `fat_gripz`→`fat_gripz_doh`), но `PLATFORM_RULES_2026`
   используется только тестами. Внедрить показ правил снаряда (хаб/конструктор:
   `PLATFORM_RULES_2026` / `platformRuleFor`), затем — тексты правил в карточках
   без сырых id.
8. **Остаточная локализация экспорта/печати.**
   - `arm-builder.engine.ts` rationale/`comment`/`note`: `Table sessions: target …`,
     `Table 3/2/1: … (moderate/heavy/stress)`, `Warmup-блок`, `Contest-sim`,
     `RFD speed`, `overcrush hold`, `🎯 Медли-фокус: rolling_thunder` (raw id),
     `Cross-meso`, `tendonCap`, `Larratt-синглы` и т.п. — попадают в `.rat`
     печати, ICS DESCRIPTION, MD-рационал и заметки недель.
   - `arm-pro-integration.engine.ts`: `fit` (`exact/…`), `Разминка (grip, N мин)`
     (`kind`), `слабая left/right`, `Помост RT`/`CoC: work …`/`CoC-неделя: …`,
     `Flat pyramid`, `Ось: риск low/guarded/high`, `Медли-ротация → rolling_thunder`.
   - `arm-export.engine.ts`: футер печати (`tendonCap 1.2× vs Muscle 1.7×`,
     `humerus guard: side … warning, table ≥50%`, `PRO: РУ/РА/РН`, `Ctrl+P → Save as PDF`);
     fallback неизвестных тегов/статусов остаётся raw (by design).
   - `arm-diagnostics-export.engine.ts` (HTML/CSV «Диагностика движения», зовётся
     из `ArmDiagnosticsHub.tsx`): **закрыто волной 20** — `level`/`technique`/
     `scoreLevel`/`cause`/`matchPoint` теперь русские (неизвестные — fallback
     «как есть»); заголовки/ключи CSV остаются машинными (`weak_point;label;…`).
   - `arm-annual.ts`: `UserWeek.name/focus = sessionTag` (машинное поле программы)
     не менялось; `armlifting-diagnostics.engine.ts`: `Last-man-standing`/`LMS`
     оставлены; CSV/XLSX-ключи (`RIR`, `ID`, `implement;label;…`) машинные.
   - Доменные латинские `RIR`, `RPE`, `WR`, `WAF`, `CoC`, `SFR`, `TUT`, `Bench`,
     `Ready…Go` — оставлены осознанно.
9. **Остаточная локализация UI.**
   - `arm-biomechanics.engine.ts`: `keyJoint` — **закрыто волной 20**: 12 строк
     переписаны только по-русски, эвристики `armAngleValueForWeakPoint`
     обновлены; потребители (`arm-hub-tabs1/tabs2/correction-tab`) согласованы.
   - `arm-matchup.engine.ts` `note`, `arm-hub-tabs2.tsx` `mp.note` — не проверялись
     на англ. токены.
   - `WAF_AGE_GROUP_RU` использует официальные англ. имена категорий WAF
     (Senior/Junior/…) — осознанно.
   - `OrthoScreenCard.tsx`, `arm-hub-*`, `nextSummary`, `subGroupRu`, inline
     `nowrap`/`overflow:hidden` — уже закрыты в волнах 18–19.
10. **Мелкие баг-кандидаты для проверки (не подтверждены как дефекты):**
    - `arm-export.engine.ts`: на делод-неделе заголовок печати — бейдж «делод» +
      `Неделя N (делод)` — **закрыто волной 20** (дубль убран, тест в
      `arm-data-wiring-bridge-2026-12.test.ts`).
    - `ArmAutoConstructor.tsx` / `ArmHeatmap.tsx`: `div role="button"` и
      SVG `<rect role="button">` с `tabIndex/aria-pressed/onKeyDown` (в волне 19
      добавлен `preventDefault` на Space/Enter для сплита/цикла) — при желании
      перевести нативные кнопки; у SVG-теплокарты проверить полный keyboard-цикл
      (в волне 20 browser-QA: 96 `rect` 26×22 на шаге 6 — остаётся).
10a. **Остатки волны 20 (осознанно вне scope):** `calibration` (калибровка
    workMax по факту из журнала) читается движком, но одиночная сборка/
    инъекции конструктора зовут `effectiveArmWorkMax` без `calibration`;
    `calPriority` UI default `'B'` против builder `'A'`; `armProfile.hubKg`
    не мапится в bench (нет ключа в профиле); preview `cycleOwnsTaper` не
    проверяет `fit==='exact' || cycleConsent` (редкий кейс non-exact цикла без
    согласия); APK debug-сборка/эмулятор-smoke локально доступны, но в волне 20
    не запускались.

## P2. Внедрение функциональности (осознанно не делалось)

11. **Отдельный экран библиотеки программ ARM** (сейчас выбор в конструкторе и
    `ArmProgramLibraryPicker`; отдельного полноэкранного менеджера нет).
12. **Armlifting USA: Flights & Rounds детали** — не закодированы компенсация
    времени малым группам, порядок по весу/жребию, замена первого веса; в
    `arm-rulebook.ts` только описательные `sourceSections`/limitations.
13. **`arm-medley` — упрощённая модель**: очки 50/70/80→100 и возврат к
    предыдущему пину не симулируются (miss закрывает событие); Super Series
    «хост объявляет лимиты попыток/шага» не моделируется. Нужна модель скоринга
    + тесты (источник — research §7.2 Worlds Medley scoring Google Doc).
14. **Contest-prep вода/натрий/поза** — без проверяемых источников не добавляем
    (research-волна → потом код).
15. **BB-секция `MacrocyclePanel`** — вне ARM (чужая зона); при желании
    отдельная задача BB/кросс-домен.

## P3. Техдолг и стиль (из ранних аудитов §25.3–§29.3)

16. `arm-norms-table.engine.ts` — дублирование WAF-сетки с `arm-waf.engine.ts`
    (единый источник).
17. `new Date()` при отсутствии явных дат в `arm-builder`/`arm-force-history`/
    `arm-annotations` (детерминизм/тесты); `arm-replan` — подпись шага
    `+0.5%/нед` и приближение `+1.5%/блок` (база ставки уже в весах builder).
18. Consent-чип при внешнем отзыве маркера не переключается (запись блокируется +
    тост); `clearDiagHistory` без маркера удаления (не утечка).
19. `applyArmPro` не знает недельный контекст (builder даёт предупреждение);
    `weeksUntilStart` клампит прошлую дату к 1 (потребители проверяют будущность
    отдельно); `normalizeImportedArmPlan` даёт отсутствующим `repsRange` дефолт
    `[6,8]`/`[1,1]` и режет `sets/workSets` до 50; `applyArmMobilityToProfile` —
    строковый статус.
20. ICS: `buildArmIcs` без даты старта — пустой валидный VCALENDAR (осознанно);
    `DTSTAMP` в ARM-ICS детерминирован от даты старта (для байт-идентичности),
    в armlift-ICS — реальный UTC now.
21. Raw-hex литералы в определениях токенов/локальных правилах `arm-design.css`
    (guard `arm-apk-controls` покрывает только TSX); canvas `#000` — 2 разрешённых
    исключения. `styles.css`-рулы `/src/styles.css` (`[style*='overflow: hidden']`
    → visible, `nowrap` → normal) — чужая зона; ARM обходит классами + guard.
22. `nav.ts` hint режима «Арм» и `TrainingScreen.tsx` hero-строка содержат
    `tendon-cap` (HEAD; строки не наши по волнам); заменить при следующей правке
    этих файлов (учитывать, что `nav.ts` в HEAD не prettier-clean — правка только
    скриптом/минимальным диффом).

## Как проверять после каждого пункта

- `npm run type-check`; `node --max-old-space-size=4096 node_modules/vitest/vitest.mjs run src/engines/arm --pool=forks --poolOptions.forks.maxForks=1 --poolOptions.forks.minForks=1 --reporter=basic`; полный ARM UI (`arm-*`, `armlifting-*`, `apk-arm-pack`, `macrocycle-panel-actions`, 85 файлов) + `macrocycle-panel-*` SRCBBScreen (6 файлов); `npm run verify:apk-design` при UI/APK-правках; `npx prettier --check <изменённые>`; `git diff --check`.
- APK-пункты — сборка debug и emulator-smoke по навыку `android-emulator`; Release — CI workflow.
- Факты (правила/дозы/пороги/рекорды/PMID) — только с источником; нет источника → «нет данных».
