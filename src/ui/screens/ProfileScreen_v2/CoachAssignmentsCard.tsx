/**
 * CoachAssignmentsCard — назначения атлету в режиме тренера.
 *
 * Что здесь есть и почему именно так:
 *  • Питание и БАДы выдаются как объект (как тренировка): «взять у атлета» →
 *    шаблон в библиотеке → «выдать выбранным». Это копирование сырых ключей
 *    пространства (`coach-assignment-bundle.engine`), а не новая схема данных.
 *  • Курс — единственный тип, который лежит в IndexedDB (`course_log`), поэтому
 *    препараты собираются планом (`coach-course.engine`) и пишутся в базу
 *    пространства атлета отдельным модулем (`coach-course-store`). Заменяются
 *    только строки с префиксом `coach_course_` — самодеятельность атлета в курсе
 *    не затирается.
 *  • Анализы назначаются списком маркеров со сроком (`coach-lab-order.engine`):
 *    это инструмент тренера, в пространство атлета не пишется.
 *  • Лист назначения — одна страница, печать/PDF из приложения
 *    (`coach-assignment-sheet.engine`). В APK это HTML-файл через Share (диалог
 *    печати в WebView не работает), в web — системный диалог печати.
 *
 * ЧЕСТНО: если данных нет, карточка пишет «нет назначения», а не показывает
 * пустой блок. И ничего не отправляет на телефон атлета сама — доезжает синком
 * пространства при следующем открытии приложения у атлета.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { NativeIcon } from '../../native/NativeIcons';
import { isNativeApp } from '../../../core/app-platform';
import { colors, withAlpha } from './ui';
import { formatProfileDate, pick as pickText, shareOutcomeText, tr, useLocale, type Locale } from './profile-i18n';
import { PlannerCheckButton, PlannerSelect } from './planner-controls';
import { localIsoDate } from '../../../core/local-date';
import { COACH_COURSE_ID_PREFIX } from '../../../engines/coach/coach-course.engine';
import { athleteSpaceId, readRegistryFromStorage, upsertSpace, writeRegistryToStorage } from '../../../core/data-space';
import { LAB_MARKER_MAP } from '../../../data/lab-marker-map';
import {
  ASSIGNMENT_LABELS,
  applyAssignmentBundle,
  assignmentBundleErrorText,
  collectAssignmentBundle,
  describeAssignmentBundle,
  normalizeAssignmentBundle,
  type AssignmentKind,
  type CoachAssignmentBundle,
} from '../../../engines/coach/coach-assignment-bundle.engine';
import {
  addCoachAssignment,
  coachAssignmentErrorText,
  filterCoachAssignments,
  markCoachAssignmentIssued,
  readCoachAssignments,
  removeCoachAssignment,
  writeCoachAssignmentsChecked,
  type CoachAssignmentTemplate,
  type CoachAssignmentsStore,
} from '../../../engines/coach/coach-assignment-library.engine';
import {
  addCoachLabOrder,
  coachLabOrderErrorText,
  labOrderState,
  listCoachLabOrders,
  readCoachLabOrders,
  removeCoachLabOrder,
  toggleCoachLabOrderDone,
  writeCoachLabOrdersChecked,
  type CoachLabOrdersStore,
} from '../../../engines/coach/coach-lab-order.engine';
import {
  assignmentSheetFileName,
  buildAssignmentSheetHtml,
  buildAssignmentSheetText,
  collectAssignmentSheetSources,
  type AssignmentSheetInput,
  type SheetCourse,
} from '../../../engines/coach/coach-assignment-sheet.engine';
import {
  COURSE_ITEMS_MAX,
  courseItemLine,
  courseRowsFor,
  describeCoursePlan,
  emptyCoursePlan,
  makeCourseItem,
  normalizeCoursePlan,
  planFromCourseRows,
  type CoachCoursePlan,
} from '../../../engines/coach/coach-course.engine';
import type { CoachAthlete } from '../../../engines/coach/coach-mode.engine';
import type { CoachAuditKind } from '../../../engines/coach/coach-audit.engine';

const ACCENT = colors.primary;
const VIOLET = '#a78bfa';
const AMBER = '#f59e0b';

const cardStyle: React.CSSProperties = {
  background: 'var(--surface-1, #12161d)',
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.10))',
  borderRadius: 16,
  padding: 14,
};

const btn = (kind: 'primary' | 'ghost' | 'danger'): React.CSSProperties => ({
  appearance: 'none',
  border:
    kind === 'primary'
      ? 'none'
      : kind === 'danger'
        ? '1px solid rgba(239,68,68,0.55)'
        : '1px solid var(--border-subtle, rgba(255,255,255,0.14))',
  background:
    kind === 'primary'
      ? ACCENT
      : kind === 'danger'
        ? 'rgba(239,68,68,0.14)'
        : 'var(--surface-2, rgba(255,255,255,0.05))',
  color: kind === 'primary' ? 'var(--accent-contrast, #04222a)' : '#fff',
  borderRadius: 10,
  padding: '8px 12px',
  fontSize: 11.5,
  fontWeight: 800,
  cursor: 'pointer',
  minHeight: 44,
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
});

const inputStyle: React.CSSProperties = {
  width: '100%',
  background: 'var(--surface-2, rgba(255,255,255,0.05))',
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.12))',
  borderRadius: 10,
  padding: '9px 11px',
  color: 'var(--ink, #fff)',
  // 16px — порог iOS: меньший шрифт в поле включает авто-зум страницы.
  fontSize: 16,
  minHeight: 44,
  boxSizing: 'border-box',
};

function ls(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** «15.11.2026» из `YYYY-MM-DD` (EN — MM/DD/YYYY). */
const ruDate = (iso: string, locale: Locale = 'ru'): string => {
  if (locale === 'en') return formatProfileDate(iso, 'en') || iso;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return m ? `${m[3]}.${m[2]}.${m[1]}` : iso;
};

type PanelTab = AssignmentKind | 'labs' | 'sheet';

const PANEL_TABS: { id: PanelTab; label: string; icon: 'leaf' | 'shield' | 'flask' | 'file' | 'pill' }[] = [
  { id: 'nutrition', label: 'Питание', icon: 'leaf' },
  { id: 'supplements', label: 'БАДы', icon: 'shield' },
  { id: 'course', label: 'Курс', icon: 'pill' },
  { id: 'labs', label: 'Анализы', icon: 'flask' },
  { id: 'sheet', label: 'Лист', icon: 'file' },
];

const AUDIT_KIND: Record<AssignmentKind, CoachAuditKind> = {
  nutrition: 'nutrition-issued',
  supplements: 'supplements-issued',
  course: 'course-issued',
};

export interface CoachAssignmentsCardProps {
  athletes: readonly CoachAthlete[];
  /** Активный атлет режима — с него карточка и начинается. */
  activeAthleteId?: string | null;
  /** Журнал действий тренера. */
  onAudit?: (kind: CoachAuditKind, athleteId?: string | null) => void;
  /** Назначения анализов изменились (созданы/закрыты/удалены) — родитель обновляет инбокс. */
  onLabOrdersChange?: () => void;
}

