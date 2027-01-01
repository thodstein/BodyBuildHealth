/**
 * native-bridge.ts — единый фасад нативных возможностей.
 *
 * Контракт: каждый метод безопасен на ЛЮБОЙ платформе.
 * - native (APK): Capacitor-плагины (ленивый dynamic import → не раздувают web-бандл);
 * - telegram: Telegram HapticFeedback / WebApp API как fallback;
 * - web: Web API (navigator.share / Notification / вибрация) или graceful no-op.
 *
 * Никаких throw наружу: отсутствие возможности = false/null, а не краш.
 * Telegram Mini App ведёт себя ровно как раньше — мост только добавляет
 * fallback-ветки, ничего не перехватывая.
 */

import { isCapacitorNative, isDesktopApp } from './app-platform';
import { withTimeout } from './async-timeout';
import { hapticImpact as tgHaptic } from './telegram';
import {
  desktopCancelNotifications,
  desktopGetInfo,
  desktopNotify,
  desktopReadAppDataFile,
  desktopSaveTextFile,
  desktopScheduleNotification,
  desktopScheduleRecurringNotification,
  desktopWriteAppDataFile,
} from './desktop-bridge';
import { deleteSetVideoBlob, getSetVideoBlob, isSetVideoUri, saveSetVideoBlob } from './pl-set-video-store';

export type HapticKind = 'light' | 'medium' | 'heavy';

export interface DeviceInfo {
  platform: string;
  model: string;
  osVersion: string;
  appVersion: string;
}

/* ------------------------------------------------------------------ */
/* Haptics                                                             */
/* ------------------------------------------------------------------ */

/** Тактильный отклик: Capacitor Haptics → Telegram → navigator.vibrate. */
export async function haptics(kind: HapticKind = 'light'): Promise<void> {
  if (isDesktopApp()) return; // на Windows нет тактильного отклика
  if (isCapacitorNative()) {
    try {
      const { Haptics, ImpactStyle } = await import('@capacitor/haptics');
      await Haptics.impact({
        style: kind === 'heavy' ? ImpactStyle.Heavy : kind === 'medium' ? ImpactStyle.Medium : ImpactStyle.Light,
      });
      return;
    } catch {
      /* fallback ниже */
    }
  }
  try {
    tgHaptic(kind);
  } catch {
    /* ignore */
  }
  try {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator)
      navigator.vibrate(kind === 'heavy' ? 40 : kind === 'medium' ? 20 : 10);
  } catch {
    /* ignore */
  }
}

/* ------------------------------------------------------------------ */
/* Notifications (local + push)                                        */
/* ------------------------------------------------------------------ */

/** Локальное уведомление: Capacitor LocalNotifications → ServiceWorker → no-op. */
export async function notifyLocal(title: string, body: string): Promise<boolean> {
  if (isDesktopApp()) return desktopNotify(title, body);
  if (isCapacitorNative()) {
    try {
      const { LocalNotifications } = await import('@capacitor/local-notifications');
      let perm: { display?: string } | null = null;
      try {
        perm = await LocalNotifications.requestPermissions();
      } catch {
        try {
          perm = await LocalNotifications.checkPermissions();
        } catch {
          return false;
        }
      }
      // Отказ в разрешении не должен выглядеть как «уведомление отправлено».
      if (perm?.display !== 'granted') return false;
      await LocalNotifications.schedule({
        notifications: [
          {
            title,
            body,
            id: Math.floor(Date.now() % 2147483647),
            schedule: { at: new Date(Date.now() + 1000) },
          },
        ],
      });
      return true;
    } catch {
      return false;
    }
  }
  try {
    const { triggerLocalPush } = await import('./push-manager');
    return await triggerLocalPush(title, body);
  } catch {
    return false;
  }
}

/** Последнее известное состояние exact-будильников: null — ещё не проверяли. */
let exactAlarmAllowed: boolean | null = null;

/**
 * Локальное уведомление на конкретный момент (например, конец отдыха между
 * подходами, когда приложение свёрнуто). Вне APK — no-op false: в web/TG
 * таймер живёт только в открытом приложении.
 *
 * Не бросает: отказ в разрешении/недоступный плагин — false, UI продолжает
 * работать без уведомления.
 */
export async function scheduleLocalNotificationAt(
  id: number,
  title: string,
  body: string,
  atMs: number,
): Promise<boolean> {
  if (isDesktopApp()) {
    const when = Number(atMs);
    if (!Number.isFinite(when) || when <= Date.now()) return false;
    return desktopScheduleNotification(Math.trunc(id), title, body, when);
  }
  if (!isCapacitorNative()) return false;
  const when = Number(atMs);
  if (!Number.isFinite(when) || when <= Date.now()) return false;
  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    try {
      const perm = await LocalNotifications.requestPermissions();
      // Отказ пользователя не должен выглядеть как «напоминание поставлено».
      if (perm && perm.display !== 'granted') return false;
    } catch {
      /* проверка разрешений опциональна — пробуем поставить */
    }
    // Если exact-статус ещё неизвестен, узнаём его ДО schedule: иначе Capacitor
    // на Android 12+ при выключенных точных будильниках откроет системный экран
    // уже на первом отдыхе.
    if (exactAlarmAllowed === null) {
      try {
        const st = await LocalNotifications.checkExactNotificationSetting();
        exactAlarmAllowed = st?.exact_alarm === 'granted';
      } catch {
        /* Android < 12 — точность не ограничена */
      }
    }
    await LocalNotifications.schedule({
      notifications: [
        {
          id: Math.trunc(id),
          title,
          body,
          schedule: { at: new Date(Math.round(when)) },
          // Явно: сигнал отдыха должен быть точным. Если exact-грант уже известен
          // как выключенный, Capacitor на Android 12+ не должен каждый раз
          // открывать системный экран «Alarms & reminders» — ставим неточный.
          isExactNotification: exactAlarmAllowed !== false,
        },
      ],
    });
    // Плагин отдаёт warning, когда точный будильник заменён неточным. Запоминаем,
    // чтобы следующие постановки не дёргали системный экран повторно.
    try {
      const res = await LocalNotifications.checkExactNotificationSetting();
      exactAlarmAllowed = res?.exact_alarm === 'granted';
    } catch {
      /* Android < 12 / web — точность не ограничена */
    }
    return true;
  } catch {
    return false;
  }
}

export type RestAlarmStatus = {
  permission: 'granted' | 'denied' | 'prompt' | 'unsupported';
  exact: 'granted' | 'denied' | 'unknown';
};

/**
 * Состояние разрешений для уведомления об отдыхе: показывать ли баннер и какой
 * именно (уведомления выключены / сигнал может опоздать). Вне APK — unsupported.
 */
export async function restAlarmStatus(): Promise<RestAlarmStatus> {
  if (isDesktopApp()) return { permission: 'granted', exact: 'granted' };
  if (!isCapacitorNative()) return { permission: 'unsupported', exact: 'unknown' };
  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    let permission: RestAlarmStatus['permission'] = 'prompt';
    try {
      const p = await LocalNotifications.checkPermissions();
      permission = p?.display === 'granted' ? 'granted' : p?.display === 'denied' ? 'denied' : 'prompt';
    } catch {
      /* платформа без checkPermissions */
    }
    let exact: RestAlarmStatus['exact'] = 'unknown';
    try {
      const e = await LocalNotifications.checkExactNotificationSetting();
      exact = e?.exact_alarm === 'granted' ? 'granted' : e?.exact_alarm === 'denied' ? 'denied' : 'unknown';
    } catch {
      /* Android < 12 / web */
    }
    exactAlarmAllowed = exact === 'granted' ? true : exact === 'denied' ? false : null;
    return { permission, exact };
  } catch {
    return { permission: 'unsupported', exact: 'unknown' };
  }
}

/**
 * Куда ведёт баннер: сначала экран точных будильников (если грант есть, но
 * точность выключена), иначе системные настройки уведомлений приложения.
 * Вне APK — false (UI показывает текстовую подсказку).
 */
