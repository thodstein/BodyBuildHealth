import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApkShareOutcome } from '../../../../core/apk-share';
import { localIsoDate } from '../../../../core/local-date';
import type { StrengthProfileLike } from '../StudioStrengthExtras';
import {
  STRENGTH_SCORECARD_SCHEMA,
  buildStrengthScorecardModel,
  drawStrengthScorecard,
  exportStrengthScorecardJson,
  exportStrengthScorecardPng,
  serializeStrengthScorecardJson,
  type StrengthScorecardModel,
} from '../strength-scorecard-png';

const share = vi.hoisted(() => ({
  saveBlobApk: vi.fn(async (_name: string, _blob: Blob): Promise<ApkShareOutcome> => 'saved'),
  saveTextFileApk: vi.fn(async (_name: string, _text: string, _mime?: string): Promise<ApkShareOutcome> => 'saved'),
}));

vi.mock('../../../../core/apk-share', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../core/apk-share')>();
  return { ...actual, ...share };
});

const EMPTY_PROFILE: StrengthProfileLike = {
  hasData: false,
  score: null,
  classLabel: '-',
  symmetry: null,
  parts: [],
  patternScores: [],
  extraLifts: [],
  weakPoints: [],
  ratios: [],
  total: 0,
  dots: 0,
  wilks: 0,
  ipfgl: 0,
  methodology: '',
  sources: [],
  disclaimer: '',
};

const FULL_PROFILE: StrengthProfileLike = {
  hasData: true,
  score: 78,
  classLabel: 'Продвинутый',
  symmetry: 92.5,
  parts: [
    { exercise: 'Присед', oneRM: 180, percentile: 82, level: 'Продвинутый' },
    { exercise: 'Жим лёжа', oneRM: 120, percentile: 64, level: 'Средний' },
    { exercise: 'Становая тяга', oneRM: 220, percentile: 74, level: 'Продвинутый' },
    { exercise: 'Жим стоя', oneRM: 60, percentile: 58, level: 'Средний' },
    { exercise: 'Тяга штанги в наклоне', oneRM: 100, percentile: 55, level: 'Средний' },
  ],
  patternScores: [
    {
      pattern: 'squat',
      label: 'Присед',
      score: 82,
      lifts: [{ exercise: 'squat', label: 'Присед' }],
      scoredLifts: ['squat'],
      unscoredLifts: [],
      relativeStrength: 2.2,
    },
    {
      pattern: 'pull',
      label: 'Тяга (pull)',
      score: null,
      lifts: [{ exercise: 'pullup', label: 'Подтягивания' }],
      scoredLifts: [],
      unscoredLifts: ['pullup'],
      relativeStrength: 1.1,
    },
  ],
  extraLifts: [],
  weakPoints: [
    {
      exercise: 'Жим лёжа',
      reason: 'Отстаёт от приседа и тяги',
      deficitPct: 12.5,
      fixes: ['Добавить объём жимов'],
    },
    { exercise: 'Жим стоя', reason: 'Ниже диапазона', deficitPct: 8, fixes: [] },
    { exercise: 'Тяга в наклоне', reason: 'Отстаёт от тяги', deficitPct: 6.2, fixes: [] },
    { exercise: 'Четвёртая точка', reason: 'Не должна попасть в карточку', deficitPct: 4, fixes: [] },
  ],
  ratios: [],
  total: 480,
  dots: 312.4,
  wilks: 345.6,
  ipfgl: 89.1,
  methodology: 'Оценка по 1ПМ и перцентилям.',
  sources: ['OpenPowerlifting'],
  disclaimer: 'Не является медицинской рекомендацией и не заменяет консультацию врача.',
};

