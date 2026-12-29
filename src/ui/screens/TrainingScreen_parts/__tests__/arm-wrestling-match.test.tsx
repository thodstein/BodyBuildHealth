/**
 * arm-wrestling-match.test.tsx — вкладка «Борьба за столом» в BiomechanicsArmwrestlingPanel:
 * lazy-монтаж, 3D fallback в jsdom, слайдеры углов, коррекция угла, нагрузки слабых точек,
 * переключение техники, запуск/сброс поединка, EN-локаль без кириллицы.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { setLocale } from '../../../../data/interactions-labels';
import { clearArmLang, setArmLang } from '../../../../data/arm-i18n';
import { BiomechanicsArmwrestlingPanel } from '../BiomechanicsArmwrestlingPanel';

vi.mock('three', async () => {
  const actual = await vi.importActual<any>('three');
  return {
    ...actual,
    WebGLRenderer: class {
      constructor() {
        throw new Error('WebGL unavailable in jsdom');
      }
    },
  };
});

const CYR = /[А-Яа-яЁё]/;

async function openMatch() {
  const utils = render(<BiomechanicsArmwrestlingPanel />);
  fireEvent.click(screen.getByTestId('biomech-armwrestling-mode-match'));
  await waitFor(() => expect(screen.getByTestId('armw-match')).toBeTruthy(), { timeout: 10000 });
  return utils;
}

beforeEach(() => {
  localStorage.clear();
  setLocale('ru');
});
afterEach(() => {
  setLocale('ru');
});

describe('BiomechanicsArmwrestlingPanel: вкладка «Борьба за столом»', () => {
  it('третья кнопка режима: lazy-монтаж, guide/3D скрыты, fallback 3D без WebGL', async () => {
    const { container } = await openMatch();
    const matchBtn = screen.getByTestId('biomech-armwrestling-mode-match');
    expect(matchBtn.getAttribute('aria-pressed')).toBe('true');
    expect(matchBtn.textContent).toBe('Борьба за столом');
    expect(screen.getByTestId('biomech-armwrestling-mode-guide').getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByTestId('biomech-armwrestling-mode-3d').getAttribute('aria-pressed')).toBe('false');
    expect(screen.queryByTestId('armw-technique-card')).toBeNull();
    expect(container.querySelector('[data-arm="arm-anatomy-3d"]')).toBeNull();
    // В jsdom нет WebGL → честный fallback, но управление/нагрузки работают.
    await waitFor(() => expect(screen.getByTestId('armw-match-fallback')).toBeTruthy());
    expect(screen.getByTestId('armw-match-fallback').textContent).toContain('3D-БОРЬБА НЕДОСТУПНА');
    expect(container.querySelector('[data-testid="armw-match-canvas"]')).toBeNull();
    expect(screen.getByTestId('armw-match-load-cup_start')).toBeTruthy();

    // Возврат в справочник размонтирует матч.
    fireEvent.click(screen.getByTestId('biomech-armwrestling-mode-guide'));
    expect(screen.queryByTestId('armw-match')).toBeNull();
    expect(screen.getByTestId('armw-technique-card')).toBeTruthy();
  });

  it('нагрузка слабой точки зависит от угла; «к рабочему диапазону» исправляет угол', async () => {
    const { container } = await openMatch();
    const row = () => container.querySelector('[data-testid="armw-match-load-cup_start"]') as HTMLElement;
    expect(row().getAttribute('data-level')).toBe('ok');
    expect(Number(row().getAttribute('data-load'))).toBeGreaterThanOrEqual(20);
    expect(Number(row().getAttribute('data-load'))).toBeLessThanOrEqual(50);

    // Кисть -15° → вне диапазона 0–20° → danger + коррекция «увеличьте».
    const wrist = container.querySelector('[data-testid="armw-match-wrist"]') as HTMLInputElement;
    fireEvent.change(wrist, { target: { value: '-15' } });
    expect(wrist.value).toBe('-15');
    expect(row().getAttribute('data-level')).toBe('danger');
    expect(Number(row().getAttribute('data-load'))).toBeGreaterThanOrEqual(62);
    expect(row().textContent).toMatch(/вне 0–20°/);
    expect(row().textContent).toMatch(/увеличьте/i);

    // Кнопка коррекции ставит середину рабочего диапазона (10°).
    fireEvent.click(container.querySelector('[data-testid="armw-match-fix-angle"]')!);
    expect((container.querySelector('[data-testid="armw-match-wrist"]') as HTMLInputElement).value).toBe('10');
    expect(row().getAttribute('data-level')).toBe('ok');
    // Слайдеры в диапазонах ARM_MATCH_LIMITS.
    for (const [id, min, max] of [
      ['wrist', '-25', '50'],
      ['elbow', '60', '150'],
      ['forearm', '40', '170'],
    ] as const) {
      const el = container.querySelector(`[data-testid="armw-match-${id}"]`) as HTMLInputElement;
      expect(el.min).toBe(min);
      expect(el.max).toBe(max);
      expect(el.type).toBe('range');
    }
  });

  it('техника/слабая точка: переключение на toproll меняет список слабых точек и подсказки', async () => {
    const { container } = await openMatch();
    fireEvent.click(screen.getByTestId('armw-match-tech-toproll'));
    expect(screen.getByTestId('armw-match-tech-toproll').getAttribute('aria-pressed')).toBe('true');
    // Текущая cup_start не в слабых точках toproll → панель переключила на первую (pron_open).
    expect(screen.getByTestId('armw-match-wp-pron_open').getAttribute('aria-pressed')).toBe('true');
    expect(container.querySelector('[data-testid="armw-match-load-pron_open"]')).toBeTruthy();
    // forearm 90° вне 90–120? на границе (margin=1 → ok warn? margin<=1, 1.0 не >0.8 → ok) → 170° danger.
    const forearm = container.querySelector('[data-testid="armw-match-forearm"]') as HTMLInputElement;
    fireEvent.change(forearm, { target: { value: '170' } });
    const pron = container.querySelector('[data-testid="armw-match-load-pron_open"]') as HTMLElement;
    expect(pron.getAttribute('data-level')).toBe('danger');
    expect(pron.textContent).toMatch(/уменьшите/i);
    fireEvent.click(container.querySelector('[data-testid="armw-match-fix-angle"]')!);
    expect((container.querySelector('[data-testid="armw-match-forearm"]') as HTMLInputElement).value).toBe('105');
    expect(pron.getAttribute('data-level')).toBe('ok');
    // Все слабые точки toproll в списке.
    for (const wp of ['pron_open', 'pron_lock', 'rising_top', 'cup_hold', 'contain_fingers']) {
      expect(container.querySelector(`[data-testid="armw-match-load-${wp}"]`)).toBeTruthy();
    }
    // press → side_mid/side_pin; для side_mid нет числового угла → честная пометка.
    fireEvent.click(screen.getByTestId('armw-match-tech-press'));
    const side = container.querySelector('[data-testid="armw-match-load-side_mid"]') as HTMLElement;
    expect(side.getAttribute('data-level')).toBe('ok');
    expect(side.textContent).toMatch(/нет числового угла/);
    expect(side.textContent).toMatch(/контроль по технике/i);
  });

  it('поединок: Старт → идёт время/фаза, Пауза, Сброс; без WebGL управление работает', async () => {
    const { container } = await openMatch();
    const status = () => screen.getByTestId('armw-match-status');
    expect(status().getAttribute('data-phase')).toBe('ready');
    expect(screen.getByTestId('armw-match-phase').textContent).toBe('Готовность');
    expect(screen.getByTestId('armw-match-toggle').textContent).toContain('Старт');

    fireEvent.click(screen.getByTestId('armw-match-toggle'));
    await waitFor(
      () => {
        expect(Number(status().getAttribute('data-progress'))).not.toBe(0);
      },
      { timeout: 4000 },
    );
    expect(status().getAttribute('data-phase')).not.toBe('ready');
    fireEvent.click(screen.getByTestId('armw-match-toggle'));
    expect(screen.getByTestId('armw-match-toggle').textContent).toContain('Старт');

    fireEvent.click(screen.getByTestId('armw-match-reset'));
    expect(status().getAttribute('data-phase')).toBe('ready');
    expect(status().getAttribute('data-progress')).toBe('0.00');
    // Никаких select/checkbox/внешних ссылок.
    expect(container.querySelector('[data-testid="armw-match"]')?.querySelector('select')).toBeNull();
    expect(container.querySelector('[data-testid="armw-match"]')?.querySelector('input[type="checkbox"]')).toBeNull();
    expect(container.querySelector('[data-testid="armw-match"]')?.querySelector('a')).toBeNull();
    expect(container.querySelector('[data-testid="armw-match"]')?.innerHTML).not.toMatch(/https?:\/\//i);
    // Кнопки с inline-стилем — не ниже 44px.
    for (const btn of Array.from(container.querySelectorAll('[data-testid="armw-match"] button'))) {
      const minH = parseFloat((btn as HTMLElement).style.minHeight);
      if (!Number.isNaN(minH)) expect(minH).toBeGreaterThanOrEqual(44);
    }
  });

  it('EN-локаль: вся вкладка без кириллицы, подписи/коррекции английские', async () => {
    setLocale('en');
    const { container } = await openMatch();
    const root = screen.getByTestId('armw-match');
    expect(root.textContent).not.toMatch(CYR);
    expect(screen.getByTestId('biomech-armwrestling-mode-match').textContent).toBe('Table match');
    await waitFor(() => expect(screen.getByTestId('armw-match-fallback')).toBeTruthy());
    expect(screen.getByTestId('armw-match-fallback').textContent).toContain('3D MATCH UNAVAILABLE');
    fireEvent.click(screen.getByTestId('armw-match-tech-toproll'));
    expect(root.textContent).not.toMatch(CYR);
    const pron = container.querySelector('[data-testid="armw-match-load-pron_open"]') as HTMLElement;
    expect(pron.textContent).toMatch(/Pronation/);
    fireEvent.change(container.querySelector('[data-testid="armw-match-forearm"]')!, { target: { value: '170' } });
    expect(pron.textContent).toMatch(/outside 90–120°/);
    expect(pron.textContent).toMatch(/reduce the angle/i);
    expect(root.textContent).not.toMatch(CYR);
    expect(root.textContent).not.toMatch(/https?:\/\//i);
    expect(root.textContent).not.toMatch(/Open Anatomy|BodyParts3D|CC BY|TalkToFit/i);
  });

  it('5 про-матчапов, скраббер 0–100%, скорость, тумблер векторов, безопасность плеча и сводка моментов', async () => {
    const { container } = await openMatch();
    // 5 пресетов присутствуют и конфигурируют технику/углы.
    for (const id of [
      'hook_vs_toproll',
      'toproll_vs_hook',
      'open_toproll_kings',
      'shoulder_press',
      'flop_wrist_press',
    ]) {
      expect(screen.getByTestId(`armw-match-preset-${id}`)).toBeTruthy();
    }
    fireEvent.click(screen.getByTestId('armw-match-preset-flop_wrist_press'));
    expect(screen.getByTestId('armw-match-preset-flop_wrist_press').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('armw-match-preset-summary').textContent).toContain('Флоп-пресс');
    expect((screen.getByTestId('armw-match-wrist') as HTMLInputElement).value).toBe('-18');
    expect((screen.getByTestId('armw-match-elbow') as HTMLInputElement).value).toBe('86');

    // Скраббер 0–100% детерминированно перемещает поединок.
    const scrubber = screen.getByTestId('armw-match-scrubber') as HTMLInputElement;
    fireEvent.change(scrubber, { target: { value: '60' } });
    expect(screen.getByTestId('armw-match-status').getAttribute('data-phase')).not.toBe('ready');

    // Выбор скорости 0.25x / 0.5x / 1.0x.
    fireEvent.click(screen.getByTestId('armw-match-speed-0.25'));
    expect(screen.getByTestId('armw-match-speed-0.25').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('armw-match-speed-1').getAttribute('aria-pressed')).toBe('false');

    // Тумблер 3D-векторов сил показывает/скрывает легенду векторов.
    expect(screen.getByTestId('armw-match-vectors-hud')).toBeTruthy();
    fireEvent.click(screen.getByTestId('armw-match-toggle-vectors'));
    expect(screen.getByTestId('armw-match-toggle-vectors').getAttribute('aria-pressed')).toBe('false');
    expect(screen.queryByTestId('armw-match-vectors-hud')).toBeNull();
    fireEvent.click(screen.getByTestId('armw-match-toggle-vectors'));
    expect(screen.getByTestId('armw-match-vectors-hud')).toBeTruthy();

    // Индикатор безопасной зоны плечевой кости и дисклеймер.
    const safety = screen.getByTestId('armw-match-humerus-safety');
    expect(safety.getAttribute('data-level')).toMatch(/^(safe|caution|danger)$/);
    expect(safety.textContent).toContain('не медицинский диагноз');

    // Сводка моментов и выравнивания локтя.
    expect(screen.getByTestId('armw-match-torque-hud')).toBeTruthy();
    expect(screen.getByTestId('armw-match-pad-status')).toBeTruthy();
    for (const k of ['back_pressure', 'side_pressure', 'pronators', 'wrist_flexors', 'core_anchor']) {
      expect(screen.getByTestId(`armw-match-torque-${k}`)).toBeTruthy();
    }

    // Все кнопки ≥44px.
    for (const btn of Array.from(container.querySelectorAll('[data-testid="armw-match"] button'))) {
      const minH = parseFloat((btn as HTMLElement).style.minHeight);
      if (!Number.isNaN(minH)) expect(minH).toBeGreaterThanOrEqual(44);
    }

    // EN и ES с активным пресетом, скраббером и зоной риска плечевой кости — 0 кириллицы.
    setArmLang('en');
    await waitFor(() => expect(screen.getByTestId('armw-match-presets').textContent).toContain('5 Pro Table Matchups'));
    expect(screen.getByTestId('armw-match').textContent).not.toMatch(CYR);
    setArmLang('es');
    await waitFor(() =>
      expect(screen.getByTestId('armw-match-presets').textContent).toContain('5 Enfrentamientos Pro de Mesa'),
    );
    expect(screen.getByTestId('armw-match').textContent).not.toMatch(CYR);
    clearArmLang();
  });
});
