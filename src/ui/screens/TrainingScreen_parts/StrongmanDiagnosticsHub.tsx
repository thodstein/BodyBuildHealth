/** StrongmanDiagnosticsHub.tsx — ХАБ диагностики стронгмена (PRO v2).
 *  6 табов: Жим | Переноски | Загрузки | Хват/Кор | Мобильность | Видео
 *  - SM_BIOMECH 13 фаз (углы + биомеханика + коррекции) как TA_BIOMECH
 *  - RSS-скоринг scoreSM (weak/asym/sway/vbt/mobility/grip/axial)
 *  - VBT carry 15%/stone 15% (Hindle), OHS 6 + grip tri-modal, sway/carry-path (вручную), contest packet
 *  - Вывод в конструктор Стронг via planner-bridge (mode:strongman)
 */
import React, { useMemo, useState, useEffect } from 'react';
import { localIsoDate } from '../../../core/local-date';
import { EVENT_META } from '../../../engines/strength-sport/strength-sport-event-types';
import { CONTEST_PRESETS } from '../../../engines/strength-sport/strength-sport-contest.types';
import { WL_WEAKPOINT_LABELS } from '../../../engines/strength-sport/strength-sport-weakpoint';
import { SM_BIOMECH, diagnoseSMWeakPoint, SM_WEAKPOINT_CORRECTION, SM_WEAKPOINT_LABELS, type SMWeakPoint } from '../../../engines/strength-sport/strength-sport-sm-biomechanics.engine';
import { scoreSM } from '../../../engines/strength-sport/strength-sport-sm-scoring.engine';
import { assessOHS, OHS_NORMS, appendOHSSnapshot, ohsScoreTrend } from '../../../engines/strength-sport/strength-sport-ohs.engine';
import { buildSMBackup, smStorageBytes, restoreSMBackup, isSMBackupShape, SM_STORAGE_KEYS } from '../../../engines/strength-sport/strength-sport-sm-storage.engine';
import { VBT_SS_THRESHOLDS } from '../../../engines/strength-sport/strength-sport-vbt.engine';
import { diagnoseVelocityLossSS } from '../../../engines/strength-sport/strength-sport-vbt.engine';
import { diagnoseCarrySway } from '../../../engines/strength-sport/strength-sport-video.engine';
import { detectSMWeakFromDiary, candidateSMWeakPointsFromDiary, smWeeklySetsByLift, smLiftKeyForWeakPoint } from '../../../engines/strength-sport/strength-sport-sm-diary.engine';
import { loadHubDiaryFlatEntries } from '../../../engines/hub-diary.engine';
import { buildSMDiagnosticsHtml, buildSMCsv } from '../../../engines/strength-sport/strength-sport-sm-export.engine';
import { LIMITER_OPTIONS } from '../../../engines/pro/limiter-calculator.engine';
import { VideoHubLinkCard } from './VideoHubLinkCard';
import { validatePassport, validateContestPassports } from '../../../engines/strength-sport/strength-sport-passport.engine';
import { correctEnodeByVariable } from '../../../engines/strength-sport/strength-sport-barpath.engine';
import { getStrong } from '../../../engines/strength-sport/strength-sport-volume';
import { diagnoseSMWeakCause, SM_WEAK_CAUSE_LABELS } from '../../../engines/strength-sport/strength-sport-sm-weak-cause.engine';
import { rankCorrectionsForSM, rankCorrectionsForSMLibrary } from '../../../engines/strength-sport/strength-sport-sm-correction-rank.engine';
import { correctivesForSMWeakPoint, correctiveSessionForSM, correctiveBlockForSM, smCorrectiveExportLines, smTagsForMetrics, smErrorTagsForMetrics, SM_ERROR_TAG_RU, smCorrectivesByError } from '../../../engines/strength-sport/strength-sport-sm-corrective.engine';
import { buildSMSpecBlock } from '../../../engines/strength-sport/strength-sport-sm-spec-block.engine';
import { simulateSMCorrection } from '../../../engines/strength-sport/strength-sport-sm-simulator.engine';
import { auditSMPlan, SM_ALL_PHASES, hubTabForSMPhase } from '../../../engines/strength-sport/strength-sport-sm-plan-audit.engine';
import { injectSMWeakPoints, snapshotSMPlanForInject, rollbackSMPlanInject, hasSMPlanPrev, SM_INJECT_PREV_KEY } from '../../../engines/strength-sport/strength-sport-sm-injection.engine';
import { simulateContest } from '../../../engines/strength-sport/strength-sport-contest-simulator.engine';
import { buildSMAttemptsForContest } from '../../../engines/strength-sport/strength-sport-sm-attempts-bridge.engine';
import { diagnoseSMAnthro } from '../../../engines/strength-sport/strength-sport-sm-anthro.engine';
import { diagnoseSMGripAsymmetry, appendSMGripSnapshot, smGripTrend } from '../../../engines/strength-sport/strength-sport-sm-asymmetry.engine';
import { diagnoseSMHold, smFarmersWeightClass } from '../../../engines/strength-sport/strength-sport-sm-hold.engine';
import { appendSMProgress, smProgressTrend, loadSMProgress, saveSMProgress } from '../../../engines/strength-sport/strength-sport-sm-progress.engine';
import { buildSMIcs } from '../../../engines/strength-sport/strength-sport-sm-ics.engine';
import { buildSMAnnualOverlay, saveSMAnnualOverlay } from '../../../engines/strength-sport/strength-sport-sm-annual-bridge.engine';
import { calibrateSMLVP, smLvpPointsFromRamp, saveSMLVPProfile, loadSMLVPProfile, smLvpLiftFor } from '../../../engines/strength-sport/strength-sport-sm-lvp-calibration.engine';
import { diagnoseLogDip } from '../../../engines/strength-sport/strength-sport-sm-biomechanics.engine';
import { smPoseCheckFromCsv } from '../../../engines/strength-sport/strength-sport-sm-pose-check.engine';
import { smCondSessionFor, allSMCondSessions } from '../../../engines/strength-sport/strength-sport-sm-conditioning.engine';
import { carryPhysics } from '../../../engines/strength-sport/strength-sport-carry-physics.engine';
import { stoneMoment } from '../../../engines/strength-sport/strength-sport-stone-moment.engine';
import { buildSMGripProfile, smGripFailsCalibrated, loadSMGripProfile, saveSMGripProfile } from '../../../engines/strength-sport/strength-sport-sm-grip-calibration.engine';
import { heazlewoodCheck, axialMomentCheck, mixedGripCheck } from '../../../engines/strength-sport/strength-sport-sm-safety.engine';
import { logDiameterClass, scaleLogAttempt, logDiameterNote } from '../../../engines/strength-sport/strength-sport-sm-log-diameter.engine';
import { diagnoseStoneSecondPullForSex, resolveAthleteSex, athleteSexLabel } from '../../../engines/strength-sport/strength-sport-sm-sex-norms.engine';
import { diagnoseStonePhaseTiming, diagnoseCarrySplits } from '../../../engines/strength-sport/strength-sport-sm-phase-timing.engine';
import { scoreSMBicepsRisk } from '../../../engines/strength-sport/strength-sport-sm-biceps-risk.engine';
import { diagnoseSMHoldEvent } from '../../../engines/strength-sport/strength-sport-sm-hold-event.engine';
import { buildSMFormatPlan, SM_EVENT_FORMAT_LABEL, type SMEventFormat } from '../../../engines/strength-sport/strength-sport-sm-format-attempts.engine';
import { smAutoAnglesFromCsv } from '../../../engines/strength-sport/strength-sport-sm-auto-angles.engine';
import { smAttemptsFor } from '../../../engines/strength-sport/strength-sport-strongman-attempts.engine';
import { diagnoseStoneLap, diagnoseStoneRepFatigue } from '../../../engines/strength-sport/strength-sport-sm-stone-fatigue.engine';
import { diagnoseCarryLocomotion, diagnoseCarryTurn } from '../../../engines/strength-sport/strength-sport-sm-carry-locomotion.engine';
import { diagnoseGripCarry } from '../../../engines/strength-sport/strength-sport-sm-grip-carry.engine';
import { diagnoseLogWindow } from '../../../engines/strength-sport/strength-sport-sm-log-window.engine';
import { diagnoseTyreSecondPull, SM_TYRE_CORRECTIVES } from '../../../engines/strength-sport/strength-sport-sm-tyre.engine';
import { diagnoseSuitcase } from '../../../engines/strength-sport/strength-sport-sm-suitcase.engine';
import { diagnoseYBT, diagnoseSideHop, SM_SCREENING_DISCLAIMER } from '../../../engines/strength-sport/strength-sport-sm-ybt.engine';
import { applyToPlanner } from './planner-bridge';
import { OrthoScreenCard } from './OrthoScreenCard';
import { loadSRPESessions } from '../../../engines/pro/srpe-store';
import { toDailyLoads, acuteChronicRatio } from '../../../engines/pro/training-load.engine';
import { printHtmlApk, shareOutcomeLabel, saveTextFileApk, saveCsvApk } from '../../../core/apk-share';
import { ruCount, RU_KEYS, RU_SETS } from '../../../engines/ru-plural';
import { Icon, type IconName } from '../../kit/Icon';
import './strongman-diag-lab.css';
import { useDiagT } from './diagnostic-studio-i18n';

const STORAGE_KEY = 'he_strongman_diagnostics_hub_v1';

export type SMTab = 'press' | 'carry' | 'load' | 'grip' | 'mobility' | 'video' | 'correction';

type SMState = {
  pressWeak: string[];
  carryWeak: string[];
  loadWeak: string[];
  gripWeak: string[];
  yokeKg: string;
  farmersKg: string;
  stoneKg: string;
  logKg: string;
  axleKg: string;
  gripHoldSec: string;
  pinchHoldSec: string;
  axleHoldSec: string;
  corePlankSec: string;
  platformHeightCm: string;
  tackyUsed: boolean;
  diameterCm: string;
  surface: string;
  swayCm: string;
  yokeSwayCm: string;
  vbtYokeBest: string;
  vbtYokeLast: string;
  vbtStoneBest: string;
  vbtStoneLast: string;
  vbtLogBest: string;
  vbtLogLast: string;
  leftMax: string;
  rightMax: string;
  ohsHeelsFlat: boolean;
  ohsKneeValgus: boolean;
  ohsHipBelowParallel: boolean;
  ohsTrunkUpright: boolean;
  ohsArmsOverMidfoot: boolean;
  ohsLumbarNeutral: boolean;
  kneeToWallCm: string;
  ankleDeg: string;
  heelRetest: '' | 'better' | 'same';
  contestId: string;
  turnNeeded: boolean;
  conditioningFail: boolean;
  // SM PRO: LVP ramp + log-dip + hold + anthro + progress + attempts/strategy + grip-calib
  lvpLift: string;
  lvp50: string;
  lvp65: string;
  lvp75: string;
  lvp90: string;
  lvpResult: string;
  logDipCm: string;
  logDipMs: string;
  logHoldSec: string;
  farmersHoldSec: string;
  axleDohKg: string;
  bodyweightKg: string;
  deadliftKg: string;
  anthroHeight: string;
  anthroArmSpan: string;
  progYoke20m: string;
  progFarmers40m: string;
  progLogMax: string;
  progStoneLadder: string;
  progBw: string;
  strategy: string;
  pinchWidth: string;
  cocLevel: string;
  fatGripMm: string;
  specWeeks: string;
  annualStartWeek: string;
  mixGrip: string;
  armsBent: boolean;
  poseCsv: string;
  poseLift: string;
  poseSex: '' | 'male' | 'female';
  // SM PRO2: формат ивента + пофазный тайминг + бицепс-анамнез + холд/медли
  eventFormat: SMEventFormat;
  workPct: string;
  stonePull1S: string;
  stoneLapS: string;
  stonePull2S: string;
  carrySplit1S: string;
  carrySplit2S: string;
  carrySplit3S: string;
  bicepsHistory: boolean;
  herculesSec: string;
  herculesKg: string;
  medleyDrops: string;
  yMaxCm: string;
  stoneGripS: string;
  stonePeakWeek: boolean;
  stoneZeroLap: boolean;
  stonePull2Style: '' | 'pop' | 'grind';
  daysToStart: string;
  // SM movement P1–P7: локомоция/разворот/хват-заступ/серия камня/тайр/чемодан/YBT
  strideLengthM: string;
  strideRateHz: string;
  stanceS: string;
  run20mS: string;
  carryTurnS: string;
  turnDrop: boolean;
  gripRunSec: string;
  gripDrops: string;
  pickupMs: string;
  stoneRepLatePull1S: string;
  stoneRepLateLapS: string;
  stoneRepLatePull2S: string;
  tyrePull2S: string;
  suitcaseLeftS: string;
  suitcaseRightS: string;
  ybtAntL: string;
  ybtAntR: string;
  ybtLegLen: string;
  ybtPmL: string;
  ybtPmR: string;
  ybtPlL: string;
  ybtPlR: string;
  ybtUqL: string;
  ybtUqR: string;
  sideHop: string;
  // SM-CORR-D2: фильтры подбора коррекции (уровень/зал/усталость) — пусто = без фильтров
  corrLevel: string;
  corrEquipment: string[];
  corrFatigue: boolean;
};

const DEFAULT_STATE: SMState = {
  pressWeak: [], carryWeak: [], loadWeak: [], gripWeak: [],
  yokeKg: '', farmersKg: '', stoneKg: '', logKg: '', axleKg: '',
  gripHoldSec: '', pinchHoldSec: '', axleHoldSec: '', corePlankSec: '',
  platformHeightCm: '', tackyUsed: false, diameterCm: '', surface: '', swayCm: '', yokeSwayCm: '',
  vbtYokeBest: '', vbtYokeLast: '', vbtStoneBest: '', vbtStoneLast: '', vbtLogBest: '', vbtLogLast: '',
  leftMax: '', rightMax: '',
  ohsHeelsFlat: true, ohsKneeValgus: false, ohsHipBelowParallel: true, ohsTrunkUpright: true, ohsArmsOverMidfoot: true, ohsLumbarNeutral: true,
  kneeToWallCm: '', ankleDeg: '', heelRetest: '',
  contestId: '', turnNeeded: false, conditioningFail: false,
  lvpLift: 'yoke_walk', lvp50: '', lvp65: '', lvp75: '', lvp90: '', lvpResult: '',
  logDipCm: '', logDipMs: '', logHoldSec: '', farmersHoldSec: '', axleDohKg: '',
  bodyweightKg: '', deadliftKg: '', anthroHeight: '', anthroArmSpan: '',
  progYoke20m: '', progFarmers40m: '', progLogMax: '', progStoneLadder: '', progBw: '',
  strategy: 'balanced', pinchWidth: '3in', cocLevel: 'coc1_5', fatGripMm: '50',
  specWeeks: '6', annualStartWeek: '1', mixGrip: 'overhand', armsBent: false,
  poseCsv: '', poseLift: 'yoke_walk',
  poseSex: '',
  eventFormat: 'max', workPct: '90',
  stonePull1S: '', stoneLapS: '', stonePull2S: '',
  carrySplit1S: '', carrySplit2S: '', carrySplit3S: '',
  bicepsHistory: false,
  herculesSec: '', herculesKg: '', medleyDrops: '',
  yMaxCm: '',
  stoneGripS: '', stonePeakWeek: false, stoneZeroLap: false, stonePull2Style: '', daysToStart: '',
  strideLengthM: '', strideRateHz: '', stanceS: '', run20mS: '', carryTurnS: '', turnDrop: false,
  gripRunSec: '', gripDrops: '', pickupMs: '',
  stoneRepLatePull1S: '', stoneRepLateLapS: '', stoneRepLatePull2S: '',
  tyrePull2S: '', suitcaseLeftS: '', suitcaseRightS: '',
  ybtAntL: '', ybtAntR: '', ybtLegLen: '', ybtPmL: '', ybtPmR: '', ybtPlL: '', ybtPlR: '', ybtUqL: '', ybtUqR: '', sideHop: '',
  corrLevel: '', corrEquipment: [], corrFatigue: false,
};

const TAB_DEFS: Array<{ id: SMTab; label: string; icon: IconName; desc: string }> = [
  { id: 'press', label: 'Жим', icon: 'dumbbell', desc: 'лог/аксель/жим' },
  { id: 'carry', label: 'Переноски', icon: 'move', desc: 'йок/фермер/рама' },
  { id: 'load', label: 'Загрузки', icon: 'kettlebell', desc: 'камни/мешок/кега' },
  { id: 'grip', label: 'Хват/Кор', icon: 'target', desc: 'хват + кор + кондиция' },
  { id: 'mobility', label: 'Мобильность', icon: 'activity', desc: 'ОГС (OHS) 6 + качание' },
  { id: 'video', label: 'Видео', icon: 'camera', desc: 'Качание/траектория' },
  { id: 'correction', label: 'Коррекция', icon: 'edit', desc: 'фаза → причина → топ-3 → доза' },
];

const PRESS_OPTS = [
  { id: 'press_start', label: WL_WEAKPOINT_LABELS.press_start, sm: 'log_dip' as SMWeakPoint },
  { id: 'jerk_lockout', label: WL_WEAKPOINT_LABELS.jerk_lockout, sm: 'log_lockout' as SMWeakPoint },
  { id: 'jerk_drive', label: WL_WEAKPOINT_LABELS.jerk_drive, sm: 'log_drive' as SMWeakPoint },
  { id: 'log_clean', label: SM_BIOMECH.log_clean.label, sm: 'log_clean' as SMWeakPoint },
];
const CARRY_OPTS = [
  { id: 'squat_bottom', label: 'Йок: низ (глубина)', sm: 'yoke_pickup' as SMWeakPoint },
  { id: 'squat_mid', label: 'Йок: середина', sm: 'yoke_walk' as SMWeakPoint },
  { id: 'pull_start', label: 'Фермер: старт', sm: 'farmers_pickup' as SMWeakPoint },
  { id: 'yoke_turn', label: SM_BIOMECH.yoke_turn.label, sm: 'yoke_turn' as SMWeakPoint },
  { id: 'farmers_carry', label: SM_BIOMECH.farmers_carry.label, sm: 'farmers_carry' as SMWeakPoint },
];
const LOAD_OPTS = [
  { id: 'stone_off_floor_opt', label: 'Камень: отрыв', sm: 'stone_off_floor' as SMWeakPoint },
  { id: 'stone_load_opt', label: 'Камень: загрузка', sm: 'stone_load' as SMWeakPoint },
  { id: 'bag_press', label: 'Мешок: жим', sm: 'stone_lap' as SMWeakPoint },
];
const GRIP_OPTS = [
  { id: 'grip', label: 'Хват слаб', sm: 'farmers_grip' as SMWeakPoint },
  { id: 'core', label: 'Кор слаб', sm: 'core_brace' as SMWeakPoint },
  { id: 'conditioning', label: 'Кондиция', sm: 'conditioning' as SMWeakPoint },
  { id: 'grip_support', label: SM_BIOMECH.grip_support.label, sm: 'grip_support' as SMWeakPoint },
];

// D2: фильтры подбора коррекции (локальный словарь = StrengthUI EQUIP_RU/LEVEL_RU)
const SM_CORR_LEVELS = [
  { id: 'beginner', label: 'Новичок' },
  { id: 'intermediate', label: 'Средний' },
  { id: 'advanced', label: 'Продвинутый' },
  { id: 'enhanced', label: 'На курсе' },
];
const SM_CORR_EQUIP = [
  { id: 'barbell', label: 'Штанга' },
  { id: 'dumbbell', label: 'Гантели' },
  { id: 'machine', label: 'Тренажёр' },
  { id: 'cable', label: 'Блоки' },
  { id: 'plate', label: 'Диски' },
  { id: 'other', label: 'Прочее' },
  { id: 'bodyweight', label: 'Свой вес' },
];

/** Короткие подписи 16 SM-фаз для чипов аудита покрытия. */
const SM_PHASE_SHORT: Record<string, string> = {
  log_dip: 'лог-дип', log_drive: 'лог-драйв', log_lockout: 'лог-финиш', log_clean: 'лог-зачистка',
  yoke_pickup: 'йок-подъём', yoke_walk: 'йок-ход', farmers_pickup: 'фрм-старт', farmers_carry: 'фрм-ход',
  stone_off_floor: 'кам-отрыв', stone_lap: 'кам-lap', stone_load: 'кам-загрузка',
  yoke_turn: 'йок-разворот', farmers_grip: 'хват', grip_support: 'опора', core_brace: 'кор', conditioning: 'кондиция',
};

/** Свитч-тогл: трек 52×32, слайд-кноб, акцент во включённом состоянии. */
const HubToggle: React.FC<{ checked: boolean; onChange: (v: boolean) => void; label: React.ReactNode; className?: string }> = ({ checked, onChange, label, className }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    onClick={() => onChange(!checked)}
    className={`sm-toggle${className ? ` ${className}` : ''}`}
  >
    <span className="sm-toggle__track" aria-hidden="true">
      <span className="sm-toggle__knob" />
    </span>
    <span className="sm-toggle__label">{label}</span>
  </button>
);

