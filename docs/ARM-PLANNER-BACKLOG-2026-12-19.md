# ARM-планировщик — статус остатка (после волны 21, 2026-12-20)

Состояние: волна 18 — `8ac803521` (марка `a1951feda`); волна 19 — `f2772f034`
(+ доки `da4034c7a`); волна 20 — `2e334f86b` (+ доки `7c7a64483`, push в
`origin/main`, CI Pipeline и `android-apk` build с `publish=false` — success);
**волна 21 — `23129e157 (+ nav-фикс `8af104e85`)` + доки `docs-коммит волны 21`** (полное
закрытие бэклога P0–P3; §32 `ARM-PLANNER-AUDIT-2026-11.md`).

Полные сьюты после волны 21: `src/engines/arm` **169/2424 EXIT=0**,
ARM UI **88/757 EXIT=0**, `macrocycle-panel-*` SRCBBScreen **6/91 EXIT=0**,
`type-check` 0, `verify:apk-design` OK, Prettier/diff-check clean.
`TODO/FIXME/HACK` в ARM-коде отсутствуют (grep). `reviewer` —
**ship** (P0–P2 нет; 4 P3-замечания закрыты `9e64b2b24`: opts.cycleConsent, DST date-only, невалидный calPriority, остатки локализации); `verifier` — **PASS** (повторный проход: scope/статика/28 файлов-505 тестов; после P3 — полные engines 169/2424, ARM UI 88/757, macrocycle 6/91).

## Что закрыто волной 21 (кратко; подробности §32 аудита и parity)

- **P0 #3**: ретро-аудит волны 19 (`f2772f034`) read-only выполнен
  (PASS-with-notes); 5 находок исправлены — F1 armlift-ICS exercise-id →
  русское имя через `getArmExerciseById` (был no-op), F2 честный текст
  `OrthoScreenCard`, F3 единая `ARM_MATCH_PHASE_RU` (`установка`/`пин`) для
  hub/export/конструктора, F4 `matchPhaseRu` в сводке движения конструктора,
  F5 позитивный RU-band ассерт `arm-coach-report.test.ts`.
- **P0 #4**: Armlifting USA live проверен 2026-12-20 — сайт всё ещё обрывается
  (14 925 байт / HTTP timeout), более новых Wayback-снимков после 2026-09-05
  нет, официальные Google Docs/PDF/Sheets живые; правила/Flights&Rounds/Medley
  scoring закодированы по ним — кодировать больше нечего (мониторинг сайта).
- **P1 #5–7**: `ironmind_block` отдельным имплементом (WR 51.40/31.55,
  правила IronMind live, cue 1 с, лестница/диагностика/коррекция/attempt
  timeline/session rules, селектор помоста и pinch-группа UI); RT Ж 80.0→77.2
  (IronMind WR; 80.0 — только классовый лидерборд AUSA в `wrRef`); internal-
  ориентиры помечаются «% ориентира»/«ориентир»; `PLATFORM_RULES_2026`/
  `platformRuleFor` подключены в `arm-rulebook-panel.tsx` (секция правил
  снарядов 2026, без сырых id).
- **P1 #8–9, P3 #22**: локализация builder/pro-integration/matchup/export
  футера/annual display (машинные ключи и `armMetadata.sessionTag` сохранены) и
  прямых движков (RFD/CoC/pyramid/contest-sim/sim-apply/grip-rpe/pro5-safety/
  grip-protocol/ped-methodology/cycle-library/for/regimen/implement-ladder/
  armlift-diagnosis/correction/pro5-singles); `tendon-cap` в `nav.ts`/
  `TrainingScreen.tsx` → «сухожильный лимит»; UI-подсказки/матчап/сводка
  движения локализованы; машинные CSV/XLSX-ключи и доменные аббревиатуры
  оставлены осознанно.
- **P1 #10 / #10a**: `div role="button"` → нативные кнопки; `ArmHeatmap` —
  roving tabindex, стрелки с переносом, Home/End/Ctrl+Home/End, Enter/Space/
  клик, русские aria-label/статусы MEV/MAV/MRV, focus-stroke; `calibration`
  в `effectiveArmWorkMax` (сборка/инъекции/ручная добивка); `calPriority`
  default A (UI+builder+pro-integration+calendar); preview `cycleOwnsTaper`
  учитывает `fit==='exact' || cycleConsent` + consent-гейт самого цикла в
  `arm-finalize` (`cycleAppliedToPlan`) и `arm-annual`; `hubKg` →
  `bench.hubKg` (min pinch/hub), поле «Hub, кг», restore, armProfile-мост;
  `normalizeImportedArmPlan` без выдуманного `repsRange`, лимит 200+warn; тест
  forwarding `workMaxByExercise` в replan.
- **P2 #11**: полноэкранный `ArmProgramLibraryScreen.tsx` (portal, aria-modal,
  Esc/Tab-трап, Android back, стабильный `closeStable`/`onCloseRef`, safe-area,
  без raw hex) + кнопка в секции «Библиотека программ» конструктора.
