# Профиль и контент профиля: мастер-план до топ-уровня (2026-12)

Задача: максимально полный аудит блока «Профиль» (hero, вкладки Пользователь/Дневники/Отчёты/Настройки,
самостоятельные экраны Календарь/Заметки/Журнал/Режим тренера, напоминания/синхронизация, офлайн/APK),
полный план доработок существующего контента и новых фич, исполнение волнами с проверками.

## 0. Внешние ориентиры (интернет)

Websearch/DuckDuckGo в сессии не давали выдачи (сеть режет поиск), поэтому использованы прямые `webfetch`
официальных страниц (2026-12-17) и ранее проверенные источники из `docs/PROFILE-PLANNERS-RESEARCH-2026-12.md`:

| Продукт | Что берём как ориентир | Источник |
| --- | --- | --- |
| Hevy | лог тренировок, прошлые веса/повторы, RPE, заметки к упражнениям, таймер отдыха, графики прогресса, PR, 1ПМ, история упражнений, офлайн-тренировки, виджеты/WearOS, режим тренера, публичный API | https://www.hevyapp.com/ (webfetch 2026-12-17) |
| TickTick | NLP/голосовой ввод, несколько напоминаний, повторения, календарь (год/месяц/неделя/agenda), канбан/таймлайн, привычки, Pomodoro, матрица Эйзенхауэра, статистика, виджеты, совместная работа | https://ticktick.com/about/features (webfetch 2026-12-17) |
| Todoist | быстрый ввод, фильтры/метки/приоритеты, виды Сегодня/Предстоящее, календарь/канбан | docs/PROFILE-PLANNERS-RESEARCH-2026-12.md |
| Notion Calendar | единый календарь, несколько календарей, командное меню/шорткаты, виджеты | docs/PROFILE-PLANNERS-RESEARCH-2026-12.md |
| MacroFactor | адаптивный расход, трекинг питания/веса, рецепты, обновления дневника, связка тренировок и питания | docs/PROFILE-PLANNERS-RESEARCH-2026-12.md |

Ограничение: это UX-бенчмарки, не медицинские утверждения; медицинские числа/дозы в этой волне не добавляются.

## 1. Инвентаризация текущего контента (факты по коду)

| Область | Что уже есть | Где |
| --- | --- | --- |
| Hero | обложка, аватар-инициалы, имя/пол/возраст/вес/%жира/цель/бейдж курса, undo, полоса 13 полей + ИМТ + жир, CTA «Дозаполнить» (только APK), 4 плитки 2×2, 6 быстрых переходов 3×2 с бейджами задач/заметок, статус облака | `ProfileHero.tsx` |
| Экран профиля | 4 lazy-вкладки, subnav-пилюли, профильный ErrorBoundary, Android Back до hero, Ctrl+Z undo, deep-link `initialSubTab` (reports/archive/settings/notifications/дневники/старые coach\|notes\|planner\|log) | `ProfileScreen_v2.tsx` |
| Пользователь (9 аккордеонов) | Personal (возраст/пол/кровь/рост/вес/%жира/антропометрия/хват-локти-мост, композиция), Health (хроника/SNP/кардио/неврология/ЖКТ/психология/ОДА с редактором травм/эпикриз/стоматология/токсины/аллергии), Diet (тип/авто-приёмы/готовка/аллергии/белок/клетчатка/омега-3/натрий/калий/алкоголь/гистамин), Lifestyle (сон/качество/пробуждения/хронотип/времена/стресс/усталость/активность/HRV/шаги/вода/женский цикл/курение), Pharma (фаза/дата/опыт/курсы/время с курса/тип цикла/ХГЧ/ИА), Goals (цель/цикл/срок/таргеты/ББ-категория/этап/шоу/прогресс), Training profile (цель/уровень/спорт/стаж/дни/минуты/восстановление/мотивация/DOMS/любимые), ПМ и workMax, слабые группы и оборудование | `ProfileUserTab.tsx`, `sections/*.tsx` |
| Дневники | «Сегодня» 6/6, рутины утро/вечер с persist, стрики/темп целей, недельная гистограмма/корреляции/тренды, quick-jump, «Быстро добавить» 6, поиск, `DiaryCard`, экспорт JSON/HTML, импорт JSON, сброс с undo+фото, 7 quick-модалок, Snackbar undo | `ProfileDiariesTab.tsx`, `diary-ui.tsx`, `diary-modals.tsx`, `*-diary-modal.tsx` |
| Полные дневники | Sleep (2147 стр.: статистика, регулярность, балл, графики, heatmap, корреляции, цели, таблица), Weight (2552 стр.: сводка, цель/pace/ETA, график, фото до/после, heatmap, визуалы, импорт CSV), BP (1954 стр.: алерты, статистика, графики, циркадный паттерн), Injection (2190 стр.: ротация, совместимость, расписание, матрица), Health (1986 стр.: 3D-карта боли, статистики, план, health score), Cardio (728 стр.: импорт TCX/GPX/FIT/ZIP, план vs факт, композиция) | `diaries/**` |
| Отчёты | 3 подвкладки, 7 источников, архив с дедупом/снимками/превью/удалением/очисткой; комплексный отчёт 7д/30д, фото до 4, заметки, HTML-печать/TSV, повтор/ошибки | `ProfileReportsTab.tsx`, `ReportsScreen.tsx` |
| Настройки | Уведомления (мастер/разрешение/параметры/тест), Системные (Monte Carlo, имя), Экспорт/Импорт (профиль/полный бэкап), Сброс (дневники/снимки/профиль), Телефон·APK (оформление/виджеты/биометрия/фичи/обновления), Синхронизация (код/привязка/ sync now/force push/отвязать) | `ProfileSettingsTab.tsx`, `RemindersCard.tsx`, `SyncLinkSection.tsx` |
| Календарь | месяц-сетка, список/канбан/матрица, smart-lists, фильтры/теги/приоритеты, повторения, подзадачи, быстрый ввод на русском, 13 источников авто-событий, поиск по всем дням, undo | `ProfilePlannerTab.tsx`, `engines/coach/coach-planner.engine.ts`, `coach-agenda.engine.ts` |
| Заметки | список/корзина, поиск/фильтры/сортировка, теги, чек-листы, сроки, приоритеты, вложения (IndexedDB+AES), голос/диктовка/озвучка, bulk-операции, шаринг, Android Back | `ProfileNotesTab.tsx`, `coach-notes.engine.ts` |
| Журнал | выбор атлета, сводка, лучший подход, форма, редактирование/удаление, пагинация, пустые состояния | `ProfileAthleteLogTab.tsx`, `coach-athlete-log.engine.ts` |
| Тренер | режим/направления, атлеты/поиск/инбокс/снапшоты, программы/назначения, неделя/напоминания, отчёт, PIN/биометрия/автоблок, инвайт устройства, аудит, «забыть всех», сироты | `ProfileCoachTab.tsx`, `Coach*.tsx`, `engines/coach/*` |
| Напоминания/синк | мастер+параметры, локальные id 41000/42000/730000/8801/690000, web-таймеры, планирование заметок/задач, Kv-синк с поколениями | `core/notifications.ts`, `core/cloud-kv.ts`, `RemindersCard.tsx` |

## 2. P0 — ломает доверие/данные/полируемость (делать первыми)

1. **Мёртвый канал тостов.** `window.showToast` назначается только в `IndividualPlan/index.tsx:35`; в профиле/дневниках 29+ вызовов `window.showToast?.()` (`ProfileSettingsTab.tsx:74`, `ProfileDiariesTab.tsx:193,205,881-884,1043-1046,2265,2287,2336,2381`, `body-measurements-modal.tsx:139`, `SleepDiary.tsx:188,193`, `WeightDiary.tsx:527-1232`, `HealthDiary.tsx:744-1866`). Прод-канал — `toastStore` + `ToastContainer`. Тесты маскируют баг, подменяя `window.showToast`.
   - Проверка: unit-тесты через `toastStore.subscribe`; `npm test -- src/ui/screens/ProfileScreen_v2`.
2. **Порядок слоёв/перекрытия.** `.tabs` (`z-index:100`, `styles.css:1318-1333`) поверх всего в `main` (`zIndex:1`, `App.tsx:1061-1071`): футер `DiaryModalShell` (`diary-modals.tsx:934-940,1128-1184`), превью отчётов (`ProfileReportsTab.tsx:730-762`), viewer заметок (`ProfileNotesTab.tsx:3682-3698`), `CoachPinDialog` уходят под док. FAB (`z 1200`) перекрывает плитку hero «Уведомления», PVE-лист, футер дневников и viewer; `CoachCornerButton` (`z 1180`) — над модалками; Sync/EN (`App.tsx:1100-1120`) без правого отступа в web/TG-шапках и `ToolScreenShell`.
   - Проверка: тест/наблюдение z-index, скрытие FAB на профиле/тул-экранах или портал оверлеев; `verify:apk-design`.
3. **`RemindersCard` без стилей на web/TG** — вся вёрстка на `.native-feature-*` только под `html.app-native` (`styles-native.css:1751-1946`), секция «Уведомления» на web = голый список.
   - Проверка: нейтральные стили/вёрстка в `RemindersCard` или `styles.css`; визуальный тест/классы.