/** Попап-селект: карточка 60px + шит выбора. */
const HubPopupSelect: React.FC<{ label: string; value: string; options: Array<{ id: string; label: string; desc?: string }>; onChange: (v: string) => void }> = ({ label, value, options, onChange }) => {
  const [open, setOpen] = React.useState(false);
  const sel = options.find(o => o.id === value);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-label={label}
        className="sm-select"
      >
        <span className="sm-select__label">{label.toUpperCase()}</span>
        <span className="sm-select__value">
          <span className="sm-select__text">{sel ? sel.label : 'Выбрать…'}</span>
          <span className="sm-select__chevron" aria-hidden="true"><Icon name="chevronDown" size={14} /></span>
        </span>
      </button>
      {open && (
        <div className="hub-sheet-backdrop" onClick={() => setOpen(false)} role="presentation">
          <div className="hub-sheet" onClick={e => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={label}>
            <div className="sm-sheet-handle" aria-hidden="true" />
            <div className="sm-sheet-title">{label}</div>
            <div className="sm-sheet-list">
              {options.map(o => {
                const active = o.id === value;
                return (
                  <button type="button" key={o.id} onClick={() => { onChange(o.id); setOpen(false); }} className={`sm-sheet-opt${active ? ' is-active' : ''}`}>
                    <span className="sm-sheet-radio" aria-hidden="true">{active ? <Icon name="check" size={12} /> : null}</span>
                    <span className="sm-sheet-opt__text">
                      <span className="sm-sheet-opt__label">{o.label}</span>
                      {o.desc && <span className="sm-sheet-desc">{o.desc}</span>}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="sm-sheet-actions">
              <button type="button" onClick={() => setOpen(false)} className="sm-btn sm-btn--primary sm-sheet-done">Готово</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

/** Ввод числа: карточка + шит со степпером, быстрыми кнопками и полем. Все кнопки ≥48px (АПК). */
const HubNum: React.FC<{ label: string; value: string; onChange: (v: string) => void; placeholder?: string; unit?: string; step?: number }> = ({ label, value, onChange, placeholder, unit, step }) => {
  const [open, setOpen] = React.useState(false);
  const [draft, setDraft] = React.useState(value);
  React.useEffect(() => { if (open) setDraft(value); }, [open, value]);
  const st = step ?? 1;
  const bump = (d: number) => {
    const cur = parseFloat(draft);
    const base = Number.isFinite(cur) ? cur : 0;
    const next = Math.round((base + d) * 10) / 10;
    setDraft(String(next));
  };
  const commit = (v: string) => { onChange(v); setOpen(false); };
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-label={`${label}: ${value || placeholder || 'не задано'}`}
        className="sm-num"
      >
        <span className="sm-num__label">{label}{unit ? ` · ${unit}` : ''}</span>
        <span className="sm-num__value">
          <span className="sm-num__text">{value || placeholder || '—'}</span>
          <span className="sm-num__edit" aria-hidden="true"><Icon name="edit" size={14} /></span>
        </span>
      </button>
      {open && (
        <div className="hub-sheet-backdrop" onClick={() => setOpen(false)} role="presentation">
          <div className="hub-sheet" onClick={e => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={label}>
            <div className="sm-sheet-handle" aria-hidden="true" />
            <div className="sm-sheet-title">{label}{unit ? ` (${unit})` : ''}</div>
            <div className="sm-sheet-stepper">
              <button type="button" onClick={() => bump(-st)} aria-label="Уменьшить" className="sm-sheet-step">−</button>
              <input value={draft} onChange={e => setDraft(e.target.value)} inputMode="decimal" placeholder={placeholder || '0'} aria-label={label} className="sm-sheet-input" />
              <button type="button" onClick={() => bump(st)} aria-label="Увеличить" className="sm-sheet-step">+</button>
            </div>
            <div className="sm-sheet-quick">
              {[['−5', -5 * st], ['−1', -st], ['+1', st], ['+5', 5 * st]].map(([t, d]) => (
                <button key={t as string} type="button" onClick={() => bump(d as number)} className="sm-sheet-quick__btn">{t as string}</button>
              ))}
              <button type="button" onClick={() => setDraft('')} className="sm-sheet-quick__btn">Очистить</button>
            </div>
            <div className="sm-sheet-actions">
              <button type="button" onClick={() => setOpen(false)} className="sm-btn sm-btn--ghost sm-sheet-cancel">Отмена</button>
              <button type="button" onClick={() => commit(draft)} className="sm-btn sm-btn--primary sm-sheet-done sm-sheet-done--grow">Готово</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export interface StrongmanDiagnosticsHubProps {
  /** Стартовая внутренняя вкладка (deep-link из «Студии диагностики»); по умолчанию — «Жим». */
  initialTab?: SMTab;
}

const SM_TAB_EN: Record<string, string> = {
  press: 'Press',
  carry: 'Carries',
  load: 'Loads',
  grip: 'Grip/Core',
  mobility: 'Mobility',
  video: 'Video',
  correction: 'Correction',
};

export const StrongmanDiagnosticsHub: React.FC<StrongmanDiagnosticsHubProps> = ({ initialTab }) => {
  const { t: dgT, locale: dgLocale } = useDiagT();
  const [state, setState] = useState<SMState>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = { ...DEFAULT_STATE, ...JSON.parse(raw) };
        // Миграция дублей id (PRO-3): старые loadWeak press_start/pull_start/squat_bottom → уникальные
        if (Array.isArray((parsed as any).loadWeak)) {
          (parsed as any).loadWeak = (parsed as any).loadWeak.map((x: string) =>
            x === 'press_start' ? 'bag_press' : x === 'pull_start' ? 'stone_off_floor_opt' : x === 'squat_bottom' ? 'stone_load_opt' : x,
          );
        }
        return parsed;
      }
    } catch {}
    return DEFAULT_STATE;
  });
  const [tab, setTab] = useState<SMTab>(() =>
    initialTab && TAB_DEFS.some((t) => t.id === initialTab) ? initialTab : 'press',
  );
  const [toast, setToast] = useState<string>('');
  // SM-C3: предпочитаемые коррекции (фаза → библиотечный sm_* id), персист отдельно от замеров
  const [smPrefCorr, setSmPrefCorr] = useState<Record<string, string>>(() => {
    try {
      const raw = localStorage.getItem('he_sm_preferred_corr_v1');
      const p = raw ? JSON.parse(raw) : {};
      return p && typeof p === 'object' ? p : {};
    } catch { return {}; }
  });
  useEffect(() => {
    try { localStorage.setItem('he_sm_preferred_corr_v1', JSON.stringify(smPrefCorr)); } catch {}
  }, [smPrefCorr]);
  const [poseResult, setPoseResult] = useState<{ verdict: string; lines: string[]; n: number } | null>(null);
  const [autoAngles, setAutoAngles] = useState<{ verdict: string; lines: string[] } | null>(null);
  // Инъекция коррекций в текущий SM-план (he_strength_sport_plan_v1) + откат
  const [planNonce, setPlanNonce] = useState(0);
  const [smInjectMsg, setSmInjectMsg] = useState('');
  const [hasInjectPrev, setHasInjectPrev] = useState<boolean>(() => { try { return hasSMPlanPrev(); } catch { return false; } });

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch {}
  }, [state]);

  // Живой мост P7: подписка на профиль (пол/антро без ремаунта)
  const [profileTick, setProfileTick] = useState(0);
  useEffect(() => {
    const bump = () => setProfileTick(t => t + 1);
    // Живой аудит: план сохранил конструктор (или инъекция/откат) → перечитать план
    const bumpPlan = () => setPlanNonce(n => n + 1);
    try {
      window.addEventListener('profile-updated', bump as EventListener);
      window.addEventListener('storage', bump as EventListener);
      window.addEventListener('he-strength-sport-plan-saved', bumpPlan as EventListener);
    } catch {}
    return () => {
      try {
        window.removeEventListener('profile-updated', bump as EventListener);
        window.removeEventListener('storage', bump as EventListener);
        window.removeEventListener('he-strength-sport-plan-saved', bumpPlan as EventListener);
      } catch {}
    };
  }, []);

  const acwr = useMemo(() => {
    try {
      const srpe = loadSRPESessions();
      if (srpe.length < 2) return null;
      return acuteChronicRatio(toDailyLoads(srpe as any));
    } catch { return null; }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profileTick]);

  const diaryLogs = useMemo(() => {
    // ROUND-10: движки SM ждут плоскую форму (exerciseName + sets[].weight) — берём из живого v2
    // через единый адаптер (легаси-ключи уже никто не пишет, а пустой `[]` глушил чтение).
    try { return loadHubDiaryFlatEntries(); } catch { return []; }
  }, [profileTick]);

  const weeklySetsByLift = useMemo(() => {
    try { return smWeeklySetsByLift(diaryLogs as any); } catch { return {}; }
  }, [diaryLogs]);

  const diaryWeaks = useMemo(() => {
    try {
      if (!Array.isArray(diaryLogs)) return [];
      return detectSMWeakFromDiary(diaryLogs as any);
    } catch { return []; }
  }, [diaryLogs]);

  const diaryPhases = useMemo(() => {
    try {
      if (!Array.isArray(diaryLogs)) return [];
      const y = candidateSMWeakPointsFromDiary(diaryLogs as any, 'yoke');
      const s = candidateSMWeakPointsFromDiary(diaryLogs as any, 'stone');
      const f = candidateSMWeakPointsFromDiary(diaryLogs as any, 'farmers');
      return [...y, ...s, ...f].slice(0, 3);
    } catch { return []; }
  }, [diaryLogs]);

  const weakPoints = useMemo(() => {
    const all = [...state.pressWeak, ...state.carryWeak, ...state.loadWeak, ...state.gripWeak];
    return Array.from(new Set(all)).slice(0, 4);
  }, [state.pressWeak, state.carryWeak, state.loadWeak, state.gripWeak]);

  const smWeakPoints = useMemo(() => {
    const map: Record<string, SMWeakPoint> = {};
    for (const o of [...PRESS_OPTS, ...CARRY_OPTS, ...LOAD_OPTS, ...GRIP_OPTS]) map[o.id] = o.sm;
    return weakPoints.map(w => map[w] || w as SMWeakPoint);
  }, [weakPoints]);

  const asymmetry = useMemo(() => {
    const l = parseFloat(state.leftMax);
    const r = parseFloat(state.rightMax);
    if (!Number.isFinite(l) || !Number.isFinite(r) || !l || !r) return null;
    const diff = Math.abs(l - r) / Math.max(l, r) * 100;
    return { diff: Math.round(diff * 10) / 10, isAsym: diff >= 7, isCrit: diff >= 12, weaker: l < r ? 'left' : 'right' };
  }, [state.leftMax, state.rightMax]);

  const ohs = useMemo(() => assessOHS({
    heelsFlat: state.ohsHeelsFlat, kneeValgus: state.ohsKneeValgus, hipBelowParallel: state.ohsHipBelowParallel,
    trunkUpright: state.ohsTrunkUpright, armsOverMidfoot: state.ohsArmsOverMidfoot, lumbarNeutral: state.ohsLumbarNeutral,
    kneeToWallCm: state.kneeToWallCm ? parseFloat(state.kneeToWallCm) : null,
    ankleDorsiflexDeg: state.ankleDeg ? parseFloat(state.ankleDeg) : null,
    heelRaiseRetest: state.heelRetest === 'better' ? true : state.heelRetest === 'same' ? false : null,
  }), [state.ohsHeelsFlat, state.ohsKneeValgus, state.ohsHipBelowParallel, state.ohsTrunkUpright, state.ohsArmsOverMidfoot, state.ohsLumbarNeutral, state.kneeToWallCm, state.ankleDeg, state.heelRetest]);

  const swayCm = useMemo(() => {
    const v = parseFloat(state.swayCm || state.yokeSwayCm);
    return Number.isFinite(v) ? v : null;
  }, [state.swayCm, state.yokeSwayCm]);

  const swayDiag = useMemo(() => swayCm != null ? diagnoseCarrySway(swayCm) : null, [swayCm]);

  const vbtLoss = useMemo(() => {
    // пробуем yoke (15%), затем stone (15%), затем log (10%) — первый валидный
    const pairs: Array<[string, string, number, 'yoke_walk' | 'atlas_stone' | 'log_press']> = [
      [state.vbtYokeBest, state.vbtYokeLast, 15, 'yoke_walk'],
      [state.vbtStoneBest, state.vbtStoneLast, 15, 'atlas_stone'],
      [state.vbtLogBest, state.vbtLogLast, 10, 'log_press'],
    ];
    for (const [b, l, threshold, lift] of pairs) {
      const best = parseFloat(b), last = parseFloat(l);
      if (Number.isFinite(best) && Number.isFinite(last) && best > 0) {
        const r = diagnoseVelocityLossSS(best, last, threshold as any, undefined, lift);
        if (r) return r;
      }
    }
    return null;
  }, [state.vbtYokeBest, state.vbtYokeLast, state.vbtStoneBest, state.vbtStoneLast, state.vbtLogBest, state.vbtLogLast]);

  const gripFails = useMemo(() => {
    let fails = 0;
    const g = parseFloat(state.gripHoldSec);
    const p = parseFloat(state.pinchHoldSec);
    const a = parseFloat(state.axleHoldSec);
    if (state.gripHoldSec && Number.isFinite(g) && g < 30) fails++;
    if (state.pinchHoldSec && Number.isFinite(p) && p < 20) fails++;
    if (state.axleHoldSec && Number.isFinite(a) && a < 30) fails++;
    if (state.gripWeak.includes('grip') || state.gripWeak.includes('grip_support')) fails = Math.max(fails, 1);
    if (fails > 3) fails = 3;
    return fails;
  }, [state.gripHoldSec, state.pinchHoldSec, state.axleHoldSec, state.gripWeak]);

  const axialOverload = useMemo(() => {
    const hasHeavy = (parseFloat(state.yokeKg) || 0) > 250 || (parseFloat(state.stoneKg) || 0) > 120;
    const hasMany = weakPoints.includes('core') || state.gripWeak.includes('core');
    return hasHeavy || hasMany;
  }, [state.yokeKg, state.stoneKg, weakPoints, state.gripWeak]);

  const scoring = useMemo(() => scoreSM({
    weakCount: weakPoints.length,
    asymmetryPct: asymmetry?.diff ?? null,
    carrySwayCm: swayCm,
    swayDeviation: null,
    vbtLossPct: vbtLoss?.lossPct ?? null,
    mobilityFails: ohs.failed,
    gripFails: gripFails || null,
    axialOverload,
    conditioningFail: state.conditioningFail || state.gripWeak.includes('conditioning') || false,
    acwrZone: acwr ? (acwr as { zone?: string }).zone ?? null : null,
    hasVideo: !!swayCm,
    hasVbt: !!vbtLoss,
    hasMobility: ohs.failed !== 6,
    hasGrip: gripFails > 0 || !!state.gripHoldSec,
  }), [weakPoints.length, asymmetry, swayCm, vbtLoss, ohs.failed, gripFails, axialOverload, state.conditioningFail, state.gripWeak, state.gripHoldSec, acwr]);

  const score = scoring.score;
  const level = scoring.level;

  const limiterForPhase = useMemo(() => {
    const wp = smWeakPoints[0];
    if (!wp) return [];
    let cat = 'speed_strength';
    if (['yoke_pickup','farmers_pickup','stone_off_floor','log_clean'].includes(wp)) cat = 'start_specific';
    else if (['yoke_walk','farmers_carry','stone_load','log_lockout','yoke_turn'].includes(wp)) cat = 'stabilization';
    else if (['log_dip','log_drive'].includes(wp)) cat = 'speed_strength';
    else if (['farmers_grip','grip_support'].includes(wp)) cat = 'grip_stiffness';
    else if (['core_brace'].includes(wp)) cat = 'stabilization';
    else if (wp === 'conditioning') cat = 'endurance_profile';
    return LIMITER_OPTIONS.filter(o => o.category === cat as any).slice(0, 2);
  }, [smWeakPoints]);

  const contest = useMemo(() => {
    const id = state.contestId;
    if (!id) return null;
    return (CONTEST_PRESETS as any)[id] || null;
  }, [state.contestId]);

  const passportResult = useMemo(() => {
    const h = parseFloat(state.platformHeightCm);
    const yW = parseFloat(state.yokeKg);
    const sW = parseFloat(state.stoneKg);
    const fW = parseFloat(state.farmersKg);
    const lW = parseFloat(state.logKg);
    const diam = parseFloat(state.diameterCm);
    const errs: string[] = [];
    const warns: string[] = [];
    if (Number.isFinite(yW) && yW) { const r = validatePassport('yoke_walk', { weight: yW, distanceM: 20, timeCapS: 60, turn: state.turnNeeded }); errs.push(...r.errors); warns.push(...r.warnings); }
    if (Number.isFinite(sW) && sW) { const r = validatePassport('atlas_stone_load', { weight: sW, heightCm: Number.isFinite(h) ? h : 140, tacky: state.tackyUsed }); errs.push(...r.errors); warns.push(...r.warnings); }
    if (Number.isFinite(fW) && fW) { const r = validatePassport('farmers_walk_heavy', { weight: fW, distanceM: 40 }); errs.push(...r.errors); warns.push(...r.warnings); }
    if (Number.isFinite(lW) && lW) { const r = validatePassport('log_press', { weight: lW, diameterCm: Number.isFinite(diam) ? diam : undefined }); errs.push(...r.errors); warns.push(...r.warnings); }
    if (state.surface && state.surface !== 'не выбрано') warns.push(`покрытие: ${state.surface}`);
    if (contest && contest.events?.length) { const cr = validateContestPassports(contest as any); errs.push(...cr.errors); warns.push(...cr.warnings); }
    return { errors: errs.slice(0,3), warnings: warns.slice(0,3) };
  }, [state.yokeKg, state.stoneKg, state.farmersKg, state.logKg, state.diameterCm, state.surface, state.platformHeightCm, state.tackyUsed, state.turnNeeded, contest]);

  const axialProgress = useMemo(() => {
    const lm = getStrong('intermediate', 'carry');
    const mrv = lm?.mrv ?? 380;
    const curM = (parseFloat(state.yokeKg) > 0 ? 20 : 0) + (parseFloat(state.farmersKg) > 0 ? 40 : 0);
    const pct = mrv ? Math.min(100, Math.round((curM / mrv) * 100)) : 0;
    return { curM, mrv, pct };
  }, [state.yokeKg, state.farmersKg]);

  const enodeCorrected = useMemo(() => swayCm != null ? correctEnodeByVariable(swayCm, 'xLoop') : null, [swayCm]);

  // ── SM PRO: физика переноски/камня + симулятор + попытки + причины/ранжир/спек + hold/anthro/safety ──
  const bwKg = useMemo(() => { const v = parseFloat(state.bodyweightKg); return Number.isFinite(v) && v > 0 ? v : null; }, [state.bodyweightKg]);
  const carryPhys = useMemo(() => {
    const yW = parseFloat(state.yokeKg);
    if (!Number.isFinite(yW) || !yW || bwKg == null) return null;
    return carryPhysics({ loadKg: yW, bodyweightKg: bwKg, type: 'yoke', distanceM: 20 });
  }, [state.yokeKg, bwKg]);
  const stoneMom = useMemo(() => {
    const sW = parseFloat(state.stoneKg);
    if (!Number.isFinite(sW) || !sW) return null;
    const diam = parseFloat(state.diameterCm);
    const h = parseFloat(state.platformHeightCm);
    const athleteH = state.anthroHeight ? parseFloat(state.anthroHeight) : NaN;
    return stoneMoment({
      loadKg: sW,
      diameterCm: Number.isFinite(diam) ? diam : 40,
      torsoAngleDeg: 45,
      heightCm: Number.isFinite(h) ? h : 140,
      athleteHeightCm: Number.isFinite(athleteH) && athleteH > 0 ? athleteH : 178,
    });
  }, [state.stoneKg, state.diameterCm, state.platformHeightCm, state.anthroHeight]);
  const workMaxForSim = useMemo(() => ({
    yokeWalk: parseFloat(state.yokeKg) || 0,
    farmersWalk: parseFloat(state.farmersKg) || 0,
    atlasStone: parseFloat(state.stoneKg) || 0,
    logPress: parseFloat(state.logKg) || 0,
    axlePress: parseFloat(state.axleKg) || 0,
  }), [state.yokeKg, state.farmersKg, state.stoneKg, state.logKg, state.axleKg]);
  const contestSim = useMemo(() => {
    if (!contest) return null;
    try { return simulateContest(contest as any, workMaxForSim as any, (state.strategy as any) || 'balanced'); } catch { return null; }
  }, [contest, workMaxForSim, state.strategy]);
  const attemptsBridge = useMemo(() => {
    try {
      return buildSMAttemptsForContest(state.contestId || null, {
        yokeKg: parseFloat(state.yokeKg) || null,
        farmersKg: parseFloat(state.farmersKg) || null,
        stoneKg: parseFloat(state.stoneKg) || null,
        logKg: parseFloat(state.logKg) || null,
        axleKg: parseFloat(state.axleKg) || null,
      }, (state.strategy as any) || 'balanced', contest as any);
    } catch { return null; }
  }, [state.contestId, state.yokeKg, state.farmersKg, state.stoneKg, state.logKg, state.axleKg, state.strategy, contest]);
  // ── SM movement→причина: P3/P7-сигналы напрямую из стейта (мемы диагнозов ниже — TDZ) ──
  const movementCauseSignals = (() => {
    let gripLimitsCarry: boolean | null = null;
    let ybtAntAsymCm: number | null = null;
    try {
      gripLimitsCarry = diagnoseGripCarry({
        farmersHoldSec: parseFloat(state.farmersHoldSec) > 0 ? parseFloat(state.farmersHoldSec) : null,
        runTimeSec: parseFloat(state.gripRunSec) > 0 ? parseFloat(state.gripRunSec) : null,
        dropsPerRun: state.gripDrops !== '' && Number.isFinite(parseFloat(state.gripDrops)) && parseFloat(state.gripDrops) >= 0 ? parseFloat(state.gripDrops) : null,
        pickupMs: parseFloat(state.pickupMs) > 0 ? parseFloat(state.pickupMs) : null,
      })?.gripLimitsCarry ?? null;
    } catch { /* noop */ }
    let ybtUqAsymCm: number | null = null;
    try {
      const ybt = diagnoseYBT({
        antLeftCm: parseFloat(state.ybtAntL) > 0 ? parseFloat(state.ybtAntL) : null,
        antRightCm: parseFloat(state.ybtAntR) > 0 ? parseFloat(state.ybtAntR) : null,
        uqLeftCm: parseFloat(state.ybtUqL) > 0 ? parseFloat(state.ybtUqL) : null,
        uqRightCm: parseFloat(state.ybtUqR) > 0 ? parseFloat(state.ybtUqR) : null,
      });
      ybtAntAsymCm = ybt?.antAsymCm ?? null;
      ybtUqAsymCm = ybt?.uqAsymCm ?? null;
    } catch { /* noop */ }
    return { gripLimitsCarry, ybtAntAsymCm, ybtUqAsymCm };
  })();
  const smCauses = useMemo(() => smWeakPoints.map((wp) => {
    const liftKey = smLiftKeyForWeakPoint(wp as string);
    return diagnoseSMWeakCause({
      zone: wp as any,
      factSetsPerWeek: (weeklySetsByLift as Record<string, number>)[liftKey] ?? null,
      e1rmDeltaPct: diaryWeaks.find((d) => String(d.lift).toLowerCase().includes(String(wp).split('_')[0]))?.deltaPct ?? null,
      e1rmSessions: 2,
      acwrZone: acwr ? (acwr as { zone?: string }).zone ?? null : null,
      vbtLossPct: vbtLoss?.lossPct ?? null,
      ohsFailed: ohs.failed,
      gripFails,
      swayCm,
      asymmetryPct: asymmetry?.diff ?? null,
      gripLimitsCarry: movementCauseSignals.gripLimitsCarry,
      ybtAntAsymCm: movementCauseSignals.ybtAntAsymCm,
      ybtUqAsymCm: movementCauseSignals.ybtUqAsymCm,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [smWeakPoints, diaryWeaks, acwr, vbtLoss, ohs.failed, gripFails, swayCm, asymmetry, weeklySetsByLift, state.farmersHoldSec, state.gripRunSec, state.gripDrops, state.pickupMs, state.ybtAntL, state.ybtAntR, state.ybtPmL, state.ybtPmR, state.ybtPlL, state.ybtPlR, state.ybtLegLen, state.ybtUqL, state.ybtUqR]);
  const smProfileMobility = useMemo(() => {
    try {
      const raw = localStorage.getItem('he_profile_v2');
      const p = raw ? JSON.parse(raw) : null;
      return (
        p?.settings?.training?.mobilityRestrictions ||
        p?.settings?.health?.mobilityRestrictions ||
        p?.training?.mobilityRestrictions ||
        p?.health?.mobilityRestrictions ||
        []
      ) as string[];
    } catch { return [] as string[]; }
  }, [profileTick]);
  // D2: фильтры подбора коррекции (уровень/зал/усталость + mobility профиля) — пусто = без фильтров
  const smCorrFilter = useMemo(() => ({
    level: state.corrLevel || 'intermediate',
    equipment: state.corrEquipment,
    fatigueSensitive: state.corrFatigue,
    mobilityRestrictions: smProfileMobility,
  }), [state.corrLevel, state.corrEquipment, state.corrFatigue, smProfileMobility]);
  const smRankTop = useMemo(() => {
    const wp = smWeakPoints[0] as any;
    if (!wp) return [];
    try {
      // P2-паритет: топ-1 строка сводки — из библиотеки (доза = карточке), не legacy-строки.
      const lib = rankCorrectionsForSMLibrary(wp, { cause: smCauses[0]?.cause ?? null, level: smCorrFilter.level, equipment: smCorrFilter.equipment, fatigueSensitive: smCorrFilter.fatigueSensitive, mobilityRestrictions: smCorrFilter.mobilityRestrictions });
      if (lib.length) return lib;
      return rankCorrectionsForSM(wp, { cause: smCauses[0]?.cause ?? null, level: smCorrFilter.level, equipment: smCorrFilter.equipment, fatigueSensitive: smCorrFilter.fatigueSensitive, mobilityRestrictions: smCorrFilter.mobilityRestrictions });
    } catch { return []; }
  }, [smWeakPoints, smCauses, smCorrFilter]);
  const smSpec = useMemo(() => {
    if (!smWeakPoints.length) return null;
    try { return buildSMSpecBlock({ weakPoints: smWeakPoints as any, weeks: parseInt(state.specWeeks) || 6 }); } catch { return null; }
  }, [smWeakPoints, state.specWeeks]);
  // ── SM corrective: структурированная коррекция (фаза → причина → топ-3 + сессия + волна) ──
  const smCauseByPhase = useMemo(() => {
    const m: Record<string, string> = {};
    smWeakPoints.forEach((wp, i) => { const c = (smCauses[i] as any)?.cause; if (c) m[wp] = c; });
    return m;
  }, [smWeakPoints, smCauses]);
  const smCorrTops = useMemo(() => {
    const out: Record<string, ReturnType<typeof correctivesForSMWeakPoint>> = {};
    for (const wp of smWeakPoints as string[]) {
      try { out[wp] = correctivesForSMWeakPoint(wp as any, { cause: (smCauseByPhase[wp] as any) ?? null, level: smCorrFilter.level, equipment: smCorrFilter.equipment, fatigueSensitive: smCorrFilter.fatigueSensitive, mobilityRestrictions: smCorrFilter.mobilityRestrictions }); } catch { out[wp] = []; }
    }
    return out;
  }, [smWeakPoints, smCauseByPhase, smCorrFilter]);
  const smCorrSession = useMemo(() => {
    try { return correctiveSessionForSM(smWeakPoints as any, smCauseByPhase as any, { level: smCorrFilter.level, equipment: smCorrFilter.equipment, fatigueSensitive: smCorrFilter.fatigueSensitive, mobilityRestrictions: smCorrFilter.mobilityRestrictions }); } catch { return []; }
  }, [smWeakPoints, smCauseByPhase, smCorrFilter]);
  const smCorrBlock = useMemo(() => {
    try { return correctiveBlockForSM(smWeakPoints as any, parseInt(state.specWeeks) || 6, smCauseByPhase as any, smCorrFilter.level, { equipment: smCorrFilter.equipment, fatigueSensitive: smCorrFilter.fatigueSensitive, mobilityRestrictions: smCorrFilter.mobilityRestrictions }); } catch { return []; }
  }, [smWeakPoints, state.specWeeks, smCauseByPhase, smCorrFilter]);
  const smCorrExport = useMemo(() => {
    try { return smCorrectiveExportLines(smWeakPoints as any, smCauseByPhase as any, { level: smCorrFilter.level, equipment: smCorrFilter.equipment, fatigueSensitive: smCorrFilter.fatigueSensitive, mobilityRestrictions: smCorrFilter.mobilityRestrictions }); } catch { return []; }
  }, [smWeakPoints, smCauseByPhase, smCorrFilter]);
  // ── Аудит текущего SM-плана (he_strength_sport_plan_v1) + инъекция/откат ──
  const smPlan = useMemo(() => {
    try {
      const raw = localStorage.getItem('he_strength_sport_plan_v1');
      if (!raw) return null;
      const j = JSON.parse(raw);
      return (j?.weeksData ? j : j?.plan?.weeksData ? j.plan : null) as any;
    } catch { return null; }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planNonce]);
  const smAudit = useMemo(() => { try { return auditSMPlan(smPlan); } catch { return null; } }, [smPlan]);
  // доза карточек (выбранное упражнение или top-1 каждой фазы) → протоколы инъекции
  const smCorrProtocols = useMemo(() => {
    const out: Record<string, { sets: number; reps: number; pct: number }> = {};
    for (const wp of smWeakPoints as string[]) {
      const list = ((smCorrTops as any)[wp] || []) as any[];
      const prefId = smPrefCorr[wp];
      const pick = (prefId && list.find((c) => c.id === prefId)) || list[0];
      const p = pick?.protocolAdj;
      if (p) out[wp] = { sets: p.sets, reps: p.reps, pct: p.pct };
    }
    return out;
  }, [smWeakPoints, smCorrTops, smPrefCorr]);
  // Фаза → чип-пара (группа/opt id) для «разобрать» из аудита
  const smOptByPhase = useMemo(() => {
    const m: Record<string, { group: 'pressWeak' | 'carryWeak' | 'loadWeak' | 'gripWeak'; id: string }> = {};
    for (const o of PRESS_OPTS) m[o.sm] = { group: 'pressWeak', id: o.id };
    for (const o of CARRY_OPTS) m[o.sm] = { group: 'carryWeak', id: o.id };
    for (const o of LOAD_OPTS) m[o.sm] = { group: 'loadWeak', id: o.id };
    for (const o of GRIP_OPTS) m[o.sm] = { group: 'gripWeak', id: o.id };
    return m;
  }, []);
  // ── SM corrective hints: замер → тег → топ-упражнение (sway/VBT/асимметрия/OHS) ──
  // (smMetricTags/smMetricTops — ниже, после movement-мемов: им нужны диагнозы P1–P8)
  const logDipDiag = useMemo(() => {
    const d = parseFloat(state.logDipCm);
    if (!Number.isFinite(d) || !d) return null;
    const t = state.logDipMs ? parseFloat(state.logDipMs) / 1000 : null;
    return diagnoseLogDip(d, t, bwKg, parseFloat(state.logKg) || null);
  }, [state.logDipCm, state.logDipMs, bwKg, state.logKg]);
  const holdDiag = useMemo(() => diagnoseSMHold({
    bodyweightKg: bwKg,
    deadliftKg: parseFloat(state.deadliftKg) || null,
    logHoldSec: state.logHoldSec ? parseFloat(state.logHoldSec) : null,
    farmersHoldSec: state.farmersHoldSec ? parseFloat(state.farmersHoldSec) : null,
    farmersHoldKg: parseFloat(state.farmersKg) || null,
    axleDohKg: state.axleDohKg ? parseFloat(state.axleDohKg) : null,
  }), [bwKg, state.deadliftKg, state.logHoldSec, state.farmersHoldSec, state.farmersKg, state.axleDohKg]);
  const anthroDiag = useMemo(() => diagnoseSMAnthro({
    heightCm: state.anthroHeight ? parseFloat(state.anthroHeight) : null,
    armSpanCm: state.anthroArmSpan ? parseFloat(state.anthroArmSpan) : null,
    platformCm: state.platformHeightCm ? parseFloat(state.platformHeightCm) : null,
  }), [state.anthroHeight, state.anthroArmSpan, state.platformHeightCm]);
  const gripAsymDiag = useMemo(() => diagnoseSMGripAsymmetry({
    leftKg: state.leftMax ? parseFloat(state.leftMax) : null,
    rightKg: state.rightMax ? parseFloat(state.rightMax) : null,
  }), [state.leftMax, state.rightMax]);
  const gripProfile = useMemo(() => {
    try { return loadSMGripProfile(); } catch { return null; }
  }, [state.pinchWidth, state.cocLevel, state.fatGripMm]);
  const gripFailsCal = useMemo(() => smGripFailsCalibrated({
    supportSec: state.gripHoldSec ? parseFloat(state.gripHoldSec) : null,
    pinchSec: state.pinchHoldSec ? parseFloat(state.pinchHoldSec) : null,
    crushSec: state.axleHoldSec ? parseFloat(state.axleHoldSec) : null,
  }, gripProfile), [state.gripHoldSec, state.pinchHoldSec, state.axleHoldSec, gripProfile]);
  const axialQuant = useMemo(() => axialMomentCheck({
    yokeKg: parseFloat(state.yokeKg) || null,
    bodyweightKg: bwKg,
    carryMeters: (parseFloat(state.yokeKg) > 0 ? 20 : 0) + (parseFloat(state.farmersKg) > 0 ? 40 : 0),
    stoneMomentNm: stoneMom?.momentNm ?? null,
    axialSets: (parseFloat(state.yokeKg) > 0 ? 6 : 0) + (parseFloat(state.farmersKg) > 0 ? 6 : 0),
  }), [state.yokeKg, state.farmersKg, bwKg, stoneMom]);
  const bicepsWarn = useMemo(() => {
    const out: string[] = [];
    const c1 = heazlewoodCheck({ eventId: 'atlas_stone_load', armsBent: state.armsBent || undefined, loadPct: 95 });
    out.push(...c1.warnings);
    const mg = mixedGripCheck(state.mixGrip, 'axle_deadlift');
    if (mg) out.push(mg);
    return out.slice(0, 3);
  }, [state.armsBent, state.mixGrip]);
  // Wave-0 Э0.4: нонс восстановления из бэкапа — перечитывает мемы, читающие SM-ключи из стора.
  const [smDataNonce, setSmDataNonce] = useState(0);
  const smProgressHist = useMemo(() => { try { return loadSMProgress(); } catch { return []; } }, [smDataNonce]);
  const smTrend = useMemo(() => { try { return smProgressTrend(smProgressHist); } catch { return null; } }, [smProgressHist]);
  const SM_OHS_HIST_KEY = 'he_sm_ohs_hist_v1';
  const smOhsHist = useMemo(() => {
    try {
      const raw = localStorage.getItem(SM_OHS_HIST_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch { return []; }
  }, [ohs.totalScore, ohs.failed, smDataNonce]);
  const smOhsTrend = useMemo(() => { try { return ohsScoreTrend(smOhsHist); } catch { return null; } }, [smOhsHist]);
  const smStoreBytes = useMemo(() => { try { return smStorageBytes(); } catch { return { total: 0, byKey: {} }; } }, [state.lvpResult, smDataNonce]);
  const smLvpStored = useMemo(() => {
    try { return loadSMLVPProfile(smLvpLiftFor(state.lvpLift) || state.lvpLift); } catch { return null; }
  }, [state.lvpLift, state.lvpResult, smDataNonce]);

  // ── SM PRO2: диаметр лога + пол + фазы + бицепс + холд + формат ──
  const logDiamCm = useMemo(() => {
    const v = parseFloat(state.diameterCm);
    return Number.isFinite(v) && v > 0 ? v : null;
  }, [state.diameterCm]);
  const logDiamCls = useMemo(() => logDiameterClass(logDiamCm), [logDiamCm]);
  const profileSex = useMemo(() => {
    try {
      const raw = localStorage.getItem('he_profile_v2');
      const p = raw ? JSON.parse(raw) : null;
      return (p?.personal?.sex ?? p?.settings?.personal?.sex ?? null) as string | null;
    } catch { return null; }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profileTick]);
  const athleteSex = useMemo(() => resolveAthleteSex(state.poseSex, profileSex), [state.poseSex, profileSex]);
  const numOrNull = (s: string): number | null => {
    const v = parseFloat(s);
    return Number.isFinite(v) && v > 0 ? v : null;
  };
  const farmersClass = useMemo(() => smFarmersWeightClass(numOrNull(state.farmersKg), athleteSex), [state.farmersKg, athleteSex]);
  const scaledLogAttempts = useMemo(() => {
    const pm = parseFloat(state.logKg);
    if (!Number.isFinite(pm) || !pm || logDiamCm == null) return null;
    try {
      const a = smAttemptsFor(pm, (state.strategy as never) || ('balanced' as never), 2.5);
      return {
        opener: scaleLogAttempt(a.opener, logDiamCm),
        second: scaleLogAttempt(a.second, logDiamCm),
        third: scaleLogAttempt(a.third, logDiamCm),
      };
    } catch { return null; }
  }, [state.logKg, state.strategy, logDiamCm]);
  const stonePhase = useMemo(() => diagnoseStonePhaseTiming({
    pull1S: numOrNull(state.stonePull1S),
    lapS: numOrNull(state.stoneLapS),
    pull2S: numOrNull(state.stonePull2S),
    sex: athleteSex,
    gripS: numOrNull(state.stoneGripS),
    zeroLap: state.stoneZeroLap || null,
    pull2Style: state.stonePull2Style || null,
    workPct: numOrNull(state.workPct),
    isPeakWeek: state.stonePeakWeek || null,
    cessationDays: numOrNull(state.daysToStart),
  }), [state.stonePull1S, state.stoneLapS, state.stonePull2S, athleteSex, state.stoneGripS, state.stoneZeroLap, state.stonePull2Style, state.workPct, state.stonePeakWeek, state.daysToStart]);
  const sexStonePull = useMemo(() => diagnoseStoneSecondPullForSex(
    numOrNull(state.stonePull2S), athleteSex,
  ), [state.stonePull2S, athleteSex]);
  const carrySplitDiag = useMemo(() => diagnoseCarrySplits([
    numOrNull(state.carrySplit1S), numOrNull(state.carrySplit2S), numOrNull(state.carrySplit3S),
  ]), [state.carrySplit1S, state.carrySplit2S, state.carrySplit3S]);
  // ── SM movement P1–P7: чистые мемы поверх новых движков ──
  const stoneLapDiag = useMemo(() => diagnoseStoneLap({
    lapS: numOrNull(state.stoneLapS), zeroLap: state.stoneZeroLap || null,
  }), [state.stoneLapS, state.stoneZeroLap]);
  const stoneFatigueDiag = useMemo(() => diagnoseStoneRepFatigue(
    { pull1S: numOrNull(state.stonePull1S), lapS: numOrNull(state.stoneLapS), pull2S: numOrNull(state.stonePull2S) },
    { pull1S: numOrNull(state.stoneRepLatePull1S), lapS: numOrNull(state.stoneRepLateLapS), pull2S: numOrNull(state.stoneRepLatePull2S) },
  ), [state.stonePull1S, state.stoneLapS, state.stonePull2S, state.stoneRepLatePull1S, state.stoneRepLateLapS, state.stoneRepLatePull2S]);
  const carryLocoDiag = useMemo(() => diagnoseCarryLocomotion({
    kind: (parseFloat(state.yokeKg) || 0) > 0 ? 'yoke' : 'farmers',
    strideLengthM: numOrNull(state.strideLengthM),
    strideRateHz: numOrNull(state.strideRateHz),
    stanceS: numOrNull(state.stanceS),
    loadKg: numOrNull(state.yokeKg) ?? numOrNull(state.farmersKg),
    bodyweightKg: bwKg,
    // факт текущего заступа; фолбэк — лучший прогресс (совместимость старых сторов)
    split20mS: numOrNull(state.run20mS) ?? numOrNull(state.progYoke20m),
  }), [state.yokeKg, state.farmersKg, state.strideLengthM, state.strideRateHz, state.stanceS, state.run20mS, state.progYoke20m, bwKg]);
  const carryTurnDiag = useMemo(() => diagnoseCarryTurn(
    numOrNull(state.carryTurnS), state.turnDrop || null,
  ), [state.carryTurnS, state.turnDrop]);
  const gripCarryDiag = useMemo(() => diagnoseGripCarry({
    farmersHoldSec: numOrNull(state.farmersHoldSec),
    runTimeSec: numOrNull(state.gripRunSec),
    dropsPerRun: state.gripDrops !== '' && Number.isFinite(parseFloat(state.gripDrops)) && parseFloat(state.gripDrops) >= 0 ? parseFloat(state.gripDrops) : null,
    pickupMs: numOrNull(state.pickupMs),
  }), [state.farmersHoldSec, state.gripRunSec, state.gripDrops, state.pickupMs]);
  const logWindowDiag = useMemo(() => diagnoseLogWindow(
    logDiamCm, numOrNull(state.logDipCm),
  ), [logDiamCm, state.logDipCm]);
  const tyreDiag = useMemo(() => diagnoseTyreSecondPull({
    secondPullS: numOrNull(state.tyrePull2S),
  }), [state.tyrePull2S]);
  const suitcaseDiag = useMemo(() => diagnoseSuitcase({
    leftS: numOrNull(state.suitcaseLeftS), rightS: numOrNull(state.suitcaseRightS),
  }), [state.suitcaseLeftS, state.suitcaseRightS]);
  const ybtDiag = useMemo(() => diagnoseYBT({
    antLeftCm: numOrNull(state.ybtAntL), antRightCm: numOrNull(state.ybtAntR),
    legLengthCm: numOrNull(state.ybtLegLen),
    pmLeftCm: numOrNull(state.ybtPmL), pmRightCm: numOrNull(state.ybtPmR),
    plLeftCm: numOrNull(state.ybtPlL), plRightCm: numOrNull(state.ybtPlR),
    uqLeftCm: numOrNull(state.ybtUqL), uqRightCm: numOrNull(state.ybtUqR),
  }), [state.ybtAntL, state.ybtAntR, state.ybtLegLen, state.ybtPmL, state.ybtPmR, state.ybtPlL, state.ybtPlR, state.ybtUqL, state.ybtUqR]);
  const sideHopDiag = useMemo(() => diagnoseSideHop(
    numOrNull(state.sideHop), ybtDiag?.antAsymCm ?? null,
  ), [state.sideHop, ybtDiag]);
  // ── SM movement P1–P8: строки в экспорт (только заполненное, иначе null) ──
  const movementExportLines = useMemo(() => {
    const out: string[] = [];
    if (stoneLapDiag) out.push(stoneLapDiag.text);
    if (stoneFatigueDiag) out.push(...stoneFatigueDiag.lines);
    if (carryLocoDiag) out.push(...carryLocoDiag.lines);
    if (carryTurnDiag) out.push(carryTurnDiag.text);
    if (gripCarryDiag) out.push(...gripCarryDiag.lines);
    if (logWindowDiag) out.push(logWindowDiag.text);
    if (tyreDiag) out.push(`${tyreDiag.text} · ${SM_TYRE_CORRECTIVES[0].target} (${SM_TYRE_CORRECTIVES[0].protocol})`);
    if (suitcaseDiag) out.push(suitcaseDiag.text);
    if (ybtDiag) out.push(...ybtDiag.lines);
    if (sideHopDiag) out.push(sideHopDiag.text);
    return out.length ? out : null;
  }, [stoneLapDiag, stoneFatigueDiag, carryLocoDiag, carryTurnDiag, gripCarryDiag, logWindowDiag, tyreDiag, suitcaseDiag, ybtDiag, sideHopDiag]);
  // ── SM corrective hints: movement-метрики → теги → топ-упражнение (мемы выше, TDZ-ок) ──
  const smMetricTags = useMemo(() => {
    try {
      return smTagsForMetrics({
        swayCm,
        vbtLossPct: vbtLoss?.lossPct ?? null,
        asymmetryPct: asymmetry?.diff ?? null,
        ohsFailed: ohs.failed,
        stoneLapS: numOrNull(state.stoneLapS),
        stoneZeroLap: state.stoneZeroLap || null,
        carryTurnS: numOrNull(state.carryTurnS),
        turnDrop: state.turnDrop || null,
        gripLimitsCarry: gripCarryDiag?.gripLimitsCarry ?? null,
        logDipOutOfWindow: logWindowDiag ? logWindowDiag.verdict !== 'ok' : null,
        tyreSecondPullS: numOrNull(state.tyrePull2S),
        suitcaseAsymPct: suitcaseDiag?.asymmetryPct ?? null,
        ybtAntAsymCm: ybtDiag?.antAsymCm ?? null,
        ybtUqAsymCm: ybtDiag?.uqAsymCm ?? null,
      });
    } catch { return []; }
  }, [swayCm, vbtLoss, asymmetry, ohs.failed, state.stoneLapS, state.stoneZeroLap, state.carryTurnS, state.turnDrop, gripCarryDiag, logWindowDiag, state.tyrePull2S, suitcaseDiag, ybtDiag]);
  const smMetricTops = useMemo(() => {
    const out: Array<{ tag: string; name: string; dose: string }> = [];
    for (const tag of smMetricTags.slice(0, 4)) {
      try {
        const top = correctivesForSMWeakPoint(tag as any, { cause: (smCauseByPhase as Record<string, any>)[tag] ?? null, level: smCorrFilter.level, equipment: smCorrFilter.equipment, fatigueSensitive: smCorrFilter.fatigueSensitive, mobilityRestrictions: smCorrFilter.mobilityRestrictions });
        const c = top[0];
        if (c) out.push({ tag, name: c.target, dose: `${c.protocolAdj.sets}×${c.protocolAdj.reps} @${c.protocolAdj.pct}%` });
      } catch { /* noop */ }
    }
    return out;
  }, [smMetricTags, smCauseByPhase, smCorrFilter]);
  // P1: замер → теги ошибок (RU-словарь) → топ-упражнения (мемы выше — TDZ-ок)
  const smErrTags = useMemo(() => {
    try {
      return smErrorTagsForMetrics({
        swayCm,
        vbtLossPct: vbtLoss?.lossPct ?? null,
        asymmetryPct: asymmetry?.diff ?? null,
        ohsFailed: ohs.failed,
        stoneLapS: numOrNull(state.stoneLapS),
        stoneZeroLap: state.stoneZeroLap || null,
        carryTurnS: numOrNull(state.carryTurnS),
        turnDrop: state.turnDrop || null,
        gripLimitsCarry: gripCarryDiag?.gripLimitsCarry ?? null,
        logDipOutOfWindow: logWindowDiag ? logWindowDiag.verdict !== 'ok' : null,
        tyreSecondPullS: numOrNull(state.tyrePull2S),
        suitcaseAsymPct: suitcaseDiag?.asymmetryPct ?? null,
        ybtAntAsymCm: ybtDiag?.antAsymCm ?? null,
      });
    } catch { return { tags: [], text: null } as { tags: never[]; text: null }; }
  }, [swayCm, vbtLoss, asymmetry, ohs.failed, state.stoneLapS, state.stoneZeroLap, state.carryTurnS, state.turnDrop, gripCarryDiag, logWindowDiag, state.tyrePull2S, suitcaseDiag, ybtDiag]);
  const bicepsRisk = useMemo(() => scoreSMBicepsRisk({
    stonePlanned: (parseFloat(state.stoneKg) || 0) > 0,
    mixedGrip: state.mixGrip === 'mixed',
    intensityPct: numOrNull(state.workPct),
    armsBent: state.armsBent,
    gripFails,
    historyBiceps: state.bicepsHistory,
  }), [state.stoneKg, state.mixGrip, state.workPct, state.armsBent, gripFails, state.bicepsHistory]);
  const holdEventDiag = useMemo(() => {
    const dRaw = parseFloat(state.medleyDrops);
    const drops = state.medleyDrops !== '' && Number.isFinite(dRaw) && dRaw >= 0 ? dRaw : null;
    return diagnoseSMHoldEvent({
      herculesSec: numOrNull(state.herculesSec),
      herculesKg: numOrNull(state.herculesKg),
      medleyDrops: drops,
    });
  }, [state.herculesSec, state.herculesKg, state.medleyDrops]);
  const formatPlan = useMemo(() => {
    try {
      return buildSMFormatPlan({
        format: state.eventFormat,
        pmKg: numOrNull(state.logKg),
        strategy: (state.strategy as never) || ('balanced' as never),
        heightFromM: numOrNull(state.platformHeightCm) != null ? (parseFloat(state.platformHeightCm) / 100) : null,
      });
    } catch { return null; }
  }, [state.eventFormat, state.logKg, state.strategy, state.platformHeightCm]);

  const toggle = (key: keyof Pick<SMState, 'pressWeak'|'carryWeak'|'loadWeak'|'gripWeak'>, id: string) => {
    setState(s => {
      const arr = (s as any)[key] as string[];
      const has = arr.includes(id);
      const next = has ? arr.filter(x=>x!==id) : [...arr, id].slice(0,2);
      return { ...s, [key]: next };
    });
  };

  const applyToConstructor = () => {
    if (weakPoints.length===0) {
      setToast('Слабые зоны не выбраны');
      setTimeout(()=>setToast(''),2500);
      return;
    }
    const biomechDetails = smWeakPoints.map(wp => diagnoseSMWeakPoint(wp as any)).filter(Boolean);
    // synthetic contest wiring for platform/turn when no preset selected
    let effectiveContest: any = contest;
    if (!effectiveContest && (state.platformHeightCm || state.turnNeeded)) {
      const h = state.platformHeightCm ? parseFloat(state.platformHeightCm) : 140;
      effectiveContest = {
        name: 'Кастом (платформа/разворот)',
        events: [
          { id: 'atlas_stone_load', format: 'loading_race', weight: parseFloat(state.stoneKg) || 120, heightCm: Number.isFinite(h) ? h : 140 },
          { id: 'yoke_walk', format: 'medley_distance', weight: parseFloat(state.yokeKg) || 300, distanceM: 20, timeCapS: 60, turn: !!state.turnNeeded },
          { id: 'farmers_walk_heavy', format: 'medley_distance', weight: parseFloat(state.farmersKg) || 120, distanceM: 40, timeCapS: 75, turn: !!state.turnNeeded },
        ],
      };
    } else if (effectiveContest) {
      if (state.turnNeeded) {
        effectiveContest = { ...effectiveContest, events: effectiveContest.events.map((e: any) => ['yoke_walk','farmers_walk_heavy','frame_carry'].includes(e.id) ? { ...e, turn: true } : e) };
      }
      if (state.platformHeightCm) {
        const h = parseFloat(state.platformHeightCm);
        if (Number.isFinite(h)) effectiveContest = { ...effectiveContest, events: effectiveContest.events.map((e: any) => ['atlas_stone_load','atlas_stone_over_bar','sandbag_over_bar'].includes(e.id) ? { ...e, heightCm: h } : e) };
      }
    }
    // VBT history for builder (per-lift)
    const velocityHistory: Record<string, number[]> = {};
    if (state.vbtYokeBest && state.vbtYokeLast) velocityHistory['yoke_walk'] = [parseFloat(state.vbtYokeBest), parseFloat(state.vbtYokeLast)];
    if (state.vbtStoneBest && state.vbtStoneLast) velocityHistory['atlas_stone_load'] = [parseFloat(state.vbtStoneBest), parseFloat(state.vbtStoneLast)];
    if (state.vbtLogBest && state.vbtLogLast) velocityHistory['log_press'] = [parseFloat(state.vbtLogBest), parseFloat(state.vbtLogLast)];
    const data: any = {
      groups: weakPoints,
      smWeakPoints,
      weakPoints,
      wlWeakPoints: weakPoints,
      smContest: effectiveContest || contest || (CONTEST_PRESETS as any)[Object.keys(CONTEST_PRESETS)[0]],
      contest: effectiveContest || contest,
      platformHeightCm: state.platformHeightCm ? parseFloat(state.platformHeightCm) : null,
      tackyUsed: state.tackyUsed,
      turnNeeded: state.turnNeeded,
      strategy: state.strategy,
      swayCm,
      sway: swayDiag?.text ?? null,
      vbt: vbtLoss ? `${vbtLoss.lossPct}%` : null,
      vbtLossPct: vbtLoss?.lossPct ?? null,
      velocityLossPct: vbtLoss?.lossPct ?? null,
      velocityHistory: Object.keys(velocityHistory).length ? velocityHistory : undefined,
      score, level, verification: scoring.verification,
      diagnosticLevel: level,
      biomech: biomechDetails,
      smBiomech: biomechDetails,
      ohs: { totalScore: ohs.totalScore, failed: ohs.failed },
      gripFails,
      gripFailsCalibrated: gripFailsCal,
      asymmetry: asymmetry?.diff ?? null,
      gripAsymmetry: gripAsymDiag,
      hold: holdDiag,
      anthro: anthroDiag,
      conditioning: smCondSessionFor({ conditioningFail: state.conditioningFail || state.gripWeak.includes('conditioning'), mhvDecrementPct: vbtLoss?.lossPct ?? null }),
      causes: smCauses,
      rankTop: smRankTop,
      specBlock: smSpec,
      smCorrections: smCorrExport,
      correctiveSession: smCorrSession.map((c) => ({ id: c.id, phase: c.phase, kind: c.kind, sets: c.protocolAdj.sets, reps: c.protocolAdj.reps, pct: c.protocolAdj.pct, cue: c.cues[0], source: c.source })),
      correctiveBlock: smCorrBlock,
      // SM-C3: + причины + детальные строки (мост как TA-C9: trim/дедуп/кап в приёмнике)
      smPreferredCorr: Object.keys(smPrefCorr).length ? smPrefCorr : null,
      // O2: фильтры зала хаба — приёмник отдаёт им приоритет над своими (показано = вставится)
      smCorrEquipment: state.corrEquipment.length ? state.corrEquipment : null,
      smWeakCauses: Object.keys(smCauseByPhase).length ? smCauseByPhase : null,
      smCorrectiveDetail: smCorrSession.length ? smCorrSession.map((c) => `${c.target} — ${c.protocolAdj.sets}×${c.protocolAdj.reps} @${c.protocolAdj.pct}% · ${c.cues[0]}`.slice(0, 160)).slice(0, 9) : null,
      // SM-C5 + movement P6: слабая сторона при асимметрии ≥7% — хват (grip L/R)
      // + фермер-керри (чемодан L/R); добивка +1 сет в план
      smUnilateral: (() => {
        const out: Record<string, string> = {};
        if (asymmetry && asymmetry.isAsym) {
          const grips = (smWeakPoints as string[]).filter((wp) => wp === 'farmers_grip' || wp === 'grip_support');
          for (const wp of grips) out[wp] = asymmetry.weaker;
        }
        if (suitcaseDiag && suitcaseDiag.verdict !== 'ok' && suitcaseDiag.weakSide
          && (smWeakPoints as string[]).includes('farmers_carry')) {
          out['farmers_carry'] = suitcaseDiag.weakSide;
        }
        return Object.keys(out).length ? out : null;
      })(),
      // SM-C6: понедельные сеты волны коррекции (3-3-4-4-4-4-3-3)
      smWaveSets: smCorrBlock.length ? smCorrBlock.map((w) => w.sets).slice(0, 12) : null,
      contestSim,
      attempts: attemptsBridge,
      carryPhysics: carryPhys,
      stoneMoment: stoneMom,
      axialQuant,
      logDip: logDipDiag,
      lvp: smLvpStored,
      weakPointsSM: smWeakPoints,
      logDiameter: logDiamCls ? { cm: logDiamCm, cls: logDiamCls, scaledLogAttempts } : null,
      athleteSex,
      phaseTiming: { stone: stonePhase, carry: carrySplitDiag, sexStonePull },
      stoneFivePhase: { gripS: state.stoneGripS || null, zeroLap: state.stoneZeroLap, pull2Style: state.stonePull2Style || null, peakWeek: state.stonePeakWeek, daysToStart: state.daysToStart || null },
      yMaxCm: state.yMaxCm ? parseFloat(state.yMaxCm) : null,
      farmersClass,
      axialBreakdown: axialQuant.breakdown,
      weeklySetsByLift,
      bicepsRisk: { score: bicepsRisk.score, level: bicepsRisk.level, gate: bicepsRisk.gate, lines: bicepsRisk.lines },
      holdEvent: holdEventDiag,
      eventFormat: state.eventFormat,
      formatPlan,
      autoAngles,
    };
    applyToPlanner({
      kind: 'weakpoints',
      label: `Стронг диагностика: ${weakPoints.join(', ')}`,
      data,
      source: 'intellectual',
    });
    setToast(`Применено в Стронг-конструктор: ${weakPoints.join(', ')} (score ${score})`);
    setTimeout(()=>setToast(''),3000);
    try {
      window.dispatchEvent(new CustomEvent('planning-track-open', { detail: 'strength' } as any));
      localStorage.setItem('he_training_planning_track', 'strength');
      localStorage.setItem('he_strength_sport_mode', 'strongman');
    } catch {}
  };

  const handleLvpFit = () => {
    const v = (s: string): number | null => {
      const n = parseFloat(s);
      return Number.isFinite(n) && n > 0.15 ? n : null;
    };
    const pts = smLvpPointsFromRamp(v(state.lvp50) ?? NaN, v(state.lvp65) ?? NaN, v(state.lvp75) ?? NaN, v(state.lvp90) ?? NaN);
    if (!pts) { setToast('LVP: нужно ≥3 точек 50/65/75/90%'); setTimeout(() => setToast(''), 2000); return; }
    const lift = smLvpLiftFor(state.lvpLift) || state.lvpLift;
    const { calibrateSMLVP: fit } = { calibrateSMLVP: calibrateSMLVP };
    const prof = fit(lift, pts.map((p, i) => ({ ...p, loadKg: undefined })));
    if (!prof) { setToast('LVP не сошёлся — скорость должна падать с весом'); setTimeout(() => setToast(''), 2500); return; }
    // Wave-0 Э0.4: раньше запись была в пустом catch, а тост «LVP …» показывался ВСЕГДА —
    // то есть калибровка могла потеряться (квота), а пользователь видел успех. Теперь честно.
    let lvpSaved = false;
    try { lvpSaved = saveSMLVPProfile(prof); } catch { lvpSaved = false; }
    setState((s) => ({ ...s, lvpResult: `r² ${prof.r2} ${prof.valid ? 'valid' : 'проверь'} · slope ${prof.slope}` }));
    setToast(lvpSaved
      ? `LVP ${lift}: r² ${prof.r2}${prof.valid ? '' : ' — проверь измерения'}`
      : `LVP ${lift} посчитан (r² ${prof.r2}), но НЕ сохранён — хранилище переполнено`);
    setTimeout(() => setToast(''), 3000);
  };

  const handleSaveProgress = () => {
    const today = localIsoDate();
    const entry = {
      date: today,
      bodyweightKg: parseFloat(state.progBw || state.bodyweightKg) || 0,
      yoke20mS: state.progYoke20m ? parseFloat(state.progYoke20m) : null,
      farmers40mS: state.progFarmers40m ? parseFloat(state.progFarmers40m) : null,
      logKg: state.progLogMax ? parseFloat(state.progLogMax) : null,
      stoneLadderKg: state.progStoneLadder ? parseFloat(state.progStoneLadder) : null,
    };
    try {
      const hist = loadSMProgress();
      // saveSMProgress возвращает false при переполнении хранилища — прежний
      // `catch` был недостижим (функция не бросала) и «сохранено» врало.
      const ok = saveSMProgress(appendSMProgress(hist, entry as never));
      if (ok) setSmDataNonce((n) => n + 1);
      setToast(ok ? 'Прогресс сохранён (лимит 60)' : 'Прогресс НЕ сохранён — хранилище переполнено');
      setTimeout(() => setToast(''), ok ? 2000 : 3000);
    } catch {
      setToast('Прогресс не сохранён — хранилище переполнено');
      setTimeout(() => setToast(''), 3000);
    }
  };

  const handleSaveGripProfile = () => {
    try {
      const p = buildSMGripProfile({
        pinchWidth: (state.pinchWidth as never) || '3in',
        cocLevel: (state.cocLevel as never) || 'coc1_5',
        fatGripMm: parseInt(state.fatGripMm) || 50,
      });
      saveSMGripProfile(p);
      setSmDataNonce((n) => n + 1);
      setToast(`Профиль хвата: щипок ${p.pinchSec} сек / сдавливание ${p.crushSec} сек / опора ${p.supportSec} сек`);
      setTimeout(() => setToast(''), 2500);
    } catch { /* noop */ }
  };

  const handleSaveOHSSnap = () => {
    try {
      const today = localIsoDate();
      const raw = localStorage.getItem(SM_OHS_HIST_KEY);
      const hist = raw ? JSON.parse(raw) : [];
      const next = appendOHSSnapshot(hist, { date: today, score: ohs.totalScore, failed: ohs.failed, level: ohs.level });
      localStorage.setItem(SM_OHS_HIST_KEY, JSON.stringify(next));
      setSmDataNonce((n) => n + 1);
      const tr = ohsScoreTrend(next);
      setToast(`Снапшот приседа (OHS) ${ohs.totalScore}/6${tr && tr.n >= 2 ? ` · тренд ${tr.delta >= 0 ? '+' : ''}${tr.delta}` : ''}`);
      setTimeout(() => setToast(''), 2500);
    } catch { /* noop */ }
  };

  const handleSMBackup = async () => {
    try {
      const b = buildSMBackup();
      // АПК: downloadSMBackup кладёт Blob в <a download> и в WebView файл теряется
      // (см. core/apk-share.ts) — бэкап сохраняем через saveTextFileApk (Documents+Share).
      const o = await saveTextFileApk(
        `sm-backup-${localIsoDate()}.json`,
        JSON.stringify(b),
        'application/json;charset=utf-8',
      );
      setToast(`${shareOutcomeLabel(o)} · ${Object.keys(b.data).length}/${SM_STORAGE_KEYS.length} ключей · ${(smStoreBytes.total / 1024).toFixed(1)} КБ`);
      setTimeout(() => setToast(''), 2500);
    } catch { setToast('Бэкап не собран'); setTimeout(() => setToast(''), 2500); }
  };

  // Wave-0 Э0.4: бэкап без восстановления — ложное обещание («данные в безопасности», а вернуть
  // их из приложения нельзя; 116 полей хаба живут только в localStorage). `restoreSMBackup` в движке
  // был, но в UI не вызывался НОЛЬ раз. Теперь — рабочий импорт файла: форма валидируется
  // движком (только известные SM-ключи), пишем поштучно quota-safe, результат честно показываем.
  const handleSMRestore = (file: File) => {
    const done = (msg: string) => { setToast(msg); setTimeout(() => setToast(''), 4000); };
    const reader = new FileReader();
    reader.onerror = () => done('Не удалось прочитать файл');
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || ''));
        if (!isSMBackupShape(parsed)) { done('Это не бэкап стронг-хаба (неизвестный формат)'); return; }
        const res = restoreSMBackup(parsed);
        if (!res.restored.length) { done('Восстановить нечего — в файле нет известных ключей'); return; }
        // перечитываем зеркало хаба (STORAGE_KEY) и инкрементируем нонс мемов истории/LVP/размера
        try {
          const rawState = localStorage.getItem(STORAGE_KEY);
          if (rawState) {
            const parsedState = JSON.parse(rawState);
            if (parsedState && typeof parsedState === 'object' && !Array.isArray(parsedState)) {
              setState({ ...(DEFAULT_STATE as any), ...(parsedState as any) } as any);
            }
          }
        } catch { /* состояние не трогаем — восстановленные ключи истории уже подхвачены */ }
        setSmDataNonce((n) => n + 1);
        setPlanNonce((n) => n + 1);
        done(`Восстановлено ${ruCount(res.restored.length, RU_KEYS)}${res.failed.length ? ` · не записано ${res.failed.length} (квота)` : ''} — данные хаба обновлены`);
      } catch {
        done('Файл повреждён — не JSON');
      }
    };
    reader.readAsText(file);
  };

  const handleSaveGripSnap = () => {
    try {
      const l = parseFloat(state.leftMax);
      const r = parseFloat(state.rightMax);
      if (!Number.isFinite(l) || !Number.isFinite(r) || !l || !r) { setToast('Введи левый/правый макс'); setTimeout(() => setToast(''), 2000); return; }
      const d = diagnoseSMGripAsymmetry({ leftKg: l, rightKg: r });
      if (!d) return;
      const key = 'he_sm_grip_hist_v1';
      const raw = localStorage.getItem(key);
      const hist = raw ? JSON.parse(raw) : [];
      const today = localIsoDate();
      const next = appendSMGripSnapshot(hist, { date: today, left: l, right: r, diffPct: d.diffPct, metric: 'kg' });
      localStorage.setItem(key, JSON.stringify(next));
      setSmDataNonce((n) => n + 1);
      const tr = smGripTrend(next);
      setToast(`Снапшот хвата ${d.diffPct}%${tr && tr.n >= 2 ? ` · тренд ${tr.deltaPp} п.п.` : ''}`);
      setTimeout(() => setToast(''), 2500);
    } catch { /* noop */ }
  };

  const handleExportIcs = () => {
    if (!smSpec) { setToast('Нет спец-блока — выбери слабые фазы'); setTimeout(() => setToast(''), 2000); return; }
    const ics = buildSMIcs(smSpec, { title: 'Стронг спец-блок' });
    if (!ics) return;
    // АПК: downloadSMIcs кладёт Blob в <a download> и в WebView файл теряется → saveTextFileApk
    saveTextFileApk(`sm-spec-${localIsoDate()}.ics`, ics, 'text/calendar;charset=utf-8')
      .then(o => { setToast(shareOutcomeLabel(o)); setTimeout(() => setToast(''), 2000); })
      .catch(() => { setToast('Календарь не собран'); setTimeout(() => setToast(''), 2000); });
  };

  const handleSaveAnnual = () => {
    if (!smSpec) { setToast('Нет спец-блока'); setTimeout(() => setToast(''), 2000); return; }
    const rawStart = parseInt(state.annualStartWeek, 10);
    const startWeek = Number.isFinite(rawStart) ? Math.max(1, Math.min(52, rawStart)) : 1;
    const weeks = buildSMAnnualOverlay(smSpec, { startWeek });
    if (!weeks) return;
    const ok = saveSMAnnualOverlay(weeks, startWeek);
    // Wave-0 Э0.4 (честность): loadSMAnnualOverlay() читает годовой сборщик
    // (buildAnnualFromSSCycles, mode strongman/hybrid) — фокус-недели применяются, если попадают
    // в собранный год. Отдельно отличаем неудачную запись от успешной.
    if (!ok) {
      setToast('Годовой оверлей не записан (квота/хранилище)');
      setTimeout(() => setToast(''), 3000);
      return;
    }
    setToast(`Оверлей стронга сохранён локально: ${weeks.length} нед · he_sm_annual_sync_v1. Годовой план из циклов читает его: фокус-недели применятся, если попадают в собранный год.`);
    setTimeout(() => setToast(''), 4000);
  };

  // Инъекция коррекций в текущий SM-план + откат (паритет с ТА/арм)
  const handleInjectSM = () => {
    if (!smWeakPoints.length) { setSmInjectMsg('Выбери 1–4 слабые фазы — нечего вставлять'); setTimeout(() => setSmInjectMsg(''), 2500); return; }
    let raw: string | null = null;
    try { raw = localStorage.getItem('he_strength_sport_plan_v1'); } catch { /* noop */ }
    if (!raw) { setSmInjectMsg('Нет плана стронга — собери в Стронг-конструкторе, потом вставляй'); setTimeout(() => setSmInjectMsg(''), 3000); return; }
    let parsed: any = null;
    try { parsed = JSON.parse(raw); } catch { setSmInjectMsg('План в хранилище битый — пересобери'); setTimeout(() => setSmInjectMsg(''), 2500); return; }
    const plan = parsed?.weeksData ? parsed : parsed?.plan?.weeksData ? parsed.plan : null;
    if (!plan) { setSmInjectMsg('План не распознан — пересобери'); setTimeout(() => setSmInjectMsg(''), 2500); return; }
    const weekIdxs = (plan.weeksData || []).map((_: any, i: number) => i).filter((i: number) => !(plan.weeksData[i] as any)?.deload);
    const unilateralBoost: Record<string, string> = {};
    try {
      const gripWeakSide = gripAsymDiag?.weaker ?? null;
      if (gripAsymDiag && gripAsymDiag.isAsym && gripWeakSide) { for (const wp of ['farmers_grip', 'grip_support']) if ((smWeakPoints as string[]).includes(wp)) unilateralBoost[wp] = gripWeakSide; }
      const weakSide = suitcaseDiag?.weakSide ?? null;
      if (suitcaseDiag && suitcaseDiag.verdict !== 'ok' && weakSide && (smWeakPoints as string[]).includes('farmers_carry')) unilateralBoost['farmers_carry'] = weakSide;
    } catch { /* noop */ }
    let res: ReturnType<typeof injectSMWeakPoints>;
    try {
      res = injectSMWeakPoints(plan, smWeakPoints as any, { weekIdxs, preferredCorr: smPrefCorr, protocols: smCorrProtocols, ...(Object.keys(unilateralBoost).length ? { unilateralBoost } : {}) });
    } catch { setSmInjectMsg('Инъекция упала — проверь план'); setTimeout(() => setSmInjectMsg(''), 2500); return; }
    if (!res.injected) {
      setSmInjectMsg(`⊘ Не вставлено${res.skippedBudget ? ` · бюджет ${res.skippedBudget}` : ''}${res.skippedDup ? ` · дубли ${res.skippedDup}` : ''}`);
      setTimeout(() => setSmInjectMsg(''), 3500);
      return;
    }
    try { sessionStorage.setItem(SM_INJECT_PREV_KEY, JSON.stringify(snapshotSMPlanForInject(plan))); } catch { /* noop */ }
    try {
      const out = parsed?.plan?.weeksData ? { ...parsed, plan: res.plan } : res.plan;
      localStorage.setItem('he_strength_sport_plan_v1', JSON.stringify(out));
    } catch { setSmInjectMsg('Не влезло в хранилище — очисти старые планы'); setTimeout(() => setSmInjectMsg(''), 2500); return; }
    setHasInjectPrev(true);
    setPlanNonce((n) => n + 1);
    try { window.dispatchEvent(new Event('he-strength-sport-plan-saved')); } catch { /* noop */ }
    setSmInjectMsg(`Вставлено коррекций: ${res.injected}${res.skippedBudget ? ` · бюджет ${res.skippedBudget}` : ''}${res.skippedDup ? ` · дубли ${res.skippedDup}` : ''} (нед: ${weekIdxs.length})`);
    setTimeout(() => setSmInjectMsg(''), 3500);
  };

  const handleRollbackSM = () => {
    try {
      const raw = sessionStorage.getItem(SM_INJECT_PREV_KEY);
      if (!raw) { setSmInjectMsg('Нет снапшота для отката'); setTimeout(() => setSmInjectMsg(''), 2000); return; }
      const snap = rollbackSMPlanInject(JSON.parse(raw));
      const cur = JSON.parse(localStorage.getItem('he_strength_sport_plan_v1') || 'null');
      const out = cur?.plan?.weeksData ? { ...cur, plan: snap } : snap;
      localStorage.setItem('he_strength_sport_plan_v1', JSON.stringify(out));
      sessionStorage.removeItem(SM_INJECT_PREV_KEY);
      setHasInjectPrev(false);
      setPlanNonce((n) => n + 1);
      try { window.dispatchEvent(new Event('he-strength-sport-plan-saved')); } catch { /* noop */ }
      setSmInjectMsg('Откат выполнен — план восстановлен');
      setTimeout(() => setSmInjectMsg(''), 2500);
    } catch { setSmInjectMsg('Откат не удался'); setTimeout(() => setSmInjectMsg(''), 2000); }
  };

  const selectSmWorstPhase = () => {
    const wp = smAudit?.worstPhase;
    if (!wp) return;
    const opt = smOptByPhase[wp as string];
    if (opt) toggle(opt.group, opt.id);
    setTab(hubTabForSMPhase(wp as any) as any);
    setToast(`Открыта слабая фаза: ${SM_WEAKPOINT_LABELS[wp as SMWeakPoint] || wp}`);
    setTimeout(() => setToast(''), 2500);
  };

  const ruVerdict = (v: string): string => v === 'ok' ? 'ОК' : v === 'warn' ? 'ВНИМАНИЕ' : v === 'critical' ? 'КРИТ' : v;
  const handlePoseParse = () => {
    const r = smPoseCheckFromCsv(state.poseCsv, state.poseLift, state.poseSex || null);
    if (!r) { setToast('Углы не распознаны (время,таз,колено,голеностоп,плечо)'); setTimeout(() => setToast(''), 2000); return; }
    setPoseResult({ verdict: r.result.verdict, lines: r.result.lines, n: r.result.n });
    setToast(`Углы: n=${r.result.n} → ${ruVerdict(r.result.verdict)}`);
    setTimeout(() => setToast(''), 2500);
  };

  const handleAutoAngles = () => {
    const r = smAutoAnglesFromCsv(state.poseCsv, state.poseLift);
    if (!r.valid) {
      setAutoAngles(null);
      setToast(r.error);
      setTimeout(() => setToast(''), 2500);
      return;
    }
    setAutoAngles({ verdict: r.verdict, lines: r.lines });
    setToast(`Авто-углы: n=${r.angles.n} → ${ruVerdict(r.verdict)}`);
    setTimeout(() => setToast(''), 2500);
  };

  const applyMobilityToProfile = () => {
    const restrictions: string[] = [];
    if (!state.ohsHeelsFlat) restrictions.push('ankle');
    if (state.ohsKneeValgus) restrictions.push('hip');
    if (!state.ohsHipBelowParallel) restrictions.push('hip');
    if (!state.ohsTrunkUpright) restrictions.push('hip');
    if (!state.ohsArmsOverMidfoot) restrictions.push('shoulder');
    if (!state.ohsLumbarNeutral) restrictions.push('lower_back');
    if (state.kneeToWallCm && Number.isFinite(parseFloat(state.kneeToWallCm)) && parseFloat(state.kneeToWallCm) < 12) restrictions.push('ankle');
    if (state.ankleDeg && Number.isFinite(parseFloat(state.ankleDeg)) && parseFloat(state.ankleDeg) < 35) restrictions.push('ankle');
    if (gripFails >= 2) restrictions.push('wrist');
    const uniq = [...new Set(restrictions)];
    try {
      const raw = localStorage.getItem('he_profile_v2');
      const p = raw ? JSON.parse(raw) : {};
      p.health = p.health || {};
      p.health.mobilityRestrictions = uniq;
      p.training = p.training || {};
      (p.training as any).mobilityRestrictions = uniq;
      localStorage.setItem('he_profile_v2', JSON.stringify(p));
      try { window.dispatchEvent(new CustomEvent('profile-updated')); } catch {}
      setToast(`Подвижность ${uniq.join(', ') || 'ОК'} → профиль`);
      setTimeout(() => setToast(''), 2500);
    } catch {}
  };

  const proSnapExtra = () => ({
    conditioning: (() => {
      const s = smCondSessionFor({ conditioningFail: state.conditioningFail || state.gripWeak.includes('conditioning'), mhvDecrementPct: vbtLoss?.lossPct ?? null });
      return `${s.goal}: ${s.modality} ${s.sets}×${s.work}/${s.rest}`;
    })(),
    carryPhysics: carryPhys ? carryPhys.note : null,
    stoneMoment: stoneMom ? stoneMom.note : null,
    contestSim: contestSim ? (contestSim.hasEstimate ? `${contestSim.predictedPlace} место/10 · слабые ${contestSim.weakEvents.join(', ') || '—'} · ${contestSim.recOrder.join(' → ')}` : `прогноза нет (${contestSim.noData || 0} ив. без данных)`) : null,
    attempts: attemptsBridge ? attemptsBridge.rationale.slice(0, 8) : null,
    progress: smTrend ? `n=${smTrend.n} Δscore ${smTrend.scoreDelta} · лог ${smTrend.logDeltaKg ?? '—'}кг · йок ${smTrend.yokeDeltaS ?? '—'}с` : null,
    causes: smCauses.map((c) => `${c.zone}: ${SM_WEAK_CAUSE_LABELS[c.cause]} (${c.confidence})`),
    specBlock: smSpec ? `${smSpec.weakPoints.join(', ')} × ${smSpec.totalWeeks}нед` : null,
    corrections: smCorrExport.length ? smCorrExport : null,
    correctiveDetail: smCorrSession.length ? smCorrSession.map((c) => `${c.phase} → ${c.target} (${c.protocolAdj.sets}×${c.protocolAdj.reps} @${c.protocolAdj.pct}%): ${c.cues[0]} [${c.source}]`) : null,
    logDiameter: logDiamCls ? `${logDiamCm} см (${logDiamCls})${scaledLogAttempts ? ` → ${scaledLogAttempts.opener}/${scaledLogAttempts.second}/${scaledLogAttempts.third} кг` : ''}` : null,
    athleteSex: athleteSexLabel(athleteSex),
    sexStonePull: sexStonePull ? sexStonePull.lines.join(' · ') : null,
    stonePhases: stonePhase ? stonePhase.lines.join(' · ') : null,
    stoneFive: `хват ${state.stoneGripS || '—'}с · zero-lap ${state.stoneZeroLap ? 'да' : 'нет'} · ${state.stonePull2Style || 'стиль н/у'} · пик ${state.stonePeakWeek ? 'да' : 'нет'} · до старта ${state.daysToStart || '—'}дн`,
    yMax: state.yMaxCm || null,
    farmersClass,
    axialBreakdown: axialQuant.breakdown.join(' · '),
    weeklySets: Object.entries(weeklySetsByLift as Record<string, number>).map(([k, v]) => `${k} ${v}/нед`).join(' · ') || null,
    carrySplits: carrySplitDiag ? carrySplitDiag.lines.join(' · ') : null,
    biceps: `${bicepsRisk.score}/100 ${bicepsRisk.level}${bicepsRisk.gate ? ' · ГЕЙТ: только лямки/нейтраль' : ''}`,
    holdEvent: holdEventDiag ? holdEventDiag.lines.join(' · ') : null,
    eventFormat: `${SM_EVENT_FORMAT_LABEL[state.eventFormat]}${formatPlan ? ` · ${formatPlan.lines.join(' · ')}` : ''}`,
    autoAngles: autoAngles ? autoAngles.lines.join(' · ') : null,
  });

  /** Снимок выгрузки — ЕДИНЫЙ для HTML/CSV/печати (иначе сводки расходятся). */
  const smExportSnap = () => ({
    weakPoints,
    score, level, verification: scoring.verification,
    sway: swayDiag?.text || null,
    carrySwayCm: swayCm,
    vbt: vbtLoss ? `${vbtLoss.lossPct}%` : null,
    vbtLossPct: vbtLoss?.lossPct ?? null,
    ohs: { totalScore: ohs.totalScore, failed: ohs.failed },
    gripFails,
    asymmetryPct: asymmetry?.diff ?? null,
    platformHeightCm: state.platformHeightCm ? parseFloat(state.platformHeightCm) : null,
    tacky: state.tackyUsed,
    findings: scoring.findings.map(f => f.text),
    movement: movementExportLines,
    ...proSnapExtra(),
  });
    const handleExport = async () => {
      try {
        const html = buildSMDiagnosticsHtml(smExportSnap() as any);
        const o = await saveTextFileApk(`strongman-diagnostics-${localIsoDate()}.html`, html, 'text/html;charset=utf-8');
        setToast(shareOutcomeLabel(o));
        setTimeout(()=>setToast(''),2000);
      } catch { setToast('HTML не собран'); setTimeout(()=>setToast(''),2000); }
    };
  /** Паритет с ТА `data-wl="print"`. АПК-безопасный путь: printHtmlApk на native
   *  сохраняет .html в Documents + Share (системная печать оттуда), на web — окно печати. */
  const handlePrint = async () => {
    try {
      const o = await printHtmlApk(
        buildSMDiagnosticsHtml(smExportSnap() as any),
        `strongman-diagnostics-${localIsoDate()}.html`,
      );
      setToast(shareOutcomeLabel(o));
      setTimeout(()=>setToast(''),2500);
    } catch {
      setToast('Печать недоступна — сохрани HTML');
      setTimeout(()=>setToast(''),2500);
    }
  };
    const handleExportCsv = async () => {
      try {
        const o = await saveCsvApk(`strongman-diagnostics-${localIsoDate()}.csv`, buildSMCsv(smExportSnap() as any));
        setToast(shareOutcomeLabel(o));
        setTimeout(()=>setToast(''),2000);
      } catch { setToast('CSV не собран'); setTimeout(()=>setToast(''),2000); }
    };

  const smBiomechForWeak = (wp: string) => {
    const map: Record<string, SMWeakPoint> = {};
    for (const o of [...PRESS_OPTS, ...CARRY_OPTS, ...LOAD_OPTS, ...GRIP_OPTS]) map[o.id] = o.sm;
    const sm = map[wp] as SMWeakPoint | undefined;
    return sm ? diagnoseSMWeakPoint(sm) : null;
  };

  // Единый заголовок секции внутри вкладки (каркас «Замеры → Фазы → Методы → Вспомогательное»):
  // Lumen Ledger — серифный подзаголовок с акцентной линейкой темы.
  const smSectionHeader = (title: string) => (
    <div className="sm-section-title">{title}</div>
  );

  // Инлайн-блок «методы с выбором упражнения» прямо на табе движения (паритет с ТА top3Block):
  // выбираешь упражнение → оно идёт первым в инъекцию и в мост.
  const smTop3Block = (sm: SMWeakPoint) => {
    const tops = (smCorrTops as Record<string, ReturnType<typeof correctivesForSMWeakPoint>>)[sm as string] || [];
    if (!tops.length) return null;
    const pref = smPrefCorr[sm as string];
    return (
      <div data-sm="phase-top3" className="sm-top3">
        <div className="sm-top3__head">Методы с выбором упражнения {pref ? '· выбрано' : '· нажми — пойдёт первым в план'}</div>
        {tops.map((c) => {
          const sel = pref === c.id;
          const pick = () => setSmPrefCorr((prev) => {
            const next = { ...prev };
            if (next[sm as string] === c.id) delete next[sm as string];
            else next[sm as string] = c.id;
            return next;
          });
          return (
            <button
              key={c.id}
              type="button"
              data-sm="phase-pick"
              data-selected={sel ? 'true' : 'false'}
              aria-pressed={sel}
              aria-label={`${sel ? 'Выбрано' : 'Выбрать'}: ${c.target}`}
              onClick={pick}
              className={`sm-pick${sel ? ' is-selected' : ''}`}
            >
              <span aria-hidden className="sm-pick__ico"><Icon name="star" size={16} /></span>
              <b className="sm-pick__name">{c.target}</b>
              <span className="sm-pick__dose">{c.protocolAdj.sets}×{c.protocolAdj.reps} @{c.protocolAdj.pct}%</span>
              <span className="sm-pick__mark">{sel ? 'Выбрано' : 'Выбрать'}</span>
            </button>
          );
        })}
      </div>
    );
  };

  return (
    <div className="train-strongdiag">
      <div data-sm="hero" className="sm-hero">
        <div className="sm-hero-top">
          <div className="sm-hero-icon" aria-hidden="true"><Icon name="dumbbell" size={22} /></div>
          <div className="sm-hero-copy">
            <div className="sm-eyebrow">Стронгмен · диагностика PRO</div>
            <div className="sm-title">Стронгмен-диагностика — хаб PRO</div>
            <p className="sm-desc">16 фаз × углы + биомеханика + скорость (VBT) + присед над головой (OHS) + хват + качание (sway) + симулятор.</p>
          </div>
          <div className="sm-hero-side">
            <div className="sm-score">
              <div className="sm-score-ring" data-tone={level}>
                <svg className="sm-score-ring__svg" viewBox="0 0 44 44" aria-hidden="true" focusable="false">
                  <circle className="sm-score-ring__track" cx="22" cy="22" r="19" />
                  <circle className="sm-score-ring__fill" cx="22" cy="22" r="19" pathLength={100} strokeDasharray={`${score} 100`} />
                </svg>
                <span className="sm-score-ring__val">{score}</span>
              </div>
              <div className="sm-score-sub" data-tone={level}>{level==='ok'?'ОК':level==='warn'?'WARN':'CRITICAL'} · v{scoring.verification}</div>
            </div>
          </div>
        </div>
        <div className="sm-chips" aria-label="Сводка стронгмен-диагностики">
          <span className={`sm-chip${acwr ? (acwr.zone === 'dangerous' ? ' sm-chip--danger' : acwr.zone === 'caution' ? ' sm-chip--warn' : ' sm-chip--ok') : ''}`}>ACWR {acwr ? acwr.ratio.toFixed(2) : '—'}</span>
          <span className="sm-chip">{weakPoints.length ? ruCount(weakPoints.length, ['слабая', 'слабые', 'слабых']) : 'баланс'}</span>
          <span className={`sm-chip ${ohs.level === 'ok' ? 'sm-chip--ok' : 'sm-chip--danger'}`}>OHS {ohs.totalScore}/6</span>
          <span className={`sm-chip ${gripFails > 0 ? 'sm-chip--warn' : 'sm-chip--ok'}`}>{gripFails > 0 ? `grip ${gripFails}/3` : 'grip OK'}</span>
          <span className={`sm-chip ${swayDiag ? (swayDiag.severity === 'ok' ? 'sm-chip--ok' : 'sm-chip--danger') : ''}`}>{swayDiag ? `sway ${swayDiag.swayCm} см` : 'sway —'}</span>
          <span className={`sm-chip ${vbtLoss ? (vbtLoss.exceeded ? 'sm-chip--danger' : 'sm-chip--ok') : ''}`}>{vbtLoss ? `VBT ${vbtLoss.lossPct}%` : 'VBT —'}</span>
          {scoring.floors.length > 0 && <span className="sm-chip sm-chip--danger">порог: {scoring.floors[0]}</span>}
        </div>
        {(diaryWeaks.length>0 || diaryPhases.length>0) && (
          <div className="sm-chips" aria-label="Наблюдения из дневника">
            {diaryWeaks.length>0 && <span className="sm-chip sm-chip--ok">Дневник: {diaryWeaks.map(w=> `${w.label}`).join(', ')}</span>}
            {diaryPhases.length>0 && <span className="sm-chip sm-chip--info">Фаза по дневнику: {diaryPhases.join(' · ')}</span>}
          </div>
        )}
        <div className="sm-callout">
          <span className="sm-callout__ico" aria-hidden="true"><Icon name="info" size={16} /></span>
          <span>Выбери слабые фазы (углы + биомеханика) + качание 3/5 см + скорость 15% + хват из 3 тестов → общий балл. Кнопка <b>«Применить в Стронг-конструктор»</b> отправит данные с биомеханикой и контестом.</span>
        </div>
        <details className="sm-details">
          <summary className="sm-details__sum"><Icon name="list" size={16} /> Детали расчёта — лимитеры, физика, симулятор, причины</summary>
          <div className="sm-details__body">
            {limiterForPhase.length>0 && <div className="sm-callout"><span className="sm-callout__ico" aria-hidden="true"><Icon name="info" size={16} /></span><span>Лимитеры для {SM_BIOMECH[smWeakPoints[0] as SMWeakPoint]?.label || smWeakPoints[0]}: {limiterForPhase.map(o => `${o.label} (${o.method.slice(0, 40)}…)`).join(' · ')}</span></div>}
            {(passportResult.errors.length>0 || passportResult.warnings.length>0) && <div className={`sm-callout ${passportResult.errors.length ? 'sm-callout--danger' : 'sm-callout--warn'}`}>{passportResult.errors.length? passportResult.errors.join(' · ') : passportResult.warnings.join(' · ')}</div>}
            {enodeCorrected != null && swayCm != null && <div className="sm-callout">Поправка Энода: {swayCm} см → {enodeCorrected} см · скорость йок {VBT_SS_THRESHOLDS.yoke_walk.optimalMin}/{VBT_SS_THRESHOLDS.yoke_walk.stopMin} · камень {VBT_SS_THRESHOLDS.atlas_stone_load.optimalMin}/{VBT_SS_THRESHOLDS.atlas_stone_load.stopMin} м/с</div>}
            <div className="sm-callout">Осевая: {axialProgress.curM} м / {axialProgress.mrv} м (лимит {axialProgress.pct}%) · {axialQuant.text} · {axialQuant.recipe} · кондиция {state.conditioningFail? 'провалена — санки 10×30 м' : 'в норме — рывки 8×10 сек/50 сек'} · {swayDiag? `качание ${swayDiag.swayCm} см` : 'качание —'}</div>
            {carryPhys && <div className="sm-callout sm-callout--accent">Йок-физика (Legg/Hindle): {carryPhys.note}</div>}
            {stoneMom && <div className="sm-callout sm-callout--warn">Камень-момент (Harris): {stoneMom.note}</div>}
            {contestSim && <div className="sm-callout">{contestSim.hasEstimate ? `Симулятор: ${contestSim.predictedPlace} место из 10 · сумма ${contestSim.totalPoints} очков · слабые ${contestSim.weakEvents.join(', ') || '—'} · порядок ${contestSim.recOrder.join(' → ')}` : `Симулятор: прогноза нет — ${contestSim.noDataNote || 'нет данных по ивентам'}`}</div>}
            {attemptsBridge && attemptsBridge.rationale.length > 1 && <div className="sm-callout sm-callout--ok">Попытки: {attemptsBridge.rationale.slice(1, 4).join(' · ')}{attemptsBridge.medley ? ` · Медли (medley) ${attemptsBridge.medley.totalTimeS} сек / лимит ${attemptsBridge.medley.timeCapS} сек` : ''}</div>}
            {smCauses.length > 0 && <div className="sm-callout">Причины: {smCauses.map((c) => `${c.zone}: ${SM_WEAK_CAUSE_LABELS[c.cause]} (${c.confidence})`).join(' · ')}</div>}
            {smRankTop.length > 0 && <div className="sm-callout sm-callout--accent">Топ-коррекция: {smRankTop.map((c) => `${c.name} ${c.protocol.sets}×${c.protocol.reps} @${c.protocol.pct}%`).join(' · ')}</div>}
            {smSpec && <div className="sm-callout">Спец-блок: {smSpec.weakPoints.join(', ')} × {smSpec.totalWeeks} нед · {smSpec.weeks[0]?.note || ''} · раскладка по дням ивента</div>}
            {bicepsWarn.length > 0 && <div className="sm-callout sm-callout--danger">Безопасность: {bicepsWarn.join(' · ')}</div>}
            {holdDiag && <div className="sm-callout sm-callout--ok">Удержание: {holdDiag.verdict}</div>}
            {anthroDiag && <div className="sm-callout">Антро: {anthroDiag.loadAdvice} {anthroDiag.pickupAdvice}</div>}
            {logDipDiag && <div className={`sm-callout ${logDipDiag.verdict === 'ok' ? 'sm-callout--ok' : 'sm-callout--warn'}`}>Лог-дип: {logDipDiag.text}{logDipDiag.drivePowerW != null ? ` · drive ~${logDipDiag.drivePowerW}Вт` : ''}</div>}
            {gripAsymDiag && gripAsymDiag.isAsym && <div className="sm-callout sm-callout--warn">Асимметрия хвата: {gripAsymDiag.text}</div>}
          </div>
        </details>
        {toast && <div className="sm-callout sm-callout--ok sm-toast" role="status">{toast}</div>}
        <div className="sm-hero-actions">
          <button type="button" onClick={applyMobilityToProfile} className="sm-btn sm-btn--soft">→ Мобильность в профиль</button>
        </div>
      </div>

      <section className="sm-nav-panel" aria-label="Выбор движения и слабые фазы">
        <div className="sm-nav-head">
          <div>
            <div className="sm-kicker">{dgT('Рабочие вкладки', 'Workspace tabs')}</div>
            <div className="sm-panel-title" role="heading" aria-level={3}>{dgT('Выбор движения и слабые фазы', 'Exercise selection and weak phases')}</div>
          </div>
        </div>
        <div data-sm="top-nav" role="tablist" aria-label={dgT('Разделы диагностики', 'Diagnostic sections')} className="sm-tabs">
          {TAB_DEFS.map(t => {
            const activeTab = tab === t.id;
            return (
              <button
                type="button"
                key={t.id}
                role="tab"
                aria-selected={activeTab}
                aria-pressed={activeTab}
                data-sm={`top-tab-${t.id}`}
                onClick={() => setTab(t.id)}
                className={`sm-tab${activeTab ? ' is-active' : ''}`}
              >
                <Icon name={t.icon} size={16} />
                <span>{dgLocale === 'en' ? SM_TAB_EN[t.id] ?? t.label : t.label}</span>
              </button>
            );
          })}
          <button type="button" data-sm="top-apply" onClick={applyToConstructor} aria-label="Применить в Стронг-конструктор" className="sm-btn sm-btn--primary sm-apply">→ Применить в Стронг</button>
        </div>
      </section>
      <div className="sm-tab-panel">

        {tab==='press' && (
          <div>
            {smSectionHeader('Замеры')}
            <div className="sm-grid">
              <HubNum label="Лог" unit="кг" value={state.logKg} onChange={v=>setState(s=>({...s, logKg:v}))} placeholder="100" step={2.5} />
              <HubNum label="Аксель" unit="кг" value={state.axleKg} onChange={v=>setState(s=>({...s, axleKg:v}))} placeholder="120" step={2.5} />
              <HubNum label="VBT лог — лучшая" unit="м/с" value={state.vbtLogBest} onChange={v=>setState(s=>({...s, vbtLogBest:v}))} placeholder="0.85" step={0.05} />
              <HubNum label="VBT лог — последняя" unit="м/с" value={state.vbtLogLast} onChange={v=>setState(s=>({...s, vbtLogLast:v}))} placeholder="0.65" step={0.05} />
            </div>
            {smSectionHeader('Слабые фазы (4)')}
            <div className="sm-row sm-row--mb">
              {PRESS_OPTS.map(o=>{ const on = state.pressWeak.includes(o.id); return (
                <button type="button" key={o.id} onClick={()=>toggle('pressWeak', o.id)} aria-pressed={on} className="sm-choice">
                  <span className="sm-choice__dot" aria-hidden="true">{on ? <Icon name="check" size={12} /> : null}</span>
                  <span>{o.label}</span>
                </button> );})}
            </div>
            {state.pressWeak.map(id=>{
              const bio = smBiomechForWeak(id);
              if (!bio) return null;
              return (
                <div key={id} className="sm-bio-card">
                  <div className="sm-bio-card__title">{bio.label} <span className="sm-bio-card__meta">· {bio.joint} {bio.angleRangeDeg[0]}-{bio.angleRangeDeg[1]}° · {bio.keyJoint}</span></div>
                  <div className="sm-bio-card__text">{bio.weakMuscles.join(', ')} · {bio.references.join(', ')}</div>
                  <div className="sm-bio-card__text">{bio.biomechanicalReason}</div>
                  <div className="sm-bio-card__corr">{bio.corrections.join(' · ')} · {bio.loadCues}</div>
                </div>
              );
            })}
            {state.pressWeak.length > 0 && smSectionHeader('Методы с выбором упражнения')}
            {state.pressWeak.map(id=>{ const bio = smBiomechForWeak(id); if (!bio) return null; return <div key={`pick-${id}`}>{smTop3Block(bio.weakPoint)}</div>; })}
            {smSectionHeader('Вспомогательное и контест')}
            <div className="sm-note sm-note--gap">Ивенты: {Object.keys(EVENT_META).slice(0,4).join(', ')} — {VBT_SS_THRESHOLDS.log_press ? `VBT log ${VBT_SS_THRESHOLDS.log_press.optimalMin}/${VBT_SS_THRESHOLDS.log_press.stopMin} м/с` : ''}</div>
            <details open className="sm-fold">
              <summary className="sm-fold__sum"><Icon name="award" size={16} /> Контест пакет</summary>
              <div className="sm-fold__body">
              <div className="sm-mt"><HubPopupSelect label="Контест" value={state.contestId} onChange={v=>setState(s=>({...s, contestId:v}))} options={[{ id:'', label:'Без контеста (база)', desc:'общий план' }, ...Object.entries(CONTEST_PRESETS as any).map(([id,c]:any)=> ({ id: String(id), label: String(c.name) }))]} /></div>
              <HubToggle checked={state.turnNeeded} onChange={v=>setState(s=>({...s, turnNeeded:v}))} label="Разворот 180° (йок/фермер)" className="sm-toggle--mt" />
              <div className="sm-grid sm-mt">
                <HubNum label="Платформа" unit="см" value={state.platformHeightCm} onChange={v=>setState(s=>({...s, platformHeightCm:v}))} placeholder="140" step={5} />
                <HubToggle checked={state.tackyUsed} onChange={v=>setState(s=>({...s, tackyUsed:v}))} label="Смола липкая (tacky) есть" />
              </div>
              <div className="sm-grid sm-mt">
                <HubNum label="Диаметр лога" unit="см" value={state.diameterCm} onChange={v=>setState(s=>({...s, diameterCm:v}))} placeholder="30" step={1} />
                <HubPopupSelect label="Покрытие" value={state.surface} onChange={v=>setState(s=>({...s, surface:v}))} options={[{ id:'', label:'Не выбрано' }, { id:'резина', label:'Резина' }, { id:'трава', label:'Трава' }, { id:'асфальт', label:'Асфальт' }, { id:'песок', label:'Песок' }]} />
              </div>
              <div className="sm-grid sm-grid--sm sm-mt">
                <HubNum label="Дип 8–12" unit="см" value={state.logDipCm} onChange={v=>setState(s=>({...s, logDipCm:v}))} placeholder="10" step={1} />
                <HubNum label="Дип время" unit="мс" value={state.logDipMs} onChange={v=>setState(s=>({...s, logDipMs:v}))} placeholder="200" step={10} />
                <HubNum label="Вес тела" unit="кг" value={state.bodyweightKg} onChange={v=>setState(s=>({...s, bodyweightKg:v}))} placeholder="105" step={1} />
                <HubNum label="Тяга (аксель)" unit="кг" value={state.deadliftKg} onChange={v=>setState(s=>({...s, deadliftKg:v}))} placeholder="250" step={2.5} />
              </div>
              {logDipDiag && <div className={`sm-note sm-note--flag ${logDipDiag.verdict === 'ok' ? 'is-ok' : 'is-warn'}`}>{logDipDiag.text} (Renals braking/propulsion, Zhang dip 0.20с)</div>}
              {logWindowDiag && <div className="sm-note">{logWindowDiag.text}</div>}
              <div className="sm-grid sm-mt">
                <HubPopupSelect label="Стратегия попыток" value={state.strategy} onChange={v=>setState(s=>({...s, strategy:v}))} options={[{ id:'conservative', label:'Осторожная', desc:'85 / 92 / 98' }, { id:'balanced', label:'Сбалансированная', desc:'88 / 95 / 100' }, { id:'aggressive', label:'Агрессивная', desc:'90 / 97 / 102' }]} />
                <HubPopupSelect label="Хват тяги" value={state.mixGrip} onChange={v=>setState(s=>({...s, mixGrip:v}))} options={[{ id:'overhand', label:'Верхний / крюк' }, { id:'mixed', label:'Разнохват', desc:'риск бицепса' }, { id:'straps', label:'Лямки' }]} />
              </div>
              <HubToggle checked={state.armsBent} onChange={v=>setState(s=>({...s, armsBent:v}))} label="Руки согнуты на камне/шине (риск бицепса)" className="sm-toggle--mt" />
              {attemptsBridge && attemptsBridge.rationale.length > 0 && <div className="sm-note">{attemptsBridge.rationale.slice(0, 4).join(' · ')}</div>}
              <div className="sm-mt">
                <HubPopupSelect label="Формат ивента" value={state.eventFormat} onChange={v=>setState(s=>({...s, eventFormat:v as SMEventFormat}))} options={[{ id:'max', label:SM_EVENT_FORMAT_LABEL.max }, { id:'reps', label:SM_EVENT_FORMAT_LABEL.reps }, { id:'medley', label:SM_EVENT_FORMAT_LABEL.medley }, { id:'height', label:SM_EVENT_FORMAT_LABEL.height }]} />
              </div>
              {logDiamCls && (
                <div className="sm-note">
                  {logDiameterNote(logDiamCm)}
                  {scaledLogAttempts && ` → лог: ${scaledLogAttempts.opener}/${scaledLogAttempts.second}/${scaledLogAttempts.third} кг`}
                  {logDiamCls === 'large' ? ' · большой лог тяжелее — снижай заявку' : logDiamCls === 'small' ? ' · малый лог быстрее — можно смелее' : ''}
                </div>
              )}
              {formatPlan && state.eventFormat !== 'max' && (
                <div className="sm-note">{formatPlan.lines.join(' · ')}</div>
              )}
              </div>
            </details>
          </div>
        )}

        {tab==='carry' && (
          <div>
            {smSectionHeader('Замеры')}
            <div className="sm-grid">
              <HubNum label="Йок" unit="кг" value={state.yokeKg} onChange={v=>setState(s=>({...s, yokeKg:v}))} placeholder="300" step={5} />
              <HubNum label="Фермер (на руку)" unit="кг" value={state.farmersKg} onChange={v=>setState(s=>({...s, farmersKg:v}))} placeholder="120" step={2.5} />
              <HubNum label="Качание (Sway)" unit="см" value={state.swayCm} onChange={v=>setState(s=>({...s, swayCm:v}))} placeholder="2.5" step={0.5} />
              <HubNum label="VBT йок — лучшая" unit="м/с" value={state.vbtYokeBest} onChange={v=>setState(s=>({...s, vbtYokeBest:v}))} placeholder="1.45" step={0.05} />
              <HubNum label="VBT йок — последняя" unit="м/с" value={state.vbtYokeLast} onChange={v=>setState(s=>({...s, vbtYokeLast:v}))} placeholder="1.20" step={0.05} />
            </div>
            {swayDiag && <div className="sm-note sm-note--gap">{swayDiag.text} · порог 3/5 см · скорость йок {VBT_SS_THRESHOLDS.yoke_walk.optimalMin}/{VBT_SS_THRESHOLDS.yoke_walk.stopMin} м/с</div>}
            {vbtLoss && <div className={`sm-note sm-note--flag ${vbtLoss.exceeded ? 'is-danger' : 'is-ok'}`}>VBT потеря {vbtLoss.lossPct}% · {vbtLoss.zone} · {vbtLoss.recommendation} · порог 15% carry (MHV-декремент &gt;15% = стоп, PoinT GO)</div>}
            {smSectionHeader('Слабые фазы (5)')}
            <div className="sm-row sm-row--mb">
              {CARRY_OPTS.map(o=>{ const on = state.carryWeak.includes(o.id); return (
                <button type="button" key={o.id} onClick={()=>toggle('carryWeak', o.id)} aria-pressed={on} className="sm-choice">
                  <span className="sm-choice__dot" aria-hidden="true">{on ? <Icon name="check" size={12} /> : null}</span>
                  <span>{o.label}</span>
                </button> );})}
            </div>
            {state.carryWeak.map(id=>{
              const bio = smBiomechForWeak(id);
              if (!bio) return null;
              return (
                <div key={id} className="sm-bio-card">
                  <div className="sm-bio-card__title">{bio.label} <span className="sm-bio-card__meta">· {bio.angleRangeDeg.join('-')}°</span></div>
                  <div className="sm-bio-card__text">{bio.biomechanicalReason}</div>
                  <div className="sm-bio-card__corr">{bio.corrections.join(' · ')}</div>
                </div>
              );
            })}
            {state.carryWeak.length > 0 && smSectionHeader('Методы с выбором упражнения')}
            {state.carryWeak.map(id=>{ const bio = smBiomechForWeak(id); if (!bio) return null; return <div key={`pick-${id}`}>{smTop3Block(bio.weakPoint)}</div>; })}
            {smSectionHeader('Вспомогательное — локомоция, хват, разворот')}
            {carryPhys ? <div className="sm-note sm-note--gap">Физика: {carryPhys.note}{carryPhys.rateLimited ? ' · разгон 0–5м частотой, дальше крейсер коротким шагом' : ''}</div> : <div className="sm-note sm-note--gap">Физика йока: введи вес тела (вкладка Жим) + йок, кг → скорость/шаг/темп/оценка</div>}
            {farmersClass && <div className="sm-note">Фермер-класс: {farmersClass} (на руку, {athleteSex === 'female' ? 'Ж' : 'М'} нормы FitnessVolt)</div>}
            <div className="sm-grid sm-grid--sm sm-mt">
              <HubNum label="Отрезок 0–5 м" unit="сек" value={state.carrySplit1S} onChange={v=>setState(s=>({...s, carrySplit1S:v}))} placeholder="4.0" step={0.5} />
              <HubNum label="Отрезок 5–15 м" unit="сек" value={state.carrySplit2S} onChange={v=>setState(s=>({...s, carrySplit2S:v}))} placeholder="7.0" step={0.5} />
              <HubNum label="Отрезок 15–20 м" unit="сек" value={state.carrySplit3S} onChange={v=>setState(s=>({...s, carrySplit3S:v}))} placeholder="4.5" step={0.5} />
            </div>
            {carrySplitDiag && <div className="sm-note">{carrySplitDiag.lines.join(' · ')}</div>}
            <div className="sm-grid sm-grid--sm sm-mt">
              <HubNum label="Длина шага" unit="м" value={state.strideLengthM} onChange={v=>setState(s=>({...s, strideLengthM:v}))} placeholder="1.14" step={0.05} />
              <HubNum label="Темп шагов" unit="Гц" value={state.strideRateHz} onChange={v=>setState(s=>({...s, strideRateHz:v}))} placeholder="1.62" step={0.05} />
              <HubNum label="Контакт" unit="с" value={state.stanceS} onChange={v=>setState(s=>({...s, stanceS:v}))} placeholder="0.42" step={0.01} />
              <HubNum label="Факт 20м (заступ)" unit="с" value={state.run20mS} onChange={v=>setState(s=>({...s, run20mS:v}))} placeholder="14.5" step={0.5} />
              <HubNum label="Разворот 180°" unit="с" value={state.carryTurnS} onChange={v=>setState(s=>({...s, carryTurnS:v}))} placeholder="2.5" step={0.5} />
            </div>
            <HubToggle checked={state.turnDrop} onChange={v=>setState(s=>({...s, turnDrop:v}))} label="Дроп на развороте (слабое место медли)" className="sm-toggle--mt" />
            {carryLocoDiag && <div className="sm-note">{carryLocoDiag.lines.join(' · ')}</div>}
            {carryTurnDiag && <div className="sm-note">{carryTurnDiag.text}</div>}
            <div className="sm-grid sm-grid--sm sm-mt">
              <HubNum label="Время заступа" unit="с" value={state.gripRunSec} onChange={v=>setState(s=>({...s, gripRunSec:v}))} placeholder="40" step={5} />
              <HubNum label="Дропы/заступ" unit="шт" value={state.gripDrops} onChange={v=>setState(s=>({...s, gripDrops:v}))} placeholder="0" step={1} />
              <HubNum label="Съём" unit="мс" value={state.pickupMs} onChange={v=>setState(s=>({...s, pickupMs:v}))} placeholder="900" step={100} />
            </div>
            {gripCarryDiag && <div className="sm-note">{gripCarryDiag.lines.join(' · ')}{(() => {
              const d = state.gripDrops !== '' && Number.isFinite(parseFloat(state.gripDrops)) ? parseFloat(state.gripDrops) : 0;
              const v = carryLocoDiag?.speedModelMS;
              if (!(d > 0) || !(v != null && v > 0)) return '';
              const pred = Math.round((20 / v + d * 6) * 10) / 10;
              return ` · прогноз 20м с дропами: ~${pred}с (модель + ${d}×6с)`;
            })()}</div>}
            <div className="sm-grid sm-grid--sm sm-mt">
              <HubNum label="Чемодан L" unit="с" value={state.suitcaseLeftS} onChange={v=>setState(s=>({...s, suitcaseLeftS:v}))} placeholder="30" step={1} />
              <HubNum label="Чемодан R" unit="с" value={state.suitcaseRightS} onChange={v=>setState(s=>({...s, suitcaseRightS:v}))} placeholder="30" step={1} />
            </div>
            {suitcaseDiag && <div className="sm-note">{suitcaseDiag.text}</div>}
            <div className="sm-box sm-box--dashed sm-mt">
              <div className="sm-box__lead">Качание при переноске — измеряй боковое вручную (макс(x) − мин(x))</div>
              <div className="sm-note sm-note--flat">Сними сбоку 30 кадров/с и занеси макс(x)/мин(x) числом во вкладку «Видео». Импорт Kinovea CSV убран 2026-09-27.</div>
            </div>
          </div>
        )}

        {tab==='load' && (
          <div>
            {smSectionHeader('Замеры')}
            <div className="sm-grid">
              <HubNum label="Камень" unit="кг" value={state.stoneKg} onChange={v=>setState(s=>({...s, stoneKg:v}))} placeholder="140" step={2.5} />
              <HubNum label="Качание камня (Sway)" unit="см" value={state.swayCm} onChange={v=>setState(s=>({...s, swayCm:v}))} placeholder="2.0" step={0.5} />
              <HubNum label="VBT камень — лучшая" unit="м/с" value={state.vbtStoneBest} onChange={v=>setState(s=>({...s, vbtStoneBest:v}))} placeholder="0.75" step={0.05} />
              <HubNum label="VBT камень — последняя" unit="м/с" value={state.vbtStoneLast} onChange={v=>setState(s=>({...s, vbtStoneLast:v}))} placeholder="0.55" step={0.05} />
            </div>
            <div className="sm-note sm-note--gap">Контест пресеты: {Object.values(CONTEST_PRESETS as any).slice(0,3).map((c:any)=>c.name).join(', ')} · stone VBT {VBT_SS_THRESHOLDS.atlas_stone_load.optimalMin}/{VBT_SS_THRESHOLDS.atlas_stone_load.stopMin} м/с · платформа {state.platformHeightCm || '—'}см</div>
            <div className={`sm-note sm-note--flag ${state.tackyUsed ? 'is-ok' : 'is-warn'}`}>{state.tackyUsed ? 'Смола (tacky) учтена — руки не сгибать' : 'Без смолы — риск сгибания рук + разрыв бицепса'}</div>
            {smSectionHeader('Слабые фазы (3)')}
            <div className="sm-row sm-row--mb">
              {LOAD_OPTS.map(o=>{ const on = state.loadWeak.includes(o.id); return (
                <button type="button" key={o.id} onClick={()=>toggle('loadWeak', o.id)} aria-pressed={on} className="sm-choice">
                  <span className="sm-choice__dot" aria-hidden="true">{on ? <Icon name="check" size={12} /> : null}</span>
                  <span>{o.label}</span>
                </button> );})}
            </div>
            {state.loadWeak.map(id=>{
              const bio = smBiomechForWeak(id);
              if (!bio) return null;
              return (
                <div key={id} className="sm-bio-card">
                  <div className="sm-bio-card__title">{bio.label}</div>
                  <div className="sm-bio-card__text">{bio.biomechanicalReason}</div>
                  <div className="sm-bio-card__corr">{bio.corrections.join(' · ')} · {bio.loadCues}</div>
                </div>
              );
            })}
            {state.loadWeak.length > 0 && smSectionHeader('Методы с выбором упражнения')}
            {state.loadWeak.map(id=>{ const bio = smBiomechForWeak(id); if (!bio) return null; return <div key={`pick-${id}`}>{smTop3Block(bio.weakPoint)}</div>; })}
            {smSectionHeader('Вспомогательное — фазы камня и тайр')}
            <div className="sm-grid sm-grid--sm sm-mt">
              <HubNum label="Рабочий % от макса" unit="%" value={state.workPct} onChange={v=>setState(s=>({...s, workPct:v}))} placeholder="90" step={1} />
              <HubNum label="Камень хват" unit="сек" value={state.stoneGripS} onChange={v=>setState(s=>({...s, stoneGripS:v}))} placeholder="1.2" step={0.1} />
              <HubNum label="Камень 1-я тяга" unit="сек" value={state.stonePull1S} onChange={v=>setState(s=>({...s, stonePull1S:v}))} placeholder="2.5" step={0.5} />
              <HubNum label="Камень колени" unit="сек" value={state.stoneLapS} onChange={v=>setState(s=>({...s, stoneLapS:v}))} placeholder="1.5" step={0.5} />
              <HubNum label="Камень 2-я тяга" unit="сек" value={state.stonePull2S} onChange={v=>setState(s=>({...s, stonePull2S:v}))} placeholder="2.5" step={0.5} />
              <HubNum label="Дней до старта" unit="дн" value={state.daysToStart} onChange={v=>setState(s=>({...s, daysToStart:v}))} placeholder="14" step={1} />
            </div>
            <HubToggle checked={state.stoneZeroLap} onChange={v=>setState(s=>({...s, stoneZeroLap:v}))} label="Zero-lap one-motion (без перевала на колени)" className="sm-toggle--mt" />
            <HubToggle checked={state.stonePeakWeek} onChange={v=>setState(s=>({...s, stonePeakWeek:v}))} label="Пиковая неделя — камень ≥90% разрешён" className="sm-toggle--mt" />
            <div className="sm-mt">
              <HubPopupSelect label="Стиль 2-й тяги" value={state.stonePull2Style} onChange={v=>setState(s=>({...s, stonePull2Style:v as '' | 'pop' | 'grind'}))} options={[{ id:'', label:'Не указан' }, { id:'pop', label:'Pop — взрыв в конце', desc:'топ-профиль' }, { id:'grind', label:'Grind — дожим', desc:'медленно' }]} />
            </div>
            <div className="sm-note">Руки-канаты: локти прямые, хват вперёд центра, обхват максимум (Hooper) — сгибание = разрыв бицепса</div>
            {stonePhase && <div className="sm-note">{stonePhase.lines.join(' · ')}</div>}
            {stoneLapDiag && <div className="sm-note">{stoneLapDiag.text}</div>}
            <div className="sm-grid sm-grid--sm sm-mt">
              <HubNum label="Поздний 1-я тяга" unit="сек" value={state.stoneRepLatePull1S} onChange={v=>setState(s=>({...s, stoneRepLatePull1S:v}))} placeholder="2.8" step={0.5} />
              <HubNum label="Поздний колени" unit="сек" value={state.stoneRepLateLapS} onChange={v=>setState(s=>({...s, stoneRepLateLapS:v}))} placeholder="1.8" step={0.5} />
              <HubNum label="Поздняя 2-я" unit="сек" value={state.stoneRepLatePull2S} onChange={v=>setState(s=>({...s, stoneRepLatePull2S:v}))} placeholder="3.0" step={0.5} />
              <HubNum label="Тайр 2-я тяга" unit="сек" value={state.tyrePull2S} onChange={v=>setState(s=>({...s, tyrePull2S:v}))} placeholder="0.8" step={0.1} />
            </div>
            {stoneFatigueDiag && <div className="sm-note">{stoneFatigueDiag.lines.join(' · ')}</div>}
            {tyreDiag && <div className="sm-note">{tyreDiag.text} · {SM_TYRE_CORRECTIVES[0].target} ({SM_TYRE_CORRECTIVES[0].protocol})</div>}
          </div>
        )}

        {tab==='grip' && (
          <div>
            {smSectionHeader('Замеры')}
            <div className="sm-grid sm-grid--sm">
              <HubNum label="Опора · Support (фермер)" unit="сек" value={state.gripHoldSec} onChange={v=>setState(s=>({...s, gripHoldSec:v}))} placeholder="60" step={5} />
              <HubNum label="Щипок · Pinch" unit="сек" value={state.pinchHoldSec} onChange={v=>setState(s=>({...s, pinchHoldSec:v}))} placeholder="20" step={1} />
              <HubNum label="Сдавливание · Crush (аксель)" unit="сек" value={state.axleHoldSec} onChange={v=>setState(s=>({...s, axleHoldSec:v}))} placeholder="30" step={1} />
              <HubNum label="Планка" unit="сек" value={state.corePlankSec} onChange={v=>setState(s=>({...s, corePlankSec:v}))} placeholder="120" step={5} />
              <HubNum label="Удержание лога" unit="сек" value={state.logHoldSec} onChange={v=>setState(s=>({...s, logHoldSec:v}))} placeholder="10" step={1} />
              <HubNum label="Удержание фермера" unit="сек" value={state.farmersHoldSec} onChange={v=>setState(s=>({...s, farmersHoldSec:v}))} placeholder="60" step={5} />
              <HubNum label="Аксель верхним хватом" unit="кг" value={state.axleDohKg} onChange={v=>setState(s=>({...s, axleDohKg:v}))} placeholder="140" step={2.5} />
            </div>
            <HubToggle checked={state.conditioningFail} onChange={v=>setState(s=>({...s, conditioningFail:v}))} label="Кондиция провалена (медли дольше 60 сек)" className="sm-toggle--mt" />
            <div className="sm-grid sm-grid--sm sm-mt">
              <HubPopupSelect label="Щипковый блок · Pinch" value={state.pinchWidth} onChange={v=>setState(s=>({...s, pinchWidth:v}))} options={[{ id:'2in', label:'2″', desc:'норма 30 сек' }, { id:'3in', label:'3″', desc:'норма 20 сек' }, { id:'4in', label:'4″', desc:'норма 15 сек' }]} />
              <HubPopupSelect label="Кистевой эспандер · CoC" value={state.cocLevel} onChange={v=>setState(s=>({...s, cocLevel:v}))} options={[{ id:'coc1', label:'CoC 1', desc:'норма 20 сек' }, { id:'coc1_5', label:'CoC 1.5', desc:'норма 30 сек' }, { id:'coc2', label:'CoC 2', desc:'норма 40 сек' }]} />
              <HubPopupSelect label="Толстый гриф · FatGrip, мм" value={state.fatGripMm} onChange={v=>setState(s=>({...s, fatGripMm:v}))} options={[{ id:'38', label:'38', desc:'стандарт' }, { id:'50', label:'50', desc:'аксель' }, { id:'60', label:'60', desc:'толстый' }]} />
            </div>
            <div className="sm-row sm-row--tight sm-row--mt">
              <button type="button" onClick={handleSaveGripProfile} className="sm-btn sm-btn--primary sm-snapshot-btn"><Icon name="checkCircle" size={16} /> Профиль хвата</button>
              <span className="sm-note sm-note--inline">Опора/щипок/сдавливание — раздельно</span>
            </div>
            {holdDiag && <div className="sm-note">{holdDiag.verdict} · {holdDiag.details.join(' · ')}</div>}
            {smSectionHeader('Слабые фазы (4)')}
            <div className="sm-row sm-row--mb">
              {GRIP_OPTS.map(o=>{ const on = state.gripWeak.includes(o.id); return (
                <button type="button" key={o.id} onClick={()=>toggle('gripWeak', o.id)} aria-pressed={on} className="sm-choice">
                  <span className="sm-choice__dot" aria-hidden="true">{on ? <Icon name="check" size={12} /> : null}</span>
                  <span>{o.label}</span>
                </button> );})}
            </div>
            {weakPoints.filter(id=>{ const b = smBiomechForWeak(id); return b && ['grip_support','core_brace','conditioning','farmers_grip'].includes(b.weakPoint); }).map(id=>{
              const bio = smBiomechForWeak(id);
              if (!bio) return null;
              return <div key={id} className="sm-bio-card"><div className="sm-bio-card__title">{bio.label}</div><div className="sm-bio-card__text">{bio.biomechanicalReason}</div><div className="sm-bio-card__corr">{bio.corrections.join(' · ')}</div></div>;
            })}
            {weakPoints.some(id=>{ const b = smBiomechForWeak(id); return b && ['grip_support','core_brace','conditioning','farmers_grip'].includes(b.weakPoint); }) && smSectionHeader('Методы с выбором упражнения')}
            {weakPoints.map(id=>{ const bio = smBiomechForWeak(id); if (!bio || !['grip_support','core_brace','conditioning','farmers_grip'].includes(bio.weakPoint)) return null; return <div key={`pick-${id}`}>{smTop3Block(bio.weakPoint)}</div>; })}
            {smSectionHeader('Вспомогательное — диагностика хвата, бицепс, геркулес')}
            <div className="sm-note">Хват: провалы {gripFails}/3 (калибровка {gripFailsCal}/3) {gripFails>=2?'— профилактика: молот 3×12 + щипок 2×15': '— норма'} · осевая {axialOverload?'перегруз — чемодан 2×20 м': 'в норме'} · {axialQuant.text}</div>
            <div className="sm-note">Бюджет McGill: {axialQuant.breakdown.join(' · ')}</div>
            <div className="sm-note sm-note--gap">Нагрузка (ACWR) {acwr? `${acwr.ratio.toFixed(2)}` : '—'} · кондиция: рывки 8×10 сек/50 сек</div>
            {(() => {
              const sess = smCondSessionFor({ conditioningFail: state.conditioningFail || state.gripWeak.includes('conditioning'), mhvDecrementPct: vbtLoss?.lossPct ?? null });
              return (
                <div className="sm-box sm-box--info sm-mt-8">
                  <div className="sm-box__title">Кондиция → {sess.modality}</div>
                  <div className="sm-note sm-note--flat">{sess.sets}× {sess.work} / отдых {sess.rest} · {sess.hrZone} · {sess.note}</div>
                  <div className="sm-note">Все системы: {allSMCondSessions().map((s) => `${s.goal} ${s.sets}×${s.work}`).join(' · ')}</div>
                </div>
              );
            })()}
            <HubToggle checked={state.bicepsHistory} onChange={v=>setState(s=>({...s, bicepsHistory:v}))} label="Травма бицепса в прошлом" className="sm-toggle--mt" />
            <div className="sm-note">
              Риск бицепса {bicepsRisk.score}/100 ({bicepsRisk.level === 'high' ? 'высокий' : bicepsRisk.level === 'moderate' ? 'умеренный' : 'низкий'})
              {bicepsRisk.gate ? ' · ГЕЙТ: только лямки/нейтраль' : ''} · {bicepsRisk.lines.slice(-1)[0]}
            </div>
            <div className="sm-grid sm-grid--sm sm-mt">
              <HubNum label="Геркулес удержание" unit="сек" value={state.herculesSec} onChange={v=>setState(s=>({...s, herculesSec:v}))} placeholder="40" step={5} />
              <HubNum label="Геркулес вес" unit="кг/рука" value={state.herculesKg} onChange={v=>setState(s=>({...s, herculesKg:v}))} placeholder="160" step={5} />
              <HubNum label="Падения в медли" unit="шт" value={state.medleyDrops} onChange={v=>setState(s=>({...s, medleyDrops:v}))} placeholder="0" step={1} />
            </div>
            {holdEventDiag && <div className="sm-note">{holdEventDiag.lines.join(' · ')}</div>}
          </div>
        )}

        {tab==='mobility' && (
          <div>
            <div className="sm-section-title sm-tab-heading">Подвижность — присед над головой (OHS) 6 + асимметрия + качание</div>
            <div className="sm-grid sm-mb-8">
              <HubToggle checked={state.ohsHeelsFlat} onChange={v=>setState(s=>({...s, ohsHeelsFlat:v}))} label="Пятки плоско" />
              <HubToggle checked={!state.ohsKneeValgus} onChange={v=>setState(s=>({...s, ohsKneeValgus:!v}))} label="Колени без вальгуса" />
              <HubToggle checked={state.ohsHipBelowParallel} onChange={v=>setState(s=>({...s, ohsHipBelowParallel:v}))} label="Таз ниже параллели" />
              <HubToggle checked={state.ohsTrunkUpright} onChange={v=>setState(s=>({...s, ohsTrunkUpright:v}))} label="Корпус вертикально" />
              <HubToggle checked={state.ohsArmsOverMidfoot} onChange={v=>setState(s=>({...s, ohsArmsOverMidfoot:v}))} label="Руки над стопой" />
              <HubToggle checked={state.ohsLumbarNeutral} onChange={v=>setState(s=>({...s, ohsLumbarNeutral:v}))} label="Нейтраль поясницы" />
            </div>
            <div className="sm-box sm-mb-8" data-tone={ohs.level}>
              <div className="sm-box__title">Присед над головой (OHS) {ohs.totalScore}/6 {ohs.level==='ok'?'ОК':ohs.level==='warn'?'ВНИМАНИЕ':'КРИТ'} · провалы {ohs.failed} {ohs.primaryDriver? `· причина ${ohs.primaryDriver}`:''}</div>
              <div className="sm-note sm-note--flat">{ohs.recommendation} {ohs.needsPhysio?'· нужен врач':''}</div>
              <div className="sm-note">Нормы колено-стена (Knee-to-wall) ≥{OHS_NORMS.kneeToWallCm.optimal} см (порог {OHS_NORMS.kneeToWallCm.cutoff}), голеностоп {OHS_NORMS.ankleDeg.range}</div>
              {ohs.failed >= 2 && (
                <div data-sm="corr-mobility" className="sm-box sm-box--info sm-mt-8">
                  <div className="sm-box__title">OHS {ohs.failed}/6 → сначала мобильность (щадящие дозы −5%): {(smWeakPoints as string[]).filter((wp) => (smCauseByPhase as Record<string, string>)[wp] === 'mobility').join(', ') || 'yoke_pickup, stone_lap, log_clean'} · пауза-присед / фронт-присед с паузой / перекат + RDL</div>
                  <button type="button" onClick={() => setTab('correction')} className="sm-btn sm-btn--soft sm-correction-link">→ Открыть Коррекцию</button>
                </div>
              )}
              <div className="sm-row sm-row--tight sm-row--mt">
                <button type="button" onClick={handleSaveOHSSnap} className="sm-btn sm-btn--primary sm-snapshot-btn"><Icon name="checkCircle" size={16} /> Снапшот приседа (OHS)</button>
                <span className="sm-note sm-note--inline">{smOhsTrend && smOhsTrend.n >= 2 ? `тренд ${smOhsTrend.delta >= 0 ? '+' : ''}${smOhsTrend.delta} за ${smOhsTrend.n} зам.` : `история ${smOhsHist.length}/10`}</span>
              </div>
              <div className="sm-note">Пол атлета: {athleteSexLabel(athleteSex)}{athleteSex ? ' — нормы камня/йока по полу' : ' — укажи пол во вкладке Видео или в профиле'}</div>
            </div>
            <div className="sm-grid sm-mb">
              <HubNum label="Колено-стена (Knee-to-wall)" unit="см" value={state.kneeToWallCm} onChange={v=>setState(s=>({...s, kneeToWallCm:v}))} placeholder="12" step={1} />
              <HubNum label="Голеностоп" unit="°" value={state.ankleDeg} onChange={v=>setState(s=>({...s, ankleDeg:v}))} placeholder="35" step={1} />
            </div>
            <div className="sm-grid sm-mb">
              <HubNum label="YBT anterior L" unit="см" value={state.ybtAntL} onChange={v=>setState(s=>({...s, ybtAntL:v}))} placeholder="62" step={1} />
              <HubNum label="YBT anterior R" unit="см" value={state.ybtAntR} onChange={v=>setState(s=>({...s, ybtAntR:v}))} placeholder="60" step={1} />
              <HubNum label="YBT postmed L" unit="см" value={state.ybtPmL} onChange={v=>setState(s=>({...s, ybtPmL:v}))} placeholder="95" step={1} />
              <HubNum label="YBT postmed R" unit="см" value={state.ybtPmR} onChange={v=>setState(s=>({...s, ybtPmR:v}))} placeholder="96" step={1} />
              <HubNum label="YBT postlat L" unit="см" value={state.ybtPlL} onChange={v=>setState(s=>({...s, ybtPlL:v}))} placeholder="90" step={1} />
              <HubNum label="YBT postlat R" unit="см" value={state.ybtPlR} onChange={v=>setState(s=>({...s, ybtPlR:v}))} placeholder="91" step={1} />
              <HubNum label="Длина ноги (YBT)" unit="см" value={state.ybtLegLen} onChange={v=>setState(s=>({...s, ybtLegLen:v}))} placeholder="90" step={1} />
              <HubNum label="YBT-UQ L (лог)" unit="см" value={state.ybtUqL} onChange={v=>setState(s=>({...s, ybtUqL:v}))} placeholder="110" step={1} />
              <HubNum label="YBT-UQ R (лог)" unit="см" value={state.ybtUqR} onChange={v=>setState(s=>({...s, ybtUqR:v}))} placeholder="108" step={1} />
              <HubNum label="Side-hop 30с" unit="шт" value={state.sideHop} onChange={v=>setState(s=>({...s, sideHop:v}))} placeholder="32" step={1} />
            </div>
            {ybtDiag && <div className="sm-note sm-note--mb">{ybtDiag.lines.join(' · ')}</div>}
            {sideHopDiag && <div className="sm-note sm-note--mb">{sideHopDiag.text}</div>}
            <div className="sm-note sm-note--sm sm-note--mb">{SM_SCREENING_DISCLAIMER}</div>
            <div className="sm-mt" data-sm="ortho-screen">
              <OrthoScreenCard compact />
            </div>
            <div className="sm-row sm-row--tight sm-row--mb">
              <span className="sm-note sm-note--flat sm-note--lead">Подъём пятки 2.5 см (heel-raise)</span>
              <button type="button" onClick={()=>setState(s=>({...s, heelRetest:'better'}))} aria-pressed={state.heelRetest==='better'} className="sm-pill">Лучше</button>
              <button type="button" onClick={()=>setState(s=>({...s, heelRetest:'same'}))} aria-pressed={state.heelRetest==='same'} className="sm-pill">Без изм</button>
              <button type="button" onClick={()=>setState(s=>({...s, heelRetest:''}))} aria-label="Сбросить тест пятки" className="sm-pill">Сброс</button>
            </div>
            <div className="sm-grid">
              <HubNum label="Левая макс" unit="кг" value={state.leftMax} onChange={v=>setState(s=>({...s, leftMax:v}))} placeholder="100" step={2.5} />
              <HubNum label="Правая макс" unit="кг" value={state.rightMax} onChange={v=>setState(s=>({...s, rightMax:v}))} placeholder="102" step={2.5} />
            </div>
            {asymmetry && (
              <div className="sm-box sm-mt-8" data-tone={asymmetry.isCrit ? 'critical' : asymmetry.isAsym ? 'warn' : 'ok'}>
                <div className="sm-box__title">Асимметрия {asymmetry.diff}% {asymmetry.isCrit?'КРИТ ≥12%': asymmetry.isAsym?'ВНИМАНИЕ ≥7%':'— норма <7%'} {asymmetry.isAsym? `→ слабее ${asymmetry.weaker === 'left' ? 'слева' : 'справа'}`:''}</div>
                <div className="sm-note sm-note--flat">Пороги 7/12% — предиктор distal biceps tear (Heazlewood). {gripAsymDiag ? gripAsymDiag.text : ''}</div>
                <button type="button" onClick={handleSaveGripSnap} className="sm-btn sm-btn--primary sm-snapshot-btn sm-mt-8"><Icon name="checkCircle" size={16} /> Снапшот хвата (лев/прав)</button>
                {asymmetry.isAsym && (
                  <div data-sm="corr-split" className="sm-box sm-box--warn sm-mt-8">
                    <div className="sm-box__title">Слабее {asymmetry.weaker === 'left' ? 'слева' : 'справа'} → односторонняя добивка +1 сет (15–25%): farmers_grip → вис + молоток · grip_support → pinch block + axle hold</div>
                    <button type="button" onClick={() => setTab('correction')} className="sm-btn sm-btn--soft sm-correction-link">→ Открыть Коррекцию</button>
                  </div>
                )}
              </div>
            )}
            <div className="sm-grid sm-mt">
              <HubNum label="Рост (антро)" unit="см" value={state.anthroHeight} onChange={v=>setState(s=>({...s, anthroHeight:v}))} placeholder="182" step={1} />
              <HubNum label="Размах рук" unit="см" value={state.anthroArmSpan} onChange={v=>setState(s=>({...s, anthroArmSpan:v}))} placeholder="186" step={1} />
            </div>
            {anthroDiag && <div className="sm-note">{anthroDiag.loadAdvice} {anthroDiag.pickupAdvice} (tacky ≈{anthroDiag.tackyHeightCm}см)</div>}
            <div className="sm-grid sm-mt">
              <HubNum label="Качание боковое (Sway)" unit="см" value={state.swayCm} onChange={v=>setState(s=>({...s, swayCm:v}))} placeholder="2.5" step={0.5} />
              <HubToggle checked={state.tackyUsed} onChange={v=>setState(s=>({...s, tackyUsed:v}))} label="Смола липкая (tacky)" />
            </div>
            {swayDiag && <div className="sm-note">{swayDiag.text} · снимай видео сбоку 30 кадров/с</div>}
          </div>
        )}

        {tab==='video' && (
          <div>
            <div className="sm-section-title sm-tab-heading">Траектория и углы: качание (Sway) + скорость переноски</div>
            <div className="sm-note sm-note--flat sm-note--mb">Полевая методика: телефон сбоку 30 кадров/с, петля по горизонтали = качание. Скорость переноски: скорость ходьбы, м/с. Значения вносятся вручную; гониометр и разбор углов — ниже.</div>
            <div className="sm-box sm-box--plain sm-box--text sm-mb">Импорт Kinovea CSV убран 2026-09-27 — новых треков из CSV не будет. Всё остальное (качание, скорость, Энод, углы суставов, калибровка скорость-нагрузка, прогресс) работает как раньше.</div>
            <div className="sm-grid sm-grid--sm sm-mt">
              <HubNum label="Качание (Sway)" unit="см" value={state.swayCm} onChange={v=>setState(s=>({...s, swayCm:v}))} placeholder="3.2" step={0.5} />
              <HubNum label="Высота подъёма (yMax)" unit="см" value={state.yMaxCm} onChange={v=>setState(s=>({...s, yMaxCm:v}))} placeholder="85" step={5} />
              <HubNum label="VBT йок — скорость" unit="м/с" value={state.vbtYokeLast} onChange={v=>setState(s=>({...s, vbtYokeLast:v}))} placeholder="1.25" step={0.05} />
            </div>
            {swayDiag && <div className="sm-box sm-mt" data-tone={swayDiag.severity}><div className="sm-box__title">{swayDiag.text}</div><div className="sm-note sm-note--flat">Порог качания 3/5 см — {swayDiag.isReal?'реально выше порога':'в пределах шума'}</div></div>}
            {vbtLoss && <div className="sm-box sm-mt" data-tone={vbtLoss.exceeded ? 'critical' : 'ok'}><div className="sm-box__title">VBT потеря {vbtLoss.lossPct}% · {vbtLoss.zone} · {vbtLoss.recommendation}</div><div className="sm-note sm-note--flat">Порог carry 15% (Hindle stride 1.83м) vs TA 10% — VBT yoke {VBT_SS_THRESHOLDS.yoke_walk.optimalMin}/{VBT_SS_THRESHOLDS.yoke_walk.stopMin} м/с</div></div>}
            {smMetricTops.length > 0 && (
              <div data-sm="corr-video" className="sm-box sm-box--warn sm-mt">
                <div className="sm-box__title">Замер → коррекция: {smMetricTops.map((t) => `${t.tag} → ${t.name} ${t.dose}`).join(' · ')}</div>
                <button type="button" onClick={() => setTab('correction')} className="sm-btn sm-btn--primary sm-correction-link">→ Открыть Коррекцию</button>
              </div>
            )}
            <div className="sm-box sm-box--info sm-box--text sm-mt">VBT зоны: yoke {VBT_SS_THRESHOLDS.yoke_walk.optimalMin}-{VBT_SS_THRESHOLDS.yoke_walk.stopMin} · farmers {VBT_SS_THRESHOLDS.farmers_walk_heavy.optimalMin}/{VBT_SS_THRESHOLDS.farmers_walk_heavy.stopMin} · stone {VBT_SS_THRESHOLDS.atlas_stone_load.optimalMin}/{VBT_SS_THRESHOLDS.atlas_stone_load.stopMin} · log {VBT_SS_THRESHOLDS.log_press.optimalMin}/{VBT_SS_THRESHOLDS.log_press.stopMin} м/с</div>
            <div className="sm-grid sm-grid--wide sm-mt">
              <div className={`sm-box sm-box--text ${swayCm!=null ? 'sm-box--info' : 'sm-box--plain'}`}>Поправка Энода (Enode): было {swayCm ?? '—'} см → стало {enodeCorrected ?? '—'} см<br/><span className="sm-note sm-note--sm sm-note--flat">{swayCm ?? 0} ×1.08 −0.45 = {enodeCorrected ?? 0}</span></div>
              <div className="sm-box sm-box--info sm-box--text">Сетка: yoke 1.30/1.00<br/>farmers 1.40/1.10<br/>stone 0.45/0.30<br/>log 0.32/0.20 м/с — стоп при &lt;stopMin</div>
            </div>
            <details open className="sm-fold">
              <summary className="sm-fold__sum"><Icon name="camera" size={16} /> Видеоуглы с телефона (авто-скелет и точки → таблица)</summary>
              <div className="sm-fold__body">
                <VideoHubLinkCard
                  sport="sm"
                  exercise={state.poseLift}
                  returnTab="strongman_diagnostics_hub"
                  returnLabel="Стронг-диагностику"
                  onSyncResult={(r) => {
                    const rows = r.smAngleRows ?? [];
                    setState(s => ({
                      ...s,
                      ...(rows.length ? { poseCsv: s.poseCsv ? `${s.poseCsv}\n${rows.join('\n')}` : rows.join('\n') } : {}),
                      ...(r.barXLoopCm != null ? { swayCm: String(r.barXLoopCm) } : {}),
                    }));
                    setToast('Замеры из Видео-хаба PRO подтянуты');
                    setTimeout(() => setToast(''), 2500);
                  }}
                />
              </div>
            </details>
            <details className="sm-fold">
              <summary className="sm-fold__sum"><Icon name="ruler" size={16} /> Углы суставов с видео (нормы)</summary>
              <div className="sm-fold__body">
              <div className="sm-note sm-note--tight">Трекер поз → выгрузка таблицы (время,таз,колено,голеностоп,плечо) → вставь ниже. Йок: таз 30–46° / колено 43–65°; лог: плечо ≥150°.</div>
              <div className="sm-grid sm-grid--sm sm-mt">
                <HubPopupSelect label="Снаряд (углы)" value={state.poseLift} onChange={v=>setState(s=>({...s, poseLift:v}))} options={[{ id:'yoke_walk', label:'Йок (Yoke)' }, { id:'farmers_walk', label:'Фермер (Farmers)' }, { id:'log_press', label:'Лог (Log)' }]} />
                <HubPopupSelect label="Пол" value={state.poseSex} onChange={v=>setState(s=>({...s, poseSex:v as '' | 'male' | 'female'}))} options={[{ id:'', label:'Не указан' }, { id:'male', label:'Мужской' }, { id:'female', label:'Женский' }]} />
                <div className="sm-row sm-row--tight sm-row--end">
                  <button type="button" onClick={handlePoseParse} className="sm-btn sm-btn--primary sm-snapshot-btn"><Icon name="scan" size={16} /> Разобрать углы</button>
                  <button type="button" onClick={handleAutoAngles} className="sm-btn"><Icon name="ruler" size={16} /> Авто-углы (ROM)</button>
                </div>
              </div>
              <textarea value={state.poseCsv} onChange={e=>setState(s=>({...s, poseCsv:e.target.value}))} placeholder={'время,таз,колено,голеностоп,плечо\n0.00,24,8,90,170\n0.03,20,25,88,172'} className="sm-pose-csv" />
              {poseResult && <div className={`sm-box sm-box--text sm-mt ${poseResult.verdict === 'ok' ? 'sm-box--ok' : 'sm-box--warn'}`}>n={poseResult.n} · {ruVerdict(poseResult.verdict)} · {poseResult.lines.join(' · ')}</div>}
              {autoAngles && <div className="sm-box sm-box--info sm-box--text sm-mt">{ruVerdict(autoAngles.verdict)} · {autoAngles.lines.join(' · ')}</div>}
              </div>
            </details>
            <details className="sm-fold">
              <summary className="sm-fold__sum"><Icon name="activity" size={16} /> Калибровка скорость-нагрузка (рампа → r²≥0.85)</summary>
              <div className="sm-fold__body">
              <div className="sm-grid sm-grid--sm sm-mt">
                <HubPopupSelect label="Снаряд (профиль скорость-нагрузка)" value={state.lvpLift} onChange={v=>setState(s=>({...s, lvpLift:v}))} options={[{ id:'yoke_walk', label:'Йок (Yoke)' }, { id:'farmers_walk', label:'Фермер (Farmers)' }, { id:'stone_load', label:'Камень (Stone)' }, { id:'log_press', label:'Лог (Log)' }]} />
                <HubNum label="Скорость 50%" unit="м/с" value={state.lvp50} onChange={v=>setState(s=>({...s, lvp50:v}))} placeholder="1.90" step={0.05} />
                <HubNum label="Скорость 65%" unit="м/с" value={state.lvp65} onChange={v=>setState(s=>({...s, lvp65:v}))} placeholder="1.60" step={0.05} />
                <HubNum label="Скорость 75%" unit="м/с" value={state.lvp75} onChange={v=>setState(s=>({...s, lvp75:v}))} placeholder="1.40" step={0.05} />
                <HubNum label="Скорость 90%" unit="м/с" value={state.lvp90} onChange={v=>setState(s=>({...s, lvp90:v}))} placeholder="1.10" step={0.05} />
              </div>
              <div className="sm-row sm-row--tight sm-row--mt">
                <button type="button" onClick={handleLvpFit} className="sm-btn sm-btn--primary sm-snapshot-btn"><Icon name="activity" size={16} /> Fit LVP</button>
                <span className="sm-note sm-note--inline">{state.lvpResult || (smLvpStored ? `сохранён r² ${smLvpStored.r2}${smLvpStored.valid ? '' : ' — проверь'}` : 'рампа 50/65/75/90 → r²≥0.85')}</span>
              </div>
              </div>
            </details>
            <details className="sm-fold">
              <summary className="sm-fold__sum"><Icon name="trendingDown" size={16} /> Прогресс стронга (йок / фермер / лог / лестница)</summary>
              <div className="sm-fold__body">
              <div className="sm-grid sm-grid--sm sm-mt">
                <HubNum label="Йок 20 м" unit="сек" value={state.progYoke20m} onChange={v=>setState(s=>({...s, progYoke20m:v}))} placeholder="12.0" step={0.5} />
                <HubNum label="Фермер 40 м" unit="сек" value={state.progFarmers40m} onChange={v=>setState(s=>({...s, progFarmers40m:v}))} placeholder="28.0" step={0.5} />
                <HubNum label="Лог макс" unit="кг" value={state.progLogMax} onChange={v=>setState(s=>({...s, progLogMax:v}))} placeholder="110" step={2.5} />
                <HubNum label="Лестница камней" unit="кг" value={state.progStoneLadder} onChange={v=>setState(s=>({...s, progStoneLadder:v}))} placeholder="140" step={2.5} />
                <HubNum label="Вес тела" unit="кг" value={state.progBw} onChange={v=>setState(s=>({...s, progBw:v}))} placeholder="105" step={1} />
              </div>
              <div className="sm-row sm-row--tight sm-row--mt">
                <button type="button" onClick={handleSaveProgress} className="sm-btn sm-btn--primary sm-snapshot-btn"><Icon name="checkCircle" size={16} /> Снапшот прогресса</button>
                <span className="sm-note sm-note--inline">{smTrend ? `n=${smTrend.n} Δscore ${smTrend.scoreDelta} · best ${smTrend.bestScore} (${smTrend.bestDate})` : `история ${smProgressHist.length}/60`}</span>
              </div>
              </div>
            </details>
            <div className="sm-box sm-box--dashed sm-mt">
              <div className="sm-box__lead">Видео качания — измеряй боковое вручную: макс(x) − мин(x)</div>
              <div className="sm-range-note">Качание (Sway) 3 см — норма, больше 5 см — крит (McGill)</div>
            </div>
          </div>
        )}

        {tab==='correction' && (
          <div data-sm="corr-tab">
            <div className="sm-section-title sm-tab-heading">Коррекция движений — выбор движения → причина → методы с выбором упражнений</div>
            <div data-sm="corr-filters" className="sm-box sm-box--plain sm-mb-8">
              <div className="sm-box__label sm-box__label--mb">Подбор: уровень · зал · усталость{(state.corrLevel || state.corrEquipment.length || state.corrFatigue) ? '' : ' · без фильтров'}</div>
              <div className="sm-row sm-row--tight sm-row--mb">
                {SM_CORR_LEVELS.map((l) => (
                  <button type="button" key={l.id} data-sm="corr-filter-level" data-active={state.corrLevel === l.id ? 'true' : 'false'} aria-pressed={state.corrLevel === l.id} onClick={() => setState((s) => ({ ...s, corrLevel: s.corrLevel === l.id ? '' : l.id }))} className="sm-filter">{l.label}</button>
                ))}
              </div>
              <div className="sm-row sm-row--tight sm-row--mb">
                {SM_CORR_EQUIP.map((e) => (
                  <button type="button" key={e.id} data-sm="corr-filter-equip" data-active={state.corrEquipment.includes(e.id) ? 'true' : 'false'} aria-pressed={state.corrEquipment.includes(e.id)} onClick={() => setState((s) => ({ ...s, corrEquipment: s.corrEquipment.includes(e.id) ? s.corrEquipment.filter((x) => x !== e.id) : [...s.corrEquipment, e.id] }))} className="sm-filter">{e.label}</button>
                ))}
              </div>
              <div className="sm-row sm-row--tight">
                <button type="button" data-sm="corr-filter-fatigue" data-active={state.corrFatigue ? 'true' : 'false'} aria-pressed={state.corrFatigue} onClick={() => setState((s) => ({ ...s, corrFatigue: !s.corrFatigue }))} className="sm-filter">Щадящий при усталости</button>
              </div>
            </div>
            {smErrTags.tags.length > 0 && (
              <div data-sm="corr-errtags" className="sm-box sm-box--warn sm-mb-8">
                <div className="sm-box__label">Замер → ошибка: {smErrTags.text}</div>
                <div className="sm-note sm-note--flat">{smErrTags.tags.slice(0, 4).map((t) => {
                  const names = smCorrectivesByError(t as never).slice(0, 2).map((e) => e.target).join(' / ');
                  return `${SM_ERROR_TAG_RU[t as never] || t} → ${names}`;
                }).join(' · ')}</div>
              </div>
            )}
            {smWeakPoints.length === 0 && (
              <div data-sm="corr-empty" className="sm-box sm-box--plain sm-box--text">Выбери 1–4 слабые фазы на табах Жим / Переноски / Загрузки / Хват — здесь появится топ-3 с дозой, кью и прогрессией.</div>
            )}
            {smWeakPoints.map((wp) => {
              const cause = (smCauseByPhase as Record<string, string>)[wp as string];
              const tops = (smCorrTops as Record<string, ReturnType<typeof correctivesForSMWeakPoint>>)[wp as string] || [];
              return (
                <div key={wp as string} data-sm="corr-card" className="sm-bio-card">
                  <div className="sm-bio-card__title">{SM_WEAKPOINT_LABELS[wp as SMWeakPoint] || String(wp)} <span className="sm-bio-card__cause">· {cause ? `причина: ${SM_WEAK_CAUSE_LABELS[cause as keyof typeof SM_WEAK_CAUSE_LABELS] || cause}` : 'причина: техника (данных мало)'}</span></div>
                  {tops.length === 0 && (
                    <div data-sm="corr-empty-phase" className="sm-box sm-box--warn sm-box--text sm-mt-8">Под фильтры (зал/уровень) ничего не подошло — ослабь фильтры выше.</div>
                  )}
                  {tops.map((c) => (
                    <div key={c.id} data-sm="corr-row" className="sm-corr-row">
                      <div className="sm-corr-row__head">
                        <button type="button" data-sm="corr-star" data-active={smPrefCorr[wp as string] === c.id ? 'true' : 'false'} onClick={() => setSmPrefCorr((prev) => {
                          const next = { ...prev };
                          if (next[wp as string] === c.id) delete next[wp as string];
                          else next[wp as string] = c.id;
                          return next;
                        })} aria-pressed={smPrefCorr[wp as string] === c.id} aria-label={`Предпочитаемая коррекция: ${c.target}`} className="sm-star"><Icon name="star" size={16} /></button>
                        <span><Icon name={c.kind === 'technique' ? 'target' : c.kind === 'strength' ? 'dumbbell' : 'layers'} size={14} /> {c.kind === 'technique' ? 'Техника' : c.kind === 'strength' ? 'Сила' : 'Стабильность'} · {c.target}</span>
                      </div>
                      <div className="sm-note sm-note--tight">Доза: {c.protocolAdj.sets}×{c.protocolAdj.reps} @{c.protocolAdj.pct}% · RIR {c.protocolAdj.rir} · {c.protocolAdj.tempo} · отдых {c.protocolAdj.restSeconds}с · <span className="sm-em">{c.doseNote}</span></div>
                      <div className="sm-note sm-note--tight">Кью: {c.cues[0]}</div>
                      <div className="sm-note sm-note--tight">Прогрессия: {c.progression} · Регресс: {c.regression}</div>
                      <div className="sm-note sm-note--tight sm-note--sm">Ошибки: {c.errors.join('; ')} · Источник: {c.source}</div>
                      {(() => {
                        let d: ReturnType<typeof simulateSMCorrection> = null;
                        try {
                          const repsNum = parseInt(String(c.protocolAdj.reps ?? ''), 10);
                          d = simulateSMCorrection(smPlan, { weakPoint: wp as any, corrId: c.id, sets: c.protocolAdj.sets, reps: Number.isFinite(repsNum) ? repsNum : undefined });
                        } catch { d = null; }
                        if (!d) return null;
                        return (
                          <div data-sm="corr-sim" className="sm-box sm-box--info sm-box--text sm-mt-8">
                            <b className="sm-em">Симуляция:</b> {d.summary} · ≈{d.weightEst} кг{d.distanceEstM > 0 ? ` · ≈${d.distanceEstM} м` : ''} · тоннаж {d.tonnageEst} · покрытие {d.coverageBefore}→{d.coverageAfter}{d.coveredFlip && <span className="sm-flag-warn"><Icon name="alertTriangle" size={12} /> проверь</span>}
                          </div>
                        );
                      })()}
                    </div>
                  ))}
                </div>
              );
            })}
            {smCorrSession.length > 0 && (
              <div data-sm="corr-session" className="sm-box sm-box--ok sm-mb-8">
                <div className="sm-box__title">Сессия коррекции (техника → сила → стабильность, ≤6)</div>
                <div className="sm-note sm-note--flat">{smCorrSession.map((c) => `${c.id} ${c.protocolAdj.sets}×${c.protocolAdj.reps} @${c.protocolAdj.pct}%`).join(' · ')}</div>
              </div>
            )}
            {smCorrBlock.length > 0 && (
              <div data-sm="corr-block" className="sm-box sm-box--info sm-mb-8">
                <div className="sm-box__title">Волна коррекции ({smCorrBlock.length} нед, доза причины)</div>
                <div className="sm-note sm-note--flat">{smCorrBlock.map((w) => `нед${w.week} ${w.name} ${w.sets}×`).join(' · ')}</div>
                <div data-sm="corr-block-lines" className="sm-note">{smCorrBlock.slice(0, 2).map((w) => `нед${w.week}: ${w.lines.slice(0, 2).join(' · ')}`).join(' | ')}</div>
              </div>
            )}
            {smWeakPoints.length > 0 && (
              <button type="button" data-sm="corr-apply" onClick={applyToConstructor} className="sm-btn sm-btn--primary sm-btn--block sm-corr-apply"><Icon name="syringe" size={16} /> Коррекцию в Стронг ({smCorrSession.length} упр.{Object.keys(smPrefCorr).length ? ` · выбрано ${Object.keys(smPrefCorr).length}` : ''})</button>
            )}
          </div>
        )}
      </div>

      <div className="sm-panel sm-summary-panel">
        <div className="sm-section-title sm-summary-title">Итог и применение</div>
        {smAudit && (
          <div data-sm="sm-plan-audit" className="sm-card sm-audit">
            <div className="sm-audit__title">
              Аудит плана: {smAudit.hasPlan ? `покрытие фаз ${smAudit.coveredCount}/${SM_ALL_PHASES.length} · сетов ${smAudit.totalSets} · раб. недель ${smAudit.workWeeks}` : 'план стронга не собран — собери в Стронг-конструкторе'}
            </div>
            {smAudit.hasPlan && (
              <div data-sm="sm-coverage" className="sm-coverage">
                {SM_ALL_PHASES.map(ph => { const c = smAudit.byPhase[ph]; const worst = smAudit.worstPhase === ph; return (
                  <span key={ph} title={`${SM_WEAKPOINT_LABELS[ph]} — ${ruCount(c.sets, RU_SETS)}`} data-covered={c.covered?'true':'false'} data-worst={worst?'true':'false'} className="sm-cov">{SM_PHASE_SHORT[ph] || ph} {c.sets}</span>
                ); })}
              </div>
            )}
            {smAudit.hasPlan && smAudit.worstPhase && (
              <button type="button" data-sm="sm-worst" onClick={selectSmWorstPhase} className="sm-btn sm-btn--soft sm-worst-btn"><Icon name="target" size={16} /> Худшая фаза: {SM_WEAKPOINT_LABELS[smAudit.worstPhase]} ({ruCount(smAudit.byPhase[smAudit.worstPhase].sets, RU_SETS)}) → разобрать</button>
            )}
            <div className="sm-row sm-row--tight sm-row--mt">
              <button type="button" data-sm="sm-inject" onClick={handleInjectSM} className="sm-btn sm-btn--primary sm-inject-btn"><Icon name="syringe" size={16} /> Вставить коррекции в план ({smWeakPoints.length})</button>
              {hasInjectPrev && <button type="button" data-sm="sm-rollback" onClick={handleRollbackSM} className="sm-btn sm-rollback-btn"><Icon name="refresh" size={16} /> Откат</button>}
            </div>
            {smInjectMsg && <div data-sm="sm-inject-msg" className={`sm-inject-msg ${smInjectMsg.startsWith('Вставлено') || smInjectMsg.startsWith('Откат') ? 'is-ok' : 'is-warn'}`}>{smInjectMsg}</div>}
          </div>
        )}
        {/* ROUND-10: превью моста — что уедет в конструктор (паритет с ТА/арм/армлифтингом) */}
        <div className="sm-card sm-bridge-preview" data-sm="bridge-preview">
          <b><Icon name="inbox" size={16} /> Что уедет в конструктор</b>
          {(() => {
            try {
              const lines: string[] = [];
              const phases = (smWeakPoints as string[]) || [];
              if (phases.length) {
                lines.push(`Фазы: ${phases.map((p) => SM_WEAKPOINT_LABELS[p as keyof typeof SM_WEAKPOINT_LABELS] || p).join(', ')}`);
                const pref = phases.map((p) => `${SM_PHASE_SHORT[p] || p}→${(smPrefCorr as Record<string, string>)[p] || 'авто'}`);
                lines.push(`Предпочтения: ${pref.join(' · ')}`);
                // ROUND-10: честный пустой стейт по фазам — иначе фаза без вариантов молча исчезает из превью
                const perPhase = phases.map((p) => {
                  let top: any[] = [];
                  try {
                    top = rankCorrectionsForSMLibrary(p as any, {
                      cause: ((smCauseByPhase as Record<string, string>)[p] || null) as never,
                      level: smCorrFilter.level,
                      equipment: smCorrFilter.equipment,
                      fatigueSensitive: smCorrFilter.fatigueSensitive,
                      mobilityRestrictions: smCorrFilter.mobilityRestrictions,
                    });
                  } catch { top = []; }
                  const prefId = (smPrefCorr as Record<string, string>)[p];
                  const pick = (prefId && top.find((c) => c.id === prefId)) || top[0];
                  const label = SM_PHASE_SHORT[p] || p;
                  if (!pick) return `${label} → ⊘ нет вариантов под фильтр`;
                  const pr = pick.protocolAdj || pick.protocol || {};
                  return `${label} → ${pick.name} ${pr.sets ?? '?'}×${pr.reps ?? '?'}${pr.pct ? ` @${pr.pct}%` : ''}`;
                });
                lines.push(`Фаза → упражнение: ${perPhase.join(' · ')}`);
              }
              if (smCorrSession.length) {
                lines.push(`Сессия: ${smCorrSession.map((c) => `${c.id} ${c.protocolAdj.sets}×${c.protocolAdj.reps}`).join('; ')}`);
              }
              if (smCorrBlock.length) {
                lines.push(`Блок: ${smCorrBlock.length} нед · сеты ${smCorrBlock.map((w) => w.sets).join('-')} · первая «${smCorrBlock[0].name}»`);
              }
              const causes = Object.entries(smCauseByPhase as Record<string, string>).filter(([, v]) => !!v);
              if (causes.length) lines.push(`Причины: ${causes.map(([k, v]) => `${SM_PHASE_SHORT[k] || k}: ${v}`).join(', ')}`);
              if (state.corrEquipment.length) lines.push(`Зал (приоритет приёмника): ${state.corrEquipment.join(', ')} · уровень ${smCorrFilter.level}`);
              if (asymmetry?.isAsym) lines.push(`Асимметрия ${asymmetry.diff}% — слабая сторона: ${asymmetry.weaker} (унилатеральная добивка)`);
              if (!lines.length) return <div className="sm-bridge-lines" data-sm="bridge-empty">Нечего отправлять — нет слабых фаз/причин (баланс).</div>;
              return <div className="sm-bridge-lines">{lines.map((l, i) => <div key={i}>{l}</div>)}</div>;
            } catch { return null; }
          })()}
        </div>
        <details className="sm-card sm-details sm-summary-details">
          <summary className="sm-details__sum">Сводка расчёта — находки, ранжир, спец-блок</summary>
          <div className="sm-details__body sm-summary-details__body">
        <div className="sm-note sm-note--flat">Находки: {scoring.findings.map(f=>f.text).join(' · ') || '—'}</div>
        {scoring.floors.length>0 && <div className="sm-note sm-note--flat">Пороги: {scoring.floors.join(' · ')}</div>}
        <div className="sm-note sm-note--flat sm-note--lead">Выбрано: {weakPoints.length? weakPoints.join(' · ') : '— баланс'} {smWeakPoints.length? `→ ${smWeakPoints.join(' · ')}` : ''}</div>
        {smRankTop.length > 0 && <div className="sm-note sm-note--flat">Ранжир: {smRankTop.map((c) => `${c.name} ${c.protocol.sets}×${c.protocol.reps} @${c.protocol.pct}%`).join(' · ')}</div>}
        {smSpec && <div className="sm-note sm-note--flat">Спец-блок {smSpec.totalWeeks}нед: {smSpec.weeks.slice(0, 3).map((w) => `нед${w.week} ${Object.values(w.targetSets)[0]}×5`).join(' · ')}… · {smSpec.rationale[0]}</div>}
        {logDiamCls && <div className="sm-note sm-note--flat">Диаметр: {logDiameterNote(logDiamCm)}{scaledLogAttempts ? ` → ${scaledLogAttempts.opener}/${scaledLogAttempts.second}/${scaledLogAttempts.third} кг` : ''}</div>}
        <div className="sm-note sm-note--flat">Пол: {athleteSexLabel(athleteSex)}{sexStonePull ? ` · ${sexStonePull.lines.join(' · ')}` : ''}</div>
        {stonePhase && <div className="sm-note sm-note--flat">Фазы камня: {stonePhase.lines.join(' · ')}</div>}
        {carrySplitDiag && <div className="sm-note sm-note--flat">Отрезки: {carrySplitDiag.lines.join(' · ')}</div>}
        <div className="sm-note sm-note--flat">Бицепс: {bicepsRisk.score}/100 ({bicepsRisk.level === 'high' ? 'высокий' : bicepsRisk.level === 'moderate' ? 'умеренный' : 'низкий'}){bicepsRisk.gate ? ' · ГЕЙТ: только лямки/нейтраль' : ''}</div>
        {holdEventDiag && <div className="sm-note sm-note--flat">Ивент-холд: {holdEventDiag.lines.join(' · ')}</div>}
        {formatPlan && <div className="sm-note sm-note--flat">Формат ({SM_EVENT_FORMAT_LABEL[state.eventFormat]}): {formatPlan.lines.join(' · ')}</div>}
        {autoAngles && <div className="sm-note sm-note--flat">Авто-углы: {autoAngles.lines.join(' · ')}</div>}
          </div>
        </details>
        <div className="sm-section-title sm-year-title" data-sm="year-settings">Неделя и год</div>
        <div className="sm-grid sm-mb">
          <HubNum label="Спец-блок" unit="нед (4–8)" value={state.specWeeks} onChange={v=>setState(s=>({...s, specWeeks:v}))} placeholder="6" step={1} />
          <HubNum label="Год: старт-неделя" unit="нед" value={state.annualStartWeek} onChange={v=>setState(s=>({...s, annualStartWeek:v}))} placeholder="1" step={1} />
        </div>
        {/* Нижняя панель действий: primary «Применить» + экспорт/бэкап в одном ряду */}
        <div className="sm-actionbar" data-sm="action-bar">
          <button type="button" data-sm="apply-bottom" onClick={applyToConstructor} className="sm-btn sm-btn--primary sm-action-apply">→ Применить в Стронг-конструктор ({weakPoints.join(', ') || 'баланс'})</button>
          <button type="button" data-sm="export-html" onClick={handleExport} aria-label="Выгрузка отчёта (HTML)" className="sm-btn sm-action-btn"><Icon name="file" size={16} /> Выгрузка (HTML)</button>
          <button type="button" data-sm="print" onClick={handlePrint} aria-label="Печать сводки" className="sm-btn sm-action-btn"><Icon name="download" size={16} /> Печать</button>
          <button type="button" data-sm="export-csv" onClick={handleExportCsv} aria-label="Выгрузить таблицу (CSV)" className="sm-btn sm-action-btn"><Icon name="download" size={16} /> Выгрузка (CSV)</button>
          <button type="button" data-sm="export-ics" onClick={handleExportIcs} aria-label="Календарь спец-блока (ICS)" className="sm-btn sm-action-btn"><Icon name="calendar" size={16} /> Календарь (ICS)</button>
          <button type="button" data-sm="export-annual" onClick={handleSaveAnnual} aria-label="Отправить в годовой план" className="sm-btn sm-action-btn"><Icon name="calendar" size={16} /> В годовой план</button>
          <button type="button" data-sm="export-backup" onClick={handleSMBackup} aria-label="Скачать резервную копию" className="sm-btn sm-action-btn"><Icon name="download" size={16} /> Резервная копия</button>
          {/* Wave-0 Э0.4: восстановление из файла — без него «бэкап» был односторонним */}
          <label data-sm="export-restore" className="sm-btn sm-action-btn sm-restore">
            <Icon name="refresh" size={16} /> Восстановить
            <input
              type="file"
              accept="application/json,.json"
              aria-label="Восстановить из файла бэкапа"
              onChange={(e) => { const f = e.target.files?.[0]; if (f) handleSMRestore(f); e.target.value = ''; }}
              className="sm-restore__input"
            />
          </label>
        </div>
        <div className="sm-storage-note">Хранилище: {(smStoreBytes.total / 1024).toFixed(1)} КБ · защита от переполнения (истории урезаются, чужие ключи не трогаем)</div>
      </div>

    </div>
  );
};

export default StrongmanDiagnosticsHub;
