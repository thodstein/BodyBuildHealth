/**
 * workout-widget-inline-config.test.ts — структурные проверки второго виджета
 * тренировки «HE — Проведение»:
 *  - показ и заполнение подхода прямо в виджете (строка-редактор RemoteViewsService:
 *    вес/повторы −/+, RIR 0…10/«—», сброс, «✓ Записать» через fill-in);
 *  - запись идёт тем же ACK-путём workout_queue: RIR не подставляется, если его
 *    не выбирали; вес 0 разрешён только для bodyweight;
 *  - встроенный настраиваемый таймер (системный Chronometer, три пресета per-widget,
 *    старт/пауза/сброс) и Activity настройки через android:configure;
 *  - первый виджет «HE — Тренировка» не получил новую механику и остаётся как был.
 */
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const read = (rel: string) => readFileSync(path.join(root, rel), 'utf8');
const readMain = (rel: string) => read(`android/app/src/main/${rel}`);

const WIDGET_DIR = 'android/app/src/main/java/com/healthengine/app/widgets';
const readWidget = (file: string) => read(`${WIDGET_DIR}/${file}`);

function between(src: string, from: string, to: string): string {
  const start = src.indexOf(from);
  const end = src.indexOf(to, start + from.length);
  expect(start, `не найден якорь: ${from}`).toBeGreaterThanOrEqual(0);
  expect(end, `не найден конец блока: ${to}`).toBeGreaterThan(start);
  return src.slice(start, end);
}

function tapTargetBlock(src: string, id: string): string {
  const start = src.indexOf(`android:id="@+id/${id}"`);
  expect(start, `не найден android:id="${id}"`).toBeGreaterThanOrEqual(0);
  const end = src.indexOf('/>', start);
  expect(end).toBeGreaterThan(start);
  return src.slice(start, end);
}

function expectTapTarget(src: string, id: string) {
  const block = tapTargetBlock(src, id);
  const sizes = [/android:minHeight="(\d+)dp"/.exec(block), /android:layout_height="(\d+)dp"/.exec(block)]
    .filter((m): m is RegExpExecArray => m !== null)
    .map((m) => Number(m[1]));
  expect(
    sizes.some((n) => n >= 48),
    `${id}: нужен тап-таргет >= 48dp`,
  ).toBe(true);
}

