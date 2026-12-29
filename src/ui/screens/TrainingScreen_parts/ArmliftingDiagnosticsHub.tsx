/**
 * ArmliftingDiagnosticsHub.tsx — отдельный хаб армлифтинга (PRO-3 W-AL + PRO-4).
 * Раньше снаряды жили гостем в табе «Хват» арм-хаба — теперь свой дом:
 * замеры → %WR/вердикт → попытки → мост в Арм-конструктор (дисциплина «Армлифтинг»).
 * Старый хаб не тронут. Тот же визуальный язык (.ad-*, arm-design.css).
 * PRO-4: pinch кг+сек, Silver Bullet, L/R, новые снаряды, классы, чек-лист правил,
 * last-man-standing, тренд, рецепт.
 */
import { localIsoDate } from '../../../core/local-date';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { VideoHubLinkCard } from './VideoHubLinkCard';
import {
  buildArmliftingReport,
  liftTrendFromLog,
  prescriptionForWeakest,
  assessLiftRules,
} from '../../../engines/arm/armlifting-diagnostics.engine';
import {
  auditArmliftPlan,
  worstArmliftLink,
  ARMLIFT_AUDIT_LINKS,
} from '../../../engines/arm/armlift-plan-audit.engine';
import { buildArmliftingHtml, buildArmliftingCsv } from '../../../engines/arm/armlifting-diagnostics.engine';
import { buildArmliftIcs } from '../../../engines/arm/armlift-ics.engine';
import { printHtmlApk, shareOutcomeLabel, saveTextFileApk, saveCsvApk } from '../../../core/apk-share';
import { ARM_CONSENT_KEY, armConsentGranted, clearArmHealthStorage } from '../../../engines/arm/arm-consent';
import {
  seedArmFieldsFromMeasurements,
  syncHubFieldsToArmMeasurements,
} from '../../../engines/arm/arm-measurements-bridge';
import { armliftClassFor, armliftClassLine } from '../../../engines/arm/armlift-weight-class.engine';
import { loadPlatformLog, planLastManStanding } from '../../../engines/arm/arm-platform.engine';
import {
  failuresFor,
  faultsFor,
  movementFor,
  relevantTestsFor,
  diagImplementForReportWeakest,
  ARMLIFT_DIAG_IMPLEMENT_OPTS,
  ARMLIFT_FAULTS,
} from '../../../engines/arm/armlift-failure-modes.engine';
import { attemptTimelineFor, phaseForFailurePoint } from '../../../engines/arm/armlift-attempt-timeline.engine';
import { assessArmliftConditions } from '../../../engines/arm/armlift-conditions.engine';
import { assessArmliftHand, holdCurveFor } from '../../../engines/arm/armlift-hand.engine';
import {
  assessArmliftPainMap,
  ARMLIFT_PAIN_ZONES,
  type ArmliftPainZone,
} from '../../../engines/arm/armlift-pain-map.engine';
import { analyzeArmliftVideo } from '../../../engines/arm/armlift-video-flags.engine';
import { planArmliftAttempts } from '../../../engines/arm/armlift-attempt-plan.engine';
import {
  diagnoseArmlift,
  ARMLIFT_WEAK_LINK_SHORT_RU,
  ARMLIFT_DIAG_CAUSE_RU,
} from '../../../engines/arm/armlift-diagnosis.engine';
import { getArmExerciseById } from '../../../core/exercise-catalog-arm';
import {
  diagnoseArmliftCause,
  countGripSessions,
  flexExtRatio,
  ARMLIFT_CAUSE_RU,
  ARMLIFT_MOBILITY_FAIL_RU,
  ARMLIFT_ACWR_ZONE_RU,
} from '../../../engines/arm/armlift-cause.engine';
import {
  benchmarkPinchHold,
  benchmarkFarmerHold,
  benchmarkCoc,
  benchmarkSilverHold,
  overallGripLevel,
  ARMLIFT_LEVEL_RU,
  testProtocolFor,
} from '../../../engines/arm/armlift-benchmarks.engine';
import {
  saveDiagSnapshot,
  lastSnapshotFor,
  retestVerdict,
  retestReliability,
  weeksBetween,
  loadDiagHistory,
  clearDiagHistory,
  isDiagHistoryCleared,
  historyDeltaFor,
  completenessTrend,
} from '../../../engines/arm/armlift-history.engine';
import { assessArmliftMobility } from '../../../engines/arm/armlift-mobility.engine';
import { loadSRPESessions } from '../../../engines/pro/srpe-store';
import { toDailyLoads, acuteChronicRatio } from '../../../engines/pro/training-load.engine';
import { rankArmliftCorrections, buildArmliftSpecBlock } from '../../../engines/arm/armlift-correction.engine';

import { buildArmliftAnnualOverlay, saveArmliftAnnualOverlay } from '../../../engines/arm/armlift-annual-bridge.engine';
import {
  correctionsToInjectionItems,
  intensityForCause,
  rirForCause,
} from '../../../engines/arm/armlift-injection.engine';
import { orderCorrectionsForDay, sessionOrderNote } from '../../../engines/arm/armlift-session-rules.engine';
import { diagnosticCompleteness } from '../../../engines/arm/armlift-completeness.engine';
import { applyToPlanner } from './planner-bridge';
import { AdRoot, AdCard, AdSec, AdGrid, AdChip, AdBtn, AdBanner, AdCta, AdStat, AdEmpty } from './arm-design-system';
import './arm-diag-lab.css';
import { haptics } from '../../../core/native-bridge';
import { ruCount, RU_SETS } from '../../../engines/ru-plural';
import { armL, useArmLang } from '../../../data/arm-i18n';

/** Локализация строк движков: целиком/шаблоном, для составных — по сегментам « · ».
 *  Сегменты-хвосты словаря хранятся с префиксом «· » («· WR-среднее {0}% …»),
 *  поэтому для них пробуется и ключ с префиксом. RU-ветка возвращает строку байт-в-байт. */
function armLEngine(text: string | null | undefined): string {
  const raw = String(text ?? '');
  if (!raw) return '';
  const hasCyr = (s: string): boolean => /[\u0400-\u04FF]/.test(s);
  const direct = armL(raw);
  if (direct !== raw) {
    if (!hasCyr(direct) || !direct.includes(' · ')) return direct;
    return direct
      .split(' · ')
      .map((part, i) => {
        if (i === 0 || !hasCyr(part)) return part;
        const dotted = armL('· ' + part);
        return dotted !== '· ' + part ? dotted : '· ' + part;
      })
      .join(' ');
  }
  if (raw.includes(' · ')) {
    return raw
      .split(' · ')
      .map((part, i) => {
        if (i === 0) return armL(part);
        const plain = armL(part);
        if (plain !== part) return '· ' + plain;
        const dotted = armL('· ' + part);
        return dotted !== '· ' + part ? dotted : '· ' + part;
      })
      .join(' ');
  }
  return raw;
}

/** «N сет(а/ов)» с локализованным словом (RU — прежний ruCount байт-в-байт). */
function armSetsCount(n: number): string {
  return ruCount(n, RU_SETS).replace(/(сетов|сета|сет)/, (w) => armL(w));
}

/** PRO-визуал: уровень → цвет точки (строки/aria 1-в-1, только подача). */
const LIFT_LEVEL_COLOR: Record<string, string> = {
  elite: 'var(--ad-green)',
  comp: 'var(--ad-c-sky)',
  base: 'var(--ad-amber)',
  none: 'var(--ad-c-slate)',
};
const liftLevelColor = (level: string): string => LIFT_LEVEL_COLOR[level] ?? 'var(--ad-amber)';

/** Пользовательские подписи снарядов (id в данных не меняем). */
const ARMLIFT_IMPL_RU: Record<string, string> = {
  rolling_thunder: 'Rolling Thunder',
  rolling_thunder_L: 'RT левая',
  rolling_thunder_R: 'RT правая',
  apollon_axle: 'Apollon Axle',
  saxon_bar: 'Saxon Bar',
  pinch_block: 'Pinch-блок',
  pinch_block_L: 'Pinch левая',
  pinch_block_R: 'Pinch правая',
  ironmind_block: 'IronMind Block',
  pinch_hold: 'Pinch-удержание',
  coc_gripper: 'CoC гриппер',
  silver_bullet: 'Silver Bullet',
  excalibur: 'Excalibur 50мм',
  hub: 'IronMind Hub',
  hub_L: 'Hub левая',
  hub_R: 'Hub правая',
  raptor_175: 'Raptor 1.75"',
  country_crush: 'Country Crush 2"',
  grandfather_clock: 'Grandfather Clock',
  anvil: 'Anvil (SSE)',
  saxon_medley: 'Saxon 2×5 medley',
  fat_gripz: 'Fat Gripz (Blue DOH)',
};
const armliftImplRu = (id: string): string =>
  armL(ARMLIFT_IMPL_RU[id] || ARMLIFT_IMPL_RU[String(id).replace(/_[LR]$/, '')] || id);

const ARMLIFT_CONFIDENCE_RU: Record<string, string> = {
  high: 'высокая',
  med: 'средняя',
  low: 'низкая',
};

const ARMLIFT_DAY_TAG_RU: Record<string, string> = {
  SupportGrip: 'хват/поддержка',
  PinchGrip: 'щипок',
  CrushGrip: 'дробление',
  GripHeavy: 'хват — тяж',
};

const ARMLIFT_FAILURE_RU: Record<string, string> = {
  off_floor: 'Срыв с пола',
  mid: 'Середина (протяжка)',
  lockout: 'Локаут',
  hold_short: 'Холд 0–3 с',
  hold_long: 'Холд 3–10+ с',
  close_fail: 'Не закрыл',
};

const armliftExerciseName = (exId: string): string => armL(getArmExerciseById(exId)?.name || exId);

const armliftExerciseRu = (exId?: string): string => {
  if (!exId) return '';
  const byId = getArmExerciseById(exId);
  return byId?.name ? ` · ${armL(byId.name)}` : '';
};

/** Заголовок коррекции из движка: `<имя упражнения> <доза>` (строка склеена движком).
 *  Целиком в словаре его нет → переводим по частям: имя из каталога + доза. RU — как есть. */
function armliftCorrectionTitle(c: { exId?: string; title: string }): string {
  const direct = armL(c.title);
  if (direct !== c.title) return direct;
  const exName = c.exId ? getArmExerciseById(c.exId)?.name : '';
  if (exName && c.title.startsWith(exName + ' ')) {
    const dose = c.title.slice(exName.length + 1);
    return `${armL(exName)} ${armL(dose)}`;
  }
  return c.title;
}

/** Фокус недели спец-блока: «База: <title>», «<title> · <заметка>», «Делод …» — переводим по частям. */
function armliftSpecFocusLocalized(focus: string, corrections: Array<{ exId?: string; title: string }>): string {
  let out = focus;
  for (const c of corrections) {
    const title = armliftCorrectionTitle(c);
    if (title !== c.title && out.includes(c.title)) out = out.split(c.title).join(title);
  }
  return armLEngine(out);
}

/** Источник коррекции из движка: `<источник> (под причину: <причина>)` — склейка движка; переводим по частям. */
function armliftCorrectionSource(source: string): string {
  const direct = armL(source);
  if (direct !== source) return direct;
  const m = /^(.*) \(под причину: (.+)\)$/.exec(source);
  if (m) return `${armL(m[1])} (${armL(`под причину: ${m[2]}`)})`;
  return source;
}

const ARMLIFT_FAULT_RU: Record<string, string> = {};
for (const list of Object.values(ARMLIFT_FAULTS)) {
  for (const fault of list) if (!ARMLIFT_FAULT_RU[fault.id]) ARMLIFT_FAULT_RU[fault.id] = fault.label;
}

/** Граница UI: машинные id из текстов armlift-движков → читаемые русские подписи. */
const localizeArmliftText = (text: string): string => {
  const raw = String(text ?? '');
  let out = raw
    .replace(/ACWR dangerous/gi, 'ACWR: опасно')
    .replace(/ACWR danger/gi, 'ACWR: опасно')
    .replace(/ACWR caution/gi, 'ACWR: осторожно')
    .replace(
      /промах = выбыл \(AUSA\/IronMind\)/g,
      'промах = попыток больше нет (General LMS); Super Series — закончил, Worlds medley — можно вернуться к предыдущему пину',
    )
    .replace(
      'уровни base/comp/elite по шкале (WR или ориентира)',
      'уровни: база/соревн./элита по шкале (WR или ориентира)',
    )
    .replace(/\s*\((?:arm-acwr|arm-readiness|arm-adaptive-taper[^)]*)\)/g, '');
  const maps: Array<Record<string, string>> = [
    ARMLIFT_WEAK_LINK_SHORT_RU as Record<string, string>,
    ARMLIFT_CAUSE_RU,
    ARMLIFT_MOBILITY_FAIL_RU,
    ARMLIFT_FAULT_RU,
    ARMLIFT_FAILURE_RU,
  ];
  for (const map of maps) {
    for (const [id, ru] of Object.entries(map)) {
      if (!id || !/^[a-z0-9_]+$/.test(id)) continue;
      out = out.replace(new RegExp(`\\b${id}\\b(?!-)`, 'g'), ru);
    }
  }
  const local = armLEngine(out);
  if (local !== out) return local;
  const rawLocal = armLEngine(raw);
  if (rawLocal !== raw) {
    return rawLocal.replace(/\s*\((?:arm-acwr|arm-readiness|arm-adaptive-taper[^)]*)\)/g, '');
  }
  return out;
};

/** Аудит 2026-10: 5 пунктов чек-листа правил IronMind (порядок = assessLiftRules). */
const RULES_CHECK_ITEMS = [
  'Оригинальный снаряд',
  'DOH, без лямок',
  'Мел + протирка',
  'Центр ручки',
  'Диски калиброваны',
];

/** PRO-визуал: карточка числового замера 48px (HubNum-стиль).
 *  Контракты 1-в-1: input с тем же aria-label/inputMode/placeholder/value/onChange. */
function LiftNum({
  label,
  value,
  onChange,
  placeholder,
  aria,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  aria: string;
}) {
  useArmLang();
  return (
    <div className="lift-num">
      <span className="ad-fl">{label}</span>
      <div className="lift-num-row">
        <input
          inputMode="decimal"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          aria-label={aria}
        />
        {value ? (
          <button
            type="button"
            className="lift-num-clear"
            aria-label={armL('Очистить')}
            title={armL(`Очистить ${aria}`)}
            onClick={() => onChange('')}
          >
            ✕
          </button>
        ) : null}
      </div>
    </div>
  );
}

const STORAGE_KEY = 'he_armlifting_diag_v1';
/** Аудит 2026-11: явный отзыв согласия переживает перезагрузку, не перезаписывая сами данные. */
// Consent общий с ArmDiagnosticsHub и health-store движков (arm-platform/SRPE/armlift-history).
const CONSENT_KEY = ARM_CONSENT_KEY;
/** PRO-5: диагностика движений — отдельный ключ, замеры не трогаем. */
const DIAG_KEY = 'he_armlifting_diag2_v1';
/**
 * Явное согласие на локальное хранение данных здоровья (паритет с ArmDiagnosticsHub):
 * читаем/пишем только при marker '1'; '0' — отказ, отсутствие marker — нет согласия.
 */
const LEGACY_CONSENT_KEY = 'he_armlifting_consent_v1';
function armliftConsentGranted(): boolean {
  try {
    if (armConsentGranted()) return true;
    // Одноразовая миграция старого маркера армлифтинг-хаба на общий ключ:
    // согласие не теряется, скрытые данные не удаляются.
    if (
      typeof localStorage !== 'undefined' &&
      localStorage.getItem(LEGACY_CONSENT_KEY) === '1' &&
      localStorage.getItem(ARM_CONSENT_KEY) == null
    ) {
      localStorage.setItem(ARM_CONSENT_KEY, '1');
      localStorage.removeItem(LEGACY_CONSENT_KEY);
      return true;
    }
  } catch {
    /* noop */
  }
  return armConsentGranted();
}
export type DiagTab = 'pomost' | 'diag' | 'corr';
type DiagState = {
  implement: string;
  failurePoint: string;
  faultIds: string[];
  pinchHoldSec: string;
  farmerHoldSec: string;
  wristExtWeak: boolean;
  flexHoldSec: string;
  extHoldSec: string;
  thumbStiff: boolean;
  wristExtLimited: boolean;
  wristFlexLimited: boolean;
  wristExtDeg: string;
  wristFlexDeg: string;
  thumbOppOk: boolean;
  hipHingePoor: boolean;
  pain: boolean;
  elbowPain: boolean;
  skinTear: boolean;
  thumbWebPain: boolean;
  specWeeks: 4 | 6;
  /** PRO-6 M5: условия замера (режут ложные слабости). */
  condRtVersion: string;
  condUncalib: boolean;
  condLiquid: boolean;
  condCold: boolean;
  condDiameterMm: string;
  condPlateCorrectionKg: string;
  /** PRO-6 M3/M4: рука + второй холд (опционально, пусто = тихо). */
  handSpanCm: string;
  handPalmCm: string;
  handThumbCm: string;
  pinchSubSec: string;
  farmerSubSec: string;
  /** PRO-6 M8: карта боли (зоны + красные флаги). */
  painZones: string[];
  condNumb: boolean;
  condSwell: boolean;
  condNight: boolean;
  /** Аудит 2026-10: чек-лист «замер по правилам» IronMind (5 пунктов). */
  rulesChecks: Array<boolean | undefined>;
  /** PRO-6 M6: видео-лайт (ручной угломер, пусто = тихо). CSV-импорт убран 2026-09-27. */
  videoWristDeg: string;
  videoParallelBad: boolean;
};
const DEFAULT_DIAG: DiagState = {
  implement: 'rolling_thunder',
  failurePoint: '',
  faultIds: [],
  pinchHoldSec: '',
  farmerHoldSec: '',
  wristExtWeak: false,
  flexHoldSec: '',
  extHoldSec: '',
  thumbStiff: false,
  wristExtLimited: false,
  wristFlexLimited: false,
  wristExtDeg: '',
  wristFlexDeg: '',
  thumbOppOk: true,
  hipHingePoor: false,
  pain: false,
  elbowPain: false,
  skinTear: false,
  thumbWebPain: false,
  specWeeks: 4,
  condRtVersion: 'unknown',
  condUncalib: false,
  condLiquid: false,
  condCold: false,
  condDiameterMm: '',
  condPlateCorrectionKg: '',
  handSpanCm: '',
  handPalmCm: '',
  handThumbCm: '',
  pinchSubSec: '',
  farmerSubSec: '',
  painZones: [],
  condNumb: false,
  condSwell: false,
  condNight: false,
  videoWristDeg: '',
  videoParallelBad: false,
  /** Аудит 2026-10: чек-лист правил IronMind — был только декларацией в шапке хаба
   *  (`assessLiftRules` без единого UI-потребителя), поэтому «замер по правилам»
   *  нельзя было ни подтвердить, ни отправить в мост. */
  rulesChecks: [],
};
function loadDiag(): DiagState {
  try {
    // Без явного согласия ('1') диагностические данные здоровья (боль, зоны) не читаем.
    if (!armliftConsentGranted()) {
      return { ...DEFAULT_DIAG };
    }
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(DIAG_KEY) : null;
    const j = raw ? JSON.parse(raw) : {};
    if (!j || typeof j !== 'object') return DEFAULT_DIAG;
    return {
      ...DEFAULT_DIAG,
      ...j,
      faultIds: Array.isArray((j as any).faultIds) ? (j as any).faultIds.filter((x: any) => typeof x === 'string') : [],
      specWeeks: (j as any).specWeeks === 6 ? 6 : 4,
      condRtVersion: ['v1', 'v2', 'v3'].includes((j as any).condRtVersion) ? (j as any).condRtVersion : 'unknown',
      rulesChecks: Array.isArray((j as any).rulesChecks)
        ? (j as any).rulesChecks.slice(0, 5).map((x: any) => (typeof x === 'boolean' ? x : undefined))
        : [],
      painZones: Array.isArray((j as any).painZones)
        ? (j as any).painZones.filter((x: any) => typeof x === 'string' && ARMLIFT_PAIN_ZONES.some((z) => z.id === x))
        : [],
      condPlateCorrectionKg:
        typeof (j as any).condPlateCorrectionKg === 'string' ? (j as any).condPlateCorrectionKg : '',
    };
  } catch {
    return DEFAULT_DIAG;
  }
}

