/**
 * profile-avatar.ts — фото профиля в hero (W4-B/F8).
 *
 * Хранилище: localStorage `he_profile_avatar_v1` = JSON `{ dataUrl, updatedAt }`.
 * В dataUrl принимаются только `data:image/(png|jpeg|webp);base64,…` длиной
 * до 300 000 символов (~220 КБ): это защищает квоту localStorage от тяжёлых
 * фото. Исходник до 2 МБ сжимается на canvas до квадрата 256×256 (WebP,
 * если поддержан, иначе JPEG). Если canvas/Image недоступны (jsdom, очень
 * старый WebView), маленький исходник (dataUrl ≤ лимита) принимается как
 * есть, иначе — честная ошибка «Фото слишком большое».
 */
export const AVATAR_STORAGE_KEY = 'he_profile_avatar_v1';
export const PROFILE_AVATAR_EVENT = 'he-profile-avatar';
export const AVATAR_MAX_DATA_URL_LENGTH = 300_000;
export const AVATAR_MAX_SOURCE_BYTES = 2 * 1024 * 1024;
export const AVATAR_MAX_DIM = 256;

const AVATAR_DATA_URL_RE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
const ALLOWED_SOURCE_TYPES = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp']);
export const IMAGE_LOAD_TIMEOUT_MS = 10_000;
export const FILE_READ_TIMEOUT_MS = 10_000;

export interface ProfileAvatarRecord {
  dataUrl: string;
  updatedAt: number;
}

export interface AvatarFileDeps {
  /** Чтение файла в dataURL (по умолчанию FileReader). */
  readFile?: (file: File) => Promise<string>;
  /** Сжатие dataURL (по умолчанию canvas; `null` — сжатие недоступно). */
  compress?: (sourceDataUrl: string) => Promise<string | null>;
}

const safeStorage = (): Storage | null => {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
};

/** Проверка хранимого формата: png/jpeg/webp base64 и лимит длины. */
export function isValidAvatarDataUrl(value: unknown): value is string {
  return typeof value === 'string' && value.length <= AVATAR_MAX_DATA_URL_LENGTH && AVATAR_DATA_URL_RE.test(value);
}

