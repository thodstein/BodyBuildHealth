/**
 * DiaryDataCenter.tsx — «Центр данных» дневника тренировок:
 *  • счётчики разделов (тренировки/подходы/замеры/вес/практики/сон/заметки);
 *  • «Скачать всё (ZIP)» через buildDiaryZipV2 + saveBlobApk (web — download),
 *    честный статус через shareOutcomeLabel;
 *  • CSV-пресеты: расширенный / Strong-вид / Hevy-вид (формат для переноса);
 *  • импорт файла (бэкап v2/v1 или CSV) с dry-run превью added/updated/skipped/
 *    conflicts, выбором стратегии и кнопками «Импортировать»/«Отмена»;
 *  • «Откатить последний импорт» при наличии авто-снимка;
 *  • «Проверка данных» (дубли, 0 подходов, даты в будущем, нет длительности) —
 *    только список, без молчаливых правок;
 *  • Health Connect — чтение HRV/RHR/сон/шаги и выгрузка замеров веса по кнопке
 *    (`@capgo/capacitor-health`: requestAuthorization + saveSample; повторный тап
 *    не дублирует уже выгруженное); запись тренировок плагин не экспонирует —
 *    не имитируется;
 *  • единицы кг/фунты — настройка профиля (settings.system.preferredUnits),
 *    хранение всегда в кг.
 *
 * Self-contained: берёт контекст из DiaryHubContext (TrainingDiaryHub) либо
 * пропс `hub` (для тестов/standalone), не требует внешних диалогов.
 */
import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { localIsoDate } from '../../../core/local-date';
import { saveBlobApk, saveCsvApk, shareOutcomeLabel } from '../../../core/apk-share';
import {
  exportWeightToHealth,
  getHealthBridgeAvailability,
  syncNativeHealthTelemetry,
  type HealthBridgeAvailability,
} from '../../../core/health-telemetry-bridge';
import { getWeightLog } from '../../../engines/profile-store';
import { getProfileUnits, normalizeProfileUnits, type ProfileUnits } from '../../../core/profile-units';
import { updateSection } from '../../../core/profile-manager';
import {
  findDuplicateWorkouts,
  getStorageTrimWarning,
  type StorageTrimWarning,
} from '../../../engines/workout-logger.engine';
import {
  applyDiaryImport,
  buildDiaryZipV2,
  collectDiaryData,
  countDiaryData,
  createDiaryBackupV2FromData,
  getRollbackInfo,
  planDiaryImport,
  rollbackDiaryImport,
  validateDiaryBackupV2,
  type DiaryBackupCounts,
  type DiaryBackupV2,
  type DiaryBackupV2Data,
  type DiaryBackupValidation,
  type DiaryHubLike,
  type DiaryImportPlan,
  type DiaryImportStrategy,
  type DiaryRollbackInfo,
} from '../../../engines/diary-backup-v2';
import {
  exportWorkoutsExtendedCsv,
  exportWorkoutsHevyStyleCsv,
  exportWorkoutsStrongStyleCsv,
  parseWorkoutCsvImport,
  type WorkoutCsvImportResult,
} from '../../../engines/diary-csv-presets';
import { ruCount, RU_SETS, RU_TRAININGS } from '../../../engines/ru-plural';
import { diaryStyles as style } from './diary-tokens';
import { DiaryHubContext, type DiaryHubCtx } from './diary-hub-context';

export interface DiaryDataCenterProps {
  /** Контекст хаба; если не передан — берётся из DiaryHubContext (TrainingDiaryHub). */
  hub?: DiaryHubCtx;
}

type StatusKind = 'ok' | 'warn' | 'err';
interface UiStatus {
  kind: StatusKind;
  text: string;
}

interface DataCheckIssue {
  code: 'duplicates' | 'no-sets' | 'future' | 'no-duration';
  title: string;
  detail: string;
}

interface PendingImport {
  fileName: string;
  formatLabel: string;
  source: DiaryBackupV2 | DiaryBackupValidation;
  plan: DiaryImportPlan;
  csv?: WorkoutCsvImportResult;
  warnings: string[];
  incompleteNote: string | null;
}

function errText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

function readTextFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Не удалось прочитать файл'));
    reader.readAsText(file);
  });
}

const BTN: React.CSSProperties = {
  padding: '10px 14px',
  minHeight: 44,
  borderRadius: 10,
  border: 'none',
  cursor: 'pointer',
  fontWeight: 700,
  fontSize: 12,
};
const BTN_PRIMARY: React.CSSProperties = {
  ...BTN,
  background: 'var(--accent)',
  color: '#000',
};
const BTN_GHOST: React.CSSProperties = {
  ...BTN,
  background: 'rgba(255,255,255,0.06)',
  color: '#fff',
  border: '1px solid rgba(255,255,255,0.12)',
  fontWeight: 600,
};
const CHIP: React.CSSProperties = {
  padding: '8px 12px',
  minHeight: 44,
  borderRadius: 10,
  cursor: 'pointer',
  fontSize: 11,
  fontWeight: 700,
  background: 'rgba(255,255,255,0.04)',
  color: '#fff',
  border: '1px solid rgba(255,255,255,0.1)',
};
const STAT_BOX: React.CSSProperties = {
  flex: '1 1 90px',
  minWidth: 86,
  padding: '8px 10px',
  borderRadius: 10,
  background: 'rgba(255,255,255,0.04)',
  border: '1px solid rgba(255,255,255,0.07)',
};

