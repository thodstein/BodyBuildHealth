/**
 * exercise-lab-booca.test.tsx — VX-01: блок «Справочник Booca All Sports» в TechniqueTab
 * (ExerciseLabTechnique): рендер, поиск, фильтры по тиру/группе, тир-бейджи, постеры
 * `<img loading="lazy">` из /exercise-media/booca/img/…, паки с фазами, дисклеймер, пустое состояние.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import TechniqueTab from '../ExerciseLabTechnique';

function getRoot(container: HTMLElement): HTMLElement {
  const root = container.querySelector('[data-booca-reference]') as HTMLElement | null;
  expect(root).toBeTruthy();
  return root as HTMLElement;
}

function motionCards(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll('[data-booca-motion]')) as HTMLElement[];
}

describe('ExerciseLabTechnique: справочник Booca All Sports (VX-01)', () => {
  beforeEach(() => {
    localStorage.removeItem('he_elab_fav');
    localStorage.removeItem('he_training_profile');
    localStorage.removeItem('he_exercise_lab_v1');
  });

  it('блок data-booca-reference рендерится: статистика, поиск, чипы (44px), дисклеймер, без эмодзи', () => {
    const { container } = render(<TechniqueTab />);
    const root = getRoot(container);
    const stats = root.querySelector('[data-booca-stats]') as HTMLElement;
    expect(stats.textContent).toContain('Движений: 375');
    expect(stats.textContent).toContain('Проверено: 49');
    expect(stats.textContent).toContain('Частично подтверждено: 285');
    expect(stats.textContent).toContain('Расчётная оценка: 41');
    expect(stats.textContent).toContain('групп: 8');

    const search = root.querySelector('[data-booca-search]') as HTMLInputElement;
    expect(search).toBeTruthy();
    expect(search.getAttribute('aria-label')).toBe('Поиск движений Booca All Sports');

    for (const id of ['all', 'verified', 'partly', 'calculated']) {
      const btn = root.querySelector(`[data-booca-tier="${id}"]`) as HTMLButtonElement;
      expect(btn, id).toBeTruthy();
      expect(btn.style.minHeight, id).toBe('44px');
      expect(btn.getAttribute('aria-pressed'), id).toMatch(/^(true|false)$/);
    }
    expect(root.querySelector('[data-booca-tier="all"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(root.querySelectorAll('[data-booca-group]').length).toBe(9);
    expect(root.querySelector('[data-booca-group="all"]')?.getAttribute('aria-pressed')).toBe('true');

    const disclaimer = root.querySelector('[data-booca-disclaimer]') as HTMLElement;
    expect(disclaimer.textContent).toContain(
      'Calculated — расчётная оценка, не измерение; ориентир Booca All Sports (Apache-2.0/CC BY 4.0)',
    );
    expect(disclaimer.textContent).toContain('marcohildebrandmh-ops/booca-all-sports');
    expect(disclaimer.getAttribute('role')).toBe('note');

    // Новые строки блока — без эмодзи (в отличие от легаси-разметки вокруг).
    expect(root.textContent || '').not.toMatch(/[\u{1F300}-\u{1FAFF}]/u);

    // Список по умолчанию ограничен 24 карточками с честной подсказкой.
    expect(motionCards(root)).toHaveLength(24);
    expect((root.querySelector('[data-booca-more]') as HTMLElement).textContent).toContain('Показано 24 из 375');
    // Постеры скачаны для всех движений галереи → у каждой карточки <img loading="lazy"> из /exercise-media/booca/img/.
    const imgs = Array.from(root.querySelectorAll('[data-booca-motion] img')) as HTMLImageElement[];
    expect(imgs).toHaveLength(24);
    for (const img of imgs) {
      expect(img.getAttribute('loading')).toBe('lazy');
      expect(img.getAttribute('src') || '').toMatch(/^\/exercise-media\/booca\/img\/[a-z0-9_-]+\.webp$/);
    }
  });

  it('поиск фильтрует: Hip Thrust → карточка с постером (partly), Squat → карточка с постером lazy', () => {
    const { container } = render(<TechniqueTab />);
    const root = getRoot(container);
    const search = root.querySelector('[data-booca-search]') as HTMLInputElement;

    fireEvent.change(search, { target: { value: 'Hip Thrust' } });
    const hip = root.querySelector('[data-booca-motion="hipthrust"]') as HTMLElement;
    expect(hip).toBeTruthy();
    expect(hip.textContent).toContain('Hip Thrust');
    expect(hip.querySelector('[data-booca-tier-badge]')?.getAttribute('data-booca-tier-badge')).toBe('partly');
    expect(within(hip).getByText('Частично подтверждено')).toBeTruthy();
    const hipImg = hip.querySelector('img') as HTMLImageElement | null;
    expect(hipImg?.getAttribute('loading')).toBe('lazy');
    expect(hipImg?.getAttribute('src')).toBe('/exercise-media/booca/img/hipthrust.webp');
    expect(root.querySelector('[data-booca-motion="kniebeuge"]')).toBeNull();
    expect(motionCards(root).length).toBeGreaterThan(0);
    expect(motionCards(root).length).toBeLessThan(24);

    fireEvent.change(search, { target: { value: 'squat' } });
    const squat = root.querySelector('[data-booca-motion="kniebeuge"]') as HTMLElement;
    expect(squat).toBeTruthy();
    const img = squat.querySelector('img') as HTMLImageElement | null;
    expect(img).toBeTruthy();
    expect(img?.getAttribute('loading')).toBe('lazy');
    expect(img?.getAttribute('src')).toBe('/exercise-media/booca/img/kniebeuge.webp');
    expect(img?.getAttribute('alt')).toBe('Squat');
  });

  it('поиск нормализует ё→е и ищет по RU-группе: «все тело» → 54 full-body', () => {
    const { container } = render(<TechniqueTab />);
    const root = getRoot(container);
    const search = root.querySelector('[data-booca-search]') as HTMLInputElement;
    fireEvent.change(search, { target: { value: 'ВСЁ ТЕЛО' } });
    expect((root.querySelector('[data-booca-more]') as HTMLElement).textContent).toContain('из 54');
    expect(root.querySelector('[data-booca-motion="fit_berggehen"]')).toBeTruthy();
    fireEvent.change(search, { target: { value: 'все тело' } });
    expect((root.querySelector('[data-booca-more]') as HTMLElement).textContent).toContain('из 54');
  });

  it('фильтры по тиру и группе: calculated → 41, glutes+verified → 5 карточек, aria-pressed переключается', () => {
    const { container } = render(<TechniqueTab />);
    const root = getRoot(container);

    fireEvent.click(root.querySelector('[data-booca-tier="calculated"]') as HTMLButtonElement);
    expect(root.querySelector('[data-booca-tier="calculated"]')?.getAttribute('aria-pressed')).toBe('true');
    expect((root.querySelector('[data-booca-more]') as HTMLElement).textContent).toContain('из 41');
    const badges = Array.from(root.querySelectorAll('[data-booca-motion] [data-booca-tier-badge]')) as HTMLElement[];
    expect(badges.length).toBe(24);
    expect(badges.every((b) => b.getAttribute('data-booca-tier-badge') === 'calculated')).toBe(true);
    expect(within(badges[0].closest('[data-booca-motion]') as HTMLElement).getByText('Расчётная оценка')).toBeTruthy();

    fireEvent.click(root.querySelector('[data-booca-tier="verified"]') as HTMLButtonElement);
    expect(root.querySelector('[data-booca-tier="calculated"]')?.getAttribute('aria-pressed')).toBe('false');
    expect((root.querySelector('[data-booca-more]') as HTMLElement).textContent).toContain('из 49');

    fireEvent.click(root.querySelector('[data-booca-group="glutes"]') as HTMLButtonElement);
    expect(root.querySelector('[data-booca-group="glutes"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(motionCards(root)).toHaveLength(5);
    expect(root.querySelector('[data-booca-more]')).toBeNull();
    expect(root.querySelector('[data-booca-motion="fit_revhyper"]')).toBeTruthy();
    // Hip Thrust в галерее — Partly backed, поэтому под фильтром verified его нет.
    expect(root.querySelector('[data-booca-motion="hipthrust"]')).toBeNull();
    for (const card of motionCards(root)) {
      expect(within(card).getByText('Проверено')).toBeTruthy();
      expect(within(card).getByText('Ягодицы')).toBeTruthy();
    }
  });

  it('пустое состояние при отсутствии совпадений и возврат списка после очистки', () => {
    const { container } = render(<TechniqueTab />);
    const root = getRoot(container);
    const search = root.querySelector('[data-booca-search]') as HTMLInputElement;
    fireEvent.change(search, { target: { value: 'zzzz-no-such-motion' } });
    expect(root.querySelector('[data-booca-empty]')?.textContent).toContain('Ничего не найдено');
    expect(motionCards(root)).toHaveLength(0);
    fireEvent.change(search, { target: { value: '' } });
    expect(root.querySelector('[data-booca-empty]')).toBeNull();
    expect(motionCards(root)).toHaveLength(24);
  });

  it('паки: 8 карточек с фазами (startSec–endSec с), fps, кадрами и оборудованием', () => {
    const { container } = render(<TechniqueTab />);
    const root = getRoot(container);
    expect(root.querySelectorAll('[data-booca-pack]')).toHaveLength(8);

    const glutes = root.querySelector('[data-booca-pack="fitness_gesaess"]') as HTMLElement;
    expect(glutes).toBeTruthy();
    expect(glutes.textContent).toContain('fitness_gesaess · Ягодицы');
    expect(glutes.textContent).toContain('Кадры: 165 · 60 fps · 2.75 с');
    expect(glutes.textContent).toContain('ab: 0–1.1 с');
    expect(glutes.textContent).toContain('unten: 1.1–1.35 с');
    expect(glutes.textContent).toContain('auf: 1.35–2.15 с');
    expect(glutes.textContent).toContain('oben: 2.15–2.75 с');
    expect(glutes.textContent).toContain('Оборудование: langhantel, bank');

    const legs = root.querySelector('[data-booca-pack="fitness_beine"]') as HTMLElement;
    expect(legs.textContent).toContain('Кадры: 204 · 60 fps · 3.4 с');
    expect(legs.textContent).toContain('Оборудование: langhantel');

    const fullBody = root.querySelector('[data-booca-pack="fitness_ganzkoerper"]') as HTMLElement;
    expect(fullBody.textContent).toContain('Кадры: 65 · 60 fps · 1.083 с');
    expect(fullBody.textContent).toContain('schritt_r: 0–0.54 с');
    expect(fullBody.textContent).toContain('schritt_l: 0.54–1.08 с');
    expect(fullBody.textContent).toContain('Оборудование: teile');
  });

  it('индивидуальные фазы в карточках: kniebeuge и kreuzheben различаются (один пак — разные фазы/длительность)', () => {
    const { container } = render(<TechniqueTab />);
    const root = getRoot(container);

    const squat = root.querySelector('[data-booca-motion="kniebeuge"]') as HTMLElement;
    expect(squat).toBeTruthy();
    const squatPhases = squat.querySelector('[data-booca-motion-phases]') as HTMLElement;
    expect(squatPhases).toBeTruthy();
    expect(squatPhases.getAttribute('aria-label')).toContain('Squat');
    expect(Array.from(squatPhases.querySelectorAll('[data-booca-motion-phase]')).map((el) => el.textContent)).toEqual([
      'ab 0–1.5 с',
      'unten 1.5–1.7 с',
      'auf 1.7–2.8 с',
      'oben 2.8–3.4 с',
    ]);
    expect((squat.querySelector('[data-booca-motion-duration]') as HTMLElement).textContent).toBe(
      'Кадры: 204 · 60 fps · 3.4 с',
    );

    const deadlift = root.querySelector('[data-booca-motion="kreuzheben"]') as HTMLElement;
    const deadliftPhases = deadlift.querySelector('[data-booca-motion-phases]') as HTMLElement;
    expect(
      Array.from(deadliftPhases.querySelectorAll('[data-booca-motion-phase]')).map((el) => el.textContent),
    ).toEqual(['ab 0–1.4 с', 'unten 1.4–1.75 с', 'auf 1.75–2.95 с', 'oben 2.95–3.45 с']);
    expect((deadlift.querySelector('[data-booca-motion-duration]') as HTMLElement).textContent).toBe(
      'Кадры: 207 · 60 fps · 3.45 с',
    );
    expect(squatPhases.textContent).not.toBe(deadliftPhases.textContent);

    // plank (fitness_bauch): собственные фазы движения не равны общему циклу пака.
    const search = root.querySelector('[data-booca-search]') as HTMLInputElement;
    fireEvent.change(search, { target: { value: 'plank' } });
    const plank = root.querySelector('[data-booca-motion="plank"]') as HTMLElement;
    expect(plank).toBeTruthy();
    const plankPhaseTexts = Array.from(plank.querySelectorAll('[data-booca-motion-phase]')).map((el) => el.textContent);
    expect(plankPhaseTexts).toEqual(['ab 0–1.5 с', 'unten 1.5–2 с', 'auf 2–3.4 с', 'oben 3.4–4 с']);
    expect(plankPhaseTexts).not.toContain('ab 0–1.1 с');
  });

  it('паки: подпись честная — шапка первого блока (offset 0), индивидуальные фазы в карточках, кадры не храним', () => {
    const { container } = render(<TechniqueTab />);
    const root = getRoot(container);
    const note = root.querySelector('[data-booca-packs-note]') as HTMLElement;
    expect(note).toBeTruthy();
    expect(note.textContent).toContain('Индивидуальные фазы каждого движения');
    expect(note.textContent).toContain('JSON-заголовков блоков');
    expect(note.textContent).toContain('бинарные кадры не сохраняются');
    expect(root.textContent).not.toContain('без бинарных кадров');
    const packsSectionText = root.querySelector('[data-booca-pack="fitness_beine"]')?.parentElement?.textContent || '';
    expect(packsSectionText).toContain('шапка первого блока (offset 0)');
    expect(packsSectionText).toContain('кадры не храним');
    expect(root.querySelector('[data-booca-pack="fitness_beine"]')?.textContent).toContain('Фазы первого блока:');
  });

  it('существующее содержимое TechniqueTab не сломано (заголовок, переключатель, применение)', () => {
    const { container } = render(<TechniqueTab />);
    expect(screen.getByText(/Как читать графики Шага 2/)).toBeTruthy();
    expect(screen.getByText(/По подрегионам/)).toBeTruthy();
    expect(screen.getByText(/Целевая группа → планировщик/)).toBeTruthy();
    expect(container.querySelector('[data-booca-reference]')).toBeTruthy();
  });
});
