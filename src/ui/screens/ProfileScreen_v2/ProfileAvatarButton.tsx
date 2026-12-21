/**
 * ProfileAvatarButton — аватар в строке профиля hero (W4-B/F8).
 *
 * 44×44 кнопка: фото из `he_profile_avatar_v1` (img cover, rounded 14px) или
 * прежний градиент с инициалами. Клик открывает нижний лист «Фото профиля»:
 * загрузка через скрытый input[type=file] accept=image/* (без нативных
 * select/checkbox), удаление и закрытие. Escape, клик по фону и Android Back
 * закрывают лист. При ошибке загрузки/квоты старый аватар остаётся, а
 * пользователь получает честный toastStore.error.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAndroidBackHandler } from '../../../core/use-android-back';
import { toastStore } from '../../../core/toast';
import { colors, withAlpha } from './ui';
import { pick, useLocale, type Locale } from './profile-i18n';
import {
  AVATAR_MAX_DIM,
  AVATAR_MAX_SOURCE_BYTES,
  PROFILE_AVATAR_EVENT,
  notifyProfileAvatarChanged,
  prepareAvatarFile,
  readProfileAvatar,
  removeProfileAvatar,
  writeProfileAvatar,
} from './profile-avatar';

const AVATAR_SIZE = 44;
const MAX_SOURCE_MB = Math.round(AVATAR_MAX_SOURCE_BYTES / (1024 * 1024));

/** EN-переводы ошибок profile-avatar/обработки (RU — дефолт и ключ). */
const AVATAR_ERROR_EN: Record<string, string> = {
  'Файл не выбран': 'No file selected',
  'Формат не поддерживается: выберите PNG, JPEG или WebP': 'Unsupported format: choose PNG, JPEG or WebP',
  'Фото слишком большое: максимум 2 МБ': 'Photo is too large: maximum 2 MB',
  'Файл пустой — выберите другое фото': 'The file is empty — choose another photo',
  'Не удалось прочитать изображение': 'Could not read the image',
  'Не удалось прочитать изображение — выберите PNG, JPEG или WebP':
    'Could not read the image — choose PNG, JPEG or WebP',
  'Не удалось обработать фото — попробуйте другое изображение': 'Could not process the photo — try another image',
  'Не удалось прочитать размеры изображения': 'Could not read image dimensions',
  'Фото слишком большое — попробуйте другое изображение': 'Photo is too large — try another image',
  'Фото слишком большое — выберите файл меньше 2 МБ': 'Photo is too large — choose a file under 2 MB',
  'Фото не подходит: нужен PNG, JPEG или WebP до 220 КБ': 'Invalid photo: PNG, JPEG or WebP up to 220 KB required',
  'Хранилище недоступно — фото не сохранено': 'Storage unavailable — photo not saved',
  'Не удалось сохранить фото — возможно, недостаточно места на устройстве':
    'Could not save the photo — the device may be out of storage',
  'Не удалось удалить фото': 'Could not delete the photo',
  'Не удалось прочитать файл': 'Could not read the file',
  'Не удалось прочитать файл — истекло время ожидания': 'Could not read the file — timed out',
  'Не удалось загрузить изображение': 'Could not load the image',
  'Не удалось обработать изображение': 'Could not process the image',
  'Не удалось обработать фото': 'Could not process the photo',
  'Не удалось сохранить фото': 'Could not save the photo',
};

const avatarErrorText = (message: string, locale: Locale): string =>
  pick(locale, message, AVATAR_ERROR_EN[message] ?? message);

const sheetBtnStyle = (kind: 'primary' | 'danger' | 'ghost'): React.CSSProperties => ({
  width: '100%',
  minHeight: 44,
  padding: '10px 12px',
  borderRadius: 12,
  fontSize: 13,
  fontWeight: 800,
  textAlign: 'center',
  cursor: 'pointer',
  color: kind === 'primary' ? 'var(--accent-contrast, #06231a)' : '#fff',
  background:
    kind === 'primary'
      ? 'linear-gradient(135deg, var(--accent, #c9f73a), var(--accent-2, #00e68a))'
      : kind === 'danger'
        ? 'rgba(239,68,68,0.14)'
        : 'rgba(255,255,255,0.06)',
  border:
    kind === 'primary'
      ? '1px solid rgba(255,255,255,0.18)'
      : kind === 'danger'
        ? '1px solid rgba(239,68,68,0.45)'
        : '1px solid rgba(255,255,255,0.16)',
});

