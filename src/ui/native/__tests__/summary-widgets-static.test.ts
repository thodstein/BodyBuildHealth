/**
 * summary-widgets-static.test.ts — структурные проверки нативных виджетов
 * «Итоги» (W2), «Серия» (W3), «Рекорд» (W4) и их per-widget конфигурации
 * (docs/WORKOUT-DIARY-WIDGET-TOP-PLAN-2026-12.md, п. 3.2/3.5).
 *
 * Без Android SDK: читаем Java/XML-исходники и проверяем контракт
 * `summary_json`, ключи `summary_metric_`/`summary_period_`/`summary_exercise_`,
 * `android:configure`, ресурсы/токены и размеры кнопок ≥48dp.
 */
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const read = (rel: string) => readFileSync(path.join(root, rel), 'utf8');
const exists = (rel: string) => existsSync(path.join(root, rel));
const JAVA = 'android/app/src/main/java/com/healthengine/app/widgets';
const RES = 'android/app/src/main/res';

const SUMMARY = `${JAVA}/SummaryWidgetProvider.java`;
const STREAK = `${JAVA}/StreakWidgetProvider.java`;
const RECORD = `${JAVA}/RecordWidgetProvider.java`;
const CONFIG = `${JAVA}/WidgetSummaryConfigActivity.java`;
const STRINGS_RU = `${RES}/values/widget_summary_strings.xml`;
const STRINGS_EN = `${RES}/values-en/widget_summary_strings.xml`;

const LAYOUT_SUMMARY = `${RES}/layout/widget_summary.xml`;
const LAYOUT_STREAK = `${RES}/layout/widget_summary_streak.xml`;
const LAYOUT_STREAK_LIGHT = `${RES}/layout/widget_summary_streak_light.xml`;
const LAYOUT_RECORD = `${RES}/layout/widget_summary_record.xml`;
const INFO_SUMMARY = `${RES}/xml/widget_summary_info.xml`;
const INFO_STREAK = `${RES}/xml/widget_summary_streak_info.xml`;
const INFO_RECORD = `${RES}/xml/widget_summary_record_info.xml`;

const stringNames = (xml: string): string[] => [...xml.matchAll(/<string\s+name="([^"]+)"/g)].map((m) => m[1]).sort();

const colorNames = (xml: string): string[] => [...xml.matchAll(/<color\s+name="([^"]+)"/g)].map((m) => m[1]);

const REQUIRED_IDS = [
  'w_sum_root',
  'w_sum_title',
  'w_sum_period',
  'w_sum_d0',
  'w_sum_d1',
  'w_sum_d2',
  'w_sum_d3',
  'w_sum_d4',
  'w_sum_d5',
  'w_sum_d6',
  'w_sum_today',
  'w_sum_value',
  'w_sum_sub',
  'w_sum_pr',
  'w_sum_streak',
  'w_stk_root',
  'w_stk_title',
  'w_stk_streak',
  'w_stk_goal',
  'w_stk_progress',
  'w_stk_week',
  'w_stk_w0',
  'w_stk_w1',
  'w_stk_w2',
  'w_stk_w3',
  'w_stk_w4',
  'w_stk_w5',
  'w_stk_w6',
  'w_stk_w7',
  'w_rec_root',
  'w_rec_title',
  'w_rec_name',
  'w_rec_e1rm',
  'w_rec_best',
  'w_rec_last',
  'w_rec_delta',
];

