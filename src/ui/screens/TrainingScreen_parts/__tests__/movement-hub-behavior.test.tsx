import { describe, expect, it, afterEach, beforeEach, vi } from 'vitest';
import { render, cleanup, fireEvent, act } from '@testing-library/react';
import React from 'react';
import { LiftMasterCard, exerciseMatchesLift, weeklyHeatTrend, heatTrendVerdict } from '../LiftMasterCard';
import { getPlannerApply, subscribePlannerApply, clearPlannerApply, type PlannerApply } from '../planner-bridge';
import fs from 'node:fs';
import path from 'node:path';

const MOVE_CSS = fs.readFileSync(
  path.join(process.cwd(), 'src', 'ui', 'screens', 'TrainingScreen_parts', 'movement-diag-lab.css'),
  'utf-8',
);
function minHeightFromCss(el: Element): number {
  const esc = (c: string) => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  let min = 0;
  for (const c of Array.from(el.classList)) {
    const re = new RegExp('\\.' + esc(c) + '(?![\\w-])[^{]*\\{([^}]*)\\}', 'g');
    let m: RegExpExecArray | null;
    while ((m = re.exec(MOVE_CSS))) {
      const mm = /min-height:\s*([0-9.]+)px/.exec(m[1]);
      if (mm) min = Math.max(min, Number(mm[1]));
    }
  }
  return min;
}
const expect44 = (el: Element | null, label = '') => {
  expect(el, label).toBeTruthy();
  expect(minHeightFromCss(el as Element), `${label}: min-height по CSS-классу`).toBeGreaterThanOrEqual(44);
};

const openAll = () => localStorage.setItem('he_lift_master_collapsed_v1', '{}');
const MASTER_KEY = 'he_lift_master_v1';

