import React from 'react';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import * as THREE from 'three';
import { BiomechanicsMotionSim } from '../BiomechanicsMotionSim';
import { setLocale } from '../BiomechanicsI18n';
import { MOTION_MUSCLE_NOTE_EN, motionMuscleNoteEn, motionSimulationErrorEn } from '../biomechanics-motion-en';
import { computeFullBodyPose, FULLBODY_RIG_BONES } from '../BiomechanicsFullBody3D';
import {
  FULL_BODY_REGIONS,
  simulateFullBodyCurve,
  summarizeFullBodyDynamics,
  summarizeFullBodyFrame,
  summarizeFullBodyGravity,
  summarizeFullBodyKinematics,
} from '../../../../engines/biomechanics/full-body';
import rawSpec from '../../../../data/biomechanics/motion-sim/straight-punch.spec.json';
import rawSquatSpec from '../../../../data/biomechanics/motion-sim/barbell-back-squat.spec.json';
import rawStepUpSpec from '../../../../data/biomechanics/motion-sim/step-up.spec.json';
import { normalizeAnthropometry } from '../../../../engines/biomechanics/anthropometry';
import rawManifest from '../../../../data/biomechanics/anatomy-rig-manifest.json';
import { MUSCLE_SOURCE_COVERAGE, MUSCLE_SOURCE_SOURCES } from '../../../../engines/biomechanics/muscle-source-registry';

// В jsdom нет WebGL: интеграционный тест Hub не должен падать на 3D-сцене (она деградирует в fallback).
// BiomechanicsLabHub импортируется динамически внутри Hub-теста, чтобы остальные тесты компонента
// не зависели от промежуточного состояния соседних файлов 3D-вьюера.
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

// Управляемый сбой движка только для UI-теста ветки simulation.error (по умолчанию false —
// остальные тесты идут на реальном simulateFullBodyCurve; флаг сбрасывается в afterEach/finally).
const fullBodySimMock = vi.hoisted(() => ({ throwOnSimulate: false }));

vi.mock('../../../../engines/biomechanics/full-body', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../engines/biomechanics/full-body')>();
  return {
    ...actual,
    simulateFullBodyCurve: (...args: Parameters<typeof actual.simulateFullBodyCurve>) => {
      if (fullBodySimMock.throwOnSimulate) throw new Error('FullBodyMotionSpec невалидна: тест');
      return actual.simulateFullBodyCurve(...args);
    },
  };
});

// Захват props.locale, которые Motion Studio передаёт в HQ-сцену BiomechanicsOpenAnatomy3D
// (регрессия EN: без locale в EN оставались RU badge/hint/ready-pill/labels). По умолчанию
// обёртка рендерит настоящий компонент (jsdom-фолбэк сохраняется), захват включается только в тесте.
const openAnatomyCapture = vi.hoisted(() => ({ enabled: false, locales: [] as Array<string | undefined> }));

vi.mock('../BiomechanicsOpenAnatomy3D', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../BiomechanicsOpenAnatomy3D')>();
  const ReactMod = await import('react');
  const ReactLib = (ReactMod.default ?? ReactMod) as typeof import('react');
  return {
    ...actual,
    BiomechanicsOpenAnatomy3D: (props: Parameters<typeof actual.BiomechanicsOpenAnatomy3D>[0]) => {
      if (!openAnatomyCapture.enabled) return ReactLib.createElement(actual.BiomechanicsOpenAnatomy3D, props);
      openAnatomyCapture.locales.push(props.locale);
      ReactLib.useEffect(() => {
        props.onUnavailable?.('jsdom test unavailable');
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, []);
      return null;
    },
  };
});

function phaseButtons(container: HTMLElement): HTMLButtonElement[] {
  return Array.from(container.querySelectorAll('[data-motion-phase-pct]')) as HTMLButtonElement[];
}

