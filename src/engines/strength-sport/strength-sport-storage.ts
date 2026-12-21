/**
 * strength-sport-storage.ts — сохранение планов ТА/стронг (изолированно).
 * Миграция v1→v3: старые планы без velocityHistory/distanceM/timeCapS/week.taper → добавляем поля.
 */
import type { StrengthSportPlan, StrengthSportSet } from './strength-sport.types';
import { getStrengthSportPattern } from './strength-sport-split-patterns';
import { usedPlaceholderKeysForPlan } from './strength-sport-pool.engine';
import { plannedTonnageForExerciseSS } from './strength-sport-aggregates';
import { isPlanSourceShape } from './strength-sport-plan-source.engine';

/** Legacy-план без workSets: собрать подходы из sets/weight/reps (как importPlanJson). */
export function legacyWorkSets(ex: any): StrengthSportSet[] {
  const rawSets = Number(ex?.sets);
  const count = Number.isFinite(rawSets) && rawSets >= 0 ? Math.floor(rawSets) : 1;
  const m = String(ex?.reps ?? '').match(/\d+/);
  const parsed = m ? parseInt(m[0], 10) : NaN;
  const reps = Number.isFinite(parsed) && parsed > 0 ? parsed : 5;
  const weightN = Number(ex?.weight);
  const weight = Number.isFinite(weightN) ? weightN : 0;
  const rirN = Number(ex?.rir);
  const rir = Number.isFinite(rirN) ? rirN : 0;
  const restN = Number(ex?.restSeconds);
  const restSeconds = Number.isFinite(restN) ? restN : 0;
  const tempo = typeof ex?.tempo === 'string' ? ex.tempo : '';
  return Array.from({ length: count }, () => ({
    reps,
    rir,
    weight,
    pct: 0,
    tempo,
    restSeconds,
  }));
}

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
              if (!Array.isArray(ex.workSets)) {
                ex.workSets = legacyWorkSets(ex);
                // Волна 22 (F-5 residual): legacy-план хранил distanceM/timeCapS на упражнении —
                // переносим в синтезированные сеты, иначе event-единицы теряются (и тоннаж считает
                // event-сеты как силовые; см. plannedTonnageForExerciseSS). Обычные упражнения без
                // этих полей не затрагиваются.
                const dM = Number(ex.distanceM);
                const tC = Number(ex.timeCapS);
                const hasD = Number.isFinite(dM) && dM > 0;
                const hasT = Number.isFinite(tC) && tC > 0;
                if (hasD || hasT) {
                  for (const ws of ex.workSets) {
                    if (hasD && (ws as any).distanceM === undefined) (ws as any).distanceM = dM;
                    if (hasT && (ws as any).timeCapS === undefined) (ws as any).timeCapS = tC;
                  }
                }
              }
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
          (a: any, s: any) => a + s.exercises.reduce((x: any, e: any) => x + plannedTonnageForExerciseSS(e), 0),
          0,
        );
    }
  }
  if (!Array.isArray(p.rationale)) p.rationale = [];
  if (!p.validation) p.validation = { ok: true, warnings: [], errors: [] };
  // Волна 16 (P3, ревью): buildWarnings — снимок массива строк; битое значение
  // (строка/число/объект) сбрасываем, чтобы гейт прогрессии мезоцикла не считал его длину.
  if (p.buildWarnings != null && !Array.isArray(p.buildWarnings)) p.buildWarnings = undefined;
  // Волна 2A: source сохраняем, только если форма валидна (isPlanSourceShape);
  // legacy без source → undefined, невалидный/битый source отбрасываем.
  if (p.source !== undefined && !isPlanSourceShape(p.source)) delete p.source;
  // Волна 2A (P2-8): buildWarningsStale — только boolean true/false; иначе undefined.
  if (p.buildWarningsStale !== undefined && typeof p.buildWarningsStale !== 'boolean') {
    delete p.buildWarningsStale;
  }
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

/**
 * Полный builder-снимок: только по нему можно вытеснять прежний план с тем же
 * входом. У legacy-JSON inputSnapshot = {} (хеш '[]'), у CSV — частичный
 * {mode,goal,level,weeks,daysPerWeek,workMax:{}} — такие планы не должны
 * стирать друг друга при сохранении в библиотеку.
 */
