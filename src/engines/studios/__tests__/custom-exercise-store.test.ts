import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CUSTOM_EXERCISES_EXPORT_FORMAT,
  CUSTOM_EXERCISES_EXPORT_VERSION,
  CUSTOM_EXERCISES_KEY,
  MAX_CUSTOM_EXERCISES_EXPORT_BYTES,
  deleteCustomExercise,
  exportCustomExercises,
  importCustomExercises,
  isCustomExercisesExportWithinLimit,
  loadCustomExercises,
  normalizeMediaDataUrl,
  parseCustomExercisesExport,
  saveCustomExercise,
  serializeCustomExercisesExport,
  stripImageMetadata,
  stripImageTargetMime,
  updateCustomExercise,
} from '../custom-exercise-store';

const PNG = 'data:image/png;base64,iVBORw0KGgo=';
const JPEG = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
const WEBP = 'data:image/webp;base64,UklGRg==';
const GIF = 'data:image/gif;base64,R0lGODlhAQABAAAAACw=';
const MP4 = 'data:video/mp4;base64,AAAAIGZ0eXBpc29t';

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('custom-exercise-store — load/save', () => {
  it('пустое хранилище → []', () => {
    expect(loadCustomExercises()).toEqual([]);
  });

  it('saveCustomExercise сохраняет нормализованную запись с id, таймстемпами и медиа null', () => {
    const list = saveCustomExercise({
      name: '  Мой жим  ',
      primaryMuscles: ['chest', ' chest ', 'triceps'],
      secondaryMuscles: ['shoulders', 42 as unknown as string],
      equipment: ' barbell ',
      pattern: ' horizontal_push ',
      mechanic: 'compound',
      notes: ' заметка ',
    });
    expect(list).toHaveLength(1);
    const ex = list[0];
    expect(ex.id).toMatch(/^custom_[a-z0-9]+_\d+$/);
    expect(ex.name).toBe('Мой жим');
    expect(ex.primaryMuscles).toEqual(['chest', 'triceps']);
    expect(ex.secondaryMuscles).toEqual(['shoulders']);
    expect(ex.equipment).toBe('barbell');
    expect(ex.pattern).toBe('horizontal_push');
    expect(ex.mechanic).toBe('compound');
    expect(ex.notes).toBe('заметка');
    expect(ex.media).toBeNull();
    expect(Number.isFinite(Date.parse(ex.createdAt))).toBe(true);
    expect(ex.updatedAt).toBe(ex.createdAt);
    expect(loadCustomExercises()).toEqual(list);
  });

  it('пустое или пробельное название отклоняется — список не меняется', () => {
    const before = saveCustomExercise({ name: 'Первый' });
    expect(saveCustomExercise({ name: '   ' })).toEqual(before);
    expect(saveCustomExercise({ name: '' })).toEqual(before);
    expect(loadCustomExercises()).toHaveLength(1);
  });

  it('одинаковые названия разрешены, id уникальны даже в одну миллисекунду', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T10:00:00.000Z'));
    const first = saveCustomExercise({ name: 'Same' });
    const second = saveCustomExercise({ name: 'Same' });
    expect(second).toHaveLength(2);
    expect(second[0].name).toBe('Same');
    expect(second[1].name).toBe('Same');
    expect(second[1].id).not.toBe(second[0].id);
    expect(first[0].id).not.toBe(second[1].id);
  });

  it('save с существующим id обновляет запись, сохраняя createdAt', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T10:00:00.000Z'));
    const [ex] = saveCustomExercise({ name: 'Old', primaryMuscles: ['chest'], equipment: 'barbell' });
    vi.setSystemTime(new Date('2026-01-01T11:00:00.000Z'));
    const next = saveCustomExercise({ id: ex.id, name: 'New', equipment: 'dumbbell' });
    expect(next).toHaveLength(1);
    expect(next[0].id).toBe(ex.id);
    expect(next[0].name).toBe('New');
    expect(next[0].equipment).toBe('dumbbell');
    expect(next[0].primaryMuscles).toEqual(['chest']);
    expect(next[0].createdAt).toBe('2026-01-01T10:00:00.000Z');
    expect(next[0].updatedAt).toBe('2026-01-01T11:00:00.000Z');
  });
});