export async function openRestAlarmSettings(): Promise<boolean> {
  if (!isCapacitorNative()) return false;
  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    // Сначала уведомления: экран «Alarms & reminders» не выдаёт POST_NOTIFICATIONS,
    // поэтому при denied он был бы бесполезен.
    try {
      const perm = await LocalNotifications.checkPermissions();
      if (perm?.display !== 'granted') {
        const { openNotificationSettings } = await import('./widget-bridge');
        return await openNotificationSettings();
      }
    } catch {
      /* платформа без checkPermissions — идём по exact-ветке */
    }
    try {
      const st = await LocalNotifications.checkExactNotificationSetting();
      if (st?.exact_alarm !== 'granted') {
        await LocalNotifications.changeExactNotificationSetting();
        return true;
      }
    } catch {
      /* Android < 12 — экрана нет, идём в настройки уведомлений */
    }
  } catch {
    /* ignore */
  }
  try {
    const { openNotificationSettings } = await import('./widget-bridge');
    return await openNotificationSettings();
  } catch {
    return false;
  }
}

/** Снять ранее запланированное уведомление по id. Вне native — no-op false. */
export async function cancelLocalNotification(id: number): Promise<boolean> {
  if (isDesktopApp()) return desktopCancelNotifications([Math.trunc(id)]);
  if (!isCapacitorNative()) return false;
  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    await LocalNotifications.cancel({ notifications: [{ id: Math.trunc(id) }] });
    return true;
  } catch {
    return false;
  }
}

export interface WeeklyReminder {
  /** Стабильный id (для отмены/перезаписи). */
  id: number;
  /** День недели в формате Capacitor: 1 = воскресенье … 7 = суббота. */
  weekday: number;
  hour: number;
  minute: number;
  title: string;
  body: string;
}

/** JS-день (0 = Пн … 6 = Вс, как в дневниках/курсе) → день Capacitor (1 = Вс … 7 = Сб). */
export function jsDayToCapacitorWeekday(jsDayMon0: number): number {
  const jsSun0 = (jsDayMon0 + 1) % 7;
  return jsSun0 + 1;
}

/**
 * Еженедельные повторы (напоминания о днях инъекций и т.п.).
 * Возвращает число поставленных. Вне native — 0. Ошибки плагина — тихий 0.
 */
export async function scheduleWeeklyReminders(items: WeeklyReminder[]): Promise<number> {
  if (isDesktopApp()) {
    if (items.length === 0) return 0;
    let scheduled = 0;
    for (const r of items) {
      const ok = await desktopScheduleRecurringNotification({
        id: Math.trunc(r.id),
        title: r.title,
        body: r.body,
        repeat: 'weekly',
        hour: r.hour,
        minute: r.minute,
        weekday: r.weekday,
      });
      if (ok) scheduled += 1;
    }
    return scheduled;
  }
  if (!isCapacitorNative() || items.length === 0) return 0;
  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    let perm: { display?: string } | null = null;
    try {
      perm = await LocalNotifications.requestPermissions();
    } catch {
      try {
        perm = await LocalNotifications.checkPermissions();
      } catch {
        return 0;
      }
    }
    // Без разрешения не ставим расписание — иначе UI соврал бы «поставлено».
    if (perm?.display !== 'granted') return 0;
    await LocalNotifications.schedule({
      notifications: items.map((r) => ({
        id: r.id,
        title: r.title,
        body: r.body,
        schedule: { on: { weekday: r.weekday, hour: r.hour, minute: r.minute } },
      })),
    });
    return items.length;
  } catch {
    return 0;
  }
}

/** Снять запланированные напоминания по id. Вне native — no-op. */
export async function cancelScheduledReminders(ids: number[]): Promise<void> {
  if (isDesktopApp()) {
    if (ids.length === 0) return;
    await desktopCancelNotifications(ids.map((id) => Math.trunc(id)));
    return;
  }
  if (!isCapacitorNative() || ids.length === 0) return;
  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    await LocalNotifications.cancel({ notifications: ids.map((id) => ({ id })) });
  } catch {
    /* ignore */
  }
}

/**
 * Строгая отмена запланированных напоминаний: true — плагин реально снял
 * (или снимать нечего / не native), false — сбой импорта или плагина.
 * В отличие от best-effort `cancelScheduledReminders`, ошибка не глотается —
 * вызывающий может честно сообщить о неудачной отмене и сохранить tracked id.
 */
export async function cancelScheduledRemindersStrict(ids: number[]): Promise<boolean> {
  if (isDesktopApp()) {
    if (ids.length === 0) return true;
    try {
      return await desktopCancelNotifications(ids.map((id) => Math.trunc(id)));
    } catch {
      return false;
    }
  }
  if (!isCapacitorNative() || ids.length === 0) return true;
  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    await LocalNotifications.cancel({ notifications: ids.map((id) => ({ id })) });
    return true;
  } catch {
    return false;
  }
}

export interface DailyReminder {
  id: number;
  hour: number;
  minute: number;
  title: string;
  body: string;
}

/**
 * Ежедневные повторы («каждый день в HH:MM»): взвешивание, приёмы пищи.
 * Возвращает число поставленных. Вне native — 0, ошибки плагина — тихий 0.
 */
export async function scheduleDailyReminders(items: DailyReminder[]): Promise<number> {
  if (isDesktopApp()) {
    if (items.length === 0) return 0;
    let scheduled = 0;
    for (const r of items) {
      const ok = await desktopScheduleRecurringNotification({
        id: Math.trunc(r.id),
        title: r.title,
        body: r.body,
        repeat: 'daily',
        hour: r.hour,
        minute: r.minute,
      });
      if (ok) scheduled += 1;
    }
    return scheduled;
  }
  if (!isCapacitorNative() || items.length === 0) return 0;
  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    let perm: { display?: string } | null = null;
    try {
      perm = await LocalNotifications.requestPermissions();
    } catch {
      try {
        perm = await LocalNotifications.checkPermissions();
      } catch {
        return 0;
      }
    }
    // Без разрешения не ставим расписание — иначе UI соврал бы «поставлено».
    if (perm?.display !== 'granted') return 0;
    await LocalNotifications.schedule({
      notifications: items.map((r) => ({
        id: r.id,
        title: r.title,
        body: r.body,
        // `on` с часом/минутой без даты = ежедневный повтор.
        schedule: { on: { hour: r.hour, minute: r.minute } },
      })),
    });
    return items.length;
  } catch {
    return 0;
  }
}

/**
 * Инициализация нативных push (APK). В Telegram/web — no-op (там свои механики).
 * onToken — сохранить токен на бэкенде для адресных рассылок (FCM).
 */
