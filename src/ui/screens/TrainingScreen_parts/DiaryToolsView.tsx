/** DiaryToolsView.tsx — режим «Инструменты» хаба дневника (вынесен из TrainingDiaryHub). */
import { localIsoDate } from '../../../core/local-date';
import React from 'react';
import { EXERCISE_CATALOG } from '../../../core/exercise-catalog';
import { loadMeasurements } from '../../../engines/log-analytics-progression.engine';
import { getWeightLog, saveWeightLog } from '../../../engines/profile-store';
import { findDuplicateWorkouts } from '../../../engines/workout-logger.engine';
import {
  printHtmlApk,
  saveCsvApk,
  saveTextFileApk,
  shareOutcomeLabel,
  type ApkShareOutcome,
} from '../../../core/apk-share';
import { CsvImportTab } from './CsvImportTab';
import { WorkoutComparisonCard } from './diary-cards';
import { diaryStyles as style } from './diary-tokens';
import { useDiaryHub, type DiaryHubCtx } from './diary-hub-context';
import { csvCell } from './diary-shared';
import { exportMindsetCheckinsCSV, loadCheckins } from '../../../engines/mindset-protocol.engine';
import { exportMobilityCheckinsCSV, loadMobilityCheckins } from '../../../engines/mobility-protocol.engine';
import {
  exportWarmupCheckinsCSV,
  loadWarmupLog,
  warmupAdherence,
  warmupQualityTrend,
} from '../../../engines/warmup.engine';
import {
  exportCooldownCheckinsCSV,
  loadCooldownLog,
  cooldownAdherence,
  cooldownQualityTrend,
} from '../../../engines/cooldown.engine';
import { loadStretchLog, stretchStats } from '../../../engines/stretch-session.engine';
import {
  applyDiaryImport,
  buildDiaryBackupV2,
  planDiaryImport,
  validateDiaryBackupV2,
} from '../../../engines/diary-backup-v2';
import { parseSpeedianceExport, type SpeedianceImportResult } from '../../../engines/speediance-import.engine';
import {
  getCardioLogArchived,
  importCardioEntriesChecked,
  loadCardioLog,
} from '../../../engines/lms/cardio-diary.engine';
import {
  ruCount,
  RU_DUPLICATES,
  RU_ENTRIES,
  RU_MEASUREMENTS,
  RU_SESSIONS,
  RU_SETS,
  RU_TRAININGS,
} from '../../../engines/ru-plural';
import { getProfileUnits } from '../../../core/profile-units';

function readTextFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Не удалось прочитать файл'));
    reader.readAsText(file);
  });
}

