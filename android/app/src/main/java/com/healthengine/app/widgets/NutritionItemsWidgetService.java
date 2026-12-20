package com.healthengine.app.widgets;

import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.content.Intent;
import android.widget.RemoteViews;
import android.widget.RemoteViewsService;

import com.healthengine.app.R;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Список позиций дня на виджете «Питание».
 *
 * Строки скроллятся (обычный RemoteViews такое не умеет), «✕» удаляет запись
 * broadcast-ом с адресом `date + meal + index` — тем же, что лежит в снапшоте.
 * Список читает тот же `WidgetStore.KEY_NUTRITION`, поэтому данные и удаление
 * не расходятся: виджет и сервис видят одну и ту же копию дня.
 */
public class NutritionItemsWidgetService extends RemoteViewsService {

    @Override
    public RemoteViewsFactory onGetViewFactory(Intent intent) {
        int widgetId = intent == null
                ? AppWidgetManager.INVALID_APPWIDGET_ID
                : intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID);
        return new ItemsFactory(getApplicationContext(), widgetId);
    }

    private static final class ItemsFactory implements RemoteViewsFactory {

        private final Context ctx;
        private final int widgetId;
        private JSONArray items = new JSONArray();
        private String date = "";

        ItemsFactory(Context ctx, int widgetId) {
            this.ctx = ctx;
            this.widgetId = widgetId;
        }

        @Override
        public void onCreate() {
            /* пусто — данные подтянет onDataSetChanged */
        }

        @Override
        public void onDataSetChanged() {
            try {
                JSONObject d = WidgetStore.getJson(ctx, WidgetStore.KEY_NUTRITION);
                date = NutritionWidgetProvider.dayIso(
                        WidgetStore.getNutritionDayOffset(ctx, widgetId));
                JSONObject days = d.optJSONObject("days");
                JSONObject day = days == null || date.isEmpty() ? null : days.optJSONObject(date);
                JSONArray list = day == null ? null : day.optJSONArray("items");
                items = list == null ? new JSONArray() : list;
            } catch (Exception e) {
                items = new JSONArray();
            }
        }

        @Override
        public void onDestroy() {
            items = new JSONArray();
        }

        @Override
        public int getCount() {
            return items.length();
        }

        @Override
        public RemoteViews getViewAt(int position) {
            JSONObject it = items.optJSONObject(position);
            if (it == null) return null;
            RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.widget_nutrition_item);

            String name = it.optString("name", "");
            int kcal = Math.max(0, it.optInt("kcal", 0));
            int qty = Math.max(0, it.optInt("qty", 0));
            String meal = it.optString("meal", "");
            int index = it.optInt("index", -1);

            v.setTextViewText(R.id.w_nut_item_name, NutritionWidgetProvider.clipText(name, 18));
            // Порция в строке — как в дневнике («150 г · 248 ккал»). Раньше вес
            // был только в TalkBack: в списке не было видно, сколько добавлено.
            String amount = qty > 0
                    ? (kcal > 0
                            ? ctx.getString(R.string.nut_item_amount_qty_kcal, qty, kcal)
                            : ctx.getString(R.string.nut_item_amount_qty, qty))
                    : (kcal > 0 ? ctx.getString(R.string.nut_item_amount_kcal, kcal) : "");
            v.setTextViewText(R.id.w_nut_item_kcal, amount);

            // TalkBack: строка читается цельной фразой, а не «название, цифра, ✕».
            StringBuilder row = new StringBuilder(name);
            if (qty > 0) row.append(ctx.getString(R.string.nut_item_a11y_qty, qty));
            if (kcal > 0) row.append(ctx.getString(R.string.nut_item_a11y_kcal, kcal));
            if (!meal.isEmpty()) row.append(", ").append(meal);
            v.setContentDescription(R.id.w_nut_item_root, ctx.getString(R.string.nut_item_a11y_edit, row.toString()));

            // Клики строки и «✕» идут через fill-in intent в общий шаблон
            // ListView (NutritionWidgetProvider.setPendingIntentTemplate):
            // прямой setOnClickPendingIntent внутри RemoteViewsService на Android 12+
            // launcher игнорирует. Тап по строке — правка порции: тот же нативный
            // редактор, только запись уже есть в дневнике (адрес уходит в extras).
            // «✕» остаётся отдельной кнопкой: случайное касание строки ничего не удаляет.
            Intent editFill = new Intent();
            editFill.putExtra(NutritionWidgetProvider.EXTRA_ITEM_KIND, "edit");
            editFill.putExtra(NutritionWidgetProvider.EXTRA_WIDGET_ID, widgetId);
            editFill.putExtra(NutritionWidgetProvider.EXTRA_DATE, date);
            editFill.putExtra(NutritionWidgetProvider.EXTRA_MEAL, meal);
            editFill.putExtra(NutritionWidgetProvider.EXTRA_INDEX, index);
            editFill.putExtra(WidgetQuickAddActivity.EXTRA_KIND, WidgetQuickAddActivity.KIND_FOOD);
            editFill.putExtra(WidgetQuickAddActivity.EXTRA_EDIT, true);
            editFill.putExtra(WidgetQuickAddActivity.EXTRA_DATE, date);
            editFill.putExtra(WidgetQuickAddActivity.EXTRA_MEAL, meal);
            editFill.putExtra(WidgetQuickAddActivity.EXTRA_ITEM_INDEX, index);
            editFill.putExtra(WidgetQuickAddActivity.EXTRA_QTY, qty > 0 ? qty : 100);
            editFill.putExtra(WidgetQuickAddActivity.EXTRA_NAME, name);
            editFill.putExtra(WidgetQuickAddActivity.EXTRA_KCAL, kcal);
            editFill.putExtra(WidgetQuickAddActivity.EXTRA_P, Math.max(0, it.optInt("p", 0)));
            editFill.putExtra(WidgetQuickAddActivity.EXTRA_F, Math.max(0, it.optInt("f", 0)));
            editFill.putExtra(WidgetQuickAddActivity.EXTRA_C, Math.max(0, it.optInt("c", 0)));
            editFill.putExtra(WidgetQuickAddActivity.EXTRA_FOOD_ID, it.optString("foodId", ""));
            v.setOnClickFillInIntent(R.id.w_nut_item_root, editFill);

            Intent delFill = new Intent();
            delFill.putExtra(NutritionWidgetProvider.EXTRA_ITEM_KIND, "delete");
            delFill.putExtra(NutritionWidgetProvider.EXTRA_WIDGET_ID, widgetId);
            delFill.putExtra(NutritionWidgetProvider.EXTRA_DATE, date);
            delFill.putExtra(NutritionWidgetProvider.EXTRA_MEAL, meal);
            delFill.putExtra(NutritionWidgetProvider.EXTRA_INDEX, index);
            v.setOnClickFillInIntent(R.id.w_nut_item_del, delFill);
            v.setContentDescription(R.id.w_nut_item_del, ctx.getString(R.string.nut_item_delete_cd, name));
            return v;
        }

        @Override
        public RemoteViews getLoadingView() {
            return null;
        }

        @Override
        public int getViewTypeCount() {
            return 1;
        }

        @Override
        public long getItemId(int position) {
            return position;
        }

        @Override
        public boolean hasStableIds() {
            return false;
        }
    }
}
