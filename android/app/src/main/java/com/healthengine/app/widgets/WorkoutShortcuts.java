package com.healthengine.app.widgets;

import android.content.Context;
import android.content.Intent;
import android.content.pm.ShortcutInfo;
import android.content.pm.ShortcutManager;
import android.graphics.drawable.Icon;
import android.net.Uri;
import android.os.Build;

import com.healthengine.app.MainActivity;
import com.healthengine.app.R;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.Collections;
import java.util.List;

/**
 * Динамический шорткат тренировки (long-press по иконке): живая сессия →
 * «Продолжить тренировку» (с фокусом на текущем упражнении), иначе —
 * «Начать тренировку». Статические шорткаты лежат в res/xml/shortcuts.xml;
 * при нехватке места/лимите лаунчера метод молча деградирует и не роняет sync.
 */
final class WorkoutShortcuts {

    static final String DYNAMIC_ID = "he_dyn_workout";
    private static final String PREF_SIG = "workout_shortcut_sig";

    private WorkoutShortcuts() {}

    private static String dayLabelSig(JSONObject d) {
        return d.optInt("planDays", 0) + ":" + d.optInt("dayIndex", 0) + ":"
                + WorkoutSnapshot.stripMarkers(d.optString("dayLabel", ""));
    }

    static void update(Context ctx) {
        if (ctx == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.N_MR1) return;
        try {
            ShortcutManager sm = ctx.getSystemService(ShortcutManager.class);
            if (sm == null) return;

            JSONObject d = WidgetStore.getJson(ctx, WidgetStore.KEY_WORKOUT);
            boolean live = d.optBoolean("live", false);
            String exercise = WorkoutSnapshot.current(d).exerciseName;
            if (live && exercise.isEmpty()) {
                JSONArray list = d.optJSONArray("exercises");
                if (list != null) {
                    for (int i = 0; i < list.length(); i++) {
                        JSONObject ex = list.optJSONObject(i);
                        if (ex != null && ex.optBoolean("isNext", false)) {
                            exercise = WorkoutSnapshot.clip(ex.optString("name", ""), 60);
                            break;
                        }
                    }
                }
            }

            Intent intent = new Intent(ctx, MainActivity.class);
            intent.setAction(WidgetStore.ACTION_OPEN);
            intent.putExtra(WidgetStore.EXTRA_TARGET, WidgetStore.TARGET_TRAINING_RUN);
            int planDays = Math.max(0, d.optInt("planDays", 0));
            if (planDays > 0) {
                int dayIndex = Math.max(0, Math.min(planDays - 1, d.optInt("dayIndex", 0)));
                intent.putExtra(WidgetStore.EXTRA_DAY_INDEX, dayIndex);
            }
            if (live && exercise != null && !exercise.isEmpty()) {
                intent.putExtra(WidgetStore.EXTRA_EXERCISE, exercise);
            }
            intent.setData(Uri.parse("he://shortcut/workout"));

            String shortLabel = live ? "Продолжить тренировку" : "Начать тренировку";
            String longLabel = live
                    ? ("Продолжить" + (exercise != null && !exercise.isEmpty() ? ": " + exercise : " тренировку"))
                    : "Начать тренировку дня";
            if (longLabel.length() > 120) longLabel = longLabel.substring(0, 120);

            String sig = (live ? "1" : "0") + "|" + (exercise == null ? "" : exercise)
                    + "|" + dayLabelSig(d);
            if (sig.equals(WidgetStore.prefs(ctx).getString(PREF_SIG, ""))) return;

            ShortcutInfo info = new ShortcutInfo.Builder(ctx, DYNAMIC_ID)
                    .setShortLabel(shortLabel)
                    .setLongLabel(longLabel)
                    .setIcon(Icon.createWithResource(ctx, R.mipmap.ic_launcher))
                    .setIntent(intent)
                    .build();

            int max = sm.getMaxShortcutCountPerActivity();
            int staticCount = 3;
            try {
                List<ShortcutInfo> manifest = sm.getManifestShortcuts();
                if (manifest != null) staticCount = manifest.size();
            } catch (Exception ignored) {}
            if (max <= staticCount) {
                // Места под динамический шорткат нет: не пытаемся вытеснить статические.
                try {
                    sm.removeAllDynamicShortcuts();
                } catch (Exception ignored) {}
                return;
            }
            try {
                sm.setDynamicShortcuts(Collections.singletonList(info));
                WidgetStore.prefs(ctx).edit().putString(PREF_SIG, sig).apply();
            } catch (IllegalArgumentException limit) {
                try {
                    sm.removeAllDynamicShortcuts();
                } catch (Exception ignored) {}
            }
        } catch (Exception ignored) {
            // Шорткаты — необязательный слой; лимит/rate-limit лаунчера не должен ломать синк.
        }
    }
}