export async function initNativePush(onToken?: (token: string) => void): Promise<boolean> {
  if (!isCapacitorNative()) return false;
  try {
    const { PushNotifications } = await import('@capacitor/push-notifications');
    const perm = await PushNotifications.requestPermissions();
    if (perm.receive !== 'granted') return false;
    await PushNotifications.register();
    if (onToken) {
      await PushNotifications.addListener('registration', (t) => {
        try {
          onToken(t.value);
        } catch {
          /* ignore */
        }
      });
    }
    return true;
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------------ */
/* Share / files                                                       */
/* ------------------------------------------------------------------ */

export interface SharePayload {
  title?: string;
  text?: string;
  url?: string;
}

/**
 * Скопировать текст в буфер обмена: Clipboard API → textarea + execCommand.
 * Возвращает факт реального копирования (без «тихого успеха»).
 */
async function copyTextToClipboard(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    if (
      typeof navigator !== 'undefined' &&
      navigator.clipboard &&
      typeof navigator.clipboard.writeText === 'function'
    ) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* запрет доступа к буферу — пробуем fallback через textarea */
  }
  try {
    if (typeof document === 'undefined') return false;
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-1000px';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
      ta.setSelectionRange(0, ta.value.length);
    } catch {
      /* старые WebView без setSelectionRange */
    }
    const exec = (document as unknown as { execCommand?: (cmd: string) => boolean }).execCommand;
    const ok = typeof exec === 'function' ? !!document.execCommand('copy') : false;
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

/**
 * Поделиться: Capacitor Share → navigator.share → clipboard.
 * Windows desktop: системного Share-диалога нет — копируем текст в буфер
 * обмена (Clipboard API → textarea+execCommand), чтобы кнопка работала.
 */
export async function shareText(payload: SharePayload): Promise<boolean> {
  if (isDesktopApp()) {
    const desktopText = [payload.title, payload.text, payload.url].filter(Boolean).join('\n');
    return copyTextToClipboard(desktopText);
  }
  if (isCapacitorNative()) {
    try {
      const { Share } = await import('@capacitor/share');
      await Share.share({
        title: payload.title ?? '',
        text: payload.text ?? '',
        url: payload.url,
      });
      return true;
    } catch {
      /* пользователь закрыл диалог или плагин недоступен — пробуем web-путь */
    }
  }
  try {
    const nav = navigator as Navigator & {
      share?: (d: SharePayload) => Promise<void>;
    };
    if (typeof nav.share === 'function') {
      await nav.share(payload);
      return true;
    }
  } catch {
    return false;
  }
  try {
    const text = [payload.title, payload.text, payload.url].filter(Boolean).join('\n');
    if (text && navigator.clipboard) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* ignore */
  }
  return false;
}

/**
 * Сохранить текстовый файл: native — Filesystem (Documents, UTF-8) + гарантированный
 * Share через FileProvider (Documents или Cache fallback), web/telegram — <a download>.
 */
export async function saveTextFile(filename: string, text: string): Promise<boolean> {
  if (isDesktopApp()) {
    try {
      const res = await desktopSaveTextFile(filename, text);
      return res.saved === true;
    } catch {
      return false;
    }
  }
  if (isCapacitorNative()) {
    try {
      const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem');
      let savedUri: string | undefined;
      let cacheShareUri: string | undefined;
      try {
        const perm = await Filesystem.checkPermissions();
        if (perm?.publicStorage !== 'granted') {
          await Filesystem.requestPermissions().catch(() => undefined);
        }
      } catch {
        /* на новых версиях Android publicStorage permission может не требоваться */
      }
      try {
        const res = await Filesystem.writeFile({
          path: filename,
          data: text,
          directory: Directory.Documents,
          encoding: Encoding.UTF8,
          recursive: true,
        });
        savedUri = res.uri;
      } catch {
        /* Android Scoped Storage может блокировать Documents — пишем в Cache/Data ниже */
      }
      try {
        // file_paths.xml включает <cache-path path="."/>, поэтому Share с Cache URI работает на 100% устройств Android.
        const cRes = await Filesystem.writeFile({
          path: filename,
          data: text,
          directory: Directory.Cache,
          encoding: Encoding.UTF8,
          recursive: true,
        });
        cacheShareUri = cRes.uri;
      } catch {
        /* ignore */
      }
      if (!savedUri && !cacheShareUri) {
        const dRes = await Filesystem.writeFile({
          path: filename,
          data: text,
          directory: Directory.Data,
          encoding: Encoding.UTF8,
          recursive: true,
        });
        savedUri = dRes.uri;
      }
      const shareUri = cacheShareUri || savedUri;
      if (shareUri) {
        try {
          const { Share } = await import('@capacitor/share');
          await Share.share({ title: filename, url: shareUri });
        } catch {
          /* файл уже сохранён на устройстве — отмена системного шаринга не считается ошибкой */
        }
      }
      return Boolean(savedUri || cacheShareUri);
    } catch {
      return false;
    }
  }
  try {
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => {
      try {
        URL.revokeObjectURL(url);
      } catch {
        /* ignore */
      }
    }, 500);
    return true;
  } catch {
    return false;
  }
}

/** Сохранить JSON-бэкап во внутреннее хранилище APK (Directory.Data, UTF-8). Вне APK — no-op. */
export async function saveNativeJsonBackup(filename: string, data: unknown): Promise<boolean> {
  if (isDesktopApp()) return desktopWriteAppDataFile(filename, JSON.stringify(data));
  if (!isCapacitorNative()) return false;
  try {
    const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem');
    await Filesystem.writeFile({
      path: filename,
      data: JSON.stringify(data),
      directory: Directory.Data,
      encoding: Encoding.UTF8,
      recursive: true,
    });
    return true;
  } catch {
    return false;
  }
}

/** Прочитать JSON-бэкап из внутреннего хранилища APK (Directory.Data, UTF-8). Вне APK — null. */
export async function loadNativeJsonBackup<T = unknown>(filename: string): Promise<T | null> {
  if (isDesktopApp()) {
    try {
      const text = await desktopReadAppDataFile(filename);
      if (!text) return null;
      return JSON.parse(text) as T;
    } catch {
      return null;
    }
  }
  if (!isCapacitorNative()) return null;
  try {
    const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem');
    const res = await Filesystem.readFile({
      path: filename,
      directory: Directory.Data,
      encoding: Encoding.UTF8,
    });
    if (typeof res?.data !== 'string' || !res.data) return null;
    return JSON.parse(res.data) as T;
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* Camera / gallery                                                    */
/* ------------------------------------------------------------------ */

export interface PickedPhoto {
  /** dataUrl (web) или file:// URI (native). */
  uri: string;
  format: string;
  /** Native filesystem path, available for image decoders such as ML Kit. */
  nativePath?: string;
}

/**
 * Фото: native — системный диалог (камера/галерея),
 * остальные — <input type=file accept=image>.
 */
export async function pickPhoto(): Promise<PickedPhoto | null> {
  if (isCapacitorNative()) {
    try {
      const { Camera, CameraSource, CameraResultType } = await import('@capacitor/camera');
      const photo = await Camera.getPhoto({
        source: CameraSource.Prompt,
        resultType: CameraResultType.DataUrl,
        quality: 85,
      });
      if (photo.dataUrl) return { uri: photo.dataUrl, format: photo.format ?? 'jpeg' };
      if (photo.webPath) return { uri: photo.webPath, format: photo.format ?? 'jpeg' };
      return null;
    } catch {
      return null;
    }
  }
  try {
    return await new Promise<PickedPhoto | null>((resolve) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'image/*';
      input.onchange = () => {
        const file = input.files?.[0];
        if (!file) {
          resolve(null);
          return;
        }
        const reader = new FileReader();
        reader.onload = () =>
          resolve({
            uri: String(reader.result ?? ''),
            format: file.type.split('/')[1] ?? 'jpeg',
          });
        reader.onerror = () => resolve(null);
        reader.readAsDataURL(file);
      };
      input.oncancel = () => resolve(null);
      input.click();
    });
  } catch {
    return null;
  }
}

/**
 * Фото сразу с камеры (без системного выбора «камера/галерея»).
 * Для сценария «сфотографировать упаковку и распознать КБЖУ»: лишний
 * промежуточный диалог только замедляет путь на телефоне.
 * В web тот же путь доступен через `<input capture="environment">`.
 */
export async function pickCameraPhoto(): Promise<PickedPhoto | null> {
  if (isCapacitorNative()) {
    try {
      const { Camera, CameraSource, CameraResultType } = await import('@capacitor/camera');
      const photo = await Camera.getPhoto({
        source: CameraSource.Camera,
        resultType: CameraResultType.DataUrl,
        quality: 88,
      });
      if (photo.dataUrl) return { uri: photo.dataUrl, format: photo.format ?? 'jpeg' };
      if (photo.webPath) return { uri: photo.webPath, format: photo.format ?? 'jpeg' };
      return null;
    } catch {
      return null;
    }
  }
  try {
    return await new Promise<PickedPhoto | null>((resolve) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'image/*';
      input.setAttribute('capture', 'environment');
      input.onchange = () => {
        const file = input.files?.[0];
        if (!file) {
          resolve(null);
          return;
        }
        const reader = new FileReader();
        reader.onload = () => resolve({ uri: String(reader.result ?? ''), format: file.type.split('/')[1] ?? 'jpeg' });
        reader.onerror = () => resolve(null);
        reader.readAsDataURL(file);
      };
      input.oncancel = () => resolve(null);
      input.click();
    });
  } catch {
    return null;
  }
}

/** Photo-picker variant optimized for native barcode image decoding. */
export async function pickBarcodePhoto(): Promise<PickedPhoto | null> {
  if (!isCapacitorNative()) return pickPhoto();
  try {
    const { Camera, CameraSource, CameraResultType } = await import('@capacitor/camera');
    const photo = await Camera.getPhoto({ source: CameraSource.Prompt, resultType: CameraResultType.Uri, quality: 90 });
    const nativePath = photo.path || (/^(?:file|content):\/\//i.test(photo.webPath || '') ? photo.webPath : undefined);
    const uri = photo.webPath || photo.dataUrl || nativePath || '';
    return uri ? { uri, nativePath, format: photo.format ?? 'jpeg' } : null;
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* Video к подходу (Фаза 6, п.10)                                      */
/* ------------------------------------------------------------------ */

/**
 * Доступна ли запись видео. В вебе `Camera.recordVideo` не поддерживается —
 * UI обязан сказать это прямо, а не показывать кнопку, которая «ничего не делает».
 * Windows desktop пишет через getUserMedia + MediaRecorder, если API доступны.
 */
export function isVideoCaptureSupported(): boolean {
  if (isCapacitorNative()) return true;
  return isDesktopApp() && hasDesktopMediaCapture();
}

export interface PickedVideo {
  /** Постоянный URI файла (native), `idb:set-video/<id>` (desktop) или blob-URL (fallback до перезагрузки). */
  uri: string;
  /** true — ролик сохранён в постоянном хранилище и переживёт перезапуск приложения. */
  persistent?: boolean;
}

/** Есть ли в окружении камера и MediaRecorder (Windows Electron). */
function hasDesktopMediaCapture(): boolean {
  try {
    if (typeof navigator === 'undefined' || typeof navigator.mediaDevices?.getUserMedia !== 'function') {
      return false;
    }
    const scope = typeof window !== 'undefined' ? window : globalThis;
    return typeof (scope as unknown as { MediaRecorder?: unknown }).MediaRecorder === 'function';
  } catch {
    return false;
  }
}

function desktopMediaRecorderCtor(): typeof MediaRecorder | null {
  try {
    const scope = typeof window !== 'undefined' ? window : globalThis;
    const ctor = (scope as unknown as { MediaRecorder?: typeof MediaRecorder }).MediaRecorder;
    return typeof ctor === 'function' ? ctor : null;
  } catch {
    return null;
  }
}

function pickRecorderMimeType(Recorder: typeof MediaRecorder): string | undefined {
  try {
    if (typeof Recorder.isTypeSupported !== 'function') return undefined;
    for (const type of ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4']) {
      try {
        if (Recorder.isTypeSupported(type)) return type;
      } catch {
        /* пробуем следующий */
      }
    }
  } catch {
    /* ignore */
  }
  return undefined;
}

function appendDesktopOverlay(idAttr: string, label: string): HTMLDivElement {
  const overlay = document.createElement('div');
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', label);
  overlay.setAttribute(idAttr, '1');
  overlay.style.cssText = [
    'position:fixed',
    'inset:0',
    'z-index:9999',
    'display:flex',
    'flex-direction:column',
    'align-items:center',
    'justify-content:center',
    'gap:12px',
    'padding:16px',
    'box-sizing:border-box',
    'background:rgba(5,11,22,0.92)',
    'color:#f8fafc',
    'font-family:system-ui,-apple-system,Segoe UI,sans-serif',
  ].join(';');
  (document.body || document.documentElement).appendChild(overlay);
  return overlay;
}

function desktopOverlayButton(text: string, primary: boolean): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.textContent = text;
  btn.style.cssText = [
    'min-height:44px',
    'padding:10px 18px',
    'border-radius:12px',
    'font-size:13px',
    'font-weight:800',
    'cursor:pointer',
    primary ? 'border:none' : 'border:1px solid rgba(255,255,255,0.2)',
    primary ? 'background:linear-gradient(135deg,#ef4444,#dc2626)' : 'background:rgba(255,255,255,0.06)',
    primary ? 'color:#fff' : 'color:#f8fafc',
  ].join(';');
  return btn;
}

/**
 * Запись подхода в Windows desktop: getUserMedia + MediaRecorder.
 * Показывает превью с кнопками «Остановить и сохранить» / «Отмена» и
 * сохраняет Blob в IndexedDB (`idb:set-video/<id>`, переживает перезапуск).
 * Если хранилище недоступно — откат на blob-URL (живёт до перезагрузки) с
 * `persistent: false`, как раньше.
 */
function recordDesktopSetVideo(): Promise<PickedVideo | null> {
  if (typeof document === 'undefined' || typeof navigator === 'undefined') return Promise.resolve(null);
  const Recorder = desktopMediaRecorderCtor();
  if (!Recorder || !hasDesktopMediaCapture()) return Promise.resolve(null);
  let streamPromise: Promise<MediaStream>;
  try {
    streamPromise = navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false,
    });
  } catch {
    return Promise.resolve(null);
  }
  return streamPromise
    .then(
      (stream) =>
        new Promise<PickedVideo | null>((resolve) => {
          let done = false;
          let cancelled = false;
          let stopRequested = false;
          let recorder: MediaRecorder | null = null;
          let overlay: HTMLDivElement | null = null;
          let statusEl: HTMLDivElement | null = null;
          let timerId: ReturnType<typeof setInterval> | null = null;
          let keyHandler: ((event: KeyboardEvent) => void) | null = null;
          const chunks: Blob[] = [];
          const startedAt = Date.now();

          const finish = (result: PickedVideo | null) => {
            if (done) return;
            done = true;
            if (timerId !== null) {
              clearInterval(timerId);
              timerId = null;
            }
            if (keyHandler) {
              try {
                document.removeEventListener('keydown', keyHandler);
              } catch {
                /* ignore */
              }
              keyHandler = null;
            }
            if (recorder) {
              try {
                recorder.ondataavailable = null;
                recorder.onstop = null;
                recorder.onerror = null;
              } catch {
                /* ignore */
              }
              recorder = null;
            }
            try {
              stream.getTracks().forEach((track) => track.stop());
            } catch {
              /* ignore */
            }
            try {
              overlay?.remove();
            } catch {
              /* ignore */
            }
            overlay = null;
            resolve(result);
          };

          const cancel = () => {
            if (done) return;
            cancelled = true;
            stopRequested = true;
            try {
              if (recorder && recorder.state !== 'inactive') recorder.stop();
            } catch {
              /* ignore */
            }
            finish(null);
          };

          const requestStop = () => {
            if (done || stopRequested) return;
            stopRequested = true;
            try {
              if (recorder && recorder.state !== 'inactive') {
                recorder.stop();
                return;
              }
            } catch {
              /* ниже — завершаем без файла */
            }
            finish(null);
          };

          try {
            overlay = appendDesktopOverlay('data-he-desktop-recorder', 'Запись видео подхода');
            const card = document.createElement('div');
            card.style.cssText =
              'width:min(720px,100%);display:flex;flex-direction:column;align-items:stretch;gap:10px';

            const title = document.createElement('div');
            title.textContent = '🎥 Запись видео подхода';
            title.style.cssText = 'font-size:14px;font-weight:800;color:#f8fafc';

            const preview = document.createElement('video');
            preview.muted = true;
            preview.autoplay = true;
            preview.playsInline = true;
            preview.style.cssText = 'width:100%;max-height:60vh;border-radius:12px;background:#000;object-fit:contain';
            try {
              preview.srcObject = stream;
            } catch {
              /* превью не критично для записи */
            }

            statusEl = document.createElement('div');
            statusEl.setAttribute('role', 'status');
            statusEl.textContent = 'Идёт запись… 00:00';
            statusEl.style.cssText = 'font-size:12px;color:#fca5a5;text-align:center';

            const row = document.createElement('div');
            row.style.cssText = 'display:flex;gap:8px;justify-content:center;flex-wrap:wrap';

            const stopBtn = desktopOverlayButton('⏹ Остановить и сохранить', true);
            stopBtn.setAttribute('data-he-desktop-recorder-stop', '1');
            stopBtn.setAttribute('aria-label', 'Остановить запись и сохранить видео');
            stopBtn.addEventListener('click', requestStop);

            const cancelBtn = desktopOverlayButton('✕ Отмена', false);
            cancelBtn.setAttribute('data-he-desktop-recorder-cancel', '1');
            cancelBtn.setAttribute('aria-label', 'Отменить запись видео');
            cancelBtn.addEventListener('click', cancel);

            row.appendChild(stopBtn);
            row.appendChild(cancelBtn);
            card.appendChild(title);
            card.appendChild(preview);
            card.appendChild(statusEl);
            card.appendChild(row);
            overlay.appendChild(card);

            keyHandler = (event: KeyboardEvent) => {
              if (event.key === 'Escape') cancel();
            };
            document.addEventListener('keydown', keyHandler);

            const mimeType = pickRecorderMimeType(Recorder);
            recorder = new Recorder(stream, mimeType ? { mimeType } : undefined);
            recorder.ondataavailable = (event: BlobEvent) => {
              try {
                if (event.data && event.data.size > 0) chunks.push(event.data);
              } catch {
                /* ignore */
              }
            };
            recorder.onerror = () => finish(null);
            recorder.onstop = () => {
              if (cancelled || done) {
                finish(null);
                return;
              }
              let blob: Blob;
              let blobType: string;
              try {
                blobType = (recorder && recorder.mimeType) || chunks[0]?.type || mimeType || 'video/webm';
                blob = new Blob(chunks, { type: blobType });
                if (!blob.size) {
                  finish(null);
                  return;
                }
              } catch {
                finish(null);
                return;
              }
              if (statusEl) statusEl.textContent = 'Сохранение видео…';
              void saveSetVideoBlob(blob, { mime: blobType })
                .then((saved) => {
                  if (cancelled || done) {
                    // Пока шло сохранение, запись отменили — не оставляем осиротевший файл.
                    void deleteSetVideoBlob(saved.uri);
                    finish(null);
                    return;
                  }
                  finish({ uri: saved.uri, persistent: true });
                })
                .catch(() => {
                  if (cancelled || done) {
                    finish(null);
                    return;
                  }
                  try {
                    const url = URL.createObjectURL(blob);
                    finish(url ? { uri: url, persistent: false } : null);
                  } catch {
                    finish(null);
                  }
                });
            };
            recorder.start();
            timerId = setInterval(() => {
              const elapsed = Math.max(0, Math.floor((Date.now() - startedAt) / 1000));
              if (statusEl) {
                const mm = String(Math.floor(elapsed / 60)).padStart(2, '0');
                const ss = String(elapsed % 60).padStart(2, '0');
                statusEl.textContent = `Идёт запись… ${mm}:${ss}`;
              }
            }, 500);
          } catch {
            finish(null);
          }
        }),
    )
    .catch(() => null);
}

/**
 * Проигрывание blob:/data: (и разрешённого blob-URL из idb) видео подхода на
 * Windows desktop в модальном плеере (window.open для таких URL блокируется
 * Electron-обработчиком новых окон). `onClosed` вызывается один раз при
 * закрытии/ошибке плеера — по нему освобождается временный object URL.
 * true — метаданные загрузились и плеер открыт; false — ссылка битая/не загрузилась.
 */
function openDesktopVideoPlayer(uri: string, options?: { onClosed?: () => void }): Promise<boolean> {
  if (typeof document === 'undefined' || !document.body) return Promise.resolve(false);
  return new Promise<boolean>((resolve) => {
    let settled = false;
    let ready = false;
    let closedNotified = false;
    let overlay: HTMLDivElement | null = null;
    let video: HTMLVideoElement | null = null;
    let timerId: ReturnType<typeof setTimeout> | null = null;

    const settle = (ok: boolean) => {
      if (settled) return;
      settled = true;
      resolve(ok);
    };

    const notifyClosed = () => {
      if (closedNotified) return;
      closedNotified = true;
      try {
        options?.onClosed?.();
      } catch {
        /* ignore */
      }
    };

    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closePlayer(true);
    };

    const closePlayer = (result: boolean) => {
      if (timerId !== null) {
        clearTimeout(timerId);
        timerId = null;
      }
      try {
        document.removeEventListener('keydown', onKey);
      } catch {
        /* ignore */
      }
      try {
        video?.removeAttribute('src');
      } catch {
        /* ignore */
      }
      try {
        overlay?.remove();
      } catch {
        /* ignore */
      }
      video = null;
      overlay = null;
      notifyClosed();
      settle(result);
    };

    try {
      overlay = document.createElement('div');
      overlay.setAttribute('role', 'dialog');
      overlay.setAttribute('aria-modal', 'true');
      overlay.setAttribute('aria-label', 'Видео подхода');
      overlay.setAttribute('data-he-desktop-player', '1');
      overlay.style.cssText = [
        'position:fixed',
        'inset:0',
        'z-index:9999',
        'display:flex',
        'flex-direction:column',
        'background:#000',
        'color:#f8fafc',
        'font-family:system-ui,-apple-system,Segoe UI,sans-serif',
      ].join(';');

      const bar = document.createElement('div');
      bar.style.cssText = 'display:flex;align-items:center;gap:8px;padding:10px 12px;background:rgba(0,0,0,0.85)';
      const heading = document.createElement('div');
      heading.textContent = '🎥 Видео подхода';
      heading.style.cssText = 'flex:1;min-width:0;font-size:13px;font-weight:800';
      const closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.textContent = '✕';
      closeBtn.setAttribute('aria-label', 'Закрыть видео');
      closeBtn.setAttribute('data-he-desktop-player-close', '1');
      closeBtn.style.cssText =
        'width:44px;height:44px;border-radius:12px;border:1px solid rgba(255,255,255,0.2);background:rgba(255,255,255,0.08);color:#fff;font-size:16px;font-weight:800;cursor:pointer';
      closeBtn.addEventListener('click', () => closePlayer(true));
      bar.appendChild(heading);
      bar.appendChild(closeBtn);

      const v = document.createElement('video');
      v.controls = true;
      v.autoplay = true;
      v.muted = true;
      v.playsInline = true;
      v.setAttribute('data-he-desktop-player-video', '1');
      v.style.cssText = 'flex:1;min-height:0;width:100%;height:100%;object-fit:contain;background:#000';
      v.addEventListener('loadedmetadata', () => {
        ready = true;
        settle(true);
      });
      v.addEventListener('error', () => closePlayer(false));
      v.src = uri;
      if (settled) return;

      overlay.appendChild(bar);
      overlay.appendChild(v);
      document.body.appendChild(overlay);
      video = v;
      document.addEventListener('keydown', onKey);
      timerId = setTimeout(() => {
        if (!ready) closePlayer(false);
      }, 6000);
    } catch {
      closePlayer(false);
    }
  });
}

