# VBT / бар-трекеры: разбор open-source проектов и закрытых аналогов для биомеханики/видеолаба и ПЛ (30.12.2026)

> ⚠️ **АРХИВ / ДУБЛЬ (30.12.2026). Не редактировать и не брать задачи отсюда:** research-снимок; VBT-план перенесён в MASTER-PLAN §4 (V-серия).
> Единственный актуальный план — [`docs/MASTER-PLAN-2026-12-30.md`](MASTER-PLAN-2026-12-30.md) (на него переведены остатки, риски, VBT, диагностика, доноры, редизайн и навигация).
> Файл сохранён как история/источник — на него ссылаются скиллы, гарды и память репозитория.

Внешние данные собраны 30.12.2026 (GitHub API, raw-файлы, metric.coach, vbtcoach.com, App Store, Europe PMC).
Цель — найти, что из открытых проектов VBT/бар-трекинга и закрытых аналогов стоит применить в нашем
видео-пайплайне (`src/engines/cv/**`, `src/engines/biomechanics/**`) и аналитике ПЛ. Код не копируется —
только идеи/методики; факты и числа приводятся с источниками.

## 1. Проекты

| Проект | Что это | Детекция/трек | Скорость | VBT-функции | Лицензия/статус | Что взять |
|---|---|---|---|---|---|---|
| **LeFaillerFrancois/app_vbt** | Python/Tkinter desktop, боковое видео, веб-камера (WIP) | DeepLabCut MobileNetV2 (свои веса): центр грифа + края блина; калибровка по 45 см диску (медиана), для калистеники — предплечье 16% роста; **видео заранее ужимается до 480×640** | Butterworth zero-lag ФНЧ 4-го порядка, fc=8 Гц (x/y и скорость); `np.gradient`; MCV=`mean(|v|)`, PCV=`max(|v|)` на концентрике | Репы: гибрид `find_peaks` (prominence 0.15 м, distance=fs) + порог скорости 0.08 м/с + зоны позиции 40/60% ROM; авто-детект `squat_bench_like`/`deadlift_like` по первому экстремуму; LVP по нескольким файлам (`load = v·slope + F0`, max mean speed на вес); ручной редактор репов; CSV/JSON | **Нет LICENSE**; 7★, push 2026-07-16 | Нормализация траектории репа на 101 точку; LVP отдельным экраном; честное признание даунскейла |
| **BarTracker_app_vbt_validation** | Валидация app_vbt vs Metric VBT / Qwik VBT | 8 видео жима, 1 атлет, блины 450 мм | Сравнение по репам | Bland–Altman: vs Metric r=0.909, bias 0.012, LoA [−0.048; 0.071]; vs Qwik r=0.966, bias 0.020; ROM r=0.802/0.906. Ограничения: n=8, один атлет/жим/ракурс; Metric режет реп при v≈0.10 м/с | Нет LICENSE; 0★ | Формат отчёта agreement (r, bias, 95% LoA) |
| **reybui/velocity-lift** | Expo RN Android + Python FastAPI (детекция на ПК) | YOLO11n `plate.pt` (5.3 МБ; заявлено P 0.974/R 0.983/mAP50 0.992, авторы пишут о ~93% clip-leakage); fallback Hough; трек — самый большой блин: motion-gate 12 диаметров/с (~5.4 м/с), size tolerance ±35%, coast 0.5 с; калибровка: 450 мм, медиана по клипу, IQR-разброс ≤12%, ≥5 сэмплов; диаметр = **высота** бокса | Ресемплинг VFR на равномерную сетку; Savitzky–Golay 0.15 с (~9 кадров @60fps), polyorder 2, аналитические v и a | Репы: v>0.15 м/с → расширение до разворотов (stationary 0.01, hysteresis 0.05 м/с) → merge пауз <0.20 с; min ROM squat 0.25 / bench 0.15 / deadlift 0.30 м. **MCV = ROM/длительность**, **MPV = средняя v до первого a<−9.81 м/с² после пика**, peak+v_t, эксцентрика для squat/bench (deadlift — только концентрика). Предупреждения: detection_rate<0.7, spread>12%. Самопроверка «роняем блин»: a≈9.81 ±5% | **Нет корневого LICENSE** (только `app/LICENSE`); 1★ | Самая сильная инженерия: MPV-определение, merge-пауза 0.20 с, min ROM по движению, калибровка медианой + IQR-гейт, drop test, диаметр = высота бокса, quality-предупреждения |
| **hassantm/barbell-tracker** | Python CLI, Roboflow `barbells-detector` (`plate`="Barbell", `bar`="End") | YOLO + ByteTrack; позиция — центроид блина; **наклон грифа** — угол блин↔«End»; автокалибровка по ширине bbox (среднее первых 10 детекций) | Savitzky–Golay окно 9, poly 2 на y; второе SG на скорость | Репы: смены знака dy, фильтр амплитуды 60 px; конец концентрики — 5 кадров «медленно» (max(mean·0.15, 1.5 px/кадр)) и смещение <8 px, кап 4 с; MCV, peak, средний наклон, длительности descent/ascent. «Бенчмарки MCV» (>1.0/<0.35 и т.п.) — **без источника** | Нет LICENSE; 0★ | Наклон грифа (tilt) и длительности фаз descent/ascent как отдельные метрики ПЛ |
| **sudeep04/powerpath-lift-analysis** | MIT; FastAPI (on-device) + Next.js; **не боевой код** | Маркер-only: HSV H 140–170, S/V≥100, blob ≥20 px, ROI ×3, сброс ROI после 5 промахов; поза rtmlib/ONNX или MediaPipe каждый 2-й кадр. Калибровка: Hough на ~30 первых кадрах, **медиана радиуса** → 450 мм; диапазон 0.5–3.0 мм/px; **кросс-чек по 50 мм рукаву ≤20%**; лестница plate→date_fallback→manual с warning, иначе `CalibrationError`; вторая плоскость — по росту (p95 нос-лодыжка) | PTS секунды (VFR); пропуски ≤5 кадров линейно, длиннее → реп «unanalyzed»; SG poly 2, окно 0.15 с, min 5; `np.gradient` | Сегментация: **find_peaks prominence=0.6×min_disp** (20 см squat/hinge, 40 см clean/snatch/press), разнесение ≥0.5 с, границы по минимумам; обрезка терминального free-fall (<−250 см/с, ≥3 сэмпла); keyframe-фазы (bar_leaves_floor 2 см/3 сэмпла, knee_pass, lockout ≥170°, receive ≥165°); метрики drift, peak v, path_length_ratio, нормализованный jerk; фолты (ранний сгиб локтя <170°, drift-конверты clean/snatch 6 / squat 4 / hinge 5 / press 4 см, глубина, no_lockout); скоринг 0–100 (smoothness 30 + path 30 + velocity 20 + faults −7/фолт), `RULES_VERSION=1` | **MIT**; 1★ | Лучшая методология: «never silently wrong scale» (диапазон + кросс-чек + лестница), prominence-сегментация, free-fall-тримминг, quality-score репа + версия правил, вторая плоскость калибровки, «unanalyzed» при дырах >5 кадров |
| **jacobcapper/vbt-bar** | PWA (один `index.html`, Web Bluetooth), **сенсор M5StickC Plus2** (прошивки в репо нет) | Не CV: сенсор шлёт JSON `rep` {meanVel, peakVel, rom, dur}, `set` {avgMeanVel, avgPeakVel, velLoss, rpe} | На сенсоре | 1RM: линейная регрессия `meanVel = a + b·load` по лучшим mean-скоростям сетов; `1RM = (MVT − a)/b`; предупреждение при R²<0.8 и <2 точек; обратный расчёт нагрузки под целевую скорость; VL в лайве (best−last)/best (цвет >20% bad, >10% warn); **MVT по умолчанию (м/с): Squat 0.30, Bench 0.17, Deadlift 0.15, OHP 0.19, Row 0.25, Custom 0.30 — без источника** | Нет LICENSE; 0★ | LVP→e1RM с R²-гейтом; «нагрузка под целевую скорость»; точка профиля = лучший mean сета |

