/**
 * summary-widgets-manifest-static.test.ts — интеграция W2–W4 «Итоги»/«Серия»/«Рекорд»
 * (зона lead): регистрация receiver'ов и конфигурационной Activity в манифесте,
 * мост `syncSummary` → `WidgetStore.KEY_SUMMARY`, `refreshAll`, «12 виджетов»
 * в WidgetsSetupCard и типы/фолбэк в widget-bridge.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const read = (p: string) => readFileSync(p, 'utf8');

describe('W2–W4: манифест, мост и карточка настройки виджетов', () => {
  const manifest = read('android/app/src/main/AndroidManifest.xml');

  it('манифест регистрирует 3 receiver с APPWIDGET_UPDATE и своими info XML', () => {
    for (const [provider, info] of [
      ['SummaryWidgetProvider', 'widget_summary_info'],
      ['StreakWidgetProvider', 'widget_summary_streak_info'],
      ['RecordWidgetProvider', 'widget_summary_record_info'],
    ]) {
      const re = new RegExp(`<receiver[^>]*android:name="\\.widgets\\.${provider}"[\\s\\S]*?</receiver>`);
      const block = manifest.match(re)?.[0] || '';
      expect(block, provider).toContain('android.appwidget.action.APPWIDGET_UPDATE');
      expect(block, provider).toContain(`@xml/${info}`);
      expect(block, provider).toContain('android:exported="false"');
    }
  });

  it('манифест регистрирует WidgetSummaryConfigActivity (APPWIDGET_CONFIGURE, exported)', () => {
    const m = manifest.match(
      /<activity[^>]*android:name="\.widgets\.WidgetSummaryConfigActivity"[\s\S]*?<\/activity>/,
    )?.[0];
    expect(m).toBeTruthy();
    expect(m).toContain('android:exported="true"');
    expect(m).toContain('android.appwidget.action.APPWIDGET_CONFIGURE');
    expect(m).toContain('@string/widget_summary_cfg_title');
  });

  it('строки лейблов receivers есть в RU и EN values', () => {
    const ru = read('android/app/src/main/res/values/widget_summary_strings.xml');
    const en = read('android/app/src/main/res/values-en/widget_summary_strings.xml');
    for (const name of [
      'widget_summary_label',
      'widget_summary_streak_label',
      'widget_summary_record_label',
      'widget_summary_cfg_title',
    ]) {
      expect(ru, name).toContain(`name="${name}"`);
      expect(en, name).toContain(`name="${name}"`);
    }
  });

  it('WidgetStore: KEY_SUMMARY = "summary_json"; WidgetBridgePlugin: syncSummary + provider/target + updateAll', () => {
    const store = read('android/app/src/main/java/com/healthengine/app/widgets/WidgetStore.java');
    expect(store).toMatch(/KEY_SUMMARY\s*=\s*"summary_json"/);
    const plugin = read('android/app/src/main/java/com/healthengine/app/widgets/WidgetBridgePlugin.java');
    expect(plugin).toContain('@PluginMethod\n    public void syncSummary(PluginCall call)');
    expect(plugin).toContain('WidgetStore.putJson(ctx, WidgetStore.KEY_SUMMARY, obj)');
    expect(plugin).toContain('SummaryWidgetProvider.updateAll(ctx)');
    expect(plugin).toContain('StreakWidgetProvider.updateAll(ctx)');
    expect(plugin).toContain('RecordWidgetProvider.updateAll(ctx)');
    for (const kind of ['summary', 'streak', 'record']) {
      expect(plugin).toContain(`if ("${kind}".equals(kind)) return`);
    }
    // Битый вход из JS не роняет мост: массивы копируются с лимитом, weekPr — null-safe.
    expect(plugin).toContain('copyJsonArray(weeks, 12)');
    expect(plugin).toContain('copyJsonArray(days, 90)');
    expect(plugin).toContain('copyJsonArray(prs, 5)');
    expect(plugin).toContain('copyJsonArray(order, 40)');
    expect(plugin).toContain('obj.put("weekPr", JSONObject.NULL)');
  });

  it('JS-мост: WidgetKind и syncSummaryWidget → p.syncSummary + fallback summary', () => {
    const bridge = read('src/core/widget-bridge.ts');
    expect(bridge).toMatch(/export type WidgetKind =[\s\S]*'summary'[\s\S]*'streak'[\s\S]*'record'/);
    expect(bridge).toContain('syncSummary(o: SummaryWidgetSnapshot)');
    expect(bridge).toContain('await p.syncSummary(payload)');
    expect(bridge).toContain("fbSnapshot('summary', payload)");
    // Клипы: 12 недель, 90 дней, 5 PR, 40 упражнений, без NaN в числах.
    expect(bridge).toContain('.slice(-12)');
    expect(bridge).toContain('.slice(-90)');
    expect(bridge).toContain('.slice(0, 5)');
    expect(bridge).toContain('order.length >= 40');
  });

  it('WidgetsSetupCard: три новых виджета RU/EN и счётчик «12 виджетов»', () => {
    const card = read('src/ui/native/WidgetsSetupCard.tsx');
    for (const kind of ["kind: 'summary'", "kind: 'streak'", "kind: 'record'"]) {
      const count = card.split(kind).length - 1;
      expect(count, kind).toBe(2); // RU + EN
    }
    expect(card).toContain('12 виджетов');
    expect(card).toContain('12 widgets');
    expect(card).toContain("name: 'Итоги'");
    expect(card).toContain("name: 'Серия'");
    expect(card).toContain("name: 'Рекорд'");
    expect(card).not.toContain('9 виджетов');
    expect(card).not.toContain('9 widgets');
  });

  it('widget-sync: collectSummary/pushSummaryWidget участвуют в syncAllWidgets и после дрена', () => {
    const sync = read('src/ui/native/widget-sync.ts');
    expect(sync).toContain('export function collectSummary()');
    expect(sync).toContain('export function pushSummaryWidget()');
    expect(sync).toContain('const sum = collectSummary();');
    expect(sync).toContain('syncSummaryWidget(sum).catch(() => false)');
    // Разминка не попадает в объём/e1RM/PR; даты — локальные ISO.
    expect(sync).toContain("=== 'warmup'");
  });

  it('честность W2/W3: нулевые дни не считаются данными; месяц якорится к сегодня; цель 0 допустима', () => {
    const summary = read('android/app/src/main/java/com/healthengine/app/widgets/SummaryWidgetProvider.java');
    expect(summary).toContain('m.hasDays = !m.days.isEmpty() && anyActivity');
    expect(summary).toContain('if (dSessions > 0 || dSets > 0 || dVolume > 0.0) anyActivity = true');
    expect(summary).toContain('w.curStart = t.withDayOfMonth(1)');
    expect(summary).not.toContain('LocalDate anchor = lastDate');
    const sync = read('src/ui/native/widget-sync.ts');
    expect(sync).toContain('function summaryWeeklyGoal()');
    expect(sync).toContain('loadTrainingProfile()');
    expect(sync).toContain('goalSessionsPerWeek: Math.max(0, Math.min(7, goal))');
    // Сегодня не считается «отдыхом» до окончания дня.
    expect(sync).toContain('if (addDaysIso(curMon, i) < today) completedDays += 1;');
  });

  it('widget-push: завершение тренировки обновляет и summary_json (опционально к мокам)', () => {
    const push = read('src/ui/screens/SRCBBScreen_parts/session-player/widget-push.ts');
    expect(push).toContain('pushSummaryWidget');
    expect(push).toContain("typeof pushSummary === 'function'");
  });

  it('W2/W3/W4 deep-link: тап ведёт в «Итоги» на периоде экземпляра / в лист упражнения', () => {
    const store = read('android/app/src/main/java/com/healthengine/app/widgets/WidgetStore.java');
    expect(store).toMatch(/TARGET_TRAINING_SUMMARY\s*=\s*"training_summary"/);
    expect(store).toMatch(/TARGET_TRAINING_EXERCISE\s*=\s*"training_exercise"/);
    expect(store).toMatch(/EXTRA_SUMMARY_PERIOD\s*=\s*"summary_period"/);
    expect(store).toContain('consumeLaunchSummaryPeriod');
    expect(store).toMatch(/clearLaunchMeta[\s\S]*KEY_LAUNCH_SUMMARY_PERIOD/);

    const main = read('android/app/src/main/java/com/healthengine/app/MainActivity.java');
    expect(main).toContain('EXTRA_SUMMARY_PERIOD');
    expect(main).toContain('setLaunchSummaryPeriod');

    const plugin = read('android/app/src/main/java/com/healthengine/app/widgets/WidgetBridgePlugin.java');
    expect(plugin).toContain('ret.put("summaryPeriod"');
    expect(plugin).toContain('WidgetStore.TARGET_TRAINING_SUMMARY');
    expect(plugin).toContain('WidgetStore.TARGET_TRAINING_EXERCISE');

    const training = read('android/app/src/main/java/com/healthengine/app/widgets/TrainingWidgetProvider.java');
    expect(training).toContain('static PendingIntent openAppSummary');
    expect(training).toContain('static PendingIntent openAppExercise');
    expect(training).toContain('static int widgetCode');
    expect(training).toContain('base * 100000 + (widgetId & 0xFFFF)');

    const summary = read('android/app/src/main/java/com/healthengine/app/widgets/SummaryWidgetProvider.java');
    expect(summary).toContain('TrainingWidgetProvider.openAppSummary(context, period,');
    expect(summary).toContain('TrainingWidgetProvider.widgetCode(PI_OPEN, widgetId)');
    const streak = read('android/app/src/main/java/com/healthengine/app/widgets/StreakWidgetProvider.java');
    expect(streak).toContain('openAppSummary(context, SummaryWidgetProvider.PERIOD_WEEK,');
    expect(streak).toContain('TrainingWidgetProvider.widgetCode(PI_OPEN, widgetId)');
    const record = read('android/app/src/main/java/com/healthengine/app/widgets/RecordWidgetProvider.java');
    expect(record).toContain('TrainingWidgetProvider.openAppExercise(context, name, openCode)');
    expect(record).toContain(
      'TrainingWidgetProvider.openAppSummary(context, SummaryWidgetProvider.PERIOD_WEEK, openCode)',
    );
    expect(record).toContain('TrainingWidgetProvider.widgetCode(PI_OPEN, widgetId)');

    const bridge = read('src/core/widget-bridge.ts');
    expect(bridge).toContain("| 'training_summary'");
    expect(bridge).toContain("| 'training_exercise'");
    expect(bridge).toContain('mapWidgetSummaryPeriod');
    const trainingScreen = read('src/ui/screens/TrainingScreen.tsx');
    expect(trainingScreen).toContain("initialSubTab === 'results'");
    expect(trainingScreen).toContain("initialSubTab === 'results' ? 'results'");
    const hub = read('src/ui/screens/TrainingScreen_parts/DiarySummaryHub.tsx');
    expect(hub).toContain('peekSummaryPeriodDeepLink');
    expect(hub).toContain('peekExerciseSheetDeepLink');
    const app = read('src/App.tsx');
    expect(app).toContain('storeSummaryPeriodDeepLink');
    expect(app).toContain('storeExerciseSheetDeepLink');
    expect(app).toContain("go('training', 'results')");
    const deepLink = read('src/core/widget-deep-link.ts');
    expect(deepLink).toContain("'he:summary-open-period'");
    expect(deepLink).toContain("'he:exercise-sheet-open'");
    expect(deepLink).toContain('WIDGET_DEEP_LINK_TTL_MS');
  });

  it('units/тема: мост пишет units в 3 снапшота, widget-sync берёт единицы профиля', () => {
    const plugin = read('android/app/src/main/java/com/healthengine/app/widgets/WidgetBridgePlugin.java');
    expect(plugin).toContain('private static String cleanUnits(String raw)');
    expect((plugin.match(/obj\.put\("units", cleanUnits\(call\.getString\("units", ""\)\)\);/g) || []).length).toBe(3);
    const sync = read('src/ui/native/widget-sync.ts');
    expect(sync).toContain('const units = getProfileUnits();');
    expect(sync).toContain('formatTonnage(activeSummary.volumeKg, units)');
    expect(sync).toContain('formatSetReps(current.targetWeight, current.targetReps, units)');
    expect(sync).toContain('fmtSummarySet(stat.bestSetWeight, stat.bestSetReps, units)');
    expect(sync).toContain('weekPr = {');
    expect(sync).toContain('units,');
    const bridge = read('src/core/widget-bridge.ts');
    expect(bridge).toContain("units: 'metric' | 'imperial'");
    expect(bridge).toContain("units: input.units === 'imperial' ? 'imperial' : 'metric'");
    expect(bridge).toContain('routineToday?: string');
    const training = read('android/app/src/main/java/com/healthengine/app/widgets/TrainingWidgetProvider.java');
    expect(training).toContain('widget_training_routine_today');
  });

  it('свежесть: updatedAt снапшота → «обновлено HH:MM» в accessibility W2/W3/W4 (RU/EN)', () => {
    const summary = read('android/app/src/main/java/com/healthengine/app/widgets/SummaryWidgetProvider.java');
    expect(summary).toContain('m.updatedAt = Math.max(0L, raw.optLong("updatedAt", 0L))');
    expect(summary).toContain('static String updatedSuffix');
    expect(summary).toContain('static String withUpdated');
    expect(summary).toContain('widget_summary_updated_fmt');
    expect(summary).toContain('withUpdated(context, m,');
    for (const f of ['StreakWidgetProvider.java', 'RecordWidgetProvider.java']) {
      const src = read(`android/app/src/main/java/com/healthengine/app/widgets/${f}`);
      expect(src, f).toContain('SummaryWidgetProvider.withUpdated(context, m,');
    }
    // Мост сохраняет JS updatedAt (время сбора), а не время доставки.
    const plugin = read('android/app/src/main/java/com/healthengine/app/widgets/WidgetBridgePlugin.java');
    expect(plugin).toContain('call.getData().opt("updatedAt")');
    const ru = read('android/app/src/main/res/values/widget_summary_strings.xml');
    const en = read('android/app/src/main/res/values-en/widget_summary_strings.xml');
    expect(ru).toMatch(/name="widget_summary_updated_fmt">обновлено %1\$s</);
    expect(en).toMatch(/name="widget_summary_updated_fmt">updated %1\$s</);
  });
});