describe('custom-exercise-store — update/delete', () => {
  it('updateCustomExercise меняет поля, сохраняет id/createdAt и не трогает чужие записи', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-02-01T08:00:00.000Z'));
    const initial = saveCustomExercise({
      name: 'Old',
      primaryMuscles: ['chest'],
      equipment: 'barbell',
      notes: 'n1',
    });
    saveCustomExercise({ name: 'Keep' });
    const id = initial[0].id;
    vi.setSystemTime(new Date('2026-02-01T09:30:00.000Z'));

    const next = updateCustomExercise(id, {
      name: 'New',
      equipment: 'dumbbell',
      primaryMuscles: ['back', 'lats'],
      mechanic: 'isolation',
    });
    expect(next).toHaveLength(2);
    const upd = next.find((e) => e.id === id)!;
    expect(upd.name).toBe('New');
    expect(upd.equipment).toBe('dumbbell');
    expect(upd.primaryMuscles).toEqual(['back', 'lats']);
    expect(upd.mechanic).toBe('isolation');
    expect(upd.notes).toBe('n1');
    expect(upd.createdAt).toBe('2026-02-01T08:00:00.000Z');
    expect(upd.updatedAt).toBe('2026-02-01T09:30:00.000Z');
    expect(next.find((e) => e.id !== id)?.name).toBe('Keep');
    expect(loadCustomExercises()).toEqual(next);
  });

  it('update неизвестного id → без изменений; пустое имя не затирает прежнее', () => {
    const list = saveCustomExercise({ name: 'Старое' });
    const id = list[0].id;
    expect(updateCustomExercise('missing', { name: 'X' })).toEqual(list);
    const next = updateCustomExercise(id, { name: '   ' });
    expect(next[0].name).toBe('Старое');
  });

  it('deleteCustomExercise удаляет по id, неизвестный id безопасен', () => {
    const a = saveCustomExercise({ name: 'A' })[0];
    const b = saveCustomExercise({ name: 'B' })[1];
    expect(deleteCustomExercise('missing').map((e) => e.id)).toEqual([a.id, b.id]);
    expect(deleteCustomExercise(a.id).map((e) => e.id)).toEqual([b.id]);
    expect(deleteCustomExercise(b.id)).toEqual([]);
    expect(loadCustomExercises()).toEqual([]);
  });

  it('ошибки localStorage (запрет/квота) не роняют чтение и запись', () => {
    vi.spyOn(localStorage, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(loadCustomExercises()).toEqual([]);
    expect(exportCustomExercises()).toBe('[]');
    vi.restoreAllMocks();

    vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    const saved = saveCustomExercise({ name: 'NoPersist' });
    expect(saved).toHaveLength(1);
    expect(saved[0].name).toBe('NoPersist');
  });
});

