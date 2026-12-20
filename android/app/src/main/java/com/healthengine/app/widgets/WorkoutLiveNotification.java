package com.healthengine.app.widgets;

import android.annotation.TargetApi;
import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.drawable.Icon;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;

import com.healthengine.app.R;

import org.json.JSONObject;

import java.util.Calendar;

/**
 * Live-уведомление тренировки (Android 16+ — promoted ongoing / Live Update,
 * API 26–35 — обычное ongoing-уведомление с Chronometer и действиями).
 *
 * Источник — тот же `workout_json`, что у виджета и плитки. Постится только
 * для живой сессии (user-initiated), без foreground service и без custom
 * RemoteViews: на API 36 используется стандартный `ProgressStyle`, на старых
 * API — `BigTextStyle` + стандартный прогресс/Chronometer. Действия идут
 * broadcast'ами в {@link WorkoutActionReceiver} (очередь + оптимистичный снапшот).
 */
final class WorkoutLiveNotification {

    static final String CHANNEL_ID = "workout_live";
    static final int NOTIF_ID_LIVE = 8901;
    static final int NOTIF_ID_DONE = 8902;

    private static final String PREF_LIVE_POSTED = "workout_live_posted";
    private static final String PREF_DONE_SIG = "workout_done_sig";

    private static final int REQ_CONTENT = 8910;
    private static final int REQ_REST_MINUS = 8911;
    private static final int REQ_REST_PLUS = 8912;
    private static final int REQ_REST_SKIP = 8913;
    private static final int REQ_SET_ADD = 8914;
    private static final int REQ_PAUSE = 8915;
    private static final int REQ_RESUME = 8916;
    private static final int REQ_DONE_CONTENT = 8917;
    private static final int REQ_DISMISS_DONE = 8918;

    private WorkoutLiveNotification() {}

    /**
     * Синхронизировать уведомление со снапшотом: live → ongoing (обновить),
     * переход live → не-live → короткое «Тренировка завершена» (один раз) и
     * снятие ongoing; иначе снять устаревшее live-уведомление.
     */
    static void update(Context ctx) {
        if (ctx == null) return;
        try {
            SharedPreferences prefs = WidgetStore.prefs(ctx);
            JSONObject d = WidgetStore.getJson(ctx, WidgetStore.KEY_WORKOUT);
            boolean live = d.optBoolean("live", false);
            boolean wasPosted = prefs.getBoolean(PREF_LIVE_POSTED, false);
            if (!live) {
                String title = d.optString("title", "").trim();
                String sig = doneSignature(d);
                boolean doneAlready = sig.equals(prefs.getString(PREF_DONE_SIG, ""));
                cancelLive(ctx);
                prefs.edit().putBoolean(PREF_LIVE_POSTED, false).apply();
                boolean shouldPost = wasPosted || title.startsWith("✓");
                if (shouldPost && !doneAlready) {
                    if (postCompletion(ctx, d)) {
                        prefs.edit().putString(PREF_DONE_SIG, sig).apply();
                    }
                }
                return;
            }
            cancelCompletion(ctx);
            boolean posted = postLive(ctx, d);
            prefs.edit()
                    .putBoolean(PREF_LIVE_POSTED, posted)
                    .putString(PREF_DONE_SIG, "")
                    .apply();
            if (!posted) cancelLive(ctx);
        } catch (Exception ignored) {
            // Уведомление — слой поверх виджетов; ошибка не должна ронять sync.
        }
    }