describe('встроенный редактор подхода в виджете «Проведение»', () => {
  const layout = readMain('res/layout/widget_workout_editor.xml');
  const service = readWidget('WorkoutItemsWidgetService.java');
  const inline = readWidget('WorkoutInlineState.java');

  it('layout редактора содержит вес/повторы −/+, RIR, сброс и «✓ Записать», все тап-таргеты >= 48dp', () => {
    for (const id of [
      'w_wo_ed_weight_minus',
      'w_wo_ed_weight',
      'w_wo_ed_weight_plus',
      'w_wo_ed_reps_minus',
      'w_wo_ed_reps',
      'w_wo_ed_reps_plus',
      'w_wo_ed_rir',
      'w_wo_ed_reset',
      'w_wo_ed_save',
    ]) {
      expect(layout).toContain(`@+id/${id}`);
    }
    for (const id of [
      'w_wo_ed_weight_minus',
      'w_wo_ed_weight_plus',
      'w_wo_ed_reps_minus',
      'w_wo_ed_reps_plus',
      'w_wo_ed_rir',
      'w_wo_ed_reset',
      'w_wo_ed_save',
    ]) {
      expectTapTarget(layout, id);
      expect(tapTargetBlock(layout, id)).toContain('android:contentDescription=');
    }
    expect(layout).toContain('@+id/w_wo_ed_name');
    expect(layout).toContain('@+id/w_wo_ed_target');
  });

  it('сервис отдаёт редактор первой строкой ListView и связывает все шаги fill-in интентами', () => {
    expect(service).toContain('R.layout.widget_workout_editor');
    expect(service).toContain('private RemoteViews editorView()');
    expect(service).toContain('WorkoutInlineState.resolve(ctx, snapshot, widgetId)');
    for (const op of [
      'WorkoutInlineState.OP_WEIGHT_MINUS',
      'WorkoutInlineState.OP_WEIGHT_PLUS',
      'WorkoutInlineState.OP_REPS_MINUS',
      'WorkoutInlineState.OP_REPS_PLUS',
      'WorkoutInlineState.OP_RIR_NEXT',
      'WorkoutInlineState.OP_RESET',
      'WorkoutInlineState.OP_SAVE',
    ]) {
      expect(service).toContain(op);
    }
    expect(service).toContain('WorkoutActionReceiver.EXTRA_ITEM_KIND, "draft"');
    expect(service).toContain('WorkoutActionReceiver.EXTRA_DRAFT_OP, op');
    expect(service).toContain('WorkoutActionReceiver.EXTRA_DRAFT_BASE,');
    expect(service).toContain('draft != null ? draft.baseKey : ""');
    expect(service).toContain('WorkoutActionReceiver.EXTRA_WIDGET_ID, widgetId');
    expect(service).toContain('v.setOnClickFillInIntent(viewId, fill)');
    // RemoteViewsService на Android 12+ игнорирует прямые PendingIntent в строках.
    expect(service).not.toContain('setOnClickPendingIntent(');
  });

  it('выбор любого упражнения для ввода прямо в списке: «✎» → pick, строка остаётся open', () => {
    const item = readMain('res/layout/widget_workout_item.xml');
    expect(item).toContain('@+id/w_wo_item_pick');
    expectTapTarget(item, 'w_wo_item_pick');
    expect(service).toContain('attachPickFill(v, name)');
    const pick = between(service, 'private void attachPickFill', 'public RemoteViews getLoadingView');
    expect(pick).toContain('WorkoutActionReceiver.EXTRA_ITEM_KIND, "pick"');
    expect(pick).toContain('WorkoutActionReceiver.EXTRA_WIDGET_ID, widgetId');
    expect(pick).toContain('WorkoutActionReceiver.EXTRA_EXERCISE, name');
    expect(pick).toContain('setOnClickFillInIntent(R.id.w_wo_item_pick, pickFill)');
    const row = between(service, 'Intent rowFill', 'Intent editFill');
    expect(row).toContain('EXTRA_ITEM_KIND, "open"');
    expect(row).toContain('setOnClickFillInIntent(R.id.w_wo_item_root, rowFill)');
  });

  it('getCount включает служебные строки, типовая разметка — 3 layout-а, empty-состояние не ломается', () => {
    expect(service).toContain('int headerCount()');
    expect(service).toContain('Math.min(items.length(), MAX_ITEMS) + headerCount()');
    expect(service).toContain('R.layout.widget_workout_timer');
    expect(service).toContain('getViewTypeCount()');
    expect(service).toContain('return 3;');
    // Таймер доступен и в пустом дне (отдых/нет плана), без строки редактора.
    expect(service).toContain('if (items.length() == 0) return null;');
    const provider = readWidget('WorkoutWidgetProvider.java');
    expect(provider).toContain('boolean showList = count > 0 || timerRowVisible;');
    expect(provider).toContain('WidgetStore.getWorkoutTimerVisible(context, widgetId)');
  });

  it('черновик per-widget: сброс при смене цели, RIR не выдумывается, weight 0 только bodyweight', () => {
    expect(inline).toContain('WidgetStore.getWorkoutDraft(ctx, widgetId)');
    expect(inline).toContain('out.baseKey.equals(saved.optString("baseKey", ""))');
    expect(inline).toContain('out.rirTouched = false;');
    expect(inline).toContain('out.rir = null;');
    expect(inline).toContain('boolean rirMissing = !d.rirTouched || rir == null;');
    // Токен рендера: запоздалый/двойной тап со старой строки — no-op.
    expect(inline).toContain('static final int SAVE_STALE = 5;');
    expect(inline).toContain('static SaveResult saveSet(');
    expect(inline).toContain('String expectedBaseKey');
    expect(inline).toContain(
      'if (expectedBaseKey != null && !expectedBaseKey.isEmpty() && !expectedBaseKey.equals(d.baseKey))',
    );
    expect(inline).toContain('res.code = SAVE_STALE;');
    expect(inline).toContain('(d.weightKg <= 0 && !d.bodyweight)');
    expect(inline).toContain('if (d.reps <= 0 || d.reps > 100)');
    expect(inline).toContain('double weight = round2(Math.max(0, d.weightKg));');
    expect(inline).toContain('WidgetStore.clearWorkoutDraft(ctx, widgetId);');
    expect(inline).toContain('WidgetStore.clearWorkoutSelectedExercise(ctx, widgetId);');
    expect(inline).toContain('WorkoutSnapshot.formatSetFor(snapshot, d.targetWeight, d.targetReps, d.bodyweight)');
    // Первый шаг RIR — явный выбор 0, а не подстановка планового RIR.
    expect(inline).toContain('d.rir = 0;');
    expect(inline).not.toContain('d.rir = d.targetRir');
  });
});

