/**
 * CardioImportPanel.tsx — импорт факта из файлов часов/приложений.
 *
 * P1-аудит: панель знала только GPX/TCX (собственные локальные парсеры),
 * тогда как движок `parseCardioImport` умеет GPX/TCX/Apple Health XML/CSV/
 * JSON/FIT/ZIP. Пользователь в конструкторе не мог загрузить export.zip
 * с Apple Watch, хотя в дневнике профиля мог. Теперь — ОДИН вход
 * (`parseCardioImport` + async-ветка для ZIP), локальные парсеры удалены.
 *
 * ZIP разбирается через `parseCardioZipAsync` (fflate async — не блокирует
 * main thread на 50-Мегабайтном export.zip).
 */
import React, { useState } from 'react';
import { saveCardioLogEntry, importCardioEntries, estimateCardioEntryKcal, type CardioLogEntry } from '../../../engines/lms/cardio-diary.engine';
import { parseCardioImport, parseCardioZipAsync, parseCardioFitRecords, fitDecoupling, fitHrZoneHistogram, fitSecondHalfDrop, cardioImportFormatLabel, type FitRecordPoint } from '../../../engines/cardio-import.engine';
import { todayLocalIso, toLocalIso } from '../../../engines/lms/cardio-date-utils.engine';
import { getWeightLog } from '../../../engines/profile-store';
import { lthrZones, cardioHeartZones, type HeartZone, type CardioCycle } from '../../../engines/lms/cardio.engine';
import { CARD, ROW, LABEL, HINT_SM, BTN, BTN_CTA, BTN_SMALL, CHIP, CHIP_ACTIVE } from './CardioUI';
import type { CardioType } from '../../../engines/lms/cardio.engine';
import { ruCount, RU_ENTRIES, RU_TRAININGS } from '../../../engines/ru-plural';

/** Текстовые форматы: 5 МБ (защита от подвисания). ZIP (Apple export) — 60 МБ. */
const TEXT_MAX = 5 * 1024 * 1024;
const ZIP_MAX = 60 * 1024 * 1024;
// АПК: Android-пикер не всегда понимает расширения .fit/.zip — дублируем MIME,
// иначе файл с часа бывает недоступен для выбора (поиск «серый»).
const ACCEPT = '.gpx,.tcx,.xml,.csv,.json,.fit,.zip,application/gpx+xml,application/xml,text/xml,text/csv,application/json,application/zip,application/octet-stream';

/** Подписи форматов — единый источник в движке импорта (раньше копия в UI
 *  разошлась с движком: парсер отдавал 'apple_health_xml', ключа не было —
 *  пользователю вылетал технический id). */

function currentWeightKg(): number | undefined {
  try {
    const weights = getWeightLog();
    const sorted = Array.isArray(weights) ? [...weights].filter(e => Number.isFinite(e.weight)).sort((a, b) => (a.date < b.date ? 1 : -1)) : [];
    return sorted.length > 0 ? sorted[0].weight : undefined;
  } catch { return undefined; }
}

