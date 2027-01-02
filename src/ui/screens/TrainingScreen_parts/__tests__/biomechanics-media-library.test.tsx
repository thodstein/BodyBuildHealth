import React from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import {
  BiomechanicsMediaLibrary,
  MEDIA_LIBRARY_FAV_KEY,
  MEDIA_LIBRARY_ITEMS,
  normalizeMediaQuery,
} from '../BiomechanicsMediaLibrary';
import { EXERCISE_CATALOG_FULL } from '../../../../core/exercise-catalog';
import { EXERCISE_CATALOG_MEDIA_MAP } from '../../../../data/exercise-catalog-media';
import { EXERCISE_BIOMECH_3D_MAP, resolveBiomech3DSlugForCatalog } from '../../../../data/exercise-biomech-3d-map';

const cardCount = (container: HTMLElement) => container.querySelectorAll('[data-testid^="biomech-media-card-"]').length;
const countText = () => (screen.getByTestId('biomech-media-count').textContent || '').replace(/\s+/g, ' ').trim();
const cards = (container: HTMLElement) =>
  Array.from(container.querySelectorAll('[data-testid^="biomech-media-card-"]')) as HTMLElement[];

describe('BiomechanicsMediaLibrary — медиатека упражнений (офлайн, поиск, фильтры, избранное, сравнение)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it('рендерит полный каталог медиа: счётчик «N из M», пагинация по 24, карточки с ExerciseMedia и 3D-кнопкой', () => {
    const { container } = render(<BiomechanicsMediaLibrary />);
    expect(screen.getByTestId('biomech-media-library')).toBeTruthy();
    expect(MEDIA_LIBRARY_ITEMS.length).toBe(EXERCISE_CATALOG_FULL.length);
    expect(MEDIA_LIBRARY_ITEMS.length).toBe(Object.keys(EXERCISE_CATALOG_MEDIA_MAP).length);
    expect(countText()).toBe(`${MEDIA_LIBRARY_ITEMS.length} из ${MEDIA_LIBRARY_ITEMS.length}`);

    // Не рендерим все ~681 карточку сразу: первая страница — 24.
    expect(cardCount(container)).toBe(24);
    const more = screen.getByTestId('biomech-media-more');
    expect(more.textContent).toMatch(/Показать ещё/);
    fireEvent.click(more);
    expect(cardCount(container)).toBe(48);

    // Карточка с ExerciseMedia и кнопками действий; внешних URL нет.
    const bench = screen.getByTestId('biomech-media-card-bench_bar');
    expect(bench.textContent).toContain('Жим штанги лёжа');
    expect(bench.querySelector('[data-bb="exercise-media"]')).not.toBeNull();
    expect(bench.querySelector('[data-bb="exercise-media-video"]')).not.toBeNull();
    expect(screen.getByTestId('biomech-media-fav-bench_bar').getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByTestId('biomech-media-compare-bench_bar').getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByTestId('biomech-media-open-3d-bench_bar')).toBeTruthy();
    expect(screen.getByTestId('biomech-media-open-3d-decline_bar')).toBeTruthy();
    expect(container.innerHTML).not.toMatch(/https?:\/\//i);

    // Все кнопки/поля ≥44px (inline minHeight, как в остальных панелях хаба).
    for (const el of Array.from(container.querySelectorAll('button, input'))) {
      expect(parseFloat((el as HTMLElement).style.minHeight), el.outerHTML.slice(0, 90)).toBeGreaterThanOrEqual(44);
    }
    expect(container.querySelector('select')).toBeNull();
    expect(container.querySelector('input[type="checkbox"]')).toBeNull();
  });

  it('поиск нормализует регистр/ё/разделители (RU/EN) и сокращает список', () => {
    expect(normalizeMediaQuery('  Жим_Штанги-ЛЁЖА ')).toBe('жим штанги лежа');
    const { container } = render(<BiomechanicsMediaLibrary />);
    const input = screen.getByTestId('biomech-media-search');

    fireEvent.change(input, { target: { value: 'ЖИМ ШТАНГИ ЛЁЖА' } });
    const expectedRu = EXERCISE_CATALOG_FULL.filter((e) =>
      e.name.toLowerCase().replace(/ё/g, 'е').includes('жим штанги лежа'),
    ).length;
    expect(expectedRu).toBeGreaterThan(0);
    expect(countText()).toBe(`${expectedRu} из ${MEDIA_LIBRARY_ITEMS.length}`);
    expect(screen.getByTestId('biomech-media-card-bench_bar')).toBeTruthy();
    expect(screen.queryByTestId('biomech-media-card-deadlift')).toBeNull();
    expect(cardCount(container)).toBeLessThanOrEqual(24);
    expect(screen.queryByTestId('biomech-media-more')).toBeNull();

    // EN-поиск по id/ref: «bench bar» находит bench_bar.
    fireEvent.change(input, { target: { value: 'bench bar' } });
    expect(screen.getByTestId('biomech-media-card-bench_bar')).toBeTruthy();
    const benchCount = parseInt(countText().split(' ')[0], 10);
    expect(benchCount).toBeGreaterThanOrEqual(1);
    expect(benchCount).toBeLessThan(MEDIA_LIBRARY_ITEMS.length);

    // Очистка поиска возвращает полный счётчик.
    fireEvent.change(input, { target: { value: '' } });
    expect(countText()).toBe(`${MEDIA_LIBRARY_ITEMS.length} из ${MEDIA_LIBRARY_ITEMS.length}`);
  });

  it('фильтры по типу медиа (видео / анимации / фото / 3D-разбор) и группе мышц', () => {
    const { container } = render(<BiomechanicsMediaLibrary />);

    // Классификация данных.
    expect(MEDIA_LIBRARY_ITEMS.find((it) => it.id === 'bench_bar')?.mediaClass).toBe('video');
    expect(MEDIA_LIBRARY_ITEMS.find((it) => it.id === 'decline_bar')?.mediaClass).toBe('animation');
    expect(MEDIA_LIBRARY_ITEMS.find((it) => it.id === 'pullup')?.mediaClass).toBe('photo');

    // Тип: видео.
    const videoKinds = new Set(['namnq', 'clip', 'musclewiki', 'wger']);
    const expectedVideo = MEDIA_LIBRARY_ITEMS.filter((it) => videoKinds.has(it.media.kind)).length;
    const videoBtn = screen.getByTestId('biomech-media-kind-video');
    fireEvent.click(videoBtn);
    expect(videoBtn.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('biomech-media-kind-all').getAttribute('aria-pressed')).toBe('false');
    expect(countText()).toBe(`${expectedVideo} из ${MEDIA_LIBRARY_ITEMS.length}`);
    for (const card of cards(container)) {
      expect(videoKinds.has(card.getAttribute('data-kind') || '')).toBe(true);
    }

    // Тип: анимации (3D/2D/GIF).
    fireEvent.click(screen.getByTestId('biomech-media-kind-animation'));
    expect(screen.getByTestId('biomech-media-kind-animation').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('biomech-media-kind-video').getAttribute('aria-pressed')).toBe('false');
    const animKinds = new Set(['talktofit', 'brick', 'jefit', 'oed']);
    for (const card of cards(container)) {
      expect(animKinds.has(card.getAttribute('data-kind') || '')).toBe(true);
    }

    // Тип: фото.
    fireEvent.click(screen.getByTestId('biomech-media-kind-photo'));
    expect(countText()).toBe(
      `${MEDIA_LIBRARY_ITEMS.filter((it) => it.media.kind === 'photos').length} из ${MEDIA_LIBRARY_ITEMS.length}`,
    );
    expect(screen.getByTestId('biomech-media-card-pullup')).toBeTruthy();

    // Тип: 3D-разбор — 100% покрытие каталога (каждое упражнение резолвится в валидный 3D-slug).
    fireEvent.click(screen.getByTestId('biomech-media-kind-3d'));
    const expected3d = MEDIA_LIBRARY_ITEMS.filter((it) => Boolean(resolveBiomech3DSlugForCatalog(it.id))).length;
    expect(expected3d).toBe(MEDIA_LIBRARY_ITEMS.length);
    expect(countText()).toBe(`${expected3d} из ${MEDIA_LIBRARY_ITEMS.length}`);
    expect(screen.getByTestId('biomech-media-open-3d-bench_bar')).toBeTruthy();
    expect(screen.getByTestId('biomech-media-open-3d-decline_bar')).toBeTruthy();
    for (const card of cards(container)) {
      const id = (card.getAttribute('data-testid') || '').replace('biomech-media-card-', '');
      expect(resolveBiomech3DSlugForCatalog(id), id).toBeTruthy();
    }

    // Возврат «Все» + группа мышц «Грудь».
    fireEvent.click(screen.getByTestId('biomech-media-kind-all'));
    expect(countText()).toBe(`${MEDIA_LIBRARY_ITEMS.length} из ${MEDIA_LIBRARY_ITEMS.length}`);
    const chestBtn = screen.getByTestId('biomech-media-muscle-chest');
    fireEvent.click(chestBtn);
    expect(chestBtn.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('biomech-media-muscle-all').getAttribute('aria-pressed')).toBe('false');
    const expectedChest = MEDIA_LIBRARY_ITEMS.filter((it) => it.group === 'chest').length;
    expect(countText()).toBe(`${expectedChest} из ${MEDIA_LIBRARY_ITEMS.length}`);
    for (const card of cards(container)) {
      expect(card.getAttribute('data-muscle-group')).toBe('chest');
    }

    // Группа «Руки» включает трицепс-упражнение (broad-нормализация triceps → arms).
    fireEvent.click(screen.getByTestId('biomech-media-muscle-arms'));
    expect(MEDIA_LIBRARY_ITEMS.find((it) => it.id === 'bench_closegrip')?.group).toBe('arms');
    expect(countText()).toBe(
      `${MEDIA_LIBRARY_ITEMS.filter((it) => it.group === 'arms').length} из ${MEDIA_LIBRARY_ITEMS.length}`,
    );

    // Сброс группы.
    fireEvent.click(screen.getByTestId('biomech-media-muscle-all'));
    expect(countText()).toBe(`${MEDIA_LIBRARY_ITEMS.length} из ${MEDIA_LIBRARY_ITEMS.length}`);
  });

  it('избранное: localStorage he_biomech_media_favs_v1, aria-pressed, фильтр «только избранное», устойчивость к битому JSON', () => {
    const { container, unmount } = render(<BiomechanicsMediaLibrary />);
    const favBtn = screen.getByTestId('biomech-media-fav-bench_bar');
    expect(favBtn.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(favBtn);
    expect(favBtn.getAttribute('aria-pressed')).toBe('true');
    expect(JSON.parse(localStorage.getItem(MEDIA_LIBRARY_FAV_KEY) || '[]')).toEqual(['bench_bar']);

    // Фильтр «только избранное».
    const onlyFav = screen.getByTestId('biomech-media-only-fav');
    fireEvent.click(onlyFav);
    expect(onlyFav.getAttribute('aria-pressed')).toBe('true');
    expect(countText()).toBe(`1 из ${MEDIA_LIBRARY_ITEMS.length}`);
    expect(cardCount(container)).toBe(1);
    expect(screen.getByTestId('biomech-media-card-bench_bar')).toBeTruthy();

    // Повторный клик снимает избранное → карточка уходит из фильтра, пустое состояние избранного.
    fireEvent.click(screen.getByTestId('biomech-media-fav-bench_bar'));
    expect(localStorage.getItem(MEDIA_LIBRARY_FAV_KEY)).toBe('[]');
    expect(countText()).toBe(`0 из ${MEDIA_LIBRARY_ITEMS.length}`);
    expect(screen.getByTestId('biomech-media-empty')).toBeTruthy();
    expect(screen.getByTestId('biomech-media-empty').textContent).toMatch(/избранн/i);

    // Выключаем «только избранное»: карточка снова в списке с aria-pressed=false.
    fireEvent.click(onlyFav);
    expect(screen.getByTestId('biomech-media-fav-bench_bar').getAttribute('aria-pressed')).toBe('false');
    // Перезагрузка: избранное читается из localStorage.
    fireEvent.click(screen.getByTestId('biomech-media-fav-bench_bar'));
    unmount();
    render(<BiomechanicsMediaLibrary />);
    expect(screen.getByTestId('biomech-media-fav-bench_bar').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('biomech-media-only-fav').textContent).toContain('(1)');

    // Битый JSON / не-массив не ломают экран.
    cleanup();
    localStorage.setItem(MEDIA_LIBRARY_FAV_KEY, '{broken json');
    render(<BiomechanicsMediaLibrary />);
    expect(screen.getByTestId('biomech-media-library')).toBeTruthy();
    expect(screen.getByTestId('biomech-media-fav-bench_bar').getAttribute('aria-pressed')).toBe('false');

    cleanup();
    localStorage.setItem(MEDIA_LIBRARY_FAV_KEY, '{"not":"array"}');
    render(<BiomechanicsMediaLibrary />);
    expect(screen.getByTestId('biomech-media-library')).toBeTruthy();
    expect(screen.getByTestId('biomech-media-fav-bench_bar').getAttribute('aria-pressed')).toBe('false');

    cleanup();
    localStorage.setItem(MEDIA_LIBRARY_FAV_KEY, JSON.stringify(['bench_bar', 42, null]));
    render(<BiomechanicsMediaLibrary />);
    expect(screen.getByTestId('biomech-media-fav-bench_bar').getAttribute('aria-pressed')).toBe('true');

    // Неизвестный строковый id (устаревшее/битое избранное) отфильтровывается и не хранится.
    cleanup();
    localStorage.setItem(MEDIA_LIBRARY_FAV_KEY, JSON.stringify(['bench_bar', 'no_such_exercise_zzz']));
    render(<BiomechanicsMediaLibrary />);
    expect(screen.getByTestId('biomech-media-only-fav').textContent).toContain('(1)');
    expect(JSON.parse(localStorage.getItem(MEDIA_LIBRARY_FAV_KEY) || '[]')).toEqual(['bench_bar']);
  });

  it('сравнение: до 2 упражнений рядом (2 колонки), третье вытесняет самое раннее, сброс очищает панель', () => {
    const { container } = render(<BiomechanicsMediaLibrary />);
    fireEvent.click(screen.getByTestId('biomech-media-compare-bench_bar'));
    expect(screen.getByTestId('biomech-media-compare-bench_bar').getAttribute('aria-pressed')).toBe('true');
    const panel = screen.getByTestId('biomech-media-compare-panel');
    expect(panel).toBeTruthy();
    expect(panel.querySelectorAll('.bm-media-compare-col').length).toBe(2); // 1 упражнение + placeholder
    expect(screen.getByTestId('biomech-media-compare-item-bench_bar')).toBeTruthy();
    expect(panel.textContent).toMatch(/1 из 2/);

    fireEvent.click(screen.getByTestId('biomech-media-compare-incline_bar'));
    expect(screen.getByTestId('biomech-media-compare-item-incline_bar')).toBeTruthy();
    expect(panel.textContent).toMatch(/2 из 2/);
    expect(panel.querySelectorAll('.bm-media-compare-placeholder').length).toBe(0);
    expect(panel.textContent).toContain('Жим штанги лёжа');
    expect(panel.textContent).toContain('Жим штанги на наклонной');

    // Третье заменяет самое раннее (bench_bar), а не добавляется третьим.
    fireEvent.click(screen.getByTestId('biomech-media-compare-decline_bar'));
    expect(screen.queryByTestId('biomech-media-compare-item-bench_bar')).toBeNull();
    expect(screen.getByTestId('biomech-media-compare-item-incline_bar')).toBeTruthy();
    expect(screen.getByTestId('biomech-media-compare-item-decline_bar')).toBeTruthy();
    expect(screen.getByTestId('biomech-media-compare-bench_bar').getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByTestId('biomech-media-compare-decline_bar').getAttribute('aria-pressed')).toBe('true');
    expect(panel.querySelectorAll('[data-testid^="biomech-media-compare-item-"]').length).toBe(2);

    // Сброс.
    fireEvent.click(screen.getByTestId('biomech-media-compare-reset'));
    expect(screen.queryByTestId('biomech-media-compare-panel')).toBeNull();
    expect(screen.getByTestId('biomech-media-compare-incline_bar').getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByTestId('biomech-media-compare-decline_bar').getAttribute('aria-pressed')).toBe('false');
    // Сетка карточек не дублируется panel-тест-идами.
    expect(container.querySelectorAll('[data-testid^="biomech-media-card-"]').length).toBe(24);
  });

  it('«Открыть 3D-разбор» диспатчит training-open-tab с biomechanics_lab', () => {
    const events: string[] = [];
    const onOpen = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      events.push(typeof detail === 'string' ? detail : detail?.tab);
    };
    window.addEventListener('training-open-tab', onOpen);
    try {
      render(<BiomechanicsMediaLibrary />);
      expect(EXERCISE_BIOMECH_3D_MAP.bench_bar).toBeTruthy();
      fireEvent.click(screen.getByTestId('biomech-media-open-3d-bench_bar'));
      expect(events).toContain('biomechanics_lab');
      // Кнопка в панели сравнения тоже открывает 3D-разбор.
      fireEvent.click(screen.getByTestId('biomech-media-compare-bench_bar'));
      fireEvent.click(screen.getByTestId('biomech-media-compare-open-3d-bench_bar'));
      expect(events.filter((t) => t === 'biomechanics_lab').length).toBeGreaterThanOrEqual(2);
    } finally {
      window.removeEventListener('training-open-tab', onOpen);
    }
  });

  it('onOpen3D-проп: вызывает переданный колбэк с slug упражнения (переход внутри хаба, без события)', () => {
    const onOpen3D = vi.fn();
    const events: string[] = [];
    const onOpen = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      events.push(typeof detail === 'string' ? detail : detail?.tab);
    };
    window.addEventListener('training-open-tab', onOpen);
    try {
      render(<BiomechanicsMediaLibrary onOpen3D={onOpen3D} />);
      fireEvent.click(screen.getByTestId('biomech-media-open-3d-bench_bar'));
      expect(onOpen3D).toHaveBeenCalledWith(EXERCISE_BIOMECH_3D_MAP.bench_bar);
      // Любое не-флагманское упражнение тоже открывает свой 3D-slug.
      fireEvent.click(screen.getByTestId('biomech-media-open-3d-decline_bar'));
      expect(onOpen3D).toHaveBeenCalledWith(resolveBiomech3DSlugForCatalog('decline_bar'));
      // Кнопка «3D-разбор» в панели сравнения тоже передаёт slug в onOpen3D (без события).
      fireEvent.click(screen.getByTestId('biomech-media-compare-bench_bar'));
      fireEvent.click(screen.getByTestId('biomech-media-compare-open-3d-bench_bar'));
      expect(onOpen3D).toHaveBeenCalledTimes(3);
      expect(onOpen3D).toHaveBeenLastCalledWith(EXERCISE_BIOMECH_3D_MAP.bench_bar);
      expect(events.filter((t) => t === 'biomechanics_lab')).toEqual([]);
    } finally {
      window.removeEventListener('training-open-tab', onOpen);
    }
  });

  it('пустое состояние при поиске без совпадений; сброс фильтров возвращает каталог', () => {
    const { container } = render(<BiomechanicsMediaLibrary />);
    fireEvent.change(screen.getByTestId('biomech-media-search'), { target: { value: 'zzzz-нет-такого-упражнения' } });
    expect(countText()).toBe(`0 из ${MEDIA_LIBRARY_ITEMS.length}`);
    expect(screen.getByTestId('biomech-media-empty')).toBeTruthy();
    expect(screen.getByTestId('biomech-media-empty').textContent).toMatch(/Ничего не найдено/);
    expect(cardCount(container)).toBe(0);
    expect(screen.queryByTestId('biomech-media-more')).toBeNull();

    fireEvent.click(screen.getByTestId('biomech-media-reset-filters'));
    expect(countText()).toBe(`${MEDIA_LIBRARY_ITEMS.length} из ${MEDIA_LIBRARY_ITEMS.length}`);
    expect(cardCount(container)).toBe(24);
    expect(screen.queryByTestId('biomech-media-empty')).toBeNull();
  });

  it('вкладка «Эталонные MP4 (108)» показывает офлайн-клипы SportsReflector, атрибуцию CC BY 4.0 без URL и передаёт MP4 в onAnalyzeVideo', () => {
    const onAnalyzeVideo = vi.fn();
    const { container } = render(<BiomechanicsMediaLibrary onAnalyzeVideo={onAnalyzeVideo} />);
    fireEvent.click(screen.getByTestId('biomech-media-kind-reference_mp4'));
    expect(countText()).toBe('108 из 108');
    expect(screen.getByTestId('biomech-media-sr-banner').textContent).toMatch(/CC BY 4\.0/);
    expect(container.innerHTML).not.toMatch(/https?:\/\//i);
    expect(screen.getByTestId('biomech-media-sr-grid')).toBeTruthy();
    const videos = container.querySelectorAll('video');
    expect(videos.length).toBeGreaterThan(0);

    fireEvent.change(screen.getByTestId('biomech-media-search'), { target: { value: 'barbell-squat' } });
    const analyzeBtn = screen.getByTestId('biomech-media-sr-analyze-barbell-squat');
    fireEvent.click(analyzeBtn);
    expect(onAnalyzeVideo).toHaveBeenCalledTimes(1);
    expect(onAnalyzeVideo).toHaveBeenCalledWith(
      expect.objectContaining({
        url: '/exercise-media/sportsreflector/videos/barbell-squat.mp4',
        fileName: 'barbell-squat.mp4',
      }),
    );
  });
});