describe('BiomechanicsMotionSim — полное тело (35 суставов / 107 пучков, только тяга PULL)', () => {
  it('renders counters 35/107/8, 6 phases, HUD, declared joints table, muscles with PULL and the 2D projection', () => {
    const { container } = render(<BiomechanicsMotionSim />);

    expect(screen.getByTestId('biomech-motion-sim')).toBeTruthy();

    // Счётчики каталога и покрытие тела 8/8; поддержка движка и modelNote/дисклеймер.
    const catalog = screen.getByTestId('motion-catalog').textContent ?? '';
    expect(catalog).toMatch(/35\/107/);
    expect(catalog).toMatch(/8\/8/);
    expect(screen.getByTestId('motion-engine-support').textContent).toMatch(/Движок/);
    const note = screen.getByTestId('motion-model-note').textContent ?? '';
    expect(note).toMatch(/не диагноз/);
    expect(note).toMatch(/не медицинская/);

    // Шапка: хлебные крошки и чипы-метрики (35 суставов · 65 DOF, 107 пучков, FULL_BODY, PULL-only).
    const root = screen.getByTestId('biomech-motion-sim');
    expect(root.textContent).toMatch(/Каталог движений/);
    expect(root.textContent).toMatch(/FULL_BODY/);
    expect(root.textContent).toMatch(/PULL-only/);
    expect(root.textContent).toMatch(/35 суставов · 65 DOF/);
    expect(root.textContent).toMatch(/107 пучков/);
    expect(root.textContent).toMatch(/8\/8 регионов/);

    // 6 фаз из спецификации; выбор фазы кнопками.
    const buttons = phaseButtons(container);
    expect(buttons.length).toBe(6);
    expect(buttons[0].textContent).toContain('Стойка/защита');

    // HUD фазы: aria-live (на самом HUD или на вложенном live-регионе), текущая фаза и процент.
    const hud = screen.getByTestId('motion-phase');
    const liveRegion = hud.getAttribute('aria-live') === 'polite' ? hud : hud.querySelector('[aria-live="polite"]');
    expect(liveRegion).not.toBeNull();
    expect(hud.textContent).toContain('Стойка/защита');
    expect(hud.textContent).toContain('0%');
    expect(buttons[0].getAttribute('aria-pressed')).toBe('true');

    // Таблица/HUD углов заявленных суставов/DOF с пометкой extension.
    const ankle = screen.getByTestId('motion-angle-ANKLE-dorsiflexion_plantarflexion');
    const elbow = screen.getByTestId('motion-angle-ELBOW-flexion_extension');
    const thoracic = screen.getByTestId('motion-angle-THORACIC_SPINE-axial_rotation');
    expect(ankle.textContent).toMatch(/ANKLE/);
    expect(ankle.textContent).toMatch(/engine/);
    expect(elbow.textContent).toMatch(/ELBOW/);
    expect(thoracic.textContent).toMatch(/THORACIC_SPINE/);
    expect(thoracic.textContent).toMatch(/extension/);
    expect(container.querySelectorAll('[data-testid^="motion-angle-"]').length).toBe(20);

    // Мышцы: заявленные пучки, tensionNorm/режим/source и направление тяги PULL.
    const glute = screen.getByTestId('motion-muscle-gluteus_maximus_superior');
    expect(glute.textContent).toMatch(/gluteus_maximus_superior/);
    expect(glute.textContent).toMatch(/tensionNorm/);
    expect(glute.textContent).toMatch(/режим:/);
    expect(glute.textContent).toMatch(/source:/);
    expect(glute.textContent).toMatch(/PULL/);
    expect(glute.textContent).toMatch(/тянет origin ← insertion/);
    const muscleRows = container.querySelectorAll(
      '[data-testid^="motion-muscle-"]:not([data-testid^="motion-muscle-source"])',
    );
    expect(muscleRows.length).toBeGreaterThanOrEqual(20);
    expect(muscleRows.length).toBe(31);
    expect(container.textContent).toMatch(/pullOnly = true/);
    expect(container.textContent).toMatch(/толкающих мышц нет/);

    // 2D-проекция: role="img" + aria-label, линии кинематической цепи и точки суставов; не 3D-рендер.
    const svg = container.querySelector('svg[role="img"]') as SVGElement | null;
    expect(svg).not.toBeNull();
    expect(svg!.getAttribute('aria-label')).toMatch(/не медицинская диагностика/);
    expect(svg!.querySelectorAll('line').length).toBeGreaterThan(0);
    expect(svg!.querySelectorAll('circle').length).toBeGreaterThan(0);
    // Бюджет узлов сцены (35 узлов-суставов × LEFT/RIGHT, сегменты-кости, линии тяги, плашки) и один aria-live.
    expect(svg!.querySelectorAll('*').length).toBeLessThanOrEqual(380);
    expect(svg!.querySelectorAll('*').length).toBeGreaterThan(200);
    expect(container.querySelectorAll('[aria-live]').length).toBe(1);
    expect(container.textContent).toMatch(/Проекция модели, не медицинская диагностика/);
    expect(container.textContent).toMatch(/не 3D-рендер/);

    // 3D-сцена по умолчанию: в jsdom WebGL недоступен → честный SVG-фолбэк Motion Studio (не 3D-канвас).
    expect(screen.getByTestId('motion-stage').getAttribute('data-scene')).toBe('svg-fallback');
    expect(screen.queryByTestId('motion-3d-stage')).toBeNull();
    expect(screen.getByTestId('motion-scene-note').textContent).toMatch(/не 3D-рендер/);

    // Никаких внешних URL/CDN — всё офлайн.
    expect(container.innerHTML).not.toMatch(/https?:\/\//i);
  });

  it('slider and phase click change the current phase and joint angles', () => {
    const { container } = render(<BiomechanicsMotionSim />);
    const slider = screen.getByTestId('motion-slider') as HTMLInputElement;
    const hud = screen.getByTestId('motion-phase');
    const elbow = screen.getByTestId('motion-angle-ELBOW-flexion_extension');
    const thoracic = screen.getByTestId('motion-angle-THORACIC_SPINE-axial_rotation');

    const elbowAtStart = elbow.textContent;
    const thoracicAtStart = thoracic.textContent;
    const hudAtStart = hud.textContent;

    fireEvent.change(slider, { target: { value: '75' } });
    expect(slider.value).toBe('75');
    expect(hud.textContent).toContain('75%');
    expect(hud.textContent).toContain('Разгибание локтя и контакт');
    expect(hud.textContent).not.toBe(hudAtStart);
    expect(elbow.textContent).not.toBe(elbowAtStart);

    const buttons = phaseButtons(container);
    const shoulderDrive = buttons.find((b) => b.getAttribute('data-motion-phase-pct') === '55');
    expect(shoulderDrive).toBeTruthy();
    fireEvent.click(shoulderDrive!);
    expect(slider.value).toBe('55');
    expect(hud.textContent).toContain('55%');
    expect(hud.textContent).toContain('Лопатка/плечо/локоть вперёд');
    expect(shoulderDrive!.getAttribute('aria-pressed')).toBe('true');
    expect(buttons[0].getAttribute('aria-pressed')).toBe('false');
    expect(thoracic.textContent).not.toBe(thoracicAtStart);
  });

  it('Play/Pause toggles aria-pressed, advances the phase while playing and stops on pause/unmount', () => {
    vi.useFakeTimers();
    try {
      const { container, unmount } = render(<BiomechanicsMotionSim />);
      const play = screen.getByTestId('motion-play') as HTMLButtonElement;
      const slider = screen.getByTestId('motion-slider') as HTMLInputElement;

      expect(play.getAttribute('aria-pressed')).toBe('false');
      expect(play.textContent).toContain('Воспроизвести');
      expect(Number(slider.value)).toBe(0);

      fireEvent.click(play);
      expect(play.getAttribute('aria-pressed')).toBe('true');
      expect(play.textContent).toContain('Пауза');
      expect(play.getAttribute('aria-label')).toContain('Пауза');

      act(() => {
        vi.advanceTimersByTime(300);
      });
      expect(Number(slider.value)).toBeGreaterThan(0);

      fireEvent.click(play);
      expect(play.getAttribute('aria-pressed')).toBe('false');
      expect(play.textContent).toContain('Воспроизвести');
      const frozen = Number(slider.value);
      act(() => {
        vi.advanceTimersByTime(300);
      });
      expect(Number(slider.value)).toBe(frozen);

      // Скорость переключается и не ломает рендер.
      const speed = container.querySelector('[data-testid="motion-speed-1"]') as HTMLButtonElement;
      expect(speed).not.toBeNull();
      fireEvent.click(speed);
      expect(speed.getAttribute('aria-pressed')).toBe('true');

      // Размонтирование во время воспроизведения не оставляет таймеров/ошибок.
      fireEvent.click(play);
      expect(play.getAttribute('aria-pressed')).toBe('true');
      unmount();
      act(() => {
        vi.advanceTimersByTime(300);
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not auto-play under prefers-reduced-motion and keeps manual controls usable', () => {
    const original = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: query.includes('prefers-reduced-motion'),
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
    try {
      render(<BiomechanicsMotionSim />);
      const play = screen.getByTestId('motion-play');
      expect(play.getAttribute('aria-pressed')).toBe('false');
      expect(screen.getByText(/prefers-reduced-motion/)).toBeTruthy();
      fireEvent.click(play);
      expect(play.getAttribute('aria-pressed')).toBe('true');
    } finally {
      window.matchMedia = original;
    }
  });

  it('switches tabs with aria-selected/hidden panels and Arrow/Home/End keyboard navigation', () => {
    const { container } = render(<BiomechanicsMotionSim />);
    const tablist = screen.getByRole('tablist');
    const tabs = Array.from(container.querySelectorAll('[role="tab"]')) as HTMLButtonElement[];
    expect(tabs.length).toBe(5);
    expect(tabs.map((t) => t.textContent)).toEqual(['Сводка', 'Пучки (31)', 'Суставы (20)', 'Кривые', 'Методика']);
    expect(tabs[0].getAttribute('aria-selected')).toBe('true');
    expect(screen.getByTestId('motion-panel-summary').hidden).toBe(false);
    expect(screen.getByTestId('motion-panel-muscles').hidden).toBe(true);
    expect(screen.getByTestId('motion-panel-joints').hidden).toBe(true);
    expect(screen.getByTestId('motion-panel-curves').hidden).toBe(true);
    expect(screen.getByTestId('motion-panel-method').hidden).toBe(true);

    // aria-controls / aria-labelledby связывают таб и панель.
    const ctrl = tabs[1].getAttribute('aria-controls') as string;
    const panel = document.getElementById(ctrl);
    expect(panel?.getAttribute('role')).toBe('tabpanel');
    expect(panel?.getAttribute('aria-labelledby')).toBe(tabs[1].id);
    expect(panel?.getAttribute('data-testid')).toBe('motion-panel-muscles');

    fireEvent.click(tabs[1]);
    expect(tabs[1].getAttribute('aria-selected')).toBe('true');
    expect(tabs[0].getAttribute('aria-selected')).toBe('false');
    expect(screen.getByTestId('motion-panel-muscles').hidden).toBe(false);
    expect(screen.getByTestId('motion-panel-summary').hidden).toBe(true);

    // Клавиатура: ArrowRight → Суставы, End → Методика, Home → Сводка, ArrowLeft → Методика (зациклено).
    fireEvent.keyDown(tablist, { key: 'ArrowRight' });
    expect(tabs[2].getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(tabs[2]);
    fireEvent.keyDown(tablist, { key: 'End' });
    expect(tabs[4].getAttribute('aria-selected')).toBe('true');
    expect(screen.getByTestId('motion-panel-method').hidden).toBe(false);
    fireEvent.keyDown(tablist, { key: 'Home' });
    expect(tabs[0].getAttribute('aria-selected')).toBe('true');
    expect(screen.getByTestId('motion-panel-summary').hidden).toBe(false);
    fireEvent.keyDown(tablist, { key: 'ArrowLeft' });
    expect(tabs[4].getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(tabs[4]);
  });

  it('selects a muscle from the list and reflects it in the summary and highlighted scene pull', () => {
    const { container } = render(<BiomechanicsMotionSim />);
    const glute = screen.getByTestId('motion-muscle-gluteus_maximus_superior');
    const triceps = screen.getByTestId('motion-muscle-triceps_brachii_lateralis');
    expect(glute.getAttribute('aria-pressed')).toBe('true');
    expect(triceps.getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByTestId('motion-selected-muscle').textContent).toContain('gluteus_maximus_superior');
    expect(container.querySelector('[data-selected-pull="gluteus_maximus_superior"]')).not.toBeNull();

    fireEvent.click(triceps);
    expect(triceps.getAttribute('aria-pressed')).toBe('true');
    expect(glute.getAttribute('aria-pressed')).toBe('false');
    const card = screen.getByTestId('motion-selected-muscle').textContent ?? '';
    expect(card).toContain('triceps_brachii_lateralis');
    expect(card).toMatch(/activationNorm/);
    expect(card).toMatch(/tensionNorm/);
    expect(card).toMatch(/\d\.\d{2}/);
    expect(card).toMatch(/PULL · тянет origin ← insertion/);
    expect(container.querySelector('[data-selected-pull="triceps_brachii_lateralis"]')).not.toBeNull();
    expect(container.querySelector('[data-selected-pull="gluteus_maximus_superior"]')).toBeNull();
  });

  it('selects a joint from the table, highlights it on the scene and syncs the curve select', () => {
    const { container } = render(<BiomechanicsMotionSim />);
    fireEvent.click(screen.getByTestId('motion-tab-joints'));
    const kneeRow = screen.getByTestId('motion-angle-KNEE-flexion_extension');
    const kneeBtn = screen.getByTestId('motion-joint-btn-KNEE-flexion_extension') as HTMLButtonElement;
    expect(kneeBtn.getAttribute('aria-pressed')).toBe('false');
    expect(kneeRow.textContent).toMatch(/170°/);
    expect(container.querySelector('[data-selected-joint="KNEE"]')).toBeNull();

    fireEvent.click(kneeBtn);
    expect(kneeBtn.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('motion-selected-joint').textContent).toMatch(/KNEE/);
    expect(screen.getByTestId('motion-selected-joint').textContent).toMatch(/170°/);
    expect(container.querySelector('[data-selected-joint="KNEE"]')).not.toBeNull();
    expect(container.querySelector('[data-joint-ring="KNEE"]')).not.toBeNull();
    expect(container.querySelector('[data-label-plate="KNEE"]')).not.toBeNull();
    expect((screen.getByTestId('motion-curve-select') as HTMLButtonElement).getAttribute('data-value')).toBe(
      'KNEE.flexion_extension',
    );
  });

  it('curve chart renders real joint angles and updates when another joint.dof is selected', () => {
    const { container } = render(<BiomechanicsMotionSim />);
    fireEvent.click(screen.getByTestId('motion-tab-curves'));
    const trigger = screen.getByTestId('motion-curve-select') as HTMLButtonElement;
    // Нативного <select> в Motion Studio нет (APK-правило): кастомный combobox на кнопке + role="listbox".
    expect(container.querySelector('select')).toBeNull();
    expect(trigger.tagName).toBe('BUTTON');
    expect(trigger.getAttribute('role')).toBe('combobox');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(trigger.getAttribute('data-value')).toBe('ANKLE.dorsiflexion_plantarflexion');
    const chartInitial = screen.getByTestId('motion-curve-chart');
    expect(chartInitial.getAttribute('role')).toBe('img');
    expect(chartInitial.getAttribute('aria-label')).toMatch(/ANKLE\.dorsiflexion_plantarflexion/);
    expect(chartInitial.getAttribute('data-curve-key')).toBe('ANKLE.dorsiflexion_plantarflexion');
    expect(chartInitial.getAttribute('data-curve-min')).toBe('95');
    expect(chartInitial.getAttribute('data-curve-max')).toBe('110');
    expect(screen.getByTestId('motion-curve-path').getAttribute('d')).toBeTruthy();
    expect(screen.getByTestId('motion-curve-current').textContent).toContain('110°');
    fireEvent.click(trigger);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    const listbox = screen.getByTestId('motion-curve-listbox');
    expect(listbox.getAttribute('role')).toBe('listbox');
    const options = Array.from(listbox.querySelectorAll('[role="option"]')) as HTMLButtonElement[];
    expect(options.length).toBe(20);
    expect(options[0].getAttribute('aria-selected')).toBe('true');
    const pickCurve = (key: string) => {
      fireEvent.click(trigger);
      fireEvent.click(screen.getByTestId(`motion-curve-option-${key}`));
    };
    fireEvent.click(screen.getByTestId('motion-curve-option-ELBOW.flexion_extension'));
    expect(trigger.getAttribute('data-value')).toBe('ELBOW.flexion_extension');
    expect(screen.queryByTestId('motion-curve-listbox')).toBeNull();
    const chart = screen.getByTestId('motion-curve-chart');
    expect(chart.getAttribute('data-curve-key')).toBe('ELBOW.flexion_extension');
    expect(chart.getAttribute('data-curve-min')).toBe('15');
    expect(chart.getAttribute('data-curve-max')).toBe('120');
    expect(chart.getAttribute('aria-label')).toMatch(/ELBOW\.flexion_extension/);
    expect(chart.getAttribute('aria-label')).toMatch(/диапазон 15°…120°/);
    expect(screen.getByTestId('motion-curve-current').textContent).toContain('120°');

    // Другая форма кривой (не симметричная V) даёт другую линию графика.
    const pathElbow = screen.getByTestId('motion-curve-path').getAttribute('d');
    pickCurve('HIP.internal_external_rotation');
    const pathHip = screen.getByTestId('motion-curve-path').getAttribute('d');
    expect(pathHip).not.toBe(pathElbow);
    expect(screen.getByTestId('motion-curve-current').textContent).toContain('0°');

    // График синхронизируется с фазой: на 75% угол локтя 67.5°.
    pickCurve('ELBOW.flexion_extension');
    fireEvent.change(screen.getByTestId('motion-slider'), { target: { value: '75' } });
    expect(screen.getByTestId('motion-curve-current').textContent).toContain('67.5°');
  });

  it('curve combobox supports keyboard navigation (Arrow/Home/End/Escape) without a native select', () => {
    render(<BiomechanicsMotionSim />);
    fireEvent.click(screen.getByTestId('motion-tab-curves'));
    const trigger = screen.getByTestId('motion-curve-select') as HTMLButtonElement;
    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    const listbox = screen.getByTestId('motion-curve-listbox');
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    // Фокус автоматически на активной опции.
    const active = document.activeElement as HTMLButtonElement;
    expect(active.getAttribute('role')).toBe('option');
    expect(active.getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(listbox, { key: 'ArrowDown' });
    const next = document.activeElement as HTMLButtonElement;
    expect(next).not.toBe(active);
    expect(next.getAttribute('role')).toBe('option');
    fireEvent.keyDown(listbox, { key: 'End' });
    expect((document.activeElement as HTMLButtonElement).getAttribute('data-testid')).toContain('motion-curve-option-');
    fireEvent.keyDown(listbox, { key: 'Escape' });
    expect(screen.queryByTestId('motion-curve-listbox')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('scene tools toggle labels/pull/CoM/grid and zoom changes the SVG viewBox', () => {
    const { container } = render(<BiomechanicsMotionSim />);
    const svg = screen.getByTestId('motion-svg');
    expect(svg.getAttribute('viewBox')).toBe('0 0 600 460');
    expect(container.querySelectorAll('[data-label-plate]').length).toBe(7);
    expect(container.querySelectorAll('[data-pull-line]').length).toBe(31);
    expect(container.querySelector('[data-com="true"]')).not.toBeNull();
    expect(container.querySelector('[data-scene-grid="true"]')).not.toBeNull();

    const labelsBtn = screen.getByTestId('motion-toggle-labels');
    fireEvent.click(labelsBtn);
    expect(labelsBtn.getAttribute('aria-pressed')).toBe('false');
    expect(container.querySelectorAll('[data-label-plate]').length).toBe(0);
    fireEvent.click(labelsBtn);
    expect(labelsBtn.getAttribute('aria-pressed')).toBe('true');
    expect(container.querySelectorAll('[data-label-plate]').length).toBe(7);

    const pullBtn = screen.getByTestId('motion-toggle-pull');
    fireEvent.click(pullBtn);
    expect(pullBtn.getAttribute('aria-pressed')).toBe('false');
    expect(container.querySelectorAll('[data-pull-line]').length).toBe(0);
    expect(screen.getByTestId('motion-pull-counter').textContent).toContain('линий: 0');
    fireEvent.click(pullBtn);
    expect(container.querySelectorAll('[data-pull-line]').length).toBe(31);

    const comBtn = screen.getByTestId('motion-toggle-com');
    fireEvent.click(comBtn);
    expect(comBtn.getAttribute('aria-pressed')).toBe('false');
    expect(container.querySelector('[data-com="true"]')).toBeNull();

    const gridBtn = screen.getByTestId('motion-toggle-grid');
    fireEvent.click(gridBtn);
    expect(gridBtn.getAttribute('aria-pressed')).toBe('false');
    expect(container.querySelector('[data-scene-grid="true"]')).toBeNull();

    fireEvent.click(screen.getByTestId('motion-zoom-in'));
    const vb1 = (screen.getByTestId('motion-svg').getAttribute('viewBox') ?? '').split(' ').map(Number);
    expect(vb1[2]).toBeLessThan(600);
    expect(vb1[2]).toBeGreaterThan(400);
    fireEvent.click(screen.getByTestId('motion-zoom-out'));
    expect(screen.getByTestId('motion-svg').getAttribute('viewBox')).toBe('0 0 600 460');
    fireEvent.click(screen.getByTestId('motion-zoom-in'));
    fireEvent.click(screen.getByTestId('motion-zoom-in'));
    const vb2 = (screen.getByTestId('motion-svg').getAttribute('viewBox') ?? '').split(' ').map(Number);
    expect(vb2[2]).toBeLessThan(vb1[2]);
    fireEvent.click(screen.getByTestId('motion-zoom-fit'));
    expect(screen.getByTestId('motion-svg').getAttribute('viewBox')).toBe('0 0 600 460');
  });

  it('pull threshold filters scene lines and the counter matches rendered pull lines', () => {
    const { container } = render(<BiomechanicsMotionSim />);
    const counter = screen.getByTestId('motion-pull-counter');
    const threshold = screen.getByTestId('motion-pull-threshold') as HTMLInputElement;
    expect(threshold.value).toBe('0');
    expect(counter.textContent).toContain('линий: 31');
    expect(container.querySelectorAll('[data-pull-line]').length).toBe(31);

    fireEvent.change(threshold, { target: { value: '0.5' } });
    expect(threshold.value).toBe('0.5');
    const lines = container.querySelectorAll('[data-pull-line]').length;
    expect(lines).toBeGreaterThan(0);
    expect(lines).toBeLessThan(31);
    expect(counter.textContent).toContain(`линий: ${lines}`);
    expect(threshold.getAttribute('aria-valuetext')).toContain('0.50');
    // Выделенный пучок остаётся на сцене даже ниже порога.
    expect(container.querySelector('[data-selected-pull="gluteus_maximus_superior"]')).not.toBeNull();

    fireEvent.change(threshold, { target: { value: '0' } });
    expect(container.querySelectorAll('[data-pull-line]').length).toBe(31);
    expect(counter.textContent).toContain('линий: 31');
  });

  it('switches projection view (3/4 → Сбоку → Спереди), keeping bilateral geometry inside the viewBox', () => {
    const { container } = render(<BiomechanicsMotionSim />);
    const stage = screen.getByTestId('motion-stage');
    const obliqueBtn = screen.getByTestId('motion-view-oblique');
    const sideBtn = screen.getByTestId('motion-view-side');
    const frontBtn = screen.getByTestId('motion-view-front');
    expect(obliqueBtn.getAttribute('aria-pressed')).toBe('true');
    expect(sideBtn.getAttribute('aria-pressed')).toBe('false');
    expect(frontBtn.getAttribute('aria-pressed')).toBe('false');
    expect(stage.getAttribute('data-view')).toBe('oblique');

    const svg = () => screen.getByTestId('motion-svg');
    const joint = (j: string, side: string) =>
      container.querySelector(`[data-joint="${j}"][data-side="${side}"]`) as SVGCircleElement;
    const cx = (j: string, side: string) => Number(joint(j, side).getAttribute('cx'));

    // 3/4: LEFT/RIGHT разведены (z*0.86), плечи и таз читаются как двусторонние.
    const oblShoulderL = cx('SHOULDER', 'LEFT');
    expect(cx('SHOULDER', 'RIGHT') - oblShoulderL).toBeGreaterThan(10);
    expect(cx('HIP', 'RIGHT') - cx('HIP', 'LEFT')).toBeGreaterThan(5);

    fireEvent.click(frontBtn);
    expect(frontBtn.getAttribute('aria-pressed')).toBe('true');
    expect(obliqueBtn.getAttribute('aria-pressed')).toBe('false');
    expect(stage.getAttribute('data-view')).toBe('front');
    expect(svg().getAttribute('data-view')).toBe('front');
    expect(cx('SHOULDER', 'RIGHT') - cx('SHOULDER', 'LEFT')).toBeGreaterThan(10);
    expect(cx('SHOULDER', 'LEFT')).not.toBeCloseTo(oblShoulderL, 1);

    // Сбоку: u = x → в стойке LEFT/RIGHT накладываются.
    fireEvent.click(sideBtn);
    expect(sideBtn.getAttribute('aria-pressed')).toBe('true');
    expect(frontBtn.getAttribute('aria-pressed')).toBe('false');
    expect(stage.getAttribute('data-view')).toBe('side');
    expect(Math.abs(cx('SHOULDER', 'RIGHT') - cx('SHOULDER', 'LEFT'))).toBeLessThan(0.5);

    // Удар (75%): рука выносится вперёд — в виде сбоку локоть RIGHT правее LEFT.
    fireEvent.change(screen.getByTestId('motion-slider'), { target: { value: '75' } });
    expect(cx('ELBOW', 'RIGHT') - cx('ELBOW', 'LEFT')).toBeGreaterThan(15);

    // Все узлы-суставы остаются внутри viewBox во всех ракурсах.
    for (const v of ['oblique', 'side', 'front']) {
      fireEvent.click(screen.getByTestId(`motion-view-${v}`));
      for (const c of Array.from(container.querySelectorAll('[data-joint]'))) {
        const x = Number(c.getAttribute('cx'));
        const y = Number(c.getAttribute('cy'));
        expect(x).toBeGreaterThanOrEqual(20);
        expect(x).toBeLessThanOrEqual(580);
        expect(y).toBeGreaterThanOrEqual(20);
        expect(y).toBeLessThanOrEqual(440);
      }
    }
  });

  it('draws schematic body segments, halos and selected muscle belly with a callout', () => {
    const { container } = render(<BiomechanicsMotionSim />);
    // Двухслойные сегменты-«кости»: торс, шея, плечи, руки, кисти, бёдра, голени, стопы × LEFT/RIGHT.
    const capsules = container.querySelectorAll('[data-capsule]');
    expect(capsules.length).toBeGreaterThanOrEqual(18);
    expect(container.querySelector('[data-capsule="thigh-LEFT"]')).not.toBeNull();
    expect(container.querySelector('[data-capsule="thigh-RIGHT"]')).not.toBeNull();
    expect(container.querySelector('[data-capsule="torso-thorax"]')).not.toBeNull();
    const body = container.querySelector('.bm-body');
    expect(body!.querySelectorAll('line').length).toBe(capsules.length * 2);
    expect(container.querySelector('[data-body-head="true"]')).not.toBeNull();
    expect(container.querySelector('[data-body-pelvis="true"]')).not.toBeNull();
    expect(container.querySelectorAll('[data-halo]').length).toBe(3);

    // Выделенный пучок: брюшко + осевая линия (data-pull-line) + стрелка + 2 точки + выноска bundleId.
    expect(container.querySelector('[data-pull-belly="gluteus_maximus_superior"]')).not.toBeNull();
    const selectedPull = container.querySelector('[data-selected-pull="gluteus_maximus_superior"]');
    expect(selectedPull).not.toBeNull();
    expect(selectedPull!.querySelector('path')).not.toBeNull();
    expect(selectedPull!.querySelectorAll('circle').length).toBe(2);
    const callout = container.querySelector('[data-muscle-callout="gluteus_maximus_superior"]');
    expect(callout).not.toBeNull();
    expect(callout!.textContent).toContain('gluteus_maximus_superior');
    const calloutRect = callout!.querySelector('rect')!;
    const calloutX = Number(calloutRect.getAttribute('x'));
    const calloutW = Number(calloutRect.getAttribute('width'));
    expect(calloutX).toBeGreaterThanOrEqual(60);
    expect(calloutX + calloutW).toBeLessThanOrEqual(540);

    // При почти нулевом натяжении (фаза 0) брюшко/линия всё равно присутствуют.
    expect((screen.getByTestId('motion-slider') as HTMLInputElement).value).toBe('0');

    // Выбор другого пучка обновляет брюшко и выноску.
    fireEvent.click(screen.getByTestId('motion-muscle-triceps_brachii_lateralis'));
    expect(container.querySelector('[data-pull-belly="triceps_brachii_lateralis"]')).not.toBeNull();
    expect(container.querySelector('[data-muscle-callout="triceps_brachii_lateralis"]')?.textContent).toContain(
      'triceps_brachii_lateralis',
    );
    expect(container.querySelector('[data-pull-belly="gluteus_maximus_superior"]')).toBeNull();

    // Плашки подписей — в полях ≥10% viewBox и не выходят за границы.
    for (const r of Array.from(container.querySelectorAll('[data-label-plate] rect'))) {
      const x = Number(r.getAttribute('x'));
      const y = Number(r.getAttribute('y'));
      const w = Number(r.getAttribute('width'));
      const h = Number(r.getAttribute('height'));
      expect(x).toBeGreaterThanOrEqual(59);
      expect(x + w).toBeLessThanOrEqual(541);
      expect(y).toBeGreaterThanOrEqual(45);
      expect(y + h).toBeLessThanOrEqual(415);
    }
  });

  it('reduces angle plates on narrow screens (compact mode) and keeps the selected joint plate', () => {
    const original = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: query.includes('max-width'),
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
    try {
      const { container } = render(<BiomechanicsMotionSim />);
      expect(screen.getByTestId('motion-stage').getAttribute('data-compact')).toBe('true');
      const plates = Array.from(container.querySelectorAll('[data-label-plate]'));
      expect(plates.length).toBe(4);
      expect(plates.map((p) => p.getAttribute('data-label-plate')).sort()).toEqual([
        'ANKLE',
        'HIP',
        'KNEE',
        'SHOULDER',
      ]);
      // Компактные плашки крупнее по viewBox (крупный SVG-текст через CSS-медиазапрос).
      const compactRect = plates[0].querySelector('rect')!;
      expect(Number(compactRect.getAttribute('width'))).toBe(160);
      expect(Number(compactRect.getAttribute('height'))).toBe(30);

      // Выбранный сустав добавляет плашку с углом (короткое имя только для длинных названий).
      fireEvent.click(screen.getByTestId('motion-tab-joints'));
      fireEvent.click(screen.getByTestId('motion-joint-btn-ELBOW-flexion_extension'));
      expect(container.querySelectorAll('[data-label-plate]').length).toBe(5);
      const elbowPlate = container.querySelector('[data-label-plate="ELBOW"]');
      expect(elbowPlate).not.toBeNull();
      expect(elbowPlate!.textContent).toContain('ELBOW');
      expect(elbowPlate!.textContent).toContain('120°');
    } finally {
      window.matchMedia = original;
    }
  });

  it('defaults to the 3D anatomy HD scene with HQ / Kinematic switch (jsdom degrades to SVG fallback)', () => {
    const { container } = render(<BiomechanicsMotionSim />);
    const stage = screen.getByTestId('motion-stage');
    // Дефолт — 3D-анатомия · HD; в jsdom WebGL недоступен → честный SVG-фолбэк (не подменяем примитивами).
    expect(stage.getAttribute('data-scene-mode')).toBe('hq');
    expect(stage.getAttribute('data-scene')).toBe('svg-fallback');
    expect(screen.queryByTestId('open-anatomy-3d')).toBeNull();
    expect(screen.queryByTestId('open-anatomy-fallback')).toBeNull();
    expect(screen.getByTestId('motion-svg')).toBeTruthy();

    const hq = screen.getByTestId('motion-stage-hq');
    const kin = screen.getByTestId('motion-stage-kinematic');
    expect(hq.getAttribute('aria-pressed')).toBe('true');
    expect(kin.getAttribute('aria-pressed')).toBe('false');
    expect(hq.textContent).toContain('HD Анатомия');
    expect(kin.textContent).toContain('Кинематика');
    const hqTitle = hq.getAttribute('title') ?? '';
    expect(hqTitle).toContain('3D-анатомия');
    expect(hqTitle).not.toMatch(/Open Anatomy|open-anatomy-3d|BodyParts3D|DBCLS|HuBMAP|MakeHuman|CC BY/i);
    expect(container.textContent ?? '').not.toMatch(
      /Open Anatomy|open-anatomy-3d|BodyParts3D|DBCLS|HuBMAP|MakeHuman|CC BY 4\.0|TalkToFit/i,
    );

    // «Кинематика» монтирует прежнюю риггированную схему (в jsdom она тоже деградирует в fallback).
    fireEvent.click(kin);
    expect(kin.getAttribute('aria-pressed')).toBe('true');
    expect(hq.getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByTestId('motion-stage').getAttribute('data-scene-mode')).toBe('kinematic');
    expect(screen.getByTestId('motion-stage').getAttribute('data-scene')).toBe('svg-fallback');
    expect(screen.getByTestId('motion-svg')).toBeTruthy();

    // Обратно HD: переключатель взаимоисключающий (одна сцена за раз).
    fireEvent.click(hq);
    expect(hq.getAttribute('aria-pressed')).toBe('true');
    expect(kin.getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByTestId('motion-stage').getAttribute('data-scene-mode')).toBe('hq');
  });

  it('is embedded into the BiomechanicsLabHub sim section without changing the 7 sections', async () => {
    const { BiomechanicsLabHub } = await import('../BiomechanicsLabHub');
    const { container } = render(<BiomechanicsLabHub />);
    expect(screen.getByTestId('biomechanics-lab-hub')).toBeTruthy();
    expect(screen.getByTestId('biomech-motion-sim')).toBeTruthy();
    for (const s of ['sim', 'video', 'poses', 'anatomy', 'diary', 'optimize', 'match']) {
      expect(container.querySelector(`[data-biomech-section="${s}"]`)).not.toBeNull();
    }
    fireEvent.click(container.querySelector('[data-biomech-section="diary"]')!);
    expect(screen.queryByTestId('biomech-motion-sim')).toBeNull();
    fireEvent.click(container.querySelector('[data-biomech-section="sim"]')!);
    expect(screen.getByTestId('biomech-motion-sim')).toBeTruthy();
  });

  it('renders the 8-region model summary with active counts, mean bars, top-5 bundles and the 0..1 disclaimer', () => {
    const { container } = render(<BiomechanicsMotionSim />);
    const spec = rawSpec as unknown as Parameters<typeof simulateFullBodyCurve>[0];
    const expected = summarizeFullBodyFrame(simulateFullBodyCurve(spec, { stepPct: 1 }).frames[0]);

    const block = screen.getByTestId('motion-region-summary');
    expect(screen.getByTestId('motion-panel-summary').contains(block)).toBe(true);
    expect(screen.getByTestId('motion-region-active-total').textContent).toContain(
      `${expected.activeTotal}/${expected.muscleTotal}`,
    );

    // 8 регионов с русскими подписями, числом активных пучков, средней/макс. модельной активацией.
    const rows = Array.from(container.querySelectorAll('[data-testid^="motion-region-row-"]')) as HTMLElement[];
    expect(rows.length).toBe(8);
    expect(rows.map((r) => r.getAttribute('data-region'))).toEqual([...FULL_BODY_REGIONS]);
    const labelsRu = [
      'голова/шея',
      'корпус',
      'таз',
      'плечевой пояс',
      'верхняя конечность',
      'кисть',
      'нижняя конечность',
      'стопа',
    ];
    rows.forEach((row, i) => {
      const exp = expected.regions[i];
      const label = labelsRu[i];
      expect(row.textContent).toContain(label);
      expect(row.textContent).toContain(FULL_BODY_REGIONS[i]);
      expect(row.getAttribute('data-active-count')).toBe(String(exp.activeCount));
      expect(row.getAttribute('data-muscle-count')).toBe(String(exp.muscleCount));
      expect(row.getAttribute('data-mean-activation')).toBe(exp.meanActivationNorm.toFixed(3));
      expect(row.getAttribute('data-max-activation')).toBe(exp.maxActivationNorm.toFixed(3));
      const meanPct = Math.round(exp.meanActivationNorm * 100);
      const bar = row.querySelector('.bm-bar') as HTMLElement;
      const fill = row.querySelector('.bm-bar-fill') as HTMLElement;
      expect(bar.getAttribute('aria-hidden')).toBe('true');
      expect(fill.style.width).toBe(`${meanPct}%`);
      expect(row.textContent).toContain(`${meanPct}%`);
      expect(row.textContent).toContain(exp.meanActivationNorm.toFixed(3));
      expect(row.querySelector('.bm-num')?.getAttribute('aria-label')).toMatch(/активных пучков/);
      expect(row.querySelector('.bm-muscle-pct')?.getAttribute('aria-label')).toMatch(/средняя модельная активация/);
    });

    // Доступная таблица: имя, заголовки колонок.
    const table = screen.getByTestId('motion-region-table');
    expect(table.tagName).toBe('TABLE');
    expect(table.getAttribute('aria-label')).toMatch(/8 регионам/);
    expect(Array.from(table.querySelectorAll('th')).map((th) => th.textContent)).toEqual([
      'Регион',
      'Активно',
      'Средняя',
      'Макс.',
      'Топ-пучок',
    ]);

    // Топ-5 активных пучков: id + % шкалы 0..1 и tensionNorm, порядок совпадает с движком.
    const topList = screen.getByTestId('motion-top-bundles');
    expect(topList.getAttribute('aria-label')).toMatch(/Топ-5/);
    const topItems = Array.from(container.querySelectorAll('[data-testid^="motion-top-bundle-"]')) as HTMLElement[];
    expect(topItems.length).toBe(expected.topBundles.length);
    expect(topItems.length).toBe(5);
    expected.topBundles.forEach((b, i) => {
      expect(topItems[i].getAttribute('data-bundle-id')).toBe(b.bundleId);
      expect(topItems[i].getAttribute('data-activation')).toBe(b.activationNorm.toFixed(3));
      expect(topItems[i].textContent).toContain(b.bundleId);
      expect(topItems[i].textContent).toContain(`${Math.round(b.activationNorm * 100)}%`);
      expect(topItems[i].textContent).toContain(`tensionNorm ${b.tensionNorm.toFixed(2)}`);
    });

    // Дисклеймер: модельная оценка 0..1, не Ньютоны и не диагноз.
    const note = screen.getByTestId('motion-region-note').textContent ?? '';
    expect(note).toMatch(/Модельная нормированная оценка 0\.\.1/);
    expect(note).toMatch(/не Ньютоны/);
    expect(note).toMatch(/не диагноз/);

    // Сцена остаётся одна (jsdom → честный SVG-фолбэк, без WebGL-канваса).
    expect(container.querySelectorAll('[data-testid="motion-stage"]').length).toBe(1);
    expect(container.querySelectorAll('canvas').length).toBe(0);
    expect(screen.getByTestId('motion-stage').getAttribute('data-scene')).toBe('svg-fallback');
  });

  it('updates the region summary when the phase changes and keeps one scene and the existing tabs intact', () => {
    const { container } = render(<BiomechanicsMotionSim />);
    const spec = rawSpec as unknown as Parameters<typeof simulateFullBodyCurve>[0];
    const curve = simulateFullBodyCurve(spec, { stepPct: 1 });
    const expected0 = summarizeFullBodyFrame(curve.frames[0]);
    const expected55 = summarizeFullBodyFrame(curve.frames[55]);
    const expected75 = summarizeFullBodyFrame(curve.frames[75]);

    const snapshot = () =>
      (Array.from(container.querySelectorAll('[data-testid^="motion-region-row-"]')) as HTMLElement[]).map((row) => ({
        region: row.getAttribute('data-region'),
        active: row.getAttribute('data-active-count'),
        mean: row.getAttribute('data-mean-activation'),
        max: row.getAttribute('data-max-activation'),
      }));
    const topSnapshot = () =>
      (Array.from(container.querySelectorAll('[data-testid^="motion-top-bundle-"]')) as HTMLElement[]).map(
        (item) => `${item.getAttribute('data-bundle-id')}:${item.getAttribute('data-activation')}`,
      );
    const expectedRows = (summary: typeof expected0) =>
      summary.regions.map((r) => ({
        region: r.region,
        active: String(r.activeCount),
        mean: r.meanActivationNorm.toFixed(3),
        max: r.maxActivationNorm.toFixed(3),
      }));

    const before = snapshot();
    const beforeTop = topSnapshot();
    expect(before).toEqual(expectedRows(expected0));
    expect(beforeTop).toEqual(expected0.topBundles.map((b) => `${b.bundleId}:${b.activationNorm.toFixed(3)}`));

    // Слайдер 55%: блок «Сводка» обновляется по новому кадру (фаза + регионы + топ-5).
    fireEvent.change(screen.getByTestId('motion-slider'), { target: { value: '55' } });
    expect(snapshot()).toEqual(expectedRows(expected55));
    expect(topSnapshot()).toEqual(expected55.topBundles.map((b) => `${b.bundleId}:${b.activationNorm.toFixed(3)}`));
    expect(snapshot()).not.toEqual(before);
    expect(topSnapshot()).not.toEqual(beforeTop);
    const blockText = screen.getByTestId('motion-region-summary').textContent ?? '';
    expect(blockText).toContain('55%');
    expect(blockText).toContain('Лопатка/плечо/локоть вперёд');

    // Клик по кнопке фазы 75% тоже обновляет сводку.
    const phase75 = phaseButtons(container).find((b) => b.getAttribute('data-motion-phase-pct') === '75');
    expect(phase75).toBeTruthy();
    fireEvent.click(phase75!);
    expect(snapshot()).toEqual(expectedRows(expected75));
    expect(screen.getByTestId('motion-region-summary').textContent).toContain('75%');

    // Одна сцена, без лишних WebGL-канвасов; табы и переключатель HQ/«Кинематика» не сломаны.
    expect(screen.getAllByTestId('motion-stage').length).toBe(1);
    expect(container.querySelectorAll('canvas').length).toBe(0);
    expect(screen.getAllByTestId('motion-svg').length).toBe(1);
    const tabs = Array.from(container.querySelectorAll('[role="tab"]'));
    expect(tabs.length).toBe(5);
    fireEvent.click(tabs[1]);
    expect(screen.getByTestId('motion-panel-muscles').hidden).toBe(false);
    expect(screen.getByTestId('motion-panel-summary').hidden).toBe(true);
    fireEvent.click(tabs[0]);
    expect(screen.getByTestId('motion-panel-summary').hidden).toBe(false);
    expect(screen.getByTestId('motion-region-summary')).toBeTruthy();
    fireEvent.click(screen.getByTestId('motion-stage-kinematic'));
    expect(screen.getByTestId('motion-stage').getAttribute('data-scene-mode')).toBe('kinematic');
    expect(screen.getAllByTestId('motion-stage').length).toBe(1);
    fireEvent.click(screen.getByTestId('motion-stage-hq'));
    expect(screen.getByTestId('motion-stage').getAttribute('data-scene-mode')).toBe('hq');
  });

  it('renders the static gravity summary (COM path/ΔE + 13 rows in N·m) with the honest model note', () => {
    const { container } = render(<BiomechanicsMotionSim />);
    const spec = rawSpec as unknown as Parameters<typeof simulateFullBodyCurve>[0];
    const expected = summarizeFullBodyGravity(simulateFullBodyCurve(spec, { stepPct: 1 }).frames, undefined);

    const block = screen.getByTestId('motion-gravity-summary');
    expect(screen.getByTestId('motion-panel-summary').contains(block)).toBe(true);

    const comText = screen.getByTestId('motion-gravity-com').textContent ?? '';
    expect(comText).toContain(`путь ${expected.comPathM.toFixed(2)} м`);
    expect(comText).toContain(`размах ${expected.comVerticalRangeM.toFixed(2)} м`);
    expect(comText).toContain(`ΔE ${expected.potentialEnergyRangeJ.toFixed(1)} Дж`);
    expect(comText).toContain(`масса ${expected.bodyMassKg.toFixed(0)} кг`);

    const table = screen.getByTestId('motion-gravity-table');
    expect(table.tagName).toBe('TABLE');
    expect(table.getAttribute('aria-label')).toMatch(/Н·м/);
    expect(table.getAttribute('aria-label')).toMatch(/без инерции/);
    expect(Array.from(table.querySelectorAll('th')).map((th) => th.textContent)).toEqual([
      'Сустав',
      'Макс. момент, Н·м',
      'Фаза',
      'Плечо ЦМ, м',
      'Масса, кг',
    ]);

    const rows = Array.from(container.querySelectorAll('[data-testid^="motion-gravity-row-"]')) as HTMLElement[];
    expect(rows.length).toBe(13);
    expected.joints.forEach((j, i) => {
      const row = rows[i];
      expect(row.getAttribute('data-testid')).toBe(`motion-gravity-row-${j.joint}-${j.side}`);
      expect(row.getAttribute('data-max-moment')).toBe(j.maxAbsMomentNm.toFixed(3));
      expect(row.getAttribute('data-peak-phase')).toBe(String(j.peakPhasePct));
      expect(row.getAttribute('data-distal-mass')).toBe(j.distalMassKg.toFixed(3));
      expect(row.textContent).toContain(`${j.joint}_${j.side}`);
      expect(row.textContent).toContain(j.maxAbsMomentNm.toFixed(2));
      expect(row.textContent).toContain(`${Math.round(j.peakPhasePct)}%`);
    });

    const note = screen.getByTestId('motion-gravity-note').textContent ?? '';
    expect(note).toMatch(/de Leva 1996/);
    expect(note).toContain('M = Σ m·g·r_x');
    expect(note).toMatch(/не диагноз/);
    expect(note).toMatch(/без инерции/);
    expect(note).toMatch(/13 строк/);
    expect(note).toContain('CRANIO_CERVICAL');
    expect(note).toContain('28 суставов');
    // Гравитационная сводка не добавляет второй сцены/WebGL и не ломает честный SVG-фолбэк.
    expect(container.querySelectorAll('canvas').length).toBe(0);
    expect(screen.getAllByTestId('motion-stage').length).toBe(1);
  });

  it('passes the anthropometry prop into the full-body curve and the gravity summary', () => {
    const anthropometry = normalizeAnthropometry({ bodyWeightKg: 120, heightCm: 200, sex: 'MALE' });
    render(<BiomechanicsMotionSim anthropometry={anthropometry} />);
    const spec = rawSpec as unknown as Parameters<typeof simulateFullBodyCurve>[0];
    const expected = summarizeFullBodyGravity(
      simulateFullBodyCurve(spec, { stepPct: 1, anthropometry }).frames,
      anthropometry,
    );
    const defaultSummary = summarizeFullBodyGravity(simulateFullBodyCurve(spec, { stepPct: 1 }).frames, undefined);
    const comText = screen.getByTestId('motion-gravity-com').textContent ?? '';
    expect(comText).toContain('масса 120 кг');
    expect(comText).toContain(`размах ${expected.comVerticalRangeM.toFixed(2)} м`);
    const hip = screen.getByTestId('motion-gravity-row-HIP-LEFT');
    const expectedHip = expected.joints.find((j) => j.joint === 'HIP' && j.side === 'LEFT')!;
    expect(hip.getAttribute('data-distal-mass')).toBe(expectedHip.distalMassKg.toFixed(3));
    // de Leva (MALE): бедро 14.16% + голень 4.33% + стопа 1.37% = 19.86% массы тела → 23.832 кг при 120 кг.
    expect(hip.getAttribute('data-distal-mass')).toBe((0.1986 * 120).toFixed(3));
    // Кадры кривой тоже считаются на антропометрии 200 см (а не дефолтных 178 см): момент/плечо отличаются.
    expect(hip.getAttribute('data-max-moment')).toBe(expectedHip.maxAbsMomentNm.toFixed(3));
    expect(hip.getAttribute('data-com-offset')).toBe(expectedHip.peakComOffsetXM.toFixed(3));
    const defaultHip = defaultSummary.joints.find((j) => j.joint === 'HIP' && j.side === 'LEFT')!;
    expect(expectedHip.maxAbsMomentNm).not.toBe(defaultHip.maxAbsMomentNm);
    expect(expectedHip.peakComOffsetXM).not.toBe(defaultHip.peakComOffsetXM);
  });

  it('renders the descriptive kinematics summary (range table + symmetry list) from the whole curve', () => {
    const { container } = render(<BiomechanicsMotionSim />);
    const spec = rawSpec as unknown as Parameters<typeof simulateFullBodyCurve>[0];
    const expected = summarizeFullBodyKinematics(simulateFullBodyCurve(spec, { stepPct: 1 }).frames);

    const block = screen.getByTestId('motion-kinematics-summary');
    expect(screen.getByTestId('motion-panel-summary').contains(block)).toBe(true);
    expect(block.textContent).toMatch(/Кинематика · размах и симметрия/);
    expect(block.textContent).toContain('Описательно, без норм: разница L/R и размах по кривым спецификации');
    expect(block.textContent).toMatch(/не оценка техники и не диагноз/);

    const countText = screen.getByTestId('motion-kinematics-count').textContent ?? '';
    expect(countText).toContain(`пар joint+dof+side: ${expected.joints.length}`);
    expect(countText).toContain(`показаны все ${expected.joints.length} из ${expected.joints.length}`);
    expect(countText).toContain(`кадров: ${expected.frameCount}`);

    const table = screen.getByTestId('motion-kinematics-table');
    expect(table.tagName).toBe('TABLE');
    expect(table.className).toContain('bm-table');
    expect(table.parentElement?.className ?? '').toMatch(/bm-table-wrap/);
    const aria = table.getAttribute('aria-label') ?? '';
    expect(aria).toMatch(/Описательные/);
    expect(aria).toMatch(/градус/);
    expect(aria).toMatch(/сустав\/DOF\/сторона/);
    expect(Array.from(table.querySelectorAll('th')).map((th) => th.textContent)).toEqual([
      'Сустав/DOF',
      'Мин°',
      'Макс°',
      'Размах°',
      'Фаза пика %',
    ]);

    expect(expected.joints.length).toBeGreaterThan(20);
    const rows = Array.from(container.querySelectorAll('[data-testid^="motion-kin-range-"]')) as HTMLElement[];
    expect(rows.length).toBe(expected.joints.length);
    expected.joints.forEach((j, i) => {
      const row = rows[i];
      expect(row.getAttribute('data-testid')).toBe(`motion-kin-range-${j.joint}-${j.dof}-${j.side}`);
      expect(row.getAttribute('data-min-deg')).toBe(j.minDeg.toFixed(1));
      expect(row.getAttribute('data-max-deg')).toBe(j.maxDeg.toFixed(1));
      expect(row.getAttribute('data-range-deg')).toBe(j.rangeDeg.toFixed(1));
      expect(row.getAttribute('data-peak-phase')).toBe(String(j.peakPhasePct));
      expect(row.textContent).toContain(j.joint);
      expect(row.textContent).toContain(j.dof);
      expect(row.textContent).toContain(j.minDeg.toFixed(1));
      expect(row.textContent).toContain(j.maxDeg.toFixed(1));
      expect(row.textContent).toContain(j.rangeDeg.toFixed(1));
      // Описательный размах = max − min, без норм/вердикта.
      expect(j.rangeDeg).toBeCloseTo(j.maxDeg - j.minDeg, 6);
    });

    // Блок симметрии: строки совпадают с движком; MIDLINE/BILATERAL в симметрию не попадают.
    const symBlock = screen.getByTestId('motion-symmetry-list');
    expect(block.contains(symBlock)).toBe(true);
    expect(expected.symmetry.length).toBeGreaterThan(0);
    const symRows = Array.from(container.querySelectorAll('[data-testid^="motion-sym-row-"]')) as HTMLElement[];
    expect(symRows.length).toBe(expected.symmetry.length);
    expected.symmetry.forEach((s, i) => {
      const row = symRows[i];
      expect(row.getAttribute('data-testid')).toBe(`motion-sym-row-${s.joint}-${s.dof}`);
      expect(row.getAttribute('data-mean-diff')).toBe(s.meanAbsDiffDeg.toFixed(1));
      expect(row.getAttribute('data-max-diff')).toBe(s.maxAbsDiffDeg.toFixed(1));
      expect(row.getAttribute('data-paired-frames')).toBe(String(s.pairedFrames));
      expect(row.textContent).toContain(s.joint);
      expect(row.textContent).toContain(s.dof);
      expect(s.pairedFrames).toBe(expected.frameCount);
    });

    // Пояснение noteRu (не нормы / не диагноз); новых интерактивных целей и сцен нет.
    const note = screen.getByTestId('motion-kinematics-note').textContent ?? '';
    expect(note).toBe(expected.noteRu);
    expect(note).toMatch(/не нормы/);
    expect(note).toMatch(/не диагноз/);
    expect(block.querySelectorAll('button, a, input, select, textarea, [role="button"]').length).toBe(0);
    expect(container.querySelectorAll('canvas').length).toBe(0);
    expect(screen.getAllByTestId('motion-stage').length).toBe(1);
  });

  it('keeps the kinematics summary unchanged when the phase changes (computed over the whole curve)', () => {
    const { container } = render(<BiomechanicsMotionSim />);
    const snapshot = () => ({
      range: (Array.from(container.querySelectorAll('[data-testid^="motion-kin-range-"]')) as HTMLElement[]).map(
        (row) =>
          `${row.getAttribute('data-testid')}:${row.getAttribute('data-min-deg')}:${row.getAttribute('data-max-deg')}:${row.getAttribute('data-range-deg')}:${row.textContent}`,
      ),
      symmetry: (Array.from(container.querySelectorAll('[data-testid^="motion-sym-row-"]')) as HTMLElement[]).map(
        (row) =>
          `${row.getAttribute('data-testid')}:${row.getAttribute('data-mean-diff')}:${row.getAttribute('data-max-diff')}`,
      ),
      count: screen.getByTestId('motion-kinematics-count').textContent,
    });
    const before = snapshot();
    expect(before.range.length).toBeGreaterThan(20);
    expect(before.symmetry.length).toBeGreaterThan(0);

    // Слайдер 55%: сводка регионов меняется, а карточка кинематики (по всей кривой) — нет.
    const regionBefore = screen.getByTestId('motion-region-active-total').textContent;
    fireEvent.change(screen.getByTestId('motion-slider'), { target: { value: '55' } });
    expect(screen.getByTestId('motion-region-active-total').textContent).not.toBe(regionBefore);
    expect(snapshot()).toEqual(before);

    // Кнопка фазы 75% — тоже без изменений.
    const phase75 = phaseButtons(container).find((b) => b.getAttribute('data-motion-phase-pct') === '75');
    expect(phase75).toBeTruthy();
    fireEvent.click(phase75!);
    expect(snapshot()).toEqual(before);
  });

  it('renders the inverse-dynamics summary (GRF, CoP, 13 rows in N·m) with the honest model note', () => {
    const { container } = render(<BiomechanicsMotionSim />);
    const spec = rawSpec as unknown as Parameters<typeof simulateFullBodyCurve>[0];
    const expected = summarizeFullBodyDynamics(simulateFullBodyCurve(spec, { stepPct: 1 }).frames, undefined);

    const block = screen.getByTestId('motion-dynamics-summary');
    expect(screen.getByTestId('motion-panel-summary').contains(block)).toBe(true);
    expect(block.textContent).toMatch(/Динамика тела · GRF и моменты/);

    const grfText = screen.getByTestId('motion-dynamics-grf').textContent ?? '';
    expect(grfText).toContain(`пик вертикальной GRF ${expected.peakGrfVerticalN.toFixed(0)} Н`);
    expect(grfText).toContain(`пик вектора GRF ${expected.peakGrfN.toFixed(0)} Н`);
    expect(grfText).toContain(`фаза пика ${Math.round(expected.peakGrfPhasePct)}%`);
    expect(grfText).toContain(`размах CoP x ${expected.copXRangeM.toFixed(3)} м`);
    expect(grfText).toContain(`пик ускорения ЦМ ${expected.comAccelPeakMps2.toFixed(2)} м/с²`);
    expect(grfText).toContain(`кадров ${expected.framesAnalyzed}`);

    const table = screen.getByTestId('motion-dynamics-table');
    expect(table.tagName).toBe('TABLE');
    expect(table.parentElement?.className ?? '').toMatch(/bm-table-wrap/);
    const aria = table.getAttribute('aria-label') ?? '';
    expect(aria).toMatch(/Н·м/);
    expect(aria).toMatch(/не диагноз/);
    expect(Array.from(table.querySelectorAll('th')).map((th) => th.textContent)).toEqual([
      'Сустав',
      'Пик |M|, Н·м',
      'Фаза',
      'Инерция, %',
      'Масса, кг',
    ]);

    const rows = Array.from(container.querySelectorAll('[data-testid^="motion-dynamics-joint-"]')) as HTMLElement[];
    expect(rows.length).toBe(13);
    expect(expected.joints).toHaveLength(13);
    expected.joints.forEach((j, i) => {
      const row = rows[i];
      expect(row.getAttribute('data-testid')).toBe(`motion-dynamics-joint-${j.joint}-${j.side}`);
      expect(row.getAttribute('data-peak-moment')).toBe(j.peakAbsMomentNm.toFixed(3));
      expect(row.getAttribute('data-peak-phase')).toBe(String(j.peakPhasePct));
      expect(row.getAttribute('data-inertia-pct')).toBe(j.inertiaContributionPct.toFixed(1));
      expect(row.getAttribute('data-distal-mass')).toBe(j.distalMassKg.toFixed(3));
      expect(row.textContent).toContain(`${j.joint}_${j.side}`);
      expect(row.textContent).toContain(j.peakAbsMomentNm.toFixed(2));
      expect(row.textContent).toContain(`${Math.round(j.peakPhasePct)}%`);
    });

    const note = screen.getByTestId('motion-dynamics-note').textContent ?? '';
    expect(note).toBe(expected.noteRu);
    expect(note).toMatch(/de Leva 1996/);
    expect(note).toContain('9.80665');
    expect(note).toMatch(/не диагноз/);
    expect(note).toMatch(/не момент в суставе/);
    expect(note).toMatch(/13 строк/);
    expect(note).toContain('CRANIO_CERVICAL');
    expect(note).toContain('28 суставов');
    expect(note).toMatch(/силомер/);
    expect(note).toMatch(/2\+ кадра/);

    expect(block.querySelectorAll('button, a, input, select, textarea, [role="button"]').length).toBe(0);
    expect(container.querySelectorAll('canvas').length).toBe(0);
    expect(screen.getAllByTestId('motion-stage').length).toBe(1);
  });

  it('keeps the inverse-dynamics summary deterministic and finite across phases and uses the anthropometry prop', () => {
    const { container, unmount } = render(<BiomechanicsMotionSim />);
    const snapshot = () =>
      (Array.from(container.querySelectorAll('[data-testid^="motion-dynamics-joint-"]')) as HTMLElement[]).map(
        (row) =>
          `${row.getAttribute('data-testid')}:${row.getAttribute('data-peak-moment')}:${row.getAttribute('data-peak-phase')}:${row.getAttribute('data-inertia-pct')}:${row.getAttribute('data-distal-mass')}`,
      );
    const before = snapshot();
    expect(before.length).toBe(13);
    const defaultRows = Array.from(
      container.querySelectorAll('[data-testid^="motion-dynamics-joint-"]'),
    ) as HTMLElement[];
    for (const row of defaultRows) {
      for (const attr of ['data-peak-moment', 'data-peak-phase', 'data-inertia-pct', 'data-distal-mass']) {
        expect(Number.isFinite(Number(row.getAttribute(attr)))).toBe(true);
      }
    }
    const grfBefore = screen.getByTestId('motion-dynamics-grf').textContent;
    expect(grfBefore).not.toMatch(/NaN|Infinity/);

    // Слайдер 55%: сводка регионов меняется, а динамика (по всей кривой) — нет.
    const regionBefore = screen.getByTestId('motion-region-active-total').textContent;
    fireEvent.change(screen.getByTestId('motion-slider'), { target: { value: '55' } });
    expect(screen.getByTestId('motion-region-active-total').textContent).not.toBe(regionBefore);
    expect(snapshot()).toEqual(before);
    expect(screen.getByTestId('motion-dynamics-grf').textContent).toBe(grfBefore);
    unmount();

    // Проп антропометрии 120 кг / 200 см используется и в динамике: значения совпадают с движком и отличаются от дефолта.
    const spec = rawSpec as unknown as Parameters<typeof simulateFullBodyCurve>[0];
    const defaultExpected = summarizeFullBodyDynamics(simulateFullBodyCurve(spec, { stepPct: 1 }).frames, undefined);
    const anthropometry = normalizeAnthropometry({ bodyWeightKg: 120, heightCm: 200, sex: 'MALE' });
    const { container: heavyContainer } = render(<BiomechanicsMotionSim anthropometry={anthropometry} />);
    const heavyExpected = summarizeFullBodyDynamics(
      simulateFullBodyCurve(spec, { stepPct: 1, anthropometry }).frames,
      anthropometry,
    );
    const heavyRows = Array.from(
      heavyContainer.querySelectorAll('[data-testid^="motion-dynamics-joint-"]'),
    ) as HTMLElement[];
    expect(heavyRows.length).toBe(13);
    heavyExpected.joints.forEach((j, i) => {
      const row = heavyRows[i];
      expect(row.getAttribute('data-testid')).toBe(`motion-dynamics-joint-${j.joint}-${j.side}`);
      expect(row.getAttribute('data-peak-moment')).toBe(j.peakAbsMomentNm.toFixed(3));
      expect(row.getAttribute('data-distal-mass')).toBe(j.distalMassKg.toFixed(3));
    });
    // HIP LEFT: de Leva MALE 14.16% + 4.33% + 1.37% = 19.86% от 120 кг = 23.832 кг.
    const heavyHip = heavyContainer.querySelector('[data-testid="motion-dynamics-joint-HIP-LEFT"]') as HTMLElement;
    expect(heavyHip.getAttribute('data-distal-mass')).toBe((0.1986 * 120).toFixed(3));
    const heavyExpectedHip = heavyExpected.joints.find((j) => j.joint === 'HIP' && j.side === 'LEFT')!;
    const defaultExpectedHip = defaultExpected.joints.find((j) => j.joint === 'HIP' && j.side === 'LEFT')!;
    expect(heavyExpectedHip.peakAbsMomentNm).not.toBe(defaultExpectedHip.peakAbsMomentNm);
  });

  it('срединная строка головы CRANIO_CERVICAL MIDLINE: 13 строк и подпись «срединная» / «midline» в RU и EN', () => {
    const ru = render(<BiomechanicsMotionSim />);
    const gHeadRu = screen.getByTestId('motion-gravity-row-CRANIO_CERVICAL-MIDLINE');
    const dHeadRu = screen.getByTestId('motion-dynamics-joint-CRANIO_CERVICAL-MIDLINE');
    expect(gHeadRu.textContent).toContain('CRANIO_CERVICAL · срединная');
    expect(gHeadRu.textContent).toContain('CRANIO_CERVICAL_MIDLINE');
    expect(dHeadRu.textContent).toContain('CRANIO_CERVICAL · срединная');
    expect(dHeadRu.textContent).toContain('CRANIO_CERVICAL_MIDLINE');
    // LEFT/RIGHT подписи не изменились.
    expect(screen.getByTestId('motion-gravity-row-HIP-LEFT').textContent).toContain('HIP · лево');
    expect(screen.getByTestId('motion-gravity-row-HIP-RIGHT').textContent).toContain('HIP · право');
    expect(ru.container.querySelectorAll('[data-testid^="motion-gravity-row-"]').length).toBe(13);
    expect(ru.container.querySelectorAll('[data-testid^="motion-dynamics-joint-"]').length).toBe(13);
    ru.unmount();

    setLocale('en');
    const en = render(<BiomechanicsMotionSim />);
    const gHeadEn = screen.getByTestId('motion-gravity-row-CRANIO_CERVICAL-MIDLINE');
    const dHeadEn = screen.getByTestId('motion-dynamics-joint-CRANIO_CERVICAL-MIDLINE');
    expect(gHeadEn.textContent).toContain('CRANIO_CERVICAL · midline');
    expect(dHeadEn.textContent).toContain('CRANIO_CERVICAL · midline');
    expect(gHeadEn.textContent).not.toMatch(/[А-Яа-яЁё]/);
    expect(dHeadEn.textContent).not.toMatch(/[А-Яа-яЁё]/);
    expect(en.container.querySelectorAll('[data-testid^="motion-gravity-row-"]').length).toBe(13);
    expect(en.container.querySelectorAll('[data-testid^="motion-dynamics-joint-"]').length).toBe(13);
    en.unmount();
    cleanup();
    act(() => setLocale('ru'));
  });
});

describe('BiomechanicsFullBody3D — поза 35 костей из FullBodyFrame', () => {
  const spec = rawSpec as unknown as Parameters<typeof simulateFullBodyCurve>[0];
  const curve = simulateFullBodyCurve(spec, { stepPct: 1 });
  const manifest = rawManifest as unknown as {
    rig: { bones: Array<{ name: string; parent: string | null; pos: number[] }> };
  };
  const manifestByName = new Map(manifest.rig.bones.map((b) => [b.name, b]));
  const modelVec = (p: { x: number; y: number; z: number }) => new THREE.Vector3(p.z, p.y, p.x);
  const worldQuat = (
    pose: Record<string, { quaternion: [number, number, number, number] }>,
    name: string,
  ): THREE.Quaternion => {
    const chain: string[] = [];
    let cur: string | null = name;
    let guard = 0;
    while (cur && guard < 64) {
      chain.push(cur);
      cur = FULLBODY_RIG_BONES[cur]?.parent ?? null;
      guard += 1;
    }
    chain.reverse();
    const out = new THREE.Quaternion();
    for (const bone of chain) {
      const q = pose[bone]?.quaternion;
      if (q) out.multiply(new THREE.Quaternion(q[0], q[1], q[2], q[3]));
    }
    return out.normalize();
  };

  it('совпадает с манифестом рига (35 костей, parent/pos) и даёт конечные единичные кватернионы на 0/25/50/75/100%', () => {
    expect(Object.keys(FULLBODY_RIG_BONES).length).toBe(35);
    expect(manifest.rig.bones.length).toBe(35);
    for (const bone of manifest.rig.bones) {
      const rest = FULLBODY_RIG_BONES[bone.name];
      expect(rest).toBeTruthy();
      expect(rest.parent).toBe(bone.parent ?? null);
      expect(rest.pos).toEqual(bone.pos);
    }
    for (const phasePct of [0, 25, 50, 75, 100]) {
      const frame = curve.frames[phasePct];
      const pose = computeFullBodyPose(frame);
      expect(Object.keys(pose).sort()).toEqual(manifest.rig.bones.map((b) => b.name).sort());
      for (const [name, bonePose] of Object.entries(pose)) {
        expect(bonePose.quaternion.every((v) => Number.isFinite(v))).toBe(true);
        expect(Math.hypot(...bonePose.quaternion)).toBeCloseTo(1, 5);
        if (name === 'Hips') {
          expect(bonePose.position).toBeTruthy();
          expect(bonePose.position!.every((v) => Number.isFinite(v))).toBe(true);
        } else {
          expect(bonePose.position).toBeUndefined();
        }
      }
      // Детерминизм: тот же кадр → та же поза.
      expect(JSON.stringify(computeFullBodyPose(frame))).toBe(JSON.stringify(pose));
    }
  });

  it('ставит Hips в таз, выравнивает конечности по направлениям суставов и скручивает Chest по линии плеч', () => {
    const limbChecks: Array<{
      bone: string;
      restChild: string;
      from: string;
      fromSide: string;
      to: string;
      toSide: string;
    }> = [
      {
        bone: 'RightUpperArm',
        restChild: 'RightForearm',
        from: 'SHOULDER',
        fromSide: 'RIGHT',
        to: 'ELBOW',
        toSide: 'RIGHT',
      },
      { bone: 'RightForearm', restChild: 'RightHand', from: 'ELBOW', fromSide: 'RIGHT', to: 'WRIST', toSide: 'RIGHT' },
      { bone: 'LeftUpperLeg', restChild: 'LeftLowerLeg', from: 'HIP', fromSide: 'LEFT', to: 'KNEE', toSide: 'LEFT' },
      { bone: 'LeftLowerLeg', restChild: 'LeftFoot', from: 'KNEE', fromSide: 'LEFT', to: 'ANKLE', toSide: 'LEFT' },
      { bone: 'LeftFoot', restChild: 'LeftToe', from: 'ANKLE', fromSide: 'LEFT', to: 'MTP', toSide: 'LEFT' },
    ];
    for (const phasePct of [0, 25, 50, 75, 100]) {
      const frame = curve.frames[phasePct];
      const pose = computeFullBodyPose(frame);
      // Hips = середина HIP LEFT/RIGHT → модель (x = frame.z, y = frame.y, z = frame.x).
      const hipL = frame.joints.find((j) => j.joint === 'HIP' && j.side === 'LEFT')!;
      const hipR = frame.joints.find((j) => j.joint === 'HIP' && j.side === 'RIGHT')!;
      const pelvis = modelVec(hipL.position).add(modelVec(hipR.position)).multiplyScalar(0.5);
      const hipsPos = pose.Hips.position!;
      expect(hipsPos[0]).toBeCloseTo(pelvis.x, 5);
      expect(hipsPos[1]).toBeCloseTo(pelvis.y, 5);
      expect(hipsPos[2]).toBeCloseTo(pelvis.z, 5);
      for (const check of limbChecks) {
        const own = manifestByName.get(check.bone)!;
        const child = manifestByName.get(check.restChild)!;
        const restDir = new THREE.Vector3(
          child.pos[0] - own.pos[0],
          child.pos[1] - own.pos[1],
          child.pos[2] - own.pos[2],
        ).normalize();
        const from = frame.joints.find((j) => j.joint === check.from && j.side === check.fromSide)!;
        const to = frame.joints.find((j) => j.joint === check.to && j.side === check.toSide)!;
        const targetDir = modelVec(to.position).sub(modelVec(from.position)).normalize();
        const aligned = restDir.clone().applyQuaternion(worldQuat(pose, check.bone));
        expect(aligned.dot(targetDir)).toBeGreaterThan(0.999);
      }
    }
    // На 75% (контакт) корпус скручен: ось X Chest смотрит вдоль линии плеч (right − left), а не строго вперёд.
    const frame75 = curve.frames[75];
    const pose75 = computeFullBodyPose(frame75);
    const shoulderL = frame75.joints.find((j) => j.joint === 'SHOULDER' && j.side === 'LEFT')!;
    const shoulderR = frame75.joints.find((j) => j.joint === 'SHOULDER' && j.side === 'RIGHT')!;
    const chestX = new THREE.Vector3(1, 0, 0).applyQuaternion(worldQuat(pose75, 'Chest'));
    const shoulderLine = modelVec(shoulderR.position).sub(modelVec(shoulderL.position)).normalize();
    expect(chestX.dot(shoulderLine)).toBeGreaterThan(0.6);
    expect(Math.abs(chestX.x - 1)).toBeGreaterThan(0.1);
    // Нулевые/невалидные координаты не дают NaN и «взрывов».
    const zeroFrame = {
      ...curve.frames[0],
      joints: curve.frames[0].joints.map((j) => ({ ...j, position: { x: 0, y: 0, z: 0 } })),
    };
    const zeroPose = computeFullBodyPose(zeroFrame);
    for (const bonePose of Object.values(zeroPose)) {
      expect(bonePose.quaternion.every((v) => Number.isFinite(v))).toBe(true);
      expect(Math.hypot(...bonePose.quaternion)).toBeCloseTo(1, 5);
    }
  });
});

describe('BiomechanicsMotionSim — библиотека MovementSimSpec (селектор спецификации движения)', () => {
  // slug — поле `slug` из JSON спеки; data-testid опций: motion-spec-option-<slug>.
  const SPEC_SLUGS = [
    'straight_punch_right',
    'step_up_right',
    'barbell_back_squat_high_bar',
    'front_squat',
    'barbell_bench_press_flat',
    'incline_bench_press_30_45',
    'barbell_deadlift_conventional',
    'romanian_deadlift',
    'sumo_deadlift',
    'overhead_press_standing',
    'barbell_row_bent_over',
    'pull_up_pronated',
    'parallel_bar_dip',
    'dumbbell_lateral_raise',
    'bulgarian_split_squat_dumbbell',
    'barbell_curl_standing',
    'snatch',
    'clean_and_jerk',
    'leg_press_45',
    'hip_thrust_barbell',
    'cable_crossover_fly',
    'triceps_pushdown_cable',
    'armwrestling_toproll_right',
    'armwrestling_hook_right',
    'leg_extension_machine',
    'leg_curl_seated',
    'lat_pulldown_chest',
    'face_pull_cable',
    'seated_cable_row',
    'hammer_curl_dumbbell',
    'skullcrusher_ez',
    'standing_calf_raise',
    'barbell_shrug',
    'hack_squat_machine',
    'goblet_squat',
    'hyperextension_45',
    'leg_curl_lying',
    'dumbbell_bench_press_flat',
    'decline_bench_press',
    'dumbbell_chest_fly',
    'pec_deck_fly',
    't_bar_row',
    'walking_lunge_dumbbell',
    'preacher_curl_ez',
    'barbell_back_squat_low_bar',
    'paused_back_squat',
    'competition_bench_press_paused',
    'deficit_deadlift',
    'block_pull_deadlift',
    'push_press',
    'split_jerk',
    'snatch_pull',
    'dumbbell_one_arm_row',
    'rear_delt_fly_dumbbell',
    'upright_row_barbell',
    'hanging_leg_raise',
    'strongman_log_press',
    'atlas_stone_load',
  ] as const;
  const STRAIGHT_PUNCH_TITLE = 'Прямой удар правой рукой (cross) — полная кинематическая цепь';
  const SQUAT_TITLE = 'Приседание со штангой на спине (High-Bar) — полная кинематическая цепь';
  const STEP_UP_TITLE = 'Зашагивание на тумбу правой ногой (высота 40 см) — полное тело';

  const openSpecList = (): HTMLButtonElement => {
    const trigger = screen.getByTestId('motion-spec-select') as HTMLButtonElement;
    fireEvent.click(trigger);
    return trigger;
  };
  const pickSpec = (slug: string): void => {
    fireEvent.click(screen.getByTestId(`motion-spec-option-${slug}`));
  };
  const tabLabels = (container: HTMLElement): Array<string | null> =>
    (Array.from(container.querySelectorAll('[role="tab"]')) as HTMLElement[]).map((t) => t.textContent);

  beforeEach(() => {
    setLocale('ru');
  });
  afterEach(() => {
    cleanup();
    setLocale('ru');
  });

  it('по умолчанию выбран straight-punch: combobox без нативного select, 5 опций библиотеки и titleRu в шапке', () => {
    const { container } = render(<BiomechanicsMotionSim />);
    expect(container.querySelector('select')).toBeNull();
    expect(screen.getByTestId('motion-spec-title').textContent).toBe(STRAIGHT_PUNCH_TITLE);

    const trigger = screen.getByTestId('motion-spec-select') as HTMLButtonElement;
    expect(trigger.tagName).toBe('BUTTON');
    expect(trigger.getAttribute('role')).toBe('combobox');
    expect(trigger.getAttribute('aria-haspopup')).toBe('listbox');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(trigger.getAttribute('data-value')).toBe('straight_punch_right');
    expect(trigger.textContent).toContain(STRAIGHT_PUNCH_TITLE);
    expect(screen.getByTestId('motion-spec-picker').textContent).toContain('Спецификация движения');

    fireEvent.click(trigger);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    const listbox = screen.getByTestId('motion-spec-listbox');
    expect(trigger.getAttribute('aria-controls')).toBe(listbox.id);
    expect(listbox.getAttribute('role')).toBe('listbox');
    expect(listbox.getAttribute('aria-label')).toBe('Выбор движения');
    const options = Array.from(listbox.querySelectorAll('[role="option"]')) as HTMLButtonElement[];
    expect(options.length).toBe(SPEC_SLUGS.length);
    expect(options.map((o) => o.getAttribute('data-testid'))).toEqual(
      SPEC_SLUGS.map((slug) => `motion-spec-option-${slug}`),
    );
    expect(options.filter((o) => o.getAttribute('aria-selected') === 'true').length).toBe(1);
    expect(options[0].getAttribute('aria-selected')).toBe('true');
    expect(options[0].textContent).toBe(STRAIGHT_PUNCH_TITLE);
    // Фокус на активной опции; Escape закрывает и возвращает фокус на trigger.
    expect(document.activeElement).toBe(options[0]);
    fireEvent.keyDown(listbox, { key: 'Escape' });
    expect(screen.queryByTestId('motion-spec-listbox')).toBeNull();
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(trigger);
  });

  it('переключает на barbell_back_squat_high_bar: title, фазы, счётчики вкладок и сводки пересчитываются', () => {
    const { container } = render(<BiomechanicsMotionSim />);
    const trigger = openSpecList();
    pickSpec('barbell_back_squat_high_bar');

    expect(screen.queryByTestId('motion-spec-listbox')).toBeNull();
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(trigger.getAttribute('data-value')).toBe('barbell_back_squat_high_bar');
    expect(trigger.textContent).toContain(SQUAT_TITLE);
    expect(screen.getByTestId('motion-spec-title').textContent).toBe(SQUAT_TITLE);

    // Фазы приседания: те же 6 чипов, но другие границы и подписи.
    const buttons = phaseButtons(container);
    expect(buttons.length).toBe(6);
    expect(buttons.map((b) => b.getAttribute('data-motion-phase-pct'))).toEqual(['0', '24', '42', '70', '88', '100']);
    expect(buttons[0].textContent).toContain('Исходная стойка со штангой на спине');
    expect(buttons[2].textContent).toContain('Нижняя точка (дно приседа)');

    // Счётчики вкладок и списков из новой спеки: 40 пучков / 17 суставов (а не 31/20).
    expect(tabLabels(container)).toEqual(['Сводка', 'Пучки (40)', 'Суставы (17)', 'Кривые', 'Методика']);
    expect(
      container.querySelectorAll('[data-testid^="motion-muscle-"]:not([data-testid^="motion-muscle-source"])').length,
    ).toBe(40);
    expect(container.querySelectorAll('[data-testid^="motion-angle-"]').length).toBe(17);
    expect(container.textContent).toMatch(/pullOnly = true/);

    // Сводки пересчитаны движком для спеки приседания и конечны.
    const squatSpec = rawSquatSpec as unknown as Parameters<typeof simulateFullBodyCurve>[0];
    const curve = simulateFullBodyCurve(squatSpec, { stepPct: 1 });
    const region0 = summarizeFullBodyFrame(curve.frames[0]);
    const gravity = summarizeFullBodyGravity(curve.frames, undefined);
    const dynamics = summarizeFullBodyDynamics(curve.frames, undefined);
    const activeTotal = screen.getByTestId('motion-region-active-total').textContent ?? '';
    expect(activeTotal).toContain(`${region0.activeTotal}/${region0.muscleTotal}`);
    expect(activeTotal).toContain('Исходная стойка со штангой на спине');
    expect(region0.muscleTotal).toBe(107);
    expect(screen.getByTestId('motion-gravity-com').textContent).toContain(
      `ΔE ${gravity.potentialEnergyRangeJ.toFixed(1)} Дж`,
    );
    const grf = screen.getByTestId('motion-dynamics-grf').textContent ?? '';
    expect(grf).toContain(`пик вертикальной GRF ${dynamics.peakGrfVerticalN.toFixed(0)} Н`);
    expect(grf).not.toMatch(/NaN|Infinity/);
    expect(grf).toContain(`кадров ${curve.frames.length}`);
    expect(screen.getByTestId('motion-kinematics-count').textContent).toContain(`кадров: ${curve.frames.length}`);
    expect(container.querySelectorAll('[data-testid^="motion-region-row-"]').length).toBe(8);
    expect(screen.getByTestId('motion-panel-summary').textContent ?? '').not.toMatch(/NaN|Infinity/);
    expect(screen.getAllByTestId('motion-stage').length).toBe(1);
    expect(container.querySelectorAll('canvas').length).toBe(0);
  });

  it('переключает на step-up (7 фаз, side-кривые, 26 пучков): таймлайн, таблица и сводки без падений', () => {
    const { container } = render(<BiomechanicsMotionSim />);
    openSpecList();
    pickSpec('step_up_right');

    expect(screen.getByTestId('motion-spec-title').textContent).toBe(STEP_UP_TITLE);
    const buttons = phaseButtons(container);
    expect(buttons.length).toBe(7);
    expect(buttons.map((b) => b.getAttribute('data-motion-phase-pct'))).toEqual([
      '0',
      '12',
      '28',
      '55',
      '75',
      '88',
      '100',
    ]);
    expect(buttons[0].textContent).toContain('Стойка перед тумбой');
    expect(buttons[6].textContent).toContain('Возврат в исходную стойку');
    expect(screen.getByTestId('motion-timeline').querySelectorAll('[data-motion-phase-pct]').length).toBe(7);

    expect(tabLabels(container)).toEqual(['Сводка', 'Пучки (26)', 'Суставы (12)', 'Кривые', 'Методика']);
    expect(
      container.querySelectorAll('[data-testid^="motion-muscle-"]:not([data-testid^="motion-muscle-source"])').length,
    ).toBe(26);
    // Side-кривые: KNEE/HIP/ANKLE объединяют LEFT + RIGHT в одной строке таблицы.
    expect(screen.getByTestId('motion-angle-KNEE-flexion_extension').textContent).toContain('LEFT + RIGHT');

    const stepUpSpec = rawStepUpSpec as unknown as Parameters<typeof simulateFullBodyCurve>[0];
    const curve = simulateFullBodyCurve(stepUpSpec, { stepPct: 1 });
    const region0 = summarizeFullBodyFrame(curve.frames[0]);
    const gravity = summarizeFullBodyGravity(curve.frames, undefined);
    expect(screen.getByTestId('motion-region-active-total').textContent).toContain(
      `${region0.activeTotal}/${region0.muscleTotal}`,
    );
    expect(screen.getByTestId('motion-gravity-com').textContent).toContain(
      `ΔE ${gravity.potentialEnergyRangeJ.toFixed(1)} Дж`,
    );
    expect(screen.getByTestId('motion-panel-summary').textContent ?? '').not.toMatch(/NaN|Infinity/);
    expect(screen.getByTestId('motion-dynamics-grf').textContent).not.toMatch(/NaN|Infinity/);
    expect(container.querySelectorAll('[data-testid^="motion-kin-range-"]').length).toBeGreaterThan(0);
    expect(container.querySelectorAll('[data-testid^="motion-region-row-"]').length).toBe(8);
    expect(screen.getAllByTestId('motion-stage').length).toBe(1);
    expect(container.querySelectorAll('canvas').length).toBe(0);
  });

  it('клавиатура селектора: Enter открывает, ArrowDown/Home/End двигают фокус, Enter выбирает, Escape закрывает', () => {
    render(<BiomechanicsMotionSim />);
    const trigger = screen.getByTestId('motion-spec-select') as HTMLButtonElement;
    const option = (slug: string) => screen.getByTestId(`motion-spec-option-${slug}`) as HTMLButtonElement;

    fireEvent.keyDown(trigger, { key: 'Enter' });
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    const listbox = screen.getByTestId('motion-spec-listbox');
    expect(document.activeElement).toBe(option('straight_punch_right'));

    fireEvent.keyDown(listbox, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(option('step_up_right'));
    fireEvent.keyDown(listbox, { key: 'End' });
    expect(document.activeElement).toBe(option('atlas_stone_load'));
    fireEvent.keyDown(listbox, { key: 'Home' });
    expect(document.activeElement).toBe(option('straight_punch_right'));
    fireEvent.keyDown(listbox, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(option('atlas_stone_load'));

    // Escape закрывает список и возвращает фокус на trigger.
    fireEvent.keyDown(listbox, { key: 'Escape' });
    expect(screen.queryByTestId('motion-spec-listbox')).toBeNull();
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(trigger);

    // Повторно Enter → ArrowDown ×2 (step-up → squat) → Enter выбирает.
    fireEvent.keyDown(trigger, { key: 'Enter' });
    const listbox2 = screen.getByTestId('motion-spec-listbox');
    fireEvent.keyDown(listbox2, { key: 'ArrowDown' });
    fireEvent.keyDown(listbox2, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(option('barbell_back_squat_high_bar'));
    fireEvent.keyDown(listbox2, { key: 'Enter' });
    expect(screen.queryByTestId('motion-spec-listbox')).toBeNull();
    expect(trigger.getAttribute('data-value')).toBe('barbell_back_squat_high_bar');
    expect(screen.getByTestId('motion-spec-title').textContent).toBe(SQUAT_TITLE);
    expect(document.activeElement).toBe(trigger);

    // Space тоже открывает список; Escape закрывает.
    fireEvent.keyDown(trigger, { key: ' ' });
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    fireEvent.keyDown(screen.getByTestId('motion-spec-listbox'), { key: 'Escape' });
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
  });

  it('возврат на straight-punch восстанавливает исходные счётчики/фазы/title; выбор пучка и сустава адаптируется', () => {
    const { container } = render(<BiomechanicsMotionSim />);
    const trigger = openSpecList();
    pickSpec('step_up_right');
    expect(tabLabels(container)).toEqual(['Сводка', 'Пучки (26)', 'Суставы (12)', 'Кривые', 'Методика']);
    expect(phaseButtons(container).length).toBe(7);

    // Возврат на straight-punch: счётчики, фазы и title как при первом рендере.
    openSpecList();
    pickSpec('straight_punch_right');
    expect(trigger.getAttribute('data-value')).toBe('straight_punch_right');
    expect(screen.getByTestId('motion-spec-title').textContent).toBe(STRAIGHT_PUNCH_TITLE);
    expect(tabLabels(container)).toEqual(['Сводка', 'Пучки (31)', 'Суставы (20)', 'Кривые', 'Методика']);
    const buttons = phaseButtons(container);
    expect(buttons.length).toBe(6);
    expect(buttons[0].textContent).toContain('Стойка/защита');
    expect(
      container.querySelectorAll('[data-testid^="motion-muscle-"]:not([data-testid^="motion-muscle-source"])').length,
    ).toBe(31);
    expect(container.querySelectorAll('[data-testid^="motion-angle-"]').length).toBe(20);

    // Выбор пучка и сустава, которых нет в step-up: безопасный fallback на первый заявленный.
    fireEvent.click(screen.getByTestId('motion-tab-muscles'));
    fireEvent.click(screen.getByTestId('motion-muscle-triceps_brachii_lateralis'));
    expect(screen.getByTestId('motion-selected-muscle').textContent).toContain('triceps_brachii_lateralis');
    fireEvent.click(screen.getByTestId('motion-tab-joints'));
    fireEvent.click(screen.getByTestId('motion-joint-btn-HIP-internal_external_rotation'));
    expect(screen.getByTestId('motion-selected-joint').textContent).toContain('internal_external_rotation');

    openSpecList();
    pickSpec('step_up_right');
    // triceps_brachii_lateralis не заявлен в step-up → первый активный пучок (rectus_femoris).
    expect(screen.getByTestId('motion-selected-muscle').textContent).toContain('rectus_femoris');
    // HIP.internal_external_rotation не заявлен в step-up → первый заявленный сустав (KNEE.flexion_extension).
    const selectedJointText = screen.getByTestId('motion-selected-joint').textContent ?? '';
    expect(selectedJointText).toContain('KNEE');
    expect(selectedJointText).toContain('flexion_extension');
    expect(
      container.querySelectorAll('[data-testid^="motion-muscle-"]:not([data-testid^="motion-muscle-source"])').length,
    ).toBe(26);
    expect(screen.getByTestId('motion-spec-title').textContent).toBe(STEP_UP_TITLE);
  });

  it('EN-локаль: header показывает titleEn (дефолт и выбранная спека), подписи/aria селектора латиницей', () => {
    setLocale('en');
    const { container, unmount } = render(<BiomechanicsMotionSim />);
    expect(screen.getByTestId('motion-spec-title').textContent).toBe(
      'Straight right punch (cross) — full-body kinetic chain',
    );
    const picker = screen.getByTestId('motion-spec-picker');
    expect(picker.textContent).toContain('Movement specification');
    expect(picker.textContent).not.toMatch(/[А-Яа-яЁё]/);
    const trigger = screen.getByTestId('motion-spec-select') as HTMLButtonElement;
    expect(trigger.getAttribute('title')).toBe('Choose movement');
    expect(trigger.textContent).not.toMatch(/[А-Яа-яЁё]/);

    fireEvent.click(trigger);
    const listbox = screen.getByTestId('motion-spec-listbox');
    expect(listbox.getAttribute('aria-label')).toBe('Choose movement');
    const options = Array.from(listbox.querySelectorAll('[role="option"]')) as HTMLButtonElement[];
    expect(options.length).toBe(SPEC_SLUGS.length);
    for (const opt of options) expect(opt.textContent ?? '').not.toMatch(/[А-Яа-яЁё]/);
    expect(screen.getByTestId('motion-spec-option-step_up_right').textContent).toBe(
      'Step-up onto a box with the right leg (40 cm) — full body',
    );

    pickSpec('step_up_right');
    expect(screen.getByTestId('motion-spec-title').textContent).toBe(
      'Step-up onto a box with the right leg (40 cm) — full body',
    );
    expect(trigger.textContent).not.toMatch(/[А-Яа-яЁё]/);
    expect(tabLabels(container)).toEqual(['Summary', 'Bundles (26)', 'Joints (12)', 'Curves', 'Method']);
    unmount();
    act(() => setLocale('ru'));
  });

  it('закрывается по клику вне и уходу фокуса (focusout); фаза сохраняется при смене спеки', () => {
    const { container } = render(<BiomechanicsMotionSim />);
    // Слайдер фазы → 40%.
    const slider = screen.getByTestId('motion-slider') as HTMLInputElement;
    fireEvent.change(slider, { target: { value: '40' } });
    expect((screen.getByTestId('motion-slider') as HTMLInputElement).value).toBe('40');

    // Клик вне combobox (pointerdown) закрывает список.
    const trigger = openSpecList();
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    fireEvent.pointerDown(document.body);
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByTestId('motion-spec-listbox')).toBeNull();

    // Уход фокуса (focusout с relatedTarget вне контейнера) закрывает список.
    openSpecList();
    const focusedOption = document.activeElement as HTMLElement;
    expect(focusedOption.getAttribute('role')).toBe('option');
    fireEvent.focusOut(focusedOption, { relatedTarget: document.body });
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByTestId('motion-spec-listbox')).toBeNull();

    // Выбор другой спеки сохраняет фазу 40%.
    openSpecList();
    pickSpec('step_up_right');
    expect((screen.getByTestId('motion-slider') as HTMLInputElement).value).toBe('40');
    expect(tabLabels(container)).toEqual(['Сводка', 'Пучки (26)', 'Суставы (12)', 'Кривые', 'Методика']);
  });
});

describe('BiomechanicsMotionSim — ROM-ориентиры (справочник, не норматив)', () => {
  it('таблица «Суставы» показывает ROM-ориентир с источником, непокрытый DOF — «—», и пометку «не норматив»', () => {
    const { unmount } = render(<BiomechanicsMotionSim />);
    fireEvent.click(screen.getByTestId('motion-tab-joints'));

    const kneeRow = screen.getByTestId('motion-angle-KNEE-flexion_extension');
    expect(kneeRow.getAttribute('data-rom-covered')).toBe('true');
    const kneeRom = screen.getByTestId('motion-rom-KNEE-flexion_extension');
    expect(kneeRom.textContent).toMatch(/Сгибание 147\.9±5\.9°/);
    expect(kneeRom.textContent).toMatch(/Разгибание 3\.5±4\.8°/);
    expect(kneeRom.getAttribute('title') ?? '').toMatch(/не норматив/);

    // Итерация 17: MTP.flexion_extension покрыт (Jankowicz-Szymańska 2022), непокрытый DOF — ретракция лопатки.
    const mtpRow = screen.getByTestId('motion-angle-MTP-flexion_extension');
    expect(mtpRow.getAttribute('data-rom-covered')).toBe('true');
    expect(screen.getByTestId('motion-rom-MTP-flexion_extension').textContent).toContain(
      'Сгибание (подошвенное), левая 43.23±8.71°',
    );
    const scapPrRow = screen.getByTestId('motion-angle-SCAPULOTHORACIC-protraction_retraction');
    expect(scapPrRow.getAttribute('data-rom-covered')).toBe('false');
    expect(screen.getByTestId('motion-rom-SCAPULOTHORACIC-protraction_retraction').textContent).toBe('—');

    const hint = screen.getByTestId('motion-rom-hint').textContent ?? '';
    expect(hint).toMatch(/44 из 65 DOF/);
    expect(hint).toMatch(/не норматив и не порог/);
    unmount();

    act(() => setLocale('en'));
    render(<BiomechanicsMotionSim />);
    fireEvent.click(screen.getByTestId('motion-tab-joints'));
    const kneeEn = screen.getByTestId('motion-rom-KNEE-flexion_extension');
    expect(kneeEn.textContent).toMatch(/Flexion 147\.9±5\.9°/);
    expect(kneeEn.textContent).not.toMatch(/[А-Яа-яЁё]/);
    expect(kneeEn.getAttribute('title') ?? '').toMatch(/not a norm/);
    const hintEn = screen.getByTestId('motion-rom-hint').textContent ?? '';
    expect(hintEn).toMatch(/44 of 65 catalog DOFs/);
    expect(hintEn).toMatch(/not a norm or scoring threshold/);
    act(() => setLocale('ru'));
  });
});

describe('BiomechanicsMotionSim — справочный блок реестра muscle-source (карточка выбранного пучка)', () => {
  beforeEach(() => {
    setLocale('ru');
  });
  afterEach(() => {
    cleanup();
    setLocale('ru');
  });

  it('RU: existing → NOT_IN_REGISTRY, SOURCED piriformis → PCSA/Fmax/Lopt + DOI/PMID, NOT_FOUND multifidus → честный текст', () => {
    render(<BiomechanicsMotionSim />);
    const card = screen.getByTestId('motion-selected-muscle');
    // Дефолтный пучок straight-punch (gluteus_maximus_superior) — existing, вне 73 proposed.
    let block = screen.getByTestId('motion-muscle-source');
    expect(card.contains(block)).toBe(true);
    expect(block.getAttribute('data-source-status')).toBe('NOT_IN_REGISTRY');
    expect(block.textContent).toContain('Источник: PCSA / Fmax / Lopt (справочно)');
    expect(block.textContent).toContain('proposed-пучки (73)');
    expect(block.textContent).not.toContain('Нет данных');
    expect(screen.queryAllByTestId('motion-muscle-source-row').length).toBe(0);

    const coverage = screen.getByTestId('motion-muscle-source-coverage').textContent ?? '';
    expect(coverage).toContain(`${MUSCLE_SOURCE_COVERAGE.sourcedBundles} из ${MUSCLE_SOURCE_COVERAGE.proposedTotal}`);
    expect(coverage).toContain(`${MUSCLE_SOURCE_COVERAGE.valuesTotal} значений`);
    expect(coverage).toContain(`${Object.keys(MUSCLE_SOURCE_SOURCES).length} источников`);
    expect(coverage).toContain('не используется в активации и скоринге');
    expect(screen.getByTestId('motion-muscle-source-disclaimer').textContent).toContain('не диагноз');

    // SOURCED-пучок из реестра, заявленный в straight-punch: пириформис.
    fireEvent.click(screen.getByTestId('motion-muscle-piriformis'));
    block = screen.getByTestId('motion-muscle-source');
    expect(block.getAttribute('data-source-status')).toBe('SOURCED');
    expect(block.textContent).toContain('PCSA');
    expect(block.textContent).toContain('2.5 cm²');
    expect(block.textContent).toContain('1029.786885 N');
    expect(block.textContent).toContain('0.063 ± 0.007 m');
    expect(block.textContent).toContain('DOI 10.1371/journal.pone.0162963');
    expect(block.textContent).toContain('PMID 28033339');
    expect(block.textContent).not.toMatch(/https?:\/\//i);
    const rows = screen.getAllByTestId('motion-muscle-source-row');
    expect(rows.length).toBe(5);
    expect(rows.map((r) => r.getAttribute('data-metric'))).toEqual([
      'PCSA_CM2',
      'FMAX_N',
      'OPTIMAL_FIBER_LENGTH_M',
      'OPTIMAL_FIBER_LENGTH_M',
      'PENNATION_RAD',
    ]);
    expect(rows[0].textContent).toContain('PCSA: 2.5 cm²');
    expect(rows[0].textContent).toContain('Ruggiero, Cless & Infantolino (2016) PLoS ONE');
    // Карточка по-прежнему содержит прежние метрики/инвариант PULL.
    const cardText = screen.getByTestId('motion-selected-muscle').textContent ?? '';
    expect(cardText).toContain('piriformis');
    expect(cardText).toMatch(/activationNorm/);
    expect(cardText).toContain('PULL · тянет origin ← insertion');

    // NOT_FOUND-пучок из реестра, заявленный в straight-punch: multifidus.
    fireEvent.click(screen.getByTestId('motion-muscle-multifidus'));
    block = screen.getByTestId('motion-muscle-source');
    expect(block.getAttribute('data-source-status')).toBe('NOT_FOUND');
    expect(screen.queryAllByTestId('motion-muscle-source-row').length).toBe(0);
    expect(screen.getByTestId('motion-muscle-source-empty').textContent).toContain(
      'Нет данных: пучок не найден в проверенных источниках реестра (OpenSim/DSEM/статьи)',
    );
    expect(block.textContent).toContain('не используется в активации и скоринге');
    expect(block.textContent).toContain('не диагноз');
  });

  it('EN: блок без кириллицы (NOT_IN_REGISTRY / SOURCED / NOT_FOUND), live setLocale возвращает RU', () => {
    setLocale('en');
    render(<BiomechanicsMotionSim />);
    let block = screen.getByTestId('motion-muscle-source');
    expect(block.getAttribute('data-source-status')).toBe('NOT_IN_REGISTRY');
    expect(block.textContent).toContain('Source: PCSA / Fmax / Lopt (reference only)');
    expect(block.textContent).toContain('proposed bundles only (73)');
    expect(block.textContent).toContain(
      `${MUSCLE_SOURCE_COVERAGE.sourcedBundles} of ${MUSCLE_SOURCE_COVERAGE.proposedTotal} proposed bundles`,
    );
    expect(block.textContent).toContain(`${MUSCLE_SOURCE_COVERAGE.valuesTotal} values`);
    expect(block.textContent).toContain(`${Object.keys(MUSCLE_SOURCE_SOURCES).length} sources`);
    expect(block.textContent).toContain('not used in activation or scoring');
    expect(block.textContent).toContain('not a diagnosis');
    expect(block.textContent).not.toMatch(/[А-Яа-яЁё]/);

    fireEvent.click(screen.getByTestId('motion-muscle-piriformis'));
    block = screen.getByTestId('motion-muscle-source');
    expect(block.getAttribute('data-source-status')).toBe('SOURCED');
    expect(block.textContent).toContain('2.5 cm²');
    expect(block.textContent).toContain('DOI 10.1371/journal.pone.0162963');
    expect(screen.getAllByTestId('motion-muscle-source-row').length).toBe(5);
    expect(block.textContent).not.toMatch(/[А-Яа-яЁё]/);

    fireEvent.click(screen.getByTestId('motion-muscle-multifidus'));
    block = screen.getByTestId('motion-muscle-source');
    expect(block.getAttribute('data-source-status')).toBe('NOT_FOUND');
    expect(screen.getByTestId('motion-muscle-source-empty').textContent).toContain('No data:');
    expect(block.textContent).not.toMatch(/[А-Яа-яЁё]/);

    fireEvent.click(screen.getByTestId('motion-muscle-piriformis'));
    act(() => setLocale('ru'));
    block = screen.getByTestId('motion-muscle-source');
    expect(block.textContent).toContain('Источник: PCSA / Fmax / Lopt (справочно)');
    expect(block.textContent).not.toContain('Source: PCSA');
  });
});

describe('BiomechanicsMotionSim — RU/EN итерации 17 (методика, фазы, пучки, кривая)', () => {
  beforeEach(() => {
    setLocale('ru');
  });
  afterEach(() => {
    cleanup();
    setLocale('ru');
  });

  it('RU: методика/покрытие/допущения/ограничения/описание/цепочка и подписи фаз — прежние строки', () => {
    render(<BiomechanicsMotionSim />);
    const method = screen.getByTestId('motion-panel-method').textContent ?? '';
    expect(method).toContain('Границы модели');
    expect(method).toContain('Модельная оценка 0..1: tensionNorm/activationNorm');
    expect(method).toContain('Только тяга (PULL)');
    expect(method).toContain('Основная сцена — 3D-анатомия · HD');
    expect(method).toContain('Режим «Кинематика»');
    expect(method).toContain('Движок: поддержано 7 суставов/DOF · extension 13');
    expect(method).toContain('Детерминированная 3D-модель полного тела: 35 суставов, 107 пучков');
    expect(method).toContain('Покрытие тела 8/8');
    expect(method).toContain('голова/шея');
    expect(method).toContain('Движок: поддержано 7 · расширение 13');
    expect(method).toContain('поддержано: ANKLE.dorsiflexion_plantarflexion');
    expect(method).toContain('Допущения спецификации');
    expect(method).toContain('Демонстрационная полная кинематическая цепь');
    expect(method).toContain('Ограничения спецификации');
    expect(method).toContain('Текущий движок поддерживает 7 суставов');
    expect(method).toContain('Кинематическая цепь и контакты');
    expect(method).toContain('Опора/контакт: rear_foot');
    expect(method).toContain('Описание: Прямой удар правой рукой из ортодоксальной стойки');

    expect(screen.getByTestId('motion-phase').textContent ?? '').toContain('Фаза: Стойка/защита');
    expect(screen.getByTestId('motion-phase-btn-guard').textContent ?? '').toContain('Стойка/защита');
    expect(screen.getByTestId('motion-slider').getAttribute('aria-valuetext')).toBe('0%, Стойка/защита');
    expect(screen.getByTestId('motion-model-note').textContent ?? '').toContain(
      'Детерминированная 3D-модель полного тела: 35 суставов, 107 пучков',
    );
    const muscles = screen.getByTestId('motion-panel-muscles').textContent ?? '';
    expect(muscles).toContain('Заявленные пучки');
    expect(muscles).toContain('режим:');
    expect(muscles).toContain('PULL · тянет origin ← insertion');
    const curves = screen.getByTestId('motion-panel-curves').textContent ?? '';
    expect(curves).toContain('Кривая угла');
    expect(curves).toContain('текущий угол');
    expect(curves).toContain('Только реальные углы из кадров спецификации');
  });

  it('EN: подписи фаз = labelEn спеки (straight-punch → squat), HUD/таймлайн/кнопки/aria-valuetext, RU-возврат', () => {
    setLocale('en');
    render(<BiomechanicsMotionSim />);
    const phase0En = rawSpec.phases[0].labelEn ?? '';
    const impactPhase = rawSpec.phases[4];
    expect(phase0En.trim().length).toBeGreaterThan(0);
    expect(screen.getByTestId('motion-phase').textContent ?? '').toContain(`Phase: ${phase0En}`);
    expect(screen.getByTestId('motion-phase-btn-guard').textContent ?? '').toContain(phase0En);

    fireEvent.click(screen.getByTestId(`motion-phase-btn-${impactPhase.id}`));
    expect(screen.getByTestId('motion-phase').textContent ?? '').toContain(String(impactPhase.labelEn));
    expect(screen.getByTestId('motion-slider').getAttribute('aria-valuetext')).toBe(`75%, ${impactPhase.labelEn}`);
    expect(screen.getByTestId('motion-timeline').textContent ?? '').toContain(String(impactPhase.labelEn));

    // Смена спеки на присед: фаза 75% сохраняется → фаза ascent (70% ≤ 75% < 88%).
    fireEvent.click(screen.getByTestId('motion-spec-select'));
    fireEvent.click(screen.getByTestId('motion-spec-option-barbell_back_squat_high_bar'));
    const squatPhase = rawSquatSpec.phases.filter((p) => p.phasePct <= 75).pop();
    expect(squatPhase?.labelEn).toBeTruthy();
    expect(screen.getByTestId('motion-phase').textContent ?? '').toContain(`Phase: ${squatPhase?.labelEn}`);
    expect(screen.getByTestId('motion-phase').textContent ?? '').not.toMatch(/[А-Яа-яЁё]/);
    expect(screen.getByTestId(`motion-phase-btn-${squatPhase?.id}`).textContent ?? '').toContain(
      squatPhase?.labelEn ?? '',
    );

    act(() => setLocale('ru'));
    expect(screen.getByTestId('motion-phase').textContent ?? '').toContain(squatPhase?.labelRu ?? '');
    expect(screen.getByTestId('motion-phase-btn-stand').textContent ?? '').toContain(
      'Исходная стойка со штангой на спине',
    );
  });

  it('EN: «Method»/«Bundles»/«Curves»/сцена и modelNote без кириллицы; RU-возврат сохраняет прежние строки', () => {
    setLocale('en');
    const { container } = render(<BiomechanicsMotionSim />);
    expect(screen.getByTestId('motion-panel-method').textContent ?? '').not.toMatch(/[А-Яа-яЁё]/);
    expect(screen.getByTestId('motion-panel-muscles').textContent ?? '').not.toMatch(/[А-Яа-яЁё]/);
    expect(screen.getByTestId('motion-panel-curves').textContent ?? '').not.toMatch(/[А-Яа-яЁё]/);
    expect(screen.getByTestId('motion-scene-note').textContent ?? '').not.toMatch(/[А-Яа-яЁё]/);
    expect(screen.getByTestId('motion-model-note').textContent ?? '').not.toMatch(/[А-Яа-яЁё]/);
    expect(screen.getByTestId('motion-model-note').textContent ?? '').toContain('Deterministic 3D full-body model');
    expect(screen.getByTestId('motion-panel-method').textContent ?? '').toContain('Specification assumptions');
    expect(screen.getByTestId('motion-panel-method').textContent ?? '').toContain(
      'Description: Straight right punch from an orthodox stance',
    );

    act(() => setLocale('ru'));
    expect(screen.getByTestId('motion-model-note').textContent ?? '').toContain('не диагноз');
    expect(screen.getByTestId('motion-model-note').textContent ?? '').toContain(
      'Детерминированная 3D-модель полного тела',
    );
    expect(screen.getByTestId('motion-panel-method').textContent ?? '').toContain('Допущения спецификации');
    expect(container.querySelector('[data-testid="motion-panel-method"]')?.textContent ?? '').toContain(
      'Описание: Прямой удар правой рукой',
    );
  });
});

const MOTION_SPEC_DIR = path.resolve(__dirname, '..', '..', '..', '..', 'data', 'biomechanics', 'motion-sim');
const CYRILLIC_RE = /[А-Яа-яЁё]/;

describe('BiomechanicsMotionSim — EN примечаний пучков, ошибок симуляции и 24 спек (итерация 18)', () => {
  beforeEach(() => {
    setLocale('ru');
  });
  afterEach(() => {
    cleanup();
    setLocale('ru');
  });

  it('MOTION_MUSCLE_NOTE_EN покрывает все уникальные muscles[].note из 24 JSON-спек: EN без кириллицы, proposed-суффикс, RU passthrough, unknown/prototype → fallback', () => {
    const files = fs.readdirSync(MOTION_SPEC_DIR).filter((f) => f.endsWith('.spec.json'));
    expect(files.length).toBeGreaterThanOrEqual(24);
    const notes: string[] = [];
    for (const file of files) {
      const raw = JSON.parse(fs.readFileSync(path.join(MOTION_SPEC_DIR, file), 'utf8')) as {
        muscles?: Array<{ note?: unknown }>;
      };
      for (const m of raw.muscles ?? []) {
        if (typeof m.note === 'string' && m.note.trim()) notes.push(m.note);
      }
    }
    const unique = Array.from(new Set(notes));
    expect(unique.length).toBeGreaterThanOrEqual(115);
    expect(Object.keys(MOTION_MUSCLE_NOTE_EN).length).toBeGreaterThanOrEqual(unique.length);

    for (const note of unique) {
      const en = motionMuscleNoteEn('en', note);
      expect(en.trim().length).toBeGreaterThan(0);
      expect(en).not.toMatch(CYRILLIC_RE);
      expect(en).not.toBe(note);
      // RU → исходная строка байт-в-байт.
      expect(motionMuscleNoteEn('ru', note)).toBe(note);
    }
    for (const [ru, en] of Object.entries(MOTION_MUSCLE_NOTE_EN)) {
      expect(ru).toMatch(CYRILLIC_RE);
      expect(en.trim().length).toBeGreaterThan(0);
      expect(en).not.toMatch(CYRILLIC_RE);
      expect(motionMuscleNoteEn('en', ru)).toBe(en);
    }

    // Суффикс proposed-пучка из full-body.ts: переводится база + EN-суффикс.
    const suffixRu = ' · нормированная модельная оценка (proposed-пучок вне MUSCLE_CATALOG; не физиологическая сила)';
    const suffixEn = ' · normalized model estimate (proposed bundle outside MUSCLE_CATALOG; not a physiological force)';
    const baseRu = 'глубокая ротация/стабилизация тазобедренного сустава';
    const baseEn = motionMuscleNoteEn('en', baseRu);
    expect(baseEn).not.toMatch(CYRILLIC_RE);
    const proposedEn = motionMuscleNoteEn('en', `${baseRu}${suffixRu}`);
    expect(proposedEn).toBe(`${baseEn}${suffixEn}`);
    expect(proposedEn).not.toMatch(CYRILLIC_RE);
    expect(motionMuscleNoteEn('ru', `${baseRu}${suffixRu}`)).toBe(`${baseRu}${suffixRu}`);
    expect(motionMuscleNoteEn('en', suffixRu.slice(3))).toBe(suffixEn.slice(3));

    // Неизвестная строка и prototype-ключи → честный RU-fallback (не функция/не undefined).
    for (const unknown of ['неизвестное примечание', 'constructor', '__proto__', 'toString', 'hasOwnProperty']) {
      expect(motionMuscleNoteEn('en', unknown)).toBe(unknown);
    }
    // Неизвестная база с proposed-суффиксом → исходная строка целиком.
    const unknownProposed = `неизвестная база${suffixRu}`;
    expect(motionMuscleNoteEn('en', unknownProposed)).toBe(unknownProposed);
  });

  it('motionSimulationErrorEn: RU passthrough, EN для русской ошибки валидатора — короткое честное EN, латинская строка как есть', () => {
    const ruValidator = 'FullBodyMotionSpec невалидна: muscles[0] test: нет такого пучка';
    expect(motionSimulationErrorEn('ru', ruValidator)).toBe(ruValidator);
    expect(motionSimulationErrorEn('ru', 'latin error as is')).toBe('latin error as is');

    const enValidator = motionSimulationErrorEn('en', ruValidator);
    expect(enValidator).toBe('invalid movement specification');
    expect(enValidator).not.toMatch(CYRILLIC_RE);
    expect(motionSimulationErrorEn('en', 'FullBodyMotionSpec невалидна')).toBe('invalid movement specification');
    expect(motionSimulationErrorEn('en', 'какая-то русская ошибка')).toBe('invalid movement specification');

    expect(motionSimulationErrorEn('en', 'curve is empty')).toBe('curve is empty');
    expect(motionSimulationErrorEn('en', '')).toBe('');
  });

  it('EN: .bm-note выбранного пучка без кириллицы (existing и proposed с суффиксом), RU-возврат — исходная строка', () => {
    setLocale('en');
    const { unmount } = render(<BiomechanicsMotionSim />);
    // Дефолтный пучок straight-punch — gluteus_maximus_superior (existing): перевод без proposed-суффикса.
    const gluteNote = rawSpec.muscles.find((m) => m.bundleId === 'gluteus_maximus_superior')?.note ?? '';
    expect(gluteNote.trim().length).toBeGreaterThan(0);
    let card = screen.getByTestId('motion-selected-muscle');
    let note = card.querySelector('.bm-note') as HTMLElement | null;
    expect(note).not.toBeNull();
    expect(note!.textContent).not.toMatch(CYRILLIC_RE);
    expect(note!.textContent).toBe(motionMuscleNoteEn('en', gluteNote));
    expect(note!.textContent).not.toContain('MUSCLE_CATALOG');

    // proposed-пучок piriformis: перевод базы + EN-суффикс proposed.
    fireEvent.click(screen.getByTestId('motion-muscle-piriformis'));
    card = screen.getByTestId('motion-selected-muscle');
    note = card.querySelector('.bm-note') as HTMLElement | null;
    expect(note).not.toBeNull();
    expect(note!.textContent).not.toMatch(CYRILLIC_RE);
    expect(note!.textContent).toContain('deep hip rotation/stabilization of the hip joint');
    expect(note!.textContent).toContain(
      'normalized model estimate (proposed bundle outside MUSCLE_CATALOG; not a physiological force)',
    );

    // Возврат в RU показывает исходную RU-строку.
    act(() => setLocale('ru'));
    note = screen.getByTestId('motion-selected-muscle').querySelector('.bm-note') as HTMLElement | null;
    expect(note).not.toBeNull();
    expect(note!.textContent).toContain('глубокая ротация/стабилизация тазобедренного сустава');
    expect(note!.textContent).toContain(
      'нормированная модельная оценка (proposed-пучок вне MUSCLE_CATALOG; не физиологическая сила)',
    );
    unmount();
  });

  it('EN: все 24 спеки библиотеки без кириллицы в titleEn/фазах/modelNote/phaseLabel/method и note пучков', () => {
    setLocale('en');
    const files = fs.readdirSync(MOTION_SPEC_DIR).filter((f) => f.endsWith('.spec.json'));
    expect(files.length).toBeGreaterThanOrEqual(24);
    const { container } = render(<BiomechanicsMotionSim />);

    for (const file of files) {
      const raw = JSON.parse(fs.readFileSync(path.join(MOTION_SPEC_DIR, file), 'utf8')) as {
        slug?: string;
        titleEn?: string;
        phases?: Array<{ id?: string; labelEn?: string }>;
        muscles?: Array<{ bundleId?: string; note?: string }>;
      };
      expect(typeof raw.slug).toBe('string');
      expect(typeof raw.titleEn === 'string' && raw.titleEn.trim().length > 0).toBe(true);
      expect(raw.titleEn).not.toMatch(CYRILLIC_RE);
      // В спеке все фазы имеют непустой labelEn без кириллицы.
      expect((raw.phases ?? []).length).toBeGreaterThan(0);
      for (const p of raw.phases ?? []) {
        expect(typeof p.labelEn === 'string' && p.labelEn.trim().length > 0).toBe(true);
        expect(p.labelEn).not.toMatch(CYRILLIC_RE);
      }

      // Движок: modelNoteEn и phaseLabelEn в каждом кадре; note всех пучков переводятся без кириллицы.
      const spec = raw as unknown as Parameters<typeof simulateFullBodyCurve>[0];
      const curve = simulateFullBodyCurve(spec, { stepPct: 5 });
      expect(curve.frames.length).toBeGreaterThan(0);
      for (const frame of curve.frames) {
        expect(String(frame.modelNoteEn ?? '').length).toBeGreaterThan(0);
        expect(String(frame.modelNoteEn ?? '')).not.toMatch(CYRILLIC_RE);
        expect(String(frame.phaseLabelEn ?? '').length).toBeGreaterThan(0);
        expect(String(frame.phaseLabelEn ?? '')).not.toMatch(CYRILLIC_RE);
        for (const m of frame.muscles) {
          if (m.note) {
            const en = motionMuscleNoteEn('en', m.note);
            expect(en.trim().length).toBeGreaterThan(0);
            expect(en).not.toMatch(CYRILLIC_RE);
          }
        }
      }

      // UI: переключение на каждую спеку из библиотеки — title/фазы/modelNote/методика/note пучка без RU.
      fireEvent.click(screen.getByTestId('motion-spec-select'));
      fireEvent.click(screen.getByTestId(`motion-spec-option-${raw.slug}`));
      const title = screen.getByTestId('motion-spec-title').textContent ?? '';
      expect(title).toBe(raw.titleEn);
      expect(title).not.toMatch(CYRILLIC_RE);
      expect(screen.getByTestId('motion-phase').textContent ?? '').not.toMatch(CYRILLIC_RE);
      expect(screen.getByTestId('motion-model-note').textContent ?? '').not.toMatch(CYRILLIC_RE);
      expect(screen.getByTestId('motion-model-note').textContent ?? '').toContain('Deterministic 3D full-body model');
      for (const btn of phaseButtons(container)) {
        expect(btn.textContent ?? '').not.toMatch(CYRILLIC_RE);
      }
      expect(screen.getByTestId('motion-panel-method').textContent ?? '').not.toMatch(CYRILLIC_RE);
      const note = screen.getByTestId('motion-selected-muscle').querySelector('.bm-note') as HTMLElement | null;
      if (note) {
        expect(note.textContent ?? '').not.toMatch(CYRILLIC_RE);
        expect((note.textContent ?? '').trim().length).toBeGreaterThan(0);
      }
    }
  });
});

describe('BiomechanicsMotionSim — ветка simulation.error (RU/EN)', () => {
  const originalError = 'FullBodyMotionSpec невалидна: тест';

  beforeEach(() => {
    fullBodySimMock.throwOnSimulate = true;
    setLocale('ru');
  });
  afterEach(() => {
    fullBodySimMock.throwOnSimulate = false;
    cleanup();
    setLocale('ru');
  });

  it('EN: motion-error показывает английский шаблон и invalid movement specification без кириллицы; RU — прежний текст и исходное сообщение', () => {
    try {
      act(() => setLocale('en'));
      render(<BiomechanicsMotionSim />);
      const alert = screen.getByTestId('motion-error');
      expect(alert.getAttribute('role')).toBe('alert');
      const enText = alert.textContent ?? '';
      expect(enText).toContain('Failed to build the full-body simulation:');
      expect(enText).toContain('invalid movement specification');
      expect(enText).not.toMatch(CYRILLIC_RE);
      expect(enText).not.toContain('FullBodyMotionSpec невалидна');
      expect(screen.queryByTestId('motion-empty')).toBeNull();

      act(() => setLocale('ru'));
      const ruText = screen.getByTestId('motion-error').textContent ?? '';
      expect(ruText).toContain('Не удалось построить симуляцию полного тела:');
      expect(ruText).toContain(originalError);
    } finally {
      fullBodySimMock.throwOnSimulate = false;
      act(() => setLocale('ru'));
    }
  });
});

describe('BiomechanicsMotionSim — locale для HQ-сцены BiomechanicsOpenAnatomy3D (регрессия EN)', () => {
  beforeEach(() => {
    openAnatomyCapture.enabled = false;
    openAnatomyCapture.locales = [];
    setLocale('ru');
  });
  afterEach(() => {
    openAnatomyCapture.enabled = false;
    openAnatomyCapture.locales = [];
    cleanup();
    setLocale('ru');
  });

  it('RU по умолчанию → locale="ru"; EN → locale="en"; при захвате сцена деградирует в SVG-фолбэк как в jsdom', () => {
    try {
      openAnatomyCapture.enabled = true;

      // RU (дефолт): Motion Studio передаёт locale="ru" в HQ-сцену.
      openAnatomyCapture.locales = [];
      const ruRender = render(<BiomechanicsMotionSim />);
      expect(openAnatomyCapture.locales.length).toBeGreaterThan(0);
      expect(openAnatomyCapture.locales[0]).toBe('ru');
      expect(openAnatomyCapture.locales.every((l) => l === 'ru')).toBe(true);
      // onUnavailable из захвата переводит родителя в честный SVG-фолбэк (как реальный jsdom-путь).
      expect(screen.getByTestId('motion-stage').getAttribute('data-scene')).toBe('svg-fallback');
      expect(screen.getByTestId('motion-svg')).toBeTruthy();
      ruRender.unmount();
      cleanup();

      // EN: тот же компонент получает locale="en".
      act(() => setLocale('en'));
      openAnatomyCapture.locales = [];
      render(<BiomechanicsMotionSim />);
      expect(openAnatomyCapture.locales.length).toBeGreaterThan(0);
      expect(openAnatomyCapture.locales[0]).toBe('en');
      expect(openAnatomyCapture.locales.every((l) => l === 'en')).toBe(true);
      expect(screen.getByTestId('motion-stage').getAttribute('data-scene')).toBe('svg-fallback');
      expect(screen.getByTestId('motion-svg')).toBeTruthy();
    } finally {
      openAnatomyCapture.enabled = false;
      openAnatomyCapture.locales = [];
      act(() => setLocale('ru'));
    }
  });
});

describe('BiomechanicsMotionSim — Wave 3: Живой 3D-риг (118 костей) в Motion Studio (RU/EN)', () => {
  afterEach(() => {
    cleanup();
    setLocale('ru');
  });

  it('кнопка motion-stage-live переключает data-scene-mode="live", взаимоисключающе с HQ/Kinematic, EN без кириллицы и утечек брендов', () => {
    render(<BiomechanicsMotionSim />);
    const stage = screen.getByTestId('motion-stage');
    const hqBtn = screen.getByTestId('motion-stage-hq');
    const liveBtn = screen.getByTestId('motion-stage-live');
    const kinBtn = screen.getByTestId('motion-stage-kinematic');

    expect(stage.getAttribute('data-scene-mode')).toBe('hq');
    expect(hqBtn.getAttribute('aria-pressed')).toBe('true');
    expect(liveBtn.getAttribute('aria-pressed')).toBe('false');
    expect(liveBtn.textContent).toBe('Живой 3D-риг (118 костей)');

    fireEvent.click(liveBtn);
    expect(stage.getAttribute('data-scene-mode')).toBe('live');
    expect(liveBtn.getAttribute('aria-pressed')).toBe('true');
    expect(hqBtn.getAttribute('aria-pressed')).toBe('false');
    expect(kinBtn.getAttribute('aria-pressed')).toBe('false');
    // В jsdom WebGL недоступен → честная деградация в SVG-фолбэк при выбранном live-режиме (без примитивов).
    expect(stage.getAttribute('data-scene')).toBe('svg-fallback');
    expect(liveBtn.getAttribute('title') ?? '').toContain('118 костей');
    expect(stage.textContent ?? '').not.toMatch(/Open Anatomy|BodyParts3D|CC BY 4\.0|TalkToFit/i);

    act(() => setLocale('en'));
    expect(liveBtn.textContent).toBe('Live 3D rig (118 bones)');
    expect(liveBtn.textContent).not.toMatch(CYRILLIC_RE);
    expect(liveBtn.getAttribute('title') ?? '').toContain('118 bones');
    expect(liveBtn.getAttribute('title') ?? '').not.toMatch(CYRILLIC_RE);
    const noteEn = screen.getByTestId('motion-scene-note').textContent ?? '';
    expect(noteEn).not.toMatch(CYRILLIC_RE);
    expect(noteEn).not.toMatch(/Open Anatomy|BodyParts3D|CC BY 4\.0|TalkToFit/i);
  });
});