4. **Honest-бэкап и восстановление.** `importBackup` (`data-backup.ts:383-453`) не удаляет старые ключи/фото, не входящие в файл, глотает ошибки по ключам; `ProfileSettingsTab.tsx:214-236` обещает «заменит все данные» и показывает ✅ даже при частичном провале. `handleReset` (`ProfileSettingsTab.tsx:134-144`) обещает «все данные», но чистит только профиль+снимки.
   - Проверка: тесты `data-backup*` (старые ключи/фото удалены; ошибка видна), UI-статус через `toastStore`.
5. **Quota-обман в дневниках.** `SleepDiary.commit` (`SleepDiary.tsx:191-195,635-640`), `ProfileDiariesTab` onSave модалок (`2425-2605`) и импорт (`953-1014`) обновляют state/undo без проверки записи. Эталон — `WeightDiary.commit`.
   - Проверка: тесты с quota-throw на модалках; состояние/undo не меняются при false.
6. **Дубль-напоминания задач.** `CoachWeekView` ставит задачи через 730000+ (`he_coach_reminders`), `core/notifications` — независимо 690000+ (`he_notify_prefs_v1.tasks`); при обоих включённых — два уведомления на задачу.
   - Проверка: тест «оба флага → один канал/диапазон id» (`notifications.test.ts`, `coach-week-view.test.tsx`).
7. **Нативные `confirm()/alert()` в профиле** (Settings 16+, Diaries, Sleep/BP/Weight/Injection/Health) при наличии `ConfirmDialogProvider/useConfirmDialog` (CardioDiary — эталон).
   - Проверка: grep hostile-контролов, тесты подтверждений.
8. **Онлайн-офлайн обман воды**: FAB на web/TG пишет в `he_widget_fallback_queue`, которую web не вычитывает (`NativeFab.tsx:131-151`); либо реально читать на Главной, либо честное сообщение/локальный лог воды.
9. **Навигация Профиля**: `PRIMARY_NAV` (7 табов) профиля не содержит, `nav-badges` считает мёртвый `profile:'!'`; `role-management` ведёт в profile при существующем `RoleManagementScreen`. Решить: видимая точка входа/бейдж или убрать мёртвый код.

## 3. P1 — APK-качество, целостность, доступность

10. Нативные `<select>`/checkbox/`<datalist>`: Planner (12), CoachTab (3+checkbox), CoachAssignmentsCard (2+checkbox), BP/Injection/Health/Weight, модалки (`diary-modals.tsx:784`, `bp-diary-modal:412`, `injection-diary-modal:392...`, `health-diary-modal:579`, `cardio-diary-modal:177`). Паттерны замены: `PopupValueEditor`, `useListboxNav`, чипы, `BoolChip`.
11. Тач-таргеты <44: Planner (26–40px: `ProfilePlannerTab.tsx:1301-1374,1575,1621,1680,1701,2108-2117,2598,2824,2980,3017,3168,3182`), `diary-modals ScalePicker dense 40`, `health-diary-modal ScalePicker 32`, Sleep звёзды 22, clear-кнопки 30, photo-delete 40, injection chips, `KvSyncButton` 30, EN-кнопка 27, PVE clear 28–30, аудио 34, switch коуча 62×34, inbox-строки.
12. Шрифт инпутов 13.5px inline против APK-правила 16px (iOS-зум): `ProfileNotesTab.tsx:209`, `ProfileAthleteLogTab.tsx:55`, planner `inputStyle`.
13. Android Back для вложенных слоёв: внутренние формы/вьюеры BPDiary/Injection/Health/Sleep/Weight, отчёты/подтверждения/комментарии недели в CoachTab; web/PWA `history/popstate`; `DiaryModalShell` перезапуск эффекта из-за `onClose` в deps и сброс `body.overflow` в `''`.
14. Вес/цели/вес hero: `personal.weight` vs последний вес `he_weight_log`; `goals.targetWeight` vs `he_diary_goals.weightKg`; «В профиль» без тоста; hero/BMI/цели не видят свежий вес дневника.
15. Сбросы неполные/рассинхрон: `ProfileSettingsTab.handleClearDiaries` vs `ProfileDiariesTab` reset (нет `he_daily_metrics`, `he_progress_photos`, `he_comprehensive_report_notes`, `he_bp_alerts_dismissed`, `he_wd_*`); `he_cardio_sessions` режется до 500 молча.
16. Экспорт/импорт дневников: нет confirm/merge-replace; экспорт без `he_daily_metrics`/архива/алертов/фото/заметок отчётов; импорт без проверки записи; «PDF» фактически `.html` (`ReportsScreen:539`, Diaries/Sleep/Weight/BP/Health/Cardio/CoachReport).
17. `ProfileReportsTab`: `<button role="listitem">` (`461,691`), записи без снимка нельзя удалить, архив без поиска/фильтра/обновления по focus, localStorage читается на каждый рендер.
18. `ReportsScreen`: «Excel» = TSV-буфер, фото прогресса сырой base64 без сжатия/квоты, UTC-дата через `toISOString`, фото-input под label без клавиатурного фокуса, нет произвольного периода/шаблонов.
19. `SyncLinkSection`: «Отвязать» без подтверждения (токен стирается), статический `@supabase/supabase-js` в профильном чанке (есть REST-транспорт `cloud-kv`), статус/pending не в hero.
20. A11y/семантика: поиск BP/Sleep без aria-label, file-input под label, вложенные кнопки в `DiaryCard role="button"`, ошибки без человеческого текста (`ProfileErrorBoundary`), focus-visible/outline:none, `aria-live` для синк-лейбла, Suspense без скелетона.
21. Локализация EN: переключатель EN в App не влияет на профиль/экраны (хардкод RU, `ru-RU`), даты/числа вне `Intl`/канона.
22. Ошибки/стейт: `ProfileAthleteLogTab` не перечитывает стор по storage/focus; `BPDiary` алерт «пропущено» на пустом дневнике; `ProfileDiariesTab` quick-jump `scrollIntoView` может не работать в APK; `CardioDiary` `window.scrollTo` внутри `.cardio-window`; `SleepDiary` режет историю 365 без архива; черновики sessionStorage с base64-фото до ~13 МБ.
23. Тема/акценты: хардкод-тёмные поверхности/белый текст в профиле при APK light/TG-теме; raw `#34d399/#22c55e` мимо `--profile-accent`; `styles-native.css` дубли/конфликты padding 132/150, мёртвые селекторы; `tool-screen/pf-notes/pf-log/pf-planner/pf-coach` без CSS.
24. Инпуты-даты/время свободным текстом: `UserLifestyle` bedtime/waketime/менструация, `UserPharma` дата старта, `UserGoals` дата шоу; аллергии/исключения в Health кодами через запятую; дубли `totalCycles`/`previousCycles`; мёртвые поля Diet (`excludedFoods/preferredFoods/tasteProfile/...`).
25. Completeness дублируется (`ProfileHero` 13 полей vs `nav-badges`), CTA только APK (`home-profile-shop-native` фиксирует отсутствие — тест нужно обновить осознанно), `openUserSection` поллит DOM 8×180мс.
26. Deep-link неполный (`profile-settings-export`, diary injection/cardio/health, archive), `role-management` орфан; `ProfileTrainingTab.tsx`, `useProfileAutoSave`, `SelectInput` мёртвые.
27. Планировщик/Заметки/Тренер фичи: нет экспорта/импорта задач (ICS/JSON), заметок (JSON/MD), подписок журнала; `CoachReportSheet` только 7д/30д; `ProfileCoachTab` select/back.

## 4. P2/P3 — продуктовые фичи и качество (роадмап)

- **F1. «Сегодня» / чек-ин / серии / достижения** на готовом `profile-settings.engine` (`getTodayMetric`, `quickCheckin`, `getAllTimeStats`, `pushToProfileDiaries`, `weightTrend`, `goalProgress`, `weeksToGoal`) + стрики `diary-helpers.computeStreak/computePace`: карточка в hero/дневниках, дневной прогресс, достижения.
- **F2. Completeness v2**: единый модуль проверок (больше полей: антропометрия, ПМ, контакты, цели), CTA на всех платформах, переход к первой пропущенной секции без поллинга.
- **F3. Единый вес/цели**: последний вес дневника → hero/BMI/цели; `goals.targetWeight` ↔ `he_diary_goals.weightKg`; «В профиль/Из профиля» с тостами и авто-синком.
- **F4. Напоминания 2.0**: единый канал задач, quiet hours, snooze, настраиваемое время заметок (сейчас 09:00), добавки/инъекции/анализы в центре, статус pending в hero.
- **F5. Отчёты 2.0**: произвольный период, шаблоны «врач/тренер», реальный CSV/XLSX-файл, честные подписи PDF/HTML, поиск/фильтр/удаление любых записей архива, фото прогресса в IndexedDB со сжатием, произвольный период тренерского отчёта.
- **F6. Календарь/Заметки/Журнал**: экспорт/импорт ICS/JSON задач, экспорт/импорт заметок (JSON/MD), папки/шаблоны заметок, журнал — график прогресса/e1RM, CSV-экспорт, подписка на storage/focus, переходы к календарю/заметкам.
- **F7. Глобальный поиск по профилю** (заметки/задачи/дневники/атлеты/отчёты) + командное меню/шорткаты (как Notion/TickTick).
- **F8. Кастомизация профиля**: аватар/фото, обложка/тема, акценты `--profile-accent` везде, EN-локализация (словарь+Intl), крупный шрифт/reduced-motion.
- **F9. Данные/экспорт/приватность**: экспорт всех данных в JSON/CSV/ZIP, PWA offline-индикатор, честная очередь воды на web, подтверждение отвязки и удаления данных, аудит разрешений.
- **F10. Виджеты/глубокие ссылки**: виджет-календарь на `collectAgenda`, deep-links на все дневники/настройки/архив, иконки быстрых действий.
- **F11. Качество кода/тесты**: развязать хрупкие тесты (inline minHeight counts, касты button→select, `window.showToast`), расширить `check-apk-markers.mjs` сканерами профиля (raw accent hex, hostile controls, 44px), вынести тяжёлые экраны/визуалы в lazy-чанки, удалить мёртвый код/дубли (`DIARY_META`/`SectionCard`, `ProfileTrainingTab`, `useProfileAutoSave`, `SelectInput`, `COMPLETENESS_CHECKS`).

