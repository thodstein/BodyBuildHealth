package com.healthengine.app;

import android.app.PendingIntent;
import android.content.ComponentName;
import android.content.Intent;
import android.os.Build;
import android.service.quicksettings.Tile;
import android.service.quicksettings.TileService;

import com.healthengine.app.widgets.WidgetStore;

import org.json.JSONObject;

/**
 * Quick Settings Tile «Питание»: сабтайтл (API 29+) показывает калории дня
 * («1 380 / 2 500» или «осталось 1 120 ккал»), тап открывает приложение сразу
 * на листе «Добавить» (target nutrition_add → he:nut-open=add). Без открытия
 * приложения тап не пишет еду — для записи нужен нативный редактор/виджет.
 */
public class NutritionTileService extends TileService {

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
        final Intent i = new Intent(this, MainActivity.class);
        i.setAction(WidgetStore.ACTION_OPEN);
        i.putExtra(WidgetStore.EXTRA_TARGET, WidgetStore.TARGET_NUTRITION_ADD);
        i.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_NEW_TASK);
        final Runnable launch = () -> {
            try {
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
    }

    private void refresh() {
        try {
            Tile tile = getQsTile();
            if (tile == null) return;
            tile.setState(Tile.STATE_INACTIVE);
            tile.setLabel(getString(R.string.tile_nutrition_label));
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                try {
                    JSONObject d = WidgetStore.getJson(this, WidgetStore.KEY_NUTRITION);
                    int kcal = Math.max(0, d.optInt("kcal", 0));
                    int target = Math.max(0, d.optInt("targetKcal", 0));
                    String sub;
                    if (target > 0) {
                        int left = target - kcal;
                        sub = left >= 0
                                ? getString(R.string.tile_nutrition_sub_left, left)
                                : getString(R.string.tile_nutrition_sub_over, -left);
                    } else if (kcal > 0) {
                        sub = getString(R.string.tile_nutrition_sub_kcal, kcal);
                    } else {
                        sub = getString(R.string.tile_nutrition_sub_tap);
                    }
                    tile.setSubtitle(sub);
                    tile.setContentDescription(getString(R.string.tile_nutrition_label) + ": " + sub);
                } catch (Exception ignored) {}
            }
            tile.updateTile();
        } catch (Exception ignored) {}
    }

    public static void requestUpdate(android.content.Context ctx) {
        try {
            TileService.requestListeningState(ctx, new ComponentName(ctx, NutritionTileService.class));
        } catch (Exception ignored) {}
    }
}