## 2. Metric Lift и гайд vbtcoach

**Metric Lift** (закрытый, iOS/Android, CV по камере; алгоритм не опубликован). Заявка: «6 внешних валидаций
от 6 независимых групп» (https://metric.coach/validation):
- Li, Tang & Feng (South China Normal Univ., 2024): 75 репов жим 50% 1RM vs GymAware LPT — Metric r=0.937,
  ICC=0.935, SEE=0.017 м/с; Tempro r=0.751, Spleeft r=0.733.
- Šagovac (Univ. Zagreb, магистерская, 2024, Metric v4.5.0): 15 мужчин, жим 45/60/75%, 150 репов vs Vitruve —
  mean v r=0.93, peak r=0.91, ROM r=0.75; bias mean +0.01±0.06 м/с; сам автор называет это сравнением
  двух коммерческих приборов, не валидацией против gold standard.
- **Renner, Mitter & Baca, PLOS ONE 2024 (e0313919)** — независимое (20 пауэрлифтеров, присед/жим/тяга до 90%,
  **589 репов**; Metric v2.3.1 vs Qwik VBT, MyLift, RepOne LPT + Vicon): Metric и MyLift не распознали
  52 и 175 репов; Metric SMB −0.28…0.14, RMSE 0.04–0.14 м/с, **кроме жима** (SMB 0.07, RMSE 0.04);
  RepOne и Qwik валидны. → для старых версий данные смешанные; свежие версии подтверждены в основном
  внутренними тестами и малыми исследованиями.
- Grossi et al. (Urbino, 2026), Taber 2023, Trowell 2024 — саммари на сайте; полные PDF не открывались.

**vbtcoach «Estimating 1RM with VBT»** (Jacob Tober, 28.09.2022, disclosure: сооснователь Metric;
https://vbtcoach.com/blog/1rm-and-velocity-based-training-vbt-a-complete-guide):
- Метод: load–velocity profile + MVT. 3–5 сетов в широком диапазоне (топ-сет ~75–90% 1RM), на каждый вес —
  **средняя скорость самого быстрого репа**, линейный тренд, пересечение с MVT = e1RM.
- MVT перепроверять раз в квартал/год: подход на 1–6 повторов до отказа, скорость последнего репа = MVT.
  Сильные пауэрлифтеры тянут до 0.06 м/с, средний уровень — типично 0.25 м/с.
- Таблица ориентиров MVT (м/с, novice/elite): Back squat 0.35/0.20; Barbell row 0.50/0.40; Bench press
  0.30/0.15; Deadlift conventional 0.25/0.12; Deadlift sumo 0.25/0.10; Deadlift trapbar 0.45/0.30; Front squat
  0.45/0.25; Overhead press 0.35/0.20.
- **Источники в статье:** назван только Dr Bryan Mann (популяризатор VBT); внешних ссылок/цитирований нет —
  числа таблицы практические ориентиры вендора, не прослеживаемые к peer-reviewed источнику.

## 3. Что уже есть у нас и пробелы

**Есть:** `src/engines/biomechanics/vbt.ts` — PTS/VFR Савицкий–Голей, фазы по знаку vy (0.03 м/с), репы
ECC→PAUSE→CONC, фильтр <80 мс или <3 см, MCV = перемещение/длительность, PCV = max vy, sticking point,
drift, темп ecc-pause-conc, мощность load·(g+a)·v, VL от первого репа, RIR по корзинам, LVP-регрессия
v=a+b·load → 1RM=(MVT−a)/b (гард 0.5…3×load), одиночная оценка «0.7 м/с → 60%», MVT по slug (bench/press/dip
0.15, deadlift/clean/snatch 0.20, иначе 0.25), соревновательные попытки, stimulatingReps (VL≤25%).
`src/engines/cv/cv-bar-tracker.ts` — Hough по стартовому кадру, LK optical flow + ZNCC каждые 3 кадра,
Калман, wrist-fallback, калибровка по диску 450/400/350 мм. `cv-pipeline.ts` — калибровка, интерполяция
пропусков без лимита, результат validity/occlusion/subjectLock/bilateral/cop/warnings/oneRmEstimateKg.
`cv-rep-analysis.ts` — 4-фазная модель, `velocityLossPct` от **пиковой** скорости, `avgVelocityLossPct` от
MCV, уровни 20/10%, degrading 15%. `video-analysis-profiles.json` — 4 профиля; правила только у row,
профиля жима нет. `src/engines/pro/vbt.engine.ts` — LVP-таблицы 5 движений (Gonzalez-Badillo / Jovanovic),
INTENT_ZONES, VL 10/20/25/40, MVT squat .25, bench .15, deadlift .16, ohp .15, row .20 + 12 ПЛ-движений с
`isEstimate`, calibrateLVP ≥3 точек, lvrStale >6 нед. `cv/video-hub-bridge.ts` — barVelocity, velocityLossPct,
repVelocities, romCm, sticking* (нет e1RM, MPV, темпа, качества трека). `lms/pl-vbt-loop.engine.ts` — совет
по следующему подходу из падения скорости. `biomechanics/live.ts` — голосовые VBT-ки, отсечка VL 20%.

**Пробелы (по важности):**
1. Качество трека/калибровки не доходит до VBT-результата: калибровка по одному Hough-кадру без медианы,
   разброса, диапазона и кросс-чека; пропуски barPx интерполируются без лимита; `VbtSummary` без detection
   rate, доли occluded/Kalman/wrist, confidence, разброса диаметра.
2. Нет **MPV** (средняя пропульсивная до a<−9.81 м/с² после пика) — есть только подпись «MPV» в ручном вводе
   `VBTCalcTab.tsx:357`; для жима MPV — стандартная метрика.
3. Два несогласованных источника MVT (`vbt.ts` deadlift 0.20 vs `pro/vbt.engine.ts` 0.16); одиночная оценка
   в `vbt.ts` использует общий якорь 0.7 м/с→60% вместо канонического LVP-профиля.
4. Сегментация репов хрупка к стопорам: state-machine 0.03 м/с без merge-окна, без min ROM по движению
   (у нас 3 см), нет детекта free-fall/дампа.
5. Семантика velocity loss: `cv-rep-analysis.ts` основное поле — от пика, а VBT-определение — от MCV; рядом
   4 разных порога (10/20/25/40, 15% degrading, live 20%) — нужна явная подпись и разделение peak-VL/MCV-VL.
6. Скоростной e1RM не интегрирован: `oneRmEstimateKg` остаётся в `CvAnalysisResult`, не в
   `VideoHubSyncedResult`; в `strength-history.engine.ts` e1RM только по формулам повторов.
7. Нет бенчмарк-самопроверки на реальном видео (всё синтетика): нет аналога «drop test» 9.81±5%.
8. Нет пер-лифтовых зон скорости в видео-пайплайне; `INTENT_ZONES` — общие окна.

## 4. Рекомендации (ранжировано)

1. **Quality-gate трекинга и калибровки (S–M).** `cv-bar-tracker.ts` (`scaleFromDisc` по массиву радиусов →
   медиана; IQR-разброс; диапазон мм/px; опция кросс-чека по 50 мм рукаву), `cv-pipeline.ts` (калибровка по
   нескольким первым кадрам; лимит пропусков → реп `unanalyzed`; warning при detection rate <0.7), `vbt.ts`/
   `CvAnalysisResult` — блок `trackQuality {detectionRate, occludedPct, meanConfidence, spreadPct, sourceMix,
   gapCount}` + предупреждения в UI. Числа-ориентиры: powerpath — диапазон 0.5–3.0 мм/px, кросс-чек ≤20%,
   ≤5 кадров пропуска, медиана по ~30 кадрам; velocity-lift — spread ≤12%, ≥5 сэмплов, detection_rate<0.7
   (эвристики авторов, не физиология).
2. **Единый скоростной слой: MPV + один реестр MVT + скоростной e1RM в историю/ПЛ (M).** `vbt.ts` — `mpvMps`
   на реп и сет; `mvtForLift` из `pro/vbt.engine.ts` (убрать дубль); одиночную оценку считать по
   `LOAD_VELOCITY_PROFILE`; `video-hub-bridge.ts` + `strength-history.engine.ts` — принимать `e1rmVelocityKg` с
   методом LVP/VELOCITY_SINGLE и r² рядом с формульным e1RM (не перетирая); `VBTCalcTab.tsx` — подписи
   источника. MVT-таблицу vbtcoach хранить как «ориентир» (без peer-review), канон — `pro/vbt.engine.ts`.
3. **Устойчивая сегментация репов: merge стопоров + min ROM по движению + free-fall/dump (S–M).** `vbt.ts` —
   склейка CONC-интервалов через паузу/реверс <0.15–0.20 с; min ROM по slug (bench/squat/deadlift); детект
   дампа (<−2.5 м/с ≥3 сэмпла → флаг); опционально prominence-детектор. Ориентиры: velocity-lift merge 0.20 с,
   min ROM 0.25/0.15/0.30 м, hysteresis 0.05; powerpath prominence 0.6×min_disp (20/40 см), V_FREEFALL
   −250 см/с, ≥0.5 с между пиками. Риск: сдвиг golden-чисел в `engine.test.ts`/`cv.test.ts`.
4. **Set-level VBT-отчёт в видео-хаб и ПЛ-студию (S–M).** `VideoHubSyncedResult` + `mpvMps`, `e1rmKg+e1rmMethod`,
   `trackQuality`, `tempoLabel`, `vlByMcvPct` (primary) и `vlByPeakPct` (отдельно); в `cv-rep-analysis.ts`
   разделить поля; `VBTCalcTab.tsx` — «последний видео-разбор»; `pl-vbt-loop.engine.ts` — принимать VL только
   с флагом качества; добавить профиль жима в `video-analysis-profiles.json` (правила — только с источником:
   пауза ≥500 мс, скорость паузы ≤0.02 м/с — `docs/BIOMECHANICS-TZ-ADDENDUM-2026-12-27.md`).
5. **Самопроверка «drop test» + эталонные сценарии для CV-стека (S).** Диагностический скрипт/тест: видео
   падающего блина → ускорение ≈9.81 м/с² ±5%; «известная дистанция 50 см → ROM ±2 см»; «5 репов = 5»;
   «MCV убывает по сету». Нужен реальный видео-ассет (не в репо), тяжёлые файлы в APK не класть.

**Ограничения анализа:** алгоритм Metric Lift закрыт; прошивки `vbt-bar` в репо нет; Grossi 2026 и
Li/Tang/Feng 2024 доступны только как саммари на metric.coach; в статье vbtcoach нет внешних ссылок —
таблицу MVT нельзя считать доказательной без отдельной проверки первоисточников (Gonzalez-Badillo/Jovanovic).

**Статус внедрения:** рекомендации 1–5 затрагивают `src/engines/biomechanics/**` и `src/engines/cv/**`,
которые в волне 14 зоны «Интеллект тренировки» заморожены (их ведёт отдельная волна биомеханики) — поэтому
здесь только разбор и конкретный план; пункт 4 в части `VBTCalcTab.tsx` и подписи источника можно делать
в «Студии нагрузки» отдельным шагом.

## Ссылки

- https://github.com/LeFaillerFrancois/app_vbt · https://github.com/LeFaillerFrancois/BarTracker_app_vbt_validation
- https://github.com/reybui/velocity-lift · https://github.com/hassantm/barbell-tracker
- https://github.com/sudeep04/powerpath-lift-analysis · https://github.com/jacobcapper/vbt-bar
- https://metric.coach/ · https://metric.coach/validation · https://apps.apple.com/be/app/metric-vbt-workout-planner/id1595510857
- https://vbtcoach.com/blog/1rm-and-velocity-based-training-vbt-a-complete-guide
- https://doi.org/10.1371/journal.pone.0313919 (Renner et al. 2024, PLOS ONE)
- https://metric.coach/articles/validity-and-reliability-of-a-mobile-application-metric-for-velocity-based-training-vbt-in-the-bench-press-exercise (Šagovac 2024)