## 5. Волна исполнения 1 (эта сессия)

Воркстримы без пересечения файлов (общие `App.tsx`, `ProfileScreen_v2.tsx`, `ToolScreenShell`, `styles*.css`, `scripts/check-apk-markers.mjs`, shared-тесты — у lead):

1. **Settings/backup/sync** — `ProfileSettingsTab.tsx`, `data-backup.ts`, `SyncLinkSection.tsx`, `RemindersCard.tsx` (toastStore, app-style подтверждения, честный restore/сброс, подтверждение отвязки, стили центра уведомлений на web/TG, тесты).
2. **Дневники: вкладка/модалки** — `ProfileDiariesTab.tsx`, `diary-modals.tsx`, `diary-ui.tsx`, `*-diary-modal.tsx` (toastStore, quota-гейты, полный export/import + подтверждение, quick-jump, back/overflow, a11y семантика, тесты).
3. **Weight/BP дневники** — `diaries/WeightDiary/*`, `diaries/BPDiary/*`, `useBPAlerts` (toastStore, app-диалоги, нативные селекты/чекбоксы→44px, back-слои, синк веса/целей, пустой алерт, aria/taps, тесты).
4. **Sleep/Injection/Health/Cardio дневники** — соответствующие файлы `diaries/**`, `useBPAlerts` не трогать; toastStore, confirm→ConfirmDialog, select/checkbox→safe, taps, back, Sleep quota/архив, Cardio скролл/подписи, тесты.
5. **Планер + тренер UI** — `ProfilePlannerTab.tsx`, `ProfileCoachTab.tsx`, `CoachAssignmentsCard.tsx` (нативные select/checkbox→listbox/chips 44px, мелкие тапы, back-слои, экспорт/импорт задач JSON/ICS, тесты).
6. **Отчёты 2.0** — `ReportsScreen.tsx`, `ProfileReportsTab.tsx` (role/кнопки, удаление записей без снимка, поиск/фильтр архива, честные подписи CSV/HTML, сжатие фото/квота, локальные даты, тесты).
7. **Hero/completeness/вес/цели** — `ProfileHero.tsx`, `UserGoalsSection.tsx`, `nav-badges.ts`, новый `profile-completeness.ts`, `profile-settings.engine` при необходимости (единый completeness, CTA на всех платформах, переход к секции без поллинга, свежий вес дневника в hero/целях, aria-live синка, тесты; shared-тест `home-profile-shop-native` обновляет lead).
8. **Напоминания 2.0 (минимум)** — `core/notifications.ts`, `CoachWeekView.tsx`, `coach-reminders.engine.ts`, `RemindersCard.tsx`? (конфликт с п.1: `RemindersCard.tsx` оставляем lead/или в п.8, п.1 без него) — единый канал задач (убрать дубль 690000/730000), честные переключатели при выключенном мастере, тест «один набор id».
9. **Lead** — `App.tsx` (FAB/док/навигация/настройки слоёв), `ProfileScreen_v2.tsx` (padding под safe-area/док, скелетон Suspense, человеческий ErrorBoundary), `ToolScreenShell.tsx` (CSS/заголовок/правый отступ/TG safe-top), `styles.css`/`styles-native.css` (z-index/слои/стили ToolScreenShell/RemindersCard web), обновление shared-тестов, `docs/`-план.

### Критерии приёмки волны 1

- `npm run type-check` — exit 0 (целевой tsc всех изменённых файлов + полный при освобождении памяти).
- Целевые vitest: `src/ui/screens/ProfileScreen_v2`, `src/core/__tests__` (profile/notifications/cloud-kv/data-backup), `src/engines/coach/__tests__`, `src/ui/__tests__/profile-*`, `home-profile-shop-native`, `apk-top-pack`, `data-space-banner` — зелёные.
- `npm run verify:apk-design` — OK; новые интерактивные элементы ≥44px, без raw accent hex в новых стилях.
- Наблюдения: тосты видны через `toastStore`; FAB/док не перекрывают модалки/футер/viewer; `RemindersCard` читаем на web/TG; одна задача = один канал напоминаний; импорт бэкапа/дневников честный (ошибки/замена); нативные select/checkbox в затронутых экранах отсутствуют; вес/цели синхронизированы; `reviewer` P0/P1 нет, `verifier` PASS.
- Посторонние файлы не тронуты; без явной просьбы — без commit/push.

### Волны 2–4 (после волны 1, отражены в §4)

- Волна 2: F1 «Сегодня»/чек-ин/достижения, F4 напоминания 2.0 (quiet hours/snooze/время заметок/все типы), F5 отчёты 2.0 (период/шаблоны/реальные CSV/XLSX/IndexedDB-фото), F6 календарь/заметки/журнал экспорт-импорт и графики.
- Волна 3: F7 глобальный поиск/командное меню, F8 кастомизация/локализация EN, F9 экспорт/приватность/PWA offline, F10 виджеты/deep-links.
- Волна 4: F11 развязка хрупких тестов, расширение APK-маркеров на профиль, разбиение тяжёлых экранов, чистка мёртвого кода/CSS-дублей, производительность.


## 6. Статус выполнения (2026-12-17)

Волна 1 закоммичена: `31e78e245` (честные тосты/диалоги/бэкапы/quota/APK-контролы/отчёты/hero/напоминания; 80+ файлов, 84/1067 + 67/1119 + 15/143 целевых тестов, точечный tsc 46 файлов exit 0, verify:apk-design OK).

Волна 2–3 реализована и проверена (uncommitted на момент записи):
- F1 «Чек-ин дня»: `TodayCheckinCard.tsx` (сон/вес/вода/шаги/энергия/стресс, серия, статистика, средние, тренд/цель/ETA, достижения) + `commitQuickCheckin` с откатом при квоте и checked-синк истории.
- F4 Напоминания 2.0: quiet hours (ночные/дневные, сдвиг due-напоминаний, санитизация), сводка других каналов, disabled-контролы мастера, время заметок; snooze отложен (нужен нативный action listener).
- F5 Отчёты 2.0: шаблоны «Полный/Для врача/Для тренера» (безопасность сохраняется во всех), реальный CSV-файл RFC4180+BOM, шаблон в архиве/поиске/предпросмотре; произвольный период/XLSX/IndexedDB-фото отложены.
- F6 Заметки/Журнал: экспорт JSON/Markdown + импорт JSON с подтверждением/merge/квотами (вложения-метаданные), refresh журнала по focus/storage, график лучшего веса, PR по упражнениям, CSV-экспорт.
- F7 Глобальный поиск: кнопка в hero/шапке, портальный оверлей (заметки/задачи/дневники/атлеты/архив отчётов), клавиатура/Escape/Android Back, переходы в нужную вкладку/архив.
- F9/F10: web/TG вода пишется в канонический `he_water_log` (read-back/rollback, cap 10000/90д), PWA-пилюля офлайна, deep-links `profile-diary-*`, `profile-settings-*`, `profile-reports-*`, `profile-hero/user/diaries`.
- F11/формы: live date/time-пикеры в секциях Пользователя, чипы аллергий/исключений, удалены мёртвые `ProfileTrainingTab`/`useProfileAutoSave`/экспорт, добавлена guard-секция 7g в `check-apk-markers.mjs`, акцентные токены в 6 ключевых файлах.
- Проверки волны 2–3: `ProfileScreen_v2` 89 файлов / 1129 тестов; ядро/движки 69 / 1169; UI 18 / 168; `verify:apk-design` OK; точечный `tsc` 28 исходников exit 0; полный `npm run type-check` не запускался из-за нехватки RAM от параллельных сессий.

Осознанно вне этой итерации (остаётся в §4): EN-локализация профиля (сквозная для всего приложения), полная светлая/amoled-тема профиля на токенах, snooze напоминаний, произвольный период/XLSX/IndexedDB-хранилище фото отчётов, виджет-календарь на `collectAgenda`, миграция legacy-строк `excludedSupplements/excludedMeds` в `normalizeArrayFields`, чистка оставшихся raw-зелёных акцентов в 33 файлах профиля (вне ключевых 6).


## 7. Статус волны 4–5 (2026-12-17)