describe('запись подхода из виджета: очередь, RIR и bodyweight', () => {
  const receiver = readWidget('WorkoutActionReceiver.java');
  const actions = readWidget('WorkoutActions.java');
  const inline = readWidget('WorkoutInlineState.java');
  const store = readWidget('WidgetStore.java');

  it('WidgetStore хранит per-widget черновик/выбор/таймер и чистит их при удалении', () => {
    for (const key of [
      'KEY_WORKOUT_DRAFT_PREFIX = "workout_draft_"',
      'KEY_WORKOUT_SELECTED_PREFIX = "workout_selected_"',
      'KEY_WORKOUT_TIMER_VISIBLE_PREFIX = "workout_timer_visible_"',
      'KEY_WORKOUT_TIMER_PRESET_PREFIX = "workout_timer_preset_"',
    ]) {
      expect(store).toContain(key);
    }
    expect(store).toContain('getWorkoutDraft(Context ctx, int widgetId)');
    expect(store).toContain('putWorkoutDraft(Context ctx, int widgetId, JSONObject draft)');
    expect(store).toContain('clearWorkoutDraft(Context ctx, int widgetId)');
    expect(store).toContain('getWorkoutTimerVisible(Context ctx, int widgetId)');
    expect(store).toContain('setWorkoutTimerVisible(Context ctx, int widgetId, boolean visible)');
    expect(store).toContain('getWorkoutTimerPreset(Context ctx, int widgetId, int slot)');
    expect(store).toContain('setWorkoutTimerPreset(Context ctx, int widgetId, int slot, int seconds)');
    expect(store).toContain('clearWorkoutWidgetState(Context ctx, int widgetId)');
    const norm = between(store, 'public static int normalizeWorkoutTimerSeconds', 'clearWorkoutWidgetState');
    expect(norm).toContain('Math.max(15, Math.min(600, v))');
    expect(norm).toContain('Math.round(v / 15f) * 15');
    expect(norm).toContain('Math.max(15, Math.min(600, snapped))');
    const provider = readWidget('WorkoutWidgetProvider.java');
    expect(provider).toContain('public void onDeleted(Context context, int[] appWidgetIds)');
    expect(provider).toContain('WidgetStore.clearWorkoutWidgetState(context, id)');
  });

  it('приёмник: pick/draft/timer/configure обрабатываются, save → WorkoutInlineState.saveSet', () => {
    const handleItem = between(receiver, 'private static void handleItemClick', 'private static void handleSetAdd');
    for (const token of [
      'if ("pick".equals(kind))',
      'if ("draft".equals(kind))',
      'if ("timer".equals(kind))',
      'if ("configure".equals(kind))',
    ]) {
      expect(handleItem).toContain(token);
    }
    expect(handleItem).toContain('if ("add".equals(kind))');
    expect(handleItem).toContain('if ("edit".equals(kind))');
    const draft = between(receiver, 'private static void handleDraft', 'private static void handleTimer');
    expect(draft).toContain('WorkoutInlineState.OP_SAVE.equals(op)');
    expect(draft).toContain('String expectedBase = intent.getStringExtra(EXTRA_DRAFT_BASE)');
    expect(draft).toContain('WorkoutInlineState.saveSet(context, snapshot, widgetId, expectedBase)');
    expect(draft).toContain('WorkoutInlineState.applyOp(context, snapshot, widgetId, op, expectedBase)');
    expect(draft).toContain('WorkoutInlineState.SAVE_STALE');
    expect(draft).toContain('String debounceKey = "draft:" + widgetId;');
    expect(draft).toContain('if (isRecentSave(debounceKey)) return;');
    // Дебаунс ставится только после успешной записи (исправленный повтор не глотается).
    const okBranch = draft.slice(draft.indexOf('res.code == WorkoutInlineState.SAVE_OK'));
    expect(okBranch).toContain('markSaved(debounceKey);');
    expect(draft).toContain('WorkoutInlineState.SAVE_WEIGHT_REQUIRED');
    expect(draft).toContain('WorkoutInlineState.SAVE_REPS_REQUIRED');
    expect(draft).toContain('WorkoutInlineState.SAVE_QUEUE_FULL');
    expect(draft).toContain('nut_qa_toast_set_added_lb');
    const setAdd = between(receiver, 'private static void handleSetAdd', 'private static void handlePick');
    expect(setAdd).toContain('WorkoutActions.enqueueSetAdd(');
    expect(setAdd).toMatch(/null,\s+true,/);
    expect(setAdd).toContain('if (isRecentSave(debounceKey)) return;');
    expect(setAdd).toContain('markSaved(debounceKey);');
    expect(receiver).toContain('SAVE_DEBOUNCE_MS = 700');
    const debounce = receiver.slice(receiver.indexOf('private static synchronized boolean isRecentSave'));
    expect(debounce).toContain('SystemClock.elapsedRealtime() - prev < SAVE_DEBOUNCE_MS');
    expect(debounce).toContain('private static synchronized void markSaved(String key)');
  });

  it('WorkoutActions: измеренный RIR идёт с rirMissing=false, one-tap остаётся «не введён»', () => {
    const enqueue = between(actions, 'static boolean enqueueSetAdd(', 'private static void applyOptimisticSet');
    expect(enqueue).toContain('boolean rirMissing,');
    expect(enqueue).toContain('Integer cleanRir = (rir != null && rir >= 0 && rir <= 10) ? rir : null;');
    expect(enqueue).toContain('boolean missing = rirMissing || cleanRir == null;');
    expect(enqueue).toContain('item.put("rirMissing", true);');
    expect(enqueue).toContain('item.put("rirMissing", false);');
    expect(enqueue).toContain('applyOptimisticSet(ctx, d, name, weight, reps, missing ? null : cleanRir,');
    expect(enqueue).toContain('if (weight <= 0 && !bodyweight) return false;');
    expect(inline).toContain('WorkoutActions.enqueueSetAdd(');
    expect(inline).toContain('d.setNumber,');
    expect(inline).toContain('d.bodyweight,');
    expect(inline).toContain('d.setType,');
    expect(inline).toContain('d.side);');
  });
});