export interface ProfileAvatarButtonProps {
  /** Инициалы для фолбэка (как в hero: до 2 букв). */
  initials: string;
  /** Для тестов: подмена обработки файла (по умолчанию prepareAvatarFile). */
  processFile?: (file: File) => Promise<string>;
}

export const ProfileAvatarButton: React.FC<ProfileAvatarButtonProps> = ({ initials, processFile }) => {
  const locale = useLocale();
  const [avatar, setAvatar] = useState<string | null>(() => readProfileAvatar()?.dataUrl ?? null);
  const [imgBroken, setImgBroken] = useState(false);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const uploadBtnRef = useRef<HTMLButtonElement | null>(null);
  const busyRef = useRef(false);
  const aliveRef = useRef(true);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  useEffect(() => {
    setImgBroken(false);
  }, [avatar]);

  // Синхронизация с хранилищем: своё событие he-profile-avatar и storage
  // другой вкладки. Битые данные просто игнорируются (readProfileAvatar → null).
  useEffect(() => {
    const sync = () => {
      const next = readProfileAvatar()?.dataUrl ?? null;
      setAvatar((prev) => (prev === next ? prev : next));
    };
    try {
      window.addEventListener(PROFILE_AVATAR_EVENT, sync);
      window.addEventListener('storage', sync);
    } catch {
      /* ignore */
    }
    return () => {
      try {
        window.removeEventListener(PROFILE_AVATAR_EVENT, sync);
        window.removeEventListener('storage', sync);
      } catch {
        /* ignore */
      }
    };
  }, []);

  const openSheet = () => {
    const next = readProfileAvatar()?.dataUrl ?? null;
    setAvatar((prev) => (prev === next ? prev : next));
    setError(null);
    setOpen(true);
  };

  const closeSheet = useCallback(() => {
    if (busyRef.current) return;
    setOpen(false);
    setError(null);
  }, []);

  // Android Back закрывает лист первым (LIFO-перехватчик); пока идёт
  // обработка фото, закрытие блокируется, как и остальные способы закрытия.
  useAndroidBackHandler(open, closeSheet);

  // Escape + Tab-ловушка + блокировка прокрутки фона, пока лист открыт.
  useEffect(() => {
    if (!open) return;
    const getSheetFocusables = (): HTMLElement[] => {
      const sheet = sheetRef.current;
      if (!sheet) return [];
      try {
        return Array.from(
          sheet.querySelectorAll<HTMLElement>(
            'button:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
          ),
        ).filter((el) => {
          if (el.hidden) return false;
          try {
            return el.style.display !== 'none' && el.style.visibility !== 'hidden';
          } catch {
            return true;
          }
        });
      } catch {
        return [];
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        closeSheet();
        return;
      }
      if (e.key !== 'Tab') return;
      const items = getSheetFocusables();
      const active = (typeof document !== 'undefined' ? document.activeElement : null) as HTMLElement | null;
      if (items.length === 0) {
        e.preventDefault();
        try {
          sheetRef.current?.focus?.();
        } catch {
          /* ignore */
        }
        return;
      }
      const idx = active ? items.indexOf(active) : -1;
      if (e.shiftKey) {
        if (idx <= 0) {
          e.preventDefault();
          try {
            items[items.length - 1].focus();
          } catch {
            /* ignore */
          }
        }
      } else if (idx === -1 || idx === items.length - 1) {
        e.preventDefault();
        try {
          items[0].focus();
        } catch {
          /* ignore */
        }
      }
    };
    try {
      window.addEventListener('keydown', onKey, true);
    } catch {
      /* ignore */
    }
    let prevOverflow: string | null = null;
    try {
      if (typeof document !== 'undefined' && document.body) {
        prevOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
      }
    } catch {
      prevOverflow = null;
    }
    return () => {
      try {
        window.removeEventListener('keydown', onKey, true);
      } catch {
        /* ignore */
      }
      try {
        if (typeof document !== 'undefined' && document.body && prevOverflow !== null) {
          document.body.style.overflow = prevOverflow;
        }
      } catch {
        /* ignore */
      }
    };
  }, [open, closeSheet]);

  // Автофокус на первое действие листа при открытии и возврат фокуса на
  // кнопку-триггер после закрытия.
  useEffect(() => {
    if (open) {
      wasOpenRef.current = true;
      try {
        uploadBtnRef.current?.focus?.();
      } catch {
        /* старый WebView */
      }
      return;
    }
    if (wasOpenRef.current) {
      wasOpenRef.current = false;
      try {
        triggerRef.current?.focus?.();
      } catch {
        /* старый WebView */
      }
    }
  }, [open]);

  const handlePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const file = input.files && input.files[0] ? input.files[0] : null;
    if (!file || busyRef.current) {
      try {
        input.value = '';
      } catch {
        /* ignore */
      }
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      let next: string;
      try {
        next = await (processFile ? processFile(file) : prepareAvatarFile(file));
      } catch (err) {
        if (!aliveRef.current) return;
        const msg = err instanceof Error && err.message ? err.message : 'Не удалось обработать фото';
        setError(msg);
        toastStore.error(avatarErrorText(msg, locale));
        return;
      }
      if (!aliveRef.current) return;
      try {
        writeProfileAvatar(next);
      } catch (err) {
        const msg = err instanceof Error && err.message ? err.message : 'Не удалось сохранить фото';
        setError(msg);
        toastStore.error(avatarErrorText(msg, locale));
        return;
      }
      setAvatar(next);
      setImgBroken(false);
      setError(null);
      setOpen(false);
      toastStore.success(pick(locale, 'Фото профиля обновлено', 'Profile photo updated'));
      notifyProfileAvatarChanged();
    } finally {
      busyRef.current = false;
      if (aliveRef.current) setBusy(false);
      try {
        input.value = '';
      } catch {
        /* ignore */
      }
    }
  };

  const handleRemove = () => {
    if (busyRef.current) return;
    try {
      removeProfileAvatar();
    } catch (err) {
      const msg = err instanceof Error && err.message ? err.message : 'Не удалось удалить фото';
      setError(msg);
      toastStore.error(avatarErrorText(msg, locale));
      return;
    }
    setAvatar(null);
    setImgBroken(false);
    setError(null);
    setOpen(false);
    toastStore.success(pick(locale, 'Фото профиля удалено', 'Profile photo deleted'));
    notifyProfileAvatarChanged();
  };

  const showPhoto = !!avatar && !imgBroken;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className="pf-hero-avatar"
        data-hero-avatar="btn"
        aria-label={pick(locale, 'Аватар профиля', 'Profile avatar')}
        title={pick(locale, 'Аватар профиля', 'Profile avatar')}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={openSheet}
        style={{
          width: AVATAR_SIZE,
          height: AVATAR_SIZE,
          minWidth: AVATAR_SIZE,
          minHeight: AVATAR_SIZE,
          padding: 0,
          borderRadius: 14,
          flexShrink: 0,
          overflow: 'hidden',
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: 16,
          fontWeight: 900,
          letterSpacing: '-0.4px',
          color: 'var(--accent-contrast, #06231a)',
          background: showPhoto
            ? 'rgba(14,14,16,0.72)'
            : `linear-gradient(135deg, ${colors.primary}, ${withAlpha(colors.primary, 'cc')})`,
          border: '1px solid rgba(255,255,255,0.25)',
          boxShadow: showPhoto
            ? '0 6px 18px rgba(0,0,0,0.4), inset 0 1px 0 rgba(255,255,255,0.2)'
            : `0 6px 18px ${withAlpha(colors.primary, '4d')}, inset 0 1px 0 rgba(255,255,255,0.4)`,
        }}
      >
        {showPhoto ? (
          <img
            src={avatar as string}
            alt=""
            draggable={false}
            data-hero-avatar="img"
            onError={() => setImgBroken(true)}
            style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
          />
        ) : (
          <span aria-hidden="true">{initials}</span>
        )}
      </button>

      {open && typeof document !== 'undefined'
        ? createPortal(
            <div
              data-hero-avatar="overlay"
              onClick={(e) => {
                if (e.target === e.currentTarget) closeSheet();
              }}
              style={{
                position: 'fixed',
                inset: 0,
                zIndex: 2600,
                display: 'flex',
                alignItems: 'flex-end',
                justifyContent: 'center',
                padding:
                  '12px 12px calc(max(env(safe-area-inset-bottom, 0px), var(--tg-safe-bottom, 0px), 8px) + 12px)',
                background: 'rgba(0,0,0,0.62)',
                backdropFilter: 'blur(4px)',
                WebkitBackdropFilter: 'blur(4px)',
              }}
            >
              <div
                ref={sheetRef}
                role="dialog"
                aria-modal="true"
                aria-label={pick(locale, 'Фото профиля', 'Profile photo')}
                tabIndex={-1}
                data-hero-avatar="sheet"
                onClick={(e) => e.stopPropagation()}
                style={{
                  width: '100%',
                  maxWidth: 420,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                  padding: 14,
                  borderRadius: 20,
                  background: 'rgba(20,20,24,0.97)',
                  border: '1px solid rgba(255,255,255,0.14)',
                  boxShadow: '0 18px 48px rgba(0,0,0,0.55)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  {showPhoto && avatar && (
                    <img
                      src={avatar}
                      alt=""
                      aria-hidden="true"
                      style={{ width: 36, height: 36, borderRadius: 12, objectFit: 'cover', flexShrink: 0 }}
                    />
                  )}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 14, fontWeight: 900, color: '#fff', lineHeight: 1.2 }}>
                      {pick(locale, 'Фото профиля', 'Profile photo')}
                    </div>
                    <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.62)', lineHeight: 1.35, marginTop: 2 }}>
                      {pick(
                        locale,
                        `PNG, JPEG или WebP до ${MAX_SOURCE_MB} МБ · ${AVATAR_MAX_DIM}×${AVATAR_MAX_DIM} · хранится только на этом устройстве`,
                        `PNG, JPEG or WebP up to ${MAX_SOURCE_MB} MB · ${AVATAR_MAX_DIM}×${AVATAR_MAX_DIM} · stored only on this device`,
                      )}
                    </div>
                  </div>
                </div>

                {error && (
                  <div
                    role="alert"
                    data-hero-avatar="error"
                    style={{ fontSize: 11.5, fontWeight: 700, color: '#fca5a5', lineHeight: 1.35 }}
                  >
                    {avatarErrorText(error, locale)}
                  </div>
                )}

                <input
                  ref={inputRef}
                  type="file"
                  accept="image/*"
                  aria-label={pick(locale, 'Выбрать фото профиля', 'Choose profile photo')}
                  data-hero-avatar="input"
                  style={{ display: 'none' }}
                  onChange={handlePick}
                />

                <button
                  ref={uploadBtnRef}
                  type="button"
                  data-hero-avatar="upload"
                  disabled={busy}
                  onClick={() => {
                    try {
                      inputRef.current?.click();
                    } catch {
                      /* старый WebView */
                    }
                  }}
                  style={{ ...sheetBtnStyle('primary'), opacity: busy ? 0.6 : 1 }}
                >
                  {busy
                    ? pick(locale, 'Обработка фото…', 'Processing photo…')
                    : pick(locale, 'Загрузить фото', 'Upload photo')}
                </button>

                {avatar && (
                  <button
                    type="button"
                    data-hero-avatar="remove"
                    disabled={busy}
                    onClick={handleRemove}
                    style={{ ...sheetBtnStyle('danger'), opacity: busy ? 0.6 : 1 }}
                  >
                    {pick(locale, 'Удалить фото', 'Delete photo')}
                  </button>
                )}

                <button
                  type="button"
                  data-hero-avatar="close"
                  disabled={busy}
                  onClick={closeSheet}
                  style={{ ...sheetBtnStyle('ghost'), opacity: busy ? 0.6 : 1 }}
                >
                  {pick(locale, 'Закрыть', 'Close')}
                </button>
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
};