/**
 * Воспроизвести видео подхода, сохранённое в IndexedDB (`idb:set-video/...`)
 * на desktop: достаём Blob, делаем временный object URL и отдаём плееру;
 * URL освобождается при закрытии плеера (или если плеер не открылся).
 */
async function playDesktopIdbSetVideo(uri: string): Promise<boolean> {
  let blob: Blob | null = null;
  try {
    blob = await getSetVideoBlob(uri);
  } catch {
    blob = null;
  }
  if (!blob) return false;
  let objectUrl = '';
  try {
    objectUrl = URL.createObjectURL(blob);
  } catch {
    return false;
  }
  if (!objectUrl) return false;
  let revoked = false;
  const revoke = () => {
    if (revoked) return;
    revoked = true;
    try {
      URL.revokeObjectURL(objectUrl);
    } catch {
      /* ignore */
    }
  };
  const ok = await openDesktopVideoPlayer(objectUrl, { onClosed: revoke });
  if (!ok) revoke(); // плеер не открылся/не получил onClosed — не копим object URL
  return ok;
}

/**
 * Записать видео подхода камерой устройства. APK — Capacitor Camera; Windows
 * desktop — getUserMedia + MediaRecorder (Blob в IndexedDB, `idb:set-video/<id>`;
 * при сбое хранилища — blob-URL до перезагрузки).
 * `isPersistent: true` — ссылку сохраняем между запусками приложения (APK);
 * `saveToGallery: false` — ролик техники не обязан валяться в галерее.
 */