    static void cancelCompletion(Context ctx) {
        try {
            NotificationManager nm = ctx.getSystemService(NotificationManager.class);
            if (nm != null) nm.cancel(NOTIF_ID_DONE);
        } catch (Exception ignored) {}
        try {
            AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
            if (am != null) {
                Intent i = WorkoutActionReceiver.actionIntent(
                        ctx, WorkoutActionReceiver.ACTION_DISMISS_DONE, "he://wo-act/dismiss-done");
                PendingIntent pi = PendingIntent.getBroadcast(ctx, REQ_DISMISS_DONE, i,
                        PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
                am.cancel(pi);
            }
        } catch (Exception ignored) {}
    }

    static void cancelLive(Context ctx) {
        try {
            NotificationManager nm = ctx.getSystemService(NotificationManager.class);
            if (nm != null) nm.cancel(NOTIF_ID_LIVE);
        } catch (Exception ignored) {}
    }

    private static boolean postLive(Context ctx, JSONObject d) {
        try {
            NotificationManager nm = ctx.getSystemService(NotificationManager.class);
            if (nm == null || !notificationsEnabled(nm)) return false;
            ensureChannel(nm);

            long nowWall = System.currentTimeMillis();
            WorkoutSnapshot.RestInfo rest = WorkoutSnapshot.rest(d);
            WorkoutSnapshot.CurrentInfo cur = WorkoutSnapshot.current(d);
            boolean restActive = rest.isActive(nowWall);
            boolean restRunning = restActive && rest.isRunning(nowWall);
            int restRemaining = restActive ? rest.remainingSec(nowWall) : 0;
            boolean paused = d.optBoolean("paused", false);
            int setsDone = Math.max(0, d.optInt("setsDone", 0));
            int setsPlanned = Math.max(0, d.optInt("setsPlanned", 0));
            int volumeKg = Math.max(0, d.optInt("volumeKg", 0));

            String title;
            String detail;
            String subText = buildSummary(d, setsDone, setsPlanned, volumeKg);
            boolean usesChronometer = false;
            boolean countDown = false;
            boolean showWhen = false;
            long when = nowWall;
            int progressMax = 0;
            int progressVal = 0;
            String criticalText = null;

            if (restActive) {
                String exName = !rest.exerciseName.isEmpty() ? rest.exerciseName : cur.exerciseName;
                String setPart = cur.setNumber > 0
                        ? ("подход " + cur.setNumber + (cur.setTotal > 0 ? "/" + cur.setTotal : ""))
                        : "";
                String nextLabel = !rest.nextLabel.isEmpty() ? rest.nextLabel : cur.nextExerciseName;
                String nextPart = !nextLabel.isEmpty() ? ("далее " + nextLabel) : "";
                detail = WorkoutSnapshot.joinNonEmpty(" · ", exName, setPart, nextPart);
                if (detail.isEmpty()) detail = "Отдых между подходами";
                if (!restRunning) detail = "Пауза · " + detail;

                if (rest.countUp) {
                    int elapsed = rest.elapsedAt(nowWall);
                    title = restRunning
                            ? "Секундомер"
                            : ("Секундомер на паузе " + WorkoutSnapshot.formatClock(elapsed));
                    progressMax = 1;
                    progressVal = 0;
                    criticalText = WorkoutSnapshot.formatClock(elapsed);
                    if (restRunning) {
                        usesChronometer = true;
                        countDown = false;
                        showWhen = true;
                        when = rest.countUpStartedAtMs > 0
                                ? rest.countUpStartedAtMs
                                : nowWall - elapsed * 1000L;
                    } else {
                        usesChronometer = false;
                        showWhen = false;
                        when = nowWall;
                    }
                } else {
                    title = (restRunning ? "Отдых " : "Отдых на паузе ") + WorkoutSnapshot.formatClock(restRemaining);
                    progressMax = Math.max(1, rest.totalSec > 0 ? rest.totalSec : Math.max(1, restRemaining));
                    progressVal = WorkoutSnapshot.clamp(rest.elapsedSec(nowWall), 0, progressMax);
                    criticalText = WorkoutSnapshot.formatClock(restRemaining);
                    if (restRunning) {
                        usesChronometer = true;
                        countDown = true;
                        showWhen = true;
                        long endAt = rest.endAtMs > nowWall
                                ? rest.endAtMs
                                : nowWall + Math.max(0, restRemaining) * 1000L;
                        when = endAt;
                    }
                }
            } else {
                if (paused) {
                    title = "Тренировка на паузе";
                } else if (!cur.exerciseName.isEmpty()) {
                    String setPart = cur.setNumber > 0
                            ? ("подход " + cur.setNumber + (cur.setTotal > 0 ? "/" + cur.setTotal : ""))
                            : "";
                    title = cur.exerciseName + (setPart.isEmpty() ? "" : " · " + setPart);
                } else {
                    String t = WorkoutSnapshot.stripMarkers(d.optString("title", ""));
                    title = t.isEmpty() ? "Тренировка" : t;
                }

                String targetPart = "";
                if (cur.validTarget()) {
                    String tgt = "цель " + WorkoutSnapshot.formatSetFor(
                            d, cur.targetWeight, cur.targetReps, cur.bodyweight);
                    if (cur.targetRir != null) tgt += " @ RIR " + cur.targetRir;
                    targetPart = tgt;
                }
                String prevPart = "";
                if (cur.hasPrev()) {
                    String prev = "прошлый раз " + WorkoutSnapshot.formatSetFor(
                            d, cur.prevWeight, cur.prevReps, cur.bodyweight);
                    if (cur.prevRir != null) prev += " @ RIR " + cur.prevRir;
                    prevPart = prev;
                }
                detail = WorkoutSnapshot.joinNonEmpty(" · ", targetPart, prevPart);
                if (detail.isEmpty()) {
                    if (paused) {
                        detail = "Нажмите «Продолжить»";
                    } else {
                        String sub = WorkoutSnapshot.clip(d.optString("subtitle", ""), 120);
                        if (!sub.isEmpty()) detail = sub;
                        else if (!cur.nextExerciseName.isEmpty()) detail = "далее " + cur.nextExerciseName;
                        else detail = "Откройте тренировку";
                    }
                }

                progressMax = 100;
                int pct = Math.max(0, Math.min(100, d.optInt("progress", 0)));
                if (pct == 0 && setsPlanned > 0 && setsDone > 0) {
                    pct = Math.min(100, Math.round(setsDone * 100f / setsPlanned));
                }
                progressVal = pct;

                if (!paused) {
                    int elapsedSec = -1;
                    if (d.has("elapsedSec") && !d.isNull("elapsedSec")) {
                        elapsedSec = Math.max(0, d.optInt("elapsedSec", -1));
                    }
                    long startWall = 0L;
                    // elapsedSec=0 бывает и в начале сессии, и в нативном оптимистичном
                    // снапшоте после действия из уведомления/виджета. Ноль не должен
                    // перезапускать Chronometer с момента обновления: берём startedAt.
                    if (elapsedSec > 0) startWall = nowWall - elapsedSec * 1000L;
                    else startWall = parseStartedAt(d.optString("startedAt", ""), nowWall);
                    if (startWall > 0L && startWall <= nowWall) {
                        when = startWall;
                        usesChronometer = true;
                        countDown = false;
                        showWhen = true;
                    }
                }
            }

            Notification.Builder b = new Notification.Builder(ctx, CHANNEL_ID);
            b.setSmallIcon(R.drawable.ic_stat_icon_default)
                    .setContentTitle(title)
                    .setContentText(detail)
                    .setOngoing(true)
                    .setOnlyAlertOnce(true)
                    .setAutoCancel(false)
                    .setVisibility(Notification.VISIBILITY_PUBLIC)
                    .setCategory(Notification.CATEGORY_PROGRESS)
                    .setContentIntent(WorkoutActions.openRunPI(ctx, d, REQ_CONTENT, "he://wo-act/open"))
                    .setShowWhen(showWhen)
                    .setWhen(when)
                    .setUsesChronometer(usesChronometer)
                    .setChronometerCountDown(countDown);
            if (!subText.isEmpty()) b.setSubText(subText);

            if (restActive) {
                addRestActions(ctx, b, rest);
            } else if (paused) {
                addResumeAction(ctx, b);
                addOpenAction(ctx, b, d);
            } else if (cur.validTarget() && !cur.exerciseName.isEmpty()) {
                addSetAction(ctx, b, cur);
                addPauseAction(ctx, b);
            } else {
                addOpenAction(ctx, b, d);
            }

            if (Build.VERSION.SDK_INT >= 36) {
                boolean canPromote = Api36.canPromote(nm);
                Api36.applyStyle(b, detail, progressMax, progressVal, criticalText, canPromote);
            } else {
                b.setStyle(new Notification.BigTextStyle().bigText(detail));
                if (progressMax > 0) {
                    b.setProgress(progressMax, WorkoutSnapshot.clamp(progressVal, 0, progressMax), false);
                }
            }

            nm.notify(NOTIF_ID_LIVE, b.build());
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    private static void addRestActions(
            Context ctx, Notification.Builder b, WorkoutSnapshot.RestInfo rest) {
        int icon = R.drawable.ic_stat_icon_default;
        // В режиме секундомера ±15 не имеет смысла: только «Стоп» (тот же rest_skip).
        boolean countUp = rest != null && rest.countUp;

        if (!countUp) {
            Intent minus = WorkoutActionReceiver.actionIntent(
                    ctx, WorkoutActionReceiver.ACTION_REST_ADD, "he://wo-act/rest-minus");
            minus.putExtra(WorkoutActionReceiver.EXTRA_DELTA_SEC, -15);
            b.addAction(broadcastAction(ctx, icon, "−15", minus, REQ_REST_MINUS));

            Intent plus = WorkoutActionReceiver.actionIntent(
                    ctx, WorkoutActionReceiver.ACTION_REST_ADD, "he://wo-act/rest-plus");
            plus.putExtra(WorkoutActionReceiver.EXTRA_DELTA_SEC, 15);
            b.addAction(broadcastAction(ctx, icon, "+15", plus, REQ_REST_PLUS));
        }

        Intent skip = WorkoutActionReceiver.actionIntent(
                ctx, WorkoutActionReceiver.ACTION_REST_SKIP, "he://wo-act/rest-skip");
        b.addAction(broadcastAction(
                ctx, icon, countUp ? "Стоп" : "Пропустить", skip, REQ_REST_SKIP));
    }

    private static void addSetAction(Context ctx, Notification.Builder b, WorkoutSnapshot.CurrentInfo cur) {
        Intent add = WorkoutActionReceiver.actionIntent(
                ctx, WorkoutActionReceiver.ACTION_SET_ADD, "he://wo-act/set-add");
        add.putExtra(WorkoutActionReceiver.EXTRA_EXERCISE, cur.exerciseName);
        add.putExtra(WorkoutActionReceiver.EXTRA_WEIGHT, cur.targetWeight);
        add.putExtra(WorkoutActionReceiver.EXTRA_REPS, cur.targetReps);
        add.putExtra(WorkoutActionReceiver.EXTRA_RIR,
                cur.targetRir == null ? -1 : cur.targetRir);
        add.putExtra(WorkoutActionReceiver.EXTRA_SET_NUMBER, cur.setNumber);
        if (cur.bodyweight) add.putExtra(WorkoutActionReceiver.EXTRA_BODYWEIGHT, true);
        b.addAction(broadcastAction(ctx, R.drawable.ic_stat_icon_default, "✓ Записать", add, REQ_SET_ADD));
    }

    private static void addPauseAction(Context ctx, Notification.Builder b) {
        Intent pause = WorkoutActionReceiver.actionIntent(
                ctx, WorkoutActionReceiver.ACTION_PAUSE, "he://wo-act/pause");
        pause.putExtra(WorkoutActionReceiver.EXTRA_PAUSED, true);
        b.addAction(broadcastAction(ctx, R.drawable.ic_stat_icon_default, "⏸ Пауза", pause, REQ_PAUSE));
    }

    private static void addResumeAction(Context ctx, Notification.Builder b) {
        Intent resume = WorkoutActionReceiver.actionIntent(
                ctx, WorkoutActionReceiver.ACTION_PAUSE, "he://wo-act/resume");
        resume.putExtra(WorkoutActionReceiver.EXTRA_PAUSED, false);
        b.addAction(broadcastAction(ctx, R.drawable.ic_stat_icon_default, "▶ Продолжить", resume, REQ_RESUME));
    }

    private static void addOpenAction(Context ctx, Notification.Builder b, JSONObject d) {
        PendingIntent pi = WorkoutActions.openRunPI(ctx, d, REQ_DONE_CONTENT, "he://wo-act/open-action");
        Notification.Action open = new Notification.Action.Builder(
                Icon.createWithResource(ctx, R.drawable.ic_stat_icon_default), "Открыть", pi).build();
        b.addAction(open);
    }

    private static Notification.Action broadcastAction(
            Context ctx, int iconRes, String label, Intent intent, int requestCode) {
        PendingIntent pi = PendingIntent.getBroadcast(ctx, requestCode, intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        return new Notification.Action.Builder(
                Icon.createWithResource(ctx, iconRes), label, pi).build();
    }

    private static boolean postCompletion(Context ctx, JSONObject d) {
        try {
            NotificationManager nm = ctx.getSystemService(NotificationManager.class);
            if (nm == null || !notificationsEnabled(nm)) return false;
            ensureChannel(nm);
            String summary = completionSummary(d);
            Notification.Builder b = new Notification.Builder(ctx, CHANNEL_ID);
            b.setSmallIcon(R.drawable.ic_stat_icon_default)
                    .setContentTitle("Тренировка завершена")
                    .setOngoing(false)
                    .setAutoCancel(true)
                    .setOnlyAlertOnce(true)
                    .setVisibility(Notification.VISIBILITY_PUBLIC)
                    .setCategory(Notification.CATEGORY_STATUS)
                    .setShowWhen(false)
                    .setContentIntent(WorkoutActions.openRunPI(ctx, d, REQ_DONE_CONTENT, "he://wo-act/open-done"))
                    .setStyle(new Notification.BigTextStyle().bigText(
                            summary.isEmpty() ? "Тренировка завершена" : summary));
            if (!summary.isEmpty()) b.setContentText(summary);
            nm.notify(NOTIF_ID_DONE, b.build());
            scheduleDoneDismiss(ctx);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    private static void scheduleDoneDismiss(Context ctx) {
        try {
            AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
            if (am == null) return;
            Intent i = WorkoutActionReceiver.actionIntent(
                    ctx, WorkoutActionReceiver.ACTION_DISMISS_DONE, "he://wo-act/dismiss-done");
            PendingIntent pi = PendingIntent.getBroadcast(ctx, REQ_DISMISS_DONE, i,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            // Неточный одноразовый будильник через ~5 с: не требует exact-alarm гранта.
            am.set(AlarmManager.ELAPSED_REALTIME, SystemClock.elapsedRealtime() + 5000L, pi);
        } catch (Exception ignored) {}
    }

    private static String completionSummary(JSONObject d) {
        int done = Math.max(0, d.optInt("setsDone", 0));
        int planned = Math.max(0, d.optInt("setsPlanned", 0));
        int volume = Math.max(0, d.optInt("volumeKg", 0));
        String s = "";
        if (planned > 0) {
            s = "Сделано " + Math.min(done, planned) + " из " + planned + " подходов";
        } else if (done > 0) {
            s = "Записано подходов: " + done;
        }
        if (volume > 0) {
            String vol = WorkoutSnapshot.formatVolumeWithUnit(d, volume);
            s = s.isEmpty() ? vol : s + " · " + vol;
        }
        if (s.isEmpty()) {
            String sub = WorkoutSnapshot.clip(d.optString("subtitle", ""), 120);
            if (!sub.isEmpty() && !sub.startsWith("Ждём синк")) s = sub;
        }
        return s;
    }

    private static String buildSummary(JSONObject d, int done, int planned, int volumeKg) {
        String s = "";
        if (planned > 0) s = done + "/" + planned + " подх.";
        else if (done > 0) s = done + " подх.";
        if (volumeKg > 0) {
            String vol = WorkoutSnapshot.formatVolumeWithUnit(d, volumeKg);
            s = s.isEmpty() ? vol : s + " · " + vol;
        }
        return s;
    }

    private static long parseStartedAt(String startedAt, long nowWall) {
        if (startedAt == null) return 0L;
        String[] p = startedAt.trim().split(":");
        if (p.length < 2) return 0L;
        try {
            int hh = Integer.parseInt(p[0].trim());
            int mm = Integer.parseInt(p[1].trim());
            if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return 0L;
            Calendar c = Calendar.getInstance();
            c.setTimeInMillis(nowWall);
            c.set(Calendar.HOUR_OF_DAY, hh);
            c.set(Calendar.MINUTE, mm);
            c.set(Calendar.SECOND, 0);
            c.set(Calendar.MILLISECOND, 0);
            long t = c.getTimeInMillis();
            if (t > nowWall + 60_000L) t -= 24L * 3600_000L;
            return t;
        } catch (Exception e) {
            return 0L;
        }
    }

    private static String doneSignature(JSONObject d) {
        return d.optString("title", "")
                + "|" + d.optInt("setsDone", 0)
                + "|" + d.optInt("setsPlanned", 0)
                + "|" + d.optInt("volumeKg", 0);
    }

    private static boolean notificationsEnabled(NotificationManager nm) {
        try {
            return nm.areNotificationsEnabled();
        } catch (Exception e) {
            return true;
        }
    }

    private static void ensureChannel(NotificationManager nm) {
        try {
            if (nm.getNotificationChannel(CHANNEL_ID) != null) return;
            NotificationChannel ch = new NotificationChannel(
                    CHANNEL_ID, "Тренировка идёт", NotificationManager.IMPORTANCE_LOW);
            ch.setDescription("Текущая тренировка, отдых и следующий подход");
            ch.setShowBadge(false);
            ch.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
            try {
                ch.enableVibration(false);
                ch.setSound(null, null);
            } catch (Exception ignored) {}
            nm.createNotificationChannel(ch);
        } catch (Exception ignored) {}
    }

    /**
     * API 36 (Android 16): стандартный ProgressStyle + shortCriticalText +
     * запрос promoted ongoing (только если canPostPromotedNotifications).
     * Вынесено в отдельный класс, чтобы ссылки на новые методы не трогали
     * верификатор на API 26–35.
     */
    @TargetApi(36)
    private static final class Api36 {
        private Api36() {}

        static boolean canPromote(NotificationManager nm) {
            try {
                return nm.canPostPromotedNotifications();
            } catch (Throwable t) {
                return false;
            }
        }

        static void applyStyle(
                Notification.Builder b,
                String detail,
                int max,
                int value,
                String criticalText,
                boolean promote) {
            try {
                int m = Math.max(1, max);
                int p = Math.max(0, Math.min(m, value));
                Notification.ProgressStyle style = new Notification.ProgressStyle();
                style.setStyledByProgress(true);
                style.addProgressSegment(new Notification.ProgressStyle.Segment(m));
                style.setProgress(p);
                b.setStyle(style);
            } catch (Throwable t) {
                try {
                    b.setStyle(new Notification.BigTextStyle().bigText(detail));
                } catch (Throwable ignored) {}
            }
            if (criticalText != null && !criticalText.isEmpty()) {
                try {
                    b.setShortCriticalText(criticalText);
                } catch (Throwable ignored) {}
            }
            if (promote) {
                // setRequestPromotedOngoing и EXTRA_REQUEST_PROMOTED_ONGOING появились
                // в Android 16 QPR (36.1), а compileSdk 36 (base) их ещё не содержит:
                // пробуем метод рефлексией (аналог builder.setRequestPromotedOngoing(true)),
                // иначе кладём документированный EXTRA_REQUEST_PROMOTED_ONGOING.
                boolean requested = false;
                try {
                    java.lang.reflect.Method m = Notification.Builder.class
                            .getMethod("setRequestPromotedOngoing", boolean.class);
                    m.invoke(b, true);
                    requested = true;
                } catch (Throwable ignored) {}
                if (!requested) {
                    try {
                        Bundle extras = new Bundle();
                        extras.putBoolean("android.requestPromotedOngoing", true);
                        b.addExtras(extras);
                    } catch (Throwable ignored) {}
                }
            }
        }
    }
}