export const DiaryToolsView: React.FC<{ hub: DiaryHubCtx }> = ({ hub }) => {
  const {
    diary,
    historyWorkouts,
    macrocycle,
    trainingOutput,
    goal,
    level,
    daysPerWeek,
    splitType,
    periodizationType,
    mesoLength,
    trainingArchive,
    setTrainingArchive,
    trainingReportGenerated,
    setTrainingReportGenerated,
    measurements,
    setMeasurements,
    dupes,
    setDupes,
    dupesBusy,
    setDupesBusy,
    onRefresh,
  } = hub;
  const profileUnits = getProfileUnits();
  const [status, setStatus] = React.useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const speedianceInputRef = React.useRef<HTMLInputElement | null>(null);
  const [speedianceBusy, setSpeedianceBusy] = React.useState(false);
  const [speediancePending, setSpeediancePending] = React.useState<{
    fileName: string;
    result: SpeedianceImportResult;
  } | null>(null);
  const handleSpeedianceFile = async (file: File) => {
    setSpeedianceBusy(true);
    setSpeediancePending(null);
    try {
      const text = await readTextFile(file);
      let existingCardio: ReturnType<typeof loadCardioLog> = [];
      try {
        existingCardio = [...loadCardioLog(), ...getCardioLogArchived()];
      } catch {
        existingCardio = [];
      }
      const result = parseSpeedianceExport(text, {
        existingWorkouts: historyWorkouts,
        existingCardio,
      });
      const total = result.workouts.length + result.cardio.length;
      if (total === 0) {
        const detail =
          result.errors.slice(0, 3).join('; ') ||
          result.warnings.slice(0, 2).join('; ') ||
          'в файле нет тренировок или кардио';
        setStatus({ kind: 'err', text: `Speediance: ничего не импортировано — ${detail}` });
        return;
      }
      setSpeediancePending({ fileName: file.name, result });
      setStatus({
        kind: 'ok',
        text: `Speediance: предпросмотр ${file.name} — тренировок ${result.workouts.length}, кардио ${result.cardio.length}, несопоставленных упражнений ${result.unmatched.length}. Подтвердите импорт.`,
      });
    } catch (e: any) {
      setStatus({ kind: 'err', text: `Speediance: ошибка чтения файла — ${e?.message || e}` });
    } finally {
      setSpeedianceBusy(false);
    }
  };
  const handleSpeedianceConfirm = async () => {
    if (!speediancePending || speedianceBusy) return;
    const result = speediancePending.result;
    setSpeedianceBusy(true);
    const errors: string[] = [];
    let savedWorkouts = 0;
    let savedCardio = 0;
    try {
      if (result.workouts.length > 0) {
        if (typeof diary?.saveWorkoutLog !== 'function') {
          errors.push('сохранение тренировок недоступно (diary.saveWorkoutLog не найден)');
        } else {
          for (const workout of result.workouts) {
            try {
              await diary.saveWorkoutLog(workout);
              savedWorkouts++;
            } catch (e: any) {
              errors.push(`тренировка ${workout.id}: ${e?.message || e}`);
            }
          }
        }
      }
      if (result.cardio.length > 0) {
        try {
          const saved = importCardioEntriesChecked(result.cardio);
          if (!saved) {
            errors.push('кардио не сохранено: локальное хранилище переполнено (журнал не изменён)');
          } else {
            const after = new Set<string>();
            for (const e of loadCardioLog()) after.add(e.id);
            for (const e of getCardioLogArchived()) after.add(e.id);
            savedCardio = result.cardio.filter((c) => after.has(c.id)).length;
            if (savedCardio < result.cardio.length) {
              errors.push(`кардио сохранено ${savedCardio} из ${result.cardio.length}`);
            }
          }
        } catch (e: any) {
          errors.push(`кардио: ${e?.message || e}`);
        }
      }
    } finally {
      setSpeedianceBusy(false);
    }
    const summary = `Speediance: добавлено ${ruCount(savedWorkouts, RU_TRAININGS)}, ${savedCardio} кардио, unmatched ${result.unmatched.length}`;
    if (errors.length > 0) {
      setStatus({ kind: 'err', text: `${summary} · ${errors.slice(0, 5).join('; ')}` });
    } else {
      setStatus({ kind: 'ok', text: summary });
    }
    setSpeediancePending(null);
    onRefresh();
  };
  const runExport = async (label: string, fn: () => Promise<ApkShareOutcome>) => {
    try {
      const outcome = await fn();
      setStatus({ kind: outcome === 'failed' ? 'err' : 'ok', text: `${label}: ${shareOutcomeLabel(outcome)}` });
    } catch (e: any) {
      setStatus({ kind: 'err', text: `${label}: не удалось — ${e?.message || e}` });
    }
  };
  // Мемоизация чтений localStorage — не дёргаем парсер на каждый ререндер
  const mindsetCount = React.useMemo(() => {
    try {
      return loadCheckins().length;
    } catch {
      return 0;
    }
  }, [historyWorkouts.length]);
  const mobilityCount = React.useMemo(() => {
    try {
      return loadMobilityCheckins().length;
    } catch {
      return 0;
    }
  }, [historyWorkouts.length]);
  const warmupCount = React.useMemo(() => {
    try {
      return loadWarmupLog().length;
    } catch {
      return 0;
    }
  }, [historyWorkouts.length]);
  const cooldownCount = React.useMemo(() => {
    try {
      return loadCooldownLog().length;
    } catch {
      return 0;
    }
  }, [historyWorkouts.length]);
  const templatesMemo = React.useMemo(() => {
    if (historyWorkouts.length === 0) return [];
    const recent = historyWorkouts.slice(-5).reverse();
    const templateMap = new Map<string, { exercises: string[]; sets: number; date: string }>();
    recent.forEach((w: any) => {
      const exNames = (w.exercises || []).map((e: any) => e.exerciseName || e.exerciseId).join(' + ');
      const totalSets = (w.exercises || []).reduce((s: number, e: any) => s + (e.sets?.length || 0), 0);
      if (exNames && !templateMap.has(exNames))
        templateMap.set(exNames, {
          exercises: exNames.split(' + '),
          sets: totalSets,
          date: (w.date || '').slice(0, 10),
        });
    });
    return [...templateMap.entries()].slice(0, 4) as [string, { exercises: string[]; sets: number; date: string }][];
  }, [historyWorkouts]);
  return (
    <div className="train-diarytools" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <CsvImportTab onDone={onRefresh} />
      {status && (
        <div
          role="status"
          data-testid="diary-tools-status"
          style={{
            fontSize: 11,
            padding: '6px 10px',
            borderRadius: 8,
            background: status.kind === 'ok' ? 'rgba(34,197,94,0.1)' : 'rgba(239,68,68,0.1)',
            border: `1px solid ${status.kind === 'ok' ? 'rgba(34,197,94,0.3)' : 'rgba(239,68,68,0.35)'}`,
            color: status.kind === 'ok' ? '#22c55e' : '#fca5a5',
          }}
        >
          {status.text}
        </div>
      )}
      {/* CSV Export */}
      <div style={style.card}>
        <div style={style.label}>📥 Экспорт CSV</div>
        <div style={{ fontSize: 10, color: '#fff', marginBottom: 6 }}>
          Экспорт всех тренировок в CSV (совместим с импортом). Все веса — в кг (колонка weight_kg).
        </div>
        {historyWorkouts.length === 0 ? (
          <div style={{ fontSize: 10, color: '#fff', padding: 8 }}>Нет данных для экспорта</div>
        ) : (
          <button
            onClick={() => {
              const rows: string[] = ['date,exercise,set,weight_kg,reps,rpe,rir,notes'];
              historyWorkouts.forEach((w: any) => {
                (w.exercises || []).forEach((ex: any) => {
                  (ex.sets || []).forEach((s: any, i: number) => {
                    const weight = s.weight ?? '';
                    const reps = s.reps ?? '';
                    const rpe = s.rpe ?? '';
                    const rir = s.rirMissing ? '' : (s.rir ?? '');
                    const notes = s.notes ?? '';
                    const safeWeight = typeof weight === 'string' ? `"${csvCell(weight).replace(/"/g, '""')}"` : weight;
                    rows.push(
                      `${(w.date || '').slice(0, 10)},"${csvCell(ex.exerciseName || '').replace(/"/g, '""')}",${i + 1},${safeWeight},${reps},${rpe},${rir},"${csvCell(notes).replace(/"/g, '""')}"`,
                    );
                  });
                });
              });
              const csv = rows.join('\n');
              const file = `diary_export_${localIsoDate()}.csv`;
              void runExport('CSV тренировок', () => saveCsvApk(file, csv));
            }}
            style={{
              width: '100%',
              padding: '8px 16px',
              borderRadius: 8,
              fontSize: 12,
              fontWeight: 600,
              background: 'var(--accent)',
              color: '#000',
              border: 'none',
              cursor: 'pointer',
            }}
          >
            📥 Скачать CSV ({ruCount(historyWorkouts.length, RU_TRAININGS)})
          </button>
        )}
      </div>
      {/* Mindset check-ins CSV export */}
      <div style={style.card}>
        <div style={style.label}>🧠 Психо-чек-ины CSV</div>
        <div style={{ fontSize: 10, color: '#fff', marginBottom: 6 }}>
          Экспорт чек-инов уверенности/активации/фокуса из вкладки «Психология» ({ruCount(mindsetCount, RU_ENTRIES)})
        </div>
        <button
          onClick={() => {
            const csv = exportMindsetCheckinsCSV();
            const file = `mindset_checks_${localIsoDate()}.csv`;
            void runExport('Психо-чек-ины', () => saveCsvApk(file, csv));
          }}
          style={{
            width: '100%',
            padding: '8px 16px',
            borderRadius: 8,
            fontSize: 12,
            fontWeight: 600,
            background: 'rgba(167,139,250,0.15)',
            color: '#a78bfa',
            border: '1px solid rgba(167,139,250,0.3)',
            cursor: 'pointer',
          }}
        >
          🧠 Скачать психо-чек-ины CSV
        </button>
      </div>
      {/* Mobility check-ins CSV export */}
      <div style={style.card}>
        <div style={style.label}>🧘 Мобильность CSV</div>
        <div style={{ fontSize: 10, color: '#fff', marginBottom: 6 }}>
          Экспорт чек-инов мобильности (выполнено + ROM) из вкладки «Мобильность» ({ruCount(mobilityCount, RU_ENTRIES)})
        </div>
        <button
          onClick={() => {
            const csv = exportMobilityCheckinsCSV();
            const file = `mobility_checks_${localIsoDate()}.csv`;
            void runExport('Мобильность', () => saveCsvApk(file, csv));
          }}
          style={{
            width: '100%',
            padding: '8px 16px',
            borderRadius: 8,
            fontSize: 12,
            fontWeight: 600,
            background: 'rgba(96,165,250,0.15)',
            color: '#60a5fa',
            border: '1px solid rgba(96,165,250,0.3)',
            cursor: 'pointer',
          }}
        >
          🧘 Скачать чек-ины мобильности CSV
        </button>
      </div>
      {/* Warmup diary CSV export */}
      <div style={style.card}>
        <div style={style.label}>🔥 Разминка CSV</div>
        <div style={{ fontSize: 10, color: '#fff', marginBottom: 6 }}>
          Экспорт дневника разминки (выполнена/качество/причина пропуска) — {ruCount(warmupCount, RU_ENTRIES)}
        </div>
        <button
          onClick={() => {
            const csv = exportWarmupCheckinsCSV();
            const file = `warmup_checks_${localIsoDate()}.csv`;
            void runExport('Разминка', () => saveCsvApk(file, csv));
          }}
          style={{
            width: '100%',
            padding: '8px 16px',
            borderRadius: 8,
            fontSize: 12,
            fontWeight: 600,
            background: 'rgba(249,115,22,0.12)',
            color: '#f97316',
            border: '1px solid rgba(249,115,22,0.3)',
            cursor: 'pointer',
          }}
        >
          🔥 Скачать дневник разминки CSV
        </button>
      </div>
      {/* Cooldown diary CSV export */}
      <div style={style.card}>
        <div style={style.label}>❄️ Заминка CSV</div>
        <div style={{ fontSize: 10, color: '#fff', marginBottom: 6 }}>
          Экспорт дневника заминки (выполнена/качество/причина пропуска) — {ruCount(cooldownCount, RU_ENTRIES)}
        </div>
        <button
          onClick={() => {
            const csv = exportCooldownCheckinsCSV();
            const file = `cooldown_checks_${localIsoDate()}.csv`;
            void runExport('Заминка', () => saveCsvApk(file, csv));
          }}
          style={{
            width: '100%',
            padding: '8px 16px',
            borderRadius: 8,
            fontSize: 12,
            fontWeight: 600,
            background: 'rgba(56,189,248,0.12)',
            color: '#38bdf8',
            border: '1px solid rgba(56,189,248,0.3)',
            cursor: 'pointer',
          }}
        >
          ❄️ Скачать дневник заминки CSV
        </button>
      </div>
      {/* Workout templates from history — мемоизировано (не пересобираем на каждый ввод) */}
      {templatesMemo.length > 0 && (
        <div className="tl-templates" style={style.card}>
          <div style={style.label}>📋 Шаблоны из дневника</div>
          <div style={{ fontSize: 10, color: '#fff', marginBottom: 6 }}>Повторить тренировку из прошлого</div>
          {templatesMemo.map(([key, t], i) => (
            <div
              key={i}
              style={{
                padding: '6px 8px',
                borderRadius: 6,
                background: 'rgba(255,255,255,0.03)',
                marginBottom: 4,
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <div>
                <div style={{ fontSize: 10, fontWeight: 600, color: '#fff' }}>
                  {t.exercises.slice(0, 3).join(', ')}
                  {t.exercises.length > 3 ? ` +${t.exercises.length - 3}` : ''}
                </div>
                <div style={{ fontSize: 9, color: '#fff' }}>
                  {ruCount(t.sets, RU_SETS)} · {t.date}
                </div>
              </div>
              <button
                onClick={() => {
                  const recent = historyWorkouts.slice(-5).reverse();
                  const wo = recent.find((w: any) => {
                    const names = (w.exercises || []).map((e: any) => e.exerciseName || e.exerciseId).join(' + ');
                    return names === key;
                  });
                  if (!wo) return;
                  try {
                    // Одноразовый payload: полная форма записи забирает его при
                    // монтировании (переход из «Инструментов» в запись).
                    localStorage.setItem('he_diary_template', JSON.stringify(wo));
                  } catch {
                    setStatus({ kind: 'err', text: 'Шаблон не сохранён: локальное хранилище недоступно' });
                    return;
                  }
                  hub.setRecordSub?.('full');
                  hub.setMode?.('record');
                }}
                style={{
                  padding: '3px 8px',
                  borderRadius: 5,
                  fontSize: 9,
                  background: 'rgba(0,230,138,0.15)',
                  color: 'var(--accent)',
                  border: 'none',
                  cursor: 'pointer',
                }}
              >
                📋 Использовать
              </button>
            </div>
          ))}
        </div>
      )}
      <div className="tl-reports" style={style.card}>
        <div style={{ fontSize: 11, fontWeight: 600, marginBottom: 6 }}>📄 Отчёты</div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button
            onClick={() => {
              const planWeeks =
                macrocycle?.totalWeeks ??
                (trainingOutput?.plan?.length && daysPerWeek > 0
                  ? Math.ceil(trainingOutput.plan.length / daysPerWeek)
                  : 0);
              const report = {
                id: 'report_' + Date.now(),
                date: new Date().toISOString(),
                exerciseCatalogCount: EXERCISE_CATALOG.length,
                planWeeks,
                exercisesPerWeek: daysPerWeek,
                totalVolume: trainingOutput?.weeklyVolume ?? 0,
                avgIntensity: trainingOutput?.estimatedProgress
                  ? Math.round(50 + trainingOutput.estimatedProgress * 5)
                  : 0,
                goal,
                level,
                daysPerWeek,
                splitType,
                periodizationType,
                mesoLength,
              };
              const updated = [report, ...trainingArchive].slice(0, 20);
              setTrainingArchive(updated);
              try {
                localStorage.setItem('he_training_reports', JSON.stringify(updated));
              } catch {}
              try {
                localStorage.setItem('he_training_report_current', JSON.stringify(report));
              } catch {}
              setTrainingReportGenerated(true);
            }}
            style={{
              flex: 1,
              padding: '8px 16px',
              borderRadius: 8,
              fontSize: 12,
              fontWeight: 600,
              background: 'var(--accent)',
              color: '#000',
              border: 'none',
              cursor: 'pointer',
            }}
          >
            Сгенерировать отчёт
          </button>
          <button
            onClick={() => {
              // Печатный отчёт за последние 30 дней: HTML через printHtmlApk (APK: файл+Share, web: печать), fallback — текст.
              const esc = (s: string) =>
                String(s ?? '')
                  .replace(/&/g, '&amp;')
                  .replace(/</g, '&lt;')
                  .replace(/>/g, '&gt;')
                  .replace(/"/g, '&quot;');
              const cutoff = new Date();
              cutoff.setDate(cutoff.getDate() - 30);
              const month = historyWorkouts
                .filter((w) => new Date(w.date) >= cutoff)
                .sort((a, b) => a.date.localeCompare(b.date));
              const vol = month.reduce((s, w) => s + w.exercises.reduce((sum, e) => sum + e.totalVolume, 0), 0);
              const sets = month.reduce(
                (s, w) => s + w.exercises.reduce((sum, e) => sum + (e.sets?.length || 0), 0),
                0,
              );
              const prs = month.flatMap((w) =>
                (w.exercises || []).flatMap((e) =>
                  (e.sets || []).filter((x: any) => x.isPR).map(() => ({ ex: e.exerciseName, w: w.date })),
                ),
              );
              // Психо-чек-ины и мобильность за 30 дней
              const cutoffStr = localIsoDate(cutoff);
              const mind30 = loadCheckins().filter((c) => c.date >= cutoffStr);
              const mob30 = loadMobilityCheckins().filter((c) => c.date >= cutoffStr);
              const warm30 = loadWarmupLog().filter((e) => e.date >= cutoffStr);
              const cool30 = loadCooldownLog().filter((e) => e.date >= cutoffStr);
              const confAvg =
                mind30.length > 0 ? (mind30.reduce((s, c) => s + c.confidence, 0) / mind30.length).toFixed(1) : null;
              const mobDone30 = mob30.filter((c) => c.done).length;
              const warmDone30 = warm30.filter((e) => e.done).length;
              const warmQ = warmupQualityTrend(30);
              const coolDone30 = cool30.filter((e) => e.done).length;
              const coolQ = cooldownQualityTrend(30);
              const stretch30 = loadStretchLog().filter((e) => e.date >= cutoffStr && e.done);
              const stretchMin30 = stretch30.reduce((s, e) => s + e.durationMin, 0);
              const romAvg = (() => {
                const scored = mob30.filter((c) => c.romScore !== null);
                return scored.length > 0
                  ? (scored.reduce((s, c) => s + (c.romScore || 0), 0) / scored.length).toFixed(1)
                  : null;
              })();
              const rows = month
                .map(
                  (w) => `
                <tr>
                  <td>${esc(w.date)}</td><td>${esc(w.split || 'Тренировка')}</td>
                  <td>${w.exercises.length}</td><td>${w.exercises.reduce((s, e) => s + (e.sets?.length || 0), 0)}</td>
                  <td>${Math.round(w.exercises.reduce((s, e) => s + e.totalVolume, 0)).toLocaleString()}</td>
                  <td>${esc(w.notes || '')}</td>
                </tr>`,
                )
                .join('');
              const html = `<!doctype html><html><head><meta charset="utf-8"><title>Дневник — отчёт за 30 дней</title>
                <style>body{font-family:system-ui;padding:24px;color:#111}table{width:100%;border-collapse:collapse;font-size:12px}
                th,td{border:1px solid #ddd;padding:4px 6px;text-align:left}th{background:#f5f5f5}h1{font-size:18px}h2{font-size:14px;margin-top:20px}
                .stats{display:flex;gap:24px;font-size:13px;margin:8px 0}</style></head><body>
                <h1>📊 Тренировочный дневник — 30 дней</h1>
                <div class="stats"><span>Тренировок: <b>${month.length}</b></span><span>Подходов: <b>${sets}</b></span><span>Тоннаж: <b>${(vol / 1000).toFixed(1)} т</b></span></div>
                <p>Единицы: все веса и объёмы — в кг; тоннаж — в тоннах (1 т = 1000 кг).</p>
                ${
                  mind30.length > 0 ||
                  mob30.length > 0 ||
                  warm30.length > 0 ||
                  cool30.length > 0 ||
                  stretch30.length > 0
                    ? `
                  <h2>🧠 Психология, мобильность, разминка и заминка</h2>
                  <div class="stats">
                    ${mind30.length > 0 ? `<span>Психо-чек-инов: <b>${mind30.length}</b></span><span>Ср. уверенность: <b>${confAvg}/5</b></span>` : ''}
                    ${mob30.length > 0 ? `<span>Мобильность: <b>${mobDone30}/${mob30.length}</b> дней</span><span>Ср. ROM: <b>${romAvg !== null ? romAvg + '/5' : '—'}</b></span>` : ''}
                    ${warm30.length > 0 ? `<span>Разминка: <b>${warmDone30}/${warm30.length}</b> дней</span><span>Ср. качество: <b>${warmQ.count > 0 ? warmQ.avg.toFixed(1) + '/5' : '—'}</b></span>` : ''}
                    ${cool30.length > 0 ? `<span>Заминка: <b>${coolDone30}/${cool30.length}</b> дней</span><span>Ср. качество: <b>${coolQ.count > 0 ? coolQ.avg.toFixed(1) + '/5' : '—'}</b></span>` : ''}
                    ${stretch30.length > 0 ? `<span>Растяжка: <b>${stretchMin30} мин</b> (${ruCount(stretch30.length, RU_SESSIONS)})</span>` : ''}
                  </div>`
                    : ''
                }
                ${
                  prs.length > 0
                    ? `<h2>🏆 PR за период</h2><ul>${prs
                        .slice(0, 10)
                        .map((p) => `<li>${esc(p.ex)} — ${esc(p.w)}</li>`)
                        .join('')}</ul>`
                    : ''
                }
                <h2>📋 Сессии</h2>
                <table><thead><tr><th>Дата</th><th>Сплит</th><th>Упр.</th><th>Сеты</th><th>Объём (кг)</th><th>Заметки</th></tr></thead><tbody>${rows}</tbody></table>
                </body></html>`;
              const fallbackText = [
                `Дневник — отчёт за 30 дней (${localIsoDate()})`,
                `Тренировок: ${month.length} · Подходов: ${sets} · Тоннаж: ${(vol / 1000).toFixed(1)} т`,
                'Единицы: все веса и объёмы — в кг.',
                ...month.map(
                  (w) =>
                    `${w.date} · ${w.split || 'Тренировка'} · ${w.exercises.length} упр. · ${Math.round(w.exercises.reduce((s, e) => s + e.totalVolume, 0))} кг`,
                ),
              ].join('\n');
              const file = `diary_report_30d_${localIsoDate()}.html`;
              void runExport('Отчёт за 30 дней', () => printHtmlApk(html, file, fallbackText));
            }}
            style={{
              flex: 1,
              padding: '8px 16px',
              borderRadius: 8,
              fontSize: 12,
              fontWeight: 600,
              background: 'rgba(96,165,250,0.15)',
              color: '#60a5fa',
              border: '1px solid rgba(96,165,250,0.3)',
              cursor: 'pointer',
            }}
          >
            🖨 Отчёт месяца
          </button>
        </div>
        {trainingReportGenerated && (
          <p style={{ margin: '6px 0 0', fontSize: 11, color: '#22c55e' }}>✓ Отчёт сохранён</p>
        )}
        {trainingArchive.length > 0 && (
          <div style={{ marginTop: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
              <span style={{ fontSize: 10, color: '#fff' }}>Архив ({trainingArchive.length})</span>
              <button
                onClick={() => {
                  setTrainingArchive([]);
                  localStorage.removeItem('he_training_reports');
                  setTrainingReportGenerated(false);
                }}
                style={{
                  padding: '3px 8px',
                  borderRadius: 5,
                  fontSize: 9,
                  background: 'rgba(239,68,68,0.15)',
                  color: '#ef4444',
                  border: 'none',
                  cursor: 'pointer',
                }}
              >
                Очистить
              </button>
            </div>
            {[...trainingArchive].slice(0, 3).map((r: any) => (
              <div
                key={r.id}
                style={{
                  fontSize: 10,
                  padding: '3px 0',
                  borderBottom: '1px solid rgba(255,255,255,0.03)',
                  color: '#fff',
                }}
              >
                {new Date(r.date).toLocaleDateString('ru')} · {r.planWeeks} нед · {r.goal}
              </div>
            ))}
          </div>
        )}
      </div>
      {/* Workout Comparison — diary unique */}
      {historyWorkouts.length >= 2 && <WorkoutComparisonCard historyWorkouts={historyWorkouts} />}
      {/* Калькуляторы → линки в Интеллект/Объём (без дублей) */}
      <div style={style.card}>
        <div style={style.label}>🔢 Калькуляторы</div>
        <div
          style={{
            fontSize: 10,
            color: '#fff',
            marginBottom: 8,
            background: 'rgba(255,255,255,0.04)',
            border: '1px solid rgba(255,255,255,0.06)',
            borderRadius: 8,
            padding: '8px 10px',
            lineHeight: 1.45,
          }}
        >
          <b>Один источник:</b> 1RM (7 формул) → <b>🏋️ Анализ силы</b> · Блины 8 грифов + SVG →{' '}
          <b>📐 Объём-хаб → Блины</b> · Тоннаж/КПШ → <b>📐 Объём-хаб → Тоннаж</b> · Разминка-рампа `гриф×15 → 50%×10` →{' '}
          <b>📐 Объём-хаб</b> · Замена — полный каталог 591 → <b>🧬 Лаборатория упражнений</b>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          <span
            style={{
              fontSize: 10,
              padding: '6px 10px',
              borderRadius: 20,
              background: 'rgba(0,230,138,0.12)',
              border: '1px solid rgba(0,230,138,0.25)',
              color: 'var(--accent)',
            }}
          >
            🎯 1RM — без дублей
          </span>
          <span
            style={{
              fontSize: 10,
              padding: '6px 10px',
              borderRadius: 20,
              background: 'rgba(245,158,11,0.12)',
              border: '1px solid rgba(245,158,11,0.25)',
              color: '#f59e0b',
            }}
          >
            🥞 Блины — без дублей
          </span>
          <span
            style={{
              fontSize: 10,
              padding: '6px 10px',
              borderRadius: 20,
              background: 'rgba(59,130,246,0.12)',
              border: '1px solid rgba(59,130,246,0.25)',
              color: '#3b82f6',
            }}
          >
            ⚖️ Тоннаж — без дублей
          </span>
        </div>
      </div>
      {/* Хранилище: диагностика дублей + импорт/экспорт веса (Google Fit мост) */}
      <div className="tl-storage" style={style.card}>
        <div style={style.label}>🧹 Хранилище: дубли и вес</div>
        <div style={{ fontSize: 10, color: '#fff', marginBottom: 6 }}>
          Поиск одинаковых тренировок (дата + контент) и синхронизация веса с внешними приложениями. Отображение — в{' '}
          {profileUnits === 'imperial' ? 'фунтах (lb)' : 'килограммах (кг)'}; экспорт/импорт CSV веса — всегда в кг.
        </div>
        {dupes && dupes.length > 0 && (
          <div
            style={{
              marginBottom: 8,
              padding: '8px 10px',
              borderRadius: 8,
              fontSize: 10,
              background: 'rgba(245,158,11,0.07)',
              border: '1px solid rgba(245,158,11,0.25)',
              color: '#f59e0b',
            }}
          >
            Найдено дублей: {dupes.reduce((s, d) => s + d.dupes.length, 0)} (групп: {dupes.length}) — например,{' '}
            {dupes[0].dupes[0].date} · {dupes[0].keep.exercises[0]?.exerciseName || '—'}
          </div>
        )}
        {dupes && dupes.length === 0 && (
          <div
            style={{
              marginBottom: 8,
              padding: '8px 10px',
              borderRadius: 8,
              fontSize: 10,
              background: 'rgba(34,197,94,0.07)',
              border: '1px solid rgba(34,197,94,0.25)',
              color: '#22c55e',
            }}
          >
            Дублей не найдено — хранилище чисто.
          </div>
        )}
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button
            onClick={() => setDupes(findDuplicateWorkouts(historyWorkouts))}
            style={{
              flex: 1,
              minWidth: 120,
              padding: '8px 10px',
              borderRadius: 8,
              fontSize: 11,
              fontWeight: 600,
              background: 'rgba(96,165,250,0.12)',
              color: '#60a5fa',
              border: '1px solid rgba(96,165,250,0.3)',
              cursor: 'pointer',
            }}
          >
            🔍 Найти дубли
          </button>
          {dupes && dupes.length > 0 && (
            <button
              onClick={async () => {
                setDupesBusy(true);
                const toDelete = dupes.flatMap((d) => d.dupes);
                for (const d of toDelete) await diary.deleteWorkoutLog(d.id);
                setDupes(findDuplicateWorkouts(await diary.getWorkoutLogs()));
                setDupesBusy(false);
                onRefresh();
              }}
              disabled={dupesBusy}
              style={{
                flex: 1,
                minWidth: 120,
                padding: '8px 10px',
                borderRadius: 8,
                fontSize: 11,
                fontWeight: 700,
                background: 'rgba(239,68,68,0.15)',
                color: '#ef4444',
                border: '1px solid rgba(239,68,68,0.35)',
                cursor: 'pointer',
              }}
            >
              {dupesBusy
                ? 'Удаляю...'
                : `🗑 Удалить ${ruCount(
                    dupes.reduce((s, d) => s + d.dupes.length, 0),
                    RU_DUPLICATES,
                  )}`}
            </button>
          )}
        </div>
        <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
          <button
            onClick={() => {
              // Экспорт веса для Google Fit / сторонних приложений (вес всегда в кг).
              const rows = getWeightLog().map((e) => `${e.date},${e.weight},${e.bodyFat ?? ''}`);
              const csv = ['date,weight_kg,body_fat_pct', ...rows].join('\n');
              const file = `weight_export_${localIsoDate()}.csv`;
              void runExport('Вес CSV', () => saveCsvApk(file, csv));
            }}
            style={{
              flex: 1,
              minWidth: 120,
              padding: '8px 10px',
              borderRadius: 8,
              fontSize: 11,
              fontWeight: 600,
              background: 'rgba(0,230,138,0.1)',
              color: 'var(--accent)',
              border: '1px solid rgba(0,230,138,0.3)',
              cursor: 'pointer',
            }}
          >
            📤 Экспорт веса CSV (Google Fit)
          </button>
          <label
            style={{
              flex: 1,
              minWidth: 120,
              padding: '8px 10px',
              borderRadius: 8,
              fontSize: 11,
              fontWeight: 600,
              background: 'rgba(0,230,138,0.1)',
              color: 'var(--accent)',
              border: '1px solid rgba(0,230,138,0.3)',
              cursor: 'pointer',
              textAlign: 'center',
            }}
          >
            📥 Импорт веса CSV
            <input
              type="file"
              accept=".csv,.txt"
              style={{ display: 'none' }}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                void (async () => {
                  try {
                    const text = await readTextFile(file);
                    const lines = text
                      .split(/\r?\n/)
                      .map((l) => l.trim())
                      .filter(Boolean);
                    const entries: Array<{ date: string; weight: number; bodyFat?: number }> = [];
                    for (const l of lines) {
                      if (/^date/i.test(l)) continue;
                      const parts = l.split(/[;,]/).map((p) => p.trim());
                      const date = parts[0];
                      const weight = parseFloat(parts[1]);
                      const bodyFat = parts[2] !== undefined ? parseFloat(parts[2]) : undefined;
                      if (!/^\d{4}-\d{2}-\d{2}/.test(date) || !Number.isFinite(weight) || weight <= 0) continue;
                      entries.push({
                        date,
                        weight,
                        bodyFat: Number.isFinite(bodyFat) && (bodyFat as number) > 0 ? (bodyFat as number) : undefined,
                      });
                    }
                    if (entries.length === 0) {
                      setStatus({ kind: 'err', text: 'Нет валидных строк (формат: дата,вес[,жир%])' });
                      return;
                    }
                    const existing = getWeightLog();
                    const byDate = new Map(existing.map((e) => [e.date, e]));
                    entries.forEach((entry) => {
                      const prev = byDate.get(entry.date);
                      byDate.set(entry.date, {
                        date: entry.date,
                        weight: entry.weight,
                        ...(entry.bodyFat != null ? { bodyFat: entry.bodyFat } : {}),
                        ...(prev?.bodyFat != null && entry.bodyFat == null ? { bodyFat: prev.bodyFat } : {}),
                      });
                    });
                    await saveWeightLog([...byDate.values()]);
                    setMeasurements(loadMeasurements());
                    setStatus({ kind: 'ok', text: `Импортировано: ${ruCount(entries.length, RU_ENTRIES)} веса` });
                    onRefresh();
                  } catch (e: any) {
                    setStatus({ kind: 'err', text: `Ошибка чтения/записи файла веса: ${e?.message || e}` });
                  }
                })();
              }}
            />
          </label>
        </div>
      </div>
      {/* Speediance JSON import */}
      <div className="tl-speediance" data-testid="speediance-import-card" style={style.card}>
        <div style={style.label}>📥 Импорт из Speediance</div>
        <div style={{ fontSize: 10, color: '#fff', marginBottom: 6 }}>
          Офлайн JSON из Speediance → силовые/кардио в дневник; RIR/RPE не выдумываются
        </div>
        <button
          type="button"
          onClick={() => speedianceInputRef.current?.click()}
          disabled={speedianceBusy}
          aria-label="Выбрать JSON-файл экспорта Speediance"
          style={{
            width: '100%',
            minHeight: 44,
            padding: '10px 14px',
            borderRadius: 8,
            fontSize: 12,
            fontWeight: 600,
            background: 'rgba(96,165,250,0.15)',
            color: '#60a5fa',
            border: '1px solid rgba(96,165,250,0.3)',
            cursor: speedianceBusy ? 'wait' : 'pointer',
            opacity: speedianceBusy ? 0.7 : 1,
          }}
        >
          {speedianceBusy ? '⏳ Разбираем файл…' : '📥 Выбрать JSON Speediance'}
        </button>
        <input
          ref={speedianceInputRef}
          type="file"
          accept=".json,application/json"
          data-testid="speediance-import-file"
          aria-label="Файл JSON экспорта Speediance"
          style={{ display: 'none' }}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (!file) return;
            void handleSpeedianceFile(file);
          }}
        />
        {speediancePending && (
          <div
            data-testid="speediance-import-preview"
            role="region"
            aria-label="Предпросмотр импорта из Speediance"
            style={{
              marginTop: 8,
              padding: '8px 10px',
              borderRadius: 8,
              fontSize: 10,
              lineHeight: 1.5,
              background: 'rgba(96,165,250,0.08)',
              border: '1px solid rgba(96,165,250,0.25)',
              color: '#fff',
            }}
          >
            <div>
              <b>{speediancePending.fileName}</b> · Тренировки: {speediancePending.result.workouts.length} · Кардио:{' '}
              {speediancePending.result.cardio.length} · Несопоставленные упражнения:{' '}
              {speediancePending.result.unmatched.length}
            </div>
            {speediancePending.result.unknownExercises.length > 0 && (
              <div style={{ color: '#fbbf24' }}>
                Не сопоставлены с каталогом: {speediancePending.result.unknownExercises.slice(0, 5).join(', ')}
                {speediancePending.result.unknownExercises.length > 5
                  ? ` +${speediancePending.result.unknownExercises.length - 5}`
                  : ''}
              </div>
            )}
            {speediancePending.result.errors.length > 0 && (
              <div style={{ color: '#fca5a5' }}>
                Ошибки разбора ({speediancePending.result.errors.length}):{' '}
                {speediancePending.result.errors.slice(0, 5).join('; ')}
                {speediancePending.result.errors.length > 5 ? ' …' : ''}
              </div>
            )}
            {speediancePending.result.warnings.length > 0 && (
              <div>
                Предупреждения: {speediancePending.result.warnings.slice(0, 3).join('; ')}
                {speediancePending.result.warnings.length > 3 ? ' …' : ''}
              </div>
            )}
            <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
              <button
                type="button"
                data-testid="speediance-import-confirm"
                disabled={speedianceBusy}
                aria-label="Импортировать данные из Speediance в дневник"
                onClick={() => void handleSpeedianceConfirm()}
                style={{
                  flex: 1,
                  minHeight: 44,
                  padding: '10px 12px',
                  borderRadius: 8,
                  fontSize: 12,
                  fontWeight: 700,
                  background: 'var(--accent)',
                  color: '#000',
                  border: 'none',
                  cursor: speedianceBusy ? 'wait' : 'pointer',
                  opacity: speedianceBusy ? 0.7 : 1,
                }}
              >
                Импортировать
              </button>
              <button
                type="button"
                disabled={speedianceBusy}
                aria-label="Отменить импорт из Speediance"
                onClick={() => setSpeediancePending(null)}
                style={{
                  minHeight: 44,
                  padding: '10px 12px',
                  borderRadius: 8,
                  fontSize: 12,
                  fontWeight: 600,
                  background: 'rgba(255,255,255,0.06)',
                  color: '#fff',
                  border: '1px solid rgba(255,255,255,0.12)',
                  cursor: speedianceBusy ? 'wait' : 'pointer',
                }}
              >
                Отмена
              </button>
            </div>
          </div>
        )}
      </div>
      {/* JSON Full Backup */}
      <div className="tl-backup" style={style.card}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
          <div style={style.label}>💾 Полный бэкап</div>
          <span
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 4,
              fontSize: 9,
              padding: '2px 8px',
              borderRadius: 10,
              background: 'rgba(0,230,138,0.1)',
              color: 'var(--accent)',
              border: '1px solid rgba(0,230,138,0.3)',
            }}
          >
            🔄 Синхронизировано: IDB ↔ localStorage ({historyWorkouts.length})
          </span>
        </div>
        <div style={{ fontSize: 10, color: '#fff', marginBottom: 6 }}>
          Экспорт/импорт всех данных дневника (JSON, схема v2; старый v1 читается)
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button
            onClick={() => {
              void (async () => {
                await diary.getWorkoutLogs();
                onRefresh();
              })();
            }}
            style={{
              flex: 1,
              padding: '6px 12px',
              borderRadius: 6,
              fontSize: 11,
              fontWeight: 600,
              background: 'rgba(0,230,138,0.08)',
              color: 'var(--accent)',
              border: '1px solid rgba(0,230,138,0.3)',
              cursor: 'pointer',
            }}
          >
            🔄 Синхронизировать
          </button>
          <button
            onClick={() => {
              void (async () => {
                try {
                  const backup = await buildDiaryBackupV2({
                    workouts: historyWorkouts,
                    measurements,
                    reports: trainingArchive,
                    diary,
                  });
                  const file = `diary_backup_${localIsoDate()}.json`;
                  const outcome = await saveTextFileApk(
                    file,
                    JSON.stringify(backup, null, 2),
                    'application/json;charset=utf-8',
                  );
                  setStatus({
                    kind: outcome === 'failed' ? 'err' : 'ok',
                    text: `Бэкап v2: ${shareOutcomeLabel(outcome)}`,
                  });
                } catch (e: any) {
                  setStatus({ kind: 'err', text: `Бэкап v2: не удалось — ${e?.message || e}` });
                }
              })();
            }}
            style={{
              flex: 1,
              padding: '6px 12px',
              borderRadius: 6,
              fontSize: 11,
              fontWeight: 600,
              background: 'var(--accent)',
              color: '#000',
              border: 'none',
              cursor: 'pointer',
            }}
          >
            📥 Экспорт
          </button>
          <label
            style={{
              flex: 1,
              padding: '6px 12px',
              borderRadius: 6,
              fontSize: 11,
              fontWeight: 600,
              background: 'rgba(96,165,250,0.15)',
              color: '#60a5fa',
              border: 'none',
              cursor: 'pointer',
              textAlign: 'center',
            }}
          >
            📤 Импорт
            <input
              type="file"
              accept=".json"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                void (async () => {
                  try {
                    const text = await readTextFile(file);
                    let parsed: unknown;
                    try {
                      parsed = JSON.parse(text.replace(/^\uFEFF/, ''));
                    } catch {
                      setStatus({ kind: 'err', text: 'Ошибка чтения файла: не JSON' });
                      return;
                    }
                    const validation = validateDiaryBackupV2(parsed);
                    if (!validation.ok || !validation.backup) {
                      setStatus({
                        kind: 'err',
                        text: `Бэкап не импортирован: ${validation.errors.join('; ') || 'неверный формат бэкапа'}`,
                      });
                      return;
                    }
                    const plan = await planDiaryImport(validation, {
                      strategy: 'missing',
                      currentWorkouts: historyWorkouts,
                      diary,
                    });
                    if (!plan.valid) {
                      setStatus({
                        kind: 'err',
                        text: `Бэкап не импортирован: ${plan.errors.join('; ') || 'ошибка плана импорта'}`,
                      });
                      return;
                    }
                    const incompleteNote = validation.incomplete
                      ? ` (бэкап v1 неполный; нет: ${validation.missing.join(', ')})`
                      : '';
                    if (plan.counts.added + plan.counts.updated === 0) {
                      setStatus({ kind: 'ok', text: `Все данные уже есть в дневнике${incompleteNote}` });
                      return;
                    }
                    const result = await applyDiaryImport(plan, { diary });
                    if (!result.ok) {
                      setStatus({
                        kind: 'err',
                        text: `Импорт не выполнен: ${result.error || 'ошибка'}${result.rolledBack ? ' · изменения откачены' : result.rollbackError ? ` · откат не удался: ${result.rollbackError}` : ''}`,
                      });
                      onRefresh();
                      return;
                    }
                    setStatus({
                      kind: 'ok',
                      text: `Импортировано: добавлено ${result.applied.added}, обновлено ${result.applied.updated}${incompleteNote}`,
                    });
                    onRefresh();
                  } catch (e: any) {
                    setStatus({ kind: 'err', text: `Ошибка чтения файла: ${e?.message || e}` });
                  }
                })();
              }}
              style={{ display: 'none' }}
            />
          </label>
        </div>
      </div>
    </div>
  );
};
