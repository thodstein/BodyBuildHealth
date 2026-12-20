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
 * Строки приходят из RemoteViewsService и скроллятся обычным ListView; источник —
 * тот же `WidgetStore.KEY_WORKOUT`, что читает провайдер. Тап по строке открывает
 * проведение, «✓» (id `w_wo_item_add`) пишет следующий целевой подход в один тап
 * через {@link WorkoutActionReceiver} (очередь + оптимистичный снапшот), «✎»
 * (`w_wo_item_edit`) открывает нативный редактор подхода с подстановкой цели.
 *
 * Если валидной цели нет (нули/пусто), «✓» открывает редактор, а не пишет 0 кг.
 */
public class WorkoutItemsWidgetService extends RemoteViewsService {

    /** Предохранитель: JS уже режет снапшот до 40, лишние строки не рисуем. */
    private static final int MAX_ITEMS = 40;

    private static final int C_ACCENT = 0xFFC9F73A;
    private static final int C_MUTED = 0xFF8FA3C4;
    private static final int C_TEXT = 0xFFFFFFFF;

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
        private JSONObject snapshot = new JSONObject();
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
                snapshot = d;
                JSONArray list = d.optJSONArray("exercises");
                items = list == null ? new JSONArray() : list;
                dayIndex = d.has("dayIndex") && d.optInt("planDays", 0) > 0
                        ? Math.max(0, d.optInt("dayIndex", 0))
                        : -1;
            } catch (Exception e) {
                snapshot = new JSONObject();
                items = new JSONArray();
                dayIndex = -1;
            }
        }

        @Override
        public void onDestroy() {
            items = new JSONArray();
            snapshot = new JSONObject();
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
            boolean bodyweight = ex.optBoolean("bodyweight", false);
            boolean isNext = ex.optBoolean("isNext", false);
            WorkoutSnapshot.CurrentInfo cur = WorkoutSnapshot.current(snapshot);
            boolean isCurrent = (cur.exerciseIndex >= 0 && cur.exerciseIndex == position)
                    || (!cur.exerciseName.isEmpty() && cur.exerciseName.equals(name));

            // «2/4 · 80×8 → 82.5×8»: прогресс + прошлый/целевой подход.
            String progress = planned > 0 ? (done + "/" + planned) : String.valueOf(done);
            String lastTxt = "";
            JSONObject lastObj = ex.optJSONObject("lastSet");
            if (lastObj != null) {
                lastTxt = WorkoutSnapshot.formatSetFor(snapshot,
                        lastObj.optDouble("weight", 0), lastObj.optInt("reps", 0), bodyweight);
            } else if (done > 0 && weight > 0 && reps > 0) {
                lastTxt = WorkoutSnapshot.formatSetFor(snapshot, weight, reps, bodyweight);
            }
            String nextTxt = "";
            JSONObject nextObj = ex.optJSONObject("nextSet");
            if (nextObj != null) {
                nextTxt = WorkoutSnapshot.formatSetFor(snapshot,
                        nextObj.optDouble("weight", 0), nextObj.optInt("reps", 0), bodyweight);
            } else if (done == 0 && weight > 0 && reps > 0) {
                nextTxt = WorkoutSnapshot.formatSetFor(snapshot, weight, reps, bodyweight);
            }
            String flow;
            if (!lastTxt.isEmpty() && !nextTxt.isEmpty()) flow = lastTxt + " → " + nextTxt;
            else if (!nextTxt.isEmpty()) flow = "цель " + nextTxt;
            else if (!lastTxt.isEmpty()) flow = lastTxt;
            else flow = "";
            String summary;
            if (!flow.isEmpty()) summary = progress + " · " + flow;
            else if (!plan.isEmpty()) summary = progress + " · " + plan;
            else summary = progress;

            v.setTextViewText(R.id.w_wo_item_idx, String.valueOf(position + 1));
            v.setTextViewText(R.id.w_wo_item_name, name);
            v.setTextViewText(R.id.w_wo_item_plan, summary.isEmpty() ? " " : summary);
            v.setTextViewText(R.id.w_wo_item_done, planned > 0 ? (done + "/" + planned) : String.valueOf(done));
            v.setTextColor(R.id.w_wo_item_done, planned > 0 && done >= planned ? C_ACCENT : C_MUTED);
            v.setTextColor(R.id.w_wo_item_name, (isNext || isCurrent) ? C_ACCENT : C_TEXT);
            try {
                // Мягкая подсветка текущего/следующего упражнения (без фоновых drawable).
                int bg = isCurrent ? 0x1F2A4A75 : (isNext ? 0x1AC9F73A : 0x00000000);
                v.setInt(R.id.w_wo_item_root, "setBackgroundColor", bg);
            } catch (Exception ignored) {}

            WorkoutSnapshot.Target target = WorkoutSnapshot.exerciseTarget(snapshot, ex, position);

            // TalkBack: строка читается цельной фразой, кнопка — что именно запишет.
            String rowA11y = name
                    + (summary.isEmpty() ? "" : ", " + summary)
                    + ", " + (planned > 0 ? (done + " из " + planned) : String.valueOf(done)) + " подходов";
            if (isNext) rowA11y = rowA11y + ", следующее упражнение";
            else if (isCurrent) rowA11y = rowA11y + ", текущее упражнение";
            v.setContentDescription(R.id.w_wo_item_root, rowA11y + ". Открыть проведение тренировки");

            // Клики строки идут через fill-in intent в общий шаблон ListView
            // (WorkoutWidgetProvider.setPendingIntentTemplate): прямые
            // setOnClickPendingIntent внутри RemoteViewsService на Android 12+
            // launcher игнорирует.
            Intent rowFill = new Intent();
            rowFill.putExtra(WorkoutActionReceiver.EXTRA_ITEM_KIND, "open");
            rowFill.putExtra(WidgetStore.EXTRA_DAY_INDEX, dayIndex);
            rowFill.putExtra(WidgetStore.EXTRA_EXERCISE, name);
            v.setOnClickFillInIntent(R.id.w_wo_item_root, rowFill);

            // «✎» в строке: нативный редактор подхода с подстановкой цели/плана.
            Intent editFill = new Intent();
            editFill.putExtra(WorkoutActionReceiver.EXTRA_ITEM_KIND, "edit");
            editFill.putExtra(WidgetQuickAddActivity.EXTRA_KIND, WidgetQuickAddActivity.KIND_SET);
            editFill.putExtra(WidgetQuickAddActivity.EXTRA_EXERCISE, name);
            // Снапшот JS помечает упражнения без отягощения: редактор разрешит вес 0.
            WorkoutWidgetProvider.putBodyweightExtra(editFill, ex);
            double prefillWeight = target != null && target.weight > 0
                    ? target.weight
                    : weight;
            int prefillReps = target != null && target.reps > 0
                    ? target.reps
                    : reps;
            // Дробный вес (12.5 кг) не должен превращаться в 12 при подстановке;
            // в imperial редактор ждёт lb (обратно в кг переведёт saveSet).
            String weightText = prefillWeight > 0
                    ? WorkoutSnapshot.formatWeightFor(snapshot, prefillWeight) : "";
            editFill.putExtra(WidgetQuickAddActivity.EXTRA_WEIGHT, weightText);
            editFill.putExtra(WidgetQuickAddActivity.EXTRA_REPS, prefillReps > 0 ? String.valueOf(prefillReps) : "");
            // RIR — только назначенный (0…10): null/нет поля — extra не пишем,
            // иначе «не назначали» превратится в «0» (до отказа).
            Integer prefillRir = target != null ? target.rir : WorkoutSnapshot.rirOf(ex, "rir");
            if (prefillRir != null) {
                editFill.putExtra(WidgetQuickAddActivity.EXTRA_RIR, String.valueOf(prefillRir));
            }
            int prefillSetNum = target != null && target.setNumber > 0 ? target.setNumber : done + 1;
            editFill.putExtra(WidgetQuickAddActivity.EXTRA_SET_NUM, prefillSetNum);
            editFill.putExtra(WidgetQuickAddActivity.EXTRA_REST_SEC, restSec);
            v.setOnClickFillInIntent(R.id.w_wo_item_edit, editFill);
            v.setContentDescription(R.id.w_wo_item_edit, "Изменить подход: " + name);

            // «✓» в строке: один тап — подход следующей целью (nextSet → lastSet →
            // план). Нет валидной цели — открываем редактор, а не пишем 0 кг.
            if (target != null && target.valid()) {
                Intent addFill = new Intent();
                addFill.putExtra(WorkoutActionReceiver.EXTRA_ITEM_KIND, "add");
                addFill.putExtra(WorkoutActionReceiver.EXTRA_EXERCISE, target.exerciseName);
                addFill.putExtra(WorkoutActionReceiver.EXTRA_WEIGHT, target.weight);
                addFill.putExtra(WorkoutActionReceiver.EXTRA_REPS, target.reps);
                addFill.putExtra(WorkoutActionReceiver.EXTRA_RIR,
                        target.rir == null ? -1 : target.rir);
                addFill.putExtra(WorkoutActionReceiver.EXTRA_SET_NUMBER, target.setNumber);
                if (target.bodyweight) addFill.putExtra(WorkoutActionReceiver.EXTRA_BODYWEIGHT, true);
                if (target.setType != null && !target.setType.isEmpty()) {
                    addFill.putExtra(WorkoutActionReceiver.EXTRA_SET_TYPE, target.setType);
                }
                if (target.side != null && !target.side.isEmpty()) {
                    addFill.putExtra(WorkoutActionReceiver.EXTRA_SIDE, target.side);
                }
                v.setOnClickFillInIntent(R.id.w_wo_item_add, addFill);
                v.setContentDescription(R.id.w_wo_item_add, "Записать подход: " + name);
            } else {
                v.setOnClickFillInIntent(R.id.w_wo_item_add, editFill);
                v.setContentDescription(R.id.w_wo_item_add, "Изменить подход: " + name);
            }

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
