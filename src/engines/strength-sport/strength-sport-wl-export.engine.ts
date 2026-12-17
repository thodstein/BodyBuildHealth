/**
 * strength-sport-wl-export.engine.ts — печать/экспорт ТА-диагностики + плана
 * HTML-экранирование, секции: слабые фазы, bar path, VBT, OHS, план.
 */

import { localIsoDate } from '../workout-logger.engine';
import { saveTextFileApk } from '../../core/apk-share';

function esc(s: string): string {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export interface WLBiomechRow {
  weakPoint: string;
  label?: string;
  joint?: string;
  angleRange?: string;
  weakMuscles?: string;
  reason?: string;
}

export interface WLCorrectionRow {
  weakPoint: string;
  corrId: string;
  name?: string;
  protocol?: string;
  /** C3: кью + источник из библиотеки коррекции (опционально, backward compatible). */
  cue?: string;
  source?: string;
}

export interface WLDiagnosticSnapshot {
  weakPoints: string[];
  score: number;
  level: string;
  verification: number;
  barPath?: string | null;
  vbt?: string | null;
  ohs?: { totalScore: number; failed: number };
  asymmetryPct?: number | null;
  fvr?: { snatchTh: number; Pmax: number } | null;
  findings: string[];
  // E14 v2 (опционально, backward compatible)
  sex?: string | null;
  causes?: Record<string, string>;
  biomech?: WLBiomechRow[];
  corrections?: WLCorrectionRow[];
  /** C3: детальные строки коррекции (имя + доза + кью + источник). */
  correctiveDetail?: string[];
  injectionNotes?: string[];
  attempts?: { snatch?: [number, number, number]; cj?: [number, number, number] };
  // V4-B: Sinclair прогресса; V8: цикл коэффициентов
  sinclair?: { total: number; coeff: number | null; value: number; cycle?: string; qm?: number | null } | null;
  // W5 v3: заметки хаба (доминантность, OHS риск-рамка, качество видео)
  notes?: string[];
}

export function buildWLDiagnosticsHtml(snap: WLDiagnosticSnapshot, opts?: { apkHeader?: boolean }): string {
  const rows = snap.weakPoints
    .map((wp) => {
      const cause = snap.causes?.[wp];
      return `<tr><td>${esc(wp)}</td><td>${esc(cause || '—')}</td></tr>`;
    })
    .join('');
  const findings = snap.findings.map((f) => `<li>${esc(f)}</li>`).join('');
  const bioRows = (snap.biomech || [])
    .map(
      (b) =>
        `<tr><td>${esc(b.weakPoint)}</td><td>${esc(b.label || '')}</td><td>${esc(b.joint || '')} ${esc(b.angleRange || '')}</td><td>${esc(b.weakMuscles || '')}</td><td>${esc(b.reason || '')}</td></tr>`,
    )
    .join('');
  const corrRows = (snap.corrections || [])
    .map(
      (c) =>
        `<tr><td>${esc(c.weakPoint)}</td><td>${esc(c.name || c.corrId)}</td><td>${esc(c.protocol || '')}</td><td>${esc(c.cue || '')}</td><td>${esc(c.source || '')}</td></tr>`,
    )
    .join('');
  const corrDetail = (snap.correctiveDetail || []).map((l) => `<li>${esc(l)}</li>`).join('');
  const injRows = (snap.injectionNotes || []).map((n) => `<li>${esc(n)}</li>`).join('');
  const noteRows = (snap.notes || []).map((n) => `<li>${esc(n)}</li>`).join('');
  const att = snap.attempts;
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>ТА-диагностика</title><style>body{font-family:system-ui;padding:24px;color:#111}table{border-collapse:collapse;width:100%}td,th{border:1px solid #ddd;padding:8px}h1{font-size:18px}h2{font-size:15px;margin-top:18px}</style></head><body>
 <h1>ТА-диагностика — отчёт ${esc(localIsoDate())}</h1>
${opts?.apkHeader ? `<div>Score ${snap.score} · ver ${snap.verification} · ${esc(localIsoDate())} · ТА-хаб PRO (APK)</div>` : ''}
<div>Score ${snap.score} (${esc(snap.level)}) · verification ${snap.verification}${snap.sex ? ` · ${esc(snap.sex)}` : ''}</div>
<h2>Слабые фазы + причины</h2><table><tr><th>Фаза</th><th>Причина</th></tr>${rows || '<tr><td>баланс</td><td>—</td></tr>'}</table>
${bioRows ? `<h2>Биомеханика фаз</h2><table><tr><th>Фаза</th><th>Метка</th><th>Сустав/угол</th><th>Мышцы</th><th>Причина</th></tr>${bioRows}</table>` : ''}
 ${corrRows ? `<h2>Коррекции топ-3</h2><table><tr><th>Фаза</th><th>Упражнение</th><th>Протокол</th><th>Кью</th><th>Источник</th></tr>${corrRows}</table>` : ''}
 ${corrDetail ? `<h2>Коррекция детально</h2><ul>${corrDetail}</ul>` : ''}
${att && (att.snatch || att.cj) ? `<h2>Попытки</h2><ul>${att.snatch ? `<li>Рывок: ${att.snatch.join(' / ')}</li>` : ''}${att.cj ? `<li>Толчок: ${att.cj.join(' / ')}</li>` : ''}</ul>` : ''}
${snap.sinclair ? `<h2>Sinclair${snap.sinclair.cycle ? ` (${esc(snap.sinclair.cycle)})` : ''}</h2><ul><li>Сумма ${esc(String(snap.sinclair.total))}кг · коэфф ${snap.sinclair.coeff != null ? esc(String(snap.sinclair.coeff)) : '—'} · Sinclair ${esc(String(snap.sinclair.value))}${snap.sinclair.qm != null ? ` · Q-masters ${esc(String(snap.sinclair.qm))}` : ''}</li></ul>` : ''}
 ${injRows ? `<h2>Инъекция в план</h2><ul>${injRows}</ul>` : ''}
${noteRows ? `<h2>Заметки</h2><ul>${noteRows}</ul>` : ''}
<h2>Метрики</h2><ul>
<li>Bar path: ${esc(snap.barPath || '—')}</li>
<li>VBT: ${esc(snap.vbt || '—')}</li>
<li>OHS: ${snap.ohs ? `${snap.ohs.totalScore}/6 fail ${snap.ohs.failed}` : '—'}</li>
<li>Асимметрия: ${snap.asymmetryPct != null ? `${snap.asymmetryPct}%` : '—'}</li>
<li>FvR2: ${snap.fvr ? `snatchTh ${snap.fvr.snatchTh}кг Pmax ${snap.fvr.Pmax}Вт` : '—'}</li>
</ul>
<h2>Findings</h2><ul>${findings}</ul>
</body></html>`;
}

export function buildWLCsv(snap: WLDiagnosticSnapshot): string {
  // Защита от CSV-формул: значение, начинающееся с = + - @, Excel/LibreOffice
  // исполнит его как формулу. Префикс `'` — тот же приём, что в экспорте дневников.
  const escCsv = (s: string) => {
    const v = String(s ?? '');
    const safe = /^[=+\-@]/.test(v) ? `'${v}` : v;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  const rows = [
    ['weakPoints', snap.weakPoints.join(';') || 'balance'],
    ['score', String(snap.score)],
    ['level', snap.level],
    ['verification', String(snap.verification)],
    ['barPath', snap.barPath || ''],
    ['vbt', snap.vbt || ''],
    ['ohs', snap.ohs ? `${snap.ohs.totalScore}/6` : ''],
    ['asymmetry', snap.asymmetryPct != null ? String(snap.asymmetryPct) : ''],
    [
      'causes',
      snap.causes
        ? Object.entries(snap.causes)
            .map(([k, v]) => `${k}=${v}`)
            .join(';')
        : '',
    ],
    [
      'corrections',
      (snap.corrections || [])
        .map((c) => `${c.weakPoint}:${c.corrId}@${c.protocol || ''}${c.cue ? `|${c.cue}` : ''}`)
        .join(';'),
    ],
    ['correctiveDetail', (snap.correctiveDetail || []).join('; ')],
    [
      'attempts',
      snap.attempts
        ? [
            snap.attempts.snatch ? `snatch=${snap.attempts.snatch.join('/')}` : '',
            snap.attempts.cj ? `cj=${snap.attempts.cj.join('/')}` : '',
          ]
            .filter(Boolean)
            .join(';')
        : '',
    ],
    [
      'sinclair',
      snap.sinclair
        ? `${snap.sinclair.total}/${snap.sinclair.coeff ?? ''}/${snap.sinclair.value}/${snap.sinclair.cycle ?? ''}${snap.sinclair.qm != null ? `/QM${snap.sinclair.qm}` : ''}`
        : '',
    ],
    ['notes', (snap.notes || []).join('; ')],
    ['findings', snap.findings.join('; ')],
  ];
  // BOM в строке — иначе APK-native пишет кириллицу без него (Excel-мохибейк),
  // а web-ветка apk-share strips ведущий BOM перед своим префиксом.
  return '\uFEFF' + rows.map((r) => r.map(escCsv).join(',')).join('\n');
}

export async function downloadWLHtml(html: string, filename = 'ta-report.html'): Promise<boolean> {
  try {
    const out = await saveTextFileApk(filename, html, 'text/html');
    return out !== 'failed';
  } catch {
    return false;
  }
}
export async function downloadWLCsv(snap: WLDiagnosticSnapshot, filename = 'ta-diagnostics.csv'): Promise<boolean> {
  try {
    const out = await saveTextFileApk(filename, buildWLCsv(snap), 'text/csv;charset=utf-8;');
    return out !== 'failed';
  } catch {
    return false;
  }
}
