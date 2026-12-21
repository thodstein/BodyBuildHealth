/**
 * ss-w23-plan-source.test.ts — W2A (TP-C-01 / TP-C-02): plan.source, канонический хэш входа,
 * детерминированный plan.id, адаптации/деривации и валидация формы источника.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  canonicalizeInputForHash,
  hashInputSnapshot,
  buildDeterministicPlanId,
  buildPlanSource,
  mergeSourceAdaptations,
  appendDerivation,
  formatPlanSourceText,
  isPlanSourceShape,
  type StrengthSportPlanSource,
} from '../strength-sport-plan-source.engine';

describe('canonicalizeInputForHash / hashInputSnapshot', () => {
  it('одинаковый вход с разным порядком ключей даёт одинаковую канонизацию и hash', () => {
    const a = {
      mode: 'weightlifting',
      weeks: 4,
      workMax: { snatch: 80, cleanJerk: 100 },
      equipment: ['barbell', 'dumbbell'],
      nested: { z: 1, a: [3, 2, 1] },
    };
    const b = {
      nested: { a: [3, 2, 1], z: 1 },
      equipment: ['barbell', 'dumbbell'],
      workMax: { cleanJerk: 100, snatch: 80 },
      weeks: 4,
      mode: 'weightlifting',
    };
    const expected =
      '{"equipment":["barbell","dumbbell"],"mode":"weightlifting","nested":{"a":[3,2,1],"z":1},"weeks":4,"workMax":{"cleanJerk":100,"snatch":80}}';
    expect(canonicalizeInputForHash(a)).toBe(expected);
    expect(canonicalizeInputForHash(b)).toBe(expected);
    expect(hashInputSnapshot(a)).toBe(hashInputSnapshot(b));
  });

  it('разные значения дают разный hash', () => {
    expect(hashInputSnapshot({ weeks: 4 })).not.toBe(hashInputSnapshot({ weeks: 5 }));
    expect(hashInputSnapshot({ x: 1 })).not.toBe(hashInputSnapshot({ x: '1' }));
    expect(hashInputSnapshot({ x: null })).not.toBe(hashInputSnapshot({}));
    expect(hashInputSnapshot({ mode: 'strongman' })).not.toBe(hashInputSnapshot({ mode: 'weightlifting' }));
  });

  it('workMode и previousPlanId не влияют на hash (верхний уровень и inputSnapshot)', () => {
    const base = { mode: 'strongman', weeks: 6, workMax: { deadlift: 200 } };
    const quick = { ...base, workMode: 'quick' };
    const pro = { ...base, workMode: 'pro' };
    expect(hashInputSnapshot(quick)).toBe(hashInputSnapshot(pro));
    expect(hashInputSnapshot(quick)).toBe(hashInputSnapshot(base));
    expect(canonicalizeInputForHash(pro)).not.toContain('workMode');

    expect(hashInputSnapshot({ ...base, previousPlanId: 'old-plan-1' })).toBe(hashInputSnapshot(base));

    const snapQuick = { mode: 'strongman', inputSnapshot: { ...base, workMode: 'quick' } };
    const snapPro = { mode: 'strongman', inputSnapshot: { ...base, workMode: 'pro', previousPlanId: 'old-2' } };
    expect(hashInputSnapshot(snapQuick)).toBe(hashInputSnapshot(snapPro));
    expect(canonicalizeInputForHash(snapQuick)).toBe(
      '{"inputSnapshot":{"mode":"strongman","weeks":6,"workMax":{"deadlift":200}},"mode":"strongman"}',
    );

    // inputSnapshotHash не вырезается, если вдруг передан
    expect(canonicalizeInputForHash({ inputSnapshotHash: 'abc' })).toBe('{"inputSnapshotHash":"abc"}');
  });

  it('undefined-поля не влияют на hash; undefined в массиве становится null', () => {
    const withUndefined = {
      weeks: 4,
      goal: 'strength',
      extra: undefined,
      nested: { a: 1, b: undefined },
    };
    const clean = { nested: { a: 1 }, goal: 'strength', weeks: 4 };
    expect(canonicalizeInputForHash(withUndefined)).toBe('{"goal":"strength","nested":{"a":1},"weeks":4}');
    expect(hashInputSnapshot(withUndefined)).toBe(hashInputSnapshot(clean));
    expect(canonicalizeInputForHash({ list: [1, undefined, 2] })).toBe('{"list":[1,null,2]}');
  });

  it('массивы сохраняют порядок и влияют на hash', () => {
    expect(canonicalizeInputForHash({ exercises: ['a', 'b'] })).toBe('{"exercises":["a","b"]}');
    expect(hashInputSnapshot({ exercises: ['a', 'b'] })).not.toBe(hashInputSnapshot({ exercises: ['b', 'a'] }));
    expect(hashInputSnapshot({ equipment: ['barbell', 'dumbbell'] })).not.toBe(
      hashInputSnapshot({ equipment: ['barbell'] }),
    );
    expect(canonicalizeInputForHash({ items: [{ b: 1, a: 2 }] })).toBe('{"items":[{"a":2,"b":1}]}');
  });

  it('не мутирует вход, устойчив к несериализуемым значениям и нечисловым числам', () => {
    const frozen = Object.freeze({
      weeks: 4,
      workMode: 'pro',
      nested: Object.freeze({ b: 2, a: undefined }),
    });
    expect(() => hashInputSnapshot(frozen)).not.toThrow();

    const dirty = {
      ok: 1,
      fn: () => 1,
      sym: Symbol('x'),
      bad: Number.NaN,
      inf: Number.POSITIVE_INFINITY,
      skip: undefined,
    };
    expect(canonicalizeInputForHash(dirty)).toBe('{"bad":null,"inf":null,"ok":1}');
  });

  it('hash детерминирован и имеет стабильный base36-формат', () => {
    const input = {
      mode: 'weightlifting',
      weeks: 8,
      workMax: { snatch: 80, cleanJerk: 100 },
      equipment: ['barbell'],
      workMode: 'quick',
    };
    const first = hashInputSnapshot(input);
    const second = hashInputSnapshot(input);
    expect(first).toBe(second);
    expect(first).toMatch(/^[0-9a-z]{14}$/);
    expect(canonicalizeInputForHash(null)).toBe('null');
    expect(canonicalizeInputForHash(undefined)).toBe('null');
    expect(hashInputSnapshot(undefined)).toBe(hashInputSnapshot(null));
  });
});

describe('buildDeterministicPlanId', () => {
  it('стабилен и различает path и derivedKind', () => {
    const hash = hashInputSnapshot({ weeks: 4, mode: 'hybrid' });
    const builderId = buildDeterministicPlanId({ path: 'builder', inputHash: hash });
    expect(builderId).toBe(`ss_builder_${hash}`);
    expect(buildDeterministicPlanId({ path: 'builder', inputHash: hash })).toBe(builderId);
    expect(buildDeterministicPlanId({ path: 'catalog', inputHash: hash })).toBe(`ss_catalog_${hash}`);
    expect(buildDeterministicPlanId({ path: 'catalog', inputHash: hash })).not.toBe(builderId);

    const replan = buildDeterministicPlanId({ path: 'builder', inputHash: hash, derivedKind: 'replan' });
    const meso = buildDeterministicPlanId({ path: 'builder', inputHash: hash, derivedKind: 'mesocycle' });
    expect(replan).toBe(`ss_builder_${hash}_replan`);
    expect(meso).toBe(`ss_builder_${hash}_mesocycle`);
    expect(replan).not.toBe(meso);
    expect(buildDeterministicPlanId({ path: 'builder', inputHash: hash, derivedKind: '  ' })).toBe(builderId);
  });

  it('workMode не меняет hash и итоговый id', () => {
    const base = { mode: 'hybrid', goal: 'strength', weeks: 6, daysPerWeek: 4, workMode: 'quick' };
    const reordered = {
      workMode: 'pro',
      daysPerWeek: 4,
      weeks: 6,
      goal: 'strength',
      mode: 'hybrid',
    };
    const h1 = hashInputSnapshot(base);
    const h2 = hashInputSnapshot(reordered);
    expect(h1).toBe(h2);
    expect(buildDeterministicPlanId({ path: 'builder', inputHash: h1, derivedKind: 'replan' })).toBe(
      buildDeterministicPlanId({ path: 'builder', inputHash: h2, derivedKind: 'replan' }),
    );
    expect(hashInputSnapshot(base)).toBe(h1);
  });
});

describe('buildPlanSource', () => {
  it('переносит поля и копирует вложенные значения, не мутирует вход', () => {
    const provenance = {
      sourceLine: 'Источник: тестовый шаблон',
      sourceStatus: 'explicit' as const,
      sourceKind: 'open_template',
    };
    const adaptations = [
      { kind: 'safety_swap' as const, fromId: 'snatch', toId: 'power_snatch', reason: 'ограничение' },
    ];
    const engineGenerated = ['warmup', 'rest'];
    const derivedFrom = [{ kind: 'copy', note: 'копия' }];
    const source = buildPlanSource({
      path: 'catalog',
      origin: 'adapted',
      inputHash: 'abc123',
      programId: 'ss:test-8',
      programTitle: 'Тест 8',
      programVersion: 'v1',
      mode: 'faithful',
      provenance,
      adaptations,
      engineGenerated,
      derivedFrom,
      generatedBy: 'sync',
    });

    expect(source).toEqual({
      path: 'catalog',
      origin: 'adapted',
      inputSnapshotHash: 'abc123',
      programId: 'ss:test-8',
      programTitle: 'Тест 8',
      programVersion: 'v1',
      mode: 'faithful',
      provenance: {
        sourceLine: 'Источник: тестовый шаблон',
        sourceStatus: 'explicit',
        sourceKind: 'open_template',
      },
      adaptations: [{ kind: 'safety_swap', fromId: 'snatch', toId: 'power_snatch', reason: 'ограничение' }],
      engineGenerated: ['warmup', 'rest'],
      derivedFrom: [{ kind: 'copy', note: 'копия' }],
      generatedBy: 'sync',
    });
    expect((source as unknown as Record<string, unknown>).inputHash).toBeUndefined();

    adaptations[0].fromId = 'changed';
    engineGenerated.push('extra');
    derivedFrom[0].note = 'mutated';
    provenance.sourceLine = 'mutated';
    expect(source.adaptations?.[0].fromId).toBe('snatch');
    expect(source.engineGenerated).toEqual(['warmup', 'rest']);
    expect(source.derivedFrom?.[0].note).toBe('копия');
    expect(source.provenance?.sourceLine).toBe('Источник: тестовый шаблон');
  });

  it('минимальный builder-источник содержит только обязательные поля и проходит проверку формы', () => {
    const source = buildPlanSource({ path: 'builder', origin: 'builder', inputHash: 'h' });
    expect(source).toEqual({ path: 'builder', origin: 'builder', inputSnapshotHash: 'h' });
    expect(isPlanSourceShape(source)).toBe(true);
  });
});

describe('mergeSourceAdaptations / appendDerivation', () => {
  it('mergeSourceAdaptations аддитивен, дедуплицирует по kind|fromId|toId|reason и не мутирует', () => {
    const base = buildPlanSource({
      path: 'catalog',
      origin: 'adapted',
      inputHash: 'h1',
      adaptations: [
        { kind: 'safety_swap', fromId: 'a', toId: 'b', reason: 'r1' },
        { kind: 'safety_swap', fromId: 'a', toId: 'b', reason: 'r2' },
      ],
    });
    const incoming = [
      { kind: 'safety_swap' as const, fromId: 'a', toId: 'b', reason: 'r1' }, // дубль существующей
      { kind: 'equipment_fallback' as const, fromId: 'c', toId: 'd', reason: 'r3' },
      { kind: 'equipment_fallback' as const, fromId: 'c', toId: 'd', reason: 'r3' }, // дубль внутри incoming
      { kind: 'equipment_fallback' as const, fromId: 'c', toId: 'd' }, // другой reason — не дубль
    ];
    const before = JSON.stringify(base);
    const merged = mergeSourceAdaptations(base, incoming);
    expect(merged).toBeDefined();
    expect(merged).not.toBe(base);
    expect(merged!.adaptations).toHaveLength(4);
    expect(merged!.adaptations!.map((a) => a.kind)).toEqual([
      'safety_swap',
      'safety_swap',
      'equipment_fallback',
      'equipment_fallback',
    ]);
    expect(merged!.inputSnapshotHash).toBe('h1');

    incoming[1].reason = 'mutated';
    expect(merged!.adaptations![2].reason).toBe('r3');
    expect(JSON.stringify(base)).toBe(before);

    expect(mergeSourceAdaptations(undefined, incoming)).toBeUndefined();
    expect(mergeSourceAdaptations(base, undefined)).toEqual(base);
    expect(mergeSourceAdaptations(base, [])).toEqual(base);
  });

  it('mergeSourceAdaptations не мутирует замороженный источник', () => {
    const base = buildPlanSource({
      path: 'builder',
      origin: 'builder',
      inputHash: 'h2',
      adaptations: [{ kind: 'template_adapt' }],
    });
    const frozen: StrengthSportPlanSource = Object.freeze({
      ...base,
      adaptations: Object.freeze(base.adaptations!.map((a) => Object.freeze({ ...a }))) as never,
    });
    const before = JSON.stringify(frozen);
    const merged = mergeSourceAdaptations(frozen, [{ kind: 'ui_weakpoint', reason: 'weak' }]);
    expect(merged?.adaptations).toHaveLength(2);
    expect(JSON.stringify(frozen)).toBe(before);
  });

  it('appendDerivation добавляет запись, сохраняет источник и не мутирует входы', () => {
    const base = buildPlanSource({
      path: 'builder',
      origin: 'builder',
      inputHash: 'h3',
      derivedFrom: [{ kind: 'copy', note: 'первая' }],
    });
    const d1 = appendDerivation(base, 'replan', 'пересборка остатка');
    expect(d1).toBeDefined();
    expect(d1).not.toBe(base);
    expect(d1!.derivedFrom).toEqual([
      { kind: 'copy', note: 'первая' },
      { kind: 'replan', note: 'пересборка остатка' },
    ]);
    expect(base.derivedFrom).toHaveLength(1);
    expect(d1!.inputSnapshotHash).toBe('h3');
    expect(d1!.path).toBe('builder');

    const d2 = appendDerivation(d1, 'duplicate');
    expect(d2!.derivedFrom?.[2]).toEqual({ kind: 'duplicate' });
    expect(d2!.derivedFrom?.[0]).not.toBe(d1!.derivedFrom?.[0]);
    expect(d1!.derivedFrom).toHaveLength(2);
    expect(appendDerivation(undefined, 'replan')).toBeUndefined();
  });
});

describe('formatPlanSourceText', () => {
  it('legacy undefined → честная подпись старого плана', () => {
    expect(formatPlanSourceText(undefined)).toBe('Происхождение не записано (старый план)');
  });

  it('catalog с явным источником, режимом и адаптациями', () => {
    const source = buildPlanSource({
      path: 'catalog',
      origin: 'adapted',
      inputHash: 'abc',
      programId: 'ss:test-8',
      programTitle: 'ТА база 8',
      mode: 'faithful',
      provenance: {
        sourceLine: 'Источник (из шапки файла цикла): тестовый шаблон',
        sourceStatus: 'explicit',
      },
      adaptations: [{ kind: 'safety_swap', fromId: 'snatch', toId: 'power_snatch', reason: 'ограничение' }],
    });
    expect(formatPlanSourceText(source)).toBe(
      'Происхождение: готовая программа „ТА база 8“ (источник: Источник (из шапки файла цикла): тестовый шаблон) · режим faithful · адаптации: safety_swap snatch→power_snatch (ограничение)',
    );
  });

  it('catalog с not_stated источником и без названия использует programId', () => {
    const source = buildPlanSource({
      path: 'catalog',
      origin: 'template',
      inputHash: 'abc',
      programId: 'ss:test-no-source',
      provenance: {
        sourceLine: 'Источник не указан в карточке цикла — открытый шаблон/методика приложения',
        sourceStatus: 'not_stated',
      },
    });
    expect(formatPlanSourceText(source)).toBe(
      'Происхождение: готовая программа „ss:test-no-source“ (источник: не указан) · адаптации: нет',
    );
  });

  it('builder → сгенерировано движком и вход hash', () => {
    const source = buildPlanSource({ path: 'builder', origin: 'builder', inputHash: 'deadbeef' });
    expect(formatPlanSourceText(source)).toBe('Происхождение: сгенерировано движком · вход deadbeef');
  });

  it('выводит сегменты движка и производные (engineGenerated/derivedFrom) метками, неизвестные ключи — как есть', () => {
    const source = buildPlanSource({
      path: 'catalog',
      origin: 'adapted',
      inputHash: 'abc',
      programId: 'ss:test',
      programTitle: 'Тест',
      provenance: { sourceLine: 'Источник: тест', sourceStatus: 'explicit' },
      engineGenerated: ['warmup', 'deload_scale', 'custom_segment'],
      derivedFrom: [{ kind: 'replan' }, { kind: 'copy', note: 'из библиотеки' }, { kind: 'custom_kind' }],
    });
    const text = formatPlanSourceText(source);
    expect(text).toContain('сегменты движка: разминка, делод по чек-ину, custom_segment');
    expect(text).toContain('производные: пересборка остатка; копия плана (из библиотеки); custom_kind');

    const builder = buildPlanSource({
      path: 'builder',
      origin: 'builder',
      inputHash: 'deadbeef',
      engineGenerated: ['warmup', 'rest', 'tempo'],
      derivedFrom: [{ kind: 'duplicate' }],
    });
    expect(formatPlanSourceText(builder)).toBe(
      'Происхождение: сгенерировано движком · вход deadbeef · сегменты движка: разминка, отдых, темп · производные: дубль недели/дня',
    );
  });
});

describe('isPlanSourceShape', () => {
  it('принимает валидный источник, JSON-roundtrip и неизвестные поля', () => {
    const full = buildPlanSource({
      path: 'catalog',
      origin: 'adapted',
      inputHash: 'h',
      programId: 'ss:test',
      programTitle: 'Тест',
      programVersion: 'v1',
      mode: 'adapt',
      provenance: {
        sourceLine: 'Источник: тестовый шаблон',
        sourceStatus: 'not_stated',
        sourceKind: 'not_stated',
        sourceRef: 'ref-1',
        verifiedAt: '2026-12-21',
      },
      adaptations: [{ kind: 'mobility_swap', fromId: 'a', toId: 'b', reason: 'r' }],
      engineGenerated: ['warmup'],
      generatedBy: 'worker',
      derivedFrom: [{ kind: 'replan' }, { kind: 'custom_kind', note: 'n' }],
    });
    expect(isPlanSourceShape(full)).toBe(true);
    expect(isPlanSourceShape(JSON.parse(JSON.stringify(full)))).toBe(true);
    expect(isPlanSourceShape({ ...full, futureField: { nested: true } })).toBe(true);
  });

  it('отклоняет мусор, неверные enum/типы и битые вложенные поля', () => {
    const minimal = { path: 'builder', origin: 'builder', inputSnapshotHash: 'h' };
    const invalid: unknown[] = [
      null,
      undefined,
      true,
      42,
      'str',
      [],
      {},
      { ...minimal, path: 'other' },
      { ...minimal, origin: 'other' },
      { path: 'builder', origin: 'builder' },
      { ...minimal, inputSnapshotHash: 42 },
      { ...minimal, inputSnapshotHash: '   ' },
      { ...minimal, mode: 'other' },
      { ...minimal, programId: 1 },
      { ...minimal, programTitle: null },
      { ...minimal, generatedBy: 'cron' },
      { ...minimal, provenance: null },
      { ...minimal, provenance: [] },
      { ...minimal, provenance: { sourceLine: 's', sourceStatus: 'bad' } },
      { ...minimal, provenance: { sourceLine: 1, sourceStatus: 'explicit' } },
      { ...minimal, provenance: { sourceLine: 's', sourceStatus: 'explicit', sourceKind: 2 } },
      { ...minimal, adaptations: 'nope' },
      { ...minimal, adaptations: [null] },
      { ...minimal, adaptations: [{ kind: 'unknown_kind' }] },
      { ...minimal, adaptations: [{ kind: 'safety_swap', fromId: 5 }] },
      { ...minimal, engineGenerated: ['ok', 1] },
      { ...minimal, derivedFrom: [{ kind: 5 }] },
      { ...minimal, derivedFrom: [{ kind: '' }] },
      { ...minimal, derivedFrom: [{ kind: 'replan', note: 1 }] },
    ];
    for (const candidate of invalid) {
      expect(isPlanSourceShape(candidate)).toBe(false);
    }
  });
});

describe('W2A guard: чистота модуля', () => {
  it('движок не использует время, случайность, хранилище, DOM и node crypto', () => {
    const src = readFileSync(
      resolve(process.cwd(), 'src/engines/strength-sport/strength-sport-plan-source.engine.ts'),
      'utf8',
    );
    expect(src).not.toMatch(/Math\.random\s*\(|Date\.now\s*\(/);
    expect(src).not.toMatch(/\blocalStorage\b|\bsessionStorage\b|\bwindow\b|\bdocument\b|\bcrypto\b/);
    expect(src).not.toMatch(/from\s+['"]node:|require\s*\(/);
  });
});
