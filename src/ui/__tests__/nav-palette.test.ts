/**
 * nav-palette.test.ts — контракт индекса командной палитры (nav-palette.ts).
 *
 * Проверяет: группы и заголовки RU/EN, пустой запрос (recent/screens/actions),
 * поиск по экранам/сегментам «Здоровья», студиям, калькуляторам (каждый алиас
 * реально резолвится resolveStudioTarget), упражнениям (реальный каталог v2,
 * включая русские запросы) и быстрым действиям; уникальность id, нормализацию
 * (регистр/пробелы/ё→е) и стабильность сортировки.
 */
import { describe, expect, it } from 'vitest';
import {
  PALETTE_GROUP_ORDER,
  paletteGroupTitle,
  searchPalette,
  type PaletteAction,
  type PaletteEntry,
} from '../nav-palette';
import {
  HEALTH_SEGMENTS,
  PRIMARY_DESTINATIONS,
  QUICK_ACTIONS,
  SECONDARY_DESTINATIONS,
  tabTitle,
} from '../nav-registry';
import { resolveStudioTarget } from '../screens/TrainingScreen_parts/training-studios';
import { getLabExerciseById } from '../../core/exercise-catalog-lab';

function byGroup(entries: readonly PaletteEntry[], group: PaletteEntry['group']): PaletteEntry[] {
  return entries.filter((e) => e.group === group);
}

function expectUniqueIds(entries: readonly PaletteEntry[]): void {
  const ids = entries.map((e) => e.id);
  expect(new Set(ids).size, `дубли id: ${ids.join(', ')}`).toBe(ids.length);
}

describe('nav-palette — группы и заголовки', () => {
  it('порядок групп фиксирован, заголовки локализованы RU/EN', () => {
    expect(PALETTE_GROUP_ORDER).toEqual(['recent', 'screens', 'studios', 'calculators', 'exercises', 'actions']);
    expect(PALETTE_GROUP_ORDER.map((g) => paletteGroupTitle(g, 'ru'))).toEqual([
      'Недавние',
      'Экраны',
      'Студии',
      'Калькуляторы',
      'Упражнения',
      'Действия',
    ]);
    expect(PALETTE_GROUP_ORDER.map((g) => paletteGroupTitle(g, 'en'))).toEqual([
      'Recent',
      'Screens',
      'Studios',
      'Calculators',
      'Exercises',
      'Actions',
    ]);
    for (const g of PALETTE_GROUP_ORDER) {
      expect(paletteGroupTitle(g, 'ru').trim().length).toBeGreaterThan(0);
      expect(paletteGroupTitle(g, 'en').trim().length).toBeGreaterThan(0);
    }
  });
});