Реализовано и проверено:
- Отчёты: произвольный период (7д/30д/90д + custom даты с проверкой будущего/макс. 366 дней), реальный XLSX через SheetJS (report-export.ts) с APK-фолбэком HTML-XLS, единые подписи периода/цели (HTML/UI/архив/XLSX), сохранение старого снимка при квоте + read-back, агрегатный бюджет фото, try/catch чтения архива.
- Кастомизация: фото-аватар профиля (profile-avatar.ts, ProfileAvatarButton.tsx) с лимитами 2 МБ/300k dataURL/256×256, canvas-сжатием (WebP→JPEG), загрузкой/удалением/битым фото, focus trap/back/Escape/фон, блокировкой закрытия при busy, abort/timeout cleanup FileReader/Image.
- Deep-links: profile-settings-system/export/reset/apk/sync раскрывают нужный аккордеон; profile-reports открывает «Комплексный отчёт»; deep-link settings-* в ProfileScreen.
- Чистка/данные: удалён мёртвый SelectInput, allowlist 7g убран (guard сканирует весь профиль), normalizeArrayFields мигрирует JSON/CSV-строки, сохраняет union-объекты, не стирает health.injuries/symptoms.recent, парсит числа daysOfWeek.
- Проверки волны 4–5: точечный tsc 20 исходников exit 0; ProfileScreen_v2 91 файл / 1180 тестов; ядро/движки 69 / 1189; UI 20 / 204; verify:apk-design OK; reviewer P1/P2 волны 4 исправлены (нормализация, архивная квота, подписи/цели/валидация, deep-link, аватар-a11y, XLSX-фолбэк).

Остаётся на будущее: EN-локализация (сквозная для приложения), полная light/amoled-тема профиля на токенах, snooze напоминаний, виджет-календарь на полном collectAgenda, raw-зелёные акценты в 33 файлах профиля, полноценный npm run type-check/APK-эмулятор на разгруженной машине.


## 8. Статус волны 6 (2026-12-17)

Реализовано и проверено:
- Дневники (ядро): quick-add «Сон» пишет через saveSleepEntries (лимит 2000 + архив he_sleep_diary_archive, read-back и откат обоих ключей при квоте), quick-add «Инъекция» — ASC-порядок и checked-запись, цели he_diary_goals сохраняются/импортируются с merge посторонних ключей (waterMl), saveWeightLog/saveWeightLogSync пишут архив до основного лога, не кладут photos в архив и не удаляют фото архивных дат, TZ-безопасный daysSinceLast.
- Дневники (UI/данные): единый diary-csv.ts (RFC 4180, нейтрализация формул, авто-разделитель ;/, BOM, normalizeCsvHeader); CSV АД/Инъекций/Веса переведены на него (вес в lbs с заголовком weight (lbs), импорт понимает lbs/;/строгую isIsoDate, тосты результата); календарные окна в diary-helpers (filterByRange, compareWithLastWeek, computePace, groupEntriesByPeriod, computeSleepTrends, sleepByWeekday), weight-insights.rowsInRange и HealthDiary; алерты АД — недельный id «пропущено», напоминание о лекарствах только по сегодняшнему повышенному замеру с отметкой «не принято», role=alert/aria-live, кнопка «Скрыть все»; лайтбокс фото веса закрывается Escape/Back и блокирует прокрутку фона.
- Заметки: движок — быстрые фильтры due (overdue/today/week/none), priority, pinned, checklist и сортировки due/priority, coachNoteDueBucket, nextCoachNoteId и защита от коллизии переданного id, rebaseCoachNotes (3-way merge локального действия с внешним стором); UI — чипы быстрых фильтров, сортировки «По сроку»/«По приоритету», шаблоны новой заметки (Тренировка/Питание/Анализы-врач/Идея), перечитывание стора по focus/storage, rebase в apply, id через nextCoachNoteId, просмотр фото как aria-modal с focus trap/возвратом фокуса/scroll-lock и кнопкой закрытия 44px.
- Календарь/планировщик: ICS RRULE для повторяющихся задач и стабильные UID, дедуп импорта по содержимому независимо от id, athleteFilter в сохранённых фильтрах, вид «Неделя», focus-visible и aria-activedescendant в PlannerSelect.
- Напоминания: канал тренера 730000+ перенесён в core/notifications (единый sync, quiet hours, отмена при выключенном мастере/настройке, пересборка после правок планера), CoachWeekView только делегирует и показывает честный итог.
- Режим тренера: CoachReportSheet — обработка ошибок/повтор, периоды 7/30/90/custom (с запретом будущих дат и диапазона >366 дней), CSV, вес из живого лога и архива, adherence при 0 тренировок, подпись периода с годом, честная подпись печати в APK, role=status и доступный pre; CoachAssignmentsCard — состояние загрузки/ошибки/повтор каталога, корректные tab/tabpanel и клавиатура; coach-lab-order — строгая проверка даты (2026-02-31 отклоняется); coach-inbox — просроченные назначения анализов; PIN — двухшаговый сброс доступа, задержка после серии ошибок, Back закрывает формы PIN, поле 16px; «Забыть всех атлетов» чистит библиотеки назначений/программ с бэкапом и откатом; копия атлета различает ошибки IndexedDB и «записей нет»; список пространств в инвайте — клавиатурная навигация/Escape/возврат фокуса/role=status.
- Проверки волны 6: точечный tsc 29 исходников exit 0; заметки 18 файлов / 222 теста; дневники 32 файла / 425 тестов; ядро/движки/планировщик/тренер — 52 файла / 992 теста; итоговый целевой прогон (ProfileScreen_v2 + движки тренера + notifications + profile-store + UI-профиль) — 140 файлов / 1980 тестов зелёные; verify:apk-design OK.

Остаётся на будущее: сквозная EN-локализация профиля, полная light/amoled-тема профиля на токенах (ui.tsx/design.ts dark-only), snooze напоминаний, архивы для капов Health/Injection/BP/Cardio и сравнение произвольных периодов, виджет-календарь на полном collectAgenda, raw-зелёные акценты в 33 файлах профиля, мелкие шрифты <10px в графиках, полный npm run type-check/APK-эмулятор на разгруженной машине.


## 9. Правки по ревью волны 6 (2026-12-18)

Ревьюер волны 6: P0 нет, P1×6 и серия P2/P3 — исправлено:
- Дневники: откат импорта JSON восстанавливает фото веса (снимок getAllWeightPhotosSnapshot + восстановление при любой ошибке, вес не пишется после уже случившейся ошибки); migrateWeightLogLegacy удаляет legacy-ключи только после успешного saveWeightLog; модалка веса возвращает promise commit (не закрывается при квоте); импорт CSV веса мержит по дате (сохраняет поля и фото существующей записи); rowsInRange синхронизирован с filterByRange (-(range-1)); buildWeeklyHistogram считает недели по локальному календарю; сброс цели сна очищает he_sleep_goals.targetHours; лайтбокс фото веса закрывается Escape/Back и блокирует прокрутку фона.
- Заметки: редактор хранит базовый снимок и сохраняет только изменённые поля (внешние правки других полей не затираются); rebaseCoachNotes соблюдает лимит COACH_NOTES_MAX для живых и корзины (детерминированное вытеснение, локальные правки приоритетны); viewer поднят выше навигации и FAB (z-index 3000).
- Тренер/ядро: forgetAllAthletes удаляет IndexedDB-базы до очистки localStorage/реестра (при отказе данные атлетов целы), ProfileCoachTab откатывает ключи пространств и реестр; единый verifyCoachPinThrottled с кулдауном используется в tryUnlock, CoachPinDialog и форме отключения PIN, throttle очищается при reset/disable/enable; автоблокировка проверяется на visibilitychange/focus; экспорт/импорт копии атлета честно сообщает об ошибках записи/реестра с откатом; CoachDeviceInviteCard — доступное имя со значением и catch у облачных действий; CoachWeekView после отката включения восстанавливает прежний канал core-напоминаний; на web задачи остаются в core-канале, даже если флаг тренера включён; CoachPinDialog — focus trap, глобальный Escape, видимый фокус и возврат фокуса.
- Прочее: UID ICS складывается (icsProperty) и получает хэш при санитизации id; CoachAssignmentsCard не пишет аудит при failed-экспорте/печати и честно подписывает «Печать / HTML» в APK; CoachReportSheet читает вес из архива, отклоняет будущие даты и диапазон >366 дней; инбокс тренера обновляется после правок назначений анализов (onLabOrdersChange).
- Проверки после правок: точечный tsc 31 исходник exit 0; целевой прогон 140 файлов (ProfileScreen_v2 + движки тренера + notifications + profile-store + UI-профиль) — 139 файлов / 2007 тестов прошли, единственный флейк coach-device-invite (waitFor 1с под нагрузкой) исправлен configure 5с и перепроверен 21/21; verify:apk-design OK.

Остаётся на будущее: сквозная EN-локализация, light/amoled-тема профиля на токенах, snooze напоминаний, архивы для капов Health/Injection/BP/Cardio и сравнение произвольных периодов, импорт ICS в планировщик, XLSX в листе отчёта тренера, резервирование id заметки до записи медиа, raw-зелёные акценты и мелкие шрифты <10px в части графиков, полный npm run type-check/APK-эмулятор на разгруженной машине.


## 10. Волна 8 (2026-12-18)

