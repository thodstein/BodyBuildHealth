package com.healthengine.app.widgets;

import android.content.Context;
import android.content.res.ColorStateList;
import android.content.res.Configuration;
import android.os.Build;
import android.widget.RemoteViews;

import com.healthengine.app.R;

/**
 * Общий стиль виджетов: прозрачность фона и тема экземпляра (system/dark/light).
 *
 * RemoteViews не умеет менять альфу drawable, поэтому прозрачность хранится
 * в WidgetStore (100/85/70/50) и подставляется готовым drawable при сборке:
 * варианты фона лежат в res/drawable/widget_bg_aXX.xml.
 *
 * Тёмная тема (явная или системная в night mode) сохраняет прежние фоны
 * прозрачности; светлая — сплошной светлый фон widget_bg_light, тёмная
 * палитра текста widget_light_* и светлые tint'ы Streak ProgressBar. Динамические
 * цвета (дни/дельты/точки/пустые состояния) провайдеры резолвят сами через
 * {@link #resolveToken(Context, boolean, int)}, чтобы не терять семантику.
 */
final class WidgetStyle {

    private WidgetStyle() {}

    /** Drawable фона под текущую настройку прозрачности. */
    static int bgRes(Context ctx) {
        int opacity = WidgetStore.getWidgetOpacity(ctx);
        if (opacity <= 50) return R.drawable.widget_bg_a50;
        if (opacity <= 70) return R.drawable.widget_bg_a70;
        if (opacity <= 85) return R.drawable.widget_bg_a85;
        return R.drawable.widget_bg;
    }

    /** Подменить фон корня виджета (вызывать в конце сборки RemoteViews). */
    static RemoteViews apply(Context ctx, RemoteViews v, int rootId) {
        try {
            v.setInt(rootId, "setBackgroundResource", bgRes(ctx));
        } catch (Exception ignored) {
            /* фон — оформление, не повод ронять виджет */
        }
        return v;
    }

    static boolean isNightMode(Context ctx) {
        try {
            int mask = ctx.getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
            return mask == Configuration.UI_MODE_NIGHT_YES;
        } catch (Exception e) {
            return false;
        }
    }

    static String normalizeTheme(String theme) {
        if ("dark".equals(theme)) return "dark";
        if ("light".equals(theme)) return "light";
        return "system";
    }

    /** Итоговая тема: light|dark с учётом системного night mode для "system". */
    static boolean isLightEffective(Context ctx, String theme) {
        String t = normalizeTheme(theme);
        if ("light".equals(t)) return true;
        if ("dark".equals(t)) return false;
        return !isNightMode(ctx);
    }

    /** Перевод общего токена на светлую палитру (текст/сильный/приглушённый/акцент/опасность). */
    static int lightColorRes(int tokenRes) {
        if (tokenRes == R.color.widget_accent) return R.color.widget_light_accent;
        if (tokenRes == R.color.widget_danger) return R.color.widget_light_danger;
        if (tokenRes == R.color.widget_text_strong) return R.color.widget_light_text_strong;
        if (tokenRes == R.color.widget_muted) return R.color.widget_light_muted;
        if (tokenRes == R.color.widget_text) return R.color.widget_light_text;
        return R.color.widget_light_text;
    }

    /**
     * Тема-зависимый цвет токена для динамических setTextColor:
     * light → светлая палитра поверх widget_bg_light, иначе — исходный токен.
     */
    static int resolveToken(Context ctx, boolean light, int tokenRes) {
        if (!light) return ctx.getColor(tokenRes);
        return ctx.getColor(lightColorRes(tokenRes));
    }

    /** То же по строковой теме экземпляра (system учитывает системный night mode). */
    static int color(Context ctx, String theme, int tokenRes) {
        return resolveToken(ctx, isLightEffective(ctx, theme), tokenRes);
    }

