package com.healthengine.app.widgets;

import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.content.Intent;
import android.os.SystemClock;
import android.widget.RemoteViews;
import android.widget.RemoteViewsService;

import com.healthengine.app.R;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Строки ListView виджета «Проведение тренировки».
 *
 * Список скроллится обычным ListView; источник — `WidgetStore.KEY_WORKOUT`.
 * Первыми идут служебные строки (если есть упражнения):
 *  - встроенный редактор подхода «Ручной ввод»: упражнение/цель, вес и повторы
 *    кнопками −/+, RIR 0…10 или «—», сброс и «✓ Записать» — без открытия
 *    приложения (клики идут fill-in действиями в WorkoutActionReceiver);
 *  - встроенный настраиваемый таймер: системный Chronometer, три пресета из
 *    настройки экземпляра виджета, старт/пауза/сброс и «⚙».
 * Далее — строки упражнений: тап по строке открывает проведение, «✎» выбирает
 * упражнение для встроенного редактора, «✓» пишет следующий целевой подход в
 * один тап через {@link WorkoutActionReceiver}, «⋯» открывает подробный
 * нативный редактор подхода.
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
        private WorkoutInlineState.Draft draft;
        private boolean timerVisible;
        private final int[] timerPresets = new int[] {60, 90, 180};
        private JSONObject timerState = new JSONObject();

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
            try {
                draft = WorkoutInlineState.resolve(ctx, snapshot, widgetId);
                if (draft != null && !draft.valid) draft = null;
            } catch (Exception e) {
                draft = null;
            }
            try {
                timerVisible = WidgetStore.getWorkoutTimerVisible(ctx, widgetId);
                for (int slot = 1; slot <= 3; slot++) {
                    timerPresets[slot - 1] = WidgetStore.getWorkoutTimerPreset(ctx, widgetId, slot);
                }
                timerState = WidgetStore.getTimer(ctx);
            } catch (Exception e) {
                timerVisible = false;
                timerState = new JSONObject();
            }
        }

        @Override
        public void onDestroy() {
            items = new JSONArray();
            snapshot = new JSONObject();
            draft = null;
            timerState = new JSONObject();
        }

        private boolean hasEditor() {
            return draft != null && draft.valid;
        }

        private int headerCount() {
            // Редактор подхода живёт только при наличии упражнений; таймер
            // полезен и в день отдыха/без плана, поэтому показывается и в пустом дне.
            int n = 0;
            if (hasEditor()) n += 1;
            if (timerVisible) n += 1;
            return n;
        }

        @Override
        public int getCount() {
            return Math.min(items.length(), MAX_ITEMS) + headerCount();
        }

        @Override
        public RemoteViews getViewAt(int position) {
            if (position < 0 || position >= getCount()) return null;
            int header = headerCount();
            int pos = 0;
            if (hasEditor()) {
                if (position == pos) return editorView();
                pos += 1;
            }
            if (timerVisible) {
                if (position == pos) return timerView();
            }
            if (items.length() == 0) return null;
            int exercisePos = position - header;
            if (exercisePos < 0 || exercisePos >= Math.min(items.length(), MAX_ITEMS)) return null;
            return exerciseViewAt(exercisePos);
        }

        // ---- Встроенный редактор подхода ----

        private RemoteViews editorView() {
            RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.widget_workout_editor);
            WorkoutInlineState.Draft d = draft;
            if (d == null || !d.valid) return v;
            v.setTextViewText(R.id.w_wo_ed_name, d.exerciseName);
            v.setTextViewText(R.id.w_wo_ed_set, d.setTotal > 0
                    ? ctx.getString(R.string.widget_workout_ed_set_total, d.setNumber, d.setTotal)
                    : ctx.getString(R.string.widget_workout_ed_set, d.setNumber));
            v.setTextViewText(R.id.w_wo_ed_target, WorkoutInlineState.targetLine(ctx, snapshot, d));

            boolean imperial = WorkoutSnapshot.isImperial(snapshot);
            v.setTextViewText(R.id.w_wo_ed_weight_label, ctx.getString(
                    imperial ? R.string.nut_qa_label_weight_lb : R.string.nut_qa_label_weight_kg));
            String weightText = (d.bodyweight && d.weightKg <= 0)
                    ? ctx.getString(R.string.widget_workout_ed_bodyweight)
                    : WorkoutSnapshot.formatWeightFor(snapshot, d.weightKg);
            v.setTextViewText(R.id.w_wo_ed_weight, weightText);
            v.setTextViewText(R.id.w_wo_ed_reps_label, ctx.getString(R.string.widget_workout_ed_reps));
            v.setTextViewText(R.id.w_wo_ed_reps, String.valueOf(d.reps));

            String rirText = d.rirTouched && d.rir != null
                    ? ctx.getString(R.string.widget_workout_ed_rir_value, d.rir)
                    : ctx.getString(R.string.widget_workout_ed_rir_none);
            v.setTextViewText(R.id.w_wo_ed_rir, rirText);
            v.setTextViewText(R.id.w_wo_ed_reset, ctx.getString(R.string.widget_workout_ed_reset));
            v.setTextViewText(R.id.w_wo_ed_save, ctx.getString(R.string.widget_workout_ed_save));

            bindDraftFill(v, R.id.w_wo_ed_weight_minus, WorkoutInlineState.OP_WEIGHT_MINUS,
                    "Уменьшить вес");
            bindDraftFill(v, R.id.w_wo_ed_weight_plus, WorkoutInlineState.OP_WEIGHT_PLUS,
                    "Увеличить вес");
            bindDraftFill(v, R.id.w_wo_ed_reps_minus, WorkoutInlineState.OP_REPS_MINUS,
                    "Уменьшить число повторений");
            bindDraftFill(v, R.id.w_wo_ed_reps_plus, WorkoutInlineState.OP_REPS_PLUS,
                    "Увеличить число повторений");
            bindDraftFill(v, R.id.w_wo_ed_rir, WorkoutInlineState.OP_RIR_NEXT,
                    rirText + (d.rirTouched ? ", изменить RIR" : ", RIR не задан — выбрать"));
            bindDraftFill(v, R.id.w_wo_ed_reset, WorkoutInlineState.OP_RESET,
                    "Сбросить значения к цели");
            bindDraftFill(v, R.id.w_wo_ed_save, WorkoutInlineState.OP_SAVE,
                    "Записать подход: " + d.exerciseName + ", " + weightText + " × " + d.reps);
            v.setContentDescription(R.id.w_wo_ed_root,
                    "Ввод подхода: " + d.exerciseName + ", " + rirText);
            return v;
        }

        private void bindDraftFill(RemoteViews v, int viewId, String op, String cd) {
            Intent fill = new Intent();
            fill.putExtra(WorkoutActionReceiver.EXTRA_ITEM_KIND, "draft");
            fill.putExtra(WorkoutActionReceiver.EXTRA_WIDGET_ID, widgetId);
            fill.putExtra(WorkoutActionReceiver.EXTRA_DRAFT_OP, op);
            // Токен рендера: запоздалый/двойной тап со старой строки не запишет
            // подход повторно или уже другому упражнению.
            fill.putExtra(WorkoutActionReceiver.EXTRA_DRAFT_BASE,
                    draft != null ? draft.baseKey : "");
            v.setOnClickFillInIntent(viewId, fill);
            v.setContentDescription(viewId, cd);
        }

        // ---- Встроенный настраиваемый таймер ----

        private RemoteViews timerView() {
            RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.widget_workout_timer);
            JSONObject st = timerState == null ? new JSONObject() : timerState;
            boolean running = st.optBoolean("running", false);
            int duration = st.optInt("durationSec", 90);
            if (duration <= 0) duration = 90;
            if (duration > 3600) duration = 3600;
            int remaining = st.optInt("remainingSec", duration);
            long nowElapsed = SystemClock.elapsedRealtime();
            long endAt = st.optLong("endAt", 0L);
            if (running) {
                remaining = endAt > 0
                        ? (int) Math.max(0, (endAt - nowElapsed) / 1000L)
                        : remaining;
            }
            remaining = WorkoutSnapshot.clamp(remaining, 0, 3600);
            boolean active = running && remaining > 0;
            boolean done = !active && remaining <= 0;

            String label;
            if (active) label = ctx.getString(R.string.widget_workout_timer_running);
            else if (done) label = ctx.getString(R.string.widget_workout_timer_done);
            else if (remaining < duration) label = ctx.getString(R.string.widget_workout_timer_paused);
            else label = ctx.getString(R.string.widget_workout_timer_title);
            v.setTextViewText(R.id.w_wo_timer_label, label);

            boolean chronoBound = false;
            if (active) {
                try {
                    v.setChronometerCountDown(R.id.w_wo_timer_chrono, true);
                    v.setChronometer(R.id.w_wo_timer_chrono,
                            nowElapsed + remaining * 1000L, null, true);
                    chronoBound = true;
                } catch (Throwable ignored) {
                    chronoBound = false;
                }
            }
            if (chronoBound) {
                v.setViewVisibility(R.id.w_wo_timer_chrono, android.view.View.VISIBLE);
                v.setViewVisibility(R.id.w_wo_timer_static, android.view.View.GONE);
            } else {
                v.setViewVisibility(R.id.w_wo_timer_chrono, android.view.View.GONE);
                v.setViewVisibility(R.id.w_wo_timer_static, android.view.View.VISIBLE);
                v.setTextViewText(R.id.w_wo_timer_static, WorkoutSnapshot.formatClock(remaining));
            }

            int[] presetIds = new int[] {R.id.w_wo_timer_p1, R.id.w_wo_timer_p2, R.id.w_wo_timer_p3};
            for (int i = 0; i < presetIds.length; i++) {
                int seconds = WorkoutSnapshot.clamp(timerPresets[i], 15, 600);
                String text = formatTimerShort(seconds);
                v.setTextViewText(presetIds[i], text);
                bindTimerFill(v, presetIds[i], TimerWidgetProvider.CMD_PRESET, seconds,
                        ctx.getString(R.string.widget_workout_timer_preset_cd, text));
            }
            boolean showPause = active;
            v.setTextViewText(R.id.w_wo_timer_toggle, ctx.getString(
                    showPause ? R.string.widget_workout_timer_pause : R.string.widget_workout_timer_start));
            bindTimerFill(v, R.id.w_wo_timer_toggle, TimerWidgetProvider.CMD_TOGGLE, 0,
                    showPause ? "Пауза таймера" : "Запустить таймер");
            v.setTextViewText(R.id.w_wo_timer_reset, ctx.getString(R.string.widget_workout_timer_reset));
            bindTimerFill(v, R.id.w_wo_timer_reset, TimerWidgetProvider.CMD_RESET, 0,
                    "Сбросить таймер");
            String cfgCd = ctx.getString(R.string.widget_workout_timer_cfg_cd);
            Intent cfg = new Intent();
            cfg.putExtra(WorkoutActionReceiver.EXTRA_ITEM_KIND, "configure");
            cfg.putExtra(WorkoutActionReceiver.EXTRA_WIDGET_ID, widgetId);
            v.setOnClickFillInIntent(R.id.w_wo_timer_cfg, cfg);
            v.setContentDescription(R.id.w_wo_timer_cfg, cfgCd);
            // Когда упражнений нет, таймер — единственная строка списка: не теряем
            // пояснение пустого дня/отсутствующего плана (w_wo_empty скрыт).
            String emptyHint = "";
            if (items.length() == 0) {
                int planDays = Math.max(0, snapshot.optInt("planDays", 0));
                String snapTitle = snapshot.optString("title", "");
                if (planDays > 0) emptyHint = "День отдыха — упражнений нет";
                else if (snapTitle.startsWith("✓")) emptyHint = "Готово к следующей тренировке";
                else emptyHint = "План не найден — откройте Тренировку";
            }
            v.setTextViewText(R.id.w_wo_timer_hint, emptyHint);
            v.setViewVisibility(R.id.w_wo_timer_hint,
                    emptyHint.isEmpty() ? android.view.View.GONE : android.view.View.VISIBLE);
            return v;
        }

        private void bindTimerFill(RemoteViews v, int viewId, String cmd, int seconds, String cd) {
            Intent fill = new Intent();
            fill.putExtra(WorkoutActionReceiver.EXTRA_ITEM_KIND, "timer");
            fill.putExtra(WorkoutActionReceiver.EXTRA_WIDGET_ID, widgetId);
            fill.putExtra(WorkoutActionReceiver.EXTRA_TIMER_CMD, cmd);
            fill.putExtra(WorkoutActionReceiver.EXTRA_TIMER_SECONDS, seconds);
            v.setOnClickFillInIntent(viewId, fill);
            if (cd != null) v.setContentDescription(viewId, cd);
        }

        private static String formatTimerShort(int seconds) {
            int s = Math.max(0, seconds);
            int m = s / 60;
            int r = s % 60;
            return m + ":" + (r < 10 ? "0" : "") + r;
        }

        // ---- Строка упражнения ----

        private RemoteViews exerciseViewAt(int position) {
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
            boolean isSelected = draft != null && draft.valid && name.equals(draft.exerciseName);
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
            v.setTextColor(R.id.w_wo_item_name, (isNext || isCurrent || isSelected) ? C_ACCENT : C_TEXT);
            try {
                // Мягкая подсветка текущего/следующего/выбранного упражнения.
                int bg = isSelected
                        ? 0x262A4A75
                        : (isCurrent ? 0x1F2A4A75 : (isNext ? 0x1AC9F73A : 0x00000000));
                v.setInt(R.id.w_wo_item_root, "setBackgroundColor", bg);
            } catch (Exception ignored) {}

            WorkoutSnapshot.Target target = WorkoutSnapshot.exerciseTarget(snapshot, ex, position);

            // TalkBack: строка читается цельной фразой, кнопка — что именно запишет.
            String rowA11y = name
                    + (summary.isEmpty() ? "" : ", " + summary)
                    + ", " + (planned > 0 ? (done + " из " + planned) : String.valueOf(done)) + " подходов";
            if (isNext) rowA11y = rowA11y + ", следующее упражнение";
            else if (isCurrent) rowA11y = rowA11y + ", текущее упражнение";
            if (isSelected) rowA11y = rowA11y + ", выбрано для ввода в виджете";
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

            // «⋯» в строке: подробный нативный редактор подхода с подстановкой цели/плана.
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
            v.setContentDescription(R.id.w_wo_item_edit, "Подробный редактор подхода: " + name);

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
            attachPickFill(v, name);
            return v;
        }

        private void attachPickFill(RemoteViews v, String name) {
            Intent pickFill = new Intent();
            pickFill.putExtra(WorkoutActionReceiver.EXTRA_ITEM_KIND, "pick");
            pickFill.putExtra(WorkoutActionReceiver.EXTRA_WIDGET_ID, widgetId);
            pickFill.putExtra(WorkoutActionReceiver.EXTRA_EXERCISE, name);
            v.setOnClickFillInIntent(R.id.w_wo_item_pick, pickFill);
            v.setContentDescription(R.id.w_wo_item_pick,
                    ctx.getString(R.string.widget_workout_ed_pick_cd, name));
        }

        @Override
        public RemoteViews getLoadingView() {
            return null;
        }

        @Override
        public int getViewTypeCount() {
            return 3;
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