Реализовано поверх коммита 2c720eeda:
- Дневники: SleepDiary — панель «Архив сна» (просмотр записей), архив включён в CSV и HTML-печать, сортируемые заголовки таблицы на кнопках с aria-sort и исправленным ключом «Заметка»; все 6 окон дневников получили role=dialog/aria-modal/scroll-lock/Escape/возврат фокуса, вложенные модалки (BPDiary/HealthDiary/InjectionDiary/WeightDiary) не закрывают окно дневника; DiaryHeader — меню экспорта с клавиатурой (Arrow/Home/End/Escape) и возвратом фокуса; HealthDiary — th без ложного cursor:pointer; шрифты <10px подняты до 10–11px в дневниках и графиках веса.
- Планёр/заметки: импорт .ics (parsePlannerIcs + автодетект в parsePlannerImport: VEVENT, SUMMARY/DESCRIPTION с unescape, DTSTART дата/время/TZID, UID, RRULE→модель повтора, нормализация движком, честные ошибки), UI импорта JSON/ICS с превью и merge; аудио в заметках 44px + aria-label; шрифты 9–9.5px → 10px в Planner/Reports/TodayCheckin/SearchOverlay.
- Тренер: CoachReportSheet — XLSX (листы Сводка/Метрики/Текст, формульная безопасность, вес из архива, adherence) с HTML-XLS фолбэком и честными статусами; CoachWeekView — дни недели стали кнопками 44px (aria-pressed/aria-label), блок выбранного дня показывает задачи (время/статус), тренировавшихся атлетов или «На этот день ничего нет»; логика напоминаний не затронута.
- Проверки волны 8: точечный tsc 22 исходника exit 0; prettier 34 файла чисто; полный целевой прогон 142 файла / 2038 тестов зелёный; verify:apk-design OK.


## 11. Правки по ревью волны 8 (2026-12-18)

Ревьюер/верификатор волны 8: P0 нет, P1×3 и серия P2/P3 — исправлено:
- Дневники: saveSleepEntries атомарен (снимок обоих ключей, восстановление при сбое, read-back) — overflow + квота live-ключа не оставляет дубль в архиве; Escape-слои: редакторы инъекций/здоровья не закрываются при открытых ConfirmDialog/CardioSelectSheet/меню, ScheduleItemEditor закрывается первым, лайтбокс PhotoTimeline (capture+stopImmediatePropagation) не закрывает WeightDiary; WeeklyHistogramImproved группирует недели по локальному календарю; read-only звёзды качества — не кнопки; CSV сна использует общий CSV_BOM/neutralizeCsvFormula (tab/CR/LF/формулы).
- Планёр: ICS round-trip lossless через машиночитаемые X-BBH-* свойства (note/list/priority/tags/subtasks/repeat+interval+days/done/reminder/athlete/pinned/order) — заметки пользователя не переписываются; внешний ICS без X-BBH читается по RRULE/SUMMARY/DTSTART/DESCRIPTION; DTSTART с Z/±offset конвертируется в локальное время, TZID — через Intl (неизвестный — документированно настенное время); битое время отклоняется; RRULE-ограничения (DAILY INTERVAL>2→custom, BYDAY+INTERVAL, MONTHLY/YEARLY INTERVAL, COUNT/UNTIL) не теряются молча; JSON с BOM импортируется; параметры ICS с ':' в кавычках разбираются; импорт файлов >2 МБ отклоняется до чтения.
- Отчёты/заметки/тренер: предпросмотр отчёта в архиве — модальный (focus trap, scroll-lock, возврат фокуса на строку); Android Back закрывает сначала listbox/меню срока заметок, затем редактор; тултипы WeightChart (clientX/clientY для fixed), RecompScatter/FfmiBmiTrend (координаты от rect SVG с масштабированием viewBox); reminders-status в «Неделе» — role=status/aria-live=polite.
- Проверки после правок: точечный tsc 23 исходника exit 0; prettier 41 файл чисто; verify:apk-design OK; полный целевой прогон 142 файла — см. результаты прогона (итог в отчёте).


## 12. Волна 10 (2026-12-18)

Реализовано поверх коммита ce6ebd3cc:
- Дневники: во все 6 окон добавлен focus trap (Tab/Shift+Tab внутри диалога; при открытом вложенном ConfirmDialog/select-sheet/меню приоритет у верхнего слоя), тесты в diary-window-a11y.test.tsx (25 тестов).
- Профиль: оставшиеся шрифты <10px подняты до 10–11px (ProfileHero, UserDietSection, UserPersonalSection, ui.tsx PopupValueEditor).
- Тренер: CoachReportSheet XLSX пишет ячейки плоскими строками без видимого апострофа (формульные ячейки нормализуются в значение), HTML-XLS экранирует разметку и ставит «'» только для формульных префиксов кроме числоподобных (-5/+5 остаются текстом); aria-label дня недели включает «тренировались N».
- Проверки волны 10: точечный tsc 13 исходников exit 0; prettier 15 файлов чисто; verify:apk-design OK; полный целевой прогон 143 файла — итог в отчёте.


## 13. Волна 11 (2026-12-18)

Реализовано поверх коммита 5054d55cb:
- Snooze напоминаний: в core/notifications.ts добавлены he_notify_snooze_v1 (read/write/set/clear с tolerant JSON, очисткой истёкших и честным false при квоте), ключи noteSnoozeKey/taskSnoozeKey, snooze-режим в planDueNotifications (сдвиг будущего срабатывания, «спасение» уже прошедшего сегодня, одноразовость, тихие часы на новом времени) и применение snooze в sync для канала тренера; в заметках — кнопка «Отложить напоминание» (44px) и меню «+1 час / +3 часа / До утра (09:00) / Сбросить отложенное» с клавиатурой, Escape, кликом снаружи, Android Back, возвратом фокуса, честной ошибкой квоты и пересинком; snooze предлагается только для сегодняшних/просроченных заметок, база расчёта = max(сейчас, срок в noteTime), тост показывает дату при переносе на другой день.
- Тренер: навигация недель «←/→» (44px, только прошлые недели, next disabled на текущей), комментарии недели привязаны к просматриваемой неделе, напоминания всегда считаются от реальной текущей даты и на прошлых неделях скрыты/не пересобираются, статус сбрасывается при листании.
- Дневники: архив веса — поиск по дате/заметкам, страницы по 50 и «Показать ещё», честный счётчик «Показано X из Y»/«Ничего не найдено», сброс поиска и страницы при закрытии; сброс дневников — авто-снятие подтверждения через 5с (таймер чистится при отмене/подтверждении/unmount), role=alertdialog + aria-describedby, кнопки ≥44px.
- Проверки волны 11: точечный tsc 7 исходников exit 0; prettier 15 файлов чисто; verify:apk-design OK; полный целевой прогон 144 файла / 2106 тестов зелёный; после финальной правки snooze-семантики — notes+notifications 20 файлов / 293 теста и coach-week/weight 3 файла / 69 тестов зелёные.


## 14. Правки по ревью волны 11 (2026-12-18)

Ревьюер волны 11: P0 нет, 1 P1 и P2/P3 — исправлено поверх коммита b3fc5dd7a:
- Тихие часы и snooze (ядро): quietShiftNoResurrect не теряет перенесённое из тихих часов напоминание при повторном sync между raw и quietEnd (заметки/задачи/тренер) и не воскрешает вчерашнее; snooze-кандидат учитывается до prune (readNotifySnoozeRaw) — snooze внутри тихих часов доживает до конца окна; coachSnoozeKey экспортирован, канал тренера планируется без раннего отсечения по now; set/clear snooze валидируют ключ/время и не затирают карту при сбое чтения; prune персистится best-effort.
- Отмена/старт: при отказе cancelScheduledReminders tracked-id/SS-ключи/настройка тренера сохраняются для повтора; initDueNotificationsSync при выключенном мастере снимает все каналы через cancelAllUserNotifications.
- Snooze UI: база и notice учитывают тихие часы (показывается фактическое время и дата при переносе на другой день); при выключенном мастере или notes отложка не пишется и показывается честное сообщение.
- Тренер/дневники: toggle напоминаний тренера — ошибки отмены/включения честные, откат при unmount и при квоте записи off; сброс дневников — фокус в alertdialog и live-region предупреждения с возвратом фокуса; пустой архив веса показывает честное пустое состояние.
- Проверки волны 12: точечный tsc 6 исходников exit 0; prettier 10 файлов чисто; verify:apk-design OK; notifications 71 тест, profile-notes-snooze 14 тестов, профильные наборы зелёные; полный целевой прогон 144 файла — см. отчёт.


## 15. Волна 13 (2026-12-18)

Реализовано поверх коммита 9dff5ab1e:
- Snooze задач планировщика: в карточке задачи (сегодня/просрочено, со временем/напоминанием) кнопка «Отложить напоминание» 44px и меню «+1 час / +3 часа / До утра (09:00) / Сбросить отложенное» через taskSnoozeKey (ключ task:<id>:<date>:<HH:MM>), тихие часы в базе и notice (с датой при переносе), честные guard'ы выключенного мастера/задачи-напоминаний и режима тренера на native, квота без синка, пересинк, клавиатура/Escape/клик снаружи/Android Back/возврат фокуса; срок и время задачи не меняются.
- Архив дневника инъекций: overflow >365 атомарно уходит в he_injection_diary_archive (снимок обоих ключей, архив первым, read-back, откат при квоте, dedupe, ASC), replace архивирует overflow, clear очищает live+архив; UI — меню «Архив», панель со счётчиком/списком/пустым состоянием, Escape/Back/фокус, CSV-колонка «Архив» и архивные строки в HTML-печати, undo очистки возвращает архив.
- Архив дневника здоровья: overflow >365 в he_health_diary_archive (атомарно, dedupe, DESC), reset очищает оба ключа; UI — «Архив (N)», панель с записями/пустым состоянием, CSV-колонка и HTML-печать, очистка с откатом и undo; quick-add/импорт/экспорт/сброс в ProfileDiariesTab включают архив здоровья.
- Связность архивов: ProfileDiariesTab экспортирует/импортирует/сбрасывает и архив инъекций (импорт инъекций через replaceInjectionDiaryChecked — ASC и overflow в архив), ProfileSettingsTab «Очистить дневники» чистит he_injection_diary_archive и he_health_diary_archive.
- Проверки волны 13: точечный tsc 8 исходников exit 0; prettier 14 файлов чисто; verify:apk-design OK; полный целевой прогон — см. отчёт.


