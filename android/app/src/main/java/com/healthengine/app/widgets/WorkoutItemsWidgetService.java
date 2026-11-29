package com.healthengine.app.widgets;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.widget.RemoteViews;
import android.widget.RemoteViewsService;

import com.healthengine.app.MainActivity;
import com.healthengine.app.R;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Список упражнений дня на виджете «Проведение тренировки».
 *
 * Фиксированные ROW_IDS 1..5 больше не нужны: обычный ListView в RemoteViews
 * скроллить не умеет, поэтому строки приходят из RemoteViewsService. Источник —
 * тот же `WidgetStore.KEY_WORKOUT`, что читает провайдер: набор строк и шапка
 * не расходятся.
 *
 * Тап по строке открывает проведение в приложении, «＋» — нативный редактор
 * подхода с теми же extras, что раньше вешал провайдер (упражнение, вес,
 * повторы, RIR, номер подхода, отдых).
 */
public class WorkoutItemsWidgetService extends RemoteViewsService {

    /** Предохранитель: JS уже режет снапшот до 40, лишние строки не рисуем. */
    private static final int MAX_ITEMS = 40;

    private static final int C_ACCENT = 0xFFC9F73A;
    private static final int C_MUTED = 0xFF8FA3C4;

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
        /** День плана для тапа по строке; −1 — в снапшоте его не было. */
        private int dayIndex = -1;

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
                JSONObject d = WidgetStore.getJson(ctx, WidgetStore.KEY_WORKOUT);
                JSONArray list = d.optJSONArray("exercises");
                items = list == null ? new JSONArray() : list;
                dayIndex = d.has("dayIndex") && d.optInt("planDays", 0) > 0
                        ? Math.max(0, d.optInt("dayIndex", 0))
                        : -1;
            } catch (Exception e) {
                items = new JSONArray();
                dayIndex = -1;
            }
        }

        @Override
        public void onDestroy() {
            items = new JSONArray();
        }

        @Override
        public int getCount() {
            return Math.min(items.length(), MAX_ITEMS);
        }

        @Override
        public RemoteViews getViewAt(int position) {
            JSONObject ex = items.optJSONObject(position);
            if (ex == null) return null;
            RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.widget_workout_item);

            String name = ex.optString("name", "Упражнение");
            String plan = ex.optString("plan", "");
            int done = Math.max(0, ex.optInt("done", 0));
            int planned = Math.max(0, ex.optInt("planned", 0));
            double weight = Math.max(0, ex.optDouble("weight", 0));
            int reps = Math.max(0, ex.optInt("reps", 0));
            int restSec = Math.max(0, ex.optInt("restSec", 0));

            v.setTextViewText(R.id.w_wo_item_idx, String.valueOf(position + 1));
            v.setTextViewText(R.id.w_wo_item_name, name);
            v.setTextViewText(R.id.w_wo_item_plan, plan.isEmpty() ? " " : plan);
            v.setTextViewText(R.id.w_wo_item_done, planned > 0 ? (done + "/" + planned) : String.valueOf(done));
            v.setTextColor(R.id.w_wo_item_done, planned > 0 && done >= planned ? C_ACCENT : C_MUTED);

            // TalkBack: строка читается цельной фразой, кнопка — что именно запишет.
            String rowA11y = name
                    + (plan.isEmpty() ? "" : ", " + plan)
                    + ", " + (planned > 0 ? (done + " из " + planned) : String.valueOf(done)) + " подходов";
            v.setContentDescription(R.id.w_wo_item_root, rowA11y + ". Открыть проведение тренировки");
            v.setContentDescription(R.id.w_wo_item_add, "Записать подход: " + name);

            // Тап по строке — открыть проведение сразу на дне и упражнении строки.
            // Intent собираем сами (как TrainingWidgetProvider.openApp), но с
            // day_index/exercise: JS по ним открывает нужный день плана.
            Intent rowIntent = new Intent(ctx, MainActivity.class);
            rowIntent.setAction(WidgetStore.ACTION_OPEN);
            rowIntent.putExtra(WidgetStore.EXTRA_TARGET, WidgetStore.TARGET_TRAINING_RUN);
            rowIntent.putExtra(WidgetStore.EXTRA_DAY_INDEX, dayIndex);
            rowIntent.putExtra(WidgetStore.EXTRA_EXERCISE, name);
            rowIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            // data делает PendingIntent уникальным: extras в сравнении не участвуют.
            rowIntent.setData(Uri.parse("he://wo-row/" + widgetId + "/" + position));
            v.setOnClickPendingIntent(R.id.w_wo_item_root, PendingIntent.getActivity(ctx,
                    widgetId * 100 + 60 + position, rowIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));

            // «＋» в строке: нативный редактор подхода с подстановкой плана.
            Intent setIntent = new Intent(ctx, WidgetQuickAddActivity.class);
            setIntent.setAction(WidgetQuickAddActivity.ACTION_SET);
            setIntent.putExtra(WidgetQuickAddActivity.EXTRA_KIND, WidgetQuickAddActivity.KIND_SET);
            setIntent.putExtra(WidgetQuickAddActivity.EXTRA_EXERCISE, name);
            // Снапшот JS помечает упражнения без отягощения: редактор разрешит вес 0.
            WorkoutWidgetProvider.putBodyweightExtra(setIntent, ex);
            // Дробный вес (12.5 кг) не должен превращаться в 12 при подстановке.
            String weightText =
                    weight > 0
                            ? (weight == Math.floor(weight) ? String.valueOf((int) weight) : String.valueOf(weight))
                            : "";
            setIntent.putExtra(WidgetQuickAddActivity.EXTRA_WEIGHT, weightText);
            setIntent.putExtra(WidgetQuickAddActivity.EXTRA_REPS, reps > 0 ? String.valueOf(reps) : "");
            // RIR — только назначенный (0…10): null/нет поля — extra не пишем,
            // иначе «не назначали» превратится в «0» (до отказа).
            if (ex.has("rir") && !ex.isNull("rir")) {
                int rir = Math.max(0, Math.min(10, ex.optInt("rir", 0)));
                setIntent.putExtra(WidgetQuickAddActivity.EXTRA_RIR, String.valueOf(rir));
            }
            setIntent.putExtra(WidgetQuickAddActivity.EXTRA_SET_NUM, done + 1);
            setIntent.putExtra(WidgetQuickAddActivity.EXTRA_REST_SEC, restSec);
            setIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            // data делает PendingIntent уникальным: extras в сравнении не участвуют,
            // и без data «＋» всех строк срабатывал бы как у первой.
            setIntent.setData(Uri.parse("he://wo-set/" + widgetId + "/" + position));
            v.setOnClickPendingIntent(R.id.w_wo_item_add, PendingIntent.getActivity(ctx,
                    widgetId * 100 + position, setIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));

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