function makeCtx(): { ctx: CanvasRenderingContext2D; texts: string[]; rects: number[][] } {
  const texts: string[] = [];
  const rects: number[][] = [];
  const ctx = {
    textAlign: 'left',
    textBaseline: 'alphabetic',
    fillStyle: '#000',
    font: '10px sans-serif',
    save: () => {},
    restore: () => {},
    fillRect: (x: number, y: number, w: number, h: number) => {
      rects.push([x, y, w, h]);
    },
    fillText: (text: string) => {
      texts.push(String(text));
    },
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, texts, rects };
}

let getContextSpy: ReturnType<typeof vi.spyOn> | null = null;
let toBlobSpy: ReturnType<typeof vi.spyOn> | null = null;
let lastTexts: string[] = [];

function mockCanvas(opts?: { nullContext?: boolean; nullBlob?: boolean; throwingBlob?: boolean }): void {
  const { ctx, texts } = makeCtx();
  lastTexts = texts;
  getContextSpy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(opts?.nullContext ? null : ctx);
  toBlobSpy = vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((cb: BlobCallback) => {
    if (opts?.throwingBlob) throw new Error('canvas недоступен');
    cb(opts?.nullBlob ? null : new Blob(['png-bytes'], { type: 'image/png' }));
  });
}

beforeEach(() => {
  share.saveBlobApk.mockClear();
  share.saveTextFileApk.mockClear();
});

afterEach(() => {
  getContextSpy?.mockRestore();
  toBlobSpy?.mockRestore();
  getContextSpy = null;
  toBlobSpy = null;
  vi.clearAllMocks();
});

describe('strength-scorecard-png — модель', () => {
  it('пустой профиль честно показывает «—», пустые части и дефолтный дисклеймер', () => {
    const model = buildStrengthScorecardModel(EMPTY_PROFILE, '2026-12-30');
    expect(model.title).toBe('Профиль силы');
    expect(model.date).toBe('30.12.2026');
    expect(model.score).toBe('—');
    expect(model.classLabel).toBe('—');
    expect(model.symmetry).toBe('—');
    expect(model.total).toBe('—');
    expect(model.dots).toBe('—');
    expect(model.wilks).toBe('—');
    expect(model.ipfgl).toBe('—');
    expect(model.parts).toEqual([]);
    expect(model.patternsLine).toBe('—');
    expect(model.weakPoints).toEqual(['Нет данных для профиля']);
    expect(model.disclaimer).toBe('Ориентационная оценка, не диагноз');
    expect(model.footnote).toContain('Health Engine');
    expect(JSON.stringify(model)).not.toMatch(/NaN|Infinity|undefined/);
  });

  it('заполненный профиль форматирует числа как текстовая карточка и режет слабые точки до 3', () => {
    const model = buildStrengthScorecardModel(FULL_PROFILE, '2026-12-30');
    expect(model.score).toBe('78');
    expect(model.classLabel).toBe('Продвинутый');
    expect(model.symmetry).toBe('92,5%');
    expect(model.total).toBe('480');
    expect(model.dots).toBe('312,4');
    expect(model.wilks).toBe('345,6');
    expect(model.ipfgl).toBe('89,1');
    expect(model.parts[0]).toEqual({
      name: 'Присед',
      line: '1ПМ 180 кг · перцентиль 82 · Продвинутый',
    });
    expect(model.parts.length).toBe(5);
    expect(model.patternsLine).toContain('Присед: 82 / 100 (Присед, 2,2×BW)');
    expect(model.patternsLine).toContain('Тяга (pull): нет норматива — не входит в счёт (Подтягивания, 1,1×BW)');
    expect(model.weakPoints.length).toBe(3);
    expect(model.weakPoints[0]).toBe('Жим лёжа: Отстаёт от приседа и тяги (дефицит 12,5%)');
    expect(model.weakPoints.join(' ')).not.toContain('Четвёртая точка');
    expect(model.disclaimer).toBe(FULL_PROFILE.disclaimer);
  });

  it('без слабых точек пишет «Слабых точек по порогам нет»; кривые даты не ломают модель', () => {
    const noWeak = buildStrengthScorecardModel({ ...FULL_PROFILE, weakPoints: [] }, '');
    expect(noWeak.weakPoints).toEqual(['Слабых точек по порогам нет']);
    expect(noWeak.date).toBe('—');
    const rawDate = buildStrengthScorecardModel(FULL_PROFILE, 'не-дата');
    expect(rawDate.date).toBe('не-дата');
    const short = buildStrengthScorecardModel({ ...FULL_PROFILE, symmetry: 100 }, '2026-01-05');
    expect(short.symmetry).toBe('100%');
    expect(short.date).toBe('05.01.2026');
  });
});

