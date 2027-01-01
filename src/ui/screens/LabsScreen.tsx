import { localIsoDate } from '../../core/local-date';
import React, { useState, useMemo, useCallback, useRef, useEffect } from 'react';
import { HeroImg } from '../HeroImg';
import { RISK_SYSTEMS, ALL_RISK_SYSTEMS, REQUIRED_LABS_PER_PHASE, ucumInfo } from '../../core/constants';
import type { RiskResult, LabPoint } from '../../core/types';
import { calculateRiskFromAnalyses } from '../../engines/risk-calculator-v2.engine';
import { ruCount, RU_MARKERS } from '../../engines/ru-plural';
import { calculatePenaltyCoefficients } from '../../engines/labs-penalty.engine';
import { LabDiaryTab } from './LabsScreen_parts/LabDiaryTab';
import { computeLabIndexDetails, type LabIndexDetail } from '../../engines/labs-indices.engine';
import {
  interpretLabs,
  computeHOMA_IR,
  computeHealthIndices,
  type LabCompositeResult,
} from '../../engines/lab-analysis.engine';
import { cycleStateFromProfile } from '../../engines/female-cycle-phase.engine';
import { analyzeLabDrugCorrelation, type LabDrugAlert } from '../../engines/lab-pharma-correlation.engine';
import { getDrugsToNormalizeMarker, getMarkerName } from '../../data/support-lab-effects';
import { PHARMA_DB } from '../../core/pharma-database';
import { LabsScoreCard } from '../components/LabsScoreCard';
import { LABS_ACCENT, LABS_CARD, LABS_SYSTEM_GROUPS } from './LabsScreen_parts/LabsUI';
import { labsWithAlpha } from './LabsScreen_parts/LabsUI';
import { NativeIcon, type NativeIconName } from '../native/NativeIcons';
// Вкладка «Риски (ТЗ)» удалена (аудит, проход 69): маркеры T4 интегрированы в фазы,
// а механизм-модель считается ниже по фактическим препаратам курса (`calculateTzSpecRisk`).
import { getRiskColor } from '../../core/utils/risk-colors';
import { useDataLink, notifyDataChange } from '../../core/data-link';
import { calculateTzSpecRisk, type TzSpecResult, type TzSpecOrganResult } from '../../engines/risk-engine-tz-spec';
import { buildTzInputCore } from '../../engines/support-plan/engine-helpers';
import { courseToTzDrugs, courseProfileModifiers, readSupportIds } from '../../engines/risk-course-drug';
import { courseDurationWeeks } from '../../engines/risk-course-duration';
import { canonicalLabValues } from '../../engines/lab-code-bridge';
import { readFlatLabs } from '../../engines/lab-flat';
import { db } from '../../core/db';
import { LabsResults } from './LabsScreen_parts/LabsResults';
import { LabsSchedule } from './LabsScreen_parts/LabsSchedule';
import { LabsOverview } from './LabsScreen_parts/LabsOverview';
import LabsCatalogTab from './LabsScreen_parts/LabsCatalogTab';
import { LabCompareLabel } from './LabsScreen_parts/LabCompareLabel';
import { trendPointStyle, trendSparklineDash } from './LabsScreen_parts/lab-trend-visuals';
import LabsProblemPanelsTab from './LabsScreen_parts/LabsProblemPanelsTab';
import {
  describeOcrFailure,
  processUploadedFile,
  saveParsedLabs,
  type ParsedLabValue,
  type OCRResult,
} from '../../core/ocr-engine';
import { LAB_PROVIDER_LABELS, type LabProviderId } from '../../core/lab-providers';
import { adaptLabMeasurementAndRef } from '../../core/lab-reference-adapter';
import { mergeLabAiCandidates } from '../../core/lab-ai-merge';
import { recognizeFoodPhoto } from '../../engines/food-vision.engine';
import { applyLabsSummaryToProfile } from '../../core/labs-profile-sync';
import { getProfile, updateProfile } from '../../core/profile-manager';
import { PopupNumber, PopupBool, PopupSelect } from '../components/PopupXxx';
import {
  normalizedRatio,
  normalizeLabMeasurement,
  ratioPercentLabel,
  resolveLabMarker,
  sameLabUnit,
} from '../../core/labs-mapping';
import { labValueLabel } from '../../core/lab-value-label';
// Проход 155: ручной ввод значения — тем же чтением, что и расчёт (`labFieldEntry`:
// число + знак границы), иначе «>1000» либо отвергался, либо становился точным 1000.
import { labFieldEntry, labFieldUnreadReason } from '../../engines/support-plan/lab-field-number';
// Проход 157: дата по умолчанию — местная дата бланка, а не UTC-срез момента ввода.
import { todayLabDate } from './LabsScreen_parts/lab-entry-date';
import { computeMarkerDeviations, type MarkerRiskSummary } from './LabsScreen_parts/lab-marker-risks';
import {
  computeLabTrends,
  getTrendColor,
  getTrendIcon,
  getTrendInsights,
  exportTrendsToCSV,
  type LabTrend,
} from '../../engines/lab-trend.engine';
import { getCorrectionIds, getMarkerMap } from '../../data/lab-marker-map';
// Проход 208: границы нормы можно взять из пресета лаборатории или из бланка.
import {
  LAB_SOURCES,
  labsWithPresets,
  labPreset,
  presetForEntry,
  blankRange,
  refSourceLabel,
  type LabId,
} from '../../data/lab-reference-presets';
import { SYSTEM_INFO_ALL } from '../../core/risk-info';
import { isDesktopApp, isNativeApp } from '../../core/app-platform';
import { ensureLabsApkStyles } from './LabsScreen_parts/labs-apk-loader';
import {
  dataUrlToFile,
  dataUrlToFileAsync,
  saveCsvApk,
  printHtmlApk,
  copyOrShareText,
  shareOutcomeLabel,
} from '../../core/apk-share';

ensureLabsApkStyles();

/** LabsHeroStats — сводка hero, ТОЛЬКО APK (isNativeApp гейт). Telegram не рендерит. */
const LabsHeroStats: React.FC<{
  markers: number;
  completionPct: number;
  alerts: number;
}> = ({ markers, completionPct, alerts }) => (
  <div className="labs-hero-stats" aria-label="Сводка анализов">
    <div className="labs-hero-stat">
      <span className="labs-hero-stat-v">{markers}</span>
      <span className="labs-hero-stat-l">маркеров</span>
    </div>
    <div className="labs-hero-stat">
      <span className="labs-hero-stat-v">{completionPct}%</span>
      <span className="labs-hero-stat-l">панель готова</span>
    </div>
    <div className="labs-hero-stat">
      <span className="labs-hero-stat-v">{alerts}</span>
      <span className="labs-hero-stat-l">тревог</span>
    </div>
  </div>
);
import { RiskVerificationList } from './RiskScreen_parts/RiskVerificationList';

const NO_LABS_KEY = 'he_force_no_labs';
const NO_LABS_SYSTEMS_KEY = 'he_no_labs_systems';

export function getGlobalNoLabs(): boolean {
  try {
    return localStorage.getItem(NO_LABS_KEY) === 'true';
  } catch {
    return false;
  }
}
export function setGlobalNoLabs(v: boolean) {
  try {
    localStorage.setItem(NO_LABS_KEY, String(v));
  } catch {}
}
// Стабильный снимок: `getNoLabsSystems()` читают в 2-секундном опросе (RiskScreen),
// и новый массив на каждый вызов перерисовывал экран, даже когда в localStorage
// ничего не менялось. Пока строка склада та же — отдаём тот же массив; пустой
// список (и недоступное хранилище) — одна константа.
const EMPTY_NO_LABS_SYSTEMS: string[] = [];
let noLabsSystemsRaw: string | null = null;
let noLabsSystemsCache: string[] = EMPTY_NO_LABS_SYSTEMS;
export function getNoLabsSystems(): string[] {
  try {
    const raw = localStorage.getItem(NO_LABS_SYSTEMS_KEY) || '[]';
    if (raw === noLabsSystemsRaw) return noLabsSystemsCache;
    const parsed = JSON.parse(raw);
    noLabsSystemsRaw = raw;
    noLabsSystemsCache = Array.isArray(parsed) ? parsed : EMPTY_NO_LABS_SYSTEMS;
    return noLabsSystemsCache;
  } catch {
    return EMPTY_NO_LABS_SYSTEMS;
  }
}
export function setNoLabsSystems(systems: string[]) {
  try {
    localStorage.setItem(NO_LABS_SYSTEMS_KEY, JSON.stringify(systems));
  } catch {}
}

const PHASE_LABELS: Record<string, string> = {
  baseline: 'Базовый',
  on_cycle: 'На курсе',
  bridge: 'Мост',
  pct: 'ПКТ',
  post_pct: 'После ПКТ',
};

const PROFILE_PHASE_TO_LABS_PHASE: Record<string, string> = {
  baseline: 'baseline',
  course: 'on_cycle',
  bridge: 'bridge',
  pct: 'pct',
  post_pct: 'post_pct',
  fertility: 'post_pct',
};

const sameStringArray = (a: string[], b: string[]) => a.length === b.length && a.every((v, i) => v === b[i]);

const sysLabels: Record<string, string> = {
  cardio: 'Сердечно-сосудистая',
  hepatic: 'Печень',
  renal: 'Почки',
  neuro: 'Нервная система',
  endocrine: 'Эндокринная',
  hematologic: 'Кровь',
  reproductive: 'Репродуктивная',
  musculoskeletal: 'Мышечная',
  metabolic: 'Метаболизм',
  urinalysis: 'Моча',
  other: 'Прочее',
};

// LABS_SYSTEM_GROUPS теперь единый из LabsUI (дедуп, было 3 копии)

function getSystemForCode(code: string): string | undefined {
  const upper = code.toUpperCase();
  for (const [sys, codes] of Object.entries(LABS_SYSTEM_GROUPS)) {
    if (codes.includes(upper)) return sys;
  }
  const markerInfo = getMarkerMap(upper);
  if (markerInfo?.system) return markerInfo.system;
  return undefined;
}

const CATALOG_LAB_DESCRIPTIONS: Record<string, string> = {
  ALT: 'Аланинаминотрансфераза. Ключевой маркёр повреждения печени. Повышается при гепатотоксичности ААС.',
  AST: 'Аспартатаминотрансфераза. Маркёр повреждения печени и мышц. Соотношение AST/ALT — дифференциальная диагностика.',
  HCT: 'Гематокрит. Объёмная доля эритроцитов. Повышается на ААС — риск тромбоза при >52%.',
  HGB: 'Гемоглобин. Транспорт кислорода. Повышается на эритропоэтиках и ААС.',
  PLT: 'Тромбоциты. Участвуют в свёртывании. Снижаются при некоторых ААС и антикоагулянтах.',
  WBC: 'Лейкоциты. Показатель иммунного статуса и воспаления.',
  TT: 'Общий тестостерон. Сумма свободного и связанного с SHBG и альбумином тестостерона.',
  E2: 'Эстрадиол. Основной эстроген. Ароматизируется из тестостерона. Контролировать на курсе.',
  PRL: 'Пролактин. Может расти на нандролоне, тренболоне и некоторых ААС.',
  LH: 'Лютеинизирующий гормон. Стимулирует выработку тестостерона в тестикулах. Подавлен на курсе.',
  FSH: 'Фолликулостимулирующий гормон. Стимулирует сперматогенез. Подавлен на курсе.',
  SHBG: 'Глобулин, связывающий половые гормоны. Снижается на оральных ААС, повышается при гипертиреозе.',
  CRP: 'С-реактивный белок. Неспецифический маркёр воспаления. Высокий — фактор сердечно-сосудистого риска.',
  HBA1C: 'Гликированный гемоглобин. Средний уровень глюкозы за 3 месяца. Скрининг диабета.',
  LDL: 'Липопротеины низкой плотности. «Плохой» холестерин. Растёт на многих ААС и ГХСБ.',
  HDL: 'Липопротеины высокой плотности. «Хороший» холестерин. Падает на оральных ААС и некоторых инъекционных.',
  TG: 'Триглицериды. Растут на ААС, особенно при потреблении простых углеводов.',
  GLU: 'Глюкоза крови натощак. Скрининг инсулинорезистентности и диабета.',
  INS: 'Инсулин. Повышен при инсулинорезистентности. Гормон роста и набора массы.',
  HOMA: 'HOMA-IR. Инсулин × Глюкоза / 22.5. >2.7 — инсулинорезистентность.',
  CREATININE: 'Креатинин. Продукт распада креатина. Маркёр функции почек.',
  CORTISOL: 'Кортизол. Гормон стресса. Подавляется некоторыми ААС и ГХСБ.',
  IGF1: 'Инсулиноподобный фактор роста-1. Опосредует эффекты ГР. Маркёр анаболического статуса.',
  TSH: 'Тиреотропный гормон. Регулирует функцию щитовидной железы.',
  FT3: 'Свободный трийодтиронин. Активная форма гормона щитовидной железы.',
  FT4: 'Свободный тироксин. Предшественник T3. Контроль функции щитовидной железы.',
  FERRITIN: 'Ферритин. Депозит железа в организме. Повышен при воспалении, гемохроматозе, на курсе.',
  VITD: '25(OH) витамин D. Влияет на иммунитет, экспрессию генов, уровень тестостерона, здоровье костей.',
  ALP: 'Щелочная фосфатаза. Маркёр холестаза и костного обмена.',
  BIL: 'Билирубин общий. Продукт распада гема. Маркёр функции печени и гемолиза.',
  ALB: 'Альбумин. Белок плазмы, отражает нутритивный статус и функцию печени.',
  TP: 'Общий белок плазмы. Отражает нутритивный статус и функцию печени.',
  EGFR: 'Расчётная скорость клубочковой фильтрации. Ключевой маркёр функции почек.',
  UA: 'Мочевая кислота. Пуриновый обмен. Повышается на ААС — риск подагры.',
  DHEA_S: 'ДГЭА-С. Надпочечниковый андроген. Предшественник тестостерона.',
  AMH: 'Антимюллеров гормон. Маркёр овариального резерва и функции тестикул.',
  PSA: 'Простатический специфический антиген. Скрининг патологии простаты.',
  K: 'Калий. Основной внутриклеточный катион. Контроль электролитов на курсе.',
  NA: 'Натрий. Основной внеклеточный катион. Регуляция водного баланса.',
  CA: 'Кальций. Минерал для костей и мышечного сокращения.',
  P: 'Фосфор. Участвует в энергетическом обмене и костной ткани.',
  MG: 'Магний. Кофактор многих ферментов. Влияет на сон и восстановление.',
  B12: 'Витамин B12. Кобаламин. Участвует в кроветворении и работе нервной системы.',
  FOL: 'Фолат. Витамин B9. Участвует в синтезе ДНК и гомоцистеиновом обмене.',
  TIBC: 'Общая железосвязывающая способность. Маркёр метаболизма железа.',
  D_DIMER: 'D-димер. Продукт распада фибрина. Маркёр тромбообразования.',
  FIBRINOGEN: 'Фибриноген. Фактор свёртывания. Повышается при воспалении.',
  TROPONIN: 'Тропонин. Маркёр повреждения миокарда. Высокая специфичность.',
  BNP: 'Натрийуретический пептид. Маркёр сердечной недостаточности.',
};

const MAIN_LAB_TABS: { id: MainLabTab; label: string; icon: NativeIconName }[] = [
  { id: 'lab', label: 'Анализы', icon: 'flask' },
  { id: 'risks', label: 'Риски и индексы', icon: 'alertTriangle' },
];

type MainLabTab = 'hero' | 'lab' | 'risks';

const LAB_SUB_TABS: { id: LabSubTab; label: string; icon: NativeIconName }[] = [
  { id: 'overview', label: 'Обзор', icon: 'chart' },
  { id: 'current', label: 'Текущие', icon: 'flask' },
  { id: 'catalog', label: 'Каталог', icon: 'bookOpen' },
  { id: 'journal', label: 'Дневник и архив', icon: 'notebook' },
  { id: 'trends', label: 'Тренды', icon: 'trendingDown' },
];

type LabSubTab = 'hero' | 'overview' | 'current' | 'catalog' | 'journal' | 'trends';

/**
 * Вердикты для отчёта/копии/CSV — по каждой записи склада, а не по коду
 * маркера. Раньше `Map<code, string>` перезаписывался циклами
 * `markerDeviations` → `unknown` → `normalCodes`, и нормальная запись того же
 * кода (ALT 30 янв после ALT 80 мар) давала для обеих строк «в норме».
 * Правило одно — `computeMarkerDeviations`; здесь только раскладка его итога
 * на конкретную запись (значение, единица, граница, дата — её собственные).
 */
export interface LabReportVerdictSource {
  code: string;
  value: number;
  unit?: string;
  bound?: '<' | '>';
  refLow?: number;
  refHigh?: number;
}

export function computeLabReportVerdicts(
  labs: LabReportVerdictSource[],
  sex: 'male' | 'female',
): { verdicts: string[]; unprovenCount: number; deviationCount: number } {
  const verdicts: string[] = [];
  let unprovenCount = 0;
  let deviationCount = 0;
  for (const lab of labs) {
    const summary = computeMarkerDeviations([lab], sex);
    if (summary.markerDeviations.length > 0) {
      deviationCount += summary.markerDeviations.length;
      verdicts.push(summary.markerDeviations[0].side === 'high' ? 'выше нормы' : 'ниже нормы');
    } else if (summary.unknownCount > 0) {
      unprovenCount += summary.unknownCount;
      verdicts.push('без вывода');
    } else if (summary.normalCount > 0) {
      verdicts.push('в норме');
    } else {
      verdicts.push('');
    }
  }
  return { verdicts, unprovenCount, deviationCount };
}

