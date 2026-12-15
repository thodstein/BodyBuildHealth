/**
 * exec-data.test.ts — чистые данные хаба проведения без рендера.
 *
 * Зачем отдельный файл: эти функции кормят числа, которые человек читает как
 * факт, — «N подх. · ~N мин», «N кг», заголовок месяца, подписи статусов карты
 * и блок «Пропущено». Ошибка здесь врёт цифрами, а не ломает вёрстку, поэтому
 * контракт закрепляем на уровне функций: jsdom даёт только localStorage,
 * экран и его пропсы для проверки не нужны.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  EXEC_SCALE_KEY,
  readExecScale,
  writeExecScale,
  humanDate,
  shortDate,
  monthTitle,
  shiftMonth,
  weekdayFromLabel,
  microDayForHeat,
  daySummary,
  estimateMinutes,
  heatStatusLabel,
  readManualDoneDates,
} from '../exec-hub/exec-data';

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  // Соседние файлы сьюта не должны видеть масштаб/отметки этого файла.
  localStorage.clear();
});

describe('масштаб карты: readExecScale / writeExecScale', () => {
  it('без сохранённого выбора открывается «День»', () => {
    expect(EXEC_SCALE_KEY).toBe('he_exec_scale_v1');
    expect(readExecScale()).toBe('day');
  });

  it('читает валидные month / week / day из he_exec_scale_v1', () => {
    for (const scale of ['month', 'week', 'day'] as const) {
      localStorage.setItem(EXEC_SCALE_KEY, scale);
      expect(readExecScale(), `масштаб «${scale}» должен читаться как есть`).toBe(scale);
    }
  });

  it('битое значение (месяц, пустая строка, null) не угадывается — «День»', () => {
    // Значение мог оставить старый билд или ручная правка хранилища: показывать
    // чужой масштаб нельзя, «День» — самый частый режим и безопасный дефолт.
    for (const raw of ['месяц', '']) {
      localStorage.setItem(EXEC_SCALE_KEY, raw);
      expect(readExecScale(), `значение «${raw}» не должно включать чужой масштаб`).toBe('day');
    }
    localStorage.removeItem(EXEC_SCALE_KEY);
    expect(readExecScale()).toBe('day');
  });

  it('writeExecScale пишет валидное значение и возвращает его же', () => {
    expect(writeExecScale('week')).toBe('week');
    expect(localStorage.getItem(EXEC_SCALE_KEY)).toBe('week');
    expect(readExecScale()).toBe('week');

    expect(writeExecScale('day')).toBe('day');
    expect(localStorage.getItem(EXEC_SCALE_KEY)).toBe('day');
  });

  it('битое значение на запись нормализуется в «День», а не сохраняется как есть', () => {
    expect(writeExecScale('месяц' as any)).toBe('day');
    expect(localStorage.getItem(EXEC_SCALE_KEY)).toBe('day');
  });
});

describe('humanDate / shortDate: даты для человека', () => {
  it('humanDate: «Вс, 13 дек» — день недели и месяц без сверки с календарём', () => {
    expect(humanDate('2026-12-13')).toBe('Вс, 13 дек');
  });

  it('humanDate: пустая или нераспознанная дата — пустая строка, а не «Invalid Date»', () => {
    for (const raw of ['', '   ', 'не дата']) {
      expect(humanDate(raw), `вход «${raw}»`).toBe('');
    }
    expect(humanDate(null)).toBe('');
    expect(humanDate(undefined)).toBe('');
  });

  // Невозможная дата не должна печататься как соседняя реальная: `parseLocalIsoDate`
  // молча переносит «2026-02-31» на 3 марта, поэтому humanDate проверяет календарь.
  it('humanDate: невозможная дата 2026-02-31 — пустая строка', () => {
    expect(humanDate('2026-02-31')).toBe('');
  });

  it('shortDate: невозможная дата 2026-02-31 — пустая строка', () => {
    expect(shortDate('2026-02-31')).toBe('');
  });

  it('shortDate: «07.12» — плотная подпись в строке дня', () => {
    expect(shortDate('2026-12-07')).toBe('07.12');
    expect(shortDate('2026-01-05')).toBe('05.01');
  });

  it('shortDate: мусор не превращается в «NaN.NaN»', () => {
    for (const raw of ['', 'не дата']) {
      expect(shortDate(raw), `вход «${raw}»`).toBe('');
    }
    expect(shortDate(null)).toBe('');
  });
});

describe('monthTitle / shiftMonth: курсор месяца', () => {
  it('monthTitle: «Декабрь 2026» в именительном падеже', () => {
    expect(monthTitle(2026, 11)).toBe('Декабрь 2026');
    expect(monthTitle(2026, 0)).toBe('Январь 2026');
  });

  it('shiftMonth переносит год и в обратную, и в прямую сторону', () => {
    // Декабрь → январь и январь → декабрь: на границе года Date-арифметика
    // должна менять год, иначе карта открывала бы несуществующий 13-й месяц.
    expect(shiftMonth(2026, 0, -1)).toEqual({ year: 2025, month: 11 });
    expect(shiftMonth(2026, 11, 1)).toEqual({ year: 2027, month: 0 });
    expect(shiftMonth(2026, 5, 12)).toEqual({ year: 2027, month: 5 });
    expect(shiftMonth(2026, 5, -12)).toEqual({ year: 2025, month: 5 });
  });
});

describe('weekdayFromLabel: день недели из метки микроцикла', () => {
  it('«Пн» → 0, «Ср (тяж)» → 2, «Вс» → 6', () => {
    expect(weekdayFromLabel('Пн')).toBe(0);
    expect(weekdayFromLabel('Ср (тяж)')).toBe(2);
    expect(weekdayFromLabel('Вс')).toBe(6);
  });

  it('метка без дня недели — null, а не «понедельник по умолчанию»', () => {
    // «День 1» — не день недели: выдуманный dayOfWeek поставил бы тренировку
    // на чужую дату в тепловой карте.
    expect(weekdayFromLabel('День 1')).toBeNull();
    expect(weekdayFromLabel(null)).toBeNull();
    expect(weekdayFromLabel('')).toBeNull();
  });
});

describe('microDayForHeat: адаптер микроцикла под движок карты', () => {
  it('переносит restSeconds в restSec, который читает движок', () => {
    const adapted = microDayForHeat({
      day: 'Пн',
      exercises: [{ name: 'Приседания', sets: 4, reps: 6, weight: 120, restSeconds: 150 }],
    });

    // Без переноса строка «отдых» у дня микроцикла всегда была бы пустой.
    expect(adapted.exercises[0].restSec).toBe(150);
    expect(adapted.exercises[0].restSeconds).toBe(150);
  });

  it('уже существующий restSec не затирается значением restSeconds', () => {
    const adapted = microDayForHeat({ day: 'Ср', exercises: [{ restSec: 60, restSeconds: 90 }] });
    expect(adapted.exercises[0].restSec).toBe(60);
  });

  it('реальный день недели даёт dayOfWeek, «День 1» — нет', () => {
    expect(microDayForHeat({ day: 'Пн', exercises: [] }).dayOfWeek).toBe(0);

    const plain = microDayForHeat({ day: 'День 1', exercises: [] });
    expect(plain.dayOfWeek).toBeUndefined();
    expect('dayOfWeek' in plain).toBe(false);
  });

  it('исходный микроцикл не мутируется', () => {
    // Адаптер вызывается в useMemo поверх пропсов: мутация испортила бы
    // исходный план и пережила бы переключение экрана.
    const day = { day: 'Пн', exercises: [{ name: 'Жим', restSeconds: 90 }] } as any;
    microDayForHeat(day);

    expect(day.restSeconds).toBeUndefined();
    expect(day.dayOfWeek).toBeUndefined();
    expect(day.exercises[0].restSeconds).toBe(90);
    expect(day.exercises[0].restSec).toBeUndefined();
  });

  it('без exercises отдаёт пустой список, а не падает', () => {
    expect(microDayForHeat({ day: 'Вт' }).exercises).toEqual([]);
    expect(microDayForHeat({ day: 'Вт', exercises: null }).exercises).toEqual([]);
  });

  it('null/undefined возвращает как есть', () => {
    expect(microDayForHeat(null)).toBeNull();
    expect(microDayForHeat(undefined)).toBeUndefined();
  });
});

describe('daySummary: сводка дня не выдумывает числа', () => {
  // Повторы в плане бывают строкой-диапазоном, поэтому тип нарочно шире rows.
  const row = (sets: number, reps: any, weight: any) => ({ sets, reps, weight });

  it('тоннаж null, когда весов в плане нет', () => {
    const summary = daySummary({ rows: [row(3, 10, 0)] });
    expect(summary.volume).toBeNull();
    // Подходы при этом считаются: сводка не теряет работу из-за пустого веса.
    expect(summary.sets).toBe(3);
    expect(summary.exercises).toBe(1);
  });

  it('тоннаж null, когда вес есть, а повторы — «до отказа»', () => {
    // «0 кг» здесь врало бы: повторы неизвестны, а не нулевые.
    const summary = daySummary({ rows: [row(3, 'до отказа', 80)] });
    expect(summary.volume).toBeNull();
    expect(summary.sets).toBe(3);
  });

  it('тоннаж = подходы × повторы × вес по всем строкам', () => {
    const summary = daySummary({ rows: [row(4, 8, 80), row(3, 10, 100)] });
    expect(summary.volume).toBe(5560);
    expect(summary.sets).toBe(7);
    expect(summary.exercises).toBe(2);
  });

  it('точный volume упражнения (targetSets) важнее «первый подход × подходы»', () => {
    // Пирамида 10×60 + 8×80 + 6×100 = 1840, а не 10×60×3 = 1800.
    const pyramid = daySummary({ rows: [{ sets: 3, reps: 10, weight: 60, volume: 1840 }] });
    expect(pyramid.volume).toBe(1840);
    // Первый подход с весом 0 не прячет вес остальных подходов.
    const zeroFirst = daySummary({ rows: [{ sets: 2, reps: 10, weight: 0, volume: 800 }] });
    expect(zeroFirst.volume).toBe(800);
  });

  it('нулевой день — 0 минут, а не «~5 мин»', () => {
    // Пустой день не должен обещать тренировку, которой в плане нет.
    const summary = daySummary({ rows: [] });
    expect(summary.sets).toBe(0);
    expect(summary.minutes).toBe(0);
    expect(summary.minutesFromPlan).toBe(false);
    expect(summary.volume).toBeNull();
    expect(summary.intensity).toBe('');
  });

  it('durationMin из плана важнее оценки по подходам', () => {
    const summary = daySummary({ rows: [row(3, 10, 60)], durationMin: 75 });
    expect(summary.minutes).toBe(75);
    expect(summary.minutesFromPlan).toBe(true);
  });

  it('без durationMin минуты оцениваются по подходам', () => {
    const summary = daySummary({ rows: [row(10, 10, 60)] });
    expect(summary.minutes).toBe(15);
    expect(summary.minutesFromPlan).toBe(false);
  });

  it('подпись интенсивности русская, неизвестная — пустая', () => {
    expect(daySummary({ rows: [], intensity: 'high' }).intensity).toBe('высокая');
    expect(daySummary({ rows: [], intensity: 'very_high' }).intensity).toBe('очень высокая');
    // Неизвестное значение не переводим догадкой: пусто честнее «средней».
    expect(daySummary({ rows: [], intensity: 'extreme' }).intensity).toBe('');
    expect(daySummary({ rows: [] }).intensity).toBe('');
  });
});

describe('estimateMinutes: формула (подходы × 60 + 300) / 60', () => {
  it('10 подходов → 15 минут', () => {
    expect(estimateMinutes(10)).toBe(15);
  });

  it('0 подходов → 0 минут: у пустого дня нет ни входа, ни работы', () => {
    // Раньше формула давала «~5 мин» — обещание работы, которой в плане нет.
    expect(estimateMinutes(0)).toBe(0);
  });

  it('отрицательные и дробные подходы не дают отрицательного времени', () => {
    expect(estimateMinutes(-4)).toBe(0);
    expect(estimateMinutes(4.6)).toBe(10);
  });
});

describe('heatStatusLabel: подписи статусов карты', () => {
  it('шесть статусов дня читаются по-русски', () => {
    expect(heatStatusLabel('done')).toBe('выполнено');
    expect(heatStatusLabel('partial')).toBe('частично');
    expect(heatStatusLabel('missed')).toBe('пропущено');
    expect(heatStatusLabel('planned')).toBe('план');
    expect(heatStatusLabel('today')).toBe('сегодня');
    expect(heatStatusLabel('rest')).toBe('отдых');
  });

  it('неизвестный статус — «отдых», без пустой подписи', () => {
    expect(heatStatusLabel('unknown')).toBe('отдых');
    expect(heatStatusLabel('')).toBe('отдых');
  });
});

describe('readManualDoneDates: ручные отметки календаря', () => {
  it('читает ISO-даты из he_cal_manual в Set', () => {
    localStorage.setItem('he_cal_manual', JSON.stringify(['2026-12-13', '2026-12-14']));
    const dates = readManualDoneDates();

    expect(dates).toBeInstanceOf(Set);
    expect(dates.has('2026-12-13')).toBe(true);
    expect(dates.has('2026-12-14')).toBe(true);
    expect(dates.size).toBe(2);
  });

  it('дубликаты схлопываются', () => {
    localStorage.setItem('he_cal_manual', JSON.stringify(['2026-12-13', '2026-12-13']));
    expect(readManualDoneDates().size).toBe(1);
  });

  it('битый JSON и не-массив — пустой Set, без исключения', () => {
    // Экран не должен падать из-за повреждённого хранилища: день просто
    // останется непомеченным, а не «выполненным».
    localStorage.setItem('he_cal_manual', '{oops');
    expect(readManualDoneDates().size).toBe(0);

    localStorage.setItem('he_cal_manual', JSON.stringify({ date: '2026-12-13' }));
    expect(readManualDoneDates().size).toBe(0);

    localStorage.setItem('he_cal_manual', 'null');
    expect(readManualDoneDates().size).toBe(0);
  });

  it('мусорные элементы отбрасываются: числа, не-даты, невозможные даты', () => {
    localStorage.setItem(
      'he_cal_manual',
      JSON.stringify([123, 'не дата', '2026-02-31', '2026-12-13T10:00:00Z', '2026-12-13']),
    );
    const dates = readManualDoneDates();

    expect(dates.size).toBe(1);
    expect(dates.has('2026-12-13')).toBe(true);
  });

  it('ключа нет — пустой Set', () => {
    expect(readManualDoneDates().size).toBe(0);
  });
});
