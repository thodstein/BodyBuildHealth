/**
 * intel-signals.engine.ts — единая шина живых KPI-сигналов и «Умных действий сегодня»
 * для дашборда «Интеллектуальные тренировки».
 *
 * Читает только реально существующие ключи localStorage (без выдуманных данных).
 * Если данных нет — возвращает undefined/пустой список (честное состояние).
 */
import { loadSRPESessions } from './srpe-store';
import { acuteChronicRatio, toDailyLoads, ACWR_ZONE_META } from './training-load.engine';
import { dotsScore } from './relative-strength.engine';
import { ruCount } from '../ru-plural';

export interface HubBadge {
  text: string;
  color: string;
}

export type IntelSeverity = 'critical' | 'warning' | 'info';

export interface IntelActionSignal {
  id: string;
  severity: IntelSeverity;
  icon: string;
  title: string;
  detail: string;
  ctaLabel: string;
  targetTab: string;
  division?: 'bb' | 'pl' | 'general';
}

export interface IntelSignalsSnapshot {
  acwrRatio: number | null;
  acwrZone: string | null;
  readinessRecovery: number;
  strengthTotalKg: number | null;
  strengthDots: number | null;
  jointPainMax: number | null;
  jointPhase: string | null;
  jointName: string | null;
  qualityScore: number | null;
  volumeSets: number | null;
  volumeTonnageKg: number | null;
  tempoLabel: string | null;
  periodMode: string | null;
  metabolicKcal: number | null;
  metabolicWaterMl: number | null;
  bbWeakCount: number | null;
  armWeakCount: number | null;
  armliftActiveCount: number | null;
  wlWeakCount: number | null;
  smWeakCount: number | null;
  labSelectedCount: number | null;
  mixSavedCount: number | null;
  videoSessionsCount?: number;
  videoLastScore?: number | null;
  /** PL-Auto: недель до ближайшего соревнования (из he_pl_session.plMeetList). */
  plMeetWeeksLeft?: number | null;
  /** «Белок и почки»: текущий белок рациона из сохранённого ввода панели. */
  proteinKidneyText?: string | null;
  /** Пери-воркаут: тоннаж/длительность последнего синка he_peri_sync. */
  periSyncText?: string | null;
}

const JOINT_NAME_RU: Record<string, string> = {
  shoulder: 'плечо',
  elbow: 'локоть',
  wrist: 'кисть',
  spine: 'поясница',
  hip: 'таз',
  knee: 'колено',
  ankle: 'голеностоп',
  neck: 'шея',
};

const PERIOD_MODE_RU: Record<string, string> = {
  designer: 'Дизайнер',
  taper: 'Тапер',
  splits: 'Сплиты',
};

const PENDING_PLATE_WEIGHT_KEY = 'he_pending_plate_weight_v1';
const INTEL_EVENT = 'he-intel-updated';

function readJson<T = any>(key: string): T | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

/** Опубликовать событие обновления хабов для мгновенной синхронизации дашборда. */
export function notifyIntelUpdated(): void {
  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(INTEL_EVENT));
    }
  } catch {
    /* SSR / test */
  }
}

/** Сохранить вес для сквозного перехода 1RM → Блины. */
export function setPendingPlateWeight(weightKg: number): void {
  try {
    if (!Number.isFinite(weightKg) || weightKg <= 0) return;
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(PENDING_PLATE_WEIGHT_KEY, String(Math.round(weightKg * 10) / 10));
    }
    notifyIntelUpdated();
  } catch {
    /* ignore */
  }
}

