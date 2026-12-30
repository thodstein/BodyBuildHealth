/**
 * biomechanics-live-anatomy.test.tsx — «живой риг» HQ-анатомии (human-muscle-rig v1.2.0) во вкладке «Анатомия · 3D».
 *
 * В jsdom нет WebGL: мок `three.WebGLRenderer` бросает исключение → живой вьюер обязан честно
 * деградировать в fallback без примитивов вместо анатомии (как в соседних тестах биомеханики).
 * Проверяем: HQ-режим по умолчанию (прежние test-id и список 41 мышцы) и переключение на live;
 * 28 групп движка (включая 4 ранее безмешевые: mastication, deep_hip_rotators, hip, shoulder),
 * покрытие HMR 28/28 и 102/107 (+ 5 пучков без меша), карточку выбранной группы;
 * клип-селект (rest + 8 клипов), play/pause и таймлайн; RU/EN-переключение live-режима.
 */
import React from 'react';
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { BiomechanicsAnatomyPanel } from '../BiomechanicsAnatomyPanel';
import { setLocale } from '../BiomechanicsI18n';
import { heatmapColor } from '../../../../engines/biomechanics/muscles';
import {
  HMR_CLIPS,
  HMR_COVERAGE,
  HMR_ENGINE_GROUP_IDS,
  HMR_ENGINE_GROUP_STRUCTURE_IDS,
  HMR_UNMAPPED_BUNDLES,
  hmrCellsForEngineGroup,
  hmrStructuresForEngineGroup,
  hmrCellUv,
  type HmrGroupId,
} from '../../../../data/biomechanics/human-muscle-rig-map';
import {
  computeBundlePaletteCells,
  disposeObject,
  groundOffsetForMinY,
  hmrCellFromUv,
  paintCell,
  paletteColorForStructure,
} from '../BiomechanicsLiveAnatomy3D';
import { HMR_RETARGET_NOTE_EN, HMR_RETARGET_NOTE_RU } from '../../../../engines/biomechanics/hmr-retarget';
import rawStraightPunchSpec from '../../../../data/biomechanics/motion-sim/straight-punch.spec.json';
import rawStepUpSpec from '../../../../data/biomechanics/motion-sim/step-up.spec.json';
import rawSquatSpec from '../../../../data/biomechanics/motion-sim/barbell-back-squat.spec.json';
import rawBenchSpec from '../../../../data/biomechanics/motion-sim/barbell-bench-press.spec.json';
import rawDeadliftSpec from '../../../../data/biomechanics/motion-sim/barbell-deadlift.spec.json';

// В jsdom нет WebGL: vьюер живого рига обязан деградировать в честный fallback без примитивов.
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

beforeEach(() => {
  cleanup();
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
  setLocale('ru');
});

