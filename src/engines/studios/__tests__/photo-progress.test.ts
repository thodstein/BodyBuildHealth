/**
 * photo-progress.test.ts — D-07: слоты Front/Back/Side в photo-store
 * (обратная совместимость he_body_photos_v1 и лимитов 60/700 КБ/квота),
 * календарь дней с фото, сравнение двух дат, кадры time-lapse и пустые состояния.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  STUDIO_PHOTO_LEGACY_KEY,
  STUDIO_PHOTO_MAX_BYTES,
  STUDIO_PHOTO_MAX_COUNT,
  _resetStudioPhotosForTests,
  _setStudioPhotoStorageModeForTests,
  addStudioPhoto,
  deleteStudioPhoto,
  estimatePhotoDataUrlBytes,
  loadStudioPhotos,
  saveStudioPhotosSnapshot,
  studioPhotosMemoryStore,
  type StudioPhoto,
} from '../photo-store';
import {
  STUDIO_PHOTO_SLOTS,
  STUDIO_PHOTO_SLOT_LABEL_RU,
  buildPhotoCalendarMonth,
  buildTimeLapseFrames,
  compareStudioPhotos,
  daysBetweenPhotoDates,
  findStudioPhoto,
  isStudioPhotoSlot,
  listPhotoDays,
  listPhotoMonths,
  listPhotosBySlot,
} from '../photo-progress';

function photo(id: string, date: string, slot?: StudioPhoto['slot'], src?: string): StudioPhoto {
  const p: StudioPhoto = { id, date };
  if (slot) p.slot = slot;
  if (src) p.src = src;
  return p;
}

const BASIC_PHOTOS: StudioPhoto[] = [
  photo('a', '2027-01-10', 'front', 'data:image/png;base64,AAAA'),
  photo('b', '2027-01-10', 'back'),
  photo('c', '2027-01-12', 'front', 'data:image/png;base64,BBBB'),
  photo('d', '2027-01-05', undefined, 'data:image/png;base64,CCCC'),
];

beforeEach(() => {
  _resetStudioPhotosForTests();
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

afterEach(() => {
  _resetStudioPhotosForTests();
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('photo-store — слоты front|back|side и обратная совместимость', () => {
  it('add → load сохраняет слот для front/back/side; старые фото без слота не ломаются', async () => {
    await addStudioPhoto({ id: 'f', date: '2027-01-10', slot: 'front' });
    await addStudioPhoto({ id: 'b', date: '2027-01-10', slot: 'back' });
    await addStudioPhoto({ id: 's', date: '2027-01-12', slot: 'side' });
    await addStudioPhoto({ id: 'legacy-like', date: '2027-01-05' });

    const loaded = await loadStudioPhotos();
    expect(loaded.map((p) => [p.id, p.slot])).toEqual([
      ['f', 'front'],
      ['b', 'back'],
      ['s', 'side'],
      ['legacy-like', undefined],
    ]);
    expect(listPhotosBySlot(loaded, 'front').map((p) => p.id)).toEqual(['f']);
    expect(listPhotosBySlot(loaded, 'back').map((p) => p.id)).toEqual(['b']);
    expect(listPhotosBySlot(loaded, 'side').map((p) => p.id)).toEqual(['s']);
  });

  it('легаси he_body_photos_v1 мигрирует с сохранением слота; неизвестный слот отбрасывается', async () => {
    localStorage.setItem(
      STUDIO_PHOTO_LEGACY_KEY,
      JSON.stringify([
        { date: '2026-12-01', label: 'old.jpg' },
        { date: '2026-12-02', label: 'side.jpg', slot: 'side' },
        { date: '2026-12-03', label: 'bad-slot.jpg', slot: 'diagonal' },
      ]),
    );
    const loaded = await loadStudioPhotos();
    expect(loaded.map((p) => p.slot)).toEqual([undefined, 'side', undefined]);
    expect(loaded.map((p) => p.id)).toHaveLength(3);
    expect(localStorage.getItem(STUDIO_PHOTO_LEGACY_KEY)).toBeNull();
    // Старые фото без слота видны во всех днях, но не в конкретном ракурсе.
    expect(listPhotoDays(loaded)).toHaveLength(3);
    expect(listPhotosBySlot(loaded, 'side').map((p) => p.label)).toEqual(['side.jpg']);
    expect(listPhotosBySlot(loaded, 'front')).toEqual([]);
  });

  it('localStorage-фолбэк хранит слот в he_body_photos_v1', async () => {
    _setStudioPhotoStorageModeForTests('local');
    const res = await addStudioPhoto({ id: 'loc', date: '2027-01-10', slot: 'back' });
    expect(res.ok).toBe(true);
    const raw = JSON.parse(localStorage.getItem(STUDIO_PHOTO_LEGACY_KEY) || '[]');
    expect(raw).toHaveLength(1);
    expect(raw[0]).toMatchObject({ id: 'loc', date: '2027-01-10', slot: 'back' });
    expect((await loadStudioPhotos())[0].slot).toBe('back');
  });

  it('удаление по id не задевает другие фото за ту же дату и сохраняет слоты', async () => {
    await addStudioPhoto({ id: 'f', date: '2027-01-10', slot: 'front', src: 'data:image/png;base64,AAAA' });
    const two = await addStudioPhoto({ id: 'b', date: '2027-01-10', slot: 'back' });
    const res = await deleteStudioPhoto('f', 0, two.photos);
    expect(res.ok).toBe(true);
    expect(res.photos.map((p) => [p.id, p.slot])).toEqual([['b', 'back']]);
    expect((await loadStudioPhotos()).map((p) => p.slot)).toEqual(['back']);
  });
});

describe('photo-progress — слоты и дни с фото', () => {
  it('константы слотов и подписи', () => {
    expect(STUDIO_PHOTO_SLOTS).toEqual(['front', 'back', 'side']);
    expect(STUDIO_PHOTO_SLOT_LABEL_RU).toEqual({ front: 'Спереди', back: 'Сзади', side: 'Сбоку' });
    expect(isStudioPhotoSlot('front')).toBe(true);
    expect(isStudioPhotoSlot('back')).toBe(true);
    expect(isStudioPhotoSlot('side')).toBe(true);
    expect(isStudioPhotoSlot('Front')).toBe(false);
    expect(isStudioPhotoSlot(null)).toBe(false);
    expect(isStudioPhotoSlot(1)).toBe(false);
  });

  it('listPhotosBySlot фильтрует по ракурсу в порядке добавления', () => {
    expect(listPhotosBySlot(BASIC_PHOTOS, 'front').map((p) => p.id)).toEqual(['a', 'c']);
    expect(listPhotosBySlot(BASIC_PHOTOS, 'back').map((p) => p.id)).toEqual(['b']);
    expect(listPhotosBySlot(BASIC_PHOTOS, 'side')).toEqual([]);
    expect(listPhotosBySlot([], 'front')).toEqual([]);
  });

  it('listPhotoDays группирует по датам (новые сверху), считает фото/слоты/обложку', () => {
    const days = listPhotoDays(BASIC_PHOTOS);
    expect(days.map((d) => d.date)).toEqual(['2027-01-12', '2027-01-10', '2027-01-05']);

    const jan10 = days.find((d) => d.date === '2027-01-10')!;
    expect(jan10.count).toBe(2);
    expect(jan10.slots).toEqual(['front', 'back']);
    expect(jan10.photoIds).toEqual(['a', 'b']);
    expect(jan10.coverId).toBe('a'); // последнее фото с изображением

    const jan12 = days.find((d) => d.date === '2027-01-12')!;
    expect(jan12.count).toBe(1);
    expect(jan12.slots).toEqual(['front']);

    const jan05 = days.find((d) => d.date === '2027-01-05')!;
    expect(jan05.slots).toEqual([]);
    expect(jan05.coverId).toBe('d');

    expect(listPhotoDays(BASIC_PHOTOS, { slot: 'front' }).map((d) => d.date)).toEqual(['2027-01-12', '2027-01-10']);
    expect(listPhotoDays(BASIC_PHOTOS, { slot: 'side' })).toEqual([]);
    expect(listPhotoDays([])).toEqual([]);
  });
});

describe('photo-progress — сравнение двух записей', () => {
  it('daysBetweenPhotoDates: календарные дни и невалидные даты', () => {
    expect(daysBetweenPhotoDates('2027-01-01', '2027-01-15')).toBe(14);
    expect(daysBetweenPhotoDates('2027-01-15', '2027-01-01')).toBe(-14);
    expect(daysBetweenPhotoDates('2027-02-30', '2027-03-01')).toBeNull();
    expect(daysBetweenPhotoDates('bad', '2027-01-01')).toBeNull();
  });

  it('findStudioPhoto ищет по id, затем по дате+слоту (последнее добавленное)', () => {
    expect(findStudioPhoto(BASIC_PHOTOS, { id: 'c' })?.date).toBe('2027-01-12');
    expect(findStudioPhoto(BASIC_PHOTOS, { date: '2027-01-10', slot: 'back' })?.id).toBe('b');
    expect(findStudioPhoto(BASIC_PHOTOS, { date: '2027-01-10' })?.id).toBe('b'); // последнее за дату
    expect(findStudioPhoto(BASIC_PHOTOS, { date: '2027-01-11' })).toBeNull();
    expect(findStudioPhoto(BASIC_PHOTOS, null)).toBeNull();
  });

  it('compareStudioPhotos упорядочивает даты хронологически и считает разницу', () => {
    const cmp = compareStudioPhotos(
      BASIC_PHOTOS,
      { date: '2027-01-12', slot: 'front' },
      { date: '2027-01-10', slot: 'front' },
    );
    expect(cmp).not.toBeNull();
    expect(cmp!.from.id).toBe('a');
    expect(cmp!.to.id).toBe('c');
    expect(cmp!.daysBetween).toBe(2);
    expect(cmp!.hasBothImages).toBe(true);
    expect(cmp!.from.date < cmp!.to.date).toBe(true);

    const withoutImage = compareStudioPhotos(BASIC_PHOTOS, { id: 'a' }, { id: 'b' });
    expect(withoutImage!.hasBothImages).toBe(false);
    expect(withoutImage!.daysBetween).toBe(0);

    expect(compareStudioPhotos(BASIC_PHOTOS, { id: 'a' }, { date: '2027-02-01', slot: 'front' })).toBeNull();
    expect(compareStudioPhotos(BASIC_PHOTOS, { date: '2027-01-10', slot: 'side' }, { id: 'a' })).toBeNull();
  });
});

describe('photo-progress — time-lapse кадры', () => {
  it('по одному кадру на дату в ракурсе, только с изображением, по возрастанию даты', () => {
    const photos: StudioPhoto[] = [
      photo('old', '2027-01-05', 'front', 'data:1'),
      photo('dup-1', '2027-01-10', 'front', 'data:2'),
      photo('dup-2', '2027-01-10', 'front', 'data:3'), // побеждает последнее за дату
      photo('no-src', '2027-01-20', 'front'),
      photo('other-slot', '2027-01-15', 'back', 'data:4'),
      photo('last', '2027-01-25', 'front', 'data:5'),
    ];
    const frames = buildTimeLapseFrames(photos, 'front');
    expect(frames.map((f) => [f.date, f.id, f.src])).toEqual([
      ['2027-01-05', 'old', 'data:1'],
      ['2027-01-10', 'dup-2', 'data:3'],
      ['2027-01-25', 'last', 'data:5'],
    ]);
    // Фото без id не роняет подбор кадров.
    const noIds = buildTimeLapseFrames([{ date: '2027-01-01', slot: 'side', src: 'data:x' }], 'side');
    expect(noIds).toHaveLength(1);
    expect(noIds[0].id).toBe('2027-01-01-side');
    expect(buildTimeLapseFrames(photos, 'side')).toEqual([]);
    expect(buildTimeLapseFrames([], 'front')).toEqual([]);
  });
});

describe('photo-progress — календарь дней с фото', () => {
  it('сетка месяца с понедельника: выравнивание, дни, отметки фото и фильтр слота', () => {
    const jan = buildPhotoCalendarMonth(2027, 0, BASIC_PHOTOS, 'front');
    expect(jan.monthKey).toBe('2027-01');
    expect(jan.cells.length % 7).toBe(0);
    // 1 января 2027 — пятница, значит 4 пустые ячейки (Пн–Чт) перед днём 1.
    expect(jan.cells.slice(0, 4)).toEqual([null, null, null, null]);
    expect(jan.cells[4]?.day).toBe(1);
    expect(jan.cells[4]?.date).toBe('2027-01-01');
    expect(jan.cells.filter((c) => c !== null)).toHaveLength(31);
    expect(jan.daysWithPhotos).toBe(2); // 10 и 12 января (front)

    const day10 = jan.cells.find((c) => c?.date === '2027-01-10')!;
    expect(day10?.count).toBe(1);
    expect(day10?.slots).toEqual(['front']);
    const day12 = jan.cells.find((c) => c?.date === '2027-01-12')!;
    expect(day12?.count).toBe(1);
    const day11 = jan.cells.find((c) => c?.date === '2027-01-11')!;
    expect(day11?.count).toBe(0);
    expect(day11?.slots).toEqual([]);

    // без фильтра слота учитываются и back-фото, и старые без слота
    const all = buildPhotoCalendarMonth(2027, 0, BASIC_PHOTOS);
    expect(all.daysWithPhotos).toBe(3); // 5, 10, 12
    const day10All = all.cells.find((c) => c?.date === '2027-01-10')!;
    expect(day10All?.count).toBe(2);
    expect(day10All?.slots).toEqual(['front', 'back']);

    // пустой месяц и невалидный месяц
    const emptyMonth = buildPhotoCalendarMonth(2027, 6, BASIC_PHOTOS, 'front');
    expect(emptyMonth.daysWithPhotos).toBe(0);
    expect(emptyMonth.cells.filter((c) => c !== null)).toHaveLength(31);
    expect(buildPhotoCalendarMonth(2027, 12, BASIC_PHOTOS)).toEqual({
      monthKey: '',
      year: 2027,
      monthIndex: 12,
      cells: [],
      daysWithPhotos: 0,
    });
  });

  it('listPhotoMonths возвращает месяцы с фото (новые сверху) с фильтром слота', () => {
    const photos: StudioPhoto[] = [
      photo('p1', '2027-01-10', 'front'),
      photo('p2', '2026-12-20', 'back'),
      photo('p3', '2027-01-12', 'front'),
      photo('p4', 'not-a-date', 'front'),
    ];
    expect(listPhotoMonths(photos).map((m) => m.key)).toEqual(['2027-01', '2026-12']);
    expect(listPhotoMonths(photos, 'front').map((m) => m.key)).toEqual(['2027-01']);
    expect(listPhotoMonths(photos, 'side')).toEqual([]);
    expect(listPhotoMonths([])).toEqual([]);
  });
});

describe('photo-progress — лимит 700 КБ, квота и лимит 60', () => {
  it('лимит 700 КБ на фото: ровно 700 КБ — можно, на 1 байт больше — отказ', async () => {
    expect(STUDIO_PHOTO_MAX_BYTES).toBe(700 * 1024);
    expect(estimatePhotoDataUrlBytes('')).toBe(0);
    expect(estimatePhotoDataUrlBytes('data:image/jpeg;base64,AAAA')).toBe(3);
    expect(estimatePhotoDataUrlBytes('plain-text')).toBe(10);

    const maxPayload = `${'A'.repeat(955734)}==`;
    expect(estimatePhotoDataUrlBytes(`data:image/jpeg;base64,${maxPayload}`)).toBe(700 * 1024);
    const atLimit = await addStudioPhoto({
      id: 'max',
      date: '2027-01-10',
      slot: 'front',
      src: `data:image/jpeg;base64,${maxPayload}`,
    });
    expect(atLimit.ok).toBe(true);
    expect(atLimit.photos).toHaveLength(1);

    const tooBigPayload = 'A'.repeat(955738);
    expect(estimatePhotoDataUrlBytes(`data:image/jpeg;base64,${tooBigPayload}`)).toBeGreaterThan(700 * 1024);
    const overLimit = await addStudioPhoto({
      id: 'too-big',
      date: '2027-01-11',
      slot: 'back',
      src: `data:image/jpeg;base64,${tooBigPayload}`,
    });
    expect(overLimit.ok).toBe(false);
    expect(overLimit.photos.map((p) => p.id)).toEqual(['max']);
    expect((await loadStudioPhotos()).map((p) => p.id)).toEqual(['max']);
  });

  it('квота localStorage: add возвращает ok:false с прежним списком, snapshot бросает', async () => {
    _setStudioPhotoStorageModeForTests('local');
    const first = await addStudioPhoto({ id: 'keep', date: '2027-01-10', slot: 'front' });
    expect(first.ok).toBe(true);

    const setSpy = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    try {
      const res = await addStudioPhoto({ id: 'new', date: '2027-01-11', slot: 'back' });
      expect(res.ok).toBe(false);
      expect(res.photos.map((p) => p.id)).toEqual(['keep']);
      expect(studioPhotosMemoryStore.size).toBe(0);
      await expect(saveStudioPhotosSnapshot('home', [{ id: 's', date: '2027-01-12', slot: 'side' }])).rejects.toThrow();
    } finally {
      setSpy.mockRestore();
    }
  });

  it('лимит 60 фото сохраняется при добавлении по слотам', async () => {
    for (let i = 0; i < 65; i += 1) {
      const slot: StudioPhoto['slot'] = i % 3 === 0 ? 'front' : i % 3 === 1 ? 'back' : 'side';
      const res = await addStudioPhoto({ id: `p-${i}`, date: '2027-01-10', slot });
      expect(res.ok).toBe(true);
    }
    const loaded = await loadStudioPhotos();
    expect(loaded).toHaveLength(STUDIO_PHOTO_MAX_COUNT);
    expect(loaded[0].id).toBe('p-5');
    expect(loaded[loaded.length - 1].id).toBe('p-64');
    // i=64 → 64 % 3 = 1 → слот back
    expect(loaded[loaded.length - 1].slot).toBe('back');
  });
});