export async function recordSetVideo(): Promise<PickedVideo | null> {
  if (isCapacitorNative()) {
    try {
      const { Camera } = (await import('@capacitor/camera')) as unknown as {
        Camera: { recordVideo?: (o: Record<string, unknown>) => Promise<{ uri?: string }> };
      };
      if (!Camera?.recordVideo) return null;
      const res = await Camera.recordVideo({ saveToGallery: false, isPersistent: true, includeMetadata: true });
      const uri = String(res?.uri ?? '');
      return uri ? { uri } : null;
    } catch {
      return null;
    }
  }
  if (isDesktopApp()) return recordDesktopSetVideo();
  return null;
}

/**
 * Воспроизвести видео подхода: native — системный плеер, desktop — модальный
 * плеер для blob:/data:/idb:set-video/ (иначе внешнее окно), web — новая вкладка.
 * Возвращает false, если URI пустой/недоступен (ссылка протухла — файл удалён).
 */
export async function playSetVideo(uri: string): Promise<boolean> {
  const clean = String(uri ?? '').trim();
  if (!clean) return false;
  try {
    if (isCapacitorNative()) {
      const { Camera } = (await import('@capacitor/camera')) as unknown as {
        Camera: { playVideo?: (o: { uri: string }) => Promise<void> };
      };
      if (!Camera?.playVideo) return false;
      await Camera.playVideo({ uri: clean });
      return true;
    }
    if (isDesktopApp()) {
      if (isSetVideoUri(clean)) return await playDesktopIdbSetVideo(clean);
      if (/^(?:blob:|data:)/i.test(clean)) return await openDesktopVideoPlayer(clean);
      if (/^https?:/i.test(clean)) {
        window.open(clean, '_blank', 'noopener');
        return true;
      }
      return false;
    }
    window.open(clean, '_blank', 'noopener');
    return true;
  } catch {
    return false;
  }
}

