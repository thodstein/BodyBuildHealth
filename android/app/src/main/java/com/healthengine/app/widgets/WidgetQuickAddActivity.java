package com.healthengine.app.widgets;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;
import android.text.Editable;
import android.text.TextUtils;
import android.text.TextWatcher;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowManager;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import com.healthengine.app.R;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Calendar;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;

/**
 * WidgetQuickAddActivity — компактный нативный редактор задачи/заметки,
 * который открывается кнопкой «＋» прямо с рабочего стола.
 *
 * Кроме задач и заметок умеет еду (виджет «Питание») и подход (виджет
 * «Проведение тренировки»): вес, повторы, RIR/RPE, техника, пауза, заметка.
 *
 * Почему отдельная Activity, а не поле в виджете: RemoteViews не поддерживает
 * EditText и ввод с клавиатуры. Эта Activity не запускает WebView и не
 * открывает основной интерфейс — только диалог поверх лаунчера. Сохранение
 * пишет элемент в общую очередь WidgetStore и сразу обновляет снапшот
 * (оптимистично), поэтому виджет меняется без входа в приложение. JS применит
 * очередь к he_coach_planner / he_coach_notes при следующем синке.
 */
public class WidgetQuickAddActivity extends Activity {

    public static final String EXTRA_KIND = "quick_kind";
    public static final String EXTRA_DATE = "quick_date";
    /** Подсказка приёма пищи для еды: приём дневника («Обед», «Полдник», свой). */
    public static final String EXTRA_MEAL = "quick_meal";
    /** Правка порции записи дневника (тап по строке списка дня на виджете). */
    public static final String EXTRA_EDIT = "quick_edit";
    public static final String EXTRA_ITEM_INDEX = "quick_item_index";
    public static final String EXTRA_QTY = "quick_qty";
    public static final String EXTRA_NAME = "quick_name";
    public static final String EXTRA_KCAL = "quick_kcal";
    public static final String EXTRA_P = "quick_p";
    public static final String EXTRA_F = "quick_f";
    public static final String EXTRA_C = "quick_c";
    public static final String EXTRA_FOOD_ID = "quick_food_id";
    public static final String KIND_TASK = "task";
    public static final String KIND_NOTE = "note";
    public static final String KIND_FOOD = "food";
    /** Свой объём воды из виджета «Питание» (кнопка «Свой»): мл в поле порции. */
    public static final String KIND_WATER = "water";
    /** Подход из виджета «Проведение тренировки»: вес, повторы, RIR/RPE, техника. */
    public static final String KIND_SET = "set";
    public static final String ACTION_SET = "com.healthengine.app.action.WIDGET_SET";
    public static final String EXTRA_EXERCISE = "quick_exercise";
    public static final String EXTRA_WEIGHT = "quick_weight";
    public static final String EXTRA_REPS = "quick_reps";
    public static final String EXTRA_RIR = "quick_rir";
    public static final String EXTRA_SET_NUM = "quick_set_num";
    public static final String EXTRA_REST_SEC = "quick_rest_sec";
    /** Упражнение без отягощения (подтягивания/отжимания): вес 0 — валидный «свой вес». */
    public static final String EXTRA_BODYWEIGHT = "quick_bodyweight";

    /**
     * Приёмы пищи дневника (`MEAL_PRESETS` на JS-стороне) — фолбэк, если снапшот
     * ещё не принёс список из `collectMealTypes`. Состав и порядок как в дневнике.
     */
    private static final String[] DEFAULT_MEALS = {
            "Завтрак", "Второй завтрак", "Обед", "Полдник", "Ужин", "Перекус",
            "До тренировки", "После тренировки", "Поздний перекус"
    };

    private static final Pattern TIME_RE = Pattern.compile("^([01]\\d|2[0-3]):[0-5]\\d$");
    private static final String[] MONTHS_GEN = {
            "января", "февраля", "марта", "апреля", "мая", "июня",
            "июля", "августа", "сентября", "октября", "ноября", "декабря"
    };
    private static final String[] WD_GEN = {
            "", "воскресенье", "понедельник", "вторник", "среда",
            "четверг", "пятница", "суббота"
    };

    private String kind = KIND_TASK;
    private String selectedDate = "";
    private String priority = "none";
    private String meal = "Перекус";
    private String exerciseName = "";
    /** Снапшот помечает упражнение как bodyweight: вес 0 разрешён. */
    private boolean bodyweight = false;
    /** Единицы профиля из workout_json: imperial — поле веса в lb, очередь уходит в кг. */
    private boolean imperial = false;
    private JSONObject workoutSnapshot = new JSONObject();
    private int setNumber = 0;
    private int restSec = 0;
    /** Оценка техники 3/4/5 (0 — не указана) и пауза на груди. */
    private int technique = 0;
    private boolean pause = false;
    /**
     * RIR в поле — подсказка из плана. Фактом считаем только правку пользователя:
     * иначе «+» на свежем дне записывал предписание как измеренную нагрузку.
     */
    private boolean rirTouched = false;

