/**
 * arm-backup-merge.test.ts — P2-1: локальное entity-level слияние ARM-бэкапа
 * (файл с другого устройства) с текущим Storage через mergeArmSyncState.
 * Проверяет: dry-run без изменений, health-consent гейт, LWW по времени,
 * нормализацию date-only → 00:00:00Z, запись/сортировку/капы, идемпотентность,
 * откат при ошибке Storage, сводку RU/EN, устойчивость к битым entries.
 */
import { describe, expect, it } from 'vitest';
import {
  ARM_BACKUP_LAST_PLAN_KEY,
  ARM_BACKUP_MERGE_HEALTH_KINDS,
  ARM_BACKUP_MERGE_LOCAL_KEYS,
  ARM_BACKUP_PLAN_BUILT_KEY,
  ARM_BACKUP_PLAN_KEY,
  extractArmSyncStateFromEntries,
  mergeArmBackupEntities,
  normalizeArmEntityTimestamp,
  summarizeArmBackupEntityMerge,
} from '../arm-backup-merge.engine';
import { ARM_ANNOTATIONS_KEY } from '../arm-annotations.engine';
import { ARM_CHECKIN_KEY } from '../arm-weekly-checkin.engine';
import { ARM_PAIN_DECISION_KEY } from '../arm-pain-feedback.engine';
import { ARM_FORCE_PROFILE_KEY } from '../arm-force-profile.engine';
import { ARM_VARIANTS_LEGACY_KEY, ARM_VARIANTS_V2_KEY } from '../arm-variants';

class MemoryStorage implements Storage {
  private map = new Map<string, string>();
  failOnKey: string | null = null;
  failOnKeyCalls = 0;
  /** Сколько раз выбросить ошибку на failOnKey (null — всегда). */
  failBudget: number | null = null;

