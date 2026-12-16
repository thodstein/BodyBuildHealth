/**
 * strength-sport-storage.ts — сохранение планов ТА/стронг (изолированно).
 * Миграция v1→v3: старые планы без velocityHistory/distanceM/timeCapS/week.taper → добавляем поля.
 */
import type { StrengthSportPlan } from './strength-sport.types';
import { getStrengthSportPattern } from './strength-sport-split-patterns';
import { usedPlaceholderKeysForPlan } from './strength-sport-pool.engine';

const KEY = 'he_strength_sport_plan_v1';
const LIST_KEY = 'he_strength_sport_plans_v1';
const MIGRATED_KEY = 'he_strength_sport_migrated_v3';

function migratePlan(p: any): any {
  if (!p || typeof p !== 'object') return p;
  // v1→v3: ensure inputSnapshot.velocityHistory exists
  if (!p.inputSnapshot) p.inputSnapshot = {};
  if (p.inputSnapshot.velocityHistory === undefined) p.inputSnapshot.velocityHistory = undefined;
  // Старые rolling-планы хранили в daysPerWeek фактический максимум (6),
  // без sessionsPerWeekActual. Возвращаем слайдер к длине цикла и сохраняем
  // фактическую частоту отдельно, иначе экспорт считает неделю 6-дневной.
  const savedPattern = getStrengthSportPattern(String(p.inputSnapshot.patternId || ''));
  if (savedPattern && savedPattern.rotationDays < 7) {
    if (p.inputSnapshot.daysPerWeek !== savedPattern.sessionsPerRotation)
      p.inputSnapshot.daysPerWeek = savedPattern.sessionsPerRotation;
    if (p.inputSnapshot.sessionsPerWeekActual == null && Array.isArray(p.weeksData) && p.weeksData.length) {
      const actual = p.weeksData.reduce((a: number, w: any) => Math.max(a, w.sessions?.length || 0), 0);
      if (actual > 0) p.inputSnapshot.sessionsPerWeekActual = actual;
    }
  }
  if (p.inputSnapshot.velocityLossPct === undefined) p.inputSnapshot.velocityLossPct = undefined;
  // ensure workSets have distanceM/timeCapS for carries
  if (Array.isArray(p.weeksData)) {
    for (const wk of p.weeksData) {
      if (wk.taper === undefined) wk.taper = false;
      if (wk.phase === undefined) wk.phase = 'accumulation';
      if (Array.isArray(wk.sessions))
        for (const sess of wk.sessions) {
          if (Array.isArray(sess.exercises))
            for (const ex of sess.exercises) {
              if (!Array.isArray(ex.workSets)) ex.workSets = [];
              for (const ws of ex.workSets) {
                if (ws.distanceM === undefined && ws.timeCapS === undefined) {
                  // leave as is — non-carry
                }
                if (ws.pct === undefined) ws.pct = 0;
                if (ws.tempo === undefined) ws.tempo = ex.tempo || '2-0-1-0';
                if (ws.restSeconds === undefined) ws.restSeconds = ex.restSeconds || 120;
              }
              if (ex.sets !== ex.workSets.length) ex.sets = ex.workSets.length;
            }
        }
      if (wk.totalSets === undefined)
        wk.totalSets = wk.sessions.reduce(
          (a: any, s: any) => a + s.exercises.reduce((x: any, e: any) => x + e.sets, 0),
          0,
        );
      if (wk.totalTonnage === undefined)
        wk.totalTonnage = wk.sessions.reduce(
          (a: any, s: any) =>
            a +
            s.exercises.reduce(
              (x: any, e: any) => x + e.workSets.reduce((q: any, w: any) => q + w.weight * w.reps, 0),
              0,
            ),
          0,
        );
    }
  }
  if (!Array.isArray(p.rationale)) p.rationale = [];
  if (!p.validation) p.validation = { ok: true, warnings: [], errors: [] };
  // Старые/импортированные планы получают актуальный список placeholder-ПМ
  // (поле появилось позже; считается по фактическим упражнениям и workMax).
  const placeholderKeys = usedPlaceholderKeysForPlan(p.weeksData, p.workMax);
  p.usedPlaceholderWorkMax = placeholderKeys.length ? placeholderKeys : undefined;
  return p;
}