## 16. Правки по ревью волны 13 (2026-12-18)

Ревьюер волны 13: P0 нет, 2 P1 и серия P2/P3 — исправлено поверх коммита 8cd81e7d4:
- Undo с архивом: InjectionDiary и HealthDiary снимают raw обоих ключей (live+архив) до любой мутации и атомарно восстанавливают оба при undo (read-back/откат, честная ошибка); quick-add инъекций в ProfileDiariesTab откатывает и архив; импорт инъекций ставит в state сохранённый live движка (getInjectionDiary) — нет дублей после quick-add.
- Экспорт/печать/очистка: «HTML: все дневники» включает архивы сна/веса/инъекций/здоровья (diary-pdf-export, колонка «Архив», учёт в totals) и обрабатывает failed-печать; HealthDiary downloadText возвращает исход, TXT/CSV/план честно показывают ошибку; CSV здоровья через buildCsv (BOM/CRLF/формулы), HTML-печать экранирует score/severity; в печати инъекций итоги «живых/в архиве/всего»; очистка дневников (Settings, ProfileDiariesTab, HealthDiary) чистит legacy he_symptom_diary, флаги миграции и черновики; фокус/scrollIntoView панели архива инъекций и возврат фокуса на «••• Ещё», aria-expanded через DiaryHeaderAction.expanded (без DOM-хака).
- Движки: health возвращает сохранённый live-срез из save/migration, нормализует raw >365 на чтении, одна запись на дату live+архив (архивная запись даты удаляется при добавлении/обновлении), безопасные чтения флагов, локальный cutoff симптомов; id-less инъекции различаются по зоне/стороне/объёму/игле/технике/заметкам.
- Планировщик: «Сбросить отложенное» работает без guard'ов выключенных уведомлений (и для выполненных задач), установка по-прежнему под guard'ами; меню snooze при клавиатурном открытии фокусирует первый пункт, Tab закрывает; DiaryHeader меню закрывается Android Back (LIFO над окном дневника); тесты quiet/fallback.
- Проверки волны 14: точечный tsc 10 исходников exit 0; prettier 21 файл чисто; verify:apk-design OK; полный целевой прогон — см. отчёт.


## 17. Волна 15 (2026-12-18)

Реализовано поверх коммита a9ac9b705:
- Архив дневника АД (BP_DIARY_CAP=1000): he_bp_diary_archive — атомарная запись (снимок обоих ключей, архив первым, read-back, откат при квоте, dedupe, DESC), нормализация raw >1000 на чтении, clear чистит оба; UI — пункт «Архив» (aria-expanded), панель со счётчиком/списком/пустым состоянием, фокус/scrollIntoView и возврат фокуса, Escape/Android Back закрывают только панель, CSV-колонка «Архив», архивные строки в HTML-печати, очистка с undo обоих ключей.
- Архив дневника кардио (CARDIO_LOG_CAP=500): he_cardio_sessions_archive — та же атомарная схема и нормализация; UI — «Архив», панель, CSV/HTML с архивом, очистка/undo обоих ключей.
- Snooze-UI канала тренера: coachTaskReminderKey в coach-week.engine (единый ключ с planCoachReminders), в деталях выбранного дня CoachWeekView — кнопка/меню отложки для сегодняшних задач со временем через coachSnoozeKey, тихие часы в базе и notice, guard'ы мастера/выключенных напоминаний тренера, квота, пересинк, клавиатура/Escape/снаружи/Android Back/фокус; данные задачи не меняются.
- Связность (lead): ProfileDiariesTab экспортирует/импортирует/сбрасывает архивы АД и кардио (импорт АД/кардио пишет архив до живого и идёт через движки commitBpEntriesChecked/replaceCardioLogChecked; quick-add кардио через replaceCardioLogChecked), diary-pdf-export включает архивы АД/кардио с колонкой «Архив» и учётом в totals, ProfileSettingsTab «Очистить дневники» чистит оба архива.
- Проверки волны 15: точечный tsc 10 исходников exit 0; verify:apk-design OK; профильные/движковые наборы и полный целевой прогон — см. отчёт.


## 18. Волна 16 (2026-12-18)

