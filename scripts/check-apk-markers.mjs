// check-apk-markers.mjs — быстрый guard APK-оформления (без vitest).
// Ловит молчаливые откаты в shared-worktree (чужой checkout/revert):
// HeroImg-использования, CSS-изоляция, монтаж native-узлов, манифест.
// Запуск: `npm run verify:apk-design`. Падает (exit 1) со списком проблем.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, '..');
const fails = [];

function mustContain(file, needle, label) {
  const p = join(root, file);
  if (!existsSync(p)) {
    fails.push(`MISS file ${file} (${label})`);
    return;
  }
  const text = readFileSync(p, 'utf-8');
  if (text.includes(needle)) return;
  // Prettier 3 нормализует кавычки в CSS к одинарным: `[data-cardio="x"]`
  // остаётся тем же селектором. Без второго варианта гейт падал на
  // форматировании, а не на пропавшем стиле.
  const alt = needle.includes('"') ? needle.replaceAll('"', "'") : needle.replaceAll("'", '"');
  if (text.includes(alt)) return;
  fails.push(`MISS ${label} in ${file}`);
}

function mustExist(file, label) {
  if (!existsSync(join(root, file))) fails.push(`MISS file ${file} (${label})`);
}

/** Обратный гейт: маркер/старая конструкция не должна вернуться. */
function mustNotContain(file, needle, label) {
  const p = join(root, file);
  if (!existsSync(p)) {
    fails.push(`MISS file ${file} (${label})`);
    return;
  }
  const text = readFileSync(p, 'utf-8');
  if (text.includes(needle)) fails.push(`UNEXPECTED ${label} in ${file}`);
}

// 1. HeroImg в 10 точках (импорт + использование).
const heroSites = [
  'src/App.tsx',
  'src/ui/screens/DashboardScreen.tsx',
  'src/ui/screens/DashboardScreen.native.tsx',
  'src/ui/screens/TrainingScreen.tsx',
  'src/ui/screens/RiskScreen.tsx',
  'src/ui/screens/ArticlesScreen.tsx',
  'src/ui/screens/ProfileScreen_v2/ProfileHero.tsx',
  'src/ui/screens/PharmaScreen_parts/index.tsx',
  'src/ui/screens/NutritionScreen.tsx',
  'src/ui/screens/LabsScreen.tsx',
];
for (const f of heroSites) mustContain(f, '<HeroImg', `HeroImg usage ${f}`);

// 2. WebP-дериваты рядом с исходниками.
for (const w of [
  'hero-main.webp',
  'training-hero.webp',
  'pharma-hero.webp',
  'risk-hero.webp',
  'articles-hero.webp',
  'profile-hero.webp',
  'nutrition-hero.webp',
  'lab-hero.webp',
  'bg-profile.webp',
])
  mustExist(`public/${w}`, `webp ${w}`);

// 3. CSS-изоляция: каждый селектор native-слоёв — только html.app-native.
for (const name of ['src/styles-native.css', 'src/styles-native-pro.css', 'src/styles-native-labs.css']) {
  const p = join(root, name);
  if (!existsSync(p)) {
    fails.push(`MISS file ${name}`);
    continue;
  }
  for (const rawLine of readFileSync(p, 'utf-8').split('\n')) {
    const line = rawLine.trim();
    if (!line || line.startsWith('/*') || line.startsWith('*') || line.startsWith('//')) continue;
    if (!line.endsWith('{')) continue;
    const sel = line.slice(0, -1).trim();
    if (!sel || sel.startsWith('@') || sel.startsWith('from') || sel.startsWith('to')) continue;
    for (const part of sel
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)) {
      if (!part.startsWith('html.app-native') && !part.startsWith('@')) {
        fails.push(`UNSCOPED ${part} in ${name}`);
      }
    }
  }
}

// 4. var-изация: hex только в определениях переменных.
{
  const css = readFileSync(join(root, 'src/styles-native.css'), 'utf-8');
  for (const l of css.split('\n')) {
    if (/#c9f73a|#00e68a/i.test(l) && !l.trimStart().startsWith('--accent')) {
      fails.push(`RAWHEX ${l.trim().slice(0, 80)}`);
    }
  }
}

// 5. Монтаж native-узлов в App/main.
mustContain('src/App.tsx', 'data-tab={item.id}', 'nav data-tab');
mustContain('src/App.tsx', 'data-badge={navBadges[item.id]', 'nav data-badge');
mustContain('src/App.tsx', '<NativeFab', 'FAB mount');
mustContain('src/App.tsx', '<NativeOfflinePill', 'offline pill mount');
mustContain('src/main.tsx', "import('./styles-native.css')", 'CSS split');
mustContain('src/main.tsx', 'initApkAppearance()', 'appearance boot');

// 6. Манифест и нативные ресурсы.
mustContain('android/app/src/main/AndroidManifest.xml', '.WaterTileService', 'QS tile');
mustContain('android/app/src/main/AndroidManifest.xml', 'android.app.shortcuts', 'shortcuts');
mustContain('android/app/src/main/AndroidManifest.xml', 'backup_rules', 'backup rules');
mustContain('android/app/src/main/AndroidManifest.xml', 'enableOnBackInvokedCallback', 'predictive back');
mustContain('android/app/src/main/AndroidManifest.xml', 'localeConfig', 'locales');
mustContain(
  'android/app/src/main/java/com/healthengine/app/MainActivity.java',
  'DynamicColorPlugin.class',
  'dynamic-color register',
);
mustContain(
  'android/app/src/main/java/com/healthengine/app/MainActivity.java',
  'ensureNotificationChannels',
  'notif channels',
);
for (const f of [
  'android/app/src/main/res/drawable/ic_stat_icon_default.xml',
  'android/app/src/main/res/drawable/ic_launcher_monochrome.xml',
  'android/app/src/main/res/xml/shortcuts.xml',
  'android/app/src/main/res/xml/backup_rules.xml',
  'android/app/src/main/res/xml/data_extraction_rules.xml',
  'android/app/src/main/res/xml/locales_config.xml',
])
  mustExist(f, 'native res');

// 6b. Виджет «Проведение тренировки»: 48dp на тап-таргетах (＋ строки и две
// нижние кнопки). Список упражнений скроллится через RemoteViewsService, поэтому
// «＋» живёт в item-layout, а не в пяти фиксированных строках: гейт проверяет
// item и саму проводку ListView/сервиса, иначе тихий откат к обрезке проходит.
// Элемент ищется по android:id и режется первым `/>`; высота берётся из minHeight
// или layout_height (wrap_content цель не задаёт — в виджете это и был тихий откат).
const WIDGET_WORKOUT = 'android/app/src/main/res/layout/widget_workout.xml';
const WIDGET_WORKOUT_ITEM = 'android/app/src/main/res/layout/widget_workout_item.xml';
function mustTapTarget(file, id, label) {
  const p = join(root, file);
  if (!existsSync(p)) {
    fails.push(`MISS file ${file} (${label})`);
    return;
  }
  const text = readFileSync(p, 'utf-8');
  const idAt = text.indexOf(`android:id="@+id/${id}"`);
  if (idAt < 0) {
    fails.push(`MISS tap target >= 48dp ${id} in ${file} (${label})`);
    return;
  }
  const endAt = text.indexOf('/>', idAt);
  const block = text.slice(idAt, endAt < 0 ? text.length : endAt);
  const sizes = [/android:minHeight="(\d+)dp"/.exec(block), /android:layout_height="(\d+)dp"/.exec(block)]
    .filter(Boolean)
    .map((m) => Number(m[1]));
  if (!sizes.some((n) => n >= 48)) {
    fails.push(`MISS tap target >= 48dp ${id} in ${file} (${label})`);
  }
}
for (const [id, label] of [
  ['w_wo_action', 'виджет: «Начать»'],
  ['w_wo_open', 'виджет: «Открыть»'],
])
  mustTapTarget(WIDGET_WORKOUT, id, label);
mustTapTarget(WIDGET_WORKOUT_ITEM, 'w_wo_item_add', 'виджет: ＋ подход (строка списка)');

// 6c. Список упражнений виджета «Проведение» — настоящий ListView + Service.
// Пять строк w_wo_row1..5 молча обрезали день; гейт не должен пропустить
// возврат к фиксированным строкам.
mustContain(WIDGET_WORKOUT, '@+id/w_wo_list', 'виджет: список упражнений');
mustContain(WIDGET_WORKOUT, '<ListView', 'виджет: ListView упражнений');
mustContain(WIDGET_WORKOUT, '@+id/w_wo_empty', 'виджет: пустое состояние списка');
mustNotContain(WIDGET_WORKOUT, 'w_wo_row1', 'виджет: фиксированные строки удалены');
mustContain(
  'android/app/src/main/java/com/healthengine/app/widgets/WorkoutWidgetProvider.java',
  'setRemoteAdapter(R.id.w_wo_list',
  'виджет: RemoteViewsService-адаптер',
);
mustContain(
  'android/app/src/main/AndroidManifest.xml',
  '.widgets.WorkoutItemsWidgetService',
  'виджет: сервис списка в манифесте',
);
mustContain(
  'android/app/src/main/AndroidManifest.xml',
  'android.permission.BIND_REMOTEVIEWS',
  'виджет: разрешение RemoteViewsService',
);

// 6d. Тренировочные системные поверхности v2: адаптивные layout'ы с Chronometer,
// live-уведомление (ProgressStyle/promoted + fallback), QS-плитка, действия,
// отсутствие секундных AlarmManager-тиков у таймера и разрешение Android 16.
for (const f of [
  'android/app/src/main/res/layout/widget_workout_compact.xml',
  'android/app/src/main/res/layout/widget_workout_medium.xml',
  'android/app/src/main/res/layout/widget_workout_strip.xml',
]) {
  mustExist(f, 'адаптивный виджет тренировки');
  mustContain(f, '<Chronometer', 'адаптивный виджет: системный Chronometer');
}
for (const id of ['w_wo_rest_chrono', 'w_wo_rest_minus', 'w_wo_rest_plus', 'w_wo_rest_skip', 'w_wo_undo']) {
  mustContain(WIDGET_WORKOUT, `@+id/${id}`, `виджет v2: ${id}`);
}
for (const [id, label] of [
  ['w_wo_rest_minus', 'виджет: −15 отдыха'],
  ['w_wo_rest_plus', 'виджет: +15 отдыха'],
  ['w_wo_rest_skip', 'виджет: пропуск отдыха'],
  ['w_wo_undo', 'виджет: отмена подхода'],
])
  mustTapTarget(WIDGET_WORKOUT, id, label);