/** Безопасное чтение: битые/чужие данные игнорируются (возврат null). */
export function readProfileAvatar(storage?: Storage | null): ProfileAvatarRecord | null {
  const s = storage === undefined ? safeStorage() : storage;
  if (!s) return null;
  try {
    const raw = s.getItem(AVATAR_STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const rec = parsed as { dataUrl?: unknown; updatedAt?: unknown };
    if (!isValidAvatarDataUrl(rec.dataUrl)) return null;
    return {
      dataUrl: rec.dataUrl,
      updatedAt: typeof rec.updatedAt === 'number' && Number.isFinite(rec.updatedAt) ? rec.updatedAt : 0,
    };
  } catch {
    return null;
  }
}

/**
 * Запись с проверкой чтением: некоторые WebView при переполнении квоты не
 * бросают исключение, а молча теряют запись. При любом сбое прежнее значение
 * восстанавливается и выбрасывается честная ошибка.
 */
export function writeProfileAvatar(dataUrl: string, storage?: Storage | null): ProfileAvatarRecord {
  if (!isValidAvatarDataUrl(dataUrl)) {
    throw new Error('Фото не подходит: нужен PNG, JPEG или WebP до 220 КБ');
  }
  const s = storage === undefined ? safeStorage() : storage;
  if (!s) throw new Error('Хранилище недоступно — фото не сохранено');
  const record: ProfileAvatarRecord = { dataUrl, updatedAt: Date.now() };
  const payload = JSON.stringify(record);
  let prev: string | null = null;
  try {
    prev = s.getItem(AVATAR_STORAGE_KEY);
  } catch {
    prev = null;
  }
  try {
    s.setItem(AVATAR_STORAGE_KEY, payload);
    if (s.getItem(AVATAR_STORAGE_KEY) !== payload) throw new Error('read-back mismatch');
  } catch {
    try {
      if (prev === null) s.removeItem(AVATAR_STORAGE_KEY);
      else s.setItem(AVATAR_STORAGE_KEY, prev);
    } catch {
      /* откат не удался — прежнее значение могло не сохраниться, но ошибку покажем */
    }
    throw new Error('Не удалось сохранить фото — возможно, недостаточно места на устройстве');
  }
  return record;
}

/** Удаление с проверкой: если ключ не исчез — честная ошибка. */
export function removeProfileAvatar(storage?: Storage | null): void {
  const s = storage === undefined ? safeStorage() : storage;
  if (!s) return;
  try {
    s.removeItem(AVATAR_STORAGE_KEY);
    if (s.getItem(AVATAR_STORAGE_KEY) !== null) throw new Error('not removed');
  } catch {
    throw new Error('Не удалось удалить фото');
  }
}

/** Оповещает смонтированный hero/другие вкладки в этом окне о смене фото. */
export function notifyProfileAvatarChanged(): void {
  try {
    if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(PROFILE_AVATAR_EVENT));
  } catch {
    /* среда без CustomEvent */
  }
}

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (typeof FileReader === 'undefined') {
      reject(new Error('Не удалось прочитать файл'));
      return;
    }
    let reader: FileReader | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let settled = false;
    const cleanup = () => {
      if (timer !== null) {
        try {
          clearTimeout(timer);
        } catch {
          /* ignore */
        }
        timer = null;
      }
      if (reader) {
        try {
          reader.onload = null;
          reader.onerror = null;
          reader.onabort = null;
          reader.onloadend = null;
        } catch {
          /* ignore */
        }
      }
    };
    const finish = (ok: boolean, value: string | Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (ok) resolve(value as string);
      else reject(value);
    };
    try {
      const r = new FileReader();
      reader = r;
      r.onload = () => {
        if (typeof r.result === 'string' && r.result.length > 0) finish(true, r.result);
        else finish(false, new Error('Не удалось прочитать файл'));
      };
      r.onerror = () => finish(false, new Error('Не удалось прочитать файл'));
      r.onabort = () => finish(false, new Error('Не удалось прочитать файл'));
      timer = setTimeout(() => {
        if (settled) return;
        finish(false, new Error('Не удалось прочитать файл — истекло время ожидания'));
        try {
          r.abort?.();
        } catch {
          /* ignore */
        }
      }, FILE_READ_TIMEOUT_MS);
      r.readAsDataURL(file);
    } catch {
      finish(false, new Error('Не удалось прочитать файл'));
    }
  });
}

const loadImageElement = (src: string): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    let img: HTMLImageElement;
    try {
      img = new Image();
    } catch {
      reject(new Error('Не удалось прочитать изображение'));
      return;
    }
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const cleanup = (clearSrc: boolean) => {
      if (timer !== null) {
        try {
          clearTimeout(timer);
        } catch {
          /* ignore */
        }
        timer = null;
      }
      try {
        img.onload = null;
        img.onerror = null;
      } catch {
        /* ignore */
      }
      if (clearSrc) {
        try {
          img.src = '';
        } catch {
          /* ignore */
        }
      }
    };
    const done = (fn: () => void, clearSrc: boolean) => {
      if (settled) return;
      settled = true;
      cleanup(clearSrc);
      fn();
    };
    img.onload = () => done(() => resolve(img), false);
    img.onerror = () =>
      done(() => reject(new Error('Не удалось прочитать изображение — выберите PNG, JPEG или WebP')), true);
    timer = setTimeout(() => {
      done(() => reject(new Error('Не удалось обработать фото — попробуйте другое изображение')), true);
    }, IMAGE_LOAD_TIMEOUT_MS);
    try {
      img.src = src;
    } catch {
      done(() => reject(new Error('Не удалось прочитать изображение')), true);
    }
  });

/**
 * Сжатие фото в квадрат maxDim×maxDim (WebP/JPEG, обрезка по центру).
 * `null` — canvas/Image недоступны (тогда решает фолбэк prepareAvatarFile).
 * Ошибка декодирования/обработки пробрасывается с честным текстом.
 */
