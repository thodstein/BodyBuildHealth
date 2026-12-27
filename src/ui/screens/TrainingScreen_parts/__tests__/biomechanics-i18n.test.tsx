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
    expect(head).toContain('32 exercises');
    expect(head).toContain('on-device CV');
    expect(screen.getByTestId('biomech-sim-mode-fullbody').textContent).toBe('Full body · Motion Studio');
    expect(screen.getByTestId('biomech-sim-mode-exercise').textContent).toBe('Exercise · 3D simulator');
    expect(screen.getByText('⚙ Setup points')).toBeTruthy();
    expect(screen.getByTestId('biomech-sim-mode-card').textContent).toContain('Simulator mode');

    // Секция «Моё видео»: подрежимы и описания EN.
    fireEvent.click(container.querySelector('[data-biomech-section="video"]')!);
    expect(screen.getByTestId('biomech-video-mode-cv').textContent).toBe('🎥 CV studio (my video)');
    expect(screen.getByTestId('biomech-video-mode-lab').textContent).toBe('📹 Video lab PRO');
    expect(screen.getByTestId('biomech-video-mode-media').textContent).toBe('🎞 Exercise media library');
    expect(screen.getByTestId('biomech-video-mode-card').textContent).toContain('CV studio:');

    // Live-переключение на RU: секции/дисциплины/подрежимы возвращаются.
    act(() => setLocale('ru'));
    expect(container.querySelector('[data-biomech-section="sim"]')?.textContent).toBe('🧊 3D-симулятор');
    expect(container.querySelector('[data-biomech-section="video"]')?.textContent).toBe('🎥 Моё видео');
    expect(container.querySelector('[data-biomech-discipline="BODYBUILDING"]')?.textContent).toBe('ББ');
    expect(screen.getByTestId('biomech-video-mode-cv').textContent).toBe('🎥 CV-студия (моё видео)');
    expect(screen.getByTestId('biomech-video-mode-media').textContent).toBe('🎞 Медиатека упражнений');
    // Возврат в секцию sim: переключатель режимов снова в DOM и на RU.
    fireEvent.click(container.querySelector('[data-biomech-section="sim"]')!);
    expect(screen.getByTestId('biomech-sim-mode-exercise').textContent).toBe('Упражнение · 3D-симулятор');
    expect(screen.getByTestId('biomech-sim-mode-card').textContent).toContain('Режим симулятора');
  });
});