const newId = () => `c-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;

/** Границы HR-зон для гистограммы FIT — из эталона цикла (LTHR > talk/возраст).
 *  null → зоны неизвестны, гистограмма честно не показывается. */
function zoneBoundsFromCycle(cycle: CardioCycle | null | undefined): number[] | null {
  const cfg = cycle?.config as { lthr?: number; age?: number; sex?: 'male' | 'female'; restingHr?: number; maxHrFormula?: 'classic' | 'tanaka' | 'gulati' } | undefined;
  try {
    let zones: HeartZone[] | null = null;
    if (cfg?.lthr != null && cfg.lthr >= 80 && cfg.lthr <= 220) zones = lthrZones(Math.round(cfg.lthr));
    else if (cfg?.age != null) zones = cardioHeartZones(cfg.age, cfg.restingHr, undefined, cfg.sex, cfg.maxHrFormula);
    if (!zones || zones.length < 5) return null;
    return zones.slice(0, 4).map(z => z.bpmMax);
  } catch { return null; }
}

interface FitAnalysis {
  records: number;
  mode: 'power' | 'speed' | null;
  decouplingPct: number | null;
  dropPct: number | null;
  dropNote: string;
  hist: { bounds: number[]; counts: number[] } | null;
}

/** PRO-разбор посекундных записей FIT (гистограмма зон, decoupling, затухание). */
function analyzeFitRecords(records: FitRecordPoint[], bounds: number[] | null): FitAnalysis | null {
  if (records.length < 10) return null;
  const hasPower = records.some(r => r.powerWatts != null && r.powerWatts > 0);
  const hasSpeed = records.some(r => r.speedKmh != null && r.speedKmh > 0);
  const mode: 'power' | 'speed' | null = hasPower ? 'power' : hasSpeed ? 'speed' : null;
  const decouplingPct = mode ? fitDecoupling(records, mode) : null;
  const drop = fitSecondHalfDrop(records);
  const hist = bounds ? { bounds, counts: fitHrZoneHistogram(records, bounds) } : null;
  return { records: records.length, mode, decouplingPct, dropPct: drop.dropPct, dropNote: drop.note, hist };
}

export const CardioImportPanel: React.FC<{ onImported?: () => void; cycle?: CardioCycle | null }> = ({ onImported, cycle }) => {
  const [type, setType] = useState<CardioType>('zone2');
  const [preview, setPreview] = useState<{ entries: CardioLogEntry[]; warnings: string[]; format: string; fileName: string } | null>(null);
  const [fit, setFit] = useState<FitAnalysis | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [date, setDate] = useState(() => todayLocalIso());

  const say = (m: string, ms = 3500) => { setFlash(m); window.setTimeout(() => setFlash(null), ms); };

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    e.target.value = '';
    const lower = f.name.toLowerCase();
    const isZip = lower.endsWith('.zip');
    const isBinary = isZip || lower.endsWith('.fit');
    if (f.size === 0) { say('⚠ Пустой файл', 3000); return; }
    if (f.size > (isZip ? ZIP_MAX : TEXT_MAX)) {
      say(`⚠ Файл слишком большой (>${isZip ? '60 МБ' : '5 МБ'}) — выберите файл поменьше`, 3500);
      return;
    }
    setBusy(true);
    try {
      let result;
      let records: FitRecordPoint[] = [];
      if (isZip) {
        result = await parseCardioZipAsync(await f.arrayBuffer());
      } else if (lower.endsWith('.fit')) {
        // P2-аудит: FIT шёл через общий `parseCardioImport` — посекундные
        // записи (HR/power/speed) отбрасывались, хотя движок умеет их вернуть
        // (`parseCardioFitRecords`). PRO-разбор (зоны/decoupling/затухание)
        // остался без поверхности. Теперь — полный разбор.
        const detailed = parseCardioFitRecords(await f.arrayBuffer());
        result = detailed.result;
        records = detailed.records;
      } else if (isBinary) {
        result = parseCardioImport(f.name, await f.arrayBuffer());
      } else {
        result = parseCardioImport(f.name, await f.text());
      }
      if (result.entries.length === 0) {
        setPreview({ entries: [], warnings: result.warnings, format: result.format, fileName: f.name });
        setFit(null);
        say(`⚠ Импорт не удался: ${result.warnings[0] ?? 'нет записей'}`, 4000);
        return;
      }
      setPreview({ ...result, fileName: f.name });
      setFit(analyzeFitRecords(records, zoneBoundsFromCycle(cycle)));
      const km = result.entries.reduce((s, x) => s + (x.distanceKm ?? 0), 0);
      const fitTail = records.length >= 10 ? ' · PRO-разбор FIT готов' : '';
      say(`📥 ${f.name}: ${ruCount(result.entries.length, RU_TRAININGS)} · ${cardioImportFormatLabel(result.format)}${km > 0 ? ` · ${km.toFixed(1)} км` : ''}${fitTail} — проверьте превью`, 4000);
    } catch (err) {
      say(`⚠ Ошибка чтения файла: ${(err as Error).message}`, 4000);
    } finally {
      setBusy(false);
    }
  };

  /** Одна сессия — с выбором типа и даты (прежний UX сохранён). */
  const saveSingle = () => {
    if (!preview || preview.entries.length !== 1) return;
    const src = preview.entries[0];
    saveCardioLogEntry({
      id: newId(),
      date,
      type,
      durationMin: src.durationMin,
      completed: true,
      avgHr: src.avgHr ?? undefined,
      calories: estimateCardioEntryKcal(type, src.durationMin, currentWeightKg(), { sport: src.sport }),
      distanceKm: src.distanceKm ?? undefined,
      rpe: src.rpe ?? undefined,
      // PRO (аудит Oct 2026): decoupling из FIT-записей пишем в журнал —
      // по накопленным точкам дашборд считает тренд durability.
      decouplingPct: fit?.decouplingPct ?? undefined,
      sport: src.sport,               // спринт 5: одиночная сессия тоже помнит дисциплину
      source: 'import',               // это импорт, даже если тип/дату выбрал пользователь
      notes: `импорт ${preview.fileName}` });
    setPreview(null);
    setFit(null);
    say('💾 Импортированная сессия сохранена в дневник');
    onImported?.();
  };

  /** Несколько сессий — сохраняем как распознал движок (тип + ДИСЦИПЛИНА из активности).
   *  P2-аудит: был цикл `saveCardioLogEntry` — N полных перезаписей журнала, и
   *  `sport`/`source` терялись. Теперь один атомарный `importCardioEntries`. */
  const saveAll = () => {
    if (!preview || preview.entries.length < 2) return;
    const n = preview.entries.length;
    importCardioEntries(
      preview.entries.map(src => ({
        id: newId(),
        date: src.date,
        type: src.type,
        durationMin: src.durationMin,
        completed: src.completed !== false,
        avgHr: src.avgHr ?? undefined,
        calories: src.calories ?? estimateCardioEntryKcal(src.type, src.durationMin, currentWeightKg(), { sport: src.sport }),
        distanceKm: src.distanceKm ?? undefined,
        rpe: src.rpe ?? undefined,
        sport: src.sport,               // спринт 5: дисциплина из файла не теряется
        source: 'import',               // чип «Импорт» в журнале
        updatedAt: toLocalIso(new Date()),
        notes: `импорт ${preview.fileName}` })),
    );
    say(`✅ Импортировано ${ruCount(n, RU_TRAININGS)}`, 3000);
    setPreview(null);
    onImported?.();
  };

  const stravaSync = () => {
    say('🔜 Strava/Garmin OAuth — скоро (supabase/functions/strava-sync по паттерну retail-search). Пока — файл GPX/TCX/CSV/ZIP.', 4000);
  };

  const single = preview?.entries.length === 1 ? preview.entries[0] : null;

  return (
    <div className="train-cardioimport" style={CARD}>
      <div style={ROW}>
        <span style={{ ...LABEL, fontSize: 12.5 }}>📥 Импорт GPX/TCX</span>
        <span style={HINT_SM}>GPX · TCX · Apple export.zip · CSV · JSON · FIT → факт в дневник</span>
        <button style={{ ...BTN_SMALL, marginLeft: 'auto' }} onClick={stravaSync} title="Скоро: OAuth Strava/Garmin">🔗 Strava sync (скоро)</button>
      </div>
      {flash && <div style={{ fontSize: 11.5, fontWeight: 750, color: '#4ade80', background: 'var(--accent-soft)', border: '1px solid var(--accent-line, rgba(0,230,138,0.45))', borderLeft: '3px solid #00e68a', borderRadius: 10, padding: '8px 11px', lineHeight: 1.5 }} role="status">{flash}</div>}
      <div style={ROW}>
        <label style={{ ...BTN_SMALL, minHeight: 44, padding: '10px 14px', cursor: 'pointer', display: 'inline-flex', alignItems: 'center' }}>
          📂 Выбрать файл
          <input type="file" accept={ACCEPT} onChange={onFile} style={{ display: 'none' }} aria-label="Выбрать файл тренировок" />
        </label>
        <span style={HINT_SM}>GPX · TCX · Apple export.zip · Apple XML · CSV · JSON · FIT. Парсинг локально, без сети.</span>
      </div>
      {busy && <div style={HINT_SM} role="status">⏳ Разбираем файл…</div>}
      {preview && preview.entries.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 9, background: 'var(--info-soft)', border: '1px solid rgba(59,130,246,0.26)', borderLeft: '3px solid #60a5fa', borderRadius: 11, padding: 12 }}>
          <div style={{ fontSize: 12, color: 'var(--text)', fontVariantNumeric: 'tabular-nums', lineHeight: 1.5 }}>
            Предпросмотр: <b>{preview.entries.length}</b> · {cardioImportFormatLabel(preview.format)} · {preview.fileName}
          </div>
          {preview.warnings.length > 0 && (
            <div style={{ fontSize: 11, color: '#fbbf24', lineHeight: 1.5 }}>
              {preview.warnings.slice(0, 3).join(' · ')}
            </div>
          )}
          {fit && (
            <div style={{ background: 'rgba(167,139,250,0.08)', border: '1px solid rgba(167,139,250,0.26)', borderLeft: '3px solid #a78bfa', borderRadius: 10, padding: '9px 11px', display: 'flex', flexDirection: 'column', gap: 5 }} data-cardio="fit-analysis">
              <div style={{ fontSize: 11.5, fontWeight: 800, color: '#c4b5fd' }}>🔬 PRO-разбор FIT · {ruCount(fit.records, RU_ENTRIES)}</div>
              {fit.hist && (() => {
                const total = fit.hist!.counts.reduce((s, x) => s + x, 0);
                if (total === 0) return null;
                const labels = ['Z1', 'Z2', 'Z3', 'Z4', 'Z5'];
                return (
                  <div style={{ fontSize: 11, color: 'var(--text)', fontVariantNumeric: 'tabular-nums', lineHeight: 1.5 }}>
                    Пульс-зоны:{' '}
                    {fit.hist!.counts.map((c, i) => (
                      <span key={labels[i]} style={{ marginRight: 8 }}>{labels[i]} {Math.round((c / total) * 100)}%</span>
                    ))}
                    <span style={{ opacity: 0.75 }}> (границы {fit.hist!.bounds.join('/')})</span>
                  </div>
                );
              })()}
              {!fit.hist && (
                <div style={{ fontSize: 11, color: 'var(--text)', opacity: 0.8 }}>Зоны не заданы в параметрах цикла (LTHR/возраст) — гистограмма пульса недоступна.</div>
              )}
              {fit.decouplingPct != null && (
                <div style={{ fontSize: 11, color: fit.decouplingPct < 5 ? '#4ade80' : fit.decouplingPct <= 10 ? '#fbbf24' : '#f87171', fontVariantNumeric: 'tabular-nums', lineHeight: 1.5 }}>
                  Pa:HR decoupling {fit.decouplingPct}% ({fit.mode === 'power' ? 'мощность/пульс' : 'темп/пульс'}) — {fit.decouplingPct < 5 ? 'дюрабилити сильная (<5%)' : fit.decouplingPct <= 10 ? 'средняя (5–10%)' : 'слабая (>10%) — продлите базу'}.
                </div>
              )}
              {fit.dropPct != null && (
                <div style={{ fontSize: 11, color: fit.dropPct > 10 ? '#f87171' : '#4ade80', fontVariantNumeric: 'tabular-nums', lineHeight: 1.5 }}>
                  {fit.dropNote}
                </div>
              )}
            </div>
          )}
          {single ? (
            <>
              <div style={{ fontSize: 12, color: 'var(--text)', fontVariantNumeric: 'tabular-nums', lineHeight: 1.5 }}>
                <b>{single.durationMin} мин</b>{single.distanceKm != null ? ` · ${single.distanceKm} км` : ''}{single.avgHr != null ? ` · HR ${single.avgHr}` : ''}
              </div>
              <div style={ROW}>
                <span style={LABEL}>Тип</span>
                {(['zone2', 'miss', 'hiit', 'recovery'] as CardioType[]).map(t => (
                  <button key={t} style={type === t ? CHIP_ACTIVE : CHIP} onClick={() => setType(t)} aria-pressed={type === t}>{t.toUpperCase()}</button>
                ))}
              </div>
              <div style={ROW}>
                <input type="date" value={date} onChange={e => setDate(e.target.value)} style={{ background: 'var(--surface-2)', border: '1px solid var(--border-subtle)', borderRadius: 11, padding: '11px 13px', color: 'var(--text)', fontSize: 16, minHeight: 48, outline: 'none' }} aria-label="Дата импорта" />
                <button style={{ ...BTN_CTA, minHeight: 48 }} onClick={saveSingle}>💾 Сохранить как {type.toUpperCase()}</button>
              </div>
            </>
          ) : (
            <>
              <div style={{ maxHeight: 180, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4 }}>
                {preview.entries.slice(0, 30).map((en, i) => (
                  <div key={en.id ?? i} style={{ fontSize: 11.5, color: 'var(--text)', display: 'flex', gap: 8, fontVariantNumeric: 'tabular-nums' }}>
                    <span style={{ opacity: 0.8, minWidth: 82 }}>{en.date}</span>
                    <span style={{ minWidth: 52 }}>{en.type.toUpperCase()}</span>
                    <span>{en.durationMin} мин</span>
                    {en.distanceKm != null ? <span>{en.distanceKm} км</span> : null}
                  </div>
                ))}
                {preview.entries.length > 30 && <div style={HINT_SM}>…и ещё {preview.entries.length - 30}</div>}
              </div>
              <div style={ROW}>
                <button style={{ ...BTN_CTA, minHeight: 48 }} onClick={saveAll}>💾 Импортировать {ruCount(preview.entries.length, RU_ENTRIES)}</button>
                <button style={BTN} onClick={() => setPreview(null)}>✕ Отмена</button>
              </div>
            </>
          )}
        </div>
      )}
      <div style={HINT_SM}>После импорта проверьте дневник — данные появятся и в графике план vs факт, и в профильном дневнике.</div>
    </div>
  );
};