/**
 * Преобразует сохранённый URI видео подхода в воспроизводимый WebView/браузерный URL.
 * blob:/data: (запись desktop/веб) возвращаются как есть; на desktop
 * `idb:set-video/<id>` достаётся из IndexedDB и превращается в новый blob-URL
 * (вызывающий освобождает его через URL.revokeObjectURL, когда плеер закрыт);
 * на web локальные Android-пути (`content://`, `file://`) дают null, чтобы
 * плеер не пытался загрузить недоступный URI.
 */
export async function resolvePlayableVideoUrl(uri: string): Promise<string | null> {
  const clean = String(uri ?? '').trim();
  if (!clean) return null;
  if (isDesktopApp() && isSetVideoUri(clean)) {
    try {
      const blob = await getSetVideoBlob(clean);
      if (!blob) return null;
      return URL.createObjectURL(blob) || null;
    } catch {
      return null;
    }
  }
  if (/^(https?:|blob:|data:)/i.test(clean)) return clean;
  if (isCapacitorNative()) {
    try {
      const { Capacitor } = await import('@capacitor/core');
      if (Capacitor && typeof Capacitor.convertFileSrc === 'function') {
        return Capacitor.convertFileSrc(clean);
      }
      return clean;
    } catch {
      return clean;
    }
  }
  return null;
}

/**
 * Лучшая попытка удалить файл видео подхода (APK — файл, desktop — запись
 * IndexedDB для idb:set-video/ или revoke blob-URL).
 * Не бросает: ссылку мы убираем в любом случае, а «файл остался» — не повод
 * ронять плеер.
 */