function runDataCheck(workouts: DiaryHubCtx['historyWorkouts']): DataCheckIssue[] {
  const issues: DataCheckIssue[] = [];
  const today = localIsoDate();
  const list = Array.isArray(workouts) ? workouts : [];
  for (const group of findDuplicateWorkouts(list)) {
    issues.push({
      code: 'duplicates',
      title: 'Дубли тренировок',
      detail: `${group.keep.date} · ${group.keep.split || 'Тренировка'} — копий: ${group.dupes.length}`,
    });
  }
  for (const w of list) {
    const date = String(w.date || '').slice(0, 10);
    const name = w.split || 'Тренировка';
    const sets = (Array.isArray(w.exercises) ? w.exercises : []).reduce(
      (s, e) => s + (Array.isArray(e?.sets) ? e.sets.length : 0),
      0,
    );
    if (sets === 0) {
      issues.push({ code: 'no-sets', title: 'Тренировка без подходов', detail: `${date || '—'} · ${name}` });
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(date) && date > today) {
      issues.push({ code: 'future', title: 'Дата в будущем', detail: `${date} · ${name}` });
    }
    if (!(Number(w.duration) > 0)) {
      issues.push({ code: 'no-duration', title: 'Не указана длительность', detail: `${date || '—'} · ${name}` });
    }
  }
  return issues;
}