/** Забрать и очистить переданный вес для PlateCalcTab. */
export function consumePendingPlateWeight(): number | null {
  try {
    if (typeof sessionStorage === 'undefined') return null;
    const raw = sessionStorage.getItem(PENDING_PLATE_WEIGHT_KEY);
    if (!raw) return null;
    sessionStorage.removeItem(PENDING_PLATE_WEIGHT_KEY);
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

/** Считать единый срез сигналов со всех 16 хабов. */
export function collectIntelSignals(readinessRecovery: number): IntelSignalsSnapshot {
  let acwrRatio: number | null = null;
  let acwrZone: string | null = null;
  try {
    const srpe = loadSRPESessions();
    if (srpe.length >= 2) {
      const r = acuteChronicRatio(toDailyLoads(srpe), undefined, 7, 28, { method: 'ewma_uncoupled' });
      if (r && Number.isFinite(r.ratio)) {
        acwrRatio = Math.round(r.ratio * 100) / 100;
        acwrZone = r.zone;
      }
    }
  } catch {
    /* ignore */
  }

  let strengthTotalKg: number | null = null;
  let strengthDots: number | null = null;
  const sSnap = readJson<any>('he_strength_hub_snapshot_v1');
  if (sSnap) {
    const total = (Number(sSnap.squat) || 0) + (Number(sSnap.bench) || 0) + (Number(sSnap.dead) || 0);
    const bw = Number(sSnap.bw) || 0;
    if (total > 0) {
      strengthTotalKg = Math.round(total * 10) / 10;
      if (bw > 0) {
        strengthDots = Math.round(dotsScore(total, bw, sSnap.sex === 'female' ? 'female' : 'male'));
      }
    }
  }

  let jointPainMax: number | null = null;
  let jointPhase: string | null = null;
  let jointName: string | null = null;
  const jSnap = readJson<any>('he_joint_master_snap_v1');
  if (jSnap) {
    const painNum = Number(jSnap.pain ?? jSnap.painLevel);
    if (Number.isFinite(painNum) && painNum >= 0) jointPainMax = painNum;
    if (typeof jSnap.painJoint === 'string' && jSnap.painJoint) {
      jointName = JOINT_NAME_RU[jSnap.painJoint] || jSnap.painJoint;
    } else if (typeof jSnap.joint === 'string') jointName = JOINT_NAME_RU[jSnap.joint] || jSnap.joint;
    if (typeof jSnap.phase === 'string') {
      jointPhase = jSnap.phase;
    } else if (jSnap.phasePain && typeof jSnap.phasePain === 'object') {
      const curPhase = typeof jSnap.joint === 'string' ? jSnap.phasePain[jSnap.joint] : undefined;
      if (typeof curPhase === 'string' && curPhase !== 'normal' && curPhase !== 'stable') {
        jointPhase = curPhase;
      } else {
        const vals = Object.entries(jSnap.phasePain as Record<string, string>);
        const worst =
          vals.find(([, ph]) => ph === 'acute') ||
          vals.find(([, ph]) => ph === 'subacute') ||
          vals.find(([, ph]) => ph === 'chronic');
        if (worst) {
          jointName = JOINT_NAME_RU[worst[0]] || worst[0];
          jointPhase = worst[1];
        } else if (typeof curPhase === 'string') {
          jointPhase = curPhase;
        }
      }
    }
  }

  let qualityScore: number | null = null;
  const qHist = readJson<any[]>('he_quality_history_v1');
  if (Array.isArray(qHist) && qHist.length > 0) {
    const latest = Number(qHist[0]?.score);
    if (Number.isFinite(latest)) qualityScore = Math.round(latest);
  }

  let volumeSets: number | null = null;
  let volumeTonnageKg: number | null = null;
  const vRows = readJson<any[]>('he_volume_hub_rows_v1');
  if (Array.isArray(vRows) && vRows.length > 0) {
    volumeSets = vRows.reduce((s, r) => s + (Number(r?.sets) || 0), 0);
    volumeTonnageKg = Math.round(
      vRows.reduce((s, r) => s + (Number(r?.weight) || 0) * (Number(r?.reps) || 0) * (Number(r?.sets) || 0), 0),
    );
  }

  let tempoLabel: string | null = null;
  const tSnap = readJson<any>('he_tempo_hub_v1');
  if (tSnap?.customTempo && typeof tSnap.customTempo === 'object') {
    const ct = tSnap.customTempo;
    const conc = tSnap.explosive ? 'X' : String(ct.concentric ?? 1);
    tempoLabel = `${ct.eccentric ?? 3}-${ct.bottomPause ?? 1}-${conc}-${ct.topPause ?? 0}`;
  }

  let periodMode: string | null = null;
  try {
    const pm = typeof localStorage !== 'undefined' ? localStorage.getItem('he_period_hub_mode_v1') : null;
    if (pm) {
      const clean = pm.replace(/"/g, '').trim();
      periodMode = PERIOD_MODE_RU[clean] || null;
    }
  } catch {
    /* ignore */
  }

  let metabolicKcal: number | null = null;
  let metabolicWaterMl: number | null = null;
  const mSnap = readJson<any>('he_metabolic_snapshot_v6');
  if (mSnap) {
    const kcal = Number(mSnap.targetKcal ?? mSnap.tdee ?? mSnap.kcal);
    if (Number.isFinite(kcal) && kcal > 0) metabolicKcal = Math.round(kcal);
    const w = Number(mSnap.waterMl ?? mSnap.dailyWaterMl);
    if (Number.isFinite(w) && w > 0) metabolicWaterMl = Math.round(w);
  }

  let bbWeakCount: number | null = null;
  const bbHeads = readJson<any[]>('he_bb_last_weak_heads');
  if (Array.isArray(bbHeads) && bbHeads.length > 0) bbWeakCount = bbHeads.length;

  let armWeakCount: number | null = null;
  const armSnap = readJson<any>('he_arm_diagnostics_hub_v4');
  if (armSnap && Array.isArray(armSnap.weakPoints)) armWeakCount = armSnap.weakPoints.length;

  let armliftActiveCount: number | null = null;
  const alSnap = readJson<any>('he_armlifting_diag_v1');
  if (alSnap && typeof alSnap === 'object') {
    const keys = ['rtKg', 'rtL', 'rtR', 'axleKg', 'pinchL', 'pinchR', 'hubKg', 'hubL', 'hubR', 'cocLevel', 'silverSec'];
    const n = keys.filter((k) => {
      const v = alSnap[k];
      return v !== '' && v !== null && v !== undefined && Number(v) > 0;
    }).length;
    if (n > 0) armliftActiveCount = n;
  }

  let wlWeakCount: number | null = null;
  const wlSnap = readJson<any>('he_wl_diagnostics_hub_v1');
  if (wlSnap && Array.isArray(wlSnap.weakPoints)) wlWeakCount = wlSnap.weakPoints.length;

  let smWeakCount: number | null = null;
  const smSnap = readJson<any>('he_strongman_diagnostics_hub_v1');
  if (smSnap && typeof smSnap === 'object') {
    const groups = ['pressWeak', 'carryWeak', 'loadWeak', 'gripWeak'];
    const cnt = groups.reduce((s, g) => s + (Array.isArray(smSnap[g]) ? smSnap[g].length : 0), 0);
    if (cnt > 0 || groups.some((g) => Array.isArray(smSnap[g]))) smWeakCount = cnt;
  }

  let labSelectedCount: number | null = null;
  const labSnap = readJson<any>('he_exercise_lab_v1');
  if (Array.isArray(labSnap)) labSelectedCount = labSnap.length;
  else if (labSnap && Array.isArray(labSnap.selected)) labSelectedCount = labSnap.selected.length;
  // Текущий формат ExerciseLabMerged: { selectedId: string | null }.
  else if (labSnap && typeof labSnap.selectedId === 'string' && labSnap.selectedId.trim().length > 0) {
    labSelectedCount = 1;
  }

  let mixSavedCount: number | null = null;
  const mixPresets = readJson<any[]>('he_mix_presets_v1');
  if (Array.isArray(mixPresets) && mixPresets.length > 0) mixSavedCount = mixPresets.length;
  // Реальные сохранённые миксы живут в дневнике he_training_mixes (MixHub →
  // «Сохранить в дневник»); he_mix_presets_v1 никем не пишется, поэтому без
  // фолбэка бейдж «Миксы» всегда был пуст.
  if (mixSavedCount == null) {
    const mixDiary = readJson<any[]>('he_training_mixes');
    if (Array.isArray(mixDiary) && mixDiary.length > 0) mixSavedCount = mixDiary.length;
  }

  let proteinKidneyText: string | null = null;
  const pkInput = readJson<any>('he_protein_kidney_input_v1');
  if (pkInput && typeof pkInput === 'object') {
    const p = Number(pkInput.proteinGPerDay);
    if (Number.isFinite(p) && p > 0) proteinKidneyText = `белок ${Math.round(p)} г/сут`;
  }

  let periSyncText: string | null = null;
  const periSync = readJson<any>('he_peri_sync');
  if (periSync && typeof periSync === 'object') {
    const t = Number(periSync.tonnageKg);
    const d = Number(periSync.durationMin);
    const parts: string[] = [];
    if (Number.isFinite(t) && t > 0) parts.push(`${Math.round(t).toLocaleString('ru-RU')} кг`);
    if (Number.isFinite(d) && d > 0) parts.push(`${Math.round(d)} мин`);
    if (parts.length > 0) periSyncText = parts.join(' · ');
  }

  let videoSessionsCount = 0;
  let videoLastScore: number | null = null;
  const vSessions = readJson<any[]>('he_video_pro_sessions_v1');
  if (Array.isArray(vSessions) && vSessions.length > 0) {
    videoSessionsCount = vSessions.length;
    const sc = Number(vSessions[0]?.score);
    if (Number.isFinite(sc)) videoLastScore = Math.round(sc);
  }

  let plMeetWeeksLeft: number | null = null;
  const plSnap = readJson<any>('he_pl_session');
  if (plSnap && Array.isArray(plSnap.plMeetList) && plSnap.plMeetList.length > 0) {
    const valid = plSnap.plMeetList
      .map((m: any) => Number(m?.weeksToStart))
      .filter((w: number) => Number.isFinite(w) && w >= 0);
    if (valid.length > 0) plMeetWeeksLeft = Math.min(...valid);
  } else if (plSnap && Number.isFinite(Number(plSnap.plWeeksToMeet)) && Number(plSnap.plWeeksToMeet) >= 0) {
    plMeetWeeksLeft = Number(plSnap.plWeeksToMeet);
  }

  return {
    acwrRatio,
    acwrZone,
    readinessRecovery: Number.isFinite(readinessRecovery) ? Math.round(readinessRecovery) : 70,
    strengthTotalKg,
    strengthDots,
    jointPainMax,
    jointPhase,
    jointName,
    qualityScore,
    volumeSets,
    volumeTonnageKg,
    tempoLabel,
    periodMode,
    metabolicKcal,
    metabolicWaterMl,
    bbWeakCount,
    armWeakCount,
    armliftActiveCount,
    wlWeakCount,
    smWeakCount,
    labSelectedCount,
    mixSavedCount,
    videoSessionsCount,
    videoLastScore,
    plMeetWeeksLeft,
    proteinKidneyText,
    periSyncText,
  };
}

/** Карта живых бейджей для всех 16 хабов. */
export function readHubBadgeMap(signals: IntelSignalsSnapshot): Record<string, HubBadge | undefined> {
  const acwrColor =
    signals.acwrZone && signals.acwrZone in ACWR_ZONE_META
      ? ACWR_ZONE_META[signals.acwrZone as keyof typeof ACWR_ZONE_META].color
      : signals.readinessRecovery >= 70
        ? '#22c55e'
        : '#eab308';

  return {
    strength_analysis:
      signals.strengthTotalKg != null
        ? {
            text:
              signals.strengthDots != null
                ? `${signals.strengthTotalKg} кг · ${signals.strengthDots} DOTS`
                : `${signals.strengthTotalKg} кг`,
            color: '#60a5fa',
          }
        : undefined,
    intelligence_hub: {
      text: `${signals.readinessRecovery}% · ACWR ${signals.acwrRatio != null ? signals.acwrRatio.toFixed(1) : '—'}`,
      color: acwrColor,
    },
    joints_ortho:
      signals.jointPainMax != null && signals.jointPainMax > 0
        ? {
            text: `${signals.jointName ? signals.jointName + ' · ' : ''}боль ${signals.jointPainMax}/10`,
            color: signals.jointPainMax >= 6 || signals.jointPhase === 'acute' ? '#ef4444' : '#f59e0b',
          }
        : signals.jointPhase === 'acute'
          ? { text: 'Острая фаза', color: '#ef4444' }
          : undefined,
    metabolic_hub:
      signals.metabolicKcal != null
        ? {
            text:
              signals.metabolicWaterMl != null
                ? `${signals.metabolicKcal} ккал · ${(signals.metabolicWaterMl / 1000).toFixed(1)} л`
                : `${signals.metabolicKcal} ккал`,
            color: '#38bdf8',
          }
        : signals.metabolicWaterMl != null
          ? { text: `вода ${(signals.metabolicWaterMl / 1000).toFixed(1)} л`, color: '#38bdf8' }
          : undefined,
    quality_hub:
      signals.qualityScore != null
        ? {
            text: `${signals.qualityScore}/100`,
            color: signals.qualityScore >= 80 ? '#22c55e' : signals.qualityScore >= 60 ? '#f59e0b' : '#ef4444',
          }
        : undefined,
    volume_hub:
      signals.volumeSets != null && signals.volumeSets > 0
        ? {
            text: `${ruCount(signals.volumeSets, ['сет', 'сета', 'сетов'])}${signals.volumeTonnageKg ? ` · ${signals.volumeTonnageKg.toLocaleString('ru-RU')} кг` : ''}`,
            color: '#22c55e',
          }
        : undefined,
    tempo_hub: signals.tempoLabel ? { text: signals.tempoLabel, color: '#a855f7' } : undefined,
    periodization_taper_hub: signals.periodMode ? { text: signals.periodMode, color: '#f59e0b' } : undefined,
    exercise_lab:
      signals.labSelectedCount != null && signals.labSelectedCount > 0
        ? { text: `${signals.labSelectedCount} выбр.`, color: '#22c55e' }
        : undefined,
    mix_hub:
      signals.mixSavedCount != null && signals.mixSavedCount > 0
        ? { text: `${signals.mixSavedCount} сохр.`, color: '#ec4899' }
        : undefined,
    protein_kidney: signals.proteinKidneyText ? { text: signals.proteinKidneyText, color: '#38bdf8' } : undefined,
    periSync: signals.periSyncText ? { text: signals.periSyncText, color: '#38bdf8' } : undefined,
    bb_diagnostics_hub:
      signals.bbWeakCount != null && signals.bbWeakCount > 0
        ? { text: ruCount(signals.bbWeakCount, ['слабая', 'слабые', 'слабых']), color: '#f59e0b' }
        : undefined,
    arm_diagnostics_hub:
      signals.armWeakCount != null && signals.armWeakCount > 0
        ? { text: ruCount(signals.armWeakCount, ['зона', 'зоны', 'зон']), color: '#f59e0b' }
        : undefined,
    arm_lifting_diagnostics:
      signals.armliftActiveCount != null && signals.armliftActiveCount > 0
        ? { text: ruCount(signals.armliftActiveCount, ['замер', 'замера', 'замеров']), color: '#60a5fa' }
        : undefined,
    wl_diagnostics_hub:
      signals.wlWeakCount != null && signals.wlWeakCount > 0
        ? { text: ruCount(signals.wlWeakCount, ['фаза', 'фазы', 'фаз']), color: '#a855f7' }
        : undefined,
    strongman_diagnostics_hub:
      signals.smWeakCount != null && signals.smWeakCount > 0
        ? { text: ruCount(signals.smWeakCount, ['зона', 'зоны', 'зон']), color: '#f59e0b' }
        : undefined,
    video_lab_hub:
      signals.videoSessionsCount && signals.videoSessionsCount > 0
        ? {
            text:
              signals.videoLastScore != null
                ? `${signals.videoLastScore}/100 · ${signals.videoSessionsCount} разб.`
                : `${signals.videoSessionsCount} разб.`,
            color:
              signals.videoLastScore != null && signals.videoLastScore >= 85
                ? '#22c55e'
                : signals.videoLastScore != null && signals.videoLastScore >= 65
                  ? '#f59e0b'
                  : '#38bdf8',
          }
        : { text: 'PRO CV', color: '#38bdf8' },
  };
}

/** Приоритетные «Умные действия сегодня» (макс. 3 карточки). */
export function buildIntelDailyBrief(signals: IntelSignalsSnapshot): IntelActionSignal[] {
  const out: IntelActionSignal[] = [];

  if (signals.jointPhase === 'acute' || (signals.jointPainMax != null && signals.jointPainMax >= 5)) {
    const isRed = signals.jointPhase === 'acute' || (signals.jointPainMax ?? 0) >= 7;
    out.push({
      id: 'joint-alert',
      severity: isRed ? 'critical' : 'warning',
      icon: isRed ? '🛑' : '🩹',
      title: signals.jointName ? `Боль: ${signals.jointName}` : 'Сигнал по суставам',
      detail:
        signals.jointPhase === 'acute'
          ? 'Острая фаза — снизьте нагрузку и включите прехаб'
          : `Уровень боли ${signals.jointPainMax}/10 — проверьте замены и прехаб`,
      ctaLabel: 'Суставы и ортопедия',
      targetTab: 'joints_ortho',
    });
  }

  if (signals.acwrRatio != null && signals.acwrRatio >= 1.35) {
    const isCrit = signals.acwrRatio >= 1.5;
    out.push({
      id: 'acwr-high',
      severity: isCrit ? 'critical' : 'warning',
      icon: isCrit ? '🔥' : '⚠️',
      title: `ACWR ${signals.acwrRatio.toFixed(2)} — риск перегруза`,
      detail: 'Нагрузка недели резко выше средней — рассмотрите разгрузку / тапер',
      ctaLabel: 'Открыть тапер',
      targetTab: 'taper_planner',
    });
  } else if (signals.readinessRecovery < 55) {
    out.push({
      id: 'readiness-low',
      severity: 'warning',
      icon: '😴',
      title: `Готовность ${signals.readinessRecovery}%`,
      detail: 'Срежьте объём или интенсивность через пульт авторегуляции',
      ctaLabel: 'Пульт интеллекта',
      targetTab: 'intelligence_hub',
    });
  }

  if (signals.qualityScore != null && signals.qualityScore < 65) {
    out.push({
      id: 'quality-low',
      severity: 'warning',
      icon: '⭐',
      title: `Качество программы ${signals.qualityScore}/100`,
      detail: 'Есть перегруз/недогруз по мышцам — запустите авто-исправление',
      ctaLabel: 'Улучшить план',
      targetTab: 'quality_hub',
    });
  }

  if (out.length < 3 && signals.strengthTotalKg == null) {
    out.push({
      id: 'strength-empty',
      severity: 'info',
      icon: '🏋️',
      title: 'Задайте базовые 1RM',
      detail: 'Тотал и DOTS откроют расчёт разминки, блинов и % от максимума',
      ctaLabel: 'Открыть силу',
      targetTab: 'strength_analysis',
    });
  }

  if (out.length < 3 && signals.volumeSets != null && signals.volumeSets > 0 && signals.acwrRatio == null) {
    out.push({
      id: 'volume-check',
      severity: 'info',
      icon: '📐',
      title: `В объём-хабе ${ruCount(signals.volumeSets, ['сет', 'сета', 'сетов'])}`,
      detail: 'Проверьте попадание в коридор MEV–MRV и баланс тоннажа',
      ctaLabel: 'Объём-хаб',
      targetTab: 'volume_hub',
    });
  }

  if (out.length < 3 && signals.plMeetWeeksLeft != null && signals.plMeetWeeksLeft >= 0) {
    out.push({
      id: 'pl-meet-countdown',
      severity: signals.plMeetWeeksLeft <= 3 ? 'warning' : 'info',
      icon: '🏁',
      title: signals.plMeetWeeksLeft === 0 ? 'Неделя соревнований ПЛ!' : `До старта ПЛ: ${signals.plMeetWeeksLeft} нед`,
      detail:
        signals.plMeetWeeksLeft <= 3
          ? 'Проверьте тапер-кривую, опенеры и режим помоста (шаг 2.5 кг)'
          : 'Сверьте тоннаж, зоны Прилепина и прогресс 1RM по S/B/D',
      ctaLabel: 'Открыть ПЛ-авто',
      targetTab: 'pl_auto',
      division: 'pl',
    });
  }

  const order: Record<IntelSeverity, number> = { critical: 0, warning: 1, info: 2 };
  return out.sort((a, b) => order[a.severity] - order[b.severity]).slice(0, 3);
}

function escHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Текстовый «Отчёт атлета PRO» для копирования/шаринга. */
export function buildAthleteProReportText(signals: IntelSignalsSnapshot): string {
  const dateStr = new Date().toLocaleString('ru-RU');
  const lines = [
    `ОТЧЁТ АТЛЕТА PRO — ${dateStr}`,
    '====================================',
    `Готовность: ${signals.readinessRecovery}% · ACWR: ${signals.acwrRatio != null ? signals.acwrRatio.toFixed(2) : 'нет данных'}`,
    `Сила (тотал): ${signals.strengthTotalKg != null ? `${signals.strengthTotalKg} кг` : 'не задано'}${signals.strengthDots != null ? ` · ${signals.strengthDots} DOTS` : ''}`,
    `Суставы: ${signals.jointPainMax != null ? `${signals.jointName ? signals.jointName + ', ' : ''}боль ${signals.jointPainMax}/10${signals.jointPhase ? ` (${signals.jointPhase})` : ''}` : 'жалоб не зафиксировано'}`,
    `Качество программы: ${signals.qualityScore != null ? `${signals.qualityScore}/100` : 'нет снапшота'}`,
    `Объём-хаб: ${signals.volumeSets != null ? `${ruCount(signals.volumeSets, ['сет', 'сета', 'сетов'])}${signals.volumeTonnageKg ? `, тоннаж ${signals.volumeTonnageKg.toLocaleString('ru-RU')} кг` : ''}` : 'нет данных'}`,
    `Темп: ${signals.tempoLabel ?? 'по умолчанию'} · Периодизация: ${signals.periodMode ?? 'не выбрана'}`,
    `Метаболика: ${signals.metabolicKcal != null ? `${signals.metabolicKcal} ккал` : 'нет данных'}${signals.metabolicWaterMl != null ? ` · вода ${(signals.metabolicWaterMl / 1000).toFixed(1)} л` : ''}`,
    `Диагностики (слабые зоны): ББ=${signals.bbWeakCount ?? '—'} · Арм=${signals.armWeakCount ?? '—'} · ТА=${signals.wlWeakCount ?? '—'} · Стронг=${signals.smWeakCount ?? '—'}`,
  ];
  const brief = buildIntelDailyBrief(signals);
  if (brief.length > 0) {
    lines.push('', 'ПРИОРИТЕТНЫЕ ДЕЙСТВИЯ:');
    brief.forEach((b, i) => lines.push(`${i + 1}. ${b.title} — ${b.detail}`));
  }
  return lines.join('\n');
}

/** HTML-версия «Отчёта атлета PRO» (безопасна к XSS). */
export function buildAthleteProReportHtml(signals: IntelSignalsSnapshot): string {
  const txt = buildAthleteProReportText(signals);
  return `<!DOCTYPE html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Отчёт атлета PRO</title><style>body{font-family:system-ui,-apple-system,sans-serif;background:#0f172a;color:#f8fafc;padding:20px;line-height:1.5}pre{white-space:pre-wrap;background:#1e293b;padding:16px;border-radius:12px;border:1px solid #334155;font-size:14px}</style></head><body><h1>Отчёт атлета PRO</h1><pre>${escHtml(txt)}</pre></body></html>`;
}