export function migrateStrengthSportStorage(): boolean {
  try {
    if (localStorage.getItem(MIGRATED_KEY) === 'v3') return false;
    let migrated = false;
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const p = JSON.parse(raw);
      const m = migratePlan(p);
      if (JSON.stringify(m) !== raw) {
        localStorage.setItem(KEY, JSON.stringify(m));
        migrated = true;
      }
    }
    const rawList = localStorage.getItem(LIST_KEY);
    if (rawList) {
      const arr = JSON.parse(rawList);
      if (Array.isArray(arr)) {
        const out = arr.map(migratePlan);
        if (JSON.stringify(out) !== rawList) {
          localStorage.setItem(LIST_KEY, JSON.stringify(out.slice(0, 20)));
          migrated = true;
        }
      }
    }
    localStorage.setItem(MIGRATED_KEY, 'v3');
    return migrated;
  } catch (e) {
    // Миграция не прошла — честно предупреждаем (раньше был беззвучный catch:
    // битое хранилище выглядело как «плана нет»).
    try {
      console.warn('[SS storage] миграция не выполнена:', e);
    } catch {}
    try {
      localStorage.setItem(MIGRATED_KEY, 'v3');
    } catch {}
    return false;
  }
}

/** Стабильный отпечаток входов сборки: одинаковый snapshot = та же сборка (id не в счёт). */
function planInputHash(plan: StrengthSportPlan): string {
  const snap: any = (plan as any)?.inputSnapshot;
  if (!snap || typeof snap !== 'object') return '';
  try {
    const entries = Object.keys(snap)
      .sort()
      .filter((k) => snap[k] !== undefined)
      .map((k) => [k, snap[k]]);
    return JSON.stringify(entries);
  } catch {
    return '';
  }
}

/** Возвращает true, если план действительно записан. false = квота/хранилище недоступно
 *  (раньше был void + безусловное событие «сохранено»: UI и хабы вели себя так,
 *  будто план записан, а после перезагрузки он исчезал). */
export function saveStrengthSportPlan(plan: StrengthSportPlan): boolean {
  let ok = false;
  try {
    // savedAt — для хронологии года: история остаётся newest-first (UI), а
    // buildAnnualFromSS сортирует по дате/времени по возрастанию.
    const saved: StrengthSportPlan & { savedAt: string } = { ...plan, savedAt: new Date().toISOString() };
    localStorage.setItem(KEY, JSON.stringify(saved));
    const list: StrengthSportPlan[] = loadStrengthSportPlans();
    const hash = planInputHash(saved);
    // Новый план с тем же входным snapshot заменяет старый, а не добавляет дубликат:
    // id у пересборки новый, поэтому дедуп идёт по inputHash.
    const next = list.filter((p) => p.id !== saved.id && (!hash || planInputHash(p) !== hash));
    next.unshift(saved);
    localStorage.setItem(LIST_KEY, JSON.stringify(next.slice(0, 20)));
    ok = true;
  } catch (e) {
    // Квота/приватный режим — план НЕ сохранён. Раньше тишина: пользователь
    // считал, что сохранил, и терял работу при перезагрузке.
    try {
      console.warn('[SS storage] план НЕ сохранён (квота или хранилище недоступно):', e);
    } catch {}
  }
  // ROUND-10: аудит/покрытие хабов ТА и стронга читают этот ключ живьём — будим слушателей
  // (иначе смонтированный хаб с аудитом не обновлялся после пересборки плана в конструкторе).
  // Событие — только при реальной записи, иначе это ложь подписчикам.
  if (ok) {
    try {
      if (typeof window !== 'undefined') window.dispatchEvent(new Event('he-strength-sport-plan-saved'));
    } catch {
      /* noop */
    }
  }
  return ok;
}