describe('custom-exercise-store — медиа', () => {
  it('normalizeMediaDataUrl принимает png/jpeg/webp/gif/mp4 и вырезает пробелы', () => {
    expect(normalizeMediaDataUrl(PNG)).toBe(PNG);
    expect(normalizeMediaDataUrl('  data:image/jpeg;base64, /9j/4AAQ \n SkZJRg==  ')).toBe(
      'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
    );
    const webp = 'data:image/webp;base64,UklGRg==';
    expect(normalizeMediaDataUrl(webp)).toBe(webp);
    expect(normalizeMediaDataUrl(GIF)).toBe(GIF);
    expect(normalizeMediaDataUrl(MP4)).toBe(MP4);
  });

  it('normalizeMediaDataUrl проверяет kind на совместимость', () => {
    expect(normalizeMediaDataUrl(PNG, 'image')).toBe(PNG);
    expect(normalizeMediaDataUrl(PNG, 'gif')).toBeNull();
    expect(normalizeMediaDataUrl(GIF, 'gif')).toBe(GIF);
    expect(normalizeMediaDataUrl(GIF, 'image')).toBe(GIF);
    expect(normalizeMediaDataUrl(MP4, 'video')).toBe(MP4);
    expect(normalizeMediaDataUrl(MP4, 'image')).toBeNull();
    expect(normalizeMediaDataUrl(PNG, 'video')).toBeNull();
  });

  it('отклоняет внешние URL, не-base64, SVG, jpg-алиас, мусор и пустой payload', () => {
    expect(normalizeMediaDataUrl('')).toBeNull();
    expect(normalizeMediaDataUrl('https://example.com/a.png')).toBeNull();
    expect(normalizeMediaDataUrl('javascript:alert(1)')).toBeNull();
    expect(normalizeMediaDataUrl('data:image/svg+xml;base64,PHN2Zz4=')).toBeNull();
    expect(normalizeMediaDataUrl('data:image/png,notbase64')).toBeNull();
    expect(normalizeMediaDataUrl('data:text/plain;base64,SGVsbG8=')).toBeNull();
    expect(normalizeMediaDataUrl('data:image/jpg;base64,AAAA')).toBeNull();
    expect(normalizeMediaDataUrl('data:image/png;base64,')).toBeNull();
    expect(normalizeMediaDataUrl('data:image/png;base64,***')).toBeNull();
  });

  it('ограничение 2 000 000 символов: ровно лимит — ок, на 1 символ больше — null', () => {
    const prefix = 'data:image/png;base64,';
    const exact = prefix + 'A'.repeat(2_000_000 - prefix.length);
    expect(exact).toHaveLength(2_000_000);
    expect(normalizeMediaDataUrl(exact)).not.toBeNull();
    expect(normalizeMediaDataUrl(`${exact}A`)).toBeNull();
  });

  it('save определяет kind по MIME, невалидное медиа сбрасывает в null, update умеет очистить', () => {
    const gif = saveCustomExercise({
      name: 'GIF',
      media: { dataUrl: GIF, kind: 'image', addedAt: '2026-01-01T00:00:00.000Z' },
    }).find((e) => e.name === 'GIF')!;
    expect(gif.media).toEqual({
      dataUrl: GIF,
      kind: 'gif',
      addedAt: '2026-01-01T00:00:00.000Z',
    });

    const bad = saveCustomExercise({
      name: 'BadMedia',
      media: { dataUrl: 'https://evil.example/a.png', kind: 'image', addedAt: '' },
    }).find((e) => e.name === 'BadMedia')!;
    expect(bad.media).toBeNull();

    const video = saveCustomExercise({
      name: 'Video',
      media: { dataUrl: MP4, kind: 'video', addedAt: '2026-01-02T00:00:00.000Z' },
    }).find((e) => e.name === 'Video')!;
    expect(video.media?.kind).toBe('video');

    const cleared = updateCustomExercise(video.id, { media: null });
    expect(cleared.find((e) => e.id === video.id)?.media).toBeNull();
  });
});