describe('встроенный настраиваемый таймер виджета «Проведение»', () => {
  const info = readMain('res/xml/widget_workout_info.xml');
  const manifest = readMain('AndroidManifest.xml');
  const cfg = readWidget('WidgetWorkoutConfigActivity.java');
  const layout = readMain('res/layout/widget_workout_timer.xml');
  const service = readWidget('WorkoutItemsWidgetService.java');
  const receiver = readWidget('WorkoutActionReceiver.java');
  const timerProvider = readWidget('TimerWidgetProvider.java');

  it('android:configure + зарегистрированная exported Activity настройки экземпляра', () => {
    expect(info).toContain('android:configure="com.healthengine.app.widgets.WidgetWorkoutConfigActivity"');
    expect(info).toContain('android:widgetFeatures="reconfigurable"');
    // API 26–30 не читают targetCell*: дефолт всё равно полный, редактор/таймер видны.
    expect(info).toContain('android:minWidth="250dp"');
    expect(info).toContain('android:minHeight="250dp"');
    expect(info).toContain('android:minResizeWidth="110dp"');
    expect(info).toContain('android:minResizeHeight="110dp"');
    const activity = manifest.match(
      /<activity[^>]*android:name="\.widgets\.WidgetWorkoutConfigActivity"[\s\S]*?<\/activity>/,
    )?.[0];
    expect(activity).toBeTruthy();
    expect(activity).toContain('android:exported="true"');
    expect(activity).toContain('android.appwidget.action.APPWIDGET_CONFIGURE');
    expect(activity).toContain('@string/widget_workout_cfg_title');
    expect(activity).toContain('@style/WidgetQuickAddTheme');
  });

  it('Activity настройки проверяет провайдера, хранит пресеты/видимость per-widget и обновляет строку', () => {
    expect(cfg).toContain('public class WidgetWorkoutConfigActivity extends Activity');
    expect(cfg).toContain('AppWidgetManager.EXTRA_APPWIDGET_ID');
    expect(cfg).toContain('mgr.getAppWidgetInfo(widgetId)');
    expect(cfg).toContain('WorkoutWidgetProvider.class.getName().equals(info.provider.getClassName())');
    expect(cfg).toContain('WidgetStore.getWorkoutTimerVisible(this, widgetId)');
    expect(cfg).toContain('WidgetStore.getWorkoutTimerPreset(this, widgetId, i + 1)');
    expect(cfg).toContain('WidgetStore.setWorkoutTimerVisible(this, widgetId, timerVisible)');
    expect(cfg).toContain('WidgetStore.setWorkoutTimerPreset(this, widgetId, i + 1, presets[i])');
    expect(cfg).toContain('WidgetStore.normalizeWorkoutTimerSeconds(presets[slot] - 15, presets[slot])');
    expect(cfg).toContain('WidgetStore.normalizeWorkoutTimerSeconds(presets[slot] + 15, presets[slot])');
    expect(cfg).toContain('mgr.updateAppWidget(widgetId, WorkoutWidgetProvider.build(this, widgetId))');
    expect(cfg).toContain('mgr.notifyAppWidgetViewDataChanged(widgetId, R.id.w_wo_list)');
    expect(cfg).toContain('setResult(RESULT_OK, result)');
    expect(cfg).toContain('new LinearLayout.LayoutParams(0, dp(48), 1f)');
    expect(cfg).toContain('ScrollView');
  });

  it('строки таймера RU/EN лежат в values/widget_workout_strings.xml', () => {
    const ru = readMain('res/values/widget_workout_strings.xml');
    const en = readMain('res/values-en/widget_workout_strings.xml');
    for (const name of [
      'widget_workout_cfg_title',
      'widget_workout_cfg_timer',
      'widget_workout_cfg_timer_on',
      'widget_workout_cfg_timer_off',
      'widget_workout_cfg_presets',
      'widget_workout_cfg_preset',
      'widget_workout_cfg_hint',
      'widget_workout_cfg_save',
      'widget_workout_cfg_cancel',
      'widget_workout_timer_title',
      'widget_workout_timer_start',
      'widget_workout_timer_pause',
      'widget_workout_timer_reset',
    ]) {
      expect(ru, name).toContain(`name="${name}"`);
      expect(en, name).toContain(`name="${name}"`);
    }
  });

  it('layout таймера: системный Chronometer, 3 пресета, старт/сброс/⚙ — все >= 48dp', () => {
    expect(layout).toContain('<Chronometer');
    expect(layout).toContain('@+id/w_wo_timer_chrono');
    expect(layout).toContain('@+id/w_wo_timer_static');
    for (const id of [
      'w_wo_timer_cfg',
      'w_wo_timer_p1',
      'w_wo_timer_p2',
      'w_wo_timer_p3',
      'w_wo_timer_toggle',
      'w_wo_timer_reset',
    ]) {
      expect(layout).toContain(`@+id/${id}`);
      expectTapTarget(layout, id);
      expect(tapTargetBlock(layout, id)).toContain('android:contentDescription=');
    }
  });

  it('сервис рисует таймер из timer_json per-widget пресетами и шлёт команды fill-in', () => {
    const timerView = between(service, 'private RemoteViews timerView()', 'private void bindTimerFill');
    expect(service).toContain('timerState = WidgetStore.getTimer(ctx);');
    expect(timerView).toContain('JSONObject st = timerState == null ? new JSONObject() : timerState;');
    expect(service).toContain('WidgetStore.getWorkoutTimerVisible(ctx, widgetId)');
    expect(service).toContain('WidgetStore.getWorkoutTimerPreset(ctx, widgetId, slot)');
    expect(timerView).toContain('v.setChronometerCountDown(R.id.w_wo_timer_chrono, true)');
    expect(timerView).toContain('v.setChronometer(R.id.w_wo_timer_chrono,');
    expect(timerView).toContain('WorkoutSnapshot.formatClock(remaining)');
    expect(timerView).toContain('TimerWidgetProvider.CMD_PRESET');
    expect(timerView).toContain('TimerWidgetProvider.CMD_TOGGLE');
    expect(timerView).toContain('TimerWidgetProvider.CMD_RESET');
    expect(timerView).toContain('WorkoutActionReceiver.EXTRA_ITEM_KIND, "configure"');
    const bind = between(service, 'private void bindTimerFill', 'private static String formatTimerShort');
    expect(bind).toContain('WorkoutActionReceiver.EXTRA_ITEM_KIND, "timer"');
    expect(bind).toContain('WorkoutActionReceiver.EXTRA_TIMER_CMD, cmd');
    expect(bind).toContain('WorkoutActionReceiver.EXTRA_TIMER_SECONDS, seconds');
    expect(bind).toContain('setOnClickFillInIntent(viewId, fill)');
  });

  it('команды таймера идут в общий timer_json через TimerWidgetProvider.handleCmd', () => {
    const handleTimer = between(receiver, 'private static void handleTimer', 'private static void handleConfigure');
    expect(handleTimer).toContain('intent.getStringExtra(EXTRA_TIMER_CMD)');
    expect(handleTimer).toContain('intent.getIntExtra(EXTRA_TIMER_SECONDS, 0)');
    expect(handleTimer).toContain('TimerWidgetProvider.handleCmd(context, cmd, seconds)');
    // Ветка timer не делает лишний полный refreshAll (handleCmd обновляет сам).
    const handleItem = between(receiver, 'private static void handleItemClick', 'private static void handleSetAdd');
    const timerBranch = handleItem.slice(handleItem.indexOf('if ("timer".equals(kind))'));
    expect(timerBranch).toContain('return;');
    expect(timerBranch.slice(0, timerBranch.indexOf('return;'))).not.toContain('refreshAll');
    const handleCfg = receiver.slice(receiver.indexOf('private static void handleConfigure'));
    expect(handleCfg).toContain('new Intent(context, WidgetWorkoutConfigActivity.class)');
    expect(handleCfg).toContain('AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId');
    expect(timerProvider).toContain('static void handleCmd(Context context, String cmd, int presetSeconds)');
    expect(timerProvider).toContain(
      'handleCmd(context, intent.getStringExtra(EXTRA_CMD), intent.getIntExtra(EXTRA_SECONDS, 0))',
    );
    expect(timerProvider).toContain('CMD_PRESET.equals(cmd)');
    expect(timerProvider).toContain('CMD_TOGGLE.equals(cmd)');
    expect(timerProvider).toContain('CMD_RESET.equals(cmd)');
    // Команда из отдельного «Таймера»/JS-моста обновляет только встроенную строку.
    const timerUpdate = between(timerProvider, 'public static void updateAll', 'static RemoteViews build');
    expect(timerUpdate).toContain('WorkoutWidgetProvider.refreshEmbeddedTimer(context)');
    expect(timerUpdate).not.toContain('WorkoutWidgetProvider.updateAll(context)');
    expect(readWidget('WorkoutWidgetProvider.java')).toContain(
      'public static void refreshEmbeddedTimer(Context context)',
    );
    expect(readWidget('WorkoutActions.java')).not.toContain('TimerWidgetProvider.updateAll(ctx)');
  });

  it('конец отсчёта: один будильник на endAt снимает running и перерисовывает поверхности', () => {
    expect(timerProvider).toContain('ACTION_EXPIRY = "com.healthengine.app.action.TIMER_EXPIRY"');
    expect(manifest).toContain('com.healthengine.app.action.TIMER_EXPIRY');
    const expiryHandler = between(timerProvider, 'static void handleExpiry', 'static void syncExpiryAlarm');
    expect(expiryHandler).toContain('st.put("running", false);');
    expect(expiryHandler).toContain('st.put("remainingSec", 0);');
    expect(expiryHandler).toContain('st.put("endAt", 0L);');
    expect(expiryHandler).toContain('cancelExpiry(context);');
    expect(expiryHandler).toContain('updateAll(context);');
    const sync = between(timerProvider, 'static void syncExpiryAlarm', 'static void cancelExpiry');
    expect(sync).toContain('AlarmManager.ELAPSED_REALTIME_WAKEUP, endAt, expiryIntent(context)');
    expect(sync).toContain('am.setAndAllowWhileIdle(');
    expect(sync).not.toContain('setExact');
    expect(timerProvider).not.toContain('TIMER_TICK');
    expect(timerProvider).toContain('syncExpiryAlarm(context, st, now);');
    const timerOnUpdate = between(timerProvider, 'public void onUpdate', 'public void onReceive');
    expect(timerOnUpdate).toContain(
      'syncExpiryAlarm(context, WidgetStore.getTimer(context), SystemClock.elapsedRealtime())',
    );
    const bridge = readWidget('WidgetBridgePlugin.java');
    const timerCommand = between(bridge, 'public void timerCommand', 'public void getTimerState');
    expect(timerCommand).toContain('TimerWidgetProvider.syncExpiryAlarm(ctx, st, now);');
    const getTimer = between(bridge, 'public void getTimerState', 'public void getLaunchTarget');
    expect(getTimer).toContain('TimerWidgetProvider.cancelExpiry(ctx);');
  });
});

describe('первый виджет «HE — Тренировка» оставлен как был', () => {
  it('TrainingWidgetProvider/widget_training не получили встроенный редактор и таймер', () => {
    const training = readWidget('TrainingWidgetProvider.java');
    const layout = readMain('res/layout/widget_training.xml');
    const info = readMain('res/xml/widget_training_info.xml');
    expect(existsSync(path.join(root, `${WIDGET_DIR}/TrainingWidgetProvider.java`))).toBe(true);
    for (const src of [training, layout, info]) {
      expect(src).not.toContain('WorkoutInlineState');
      expect(src).not.toContain('WidgetWorkoutConfigActivity');
      expect(src).not.toContain('w_wo_timer');
      expect(src).not.toContain('w_wo_ed_');
    }
    expect(info).not.toContain('android:configure=');
    expect(training).toContain('WidgetStore.KEY_TRAINING');
  });
});