    private EditText titleEt;
    private EditText timeEt;
    private EditText checklistEt;
    private EditText kcalEt;
    private EditText proteinEt;
    private EditText fatEt;
    private EditText carbsEt;
    private EditText qtyEt;
    private EditText weightEt;
    private EditText repsEt;
    private EditText rirEt;
    private EditText rpeEt;
    private EditText setNoteEt;
    private EditText searchEt;
    private LinearLayout searchResults;
    private TextView qtyLabel;
    /**
     * КБЖУ выбранного из базы продукта **на 100 г**: по нему пересчитываем
     * значения, когда пользователь правит порцию. null — продукт не выбирали,
     * и трогать введённые руками цифры нельзя.
     */
    private JSONObject catalogPer100;
    /**
     * id продукта, выбранного в поиске. Живёт отдельно от `catalogPer100`: правка
     * КБЖУ продукт не меняет, а переписанное руками название — меняет, и тогда
     * id из базы уже не про эту запись (сбрасывается вотчером названия).
     */
    private String pickedFoodId;
    /** true, пока поля заполняет код: вотчеры не должны считать это ручной правкой. */
    private boolean filling = false;
    /** Двойной тап по «Сохранить» не должен создать два одинаковых подхода. */
    private long lastSaveAt = 0;
    /** Правка порции существующей записи: адрес (приём + индекс) и режим сохранения. */
    private boolean editMode = false;
    private int editIndex = -1;
    private TextView dateLabel;
    private TextView dateToday;
    private TextView dateTomorrow;
    private TextView prioNone;
    private TextView prioMedium;
    private TextView prioHigh;
    /** Чипы приёмов пищи: строятся из списка дневника, поэтому их число не фиксировано. */
    private final List<TextView> mealChips = new ArrayList<>();
    private TextView tech3;
    private TextView tech4;
    private TextView tech5;
    private TextView pauseChip;
    private TextView msg;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_widget_quick_add);

        try {
            Window w = getWindow();
            int width = (int) (getResources().getDisplayMetrics().widthPixels * 0.92f);
            w.setLayout(width, WindowManager.LayoutParams.WRAP_CONTENT);
            w.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_VISIBLE
                    | WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
        } catch (Exception ignored) {}

        workoutSnapshot = WidgetStore.getJson(this, WidgetStore.KEY_WORKOUT);
        imperial = WorkoutSnapshot.isImperial(workoutSnapshot);
        Intent intent = getIntent();
        String k = intent == null ? null : intent.getStringExtra(EXTRA_KIND);
        if (KIND_NOTE.equals(k)) kind = KIND_NOTE;
        else if (KIND_FOOD.equals(k)) kind = KIND_FOOD;
        else if (KIND_WATER.equals(k)) kind = KIND_WATER;
        else if (KIND_SET.equals(k)) kind = KIND_SET;
        else kind = KIND_TASK;
        String d = intent == null ? null : intent.getStringExtra(EXTRA_DATE);
        selectedDate = isIso(d) ? d : todayIso();
        String m = intent == null ? null : intent.getStringExtra(EXTRA_MEAL);
        // Правка порции: тот же редактор еды, но запись уже есть в дневнике.
        editMode = intent != null && intent.getBooleanExtra(EXTRA_EDIT, false) && KIND_FOOD.equals(kind);
        // При правке приём — часть адреса записи в дневнике, поэтому берём его как
        // есть: нормализация укоротила бы длинный свой приём и адрес не сошёлся.
        meal = editMode && m != null && !m.trim().isEmpty() ? m.trim() : normalizeMeal(m);
        if (intent != null) {
            String ex = intent.getStringExtra(EXTRA_EXERCISE);
            exerciseName = ex == null ? "" : ex.trim();
            bodyweight = intent.getBooleanExtra(EXTRA_BODYWEIGHT, false);
            setNumber = Math.max(0, intent.getIntExtra(EXTRA_SET_NUM, 0));
            restSec = Math.max(0, intent.getIntExtra(EXTRA_REST_SEC, 0));
        }

        titleEt = findViewById(R.id.qa_title);
        timeEt = findViewById(R.id.qa_time);
        checklistEt = findViewById(R.id.qa_checklist);
        kcalEt = findViewById(R.id.qa_kcal);
        proteinEt = findViewById(R.id.qa_p);
        fatEt = findViewById(R.id.qa_f);
        carbsEt = findViewById(R.id.qa_c);
        qtyEt = findViewById(R.id.qa_qty);
        qtyLabel = findViewById(R.id.qa_qty_label);
        searchEt = findViewById(R.id.qa_search);
        searchResults = findViewById(R.id.qa_search_results);
        dateLabel = findViewById(R.id.qa_date_label);
        dateToday = findViewById(R.id.qa_date_today);
        dateTomorrow = findViewById(R.id.qa_date_tomorrow);
        prioNone = findViewById(R.id.qa_prio_none);
        prioMedium = findViewById(R.id.qa_prio_medium);
        prioHigh = findViewById(R.id.qa_prio_high);
        msg = findViewById(R.id.qa_msg);
        weightEt = findViewById(R.id.qa_weight);
        repsEt = findViewById(R.id.qa_reps);
        rirEt = findViewById(R.id.qa_rir);
        rpeEt = findViewById(R.id.qa_rpe);
        setNoteEt = findViewById(R.id.qa_set_note);
        tech3 = findViewById(R.id.qa_tech3);
        tech4 = findViewById(R.id.qa_tech4);
        tech5 = findViewById(R.id.qa_tech5);
        pauseChip = findViewById(R.id.qa_pause);
        // «Техника 3/4/5» ничего не говорила о смысле оценки. Подписи объясняют
        // шкалу, а в очередь по-прежнему уходит число 3/4/5 (0 — не выбрано).
        tech5.setText("5 · чисто");
        tech4.setText("4 · мелкие");
        tech3.setText("3 · заметные");
        TextView techHint = findViewById(R.id.qa_set_label);
        techHint.setText("Оценка техники подхода: 5 — чисто, 4 — мелкие ошибки, 3 — заметные");

        TextView titleLabel = findViewById(R.id.qa_title_label);
        View dateRow = findViewById(R.id.qa_date_row);
        View timeView = findViewById(R.id.qa_time);
        View priorityRow = findViewById(R.id.qa_priority_row);
        View checklistLabel = findViewById(R.id.qa_checklist_label);
        View foodRow = findViewById(R.id.qa_food_row);
        View qtyRow = findViewById(R.id.qa_qty_row);
        View mealLabel = findViewById(R.id.qa_meal_label);
        View mealRow = findViewById(R.id.qa_meal_row);
        LinearLayout mealChipsRow = findViewById(R.id.qa_meal_chips);
        View setRow = findViewById(R.id.qa_set_row);
        View setLabel = findViewById(R.id.qa_set_label);
        View techRow = findViewById(R.id.qa_tech_row);
        View searchRow = findViewById(R.id.qa_search_row);

        if (KIND_NOTE.equals(kind)) {
            titleLabel.setText("Новая заметка");
            titleEt.setHint("Заголовок заметки");
            checklistLabel.setVisibility(View.VISIBLE);
            checklistEt.setVisibility(View.VISIBLE);
            dateRow.setVisibility(View.GONE);
            timeView.setVisibility(View.GONE);
            priorityRow.setVisibility(View.GONE);
            dateLabel.setText("Заметка появится в «Заметках» и на виджете");
        } else if (KIND_FOOD.equals(kind)) {
            dateRow.setVisibility(View.GONE);
            timeView.setVisibility(View.GONE);
            priorityRow.setVisibility(View.GONE);
            foodRow.setVisibility(View.VISIBLE);
            qtyRow.setVisibility(View.VISIBLE);
            qtyLabel.setText("Порция, г");
            if (editMode) {
                // Правка порции: название и приём — часть адреса записи в дневнике,
                // поэтому их не меняем; КБЖУ пересчитываются от порции.
                prefillFoodEdit(intent);
                titleLabel.setText("Изменить порцию");
                titleEt.setHint("Название блюда");
                // Название — часть адреса записи: меняется только порция.
                // Выключенный EditText сереет, поэтому гасим ввод, но не цвет.
                titleEt.setKeyListener(null);
                titleEt.setFocusable(false);
                mealLabel.setVisibility(View.GONE);
                mealRow.setVisibility(View.GONE);
                searchRow.setVisibility(View.GONE);
                wireQtyScale();
                wireManualValues();
                dateLabel.setText("Правка заменит запись в дневнике за этот день");
            } else {
                titleLabel.setText("Новая еда");
                titleEt.setHint("Что съели? (например, куриная грудка)");
                mealLabel.setVisibility(View.VISIBLE);
                mealRow.setVisibility(View.VISIBLE);
                buildMealChips(mealChipsRow);
                wireFoodSearch(searchRow);
                dateLabel.setText("Порция сразу уйдёт в дневник за сегодня");
            }
        } else if (KIND_WATER.equals(kind)) {
            // Свой объём воды: одно поле «мл» вместо названия и КБЖУ.
            titleLabel.setVisibility(View.GONE);
            titleEt.setVisibility(View.GONE);
            dateRow.setVisibility(View.GONE);
            timeView.setVisibility(View.GONE);
            priorityRow.setVisibility(View.GONE);
            checklistLabel.setVisibility(View.GONE);
            checklistEt.setVisibility(View.GONE);
            qtyRow.setVisibility(View.VISIBLE);
            qtyLabel.setText("Объём, мл");
            qtyEt.setHint("250");
            qtyEt.setText("250");
            qtyEt.selectAll();
            dateLabel.setText("Вода сразу уйдёт в дневник за сегодня");
        } else if (KIND_SET.equals(kind)) {
            titleLabel.setText(exerciseName.isEmpty() ? "Новый подход" : exerciseName);
            titleEt.setHint("Упражнение");
            if (!exerciseName.isEmpty()) titleEt.setText(exerciseName);
            dateRow.setVisibility(View.GONE);
            timeView.setVisibility(View.GONE);
            priorityRow.setVisibility(View.GONE);
            checklistLabel.setVisibility(View.GONE);
            checklistEt.setVisibility(View.GONE);
            setRow.setVisibility(View.VISIBLE);
            applyWeightUnitLabel(setRow);
            setLabel.setVisibility(View.VISIBLE);
            techRow.setVisibility(View.VISIBLE);
            setNoteEt.setVisibility(View.VISIBLE);
            if (intent != null) {
                weightEt.setText(safeExtra(intent, EXTRA_WEIGHT));
                repsEt.setText(safeExtra(intent, EXTRA_REPS));
                String rirText = safeExtra(intent, EXTRA_RIR);
                rirEt.setText(rirText);
                // RPE из планового RIR НЕ подставляем: при RIR 0 это давало RPE 10,
                // и «+» записывал предписание как измеренную нагрузку. Поле остаётся
                // пустым, пока пользователь сам не введёт RPE или RIR.
                rirTouched = false;
                rirEt.addTextChangedListener(new TextWatcher() {
                    @Override
                    public void beforeTextChanged(CharSequence s, int start, int count, int after) {
                        // не нужен
                    }

                    @Override
                    public void onTextChanged(CharSequence s, int start, int before, int count) {
                        // Вызывается и на программный setText, но подписка добавлена ПОСЛЕ
                        // него — сюда попадают только правки пользователя.
                        rirTouched = true;
                    }

                    @Override
                    public void afterTextChanged(Editable s) {
                        // не нужен
                    }
                });
            }
            String head = "Подход";
            if (setNumber > 0) head = head + " #" + setNumber;
            if (restSec > 0) head = head + " · отдых " + restSec + " с";
            dateLabel.setText(head + ": вес, повторы, RIR/RPE, техника");
        } else {
            titleLabel.setText("Новая задача");
            titleEt.setHint("Что сделать?");
            dateRow.setVisibility(View.VISIBLE);
            timeView.setVisibility(View.VISIBLE);
            priorityRow.setVisibility(View.VISIBLE);
        }

        dateToday.setOnClickListener(v -> selectDate(todayIso()));
        dateTomorrow.setOnClickListener(v -> selectDate(addDays(todayIso(), 1)));
        prioNone.setOnClickListener(v -> selectPriority("none"));
        prioMedium.setOnClickListener(v -> selectPriority("medium"));
        prioHigh.setOnClickListener(v -> selectPriority("high"));
        tech3.setOnClickListener(v -> selectTechnique(technique == 3 ? 0 : 3));
        tech4.setOnClickListener(v -> selectTechnique(technique == 4 ? 0 : 4));
        tech5.setOnClickListener(v -> selectTechnique(technique == 5 ? 0 : 5));
        pauseChip.setOnClickListener(v -> {
            pause = !pause;
            updateTechniqueUi();
        });
        findViewById(R.id.qa_cancel).setOnClickListener(v -> finish());
        findViewById(R.id.qa_save).setOnClickListener(v -> save());

        updateDateUi();
        updatePriorityUi();
        updateMealUi();
        updateTechniqueUi();
        if (KIND_SET.equals(kind)) weightEt.requestFocus();
        else if (KIND_WATER.equals(kind)) qtyEt.requestFocus();
        else if (editMode) {
            // Правится почти всегда порция — курсор сразу в поле веса.
            qtyEt.requestFocus();
            qtyEt.selectAll();
        } else titleEt.requestFocus();
    }

    /**
     * Подпись поля веса в единицах профиля: «Вес, кг» / «Вес, lb». TextView идёт
     * первым в блоке qa_set_row и не имеет id (layout общий для всех полей подхода).
     */
    private void applyWeightUnitLabel(View setRow) {
        TextView label = firstTextView(setRow);
        if (label == null) return;
        label.setText(getString(imperial
                ? R.string.nut_qa_label_weight_lb
                : R.string.nut_qa_label_weight_kg));
    }

    private static TextView firstTextView(View root) {
        if (root instanceof TextView) return (TextView) root;
        if (root instanceof ViewGroup) {
            ViewGroup group = (ViewGroup) root;
            for (int i = 0; i < group.getChildCount(); i++) {
                TextView t = firstTextView(group.getChildAt(i));
                if (t != null) return t;
            }
        }
        return null;
    }

    private static String safeExtra(Intent intent, String key) {
        String v = intent.getStringExtra(key);
        return v == null ? "" : v.trim();
    }

    private void selectTechnique(int value) {
        technique = value;
        updateTechniqueUi();
    }

    private void updateTechniqueUi() {
        styleChip(tech3, technique == 3);
        styleChip(tech4, technique == 4);
        styleChip(tech5, technique == 5);
        styleChip(pauseChip, pause);
    }

    private void selectMeal(String value) {
        meal = normalizeMeal(value);
        updateMealUi();
    }

    /**
     * Приёмы пищи дневника (пресеты + свои) из снапшота виджета: список строит
     * JS (`collectMealTypes`), поэтому в редакторе те же приёмы, что в дневнике.
     */
    private List<String> readMealTypes() {
        List<String> out = new ArrayList<>();
        try {
            JSONObject d = WidgetStore.getJson(this, WidgetStore.KEY_NUTRITION);
            JSONArray arr = d.optJSONArray("meals");
            if (arr != null) {
                for (int i = 0; i < arr.length() && out.size() < 20; i++) {
                    String m = arr.optString(i, "").trim();
                    if (!m.isEmpty() && !out.contains(m)) out.add(m);
                }
            }
        } catch (Exception ignored) {}
        if (out.isEmpty()) out.addAll(Arrays.asList(DEFAULT_MEALS));
        return out;
    }

    /**
     * Чипы приёмов в один прокручиваемый ряд: в дневнике приёмов девять плюс
     * свои, в четыре кнопки они не влезают. Прежние четыре оставляли «Полдник»
     * и «До тренировки» недоступными с виджета — запись уезжала в «Перекус».
     */
    private void buildMealChips(LinearLayout row) {
        if (row == null) return;
        row.removeAllViews();
        mealChips.clear();
        List<String> types = readMealTypes();
        // Текущий приём мог прийти из интента и не попасть в снапшот (свой приём):
        // показываем его чипом, иначе не видно, куда уйдёт запись.
        if (!types.contains(meal)) types.add(meal);
        for (String name : types) {
            TextView chip = new TextView(this);
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.WRAP_CONTENT, dp(34));
            lp.setMarginEnd(dp(5));
            chip.setLayoutParams(lp);
            chip.setBackgroundResource(R.drawable.widget_chip);
            chip.setGravity(Gravity.CENTER);
            chip.setIncludeFontPadding(false);
            chip.setPadding(dp(10), 0, dp(10), 0);
            chip.setMinWidth(dp(52));
            chip.setSingleLine(true);
            chip.setText(name);
            chip.setTextColor(0xFFE2ECFF);
            chip.setTextSize(android.util.TypedValue.COMPLEX_UNIT_SP, 10f);
            chip.setTypeface(chip.getTypeface(), android.graphics.Typeface.BOLD);
            chip.setOnClickListener(v -> selectMeal(name));
            row.addView(chip);
            mealChips.add(chip);
        }
    }

    private void updateMealUi() {
        for (TextView chip : mealChips) {
            styleChip(chip, chip.getText() != null && meal.contentEquals(chip.getText()));
        }
    }

    /** Английские ключи (breakfast/lunch/dinner/snack) из старых вызовов тоже понимаем. */
    static String normalizeMeal(String value) {
        if (value == null) return "Перекус";
        String v = value.trim();
        if (v.isEmpty()) return "Перекус";
        if ("breakfast".equalsIgnoreCase(v)) return "Завтрак";
        if ("lunch".equalsIgnoreCase(v)) return "Обед";
        if ("dinner".equalsIgnoreCase(v)) return "Ужин";
        for (String m : DEFAULT_MEALS) {
            if (m.equalsIgnoreCase(v)) return m;
        }
        // Свой приём дневника сохраняем как есть: иначе запись молча уехала бы
        // в «Перекус» и пропала из своего раздела дневника.
        return v.length() > 32 ? v.substring(0, 32) : v;
    }

    private void selectDate(String iso) {
        selectedDate = iso;
        updateDateUi();
    }

    private void updateDateUi() {
        String today = todayIso();
        String tomorrow = addDays(today, 1);
        styleChip(dateToday, selectedDate.equals(today));
        styleChip(dateTomorrow, selectedDate.equals(tomorrow));
        // У заметки и еды даты нет — подпись «Дата: …» их подсказку не перебивает.
        if (KIND_TASK.equals(kind)) {
            dateLabel.setText("Дата: " + formatDayLabel(selectedDate));
        }
    }

    private void selectPriority(String p) {
        priority = p;
        updatePriorityUi();
    }

    private void updatePriorityUi() {
        styleChip(prioNone, "none".equals(priority));
        styleChip(prioMedium, "medium".equals(priority));
        styleChip(prioHigh, "high".equals(priority));
    }

    private void styleChip(TextView v, boolean on) {
        if (v == null) return;
        v.setBackgroundResource(on ? R.drawable.widget_chip_on : R.drawable.widget_chip);
        v.setTextColor(on ? 0xFF07111F : 0xFFE2ECFF);
    }

    /**
     * Поиск по базе продуктов в редакторе еды. Каталог пишет JS один раз на
     * версию FOOD_DB (`WidgetStore.KEY_FOODS`), поэтому поиск работает офлайн и
     * не тянет WebView. Значения каталога — на 100 г, как в дневнике.
     */
    private void wireFoodSearch(View searchRow) {
        JSONArray catalog = loadFoodCatalog();
        if (catalog.length() == 0 || searchRow == null || searchResults == null) {
            if (searchRow != null) searchRow.setVisibility(View.GONE);
            return;
        }
        searchRow.setVisibility(View.VISIBLE);
        searchEt.addTextChangedListener(new TextWatcher() {
            @Override
            public void beforeTextChanged(CharSequence s, int start, int count, int after) {
            }

            @Override
            public void onTextChanged(CharSequence s, int start, int before, int count) {
                renderSearchResults(s == null ? "" : s.toString(), catalog);
            }

            @Override
            public void afterTextChanged(Editable s) {
            }
        });
        wireQtyScale();
        // Название — идентичность продукта: переписал руками — id из базы уже
        // не про эту запись. Правка КБЖУ id не трогает (это тот же продукт).
        titleEt.addTextChangedListener(new TextWatcher() {
            @Override
            public void beforeTextChanged(CharSequence s, int start, int count, int after) {
            }

            @Override
            public void onTextChanged(CharSequence s, int start, int before, int count) {
                if (!filling) pickedFoodId = null;
            }

            @Override
            public void afterTextChanged(Editable s) {
            }
        });
        // Ручная правка любого значения отменяет пересчёт: дальше цифры — свои,
        // и подставлять вместо них продукт из базы нельзя.
        wireManualValues();
    }

    /**
     * Порция: значения из базы даны на 100 г, поэтому при смене веса
     * пересчитываем КБЖУ — иначе «200 г» остались бы с калориями за 100 г.
     * Нужно и при добавлении, и при правке порции существующей записи.
     */
    private void wireQtyScale() {
        qtyEt.addTextChangedListener(new TextWatcher() {
            @Override
            public void beforeTextChanged(CharSequence s, int start, int count, int after) {
            }

            @Override
            public void onTextChanged(CharSequence s, int start, int before, int count) {
                if (!filling) scaleCatalogValues();
            }

            @Override
            public void afterTextChanged(Editable s) {
            }
        });
    }

    /** Ручная правка КБЖУ отключает пересчёт от «на 100 г». */
    private void wireManualValues() {
        TextWatcher manual = new TextWatcher() {
            @Override
            public void beforeTextChanged(CharSequence s, int start, int count, int after) {
            }

            @Override
            public void onTextChanged(CharSequence s, int start, int before, int count) {
                if (!filling) catalogPer100 = null;
            }

            @Override
            public void afterTextChanged(Editable s) {
            }
        };
        kcalEt.addTextChangedListener(manual);
        proteinEt.addTextChangedListener(manual);
        fatEt.addTextChangedListener(manual);
        carbsEt.addTextChangedListener(manual);
    }

    private JSONArray loadFoodCatalog() {
        try {
            JSONObject raw = WidgetStore.getJson(this, WidgetStore.KEY_FOODS);
            JSONArray items = raw == null ? null : raw.optJSONArray("items");
            return items == null ? new JSONArray() : items;
        } catch (Exception e) {
            return new JSONArray();
        }
    }

    /** Первые 4 совпадения по подстроке; тап заполняет название и КБЖУ порции. */
    private void renderSearchResults(String query, JSONArray catalog) {
        searchResults.removeAllViews();
        String q = query.trim().toLowerCase(Locale.ROOT);
        if (q.length() < 2) return;
        int shown = 0;
        for (int i = 0; i < catalog.length() && shown < 4; i++) {
            JSONObject f = catalog.optJSONObject(i);
            if (f == null) continue;
            String name = f.optString("n", "").trim();
            if (name.isEmpty() || !name.toLowerCase(Locale.ROOT).contains(q)) continue;
            shown++;
            TextView row = new TextView(this);
            int kcal = Math.max(0, f.optInt("k", 0));
            row.setText(name + "  ·  " + kcal + " ккал/100 г");
            row.setTextSize(12);
            row.setTextColor(0xFFE2ECFF);
            row.setBackgroundResource(R.drawable.widget_input_bg);
            row.setPadding(dp(10), dp(9), dp(10), dp(9));
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
            lp.bottomMargin = dp(4);
            row.setLayoutParams(lp);
            row.setOnClickListener(v -> applyCatalogFood(f));
            searchResults.addView(row);
        }
    }

    /**
     * Подставляем КБЖУ продукта из базы под текущую порцию (база — на 100 г).
     *
     * Если порцию уже ввели (например «200 г»), она остаётся: подставлять
     * значения за 100 г и молча менять вес на 100 — значит занизить запись.
     */
    private void applyCatalogFood(JSONObject f) {
        String name = f.optString("n", "").trim();
        int grams = parseQty(qtyEt, 5000);
        if (grams <= 0) grams = 100;
        // Пока заполняем поля кодом, вотчеры молчат: это не ручная правка.
        filling = true;
        catalogPer100 = f;
        pickedFoodId = f.optString("id", "").trim();
        if (pickedFoodId.isEmpty()) pickedFoodId = null;
        try {
            if (!name.isEmpty()) titleEt.setText(name);
            qtyEt.setText(String.valueOf(grams));
            kcalEt.setText(String.valueOf(scalePer100("k", grams, 5000)));
            proteinEt.setText(String.valueOf(scalePer100("p", grams, 500)));
            fatEt.setText(String.valueOf(scalePer100("f", grams, 500)));
            carbsEt.setText(String.valueOf(scalePer100("c", grams, 500)));
        } finally {
            filling = false;
        }
        searchResults.removeAllViews();
        if (searchEt != null) searchEt.setText("");
        Toast.makeText(this, "КБЖУ на " + grams + " г — правьте порцию", Toast.LENGTH_SHORT).show();
    }

    /** КБЖУ выбранного продукта под текущую порцию: kcal = per100 × г / 100. */
    private void scaleCatalogValues() {
        if (catalogPer100 == null) return;
        int grams = parseQty(qtyEt, 5000);
        if (grams <= 0) grams = 100;
        filling = true;
        try {
            kcalEt.setText(String.valueOf(scalePer100("k", grams, 5000)));
            proteinEt.setText(String.valueOf(scalePer100("p", grams, 500)));
            fatEt.setText(String.valueOf(scalePer100("f", grams, 500)));
            carbsEt.setText(String.valueOf(scalePer100("c", grams, 500)));
        } finally {
            filling = false;
        }
    }

    /**
     * Правка порции: подставляем сохранённые значения записи. КБЖУ полей не
     * фиксируем — они пересчитываются из «на 100 г» при смене порции, как при
     * выборе продукта в поиске каталога, поэтому превью совпадает с дневником.
     */
    private void prefillFoodEdit(Intent intent) {
        if (intent == null) {
            editMode = false;
            return;
        }
        editIndex = intent.getIntExtra(EXTRA_ITEM_INDEX, -1);
        if (editIndex < 0) {
            editMode = false;
            return;
        }
        String name = safeExtra(intent, EXTRA_NAME);
        int qty = Math.max(1, Math.min(5000, intent.getIntExtra(EXTRA_QTY, 100)));
        int kcal = Math.max(0, intent.getIntExtra(EXTRA_KCAL, 0));
        int p = Math.max(0, intent.getIntExtra(EXTRA_P, 0));
        int f = Math.max(0, intent.getIntExtra(EXTRA_F, 0));
        int c = Math.max(0, intent.getIntExtra(EXTRA_C, 0));
        filling = true;
        try {
            titleEt.setText(name);
            qtyEt.setText(String.valueOf(qty));
            kcalEt.setText(String.valueOf(kcal));
            proteinEt.setText(String.valueOf(p));
            fatEt.setText(String.valueOf(f));
            carbsEt.setText(String.valueOf(c));
            catalogPer100 = new JSONObject();
            catalogPer100.put("k", kcal * 100.0 / qty);
            catalogPer100.put("p", p * 100.0 / qty);
            catalogPer100.put("f", f * 100.0 / qty);
            catalogPer100.put("c", c * 100.0 / qty);
        } catch (Exception ignored) {
            catalogPer100 = null;
        } finally {
            filling = false;
        }
        String foodId = safeExtra(intent, EXTRA_FOOD_ID);
        pickedFoodId = foodId.isEmpty() ? null : foodId;
    }

    private int scalePer100(String key, int grams, int max) {
        // double, а не int: при правке порции значения «на 100 г» выводятся из
        // сохранённой записи (248 ккал за 150 г -> 165,33), и целое отсечение
        // давало бы 495 ккал вместо 496 при удвоении порции.
        double base = catalogPer100 == null ? 0 : Math.max(0, catalogPer100.optDouble(key, 0));
        return Math.max(0, Math.min(max, (int) Math.round(base * grams / 100.0)));
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    private void save() {
        long now = System.currentTimeMillis();
        // Двойной тап: второй click приходит до finish(); 700 мс — тот же жест.
        if (now - lastSaveAt < 700) return;
        lastSaveAt = now;
        if (KIND_WATER.equals(kind)) {
            try {
                if (saveWater(now)) finish();
            } catch (Exception e) {
                showError("Не удалось сохранить — попробуйте ещё раз");
            }
            return;
        }
        String title = titleEt.getText() == null ? "" : titleEt.getText().toString().trim();
        if (TextUtils.isEmpty(title)) {
            showError(KIND_NOTE.equals(kind) ? "Введите заголовок заметки"
                    : (KIND_FOOD.equals(kind) ? "Введите, что съели"
                    : (KIND_SET.equals(kind) ? "Введите упражнение" : "Введите задачу")));
            return;
        }
        // Лимиты совпадают с движком (140 у задачи, 120 у заметки и еды).
        int maxTitle = KIND_TASK.equals(kind) ? 140 : 120;
        if (title.length() > maxTitle) title = title.substring(0, maxTitle);
        String id = "w_" + (KIND_NOTE.equals(kind) ? "n_" : "t_") + now + "_" + (int) (Math.random() * 1000);

        try {
            boolean ok;
            if (KIND_SET.equals(kind)) {
                ok = saveSet(title, now);
            } else if (KIND_FOOD.equals(kind)) {
                ok = saveFood(title, now);
            } else if (KIND_NOTE.equals(kind)) {
                ok = saveNote(id, title, now);
            } else {
                ok = saveTask(id, title, now);
            }
            if (ok) finish();
        } catch (Exception e) {
            showError("Не удалось сохранить — попробуйте ещё раз");
        }
    }

    /** Еда из виджета «Питание»: запись в очередь `type=food` + оптимистичные круги. */
    private boolean saveFood(String name, long now) throws Exception {
        if (editMode) return saveFoodQty(now);
        int kcal = parseQty(kcalEt, 5000);
        if (kcal <= 0) {
            showError("Укажите калорийность порции");
            return false;
        }
        int p = parseQty(proteinEt, 500);
        int f = parseQty(fatEt, 500);
        int c = parseQty(carbsEt, 500);
        // Пустая порция = 100 г: дневник без веса показывает «100 г» по умолчанию.
        int qty = parseQty(qtyEt, 5000);
        if (qty <= 0) qty = 100;
        JSONObject item = new JSONObject();
        item.put("type", "food");
        item.put("name", name);
        item.put("kcal", kcal);
        item.put("p", p);
        item.put("f", f);
        item.put("c", c);
        item.put("qty", qty);
        item.put("meal", meal);
        // Продукт из каталога: дневник узнает его по id (избранное, состав).
        if (pickedFoodId != null) item.put("foodId", pickedFoodId);
        item.put("ts", now);
        // Отказ записи (очередь переполнена) — не «добавлено»: круги не рисуем.
        if (WidgetStore.enqueue(this, item) < 0) {
            Toast.makeText(this, "Не удалось сохранить: очередь переполнена", Toast.LENGTH_SHORT).show();
            return false;
        }
        NutritionWidgetProvider.optimisticFood(this, name, meal, kcal, p, f, c, qty);
        NutritionWidgetProvider.updateAll(this);
        Toast.makeText(this, "Добавлено: " + name, Toast.LENGTH_SHORT).show();
        return true;
    }

    /**
     * Правка порции записи: очередь `food_qty` с адресом (день + приём + индекс).
     * КБЖУ не отправляем — JS пересчитает их тем же кодом, что диалог порции
     * дневника (`withDiaryItemQty`), поэтому числа совпадут до последнего знака.
     */
    private boolean saveFoodQty(long now) throws Exception {
        int qty = parseQty(qtyEt, 5000);
        if (qty <= 0) {
            showError("Укажите порцию в граммах");
            return false;
        }
        JSONObject item = new JSONObject();
        item.put("type", "food_qty");
        item.put("date", selectedDate);
        item.put("meal", meal);
        item.put("index", editIndex);
        item.put("qty", qty);
        item.put("ts", now);
        if (WidgetStore.enqueue(this, item) < 0) {
            Toast.makeText(this, "Не удалось сохранить: очередь переполнена", Toast.LENGTH_SHORT).show();
            return false;
        }
        NutritionWidgetProvider.optimisticFoodEdit(this, selectedDate, meal, editIndex, qty);
        NutritionWidgetProvider.updateAll(this);
        Toast.makeText(this, "Порция: " + qty + " г", Toast.LENGTH_SHORT).show();
        return true;
    }

    /**
     * Свой объём воды из виджета «Питание»: очередь `type=water`, JS применит
     * её через `addWater`. Верхний предел — 2000 мл, как у кнопок на виджете.
     */
    private boolean saveWater(long now) throws Exception {
        int ml = parseQty(qtyEt, 2000);
        if (ml <= 0) {
            showError("Укажите объём в мл, например 300");
            return false;
        }
        JSONObject item = new JSONObject();
        item.put("type", "water");
        item.put("ml", ml);
        item.put("ts", now);
        if (WidgetStore.enqueue(this, item) < 0) {
            Toast.makeText(this, "Не удалось сохранить: очередь переполнена", Toast.LENGTH_SHORT).show();
            return false;
        }
        NutritionWidgetProvider.optimisticWater(this, ml);
        NutritionWidgetProvider.updateAll(this);
        Toast.makeText(this, "Вода: " + ml + " мл", Toast.LENGTH_SHORT).show();
        return true;
    }

    /**
     * Подход из виджета «Проведение тренировки»: очередь `set_add` + оптимистичный
     * прогресс. JS запишет подход в живую сессию (или создаст её из плана дня).
     */
    private boolean saveSet(String name, long now) throws Exception {
        // Поле веса — в единицах профиля: сначала перевод в кг, затем кламп
        // канонических [0, 500] кг (imperial 600 lb → 272.2 кг, >500 кг → 500 кг).
        double enteredWeight = Math.max(0, parseDecimal(weightEt));
        double kgWeight = imperial
                ? Math.round(WorkoutSnapshot.lbToKg(enteredWeight) * 10.0) / 10.0
                : enteredWeight;
        double weight = Math.max(0, Math.min(500, kgWeight));
        // Флаг строки действителен только для ИСХОДНОГО упражнения: если в диалоге
        // переименовали «Подтягивания» в тягу/жим, 0 кг уже не «свой вес».
        boolean bodyweightAllowed = bodyweight && name != null && name.trim().equals(exerciseName.trim());
        // bodyweight: пустой вес = 0 («свой вес»). Для остальных вес обязателен:
        // иначе подход с 0 кг молча записывался бы в журнал как настоящий тоннаж.
        if (weight <= 0 && !bodyweightAllowed) {
            showError("Укажите вес снаряда (для собственного веса — вес тела)");
            return false;
        }
        int reps = parseQty(repsEt, 100);
        if (reps <= 0) {
            showError("Укажите число повторений");
            return false;
        }
        String rirTxt = rirEt.getText() == null ? "" : rirEt.getText().toString().trim();
        // Шкала RIR — 0…10 (RPE = 10 − RIR), как SET_LIMITS.maxRir в JS: 20 давало
        // «RIR 15 / RPE 0», а движок молча клампил до 10.
        int rir = parseQty(rirEt, 10);
        double rpeRaw = parseDecimal(rpeEt);
        // RIR из плана (подсказка) — не измерение: производный RPE считаем только из
        // явно введённого/исправленного RIR. Пустое поле раньше давало RPE 10.
        boolean rirEntered = rirTouched && !rirTxt.isEmpty();
        // Не пустая, но нечитаемая запись («abc», 11, −1) раньше превращалась в честный
        // ноль «до отказа». Отказываем явно, как для веса и повторов.
        if (rirEntered) {
            boolean rirValid;
            try {
                double v = Double.parseDouble(rirTxt.replace(',', '.'));
                // Дробь раньше проходила валидацию, а parseQty молча округляла 1,5 → 2.
                rirValid = !Double.isNaN(v) && v >= 0 && v <= 10 && v == Math.floor(v);
            } catch (Exception e) {
                rirValid = false;
            }
            if (!rirValid) {
                showError("RIR — целое число от 0 до 10");
                return false;
            }
        }
        double rpe = rpeRaw > 0
                ? Math.min(10, rpeRaw)
                : (rirEntered ? Math.max(0, 10 - rir) : 0);

        JSONObject item = new JSONObject();
        item.put("type", "set_add");
        item.put("exerciseName", name);
        item.put("weight", weight);
        item.put("reps", reps);
        // Метка снапшота: JS не должен считать «вес 0» ошибкой у турника/брусьев.
        if (bodyweightAllowed) item.put("bodyweight", true);
        item.put("rpe", rpe);
        item.put("rir", rirEntered ? rir : 0);
        // Признак «RIR не вводили»: 0 — валидное «до отказа», поэтому одной величины
        // мало. JS по нему пишет подход без RPE/RIR, а виджет не выдумывает 0.
        item.put("rirMissing", !rirEntered);
        if (technique > 0) item.put("technique", technique);
        if (pause) item.put("pause", true);
        String note = setNoteEt.getText() == null ? "" : setNoteEt.getText().toString().trim();
        if (!note.isEmpty()) item.put("notes", note);
        item.put("ts", now);
        // Очередь тренировки отдельная: drainQueue остаётся очередью питания.
        // Отказ записи (нет места) — не «записали»: оптимистичный подход не рисуем.
        if (WidgetStore.enqueueWorkout(this, item) < 0) {
            Toast.makeText(this, "Не удалось сохранить подход: нет места", Toast.LENGTH_LONG).show();
            return false;
        }
        WorkoutWidgetProvider.optimisticSet(this, name, weight, reps);
        WorkoutWidgetProvider.updateAll(this);
        String w = imperial
                ? WorkoutSnapshot.formatWeightFor(workoutSnapshot, weight)
                : (weight == Math.floor(weight) ? String.valueOf((int) weight) : String.valueOf(weight));
        Toast.makeText(this,
                imperial
                        ? getString(R.string.nut_qa_toast_set_added_lb, w, reps)
                        : "Подход: " + w + " кг × " + reps,
                Toast.LENGTH_SHORT).show();
        return true;
    }

    private static double parseDecimal(EditText et) {
        try {
            String raw = et == null || et.getText() == null ? "" : et.getText().toString().trim();
            if (raw.isEmpty()) return 0;
            double v = Double.parseDouble(raw.replace(',', '.'));
            return Double.isFinite(v) ? v : 0;
        } catch (Exception e) {
            return 0;
        }
    }

    private static int parseQty(EditText et, int max) {
        try {
            String raw = et == null || et.getText() == null ? "" : et.getText().toString().trim();
            if (raw.isEmpty()) return 0;
            double val = Double.parseDouble(raw.replace(',', '.'));
            if (Double.isNaN(val) || val <= 0) return 0;
            return (int) Math.min(max, Math.round(val));
        } catch (Exception e) {
            return 0;
        }
    }

    private boolean saveTask(String id, String title, long now) throws Exception {
        String time = timeEt.getText() == null ? "" : timeEt.getText().toString().trim();
        if (!time.isEmpty() && !TIME_RE.matcher(time).matches()) {
            showError("Время в формате ЧЧ:ММ, например 18:00");
            return false;
        }
        JSONObject item = new JSONObject();
        item.put("type", "task_add");
        item.put("id", id);
        item.put("title", title);
        item.put("date", selectedDate);
        item.put("time", time);
        item.put("priority", priority);
        item.put("ts", now);
        if (WidgetStore.enqueue(this, item) < 0) {
            Toast.makeText(this, "Не удалось сохранить: очередь переполнена", Toast.LENGTH_SHORT).show();
            return false;
        }
        CalendarWidgetProvider.optimisticTaskAdd(this, id, title, selectedDate, time, priority);
        CalendarWidgetProvider.updateAll(this);
        Toast.makeText(this, "Задача добавлена", Toast.LENGTH_SHORT).show();
        return true;
    }

    private boolean saveNote(String id, String title, long now) throws Exception {
        String raw = checklistEt.getText() == null ? "" : checklistEt.getText().toString();
        JSONArray checklist = new JSONArray();
        int n = 0;
        for (String line : raw.split("\\r?\\n")) {
            String text = line.trim();
            if (text.isEmpty()) continue;
            if (text.length() > 300) text = text.substring(0, 300);
            JSONObject item = new JSONObject();
            item.put("id", "c_" + (++n));
            item.put("text", text);
            item.put("done", false);
            checklist.put(item);
            if (n >= 100) break;
        }
        JSONObject item = new JSONObject();
        item.put("type", "note_add");
        item.put("id", id);
        item.put("title", title);
        item.put("body", "");
        item.put("checklist", checklist);
        item.put("ts", now);
        if (WidgetStore.enqueue(this, item) < 0) {
            Toast.makeText(this, "Не удалось сохранить: очередь переполнена", Toast.LENGTH_SHORT).show();
            return false;
        }
        NotesWidgetProvider.optimisticNoteAdd(this, id, title, n);
        NotesWidgetProvider.updateAll(this);
        Toast.makeText(this, "Заметка добавлена", Toast.LENGTH_SHORT).show();
        return true;
    }

    private void showError(String text) {
        msg.setText(text);
        msg.setVisibility(View.VISIBLE);
    }

    private static String todayIso() {
        return iso(Calendar.getInstance());
    }

    private static String iso(Calendar c) {
        return String.format(Locale.US, "%04d-%02d-%02d",
                c.get(Calendar.YEAR), c.get(Calendar.MONTH) + 1, c.get(Calendar.DAY_OF_MONTH));
    }

    private static String addDays(String isoDate, int days) {
        Calendar c = parseIso(isoDate);
        if (c == null) return isoDate;
        c.add(Calendar.DAY_OF_MONTH, days);
        return iso(c);
    }

    private static Calendar parseIso(String isoDate) {
        try {
            if (isoDate == null || !isoDate.matches("^\\d{4}-\\d{2}-\\d{2}$")) return null;
            String[] p = isoDate.split("-");
            Calendar c = Calendar.getInstance();
            c.clear();
            c.set(Integer.parseInt(p[0]), Integer.parseInt(p[1]) - 1, Integer.parseInt(p[2]), 0, 0, 0);
            return c;
        } catch (Exception e) {
            return null;
        }
    }

    private static boolean isIso(String isoDate) {
        return parseIso(isoDate) != null;
    }

    private static String formatDayLabel(String isoDate) {
        Calendar c = parseIso(isoDate);
        if (c == null) return isoDate;
        return WD_GEN[c.get(Calendar.DAY_OF_WEEK)] + ", "
                + c.get(Calendar.DAY_OF_MONTH) + " " + MONTHS_GEN[c.get(Calendar.MONTH)];
    }
}