type LiftState = {
  rtKg: string;
  rtL: string;
  rtR: string;
  axleKg: string;
  axleImpl: string;
  pinchSec: string;
  pinchKg: string;
  pinchL: string;
  pinchR: string;
  cocLevel: string;
  silverSec: string;
  silverGripper: string;
  excalKg: string;
  hubKg: string;
  hubL: string;
  hubR: string;
  raptorKg: string;
  crushKg: string;
  clockKg: string;
  anvilKg: string;
  medleyKg: string;
  sex: string;
  bwKg: string;
  age: string;
  gripKg: string;
  schemaVersion: number;
  consent: boolean;
  /** ROUND-10: старт-неделя года для overlay спец-блока (паритет со стронгом/ТА). */
  annualStartWeek: string;
};

const DEFAULT_STATE: LiftState = {
  rtKg: '',
  rtL: '',
  rtR: '',
  axleKg: '',
  axleImpl: 'saxon',
  pinchSec: '',
  pinchKg: '',
  pinchL: '',
  pinchR: '',
  cocLevel: '',
  silverSec: '',
  silverGripper: '3',
  excalKg: '',
  hubKg: '',
  hubL: '',
  hubR: '',
  raptorKg: '',
  crushKg: '',
  clockKg: '',
  anvilKg: '',
  medleyKg: '',
  sex: 'male',
  bwKg: '80',
  age: '',
  gripKg: '',
  schemaVersion: 1,
  consent: false,
  annualStartWeek: '1',
};

/** Аудит 2026-11: импорт частичного JSON мержим с defaults — иначе diag.handSpanCm.trim()/painZones.length падали. */
function safeLiftState(raw: any): LiftState {
  const o: any = { ...DEFAULT_STATE };
  if (raw && typeof raw === 'object') {
    for (const k of Object.keys(DEFAULT_STATE) as Array<keyof LiftState>) {
      if (typeof (raw as any)[k] === typeof (DEFAULT_STATE as any)[k]) o[k] = (raw as any)[k];
    }
  }
  if (o.sex !== 'female') o.sex = 'male';
  if (o.axleImpl !== 'apollon') o.axleImpl = 'saxon';
  if (!['2', '3', '4'].includes(o.silverGripper)) o.silverGripper = '3';
  o.schemaVersion = typeof o.schemaVersion === 'number' ? o.schemaVersion : 1;
  return o as LiftState;
}

function safeDiagState(raw: any): DiagState {
  const j = raw && typeof raw === 'object' ? raw : {};
  const o: any = { ...DEFAULT_DIAG };
  for (const k of Object.keys(DEFAULT_DIAG) as Array<keyof DiagState>) {
    const dv = (DEFAULT_DIAG as any)[k];
    if (Array.isArray(dv)) continue;
    if (typeof (j as any)[k] === typeof dv) o[k] = (j as any)[k];
  }
  o.faultIds = Array.isArray(j.faultIds) ? j.faultIds.filter((x: any) => typeof x === 'string') : [];
  o.specWeeks = j.specWeeks === 6 ? 6 : 4;
  o.condRtVersion = ['v1', 'v2', 'v3'].includes(j.condRtVersion) ? j.condRtVersion : 'unknown';
  o.rulesChecks = Array.isArray(j.rulesChecks)
    ? j.rulesChecks.slice(0, 5).map((x: any) => (typeof x === 'boolean' ? x : undefined))
    : [];
  o.painZones = Array.isArray(j.painZones)
    ? j.painZones.filter((x: any) => typeof x === 'string' && ARMLIFT_PAIN_ZONES.some((z) => z.id === x))
    : [];
  o.condPlateCorrectionKg = typeof j.condPlateCorrectionKg === 'string' ? j.condPlateCorrectionKg : '';
  return o as DiagState;
}

/** PRO-3 W6: сид из арм-хаба — замеры не дублируются вручную.
 *  Односторонний (сюда, не обратно — петель нет): только если своего ключа ещё нет. */
const ARM_HUB_KEY = 'he_arm_diagnostics_hub_v4';

function loadStateRaw(): LiftState {
  const pick = (j: any, k: string, fb: string): string => (j && typeof j[k] === 'string' ? (j as any)[k] : fb);
  // Явное согласие ('1') обязательно: без него (и при отказе '0') сохранённые
  // данные здоровья не читаются — после reload замеры не всплывают.
  if (!armliftConsentGranted()) {
    return { ...DEFAULT_STATE, consent: false };
  }
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
    if (raw == null) {
      try {
        const arm = typeof localStorage !== 'undefined' ? localStorage.getItem(ARM_HUB_KEY) : null;
        const a = arm ? JSON.parse(arm) : null;
        if (a && typeof a === 'object') {
          const g = (k: string): string => (typeof (a as any)[k] === 'string' ? (a as any)[k] : '');
          const seeded: LiftState = {
            ...DEFAULT_STATE,
            rtKg: g('rtKg'),
            axleKg: g('axleKg'),
            axleImpl: g('axleImpl') === 'apollon' ? 'apollon' : 'saxon',
            pinchSec: g('pinchSec'),
            excalKg: g('excalKg'),
            sex: g('sex') === 'female' ? 'female' : 'male',
            bwKg: g('bwKg') || '80',
            consent: true,
          };
          if (seeded.rtKg || seeded.axleKg || seeded.pinchSec || seeded.excalKg) return seeded;
        }
      } catch {
        /* noop → дефолт ниже */
      }
    }
    const j = raw ? JSON.parse(raw) : {};
    if (!j || typeof j !== 'object') return { ...DEFAULT_STATE, consent: true };
    return {
      ...DEFAULT_STATE,
      rtKg: pick(j, 'rtKg', ''),
      rtL: pick(j, 'rtL', ''),
      rtR: pick(j, 'rtR', ''),
      axleKg: pick(j, 'axleKg', ''),
      axleImpl: pick(j, 'axleImpl', 'saxon') === 'apollon' ? 'apollon' : 'saxon',
      pinchSec: pick(j, 'pinchSec', ''),
      pinchKg: pick(j, 'pinchKg', ''),
      pinchL: pick(j, 'pinchL', ''),
      pinchR: pick(j, 'pinchR', ''),
      cocLevel: pick(j, 'cocLevel', ''),
      silverSec: pick(j, 'silverSec', ''),
      silverGripper: ['2', '3', '4'].includes(pick(j, 'silverGripper', '3')) ? pick(j, 'silverGripper', '3') : '3',
      excalKg: pick(j, 'excalKg', ''),
      hubKg: pick(j, 'hubKg', ''),
      hubL: pick(j, 'hubL', ''),
      hubR: pick(j, 'hubR', ''),
      raptorKg: pick(j, 'raptorKg', ''),
      crushKg: pick(j, 'crushKg', ''),
      clockKg: pick(j, 'clockKg', ''),
      anvilKg: pick(j, 'anvilKg', ''),
      medleyKg: pick(j, 'medleyKg', ''),
      sex: pick(j, 'sex', 'male') === 'female' ? 'female' : 'male',
      bwKg: pick(j, 'bwKg', '80'),
      age: pick(j, 'age', ''),
      gripKg: pick(j, 'gripKg', ''),
      schemaVersion: typeof (j as any).schemaVersion === 'number' ? (j as any).schemaVersion : 1,
      consent: true,
      annualStartWeek: (() => {
        const v = pick(j, 'annualStartWeek', '1');
        const n = parseInt(v, 10);
        return Number.isFinite(n) && n >= 1 && n <= 52 ? String(n) : '1';
      })(),
    };
  } catch {
    return { ...DEFAULT_STATE, consent: true };
  }
}

/** Legacy-поле `axleKg` зависит от исполнения: apollon → axleKg, иначе Saxon → saxonKg. */
function armliftMeasurementsView(s: LiftState): Record<string, any> {
  const out: Record<string, any> = { ...s };
  if (s.axleImpl !== 'apollon') {
    out.saxonKg = s.axleKg;
    delete out.axleKg;
  } else {
    out.saxonKg = '';
  }
  return out;
}

/**
 * Загрузка состояния + seed замеров из единого профиля ARM-R15 (только при согласии).
 * Seed только если своего сохранения ещё нет: пустые поля в сохранённом состоянии —
 * осознанная очистка, не воскрешаем.
 */
function loadState(): LiftState {
  const base = loadStateRaw();
  if (!armliftConsentGranted()) return base;
  let hasOwnStored = false;
  try {
    hasOwnStored = typeof localStorage !== 'undefined' && localStorage.getItem(STORAGE_KEY) != null;
  } catch {
    hasOwnStored = false;
  }
  if (hasOwnStored) return base;
  const seeded = seedArmFieldsFromMeasurements(armliftMeasurementsView(base));
  const { saxonKg, axleKg: seededAxle, ...restSeeded } = seeded;
  const axle = base.axleImpl !== 'apollon' ? saxonKg || base.axleKg : seededAxle || base.axleKg;
  return { ...base, ...restSeeded, axleKg: axle };
}

const f = (s: string): number | undefined => {
  const v = parseFloat(s);
  return Number.isFinite(v) && v > 0 ? v : undefined;
};

export interface ArmliftingDiagnosticsHubProps {
  /** Стартовая внутренняя вкладка (deep-link из «Студии диагностики»); по умолчанию — «Замеры». */
  initialTab?: DiagTab;
}