export const LabsScreen: React.FC<{
  initialSubTab?: string;
  /** Встроенный режим (студия «Здоровье»): старт сразу с рабочих вкладок, без hero-обложки
   *  и без кнопки «Назад в Лабораторию». */
  embedded?: boolean;
  /** S-03: переход на канонический экран (например 'risks' → хаб «Здоровье» / RiskScreen).
   *  Если не передан (изолированный рендер/тест) — легаси-вкладка рисков открывается локально. */
  onNavigate?: (tab: string) => void;
}> = ({ initialSubTab, embedded, onNavigate }) => {
  const linked = useDataLink();
  // S-03: «Риски и индексы» — канонический вход в хабе «Здоровье» (RiskScreen). В приложении
  // карточка рисков ведёт туда; вне App (без onNavigate) остаётся локальный fallback-просмотр.
  const goRisks = useCallback(() => {
    if (onNavigate) {
      onNavigate('risks');
      return;
    }
    try {
      window.dispatchEvent(new CustomEvent('he-open-screen', { detail: 'risks' }));
    } catch {
      /* нет window — тест/SSR */
    }
  }, [onNavigate]);
  const profilePhase = (linked.profile?.settings as any)?.pharma?.phase || '';
  const initialLabsPhase = PROFILE_PHASE_TO_LABS_PHASE[profilePhase] || 'baseline';
  const profileAge = (linked.profile?.settings as any)?.personal?.age || 30;
  const profileSex = (linked.profile?.settings as any)?.personal?.sex || 'male';
  const [mainTab, setMainTab] = useState<MainLabTab>(embedded ? 'lab' : 'hero');
  const [subTab, setSubTab] = useState<LabSubTab>('current');
  const [globalNoLabs, setGlobalNoLabs] = useState(getGlobalNoLabs());
  const [noLabsSystems, setNoLabsSystemsState] = useState<string[]>(getNoLabsSystems());
  const [selectedPhase, setSelectedPhase] = useState(initialLabsPhase);
  // Поддержка (вещества + процедуры) для TZ-карточки — тот же источник, что у «Рисков»
  // и калькулятора; обновляется по storage/focus, а не только при монтировании.
  const [riskSupportIds, setRiskSupportIds] = useState<string[]>(() => readSupportIds());
  useEffect(() => {
    const reloadSupport = () =>
      setRiskSupportIds((prev) => {
        const next = readSupportIds();
        return sameStringArray(prev, next) ? prev : next;
      });
    window.addEventListener('storage', reloadSupport);
    window.addEventListener('focus', reloadSupport);
    return () => {
      window.removeEventListener('storage', reloadSupport);
      window.removeEventListener('focus', reloadSupport);
    };
  }, []);
  // P0 fix: фаза из профиля может подтянуться асинхронно (useDataLink) — синкаем без сброса ручного выбора, если фаза реально сменилась
  useEffect(() => {
    const cur = PROFILE_PHASE_TO_LABS_PHASE[profilePhase] || 'baseline';
    setSelectedPhase((prev) => (prev === cur ? prev : cur));
  }, [profilePhase]);
  const [showLabInput, setShowLabInput] = useState(false);
  const [showNewLabsInline, setShowNewLabsInline] = useState(false);
  const [batchValues, setBatchValues] = useState<Record<string, string>>({});
  const [inputCode, setInputCode] = useState('');
  const [inputValue, setInputValue] = useState('');
  const [inputUnit, setInputUnit] = useState('');
  const [inputDate, setInputDate] = useState(todayLabDate);
  // Проход 208: источник границ на поле бланка. `app` — норма каталога (как было),
  // `blank` — две границы, переписанные из распечатки, лаборатория — пресет.
  const [inputRefSource, setInputRefSource] = useState<'app' | 'blank' | LabId>('app');
  const [inputRefLo, setInputRefLo] = useState('');
  const [inputRefHi, setInputRefHi] = useState('');
  const [tick, setTick] = useState(0);
  const [catalogView, setCatalogView] = useState<'catalog' | 'schedule' | 'problems'>('catalog');
  const [journalSubView, setJournalSubView] = useState<'diary' | 'reports' | 'archive'>('diary');
  const [trendFilter, setTrendFilter] = useState<'all' | 'significant' | 'critical' | 'worsened' | 'improved'>('all');
  const [trendSystemFilter, setTrendSystemFilter] = useState('all');
  const [visibleTrends, setVisibleTrends] = useState<Set<string>>(new Set());
  const [hoveredTrendPoint, setHoveredTrendPoint] = useState<{
    code: string;
    date: string;
    value: number;
    bound?: '<' | '>';
    x: number;
    y: number;
  } | null>(null);
  const [showImport, setShowImport] = useState(false);
  const [ocrResult, setOcrResult] = useState<OCRResult | null>(null);
  const [ocrLoading, setOcrLoading] = useState(false);
  const [ocrProgress, setOcrProgress] = useState(0);
  const [diagCopied, setDiagCopied] = useState(false);
  const [selectedLabs, setSelectedLabs] = useState<Set<string>>(new Set());
  const [ocrDate, setOcrDate] = useState<string>('');
  const [ocrProvider, setOcrProvider] = useState<LabProviderId>('unknown');
  const [editingOcrCode, setEditingOcrCode] = useState<string | null>(null);
  const [ocrEditDraft, setOcrEditDraft] = useState<{
    value: string;
    unit: string;
    refLow: string;
    refHigh: string;
    refMode?: 'blank' | 'lab_preset' | 'app';
  }>({ value: '', unit: '', refLow: '', refHigh: '' });
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const ocrRequestRef = useRef(0);
  // AI-проверка бланка: исходное фото живёт отдельно от OCR-результата, чтобы
  // не просить пользователя выбрать файл ещё раз.
  const lastOcrFileRef = useRef<File | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  // Синхронный lock на время запроса: state-флаг не успевает обновиться при
  // двойном клике, и два AI-ответа могли перезаписать один и тот же ocrResult.
  const aiBusyRef = useRef(false);
  const [aiChecked, setAiChecked] = useState(false);
  const [aiMergeStats, setAiMergeStats] = useState<{ added: number; enriched: number; conflicts: number } | null>(null);
  const cancelOcr = useCallback(() => {
    ocrRequestRef.current += 1;
    setOcrLoading(false);
    setOcrResult(null);
    setSelectedLabs(new Set());
    setOcrDate('');
    setOcrProvider('unknown');
    setEditingOcrCode(null);
    setShowImport(false);
  }, []);
  // Backdrop click should NOT cancel an in-flight OCR: on mobile, a "ghost click"
  // can fire on the backdrop after the native file picker closes, which would
  // invalidate the request via cancelOcr and leave the user with no result.
  const backdropClick = useCallback(() => {
    if (ocrLoading) return;
    cancelOcr();
  }, [ocrLoading, cancelOcr]);
  const [chartMarkerSearch, setChartMarkerSearch] = useState('');
  const [chartSelectedCodes, setChartSelectedCodes] = useState<Set<string>>(new Set());
  const [chartFilterSys, setChartFilterSys] = useState('all');
  const [chartGridOpen, setChartGridOpen] = useState(true);
  const [riskSections, setRiskSections] = useState<Record<string, boolean>>({
    pharma: true,
    indices: true,
    systems: true,
    markers: true,
    tz: true,
    requiredLabs: false,
    normalizeDrugs: false,
  });
  const [risksView, setRisksView] = useState<'risks' | 'verification'>('risks');
  const [addError, setAddError] = useState('');
  const [labReportGenerated, setLabReportGenerated] = useState(false);
  useEffect(() => {
    try {
      if (localStorage.getItem('he_labs_report_current')) setLabReportGenerated(true);
    } catch {}
  }, []);
  useEffect(() => {
    try {
      if (localStorage.getItem('he_nav_to_lab_diary') === '1') {
        localStorage.removeItem('he_nav_to_lab_diary');
        setMainTab('lab');
        setSubTab('journal');
        setJournalSubView('diary');
      }
    } catch {}
  }, []);
  useEffect(() => {
    if (initialSubTab === 'diary') {
      setMainTab('lab');
      setSubTab('journal');
      setJournalSubView('diary');
    } else if (initialSubTab === 'reports') {
      setMainTab('lab');
      setSubTab('journal');
      setJournalSubView('reports');
    } else if (initialSubTab === 'risks') {
      // S-03: в приложении — канонический экран «Риски» хаба «Здоровье»; вне App — легаси-вид.
      if (onNavigate) goRisks();
      else setMainTab('risks');
    } else if (
      initialSubTab === 'overview' ||
      initialSubTab === 'current' ||
      initialSubTab === 'catalog' ||
      initialSubTab === 'journal' ||
      initialSubTab === 'trends'
    ) {
      setMainTab('lab');
      setSubTab(initialSubTab);
      if (initialSubTab === 'journal') setJournalSubView('diary');
    }
  }, [initialSubTab, onNavigate, goRisks]);
  const [selectedArchivedLabReport, setSelectedArchivedLabReport] = useState<any>(null);
  const [labArchive, setLabArchive] = useState<any[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('he_lab_reports') || '[]');
    } catch {
      return [];
    }
  });

  const [fertSperm, setFertSperm] = useState<Record<string, string>>(() => {
    try {
      return JSON.parse(localStorage.getItem('he_fert_sperm_' + selectedPhase) || '{}');
    } catch {
      return {};
    }
  });
  useEffect(() => {
    try {
      const saved = localStorage.getItem('he_fert_sperm_' + selectedPhase);
      if (saved) setFertSperm(JSON.parse(saved));
    } catch {}
  }, [selectedPhase]);
  const updateFert = useCallback(
    (key: string, value: string) => {
      setFertSperm((prev) => {
        const next = { ...prev, [key]: value };
        localStorage.setItem('he_fert_sperm_' + selectedPhase, JSON.stringify(next));
        return next;
      });
    },
    [selectedPhase],
  );
  const updateFertBool = useCallback(
    (key: string, value: boolean) => {
      setFertSperm((prev) => {
        const next = { ...prev, [key]: value ? '1' : '0' };
        localStorage.setItem('he_fert_sperm_' + selectedPhase, JSON.stringify(next));
        return next;
      });
    },
    [selectedPhase],
  );

  const uid = () => {
    try {
      return crypto.randomUUID?.() || `${Date.now()}_${Math.random().toString(36).slice(2)}`;
    } catch {
      return `${Date.now()}_${Math.random().toString(36).slice(2)}`;
    }
  };

  const labs: LabPoint[] = linked.labs || [];
  // P0 fix: legacy без phase — только baseline, иначе completion врёт во всех фазах
  // Dedup + детерминированный порядок. `labs` приходит из `db.getAll('labs_log')`
  // БЕЗ сортировки, а id записи — случайный UUID: порядок ключей стора ничего не
  // гарантирует. Раньше «текущее» значение и «предыдущее» выбирались произвольно —
  // после импорта/ручного ввода на экране мог показаться СТАРЫЙ результат, а
  // сравнение и тренды считались не от той записи.
  // Правило: на код — одно значение, побеждает самая свежая дата.
  const currentLabs = useMemo(() => {
    const filtered = labs.filter(
      (l) => !l.archived && (!l.phase ? selectedPhase === 'baseline' : l.phase === selectedPhase),
    );
    const dateOf = (l: LabPoint) => (typeof l.date === 'string' && l.date ? l.date : '');
    const byCode = new Map<string, LabPoint>();
    for (const l of filtered) {
      if (!l || typeof l.code !== 'string') continue;
      const key = l.code.toUpperCase();
      const prev = byCode.get(key);
      if (!prev || dateOf(l) > dateOf(prev)) byCode.set(key, l);
    }
    return Array.from(byCode.values()).sort((a, b) => dateOf(b).localeCompare(dateOf(a)));
  }, [labs, selectedPhase]);
  // P0 fix: архив — только archived, а не «все чужие фазы» (иначе архив всегда полон, а переключение фазы теряет данные)
  const archiveLabs = useMemo(() => labs.filter((l) => !!l.archived), [labs]);
  const hasLabs = currentLabs && currentLabs.length > 0;

  const handlePhaseChange = (phase: string) => {
    setSelectedPhase(phase);
    try {
      const p = getProfile();
      (p.settings as any).pharma.phase = phase === 'on_cycle' ? 'course' : phase;
      updateProfile(p);
      notifyDataChange();
    } catch {}
  };

  const requiredLabs = useMemo(() => {
    return (REQUIRED_LABS_PER_PHASE as Record<string, string[]>)[selectedPhase] || [];
  }, [selectedPhase]);

  const handleNewLabs = useCallback(async () => {
    // Archive all current-phase labs, then show empty batch form
    const toArchive = labs.filter((l) => !l.archived && (!l.phase || l.phase === selectedPhase));
    try {
      await db.init();
      for (const lab of toArchive) {
        await db.put('labs_log', { ...lab, archived: true });
      }
      if (toArchive.length > 0) notifyDataChange();
    } catch (e) {
      console.error(e);
    }
    const empty: Record<string, string> = {};
    for (const code of requiredLabs) {
      empty[code] = '';
    }
    setBatchValues(empty);
    setShowNewLabsInline(true);
  }, [requiredLabs, labs, selectedPhase, setBatchValues, setShowNewLabsInline]);

  const handleBatchSave = useCallback(async () => {
    try {
      await db.init();
      let saved = 0;
      for (const [code, valStr] of Object.entries(batchValues)) {
        const val = parseFloat(valStr);
        if (!valStr || isNaN(val)) continue;
        const info = ucumInfo(code);
        const lab: LabPoint = {
          id: uid(),
          code: code.toUpperCase(),
          name: info?.name || code,
          value: val,
          unit: info?.prefUnit || '',
          date: localIsoDate(),
          phase: selectedPhase,
        };
        await db.put('labs_log', lab);
        saved++;
      }
      if (saved > 0) notifyDataChange();
      setShowNewLabsInline(false);
      setBatchValues({});
      setTick((t) => t + 1);
    } catch (e) {
      console.error(e);
    }
  }, [batchValues, selectedPhase]);

  const labsBySystem = useMemo(() => {
    const groups: Record<string, string[]> = {};
    for (const code of requiredLabs) {
      let found = false;
      for (const [sys, codes] of Object.entries(LABS_SYSTEM_GROUPS)) {
        if (codes.includes(code.toUpperCase())) {
          if (!groups[sys]) groups[sys] = [];
          groups[sys].push(code);
          found = true;
          break;
        }
      }
      if (!found) {
        if (!groups['other']) groups['other'] = [];
        groups['other'].push(code);
      }
    }
    return groups;
  }, [requiredLabs]);

  const submittedCodes = useMemo(() => {
    return new Set(currentLabs.map((l) => l.code.toUpperCase()));
  }, [currentLabs]);

  const missingLabs = useMemo(() => {
    return requiredLabs.filter((code) => !submittedCodes.has(code.toUpperCase()));
  }, [requiredLabs, submittedCodes]);

  const submittedCount = requiredLabs.length - missingLabs.length;
  const completionPct = requiredLabs.length > 0 ? Math.round((submittedCount / requiredLabs.length) * 100) : 0;

  const uniqMarkers = useMemo(() => {
    const seen = new Set<string>();
    return labs
      .filter((l) => {
        const k = l.code.toUpperCase();
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      })
      .map((l) => ({ code: l.code.toUpperCase(), name: ucumInfo(l.code)?.name || l.name || l.code }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [labs]);

  const chartData = useMemo(() => {
    if (chartSelectedCodes.size === 0) return [];
    const codes = Array.from(chartSelectedCodes).map((c) => c.toUpperCase());
    return labs.filter((l) => codes.includes(l.code.toUpperCase())).sort((a, b) => a.date.localeCompare(b.date));
  }, [labs, chartSelectedCodes]);

  const penalty = useMemo(() => {
    return calculatePenaltyCoefficients(selectedPhase, currentLabs, [], 1, linked.course, globalNoLabs);
  }, [selectedPhase, currentLabs, linked.course, globalNoLabs]);

  const trendAlertList = useMemo(() => {
    const report = computeLabTrends(labs);
    return report.worsened
      .filter((t) => t.significance === 'critical' || t.significance === 'significant')
      .map((t) => ({
        code: t.code,
        name: t.name,
        significance: t.significance,
        direction: t.direction,
      }));
  }, [labs]);

  // Проход 92: риски по системам считаются с полом пациента — тем же резолвером
  // норм, что и список отклонений ниже. Зависимости `currentLabs`/`profileSex`
  // добавлены осознанно: без них после правки пола или выбора другого анализа
  // мемо оставалось со старыми (мужскими) границами.
  // Проход 147: у маркера с границей («>1000») сторона отклонения доказывается
  // правилом `boundProvesSide`, а процент — нет: число обрезано, и «150% к норме»
  // было бы процентом от неизвестного значения. Неизвестная сторона не считается
  // ни отклонением, ни нормой — она считается отдельно (`unknownCount`), чтобы
  // «Все маркеры в норме» не выдавало её за норму.
  const labRisks = useMemo<
    ({ overallNet: number; systemBreakdown: Record<string, { raw: number; net: number }> } & MarkerRiskSummary) | null
  >(() => {
    if (!hasLabs) return null;
    const labData = currentLabs.map((l) => ({ ...l, date: l.date || localIsoDate() }));
    const contribs = calculateRiskFromAnalyses(labData, profileSex as 'male' | 'female') as any;
    const systemBreakdown: Record<string, { raw: number; net: number }> = {};
    let maxNet = 0;
    for (const sys of ALL_RISK_SYSTEMS) {
      const c = contribs.systemContributions?.[sys] || 0;
      systemBreakdown[sys] = { raw: c, net: c };
      if (c > maxNet) maxNet = c;
    }
    const nonZero = Object.values(systemBreakdown).filter((v) => v.net > 0);
    const overallNet = nonZero.length > 0 ? Math.round(nonZero.reduce((s, v) => s + v.net, 0) / nonZero.length) : 0;
    // Проход 147: список отклонений считает отдельный модуль — одно правило
    // стороны на всё приложение (`boundProvesSide`), процент только у точных
    // чисел, «без вывода» отдельным счётчиком.
    const { markerDeviations, normalCount, unknownCount, unknown, normalCodes } = computeMarkerDeviations(
      currentLabs,
      profileSex as 'male' | 'female',
    );
    return { overallNet, systemBreakdown, markerDeviations, normalCount, unknownCount, unknown, normalCodes };
  }, [hasLabs, labs, currentLabs, profileSex]);

  const labIndexDetails = useMemo(() => {
    if (!hasLabs) return {} as Record<string, LabIndexDetail>;
    return computeLabIndexDetails(currentLabs, profileSex as 'male' | 'female');
  }, [hasLabs, currentLabs, profileSex]);

  // Проход 77/78: фаза цикла из профиля — один расчёт на экран. Её читают и
  // лабораторный разбор (значок/балл E2), и строка результата (коридор фазы).
  const cyclePhase = useMemo(() => cycleStateFromProfile(linked.profile), [linked.profile]);

  const labAnalysisResult = useMemo(() => {
    if (!hasLabs) return null;
    // Проход 77: фаза цикла из профиля — E2 у женщины по коридору её фазы.
    return interpretLabs(currentLabs, profileSex === 'female' ? 'female' : undefined, cyclePhase);
  }, [hasLabs, currentLabs, profileSex, cyclePhase]);

  const labPharmaAlerts = useMemo(() => {
    if (!hasLabs || linked.course.length === 0) return [];
    // Фаза профиля (`course`/`bridge`/`post_pct`/`fertility`) → фаза движка
    // корреляции (`on_cycle`/`pct`/...): движок ветвится по `on_cycle`/`pct`,
    // поэтому сырое `course` не сужало пороги «на курсе».
    const labsPhase = PROFILE_PHASE_TO_LABS_PHASE[profilePhase] || 'on_cycle';
    return analyzeLabDrugCorrelation(
      currentLabs,
      linked.course,
      labsPhase,
      profileSex === 'female' ? 'female' : undefined,
    );
  }, [hasLabs, currentLabs, linked.course, profilePhase, profileSex]);

  // ── Механизм-ориентированная модель (ТЗ) — данные из фазы ──
  // лаб. значения: code → number (единый источник для движка и вкладки верификации,
  // чтобы «верифицировано анализами» в карточке и во вкладке считались от ОДНОГО набора)
  // Проход 169: имена приводит тот же мост, что и движок (`canonicalLabValues`).
  // Своей таблицы алиасов больше нет: иначе карточка и вкладка расходились по коду.
  const tzLabValues = useMemo<Record<string, number>>(() => {
    // Тот же путь чтения, что у «Рисков» (`RiskSpecMethod`): единица бланка →
    // единица расчёта (`readFlatLabs`), затем имена → коды склада. Раньше сюда
    // шло сырое `l.value`: TT 600 нг/дл читался как 600 нмоль/л и карточка ТЗ
    // расходилась с вкладкой «Риски»/верификацией.
    return canonicalLabValues(readFlatLabs(currentLabs).values);
  }, [currentLabs]);

  const tzSpecResult = useMemo<TzSpecResult | null>(() => {
    if (!hasLabs) return null;
    const m = tzLabValues;
    // Курс: механизм-модель считает ВСЕ препараты курса (не только первый).
    // Раньше сюда шёл course[0] с суммарной дозой всех препаратов — второй
    // препарат терялся, а первый получал чужую дозу.
    const course = linked.course || [];
    // Нулевые/битые дозы не входят ни в препараты, ни в длительность курса.
    const validCourse = course.filter((c: any) => {
      const d = Number(c?.doseValue);
      return Number.isFinite(d) && d > 0;
    });
    const drugs = courseToTzDrugs(validCourse as any);
    if (drugs.length === 0) return null;
    const dur = courseDurationWeeks(validCourse as any);
    const prof: any = linked.profile?.settings || {};
    return calculateTzSpecRisk(
      buildTzInputCore(
        {
          drugs,
          duration: dur,
          labs: m,
          phaseKey: 'course',
          ...courseProfileModifiers(prof),
          ...(profileSex === 'female' ? { sex: 'female' as const } : {}),
        },
        riskSupportIds,
      ),
    );
  }, [hasLabs, tzLabValues, linked.course, linked.profile, profileSex, riskSupportIds]);

  const toggleGlobalNoLabs = useCallback(() => {
    const next = !globalNoLabs;
    setGlobalNoLabs(next);
    if (next) setNoLabsSystemsState([]);
    notifyDataChange();
    setTick((t) => t + 1);
  }, [globalNoLabs]);

  const toggleSystemNoLabs = useCallback(
    (sys: string) => {
      let next = [...noLabsSystems];
      if (next.includes(sys)) next = next.filter((s) => s !== sys);
      else next.push(sys);
      setNoLabsSystems(next);
      setNoLabsSystemsState(next);
      if (next.length >= RISK_SYSTEMS.length) {
        setGlobalNoLabs(true);
        next = [];
        setNoLabsSystems(next);
        setNoLabsSystemsState(next);
      }
      notifyDataChange();
      setTick((t) => t + 1);
    },
    [noLabsSystems],
  );

  const addLab = useCallback(async () => {
    if (!inputCode.trim()) {
      setAddError('Введите код маркера');
      return;
    }
    const text = inputValue.trim();
    if (!text) {
      setAddError('Введите значение');
      return;
    }
    // Проход 155: значение читается тем же правилом, что и расчёт, и знак границы
    // («>1000») сохраняется. Раньше здесь стоял `parseFloat`: бланк «за пределами
    // метода» либо отвергался с «Введите код и значение» (значение есть!), либо
    // становился точным измерением 1000 — и тренд считал по нему разность.
    const entry = labFieldEntry(text);
    if (!entry) {
      setAddError(`Значение не прочитано: ${labFieldUnreadReason(text)}`);
      return;
    }
    const val = entry.value;
    const info = ucumInfo(inputCode);
    // Проход 208: границы — часть записи. Бланк главнее каталога: если человек
    // выбрал пресет лаборатории или переписал границы, вердикт считается по ним
    // (`refLow`/`refHigh`), а норма приложения остаётся фолбэком.
    let refLow: number | undefined;
    let refHigh: number | undefined;
    let refSource: string | undefined;
    let unit = inputUnit;
    if (inputRefSource === 'blank') {
      const range = blankRange(inputRefLo, inputRefHi);
      if (!range.ok) {
        setAddError('Границы бланка: ' + range.reason);
        return;
      }
      refLow = range.refLow;
      refHigh = range.refHigh;
      refSource = 'бланк';
    } else if (inputRefSource !== 'app') {
      const check = presetForEntry(inputCode, inputRefSource, inputUnit);
      if (!check.ok) {
        setAddError(check.reason);
        return;
      }
      refLow = check.lln;
      refHigh = check.uln;
      refSource = check.source;
      // Единицы не было — пресет её и подставляет: число и границы тогда в одной
      // единице, и пересчёт не нужен.
      if (!unit.trim()) unit = check.unit;
    }
    const lab: LabPoint = {
      id: uid(),
      code: inputCode.toUpperCase(),
      name: info?.name || inputCode,
      value: val,
      unit: unit || info?.prefUnit || '',
      date: inputDate,
      phase: selectedPhase,
      bound: entry.bound,
      ...(refLow !== undefined && refHigh !== undefined ? { refLow, refHigh } : {}),
      ...(refSource ? { source: refSource } : {}),
    };
    try {
      await db.init();
      await db.put('labs_log', lab);
      notifyDataChange();
      setInputCode('');
      setInputValue('');
      setInputUnit('');
      setInputRefSource('app');
      setInputRefLo('');
      setInputRefHi('');
      setShowLabInput(false);
      setAddError('');
      setTick((t) => t + 1);
    } catch (e) {
      setAddError('Ошибка сохранения: ' + (e instanceof Error ? e.message : String(e)));
      console.error(e);
    }
  }, [inputCode, inputValue, inputUnit, inputDate, selectedPhase]);

  // P0 fix: MIME-гейт + 15МБ + 30с таймаут
  const handleFileUpload = useCallback(
    async (file: File) => {
      const requestId = ++ocrRequestRef.current;
      const name = (file.name || '').toLowerCase();
      const type = (file.type || '').toLowerCase();
      // AI-проверка работает по фото и PDF (страницы рендерятся в JPEG);
      // текстовый файл оставляет ref пустым — vision его не читает.
      const isImageFile = type.startsWith('image/') || /\.(png|jpe?g|webp|bmp|gif|heic|heif)$/.test(name);
      const isPdfFile = type.includes('pdf') || /\.pdf$/i.test(name);
      lastOcrFileRef.current = isImageFile || isPdfFile ? file : null;
      setAiChecked(false);
      setAiMergeStats(null);
      const okType =
        type.includes('pdf') ||
        type.startsWith('image/') ||
        type.includes('text') ||
        type.includes('csv') ||
        /\.(pdf|png|jpe?g|webp|bmp|gif|txt|csv)$/.test(name);
      if (!okType) {
        setOcrLoading(false);
        setOcrResult({
          text: '',
          labs: [],
          meals: [],
          source: 'text',
          confidence: 0,
          warnings: ['Неподдерживаемый тип файла'],
        });
        return;
      }
      if (file.size > 15 * 1024 * 1024) {
        setOcrLoading(false);
        setOcrResult({
          text: '',
          labs: [],
          meals: [],
          source: 'text',
          confidence: 0,
          warnings: ['Файл слишком большой (>15 МБ)'],
        });
        return;
      }
      setOcrLoading(true);
      setOcrResult(null);
      setOcrProgress(0);
      setSelectedLabs(new Set());
      try {
        // АПК-фикс Sep 2026: оффлайн-OCR на устройстве (WASM 3.4МБ + 2 языковые
        // модели 5.6МБ + компиляция + распознавание) на первом запуске занимает
        // 45–90с на среднем телефоне. Общий таймаут 30с убивал его всегда —
        // пользователь видел "Таймаут" и считал, что "не работает".
        // Бюджет распознавания в АПК — 150с (движок + проходы), таймаут UI
        // должен быть больше, иначе телефон обрывает уже начатое распознавание.
        // Windows desktop тоже считает локальный OCR (серверных ./api под app://
        // нет) — тот же запас 200с. В web серверный lab-OCR (PSM + доп. проходы)
        // тоже бывает дольше 30с, но там остаются 60с.
        const nativeApp = isNativeApp();
        const desktopApp = !nativeApp && isDesktopApp();
        const localOcr = nativeApp || desktopApp;
        const ocrTimeoutMs = localOcr ? 200000 : 60000;
        const ocrTimeoutLabel = localOcr ? '200с' : '60с';
        const timeoutNote = desktopApp
          ? 'Первое распознавание может занять до 2 минут — попробуйте ещё раз (модели уже закэшированы).'
          : 'На телефоне первое распознавание может занять до 2 минут — попробуйте ещё раз (модели уже закэшированы).';
        // purpose: 'labs' — включает лабовые проходы оффлайн-OCR фото в АПК
        // (PSM-4 плотной таблицы, английский проход для латинских аббревиатур
        // HbA1c/TSH/ALT, выбор прохода по числу распознанных маркеров) и
        // повышенное разрешение кадра. Дневник еды продолжает использовать
        // дефолтный 'nutrition'-режим.
        const result: any = await Promise.race([
          processUploadedFile(file, {
            purpose: 'labs',
            onProgress: (p) => setOcrProgress(p),
            context: { sex: profileSex as 'male' | 'female', age: profileAge, cyclePhase: cyclePhase?.phase },
          }),
          new Promise((_, rej) =>
            setTimeout(
              () => rej(new Error(`Таймаут обработки файла (${ocrTimeoutLabel}). ${timeoutNote}`)),
              ocrTimeoutMs,
            ),
          ),
        ]);
        if (requestId !== ocrRequestRef.current) return;
        setOcrResult(result);
        setOcrDate(result.date || localIsoDate());
        setOcrProvider((result.provider as LabProviderId) || 'unknown');
        setEditingOcrCode(null);
        if (result.labs.length > 0) setSelectedLabs(new Set(result.labs.map((l: any) => l.code)));
      } catch (e: any) {
        if (requestId !== ocrRequestRef.current) return;
        setOcrResult({
          text: '',
          labs: [],
          meals: [],
          source: 'text',
          confidence: 0,
          warnings: ['' + (e?.message || String(e))],
        });
      }
      if (requestId === ocrRequestRef.current) setOcrLoading(false);
    },
    [profileSex, profileAge, cyclePhase?.phase],
  );

  // Диагностика нераспознавания: показывает, читаются ли встроенные файлы OCR
  // и на каком этапе всё упало. Без неё «движок OCR не запустился» с телефона
  // не отличить от «нет сети» / «битая сборка».
  const copyOcrDiagnostics = useCallback(async () => {
    const firstWarning = ocrResult?.warnings?.[0] || '';
    let text = '';
    try {
      text = await describeOcrFailure(firstWarning);
    } catch (e) {
      text = `diag failed: ${(e as Error)?.message || String(e)}`;
    }
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(text);
      else throw new Error('clipboard api unavailable');
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {
        /* ignore */
      }
    }
    setDiagCopied(true);
    setTimeout(() => setDiagCopied(false), 2500);
  }, [ocrResult]);

  const confirmOcrLabs = useCallback(async () => {
    if (!ocrResult) return;
    const labsToSave = ocrResult.labs.filter((l) => selectedLabs.has(l.code));
    if (labsToSave.length === 0) return;
    const effectiveDate = ocrDate || (ocrResult as any).date;
    const sourceLabel = ocrProvider !== 'unknown' ? LAB_PROVIDER_LABELS[ocrProvider] : undefined;
    // Дата бланка из распознанного текста + пол пациента: без них импорт
    // подставлял сегодняшнюю дату и мужские границы норм.
    const saved = await saveParsedLabs(labsToSave, selectedPhase, {
      date: effectiveDate,
      sex: profileSex,
      source: sourceLabel,
    });
    if (saved > 0) {
      notifyDataChange();
      setTick((t) => t + 1);
      applyLabsSummaryToProfile(
        labsToSave,
        effectiveDate,
        localIsoDate(),
        () => getProfile(),
        (patch) => updateProfile(patch as any),
      );
    }
    setShowImport(false);
    setOcrResult(null);
    setSelectedLabs(new Set());
    setOcrDate('');
    setOcrProvider('unknown');
    setEditingOcrCode(null);
  }, [ocrResult, selectedLabs, selectedPhase, profileSex, ocrDate, ocrProvider]);

  const applyOcrRowEdit = useCallback(
    (code: string) => {
      const entry = labFieldEntry(ocrEditDraft.value.trim());
      if (!entry) return;
      const parseOpt = (s: string): number | undefined => {
        const t = s.trim().replace(',', '.');
        if (!t) return undefined;
        const n = Number(t);
        return Number.isFinite(n) ? n : undefined;
      };
      const nextUnit = ocrEditDraft.unit.trim();
      const nextLow = parseOpt(ocrEditDraft.refLow);
      const nextHigh = parseOpt(ocrEditDraft.refHigh);
      setOcrResult((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          labs: prev.labs.map((item) => {
            if (item.code !== code) return item;
            const adapted = adaptLabMeasurementAndRef({
              code: item.code,
              value: entry.value,
              unit: nextUnit || item.unit,
              refLow: nextLow,
              refHigh: nextHigh,
              bound: entry.bound,
              provider: ocrProvider !== 'unknown' ? ocrProvider : undefined,
              forceRefSource: ocrEditDraft.refMode,
              sex: profileSex as 'male' | 'female',
              age: profileAge,
              cyclePhase: cyclePhase?.phase,
            });
            return {
              ...item,
              value: adapted.value,
              unit: adapted.unit,
              bound: entry.bound,
              refLow: adapted.refLow,
              refHigh: adapted.refHigh,
              refSource: adapted.refSource,
              differsFromAppNorm: adapted.differsFromAppNorm,
              isAbnormal: adapted.isAbnormal,
              rawValue: adapted.rawValue,
              rawUnit: adapted.rawUnit,
              rawRefLow: adapted.rawRefLow,
              rawRefHigh: adapted.rawRefHigh,
            };
          }),
        };
      });
      setEditingOcrCode(null);
    },
    [ocrEditDraft, ocrProvider, profileSex, profileAge, cyclePhase?.phase],
  );

  // AI-проверка фото бланка: тот же серверный провайдер, что у питания
  // (GEMINI_API_KEY на сервере). Результат только сверяется с OCR: конфликты
  // не переписывают числа, AI-добавки не выбираются автоматически.
  const runAiLabCheck = useCallback(async () => {
    const file = lastOcrFileRef.current;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setAiOffline(true);
      return;
    }
    if (!file || !ocrResult || aiBusyRef.current) return;
    aiBusyRef.current = true;
    const requestId = ocrRequestRef.current;
    setAiBusy(true);
    setAiChecked(false);
    setAiMergeStats(null);
    try {
      const isPdf = (file.type || '').includes('pdf') || /\.pdf$/i.test(file.name || '');
      // PDF нельзя отправить в vision напрямую: рендерим первые страницы в JPEG
      // тем же pdfjs, что и OCR. 3 страниц хватает для типового бланка; больше
      // не берём, чтобы не гонять 5-минутные AI-запросы.
      const targets = isPdf
        ? await (await import('../../engines/pdf-parser.engine')).renderPdfPagesForVision(file, { maxPages: 3 })
        : [file];
      let mergedLabs = ocrResult.labs;
      let added = 0;
      let enriched = 0;
      let conflicts = 0;
      let pagesWithAi = 0;
      const aiWarnings: string[] = [];
      for (const target of targets) {
        const r = await recognizeFoodPhoto(target, { purpose: 'lab', hint: ocrResult.text.slice(0, 1600) });
        if (requestId !== ocrRequestRef.current) return;
        if (!r.ok || !r.lab?.length) {
          aiWarnings.push(r.error || r.warnings[0] || 'AI не нашёл показателей на странице.');
          continue;
        }
        pagesWithAi += 1;
        const merged = mergeLabAiCandidates(mergedLabs, r.lab, ocrResult.text);
        mergedLabs = merged.labs;
        added += merged.added;
        enriched += merged.enriched;
        conflicts += merged.conflicts;
        aiWarnings.push(...merged.warnings);
      }
      if (pagesWithAi === 0) {
        setOcrResult((prev) =>
          prev
            ? {
                ...prev,
                warnings: [...prev.warnings, `AI-проверка: ${aiWarnings.join(' ') || 'не найдено показателей.'}`],
              }
            : prev,
        );
        return;
      }
      // selectedLabs не трогаем: AI-добавки приходят непроверенными и должны
      // сохраняться только после осознанного выбора пользователем.
      setOcrResult((prev) =>
        prev
          ? {
              ...prev,
              labs: mergedLabs,
              warnings: [...prev.warnings, ...aiWarnings],
            }
          : prev,
      );
      setAiMergeStats({ added, enriched, conflicts });
      setAiChecked(true);
    } catch (e: any) {
      if (requestId !== ocrRequestRef.current) return;
      setOcrResult((prev) =>
        prev ? { ...prev, warnings: [...prev.warnings, `AI-проверка не удалась: ${e?.message || String(e)}`] } : prev,
      );
    } finally {
      aiBusyRef.current = false;
      setAiBusy(false);
    }
  }, [ocrResult]);

  const toggleLabSelection = useCallback((code: string) => {
    setSelectedLabs((prev) => {
      const next = new Set(prev);
      if (next.has(code)) next.delete(code);
      else next.add(code);
      return next;
    });
  }, []);

  const [nativePhotoBusy, setNativePhotoBusy] = useState(false);
  const [shareStatus, setShareStatus] = useState<string | null>(null);
  const flashShare = useCallback((msg: string) => {
    setShareStatus(msg);
    try {
      setTimeout(() => setShareStatus(null), 2500);
    } catch {}
  }, []);

  // АПК: системный диалог камеры/галереи вместо <input type=file> —
  // в Capacitor WebView capture-инпут ненадёжен, а dataUrl идёт в тот же
  // handleFileUpload (и дальше в оффлайн-OCR движка).
  const handleNativePhoto = useCallback(async () => {
    if (nativePhotoBusy) return;
    setNativePhotoBusy(true);
    try {
      const { pickPhoto } = await import('../../core/native-bridge');
      const photo = await pickPhoto();
      // Отмена системного диалога (назад/свайп) — не ошибка, тихо выходим.
      if (!photo?.uri) return;
      // Async-путь первым (без atob-OOM на 12МП фото), sync — запасной.
      const file =
        (await dataUrlToFileAsync(photo.uri, `lab-photo.${photo.format || 'jpg'}`)) ||
        dataUrlToFile(photo.uri, `lab-photo.${photo.format || 'jpg'}`);
      if (!file) {
        setOcrResult({
          text: '',
          labs: [],
          meals: [],
          source: 'text',
          confidence: 0,
          warnings: [
            'Не удалось прочитать фото из галереи. Попробуйте «Выбрать PDF или фото» или вставьте текст вручную.',
          ],
        });
        return;
      }
      await handleFileUpload(file);
    } finally {
      setNativePhotoBusy(false);
    }
  }, [nativePhotoBusy, handleFileUpload]);

  const anyNoLabs = globalNoLabs || noLabsSystems.length > 0;
  // В APK без сети не показываем заведомо недоступную AI-кнопку: офлайн-OCR
  // уже дал результат, а сетевой запрос только повесил бы экран на 50с.
  // Статус слушаем событиями: WebView может вернуть сеть без перерисовки.
  const [aiOffline, setAiOffline] = useState(() => typeof navigator !== 'undefined' && navigator.onLine === false);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const update = () => setAiOffline(typeof navigator !== 'undefined' && navigator.onLine === false);
    update();
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  const deviationCount = labRisks?.markerDeviations?.length ?? 0;
  // Проход 154: вердикт для копии/CSV/архива считается по тем же записям, что
  // печатаются (весь склад, а не текущий срез), и тем же единственным модулем
  // отклонений — своей копии правила здесь нет.
  const reportVerdicts = useMemo(
    () => computeLabReportVerdicts(labs || [], profileSex as 'male' | 'female'),
    [labs, profileSex],
  );
  const labVerdict = (index: number): string => reportVerdicts.verdicts[index] ?? '';

  const sysColors: Record<string, string> = {
    hepatic: '#22c55e',
    renal: '#3b82f6',
    endocrine: '#a855f7',
    hematologic: '#ef4444',
    cardio: '#f97316',
    metabolic: '#eab308',
    reproductive: '#ec4899',
    neuro: '#14b8a6',
    other: '#6b7280',
  };

  return (
    <div
      className="screen labs ath-scope"
      style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'auto', padding: 0 }}
    >
      {/* ─── HERO PAGE — на весь экран, fixed overlay, glass не перекрывает ─── */}
      {mainTab === 'hero' && (
        <div
          className="labs-hero"
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 80,
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            background: 'var(--surface-canvas, #050508)',
          }}
        >
          <HeroImg
            webp="/lab-hero.webp"
            src="/lab-hero.png"
            alt=""
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).style.display = 'none';
            }}
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              objectPosition: 'center top',
              opacity: 1,
            }}
          />
          <div
            style={{
              position: 'absolute',
              inset: 0,
              background:
                'linear-gradient(180deg, transparent 0%, transparent 62%, rgba(0,0,0,0.10) 88%, rgba(0,0,0,0.18) 100%)',
            }}
          />
          <div
            style={{
              position: 'relative',
              zIndex: 1,
              flex: 1,
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'flex-end',
              padding: '16px 16px calc(20px + var(--nav-height,68px) + env(safe-area-inset-bottom,0px))',
              maxWidth: 560,
              margin: '0 auto',
              width: '100%',
              boxSizing: 'border-box',
            }}
          >
            <div style={{ marginBottom: 14 }}>
              <h1
                className="labs-hero-title"
                style={{
                  fontSize: 26,
                  fontWeight: 900,
                  color: '#fff',
                  margin: '0 0 6px',
                  letterSpacing: -0.8,
                  lineHeight: 1,
                  textShadow: '0 2px 20px rgba(0,0,0,0.9)',
                }}
              >
                Лаборатория
              </h1>
              <p
                className="labs-hero-sub"
                style={{
                  fontSize: 12.5,
                  color: '#fff',
                  margin: '0 0 12px',
                  lineHeight: 1.45,
                  maxWidth: 360,
                  textShadow: '0 1px 12px rgba(0,0,0,0.85)',
                }}
              >
                Механизм-ориентированная модель ТЗ, тренды и обследования — всё в одном хабе
              </p>
            </div>
            {isNativeApp() && (
              <LabsHeroStats
                markers={uniqMarkers.length}
                completionPct={completionPct}
                alerts={trendAlertList.length}
              />
            )}
            <div className="labs-hero-cards" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {[
                {
                  id: 'lab',
                  icon: 'flask',
                  title: 'Анализы',
                  desc: 'Ввод, каталог, динамика, дневник и графики. Единый ввод по фазе, импорт PDF/фото.',
                  color: LABS_ACCENT,
                },
                {
                  id: 'risks',
                  icon: 'alertTriangle',
                  title: 'Риски и индексы',
                  desc: 'ASI/HMI/CR, риски по системам, механизм-модель ТЗ и верификация.',
                  color: '#f97316',
                },
              ].map((card) => (
                <button
                  key={card.id}
                  onClick={() => {
                    if (card.id === 'risks' && onNavigate) {
                      goRisks();
                      return;
                    }
                    setMainTab(card.id as MainLabTab);
                  }}
                  className="labs-hero-card"
                  data-id={card.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 12,
                    padding: '12px 14px',
                    minHeight: 64,
                    borderRadius: 'var(--ath-radius, 14px)',
                    cursor: 'pointer',
                    textAlign: 'left',
                    width: '100%',
                    background: 'var(--surface-1, #12161d)',
                    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    boxShadow:
                      'var(--ath-shadow-card, 0 1px 0 rgba(255,255,255,0.04) inset, 0 8px 24px rgba(0,0,0,0.28))',
                    color: 'var(--text, #f8fafc)',
                    transition: 'border-color 0.16s ease, background-color 0.16s ease',
                  }}
                  onMouseEnter={(e) => {
                    (e.currentTarget as HTMLButtonElement).style.borderColor =
                      'var(--border-strong, rgba(255,255,255,0.16))';
                    (e.currentTarget as HTMLButtonElement).style.background = 'var(--surface-2, #181d26)';
                  }}
                  onMouseLeave={(e) => {
                    (e.currentTarget as HTMLButtonElement).style.borderColor =
                      'var(--border-subtle, rgba(255,255,255,0.08))';
                    (e.currentTarget as HTMLButtonElement).style.background = 'var(--surface-1, #12161d)';
                  }}
                >
                  <div
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: 'var(--ath-radius-sm, 10px)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                      background: labsWithAlpha(card.color, '18'),
                      border: `1px solid ${labsWithAlpha(card.color, '22')}`,
                      color: card.color,
                    }}
                  >
                    <NativeIcon name={card.icon as NativeIconName} size={19} />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: 13,
                        fontWeight: 800,
                        marginBottom: 1,
                        color: 'var(--text, #f8fafc)',
                        letterSpacing: -0.2,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                      }}
                    >
                      {card.title}
                      <span style={{ width: 5, height: 5, borderRadius: '50%', background: card.color }} />
                    </div>
                    <div
                      style={{
                        fontSize: 10.5,
                        color: 'var(--text-dim, rgba(248,250,252,0.68))',
                        lineHeight: 1.3,
                        display: '-webkit-box',
                        WebkitLineClamp: 2,
                        WebkitBoxOrient: 'vertical',
                        overflow: 'hidden',
                      }}
                    >
                      {card.desc}
                    </div>
                  </div>
                  <span
                    style={{
                      width: 26,
                      height: 26,
                      borderRadius: 'var(--ath-radius-sm, 10px)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      background: 'var(--surface-2, #181d26)',
                      border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      color: 'var(--text-dim, rgba(248,250,252,0.68))',
                      fontSize: 12,
                      flexShrink: 0,
                    }}
                  >
                    →
                  </span>
                </button>
              ))}
              {trendAlertList.length > 0 && (
                <button
                  onClick={() => {
                    setMainTab('lab');
                    setSubTab('trends');
                  }}
                  className="labs-hero-card labs-hero-alert"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: '12px 14px',
                    minHeight: 56,
                    borderRadius: 'var(--ath-radius, 14px)',
                    cursor: 'pointer',
                    textAlign: 'left',
                    width: '100%',
                    background: 'var(--surface-1, #12161d)',
                    border: '1px solid rgba(239,68,68,0.35)',
                    color: 'var(--text, #f8fafc)',
                    transition: 'all 0.2s',
                  }}
                >
                  <div
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: 10,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                      background: 'rgba(239,68,68,0.25)',
                      color: '#f87171',
                    }}
                  >
                    <NativeIcon name="alertTriangle" size={18} />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 800, marginBottom: 3, color: '#ef4444' }}>
                      Критические тренды ({trendAlertList.length})
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-dim, rgba(248,250,252,0.68))', lineHeight: 1.5 }}>
                      {trendAlertList
                        .slice(0, 2)
                        .map((a) => `${a.name} ${a.direction === 'up' ? '↑' : '↓'}`)
                        .join(', ')}
                      {trendAlertList.length > 2 && ` +${trendAlertList.length - 2}`}
                    </div>
                  </div>
                  <span style={{ color: '#ef4444', fontSize: 15, opacity: 0.9, flexShrink: 0 }}>→</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ─── TOP NAV BAR — sticky от верха скролла, шторка телефона — в padding с fallback 24px (env=0 в APK WebView) ─── */}
      {mainTab !== 'hero' && (
        <div
          className="labs-topnav"
          style={{
            position: 'static',
            top: 0,
            zIndex: 30,
            background: 'var(--surface-1, #12161d)',
            borderBottom: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: '10px 12px',
            paddingTop: 'calc(10px + max(env(safe-area-inset-top, 0px), 24px))',
            flexShrink: 0,
            minHeight: 56,
          }}
        >
          {!embedded && (
            <button
              onClick={() => setMainTab('hero')}
              aria-label="Назад в Лабораторию"
              style={{
                minHeight: 48,
                minWidth: 48,
                padding: '10px 14px',
                cursor: 'pointer',
                fontSize: 13,
                fontWeight: 800,
                color: 'var(--text, #f8fafc)',
                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                background: 'var(--surface-2, #181d26)',
                borderRadius: 'var(--ath-radius-sm, 10px)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                flexShrink: 0,
              }}
            >
              ←
            </button>
          )}
          <div style={{ flex: 1, minWidth: 0 }}>
            <div
              style={{
                fontSize: 16,
                fontWeight: 800,
                color: 'var(--text, #f8fafc)',
                lineHeight: 1.1,
                letterSpacing: -0.2,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {mainTab === 'risks' ? 'Риски и индексы' : LAB_SUB_TABS.find((t) => t.id === subTab)?.label || 'Анализы'}
            </div>
            <div
              style={{
                fontSize: 12,
                color: 'var(--text-dim, rgba(248,250,252,0.68))',
                marginTop: 2,
                lineHeight: 1.3,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {mainTab === 'risks'
                ? 'ASI · HMI · CR · механизм-модель ТЗ'
                : `${ruCount(currentLabs.length, RU_MARKERS)} · ${PHASE_LABELS[selectedPhase] || selectedPhase}`}
            </div>
          </div>
          <div
            style={{
              width: 40,
              height: 40,
              borderRadius: 'var(--ath-radius-sm, 10px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: 'var(--accent-soft, rgba(0,230,138,0.14))',
              border: '1px solid var(--accent-line, rgba(0,230,138,0.45))',
              color: 'var(--accent, #00e68a)',
              flexShrink: 0,
            }}
          >
            <NativeIcon name={mainTab === 'risks' ? 'alertTriangle' : 'flask'} size={18} />
          </div>
        </div>
      )}

      {/* ─── SCROLLABLE CONTENT — один скролл-контейнер (outer), низ с двойным клиренсом: док дашборда + labs-bottomtabs ─── */}
      {mainTab !== 'hero' && (
        <div
          className="labs-body"
          style={{
            flex: 1,
            minHeight: 0,
            overflowY: 'visible',
            padding: '0 12px calc(var(--nav-height, 76px)*2 + max(env(safe-area-inset-bottom, 0px), 28px) + 40px)',
          }}
        >
          {/* ≡≡≡ LAB CONTENT (only when mainTab === 'lab') — верхняя плавающая панель subtabs убрана, навигация только нижней labs-bottomtabs ≡≡≡ */}
          {mainTab === 'lab' && (
            <>
              {/* ≡≡≡ OVERVIEW TAB ≡≡≡ */}
              {subTab === 'overview' && (
                <div style={{ padding: '10px 0' }}>
                  <LabsOverview
                    labs={currentLabs}
                    hasLabs={!!hasLabs}
                    forceNoLabs={globalNoLabs}
                    setForceNoLabs={(v: boolean) => {
                      setGlobalNoLabs(v);
                      if (v) setNoLabsSystemsState([]);
                      notifyDataChange();
                    }}
                    sex={profileSex as 'male' | 'female'}
                  />
                  {/* Динамика маркеров (перенесено из вкладки chart) */}
                  {(() => {
                    const selCodes = Array.from(chartSelectedCodes);
                    const chartPalette = [
                      'var(--accent)',
                      '#3b82f6',
                      '#f97316',
                      '#a855f7',
                      '#ef4444',
                      '#eab308',
                      '#14b8a6',
                      '#ec4899',
                    ];
                    const seriesByCode: Record<string, LabPoint[]> = {};
                    if (selCodes.length > 0) {
                      for (const code of selCodes) {
                        seriesByCode[code] = labs
                          .filter((l) => l.code.toUpperCase() === code.toUpperCase())
                          .sort((a, b) => a.date.localeCompare(b.date));
                      }
                    }
                    const allDatesSet = new Set<string>();
                    Object.values(seriesByCode).forEach((pts) => pts.forEach((p) => allDatesSet.add(p.date)));
                    const allDates = Array.from(allDatesSet).sort();
                    const globalVals = Object.values(seriesByCode)
                      .flat()
                      .map((d) => d.value);
                    const globalMin = globalVals.length > 0 ? Math.min(...globalVals) : 0;
                    const globalMax = globalVals.length > 0 ? Math.max(...globalVals) : 100;
                    const pad = (globalMax - globalMin) * 0.2 || 10;
                    const chartMin = Math.max(0, globalMin - pad);
                    const chartMax = globalMax + pad;
                    const chartRange = chartMax - chartMin;
                    const n = allDates.length;
                    const barW = Math.max(28, Math.min(60, (320 - 50) / (n || 1)));
                    const chartW = Math.max(320, n * barW + 60 + 120);
                    const chartH = 220;
                    const xBase = 50;
                    const hasSelection = selCodes.length > 0;
                    return (
                      <div style={{ ...LABS_CARD, marginTop: 14 }}>
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 10,
                            borderLeft: `3px solid ${LABS_ACCENT}`,
                            paddingLeft: 10,
                            marginBottom: 4,
                          }}
                        >
                          <span style={{ fontSize: 18 }}>📈</span>
                          <span style={{ fontSize: 15, fontWeight: 800, color: 'var(--text, #f8fafc)', flex: 1 }}>
                            Динамика маркеров
                          </span>
                          {hasSelection && (
                            <span style={{ fontSize: 11, color: LABS_ACCENT, fontWeight: 800 }}>
                              {selCodes.length} выбрано
                            </span>
                          )}
                          <button
                            onClick={() => setChartGridOpen((g) => !g)}
                            aria-expanded={chartGridOpen}
                            style={{
                              marginLeft: 'auto',
                              background: 'var(--surface-2, #181d26)',
                              border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                              borderRadius: 999,
                              padding: '10px 14px',
                              fontSize: 12,
                              fontWeight: 800,
                              color: 'var(--text, #f8fafc)',
                              cursor: 'pointer',
                              whiteSpace: 'nowrap',
                              minHeight: 48,
                            }}
                          >
                            {chartGridOpen ? '▲ Скрыть' : '▼ Маркеры'}
                          </button>
                        </div>
                        {chartGridOpen && (
                          <>
                            <div
                              className="labs-filter-row"
                              style={{
                                display: 'flex',
                                gap: 8,
                                overflowX: 'auto',
                                marginBottom: 10,
                                scrollbarWidth: 'none',
                                padding: '6px 2px',
                              }}
                            >
                              <button
                                onClick={() => {
                                  setChartMarkerSearch('');
                                  setChartFilterSys('all');
                                }}
                                style={{
                                  padding: '10px 16px',
                                  borderRadius: 999,
                                  fontSize: 12,
                                  fontWeight: 800,
                                  whiteSpace: 'nowrap',
                                  cursor: 'pointer',
                                  flexShrink: 0,
                                  minHeight: 48,
                                  background:
                                    chartFilterSys === 'all'
                                      ? `var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))`
                                      : 'var(--surface-2, #181d26)',
                                  color:
                                    chartFilterSys === 'all'
                                      ? 'var(--accent-contrast, #06281c)'
                                      : 'var(--text-dim, rgba(248,250,252,0.68))',
                                  border:
                                    chartFilterSys === 'all'
                                      ? '1px solid transparent'
                                      : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                  boxShadow: chartFilterSys === 'all' ? 'none' : 'none',
                                }}
                              >
                                Все
                              </button>
                              {[
                                'hepatic',
                                'renal',
                                'endocrine',
                                'hematologic',
                                'cardio',
                                'metabolic',
                                'reproductive',
                                'neuro',
                                'other',
                              ].map((sys) => {
                                const sysMarkers = uniqMarkers.filter((m) => {
                                  const codes = LABS_SYSTEM_GROUPS[sys];
                                  return codes ? codes.includes(m.code) : false;
                                });
                                if (sysMarkers.length === 0) return null;
                                const active = chartFilterSys === sys;
                                return (
                                  <button
                                    key={sys}
                                    onClick={() => setChartFilterSys((prev) => (prev === sys ? 'all' : sys))}
                                    aria-pressed={active}
                                    style={{
                                      padding: '10px 16px',
                                      borderRadius: 999,
                                      fontSize: 12,
                                      fontWeight: 800,
                                      whiteSpace: 'nowrap',
                                      cursor: 'pointer',
                                      flexShrink: 0,
                                      minHeight: 48,
                                      background: active ? 'var(--accent)' : 'var(--surface-2, #181d26)',
                                      color: active
                                        ? 'var(--accent-contrast, #06281c)'
                                        : 'var(--text-dim, rgba(248,250,252,0.68))',
                                      border: active
                                        ? '1px solid var(--accent)'
                                        : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                    }}
                                  >
                                    {sysLabels[sys] || sys}
                                  </button>
                                );
                              })}
                            </div>
                            <div
                              className="labs-sys-grid"
                              style={{
                                display: 'grid',
                                gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
                                gap: 8,
                                marginBottom: 10,
                              }}
                            >
                              {(chartFilterSys !== 'all'
                                ? uniqMarkers.filter((m) => {
                                    const codes = LABS_SYSTEM_GROUPS[chartFilterSys];
                                    return codes ? codes.includes(m.code) : false;
                                  })
                                : uniqMarkers
                              ).map((m) => {
                                const isSelected = chartSelectedCodes.has(m.code);
                                return (
                                  <button
                                    key={m.code}
                                    onClick={() => {
                                      setChartSelectedCodes((prev) => {
                                        const next = new Set(prev);
                                        if (next.has(m.code)) next.delete(m.code);
                                        else next.add(m.code);
                                        return next;
                                      });
                                    }}
                                    style={{
                                      display: 'flex',
                                      alignItems: 'center',
                                      gap: 10,
                                      padding: '12px 12px',
                                      borderRadius: 14,
                                      cursor: 'pointer',
                                      textAlign: 'left',
                                      minHeight: 60,
                                      background: isSelected
                                        ? 'rgba(var(--labs-accent-rgb, 0,230,138),0.14)'
                                        : 'var(--surface-2, #181d26)',
                                      border: isSelected
                                        ? '1px solid rgba(var(--labs-accent-rgb, 0,230,138),0.35)'
                                        : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                      boxShadow: isSelected ? 'none' : 'none',
                                      color: 'var(--text, #f8fafc)',
                                      fontSize: 12,
                                      transition: 'all 0.15s',
                                    }}
                                  >
                                    <div
                                      style={{
                                        width: 32,
                                        height: 32,
                                        borderRadius: 10,
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        flexShrink: 0,
                                        background: isSelected
                                          ? 'var(--accent)'
                                          : 'rgba(var(--labs-accent-rgb, 0,230,138),0.12)',
                                        color: isSelected ? 'var(--accent-contrast, #06281c)' : 'var(--accent)',
                                        fontSize: 11,
                                        fontWeight: 800,
                                      }}
                                    >
                                      {isSelected ? '✓' : m.code.slice(0, 2)}
                                    </div>
                                    <div style={{ minWidth: 0 }}>
                                      <div
                                        style={{
                                          fontWeight: 800,
                                          fontSize: 13,
                                          color: 'var(--text, #f8fafc)',
                                          overflow: 'hidden',
                                          textOverflow: 'ellipsis',
                                          whiteSpace: 'nowrap',
                                        }}
                                      >
                                        {m.name}
                                      </div>
                                      <div style={{ fontSize: 11, color: 'var(--text, #f8fafc)', marginTop: 1 }}>
                                        {m.code}
                                      </div>
                                    </div>
                                  </button>
                                );
                              })}
                              {uniqMarkers.length === 0 && (
                                <div
                                  style={{
                                    gridColumn: '1/-1',
                                    textAlign: 'center',
                                    padding: 30,
                                    color: 'var(--text, #f8fafc)',
                                    fontSize: 12,
                                  }}
                                >
                                  Введите анализы во вкладке «Текущие»
                                </div>
                              )}
                            </div>
                          </>
                        )}
                        {hasSelection ? (
                          <div className="card" style={{ ...LABS_CARD }}>
                            <div style={{ display: 'flex', gap: 8, marginBottom: 10, flexWrap: 'wrap' }}>
                              {selCodes.map((code, i) => {
                                const info = ucumInfo(code);
                                return (
                                  <span
                                    key={code}
                                    style={{
                                      display: 'flex',
                                      alignItems: 'center',
                                      gap: 6,
                                      color: 'var(--text, #f8fafc)',
                                      fontSize: 12,
                                      fontWeight: 700,
                                      padding: '6px 10px',
                                      borderRadius: 999,
                                      background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                                      border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                    }}
                                  >
                                    <span
                                      style={{
                                        width: 10,
                                        height: 10,
                                        borderRadius: 3,
                                        background: chartPalette[i % chartPalette.length],
                                        flexShrink: 0,
                                      }}
                                    />
                                    {info?.name || code}
                                  </span>
                                );
                              })}
                            </div>
                            <svg
                              viewBox={`0 0 ${chartW} ${chartH + 40}`}
                              style={{ width: '100%', height: 'auto', display: 'block' }}
                            >
                              <rect
                                x={xBase}
                                y={0}
                                width={chartW - xBase - 10}
                                height={chartH}
                                fill="rgba(255,255,255,0.02)"
                                rx={6}
                              />
                              {[0, 0.25, 0.5, 0.75, 1].map((f) => {
                                const y = chartH - f * chartH;
                                return (
                                  <g key={f}>
                                    <line
                                      x1={xBase}
                                      y1={y}
                                      x2={chartW - 10}
                                      y2={y}
                                      stroke="rgba(255,255,255,0.04)"
                                      strokeWidth={0.5}
                                    />
                                    <text
                                      x={xBase - 5}
                                      y={y + 3}
                                      fill="var(--text, #f8fafc)"
                                      fontSize={8}
                                      textAnchor="end"
                                    >
                                      {(chartMin + f * chartRange).toFixed(1)}
                                    </text>
                                  </g>
                                );
                              })}
                              {allDates.map((date, di) => {
                                const x = xBase + di * barW;
                                const groupW = Math.max(6, barW - 4);
                                const perBarW = selCodes.length > 1 ? groupW / selCodes.length : groupW;
                                return (
                                  <g key={date}>
                                    <text
                                      x={x + barW / 2}
                                      y={chartH + 12}
                                      fill="var(--text, #f8fafc)"
                                      fontSize={8}
                                      textAnchor="middle"
                                    >
                                      {date.slice(5)}
                                    </text>
                                    {selCodes.map((code, ci) => {
                                      const pts = seriesByCode[code] || [];
                                      const pt = pts.find((p) => p.date === date);
                                      if (!pt) return null;
                                      const barH = Math.max(2, ((pt.value - chartMin) / chartRange) * chartH);
                                      const y = chartH - barH;
                                      const color = chartPalette[ci % chartPalette.length];
                                      return (
                                        <g key={`${date}_${code}`}>
                                          <rect
                                            x={x + 2 + ci * perBarW}
                                            y={y}
                                            width={Math.max(3, perBarW - 2)}
                                            height={barH}
                                            fill={color}
                                            rx={2}
                                            opacity={0.85}
                                          />
                                          {selCodes.length <= 2 && (
                                            <text
                                              x={x + 2 + ci * perBarW + perBarW / 2}
                                              y={y - 3}
                                              fill={color}
                                              fontSize={7}
                                              textAnchor="middle"
                                              fontWeight={700}
                                            >
                                              {pt.value}
                                            </text>
                                          )}
                                        </g>
                                      );
                                    })}
                                  </g>
                                );
                              })}
                              <line
                                x1={xBase}
                                y1={chartH}
                                x2={chartW - 10}
                                y2={chartH}
                                stroke="var(--border)"
                                strokeWidth={1}
                              />
                            </svg>
                            <div style={{ marginTop: 10, textAlign: 'center' }}>
                              <button
                                onClick={() => setChartSelectedCodes(new Set())}
                                style={{
                                  fontSize: 12,
                                  fontWeight: 800,
                                  color: 'var(--text, #f8fafc)',
                                  background: 'var(--surface-2, #181d26)',
                                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                  borderRadius: 999,
                                  padding: '10px 18px',
                                  cursor: 'pointer',
                                  minHeight: 48,
                                }}
                              >
                                ✕ Сбросить выбор
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div
                            className="card"
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              minHeight: 160,
                              padding: 20,
                            }}
                          >
                            <div style={{ textAlign: 'center', fontSize: 11, color: 'var(--text, #f8fafc)' }}>
                              <div style={{ fontSize: 28, marginBottom: 10 }}>📊</div>
                              Выберите 1+ маркеров для сравнения
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>
              )}

              {/* ≡≡≡ CURRENT LABS TAB ≡≡≡ */}
              {subTab === 'current' && (
                <div>
                  {/* Phase selector — КАПИТАЛ: опшн-карточки 56px с радио и градиентом active */}
                  <div
                    className="labs-phase-row"
                    style={{
                      display: 'flex',
                      gap: 10,
                      overflowX: 'auto',
                      margin: '14px 0 12px',
                      scrollbarWidth: 'none',
                      padding: '2px 2px 6px',
                      scrollSnapType: 'x proximity',
                    }}
                  >
                    {Object.entries(PHASE_LABELS).map(([key, label]) => {
                      const active = selectedPhase === key;
                      return (
                        <button
                          key={key}
                          onClick={() => handlePhaseChange(key)}
                          aria-pressed={active}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 12,
                            padding: '12px 16px',
                            borderRadius: 14,
                            minHeight: 56,
                            flexShrink: 0,
                            scrollSnapAlign: 'start',
                            whiteSpace: 'nowrap',
                            cursor: 'pointer',
                            transition: 'all 0.18s ease',
                            background: active
                              ? 'var(--accent-soft, rgba(0,230,138,0.14))'
                              : 'var(--surface-2, #181d26)',
                            border: active
                              ? '1px solid rgba(var(--labs-accent-rgb, 0,230,138),0.35)'
                              : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                            boxShadow: active ? 'none' : 'none',
                            color: 'var(--text, #f8fafc)',
                          }}
                        >
                          <span
                            style={{
                              width: 18,
                              height: 18,
                              borderRadius: '50%',
                              flexShrink: 0,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              border: active
                                ? '2px solid var(--labs-accent, #00e68a)'
                                : '2px solid rgba(255,255,255,0.22)',
                              background: active ? 'var(--labs-accent, #00e68a)' : 'transparent',
                            }}
                          >
                            {active && (
                              <span
                                style={{
                                  width: 8,
                                  height: 8,
                                  borderRadius: '50%',
                                  background: 'var(--accent-contrast, #06281c)',
                                }}
                              />
                            )}
                          </span>
                          <span
                            style={{
                              fontSize: 13,
                              fontWeight: 800,
                              color: active ? 'var(--accent, #00e68a)' : 'var(--text-dim, rgba(248,250,252,0.68))',
                            }}
                          >
                            {label}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Trend alerts */}
                  {trendAlertList.length > 0 && (
                    <div
                      style={{
                        marginBottom: 10,
                        padding: '12px 12px',
                        borderRadius: 14,
                        background: 'rgba(239,68,68,0.10)',
                        border: '1px solid rgba(239,68,68,0.25)',
                        borderLeft: '3px solid #ef4444',
                      }}
                    >
                      <div style={{ fontWeight: 800, fontSize: 13, color: '#ef4444', marginBottom: 6 }}>
                        ⚠️ Критические изменения трендов ({trendAlertList.length})
                      </div>
                      {trendAlertList.slice(0, 5).map((a) => (
                        <div
                          key={a.code}
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: 8,
                            padding: '6px 0',
                            color: 'var(--text, #f8fafc)',
                            fontSize: 12,
                          }}
                        >
                          <span style={{ fontWeight: 600 }}>{a.name}</span>
                          <span
                            style={{
                              color: a.direction === 'up' ? '#ef4444' : '#22c55e',
                              fontWeight: 800,
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {a.direction === 'up' ? '↑' : '↓'} {a.significance}
                          </span>
                        </div>
                      ))}
                      {trendAlertList.length > 5 && (
                        <div style={{ fontSize: 11, color: 'var(--text, #f8fafc)', marginTop: 6 }}>
                          +{trendAlertList.length - 5} дополнительных — перейдите во вкладку «Тренды»
                        </div>
                      )}
                    </div>
                  )}

                  {/* Action buttons — TOP APK: 52px CTA, стекло + левая кромка, auto-fit */}
                  <div
                    className="labs-actions"
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
                      gap: 8,
                      marginBottom: 10,
                    }}
                  >
                    <button
                      onClick={() => setShowLabInput(true)}
                      style={{
                        padding: '14px 12px',
                        borderRadius: 'var(--ath-radius, 14px)',
                        cursor: 'pointer',
                        fontWeight: 800,
                        fontSize: 13,
                        minHeight: 52,
                        background: 'var(--surface-1, #12161d)',
                        border: '1px solid rgba(var(--labs-accent-rgb, 0,230,138),0.30)',
                        borderLeft: '3px solid var(--labs-accent, #00e68a)',
                        color: 'var(--text, #f8fafc)',
                        boxShadow:
                          'var(--ath-shadow-card, 0 1px 0 rgba(255,255,255,0.04) inset, 0 8px 24px rgba(0,0,0,0.28))',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 8,
                      }}
                    >
                      <span
                        style={{
                          width: 32,
                          height: 32,
                          borderRadius: 10,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          background: 'rgba(var(--labs-accent-rgb, 0,230,138),0.14)',
                          border: '1px solid rgba(var(--labs-accent-rgb, 0,230,138),0.22)',
                          fontSize: 15,
                          flexShrink: 0,
                        }}
                      >
                        ➕
                      </span>{' '}
                      Добавить анализы
                    </button>
                    <button
                      onClick={handleNewLabs}
                      style={{
                        padding: '14px 12px',
                        borderRadius: 'var(--ath-radius, 14px)',
                        cursor: 'pointer',
                        fontWeight: 800,
                        fontSize: 13,
                        minHeight: 52,
                        background: 'var(--surface-1, #12161d)',
                        border: '1px solid rgba(59,130,246,0.30)',
                        borderLeft: '3px solid #3b82f6',
                        color: 'var(--text, #f8fafc)',
                        boxShadow:
                          'var(--ath-shadow-card, 0 1px 0 rgba(255,255,255,0.04) inset, 0 8px 24px rgba(0,0,0,0.28))',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 8,
                      }}
                    >
                      <span
                        style={{
                          width: 32,
                          height: 32,
                          borderRadius: 10,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          background: 'rgba(59,130,246,0.14)',
                          border: '1px solid rgba(59,130,246,0.22)',
                          fontSize: 15,
                          flexShrink: 0,
                        }}
                      >
                        📋
                      </span>{' '}
                      Новые анализы (фаза)
                    </button>
                  </div>

                  {/* Import button — TOP APK primary CTA 52px */}
                  <div style={{ marginBottom: 10 }}>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".pdf,.png,.jpg,.jpeg,.webp,.bmp,.gif,.txt,.csv,text/plain,application/pdf,image/*"
                      style={{ display: 'none' }}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.currentTarget.value = '';
                        if (f) handleFileUpload(f);
                      }}
                    />
                    <input
                      ref={cameraInputRef}
                      type="file"
                      accept="image/*"
                      capture="environment"
                      style={{ display: 'none' }}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.currentTarget.value = '';
                        if (f) handleFileUpload(f);
                      }}
                    />
                    <button
                      onClick={() => setShowImport(true)}
                      style={{
                        width: '100%',
                        padding: '14px 14px',
                        borderRadius: 'var(--ath-radius, 14px)',
                        border: '1px solid transparent',
                        background: 'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))',
                        color: 'var(--accent-contrast, #06281c)',
                        fontWeight: 800,
                        fontSize: 14,
                        cursor: 'pointer',
                        minHeight: 52,
                        boxShadow: 'none',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 8,
                      }}
                    >
                      <span style={{ fontSize: 17 }}>📄</span> Импорт анализов (PDF / фото / текст)
                    </button>
                  </div>

                  {/* Inline batch form — same layout as progress card chips */}
                  {showNewLabsInline && (
                    <div
                      className="card"
                      style={{
                        marginBottom: 10,
                        padding: 10,
                        border: '1px solid rgba(var(--labs-accent-rgb, 0,230,138),0.25)',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: 8,
                          marginBottom: 10,
                        }}
                      >
                        <span style={{ fontWeight: 800, fontSize: 14, color: 'var(--text, #f8fafc)' }}>
                          📋 Новые анализы — {PHASE_LABELS[selectedPhase]}
                        </span>
                        <button
                          onClick={() => {
                            setShowNewLabsInline(false);
                            setBatchValues({});
                          }}
                          aria-label="Закрыть ввод"
                          style={{
                            background: 'var(--surface-2, #181d26)',
                            border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                            color: 'var(--text, #f8fafc)',
                            borderRadius: 999,
                            minWidth: 44,
                            minHeight: 48,
                            padding: '10px 14px',
                            fontSize: 13,
                            fontWeight: 800,
                            cursor: 'pointer',
                            flexShrink: 0,
                          }}
                        >
                          ✕
                        </button>
                      </div>
                      {Object.entries(labsBySystem).map(([system, codes]) => (
                        <div key={system} style={{ marginBottom: 8 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                            <div
                              style={{
                                width: 10,
                                height: 10,
                                borderRadius: '50%',
                                background: sysColors[system] || '#6b7280',
                                flexShrink: 0,
                              }}
                            />
                            <span style={{ fontSize: 12, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>
                              {sysLabels[system] || system}
                            </span>
                          </div>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                            {codes.map((code) => {
                              const info = ucumInfo(code);
                              const filled = batchValues[code] && batchValues[code].trim() !== '';
                              return (
                                <div
                                  key={code}
                                  style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: 6,
                                    padding: '8px 10px',
                                    borderRadius: 12,
                                    minHeight: 48,
                                    background: filled
                                      ? 'rgba(var(--labs-accent-rgb, 0,230,138),0.12)'
                                      : 'var(--surface-2, #181d26)',
                                    border: filled
                                      ? '1px solid rgba(var(--labs-accent-rgb, 0,230,138),0.30)'
                                      : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                    transition: 'all 0.15s',
                                  }}
                                >
                                  <span
                                    style={{
                                      fontSize: 12,
                                      fontWeight: filled ? 800 : 600,
                                      color: filled
                                        ? 'var(--accent, #00e68a)'
                                        : 'var(--text-dim, rgba(248,250,252,0.68))',
                                    }}
                                  >
                                    {filled ? '✓' : '○'} {info?.name || code}
                                  </span>
                                  <input
                                    value={batchValues[code] || ''}
                                    onChange={(e) => setBatchValues((prev) => ({ ...prev, [code]: e.target.value }))}
                                    placeholder="0"
                                    type="number"
                                    aria-label={info?.name || code}
                                    style={{
                                      width: 64,
                                      padding: '8px 8px',
                                      background: 'var(--surface-2, #181d26)',
                                      border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                      minHeight: 48,
                                      borderRadius: 10,
                                      color: 'var(--accent)',
                                      fontSize: 13,
                                      fontWeight: 800,
                                      textAlign: 'right',
                                    }}
                                  />
                                  <span
                                    style={{
                                      fontSize: 10,
                                      color: 'var(--text, #f8fafc)',
                                      minWidth: 20,
                                      fontWeight: 700,
                                    }}
                                  >
                                    {info?.prefUnit || ''}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                      <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                        <button
                          onClick={() => {
                            setShowNewLabsInline(false);
                            setBatchValues({});
                          }}
                          style={{
                            flex: 1,
                            padding: '12px 14px',
                            borderRadius: 14,
                            border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                            minHeight: 48,
                            background: 'var(--surface-2, #181d26)',
                            color: 'var(--text, #f8fafc)',
                            fontWeight: 800,
                            fontSize: 13,
                            cursor: 'pointer',
                          }}
                        >
                          ✕ Отмена
                        </button>
                        <button
                          onClick={handleBatchSave}
                          style={{
                            flex: 1,
                            padding: '12px 14px',
                            borderRadius: 14,
                            border: 'none',
                            minHeight: 48,
                            background: 'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))',
                            color: 'var(--accent-contrast, #06281c)',
                            fontWeight: 800,
                            fontSize: 13,
                            cursor: 'pointer',
                            boxShadow: 'none',
                          }}
                        >
                          ✓ Сохранить все
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Penalty card — TOP APK 44px */}
                  <div
                    className="card"
                    style={{
                      marginBottom: 10,
                      padding: 14,
                      borderRadius: 'var(--ath-radius, 14px)',
                      background: anyNoLabs ? 'rgba(239,68,68,0.10)' : 'var(--surface-1, #12161d)',
                      border: anyNoLabs
                        ? '1px solid rgba(239,68,68,0.30)'
                        : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      borderLeft: `3px solid ${anyNoLabs ? '#ef4444' : LABS_ACCENT}`,
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                        marginBottom: 6,
                      }}
                    >
                      <span style={{ fontSize: 13, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>
                        ⚠️ Штраф за отсутствие анализов
                      </span>
                      <button
                        onClick={toggleGlobalNoLabs}
                        aria-pressed={globalNoLabs}
                        style={{
                          padding: '10px 16px',
                          borderRadius: 999,
                          cursor: 'pointer',
                          fontWeight: 800,
                          fontSize: 12,
                          minHeight: 48,
                          flexShrink: 0,
                          background: globalNoLabs
                            ? 'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))'
                            : '#ef4444',
                          color: globalNoLabs
                            ? 'var(--accent-contrast, #06281c)'
                            : 'var(--text-dim, rgba(248,250,252,0.68))',
                          border: 'none',
                          boxShadow: globalNoLabs ? 'none' : 'none',
                        }}
                      >
                        {globalNoLabs ? '✅ Применён' : '🚫 Без анализов'}
                      </button>
                    </div>
                    {anyNoLabs ? (
                      <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)', fontWeight: 600 }}>
                        Штраф ×{penalty.totalMultiplier.toFixed(2)} — коэффициент на все риски
                      </div>
                    ) : (
                      <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)' }}>
                        Нажмите чтобы применить штраф или введите анализы
                      </div>
                    )}
                  </div>

                  {/* Required labs progress — TOP APK чипы 44px */}
                  <div
                    className="card"
                    style={{ marginBottom: 10, padding: 14, borderRadius: 'var(--ath-radius, 14px)' }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 8,
                        marginBottom: 8,
                      }}
                    >
                      <span style={{ fontSize: 14, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>
                        {PHASE_LABELS[selectedPhase]}
                      </span>
                      <span
                        style={{
                          fontSize: 12,
                          fontWeight: 800,
                          color: completionPct === 100 ? 'var(--accent)' : completionPct > 50 ? '#eab308' : '#ef4444',
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        Готово {submittedCount}/{requiredLabs.length}
                      </span>
                    </div>
                    <div
                      style={{
                        background: 'var(--surface-2, #181d26)',
                        borderRadius: 999,
                        height: 8,
                        overflow: 'hidden',
                        marginBottom: 10,
                      }}
                    >
                      <div
                        style={{
                          width: `${completionPct}%`,
                          height: '100%',
                          background: completionPct === 100 ? 'var(--accent)' : '#eab308',
                          borderRadius: 999,
                          transition: 'width 0.4s ease',
                        }}
                      />
                    </div>
                    {Object.entries(labsBySystem).map(([system, codes]) => (
                      <div key={system} style={{ marginBottom: 8 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                          <div
                            style={{
                              width: 10,
                              height: 10,
                              borderRadius: '50%',
                              background: sysColors[system] || '#6b7280',
                              flexShrink: 0,
                            }}
                          />
                          <span style={{ fontSize: 12, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>
                            {sysLabels[system] || system}
                          </span>
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                          {codes.map((code) => {
                            const info = ucumInfo(code);
                            const isSubmitted = submittedCodes.has(code.toUpperCase());
                            const latest = currentLabs.find((l) => l.code.toUpperCase() === code.toUpperCase());
                            // Статус чипа — тем же правилом, что список отклонений: единица
                            // бланка пересчитывается (`normalizeLabMeasurement`), границы —
                            // `getLabNorm(code, sex)`/бланка, знак границы («<150») решает
                            // `boundProvesSide`. Сырое `value * info.coeff` давало HGB 150 г/л
                            // 1500 > 170 и «↑ Гемоглобин» при норме.
                            const chipSummary = latest
                              ? computeMarkerDeviations([latest], profileSex as 'male' | 'female')
                              : null;
                            const chipSide = chipSummary?.markerDeviations[0]?.side;
                            const isHigh = chipSide === 'high';
                            const isLow = chipSide === 'low';
                            const isUnknown = !!latest && !chipSide && (chipSummary?.unknownCount ?? 0) > 0;
                            const chipStatus = !isSubmitted
                              ? 'none'
                              : isHigh
                                ? 'high'
                                : isLow
                                  ? 'low'
                                  : isUnknown
                                    ? 'unknown'
                                    : 'normal';
                            return (
                              <button
                                key={code}
                                data-lab-chip={code}
                                data-lab-chip-status={chipStatus}
                                onClick={() => {
                                  setInputCode(code);
                                  setInputUnit(info?.prefUnit || '');
                                  setShowLabInput(true);
                                }}
                                style={{
                                  padding: '8px 12px',
                                  borderRadius: 12,
                                  fontSize: 12,
                                  cursor: 'pointer',
                                  transition: 'all 0.15s',
                                  minHeight: 48,
                                  background: isSubmitted
                                    ? isHigh
                                      ? 'rgba(239,68,68,0.14)'
                                      : isLow
                                        ? 'rgba(249,115,22,0.14)'
                                        : isUnknown
                                          ? 'var(--surface-2, #181d26)'
                                          : 'rgba(var(--labs-accent-rgb, 0,230,138),0.10)'
                                    : 'var(--surface-2, #181d26)',
                                  border: isSubmitted
                                    ? isHigh
                                      ? '1px solid rgba(239,68,68,0.35)'
                                      : isLow
                                        ? '1px solid rgba(249,115,22,0.35)'
                                        : isUnknown
                                          ? '1px solid var(--border-subtle, rgba(255,255,255,0.08))'
                                          : '1px solid rgba(var(--labs-accent-rgb, 0,230,138),0.22)'
                                    : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                  color: isSubmitted
                                    ? isHigh
                                      ? '#ef4444'
                                      : isLow
                                        ? '#f97316'
                                        : isUnknown
                                          ? 'var(--text-dim, rgba(248,250,252,0.68))'
                                          : 'var(--accent)'
                                    : 'var(--text, #f8fafc)',
                                  fontWeight: isSubmitted ? 800 : 600,
                                }}
                              >
                                {isSubmitted ? (isHigh ? '↑' : isLow ? '↓' : isUnknown ? '?' : '✓') : '○'}{' '}
                                {info?.name || code}
                                {latest && (
                                  <span style={{ marginLeft: 4, fontWeight: 800 }}>
                                    {labValueLabel(latest.value, latest.bound)}
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                    {missingLabs.length > 0 && missingLabs.length < requiredLabs.length && (
                      <div
                        style={{
                          marginTop: 6,
                          padding: '10px 12px',
                          background: 'rgba(239,68,68,0.08)',
                          border: '1px solid rgba(239,68,68,0.16)',
                          borderRadius: 12,
                          fontSize: 12,
                          color: 'var(--text, #f8fafc)',
                          lineHeight: 1.5,
                        }}
                      >
                        Не сдано: {missingLabs.slice(0, 8).join(', ')}
                        {missingLabs.length > 8 ? ` +${missingLabs.length - 8}` : ''}
                      </div>
                    )}
                  </div>

                  {/* Показать текущие результаты */}
                  {currentLabs.length > 0 && (
                    <div style={{ marginTop: 4 }}>
                      <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--accent)', marginBottom: 6 }}>
                        📋 Результаты текущей фазы
                      </div>
                      <LabsResults labs={currentLabs} sex={profileSex as 'male' | 'female'} cycle={cyclePhase} />
                    </div>
                  )}

                  {/* ─── Расширенная спермограмма (ПКТ / после ПКТ / базовый) ─── */}
                  {['baseline', 'pct', 'post_pct'].includes(selectedPhase) && (
                    <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 10 }}>
                      <div className="card" style={{ ...LABS_CARD, borderLeft: '3px solid #ec4899' }}>
                        <h4
                          style={{
                            margin: '0 0 8px',
                            fontSize: 15,
                            fontWeight: 800,
                            color: 'var(--text, #f8fafc)',
                            borderLeft: '3px solid #ec4899',
                            paddingLeft: 10,
                          }}
                        >
                          🧬 Фертильность — расширенная спермограмма
                        </h4>
                        <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)', marginBottom: 8 }}>
                          Фаза: <b>{PHASE_LABELS[selectedPhase] || selectedPhase}</b>
                        </div>
                        <div
                          style={{
                            display: 'grid',
                            gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
                            gap: 8,
                          }}
                        >
                          <PopupNumber
                            label="Объём (мл)"
                            value={parseFloat(fertSperm.vol || '') || 0}
                            min={0}
                            max={15}
                            step={0.1}
                            suffix="мл"
                            onChange={(v) => updateFert('vol', String(v))}
                          />
                          <PopupNumber
                            label="Концентрация (млн/мл)"
                            value={parseFloat(fertSperm.conc || '') || 0}
                            min={0}
                            max={500}
                            step={0.1}
                            suffix="млн/мл"
                            onChange={(v) => updateFert('conc', String(v))}
                          />
                          <PopupNumber
                            label="Общее кол-во (млн)"
                            value={parseFloat(fertSperm.total || '') || 0}
                            min={0}
                            max={1500}
                            step={1}
                            suffix="млн"
                            onChange={(v) => updateFert('total', String(v))}
                          />
                          <PopupNumber
                            label="PR (активно-подв.) %"
                            value={parseFloat(fertSperm.pr || '') || 0}
                            min={0}
                            max={100}
                            step={1}
                            suffix="%"
                            onChange={(v) => updateFert('pr', String(v))}
                          />
                          <PopupNumber
                            label="NP (непрогрессивно) %"
                            value={parseFloat(fertSperm.np || '') || 0}
                            min={0}
                            max={100}
                            step={1}
                            suffix="%"
                            onChange={(v) => updateFert('np', String(v))}
                          />
                          <PopupNumber
                            label="Неподвижные %"
                            value={parseFloat(fertSperm.imm || '') || 0}
                            min={0}
                            max={100}
                            step={1}
                            suffix="%"
                            onChange={(v) => updateFert('imm', String(v))}
                          />
                          <PopupNumber
                            label="Морфология (норма) %"
                            value={parseFloat(fertSperm.morph || '') || 0}
                            min={0}
                            max={100}
                            step={1}
                            suffix="%"
                            onChange={(v) => updateFert('morph', String(v))}
                          />
                          <PopupNumber
                            label="Жизнеспособность %"
                            value={parseFloat(fertSperm.viab || '') || 0}
                            min={0}
                            max={100}
                            step={1}
                            suffix="%"
                            onChange={(v) => updateFert('viab', String(v))}
                          />
                          <PopupNumber
                            label="pH"
                            value={parseFloat(fertSperm.ph || '7.4')}
                            min={6}
                            max={9}
                            step={0.1}
                            onChange={(v) => updateFert('ph', String(v))}
                          />
                          <PopupNumber
                            label="MAR-тест (% MAR+)"
                            value={parseFloat(fertSperm.mar || '') || 0}
                            min={0}
                            max={100}
                            step={1}
                            suffix="%"
                            onChange={(v) => updateFert('mar', String(v))}
                          />
                          <PopupNumber
                            label="Лейкоциты (млн/мл)"
                            value={parseFloat(fertSperm.leuk || '') || 0}
                            min={0}
                            max={20}
                            step={0.1}
                            suffix="млн/мл"
                            onChange={(v) => updateFert('leuk', String(v))}
                          />
                          <PopupNumber
                            label="Фруктоза (мкмоль/эяк)"
                            value={parseFloat(fertSperm.fruc || '') || 0}
                            min={0}
                            max={100}
                            step={1}
                            suffix="мкмоль"
                            onChange={(v) => updateFert('fruc', String(v))}
                          />
                          <PopupNumber
                            label="Цинк (ммоль/эяк)"
                            value={parseFloat(fertSperm.zinc || '') || 0}
                            min={0}
                            max={20}
                            step={0.1}
                            suffix="ммоль"
                            onChange={(v) => updateFert('zinc', String(v))}
                          />
                          <PopupNumber
                            label="DFI (фрагм. ДНК) %"
                            value={parseFloat(fertSperm.dfi || '') || 0}
                            min={0}
                            max={100}
                            step={1}
                            suffix="%"
                            onChange={(v) => updateFert('dfi', String(v))}
                          />
                        </div>
                        <div
                          style={{
                            display: 'grid',
                            gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
                            gap: 8,
                            marginTop: 8,
                          }}
                        >
                          <PopupBool
                            label={fertSperm.visc === '1' ? 'Вязкость: повышена' : 'Вязкость: норма'}
                            value={fertSperm.visc === '1'}
                            onChange={(v) => updateFertBool('visc', v)}
                          />
                          <PopupBool
                            label={fertSperm.aggl === '1' ? 'Агглютинация: есть' : 'Агглютинация: нет'}
                            value={fertSperm.aggl === '1'}
                            onChange={(v) => updateFertBool('aggl', v)}
                          />
                          <PopupSelect
                            label="Варикоцеле"
                            value={fertSperm.var || 'none'}
                            options={[
                              { id: 'none', label: 'Нет' },
                              { id: 'grade1', label: '1 степень' },
                              { id: 'grade2', label: '2 степень' },
                              { id: 'grade3', label: '3 степень' },
                            ]}
                            onChange={(v) => updateFert('var', v)}
                          />
                        </div>
                      </div>

                      <div className="card" style={{ ...LABS_CARD, borderLeft: '3px solid #8b5cf6' }}>
                        <h4
                          style={{
                            margin: '0 0 8px',
                            fontSize: 15,
                            fontWeight: 800,
                            color: 'var(--text, #f8fafc)',
                            borderLeft: '3px solid #8b5cf6',
                            paddingLeft: 10,
                          }}
                        >
                          🧬 Ингибин B и гормональный профиль
                        </h4>
                        <div
                          style={{
                            display: 'grid',
                            gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
                            gap: 8,
                          }}
                        >
                          <PopupNumber
                            label="Ингибин B (pg/mL)"
                            value={parseFloat(fertSperm.inhb || '') || 0}
                            min={0}
                            max={500}
                            step={1}
                            suffix="pg/mL"
                            onChange={(v) => updateFert('inhb', String(v))}
                          />
                          <PopupNumber
                            label="АМГ (ng/mL)"
                            value={parseFloat(fertSperm.amh || '') || 0}
                            min={0}
                            max={20}
                            step={0.1}
                            suffix="ng/mL"
                            onChange={(v) => updateFert('amh', String(v))}
                          />
                          <PopupNumber
                            label="ЛГ (mIU/mL)"
                            value={parseFloat(fertSperm.lh || '') || 0}
                            min={0}
                            max={50}
                            step={0.1}
                            suffix="mIU/mL"
                            onChange={(v) => updateFert('lh', String(v))}
                          />
                          <PopupNumber
                            label="ФСГ (mIU/mL)"
                            value={parseFloat(fertSperm.fsh || '') || 0}
                            min={0}
                            max={50}
                            step={0.1}
                            suffix="mIU/mL"
                            onChange={(v) => updateFert('fsh', String(v))}
                          />
                          <PopupNumber
                            label="ТТ (ng/dL)"
                            value={parseFloat(fertSperm.tt || '') || 0}
                            min={0}
                            max={2000}
                            step={1}
                            suffix="ng/dL"
                            onChange={(v) => updateFert('tt', String(v))}
                          />
                          <PopupNumber
                            label="FT (pg/mL)"
                            value={parseFloat(fertSperm.ft || '') || 0}
                            min={0}
                            max={100}
                            step={0.1}
                            suffix="pg/mL"
                            onChange={(v) => updateFert('ft', String(v))}
                          />
                          <PopupNumber
                            label="E2 (pg/mL)"
                            value={parseFloat(fertSperm.e2 || '') || 0}
                            min={0}
                            max={200}
                            step={1}
                            suffix="pg/mL"
                            onChange={(v) => updateFert('e2', String(v))}
                          />
                          <PopupNumber
                            label="Пролактин (ng/mL)"
                            value={parseFloat(fertSperm.prl || '') || 0}
                            min={0}
                            max={100}
                            step={0.1}
                            suffix="ng/mL"
                            onChange={(v) => updateFert('prl', String(v))}
                          />
                          <PopupNumber
                            label="SHBG (nmol/L)"
                            value={parseFloat(fertSperm.shbg || '') || 0}
                            min={0}
                            max={100}
                            step={1}
                            suffix="nmol/L"
                            onChange={(v) => updateFert('shbg', String(v))}
                          />
                        </div>
                      </div>

                      <div className="card" style={{ ...LABS_CARD, borderLeft: '3px solid #22c55e' }}>
                        <h4
                          style={{
                            margin: '0 0 10px',
                            fontSize: 15,
                            fontWeight: 800,
                            color: 'var(--text, #f8fafc)',
                            borderLeft: '3px solid #22c55e',
                            paddingLeft: 10,
                          }}
                        >
                          📋 Нормы ВОЗ 2021
                        </h4>
                        <div
                          style={{
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 6,
                            fontSize: 12,
                            color: 'var(--text, #f8fafc)',
                          }}
                        >
                          {(
                            [
                              ['Объём эякулята', '≥1.4 мл', '#22c55e'],
                              ['Концентрация', '≥16 млн/мл', '#22c55e'],
                              ['Подвижность (PR+NP)', '≥42%', '#22c55e'],
                              ['Прогрессивная (PR)', '≥30%', '#22c55e'],
                              ['Морфология (Крюгер)', '≥4%', '#22c55e'],
                              ['MAR-тест', '<50% (норма), <10% (идеал)', '#f59e0b'],
                              ['Лейкоциты', '<1 млн/мл', '#22c55e'],
                              ['DFI', '<30% (идеал <15%)', '#f59e0b'],
                              ['Ингибин B', '>80 pg/mL', '#22c55e'],
                              ['pH', '7.2-8.0', '#22c55e'],
                            ] as [string, string, string][]
                          ).map(([k, v, c]) => (
                            <div
                              key={k}
                              style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                gap: 8,
                                padding: '10px 12px',
                                borderRadius: 12,
                                background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                minHeight: 48,
                              }}
                            >
                              <span style={{ fontWeight: 600 }}>{k}</span>
                              <span style={{ fontWeight: 800, color: c, textAlign: 'right' }}>{v}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* ≡≡≡ COMBINED JOURNAL TAB (diary + reports + archive) ≡≡≡ */}
              {subTab === 'journal' && (
                <div style={{ paddingBottom: 'var(--tabbar-clear, 140px)' }}>
                  {/* Internal sub-tab — TOP APK 44px */}
                  <div
                    className="labs-filter-row"
                    style={{
                      display: 'flex',
                      gap: 8,
                      overflowX: 'auto',
                      padding: '2px 2px 8px',
                      scrollbarWidth: 'none',
                    }}
                  >
                    {[
                      { id: 'diary' as const, label: 'Дневник', icon: '📓' },
                      { id: 'reports' as const, label: 'Отчёты', icon: '📄' },
                      { id: 'archive' as const, label: 'Архив', icon: '📦' },
                    ].map((v) => {
                      const active = journalSubView === v.id;
                      return (
                        <button
                          key={v.id}
                          onClick={() => setJournalSubView(v.id)}
                          aria-pressed={active}
                          style={{
                            padding: '10px 16px',
                            borderRadius: 999,
                            fontSize: 12,
                            fontWeight: 800,
                            whiteSpace: 'nowrap',
                            cursor: 'pointer',
                            transition: 'all 0.2s',
                            flexShrink: 0,
                            minHeight: 48,
                            background: active
                              ? `var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))`
                              : 'var(--surface-2, #181d26)',
                            color: active
                              ? 'var(--accent-contrast, #06281c)'
                              : 'var(--text-dim, rgba(248,250,252,0.68))',
                            border: active
                              ? '1px solid transparent'
                              : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                            boxShadow: active ? 'none' : 'none',
                          }}
                        >
                          {v.icon} {v.label}
                        </button>
                      );
                    })}
                  </div>

                  {/* ≡≡≡ DIARY SUB-VIEW ≡≡≡ */}
                  {journalSubView === 'diary' && <LabDiaryTab labs={labs} sex={profileSex as 'male' | 'female'} />}

                  {/* ≡≡≡ REPORTS SUB-VIEW ≡≡≡ */}
                  {journalSubView === 'reports' && (
                    <div>
                      <div style={{ display: 'flex', gap: 6, marginTop: 4, marginBottom: 12 }}>
                        <button
                          onClick={() => {
                            const report = computeLabTrends(labs);
                            const insights = getTrendInsights(report.trends);
                            const r = {
                              id: Date.now().toString(),
                              date: localIsoDate(),
                              // Проход 154: знак границы едет в архив — иначе сохранённый
                              // отчёт печатал «1000» вместо «>1000» (точное измерение,
                              // которого в бланке не было).
                              labs: (labs || []).map((l: any, index: number) => ({
                                code: l.code,
                                name: l.name || l.code,
                                value: l.value,
                                unit: l.unit,
                                date: l.date,
                                bound: l.bound,
                                verdict: labVerdict(index),
                              })),
                              totalMarkers: labs.length,
                              abnormalCount: reportVerdicts.deviationCount,
                              unprovenCount: reportVerdicts.unprovenCount,
                              timestamp: Date.now(),
                              trends: {
                                summary: report.summary,
                                insights,
                                worsened: report.worsened.slice(0, 5).map((t) => ({
                                  code: t.code,
                                  name: t.name,
                                  direction: t.direction,
                                  significance: t.significance,
                                  change: t.absoluteChange,
                                })),
                                improved: report.improved.slice(0, 5).map((t) => ({
                                  code: t.code,
                                  name: t.name,
                                  direction: t.direction,
                                  significance: t.significance,
                                  change: t.absoluteChange,
                                })),
                              },
                            };
                            const u = [r, ...labArchive].slice(0, 20);
                            setLabArchive(u);
                            try {
                              localStorage.setItem('he_lab_reports', JSON.stringify(u));
                              localStorage.setItem('he_labs_report_current', JSON.stringify(r));
                            } catch {}
                            setLabReportGenerated(true);
                          }}
                          style={{
                            padding: '14px 16px',
                            borderRadius: 'var(--ath-radius, 14px)',
                            cursor: 'pointer',
                            fontWeight: 800,
                            fontSize: 14,
                            minHeight: 52,
                            background: 'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))',
                            color: 'var(--accent-contrast, #06281c)',
                            border: 'none',
                            flex: 1,
                            boxShadow: 'none',
                          }}
                        >
                          📄 Сгенерировать отчёт
                        </button>
                        <button
                          onClick={() => {
                            try {
                              localStorage.removeItem('he_lab_reports');
                              localStorage.removeItem('he_labs_report_current');
                              setLabArchive([]);
                              setLabReportGenerated(false);
                            } catch {}
                          }}
                          style={{
                            padding: '14px 14px',
                            borderRadius: 'var(--ath-radius, 14px)',
                            cursor: 'pointer',
                            fontWeight: 800,
                            fontSize: 13,
                            minHeight: 52,
                            background: 'rgba(239,68,68,0.10)',
                            color: '#ef4444',
                            border: '1px solid rgba(239,68,68,0.25)',
                          }}
                        >
                          🗑
                        </button>
                      </div>
                      {labReportGenerated && (
                        <div style={{ ...LABS_CARD, marginBottom: 10 }}>
                          <div
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              gap: 8,
                              marginBottom: 8,
                            }}
                          >
                            <span style={{ fontSize: 14, fontWeight: 800, color: LABS_ACCENT }}>
                              ✅ Отчёт сгенерирован
                            </span>
                            <span style={{ fontSize: 11, color: 'var(--text, #f8fafc)' }}>
                              {new Date().toLocaleString()}
                            </span>
                          </div>
                          <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)' }}>
                            <b>Маркеров:</b> {labs.length} ({reportVerdicts.deviationCount} с откл.
                            {reportVerdicts.unprovenCount > 0 ? `, ${reportVerdicts.unprovenCount} без вывода` : ''})
                          </div>
                          <div
                            style={{
                              maxHeight: 200,
                              overflowY: 'auto',
                              marginTop: 8,
                              display: 'flex',
                              flexDirection: 'column',
                              gap: 4,
                            }}
                          >
                            {labs.map((l: any, i: number) => (
                              <div
                                key={i}
                                style={{
                                  display: 'flex',
                                  justifyContent: 'space-between',
                                  alignItems: 'center',
                                  gap: 8,
                                  padding: '8px 10px',
                                  borderRadius: 10,
                                  background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                  fontSize: 12,
                                  color: 'var(--text, #f8fafc)',
                                  minHeight: 48,
                                }}
                              >
                                <span style={{ fontWeight: 600 }}>{l.name || l.code}</span>
                                <span style={{ fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}>
                                  {labValueLabel(l.value, l.bound)} {l.unit}
                                </span>
                              </div>
                            ))}
                          </div>
                          <div
                            style={{ fontSize: 11, color: 'var(--text, #f8fafc)', textAlign: 'center', marginTop: 8 }}
                          >
                            Сохранено в архив. Доступно в Профиле → Отчёты.
                          </div>
                          <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
                            <button
                              onClick={() => {
                                const txt =
                                  `Анализы ${localIsoDate()} · ${ruCount(labs.length, RU_MARKERS)} (${reportVerdicts.deviationCount} с откл.${reportVerdicts.unprovenCount > 0 ? `, ${reportVerdicts.unprovenCount} без вывода` : ''})\n` +
                                  labs
                                    .map((l: any, index: number) => {
                                      const verdict = labVerdict(index);
                                      return `${l.name || l.code}: ${labValueLabel(l.value, l.bound)} ${l.unit || ''} (${l.date || ''})${verdict ? ` — ${verdict}` : ''}`;
                                    })
                                    .join('\n');
                                void copyOrShareText(txt, 'Анализы').then((o) => flashShare(shareOutcomeLabel(o)));
                              }}
                              style={{
                                flex: 1,
                                minHeight: 48,
                                padding: '10px 14px',
                                borderRadius: 12,
                                cursor: 'pointer',
                                fontWeight: 800,
                                fontSize: 12,
                                background: 'rgba(59,130,246,0.12)',
                                border: '1px solid rgba(59,130,246,0.30)',
                                color: 'var(--text, #f8fafc)',
                              }}
                            >
                              📋 Копия / Share
                            </button>
                            <button
                              onClick={() => {
                                const csv =
                                  'code;name;value;unit;date;verdict\n' +
                                  labs
                                    .map(
                                      (l: any, index: number) =>
                                        `${l.code};${(l.name || l.code).replace(/;/g, ',')};${labValueLabel(l.value, l.bound)};${l.unit || ''};${l.date || ''};${labVerdict(index)}`,
                                    )
                                    .join('\n');
                                void saveCsvApk(`labs-${localIsoDate()}.csv`, csv).then((o) =>
                                  flashShare(shareOutcomeLabel(o)),
                                );
                              }}
                              style={{
                                flex: 1,
                                minHeight: 48,
                                padding: '10px 14px',
                                borderRadius: 12,
                                cursor: 'pointer',
                                fontWeight: 800,
                                fontSize: 12,
                                background: 'var(--surface-2, #181d26)',
                                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                color: 'var(--text, #f8fafc)',
                              }}
                            >
                              📥 CSV
                            </button>
                          </div>
                          {shareStatus && (
                            <div
                              role="status"
                              style={{ fontSize: 11, color: 'var(--text, #f8fafc)', textAlign: 'center', marginTop: 6 }}
                            >
                              {shareStatus}
                            </div>
                          )}
                        </div>
                      )}
                      {labArchive.length > 0 && (
                        <div>
                          <div
                            style={{
                              fontSize: 14,
                              fontWeight: 800,
                              color: 'var(--text, #f8fafc)',
                              marginBottom: 8,
                              borderLeft: `3px solid ${LABS_ACCENT}`,
                              paddingLeft: 10,
                            }}
                          >
                            📦 Архив ({labArchive.length})
                          </div>
                          {labArchive.slice(0, 20).map((r: any) => (
                            <div
                              key={r.id}
                              onClick={() =>
                                setSelectedArchivedLabReport(selectedArchivedLabReport?.id === r.id ? null : r)
                              }
                              style={{
                                borderRadius: 14,
                                padding: '12px 12px',
                                marginBottom: 8,
                                background:
                                  selectedArchivedLabReport?.id === r.id
                                    ? 'rgba(var(--labs-accent-rgb, 0,230,138),0.10)'
                                    : 'var(--surface-1, #12161d)',
                                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                borderLeft: `3px solid ${LABS_ACCENT}`,
                                fontSize: 12,
                                cursor: 'pointer',
                                minHeight: 52,
                              }}
                            >
                              <div
                                style={{
                                  display: 'flex',
                                  justifyContent: 'space-between',
                                  alignItems: 'center',
                                  gap: 8,
                                }}
                              >
                                <span style={{ color: LABS_ACCENT, fontWeight: 800, fontSize: 13 }}>{r.date}</span>
                                <span style={{ color: 'var(--text, #f8fafc)', fontSize: 12 }}>
                                  {r.totalMarkers} марк. · {r.abnormalCount || 0} откл.
                                  {r.unprovenCount ? ` · ${r.unprovenCount} без вывода` : ''}
                                </span>
                              </div>
                              {selectedArchivedLabReport?.id === r.id && (
                                <div
                                  style={{
                                    marginTop: 8,
                                    padding: 10,
                                    background: 'rgba(0,0,0,0.20)',
                                    borderRadius: 10,
                                  }}
                                >
                                  <div
                                    style={{
                                      fontSize: 12,
                                      fontWeight: 800,
                                      color: LABS_ACCENT,
                                      marginBottom: 6,
                                      display: 'flex',
                                      alignItems: 'center',
                                      gap: 6,
                                    }}
                                  >
                                    <NativeIcon name="file" size={12} /> Отчёт от {r.date}
                                  </div>
                                  {(r.labs || []).map((l: any, i: number) => (
                                    <div
                                      key={i}
                                      style={{
                                        display: 'flex',
                                        justifyContent: 'space-between',
                                        gap: 8,
                                        fontSize: 12,
                                        padding: '4px 0',
                                        color: 'var(--text, #f8fafc)',
                                      }}
                                    >
                                      <span>{l.name || l.code}</span>
                                      <span style={{ fontWeight: 700 }}>
                                        {labValueLabel(l.value, l.bound)} {l.unit}
                                        {l.verdict ? ` · ${l.verdict}` : ''}
                                      </span>
                                    </div>
                                  ))}
                                  {r.trends && (
                                    <div
                                      style={{
                                        marginTop: 8,
                                        paddingTop: 8,
                                        borderTop: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                      }}
                                    >
                                      <div
                                        style={{
                                          fontSize: 12,
                                          fontWeight: 800,
                                          color: 'var(--accent)',
                                          marginBottom: 4,
                                        }}
                                      >
                                        📈 Тренды
                                      </div>
                                      <div
                                        style={{
                                          fontSize: 12,
                                          color: 'var(--text, #f8fafc)',
                                          marginBottom: 4,
                                          lineHeight: 1.5,
                                        }}
                                      >
                                        {r.trends.summary}
                                      </div>
                                      {r.trends.insights?.map((insight: string, i: number) => (
                                        <div
                                          key={i}
                                          style={{
                                            fontSize: 12,
                                            color: 'var(--text, #f8fafc)',
                                            padding: '2px 0',
                                            lineHeight: 1.5,
                                          }}
                                        >
                                          {insight}
                                        </div>
                                      ))}
                                      {r.trends.worsened?.length > 0 && (
                                        <div style={{ fontSize: 12, color: '#ef4444', marginTop: 4 }}>
                                          ⚠️ Ухудшения:{' '}
                                          {r.trends.worsened
                                            .map((w: any) => `${w.name} ${w.direction === 'up' ? '↑' : '↓'}`)
                                            .join(', ')}
                                        </div>
                                      )}
                                      {r.trends.improved?.length > 0 && (
                                        <div style={{ fontSize: 12, color: '#22c55e', marginTop: 4 }}>
                                          ✅ Улучшения:{' '}
                                          {r.trends.improved
                                            .map((im: any) => `${im.name} ${im.direction === 'up' ? '↑' : '↓'}`)
                                            .join(', ')}
                                        </div>
                                      )}
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                      {!labReportGenerated && labArchive.length === 0 && (
                        <div style={{ ...LABS_CARD, textAlign: 'center', padding: 24 }}>
                          <div style={{ fontSize: 28, marginBottom: 8 }}>📄</div>
                          <div
                            style={{ fontSize: 14, fontWeight: 800, color: 'var(--text, #f8fafc)', marginBottom: 4 }}
                          >
                            Нет отчётов
                          </div>
                          <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)' }}>
                            Нажмите «Сгенерировать отчёт»
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* ≡≡≡ ARCHIVE SUB-VIEW ≡≡≡ */}
                  {journalSubView === 'archive' && (
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 0' }}>
                        <span style={{ fontSize: 18 }}>📦</span>
                        <span style={{ fontSize: 14, fontWeight: 700 }}>Архив результатов</span>
                        <span style={{ fontSize: 11, color: 'var(--text, #f8fafc)', marginLeft: 'auto' }}>
                          {archiveLabs.length} записей • {new Set(archiveLabs.map((l) => l.code.toUpperCase())).size}{' '}
                          тестов
                        </span>
                      </div>
                      {/* Фазу не передаю: архив — это старые даты, а фаза посчитана на
                  сегодня. Женские E2/ЛГ/ФСГ покажут объединение фаз («по фазе»),
                  а не чужую фазу. */}
                      <LabsResults labs={archiveLabs} sex={profileSex as 'male' | 'female'} />
                    </div>
                  )}
                </div>
              )}

              {/* ≡≡≡ TRENDS TAB ≡≡≡ */}
              {subTab === 'trends' &&
                (() => {
                  const report = computeLabTrends(labs);
                  const insights = getTrendInsights(report.trends);
                  const filtered = (() => {
                    let base = report.trends;
                    if (trendFilter === 'worsened') base = report.worsened;
                    else if (trendFilter === 'improved') base = report.improved;
                    else if (trendFilter !== 'all') base = base.filter((t) => t.significance === trendFilter);
                    if (trendSystemFilter !== 'all') {
                      const sysCodes = LABS_SYSTEM_GROUPS[trendSystemFilter] || [];
                      base = base.filter((t) => sysCodes.includes(t.code.toUpperCase()));
                    }
                    return base;
                  })();
                  const recommendations = (() => {
                    const recs: { trend: LabTrend; corrections: string[] }[] = [];
                    for (const t of report.worsened) {
                      if (t.significance === 'normal') continue;
                      // Проход 193: карта знает, какую сторону лечат её вещества
                      // (`correctionSide`). Ретикулоциты на подъёме — находка (кровопотеря,
                      // гемолиз, ответ на лечение), а не дефицит: железо и B12 на выросшие
                      // ретикулоциты не выдаются.
                      const ids = getCorrectionIds(t.code, t.direction);
                      if (ids.length > 0) {
                        recs.push({ trend: t, corrections: ids.slice(0, 5) });
                      }
                    }
                    return recs;
                  })();
                  const chartTrends = (() => {
                    const withPoints = filtered.filter((t) => t.points.length >= 2);
                    if (visibleTrends.size === 0) return withPoints;
                    return withPoints.filter((t) => visibleTrends.has(t.code));
                  })();
                  const toggleTrend = (code: string) => {
                    setVisibleTrends((prev) => {
                      const next = new Set(prev);
                      if (next.has(code)) next.delete(code);
                      else next.add(code);
                      return next;
                    });
                  };
                  return (
                    <div style={{ padding: '12px 0' }}>
                      <div style={{ ...LABS_CARD, marginBottom: 10 }}>
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 10,
                            borderLeft: `3px solid ${LABS_ACCENT}`,
                            paddingLeft: 10,
                            marginBottom: 4,
                          }}
                        >
                          <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>
                            📈 Динамика маркеров ({report.trends.length})
                          </div>
                        </div>
                        <div
                          style={{ fontSize: 12, color: 'var(--text-dim, rgba(248,250,252,0.68))', lineHeight: 1.5 }}
                        >
                          {report.summary}
                        </div>
                      </div>
                      {report.trends.length > 0 && (
                        <div
                          className="labs-filter-row"
                          style={{
                            display: 'flex',
                            gap: 8,
                            overflowX: 'auto',
                            padding: '2px 2px 8px',
                            scrollbarWidth: 'none',
                            marginBottom: 4,
                          }}
                        >
                          {(['all', 'significant', 'critical', 'worsened', 'improved'] as const).map((f) => {
                            const active = trendFilter === f;
                            return (
                              <button
                                key={f}
                                onClick={() => setTrendFilter(f)}
                                aria-pressed={active}
                                style={{
                                  padding: '10px 14px',
                                  borderRadius: 999,
                                  fontSize: 11,
                                  fontWeight: 800,
                                  cursor: 'pointer',
                                  whiteSpace: 'nowrap',
                                  minHeight: 48,
                                  flexShrink: 0,
                                  background: active
                                    ? `var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))`
                                    : 'var(--surface-2, #181d26)',
                                  color: active
                                    ? 'var(--accent-contrast, #06281c)'
                                    : 'var(--text-dim, rgba(248,250,252,0.68))',
                                  border: active
                                    ? '1px solid transparent'
                                    : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                  boxShadow: active ? 'none' : 'none',
                                }}
                              >
                                {f === 'all'
                                  ? 'Все'
                                  : f === 'significant'
                                    ? 'Значимые'
                                    : f === 'critical'
                                      ? 'Критические'
                                      : f === 'worsened'
                                        ? 'Ухудшения'
                                        : 'Улучшения'}
                              </button>
                            );
                          })}
                          <button
                            onClick={() => {
                              setTrendSystemFilter('all');
                            }}
                            style={{
                              padding: '10px 14px',
                              borderRadius: 999,
                              fontSize: 11,
                              fontWeight: 800,
                              cursor: 'pointer',
                              whiteSpace: 'nowrap',
                              minHeight: 48,
                              flexShrink: 0,
                              background: trendSystemFilter === 'all' ? 'var(--accent)' : 'var(--surface-2, #181d26)',
                              color:
                                trendSystemFilter === 'all'
                                  ? 'var(--accent-contrast, #06281c)'
                                  : 'var(--text-dim, rgba(248,250,252,0.68))',
                              border:
                                trendSystemFilter === 'all'
                                  ? '1px solid var(--accent)'
                                  : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                            }}
                          >
                            Все системы
                          </button>
                          {Object.entries(LABS_SYSTEM_GROUPS)
                            .slice(0, 6)
                            .map(([sys, codes]) => {
                              const info = SYSTEM_INFO_ALL[sys];
                              const active = trendSystemFilter === sys;
                              return (
                                <button
                                  key={sys}
                                  onClick={() => setTrendSystemFilter(active ? 'all' : sys)}
                                  aria-pressed={active}
                                  style={{
                                    padding: '10px 14px',
                                    borderRadius: 999,
                                    fontSize: 11,
                                    fontWeight: 800,
                                    cursor: 'pointer',
                                    whiteSpace: 'nowrap',
                                    minHeight: 48,
                                    flexShrink: 0,
                                    background: active ? 'var(--accent)' : 'var(--surface-2, #181d26)',
                                    color: active
                                      ? 'var(--accent-contrast, #06281c)'
                                      : 'var(--text-dim, rgba(248,250,252,0.68))',
                                    border: active
                                      ? '1px solid var(--accent)'
                                      : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                  }}
                                >
                                  {info?.icon || ''} {info?.label || sys}
                                </button>
                              );
                            })}
                          <button
                            onClick={() => {
                              const csv = exportTrendsToCSV(report);
                              void saveCsvApk(`lab-trends-${localIsoDate()}.csv`, csv).then((o) =>
                                flashShare(shareOutcomeLabel(o)),
                              );
                            }}
                            style={{
                              padding: '10px 14px',
                              borderRadius: 999,
                              border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                              background: 'var(--surface-2, #181d26)',
                              color: 'var(--text, #f8fafc)',
                              fontWeight: 800,
                              fontSize: 11,
                              cursor: 'pointer',
                              whiteSpace: 'nowrap',
                              minHeight: 48,
                              flexShrink: 0,
                            }}
                          >
                            📥 CSV
                          </button>
                          <button
                            onClick={() => {
                              const insightsHtml = insights
                                .map(
                                  (i) =>
                                    `<li>${i.replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[m]!)}</li>`,
                                )
                                .join('');
                              const rowsHtml = report.trends
                                .map(
                                  (t) => `
                      <tr style="border-bottom:1px solid #eee">
                        <td style="padding:6px">${t.name}</td>
                        <td style="padding:6px">${t.previousDate || '—'}</td>
                        <td style="padding:6px">${t.previousValue ?? '—'}</td>
                        <td style="padding:6px">${t.currentDate}</td>
                        <td style="padding:6px">${t.currentValue} ${t.unit}</td>
                        <td style="padding:6px">${t.absoluteChange !== null ? (t.absoluteChange > 0 ? '+' : '') + t.absoluteChange.toFixed(1) : '—'}</td>
                        <td style="padding:6px">${t.percentChange !== null ? (t.percentChange > 0 ? '+' : '') + t.percentChange.toFixed(0) + '%' : '—'}</td>
                        <td style="padding:6px">${t.direction}</td>
                        <td style="padding:6px">${t.significance}</td>
                      </tr>
                    `,
                                )
                                .join('');
                              const html = `<!DOCTYPE html><html><head><title>Lab Trends ${localIsoDate()}</title>
                      <style>body{font-family:Arial,sans-serif;padding:24px;color:#222}h1{color:#00c97f}table{border-collapse:collapse;width:100%;margin-top:12px}th{background:#00c97f;color:#fff;padding:8px;text-align:left}ul{margin-top:8px;padding-left:20px}li{margin:4px 0}</style>
                      </head><body>
                      <h1>📈 Lab Trends Report</h1>
                      <p><b>Date:</b> ${new Date().toLocaleDateString()} · <b>Markers:</b> ${report.trends.length} · <b>Summary:</b> ${report.summary}</p>
                      <h2>Insights</h2><ul>${insightsHtml}</ul>
                      <h2>Details</h2>
                      <table><thead><tr><th>Marker</th><th>Prev Date</th><th>Prev Value</th><th>Current Date</th><th>Current Value</th><th>Δ Abs</th><th>Δ %</th><th>Dir</th><th>Significance</th></tr></thead>
                      <tbody>${rowsHtml}</tbody></table>
                      <p style="margin-top:24px;font-size:11;color:#888">Generated by BioStackAI · ${new Date().toLocaleString()}</p>
                      </body></html>`;
                              void printHtmlApk(
                                html,
                                `lab-trends-${localIsoDate()}.html`,
                                `${report.summary}\n${insights.join('\n')}`,
                              ).then((o) => flashShare(shareOutcomeLabel(o)));
                            }}
                            style={{
                              padding: '10px 14px',
                              borderRadius: 999,
                              border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                              background: 'var(--surface-2, #181d26)',
                              color: 'var(--text, #f8fafc)',
                              fontWeight: 800,
                              fontSize: 11,
                              cursor: 'pointer',
                              whiteSpace: 'nowrap',
                              minHeight: 48,
                              flexShrink: 0,
                            }}
                          >
                            🖨 Print
                          </button>
                        </div>
                      )}
                      {insights.length > 0 && (
                        <div style={{ marginBottom: 12, display: 'grid', gap: 4 }}>
                          {insights.map((insight, i) => (
                            <div
                              key={i}
                              style={{
                                padding: '6px 10px',
                                borderRadius: 8,
                                background: 'rgba(var(--labs-accent-rgb, 0,230,138),0.06)',
                                border: '1px solid rgba(var(--labs-accent-rgb, 0,230,138),0.12)',
                                fontSize: 10,
                                color: 'var(--text)',
                                lineHeight: 1.4,
                              }}
                            >
                              {insight}
                            </div>
                          ))}
                        </div>
                      )}
                      {recommendations.length > 0 && (
                        <div style={{ marginBottom: 12 }}>
                          <div style={{ fontSize: 11, fontWeight: 700, color: '#f97316', marginBottom: 6 }}>
                            💊 Рекомендации по коррекции
                          </div>
                          {recommendations.map(({ trend, corrections }) => (
                            <div
                              key={trend.code}
                              style={{
                                padding: '8px 10px',
                                borderRadius: 10,
                                background: 'rgba(249,115,22,0.08)',
                                border: '1px solid rgba(249,115,22,0.16)',
                                fontSize: 11,
                                color: 'var(--text, #f8fafc)',
                                marginBottom: 6,
                                lineHeight: 1.5,
                              }}
                            >
                              <b>{trend.name}</b>{' '}
                              {trend.direction === 'up' ? '↑' : trend.direction === 'down' ? '↓' : '≈'}{' '}
                              {trend.absoluteChange?.toFixed(1)} — поддержать: {corrections.join(', ')}
                            </div>
                          ))}
                        </div>
                      )}
                      {chartTrends.length > 0 && (
                        <div style={{ marginBottom: 12 }}>
                          <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text)', marginBottom: 6 }}>
                            📉 График изменений
                          </div>
                          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 6 }}>
                            {filtered
                              .filter((t) => t.points.length >= 2)
                              .map((t) => {
                                const palette = [
                                  'var(--labs-accent, #00e68a)',
                                  '#3b82f6',
                                  '#f97316',
                                  '#a855f7',
                                  '#ef4444',
                                  '#eab308',
                                  '#14b8a6',
                                  '#ec4899',
                                ];
                                const color = palette[report.trends.indexOf(t) % palette.length];
                                const isVisible = visibleTrends.size === 0 || visibleTrends.has(t.code);
                                return (
                                  <button
                                    key={t.code}
                                    onClick={() => toggleTrend(t.code)}
                                    aria-pressed={isVisible}
                                    style={{
                                      padding: '8px 12px',
                                      borderRadius: 999,
                                      fontSize: 11,
                                      fontWeight: 800,
                                      cursor: 'pointer',
                                      whiteSpace: 'nowrap',
                                      minHeight: 48,
                                      flexShrink: 0,
                                      background: isVisible ? color + '26' : 'var(--surface-2, #181d26)',
                                      color: isVisible ? color : 'var(--text, #f8fafc)',
                                      border: isVisible
                                        ? `1px solid ${color + '55'}`
                                        : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                      opacity: isVisible ? 1 : 0.6,
                                    }}
                                  >
                                    {t.name}
                                  </button>
                                );
                              })}
                          </div>
                          <div style={{ overflowX: 'auto', paddingBottom: 4 }}>
                            <svg
                              width={Math.max(320, chartTrends.length * 90)}
                              height={180}
                              viewBox={`0 0 ${Math.max(320, chartTrends.length * 90)} 180`}
                              style={{ width: '100%', height: 'auto', display: 'block' }}
                            >
                              <rect x="0" y="0" width="100%" height="100%" fill="rgba(255,255,255,0.02)" rx="6" />
                              {(() => {
                                if (chartTrends.length === 0) return null;
                                const allDates = new Set<string>();
                                chartTrends.forEach((t) => t.points.forEach((p) => allDates.add(p.date)));
                                const dates = Array.from(allDates).sort();
                                const pad = { left: 40, right: 10, top: 10, bottom: 24 };
                                const w = Math.max(320, chartTrends.length * 90) - pad.left - pad.right;
                                const h = 180 - pad.top - pad.bottom;
                                const xStep = w / Math.max(1, dates.length - 1);
                                const palette = [
                                  'var(--labs-accent, #00e68a)',
                                  '#3b82f6',
                                  '#f97316',
                                  '#a855f7',
                                  '#ef4444',
                                  '#eab308',
                                  '#14b8a6',
                                  '#ec4899',
                                ];
                                return (
                                  <g transform={`translate(${pad.left},${pad.top})`}>
                                    {[0, 0.25, 0.5, 0.75, 1].map((f) => {
                                      const y = h - f * h;
                                      return (
                                        <g key={f}>
                                          <line
                                            x1="0"
                                            y1={y}
                                            x2={w}
                                            y2={y}
                                            stroke="rgba(255,255,255,0.04)"
                                            strokeWidth="0.5"
                                          />
                                        </g>
                                      );
                                    })}
                                    {chartTrends.map((trend, ti) => {
                                      const vals = trend.points.map((p) => p.value);
                                      const min = Math.min(...vals);
                                      const max = Math.max(...vals);
                                      const range = max - min || 1;
                                      const points = trend.points
                                        .map((p, i) => {
                                          const dateIdx = dates.indexOf(p.date);
                                          const x = dateIdx * xStep;
                                          const y = h - ((p.value - min) / range) * (h - 4) - 2;
                                          return `${x},${y}`;
                                        })
                                        .join(' ');
                                      const color = palette[report.trends.indexOf(trend) % palette.length];
                                      return (
                                        <g key={trend.code}>
                                          {/* Проход 146: линия через обрезанную точку условна — пунктир. */}
                                          <polyline
                                            fill="none"
                                            stroke={color}
                                            strokeWidth="2"
                                            points={points}
                                            vectorEffect="non-scaling-stroke"
                                            opacity="0.9"
                                            strokeDasharray={trendSparklineDash(trend.points.map((p) => p.bound))}
                                          />
                                          {trend.points.map((p, i) => {
                                            const dateIdx = dates.indexOf(p.date);
                                            const x = dateIdx * xStep;
                                            const y = h - ((p.value - min) / range) * (h - 4) - 2;
                                            // Проход 146: обрезанная точка — пунктирное кольцо, а
                                            // не залитая точка измерения (см. lab-trend-visuals).
                                            return (
                                              <circle
                                                key={i}
                                                cx={x}
                                                cy={y}
                                                r="4"
                                                {...trendPointStyle(p.bound, color)}
                                                onMouseEnter={() =>
                                                  setHoveredTrendPoint({
                                                    code: trend.code,
                                                    date: p.date,
                                                    value: p.value,
                                                    bound: p.bound,
                                                    x: pad.left + x,
                                                    y: pad.top + y,
                                                  })
                                                }
                                                onMouseLeave={() => setHoveredTrendPoint(null)}
                                                style={{ cursor: 'pointer' }}
                                              />
                                            );
                                          })}
                                        </g>
                                      );
                                    })}
                                    {dates.map((d, i) => (
                                      <text
                                        key={i}
                                        x={i * xStep}
                                        y={h + 14}
                                        fill="var(--text, #f8fafc)"
                                        fontSize="7"
                                        textAnchor="middle"
                                      >
                                        {d.slice(5)}
                                      </text>
                                    ))}
                                  </g>
                                );
                              })()}
                            </svg>
                            {hoveredTrendPoint && (
                              <div
                                style={{
                                  position: 'fixed',
                                  left: Math.min(
                                    hoveredTrendPoint.x + 8,
                                    Math.max(8, (typeof window !== 'undefined' ? window.innerWidth : 360) - 132),
                                  ),
                                  top: Math.max(8, hoveredTrendPoint.y - 32),
                                  maxWidth: '70vw',
                                  whiteSpace: 'nowrap',
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                  background: 'rgba(0,0,0,0.88)',
                                  color: 'var(--text, #f8fafc)',
                                  padding: '6px 10px',
                                  borderRadius: 8,
                                  fontSize: 12,
                                  fontWeight: 700,
                                  pointerEvents: 'none',
                                  zIndex: 1000,
                                  border: '1px solid rgba(255,255,255,0.15)',
                                }}
                              >
                                {hoveredTrendPoint.date.slice(5)}:{' '}
                                {labValueLabel(hoveredTrendPoint.value, hoveredTrendPoint.bound)}
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                      {report.worsened.length > 0 && (
                        <div style={{ marginBottom: 10 }}>
                          <div style={{ fontSize: 11, fontWeight: 700, color: '#ef4444', marginBottom: 6 }}>
                            ⚠️ Ухудшения
                          </div>
                          {report.worsened.slice(0, 10).map((t) => (
                            <TrendRow key={t.code} trend={t} />
                          ))}
                        </div>
                      )}
                      {report.improved.length > 0 && (
                        <div style={{ marginBottom: 10 }}>
                          <div style={{ fontSize: 11, fontWeight: 700, color: '#22c55e', marginBottom: 6 }}>
                            ✅ Улучшения
                          </div>
                          {report.improved.slice(0, 10).map((t) => (
                            <TrendRow key={t.code} trend={t} />
                          ))}
                        </div>
                      )}
                      {report.trends.length === 0 && (
                        <div style={{ textAlign: 'center', padding: 30, fontSize: 10, color: 'var(--text, #f8fafc)' }}>
                          Загрузите 2+ анализа для сравнения
                        </div>
                      )}
                      <div style={{ marginTop: 10 }}>
                        <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text)', marginBottom: 6 }}>
                          📋 Все маркеры
                        </div>
                        {report.trends.map((t) => (
                          <TrendRow key={t.code} trend={t} />
                        ))}
                      </div>
                    </div>
                  );
                })()}

              {/* ≡≡≡ CATALOG TAB — unified: system groups + input + save + investigations ≡≡≡ */}
              {/* ≡≡≡ CATALOG TAB — unified: catalog + schedule + problem panels ≡≡≡ */}
              {mainTab === 'lab' && subTab === 'catalog' && (
                <div>
                  {/* Catalog sub-view switcher — TOP APK 44px */}
                  <div
                    className="labs-filter-row"
                    style={{
                      display: 'flex',
                      gap: 8,
                      overflowX: 'auto',
                      padding: '2px 2px 8px',
                      scrollbarWidth: 'none',
                    }}
                  >
                    {[
                      { id: 'catalog' as const, label: 'Каталог', icon: '📖' },
                      { id: 'schedule' as const, label: 'График сдачи', icon: '📅' },
                      { id: 'problems' as const, label: 'По проблеме', icon: '🔍' },
                    ].map((v) => {
                      const active = catalogView === v.id;
                      return (
                        <button
                          key={v.id}
                          onClick={() => setCatalogView(v.id)}
                          aria-pressed={active}
                          style={{
                            padding: '10px 16px',
                            borderRadius: 999,
                            fontSize: 12,
                            fontWeight: 800,
                            whiteSpace: 'nowrap',
                            cursor: 'pointer',
                            transition: 'all 0.2s',
                            flexShrink: 0,
                            minHeight: 48,
                            background: active
                              ? `var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))`
                              : 'var(--surface-2, #181d26)',
                            color: active
                              ? 'var(--accent-contrast, #06281c)'
                              : 'var(--text-dim, rgba(248,250,252,0.68))',
                            border: active
                              ? '1px solid transparent'
                              : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                            boxShadow: active ? 'none' : 'none',
                          }}
                        >
                          {v.icon} {v.label}
                        </button>
                      );
                    })}
                  </div>

                  {catalogView === 'catalog' && (
                    <LabsCatalogTab
                      labs={labs}
                      selectedPhase={selectedPhase}
                      onPhaseChange={handlePhaseChange}
                      tick={tick}
                      sex={profileSex as 'male' | 'female'}
                    />
                  )}

                  {catalogView === 'schedule' && (
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 0' }}>
                        <span style={{ fontSize: 18 }}>📅</span>
                        <span style={{ fontSize: 15, fontWeight: 700 }}>График сдачи анализов</span>
                      </div>
                      <div
                        style={{ display: 'flex', gap: 3, overflowX: 'auto', marginBottom: 10, scrollbarWidth: 'none' }}
                      >
                        {Object.entries(PHASE_LABELS).map(([key, label]) => (
                          <button
                            key={key}
                            onClick={() => handlePhaseChange(key)}
                            aria-pressed={selectedPhase === key}
                            style={{
                              padding: '10px 14px',
                              borderRadius: 999,
                              fontSize: 12,
                              fontWeight: 800,
                              whiteSpace: 'nowrap',
                              cursor: 'pointer',
                              minHeight: 48,
                              background:
                                selectedPhase === key
                                  ? 'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))'
                                  : 'var(--surface-2, #181d26)',
                              color:
                                selectedPhase === key
                                  ? 'var(--accent-contrast, #06281c)'
                                  : 'var(--text-dim, rgba(248,250,252,0.68))',
                              border:
                                selectedPhase === key
                                  ? '1px solid transparent'
                                  : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                              boxShadow: selectedPhase === key ? 'none' : 'none',
                            }}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                      <div className="card" style={{ ...LABS_CARD, borderLeft: `3px solid ${LABS_ACCENT}` }}>
                        <div
                          style={{
                            fontSize: 14,
                            fontWeight: 800,
                            color: 'var(--text, #f8fafc)',
                            marginBottom: 6,
                            borderLeft: `3px solid ${LABS_ACCENT}`,
                            paddingLeft: 10,
                          }}
                        >
                          📋 План сдачи: {PHASE_LABELS[selectedPhase]}
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)', marginBottom: 10, lineHeight: 1.6 }}>
                          {(() => {
                            const phases: Record<string, string> = {
                              baseline: `Перед началом курса — полный базовый скрининг (${ruCount(requiredLabs.length, RU_MARKERS)}, включая ОАМ)`,
                              on_cycle: `Каждые 4 недели на курсе — контроль печени, липидов, гормонов и ОАМ (${ruCount(requiredLabs.length, RU_MARKERS)})`,
                              bridge: 'Между курсами — восстановительный мониторинг (30 маркеров)',
                              pct: 'Послекурсовая терапия — контроль восстановления оси HPG (29 маркеров)',
                              post_pct: 'Через 4-6 недель после ПКТ — финальная проверка (32 маркера)',
                            };
                            return phases[selectedPhase] || 'Следуйте рекомендованному графику';
                          })()}
                        </div>
                        <div style={{ display: 'grid', gap: 8 }}>
                          {Object.entries(labsBySystem).map(([system, codes]) => {
                            const submitted = codes.filter((c) => submittedCodes.has(c.toUpperCase())).length;
                            const total = codes.length;
                            const pct = total > 0 ? Math.round((submitted / total) * 100) : 0;
                            return (
                              <div
                                key={system}
                                style={{
                                  padding: 12,
                                  borderRadius: 14,
                                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                  background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                                }}
                              >
                                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                                  <div
                                    style={{
                                      width: 10,
                                      height: 10,
                                      borderRadius: '50%',
                                      background: sysColors[system] || '#6b7280',
                                      flexShrink: 0,
                                    }}
                                  />
                                  <span style={{ fontSize: 13, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>
                                    {sysLabels[system] || system}
                                  </span>
                                  <span
                                    style={{
                                      fontSize: 11,
                                      color: 'var(--text, #f8fafc)',
                                      marginLeft: 'auto',
                                      fontWeight: 700,
                                      fontVariantNumeric: 'tabular-nums',
                                    }}
                                  >
                                    {submitted}/{total} · {pct}%
                                  </span>
                                </div>
                                <div
                                  style={{
                                    height: 8,
                                    background: 'var(--surface-2, #181d26)',
                                    borderRadius: 999,
                                    overflow: 'hidden',
                                  }}
                                >
                                  <div
                                    style={{
                                      width: `${pct}%`,
                                      height: '100%',
                                      background: pct === 100 ? 'var(--accent)' : pct > 50 ? '#eab308' : '#f97316',
                                      borderRadius: 999,
                                      transition: 'width 0.4s',
                                    }}
                                  />
                                </div>
                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                                  {codes.map((code) => {
                                    const info = ucumInfo(code);
                                    const done = submittedCodes.has(code.toUpperCase());
                                    return (
                                      <span
                                        key={code}
                                        style={{
                                          fontSize: 11,
                                          fontWeight: 700,
                                          padding: '6px 10px',
                                          borderRadius: 999,
                                          background: done
                                            ? 'rgba(var(--labs-accent-rgb, 0,230,138),0.12)'
                                            : 'rgba(239,68,68,0.10)',
                                          color: done ? 'var(--accent)' : '#ef4444',
                                          border: `1px solid ${done ? 'rgba(var(--labs-accent-rgb, 0,230,138),0.22)' : 'rgba(239,68,68,0.20)'}`,
                                        }}
                                      >
                                        {done ? '✓' : '○'} {info?.name || code}
                                      </span>
                                    );
                                  })}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                        {missingLabs.length > 0 && (
                          <div
                            style={{
                              marginTop: 10,
                              padding: '12px 12px',
                              borderRadius: 14,
                              background: 'rgba(239,68,68,0.08)',
                              border: '1px solid rgba(239,68,68,0.20)',
                            }}
                          >
                            <div style={{ fontSize: 13, fontWeight: 800, color: '#ef4444', marginBottom: 4 }}>
                              ⚠️ Не сдано ({missingLabs.length})
                            </div>
                            <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)', lineHeight: 1.6 }}>
                              {missingLabs.slice(0, 15).join(', ')}
                              {missingLabs.length > 15 ? ` +${missingLabs.length - 15}` : ''}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {catalogView === 'problems' && (
                    <LabsProblemPanelsTab
                      sex={profileSex === 'male' || profileSex === 'female' ? profileSex : undefined}
                    />
                  )}

                  {catalogView !== 'catalog' && catalogView !== 'schedule' && catalogView !== 'problems' && (
                    <LabsCatalogTab
                      labs={labs}
                      selectedPhase={selectedPhase}
                      onPhaseChange={handlePhaseChange}
                      tick={tick}
                      sex={profileSex as 'male' | 'female'}
                    />
                  )}
                </div>
              )}
            </>
          )}
          {/* ≡≡≡ RISKS & INDICES TAB ≡≡≡ */}
          {mainTab === 'risks' &&
            (() => {
              const r = labAnalysisResult;
              // Проход 153: ASI/HMI/CR — одна формула (`computeHealthIndices`) на этот
              // экран и на «Риск»; неизмеренный показатель — «Нет данных», а не оценка
              // по подставленным нормам (раньше HMI здесь был просто `liverStress`, а на
              // экране «Риск» — другая формула; теперь числа не расходятся).
              const health = r ? computeHealthIndices(r) : null;
              const ASI = health?.asi ?? null;
              const HMI = health?.hmi ?? null;
              const CR = health?.cr ?? null;
              const statusColor = (val: number, invert: boolean) => {
                if (!invert) {
                  if (val <= 30) return '#22c55e';
                  if (val <= 60) return '#eab308';
                  return '#ef4444';
                }
                if (val >= 70) return '#22c55e';
                if (val >= 40) return '#eab308';
                return '#ef4444';
              };
              const statusLabel = (val: number, invert: boolean) => {
                if (!invert) {
                  if (val <= 30) return 'Норма';
                  if (val <= 60) return 'Внимание';
                  return 'Опасность';
                }
                if (val >= 70) return 'Хорошо';
                if (val >= 40) return 'Умеренно';
                return 'Низкий';
              };
              const indexEntries = Object.entries(labIndexDetails).map(([key, detail]) => ({
                key,
                label: detail.label,
                // Проход 149: индекс без измеренных маркеров — не «0%» (это читалось как
                // «в норме»), а «нет данных»; частичный индекс говорит, сколько маркеров
                // вошло в расчёт.
                value: detail.value === null ? null : Math.round(detail.value * 100),
                measured: detail.measured,
                total: detail.total,
              }));
              const verifLabMap: Record<string, number> = tzLabValues;
              return (
                <div>
                  <div
                    className="labs-filter-row"
                    style={{
                      display: 'flex',
                      gap: 8,
                      overflowX: 'auto',
                      padding: '2px 2px 8px',
                      scrollbarWidth: 'none',
                      alignItems: 'center',
                    }}
                  >
                    {(['risks', 'verification'] as const).map((v) => {
                      const active = risksView === v;
                      return (
                        <button
                          key={v}
                          onClick={() => setRisksView(v)}
                          aria-pressed={active}
                          style={{
                            padding: '10px 16px',
                            borderRadius: 999,
                            fontSize: 12,
                            fontWeight: 800,
                            whiteSpace: 'nowrap',
                            cursor: 'pointer',
                            transition: 'all 0.2s',
                            flexShrink: 0,
                            minHeight: 48,
                            background: active
                              ? `var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))`
                              : 'var(--surface-2, #181d26)',
                            color: active
                              ? 'var(--accent-contrast, #06281c)'
                              : 'var(--text-dim, rgba(248,250,252,0.68))',
                            border: active
                              ? '1px solid transparent'
                              : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                            boxShadow: active ? 'none' : 'none',
                          }}
                        >
                          {v === 'risks' ? '⚠️ Риски и индексы' : '🔬 Верификация рисков'}
                        </button>
                      );
                    })}
                  </div>
                  {risksView === 'verification' ? (
                    <RiskVerificationList labMap={verifLabMap} result={tzSpecResult} />
                  ) : (
                    <div>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 10,
                          borderLeft: `3px solid ${LABS_ACCENT}`,
                          paddingLeft: 10,
                          margin: '12px 0 10px',
                        }}
                      >
                        <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>
                          ⚠️ Риски и индексы здоровья
                        </div>
                      </div>

                      {/* Labs Score Card (TZ Pipeline) — P0 fix: все маркеры фазы (lowercase id), а не поля 1 точки */}
                      <LabsScoreCard
                        markers={currentLabs
                          .map((l) => ({ id: (l.code || '').toLowerCase(), value: Number(l.value) }))
                          .filter((m) => m.id && isFinite(m.value))}
                        weight={(linked.profile?.settings as any)?.personal?.weight || 80}
                        age={(linked.profile?.settings as any)?.personal?.age || 30}
                        sex={(linked.profile?.settings as any)?.personal?.sex || 'male'}
                      />

                      {/* Lab-Pharma Risks */}
                      <div className="card" style={{ padding: 0, overflow: 'hidden', marginBottom: 8 }}>
                        <button
                          onClick={() => setRiskSections((s) => ({ ...s, pharma: !s.pharma }))}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 8,
                            width: '100%',
                            padding: '12px 14px',
                            cursor: 'pointer',
                            textAlign: 'left',
                            background: 'transparent',
                            border: 'none',
                            color: 'var(--text)',
                            fontSize: 12,
                            fontWeight: 700,
                          }}
                        >
                          <span
                            style={{
                              fontSize: 12,
                              transition: 'transform 0.2s',
                              transform: riskSections.pharma ? 'rotate(90deg)' : 'rotate(0deg)',
                            }}
                          >
                            ▶
                          </span>
                          🧬 Лабораторно-фармацевтические риски
                        </button>
                        {riskSections.pharma && (
                          <div style={{ padding: '0 12px 12px' }}>
                            {labPharmaAlerts.length > 0 ? (
                              <div style={{ display: 'grid', gap: 8 }}>
                                {labPharmaAlerts.map((a, i) => (
                                  <div
                                    key={i}
                                    style={{
                                      fontSize: 12,
                                      padding: '12px 12px',
                                      borderRadius: 14,
                                      minHeight: 64,
                                      background:
                                        a.severity === 'critical'
                                          ? 'rgba(239,68,68,0.10)'
                                          : a.severity === 'high'
                                            ? 'rgba(245,158,11,0.10)'
                                            : 'var(--surface-2, #181d26)',
                                      border:
                                        a.severity === 'critical'
                                          ? '1px solid rgba(239,68,68,0.30)'
                                          : a.severity === 'high'
                                            ? '1px solid rgba(245,158,11,0.30)'
                                            : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                      borderLeft: `3px solid ${a.severity === 'critical' ? '#ef4444' : a.severity === 'high' ? '#f59e0b' : LABS_ACCENT}`,
                                    }}
                                  >
                                    <div
                                      style={{
                                        display: 'flex',
                                        justifyContent: 'space-between',
                                        alignItems: 'center',
                                        gap: 8,
                                        marginBottom: 4,
                                      }}
                                    >
                                      <span
                                        style={{
                                          fontWeight: 800,
                                          fontSize: 13,
                                          color:
                                            a.severity === 'critical'
                                              ? '#ef4444'
                                              : a.severity === 'high'
                                                ? '#f59e0b'
                                                : 'var(--text, #f8fafc)',
                                        }}
                                      >
                                        {a.marker}{' '}
                                        {a.actualStatus === 'high' ? '↑' : a.actualStatus === 'low' ? '↓' : ''}{' '}
                                        {a.value}
                                        {a.unit}
                                      </span>
                                      <span
                                        style={{
                                          fontSize: 10,
                                          padding: '3px 8px',
                                          borderRadius: 999,
                                          fontWeight: 800,
                                          background:
                                            a.severity === 'critical'
                                              ? '#ef4444'
                                              : a.severity === 'high'
                                                ? '#f59e0b'
                                                : '#22c55e',
                                          color:
                                            a.severity === 'critical' || a.severity === 'high'
                                              ? '#fff'
                                              : 'var(--accent-contrast, #06281c)',
                                          flexShrink: 0,
                                        }}
                                      >
                                        {a.severity === 'critical' ? 'КРИТ' : a.severity === 'high' ? 'ВЫСОК' : 'МОНИТ'}
                                      </span>
                                    </div>
                                    <div style={{ color: 'var(--text, #f8fafc)', fontSize: 12, lineHeight: 1.5 }}>
                                      {(a.drugCause || [])
                                        .map((id: string) => {
                                          const p = PHARMA_DB[id];
                                          return p?.name || id.replace(/_/g, ' ');
                                        })
                                        .join(', ')}{' '}
                                      — {a.recommendation}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <div
                                style={{
                                  fontSize: 10,
                                  color: 'var(--text, #f8fafc)',
                                  textAlign: 'center',
                                  padding: '12px 0',
                                }}
                              >
                                {hasLabs
                                  ? 'Связи анализов с препаратами не обнаружены'
                                  : 'Введите анализы для расчёта рисков'}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                      <div className="card" style={{ padding: 0, overflow: 'hidden', marginBottom: 8 }}>
                        <button
                          onClick={() => setRiskSections((s) => ({ ...s, indices: !s.indices }))}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 8,
                            width: '100%',
                            padding: '12px 14px',
                            cursor: 'pointer',
                            textAlign: 'left',
                            background: 'transparent',
                            border: 'none',
                            color: 'var(--text)',
                            fontSize: 12,
                            fontWeight: 700,
                          }}
                        >
                          <span
                            style={{
                              fontSize: 12,
                              transition: 'transform 0.2s',
                              transform: riskSections.indices ? 'rotate(90deg)' : 'rotate(0deg)',
                            }}
                          >
                            ▶
                          </span>
                          📊 Композитные индексы здоровья
                        </button>
                        {riskSections.indices && (
                          <div style={{ padding: '0 12px 12px' }}>
                            <div style={{ display: 'grid', gap: 8 }}>
                              {[
                                // Проход 207: подпись «индекс приложения» — веса композита
                                // эвристические (`ASI_WEIGHTS`/`HMI_WEIGHTS`/`CR_WEIGHTS`),
                                // клинической шкалы за процентом нет.
                                {
                                  label: 'ASI (Анаболический синтез)',
                                  desc: 'Способность к анаболизму · индекс приложения',
                                  val: ASI,
                                  inv: true,
                                },
                                {
                                  label: 'HMI (Гепатический метаболизм)',
                                  desc: 'Стресс печени · индекс приложения',
                                  val: HMI,
                                  inv: false,
                                },
                                {
                                  label: 'CR (Кардиориск)',
                                  desc: 'Липиды + воспаление · индекс приложения',
                                  val: CR,
                                  inv: false,
                                },
                              ].map((item) => (
                                <div
                                  key={item.label}
                                  style={{
                                    padding: 12,
                                    borderRadius: 14,
                                    minHeight: 72,
                                    background:
                                      item.val !== null
                                        ? `rgba(${item.inv ? (item.val >= 70 ? '34,197,94' : item.val >= 40 ? '234,179,8' : '239,68,68') : item.val <= 30 ? '34,197,94' : item.val <= 60 ? '234,179,8' : '239,68,68'},0.08)`
                                        : 'var(--surface-2, #181d26)',
                                    border:
                                      item.val !== null
                                        ? `1px solid rgba(${item.inv ? (item.val >= 70 ? '34,197,94' : item.val >= 40 ? '234,179,8' : '239,68,68') : item.val <= 30 ? '34,197,94' : item.val <= 60 ? '234,179,8' : '239,68,68'},0.25)`
                                        : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                  }}
                                >
                                  <div
                                    style={{
                                      display: 'flex',
                                      justifyContent: 'space-between',
                                      alignItems: 'center',
                                      gap: 10,
                                    }}
                                  >
                                    <div style={{ flex: 1, minWidth: 0 }}>
                                      <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>
                                        {item.label}
                                      </div>
                                      <div
                                        style={{
                                          fontSize: 12,
                                          color: 'var(--text, #f8fafc)',
                                          marginTop: 2,
                                          lineHeight: 1.4,
                                        }}
                                      >
                                        {item.desc}
                                      </div>
                                    </div>
                                    <div style={{ textAlign: 'right', flexShrink: 0, minWidth: 64 }}>
                                      {item.val !== null ? (
                                        <>
                                          <div
                                            style={{
                                              fontSize: 24,
                                              fontWeight: 900,
                                              color: statusColor(item.val, item.inv),
                                              fontVariantNumeric: 'tabular-nums',
                                              lineHeight: 1,
                                            }}
                                          >
                                            {item.val}%
                                          </div>
                                          <div
                                            style={{
                                              fontSize: 11,
                                              color: statusColor(item.val, item.inv),
                                              fontWeight: 800,
                                              marginTop: 2,
                                            }}
                                          >
                                            {statusLabel(item.val, item.inv)}
                                          </div>
                                        </>
                                      ) : (
                                        <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)' }}>Нет данных</div>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              ))}
                              {indexEntries.length > 0 && (
                                <div
                                  style={{
                                    display: 'grid',
                                    gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
                                    gap: 6,
                                    marginTop: 4,
                                  }}
                                >
                                  {indexEntries.map((d) => (
                                    <div
                                      key={d.key}
                                      data-lab-index={d.key}
                                      data-lab-index-null={d.value === null ? 'yes' : undefined}
                                      data-lab-index-partial={
                                        d.value !== null && d.measured < d.total
                                          ? `${d.measured}/${d.total}`
                                          : undefined
                                      }
                                      style={{
                                        padding: '10px 10px',
                                        borderRadius: 12,
                                        background: 'var(--surface-2, #181d26)',
                                        border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                        display: 'flex',
                                        justifyContent: 'space-between',
                                        alignItems: 'center',
                                        gap: 6,
                                        minHeight: 48,
                                      }}
                                    >
                                      <span style={{ fontSize: 12, color: 'var(--text, #f8fafc)', fontWeight: 600 }}>
                                        {d.label}
                                      </span>
                                      {d.value === null ? (
                                        <span
                                          style={{ fontSize: 11, color: 'rgba(255,255,255,0.62)', fontWeight: 700 }}
                                        >
                                          нет данных
                                        </span>
                                      ) : (
                                        <span
                                          style={{
                                            fontWeight: 800,
                                            fontSize: 13,
                                            color: getRiskColor(d.value),
                                            minWidth: 28,
                                            textAlign: 'right',
                                            fontVariantNumeric: 'tabular-nums',
                                          }}
                                        >
                                          {d.value}%
                                          {d.measured < d.total ? (
                                            <span
                                              style={{ fontSize: 10, color: 'rgba(255,255,255,0.6)', fontWeight: 700 }}
                                            >
                                              {' '}
                                              · {d.measured}/{d.total}
                                            </span>
                                          ) : null}
                                        </span>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          </div>
                        )}
                      </div>

                      {/* System Risks */}
                      <div className="card" style={{ padding: 0, overflow: 'hidden', marginBottom: 8 }}>
                        <button
                          onClick={() => setRiskSections((s) => ({ ...s, systems: !s.systems }))}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 8,
                            width: '100%',
                            padding: '12px 14px',
                            cursor: 'pointer',
                            textAlign: 'left',
                            background: 'transparent',
                            border: 'none',
                            color: 'var(--text)',
                            fontSize: 12,
                            fontWeight: 700,
                          }}
                        >
                          <span
                            style={{
                              fontSize: 12,
                              transition: 'transform 0.2s',
                              transform: riskSections.systems ? 'rotate(90deg)' : 'rotate(0deg)',
                            }}
                          >
                            ▶
                          </span>
                          ⚠️ Риски по системам организма
                        </button>
                        {riskSections.systems && (
                          <div style={{ padding: '0 12px 12px' }}>
                            {labRisks && Object.values(labRisks.systemBreakdown).some((v) => v.net > 0) ? (
                              <div style={{ display: 'grid', gap: 8 }}>
                                {Object.entries(labRisks.systemBreakdown)
                                  .filter(([_, v]) => v.net > 0)
                                  .sort(([_, a], [__, b]) => b.net - a.net)
                                  .map(([sys, val]) => {
                                    const level =
                                      val.net <= 25
                                        ? 'low'
                                        : val.net <= 50
                                          ? 'medium'
                                          : val.net <= 75
                                            ? 'high'
                                            : 'critical';
                                    const lc: Record<string, { bg: string; text: string; bar: string }> = {
                                      low: { bg: 'rgba(34,197,94,0.10)', text: '#22c55e', bar: '#22c55e' },
                                      medium: { bg: 'rgba(234,179,8,0.10)', text: '#eab308', bar: '#eab308' },
                                      high: { bg: 'rgba(249,115,22,0.10)', text: '#f97316', bar: '#f97316' },
                                      critical: { bg: 'rgba(239,68,68,0.10)', text: '#ef4444', bar: '#ef4444' },
                                    };
                                    const c = lc[level];
                                    return (
                                      <div
                                        key={sys}
                                        style={{
                                          display: 'flex',
                                          alignItems: 'center',
                                          gap: 10,
                                          padding: '12px 12px',
                                          borderRadius: 14,
                                          background: c.bg,
                                          border: `1px solid ${c.bg.replace('0.10', '0.22')}`,
                                          borderLeft: `3px solid ${c.bar}`,
                                          minHeight: 56,
                                        }}
                                      >
                                        <span
                                          style={{
                                            fontSize: 12,
                                            fontWeight: 800,
                                            minWidth: 72,
                                            color: 'var(--text, #f8fafc)',
                                          }}
                                        >
                                          {sysLabels[sys] || sys}
                                        </span>
                                        <div
                                          style={{
                                            flex: 1,
                                            height: 8,
                                            background: 'var(--surface-2, #181d26)',
                                            borderRadius: 999,
                                            overflow: 'hidden',
                                          }}
                                        >
                                          <div
                                            style={{
                                              width: `${Math.min(100, val.net)}%`,
                                              height: '100%',
                                              background: c.bar,
                                              borderRadius: 999,
                                              transition: 'width 0.4s ease',
                                            }}
                                          />
                                        </div>
                                        <span
                                          style={{
                                            fontSize: 14,
                                            fontWeight: 900,
                                            color: c.text,
                                            minWidth: 36,
                                            textAlign: 'right',
                                            fontVariantNumeric: 'tabular-nums',
                                          }}
                                        >
                                          {Math.round(val.net)}%
                                        </span>
                                      </div>
                                    );
                                  })}
                              </div>
                            ) : (
                              <div
                                style={{
                                  fontSize: 10,
                                  color: 'var(--text, #f8fafc)',
                                  textAlign: 'center',
                                  padding: '12px 0',
                                }}
                              >
                                {hasLabs ? 'Все системы в норме' : 'Введите анализы для расчёта рисков'}
                              </div>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Abnormal Markers */}
                      <div className="card" style={{ padding: 0, overflow: 'hidden', marginBottom: 8 }}>
                        <button
                          onClick={() => setRiskSections((s) => ({ ...s, markers: !s.markers }))}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 8,
                            width: '100%',
                            padding: '12px 14px',
                            cursor: 'pointer',
                            textAlign: 'left',
                            background: 'transparent',
                            border: 'none',
                            color: 'var(--text)',
                            fontSize: 12,
                            fontWeight: 700,
                          }}
                        >
                          <span
                            style={{
                              fontSize: 12,
                              transition: 'transform 0.2s',
                              transform: riskSections.markers ? 'rotate(90deg)' : 'rotate(0deg)',
                            }}
                          >
                            ▶
                          </span>
                          🔬 Маркеры с отклонениями
                        </button>
                        {riskSections.markers && (
                          <div style={{ padding: '0 12px 12px' }}>
                            {deviationCount > 0 && labRisks ? (
                              <div style={{ display: 'grid', gap: 8 }}>
                                {labRisks.markerDeviations.map((m) => {
                                  const isHigh = m.side === 'high';
                                  const absDev = m.deviation == null ? null : Math.abs(m.deviation);
                                  // Проход 147: у обрезанного числа процента нет — силу не
                                  // заявляем, цвет говорит только о стороне.
                                  const devLevel =
                                    absDev == null
                                      ? null
                                      : absDev <= 20
                                        ? 'low'
                                        : absDev <= 50
                                          ? 'medium'
                                          : absDev <= 100
                                            ? 'high'
                                            : 'critical';
                                  const devColors: Record<string, { bg: string; text: string }> = {
                                    low: { bg: 'rgba(34,197,94,0.08)', text: '#22c55e' },
                                    medium: { bg: 'rgba(234,179,8,0.08)', text: '#eab308' },
                                    high: { bg: 'rgba(249,115,22,0.08)', text: '#f97316' },
                                    critical: { bg: 'rgba(239,68,68,0.08)', text: '#ef4444' },
                                  };
                                  const dc = devLevel
                                    ? devColors[devLevel]
                                    : {
                                        bg: isHigh ? 'rgba(239,68,68,0.08)' : 'rgba(59,130,246,0.08)',
                                        text: isHigh ? '#ef4444' : '#3b82f6',
                                      };
                                  return (
                                    <div
                                      key={m.code + m.value}
                                      data-lab-marker-side={m.side}
                                      data-lab-marker-percent={absDev == null ? 'none' : 'yes'}
                                      style={{
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: 8,
                                        padding: '12px 12px',
                                        borderRadius: 14,
                                        background: dc.bg,
                                        border: `1px solid ${dc.bg.replace('0.08', '0.20')}`,
                                        borderLeft: `3px solid ${dc.text}`,
                                        minHeight: 56,
                                      }}
                                    >
                                      <span
                                        style={{
                                          fontSize: 10,
                                          color: 'var(--text, #f8fafc)',
                                          minWidth: 52,
                                          fontWeight: 700,
                                        }}
                                      >
                                        {sysLabels[m.system] || m.system}
                                      </span>
                                      <span
                                        style={{
                                          fontSize: 13,
                                          fontWeight: 800,
                                          flex: 1,
                                          color: 'var(--text, #f8fafc)',
                                          minWidth: 0,
                                        }}
                                      >
                                        {m.name}
                                      </span>
                                      <span
                                        style={{ fontSize: 10, color: 'var(--text, #f8fafc)', whiteSpace: 'nowrap' }}
                                      >
                                        {m.lln}–{m.uln}
                                      </span>
                                      <span
                                        style={{
                                          fontSize: 13,
                                          fontWeight: 800,
                                          color: dc.text,
                                          whiteSpace: 'nowrap',
                                          fontVariantNumeric: 'tabular-nums',
                                        }}
                                      >
                                        {labValueLabel(m.value, m.bound)}{' '}
                                        <span
                                          style={{
                                            fontSize: 10,
                                            padding: '2px 6px',
                                            borderRadius: 999,
                                            fontWeight: 800,
                                            background: dc.text + '26',
                                            color: dc.text,
                                          }}
                                        >
                                          {isHigh ? '↑' : '↓'}
                                          {absDev == null ? ' вне нормы' : `${absDev}%`}
                                        </span>
                                      </span>
                                    </div>
                                  );
                                })}
                                {labRisks.unknownCount > 0 && (
                                  <div
                                    data-lab-marker-unknown
                                    style={{ fontSize: 10, color: '#94a3b8', textAlign: 'center', padding: '4px 0' }}
                                  >
                                    Без вывода: {labRisks.unknownCount} — запись обрезана или норма неизвестна
                                  </div>
                                )}
                              </div>
                            ) : (
                              <div
                                style={{
                                  fontSize: 10,
                                  color: 'var(--text, #f8fafc)',
                                  textAlign: 'center',
                                  padding: '12px 0',
                                }}
                              >
                                {hasLabs
                                  ? labRisks && labRisks.unknownCount > 0
                                    ? `В норме: ${labRisks.normalCount} · без вывода: ${labRisks.unknownCount}`
                                    : 'Все маркеры в норме'
                                  : 'Введите анализы для просмотра отклонений'}
                              </div>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Drugs to Normalize */}
                      {deviationCount > 0 && labRisks && (
                        <div className="card" style={{ padding: 0, overflow: 'hidden', marginBottom: 8 }}>
                          <button
                            onClick={() => setRiskSections((s) => ({ ...s, normalizeDrugs: !s.normalizeDrugs }))}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: 8,
                              width: '100%',
                              padding: '12px 14px',
                              cursor: 'pointer',
                              textAlign: 'left',
                              background: 'transparent',
                              border: 'none',
                              color: 'var(--text)',
                              fontSize: 12,
                              fontWeight: 700,
                            }}
                          >
                            <span
                              style={{
                                fontSize: 12,
                                transition: 'transform 0.2s',
                                transform: riskSections.normalizeDrugs ? 'rotate(90deg)' : 'rotate(0deg)',
                              }}
                            >
                              ▶
                            </span>
                            💊 Препараты для нормализации маркеров
                          </button>
                          {riskSections.normalizeDrugs && (
                            <div style={{ padding: '0 12px 12px' }}>
                              <div style={{ display: 'grid', gap: 6 }}>
                                {labRisks.markerDeviations.slice(0, 8).map((m) => {
                                  const isHigh = m.side === 'high';
                                  const drugs = getDrugsToNormalizeMarker(m.code, isHigh).slice(0, 5);
                                  if (!drugs.length) return null;
                                  return (
                                    <div
                                      key={m.code}
                                      style={{
                                        padding: '6px 8px',
                                        borderRadius: 8,
                                        background: isHigh ? 'rgba(239,68,68,0.04)' : 'rgba(59,130,246,0.04)',
                                        border: `1px solid ${isHigh ? 'rgba(239,68,68,0.1)' : 'rgba(59,130,246,0.1)'}`,
                                      }}
                                    >
                                      <div
                                        style={{
                                          fontSize: 10,
                                          fontWeight: 700,
                                          marginBottom: 4,
                                          color: isHigh ? '#ef4444' : '#3b82f6',
                                        }}
                                      >
                                        {m.name} {isHigh ? '↑' : '↓'}{' '}
                                        {m.deviation == null ? 'вне нормы' : `${Math.abs(m.deviation)}%`} → нормализация
                                      </div>
                                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                                        {drugs.map((d, i) => (
                                          <span
                                            key={i}
                                            style={{
                                              fontSize: 11,
                                              padding: '6px 10px',
                                              borderRadius: 999,
                                              background: 'rgba(var(--labs-accent-rgb, 0,230,138),0.10)',
                                              color: LABS_ACCENT,
                                              fontWeight: 800,
                                              border: '1px solid rgba(var(--labs-accent-rgb, 0,230,138),0.22)',
                                            }}
                                          >
                                            {d.drugId} ({(d.effect.strength * 100).toFixed(0)}%)
                                          </span>
                                        ))}
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      {/* ── Механизм-ориентированная модель (ТЗ) ── */}
                      <div className="card" style={{ padding: 0, overflow: 'hidden', marginBottom: 8 }}>
                        <button
                          onClick={() => setRiskSections((s) => ({ ...s, tz: !s.tz }))}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 8,
                            width: '100%',
                            padding: '12px 14px',
                            cursor: 'pointer',
                            textAlign: 'left',
                            background: 'transparent',
                            border: 'none',
                            color: 'var(--text)',
                            fontSize: 12,
                            fontWeight: 700,
                          }}
                        >
                          <span
                            style={{
                              fontSize: 12,
                              transition: 'transform 0.2s',
                              transform: riskSections.tz ? 'rotate(90deg)' : 'rotate(0deg)',
                            }}
                          >
                            ▶
                          </span>
                          🧮 Риски (механизм-ориентированная модель ТЗ)
                        </button>
                        {riskSections.tz && (
                          <div style={{ padding: '0 12px 12px' }}>
                            {tzSpecResult ? (
                              <>
                                {/* no_data: цифры не рассчитаны — не печатаем «0% → 0%» и зелёные полосы (как в «Рисках»/3D). */}
                                {tzSpecResult.riskStatus !== 'no_data' && (
                                  <div
                                    style={{
                                      textAlign: 'center',
                                      padding: '14px 12px',
                                      borderRadius: 'var(--ath-radius, 14px)',
                                      marginBottom: 8,
                                      background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                                      border: '1px solid rgba(var(--labs-accent-rgb, 0,230,138),0.22)',
                                    }}
                                  >
                                    <div
                                      style={{
                                        fontSize: 12,
                                        color: 'var(--text, #f8fafc)',
                                        marginBottom: 6,
                                        fontWeight: 700,
                                      }}
                                    >
                                      Общий риск
                                    </div>
                                    <div
                                      style={{
                                        display: 'flex',
                                        justifyContent: 'center',
                                        gap: 12,
                                        alignItems: 'center',
                                      }}
                                    >
                                      <span
                                        style={{
                                          fontSize: 28,
                                          fontWeight: 900,
                                          color:
                                            tzSpecResult.overallRaw < 25
                                              ? '#22c55e'
                                              : tzSpecResult.overallRaw < 50
                                                ? '#eab308'
                                                : '#f97316',
                                          fontVariantNumeric: 'tabular-nums',
                                        }}
                                      >
                                        {tzSpecResult.overallRaw}%
                                      </span>
                                      <span style={{ fontSize: 18, color: 'var(--text, #f8fafc)' }}>→</span>
                                      <span
                                        style={{
                                          fontSize: 28,
                                          fontWeight: 900,
                                          color:
                                            tzSpecResult.overallAfter < 25
                                              ? '#22c55e'
                                              : tzSpecResult.overallAfter < 50
                                                ? '#eab308'
                                                : '#f97316',
                                          fontVariantNumeric: 'tabular-nums',
                                        }}
                                      >
                                        {tzSpecResult.overallAfter}%
                                      </span>
                                    </div>
                                    <div
                                      style={{
                                        fontSize: 12,
                                        fontWeight: 700,
                                        color: 'var(--text, #f8fafc)',
                                        marginTop: 4,
                                      }}
                                    >
                                      {tzSpecResult.overallCategory} · K_protect {tzSpecResult.k_protect_overall}%
                                    </div>
                                    {tzSpecResult.overallVerification !== undefined && (
                                      <div
                                        style={{
                                          fontSize: 11,
                                          marginTop: 4,
                                          color: tzSpecResult.overallVerification >= 0.5 ? '#4ade80' : '#fbbf24',
                                          lineHeight: 1.5,
                                        }}
                                      >
                                        {tzSpecResult.overallVerification >= 0.5 ? '🔬' : '⚠'} Индекс риска ·
                                        верифицировано анализами: {Math.round(tzSpecResult.overallVerification * 100)}%
                                        систем
                                        {tzSpecResult.overallVerification < 0.5 && ' — оценка по фармакологии'}
                                      </div>
                                    )}
                                    <div
                                      style={{
                                        height: 8,
                                        background: 'var(--surface-2, #181d26)',
                                        borderRadius: 999,
                                        margin: '8px 4px 0',
                                        overflow: 'hidden',
                                      }}
                                    >
                                      <div
                                        style={{
                                          height: '100%',
                                          width: `${Math.min(100, tzSpecResult.overallAfter)}%`,
                                          borderRadius: 999,
                                          background:
                                            tzSpecResult.overallAfter < 25
                                              ? '#22c55e'
                                              : tzSpecResult.overallAfter < 50
                                                ? '#eab308'
                                                : '#f97316',
                                        }}
                                      />
                                    </div>
                                  </div>
                                )}
                                {/* Честность: неполный расчёт и оценочное покрытие поддержки */}
                                {tzSpecResult.riskStatus !== 'ok' && (
                                  <div
                                    style={{
                                      padding: '10px 12px',
                                      borderRadius: 14,
                                      marginBottom: 8,
                                      background: 'rgba(239,68,68,0.08)',
                                      border: '1px solid rgba(239,68,68,0.30)',
                                    }}
                                  >
                                    <div style={{ fontSize: 12, fontWeight: 800, color: '#fca5a5', lineHeight: 1.5 }}>
                                      {tzSpecResult.riskStatus === 'no_data'
                                        ? '⛔ Риск НЕ рассчитан: препарат курса не сопоставлен механизм-модели — цифры не значат «всё хорошо».'
                                        : '⚠ Расчёт неполный: часть препаратов не смоделирована, их вклад принят за 0 — проценты занижены.'}
                                    </div>
                                    {tzSpecResult.unmodeledDrugs?.length > 0 && (
                                      <div
                                        style={{
                                          fontSize: 11,
                                          color: 'var(--text, #f8fafc)',
                                          opacity: 0.85,
                                          marginTop: 3,
                                        }}
                                      >
                                        Не учтено: {tzSpecResult.unmodeledDrugs.join(', ')}
                                      </div>
                                    )}
                                  </div>
                                )}
                                {tzSpecResult.derivedSupport?.length > 0 && (
                                  <div
                                    style={{
                                      padding: '10px 12px',
                                      borderRadius: 14,
                                      marginBottom: 8,
                                      background: 'rgba(139,92,246,0.08)',
                                      border: '1px solid rgba(139,92,246,0.28)',
                                    }}
                                  >
                                    <div style={{ fontSize: 11, fontWeight: 700, color: '#c4b5fd', lineHeight: 1.5 }}>
                                      ℹ️ Оценочное покрытие (механизмы выведены из каталога, q=C, k≤0.12):{' '}
                                      {tzSpecResult.derivedSupport.join(', ')}
                                    </div>
                                  </div>
                                )}
                                {tzSpecResult.riskStatus !== 'no_data' && (
                                  <>
                                    <div style={{ display: 'grid', gap: 8 }}>
                                      {tzSpecResult.organs.map((organ: TzSpecOrganResult) => {
                                        const cc = (v: number) =>
                                          v < 25 ? '#22c55e' : v < 50 ? '#eab308' : v < 75 ? '#f97316' : '#ef4444';
                                        return (
                                          <div
                                            key={organ.id}
                                            style={{
                                              padding: '12px 12px',
                                              borderRadius: 14,
                                              background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                                              border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                              borderLeft: `3px solid ${cc(organ.afterPercent)}`,
                                              minHeight: 56,
                                            }}
                                          >
                                            <div
                                              style={{
                                                display: 'flex',
                                                justifyContent: 'space-between',
                                                alignItems: 'center',
                                                gap: 8,
                                              }}
                                            >
                                              <span
                                                style={{ fontSize: 13, fontWeight: 800, color: 'var(--text, #f8fafc)' }}
                                              >
                                                {organ.icon} {organ.name}
                                                {organ.verification !== undefined && organ.verification < 0.5 && (
                                                  <span style={{ color: '#fbbf24', marginLeft: 4 }}>⚠</span>
                                                )}
                                              </span>
                                              <span
                                                style={{
                                                  fontSize: 13,
                                                  fontWeight: 900,
                                                  color: cc(organ.afterPercent),
                                                  fontVariantNumeric: 'tabular-nums',
                                                  whiteSpace: 'nowrap',
                                                }}
                                              >
                                                {organ.rawPercent}% → {organ.afterPercent}%
                                              </span>
                                            </div>
                                            {organ.floors && organ.floors.length > 0 && (
                                              <div
                                                style={{
                                                  marginTop: 4,
                                                  display: 'flex',
                                                  flexDirection: 'column',
                                                  gap: 2,
                                                }}
                                              >
                                                {organ.floors.map((f, i) => (
                                                  <div
                                                    key={i}
                                                    style={{ fontSize: 11, color: '#fca5a5', lineHeight: 1.5 }}
                                                  >
                                                    ⚓ {f.label}
                                                  </div>
                                                ))}
                                              </div>
                                            )}
                                            <div
                                              style={{
                                                height: 6,
                                                background: 'var(--surface-2, #181d26)',
                                                borderRadius: 999,
                                                marginTop: 6,
                                                overflow: 'hidden',
                                              }}
                                            >
                                              <div
                                                style={{
                                                  height: '100%',
                                                  width: `${Math.min(100, organ.afterPercent)}%`,
                                                  background: cc(organ.afterPercent),
                                                  borderRadius: 999,
                                                }}
                                              />
                                            </div>
                                          </div>
                                        );
                                      })}
                                    </div>
                                    <div
                                      style={{
                                        fontSize: 11,
                                        color: 'var(--text, #f8fafc)',
                                        textAlign: 'center',
                                        marginTop: 8,
                                      }}
                                    >
                                      Из фазы «{PHASE_LABELS[selectedPhase]}» · покрытие модели{' '}
                                      {Math.round(tzSpecResult.d_cov * 100)}%
                                    </div>
                                  </>
                                )}
                              </>
                            ) : (
                              <div style={{ ...LABS_CARD, textAlign: 'center', padding: 20 }}>
                                <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>
                                  {!hasLabs
                                    ? 'Введите анализы в текущей фазе'
                                    : (linked.course || []).length === 0
                                      ? 'Добавьте препараты в курс — модель считает риск препаратов, а не «риск анализов»'
                                      : 'Недостаточно данных'}
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Penalty — TOP APK */}
                      {anyNoLabs && (
                        <div
                          className="card"
                          style={{
                            padding: '12px 14px',
                            marginBottom: 8,
                            borderRadius: 14,
                            background: 'rgba(239,68,68,0.10)',
                            border: '1px solid rgba(239,68,68,0.30)',
                            borderLeft: '3px solid #ef4444',
                          }}
                        >
                          <div
                            style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}
                          >
                            <span style={{ fontSize: 13, color: 'var(--text, #f8fafc)', fontWeight: 800 }}>
                              ⚠️ Штраф за отсутствие анализов
                            </span>
                            <span
                              style={{
                                fontSize: 14,
                                fontWeight: 900,
                                color: '#ef4444',
                                fontVariantNumeric: 'tabular-nums',
                              }}
                            >
                              ×{penalty.totalMultiplier.toFixed(2)}
                            </span>
                          </div>
                        </div>
                      )}

                      {/* Required Lab Markers for MDSS + Support Calculator */}
                      <div className="card" style={{ padding: 0, overflow: 'hidden', marginBottom: 8 }}>
                        <button
                          onClick={() => setRiskSections((s) => ({ ...s, requiredLabs: !s.requiredLabs }))}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 8,
                            width: '100%',
                            padding: '12px 14px',
                            cursor: 'pointer',
                            textAlign: 'left',
                            background: 'transparent',
                            border: 'none',
                            color: 'var(--text)',
                            fontSize: 12,
                            fontWeight: 700,
                          }}
                        >
                          <span
                            style={{
                              fontSize: 12,
                              transition: 'transform 0.2s',
                              transform: riskSections.requiredLabs ? 'rotate(90deg)' : 'rotate(0deg)',
                            }}
                          >
                            ▶
                          </span>
                          📋 Требуемые анализы (MDSS + Калькулятор поддержки)
                        </button>
                        {riskSections.requiredLabs && (
                          <div style={{ padding: '0 12px 12px' }}>
                            <div
                              style={{ fontSize: 11, color: 'var(--text, #f8fafc)', marginBottom: 8, lineHeight: 1.5 }}
                            >
                              Сводка маркеров, необходимых для полного расчёта рисков MDSS, подбора поддержки и
                              лабораторных индексов.
                            </div>
                            {[
                              {
                                title: '🧬 MDSS — 14 систем',
                                icon: '🧬',
                                markers: [
                                  'Почки: KIM-1, Cystatin C, Nephrin, UACR, Creatinine, eGFR, Microalbumin',
                                  'Печень: CK-18, GLDH, GGT, Bile Acids, ALT, AST, ALP, Bilirubin',
                                  'Сердце: Galectin-3, NT-proBNP, Troponin I/T, ADMA, CK-MB',
                                  'Сосуды: ApoB, oxLDL, HDL, LDL, Lp(a), TC, TG, ApoA1',
                                  'ЦНС: Cortisol, HVA, Prolactin, BDNF, Serotonin, Dopamine',
                                  'HPTA: LH, FSH, TT, FT, Prolactin, SHBG, Inhibin B, DHEA-S',
                                  'Кровь: HCT, HGB, Ferritin, EPO, RBC, PLT',
                                  'Воспаление: hsCRP, CRP, Homocysteine, ESR, WBC, Fibrinogen',
                                  'Метаболизм: HOMA-IR, HbA1c, C-Peptide, Glucose, Insulin, TG',
                                  'GH/IGF: IGF-1, Glucose, Insulin, Cortisol',
                                  'Кости: CTX, COMP, P1NP, Osteocalcin, Ca, Vit D, PTH',
                                  'Щитовидная: TSH, FT3, FT4',
                                  'Простата: PSA, PSA Free, DHT, TT',
                                  'Кожа: DHT, TT, SHBG, Zn, Vit D',
                                ],
                              },
                              {
                                title: '💊 Калькулятор поддержки',
                                icon: '💊',
                                markers: [
                                  'Гормоны: TT, FT, E2, LH, FSH, PRL, SHBG, DHEA-S, Cortisol, Progesterone',
                                  'Биохимия: ALT, AST, GGT, ALP, Bilirubin, Creatinine, Urea, UA, GLU, TP, ALB, K, Na',
                                  'Гематология: HGB, HCT, RBC, WBC, PLT, Ferritin, Iron, TIBC',
                                  'Липиды: LDL, HDL, TG, TC, ApoA1, ApoB, Lp(a)',
                                  'Щитовидная: TSH, FT3, FT4',
                                  'Метаболизм: HOMA-IR, HbA1c, Insulin, Glucose, C-Peptide',
                                  'Воспаление: hsCRP, CRP, ESR, Fibrinogen, Homocysteine',
                                  'Маркеры: IGF-1, PSA, Vitamin D, B12, Folate, Mg, Zn, Se',
                                ],
                              },
                              {
                                title: '📊 Базовый минимум (8 маркеров)',
                                icon: '📊',
                                markers: [
                                  'ALT, AST, GGT (печень), Creatinine, eGFR (почки)',
                                  'LDL, HDL, TG (липиды), HCT, HGB (кровь)',
                                  'TT, E2, LH (гормоны), TSH (щитовидная)',
                                  'CRP (воспаление), GLU (метаболизм)',
                                ],
                              },
                            ].map((group) => (
                              <div
                                key={group.title}
                                style={{
                                  marginBottom: 8,
                                  padding: '12px 12px',
                                  borderRadius: 14,
                                  background: 'var(--surface-1, #12161d)',
                                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                  borderLeft: `3px solid ${LABS_ACCENT}`,
                                }}
                              >
                                <div
                                  style={{
                                    fontSize: 13,
                                    fontWeight: 800,
                                    color: 'var(--text, #f8fafc)',
                                    marginBottom: 6,
                                  }}
                                >
                                  {group.icon} {group.title}
                                </div>
                                {group.markers.map((m, i) => (
                                  <div
                                    key={i}
                                    style={{
                                      fontSize: 12,
                                      color: 'var(--text, #f8fafc)',
                                      lineHeight: 1.6,
                                      paddingLeft: 8,
                                    }}
                                  >
                                    • {m}
                                  </div>
                                ))}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}
        </div>
      )}
      {/* ─── BOTTOM TABS — плавающий бар с зазором 8px над дашбордом (var(--tabbar-lift), как остальные разделы) ─── */}
      {mainTab === 'lab' && (
        <div
          className="labs-bottomtabs"
          style={{
            position: 'fixed',
            bottom:
              'var(--tabbar-lift, calc(var(--nav-height, 76px) + max(env(safe-area-inset-bottom, 0px), 28px) + 18px))',
            left: 0,
            right: 0,
            zIndex: 25,
            display: 'flex',
            gap: 10,
            overflowX: 'auto',
            padding: '10px 12px calc(10px + env(safe-area-inset-bottom,0px))',
            background: 'var(--surface-1, #12161d)',
            borderTop: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
            scrollbarWidth: 'none',
            boxShadow: 'var(--ath-shadow-card, 0 1px 0 rgba(255,255,255,0.04) inset, 0 8px 24px rgba(0,0,0,0.28))',
          }}
        >
          {LAB_SUB_TABS.filter((t) => t.id !== 'hero').map((t) => {
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setSubTab(t.id)}
                aria-pressed={active}
                style={{
                  flex: '0 0 auto',
                  padding: '12px 18px',
                  borderRadius: 'var(--ath-radius-sm, 10px)',
                  fontSize: 13,
                  fontWeight: 800,
                  whiteSpace: 'nowrap',
                  cursor: 'pointer',
                  minHeight: 48,
                  background: active
                    ? 'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))'
                    : 'var(--surface-2, #181d26)',
                  color: active ? 'var(--accent-contrast, #06281c)' : 'var(--text-dim, rgba(248,250,252,0.68))',
                  border: active ? '1px solid transparent' : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  boxShadow: 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 7,
                }}
              >
                <NativeIcon name={t.icon} size={14} /> {t.label}
              </button>
            );
          })}
        </div>
      )}

      {/* OCR Import — floating bottom-sheet above nav + labs-bottomtabs */}
      {showImport && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 200,
            background: 'rgba(0,0,0,0.70)',
            display: 'flex',
            alignItems: 'flex-end',
            justifyContent: 'center',
            padding: '12px 12px calc(var(--nav-height, 76px)*2 + max(env(safe-area-inset-bottom, 0px), 28px) + 40px)',
          }}
          onClick={backdropClick}
        >
          <div
            style={{
              width: '100%',
              maxWidth: 560,
              zIndex: 201,
              background: 'var(--surface-1, #12161d)',
              border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              borderRadius: 'var(--ath-radius, 14px)',
              maxHeight: '80vh',
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
              boxShadow: 'var(--ath-shadow-card, 0 1px 0 rgba(255,255,255,0.04) inset, 0 8px 24px rgba(0,0,0,0.28))',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{
                width: 40,
                height: 4,
                borderRadius: 999,
                background: 'rgba(255,255,255,0.20)',
                margin: '10px auto 2px',
                flexShrink: 0,
              }}
            />
            <div
              style={{
                padding: '12px 16px',
                borderBottom: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 10,
                flexShrink: 0,
              }}
            >
              <span
                style={{
                  fontWeight: 800,
                  fontSize: 15,
                  color: 'var(--text, #f8fafc)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <NativeIcon name="file" size={16} /> Импорт анализов
              </span>
              <button
                onClick={cancelOcr}
                aria-label="Закрыть импорт"
                style={{
                  background: 'var(--surface-2, #181d26)',
                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  color: 'var(--text, #f8fafc)',
                  borderRadius: 999,
                  minWidth: 44,
                  minHeight: 48,
                  padding: '10px 14px',
                  fontSize: 14,
                  cursor: 'pointer',
                }}
              >
                ✕
              </button>
            </div>
            <div
              style={{
                flex: 1,
                overflowY: 'auto',
                padding: '14px 16px calc(16px + env(safe-area-inset-bottom,0px))',
                maxHeight: '72vh',
              }}
            >
              {ocrLoading && (
                <div style={{ textAlign: 'center', padding: 40 }} role="status" aria-live="polite">
                  <div className="loading-spinner" style={{ margin: '0 auto 16px' }} />
                  <div style={{ fontSize: 13, color: 'var(--text, #f8fafc)' }}>
                    Распознаю документ...{ocrProgress > 0 ? ` ${Math.round(ocrProgress * 100)}%` : ''}
                  </div>
                  {/* Первый запуск в АПК компилирует wasm и грузит модели —
                      без прогресса это выглядит как зависшее приложение. */}
                  <div
                    style={{
                      width: '100%',
                      maxWidth: 260,
                      height: 6,
                      borderRadius: 999,
                      background: 'rgba(255,255,255,0.12)',
                      margin: '12px auto 0',
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        width: `${Math.max(4, Math.round(ocrProgress * 100))}%`,
                        height: '100%',
                        borderRadius: 999,
                        background: 'var(--accent, #00e68a)',
                        transition: 'width 0.3s ease',
                      }}
                    />
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text, #f8fafc)', opacity: 0.7, marginTop: 10 }}>
                    {ocrProgress > 0 ? 'Распознавание на устройстве…' : 'Готовлю движок OCR (первый раз дольше)…'}
                  </div>
                </div>
              )}
              {!ocrLoading && !ocrResult && (
                <div>
                  <p style={{ fontSize: 13, color: 'var(--text, #f8fafc)', marginBottom: 12, lineHeight: 1.5 }}>
                    Загрузите PDF, фото или вставьте текст результатов анализов.
                  </p>
                  <div style={{ display: 'grid', gap: 8 }}>
                    {isNativeApp() && (
                      <button
                        onClick={() => void handleNativePhoto()}
                        disabled={nativePhotoBusy}
                        style={{
                          padding: 16,
                          borderRadius: 'var(--ath-radius, 14px)',
                          border: '1px solid rgba(var(--labs-accent-rgb, 0,230,138),0.35)',
                          background: 'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))',
                          color: 'var(--accent-contrast, #06281c)',
                          fontWeight: 800,
                          fontSize: 14,
                          cursor: 'pointer',
                          minHeight: 56,
                        }}
                      >
                        {nativePhotoBusy ? '⏳ Открываю камеру…' : '📷 Снять / выбрать фото (АПК)'}
                      </button>
                    )}
                    <button
                      onClick={() => fileInputRef.current?.click()}
                      style={{
                        padding: 16,
                        borderRadius: 'var(--ath-radius, 14px)',
                        border: '1px dashed var(--border-strong, rgba(255,255,255,0.16))',
                        background: 'var(--surface-2, #181d26)',
                        color: 'var(--text, #f8fafc)',
                        fontWeight: 800,
                        fontSize: 14,
                        cursor: 'pointer',
                        minHeight: 56,
                      }}
                    >
                      📄 Выбрать PDF или фото
                    </button>
                    <button
                      onClick={() => {
                        if (cameraInputRef.current) cameraInputRef.current.click();
                      }}
                      style={{
                        padding: 16,
                        borderRadius: 'var(--ath-radius, 14px)',
                        border: '1px dashed var(--border-strong, rgba(255,255,255,0.16))',
                        background: 'var(--surface-2, #181d26)',
                        color: 'var(--text, #f8fafc)',
                        fontWeight: 800,
                        fontSize: 14,
                        cursor: 'pointer',
                        minHeight: 56,
                      }}
                    >
                      📸 Сфотографировать
                    </button>
                    <div
                      style={{ borderTop: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', paddingTop: 10 }}
                    >
                      <textarea
                        placeholder="Вставьте текст анализов..."
                        rows={5}
                        style={{
                          width: '100%',
                          padding: '12px 14px',
                          borderRadius: 14,
                          background: 'var(--surface-2, #181d26)',
                          border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                          color: 'var(--text, #f8fafc)',
                          fontSize: 13,
                          boxSizing: 'border-box',
                          resize: 'vertical',
                          marginBottom: 8,
                          minHeight: 96,
                        }}
                        id="lab-text-paste"
                      />
                      <button
                        onClick={async () => {
                          const ta = document.getElementById('lab-text-paste') as HTMLTextAreaElement;
                          if (!ta?.value?.trim()) return;
                          lastOcrFileRef.current = null;
                          setAiChecked(false);
                          setAiMergeStats(null);
                          setOcrLoading(true);
                          try {
                            const res = await processUploadedFile(
                              new File([ta.value], 'pasted.txt', { type: 'text/plain' }),
                              {
                                context: {
                                  sex: profileSex as 'male' | 'female',
                                  age: profileAge,
                                  cyclePhase: cyclePhase?.phase,
                                },
                              },
                            );
                            setOcrResult(res);
                            setOcrDate(res.date || localIsoDate());
                            setOcrProvider((res.provider as LabProviderId) || 'unknown');
                            setEditingOcrCode(null);
                            if (res.labs.length > 0) setSelectedLabs(new Set(res.labs.map((l) => l.code)));
                          } catch (e: any) {
                            setOcrResult({
                              text: '',
                              labs: [],
                              meals: [],
                              source: 'text',
                              confidence: 0,
                              warnings: ['' + (e?.message || String(e))],
                            });
                          }
                          setOcrLoading(false);
                        }}
                        style={{
                          padding: 10,
                          borderRadius: 8,
                          border: '1px solid var(--accent)',
                          background: 'rgba(var(--labs-accent-rgb, 0,230,138),0.1)',
                          color: 'var(--accent)',
                          fontWeight: 600,
                          fontSize: 13,
                          cursor: 'pointer',
                          width: '100%',
                        }}
                      >
                        📋 Разобрать вставленный текст
                      </button>
                    </div>
                  </div>
                </div>
              )}
              {ocrResult && !ocrLoading && (
                <div>
                  <div
                    style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}
                  >
                    <span style={{ fontWeight: 700, fontSize: 13 }}>
                      {ocrResult.labs.length > 0 ? `✅ Найдено: ${ocrResult.labs.length}` : '⚠️ Не найдено'}
                    </span>
                    <span style={{ fontSize: 10, color: 'var(--text, #f8fafc)' }}>
                      {Math.round(ocrResult.confidence * 100)}%
                    </span>
                  </div>
                  {ocrResult.labs.length > 0 && (
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: '1fr 1fr',
                        gap: 8,
                        marginBottom: 10,
                        padding: '10px',
                        borderRadius: 12,
                        background: 'var(--surface-2, #181d26)',
                        border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      }}
                    >
                      <label
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 4,
                          fontSize: 11,
                          color: 'var(--text, #f8fafc)',
                          fontWeight: 700,
                        }}
                      >
                        <span>
                          Дата бланка {!ocrResult.date && <span style={{ color: '#f59e0b' }}>(не найдена)</span>}
                        </span>
                        <input
                          type="date"
                          value={ocrDate}
                          onChange={(e) => setOcrDate(e.target.value)}
                          style={{
                            width: '100%',
                            padding: '8px 10px',
                            minHeight: 44,
                            borderRadius: 10,
                            background: 'var(--surface-1, #12161d)',
                            border: '1px solid var(--border-subtle, rgba(255,255,255,0.12))',
                            color: 'var(--text, #f8fafc)',
                            fontSize: 14,
                            boxSizing: 'border-box',
                          }}
                        />
                      </label>
                      <label
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 4,
                          fontSize: 11,
                          color: 'var(--text, #f8fafc)',
                          fontWeight: 700,
                        }}
                      >
                        <span>Лаборатория</span>
                        <select
                          value={ocrProvider}
                          onChange={(e) => setOcrProvider(e.target.value as LabProviderId)}
                          style={{
                            width: '100%',
                            padding: '8px 10px',
                            minHeight: 44,
                            borderRadius: 10,
                            background: 'var(--surface-1, #12161d)',
                            border: '1px solid var(--border-subtle, rgba(255,255,255,0.12))',
                            color: 'var(--text, #f8fafc)',
                            fontSize: 14,
                            boxSizing: 'border-box',
                          }}
                        >
                          {(Object.entries(LAB_PROVIDER_LABELS) as [LabProviderId, string][]).map(([id, label]) => (
                            <option key={id} value={id}>
                              {label}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                  )}
                  {ocrResult.warnings.length > 0 && (
                    <div
                      role="alert"
                      style={{
                        marginBottom: 8,
                        padding: '8px 10px',
                        borderRadius: 8,
                        background: 'rgba(245,158,11,0.10)',
                        border: '1px solid rgba(245,158,11,0.28)',
                        color: '#f59e0b',
                        fontSize: 11,
                        lineHeight: 1.4,
                      }}
                    >
                      {ocrResult.warnings.map((warning, index) => (
                        <div key={`${index}-${warning}`}>⚠ {warning}</div>
                      ))}
                      {ocrResult.labs.length === 0 && (
                        <button
                          type="button"
                          onClick={() => void copyOcrDiagnostics()}
                          style={{
                            marginTop: 8,
                            padding: '8px 10px',
                            borderRadius: 8,
                            border: '1px solid rgba(245,158,11,0.35)',
                            background: 'rgba(245,158,11,0.12)',
                            color: '#f59e0b',
                            fontWeight: 700,
                            fontSize: 11,
                            cursor: 'pointer',
                            minHeight: 48,
                            width: '100%',
                          }}
                        >
                          {diagCopied ? '✅ Диагностика скопирована' : '📋 Скопировать диагностику (для поддержки)'}
                        </button>
                      )}
                    </div>
                  )}
                  <div
                    style={{
                      marginBottom: 8,
                      fontSize: 10,
                      color: 'var(--text, #f8fafc)',
                      opacity: 0.65,
                      lineHeight: 1.5,
                    }}
                  >
                    ⚠️ OCR и AI могут ошибаться. Это не диагноз: сверьте цифры с бланком, при отклонениях обратитесь к
                    врачу.
                  </div>
                  {ocrResult.labs.length === 0 && ocrResult.text.trim().length > 0 && (
                    <details
                      style={{
                        marginBottom: 8,
                        padding: '8px 10px',
                        borderRadius: 8,
                        background: 'var(--surface-2, #181d26)',
                        border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      }}
                    >
                      <summary
                        style={{
                          fontSize: 12,
                          color: 'var(--text, #f8fafc)',
                          fontWeight: 700,
                          cursor: 'pointer',
                          minHeight: 48,
                          display: 'flex',
                          alignItems: 'center',
                        }}
                      >
                        📄 Показать распознанный текст ({ocrResult.text.trim().length} символов)
                      </summary>
                      <pre
                        style={{
                          whiteSpace: 'pre-wrap',
                          wordBreak: 'break-word',
                          fontSize: 11,
                          color: 'var(--text, #f8fafc)',
                          maxHeight: 220,
                          overflowY: 'auto',
                          margin: '8px 0 0',
                        }}
                      >
                        {ocrResult.text.trim().slice(0, 2000)}
                        {ocrResult.text.trim().length > 2000 ? '… (обрезано)' : ''}
                      </pre>
                      <div style={{ fontSize: 11, color: 'var(--text, #f8fafc)', marginTop: 8, lineHeight: 1.5 }}>
                        Если здесь мусор или пусто — фото нечитаемо. Если текст есть, но маркеры не нашлись — скопируйте
                        его в поле «Вставьте текст анализов» (кнопка «🔄 Попробовать другой файл» ниже).
                      </div>
                    </details>
                  )}
                  {ocrResult.labs.map((lab) => {
                    const isSelected = selectedLabs.has(lab.code);
                    const confidence = typeof lab.confidence === 'number' ? lab.confidence : 0.8;
                    const confidencePct = Math.round(confidence * 100);
                    const confidenceColor =
                      confidencePct >= 90 ? '#22c55e' : confidencePct >= 70 ? '#eab308' : '#ef4444';
                    const dynamicRatio = normalizedRatio(
                      lab.code,
                      lab.value,
                      lab.unit,
                      profileAge,
                      profileSex as 'male' | 'female',
                      lab.refLow !== undefined || lab.refHigh !== undefined
                        ? { low: lab.refLow, high: lab.refHigh }
                        : undefined,
                    );
                    const ratioLabel = ratioPercentLabel(dynamicRatio, lab.bound);
                    // Сравнение — с ПОСЛЕДНЕЙ записью того же маркера (не первой попавшейся)
                    // и в одной единице: иначе «было → стало» сравнивало нг/дл с нмоль/л.
                    const sameCodeLabs = labs.filter((l) => l.code.toUpperCase() === lab.code.toUpperCase());
                    const existing =
                      sameCodeLabs.length > 0
                        ? sameCodeLabs.reduce((acc, cur) => ((cur.date || '') > (acc.date || '') ? cur : acc))
                        : undefined;
                    let compareLabel: React.ReactNode = null;
                    if (existing) {
                      const exUnit = String(existing.unit || '').trim();
                      const nextUnit = String(lab.unit || '').trim();
                      if (!exUnit || !nextUnit || sameLabUnit(exUnit, nextUnit)) {
                        compareLabel = <LabCompareLabel existing={existing} next={lab} />;
                      } else {
                        const exNorm = normalizeLabMeasurement(existing.code || lab.code, existing.value, exUnit);
                        const nextNorm = normalizeLabMeasurement(lab.code, lab.value, nextUnit);
                        if (
                          exNorm.unit === nextNorm.unit &&
                          Number.isFinite(exNorm.value) &&
                          Number.isFinite(nextNorm.value)
                        ) {
                          compareLabel = (
                            <LabCompareLabel
                              existing={{ ...existing, value: exNorm.value }}
                              next={{ ...lab, value: nextNorm.value }}
                            />
                          );
                        }
                      }
                    }
                    const unitConverted =
                      lab.rawUnit &&
                      lab.rawValue !== undefined &&
                      lab.rawUnit.trim().toLowerCase() !== lab.unit.trim().toLowerCase() &&
                      Math.abs(lab.rawValue - lab.value) > 0.01;
                    const isEditing = editingOcrCode === lab.code;
                    const refLabel =
                      lab.refLow !== undefined && lab.refHigh !== undefined
                        ? `${lab.refLow}–${lab.refHigh}`
                        : lab.refHigh !== undefined
                          ? `<${lab.refHigh}`
                          : lab.refLow !== undefined
                            ? `>${lab.refLow}`
                            : '';
                    const refSourceBadge =
                      lab.refSource === 'blank' ? 'бланк' : lab.refSource === 'lab_preset' ? 'пресет' : '';
                    return (
                      <React.Fragment key={lab.code}>
                        <div style={{ display: 'flex', alignItems: 'stretch', gap: 6, marginBottom: 6 }}>
                          <button
                            onClick={() => toggleLabSelection(lab.code)}
                            aria-pressed={isSelected}
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              gap: 8,
                              flex: 1,
                              minWidth: 0,
                              padding: '12px 12px',
                              borderRadius: 14,
                              cursor: 'pointer',
                              minHeight: 56,
                              background: isSelected
                                ? 'rgba(var(--labs-accent-rgb, 0,230,138),0.12)'
                                : 'var(--surface-2, #181d26)',
                              border: isSelected
                                ? '1px solid rgba(var(--labs-accent-rgb, 0,230,138),0.35)'
                                : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                              borderLeft: `3px solid ${isSelected ? LABS_ACCENT : 'var(--border-subtle, rgba(255,255,255,0.08))'}`,
                            }}
                          >
                            <span
                              style={{
                                fontWeight: 800,
                                fontSize: 13,
                                color: 'var(--text, #f8fafc)',
                                flex: 1,
                                textAlign: 'left',
                                minWidth: 0,
                              }}
                            >
                              {isSelected ? '✓ ' : '○ '}
                              {lab.name || lab.code}
                            </span>
                            <span
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: 6,
                                flexWrap: 'wrap',
                                justifyContent: 'flex-end',
                                flexShrink: 0,
                              }}
                            >
                              {compareLabel}
                              <span
                                style={{
                                  fontSize: 10,
                                  padding: '3px 8px',
                                  borderRadius: 999,
                                  fontWeight: 800,
                                  background: confidenceColor + '22',
                                  color: confidenceColor,
                                  border: `1px solid ${confidenceColor}30`,
                                }}
                              >
                                {confidencePct}%
                              </span>
                              <span
                                style={{
                                  fontWeight: 900,
                                  fontSize: 14,
                                  color: lab.isAbnormal ? '#ef4444' : 'var(--accent)',
                                  fontVariantNumeric: 'tabular-nums',
                                }}
                              >
                                {labValueLabel(lab.value, lab.bound)} {lab.unit}
                                {ratioLabel}
                              </span>
                            </span>
                          </button>
                          <button
                            type="button"
                            aria-label={`Изменить ${lab.name || lab.code}`}
                            onClick={() => {
                              if (isEditing) {
                                setEditingOcrCode(null);
                                return;
                              }
                              setEditingOcrCode(lab.code);
                              setOcrEditDraft({
                                value: labValueLabel(lab.value, lab.bound),
                                unit: lab.unit || '',
                                refLow: lab.refLow !== undefined ? String(lab.refLow) : '',
                                refHigh: lab.refHigh !== undefined ? String(lab.refHigh) : '',
                                refMode: lab.refSource || 'app',
                              });
                            }}
                            style={{
                              minWidth: 44,
                              minHeight: 56,
                              borderRadius: 12,
                              border: '1px solid var(--border-subtle, rgba(255,255,255,0.1))',
                              background: isEditing
                                ? 'rgba(var(--labs-accent-rgb, 0,230,138),0.18)'
                                : 'var(--surface-2, #181d26)',
                              color: 'var(--text, #f8fafc)',
                              fontSize: 15,
                              cursor: 'pointer',
                              flexShrink: 0,
                            }}
                          >
                            ✎
                          </button>
                        </div>
                        {isEditing && (
                          <div
                            style={{
                              margin: '-2px 0 8px',
                              padding: 10,
                              borderRadius: 12,
                              background: 'var(--surface-2, #181d26)',
                              border: '1px solid rgba(var(--labs-accent-rgb, 0,230,138),0.3)',
                              display: 'grid',
                              gap: 6,
                            }}
                          >
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                              <input
                                type="text"
                                value={ocrEditDraft.value}
                                onChange={(e) => setOcrEditDraft((d) => ({ ...d, value: e.target.value }))}
                                placeholder="Значение"
                                style={{
                                  padding: '8px 10px',
                                  minHeight: 44,
                                  borderRadius: 8,
                                  background: 'var(--surface-1, #12161d)',
                                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.12))',
                                  color: 'var(--text, #f8fafc)',
                                  fontSize: 14,
                                }}
                              />
                              <input
                                type="text"
                                value={ocrEditDraft.unit}
                                onChange={(e) => setOcrEditDraft((d) => ({ ...d, unit: e.target.value }))}
                                placeholder="Единица"
                                style={{
                                  padding: '8px 10px',
                                  minHeight: 44,
                                  borderRadius: 8,
                                  background: 'var(--surface-1, #12161d)',
                                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.12))',
                                  color: 'var(--text, #f8fafc)',
                                  fontSize: 14,
                                }}
                              />
                            </div>
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                              <input
                                type="text"
                                inputMode="decimal"
                                value={ocrEditDraft.refLow}
                                onChange={(e) => setOcrEditDraft((d) => ({ ...d, refLow: e.target.value }))}
                                placeholder="Реф. низ"
                                style={{
                                  padding: '8px 10px',
                                  minHeight: 44,
                                  borderRadius: 8,
                                  background: 'var(--surface-1, #12161d)',
                                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.12))',
                                  color: 'var(--text, #f8fafc)',
                                  fontSize: 14,
                                }}
                              />
                              <input
                                type="text"
                                inputMode="decimal"
                                value={ocrEditDraft.refHigh}
                                onChange={(e) => setOcrEditDraft((d) => ({ ...d, refHigh: e.target.value }))}
                                placeholder="Реф. верх"
                                style={{
                                  padding: '8px 10px',
                                  minHeight: 44,
                                  borderRadius: 8,
                                  background: 'var(--surface-1, #12161d)',
                                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.12))',
                                  color: 'var(--text, #f8fafc)',
                                  fontSize: 14,
                                }}
                              />
                            </div>
                            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                              <button
                                type="button"
                                onClick={() => setOcrEditDraft((d) => ({ ...d, refMode: 'blank' }))}
                                style={{
                                  flex: 1,
                                  minHeight: 36,
                                  minWidth: 72,
                                  borderRadius: 8,
                                  fontSize: 11,
                                  fontWeight: 700,
                                  cursor: 'pointer',
                                  border:
                                    ocrEditDraft.refMode === 'blank'
                                      ? `1px solid ${LABS_ACCENT}`
                                      : '1px solid var(--border-subtle, rgba(255,255,255,0.12))',
                                  background:
                                    ocrEditDraft.refMode === 'blank'
                                      ? 'rgba(var(--labs-accent-rgb, 0,230,138),0.16)'
                                      : 'var(--surface-1, #12161d)',
                                  color: 'var(--text, #f8fafc)',
                                }}
                              >
                                Бланк
                              </button>
                              {ocrProvider !== 'unknown' && labPreset(ocrProvider as LabId, lab.code) && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const p = labPreset(ocrProvider as LabId, lab.code);
                                    if (!p) return;
                                    setOcrEditDraft((d) => ({
                                      ...d,
                                      refMode: 'lab_preset',
                                      refLow: String(p.lln),
                                      refHigh: String(p.uln),
                                      unit: p.unit,
                                    }));
                                  }}
                                  style={{
                                    flex: 1,
                                    minHeight: 36,
                                    minWidth: 72,
                                    borderRadius: 8,
                                    fontSize: 11,
                                    fontWeight: 700,
                                    cursor: 'pointer',
                                    border:
                                      ocrEditDraft.refMode === 'lab_preset'
                                        ? `1px solid ${LABS_ACCENT}`
                                        : '1px solid var(--border-subtle, rgba(255,255,255,0.12))',
                                    background:
                                      ocrEditDraft.refMode === 'lab_preset'
                                        ? 'rgba(var(--labs-accent-rgb, 0,230,138),0.16)'
                                        : 'var(--surface-1, #12161d)',
                                    color: 'var(--text, #f8fafc)',
                                  }}
                                >
                                  Пресет
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  setOcrEditDraft((d) => ({ ...d, refMode: 'app', refLow: '', refHigh: '' }))
                                }
                                style={{
                                  flex: 1,
                                  minHeight: 36,
                                  minWidth: 86,
                                  borderRadius: 8,
                                  fontSize: 11,
                                  fontWeight: 700,
                                  cursor: 'pointer',
                                  border:
                                    ocrEditDraft.refMode === 'app'
                                      ? `1px solid ${LABS_ACCENT}`
                                      : '1px solid var(--border-subtle, rgba(255,255,255,0.12))',
                                  background:
                                    ocrEditDraft.refMode === 'app'
                                      ? 'rgba(var(--labs-accent-rgb, 0,230,138),0.16)'
                                      : 'var(--surface-1, #12161d)',
                                  color: 'var(--text, #f8fafc)',
                                }}
                              >
                                Норма прил.
                              </button>
                            </div>
                            <button
                              type="button"
                              onClick={() => applyOcrRowEdit(lab.code)}
                              style={{
                                minHeight: 44,
                                borderRadius: 10,
                                border: 'none',
                                background: LABS_ACCENT,
                                color: '#06281c',
                                fontWeight: 800,
                                fontSize: 13,
                                cursor: 'pointer',
                              }}
                            >
                              Применить
                            </button>
                          </div>
                        )}
                        <div
                          style={{
                            margin: '-2px 4px 8px',
                            fontSize: 11,
                            color: 'var(--text, #f8fafc)',
                            opacity: 0.8,
                            lineHeight: 1.45,
                            display: 'flex',
                            flexWrap: 'wrap',
                            gap: 6,
                            alignItems: 'center',
                          }}
                        >
                          {refLabel && (
                            <span>
                              Норма: {refLabel} {lab.unit}
                              {refSourceBadge ? ` (${refSourceBadge})` : ''}
                            </span>
                          )}
                          {unitConverted && (
                            <span
                              style={{
                                padding: '1px 6px',
                                borderRadius: 999,
                                background: 'rgba(59,130,246,0.18)',
                                color: '#93c5fd',
                                fontSize: 10,
                                fontWeight: 700,
                              }}
                            >
                              {lab.rawValue} {lab.rawUnit} → {lab.value} {lab.unit}
                            </span>
                          )}
                          {lab.differsFromAppNorm && (
                            <span
                              style={{
                                padding: '1px 6px',
                                borderRadius: 999,
                                background: 'rgba(245,158,11,0.18)',
                                color: '#fbbf24',
                                fontSize: 10,
                                fontWeight: 700,
                              }}
                            >
                              ≠ норма прил.
                            </span>
                          )}
                          {lab.raw && !/^(?:error|warning|invalid pdf|pdf parsing)/i.test(lab.raw.trim()) && (
                            <span style={{ opacity: 0.7 }}>· {lab.raw}</span>
                          )}
                        </div>
                      </React.Fragment>
                    );
                  })}
                  {ocrResult.unmatchedLines && ocrResult.unmatchedLines.length > 0 && (
                    <details
                      style={{
                        marginTop: 8,
                        marginBottom: 8,
                        padding: '8px 10px',
                        borderRadius: 10,
                        background: 'var(--surface-2, #181d26)',
                        border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      }}
                    >
                      <summary
                        style={{
                          fontSize: 12,
                          color: '#fbbf24',
                          fontWeight: 700,
                          cursor: 'pointer',
                          minHeight: 44,
                          display: 'flex',
                          alignItems: 'center',
                        }}
                      >
                        ⚠ Нераспознанные строки с числами ({ocrResult.unmatchedLines.length})
                      </summary>
                      <div
                        style={{
                          fontSize: 11,
                          color: 'var(--text, #f8fafc)',
                          opacity: 0.8,
                          lineHeight: 1.5,
                          marginTop: 4,
                        }}
                      >
                        {ocrResult.unmatchedLines.map((line, idx) => (
                          <div
                            key={idx}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: 8,
                              padding: '6px 0',
                              borderBottom: '1px solid rgba(255,255,255,0.06)',
                            }}
                          >
                            <span style={{ flex: 1, minWidth: 0, wordBreak: 'break-word' }}>{line}</span>
                            <button
                              type="button"
                              onClick={() => {
                                const nameMatch = line.match(/^[A-Za-zА-Яа-яЁё0-9()\-./ ]{2,45}?(?=\s+[<>≤≥]?\d|\t)/);
                                const numMatch = line.match(/(<=|>=|[<>≤≥])?\s*(\d+(?:[.,]\d+)?)/);
                                const unitMatch = line.match(
                                  /(?:ммоль|мкмоль|нмоль|пмоль|мкг|мг|нг|пг|мкМЕ|мЕд|МЕ|Ед|г|мл|л)\/(?:л|мл|дл|мкл)|%|мм\/ч(?:ас)?|фл/i,
                                );
                                const guessedCode = nameMatch ? resolveLabMarker(nameMatch[0].trim()) : '';
                                if (guessedCode) setInputCode(guessedCode);
                                if (numMatch) setInputValue(`${numMatch[1] || ''}${numMatch[2]}`.replace(',', '.'));
                                if (unitMatch) setInputUnit(unitMatch[0]);
                                if (ocrDate) setInputDate(ocrDate);
                                setInputRefSource('app');
                                setInputRefLo('');
                                setInputRefHi('');
                                setShowImport(false);
                                setShowLabInput(true);
                              }}
                              style={{
                                flexShrink: 0,
                                minHeight: 44,
                                padding: '0 10px',
                                borderRadius: 8,
                                border: '1px solid rgba(var(--labs-accent-rgb, 0,230,138),0.35)',
                                background: 'rgba(var(--labs-accent-rgb, 0,230,138),0.12)',
                                color: 'var(--accent, #00e68a)',
                                fontWeight: 700,
                                fontSize: 11,
                                cursor: 'pointer',
                              }}
                            >
                              + Добавить
                            </button>
                          </div>
                        ))}
                      </div>
                    </details>
                  )}
                  {(ocrResult.source === 'image' || ocrResult.source === 'pdf') && lastOcrFileRef.current && (
                    <div
                      style={{
                        marginTop: 12,
                        padding: '12px',
                        borderRadius: 14,
                        background: 'var(--surface-2, #181d26)',
                        border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => void runAiLabCheck()}
                        disabled={aiBusy || aiOffline}
                        style={{
                          width: '100%',
                          padding: '12px 14px',
                          minHeight: 48,
                          background: aiBusy
                            ? 'var(--surface-2, #181d26)'
                            : 'rgba(var(--labs-accent-rgb, 0,230,138),0.12)',
                          color: aiBusy ? 'var(--text-dim, rgba(248,250,252,0.68))' : 'var(--accent, #00e68a)',
                          border: '1px solid rgba(var(--labs-accent-rgb, 0,230,138),0.35)',
                          borderRadius: 14,
                          fontWeight: 800,
                          fontSize: 13,
                          cursor: aiBusy ? 'wait' : 'pointer',
                        }}
                      >
                        {aiBusy
                          ? '⏳ AI проверяет…'
                          : aiOffline
                            ? '📴 AI-проверка недоступна офлайн'
                            : ocrResult.source === 'pdf'
                              ? '🤖 AI-проверка PDF'
                              : '🤖 AI-проверка фото'}
                      </button>
                      <div
                        style={{
                          marginTop: 6,
                          fontSize: 10,
                          color: 'var(--text, #f8fafc)',
                          opacity: 0.65,
                          lineHeight: 1.5,
                        }}
                      >
                        {aiOffline
                          ? 'Офлайн-OCR уже выполнен на устройстве. AI-проверка доступна при подключении к интернету.'
                          : ocrResult.source === 'pdf'
                            ? 'Отправит до 3 страниц PDF на сервер (тот же AI-сервис, что в питании). AI сверяется с OCR и не сохраняет анализы автоматически.'
                            : 'Отправит фото на сервер для AI-проверки (тот же AI-сервис, что в питании). AI сверяется с OCR и не сохраняет анализы автоматически.'}
                      </div>
                      {aiChecked && (
                        <div style={{ marginTop: 6, fontSize: 11, color: '#22c55e', fontWeight: 700 }}>
                          ✅ AI-проверка выполнена
                          {aiMergeStats
                            ? ` · добавлено: ${aiMergeStats.added} · совпало: ${aiMergeStats.enriched} · расхождений: ${aiMergeStats.conflicts}`
                            : ''}
                        </div>
                      )}
                    </div>
                  )}
                  <button
                    onClick={confirmOcrLabs}
                    disabled={selectedLabs.size === 0}
                    style={{
                      width: '100%',
                      marginTop: 12,
                      padding: '14px',
                      minHeight: 52,
                      background:
                        selectedLabs.size > 0
                          ? 'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))'
                          : 'var(--surface-2, #181d26)',
                      color:
                        selectedLabs.size > 0
                          ? 'var(--accent-contrast, #06281c)'
                          : 'var(--text-dim, rgba(248,250,252,0.68))',
                      border: 'none',
                      borderRadius: 14,
                      fontWeight: 800,
                      fontSize: 14,
                      cursor: selectedLabs.size > 0 ? 'pointer' : 'not-allowed',
                      boxShadow: selectedLabs.size > 0 ? 'none' : 'none',
                    }}
                  >
                    ✓ Сохранить {selectedLabs.size} показателей
                  </button>
                  {ocrResult.labs.length === 0 && (
                    <button
                      onClick={() => {
                        setOcrResult(null);
                        setSelectedLabs(new Set());
                      }}
                      style={{
                        width: '100%',
                        marginTop: 8,
                        padding: '14px',
                        minHeight: 52,
                        background: 'var(--surface-2, #181d26)',
                        color: 'var(--text, #f8fafc)',
                        border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                        borderRadius: 14,
                        fontWeight: 800,
                        fontSize: 13,
                        cursor: 'pointer',
                      }}
                    >
                      🔄 Попробовать другой файл или вставить текст
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Lab Input Modal — floating sheet above nav + labs-bottomtabs */}
      {showLabInput && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 200,
            background: 'rgba(0,0,0,0.70)',
            display: 'flex',
            alignItems: 'flex-end',
            justifyContent: 'center',
            padding: '12px 12px calc(var(--nav-height, 76px)*2 + max(env(safe-area-inset-bottom, 0px), 28px) + 40px)',
          }}
          onClick={() => setShowLabInput(false)}
        >
          <div
            style={{
              width: '100%',
              maxWidth: 560,
              zIndex: 201,
              background: 'var(--surface-1, #12161d)',
              border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              borderRadius: 'var(--ath-radius, 14px)',
              boxShadow: 'var(--ath-shadow-card, 0 1px 0 rgba(255,255,255,0.04) inset, 0 8px 24px rgba(0,0,0,0.28))',
              maxHeight: '80dvh',
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{
                width: 40,
                height: 4,
                borderRadius: 999,
                background: 'rgba(255,255,255,0.20)',
                margin: '10px auto 4px',
                flexShrink: 0,
              }}
            />
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 10,
                padding: '0 18px 12px',
                flexShrink: 0,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 12,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    background: 'rgba(var(--labs-accent-rgb, 0,230,138),0.14)',
                    border: '1px solid rgba(var(--labs-accent-rgb, 0,230,138),0.22)',
                    fontSize: 17,
                  }}
                >
                  🧪
                </span>
                <span style={{ fontWeight: 800, fontSize: 15, color: 'var(--text, #f8fafc)' }}>Ввести результат</span>
              </div>
              <button
                onClick={() => {
                  setShowLabInput(false);
                  setInputRefSource('app');
                  setInputRefLo('');
                  setInputRefHi('');
                  setAddError('');
                }}
                aria-label="Закрыть"
                style={{
                  background: 'var(--surface-2, #181d26)',
                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  color: 'var(--text, #f8fafc)',
                  borderRadius: 999,
                  minWidth: 44,
                  minHeight: 48,
                  padding: '10px 14px',
                  fontSize: 14,
                  cursor: 'pointer',
                }}
              >
                ✕
              </button>
            </div>
            <div
              style={{
                flex: 1,
                overflowY: 'auto',
                padding: '0 18px 12px',
                WebkitOverflowScrolling: 'touch' as any,
                minHeight: 0,
              }}
            >
              {(() => {
                const info = ucumInfo(inputCode);
                return info ? (
                  <div
                    style={{
                      fontSize: 12,
                      color: 'var(--text, #f8fafc)',
                      marginBottom: 10,
                      padding: '10px 12px',
                      background: 'rgba(var(--labs-accent-rgb, 0,230,138),0.08)',
                      border: '1px solid rgba(var(--labs-accent-rgb, 0,230,138),0.18)',
                      borderRadius: 12,
                      lineHeight: 1.5,
                    }}
                  >
                    {info.name} • Норма: {info.lln}–{info.uln} {info.prefUnit}
                  </div>
                ) : null;
              })()}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 8 }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <label style={{ fontSize: 12, color: 'var(--text, #f8fafc)', fontWeight: 700 }}>Код маркера</label>
                  <input
                    value={inputCode}
                    onChange={(e) => setInputCode(e.target.value)}
                    onFocus={(e) => {
                      try {
                        e.currentTarget.scrollIntoView({ block: 'center' });
                      } catch {}
                    }}
                    placeholder="ALT"
                    style={{
                      width: '100%',
                      padding: '12px 12px',
                      background: 'var(--surface-2, #181d26)',
                      border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      borderRadius: 12,
                      color: 'var(--text, #f8fafc)',
                      fontSize: 16,
                      minHeight: 48,
                      boxSizing: 'border-box',
                    }}
                  />
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <label style={{ fontSize: 12, color: 'var(--text, #f8fafc)', fontWeight: 700 }}>Значение</label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={inputValue || ''}
                    onChange={(e) => setInputValue(e.target.value)}
                    onFocus={(e) => {
                      try {
                        e.currentTarget.scrollIntoView({ block: 'center' });
                      } catch {}
                    }}
                    placeholder="40 или >1000"
                    style={{
                      width: '100%',
                      padding: '12px 12px',
                      background: 'var(--surface-2, #181d26)',
                      border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      borderRadius: 12,
                      color: 'var(--text, #f8fafc)',
                      fontSize: 16,
                      minHeight: 48,
                      boxSizing: 'border-box',
                    }}
                  />
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <label style={{ fontSize: 12, color: 'var(--text, #f8fafc)', fontWeight: 700 }}>Единица</label>
                  <input
                    value={inputUnit}
                    onChange={(e) => setInputUnit(e.target.value)}
                    onFocus={(e) => {
                      try {
                        e.currentTarget.scrollIntoView({ block: 'center' });
                      } catch {}
                    }}
                    placeholder="U/L"
                    style={{
                      width: '100%',
                      padding: '12px 12px',
                      background: 'var(--surface-2, #181d26)',
                      border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      borderRadius: 12,
                      color: 'var(--text, #f8fafc)',
                      fontSize: 16,
                      minHeight: 48,
                      boxSizing: 'border-box',
                    }}
                  />
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <label style={{ fontSize: 12, color: 'var(--text, #f8fafc)', fontWeight: 700 }}>Дата</label>
                  <input
                    type="date"
                    value={inputDate}
                    onChange={(e) => setInputDate(e.target.value)}
                    onFocus={(e) => {
                      try {
                        e.currentTarget.scrollIntoView({ block: 'center' });
                      } catch {}
                    }}
                    style={{
                      width: '100%',
                      padding: '12px 12px',
                      background: 'var(--surface-2, #181d26)',
                      border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      borderRadius: 12,
                      color: 'var(--text, #f8fafc)',
                      fontSize: 16,
                      minHeight: 48,
                      boxSizing: 'border-box',
                    }}
                  />
                </div>
              </div>
              {(() => {
                // Проход 208: выбор источника границ. Пресеты есть только у лабораторий,
                // для которых число взято со страницы и записан источник; у остальных —
                // честно «свои границы из бланка», а не норма приложения под чужим именем.
                const code = inputCode.trim().toUpperCase();
                const catalog = ucumInfo(code);
                const presetLabs = labsWithPresets();
                const check =
                  code && inputRefSource !== 'app' && inputRefSource !== 'blank'
                    ? presetForEntry(code, inputRefSource, inputUnit)
                    : null;
                const selectStyle = {
                  width: '100%',
                  padding: '12px 12px',
                  background: 'var(--surface-2, #181d26)',
                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  borderRadius: 12,
                  color: 'var(--text, #f8fafc)',
                  fontSize: 16,
                  minHeight: 48,
                  boxSizing: 'border-box' as const,
                };
                return (
                  <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <label style={{ fontSize: 12, color: 'var(--text, #f8fafc)', fontWeight: 700 }}>
                      Границы нормы
                    </label>
                    <select
                      value={inputRefSource}
                      onChange={(e) => setInputRefSource(e.target.value as 'app' | 'blank' | LabId)}
                      style={selectStyle}
                    >
                      <option value="app">
                        {catalog
                          ? 'Норма приложения (' + catalog.lln + '–' + catalog.uln + ' ' + catalog.prefUnit + ')'
                          : 'Норма приложения'}
                      </option>
                      {presetLabs.map((id) => (
                        <option key={id} value={id}>
                          {refSourceLabel(id, code)}
                        </option>
                      ))}
                      <option value="blank">Свои границы из бланка</option>
                    </select>
                    {inputRefSource === 'blank' && (
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={inputRefLo}
                          onChange={(e) => setInputRefLo(e.target.value)}
                          placeholder="Нижняя, напр. 3.5"
                          style={selectStyle}
                        />
                        <input
                          type="text"
                          inputMode="decimal"
                          value={inputRefHi}
                          onChange={(e) => setInputRefHi(e.target.value)}
                          placeholder="Верхняя, напр. 5.1"
                          style={selectStyle}
                        />
                      </div>
                    )}
                    {check && !check.ok && (
                      <div style={{ fontSize: 11, color: '#fbbf24', lineHeight: 1.45 }}>{check.reason}</div>
                    )}
                    {check && check.ok && (
                      <div style={{ fontSize: 11, color: '#9ca3af', lineHeight: 1.45 }}>
                        Будет записано: {check.lln}–{check.uln} {check.unit} · {check.source}
                        {check.note ? ' · ' + check.note : ''}
                      </div>
                    )}
                    {inputRefSource === 'app' && (
                      <div style={{ fontSize: 11, color: '#9ca3af', lineHeight: 1.45 }}>
                        Пресеты заведены только там, где число взято со страницы лаборатории (
                        {LAB_SOURCES.filter((s) => presetLabs.includes(s.id))
                          .map((s) => s.label)
                          .join(', ')}
                        ); для остальных лабораторий выберите «Свои границы из бланка».
                      </div>
                    )}
                  </div>
                );
              })()}
              {addError && (
                <div style={{ fontSize: 12, color: '#ef4444', textAlign: 'center', marginTop: 10, fontWeight: 700 }}>
                  {addError}
                </div>
              )}
            </div>
            <div
              style={{
                flexShrink: 0,
                padding: '12px 18px calc(18px + env(safe-area-inset-bottom,0px))',
                borderTop: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                background: 'var(--surface-1, #12161d)',
              }}
            >
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 8 }}>
                <button
                  onClick={() => setShowLabInput(false)}
                  style={{
                    padding: '14px',
                    borderRadius: 14,
                    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    minHeight: 52,
                    background: 'var(--surface-2, #181d26)',
                    color: 'var(--text, #f8fafc)',
                    fontWeight: 800,
                    fontSize: 14,
                    cursor: 'pointer',
                  }}
                >
                  ✕ Отмена
                </button>
                <button
                  onClick={() => {
                    setAddError('');
                    addLab();
                  }}
                  style={{
                    padding: '14px',
                    borderRadius: 14,
                    border: 'none',
                    minHeight: 52,
                    background: 'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))',
                    color: 'var(--accent-contrast, #06281c)',
                    fontWeight: 800,
                    fontSize: 14,
                    cursor: 'pointer',
                    boxShadow: 'none',
                  }}
                >
                  ✓ Сохранить
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

function TrendRow({ trend }: { trend: LabTrend }) {
  const color = getTrendColor(trend.significance);
  // Проход 145: у пары с границей направление не доказано — не «→» (стабильно),
  // а «≈»: значения печатаются со знаком, вывод о направлении не заявляется.
  const bounded = Boolean(trend.currentBound || trend.previousBound);
  const icon = bounded && trend.significance === 'normal' ? '≈' : getTrendIcon(trend.direction, trend.significance);
  const sparkW = 64;
  const sparkH = 24;
  const pts = trend.points;
  let sparkPath = '';
  if (pts.length >= 2) {
    const vals = pts.map((p) => p.value);
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const range = max - min || 1;
    const step = sparkW / Math.max(1, pts.length - 1);
    const points = pts
      .map((p, i) => {
        const x = i * step;
        const y = sparkH - ((p.value - min) / range) * (sparkH - 4) - 2;
        return `${x},${y}`;
      })
      .join(' ');
    sparkPath = points;
  }
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        padding: '12px 12px',
        marginBottom: 8,
        borderRadius: 14,
        background: 'var(--surface-1, #12161d)',
        border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
        borderLeft: `3px solid ${color}`,
        fontSize: 11,
        minHeight: 64,
        boxShadow: 'var(--ath-shadow-card, 0 1px 0 rgba(255,255,255,0.04) inset, 0 8px 24px rgba(0,0,0,0.28))',
      }}
    >
      <span style={{ fontSize: 16, minWidth: 24, textAlign: 'center', color }}>{icon}</span>
      {pts.length >= 2 && (
        <svg width={sparkW} height={sparkH} viewBox={`0 0 ${sparkW} ${sparkH}`} style={{ flexShrink: 0, opacity: 0.9 }}>
          {/* Проход 146: если в истории есть граница, линия условная — пунктир. */}
          <polyline
            fill="none"
            stroke={color}
            strokeWidth="2"
            points={sparkPath}
            vectorEffect="non-scaling-stroke"
            strokeDasharray={trendSparklineDash(pts.map((p) => p.bound))}
          />
        </svg>
      )}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div
          style={{
            fontWeight: 800,
            fontSize: 13,
            color: 'var(--text, #f8fafc)',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {trend.name}
        </div>
        <div style={{ fontSize: 11, color: 'var(--text, #f8fafc)', marginTop: 2 }}>
          {trend.previousDate && (
            <span>
              {trend.previousDate.slice(5)}: {labValueLabel(trend.previousValue, trend.previousBound)}
            </span>
          )}
          {trend.previousDate && <span> → </span>}
          <span>
            {trend.currentDate.slice(5)}: {labValueLabel(trend.currentValue, trend.currentBound)} {trend.unit}
          </span>
          {trend.absoluteChange !== null && (
            <span style={{ marginLeft: 6, color, fontWeight: 800 }}>
              {trend.absoluteChange > 0 ? '+' : ''}
              {trend.absoluteChange.toFixed(1)}
              {trend.percentChange !== null && (
                <span style={{ fontSize: 10 }}>
                  {' '}
                  ({trend.percentChange > 0 ? '+' : ''}
                  {trend.percentChange.toFixed(0)}%)
                </span>
              )}
            </span>
          )}
          {trend.predictedValue !== undefined && (
            <span style={{ marginLeft: 6, color: '#a855f7', fontWeight: 700, fontSize: 10 }}>
              → {trend.predictedValue} {trend.unit} ({Math.round((trend.predictionConfidence || 0) * 100)}%)
            </span>
          )}
        </div>
      </div>
      {trend.refLow !== undefined && trend.refHigh !== undefined && (
        <span style={{ fontSize: 10, color: 'var(--text, #f8fafc)', whiteSpace: 'nowrap', fontWeight: 600 }}>
          Норма: {trend.refLow}–{trend.refHigh}
        </span>
      )}
    </div>
  );
}
