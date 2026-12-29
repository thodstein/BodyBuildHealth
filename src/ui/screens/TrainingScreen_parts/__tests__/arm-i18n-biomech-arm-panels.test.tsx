/**
 * arm-i18n-biomech-arm-panels.test.tsx — ARM-язык (RU/EN/ES) панелей биомеханики
 * «Армрестлинг», «Армлифтинг» и «3D-анатомия руки»:
 *  - setArmLang('en') / setLocale('en') → EN-вывод без кириллицы, прежние EN-строки;
 *  - setArmLang('es') → испанские подписи без кириллицы (включая строки движков/данных);
 *  - реактивная смена языка (RU → ES → EN → RU), RU-ветка — прежние строки.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { setLocale } from '../../../../data/interactions-labels';
import { clearArmLang, setArmLang } from '../../../../data/arm-i18n';
import { ARMLIFT_DISCIPLINES } from '../../../../data/arm-biomechanics-armlift';
import { BiomechanicsArmliftingPanel } from '../BiomechanicsArmliftingPanel';
import { BiomechanicsArmwrestlingPanel } from '../BiomechanicsArmwrestlingPanel';
import { BiomechanicsArmAnatomy3D } from '../BiomechanicsArmAnatomy3D';

// В jsdom нет WebGL: 3D-сцена обязана деградировать в честный fallback.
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

const WEAK_POINTS = [
  'cup_start',
  'cup_hold',
  'rising_top',
  'pron_open',
  'pron_lock',
  'sup_cup',
  'sup_drag',
  'side_mid',
  'side_pin',
  'back_start',
  'back_drag',
  'contain_fingers',
];
const HUMERUS_IDS = ['axis', 'wrist', 'shoulder', 'elbow', 'warmup'];

beforeEach(() => {
  localStorage.clear();
  setLocale('ru');
});

afterEach(() => {
  cleanup();
  clearArmLang();
  setLocale('ru');
  localStorage.clear();
});

describe('BiomechanicsArmliftingPanel: ARM-язык RU/EN/ES', () => {
  it('EN: все дисциплины, калькулятор и условия без кириллицы; прежние EN-строки', () => {
    setArmLang('en');
    const { container } = render(<BiomechanicsArmliftingPanel sex="MALE" />);
    expect(container.textContent ?? '').not.toMatch(CYR);
    expect(screen.getByTestId('armlift-disc-rolling_thunder').textContent).toBe('Rolling Thunder (60 mm)');
    expect(container.textContent ?? '').toContain('ARMLIFTING · GRIPS AND IMPLEMENTS');
    expect(container.textContent ?? '').toContain('Disciplines, grips and metrics');
    expect(screen.getByTestId('biomech-armlifting-panel').getAttribute('aria-label')).toBe(
      'Armlifting: grip, implements and metrics',
    );
    expect(screen.getByTestId('armlift-reference').textContent ?? '').toContain('World record (WR)');

    for (const d of ARMLIFT_DISCIPLINES) {
      fireEvent.click(screen.getByTestId(`armlift-disc-${d.id}`));
      expect(container.textContent ?? '', d.id).not.toMatch(CYR);
    }

    fireEvent.click(screen.getByTestId('armlift-disc-rolling_thunder'));
    fireEvent.change(screen.getByTestId('armlift-calc-weight'), { target: { value: '60' } });
    fireEvent.change(screen.getByTestId('armlift-calc-hold'), { target: { value: '10' } });
    fireEvent.change(screen.getByTestId('armlift-calc-subhold'), { target: { value: '60' } });
    fireEvent.change(screen.getByTestId('armlift-calc-target'), { target: { value: '100' } });
    expect(container.textContent ?? '').not.toMatch(CYR);
    expect(screen.getByTestId('armlift-calc-1rm').textContent).toContain('1RM estimate (10 s)');

    fireEvent.click(screen.getByTestId('armlift-cond-uncalibrated'));
    const cond = screen.getByTestId('armlift-conditions').textContent ?? '';
    expect(cond).toContain('Training-only measurement:');
    expect(cond).not.toMatch(CYR);
  });

  it('ES: все дисциплины, калькулятор и условия на испанском без кириллицы', () => {
    setArmLang('es');
    const { container } = render(<BiomechanicsArmliftingPanel sex="MALE" />);
    expect(container.textContent ?? '').not.toMatch(CYR);
    expect(container.textContent ?? '').toContain('ARMLIFTING · AGARRE E IMPLEMENTOS');
    expect(container.textContent ?? '').toContain('Disciplinas, agarres y métricas');
    expect(screen.getByTestId('biomech-armlifting-panel').getAttribute('aria-label')).toBe(
      'Armlifting: agarre, implementos y métricas',
    );
    expect(container.textContent ?? '').toContain('Support · soporte');
    expect(container.textContent ?? '').toContain('Récord mundial (WR)');
    expect(screen.getByTestId('armlift-disc-rolling_thunder').textContent).toBe('Rolling Thunder (60 mm)');

    for (const d of ARMLIFT_DISCIPLINES) {
      fireEvent.click(screen.getByTestId(`armlift-disc-${d.id}`));
      expect(container.textContent ?? '', d.id).not.toMatch(CYR);
    }

    fireEvent.click(screen.getByTestId('armlift-disc-rolling_thunder'));
    fireEvent.change(screen.getByTestId('armlift-calc-weight'), { target: { value: '60' } });
    fireEvent.change(screen.getByTestId('armlift-calc-hold'), { target: { value: '10' } });
    fireEvent.change(screen.getByTestId('armlift-calc-subhold'), { target: { value: '60' } });
    fireEvent.change(screen.getByTestId('armlift-calc-target'), { target: { value: '100' } });
    expect(container.textContent ?? '').not.toMatch(CYR);
    expect(screen.getByTestId('armlift-calc-1rm').textContent).toContain('Estimación de 1RM (10 s)');
    expect(screen.getByTestId('armlift-calc-attempts').textContent).toContain('90 / 96 / 102 kg');

    fireEvent.click(screen.getByTestId('armlift-cond-uncalibrated'));
    const cond = screen.getByTestId('armlift-conditions').textContent ?? '';
    expect(cond).toContain('Medición solo de entrenamiento:');
    expect(cond).not.toMatch(CYR);
  });

  it('реактивно переключает язык RU → ES → EN → RU', () => {
    const { container } = render(<BiomechanicsArmliftingPanel sex="MALE" />);
    expect(container.textContent ?? '').toContain('АРМЛИФТИНГ · ХВАТ И СНАРЯДЫ');
    expect(container.textContent ?? '').toContain('Дисциплины, хваты и метрики');
    act(() => setArmLang('es'));
    expect(container.textContent ?? '').toContain('ARMLIFTING · AGARRE E IMPLEMENTOS');
    expect(container.textContent ?? '').toContain('Disciplinas, agarres y métricas');
    expect(container.textContent ?? '').not.toContain('Дисциплины, хваты и метрики');
    expect(container.textContent ?? '').not.toMatch(CYR);
    act(() => setArmLang('en'));
    expect(container.textContent ?? '').toContain('Disciplines, grips and metrics');
    expect(container.textContent ?? '').not.toMatch(CYR);
    act(() => setArmLang('ru'));
    expect(container.textContent ?? '').toContain('АРМЛИФТИНГ · ХВАТ И СНАРЯДЫ');
    expect(container.textContent ?? '').toContain('Дисциплины, хваты и метрики');
    expect(container.textContent ?? '').not.toContain('Disciplines, grips and metrics');
  });

  it('интерактивный 3D-визуализатор хвата армлифтинга и кнопка 3D-разбора упражнения (RU/EN/ES)', async () => {
    const onOpen3D = vi.fn();
    const { container } = render(<BiomechanicsArmliftingPanel sex="MALE" onOpen3D={onOpen3D} />);
    expect(screen.queryByTestId('armlift-3d-visualizer')).toBeNull();

    // Кнопка 1-tap deep-link вызывает onOpen3D со слагом выбранного снаряда.
    fireEvent.click(screen.getByTestId('armlift-open-3d-btn'));
    expect(onOpen3D).toHaveBeenCalledWith('rolling_thunder_lift');

    // Тумблер 3D-визуализатора лениво монтирует BiomechanicsArmAnatomy3D в детальном режиме.
    fireEvent.click(screen.getByTestId('armlift-3d-toggle'));
    await waitFor(() => expect(screen.getByTestId('armlift-3d-visualizer')).toBeTruthy(), { timeout: 10000 });
    await waitFor(() => expect(screen.getByTestId('arm-muscles-fallback')).toBeTruthy(), { timeout: 10000 });
    expect(container.querySelector('[data-arm="arm-anatomy-3d-muscles"]')?.textContent).toContain(
      'Глубокий сгибатель пальцев',
    );
    expect(container.querySelector('[data-arm="arm-anatomy-3d-muscles"]')?.textContent).toContain('Плечелучевая');

    // Переключение снаряда (Hub) обновляет подсвеченные мышцы хвата.
    fireEvent.click(screen.getByTestId('armlift-disc-hub'));
    expect(container.querySelector('[data-arm="arm-anatomy-3d-muscles"]')?.textContent).toContain('IronMind Hub');

    // EN и ES с открытым 3D-визуализатором — 0 кириллицы!
    act(() => setArmLang('en'));
    expect(container.textContent ?? '').not.toMatch(CYR);
    act(() => setArmLang('es'));
    expect(container.textContent ?? '').not.toMatch(CYR);

    // Закрытие размонтирует 3D-визуализатор (один WebGL-контекст).
    fireEvent.click(screen.getByTestId('armlift-3d-toggle'));
    expect(screen.queryByTestId('armlift-3d-visualizer')).toBeNull();
  });
});

describe('BiomechanicsArmwrestlingPanel: ARM-язык RU/EN/ES', () => {
  it('EN: справочник, все техники и слабые точки, углы и humerus-чек-лист без кириллицы; режим-кнопки прежние EN', () => {
    setArmLang('en');
    const { container } = render(<BiomechanicsArmwrestlingPanel />);
    expect(screen.getByTestId('biomech-armwrestling-mode-guide').textContent).toBe('Guide');
    expect(screen.getByTestId('biomech-armwrestling-mode-3d').textContent).toBe('3D anatomy');
    expect(screen.getByTestId('biomech-armwrestling-mode-match').textContent).toBe('Table match');
    expect(container.textContent ?? '').not.toMatch(CYR);
    expect(screen.getByTestId('armw-technique-detail').textContent).toContain('Hook (hook)');

    fireEvent.click(screen.getByTestId('armw-technique-toproll'));
    expect(container.textContent ?? '').not.toMatch(CYR);
    fireEvent.click(screen.getByTestId('armw-technique-press'));
    expect(container.textContent ?? '').not.toMatch(CYR);

    for (const wp of WEAK_POINTS) {
      fireEvent.click(screen.getByTestId(`armw-wp-${wp}`));
      expect(container.textContent ?? '', wp).not.toMatch(CYR);
    }

    fireEvent.change(screen.getByTestId('armw-angle-wrist'), { target: { value: '60' } });
    expect(screen.getByTestId('armw-angle-result-cup_start').textContent).toMatch(/outside 0-20°/);
    expect(container.textContent ?? '').not.toMatch(CYR);
    fireEvent.change(screen.getByTestId('armw-angle-elbow'), { target: { value: '100' } });
    expect(screen.getByTestId('armw-angle-result-sup_drag').textContent).toMatch(/within 80-110°/);
    expect(container.textContent ?? '').not.toMatch(CYR);

    for (const id of HUMERUS_IDS) fireEvent.click(screen.getByTestId(`armw-humerus-${id}-pass`));
    expect(screen.getByTestId('armw-humerus-status').textContent).toContain('✓ Checklist passed: 5/5');
    expect(container.textContent ?? '').not.toMatch(CYR);
    fireEvent.click(screen.getByTestId('armw-humerus-axis-fail'));
    const stopped = screen.getByTestId('armw-humerus-status').textContent ?? '';
    expect(stopped).toContain('broken arm position');
    expect(stopped).toContain('Axis intact');
    expect(container.textContent ?? '').not.toMatch(CYR);
  });

  it('ES: справочник, техники, слабые точки, углы и humerus-чек-лист на испанском без кириллицы', () => {
    setArmLang('es');
    const { container } = render(<BiomechanicsArmwrestlingPanel />);
    expect(screen.getByTestId('biomech-armwrestling-mode-guide').textContent).toBe('Guía');
    expect(screen.getByTestId('biomech-armwrestling-mode-3d').textContent).toBe('Anatomía 3D');
    expect(screen.getByTestId('biomech-armwrestling-mode-match').textContent).toBe('Combate de mesa');
    expect(container.textContent ?? '').toContain('PULSO · BIOMECÁNICA DE LA MESA');
    expect(container.textContent ?? '').toContain('Vectores, palancas y técnica');
    expect(screen.getByTestId('biomech-armwrestling-panel').getAttribute('aria-label')).toBe(
      'Pulso: biomecánica de la mesa',
    );
    expect(screen.getByTestId('armw-technique-detail').textContent).toContain('Gancho (hook)');
    expect(container.textContent ?? '').not.toMatch(CYR);

    fireEvent.click(screen.getByTestId('armw-technique-toproll'));
    expect(screen.getByTestId('armw-technique-detail').textContent).toContain('Volteo (toproll)');
    expect(container.textContent ?? '').not.toMatch(CYR);
    fireEvent.click(screen.getByTestId('armw-technique-press'));
    expect(screen.getByTestId('armw-technique-detail').textContent).toContain('Presión (press)');
    expect(container.textContent ?? '').not.toMatch(CYR);

    for (const wp of WEAK_POINTS) {
      fireEvent.click(screen.getByTestId(`armw-wp-${wp}`));
      expect(container.textContent ?? '', wp).not.toMatch(CYR);
    }

    fireEvent.change(screen.getByTestId('armw-angle-wrist'), { target: { value: '60' } });
    expect(screen.getByTestId('armw-angle-result-cup_start').textContent).toMatch(/fuera de 0-20°/);
    expect(container.textContent ?? '').not.toMatch(CYR);
    fireEvent.change(screen.getByTestId('armw-angle-elbow'), { target: { value: '100' } });
    expect(screen.getByTestId('armw-angle-result-sup_drag').textContent).toMatch(/dentro de 80-110°/);
    expect(container.textContent ?? '').not.toMatch(CYR);

    for (const id of HUMERUS_IDS) fireEvent.click(screen.getByTestId(`armw-humerus-${id}-pass`));
    expect(screen.getByTestId('armw-humerus-status').textContent).toContain('✓ Lista superada: 5/5');
    expect(container.textContent ?? '').not.toMatch(CYR);
    fireEvent.click(screen.getByTestId('armw-humerus-axis-fail'));
    const stopped = screen.getByTestId('armw-humerus-status').textContent ?? '';
    expect(stopped).toContain('postura de brazo rota');
    expect(stopped).toContain('Eje intacto');
    expect(container.textContent ?? '').not.toMatch(CYR);
  });

  it('следует глобальному setLocale(en) без ARM-переопределения и реактивно меняет язык RU → ES → EN → RU', () => {
    setLocale('en');
    const { container } = render(<BiomechanicsArmwrestlingPanel />);
    expect(screen.getByTestId('biomech-armwrestling-mode-guide').textContent).toBe('Guide');
    expect(container.textContent ?? '').not.toMatch(CYR);
    cleanup();

    setLocale('ru');
    const second = render(<BiomechanicsArmwrestlingPanel />);
    expect(screen.getByTestId('biomech-armwrestling-mode-guide').textContent).toBe('Справочник');
    expect(screen.getByTestId('armw-technique-detail').textContent).toContain('Крюк (hook)');
    act(() => setArmLang('es'));
    expect(screen.getByTestId('biomech-armwrestling-mode-guide').textContent).toBe('Guía');
    expect(screen.getByTestId('armw-technique-detail').textContent).toContain('Gancho (hook)');
    expect(second.container.textContent ?? '').not.toMatch(CYR);
    act(() => setArmLang('en'));
    expect(screen.getByTestId('biomech-armwrestling-mode-guide').textContent).toBe('Guide');
    expect(second.container.textContent ?? '').not.toMatch(CYR);
    act(() => setArmLang('ru'));
    expect(screen.getByTestId('biomech-armwrestling-mode-guide').textContent).toBe('Справочник');
    expect(screen.getByTestId('armw-technique-detail').textContent).toContain('Крюк (hook)');
  });
});

describe('BiomechanicsArmAnatomy3D: ARM-язык RU/EN/ES', () => {
  it('EN: прежние EN-подписи, без кириллицы в группах и детальном режиме', () => {
    setArmLang('en');
    const { container } = render(<BiomechanicsArmAnatomy3D initialTechnique="press" />);
    const root = container.querySelector('[data-arm="arm-anatomy-3d"]') as HTMLElement;
    const text = root.textContent ?? '';
    expect(text).toContain('Arm 3D anatomy');
    expect(text).toContain('Hook');
    expect(text).toContain('Toproll');
    expect(text).toContain('Press');
    expect(text).toContain('Right');
    expect(text).toContain('Left');
    expect(text).toContain('Male');
    expect(text).toContain('Female');
    expect(text).toContain('Highlighted groups');
    expect(text).toContain('Deltoid (Shoulder) (R)');
    expect(text).toContain('Abdominal Wall Muscles');
    expect(text).toContain('not a diagnosis');
    expect(text).not.toMatch(CYR);
    expect(container.innerHTML).not.toMatch(CYR);

    fireEvent.click(root.querySelector('[data-mode="muscles"]') as HTMLElement);
    const mtext = root.textContent ?? '';
    expect(mtext).toContain('Muscles (detailed)');
    expect(mtext).toContain('Highlighted muscles');
    expect(mtext).not.toMatch(CYR);
  });

  it('ES: испанские подписи, без кириллицы в группах и детальном режиме', () => {
    setArmLang('es');
    const { container } = render(<BiomechanicsArmAnatomy3D initialTechnique="press" />);
    const root = container.querySelector('[data-arm="arm-anatomy-3d"]') as HTMLElement;
    const text = root.textContent ?? '';
    expect(text).toContain('Anatomía 3D del brazo');
    expect(text).toContain('Gancho (inside)');
    expect(text).toContain('Volteo (outside)');
    expect(text).toContain('Presión (press)');
    expect(text).toContain('Derecha');
    expect(text).toContain('Izquierda');
    expect(text).toContain('Hombre');
    expect(text).toContain('Mujer');
    expect(text).toContain('Grupos resaltados');
    expect(text).toContain('Deltoides (derecha)');
    expect(text).toContain('Músculos abdominales');
    expect(text).toContain('no es diagnóstico');
    expect(text).not.toMatch(CYR);
    expect(container.innerHTML).not.toMatch(CYR);
    cleanup();

    const second = render(<BiomechanicsArmAnatomy3D />);
    const root2 = second.container.querySelector('[data-arm="arm-anatomy-3d"]') as HTMLElement;
    expect(root2.textContent ?? '').toContain('Grupos resaltados');
    fireEvent.click(root2.querySelector('[data-mode="muscles"]') as HTMLElement);
    const mtext = root2.textContent ?? '';
    expect(mtext).toContain('Músculos (detallado)');
    expect(mtext).toContain('Músculos resaltados');
    expect(mtext).toContain('Bíceps braquial — cabeza larga');
    expect(mtext).not.toMatch(CYR);
  });

  it('реактивно переключает язык RU → ES → EN → RU', () => {
    const { container } = render(<BiomechanicsArmAnatomy3D />);
    const root = container.querySelector('[data-arm="arm-anatomy-3d"]') as HTMLElement;
    expect(root.textContent ?? '').toContain('3D-анатомия руки');
    expect(root.textContent ?? '').toContain('Подсвеченные группы');
    act(() => setArmLang('es'));
    expect(root.textContent ?? '').toContain('Anatomía 3D del brazo');
    expect(root.textContent ?? '').toContain('Grupos resaltados');
    expect(root.textContent ?? '').not.toContain('3D-анатомия руки');
    expect(root.textContent ?? '').not.toMatch(CYR);
    act(() => setArmLang('en'));
    expect(root.textContent ?? '').toContain('Arm 3D anatomy');
    expect(root.textContent ?? '').not.toMatch(CYR);
    act(() => setArmLang('ru'));
    expect(root.textContent ?? '').toContain('3D-анатомия руки');
    expect(root.textContent ?? '').not.toContain('Arm 3D anatomy');
    expect(root.textContent ?? '').toContain('Правая');
  });
});