export const ArmliftingDiagnosticsHub: React.FC<ArmliftingDiagnosticsHubProps> = ({ initialTab }) => {
  const lang = useArmLang();
  const [state, setState] = useState<LiftState>(loadState);
  // ARM-R15: предыдущее сохранённое состояние — для удаления очищенных полей из профиля.
  const prevMeasureStateRef = useRef<LiftState | null>(null);
  // Маркер — источник истины для чипа: другой хаб/сессия может сменить его при смонтированном.
  const consentOn = armliftConsentGranted();
  const [toast, setToast] = useState('');
  const showConsentLost = () => {
    setToast(armL('Согласие ARM отозвано — health-данные не сохранены (работаем в памяти)'));
    setTimeout(() => setToast(''), 3000);
  };
  // Паритет с ТА/стронгом: ⭐ предпочитаемое упражнение коррекции (первым в мост/план).
  const [armliftPrefCorr, setArmliftPrefCorrState] = useState<string>(() => {
    try {
      return armliftConsentGranted() ? localStorage.getItem('he_armlift_preferred_corr_v1') || '' : '';
    } catch {
      return '';
    }
  });
  const setArmliftPrefCorr = (id: string) => {
    if (state.consent && !armliftConsentGranted()) showConsentLost();
    setArmliftPrefCorrState((prev) => {
      const next = prev === id ? '' : id;
      try {
        if (armliftConsentGranted()) {
          if (next) localStorage.setItem('he_armlift_preferred_corr_v1', next);
          else localStorage.removeItem('he_armlift_preferred_corr_v1');
        }
      } catch {
        /* noop */
      }
      return next;
    });
  };
  const [histTick, setHistTick] = useState(0);
  // ROUND-10: аудит собранного плана (план строит Арм-конструктор в дисциплине «Армлифтинг»)
  const [planNonce, setPlanNonce] = useState(0);
  useEffect(() => {
    const bump = () => setPlanNonce((n) => n + 1);
    try {
      window.addEventListener('he-arm-plan-saved', bump as EventListener);
      window.addEventListener('storage', bump as EventListener);
      return () => {
        window.removeEventListener('he-arm-plan-saved', bump as EventListener);
        window.removeEventListener('storage', bump as EventListener);
      };
    } catch {
      return;
    }
  }, []);
  /** PRO-5 D7: 3 таба — Замеры + Диагностика движений + Коррекция. Соревы удалены из хаба. */
  const [tab, setTab] = useState<DiagTab>(() =>
    initialTab === 'diag' || initialTab === 'corr' ? initialTab : 'pomost',
  );
  const [diag, setDiag] = useState<DiagState>(loadDiag);
  const saveDiag = (d: DiagState, consentOverride?: boolean) => {
    setDiag(d);
    // Аудит 2026-11: без согласия данные здоровья (боль/замеры) не пишутся.
    const consent = consentOverride ?? state.consent;
    try {
      if (consent && armliftConsentGranted() && typeof localStorage !== 'undefined')
        localStorage.setItem(DIAG_KEY, JSON.stringify(d));
      else if (consent && typeof localStorage !== 'undefined') showConsentLost();
    } catch {
      /* noop */
    }
  };
  const setD = (patch: Partial<DiagState>) => saveDiag({ ...diag, ...patch });
  const toggleFault = (id: string) => {
    const has = diag.faultIds.includes(id);
    setD({ faultIds: has ? diag.faultIds.filter((x) => x !== id) : [...diag.faultIds, id] });
  };
  /** PRO-6 M8: тоггл зоны боли. */
  const togglePainZone = (id: string) => {
    const has = diag.painZones.includes(id);
    setD({ painZones: has ? diag.painZones.filter((x) => x !== id) : [...diag.painZones, id] });
  };

  const save = (s: LiftState) => {
    setState(s);
    // Аудит 2026-11 + consent 2026-12: без явного согласия ('1') персональные данные
    // (замеры/возраст/вес) не пишутся — состояние живёт в памяти. Отказ ('0')
    // фиксирует отдельный changeConsent, чтобы он пережил перезагрузку.
    // Маркер читаем в момент записи: другой ARM-хаб мог отозвать согласие.
    try {
      if (typeof localStorage !== 'undefined' && s.consent && armliftConsentGranted()) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
        localStorage.setItem(CONSENT_KEY, '1');
        // ARM-R15: непустые замеры хаба попадают в единый профиль (axle по исполнению),
        // явно очищенные — удаляются из профиля.
        const prev = prevMeasureStateRef.current;
        syncHubFieldsToArmMeasurements(armliftMeasurementsView(s), {
          previous: prev ? armliftMeasurementsView(prev) : null,
        });
        prevMeasureStateRef.current = s;
      } else if (typeof localStorage !== 'undefined' && s.consent) {
        showConsentLost();
      }
    } catch {
      /* noop */
    }
  };
  const set = (patch: Partial<LiftState>) => save({ ...state, ...patch });
  /** Явное согласие: '1' включает запись, '0' фиксирует отказ (переживает reload). */
  const changeConsent = (next: boolean) => {
    // Внешний отзыв маркера без sync-события: локальный state ещё «дано»,
    // а маркер уже '0'. Повторное согласие не должно записать старые in-memory
    // health-значения обратно — сбрасываем их и сохраняем дефолты.
    const externalRevoke = state.consent && !armliftConsentGranted();
    try {
      if (typeof localStorage !== 'undefined') {
        if (next) {
          // Согласие после отказа/без marker: старые скрытые данные удаляем явно
          // (не воскрешаем); ниже сохраняются только текущие in-memory значения.
          if (!armliftConsentGranted()) {
            // Общий marker: чистим ВСЕ ARM health-ключи обоих хаба/стора,
            // чтобы скрытые данные не всплыли после смены '0'→'1'.
            clearArmHealthStorage();
            localStorage.removeItem(LEGACY_CONSENT_KEY);
          }
          localStorage.setItem(CONSENT_KEY, '1');
        } else {
          localStorage.setItem(CONSENT_KEY, '0');
        }
      }
    } catch {
      /* noop */
    }
    if (next) {
      if (externalRevoke) {
        const cleanState: LiftState = { ...DEFAULT_STATE, consent: true };
        const cleanDiag: DiagState = { ...DEFAULT_DIAG, faultIds: [], painZones: [], rulesChecks: [] };
        save(cleanState);
        saveDiag(cleanDiag, true);
        setArmliftPrefCorrState('');
      } else {
        save({ ...state, consent: true });
        saveDiag({ ...diag }, true);
      }
    } else {
      // Отзыв согласия очищает in-memory health-значения: иначе повторное
      // согласие без wipe записало бы старые данные обратно (review 2026-12-16).
      setState({ ...DEFAULT_STATE, consent: false });
      setDiag({ ...DEFAULT_DIAG, faultIds: [], painZones: [], rulesChecks: [] });
      setArmliftPrefCorrState('');
    }
    setHistTick((x) => x + 1);
  };

  // Маркер согласия — источник истины: внешний отзыв/выдача (другой хаб/вкладка)
  // синхронизирует state по focus/storage/visibilitychange, не дожидаясь reload.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncConsent = () => {
      const actual = armliftConsentGranted();
      if (actual === state.consent) return;
      if (actual) {
        // Внешнее согласие: гидратируем сохранённые данные другого хаба (state/
        // diag/предпочтение), чтобы следующая правка не затёрла их дефолтами.
        setState(loadState());
        setDiag(loadDiag());
        try {
          setArmliftPrefCorrState(localStorage.getItem('he_armlift_preferred_corr_v1') || '');
        } catch {
          setArmliftPrefCorrState('');
        }
        setHistTick((x) => x + 1);
        setPlanNonce((x) => x + 1);
      } else {
        // Внешний отзыв: in-memory health-значения очищаем (как при отзыве кликом).
        setState({ ...DEFAULT_STATE, consent: false });
        setDiag({ ...DEFAULT_DIAG, faultIds: [], painZones: [], rulesChecks: [] });
        setArmliftPrefCorrState('');
        setHistTick((x) => x + 1);
        setPlanNonce((x) => x + 1);
      }
    };
    const onStorage = (e: StorageEvent) => {
      if (!e || e.key == null || e.key === CONSENT_KEY) syncConsent();
    };
    const onVisibility = () => syncConsent();
    try {
      window.addEventListener('storage', onStorage as EventListener);
      window.addEventListener('focus', syncConsent as EventListener);
      if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibility);
    } catch {
      return;
    }
    return () => {
      try {
        window.removeEventListener('storage', onStorage as EventListener);
        window.removeEventListener('focus', syncConsent as EventListener);
        if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibility);
      } catch {
        /* noop */
      }
    };
  }, [state.consent]);

  const report = useMemo(
    () =>
      buildArmliftingReport({
        rtKg: f(state.rtKg),
        rtL: f(state.rtL),
        rtR: f(state.rtR),
        axleKg: f(state.axleKg),
        axleImpl: state.axleImpl,
        pinchSec: f(state.pinchSec),
        pinchKg: f(state.pinchKg),
        pinchL: f(state.pinchL),
        pinchR: f(state.pinchR),
        cocLevel: state.cocLevel ? parseFloat(state.cocLevel) : undefined,
        silverSec: f(state.silverSec),
        silverGripper: state.silverGripper,
        excalKg: f(state.excalKg),
        hubKg: f(state.hubKg),
        hubL: f(state.hubL),
        hubR: f(state.hubR),
        raptorKg: f(state.raptorKg),
        crushKg: f(state.crushKg),
        clockKg: f(state.clockKg),
        anvilKg: f(state.anvilKg),
        saxonMedleyKg: f(state.medleyKg),
        sex: state.sex,
      }),
    [
      state.rtKg,
      state.rtL,
      state.rtR,
      state.axleKg,
      state.axleImpl,
      state.pinchSec,
      state.pinchKg,
      state.pinchL,
      state.pinchR,
      state.cocLevel,
      state.silverSec,
      state.silverGripper,
      state.excalKg,
      state.hubKg,
      state.hubL,
      state.hubR,
      state.raptorKg,
      state.crushKg,
      state.clockKg,
      state.anvilKg,
      state.medleyKg,
      state.sex,
    ],
  );

  const trend = useMemo(() => {
    try {
      return armliftConsentGranted() ? liftTrendFromLog(loadPlatformLog()) : [];
    } catch {
      return [];
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.consent, histTick]);
  /** Справочная оценка общей силы хвата (Jamar), не снаряды. */
  const gripNorm = useMemo(() => {
    const g = f(state.gripKg);
    if (g == null) return null;
    const male = state.sex !== 'female';
    const age = f(state.age) ?? 30;
    const good = male ? (age < 40 ? g >= 45 : g >= 35) : age < 40 ? g >= 28 : g >= 22;
    const weak = male ? (age < 40 ? g < 35 : g < 25) : age < 40 ? g < 22 : g < 16;
    return weak ? 'ниже нормы (справочно)' : good ? 'норма/выше (справочно)' : 'средний (справочно)';
  }, [state.gripKg, state.sex, state.age]);

  // ROUND-10: план армлифтинга → аудит покрытия 5 звеньев (тот же план, что строит Арм-конструктор)
  const liftPlan = useMemo(() => {
    try {
      if (typeof localStorage === 'undefined') return null;
      const raw = localStorage.getItem('he_arm_plan_saved') || localStorage.getItem('he_arm_last_plan');
      if (!raw) return null;
      const j = JSON.parse(raw);
      if (j?.plan?.weeks) return j.plan;
      if (j?.weeks) return j;
      return null;
    } catch {
      return null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planNonce, histTick]);

  const liftAudit = useMemo(() => {
    try {
      return auditArmliftPlan(liftPlan);
    } catch {
      return null;
    }
  }, [liftPlan]);

  const liftWorst = useMemo(() => {
    try {
      return worstArmliftLink(liftPlan);
    } catch {
      return null;
    }
  }, [liftPlan]);

  const prescription = report.prescription || prescriptionForWeakest(report.weakestWr || report.weakest);

  /** PRO-5: диагноз из замеров (макс. асимметрия RT/Hub/Pinch) + ручной диагностики. */
  const asymForDiag = (() => {
    const all = [report.rtAsymPct, report.hubAsymPct, report.pinchAsymPct].filter((v): v is number => v != null);
    return all.length ? Math.max(...all) : null;
  })();
  const diagnosis = useMemo(
    () =>
      diagnoseArmlift({
        implement: diag.implement,
        failurePoint: diag.failurePoint || undefined,
        faultIds: diag.faultIds,
        pinchHoldSec: diag.pinchHoldSec ? parseFloat(diag.pinchHoldSec) : null,
        farmerHoldSec: diag.farmerHoldSec ? parseFloat(diag.farmerHoldSec) : null,
        wristExtWeak: diag.wristExtWeak,
        asymmetryPct: asymForDiag,
        thumbStiff: diag.thumbStiff,
        wristExtLimited: diag.wristExtLimited,
        wristFlexLimited: diag.wristFlexLimited,
        hipHingePoor: diag.hipHingePoor,
        pain: diag.pain,
      }),
    [diag, asymForDiag],
  );
  /** PRO-5 real: архив журнала (только чтение; пустой журнал — null, без ложных флагов объёма). */
  const logStats = useMemo(() => {
    let sessions28d: number | null = null;
    try {
      const log = loadPlatformLog();
      sessions28d = log.length ? countGripSessions(log, diag.implement) : null;
    } catch {
      sessions28d = null;
    }
    const tr =
      trend.find((t) => t.implement === diag.implement) ||
      trend.find((t) => t.implement === `${diag.implement}_L`) ||
      trend.find((t) => t.implement === `${diag.implement}_R`) ||
      null;
    return {
      sessions28d,
      trendDeltaPct: tr ? tr.deltaPct : null,
      gripFreqPerWeek: sessions28d != null ? Math.round((sessions28d / 4) * 10) / 10 : null,
    };
  }, [trend, diag.implement, state.consent]);
  /** D14: системная нагрузка из sRPE (пусто — null, без ложных флагов). */
  const acwr = useMemo(() => {
    try {
      if (!armliftConsentGranted()) return null;
      const sess = loadSRPESessions();
      if (!sess.length) return null;
      return acuteChronicRatio(toDailyLoads(sess as any));
    } catch {
      return null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.consent, histTick]);
  /** D13: измеренная мобильность — до причины (TDZ-порядок). */
  const mobility = useMemo(
    () =>
      assessArmliftMobility({
        wristExtDeg: diag.wristExtDeg ? parseFloat(diag.wristExtDeg) : null,
        wristFlexDeg: diag.wristFlexDeg ? parseFloat(diag.wristFlexDeg) : null,
        thumbOppOk: diag.thumbOppOk,
      }),
    [diag.wristExtDeg, diag.wristFlexDeg, diag.thumbOppOk],
  );
  /** PRO-6 M4: холд-кривая по релевантному тесту снаряда (выше cause — порядок TDZ). */
  const holdCurve = useMemo(() => {
    const rel = relevantTestsFor(diag.implement);
    const num = (s: string): number | null => {
      const v = parseFloat(s);
      return Number.isFinite(v) && v > 0 ? v : null;
    };
    if (rel.includes('Pinch-hold')) {
      return holdCurveFor(diag.pinchHoldSec ? parseFloat(diag.pinchHoldSec) : null, num(diag.pinchSubSec));
    }
    if (rel.includes('Farmer-hold')) {
      return holdCurveFor(diag.farmerHoldSec ? parseFloat(diag.farmerHoldSec) : null, num(diag.farmerSubSec));
    }
    /** Crush-снаряды (CoC/Silver): кривая по холдам в секундах неприменима — тихо. */
    return null;
  }, [diag.implement, diag.pinchHoldSec, diag.pinchSubSec, diag.farmerHoldSec, diag.farmerSubSec]);
  /** PRO-5 real: причина со скорингом и evidence (свой движок, не стол). */
  const cause = useMemo(
    () =>
      diagnoseArmliftCause({
        implement: diag.implement,
        failurePoint: diag.failurePoint || undefined,
        faultIds: diag.faultIds,
        pinchHoldSec: diag.pinchHoldSec ? parseFloat(diag.pinchHoldSec) : null,
        farmerHoldSec: diag.farmerHoldSec ? parseFloat(diag.farmerHoldSec) : null,
        wristExtWeak: diag.wristExtWeak,
        cocLevel: state.cocLevel ? parseFloat(state.cocLevel) : null,
        silverSec: state.silverSec ? parseFloat(state.silverSec) : null,
        gripSessions28d: logStats.sessions28d,
        trendDeltaPct: logStats.trendDeltaPct,
        asymmetryPct: asymForDiag,
        thumbStiff: diag.thumbStiff,
        wristExtLimited: diag.wristExtLimited,
        wristFlexLimited: diag.wristFlexLimited,
        hipHingePoor: diag.hipHingePoor,
        gripFreqPerWeek: logStats.gripFreqPerWeek,
        flexHoldSec: diag.flexHoldSec ? parseFloat(diag.flexHoldSec) : null,
        extHoldSec: diag.extHoldSec ? parseFloat(diag.extHoldSec) : null,
        mobilityFails: mobility.fails,
        pinchL: state.pinchL ? parseFloat(state.pinchL) : null,
        pinchR: state.pinchR ? parseFloat(state.pinchR) : null,
        silverGripper: state.silverGripper,
        acwrZone: acwr?.zone ?? null,
        elbowPain: diag.elbowPain,
        pain: diag.pain,
        skinTear: diag.skinTear,
        thumbWebPain: diag.thumbWebPain,
        /** PRO-6 M4: кривая в скоринг причины (без пары — null, как раньше). */
        holdCurve: holdCurve ? { curve: holdCurve.curve, ratio: holdCurve.ratio, note: holdCurve.note } : null,
      }),
    [
      diag,
      asymForDiag,
      logStats,
      acwr,
      state.cocLevel,
      state.silverSec,
      state.silverGripper,
      state.pinchL,
      state.pinchR,
      holdCurve,
    ],
  );
  const extRatio = flexExtRatio(
    diag.flexHoldSec ? parseFloat(diag.flexHoldSec) : null,
    diag.extHoldSec ? parseFloat(diag.extHoldSec) : null,
  );
  /** PRO-CORR K2: уровень из тест-батареи — advanced-снаряды новичку не едут (единый мемо для топ-3 и запасной). */
  const corrLevel = useMemo(
    () =>
      overallGripLevel([
        benchmarkPinchHold(diag.pinchHoldSec ? parseFloat(diag.pinchHoldSec) : null),
        benchmarkFarmerHold(diag.farmerHoldSec ? parseFloat(diag.farmerHoldSec) : null),
        benchmarkCoc(state.cocLevel ? parseFloat(state.cocLevel) : null),
        benchmarkSilverHold(state.silverSec ? parseFloat(state.silverSec) : null),
      ]) ?? undefined,
    [diag.pinchHoldSec, diag.farmerHoldSec, state.cocLevel, state.silverSec],
  );
  const corrections = useMemo(
    () =>
      rankArmliftCorrections(diagnosis.weakLink, diag.implement, {
        cause: cause.cause === 'pain' ? undefined : cause.cause,
        asymPct: asymForDiag,
        failurePoint: diag.failurePoint || undefined,
        extImbalance: extRatio != null && extRatio > 1.5,
        cocLevel: state.cocLevel ? parseFloat(state.cocLevel) : null,
        /** PRO-6 M4: кривая поднимает упражнения под провал. */
        holdCurve: holdCurve?.curve ?? null,
        /** PRO-CORR K2: боль — только щадящие. */
        level: corrLevel,
        gentleOnly: cause.cause === 'pain',
      }),
    [
      diagnosis.weakLink,
      diag.implement,
      cause.cause,
      asymForDiag,
      diag.failurePoint,
      extRatio,
      state.cocLevel,
      corrLevel,
      holdCurve,
    ],
  );
  /** ⭐-предпочтение: если выбранное входит в топ-3 — ставим первым (показ = мост = план). */
  const correctionsOrdered = useMemo(() => {
    if (!armliftPrefCorr) return corrections;
    const hit = corrections.filter((c) => c.id === armliftPrefCorr);
    if (!hit.length) return corrections;
    return [...hit, ...corrections.filter((c) => c.id !== armliftPrefCorr)];
  }, [corrections, armliftPrefCorr]);
  /** Паритет с ТА (`data-wl="worst"`): «слабейшая связка → разобрать» — открывает вкладку
   *  коррекций и выбирает упражнение, чинящее ИМЕННО эту связку
   *  (`fixesPhase` = id связки из ARMLIFT_AUDIT_LINKS). Без плана/худшей связки — кнопки нет. */
  const selectWorstLink = () => {
    if (!liftWorst) return;
    setTab('corr');
    const hit = corrections.find((c) => (c.fixesPhase || []).includes(liftWorst));
    if (hit) setArmliftPrefCorr(hit.id);
    setToast(
      armL(`🎯 Слабейшая связка: ${armL(ARMLIFT_WEAK_LINK_SHORT_RU[liftWorst] || liftWorst)} — открыта на разбор`),
    );
    setTimeout(() => setToast(''), 2500);
  };
  /** PRO-CORR K6: запасная 4-я — «🔁 Запасная» строкой (топ-3 в мост не меняется). */
  const spareCorrection = useMemo(
    () =>
      rankArmliftCorrections(
        diagnosis.weakLink,
        diag.implement,
        {
          cause: cause.cause === 'pain' ? undefined : cause.cause,
          asymPct: asymForDiag,
          failurePoint: diag.failurePoint || undefined,
          extImbalance: extRatio != null && extRatio > 1.5,
          cocLevel: state.cocLevel ? parseFloat(state.cocLevel) : null,
          holdCurve: holdCurve?.curve ?? null,
          level: corrLevel,
          gentleOnly: cause.cause === 'pain',
        },
        4,
      )[3] ?? null,
    [
      diagnosis.weakLink,
      diag.implement,
      cause.cause,
      asymForDiag,
      diag.failurePoint,
      extRatio,
      state.cocLevel,
      corrLevel,
      holdCurve,
    ],
  );
  const specBlock = useMemo(
    () =>
      buildArmliftSpecBlock(diagnosis.weakLink, diag.implement, correctionsOrdered, diag.specWeeks, {
        fatigueFirst: cause.cause === 'fatigue' || cause.cause === 'pain',
      }),
    [diagnosis.weakLink, diag.implement, correctionsOrdered, diag.specWeeks, cause.cause],
  );
  /** D10 E1: уровни тестов + итог по слабейшему. */
  const levels = useMemo(() => {
    const pinch = benchmarkPinchHold(diag.pinchHoldSec ? parseFloat(diag.pinchHoldSec) : null);
    const farmer = benchmarkFarmerHold(diag.farmerHoldSec ? parseFloat(diag.farmerHoldSec) : null);
    const coc = benchmarkCoc(state.cocLevel ? parseFloat(state.cocLevel) : null);
    const silver = benchmarkSilverHold(state.silverSec ? parseFloat(state.silverSec) : null);
    return { pinch, farmer, coc, silver, overall: overallGripLevel([pinch, farmer, coc, silver]) };
  }, [diag.pinchHoldSec, diag.farmerHoldSec, state.cocLevel, state.silverSec]);
  /** D15: история диагнозов списком (обновляется после моста). */
  const diagHistory = useMemo(() => {
    try {
      // Без явного согласия ('1') скрытая история здоровья не читается.
      return armliftConsentGranted() ? loadDiagHistory() : [];
    } catch {
      return [];
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [histTick, state.consent]);
  /** P3 #18 (волна 21): маркер очистки — «очищено» ≠ «никогда не было». */
  const diagHistoryCleared = useMemo(() => {
    try {
      return armliftConsentGranted() ? isDiagHistoryCleared() : false;
    } catch {
      return false;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [histTick, state.consent]);
  /** D11 E4 / D12 E7: перетест против прошлого снапшота + история. */
  const retests = useMemo(() => {
    const prev = armliftConsentGranted() ? lastSnapshotFor(diag.implement) : null;
    if (!prev)
      return {
        prev: null as null | { date: string },
        list: [] as Array<{ test: string; text: string }>,
        due: null as string | null,
      };
    const weeks = weeksBetween(prev.date, localIsoDate());
    const num = (s: string): number | null => {
      const v = parseFloat(s);
      return Number.isFinite(v) && v > 0 ? v : null;
    };
    const pairs: Array<[string, number | null | undefined, number | null]> = [
      ['Pinch', prev.pinchHoldSec, num(diag.pinchHoldSec)],
      ['Farmer', prev.farmerHoldSec, num(diag.farmerHoldSec)],
      ['CoC', prev.cocLevel, num(state.cocLevel)],
      ['Silver', prev.silverSec, num(state.silverSec)],
    ];
    const list = pairs
      .filter(([, p, c]) => p != null && c != null)
      .map(([t, p, c]) => {
        const v = retestVerdict(p, c, weeks);
        const rel = retestReliability(p, c);
        const warn = rel.warning ? ` · ${armLEngine(rel.warning)}` : '';
        return { test: t, text: `${t}: ${armLEngine(v.text)}${warn}` };
      });
    const reliabilityWarnings = pairs
      .filter(([, p, c]) => p != null && c != null)
      .map(([, p, c]) => retestReliability(p, c).warning)
      .filter((w): w is string => !!w)
      .map((w) => armLEngine(w));
    return {
      prev: { date: prev.date },
      list,
      due: list.length === 0 && weeks >= 4 ? armL(`Прошло ${weeks} нед с замера ${prev.date} — пора перетест`) : null,
      reliabilityWarnings,
    };
  }, [
    diag.implement,
    diag.pinchHoldSec,
    diag.farmerHoldSec,
    state.cocLevel,
    state.silverSec,
    state.consent,
    histTick,
    lang,
  ]);
  const diagFaults = useMemo(() => faultsFor(diag.implement), [diag.implement]);
  const diagFailures = useMemo(() => failuresFor(diag.implement), [diag.implement]);
  const moveChain = useMemo(() => movementFor(diag.implement), [diag.implement]);
  /** PRO-6 M2: фазовая лента попытки (setup → фазы срыва → down). */
  const timeline = useMemo(() => attemptTimelineFor(diag.implement), [diag.implement]);
  const failPhase = phaseForFailurePoint(diag.implement, diag.failurePoint);
  /**
   * Аудит 2026-10: три поля моста, которые конструктор ждал, а хаб не слал
   * (`weightClass` / `rulesNote` / `lms`) — приёмник держал за ними мёртвые ветки.
   * Теперь все три считаются из того, что пользователь реально заполнил.
   */
  const rulesCheck = useMemo(() => assessLiftRules(diag.rulesChecks), [diag.rulesChecks]);
  const weightClass = useMemo(() => {
    const bw = f(state.bwKg);
    if (bw == null) return null;
    return armliftClassFor(bw, state.sex).label;
  }, [state.bwKg, state.sex]);
  /** Лесенка last-man-standing — эвристика приложения (шаг 2.5/5 кг); формат события см. в подписи. */
  const lmsForWeakest = useMemo(() => {
    const target = report.weakestWr || report.weakest;
    if (!target) return null;
    const row = report.rows.find((r) => r.implement === target);
    if (!row) return null;
    const m = /([\d.]+)\s*кг/.exec(row.display || '');
    const kg = m ? parseFloat(m[1]) : NaN;
    if (!Number.isFinite(kg) || kg <= 0) return null;
    const steps = planLastManStanding(kg);
    if (steps.length < 2) return null;
    return { label: row.label, steps };
  }, [report]);
  /** PRO-6 M5: условия замера — грязный замер режет слабость. */
  const conditions = useMemo(
    () =>
      assessArmliftConditions({
        implement: diag.implement,
        rtVersion:
          diag.condRtVersion === 'v1' || diag.condRtVersion === 'v2' || diag.condRtVersion === 'v3'
            ? diag.condRtVersion
            : 'unknown',
        uncalibratedPlates: diag.condUncalib,
        liquidChalk: diag.condLiquid,
        coldGym: diag.condCold,
        barDiameterMm: diag.condDiameterMm ? parseFloat(diag.condDiameterMm) : null,
        plateCorrectionKg: diag.condPlateCorrectionKg ? parseFloat(diag.condPlateCorrectionKg) : null,
      }),
    [
      diag.implement,
      diag.condRtVersion,
      diag.condUncalib,
      diag.condLiquid,
      diag.condCold,
      diag.condDiameterMm,
      diag.condPlateCorrectionKg,
    ],
  );
  /** PRO-6 M3: рука — только текст, %WR не трогаем. */
  const hand = useMemo(
    () =>
      assessArmliftHand({
        implement: diag.implement,
        spanCm: diag.handSpanCm ? parseFloat(diag.handSpanCm) : null,
        palmCm: diag.handPalmCm ? parseFloat(diag.handPalmCm) : null,
        thumbCm: diag.handThumbCm ? parseFloat(diag.handThumbCm) : null,
      }),
    [diag.implement, diag.handSpanCm, diag.handPalmCm, diag.handThumbCm],
  );
  /** PRO-6 M8: карта боли — точечная разгрузка поверх бинарных гейтов. */
  const painMap = useMemo(
    () =>
      assessArmliftPainMap({
        zones: diag.painZones as ArmliftPainZone[],
        numbness: diag.condNumb,
        swelling: diag.condSwell,
        nightPain: diag.condNight,
      }),
    [diag.painZones, diag.condNumb, diag.condSwell, diag.condNight],
  );
  // PRO-6 M6: видео-лайт. Kinovea-CSV импорт убран 2026-09-27, поэтому работают
  // только ручные поля (угол запястья / параллельность) — трек гуляния недоступен.
  const videoFlags = useMemo(
    () =>
      analyzeArmliftVideo({
        wristDeg: diag.videoWristDeg ? parseFloat(diag.videoWristDeg) : null,
        parallelOk: diag.videoParallelBad ? false : null,
      }),
    [diag.videoWristDeg, diag.videoParallelBad],
  );
  /** D18: полнота диагностики (что довбить для честного вердикта). */
  const completeness = useMemo(
    () =>
      diagnosticCompleteness({
        implement: diag.implement,
        failurePoint: diag.failurePoint || undefined,
        pinchHoldSec: diag.pinchHoldSec ? parseFloat(diag.pinchHoldSec) : null,
        farmerHoldSec: diag.farmerHoldSec ? parseFloat(diag.farmerHoldSec) : null,
        cocLevel: state.cocLevel ? parseFloat(state.cocLevel) : null,
        silverSec: state.silverSec ? parseFloat(state.silverSec) : null,
        hasMobilityData: Boolean(
          (diag.wristExtDeg && diag.wristExtDeg.trim() !== '') ||
          (diag.wristFlexDeg && diag.wristFlexDeg.trim() !== '') ||
          diag.thumbOppOk === false ||
          diag.thumbStiff ||
          diag.wristExtLimited ||
          diag.wristFlexLimited ||
          mobility.fails.length > 0,
        ),
      }),
    [diag, mobility.fails, state.cocLevel, state.silverSec],
  );
  /** PRO-6 M7: план попыток слабейшего кг-снаряда (read-only от замеров). */
  const attemptPlan = useMemo(() => {
    const target = report.weakestWr || report.weakest;
    if (!target) return null;
    const row = report.rows.find((r) => r.implement === target);
    if (!row) return null;
    const m = /([\d.]+)\s*кг/.exec(row.display || '');
    const kg = m ? parseFloat(m[1]) : NaN;
    if (!Number.isFinite(kg) || kg <= 0) return null;
    return planArmliftAttempts(kg, row.implement, row.label);
  }, [report]);

  /** Общий гейт здоровья: без согласия никакой health-payload не покидает хаб. */
  const requireConsent = (): boolean => {
    if (state.consent && armliftConsentGranted()) return true;
    setToast(armL('Нет согласия на обработку данных здоровья — экспорт заблокирован'));
    setTimeout(() => setToast(''), 3000);
    return false;
  };

  const applyToConstructor = () => {
    if (!report.filled) {
      setToast(armL('Нечего отправлять — введи хотя бы один снаряд'));
      setTimeout(() => setToast(''), 2500);
      return;
    }
    // Аудит 2026-11 (§7): в конструктор уходят данные здоровья (замеры, вес,
    // боль/условия). Без явного согласия мост не отправляет payload.
    if (!requireConsent()) return;
    try {
      void haptics('light');
    } catch {
      /* noop */
    }
    const bw = parseFloat(state.bwKg);
    const rtCandidates = [f(state.rtL), f(state.rtR), f(state.rtKg)].filter((v): v is number => v != null);
    const rtBest = rtCandidates.length ? Math.max(...rtCandidates) : undefined;
    const hubCandidates = [f(state.hubL), f(state.hubR), f(state.hubKg)].filter((v): v is number => v != null);
    const hubBest = hubCandidates.length ? Math.max(...hubCandidates) : undefined;
    /** PRO-6 M9: движение в мост — отдельным объектом под spread, чтобы не трогать
     *  тип shared `planner-bridge` (приёмник лишнее игнорит, старые поля целы). */
    const movementBridge: Record<string, unknown> = {};
    if (failPhase)
      movementBridge.diagTimelinePhase = { id: failPhase.id, label: failPhase.label, weakLinks: failPhase.weakLinks };
    if (attemptPlan)
      movementBridge.diagAttemptPlan = {
        implement: attemptPlan.implement,
        opener: attemptPlan.opener,
        second: attemptPlan.second,
        third: attemptPlan.third,
      };
    if (diag.handSpanCm.trim() !== '' || diag.handPalmCm.trim() !== '' || diag.handThumbCm.trim() !== '')
      movementBridge.diagHandNote = hand.handNote;
    if (holdCurve) movementBridge.diagHoldCurve = { curve: holdCurve.curve, note: holdCurve.note };
    if (conditions.trainingOnly) movementBridge.diagConditionsNote = conditions.conditionsNote;
    if (videoFlags) movementBridge.diagVideoNote = videoFlags.note;
    if (diag.painZones.length > 0) movementBridge.diagPainZones = diag.painZones;
    if (diag.painZones.length > 0 || diag.condNumb || diag.condSwell || diag.condNight)
      movementBridge.diagPainNote = painMap.unloadNote;
    applyToPlanner({
      kind: 'weakpoints',
      label: armL(`Армлифтинг-диагностика: ${armLEngine(report.verdict)}`),
      data: {
        groups: [],
        armDiscipline: 'armlifting',
        armLiftingVerdict: report.verdict,
        armLifting: {
          weakest: report.weakest,
          weakestWr: report.weakestWr,
          avgPct: report.avgPct,
          avgWrPct: report.avgWrPct,
          avgInternalPct: report.avgInternalPct,
          totalKg: report.totalKg,
          prescription,
          rows: report.rows.map((r) => ({
            implement: r.implement,
            display: r.display,
            scorePct: r.scorePct,
            level: r.level,
            internal: r.internal,
          })),
          /** PRO-5: диагноз движений + коррекция (аддитивно, старые поля целы). */
          diagWeakLink: diagnosis.weakLink,
          diagCause: diagnosis.cause,
          diagConfidence: diagnosis.confidence,
          diagImplement: diag.implement,
          diagFailurePoint: diag.failurePoint || undefined,
          diagFaultIds: diag.faultIds,
          diagCues: diagnosis.cues,
          diagCorrections: correctionsOrdered.map((c) => ({ id: c.id, title: c.title, protocol: c.protocol })),
          diagSpecBlock: specBlock,
          /** PRO-5 real: упражнения в план — только armlifting-ветка конструктора читает. */
          diagCauseDetail: {
            cause: cause.cause,
            confidence: cause.confidence,
            evidence: cause.evidence,
            fix: cause.fix,
          },
          armliftExercises: correctionsToInjectionItems(
            orderCorrectionsForDay(correctionsOrdered),
            3,
            intensityForCause(cause.cause),
            rirForCause(cause.cause),
          ),
          armliftOrderNote: sessionOrderNote(correctionsOrdered),
          armliftCompleteness: completeness,
          armliftSpec: specBlock.map((w) => ({ week: w.week, targetSets: w.targetSets, dayMap: w.dayMap })),
          armliftWeakArmNote: asymForDiag != null && asymForDiag > 15 ? armL('слабой рукой первой') : undefined,
          /** Аудит 2026-10 было→стало: три поля, которые тип моста объявлял, а хаб
           *  не отправлял — конструктор держал за ними мёртвые ветки («когда отправят»). */
          ...(weightClass ? { weightClass } : {}),
          ...(rulesCheck.note
            ? {
                rulesNote: rulesCheck.official
                  ? armL(rulesCheck.note)
                  : armL(`Замер НЕ зачётный: ${armLEngine(rulesCheck.note)}`),
              }
            : {}),
          ...(lmsForWeakest ? { lms: lmsForWeakest } : {}),
          ...movementBridge,
        },
        armProfile: {
          ...(Number.isFinite(bw) && bw > 0 ? { bwKg: bw } : {}),
          ...(f(state.age) != null ? { age: f(state.age) as number } : {}),
          ...(rtBest != null ? { rtKg: rtBest } : {}),
          ...(f(state.pinchKg) != null ? { pinchKg: f(state.pinchKg) as number } : {}),
          ...(hubBest != null ? { hubKg: hubBest } : {}),
        },
      },
      source: 'intellectual',
    });
    try {
      if (state.consent)
        saveDiagSnapshot({
          date: localIsoDate(),
          implement: diag.implement,
          weakLink: diagnosis.weakLink,
          cause: cause.cause,
          pinchHoldSec: diag.pinchHoldSec ? parseFloat(diag.pinchHoldSec) : null,
          farmerHoldSec: diag.farmerHoldSec ? parseFloat(diag.farmerHoldSec) : null,
          cocLevel: state.cocLevel ? parseFloat(state.cocLevel) : null,
          silverSec: state.silverSec ? parseFloat(state.silverSec) : null,
          completenessPct: completeness.pct,
        });
    } catch {
      /* noop */
    }
    setHistTick((x) => x + 1);
    setToast(armL(`✓ В Арм-конструктор (армлифтинг): ${armLEngine(report.verdict)}`));
    setTimeout(() => setToast(''), 3000);
    try {
      window.dispatchEvent(new CustomEvent('planning-track-open', { detail: 'arm' } as any));
      localStorage.setItem('he_training_planning_track', 'arm');
    } catch {
      /* noop */
    }
  };

  /** PRO-6 M9: строки движения в экспорт (только заполненное). */
  const diagExtra = useMemo(() => {
    const out: string[] = [];
    if (failPhase) out.push(`Фаза срыва: ${failPhase.label}`);
    if (attemptPlan)
      out.push(`Попытки (${attemptPlan.label}): ${attemptPlan.opener}/${attemptPlan.second}/${attemptPlan.third}`);
    const handMeasured =
      diag.handSpanCm.trim() !== '' || diag.handPalmCm.trim() !== '' || diag.handThumbCm.trim() !== '';
    if (handMeasured) out.push(`Рука: ${hand.handNote}`);
    if (holdCurve) out.push(`Кривая: ${holdCurve.note}`);
    if (conditions.trainingOnly) out.push(conditions.conditionsNote);
    if (videoFlags) out.push(`Видео: ${videoFlags.note}`);
    if (diag.painZones.length > 0 || diag.condNumb || diag.condSwell || diag.condNight)
      out.push(`Боль: ${painMap.unloadNote}`);
    return out;
  }, [
    failPhase,
    attemptPlan,
    hand,
    holdCurve,
    conditions,
    videoFlags,
    painMap,
    diag.handSpanCm,
    diag.handPalmCm,
    diag.handThumbCm,
    diag.painZones,
    diag.condNumb,
    diag.condSwell,
    diag.condNight,
  ]);

  const exportData = () => ({
    date: localIsoDate(),
    sex: state.sex === 'female' ? armL('Ж') : armL('М'),
    report,
    /** PRO-5 добивка: диагноз + коррекция в экспорт (аддитивно). */
    diagTitle: armL(
      `${armL(diagnosis.title)} · причина: ${armL(ARMLIFT_DIAG_CAUSE_RU[diagnosis.cause] || diagnosis.cause)} · уверенность: ${armL(ARMLIFT_CONFIDENCE_RU[diagnosis.confidence] || diagnosis.confidence)}${conditions.trainingOnly ? ' · замер тренировочный' : ''}`,
    ),
    diagCorrections: correctionsOrdered.map(
      (c) =>
        `${armliftCorrectionTitle(c)} — ${armL(c.protocol)} · ${armL(c.dose)}${c.cues?.length ? armL(` · кью: ${c.cues.map((q) => armL(q)).join(', ')}`) : ''}`,
    ),
    diagSpec: specBlock.map((w) =>
      armL(`Нед ${w.week}: ${armLEngine(w.focus)}${w.detail ? ` · ${armLEngine(w.detail)}` : ''}`),
    ),
    diagExtra: diagExtra.map((s) => armLEngine(s)),
    /** Аудит 2026-11: last-man-standing поддерживается HTML/CSV, но не передавался — не попадал в экспорт. */
    ...(lmsForWeakest ? { lmsAttempts: lmsForWeakest.steps, lmsLabel: lmsForWeakest.label } : {}),
  });

  // ROUND-10: ICS спец-блока (паритет с ТА/стронгом — у армлифтинга календаря не было)
  const handleExportIcs = async () => {
    if (!requireConsent()) return;
    try {
      const startIso = localIsoDate();
      const ics = buildArmliftIcs(specBlock, {
        implement: diag.implement,
        title: armL('Армлифтинг спец-блок'),
        startDate: startIso,
      });
      if (!ics) {
        setToast(armL('⚠ Спец-блок пуст — нечего выгружать'));
        setTimeout(() => setToast(''), 2500);
        return;
      }
      // АПК: downloadArmliftIcs/downloadArmFile кладут Blob в <a download> и в WebView
      // файл теряется (см. core/apk-share.ts) — идём через saveTextFileApk.
      const o = await saveTextFileApk(`armlift-spec-block-${localIsoDate()}.ics`, ics, 'text/calendar;charset=utf-8');
      setToast(armL(shareOutcomeLabel(o, lang === 'en' ? 'en' : 'ru')));
      setTimeout(() => setToast(''), 2500);
    } catch {
      setToast(armL('⚠ Не удалось создать календарь .ics'));
      setTimeout(() => setToast(''), 2500);
    }
  };

  // ROUND-10: годовой overlay спец-блока (паритет со стронгом/ТА — односторонний ключ)
  const handleSaveAnnual = () => {
    if (!requireConsent()) return;
    try {
      const rawStart = parseInt(state.annualStartWeek, 10);
      const startWeek = Number.isFinite(rawStart) ? Math.max(1, Math.min(52, rawStart)) : 1;
      const weeks = buildArmliftAnnualOverlay(specBlock, {
        startWeek,
        focus: [diagnosis.weakLink],
      });
      if (!weeks || !saveArmliftAnnualOverlay(weeks, startWeek)) {
        setToast(armL('⚠ Спец-блок пуст — нечего класть в год'));
        setTimeout(() => setToast(''), 2500);
        return;
      }
      // 26.10.2026 было→стало: тост обещал «в недели года», но he_armlift_annual_sync_v1
      // не читает ни один прод-потребитель (годовой план свой) — фича была no-op.
      // Теперь честно: снапшот сохранён для переноса (ручной/внешний перенос).
      setToast(
        armL(
          `✓ Годовой overlay: ${weeks.length} нед сохранено снапшотом (старт Н${startWeek}) — перенесите вручную в годовой план`,
        ),
      );
      setTimeout(() => setToast(''), 2500);
    } catch {
      setToast(armL('⚠ Не удалось сохранить годовой overlay'));
      setTimeout(() => setToast(''), 2500);
    }
  };

  const handleExportHtml = async () => {
    if (!requireConsent()) return;
    try {
      const o = await saveTextFileApk(
        `armlifting-${localIsoDate()}.html`,
        buildArmliftingHtml(exportData()),
        'text/html;charset=utf-8',
      );
      setToast(armL(shareOutcomeLabel(o, lang === 'en' ? 'en' : 'ru')));
      setTimeout(() => setToast(''), 2500);
    } catch {
      setToast(armL('⚠ HTML не собран'));
      setTimeout(() => setToast(''), 2500);
    }
  };

  const handleExportCsv = async () => {
    if (!requireConsent()) return;
    try {
      const o = await saveCsvApk(`armlifting-${localIsoDate()}.csv`, buildArmliftingCsv(exportData()));
      setToast(armL(shareOutcomeLabel(o, lang === 'en' ? 'en' : 'ru')));
      setTimeout(() => setToast(''), 2500);
    } catch {
      setToast(armL('⚠ CSV не собран'));
      setTimeout(() => setToast(''), 2500);
    }
  };

  /** Волна 5: бэкап/импорт полного профиля (замеры + диагностика) в JSON. */
  const handleExportProfile = async () => {
    if (!requireConsent()) return;
    try {
      const payload = { schemaVersion: 1, state, diag };
      const o = await saveTextFileApk(
        `armlifting-profile-${localIsoDate()}.json`,
        JSON.stringify(payload, null, 2),
        'application/json;charset=utf-8',
      );
      setToast(armL(shareOutcomeLabel(o, lang === 'en' ? 'en' : 'ru')));
      setTimeout(() => setToast(''), 2500);
    } catch {
      setToast(armL('⚠ Профиль не собран'));
      setTimeout(() => setToast(''), 2500);
    }
  };
  const handleImportProfile = async (file: File | null) => {
    if (!file) return;
    try {
      const text = await file.text();
      const j = JSON.parse(text);
      if (!j || j.schemaVersion !== 1 || typeof j.state !== 'object' || typeof j.diag !== 'object') {
        setToast(armL('⚠ Неверный файл профиля'));
        setTimeout(() => setToast(''), 2500);
        return;
      }
      // Аудит 2026-11: частичный JSON мержим с defaults — без этого падали handSpanCm.trim()/painZones.length.
      // Согласие — локальное решение: профиль не может включить запись данных здоровья.
      const nextState = { ...safeLiftState(j.state), consent: state.consent };
      save(nextState);
      saveDiag(safeDiagState(j.diag), nextState.consent);
      setToast(armL('✓ Профиль импортирован'));
      setTimeout(() => setToast(''), 2500);
    } catch {
      setToast(armL('⚠ Не удалось импортировать профиль'));
      setTimeout(() => setToast(''), 2500);
    }
  };

  /** АПК-безопасная печать: window.open().print() в Capacitor WebView не работает
   *  (см. core/apk-share.ts) — там .html сохраняется в Documents + Share. */
  const handlePrint = async () => {
    if (!requireConsent()) return;
    try {
      const o = await printHtmlApk(buildArmliftingHtml(exportData()), `armlifting-diagnostics-${localIsoDate()}.html`);
      setToast(armL(shareOutcomeLabel(o, lang === 'en' ? 'en' : 'ru')));
      setTimeout(() => setToast(''), 2500);
    } catch {
      setToast(armL('⚠ Не удалось напечатать отчёт'));
      setTimeout(() => setToast(''), 2500);
    }
  };

  const avgShown = report.avgWrPct != null ? report.avgWrPct : report.avgPct != null ? report.avgPct : null;
  const weakestLabel =
    report.rows.find((r) => r.implement === (report.weakestWr || report.weakest))?.label ||
    report.weakestWr ||
    report.weakest ||
    '—';
  const hasStoredHealth = (() => {
    try {
      if (typeof localStorage === 'undefined') return false;
      return !!(
        localStorage.getItem(STORAGE_KEY) ||
        localStorage.getItem(DIAG_KEY) ||
        localStorage.getItem('he_armlifting_diag_history')
      );
    } catch {
      return false;
    }
  })();
  const wipeStoredHealth = () => {
    try {
      clearArmHealthStorage();
      // P2-9: единый wipe-контракт с ArmDiagnosticsHub — marker '0' (отказ
      // переживает reload), а не отсутствие ключа.
      localStorage.setItem(CONSENT_KEY, '0');
      localStorage.removeItem(LEGACY_CONSENT_KEY);
    } catch {
      /* noop */
    }
    // Сброс in-memory: иначе видимые значения остаются до перезагрузки и могут
    // воскреснуть при следующем сохранении после повторного согласия.
    setState({ ...DEFAULT_STATE, consent: false });
    setDiag({ ...DEFAULT_DIAG, faultIds: [], painZones: [], rulesChecks: [] });
    setArmliftPrefCorrState('');
    setHistTick((x) => x + 1);
    setPlanNonce((x) => x + 1);
    setToast(armL('✓ Сохранённые данные здоровья удалены'));
    setTimeout(() => setToast(''), 2500);
  };

  // Source-guard (armlifting-hub.test): карточка коррекции показывает поля движка — Источник: {c.source}
  // Source-guard (armlifting-consent-2026-12.test): aria-label="Согласие на хранение данных здоровья"
  return (
    <AdRoot rootClass="train-armdiag" maxWidth={860}>
      <style>{`
        .train-armdiag [data-arm="lift-head"] { padding: 10px 12px; }
        .train-armdiag [data-arm="lift-head"] .ad-head { gap: 8px; }
        .train-armdiag [data-arm="lift-head"] .ad-head-tx { min-width: 0; }
        .train-armdiag .ad-card { padding: 14px; margin: 0 0 10px; }
        .train-armdiag .ad-sec { padding: 10px; margin-top: 10px; }
        .train-armdiag .ad-sec-t { margin: 0 0 6px; }
        .train-armdiag .ad-grid { gap: 8px; }
        .train-armdiag .ad-row { gap: 6px; }
        .train-armdiag .ad-muted { color: var(--ad-text); }
        .train-armdiag .ad-sec-sum { color: var(--ad-text); }
        .train-armdiag .ad-fl { color: var(--ad-text); }
        .train-armdiag [data-arm="lift-tiles"] { display: grid; grid-template-columns: repeat(auto-fit, minmax(96px, 1fr)); gap: 6px; margin: 8px 0; }
        .train-armdiag [data-arm="lift-tiles"] .ad-stat { border: 1px solid var(--ad-edge); border-radius: 10px; padding: 8px 6px; text-align: center; background: var(--ad-bg); }
        .train-armdiag [data-arm="lift-tiles"] .ad-stat-v { font-size: 17px; font-weight: 800; font-variant-numeric: tabular-nums; color: var(--ad-text); }
        .train-armdiag [data-arm="lift-tiles"] .ad-stat-l { font-size: 10px; font-weight: 700; color: var(--ad-text); }
        .train-armdiag [data-arm="lift-table"] .ad-row { align-items: center; }
        .train-armdiag .lift-bar { height: 6px; border-radius: 4px; background: var(--ad-edge); overflow: hidden; min-width: 64px; flex: 1 1 64px; }
        .train-armdiag .lift-bar > span { display: block; height: 100%; border-radius: 4px; }
        .train-armdiag .lift-dot { width: 8px; height: 8px; border-radius: 50%; flex-shrink: 0; }
        .train-armdiag .lift-row-main { display: flex; align-items: center; gap: 6px; min-width: 0; flex: 2 1 160px; }
        .train-armdiag .lift-row-meta { font-variant-numeric: tabular-nums; white-space: nowrap; }
        .train-armdiag .lift-num { display: flex; flex-direction: column; gap: 6px; min-width: 0; border: 1px solid var(--ad-edge); border-radius: 10px; padding: 8px; background: rgba(255,255,255,0.05); }
        .train-armdiag .lift-num-row { display: flex; gap: 6px; align-items: center; }
        .train-armdiag .lift-num input { flex: 1 1 auto; min-width: 0; min-height: 48px; font-size: 16px; font-weight: 700; font-variant-numeric: tabular-nums; color: var(--ad-text); background: rgba(255,255,255,0.05); border: 1px solid rgba(255,255,255,0.12); border-radius: 10px; padding: 0 10px; }
        .train-armdiag .lift-num input::placeholder { color: rgba(255,255,255,0.75); }
        .train-armdiag .lift-num-clear { min-width: 44px; min-height: 44px; border-radius: 10px; border: 1px solid rgba(255,255,255,0.12); background: rgba(255,255,255,0.05); color: var(--ad-text); font-size: 14px; }
        .train-armdiag .lift-group { font-size: 11px; font-weight: 800; letter-spacing: 0.4px; text-transform: uppercase; color: var(--ad-text); margin: 8px 0 0; }
        .train-armdiag [data-arm="lift-tabs"] .ad-btn { margin-left: auto; }
        .train-armdiag [id="lift-measures"], .train-armdiag [id="lift-verdict-sec"], .train-armdiag [id="lift-bridge"] { scroll-margin-top: 70px; }
        .train-armdiag [data-arm="lift-export"] .ad-btn { min-height: 44px; font-weight: 800; }
        .train-armdiag [data-arm="lift-export"] { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
        .train-armdiag [data-arm="lift-export"] .ad-btn-hero { min-width: 200px; }
        /* Нижний ряд — как в ТА: обычный flex-ряд, БЕЗ своей подложки/кромки */
        .train-armdiag .lift-action-bar { background: none; border: 0; padding: 0; box-shadow: none; }
        @media (max-width: 380px) { .train-armdiag [data-arm="lift-tabs"] .ad-btn { width: 100%; margin-left: 0; } .train-armdiag [data-arm="lift-export"] .ad-btn { flex: 1 1 46%; } }
      `}</style>
      <div className="dl-hero arm-hero" data-arm="lift-hero">
        <div className="dl-hero-top" data-arm="lift-head">
          <div className="dl-hero-icon" aria-hidden>
            🏋️
          </div>
          <div className="dl-hero-copy">
            <div className="dl-eyebrow">{armL('АРМЛИФТИНГ · ДИАГНОСТИКА')}</div>
            <h2 className="dl-title">{armL('Армлифтинг — диагностика')}</h2>
            <p className="dl-desc">{armL('RT · Axle · Pinch · CoC · Hub · Excalibur · %WR · движения · коррекция')}</p>
          </div>
          <div className="dl-hero-side arm-hero-side">
            <div className="arm-hero-stat">
              <span className="dl-score-sub">{armL('ЗАМЕРЫ')}</span>
              <b className="arm-hero-stat-v">
                {report.filled ? armL(`${report.filled} сн.`) : '—'}
                {avgShown != null ? ` · ${avgShown}%` : ''}
              </b>
              <span className="arm-hero-stat-sub">
                {armL('слабейший:')} {report.filled ? weakestLabel : armL('введи замеры')}
              </span>
            </div>
          </div>
        </div>
        <div className="dl-chips" data-arm="lift-tags">
          {report.rtAsymPct != null && (
            <span className="ad-tag">
              {armL('RT-асимметрия')} {report.rtAsymPct}%
            </span>
          )}
          {report.hubAsymPct != null && (
            <span className="ad-tag">
              {armL('Hub-асимметрия')} {report.hubAsymPct}%
            </span>
          )}
          {report.pinchAsymPct != null && (
            <span className="ad-tag">
              {armL('Pinch-асимметрия')} {report.pinchAsymPct}%
            </span>
          )}
        </div>
        {/* ROUND-10: покрытие снарядов (паритет с Та-чипами/стронгом/армом) — что уже замерено */}
        {(() => {
          try {
            const FAMILIES: Array<{ id: string; label: string; ids: string[] }> = [
              { id: 'rt', label: 'RT', ids: ['rolling_thunder'] },
              { id: 'axle', label: 'Axle', ids: ['apollon_axle', 'saxon_bar'] },
              { id: 'pinch', label: 'Pinch', ids: ['pinch_hold', 'pinch_block', 'ironmind_block'] },
              { id: 'hub', label: 'Hub', ids: ['hub'] },
              { id: 'coc', label: 'CoC', ids: ['coc_gripper'] },
              { id: 'silver', label: 'Silver', ids: ['silver_bullet'] },
              { id: 'excalibur', label: 'Excalibur', ids: ['excalibur'] },
            ];
            const rows = (report.rows || []) as Array<{ implement?: string }>;
            const isOn = (f: { ids: string[] }) =>
              rows.some((r) => f.ids.some((id) => String(r.implement || '').startsWith(id)));
            const on = FAMILIES.filter(isOn);
            return (
              <div
                className="ad-row dl-chips"
                data-arm="lift-coverage"
                aria-label={armL('Покрытие снарядов')}
                style={{ flexWrap: 'wrap', gap: 6 }}
              >
                <span className="ad-muted">
                  {armL('Покрытие снарядов:')} {on.length}/{FAMILIES.length}
                </span>
                {FAMILIES.map((f) => {
                  const hit = isOn(f);
                  return (
                    <span
                      key={f.id}
                      className="ad-tag"
                      data-covered={hit ? 'true' : 'false'}
                      style={{
                        background: hit ? 'rgba(34,197,94,0.12)' : 'var(--ad-bg)',
                        border: `1px solid ${hit ? 'rgba(34,197,94,0.3)' : 'var(--ad-edge)'}`,
                        color: hit ? 'var(--ad-green)' : 'var(--ad-text)',
                      }}
                    >
                      {hit ? '✓ ' : '— '}
                      {f.label}
                    </span>
                  );
                })}
              </div>
            );
          } catch {
            return null;
          }
        })()}
        {/* ROUND-10: аудит собранного плана — вынесен ИЗ шапки-окна в компактную
            сворачиваемую секцию ниже. Раньше герой = шапка + чипы мастера +
            покрытие + аудит плана + «Как пользоваться» ≈ 2 экрана: он закрывал
            собой весь контент хаба до самого низа. Теперь шапка — компактная,
            как в ТА/арм-хабе, а аудит плана лежит своей карточкой после ряда
            табов (контент хаба виден сразу). */}
      </div>
      <AdCard>
        <div
          data-arm="lift-plan-audit"
          style={{
            margin: 0,
            padding: '8px 10px',
            borderRadius: 10,
            background: 'var(--ad-bg)',
            border: '1px solid rgba(59,130,246,0.28)',
            fontSize: 11,
            lineHeight: 1.5,
          }}
        >
          {liftAudit ? (
            <>
              <b style={{ color: 'var(--ad-text)' }}>
                {armL('📋 Аудит плана: покрытие звеньев')} {liftAudit.covered.length}/{ARMLIFT_AUDIT_LINKS.length} (
                {liftAudit.coveragePct}
                {armL('%) · сетов')} {liftAudit.totalSets} {armL('· стол')} {Math.round(liftAudit.tableRatio * 100)}%
              </b>
              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 6 }}>
                {ARMLIFT_AUDIT_LINKS.map((link) => {
                  const sets = liftAudit.byLink[link]?.sets ?? 0;
                  const worst = liftWorst === link;
                  return (
                    <span
                      key={link}
                      data-covered={sets > 0 ? 'true' : 'false'}
                      data-worst={worst ? 'true' : 'false'}
                      className="ad-tag"
                      style={{
                        background: worst ? 'rgba(239,68,68,0.12)' : sets > 0 ? 'rgba(34,197,94,0.1)' : 'var(--ad-bg)',
                        border: `1px solid ${worst ? 'rgba(239,68,68,0.35)' : sets > 0 ? 'rgba(34,197,94,0.25)' : 'var(--ad-edge)'}`,
                        color: worst ? 'var(--ad-red)' : sets > 0 ? 'var(--ad-green)' : 'var(--ad-text)',
                      }}
                    >
                      {armL(ARMLIFT_WEAK_LINK_SHORT_RU[link])} {sets}
                    </span>
                  );
                })}
              </div>
              {liftAudit.duplicates.length > 0 && (
                <div className="ad-muted" style={{ marginTop: 4 }}>
                  {armL('⚠ Дубли (3+ сессии):')} {liftAudit.duplicates.slice(0, 4).map(armliftExerciseName).join(', ')}
                </div>
              )}
              {liftWorst && (liftAudit.byLink[liftWorst]?.sets ?? 0) === 0 && (
                <button
                  type="button"
                  data-arm="lift-audit-go"
                  onClick={() => setTab('corr')}
                  style={{
                    marginTop: 6,
                    minHeight: 44,
                    padding: '8px 12px',
                    borderRadius: 10,
                    background: 'linear-gradient(135deg,var(--ad-c-blue-strong),var(--ad-c-purple))',
                    border: '1px solid rgba(59,130,246,0.45)',
                    color: 'var(--ad-text)',
                    fontSize: 12,
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  {armL('🎯 Дыра:')} {armL(ARMLIFT_WEAK_LINK_SHORT_RU[liftWorst])}{' '}
                  {armL('— не закрыта планом → Коррекция')}
                </button>
              )}
              {/* Паритет с ТА `data-wl="worst"`: связка закрыта, но слабейшая — разбираем её (не дубль «дыры») */}
              {liftWorst && (liftAudit.byLink[liftWorst]?.sets ?? 0) > 0 && (
                <button
                  type="button"
                  data-arm="lift-worst"
                  onClick={selectWorstLink}
                  style={{
                    marginTop: 6,
                    minHeight: 44,
                    padding: '8px 12px',
                    borderRadius: 10,
                    background: 'rgba(59,130,246,0.14)',
                    border: '1px solid var(--ad-edge)',
                    color: 'var(--ad-c-blue)',
                    fontSize: 12,
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  {armL('🎯 Слабейшая связка:')} {armL(ARMLIFT_WEAK_LINK_SHORT_RU[liftWorst])} (
                  {armSetsCount(liftAudit.byLink[liftWorst].sets)}
                  {armL(') → разобрать')}
                </button>
              )}
            </>
          ) : (
            <span className="ad-muted" data-arm="lift-plan-empty">
              {armL(
                '📋 Аудит плана: план армлифтинга не собран — построй в Арм-конструкторе (дисциплина «Армлифтинг»), и здесь появится покрытие 5 звеньев.',
              )}
            </span>
          )}
        </div>
        <details className="arm-usage">
          <summary className="arm-usage-sum">
            <span className="arm-usage-chev" aria-hidden>
              ▸
            </span>
            <span className="arm-usage-title">{armL('ℹ️ Как пользоваться')}</span>
            <span className="arm-usage-meta">{armL('3 шага до коррекции')}</span>
          </summary>
          <div className="dl-callout arm-usage-body">
            <div>
              <b>{armL('1 Замеры')}</b> {armL('— вбей снаряды ниже ·')} <b>{armL('2 Диагностика')}</b>{' '}
              {armL('— точка срыва, фолы, тесты, причина ·')} <b>{armL('3 Коррекция')}</b>{' '}
              {armL('— упражнения волной в план через мост внизу.')}
            </div>
          </div>
        </details>
        {toast && <AdBanner tone="ok">{toast}</AdBanner>}
      </AdCard>
      <AdCard>
        <div className="ad-sec-t" data-arm="lift-movement-head">
          {armL('🧭 Режим и снаряд')}
        </div>
        <div className="ad-row" data-arm="lift-tabs" aria-label={armL('Режим хаба')}>
          {(
            [
              ['pomost', '📏 Замеры'],
              ['diag', '🔍 Диагностика'],
              ['corr', '🔧 Коррекция'],
            ] as Array<[DiagTab, string]>
          ).map(([id, label]) => (
            <AdChip key={id} active={tab === id} onClick={() => setTab(id)}>
              {armL(label)}
            </AdChip>
          ))}
          <AdBtn
            variant="amber"
            data-arm="lift-apply-top"
            aria-label={armL('Применить замеры в конструктор')}
            onClick={applyToConstructor}
          >
            {armL('→ Применить')}
          </AdBtn>
        </div>
        <div className="ad-muted">
          {armL(
            '📏 Замеры — вход диагностики (%WR, слабейший). 🔍 Диагностика — точка срыва + фолы + тесты + причина. 🔧 Коррекция — упражнения + спец-блок волной.',
          )}
        </div>
      </AdCard>{' '}
      {tab === 'pomost' && (
        <>
          <AdCard>
            <div id="lift-measures" />
            <AdSec
              title={armL('🏋️ Армлифтинг — замеры снарядов')}
              defaultOpen
              summary="RT · Axle · Pinch · CoC · Hub · Excalibur"
            >
              <div className="lift-group">{armL('✊ Основные')}</div>
              <AdGrid cols="auto-sm">
                <LiftNum
                  label={armL('RT кг')}
                  value={state.rtKg}
                  onChange={(v) => set({ rtKg: v })}
                  placeholder="60"
                  aria={armL('RT кг')}
                />
                <LiftNum
                  label={armL('Axle кг')}
                  value={state.axleKg}
                  onChange={(v) => set({ axleKg: v })}
                  placeholder="100"
                  aria={armL('Axle кг')}
                />
                <LiftNum
                  label={armL('Pinch кг')}
                  value={state.pinchKg}
                  onChange={(v) => set({ pinchKg: v })}
                  placeholder={armL('макс кг')}
                  aria={armL('Pinch кг')}
                />
                <LiftNum
                  label={armL('Pinch сек')}
                  value={state.pinchSec}
                  onChange={(v) => set({ pinchSec: v })}
                  placeholder="15"
                  aria={armL('Pinch сек')}
                />
                <LiftNum
                  label={armL('CoC уровень')}
                  value={state.cocLevel}
                  onChange={(v) => set({ cocLevel: v })}
                  placeholder="1.5"
                  aria={armL('CoC уровень')}
                />
                <LiftNum
                  label={armL('Silver сек')}
                  value={state.silverSec}
                  onChange={(v) => set({ silverSec: v })}
                  placeholder={armL('время')}
                  aria={armL('Silver сек')}
                />
                <LiftNum
                  label={armL('Hub кг')}
                  value={state.hubKg}
                  onChange={(v) => set({ hubKg: v })}
                  placeholder="30"
                  aria={armL('Hub кг')}
                />
                <LiftNum
                  label={armL('Excalibur кг')}
                  value={state.excalKg}
                  onChange={(v) => set({ excalKg: v })}
                  placeholder="40"
                  aria={armL('Excalibur кг')}
                />
              </AdGrid>
              <div className="lift-group">{armL('↔️ Асимметрия L/R')}</div>
              <AdGrid cols="auto-sm">
                <LiftNum
                  label={armL('RT левая кг')}
                  value={state.rtL}
                  onChange={(v) => set({ rtL: v })}
                  placeholder="L"
                  aria={armL('RT левая кг')}
                />
                <LiftNum
                  label={armL('RT правая кг')}
                  value={state.rtR}
                  onChange={(v) => set({ rtR: v })}
                  placeholder="R"
                  aria={armL('RT правая кг')}
                />
                <LiftNum
                  label={armL('Hub левая кг')}
                  value={state.hubL}
                  onChange={(v) => set({ hubL: v })}
                  placeholder="L"
                  aria={armL('Hub левая кг')}
                />
                <LiftNum
                  label={armL('Hub правая кг')}
                  value={state.hubR}
                  onChange={(v) => set({ hubR: v })}
                  placeholder="R"
                  aria={armL('Hub правая кг')}
                />
                <LiftNum
                  label={armL('Pinch левая кг')}
                  value={state.pinchL}
                  onChange={(v) => set({ pinchL: v })}
                  placeholder="L"
                  aria={armL('Pinch левая кг')}
                />
                <LiftNum
                  label={armL('Pinch правая кг')}
                  value={state.pinchR}
                  onChange={(v) => set({ pinchR: v })}
                  placeholder="R"
                  aria={armL('Pinch правая кг')}
                />
              </AdGrid>
              <div className="lift-group">{armL('⚖️ Вес тела (едет в конструктор)')}</div>
              <AdGrid cols="auto-sm">
                <LiftNum
                  label={armL('Вес тела кг')}
                  value={state.bwKg}
                  onChange={(v) => set({ bwKg: v })}
                  placeholder="80"
                  aria={armL('Вес тела кг')}
                />
                <LiftNum
                  label={armL('Возраст лет')}
                  value={state.age}
                  onChange={(v) => set({ age: v })}
                  placeholder="30"
                  aria={armL('Возраст лет')}
                />
                <LiftNum
                  label={armL('Общая сила хвата кг (Jamar)')}
                  value={state.gripKg}
                  onChange={(v) => set({ gripKg: v })}
                  placeholder="45"
                  aria={armL('Общая сила хвата кг')}
                />
              </AdGrid>
              <div className="ad-row">
                <AdChip active={state.axleImpl !== 'apollon'} onClick={() => set({ axleImpl: 'saxon' })}>
                  {armL('Saxon (ориентир)')}
                </AdChip>
                <AdChip active={state.axleImpl === 'apollon'} onClick={() => set({ axleImpl: 'apollon' })}>
                  Apollon (WR)
                </AdChip>
                <AdChip active={state.sex !== 'female'} onClick={() => set({ sex: 'male' })}>
                  {armL('М')}
                </AdChip>
                <AdChip active={state.sex === 'female'} onClick={() => set({ sex: 'female' })}>
                  {armL('Ж')}
                </AdChip>
                {['2', '3', '4'].map((g) => (
                  <AdChip key={g} active={state.silverGripper === g} onClick={() => set({ silverGripper: g })}>
                    Silver №{g}
                  </AdChip>
                ))}
              </div>
              <div className="ad-muted">
                {armL(
                  'CoC — ordinal (№1≈140 … №3≈280 фунтов, не калибровка) · Excalibur — факт без % (SAR по весовой) · Saxon — внутренний ориентир (лидерборд) · Apollon WR М237.5/Ж137.9 · Hub WR М44.8/Ж28.51 · IronMind Block WR М51.4/Ж31.55 (отдельный имплемент, не обобщённый Pinch-блок)',
                )}
              </div>
              <div className="ad-muted">
                {armL('Замеры подтягиваются из арм-хаба при первом входе (свой ввод приоритетнее, обратно не пишем)')}
              </div>
            </AdSec>
          </AdCard>

          <AdCard>
            <AdSec
              title={armL('🧲 Новые снаряды 2025–2026')}
              collapsible
              defaultOpen={false}
              summary="Raptor · Crush · Clock · Anvil · Medley"
            >
              <AdGrid cols="auto-sm">
                <LiftNum
                  label={armL('Raptor 1.75 кг')}
                  value={state.raptorKg}
                  onChange={(v) => set({ raptorKg: v })}
                  placeholder={armL('факт')}
                  aria={armL('Raptor кг')}
                />
                <LiftNum
                  label={armL('Country Crush кг')}
                  value={state.crushKg}
                  onChange={(v) => set({ crushKg: v })}
                  placeholder={armL('факт')}
                  aria={armL('Country Crush кг')}
                />
                <LiftNum
                  label={armL('Clock кг')}
                  value={state.clockKg}
                  onChange={(v) => set({ clockKg: v })}
                  placeholder={armL('факт')}
                  aria={armL('Grandfather Clock кг')}
                />
                <LiftNum
                  label={armL('Anvil кг')}
                  value={state.anvilKg}
                  onChange={(v) => set({ anvilKg: v })}
                  placeholder={armL('факт')}
                  aria={armL('Anvil кг')}
                />
                <LiftNum
                  label={armL('Saxon medley кг')}
                  value={state.medleyKg}
                  onChange={(v) => set({ medleyKg: v })}
                  placeholder={armL('факт')}
                  aria={armL('Saxon medley кг')}
                />
              </AdGrid>
              <div className="ad-muted">
                {armL('Факт без %: разрядных таблиц нет, только живые лидерборды Armlifting USA')}
              </div>
            </AdSec>
          </AdCard>

          <AdCard>
            <div id="lift-verdict-sec" />
            <AdSec
              title={armL('📊 Вердикт по снарядам')}
              defaultOpen
              summary={report.filled ? armL(`${report.filled} сн.`) : armL('введи замеры')}
            >
              <div data-arm="lift-verdict">
                <b>{armLEngine(report.verdict)}</b>
              </div>
              <div className="ad-muted" data-arm="lift-norm-source" style={{ fontSize: 11, marginTop: 4 }}>
                {localizeArmliftText(report.normSource)}
              </div>
              {trend.length > 0 && (
                <div className="ad-muted" data-arm="lift-trend" style={{ fontSize: 11, marginTop: 4 }}>
                  {armL('Тренд:')}{' '}
                  {trend
                    .map((t) =>
                      armL(
                        `${armliftImplRu(t.implement)} ${t.deltaKg > 0 ? '+' : ''}${t.deltaKg} кг (${t.deltaPct > 0 ? '+' : ''}${t.deltaPct}%)`,
                      ),
                    )
                    .join(' · ')}
                </div>
              )}
              {gripNorm && (
                <div className="ad-muted" data-arm="lift-grip-norm" style={{ fontSize: 11, marginTop: 4 }}>
                  {armL('Общая сила хвата:')} {state.gripKg} {armL('кг —')} {armL(gripNorm)}{' '}
                  {armL('(Jamar-ориентир, не снаряд)')}
                </div>
              )}
              {!report.filled && (
                <AdBanner tone="info">
                  {armL(
                    'Введи хотя бы один снаряд выше — %WR и слабейший снаряд появятся здесь, дальше иди в Диагностику.',
                  )}
                </AdBanner>
              )}
              <div data-arm="lift-tiles">
                <AdStat value={report.filled ? armL(`${report.filled} сн.`) : '—'} label={armL('Замерено')} />
                <AdStat
                  value={avgShown != null ? `${avgShown}%` : '—'}
                  label={report.avgWrPct != null ? armL('Среднее %WR') : armL('Среднее %')}
                />
                <AdStat value={report.filled ? weakestLabel : '—'} label={armL('Слабейший')} />
                <AdStat
                  value={report.totalKg != null && report.totalKg > 0 ? `${report.totalKg}` : '—'}
                  label={armL('Тотал кг')}
                />
              </div>
              {report.rtAsymPct != null && (
                <div className="ad-muted">
                  {armL('RT-асимметрия L/R:')} {report.rtAsymPct}
                  {armL('% (фон щипка 5–10%; >15% — на осмотр)')}
                </div>
              )}
              {report.hubAsymPct != null && (
                <div className="ad-muted">
                  {armL('Hub-асимметрия L/R:')} {report.hubAsymPct}%
                </div>
              )}
              {report.pinchAsymPct != null && (
                <div className="ad-muted">
                  {armL('Pinch-асимметрия L/R:')} {report.pinchAsymPct}%
                </div>
              )}
              {prescription && (
                <div className="ad-muted" data-arm="lift-recipe">
                  {armL('Рецепт:')} {armLEngine(prescription)}
                </div>
              )}
              {attemptPlan && (
                <div className="ad-muted" data-arm="lift-attempt-plan">
                  {armL('План попыток (')}
                  {armL(attemptPlan.label)}): {attemptPlan.opener} / {attemptPlan.second} / {attemptPlan.third}{' '}
                  {armL('кг —')} {localizeArmliftText(attemptPlan.note)}
                </div>
              )}
              {(() => {
                const target = diagImplementForReportWeakest(report.weakestWr || report.weakest);
                if (!target) return null;
                return (
                  <AdCta>
                    <AdBtn
                      variant="amber"
                      block
                      hero
                      onClick={() => {
                        setD({ implement: target, failurePoint: '', faultIds: [] });
                        setTab('diag');
                      }}
                    >
                      {armL('→ Диагностировать слабейший:')}{' '}
                      {armL(ARMLIFT_DIAG_IMPLEMENT_OPTS.find((o) => o.id === target)?.label || target)}
                    </AdBtn>
                  </AdCta>
                );
              })()}
              {report.rows.length > 0 && (
                <div className="ad-list" data-arm="lift-table">
                  {report.rows.map((r) => (
                    <div key={r.implement} className="ad-row">
                      <span className="lift-row-main">
                        <span className="lift-dot" style={{ background: liftLevelColor(r.level) }} aria-hidden />
                        <span>
                          <b>{armL(r.label)}</b> {armLEngine(r.display)}
                        </span>
                      </span>
                      {r.scorePct != null && (
                        <span className="lift-bar" aria-hidden>
                          <span
                            style={{
                              width: `${Math.max(0, Math.min(100, r.scorePct))}%`,
                              background: liftLevelColor(r.level),
                            }}
                          />
                        </span>
                      )}
                      <span className="ad-muted lift-row-meta">
                        {r.scorePct != null
                          ? `${r.scorePct}% ${r.internal ? armL('(ориентир)') : 'WR'}`
                          : armL('без %')}{' '}
                        ·{' '}
                        {r.level === 'none'
                          ? armL('факт')
                          : r.level === 'elite'
                            ? armL('элита')
                            : r.level === 'comp'
                              ? armL('соревн.')
                              : armL('база')}
                      </span>
                      <span className="ad-muted">{armLEngine(r.note)}</span>
                    </div>
                  ))}
                </div>
              )}
            </AdSec>
          </AdCard>
        </>
      )}
      {tab === 'diag' && (
        <>
          <AdCard>
            <AdSec title={armL('🔍 Диагностика движений')} defaultOpen summary={armL('снаряд → срыв → фолы → тесты')}>
              <div className="lift-group">{armL('Снаряд')}</div>
              <div className="ad-row" aria-label={armL('Диагностика: снаряд')}>
                {ARMLIFT_DIAG_IMPLEMENT_OPTS.map((o) => (
                  <AdChip
                    key={o.id}
                    active={diag.implement === o.id}
                    onClick={() => setD({ implement: o.id, failurePoint: '', faultIds: [] })}
                  >
                    {armL(o.label)}
                  </AdChip>
                ))}
              </div>
              <div className="lift-group">{armL('Где срыв')}</div>
              <div className="ad-row" aria-label={armL('Диагностика: точка срыва')}>
                {diagFailures.map((fp) => (
                  <AdChip
                    key={fp.id}
                    active={diag.failurePoint === fp.id}
                    onClick={() => setD({ failurePoint: fp.id })}
                  >
                    {armL(fp.label)}
                  </AdChip>
                ))}
              </div>
              {diag.failurePoint && (
                <div className="ad-muted">{armL(diagFailures.find((x) => x.id === diag.failurePoint)?.hint || '')}</div>
              )}
              <div className="lift-group">{armL('Движение (где рвётся)')}</div>
              <div className="ad-row" data-arm="lift-chain" aria-label={armL('Диагностика: цепочка движения')}>
                {moveChain.map((ph, idx) => {
                  const failed = diag.failurePoint === ph.id;
                  const phaseFaults = diagFaults.filter((fl) => ph.faultIds.includes(fl.id));
                  const marked = phaseFaults.filter((fl) => diag.faultIds.includes(fl.id));
                  return (
                    <span
                      key={ph.id}
                      className="ad-tag"
                      title={`${armL(ph.good)}${
                        phaseFaults.length
                          ? ` · ${armL('Фолы:')} ${phaseFaults.map((fl) => armL(fl.label)).join(', ')}`
                          : ''
                      }`}
                    >
                      {idx + 1}. {armL(ph.label)}
                      {failed ? ' ✗' : ''}
                      {marked.length ? ` (${marked.length})` : ''}
                    </span>
                  );
                })}
              </div>
              <div className="lift-group">{armL('Лента попытки (по времени)')}</div>
              <div className="ad-row" data-arm="lift-timeline" aria-label={armL('Диагностика: лента попытки')}>
                {timeline.map((ph) => {
                  const failed = diag.failurePoint === ph.id;
                  if (!ph.isFailurePhase) {
                    return (
                      <span key={ph.id} className="ad-tag" title={armL(ph.good)}>
                        {ph.order}. {armL(ph.label)}
                      </span>
                    );
                  }
                  return (
                    <AdChip key={ph.id} active={failed} onClick={() => setD({ failurePoint: ph.id })}>
                      {ph.order}. {armL(ph.label)}
                      {failed ? ' ✗' : ''}
                    </AdChip>
                  );
                })}
              </div>
              {failPhase && (
                <div className="ad-muted">
                  {armL('Фаза срыва «')}
                  {armL(failPhase.label)}
                  {armL('»: норма —')} {armL(failPhase.good)}
                  {armL('. Чинят звенья:')}{' '}
                  {failPhase.weakLinks.map((w) => armL(ARMLIFT_WEAK_LINK_SHORT_RU[w] || w)).join(', ')}.
                </div>
              )}
              {diag.failurePoint && (
                <div className="ad-muted">
                  {(() => {
                    const ph = moveChain.find((x) => x.id === diag.failurePoint);
                    if (!ph) return null;
                    return (
                      <>
                        {armL('Фаза «')}
                        {armL(ph.label)}
                        {armL('»: норма —')} {armL(ph.good)}
                        {armL('. Фолы фазы:')}{' '}
                        {ph.faultIds.length
                          ? ph.faultIds
                              .map((fid) => armL(diagFaults.find((fl) => fl.id === fid)?.label || fid))
                              .join(', ')
                          : armL('чистая сила, без фолов')}
                        .
                      </>
                    );
                  })()}
                </div>
              )}
              <div className="lift-group">{armL('Фолы техники (честно — с фолами замер тренировочный)')}</div>
              <div className="ad-row" aria-label={armL('Диагностика: фолы')}>
                {diagFaults.map((fl) => (
                  <AdChip
                    key={fl.id}
                    active={diag.faultIds.includes(fl.id)}
                    onClick={() => toggleFault(fl.id)}
                    aria-label={armL(`Фол: ${armL(fl.label)}`)}
                  >
                    {diag.faultIds.includes(fl.id) ? '✓ ' : ''}
                    {armL(fl.label)}
                  </AdChip>
                ))}
              </div>
              {diag.faultIds.length > 0 && (
                <div className="ad-muted">
                  {armL('Кью:')}{' '}
                  {diagFaults
                    .filter((x) => diag.faultIds.includes(x.id))
                    .map((x) => armL(x.cue))
                    .join(' · ')}
                </div>
              )}
              <div className="lift-group">
                {armL('Тест-батарея (холды) · релевантны:')} {relevantTestsFor(diag.implement).join(' + ')}
              </div>
              <div className="ad-muted">
                {armL('Протокол:')}{' '}
                {relevantTestsFor(diag.implement)
                  .map((t) => `${t} — ${armL(testProtocolFor(t))}`)
                  .join(' · ')}
              </div>
              <AdGrid cols="auto-sm">
                <LiftNum
                  label={armL('Pinch-hold сек')}
                  value={diag.pinchHoldSec}
                  onChange={(v) => setD({ pinchHoldSec: v })}
                  placeholder="20"
                  aria={armL('Pinch-hold сек')}
                />
                <LiftNum
                  label={armL('Farmer-hold сек')}
                  value={diag.farmerHoldSec}
                  onChange={(v) => setD({ farmerHoldSec: v })}
                  placeholder="30"
                  aria={armL('Farmer-hold сек')}
                />
                <LiftNum
                  label={armL('Сгибатели холд сек')}
                  value={diag.flexHoldSec}
                  onChange={(v) => setD({ flexHoldSec: v })}
                  placeholder={armL('кулак')}
                  aria={armL('Сгибатели холд сек')}
                />
                <LiftNum
                  label={armL('Разгибатели холд сек')}
                  value={diag.extHoldSec}
                  onChange={(v) => setD({ extHoldSec: v })}
                  placeholder={armL('раскрытие')}
                  aria={armL('Разгибатели холд сек')}
                />
              </AdGrid>
              <div className="ad-row" data-arm="lift-levels" aria-label={armL('Диагностика: уровни тестов')}>
                {levels.pinch && <span className="ad-tag">Pinch: {armL(ARMLIFT_LEVEL_RU[levels.pinch])}</span>}
                {levels.farmer && <span className="ad-tag">Farmer: {armL(ARMLIFT_LEVEL_RU[levels.farmer])}</span>}
                {levels.coc && <span className="ad-tag">CoC: {armL(ARMLIFT_LEVEL_RU[levels.coc])}</span>}
                {levels.silver && <span className="ad-tag">Silver: {armL(ARMLIFT_LEVEL_RU[levels.silver])}</span>}
                {levels.overall && (
                  <span className="ad-tag">
                    {armL('Итог (по слабейшему):')} {armL(ARMLIFT_LEVEL_RU[levels.overall])}
                  </span>
                )}
                {extRatio != null && (
                  <span className="ad-tag">
                    {armL('Сгиб/разгиб')} {extRatio}
                    {extRatio > 1.5 ? ` ${armL('— дисбаланс')}` : ''}
                  </span>
                )}
              </div>
              <div className="ad-row">
                <AdChip active={diag.wristExtWeak} onClick={() => setD({ wristExtWeak: !diag.wristExtWeak })}>
                  {armL('Слабая экстензия запястья')}
                </AdChip>
                {asymForDiag != null && (
                  <span className="ad-tag">
                    {armL('Асимметрия из замеров:')} {asymForDiag}%
                  </span>
                )}
              </div>
              <div className="lift-group">{armL('Рука + второй холд (по желанию)')}</div>
              <AdGrid cols="auto-sm">
                <LiftNum
                  label={armL('Размах кисти см')}
                  value={diag.handSpanCm}
                  onChange={(v) => setD({ handSpanCm: v })}
                  placeholder="21"
                  aria={armL('Размах кисти см')}
                />
                <LiftNum
                  label={armL('Ладонь см')}
                  value={diag.handPalmCm}
                  onChange={(v) => setD({ handPalmCm: v })}
                  placeholder="19"
                  aria={armL('Ладонь см')}
                />
                <LiftNum
                  label={armL('Большой см')}
                  value={diag.handThumbCm}
                  onChange={(v) => setD({ handThumbCm: v })}
                  placeholder="12"
                  aria={armL('Большой палец см')}
                />
                <LiftNum
                  label={armL('Холд 70% сек')}
                  value={relevantTestsFor(diag.implement).includes('Pinch-hold') ? diag.pinchSubSec : diag.farmerSubSec}
                  onChange={(v) =>
                    setD(
                      relevantTestsFor(diag.implement).includes('Pinch-hold')
                        ? { pinchSubSec: v }
                        : { farmerSubSec: v },
                    )
                  }
                  placeholder="60"
                  aria={armL('Холд 70 процентов сек')}
                />
                {/* 26.10.2026: у медли релевантны ОБА холда (Pinch + Farmer), но поля было
                одно — farmer-холд некуда ввести, а кривая его не видела. Добавлено второе. */}
                {relevantTestsFor(diag.implement).includes('Pinch-hold') &&
                  relevantTestsFor(diag.implement).includes('Farmer-hold') && (
                    <LiftNum
                      label={armL('Farmer-холд 70% сек')}
                      value={diag.farmerSubSec}
                      onChange={(v) => setD({ farmerSubSec: v })}
                      placeholder="60"
                      aria={armL('Farmer холд 70 процентов сек')}
                    />
                  )}
              </AdGrid>
              <div className="ad-muted" data-arm="lift-hand">
                {hand.notes.length ? hand.notes.map((n) => armL(n)).join(' · ') : armL(hand.handNote)}
              </div>
              {holdCurve && (
                <div className="ad-muted" data-arm="lift-hold-curve">
                  {armL('Кривая:')} {armLEngine(holdCurve.note)}
                </div>
              )}
              {retests.prev && retests.list.length > 0 && (
                <div className="ad-muted" data-arm="lift-retest">
                  {armL('Прошлый замер')} {retests.prev.date}: {retests.list.map((r) => r.text).join(' · ')}
                </div>
              )}
              {retests.reliabilityWarnings && retests.reliabilityWarnings.length > 0 && (
                <div className="ad-muted" data-arm="lift-retest-reliability" style={{ color: 'var(--ad-amber)' }}>
                  ⚠ {retests.reliabilityWarnings.join(' · ')}
                </div>
              )}
              {completeness.missing.includes('мобильность') && (
                <div className="ad-muted" data-arm="lift-mob-hint">
                  {armL('Для честного вердикта — вбей градусы разгибания/сгибания и проверь мизинец большим')}
                </div>
              )}
              {retests.due && (
                <div className="ad-muted" data-arm="lift-retest-due">
                  {retests.due}
                </div>
              )}
              {(() => {
                const delta = historyDeltaFor(diagHistory, diag.implement);
                const trend = completenessTrend(diagHistory, diag.implement);
                return (
                  <>
                    {delta ? (
                      <div className="ad-muted" data-arm="lift-history-delta">
                        {armL('Динамика:')} {localizeArmliftText(delta)}
                      </div>
                    ) : null}
                    {trend.length >= 2 ? (
                      <div className="ad-muted" data-arm="lift-completeness-trend">
                        {armL('Полнота:')} {trend.slice(-5).join(' → ')}%
                      </div>
                    ) : null}
                  </>
                );
              })()}
              {diagHistoryCleared && diagHistory.length === 0 && (
                <div data-arm="lift-history-cleared">
                  <AdEmpty
                    icon="🧹"
                    title={armL('История очищена')}
                    sub={armL(
                      'Сохранённые диагнозы удалены — очистка зафиксирована, новые замеры начнут историю заново.',
                    )}
                  />
                </div>
              )}
              {diagHistory.length > 0 && (
                <div className="ad-list" data-arm="lift-history" aria-label={armL('Диагностика: история диагнозов')}>
                  {diagHistory
                    .slice(-5)
                    .reverse()
                    .map((s, idx) => (
                      <div key={`${s.date}-${s.implement}-${idx}`} className="ad-row">
                        <span>
                          {s.date} · {armliftImplRu(s.implement)}
                        </span>
                        <span className="ad-muted">
                          {armL(
                            ARMLIFT_WEAK_LINK_SHORT_RU[s.weakLink as keyof typeof ARMLIFT_WEAK_LINK_SHORT_RU] ||
                              s.weakLink,
                          )}{' '}
                          / {armL(ARMLIFT_CAUSE_RU[s.cause] || s.cause)}
                        </span>
                      </div>
                    ))}
                  <AdBtn
                    variant="ghost"
                    onClick={() => {
                      clearDiagHistory();
                      setHistTick((x) => x + 1);
                    }}
                  >
                    {armL('✕ Очистить историю')}
                  </AdBtn>
                </div>
              )}
              <div className="lift-group">{armL('Мобильность (градусы, норма разгиб 70 / сгиб 75)')}</div>
              <AdGrid cols="auto-sm">
                <LiftNum
                  label={armL('Разгибание запястья °')}
                  value={diag.wristExtDeg}
                  onChange={(v) => setD({ wristExtDeg: v })}
                  placeholder="70"
                  aria={armL('Разгибание запястья градусы')}
                />
                <LiftNum
                  label={armL('Сгибание запястья °')}
                  value={diag.wristFlexDeg}
                  onChange={(v) => setD({ wristFlexDeg: v })}
                  placeholder="75"
                  aria={armL('Сгибание запястья градусы')}
                />
              </AdGrid>
              <div className="ad-row" aria-label={armL('Диагностика: мобильность')}>
                <AdChip active={diag.thumbOppOk} onClick={() => setD({ thumbOppOk: !diag.thumbOppOk })}>
                  {diag.thumbOppOk ? armL('✓ Большой достаёт до мизинца') : armL('Большой до мизинца: проверить')}
                </AdChip>
                <AdChip active={diag.hipHingePoor} onClick={() => setD({ hipHingePoor: !diag.hipHingePoor })}>
                  {armL('Hip hinge слабый')}
                </AdChip>
                {mobility.fails.length > 0 && (
                  <span className="ad-tag">
                    {armL('ROM-провал:')}{' '}
                    {mobility.fails.map((f: string) => armL(ARMLIFT_MOBILITY_FAIL_RU[f] || f)).join(', ')}{' '}
                    {armL('· ретест через 2 нед')}
                  </span>
                )}
              </div>
              <div className="ad-row">
                <AdChip
                  active={diag.pain}
                  tone={diag.pain ? 'red' : undefined}
                  onClick={() => setD({ pain: !diag.pain })}
                >
                  {diag.pain ? armL('🔴 Боль есть — стоп') : armL('Боли нет')}
                </AdChip>
                <AdChip
                  active={diag.elbowPain}
                  tone={diag.elbowPain ? 'red' : undefined}
                  onClick={() => setD({ elbowPain: !diag.elbowPain })}
                >
                  {diag.elbowPain ? armL('🔴 Локоть/запястье болит') : armL('Локоть в норме')}
                </AdChip>
                <AdChip
                  active={diag.skinTear}
                  tone={diag.skinTear ? 'red' : undefined}
                  onClick={() => setD({ skinTear: !diag.skinTear })}
                >
                  {diag.skinTear ? armL('🔴 Сорвана кожа — щипок стоп') : armL('Кожа цела')}
                </AdChip>
                <AdChip
                  active={diag.thumbWebPain}
                  tone={diag.thumbWebPain ? 'red' : undefined}
                  onClick={() => setD({ thumbWebPain: !diag.thumbWebPain })}
                >
                  {diag.thumbWebPain ? armL('🔴 Перепонка болит') : armL('Перепонка в норме')}
                </AdChip>
                {logStats.sessions28d != null && (
                  <span className="ad-tag">
                    {armL('Журнал:')} {logStats.sessions28d} {armL('хват-сессий/28д')}
                  </span>
                )}
                {acwr && (
                  <span className="ad-tag">
                    ACWR {acwr.ratio} ({armL(ARMLIFT_ACWR_ZONE_RU[acwr.zone] || acwr.zone)})
                  </span>
                )}
              </div>
              <div className="lift-group">{armL('Карта боли (где — что разгрузить)')}</div>
              <div className="ad-row" aria-label={armL('Диагностика: карта боли')}>
                {ARMLIFT_PAIN_ZONES.map((z) => (
                  <AdChip
                    key={z.id}
                    active={diag.painZones.includes(z.id)}
                    tone={diag.painZones.includes(z.id) ? 'red' : undefined}
                    onClick={() => togglePainZone(z.id)}
                  >
                    {armL(z.label)}
                  </AdChip>
                ))}
              </div>
              <div className="ad-row" aria-label={armL('Диагностика: красные флаги')}>
                <AdChip
                  active={diag.condNumb}
                  tone={diag.condNumb ? 'red' : undefined}
                  onClick={() => setD({ condNumb: !diag.condNumb })}
                >
                  {armL('Онемение')}
                </AdChip>
                <AdChip
                  active={diag.condSwell}
                  tone={diag.condSwell ? 'red' : undefined}
                  onClick={() => setD({ condSwell: !diag.condSwell })}
                >
                  {armL('Отёк')}
                </AdChip>
                <AdChip
                  active={diag.condNight}
                  tone={diag.condNight ? 'red' : undefined}
                  onClick={() => setD({ condNight: !diag.condNight })}
                >
                  {armL('Ночная боль')}
                </AdChip>
              </div>
              {(diag.painZones.length > 0 || diag.condNumb || diag.condSwell || diag.condNight) && (
                <div className="ad-muted" data-arm="lift-pain-map">
                  {painMap.unload.length
                    ? painMap.unload.map((u) => armL(u)).join(' · ')
                    : armL(
                        `Стоп: ${[
                          diag.condNumb ? armL('онемение') : '',
                          diag.condSwell ? armL('отёк') : '',
                          diag.condNight ? armL('ночная боль') : '',
                        ]
                          .filter(Boolean)
                          .join(' + ')} — к врачу, хват не грузить`,
                      )}
                </div>
              )}
              <div className="lift-group">{armL('Видео-разбор — углы и положение снаряда')}</div>
              <div style={{ marginBottom: 8 }}>
                <VideoHubLinkCard
                  sport="armlift"
                  title={armL('📹 Видео-разбор: армлифтинг → Видео-хаб PRO')}
                  subtitle={armL('Угол запястья, перекос снаряда, скорость и траектория — в едином видео-хабе')}
                  returnTab="arm_lifting_diagnostics"
                  returnLabel={armL('Армлифтинг-диагностику')}
                  onSyncResult={(r) => {
                    const patch: Partial<typeof diag> = {};
                    if (r.wristDeg != null) patch.videoWristDeg = String(r.wristDeg);
                    if (r.notParallel != null) patch.videoParallelBad = r.notParallel;
                    if (Object.keys(patch).length > 0) setD(patch);
                  }}
                />
              </div>
              <AdGrid cols="auto-sm">
                <LiftNum
                  label={armL('Угол запястья °')}
                  value={diag.videoWristDeg}
                  onChange={(v) => setD({ videoWristDeg: v })}
                  placeholder="180"
                  aria={armL('Угол запястья видео градусы')}
                />
              </AdGrid>
              <div className="ad-row" aria-label={armL('Диагностика: видео')}>
                <AdChip
                  active={diag.videoParallelBad}
                  onClick={() => setD({ videoParallelBad: !diag.videoParallelBad })}
                >
                  {armL('Снаряд не параллелен')}
                </AdChip>
              </div>
              {videoFlags && (
                <div className="ad-muted" data-arm="lift-video-flags">
                  🎥 {armLEngine(videoFlags.note)}
                </div>
              )}
              <div className="lift-group">{armL('Условия замера (режут ложные слабости)')}</div>
              <div className="ad-row" aria-label={armL('Диагностика: условия')}>
                {(['v1', 'v2', 'v3'] as const).map((v) => (
                  <AdChip key={v} active={diag.condRtVersion === v} onClick={() => setD({ condRtVersion: v })}>
                    RT {v.toUpperCase()}
                  </AdChip>
                ))}
                <AdChip active={diag.condRtVersion === 'unknown'} onClick={() => setD({ condRtVersion: 'unknown' })}>
                  {armL('RT версия: не знаю')}
                </AdChip>
                <AdChip active={diag.condUncalib} onClick={() => setD({ condUncalib: !diag.condUncalib })}>
                  {armL('Диски не калиброваны')}
                </AdChip>
                <AdChip active={diag.condLiquid} onClick={() => setD({ condLiquid: !diag.condLiquid })}>
                  {armL('Жидкий мел')}
                </AdChip>
                <AdChip active={diag.condCold} onClick={() => setD({ condCold: !diag.condCold })}>
                  {armL('Холодно в зале')}
                </AdChip>
              </div>
              <AdGrid cols="auto-sm">
                <LiftNum
                  label={armL('Диаметр грифа мм')}
                  value={diag.condDiameterMm}
                  onChange={(v) => setD({ condDiameterMm: v })}
                  placeholder="60.3"
                  aria={armL('Диаметр грифа мм')}
                />
                <LiftNum
                  label={armL('Поправка дисков кг')}
                  value={diag.condPlateCorrectionKg}
                  onChange={(v) => setD({ condPlateCorrectionKg: v })}
                  placeholder="0"
                  aria={armL('Поправка дисков кг')}
                />
              </AdGrid>
              <div className="ad-muted" data-arm="lift-conditions">
                {conditions.trainingOnly
                  ? armL(`Замер тренировочный: ${conditions.notes.map((n) => armL(n)).join(' · ')}`)
                  : armL(conditions.conditionsNote)}
              </div>
              {/* Аудит 2026-10: чек-лист правил IronMind наконец получил ввод — раньше
              движок assessLiftRules существовал, но «замер по правилам» нельзя было
              ни отметить, ни отправить (шапка хаба это обещала). */}
              <div className="lift-group">{armL('Замер по правилам (IronMind/AUSA)')}</div>
              <div className="ad-row" aria-label={armL('Диагностика: правила замера')}>
                {RULES_CHECK_ITEMS.map((label, i) => (
                  <AdChip
                    key={label}
                    active={diag.rulesChecks[i] === true}
                    onClick={() => {
                      const next = RULES_CHECK_ITEMS.map((_, j) =>
                        j === i ? !(diag.rulesChecks[j] === true) : diag.rulesChecks[j],
                      );
                      setD({ rulesChecks: next });
                    }}
                  >
                    {diag.rulesChecks[i] === true ? '✓ ' : ''}
                    {armL(label)}
                  </AdChip>
                ))}
              </div>
              <div className="ad-muted" data-arm="lift-rules">
                {armL(rulesCheck.note)}
              </div>
              {lmsForWeakest && (
                <div className="ad-muted" data-arm="lift-lms">
                  LMS ({armL(lmsForWeakest.label)}): {lmsForWeakest.steps.join(' → ')}{' '}
                  {armL(
                    '— эвристика приложения (шаг 2.5/5 кг, только вверх). Общие правила LMS: 60 с после вызова, попыток без лимита, промах = дальнейших попыток нет. Формат зависит от события: Super Series — промах = закончил, ниже нельзя; Worlds medley — можно вернуться к предыдущему пину.',
                  )}
                </div>
              )}
              <div data-arm="lift-completeness" aria-label={armL('Диагностика: полнота')}>
                {armL('Полнота диагностики:')} {completeness.pct}%
                {completeness.missing.length > 0
                  ? ` ${armL(`— довбей: ${completeness.missing.map((m) => armL(m)).join(', ')}`)}`
                  : ` ${armL('— вердикт честный')}`}
              </div>
              <div data-arm="lift-diag-result">
                <b>{armL(diagnosis.title)}</b> · {armL(ARMLIFT_CAUSE_RU[cause.cause] || cause.cause)} (
                {Math.round(cause.confidence * 100)}%)
              </div>
              <div className="ad-muted">
                {armL('Факты:')} {cause.evidence.map(localizeArmliftText).join(' · ')}
              </div>
              <div className="ad-muted">
                {armL('Чинить:')} {armL(cause.fix)} · {diagnosis.cues.map(localizeArmliftText).join(' · ')}
              </div>
              <div className="ad-muted">{armL(diagnosis.ruleNote)}</div>
              {correctionsOrdered.length > 0 && (
                <div
                  data-arm="lift-diag-top3"
                  style={{
                    marginTop: 8,
                    padding: '8px 10px',
                    borderRadius: 10,
                    background: 'var(--ad-bg)',
                    border: '1px solid rgba(59,130,246,0.3)',
                  }}
                >
                  <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--ad-c-blue-light)', marginBottom: 2 }}>
                    {armL('🏋️ Методы с выбором упражнения')}{' '}
                    {armliftPrefCorr ? armL('· ⭐ выбрано') : armL('· нажми — пойдёт первым в план')}
                  </div>
                  {correctionsOrdered.map((c) => {
                    const sel = armliftPrefCorr === c.id;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        data-arm="lift-diag-pick"
                        data-selected={sel ? 'true' : 'false'}
                        aria-pressed={sel}
                        aria-label={`${sel ? armL('Выбрано') : armL('Выбрать')}: ${armliftCorrectionTitle(c)}`}
                        onClick={() => setArmliftPrefCorr(c.id)}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                          width: '100%',
                          minHeight: 44,
                          marginTop: 4,
                          padding: '6px 8px',
                          borderRadius: 10,
                          cursor: 'pointer',
                          textAlign: 'left',
                          color: 'var(--ad-text)',
                          background: sel
                            ? 'linear-gradient(135deg, rgba(59,130,246,0.18), rgba(168,85,247,0.08))'
                            : 'transparent',
                          border: sel ? '2px solid rgba(59,130,246,0.7)' : '1px solid var(--ad-edge)',
                        }}
                      >
                        <span
                          aria-hidden
                          style={{
                            minWidth: 32,
                            minHeight: 32,
                            borderRadius: 8,
                            border: '1px solid rgba(59,130,246,0.45)',
                            background: sel ? 'rgba(59,130,246,0.22)' : 'transparent',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: 14,
                            flexShrink: 0,
                          }}
                        >
                          {sel ? '⭐' : '☆'}
                        </span>
                        <b style={{ flex: 1, minWidth: 0, fontSize: 12 }}>{armliftCorrectionTitle(c)}</b>
                        <span
                          style={{
                            fontSize: 11,
                            color: 'var(--ad-c-blue-light)',
                            fontWeight: 800,
                            flexShrink: 0,
                          }}
                        >
                          {armL(c.protocol)}
                        </span>
                        <span
                          style={{
                            fontSize: 11,
                            fontWeight: 800,
                            color: sel ? 'var(--ad-c-blue-light)' : 'var(--ad-text)',
                            flexShrink: 0,
                          }}
                        >
                          {sel ? '✓' : armL('Выбрать')}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
              <AdCta>
                <AdBtn variant="amber" block hero onClick={() => setTab('corr')}>
                  {armL('→ К коррекции (')}
                  {correctionsOrdered[0] ? armliftCorrectionTitle(correctionsOrdered[0]) : ''})
                </AdBtn>
              </AdCta>
            </AdSec>
          </AdCard>
        </>
      )}
      {tab === 'corr' && (
        <>
          <AdCard>
            <AdSec
              title={armL('🔧 Коррекция')}
              defaultOpen
              summary={armL('выбор снаряда → причина → методы с выбором упражнения')}
            >
              <div data-arm="lift-corr-result">
                <b>{armL(diagnosis.title)}</b> {armL('· причина')} {armL(ARMLIFT_CAUSE_RU[cause.cause] || cause.cause)}{' '}
                ({Math.round(cause.confidence * 100)}%)
              </div>
              <div className="ad-muted">
                {armL('Чинить:')} {armL(cause.fix)}
              </div>
              <div className="ad-muted" data-arm="lift-corr-why">
                {armL('Почему:')} {cause.evidence.map(localizeArmliftText).join(' · ')}
              </div>
              <div className="ad-list" data-arm="lift-corr-top">
                {correctionsOrdered.map((c, idx) => {
                  const sel = armliftPrefCorr === c.id;
                  return (
                    <div
                      key={c.id}
                      className="ad-row"
                      data-arm="lift-corr-row"
                      data-selected={sel ? 'true' : 'false'}
                      style={{
                        alignItems: 'center',
                        borderRadius: 10,
                        padding: '6px 8px',
                        background: sel
                          ? 'linear-gradient(135deg, rgba(59,130,246,0.18), rgba(168,85,247,0.08))'
                          : 'transparent',
                        border: sel ? '2px solid rgba(59,130,246,0.7)' : '1px solid transparent',
                      }}
                    >
                      <button
                        type="button"
                        data-arm="lift-corr-star"
                        data-active={sel ? 'true' : 'false'}
                        aria-pressed={sel}
                        aria-label={`${sel ? armL('Выбрано') : armL('Выбрать')}: ${armliftCorrectionTitle(c)}`}
                        onClick={() => setArmliftPrefCorr(c.id)}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                          flex: 1,
                          minWidth: 0,
                          minHeight: 44,
                          padding: 0,
                          cursor: 'pointer',
                          border: 'none',
                          background: 'transparent',
                          color: 'var(--ad-text)',
                          textAlign: 'left',
                        }}
                      >
                        <span
                          aria-hidden
                          style={{
                            minWidth: 36,
                            minHeight: 36,
                            borderRadius: 9,
                            border: '1px solid rgba(59,130,246,0.45)',
                            background: sel ? 'rgba(59,130,246,0.22)' : 'transparent',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: 15,
                            flexShrink: 0,
                          }}
                        >
                          {sel ? '⭐' : '☆'}
                        </span>
                        <b style={{ flex: 1, minWidth: 0 }}>
                          {idx + 1}. {armliftCorrectionTitle(c)}
                        </b>{' '}
                        — {armL(c.protocol)}
                        <span
                          style={{
                            fontSize: 11,
                            fontWeight: 800,
                            color: sel ? 'var(--ad-c-blue-light)' : 'var(--ad-text)',
                            flexShrink: 0,
                          }}
                        >
                          {sel ? armL('✓ Выбрано') : armL('Выбрать')}
                        </span>
                      </button>
                      <span className="ad-muted">
                        {c.sets}×
                        {c.holdSeconds != null
                          ? armL(`${c.holdSeconds}с холд`)
                          : armL(`${c.reps[0]}–${c.reps[1]} повт`)}{' '}
                        {armL('· отдых')} {c.restSec}
                        {armL('с ·')} {armL(c.freq)} · {armliftCorrectionSource(c.source)} {armL('· день')}{' '}
                        {armL(ARMLIFT_DAY_TAG_RU[c.dayTag] || c.dayTag)} {armL('· чинит:')}{' '}
                        {c.fixesPhase
                          .map((fid) =>
                            armL(diagFailures.find((fp) => fp.id === fid)?.label || ARMLIFT_FAILURE_RU[fid] || fid),
                          )
                          .join(', ')}
                      </span>
                      {c.cues && c.cues.length > 0 && (
                        <span className="ad-muted" data-arm="lift-corr-cues">
                          {armL('Кью:')} {c.cues.map((q) => armL(q)).join(' · ')}
                        </span>
                      )}
                      {c.progression && (
                        <span className="ad-muted">
                          {armL('📈 Прогрессия:')} {armL(c.progression)}
                        </span>
                      )}
                      {/* Источник и разминка — поля движка (source обязателен, warmup опционален), как в ТА-карточке */}
                      <span className="ad-muted" data-arm="lift-corr-source">
                        {armL('🏷 Источник:')} {armliftCorrectionSource(c.source)}
                      </span>
                      {c.warmup && (
                        <span className="ad-muted" data-arm="lift-corr-warmup">
                          {armL('🔥 Разминка:')} {armL(c.warmup)}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
              {spareCorrection && (
                <div className="ad-muted" data-arm="lift-corr-spare">
                  {armL('🔁 Запасная:')} {armliftCorrectionTitle(spareCorrection)} — {armL(spareCorrection.protocol)}{' '}
                  {armL('(та же группа, замена без смены дозы)')}
                </div>
              )}
              {corrections.some((c) => c.warmup) && (
                <div className="ad-muted" data-arm="lift-corr-warmup">
                  {armL('Разминка:')}{' '}
                  {corrections
                    .filter((c) => c.warmup)
                    .map((c) => armL(c.warmup || ''))
                    .join(' · ')}
                </div>
              )}
              <div className="ad-muted" data-arm="lift-corr-order">
                {armLEngine(sessionOrderNote(correctionsOrdered))}
              </div>
              <div className="lift-group">{armL('Спец-блок волной')}</div>
              <div className="ad-row" aria-label={armL('Длина спец-блока')}>
                <AdChip active={diag.specWeeks !== 6} onClick={() => setD({ specWeeks: 4 })}>
                  {armL('4 нед')}
                </AdChip>
                <AdChip active={diag.specWeeks === 6} onClick={() => setD({ specWeeks: 6 })}>
                  {armL('6 нед')}
                </AdChip>
              </div>
              <div className="ad-list" data-arm="lift-corr-spec">
                {specBlock.map((w) => (
                  <div key={w.week} className="ad-row">
                    <span>
                      <b>
                        {armL('Нед')} {w.week}
                      </b>{' '}
                      — {armliftSpecFocusLocalized(w.focus, correctionsOrdered)}
                    </span>
                    <span className="ad-muted">{armLEngine(w.volume)}</span>
                    {w.detail && (
                      <span className="ad-muted" data-arm="lift-corr-wave">
                        {armLEngine(w.detail)}
                      </span>
                    )}
                  </div>
                ))}
              </div>
              <div className="ad-muted">
                {armL(
                  'Мост внизу несёт диагноз + топ-3 + спец-блок в Арм-конструктор (старые поля %WR целы). Боль = стоп, в план не едет нагрузка.',
                )}
              </div>
              <AdCta>
                <AdBtn variant="dark" block hero onClick={() => setTab('pomost')}>
                  {armL('→ Назад к замерам (мост внизу)')}
                </AdBtn>
              </AdCta>
            </AdSec>
          </AdCard>
        </>
      )}
      <AdCard>
        <div id="lift-bridge" />
        <AdSec
          title={armL('📦 Что уедет в конструктор')}
          collapsible
          defaultOpen={false}
          summary={report.filled ? armL('армлифтинг') : armL('пока пусто')}
        >
          <div className="ad-muted">
            {armL(
              'Мост в конструктор: заявка «слабые точки» + дисциплина «Армлифтинг» → конструктор встанет в дисциплину «Армлифтинг». В передаваемых данных: слабейший снаряд, рецепт, last-man-standing',
            )}
            {lmsForWeakest ? ` (${lmsForWeakest.steps.join(' → ')})` : ''}
            {armL(', вердикт правил замера')} {rulesCheck.official ? armL('(зачётный)') : armL('(не зачётный)')}{' '}
            {armL('и весовая категория. Упражнения коррекции (')}
            {correctionsOrdered.map((c) => armliftCorrectionTitle(c)).join(', ') || '—'}
            {armL(') встанут в недели плана при сборке в дисциплине «Армлифтинг».')}
            {/* Аудит 2026-10 было→стало: этот текст обещал класс/рецепт/LMS, которые фактически не отправлялись — «показано ≠ применяется». Теперь все читаются из заполненных полей. Сами классы хабу не показываем (соревновательная часть удалена осознанно). */}
          </div>
          {correctionsOrdered.length > 0 && (
            <div
              data-arm="lift-bridge-preview"
              style={{
                marginTop: 6,
                padding: '10px 12px',
                borderRadius: 10,
                background: 'rgba(34,197,94,0.06)',
                border: '1px solid rgba(34,197,94,0.18)',
              }}
            >
              <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--ad-green)' }}>
                {armL('📋 Что встанет в план (')}
                {Math.min(3, correctionsOrdered.length)} {armL('упр. ·')} {specBlock.length || 1} {armL('нед)')}
              </div>
              {correctionsOrdered.slice(0, 3).map((c, i) => (
                <div key={c.id} style={{ fontSize: 11, color: 'var(--ad-text)', marginTop: 3 }}>
                  {i + 1}. {armliftCorrectionTitle(c)} — {c.sets}×
                  {c.holdSeconds != null ? armL(`${c.holdSeconds}с холд`) : armL(`${c.reps[0]}–${c.reps[1]} повт`)}{' '}
                  {armL('· отдых')} {c.restSec}
                  {armL('с ·')} {armL(c.freq)}
                  {armliftExerciseRu(c.exId)}
                  {armliftPrefCorr === c.id ? ` ${armL('· ⭐ первым')}` : ''}
                </div>
              ))}
              {asymForDiag != null && asymForDiag > 15 && (
                <div style={{ fontSize: 11, color: 'var(--ad-amber)', marginTop: 4 }}>
                  {armL('↔ Слабой рукой первой (асимметрия')} {asymForDiag}%)
                </div>
              )}
              {specBlock.length > 0 && (
                <div style={{ fontSize: 11, color: 'var(--ad-text)', marginTop: 4 }}>
                  {armL('🌊 Волна')} {specBlock.length} {armL('нед:')}{' '}
                  {specBlock
                    .map(
                      (w) =>
                        `${armL('Н')}${w.week} ${armliftSpecFocusLocalized(String(w.focus).split(' — ')[0], correctionsOrdered)}`,
                    )
                    .join(' → ')}
                </div>
              )}
            </div>
          )}
        </AdSec>
      </AdCard>
      {/* Согласие: данные здоровья хранятся на устройстве только после явного согласия ('1'). */}
      <div className="dl-callout arm-consent-card">
        <div data-arm="lift-consent" data-on={consentOn ? 'true' : 'false'}>
          <div style={{ fontSize: 12, lineHeight: 1.45 }}>
            {consentOn
              ? armL('🔒 Замеры, диагностика движений и история сохраняются только на этом устройстве.')
              : armL(
                  'Замеры и диагностика движений — данные здоровья. Они хранятся локально только с вашего согласия. Пока его нет, хаб работает в памяти и ничего не записывает.',
                )}
          </div>
          <div className="ad-chips" style={{ marginTop: 8 }}>
            <AdChip
              active={consentOn}
              tone={consentOn ? 'green' : undefined}
              data-arm="lift-consent-toggle"
              aria-label={armL('Согласие на хранение данных здоровья')}
              onClick={() => changeConsent(!consentOn)}
            >
              {consentOn ? armL('✓ Согласие дано — выключить') : armL('Дать согласие на локальное хранение')}
            </AdChip>
            {consentOn && (
              <AdBtn
                variant="danger"
                data-arm="lift-consent-wipe"
                aria-label={armL('Удалить сохранённые данные здоровья')}
                onClick={wipeStoredHealth}
              >
                {armL('🗑 Удалить сохранённые данные')}
              </AdBtn>
            )}
          </div>
        </div>
      </div>
      {/* Аудит 2026-11: без согласия — предложение удалить ранее сохранённое (не удаляем молча). */}
      {!consentOn && hasStoredHealth && (
        <AdBanner tone="warn" hook="lift-consent-offer">
          <div>{armL('Согласие не дано: новые данные здоровья не сохраняются. Ранее сохранённое можно удалить.')}</div>
          <AdBtn variant="ghost" data-arm="lift-consent-wipe" onClick={wipeStoredHealth}>
            {armL('🗑 Удалить сохранённое')}
          </AdBtn>
        </AdBanner>
      )}
      {/* Нижняя панель действий — 1-в-1 с ТА-хабом: «Применить» + экспорт.
          data-arm="lift-export" — прежний хук экспортов (контракт apk-arm-pack). */}
      <div className="ad-cta lift-action-bar dl-actionbar" data-arm="lift-export">
        <AdBtn
          variant="amber"
          hero
          data-arm="lift-apply-bottom"
          aria-label={armL('Применить в Арм-конструктор')}
          onClick={applyToConstructor}
          style={{ flex: '1 1 200px', minWidth: 0 }}
        >
          {armL('→ В Арм-конструктор (армлифтинг)')}
        </AdBtn>
        <AdBtn variant="ghost" data-arm="export-html" onClick={handleExportHtml}>
          🖨 HTML
        </AdBtn>
        <AdBtn variant="ghost" data-arm="export-csv" onClick={handleExportCsv}>
          📥 CSV
        </AdBtn>
        <AdBtn variant="ghost" data-arm="lift-export-ics" onClick={handleExportIcs}>
          {armL('📅 Календарь (.ics)')}
        </AdBtn>
        <span data-arm="lift-annual" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <input
            aria-label={armL('Год: старт-неделя')}
            inputMode="numeric"
            value={state.annualStartWeek}
            onChange={(e) => set({ annualStartWeek: e.target.value.replace(/[^0-9]/g, '').slice(0, 2) })}
            placeholder="1"
            style={{ width: 56, minHeight: 44, borderRadius: 10, fontSize: 14, fontWeight: 700, textAlign: 'center' }}
          />
          <AdBtn variant="ghost" onClick={handleSaveAnnual}>
            {armL('🗓 В годовой план')}
          </AdBtn>
        </span>
        <AdBtn variant="ghost" data-arm="export-print" onClick={handlePrint}>
          {armL('🖨 Печать')}
        </AdBtn>
        <AdBtn variant="ghost" data-arm="export-profile" onClick={handleExportProfile}>
          {armL('📤 Профиль JSON')}
        </AdBtn>
        <label style={{ display: 'inline-flex' }}>
          <AdBtn
            variant="ghost"
            data-arm="import-profile"
            onClick={() => document.getElementById('lift-profile-import')?.click()}
          >
            {armL('📥 Импорт профиля')}
          </AdBtn>
          <input
            id="lift-profile-import"
            type="file"
            accept="application/json"
            style={{ display: 'none' }}
            onChange={(e) => {
              const file = e.target.files?.[0] ?? null;
              // Сброс значения: повторный выбор того же файла должен снова дать change.
              e.target.value = '';
              void handleImportProfile(file);
            }}
          />
        </label>
      </div>
    </AdRoot>
  );
};

export default ArmliftingDiagnosticsHub;
