import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PhOverlay, PhSelect } from './PeriodizationPopups';
import { PeriodizationTaperSection } from './PeriodizationTaperSection';
import {
  type MacrocycleDesign,
  type DesignStats,
  type DesignerPhaseBlock,
  type PhaseKey,
  type DesignerDiscipline,
  PHASE_COLORS,
  PHASE_ICONS,
  PHASE_LABELS_RU,
  sportToDiscipline,
  getAllowedPhaseKeysForDiscipline,
  createEmptyDesignForDiscipline,
  loadDesigns,
  saveDesign,
  deleteDesign,
  addBlockToDesign,
  removeBlockFromDesign,
  moveBlockInDesign,
  resizeBlockInDesign,
  updateBlockNotes,
  changeBlockPhase,
  duplicateBlockInDesign,
  setDesignTotalWeeks,
  getDesignVolumeCurve,
  getDesignStats,
  resolveDesignOverlaps,
  getPLPresetDesigns,
  getBBPresetDesigns,
  getPresetsForDiscipline,
  getPhaseTemplate,
  getDisciplinePhaseGuide,
} from '../../../engines/periodization-designer.engine';
import { applyToPlanner } from './planner-bridge';
import { DESIGNER_PHASE_VISUAL } from './phase-visual-tokens';
import { useConfirmDialog } from './ConfirmDialog';
import { linkDesignToProgram } from '../../../engines/periodization/designer-to-program';
import { PHASE_CONFIGS as BB_PHASE_CONFIGS } from './phase-periodization';
import { LMS_CYCLES } from '../../../data/lms-cycles/lms-cycle-index';
import { rankCycles } from '../../../engines/lms/lms-selector.engine';
import { SPLIT_PATTERNS } from '../../../engines/bb/bb-split-patterns';
import { rankBBSplits } from '../../../engines/bb/bb-selector.engine';
import { loadUserPrograms, trySaveUserProgram } from '../../../engines/user-program/program-store';
import type { UserProgram } from '../../../engines/user-program/user-program.types';
import { generatePeriodization } from '../../../engines/cycle-periodization.engine';
import { PHASE_LABELS, PHASE_HINTS, setPlanningTrack } from './shared';
import { autoSchedule, detectOvertraining } from '../../../engines/overtraining-scheduler.engine';
import { loadSRPESessions } from '../../../engines/pro/srpe-store';
import { acuteChronicRatio, toDailyLoads, weeklyMonotony } from '../../../engines/pro/training-load.engine';
import {
  generateMesocycleProgression,
  generateInterMesocycleProgression,
  phaseDistribution,
} from '../../../engines/pro/mesocycle-progression.engine';
import { useDataLink } from '../../../core/data-link';
import { notifyIntelUpdated } from '../../../engines/pro/intel-signals.engine';
import { ruCount, RU_BLOCKS, RU_WEEKS } from '../../../engines/ru-plural';

const HIGH_STRESS_PHASES = new Set<PhaseKey>([
  'accumulation_hypertrophy',
  'accumulation_strength',
  'intensification',
  'peaking',
  'power',
]);
const RECOVERY_PHASES = new Set<PhaseKey>(['deload', 'transition']);

interface QuickMesoTemplate {
  id: string;
  label: string;
  weeks: number;
  hint: string;
  pl: PhaseKey[];
  bb: PhaseKey[];
}

const QUICK_MESO_TEMPLATES: QuickMesoTemplate[] = [
  {
    id: 'linear_12',
    label: 'Линейная 12 нед.',
    weeks: 12,
    hint: 'GPP → Накопление → Интенсиф. → Разгрузка',
    pl: ['gpp', 'accumulation_strength', 'intensification', 'deload'],
    bb: ['gpp', 'accumulation_hypertrophy', 'intensification', 'deload'],
  },
  {
    id: 'dup_8',
    label: 'Волновая DUP 8 нед.',
    weeks: 8,
    hint: 'Чередование объёма и интенсивности с разгрузкой',
    pl: ['accumulation_strength', 'power', 'intensification', 'deload'],
    bb: ['accumulation_hypertrophy', 'accumulation_strength', 'conditioning', 'deload'],
  },
  {
    id: 'block_12',
    label: 'Блоковая 12 нед.',
    weeks: 12,
    hint: 'Накопление → Техника/сила → Пик → Разгрузка',
    pl: ['accumulation_strength', 'technique', 'peaking', 'deload'],
    bb: ['accumulation_hypertrophy', 'intensification', 'peaking', 'deload'],
  },
  {
    id: 'peak_10',
    label: 'Сопряжённая / Пик 10 нед.',
    weeks: 10,
    hint: 'Мощность/интенсив. → Пик → Переход',
    pl: ['power', 'intensification', 'peaking', 'transition'],
    bb: ['intensification', 'conditioning', 'peaking', 'transition'],
  },
];

const ACCENT = '#00e68a';
const ACCENT_PL = '#3b82f6';
const ACCENT_BB = '#ec4899';
const DIM = '#fff';
const CARD: React.CSSProperties = {
  padding: 14,
  borderRadius: 14,
  background: 'rgba(24,24,27,0.42)',
  border: '1px solid rgba(255,255,255,0.07)',
  marginBottom: 12,
  backdropFilter: 'blur(12px)' as any,
  transition: 'all 0.18s ease',
} as any;

const btn: React.CSSProperties = {
  padding: '6px 12px',
  borderRadius: 8,
  fontSize: 10,
  fontWeight: 700,
  cursor: 'pointer',
  border: '1px solid rgba(255,255,255,0.08)',
  background: 'rgba(255,255,255,0.04)',
  color: '#fff',
  minHeight: 38,
};

/** Попапы переехали в ./PeriodizationPopups (реэкспорт для совместимости). */
export { PhOverlay, PhSelect } from './PeriodizationPopups';