    /**
     * Тематическая сборка W2–W4. RemoteViews с тем же layout диффится, а не
     * переинфлится, поэтому статические подписи (их не трогают bind/bindEmpty)
     * красятся явно в КАЖДОЙ сборке — и в light, и в dark — иначе после
     * переключения light→dark остаются прежние цвета. Динамические ID
     * (дни/дельты/точки/streak/e1rm/пустые состояния) провайдеры красят сами
     * через resolveToken(context, light, …); ProgressBar Streak на API 31+
     * получает tint-списки в обеих темах.
     */
    static RemoteViews applyThemed(Context ctx, RemoteViews v, int rootId, String theme, String kind) {
        String t = normalizeTheme(theme);
        boolean light = isLightEffective(ctx, t);
        if (light) {
            try {
                v.setInt(rootId, "setBackgroundResource", R.drawable.widget_bg_light);
            } catch (Exception ignored) {
                /* фон — оформление */
            }
        } else {
            // Прежний фон прозрачности; не выходим из метода — статические цвета ниже
            // обязательны, иначе дифф RemoteViews оставит светлые цвета прошлой темы.
            apply(ctx, v, rootId);
        }
        try {
            if ("summary".equals(kind)) {
                // Статические подписи Summary (динамические дни/значение/дельта/PR — в bind).
                tint(ctx, v, R.id.w_sum_title, light, R.color.widget_accent);
                tint(ctx, v, R.id.w_sum_period, light, R.color.widget_muted);
                tint(ctx, v, R.id.w_sum_today, light, R.color.widget_muted);
                tint(ctx, v, R.id.w_sum_streak, light, R.color.widget_accent);
            } else if ("streak".equals(kind)) {
                // Динамические streak/точки недели — в bind/bindEmpty через resolveToken.
                tint(ctx, v, R.id.w_stk_title, light, R.color.widget_accent);
                tint(ctx, v, R.id.w_stk_goal, light, R.color.widget_text);
                tint(ctx, v, R.id.w_stk_week, light, R.color.widget_muted);
                // ProgressBar: явные tint'ы в обеих темах (dark сбрасывает светлые после
                // переключения). RemoteViews.setColorStateList доступен с API 31; на старых
                // версиях — отдельный light-layout (StreakWidgetProvider).
                try {
                    if (Build.VERSION.SDK_INT >= 31) {
                        ColorStateList accent = light
                                ? ColorStateList.valueOf(ctx.getColor(R.color.widget_light_accent))
                                : ColorStateList.valueOf(ctx.getColor(R.color.widget_accent));
                        ColorStateList track = light
                                ? ColorStateList.valueOf(ctx.getColor(R.color.widget_light_track))
                                : ColorStateList.valueOf(ctx.getColor(R.color.widget_summary_track));
                        v.setColorStateList(R.id.w_stk_progress, "setProgressTintList", accent);
                        v.setColorStateList(R.id.w_stk_progress, "setProgressBackgroundTintList", track);
                    }
                } catch (Throwable ignored) {
                    /* tint прогресса — оформление */
                }
            } else if ("record".equals(kind)) {
                // Динамические e1rm/delta — в bind/bindEmpty через resolveToken.
                tint(ctx, v, R.id.w_rec_title, light, R.color.widget_accent);
                tint(ctx, v, R.id.w_rec_name, light, R.color.widget_text_strong);
                tint(ctx, v, R.id.w_rec_e1rm_label, light, R.color.widget_muted);
                tint(ctx, v, R.id.w_rec_best_label, light, R.color.widget_muted);
                tint(ctx, v, R.id.w_rec_last_label, light, R.color.widget_muted);
                tint(ctx, v, R.id.w_rec_best, light, R.color.widget_text);
                tint(ctx, v, R.id.w_rec_last, light, R.color.widget_text);
            }
        } catch (Exception ignored) {
            /* цвет текста — оформление, не повод ронять виджет */
        }
        return v;
    }

    private static void tint(Context ctx, RemoteViews v, int id, boolean light, int tokenColorRes) {
        try {
            v.setTextColor(id, resolveToken(ctx, light, tokenColorRes));
        } catch (Exception ignored) {}
    }
}