beforeEach(() => {
  localStorage.clear();
  openAll();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const click = (el: Element | null) => {
  expect(el, 'элемент для клика').toBeTruthy();
  act(() => {
    fireEvent.click(el as Element);
  });
};

/**
 * Kinovea-CSV с N повторами (низ→верх→низ). Каждый следующий подъём медленнее —
 * так vmax честно падает от первого повтора к последнему.
 */
function buildRepCsv(upDur: number[], opts?: { amp?: number; downDur?: number; fps?: number }): string {
  const amp = opts?.amp ?? 40;
  const downDur = opts?.downDur ?? 0.8;
  const dt = 1 / (opts?.fps ?? 30);
  const rows: string[] = ['time,x,y'];
  let t = 0;
  const push = (y: number, x: number) => {
    rows.push(`${t.toFixed(3)},${x.toFixed(2)},${y.toFixed(2)}`);
    t += dt;
  };
  push(0, 0);
  for (let i = 0; i < upDur.length; i++) {
    const nUp = Math.max(2, Math.round(upDur[i] / dt));
    for (let k = 1; k <= nUp; k++) push((amp * k) / nUp, (3 * k) / nUp);
    const nDown = Math.max(2, Math.round(downDur / dt));
    for (let k = 1; k <= nDown; k++) push(amp * (1 - k / nDown), 3 * (1 - k / nDown));
  }
  return rows.join('\n');
}

describe('LiftMasterCard — поведение (не только смоук)', () => {
  it('applyAll отправляет в план только упражнения ТЕКУЩЕГО движения', () => {
    localStorage.setItem(
      MASTER_KEY,
      JSON.stringify({
        lift: 'bench',
        phase: '',
        issues: [],
        selectedGeom: {
          'bench|technique_geometry|grip': ['Узкий хват'],
          'squat|technique_geometry|stance': ['Низкая стойка', 'Широкая стойка'],
        },
        daysGeom: { 'bench|technique_geometry|grip': [1], 'squat|technique_geometry|stance': [2] },
        selectedDiag: {
          'bench|phase|off_chest': ['Жим с паузой'],
          'squat|phase|bottom': ['Присед с паузой'],
          'chest|upper': ['Жим гантелей на наклонной'],
        },
        daysDiag: { 'squat|phase|bottom': [3] },
      }),
    );

    const seen: PlannerApply[] = [];
    const unsub = subscribePlannerApply((p) => {
      if (p) seen.push(p);
    });
    const { container } = render(<LiftMasterCard sessions={[]} />);
    click(container.querySelector('[data-lift="apply-all"]'));
    unsub();

    // applyAll кладёт оба пакета в he_planner_apply_queue: первый (weakpoints)
    // доставляется сразу в planner-bridge, limiter SRCBBScreen подтянет из очереди.
    const queue = JSON.parse(localStorage.getItem('he_planner_apply_queue') || '[]') as PlannerApply[];
    expect(queue.map((p) => p.kind)).toEqual(expect.arrayContaining(['weakpoints', 'limiter']));
    const limiter = queue.find((p) => p.kind === 'limiter') ?? seen.filter((p) => p.kind === 'limiter').pop();
    const weak = seen.filter((p) => p.kind === 'weakpoints').pop() ?? queue.find((p) => p.kind === 'weakpoints');
    expect(limiter, 'limiter-payload').toBeTruthy();
    expect(weak, 'weakpoints-payload').toBeTruthy();

    const limKeys = Object.keys(limiter!.data.limiterExerciseMap ?? {});
    expect(limKeys).toEqual(['bench|technique_geometry|grip']);
    expect(Object.values(limiter!.data.limiterExerciseMap).flat()).not.toContain('Низкая стойка');

    const diagKeys = Object.keys(weak!.data.diagnosticExerciseMap ?? {});
    expect(diagKeys).toContain('bench|phase|off_chest');
    // Слабая мышца (группа|подгруппа) — безусловная, не привязана к лифту.
    expect(diagKeys).toContain('chest|upper');
    // Чужая фаза приседа в жимовой план не едет.
    expect(diagKeys).not.toContain('squat|phase|bottom');
    expect(weak!.data.diagnosticDayMap).not.toHaveProperty('squat|phase|bottom');

    // Счётчик в футере показывает только текущее движение (1 геометрия + 2 диагностики:
    // фаза жима и слабая мышца груди — они не привязаны к лифту).
    expect(container.textContent).toContain('всего 3');
    expect(container.textContent).toContain('Учтено 3 из 6');
  });

  it('red-flag блокирует вставку: баннер виден, кнопка disabled, payload не пишется', () => {
    clearPlannerApply();
    const { container } = render(<LiftMasterCard sessions={[]} />);
    expect(container.querySelector('[data-lift="red-block-banner"]')).toBeNull();

    const flags = container.querySelectorAll('[data-lift="red-flag"]');
    expect(flags.length).toBeGreaterThan(0);
    click(flags[0]);

    const banner = container.querySelector('[data-lift="red-block-banner"]');
    expect(banner, 'баннер red-flag').toBeTruthy();
    expect(banner!.textContent).toContain('Вставка заблокирована');

    const apply = container.querySelector('[data-lift="apply-all"]') as HTMLButtonElement;
    expect(apply.disabled).toBe(true);

    click(apply);
    expect(getPlannerApply()).toBeNull();
  });

  it('Kinovea CSV: разбор сохраняет результат и рисует траекторию', () => {
    const { container } = render(<LiftMasterCard sessions={[]} />);
    const area = container.querySelector('[data-lift="kinovea-text"]') as HTMLTextAreaElement;
    expect(area).toBeTruthy();
    act(() => {
      fireEvent.change(area, {
        target: { value: 'time,x,y\n0,100,50\n0.05,102,70\n0.1,101,95\n0.15,98,120\n0.2,97,140' },
      });
    });
    click(container.querySelector('[data-lift="parse-kinovea"]'));

    // Точки с временем → не одна линия, а heatmap по скорости.
    expect(container.querySelector('[data-lift="bar-heat"]'), 'heatmap скорости').toBeTruthy();
    expect(container.querySelectorAll('[data-lift="bar-heat"] line').length).toBeGreaterThan(1);
    expect(container.textContent).toContain('Наклон штанги из Kinovea');
  });

  it('Kinovea: overlay повторов = первый vs последний, честная потеря скорости', () => {
    const { container } = render(<LiftMasterCard sessions={[]} />);
    const area = container.querySelector('[data-lift="kinovea-text"]') as HTMLTextAreaElement;
    act(() => {
      fireEvent.change(area, { target: { value: buildRepCsv([0.8, 0.9, 1.0]) } });
    });
    click(container.querySelector('[data-lift="parse-kinovea"]'));

    const overlay = container.querySelector('[data-lift="rep-overlay"]');
    expect(overlay, 'карточка overlay повторов').toBeTruthy();
    const text = overlay!.textContent || '';
    expect(text).toContain('Повторы: 3');
    expect(text).toContain('первый повтор');
    expect(text).toContain('последний повтор');
    expect(text).toMatch(/заметная потеря скорости|критическая потеря скорости|скорость держится/);
    // overlay двух повторов = 2 полилинии; основная серия теперь heatmap (line).
    expect(container.querySelectorAll('polyline').length).toBeGreaterThanOrEqual(2);
    expect(container.querySelector('[data-lift="bar-heat"]')).toBeTruthy();
  });

  it('Kinovea: один повтор — overlay не выдумывается, а честно поясняется', () => {
    const { container } = render(<LiftMasterCard sessions={[]} />);
    const area = container.querySelector('[data-lift="kinovea-text"]') as HTMLTextAreaElement;
    act(() => {
      fireEvent.change(area, { target: { value: buildRepCsv([0.8]) } });
    });
    click(container.querySelector('[data-lift="parse-kinovea"]'));

    expect(container.querySelector('[data-lift="rep-overlay"]')).toBeNull();
    const hint = container.querySelector('[data-lift="rep-overlay-none"]');
    expect(hint, 'пояснение про один повтор').toBeTruthy();
    expect(hint!.textContent).toContain('один повтор');
  });

  it('фаза срыва запоминается по каждому движению при переключении', () => {
    const { container } = render(<LiftMasterCard sessions={[]} />);
    const benchPhase = container.querySelector('[data-lift="phase-option"][data-phase="off_chest"]');
    click(benchPhase);
    expect(
      container.querySelector('[data-lift="phase-option"][data-phase="off_chest"]')!.getAttribute('aria-pressed'),
    ).toBe('true');

    // Переключились на присед — фаза жима не должна «протечь».
    click(container.querySelector('[data-lift-nav="squat"]'));
    expect(container.querySelector('[data-lift="phase-option"][data-phase="off_chest"]')).toBeNull();
    click(container.querySelector('[data-lift="phase-option"][data-phase="bottom"]'));
    expect(
      container.querySelector('[data-lift="phase-option"][data-phase="bottom"]')!.getAttribute('aria-pressed'),
    ).toBe('true');

    // Вернулись в жим — выбор восстановлен.
    click(container.querySelector('[data-lift-nav="bench"]'));
    expect(
      container.querySelector('[data-lift="phase-option"][data-phase="off_chest"]')!.getAttribute('aria-pressed'),
    ).toBe('true');
  });

  it('навигация не только скроллит, но и раскрывает свёрнутый блок', () => {
    localStorage.setItem('he_lift_master_collapsed_v1', JSON.stringify({ secAnthro: true, sec6: true }));
    const { container } = render(<LiftMasterCard sessions={[]} />);
    expect(container.querySelector('[data-lift="vbt-metric"]')).toBeNull();
    const navVbt = Array.from(container.querySelectorAll('[data-lift="nav-jump"]')).find((b) =>
      (b.textContent || '').startsWith('7 '),
    );
    click(navVbt ?? null);
    expect(container.querySelector('[data-lift="vbt-metric"]'), 'тело VBT раскрыто').toBeTruthy();
  });

  it('пересчёт пиковой в среднюю не делается молча: есть подпись, чем пересчитано', () => {
    localStorage.setItem('he_lift_master_collapsed_v1', JSON.stringify({ secAnthro: true, sec6: true }));
    const { container } = render(<LiftMasterCard sessions={[]} />);
    const navVbt = Array.from(container.querySelectorAll('[data-lift="nav-jump"]')).find((b) =>
      (b.textContent || '').startsWith('7 '),
    );
    click(navVbt ?? null);
    const metricBtn = (label: string) =>
      Array.from(container.querySelectorAll('[data-lift="vbt-metric"]')).find((b) =>
        (b.textContent || '').startsWith(label),
      ) ?? null;
    // Средняя введена напрямую — пересчёта нет, подписи тоже.
    expect(container.querySelector('[data-lift="vbt-metric-note"]')).toBeNull();
    click(metricBtn('Пиковая'));
    const note = container.querySelector('[data-lift="vbt-metric-note"]')!;
    expect(note, 'подпись пересчёта').toBeTruthy();
    // Оценка названа оценкой — вместе с тем, на что она влияет.
    expect(note.textContent).toContain('×0.9');
    expect(note.textContent).toContain('оценк');
    expect(note.textContent).toContain('e1RM');
    click(metricBtn('Средняя'));
    expect(container.querySelector('[data-lift="vbt-metric-note"]')).toBeNull();
  });

  it('метрика скорости и VL-порог — настройки, а не ввод сессии: переживают перезагрузку', () => {
    localStorage.setItem('he_lift_master_collapsed_v1', '{}');
    const metricBtn = (c: HTMLElement, label: string) =>
      Array.from(c.querySelectorAll('[data-lift="vbt-metric"]')).find((b) => (b.textContent || '').startsWith(label)) ??
      null;
    const first = render(<LiftMasterCard sessions={[]} />);
    click(metricBtn(first.container, 'Пиковая'));
    act(() => {
      fireEvent.change(first.container.querySelector('[data-lift="vbt-threshold"]')!, { target: { value: '25' } });
    });
    first.unmount();
    const second = render(<LiftMasterCard sessions={[]} />);
    // Метрика — та же: сброс «Пиковая → Средняя» молча менял бы шкалу зоны MVT и e1RM.
    expect(metricBtn(second.container, 'Пиковая')!.getAttribute('aria-pressed')).toBe('true');
    // Порог — тоже настройка: вердикт по нему, и сброс к 20 % переписывал бы вывод.
    expect((second.container.querySelector('[data-lift="vbt-threshold"]') as HTMLInputElement).value).toBe('25');
  });

  it('подсказка из дневника работает для НЕ-жимовых движений (регрессия B3)', () => {
    const sessions = [
      {
        sessionId: 's1',
        date: '2026-08-10',
        exercises: [
          {
            exerciseId: 'squat_1',
            exerciseName: 'Приседания со штангой',
            sets: [
              { weightKg: 140, reps: 2, rpe: 9, rir: 1 },
              { weightKg: 140, reps: 2, rpe: 9.5, rir: 0.5 },
            ],
          },
        ],
      },
    ] as any;
    const { container } = render(<LiftMasterCard sessions={sessions} />);
    click(container.querySelector('[data-lift-nav="squat"]'));
    const text = container.textContent || '';
    expect(text).toContain('Дневник: 2 из 2');
    expect(text).toContain('Низ (выход из ямы)');
    // Сумо-вариант не должен учитываться как классический присед/тяга.
    click(container.querySelector('[data-lift-nav="sumo"]'));
    expect(container.textContent || '').not.toContain('Дневник: 2 из 2');
  });

  it('демо-разбор видео НЕ записывается в VBT, реальный замер из Видео-хаба PRO — записывается', () => {
    const { container } = render(<LiftMasterCard sessions={[]} />);
    expect(container.querySelector('[data-video-hub-link="pl"]')).toBeTruthy();

    // Демо/неизмеренный результат из шины: пояснение появляется, VBT пуст.
    act(() => {
      window.dispatchEvent(
        new CustomEvent('he-video-hub-result', {
          detail: { ts: Date.now(), sport: 'pl', lift: 'bench', measured: false, barVelocity: 0.48 },
        }),
      );
    });
    expect(container.querySelector('[data-lift="video-not-measured"]'), 'пояснение про оценку').toBeTruthy();
    let saved = JSON.parse(localStorage.getItem(MASTER_KEY) || '{}');
    expect(saved.vbtLast).toBe('');
    expect(saved.vbtBest).toBe('');

    // Измеренный результат из Видео-хаба PRO — пишется в VBT, пояснение убирается.
    act(() => {
      window.dispatchEvent(
        new CustomEvent('he-video-hub-result', {
          detail: { ts: Date.now(), sport: 'pl', lift: 'bench', measured: true, barVelocity: 0.72 },
        }),
      );
    });
    saved = JSON.parse(localStorage.getItem(MASTER_KEY) || '{}');
    expect(saved.vbtLast).toBe('0.72');
    expect(saved.vbtBest).toBe('0.72');
    expect(container.querySelector('[data-lift="video-not-measured"]')).toBeNull();
  });

  it('LVP сбрасывается при смене движения (не тащим калибровку чужого лифта)', () => {
    const { container } = render(<LiftMasterCard sessions={[]} />);
    const pct = container.querySelectorAll('input[type="number"]');
    // вводим точку LVP через кнопку «+ точка» после заполнения полей
    const labels = Array.from(container.querySelectorAll('label')) as HTMLLabelElement[];
    const pctLabel = labels.find((l) => l.textContent?.includes('%1RM'));
    const velLabel = labels.find((l) => l.textContent?.includes('Скорость:'));
    expect(pctLabel && velLabel).toBeTruthy();
    const pctInput = pctLabel!.querySelector('input')!;
    const velInput = velLabel!.querySelector('input')!;
    act(() => {
      fireEvent.change(pctInput, { target: { value: '80' } });
    });
    act(() => {
      fireEvent.change(velInput, { target: { value: '0.6' } });
    });
    click(container.querySelector('[data-lift="lvp-add"]'));
    expect(container.textContent).toContain('Точки: 1');

    click(container.querySelector('[data-lift-nav="squat"]'));
    expect(container.textContent).not.toContain('Точки: 1');
    expect(pct).toBeTruthy();
  });

  it('склейка повторов: два одиночных файла дают overlay «первый vs последний»', () => {
    const { container } = render(<LiftMasterCard sessions={[]} />);
    const area = container.querySelector('[data-lift="kinovea-text"]') as HTMLTextAreaElement;
    const addToSeries = () => click(container.querySelector('[data-lift="rep-series-add"]'));

    // Файл №1 — один повтор: серия из 1, overlay ещё не строится.
    act(() => {
      fireEvent.change(area, { target: { value: buildRepCsv([0.8]) } });
    });
    addToSeries();
    expect(container.querySelector('[data-lift="rep-series"]'), 'блок серии').toBeTruthy();
    expect(container.querySelectorAll('[data-lift="rep-series-item"]').length).toBe(1);
    expect(container.querySelector('[data-lift="rep-overlay"]')).toBeNull();
    expect(container.textContent).toContain('Серия повторов: 1');

    // Файл №2 — ещё один повтор: серия из 2 → overlay появляется.
    act(() => {
      fireEvent.change(area, { target: { value: buildRepCsv([1.0]) } });
    });
    addToSeries();
    expect(container.querySelectorAll('[data-lift="rep-series-item"]').length).toBe(2);
    const overlay = container.querySelector('[data-lift="rep-overlay"]');
    expect(overlay, 'overlay из склеенной серии').toBeTruthy();
    expect(overlay!.textContent).toContain('Повторы: 2');
    // Перенумерация: чипы идут П1, П2.
    const chips = Array.from(container.querySelectorAll('[data-lift="rep-series-item"]')).map(
      (c) => c.textContent || '',
    );
    expect(chips[0].startsWith('П1')).toBe(true);
    expect(chips[1].startsWith('П2')).toBe(true);
  });

  it('склейка повторов: удаление одного и очистка серии убирают overlay', () => {
    const { container } = render(<LiftMasterCard sessions={[]} />);
    const area = container.querySelector('[data-lift="kinovea-text"]') as HTMLTextAreaElement;
    act(() => {
      fireEvent.change(area, { target: { value: buildRepCsv([0.8]) } });
    });
    click(container.querySelector('[data-lift="rep-series-add"]'));
    act(() => {
      fireEvent.change(area, { target: { value: buildRepCsv([1.0]) } });
    });
    click(container.querySelector('[data-lift="rep-series-add"]'));
    expect(container.querySelector('[data-lift="rep-overlay"]')).toBeTruthy();

    // Удалили повтор №1 → остался один, overlay честно пропадает.
    click(container.querySelector('[aria-label="Удалить повтор 1"]'));
    expect(container.querySelectorAll('[data-lift="rep-series-item"]').length).toBe(1);
    expect(container.querySelector('[data-lift="rep-overlay"]')).toBeNull();

    click(container.querySelector('[data-lift="rep-series-clear"]'));
    expect(container.querySelector('[data-lift="rep-series"]')).toBeNull();
  });

  it('склейка повторов: файл без полного повтора не попадает в серию', () => {
    const { container } = render(<LiftMasterCard sessions={[]} />);
    const area = container.querySelector('[data-lift="kinovea-text"]') as HTMLTextAreaElement;
    // Монотонный подъём без спуска — повтора нет.
    act(() => {
      fireEvent.change(area, { target: { value: 'time,x,y\n0,0,0\n0.1,1,10\n0.2,2,20\n0.3,3,30' } });
    });
    click(container.querySelector('[data-lift="rep-series-add"]'));
    expect(container.querySelector('[data-lift="rep-series"]')).toBeNull();
    expect(container.textContent).toContain('не нашёл полный повтор');
  });

  it('качество съёмки: бейдж честно меняется по метаданным и персистится', () => {
    const { container } = render(<LiftMasterCard sessions={[]} />);
    const badge = () => container.querySelector('[data-lift="capture-quality"]')!.textContent || '';
    // Без метаданных — unknown.
    expect(badge()).toContain('Нет метаданных');

    click(container.querySelector('[data-lift="capture-side-front"]'));
    expect(badge()).toContain('Вид спереди');

    // Сбоку + высота 3 м → камера высоко.
    click(container.querySelector('[data-lift="capture-side-left"]'));
    const height = container.querySelector('[data-lift="capture-height"]') as HTMLInputElement;
    act(() => {
      fireEvent.change(height, { target: { value: '3' } });
    });
    expect(badge()).toContain('Камера высоко');

    // Допустимая геометрия → ok.
    act(() => {
      fireEvent.change(height, { target: { value: '1.2' } });
    });
    const dist = container.querySelector('[data-lift="capture-dist"]') as HTMLInputElement;
    act(() => {
      fireEvent.change(dist, { target: { value: '3' } });
    });
    expect(badge()).toContain('в допуске');

    const saved = JSON.parse(localStorage.getItem(MASTER_KEY) || '{}');
    expect(saved.capture).toEqual({ heightM: '1.2', distM: '3', side: 'left', device: '' });
  });

  it('экспорт траектории (SVG) доступен рядом с HTML/CSV/поделиться', () => {
    const { container } = render(<LiftMasterCard sessions={[]} />);
    const svgBtn = container.querySelector('[data-lift="export-svg"]') as HTMLButtonElement;
    expect(svgBtn, 'кнопка SVG').toBeTruthy();
    expect(svgBtn.getAttribute('aria-label')).toContain('SVG');
    expect(svgBtn.disabled).toBe(false);
  });

  it('быстрый старт виден, пока ничего не заполнено, и скрывается навсегда', () => {
    const { container, unmount } = render(<LiftMasterCard sessions={[]} />);
    const quick = container.querySelector('[data-lift="quick-start"]');
    expect(quick, 'панель быстрого старта').toBeTruthy();
    expect(quick!.textContent).toContain('3 шага');
    expect(container.querySelectorAll('[data-lift="quick-start"] button').length).toBeGreaterThanOrEqual(3);

    click(container.querySelector('[data-lift="quick-start-hide"]'));
    expect(container.querySelector('[data-lift="quick-start"]')).toBeNull();
    expect(localStorage.getItem('he_lift_master_onboard_v1')).toBe('1');

    // Повторный заход — панель больше не мозолит глаза.
    unmount();
    const second = render(<LiftMasterCard sessions={[]} />);
    expect(second.container.querySelector('[data-lift="quick-start"]')).toBeNull();
  });

  it('быстрый старт не показывается, если данные уже есть (фаза / VBT / видео)', () => {
    localStorage.setItem(MASTER_KEY, JSON.stringify({ lift: 'bench', phase: 'off_chest' }));
    const { container } = render(<LiftMasterCard sessions={[]} />);
    expect(container.querySelector('[data-lift="quick-start"]')).toBeNull();
  });

  it('шаг «VBT» из быстрого старта раскрывает блок и показывает поле замера', () => {
    localStorage.setItem('he_lift_master_collapsed_v1', JSON.stringify({ sec6: true }));
    const { container } = render(<LiftMasterCard sessions={[]} />);
    expect(container.querySelector('[data-lift="vbt-metric"]')).toBeNull();
    click(container.querySelector('[data-lift="quick-start-2"]'));
    expect(container.querySelector('[data-lift="vbt-metric"]'), 'VBT раскрыт шагом').toBeTruthy();
  });

  it('серия повторов запоминается и даёт сравнение с прошлой сессией', () => {
    const { container, unmount } = render(<LiftMasterCard sessions={[]} />);
    const area = container.querySelector('[data-lift="kinovea-text"]') as HTMLTextAreaElement;
    act(() => {
      fireEvent.change(area, { target: { value: buildRepCsv([0.8, 0.9]) } });
    });
    click(container.querySelector('[data-lift="parse-kinovea"]'));

    expect(container.querySelector('[data-lift="session-compare"]'), 'до сохранения сравнения нет').toBeNull();
    click(container.querySelector('[data-lift="series-save"]'));

    const saved = JSON.parse(localStorage.getItem(MASTER_KEY) || '{}');
    expect(saved.series?.bench).toBeTruthy();
    const store = saved.series.bench;
    expect(store.reps.length).toBe(2);
    expect(store.reps[0].points.length).toBeLessThanOrEqual(24);
    expect(typeof store.savedAt).toBe('number');

    const cmp = container.querySelector('[data-lift="session-compare"]');
    expect(cmp, 'блок сравнения сессий').toBeTruthy();
    expect(cmp!.textContent).toContain('Прошлая сессия');

    // Наложение прошлой и текущей траектории.
    click(container.querySelector('[data-lift="session-overlay-toggle"]'));
    expect(container.querySelector('[data-lift="session-overlay"]')).toBeTruthy();

    // «Забыть прошлую» удаляет серию из персиста.
    click(container.querySelector('[data-lift="series-forget"]'));
    expect(container.querySelector('[data-lift="session-compare"]')).toBeNull();
    const after = JSON.parse(localStorage.getItem(MASTER_KEY) || '{}');
    expect(after.series?.bench).toBeUndefined();
    unmount();
  });

  it('сравнение сессий переживает перезаход (серия в MasterState)', () => {
    const snapshot = {
      savedAt: Date.now() - 86_400_000,
      reps: [
        {
          index: 1,
          vmax: 0.6,
          xLoop: 2,
          amplitude: 40,
          points: [
            [0, 0],
            [0, 20],
            [0.5, 40],
            [6, 20],
            [0, 0],
          ],
        },
      ],
    };
    localStorage.setItem(MASTER_KEY, JSON.stringify({ lift: 'bench', series: { bench: snapshot } }));
    const { container } = render(<LiftMasterCard sessions={[]} />);
    const cmp = container.querySelector('[data-lift="session-compare"]');
    expect(cmp, 'прошлая сессия восстановлена').toBeTruthy();
    expect(cmp!.textContent).toContain('1 повт.');
  });

  it('сессии под разными углами: ΔxLoop назван разницей ракурсов, а не техники', () => {
    const csv = ['time,x,y'];
    for (let i = 0; i < 20; i++) csv.push(`${(i * 0.05).toFixed(2)},${100 + i * 1.5},${50 + i * 4}`);
    const snapshot = {
      savedAt: Date.now() - 86_400_000,
      reps: [
        {
          index: 1,
          vmax: 0.6,
          xLoop: 2,
          amplitude: 40,
          points: [
            [0, 0],
            [0, 20],
            [0.5, 40],
            [6, 20],
            [0, 0],
          ],
          // Прошлая сессия снята почти в плоскости движения, текущая — под 25°.
          cosPhi: 0.99,
          angleDeg: 8,
        },
      ],
    };
    localStorage.setItem(
      MASTER_KEY,
      JSON.stringify({
        lift: 'bench',
        series: { bench: snapshot },
        refAngle: {
          bench: {
            azimuthDeg: 25,
            ratio: 0.906,
            cosPhi: 0.906,
            axis: 'across',
            lengthCm: 120,
            atSec: null,
            spanPx: 300,
          },
        },
      }),
    );
    const { container } = render(<LiftMasterCard sessions={[]} />);
    act(() => {
      fireEvent.change(container.querySelector('[data-lift="kinovea-text"]')!, { target: { value: csv.join('\n') } });
    });
    click(container.querySelector('[data-lift="parse-kinovea"]'));

    const warn = container.querySelector('[data-lift="angle-mismatch"]')!;
    expect(warn).toBeTruthy();
    expect(warn.textContent).toContain('разными углами');
    expect(warn.textContent).toContain('8° и 25°');
    expect(warn.textContent).toContain('разница ракурсов, а не техники');
    // Скорость от поворота камеры не страдает — это сказано, чтобы не бросали сравнение целиком.
    expect(warn.textContent).toContain('vmax сравнивать можно');
    expect(warn.textContent).toContain('С поправкой на ракурс');
  });

  it('одинаковые углы — предупреждения нет', () => {
    const csv = ['time,x,y'];
    for (let i = 0; i < 20; i++) csv.push(`${(i * 0.05).toFixed(2)},${100 + i * 1.5},${50 + i * 4}`);
    const snapshot = {
      savedAt: Date.now() - 86_400_000,
      reps: [
        {
          index: 1,
          vmax: 0.6,
          xLoop: 2,
          amplitude: 40,
          points: [
            [0, 0],
            [0, 20],
            [0.5, 40],
            [6, 20],
            [0, 0],
          ],
          cosPhi: 0.906,
          angleDeg: 25,
        },
      ],
    };
    localStorage.setItem(
      MASTER_KEY,
      JSON.stringify({
        lift: 'bench',
        series: { bench: snapshot },
        refAngle: {
          bench: {
            azimuthDeg: 25,
            ratio: 0.906,
            cosPhi: 0.906,
            axis: 'across',
            lengthCm: 120,
            atSec: null,
            spanPx: 300,
          },
        },
      }),
    );
    const { container } = render(<LiftMasterCard sessions={[]} />);
    act(() => {
      fireEvent.change(container.querySelector('[data-lift="kinovea-text"]')!, { target: { value: csv.join('\n') } });
    });
    click(container.querySelector('[data-lift="parse-kinovea"]'));

    expect(container.querySelector('[data-lift="session-compare"]')).toBeTruthy();
    expect(container.querySelector('[data-lift="angle-mismatch"]')).toBeNull();
  });

  it('битый персист серии не ломает хаб (мусор отбрасывается)', () => {
    localStorage.setItem(
      MASTER_KEY,
      JSON.stringify({
        lift: 'bench',
        series: { bench: { savedAt: 'oops', reps: [{ vmax: 'x' }, null] }, squat: { savedAt: 1, reps: [] } },
      }),
    );
    const { container } = render(<LiftMasterCard sessions={[]} />);
    expect(container.querySelector('[data-lift="session-compare"]')).toBeNull();
    expect(container.querySelector('[data-lift="quick-start"]') || container.textContent).toBeTruthy();
  });

  it('экспорт PNG и видео-оверлея присутствуют и честно отключены без canvas', () => {
    const { container } = render(<LiftMasterCard sessions={[]} />);
    expect(container.querySelector('[data-lift="export-overlay-png"]')).toBeTruthy();
    expect(container.querySelector('[data-lift="export-overlay-video"]')).toBeTruthy();
    expect(container.querySelector('[data-lift="video-overlay-file"]'), 'видео подхода с траекторией').toBeTruthy();
  });

  it('heat-сводка под графиком: цифры, а не только цвет', () => {
    const { container } = render(<LiftMasterCard sessions={[]} />);
    const area = container.querySelector('[data-lift="kinovea-text"]') as HTMLTextAreaElement;
    act(() => {
      fireEvent.change(area, { target: { value: buildRepCsv([0.8]) } });
    });
    click(container.querySelector('[data-lift="parse-kinovea"]'));

    const summary = container.querySelector('[data-lift="heat-summary"]');
    expect(summary, 'heat-сводка').toBeTruthy();
    const text = summary!.textContent || '';
    expect(text).toContain('медленных отрезков');
    expect(text).toMatch(/\d+%/);
    expect(text).toContain('минимум скорости на');
  });

  it('поиск по блокам находит и раскрывает нужную секцию', () => {
    // всё свёрнуто — «8 Видео» пуст и по ленте его не найти
    localStorage.setItem('he_lift_master_collapsed_v1', JSON.stringify({ secVideo: true }));
    const { container } = render(<LiftMasterCard sessions={[]} />);
    expect(container.querySelector('[data-lift="kinovea-text"]')).toBeNull();

    const input = container.querySelector('[data-lift="hub-search"]') as HTMLInputElement;
    expect(input).toBeTruthy();
    act(() => {
      fireEvent.change(input, { target: { value: 'видео' } });
    });

    const hits = Array.from(container.querySelectorAll('[data-lift="hub-search-hit"]'));
    expect(hits.length, 'результаты поиска').toBeGreaterThan(0);
    const videoHit = hits.find((h) => (h.textContent || '').includes('8 Видео'));
    expect(videoHit, 'блок «Видео» в результатах').toBeTruthy();
    click(videoHit!);
    expect(container.querySelector('[data-lift="kinovea-text"]'), 'секция раскрыта поиском').toBeTruthy();
    expect((input as HTMLInputElement).value, 'запрос очищен после перехода').toBe('');
  });

  it('поиск не выдумывает результаты и понимает синонимы', () => {
    const { container } = render(<LiftMasterCard sessions={[]} />);
    const input = container.querySelector('[data-lift="hub-search"]') as HTMLInputElement;
    act(() => {
      fireEvent.change(input, { target: { value: 'kinovea' } });
    });
    const hit = container.querySelector('[data-lift="hub-search-hit"]');
    expect(hit!.textContent).toContain('Видео');

    act(() => {
      fireEvent.change(input, { target: { value: 'zzzz' } });
    });
    expect(container.querySelector('[data-lift="hub-search-hit"]')).toBeNull();
    expect(container.textContent).toContain('Ничего не нашлось');
  });

  it('поиск находит калибровку кадра и подстановку веса по синонимам', () => {
    const { container } = render(<LiftMasterCard sessions={[]} />);
    const input = container.querySelector('[data-lift="hub-search"]') as HTMLInputElement;

    act(() => {
      fireEvent.change(input, { target: { value: 'калибровка кадра' } });
    });
    expect(container.querySelector('[data-lift="hub-search-hit"]')!.textContent).toContain('Видео');

    act(() => {
      fireEvent.change(input, { target: { value: 'пиксель' } });
    });
    expect(container.querySelector('[data-lift="hub-search-hit"]')!.textContent).toContain('Видео');

    act(() => {
      fireEvent.change(input, { target: { value: 'подстановка' } });
    });
    expect(container.querySelector('[data-lift="hub-search-hit"]')!.textContent).toContain('VBT');
  });

  it('подходы: «Новый подход» и сравнение «подход vs подход»', () => {
    const { container } = render(<LiftMasterCard sessions={[]} />);
    const area = container.querySelector('[data-lift="kinovea-text"]') as HTMLTextAreaElement;
    const add = () => click(container.querySelector('[data-lift="rep-series-add"]'));

    act(() => {
      fireEvent.change(area, { target: { value: buildRepCsv([0.8]) } });
    });
    add();
    click(container.querySelector('[data-lift="rep-set-next"]'));
    expect(container.textContent).toContain('подход 2');

    act(() => {
      fireEvent.change(area, { target: { value: buildRepCsv([1.2]) } });
    });
    add();

    expect(container.querySelectorAll('[data-lift="rep-series-item"]').length).toBe(2);
    const series = container.querySelector('[data-lift="rep-series"]')!.textContent || '';
    expect(series).toContain('Подход 1 · 1 повт.');
    expect(series).toContain('Подход 2 · 1 повт.');

    const cmp = container.querySelector('[data-lift="set-compare"]');
    expect(cmp, 'сравнение подходов').toBeTruthy();
    expect(cmp!.textContent).toContain('Подходы 2');
    expect(cmp!.textContent).toMatch(/растёт|падает|держится/);
  });

  it('лимит серии 12 повторов соблюдается и честно сообщается', () => {
    const { container } = render(<LiftMasterCard sessions={[]} />);
    const area = container.querySelector('[data-lift="kinovea-text"]') as HTMLTextAreaElement;
    act(() => {
      fireEvent.change(area, { target: { value: buildRepCsv([0.8, 0.9, 1.0]) } });
    });
    for (let i = 0; i < 5; i++) click(container.querySelector('[data-lift="rep-series-add"]'));

    expect(container.querySelectorAll('[data-lift="rep-series-item"]').length).toBe(12);
    expect(container.querySelector('[data-lift="kinovea-msg"]')!.textContent).toContain('лимит');
    expect(container.textContent).toContain('Серия повторов: 12/12');
  });

  it('серия переносится как эталон на другое движение', () => {
    const { container } = render(<LiftMasterCard sessions={[]} />);
    const area = container.querySelector('[data-lift="kinovea-text"]') as HTMLTextAreaElement;
    act(() => {
      fireEvent.change(area, { target: { value: buildRepCsv([0.8, 0.9]) } });
    });
    click(container.querySelector('[data-lift="rep-series-add"]'));

    click(container.querySelector('[data-lift="series-copy-squat"]'));
    const saved = JSON.parse(localStorage.getItem(MASTER_KEY) || '{}');
    expect(saved.series?.squat?.reps?.length).toBe(2);

    click(container.querySelector('[data-lift-nav="squat"]'));
    const cmp = container.querySelector('[data-lift="session-compare"]');
    expect(cmp, 'эталон виден в приседе').toBeTruthy();
    expect(cmp!.textContent).toContain('2 повт.');
  });

  it('вес в сохранённой серии пишется и предупреждает о разнице', () => {
    localStorage.setItem(
      MASTER_KEY,
      JSON.stringify({
        lift: 'bench',
        vbtWeight: '100',
        series: {
          bench: {
            savedAt: Date.now() - 86_400_000,
            weightKg: 110,
            reps: [
              {
                index: 1,
                vmax: 0.6,
                xLoop: 2,
                amplitude: 40,
                points: [
                  [0, 0],
                  [0, 40],
                ],
              },
            ],
          },
        },
      }),
    );
    const { container } = render(<LiftMasterCard sessions={[]} />);
    const warn = container.querySelector('[data-lift="weight-mismatch"]');
    expect(warn, 'предупреждение о разнице веса').toBeTruthy();
    expect(warn!.textContent).toContain('110');
    expect(warn!.textContent).toContain('100');

    // При том же весе предупреждения нет и вес попадает в персист.
    act(() => {
      fireEvent.change(container.querySelector('[data-lift="kinovea-text"]')!, {
        target: { value: buildRepCsv([0.8]) },
      });
    });
    click(container.querySelector('[data-lift="rep-series-add"]'));
    expect(container.querySelector('[data-lift="weight-mismatch"]')).toBeTruthy();
    click(container.querySelector('[data-lift="series-save"]'));
    const saved = JSON.parse(localStorage.getItem(MASTER_KEY) || '{}');
    expect(saved.series.bench.weightKg).toBe(100);
  });

  it('масштаб CSV «см на единицу» реально меняет метрики', () => {
    const { container } = render(<LiftMasterCard sessions={[]} />);
    const area = container.querySelector('[data-lift="kinovea-text"]') as HTMLTextAreaElement;
    act(() => {
      fireEvent.change(area, { target: { value: buildRepCsv([0.8]) } });
    });
    click(container.querySelector('[data-lift="parse-kinovea"]'));
    const xLoop1 = Number(
      /xLoop ([\d.]+) см/.exec(container.querySelector('[data-lift="kinovea-msg"]')!.textContent || '')![1],
    );

    const scale = container.querySelector('[data-lift="kinovea-scale"]') as HTMLInputElement;
    act(() => {
      fireEvent.change(scale, { target: { value: '2' } });
    });
    click(container.querySelector('[data-lift="parse-kinovea"]'));
    const xLoop2 = Number(
      /xLoop ([\d.]+) см/.exec(container.querySelector('[data-lift="kinovea-msg"]')!.textContent || '')![1],
    );
    expect(xLoop2).toBeCloseTo(xLoop1 * 2, 0);
  });

  it('калибровка кадра: статус, персист и удаление', () => {
    const calib = { videoX: 320, videoY: 240, trackX: 0, trackY: 0, pxPerCm: 12.5 };
    localStorage.setItem(MASTER_KEY, JSON.stringify({ lift: 'bench', videoCalib: { bench: calib } }));
    const { container } = render(<LiftMasterCard sessions={[]} />);

    const state = container.querySelector('[data-lift="video-calib-state"]')!;
    expect(state.textContent).toContain('откалибровано');
    expect(state.textContent).toContain('12.5');

    click(container.querySelector('[data-lift="video-calib-clear"]'));
    const saved = JSON.parse(localStorage.getItem(MASTER_KEY) || '{}');
    expect(saved.videoCalib?.bench).toBeUndefined();
    expect(container.querySelector('[data-lift="video-calib-state"]')!.textContent).toContain('не откалибровано');
  });

  it('битая калибровка из персиста не применяется', () => {
    localStorage.setItem(
      MASTER_KEY,
      JSON.stringify({
        lift: 'bench',
        videoCalib: {
          bench: { videoX: 'x', videoY: 1, trackX: 0, trackY: 0, pxPerCm: 12 },
          squat: { videoX: 1, videoY: 2, trackX: 0, trackY: 0, pxPerCm: 0 },
        },
      }),
    );
    const { container } = render(<LiftMasterCard sessions={[]} />);
    expect(container.querySelector('[data-lift="video-calib-state"]')!.textContent).toContain('не откалибровано');
  });

  it('калибровка кадра честно требует точек трека', () => {
    const { container } = render(<LiftMasterCard sessions={[]} />);
    const block = container.querySelector('[data-lift="video-calib"]')!;
    expect(block.textContent).toContain('сначала разберите CSV');
    expect(container.querySelector('[data-lift="video-calib-file"]')).toBeTruthy();
    expect(container.querySelector('[data-lift="video-calib-frame"]')).toBeNull();
  });

  it('калибровка: доля точек в кадре считается по сохранённому размеру кадра', () => {
    // Кадр после перезагрузки в памяти отсутствует — проверка идёт по frameW/frameH.
    localStorage.setItem(
      MASTER_KEY,
      JSON.stringify({
        lift: 'bench',
        videoCalib: {
          bench: { videoX: 100, videoY: 300, trackX: 0, trackY: 0, pxPerCm: 10, frameW: 1280, frameH: 720 },
        },
      }),
    );
    const { container } = render(<LiftMasterCard sessions={[]} />);
    act(() => {
      fireEvent.change(container.querySelector('[data-lift="kinovea-text"]')!, {
        target: { value: 'time,x,y\n0,0,0\n0.1,0,10\n0.2,0,20' },
      });
    });
    act(() => {
      fireEvent.click(container.querySelector('[data-lift="parse-kinovea"]')!);
    });
    const fit = container.querySelector('[data-lift="video-calib-fit"]');
    expect(fit).toBeTruthy();
    expect(fit!.textContent).toContain('100%');
  });

  it('вес из дневника: берёт последний сет этого движения, а не любой', () => {
    const sessions = [
      {
        sessionId: 's1',
        date: '2026-08-10',
        exercises: [
          { exerciseId: 'squat_1', exerciseName: 'Приседания со штангой', sets: [{ weightKg: 140, reps: 2, rpe: 9 }] },
          { exerciseId: 'bench_1', exerciseName: 'Жим лёжа', sets: [{ weightKg: 200, reps: 1, rpe: 9 }] },
        ],
      },
      {
        sessionId: 's2',
        date: '2026-08-20',
        exercises: [
          { exerciseId: 'squat_1', exerciseName: 'Приседания со штангой', sets: [{ weightKg: 145, reps: 3, rpe: 8 }] },
        ],
      },
    ] as any;
    const { container } = render(<LiftMasterCard sessions={sessions} />);
    click(container.querySelector('[data-lift-nav="squat"]'));

    click(container.querySelector('[data-lift="vbt-weight-from-diary"]'));
    const input = container.querySelector('[data-lift="vbt-weight"]') as HTMLInputElement;
    expect(input.value).toBe('145');
    const note = container.querySelector('[data-lift="vbt-weight-source"]');
    expect(note!.textContent).toContain('145 кг × 3');
    expect(note!.textContent).toContain('2026-08-20');
    // Вес сохраняется в персист вместе с остальным состоянием мастера.
    expect(JSON.parse(localStorage.getItem(MASTER_KEY) || '{}').vbtWeight).toBe('145');
  });

  it('без сетов в дневнике кнопка веса недоступна и честно об этом пишет', () => {
    const { container } = render(<LiftMasterCard sessions={[]} />);
    const btn = container.querySelector('[data-lift="vbt-weight-from-diary"]')!;
    expect(btn.getAttribute('aria-disabled')).toBe('true');
    expect(btn.textContent).toContain('нет сетов');
  });

  it('экспорт динамики heat доступен и тап-таргет ≥44 px', () => {
    localStorage.setItem(
      'he_lift_master_history_v1',
      JSON.stringify([
        {
          ts: new Date('2026-10-06T12:00:00.000Z').getTime(),
          lift: 'bench',
          phase: '',
          issues: [],
          weakCount: 0,
          slowPct: 40,
          xLoopCm: 3.2,
          vmaxMS: 0.42,
        },
        {
          ts: new Date('2026-10-13T12:00:00.000Z').getTime(),
          lift: 'bench',
          phase: '',
          issues: [],
          weakCount: 0,
          slowPct: 34,
          xLoopCm: 2.9,
          vmaxMS: 0.45,
        },
      ]),
    );
    const { container } = render(<LiftMasterCard sessions={[]} />);
    const btn = container.querySelector('[data-lift="export-heat-trend"]') as HTMLElement;
    expect(btn).toBeTruthy();
    expect(btn.getAttribute('aria-label')).toContain('динамику heat');
    expect44(btn, 'export-heat-trend');
  });

  it('смещение трека сохраняется и переживает перезапуск', () => {
    const { container, unmount } = render(<LiftMasterCard sessions={[]} />);
    const input = container.querySelector('[data-lift="video-offset"]') as HTMLInputElement;
    act(() => {
      fireEvent.change(input, { target: { value: '1.35' } });
    });
    expect(JSON.parse(localStorage.getItem(MASTER_KEY) || '{}').videoOffsetSec.bench).toBe(1.35);
    unmount();

    const second = render(<LiftMasterCard sessions={[]} />);
    expect((second.container.querySelector('[data-lift="video-offset"]') as HTMLInputElement).value).toBe('1.35');
  });

  it('мусорное смещение трека из персиста отбрасывается', () => {
    localStorage.setItem(MASTER_KEY, JSON.stringify({ lift: 'bench', videoOffsetSec: { bench: 9999, squat: -3 } }));
    const { container } = render(<LiftMasterCard sessions={[]} />);
    expect((container.querySelector('[data-lift="video-offset"]') as HTMLInputElement).value).toBe('0');
  });

  it('динамика heat: недели сортируются, чужой лифт и пустые недели отбрасываются', () => {
    const day = (iso: string) => new Date(`${iso}T12:00:00.000Z`).getTime();
    const mk = (iso: string, lift: string, slowPct: number | null, xLoopCm?: number) =>
      ({
        ts: day(iso),
        lift,
        phase: '',
        issues: [],
        weakCount: 0,
        slowPct,
        ...(xLoopCm != null ? { xLoopCm } : {}),
      }) as any;
    const history = [
      mk('2026-10-20', 'bench', 24, 2.1),
      mk('2026-10-06', 'bench', 41, 3.4),
      mk('2026-10-13', 'bench', 33, 2.9),
      mk('2026-10-13', 'squat', 50),
      mk('2026-10-27', 'bench', null), // неделя без разбора траектории
    ];
    const rows = weeklyHeatTrend(history, 'bench');
    expect(rows.map((r) => r.slowPct)).toEqual([41, 33, 24]);
    expect(rows.map((r) => r.xLoopCm)).toEqual([3.4, 2.9, 2.1]);
    expect(weeklyHeatTrend(history, 'bench', 2).map((r) => r.slowPct)).toEqual([33, 24]);
    expect(weeklyHeatTrend(history, 'deadlift')).toEqual([]);
  });

  it('вердикт динамики heat честен: порог 3 п.п., одиночная неделя — без вывода', () => {
    const row = (slowPct: number, xLoopCm?: number) => ({ ts: 0, slowPct, xLoopCm: xLoopCm ?? null, vmaxMS: null });
    expect(heatTrendVerdict([row(40)])).toBeNull();
    expect(heatTrendVerdict([])).toBeNull();

    const better = heatTrendVerdict([row(40, 3.4), row(32, 2.6)]);
    expect(better!.deltaSlowPct).toBe(-8);
    expect(better!.text).toContain('меньше на 8 п.п.');
    expect(better!.text).toContain('xLoop 3.4 → 2.6 см');

    const worse = heatTrendVerdict([row(24), row(31)]);
    expect(worse!.deltaSlowPct).toBe(7);
    expect(worse!.text).toContain('больше на 7 п.п.');

    const flat = heatTrendVerdict([row(30), row(31)]);
    expect(flat!.text).toContain('без изменений');
  });

  it('блок динамики heat показывает недели и вывод по тренду', () => {
    const day = (iso: string) => new Date(`${iso}T12:00:00.000Z`).getTime();
    localStorage.setItem(
      'he_lift_master_history_v1',
      JSON.stringify([
        {
          ts: day('2026-10-06'),
          lift: 'bench',
          phase: '',
          issues: [],
          weakCount: 0,
          slowPct: 40,
          xLoopCm: 3.2,
          vmaxMS: 0.42,
        },
        {
          ts: day('2026-10-13'),
          lift: 'bench',
          phase: '',
          issues: [],
          weakCount: 0,
          slowPct: 34,
          xLoopCm: 2.9,
          vmaxMS: 0.45,
        },
        {
          ts: day('2026-10-20'),
          lift: 'bench',
          phase: '',
          issues: [],
          weakCount: 0,
          slowPct: 27,
          xLoopCm: 2.4,
          vmaxMS: 0.48,
        },
        {
          ts: day('2026-10-20'),
          lift: 'squat',
          phase: '',
          issues: [],
          weakCount: 0,
          slowPct: 55,
          xLoopCm: 5.1,
          vmaxMS: 0.3,
        },
      ]),
    );
    const { container } = render(<LiftMasterCard sessions={[]} />);
    expect(container.querySelector('[data-lift="heat-trend"]')).toBeTruthy();
    const rows = container.querySelectorAll('[data-lift="heat-trend-row"]');
    expect(rows.length).toBe(3);
    expect(rows[0].textContent).toContain('медленных 27%');
    expect(container.querySelector('[data-lift="heat-trend-verdict"]')!.textContent).toContain('меньше на 13 п.п.');

    // Присед не протекает в тренд жима.
    click(container.querySelector('[data-lift-nav="squat"]'));
    expect(container.querySelector('[data-lift="heat-trend"]')!.textContent).toContain('медленных 55%');
  });

  it('пустая неделя не стирает метрики уже сохранённого среза', () => {
    // Срез текущей недели с метриками: перезапуск без CSV не должен их обнулить.
    localStorage.setItem(
      'he_lift_master_history_v1',
      JSON.stringify([
        { ts: Date.now(), lift: 'bench', phase: '', issues: [], weakCount: 0, slowPct: 29, xLoopCm: 2.7, vmaxMS: 0.44 },
      ]),
    );
    render(<LiftMasterCard sessions={[]} />);
    const saved = JSON.parse(localStorage.getItem('he_lift_master_history_v1') || '[]');
    const bench = saved.filter((h: any) => h.lift === 'bench');
    expect(bench.length).toBe(1);
    expect(bench[0].slowPct).toBe(29);
    expect(bench[0].xLoopCm).toBe(2.7);
  });

  it('перспектива: статус, сохранение в персисте и удаление', () => {
    const anchors = [
      { timeSec: 0.1, trackX: 0, trackY: 0, videoX: 100, videoY: 520 },
      { timeSec: 0.4, trackX: 0.5, trackY: 16.7, videoX: 104, videoY: 370 },
      { timeSec: 0.7, trackX: 1, trackY: 33.3, videoX: 108, videoY: 235 },
      { timeSec: 1.0, trackX: 1.5, trackY: 50, videoX: 112, videoY: 100 },
    ];
    const persp = { anchors, vA: -8, vB: 520, vC: 0.004, fitPx: 0.1 };
    localStorage.setItem(MASTER_KEY, JSON.stringify({ lift: 'bench', videoPersp: { bench: persp } }));
    const { container } = render(<LiftMasterCard sessions={[]} />);

    const state = container.querySelector('[data-lift="video-persp-state"]')!;
    expect(state.textContent).toContain('перспектива');
    expect(state.textContent).toContain('31%');

    click(container.querySelector('[data-lift="persp-clear"]'));
    const saved = JSON.parse(localStorage.getItem(MASTER_KEY) || '{}');
    expect(saved.videoPersp?.bench).toBeUndefined();
    expect(container.querySelector('[data-lift="video-persp-state"]')!.textContent).toContain('не настроена');
  });

  it('перспектива: доля точек трека в кадре считается по сохранённому размеру кадра', () => {
    const anchors = [
      { timeSec: 0.1, trackX: 0, trackY: 0, videoX: 100, videoY: 520 },
      { timeSec: 0.4, trackX: 0.5, trackY: 16.7, videoX: 104, videoY: 362.2 },
      { timeSec: 0.7, trackX: 1, trackY: 33.3, videoX: 108, videoY: 223.8 },
      { timeSec: 1.0, trackX: 1.5, trackY: 50, videoX: 112, videoY: 100 },
    ];
    localStorage.setItem(
      MASTER_KEY,
      JSON.stringify({
        lift: 'bench',
        videoPersp: { bench: { anchors, vA: -8, vB: 520, vC: 0.004, fitPx: 0.1, frameW: 1280, frameH: 720 } },
      }),
    );
    const { container } = render(<LiftMasterCard sessions={[]} />);
    act(() => {
      fireEvent.change(container.querySelector('[data-lift="kinovea-text"]')!, {
        target: { value: 'time,x,y\n0,0,0\n0.1,1,10\n0.2,2,20\n0.3,3,30' },
      });
    });
    act(() => {
      fireEvent.click(container.querySelector('[data-lift="parse-kinovea"]')!);
    });
    const state = container.querySelector('[data-lift="video-persp-state"]')!;
    expect(state.textContent).toContain('в кадре 100%');
    // Без вынутых кадров предпросмотра быть не может — и он не фабрикуется.
    expect(container.querySelector('[data-lift="persp-preview-img"]')).toBeNull();
  });

  it('перспектива: мусор в персисте не применяется, без CSV точек нет', () => {
    localStorage.setItem(
      MASTER_KEY,
      JSON.stringify({
        lift: 'bench',
        videoPersp: {
          bench: { anchors: [{ timeSec: 0, trackY: 0, videoY: 1 }], vA: -8, vB: 520, vC: 0.004, fitPx: 0 },
          squat: { anchors: 'nope', vA: 1, vB: 2, vC: 3, fitPx: 0 },
        },
      }),
    );
    const { container } = render(<LiftMasterCard sessions={[]} />);
    expect(container.querySelector('[data-lift="video-persp-state"]')!.textContent).toContain('не настроена');

    // Четыре точки времени на месте, но без разбора CSV модель честно недоступна.
    expect(container.querySelectorAll('[data-lift^="persp-time-"]').length).toBe(4);
    expect(container.textContent).toContain('Нужны точки трека');
    expect(container.querySelector('[data-lift="persp-save"]')).toBeNull();
  });

  it('мини-плеер перспективы: один <video> на файл, без createObjectURL — честная плашка', () => {
    const hadCreate = typeof (URL as unknown as { createObjectURL?: unknown }).createObjectURL === 'function';
    const create = vi.fn(() => 'blob:player');
    const revoke = vi.fn();
    if (!hadCreate) {
      Object.defineProperty(URL, 'createObjectURL', { value: create, configurable: true });
      Object.defineProperty(URL, 'revokeObjectURL', { value: revoke, configurable: true });
    }
    try {
      const { container, unmount } = render(<LiftMasterCard sessions={[]} />);
      const fileInput = container.querySelector('[data-lift="persp-file"] input')!;
      act(() => {
        fireEvent.change(fileInput, {
          target: { files: [new File(['v'], 'set.mp4', { type: 'video/mp4' })] },
        });
      });
      const player = container.querySelector('[data-lift="persp-player"]') as HTMLVideoElement | null;
      if (!hadCreate) {
        // Один элемент: и просмотр, и все кадры — без повторных декодирований.
        expect(player).toBeTruthy();
        expect(player!.getAttribute('src')).toBe('blob:player');
        expect(player!.hasAttribute('controls')).toBe(true);
        expect(player!.playsInline).toBe(true);
        unmount();
        // Файл выгружен — объект-URL освобождён, память не течёт.
        expect(revoke).toHaveBeenCalledWith('blob:player');
      } else {
        // Среда сама умеет createObjectURL — проверяем, что плеер получил src.
        expect(player).toBeTruthy();
        expect(player!.getAttribute('src')).toBeTruthy();
      }
    } finally {
      if (!hadCreate) {
        delete (URL as unknown as { createObjectURL?: unknown }).createObjectURL;
        delete (URL as unknown as { revokeObjectURL?: unknown }).revokeObjectURL;
      }
    }
  });

  it('точка перспективы без видео: ⤓ честно просит выбрать видео, кадров не выдумывает', () => {
    const { container } = render(<LiftMasterCard sessions={[]} />);
    expect(container.querySelectorAll('[data-lift^="persp-grab-player-"]').length).toBe(4);
    expect(container.querySelector('[data-lift="persp-player"]')).toBeNull();
    const btn = container.querySelector('[data-lift="persp-grab-player-0"]')!;
    expect(btn.getAttribute('aria-disabled')).toBe('true');
    click(btn);
    expect(container.querySelector('[data-lift="persp-msg"]')!.textContent).toContain('Сначала выберите видео');
  });

  it('ракурс по замеру: горизонтальный ход и вердикт, без догадки «спереди/сбоку»', () => {
    const { container } = render(<LiftMasterCard sessions={[]} />);
    // Без разбора трека блок честно говорит, что проверять пока нечего.
    expect(container.querySelector('[data-lift="angle-check"]')!.textContent).toContain('Разберите CSV-трек');
    const rows = ['time,x,y'];
    for (let i = 0; i < 20; i++) rows.push(`${(i * 0.05).toFixed(2)},${100 + i * 1.5},${50 + i * 4}`);
    act(() => {
      fireEvent.change(container.querySelector('[data-lift="kinovea-text"]')!, { target: { value: rows.join('\n') } });
    });
    click(container.querySelector('[data-lift="parse-kinovea"]'));

    const box = container.querySelector('[data-lift="angle-check"]')!;
    expect(box.querySelector('[data-lx-icon="alertTriangle"]')).toBeTruthy();
    // Ракурс не указан → вердикт не выбирает трактовку за пользователя.
    expect(box.textContent).toContain('не указан');
    expect(box.textContent).toContain('станет однозначным');
    expect(box.textContent).toContain('«спереди/сбоку»');
    expect(container.querySelector('[data-lift="angle-drift"]')!.textContent).toContain('37.5%');
    // Перспектива не калибрована — второй цифры честно нет, а не «0%».
    expect(container.querySelector('[data-lift="angle-skew"]')).toBeNull();
  });

  it('ракурс из метаданных меняет трактовку: «сбоку» — две версии, «фронт» — уход вбок', () => {
    const csv = ['time,x,y'];
    for (let i = 0; i < 20; i++) csv.push(`${(i * 0.05).toFixed(2)},${100 + i * 1.5},${50 + i * 4}`);

    // Сбоку: горизонталь — путь плюс возможный наклон камеры.
    localStorage.setItem('he_lift_master_v1', JSON.stringify({ lift: 'bench', capture: { side: 'left' } }));
    const side = render(<LiftMasterCard sessions={[]} />);
    act(() => {
      fireEvent.change(side.container.querySelector('[data-lift="kinovea-text"]')!, {
        target: { value: csv.join('\n') },
      });
    });
    click(side.container.querySelector('[data-lift="parse-kinovea"]'));
    const sideBox = side.container.querySelector('[data-lift="angle-check"]')!;
    expect(sideBox.textContent).toContain('не перпендикулярно');
    expect(sideBox.textContent).toContain('не различить');
    cleanup();

    // Фронт: та же цифра — уже боковой уход штанги, то есть сигнал техники.
    localStorage.setItem('he_lift_master_v1', JSON.stringify({ lift: 'bench', capture: { side: 'front' } }));
    const front = render(<LiftMasterCard sessions={[]} />);
    act(() => {
      fireEvent.change(front.container.querySelector('[data-lift="kinovea-text"]')!, {
        target: { value: csv.join('\n') },
      });
    });
    click(front.container.querySelector('[data-lift="parse-kinovea"]'));
    const frontBox = front.container.querySelector('[data-lift="angle-check"]')!;
    expect(frontBox.textContent).toContain('сигнал техники');
    expect(frontBox.textContent).not.toContain('не перпендикулярно');
    expect(front.container.querySelector('[data-lift="angle-drift"]')!.textContent).toContain('боковой уход');
  });

  it('параметры съёмки в допуске, а замер с отклонением — расхождение названо', () => {
    const csv = ['time,x,y'];
    for (let i = 0; i < 20; i++) csv.push(`${(i * 0.05).toFixed(2)},${100 + i * 1.5},${50 + i * 4}`);
    // Параметры «идеальные»: высота 1.2 м, дистанция 3 м, сбоку — вердикт по метаданным ok.
    localStorage.setItem(
      'he_lift_master_v1',
      JSON.stringify({
        lift: 'bench',
        capture: { side: 'left', heightM: '1.2', distM: '3' },
      }),
    );
    const { container } = render(<LiftMasterCard sessions={[]} />);
    act(() => {
      fireEvent.change(container.querySelector('[data-lift="kinovea-text"]')!, { target: { value: csv.join('\n') } });
    });
    click(container.querySelector('[data-lift="parse-kinovea"]'));

    // Верхняя строка блока говорит «в допуске», и без пояснения это читается как «всё хорошо».
    expect(container.querySelector('[data-lift="capture-quality"]')!.textContent).toContain(
      'Геометрия съёмки в допуске',
    );
    const cross = container.querySelector('[data-lift="angle-vs-meta"]');
    expect(cross).not.toBeNull();
    expect(cross!.textContent).toContain('по самому замеру есть отклонение');
    expect(cross!.textContent).toContain('либо техника, либо камера стоит не так');
  });

  it('когда замер согласен с параметрами — лишней строки нет', () => {
    const csv = ['time,x,y'];
    for (let i = 0; i < 20; i++) csv.push(`${(i * 0.05).toFixed(2)},100,${50 + i * 4}`);
    localStorage.setItem(
      'he_lift_master_v1',
      JSON.stringify({
        lift: 'bench',
        capture: { side: 'left', heightM: '1.2', distM: '3' },
      }),
    );
    const { container } = render(<LiftMasterCard sessions={[]} />);
    act(() => {
      fireEvent.change(container.querySelector('[data-lift="kinovea-text"]')!, { target: { value: csv.join('\n') } });
    });
    click(container.querySelector('[data-lift="parse-kinovea"]'));

    expect(container.querySelector('[data-lift="capture-quality"]')!.textContent).toContain(
      'Геометрия съёмки в допуске',
    );
    expect(container.querySelector('[data-lift="angle-check"] [data-lx-icon="checkCircle"]')).toBeTruthy();
    expect(container.querySelector('[data-lift="angle-vs-meta"]')).toBeNull();
  });

  it('ракурс по замеру: с перспективой появляется разброс масштаба по высоте', () => {
    localStorage.setItem(
      'he_lift_master_v1',
      JSON.stringify({
        lift: 'bench',
        videoPersp: {
          bench: {
            anchors: [
              { timeSec: 0.1, trackX: 0, trackY: 0, videoX: 100, videoY: 520 },
              { timeSec: 0.4, trackX: 0.5, trackY: 16.7, videoX: 104, videoY: 362.2 },
              { timeSec: 0.7, trackX: 1, trackY: 33.3, videoX: 108, videoY: 223.8 },
              { timeSec: 1.0, trackX: 1.5, trackY: 50, videoX: 112, videoY: 100 },
            ],
            vA: -8,
            vB: 520,
            vC: 0.004,
            fitPx: 0.1,
          },
        },
      }),
    );
    const { container } = render(<LiftMasterCard sessions={[]} />);
    const rows = ['time,x,y'];
    for (let i = 0; i < 20; i++) rows.push(`${(i * 0.05).toFixed(2)},${100 + i * 1.5},${50 + i * 4}`);
    act(() => {
      fireEvent.change(container.querySelector('[data-lift="kinovea-text"]')!, { target: { value: rows.join('\n') } });
    });
    click(container.querySelector('[data-lift="parse-kinovea"]'));
    const skew = container.querySelector('[data-lift="angle-skew"]');
    expect(skew, 'разброс масштаба из сохранённой перспективы').toBeTruthy();
    expect(skew!.textContent).toContain('разброс масштаба по высоте');
  });

  it('эталон в кадре: блок есть, без видео/кадра угол не выдумывается', () => {
    const { container } = render(<LiftMasterCard sessions={[]} />);
    const block = container.querySelector('[data-lift="ref-block"]')!;
    expect(block).toBeTruthy();
    expect(block.textContent).toContain('поперёк движения');
    // Диск как эталон не годится — это сказано прямо, иначе измерят «что попало».
    expect(block.textContent).toContain('Диск не подходит');
    // Видео не выбрано: кадр взять неоткуда, и блок честно говорит почему.
    expect(container.querySelector('[data-lift="ref-no-video"]')).toBeTruthy();
    expect(container.querySelector('[data-lift="ref-frame"]')).toBeNull();
    expect(container.querySelector('[data-lift="ref-result"]')).toBeNull();
    expect(container.querySelector('[data-lift="ref-xloop-fix"]')).toBeNull();
    // Кадра калибровки ещё нет — за основу его взять неоткуда.
    expect(container.querySelector('[data-lift="ref-grab-calib"]')).toBeNull();
    click(container.querySelector('[data-lift="ref-grab"]'));
    expect(container.querySelector('[data-lift="ref-msg"]')!.textContent).toContain('Сначала выберите видео');
    // Длина эталона — ввод пользователя и она персистится вместе с замером.
    const len = container.querySelector('[data-lift="ref-length"]') as HTMLInputElement;
    act(() => {
      fireEvent.change(len, { target: { value: '131' } });
    });
    expect(JSON.parse(localStorage.getItem(MASTER_KEY) || '{}').refLengthCm).toBe('131');
  });

  it('эталон в кадре: сохранённый замер делает трактовку однозначной', () => {
    const csv = ['time,x,y'];
    for (let i = 0; i < 20; i++) csv.push(`${(i * 0.05).toFixed(2)},${100 + i * 1.5},${50 + i * 4}`);
    localStorage.setItem(
      MASTER_KEY,
      JSON.stringify({
        lift: 'bench',
        refAngle: { bench: { azimuthDeg: 7, ratio: 0.99, lengthCm: 131, atSec: 3.25 } },
        refLengthCm: '131',
      }),
    );
    const { container } = render(<LiftMasterCard sessions={[]} />);
    act(() => {
      fireEvent.change(container.querySelector('[data-lift="kinovea-text"]')!, { target: { value: csv.join('\n') } });
    });
    click(container.querySelector('[data-lift="parse-kinovea"]'));

    // Сохранённый замер виден и знает, по какому кадру он снят.
    const saved = container.querySelector('[data-lift="ref-saved"]')!;
    expect(saved.textContent).toContain('камера 7°');
    expect(saved.textContent).toContain('эталон 131 см');
    expect(saved.textContent).toContain('3.25 с');
    // Ракурс берётся из замера, а не из метаданных.
    expect(container.querySelector('[data-lift="angle-basis"]')!.textContent).toContain('(измерено)');
    expect(container.querySelector('[data-lift="angle-azimuth"]')!.textContent).toContain('камера 7°');
    const box = container.querySelector('[data-lift="angle-check"]')!;
    expect(box.textContent).toContain('измерен по эталону');
    // Измеренный боковой ракурс снимает «либо техника, либо камера».
    expect(box.textContent).toContain('а техника');
    expect(box.textContent).not.toContain('не различить');
  });

  it('эталон в кадре: битый замер отбрасывается, а не становится вердиктом', () => {
    const csv = ['time,x,y'];
    for (let i = 0; i < 20; i++) csv.push(`${(i * 0.05).toFixed(2)},${100 + i * 1.5},${50 + i * 4}`);
    localStorage.setItem(
      MASTER_KEY,
      JSON.stringify({
        lift: 'bench',
        // 200° — не угол к плоскости; 0 см — не эталон: обе записи мусор.
        refAngle: {
          bench: { azimuthDeg: 200, ratio: 1, lengthCm: 0, atSec: null },
          squat: { azimuthDeg: 40, ratio: 0.77, lengthCm: 100, atSec: 2 },
        },
      }),
    );
    const { container } = render(<LiftMasterCard sessions={[]} />);
    act(() => {
      fireEvent.change(container.querySelector('[data-lift="kinovea-text"]')!, { target: { value: csv.join('\n') } });
    });
    click(container.querySelector('[data-lift="parse-kinovea"]'));

    expect(container.querySelector('[data-lift="ref-saved"]')).toBeNull();
    expect(container.querySelector('[data-lift="angle-azimuth"]')).toBeNull();
    expect(container.querySelector('[data-lift="angle-basis"]')!.textContent).not.toContain('(измерено)');
  });

  it('эталон в кадре: поправка горизонтали названа и не подменяет измеренный xLoop', () => {
    const csv = ['time,x,y'];
    for (let i = 0; i < 20; i++) csv.push(`${(i * 0.05).toFixed(2)},${100 + i * 1.5},${50 + i * 4}`);
    localStorage.setItem(
      MASTER_KEY,
      JSON.stringify({
        lift: 'bench',
        // 25°: cos φ = 0.906 — поправка +10.4%, точность ±0.7% при эталоне 300 px.
        refAngle: { bench: { azimuthDeg: 25, ratio: 0.906, lengthCm: 131, atSec: null, spanPx: 300 } },
      }),
    );
    const { container } = render(<LiftMasterCard sessions={[]} />);
    act(() => {
      fireEvent.change(container.querySelector('[data-lift="kinovea-text"]')!, { target: { value: csv.join('\n') } });
    });
    click(container.querySelector('[data-lift="parse-kinovea"]'));

    const fix = container.querySelector('[data-lift="ref-xloop-fix"]')!;
    expect(fix.textContent).toContain('xLoop с поправкой на ракурс');
    expect(fix.textContent).toContain('поправка +10.4%');
    expect(fix.textContent).toContain('точность ±0.7%');
    // Подмена измерения оценкой запрещена: это сказано прямо под числом.
    expect(fix.textContent).toContain('Оценка для сравнения сессий');
    // Измеренный xLoop остаётся в блоке разбора — поправка живёт рядом, а не вместо.
    expect(container.querySelector('[data-lift="kinovea-msg"]')!.textContent).toContain('xLoop');
  });

  it('эталон в кадре: почти спереди поправка отклонена, а не удвоена', () => {
    const csv = ['time,x,y'];
    for (let i = 0; i < 20; i++) csv.push(`${(i * 0.05).toFixed(2)},${100 + i * 1.5},${50 + i * 4}`);
    localStorage.setItem(
      MASTER_KEY,
      JSON.stringify({
        lift: 'bench',
        refAngle: { bench: { azimuthDeg: 60, ratio: 0.5, lengthCm: 131, atSec: null, spanPx: 300 } },
      }),
    );
    const { container } = render(<LiftMasterCard sessions={[]} />);
    act(() => {
      fireEvent.change(container.querySelector('[data-lift="kinovea-text"]')!, { target: { value: csv.join('\n') } });
    });
    click(container.querySelector('[data-lift="parse-kinovea"]'));

    const fix = container.querySelector('[data-lift="ref-xloop-fix"]')!;
    expect(fix.textContent).toContain('не исправляется');
    expect(fix.textContent).not.toContain('xLoop с поправкой');
  });

  it('ракурс в параметрах спорит с замером — спор назван и чинится одним тапом', () => {
    const csv = ['time,x,y'];
    for (let i = 0; i < 20; i++) csv.push(`${(i * 0.05).toFixed(2)},${100 + i * 1.5},${50 + i * 4}`);
    localStorage.setItem(
      MASTER_KEY,
      JSON.stringify({
        lift: 'bench',
        capture: { side: 'front' },
        refAngle: { bench: { azimuthDeg: 8, ratio: 0.99, lengthCm: 131, atSec: null, spanPx: 300 } },
      }),
    );
    const { container } = render(<LiftMasterCard sessions={[]} />);
    act(() => {
      fireEvent.change(container.querySelector('[data-lift="kinovea-text"]')!, { target: { value: csv.join('\n') } });
    });
    click(container.querySelector('[data-lift="parse-kinovea"]'));

    // Противоречие реальное: бейдж качества бракует метрику из-за параметров.
    expect(container.querySelector('[data-lift="capture-quality"]')!.textContent).toContain('Вид спереди');
    const conflict = container.querySelector('[data-lift="ref-vs-meta"]')!;
    expect(conflict.textContent).toContain('не совпадает с замером');
    expect(conflict.textContent).toContain('камера в плоскости движения (8°)');
    expect(conflict.textContent).toContain('бракует xLoop');
    // Сторону за пользователя не выбираем — предлагаем два честных варианта.
    expect(container.querySelector('[data-lift="ref-vs-meta-fix-left"]')).toBeTruthy();
    expect(container.querySelector('[data-lift="ref-vs-meta-fix-right"]')).toBeTruthy();
    expect(container.querySelector('[data-lift="ref-vs-meta-fix-front"]')).toBeNull();

    click(container.querySelector('[data-lift="ref-vs-meta-fix-left"]'));
    expect(container.querySelector('[data-lift="ref-vs-meta"]')).toBeNull();
    expect(JSON.parse(localStorage.getItem(MASTER_KEY) || '{}').capture.side).toBe('left');
    expect(container.querySelector('[data-lift="capture-quality"]')!.textContent).not.toContain('Вид спереди');
  });

  it('обратный спор: параметры «сбоку», а замер почти спереди', () => {
    const csv = ['time,x,y'];
    for (let i = 0; i < 20; i++) csv.push(`${(i * 0.05).toFixed(2)},${100 + i * 1.5},${50 + i * 4}`);
    localStorage.setItem(
      MASTER_KEY,
      JSON.stringify({
        lift: 'bench',
        capture: { side: 'left' },
        refAngle: { bench: { azimuthDeg: 61, ratio: 0.48, lengthCm: 131, atSec: null, spanPx: 300 } },
      }),
    );
    const { container } = render(<LiftMasterCard sessions={[]} />);
    act(() => {
      fireEvent.change(container.querySelector('[data-lift="kinovea-text"]')!, { target: { value: csv.join('\n') } });
    });
    click(container.querySelector('[data-lift="parse-kinovea"]'));

    const conflict = container.querySelector('[data-lift="ref-vs-meta"]')!;
    expect(conflict.textContent).toContain('почти спереди (61°)');
    expect(conflict.textContent).toContain('перестанет обещать сравнимость');
    // Здесь сторона однозначна: спорить не о чем, чинится одной кнопкой.
    expect(container.querySelector('[data-lift="ref-vs-meta-fix-front"]')).toBeTruthy();
    expect(container.querySelector('[data-lift="ref-vs-meta-fix-left"]')).toBeNull();

    click(container.querySelector('[data-lift="ref-vs-meta-fix-front"]'));
    expect(container.querySelector('[data-lift="ref-vs-meta"]')).toBeNull();
    expect(JSON.parse(localStorage.getItem(MASTER_KEY) || '{}').capture.side).toBe('front');
  });

  it('ось эталона выбирается явно: формула угла зависит от неё', () => {
    localStorage.setItem(MASTER_KEY, JSON.stringify({ lift: 'bench' }));
    const { container } = render(<LiftMasterCard sessions={[]} />);
    const across = container.querySelector('[data-lift="ref-axis-across"]')!;
    const along = container.querySelector('[data-lift="ref-axis-along"]')!;
    // По умолчанию — ось, которая прямо даёт cos φ.
    expect(across.getAttribute('aria-pressed')).toBe('true');
    expect(along.getAttribute('aria-pressed')).toBe('false');
    expect(container.querySelector('[data-lift="ref-axis-hint"]')!.textContent).toContain('длина скамьи');

    click(along);
    expect(along.getAttribute('aria-pressed')).toBe('true');
    expect(across.getAttribute('aria-pressed')).toBe('false');
    const hint = container.querySelector('[data-lift="ref-axis-hint"]')!.textContent!;
    expect(hint).toContain('растёт как sin φ');
    // Выбор оси — часть замера, а не разовая подсказка: он переживает перезагрузку.
    expect(JSON.parse(localStorage.getItem(MASTER_KEY) || '{}').refAxis).toBe('along');
  });

  it('контроль вторым эталоном: тумблер, ось наоборот и честное «ось не проверена»', () => {
    const csv = ['time,x,y'];
    for (let i = 0; i < 20; i++) csv.push(`${(i * 0.05).toFixed(2)},${100 + i * 1.5},${50 + i * 4}`);
    localStorage.setItem(
      MASTER_KEY,
      JSON.stringify({
        lift: 'bench',
        // Угол есть, но вторым отрезком он не подтверждён — в подписи это сказано.
        refAngle: { bench: { azimuthDeg: 25, ratio: 0.906, cosPhi: 0.906, lengthCm: 120, atSec: null, spanPx: 300 } },
      }),
    );
    const { container } = render(<LiftMasterCard sessions={[]} />);
    act(() => {
      fireEvent.change(container.querySelector('[data-lift="kinovea-text"]')!, { target: { value: csv.join('\n') } });
    });
    click(container.querySelector('[data-lift="parse-kinovea"]'));
    expect(container.querySelector('[data-lift="ref-saved"]')!.textContent).toContain(
      'ось не проверена вторым эталоном',
    );

    const toggle = container.querySelector('[data-lift="ref-cross-toggle"]')!;
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    // Тап-таргет в APK: кнопка не меньше 44 px.
    expect44(toggle, 'ref-cross-toggle');
    expect(container.querySelector('[data-lift="ref-cross-help"]')).toBeNull();

    click(toggle);
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    // Второй отрезок — всегда на другой оси: той же осью ничего не проверить.
    const help = container.querySelector('[data-lift="ref-cross-help"]')!.textContent!;
    expect(help).toContain('вдоль штанги');
    expect(help).toContain('cos² + sin² = 1');
    // Без второго отрезка сверка не «ок», а честно неполная — с объяснением.
    const cross = container.querySelector('[data-lift="ref-cross"]')!.textContent!;
    expect(cross).toContain('Сверка неполная');
    expect(cross).toContain('два эталона');
    expect(cross).not.toContain('✅');
  });

  it('сохранённый замер с подтверждением: «подтверждён», а не просто угол', () => {
    localStorage.setItem(
      MASTER_KEY,
      JSON.stringify({
        lift: 'bench',
        refAngle: {
          bench: {
            azimuthDeg: 25,
            ratio: 0.906,
            cosPhi: 0.906,
            lengthCm: 120,
            atSec: null,
            spanPx: 300,
            checked: 'both',
            crossDevPct: 0.4,
          },
        },
      }),
    );
    const { container } = render(<LiftMasterCard sessions={[]} />);
    const saved = container.querySelector('[data-lift="ref-saved"]')!.textContent!;
    expect(saved).toContain('подтверждён вторым эталоном');
    expect(saved).toContain('0.4%');
  });

  it('направление ухода подписано словами; без стороны съёмки — причина, а не догадка', () => {
    const csv = ['time,x,y'];
    for (let i = 0; i < 20; i++) csv.push(`${(i * 0.05).toFixed(2)},${100 + i * 1.5},${50 + i * 4}`);
    // Камера справа: её «право» смотрит к голове — значит +x в кадре это «к голове».
    localStorage.setItem(MASTER_KEY, JSON.stringify({ lift: 'bench', capture: { side: 'right' } }));
    const { container, unmount } = render(<LiftMasterCard sessions={[]} />);
    act(() => {
      fireEvent.change(container.querySelector('[data-lift="kinovea-text"]')!, { target: { value: csv.join('\n') } });
    });
    click(container.querySelector('[data-lift="parse-kinovea"]'));
    expect(container.querySelector('[data-lift="drift-dir"]')!.textContent).toContain('к голове');
    unmount();

    // Та же картинка, камера слева — тот же знак читается наоборот.
    localStorage.setItem(MASTER_KEY, JSON.stringify({ lift: 'bench', capture: { side: 'left' } }));
    const flipped = render(<LiftMasterCard sessions={[]} />);
    act(() => {
      fireEvent.change(flipped.container.querySelector('[data-lift="kinovea-text"]')!, {
        target: { value: csv.join('\n') },
      });
    });
    click(flipped.container.querySelector('[data-lift="parse-kinovea"]'));
    expect(flipped.container.querySelector('[data-lift="drift-dir"]')!.textContent).toContain('к ногам');
    flipped.unmount();

    localStorage.setItem(MASTER_KEY, JSON.stringify({ lift: 'bench' }));
    const second = render(<LiftMasterCard sessions={[]} />);
    act(() => {
      fireEvent.change(second.container.querySelector('[data-lift="kinovea-text"]')!, {
        target: { value: csv.join('\n') },
      });
    });
    click(second.container.querySelector('[data-lift="parse-kinovea"]'));
    const dir = second.container.querySelector('[data-lift="drift-dir"]')!.textContent!;
    expect(dir).toContain('не указана');
    expect(dir).not.toContain('к голове');
  });

  it('два бита стороны камеры: «какой конец у головы» и «зеркальный кадр» — и оба хранятся', () => {
    const { container } = render(<LiftMasterCard sessions={[]} />);
    const headFirst = container.querySelector('[data-lift="ref-head-first"]') as HTMLButtonElement;
    const mirror = container.querySelector('[data-lift="ref-mirror"]') as HTMLButtonElement;
    expect(headFirst).toBeTruthy();
    expect(mirror).toBeTruthy();
    // Тап-таргеты в APK.
    expect44(headFirst, 'ref-head-first');
    expect44(mirror, 'ref-mirror');
    // По умолчанию первый тап — у головы, кадр не зеркальный: оба бита названы в подписи.
    expect(headFirst.getAttribute('aria-pressed')).toBe('true');
    expect(headFirst.textContent).toContain('у головы');
    expect(mirror.getAttribute('aria-pressed')).toBe('false');
    expect(mirror.textContent).toContain('зеркальный');

    click(headFirst);
    click(mirror);
    expect(headFirst.getAttribute('aria-pressed')).toBe('false');
    expect(headFirst.textContent).toContain('у ног');
    expect(mirror.getAttribute('aria-pressed')).toBe('true');
    // Без хранения биты пропадали бы после перезагрузки — и сторона молча меняла знак.
    const saved = JSON.parse(localStorage.getItem(MASTER_KEY) || '{}');
    expect(saved.refHeadFirst).toBe(false);
    expect(saved.refMirror).toBe(true);
  });

  it('сохранённый замер вдоль штанги: ось в подписи и поправка по cos φ', () => {
    const csv = ['time,x,y'];
    for (let i = 0; i < 20; i++) csv.push(`${(i * 0.05).toFixed(2)},${100 + i * 1.5},${50 + i * 4}`);
    localStorage.setItem(
      MASTER_KEY,
      JSON.stringify({
        lift: 'bench',
        // 30° от плоскости, эталон вдоль штанги: ratio 0.5 = sin φ, cos φ = 0.866.
        refAngle: {
          bench: {
            azimuthDeg: 30,
            ratio: 0.5,
            cosPhi: 0.866,
            cosPhiRelErrPct: 1.4,
            axis: 'along',
            lengthCm: 131,
            atSec: null,
            spanPx: 300,
          },
        },
      }),
    );
    const { container } = render(<LiftMasterCard sessions={[]} />);
    act(() => {
      fireEvent.change(container.querySelector('[data-lift="kinovea-text"]')!, { target: { value: csv.join('\n') } });
    });
    click(container.querySelector('[data-lift="parse-kinovea"]'));

    const saved = container.querySelector('[data-lift="ref-saved"]')!.textContent!;
    expect(saved).toContain('вдоль штанги');
    // Точность едет вместе с замером: после перезагрузки она не теряется.
    expect(saved).toContain('±1.4%');
    const fix = container.querySelector('[data-lift="ref-xloop-fix"]')!;
    // Поправка +15.5%, а не +100%: в поправку идёт cos φ, а не ratio этой оси.
    expect(fix.textContent).toContain('поправка +15.5%');
  });

  it('средняя скорость концентрической фазы — рядом с пиковой, а не вместо неё', () => {
    const csv = ['time,x,y'];
    for (let i = 0; i < 20; i++) csv.push(`${(i * 0.05).toFixed(2)},${100 + i * 1.5},${50 + i * 4}`);
    const { container } = render(<LiftMasterCard sessions={[]} />);
    act(() => {
      fireEvent.change(container.querySelector('[data-lift="kinovea-text"]')!, { target: { value: csv.join('\n') } });
    });
    click(container.querySelector('[data-lift="parse-kinovea"]'));
    const line = container.querySelector('[data-lift="kinovea-vmean"]')!;
    expect(line.textContent).toContain('Средняя скорость концентрической фазы');
    // Оговорка — часть строки: без неё число подставят в MVT вместо средней.
    expect(line.textContent).toContain('MVT');
    // Пиковая осталась своим числом в сообщении разбора.
    expect(container.querySelector('[data-lift="kinovea-msg"]')!.textContent).toContain('vmax');
    // Средняя видна и по подходу: она не теряется среди повторов.
    expect(container.querySelector('[data-lift="rep-series"]')!.textContent).toContain('ср. vMean');
  });

  it('средняя не выдумана, если серия не дала полного повтора', () => {
    const { container } = render(<LiftMasterCard sessions={[]} />);
    act(() => {
      fireEvent.change(container.querySelector('[data-lift="kinovea-text"]')!, {
        target: { value: 'time,x,y\n0,0,0\n0.1,1,10\n0.2,2,20\n0.3,3,30' },
      });
    });
    click(container.querySelector('[data-lift="parse-kinovea"]'));
    // 4 точки — не повтор: строки средней нет вовсе, а не «0 м/с».
    expect(container.querySelector('[data-lift="kinovea-vmean"]')).toBeNull();
  });

  it('интерактивные элементы хаба не меньше 44 px', () => {
    const { container } = render(<LiftMasterCard sessions={[]} />);
    // «Быстрый старт» исчезает после первых данных — проверяем до заполнения.
    const quickHide = container.querySelector('[data-lift="quick-start-hide"]') as HTMLElement;
    expect(quickHide).toBeTruthy();
    expect44(quickHide, 'quick-start-hide');

    const area = container.querySelector('[data-lift="kinovea-text"]') as HTMLTextAreaElement;
    act(() => {
      fireEvent.change(area, { target: { value: buildRepCsv([0.8, 0.9]) } });
    });
    click(container.querySelector('[data-lift="rep-series-add"]'));
    // «Наложить прошлую» появляется только после сохранения серии.
    click(container.querySelector('[data-lift="series-save"]'));

    const selectors = [
      'hub-search',
      'kinovea-scale',
      'rep-series-add',
      'rep-set-next',
      'rep-series-clear',
      'series-save',
      'session-overlay-toggle',
      'capture-side-left',
      'capture-device-phone',
      'export-csv',
      'export-overlay-video',
      'video-overlay-file',
      'video-calib-ref-cm',
      'video-calib-mirror',
      'video-calib-taps-reset',
      'video-offset',
      'vbt-weight-from-diary',
      'persp-mirror',
      'persp-reset',
      'persp-grab-0',
      'persp-time-0',
      'persp-grab-player-0',
    ];
    for (const sel of selectors) {
      const el = container.querySelector(`[data-lift="${sel}"]`);
      expect44(el, sel);
    }
  });
});

describe('exerciseMatchesLift — варианты не смешиваются', () => {
  it('сумо — не классическая тяга, наклонный жим — не жим лёжа', () => {
    expect(exerciseMatchesLift('Становая тяга сумо', 'sumo')).toBe(true);
    expect(exerciseMatchesLift('Становая тяга сумо', 'deadlift')).toBe(false);
    expect(exerciseMatchesLift('Становая тяга классическая', 'deadlift')).toBe(true);
    expect(exerciseMatchesLift('Румынская тяга', 'deadlift')).toBe(false);
    expect(exerciseMatchesLift('Жим лёжа на наклонной скамье', 'incline_press')).toBe(true);
    expect(exerciseMatchesLift('Жим лёжа на наклонной скамье', 'bench')).toBe(false);
    expect(exerciseMatchesLift('Жим лёжа', 'bench')).toBe(true);
    expect(exerciseMatchesLift('Жим штанги стоя', 'ohp')).toBe(true);
    expect(exerciseMatchesLift('Жим штанги стоя', 'bench')).toBe(false);
    expect(exerciseMatchesLift('Фронтальный присед', 'squat')).toBe(false);
    expect(exerciseMatchesLift('Присед со штангой', 'squat')).toBe(true);
    expect(exerciseMatchesLift('Тяга верхнего блока', 'pulldown')).toBe(true);
    expect(exerciseMatchesLift('Тяга верхнего блока', 'row')).toBe(false);
  });
});
