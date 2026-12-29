/**
 * biomechanics-i18n.test.tsx — RU/EN-слой ключевых поверхностей биомеханики (итерация 13).
 *
 * Проверяем: словарь полный и честный (непустые EN без кириллицы, EN ≠ RU),
 * RU по умолчанию остаётся байт-в-байт прежним, неизвестная строка → RU-fallback,
 * а переключение locale через общий `he_locale_v1` (`setLocale`) меняет ключевые
 * подписи Motion Studio / медиатеки / хаба без смены data-testid.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { BIOMECH_EN_DICT, biomechT, getLocale, setLocale, useBiomechT } from '../BiomechanicsI18n';
import { BiomechanicsMotionSim } from '../BiomechanicsMotionSim';
import { BiomechanicsMediaLibrary } from '../BiomechanicsMediaLibrary';
import { BiomechanicsLabHub } from '../BiomechanicsLabHub';
import { BiomechanicsAnatomyPanel } from '../BiomechanicsAnatomyPanel';
import { BiomechanicsArmliftingPanel } from '../BiomechanicsArmliftingPanel';
import { ARMLIFT_DISCIPLINES, ARMLIFT_DISCLAIMER } from '../../../../data/arm-biomechanics-armlift';
import { ARMLIFT_EN_DICT, armliftEn, armliftEnTemplate } from '../biomechanics-armlifting-en';
import { MOTION_EN_DICT, motionEn, motionListEn, motionText } from '../biomechanics-motion-en';
import rawStraightPunchSpec from '../../../../data/biomechanics/motion-sim/straight-punch.spec.json';
import rawStepUpSpec from '../../../../data/biomechanics/motion-sim/step-up.spec.json';

// В jsdom нет WebGL — 3D-сцены обязаны деградировать в честный fallback (как в соседних тестах).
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

// MediaPipe Pose в jsdom не загружается: управляемый мок getPoseLandmarker/nextPoseTimestampMs.
const poseMock = vi.hoisted(() => ({
  getPoseLandmarker: vi.fn(),
  nextPoseTimestampMs: vi.fn(() => 123456),
}));
vi.mock('../../../../engines/cv/pose-engine', async (importOriginal) => {
  const actual = await importOriginal<any>();
  return {
    ...actual,
    getPoseLandmarker: (...args: unknown[]) => poseMock.getPoseLandmarker(...args),
    nextPoseTimestampMs: () => poseMock.nextPoseTimestampMs(),
  };
});

beforeEach(() => {
  cleanup();
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
  poseMock.getPoseLandmarker.mockReset();
  poseMock.getPoseLandmarker.mockResolvedValue(null);
  poseMock.nextPoseTimestampMs.mockReset();
  poseMock.nextPoseTimestampMs.mockReturnValue(123456);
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

describe('BiomechanicsI18n: словарь RU/EN', () => {
  it('словарь: >= 100 ключей; все EN непустые, обрезанные, отличные от ключа и без кириллицы', () => {
    const keys = Object.keys(BIOMECH_EN_DICT);
    expect(keys.length).toBeGreaterThanOrEqual(100);
    for (const key of keys) {
      const en = BIOMECH_EN_DICT[key];
      expect(typeof en, `EN для «${key}» — строка`).toBe('string');
      expect(en.trim().length, `пустой EN для «${key}»`).toBeGreaterThan(0);
      expect(en, `EN с крайними пробелами для «${key}»`).toBe(en.trim());
      expect(en, `EN совпадает с RU для «${key}»`).not.toBe(key);
      expect(/[А-Яа-яЁё]/.test(en), `кириллица в EN для «${key}»: ${en}`).toBe(false);
    }
  });

  it('biomechT: RU по умолчанию, EN из словаря, неизвестная строка → честный RU-fallback', () => {
    expect(biomechT('ru', 'Сводка')).toBe('Сводка');
    expect(biomechT('en', 'Сводка')).toBe(BIOMECH_EN_DICT['Сводка']);
    expect(biomechT('en', 'Сводка')).toBe('Summary');
    expect(biomechT('en', 'неизвестная строка')).toBe('неизвестная строка');
    expect(biomechT('ru', 'неизвестная строка')).toBe('неизвестная строка');
  });

  it('useBiomechT: L(ru, en?) и реакция на setLocale', () => {
    let api: ReturnType<typeof useBiomechT> | null = null;
    const Probe: React.FC = () => {
      api = useBiomechT();
      return (
        <span data-testid="biomech-i18n-probe">
          {api.L('Сводка')}|{api.L('x', 'Y')}
        </span>
      );
    };
    const { getByTestId } = render(<Probe />);
    expect(getByTestId('biomech-i18n-probe').textContent).toBe('Сводка|x');
    expect(api!.locale).toBe('ru');
    act(() => setLocale('en'));
    expect(getLocale()).toBe('en');
    expect(getByTestId('biomech-i18n-probe').textContent).toBe('Summary|Y');
    expect(api!.locale).toBe('en');
    act(() => setLocale('ru'));
    expect(getByTestId('biomech-i18n-probe').textContent).toBe('Сводка|x');
  });
});

describe('BiomechanicsMotionSim: RU/EN', () => {
  it('RU по умолчанию: вкладки, тумблеры сцены, таймлайн и футер — как раньше', () => {
    const { container } = render(<BiomechanicsMotionSim />);
    const tabs = Array.from(container.querySelectorAll('[role="tab"]')) as HTMLElement[];
    expect(tabs.map((t) => t.textContent)).toEqual(['Сводка', 'Пучки (31)', 'Суставы (20)', 'Кривые', 'Методика']);
    expect(screen.getByTestId('motion-toggle-labels').textContent).toBe('Метки');
    expect(screen.getByTestId('motion-toggle-pull').textContent).toBe('Тяга');
    expect(screen.getByTestId('motion-toggle-com').textContent).toBe('ЦМ');
    expect(screen.getByTestId('motion-toggle-grid').textContent).toBe('Сетка');
    expect(screen.getByTestId('motion-stage-hq').textContent).toBe('HD Анатомия');
    expect(screen.getByTestId('motion-stage-kinematic').textContent).toBe('Кинематика');
    expect(screen.getByTestId('motion-play').textContent).toContain('Воспроизвести');
    expect(screen.getByTestId('motion-region-table').textContent).toContain('голова/шея');
    expect(screen.getByTestId('motion-region-table').textContent).toContain('Регион');
    expect(screen.getByTestId('motion-gravity-table').textContent).toContain('Макс. момент, Н·м');
    expect(screen.getByTestId('motion-catalog').textContent).toContain('Каталог');
    expect(screen.getByTestId('motion-model-note').textContent).toContain('не диагноз');
  });

  it('EN до рендера: вкладки/чипы/сцена/таймлайн/футер/регионы переведены; live setLocale возвращает RU', () => {
    setLocale('en');
    const { container } = render(<BiomechanicsMotionSim />);

    const tabs = Array.from(container.querySelectorAll('[role="tab"]')) as HTMLElement[];
    expect(tabs.map((t) => t.textContent)).toEqual(['Summary', 'Bundles (31)', 'Joints (20)', 'Curves', 'Method']);
    expect(screen.getByTestId('motion-toggle-labels').textContent).toBe('Labels');
    expect(screen.getByTestId('motion-toggle-pull').textContent).toBe('Pull');
    expect(screen.getByTestId('motion-toggle-com').textContent).toBe('CoM');
    expect(screen.getByTestId('motion-toggle-grid').textContent).toBe('Grid');
    expect(screen.getByTestId('motion-stage-hq').textContent).toBe('HD Anatomy');
    expect(screen.getByTestId('motion-stage-kinematic').textContent).toBe('Kinematics');
    expect(screen.getByTestId('motion-phase').textContent).toContain('Phase:');
    expect(screen.getByTestId('motion-play').textContent).toContain('Play');
    expect(screen.getByTestId('motion-play').getAttribute('aria-label')).toBe('Play movement simulation');

    const rootText = screen.getByTestId('biomech-motion-sim').textContent ?? '';
    expect(rootText).toContain('35 joints · 65 DOF');
    expect(rootText).toContain('107 bundles');
    expect(rootText).toContain('8/8 regions');
    expect(screen.getByTestId('motion-region-table').textContent).toContain('Region');
    expect(screen.getByTestId('motion-region-table').textContent).toContain('head/neck');
    expect(screen.getByTestId('motion-region-table').textContent).not.toContain('голова/шея');
    expect(screen.getByTestId('motion-gravity-table').textContent).toContain('Max moment, N·m');
    expect(screen.getByTestId('motion-timeline').textContent).toContain('Timeline');
    expect(screen.getByTestId('motion-catalog').textContent).toContain('Catalog');
    expect(screen.getByTestId('motion-engine-support').textContent).toContain('Engine: supported');
    const note = screen.getByTestId('motion-model-note').textContent ?? '';
    expect(note).toContain('Model estimate / screening');
    expect(note).not.toContain('не диагноз');

    // Кнопка Play переключает подпись EN, data-testid не меняются.
    const play = screen.getByTestId('motion-play') as HTMLButtonElement;
    fireEvent.click(play);
    expect(play.textContent).toContain('Pause');
    expect(play.getAttribute('aria-label')).toBe('Pause movement simulation');
    fireEvent.click(play);

    // Live-переключение на RU: подписи возвращаются, компонент не падает, test-id на месте.
    act(() => setLocale('ru'));
    expect(getLocale()).toBe('ru');
    expect(Array.from(container.querySelectorAll('[role="tab"]')).map((t) => t.textContent)).toEqual([
      'Сводка',
      'Пучки (31)',
      'Суставы (20)',
      'Кривые',
      'Методика',
    ]);
    expect(screen.getByTestId('motion-toggle-labels').textContent).toBe('Метки');
    expect(screen.getByTestId('motion-toggle-com').textContent).toBe('ЦМ');
    expect(screen.getByTestId('motion-play').textContent).toContain('Воспроизвести');
    expect(screen.getByTestId('motion-region-table').textContent).toContain('голова/шея');
    expect(screen.getByTestId('motion-model-note').textContent).toContain('не диагноз');
    expect(screen.getByTestId('motion-slider')).toBeTruthy();
  });

  it('EN: карты REGION_RU/ROLE_RU/MODE_RU и таблицы сводок дают EN-подписи без RU-утечек', () => {
    setLocale('en');
    const { container } = render(<BiomechanicsMotionSim />);
    const regionTable = screen.getByTestId('motion-region-table').textContent ?? '';
    expect(regionTable).toContain('head/neck');
    expect(regionTable).toContain('trunk');
    expect(regionTable).toContain('Active');
    expect(regionTable).toContain('Mean');
    expect(regionTable).toContain('Top bundle');
    expect(regionTable).not.toContain('корпус');
    expect(regionTable).not.toContain('голова/шея');

    const gravity = screen.getByTestId('motion-gravity-table').textContent ?? '';
    expect(gravity).toContain('Joint');
    expect(gravity).toContain('Phase');
    expect(gravity).toContain('Mass, kg');
    expect(gravity).toContain('left');
    expect(gravity).not.toContain('лево');

    const kinematics = screen.getByTestId('motion-kinematics-table').textContent ?? '';
    expect(kinematics).toContain('Joint/DOF');
    expect(kinematics).toContain('Min°');
    expect(kinematics).toContain('Peak phase %');

    const dynamics = screen.getByTestId('motion-dynamics-table').textContent ?? '';
    expect(dynamics).toContain('Peak |M|, N·m');
    expect(dynamics).toContain('Inertia, %');
    expect(screen.getByTestId('motion-dynamics-summary').textContent).toContain('Body dynamics');
    expect(screen.getByTestId('motion-gravity-summary').textContent).toContain('CoM: path');
    expect(regionTable).not.toMatch(/[А-Яа-яЁё]/);

    // Вкладка «Пучки»: role/region/mode в списке пучков тоже EN (те же helpers с locale, что в инспекторе).
    const tabs = Array.from(container.querySelectorAll('[role="tab"]')) as HTMLElement[];
    const bundlesTab = tabs.find((t) => (t.textContent ?? '').startsWith('Bundles'));
    expect(bundlesTab).toBeTruthy();
    fireEvent.click(bundlesTab!);
    const muscleBtn = container.querySelector('[data-testid^="motion-muscle-"]');
    expect(muscleBtn).toBeTruthy();
    const mt = muscleBtn!.textContent ?? '';
    expect(mt).toMatch(/agonist|antagonist|synergist|stabilizer/);
    expect(mt).toMatch(/concentric|eccentric|isometric/i);
    expect(mt).toMatch(/head\/neck|shoulder girdle|upper limb|hand|trunk|pelvis|lower limb|foot/);
    expect(mt).not.toContain('агонист');
    expect(mt).not.toContain('антагонист');
    expect(mt).not.toContain('концентрический');
    expect(mt).not.toContain('верхняя конечность');
    expect(mt).not.toContain('голова/шея');
  });
});

describe('BiomechanicsMediaLibrary: RU/EN', () => {
  it('EN: заголовок/счётчик/поиск/фильтры/кнопки карточек переведены, единицы MB/KB', () => {
    setLocale('en');
    const { container } = render(<BiomechanicsMediaLibrary />);
    expect(screen.getByTestId('biomech-media-library').getAttribute('aria-label')).toBe(
      'Biomechanics exercise media library',
    );
    expect(container.textContent).toContain('MEDIA LIBRARY · OFFLINE');
    expect(container.textContent).toContain('Exercise media library');
    const count = (screen.getByTestId('biomech-media-count').textContent || '').replace(/\s+/g, ' ').trim();
    expect(count).toMatch(/^\d+ of \d+$/);
    expect(count).not.toContain('из');
    const search = screen.getByTestId('biomech-media-search') as HTMLInputElement;
    expect(search.getAttribute('placeholder')).toBe('Search by name (RU / EN)…');
    expect(search.getAttribute('aria-label')).toBe('Search exercise by name');
    expect(screen.getByTestId('biomech-media-only-fav').textContent).toContain('Favorites only');
    expect(screen.getByTestId('biomech-media-kind-all').textContent).toBe('All');
    expect(screen.getByTestId('biomech-media-kind-3d').textContent).toBe('3D breakdown');
    expect(screen.getByTestId('biomech-media-muscle-all').textContent).toBe('All groups');
    expect(screen.getByTestId('biomech-media-muscle-chest').textContent).toBe('Chest');
    const fav = screen.getByTestId('biomech-media-fav-bench_bar');
    expect(fav.textContent).toBe('☆ Add to favorites');
    const favAria = fav.getAttribute('aria-label') ?? '';
    expect(favAria).toMatch(/^Add “.+?” to favorites$/);
    expect(favAria).not.toContain('в избранное');
    expect(screen.getByTestId('biomech-media-compare-bench_bar').textContent).toBe('⇄ Compare');
    expect(screen.getByTestId('biomech-media-open-3d-bench_bar').textContent).toBe('🧬 Open 3D breakdown');
    const bench = screen.getByTestId('biomech-media-card-bench_bar').textContent ?? '';
    expect(bench).not.toMatch(/МБ|КБ/);
    expect(container.textContent).not.toMatch(/Показать ещё/);
    expect(screen.getByTestId('biomech-media-more').textContent).toContain('Show more (');
  });

  it('RU по умолчанию и live-переключение RU↔EN', () => {
    const { container } = render(<BiomechanicsMediaLibrary />);
    expect(container.textContent).toContain('Медиатека упражнений');
    const count = (screen.getByTestId('biomech-media-count').textContent || '').replace(/\s+/g, ' ').trim();
    expect(count).toContain(' из ');
    expect(screen.getByTestId('biomech-media-kind-all').textContent).toBe('Все');
    expect(screen.getByTestId('biomech-media-muscle-chest').textContent).toBe('Грудь');
    expect(screen.getByTestId('biomech-media-fav-bench_bar').textContent).toBe('☆ В избранное');

    act(() => setLocale('en'));
    expect(container.textContent).toContain('Exercise media library');
    expect(screen.getByTestId('biomech-media-kind-all').textContent).toBe('All');
    expect(screen.getByTestId('biomech-media-muscle-chest').textContent).toBe('Chest');
    expect(screen.getByTestId('biomech-media-fav-bench_bar').textContent).toBe('☆ Add to favorites');

    act(() => setLocale('ru'));
    expect(container.textContent).toContain('Медиатека упражнений');
    expect(screen.getByTestId('biomech-media-kind-all').textContent).toBe('Все');
    expect(screen.getByTestId('biomech-media-fav-bench_bar').textContent).toBe('☆ В избранное');
    // Сравнение: панель и aria-подписи на месте в обеих локалях.
    fireEvent.click(screen.getByTestId('biomech-media-compare-bench_bar'));
    expect(screen.getByTestId('biomech-media-compare-panel')).toBeTruthy();
    expect(screen.getByTestId('biomech-media-compare-panel').textContent).toContain('1 из 2');
    act(() => setLocale('en'));
    expect(screen.getByTestId('biomech-media-compare-panel').textContent).toContain('1 of 2');
    expect(screen.getByTestId('biomech-media-compare-reset').textContent).toBe('Reset comparison');
  });
});

describe('BiomechanicsLabHub: RU/EN', () => {
  it('EN: 10 секций, дисциплины BB/PL/WL, шапка/режим sim/видео-подрежимы; live setLocale возвращает RU', () => {
    setLocale('en');
    const { container } = render(<BiomechanicsLabHub />);
    expect(container.querySelector('[data-biomech-section="sim"]')?.textContent).toBe('🧊 3D simulator');
    expect(container.querySelector('[data-biomech-section="video"]')?.textContent).toBe('🎥 My video');
    expect(container.querySelector('[data-biomech-section="clip"]')?.textContent).toBe('🎬 3D clip');
    expect(container.querySelector('[data-biomech-section="poses"]')?.textContent).toBe('💪 Poses · bodybuilding');
    expect(container.querySelector('[data-biomech-section="optimize"]')?.textContent).toBe('🎯 What-If · Safe Zone');
    expect(container.querySelector('[data-biomech-section="match"]')?.textContent).toBe('🧬 Matchmaker · Archetype');
    expect(container.querySelector('[data-biomech-section="wrestling"]')?.textContent).toBe('🤼 Armwrestling');
    expect(container.querySelector('[data-biomech-section="armlift"]')?.textContent).toBe('🏋️ Armlifting');
    expect(container.querySelectorAll('[data-biomech-section]').length).toBe(10);
    expect(container.querySelector('[data-biomech-discipline="BODYBUILDING"]')?.textContent).toBe('BB');
    expect(container.querySelector('[data-biomech-discipline="POWERLIFTING"]')?.textContent).toBe('PL');
    expect(container.querySelector('[data-biomech-discipline="WEIGHTLIFTING"]')?.textContent).toBe('WL');

    const head = screen.getByTestId('biomechanics-lab-hub').textContent ?? '';
    expect(head).toContain('🧬 Biomechanics · muscle bundles · video analysis');
    expect(head).toMatch(/\d+\+ 3D exercises/);
    expect(head).toContain('on-device CV');
    expect(screen.getByTestId('biomech-sim-mode-fullbody').textContent).toBe('Full body · Motion Studio');
    expect(screen.getByTestId('biomech-sim-mode-exercise').textContent).toBe('Exercise · 3D simulator');
    expect(screen.getByText('⚙ Setup points')).toBeTruthy();
    expect(screen.getByTestId('biomech-sim-mode-card').textContent).toContain('Simulator mode');

    // Секция «Моё видео»: объединённая Видео-студия и Медиатека на EN (дубль lab удалён).
    fireEvent.click(container.querySelector('[data-biomech-section="video"]')!);
    expect(screen.getByTestId('biomech-video-mode-cv').textContent).toBe('🎥 Video Studio (CV + 8 sports + What-If)');
    expect(screen.queryByTestId('biomech-video-mode-lab')).toBeNull();
    expect(screen.getByTestId('biomech-video-mode-media').textContent).toBe('🎞 Exercise media library');
    expect(screen.getByTestId('biomech-video-mode-card').textContent).toContain('Video Studio:');

    // Live-переключение на RU: секции/дисциплины/подрежимы возвращаются.
    act(() => setLocale('ru'));
    expect(container.querySelector('[data-biomech-section="sim"]')?.textContent).toBe('🧊 3D-симулятор');
    expect(container.querySelector('[data-biomech-section="video"]')?.textContent).toBe('🎥 Моё видео');
    expect(container.querySelector('[data-biomech-discipline="BODYBUILDING"]')?.textContent).toBe('ББ');
    expect(screen.getByTestId('biomech-video-mode-cv').textContent).toBe(
      '🎥 Видео-студия (CV + 8 видов спорта + What-If)',
    );
    expect(screen.getByTestId('biomech-video-mode-media').textContent).toBe('🎞 Медиатека упражнений');
    // Возврат в секцию sim: переключатель режимов снова в DOM и на RU.
    fireEvent.click(container.querySelector('[data-biomech-section="sim"]')!);
    expect(screen.getByTestId('biomech-sim-mode-exercise').textContent).toBe('Упражнение · 3D-симулятор');
    expect(screen.getByTestId('biomech-sim-mode-card').textContent).toContain('Режим симулятора');
  });
});

describe('BiomechanicsAnatomyPanel: HQ RU/EN', () => {
  it('EN HQ по умолчанию: без кириллицы, английские label каталога и покрытие 92/107/15/4; RU-возврат — прежние подписи', () => {
    setLocale('en');
    const { container } = render(<BiomechanicsAnatomyPanel />);
    const text = container.textContent ?? '';
    expect(text).not.toMatch(/[А-Яа-яЁё]/);
    expect(text).toContain('Abdominal Wall Muscles');
    expect(text).toContain('Quadriceps (Front Thigh) (L)');
    expect(screen.getByTestId('anatomy-muscle-quadriceps_l').textContent).toContain('Quadriceps (Front Thigh) (L)');
    expect(screen.getByTestId('anatomy-muscle-diaphragm').textContent).toContain('Diaphragm');

    const coverage = screen.getByTestId('anatomy-bundle-coverage').textContent ?? '';
    expect(coverage).toContain('92 of 107');
    expect(coverage).toContain('15 bundles in 4 groups');
    for (const groupId of ['deep_hip_rotators', 'hip', 'mastication', 'shoulder']) {
      expect(coverage).toContain(groupId);
    }
    // Причина недоступности 3D в EN — без кириллицы (OPEN_ANATOMY_CHROME_TEXT.en).
    expect(screen.getByTestId('anatomy-model-info').textContent).toMatch(/3D model is unavailable/);

    // Выбор мышцы: карточка EN (label/systems/category каталога) без кириллицы.
    fireEvent.click(screen.getByTestId('anatomy-muscle-quadriceps_l'));
    const card = screen.getByTestId('anatomy-selected-card').textContent ?? '';
    expect(card).toContain('Quadriceps (Front Thigh) (L)');
    expect(card).toContain('Muscles');
    expect(card).toContain('Musculoskeletal');
    expect(card).not.toContain('Опорно-двигательный');
    expect(card).toMatch(/not a diagnosis/);
    expect(container.textContent ?? '').not.toMatch(/[А-Яа-яЁё]/);

    // RU-возврат: прежние русские подписи/категория/атрибуция и покрытие.
    act(() => setLocale('ru'));
    expect(screen.getByTestId('anatomy-muscle-quadriceps_l').textContent).toContain('Квадрицепс (левый)');
    expect(screen.getByTestId('anatomy-selected-card').textContent).toContain('Опорно-двигательный аппарат');
    expect(screen.getByTestId('anatomy-selected-card').textContent).toContain('Квадрицепс (левый)');
    expect(screen.getByTestId('anatomy-bundle-coverage').textContent).toContain('92 из 107');
    expect(screen.getByTestId('anatomy-bundle-coverage').textContent).toContain('15 пучков в 4 группах');
    expect(screen.getByTestId('anatomy-attribution').textContent).toContain(
      '3D-анатомическая модель (локальные ассеты, офлайн)',
    );
    expect(container.textContent ?? '').not.toContain('Quadriceps (Front Thigh) (L)');
  });
});

describe('BiomechanicsArmliftingPanel: RU/EN (UI-side словарь внешних ARM-строк)', () => {
  it('ARMLIFT_EN_DICT: >= 200 ключей, все EN без кириллицы и отличны от RU; armliftEn/armliftEnTemplate — fallback и шаблоны', () => {
    const keys = Object.keys(ARMLIFT_EN_DICT);
    expect(keys.length).toBeGreaterThanOrEqual(200);
    for (const key of keys) {
      const en = ARMLIFT_EN_DICT[key];
      expect(typeof en, `EN для «${key}» — строка`).toBe('string');
      expect(en.trim().length, `пустой EN для «${key}»`).toBeGreaterThan(0);
      expect(en, `EN с крайними пробелами для «${key}»`).toBe(en.trim());
      expect(en, `EN совпадает с RU для «${key}»`).not.toBe(key);
      expect(/[А-Яа-яЁё]/.test(en), `кириллица в EN для «${key}»: ${en}`).toBe(false);
    }
    expect(armliftEn('ru', 'Хват — поддержка')).toBe('Хват — поддержка');
    expect(armliftEn('en', 'Хват — поддержка')).toBe('Support grip');
    expect(armliftEn('en', 'неизвестная строка ARM')).toBe('неизвестная строка ARM');

    // Шаблоны scorePlatform/curve/conditions и составные строки через « · ».
    expect(armliftEnTemplate('ru', 'База: 45% WR — работать opener.')).toBe('База: 45% WR — работать opener.');
    expect(armliftEnTemplate('en', 'База: 45% WR — работать opener.')).toBe('Base: 45% WR — work on the opener.');
    expect(armliftEnTemplate('en', 'Элита: 91.9% WR.')).toBe('Elite: 91.9% WR.');
    expect(armliftEnTemplate('en', 'Соревновательный уровень: 76.6% ориентира. (внутренний ориентир, не WR)')).toBe(
      'Competitive level: 76.6% of benchmark. (in-app benchmark, not WR)',
    );
    expect(
      armliftEnTemplate(
        'en',
        'Замер тренировочный: Диски не калиброваны — вес спорный (AUSA: калиброванные или взвешенные) · Холодный зал/снаряд — хват плывёт раньше силы',
      ),
    ).toBe(
      'Training-only measurement: Plates are uncalibrated — the weight is disputable (AUSA: calibrated or weighed) · Cold gym/implement — the grip fades before strength',
    );
    expect(armliftEnTemplate('en', 'Оба холда низкие (макс 5с, 70% 30с) — база хвата не набита, объём холдов')).toBe(
      'Both holds are low (max 5 s, 70% 30 s) — grip base is underbuilt, add hold volume',
    );
    expect(armliftEnTemplate('en', 'Кривая целая (макс 25с, 70% 70с) — держи волну, рви пик')).toBe(
      'Curve is intact (max 25 s, 70% 70 s) — hold the wave, sharpen the peak',
    );
    expect(armliftEnTemplate('en', 'неизвестная строка ARM')).toBe('неизвестная строка ARM');
  });

  it('EN: все 17 дисциплин, хваты, профилактика, калькулятор, кисть и условия без кириллицы; RU-возврат — прежние строки', () => {
    setLocale('en');
    const { container } = render(<BiomechanicsArmliftingPanel sex="MALE" />);
    expect(container.textContent ?? '').not.toMatch(/[А-Яа-яЁё]/);
    expect(screen.getByTestId('armlift-disc-rolling_thunder').textContent).toBe('Rolling Thunder (60 mm)');
    expect(container.textContent ?? '').toContain('ARMLIFTING');

    // Все дисциплины: название/описание/правила/фазы/фолы/мышцы/упражнения (движковые строки) — EN без кириллицы.
    for (const d of ARMLIFT_DISCIPLINES) {
      fireEvent.click(screen.getByTestId(`armlift-disc-${d.id}`));
      expect(container.textContent ?? '', d.id).not.toMatch(/[А-Яа-яЁё]/);
    }

    // Калькулятор: уровни/попытки/%WR и % ориентира (внутренний) в EN.
    for (const discId of ['rolling_thunder', 'saxon_bar']) {
      fireEvent.click(screen.getByTestId(`armlift-disc-${discId}`));
      for (const weight of ['10', '100', '125']) {
        fireEvent.change(screen.getByTestId('armlift-calc-weight'), { target: { value: weight } });
        fireEvent.change(screen.getByTestId('armlift-calc-hold'), { target: { value: '10' } });
        fireEvent.change(screen.getByTestId('armlift-calc-subhold'), { target: { value: '60' } });
        fireEvent.change(screen.getByTestId('armlift-calc-target'), { target: { value: '100' } });
        const results = screen.getByTestId('armlift-calc-results').textContent ?? '';
        expect(results, `${discId} ${weight} kg`).not.toMatch(/[А-Яа-яЁё]/);
      }
    }

    // Кисть: ветки handNote (размах <20/>23/средняя, палец/ладонь) без кириллицы.
    fireEvent.click(screen.getByTestId('armlift-disc-rolling_thunder'));
    for (const [testId, value] of [
      ['armlift-hand-span', '18'],
      ['armlift-hand-span', '24'],
      ['armlift-hand-span', '21'],
      ['armlift-hand-palm', '21'],
      ['armlift-hand-thumb', '10'],
    ]) {
      fireEvent.change(screen.getByTestId(testId), { target: { value } });
      expect(screen.getByTestId('armlift-hand-note').textContent ?? '', `${testId}=${value}`).not.toMatch(/[А-Яа-яЁё]/);
    }

    // Условия: версии RT + флаги замера; чистые условия Saxon — EN.
    for (const rt of ['v1', 'v2', 'v3']) {
      fireEvent.click(screen.getByTestId(`armlift-rt-${rt}`));
      expect(screen.getByTestId('armlift-conditions').textContent ?? '', rt).not.toMatch(/[А-Яа-яЁё]/);
    }
    for (const cond of ['uncalibrated', 'chalk', 'cold']) {
      fireEvent.click(screen.getByTestId(`armlift-cond-${cond}`));
    }
    expect(screen.getByTestId('armlift-conditions').textContent ?? '').not.toMatch(/[А-Яа-яЁё]/);
    // Снимаем флаги (RT V3 уже выбран) — условия чистые, строка EN.
    for (const cond of ['uncalibrated', 'chalk', 'cold']) {
      fireEvent.click(screen.getByTestId(`armlift-cond-${cond}`));
    }
    expect(screen.getByTestId('armlift-conditions').textContent).toBe('Conditions are clean — the measurement counts');

    // RU-возврат: прежние русские строки (дисциплина/категория/рекорд/дисклеймер), EN-строк нет.
    act(() => setLocale('ru'));
    fireEvent.click(screen.getByTestId('armlift-disc-rolling_thunder'));
    expect(container.textContent ?? '').toContain('Rolling Thunder (60 мм)');
    expect(screen.getByTestId('armlift-reference').textContent ?? '').toContain('Мировой рекорд (WR)');
    expect(screen.getByTestId('armlift-disc-detail').textContent ?? '').toContain('Support · поддержка');
    expect(screen.getByTestId('armlift-disclaimer').textContent).toContain(ARMLIFT_DISCLAIMER);
    expect(container.textContent ?? '').toContain('АРМЛИФТИНГ');
    expect(container.textContent ?? '').not.toContain('Rolling Thunder (60 mm)');
  });
});

describe('BiomechanicsMotionSim: EN-сводки и таблица «Joints»', () => {
  it('EN: gravity/dynamics notes — 13 rows без кириллицы, Joints — ROM reference; RU-возврат — 13 строк и ROM-ориентир', () => {
    setLocale('en');
    const { container } = render(<BiomechanicsMotionSim />);

    const gravityNote = screen.getByTestId('motion-gravity-note').textContent ?? '';
    expect(gravityNote).toContain('13 rows');
    expect(gravityNote).not.toMatch(/[А-Яа-яЁё]/);
    const dynamicsNote = screen.getByTestId('motion-dynamics-note').textContent ?? '';
    expect(dynamicsNote).toContain('13 rows');
    expect(dynamicsNote).not.toMatch(/[А-Яа-яЁё]/);
    const kinematicsNote = screen.getByTestId('motion-kinematics-note').textContent ?? '';
    expect(kinematicsNote).not.toMatch(/[А-Яа-яЁё]/);
    const regionNote = screen.getByTestId('motion-region-note').textContent ?? '';
    expect(regionNote).not.toMatch(/[А-Яа-яЁё]/);

    // Вкладка «Joints»: таблица углов и заголовок ROM reference в EN без кириллицы.
    fireEvent.click(screen.getByTestId('motion-tab-joints'));
    const angles = screen.getByTestId('motion-angles');
    expect(angles.textContent ?? '').toContain('ROM reference');
    expect(angles.textContent ?? '').not.toMatch(/[А-Яа-яЁё]/);
    expect(screen.getByTestId('motion-rom-hint').textContent ?? '').toContain('not a norm');
    expect(container.querySelectorAll('canvas').length).toBe(0);

    // Live-переключение на RU: прежние русские подписи (13 строк / ROM-ориентир).
    act(() => setLocale('ru'));
    expect(screen.getByTestId('motion-gravity-note').textContent ?? '').toContain('13 строк');
    expect(screen.getByTestId('motion-dynamics-note').textContent ?? '').toContain('13 строк');
    expect(screen.getByTestId('motion-gravity-note').textContent ?? '').toMatch(/не диагноз/);
    expect(screen.getByTestId('motion-angles').textContent ?? '').toContain('ROM-ориентир');
    expect(screen.getByTestId('motion-panel-joints').textContent ?? '').toContain('Углы заявленных суставов/DOF');
  });
});

describe('biomechanics-motion-en: словарь и хелперы Motion Studio', () => {
  it('MOTION_EN_DICT: >= 30 ключей; все EN непустые, обрезанные, отличные от ключа и без кириллицы', () => {
    const keys = Object.keys(MOTION_EN_DICT);
    expect(keys.length).toBeGreaterThanOrEqual(30);
    for (const key of keys) {
      const en = MOTION_EN_DICT[key];
      expect(typeof en, `EN для «${key}» — строка`).toBe('string');
      expect(en.trim().length, `пустой EN для «${key}»`).toBeGreaterThan(0);
      expect(en, `EN с крайними пробелами для «${key}»`).toBe(en.trim());
      expect(en, `EN совпадает с RU для «${key}»`).not.toBe(key);
      expect(/[А-Яа-яЁё]/.test(en), `кириллица в EN для «${key}»: ${en}`).toBe(false);
    }
  });

  it('motionEn/motionText/motionListEn: RU passthrough, EN перевод, неизвестное/непереведённое → RU-fallback', () => {
    expect(motionEn('ru', 'Кривая угла')).toBe('Кривая угла');
    expect(motionEn('en', 'Кривая угла')).toBe('Angle curve');
    expect(motionEn('en', 'неизвестная строка Motion')).toBe('неизвестная строка Motion');
    // Только собственные ключи словаря: ключи прототипа → RU-fallback строкой (не функция).
    expect(motionEn('en', 'constructor')).toBe('constructor');
    expect(motionEn('en', '__proto__')).toBe('__proto__');
    expect(motionEn('en', 'toString')).toBe('toString');
    expect(motionText('ru', 'RU-текст', 'EN text')).toBe('RU-текст');
    expect(motionText('en', 'RU-текст', 'EN text')).toBe('EN text');
    expect(motionText('en', 'RU-текст', undefined)).toBe('RU-текст');
    expect(motionText('en', 'RU-текст', '   ')).toBe('RU-текст');
    expect(motionListEn('ru', ['А', 'Б'], ['A', 'B'])).toEqual(['А', 'Б']);
    expect(motionListEn('en', ['А', 'Б'], ['A', 'B'])).toEqual(['A', 'B']);
    expect(motionListEn('en', ['А', 'Б'], ['A'])).toEqual(['A', 'Б']);
    expect(motionListEn('en', ['А', 'Б'], undefined)).toEqual(['А', 'Б']);
    expect(motionListEn('en', ['А', 'Б'], ['A', '   '])).toEqual(['A', 'Б']);
  });
});

describe('BiomechanicsMotionSim: EN-методика, подписи фаз, пучки и кривая (итерация 17)', () => {
  it('EN: «Method» без кириллицы (границы модели, покрытие/бейджи, движок, assumptions/limitations/sourceText, modelNote); RU-возврат — прежние строки', () => {
    setLocale('en');
    render(<BiomechanicsMotionSim />);
    const method = screen.getByTestId('motion-panel-method');
    const text = method.textContent ?? '';
    expect(text).not.toMatch(/[А-Яа-яЁё]/);
    expect(text).toContain('Model boundaries');
    expect(text).toContain('Body coverage 8/8');
    expect(text).toContain('head/neck');
    expect(text).toContain('Engine: supported 7 · extension 13');
    expect(text).toContain('Specification assumptions');
    expect(text).toContain('Specification limitations');
    expect(text).toContain('Kinetic chain and contacts');
    expect(text).toContain('Description: Straight right punch from an orthodox stance');
    expect(text).toContain('Demonstration full-body kinetic chain for validating');
    expect(text).toContain('The current engine supports 7 joints');
    expect(text).toContain('Deterministic 3D full-body model: 35 joints, 107 bundles');
    const badges = Array.from(method.querySelectorAll('.bm-badge'));
    expect(badges.length).toBe(8);
    for (const badge of badges) expect(badge.textContent ?? '').not.toMatch(/[А-Яа-яЁё]/);

    // Футер: modelNote в EN без кириллицы; в панели методики — тот же EN modelNote.
    const note = screen.getByTestId('motion-model-note').textContent ?? '';
    expect(note).toContain('Deterministic 3D full-body model: 35 joints, 107 bundles');
    expect(note).not.toMatch(/[А-Яа-яЁё]/);

    act(() => setLocale('ru'));
    const ru = screen.getByTestId('motion-panel-method').textContent ?? '';
    expect(ru).toContain('Границы модели');
    expect(ru).toContain('Покрытие тела 8/8');
    expect(ru).toContain('голова/шея');
    expect(ru).toContain('Движок: поддержано 7 · расширение 13');
    expect(ru).toContain('Допущения спецификации');
    expect(ru).toContain('Ограничения спецификации');
    expect(ru).toContain('Кинематическая цепь и контакты');
    expect(ru).toContain('Описание: Прямой удар правой рукой из ортодоксальной стойки');
    expect(ru).toContain('Демонстрационная полная кинематическая цепь');
    expect(ru).toContain('Текущий движок поддерживает 7 суставов');
    expect(ru).toContain('Детерминированная 3D-модель полного тела: 35 суставов, 107 пучков');
    expect(screen.getByTestId('motion-model-note').textContent ?? '').toContain('не диагноз');
  });

  it('EN: подпись фазы в HUD/таймлайне/кнопках/aria-valuetext = labelEn спеки; смена спеки и RU-возврат', () => {
    setLocale('en');
    const { container } = render(<BiomechanicsMotionSim />);
    const phase0En = rawStraightPunchSpec.phases[0].labelEn ?? '';
    const phaseImpactEn = rawStraightPunchSpec.phases[4].labelEn ?? '';
    expect(phase0En.trim().length).toBeGreaterThan(0);
    expect(phaseImpactEn.trim().length).toBeGreaterThan(0);

    const hud = screen.getByTestId('motion-phase');
    expect(hud.textContent ?? '').toContain(`Phase: ${phase0En}`);
    expect(hud.textContent ?? '').not.toMatch(/[А-Яа-яЁё]/);
    expect(screen.getByTestId('motion-slider').getAttribute('aria-valuetext')).toBe(`0%, ${phase0En}`);
    const btn0 = screen.getByTestId('motion-phase-btn-guard');
    expect(btn0.textContent ?? '').toContain(phase0En);
    expect(btn0.textContent ?? '').not.toMatch(/[А-Яа-яЁё]/);
    for (const b of Array.from(container.querySelectorAll('[data-motion-phase-pct]')) as HTMLElement[]) {
      expect(b.textContent ?? '').not.toMatch(/[А-Яа-яЁё]/);
    }

    // Клик по фазе 75% → HUD/таймлайн/карточка/aria = labelEn фазы impact.
    fireEvent.click(screen.getByTestId('motion-phase-btn-impact'));
    expect(screen.getByTestId('motion-phase').textContent ?? '').toContain(phaseImpactEn);
    expect(screen.getByTestId('motion-slider').getAttribute('aria-valuetext')).toBe(`75%, ${phaseImpactEn}`);
    expect(screen.getByTestId('motion-timeline').textContent ?? '').toContain(phaseImpactEn);
    expect(screen.getByTestId('motion-phase-card').textContent ?? '').toContain(phaseImpactEn);
    expect(screen.getByTestId('motion-region-active-total').textContent ?? '').toContain(phaseImpactEn);

    // Смена спеки: фаза сохраняется (75%), подпись берётся из step-up labelEn.
    fireEvent.click(screen.getByTestId('motion-spec-select'));
    fireEvent.click(screen.getByTestId('motion-spec-option-step_up_right'));
    const stepPhase = rawStepUpSpec.phases.filter((p) => p.phasePct <= 75).pop();
    expect(stepPhase?.labelEn).toBeTruthy();
    expect(screen.getByTestId('motion-phase').textContent ?? '').toContain(`Phase: ${stepPhase?.labelEn}`);
    expect(screen.getByTestId('motion-phase-btn-stand').textContent ?? '').toContain(
      rawStepUpSpec.phases[0].labelEn ?? '',
    );
    expect(screen.getByTestId('motion-phase').textContent ?? '').not.toMatch(/[А-Яа-яЁё]/);

    // Live-возврат RU: labelRu и прежние русские подписи.
    act(() => setLocale('ru'));
    expect(screen.getByTestId('motion-phase').textContent ?? '').toContain(stepPhase?.labelRu ?? '');
    expect(screen.getByTestId('motion-phase-btn-stand').textContent ?? '').toContain('Стойка перед тумбой');
  });

  it('EN: «Bundles»/«Curves»/сцена/легенда без кириллицы; RU-возврат сохраняет прежние строки', () => {
    setLocale('en');
    const { container } = render(<BiomechanicsMotionSim />);

    const muscles = screen.getByTestId('motion-panel-muscles');
    expect(muscles.textContent ?? '').not.toMatch(/[А-Яа-яЁё]/);
    expect(muscles.textContent ?? '').toContain('Declared bundles');
    expect(muscles.textContent ?? '').toContain('of 107');
    expect(muscles.textContent ?? '').toContain('Invariant pullOnly = true');
    expect(muscles.textContent ?? '').toContain('no pushing muscles');
    expect(muscles.textContent ?? '').toContain('activation');
    expect(muscles.textContent ?? '').toContain('mode:');
    expect(muscles.textContent ?? '').toContain('PULL · pulls origin ← insertion');
    expect(muscles.textContent ?? '').toContain('joints:');
    expect(muscles.querySelector('[role="group"]')?.getAttribute('aria-label')).toBe('Declared muscle bundles');

    const curves = screen.getByTestId('motion-panel-curves');
    expect(curves.textContent ?? '').not.toMatch(/[А-Яа-яЁё]/);
    expect(curves.textContent ?? '').toContain('Angle curve');
    expect(curves.textContent ?? '').toContain('frames (step 1%)');
    expect(curves.textContent ?? '').toContain('Joint · DOF');
    expect(curves.textContent ?? '').toContain('declared');
    expect(curves.textContent ?? '').toContain('current angle');
    expect(curves.textContent ?? '').toContain('Only real angles from the specification frames');
    const chart = screen.getByTestId('motion-curve-chart');
    expect(chart.getAttribute('aria-label') ?? '').not.toMatch(/[А-Яа-яЁё]/);
    expect(chart.getAttribute('aria-label') ?? '').toMatch(/^Angle chart /);
    expect(chart.querySelector('title')?.textContent ?? '').not.toMatch(/[А-Яа-яЁё]/);
    expect(chart.querySelector('title')?.textContent ?? '').toMatch(/^Angle /);

    // Сцена/легенда/aria SVG/title/tooltip ракурса — EN.
    expect(screen.getByTestId('motion-scene-note').textContent ?? '').not.toMatch(/[А-Яа-яЁё]/);
    expect(screen.getByTestId('motion-scene-note').textContent ?? '').toContain('not a 3D render');
    const stage = screen.getByTestId('motion-stage');
    expect(stage.textContent ?? '').not.toMatch(/[А-Яа-яЁё]/);
    expect(stage.textContent ?? '').toContain('FULL BODY · MOTION STUDIO');
    const svg = container.querySelector('svg[role="img"]') as SVGElement | null;
    expect(svg).not.toBeNull();
    expect(svg!.getAttribute('aria-label') ?? '').not.toMatch(/[А-Яа-яЁё]/);
    expect(svg!.querySelector('title')?.textContent ?? '').not.toMatch(/[А-Яа-яЁё]/);
    expect(screen.getByTestId('motion-view-oblique').getAttribute('title') ?? '').not.toMatch(/[А-Яа-яЁё]/);

    act(() => setLocale('ru'));
    const mRu = screen.getByTestId('motion-panel-muscles').textContent ?? '';
    expect(mRu).toContain('Заявленные пучки');
    expect(mRu).toContain('из 107');
    expect(mRu).toContain('Инвариант pullOnly = true');
    expect(mRu).toContain('толкающих мышц нет');
    expect(mRu).toContain('активация');
    expect(mRu).toContain('режим:');
    expect(mRu).toContain('PULL · тянет origin ← insertion');
    expect(mRu).toContain('суставы:');
    const cRu = screen.getByTestId('motion-panel-curves').textContent ?? '';
    expect(cRu).toContain('Кривая угла');
    expect(cRu).toContain('кадров (шаг 1%)');
    expect(cRu).toContain('Сустав · DOF');
    expect(cRu).toContain('текущий угол');
    expect(cRu).toContain('Только реальные углы из кадров спецификации');
    expect(screen.getByTestId('motion-scene-note').textContent ?? '').toContain('не 3D-рендер');
    expect(screen.getByTestId('motion-stage').textContent ?? '').toContain('ПОЛНОЕ ТЕЛО · MOTION STUDIO');
    expect(screen.getByTestId('motion-view-oblique').getAttribute('title') ?? '').toContain('Ракурс 3/4');
    expect(container.querySelector('svg[role="img"] title')?.textContent ?? '').toContain(
      'Проекция модели полного тела',
    );
  });
});