export const CoachAssignmentsCard: React.FC<CoachAssignmentsCardProps> = ({
  athletes,
  activeAthleteId = null,
  onAudit,
  onLabOrdersChange,
}) => {
  const locale = useLocale();
  const L = (ru: string) => tr(locale, ru);
  const [panel, setPanel] = useState<PanelTab>('nutrition');
  const [athleteId, setAthleteId] = useState<string>(() => activeAthleteId ?? athletes[0]?.id ?? '');
  const [library, setLibrary] = useState<CoachAssignmentsStore>(() => readCoachAssignments(ls()));
  const [orders, setOrders] = useState<CoachLabOrdersStore>(() => readCoachLabOrders(ls()));
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [issuing, setIssuing] = useState<{ template: CoachAssignmentTemplate } | null>(null);
  const [pick, setPick] = useState<Set<string>>(() => new Set());
  const [labQuery, setLabQuery] = useState('');
  const [labCodes, setLabCodes] = useState<string[]>([]);
  const [labDue, setLabDue] = useState('');
  const [labComment, setLabComment] = useState('');
  const [sheetText, setSheetText] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** Имена БАДов: каталог поддержки тяжёлый, поэтому грузим отдельным чанком. */
  const [nameOf, setNameOf] = useState<(id: string) => string>(() => (id: string) => id);
  /** Растёт, когда каталог догрузился — тогда лист надо пересобрать. */
  const [namesRev, setNamesRev] = useState(0);

  /* ─────────── курс (фарма) ─────────── */
  const [courseDraft, setCourseDraft] = useState<CoachCoursePlan>(() => emptyCoursePlan(localIsoDate()));
  const [courseQuery, setCourseQuery] = useState('');
  const [courseCatalog, setCourseCatalog] = useState<{ id: string; name: string }[]>([]);
  /** Ленивый чанк каталога: пока грузится — не притворяемся, что он «не загрузился». */
  const [courseCatalogStatus, setCourseCatalogStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [courseCatalogRetry, setCourseCatalogRetry] = useState(0);
  const [coursePickId, setCoursePickId] = useState('');
  const [courseDose, setCourseDose] = useState('500');
  const [courseUnit, setCourseUnit] = useState('мг');
  const [coursePerWeek, setCoursePerWeek] = useState('2');
  const [courseFrom, setCourseFrom] = useState('1');
  const [courseTo, setCourseTo] = useState('12');
  const [templateName, setTemplateName] = useState('');
  /** Курс атлета из его базы: нужен и для «взять», и для листа. */
  const [athleteCourse, setAthleteCourse] = useState<CoachCoursePlan | null>(null);
  /** Перечитывает курс атлета после выдачи. */
  const [courseRev, setCourseRev] = useState(0);
  const [confirmDeleteTemplate, setConfirmDeleteTemplate] = useState<string | null>(null);
  const [confirmLabDeleteId, setConfirmLabDeleteId] = useState<string | null>(null);
  // Скрытый file-input: триггер — кнопка 44px с клавиатурным фокусом.
  const assignImportInputRef = useRef<HTMLInputElement | null>(null);
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const athlete = useMemo(() => athletes.find((a) => a.id === athleteId) ?? athletes[0] ?? null, [athletes, athleteId]);

  // Взведённое подтверждение не должно переезжать на другую вкладку/атлета
  // или ждать после того, как сообщение уже сброшено.
  useEffect(() => {
    setConfirmDeleteTemplate(null);
    setConfirmLabDeleteId(null);
  }, [panel, athleteId]);

  useEffect(() => {
    if (notice === null) {
      setConfirmDeleteTemplate(null);
      setConfirmLabDeleteId(null);
    }
  }, [notice]);

  useEffect(() => {
    // Синхронизируем выбор только когда сменился активный атлет (проп), а не на
    // каждый рендер: иначе ручной выбор в «Кому» тут же откатывался бы назад.
    if (!activeAthleteId || !athletes.some((a) => a.id === activeAthleteId)) return;
    setAthleteId((current) => (current === activeAthleteId ? current : activeAthleteId));
  }, [activeAthleteId, athletes]);

  useEffect(() => {
    // Инлайн-стили после монтирования: если атлета удалили, не остаёмся на пустом.
    if (!athlete && athletes.length) setAthleteId(athletes[0].id);
  }, [athlete, athletes]);

  useEffect(() => {
    let alive = true;
    void import('../../../data/support-names')
      .then((m) => {
        if (alive) {
          setNameOf(() => (id: string) => m.supportNameRu(id));
          setNamesRev((v) => v + 1);
        }
      })
      .catch(() => {
        /* без каталога покажем id — лучше, чем пусто */
      });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    // Каталог препаратов нужен только вкладке «Курс»: тянуть его в статический
    // граф вкладки тренера незачем, поэтому это отдельный чанк по требованию.
    if (panel !== 'course' || courseCatalog.length) return;
    let alive = true;
    setCourseCatalogStatus('loading');
    void import('../../../core/pharma-database')
      .then((m) => {
        if (!alive) return;
        setCourseCatalog(Object.entries(m.PHARMA_DB).map(([id, sub]) => ({ id, name: sub?.name ?? id })));
        setCourseCatalogStatus('ready');
      })
      .catch(() => {
        if (!alive) return;
        setCourseCatalogStatus('error');
      });
    return () => {
      alive = false;
    };
  }, [panel, courseCatalog.length, courseCatalogRetry]);

  useEffect(() => {
    // Курс живёт в базе атлета, а не в localStorage: читаем лениво и только
    // когда он реально нужен — на вкладке «Курс» или в листе назначения.
    if (!athlete || (panel !== 'course' && panel !== 'sheet')) {
      setAthleteCourse(null);
      return;
    }
    let alive = true;
    void (async () => {
      try {
        const { readCourseRowsChecked } = await import('../../../engines/coach/coach-course-store');
        const read = await readCourseRowsChecked(athleteSpaceId(athlete.id));
        if (!read.ok) {
          if (alive) setAthleteCourse(null);
          return;
        }
        const plan = planFromCourseRows(read.rows);
        if (!plan.items.length && !plan.startDate) {
          if (alive) setAthleteCourse(null);
          return;
        }
        // Строки, заведённые атлетом вручную, хранят только id вещества —
        // в листе это выглядело бы как «test_e». Имена берём из каталога,
        // который и так грузится отдельным чанком.
        if (plan.items.some((i) => i.name === i.substanceId)) {
          try {
            const { PHARMA_DB } = await import('../../../core/pharma-database');
            plan.items = plan.items.map((i) => {
              const name = i.name === i.substanceId ? PHARMA_DB[i.substanceId]?.name : '';
              return name ? { ...i, name } : i;
            });
          } catch {
            /* без каталога останется id — лучше, чем пусто */
          }
        }
        if (alive) setAthleteCourse(plan);
      } catch {
        if (alive) setAthleteCourse(null);
      }
    })();
    return () => {
      alive = false;
    };
  }, [panel, athlete, courseRev]);

  const assignmentKind: AssignmentKind | null =
    panel === 'nutrition' || panel === 'supplements' || panel === 'course' ? panel : null;

  const templates = useMemo(
    () => (assignmentKind ? filterCoachAssignments(library, assignmentKind) : []),
    [library, assignmentKind],
  );

  const athleteOrders = useMemo(() => (athlete ? listCoachLabOrders(orders, athlete.id) : []), [orders, athlete]);

  const markerRows = useMemo(() => {
    const q = labQuery.trim().toLowerCase();
    const rows = LAB_MARKER_MAP.filter((m) => {
      if (!q) return true;
      return m.marker.toLowerCase().includes(q) || m.name.toLowerCase().includes(q);
    });
    return rows.slice(0, 60);
  }, [labQuery]);

  const selectPanel = (id: PanelTab) => {
    setPanel(id);
    setConfirmDeleteTemplate(null);
    setConfirmLabDeleteId(null);
    setIssuing(null);
    setNotice(null);
    setError(null);
  };

  const onTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    let nextIndex = -1;
    if (e.key === 'ArrowRight') nextIndex = (index + 1) % PANEL_TABS.length;
    else if (e.key === 'ArrowLeft') nextIndex = (index - 1 + PANEL_TABS.length) % PANEL_TABS.length;
    else if (e.key === 'Home') nextIndex = 0;
    else if (e.key === 'End') nextIndex = PANEL_TABS.length - 1;
    if (nextIndex < 0) return;
    e.preventDefault();
    const next = PANEL_TABS[nextIndex];
    selectPanel(next.id);
    tabRefs.current[next.id]?.focus();
  };

  const refreshOrders = (store: CoachLabOrdersStore): boolean => {
    if (!writeCoachLabOrdersChecked(ls(), store)) {
      setError('Не хватило места в хранилище — назначение анализов не сохранено. Освободите место и повторите.');
      return false;
    }
    setOrders(store);
    onLabOrdersChange?.();
    return true;
  };

  /* ─────────── назначение питания / БАДов ─────────── */

  const takeFromAthlete = async (kind: AssignmentKind) => {
    setNotice(null);
    setError(null);
    const storage = ls();
    if (!storage || !athlete) {
      setError('Хранилище недоступно — взять назначение у атлета нельзя.');
      return;
    }
    const spaceId = athleteSpaceId(athlete.id);
    let bundle: CoachAssignmentBundle;
    if (kind === 'course') {
      setBusy(true);
      try {
        const { readCourseRowsChecked } = await import('../../../engines/coach/coach-course-store');
        const read = await readCourseRowsChecked(spaceId);
        if (!read.ok) {
          setError('Не удалось прочитать курс атлета — база не открылась.');
          return;
        }
        const plan = planFromCourseRows(read.rows);
        if (!plan.items.length) {
          setError(`У «${athlete.name}» в приложении нет курса — соберите его здесь и сохраните шаблоном.`);
          return;
        }
        bundle = collectAssignmentBundle(storage, spaceId, 'course', {
          createdAt: new Date().toISOString(),
          name: athlete.name,
          coursePlan: plan,
        });
      } catch {
        setError('Не удалось прочитать курс атлета — база не открылась.');
        return;
      } finally {
        setBusy(false);
      }
    } else {
      bundle = collectAssignmentBundle(storage, spaceId, kind, {
        createdAt: new Date().toISOString(),
        name: athlete.name,
      });
      if (describeAssignmentBundle(bundle).keys === 0) {
        setError(`У «${athlete.name}» нет сохранённого ${kind === 'nutrition' ? 'рациона' : 'протокола БАДов'}.`);
        return;
      }
    }
    const res = addCoachAssignment(library, {
      name: `${athlete.name} · ${localIsoDate()}`,
      bundle,
      sourceLabel: athlete.name,
    });
    if (res.error || !res.template) {
      setError(coachAssignmentErrorText(res.error));
      return;
    }
    if (!writeCoachAssignmentsChecked(storage, res.store)) {
      setError('Не хватило места в хранилище — шаблон не сохранён. Освободите место и повторите.');
      return;
    }
    setLibrary(res.store);
    onAudit?.('assignment-saved', athlete.id);
    setNotice(`«${res.template.name}» — в библиотеке. Теперь можно выдать другому атлету.`);
  };

  /* ─────────── курс: черновик ─────────── */

  const courseCatalogRows = useMemo(() => {
    const q = courseQuery.trim().toLowerCase();
    const rows = q ? courseCatalog.filter((c) => c.name.toLowerCase().includes(q)) : courseCatalog;
    return rows.slice(0, 40);
  }, [courseCatalog, courseQuery]);

  const pickedSubstance = courseCatalog.find((c) => c.id === coursePickId) ?? null;

  const addCourseItem = () => {
    setNotice(null);
    setError(null);
    if (!pickedSubstance) {
      setError('Сначала выберите препарат из каталога.');
      return;
    }
    if (courseDraft.items.length >= COURSE_ITEMS_MAX) {
      setError(`В курсе уже ${COURSE_ITEMS_MAX} препаратов — больше не влезет.`);
      return;
    }
    const item = makeCourseItem({
      substanceId: pickedSubstance.id,
      name: pickedSubstance.name,
      doseValue: courseDose,
      doseUnit: courseUnit,
      frequency: coursePerWeek,
      startWeek: courseFrom,
      endWeek: courseTo,
    });
    if (!item) {
      setError('Проверьте дозу и недели: доза больше нуля, неделя «до» не раньше «с».');
      return;
    }
    setCourseDraft((prev) => ({ ...prev, items: [...prev.items, item] }));
    setCoursePickId('');
    setCourseQuery('');
  };

  const removeCourseItem = (index: number) => {
    setCourseDraft((prev) => ({ ...prev, items: prev.items.filter((_, i) => i !== index) }));
  };

  const saveCourseTemplate = () => {
    setNotice(null);
    setError(null);
    const storage = ls();
    if (!storage || !athlete) {
      setError('Хранилище недоступно — шаблон не сохранить.');
      return;
    }
    const check = normalizeCoursePlan({ ...courseDraft, version: 1 });
    if (check.error || !check.plan) {
      setError('В курсе нет ни одного препарата — добавьте хотя бы один.');
      return;
    }
    const name = templateName.trim() || `${athlete.name} · курс ${localIsoDate()}`;
    const bundle = collectAssignmentBundle(storage, athleteSpaceId(athlete.id), 'course', {
      createdAt: new Date().toISOString(),
      name,
      coursePlan: check.plan,
    });
    const res = addCoachAssignment(library, { name, bundle, sourceLabel: athlete.name });
    if (res.error || !res.template) {
      setError(coachAssignmentErrorText(res.error));
      return;
    }
    if (!writeCoachAssignmentsChecked(storage, res.store)) {
      setError('Не хватило места в хранилище — шаблон не сохранён. Освободите место и повторите.');
      return;
    }
    setLibrary(res.store);
    onAudit?.('assignment-saved', athlete.id);
    setNotice(`«${res.template.name}» — в библиотеке. Выдайте её атлетам кнопкой «Выдать».`);
    setTemplateName('');
  };

  const startIssue = (template: CoachAssignmentTemplate) => {
    setIssuing({ template });
    setPick(new Set());
    setNotice(null);
    setError(null);
  };

  const togglePick = (id: string) => {
    setPick((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const doIssue = async () => {
    const storage = ls();
    if (!storage || !issuing) return;
    const kind = issuing.template.kind;
    const plan = issuing.template.bundle.coursePlan ?? null;
    const chosen = athletes.filter((a) => pick.has(a.id));
    if (!chosen.length) return;
    setBusy(true);
    let ok = 0;
    let failed = 0;
    let storeError = '';
    /** Хотя бы у одного атлета прежние данные могли остаться затронутыми. */
    let partial = false;
    /** Откат курса после сбоя выдачи не подтверждён. */
    let courseRollbackFailed = false;
    const reg = readRegistryFromStorage();
    let nextReg = reg;
    for (const a of chosen) {
      const sid = athleteSpaceId(a.id);
      let courseStoreMod: typeof import('../../../engines/coach/coach-course-store') | null = null;
      let prevCoachRows: Record<string, unknown>[] = [];
      if (kind === 'course') {
        if (!plan) {
          failed++;
          continue;
        }
        // Сначала препараты в базу: дату старта пишем только после успешной
        // записи, иначе атлет увидит «курс с датой», но без препаратов.
        try {
          courseStoreMod = await import('../../../engines/coach/coach-course-store');
          // Прежние строки нужны для отката. Если прочитать их не удалось,
          // выдачу не начинаем: иначе откат сотрёт прошлый курс тренера.
          const before = await courseStoreMod.readCourseRowsChecked(sid);
          if (!before.ok) {
            storeError = courseStoreMod.coachCourseStoreErrorText(before.error);
            failed++;
            continue;
          }
          prevCoachRows = before.rows.filter(
            (row) => typeof row.id === 'string' && row.id.startsWith(COACH_COURSE_ID_PREFIX),
          );
          const written = await courseStoreMod.writeCoachCourse(sid, courseRowsFor(plan));
          if (!written.ok) {
            storeError = courseStoreMod.coachCourseStoreErrorText(written.error);
            failed++;
            continue;
          }
        } catch {
          failed++;
          continue;
        }
      }
      const r = applyAssignmentBundle(storage, sid, issuing.template.bundle, { mode: 'replace' });
      if (r.error) {
        if (r.rolledBack === false) partial = true;
        if (kind === 'course' && courseStoreMod) {
          // Откат: возвращаем прежние строки курса тренера (транзакция writeCoachCourse
          // снимает новые coach_course_* и пишет старые; строки атлета не тронуты).
          try {
            const rolled = await courseStoreMod.writeCoachCourse(sid, prevCoachRows as never);
            if (!rolled.ok) {
              partial = true;
              courseRollbackFailed = true;
              storeError = 'Не удалось вернуть прежний курс после сбоя выдачи.';
            }
          } catch {
            partial = true;
            courseRollbackFailed = true;
            storeError = 'Не удалось вернуть прежний курс после сбоя выдачи.';
          }
        }
        failed++;
        continue;
      }
      ok++;
      onAudit?.(AUDIT_KIND[kind], a.id);
      nextReg = upsertSpace(nextReg, { id: sid, athleteId: a.id, label: a.name }).registry;
    }
    if (nextReg !== reg) writeRegistryToStorage(nextReg);
    let counterError = false;
    if (ok > 0) {
      const next = markCoachAssignmentIssued(library, issuing.template.id);
      if (writeCoachAssignmentsChecked(storage, next)) {
        setLibrary(next);
      } else {
        counterError = true;
      }
      if (kind === 'course') setCourseRev((v) => v + 1);
    }
    const names =
      chosen
        .slice(0, 3)
        .map((a) => a.name)
        .join(', ') + (chosen.length > 3 ? ` и ещё ${chosen.length - 3}` : '');
    if (failed) {
      const partialText = partial
        ? courseRollbackFailed
          ? ' Прежний курс вернуть не удалось — проверьте курс у этих атлетов.'
          : ' Часть данных могла остаться изменённой — проверьте назначение у этих атлетов.'
        : '';
      setError(
        `${storeError ? `${storeError} ` : ''}Выдано: ${ok ? names : 'никому'}, не удалось: ${failed}.${partialText}` +
          `${counterError ? ' Счётчик выдачи не сохранён — не хватило места в хранилище.' : ''}`,
      );
    } else if (counterError) {
      setError(
        `«${issuing.template.name}» выдано: ${names}, но счётчик выдачи не сохранён — не хватило места в хранилище.`,
      );
    } else {
      setNotice(`«${issuing.template.name}» выдано: ${names}. Заменило прежнее назначение.`);
    }
    setBusy(false);
    setIssuing(null);
    setPick(new Set());
  };

  const exportTemplate = async (template: CoachAssignmentTemplate) => {
    setNotice(null);
    setError(null);
    try {
      const mod = await import('../../../core/apk-share');
      const fileName = `${template.name.replace(/[^\p{L}\p{N}_-]+/gu, '_')}.coach-assignment.json`;
      const res = await mod.saveTextFileApk(
        fileName,
        JSON.stringify(template.bundle, null, 2),
        'application/json;charset=utf-8',
      );
      if (res === 'failed') {
        setError('Не удалось сохранить файл назначения — устройство отклонило запись.');
        return;
      }
      setNotice(
        pickText(
          locale,
          `Файл назначения: ${shareOutcomeText(res, locale)}`,
          `Assignment file: ${shareOutcomeText(res, locale)}`,
        ),
      );
      onAudit?.('assignment-exported');
    } catch {
      setError('Не удалось сохранить файл назначения.');
    }
  };

  const importTemplate = async (file: File | null | undefined) => {
    if (!file) return;
    setNotice(null);
    setError(null);
    setBusy(true);
    try {
      const text =
        typeof file.text === 'function'
          ? await file.text()
          : await new Promise<string>((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () => resolve(String(reader.result ?? ''));
              reader.onerror = () => reject(reader.error);
              reader.readAsText(file);
            });
      let parsed: unknown;
      try {
        parsed = JSON.parse(text) as unknown;
      } catch {
        setError('Это не файл назначения: внутри не JSON.');
        return;
      }
      const norm = normalizeAssignmentBundle(parsed);
      if (norm.error || !norm.bundle) {
        setError(assignmentBundleErrorText(norm.error) || 'Файл не похож на назначение тренера.');
        return;
      }
      const fallbackName = file.name.replace(/\.coach-assignment\.json$/i, '').replace(/\.json$/i, '');
      const res = addCoachAssignment(library, {
        name: norm.bundle.name || fallbackName || 'Назначение из файла',
        bundle: norm.bundle,
        sourceLabel: 'из файла',
      });
      if (res.error || !res.template) {
        setError(coachAssignmentErrorText(res.error));
        return;
      }
      if (!writeCoachAssignmentsChecked(ls(), res.store)) {
        setError('Не хватило места в хранилище — шаблон не сохранён. Освободите место и повторите.');
        return;
      }
      setLibrary(res.store);
      setPanel(res.template.kind);
      onAudit?.('assignment-imported');
      setNotice(`«${res.template.name}» — в библиотеке. Можно выдавать.`);
    } catch {
      setError('Не удалось прочитать файл.');
    } finally {
      setBusy(false);
    }
  };

  /* ─────────── анализы ─────────── */

  const toggleLabCode = (code: string) => {
    setLabCodes((prev) => (prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]));
  };

  const createLabOrder = () => {
    setNotice(null);
    setError(null);
    if (!athlete) return;
    const res = addCoachLabOrder(orders, {
      athleteId: athlete.id,
      markers: labCodes.map((code) => {
        const def = LAB_MARKER_MAP.find((m) => m.marker === code);
        return { code, name: def?.name ?? code };
      }),
      dueDate: labDue,
      comment: labComment,
    });
    if (res.error || !res.order) {
      setError(coachLabOrderErrorText(res.error));
      return;
    }
    if (!refreshOrders(res.store)) return;
    onAudit?.('lab-order-created', athlete.id);
    setLabCodes([]);
    setLabComment('');
    setNotice(
      `Назначено: ${res.order.markers.map((m) => m.name).join(', ')}${labDue ? ` — срок ${ruDate(labDue)}` : ''}.`,
    );
    setLabDue('');
  };

  const toggleOrder = (id: string) => {
    refreshOrders(toggleCoachLabOrderDone(orders, id));
  };
  const removeOrder = (id: string) => {
    if (!refreshOrders(removeCoachLabOrder(orders, id))) return;
    setNotice(null);
    setConfirmLabDeleteId(null);
  };

  /* ─────────── лист назначения ─────────── */

  const sheetInput = (): AssignmentSheetInput | null => {
    const storage = ls();
    if (!storage || !athlete) return null;
    const sources = collectAssignmentSheetSources(storage, athleteSpaceId(athlete.id));
    const courseLines = athleteCourse ? athleteCourse.items.map(courseItemLine) : [];
    const startDate = sources.courseStartDate || athleteCourse?.startDate || '';
    const course: SheetCourse | null = courseLines.length || startDate ? { startDate, lines: courseLines } : null;
    return {
      athlete: {
        name: athlete.name,
        sex: athlete.sex,
        age: athlete.age,
        weightKg: athlete.weightKg,
        heightCm: athlete.heightCm,
        direction: athlete.direction,
        goal: athlete.goal,
        group: athlete.group,
        contact: athlete.contact,
        startedAt: athlete.startedAt,
      },
      date: localIsoDate(),
      training: sources.training,
      nutrition: sources.nutrition,
      supplements: sources.supplementIds.map(nameOf),
      course,
      labs: listCoachLabOrders(orders, athlete.id)
        .filter((o) => !o.doneAt)
        .map((o) => ({
          markers: o.markers.map((m) => m.name),
          dueDate: o.dueDate,
          comment: o.comment,
          done: !!o.doneAt,
        })),
      coachNote: athlete.note,
    };
  };

  const buildSheet = () => {
    setNotice(null);
    setError(null);
    const input = sheetInput();
    if (!input) {
      setError('Хранилище недоступно — лист не собрать.');
      return;
    }
    setSheetText(buildAssignmentSheetText(input));
  };

  useEffect(() => {
    // Лист пересобирается, когда меняется атлет, назначения анализов, его курс
    // или догрузился каталог имён БАДов: иначе в документ попали бы сырые id.
    if (panel !== 'sheet') return;
    buildSheet();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panel, namesRev, athlete?.id, orders, athleteCourse, courseRev]);

  const printSheet = async () => {
    if (!athlete) return;
    const input = sheetInput();
    if (!input) return;
    setNotice(null);
    setError(null);
    try {
      const { printHtmlApk } = await import('../../../core/apk-share');
      const html = buildAssignmentSheetHtml(input);
      const text = buildAssignmentSheetText(input);
      const res = await printHtmlApk(html, assignmentSheetFileName(athlete.name, localIsoDate()), text);
      if (res === 'failed') {
        setError('Не удалось открыть лист назначения — устройство отклонило печать/сохранение.');
        return;
      }
      setNotice(
        pickText(
          locale,
          `Лист назначения: ${shareOutcomeText(res, locale)}`,
          `Assignment sheet: ${shareOutcomeText(res, locale)}`,
        ),
      );
      onAudit?.('sheet-printed', athlete.id);
    } catch {
      setError('Не удалось открыть лист назначения.');
    }
  };

  const copySheet = async () => {
    if (!sheetText) return;
    setNotice(null);
    setError(null);
    try {
      const { copyOrShareText } = await import('../../../core/apk-share');
      const res = await copyOrShareText(sheetText, 'Лист назначения');
      if (res === 'failed') {
        setError('Копирование недоступно в этом окне.');
        return;
      }
      setNotice(
        pickText(
          locale,
          `Лист назначения: ${shareOutcomeText(res, locale)}.`,
          `Assignment sheet: ${shareOutcomeText(res, locale)}.`,
        ),
      );
    } catch {
      setError('Копирование недоступно в этом окне.');
    }
  };

  /* ─────────── рендер ─────────── */

  const showAssignmentPanel = assignmentKind !== null;
  const kind: AssignmentKind = assignmentKind ?? 'nutrition';

  return (
    <div style={cardStyle} data-coach="assignments">
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
        <div style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--ink, #fff)' }}>{L('Назначения')}</div>
        <div style={{ fontSize: 11, color: colors.textSubtle }}>{L('рацион · БАДы · курс · анализы · лист')}</div>
      </div>
      <div style={{ marginTop: 4, fontSize: 11.5, color: colors.textMuted, lineHeight: 1.45 }}>
        {L('Выдача копирует план в пространство атлета — как выдача тренировки. Дневники и вес не трогаются.')}
      </div>

      {athletes.length === 0 ? (
        <div data-coach="assign-no-athletes" style={{ marginTop: 10, fontSize: 12, color: colors.textMuted }}>
          {L('Сначала добавьте атлета — назначать пока некому.')}
        </div>
      ) : (
        <>
          <label
            htmlFor="coach-assign-athlete"
            style={{ display: 'block', marginTop: 10, fontSize: 11, color: colors.textSubtle, fontWeight: 700 }}
          >
            {L('Кому')}
          </label>
          <PlannerSelect
            id="coach-assign-athlete"
            ariaLabel={L('Кому')}
            coachHook="assign-athlete"
            value={athlete?.id ?? ''}
            onChange={(value) => {
              setAthleteId(value);
              setConfirmDeleteTemplate(null);
              setConfirmLabDeleteId(null);
              setIssuing(null);
              setNotice(null);
              setError(null);
            }}
            options={athletes.map((a) => ({
              value: a.id,
              label: `${a.name}${a.status === 'archived' ? pickText(locale, ' (архив)', ' (archived)') : a.status === 'paused' ? pickText(locale, ' (пауза)', ' (paused)') : ''}`,
            }))}
            accent={ACCENT}
            style={{ marginTop: 4 }}
          />

          <div
            role="tablist"
            aria-label={L('Тип назначения')}
            style={{ display: 'flex', gap: 6, marginTop: 10, flexWrap: 'wrap' }}
          >
            {PANEL_TABS.map((t, index) => {
              const on = panel === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  id={`coach-assign-tab-${t.id}`}
                  aria-selected={on}
                  aria-controls={`coach-assign-panel-${t.id}`}
                  tabIndex={on ? 0 : -1}
                  ref={(el) => {
                    tabRefs.current[t.id] = el;
                  }}
                  data-coach="assign-tab"
                  data-tab={t.id}
                  onClick={() => selectPanel(t.id)}
                  onKeyDown={(e) => onTabKeyDown(e, index)}
                  style={{
                    ...btn('ghost'),
                    border: `1px solid ${on ? withAlpha(ACCENT, '70') : 'var(--border-subtle, rgba(255,255,255,0.12))'}`,
                    background: on ? withAlpha(ACCENT, '1f') : 'rgba(255,255,255,0.04)',
                    color: on ? '#fff' : 'rgba(255,255,255,0.7)',
                  }}
                >
                  <NativeIcon name={t.icon} size={13} />
                  {L(t.label)}
                  {t.id === 'labs' && athleteOrders.filter((o) => !o.doneAt).length > 0
                    ? ` · ${athleteOrders.filter((o) => !o.doneAt).length}`
                    : ''}
                </button>
              );
            })}
          </div>

          {notice && (
            <div
              data-coach="assign-notice"
              role="status"
              style={{ marginTop: 8, fontSize: 11.5, color: colors.green, lineHeight: 1.45 }}
            >
              {L(notice)}
            </div>
          )}
          {error && (
            <div
              data-coach="assign-error"
              role="alert"
              style={{ marginTop: 8, fontSize: 11.5, color: colors.danger, lineHeight: 1.45 }}
            >
              {L(error)}
            </div>
          )}

          {showAssignmentPanel && (
            <div
              role="tabpanel"
              id={`coach-assign-panel-${panel}`}
              aria-labelledby={`coach-assign-tab-${panel}`}
              tabIndex={0}
              style={{ marginTop: 10 }}
            >
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  data-coach="assign-take"
                  onClick={() => void takeFromAthlete(kind)}
                  style={btn('primary')}
                  disabled={busy}
                  title={pickText(
                    locale,
                    `Снять ${ASSIGNMENT_LABELS[kind].toLowerCase()} этого атлета в библиотеку`,
                    `Take this athlete's ${tr(locale, ASSIGNMENT_LABELS[kind]).toLowerCase()} into the library`,
                  )}
                >
                  {L('Взять у атлета')}
                </button>
                <button
                  type="button"
                  data-coach="assign-import-label"
                  disabled={busy}
                  onClick={() => assignImportInputRef.current?.click()}
                  style={{ ...btn('ghost'), cursor: busy ? 'default' : 'pointer', opacity: busy ? 0.6 : 1 }}
                >
                  {busy ? L('Читаем…') : L('Из файла')}
                </button>
                <input
                  ref={assignImportInputRef}
                  type="file"
                  accept=".json,application/json"
                  data-coach="assign-import"
                  disabled={busy}
                  aria-hidden="true"
                  tabIndex={-1}
                  onChange={(e) => {
                    const file = e.target.files?.[0] ?? null;
                    e.target.value = '';
                    void importTemplate(file);
                  }}
                  style={{ display: 'none' }}
                />
              </div>

              {panel === 'course' && (
                <div
                  data-coach="assign-course-editor"
                  style={{
                    marginTop: 10,
                    padding: 11,
                    borderRadius: 12,
                    border: '1px solid var(--border-subtle, rgba(255,255,255,0.10))',
                    background: 'rgba(255,255,255,0.03)',
                  }}
                >
                  <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--ink, #fff)' }}>{L('Собрать курс')}</div>
                  <div style={{ marginTop: 2, fontSize: 11, color: colors.textMuted, lineHeight: 1.45 }}>
                    {L(
                      'Препараты, дозы и недели задаёт тренер: приложение ничего не «подбирает» и не считает безопасным.',
                    )}
                  </div>

                  <label
                    style={{ display: 'block', marginTop: 8, fontSize: 11, color: colors.textSubtle, fontWeight: 700 }}
                  >
                    {L('Старт курса')}
                    <input
                      type="date"
                      value={courseDraft.startDate}
                      onChange={(e) => setCourseDraft((prev) => ({ ...prev, startDate: e.target.value }))}
                      data-coach="assign-course-start"
                      style={{ ...inputStyle, marginTop: 4 }}
                    />
                  </label>

                  <input
                    type="search"
                    value={courseQuery}
                    onChange={(e) => setCourseQuery(e.target.value)}
                    placeholder={L('Поиск препарата: тестостерон, нандролон…')}
                    aria-label={L('Поиск препарата')}
                    data-coach="assign-course-search"
                    style={{ ...inputStyle, marginTop: 8 }}
                  />

                  <div
                    data-coach="assign-course-catalog"
                    style={{
                      marginTop: 6,
                      maxHeight: 180,
                      overflowY: 'auto',
                      border: '1px solid rgba(255,255,255,0.08)',
                      borderRadius: 10,
                    }}
                  >
                    {courseCatalogStatus !== 'ready' && courseCatalogStatus !== 'error' ? (
                      <div
                        data-coach="assign-course-loading"
                        role="status"
                        style={{ padding: 10, fontSize: 11.5, color: colors.textMuted }}
                      >
                        {L('Загружаем каталог препаратов…')}
                      </div>
                    ) : courseCatalogStatus === 'error' ? (
                      <div
                        data-coach="assign-course-error"
                        role="alert"
                        style={{ padding: 10, fontSize: 11.5, color: colors.danger, lineHeight: 1.45 }}
                      >
                        {L('Каталог препаратов не загрузился — без него выбрать препарат нельзя.')}
                        <div style={{ marginTop: 6 }}>
                          <button
                            type="button"
                            data-coach="assign-course-retry"
                            onClick={() => {
                              setCourseCatalogStatus('loading');
                              setCourseCatalogRetry((v) => v + 1);
                            }}
                            style={{ ...btn('ghost'), fontSize: 11 }}
                          >
                            {L('Повторить')}
                          </button>
                        </div>
                      </div>
                    ) : courseCatalogRows.length === 0 ? (
                      <div style={{ padding: 10, fontSize: 11.5, color: colors.textMuted }}>
                        {L('По запросу ничего не нашлось.')}
                      </div>
                    ) : (
                      courseCatalogRows.map((c) => {
                        const on = coursePickId === c.id;
                        return (
                          <button
                            key={c.id}
                            type="button"
                            data-coach="assign-course-item"
                            data-id={c.id}
                            onClick={() => setCoursePickId(on ? '' : c.id)}
                            style={{
                              display: 'flex',
                              width: '100%',
                              alignItems: 'center',
                              gap: 8,
                              padding: '8px 10px',
                              fontSize: 11.5,
                              textAlign: 'left',
                              color: on ? '#fff' : 'rgba(255,255,255,0.78)',
                              background: on ? withAlpha(AMBER, '1f') : 'transparent',
                              border: 'none',
                              borderBottom: '1px solid rgba(255,255,255,0.05)',
                              cursor: 'pointer',
                              minHeight: 44,
                            }}
                          >
                            <span style={{ flex: 1 }}>{c.name}</span>
                            {on && <span style={{ fontSize: 10, color: colors.textMuted }}>{L('выбран')}</span>}
                          </button>
                        );
                      })
                    )}
                  </div>

                  <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
                    <label style={{ flex: '1 1 90px', fontSize: 11, color: colors.textSubtle }}>
                      {L('Доза')}
                      <input
                        type="number"
                        inputMode="decimal"
                        min={0}
                        value={courseDose}
                        onChange={(e) => setCourseDose(e.target.value)}
                        data-coach="assign-course-dose"
                        style={{ ...inputStyle, marginTop: 4 }}
                      />
                    </label>
                    <div style={{ flex: '0 1 90px', fontSize: 11, color: colors.textSubtle }}>
                      <div style={{ marginBottom: 4 }}>{L('Единица')}</div>
                      <PlannerSelect
                        ariaLabel={L('Единица дозы')}
                        coachHook="assign-unit"
                        value={courseUnit}
                        onChange={(value) => setCourseUnit(value)}
                        options={['мг', 'мкг', 'МЕ', 'таб'].map((u) => ({ value: u, label: u }))}
                        accent={ACCENT}
                      />
                    </div>
                    <label style={{ flex: '0 1 100px', fontSize: 11, color: colors.textSubtle }}>
                      {L('В неделю')}
                      <input
                        type="number"
                        inputMode="numeric"
                        min={0}
                        value={coursePerWeek}
                        onChange={(e) => setCoursePerWeek(e.target.value)}
                        data-coach="assign-course-freq"
                        style={{ ...inputStyle, marginTop: 4 }}
                      />
                    </label>
                    <label style={{ flex: '0 1 80px', fontSize: 11, color: colors.textSubtle }}>
                      {L('С недели')}
                      <input
                        type="number"
                        inputMode="numeric"
                        min={0}
                        value={courseFrom}
                        onChange={(e) => setCourseFrom(e.target.value)}
                        data-coach="assign-course-from"
                        style={{ ...inputStyle, marginTop: 4 }}
                      />
                    </label>
                    <label style={{ flex: '0 1 80px', fontSize: 11, color: colors.textSubtle }}>
                      {L('По неделю')}
                      <input
                        type="number"
                        inputMode="numeric"
                        min={0}
                        value={courseTo}
                        onChange={(e) => setCourseTo(e.target.value)}
                        data-coach="assign-course-to"
                        style={{ ...inputStyle, marginTop: 4 }}
                      />
                    </label>
                  </div>

                  <button
                    type="button"
                    data-coach="assign-course-add"
                    onClick={addCourseItem}
                    style={{ ...btn('ghost'), marginTop: 8 }}
                  >
                    {L('Добавить в курс')}
                  </button>

                  {courseDraft.items.length > 0 && (
                    <div style={{ marginTop: 10, display: 'grid', gap: 6 }} data-coach="assign-course-draft">
                      {courseDraft.items.map((item, index) => (
                        <div
                          key={`${item.substanceId}_${index}`}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 8,
                            padding: '7px 10px',
                            borderRadius: 10,
                            background: 'rgba(0,0,0,0.22)',
                            border: '1px solid rgba(255,255,255,0.08)',
                          }}
                        >
                          <span style={{ flex: 1, fontSize: 11.5, color: 'var(--ink, #fff)' }}>
                            {courseItemLine(item)}
                          </span>
                          <button
                            type="button"
                            aria-label={pickText(locale, `Убрать ${item.name}`, `Remove ${item.name}`)}
                            onClick={() => removeCourseItem(index)}
                            style={{
                              ...btn('ghost'),
                              padding: '4px 8px',
                              fontSize: 11,
                              color: '#ef4444',
                              borderColor: 'rgba(239,68,68,0.25)',
                            }}
                          >
                            ✕
                          </button>
                        </div>
                      ))}
                      <div style={{ fontSize: 10.5, color: colors.textMuted }}>
                        {pickText(
                          locale,
                          `${courseDraft.items.length} преп. · ${describeCoursePlan(courseDraft).weeks} нед`,
                          `${courseDraft.items.length} items · ${describeCoursePlan(courseDraft).weeks} wk`,
                        )}
                      </div>
                    </div>
                  )}

                  <div style={{ display: 'flex', gap: 6, marginTop: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
                    <label style={{ flex: '1 1 180px', fontSize: 11, color: colors.textSubtle }}>
                      {L('Название шаблона')}
                      <input
                        type="text"
                        value={templateName}
                        onChange={(e) => setTemplateName(e.target.value)}
                        maxLength={60}
                        placeholder={pickText(
                          locale,
                          `${athlete?.name ?? 'атлет'} · курс`,
                          `${athlete?.name ?? 'athlete'} · cycle`,
                        )}
                        data-coach="assign-course-name"
                        style={{ ...inputStyle, marginTop: 4 }}
                      />
                    </label>
                    <button
                      type="button"
                      data-coach="assign-course-save"
                      onClick={saveCourseTemplate}
                      disabled={courseDraft.items.length === 0}
                      style={{
                        ...btn('primary'),
                        background: AMBER,
                        color: '#221601',
                        opacity: courseDraft.items.length ? 1 : 0.55,
                      }}
                    >
                      {L('В библиотеку')}
                    </button>
                  </div>

                  <div style={{ marginTop: 10, fontSize: 11, color: colors.textMuted, lineHeight: 1.45 }}>
                    {athleteCourse
                      ? pickText(
                          locale,
                          `У атлета в курсе: ${athleteCourse.items.length} преп.`,
                          `Athlete cycle: ${athleteCourse.items.length} items`,
                        )
                      : L('У атлета курс не задан.')}{' '}
                    {L('Выдача заменит препараты, выданные тренером раньше; записи, которые атлет вёл сам, останутся.')}
                  </div>
                </div>
              )}

              <div data-coach="assign-templates" style={{ marginTop: 10, display: 'grid', gap: 8 }}>
                {templates.length === 0 ? (
                  <div style={{ fontSize: 11.5, color: colors.textMuted }}>
                    В библиотеке нет шаблонов «{ASSIGNMENT_LABELS[kind]}». «Взять у атлета» снимет текущий план, и его
                    можно будет выдать сразу нескольким.
                  </div>
                ) : (
                  templates.map((t) => {
                    const d = describeAssignmentBundle(t.bundle);
                    return (
                      <div
                        key={t.id}
                        data-coach="assign-template"
                        data-kind={t.kind}
                        style={{
                          border: '1px solid var(--border-subtle, rgba(255,255,255,0.10))',
                          borderRadius: 12,
                          padding: '10px 11px',
                          background: 'rgba(255,255,255,0.03)',
                        }}
                      >
                        <div style={{ fontSize: 12.5, fontWeight: 800, color: 'var(--ink, #fff)' }}>{t.name}</div>
                        <div style={{ marginTop: 2, fontSize: 11, color: colors.textSubtle, lineHeight: 1.45 }}>
                          {d.parts.join(' · ')}
                        </div>
                        <div style={{ marginTop: 2, fontSize: 10.5, color: colors.textMuted }}>
                          {t.sourceLabel
                            ? pickText(locale, `источник: ${t.sourceLabel} · `, `source: ${t.sourceLabel} · `)
                            : ''}
                          {pickText(locale, `выдано ${t.issuedCount}`, `issued ${t.issuedCount}`)}
                          {t.lastIssuedAt ? ` · ${ruDate(t.lastIssuedAt.slice(0, 10), locale)}` : ''}
                        </div>
                        <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            data-coach="assign-issue"
                            onClick={() => startIssue(t)}
                            style={{ ...btn('primary'), background: kind === 'supplements' ? VIOLET : ACCENT }}
                          >
                            {L('Выдать')}
                          </button>
                          <button type="button" onClick={() => void exportTemplate(t)} style={btn('ghost')}>
                            {L('Файл')}
                          </button>
                          <button
                            type="button"
                            aria-label={
                              confirmDeleteTemplate === t.id
                                ? pickText(
                                    locale,
                                    `Подтвердить удаление шаблона ${t.name}`,
                                    `Confirm deleting template ${t.name}`,
                                  )
                                : pickText(locale, `Удалить шаблон ${t.name}`, `Delete template ${t.name}`)
                            }
                            onClick={() => {
                              if (confirmDeleteTemplate !== t.id) {
                                // Удаление шаблона — в два нажатия: случайный тап не теряет шаблон.
                                setConfirmDeleteTemplate(t.id);
                                setNotice(`Нажмите ✕ ещё раз, чтобы удалить «${t.name}».`);
                                return;
                              }
                              const next = removeCoachAssignment(library, t.id);
                              if (!writeCoachAssignmentsChecked(ls(), next)) {
                                setNotice(null);
                                setError(
                                  'Не хватило места в хранилище — шаблон не удалён. Освободите место и повторите.',
                                );
                                return;
                              }
                              setLibrary(next);
                              setConfirmDeleteTemplate(null);
                              onAudit?.('assignment-deleted');
                            }}
                            style={{
                              ...btn('ghost'),
                              color: '#ef4444',
                              borderColor:
                                confirmDeleteTemplate === t.id ? 'rgba(239,68,68,0.85)' : 'rgba(239,68,68,0.25)',
                            }}
                          >
                            {confirmDeleteTemplate === t.id ? L('Точно?') : '✕'}
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {issuing && (
                <div
                  data-coach="assign-issue-panel"
                  style={{
                    marginTop: 10,
                    padding: 11,
                    borderRadius: 12,
                    border: `1px solid ${withAlpha(ACCENT, '55')}`,
                    background: withAlpha(ACCENT, '12'),
                  }}
                >
                  <div style={{ fontSize: 12.5, fontWeight: 800, color: 'var(--ink, #fff)' }}>
                    {pickText(locale, `Выдать: ${issuing.template.name}`, `Issue: ${issuing.template.name}`)}
                  </div>
                  <div style={{ marginTop: 2, fontSize: 11, color: colors.textMuted, lineHeight: 1.45 }}>
                    {pickText(
                      locale,
                      `Заменит текущее ${ASSIGNMENT_LABELS[issuing.template.kind].toLowerCase()} у выбранных. Дневники, вес и анализы не тронем.`,
                      `Replaces the current ${tr(locale, ASSIGNMENT_LABELS[issuing.template.kind]).toLowerCase()} for selected athletes. Diaries, weight and labs are untouched.`,
                    )}
                  </div>
                  <div style={{ marginTop: 8, display: 'grid', gap: 4, maxHeight: 190, overflowY: 'auto' }}>
                    {athletes.map((a) => (
                      <PlannerCheckButton
                        key={a.id}
                        coachHook="assign-pick"
                        checked={pick.has(a.id)}
                        onChange={() => togglePick(a.id)}
                        ariaLabel={pickText(locale, `Выбрать атлета ${a.name}`, `Select athlete ${a.name}`)}
                        accent={ACCENT}
                        extraData={{ 'data-athlete-id': a.id }}
                        style={{ color: 'var(--ink, #fff)', fontSize: 12 }}
                      >
                        {a.name}
                      </PlannerCheckButton>
                    ))}
                  </div>
                  <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      data-coach="assign-issue-confirm"
                      onClick={() => void doIssue()}
                      disabled={pick.size === 0 || busy}
                      style={{ ...btn('primary'), opacity: pick.size === 0 || busy ? 0.55 : 1 }}
                    >
                      {pickText(locale, `Выдать выбранным (${pick.size})`, `Issue to selected (${pick.size})`)}
                    </button>
                    <button
                      type="button"
                      data-coach="assign-issue-cancel"
                      onClick={() => {
                        setIssuing(null);
                        setPick(new Set());
                      }}
                      style={btn('ghost')}
                    >
                      {L('Отмена')}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {panel === 'labs' && athlete && (
            <div
              role="tabpanel"
              id="coach-assign-panel-labs"
              aria-labelledby="coach-assign-tab-labs"
              tabIndex={0}
              style={{ marginTop: 10 }}
              data-coach="assign-labs"
            >
              <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--ink, #fff)' }}>{L('Назначить анализы')}</div>
              <div style={{ marginTop: 2, fontSize: 11, color: colors.textMuted, lineHeight: 1.45 }}>
                {L('Маркеры из каталога приложения. Это список к сдаче, а не медицинское назначение.')}
              </div>
              <input
                type="search"
                value={labQuery}
                onChange={(e) => setLabQuery(e.target.value)}
                placeholder={L('Поиск: ферритин, АЛТ, тестостерон…')}
                aria-label={L('Поиск маркера')}
                data-coach="assign-lab-search"
                style={{ ...inputStyle, marginTop: 8 }}
              />
              {labCodes.length > 0 && (
                <div data-coach="assign-lab-chosen" style={{ marginTop: 8, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {labCodes.map((code) => (
                    <button
                      key={code}
                      type="button"
                      onClick={() => toggleLabCode(code)}
                      aria-label={pickText(locale, `Убрать ${code}`, `Remove ${code}`)}
                      style={{ ...btn('ghost'), padding: '6px 10px', fontSize: 11 }}
                    >
                      {LAB_MARKER_MAP.find((m) => m.marker === code)?.name ?? code} ✕
                    </button>
                  ))}
                </div>
              )}
              <div
                style={{
                  marginTop: 8,
                  maxHeight: 210,
                  overflowY: 'auto',
                  border: '1px solid rgba(255,255,255,0.08)',
                  borderRadius: 10,
                }}
              >
                {markerRows.map((m) => {
                  const on = labCodes.includes(m.marker);
                  return (
                    <PlannerCheckButton
                      key={m.marker}
                      coachHook="assign-lab-marker"
                      checked={on}
                      onChange={() => toggleLabCode(m.marker)}
                      ariaLabel={pickText(locale, `Маркер ${m.name}`, `Marker ${m.name}`)}
                      accent={AMBER}
                      extraData={{ 'data-marker': m.marker }}
                      style={{
                        padding: '7px 10px',
                        borderRadius: 0,
                        fontSize: 12,
                        color: on ? '#fff' : 'rgba(255,255,255,0.78)',
                        background: on ? withAlpha(AMBER, '18') : 'transparent',
                      }}
                      trailingAlways
                      trailing={
                        <span style={{ fontSize: 10.5, color: colors.textMuted }}>
                          {m.marker} · {m.unit}
                        </span>
                      }
                    >
                      {m.name}
                    </PlannerCheckButton>
                  );
                })}
                {markerRows.length === 0 && (
                  <div style={{ padding: 10, fontSize: 11.5, color: colors.textMuted }}>
                    {L('По запросу ничего не нашлось.')}
                  </div>
                )}
              </div>
              <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
                <label style={{ flex: '1 1 150px', fontSize: 11, color: colors.textSubtle }}>
                  {L('Срок')}
                  <input
                    type="date"
                    value={labDue}
                    onChange={(e) => setLabDue(e.target.value)}
                    data-coach="assign-lab-due"
                    style={{ ...inputStyle, marginTop: 4 }}
                  />
                </label>
                <label style={{ flex: '2 1 200px', fontSize: 11, color: colors.textSubtle }}>
                  {L('Комментарий')}
                  <input
                    type="text"
                    value={labComment}
                    onChange={(e) => setLabComment(e.target.value)}
                    maxLength={300}
                    placeholder={L('натощак, утром, за 3 дня без тренировок')}
                    data-coach="assign-lab-comment"
                    style={{ ...inputStyle, marginTop: 4 }}
                  />
                </label>
              </div>
              <button
                type="button"
                data-coach="assign-lab-create"
                onClick={createLabOrder}
                disabled={labCodes.length === 0}
                style={{
                  ...btn('primary'),
                  marginTop: 8,
                  background: AMBER,
                  color: '#221601',
                  opacity: labCodes.length ? 1 : 0.55,
                }}
              >
                {pickText(locale, `Назначить (${labCodes.length})`, `Order (${labCodes.length})`)}
              </button>

              <div style={{ marginTop: 12, fontSize: 12, fontWeight: 800, color: 'var(--ink, #fff)' }}>
                {L('Назначено этому атлету')}
              </div>
              <div style={{ marginTop: 6, display: 'grid', gap: 6 }} data-coach="assign-lab-orders">
                {athleteOrders.length === 0 ? (
                  <div style={{ fontSize: 11.5, color: colors.textMuted }}>{L('Пока ничего не назначено.')}</div>
                ) : (
                  athleteOrders.map((o) => {
                    const state = labOrderState(o, localIsoDate());
                    return (
                      <div
                        key={o.id}
                        data-coach="assign-lab-order"
                        data-state={state}
                        style={{
                          border: '1px solid var(--border-subtle, rgba(255,255,255,0.10))',
                          borderRadius: 10,
                          padding: '9px 10px',
                          background: state === 'overdue' ? 'rgba(239,68,68,0.08)' : 'rgba(255,255,255,0.03)',
                          opacity: state === 'done' ? 0.65 : 1,
                        }}
                      >
                        <div
                          style={{
                            fontSize: 12,
                            fontWeight: 700,
                            color: 'var(--ink, #fff)',
                            textDecoration: state === 'done' ? 'line-through' : 'none',
                          }}
                        >
                          {o.markers.map((m) => m.name).join(', ')}
                        </div>
                        <div
                          style={{
                            marginTop: 2,
                            fontSize: 10.5,
                            color: state === 'overdue' ? '#fca5a5' : colors.textMuted,
                          }}
                        >
                          {o.dueDate
                            ? pickText(locale, `срок ${ruDate(o.dueDate)}`, `due ${ruDate(o.dueDate, locale)}`)
                            : L('без срока')}
                          {state === 'overdue' ? pickText(locale, ' · просрочено', ' · overdue') : ''}
                          {state === 'done' ? pickText(locale, ' · сдано', ' · done') : ''}
                          {o.comment ? ` · ${o.comment}` : ''}
                        </div>
                        <div style={{ display: 'flex', gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            onClick={() => toggleOrder(o.id)}
                            style={{ ...btn('ghost'), fontSize: 11 }}
                          >
                            {o.doneAt ? L('Вернуть в работу') : L('Сдано')}
                          </button>
                          <button
                            type="button"
                            data-coach="assign-lab-delete"
                            data-confirming={confirmLabDeleteId === o.id}
                            aria-label={
                              confirmLabDeleteId === o.id
                                ? L('Подтвердить удаление назначения анализов')
                                : L('Удалить назначение анализов')
                            }
                            onClick={() => {
                              if (confirmLabDeleteId !== o.id) {
                                setConfirmLabDeleteId(o.id);
                                setNotice('Нажмите ✕ ещё раз, чтобы удалить назначение анализов.');
                                return;
                              }
                              removeOrder(o.id);
                            }}
                            style={{
                              ...btn(confirmLabDeleteId === o.id ? 'danger' : 'ghost'),
                              fontSize: 11,
                              color: '#ef4444',
                              borderColor:
                                confirmLabDeleteId === o.id ? 'rgba(239,68,68,0.85)' : 'rgba(239,68,68,0.25)',
                            }}
                          >
                            {confirmLabDeleteId === o.id ? L('Точно?') : '✕'}
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {panel === 'sheet' && athlete && (
            <div
              role="tabpanel"
              id="coach-assign-panel-sheet"
              aria-labelledby="coach-assign-tab-sheet"
              tabIndex={0}
              style={{ marginTop: 10 }}
              data-coach="assign-sheet"
            >
              <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--ink, #fff)' }}>{L('Лист назначения')}</div>
              <div style={{ marginTop: 2, fontSize: 11, color: colors.textMuted, lineHeight: 1.45 }}>
                {L(
                  'Одна страница: тренировка, рацион, БАДы, курс, анализы и ваш комментарий. Печать → «Сохранить как PDF».',
                )}
              </div>
              <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
                <button type="button" data-coach="assign-sheet-build" onClick={buildSheet} style={btn('ghost')}>
                  {L('Собрать')}
                </button>
                <button
                  type="button"
                  data-coach="assign-sheet-print"
                  onClick={() => void printSheet()}
                  style={btn('primary')}
                >
                  {L(isNativeApp() ? 'Печать / HTML' : 'Печать / PDF')}
                </button>
                <button type="button" onClick={() => void copySheet()} style={btn('ghost')} disabled={!sheetText}>
                  {L('Копировать')}
                </button>
              </div>
              {sheetText && (
                <pre
                  data-coach="assign-sheet-text"
                  tabIndex={0}
                  aria-label={L('Текст листа назначения')}
                  style={{
                    marginTop: 10,
                    padding: 10,
                    borderRadius: 10,
                    background: 'rgba(0,0,0,0.28)',
                    border: '1px solid rgba(255,255,255,0.08)',
                    color: 'rgba(255,255,255,0.86)',
                    fontSize: 11,
                    lineHeight: 1.5,
                    whiteSpace: 'pre-wrap',
                    wordBreak: 'break-word',
                    maxHeight: 320,
                    overflowY: 'auto',
                  }}
                >
                  {sheetText}
                </pre>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
};
