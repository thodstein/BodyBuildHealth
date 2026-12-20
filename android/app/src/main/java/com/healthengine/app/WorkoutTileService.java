package com.healthengine.app;

import android.app.PendingIntent;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.service.quicksettings.Tile;
import android.service.quicksettings.TileService;
import android.widget.Toast;

import com.healthengine.app.widgets.WidgetStore;
import com.healthengine.app.widgets.WorkoutActions;
import com.healthengine.app.widgets.WorkoutSnapshot;

import org.json.JSONObject;

/**
 * Quick Settings Tile «Тренировка» (Android 7+, minSdk 26).
 *
 * Нет живой сессии → тап ставит `workout_start` в очередь (оптимистично
 * «● Идёт») и открывает проведение тренировки. Сессия идёт → открывает
 * проведение, сфокусированное на текущем упражнении. Сабтайтл (API 29+)
 * показывает отдых / текущее упражнение / день плана.
 */
public class WorkoutTileService extends TileService {

    @Override
    public void onTileAdded() {
        refresh();
    }

    @Override
    public void onStartListening() {
        refresh();
    }

    @Override
    public void onClick() {
        try {
            JSONObject d = WidgetStore.getJson(this, WidgetStore.KEY_WORKOUT);
            if (!d.optBoolean("live", false)) {
                boolean ok = WorkoutActions.startWorkout(this);
                if (!ok) {
                    Toast.makeText(this, "Не удалось начать тренировку: нет места", Toast.LENGTH_SHORT).show();
                }
                d = WidgetStore.getJson(this, WidgetStore.KEY_WORKOUT);
                refresh();
            }
            final JSONObject snap = d;
            final Runnable launch = () -> {
                try {
                    Intent i = WorkoutActions.openRunIntent(this, snap, "he://tile/workout");
                    i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    if (Build.VERSION.SDK_INT >= 34) {
                        PendingIntent pi = PendingIntent.getActivity(this, 0, i,
                                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
                        startActivityAndCollapse(pi);
                    } else {
                        startActivityAndCollapse(i);
                    }
                } catch (Exception ignored) {}
            };
            try {
                if (isLocked()) unlockAndRun(launch);
                else launch.run();
            } catch (Exception e) {
                try {
                    launch.run();
                } catch (Exception ignored) {}
            }
        } catch (Exception ignored) {}
    }

    private void refresh() {
        try {
            Tile tile = getQsTile();
            if (tile == null) return;
            JSONObject d = WidgetStore.getJson(this, WidgetStore.KEY_WORKOUT);
            boolean live = d.optBoolean("live", false);
            tile.setState(live ? Tile.STATE_ACTIVE : Tile.STATE_INACTIVE);
            tile.setLabel(getString(R.string.tile_workout_label));
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                try {
                    String sub = WorkoutSnapshot.tileSubtitle(d);
                    tile.setSubtitle(sub);
                    tile.setContentDescription(getString(R.string.tile_workout_label) + ": " + sub);
                } catch (Exception ignored) {}
            }
            tile.updateTile();
        } catch (Exception ignored) {}
    }

    /** Попросить систему перечитать состояние плитки после синка/действия. */
    public static void requestUpdate(Context ctx) {
        try {
            TileService.requestListeningState(ctx, new ComponentName(ctx, WorkoutTileService.class));
        } catch (Exception ignored) {}
    }
}