export const PeriodizationDesignerTab: React.FC<{
  initialUnifiedMode?: 'micro' | 'deload' | 'progression' | 'tracker' | 'taper';
  initialActivePanel?: 'phases' | 'splits';
}> = ({ initialUnifiedMode, initialActivePanel }) => {
  const [designs, setDesigns] = useState<MacrocycleDesign[]>([]);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [editBlockId, setEditBlockId] = useState<string | null>(null);
  const [dragPhase, setDragPhase] = useState<PhaseKey | null>(null);
  const [viewQuarter, setViewQuarter] = useState(0);
  const pastRef = useRef<MacrocycleDesign[]>([]);
  const futureRef = useRef<MacrocycleDesign[]>([]);
  const [, setHistoryTick] = useState(0);
  // выбор фазы для размещения тапом (без перетаскивания): тап по фазе → тап по неделе
  const { confirm } = useConfirmDialog();
  const [programs, setPrograms] = useState<UserProgram[]>([]);
  const [linkProgramId, setLinkProgramId] = useState('');
  const [linkMsg, setLinkMsg] = useState('');
  // ── ПЛ / ББ дисциплина ─────────────────────
  const [activeDiscipline, setActiveDiscipline] = useState<DesignerDiscipline>('pl');
  const [isMobile, setIsMobile] = useState(false);
  const [viewMode, setViewMode] = useState<'timeline' | 'list'>('timeline');
  const [showHelp, setShowHelp] = useState(false);
  const [activePanel, setActivePanel] = useState<'phases' | 'splits'>(initialActivePanel ?? 'phases');
  const [paletteCollapsed, setPaletteCollapsed] = useState(false);
  const [plShowCompare, setPlShowCompare] = useState(false);
  const [bbShowCompare, setBbShowCompare] = useState(false);
  const [unifiedMode, setUnifiedMode] = useState<'micro' | 'deload' | 'progression' | 'tracker' | 'taper'>(
    initialUnifiedMode ?? 'micro',
  );
  // — подбор сплитов/циклов —
  const [plLevel, setPlLevel] = useState('intermediate');
  const [plDays, setPlDays] = useState(4);
  const [plCycleA, setPlCycleA] = useState<string>(
    LMS_CYCLES.filter((c) => (c.meta.direction as string) !== 'bodybuilding')[0]?.meta.id ||
      LMS_CYCLES[0]?.meta.id ||
      '',
  );
  const [plCycleB, setPlCycleB] = useState<string>(
    LMS_CYCLES.filter((c) => (c.meta.direction as string) !== 'bodybuilding')[1]?.meta.id ||
      LMS_CYCLES[1]?.meta.id ||
      '',
  );
  const [bbLevel, setBbLevel] = useState('intermediate');
  const [bbDays, setBbDays] = useState(4);
  const [bbGoal, setBbGoal] = useState('mass');
  const [bbSplitA, setBbSplitA] = useState<string>(SPLIT_PATTERNS[0]?.id || 'fullbody_3');
  const [bbSplitB, setBbSplitB] = useState<string>(SPLIT_PATTERNS[1]?.id || 'upper_lower_4');
  const linked = useDataLink();

  useEffect(() => {
    // Ресайз: обработчик вызывался на каждый кадр перетаскивания окна, а
    // `setViewMode(prev => prev)` был пустым сеттером — React всё равно
    // планировал перерисовку всего конструктора. Считаем один раз за кадр.
    let raf = 0;
    const apply = () => {
      raf = 0;
      const m = typeof window !== 'undefined' ? window.innerWidth < 560 : false;
      setIsMobile(m);
    };
    const check = () => {
      if (raf) return;
      raf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame(apply) : (setTimeout(apply, 16) as any);
    };
    check();
    window.addEventListener('resize', check);
    return () => {
      window.removeEventListener('resize', check);
      if (raf) {
        if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(raf);
        else clearTimeout(raf as any);
      }
    };
  }, []);

  useEffect(() => {
    try {
      setPrograms(loadUserPrograms());
    } catch {
      setPrograms([]);
    }
    let list = loadDesigns();
    // Авто-создание демо-дизайна если пусто — чтобы не было ощущения "ничего нет"
    if (list.length === 0) {
      try {
        let demo = createEmptyDesignForDiscipline(activeDiscipline);
        const starter: PhaseKey = activeDiscipline === 'pl' ? 'gpp' : 'accumulation_hypertrophy';
        demo = addBlockToDesign(demo, starter, 1);
        // второй блок для наглядности
        const second: PhaseKey = activeDiscipline === 'pl' ? 'accumulation_strength' : 'intensification';
        const secondStart = demo.blocks[0] ? demo.blocks[0].endWeek + 1 : 4;
        if (secondStart <= demo.totalWeeks) demo = addBlockToDesign(demo, second, secondStart);
        demo.name = activeDiscipline === 'pl' ? 'Демо ПЛ — старт' : 'Демо ББ — старт';
        saveDesign(demo);
        list = [demo];
      } catch {
        /* ignore */
      }
    }
    setDesigns(list);
    if (list.length > 0 && !currentId) setCurrentId(list[0].id);
  }, []);

  const current = useMemo(() => designs.find((d) => d.id === currentId) || null, [designs, currentId]);

  // синхронизируем сегмент с дизайном
  useEffect(() => {
    if (current) {
      const d = sportToDiscipline(current.sport);
      setActiveDiscipline(d);
    }
  }, [current?.sport]);

  const effectiveDiscipline: DesignerDiscipline = current ? sportToDiscipline(current.sport) : activeDiscipline;
  const allowedKeys = useMemo(() => getAllowedPhaseKeysForDiscipline(effectiveDiscipline), [effectiveDiscipline]);
  const allowedSet = useMemo(() => new Set<PhaseKey>(allowedKeys as PhaseKey[]), [allowedKeys]);

  const refresh = useCallback(() => {
    const list = loadDesigns();
    setDesigns(list);
  }, []);

  const commitDesign = useCallback(
    (updated: MacrocycleDesign) => {
      if (current) pastRef.current = [...pastRef.current, JSON.parse(JSON.stringify(current))].slice(-20);
      futureRef.current = [];
      saveDesign(updated);
      refresh();
      setHistoryTick((tick) => tick + 1);
    },
    [current, refresh],
  );

  useEffect(() => {
    pastRef.current = [];
    futureRef.current = [];
    setHistoryTick((tick) => tick + 1);
  }, [currentId]);

  const undo = useCallback(() => {
    if (!current || pastRef.current.length === 0) return;
    const previous = pastRef.current[pastRef.current.length - 1];
    pastRef.current = pastRef.current.slice(0, -1);
    futureRef.current = [JSON.parse(JSON.stringify(current)), ...futureRef.current].slice(0, 20);
    saveDesign(previous);
    refresh();
    setHistoryTick((tick) => tick + 1);
  }, [current, refresh]);

  const redo = useCallback(() => {
    if (!current || futureRef.current.length === 0) return;
    const next = futureRef.current[0];
    futureRef.current = futureRef.current.slice(1);
    pastRef.current = [...pastRef.current, JSON.parse(JSON.stringify(current))].slice(-20);
    saveDesign(next);
    refresh();
    setHistoryTick((tick) => tick + 1);
  }, [current, refresh]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'z') return;
      const target = event.target as HTMLElement | null;
      if (target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA' || target?.isContentEditable) return;
      event.preventDefault();
      if (event.shiftKey) redo();
      else undo();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [redo, undo]);

  const stats: DesignStats | null = useMemo(() => (current ? getDesignStats(current) : null), [current]);

  const handleResize = useCallback(
    (blockId: string, newEnd: number) => {
      if (!current) return;
      const updated = resizeBlockInDesign(current, blockId, newEnd);
      commitDesign(updated);
    },
    [current, commitDesign],
  );

  const handleDeleteBlock = useCallback(
    (blockId: string) => {
      if (!current) return;
      const updated = removeBlockFromDesign(current, blockId);
      commitDesign(updated);
    },
    [current, commitDesign],
  );

  const handleMoveBlock = useCallback(
    (blockId: string, newStart: number) => {
      if (!current) return;
      const updated = moveBlockInDesign(current, blockId, newStart);
      commitDesign(updated);
    },
    [current, commitDesign],
  );

  const handleResolveOverlaps = useCallback(() => {
    if (!current) return;
    commitDesign(resolveDesignOverlaps(current));
  }, [current, commitDesign]);

  const handleSetTotalWeeks = useCallback(
    (weeks: number) => {
      if (!current) return;
      const updated = setDesignTotalWeeks(current, weeks);
      commitDesign(updated);
      const wpq = isMobile ? 8 : 13;
      const newCount = Math.max(1, Math.ceil(updated.totalWeeks / wpq));
      if (viewQuarter >= newCount) setViewQuarter(Math.max(0, newCount - 1));
    },
    [current, commitDesign, viewQuarter, isMobile],
  );

  const handleDuplicateBlock = useCallback(
    (blockId: string) => {
      if (!current) return;
      commitDesign(duplicateBlockInDesign(current, blockId));
    },
    [current, commitDesign],
  );

  const handleChangeBlockPhase = useCallback(
    (blockId: string, newPhase: PhaseKey) => {
      if (!current) return;
      if (!allowedSet.has(newPhase)) return;
      commitDesign(changeBlockPhase(current, blockId, newPhase));
    },
    [current, commitDesign, allowedSet],
  );

  const handleDropOnCanvas = useCallback(
    (weekNum: number, phaseKey: PhaseKey) => {
      if (!current) return;
      if (!allowedSet.has(phaseKey)) return;
      const updated = addBlockToDesign(current, phaseKey, weekNum);
      commitDesign(updated);
      setDragPhase(null);
    },
    [current, commitDesign, allowedSet],
  );

  const handleAddPreset = useCallback(
    (preset: MacrocycleDesign) => {
      saveDesign(preset);
      refresh();
      setCurrentId(preset.id);
      notifyIntelUpdated();
    },
    [refresh],
  );

  const handleLoadQuickTemplate = useCallback(
    (tpl: QuickMesoTemplate) => {
      let d = createEmptyDesignForDiscipline(effectiveDiscipline, `${tpl.label} (${effectiveDiscipline === 'pl' ? 'ПЛ' : 'ББ'})`);
      d.totalWeeks = tpl.weeks;
      const allowed = new Set<PhaseKey>(getAllowedPhaseKeysForDiscipline(effectiveDiscipline));
      const seq = (effectiveDiscipline === 'pl' ? tpl.pl : tpl.bb).filter((k) => allowed.has(k));
      if (seq.length === 0) return;
      const hasRecoveryAtEnd = RECOVERY_PHASES.has(seq[seq.length - 1]);
      const deloadWeeks = hasRecoveryAtEnd ? 1 : 0;
      const workSeq = hasRecoveryAtEnd ? seq.slice(0, -1) : seq;
      const workWeeks = Math.max(1, tpl.weeks - deloadWeeks);
      let cursor = 1;
      workSeq.forEach((pk, idx) => {
        const remainingSlots = workSeq.length - idx;
        const remainingWeeks = workWeeks - (cursor - 1);
        const dur = Math.max(1, Math.round(remainingWeeks / remainingSlots));
        if (cursor <= tpl.weeks) {
          d = addBlockToDesign(d, pk, cursor);
          const lastIdx = d.blocks.length - 1;
          if (lastIdx >= 0) {
            const end = Math.min(tpl.weeks, cursor + dur - 1);
            d = resizeBlockInDesign(d, d.blocks[lastIdx].id, end);
            cursor = end + 1;
          }
        }
      });
      if (hasRecoveryAtEnd && cursor <= tpl.weeks) {
        d = addBlockToDesign(d, seq[seq.length - 1], cursor);
        const lastIdx = d.blocks.length - 1;
        if (lastIdx >= 0) d = resizeBlockInDesign(d, d.blocks[lastIdx].id, tpl.weeks);
      }
      saveDesign(d);
      refresh();
      setCurrentId(d.id);
      notifyIntelUpdated();
    },
    [effectiveDiscipline, refresh],
  );

  const volumeConflict = useMemo(() => {
    if (!current || current.blocks.length === 0) return { maxRun: 0, runEndWeek: 0, overlapWeeks: 0, hasConflict: false };
    const weeksStress = new Array<boolean>(current.totalWeeks + 1).fill(false);
    const weeksRecovery = new Array<boolean>(current.totalWeeks + 1).fill(false);
    for (const b of current.blocks) {
      for (let w = Math.max(1, b.startWeek); w <= Math.min(current.totalWeeks, b.endWeek); w++) {
        if (RECOVERY_PHASES.has(b.phaseKey)) weeksRecovery[w] = true;
        else if (HIGH_STRESS_PHASES.has(b.phaseKey)) weeksStress[w] = true;
      }
    }
    let curRun = 0;
    let maxRun = 0;
    let runEndWeek = 0;
    for (let w = 1; w <= current.totalWeeks; w++) {
      if (weeksStress[w] && !weeksRecovery[w]) {
        curRun++;
        if (curRun > maxRun) {
          maxRun = curRun;
          runEndWeek = w;
        }
      } else {
        curRun = 0;
      }
    }
    const overlapWeeks = stats?.overlapWeeks ?? 0;
    return {
      maxRun,
      runEndWeek,
      overlapWeeks,
      hasConflict: maxRun >= 6 || overlapWeeks > 0,
    };
  }, [current, stats]);

  const handleInsertDeloadAtConflict = useCallback(() => {
    if (!current) return;
    const targetWeek = Math.min(current.totalWeeks, Math.max(1, volumeConflict.runEndWeek + 1));
    const updated = addBlockToDesign(current, 'deload', targetWeek);
    commitDesign(updated);
    notifyIntelUpdated();
  }, [current, volumeConflict.runEndWeek, commitDesign]);

  const handleNewDesign = useCallback(() => {
    let d = createEmptyDesignForDiscipline(activeDiscipline);
    const starter: PhaseKey = activeDiscipline === 'pl' ? 'gpp' : 'accumulation_hypertrophy';
    d = addBlockToDesign(d, starter, 1);
    d.name = activeDiscipline === 'pl' ? 'Новый ПЛ-макроцикл' : 'Новый ББ-макроцикл';
    saveDesign(d);
    refresh();
    setCurrentId(d.id);
  }, [refresh, activeDiscipline]);

  const handleNewDesignForDiscipline = useCallback(
    (disc: DesignerDiscipline) => {
      let d = createEmptyDesignForDiscipline(disc);
      // Быстрый старт: один базовый блок, чтобы таймлайн сразу не был пустым
      const starter: PhaseKey = disc === 'pl' ? 'gpp' : 'accumulation_hypertrophy';
      d = addBlockToDesign(d, starter, 1);
      // Подганиваем имя
      d.name = disc === 'pl' ? 'Новый ПЛ-макроцикл' : 'Новый ББ-макроцикл';
      saveDesign(d);
      refresh();
      setCurrentId(d.id);
      setActiveDiscipline(disc);
    },
    [refresh],
  );

  const handleDeleteDesign = useCallback(() => {
    if (!current) return;
    deleteDesign(current.id);
    refresh();
    setCurrentId(null);
  }, [current, refresh]);

  const handleSaveName = useCallback(
    (name: string) => {
      if (!current) return;
      const updated = { ...current, name };
      commitDesign(updated);
    },
    [current, commitDesign],
  );

  const handleDuplicate = useCallback(() => {
    if (!current) return;
    const dup: MacrocycleDesign = {
      ...JSON.parse(JSON.stringify(current)),
      id: 'design_' + Date.now(),
      name: current.name + ' (копия)',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    saveDesign(dup);
    refresh();
    setCurrentId(dup.id);
  }, [current, refresh]);

  const handleSaveSport = useCallback(
    (sport: MacrocycleDesign['sport']) => {
      if (!current) return;
      const updated = { ...current, sport, updatedAt: new Date().toISOString() };
      commitDesign(updated);
    },
    [current, commitDesign],
  );

  const handleDisciplineSwitch = useCallback(
    (disc: DesignerDiscipline) => {
      setActiveDiscipline(disc);
      if (!current) return;
      const targetSport: MacrocycleDesign['sport'] = disc === 'pl' ? 'powerlifting' : 'bodybuilding';
      if (current.sport !== targetSport) {
        handleSaveSport(targetSport);
      }
    },
    [current, handleSaveSport],
  );

  const handleLinkToProgram = useCallback(() => {
    if (!current || !linkProgramId) return;
    const prog = programs.find((p) => p.meta.id === linkProgramId);
    if (!prog) {
      setLinkMsg('⚠ Программа не найдена — сначала сохраните её в ручном конструкторе');
      return;
    }
    const linked = linkDesignToProgram(prog, current);
    const saved = trySaveUserProgram(linked, 'Привязка дизайна периодизации');
    if (saved.ok) {
      setLinkMsg(`🔗 Привязано к «${linked.meta.title}» — в редакторе появится карточка дизайна (шаг «Недели»)`);
    } else {
      setLinkMsg(
        saved.reason === 'invalid'
          ? '⚠ Не удалось привязать: программа в неверном формате'
          : '⚠ Не сохранено: нет места в хранилище',
      );
    }
  }, [current, linkProgramId, programs]);

  const editBlock = useMemo(() => {
    if (!editBlockId || !current) return null;
    return current.blocks.find((b) => b.id === editBlockId) || null;
  }, [editBlockId, current]);

  // Viewport for the timeline — адаптив
  const weeksPerQuarter = isMobile ? 8 : 13;
  const quarterCount = Math.max(1, Math.ceil((current?.totalWeeks || 52) / weeksPerQuarter));
  const quarterStart = viewQuarter * weeksPerQuarter + 1;
  const quarterEnd = Math.min(quarterStart + weeksPerQuarter - 1, current?.totalWeeks || 52);

  useEffect(() => {
    if (viewQuarter >= quarterCount) setViewQuarter(Math.max(0, quarterCount - 1));
  }, [quarterCount, viewQuarter]);

  // пресеты под дисциплину
  const plPresets = useMemo(() => getPLPresetDesigns(), []);
  const bbPresets = useMemo(() => getBBPresetDesigns(), []);
  // Топ-3 сплита: rankBBSplits перебирает все паттерны и считает скор —
  // раньше вызывался прямо в JSX на каждый рендер (каждый символ в полях
  // уровня/цели/дней). Теперь только при смене этих трёх значений.
  const bbTopSplits = useMemo(
    () =>
      rankBBSplits({
        level: bbLevel,
        goal: bbGoal as any,
        daysPerWeek: bbDays,
        // M2: пол профиля — иначе женские glute-сплиты не предлагались/предлагались
        // мужчинам (селектор без sex ведёт себя как «пол неизвестен»).
        sex: linked.profile?.settings?.personal?.sex,
      } as any).slice(0, 3),
    [bbLevel, bbGoal, bbDays, linked.profile?.settings?.personal?.sex],
  );
  const currentPresets = effectiveDiscipline === 'pl' ? plPresets : bbPresets;

  // несовместимые фазы в текущем дизайне
  const incompatibleBlocks = useMemo(() => {
    if (!current) return [] as DesignerPhaseBlock[];
    return current.blocks.filter((b) => !allowedSet.has(b.phaseKey));
  }, [current, allowedSet]);

  const accent = effectiveDiscipline === 'pl' ? ACCENT_PL : ACCENT_BB;
  const disciplineLabel = effectiveDiscipline === 'pl' ? 'Пауэрлифтинг' : 'Бодибилдинг';
  const disciplineIcon = effectiveDiscipline === 'pl' ? '🏋️' : '💪';
  const disciplineHint =
    effectiveDiscipline === 'pl' ? 'Сила · техника · взрыв (DE) · пик к помосту' : 'Масса · памп · сушка · пик формы';

  return (
    <div
      className="manual-constructor periodization-designer"
      style={{ maxWidth: 860, margin: '0 auto', padding: 12, color: '#fff' }}
    >
      <style>{`
        .periodization-designer * { box-sizing: border-box; }
        .pd-segment { display:flex; gap:4px; padding:4px; border-radius:12px; background:rgba(255,255,255,0.04); border:1px solid rgba(255,255,255,0.06);}
        .pd-seg-btn { flex:1; padding:10px 12px; border-radius:10px; font-size:12px; font-weight:800; cursor:pointer; border:1px solid transparent; transition:all .18s; min-height:44px; display:flex; align-items:center; justify-content:center; gap:6px; }
        .pd-seg-btn.active-pl { background:linear-gradient(135deg,#3b82f6,#1e40af); color:#fff; border-color:rgba(59,130,246,0.5); box-shadow:0 4px 14px rgba(59,130,246,0.3); }
        .pd-seg-btn.active-bb { background:linear-gradient(135deg,#ec4899,#be185d); color:#fff; border-color:rgba(236,72,153,0.5); box-shadow:0 4px 14px rgba(236,72,153,0.3); }
        .pd-seg-btn.idle { background:rgba(255,255,255,0.04); color:${DIM}; border-color:rgba(255,255,255,0.06); }
        .pd-palette-chip { min-height:44px; padding:8px 12px; border-radius:10px; font-size:11px; font-weight:700; cursor:grab; display:flex; align-items:center; gap:6px; user-select:none; touch-action:none; transition:transform .12s, box-shadow .12s; }
        .pd-timeline-scroll { overflow-x:auto; -webkit-overflow-scrolling:touch; scrollbar-width:thin; }
        .pd-timeline-scroll::-webkit-scrollbar { height:6px; }
        .pd-timeline-scroll::-webkit-scrollbar-thumb { background:rgba(255,255,255,0.12); border-radius:4px; }
        .pd-week-cell { width:36px; flex-shrink:0; text-align:center; font-size:10px; color:${DIM}; }
        @media (max-width: 560px) {
          .periodization-designer { padding:8px !important; }
          .pd-week-cell { width:34px; }
          .pd-palette-chip { font-size:11px; padding:10px 12px; }
          .pd-card-mobile { padding:12px !important; }
          .pd-header-row { flex-direction:column; align-items:stretch !important; }
          .pd-header-actions { width:100%; justify-content:space-between; }
          .pd-quarter-nav button, .pd-quarter-nav select { min-height:44px; }
          .pd-edit-sheet { position: fixed !important; bottom: 0; left: 0; right: 0; margin: 0 !important; border-radius: 16px 16px 0 0 !important; max-height: 85vh; overflow-y: auto; z-index: 40; box-shadow: 0 -10px 30px rgba(0,0,0,0.5); border: 1px solid rgba(255,255,255,0.12) !important; }
        }
      `}</style>

      {/* Header + дисциплина */}
      <div style={{ marginBottom: 10 }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 8,
            flexWrap: 'wrap',
            marginBottom: 8,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 17, fontWeight: 900, color: accent, letterSpacing: -0.2 }}>
              🎨 Дизайнер периодизации
            </span>
            <span
              style={{
                fontSize: 10,
                padding: '4px 8px',
                borderRadius: 8,
                background: accent + '18',
                border: '1px solid ' + accent + '33',
                color: accent,
                fontWeight: 700,
              }}
            >
              {disciplineIcon} {disciplineLabel}
            </span>
          </div>
          <div style={{ fontSize: 10, color: DIM, lineHeight: 1.4, maxWidth: 320 }}>{disciplineHint}</div>
        </div>

        {/* Сегмент ПЛ / ББ */}
        <div className="pd-segment" role="tablist" aria-label="Дисциплина периодизации">
          <button type="button"
            role="tab"
            aria-selected={effectiveDiscipline === 'pl'}
            onClick={() => handleDisciplineSwitch('pl')}
            className={`pd-seg-btn ${effectiveDiscipline === 'pl' ? 'active-pl' : 'idle'}`}
            style={{}}
          >
            🏋️ ПЛ{' '}
            <span style={{ opacity: effectiveDiscipline === 'pl' ? 0.9 : 0.6, fontWeight: 600 }}>Пауэрлифтинг</span>
          </button>
          <button type="button"
            role="tab"
            aria-selected={effectiveDiscipline === 'bb'}
            onClick={() => handleDisciplineSwitch('bb')}
            className={`pd-seg-btn ${effectiveDiscipline === 'bb' ? 'active-bb' : 'idle'}`}
          >
            💪 ББ{' '}
            <span style={{ opacity: effectiveDiscipline === 'bb' ? 0.9 : 0.6, fontWeight: 600 }}>Бодибилдинг</span>
          </button>
        </div>
        <div style={{ fontSize: 10, color: DIM, marginTop: 6, lineHeight: 1.4 }}>
          {effectiveDiscipline === 'pl'
            ? 'Периоды ПЛ: GPP → Накопление (сила) → Интенсификация → Мощностной/DE → Пик → Разгрузка → Техника → Переход. Без гипертрофийных “памп”-блоков ББ.'
            : 'Периоды ББ: GPP → Накопление (гипертрофия) → Накопление (сила) → Интенсификация → Кондиционный/памп → Пик → Разгрузка → Переход. Без техники/скоростных блоков ПЛ.'}
        </div>
        <div style={{ marginTop: 8, display: 'flex', gap: 6 }}>
          <button type="button"
            onClick={() => setShowHelp((v) => !v)}
            style={{
              ...btn,
              minHeight: 36,
              fontSize: 11,
              background: showHelp ? accent + '18' : 'rgba(255,255,255,0.04)',
              borderColor: showHelp ? accent + '44' : 'rgba(255,255,255,0.08)',
              color: showHelp ? accent : DIM,
            }}
          >
            {showHelp ? '✕ Скрыть справку' : '❓ Как пользоваться'}
          </button>
          <span style={{ fontSize: 10, color: DIM, alignSelf: 'center', lineHeight: 1.3 }}>
            Тап по фазе → тап по неделе — размещение без перетаскивания
          </span>
        </div>
        {showHelp && (
          <div
            style={{
              marginTop: 8,
              padding: 12,
              borderRadius: 10,
              background: 'rgba(255,255,255,0.03)',
              border: '1px solid rgba(255,255,255,0.06)',
              fontSize: 11,
              lineHeight: 1.5,
              color: '#fff',
            }}
          >
            <div style={{ fontWeight: 800, color: '#fff', marginBottom: 6 }}>
              📱 Телефон и ПК: тап по фазе → тап по неделе. Сдвиг блока — кнопками ◀ ▶ или выбором стартовой недели в
              редакторе.
            </div>
            <div>
              • <b>ПЛ</b>: GPP база → сила → DE/скорость → пик к помосту · <b>ББ</b>: гипертрофия объём → интенс → памп
              → пик формы
            </div>
            <div>
              • Таймлайн — кварталы по {isMobile ? 8 : 13} нед, свайп/кнопки ◀▶ · Список — удобно на узком экране
            </div>
            <div>• Тап по блоку — редактирование: длительность, сдвиг, смена фазы, дублирование, заметки</div>
            <div>
              • <b>Длительность</b> — слайдер 8-52 нед, чипы 12/16/24/52 · <b>Компакт</b> — убирает наложения
            </div>
            <div>• Применить — создаёт программу в ручном конструкторе (скелет или с упражнениями)</div>
          </div>
        )}
      </div>

      {/* Верх: выбор дизайна + действия */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 12,
          flexWrap: 'wrap',
          gap: 8,
        }}
        className="pd-header-row"
      >
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }} className="pd-header-actions">
          <button type="button"
            onClick={() => handleNewDesignForDiscipline(effectiveDiscipline)}
            style={{ ...btn, background: accent + '14', borderColor: accent + '55', color: accent, minHeight: 44 }}
          >
            ➕ Новый {effectiveDiscipline === 'pl' ? 'ПЛ' : 'ББ'}
          </button>
          <div style={{ flex: 1, minWidth: 200, maxWidth: 340 }}>
            <PhSelect
              label="Дизайн"
              title="Выбор дизайна"
              value={currentId || ''}
              accent={accent}
              options={[
                { id: '', label: '— выберите дизайн —', desc: `${designs.length} всего` },
                ...designs
                  .filter((d) => sportToDiscipline(d.sport) === effectiveDiscipline || d.sport === 'general')
                  .map((d) => ({ id: d.id, label: `${d.name}`, desc: `${d.blocks.length} бл · ${d.totalWeeks} нед` })),
                ...designs
                  .filter((d) => sportToDiscipline(d.sport) !== effectiveDiscipline && d.sport !== 'general')
                  .map((d) => ({ id: d.id, label: `${d.name} [${d.sport}]`, desc: `чужой · ${d.blocks.length} бл` })),
              ]}
              onChange={(v) => setCurrentId(v || null)}
            />
          </div>
          {current && (
            <button type="button" onClick={handleDeleteDesign} style={{ ...btn, color: '#ef4444', minHeight: 44, minWidth: 44 }}>
              🗑
            </button>
          )}
        </div>
        <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
          <span style={{ fontSize: 10, color: DIM }}>
            {designs.filter((d) => sportToDiscipline(d.sport) === effectiveDiscipline).length}{' '}
            {effectiveDiscipline === 'pl' ? 'ПЛ' : 'ББ'} · {designs.length} всего
          </span>
        </div>
      </div>

      {!current && (
        <div className="constructor-surface pd-card-mobile" style={CARD}>
          <div style={{ fontSize: 36, textAlign: 'center', marginBottom: 8 }}>
            {effectiveDiscipline === 'pl' ? '🏋️' : '💪'}
          </div>
          <div style={{ fontSize: 13, fontWeight: 800, color: '#fff', marginBottom: 6, textAlign: 'center' }}>
            {effectiveDiscipline === 'pl'
              ? 'Создайте ПЛ-дизайн: GPP → сила → пик'
              : 'Создайте ББ-дизайн: масса → интенсификация → сушка'}
          </div>
          <div style={{ fontSize: 11, color: DIM, marginBottom: 12, textAlign: 'center', lineHeight: 1.45 }}>
            {effectiveDiscipline === 'pl'
              ? 'ПЛ использует технику и мощностной блоки (DE/speed) — гипертрофийный памп исключён.'
              : 'ББ использует гипертрофию и кондиционный памп — техника/скоростные блоки ПЛ исключены.'}
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
            <button type="button"
              onClick={() => handleNewDesignForDiscipline(effectiveDiscipline)}
              style={{ ...btn, background: accent + '16', borderColor: accent + '55', color: accent, minHeight: 44 }}
            >
              ➕ Пустой {effectiveDiscipline === 'pl' ? 'ПЛ' : 'ББ'} дизайн
            </button>
            <button type="button"
              onClick={() => {
                const first = getPresetsForDiscipline(effectiveDiscipline)[0];
                if (first) handleAddPreset(first);
              }}
              style={{
                ...btn,
                background: accent + '22',
                borderColor: accent + '66',
                color: accent,
                minHeight: 44,
                fontWeight: 800,
              }}
            >
              ⚡ Быстрый старт
            </button>
          </div>
          <div style={{ marginTop: 14 }}>
            <div style={{ fontSize: 11, fontWeight: 800, color: '#fff', marginBottom: 8, textAlign: 'center' }}>
              📋 Готовые пресеты — {disciplineLabel} · тап чтобы загрузить
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: 8 }}>
              {getPresetsForDiscipline(effectiveDiscipline).map((p) => (
                <button type="button"
                  key={p.name}
                  onClick={() => handleAddPreset(p)}
                  style={{
                    ...btn,
                    background: effectiveDiscipline === 'pl' ? 'rgba(59,130,246,0.08)' : 'rgba(236,72,153,0.08)',
                    borderColor: effectiveDiscipline === 'pl' ? 'rgba(59,130,246,0.25)' : 'rgba(236,72,153,0.25)',
                    color: effectiveDiscipline === 'pl' ? '#60a5fa' : '#f472b6',
                    minHeight: 64,
                    textAlign: 'left',
                    lineHeight: 1.3,
                    padding: '10px 12px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4,
                    justifyContent: 'space-between',
                  }}
                >
                  <div>
                    <span style={{ fontWeight: 800, fontSize: 12 }}>{p.name}</span>
                    <br />
                    <span style={{ fontSize: 10, opacity: 0.75 }}>
                      {p.totalWeeks} нед · {p.blocks.length} фаз ·{' '}
                      {p.blocks.map((b) => PHASE_ICONS[b.phaseKey]).join(' ')}
                    </span>
                  </div>
                  <div style={{ display: 'flex', gap: 2, height: 6 }}>
                    {p.blocks.map((b, i) => (
                      <div
                        key={i}
                        style={{
                          flex: b.endWeek - b.startWeek + 1,
                          background: PHASE_COLORS[b.phaseKey],
                          borderRadius: 2,
                          minWidth: 6,
                        }}
                      />
                    ))}
                  </div>
                </button>
              ))}
            </div>
            <div style={{ display: 'flex', justifyContent: 'center', marginTop: 8 }}>
              <button type="button"
                onClick={() => {
                  const all = [...getPLPresetDesigns(), ...getBBPresetDesigns()];
                  all.forEach((p) => saveDesign(p));
                  refresh();
                }}
                style={{ ...btn, minHeight: 38, color: DIM }}
              >
                📚 Загрузить все пресеты (ПЛ+ББ)
              </button>
            </div>
          </div>
        </div>
      )}

      {current && (
        <>
          {/* Design info */}
          <div className="constructor-surface pd-card-mobile" style={{ ...CARD, borderLeft: `3px solid ${accent}` }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 8,
                gap: 8,
                flexWrap: 'wrap',
              }}
            >
              <input
                value={current.name}
                onChange={(e) => handleSaveName(e.target.value)}
                style={{
                  background: 'transparent',
                  border: 'none',
                  borderBottom: '1px dashed rgba(255,255,255,0.2)',
                  color: '#fff',
                  fontSize: 15,
                  fontWeight: 800,
                  flex: 1,
                  minWidth: 180,
                  outline: 'none',
                  paddingBottom: 4,
                }}
              />
              <span
                style={{
                  fontSize: 11,
                  color: DIM,
                  whiteSpace: 'nowrap',
                  background: 'rgba(255,255,255,0.04)',
                  padding: '6px 10px',
                  borderRadius: 8,
                  border: '1px solid rgba(255,255,255,0.06)',
                }}
              >
                {current.totalWeeks} нед · {current.blocks.length} бл
              </span>
            </div>
            <div style={{ display: 'flex', gap: 6, marginBottom: 10, flexWrap: 'wrap' }}>
              <button type="button"
                onClick={undo}
                disabled={pastRef.current.length === 0}
                style={{ ...btn, minHeight: 44, opacity: pastRef.current.length > 0 ? 1 : 0.4, flex: 1 }}
              >
                ↶ Отменить
              </button>
              <button type="button"
                onClick={redo}
                disabled={futureRef.current.length === 0}
                style={{ ...btn, minHeight: 44, opacity: futureRef.current.length > 0 ? 1 : 0.4, flex: 1 }}
              >
                ↷ Повторить
              </button>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 11, color: DIM, fontWeight: 700 }}>Режим:</span>
              <span
                style={{
                  fontSize: 12,
                  fontWeight: 800,
                  color: accent,
                  padding: '6px 10px',
                  borderRadius: 8,
                  background: accent + '14',
                  border: '1px solid ' + accent + '33',
                }}
              >
                {disciplineIcon} {disciplineLabel}
              </span>
              <span style={{ fontSize: 10, color: DIM }}>
                {current.blocks.length} фаз · {disciplineHint}
              </span>
            </div>
            {incompatibleBlocks.length > 0 && (
              <div
                role="alert"
                style={{
                  marginBottom: 10,
                  padding: 10,
                  borderRadius: 10,
                  background: 'rgba(239,68,68,0.08)',
                  border: '1px solid rgba(239,68,68,0.22)',
                  fontSize: 11,
                  lineHeight: 1.45,
                }}
              >
                <div style={{ fontWeight: 800, color: '#ef4444', marginBottom: 4 }}>
                  ⚠ {ruCount(incompatibleBlocks.length, RU_BLOCKS)} не из набора {disciplineLabel}
                </div>
                <div style={{ color: '#fff', marginBottom: 6 }}>
                  {incompatibleBlocks
                    .map(
                      (b) => `${PHASE_ICONS[b.phaseKey]} ${PHASE_LABELS_RU[b.phaseKey]} (${b.startWeek}–${b.endWeek})`,
                    )
                    .join(' · ')}
                </div>
                <div style={{ color: DIM, fontSize: 10 }}>
                  Эти фазы сохранены, но не характерны для {disciplineLabel}. Для чистого плана используйте палитру ниже
                  — лишние можно удалить.
                </div>
              </div>
            )}
            {/* Длительность */}
            <div
              style={{
                marginTop: 10,
                padding: 10,
                borderRadius: 10,
                background: 'rgba(255,255,255,0.03)',
                border: '1px solid rgba(255,255,255,0.06)',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <span style={{ fontSize: 11, fontWeight: 800, color: '#fff' }}>
                  ⏱ Длительность — {current.totalWeeks} нед
                </span>
                <span style={{ fontSize: 10, color: DIM }}>{Math.round(current.totalWeeks / 4.3)} мес</span>
              </div>
              <input
                type="range"
                min={8}
                max={52}
                step={1}
                value={current.totalWeeks}
                onChange={(e) => handleSetTotalWeeks(parseInt(e.target.value) || 16)}
                style={{ width: '100%', accentColor: accent }}
              />
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: DIM, marginTop: 2 }}>
                <span>8</span>
                <span>52</span>
              </div>
              <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
                {[12, 16, 24, 32, 52].map((w) => (
                  <button type="button"
                    key={w}
                    onClick={() => handleSetTotalWeeks(w)}
                    style={{
                      ...btn,
                      minHeight: 38,
                      flex: 1,
                      background: current.totalWeeks === w ? accent + '18' : 'rgba(255,255,255,0.04)',
                      borderColor: current.totalWeeks === w ? accent + '44' : 'rgba(255,255,255,0.08)',
                      color: current.totalWeeks === w ? accent : '#fff',
                      fontWeight: 800,
                    }}
                  >
                    {w}н
                  </button>
                ))}
              </div>
            </div>
            {stats && (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', fontSize: 11, color: DIM, marginTop: 10 }}>
                <span
                  style={{
                    padding: '6px 10px',
                    borderRadius: 8,
                    background: 'rgba(255,255,255,0.04)',
                    border: '1px solid rgba(255,255,255,0.06)',
                  }}
                >
                  📊 Занято: <b style={{ color: accent }}>{stats.usedWeeks}</b> нед
                </span>
                <span
                  style={{
                    padding: '6px 10px',
                    borderRadius: 8,
                    background: 'rgba(255,255,255,0.04)',
                    border: '1px solid rgba(255,255,255,0.06)',
                  }}
                >
                  🆓 Свободно: <b style={{ color: stats.freeWeeks > 0 ? '#f59e0b' : '#22c55e' }}>{stats.freeWeeks}</b>{' '}
                  нед
                </span>
                <span
                  style={{
                    padding: '6px 10px',
                    borderRadius: 8,
                    background: 'rgba(255,255,255,0.04)',
                    border: '1px solid rgba(255,255,255,0.06)',
                  }}
                >
                  📦 Блоков: <b>{stats.blockCount}</b>
                </span>
                {stats.overlapWeeks > 0 && (
                  <span
                    style={{
                      padding: '6px 10px',
                      borderRadius: 8,
                      background: 'rgba(239,68,68,0.12)',
                      border: '1px solid rgba(239,68,68,0.25)',
                      color: '#ef4444',
                    }}
                  >
                    ⚠ Перекр {stats.overlapWeeks}н
                  </span>
                )}
              </div>
            )}
            <div style={{ display: 'flex', gap: 6, marginTop: 10, flexWrap: 'wrap' }}>
              <button type="button" onClick={handleDuplicate} style={{ ...btn, fontSize: 11, minHeight: 44 }}>
                📋 Дублировать дизайн
              </button>
              <button type="button"
                onClick={handleResolveOverlaps}
                disabled={!stats || stats.overlapWeeks === 0}
                style={{ ...btn, fontSize: 11, minHeight: 44, opacity: stats && stats.overlapWeeks > 0 ? 1 : 0.4 }}
              >
                🧹 Компакт
              </button>
              <button type="button"
                onClick={() => setViewMode((m) => (m === 'timeline' ? 'list' : 'timeline'))}
                style={{
                  ...btn,
                  fontSize: 11,
                  minHeight: 44,
                  background: viewMode === 'list' ? accent + '18' : 'rgba(255,255,255,0.04)',
                  borderColor: viewMode === 'list' ? accent + '44' : 'rgba(255,255,255,0.08)',
                  color: viewMode === 'list' ? accent : '#fff',
                }}
              >
                {viewMode === 'timeline' ? '📋 Список' : '🗓 Таймлайн'}
              </button>
            </div>
            {/* Галерея шаблонов мезоциклов (1 клик) */}
            <div
              data-testid="meso-template-gallery"
              style={{
                marginTop: 10,
                padding: 10,
                borderRadius: 10,
                background: 'rgba(56,189,248,0.06)',
                border: '1px solid rgba(56,189,248,0.2)',
              }}
            >
              <div style={{ fontSize: 11, fontWeight: 800, color: '#38bdf8', marginBottom: 6 }}>
                ⚡ Шаблоны мезоциклов в 1 клик ({effectiveDiscipline === 'pl' ? 'ПЛ' : 'ББ'})
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: 6 }}>
                {QUICK_MESO_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => handleLoadQuickTemplate(tpl)}
                    style={{
                      ...btn,
                      minHeight: 44,
                      textAlign: 'left',
                      padding: '8px 10px',
                      background: 'rgba(24,24,27,0.55)',
                      borderColor: 'rgba(56,189,248,0.28)',
                      color: '#fff',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 2,
                    }}
                  >
                    <span style={{ fontSize: 11, fontWeight: 800, color: '#7dd3fc' }}>{tpl.label}</span>
                    <span style={{ fontSize: 10, color: '#fff', opacity: 0.78 }}>{tpl.hint}</span>
                  </button>
                ))}
              </div>
            </div>
            {/* Детектор конфликта объёма и интенсивности */}
            {volumeConflict.hasConflict && (
              <div
                role="alert"
                data-testid="meso-conflict-detector"
                style={{
                  marginTop: 10,
                  padding: 10,
                  borderRadius: 10,
                  background: 'rgba(245,158,11,0.1)',
                  border: '1px solid rgba(245,158,11,0.35)',
                  fontSize: 11,
                  lineHeight: 1.45,
                }}
              >
                <div style={{ fontWeight: 800, color: '#fbbf24', marginBottom: 4 }}>
                  ⚠️ Детектор конфликта объёма и интенсивности
                </div>
                <div style={{ color: '#fff', fontSize: 10, marginBottom: 6 }}>
                  {volumeConflict.maxRun >= 6
                    ? `Обнаружено ${volumeConflict.maxRun} нед. подряд высокой нагрузки без разгрузки (до нед. ${volumeConflict.runEndWeek}). `
                    : ''}
                  {volumeConflict.overlapWeeks > 0
                    ? `Наложений блоков: ${volumeConflict.overlapWeeks} нед. — возможен двойной стресс.`
                    : ''}
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {volumeConflict.maxRun >= 6 && (
                    <button
                      type="button"
                      onClick={handleInsertDeloadAtConflict}
                      style={{
                        ...btn,
                        minHeight: 44,
                        background: 'rgba(0,230,138,0.16)',
                        borderColor: 'rgba(0,230,138,0.45)',
                        color: ACCENT,
                      }}
                    >
                      ＋ Вставить разгрузку
                    </button>
                  )}
                  {volumeConflict.overlapWeeks > 0 && (
                    <button
                      type="button"
                      onClick={handleResolveOverlaps}
                      style={{
                        ...btn,
                        minHeight: 44,
                        background: 'rgba(244,63,94,0.16)',
                        borderColor: 'rgba(244,63,94,0.45)',
                        color: '#fda4af',
                      }}
                    >
                      🔧 Устранить наложения
                    </button>
                  )}
                </div>
              </div>
            )}
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 10, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 11, color: DIM, fontWeight: 700 }}>🔗 К программе:</span>
              <div style={{ flex: 1, minWidth: 180 }}>
                <PhSelect
                  label="Программа"
                  title="Привязка к программе"
                  value={linkProgramId}
                  accent={ACCENT}
                  options={[
                    { id: '', label: '— выберите программу —' },
                    ...programs.map((p) => ({ id: p.meta.id, label: p.meta.title, desc: String(p.meta.direction) })),
                  ]}
                  onChange={(v) => setLinkProgramId(v)}
                />
              </div>
              <button type="button"
                onClick={handleLinkToProgram}
                disabled={!linkProgramId}
                style={{
                  ...btn,
                  minHeight: 44,
                  background: 'rgba(0,230,138,0.08)',
                  borderColor: 'rgba(0,230,138,0.3)',
                  color: ACCENT,
                  opacity: linkProgramId ? 1 : 0.4,
                }}
              >
                🔗 Привязать
              </button>
            </div>
            {linkMsg && <div style={{ fontSize: 11, color: DIM, marginTop: 6, lineHeight: 1.4 }}>{linkMsg}</div>}
          </div>

          {/* Палитра фаз — без перетаскивания: тап по фазе → тап по неделе */}
          <div
            className="constructor-surface pd-card-mobile"
            style={{ ...CARD, borderLeft: `3px solid ${accent}`, position: 'relative', scrollMarginTop: 70 }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 8,
                gap: 6,
                flexWrap: 'wrap',
              }}
            >
              <div style={{ fontSize: 11, fontWeight: 800, color: '#fff' }}>
                🎨 Палитра — {disciplineLabel}{' '}
                {effectiveDiscipline === 'pl' ? '(сила/техника/DE)' : '(масса/памп/сушка)'}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ fontSize: 10, color: DIM }}>{allowedKeys.length} фаз</span>
                {isMobile && (
                  <button type="button"
                    onClick={() => setPaletteCollapsed((v) => !v)}
                    style={{
                      ...btn,
                      minHeight: 30,
                      padding: '4px 8px',
                      fontSize: 10,
                      background: paletteCollapsed ? 'rgba(255,255,255,0.04)' : accent + '14',
                      borderColor: paletteCollapsed ? 'rgba(255,255,255,0.08)' : accent + '33',
                      color: paletteCollapsed ? DIM : accent,
                    }}
                  >
                    {paletteCollapsed ? 'Развернуть' : 'Свернуть'}
                  </button>
                )}
              </div>
            </div>
            {(!paletteCollapsed || !isMobile) && (
              <>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {allowedKeys.map((pk) => {
                    const pkTyped = pk as PhaseKey;
                    return (
                      <div
                        key={pk}
                        role="button"
                        tabIndex={0}
                        aria-label={`Добавить блок ${PHASE_LABELS_RU[pkTyped]}`}
                        aria-pressed={dragPhase === pkTyped}
                        onClick={() => setDragPhase((previous) => (previous === pkTyped ? null : pkTyped))}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            setDragPhase((previous) => (previous === pkTyped ? null : pkTyped));
                          }
                        }}
                        className="pd-palette-chip"
                        style={{
                          flex: '1 1 130px',
                          whiteSpace: 'normal',
                          textAlign: 'left',
                          lineHeight: 1.3,
                          alignItems: 'center',
                          background: DESIGNER_PHASE_VISUAL[pkTyped].color + (dragPhase === pkTyped ? '44' : '1A'),
                          border:
                            '1px solid ' + DESIGNER_PHASE_VISUAL[pkTyped].color + (dragPhase === pkTyped ? '88' : '38'),
                          color: DESIGNER_PHASE_VISUAL[pkTyped].color,
                          boxShadow:
                            dragPhase === pkTyped ? `0 4px 12px ${DESIGNER_PHASE_VISUAL[pkTyped].color}33` : 'none',
                          transform: dragPhase === pkTyped ? 'scale(1.03)' : 'none',
                        }}
                      >
                        <span>{DESIGNER_PHASE_VISUAL[pkTyped].icon}</span>
                        <span>{DESIGNER_PHASE_VISUAL[pkTyped].label}</span>
                        {dragPhase === pkTyped && (
                          <span style={{ fontSize: 10, opacity: 0.9, marginLeft: 2 }}>→ тап по неделе</span>
                        )}
                      </div>
                    );
                  })}
                </div>
                <div style={{ fontSize: 10, color: DIM, marginTop: 8, lineHeight: 1.45 }}>
                  {effectiveDiscipline === 'pl'
                    ? 'ПЛ-палитра: техника и мощностной — скоростная/DE работа, нет “гипертрофия/памп” блоков ББ.'
                    : 'ББ-палитра: гипертрофия и кондиционный памп — объём/метабол. стресс, нет техники/скоростных блоков ПЛ.'}
                  {dragPhase && (
                    <span style={{ color: accent, marginLeft: 6, fontWeight: 700 }}>
                      Выбрано: {PHASE_LABELS_RU[dragPhase]} — тапните по неделе ниже ↓
                    </span>
                  )}
                </div>
              </>
            )}
          </div>
          {isMobile && paletteCollapsed && (
            <button type="button"
              onClick={() => setPaletteCollapsed(false)}
              aria-label="Развернуть палитру"
              style={{
                position: 'fixed',
                bottom: 16,
                right: 16,
                width: 56,
                height: 56,
                borderRadius: '50%',
                background: accent,
                color: '#0a0a0a',
                border: 'none',
                boxShadow: '0 8px 24px rgba(0,0,0,0.4)',
                fontSize: 20,
                zIndex: 30,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontWeight: 800,
              }}
            >
              🎨
            </button>
          )}

          {/* ── Фазы и подбор сплитов/циклов — отдельная кнопка/панель ── */}
          <div className="constructor-surface pd-card-mobile" style={{ ...CARD, borderLeft: `3px solid ${accent}` }}>
            <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
              <button type="button"
                onClick={() => setActivePanel('phases')}
                style={{
                  ...btn,
                  flex: 1,
                  minHeight: 44,
                  background: activePanel === 'phases' ? accent + '18' : 'rgba(255,255,255,0.04)',
                  borderColor: activePanel === 'phases' ? accent + '44' : 'rgba(255,255,255,0.08)',
                  color: activePanel === 'phases' ? accent : '#fff',
                  fontWeight: 800,
                }}
              >
                ⚙️ Фазы {disciplineLabel}
              </button>
              <button type="button"
                onClick={() => setActivePanel('splits')}
                style={{
                  ...btn,
                  flex: 1,
                  minHeight: 44,
                  background: activePanel === 'splits' ? accent + '18' : 'rgba(255,255,255,0.04)',
                  borderColor: activePanel === 'splits' ? accent + '44' : 'rgba(255,255,255,0.08)',
                  color: activePanel === 'splits' ? accent : '#fff',
                  fontWeight: 800,
                }}
              >
                🧩 Сплиты / Циклы
              </button>
            </div>

            {activePanel === 'phases' && (
              <div>
                <div style={{ fontSize: 11, fontWeight: 800, color: '#fff', marginBottom: 6 }}>
                  {effectiveDiscipline === 'pl'
                    ? '🏋️ Фазы ПЛ — как в ПЛ-авто (LMS циклы, прогрессия ПМ)'
                    : '💪 Фазы ББ — как в ББ-авто (объём/RIR/темп)'}
                </div>
                <div style={{ fontSize: 10, color: DIM, marginBottom: 8, lineHeight: 1.4 }}>
                  {effectiveDiscipline === 'pl'
                    ? 'ПЛ использует GPP → Накопление (сила) → Интенсификация → Мощностной (DE) → Пик → Разгрузка → Техника — каждая с шаблоном объёма/интенсивности как в СРЦ.'
                    : 'ББ использует GPP → Гипертрофия → Сила → Интенсификация → Кондиционный → Пик → Разгрузка — каждая с гипертрофийным уклоном (высокий объём, RIR 2-3).'}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: 8 }}>
                  {allowedKeys.map((pk) => {
                    const tmpl = getPhaseTemplate(pk as PhaseKey);
                    if (!tmpl) return null;
                    const color = PHASE_COLORS[pk as PhaseKey] || '#666';
                    const guide = getDisciplinePhaseGuide(effectiveDiscipline, pk as PhaseKey);
                    return (
                      <div
                        key={pk}
                        style={{
                          padding: 10,
                          borderRadius: 10,
                          background: color + '12',
                          border: `1px solid ${color}33`,
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 4,
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span style={{ fontSize: 14 }}>{PHASE_ICONS[pk as PhaseKey]}</span>
                          <span style={{ fontSize: 11, fontWeight: 800, color }}>
                            {PHASE_LABELS_RU[pk as PhaseKey]}
                          </span>
                          <span
                            style={{
                              marginLeft: 'auto',
                              fontSize: 10,
                              color: DIM,
                              background: 'rgba(0,0,0,0.18)',
                              padding: '2px 6px',
                              borderRadius: 6,
                            }}
                          >
                            {tmpl.weeks}н · {tmpl.volumeLevel}/{tmpl.intensityLevel}
                          </span>
                        </div>
                        <div style={{ fontSize: 10, color: '#fff', lineHeight: 1.35 }}>{tmpl.description}</div>
                        <div
                          style={{
                            fontSize: 10,
                            color: accent,
                            background: accent + '12',
                            border: `1px solid ${accent}22`,
                            borderRadius: 6,
                            padding: '4px 6px',
                            lineHeight: 1.3,
                          }}
                        >
                          {guide.tip} ·{' '}
                          <span style={{ color: DIM }}>
                            Авто: {guide.autoPeriod} → {guide.bbPhase}
                          </span>
                        </div>
                        <div style={{ fontSize: 10, color: DIM, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          <span>RPE {tmpl.rpeTarget}</span>
                          <span>· RIR {tmpl.rirTarget}</span>
                          <span>· {tmpl.frequencyDays} дн/нед</span>
                          <span>· {tmpl.focus}</span>
                        </div>
                        <button type="button"
                          onClick={() => {
                            const nextWeek = current
                              ? Math.max(1, current.blocks.reduce((m, b) => Math.max(m, b.endWeek), 0) + 1)
                              : 1;
                            if (current && nextWeek <= current.totalWeeks) handleDropOnCanvas(nextWeek, pk as PhaseKey);
                          }}
                          style={{
                            ...btn,
                            minHeight: 36,
                            marginTop: 4,
                            background: color + '18',
                            borderColor: color + '33',
                            color,
                          }}
                        >
                          ➕ Добавить
                        </button>
                      </div>
                    );
                  })}
                </div>
                {effectiveDiscipline === 'bb' && (
                  <div
                    style={{
                      marginTop: 10,
                      padding: 10,
                      borderRadius: 10,
                      background: 'rgba(255,255,255,0.03)',
                      border: '1px solid rgba(255,255,255,0.06)',
                    }}
                  >
                    <div style={{ fontSize: 11, fontWeight: 800, color: '#fff', marginBottom: 6 }}>
                      Детализация ББ-фаз (phase-periodization.ts)
                    </div>
                    {Object.entries(BB_PHASE_CONFIGS).map(([k, cfg]: any) => (
                      <div
                        key={k}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          fontSize: 10,
                          padding: '4px 0',
                          borderBottom: '1px solid rgba(255,255,255,0.04)',
                        }}
                      >
                        <span style={{ color: '#fff', fontWeight: 700 }}>{cfg.label}</span>
                        <span style={{ color: DIM }}>
                          RIR {cfg.rirRange[0]}-{cfg.rirRange[1]} · объём ×{cfg.volumeMultiplier} · {cfg.repRange[0]}-
                          {cfg.repRange[1]} повт
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {activePanel === 'splits' && (
              <div>
                <div style={{ fontSize: 11, fontWeight: 800, color: '#fff', marginBottom: 6 }}>
                  {effectiveDiscipline === 'pl'
                    ? '🏆 Подбор СРЦ-цикла (ПЛ) — ранжирование и сравнение'
                    : '💪 Подбор ББ-сплита — ранжирование и сравнение'}
                </div>
                <div style={{ fontSize: 10, color: DIM, marginBottom: 8, lineHeight: 1.4 }}>
                  {effectiveDiscipline === 'pl'
                    ? 'СРЦ-циклы ранжируются по уровню/цели/дням как в ПЛ-авто (rankCycles). Сравните два цикла по периодам, уровню и дням/нед.'
                    : 'ББ-сплиты ранжируются по уровню/цели/дням как в ББ-авто (rankBBSplits). Сравните два сплита по частоте, объёму и дням/нед.'}
                </div>

                {effectiveDiscipline === 'pl' ? (
                  <div>
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr',
                        gap: 8,
                        marginBottom: 8,
                      }}
                    >
                      <div>
                        <PhSelect
                          label="Уровень"
                          title="Уровень ПЛ"
                          value={plLevel}
                          accent={accent}
                          options={['novice', 'II-KMS', 'KMS-MS', 'MS-MSMK', 'intermediate'].map((l) => ({
                            id: l,
                            label: l,
                          }))}
                          onChange={setPlLevel}
                        />
                      </div>
                      <div>
                        <div style={{ fontSize: 10, color: DIM, marginBottom: 3, fontWeight: 700 }}>Дней/нед</div>
                        <input
                          type="number"
                          min={2}
                          max={6}
                          value={plDays}
                          onChange={(e) => setPlDays(parseInt(e.target.value) || 3)}
                          style={{
                            width: '100%',
                            background: '#18181b',
                            color: '#fff',
                            border: '1px solid rgba(255,255,255,0.08)',
                            borderRadius: 8,
                            padding: '10px',
                            minHeight: 44,
                            boxSizing: 'border-box',
                          }}
                        />
                      </div>
                    </div>
                    <div style={{ fontSize: 10, color: accent, fontWeight: 700, marginBottom: 4 }}>
                      ⭐ Топ-3 цикла для ПЛ (rankCycles)
                    </div>
                    <div style={{ display: 'grid', gap: 6, marginBottom: 10 }}>
                      {rankCycles({
                        goal: 'strength' as any,
                        level: plLevel as any,
                        daysPerWeek: plDays,
                        direction: 'powerlifting' as any,
                        mode: 'natural',
                      })
                        .slice(0, 3)
                        .map((r, idx) => (
                          <div
                            key={r.cycle.meta.id}
                            style={{
                              padding: 8,
                              borderRadius: 8,
                              background: idx === 0 ? accent + '14' : 'rgba(255,255,255,0.03)',
                              border: `1px solid ${idx === 0 ? accent + '33' : 'rgba(255,255,255,0.06)'}`,
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              gap: 8,
                            }}
                          >
                            <div style={{ minWidth: 0 }}>
                              <div style={{ fontSize: 11, fontWeight: 800, color: idx === 0 ? accent : '#fff' }}>
                                {idx === 0 ? '★ ' : ''}
                                {r.cycle.meta.title}
                              </div>
                              <div style={{ fontSize: 10, color: DIM }}>
                                {r.cycle.meta.period} · {r.cycle.meta.level} · {r.cycle.meta.sessionsPerWeek} дн/нед ·{' '}
                                {r.cycle.meta.weeks} нед · скор {r.score}
                              </div>
                            </div>
                            <button type="button"
                              onClick={() => {
                                // Мост «Периодизация → ПЛ-авто»: payload kind 'cycle' + переключение
                                // трека (как CycleCatalog для арм/SS). SRCBBScreen применит свежий
                                // payload при монтировании (ts ≤ 5 мин) и пересоберёт план.
                                applyToPlanner({
                                  kind: 'cycle',
                                  label: 'Цикл ПЛ: ' + r.cycle.meta.title,
                                  data: { cycleId: r.cycle.meta.id },
                                  source: 'intellectual',
                                  targetCycleId: r.cycle.meta.id,
                                });
                                try {
                                  setPlanningTrack('pl');
                                } catch {
                                  /* ignore */
                                }
                                try {
                                  window.dispatchEvent(new CustomEvent('planning-track-open', { detail: 'pl' }));
                                } catch {
                                  /* ignore */
                                }
                              }}
                              style={{
                                ...btn,
                                minHeight: 36,
                                background: accent + '18',
                                borderColor: accent + '33',
                                color: accent,
                              }}
                            >
                              Применить
                            </button>
                          </div>
                        ))}
                    </div>
                    <button type="button"
                      onClick={() => setPlShowCompare((v) => !v)}
                      style={{
                        ...btn,
                        width: '100%',
                        minHeight: 44,
                        marginBottom: 6,
                        background: plShowCompare ? accent + '18' : 'rgba(255,255,255,0.04)',
                        borderColor: plShowCompare ? accent + '44' : 'rgba(255,255,255,0.08)',
                        color: plShowCompare ? accent : '#fff',
                        fontWeight: 800,
                      }}
                    >
                      {plShowCompare ? '✕ Скрыть сравнение' : '⚖️ Сравнить два цикла (отдельная кнопка)'}
                    </button>
                    {plShowCompare && (
                      <>
                        <div
                          style={{
                            display: 'grid',
                            gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr',
                            gap: 8,
                            marginBottom: 6,
                          }}
                        >
                          <PhSelect
                            label="Цикл A"
                            title="Цикл A"
                            value={plCycleA}
                            accent={accent}
                            options={LMS_CYCLES.filter((c) => (c.meta.direction as string) !== 'bodybuilding')
                              .slice(0, 30)
                              .map((c) => ({ id: c.meta.id, label: c.meta.title, desc: String(c.meta.level) }))}
                            onChange={setPlCycleA}
                          />
                          <PhSelect
                            label="Цикл B"
                            title="Цикл B"
                            value={plCycleB}
                            accent={accent}
                            options={LMS_CYCLES.filter((c) => (c.meta.direction as string) !== 'bodybuilding')
                              .slice(0, 30)
                              .map((c) => ({ id: c.meta.id, label: c.meta.title, desc: String(c.meta.level) }))}
                            onChange={setPlCycleB}
                          />
                        </div>
                        {(() => {
                          const a = LMS_CYCLES.find((c) => c.meta.id === plCycleA);
                          const b = LMS_CYCLES.find((c) => c.meta.id === plCycleB);
                          if (!a || !b) return null;
                          return (
                            <div
                              style={{
                                display: 'grid',
                                gridTemplateColumns: '1fr 1fr 1fr',
                                gap: 4,
                                fontSize: 10,
                                background: 'rgba(255,255,255,0.03)',
                                borderRadius: 8,
                                padding: 8,
                                border: '1px solid rgba(255,255,255,0.06)',
                                overflowX: 'auto',
                              }}
                            >
                              <div style={{ color: DIM, fontWeight: 700 }}>Параметр</div>
                              <div style={{ color: '#60a5fa', fontWeight: 700, textAlign: 'center' }}>
                                {a.meta.title.slice(0, 18)}
                              </div>
                              <div style={{ color: '#a78bfa', fontWeight: 700, textAlign: 'center' }}>
                                {b.meta.title.slice(0, 18)}
                              </div>
                              <div style={{ color: DIM }}>Период</div>
                              <div style={{ textAlign: 'center' }}>{a.meta.period}</div>
                              <div style={{ textAlign: 'center' }}>{b.meta.period}</div>
                              <div style={{ color: DIM }}>Уровень</div>
                              <div style={{ textAlign: 'center' }}>{a.meta.level}</div>
                              <div style={{ textAlign: 'center' }}>{b.meta.level}</div>
                              <div style={{ color: DIM }}>Направ.</div>
                              <div style={{ textAlign: 'center' }}>{a.meta.direction}</div>
                              <div style={{ textAlign: 'center' }}>{b.meta.direction}</div>
                              <div style={{ color: DIM }}>Дн/нед</div>
                              <div style={{ textAlign: 'center' }}>{a.meta.sessionsPerWeek}</div>
                              <div style={{ textAlign: 'center' }}>{b.meta.sessionsPerWeek}</div>
                              <div style={{ color: DIM }}>Недель</div>
                              <div style={{ textAlign: 'center' }}>{a.meta.weeks}</div>
                              <div style={{ textAlign: 'center' }}>{b.meta.weeks}</div>
                              <div style={{ color: DIM }}>Прогр./нед</div>
                              <div style={{ textAlign: 'center' }}>{(a.meta.correctionPct * 100).toFixed(2)}%</div>
                              <div style={{ textAlign: 'center' }}>{(b.meta.correctionPct * 100).toFixed(2)}%</div>
                            </div>
                          );
                        })()}
                      </>
                    )}
                  </div>
                ) : (
                  <div>
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr 1fr',
                        gap: 8,
                        marginBottom: 8,
                      }}
                    >
                      <div>
                        <PhSelect
                          label="Уровень ББ"
                          title="Уровень ББ"
                          value={bbLevel}
                          accent={accent}
                          options={['beginner', 'intermediate', 'advanced', 'enhanced'].map((l) => ({
                            id: l,
                            label: l,
                          }))}
                          onChange={setBbLevel}
                        />
                      </div>
                      <div>
                        <PhSelect
                          label="Цель"
                          title="Цель ББ"
                          value={bbGoal}
                          accent={accent}
                          options={['mass', 'cut', 'recomp', 'maintenance', 'strength_mass'].map((g) => ({
                            id: g,
                            label: g,
                          }))}
                          onChange={setBbGoal}
                        />
                      </div>
                      <div>
                        <div style={{ fontSize: 10, color: DIM, marginBottom: 3, fontWeight: 700 }}>Дней/нед</div>
                        <input
                          type="number"
                          min={2}
                          max={7}
                          value={bbDays}
                          onChange={(e) => setBbDays(parseInt(e.target.value) || 4)}
                          style={{
                            width: '100%',
                            background: '#18181b',
                            color: '#fff',
                            border: '1px solid rgba(255,255,255,0.08)',
                            borderRadius: 8,
                            padding: '10px',
                            minHeight: 44,
                            boxSizing: 'border-box',
                          }}
                        />
                      </div>
                    </div>
                    <div style={{ fontSize: 10, color: accent, fontWeight: 700, marginBottom: 4 }}>
                      ⭐ Топ-3 сплита для ББ (rankBBSplits)
                    </div>
                    <div style={{ display: 'grid', gap: 6, marginBottom: 10 }}>
                      {bbTopSplits.map((r, idx) => (
                        <div
                          key={r.pattern.id}
                          style={{
                            padding: 8,
                            borderRadius: 8,
                            background: idx === 0 ? accent + '14' : 'rgba(255,255,255,0.03)',
                            border: `1px solid ${idx === 0 ? accent + '33' : 'rgba(255,255,255,0.06)'}`,
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: 8,
                          }}
                        >
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontSize: 11, fontWeight: 800, color: idx === 0 ? accent : '#fff' }}>
                              {idx === 0 ? '★ ' : ''}
                              {r.pattern.name}
                            </div>
                            <div style={{ fontSize: 10, color: DIM }}>
                              {r.pattern.rotationDays}д ротация · {r.pattern.sessionsPerRotation} тр/рот · скор{' '}
                              {r.score} · {r.rationale[0] || ''}
                            </div>
                          </div>
                          <button type="button"
                            onClick={() =>
                              applyToPlanner({
                                kind: 'split',
                                label: 'Сплит ББ: ' + r.pattern.name,
                                data: { cycle: [[r.pattern.id]], name: r.pattern.name },
                              } as any)
                            }
                            style={{
                              ...btn,
                              minHeight: 36,
                              background: accent + '18',
                              borderColor: accent + '33',
                              color: accent,
                            }}
                          >
                            Применить
                          </button>
                        </div>
                      ))}
                    </div>
                    <button type="button"
                      onClick={() => setBbShowCompare((v) => !v)}
                      style={{
                        ...btn,
                        width: '100%',
                        minHeight: 44,
                        marginBottom: 6,
                        background: bbShowCompare ? accent + '18' : 'rgba(255,255,255,0.04)',
                        borderColor: bbShowCompare ? accent + '44' : 'rgba(255,255,255,0.08)',
                        color: bbShowCompare ? accent : '#fff',
                        fontWeight: 800,
                      }}
                    >
                      {bbShowCompare ? '✕ Скрыть сравнение' : '⚖️ Сравнить два сплита (отдельная кнопка)'}
                    </button>
                    {bbShowCompare && (
                      <>
                        <div
                          style={{
                            display: 'grid',
                            gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr',
                            gap: 8,
                            marginBottom: 6,
                          }}
                        >
                          <PhSelect
                            label="Сплит A"
                            title="Сплит A"
                            value={bbSplitA}
                            accent={accent}
                            options={SPLIT_PATTERNS.slice(0, 24).map((p) => ({
                              id: p.id,
                              label: p.name,
                              desc: `${p.sessionsPerRotation}/${p.rotationDays}д`,
                            }))}
                            onChange={setBbSplitA}
                          />
                          <PhSelect
                            label="Сплит B"
                            title="Сплит B"
                            value={bbSplitB}
                            accent={accent}
                            options={SPLIT_PATTERNS.slice(0, 24).map((p) => ({
                              id: p.id,
                              label: p.name,
                              desc: `${p.sessionsPerRotation}/${p.rotationDays}д`,
                            }))}
                            onChange={setBbSplitB}
                          />
                        </div>
                        {(() => {
                          const a = SPLIT_PATTERNS.find((p) => p.id === bbSplitA);
                          const b = SPLIT_PATTERNS.find((p) => p.id === bbSplitB);
                          if (!a || !b) return null;
                          const aEff = ((a.sessionsPerRotation * 7) / a.rotationDays).toFixed(1);
                          const bEff = ((b.sessionsPerRotation * 7) / b.rotationDays).toFixed(1);
                          return (
                            <div
                              style={{
                                display: 'grid',
                                gridTemplateColumns: '1fr 1fr 1fr',
                                gap: 4,
                                fontSize: 10,
                                background: 'rgba(255,255,255,0.03)',
                                borderRadius: 8,
                                padding: 8,
                                border: '1px solid rgba(255,255,255,0.06)',
                                overflowX: 'auto',
                              }}
                            >
                              <div style={{ color: DIM, fontWeight: 700 }}>Параметр</div>
                              <div style={{ color: '#f472b6', fontWeight: 700, textAlign: 'center' }}>
                                {a.name.slice(0, 16)}
                              </div>
                              <div style={{ color: '#60a5fa', fontWeight: 700, textAlign: 'center' }}>
                                {b.name.slice(0, 16)}
                              </div>
                              <div style={{ color: DIM }}>Ротация</div>
                              <div style={{ textAlign: 'center' }}>{a.rotationDays}д</div>
                              <div style={{ textAlign: 'center' }}>{b.rotationDays}д</div>
                              <div style={{ color: DIM }}>Тр/ротация</div>
                              <div style={{ textAlign: 'center' }}>{a.sessionsPerRotation}</div>
                              <div style={{ textAlign: 'center' }}>{b.sessionsPerRotation}</div>
                              <div style={{ color: DIM }}>Эфф. дн/нед</div>
                              <div style={{ textAlign: 'center' }}>{aEff}</div>
                              <div style={{ textAlign: 'center' }}>{bEff}</div>
                              <div style={{ color: DIM }}>Направ.</div>
                              <div style={{ textAlign: 'center' }}>{a.direction || 'both'}</div>
                              <div style={{ textAlign: 'center' }}>{b.direction || 'both'}</div>
                              <div style={{ color: DIM }}>Уровни</div>
                              <div style={{ textAlign: 'center', fontSize: 10 }}>{a.level.join('/')}</div>
                              <div style={{ textAlign: 'center', fontSize: 10 }}>{b.level.join('/')}</div>
                            </div>
                          );
                        })()}
                      </>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* ── 🧠 Единый инструмент: микро • делод • прогрессия • трекер — грамотно объединённые, не просто перемещённые ── */}
          <div
            className="constructor-surface pd-card-mobile"
            style={{
              ...CARD,
              borderLeft: `3px solid ${accent}`,
              background: `linear-gradient(135deg, ${accent}08, rgba(0,0,0,0))`,
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 8,
                gap: 6,
                flexWrap: 'wrap',
              }}
            >
              <div style={{ fontSize: 12, fontWeight: 800, color: '#fff' }}>🧠 Единый инструмент</div>
              <span
                style={{
                  fontSize: 10,
                  color: DIM,
                  background: 'rgba(255,255,255,0.04)',
                  padding: '4px 8px',
                  borderRadius: 6,
                  border: '1px solid rgba(255,255,255,0.06)',
                }}
              >
                {current
                  ? `${current.totalWeeks} нед · ${disciplineLabel} · ${current.blocks.length} фаз`
                  : 'Выберите дизайн'}
              </span>
            </div>
            <div style={{ fontSize: 10, color: DIM, marginBottom: 8, lineHeight: 1.4 }}>
              Микро, делод, прогрессия, трекер и тейпер работают на <b style={{ color: '#fff' }}>одних данных</b> —
              текущем дизайне. Изменение блока сразу отражается во всех пяти представлениях. Не дубли, а единый поток.
            </div>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: isMobile ? '1fr 1fr' : 'repeat(5, 1fr)',
                gap: 6,
                marginBottom: 10,
              }}
            >
              {[
                { id: 'micro', icon: '🗓️', label: 'Микро' },
                { id: 'deload', icon: '🧘', label: 'Делод' },
                { id: 'progression', icon: '📈', label: 'Прогр.' },
                { id: 'tracker', icon: '📊', label: 'Трекер' },
                { id: 'taper', icon: '🔻', label: 'Тейпер' },
              ].map((tab) => (
                <button type="button"
                  key={tab.id}
                  onClick={() => setUnifiedMode(tab.id as any)}
                  style={{
                    padding: '8px 6px',
                    borderRadius: 10,
                    fontSize: 11,
                    fontWeight: 800,
                    cursor: 'pointer',
                    minHeight: 44,
                    border: unifiedMode === tab.id ? `1px solid ${accent}` : '1px solid rgba(255,255,255,0.08)',
                    background: unifiedMode === tab.id ? `${accent}18` : 'rgba(255,255,255,0.04)',
                    color: unifiedMode === tab.id ? accent : '#fff',
                  }}
                >
                  <span style={{ fontSize: 14 }}>{tab.icon}</span>
                  <br />
                  {tab.label}
                </button>
              ))}
            </div>

            {unifiedMode === 'micro' && (
              <div>
                <div style={{ fontSize: 11, fontWeight: 700, color: '#fff', marginBottom: 4 }}>
                  🗓️ Микроциклы — понедельная разбивка текущего дизайна
                </div>
                <div style={{ fontSize: 10, color: DIM, marginBottom: 6, lineHeight: 1.4 }}>
                  Каждая неделя дизайна раскрыта как микроцикл: фаза, объём/интенсивность из шаблона ББ/ПЛ.
                  Синхронизировано с таймлайном — правка блока меняет микро.
                </div>
                {!current || current.blocks.length === 0 ? (
                  <div
                    style={{
                      padding: 12,
                      textAlign: 'center',
                      color: DIM,
                      fontSize: 11,
                      border: '1px dashed rgba(255,255,255,0.08)',
                      borderRadius: 8,
                    }}
                  >
                    Добавьте блоки в дизайн — микроциклы появятся здесь
                  </div>
                ) : (
                  <div style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: isMobile ? '40px 1fr 64px 58px' : '36px 1fr 70px 60px',
                        gap: 4,
                        padding: '8px 8px',
                        fontSize: isMobile ? 11 : 10,
                        fontWeight: 700,
                        color: '#fff',
                        textTransform: 'uppercase',
                        minWidth: 0,
                      }}
                    >
                      <span>Нед</span>
                      <span>Фаза</span>
                      <span>Объём</span>
                      <span>Нагрузка</span>
                    </div>
                    {getDesignVolumeCurve(current)
                      .slice(0, Math.min(24, current.totalWeeks))
                      .map((pt) => {
                        const block = current.blocks.find((b) => pt.week >= b.startWeek && pt.week <= b.endWeek);
                        const tmpl = block ? getPhaseTemplate(block.phaseKey) : null;
                        return (
                          <div
                            key={pt.week}
                            style={{
                              display: 'grid',
                              gridTemplateColumns: isMobile ? '40px 1fr 64px 58px' : '36px 1fr 70px 60px',
                              gap: 4,
                              padding: '8px 8px',
                              fontSize: isMobile ? 11 : 10,
                              borderTop: '1px solid rgba(255,255,255,0.04)',
                              background: pt.week % 2 === 0 ? 'rgba(255,255,255,0.02)' : 'transparent',
                              alignItems: 'center',
                              minWidth: 0,
                            }}
                          >
                            <span style={{ fontWeight: 700, color: pt.color }}>{pt.week}</span>
                            <span
                              style={{
                                color: pt.color,
                                fontWeight: 600,
                                display: 'flex',
                                alignItems: 'center',
                                gap: 4,
                              }}
                            >
                              <span>{block ? PHASE_ICONS[block.phaseKey] : '—'}</span>
                              {pt.label}
                            </span>
                            <span
                              style={{ color: pt.volume >= 4 ? '#f59e0b' : pt.volume >= 3 ? '#22c55e' : '#60a5fa' }}
                            >
                              {tmpl ? `${tmpl.volumeLevel} · ${pt.volume}/5` : '—'}
                            </span>
                            <span style={{ color: pt.intensity >= 3 ? '#ef4444' : '#22c55e' }}>
                              {tmpl ? `RIR ${tmpl.rirTarget}` : '—'}
                            </span>
                          </div>
                        );
                      })}
                    {current.totalWeeks > 24 && (
                      <div style={{ fontSize: 10, color: DIM, textAlign: 'center', padding: 6 }}>
                        … ещё {ruCount(current.totalWeeks - 24, RU_WEEKS)} — см. таймлайн/график
                      </div>
                    )}
                    <div style={{ marginTop: 8, display: 'flex', gap: 6 }}>
                      <button type="button"
                        onClick={() => {
                          const seq = current.blocks
                            .map(
                              (b) => (PHASE_LABELS_RU[b.phaseKey] || b.phaseKey) + ' ' + b.startWeek + '-' + b.endWeek,
                            )
                            .join(' → ');
                          const first = current.blocks[0] ? getPhaseTemplate(current.blocks[0].phaseKey) : null;
                          const vmap: Record<string, number> = {
                            very_low: 0.7,
                            low: 0.85,
                            medium: 1,
                            high: 1.15,
                            very_high: 1.3,
                          };
                          applyToPlanner({
                            kind: 'pri',
                            label: 'Микро: ' + seq,
                            data: { volumeMult: first ? (vmap[first.volumeLevel] ?? 1) : 1, rirShift: 0 },
                          });
                        }}
                        style={{
                          ...btn,
                          flex: 1,
                          minHeight: 38,
                          background: accent + '18',
                          borderColor: accent + '33',
                          color: accent,
                        }}
                      >
                        🛠 Применить микро к планировщику
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {unifiedMode === 'deload' && (
              <div>
                <div style={{ fontSize: 11, fontWeight: 700, color: '#fff', marginBottom: 4 }}>
                  🧘 Делод — авто-расписание + наложение на дизайн
                </div>
                <div style={{ fontSize: 10, color: DIM, marginBottom: 6, lineHeight: 1.4 }}>
                  Делод-недели подсвечены из дизайна (<span style={{ color: '#60a5fa' }}>синий</span>) и сопоставлены с
                  авто-расписанием по ACWR/HRV/сну. Красный — риск перетренированности.
                </div>
                {(() => {
                  const weeks = current?.totalWeeks || 12;
                  const srs = (() => {
                    try {
                      return loadSRPESessions();
                    } catch {
                      return [];
                    }
                  })();
                  const acwr = (() => {
                    try {
                      return srs.length >= 2 ? acuteChronicRatio(toDailyLoads(srs as any)) : null;
                    } catch {
                      return null;
                    }
                  })() as any;
                  const mono = (() => {
                    try {
                      return srs.length >= 7 ? weeklyMonotony(toDailyLoads(srs as any)) : null;
                    } catch {
                      return null;
                    }
                  })() as any;
                  const ot = (() => {
                    try {
                      return detectOvertraining({
                        performanceDecline: 0,
                        hrvSuppression: 0,
                        restingHRIncrease: 0,
                        sleepHours: 7,
                        sleepQuality: 3,
                        moodDisturbance: false,
                        appetiteLoss: false,
                        frequentIllness: false,
                        jointPainIncrease: false,
                        trainingMotivation: 3,
                        rpeInflation: (acwr?.ratio ?? 0) > 1.5,
                        recoveryTimeExtension: false,
                        libidoDecrease: false,
                      });
                    } catch {
                      return { riskPercent: 0, deloadUrgency: 'normal', recommendation: '—' } as any;
                    }
                  })();
                  const sched = (() => {
                    try {
                      return autoSchedule({
                        goal: effectiveDiscipline === 'pl' ? 'strength' : 'hypertrophy',
                        level: 'intermediate',
                        weeksUntilGoal: weeks,
                        currentWeek: 0,
                        fatigueLevel: 0.3,
                        recoveryLevel: 0.7,
                        overtrainingRisk: ot.riskPercent,
                        acwr: acwr?.ratio ?? null,
                        monotony: mono?.monotony ?? null,
                        strain: mono?.strain ?? null,
                      });
                    } catch {
                      return { weeks: [], deloadWeeks: [], warnings: [] } as any;
                    }
                  })();
                  const designDeloads = current
                    ? current.blocks
                        .filter((b) => b.phaseKey === 'deload' || b.phaseKey === 'transition')
                        .flatMap((b) => Array.from({ length: b.endWeek - b.startWeek + 1 }, (_, i) => b.startWeek + i))
                    : [];
                  return (
                    <div>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8, fontSize: 10 }}>
                        <span
                          style={{
                            padding: '4px 8px',
                            borderRadius: 6,
                            background: 'rgba(96,165,250,0.12)',
                            border: '1px solid rgba(96,165,250,0.25)',
                            color: '#60a5fa',
                          }}
                        >
                          Делод в дизайне: {designDeloads.length ? designDeloads.join(', ') : '—'}
                        </span>
                        <span
                          style={{
                            padding: '4px 8px',
                            borderRadius: 6,
                            background: ot.riskPercent >= 50 ? 'rgba(239,68,68,0.12)' : 'rgba(34,197,94,0.08)',
                            border: `1px solid ${ot.riskPercent >= 50 ? 'rgba(239,68,68,0.25)' : 'rgba(34,197,94,0.2)'}`,
                            color: ot.riskPercent >= 50 ? '#ef4444' : '#22c55e',
                          }}
                        >
                          Риск {ot.riskPercent}% · {ot.deloadUrgency}
                        </span>
                        {acwr && (
                          <span
                            style={{
                              padding: '4px 8px',
                              borderRadius: 6,
                              background: 'rgba(255,255,255,0.04)',
                              border: '1px solid rgba(255,255,255,0.06)',
                              color: DIM,
                            }}
                          >
                            ACWR {acwr.ratio.toFixed(2)}
                          </span>
                        )}
                      </div>
                      <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap', marginBottom: 8 }}>
                        {Array.from({ length: Math.min(weeks, 24) }, (_, i) => {
                          const w = i + 1;
                          const isDesignDeload = designDeloads.includes(w);
                          const isAutoDeload = sched.deloadWeeks.includes(w);
                          const bg = isDesignDeload ? '#60a5fa' : isAutoDeload ? '#a78bfa' : 'rgba(255,255,255,0.04)';
                          const label = isDesignDeload ? 'Д' : isAutoDeload ? 'А' : String(w);
                          return (
                            <div
                              key={w}
                              title={`Нед ${w}${isDesignDeload ? ' — делод в дизайне' : ''}${isAutoDeload ? ' — авто-делоад' : ''}`}
                              style={{
                                width: 28,
                                height: 28,
                                borderRadius: 6,
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                fontSize: 10,
                                fontWeight: 700,
                                background: bg,
                                color: isDesignDeload || isAutoDeload ? '#fff' : DIM,
                                border: isDesignDeload ? '1px solid #60a5fa' : '1px solid rgba(255,255,255,0.06)',
                              }}
                            >
                              {label}
                            </div>
                          );
                        })}
                      </div>
                      <div style={{ fontSize: 10, color: DIM, marginBottom: 6 }}>
                        Синий — делод заложен в дизайне, фиолетовый — предлагает авто-планировщик. Совпадение =
                        оптимально.
                      </div>
                      {sched.deloadWeeks.length > 0 && (
                        <button type="button"
                          onClick={() =>
                            applyToPlanner({
                              kind: 'deload',
                              label: 'Делод: нед ' + sched.deloadWeeks.join(','),
                              data: { volumeMult: 0.5, rirShift: 3, weeks: sched.deloadWeeks },
                            })
                          }
                          style={{
                            ...btn,
                            width: '100%',
                            minHeight: 38,
                            background: 'rgba(96,165,250,0.12)',
                            borderColor: 'rgba(96,165,250,0.25)',
                            color: '#60a5fa',
                          }}
                        >
                          🛠 Применить делод к планировщику
                        </button>
                      )}
                    </div>
                  );
                })()}
              </div>
            )}

            {unifiedMode === 'progression' && (
              <div>
                <div style={{ fontSize: 11, fontWeight: 700, color: '#fff', marginBottom: 4 }}>
                  📈 Прогрессия — кривая объёма/интенсивности из дизайна
                </div>
                <div style={{ fontSize: 10, color: DIM, marginBottom: 6, lineHeight: 1.4 }}>
                  Кривая построена поверх дизайна: объём и интенсивность каждой недели + распределение фаз.
                  Синхронизирована с таймлайном.
                </div>
                {(() => {
                  const weeks = current?.totalWeeks || 12;
                  const goal = effectiveDiscipline === 'pl' ? ('strength' as const) : ('hypertrophy' as const);
                  const prog = (() => {
                    try {
                      return generateMesocycleProgression({
                        weeks,
                        startVolumeSets: 18,
                        startIntensityPct: 0.72,
                        startRIR: 3,
                        goal,
                      });
                    } catch {
                      return [];
                    }
                  })() as any[];
                  const dist = (() => {
                    try {
                      return phaseDistribution(weeks);
                    } catch {
                      return {} as any;
                    }
                  })();
                  const maxVol = Math.max(1, ...prog.map((p: any) => p.volumeSets));
                  return (
                    <div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: 6, marginBottom: 8 }}>
                        {(['base', 'build', 'peak', 'deload'] as const).map((ph) => {
                          const cnt = (dist as any)[ph] || 0;
                          const pct = weeks ? Math.round((cnt / weeks) * 100) : 0;
                          const col = (
                            { base: '#22c55e', build: '#eab308', peak: '#ef4444', deload: '#60a5fa' } as any
                          )[ph];
                          const ru = ({ base: 'База', build: 'Накопление', peak: 'Пик', deload: 'Разгрузка' } as any)[
                            ph
                          ];
                          return (
                            <div
                              key={ph}
                              style={{
                                padding: 6,
                                borderRadius: 8,
                                background: col + '14',
                                border: `1px solid ${col}33`,
                                textAlign: 'center',
                              }}
                            >
                              <div style={{ fontSize: 10, fontWeight: 700, color: col }}>{ru}</div>
                              <div style={{ fontSize: 12, fontWeight: 800, color: '#fff' }}>{cnt}н</div>
                              <div style={{ fontSize: 10, color: DIM }}>{pct}%</div>
                            </div>
                          );
                        })}
                      </div>
                      <div
                        style={{ display: 'flex', gap: 2, alignItems: 'flex-end', overflowX: 'auto', paddingBottom: 4 }}
                      >
                        {prog.slice(0, Math.min(24, weeks)).map((p: any) => {
                          const col =
                            ({ base: '#22c55e', build: '#eab308', peak: '#ef4444', deload: '#60a5fa' } as any)[
                              p.phase
                            ] || '#888';
                          const h = Math.max(12, (p.volumeSets / maxVol) * 48);
                          return (
                            <div
                              key={p.week}
                              style={{
                                display: 'flex',
                                flexDirection: 'column',
                                alignItems: 'center',
                                gap: 2,
                                minWidth: 22,
                              }}
                            >
                              <div style={{ fontSize: 10, color: p.intensityPct > 0.85 ? '#ef4444' : DIM }}>
                                {Math.round(p.intensityPct * 100)}%
                              </div>
                              <div style={{ width: 14, height: h, borderRadius: 3, background: col }} />
                              <div style={{ fontSize: 10, color: col, fontWeight: 700 }}>{p.week}</div>
                            </div>
                          );
                        })}
                      </div>
                      <div style={{ fontSize: 10, color: DIM, textAlign: 'center', marginTop: 4 }}>
                        ▮ Объём · %1RM вверху
                      </div>
                      <button type="button"
                        onClick={() =>
                          applyToPlanner({
                            kind: 'pri',
                            label: 'Прогрессия: ' + weeks + 'н · объём ≤ 18 сет/м/нед',
                            data: { volumeMult: 1, rirShift: 0, volumeSets: 18 },
                          })
                        }
                        style={{
                          ...btn,
                          width: '100%',
                          minHeight: 38,
                          marginTop: 8,
                          background: accent + '18',
                          borderColor: accent + '33',
                          color: accent,
                        }}
                      >
                        🛠 Применить прогрессию
                      </button>
                    </div>
                  );
                })()}
              </div>
            )}

            {unifiedMode === 'tracker' && (
              <div>
                <div style={{ fontSize: 11, fontWeight: 700, color: '#fff', marginBottom: 4 }}>
                  📊 Трекер — история дизайнов как мезоциклы
                </div>
                <div style={{ fontSize: 10, color: DIM, marginBottom: 6, lineHeight: 1.4 }}>
                  Сохранённые дизайны — это ваши мезоциклы. Трек показывает рост объёма/интенсивности между ними.
                </div>
                {(() => {
                  const all = designs.slice().sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
                  if (all.length === 0)
                    return (
                      <div
                        style={{
                          padding: 12,
                          textAlign: 'center',
                          color: DIM,
                          fontSize: 11,
                          border: '1px dashed rgba(255,255,255,0.08)',
                          borderRadius: 8,
                        }}
                      >
                        Нет сохранённых дизайнов — создайте и сохраните
                      </div>
                    );
                  const inter = (() => {
                    try {
                      const first = all[all.length - 1];
                      const cfg = {
                        weeks: first.totalWeeks,
                        startVolumeSets: 18,
                        startIntensityPct: 0.72,
                        startRIR: 3,
                        goal: (first.sport === 'powerlifting' ? 'strength' : 'hypertrophy') as any,
                      };
                      return generateInterMesocycleProgression(cfg, Math.max(3, all.length));
                    } catch {
                      return [];
                    }
                  })() as any[];
                  return (
                    <div>
                      <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 4, marginBottom: 8 }}>
                        {inter.slice(0, all.length).map((step: any, i: number) => {
                          const d = all[i];
                          const col = i === 0 ? '#22c55e' : i === 1 ? '#eab308' : '#ef4444';
                          return (
                            <div
                              key={i}
                              style={{
                                minWidth: 110,
                                padding: 8,
                                borderRadius: 8,
                                background: col + '14',
                                border: `1px solid ${col}33`,
                                textAlign: 'center',
                                cursor: 'pointer',
                              }}
                              onClick={() => setCurrentId(d.id)}
                            >
                              <div style={{ fontSize: 10, fontWeight: 700, color: col }}>Мезо {i + 1}</div>
                              <div
                                style={{
                                  fontSize: 10,
                                  color: '#fff',
                                  fontWeight: 700,
                                  whiteSpace: 'nowrap',
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                }}
                              >
                                {d.name}
                              </div>
                              <div style={{ fontSize: 10, color: DIM }}>
                                {d.totalWeeks}н · {d.blocks.length} фаз
                              </div>
                              <div style={{ fontSize: 10, color: col }}>
                                {step.startVolumeSets}с / {Math.round(step.startIntensityPct * 100)}%
                              </div>
                            </div>
                          );
                        })}
                      </div>
                      <div style={{ display: 'grid', gap: 6 }}>
                        {all.slice(0, 5).map((d) => (
                          <div
                            key={d.id}
                            onClick={() => setCurrentId(d.id)}
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              padding: '8px 10px',
                              borderRadius: 8,
                              background: d.id === currentId ? accent + '14' : 'rgba(255,255,255,0.03)',
                              border: `1px solid ${d.id === currentId ? accent + '33' : 'rgba(255,255,255,0.06)'}`,
                              cursor: 'pointer',
                            }}
                          >
                            <div style={{ minWidth: 0 }}>
                              <div
                                style={{
                                  fontSize: 11,
                                  fontWeight: 700,
                                  color: d.id === currentId ? accent : '#fff',
                                  whiteSpace: 'nowrap',
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                }}
                              >
                                {d.name}
                              </div>
                              <div style={{ fontSize: 10, color: DIM }}>
                                {d.totalWeeks}н · {d.blocks.length} фаз · {d.sport} ·{' '}
                                {d.updatedAt ? new Date(d.updatedAt).toLocaleDateString('ru-RU') : '—'}
                              </div>
                            </div>
                            <span style={{ fontSize: 10, color: accent, fontWeight: 700 }}>
                              {d.id === currentId ? '●' : '↗'}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })()}
              </div>
            )}

            {unifiedMode === 'taper' && (
              <PeriodizationTaperSection current={current} discipline={effectiveDiscipline} accent={accent} />
            )}
          </div>

          {/* Timeline canvas / List view */}
          {viewMode === 'timeline' ? (
            <div className="constructor-surface pd-card-mobile pd-timeline-scroll" style={{ ...CARD, padding: 0 }}>
              <div style={{ minWidth: isMobile ? 360 : 420, padding: 12 }}>
                {/* Quarter nav */}
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 6,
                    marginBottom: 10,
                  }}
                  className="pd-quarter-nav"
                >
                  <button type="button"
                    aria-label="Предыдущий квартал"
                    onClick={() => setViewQuarter(Math.max(0, viewQuarter - 1))}
                    disabled={viewQuarter === 0}
                    style={{ ...btn, minWidth: 44, minHeight: 44, opacity: viewQuarter === 0 ? 0.3 : 1 }}
                  >
                    ◀
                  </button>
                  <div style={{ flex: 1 }}>
                    <PhSelect
                      label={`Недели ${quarterStart}–${quarterEnd}`}
                      title="Квартал таймлайна"
                      value={String(viewQuarter)}
                      accent={accent}
                      options={Array.from(
                        { length: Math.max(1, Math.ceil((current?.totalWeeks || 52) / weeksPerQuarter)) },
                        (_, quarter) => {
                          const start = quarter * weeksPerQuarter + 1;
                          const end = Math.min(start + weeksPerQuarter - 1, current?.totalWeeks || 52);
                          return {
                            id: String(quarter),
                            label: `Недели ${start}–${end}`,
                            desc: `${weeksPerQuarter} нед`,
                          };
                        },
                      )}
                      onChange={(v) => setViewQuarter(Number(v))}
                    />
                  </div>
                  <button type="button"
                    aria-label="Следующий квартал"
                    onClick={() => setViewQuarter(Math.min(quarterCount - 1, viewQuarter + 1))}
                    disabled={quarterEnd >= (current?.totalWeeks || 52)}
                    style={{
                      ...btn,
                      minWidth: 44,
                      minHeight: 44,
                      opacity: quarterEnd >= (current?.totalWeeks || 52) ? 0.3 : 1,
                    }}
                  >
                    ▶
                  </button>
                </div>

                {/* Неделя column headers */}
                <div style={{ display: 'flex', gap: 1, marginBottom: 4 }}>
                  <div style={{ width: 38, flexShrink: 0 }} />
                  {Array.from({ length: quarterEnd - quarterStart + 1 }, (_, i) => {
                    const wn = quarterStart + i;
                    return (
                      <div
                        key={wn}
                        className="pd-week-cell"
                        style={{
                          width: isMobile ? 34 : 36,
                          fontWeight: dragPhase ? 700 : 400,
                          color: dragPhase ? accent : DIM,
                          background: dragPhase ? accent + '12' : 'transparent',
                          borderRadius: 6,
                          padding: '2px 0',
                        }}
                      >
                        {wn}
                      </div>
                    );
                  })}
                </div>

                {/* Block rows */}
                {current.blocks.filter((b) => b.startWeek <= quarterEnd && b.endWeek >= quarterStart).length === 0 && (
                  <div
                    style={{
                      padding: 22,
                      textAlign: 'center',
                      color: DIM,
                      fontSize: 11,
                      border: '1px dashed rgba(255,255,255,0.08)',
                      borderRadius: 12,
                      marginTop: 4,
                      background: 'rgba(255,255,255,0.02)',
                    }}
                  >
                    <div style={{ fontSize: 22, marginBottom: 6 }}>📍</div>
                    Выберите фазу в палитре → тап по неделе {quarterStart}–{quarterEnd}
                    <br />
                    <span style={{ fontSize: 10 }}>без перетаскивания: всё кнопками ◀ ▶ и степперами ниже</span>
                  </div>
                )}

                <div style={{ position: 'relative', minHeight: 72 }}>
                  {/* Drop zone indicators */}
                  {Array.from({ length: quarterEnd - quarterStart + 1 }, (_, i) => {
                    const wn = quarterStart + i;
                    const colW = isMobile ? 34 : 36;
                    return (
                      <div
                        key={wn}
                        data-week={wn}
                        onClick={() => {
                          if (dragPhase) {
                            handleDropOnCanvas(wn, dragPhase);
                            setDragPhase(null);
                          } else {
                            setEditBlockId(null);
                          }
                        }}
                        role="button"
                        tabIndex={dragPhase ? 0 : -1}
                        onKeyDown={(e) => {
                          if ((e.key === 'Enter' || e.key === ' ') && dragPhase) {
                            e.preventDefault();
                            handleDropOnCanvas(wn, dragPhase);
                            setDragPhase(null);
                          }
                        }}
                        aria-label={
                          dragPhase ? `Разместить ${PHASE_LABELS_RU[dragPhase]} на неделе ${wn}` : `Неделя ${wn}`
                        }
                        style={{
                          position: 'absolute',
                          left: 38 + i * colW,
                          top: 0,
                          width: colW,
                          height: '100%',
                          background: dragPhase ? accent + '14' : 'transparent',
                          borderLeft: '1px dashed ' + (dragPhase ? accent + '44' : 'rgba(255,255,255,0.10)'),
                          borderRadius: 6,
                          cursor: dragPhase ? 'copy' : 'default',
                          zIndex: 1,
                        }}
                      />
                    );
                  })}

                  {/* Rendered blocks */}
                  {current.blocks
                    .filter((b) => b.startWeek <= quarterEnd && b.endWeek >= quarterStart)
                    .map((block) => {
                      const visStart = Math.max(block.startWeek, quarterStart);
                      const visEnd = Math.min(block.endWeek, quarterEnd);
                      const colW = isMobile ? 34 : 36;
                      const left = (visStart - quarterStart) * colW + 38;
                      const width = (visEnd - visStart + 1) * colW - 3;
                      const color =
                        DESIGNER_PHASE_VISUAL[block.phaseKey]?.color || PHASE_COLORS[block.phaseKey] || '#666';
                      const isAllowed = allowedSet.has(block.phaseKey);
                      return (
                        <div
                          key={block.id}
                          onClick={() => setEditBlockId(block.id === editBlockId ? null : block.id)}
                          role="button"
                          tabIndex={0}
                          aria-label={`${PHASE_LABELS_RU[block.phaseKey]}: недели ${block.startWeek}-${block.endWeek}`}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter' || event.key === ' ') {
                              event.preventDefault();
                              setEditBlockId(block.id === editBlockId ? null : block.id);
                            }
                          }}
                          style={{
                            position: 'absolute',
                            left,
                            top: 6,
                            width,
                            height: 44,
                            borderRadius: 10,
                            background: isAllowed ? color + '22' : 'rgba(239,68,68,0.12)',
                            border: `1.5px solid ${editBlockId === block.id ? accent : isAllowed ? color + '55' : 'rgba(239,68,68,0.35)'}`,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            padding: '0 6px 0 8px',
                            cursor: 'pointer',
                            zIndex: 2,
                            transition: 'border 0.15s, transform 0.12s',
                            boxShadow: editBlockId === block.id ? `0 4px 12px ${color}22` : 'none',
                            overflow: 'hidden',
                          }}
                        >
                          <span
                            style={{
                              fontSize: 11,
                              fontWeight: 700,
                              color: isAllowed ? color : '#ef4444',
                              flex: 1,
                              minWidth: 0,
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                            }}
                          >
                            {PHASE_ICONS[block.phaseKey]}{' '}
                            <span style={{ display: isMobile && width < 80 ? 'none' : 'inline' }}>
                              {PHASE_LABELS_RU[block.phaseKey]}
                            </span>
                            <span style={{ display: isMobile && width < 80 ? 'inline' : 'none' }}>
                              {DESIGNER_PHASE_VISUAL[block.phaseKey]?.label.split(' ')[0] ?? block.phaseKey}
                            </span>
                          </span>
                          <div style={{ display: 'flex', gap: 2, alignItems: 'center', flexShrink: 0 }}>
                            <button type="button"
                              aria-label={`Сдвинуть ${PHASE_LABELS_RU[block.phaseKey]} влево`}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleMoveBlock(block.id, Math.max(1, block.startWeek - 1));
                              }}
                              style={{
                                fontSize: 12,
                                padding: 6,
                                background: 'rgba(255,255,255,0.06)',
                                border: '1px solid rgba(255,255,255,0.1)',
                                borderRadius: 8,
                                cursor: 'pointer',
                                color: '#fff',
                                lineHeight: 1,
                                minWidth: 34,
                                minHeight: 34,
                              }}
                            >
                              ◀
                            </button>
                            <div
                              style={{
                                fontSize: 10,
                                color: color + 'BB',
                                fontWeight: 700,
                                padding: '2px 6px',
                                borderRadius: 6,
                                background: 'rgba(0,0,0,0.18)',
                              }}
                            >
                              {block.endWeek - block.startWeek + 1}н
                            </div>
                            <button type="button"
                              aria-label={`Сдвинуть ${PHASE_LABELS_RU[block.phaseKey]} вправо`}
                              onClick={(e) => {
                                e.stopPropagation();
                                const len = block.endWeek - block.startWeek;
                                handleMoveBlock(
                                  block.id,
                                  Math.min((current?.totalWeeks || 52) - len, block.startWeek + 1),
                                );
                              }}
                              style={{
                                fontSize: 12,
                                padding: 6,
                                background: 'rgba(255,255,255,0.06)',
                                border: '1px solid rgba(255,255,255,0.1)',
                                borderRadius: 8,
                                cursor: 'pointer',
                                color: '#fff',
                                lineHeight: 1,
                                minWidth: 34,
                                minHeight: 34,
                              }}
                            >
                              ▶
                            </button>
                            <button type="button"
                              aria-label={`Удалить блок ${PHASE_LABELS_RU[block.phaseKey]}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeleteBlock(block.id);
                              }}
                              style={{
                                fontSize: 13,
                                padding: 6,
                                background: 'rgba(239,68,68,0.12)',
                                border: '1px solid rgba(239,68,68,0.18)',
                                borderRadius: 8,
                                cursor: 'pointer',
                                color: '#ef4444',
                                lineHeight: 1,
                                minWidth: 34,
                                minHeight: 34,
                              }}
                            >
                              ✕
                            </button>
                          </div>
                        </div>
                      );
                    })}
                </div>

                {/* Bottom week numbers */}
                <div style={{ display: 'flex', gap: 1, marginTop: 54 }}>
                  <div style={{ width: 38, flexShrink: 0 }} />
                  {Array.from({ length: quarterEnd - quarterStart + 1 }, (_, i) => {
                    const wn = quarterStart + i;
                    return (
                      <div key={wn} className="pd-week-cell" style={{ width: isMobile ? 34 : 36 }}>
                        {wn}
                      </div>
                    );
                  })}
                </div>

                <div style={{ fontSize: 10, color: DIM, marginTop: 8, textAlign: 'center', lineHeight: 1.4 }}>
                  Свайп по таймлайну → квартал · показ {weeksPerQuarter} нед · тап по фазе → тап по неделе · сдвиг — ◀ ▶
                  на блоке
                </div>
              </div>
            </div>
          ) : (
            // ── LIST VIEW (mobile friendly) ───────────────────────────────
            <div className="constructor-surface pd-card-mobile" style={{ ...CARD, padding: 12 }}>
              <div style={{ fontSize: 11, fontWeight: 800, color: '#fff', marginBottom: 8 }}>
                📋 Список блоков — {disciplineLabel} · {current.blocks.length} шт · {current.totalWeeks} нед
              </div>
              {current.blocks.length === 0 && (
                <div
                  style={{
                    padding: 16,
                    textAlign: 'center',
                    color: DIM,
                    fontSize: 11,
                    border: '1px dashed rgba(255,255,255,0.08)',
                    borderRadius: 10,
                  }}
                >
                  Пока пусто — добавьте фазы из палитры выше, выбрав неделю старта
                </div>
              )}
              <div style={{ display: 'grid', gap: 8 }}>
                {[...current.blocks]
                  .sort((a, b) => a.startWeek - b.startWeek)
                  .map((block) => {
                    const color =
                      DESIGNER_PHASE_VISUAL[block.phaseKey]?.color || PHASE_COLORS[block.phaseKey] || '#666';
                    const isAllowed = allowedSet.has(block.phaseKey);
                    return (
                      <div
                        key={block.id}
                        onClick={() => setEditBlockId(block.id === editBlockId ? null : block.id)}
                        role="button"
                        tabIndex={0}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 10,
                          padding: 10,
                          borderRadius: 12,
                          background: isAllowed ? color + '14' : 'rgba(239,68,68,0.08)',
                          border: `1px solid ${editBlockId === block.id ? accent : isAllowed ? color + '30' : 'rgba(239,68,68,0.25)'}`,
                          cursor: 'pointer',
                        }}
                      >
                        <div
                          style={{
                            width: 44,
                            height: 44,
                            borderRadius: 10,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: 18,
                            background: color + '22',
                            border: `1px solid ${color}44`,
                            flexShrink: 0,
                          }}
                        >
                          {PHASE_ICONS[block.phaseKey]}
                        </div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div
                            style={{
                              fontSize: 12,
                              fontWeight: 800,
                              color: isAllowed ? color : '#ef4444',
                              lineHeight: 1.2,
                            }}
                          >
                            {PHASE_LABELS_RU[block.phaseKey]}
                          </div>
                          <div style={{ fontSize: 11, color: DIM, marginTop: 2 }}>
                            нед {block.startWeek}–{block.endWeek} · {block.endWeek - block.startWeek + 1} нед{' '}
                            {isAllowed ? '' : '⚠ не из ' + disciplineLabel}
                          </div>
                          {block.notes && !block.notes.includes('[OVERLAP') && (
                            <div
                              style={{
                                fontSize: 10,
                                color: '#fff',
                                marginTop: 2,
                                whiteSpace: 'pre-wrap',
                                wordBreak: 'break-word',
                              }}
                            >
                              {block.notes}
                            </div>
                          )}
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                          <div style={{ display: 'flex', gap: 4 }}>
                            <button type="button"
                              aria-label="Влево"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleMoveBlock(block.id, Math.max(1, block.startWeek - 1));
                              }}
                              style={{ ...btn, minHeight: 36, minWidth: 40 }}
                            >
                              ◀
                            </button>
                            <button type="button"
                              aria-label="Вправо"
                              onClick={(e) => {
                                e.stopPropagation();
                                const len = block.endWeek - block.startWeek;
                                handleMoveBlock(
                                  block.id,
                                  Math.min((current?.totalWeeks || 52) - len, block.startWeek + 1),
                                );
                              }}
                              style={{ ...btn, minHeight: 36, minWidth: 40 }}
                            >
                              ▶
                            </button>
                          </div>
                          <button type="button"
                            aria-label="Удалить"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteBlock(block.id);
                            }}
                            style={{ ...btn, minHeight: 36, color: '#ef4444' }}
                          >
                            ✕ Удалить
                          </button>
                        </div>
                      </div>
                    );
                  })}
              </div>
              <div style={{ display: 'flex', gap: 6, marginTop: 10, flexWrap: 'wrap' }}>
                <button type="button"
                  onClick={() => setViewMode('timeline')}
                  style={{
                    ...btn,
                    minHeight: 44,
                    flex: 1,
                    background: accent + '14',
                    borderColor: accent + '44',
                    color: accent,
                  }}
                >
                  🗓 Показать таймлайн
                </button>
              </div>
            </div>
          )}

          {/* Edit block panel — ПЕРЕДЕЛАН: не в куче, каждая функция — своя секция */}
          {editBlock && (
            <>
              {isMobile && (
                <div
                  className="pd-edit-backdrop"
                  onClick={() => setEditBlockId(null)}
                  style={{
                    position: 'fixed',
                    inset: 0,
                    background: 'rgba(0,0,0,0.55)',
                    backdropFilter: 'blur(6px)',
                    zIndex: 39,
                  }}
                />
              )}
              <div
                className="constructor-surface pd-card-mobile pd-edit-sheet"
                style={{
                  ...CARD,
                  borderLeft: `3px solid ${PHASE_COLORS[editBlock.phaseKey]}`,
                  background: `linear-gradient(135deg, ${PHASE_COLORS[editBlock.phaseKey]}12, rgba(24,24,27,0.42))`,
                  padding: 0,
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '12px 14px',
                    borderBottom: '1px solid rgba(255,255,255,0.06)',
                    background: 'rgba(255,255,255,0.02)',
                  }}
                >
                  <span
                    style={{
                      fontSize: 13,
                      fontWeight: 900,
                      color: PHASE_COLORS[editBlock.phaseKey],
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    <span
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: 8,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        background: PHASE_COLORS[editBlock.phaseKey] + '22',
                        border: `1px solid ${PHASE_COLORS[editBlock.phaseKey]}44`,
                        fontSize: 14,
                      }}
                    >
                      {PHASE_ICONS[editBlock.phaseKey]}
                    </span>
                    {PHASE_LABELS_RU[editBlock.phaseKey]} · {editBlock.endWeek - editBlock.startWeek + 1} нед
                  </span>
                  <button type="button"
                    onClick={() => setEditBlockId(null)}
                    aria-label="Закрыть"
                    style={{
                      background: 'rgba(255,255,255,0.06)',
                      border: '1px solid rgba(255,255,255,0.08)',
                      color: '#fff',
                      cursor: 'pointer',
                      fontSize: 14,
                      width: 36,
                      height: 36,
                      borderRadius: 10,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    ✕
                  </button>
                </div>
                <div style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: 10 }}>
                    <div
                      style={{
                        padding: 10,
                        borderRadius: 10,
                        background: 'rgba(255,255,255,0.03)',
                        border: '1px solid rgba(255,255,255,0.06)',
                      }}
                    >
                      <div
                        style={{
                          fontSize: 10,
                          color: '#fff',
                          fontWeight: 800,
                          marginBottom: 6,
                          letterSpacing: 0.3,
                          textTransform: 'uppercase',
                        }}
                      >
                        Фаза
                      </div>
                      <PhSelect
                        label="Фаза блока"
                        title="Фаза блока"
                        value={editBlock.phaseKey}
                        accent={accent}
                        options={allowedKeys.map((pk) => ({
                          id: pk as string,
                          label: `${PHASE_ICONS[pk as PhaseKey]} ${PHASE_LABELS_RU[pk as PhaseKey]}`,
                          desc: getPhaseTemplate(pk as PhaseKey)?.description || '',
                        }))}
                        onChange={(v) => handleChangeBlockPhase(editBlock.id, v as PhaseKey)}
                      />
                      <div style={{ fontSize: 10, color: '#fff', marginTop: 6, lineHeight: 1.4, opacity: 0.85 }}>
                        Смена фазы — объём/интенсивность пересчитаются по шаблону {disciplineLabel}.
                      </div>
                    </div>
                    <div
                      style={{
                        padding: 10,
                        borderRadius: 10,
                        background: 'rgba(255,255,255,0.03)',
                        border: '1px solid rgba(255,255,255,0.06)',
                      }}
                    >
                      <div
                        style={{
                          fontSize: 10,
                          color: '#fff',
                          fontWeight: 800,
                          marginBottom: 6,
                          letterSpacing: 0.3,
                          textTransform: 'uppercase',
                        }}
                      >
                        Действия
                      </div>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button type="button"
                          onClick={() => handleDuplicateBlock(editBlock.id)}
                          style={{
                            ...btn,
                            flex: 1,
                            minHeight: 44,
                            background: 'rgba(255,255,255,0.04)',
                            borderColor: 'rgba(255,255,255,0.08)',
                            color: '#fff',
                          }}
                        >
                          📋 Дублировать
                        </button>
                        <button type="button"
                          onClick={() => {
                            handleDeleteBlock(editBlock.id);
                            setEditBlockId(null);
                          }}
                          style={{
                            ...btn,
                            flex: 1,
                            minHeight: 44,
                            color: '#fff',
                            background: 'rgba(239,68,68,0.12)',
                            borderColor: 'rgba(239,68,68,0.25)',
                          }}
                        >
                          🗑 Удалить
                        </button>
                      </div>
                      <div style={{ fontSize: 10, color: '#fff', marginTop: 6, lineHeight: 1.4 }}>
                        Дубликат — копия блока рядом, удаление — без подтверждения (отмена Ctrl+Z).
                      </div>
                    </div>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 6 }}>
                    <div
                      style={{
                        padding: 10,
                        borderRadius: 10,
                        background: 'rgba(255,255,255,0.04)',
                        border: '1px solid rgba(255,255,255,0.06)',
                        textAlign: 'center',
                      }}
                    >
                      <div style={{ color: '#fff', fontSize: 10, opacity: 0.9 }}>Старт</div>
                      <b style={{ color: '#fff', fontSize: 13 }}>нед {editBlock.startWeek}</b>
                    </div>
                    <div
                      style={{
                        padding: 10,
                        borderRadius: 10,
                        background: 'rgba(255,255,255,0.04)',
                        border: '1px solid rgba(255,255,255,0.06)',
                        textAlign: 'center',
                      }}
                    >
                      <div style={{ color: '#fff', fontSize: 10, opacity: 0.9 }}>Конец</div>
                      <b style={{ color: '#fff', fontSize: 13 }}>нед {editBlock.endWeek}</b>
                    </div>
                    <div
                      style={{
                        padding: 10,
                        borderRadius: 10,
                        background: accent + '14',
                        border: '1px solid ' + accent + '22',
                        textAlign: 'center',
                      }}
                    >
                      <div style={{ color: '#fff', fontSize: 10, opacity: 0.9 }}>Длительность</div>
                      <b style={{ color: accent, fontSize: 13 }}>{editBlock.endWeek - editBlock.startWeek + 1} нед</b>
                    </div>
                  </div>
                  <div
                    style={{
                      padding: 10,
                      borderRadius: 10,
                      background: 'rgba(255,255,255,0.02)',
                      border: '1px solid rgba(255,255,255,0.06)',
                    }}
                  >
                    <div
                      style={{
                        fontSize: 10,
                        color: '#fff',
                        marginBottom: 8,
                        fontWeight: 800,
                        letterSpacing: 0.3,
                        textTransform: 'uppercase',
                      }}
                    >
                      Длительность — точная настройка
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <button type="button"
                        onClick={() => handleResize(editBlock.id, Math.max(editBlock.startWeek, editBlock.endWeek - 1))}
                        style={{
                          ...btn,
                          minWidth: 36,
                          minHeight: 36,
                          padding: '6px 8px',
                          background: 'rgba(255,255,255,0.04)',
                          color: '#fff',
                        }}
                      >
                        −
                      </button>
                      <input
                        type="range"
                        min={1}
                        max={Math.min(12, current!.totalWeeks - editBlock.startWeek + 1)}
                        value={editBlock.endWeek - editBlock.startWeek + 1}
                        onChange={(e) => handleResize(editBlock.id, editBlock.startWeek + parseInt(e.target.value) - 1)}
                        style={{ flex: 1, accentColor: accent }}
                      />
                      <button type="button"
                        onClick={() => handleResize(editBlock.id, Math.min(current!.totalWeeks, editBlock.endWeek + 1))}
                        style={{
                          ...btn,
                          minWidth: 36,
                          minHeight: 36,
                          padding: '6px 8px',
                          background: accent + '14',
                          color: accent,
                          borderColor: accent + '33',
                        }}
                      >
                        +
                      </button>
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: 10,
                        color: '#fff',
                        marginTop: 4,
                        opacity: 0.7,
                      }}
                    >
                      <span>1 нед</span>
                      <span>{Math.min(12, current!.totalWeeks - editBlock.startWeek + 1)} нед макс</span>
                    </div>
                  </div>
                  <div
                    style={{
                      padding: 10,
                      borderRadius: 10,
                      background: 'rgba(255,255,255,0.02)',
                      border: '1px solid rgba(255,255,255,0.06)',
                    }}
                  >
                    <div
                      style={{
                        fontSize: 10,
                        color: '#fff',
                        marginBottom: 8,
                        fontWeight: 800,
                        letterSpacing: 0.3,
                        textTransform: 'uppercase',
                      }}
                    >
                      Стартовая неделя — точно, без перетаскивания
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <button type="button"
                        onClick={() => handleMoveBlock(editBlock.id, Math.max(1, editBlock.startWeek - 1))}
                        aria-label="Старт на неделю раньше"
                        style={{
                          ...btn,
                          minWidth: 44,
                          minHeight: 44,
                          fontSize: 14,
                          background: 'rgba(255,255,255,0.04)',
                          color: '#fff',
                        }}
                      >
                        ◀
                      </button>
                      <div style={{ flex: 1 }}>
                        <PhSelect
                          label={`Старт: неделя ${editBlock.startWeek}`}
                          title="Стартовая неделя блока"
                          value={String(editBlock.startWeek)}
                          accent={accent}
                          options={Array.from({ length: current!.totalWeeks }, (_, i) => ({
                            id: String(i + 1),
                            label: `Неделя ${i + 1}`,
                            desc: i + 1 === editBlock.startWeek ? 'текущий старт' : '',
                          }))}
                          onChange={(v) => {
                            const len = editBlock.endWeek - editBlock.startWeek;
                            handleMoveBlock(editBlock.id, Math.max(1, Math.min(current!.totalWeeks - len, Number(v))));
                          }}
                        />
                      </div>
                      <button type="button"
                        onClick={() => {
                          const len = editBlock.endWeek - editBlock.startWeek;
                          handleMoveBlock(editBlock.id, Math.min(current!.totalWeeks - len, editBlock.startWeek + 1));
                        }}
                        aria-label="Старт на неделю позже"
                        style={{
                          ...btn,
                          minWidth: 44,
                          minHeight: 44,
                          fontSize: 14,
                          background: accent + '14',
                          color: accent,
                          borderColor: accent + '33',
                        }}
                      >
                        ▶
                      </button>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 6, marginTop: 8 }}>
                      {[-4, -2, -1, 1, 2, 4].map((delta) => (
                        <button type="button"
                          key={delta}
                          onClick={() => {
                            const newStart = Math.max(
                              1,
                              Math.min(
                                current!.totalWeeks - (editBlock.endWeek - editBlock.startWeek),
                                editBlock.startWeek + delta,
                              ),
                            );
                            handleMoveBlock(editBlock.id, newStart);
                          }}
                          style={{
                            ...btn,
                            fontSize: 12,
                            padding: '10px 4px',
                            minHeight: 44,
                            fontWeight: 800,
                            background: 'rgba(255,255,255,0.04)',
                            color: '#fff',
                            border: '1px solid rgba(255,255,255,0.08)',
                          }}
                        >
                          {delta > 0 ? '+' : ''}
                          {delta}
                        </button>
                      ))}
                    </div>
                    <div style={{ fontSize: 10, color: '#fff', marginTop: 6, opacity: 0.7, textAlign: 'center' }}>
                      Старт — попапом или ◀ ▶ ±1/2/4 · границы пересчитаются
                    </div>
                  </div>
                  <div
                    style={{
                      padding: 10,
                      borderRadius: 10,
                      background: 'rgba(255,255,255,0.02)',
                      border: '1px solid rgba(255,255,255,0.06)',
                    }}
                  >
                    <div
                      style={{
                        fontSize: 10,
                        color: '#fff',
                        marginBottom: 6,
                        fontWeight: 800,
                        letterSpacing: 0.3,
                        textTransform: 'uppercase',
                      }}
                    >
                      Заметки блока
                    </div>
                    <textarea
                      value={editBlock.notes}
                      onChange={(e) => {
                        const updated = updateBlockNotes(current!, editBlock.id, e.target.value);
                        commitDesign(updated);
                      }}
                      placeholder="Цель блока, акценты, RIR, примечания…"
                      style={{
                        width: '100%',
                        background: 'rgba(255,255,255,0.04)',
                        border: '1px solid rgba(255,255,255,0.08)',
                        borderRadius: 10,
                        color: '#fff',
                        fontSize: 12,
                        padding: 10,
                        resize: 'vertical',
                        minHeight: 64,
                      }}
                    />
                  </div>
                </div>
              </div>
            </>
          )}

          {/* Phase distribution overview */}
          {stats && Object.keys(stats.phaseCount).length > 0 && (
            <div style={CARD} className="pd-card-mobile">
              <div style={{ fontSize: 11, fontWeight: 800, color: '#fff', marginBottom: 8 }}>
                📊 Распределение — {disciplineLabel}
              </div>
              {Object.entries(stats.phaseCount).map(([pk]) => {
                const phaseBlocks = current.blocks.filter((b) => b.phaseKey === pk);
                const totalWeeks = phaseBlocks.reduce((s, b) => s + (b.endWeek - b.startWeek + 1), 0);
                const pct = stats.totalWeeks > 0 ? Math.round((totalWeeks / stats.totalWeeks) * 100) : 0;
                const color = PHASE_COLORS[pk as PhaseKey] || '#666';
                return (
                  <div key={pk} style={{ marginBottom: 8 }}>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: 11,
                        color: DIM,
                        marginBottom: 4,
                      }}
                    >
                      <span style={{ fontWeight: 700 }}>
                        <span style={{ color }}>{PHASE_ICONS[pk as PhaseKey]}</span> {PHASE_LABELS_RU[pk as PhaseKey]}
                      </span>
                      <span style={{ fontWeight: 700, color: '#fff' }}>
                        {totalWeeks} нед ({pct}%)
                      </span>
                    </div>
                    <div
                      style={{ height: 6, borderRadius: 4, background: 'rgba(255,255,255,0.06)', overflow: 'hidden' }}
                    >
                      <div
                        style={{
                          height: '100%',
                          borderRadius: 4,
                          width: `${pct}%`,
                          background: color,
                          transition: 'width 0.3s',
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Мини-график объёма по неделям */}
          {current.blocks.length > 0 && (
            <div style={CARD} className="pd-card-mobile">
              <div style={{ fontSize: 11, fontWeight: 800, color: '#fff', marginBottom: 6 }}>
                📈 Нагрузка по неделям · объём (столбик) + интенсивность (точка)
              </div>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'end',
                  gap: 2,
                  height: 64,
                  padding: '6px 4px',
                  background: 'rgba(255,255,255,0.02)',
                  borderRadius: 8,
                  border: '1px solid rgba(255,255,255,0.06)',
                  overflowX: 'auto',
                }}
              >
                {getDesignVolumeCurve(current).map((pt) => (
                  <div
                    key={pt.week}
                    title={`нед ${pt.week}: ${pt.label} · объём ${pt.volume}/5 · интенс ${pt.intensity}/4`}
                    style={{
                      flex: 1,
                      minWidth: 8,
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: 2,
                    }}
                  >
                    <div
                      style={{
                        width: '100%',
                        height: Math.max(6, pt.volume * 10),
                        borderRadius: 4,
                        background: pt.color,
                        opacity: 0.9,
                      }}
                    />
                    <div
                      style={{
                        width: 6,
                        height: 6,
                        borderRadius: '50%',
                        background: pt.intensity >= 3 ? '#f59e0b' : pt.intensity >= 2 ? '#22c55e' : '#6b7280',
                        border: '1px solid rgba(255,255,255,0.2)',
                      }}
                    />
                    <span style={{ fontSize: 10, color: DIM, lineHeight: 1 }}>{pt.week}</span>
                  </div>
                ))}
              </div>
              <div style={{ fontSize: 10, color: DIM, marginTop: 6, lineHeight: 1.4 }}>
                Высота — объём фазы (1=мин, 5=макс) · точка — интенсивность.{' '}
                {effectiveDiscipline === 'pl'
                  ? 'ПЛ: пики выше — интенс 4.'
                  : 'ББ: база выше — объём 4-5, сушка — интенс 3-4.'}
              </div>
            </div>
          )}

          {/* Overlap + gap warnings */}
          {stats && (stats.overlapWeeks > 0 || stats.gapRanges.length > 0) && (
            <div
              role="alert"
              aria-live="polite"
              style={{ ...CARD, borderLeft: '3px solid #ef4444' }}
              className="pd-card-mobile"
            >
              <div style={{ fontSize: 11, fontWeight: 800, color: '#ef4444', marginBottom: 6 }}>
                ⚠ Проблемы структуры
              </div>
              {stats.overlapWeeks > 0 && (
                <div style={{ fontSize: 11, color: '#fff', marginBottom: 6, lineHeight: 1.45 }}>
                  🔴 Перекрытие блоков: {stats.overlapWeeks} нед. Недели с перекрытием получат непредсказуемую фазу при
                  применении.
                  <button type="button"
                    onClick={handleResolveOverlaps}
                    style={{
                      ...btn,
                      marginLeft: 8,
                      color: '#ef4444',
                      borderColor: 'rgba(239,68,68,0.45)',
                      minHeight: 36,
                    }}
                  >
                    Исправить автоматически
                  </button>
                </div>
              )}
              {stats.gapRanges.length > 0 && (
                <div style={{ fontSize: 11, color: '#fff', lineHeight: 1.45 }}>
                  🟡 Пропуски (недели без блока → accumulation по умолчанию): {stats.gapRanges.join(', ')}
                </div>
              )}
            </div>
          )}
        </>
      )}
      {current &&
        current.blocks.length > 0 &&
        (() => {
          const fb = current.blocks[0];
          const seq = current.blocks
            .map((b) => (PHASE_LABELS_RU[b.phaseKey] || b.phaseKey) + ' ' + b.startWeek + '-' + b.endWeek)
            .join(' · ');
          const pick = (pk: PhaseKey) => {
            if (pk === 'peaking') return { kind: 'peak' as const, data: { volumeMult: 0.6, rirTarget: 0 } };
            if (pk === 'deload')
              return {
                kind: 'deload' as const,
                data: {
                  volumeMult: 0.5,
                  rirShift: 3,
                  weeks: Array.from({ length: fb.endWeek - fb.startWeek + 1 }, (_, i) => fb.startWeek + i),
                },
              };
            if (pk === 'intensification') return { kind: 'pri' as const, data: { volumeMult: 0.9, rirShift: -1 } };
            if (pk === 'technique') return { kind: 'pri' as const, data: { volumeMult: 0.8, rirShift: 2 } };
            return { kind: 'pri' as const, data: { volumeMult: 1.15, rirShift: 1 } };
          };
          const r = pick(fb.phaseKey);
          return (
            <div
              style={{
                marginTop: 12,
                padding: 14,
                borderRadius: 14,
                background: accent + '0E',
                border: '1px solid ' + accent + '22',
              }}
            >
              <div style={{ fontSize: 11, fontWeight: 700, color: accent, marginBottom: 6 }}>
                {disciplineIcon} {disciplineLabel} — применение
              </div>
              <div style={{ fontSize: 10, color: '#fff', marginBottom: 10, lineHeight: 1.45 }}>
                🔗 Применить первый блок «{PHASE_LABELS_RU[fb.phaseKey] || fb.phaseKey}» к планировщику. Полная
                последовательность: {seq}.
              </div>
              <button type="button"
                onClick={() => applyToPlanner({ kind: r.kind, label: 'Периодизация: ' + seq, data: r.data })}
                style={{
                  width: '100%',
                  padding: 14,
                  borderRadius: 12,
                  border: 'none',
                  cursor: 'pointer',
                  background: `linear-gradient(135deg,${accent},${accent}CC)`,
                  color: '#000',
                  fontWeight: 800,
                  fontSize: 13,
                  minHeight: 48,
                  marginBottom: 10,
                }}
              >
                🛠 Применить первый блок — {disciplineLabel}
              </button>
              <div style={{ fontSize: 10, color: '#fff', marginBottom: 6, marginTop: 4, lineHeight: 1.4 }}>
                📥 Весь дизайн ({current.blocks.length} бл · {current.totalWeeks} нед) в ручной планировщик как новая
                программа.
              </div>
              <button type="button"
                onClick={async () => {
                  const ok = await confirm({
                    title: 'Применить весь дизайн?',
                    message: `Будет создана новая программа (${current.totalWeeks} нед, ${ruCount(current.blocks.length, RU_BLOCKS)}) — ${disciplineLabel}. Текущая программа будет заменена.`,
                    confirmLabel: 'Применить',
                    cancelLabel: 'Отмена',
                    danger: false,
                  });
                  if (!ok) return;
                  applyToPlanner({
                    kind: 'design',
                    label:
                      'Дизайн: ' +
                      current.name +
                      ' (' +
                      current.totalWeeks +
                      ' нед, ' +
                      current.blocks.length +
                      ' блоков)',
                    data: { design: current, fillExercises: false, daysPerWeek: 4 },
                  });
                }}
                style={{
                  width: '100%',
                  padding: 14,
                  borderRadius: 12,
                  border: 'none',
                  cursor: 'pointer',
                  background: 'linear-gradient(135deg,#a78bfa,#7c3aed)',
                  color: '#fff',
                  fontWeight: 800,
                  fontSize: 13,
                  minHeight: 48,
                  marginBottom: 8,
                }}
              >
                📥 В новую программу (скелет) — {disciplineIcon}
              </button>
              <button type="button"
                onClick={async () => {
                  const ok = await confirm({
                    title: 'Применить дизайн с упражнениями?',
                    message: `Будет создана новая программа с упражнениями (${current.totalWeeks} нед, ${ruCount(current.blocks.length, RU_BLOCKS)}) — ${disciplineLabel}. Это может занять несколько секунд.`,
                    confirmLabel: 'Применить',
                    cancelLabel: 'Отмена',
                    danger: false,
                  });
                  if (!ok) return;
                  applyToPlanner({
                    kind: 'design',
                    label: 'Дизайн+упражнения: ' + current.name + ' (' + current.totalWeeks + ' нед)',
                    data: { design: current, fillExercises: true, daysPerWeek: 4 },
                  });
                }}
                style={{
                  width: '100%',
                  padding: 14,
                  borderRadius: 12,
                  border: 'none',
                  cursor: 'pointer',
                  background: `linear-gradient(135deg,${accent},#0ea5e9)`,
                  color: '#fff',
                  fontWeight: 800,
                  fontSize: 13,
                  minHeight: 48,
                }}
              >
                🏋️ С упражнениями (autodraft) — {disciplineLabel}
              </button>
            </div>
          );
        })()}
    </div>
  );
};

export default React.memo(PeriodizationDesignerTab);