describe('strength-scorecard-png — Canvas 2D', () => {
  it('рисует на 2D-контексте ключевые строки карточки без исключений', () => {
    const { ctx, texts, rects } = makeCtx();
    drawStrengthScorecard(ctx, buildStrengthScorecardModel(FULL_PROFILE, '2026-12-30'), 1080, 1350);
    expect(texts).toContain('HEALTH ENGINE · СИЛА');
    expect(texts).toContain('Профиль силы');
    expect(texts).toContain('Дата: 30.12.2026');
    expect(texts).toContain('78');
    expect(texts).toContain('/ 100');
    expect(texts).toContain('Продвинутый');
    expect(texts).toContain('92,5%');
    expect(texts).toContain('480 кг');
    expect(texts).toContain('312,4');
    expect(texts).toContain('345,6');
    expect(texts).toContain('89,1');
    expect(texts.some((t) => t.includes('Присед: 1ПМ 180 кг · перцентиль 82 · Продвинутый'))).toBe(true);
    expect(texts.some((t) => t.includes('… ещё 1'))).toBe(true);
    expect(texts.some((t) => t.includes('Присед: 82 / 100'))).toBe(true);
    expect(texts.some((t) => t.includes('• Жим лёжа: Отстаёт от приседа и тяги (дефицит 12,5%)'))).toBe(true);
    expect(texts).toContain(FULL_PROFILE.disclaimer);
    expect(texts.some((t) => t.includes('Health Engine'))).toBe(true);
    expect(rects.length).toBeGreaterThan(5);
    expect(rects.some((r) => r[2] === 1080 && r[3] === 1350)).toBe(true);
  });

  it('пустая модель и нестандартный размер рисуются с «—» и без исключений', () => {
    const { ctx, texts } = makeCtx();
    drawStrengthScorecard(ctx, buildStrengthScorecardModel(EMPTY_PROFILE, '2026-12-30'), 540, 675);
    expect(texts).toContain('—');
    expect(texts.some((t) => t.includes('Нет данных для профиля'))).toBe(true);
    expect(texts).toContain('Ориентационная оценка, не диагноз');
    expect(() => drawStrengthScorecard(ctx, {} as StrengthScorecardModel)).not.toThrow();
  });
});

describe('strength-scorecard-png — JSON', () => {
  it('сериализует схему he.strength.scorecard стабильно и переживает лишние поля', () => {
    const noisy = {
      ...FULL_PROFILE,
      noise: { b: 2, a: Number.NaN },
      unstable: () => 1,
    };
    const opts = { exportedAt: '2026-12-30T10:00:00.000Z' };
    const a = serializeStrengthScorecardJson(noisy, opts);
    const b = serializeStrengthScorecardJson(noisy, opts);
    expect(a).toBe(b);
    const parsed = JSON.parse(a);
    expect(parsed.schema).toBe(STRENGTH_SCORECARD_SCHEMA);
    expect(parsed.schema).toBe('he.strength.scorecard');
    expect(parsed.version).toBe(1);
    expect(parsed.exportedAt).toBe('2026-12-30T10:00:00.000Z');
    expect(parsed.profile.score).toBe(78);
    expect(parsed.profile.parts.length).toBe(5);
    expect(parsed.profile.noise).toEqual({ a: null, b: 2 });
    expect(parsed.profile.unstable).toBeUndefined();
    expect(Object.keys(parsed)).toEqual(['exportedAt', 'profile', 'schema', 'version']);
  });
});

