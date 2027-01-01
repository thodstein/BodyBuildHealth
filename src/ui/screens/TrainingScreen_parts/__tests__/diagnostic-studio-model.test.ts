import { describe, expect, it } from 'vitest';
import {
  DIAG_DIRECTIONS,
  DIAG_DIRECTIONS_BY_ID,
  DIAG_STAGES,
  DIAG_STUDIO_LAST_KEY,
  DIAG_STUDIO_TABS,
  isDiagStudioTab,
  readLastStudioMode,
  saveLastStudioMode,
  stageTabFor,
  stageTabLabelFor,
  studioModeFromLegacyTab,
  studioTabLabel,
} from '../diagnostic-studio-model';

const fakeStorage = () => {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => (map.has(k) ? (map.get(k) as string) : null),
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
  };
};

describe('diagnostic-studio-model: маршрут и направления', () => {
  it('ровно 6 направлений и 6 этапов, без дублей id', () => {
    expect(DIAG_DIRECTIONS).toHaveLength(6);
    expect(DIAG_STAGES).toHaveLength(6);
    expect(new Set(DIAG_DIRECTIONS.map((d) => d.id)).size).toBe(6);
    expect(new Set(DIAG_STAGES.map((s) => s.id)).size).toBe(6);
    expect(DIAG_STUDIO_TABS.map((t) => t.id)).toEqual([
      'overview',
      'cases',
      'bb',
      'movement',
      'wl',
      'strongman',
      'arm',
      'armlift',
    ]);
  });

  it('у каждого направления заполнены все 6 этапов и валидные ссылки на внутренние вкладки', () => {
    for (const dir of DIAG_DIRECTIONS) {
      expect(dir.tabs.length, `${dir.id}: tabs`).toBeGreaterThan(0);
      expect(new Set(dir.tabs.map((t) => t.id)).size, `${dir.id}: duplicate tabs`).toBe(dir.tabs.length);
      const tabIds = new Set(dir.tabs.map((t) => t.id));
      for (const stage of DIAG_STAGES) {
        expect(dir.notes[stage.id]?.trim().length, `${dir.id}.${stage.id}: note`).toBeGreaterThan(8);
        const target = dir.stageTab[stage.id];
        if (target) expect(tabIds.has(target), `${dir.id}.${stage.id}: ${target}`).toBe(true);
      }
    }
    expect(DIAG_DIRECTIONS_BY_ID.bb.tabs).toHaveLength(6);
    expect(DIAG_DIRECTIONS_BY_ID.movement.stageTab).toEqual({});
  });

  it('этап маршрута ведёт в реальную вкладку хаба и даёт её русскую подпись', () => {
    expect(stageTabFor('bb', 'exercise')).toBe('exercise');
    expect(stageTabLabelFor('bb', 'exercise')).toBe('Разбор');
    expect(stageTabFor('wl', 'correct')).toBe('correction');
    expect(stageTabFor('wl', 'retest')).toBe('vbt');
    expect(stageTabFor('armlift', 'correct')).toBe('corr');
    expect(stageTabFor('movement', 'cause')).toBeUndefined();
    expect(stageTabLabelFor('movement', 'cause')).toBeUndefined();
    expect(stageTabFor('bb', null)).toBeUndefined();
  });

  it('старые вкладки-хабы маппятся в направления студии (обратная совместимость)', () => {
    expect(studioModeFromLegacyTab('bb_diagnostics')).toBe('bb');
    expect(studioModeFromLegacyTab('bb_diagnostics_hub')).toBe('bb');
    expect(studioModeFromLegacyTab('diagnostics_hub')).toBe('movement');
    expect(studioModeFromLegacyTab('diagnostics')).toBe('movement');
    expect(studioModeFromLegacyTab('wl_diagnostics_hub')).toBe('wl');
    expect(studioModeFromLegacyTab('strongman_diagnostics_hub')).toBe('strongman');
    expect(studioModeFromLegacyTab('arm_diagnostics')).toBe('arm');
    expect(studioModeFromLegacyTab('arm_diagnostics_hub')).toBe('arm');
    expect(studioModeFromLegacyTab('arm_lifting_diagnostics')).toBe('armlift');
    expect(studioModeFromLegacyTab('diagnostic_studio')).toBeNull();
    expect(studioModeFromLegacyTab('biomechanics_lab')).toBeNull();
    expect(studioModeFromLegacyTab(null)).toBeNull();
  });

  it('последний раздел читается/пишется безопасно; мусор игнорируется', () => {
    const s = fakeStorage();
    expect(readLastStudioMode(s)).toBeNull();
    saveLastStudioMode('bb', s);
    expect(s.getItem(DIAG_STUDIO_LAST_KEY)).toBe('bb');
    expect(readLastStudioMode(s)).toBe('bb');
    // невалидное значение не пишется и не затирает валидное прошлое
    saveLastStudioMode('nope' as never, s);
    expect(s.getItem(DIAG_STUDIO_LAST_KEY)).toBe('bb');
    s.setItem(DIAG_STUDIO_LAST_KEY, 'not-a-tab');
    expect(readLastStudioMode(s)).toBeNull();
    expect(isDiagStudioTab('overview')).toBe(true);
    expect(isDiagStudioTab('armlift')).toBe(true);
    expect(isDiagStudioTab('nope')).toBe(false);
    expect(studioTabLabel('wl')).toBe('ТА');
    expect(studioTabLabel('overview')).toBe('Маршрут');
    expect(studioTabLabel('nope' as never)).toBe('Маршрут');
  });

  it('иконки этапов, вкладок и направлений — имена Icon v2 без эмодзи', () => {
    expect(DIAG_STAGES.map((s) => s.iconName)).toEqual(['search', 'flask', 'target', 'dumbbell', 'camera', 'refresh']);
    expect(DIAG_STUDIO_TABS.map((t) => t.iconName)).toEqual([
      'home',
      'file',
      'dumbbell',
      'activity',
      'kettlebell',
      'zap',
      'target',
      'award',
    ]);
    expect(DIAG_DIRECTIONS.map((d) => d.iconName)).toEqual([
      'dumbbell',
      'activity',
      'kettlebell',
      'zap',
      'target',
      'award',
    ]);
    // emoji-поля icon в модели больше нет; сериализованные данные без эмодзи
    for (const stage of DIAG_STAGES) expect('icon' in stage).toBe(false);
    for (const tab of DIAG_STUDIO_TABS) expect('icon' in tab).toBe(false);
    for (const dir of DIAG_DIRECTIONS) expect('icon' in dir).toBe(false);
    expect(JSON.stringify({ DIAG_STAGES, DIAG_STUDIO_TABS, DIAG_DIRECTIONS })).not.toMatch(
      /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u,
    );
  });

  it('сбой чтения/записи хранилища (приватный режим/квота) не ломает студию', () => {
    const throwingRead = {
      getItem: () => {
        throw new Error('storage denied');
      },
    };
    expect(readLastStudioMode(throwingRead)).toBeNull();
    const throwingWrite = {
      setItem: () => {
        throw new Error('quota exceeded');
      },
    };
    expect(() => saveLastStudioMode('bb', throwingWrite)).not.toThrow();
  });
});