describe('custom-exercise-store — импорт/экспорт', () => {
  it('export → clear → import: полный round-trip с сохранением id, полей, медиа и дат', () => {
    saveCustomExercise({
      name: 'Round 1',
      primaryMuscles: ['chest'],
      equipment: 'barbell',
      pattern: 'push',
      mechanic: 'compound',
      notes: 'note',
    });
    saveCustomExercise({
      name: 'Round 2',
      primaryMuscles: ['lats'],
      equipment: 'cable',
      media: { dataUrl: PNG, kind: 'image', addedAt: '2026-01-01T00:00:00.000Z' },
    });
    const exported = exportCustomExercises();
    const parsed = JSON.parse(exported) as unknown[];
    expect(Array.isArray(parsed)).toBe(true);
    expect(parsed).toHaveLength(2);

    localStorage.clear();
    const imported = importCustomExercises(exported);
    expect(imported.added).toBe(2);
    expect(imported.skipped).toBe(0);
    expect(imported.errors).toEqual([]);
    expect(imported.exercises).toEqual(parsed);
    expect(loadCustomExercises()).toEqual(parsed);
  });

  it('повторный импорт тех же записей пропускает дубликаты по id', () => {
    saveCustomExercise({ name: 'One' });
    saveCustomExercise({ name: 'Two' });
    const exported = exportCustomExercises();
    const again = importCustomExercises(exported);
    expect(again.added).toBe(0);
    expect(again.skipped).toBe(2);
    expect(again.errors).toEqual([]);
    expect(again.exercises).toHaveLength(2);
  });

  it('принимает { exercises }, генерирует id без id, пропускает невалидные с ошибками', () => {
    const payload = {
      exercises: [
        { name: 'Imported No Id', primaryMuscles: ['back'], equipment: 'cable' },
        { id: 'fixed_1', name: 'Fixed', equipment: 'barbell' },
        { id: 'fixed_2', name: '   ' },
        null,
        'x',
      ],
    };
    const res = importCustomExercises(JSON.stringify(payload));
    expect(res.added).toBe(2);
    expect(res.skipped).toBe(3);
    expect(res.errors).toHaveLength(3);
    const noId = res.exercises.find((e) => e.name === 'Imported No Id')!;
    expect(noId.id).toMatch(/^custom_/);
    expect(res.exercises.find((e) => e.id === 'fixed_1')?.name).toBe('Fixed');
    expect(loadCustomExercises()).toHaveLength(2);

    const dup = importCustomExercises(
      JSON.stringify([
        { id: 'fixed_1', name: 'Дубликат' },
        { id: 'fixed_3', name: 'Новое' },
      ]),
    );
    expect(dup.added).toBe(1);
    expect(dup.skipped).toBe(1);
    expect(dup.exercises).toHaveLength(3);
    expect(dup.exercises.find((e) => e.id === 'fixed_1')?.name).toBe('Fixed');
  });

  it('битый JSON и неверная структура возвращают ошибку и не меняют хранилище', () => {
    saveCustomExercise({ name: 'Keep' });
    const bad = importCustomExercises('{not json');
    expect(bad.added).toBe(0);
    expect(bad.skipped).toBe(0);
    expect(bad.errors).toHaveLength(1);
    expect(bad.exercises).toHaveLength(1);
    expect(loadCustomExercises()).toHaveLength(1);

    const wrong = importCustomExercises(JSON.stringify({ foo: 1 }));
    expect(wrong.added).toBe(0);
    expect(wrong.errors).toHaveLength(1);
    expect(wrong.exercises).toHaveLength(1);
  });
});