mustTapTarget(WIDGET_WORKOUT_ITEM, 'w_wo_item_edit', 'виджет: редактор подхода (строка списка)');
const LIVE_NOTIF = 'android/app/src/main/java/com/healthengine/app/widgets/WorkoutLiveNotification.java';
mustContain(LIVE_NOTIF, 'ProgressStyle', 'live-уведомление: ProgressStyle API 36');
mustContain(LIVE_NOTIF, 'setUsesChronometer', 'live-уведомление: Chronometer fallback');
mustContain(LIVE_NOTIF, 'requestPromotedOngoing', 'live-уведомление: promoted ongoing');
mustNotContain(LIVE_NOTIF, 'setCustomContentView', 'live-уведомление: без custom RemoteViews');
mustContain(
  'android/app/src/main/AndroidManifest.xml',
  'android.permission.POST_PROMOTED_NOTIFICATIONS',
  'манифест: POST_PROMOTED_NOTIFICATIONS',
);
mustContain('android/app/src/main/AndroidManifest.xml', '.WorkoutTileService', 'манифест: QS-плитка тренировки');
mustContain(
  'android/app/src/main/AndroidManifest.xml',
  '.widgets.WorkoutActionReceiver',
  'манифест: действия тренировки',
);
mustExist('android/app/src/main/java/com/healthengine/app/WorkoutTileService.java', 'QS-плитка тренировки');
mustExist('android/app/src/main/java/com/healthengine/app/widgets/WorkoutActions.java', 'нативные действия тренировки');
mustNotContain(
  'android/app/src/main/AndroidManifest.xml',
  'TIMER_TICK',
  'таймер отдыха: без секундных AlarmManager-тиков',
);
mustContain(
  'android/app/src/main/java/com/healthengine/app/widgets/TimerWidgetProvider.java',
  'Chronometer',
  'таймер отдыха: системный Chronometer',
);
// 6e. Отдых-секундомер (countUp): JS-мост и нативные поверхности показывают
// системный Chronometer вверх, без кнопок ±15 и с действием «Стоп».
const WORKOUT_SNAPSHOT = 'android/app/src/main/java/com/healthengine/app/widgets/WorkoutSnapshot.java';
const WORKOUT_PROVIDER = 'android/app/src/main/java/com/healthengine/app/widgets/WorkoutWidgetProvider.java';
const WIDGET_BRIDGE_PLUGIN = 'android/app/src/main/java/com/healthengine/app/widgets/WidgetBridgePlugin.java';
mustContain(WORKOUT_SNAPSHOT, 'countUp', 'секундомер: RestInfo.countUp');
mustContain(WORKOUT_SNAPSHOT, 'elapsedAt(nowWall)', 'секундомер: RestInfo.elapsedAt');
mustContain(LIVE_NOTIF, 'rest.countUp', 'live-уведомление: ветка секундомера');
mustContain(LIVE_NOTIF, 'countDown = false', 'live-уведомление: секундомер считает вверх');
mustContain(LIVE_NOTIF, '"Стоп"', 'live-уведомление: действие Стоп для секундомера');
mustContain(WORKOUT_PROVIDER, 'setChronometerCountDown(chronoId, !countUp)', 'виджет: секундомер вверх');
mustContain(WORKOUT_PROVIDER, 'countUp ? "Стоп" : "Пропустить"', 'виджет: подпись Стоп для секундомера');
mustContain(WIDGET_BRIDGE_PLUGIN, 'countUpStartedAtMs', 'мост: countUpStartedAtMs в cleanWorkoutRest');

// 7. index.html: boot anti-flash + webp preload.
mustContain('index.html', 'he_apk_theme_v1', 'boot theme key');
mustContain('index.html', "html[data-boot-theme='light']", 'boot override');
mustContain('index.html', 'hero-main.webp', 'webp preload');

// 7b. Кардио-слой АПК на месте (молчаливый откат подсистемы).
// Кардио-оформление построено на классах `.train-cardio*` (не data-хуков),
// поэтому без этого гейда откат кардио-слоя проходил молча.
for (const sel of [
  '.train-cardioimport',
  '.train-cardiodiary',
  '.train-cardioparams',
  '.train-cardiopreview',
  '.train-cardiomanage',
  '.train-cardiostats',
  '.train-cardiolink',
  '.train-cardiovol',
  '.train-cardiocomps',
  '.train-cardioday',
  '.train-cardiotimer',
])
  mustContain('src/styles-native.css', `html.app-native ${sel}`, `cardio apk layer ${sel}`);
// Блоки-предупреждения кардио (мед-гейт HIIT, заблок. интенсив, ошибка моста).
for (const hook of ['hiit-block', 'week-intense-block', 'manage-program-error']) {
  mustContain('src/styles-native.css', `[data-cardio="${hook}"]`, `cardio alert hook ${hook}`);
}
// Спринт 5/P2: нативные <select> заменены попап-шитом — гейдим и хуки,
// иначе молчаливый возврат к <select> (крошечный в WebView/АПК) проходит.
for (const hook of ['select-trigger', 'select-backdrop', 'select-option', 'select-done']) {
  mustContain(
    'src/ui/screens/TrainingScreen_parts/CardioUI.tsx',
    `data-cardio="${hook}"`,
    `cardio select sheet ${hook}`,
  );
  mustContain('src/styles-native.css', `[data-cardio="${hook}"]`, `cardio select sheet css ${hook}`);
}
// …и ни одного нативного <select> в кардио-UI (кроме комментария-упоминания).
for (const f of [
  'CardioUI',
  'CardioWeekEditor',
  'CardioCatalogSection',
  'CardioCompsStep',
  'CardioHiitSection',
  'CardioRecordsSection',
]) {
  const p = `src/ui/screens/TrainingScreen_parts/${f}.tsx`;
  const native = readFileSync(p, 'utf8')
    .split(/\r?\n/)
    .filter((l) => /<select[\s>]/.test(l) && !/^\s*(\*|\/\/)/.test(l));
  if (native.length) mustContain(p, 'NO_NATIVE_SELECT', `native <select> в ${f}: ${native[0].trim().slice(0, 60)}`);
}

// 7b-2. Кардио-UI: АПК-каналы выдачи, тач-норма и app-style диалоги.
// Молчаливый откат этого блока уже случался (shared-worktree): «копировать»
// снова уходило в navigator.clipboard без фолбэка, экспорт — в <a download>,
// удаление цикла — в window.confirm. Гейдим ВСЕ кардио-файлы, не список.
const CARDIO_UI_DIR = 'src/ui/screens/TrainingScreen_parts';
const CARDIO_DIARY_UI = 'src/ui/screens/ProfileScreen_v2/diaries/CardioDiary/CardioDiary.tsx';
// Читатель контракта на стороне питания — тот же АПК-слой (тап-норма, никаких
// нативных браузерных путей), поэтому гейдим и его.
const CARDIO_NUTRITION_UI = 'src/ui/screens/NutritionScreen_parts/IndividualPlan/CardioKcalNote.tsx';
const cardioUiFiles = readdirSync(join(root, CARDIO_UI_DIR))
  .filter((f) => f.endsWith('.tsx') && /^cardio/i.test(f))
  .map((f) => `${CARDIO_UI_DIR}/${f}`)
  .concat([CARDIO_DIARY_UI, CARDIO_NUTRITION_UI]);