export function loadStrengthSportPlan(): StrengthSportPlan | null {
  try {
    migrateStrengthSportStorage();
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    return migratePlan(JSON.parse(raw)) as StrengthSportPlan;
  } catch (e) {
    try {
      console.warn('[SS storage] текущий план не прочитан (битые данные?):', e);
    } catch {}
    return null;
  }
}

export function loadStrengthSportPlans(): StrengthSportPlan[] {
  try {
    migrateStrengthSportStorage();
    const raw = localStorage.getItem(LIST_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.map(migratePlan) : [];
  } catch (e) {
    try {
      console.warn('[SS storage] список планов не прочитан (вернём пустой — это не «плана нет»):', e);
    } catch {}
    return [];
  }
}

export function removeStrengthSportPlan(id: string): void {
  try {
    const list = loadStrengthSportPlans().filter((p) => p.id !== id);
    localStorage.setItem(LIST_KEY, JSON.stringify(list));
    const cur = loadStrengthSportPlan();
    if (cur?.id === id) localStorage.removeItem(KEY);
  } catch (e) {
    try {
      console.warn('[SS storage] удаление плана не выполнено:', e);
    } catch {}
  }
}

/** Честный результат явного облачного синка: UI не должен рапортовать «запущено», если синк выключен. */
export interface StrengthSportCloudSyncResult {
  status: 'queued' | 'unavailable';
  reason?: 'no-account' | 'not-configured' | 'error';
}

// Cloud explicit helper — he_strength_* уже авто-синк через cloud-kv (he_ prefix, не в EXCLUDED), но для явного вызова из UI.
// Возвращает статус по факту: 'queued' — ключи поставлены в очередь flush; 'unavailable' — синк не активен
// (нет входа/привязки TG, облако не настроено в сборке или модуль не загрузился). Раньше функция была void,
// а UI безусловно показывал «Синхронизация запущена» даже вне аккаунта (ложь пользователю).
export async function syncStrengthSportToCloud(): Promise<StrengthSportCloudSyncResult> {
  try {
    // Честный явный синк: touchKvKeys обходит value-diff (перезапись теми же данными
    // перехватчиком НЕ считается правкой — анти-отскок), поэтому старый touch-трик был no-op.
    const keys = [
      KEY,
      LIST_KEY,
      'he_strength_annual_v1',
      'he_lv_profile_ss_v1',
      'he_hrv_log',
      'he_grip_profile_v1',
      'he_ss_checkin_v1',
      'he_vbt_ss_v1',
      'he_ss_pro_weightclass',
      'he_ss_pro_rpecap',
      'he_ss_pro_grip',
      'he_ss_pro_block',
      'he_ss_pro_autodeload',
      'he_ss_pro_condday',
      'he_ss_session_log_v1',
      'he_ss_meet_day_session_v1',
      'he_ss_pelvic_log_v1',
    ];
    // Ленивый импорт: cloud-kv тянет supabase — грузим только по жесту, не в бандл сборки плана.
    const m = await import('../../core/cloud-kv');
    const st = typeof m.getKvSyncState === 'function' ? m.getKvSyncState() : null;
    const status = st && typeof (st as any).status === 'string' ? (st as any).status : null;
    const enabled = status
      ? status === 'idle' || status === 'syncing'
      : typeof m.isKvSyncEnabled === 'function'
        ? m.isKvSyncEnabled()
        : false;
    if (!enabled) {
      if (status === 'error') return { status: 'unavailable', reason: 'error' };
      const configured = typeof m.isKvCloudConfigured === 'function' ? m.isKvCloudConfigured() : true;
      return { status: 'unavailable', reason: configured ? 'no-account' : 'not-configured' };
    }
    m.touchKvKeys(keys);
    return { status: 'queued' };
  } catch (e) {
    try {
      console.warn('[SS storage] облачный синк недоступен (вне TG/mini-app):', e);
    } catch {}
    return { status: 'unavailable', reason: 'error' };
  }
}