describe('strength-scorecard-png — экспорт через apk-share', () => {
  it('PNG: canvas 1080×1350 → toBlob image/png → saveBlobApk с именем по дате', async () => {
    mockCanvas();
    const outcome = await exportStrengthScorecardPng(FULL_PROFILE);
    expect(outcome).toBe('saved');
    expect(lastTexts).toContain('Профиль силы');
    expect(share.saveBlobApk).toHaveBeenCalledTimes(1);
    const [name, blob] = share.saveBlobApk.mock.calls[0];
    expect(name).toBe(`strength_scorecard_${localIsoDate()}.png`);
    expect(blob).toBeInstanceOf(Blob);
    expect(blob.type).toBe('image/png');
    expect(share.saveTextFileApk).not.toHaveBeenCalled();
  });

  it('PNG: своё имя получает .png, а пустое имя падает на дату', async () => {
    mockCanvas();
    await exportStrengthScorecardPng(FULL_PROFILE, 'МояКарточка');
    expect(share.saveBlobApk.mock.calls[0][0]).toBe('МояКарточка.png');
    await exportStrengthScorecardPng(FULL_PROFILE, 'already.PNG');
    expect(share.saveBlobApk.mock.calls[1][0]).toBe('already.PNG');
    await exportStrengthScorecardPng(FULL_PROFILE, '   ');
    expect(share.saveBlobApk.mock.calls[2][0]).toBe(`strength_scorecard_${localIsoDate()}.png`);
  });

  it('PNG: нет 2D-контекста, пустой blob или исключение toBlob → честный failed без throw', async () => {
    mockCanvas({ nullContext: true });
    expect(await exportStrengthScorecardPng(FULL_PROFILE)).toBe('failed');
    expect(share.saveBlobApk).not.toHaveBeenCalled();
    getContextSpy?.mockRestore();
    toBlobSpy?.mockRestore();

    mockCanvas({ nullBlob: true });
    expect(await exportStrengthScorecardPng(FULL_PROFILE)).toBe('failed');
    expect(share.saveBlobApk).not.toHaveBeenCalled();
    getContextSpy?.mockRestore();
    toBlobSpy?.mockRestore();

    mockCanvas({ throwingBlob: true });
    expect(await exportStrengthScorecardPng(FULL_PROFILE)).toBe('failed');
    expect(share.saveBlobApk).not.toHaveBeenCalled();
  });

  it('PNG: исход saveBlobApk=failed возвращается как failed', async () => {
    mockCanvas();
    share.saveBlobApk.mockResolvedValueOnce('failed');
    expect(await exportStrengthScorecardPng(FULL_PROFILE)).toBe('failed');
  });

  it('JSON: сохраняет strength_scorecard_<дата>.json с application/json и схемой', async () => {
    const outcome = await exportStrengthScorecardJson(FULL_PROFILE);
    expect(outcome).toBe('saved');
    expect(share.saveTextFileApk).toHaveBeenCalledTimes(1);
    const [name, text, mime] = share.saveTextFileApk.mock.calls[0];
    expect(name).toBe(`strength_scorecard_${localIsoDate()}.json`);
    expect(mime).toBe('application/json;charset=utf-8');
    const parsed = JSON.parse(text);
    expect(parsed.schema).toBe('he.strength.scorecard');
    expect(parsed.version).toBe(1);
    expect(typeof parsed.exportedAt).toBe('string');
    expect(Number.isFinite(new Date(parsed.exportedAt).getTime())).toBe(true);
    expect(parsed.profile.hasData).toBe(true);
    expect(parsed.profile.total).toBe(480);
  });

  it('JSON: failed от saveTextFileApk доходит до вызывающего', async () => {
    share.saveTextFileApk.mockResolvedValueOnce('failed');
    expect(await exportStrengthScorecardJson(FULL_PROFILE)).toBe('failed');
  });
});