export async function compressAvatarDataUrl(sourceDataUrl: string, maxDim = AVATAR_MAX_DIM): Promise<string | null> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') return null;
  let canvas: HTMLCanvasElement;
  try {
    canvas = document.createElement('canvas');
  } catch {
    return null;
  }
  if (!canvas || typeof canvas.getContext !== 'function' || typeof canvas.toDataURL !== 'function') return null;
  let probeCtx: CanvasRenderingContext2D | null = null;
  try {
    probeCtx = canvas.getContext('2d');
  } catch {
    probeCtx = null;
  }
  // jsdom/старый WebView без canvas-бэкенда — сжатие недоступно.
  if (!probeCtx) return null;

  const img = await loadImageElement(sourceDataUrl);
  const w0 = img.naturalWidth || img.width || 0;
  const h0 = img.naturalHeight || img.height || 0;
  if (!w0 || !h0) throw new Error('Не удалось прочитать размеры изображения');
  const side = Math.min(w0, h0);
  const scale = Math.min(1, maxDim / side);
  const out = Math.max(1, Math.round(side * scale));
  canvas.width = out;
  canvas.height = out;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  try {
    // Прозрачный PNG при экспорте в JPEG: тёмный фон вместо чёрного.
    ctx.fillStyle = '#141416';
    ctx.fillRect(0, 0, out, out);
    const sx = (w0 - side) / 2;
    const sy = (h0 - side) / 2;
    ctx.drawImage(img, sx, sy, side, side, 0, 0, out, out);
  } catch {
    throw new Error('Не удалось обработать фото — попробуйте другое изображение');
  }
  let dataUrl = '';
  try {
    dataUrl = canvas.toDataURL('image/webp', 0.85);
  } catch {
    dataUrl = '';
  }
  let jpegTried = false;
  const tryJpeg = () => {
    if (jpegTried) return;
    jpegTried = true;
    let jpeg = '';
    try {
      jpeg = canvas.toDataURL('image/jpeg', 0.85);
    } catch {
      jpeg = '';
    }
    if (isValidAvatarDataUrl(jpeg) || !isValidAvatarDataUrl(dataUrl)) {
      dataUrl = jpeg;
    }
  };
  // Некоторые браузеры/WebView не умеют кодировать WebP и на запрос
  // image/webp молча возвращают PNG — просим JPEG один раз, чтобы формат
  // соответствовал обещанию WebP/JPEG (PNG остаётся аварийным фолбэком).
  if (dataUrl.startsWith('data:image/png')) tryJpeg();
  if (!isValidAvatarDataUrl(dataUrl)) tryJpeg();
  // toDataURL не сработал (tainted canvas/заглушка) — пусть решает фолбэк.
  if (!dataUrl.startsWith('data:image/')) return null;
  return dataUrl;
}

/** Полный цикл: проверка файла → чтение → сжатие (если доступно) → проверка результата. */
export async function prepareAvatarFile(file: File, deps: AvatarFileDeps = {}): Promise<string> {
  if (!file) throw new Error('Файл не выбран');
  const type = String(file.type || '').toLowerCase();
  if (!ALLOWED_SOURCE_TYPES.has(type)) {
    throw new Error('Формат не поддерживается: выберите PNG, JPEG или WebP');
  }
  if (typeof file.size === 'number' && file.size > AVATAR_MAX_SOURCE_BYTES) {
    throw new Error('Фото слишком большое: максимум 2 МБ');
  }
  if (typeof file.size === 'number' && file.size <= 0) {
    throw new Error('Файл пустой — выберите другое фото');
  }
  const readFile = deps.readFile ?? readFileAsDataUrl;
  const compress = deps.compress ?? compressAvatarDataUrl;
  const rawSource = await readFile(file);
  if (typeof rawSource !== 'string' || !rawSource.startsWith('data:image/')) {
    throw new Error('Не удалось прочитать изображение');
  }
  // image/jpg → image/jpeg, чтобы совпадать с хранимым форматом.
  const source = rawSource.replace(/^data:image\/jpg;/, 'data:image/jpeg;');
  let compressed: string | null = null;
  try {
    compressed = await compress(source);
  } catch (err) {
    throw err instanceof Error && err.message ? err : new Error('Не удалось обработать фото');
  }
  if (compressed) {
    if (isValidAvatarDataUrl(compressed)) return compressed;
    throw new Error('Фото слишком большое — попробуйте другое изображение');
  }
  // Сжатие недоступно (jsdom/очень старый WebView): исходник принимается,
  // только если уже укладывается в лимит хранилища.
  if (isValidAvatarDataUrl(source)) return source;
  throw new Error('Фото слишком большое — выберите файл меньше 2 МБ');
}