Реализовано поверх коммита d21233d24:
- Акцентные токены (тема-готовность): raw green-акценты в ProfileDiariesTab и diaries/** (Sleep/BP/Health/Cardio/Injection/Weight + графики веса и design.ts) переведены на colors.primary/withAlpha(colors.primary,…)/var(--profile-accent, #34d399); diary-page-styles поддерживает var-акцент; печатные standalone-HTML оставлены с контрастными цветами документа; coach UI (ProfileCoachTab/CoachWeekView/CoachReportSheet/CoachAssignmentsCard/CoachDeviceInviteCard/CoachLockSettingsCard) — ACCENT = colors.primary, cyan-градиенты/подложки через withAlpha.
- HealthDiary: TXT-отчёт и план дополнены секцией «Архив (записи старше лимита 365)» с датой/показателями/заметкой (анализ/план по-прежнему по live, подписано).
- Гигиена snooze: ProfilePlannerTab очищает устаревшие ключи task/coach при удалении, смене даты/времени/reminder, переименовании и «сделано»; ProfileNotesTab очищает note-ключи при смене срока, корзине, purge, restore; при внешней коллизии id новой заметки медиа пересохраняются под финальный noteId.
- CardioDiaryPanel (панель тренировки): undo переведён на raw-снимок live+архива с read-back/откатом и событием CARDIO_LOG_EVENT.
- CoachReportSheet: навигация ←/→ для периодов 30д/90д (сдвиг якоря на 30/90 дней, 7д без изменений), подписи/aria/44px.
- Проверки волны 16: точечный tsc 30 исходников exit 0; prettier 35 файлов чисто; verify:apk-design OK; полный целевой прогон — см. отчёт.


## 19. Правки по ревью волны 16 (2026-12-18)

Ревьюер волны 16: P0 нет, 1 P1 и серия P2/P3 — исправлено:
- Заметки: при коллизии id новой заметки (rebase переименовал) commitSave возвращает фактический id сохранённой заметки — cleanupNoteMedia/keepAfterSave больше не удаляют вложения чужой заметки; duplicateNote перепривязывает медиа к фактическому id копии; сброс snooze заметки работает без guard'ов выключенных уведомлений; очистка snooze при внешнем refresh (focus/storage/visibility) и импорте заметок/задач; очистка устаревших task/coach-ключей при смене даты/времени/reminder/переименовании/«сделано».
- Тренер: CoachReportSheet — якорь периода через offset от today (clamp ≤0, «вперёд» не уходит в будущее, disabled на текущем окне, синхронизация с полуночью); навигация 30/90 сохранена.
- CardioDiaryPanel: добавление/удаление через checked-функции движка, undo-снимок только после успешной записи, при квоте — ошибка без ложного «записано»/удаления, undo восстанавливает live+архив и шлёт CARDIO_LOG_EVENT с откатом при сбое.
- Дневники: остатки raw green в WeightDiary (шелл, DiaryHeader accent, быстрый ввод) и diary-modals (focus-ring/overlay) переведены на profile accent var; HealthDiary — архив в TXT ставится до дисклеймера с пометкой «в расчёт и план не входят», архив перечитывается при экспорте/открытии панели, мини-график использует withAlpha (валидно для var()).
- Тесты: время-зависимый тест notifications.test.ts переведён на futureDate(2) вместо жёсткой даты «сегодня» (падал после 09:00); добавлены тесты коллизий id/медиа, snooze-guard'ов и очистки, границ периодов 30/90, квоты CardioDiaryPanel, акцентов и порядка архива в TXT.
- Проверки волны 17: см. итог в отчёте (tsc по всем изменённым исходникам, prettier, verify:apk-design, целевой vitest).


## 20. Волна 18 (2026-12-18)

Реализовано поверх коммита ea0882295:
- Акцентные токены (добивка): модалки дневников (bp/cardio/health/sleep/body-measurements), diary-ui.tsx, diary-modals.tsx, WeightDiary/design.ts/WeightDiary.tsx — raw green заменены на colors.primary/withAlpha/var(--profile-accent-rgb…); painZoneColor/категории веса и кардио на colors.primary; в diary-modals/design убраны литеральные rgba(var(...), X) (кроме динамической альфы heatmap).
- Планировщик: карточка задачи — доступный диалог (role=dialog/aria-modal, перенос и trap фокуса, Escape/Android Back только карточка, возврат фокуса, scroll-lock); редактирование повторяющейся задачи — выбор области «Только это вхождение» / «Вся серия» (radiogroup, 44px, клавиатура): occurrence снимает repeat и отцепляет spawnedFrom, не трогая соседей; series обновляет связанные вхождения серии, сохраняя их даты/статус/порядок/теги; движок — CoachTaskEditScope и helper связанных вхождений.
- Глобальный поиск профиля: индексируются архивы всех 6 дневников (he_sleep/weight/injection/health/bp/cardio archive) с честной подписью «Архив: …» и бейджем «Архив», дедуп live/archive, лимит 200 на источник, устойчивость к битому JSON; акценты оверлея на colors.primary/withAlpha.
- Тесты: diary-accent-sweep, profile-planner-detail-dialog, coach-planner-edit-scope, profile-search-archives + правки profile-planner-tab (канонический снимок соседей) и др.
- Проверки волны 18: точечный tsc 13 исходников exit 0; prettier чисто; verify:apk-design OK; профильные наборы и полный целевой прогон — см. итог в отчёте.


## 21. Волна 19 (2026-12-19)

Реализовано в рабочем дереве (не закоммичено; база — коммит 41d9635a6, последующие чужие коммиты волну не затрагивают):
- Доступность токенов (WCAG 2.2 AA, навык opencode-design-token-accessibility): в ui.tsx colors.textMuted 0.55→0.68 (8.42:1 на bgSolid #1c1c20), colors.textSubtle 0.35→0.52 (5.47:1; было 3.22:1). Токены записаны как var(--pf-text-muted/subtle, rgba(...)): глобальное правило GRAY-TEXT→WHITE (styles.css) красит inline `color: rgba(255,255,255,0.x)` в #fff !important, var-форма его не матчит — иерархия text > textMuted > textSubtle реально видна в тёмной теме. withAlpha(var(--pf-…, rgba(...)), hex) разворачивает фолбэк в валидный rgba (иначе `${var}10` ломал background/border/shadow в StatCard SleepDiary, LiveBadge BP и DiaryCard). Литералы ui.tsx: Field hint 0.45→colors.textSubtle, пустое значение PopupValueEditor 0.3→colors.textSubtle; заголовок группы в ProfileSearchOverlay → colors.textSubtle.
- WeightDiary/design.ts: ACCENT_INK = var(--accent-contrast, #04222a) для btnPrimary/btnGradient/segBtn(active) вместо белого #fff (1.92:1 на акценте). В styles-native.css light-тема APK получила --accent-rgb: 58, 115, 0 и --accent-2-rgb: 0, 107, 69 (раньше второй стоп градиента оставался лаймовым 201,247,58 → белый на нём 1.94:1); ink #ffffff даёт 5.78:1 на первом стопе, 6.59:1 на --accent-2 и ≥4.5:1 на композите полупрозрачного стопа. Все 20 color-ink на accent-градиентах в styles-native.css переведены с жёсткого #0a1a08 на var(--accent-contrast, #0a1a08) (актив. BoolChip/ReportsTab/kit/plan/risk/support и т.д. — в light-теме белые, в mint/sky/violet/amber свои), плюс .train-library .lib-seg active (#06130d → var). PopupValueEditor «Сохранить» (ui.tsx) — color var(--accent-contrast, #000). segBtnGlass — мёртвый экспорт, задокументирован.
- contrastForHex (ui/native/appearance.ts, системный акцент APK): вместо линейного порога 0.55 — WCAG 2.2 относительная яркость и сравнение контраста: фирменные #0b1526/#f4f7ff при ≥4.5:1, иначе строгий #000/#fff (например #e53935 → #000 4.96:1, #ff5722 → #0b1526 5.7:1); существующие ожидания #c9f73a→#0b1526 и #0b1526→#f4f7ff сохранены.
- Тап-норма 44px: health-diary-modal кнопка удаления симптома 40→44px; в styles-native.css подняты до 44px перебивавшие inline min-height: 40px !important правила .profile-boolchip (вынесен из группы kit-*), .profile-jump-link (38→44), .profile-reports-tab, .pf-undo, .pf-inj-add, .pf-wm-clear. Все range-слайдеры профиля получили реальный 44px-хитбокс с отдельным визуальным треком и видимым фокус-кольцом на обёртке .pf-range-hit (styles.css :focus-within 2px accent; opacity:0 input скрывал outline): SliderInput 32→44; PopupValueEditor, HealthDiary VAS боли, WeightDiary сравнение до/после — прозрачный input 44px поверх трека/бегунка; бегунок ходит по инсету (не выходит за края). Scanner-находки: weekday-кнопки повтора в планировщике minWidth 34→44, кнопки перемещения вложений заметок minWidth 32→44.
- Сканер scripts/check-apk-markers.mjs: range-слайдеры больше НЕ исключаются (6px range флагуется, 44px проходит); чекбоксы/радио — с пробелами и JSX-выражением; сканер работает по stripCommentsAndMarkStrings (строки/шаблоны/блочные и строчные комментарии не дают ложных срабатываний и не глотают файл, включая `image/*` в строке, regex-литерал с кавычкой внутри `${}` и незакрытый `{/*`); лексер понимает regex-литералы (включая `[...]` и экранирование), иначе `x.replace(/"/g, '""')` в SleepDiary рассинхронизировал остаток файла; добавлена проверка minWidth <44; CSS-гейт: селекторы .profile-*/.pf-* в styles-native.css/styles.css не могут задавать min-height/min-width <44px (самопроверки на все случаи).
- Планировщик: подложка/карточка задачи учитывают и верхний, и нижний safe-area (PLANNER_SAFE_TOP/PLANNER_SAFE_BOTTOM: --app-safe-top/env/--tg-safe-top и env/--tg-safe-bottom + --planner-safe-bottom-min), maxHeight вычитает оба inset (100vh→100dvh), padding низа = max inset + 12px. Для APK, где WebView часто отдаёт env(bottom)=0, styles-native.css задаёт --planner-safe-bottom-min: 28px на [data-planner="detail-backdrop"] (как .pf-pve-sheet); web/TG минимум 8px.
- Новый тест profile-token-contrast.test.ts: WCAG-математика (sRGB-композит альфы, var()-фолбэки) для токенов, семантических цветов, primary, кнопочных ink-пар; ACCENT_INK/светлая тема APK читаются из styles-native.css (включая --accent-rgb, --accent-2/--accent-2-rgb и оба стопа градиента над тёмной подложкой); тёмные акценты (base/mint/sky/violet/amber) читаются из CSS-блоков, а не хардкодятся; var-токены и обход GRAY-TEXT→WHITE; withAlpha(var) → валидный rgba; contrastForHex на 18 тонах (≥4.5:1); .pf-range-hit:focus-within, 44px-хитбоксы (4 шт.) и инсет-ход бегунка, ink-правила CSS (#0a1a08/#06130d → var); скан ui.tsx на литералы 0.45/0.3 и PVE save var-ink.
- Тесты планировщика/поиска: сброс области правки при смене/дублировании задачи, focus trap из корня диалога, возврат фокуса после Save/Duplicate, quota-ошибка внутри диалога (save и подзадача), нижний safe-area и maxHeight, битый live-JSON и дедуп при архивном поиске.
- Проверки волны 19: точечный tsc 14 файлов (10 изменённых исходников + профильный dependency + 3 теста) exit 0; prettier чисто; verify:apk-design OK (гейты 44px: исходники профиля, CSS, minWidth); целевые наборы 8/121, 13/193, 12/181, 16/291 тестов passed; финальные проверки после правок ревью — см. итог в отчёте.


## 22. Волна 20 (2026-12-19): планировщик до топ-уровня

Исследование (webfetch 2026-12-19, официальные страницы): TickTick (NLP/голос, мульти-напоминания, календарь год/месяц/неделя/agenda, матрица, фильтры/теги/шорткаты), Todoist (Quick Add, повторяющиеся сроки, Сегодня/Предстоящее, фильтры/метки/секции, прогресс/архив), Things 3 (Today/This Evening, Upcoming, чек-листы, естественный ввод дат/времени, Quick Find, прогресс), Apple Reminders (умные списки/теги/подзадачи/секции/шаблоны), Google Tasks (даты в календаре, повтор daily/weekly/monthly/yearly, списки/подзадачи). Источники и сверка — `docs/PROFILE-PLANNERS-RESEARCH-2026-12.md` §5; §4 помечен актуальным статусом.

Реализовано в рабочем дереве поверх HEAD (на момент проверки b643aaaf0; чужие коммиты файлы волны 20 не затрагивают; не закоммичено):
- Движок (`coach-planner.engine.ts`): NLP-фиксы — «в 2 ночи» 02:00, «11 ночи» 23:00, «12 ночи» 00:00; дроби/единицы не перехватываются датой; годы только 2- или 4-значные (1900..2100), включая «25 декабря 26» (2026), отказ для 5+ цифр и пунктуацию после года (без бэктрекинга); `//` заметка только по границе токена (URL не режется); одиночный `!` — не приоритет; «через N недель/месяц», «каждые N недель» → custom 7N дней. Повторы: якоря `repeatAnchorDay/repeatAnchorMonth` (Jan 31 → Feb 28 → Mar 31 → Apr 30, 29 фев в високосные возвращается), сбрасываются при явной смене даты; `completeCoachTask`/`skipCoachRepeat` для просроченных догоняют сетку от исходной даты до первого вхождения строго > today (опция `today`; fixed-step — арифметически, weekly/monthly/yearly — цикл с guard; weekly не сдвигает фазу, monthly/yearly не пропускают будущее вхождение, в прошлое не спавнят); spawn-ребёнок получает `spawnedFor` (целевая дата; чистится при move/skip/detach/duplicate), uncheck-очистка удаляет нетронутых детей/внуков по цепочке `spawnedFrom` (включая catch-up после просрочки), сохраняя moved/modified (сравнение всех мутабельных полей, legacy-фолбэк без `spawnedFor`); spawn идемпотентен по `spawnedFrom` (чужая задача с тем же названием не блокирует). Область правки: «Только это вхождение» с новым non-none повтором отцепляет и создаёт отдельную серию; «Вся серия» пробрасывает теги (даты/статус/порядок — на вхождении). Новые `removeCoachTaskWithScope(store,id,'occurrence'|'series')` (occurrence переподвешивает детей к родителю, series удаляет серию) и `writeCoachFiltersChecked` (false при квоте/рассинхроне чтения).
- Agenda (`coach-agenda.engine.ts`): `writeAgendaSourcesChecked` / `writeAgendaTimeOverrideChecked` — `ok=false` при отсутствии writer'а/квоте/read-back расхождении/пустом id события (возврат прежнего выбора/карты), невалидное непустое время не сбрасывает существующую поправку.
- UI (`ProfilePlannerTab.tsx`): все действия карточки (pin/подзадачи/переходы/save/skip/duplicate) показывают quota-ошибку внутри диалога; удаление серии — выбор «Это вхождение»/«Вся серия» (44px, Escape/Back/таймер) с безопасным undo (снимок проверяет конфликт id/лимит, хранит fingerprint ребёнка и восстанавливает `spawnedFrom` только у неизменившихся детей, moved/pin/отцепленный `repeat:'none'` не привязывает, quota/лимит сохраняют снимок); подсказка о смене повтора в области вхождения; импорт не залипает (0 к добавлению → честное предупреждение и закрытие, quota оставляет рабочую кнопку); удаление сохранённого фильтра — 2 шага с Escape/Back; `goMonth` переносит выбор в видимый месяц; фокус-кольца `.pf-input`/`.pf-focus` (styles.css) и `minWidth: 44` у иконочных кнопок; возврат фокуса на выбранный день после Save/Skip и стабильный trap после Duplicate; overdue/статистика/счётчики умных списков учитывают активные фильтры, источники недели включают события недельной полосы; snooze +1д/+3д локальными календарными днями (без DST-сдвига, `addLocalDaysMs`) и «Снять напоминание» с очисткой task+coach ключей, фокус в меню при открытии мышью; глобальный поиск ограничен 200 с подсказкой «Показано N из M»; полночный таймер обновляет `today`; чип `⏰ HH:MM` для reminder/time-fallback; checked-запись фильтров/атлет-фильтра/источников/времени с откатом и ошибкой при квоте, отдельным сообщением о невалидном `ЧЧ:ММ`, и честным статусом при сбое очистки stale-snooze.
- Уведомления и виджет: `widget-sync.ts` проводит toggle задачи через `completeCoachTask` (повторения и откат нетронутого потомка как в UI), `task_add` сохраняет поддерживаемые поля и не плодит коллизии id, после успешных записей вызывается `queueDueNotificationSync`, чистятся task/coach snooze-ключи; при квоте (`writeCoachPlannerChecked`) счётчики не растут, snooze не чистится, sync не вызывается, а элемент очереди остаётся в retry-буфере (`he_widget_set_retry_v1`, общий с `set_add`; `tasksPending`, `retryWriteFailed`, `snoozeClearFailed` в результате); новый toggle того же id вытесняет старый retry (последнее намерение пользователя побеждает), `task_add`+`task` одного id сохраняют порядок, невалидный `ts` не зацикливает retry. `readNotifySnooze` без записи в localStorage (фильтрация в памяти), показывает quiet-deferred snooze, пока эффективное время после тихих часов в будущем; quiet-aware чистка применяется и при мутациях snooze (set/clear/stale), поэтому отложенный snooze не теряется.
- Экспорт/импорт (`planner-export.ts`): `CATEGORIES` ↔ теги (RFC-экранирование/фолдинг, приоритет X-BBH-TAGS для своих файлов, fallback CATEGORIES), обратимые UID `planner-<safe>-~<encodeURIComponent(id)>@…` (старые/внешние UID принимаются), `STATUS:CANCELLED` пропускается в skipped, `DTEND/DURATION/VALARM` безопасно принимаются; лимиты модели (нет COUNT/UNTIL/TZID/LOCATION) задокументированы.
- Тесты: новые `coach-planner-wave20.test.ts` (46), `profile-planner-honesty.test.tsx`, `planner-export-wave20.test.ts` (12), `widget-sync-tasks.test.ts` (15) + обновления engine/agenda/UI/snooze/week/export/notifications/planner-controls; quota-кейсы — в `coach-agenda.engine.test.ts` и `profile-planner-honesty.test.tsx`.
- Проверки волны 20 (lead): точечный tsc 13 файлов (7 исходников + vite-env.d.ts + 5 тестов) exit 0; prettier чисто; verify:apk-design OK; полный целевой прогон 27 файлов / 803 теста passed; ревью/верификация — см. итог в отчёте.


## 23. Волна 21 (2026-12-19): тайм-блокинг задач, честные лимиты напоминаний, ICS-длительность

Реализовано в рабочем дереве поверх коммита d7c94bced (не закоммичено):
- Движок (`coach-planner.engine.ts`): `CoachTask.durationMin?: number` — длительность тайм-блока 5..720 мин (строго конечное целое, только при валидном `time`); константы `COACH_TASK_DURATION_MIN/MAX/STEP` (5/720/5), `normalizeCoachTaskDuration`; нормализация в `addCoachTask`/`parseCoachPlanner` (round-trip JSON), `updateCoachTask` (`durationMin: число` задаёт, `null`/0/вне диапазона/нецелое снимает, `undefined` сохраняет; смена времени сохраняет длительность, очистка времени снимает; совместный патч time+duration); `completeCoachTask` (spawn) копирует, `skipCoachRepeat`/`duplicateCoachTask`/`restoreCoachTask` сохраняют (restore нормализует `time`/`durationMin`, не пропуская сырой duration без времени/вне диапазона), `updateCoachTaskWithScope` серия пробрасывает длительность, вхождение меняет только себя; untouched-сравнение uncheck учитывает длительность; `sortCoachTasks` не изменён.
- UI (`ProfilePlannerTab.tsx`): в карточке задачи блок «Длительность» — пресеты «Нет»/15/30/45/60/90/120 мин и поле «Своя длительность, мин» (5..720, шаг 5, 44px, `pf-input`, aria-pressed), без времени блокировка и подсказка «Сначала укажите время», превью `HH:MM–HH:MM` (через полночь «+1д»), inline-подсказка при невалидном вводе без зажима, очистка времени сбрасывает длительность; чип строки показывает диапазон (`⏰ 09:15 · 18:00–19:00` при явном напоминании в другое время), `aria-label`/`title` включают диапазон и «длительность N мин», перенос на узких экранах; `taskTimeRange`/`TaskTimeRange`; сохранение через `patchFromDraft` (серия/вхождение по области правки).
- Напоминания (`notifications.ts`, `coach-week.engine.ts`, `RemindersCard.tsx`): `planDueNotificationsInfo` / `planCoachRemindersInfo` → `{ planned/items, total, truncated }`; `SyncDueResult.dueTruncated?` и `CoachSyncSummary.truncated?` (только когда >0), ранние ветки сохраняют метаданные; лимит нормализован (NaN/∞→60, дроби trunc, 0/отрицательные→0, cap 200); тренерский канал собирает всех кандидатов (`collectCoachReminderCandidates`), затем quiet/snooze/now-фильтр и срез 20 — уже прошедшие сегодня не съедают слоты; в `RemindersCard` честное предупреждение с русскими формами кратности («ещё N напоминаний не поместились в лимит — в план вошли ближайшие», «Тренер: в плане X из Y…»), для web/TG копия уточняет, что фоновые напоминания не ставятся (только пока приложение открыто), без изменения статусов без обрезки.
- Экспорт/импорт (`planner-export.ts`): тайм-блок экспортируется `DURATION:PT{durationMin}M` (валидные 5..720, иначе прежние `PT30M`, all-day без изменений); импорт RFC 5545 `DURATION` (`PT45M`/`PT1H30M`/`P0DT2H`/`PT300S`; значения <5 или >720 отбрасываются) и `DTEND−DTSTART` (floating/`Z`/`±HHMM`/`TZID`, приоритет DURATION, фолбэк DTEND, только целые минуты 5..720; all-day игнорирует; смешанные floating/absolute пары считаются по одной базе — floating через локальное время устройства, без молчаливой ошибки длительности); fingerprint учитывает эффективную длительность (отсутствие ≡ 30 для идемпотентного ре-импорта, разные длительности не сливаются).
- Тесты: новые `coach-planner-wave21.test.ts` (32), `profile-planner-duration.test.tsx` (19), `planner-export-wave21.test.ts` (14) + дополнения `notifications.test.ts` (85), `coach-week.test.ts` (25), `profile-notifications-settings.test.tsx` (30).
- Проверки волны 21 (lead): точечный tsc 10 файлов (6 исходников + vite-env.d.ts + 3 теста) exit 0; prettier чисто; verify:apk-design OK; полный целевой прогон 31 файл / 915 тестов passed; ревью/верификация — см. итог в отчёте.
- Отложено: отображение `tasksPending/retryWriteFailed/snoozeClearFailed` в `WidgetsSetupCard.tsx` — файл содержит незакоммиченные правки другой сессии (не трогали); drag-and-drop, несколько напоминаний, пользовательские списки/проекты, web push, `COUNT/UNTIL/TZID/VTODO` ICS.