const CARDIO_HOSTILE = [
  [/a\.download\s*=/, '<a download> (в WebView файл не сохраняется)'],
  [/window\.open\s*\(/, 'window.open (заблокирован в WebView)'],
  [/window\.print\s*\(/, 'window.print (заблокирован в WebView)'],
  [/<select[\s>]/, 'нативный <select>'],
  [/type=\{?["']checkbox["']/, 'нативный checkbox'],
  [/navigator\.clipboard\.writeText/, 'clipboard без АПК-фолбэка (copyOrShareText)'],
  [/window\.confirm\s*\(/, 'window.confirm вместо useConfirmDialog'],
];
const isCommentLine = (l) => /^\s*(\*|\/\/|\/\*)/.test(l);
for (const f of cardioUiFiles) {
  const lines = readFileSync(join(root, f), 'utf8').split(/\r?\n/);
  for (const [re, label] of CARDIO_HOSTILE) {
    const i = lines.findIndex((l) => re.test(l) && !isCommentLine(l));
    if (i >= 0) fails.push(`HOSTILE ${label} → ${f}:${i + 1}: ${lines[i].trim().slice(0, 70)}`);
  }
  // Тач-норма 44px: minHeight 1x/2x/3x у button/input режет тап в АПК.
  const small = lines.findIndex((l, i) => {
    if (!/minHeight:\s*(1\d|2\d|3\d)\b/.test(l)) return false;
    return lines.slice(Math.max(0, i - 5), i + 1).some((w) => /<(button|input)\b/.test(w));
  });
  if (small >= 0) fails.push(`TAP<44 → ${f}:${small + 1}: ${lines[small].trim().slice(0, 70)}`);
}

// АПК-пути кардио, которые нельзя терять молча.
const CARDIO_APK_MARKERS = [
  [`${CARDIO_UI_DIR}/CardioManageStep.tsx`, 'saveTextFileApk', 'экспорт файлов через Documents+Share'],
  [`${CARDIO_UI_DIR}/CardioManageStep.tsx`, 'publishCardioKcalContract', 'контракт «кардио → питание»'],
  [`${CARDIO_UI_DIR}/CardioManageStep.tsx`, 'copyOrShareText', 'выдача текста через Share'],
  [`${CARDIO_UI_DIR}/CardioDiaryPanel.tsx`, 'saveCsvApk', 'CSV через Share'],
  [`${CARDIO_UI_DIR}/CardioDiaryPanel.tsx`, 'KcalContractCard', 'карточка «питание видит кардио»'],
  [`${CARDIO_UI_DIR}/CardioSessionTimer.tsx`, 'plannedMin', 'факт-минуты сессии'],
  [`${CARDIO_UI_DIR}/CardioSessionTimer.tsx`, 'wakeLock', 'экран не гаснет на сессии'],
  [`${CARDIO_UI_DIR}/CardioSessionTimer.tsx`, 'ffmKg', 'ккал по тощей массе'],
  [`${CARDIO_UI_DIR}/CardioConstructor.tsx`, 'assembleInput', 'единая сборка цикла'],
  [`${CARDIO_UI_DIR}/CardioConstructor.tsx`, 'printHtmlApk', 'печать через файл+Share'],
  [`${CARDIO_UI_DIR}/CardioConstructor.tsx`, 'useConfirmDialog', 'app-style подтверждение'],
  [CARDIO_DIARY_UI, 'importCardioEntries', 'импорт с дедупом'],
  [CARDIO_DIARY_UI, 'replaceCardioLog([])', 'очистка одной транзакцией'],
  [CARDIO_DIARY_UI, 'useConfirmDialog', 'app-style подтверждение'],
];
for (const [file, needle, label] of CARDIO_APK_MARKERS) mustContain(file, needle, `cardio apk ${label}`);

// 7b. Единоборства: APK-хуки боёв, 44px на тапах, никаких нативных <select>/checkbox.
const COMBAT_SRC = 'src/ui/screens/combat/';
for (const [file, hooks] of [
  ['CombatUI.tsx', ['cb-chip', 'cb-pop-trig', 'cb-pop-sheet', 'cb-pop-opt', 'cb-pop-done', 'cb-pop-ok', 'cb-switch']],
  [
    'CombatConstructor.tsx',
    [
      'cb-steps',
      'cb-pane',
      'cb-split-card',
      'cb-build',
      'cb-next',
      'cb-profile',
      'cb-empty',
      'cb-msg',
      'cb-sec-head',
      'cb-cycle-card',
    ],
  ],
  [
    'CombatPlanView.tsx',
    ['cb-plan-actions', 'cb-plan-week', 'cb-plan-weekhead', 'cb-plan-sess', 'cb-plan-ex', 'cb-plan-export'],
  ],
  ['combat-annual-card.tsx', ['cb-plan-annual', 'annual-dday', 'annual-phase']],
  ['cb-camp-intel.tsx', ['cb-camp-intel']],
  ['cb-camp-strip.tsx', ['cb-camp-strip', 'camp-week', 'cb-plan-weeks']],
  ['cb-camp-charts.tsx', ['cb-camp-charts', 'chart']],
  [
    'cb-camp-measurements.tsx',
    ['measure-weigh', 'weigh-add', 'measure-sparring', 'spar-add', 'measure-lea', 'measure-sleep', 'measure-heat'],
  ],
  [
    'cb-variants.tsx',
    ['variants', 'variant-save', 'variant-compare', 'variant-restore', 'variant-remove', 'variant-diff'],
  ],
]) {
  for (const hook of hooks) {
    mustContain(COMBAT_SRC + file, hook, `combat hook ${hook} in ${file}`);
  }
}
// Шаги конструктора: хук data-cb="step" + APK-правило 44px по нему.
// Лента шагов с 2026-09-27 — общий компонент кита (как в ББ-авто), поэтому
// хук приходит через pillAttrs, а aria-current/data-step — из training-ui.
mustContain(COMBAT_SRC + 'CombatConstructor.tsx', `'data-cb': 'step'`, 'combat step hook');
mustContain('src/styles-native.css', `[data-cb='step']`, 'combat step css hook');
// 44px на тап-таргеты (guard на регресс к 40px — было .cb-chip).
mustContain('src/styles-native.css', '.cb-chip {\n  min-height: 44px !important', 'combat cb-chip 44px');
// a11y: aria-current на шагах (в общем ките) + live-region на тосте.
mustContain(
  'src/ui/screens/TrainingScreen_parts/training-ui.tsx',
  `aria-current={isActive ? 'step' : undefined}`,
  'planner step aria-current',
);
// Живой регион тоста: атрибуты могут стоять на одной строке или быть разбиты
// Prettier'ом по строкам — важна пара, а не её форматирование.
{
  const combatSrc = readFileSync(join(root, COMBAT_SRC + 'CombatConstructor.tsx'), 'utf8');
  if (!/role="status"[\s\S]{0,80}?aria-live="polite"/.test(combatSrc)) {
    fails.push('MISS combat toast live region in src/ui/screens/combat/CombatConstructor.tsx');
  }
}
// …и ни одного нативного <select>/checkbox в боевом UI.
for (const f of [
  'CombatConstructor.tsx',
  'CombatPlanView.tsx',
  'CombatUI.tsx',
  'combat-annual-card.tsx',
  'cb-camp-intel.tsx',
  'cb-camp-strip.tsx',
  'cb-camp-charts.tsx',
  'cb-variants.tsx',
  'cb-camp-measurements.tsx',
  'cb-ready-library.tsx',
  'cb-ped-context.tsx',
  'cb-why-panel.tsx',
  'cb-ped-picker.tsx',
  'cb-advanced-controls.tsx',
  'cb-presets.tsx',
  'cb-fight-journal-card.tsx',
  'cb-fight-week.tsx',
  'cb-gym-inventory.tsx',
  'cb-plan-fact.tsx',
  'combat-readiness-card.tsx',
  'cb-top-home.tsx',
  'cb-exercise-library.tsx',
  'cb-knowledge-hub.tsx',
]) {
  const p = COMBAT_SRC + f;
  const native = readFileSync(p, 'utf8')
    .split(/\r?\n/)
    .filter((l) => (/<select[\s>]/.test(l) || /type=["']checkbox["']/.test(l)) && !/^\s*(\*|\/\/)/.test(l));
  if (native.length) mustContain(p, 'NO_NATIVE_SELECT', `нативный контрол в ${f}: ${native[0].trim().slice(0, 60)}`);
}

// 7c. Хаб «Мастер движений» (LiftMasterCard): APK-хуки, дефолт-коллапс и честный VBT.
// Без гейда молчаливый откат ломал всё: навигация вела не в те секции, а «лучший»
// замер VBT фабриковался (+0.15 м/с) и уезжал в персист/диагностику/экспорт.
const LIFT_HUB = 'src/ui/screens/TrainingScreen_parts/LiftMasterCard.tsx';
for (const hook of [
  'data-lift="safety"',
  'data-lift="red-flag"',
  'data-lift="red-block-banner"',
  'data-lift="apply-all"',
  'data-lift="nav-jump"',
  'data-lift="phase-option"',
  'data-lift="vbt-metric"',
  'data-lift="lvp-add"',
  'data-lift="lvp-clear"',
  'data-lift="import-kinovea"',
  'data-lift="parse-kinovea"',
  'data-lift="kinovea-tilt"',
  'data-lift="export-html"',
  'data-lift="export-csv"',
  'data-lift="share"',
  'data-lift="video-not-measured"',
  'data-lift="rep-overlay"',
  'data-lift="rep-series-add"',
  'data-lift="rep-series-clear"',
  'data-lift="rep-series"',
  'data-lift="capture-quality"',
  'data-lift="capture-height"',
  'data-lift="capture-dist"',
  'data-lift="angle-check"',
  'data-lift="angle-drift"',
  'data-lift="angle-skew"',
  'data-lift="angle-basis"',
  'data-lift="angle-vs-meta"',
  'data-lift="angle-azimuth"',
  'data-lift="ref-block"',
  'data-lift="ref-length"',
  'data-lift="ref-grab"',
  'data-lift="ref-grab-calib"',
  'data-lift="ref-no-video"',
  'data-lift="ref-frame"',
  'data-lift="ref-result"',
  'data-lift="ref-save"',
  'data-lift="ref-saved"',
  'data-lift="ref-clear"',
  'data-lift="ref-msg"',
  'data-lift="ref-xloop-fix"',
  'data-lift="ref-vs-meta"',
  'data-lift="ref-vs-meta-fix-left"',
  'data-lift="ref-vs-meta-fix-right"',
  'data-lift="ref-vs-meta-fix-front"',
  // Ось эталона — половина формулы угла (cos φ против sin φ), а не подпись.
  'data-lift="ref-axis-across"',
  'data-lift="ref-axis-along"',
  'data-lift="ref-axis-hint"',
  // Точность замера и расхождение с сохранённым: число без этого читается как точное.
  'data-lift="ref-precision"',
  'data-lift="ref-vs-saved"',
  // Сравнение сессий: разные углы — это разная шкала горизонтали, а не техника.
  'data-lift="angle-mismatch"',
  'data-lift="export-svg"',
  'data-lift="export-overlay-png"',
  'data-lift="export-overlay-video"',
  'data-lift="series-save"',
  'data-lift="session-compare"',
  'data-lift="bar-heat"',
  'data-lift="quick-start"',
  'data-lift="quick-start-hide"',
  'data-lift="hub-search"',
  'data-lift="hub-search-hit"',
  'data-lift="heat-summary"',
  'data-lift="rep-set-next"',
  'data-lift="set-compare"',
  'data-lift="kinovea-scale"',
  'series-copy-',
  'data-lift="weight-mismatch"',
  'data-lift="video-overlay-file"',
  'data-lift="video-calib"',
  'data-lift="video-calib-file"',
  'data-lift="video-calib-frame"',
  'data-lift="video-calib-save"',
  'data-lift="video-calib-state"',
  'data-lift="video-calib-clear"',
  'data-lift="video-calib-fit"',
  'data-lift="heat-trend"',
  'data-lift="heat-trend-row"',
  'data-lift="heat-trend-verdict"',
  'data-lift="export-heat-trend"',
  'data-lift="video-persp"',
  'data-lift="video-persp-state"',
  'data-lift="persp-file"',
  'data-lift="persp-mirror"',
  'data-lift="persp-reset"',
  'persp-grab-',
  'data-lift="persp-save"',
  'data-lift="persp-clear"',
  'data-lift="persp-msg"',
  'data-lift="persp-preview-img"',
  'persp-preview-tab-',
  'data-lift="persp-player"',
  'data-lift="persp-player-unavailable"',
  'persp-grab-player-',
  'data-lift="video-calib-preview"',
  'data-lift="video-calib-preview-img"',
  'data-lift="video-offset"',
  'data-lift="vbt-weight"',
  'data-lift="vbt-weight-from-diary"',
  'data-lift-nav=',
])
  mustContain(LIFT_HUB, hook, `lift hub hook ${hook}`);
// Дефолт-коллапс: 14 раскрытых блоков давали ~214 КБ HTML и ~500 кнопок за рендер.
mustContain(LIFT_HUB, 'DEFAULT_COLLAPSED', 'lift hub default collapse');
// Карта блоков — единый источник для ленты и поиска: 14 пунктов (антропометрия + 1…13).
mustContain(LIFT_HUB, 'HUB_SECTIONS', 'lift hub sections map');
mustContain(LIFT_HUB, 'export function weeklyHeatTrend', 'heat weekly trend');
mustContain(LIFT_HUB, 'export function heatTrendVerdict', 'heat trend verdict');
mustContain(LIFT_HUB, "'sec-13'", 'lift hub nav 13');
mustContain(LIFT_HUB, "'13 Старт'", 'lift hub nav 13 label');
{
  const hub = readFileSync(join(root, LIFT_HUB), 'utf-8');
  if (/\(\s*v\s*\+\s*0\.15\s*\)/.test(hub) || /vbtBest\s*\(\s*\(?\s*v\s*\+\s*0\.15/.test(hub)) {
    fails.push(`SYNTH-VBT в ${LIFT_HUB}: «лучший» замер фабрикуется прибавкой 0.15`);
  }
  // Кнопки применения/экспорта должны быть 44px (APK-тап).
  if (/data-lift="apply-all"[^>]*minHeight:3\d/.test(hub)) {
    fails.push(`TAP-44 в ${LIFT_HUB}: apply-all меньше 44px`);
  }
  // Все интерактивные элементы хаба — не меньше 44px (WCAG 2.5.5):
  // раньше кнопки серии/съёмки были 22–32px и на телефоне не нажимались.
  const small = hub
    .split(/\r?\n/)
    .map((l, i) => ({ l, i: i + 1 }))
    .filter(({ l }) => /<(button|input)\b/.test(l) && /minHeight:(2\d|3\d)\b/.test(l));
  if (small.length)
    fails.push(`TAP-44 в ${LIFT_HUB}:${small[0].i} — тап-таргет ${/minHeight:(\d+)/.exec(small[0].l)?.[1]}px`);
}

// Видео-оверлей: калибровка «см → пиксель» и контейнер mp4/webm — ядро новой фичи.
mustContain('src/engines/pro/trajectory-overlay.engine.ts', 'export function mapTrackToVideo', 'video calibration map');
mustContain(
  'src/engines/pro/trajectory-overlay.engine.ts',
  'export function preferredVideoMime',
  'video mp4 preference',
);
mustContain(
  'src/engines/pro/trajectory-overlay.engine.ts',
  'export function calibrationFrameFit',
  'video calibration fit',
);
mustContain(
  'src/engines/pro/trajectory-overlay.engine.ts',
  'export function calibrationFrameFitOf',
  'video calibration frame fit',
);
mustContain(
  'src/engines/pro/trajectory-overlay.engine.ts',
  'export function perspectiveFromAnchors',
  'video perspective fit',
);
mustContain(
  'src/engines/pro/trajectory-overlay.engine.ts',
  'export function mapTrackToVideoPerspective',
  'video perspective map',
);
mustContain(
  'src/engines/pro/trajectory-overlay.engine.ts',
  'export function perspectiveFrameFit',
  'video perspective frame fit',
);
mustContain(
  'src/engines/pro/trajectory-overlay.engine.ts',
  'export function drawFrameWithMapping',
  'frame preview draw',
);
mustContain(
  'src/engines/pro/trajectory-overlay.engine.ts',
  'export async function renderFrameWithMapping',
  'frame preview render',
);
// Одна сессия кадров на файл: четыре кадра перспективы не должны декодировать видео четыре раза.
mustContain(
  'src/engines/pro/trajectory-overlay.engine.ts',
  'export async function openVideoFramesFrom',
  'video frame session from element',
);
mustContain(
  'src/engines/pro/trajectory-overlay.engine.ts',
  'export async function openVideoFrames',
  'video frame session',
);
mustContain(
  'src/engines/pro/movement-diagnostics-export.engine.ts',
  'export function buildHeatTrendCsv',
  'heat trend csv export',
);
// Отчёт обязан фиксировать, чем нанесена линия на видео (иначе его не воспроизвести).
mustContain(
  'src/engines/pro/movement-diagnostics-export.engine.ts',
  'Наложение линии на видео',
  'overlay mode in report',
);
// Ракурс проверяется по замеру: вердикт и горизонтальный ход — в отчёте, иначе цифры не с чем сверить.
mustContain('src/engines/pro/movement-diagnostics-export.engine.ts', 'Проверка ракурса', 'angle check in report');
mustContain(
  'src/engines/pro/movement-diagnostics-export.engine.ts',
  'export function angleDriftLabel',
  'angle drift label by view',
);
mustContain(
  'src/engines/strength-sport/strength-sport-video.engine.ts',
  'export function cameraAngleCheck',
  'angle check by measurement',
);
mustContain(
  'src/engines/strength-sport/strength-sport-video.engine.ts',
  'export function cameraAngleShortLine',
  'short angle line for shared image',
);
mustContain('src/engines/pro/movement-diagnostics-export.engine.ts', 'angleText', 'angle line in trajectory image');
mustContain(
  'src/engines/pro/trajectory-overlay.engine.ts',
  'export function trajectoryPngLayout',
  'png text layout like svg',
);
mustContain(
  'src/engines/pro/trajectory-overlay.engine.ts',
  'export function trajectoryPngLines',
  'png annotations list',
);
// Эталон в кадре: угол камеры считается из укорочения известного отрезка, а не угадывается.
mustContain(
  'src/engines/pro/trajectory-overlay.engine.ts',
  'export function referenceAngleCheck',
  'camera angle from reference span',
);
mustContain(
  'src/engines/pro/trajectory-overlay.engine.ts',
  'export function perspectiveTrackYForVideoY',
  'local scale at reference height',
);
mustContain(
  'src/engines/pro/movement-diagnostics-export.engine.ts',
  'Угол камеры по эталону',
  'measured azimuth in report',
);
mustContain(
  'src/ui/screens/TrainingScreen_parts/LiftMasterCard.tsx',
  'referenceAngleCheck(',
  'hub measures angle by reference',
);
mustContain(
  'src/ui/screens/TrainingScreen_parts/LiftMasterCard.tsx',
  'azimuthDeg: curRefAngle',
  'measured azimuth reaches verdict',
);
// Поправка горизонтали на ракурс: измеренное делится на cos φ, но помечается как оценка.
mustContain(
  'src/engines/pro/trajectory-overlay.engine.ts',
  'export function referenceHorizontalCorrection',
  'horizontal metric fix by measured angle',
);
mustContain(
  'src/engines/pro/movement-diagnostics-export.engine.ts',
  'xLoop с поправкой на ракурс',
  'corrected horizontal in report',
);
mustContain(
  'src/ui/screens/TrainingScreen_parts/LiftMasterCard.tsx',
  'referenceHorizontalCorrection(',
  'hub applies horizontal fix',
);
// Параметры съёмки и замер спорят о ракурсе — спор обязан быть назван, а не спрятан.
mustContain(
  'src/engines/strength-sport/strength-sport-video.engine.ts',
  'export function sideConflictCheck',
  'metadata vs measured view conflict',
);
mustContain('src/engines/pro/movement-diagnostics-export.engine.ts', 'Ракурс: параметры и замер', 'conflict in report');
mustContain('src/ui/screens/TrainingScreen_parts/LiftMasterCard.tsx', 'sideConflictCheck(', 'hub names the conflict');
// Ось эталона: поперёк движения — cos φ, вдоль штанги — sin φ. Перепутать нельзя.
mustContain(
  'src/engines/pro/trajectory-overlay.engine.ts',
  'export type ReferenceAxis',
  'reference axis in the formula',
);
mustContain(
  'src/engines/pro/trajectory-overlay.engine.ts',
  'Math.sqrt(Math.max(0, 1 - Math.min(1, ratio * ratio)))',
  'sin-mode uses cos phi',
);
mustContain('src/engines/pro/movement-diagnostics-export.engine.ts', 'Эталон: ось', 'axis in report');
mustContain('src/ui/screens/TrainingScreen_parts/LiftMasterCard.tsx', 'axis: refAxis', 'hub passes axis to the check');
// Точность замера и защита сохранённого замера от молчаливого перекрытия.
mustContain(
  'src/engines/pro/trajectory-overlay.engine.ts',
  'export function referencePrecisionNote',
  'precision stated in words',
);
mustContain(
  'src/engines/pro/trajectory-overlay.engine.ts',
  'export function referenceMeasurementDrift',
  'saved vs fresh measurement',
);
mustContain(
  'src/ui/screens/TrainingScreen_parts/LiftMasterCard.tsx',
  'referenceMeasurementDrift(',
  'hub warns on drift',
);
// Сравнение сессий: ракурс хранится в снимке повтора и не даёт спутать его с техникой.
mustContain(
  'src/engines/strength-sport/strength-sport-video.engine.ts',
  'export function sessionAngleMismatch',
  'session camera mismatch',
);
mustContain(
  'src/engines/strength-sport/strength-sport-video.engine.ts',
  'export interface BarRepCamera',
  'camera travels with the snapshot',
);
mustContain(
  'src/ui/screens/TrainingScreen_parts/LiftMasterCard.tsx',
  'snapshotBarRep(r, 24, cameraRef)',
  'hub snapshots camera',
);
mustContain(
  'src/ui/screens/TrainingScreen_parts/LiftMasterCard.tsx',
  'sessionAngleMismatch(',
  'hub names angle mismatch',
);
// Сравнение с прошлой сессией: дельта едет в отчёт вместе с оговорками (другой вес/ракурс),
// иначе отчёт пересылают как «прогресс техники», хотя это разница условий съёмки.
mustContain(
  'src/engines/pro/movement-diagnostics-export.engine.ts',
  'Δvmax к прошлой сессии, %',
  'session delta in report',
);
mustContain('src/engines/pro/movement-diagnostics-export.engine.ts', 'Сравнение сессий', 'session caveats in report');
mustContain(
  'src/ui/screens/TrainingScreen_parts/LiftMasterCard.tsx',
  'sessionNote: sessionCompare',
  'hub fills session comparison',
);
mustContain('src/ui/screens/TrainingScreen_parts/LiftMasterCard.tsx', 'sessionCaveat,', 'caveats reach the picture');
mustContain(
  'src/engines/pro/trajectory-overlay.engine.ts',
  'export function wrapCaptionLines',
  'long captions wrapped, not cut',
);
mustContain('src/engines/pro/movement-diagnostics-export.engine.ts', 'wrapCaptionLines(', 'svg captions wrapped too');
// Направление ухода: «+0.5 см» в отчёте — это «вправо в кадре», а не «к голове».
// Перевод в тело словами, и с оговоркой, что он взят из параметров, а не измерен.
mustContain(
  'src/engines/strength-sport/strength-sport-video.engine.ts',
  'export function barDriftDirection',
  'drift direction in words',
);
mustContain('src/engines/pro/movement-diagnostics-export.engine.ts', 'Направление ухода', 'drift direction in report');
mustContain(
  'src/ui/screens/TrainingScreen_parts/LiftMasterCard.tsx',
  'barDriftDirection(',
  'hub names drift direction',
);
mustContain(
  'src/ui/screens/TrainingScreen_parts/LiftMasterCard.tsx',
  'data-lift="drift-dir"',
  'drift direction line in hub',
);
// Второй эталон: cos² + sin² = 1 — проверка разметки, а не доверие пользователю.
mustContain(
  'src/engines/pro/trajectory-overlay.engine.ts',
  'export function referenceAngleCrossCheck',
  'two references cross-check',
);
mustContain('src/engines/pro/movement-diagnostics-export.engine.ts', 'Эталоны: сверка', 'cross-check in report');
mustContain(
  'src/ui/screens/TrainingScreen_parts/LiftMasterCard.tsx',
  'referenceAngleCrossCheck(',
  'hub cross-checks the axis',
);
mustContain(
  'src/ui/screens/TrainingScreen_parts/LiftMasterCard.tsx',
  'data-lift="ref-cross-toggle"',
  'second reference toggle',
);
mustContain(
  'src/ui/screens/TrainingScreen_parts/LiftMasterCard.tsx',
  'data-lift="ref-alt-length"',
  'second reference length',
);
// Модель поворота: пересчёт по cos φ, названный моделью (третьего измерения в данных нет).
mustContain('src/engines/pro/movement-diagnostics-export.engine.ts', 'Модель поворота', 'rotation model in report');
mustContain('src/engines/pro/movement-diagnostics-export.engine.ts', 'modelXScale', 'rotation model in svg');
mustContain(
  'src/ui/screens/TrainingScreen_parts/LiftMasterCard.tsx',
  'data-lift="export-model"',
  'rotation model toggle in hub',
);
// Звук подхода не теряется при перекодировании: дорожка берётся из исходного файла,
// а контейнер называется тем, что реально записан (mp4 есть не во всех WebView).
mustContain(
  'src/engines/pro/trajectory-overlay.engine.ts',
  'export function sourceAudioTrack',
  'source audio into composite',
);
mustContain('src/engines/pro/trajectory-overlay.engine.ts', 'audio: audioTrack != null', 'composite reports audio');
// Сторона камеры по кадру: длина эталона даёт только |φ|, а порядок концов — знак.
// Один бит «какой конец у головы» + один «кадр зеркальный» — и слово о направлении
// опирается на замер, а не на память пользователя.
mustContain(
  'src/engines/pro/trajectory-overlay.engine.ts',
  'export function referenceSideCheck',
  'camera side measured from frame',
);
mustContain(
  'src/engines/strength-sport/strength-sport-video.engine.ts',
  'sideSource',
  'drift direction says where the side came from',
);
mustContain(
  'src/engines/pro/movement-diagnostics-export.engine.ts',
  'Сторона камеры по кадру',
  'measured side in report',
);
mustContain('src/ui/screens/TrainingScreen_parts/LiftMasterCard.tsx', 'referenceSideCheck(', 'hub measures the side');
mustContain(
  'src/ui/screens/TrainingScreen_parts/LiftMasterCard.tsx',
  'data-lift="ref-head-first"',
  'which end is the head',
);
mustContain('src/ui/screens/TrainingScreen_parts/LiftMasterCard.tsx', 'data-lift="ref-mirror"', 'mirrored frame bit');
mustContain(
  'src/ui/screens/TrainingScreen_parts/LiftMasterCard.tsx',
  'data-lift="ref-side"',
  'measured side line in hub',
);
// Средняя скорость концентрической фазы: MVT/LVP считаются по ней, а пиковая всегда
// выше — значит это два разных числа, и путать их в отчёте нельзя.
mustContain(
  'src/engines/strength-sport/strength-sport-video.engine.ts',
  'export function meanVelocitySummary',
  'mean concentric velocity',
);
mustContain(
  'src/engines/pro/movement-diagnostics-export.engine.ts',
  'Средняя скорость (концентрическая), м/с',
  'mean velocity in report',
);
mustContain('src/engines/pro/movement-diagnostics-export.engine.ts', 'Средняя или пиковая', 'mean vs peak caveat');
mustContain(
  'src/ui/screens/TrainingScreen_parts/LiftMasterCard.tsx',
  'data-lift="kinovea-vmean"',
  'mean velocity line in hub',
);
// Пересчёт «пиковая → средняя» раньше был молчаливым ×0.9: число менялось без
// объяснения. Теперь рядом обязана быть подпись, чем именно пересчитано.
mustContain(
  'src/engines/strength-sport/strength-sport-video.engine.ts',
  'export function sideFrameConflict',
  'side vs capture params check',
);
mustContain('src/engines/pro/vbt.engine.ts', 'export function metricConversion', 'peak→mean conversion with basis');
mustContain(
  'src/engines/pro/movement-diagnostics-export.engine.ts',
  'Пересчёт пиковой в среднюю',
  'conversion basis in report',
);
mustContain(
  'src/ui/screens/TrainingScreen_parts/LiftMasterCard.tsx',
  'data-lift="vbt-metric-note"',
  'conversion basis line in hub',
);
// Настройки VBT, от которых зависит шкала и вердикт, не должны сбрасываться при
// перезагрузке: иначе зона MVT/e1RM и вывод о потере скорости считаются иначе.
mustContain(
  'src/ui/screens/TrainingScreen_parts/LiftMasterCard.tsx',
  'vbtThreshold: cleanVbtThreshold',
  'VL threshold persisted',
);
mustContain(
  'src/ui/screens/TrainingScreen_parts/LiftMasterCard.tsx',
  'data-lift="vbt-threshold"',
  'VL threshold control',
);

// 7d. Mojibake-бан: битые символы (U+FFFD) в файлах хаба — признак порванной кодировки.
// В LiftMasterCard их было 11 (тексты VBT/LVP/Kinovea), и это попадало в UI АПК.
// (Остальной репозиторий исторически содержит такие символы — чистим адресно.)
for (const rel of [
  'src/ui/screens/TrainingScreen_parts/LiftMasterCard.tsx',
  'src/ui/screens/TrainingScreen_parts/DiagnosticsHub.tsx',
  'src/ui/screens/TrainingScreen_parts/MesoCorrectionCard.tsx',
  'src/ui/screens/TrainingScreen_parts/planner-bridge-handlers.ts',
]) {
  const p = join(root, rel);
  if (!existsSync(p)) {
    fails.push(`MISS file ${rel}`);
    continue;
  }
  const line = readFileSync(p, 'utf-8')
    .split(/\r?\n/)
    .findIndex((l) => l.includes('\uFFFD'));
  if (line >= 0) fails.push(`MOJIBAKE ${rel}:${line + 1}`);
}

// 7e. Голосовые заметки (2026-11): без RECORD_AUDIO запись голоса в WebView
// молча падает, а без проверки возможностей UI показывал бы кнопку-пустышку.
// Вторая половина секции — нативный HeSpeech: в WebView нечего распознавать,
// поэтому диктовка/озвучка идут через системные SpeechRecognizer/TextToSpeech.
mustContain(
  'android/app/src/main/AndroidManifest.xml',
  'android.permission.RECORD_AUDIO',
  'voice notes: microphone permission',
);
mustContain(
  'src/engines/note-media.engine.ts',
  'export function isVoiceRecordingSupported',
  'voice notes: honest recording probe',
);
mustContain(
  'src/engines/note-media.engine.ts',
  'export function isDictationSupported',
  'voice notes: honest dictation probe',
);
mustContain(
  'src/engines/coach/coach-notes.engine.ts',
  'export interface CoachNoteAttachment',
  'voice notes: attachment metadata model',
);
mustContain(
  'src/engines/note-media-store.ts',
  'export async function cleanupNoteMedia',
  'voice notes: orphan media cleanup',
);
mustContain(
  'src/ui/screens/ProfileScreen_v2/ProfileNotesTab.tsx',
  'data-notes="add-voice"',
  'voice notes: record button',
);
mustContain(
  'src/ui/screens/ProfileScreen_v2/ProfileNotesTab.tsx',
  'data-notes="dictate"',
  'voice notes: dictation button',
);
mustContain(
  'src/ui/screens/ProfileScreen_v2/ProfileNotesTab.tsx',
  'data-notes="attach-remove"',
  'voice notes: remove attachment',
);
// Нативный мост: без него голосовые кнопки в WebView — «недоступно».
mustContain(
  'android/app/src/main/java/com/healthengine/app/HeSpeechPlugin.java',
  'name = "HeSpeech"',
  'voice notes: native speech plugin',
);
mustContain(
  'android/app/src/main/AndroidManifest.xml',
  'android.speech.RecognitionService',
  'voice notes: recognition service visibility',
);
mustContain('src/core/speech-native.ts', 'export function nativeSpeechCaps', 'voice notes: native capability probe');
mustContain(
  'src/engines/note-speech.ts',
  'export async function startDictation',
  'voice notes: one speech entry point',
);
// Вложения в резервной копии: без этого перенос терял фото/голос.
mustContain('src/core/data-backup.ts', 'noteMediaOmitted', 'voice notes: media in backup');
// Файл можно забрать из приложения (Документы/шаринг).
mustContain(
  'src/ui/screens/ProfileScreen_v2/ProfileNotesTab.tsx',
  'data-notes="share"',
  'voice notes: share attachment',
);

// 7f. Заметки профиля: хитбоксы 44px и хуки в духе TickTick: вид/сортировка/теги/корзина.
// Тихий откат в shared-worktree уже возвращал 24-26px оверлеи на фото и 32px чек-лист:
// снаружи это выглядело как рабочая кнопка, а в WebView по ним не попасть.
const NOTES_UI = 'src/ui/screens/ProfileScreen_v2/ProfileNotesTab.tsx';
for (const hook of [
  'data-notes="view"',
  'data-notes="sort"',
  'data-notes="note-tag"',
  'data-notes="restore"',
  'data-notes="purge-trash"',
  'data-notes="checklist-toggle"',
  'data-notes="due"',
  'data-notes="priority"',
  'data-notes="select-mode"',
  'data-notes="row-select"',
  'data-notes="batch-bar"',
  'data-notes="note-duplicate"',
  'data-notes="share-note"',
  'data-notes="due-quick"',
  'data-notes="due-menu"',
  'data-notes="due-quick-clear"',
  'data-notes="editor-due-presets"',
  'data-notes="editor-due-clear"',
])
  mustContain(NOTES_UI, hook, `notes hook ${hook}`);

// Сканер тап-таргетов по открывающему тегу <button>/<input>. Тег разбирается
// целиком (с учётом {} и кавычек), иначе `=>` в onClick обрывает поиск.
// Размеры — числом или строкой ('32px'): minHeight < 44, height < 44,
// minWidth < 44, либо width < 44 при авто-высоте (иконка без паддинга).
// Комментарии/строки вырезаются общим stripCommentsAndMarkStrings (JSX-комментарии
// `{/* */}` — тоже block-comment, поэтому не глотают файл и не дают ложных срабатываний).
// Чекбокс/радио пропускаем: цель — <label> в 44px вокруг. Range-слайдеры НЕ
// исключаются: у них должен быть реальный 44px-хитбокс (height/minHeight 44).
function tapTargetViolations(text) {
  const violations = [];
  const { code, inString } = stripCommentsAndMarkStrings(text);
  for (const m of code.matchAll(/<(button|input)\b/g)) {
    if (inString[m.index]) continue;
    let curly = 0;
    let quote = null;
    let end = -1;
    for (let i = m.index + m[0].length; i < code.length; i++) {
      const ch = code[i];
      if (quote) {
        if (ch === quote && code[i - 1] !== '\\') quote = null;
        continue;
      }
      if (ch === '"' || ch === "'" || ch === '`') quote = ch;
      else if (ch === '{') curly++;
      else if (ch === '}') curly--;
      else if (ch === '>' && curly === 0) {
        end = i;
        break;
      }
    }
    const at = code.slice(0, m.index).split('\n').length;
    if (end < 0) {
      violations.push(`${at}: тег не разобран`);
      continue;
    }
    const tag = code.slice(m.index, end);
    if (/type\s*=\s*(?:["']\s*(checkbox|radio)\s*["']|\{\s*["'](checkbox|radio)["']\s*\})/.test(tag)) continue;
    const px = (name) => {
      const found = new RegExp(`${name}:\\s*['"]?(\\d+)(?:px)?['"]?`).exec(tag);
      return found ? Number(found[1]) : 0;
    };
    const minH = px('minHeight');
    const h = px('height');
    const w = px('width');
    const minW = px('minWidth');
    if (minH && minH < 44) violations.push(`${at}: minHeight ${minH}px`);
    else if (h && h < 44) violations.push(`${at}: height ${h}px`);
    else if (minW && minW < 44) violations.push(`${at}: minWidth ${minW}px`);
    else if (!h && w && w < 44) violations.push(`${at}: width ${w}px`);
  }
  return violations;
}

// Самопроверка: одна строка в парсере не должна тихо отключать гейд, поэтому
// прогоняем известные регрессы. Последний образец — тот баг, который уже был:
// "audio/*" в атрибуте выключал весь остаток файла.
for (const [sample, expectBad, label] of [
  ['<button style={{ minHeight: 24 }}>x</button>', true, 'minHeight 24'],
  ["<button style={{ minHeight: '32px' }}>x</button>", true, "minHeight '32px'"],
  ['<button style={{ width: 44, height: 24 }}>x</button>', true, 'width 44 + height 24'],
  ["<button style={{ width: '36px', height: '36px' }}>x</button>", true, "width/height '36px'"],
  ['<button style={{ height: 34 }}>x</button>', true, 'height 34 без width'],
  ['<button style={{ width: 24 }}>x</button>', true, 'width 24 без height'],
  ["<button onClick={() => go('x')}>x</button>", false, 'стрелка без размеров'],
  ["<button style={{ ...btn('ghost'), minHeight: 44 }}>x</button>", false, 'btn + 44'],
  ['<input type="checkbox" style={{ width: 18, height: 18 }} />', false, 'чекбокс в label'],
  ['<input type = "checkbox" style={{ width: 18, height: 18 }} />', false, 'чекбокс с пробелами'],
  ['<input type="range" style={{ width: 100, height: 6 }} />', true, 'range 6px без 44px-хитбокса'],
  [
    '<input type="range" style={{ width: "100%", height: 44, minHeight: 44, opacity: 0 }} />',
    false,
    'range с 44px-хитбоксом',
  ],
  ['<button style={{ minHeight: 44, minWidth: 34 }}>x</button>', true, 'minWidth 34'],
  ['<button style={{ minHeight: 44, minWidth: 44 }}>x</button>', false, 'minWidth 44'],
  ['/* <button style={{ minHeight: 24 }}>x</button> */', false, 'блочный комментарий'],
  ['const s = "{/*"; <button style={{ minHeight: 24 }}>x</button>', true, 'незакрытый {/* не глотает файл'],
  [
    'const accept = \'image/*\'; const close = "*/";\n<button style={{ minHeight: 24 }}>x</button>',
    true,
    '/* в строке не глотает кнопку до */ в другой строке',
  ],
  ['const tpl = `<button style={{ minHeight: 24 }}>x</button>`;', false, 'кнопка в шаблонной строке'],
  [
    'const f = (x) => `"${x.replace(/"/g, \'""\')}"`;\n<button style={{ minHeight: 24 }}>x</button>',
    true,
    'regex-кавычка в ${} не рассинхронизирует лексер',
  ],
  ['const re = /<button style={{ minHeight: 24 }}>/;', false, 'кнопка внутри regex-литерала'],
  ['// <button style={{ minHeight: 24 }}>x</button>', false, 'закомментированная кнопка'],
  ['{/* <button style={{ minHeight: 24 }}>x</button> */}', false, 'JSX-комментарий'],
  ['<button style={{ width: 44, height: 44 }}>x</button>', false, '44×44'],
  ['<input accept="audio/*" /><button style={{ minHeight: 24 }}>x</button>', true, 'кнопка после "audio/*"'],
]) {
  const flagged = tapTargetViolations(sample).length > 0;
  if (flagged !== expectBad) {
    fails.push(`SELFTEST сканера заметок: "${label}" → ${flagged ? 'флаг' : 'пропуск'}`);
  }
}

if (!existsSync(join(root, NOTES_UI))) {
  fails.push(`MISS file ${NOTES_UI}`);
} else {
  const notesViolations = tapTargetViolations(readFileSync(join(root, NOTES_UI), 'utf8'));
  if (notesViolations.length) {
    fails.push(`TAP-44 в ${NOTES_UI} — ${notesViolations.slice(0, 3).join('; ')}`);
  }
}
// Вкладка заметок на месте и держит data-notes-хуки (их ловят проверки 7e/7f выше).
mustExist(NOTES_UI, 'profile notes tab');
mustContain(NOTES_UI, 'data-notes="', 'profile notes tab hooks');

// 7g. Профиль (F11): без браузерных диалогов и нативных контролов.
// В APK-WebView window.showToast/confirm/alert и <select>/<input type="checkbox">/<datalist>
// ломают UX и тап-норму. Скан идёт по коду без комментариев и не считает совпадения
// внутри строк/шаблонных литералов (номера строк сохраняются): многострочные и
// JSX-комментарии, HTML в шаблонных строках не дают ложных срабатываний, а голые
// confirm(/alert(, window?.showToast/globalThis и многострочный type=checkbox ловятся.
const PROFILE_UI_DIR = 'src/ui/screens/ProfileScreen_v2';
const PROFILE_HOSTILE = [
  [
    /(?:window|globalThis)\s*(?:\?\.|\.)\s*showToast\b/,
    'window.showToast/globalThis.showToast (используйте toastStore)',
  ],
  [/\bconfirm\s*\((?!\s*\{)/, 'нативный confirm(...) (используйте useConfirmDialog/app-диалог)'],
  [/\balert\s*\(/, 'нативный alert(...)'],
  [/<select\b/, 'нативный <select>'],
  [/(?<![\w$.-])type\s*=\s*\{?\s*["'`]?\s*checkbox\b/, 'нативный checkbox'],
  [/<datalist\b/, 'нативный <datalist>'],
];

// Удаляет JS/JSX-комментарии (заменяя их пробелами с сохранением переводов строк)
// и размечает диапазоны строковых/шаблонных литералов, чтобы совпадения внутри
// них не считались кодом. Выражения `${...}` в шаблонных строках сканируются
// как обычный код.
function stripCommentsAndMarkStrings(text) {
  const chars = text.split('');
  const inString = new Uint8Array(text.length);
  const n = text.length;
  const blank = (from, to) => {
    for (let k = from; k < to && k < n; k++) {
      if (chars[k] !== '\n' && chars[k] !== '\r') chars[k] = ' ';
    }
  };
  const mark = (from, to) => {
    for (let k = from; k < to && k < n; k++) inString[k] = 1;
  };
  function scanTemplate(i) {
    let segStart = i;
    i += 1; // `
    while (i < n) {
      const c = text[i];
      if (c === '\\') {
        i += 2;
        continue;
      }
      if (c === '`') {
        i += 1;
        mark(segStart, i);
        return i;
      }
      if (c === '$' && text[i + 1] === '{') {
        mark(segStart, i + 2);
        i = scanCode(i + 2, true);
        segStart = i;
        continue;
      }
      i += 1;
    }
    mark(segStart, n);
    return n;
  }
  // Можно ли в позиции pos начинать regex-литерал (а не деление). JSX-теги
  // намеренно исключены (`<`/`>`), чтобы `</button>` не принимался за regex.
  function regexAllowed(pos) {
    let j = pos - 1;
    while (j >= 0 && /\s/.test(text[j])) j--;
    if (j < 0) return true;
    const prev = text[j];
    if ('(=:,![&|?{};+-*%^~'.includes(prev)) return true;
    if (/[A-Za-z_$]/.test(prev)) {
      let k = j;
      while (k >= 0 && /[\w$]/.test(text[k])) k--;
      return [
        'return',
        'typeof',
        'case',
        'in',
        'of',
        'new',
        'delete',
        'void',
        'instanceof',
        'yield',
        'await',
        'else',
        'do',
        'throw',
      ].includes(text.slice(k + 1, j + 1));
    }
    return false;
  }
  function scanCode(i, templateExpr) {
    let depth = 0;
    while (i < n) {
      const ch = text[i];
      const next = text[i + 1];
      if (ch === '/' && next === '/') {
        const start = i;
        i += 2;
        while (i < n && text[i] !== '\n') i += 1;
        blank(start, i);
        continue;
      }
      if (ch === '/' && next === '*') {
        const start = i;
        i += 2;
        while (i < n && !(text[i] === '*' && text[i + 1] === '/')) i += 1;
        i = Math.min(n, i + 2);
        blank(start, i);
        continue;
      }
      if (ch === '/' && regexAllowed(i)) {
        // Regex-литерал (/"/g, /<button/, /[/]/): кавычки и слэши внутри —
        // часть литерала, а не начало JS-строки/комментария.
        let j = i + 1;
        let closed = false;
        let inClass = false;
        while (j < n) {
          const c = text[j];
          if (c === '\\') {
            j += 2;
            continue;
          }
          if (c === '\n' || c === '\r') break;
          if (inClass) {
            if (c === ']') inClass = false;
            j += 1;
            continue;
          }
          if (c === '[') {
            inClass = true;
            j += 1;
            continue;
          }
          if (c === '/') {
            closed = true;
            j += 1;
            break;
          }
          j += 1;
        }
        if (closed) {
          while (j < n && /[A-Za-z]/.test(text[j])) j += 1;
          mark(i, j);
          i = j;
          continue;
        }
      }
      if (ch === '"' || ch === "'") {
        const start = i;
        i += 1;
        while (i < n) {
          const c = text[i];
          if (c === '\\') {
            i += 2;
            continue;
          }
          if (c === ch) {
            i += 1;
            break;
          }
          if (c === '\n') break;
          i += 1;
        }
        mark(start, i);
        continue;
      }
      if (ch === '`') {
        i = scanTemplate(i);
        continue;
      }
      if (templateExpr) {
        if (ch === '{') depth += 1;
        else if (ch === '}') {
          if (depth === 0) return i + 1;
          depth -= 1;
        }
      }
      i += 1;
    }
    return i;
  }
  scanCode(0, false);
  return { code: chars.join(''), inString };
}

function profileHostileViolations(text) {
  const { code, inString } = stripCommentsAndMarkStrings(text);
  const lines = text.split(/\r?\n/);
  const out = [];
  for (const [re, label] of PROFILE_HOSTILE) {
    const g = new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`);
    let m;
    while ((m = g.exec(code)) !== null) {
      if (m[0].length === 0) {
        g.lastIndex += 1;
        continue;
      }
      if (inString[m.index]) continue;
      if (label === 'нативный checkbox') {
        const before = code.slice(Math.max(0, m.index - 20), m.index);
        if (/\b(?:const|let|var|type)\s+$/.test(before)) continue;
      }
      const line = code.slice(0, m.index).split('\n').length;
      out.push({ label, line, snippet: (lines[line - 1] || '').trim().slice(0, 70) });
      break;
    }
  }
  return out;
}

const profileUiFiles = [];
(function collectProfileUi(dir) {
  for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (entry.name === '__tests__') continue;
      collectProfileUi(`${dir}/${entry.name}`);
    } else if (/\.(ts|tsx)$/.test(entry.name) && !/\.test\.(ts|tsx)$/.test(entry.name)) {
      profileUiFiles.push(`${dir}/${entry.name}`);
    }
  }
})(PROFILE_UI_DIR);

// Тап-норма 44px по всему профилю (не только заметкам): сканер открывающих
// тегов <button>/<input> по всем исходникам ProfileScreen_v2 без тестов.
const profileTapViolations = [];
for (const rel of profileUiFiles) {
  for (const msg of tapTargetViolations(readFileSync(join(root, rel), 'utf8'))) {
    profileTapViolations.push(`${rel}: ${msg}`);
  }
}
if (profileTapViolations.length) {
  fails.push(`TAP-44 в профиле — ${profileTapViolations.slice(0, 5).join('; ')}`);
}

// Тап-норма 44px в CSS профиля: APK-слой (styles-native.css) не должен
// перебивать inline 44px селекторами .profile-*/.pf-* с min-height/min-width < 44.
// Иначе сканер исходников зелёный, а кнопка в APK реально 38–40px.
function profileCssMinSizeViolations(cssText) {
  const out = [];
  const clean = cssText.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
  for (const m of clean.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const sel = m[1].trim().replace(/\s+/g, ' ');
    if (!/\.(profile|pf)-[\w-]+/.test(sel)) continue;
    const at = clean.slice(0, m.index).split('\n').length;
    for (const d of m[2].matchAll(/(?:^|[;\s])(min-height|min-width)\s*:\s*([^;!]+)/g)) {
      const val = d[2].trim();
      const num = parseFloat(val);
      if (/^\d+(\.\d+)?px$/.test(val) && num < 44) out.push(`L${at} [${sel}] ${d[1]}: ${val}`);
    }
  }
  return out;
}
for (const [css, expectBad, label] of [
  ['html.app-native .profile-boolchip { min-height: 40px !important; }', true, 'CSS профиля 40px'],
  ['html.app-native .pf-undo { min-width: 32px !important; }', true, 'CSS профиля min-width 32'],
  ['html.app-native .pf-undo { min-height: 44px !important; }', false, 'CSS профиля 44px'],
  ['html.app-native .other { min-height: 30px !important; }', false, 'CSS не профиля'],
  ['html.app-native .profile-x { height: 8px; }', false, 'CSS height без min-* (индикатор)'],
]) {
  const flagged = profileCssMinSizeViolations(css).length > 0;
  if (flagged !== expectBad) fails.push(`SELFTEST CSS-тап-нормы: "${label}" → ${flagged ? 'флаг' : 'пропуск'}`);
}
const profileCssViolations = [];
for (const rel of ['src/styles-native.css', 'src/styles.css']) {
  for (const msg of profileCssMinSizeViolations(readFileSync(join(root, rel), 'utf8'))) {
    profileCssViolations.push(`${rel}: ${msg}`);
  }
}
if (profileCssViolations.length) {
  fails.push(`TAP-44 CSS профиля — ${profileCssViolations.slice(0, 5).join('; ')}`);
}

// Самопроверка 7g: комментарии/строки не должны давать ложных срабатываний,
// а голые confirm/alert, window?.showToast/globalThis и многострочный
// type=checkbox — проходить незамеченными.
for (const [sample, expectBad, label] of [
  ["window.showToast('x')", true, 'window.showToast'],
  ["window?.showToast('x')", true, 'window?.showToast'],
  ["globalThis.showToast('x')", true, 'globalThis.showToast'],
  ["window.confirm('Удалить?')", true, 'window.confirm'],
  ["confirm('Удалить?')", true, 'голый confirm'],
  ["alert('x')", true, 'голый alert'],
  ['<select><option>x</option></select>', true, '<select>'],
  ['<datalist id="x"></datalist>', true, '<datalist>'],
  ['<input type="checkbox" />', true, 'checkbox type'],
  ['<input type = { "checkbox" } />', true, 'checkbox type с пробелами'],
  ["<input\n  type={\n    'checkbox'\n  }\n/>", true, 'многострочный checkbox'],
  ["confirm({ title: 'x', onConfirm: () => {} })", false, 'app-style confirm'],
  ["await confirm(\n  {\n    title: 'x',\n  }\n)", false, 'многострочный app-style confirm'],
  ["confirmDialog({ title: 'x' })", false, 'confirmDialog'],
  ["// window.confirm('x')\nconst ok = true;", false, 'строчный комментарий'],
  ["/*\n * <select>\n * window.alert('x')\n */", false, 'блочный комментарий'],
  ["{/* <select /> confirm('x') */}", false, 'JSX-комментарий'],
  ['const html = `<select><input type="checkbox"></select>`;', false, 'шаблонная строка'],
  ["const msg = 'alert(1) confirm(2)';", false, 'обычная строка'],
  ['<div role="alert">x</div>', false, 'role=alert'],
  ["const type = 'checkbox';", false, 'переменная type'],
  ['<div data-type="checkbox" />', false, 'data-type'],
  ["const x = `${confirm('x')}`;", true, 'код внутри ${} шаблонной строки'],
]) {
  const flagged = profileHostileViolations(sample).length > 0;
  if (flagged !== expectBad) {
    fails.push(`SELFTEST 7g PROFILE_HOSTILE: "${label}" → ${flagged ? 'флаг' : 'пропуск'}`);
  }
}

for (const f of profileUiFiles) {
  const text = readFileSync(join(root, f), 'utf8');
  const violations = profileHostileViolations(text);
  for (const v of violations) {
    fails.push(`PROFILE HOSTILE ${v.label} → ${f}:${v.line}: ${v.snippet}`);
  }
}

// 7e. ББ-авто (Волна 2 аудита 2026-11): экспорт/печать через apk-share, никаких a.download/window.open/clipboard.
for (const f of [
  'src/ui/screens/TrainingScreen_parts/BbAutoConstructor.tsx',
  'src/ui/screens/TrainingScreen_parts/PlanExportCard.tsx',
  'src/engines/bb/bb-spec-ics.engine.ts',
  'src/engines/bb/bb-diagnostics-export.engine.ts',
]) {
  const lines = readFileSync(join(root, f), 'utf8').split(/\r?\n/);
  for (const [re, label] of CARDIO_HOSTILE) {
    const i = lines.findIndex((l) => re.test(l) && !isCommentLine(l));
    if (i >= 0) fails.push(`BB-AUTO HOSTILE ${label} → ${f}:${i + 1}: ${lines[i].trim().slice(0, 70)}`);
  }
}
mustContain('src/ui/screens/TrainingScreen_parts/BbAutoConstructor.tsx', 'printHtmlApk', 'bb-auto apk print');
mustContain('src/ui/screens/TrainingScreen_parts/BbAutoConstructor.tsx', 'saveCsvApk', 'bb-auto apk csv');
mustContain(
  'src/ui/screens/TrainingScreen_parts/BbAutoConstructor.tsx',
  'saveTextFileApk',
  'bb-auto apk text/ics/json',
);
mustContain('src/ui/screens/TrainingScreen_parts/PlanExportCard.tsx', 'copyOrShareText', 'bb-auto export copy/share');

// 7e-SS. ТА/стронг (Волна 5 после повторного аудита): экспорт/печать/шаринг
// через core/apk-share, никаких a.download/window.open/print/navigator.clipboard
// (ни read, ни write: копирование — только через clipboard.ts/copyOrShareText).
// Волна 6: хабы диагностики ТА/стронга сканируются тем же SS_HOSTILE и держат
// те же вызовы core/apk-share (printHtmlApk/saveTextFileApk/saveCsvApk/shareOutcomeLabel).
const SS_UI_DIR = 'src/ui/screens/strength-sport';
const SS_HUB_FILES = [
  'src/ui/screens/TrainingScreen_parts/WLDiagnosticsHub.tsx',
  'src/ui/screens/TrainingScreen_parts/StrongmanDiagnosticsHub.tsx',
];
const SS_HOSTILE = [
  ...CARDIO_HOSTILE,
  [/navigator\.clipboard/, 'clipboard API read/write (copyOrShareText/apk-share)'],
  [/setAttribute\(\s*['"]download['"]/, '<a download> attribute'],
];
const SS_HOSTILE_FILES = readdirSync(join(root, SS_UI_DIR))
  // Т-3 (2026-12-22): логика вынесена и в .ts-хуки/контроллеры — сканируем все
  // не-тестовые .ts/.tsx strength-sport, чтобы hostile-API не обошли новый файл.
  .filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f))
  .map((f) => `${SS_UI_DIR}/${f}`)
  .concat([
    ...SS_HUB_FILES,
    'src/engines/strength-sport/strength-sport-export.ts',
    'src/engines/strength-sport/strength-sport-ta-ics.engine.ts',
    'src/engines/strength-sport/strength-sport-sm-ics.engine.ts',
    'src/engines/strength-sport/strength-sport-sm-export.engine.ts',
    'src/engines/strength-sport/strength-sport-sm-storage.engine.ts',
    'src/engines/strength-sport/strength-sport-wl-export.engine.ts',
  ]);
for (const f of SS_HOSTILE_FILES) {
  const lines = readFileSync(join(root, f), 'utf8').split(/\r?\n/);
  for (const [re, label] of SS_HOSTILE) {
    const i = lines.findIndex(
      (l) =>
        re.test(l) &&
        !isCommentLine(l) &&
        // Печатный HTML-шаблон движка (window.onload → window.print) — контент
        // для окна printHtmlApk, а не прямой вызов из UI/движка.
        !(String(re).includes('window\\.print') && /<script>/.test(l) && /window\.onload/.test(l)),
    );
    if (i >= 0) fails.push(`SS HOSTILE ${label} → ${f}:${i + 1}: ${lines[i].trim().slice(0, 70)}`);
  }
}
for (const [file, needle, label] of [
  // Сезон/экспорт вынесены в strength-sport-season-controller.ts — маркеры держим у владельцев.
  [`${SS_UI_DIR}/strength-sport-season-controller.ts`, 'printHtmlApk', 'ss print'],
  [`${SS_UI_DIR}/strength-sport-season-controller.ts`, 'saveTextFileApk', 'ss json/ics'],
  [`${SS_UI_DIR}/strength-sport-season-controller.ts`, 'shareOutcomeLabel', 'ss outcome label'],
  [`${SS_UI_DIR}/strength-sport-season-controller.ts`, 'copyText', 'ss season copy'],
  [`${SS_UI_DIR}/StrengthSportConstructor.tsx`, 'copyText', 'ss copy'],
  [`${SS_UI_DIR}/StrengthSportPlanView.tsx`, 'copyText', 'ss plan copy'],
  [`${SS_UI_DIR}/StrengthExportActions.tsx`, 'printHtmlApk(', 'ss export print'],
  [`${SS_UI_DIR}/StrengthExportActions.tsx`, 'copyOrShareText(', 'ss export share'],
  [`${SS_UI_DIR}/StrengthExportActions.tsx`, 'shareOutcomeLabel(', 'ss export outcome label'],
  [`${SS_UI_DIR}/StrengthExportActions.tsx`, 'copyText(', 'ss export copy'],
  [`${SS_UI_DIR}/StrengthCalendarCard.tsx`, 'downloadStrengthIcs', 'ss calendar ics'],
  ['src/engines/strength-sport/strength-sport-export.ts', 'saveCsvApk', 'ss export csv'],
  ['src/engines/strength-sport/strength-sport-export.ts', 'saveTextFileApk', 'ss export text/ics'],
  ['src/engines/strength-sport/strength-sport-export.ts', 'saveBlobApk', 'ss export blob/xlsx'],
  [`${SS_UI_DIR}/clipboard.ts`, 'copyOrShareText', 'ss clipboard apk-share'],
  ['src/ui/screens/TrainingScreen_parts/WLDiagnosticsHub.tsx', 'printHtmlApk', 'wl hub apk print'],
  ['src/ui/screens/TrainingScreen_parts/WLDiagnosticsHub.tsx', 'saveTextFileApk', 'wl hub apk text/html/ics'],
  ['src/ui/screens/TrainingScreen_parts/WLDiagnosticsHub.tsx', 'saveCsvApk', 'wl hub apk csv'],
  ['src/ui/screens/TrainingScreen_parts/WLDiagnosticsHub.tsx', 'shareOutcomeLabel', 'wl hub apk outcome label'],
  ['src/ui/screens/TrainingScreen_parts/StrongmanDiagnosticsHub.tsx', 'printHtmlApk', 'sm hub apk print'],
  ['src/ui/screens/TrainingScreen_parts/StrongmanDiagnosticsHub.tsx', 'saveTextFileApk', 'sm hub apk text/html/ics'],
  ['src/ui/screens/TrainingScreen_parts/StrongmanDiagnosticsHub.tsx', 'saveCsvApk', 'sm hub apk csv'],
  ['src/ui/screens/TrainingScreen_parts/StrongmanDiagnosticsHub.tsx', 'shareOutcomeLabel', 'sm hub apk outcome label'],
]) {
  // Проверяем именно код без комментариев: иначе mustContain проходил бы по
  // комментарию/подсказке, даже если реальный вызов вынесен/удалён.
  const code = readFileSync(join(root, file), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
  if (!code.includes(needle)) fails.push(`MISS ss apk ${label} (code, not comments): ${file}`);
}

// 8. Секции native-слоя на месте (молчаливый откат хвоста файла).
for (const sec of [
  '67. SUPPORT + SECONDARY HEADS',
  '68. TRAIN INTEL NAV',
  '69. STICKY INNER NAV',
  '70. SECONDARY CONTENT PRO',
  '71. CONTENT STATES PRO',
  '72. NUTRITION SECTIONS',
  '73. MOBILE FIT',
  '74. BOTTOM FIT',
  '75. ANCHORED BOTTOMS',
  '92. COMBAT CONSTRUCTOR PRO',
  '93. COMBAT PLAN PRO',
  '98. COMBAT POPUPS PRO',
  '114. COMBAT BB-STYLE',
  '115. COMBAT CARDS/BUTTONS',
  '120. BB-AUTO CONSTRUCTOR PRO (Wave 6)',
  '124. COMBAT TWO-PATH, MODES, WHY & READY LIBRARY',
  '125. COMBAT P1/P2 CONTROLS',
])
  mustContain('src/styles-native.css', sec, `css section ${sec}`);

// 9. Главная: картинка целиком (contain), без своих надписей поверх верха.
mustContain('src/styles-native.css', 'object-fit: contain', 'home hero contain');

// 10. Ручной планировщик (АПК, телефон): тап-таргеты действий дня и недели ≥44px.
//    Инлайн-стили рисуют их 28–32px, поэтому норма держится только CSS-расширением
//    с !important — без него кнопка удаления меньше пальца и соседствует с клонированием.
{
  const manualCss = readFileSync(join(root, 'src/styles.css'), 'utf8').split(/\r?\n/);
  // Норма живёт в @media (hover: none) — она покрывает и ландшафт телефона, и планшет.
  const touchBlockAt = manualCss.findIndex((l) => /^@media \(hover: none\)/.test(l.trim()));
  if (touchBlockAt < 0) {
    fails.push('MANUAL TAP missing @media (hover: none) block');
  }
  for (const anchor of [
    '.manual-constructor--editor .editor-session-actions > button',
    '.manual-constructor--editor .editor-week-actions > button',
    '.manual-constructor--editor .editor-undo-btn',
    '.manual-constructor--editor .editor-copy-week-btn',
    '.manual-constructor--editor .editor-rir-wave button',
    ".manual-constructor--editor .editor-exercise-card button[aria-label='Удалить упражнение']",
  ]) {
    const at = manualCss.findIndex((l) => l.trim().startsWith(anchor) && /[,\{]$/.test(l.trim()));
    if (at < 0) {
      fails.push(`MANUAL TAP missing selector ${anchor}`);
      continue;
    }
    const block = manualCss.slice(at, at + 12).join('\n');
    if (!/min-height:\s*44px\s*!important/.test(block)) {
      fails.push(`MANUAL TAP <44px → ${anchor}`);
    }
    if (touchBlockAt >= 0 && at < touchBlockAt) {
      fails.push(`MANUAL TAP outside touch media → ${anchor}`);
    }
  }
  mustContain(
    'src/ui/screens/TrainingScreen_parts/ProgramEditorComponents.tsx',
    'editor-session-actions',
    'manual day actions hook',
  );
  mustContain(
    'src/ui/screens/TrainingScreen_parts/ProgramEditorComponents.tsx',
    'editor-week-actions',
    'manual week actions hook',
  );
  mustContain('src/ui/screens/TrainingScreen_parts/ProgramEditorView.tsx', 'editor-undo-btn', 'manual undo hook');
}

if (fails.length > 0) {
  console.error(`[check-apk-markers] FAIL (${fails.length}):`);
  for (const f of fails) console.error(`  - ${f}`);
  process.exit(1);
}
console.log('[check-apk-markers] OK: all APK design markers in place.');