function isFullBuilderSnapshot(plan: StrengthSportPlan): boolean {
  const snap: any = (plan as any)?.inputSnapshot;
  if (!snap || typeof snap !== 'object' || Array.isArray(snap)) return false;
  if (typeof snap.mode !== 'string' || !snap.mode) return false;
  if (typeof snap.goal !== 'string' || !snap.goal) return false;
  if (typeof snap.level !== 'string' || !snap.level) return false;
  if (typeof snap.weeks !== 'number' || !Number.isFinite(snap.weeks) || snap.weeks <= 0) return false;
  if (typeof snap.daysPerWeek !== 'number' || !Number.isFinite(snap.daysPerWeek) || snap.daysPerWeek <= 0) return false;
  const wm = snap.workMax;
  if (!wm || typeof wm !== 'object' || Array.isArray(wm)) return false;
  return Object.values(wm).some((v) => typeof v === 'number' && Number.isFinite(v));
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
    // Волна 2A: на сохранении не тащим в хранилище невалидный source и не-boolean stale-флаг
    // (входной объект плана не мутируется — чистим только копию saved).
    if (saved.source !== undefined && !isPlanSourceShape(saved.source)) delete saved.source;
    if (saved.buildWarningsStale !== undefined && typeof saved.buildWarningsStale !== 'boolean') {
      delete saved.buildWarningsStale;
    }
    const list: StrengthSportPlan[] = loadStrengthSportPlans();
    const hash = planInputHash(saved);
    // Новый план с тем же входным snapshot заменяет старый, а не добавляет дубликат:
    // id у пересборки новый, поэтому дедуп идёт по inputHash. Но только для
    // полного builder-снимка: усечённые/пустые (legacy-JSON {}, CSV) не вытесняют.
    const canDedup = isFullBuilderSnapshot(saved) && !!hash;
    const next = list.filter((p) => p.id !== saved.id && !(canDedup && planInputHash(p) === hash));
    next.unshift(saved);

    // Транзакционная запись KEY + LIST_KEY: при квоте на второй записи
    // откатываем обе к прежним значениям, чтобы не оставить рассинхрон.
    const prevKey = localStorage.getItem(KEY);
    const prevList = localStorage.getItem(LIST_KEY);
    try {
      localStorage.setItem(LIST_KEY, JSON.stringify(next.slice(0, 20)));
      localStorage.setItem(KEY, JSON.stringify(saved));
    } catch (e) {
      try {
        if (prevList == null) localStorage.removeItem(LIST_KEY);
        else localStorage.setItem(LIST_KEY, prevList);
      } catch {}
      try {
        if (prevKey == null) localStorage.removeItem(KEY);
        else localStorage.setItem(KEY, prevKey);
      } catch {}
      throw e;
    }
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

/**
 * Полный список ключей данных зоны ТА/стронга для ручного облачного синка.
 * Включает overlay-данные годовых планов (`he_ta_annual_sync_v1`, `he_sm_annual_sync_v1`):
 * их читают loadTAAnnualOverlay/loadSMAnnualOverlay и применяет годовая сборка.
 * Всё, что SS-движки/UI читают или пишут через `localStorage`, но не входит сюда,
 * перечислено в `SS_CLOUD_SYNC_EXCLUDED_KEYS` с причиной (общие ключи других зон,
 * служебные sync-meta). Guard-тест ss-wave19-replan-cloud следит, чтобы новые
 * `he_*`-ключи SS не терялись между этими двумя списками.
 */
export const SS_CLOUD_SYNC_KEYS: readonly string[] = [
  KEY,
  LIST_KEY,
  'he_strength_annual_v1',
  'he_ta_annual_sync_v1',
  'he_sm_annual_sync_v1',
  'he_lv_profile_ss_v1',
  'he_lv_sm_v1',
  'he_hrv_log',
  'he_grip_profile_v1',
  'he_vbt_ss_v1',
  'he_ss_checkin_v1',
  'he_ss_pro_weightclass',
  'he_ss_pro_rpecap',
  'he_ss_pro_grip',
  'he_ss_pro_block',
  'he_ss_pro_autodeload',
  'he_ss_pro_condday',
  'he_ss_session_log_v1',
  'he_ss_session_notes_v1',
  'he_ss_event_goals_v1',
  'he_ss_meet_day_session_v1',
  'he_ss_pain_log_v1',
  'he_ss_pelvic_log_v1',
  'he_ss_attempt_log_v1',
  'he_ss_reminder_ids_v1',
  'he_ss_season_plan_v1',
  'he_ta_ohs_hist_v1',
  'he_ta_bar_tracking_v1',
  'he_ta_phase_hist_v1',
  'he_ta_progress_hist_v1',
  'he_ta_pullpower_hist_v1',
  'he_ta_lvp_calib_meta_v1',
  'he_ta_split_jerk_hist',
  'he_wl_diagnostics_hub_v1',
  'he_sm_grip_hist_v1',
  'he_sm_inject_prev_v1',
  'he_sm_ohs_hist_v1',
  'he_sm_progress_hist_v1',
  'he_sm_preferred_corr_v1',
  'he_strongman_diagnostics_hub_v1',
  'he_ss_wizard_draft_v1',
  'he_ss_wizard_state_v1',
  'he_ss_demo_ack_v1',
  'he_ss_gym_profiles_v1',
  'he_ss_annual_cycles_v1',
  'he_ss_attempts_forecast_v1',
  'he_ss_beginner_ready_v1',
  'he_ss_cycle_consent_v1',
  'he_ss_cycle_mode_v1',
  'he_ss_cycle_v1',
  'he_ss_entry_total_v1',
  'he_ss_female_screen_v1',
  'he_ss_ortho_mobility',
  'he_ss_prog_hash_v1',
  'he_ss_season_gpp',
  'he_ss_season_trans',
  'he_strength_sport_plan_prev_v1',
  'he_last_strength_program',
  'he_strength_sport_mode',
  'he_strength_nutrition_payload',
];

/**
 * Ключи `he_*`, которые читаются/пишутся кодом зоны ТА/стронга, но НЕ входят в
 * ручной SS-синк. Причина обязательна: служебные sync-meta или общие ключи
 * других зон приложения (не данные SS — у них свой владелец/механизм синка).
 */
export const SS_CLOUD_SYNC_EXCLUDED_KEYS: Readonly<Record<string, string>> = {
  he_strength_sport_migrated_v3: 'служебный флаг миграции storage v3 — sync-meta, не данные',
  he_strength_annual_sync_v1: 'вспомогательная сводка годового синка; её никто не читает — sync-meta, не данные',
  he_annual_training_plan_v1: 'общий годовой план (владелец — annual-training; SS только дописывает блоки мостом)',
  he_workout_log_v2: 'общий дневник тренировок приложения (не зона SS; SS только читает в тренды)',
  he_srpe_sessions: 'общий дневник sRPE (не зона SS; читается в тренды/фолбэк дневника)',
  he_training_log: 'легаси общего дневника тренировок (фолбэк чтения; не зона SS)',
  he_sleep_diary: 'общий дневник сна (не зона SS; читается в тренды)',
  he_profile_v2: 'общий профиль пользователя (не зона SS; SS только читает параметры)',
  he_training_profile: 'легаси общего тренировочного профиля (фолбэк чтения; не зона SS)',
  he_planner_apply: 'одноразовый cross-zone handoff от планировщика (transient-сигнал, не данные SS)',
  he_ss_session_log_backup: 'маркер kind JSON-бэкапа журнала (he_ss_session_log_backup), не ключ localStorage',
};

// Cloud explicit helper — he_strength_* уже авто-синк через cloud-kv (he_ prefix, не в EXCLUDED), но для явного вызова из UI.
// Возвращает статус по факту: 'queued' — ключи поставлены в очередь flush; 'unavailable' — синк не активен
// (нет входа/привязки TG, облако не настроено в сборке или модуль не загрузился). Раньше функция была void,
// а UI безусловно показывал «Синхронизация запущена» даже вне аккаунта (ложь пользователю).
export async function syncStrengthSportToCloud(): Promise<StrengthSportCloudSyncResult> {
  try {
    // Честный явный синк: touchKvKeys обходит value-diff (перезапись теми же данными
    // перехватчиком НЕ считается правкой — анти-отскок), поэтому старый touch-трик был no-op.
    const keys = [...SS_CLOUD_SYNC_KEYS];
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
