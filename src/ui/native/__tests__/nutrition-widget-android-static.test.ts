import { describe, expect, it } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const read = (rel: string) => readFileSync(path.join(root, rel), 'utf8');

describe('виджет «Питание» 2.0 — нативные контракты Android', () => {
  it('провайдер адаптивный: size buckets, onAppWidgetOptionsChanged, умные чипы', () => {
    const provider = read('android/app/src/main/java/com/healthengine/app/widgets/NutritionWidgetProvider.java');
    expect(provider).toContain('onAppWidgetOptionsChanged');
    expect(provider).toContain('KIND_STRIP');
    expect(provider).toContain('KIND_COMPACT');
    expect(provider).toContain('KIND_MEDIUM');
    expect(provider).toContain('pickQuickFoods');
    expect(provider).toContain('quickGroups');
    expect(provider).toContain('getNutritionSmartChips');
    expect(provider).toContain('NutritionTileService.requestUpdate');
    // Умные чипы доходят до Java-снапшота; клики списка — через fill-in шаблон.
    expect(provider).toContain('setPendingIntentTemplate');
    expect(provider).toContain('ACTION_ITEM_TAP');
    expect(provider).toContain('applyFoodTotalsForDate');
    expect(provider).toContain('int delta = next - before');
    expect(provider).toContain('boolean hasFood = hasTodayFoodEntries(d)');
    expect(provider).toContain('if (!past && pd != null)');
    expect(provider).toContain('h >= 11 && h < 16');
    // Классификатор размера: полоса по высоте, компакт/средний — по соотношению сторон.
    expect(provider).toContain('h * 1.35');
    const bridgePlugin = read('android/app/src/main/java/com/healthengine/app/widgets/WidgetBridgePlugin.java');
    expect(bridgePlugin).toContain('quickGroups');
    expect(read('src/ui/native/widget-sync.ts')).toContain('quickGroups: n.quickGroups');
    const items = read('android/app/src/main/java/com/healthengine/app/widgets/NutritionItemsWidgetService.java');
    expect(items).toContain('setOnClickFillInIntent');
    expect(items).not.toMatch(/^\s*v\.setOnClickPendingIntent\(/m);
    for (const id of [
      'w_ns_root',
      'w_ns_kcal',
      'w_ns_add',
      'w_nc_kcal_ring',
      'w_nc_quick',
      'w_nm_kcal_ring',
      'w_nm_q4',
      'w_nm_food',
    ]) {
      expect(provider).toContain(id);
    }
  });

  it('есть layout-бакеты 4×1, 2×2, 4×2 и конфиг экземпляра', () => {
    for (const f of [
      'android/app/src/main/res/layout/widget_nutrition_strip.xml',
      'android/app/src/main/res/layout/widget_nutrition_compact.xml',
      'android/app/src/main/res/layout/widget_nutrition_medium.xml',
    ]) {
      expect(existsSync(path.join(root, f))).toBe(true);
    }
    const info = read('android/app/src/main/res/xml/widget_nutrition_info.xml');
    expect(info).toContain('android:configure="com.healthengine.app.widgets.WidgetNutritionConfigActivity"');
    expect(info).toContain('minResizeHeight="50dp"');
    const manifest = read('android/app/src/main/AndroidManifest.xml');
    expect(manifest).toContain('.widgets.WidgetNutritionConfigActivity');
    expect(manifest).toContain('android.appwidget.action.APPWIDGET_CONFIGURE');
    const cfg = read('android/app/src/main/java/com/healthengine/app/widgets/WidgetNutritionConfigActivity.java');
    expect(cfg).toContain('setNutritionPeriod');
    expect(cfg).toContain('setNutritionSmartChips');
    expect(cfg).toContain('setNutritionWaterVisible');
  });

  it('темы/язык вынесены в ресурсы: colors/values-night/values-en для питания', () => {
    expect(read('android/app/src/main/res/values/widget_colors.xml')).toContain('widget_accent');
    expect(read('android/app/src/main/res/values-night/widget_colors.xml')).toContain('widget_accent');
    const en = read('android/app/src/main/res/values-en/strings.xml');
    expect(en).toContain('widget_nutrition_label');
    expect(en).toContain('shortcut_food_add_short');
    const layout = read('android/app/src/main/res/layout/widget_nutrition.xml');
    expect(layout).toContain('@color/widget_text');
    expect(layout).not.toMatch(/android:textColor="#[0-9A-Fa-f]{6}"/);
  });

  it('нативный поиск еды ищет по бренду/алиасам и подставляет типовую порцию', () => {
    const qa = read('android/app/src/main/java/com/healthengine/app/widgets/WidgetQuickAddActivity.java');
    expect(qa).toContain('normalizeFoodQuery');
    expect(qa).toContain('extraNorm');
    expect(qa).toContain('optString("br"');
    expect(qa).toContain('optString("al"');
    expect(qa).toContain('typicalG');
    expect(qa).toContain('String kind = f.optString("kind", "");');
    expect(qa).toContain('"favorite".equals(kind) || "recent".equals(kind)');
    expect(qa).toMatch(/Math\.min\(8, hits\.size\(\)\)/);
    const plugin = read('android/app/src/main/java/com/healthengine/app/widgets/WidgetBridgePlugin.java');
    expect(plugin).toContain('cf.put("br"');
    expect(plugin).toContain('cf.put("al"');
    expect(plugin).toContain('cf.put("g"');
    expect(plugin).toContain('clip(f.optString("kind", ""), 16)');
    expect(plugin).toContain('cf.put("kind"');
    // Каталог еды сохраняется через commit(): kill до flush не должен терять версию.
    const store = read('android/app/src/main/java/com/healthengine/app/widgets/WidgetStore.java');
    expect(store).toContain('putJsonCommit');
    expect(plugin).toContain('putJsonCommit');
  });

  it('Quick Settings tile и шорткаты питания добавлены', () => {
    const manifest = read('android/app/src/main/AndroidManifest.xml');
    expect(manifest).toContain('.NutritionTileService');
    expect(manifest).toContain('tile_nutrition_label');
    const tile = read('android/app/src/main/java/com/healthengine/app/NutritionTileService.java');
    expect(tile).toContain('TARGET_NUTRITION_ADD');
    expect(tile).toContain('setSubtitle');
    const shortcuts = read('android/app/src/main/res/xml/shortcuts.xml');
    expect(shortcuts).toContain('he_food_add');
    expect(shortcuts).toContain('value="nutrition_add"');
    expect(shortcuts).toContain('he_food_scan');
    expect(shortcuts).toContain('he_food_photo');
    const store = read('android/app/src/main/java/com/healthengine/app/widgets/WidgetStore.java');
    expect(store).toContain('TARGET_NUTRITION_ADD');
    expect(store).toContain('KEY_NUT_SMART_PREFIX');
  });

  it('JS-цели: nutrition_add поддержан в App/widget-bridge/Dashboard', () => {
    const bridge = read('src/core/widget-bridge.ts');
    expect(bridge).toContain("'nutrition_add'");
    expect(bridge).toContain('quickGroups?: NutritionQuickFood[]');
    expect(bridge).toContain('v?: number');
    const app = read('src/App.tsx');
    expect(app).toContain("target === 'nutrition_add'");
    const dash = read('src/ui/screens/DashboardScreen.native.tsx');
    expect(dash).toContain("target === 'nutrition_add'");
  });

  it('локализация и темы: строки в nut_* RU/EN, без hex/кириллицы в провайдерах и layout панели', () => {
    const ru = read('android/app/src/main/res/values/strings.xml');
    const en = read('android/app/src/main/res/values-en/strings.xml');
    expect((ru.match(/name="nut_[a-z0-9_]+"/g) || []).length).toBeGreaterThan(80);
    expect((en.match(/name="nut_[a-z0-9_]+"/g) || []).length).toBeGreaterThan(80);
    expect(ru).toContain('<plurals name="nut_days_count">');
    expect(en).toContain('<plurals name="nut_days_count">');
    const provider = read('android/app/src/main/java/com/healthengine/app/widgets/NutritionWidgetProvider.java');
    const panel = read('android/app/src/main/java/com/healthengine/app/widgets/NutritionPanelWidgetProvider.java');
    expect(provider).not.toMatch(/0xFF[0-9A-Fa-f]{6}/);
    expect(panel).not.toMatch(/0xFF[0-9A-Fa-f]{6}/);
    const cyrStringLines = (src: string) =>
      src.split(/\r?\n/).filter((l) => !/^\s*(\*|\/\/)/.test(l) && /"[^"]*[А-Яа-яЁё][^"]*"/.test(l));
    expect(cyrStringLines(panel)).toEqual([]);
    // В провайдере допустимы только ключи данных приёмов (MEAL_ORDER совпадает с JS).
    expect(cyrStringLines(provider).length).toBeLessThanOrEqual(2);
    expect(cyrStringLines(provider).join(' ')).toContain('Завтрак');
    expect(provider).toContain('R.string.nut_');
    expect(panel).toContain('R.string.nut_');
    const panelXml = read('android/app/src/main/res/layout/widget_nutrition_panel.xml');
    expect(panelXml).not.toMatch(/android:textColor="#[0-9A-Fa-f]{6}"/);
    expect(panelXml).toContain('@color/widget_text');
    for (const key of [
      'widget_nutrition_full_title',
      'nut_label_kcal',
      'nut_qa_hint_time_optional',
      'nut_qa_action_save',
      'tile_nutrition_sub_left',
      'nut_item_delete_cd',
    ]) {
      expect(ru).toContain(`name="${key}"`);
      expect(en).toContain(`name="${key}"`);
    }
    for (const rel of [
      'android/app/src/main/res/layout/widget_nutrition.xml',
      'android/app/src/main/res/layout/widget_nutrition_medium.xml',
      'android/app/src/main/res/layout/activity_widget_quick_add.xml',
    ]) {
      const xml = read(rel);
      const cyrAttrs = xml.match(/android:(?:text|hint|contentDescription)="[^"]*[А-Яа-яЁё][^"]*"/g) || [];
      expect(cyrAttrs, rel).toEqual([]);
    }
    for (const rel of [
      'android/app/src/main/java/com/healthengine/app/NutritionTileService.java',
      'android/app/src/main/java/com/healthengine/app/widgets/NutritionItemsWidgetService.java',
      'android/app/src/main/java/com/healthengine/app/FoodCardShareActivity.java',
      'android/app/src/main/java/com/healthengine/app/widgets/WidgetNutritionConfigActivity.java',
    ]) {
      expect(cyrStringLines(read(rel)), rel).toEqual([]);
    }
    expect(read('android/app/src/main/java/com/healthengine/app/NutritionTileService.java')).toContain(
      'tile_nutrition_sub_left',
    );
    expect(read('android/app/src/main/java/com/healthengine/app/widgets/NutritionItemsWidgetService.java')).toContain(
      'nut_item_delete_cd',
    );
    const setup = read('src/ui/native/WidgetsSetupCard.tsx');
    expect(setup).not.toContain('КБЖУ кругами за день');
    expect(setup).not.toContain('KBJU rings for day');
  });

  it('share-target «Поделиться в Health Engine» для текста/скриншота карточки', () => {
    const manifest = read('android/app/src/main/AndroidManifest.xml');
    expect(manifest).toContain('.FoodCardShareActivity');
    expect(manifest).toContain('android.intent.action.SEND');
    expect(manifest).toContain('text/plain');
    expect(manifest).toContain('image/*');
    const act = read('android/app/src/main/java/com/healthengine/app/FoodCardShareActivity.java');
    expect(act).toContain('TARGET_NUTRITION_CARD_IMPORT');
    expect(act).toContain('EXTRA_STREAM');
    expect(act).toContain('EXTRA_TEXT');
    const store = read('android/app/src/main/java/com/healthengine/app/widgets/WidgetStore.java');
    expect(store).toContain('KEY_FOOD_SHARE_TEXT');
    expect(store).toContain('TARGET_NUTRITION_CARD_IMPORT');
    // commit() не молчит: false → FoodCardShareActivity не открывает импорт.
    expect(store).toContain('public static boolean putFoodCardShare');
    expect(store).toContain('public static boolean clearFoodCardShare');
    expect(act).toContain('if (!WidgetStore.putFoodCardShare');
    expect(act).toContain('if (!WidgetStore.clearFoodCardShare');
    const plugin = read('android/app/src/main/java/com/healthengine/app/widgets/WidgetBridgePlugin.java');
    expect(plugin).toContain('getFoodCardShare');
    expect(plugin).toContain('boolean cleared = WidgetStore.clearFoodCardShare(ctx)');
    expect(plugin).toContain('ret.put("ok", cleared)');
    expect(act).toContain('clearFoodCardShare');
    const bridge = read('src/core/widget-bridge.ts');
    expect(bridge).toContain("'nutrition_card_import'");
    expect(bridge).toContain('consumeFoodCardShare');
    const app = read('src/App.tsx');
    expect(app).toContain("target === 'nutrition_card_import'");
    expect(app).toContain("sessionStorage.setItem('he:card-share-pending', '1')");
    expect(read('src/ui/screens/DashboardScreen.native.tsx')).toContain(
      "sessionStorage.setItem('he:card-share-pending', '1')",
    );
    const addPanel = read('src/ui/screens/NutritionScreen_parts/diary/AddFoodPanel.tsx');
    expect(addPanel).toContain('consumeFoodCardShare');
    expect(addPanel).toContain('cardDraft.partialPer100');
  });

  it('студия виджетов в дневнике и офлайн-шард с атрибуцией', () => {
    const studio = read('src/ui/screens/NutritionScreen_parts/diary/NutritionWidgetStudioCard.tsx');
    expect(studio).toContain('Студия виджетов');
    expect(studio).toContain("requestPinWidget('nutrition')");
    expect(studio).toContain('4x1');
    expect(studio).toContain('3x5');
    expect(read('src/ui/screens/NutritionScreen_parts/NutritionDiary.tsx')).toContain('NutritionWidgetStudioCard');
    expect(
      existsSync(
        path.join(root, 'src/ui/screens/NutritionScreen_parts/diary/__tests__/nutrition-widget-studio.test.tsx'),
      ),
    ).toBe(true);
    const attribution = read('public/food/ATTRIBUTION.md');
    expect(attribution).toContain('Open Food Facts');
    expect(attribution).toContain('ODbL');
    const shard = JSON.parse(read('public/food/ru-top.json')) as any[];
    expect(shard.length).toBeGreaterThanOrEqual(1600);
    expect(shard.some((x) => x.source === 'off')).toBe(true);
    expect(shard.filter((x) => x.source === 'off').every((x) => x.license === 'ODbL-1.0')).toBe(true);
    expect(shard.every((x) => /[A-Za-zА-Яа-яЁё]/.test(String(x.name || '')))).toBe(true);
    expect(shard.length).toBeGreaterThanOrEqual(1900);
    // OFF-порции — только из serving_quantity 1..2000 г, не из веса упаковки.
    expect(shard.filter((x) => x.source === 'off' && Number(x.defaultPortion) > 2000)).toHaveLength(0);
    expect(
      shard.filter(
        (x) =>
          x.source === 'off' &&
          !(Number(x.defaultPortion) > 0) &&
          /^\d+(?:[.,]\d+)?\s*г$/.test(String(x.servingSize || '')),
      ),
    ).toHaveLength(0);
  });

  it('конфиг БЖУ/список, updatedAt, IndexedDB-шард, mergeFoodResults, plan-чип и hardening', () => {
    const provider = read('android/app/src/main/java/com/healthengine/app/widgets/NutritionWidgetProvider.java');
    expect(provider).toContain('updatedTimeLabel');
    expect(provider).toContain('getNutritionShowMacros');
    expect(provider).toContain('getNutritionShowList');
    expect(provider).toContain('w_nut_macros_row');
    expect(provider).toContain('nut_updated_short');
    const config = read('android/app/src/main/java/com/healthengine/app/widgets/WidgetNutritionConfigActivity.java');
    expect(config).toContain('getNutritionShowMacros');
    expect(config).toContain('getNutritionShowList');
    const store = read('android/app/src/main/java/com/healthengine/app/widgets/WidgetStore.java');
    expect(store).toContain('KEY_NUT_SHOW_MACROS_PREFIX');
    expect(store).toContain('KEY_NUT_SHOW_LIST_PREFIX');
    expect(store).toContain('he_widget_share');
    const ru = read('android/app/src/main/res/values/strings.xml');
    const en = read('android/app/src/main/res/values-en/strings.xml');
    for (const key of [
      'widget_nutrition_config_macros',
      'widget_nutrition_config_list',
      'nut_updated_short',
      'nut_a11y_has_no_macros',
      'nut_cfg_show',
      'nut_cfg_hide',
    ]) {
      expect(ru).toContain(`name="${key}"`);
      expect(en).toContain(`name="${key}"`);
    }
    expect(read('android/app/src/main/res/layout/widget_nutrition.xml')).toContain('w_nut_macros_row');
    const backup = read('android/app/src/main/res/xml/backup_rules.xml');
    expect(backup).toContain('domain="sharedpref" path="he_widget_share.xml"');
    const extraction = read('android/app/src/main/res/xml/data_extraction_rules.xml');
    expect((extraction.match(/he_widget_share\.xml/g) || []).length).toBe(2);
    const sync = read('src/ui/native/widget-sync.ts');
    expect(sync).toContain('collectPlanQuickGroups');
    expect(sync).toContain('he_meal_presets');
    expect(sync).toContain('readUserRecipes');
    expect(sync).toContain('presetQtyGrams');
    expect(sync).toContain('findWidgetFoodById');
    expect(read('src/engines/food-offline-shard.ts')).toContain('indexedDB');
    expect(read('src/engines/food-offline-shard.ts')).toContain('function finiteNonNeg');
    const addPanel = read('src/ui/screens/NutritionScreen_parts/diary/AddFoodPanel.tsx');
    expect(addPanel).toContain('mergeFoodResults');
    expect(addPanel).toContain('queueAsPresetItems');
    expect(read('src/ui/native/__tests__/nutrition-widget-v2.test.ts')).toContain('Из плана');
  });

  it('источник/группа быстрых чипов, приём по умолчанию и проверка владельца конфига', () => {
    const plugin = read('android/app/src/main/java/com/healthengine/app/widgets/WidgetBridgePlugin.java');
    // source/group переезжают из JS-снапшота в очищенные чипы (legacy quick и quickGroups).
    expect(plugin.match(/clip\(f\.optString\("source", ""\), 24\)/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
    expect(plugin.match(/clip\(f\.optString\("group", ""\), 16\)/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
    expect(plugin).toContain('cf.put("source", source)');

    const provider = read('android/app/src/main/java/com/healthengine/app/widgets/NutritionWidgetProvider.java');
    // nutritionMeal: приём per-widget с откатом на время суток; все кнопки «Еда» его используют.
    expect(provider).toContain('static String nutritionMeal(Context context, int widgetId)');
    expect(provider).toContain('WidgetStore.getNutritionMeal(context, widgetId)');
    expect(provider).not.toContain('foodAction(context, mealForNow(), 45)');
    expect(provider).not.toContain('foodAction(context, nutritionMeal(context, widgetId), 45)');
    expect(
      provider.match(/foodAction\(context, widgetId, nutritionMeal\(context, widgetId\), 45\)/g)?.length ?? 0,
    ).toBe(4);
    expect(provider).toContain('foodAction(Context context, int widgetId, String meal, int code)');
    expect(provider).toContain('setData(Uri.parse("he://nutrition-food/"');
    expect(provider).toContain('DEFAULT_MEAL_SLOTS = {0, 2, 4, 5}');
    expect(provider).toContain('static String defaultMealKey(int slot)');
    // Чип несёт widgetId, чтобы addQuickFood знал приём по умолчанию этого экземпляра.
    const quickAction = provider.slice(
      provider.indexOf('static PendingIntent quickAddAction'),
      provider.indexOf('static PendingIntent periodAction'),
    );
    expect(quickAction).toContain('i.putExtra(EXTRA_WIDGET_ID, widgetId);');
    const addQuick = provider.slice(
      provider.indexOf('static void addQuickFood('),
      provider.indexOf('private static JSONObject parseQuickItem'),
    );
    expect(addQuick).toContain('int widgetId');
    expect(addQuick).toContain('JSONArray quick = pickQuickFoods(context, widgetId, d);');
    expect(addQuick).not.toContain('d.optJSONArray("quick")');
    expect(addQuick).toContain('if (meal.isEmpty()) meal = nutritionMeal(context, widgetId);');
    expect(addQuick).toContain('String source = q.optString("source", "").trim();');
    expect(addQuick).toContain('if (source.length() > 24) source = source.substring(0, 24);');
    expect(addQuick).toContain('item.put("source", source);');
    expect(addQuick).toContain('String group = q.optString("group", "").trim();');
    expect(addQuick).toContain('if (group.length() > 16) group = group.substring(0, 16);');
    expect(addQuick).toContain('item.put("group", group);');

    const store = read('android/app/src/main/java/com/healthengine/app/widgets/WidgetStore.java');
    expect(store).toContain('KEY_NUT_MEAL_PREFIX = "nutrition_meal_"');
    expect(store).toContain('public static String getNutritionMeal(Context ctx, int widgetId)');
    expect(store).toContain('public static void setNutritionMeal(Context ctx, int widgetId, String meal)');
    const clearNutrition = store.slice(
      store.indexOf('public static void clearNutritionState'),
      store.indexOf('// ---- Прозрачность фона виджетов ----'),
    );
    expect(clearNutrition).toContain('.remove(KEY_NUT_MEAL_PREFIX + widgetId);');

    const config = read('android/app/src/main/java/com/healthengine/app/widgets/WidgetNutritionConfigActivity.java');
    expect(config).toContain('getNutritionMeal');
    expect(config).toContain('setNutritionMeal');
    expect(config).toContain('R.string.widget_nutrition_config_meal');
    expect(config).toContain('R.string.nut_cfg_meal_auto');
    expect(config).toContain('NutritionWidgetProvider.defaultMealKey');
    // Проверка владельца: чужой/не-виджетный id не открывает настройку (best-effort).
    expect(config).toContain('getAppWidgetInfo');
    expect(config).toContain('AppWidgetProviderInfo');
    expect(config).toContain('info.provider == null');
    expect(config).toContain('getPackageName().equals(info.provider.getPackageName())');
    expect(config).toContain('NutritionWidgetProvider.class.getName().equals(info.provider.getClassName())');

    const qa = read('android/app/src/main/java/com/healthengine/app/widgets/WidgetQuickAddActivity.java');
    expect(qa).toContain('private String pickedFoodSource;');
    expect(qa).toContain('pickedFoodSource = f.optString("src", "").trim();');
    expect(qa).toContain('pickedFoodSource = null;');
    expect(qa).toContain('pickedFoodSource.length() > 24');
    expect(qa).toContain('if (pickedFoodSource != null && !pickedFoodSource.isEmpty()) {');
    expect(qa).not.toContain('pickedFoodId != null && pickedFoodSource != null');
    expect(qa).toContain('item.put("source", source);');
  });

  it('тач-таргеты чипов/строк ≥44dp и RU/EN-строки приёма по умолчанию', () => {
    const ru = read('android/app/src/main/res/values/strings.xml');
    const en = read('android/app/src/main/res/values-en/strings.xml');
    const entries = (xml: string) => {
      const out = new Map<string, string>();
      for (const m of xml.matchAll(/<string name="([^"]+)"[^>]*>([\s\S]*?)<\/string>/g)) out.set(m[1], m[2]);
      return out;
    };
    const ruStrings = entries(ru);
    const enStrings = entries(en);
    for (const [key, [ruValue, enValue]] of Object.entries({
      widget_nutrition_config_meal: ['Приём по умолчанию', 'Default meal'],
      nut_cfg_meal_auto: ['Авто', 'Auto'],
      nut_cfg_meal_breakfast: ['Завтрак', 'Breakfast'],
      nut_cfg_meal_lunch: ['Обед', 'Lunch'],
      nut_cfg_meal_dinner: ['Ужин', 'Dinner'],
      nut_cfg_meal_snack: ['Перекус', 'Snack'],
    })) {
      expect(ruStrings.get(key), key).toBe(ruValue);
      expect(enStrings.get(key), key).toBe(enValue);
    }
    // RU/EN-паритет и одинаковые плейсхолдеры для всех строк питания.
    const placeholders = (value: string) => (value.match(/%(?:\d+\$)?[sd]/g) || []).sort();
    for (const prefix of ['nut_', 'widget_nutrition_']) {
      const ruKeys = [...ruStrings.keys()].filter((k) => k.startsWith(prefix)).sort();
      const enKeys = [...enStrings.keys()].filter((k) => k.startsWith(prefix)).sort();
      expect(enKeys, prefix).toEqual(ruKeys);
      for (const key of ruKeys) {
        expect(placeholders(enStrings.get(key) ?? ''), `${prefix}:${key}`).toEqual(
          placeholders(ruStrings.get(key) ?? ''),
        );
      }
    }

    const tagById = (xml: string, id: string) => xml.match(new RegExp(`<[^>]*@\\+id/${id}[^>]*>`))?.[0] ?? '';
    const medium = read('android/app/src/main/res/layout/widget_nutrition_medium.xml');
    for (const id of ['w_nm_q1', 'w_nm_q2', 'w_nm_q3', 'w_nm_q4']) {
      expect(tagById(medium, id), id).toContain('android:layout_height="44dp"');
    }
    expect(medium).not.toContain('android:layout_height="26dp"');
    const compact = read('android/app/src/main/res/layout/widget_nutrition_compact.xml');
    expect(tagById(compact, 'w_nc_quick')).toContain('android:layout_height="44dp"');
    expect(compact).not.toContain('android:layout_height="26dp"');
    const item = read('android/app/src/main/res/layout/widget_nutrition_item.xml');
    const itemDel = tagById(item, 'w_nut_item_del');
    expect(itemDel).toContain('android:layout_width="44dp"');
    expect(itemDel).toContain('android:layout_height="44dp"');
    expect(tagById(item, 'w_nut_item_root')).toContain('android:minHeight="44dp"');
    const full = read('android/app/src/main/res/layout/widget_nutrition.xml');
    expect(tagById(full, 'w_nut_items_box')).toContain('android:layout_height="44dp"');
  });
});