describe('custom-exercise-store — очистка метаданных фото (EXIF/GPS)', () => {
  class FakeImage {
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    naturalWidth = 4;
    naturalHeight = 4;
    width = 4;
    height = 4;
    private currentSrc = '';
    get src(): string {
      return this.currentSrc;
    }
    set src(value: string) {
      this.currentSrc = value;
      if (!value) return;
      Promise.resolve().then(() => this.onload?.());
    }
  }

  const installCanvas = (encoded: string) => {
    const drawImage = vi.fn();
    const ctx = { drawImage } as unknown as CanvasRenderingContext2D;
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx);
    const toDataURL = vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue(encoded);
    return { toDataURL, drawImage };
  };

  it('stripImageTargetMime: PNG → PNG, JPEG/WebP → JPEG, GIF/видео/мусор → null', () => {
    expect(stripImageTargetMime(PNG)).toBe('image/png');
    expect(stripImageTargetMime(JPEG)).toBe('image/jpeg');
    expect(stripImageTargetMime(WEBP)).toBe('image/jpeg');
    expect(stripImageTargetMime(GIF)).toBeNull();
    expect(stripImageTargetMime(MP4)).toBeNull();
    expect(stripImageTargetMime('https://example.com/a.png')).toBeNull();
    expect(stripImageTargetMime('')).toBeNull();
  });

  it('в jsdom (canvas/Image недоступны) возвращает исходник как есть и stripped: false', async () => {
    expect(await stripImageMetadata(PNG)).toEqual({ dataUrl: PNG, stripped: false });
    expect(await stripImageMetadata(JPEG)).toEqual({ dataUrl: JPEG, stripped: false });
    expect(await stripImageMetadata(GIF)).toEqual({ dataUrl: GIF, stripped: false });
    expect(await stripImageMetadata(MP4)).toEqual({ dataUrl: MP4, stripped: false });
    expect(await stripImageMetadata('not-a-data-url')).toEqual({ dataUrl: 'not-a-data-url', stripped: false });
  });

  it('PNG перекодируется через canvas в PNG: data URL меняется, stripped: true', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 TestWebView');
    vi.stubGlobal('Image', FakeImage);
    const clean = 'data:image/png;base64,Q0xFQU5fUE5H';
    const { toDataURL, drawImage } = installCanvas(clean);

    const res = await stripImageMetadata(PNG);
    expect(res).toEqual({ dataUrl: clean, stripped: true });
    expect(res.dataUrl).not.toBe(PNG);
    expect(toDataURL).toHaveBeenCalledWith('image/png');
    expect(drawImage).toHaveBeenCalledTimes(1);
  });

  it('JPEG и WebP перекодируются в JPEG 0.9', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 TestWebView');
    vi.stubGlobal('Image', FakeImage);
    const clean = 'data:image/jpeg;base64,Q0xFQU4tSlBH';
    const { toDataURL } = installCanvas(clean);

    expect(await stripImageMetadata(JPEG)).toEqual({ dataUrl: clean, stripped: true });
    expect(toDataURL).toHaveBeenCalledWith('image/jpeg', 0.9);
    toDataURL.mockClear();
    expect(await stripImageMetadata(WEBP)).toEqual({ dataUrl: clean, stripped: true });
    expect(toDataURL).toHaveBeenCalledWith('image/jpeg', 0.9);
  });

  it('без 2d-контекста (старый WebView) — исходник и stripped: false', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 OldWebView');
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    expect(await stripImageMetadata(PNG)).toEqual({ dataUrl: PNG, stripped: false });
  });

  it('ошибка декодирования Image — исходник и stripped: false', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 TestWebView');
    class FailingImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_value: string) {
        Promise.resolve().then(() => this.onerror?.());
      }
    }
    vi.stubGlobal('Image', FailingImage);
    installCanvas('data:image/png;base64,Q0xFQU5fUE5H');
    expect(await stripImageMetadata(PNG)).toEqual({ dataUrl: PNG, stripped: false });
  });
});