describe('виджеты-сводка W2–W4: нативные контракты Android', () => {
  it('3 провайдера extends AppWidgetProvider, public static updateAll, безопасный try/catch и WidgetStyle', () => {
    const providers = [
      { file: SUMMARY, cls: 'SummaryWidgetProvider', root: 'w_sum_root', layout: 'widget_summary', kind: 'summary' },
      {
        file: STREAK,
        cls: 'StreakWidgetProvider',
        root: 'w_stk_root',
        layout: 'widget_summary_streak',
        kind: 'streak',
      },
      {
        file: RECORD,
        cls: 'RecordWidgetProvider',
        root: 'w_rec_root',
        layout: 'widget_summary_record',
        kind: 'record',
      },
    ];
    for (const p of providers) {
      expect(exists(p.file), p.file).toBe(true);
      const src = read(p.file);
      expect(src).toContain(`public class ${p.cls} extends AppWidgetProvider`);
      expect(src).toContain('public void onUpdate(Context context, AppWidgetManager mgr, int[] ids)');
      expect(src).toContain('public static void updateAll(Context context)');
      expect(src).toContain(`new ComponentName(context, ${p.cls}.class)`);
      expect(src).toContain('mgr.getAppWidgetIds(cn)');
      expect(src).toContain('mgr.updateAppWidget(id,');
      expect(src).toContain(`WidgetStyle.applyThemed(context, v, R.id.${p.root},`);
      expect(src).toContain('getTheme(context, widgetId)');
      expect(src).toContain(`"${p.kind}"`);
      expect(src).not.toContain(`WidgetStyle.apply(context, v, R.id.${p.root})`);
      expect(src).toContain(`R.layout.${p.layout}`);
      expect(src).toContain('R.id.' + p.root);
      expect(src).toMatch(/try \{/);
      expect(src).toMatch(/catch \(Exception ignored\)/);
      // Пакет и импорты — как у остальных виджетов.
      expect(src).toContain('package com.healthengine.app.widgets;');
      expect(src).toContain('import android.appwidget.AppWidgetProvider;');
      expect(src).toContain('import android.widget.RemoteViews;');
    }
  });

  it('тап по корню открывает deep-link (W2/W3 → «Итоги», W4 → лист упражнения), PendingIntent 150+ (вне 11–86)', () => {
    const providers = [
      {
        file: SUMMARY,
        code: 150,
        call: 'TrainingWidgetProvider.openAppSummary(context, period,',
        perWidget: 'TrainingWidgetProvider.widgetCode(PI_OPEN, widgetId)',
      },
      {
        file: STREAK,
        code: 151,
        call: 'TrainingWidgetProvider.openAppSummary(context, SummaryWidgetProvider.PERIOD_WEEK,',
        perWidget: 'TrainingWidgetProvider.widgetCode(PI_OPEN, widgetId)',
      },
      {
        file: RECORD,
        code: 152,
        call: 'TrainingWidgetProvider.openAppExercise(context, name, openCode)',
        perWidget: 'TrainingWidgetProvider.widgetCode(PI_OPEN, widgetId)',
      },
    ];
    for (const p of providers) {
      const src = read(p.file);
      expect(src).toContain(`PI_OPEN = ${p.code}`);
      expect(src).toContain('v.setOnClickPendingIntent(R.id.');
      expect(src).toContain(p.call);
      expect(src).toContain(p.perWidget);
      expect(src).not.toContain('TrainingWidgetProvider.openApp(context, WidgetStore.TARGET_TRAINING');
      // Общий PI_OPEN не передаётся напрямую: иначе два экземпляра делят один PendingIntent.
      expect(src).not.toMatch(/openApp(?:Summary|Exercise)\([^)]*PI_OPEN\)/);
      // Не переиспользуем requestCode существующих виджетов (11–86).
      expect(src).not.toMatch(
        /PendingIntent\.get(?:Activity|Broadcast)\([^)]*,\s*(?:[1-9]|1\d|2\d|3\d|4\d|5\d|6\d|7\d|8[0-6])\s*,/,
      );
    }
  });

  it('SummaryWidgetProvider читает summary_json и агрегирует дни по метрике/периоду без выдуманных нулей', () => {
    const src = read(SUMMARY);
    expect(src).toContain('KEY_SUMMARY = "summary_json"');
    expect(src).toContain('KEY_METRIC_PREFIX = "summary_metric_"');
    expect(src).toContain('KEY_PERIOD_PREFIX = "summary_period_"');
    expect(src).toContain('METRIC_SESSIONS = "sessions"');
    expect(src).toContain('METRIC_VOLUME = "volume"');
    expect(src).toContain('METRIC_SETS = "sets"');
    for (const period of ['"week"', '"7d"', '"month"', '"30d"', '"90d"']) {
      expect(src).toContain(period);
    }
    expect(src).toContain('WidgetStore.getJson(context, KEY_SUMMARY)');
    expect(src).toContain('optJSONArray("days")');
    expect(src).toContain('optJSONObject("weekPr")');
    expect(src).toContain('nonNegInt(o, "sessions")');
    expect(src).toContain('nonNegInt(o, "sets")');
    expect(src).toContain('nonNegDouble(o, "volumeKg")');
    expect(src).toContain('goalSessionsPerWeek');
    expect(src).toContain('streakWeeks');
    // Периоды: неделя пн–вс (mondayOf), месяц — календарный месяц последней даты,
    // 90d — окно без базы, дельта к предыдущему окну.
    expect(src).toContain('mondayOf(today)');
    expect(src).toContain('lastDate');
    expect(src).toContain('.withDayOfMonth(1)');
    expect(src).toContain('t.minusDays(89)');
    expect(src).toMatch(/PERIOD_90D\.equals\(p\)\)\s*\{[\s\S]*?w\.hasPrev = false;/);
    expect(src).toContain('widget_summary_delta_no_base');
    expect(src).toContain('widget_summary_delta_no_data');
    expect(src).toContain('widget_summary_delta_same');
    expect(src).toContain('widget_summary_delta_up');
    // Метрики: сессии с целью 3/4, тоннаж 1 234 кг / 12.4 т, подходы, пустое состояние.
    expect(src).toContain('widget_summary_sessions_goal');
    expect(src).toContain('formatVolume');
    expect(src).toContain('widget_summary_volume_kg');
    expect(src).toContain('widget_summary_volume_t');
    expect(src).toContain('Locale.US, "%.1f"');
    expect(src).toContain('NutritionWidgetProvider.formatNum');
    expect(src).toContain('widget_summary_empty');
    expect(src).toContain('widget_summary_no_pr');
    expect(src).toContain('widget_summary_streak_fmt');
    expect(src).toContain('m.hasDays');
    // Без сырых hex-цветов в провайдере — только R.color.* и тематический резолвер.
    expect(src).not.toMatch(/0xFF[0-9A-Fa-f]{6}/);
    expect(src).toContain('R.color.widget_accent');
    expect(src).toContain('WidgetStyle.resolveToken(');
  });

  it('Summary layout: корень w_sum_root, полоса w_sum_d0..6, today, метрика, дельта, PR, серия', () => {
    const xml = read(LAYOUT_SUMMARY);
    for (const id of REQUIRED_IDS.filter((x) => x.startsWith('w_sum_'))) {
      expect(xml).toContain(`android:id="@+id/${id}"`);
    }
    expect(xml).toContain('android:background="@drawable/widget_bg"');
    expect(xml).toContain('@string/widget_summary_title');
    expect(xml).toContain('@string/widget_summary_no_pr');
    expect(xml).toContain('android:text="@string/widget_summary_dash"');
    for (let i = 0; i <= 6; i++) {
      expect(read(SUMMARY)).toContain(`R.id.w_sum_d${i}`);
    }
    expect(read(SUMMARY)).toContain('R.id.w_sum_today');
    expect(read(SUMMARY)).toContain('R.id.w_sum_value');
    expect(read(SUMMARY)).toContain('R.id.w_sum_sub');
    expect(read(SUMMARY)).toContain('R.id.w_sum_pr');
    expect(read(SUMMARY)).toContain('R.id.w_sum_streak');
  });

  it('Streak: серия, цель недели ProgressBar (max=max(1,goal), progress=min(goal, week)), дни, 8 точек', () => {
    const src = read(STREAK);
    const xml = read(LAYOUT_STREAK);
    for (const id of REQUIRED_IDS.filter((x) => x.startsWith('w_stk_'))) {
      expect(xml).toContain(`android:id="@+id/${id}"`);
    }
    expect(xml).toContain('<ProgressBar');
    expect(xml).toContain('android:id="@+id/w_stk_progress"');
    expect(xml).toContain('@color/widget_accent');
    expect(xml).toContain('@color/widget_muted');
    expect(xml).toContain('android:background="@drawable/widget_bg"');
    expect(src).toContain('SummaryWidgetProvider.parse(context)');
    expect(src).toContain('Math.max(1, goal)');
    expect(src).toContain('Math.min(goal,');
    expect(src).toContain('weekSessions(m, monday)');
    expect(src).toContain('R.id.w_stk_progress');
    expect(src).toContain('widget_summary_streak_fmt');
    expect(src).toContain('widget_summary_streak_goal_fmt');
    expect(src).toContain('widget_summary_streak_week_fmt');
    expect(src).toContain('optJSONArray("weeks")');
    expect(src).toContain('weeklySessionsFromDays');
    for (let i = 0; i <= 7; i++) {
      expect(src).toContain(`R.id.w_stk_w${i}`);
    }
    expect(src).toContain('m.hasDays');
    expect(src).toContain('widget_summary_empty');
    expect(src).not.toMatch(/0xFF[0-9A-Fa-f]{6}/);
  });

  it('Streak light-layout для API 26–30: те же ID, светлые ProgressBar/текст, выбор по light && SDK_INT < 31', () => {
    expect(exists(LAYOUT_STREAK_LIGHT)).toBe(true);
    const baseXml = read(LAYOUT_STREAK);
    const lightXml = read(LAYOUT_STREAK_LIGHT);
    const idsOf = (xml: string) => [...xml.matchAll(/android:id="@\+id\/([a-z0-9_]+)"/g)].map((m) => m[1]);
    expect(idsOf(lightXml)).toEqual(idsOf(baseXml));
    expect(idsOf(lightXml).length).toBeGreaterThanOrEqual(15);
    expect(idsOf(lightXml).every((id) => id.startsWith('w_stk_'))).toBe(true);
    expect(lightXml).toContain('android:background="@drawable/widget_bg_light"');
    expect(lightXml).toContain('android:progressTint="@color/widget_light_accent"');
    expect(lightXml).toContain('android:progressBackgroundTint="@color/widget_light_track"');
    expect(lightXml).toContain('android:textColor="@color/widget_light_accent"');
    expect(lightXml).toContain('android:textColor="@color/widget_light_text_strong"');
    expect(lightXml).toContain('android:textColor="@color/widget_light_text"');
    expect(lightXml).toContain('android:textColor="@color/widget_light_muted"');
    for (const dark of [
      '@color/widget_accent',
      '@color/widget_muted',
      '@color/widget_text',
      '@color/widget_text_strong',
      '@color/widget_summary_track',
      '@drawable/widget_bg"',
    ]) {
      expect(lightXml, dark).not.toContain(dark);
    }
    const themeColors = new Set(colorNames(read(`${RES}/values/widget_theme_colors.xml`)));
    for (const name of [...lightXml.matchAll(/@color\/([a-z0-9_]+)/g)].map((m) => m[1])) {
      expect(themeColors.has(name), `light layout color ${name}`).toBe(true);
    }
    expect(lightXml).not.toMatch(/="#[0-9A-Fa-f]{3,8}"/);
    expect(lightXml.match(/android:(?:text|hint|contentDescription)="[^"]*[А-Яа-яЁё][^"]*"/g) || []).toEqual([]);

    const src = read(STREAK);
    expect(src).toContain('import android.os.Build;');
    expect(src).toContain('R.layout.widget_summary_streak_light');
    const build = src.slice(src.indexOf('static RemoteViews build'), src.indexOf('private static void bind'));
    expect(build).toContain('int layoutRes = light && Build.VERSION.SDK_INT < 31');
    expect(build).toContain('? R.layout.widget_summary_streak_light');
    expect(build).toContain(': R.layout.widget_summary_streak;');
    expect(build).toContain('new RemoteViews(context.getPackageName(), layoutRes)');
    // API >= 31 и dark остаются на обычном layout (tint прогресса — в applyThemed).
    expect(src).toContain('WidgetStyle.applyThemed(context, v, R.id.w_stk_root, theme, "streak")');
  });

  it('Record: упражнение per-widget, поля e1RM/best/last/delta, «—» и «нет базы» без выдуманных нулей', () => {
    const src = read(RECORD);
    const xml = read(LAYOUT_RECORD);
    for (const id of REQUIRED_IDS.filter((x) => x.startsWith('w_rec_'))) {
      expect(xml).toContain(`android:id="@+id/${id}"`);
    }
    expect(xml).toContain('android:background="@drawable/widget_bg"');
    expect(xml).toContain('@string/widget_summary_rec_dash');
    expect(src).toContain('KEY_EXERCISE_PREFIX = "summary_exercise_"');
    expect(src).toContain('WidgetStore.prefs(ctx).getString(KEY_EXERCISE_PREFIX + widgetId');
    expect(src).toContain('putString(KEY_EXERCISE_PREFIX + widgetId');
    expect(src).toContain('resolveExercise');
    expect(src).toContain('exerciseOrder');
    expect(src).toContain('optJSONObject("exercises")');
    expect(src).toContain('exercises.optJSONObject(name)');
    expect(src).toContain('finiteDouble(ex, "bestE1rm")');
    expect(src).toContain('finiteDouble(ex, "bestWeight")');
    expect(src).toContain('finiteDouble(ex, "delta4wKg")');
    expect(src).toContain('str(ex, "bestSet")');
    expect(src).toContain('str(ex, "lastDate")');
    expect(src).toContain('str(ex, "lastSet")');
    expect(src).toContain('widget_summary_rec_dash');
    expect(src).toContain('widget_summary_rec_no_base');
    expect(src).toContain('widget_summary_rec_delta_fmt');
    expect(src).toContain('widget_summary_empty');
    // Никаких нулей по умолчанию для отсутствующих полей: читаем через finiteDouble (null при отсутствии).
    expect(src).not.toContain('optDouble("bestE1rm", 0');
    expect(src).not.toContain('optDouble("delta4wKg", 0');
    expect(src).toContain('exerciseNames');
    expect(src).not.toMatch(/0xFF[0-9A-Fa-f]{6}/);
  });

  it('3 info XML с android:configure, размерами и обязательными атрибутами', () => {
    const infos = [
      {
        file: INFO_SUMMARY,
        layout: 'widget_summary',
        desc: 'widget_summary_desc',
        minW: '250dp',
        cellW: '4',
      },
      {
        file: INFO_STREAK,
        layout: 'widget_summary_streak',
        desc: 'widget_summary_streak_desc',
        minW: '110dp',
        cellW: '2',
      },
      {
        file: INFO_RECORD,
        layout: 'widget_summary_record',
        desc: 'widget_summary_record_desc',
        minW: '110dp',
        cellW: '2',
      },
    ];
    for (const info of infos) {
      expect(exists(info.file), info.file).toBe(true);
      const xml = read(info.file);
      expect(xml).toContain('android:configure="com.healthengine.app.widgets.WidgetSummaryConfigActivity"');
      expect(xml).toContain(`android:initialLayout="@layout/${info.layout}"`);
      expect(xml).toContain(`android:previewLayout="@layout/${info.layout}"`);
      expect(xml).toContain(`android:description="@string/${info.desc}"`);
      expect(xml).toContain(`android:minWidth="${info.minW}"`);
      expect(xml).toContain('android:minHeight="110dp"');
      expect(xml).toContain(`android:targetCellWidth="${info.cellW}"`);
      expect(xml).toContain('android:targetCellHeight="2"');
      expect(xml).toContain('android:resizeMode="horizontal|vertical"');
      expect(xml).toContain('android:updatePeriodMillis="1800000"');
      expect(xml).toContain('android:widgetCategory="home_screen"');
    }
  });

  it('WidgetSummaryConfigActivity: провайдер по getAppWidgetInfo, ключи, без Spinner, кнопки ≥48dp, a11y', () => {
    expect(exists(CONFIG), CONFIG).toBe(true);
    const cfg = read(CONFIG);
    expect(cfg).toContain('public class WidgetSummaryConfigActivity extends Activity');
    expect(cfg).toContain('AppWidgetManager.EXTRA_APPWIDGET_ID');
    expect(cfg).toContain('mgr.getAppWidgetInfo(widgetId)');
    expect(cfg).toContain('info.provider.getClassName()');
    expect(cfg).toContain('SummaryWidgetProvider.class.getName()');
    expect(cfg).toContain('StreakWidgetProvider.class.getName()');
    expect(cfg).toContain('RecordWidgetProvider.class.getName()');
    // Сохранение настроек по widgetId и перерисовка соответствующего провайдера.
    expect(cfg).toContain('SummaryWidgetProvider.getMetric(this, widgetId)');
    expect(cfg).toContain('SummaryWidgetProvider.getPeriod(this, widgetId)');
    expect(cfg).toContain('SummaryWidgetProvider.setMetric(this, widgetId');
    expect(cfg).toContain('SummaryWidgetProvider.setPeriod(this, widgetId');
    expect(cfg).toContain('RecordWidgetProvider.getExercise(this, widgetId)');
    expect(cfg).toContain('RecordWidgetProvider.setExercise(this, widgetId');
    expect(cfg).toContain('SummaryWidgetProvider.updateAll(this)');
    expect(cfg).toContain('StreakWidgetProvider.updateAll(this)');
    expect(cfg).toContain('RecordWidgetProvider.updateAll(this)');
    expect(cfg).toContain('setResult(RESULT_CANCELED)');
    expect(cfg).toContain('setResult(RESULT_OK, result)');
    expect(cfg).toContain('result.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId)');
    // Ключи per-widget (в провайдерах/активити).
    const allJava = read(SUMMARY) + read(RECORD) + cfg;
    for (const key of ['summary_metric_', 'summary_period_', 'summary_exercise_']) {
      expect(allJava).toContain(key);
    }
    // Метрики/периоды/упражнения и «Готово» для серии.
    expect(cfg).toContain('METRIC_SESSIONS');
    expect(cfg).toContain('METRIC_VOLUME');
    expect(cfg).toContain('METRIC_SETS');
    expect(cfg).toContain('PERIOD_WEEK');
    expect(cfg).toContain('PERIOD_7D');
    expect(cfg).toContain('PERIOD_MONTH');
    expect(cfg).toContain('PERIOD_30D');
    expect(cfg).toContain('PERIOD_90D');
    expect(cfg).toContain('widget_summary_cfg_ready');
    expect(cfg).toContain('widget_summary_cfg_exercise_empty');
    expect(cfg).toContain('widget_summary_cfg_streak_hint');
    // Без Spinner/select: только программные TextView-чипы в ScrollView.
    expect(cfg).not.toContain('Spinner');
    expect(cfg).toContain('ScrollView');
    expect(cfg).toContain('setContentDescription');
    expect(cfg).toContain('widget_summary_cfg_selected');
    expect(cfg).toContain('R.drawable.widget_chip_on');
    expect(cfg).toContain('R.drawable.widget_chip');
    expect(cfg).toContain('R.color.widget_summary_surface');
    // Все кнопки ≥48dp: minHeight/minimumHeight и фиксированные LayoutParams.
    expect((cfg.match(/dp\(48\)/g) || []).length).toBeGreaterThanOrEqual(6);
    expect(cfg).toContain('b.setMinHeight(dp(48))');
    expect(cfg).toContain('b.setMinimumHeight(dp(48))');
    expect(cfg).toContain('new LinearLayout.LayoutParams(0, dp(48)');
    // Отмена просто закрывает; сырых hex-акцентов нет.
    expect(cfg).toContain('v -> finish()');
    expect(cfg).not.toMatch(/0xFF[0-9A-Fa-f]{6}/);
  });

  it('единицы профиля: imperial в summary_json/подписях W2/W4, числа остаются кг; хелперы WorkoutSnapshot', () => {
    const summary = read(SUMMARY);
    expect(summary).toContain('m.imperial = "imperial".equals(str(raw, "units"))');
    expect(summary).toContain('static String formatVolume(Context ctx, double kg, boolean imperial)');
    expect(summary).toContain('widget_summary_volume_lb');
    expect(summary).toContain('WorkoutSnapshot.kgToLb(v)');
    const record = read(RECORD);
    expect(record).toContain('boolean imperial = m.imperial');
    expect(record).toContain('widget_summary_rec_lb');
    expect(record).toContain('widget_summary_rec_delta_lb');
    expect(record).toContain('WorkoutSnapshot.formatWeightFor(m.raw,');
    expect(record).toContain('WorkoutSnapshot.kgToLb(delta)');
    const snapshot = read(`${JAVA}/WorkoutSnapshot.java`);
    expect(snapshot).toContain('static boolean isImperial(JSONObject snapshot)');
    expect(snapshot).toContain('static String formatWeightFor(JSONObject snapshot, double kg)');
    expect(snapshot).toContain(
      'static String formatSetFor(JSONObject snapshot, double weight, int reps, boolean bodyweight)',
    );
    expect(snapshot).toContain('static String targetTextFor(JSONObject snapshot, Target t)');
    expect(snapshot).toContain('static String formatVolumeWithUnit(JSONObject snapshot, int volumeKg)');
    expect(snapshot).toContain('"imperial".equals(snapshot.optString("units", ""))');
    const workout = read(`${JAVA}/WorkoutWidgetProvider.java`);
    expect(workout).toContain('WorkoutSnapshot.formatVolumeWithUnit(d, volumeKg)');
    expect(workout).toContain('WorkoutSnapshot.formatSetFor(d, cur.targetWeight, cur.targetReps, cur.bodyweight)');
    expect(workout).toContain('WorkoutSnapshot.targetTextFor(d, quick)');
    expect(workout).not.toContain('NutritionWidgetProvider.formatNum(volumeKg) + " кг"');
    const notif = read(`${JAVA}/WorkoutLiveNotification.java`);
    expect(notif).toContain('buildSummary(d, setsDone, setsPlanned, volumeKg)');
    expect(notif).toContain('WorkoutSnapshot.formatVolumeWithUnit(d, volume)');
    expect(notif).toContain('WorkoutSnapshot.formatSetFor(');
    const ru = read(STRINGS_RU);
    const en = read(STRINGS_EN);
    for (const name of ['widget_summary_volume_lb', 'widget_summary_rec_lb', 'widget_summary_rec_delta_lb']) {
      expect(ru, name).toContain(`name="${name}"`);
      expect(en, name).toContain(`name="${name}"`);
    }
    expect(ru).toContain('<string name="widget_summary_rec_delta_lb">%1$s lb за 4 нед</string>');
    expect(en).toContain('<string name="widget_summary_rec_delta_lb">%1$s lb in 4 weeks</string>');
  });

  it('тема экземпляра W2–W4: summary_theme_, System/Dark/Light, applyThemed и светлая палитра', () => {
    const summary = read(SUMMARY);
    expect(summary).toContain('KEY_THEME_PREFIX = "summary_theme_"');
    expect(summary).toContain('THEME_SYSTEM = "system"');
    expect(summary).toContain('THEME_DARK = "dark"');
    expect(summary).toContain('THEME_LIGHT = "light"');
    expect(summary).toContain('public static String getTheme(Context ctx, int widgetId)');
    expect(summary).toContain('public static void setTheme(Context ctx, int widgetId, String theme)');
    const cfg = read(CONFIG);
    expect(cfg).toContain('SummaryWidgetProvider.getTheme(this, widgetId)');
    expect(cfg).toContain('SummaryWidgetProvider.setTheme(this, widgetId, theme)');
    expect(cfg).toContain('addThemeRow');
    expect(cfg).toContain('widget_summary_cfg_theme_cd');
    expect(cfg).toContain('R.string.widget_summary_theme_system');
    expect(cfg).toContain('R.string.widget_summary_theme_dark');
    expect(cfg).toContain('R.string.widget_summary_theme_light');
    expect(cfg).not.toContain('Spinner');
    const style = read(`${JAVA}/WidgetStyle.java`);
    expect(style).toContain(
      'static RemoteViews applyThemed(Context ctx, RemoteViews v, int rootId, String theme, String kind)',
    );
    expect(style).toContain('UI_MODE_NIGHT_MASK');
    expect(style).toContain('UI_MODE_NIGHT_YES');
    expect(style).toContain('R.drawable.widget_bg_light');
    expect(style).toContain('R.color.widget_light_text');
    expect(style).toContain('R.color.widget_light_text_strong');
    expect(style).toContain('R.color.widget_light_muted');
    expect(style).toContain('R.color.widget_light_accent');
    expect(style).toContain('R.color.widget_light_danger');
    expect(style).toContain('v.setTextColor(');
    expect(exists(`${RES}/drawable/widget_bg_light.xml`)).toBe(true);
    const lightColors = read(`${RES}/values/widget_theme_colors.xml`);
    for (const c of [
      'widget_light_text',
      'widget_light_text_strong',
      'widget_light_muted',
      'widget_light_accent',
      'widget_light_danger',
    ]) {
      expect(lightColors, c).toContain(`name="${c}"`);
    }
    const ru = read(STRINGS_RU);
    const en = read(STRINGS_EN);
    for (const name of [
      'widget_summary_cfg_theme',
      'widget_summary_theme_system',
      'widget_summary_theme_dark',
      'widget_summary_theme_light',
      'widget_summary_cfg_theme_cd',
    ]) {
      expect(ru, name).toContain(`name="${name}"`);
      expect(en, name).toContain(`name="${name}"`);
    }
    expect(ru).toContain('<string name="widget_summary_theme_system">Система</string>');
    expect(en).toContain('<string name="widget_summary_theme_dark">Dark</string>');
  });

  it('light theme не затирает динамические цвета: resolveToken в bind/bindEmpty, applyThemed — только статика', () => {
    const style = read(`${JAVA}/WidgetStyle.java`);
    expect(style).toContain('static int resolveToken(Context ctx, boolean light, int tokenRes)');
    expect(style).toContain('static int color(Context ctx, String theme, int tokenRes)');
    expect(style).toContain('if (!light) return ctx.getColor(tokenRes);');
    expect(style).toContain('return ctx.getColor(lightColorRes(tokenRes));');
    expect(style).not.toContain('summaryDayId');
    expect(style).not.toContain('streakDotId');
    // ProgressBar Streak: tint прогресса и фона через ColorStateList.valueOf в ОБЕИХ темах
    // (dark явно возвращает базовые токены, чтобы не остались светлые tint'ы после light→dark).
    expect(style).toContain('ColorStateList.valueOf(ctx.getColor(R.color.widget_light_accent))');
    expect(style).toContain('ColorStateList.valueOf(ctx.getColor(R.color.widget_accent))');
    expect(style).toContain('ColorStateList.valueOf(ctx.getColor(R.color.widget_light_track))');
    expect(style).toContain('ColorStateList.valueOf(ctx.getColor(R.color.widget_summary_track))');
    expect(style).toContain('"setProgressTintList"');
    expect(style).toContain('"setProgressBackgroundTintList"');
    expect(style).toContain('v.setColorStateList(R.id.w_stk_progress,');
    expect(style).toContain('try {');
    expect(style).toContain('catch (Throwable ignored)');
    const lightColors = read(`${RES}/values/widget_theme_colors.xml`);
    expect(lightColors).toContain('name="widget_light_track"');

    // applyThemed light больше не трогает динамические ID (дни/значения/дельты/точки).
    const themedStart = style.indexOf('static RemoteViews applyThemed');
    const themedEnd = style.indexOf('private static void tint(', themedStart);
    expect(themedStart).toBeGreaterThanOrEqual(0);
    expect(themedEnd).toBeGreaterThan(themedStart);
    const themed = style.slice(themedStart, themedEnd);
    for (const id of ['w_sum_d0', 'w_sum_value', 'w_sum_sub', 'w_sum_pr', 'w_stk_w0', 'w_stk_streak', 'w_rec_delta']) {
      expect(themed, id).not.toContain(`R.id.${id}`);
    }
    expect(themed).not.toMatch(/R\.id\.w_sum_d[0-6]/);
    expect(themed).not.toMatch(/R\.id\.w_stk_w[0-7]/);
    expect(themed).not.toMatch(/R\.id\.w_rec_e1rm(?!_)/);
    // applyThemed больше не делает early-return в apply() в dark: статические ID красятся
    // явно в каждой сборке (light → светлая палитра, dark → базовые токены).
    expect(themed).not.toMatch(/return\s+apply\s*\(/);
    expect(themed).toContain('boolean light = isLightEffective(ctx, t);');
    expect(themed).toContain('if (light) {');
    expect(themed).toContain('R.drawable.widget_bg_light');
    expect(themed).toContain('apply(ctx, v, rootId);');
    // Все статические подписи W2/W3/W4 получают tint с effective-light флагом (обе темы).
    for (const [id, token] of [
      ['w_sum_title', 'widget_accent'],
      ['w_sum_period', 'widget_muted'],
      ['w_sum_today', 'widget_muted'],
      ['w_sum_streak', 'widget_accent'],
      ['w_stk_title', 'widget_accent'],
      ['w_stk_goal', 'widget_text'],
      ['w_stk_week', 'widget_muted'],
      ['w_rec_title', 'widget_accent'],
      ['w_rec_name', 'widget_text_strong'],
      ['w_rec_e1rm_label', 'widget_muted'],
      ['w_rec_best_label', 'widget_muted'],
      ['w_rec_last_label', 'widget_muted'],
      ['w_rec_best', 'widget_text'],
      ['w_rec_last', 'widget_text'],
    ] as const) {
      expect(themed, id).toContain(`tint(ctx, v, R.id.${id}, light, R.color.${token});`);
    }
    expect(themed).toContain('R.id.w_stk_progress');
    expect(themed).toContain('if (Build.VERSION.SDK_INT >= 31)');
    // tint helper резолвит цвет по effective-light (true → widget_light_*, false → базовый токен).
    expect(style).toContain(
      'private static void tint(Context ctx, RemoteViews v, int id, boolean light, int tokenColorRes)',
    );
    expect(style).toContain('v.setTextColor(id, resolveToken(ctx, light, tokenColorRes));');

    for (const [rel, label] of [
      [SUMMARY, 'SummaryWidgetProvider'],
      [STREAK, 'StreakWidgetProvider'],
      [RECORD, 'RecordWidgetProvider'],
    ] as const) {
      const src = read(rel);
      expect(src, label).toContain('boolean light = WidgetStyle.isLightEffective(');
      expect(src, label).toContain('WidgetStyle.resolveToken(context, light,');
      // Каждый setTextColor идёт через резолвер, прямых context.getColor в setTextColor нет.
      const calls = (src.match(/v\.setTextColor\(/g) || []).length;
      const resolved = (src.match(/v\.setTextColor\([^;]*?WidgetStyle\.resolveToken\(context, light,/g) || []).length;
      expect(calls, label).toBeGreaterThan(0);
      expect(resolved, label).toBe(calls);
      expect(src, label).not.toMatch(/setTextColor\([^;]*context\.getColor\(/);
      // Пустое состояние: muted тоже резолвится через light-палитру.
      const emptyStart = src.indexOf('private static void bindEmpty');
      expect(emptyStart, label).toBeGreaterThanOrEqual(0);
      const emptyBlock = src.slice(emptyStart, emptyStart + 1800);
      expect(emptyBlock, label).toContain('WidgetStyle.resolveToken(context, light, R.color.widget_muted)');
    }
    // Отрицательная дельта Record/Summary использует токен danger (в light → widget_light_danger).
    expect(read(RECORD)).toContain('deltaColor = R.color.widget_danger;');
    expect(read(RECORD)).toContain('WidgetStyle.resolveToken(context, light, deltaColor)');
    expect(read(SUMMARY)).toContain('deltaColor = R.color.widget_danger;');
    expect(style).toContain('if (tokenRes == R.color.widget_danger) return R.color.widget_light_danger;');
  });

  it('D5: рутина дня в W1 «Тренировка» — routineToday, только вне live, RU/EN строка', () => {
    const training = read(`${JAVA}/TrainingWidgetProvider.java`);
    expect(training).toContain('d.optString("routineToday", "")');
    expect(training).toContain('R.string.widget_training_routine_today');
    expect(training).toContain('!live && !routineToday.isEmpty()');
    expect(training).toContain('setContentDescription(R.id.w_training_root');
    expect(exists(`${RES}/values/widget_training_strings.xml`)).toBe(true);
    expect(exists(`${RES}/values-en/widget_training_strings.xml`)).toBe(true);
    expect(read(`${RES}/values/widget_training_strings.xml`)).toContain('Сегодня: %1$s');
    expect(read(`${RES}/values-en/widget_training_strings.xml`)).toContain('Today: %1$s');
    const bridge = read('src/core/widget-bridge.ts');
    expect(bridge).toContain('routineToday');
    const plugin = read(`${JAVA}/WidgetBridgePlugin.java`);
    expect(plugin).toContain('obj.put("routineToday", clip(call.getString("routineToday", ""), 40))');
    expect(plugin).toContain('private static String cleanUnits(String raw)');
  });

  it('строки в widget_summary_strings.xml (RU/EN с одинаковыми именами), без кириллицы/hex в layout', () => {
    const ruXml = read(STRINGS_RU);
    const enXml = read(STRINGS_EN);
    const ru = stringNames(ruXml);
    const en = stringNames(enXml);
    expect(ru.length).toBeGreaterThan(60);
    expect(ru).toEqual(en);
    expect(ru.every((n) => n.startsWith('widget_summary_'))).toBe(true);
    const ruSet = new Set(ru);
    for (const key of [
      'widget_summary_label',
      'widget_summary_desc',
      'widget_summary_streak_label',
      'widget_summary_streak_desc',
      'widget_summary_record_label',
      'widget_summary_record_desc',
      'widget_summary_delta_up',
      'widget_summary_delta_down',
      'widget_summary_delta_same',
      'widget_summary_delta_no_base',
      'widget_summary_delta_no_data',
      'widget_summary_empty',
      'widget_summary_no_pr',
      'widget_summary_cfg_ready',
      'widget_summary_cfg_save',
      'widget_summary_cfg_cancel',
    ]) {
      expect(ruSet.has(key), key).toBe(true);
    }
    expect(ruXml).toContain('+%1$d%% к прошлому');
    expect(ruXml).toContain('= без изменений');
    expect(ruXml).toContain('нет базы для сравнения');
    expect(ruXml).toContain('🔥 %1$d нед');
    expect(ruXml).toContain('%1$d/%2$d');
    expect(ruXml).toContain('<string name="widget_summary_cfg_ready">Готово</string>');
    expect(ruXml).toContain('<color name="widget_summary_track">');
    expect(ruXml).toContain('<color name="widget_summary_surface">');
    // EN не должен содержать кириллицу.
    expect(enXml).not.toMatch(/[А-Яа-яЁё]/);

    const layouts = [LAYOUT_SUMMARY, LAYOUT_STREAK, LAYOUT_STREAK_LIGHT, LAYOUT_RECORD];
    const definedColors = new Set([
      ...colorNames(read(`${RES}/values/widget_colors.xml`)),
      ...colorNames(read(`${RES}/values-night/widget_colors.xml`)),
      ...colorNames(ruXml),
      ...colorNames(read(`${RES}/values/widget_theme_colors.xml`)),
    ]);
    for (const rel of layouts) {
      expect(exists(rel), rel).toBe(true);
      const xml = read(rel);
      // Без сырых hex-цветов в разметке — только @color/@drawable/@string.
      expect(xml, rel).not.toMatch(/="#[0-9A-Fa-f]{3,8}"/);
      // Без кириллицы в текстовых атрибутах: всё через @string/widget_summary_*.
      expect(xml.match(/android:(?:text|hint|contentDescription)="[^"]*[А-Яа-яЁё][^"]*"/g) || [], rel).toEqual([]);
      const strRefs = [...xml.matchAll(/@string\/([a-z0-9_]+)/g)].map((m) => m[1]);
      expect(strRefs.length).toBeGreaterThanOrEqual(3);
      for (const name of strRefs) {
        expect(name.startsWith('widget_summary_'), `${rel}: @string/${name}`).toBe(true);
        expect(ruSet.has(name), `${rel}: @string/${name}`).toBe(true);
      }
      const colorRefs = [...xml.matchAll(/@color\/([a-z0-9_]+)/g)].map((m) => m[1]);
      expect(colorRefs.length).toBeGreaterThan(1);
      for (const name of colorRefs) {
        expect(definedColors.has(name), `${rel}: @color/${name}`).toBe(true);
      }
      const drawables = [...xml.matchAll(/@drawable\/([a-z0-9_]+)/g)].map((m) => m[1]);
      expect(drawables.length).toBeGreaterThan(0);
      for (const name of drawables) {
        expect(
          exists(`${RES}/drawable/${name}.xml`) ||
            exists(`${RES}/drawable/${name}.png`) ||
            exists(`${RES}/drawable/${name}.webp`),
          `${rel}: @drawable/${name}`,
        ).toBe(true);
      }
    }
    // info XML ссылаются только на наши строки и layout'ы.
    for (const rel of [INFO_SUMMARY, INFO_STREAK, INFO_RECORD]) {
      const xml = read(rel);
      for (const name of [...xml.matchAll(/@string\/([a-z0-9_]+)/g)].map((m) => m[1])) {
        expect(name.startsWith('widget_summary_'), `${rel}: @string/${name}`).toBe(true);
        expect(ruSet.has(name), `${rel}: @string/${name}`).toBe(true);
      }
    }
    // В Java-провайдерах/активити нет русских строк-литералов (только R.string.*).
    const cyrStringLines = (src: string) =>
      src.split(/\r?\n/).filter((l) => !/^\s*(\*|\/\/|\/\*)/.test(l) && /"[^"]*[А-Яа-яЁё][^"]*"/.test(l));
    for (const rel of [SUMMARY, STREAK, RECORD, CONFIG]) {
      expect(cyrStringLines(read(rel)), rel).toEqual([]);
      expect(read(rel)).toContain('R.string.widget_summary_');
    }
  });

  it('самодостаточность: не требует правок shared-файлов (WidgetStore/WidgetStyle/манифест)', () => {
    // Служебные ключи и чтение he_widgets — через существующие публичные API;
    // KEY_SUMMARY объявлен локально, чтобы не блокироваться на WidgetStore.
    const summary = read(SUMMARY);
    expect(summary).toContain('public static final String KEY_SUMMARY = "summary_json"');
    expect(summary).toContain('WidgetStore.getJson(context, KEY_SUMMARY)');
    expect(summary).toContain('WidgetStore.prefs(ctx)');
    expect(read(RECORD)).toContain('WidgetStore.prefs(ctx)');
    // Конфиг сохраняет настройки через публичные сеттеры провайдеров (SharedPreferences he_widgets).
    expect(read(CONFIG)).toContain('SummaryWidgetProvider.setMetric');
    expect(read(CONFIG)).toContain('RecordWidgetProvider.setExercise');
    // Все новые ресурсы — с уникальным префиксом widget_summary_ (не пересекаются с shared).
    const newXml = [
      STRINGS_RU,
      LAYOUT_SUMMARY,
      LAYOUT_STREAK,
      LAYOUT_STREAK_LIGHT,
      LAYOUT_RECORD,
      INFO_SUMMARY,
      INFO_STREAK,
      INFO_RECORD,
    ];
    for (const rel of newXml) {
      const ids = [...read(rel).matchAll(/android:id="@\+id\/([a-z0-9_]+)"/g)].map((m) => m[1]);
      for (const id of ids) {
        expect(id.startsWith('w_sum_') || id.startsWith('w_stk_') || id.startsWith('w_rec_'), `${rel}: ${id}`).toBe(
          true,
        );
      }
    }
    const ru = stringNames(read(STRINGS_RU));
    const ruColors = colorNames(read(STRINGS_RU));
    for (const name of [...ru, ...ruColors]) {
      expect(name.startsWith('widget_summary_'), name).toBe(true);
    }
  });
});