export async function deleteSetVideoFile(uri: string): Promise<boolean> {
  if (isDesktopApp()) {
    const clean = String(uri ?? '').trim();
    if (isSetVideoUri(clean)) {
      try {
        return await deleteSetVideoBlob(clean);
      } catch {
        return false;
      }
    }
    if (!/^blob:/i.test(clean)) return false;
    try {
      URL.revokeObjectURL(clean);
      return true;
    } catch {
      return false;
    }
  }
  if (!isCapacitorNative() || !uri) return false;
  try {
    const { Filesystem, Directory } = await import('@capacitor/filesystem');
    const clean = uri.trim();
    if (/^content:\/\//i.test(clean)) return false;
    if (/^file:\/\//i.test(clean) || clean.startsWith('/')) {
      // Для абсолютного URI НЕ передаём directory: Directory.Data, иначе Capacitor склеивает путь неверно.
      await Filesystem.deleteFile({ path: clean });
      return true;
    }
    await Filesystem.deleteFile({ path: clean, directory: Directory.Data });
    return true;
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------------ */
/* Barcode (MLKit, только APK)                                         */
/* ------------------------------------------------------------------ */

export type NativeBarcodeOutcome =
  | { status: 'scanned'; code: string }
  | { status: 'denied' }
  | { status: 'cancelled' }
  | { status: 'unavailable'; hint?: string };

function cleanBarcodeDigits(raw: string): string {
  return (raw || '').replace(/\D/g, '');
}

/**
 * Нативный сканер штрихкодов для АПК (Google MLKit, системный UI).
 * Вне native — всегда {status:'unavailable'}. Ничего не бросает наружу.
 * Форматы ограничены товарными (EAN-13/8, UPC-A/E + CODE_128/39/ITF) —
 * так сканер цепляется быстрее и не хватает QR со стен.
 */
export async function scanNativeBarcode(): Promise<NativeBarcodeOutcome> {
  if (!isCapacitorNative()) return { status: 'unavailable' };
  try {
    const mod = await import('@capacitor-mlkit/barcode-scanning');
    const scanner = (mod as unknown as { BarcodeScanner?: any }).BarcodeScanner;
    if (!scanner) return { status: 'unavailable', hint: 'no-plugin' };
    try {
      const sup = await scanner.isSupported();
      if (sup && sup.supported === false) return { status: 'unavailable', hint: 'no-camera' };
    } catch {
      /* isSupported опционален — пробуем дальше */
    }
    try {
      const perm = await scanner.checkPermissions();
      let camera = (perm as { camera?: string })?.camera;
      if (camera !== 'granted') {
        try {
          const req = await scanner.requestPermissions();
          camera = (req as { camera?: string })?.camera;
        } catch {
          return { status: 'denied' };
        }
      }
      if (camera === 'denied' || camera === 'prompt-with-rationale') {
        // «prompt-with-rationale» на части прошивок означает «спросить ещё раз
        // бессмысленно — только настройки». Отдаём denied, UI ведёт в настройки.
        if (camera === 'denied') return { status: 'denied' };
      }
      if (camera !== 'granted' && camera !== 'limited') return { status: 'denied' };
    } catch {
      return { status: 'denied' };
    }
    // Android: системному сканеру нужен модуль Google Barcode Scanner.
    // Если его нет — запускаем установку и просим повторить (модуль ставится асинхронно).
    try {
      if (typeof scanner.isGoogleBarcodeScannerModuleAvailable === 'function') {
        const avail = await scanner.isGoogleBarcodeScannerModuleAvailable();
        if (avail && avail.available === false) {
          let started = false;
          try {
            // Plugin docs: this only starts an asynchronous install. Tell the UI
            // to expose retry instead of assuming a second probe means ready.
            await scanner.installGoogleBarcodeScannerModule();
            started = true;
          } catch {
            /* нет Google-сервисов — модуль не поставится никогда */
          }
          // Устройства без Play Market/Google-сервисов (Huawei, Honor) модуль
          // не ставят НИКОГДА. Раньше UI велел «подождать и нажать ещё раз» —
          // это вечный тупик на устройствах без GMS. Отдаём отдельный код.
          return started
            ? { status: 'unavailable', hint: 'installing-module' }
            : { status: 'unavailable', hint: 'no-gms' };
        }
      }
    } catch {
      /* iOS / older Play Services: attempt scan anyway. */
    }
    const { BarcodeFormat } = await import('@capacitor-mlkit/barcode-scanning');
    let result: { barcodes?: Array<{ displayValue?: string; rawValue?: string }> };
    try {
      result = await scanner.scan({
        formats: [
          BarcodeFormat.Ean13,
          BarcodeFormat.Ean8,
          BarcodeFormat.UpcA,
          BarcodeFormat.UpcE,
          BarcodeFormat.Code128,
          BarcodeFormat.Code39,
          BarcodeFormat.Itf,
        ],
        autoZoom: true,
      });
    } catch (e) {
      const msg = String((e as { message?: unknown })?.message ?? e ?? '');
      // Пользователь закрыл системный сканер крестом — это отмена, не ошибка.
      if (/cancel|cancell|dismiss|closed|abort/i.test(msg)) return { status: 'cancelled' };
      return { status: 'unavailable', hint: msg.slice(0, 120) };
    }
    const first =
      result?.barcodes?.find(
        (entry: { displayValue?: string; rawValue?: string }) =>
          cleanBarcodeDigits(entry?.displayValue || entry?.rawValue || '').length >= 8,
      ) || result?.barcodes?.[0];
    const code = cleanBarcodeDigits(first?.displayValue || first?.rawValue || '');
    if (!code) return { status: 'cancelled' };
    try {
      await haptics('medium');
    } catch {
      /* ignore */
    }
    return { status: 'scanned', code };
  } catch {
    return { status: 'unavailable', hint: 'import-failed' };
  }
}

/** Decode an existing image with native ML Kit before using the WebView decoder. */
export async function scanNativeBarcodeImage(path: string): Promise<string | null> {
  if (!isCapacitorNative() || !path) return null;
  try {
    const mod = await import('@capacitor-mlkit/barcode-scanning');
    const scanner = (mod as unknown as { BarcodeScanner?: any }).BarcodeScanner;
    const { BarcodeFormat } = mod;
    if (!scanner?.readBarcodesFromImage) return null;
    const result = await scanner.readBarcodesFromImage({
      path,
      formats: [
        BarcodeFormat.Ean13,
        BarcodeFormat.Ean8,
        BarcodeFormat.UpcA,
        BarcodeFormat.UpcE,
        BarcodeFormat.Code128,
        BarcodeFormat.Itf,
      ],
    });
    const found = result?.barcodes?.find(
      (entry: { displayValue?: string; rawValue?: string }) =>
        cleanBarcodeDigits(entry?.displayValue || entry?.rawValue || '').length >= 8,
    );
    const code = cleanBarcodeDigits(found?.displayValue || found?.rawValue || '');
    return code.length >= 8 ? code : null;
  } catch {
    return null;
  }
}

/** For image pickers that return a dataUrl, ML Kit needs a native file path. */
export async function persistBarcodePhoto(uri: string, format = 'jpeg'): Promise<string | null> {
  if (!isCapacitorNative() || !uri) return null;
  if (/^(?:file|content):\/\//i.test(uri)) return uri;
  try {
    const { dataUrlToBlob } = await import('../engines/ocr-preprocess');
    const blob = dataUrlToBlob(uri);
    if (!blob) return null;
    const { Filesystem, Directory } = await import('@capacitor/filesystem');
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let binary = '';
    for (let offset = 0; offset < bytes.length; offset += 0x8000)
      binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
    const mime = blob.type || (format.toLowerCase() === 'png' ? 'image/png' : 'image/jpeg');
    const ext = mime === 'image/png' ? 'png' : 'jpg';
    const saved = await Filesystem.writeFile({
      path: `barcode-scan-${Date.now()}.${ext}`,
      data: btoa(binary),
      directory: Directory.Cache,
    });
    return saved.uri || null;
  } catch {
    return null;
  }
}

export async function deleteTemporaryBarcodePhoto(path: string): Promise<void> {
  if (!isCapacitorNative() || !path || !path.includes('barcode-scan-')) return;
  try {
    const { Filesystem, Directory } = await import('@capacitor/filesystem');
    const cacheMarker = '/CACHE/';
    const normalizedPath = path.replace(/\\/g, '/');
    const cacheIndex = normalizedPath.toUpperCase().lastIndexOf(cacheMarker);
    const relativePath =
      cacheIndex >= 0
        ? normalizedPath.slice(cacheIndex + cacheMarker.length)
        : normalizedPath.split('/').pop() || normalizedPath;
    await Filesystem.deleteFile({ path: relativePath, directory: Directory.Cache });
  } catch {
    /* cache cleanup is best-effort */
  }
}

/** Открыть настройки приложения (выдать доступ к камере после отказа). Вне native — false. */
export async function openNativeAppSettings(): Promise<boolean> {
  if (!isCapacitorNative()) return false;
  try {
    const mod = await import('@capacitor-mlkit/barcode-scanning');
    const scanner = (mod as unknown as { BarcodeScanner?: any }).BarcodeScanner;
    if (!scanner?.openSettings) return false;
    await scanner.openSettings();
    return true;
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------------ */
/* Device / network                                                    */
/* ------------------------------------------------------------------ */

/** Информация об устройстве: Capacitor Device → userAgent fallback. */
export async function getDeviceInfo(): Promise<DeviceInfo> {
  const fallback: DeviceInfo = {
    platform: 'web',
    model: typeof navigator !== 'undefined' ? navigator.platform : 'unknown',
    osVersion: '',
    appVersion: '',
  };
  if (isDesktopApp()) {
    const info = await desktopGetInfo();
    return {
      platform: info?.platform || 'win32',
      model: 'Desktop',
      osVersion: info?.osVersion || '',
      appVersion: info?.version || '',
    };
  }
  if (!isCapacitorNative()) return fallback;
  // Версия APK критична для авто-обновления (сравнивается с тегом релиза),
  // поэтому читается отдельно: сбой Device.getId()/getInfo() не должен её терять.
  let appVersion = '';
  try {
    const { App } = await import('@capacitor/app');
    appVersion = (await App.getInfo()).version ?? '';
  } catch {
    /* версия приложения опциональна */
  }
  try {
    const { Device } = await import('@capacitor/device');
    const info = await Device.getInfo();
    let idText = '';
    try {
      const id = await Device.getId();
      idText = id.identifier ?? '';
    } catch {
      /* id — не критичен */
    }
    return {
      platform: info.platform || idText || 'android',
      model: info.model ?? fallback.model,
      osVersion: info.osVersion ?? '',
      appVersion,
    };
  } catch {
    return { ...fallback, appVersion };
  }
}

export function isOnline(): boolean {
  try {
    return typeof navigator === 'undefined' ? true : navigator.onLine;
  } catch {
    return true;
  }
}

export function watchOnline(cb: (online: boolean) => void): () => void {
  const on = () => cb(true);
  const off = () => cb(false);
  try {
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
  } catch {
    return () => {};
  }
  return () => {
    try {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    } catch {
      /* ignore */
    }
  };
}

/* ------------------------------------------------------------------ */
/* Native chrome: status bar, splash, back button                       */
/* ------------------------------------------------------------------ */

/**
 * Статус-бар/навбар + сплэш для APK. Вне native — no-op.
 * Тема иконок задаётся для ОБЕИХ панелей через SystemBars.setStyle
 * (@capacitor/core 8): на Android 15/16 legacy StatusBar.setBackgroundColor
 * и overlaysWebView уже не работают. StatusBar остаётся фолбэком для старых
 * ядер и для цвета плашки на Android < 15 / iOS.
 */
export async function initNativeChrome(bgColor = '#0b0d11', style: 'dark' | 'light' = 'dark'): Promise<void> {
  if (!isCapacitorNative()) return;
  const darkIcons = style === 'light';
  let systemBarsApplied = false;
  try {
    const { SystemBars, SystemBarsStyle } = await import('@capacitor/core');
    await SystemBars.setStyle({ style: darkIcons ? SystemBarsStyle.Light : SystemBarsStyle.Dark });
    systemBarsApplied = true;
  } catch {
    /* старый @capacitor/core без SystemBars — уйдём в legacy StatusBar */
  }
  try {
    const { StatusBar, Style } = await import('@capacitor/status-bar');
    if (!systemBarsApplied) {
      try {
        await StatusBar.setStyle({ style: darkIcons ? Style.Light : Style.Dark });
      } catch {
        /* ignore */
      }
    }
    let allowLegacyColor = true;
    try {
      const { Device } = await import('@capacitor/device');
      const info = await Device.getInfo();
      if (info.platform === 'android') {
        const major = parseInt(String(info.osVersion || '').split('.')[0], 10);
        allowLegacyColor = !Number.isFinite(major) || major < 15;
      }
    } catch {
      /* нет Device — вызов цвета всё равно безопасен (no-op на API 35+) */
    }
    if (allowLegacyColor) {
      try {
        await StatusBar.setBackgroundColor({ color: bgColor });
      } catch {
        /* ignore */
      }
    }
  } catch {
    /* ignore */
  }
  try {
    const { SplashScreen } = await import('@capacitor/splash-screen');
    await SplashScreen.hide();
  } catch {
    /* ignore */
  }
}

/**
 * Стек перехватчиков аппаратной кнопки «назад» (АПК).
 * Регистрируется из UI: открытый лист выбора, диалог подтверждения, шаг
 * мастера. Обрабатывает последний зарегистрированный (LIFO). Без этого
 * системная «назад» при открытом оверлее выбрасывала на главную вкладку.
 */
const backInterceptors: Array<() => boolean> = [];

/** Возвращает unsubscribe. */
export function registerBackInterceptor(fn: () => boolean): () => void {
  backInterceptors.push(fn);
  return () => {
    const i = backInterceptors.indexOf(fn);
    if (i >= 0) backInterceptors.splice(i, 1);
  };
}

/**
 * Прогон стека перехватчиков (LIFO). Возвращает true, если верхний слой
 * обработал «назад». Используют и Android-кнопка, и Telegram BackButton.
 */
export function runBackInterceptors(): boolean {
  for (let i = backInterceptors.length - 1; i >= 0; i--) {
    let handled = false;
    try {
      handled = backInterceptors[i]();
    } catch {
      handled = false;
    }
    if (handled) return true;
  }
  return false;
}

/**
 * Системная кнопка «назад» Android. Возвращает unsubscribe.
 * В Telegram/web — no-op (там свои BackButton/история).
 */
export async function setupNativeBackButton(onBack: () => boolean | void): Promise<() => void> {
  if (!isCapacitorNative()) return () => {};
  try {
    const { App } = await import('@capacitor/app');
    const sub = await App.addListener('backButton', () => {
      try {
        // 1) Открытые оверлеи кардио/еды/подтверждений закрываются первыми.
        if (runBackInterceptors()) return;
        const handled = onBack();
        if (handled === false) {
          // Явно не перехвачено — сворачиваем приложение штатно.
          void App.minimizeApp().catch(() => App.exitApp().catch(() => {}));
        }
      } catch {
        /* ignore */
      }
    });
    return () => {
      try {
        void sub.remove();
      } catch {
        /* ignore */
      }
    };
  } catch {
    return () => {};
  }
}

/* ------------------------------------------------------------------ */
/* Biometry: APK → BiometryPlugin (BiometricPrompt), web → WebAuthn     */
/* ------------------------------------------------------------------ */

/**
 * Платформенный WebAuthn в Android WebView НЕ работает: origin Capacitor
 * (`https://localhost`) не связан с пакетом приложения через Digital Asset
 * Links, поэтому `isUserVerifyingPlatformAuthenticatorAvailable()` отвечает
 * false, а `credentials.create()` падает NotAllowedError. Снаружи это
 * выглядело ровно как «биометрия не работает»: карточка «недоступна»,
 * отпечаток при входе не предлагается.
 *
 * Поэтому в APK спрашиваем нативный плагин `BiometryPlugin`
 * (`androidx.biometric` → системный BiometricPrompt), а WebAuthn оставляем
 * фолбэком для браузера/PWA, где платформенный аутентификатор есть.
 */
const BIOMETRY_QUERY_TIMEOUT_MS = 4000;
/** Системный диалог: человеку нужно время, но не бесконечность. */
const BIOMETRY_PROMPT_TIMEOUT_MS = 90000;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function biometryPlugin(): Promise<{ plugin: any } | null> {
  if (!isCapacitorNative()) return null;
  try {
    const { Capacitor, registerPlugin } = await import('@capacitor/core');
    // Без нативной регистрации прокси уходит в «not implemented».
    if (!Capacitor.isPluginAvailable('Biometry')) return null;
    // Не возвращаем прокси напрямую: он thenable, и async-функция ассимилирует
    // `.then` → "Biometry.then() is not implemented" и вечное ожидание.
    return { plugin: registerPlugin('Biometry') };
  } catch {
    return null;
  }
}

function bufToB64url(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64urlToBuf(s: string): Uint8Array {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function randomChallenge(): Uint8Array {
  const c = new Uint8Array(32);
  crypto.getRandomValues(c);
  return c;
}

const CRED_KEY = 'he_webauthn_cred_v1';

/** Удалить зарегистрированный биометрический ключ (выключение биометрии). */
export function disableBiometrics(): void {
  try {
    localStorage.removeItem(CRED_KEY);
  } catch {
    /* ignore */
  }
}

/** WebAuthn-путь (браузер/PWA): есть ли платформенный аутентификатор. */
async function isWebAuthnPlatformAvailable(): Promise<boolean> {
  try {
    const PKC = window.PublicKeyCredential;
    if (!PKC || typeof PKC.isUserVerifyingPlatformAuthenticatorAvailable !== 'function') return false;
    return await PKC.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

/** Доступна ли биометрия: в APK — записанный отпечаток/лицо в системе. */
export async function isBiometricAvailable(): Promise<boolean> {
  const live = await biometryPlugin();
  if (live) {
    try {
      const ret = await withTimeout(
        live.plugin.checkAvailability() as Promise<{ available?: boolean }>,
        BIOMETRY_QUERY_TIMEOUT_MS,
        'Biometry.checkAvailability',
      );
      return ret?.available === true;
    } catch {
      return false;
    }
  }
  return isWebAuthnPlatformAvailable();
}

/** WebAuthn-фолбэк: регистрация ключа при первом входе, дальше — assertion. */
async function authenticateWebAuthn(reason: string): Promise<boolean> {
  try {
    void reason;
    if (!(await isWebAuthnPlatformAvailable())) return false;
    const stored = (() => {
      try {
        return localStorage.getItem(CRED_KEY);
      } catch {
        return null;
      }
    })();
    if (!stored) {
      const cred = (await navigator.credentials.create({
        publicKey: {
          challenge: randomChallenge() as BufferSource,
          rp: { name: 'Health Engine' },
          user: {
            id: randomChallenge() as BufferSource,
            name: 'he-user',
            displayName: 'Health Engine',
          },
          pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
          authenticatorSelection: {
            authenticatorAttachment: 'platform',
            userVerification: 'required',
          },
          timeout: 60000,
          attestation: 'none',
        },
      })) as PublicKeyCredential | null;
      if (!cred) return false;
      try {
        localStorage.setItem(CRED_KEY, bufToB64url(cred.rawId));
      } catch {
        /* ignore */
      }
      return true;
    }
    const assertion = (await navigator.credentials.get({
      publicKey: {
        challenge: randomChallenge() as BufferSource,
        allowCredentials: [{ type: 'public-key', id: b64urlToBuf(stored) as BufferSource }],
        userVerification: 'required',
        timeout: 60000,
      },
    })) as PublicKeyCredential | null;
    return !!assertion;
  } catch {
    return false;
  }
}

/**
 * Разблокировка биометрией. Возвращает true только при реальном
 * подтверждении пользователем. Любая ошибка/отмена = false.
 * В APK — системный BiometricPrompt (нативный плагин `Biometry`).
 */
export async function authenticateWithBiometrics(reason = 'Разблокировка Health Engine'): Promise<boolean> {
  const live = await biometryPlugin();
  if (live) {
    const plugin = live.plugin;
    try {
      const en = typeof navigator !== 'undefined' && (navigator.language || '').startsWith('en');
      const ret = await withTimeout(
        plugin.authenticate({
          title: 'Health Engine',
          reason,
          cancelText: en ? 'Cancel' : 'Отмена',
        }) as Promise<{ ok?: boolean }>,
        BIOMETRY_PROMPT_TIMEOUT_MS,
        'Biometry.authenticate',
      );
      return ret?.ok === true;
    } catch {
      return false;
    }
  }
  return authenticateWebAuthn(reason);
}

/* ------------------------------------------------------------------ */
/* Self-update без сторов (APK → APK). Java: AppUpdaterPlugin          */
/* ------------------------------------------------------------------ */

export type ApkDownloadState = 'pending' | 'downloading' | 'done' | 'failed';

export interface ApkDownloadStatus {
  status: ApkDownloadState;
  /** 0..1 (total может быть неизвестен — тогда 0 до done). */
  progress: number;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function appUpdaterPlugin(): Promise<{ plugin: any } | null> {
  if (!isCapacitorNative()) return null;
  try {
    const { Capacitor, registerPlugin } = await import('@capacitor/core');
    if (!Capacitor.isPluginAvailable('AppUpdater')) return null;
    // Прокси thenable: возвращать его из async-функции нельзя (см. biometryPlugin).
    return { plugin: registerPlugin('AppUpdater') };
  } catch {
    return null;
  }
}

/** Поставить APK в очередь DownloadManager. Возвращает downloadId или null. */
export async function startApkDownload(url: string): Promise<number | null> {
  try {
    const live = await appUpdaterPlugin();
    if (!live) return null;
    const ret = await live.plugin.downloadApk({ url });
    const id = Number(ret?.downloadId);
    return Number.isFinite(id) && id >= 0 ? id : null;
  } catch {
    return null;
  }
}

/** Статус закачки. Вне native — всегда failed (баннер тихо прячется). */
export async function pollApkDownload(downloadId: number): Promise<ApkDownloadStatus> {
  const fallback: ApkDownloadStatus = { status: 'failed', progress: 0 };
  try {
    const live = await appUpdaterPlugin();
    if (!live) return fallback;
    const ret = await live.plugin.downloadStatus({ downloadId: String(downloadId) });
    const status = String(ret?.status ?? 'failed');
    const progress = Number(ret?.progress ?? 0);
    return {
      status: status === 'done' || status === 'downloading' || status === 'pending' ? status : 'failed',
      progress: Number.isFinite(progress) ? Math.min(1, Math.max(0, progress)) : 0,
    };
  } catch {
    return fallback;
  }
}

/**
 * Открыть скачанный APK системным установщиком.
 * @returns true — установщик открыт; 'blocked' — запрещены неизвестные
 * источники (вести в настройки); false — иная ошибка.
 */
export async function installDownloadedApk(): Promise<true | 'blocked' | false> {
  try {
    const live = await appUpdaterPlugin();
    if (!live) return false;
    await live.plugin.installApk();
    return true;
  } catch (e) {
    try {
      const msg = String((e as { message?: unknown })?.message ?? e);
      if (msg.includes('UNKNOWN_SOURCES_BLOCKED')) return 'blocked';
    } catch {
      /* ignore */
    }
    return false;
  }
}

/** Экран «Установка неизвестных приложений» для нашего пакета. */
export async function openUnknownSourcesSettings(): Promise<boolean> {
  try {
    const live = await appUpdaterPlugin();
    if (!live) return false;
    await live.plugin.openUnknownSourcesSettings();
    return true;
  } catch {
    return false;
  }
}