- **P2 #12–14**: официальный medley-скоринг `scoreMedleyGroup`/
  `simulateMedleyOfficial` (50/70/80, +20 за 10 повторов, Example 2,
  лучший=100; граничные случаи top=2+0 и top=1>10 исправлены и покрыты);
  структурированные Flights&Rounds (`ARMLIFTING_USA_2026_FLIGHTS_AND_ROUNDS`,
  компенсация 5/4/3→1/2/3 мин, порядок вес↑/lot, +2.5 кг (5#), 3 раунда,
  флайты ≤14, 10+/15+, смены веса); contest-prep — только предупреждения/ссылки
  (`ARM_CONTEST_PREP_EVIDENCE_NOTES`, 9 PMID/DOI + pose-arm WAF; протоколов и
  доз воды/натрия/сауны/диуретиков нет; NATA 2–3% тезис убран как не
  подтверждённый full-text; UI-блок «Источники и границы contest-prep» в
  meet-day).
- **P3 #16–21**: дубль WAF-сетки уже закрыт волной 15 (канон `arm-waf`);
  `new Date()` без явных дат в builder/force-history/annotations отсутствует
  (проверено), replan wave-шаг без выдуманного `+1.5%/блок`; consent-чип
  внешнего отзыва покрыт тестами, `clearDiagHistory` ставит
  `DIAG_HISTORY_CLEARED_KEY`, UI показывает «История очищена»; `applyArmPro`
  получил недельный контекст; `weeksUntilStart` — 0 для прошлого/сегодня и
  `Date.UTC` для date-only (DST-safe); mobility — структурированный
  `applyArmMobilityToProfileSafe`; ICS: armlift `DTSTAMP`/UID от `startDate`
  (прод-вызов передаёт `localIsoDate()`), ARM-ICS детерминирован; CSS
  `arm-design.css`: 82 raw-hex → `var(--ad-*)` + 14 токенов + гард в
  `arm-apk-controls.test.ts`.
- **P2 #15** (BB-секция `MacrocyclePanel`) — вне ARM по определению, не входит
  в остаток ARM-планировщика.

## Остаток (внешние ограничения / мониторинг)

1. **Armlifting USA live.** Сайт `/rules` и `/records-%26-leaderboards` всё ещё
   отдаёт 14 925 байт и обрывается (проверено 2026-12-20; новых Wayback-снимков
   после 2026-09-05 нет). Официальные Google Docs/PDF/Sheets живые, правила
   сверены и закодированы. При восстановлении сайта — перепроверить
   `/rules`, лидерборды и обновить `docs/ARM-WAF-2026-RESEARCH-2026-12.md`
   §7.2/§8 (новых релевантных работ PubMed/Europe PMC 2024–2026 нет).
2. **APK-релиз.** Волна 20 собрана в CI с `publish=false` (релиз не
   публиковался). Волна 21: локальный debug build + эмулятор-smoke —
   **PASS**: локальный debug-APK (138.4 MB) собран (`npm run build` 1m40s → `cap sync android` → `gradlew assembleDebug` 42s), установлен на `bbh_api36` (Android 16 AOSP, headless); WebView-smoke через CDP: приложение запустилось (Health Engine 3.0.5/build 7), ARM-конструктор собрал план 8 нед / 33 сессии / 150 упр., полноэкранная библиотека открылась/закрылась, шаги 5–6 `sw=cw=412`, HTML-интерактив <44 px — 0, вылетов 0, `NaN/undefined` нет, карточка тейпера на месте, `localStorage` сохранил план и согласие; logcat без FATAL/Uncaught/TypeError; эмулятор остановлен; пуш/CI — код в `origin/main` (`7c7a64483..8af104e85`; CI Pipeline run 50512319651 — **success**); финальные коммиты `9e64b2b24` + docs-коммит отправлены отдельным push, CI Pipeline запускается на финальном head (см. GitHub Actions / отчёт сессии).
3. **Осознанные границы**: SVG-теплокарта сохраняет touch-цель ~27×23 px
   (сетка/лейаут не менялись; клавиатура/aria доведены); `npm run type-check`
   по `tsconfig.json` не включает тестовые файлы (типы тестов — транспиляция
   vitest); доменные латинские `RIR/RPE/WR/WAF/CoC/SFR/TUT/Bench/Ready…Go` и
   машинные CSV/XLSX-ключи оставлены осознанно; ARM-специфичных источников по
   contest-prep воде/натрию/позированию нет — приложение даёт только
   предупреждения/ссылки и не назначает протоколы.

## Как проверять после каждого изменения

- `npm run type-check`; `node --max-old-space-size=4096 node_modules/vitest/vitest.mjs run src/engines/arm --pool=forks --poolOptions.forks.maxForks=1 --poolOptions.forks.minForks=1 --reporter=basic`; полный ARM UI (`arm-*`, `armlifting-*`, `apk-arm-pack`, `macrocycle-panel-actions`, 88 файлов) + `macrocycle-panel-*` SRCBBScreen (6 файлов); `npm run verify:apk-design` при UI/APK-правках; `npx prettier --check <изменённые>`; `git diff --check`.
- APK-пункты — сборка debug и emulator-smoke по навыку `android-emulator`; Release — CI workflow.
- Факты (правила/дозы/пороги/рекорды/PMID) — только с источником; нет источника → «нет данных».