afterEach(() => {
  cleanup();
  setLocale('ru');
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

function goLive() {
  fireEvent.click(screen.getByTestId('anatomy-mode-live'));
}

describe('BiomechanicsAnatomyPanel — режимы HQ / Live rig', () => {
  it('HQ по умолчанию: прежние test-id и 41 мышца, live-вьюера нет, без «Open Anatomy» в HQ-тексте', () => {
    const { container } = render(<BiomechanicsAnatomyPanel />);
    expect(screen.getByTestId('biomech-anatomy-panel')).toBeTruthy();
    const hqBtn = screen.getByTestId('anatomy-mode-hq');
    const liveBtn = screen.getByTestId('anatomy-mode-live');
    expect(hqBtn.getAttribute('aria-pressed')).toBe('true');
    expect(liveBtn.getAttribute('aria-pressed')).toBe('false');
    // «Open Anatomy» в HQ-тексте запрещён прежним тестом панели (честная нейтральная подпись).
    expect(hqBtn.textContent ?? '').not.toMatch(/Open Anatomy/i);

    expect(screen.getByTestId('anatomy-muscle-quadriceps_l')).toBeTruthy();
    expect(container.querySelectorAll('[data-testid^="anatomy-muscle-"]').length).toBe(41);
    expect(screen.getByTestId('anatomy-layer-skin')).toBeTruthy();
    expect(screen.getByTestId('anatomy-scene')).toBeTruthy();
    expect(screen.getByTestId('anatomy-bundle-coverage').textContent).toContain('92 из 107');

    // Live-канваса/вьюера в HQ-режиме нет.
    expect(screen.queryByTestId('live-anatomy-3d')).toBeNull();
    expect(screen.queryByTestId('live-anatomy-fallback')).toBeNull();
    expect(screen.queryByTestId('biomech-anatomy-live')).toBeNull();
  });

  it('переключение на live: честный fallback без WebGL; возврат в HQ восстанавливает список мышц', () => {
    const { container } = render(<BiomechanicsAnatomyPanel />);
    goLive();

    expect(screen.getByTestId('anatomy-mode-live').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('anatomy-mode-hq').getAttribute('aria-pressed')).toBe('false');

    const viewer = screen.getByTestId('live-anatomy-3d');
    expect(viewer.getAttribute('data-status')).toBe('unavailable');
    expect(viewer.getAttribute('data-sex')).toBe('male');
    expect(viewer.getAttribute('data-clip')).toBe('rest');
    const fallback = screen.getByTestId('live-anatomy-fallback');
    expect(fallback.textContent).toContain('LIVE РИГ НЕДОСТУПЕН');
    expect(fallback.textContent).toMatch(/не подменяется примитивами/);
    expect(fallback.textContent).not.toMatch(/cylinder|capsule|огуречик/i);
    expect(container.querySelector('canvas')).toBeNull();
    // В live-режиме прежнего списка 41 мышцы нет.
    expect(screen.queryByTestId('anatomy-muscle-quadriceps_l')).toBeNull();
    const status = screen.getByTestId('live-anatomy-status');
    expect(status.textContent).toMatch(/Live rig недоступен/);
    expect(status.textContent).toMatch(/не подменяется примитивами/);

    // Смена пола в live пересоздаёт вьюер (key={sex}) и снова честно даёт fallback.
    fireEvent.click(screen.getByTestId('anatomy-sex-female'));
    expect(screen.getByTestId('live-anatomy-3d').getAttribute('data-sex')).toBe('female');
    expect(screen.getByTestId('live-anatomy-fallback')).toBeTruthy();

    // Назад в HQ — прежний список 41 мышцы и HQ-сцена возвращаются, live-вьюер размонтирован.
    fireEvent.click(screen.getByTestId('anatomy-mode-hq'));
    expect(screen.getByTestId('anatomy-mode-hq').getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByTestId('live-anatomy-3d')).toBeNull();
    expect(screen.queryByTestId('live-anatomy-fallback')).toBeNull();
    expect(screen.getByTestId('anatomy-muscle-quadriceps_l')).toBeTruthy();
    expect(container.querySelectorAll('[data-testid^="anatomy-muscle-"]').length).toBe(41);
  });

  it('28 групп движка (включая mastication/deep_hip_rotators/hip/shoulder), покрытие 28/28 и 102/107, карточка', () => {
    render(<BiomechanicsAnatomyPanel />);
    goLive();

    const groupButtons = screen.getAllByTestId(/^live-anatomy-group-/);
    expect(groupButtons.length).toBe(28);
    expect(HMR_ENGINE_GROUP_IDS.length).toBe(28);

    for (const groupId of HMR_ENGINE_GROUP_IDS) {
      expect(screen.getByTestId(`live-anatomy-group-${groupId}`), groupId).toBeTruthy();
      expect(hmrCellsForEngineGroup(groupId).length, `${groupId} cells`).toBeGreaterThan(0);
      expect(hmrStructuresForEngineGroup(groupId).length, `${groupId} structures`).toBeGreaterThan(0);
      expect(HMR_ENGINE_GROUP_STRUCTURE_IDS[groupId].length, `${groupId} ids`).toBeGreaterThan(0);
    }

    // 4 группы, ранее остававшиеся без меша в HQ Open Anatomy, теперь имеют ячейки и структуры HMR.
    for (const groupId of ['mastication', 'deep_hip_rotators', 'hip', 'shoulder']) {
      expect(HMR_ENGINE_GROUP_IDS, groupId).toContain(groupId);
      expect(hmrCellsForEngineGroup(groupId).length, `${groupId} cells`).toBeGreaterThan(0);
      expect(hmrStructuresForEngineGroup(groupId).length, `${groupId} structures`).toBeGreaterThan(0);
      expect(screen.getByTestId(`live-anatomy-group-${groupId}`)).toBeTruthy();
    }

    // Честное покрытие из HMR_COVERAGE (не хардкод): 28/28 групп, 102/107 пучков, 5 без меша.
    expect(HMR_COVERAGE.engineGroupsTotal).toBe(28);
    expect(HMR_COVERAGE.engineGroupsMapped).toBe(28);
    expect(HMR_COVERAGE.bundlesTotal).toBe(107);
    expect(HMR_COVERAGE.bundlesMapped).toBe(102);
    expect(HMR_COVERAGE.unmappedBundleIds).toEqual([
      'longus_colli',
      'diaphragm',
      'subclavius',
      'fibularis_tertius',
      'plantaris',
    ]);
    expect(HMR_UNMAPPED_BUNDLES).toEqual([...HMR_COVERAGE.unmappedBundleIds]);
    const coverage = screen.getByTestId('live-anatomy-coverage').textContent ?? '';
    expect(coverage).toContain('28/28');
    expect(coverage).toContain('102/107');
    expect(coverage).toContain('без меша в HMR');
    for (const bundleId of HMR_COVERAGE.unmappedBundleIds) {
      expect(coverage).toContain(bundleId);
    }

    // Выбор группы обновляет карточку live-anatomy-selected (структуры HMR + пучки движка).
    fireEvent.click(screen.getByTestId('live-anatomy-group-quadriceps'));
    expect(screen.getByTestId('live-anatomy-group-quadriceps').getAttribute('aria-pressed')).toBe('true');
    const card = screen.getByTestId('live-anatomy-selected');
    expect(card.textContent ?? '').toContain('Квадрицепс');
    expect(card.textContent ?? '').toContain('quadriceps');
    expect(card.textContent ?? '').toContain('Rectus femoris');
    const bundles = screen.getByTestId('live-anatomy-selected-group-bundles').textContent ?? '';
    for (const bundleId of ['rectus_femoris', 'vastus_lateralis', 'vastus_medialis', 'vastus_intermedius']) {
      expect(bundles).toContain(bundleId);
    }

    fireEvent.click(screen.getByTestId('live-anatomy-group-mastication'));
    expect(screen.getByTestId('live-anatomy-group-mastication').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('live-anatomy-group-quadriceps').getAttribute('aria-pressed')).toBe('false');
    const card2 = screen.getByTestId('live-anatomy-selected');
    expect(card2.textContent ?? '').toContain('Жевательные');
    expect(card2.textContent ?? '').toContain('mastication');
    expect(card2.textContent ?? '').toContain('Masseter');
    const bundles2 = screen.getByTestId('live-anatomy-selected-group-bundles').textContent ?? '';
    expect(bundles2).toContain('masseter');
    expect(bundles2).toContain('temporalis');

    // Снятие выбора возвращает пустую подсказку.
    fireEvent.click(screen.getByTestId('live-anatomy-clear-selection'));
    expect(screen.getByTestId('live-anatomy-selected').textContent ?? '').toMatch(/Выберите группу движка/);
  });

  it('клип-селект: rest + 8 клипов; play/pause меняет aria-pressed; таймлайн меняет value', () => {
    render(<BiomechanicsAnatomyPanel />);
    goLive();

    const play = screen.getByTestId('live-anatomy-play') as HTMLButtonElement;
    const timeline = screen.getByTestId('live-anatomy-timeline') as HTMLInputElement;
    expect(play.getAttribute('aria-pressed')).toBe('false');
    expect(play.disabled).toBe(true);
    expect(timeline.disabled).toBe(true);

    const trigger = screen.getByTestId('live-anatomy-clip-select');
    fireEvent.click(trigger);
    expect(screen.getByTestId('live-anatomy-clip-listbox')).toBeTruthy();
    const options = screen.getAllByRole('option');
    expect(options.length).toBe(HMR_CLIPS.length + 1);
    expect(screen.getByTestId('live-anatomy-clip-rest')).toBeTruthy();
    for (const clipName of HMR_CLIPS) {
      const opt = screen.getByTestId(`live-anatomy-clip-${clipName}`);
      expect(opt.textContent, clipName).toContain(clipName);
    }

    // Выбор клипа squat: меню закрывается, вьюер получает data-clip, play/таймлайн активны.
    fireEvent.click(screen.getByTestId('live-anatomy-clip-squat'));
    expect(screen.queryByTestId('live-anatomy-clip-listbox')).toBeNull();
    expect(screen.getByTestId('live-anatomy-3d').getAttribute('data-clip')).toBe('squat');
    expect(trigger.textContent ?? '').toContain('squat');
    expect(trigger.textContent ?? '').toContain('Приседания');
    expect(play.disabled).toBe(false);
    expect(timeline.disabled).toBe(false);

    fireEvent.click(play);
    expect(play.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(play);
    expect(play.getAttribute('aria-pressed')).toBe('false');

    expect(timeline.value).toBe('0');
    fireEvent.change(timeline, { target: { value: '50' } });
    expect(timeline.value).toBe('50');
    expect(screen.getByTestId('live-anatomy-3d').getAttribute('data-clip')).toBe('squat');

    // Возврат в rest: data-clip=rest, play/таймлайн снова неактивны.
    fireEvent.click(trigger);
    fireEvent.click(screen.getByTestId('live-anatomy-clip-rest'));
    expect(screen.getByTestId('live-anatomy-3d').getAttribute('data-clip')).toBe('rest');
    expect(play.getAttribute('aria-pressed')).toBe('false');
    expect(play.disabled).toBe(true);
    expect(timeline.disabled).toBe(true);
    expect(timeline.value).toBe('0');
  });

  it('EN-режим live: подписи без кириллицы (режим, Live rig, слои, покрытие, play, статус); возврат RU', () => {
    render(<BiomechanicsAnatomyPanel />);
    goLive();
    // Заполняем карточку и выбираем клип, чтобы проверить EN и в них.
    fireEvent.click(screen.getByTestId('live-anatomy-group-quadriceps'));
    fireEvent.click(screen.getByTestId('live-anatomy-clip-select'));
    fireEvent.click(screen.getByTestId('live-anatomy-clip-squat'));

    act(() => setLocale('en'));

    expect(screen.getByTestId('anatomy-mode-hq').textContent).toBe('HQ anatomy · 147 structures');
    expect(screen.getByTestId('anatomy-mode-live').textContent).toBe('Live rig · LBS');
    expect(screen.getByTestId('live-anatomy-layer-muscles').textContent).toBe('Muscles');
    expect(screen.getByTestId('live-anatomy-layer-bones').textContent).toBe('Bones');
    expect(screen.getByTestId('live-anatomy-layer-connective').textContent).toBe('Connective');
    expect(screen.getByTestId('live-anatomy-layer-shell').textContent).toBe('Shell');

    const coverage = screen.getByTestId('live-anatomy-coverage').textContent ?? '';
    expect(coverage).toContain('28/28');
    expect(coverage).toContain('102/107');
    expect(coverage).toContain('engine groups');
    expect(coverage).toContain('bundles');
    expect(coverage).toContain('no mesh in HMR');
    expect(coverage).not.toMatch(/[А-Яа-яЁё]/);

    const play = screen.getByTestId('live-anatomy-play');
    expect(play.textContent).toContain('Play');
    expect(play.textContent).not.toMatch(/[А-Яа-яЁё]/);
    expect(screen.getByTestId('live-anatomy-timeline').getAttribute('aria-label')).toBe('Animation timeline, %');
    expect(screen.getByTestId('live-anatomy-clip-select').textContent ?? '').toContain('Squat');
    expect(screen.getByTestId('live-anatomy-clip-select').textContent ?? '').not.toMatch(/Приседания/);

    const status = screen.getByTestId('live-anatomy-status').textContent ?? '';
    expect(status).toContain('Live rig unavailable');
    expect(status).toContain('not replaced by primitives');
    expect(status).not.toMatch(/[А-Яа-яЁё]/);

    const card = screen.getByTestId('live-anatomy-selected').textContent ?? '';
    expect(card).toContain('Quadriceps');
    expect(card).toContain('Rectus femoris');
    expect(card).not.toMatch(/[А-Яа-яЁё]/);

    // Весь live-блок (включая fallback вьюера и атрибуцию) без кириллицы в EN.
    const liveBlock = screen.getByTestId('biomech-anatomy-live');
    expect(liveBlock.textContent ?? '').not.toMatch(/[А-Яа-яЁё]/);
    expect(screen.getByTestId('live-anatomy-fallback').textContent).toContain('LIVE RIG UNAVAILABLE');

    // Возврат в RU: прежние русские подписи, live-вьюер снова с русским fallback.
    act(() => setLocale('ru'));
    expect(screen.getByTestId('anatomy-mode-hq').textContent).toBe('HQ-анатомия · 147 структур');
    expect(screen.getByTestId('live-anatomy-layer-muscles').textContent).toBe('Мышцы');
    expect(screen.getByTestId('live-anatomy-play').textContent).toContain('Воспроизвести');
    expect(screen.getByTestId('live-anatomy-status').textContent).toContain('Live rig недоступен');
    expect(screen.getByTestId('live-anatomy-fallback').textContent).toContain('LIVE РИГ НЕДОСТУПЕН');
    expect(screen.getByTestId('live-anatomy-selected').textContent).toContain('Квадрицепс');
  });
});

describe('BiomechanicsAnatomyPanel — live rig: «Поза по движению» (retarget FULL_BODY → HMR)', () => {
  it('live: секция позы — toggle, селектор 5 спек, фаза, reset, честная пометка; в HQ её нет', () => {
    render(<BiomechanicsAnatomyPanel />);
    expect(screen.queryByTestId('live-anatomy-pose-controls')).toBeNull();
    goLive();

    const controls = screen.getByTestId('live-anatomy-pose-controls');
    expect(controls).toBeTruthy();
    expect(controls.getAttribute('data-pose-on')).toBe('false');
    expect(controls.getAttribute('data-pose-spec')).toBe(rawStraightPunchSpec.slug);
    expect(controls.getAttribute('data-pose-phase')).toBe('0');

    const toggle = screen.getByTestId('live-anatomy-pose-toggle');
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    expect(toggle.textContent).toContain('Поза по движению');

    const phase = screen.getByTestId('live-anatomy-pose-phase') as HTMLInputElement;
    expect(phase.disabled).toBe(true);
    expect(phase.value).toBe('0');
    const reset = screen.getByTestId('live-anatomy-pose-reset') as HTMLButtonElement;
    expect(reset.disabled).toBe(true);
    expect(reset.textContent).toBe('Сбросить позу');

    const specSelect = screen.getByTestId('live-anatomy-spec-select');
    expect(specSelect.textContent).toContain(rawStraightPunchSpec.titleRu);
    fireEvent.click(specSelect);
    expect(screen.getByTestId('live-anatomy-spec-listbox')).toBeTruthy();
    expect(screen.getAllByRole('option').length).toBe(5);
    expect(screen.getByTestId('live-anatomy-spec-option-straight_punch_right').getAttribute('aria-selected')).toBe(
      'true',
    );
    for (const slug of [
      rawStraightPunchSpec.slug,
      rawStepUpSpec.slug,
      rawSquatSpec.slug,
      rawBenchSpec.slug,
      rawDeadliftSpec.slug,
    ]) {
      expect(screen.getByTestId(`live-anatomy-spec-option-${slug}`), slug).toBeTruthy();
    }
    fireEvent.keyDown(screen.getByTestId('live-anatomy-spec-listbox'), { key: 'Escape' });
    expect(screen.queryByTestId('live-anatomy-spec-listbox')).toBeNull();

    const note = screen.getByTestId('live-anatomy-pose-note').textContent ?? '';
    expect(note).toBe(HMR_RETARGET_NOTE_RU);
    expect(note).toContain('не суставная точность');
    expect(note).toContain('не диагноз');
    expect(screen.getByTestId('live-anatomy-3d').getAttribute('data-pose-source')).toBe('rest');
  });

  it('live: включение позы → data-pose-source=motion; фаза/спека меняют состояние; reset выключает позу', () => {
    render(<BiomechanicsAnatomyPanel />);
    goLive();
    const toggle = screen.getByTestId('live-anatomy-pose-toggle');
    const phase = screen.getByTestId('live-anatomy-pose-phase') as HTMLInputElement;
    const controls = screen.getByTestId('live-anatomy-pose-controls');
    const viewer = () => screen.getByTestId('live-anatomy-3d');

    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    expect(phase.disabled).toBe(false);
    expect(controls.getAttribute('data-pose-on')).toBe('true');
    expect(viewer().getAttribute('data-pose-source')).toBe('motion');

    fireEvent.change(phase, { target: { value: '50' } });
    expect(phase.value).toBe('50');
    expect(controls.getAttribute('data-pose-phase')).toBe('50');
    expect(viewer().getAttribute('data-pose-source')).toBe('motion');

    fireEvent.click(screen.getByTestId('live-anatomy-spec-select'));
    fireEvent.click(screen.getByTestId('live-anatomy-spec-option-barbell_back_squat_high_bar'));
    expect(screen.queryByTestId('live-anatomy-spec-listbox')).toBeNull();
    expect(controls.getAttribute('data-pose-spec')).toBe('barbell_back_squat_high_bar');
    expect(screen.getByTestId('live-anatomy-spec-select').textContent).toContain('Приседание со штангой');
    expect(viewer().getAttribute('data-pose-source')).toBe('motion');

    fireEvent.click(screen.getByTestId('live-anatomy-pose-reset'));
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    expect(phase.disabled).toBe(true);
    expect(controls.getAttribute('data-pose-on')).toBe('false');
    expect(viewer().getAttribute('data-pose-source')).toBe('rest');
  });

  it('live: выбор клипа/rest выключает позу; при включённой позе клип остаётся выбранным, но поза главнее', () => {
    render(<BiomechanicsAnatomyPanel />);
    goLive();
    const toggle = screen.getByTestId('live-anatomy-pose-toggle');
    const viewer = () => screen.getByTestId('live-anatomy-3d');

    // Выбираем клип squat → источник clip.
    fireEvent.click(screen.getByTestId('live-anatomy-clip-select'));
    fireEvent.click(screen.getByTestId('live-anatomy-clip-squat'));
    expect(viewer().getAttribute('data-clip')).toBe('squat');
    expect(viewer().getAttribute('data-pose-source')).toBe('clip');

    // Включаем позу: клип остаётся выбранным (data-clip=squat), но визуально главнее поза (motion).
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    expect(viewer().getAttribute('data-clip')).toBe('squat');
    expect(viewer().getAttribute('data-pose-source')).toBe('motion');

    // Выбор другого клипа в меню выключает позу и переключает клип.
    fireEvent.click(screen.getByTestId('live-anatomy-clip-select'));
    fireEvent.click(screen.getByTestId('live-anatomy-clip-crunch'));
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    expect(viewer().getAttribute('data-clip')).toBe('crunch');
    expect(viewer().getAttribute('data-pose-source')).toBe('clip');

    // Снова включаем позу и выбираем «Покой»: поза выключается, источник rest.
    fireEvent.click(toggle);
    expect(viewer().getAttribute('data-pose-source')).toBe('motion');
    fireEvent.click(screen.getByTestId('live-anatomy-clip-select'));
    fireEvent.click(screen.getByTestId('live-anatomy-clip-rest'));
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    expect(viewer().getAttribute('data-clip')).toBe('rest');
    expect(viewer().getAttribute('data-pose-source')).toBe('rest');
  });

  it('data-pose-source честный: prefers-reduced-motion + клип → rest (клип блокирован), поза → motion', () => {
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: /prefers-reduced-motion/.test(query),
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })) as unknown as typeof window.matchMedia;
    try {
      render(<BiomechanicsAnatomyPanel />);
      goLive();
      const viewer = () => screen.getByTestId('live-anatomy-3d');
      fireEvent.click(screen.getByTestId('live-anatomy-clip-select'));
      fireEvent.click(screen.getByTestId('live-anatomy-clip-squat'));
      expect(viewer().getAttribute('data-clip')).toBe('squat');
      // При reduced-motion клип в applyAnimation не запускается (wantClip=null) → фактически rest.
      expect(viewer().getAttribute('data-pose-source')).toBe('rest');
      // Статическая поза ретаргета reduced-motion не блокируется.
      fireEvent.click(screen.getByTestId('live-anatomy-pose-toggle'));
      expect(viewer().getAttribute('data-pose-source')).toBe('motion');
    } finally {
      if (originalMatchMedia === undefined) {
        delete (window as { matchMedia?: unknown }).matchMedia;
      } else {
        window.matchMedia = originalMatchMedia;
      }
    }
  });

  it('EN live: «Motion pose» (toggle/селектор/фаза/reset/note) без кириллицы; возврат RU', () => {
    render(<BiomechanicsAnatomyPanel />);
    goLive();
    fireEvent.click(screen.getByTestId('live-anatomy-pose-toggle'));
    fireEvent.change(screen.getByTestId('live-anatomy-pose-phase'), { target: { value: '25' } });

    act(() => setLocale('en'));
    const toggle = screen.getByTestId('live-anatomy-pose-toggle');
    expect(toggle.textContent).toBe('Motion pose');
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    const specSelect = screen.getByTestId('live-anatomy-spec-select');
    expect(specSelect.textContent).toContain(rawStraightPunchSpec.titleEn);
    expect(specSelect.textContent ?? '').not.toMatch(/[А-Яа-яЁё]/);
    expect(screen.getByTestId('live-anatomy-pose-phase').getAttribute('aria-label')).toBe('Motion phase for pose, %');
    expect(screen.getByTestId('live-anatomy-pose-reset').textContent).toBe('Reset pose');
    const note = screen.getByTestId('live-anatomy-pose-note').textContent ?? '';
    expect(note).toBe(HMR_RETARGET_NOTE_EN);
    expect(note).not.toMatch(/[А-Яа-яЁё]/);
    expect(screen.getByTestId('live-anatomy-pose-controls').textContent ?? '').not.toMatch(/[А-Яа-яЁё]/);
    expect(screen.getByTestId('live-anatomy-3d').getAttribute('data-pose-source')).toBe('motion');

    // Открытый список спек в EN тоже без кириллицы; выбор применяется.
    fireEvent.click(specSelect);
    expect(screen.getByTestId('live-anatomy-spec-listbox').textContent ?? '').not.toMatch(/[А-Яа-яЁё]/);
    fireEvent.click(screen.getByTestId('live-anatomy-spec-option-step_up_right'));
    expect(screen.getByTestId('live-anatomy-spec-select').textContent).toContain(rawStepUpSpec.titleEn);
    expect(screen.getByTestId('biomech-anatomy-live').textContent ?? '').not.toMatch(/[А-Яа-яЁё]/);

    act(() => setLocale('ru'));
    expect(screen.getByTestId('live-anatomy-pose-toggle').textContent).toBe('Поза по движению');
    expect(screen.getByTestId('live-anatomy-pose-reset').textContent).toBe('Сбросить позу');
    expect(screen.getByTestId('live-anatomy-pose-note').textContent).toBe(HMR_RETARGET_NOTE_RU);
    expect(screen.getByTestId('live-anatomy-spec-select').textContent).toContain(rawStepUpSpec.titleRu);
  });
});

