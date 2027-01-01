import { describe, it, expect } from 'vitest';
import {
  STUDIO_SECTION_COUNT,
  STUDIO_TOTAL_COUNT,
  allStudioLegacyTabs,
  firstSectionOf,
  isNewStudioTab,
  legacyFavoriteToStudioKey,
  parseStudioKey,
  resolveStudioHub,
  resolveStudioTarget,
  searchStudioIndex,
  sectionsOfStudio,
  studioById,
  studioCardsModel,
  studioKeyFor,
  studioSectionById,
  studioTabFor,
  studioZoneSummary,
  studioZoneTabs,
  type StudioId,
} from '../training-studios';

const NEW_STUDIOS: StudioId[] = ['load', 'exercise', 'joints', 'recovery', 'health'];

describe('training-studios — реестр 7 студий и 22 калькуляторов', () => {
  it('7 студий: 2 frozen + 5 новых в целевом порядке', () => {
    const cards = studioCardsModel();
    expect(cards.map((s) => s.id)).toEqual([
      'diagnostic',
      'biomechanics',
      'load',
      'exercise',
      'joints',
      'recovery',
      'health',
    ]);
    expect(cards.filter((s) => s.frozen).map((s) => s.id)).toEqual(['diagnostic', 'biomechanics']);
    expect(cards.filter((s) => !s.frozen).map((s) => s.id)).toEqual(NEW_STUDIOS);
    expect(STUDIO_TOTAL_COUNT).toBe(7);
    expect(studioZoneTabs()).toEqual([
      'diagnostic_studio',
      'biomechanics_lab',
      'load_studio',
      'exercise_studio',
      'joints_studio',
      'recovery_studio',
      'health_studio',
    ]);
  });

  it('суммарно 22 раздела: 5 + 2 + 3 + 4 + 8 «Здоровье»', () => {
    expect(STUDIO_SECTION_COUNT).toBe(22);
    expect(sectionsOfStudio('load').map((s) => s.id)).toEqual([
      'intelligence',
      'strength',
      'volume',
      'quality',
      'periodization',
    ]);
    expect(sectionsOfStudio('exercise').map((s) => s.id)).toEqual(['exercise', 'tempo']);
    expect(sectionsOfStudio('joints').map((s) => s.id)).toEqual(['joints', 'trigger_points', 'movement']);
    expect(sectionsOfStudio('recovery').map((s) => s.id)).toEqual(['metabolic', 'protein_kidney', 'peri', 'mix']);
    expect(sectionsOfStudio('health').map((s) => s.id)).toEqual([
      'pulse',
      'labs',
      'body',
      'supps',
      'prevention',
      'dynamics',
      'visit',
      'devices',
    ]);
    expect(studioZoneSummary()).toBe('7 студий · 22 калькуляторов');
  });

  it('у каждой студии есть tab/title/typeLine/tagline, у новых — непустые секции', () => {
    for (const s of studioCardsModel()) {
      expect(s.tab).toBeTruthy();
      expect(s.title).toBeTruthy();
      expect(s.typeLine).toBeTruthy();
      expect(s.tagline).toBeTruthy();
      if (s.frozen) {
        expect(s.sections).toEqual([]);
      } else {
        expect(s.sections.length).toBeGreaterThan(0);
        expect(firstSectionOf(s.id)).toBe(s.sections[0].id);
      }
    }
  });

  it('каждый раздел: непустые keywords/sports/badgeKeys/desc/icon', () => {
    for (const id of NEW_STUDIOS) {
      for (const sec of sectionsOfStudio(id)) {
        expect(sec.keywords.length).toBeGreaterThan(3);
        expect(sec.sports.length).toBeGreaterThan(0);
        expect(sec.badgeKeys.length).toBeGreaterThan(0);
        expect(sec.desc.length).toBeGreaterThan(10);
        expect(sec.icon).toBeTruthy();
        for (const sp of sec.sports) expect(['bb', 'pl', 'wl', 'arm', 'sm']).toContain(sp);
      }
    }
  });

  it('нет дублей владения: каждый алиас резолвится ровно в одну студию/раздел', () => {
    const seen = new Map<string, string>();
    for (const id of NEW_STUDIOS) {
      for (const sec of sectionsOfStudio(id)) {
        for (const alias of Object.keys(sec.legacyModes)) {
          expect(seen.has(alias), `alias ${alias} дублируется`).toBe(false);
          seen.set(alias, `${id}:${sec.id}`);
        }
      }
    }
    // frozen-алиасы не пересекаются с новыми
    for (const frozenId of ['diagnostic', 'biomechanics'] as StudioId[]) {
      for (const t of studioById(frozenId)!.legacyTabs) {
        expect(seen.has(t), `frozen alias ${t} попал в новый раздел`).toBe(false);
      }
    }
  });

  it('новые канонические вкладки:', () => {
    expect(isNewStudioTab('load_studio')).toBe(true);
    expect(isNewStudioTab('recovery_studio')).toBe(true);
    expect(isNewStudioTab('health_studio')).toBe(true);
    expect(isNewStudioTab('intelligence_hub')).toBe(false);
    for (const id of NEW_STUDIOS) {
      const studio = studioById(id)!;
      const target = resolveStudioTarget(String(studio.tab));
      expect(target).toMatchObject({ studio: id, tab: studio.tab });
      expect(target?.section).toBeUndefined();
      expect(studioTabFor(id)).toBe(studio.tab);
    }
  });
});