describe('custom-exercise-store — строгий экспорт/импорт v1', () => {
  it('serializeCustomExercisesExport: конверт format/version со всеми упражнениями', () => {
    saveCustomExercise({ name: 'One', primaryMuscles: ['chest'], equipment: 'barbell' });
    saveCustomExercise({ name: 'Two' });
    const json = serializeCustomExercisesExport();
    const parsed = JSON.parse(json) as {
      format: string;
      version: number;
      exportedAt: string;
      exercises: Array<{ name: string }>;
    };
    expect(parsed.format).toBe(CUSTOM_EXERCISES_EXPORT_FORMAT);
    expect(parsed.version).toBe(CUSTOM_EXERCISES_EXPORT_VERSION);
    expect(Number.isFinite(Date.parse(parsed.exportedAt))).toBe(true);
    expect(parsed.exercises).toHaveLength(2);
    expect(parsed.exercises.map((e) => e.name)).toEqual(['One', 'Two']);
    expect(isCustomExercisesExportWithinLimit(json)).toBe(true);
  });

  it('валидный конверт → новые id, поля и медиа сохранены', () => {
    const payload = {
      format: 'he_custom_exercises',
      version: 1,
      exercises: [
        {
          id: 'orig_id_1',
          name: '  Жим лёжа  ',
          primaryMuscles: ['chest'],
          secondaryMuscles: ['triceps'],
          equipment: 'barbell',
          pattern: 'push',
          mechanic: 'compound',
          notes: 'заметка',
          createdAt: '2025-01-01T00:00:00.000Z',
          updatedAt: '2025-01-01T00:00:00.000Z',
        },
        {
          id: 'orig_id_2',
          name: 'Тяга',
          primaryMuscles: ['lats'],
          equipment: 'cable',
          media: { dataUrl: PNG, kind: 'image', addedAt: '2026-01-01T00:00:00.000Z' },
        },
      ],
    };
    const res = parseCustomExercisesExport(JSON.stringify(payload));
    expect(res).toEqual({ ok: true, added: 2, skipped: 0 });
    const stored = loadCustomExercises();
    expect(stored).toHaveLength(2);
    expect(stored[0].name).toBe('Жим лёжа');
    expect(stored[0].id).not.toBe('orig_id_1');
    expect(stored[0].id).toMatch(/^custom_/);
    expect(stored[0].primaryMuscles).toEqual(['chest']);
    expect(stored[0].mechanic).toBe('compound');
    expect(stored[1].id).not.toBe('orig_id_2');
    expect(stored[1].media?.dataUrl).toBe(PNG);
    expect(stored[1].media?.kind).toBe('image');
  });

  it('принимает устаревший плоский массив из exportCustomExercises', () => {
    saveCustomExercise({ name: 'Legacy', primaryMuscles: ['back'], equipment: 'cable' });
    const legacy = exportCustomExercises();
    localStorage.clear();
    const res = parseCustomExercisesExport(legacy);
    expect(res).toEqual({ ok: true, added: 1, skipped: 0 });
    expect(loadCustomExercises()[0].name).toBe('Legacy');
  });

  it('дубли по названию (регистр/ё) пропускаются — и против хранилища, и внутри файла', () => {
    saveCustomExercise({ name: 'Жим Лёжа' });
    const res = parseCustomExercisesExport(
      JSON.stringify([{ name: '  жим лежа ' }, { name: 'Новое' }, { name: 'новое' }]),
    );
    expect(res).toEqual({ ok: true, added: 1, skipped: 2 });
    expect(loadCustomExercises().map((e) => e.name)).toEqual(['Жим Лёжа', 'Новое']);
  });

  it('битый JSON/формат/записи отклоняются с русской ошибкой, хранилище не меняется', () => {
    saveCustomExercise({ name: 'Keep' });
    const before = loadCustomExercises();
    const cases: Array<[string, RegExp]> = [
      ['{bad', /Некорректный JSON/],
      ['   ', /пустой/],
      [JSON.stringify({ foo: 1 }), /формат/],
      [JSON.stringify({ format: 'other', version: 1, exercises: [] }), /формат/],
      [JSON.stringify({ format: 'he_custom_exercises', version: 2, exercises: [] }), /формат/],
      [JSON.stringify({ format: 'he_custom_exercises', version: 1 }), /exercises/],
      [JSON.stringify({ format: 'he_custom_exercises', version: 1, exercises: [] }), /нет упражнений/],
      [JSON.stringify([null]), /объект/],
      [JSON.stringify([{ name: '   ' }]), /пустое название/],
      [JSON.stringify([{ name: 'X', primaryMuscles: 'chest' }]), /primaryMuscles/],
      [JSON.stringify([{ name: 'X', secondaryMuscles: [1] }]), /secondaryMuscles/],
      [JSON.stringify([{ name: 'X', equipment: 42 }]), /equipment/],
      [JSON.stringify([{ name: 'X', mechanic: 'weird' }]), /mechanic/],
      [JSON.stringify([{ name: 'X', media: { dataUrl: 'https://evil.example/a.png' } }]), /медиа/],
      [JSON.stringify([{ name: 'X', media: 'png' }]), /медиа/],
    ];
    for (const [text, re] of cases) {
      const res = parseCustomExercisesExport(text);
      expect(res.ok, text.slice(0, 48)).toBe(false);
      if (!res.ok) expect(res.error).toMatch(re);
      expect(loadCustomExercises()).toEqual(before);
    }
  });

  it('ошибка записи localStorage при импорте (квота) → ok:false, хранилище не меняется', () => {
    saveCustomExercise({ name: 'Keep' });
    const before = loadCustomExercises();
    const setItemSpy = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    const res = parseCustomExercisesExport(JSON.stringify([{ name: 'Новое' }]));
    expect(res).toEqual({ ok: false, error: 'Не удалось сохранить: хранилище переполнено' });
    setItemSpy.mockRestore();
    expect(loadCustomExercises()).toEqual(before);
  });

  it('молчаливая потеря записи (read-back mismatch) → ok:false, прежнее значение сохранено', () => {
    saveCustomExercise({ name: 'Keep' });
    const realSet = localStorage.setItem.bind(localStorage);
    const realGet = localStorage.getItem.bind(localStorage);
    let dropped = false;
    vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      // Первая запись импорта молча теряется (WebView при переполнении квоты).
      if (key === CUSTOM_EXERCISES_KEY && !dropped) {
        dropped = true;
        return;
      }
      realSet(key, value);
    });
    const res = parseCustomExercisesExport(JSON.stringify([{ name: 'Новое' }]));
    expect(res).toEqual({ ok: false, error: 'Не удалось сохранить: хранилище переполнено' });
    const raw = realGet(CUSTOM_EXERCISES_KEY) || '[]';
    expect(JSON.parse(raw).map((e: { name: string }) => e.name)).toEqual(['Keep']);
  });

  it('лимит 1 МБ: большой файл отклоняется без изменения хранилища', () => {
    saveCustomExercise({ name: 'Keep' });
    const big = JSON.stringify([{ name: 'X', notes: 'a'.repeat(MAX_CUSTOM_EXERCISES_EXPORT_BYTES) }]);
    const res = parseCustomExercisesExport(big);
    expect(res).toEqual({ ok: false, error: 'Файл больше 1 МБ — импорт отменён' });
    expect(loadCustomExercises()).toHaveLength(1);
    expect(isCustomExercisesExportWithinLimit('x'.repeat(MAX_CUSTOM_EXERCISES_EXPORT_BYTES + 1))).toBe(false);
    expect(isCustomExercisesExportWithinLimit('x'.repeat(MAX_CUSTOM_EXERCISES_EXPORT_BYTES))).toBe(true);
  });
});

describe('custom-exercise-store — повреждённое хранилище', () => {
  it('битый JSON или не-массив → []', () => {
    localStorage.setItem(CUSTOM_EXERCISES_KEY, '{broken');
    expect(loadCustomExercises()).toEqual([]);
    localStorage.setItem(CUSTOM_EXERCISES_KEY, JSON.stringify({ not: 'array' }));
    expect(loadCustomExercises()).toEqual([]);
  });

  it('невалидные записи и дубли id отбрасываются, первый id побеждает', () => {
    localStorage.setItem(
      CUSTOM_EXERCISES_KEY,
      JSON.stringify([
        { id: 'ok1', name: 'OK 1', primaryMuscles: ['chest'], equipment: 'barbell' },
        { id: 'ok1', name: 'Duplicate', primaryMuscles: [], equipment: '' },
        { id: '', name: 'No id' },
        { id: 'bad', name: '   ' },
        null,
      ]),
    );
    const loaded = loadCustomExercises();
    expect(loaded.map((e) => e.id)).toEqual(['ok1']);
    expect(loaded[0].name).toBe('OK 1');
    expect(loaded[0].media).toBeNull();
  });
});