describe('BiomechanicsLiveAnatomy3D — чистые хелперы ядра (палитра, UV→cell, пол, dispose)', () => {
  it('hmrCellFromUv: floor(u·512) с clamp 0..511, NaN/нечисловое → 0; согласован с hmrCellUv', () => {
    expect(hmrCellFromUv(0.5)).toBe(256);
    expect(hmrCellFromUv(0)).toBe(0);
    expect(hmrCellFromUv(1)).toBe(511);
    expect(hmrCellFromUv(1.2)).toBe(511);
    expect(hmrCellFromUv(-0.3)).toBe(0);
    expect(hmrCellFromUv(Number.NaN)).toBe(0);
    expect(hmrCellFromUv(Number.POSITIVE_INFINITY)).toBe(0);
    for (const cell of [0, 1, 128, 422, 479, 511]) {
      expect(hmrCellFromUv(hmrCellUv(cell).u)).toBe(cell);
    }
  });

  it('paintCell: 4px × 8 строк shade (строка 0 = base×0.42, строка 7 = base), alpha 255; вне диапазона — no-op', () => {
    const bytes = new Uint8Array(2048 * 8 * 4);
    paintCell(bytes, 5, [200, 100, 50]);
    const rowPx = (row: number, px: number) => {
      const i = (row * 2048 + 5 * 4 + px) * 4;
      return [bytes[i], bytes[i + 1], bytes[i + 2], bytes[i + 3]];
    };
    expect(rowPx(0, 0)).toEqual([Math.round(200 * 0.42), Math.round(100 * 0.42), Math.round(50 * 0.42), 255]);
    expect(rowPx(7, 3)).toEqual([200, 100, 50, 255]);
    expect(rowPx(3, 1)).toEqual([
      Math.round(200 * (0.42 + 0.58 * (3 / 7))),
      Math.round(100 * (0.42 + 0.58 * (3 / 7))),
      Math.round(50 * (0.42 + 0.58 * (3 / 7))),
      255,
    ]);
    // соседняя ячейка 6 не тронута
    const i6 = (0 * 2048 + 6 * 4) * 4;
    expect([bytes[i6], bytes[i6 + 1], bytes[i6 + 2], bytes[i6 + 3]]).toEqual([0, 0, 0, 0]);
    // невалидные ячейки — no-op (не бросает, байты не меняются)
    const snapshot = bytes.slice();
    paintCell(bytes, -1, [1, 2, 3]);
    paintCell(bytes, 512, [1, 2, 3]);
    paintCell(bytes, 1.5, [1, 2, 3]);
    paintCell(bytes, Number.NaN, [1, 2, 3]);
    expect(bytes).toEqual(snapshot);
  });

  it('paletteColorForStructure: heatmap (max по группам, clamp) > amber выбранной группы > null; не-мышцы → null', () => {
    const quads = { layer: 'muscles' as const, group: 'quads' as HmrGroupId };
    expect(paletteColorForStructure(quads, null, null)).toBeNull();
    expect(paletteColorForStructure(quads, 'quadriceps', null)).toBe('#ffb020');
    expect(paletteColorForStructure(quads, 'glutes', null)).toBeNull();
    expect(paletteColorForStructure(quads, 'quadriceps', { quadriceps: 0.5 })).toBe(heatmapColor(0.5));
    // heatmap имеет приоритет над amber и клампится 0..1; NaN/мусор игнорируются
    expect(paletteColorForStructure(quads, 'quadriceps', { quadriceps: 5 })).toBe(heatmapColor(1));
    expect(paletteColorForStructure(quads, 'quadriceps', { quadriceps: -2 })).toBe(heatmapColor(0));
    expect(paletteColorForStructure(quads, null, { quadriceps: Number.NaN })).toBeNull();
    expect(
      paletteColorForStructure({ layer: 'bones', group: 'quads' as HmrGroupId }, 'quadriceps', { quadriceps: 0.5 }),
    ).toBeNull();
    expect(
      paletteColorForStructure({ layer: 'muscles', group: 'face_muscles' as HmrGroupId }, 'quadriceps', {
        quadriceps: 0.5,
      }),
    ).toBeNull();
  });

  it('groundOffsetForMinY: −minY (ступни на y=0), нечисловое → 0', () => {
    expect(groundOffsetForMinY(-0.073)).toBeCloseTo(0.073, 9);
    expect(groundOffsetForMinY(-0.5)).toBe(0.5);
    expect(groundOffsetForMinY(0)).toBe(0);
    expect(groundOffsetForMinY(Number.NaN)).toBe(0);
    expect(groundOffsetForMinY(Number.POSITIVE_INFINITY)).toBe(0);
  });

  it('disposeObject: освобождает SkinnedMesh.skeleton (boneTexture), geometry и material', () => {
    const group = new THREE.Group();
    const geom = new THREE.BufferGeometry();
    const mat = new THREE.MeshBasicMaterial();
    const mesh = new THREE.SkinnedMesh(geom, mat);
    const skel = { dispose: vi.fn() };
    (mesh as unknown as { skeleton: unknown }).skeleton = skel;
    group.add(mesh);
    const geomSpy = vi.spyOn(geom, 'dispose');
    const matSpy = vi.spyOn(mat, 'dispose');
    disposeObject(group);
    expect(skel.dispose).toHaveBeenCalledTimes(1);
    expect(geomSpy).toHaveBeenCalled();
    expect(matSpy).toHaveBeenCalled();
  });

  it('Wave 3: computeBundlePaletteCells — раскрашивает ячейки 512-палитры по 102/107 пучкам, max при пересечении, отсечка < 0.04 и clamp 0..1', () => {
    expect(computeBundlePaletteCells(null).size).toBe(0);
    expect(computeBundlePaletteCells(undefined).size).toBe(0);
    const cells = computeBundlePaletteCells({
      rectus_femoris: 0.72,
      vastus_lateralis: 0.35,
      biceps_brachii_longum: 0.02, // ниже порога 0.04 — игнорируется
      gluteus_maximus_superior: 3.5, // клампится к 1
      unknown_bundle_xyz: 0.9,
      soleus: Number.NaN,
    });
    expect(cells.size).toBeGreaterThan(0);
    for (const v of cells.values()) {
      expect(v).toBeGreaterThanOrEqual(0.04);
      expect(v).toBeLessThanOrEqual(1);
    }
    // Проверяем, что максимальная активация gluteus_maximus_superior попала ровно как 1.
    expect([...cells.values()]).toContain(1);
    expect([...cells.values()]).toContain(0.72);
  });
});