describe('training-studios — алиасы §4.2', () => {
  const cases: Array<[string, StudioId, string, Partial<{ mode: string; anchor: string; focus: string }>]> = [
    ['intelligence_hub', 'load', 'intelligence', {}],
    ['load_management', 'load', 'intelligence', { anchor: 'load' }],
    ['load_safety', 'load', 'intelligence', { anchor: 'load' }],
    ['rir_calibration', 'load', 'intelligence', { anchor: 'autoreg' }],
    ['pri_reppat', 'load', 'intelligence', { anchor: 'autoreg' }],
    ['tools_hub', 'load', 'intelligence', { anchor: 'autoreg' }],
    ['readiness_forecast', 'load', 'intelligence', { anchor: 'forecast' }],
    ['rir_forecast_hub', 'load', 'intelligence', { anchor: 'forecast' }],
    ['calc_fatigue', 'load', 'intelligence', { anchor: 'recovery' }],
    ['strength_analysis', 'load', 'strength', { mode: '1rm' }],
    ['calc_1rm', 'load', 'strength', { mode: '1rm' }],
    ['calc_vbt', 'load', 'strength', { mode: 'vbt' }],
    ['rel_strength', 'load', 'strength', { mode: 'relstrength' }],
    ['pl_norms', 'load', 'strength', { mode: 'norms' }],
    ['strength', 'load', 'strength', { mode: 'analytics' }],
    ['volume_hub', 'load', 'volume', { mode: 'volume' }],
    ['volume', 'load', 'volume', { mode: 'volume' }],
    ['calc_mrv', 'load', 'volume', { mode: 'volume' }],
    ['tonnage', 'load', 'volume', { mode: 'tonnage' }],
    ['calc_plates', 'load', 'volume', { mode: 'plates' }],
    ['quality_hub', 'load', 'quality', {}],
    ['calc_quality', 'load', 'quality', {}],
    ['quality_diagnostics', 'load', 'quality', {}],
    ['quality_joint_hub', 'load', 'quality', {}],
    ['periodization_taper_hub', 'load', 'periodization', { mode: 'designer' }],
    ['periodization_hub', 'load', 'periodization', { mode: 'designer' }],
    ['taper_planner', 'load', 'periodization', { mode: 'taper' }],
    ['calc_taper', 'load', 'periodization', { mode: 'taper' }],
    ['peaking', 'load', 'periodization', { mode: 'taper' }],
    ['split_gen', 'load', 'periodization', { mode: 'splits' }],
    ['exercise_lab', 'exercise', 'exercise', {}],
    ['tempo_hub', 'exercise', 'tempo', {}],
    ['tempo', 'exercise', 'tempo', {}],
    ['joints_ortho', 'joints', 'joints', {}],
    ['joint_health', 'joints', 'joints', {}],
    ['trigger_points', 'joints', 'trigger_points', {}],
    ['movement', 'joints', 'movement', {}],
    ['metabolic_hub', 'recovery', 'metabolic', {}],
    ['protein_kidney', 'recovery', 'protein_kidney', {}],
    ['proteinkidney', 'recovery', 'protein_kidney', {}],
    ['kidney', 'recovery', 'protein_kidney', {}],
    ['peri', 'recovery', 'peri', {}],
    ['peri_workout', 'recovery', 'peri', {}],
    ['preworkout', 'recovery', 'peri', { focus: 'pre' }],
    ['postworkout', 'recovery', 'peri', { focus: 'post' }],
    ['mix_hub', 'recovery', 'mix', { mode: 'training' }],
    ['training_mix_hub', 'recovery', 'mix', { mode: 'training' }],
    ['mix_presets', 'recovery', 'mix', { mode: 'health' }],
  ];

  for (const [alias, studio, section, extra] of cases) {
    it(`${alias} → ${studio}/${section}`, () => {
      const t = resolveStudioTarget(alias);
      expect(t).not.toBeNull();
      expect(t!.frozen).toBeUndefined();
      expect(t!.studio).toBe(studio);
      expect(t!.section).toBe(section);
      expect(t!.tab).toBe(`${studio}_studio`);
      expect(t!.initialMode).toBe(extra.mode);
      expect(t!.initialAnchor).toBe(extra.anchor);
      expect(t!.focus).toBe(extra.focus);
      const hub = resolveStudioHub(alias);
      expect(hub).toMatchObject({ studio, section });
      expect(studioSectionById(studio, section)).toBeDefined();
      expect(legacyFavoriteToStudioKey(alias)).toBe(`${studio}:${section}`);
    });
  }

  it('frozen-алиасы не попадают в новые разделы и сохраняют режим', () => {
    const expectFrozen: Array<[string, StudioId, string]> = [
      ['diagnostic_studio', 'diagnostic', 'overview'],
      ['diagnostics', 'diagnostic', 'movement'],
      ['diagnostics_hub', 'diagnostic', 'movement'],
      ['bb_diagnostics', 'diagnostic', 'bb'],
      ['bb_diagnostics_hub', 'diagnostic', 'bb'],
      ['wl_diagnostics', 'diagnostic', 'wl'],
      ['wl_diagnostics_hub', 'diagnostic', 'wl'],
      ['strongman_diagnostics', 'diagnostic', 'strongman'],
      ['strongman_diagnostics_hub', 'diagnostic', 'strongman'],
      ['arm_diagnostics', 'diagnostic', 'arm'],
      ['arm_diagnostics_hub', 'diagnostic', 'arm'],
      ['arm_lifting_diagnostics', 'diagnostic', 'armlift'],
      ['biomechanics_lab', 'biomechanics', 'sim'],
      ['biomechanics', 'biomechanics', 'sim'],
      ['video_lab', 'biomechanics', 'video'],
      ['video_lab_hub', 'biomechanics', 'video'],
    ];
    for (const [alias, studio, mode] of expectFrozen) {
      const t = resolveStudioTarget(alias);
      expect(t, alias).toMatchObject({ studio, frozen: true, frozenMode: mode });
      expect(t!.section).toBeUndefined();
      expect(resolveStudioHub(alias)).toBeNull();
    }
  });

  it('allStudioLegacyTabs покрывает все алиасы и 6 вкладок без дублей', () => {
    const all = allStudioLegacyTabs();
    expect(new Set(all).size).toBe(all.length);
    for (const [alias] of cases) expect(all).toContain(alias);
    for (const tab of studioZoneTabs()) expect(all).toContain(tab);
    for (const t of [
      'bb_diagnostics_hub',
      'arm_lifting_diagnostics',
      'strongman_diagnostics',
      'diagnostic_studio',
      'video_lab_hub',
      'biomechanics_lab',
    ]) {
      expect(all).toContain(t);
    }
  });

  it('неизвестный/пустой id — null', () => {
    expect(resolveStudioTarget('')).toBeNull();
    expect(resolveStudioTarget('nope_unknown')).toBeNull();
    expect(resolveStudioHub('load_studio')).toBeNull();
    expect(resolveStudioHub('diagnostic_studio')).toBeNull();
  });

  it('ключи v2 сериализуются/парсятся', () => {
    expect(studioKeyFor('load', 'strength')).toBe('load:strength');
    expect(parseStudioKey('load:strength')).toEqual({ studio: 'load', section: 'strength' });
    expect(parseStudioKey('recovery')).toEqual({ studio: 'recovery' });
    expect(parseStudioKey('diagnostic:any')).toEqual({ studio: 'diagnostic' });
    expect(parseStudioKey('load:nope')).toBeNull();
    expect(parseStudioKey('nope')).toBeNull();
    expect(legacyFavoriteToStudioKey('unknown_tab')).toBeNull();
  });
});

