package com.healthengine.app;

import android.app.Activity;
import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.os.Parcelable;
import android.util.Base64;
import android.widget.Toast;

import com.healthengine.app.widgets.WidgetStore;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * FoodCardShareActivity — системный share-target «Поделиться в Health Engine»
 * для карточек товаров Ozon/WB/сетей.
 *
 * Принимает текст (ACTION_SEND, text/plain) и/или скриншот (image/*), кладёт
 * их в WidgetStore (SharedPreferences) и открывает MainActivity с целью
 * TARGET_NUTRITION_CARD_IMPORT: дневник питания открывает «Добавить», а
 * AddFoodPanel забирает share через WidgetBridge.getFoodCardShare (одноразово).
 * Никакого скрейпинга маркетплейсов: только то, что пользователь сам отправил.
 */
public class FoodCardShareActivity extends Activity {

    /** Сколько символов текста карточки храним (остальное отбрасываем). */
    private static final int MAX_TEXT_LEN = 4000;
    /** Лимит на скриншот: больше 2 МБ не тащим в Base64 через мост. */
    private static final int MAX_IMAGE_BYTES = 2 * 1024 * 1024;
    /** Один фоновый поток: чтение потока, Base64 и commit не блокируют UI. */
    private static final ExecutorService SHARE_IO = Executors.newSingleThreadExecutor();

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        handleIntent(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleIntent(intent);
    }

    private void handleIntent(final Intent intent) {
        final Context app = getApplicationContext();
        try {
            SHARE_IO.execute(() -> processShare(app, intent));
        } catch (Exception e) {
            postUi(this::finish);
        }
    }

    /**
     * Тяжёлая часть share (очистка прошлой карточки, чтение потока, Base64 и
     * commit в SharedPreferences) идёт в фоновом потоке, чтобы не блокировать UI.
     * Все Toast/startActivity/finish возвращаются на main thread через postUi.
     */
    private void processShare(final Context app, final Intent intent) {
        try {
            // Новый share не должен унаследовать старую карточку, если этот intent
            // окажется пустым/битым: JS увидел бы чужой старый текст/скриншот.
            try {
                if (!WidgetStore.clearFoodCardShare(app)) {
                    // Старая карточка не снята с диска — не продолжаем с потенциально чужими данными.
                    toastAndFinish(R.string.nut_share_save_failed);
                    return;
                }
            } catch (Exception ignored) {}
            if (intent == null || !Intent.ACTION_SEND.equals(intent.getAction())) {
                postUi(this::finish);
                return;
            }
            String text = extractText(intent);
            String imageBase64 = "";
            String mime = "";
            boolean imageError = false;
            Uri stream = extractStream(intent);
            if (stream != null) {
                try {
                    byte[] bytes = readStreamLimited(app, stream, MAX_IMAGE_BYTES);
                    if (bytes != null && bytes.length > 0) {
                        imageBase64 = Base64.encodeToString(bytes, Base64.NO_WRAP);
                        mime = resolveMime(app, intent, stream);
                    } else {
                        imageError = true;
                    }
                } catch (Exception e) {
                    imageError = true;
                }
            } else if (isImageIntent(intent)) {
                // Поделились изображением, но поток не пришёл — для OCR ничего нет.
                imageError = true;
            }
            if (text.isEmpty() && imageBase64.isEmpty()) {
                if (imageError) {
                    toastAndFinish(R.string.nut_share_image_read_failed);
                } else {
                    postUi(this::finish);
                }
                return;
            }
            try {
                if (!WidgetStore.putFoodCardShare(app, text, imageBase64, mime)) {
                    toastAndFinish(R.string.nut_share_save_failed);
                    return;
                }
            } catch (Exception e) {
                toastAndFinish(R.string.nut_share_save_failed);
                return;
            }
            postUi(this::openImport);
        } catch (Exception e) {
            // Любая неожиданная ошибка фоновой обработки: activity не зависает.
            postUi(this::finish);
        }
    }

    /** Выполнить UI-действие на main thread; исключения не роняют трамплин. */
    private void postUi(final Runnable action) {
        try {
            runOnUiThread(() -> {
                try {
                    action.run();
                } catch (Exception ignored) {}
            });
        } catch (Exception ignored) {}
    }

    /** Показать короткий Toast и закрыть activity (обе операции — на main thread). */
    private void toastAndFinish(final int resId) {
        postUi(() -> {
            try {
                Toast.makeText(this, getString(resId), Toast.LENGTH_SHORT).show();
            } catch (Exception ignored) {}
            try {
                finish();
            } catch (Exception ignored) {}
        });
    }

    /** Текст из EXTRA_TEXT (или ClipData с текстом); обрезаем до MAX_TEXT_LEN. */
    private String extractText(Intent intent) {
        CharSequence cs = null;
        try {
            cs = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
        } catch (Exception ignored) {}
        if (cs == null) {
            try {
                ClipData clip = intent.getClipData();
                if (clip != null && clip.getItemCount() > 0) {
                    ClipData.Item item = clip.getItemAt(0);
                    if (item != null && item.getText() != null) cs = item.getText();
                }
            } catch (Exception ignored) {}
        }
        if (cs == null) return "";
        String text = cs.toString().trim();
        if (text.length() > MAX_TEXT_LEN) text = text.substring(0, MAX_TEXT_LEN);
        return text;
    }

    /** Uri изображения из EXTRA_STREAM; запасной путь — ClipData (галереи Android). */
    @SuppressWarnings("deprecation")
    private Uri extractStream(Intent intent) {
        try {
            Parcelable extra = intent.getParcelableExtra(Intent.EXTRA_STREAM);
            if (extra instanceof Uri) return (Uri) extra;
        } catch (Exception ignored) {}
        try {
            ClipData clip = intent.getClipData();
            if (clip != null && clip.getItemCount() > 0) {
                ClipData.Item item = clip.getItemAt(0);
                if (item != null && item.getUri() != null) return item.getUri();
            }
        } catch (Exception ignored) {}
        return null;
    }

    private static boolean isImageIntent(Intent intent) {
        String type = intent.getType();
        return type != null && type.startsWith("image/");
    }

    /** MIME изображения: из intent/резолвера, по умолчанию image/jpeg. */
    private String resolveMime(Context ctx, Intent intent, Uri stream) {
        String type = intent.getType();
        if (type == null || !type.startsWith("image/")) {
            try {
                type = ctx.getContentResolver().getType(stream);
            } catch (Exception ignored) {
                type = null;
            }
        }
        if (type == null || !type.startsWith("image/")) return "image/jpeg";
        return type.length() > 64 ? type.substring(0, 64) : type;
    }

    /**
     * Прочитать поток целиком, но не больше limit байт. null — поток пуст,
     * недоступен или превысил лимит (вызывающий не падает, а решает по тексту).
     */
    private byte[] readStreamLimited(Context ctx, Uri uri, int limit) throws IOException {
        InputStream in = null;
        try {
            in = ctx.getContentResolver().openInputStream(uri);
            if (in == null) return null;
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[16 * 1024];
            int total = 0;
            int n;
            while ((n = in.read(buf)) != -1) {
                total += n;
                if (total > limit) return null;
                out.write(buf, 0, n);
            }
            return out.toByteArray();
        } finally {
            if (in != null) {
                try {
                    in.close();
                } catch (IOException ignored) {}
            }
        }
    }

    /** Открыть приложение на импорте карточки товара и закрыть трамплин (main thread). */
    private void openImport() {
        try {
            Intent open = new Intent(this, MainActivity.class);
            open.setAction(WidgetStore.ACTION_OPEN);
            open.putExtra(WidgetStore.EXTRA_TARGET, WidgetStore.TARGET_NUTRITION_CARD_IMPORT);
            open.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP
                    | Intent.FLAG_ACTIVITY_CLEAR_TOP
                    | Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(open);
        } catch (Exception e) {
            try {
                Toast.makeText(this, getString(R.string.nut_share_open_failed), Toast.LENGTH_SHORT).show();
            } catch (Exception ignored) {}
        } finally {
            try {
                finish();
            } catch (Exception ignored) {}
        }
    }
}