describe('nav-palette — пустой запрос', () => {
  it('без recent: только screens и actions; все primary, secondary, 4 сегмента и 6 действий', () => {
    const entries = searchPalette('', 'ru');
    expect(new Set(entries.map((e) => e.group))).toEqual(new Set(['screens', 'actions']));
    expectUniqueIds(entries);

    const screens = byGroup(entries, 'screens');
    expect(screens.length).toBe(PRIMARY_DESTINATIONS.length + SECONDARY_DESTINATIONS.length + HEALTH_SEGMENTS.length);

    for (const dest of PRIMARY_DESTINATIONS) {
      const entry = screens.find((e) => e.id === `tab:${dest.tab}`);
      expect(entry, dest.id).toBeDefined();
      expect(entry!.title).toBe(dest.title.ru);
      expect(entry!.icon).toBe(dest.icon);
      expect(entry!.action).toEqual({ kind: 'tab', tab: dest.tab });
    }
    for (const sec of SECONDARY_DESTINATIONS) {
      const entry = screens.find((e) => e.id === `tab:${sec.tab}`);
      expect(entry, sec.id).toBeDefined();
      expect(entry!.title).toBe(sec.title.ru);
      expect(entry!.icon).toBe(sec.icon);
      expect(entry!.action).toEqual({ kind: 'tab', tab: sec.tab });
    }
    for (const seg of HEALTH_SEGMENTS) {
      const entry = screens.find((e) => e.id === `health:${seg.id}`);
      expect(entry, seg.id).toBeDefined();
      expect(entry!.title).toBe(seg.label.ru);
      expect(entry!.subtitle).toBe(seg.desc.ru);
      expect(entry!.icon).toBe(seg.icon);
      expect(entry!.action).toEqual({ kind: 'tab', tab: seg.tab });
    }

    const actions = byGroup(entries, 'actions');
    expect(actions.map((e) => e.id)).toEqual(QUICK_ACTIONS.map((a) => `quick:${a.id}`));
    for (const def of QUICK_ACTIONS) {
      const entry = actions.find((e) => e.id === `quick:${def.id}`);
      expect(entry, def.id).toBeDefined();
      expect(entry!.title).toBe(def.label.ru);
      expect(entry!.subtitle).toBe(def.hint.ru);
      expect(entry!.icon).toBe(def.icon);
      expect(entry!.action).toEqual({ kind: 'quick', quick: def.id });
    }
    // Группы идут в порядке PALETTE_GROUP_ORDER.
    const order = entries.map((e) => PALETTE_GROUP_ORDER.indexOf(e.group));
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it('с recent: недавние первыми, по одной записи на вкладку, до 5, заголовок через tabTitle', () => {
    const recent = [
      'home',
      'labs',
      'home',
      'training',
      'profile',
      'calendar',
      'notes',
      'journal',
      'неизвестно' as never,
    ];
    const entries = searchPalette('   ', 'ru', recent);
    expectUniqueIds(entries);
    const group = byGroup(entries, 'recent');
    expect(group.map((e) => e.action)).toEqual([
      { kind: 'tab', tab: 'home' },
      { kind: 'tab', tab: 'labs' },
      { kind: 'tab', tab: 'training' },
      { kind: 'tab', tab: 'profile' },
      { kind: 'tab', tab: 'calendar' },
    ]);
    expect(group[0].title).toBe(tabTitle('home', 'ru'));
    expect(group[1].title).toBe(tabTitle('labs', 'ru'));
    expect(group[1].icon).toBe('flask');
    // Недавние идут раньше экранов/действий.
    expect(entries[0].group).toBe('recent');
    expect(entries.filter((e) => e.group === 'recent').length).toBe(5);
  });

  it('EN-локаль: заголовки экранов, сегментов и действий — английские', () => {
    const entries = searchPalette('', 'en');
    expect(entries.find((e) => e.id === 'tab:home')?.title).toBe('Today');
    expect(entries.find((e) => e.id === 'health:labs')?.title).toBe('Labs');
    expect(entries.find((e) => e.id === 'quick:water')?.title).toBe('Water +250 ml');
    expect(entries.find((e) => e.id === 'quick:water')?.subtitle).toBe('Straight to the water log');
    expect(byGroup(entries, 'recent')).toHaveLength(0);
  });
});

describe('nav-palette — поиск по экранам и здоровью', () => {
  it('«анализ» находит сегмент labs (и только валидные tab-действия)', () => {
    const entries = searchPalette('анализ', 'ru', ['home']);
    expect(entries.some((e) => e.group === 'recent')).toBe(false);
    const screens = byGroup(entries, 'screens');
    const labs = screens.find((e) => e.id === 'health:labs');
    expect(labs).toBeDefined();
    expect(labs!.action).toEqual({ kind: 'tab', tab: 'labs' });
    expect(screens[0].id).toBe('health:labs');
  });

  it('«здоров» находит хаб health и все 4 сегмента', () => {
    const screens = byGroup(searchPalette('здоров', 'ru'), 'screens');
    const tabs = screens.map((e) => (e.action.kind === 'tab' ? e.action.tab : ''));
    expect(tabs).toContain('health');
    for (const seg of HEALTH_SEGMENTS) expect(tabs).toContain(seg.tab);
    expect(screens[0].action).toEqual({ kind: 'tab', tab: 'health' });
  });

  it('«календарь» и английский «store» находят вторичные экраны', () => {
    expect(byGroup(searchPalette('календарь', 'ru'), 'screens').some((e) => e.id === 'tab:calendar')).toBe(true);
    expect(byGroup(searchPalette('store', 'ru'), 'screens').some((e) => e.id === 'tab:marketplace')).toBe(true);
    expect(byGroup(searchPalette('notes', 'ru'), 'screens').some((e) => e.id === 'tab:notes')).toBe(true);
  });
});

describe('nav-palette — студии и калькуляторы', () => {
  it('«нагрузк» и «сила» находят студии; каждое действие валидно', () => {
    for (const query of ['нагрузк', 'сила']) {
      const entries = searchPalette(query, 'ru');
      const studios = byGroup(entries, 'studios');
      expect(studios.length, query).toBeGreaterThan(0);
      expect(studios.length, query).toBeLessThanOrEqual(6);
      for (const entry of studios) {
        expect(entry.id.startsWith('studio:')).toBe(true);
        expect(entry.title.trim().length).toBeGreaterThan(0);
        expect(entry.subtitle ?? '').toContain('·');
        const action = entry.action;
        if (action.kind === 'tab') {
          expect(action.tab).toBe('training');
          expect(action.subTab).toBeTruthy();
          const resolved = resolveStudioTarget(action.subTab!);
          expect(resolved, `${entry.id} → ${action.subTab}`).not.toBeNull();
          // id `studio:<studio>:<section>` совпадает с тем, куда ведёт алиас.
          const [, studioId, sectionId] = entry.id.split(':');
          expect(resolved!.studio).toBe(studioId);
          expect(resolved!.section).toBe(sectionId);
        } else {
          expect(action.kind).toBe('training-event');
          if (action.kind === 'training-event') expect(action.detail.length).toBeGreaterThan(0);
        }
      }
    }
    const load = byGroup(searchPalette('нагрузк', 'ru'), 'studios');
    expect(load.some((e) => e.id === 'studio:load:intelligence')).toBe(true);
  });

  it('«1пм» и «vbt» находят калькуляторы (calc_1rm / calc_vbt)', () => {
    const oneRm = byGroup(searchPalette('1пм', 'ru'), 'calculators');
    expect(oneRm.some((e) => e.id === 'calc:calc_1rm')).toBe(true);
    const vbt = byGroup(searchPalette('vbt', 'ru'), 'calculators');
    expect(vbt.some((e) => e.id === 'calc:calc_vbt')).toBe(true);
  });

  it('каждый калькулятор в палитре реально резолвится resolveStudioTarget', () => {
    const all = byGroup(searchPalette('студия', 'ru'), 'calculators');
    expect(all.length).toBeGreaterThanOrEqual(16);
    for (const entry of all) {
      expect(entry.id.startsWith('calc:')).toBe(true);
      const action: PaletteAction = entry.action;
      if (action.kind === 'tab') {
        expect(action.tab).toBe('training');
        expect(action.subTab).toBeTruthy();
        expect(resolveStudioTarget(action.subTab!), `${entry.id} → ${action.subTab}`).not.toBeNull();
      } else {
        expect(action.kind, entry.id).toBe('training-event');
      }
      expect(entry.title.trim().length).toBeGreaterThan(0);
      expect(entry.subtitle ?? '').toContain('·');
    }
    // Все 16 заявленных алиасов присутствуют и резолвятся.
    for (const alias of [
      'calc_1rm',
      'calc_vbt',
      'tonnage',
      'calc_plates',
      'strength_analysis',
      'quality_hub',
      'periodization_hub',
      'taper_planner',
      'split_gen',
      'exercise_lab',
      'tempo_hub',
      'joints_ortho',
      'metabolic_hub',
      'protein_kidney',
      'peri',
      'mix_hub',
    ]) {
      const entry = all.find((e) => e.id === `calc:${alias}`);
      expect(entry, alias).toBeDefined();
      expect(resolveStudioTarget(alias), alias).not.toBeNull();
      expect(entry!.action).toEqual({ kind: 'tab', tab: 'training', subTab: alias });
    }
    // EN-локаль переводит заголовки калькуляторов.
    const en = byGroup(searchPalette('calculator', 'en'), 'calculators');
    expect(en.some((e) => e.id === 'calc:calc_1rm' && e.title === '1RM calculator')).toBe(true);
  });

  it('уникальность id и порядок групп в смешанном запросе', () => {
    const entries = searchPalette('сила', 'ru', ['home', 'training']);
    expectUniqueIds(entries);
    const groups = entries.map((e) => e.group);
    const order = groups.map((g) => PALETTE_GROUP_ORDER.indexOf(g));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    // «сила» — и студия, и калькулятор; обе группы непустые.
    expect(byGroup(entries, 'studios').length).toBeGreaterThan(0);
    expect(byGroup(entries, 'calculators').some((e) => e.id === 'calc:strength_analysis')).toBe(true);
  });
});

describe('nav-palette — упражнения (реальный каталог v2)', () => {
  it('русские «жим» и «присед» находят упражнения каталога', () => {
    for (const query of ['жим', 'присед']) {
      const entries = searchPalette(query, 'ru');
      const exercises = byGroup(entries, 'exercises');
      expect(exercises.length, query).toBeGreaterThan(0);
      expect(exercises.length, query).toBeLessThanOrEqual(8);
      for (const entry of exercises) {
        expect(entry.id.startsWith('ex:')).toBe(true);
        expect(entry.title.trim().length).toBeGreaterThan(0);
        expect(entry.action.kind).toBe('exercise');
        if (entry.action.kind === 'exercise') {
          expect(entry.action.id.length).toBeGreaterThan(0);
        }
      }
    }
  });

  it('английские «bench press» находят упражнения; EN-локаль даёт английские названия', () => {
    const ru = byGroup(searchPalette('bench press', 'ru'), 'exercises');
    const en = byGroup(searchPalette('bench press', 'en'), 'exercises');
    expect(ru.length).toBeGreaterThan(0);
    expect(en.length).toBeGreaterThan(0);
    expect(en.some((e) => e.title.toLowerCase().includes('bench press'))).toBe(true);
    // EN-подзаголовок (мышцы и оборудование) — без кириллицы.
    for (const entry of en) expect(entry.subtitle ?? '').not.toMatch(/[А-Яа-яЁё]/);
    // Мышцы/оборудование в RU-локали переведены.
    expect(ru[0].subtitle ?? '').toMatch(/Грудь|Трицепс|Плечи|Штанга|Гантели|Пресс|Спина/);
  });

  it('несуществующий запрос не ломает палитру (группа exercises пуста)', () => {
    const entries = searchPalette('zzzz-no-such-token', 'ru');
    expect(byGroup(entries, 'exercises')).toHaveLength(0);
    expectUniqueIds(entries);
  });
});

describe('nav-palette — быстрые действия и нормализация', () => {
  it('«вода», «еда», «тренировка», «замер», «заметка», «событие» — соответствующие quick-действия', () => {
    const cases: [string, string][] = [
      ['вода', 'quick:water'],
      ['water', 'quick:water'],
      ['еда', 'quick:meal'],
      ['meal', 'quick:meal'],
      ['тренировка', 'quick:workout'],
      ['замер', 'quick:measure'],
      ['заметка', 'quick:note'],
      ['событие', 'quick:event'],
      ['календарь', 'quick:event'],
    ];
    for (const [query, id] of cases) {
      const actions = byGroup(searchPalette(query, 'ru'), 'actions');
      expect(
        actions.some((e) => e.id === id),
        `${query} → ${id}`,
      ).toBe(true);
    }
    // Точное слово в начале заголовка — первое в группе действий.
    expect(byGroup(searchPalette('вода', 'ru'), 'actions')[0].id).toBe('quick:water');
  });

  it('нормализация: регистр, лишние пробелы и ё→е дают одинаковый результат', () => {
    const spaced = searchPalette('   АНАЛИЗ   ', 'ru').map((e) => e.id);
    const plain = searchPalette('анализ', 'ru').map((e) => e.id);
    expect(spaced).toEqual(plain);
    expect(spaced.length).toBeGreaterThan(0);

    const withYo = searchPalette('объём', 'ru').map((e) => e.id);
    const withoutYo = searchPalette('объем', 'ru').map((e) => e.id);
    expect(withYo).toEqual(withoutYo);
    expect(withoutYo).toContain('studio:load:volume');
  });

  it('все токены обязательны (AND): «вода дневник» находит воду, «вода zzz» — нет', () => {
    const both = byGroup(searchPalette('вода дневник', 'ru'), 'actions');
    expect(both.some((e) => e.id === 'quick:water')).toBe(true);
    expect(searchPalette('вода zzz', 'ru')).toHaveLength(0);
  });

  it('EN-запрос находит разделы студий по labelEn/titleEn и не показывает русский desc', () => {
    const entries = byGroup(searchPalette('joints', 'en'), 'studios');
    const hit = entries.find((e) => e.id === 'studio:joints:joints');
    expect(hit).toBeDefined();
    expect(hit!.title).toBe('Joints & ortho');
    expect(hit!.subtitle || '').toContain('·');
    expect(/[А-Яа-яЁё]/.test(hit!.subtitle || '')).toBe(false);
    expect(hit!.action.kind).toBe('tab');
    if (hit!.action.kind === 'tab') {
      expect(hit!.action.tab).toBe('training');
      expect(resolveStudioTarget(hit!.action.subTab!)).not.toBeNull();
    }
    const loadEn = byGroup(searchPalette('load studio', 'en'), 'studios');
    expect(loadEn.length).toBeGreaterThan(0);
  });

  it('упражнения: legacyId (если задан) — валидный id каталога «Лаборатории упражнений»', () => {
    for (const query of ['присед', 'жим лёжа', 'deadlift']) {
      const exercises = byGroup(searchPalette(query, 'ru'), 'exercises');
      expect(exercises.length, query).toBeGreaterThan(0);
      for (const e of exercises) {
        expect(e.action.kind).toBe('exercise');
        if (e.action.kind !== 'exercise') continue;
        expect(e.action.id.length).toBeGreaterThan(0);
        if (e.action.legacyId) {
          expect(getLabExerciseById(e.action.legacyId), `${e.action.id} → ${e.action.legacyId}`).toBeTruthy();
        }
      }
    }
  });
});
