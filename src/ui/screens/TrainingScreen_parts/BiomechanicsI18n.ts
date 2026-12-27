/**
 * BiomechanicsI18n.ts — RU/EN-слой ключевых поверхностей биомеханики (итерация 13).
 *
 * База — общий locale-store `data/interactions-labels` (`he_locale_v1`, RU по
 * умолчанию). Ключ словаря — точная русская строка UI, значение — английский
 * перевод. Неизвестная строка → честный RU-fallback (EN не выдумывается).
 * RU-ветка возвращает исходную строку байт-в-байт, поэтому существующие
 * RU-тесты не меняются.
 *
 * Глубокие легаси-блоки и строки движка (`noteRu`/`summaryRu`/`labelRu`,
 * `thresholdRu`, `nameRu` пучков и фаз) остаются RU-only — это осознанный
 * остаток, а не полный EN.
 */
import { useCallback } from 'react';
import { getLocale, pick, setLocale, useLocale, type Locale } from '../../../data/interactions-labels';

export { getLocale, pick, setLocale, useLocale, type Locale };

export const BIOMECH_EN_DICT: Record<string, string> = {
  // ── Единицы и общие термины ──
  кг: 'kg',
  см: 'cm',
  м: 'm',
  с: 's',
  Дж: 'J',
  'Н·м': 'N·m',
  'Н · Н·м': 'N · N·m',
  Ж: 'F',
  М: 'M',
  из: 'of',
  'п.п.': 'p.p.',
  'лев.': 'left',
  'прав.': 'right',
  ЦМ: 'CoM',
  'ЦМ y': 'CoM y',
  Фаза: 'Phase',
  'Фаза:': 'Phase:',
  фаза: 'phase',
  'Фаза и сустав': 'Phase and joint',
  Сустав: 'Joint',
  'Сустав/DOF': 'Joint/DOF',
  'Сустав не выбран': 'No joint selected',
  'Сустав: не выбран': 'Joint: not selected',
  'Масса, кг': 'Mass, kg',
  'Макс.': 'Max',
  'активных пучков': 'active bundles',
  'активных пучков:': 'active bundles:',

  // ── Библиотека / дисциплины / единицы LabHub ──
  '3D-симулятор': '3D simulator',
  'Моё видео': 'My video',
  '3D-ролик': '3D clip',
  'Позы · бодибилдинг': 'Poses · bodybuilding',
  Анатомия: 'Anatomy',
  Дневник: 'Diary',
  'Матчмейкер · Архетип': 'Matchmaker · Archetype',
  Армрестлинг: 'Armwrestling',
  Армлифтинг: 'Armlifting',
  ББ: 'BB',
  ПЛ: 'PL',
  ТА: 'WL',
  '🧬 Биомеханика · пучки мышц · видеоанализ': '🧬 Biomechanics · muscle bundles · video analysis',
  '32 упражнения': '32 exercises',
  '3D-анатомия (147 структур / 41 группа мышц)': '3D anatomy (147 structures / 41 muscle groups)',
  'CV на устройстве': 'on-device CV',
  'Профиль дисциплины': 'Discipline profile',
  'Режим симулятора': 'Simulator mode',
  'Один активный WebGL-контекст · переключение освобождает GPU-ресурсы':
    'One active WebGL context · switching frees GPU resources',
  'Полное тело · Motion Studio': 'Full body · Motion Studio',
  'Упражнение · 3D-симулятор': 'Exercise · 3D simulator',
  '⚙ Точки настройки': '⚙ Setup points',
  '3D-анатомия · HD: 147 структур / 41 группа мышц, Heatmap по группам из FullBodyFrame; «Кинематика» — прежняя риггированная схема anatomy_athlete.glb. Анатомическая справка, не диагноз. 3D-вьюер упражнения не смонтирован — один WebGL-контекст.':
    '3D anatomy · HD: 147 structures / 41 muscle groups, heatmap by groups from FullBodyFrame; “Kinematics” is the former rigged anatomy_athlete.glb scheme. Anatomical reference, not a diagnosis. The exercise 3D viewer is not mounted — one WebGL context.',
  '3D-вьюер упражнения: anatomy_athlete.glb (35 костей / 107 пучков), Heatmap, силы/GRF, траектория, Ghost и слои. Motion Studio размонтирован — один WebGL-контекст. Источник 3D переключается на «3D-анимацию упражнения» (офлайн, живая анимация по ключевым позам).':
    'Exercise 3D viewer: anatomy_athlete.glb (35 bones / 107 bundles), heatmap, forces/GRF, trajectory, Ghost and layers. Motion Studio is unmounted — one WebGL context. The 3D source switches to “exercise 3D animation” (offline, live animation along key poses).',
  'Видео-раздел · подрежим': 'Video section · submode',
  'Один активный видео-инструмент · переключение не сбрасывает CV-студию':
    'One active video tool · switching does not reset the CV studio',
  'Подрежим видео-раздела': 'Video section submode',
  '🎥 CV-студия (моё видео)': '🎥 CV studio (my video)',
  '📹 Видео-лаборатория PRO': '📹 Video lab PRO',
  '🎞 Медиатека упражнений': '🎞 Exercise media library',
  'CV-студия: своё видео (MP4/MOV) или синтетическое демо, on-device анализ, дефекты, VBT, Split-Screen и экспорт.':
    'CV studio: your video (MP4/MOV) or a synthetic demo, on-device analysis, defects, VBT, Split-Screen and export.',
  'Видео-лаборатория PRO: 8 видов спорта, единый VideoAnalysisStage, синхронизация результатов с профильными хабами и архив разборов.':
    'Video lab PRO: 8 sports, a single VideoAnalysisStage, result sync with dedicated hubs and an analysis archive.',
  'Медиатека упражнений: офлайн-демонстрации из каталога (видео, анимации, фото), поиск, избранное, сравнение и 3D-разбор.':
    'Exercise media library: offline catalog demos (video, animations, photos), search, favorites, comparison and 3D breakdown.',

  // ── Motion Studio: шапка, табы, сцена ──
  Сводка: 'Summary',
  Пучки: 'Bundles',
  Суставы: 'Joints',
  Кривые: 'Curves',
  Методика: 'Method',
  'Режимы Motion Studio': 'Motion Studio tabs',
  'Каталог движений': 'Movement catalog',
  'Параметры модели движения': 'Motion model parameters',
  суставов: 'joints',
  пучков: 'bundles',
  регионов: 'regions',
  'Полное тело · Motion Studio (модельная оценка, не диагноз)':
    'Full body · Motion Studio (model estimate, not a diagnosis)',
  'Не удалось построить симуляцию полного тела:': 'Failed to build the full-body simulation:',
  'Нет кадров симуляции для выбранной спецификации движения.':
    'No simulation frames for the selected motion specification.',
  'HD Анатомия': 'HD Anatomy',
  Кинематика: 'Kinematics',
  '3D-анатомия · HD: 147 структур · 41 группа мышц; анатомическая справка, не диагноз':
    '3D anatomy · HD: 147 structures · 41 muscle groups; anatomical reference, not a diagnosis',
  'Кинематическая схема: anatomy_athlete.glb (35 костей / 107 пучков), поза из FullBodyFrame':
    'Kinematic scheme: anatomy_athlete.glb (35 bones / 107 bundles), pose from FullBodyFrame',
  'Качество 3D-сцены': '3D scene quality',
  'Ракурс проекции': 'Projection view',
  'Ракурс 3D-камеры': '3D camera view',
  Сбоку: 'Side',
  Спереди: 'Front',
  'Инструменты сцены': 'Scene tools',
  Метки: 'Labels',
  Тяга: 'Pull',
  Сетка: 'Grid',
  'Приблизить сцену': 'Zoom in',
  'Отдалить сцену': 'Zoom out',
  'Сбросить масштаб сцены': 'Reset scene zoom',
  'Сбросить камеру 3D к общему плану': 'Reset 3D camera to overview',

  // ── Motion Studio: инспектор ──
  'Инспектор движения': 'Motion inspector',
  'Выбранный пучок · клик по сцене или списку': 'Selected bundle · click the scene or the list',
  режим: 'mode',
  'PULL · тянет origin ← insertion · толкающих мышц нет': 'PULL · pulls origin ← insertion · no pushing muscles',
  'Пучок не выбран.': 'No bundle selected.',
  'Сводка по регионам · 8 регионов': 'Region summary · 8 regions',
  'Модельная сводка активации по 8 регионам тела в текущей фазе (шкала 0..1, не Ньютоны)':
    'Model activation summary across 8 body regions in the current phase (scale 0..1, not Newtons)',
  Регион: 'Region',
  Активно: 'Active',
  Средняя: 'Mean',
  'Топ-пучок': 'Top bundle',
  'Топ-5 активных пучков · % шкалы 0..1': 'Top 5 active bundles · % of 0..1 scale',
  'Топ-5 активных мышечных пучков по модельной активации (0..1)':
    'Top 5 active muscle bundles by model activation (0..1)',
  'Нет активных пучков в текущей фазе.': 'No active bundles in the current phase.',
  'Гравитационная нагрузка · статическая оценка': 'Gravitational load · static estimate',
  'ЦМ: путь': 'CoM: path',
  размах: 'range',
  масса: 'mass',
  'Статический момент силы тяжести дистальных сегментов тела относительно сустава в Н·м (сагиттальная проекция, ось z, плечо r_x; без инерции и внешнего веса)':
    'Static gravitational moment of distal body segments about the joint in N·m (sagittal projection, z axis, lever arm r_x; without inertia or external load)',
  'Макс. момент, Н·м': 'Max moment, N·m',
  'Плечо ЦМ, м': 'CoM lever, m',
  лево: 'left',
  право: 'right',
  'Кинематика · размах и симметрия': 'Kinematics · range and symmetry',
  'Описательные кинематические метрики по кривой спецификации: мин, макс, размах и фаза пика в градусах для каждой объявленной пары сустав/DOF/сторона (без норм и порогов)':
    'Descriptive kinematic metrics over the spec curve: min, max, range and peak phase in degrees for every declared joint/DOF/side pair (no norms or thresholds)',
  'Мин°': 'Min°',
  'Макс°': 'Max°',
  'Размах°': 'Range°',
  'Фаза пика %': 'Peak phase %',
  'Нет объявленных суставов/DOF в кривой.': 'No declared joints/DOF in the curve.',
  'Симметрия LEFT/RIGHT по фазам · |Δ| в градусах': 'LEFT/RIGHT symmetry by phase · |Δ| in degrees',
  'Описательная разница углов LEFT и RIGHT по фазам: число парных фаз, среднее и максимальное |Δ| в градусах (без норм и порогов)':
    'Descriptive LEFT vs RIGHT angle difference by phase: paired frame count, mean and max |Δ| in degrees (no norms or thresholds)',
  'Пар фаз': 'Paired phases',
  'Среднее |L−R|°': 'Mean |L−R|°',
  'Макс. |L−R|°': 'Max |L−R|°',
  'Нет парных суставов для симметрии': 'No paired joints for symmetry',
  'Динамика тела · GRF и моменты (модельная оценка)': 'Body dynamics · GRF and moments (model estimate)',
  'Модельная обратная динамика: момент дистальной цепи в суставе (Н·м), фаза пика, вклад вращательной инерции и масса дистальных сегментов (de Leva 1996, конечные разности по кадрам; не момент в суставе и не диагноз)':
    'Model inverse dynamics: distal-chain moment at the joint (N·m), peak phase, rotational inertia contribution and distal segment mass (de Leva 1996, finite differences across frames; not a joint moment and not a diagnosis)',
  'Пик |M|, Н·м': 'Peak |M|, N·m',
  'Инерция, %': 'Inertia, %',
  'макс. tensionNorm': 'max tensionNorm',
  Движок: 'Engine',

  // ── Motion Studio: методика, таймлайн, футер ──
  'Границы модели': 'Model boundaries',
  Таймлайн: 'Timeline',
  'Таймлайн фазы движения, 0–100% (шаг 1)': 'Movement phase timeline, 0–100% (step 1)',
  'Фаза движения полного тела, процент': 'Full-body movement phase, percent',
  'Пауза симуляции движения': 'Pause movement simulation',
  'Воспроизвести симуляцию движения': 'Play movement simulation',
  '⏸ Пауза': '⏸ Pause',
  '▶ Воспроизвести': '▶ Play',
  'Назад на 1 процент': 'Back 1 percent',
  'Вперёд на 1 процент': 'Forward 1 percent',
  'Скорость:': 'Speed:',
  'Фазы движения': 'Movement phases',
  'Режим уменьшенной анимации (prefers-reduced-motion): автозапуск отключён, шаг воспроизведения — 2%.':
    'Reduced-motion mode (prefers-reduced-motion): autoplay is off, playback step is 2%.',
  'Статус модели и каталога': 'Model and catalog status',
  Каталог: 'Catalog',
  Режим: 'Mode',
  'Модельная оценка / скрининг, не диагноз и не медицинская рекомендация. Углы, натяжения и активации — условные значения иллюстративной спецификации; решения по тренировкам принимает специалист. При боли или травме остановитесь и обратитесь к врачу.':
    'Model estimate / screening, not a diagnosis or medical recommendation. Angles, tensions and activations are conditional values of an illustrative specification; training decisions are made by a specialist. If you feel pain or have an injury, stop and consult a doctor.',

  // ── Motion Studio: регионы / роли / режимы (REGION_RU / ROLE_RU / MODE_RU) ──
  'голова/шея': 'head/neck',
  корпус: 'trunk',
  таз: 'pelvis',
  'плечевой пояс': 'shoulder girdle',
  'верхняя конечность': 'upper limb',
  кисть: 'hand',
  'нижняя конечность': 'lower limb',
  стопа: 'foot',
  'прочее (регион не определён)': 'other (region undefined)',
  агонист: 'agonist',
  антагонист: 'antagonist',
  синергист: 'synergist',
  стабилизатор: 'stabilizer',
  покой: 'idle',
  концентрический: 'concentric',
  эксцентрический: 'eccentric',
  изометрический: 'isometric',

  // ── Video What-If ──
  'Только этот кадр': 'This frame only',
  'Эта фаза': 'This phase',
  'Весь подход': 'Whole set',
  'весь подход': 'whole set',
  'Замкнутая цепь (Two-Bone IK)': 'Closed chain (Two-Bone IK)',
  'Замкнутая цепь (Two-Bone IK): кисти на грифе, стопы на полу — длины звеньев сохраняются; правки ТБС/колена/стопы пересчитываются IK':
    'Closed chain (Two-Bone IK): hands on the bar, feet on the floor — limb lengths are preserved; hip/knee/foot edits are recomputed by IK',
  'кисти на грифе, стопы на полу — длины звеньев сохраняются; правки ТБС/колена/стопы в 2D пересчитываются IK к опорной стопе (могут нейтрализоваться — используйте постановку/сдвиг таза)':
    'hands on the bar, feet on the floor — limb lengths are preserved; hip/knee/foot edits in 2D are recomputed by IK to the support foot (they may cancel out — use stance/hip shift)',
  'Two-Bone IK выключена': 'Two-Bone IK is off',
  'Two-Bone IK: не применяется на этом кадре (недостаточно точек или вне области действия правки)':
    'Two-Bone IK: not applied on this frame (not enough points or outside the edit scope)',
  'Правка техники What-If: факт → правка (модельная 2D-оценка, не диагноз)':
    'What-If technique edit: fact → edit (model 2D estimate, not a diagnosis)',
  'Факт → Правка': 'Fact → Edit',
  'Правок:': 'Edits:',
  кадр: 'frame',
  '↶ Отменить': '↶ Undo',
  '↷ Повторить': '↷ Redo',
  '⟲ Сбросить к факту': '⟲ Reset to fact',
  'Охват правки (Gaussian blending)': 'Edit scope (Gaussian blending)',
  'Пресеты правки техники': 'Technique edit presets',
  '⬇ Экспорт JSON (ориентир)': '⬇ Export JSON (target cue)',
  '★ Сохранить как целевой ориентир': '★ Save as target cue',
  'Быстрая правка суставов': 'Quick joint edits',
  'Суставы и корпус': 'Joints and torso',
  'Стопы и колени': 'Feet and knees',
  'Инвентарь и параметры': 'Equipment and parameters',
  'Пучки · факт → правка': 'Bundles · fact → edit',
  'Нет данных по пучкам: на кадре недостаточно видимых точек позы (нужно ≥20 точек MediaPipe) — числа не выдумываются.':
    'No bundle data: the frame has too few visible pose points (≥20 MediaPipe points required) — numbers are not invented.',
  Пучок: 'Bundle',
  'Было, %': 'Before, %',
  'Стало, %': 'After, %',
  'Δ, п.п.': 'Δ, p.p.',
  'Δ, Н·м': 'Δ, N·m',
  Было: 'Before',
  Стало: 'After',
  'ErrorDiff · ошибки по порогам': 'ErrorDiff · threshold errors',
  'Снято правкой': 'Resolved by edit',
  'Устранено:': 'Resolved:',
  'Новые ошибки / риски': 'New errors / risks',
  'Новая ошибка:': 'New error:',
  порог: 'threshold',
  'Правок нет — ErrorDiff не активен: ошибки факта и правки совпадают.':
    'No edits — ErrorDiff is inactive: fact and edit errors match.',
  'Моменты суставов · факт → правка (топ-6 по |Δ|)': 'Joint moments · fact → edit (top 6 by |Δ|)',
  'Нет данных по моментам суставов на кадре — числа не выдумываются.':
    'No joint moment data on this frame — numbers are not invented.',
  'Факт, Н·м': 'Fact, N·m',
  'Правка, Н·м': 'Edit, N·m',
  'Параметры повтора': 'Rep parameters',
  'Вес грифа': 'Bar weight',
  Хват: 'Grip',
  Скамья: 'Bench',
  Темп: 'Tempo',
  Пауза: 'Pause',
  'Смещение грифа': 'Bar offset',
  Локоть: 'Elbow',
  Плечо: 'Shoulder',
  ТБС: 'Hip',
  Колено: 'Knee',
  Голеностоп: 'Ankle',
  Кисть: 'Wrist',

  // ── Медиатека упражнений ──
  'МЕДИАТЕКА · ОФЛАЙН': 'MEDIA LIBRARY · OFFLINE',
  'Медиатека упражнений': 'Exercise media library',
  'Медиатека упражнений биомеханики': 'Biomechanics exercise media library',
  'Поиск по названию (RU / EN)…': 'Search by name (RU / EN)…',
  'Поиск упражнения по названию': 'Search exercise by name',
  Тип: 'Type',
  Мышцы: 'Muscles',
  'Все группы': 'All groups',
  Грудь: 'Chest',
  Спина: 'Back',
  Плечи: 'Shoulders',
  Ноги: 'Legs',
  Руки: 'Arms',
  Кор: 'Core',
  Прочее: 'Other',
  Все: 'All',
  Видео: 'Video',
  Анимации: 'Animations',
  Фото: 'Photo',
  '3D-разбор': '3D breakdown',
  '3D-анимация': '3D animation',
  'GIF-анимация': 'GIF animation',
  '2D-анимация': '2D animation',
  'Фото · 2 кадра': 'Photo · 2 frames',
  'Сравнение упражнений': 'Exercise comparison',
  'Сбросить сравнение': 'Reset comparison',
  'Цель:': 'Target:',
  '✕ Убрать': '✕ Remove',
  '🧬 3D-разбор': '🧬 3D breakdown',
  'Выберите второе упражнение кнопкой «Сравнить» на карточке — оно появится рядом.':
    'Pick a second exercise with the “Compare” button on a card — it will appear next to it.',
  'В избранном пока пусто': 'No favorites yet',
  'Ничего не найдено': 'Nothing found',
  'Нажмите ☆ «В избранное» на карточке упражнения — оно появится здесь.':
    'Press ☆ “Add to favorites” on an exercise card — it will appear here.',
  'Сбросить фильтры': 'Reset filters',
  '★ В избранном': '★ Favorited',
  '☆ В избранное': '☆ Add to favorites',
  '✓ В сравнении': '✓ In comparison',
  '⇄ Сравнить': '⇄ Compare',
  '🧬 Открыть 3D-разбор': '🧬 Open 3D breakdown',
};

/** Перевод строки: EN из словаря (fallback — исходный RU), RU — как есть. */
export function biomechT(locale: Locale, ru: string): string {
  if (locale !== 'en') return ru;
  return BIOMECH_EN_DICT[ru] ?? ru;
}

/** Хук для компонентов: `const { locale, L } = useBiomechT();` → `L('строка RU')`. */
export function useBiomechT(): { locale: Locale; L: (ru: string, en?: string) => string } {
  const locale = useLocale();
  // Стабильная ссылка L на локаль: не ломает memo/effect-зависимости и меняется только при смене locale.
  const L = useCallback(
    (ru: string, en?: string): string => {
      if (locale !== 'en') return ru;
      return en ?? BIOMECH_EN_DICT[ru] ?? ru;
    },
    [locale],
  );
  return { locale, L };
}