describe('training-studios — поиск', () => {
  it('находит разделы по ключевым словам (включая нутритивные)', () => {
    const expectations: Array<[string, StudioId, string]> = [
      ['1RM', 'load', 'strength'],
      ['DOTS', 'load', 'strength'],
      ['tonnage', 'load', 'volume'],
      ['тоннаж', 'load', 'volume'],
      ['блины', 'load', 'volume'],
      ['TUT', 'exercise', 'tempo'],
      ['JSI', 'joints', 'joints'],
      ['триггерные точки', 'joints', 'trigger_points'],
      ['myofascial', 'joints', 'trigger_points'],
      ['где болит', 'joints', 'trigger_points'],
      ['анализ движения', 'joints', 'movement'],
      ['походка', 'joints', 'movement'],
      ['КБЖУ', 'recovery', 'metabolic'],
      ['белок', 'recovery', 'protein_kidney'],
      ['почки', 'recovery', 'protein_kidney'],
      ['СКФ', 'recovery', 'protein_kidney'],
      ['до тренировки', 'recovery', 'peri'],
      ['после тренировки', 'recovery', 'peri'],
      ['миксы', 'recovery', 'mix'],
      ['симметрия', 'load', 'strength'],
    ];
    for (const [q, studio, section] of expectations) {
      const hits = searchStudioIndex(q);
      expect(hits.length, q).toBeGreaterThan(0);
      expect(
        hits.some((h) => h.studio === studio && h.section === section),
        `${q} → ${studio}/${section}`,
      ).toBe(true);
    }
    expect(searchStudioIndex('')).toEqual([]);
    expect(searchStudioIndex('   ')).toEqual([]);
  });

  it('фильтр по спорту сужает выдачу и не теряет разделы', () => {
    const all = searchStudioIndex('объём');
    expect(all.length).toBeGreaterThan(0);
    const pl = searchStudioIndex('объём', 'pl');
    expect(pl.length).toBe(all.length);
    const none = searchStudioIndex('объём', 'arm');
    expect(none.length).toBeGreaterThan(0);
    expect(searchStudioIndex('нет-такого-слова-xyz')).toEqual([]);
  });
});
