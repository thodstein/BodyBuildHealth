export async function requestPushPermission(): Promise<boolean> {
  try {
    if (typeof Notification === 'undefined') return false;
    if (Notification.permission === 'granted') return true;
    if (Notification.permission === 'denied') return false;
    if (typeof Notification.requestPermission !== 'function') return false;
    const perm = await Notification.requestPermission();
    return perm === 'granted';
  } catch {
    return false;
  }
}

export function scheduleOverdueReminder(checkpointType: string, dueDate: string) {
  if (!('serviceWorker' in navigator)) return;
  const reminder = {
    type: 'lab_reminder',
    checkpoint: checkpointType,
    due: dueDate,
    id: `rem_${checkpointType}_${Date.now()}`,
  };
  localStorage.setItem('pending_reminders', JSON.stringify([...getPendingReminders(), reminder]));
}

function getPendingReminders(): any[] {
  try {
    return JSON.parse(localStorage.getItem('pending_reminders') || '[]');
  } catch {
    return [];
  }
}

/**
 * Локальное web-уведомление. Возвращает true только если оно реально показано.
 * `navigator.serviceWorker.ready` намеренно НЕ ждём: public/sw.js самоуничтожается,
 * и ready мог бы висеть вечно — берём уже зарегистрированный SW, иначе new Notification.
 */
export async function triggerLocalPush(title: string, body: string): Promise<boolean> {
  try {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return false;
    const options = { body, icon: '/icon.png', tag: 'health-engine' };
    try {
      const sw = typeof navigator !== 'undefined' ? navigator.serviceWorker : undefined;
      if (sw && typeof sw.getRegistration === 'function') {
        const registration = await sw.getRegistration().catch(() => null);
        if (registration && typeof registration.showNotification === 'function') {
          await registration.showNotification(title, options);
          return true;
        }
      }
    } catch {
      /* ServiceWorker недоступен — пробуем Notification напрямую */
    }
    new Notification(title, options);
    return true;
  } catch {
    return false;
  }
}