export const DiaryDataCenter: React.FC<DiaryDataCenterProps> = ({ hub: hubProp }) => {
  const ctx = useContext(DiaryHubContext);
  const hub = hubProp ?? ctx;
  const hubRef = useRef<DiaryHubCtx | null>(hub);
  hubRef.current = hub ?? null;

  const [data, setData] = useState<DiaryBackupV2Data | null>(null);
  const [counts, setCounts] = useState<DiaryBackupCounts | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [status, setStatus] = useState<UiStatus | null>(null);
  const [pending, setPending] = useState<PendingImport | null>(null);
  const [strategy, setStrategy] = useState<DiaryImportStrategy>('missing');
  const [rollbackInfo, setRollbackInfo] = useState<DiaryRollbackInfo | null>(null);
  const [checks, setChecks] = useState<DataCheckIssue[] | null>(null);
  const [units, setUnits] = useState<ProfileUnits>(() => getProfileUnits());
  const [health, setHealth] = useState<HealthBridgeAvailability>(() => getHealthBridgeAvailability());
  const [trimWarning, setTrimWarning] = useState<StorageTrimWarning | null>(() => getStorageTrimWarning());

  const getDiaryLike = useCallback((): DiaryHubLike | undefined => {
    const d = hubRef.current?.diary as Partial<DiaryHubLike> | undefined;
    if (d && typeof d.getWorkoutLogs === 'function' && typeof d.saveWorkoutLog === 'function') {
      return d as DiaryHubLike;
    }
    return undefined;
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const h = hubRef.current;
      const workouts = h && Array.isArray(h.historyWorkouts) ? h.historyWorkouts : undefined;
      const next = await collectDiaryData({ workouts, diary: getDiaryLike() });
      setData(next);
      setCounts(countDiaryData(next));
      setRollbackInfo(getRollbackInfo());
      setUnits(getProfileUnits());
      setHealth(getHealthBridgeAvailability());
      setTrimWarning(getStorageTrimWarning());
    } catch (e) {
      setStatus({ kind: 'err', text: `Не удалось прочитать данные дневника: ${errText(e)}` });
    } finally {
      setLoading(false);
    }
  }, [getDiaryLike]);

  // Перечитываем сводку, когда родитель обновил историю тренировок (после импорта/отката).
  const hubHistory = hub?.historyWorkouts;
  useEffect(() => {
    void refresh();
  }, [refresh, hubHistory]);

  const currentWorkouts = useCallback(() => {
    if (data) return data.workouts;
    const h = hubRef.current;
    return h && Array.isArray(h.historyWorkouts) ? h.historyWorkouts : undefined;
  }, [data]);

  const onRefreshClick = useCallback(() => {
    void refresh();
  }, [refresh]);

  // ── ZIP ──────────────────────────────────────────────────────────────────
  const downloadZip = async () => {
    setBusy('zip');
    setStatus(null);
    try {
      const zip = await buildDiaryZipV2({
        workouts: data?.workouts,
        diary: getDiaryLike(),
      });
      const blob = new Blob([zip.bytes as unknown as BlobPart], { type: 'application/zip' });
      const outcome = await saveBlobApk(zip.filename, blob);
      setStatus({
        kind: outcome === 'failed' ? 'err' : 'ok',
        text:
          outcome === 'failed'
            ? `ZIP: ${shareOutcomeLabel(outcome)} — попробуйте ещё раз или проверьте хранилище`
            : `ZIP: ${shareOutcomeLabel(outcome)} · ${zip.filename}`,
      });
    } catch (e) {
      setStatus({ kind: 'err', text: `ZIP: ошибка — ${errText(e)}` });
    } finally {
      setBusy(null);
    }
  };

  // ── CSV-пресеты ──────────────────────────────────────────────────────────
  const exportCsv = (kind: 'extended' | 'strong' | 'hevy') => {
    const list = data?.workouts || [];
    if (list.length === 0) {
      setStatus({ kind: 'warn', text: 'Нет тренировок для экспорта CSV.' });
      return;
    }
    const csv =
      kind === 'extended'
        ? exportWorkoutsExtendedCsv(list)
        : kind === 'strong'
          ? exportWorkoutsStrongStyleCsv(list)
          : exportWorkoutsHevyStyleCsv(list);
    const label = kind === 'extended' ? 'CSV (расширенный)' : kind === 'strong' ? 'CSV (Strong-вид)' : 'CSV (Hevy-вид)';
    const file =
      kind === 'extended'
        ? `diary_workouts_${localIsoDate()}.csv`
        : kind === 'strong'
          ? `diary_strong_${localIsoDate()}.csv`
          : `diary_hevy_${localIsoDate()}.csv`;
    setBusy(`csv-${kind}`);
    void saveCsvApk(file, csv)
      .then((outcome) => {
        setStatus({
          kind: outcome === 'failed' ? 'err' : 'ok',
          text:
            outcome === 'failed'
              ? `${label}: ${shareOutcomeLabel(outcome)}`
              : `${label}: ${shareOutcomeLabel(outcome)} · ${file}`,
        });
      })
      .catch((e) => setStatus({ kind: 'err', text: `${label}: ошибка — ${errText(e)}` }))
      .finally(() => setBusy(null));
  };

  // ── Импорт файла ─────────────────────────────────────────────────────────
  const buildPlanFor = useCallback(
    async (source: DiaryBackupV2 | DiaryBackupValidation, nextStrategy: DiaryImportStrategy) => {
      return planDiaryImport(source, {
        strategy: nextStrategy,
        currentWorkouts: currentWorkouts(),
        diary: getDiaryLike(),
      });
    },
    [currentWorkouts, getDiaryLike],
  );

  const handleImportFile = async (file: File) => {
    setPending(null);
    setStatus(null);
    try {
      const text = (await readTextFile(file)).replace(/^\uFEFF/, '').trim();
      if (!text) {
        setStatus({ kind: 'err', text: 'Файл пуст.' });
        return;
      }
      const looksJson = text.startsWith('{') || text.startsWith('[');
      if (looksJson) {
        let parsed: unknown;
        try {
          parsed = JSON.parse(text);
        } catch {
          setStatus({ kind: 'err', text: 'Не удалось разобрать JSON: файл повреждён или это не бэкап.' });
          return;
        }
        const validation = validateDiaryBackupV2(parsed);
        if (!validation.ok || !validation.backup) {
          setStatus({
            kind: 'err',
            text: `Бэкап не принят: ${validation.errors.join('; ') || 'неизвестный формат'}`,
          });
          return;
        }
        const plan = await buildPlanFor(validation, strategy);
        if (!plan.valid) {
          setStatus({ kind: 'err', text: `Бэкап не принят: ${plan.errors.join('; ') || 'ошибка проверки'}` });
          return;
        }
        setPending({
          fileName: file.name,
          formatLabel: validation.kind === 'v1' ? 'Бэкап v1 (неполный)' : 'Бэкап v2',
          source: validation,
          plan,
          warnings: validation.warnings || [],
          incompleteNote: validation.incomplete
            ? `Бэкап v1 неполный — отсутствуют разделы: ${(validation.missing || []).join(', ') || '—'}`
            : null,
        });
        return;
      }

      // CSV тренировок (наш / Hevy / Strong / StrongLifts / FitNotes-подобный).
      const csv = parseWorkoutCsvImport(text, { existingWorkouts: currentWorkouts() });
      if (csv.workouts.length === 0) {
        setStatus({
          kind: 'err',
          text: `В CSV не найдено тренировок для импорта. Формат: ${csv.formatLabel}.${
            csv.errors.length ? ` ${csv.errors.slice(0, 3).join(' ')}` : ''
          }`,
        });
        return;
      }
      const backup = createDiaryBackupV2FromData({ workouts: csv.workouts });
      const plan = await buildPlanFor(backup, strategy);
      if (!plan.valid) {
        setStatus({ kind: 'err', text: `CSV не принят: ${plan.errors.join('; ') || 'ошибка проверки'}` });
        return;
      }
      setPending({
        fileName: file.name,
        formatLabel: `CSV · ${csv.formatLabel}`,
        source: backup,
        plan,
        csv,
        warnings: csv.warnings || [],
        incompleteNote: null,
      });
    } catch (e) {
      setStatus({ kind: 'err', text: `Не удалось прочитать файл: ${errText(e)}` });
    }
  };

  const onFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    void handleImportFile(file);
  };

  const changeStrategy = async (next: DiaryImportStrategy) => {
    setStrategy(next);
    if (!pending) return;
    try {
      const plan = await buildPlanFor(pending.source, next);
      setPending({ ...pending, plan });
    } catch (e) {
      setStatus({ kind: 'err', text: `Не удалось пересчитать импорт: ${errText(e)}` });
    }
  };

  const doImport = async () => {
    if (!pending) return;
    if (!pending.plan.valid) {
      setStatus({ kind: 'err', text: `Импорт не выполнен: ${pending.plan.errors.join('; ') || 'невалидный план'}` });
      return;
    }
    if (pending.plan.counts.added + pending.plan.counts.updated === 0) {
      setStatus({ kind: 'ok', text: 'Все данные уже есть — импортировать нечего.' });
      setPending(null);
      return;
    }
    setBusy('import');
    setStatus(null);
    try {
      const res = await applyDiaryImport(pending.plan, { diary: getDiaryLike() });
      if (!res.ok) {
        setStatus({
          kind: 'err',
          text: `Импорт не выполнен: ${res.error || 'ошибка'}${
            res.rolledBack
              ? ' · изменения откачены из снимка'
              : res.rollbackError
                ? ` · откат не удался: ${res.rollbackError}`
                : ''
          }`,
        });
      } else {
        setStatus({
          kind: 'ok',
          text: `Импортировано: добавлено ${res.applied.added}, обновлено ${res.applied.updated}${
            res.snapshotPersisted === false ? ' · снимок отката только в памяти' : ''
          }`,
        });
        setPending(null);
      }
      await refresh();
      hubRef.current?.onRefresh?.();
    } catch (e) {
      setStatus({ kind: 'err', text: `Импорт не выполнен: ${errText(e)}` });
    } finally {
      setBusy(null);
    }
  };

  const cancelImport = () => {
    setPending(null);
    setStatus(null);
  };

  const doRollback = async () => {
    setBusy('rollback');
    setStatus(null);
    try {
      const res = await rollbackDiaryImport({ diary: getDiaryLike() });
      if (res.ok) {
        setStatus({
          kind: 'ok',
          text: `Импорт откачен: тренировок восстановлено ${res.restoredWorkouts}, ключей ${res.restoredKeys}.`,
        });
        setPending(null);
      } else {
        setStatus({ kind: 'err', text: `Откат не выполнен: ${res.errors.join('; ')}` });
      }
      await refresh();
      hubRef.current?.onRefresh?.();
    } catch (e) {
      setStatus({ kind: 'err', text: `Откат не выполнен: ${errText(e)}` });
    } finally {
      setBusy(null);
    }
  };

  // ── Проверка данных ──────────────────────────────────────────────────────
  const runChecks = () => {
    const list = data?.workouts || hubRef.current?.historyWorkouts || [];
    const issues = runDataCheck(list as DiaryHubCtx['historyWorkouts']);
    setChecks(issues);
    setStatus(
      issues.length === 0
        ? { kind: 'ok', text: 'Проверка данных: проблем не найдено.' }
        : { kind: 'warn', text: `Проверка данных: найдено замечаний — ${issues.length}. Данные не изменялись.` },
    );
  };

  // ── Health Connect ───────────────────────────────────────────────────────
  const doHealthSync = async () => {
    setBusy('health');
    setStatus(null);
    try {
      const res = await syncNativeHealthTelemetry();
      setStatus({ kind: res.ok ? 'ok' : 'err', text: res.message });
      setHealth(getHealthBridgeAvailability());
    } catch (e) {
      setStatus({ kind: 'err', text: `Health: ${errText(e)}` });
    } finally {
      setBusy(null);
    }
  };

  const doHealthWeightExport = async () => {
    setBusy('health-weight');
    setStatus(null);
    try {
      let entries: Array<{ date: string; weight: number }> = [];
      try {
        entries = getWeightLog().map((e) => ({
          date: String(e.date || '').slice(0, 10),
          weight: Number(e.weight) || 0,
        }));
      } catch {
        entries = [];
      }
      const res = await exportWeightToHealth(entries);
      setStatus({ kind: res.ok ? 'ok' : 'err', text: res.message });
    } catch (e) {
      setStatus({ kind: 'err', text: `Health вес: ${errText(e)}` });
    } finally {
      setBusy(null);
    }
  };

  // ── Единицы ──────────────────────────────────────────────────────────────
  const applyUnits = (next: ProfileUnits) => {
    const target = normalizeProfileUnits(next);
    try {
      updateSection('system', { preferredUnits: target });
      const actual = getProfileUnits();
      setUnits(actual);
      if (actual !== target) {
        setStatus({ kind: 'err', text: 'Единицы профиля не сохранились — значение осталось прежним.' });
      } else {
        setStatus({
          kind: 'ok',
          text: `Единицы профиля: ${actual === 'imperial' ? 'фунты (lb)' : 'килограммы (кг)'}.`,
        });
      }
    } catch (e) {
      setStatus({ kind: 'err', text: `Не удалось сохранить единицы: ${errText(e)}` });
    }
  };

  const rollbackAvailable = !!rollbackInfo;
  const practicesCount = useMemo(() => {
    if (!counts) return 0;
    return (
      counts.warmupDiary + counts.cooldownDiary + counts.stretchSessions + counts.mindsetChecks + counts.mobilityChecks
    );
  }, [counts]);

  const statusColor = status?.kind === 'ok' ? '#22c55e' : status?.kind === 'warn' ? '#f59e0b' : '#fca5a5';
  const statusBg =
    status?.kind === 'ok'
      ? 'rgba(34,197,94,0.1)'
      : status?.kind === 'warn'
        ? 'rgba(245,158,11,0.1)'
        : 'rgba(239,68,68,0.1)';

  return (
    <div
      className="train-datacenter"
      data-testid="data-center"
      style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
    >
      {status && (
        <div
          role="status"
          data-testid="data-center-status"
          style={{
            fontSize: 11,
            padding: '8px 10px',
            borderRadius: 8,
            background: statusBg,
            border: `1px solid ${statusColor}`,
            color: statusColor,
            lineHeight: 1.4,
          }}
        >
          {status.text}
        </div>
      )}

      {/* Сводка хранилища */}
      <div style={style.card}>
        <div
          style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 6 }}
        >
          <div style={style.label}>📊 Центр данных</div>
          <button
            type="button"
            onClick={onRefreshClick}
            disabled={loading}
            style={{ ...BTN_GHOST, padding: '6px 12px', minHeight: 44 }}
          >
            🔄 Обновить
          </button>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          <div style={STAT_BOX}>
            <div style={{ fontSize: 16, fontWeight: 800, color: '#fff', fontVariantNumeric: 'tabular-nums' }}>
              {counts ? counts.workouts : '…'}
            </div>
            <div style={{ fontSize: 9, color: '#fff', opacity: 0.75 }}>
              {ruCount(counts?.workouts || 0, RU_TRAININGS)}
            </div>
          </div>
          <div style={STAT_BOX}>
            <div style={{ fontSize: 16, fontWeight: 800, color: '#fff', fontVariantNumeric: 'tabular-nums' }}>
              {counts ? counts.sets : '…'}
            </div>
            <div style={{ fontSize: 9, color: '#fff', opacity: 0.75 }}>{ruCount(counts?.sets || 0, RU_SETS)}</div>
          </div>
          <div style={STAT_BOX}>
            <div style={{ fontSize: 16, fontWeight: 800, color: '#fff', fontVariantNumeric: 'tabular-nums' }}>
              {counts ? counts.measurements : '…'}
            </div>
            <div style={{ fontSize: 9, color: '#fff', opacity: 0.75 }}>замеры</div>
          </div>
          <div style={STAT_BOX}>
            <div style={{ fontSize: 16, fontWeight: 800, color: '#fff', fontVariantNumeric: 'tabular-nums' }}>
              {counts ? counts.weightLog : '…'}
            </div>
            <div style={{ fontSize: 9, color: '#fff', opacity: 0.75 }}>вес</div>
          </div>
          <div style={STAT_BOX}>
            <div style={{ fontSize: 16, fontWeight: 800, color: '#fff', fontVariantNumeric: 'tabular-nums' }}>
              {counts ? practicesCount : '…'}
            </div>
            <div style={{ fontSize: 9, color: '#fff', opacity: 0.75 }}>практики</div>
          </div>
          <div style={STAT_BOX}>
            <div style={{ fontSize: 16, fontWeight: 800, color: '#fff', fontVariantNumeric: 'tabular-nums' }}>
              {counts ? counts.sleepDiary : '…'}
            </div>
            <div style={{ fontSize: 9, color: '#fff', opacity: 0.75 }}>сон</div>
          </div>
          <div style={STAT_BOX}>
            <div style={{ fontSize: 16, fontWeight: 800, color: '#fff', fontVariantNumeric: 'tabular-nums' }}>
              {counts ? counts.notes : '…'}
            </div>
            <div style={{ fontSize: 9, color: '#fff', opacity: 0.75 }}>заметки</div>
          </div>
          <div style={STAT_BOX}>
            <div style={{ fontSize: 16, fontWeight: 800, color: '#fff', fontVariantNumeric: 'tabular-nums' }}>
              {counts ? (counts.routineTemplates ?? 0) : '…'}
            </div>
            <div style={{ fontSize: 9, color: '#fff', opacity: 0.75 }}>рутины</div>
          </div>
        </div>
        {trimWarning && (
          <div style={{ marginTop: 8, fontSize: 10, color: '#f59e0b', lineHeight: 1.4 }}>
            ⚠ История тренировок обрезана до {trimWarning.kept} записей (лимит хранилища). Сделайте ZIP-бэкап.
          </div>
        )}
        <button
          type="button"
          data-testid="data-center-zip"
          onClick={() => void downloadZip()}
          disabled={busy === 'zip'}
          style={{ ...BTN_PRIMARY, width: '100%', marginTop: 10 }}
        >
          {busy === 'zip' ? 'Собираю ZIP…' : '📦 Скачать всё (ZIP)'}
        </button>
        <div style={{ fontSize: 10, color: '#fff', opacity: 0.75, marginTop: 4, lineHeight: 1.4 }}>
          manifest.json + backup.json (v2, контрольная сумма) + CSV (workouts, sets, weight, measurements, practices) +
          README.txt. На APK — Documents/Share, на веб — обычное скачивание; статус показывается честно.
        </div>
      </div>

      {/* CSV-пресеты */}
      <div style={style.card}>
        <div style={style.label}>📤 Экспорт CSV</div>
        <div style={{ fontSize: 10, color: '#fff', marginBottom: 6, lineHeight: 1.4 }}>
          Расширенный — полный формат дневника; Strong/Hevy-вид — формат для переноса (вес в кг), проверьте импорт в
          целевое приложение.
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => exportCsv('extended')}
            disabled={!data || data.workouts.length === 0 || busy === 'csv-extended'}
            style={{ ...BTN_GHOST, flex: '1 1 140px', opacity: data && data.workouts.length > 0 ? 1 : 0.55 }}
          >
            📤 CSV расширенный
          </button>
          <button
            type="button"
            onClick={() => exportCsv('strong')}
            disabled={!data || data.workouts.length === 0 || busy === 'csv-strong'}
            style={{ ...BTN_GHOST, flex: '1 1 140px', opacity: data && data.workouts.length > 0 ? 1 : 0.55 }}
          >
            📤 CSV Strong-вид
          </button>
          <button
            type="button"
            onClick={() => exportCsv('hevy')}
            disabled={!data || data.workouts.length === 0 || busy === 'csv-hevy'}
            style={{ ...BTN_GHOST, flex: '1 1 140px', opacity: data && data.workouts.length > 0 ? 1 : 0.55 }}
          >
            📤 CSV Hevy-вид
          </button>
        </div>
      </div>

      {/* Импорт файла */}
      <div style={style.card}>
        <div style={style.label}>📥 Импорт файла</div>
        <div style={{ fontSize: 10, color: '#fff', marginBottom: 6, lineHeight: 1.4 }}>
          Бэкап JSON (v2 или старый v1 — будет помечен как неполный) либо CSV тренировок (наш / Hevy / Strong /
          StrongLifts / FitNotes-подобный). Перед применением показывается предпросмотр; при ошибке выполняется откат.
        </div>
        <label
          style={{
            ...BTN_GHOST,
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
            cursor: 'pointer',
            width: '100%',
            boxSizing: 'border-box',
          }}
        >
          📎 Выбрать файл (JSON / CSV)
          <input
            type="file"
            accept=".json,.csv,.txt,application/json,text/csv"
            aria-label="Файл для импорта"
            onChange={onFileChange}
            style={{ display: 'none' }}
          />
        </label>

        {pending && (
          <div
            data-testid="import-preview"
            style={{
              marginTop: 8,
              padding: 10,
              borderRadius: 10,
              background: 'rgba(96,165,250,0.06)',
              border: '1px solid rgba(96,165,250,0.25)',
            }}
          >
            <div style={{ fontSize: 11, fontWeight: 700, color: '#fff' }}>
              {pending.fileName} · {pending.formatLabel}
            </div>
            {pending.incompleteNote && (
              <div style={{ fontSize: 10, color: '#f59e0b', marginTop: 4, lineHeight: 1.4 }}>
                ⚠ {pending.incompleteNote}
              </div>
            )}
            {pending.csv && (
              <div style={{ fontSize: 10, color: '#fff', marginTop: 4, lineHeight: 1.45 }}>
                Формат: {pending.csv.formatLabel} · тренировок: {pending.csv.imported.workouts} · подходов:{' '}
                {pending.csv.imported.sets} · пропущено строк: {pending.csv.skipped} · дублей: {pending.csv.duplicates}{' '}
                (строк {pending.csv.duplicateRows}, тренировок {pending.csv.duplicateWorkouts}) · RIR из RPE:{' '}
                {pending.csv.rirFromRpe} · без RIR: {pending.csv.rirMissing} · lb→кг: {pending.csv.convertedFromLbRows}
              </div>
            )}
            {pending.csv && pending.csv.unknownExercises.length > 0 && (
              <div style={{ fontSize: 10, color: '#fff', opacity: 0.85, marginTop: 4, lineHeight: 1.4 }}>
                Неизвестные упражнения (сохранены как имена): {pending.csv.unknownExercises.slice(0, 12).join(', ')}
                {pending.csv.unknownExercises.length > 12 ? '…' : ''}
              </div>
            )}
            <div style={{ fontSize: 11, color: '#fff', marginTop: 6, fontWeight: 700 }} data-testid="import-counts">
              Добавить: {pending.plan.counts.added} · Обновить: {pending.plan.counts.updated} · Пропустить:{' '}
              {pending.plan.counts.skipped} · Конфликтов: {pending.plan.counts.conflicts}
            </div>
            {pending.plan.counts.added + pending.plan.counts.updated === 0 && (
              <div style={{ fontSize: 10, color: '#22c55e', marginTop: 4 }}>
                {pending.plan.counts.conflicts > 0
                  ? 'Новых записей нет: конфликты пропускаются (выберите «Перезаписать существующее», чтобы обновить их).'
                  : 'Нечего импортировать — все данные уже есть.'}
              </div>
            )}
            {pending.warnings.length > 0 && (
              <div style={{ marginTop: 6 }}>
                {pending.warnings.slice(0, 8).map((w, i) => (
                  <div key={i} style={{ fontSize: 10, color: '#fcd34d', lineHeight: 1.35 }}>
                    • {w}
                  </div>
                ))}
              </div>
            )}
            {pending.csv && pending.csv.errors.length > 0 && (
              <div style={{ marginTop: 6 }}>
                {pending.csv.errors.slice(0, 5).map((er, i) => (
                  <div key={i} style={{ fontSize: 10, color: '#fca5a5', lineHeight: 1.35 }}>
                    • {er}
                  </div>
                ))}
              </div>
            )}

            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
              <button
                type="button"
                onClick={() => void changeStrategy('missing')}
                aria-pressed={strategy === 'missing'}
                data-active={strategy === 'missing' ? 'true' : 'false'}
                disabled={busy === 'import'}
                style={{
                  ...CHIP,
                  border: strategy === 'missing' ? '1px solid var(--accent)' : '1px solid rgba(255,255,255,0.1)',
                  color: strategy === 'missing' ? 'var(--accent)' : '#fff',
                }}
              >
                Только отсутствующее
              </button>
              <button
                type="button"
                onClick={() => void changeStrategy('overwrite')}
                aria-pressed={strategy === 'overwrite'}
                data-active={strategy === 'overwrite' ? 'true' : 'false'}
                disabled={busy === 'import'}
                style={{
                  ...CHIP,
                  border: strategy === 'overwrite' ? '1px solid var(--accent)' : '1px solid rgba(255,255,255,0.1)',
                  color: strategy === 'overwrite' ? 'var(--accent)' : '#fff',
                }}
              >
                Перезаписать существующее
              </button>
            </div>

            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
              <button
                type="button"
                onClick={() => void doImport()}
                disabled={
                  busy === 'import' ||
                  !pending.plan.valid ||
                  pending.plan.counts.added + pending.plan.counts.updated === 0
                }
                style={{
                  ...BTN_PRIMARY,
                  flex: '1 1 140px',
                  opacity:
                    busy === 'import' ||
                    !pending.plan.valid ||
                    pending.plan.counts.added + pending.plan.counts.updated === 0
                      ? 0.55
                      : 1,
                }}
              >
                {busy === 'import' ? 'Импортирую…' : '✅ Импортировать'}
              </button>
              <button
                type="button"
                onClick={cancelImport}
                disabled={busy === 'import'}
                style={{ ...BTN_GHOST, flex: '1 1 100px' }}
              >
                Отмена
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Откат последнего импорта */}
      {rollbackAvailable && rollbackInfo ? (
        <div style={style.card}>
          <div style={style.label}>↩ Откат импорта</div>
          <div style={{ fontSize: 10, color: '#fff', marginBottom: 6, lineHeight: 1.4 }}>
            Авто-снимок перед последним импортом: {new Date(rollbackInfo.createdAt).toLocaleString('ru-RU')} ·
            тренировок в снимке: {rollbackInfo.workouts}
            {rollbackInfo.persisted ? '' : ' · снимок только в памяти (не переживёт перезагрузку)'}.
          </div>
          <button
            type="button"
            onClick={() => void doRollback()}
            disabled={busy === 'rollback'}
            style={{ ...BTN_GHOST, width: '100%' }}
          >
            {busy === 'rollback' ? 'Откатываю…' : '↩ Откатить последний импорт'}
          </button>
        </div>
      ) : (
        <div style={style.card}>
          <div style={style.label}>↩ Откат импорта</div>
          <div style={{ fontSize: 10, color: '#fff', opacity: 0.75 }}>
            Снимок для отката появится после первого импорта (создаётся автоматически перед записью).
          </div>
        </div>
      )}

      {/* Проверка данных */}
      <div style={style.card}>
        <div style={style.label}>🩺 Проверка данных</div>
        <div style={{ fontSize: 10, color: '#fff', marginBottom: 6, lineHeight: 1.4 }}>
          Дубли тренировок, тренировки с 0 подходов, даты в будущем, отсутствие длительности. Только список — данные не
          исправляются молча.
        </div>
        <button type="button" onClick={runChecks} style={{ ...BTN_GHOST, width: '100%' }}>
          🔍 Проверить данные
        </button>
        {checks && (
          <div data-testid="data-check-list" style={{ marginTop: 8 }}>
            {checks.length === 0 ? (
              <div style={{ fontSize: 11, color: '#22c55e' }}>Проблем не найдено.</div>
            ) : (
              checks.slice(0, 50).map((it, i) => (
                <div
                  key={`${it.code}-${i}`}
                  style={{
                    fontSize: 10,
                    padding: '5px 8px',
                    borderRadius: 6,
                    background: 'rgba(245,158,11,0.07)',
                    border: '1px solid rgba(245,158,11,0.2)',
                    marginBottom: 4,
                    color: '#fcd34d',
                    lineHeight: 1.4,
                  }}
                >
                  <b>{it.title}:</b> {it.detail}
                </div>
              ))
            )}
            {checks.length > 50 && (
              <div style={{ fontSize: 10, color: '#fff', opacity: 0.75 }}>Показаны первые 50 из {checks.length}.</div>
            )}
          </div>
        )}
      </div>

      {/* Health Connect */}
      <div style={style.card}>
        <div style={style.label}>❤️ Health Connect</div>
        <div style={{ fontSize: 11, color: '#fff', lineHeight: 1.45 }}>
          {health.available
            ? `Плагин доступен: ${health.pluginName || 'Health'} · платформа: ${health.platform}`
            : `Плагин не подключён · платформа: ${health.platform}`}
        </div>
        {health.reason && (
          <div style={{ fontSize: 10, color: '#fff', opacity: 0.8, marginTop: 4, lineHeight: 1.4 }}>
            {health.reason}
          </div>
        )}
        <div style={{ fontSize: 10, color: '#fff', opacity: 0.85, marginTop: 6, lineHeight: 1.45 }}>
          Запись тренировок в Health Connect не подтверждена (плагин отдаёт только чтение workouts) — не имитируется.
          Чтение HRV/RHR/сон/шаги и выгрузка замеров веса доступны по кнопкам ниже; ручной экспорт/импорт CSV остаётся.
        </div>
        <div
          data-health="huawei-connect"
          style={{
            marginTop: 8,
            padding: '7px 9px',
            borderRadius: 8,
            background: 'rgba(56,189,248,0.07)',
            border: '1px solid rgba(56,189,248,0.2)',
            fontSize: 10,
            color: '#fff',
            lineHeight: 1.45,
          }}
        >
          <div>
            Huawei Watch / Huawei Health: включите передачу данных в Health Connect (Huawei Health → Health Connect →
            разрешить HRV, пульс покоя, сон, шаги), затем нажмите «<b>Синхронизировать</b> HRV/сон/шаги». Если ваша
            версия Huawei Health не поддерживает Health Connect — импортируйте экспорт Huawei Health (CSV/JSON с
            колонками date,hrv,rhr,sleep,steps) в блоке синхронизации BB-планировщика (Шаг 1) с источником «Huawei
            Health».
          </div>
          <div style={{ marginTop: 4, opacity: 0.8 }}>
            Прямое облако Huawei Health Kit не используется (нужен OAuth Huawei ID и ключи приложения); данные остаются
            локальными.
          </div>
        </div>
        {health.available && (
          <>
            <button
              type="button"
              onClick={() => void doHealthSync()}
              disabled={busy === 'health'}
              style={{ ...BTN_GHOST, width: '100%', marginTop: 8 }}
            >
              {busy === 'health' ? 'Синхронизирую…' : '🔄 Синхронизировать HRV/сон/шаги'}
            </button>
            <button
              type="button"
              onClick={() => void doHealthWeightExport()}
              disabled={busy === 'health-weight'}
              style={{ ...BTN_GHOST, width: '100%', marginTop: 6 }}
            >
              {busy === 'health-weight' ? 'Выгружаю вес…' : '⚖ Выгрузить вес в Health'}
            </button>
          </>
        )}
      </div>

      {/* Единицы */}
      <div style={style.card}>
        <div style={style.label}>⚖️ Единицы измерения</div>
        <div style={{ fontSize: 10, color: '#fff', marginBottom: 6, lineHeight: 1.4 }}>
          Настройка профиля (settings.system.preferredUnits). Хранение и экспорт (ZIP/CSV) всегда в кг/см; пересчёт —
          только при отображении.
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => applyUnits('metric')}
            aria-pressed={units === 'metric'}
            data-active={units === 'metric' ? 'true' : 'false'}
            style={{
              ...CHIP,
              flex: '1 1 120px',
              border: units === 'metric' ? '1px solid var(--accent)' : '1px solid rgba(255,255,255,0.1)',
              color: units === 'metric' ? 'var(--accent)' : '#fff',
            }}
          >
            Килограммы (кг)
          </button>
          <button
            type="button"
            onClick={() => applyUnits('imperial')}
            aria-pressed={units === 'imperial'}
            data-active={units === 'imperial' ? 'true' : 'false'}
            style={{
              ...CHIP,
              flex: '1 1 120px',
              border: units === 'imperial' ? '1px solid var(--accent)' : '1px solid rgba(255,255,255,0.1)',
              color: units === 'imperial' ? 'var(--accent)' : '#fff',
            }}
          >
            Фунты (lb)
          </button>
        </div>
      </div>
    </div>
  );
};

export default DiaryDataCenter;