  get length(): number {
    return this.map.size;
  }
  clear(): void {
    this.map.clear();
  }
  getItem(key: string): string | null {
    return this.map.has(key) ? this.map.get(key)! : null;
  }
  key(index: number): string | null {
    return Array.from(this.map.keys())[index] ?? null;
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
  setItem(key: string, value: string): void {
    if (this.failOnKey === key && (this.failBudget === null || this.failBudget > 0)) {
      this.failOnKeyCalls++;
      if (this.failBudget !== null) this.failBudget--;
      throw new Error(`quota exceeded for ${key}`);
    }
    this.map.set(key, String(value));
  }
  dump(): Record<string, string> {
    return Object.fromEntries(Array.from(this.map.entries()).sort(([a], [b]) => (a < b ? -1 : 1)));
  }
}

function backup(entries: Record<string, unknown>, exportedAt?: string): string {
  const rawEntries: Record<string, string> = {};
  for (const [k, v] of Object.entries(entries)) {
    rawEntries[k] = typeof v === 'string' ? v : JSON.stringify(v);
  }
  return JSON.stringify({
    format: 'arm-backup',
    version: 1,
    ...(exportedAt ? { exportedAt } : {}),
    entries: rawEntries,
  });
}

const samplePlan = (tag: string) => ({
  pattern: 'full',
  weeks: [{ week: 1, sessions: [] }],
  rationale: [tag],
  rotationMuscleVolume: {},
});

const sampleAnnotation = (id: string, createdAt: string, text = 'note') => ({
  id,
  week: 1,
  sessionIndex: 0,
  exerciseName: 'Hook',
  kind: 'note',
  text,
  createdAt,
});

const sampleCheckin = (id: string, dateIso: string, energy010: number, week = 1) => ({
  id,
  week,
  dateIso,
  energy010,
});

const sampleDecision = (id: string, dateIso: string, action = 'reduce_volume', week = 1) => ({
  id,
  week,
  dateIso,
  action,
  painAvgLast2: 5,
  redFlags: [],
});

const sampleVariant = (id: string, savedAtIso: string, name = 'Var') => ({
  id,
  name,
  sets: 12,
  week: 1,
  savedAtIso,
  plan: samplePlan(name),
});

const sampleForce = (id: string, dateIso: string, valueKg = 30) => ({
  id,
  dateIso,
  protocol: 'iso_3x3',
  grip: 'pron',
  side: 'right',
  valueKg,
});

describe('normalizeArmEntityTimestamp', () => {
  it('date-only → полночь UTC; полный ISO с зоной сохраняется; мусор → null', () => {
    expect(normalizeArmEntityTimestamp('2026-12-20')).toBe('2026-12-20T00:00:00Z');
    expect(normalizeArmEntityTimestamp('2026-12-20T15:30:00Z')).toBe('2026-12-20T15:30:00Z');
    expect(normalizeArmEntityTimestamp('2026-12-20T15:30:00.123+10:00')).toBe('2026-12-20T15:30:00.123+10:00');
    expect(normalizeArmEntityTimestamp('2026-02-30')).toBeNull();
    expect(normalizeArmEntityTimestamp('2026-13-01')).toBeNull();
    expect(normalizeArmEntityTimestamp('20.12.2026')).toBeNull();
    expect(normalizeArmEntityTimestamp('2026-12-20T25:00:00Z')).toBeNull();
    expect(normalizeArmEntityTimestamp('')).toBeNull();
    expect(normalizeArmEntityTimestamp(null)).toBeNull();
    expect(normalizeArmEntityTimestamp('   ')).toBeNull();
  });
});

describe('extractArmSyncStateFromEntries', () => {
  it('раскладывает все 6 видов и нормализует время (date-only → 00:00:00Z)', () => {
    const st = extractArmSyncStateFromEntries({
      [ARM_BACKUP_PLAN_KEY]: JSON.stringify({ ...samplePlan('p'), planSnapshotId: 'snap-1' }),
      [ARM_BACKUP_PLAN_BUILT_KEY]: '2026-12-22',
      [ARM_VARIANTS_V2_KEY]: JSON.stringify([sampleVariant('v1', '2026-12-20')]),
      [ARM_ANNOTATIONS_KEY]: JSON.stringify([sampleAnnotation('a1', '2026-12-21T10:00:00Z')]),
      [ARM_CHECKIN_KEY]: JSON.stringify([sampleCheckin('c1', '2026-12-19', 7)]),
      [ARM_PAIN_DECISION_KEY]: JSON.stringify([sampleDecision('d1', '2026-12-19')]),
      [ARM_FORCE_PROFILE_KEY]: JSON.stringify([sampleForce('f1', '2026-12-18')]),
    });
    expect(st.plan).toHaveLength(1);
    expect(st.plan[0].id).toBe('snap-1');
    expect(st.plan[0].updatedAtIso).toBe('2026-12-22T00:00:00Z');
    expect(st.variant[0].id).toBe('v1');
    expect(st.variant[0].updatedAtIso).toBe('2026-12-20T00:00:00Z');
    expect(st.annotation[0].updatedAtIso).toBe('2026-12-21T10:00:00Z');
    expect(st.checkin[0].updatedAtIso).toBe('2026-12-19T00:00:00Z');
    expect(st.pain_decision[0].updatedAtIso).toBe('2026-12-19T00:00:00Z');
    expect(st.force_profile[0].updatedAtIso).toBe('2026-12-18T00:00:00Z');
  });

  it('fallbackIso используется только при отсутствии собственного времени', () => {
    const st = extractArmSyncStateFromEntries(
      {
        [ARM_ANNOTATIONS_KEY]: JSON.stringify([{ ...sampleAnnotation('a1', ''), createdAt: '' }]),
      },
      { fallbackIso: '2026-12-25T12:00:00Z' },
    );
    expect(st.annotation[0].updatedAtIso).toBe('2026-12-25T12:00:00Z');
    const noFallback = extractArmSyncStateFromEntries({
      [ARM_ANNOTATIONS_KEY]: JSON.stringify([{ ...sampleAnnotation('a2', ''), createdAt: '' }]),
    });
    expect(noFallback.annotation[0].updatedAtIso).toBe('');
  });

  it('битый JSON, неверные структуры и записи без id пропускаются с предупреждениями', () => {
    const warnings: string[] = [];
    const st = extractArmSyncStateFromEntries(
      {
        [ARM_BACKUP_PLAN_KEY]: '{не-json',
        [ARM_VARIANTS_V2_KEY]: JSON.stringify([{ name: 'no id' }, sampleVariant('ok', '2026-12-20')]),
        [ARM_ANNOTATIONS_KEY]: JSON.stringify([{ week: 1 }, sampleAnnotation('a-ok', '2026-12-20T00:00:00Z')]),
        [ARM_CHECKIN_KEY]: JSON.stringify([{ id: 'bad', week: 1 }, sampleCheckin('c-ok', '2026-12-20', 5)]),
        [ARM_PAIN_DECISION_KEY]: JSON.stringify([{ ...sampleDecision('d-bad', '2026-12-20'), action: 'nope' }]),
        [ARM_FORCE_PROFILE_KEY]: JSON.stringify([{ id: 'f-bad', dateIso: '2026-12-20', protocol: 'nope' }]),
      },
      { warnings },
    );
    expect(st.plan).toHaveLength(0);
    expect(st.variant.map((x) => x.id)).toEqual(['ok']);
    expect(st.annotation.map((x) => x.id)).toEqual(['a-ok']);
    expect(st.checkin.map((x) => x.id)).toEqual(['c-ok']);
    expect(st.pain_decision).toHaveLength(0);
    expect(st.force_profile).toHaveLength(0);
    expect(warnings.length).toBeGreaterThanOrEqual(5);
    expect(warnings.join(' ')).toMatch(/некорректный JSON/);
  });
});

describe('mergeArmBackupEntities: dry-run и health-consent', () => {
  it('по умолчанию предпросмотр: Storage не меняется, changed-виды видны', () => {
    const store = new MemoryStorage();
    const oldCheckin = sampleCheckin('c1', '2026-12-18', 4);
    store.setItem(ARM_CHECKIN_KEY, JSON.stringify([oldCheckin]));
    const before = store.dump();
    const raw = backup({ [ARM_CHECKIN_KEY]: [sampleCheckin('c1', '2026-12-20', 8)] }, '2026-12-21T00:00:00Z');
    const res = mergeArmBackupEntities(raw, { store, healthConsent: true });
    expect(res.ok).toBe(true);
    expect(res.applied).toBe(false);
    expect(store.dump()).toEqual(before);
    const checkinKind = res.kinds.find((k) => k.kind === 'checkin');
    expect(checkinKind).toMatchObject({ localCount: 1, remoteCount: 1, mergedCount: 1, changed: true });
    expect(res.keys).toContain(ARM_CHECKIN_KEY);
    expect(res.conflicts.some((c) => c.kind === 'checkin' && c.id === 'c1')).toBe(true);
    expect(summarizeArmBackupEntityMerge(res, 'ru')).toMatch(/предпросмотр/);
  });

  it('без согласия health-виды (включая заметки) не сливаются; non-health (план/варианты) применяются', () => {
    const store = new MemoryStorage();
    store.setItem(ARM_CHECKIN_KEY, JSON.stringify([sampleCheckin('c1', '2026-12-18', 4)]));
    store.setItem(ARM_PAIN_DECISION_KEY, JSON.stringify([sampleDecision('d1', '2026-12-18')]));
    store.setItem(ARM_FORCE_PROFILE_KEY, JSON.stringify([sampleForce('f1', '2026-12-18', 25)]));
    store.setItem(ARM_ANNOTATIONS_KEY, JSON.stringify([sampleAnnotation('a1', '2026-12-18T00:00:00Z', 'old')]));
    store.setItem(ARM_BACKUP_PLAN_KEY, JSON.stringify(samplePlan('local-plan')));
    store.setItem(ARM_BACKUP_PLAN_BUILT_KEY, '2026-12-18');
    const raw = backup(
      {
        [ARM_BACKUP_PLAN_KEY]: { ...samplePlan('remote-plan'), planSnapshotId: 'snap-r' },
        [ARM_BACKUP_PLAN_BUILT_KEY]: '2026-12-22',
        [ARM_CHECKIN_KEY]: [sampleCheckin('c1', '2026-12-20', 9), sampleCheckin('c2', '2026-12-21', 7, 2)],
        [ARM_PAIN_DECISION_KEY]: [sampleDecision('d2', '2026-12-20', 'reduce_volume', 2)],
        [ARM_FORCE_PROFILE_KEY]: [sampleForce('f2', '2026-12-20', 40)],
        [ARM_ANNOTATIONS_KEY]: [
          sampleAnnotation('a1', '2026-12-20T00:00:00Z', 'new'),
          sampleAnnotation('a2', '2026-12-20T00:00:00Z', 'added'),
        ],
      },
      '2026-12-22T00:00:00Z',
    );
    const res = mergeArmBackupEntities(raw, { store, healthConsent: false, apply: true });
    expect(res.ok).toBe(true);
    expect(res.applied).toBe(true);
    expect(res.healthSkipped).toBe(true);
    expect(res.warnings.some((w) => /Health-виды .* не сливались/.test(w))).toBe(true);
    // health-ключи не изменились (включая заметки — они в ARM_HEALTH_STORAGE_KEYS)
    expect(JSON.parse(store.getItem(ARM_CHECKIN_KEY)!)).toEqual([sampleCheckin('c1', '2026-12-18', 4)]);
    expect(JSON.parse(store.getItem(ARM_PAIN_DECISION_KEY)!)).toEqual([sampleDecision('d1', '2026-12-18')]);
    expect(JSON.parse(store.getItem(ARM_FORCE_PROFILE_KEY)!)).toEqual([sampleForce('f1', '2026-12-18', 25)]);
    expect(JSON.parse(store.getItem(ARM_ANNOTATIONS_KEY)!)).toEqual([
      sampleAnnotation('a1', '2026-12-18T00:00:00Z', 'old'),
    ]);
    for (const kind of ['annotation', 'checkin', 'pain_decision', 'force_profile'] as const) {
      expect(res.kinds.find((k) => k.kind === kind)?.changed).toBe(false);
    }
    expect(ARM_BACKUP_MERGE_HEALTH_KINDS).toEqual(['annotation', 'checkin', 'pain_decision', 'force_profile']);
    // non-health виды применились: план (оба ключа + built_at), заметки/health не пишутся
    expect(JSON.parse(store.getItem(ARM_BACKUP_PLAN_KEY)!).planSnapshotId).toBe('snap-r');
    expect(JSON.parse(store.getItem(ARM_BACKUP_LAST_PLAN_KEY)!).planSnapshotId).toBe('snap-r');
    expect(store.getItem(ARM_BACKUP_PLAN_BUILT_KEY)).toBe('2026-12-22');
    expect(res.keys).toEqual([ARM_BACKUP_PLAN_KEY, ARM_BACKUP_LAST_PLAN_KEY, ARM_BACKUP_PLAN_BUILT_KEY]);
  });

  it('с согласием health-виды сливаются, заметки тоже', () => {
    const store = new MemoryStorage();
    store.setItem(ARM_ANNOTATIONS_KEY, JSON.stringify([sampleAnnotation('a1', '2026-12-18T00:00:00Z', 'old')]));
    const raw = backup(
      {
        [ARM_ANNOTATIONS_KEY]: [
          sampleAnnotation('a1', '2026-12-20T00:00:00Z', 'new'),
          sampleAnnotation('a2', '2026-12-20T00:00:00Z', 'added'),
        ],
      },
      '2026-12-22T00:00:00Z',
    );
    const res = mergeArmBackupEntities(raw, { store, healthConsent: true, apply: true });
    expect(res.ok).toBe(true);
    expect(res.healthSkipped).toBe(false);
    const ann = JSON.parse(store.getItem(ARM_ANNOTATIONS_KEY)!);
    expect(ann.map((a: { id: string }) => a.id).sort()).toEqual(['a1', 'a2']);
    expect(ann.find((a: { id: string }) => a.id === 'a1').text).toBe('new');
    expect(res.kinds.find((k) => k.kind === 'annotation')).toMatchObject({ mergedCount: 2, changed: true });
    expect(res.keys).toEqual([ARM_ANNOTATIONS_KEY]);
  });
});

describe('mergeArmBackupEntities: LWW, запись и сортировка', () => {
  it('с согласием: побеждает более новая запись, новая добавляется, порядок newest-first, кап 26', () => {
    const store = new MemoryStorage();
    store.setItem(ARM_CHECKIN_KEY, JSON.stringify([sampleCheckin('c1', '2026-12-18', 4)]));
    // c1 — та же неделя 1 (перезапись), c2 — неделя 2 (новая запись)
    const remoteCheckins = [sampleCheckin('c1', '2026-12-20', 8), sampleCheckin('c2', '2026-12-21', 7, 2)];
    const raw = backup({ [ARM_CHECKIN_KEY]: remoteCheckins }, '2026-12-22T00:00:00Z');
    const res = mergeArmBackupEntities(raw, { store, healthConsent: true, apply: true });
    expect(res.ok).toBe(true);
    expect(res.applied).toBe(true);
    const saved = JSON.parse(store.getItem(ARM_CHECKIN_KEY)!);
    expect(saved.map((c: { id: string }) => c.id)).toEqual(['c2', 'c1']);
    expect(saved.find((c: { id: string }) => c.id === 'c1').energy010).toBe(8);
    expect(res.stats.remoteWins).toBe(1);
    expect(res.stats.remoteOnly).toBe(1);

    // идемпотентность: повторный dry-run того же бэкапа не находит изменений
    const again = mergeArmBackupEntities(raw, { store, healthConsent: true });
    expect(again.ok).toBe(true);
    expect(again.keys).toEqual([]);
    expect(again.kinds.every((k) => !k.changed)).toBe(true);
  });

  it('локальная запись новее — remote не перезаписывает (localWins)', () => {
    const store = new MemoryStorage();
    store.setItem(ARM_ANNOTATIONS_KEY, JSON.stringify([sampleAnnotation('a1', '2026-12-24T10:00:00Z', 'local-new')]));
    const raw = backup(
      { [ARM_ANNOTATIONS_KEY]: [sampleAnnotation('a1', '2026-12-20T10:00:00Z', 'remote-old')] },
      '2026-12-25T00:00:00Z',
    );
    const res = mergeArmBackupEntities(raw, {
      store,
      apply: true,
      localDeviceId: 'dev-local',
      healthConsent: true,
    });
    expect(res.ok).toBe(true);
    expect(res.stats.localWins).toBe(1);
    const ann = JSON.parse(store.getItem(ARM_ANNOTATIONS_KEY)!);
    expect(ann[0].text).toBe('local-new');
    expect(res.keys).toEqual([]);
    expect(res.conflicts[0]).toMatchObject({ id: 'a1', resolution: 'local' });
  });

  it('предпросмотр не пишет даже при changed, apply пишет', () => {
    const store = new MemoryStorage();
    store.setItem(ARM_ANNOTATIONS_KEY, JSON.stringify([sampleAnnotation('a1', '2026-12-18T00:00:00Z', 'old')]));
    const raw = backup({ [ARM_ANNOTATIONS_KEY]: [sampleAnnotation('a1', '2026-12-20T00:00:00Z', 'new')] });
    const dry = mergeArmBackupEntities(raw, { store, healthConsent: true });
    expect(dry.applied).toBe(false);
    expect(dry.keys).toEqual([ARM_ANNOTATIONS_KEY]);
    expect(JSON.parse(store.getItem(ARM_ANNOTATIONS_KEY)!)[0].text).toBe('old');
    const wet = mergeArmBackupEntities(raw, { store, apply: true, healthConsent: true });
    expect(wet.applied).toBe(true);
    expect(JSON.parse(store.getItem(ARM_ANNOTATIONS_KEY)!)[0].text).toBe('new');
  });

  it('боль: дата без часов нормализуется в полночь UTC; при равном времени — детерминированный tie-break', () => {
    // Без deviceId у обеих сторон побеждает лексикографически больший payload — независимо от того,
    // какая сторона названа локальной (порядок аргументов не влияет на итоговое решение).
    const mk = (localAction: 'reduce_volume' | 'swap_exercise', remoteAction: 'reduce_volume' | 'swap_exercise') => {
      const store = new MemoryStorage();
      store.setItem(ARM_PAIN_DECISION_KEY, JSON.stringify([sampleDecision('d1', '2026-12-20', localAction)]));
      const raw = backup(
        { [ARM_PAIN_DECISION_KEY]: [sampleDecision('d1', '2026-12-20', remoteAction)] },
        '2026-12-22T00:00:00Z',
      );
      return mergeArmBackupEntities(raw, { store, healthConsent: true });
    };
    const r1 = mk('reduce_volume', 'swap_exercise');
    const r2 = mk('swap_exercise', 'reduce_volume');
    expect(r1.ok).toBe(true);
    expect(r2.ok).toBe(true);
    expect(r1.stats.tiesBroken).toBe(1);
    expect(r1.stats.localWins + r1.stats.remoteWins).toBe(1);
    expect(r2.stats.tiesBroken).toBe(1);
    const winnerR1 = r1.conflicts[0].resolution === 'local' ? 'reduce_volume' : 'swap_exercise';
    const winnerR2 = r2.conflicts[0].resolution === 'local' ? 'swap_exercise' : 'reduce_volume';
    expect(winnerR1).toBe(winnerR2);
    // без deviceId у обеих сторон (localDeviceId не передан) решение симметрично
    const s1 = new MemoryStorage();
    s1.setItem(ARM_PAIN_DECISION_KEY, JSON.stringify([sampleDecision('d1', '2026-12-20', 'reduce_volume')]));
    const a = mergeArmBackupEntities(
      backup({ [ARM_PAIN_DECISION_KEY]: [sampleDecision('d1', '2026-12-20', 'swap_exercise')] }),
      { store: s1, healthConsent: true },
    );
    const s2 = new MemoryStorage();
    s2.setItem(ARM_PAIN_DECISION_KEY, JSON.stringify([sampleDecision('d1', '2026-12-20', 'swap_exercise')]));
    const b = mergeArmBackupEntities(
      backup({ [ARM_PAIN_DECISION_KEY]: [sampleDecision('d1', '2026-12-20', 'reduce_volume')] }),
      { store: s2, healthConsent: true },
    );
    const winnerA = a.conflicts[0].resolution === 'local' ? 'reduce_volume' : 'swap_exercise';
    const winnerB = b.conflicts[0].resolution === 'local' ? 'swap_exercise' : 'reduce_volume';
    expect(winnerA).toBe(winnerB);
    expect(a.stats.tiesBroken).toBe(1);
    expect(b.stats.tiesBroken).toBe(1);
  });

  it('план: более новый built_at из бэкапа побеждает и обновляет he_arm_plan_built_at', () => {
    const store = new MemoryStorage();
    store.setItem(ARM_BACKUP_PLAN_KEY, JSON.stringify(samplePlan('local')));
    store.setItem(ARM_BACKUP_PLAN_BUILT_KEY, '2026-12-20');
    const raw = backup(
      {
        [ARM_BACKUP_PLAN_KEY]: { ...samplePlan('remote-new'), planSnapshotId: 'snap-remote' },
        [ARM_BACKUP_PLAN_BUILT_KEY]: '2026-12-22',
      },
      '2026-12-23T00:00:00Z',
    );
    const dry = mergeArmBackupEntities(raw, { store });
    expect(dry.kinds.find((k) => k.kind === 'plan')).toMatchObject({
      localCount: 1,
      remoteCount: 1,
      mergedCount: 1,
      changed: true,
    });
    const res = mergeArmBackupEntities(raw, { store, apply: true });
    expect(res.ok).toBe(true);
    const savedPlan = JSON.parse(store.getItem(ARM_BACKUP_PLAN_KEY)!);
    expect(savedPlan.planSnapshotId).toBe('snap-remote');
    expect(savedPlan.rationale).toEqual(['remote-new']);
    expect(store.getItem(ARM_BACKUP_PLAN_BUILT_KEY)).toBe('2026-12-22');
    // оба ключа плана пишутся синхронно (планировщик читает he_arm_last_plan первым)
    expect(JSON.parse(store.getItem(ARM_BACKUP_LAST_PLAN_KEY)!).planSnapshotId).toBe('snap-remote');
    expect(res.keys).toEqual([ARM_BACKUP_PLAN_KEY, ARM_BACKUP_LAST_PLAN_KEY, ARM_BACKUP_PLAN_BUILT_KEY]);
  });

  it('план: локальный новее — не меняется; бэкап без built_at использует exportedAt', () => {
    const store = new MemoryStorage();
    store.setItem(ARM_BACKUP_PLAN_KEY, JSON.stringify(samplePlan('local-new')));
    store.setItem(ARM_BACKUP_PLAN_BUILT_KEY, '2026-12-25');
    const raw = backup({ [ARM_BACKUP_PLAN_KEY]: samplePlan('remote-old') }, '2026-12-22T00:00:00Z');
    const res = mergeArmBackupEntities(raw, { store, apply: true });
    expect(res.ok).toBe(true);
    expect(JSON.parse(store.getItem(ARM_BACKUP_PLAN_KEY)!).rationale).toEqual(['local-new']);
    expect(store.getItem(ARM_BACKUP_PLAN_BUILT_KEY)).toBe('2026-12-25');
    expect(res.keys).toEqual([]);
  });

  it('варианты: сливаются, пишутся в v2 и зеркало legacy, кап 10 с отбрасыванием старых', () => {
    const store = new MemoryStorage();
    const localVariants = [sampleVariant('v1', '2026-12-20')];
    store.setItem(ARM_VARIANTS_V2_KEY, JSON.stringify(localVariants));
    const remoteVariants = [
      sampleVariant('v1', '2026-12-22', 'Remote v1'),
      ...Array.from({ length: 11 }, (_, i) => sampleVariant(`r${i}`, `2026-12-10`, `R${i}`)),
    ];
    const raw = backup({ [ARM_VARIANTS_V2_KEY]: remoteVariants }, '2026-12-23T00:00:00Z');
    const res = mergeArmBackupEntities(raw, { store, apply: true });
    expect(res.ok).toBe(true);
    expect(res.applied).toBe(true);
    const kind = res.kinds.find((k) => k.kind === 'variant');
    expect(kind?.mergedCount).toBe(10);
    expect(res.warnings.some((w) => /лимит хранения 10/.test(w))).toBe(true);
    const saved = JSON.parse(store.getItem(ARM_VARIANTS_V2_KEY)!);
    expect(saved).toHaveLength(10);
    // самый свежий вариант — в хвосте (writeArmVariantStore хранит .slice(-cap))
    expect(saved[saved.length - 1].id).toBe('v1');
    expect(saved[saved.length - 1].name).toBe('Remote v1');
    const legacy = JSON.parse(store.getItem(ARM_VARIANTS_LEGACY_KEY)!);
    expect(legacy).toHaveLength(10);
    expect(legacy[legacy.length - 1]).toMatchObject({ id: 'v1', dateIso: '2026-12-22' });
    expect(res.keys).toContain(ARM_VARIANTS_V2_KEY);
    expect(res.keys).toContain(ARM_VARIANTS_LEGACY_KEY);
  });

  it('профиль силы: валидные записи сливаются и сортируются newest-first', () => {
    const store = new MemoryStorage();
    store.setItem(ARM_FORCE_PROFILE_KEY, JSON.stringify([sampleForce('f1', '2026-12-18', 25)]));
    const raw = backup(
      {
        [ARM_FORCE_PROFILE_KEY]: [
          sampleForce('f1', '2026-12-21', 33),
          sampleForce('f2', '2026-12-19', 28),
          { id: 'bad', dateIso: '2026-12-19', protocol: 'nope' },
        ],
      },
      '2026-12-22T00:00:00Z',
    );
    const res = mergeArmBackupEntities(raw, { store, healthConsent: true, apply: true });
    expect(res.ok).toBe(true);
    const saved = JSON.parse(store.getItem(ARM_FORCE_PROFILE_KEY)!);
    expect(saved.map((r: { id: string }) => r.id)).toEqual(['f1', 'f2']);
    expect(saved[0].valueKg).toBe(33);
    expect(res.warnings.some((w) => /профиля силы .* невалидные/.test(w))).toBe(true);
  });
});

describe('mergeArmBackupEntities: ошибки, откат, сводка', () => {
  it('некорректный JSON/формат бэкапа → ok=false с ошибками, Storage не тронут', () => {
    const store = new MemoryStorage();
    const bad = mergeArmBackupEntities('{oops', { store });
    expect(bad.ok).toBe(false);
    expect(bad.errors.length).toBeGreaterThan(0);
    const wrong = mergeArmBackupEntities(JSON.stringify({ format: 'other', version: 1, entries: {} }), { store });
    expect(wrong.ok).toBe(false);
    expect(wrong.errors.join(' ')).toMatch(/формат/i);
    expect(store.dump()).toEqual({});
  });

  it('бэкап без сущностей: ok, предупреждение, ничего не пишется', () => {
    const store = new MemoryStorage();
    const raw = backup({ he_arm_measurements_v1: [] }, '2026-12-22T00:00:00Z');
    const res = mergeArmBackupEntities(raw, { store, apply: true });
    expect(res.ok).toBe(true);
    expect(res.keys).toEqual([]);
    expect(res.warnings.some((w) => /нет ARM-сущностей/.test(w))).toBe(true);
  });

  it('ошибка записи → откат уже записанных ключей и ok=false', () => {
    const store = new MemoryStorage();
    const annOld = JSON.stringify([sampleAnnotation('a1', '2026-12-18T00:00:00Z', 'old')]);
    const forceOld = JSON.stringify([sampleForce('f1', '2026-12-18', 25)]);
    store.setItem(ARM_ANNOTATIONS_KEY, annOld);
    store.setItem(ARM_FORCE_PROFILE_KEY, forceOld);
    store.failOnKey = ARM_FORCE_PROFILE_KEY;
    store.failBudget = 1;
    const raw = backup(
      {
        [ARM_ANNOTATIONS_KEY]: [sampleAnnotation('a1', '2026-12-20T00:00:00Z', 'new')],
        [ARM_FORCE_PROFILE_KEY]: [sampleForce('f1', '2026-12-21', 40)],
      },
      '2026-12-22T00:00:00Z',
    );
    const res = mergeArmBackupEntities(raw, { store, healthConsent: true, apply: true });
    expect(res.ok).toBe(false);
    expect(res.applied).toBe(false);
    expect(res.errors.join(' ')).toMatch(/откачены/i);
    expect(store.failOnKeyCalls).toBe(1);
    expect(store.getItem(ARM_ANNOTATIONS_KEY)).toBe(annOld);
    expect(store.getItem(ARM_FORCE_PROFILE_KEY)).toBe(forceOld);
  });

  it('summarizeArmBackupEntityMerge: RU/EN без сырых enum и с ошибками', () => {
    const store = new MemoryStorage();
    const raw = backup({ [ARM_ANNOTATIONS_KEY]: [sampleAnnotation('a1', '2026-12-20T00:00:00Z', 'x')] });
    const res = mergeArmBackupEntities(raw, { store });
    const ru = summarizeArmBackupEntityMerge(res, 'ru');
    const en = summarizeArmBackupEntityMerge(res, 'en');
    expect(ru).toMatch(/Слияние по сущностям/);
    expect(en).toMatch(/Entity merge/);
    expect(en).not.toMatch(/[А-Яа-яЁё]/);
    expect(ru).not.toMatch(/pain_decision|force_profile|checkin\b/);
    expect(en).not.toMatch(/pain_decision|force_profile/);
    const err = summarizeArmBackupEntityMerge({ ...res, ok: false, errors: ['boom'] }, 'ru');
    expect(err).toMatch(/Слияние не выполнено: boom/);
    const errEn = summarizeArmBackupEntityMerge({ ...res, ok: false, errors: ['boom'] }, 'en');
    expect(errEn).toMatch(/Merge failed: 1 error/);
    expect(errEn).not.toMatch(/[А-Яа-яЁё]/);
    expect(summarizeArmBackupEntityMerge({ ...res, ok: false, errors: [] }, 'en')).toMatch(/unknown error/);
  });

  it('ARM_BACKUP_MERGE_LOCAL_KEYS покрывает 6 видов (включая last_plan и legacy-варианты) без consent', () => {
    expect(Array.from(ARM_BACKUP_MERGE_LOCAL_KEYS)).toEqual([
      'he_arm_plan_saved',
      'he_arm_last_plan',
      'he_arm_plan_built_at',
      'he_arm_plan_variants_v2',
      'he_arm_plan_variants',
      'he_arm_annotations_v1',
      'he_arm_checkins_v1',
      'he_arm_pain_decisions_v1',
      'he_arm_force_profile_v1',
    ]);
    expect(ARM_BACKUP_MERGE_LOCAL_KEYS).not.toContain('he_arm_consent_v1');
  });
});

describe('arm-backup-merge: доработки ревью (оба ключа плана, wrapped-план, недели, legacy-варианты, даты)', () => {
  it('план: fallback на he_arm_last_plan и обёртка {plan: ArmPlan}', () => {
    const wrapped = (tag: string) => ({
      savedAt: '2026-12-20',
      plan: { ...samplePlan(tag), planSnapshotId: 'snap-w' },
    });
    const st = extractArmSyncStateFromEntries({
      [ARM_BACKUP_LAST_PLAN_KEY]: JSON.stringify(wrapped('wrapped-local')),
    });
    expect(st.plan).toHaveLength(1);
    expect(st.plan[0].id).toBe('snap-w');
    expect((st.plan[0].payload as Record<string, unknown>).rationale).toEqual(['wrapped-local']);

    const store = new MemoryStorage();
    store.setItem(ARM_BACKUP_LAST_PLAN_KEY, JSON.stringify(wrapped('wrapped-local')));
    store.setItem(ARM_BACKUP_PLAN_BUILT_KEY, '2026-12-20');
    const raw = backup(
      { [ARM_BACKUP_PLAN_KEY]: { ...samplePlan('remote-plan'), planSnapshotId: 'snap-r' } },
      '2026-12-23T00:00:00Z',
    );
    const dry = mergeArmBackupEntities(raw, { store });
    expect(dry.kinds.find((k) => k.kind === 'plan')).toMatchObject({
      localCount: 1,
      remoteCount: 1,
      changed: true,
    });
    const res = mergeArmBackupEntities(raw, { store, apply: true });
    expect(res.ok).toBe(true);
    expect(JSON.parse(store.getItem(ARM_BACKUP_PLAN_KEY)!).planSnapshotId).toBe('snap-r');
    expect(JSON.parse(store.getItem(ARM_BACKUP_LAST_PLAN_KEY)!).planSnapshotId).toBe('snap-r');
    expect(store.getItem(ARM_BACKUP_PLAN_BUILT_KEY)).toBe('2026-12-23');
  });

  it('план: тот же payload, но более новый built_at — это изменение (якорь недель обновляется)', () => {
    const plan = { ...samplePlan('same'), planSnapshotId: 'snap-same' };
    const store = new MemoryStorage();
    store.setItem(ARM_BACKUP_PLAN_KEY, JSON.stringify(plan));
    store.setItem(ARM_BACKUP_LAST_PLAN_KEY, JSON.stringify(plan));
    store.setItem(ARM_BACKUP_PLAN_BUILT_KEY, '2026-12-20');
    const raw = backup(
      { [ARM_BACKUP_PLAN_KEY]: plan, [ARM_BACKUP_PLAN_BUILT_KEY]: '2026-12-24' },
      '2026-12-24T00:00:00Z',
    );
    const dry = mergeArmBackupEntities(raw, { store });
    expect(dry.kinds.find((k) => k.kind === 'plan')?.changed).toBe(true);
    expect(dry.keys).toEqual([ARM_BACKUP_PLAN_KEY, ARM_BACKUP_LAST_PLAN_KEY, ARM_BACKUP_PLAN_BUILT_KEY]);
    const res = mergeArmBackupEntities(raw, { store, apply: true });
    expect(res.ok).toBe(true);
    expect(store.getItem(ARM_BACKUP_PLAN_BUILT_KEY)).toBe('2026-12-24');
    // локальный built_at новее — ничего не меняем
    const newerLocal = backup(
      { [ARM_BACKUP_PLAN_KEY]: plan, [ARM_BACKUP_PLAN_BUILT_KEY]: '2026-12-10' },
      '2026-12-10T00:00:00Z',
    );
    const dry2 = mergeArmBackupEntities(newerLocal, { store });
    expect(dry2.kinds.find((k) => k.kind === 'plan')?.changed).toBe(false);
    expect(dry2.keys).toEqual([]);
    expect(store.getItem(ARM_BACKUP_PLAN_BUILT_KEY)).toBe('2026-12-24');
  });

  it('чек-ины и решения по боли: дубли одной недели схлопываются, остаётся самый свежий', () => {
    const store = new MemoryStorage();
    store.setItem(ARM_CHECKIN_KEY, JSON.stringify([sampleCheckin('c-old', '2026-12-18', 4, 1)]));
    store.setItem(ARM_PAIN_DECISION_KEY, JSON.stringify([sampleDecision('d-old', '2026-12-18', 'reduce_volume', 1)]));
    const raw = backup(
      {
        [ARM_CHECKIN_KEY]: [sampleCheckin('c-new', '2026-12-20', 8, 1)],
        [ARM_PAIN_DECISION_KEY]: [sampleDecision('d-new', '2026-12-20', 'swap_exercise', 1)],
      },
      '2026-12-22T00:00:00Z',
    );
    const res = mergeArmBackupEntities(raw, { store, healthConsent: true, apply: true });
    expect(res.ok).toBe(true);
    const c = JSON.parse(store.getItem(ARM_CHECKIN_KEY)!);
    expect(c).toHaveLength(1);
    expect(c[0].id).toBe('c-new');
    expect(c[0].energy010).toBe(8);
    const d = JSON.parse(store.getItem(ARM_PAIN_DECISION_KEY)!);
    expect(d).toHaveLength(1);
    expect(d[0].id).toBe('d-new');
    expect(res.warnings.some((w) => /дублей одной недели/.test(w))).toBe(true);
    expect(res.kinds.find((k) => k.kind === 'checkin')?.mergedCount).toBe(1);
  });

  it('legacy-варианты (he_arm_plan_variants) читаются и не теряются при слиянии', () => {
    const store = new MemoryStorage();
    store.setItem(ARM_VARIANTS_LEGACY_KEY, JSON.stringify([sampleVariant('v-legacy', '2026-12-18')]));
    const raw = backup({ [ARM_VARIANTS_V2_KEY]: [sampleVariant('v-remote', '2026-12-21')] }, '2026-12-22T00:00:00Z');
    const res = mergeArmBackupEntities(raw, { store, apply: true });
    expect(res.ok).toBe(true);
    const v2 = JSON.parse(store.getItem(ARM_VARIANTS_V2_KEY)!);
    expect(v2.map((x: { id: string }) => x.id).sort()).toEqual(['v-legacy', 'v-remote']);
    const legacy = JSON.parse(store.getItem(ARM_VARIANTS_LEGACY_KEY)!);
    expect(legacy.map((x: { id: string }) => x.id).sort()).toEqual(['v-legacy', 'v-remote']);
  });

  it('строгая валидация полного ISO: несуществующие даты и часы отклоняются', () => {
    expect(normalizeArmEntityTimestamp('2026-02-31T00:00:00Z')).toBeNull();
    expect(normalizeArmEntityTimestamp('2026-02-29T00:00:00Z')).toBeNull();
    expect(normalizeArmEntityTimestamp('2026-02-29')).toBeNull();
    expect(normalizeArmEntityTimestamp('2026-12-20T10:00:00+25:00')).toBeNull();
    expect(normalizeArmEntityTimestamp('2026-12-20T24:00:00Z')).toBeNull();
    expect(normalizeArmEntityTimestamp('2026-02-28T23:59:59Z')).toBe('2026-02-28T23:59:59Z');
    expect(normalizeArmEntityTimestamp('2026-12-20T10:00:00+10:00')).toBe('2026-12-20T10:00:00+10:00');
    expect(normalizeArmEntityTimestamp('2028-02-29')).toBe('2028-02-29T00:00:00Z');
  });

  it('неполный откат честно сообщается (ключ, который не удалось восстановить)', () => {
    const store = new MemoryStorage();
    const annOld = JSON.stringify([sampleAnnotation('a1', '2026-12-18T00:00:00Z', 'old')]);
    const forceOld = JSON.stringify([sampleForce('f1', '2026-12-18', 25)]);
    store.setItem(ARM_ANNOTATIONS_KEY, annOld);
    store.setItem(ARM_FORCE_PROFILE_KEY, forceOld);
    store.failOnKey = ARM_FORCE_PROFILE_KEY; // failBudget null → ошибка и при записи, и при откате
    const raw = backup(
      {
        [ARM_ANNOTATIONS_KEY]: [sampleAnnotation('a1', '2026-12-20T00:00:00Z', 'new')],
        [ARM_FORCE_PROFILE_KEY]: [sampleForce('f1', '2026-12-21', 40)],
      },
      '2026-12-22T00:00:00Z',
    );
    const res = mergeArmBackupEntities(raw, { store, healthConsent: true, apply: true });
    expect(res.ok).toBe(false);
    expect(res.errors.join(' ')).toMatch(/Откат выполнен неполностью/);
    expect(res.errors.join(' ')).toContain(ARM_FORCE_PROFILE_KEY);
    expect(store.getItem(ARM_ANNOTATIONS_KEY)).toBe(annOld);
    expect(store.getItem(ARM_FORCE_PROFILE_KEY)).toBe(forceOld);
  });
});
