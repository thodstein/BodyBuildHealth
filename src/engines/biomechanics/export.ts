/**
 * export.ts — локальный экспорт (ТЗ 7.6): CSV/JSON телеметрии, PNG/SVG-инфографика,
 * PDF-отчёт (векторный, при наличии кадра — с JPEG), burn-in видео через canvas + MediaRecorder,
 * склейка «До/После» и экспорт сырой покадровой телеметрии.
 */
import type { CvAnalysisResult, CvTelemetryRow } from './cv-pipeline';
import { telemetryRowsToCsv } from './cv-pipeline';
import type { ExerciseBiomechanicsConfig } from './types';
import type { BiomechanicsSyncSettings } from './sync';

export function buildAnalysisTelemetryJson(result: CvAnalysisResult): string {
  return JSON.stringify(
    {
      schema: 'biomechanics.telemetry.v1',
      frameTimestampsMode: result.frameTimestampsMode,
      calibration: result.calibration,
      planeView: result.planeView,
      cameraAzimuthDeg: result.cameraAzimuthDeg,
      detectedSide: result.detectedSide,
      durationMs: result.durationMs,
      medianFrameDtMs: result.medianFrameDtMs,
      meanFps: result.meanFps,
      score: result.score,
      defects: result.defects,
      verdict: result.verdict,
      vbt: {
        reps: result.vbt.reps.map((r) => ({
          repIndex: r.repIndex,
          startMs: r.startMs,
          bottomMs: r.bottomMs,
          endMs: r.endMs,
          mcvMps: r.mcvMps,
          pcvMps: r.pcvMps,
          peakPowerW: r.peakPowerW,
          stickingPointPct: r.stickingPointPct,
          barDriftCm: r.barDriftCm,
          tempo: r.tempoLabel,
          velocityLossPctFromFirst: r.velocityLossPctFromFirst,
          rirEstimate: r.rirEstimate,
        })),
        meanConcentricVelocityMps: result.vbt.meanConcentricVelocityMps,
        peakConcentricVelocityMps: result.vbt.peakConcentricVelocityMps,
        velocityLossPct: result.vbt.velocityLossPct,
        estimated1RMKg: result.vbt.estimated1RMKg,
        rirEstimate: result.vbt.rirEstimate,
        barDriftMaxCm: result.vbt.barDriftMaxCm,
        totalWorkJ: result.vbt.totalWorkJ,
      },
      bilateral: result.bilateral,
      cop: result.cop,
      occlusion: result.occlusion,
      // Описательные метрики полного тела (итерация 13): сводка mean/max |°|, без порогов/вердикта.
      fullBodyMetrics: result.fullBodyMetrics,
      warnings: result.warnings,
      frames: result.telemetryRows,
    },
    null,
    2,
  );
}

export function buildTelemetryCsv(result: CvAnalysisResult): string {
  return telemetryRowsToCsv(result.telemetryRows);
}

export interface ReportSummary {
  title: string;
  exerciseName: string;
  discipline: string;
  totalScore: number;
  grade: string;
  components: { trajectory: number; safety: number; rom: number; loadDistribution: number; tempo: number };
  verdict: { plus: string; loss: string; cue: string };
  vbt: { mcv: number; pcv: number; velocityLossPct: number; rir: number; oneRmKg: number; reps: number };
  defects: Array<{ message: string; cue: string; severity: string }>;
  muscleHeat: Array<{ name: string; activationPct: number; color: string }>;
  generatedAt?: number;
}

export function buildSummaryFromAnalysis(
  result: CvAnalysisResult,
  exercise: ExerciseBiomechanicsConfig,
  disciplineLabel = 'Бодибилдинг',
  locale: 'ru' | 'en' = 'ru',
): ReportSummary {
  const heat = new Map<string, number>();
  for (const f of result.frames)
    for (const [id, a] of Object.entries(f.activations)) heat.set(id, Math.max(heat.get(id) ?? 0, a));
  const enName = (exercise.name_en ?? '').trim();
  const exerciseName = locale === 'en' && enName.length ? enName : exercise.name_ru;
  return {
    title: locale === 'en' ? `Biomechanics analysis · ${exerciseName}` : `Биомеханический разбор · ${exercise.name_ru}`,
    exerciseName,
    discipline: disciplineLabel,
    totalScore: result.score.total,
    grade: result.score.grade,
    components: result.score.components,
    verdict: result.verdict,
    vbt: {
      mcv: result.vbt.meanConcentricVelocityMps,
      pcv: result.vbt.peakConcentricVelocityMps,
      velocityLossPct: result.vbt.velocityLossPct,
      rir: result.vbt.rirEstimate,
      oneRmKg: result.vbt.estimated1RMKg,
      reps: result.vbt.reps.length,
    },
    defects: result.defects.map((d) => ({ message: d.message, cue: d.cue, severity: d.severity })),
    muscleHeat: Array.from(heat.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([name, a]) => ({ name, activationPct: Math.round(a * 100), color: activationHex(a) })),
    generatedAt: Date.now(),
  };
}

function activationHex(a: number): string {
  if (a <= 0.2) return '#334155';
  if (a <= 0.45) return '#0EA5E9';
  if (a <= 0.7) return '#F59E0B';
  if (a <= 0.85) return '#F97316';
  return '#EF4444';
}

function radarPolygon(values: number[], cx: number, cy: number, radius: number): Array<{ x: number; y: number }> {
  const labels = 5;
  return values.slice(0, labels).map((v, i) => {
    const angle = -Math.PI / 2 + (i * 2 * Math.PI) / labels;
    const r = radius * (Math.max(0, Math.min(100, v)) / 100);
    return { x: cx + Math.cos(angle) * r, y: cy + Math.sin(angle) * r };
  });
}

/** SVG-инфографика отчёта (тёмный Dark Blueprint, радар, Heatmap, VBT, вердикт). */
export function buildReportSvg(summary: ReportSummary, locale: 'ru' | 'en' = 'ru'): string {
  const en = locale === 'en';
  const esc = (s: string) =>
    String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const comps = [
    summary.components.trajectory,
    summary.components.safety,
    summary.components.rom,
    summary.components.loadDistribution,
    summary.components.tempo,
  ];
  const radar = radarPolygon(comps, 150, 160, 90);
  const radarBg = radarPolygon([100, 100, 100, 100, 100], 150, 160, 90);
  const heatRows = summary.muscleHeat
    .map(
      (m, i) =>
        `<rect x="330" y="${60 + i * 26}" width="${Math.max(2, m.activationPct * 2.2)}" height="16" rx="3" fill="${m.color}"/><text x="560" y="${73 + i * 26}" fill="#cbd5e1" font-size="11">${esc(m.name)} ${m.activationPct}%</text>`,
    )
    .join('');
  const defects = summary.defects.length
    ? summary.defects
        .slice(0, 4)
        .map(
          (d, i) =>
            `<text x="330" y="${330 + i * 22}" fill="${d.severity === 'danger' ? '#EF4444' : '#F59E0B'}" font-size="12">• ${esc(d.message.slice(0, 46))}</text>`,
        )
        .join('')
    : `<text x="330" y="330" fill="#22c55e" font-size="12">• ${
        en ? 'No critical defects found' : 'Критических дефектов не найдено'
      }</text>`;
  const summaryLine = en
    ? `${summary.discipline} · Score ${summary.totalScore} (${summary.grade}) · MCV ${summary.vbt.mcv} m/s · VL ${summary.vbt.velocityLossPct}% · RIR ${summary.vbt.rir} · 1RM≈${summary.vbt.oneRmKg} kg`
    : `${summary.discipline} · Балл ${summary.totalScore} (${summary.grade}) · MCV ${summary.vbt.mcv} м/с · VL ${summary.vbt.velocityLossPct}% · RIR ${summary.vbt.rir} · 1ПМ≈${summary.vbt.oneRmKg} кг`;
  const radarLine1 = en
    ? `Trajectory ${comps[0]} · Safety ${comps[1]}`
    : `Траектория ${comps[0]} · Безопасность ${comps[1]}`;
  const radarLine2 = en
    ? `ROM ${comps[2]} · Load balance ${comps[3]} · Tempo ${comps[4]}`
    : `Амплитуда ${comps[2]} · Баланс ${comps[3]} · Темп ${comps[4]}`;
  const heatTitle = en ? 'Muscle Heatmap (peak, %)' : 'Heatmap пучков (пик, %)';
  const verdictTitle = en ? 'Coach verdict' : 'Вердикт тренера';
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="800" height="480" viewBox="0 0 800 480">
  <rect width="800" height="480" fill="#0B0F19"/>
  <g stroke="#1e293b" stroke-width="1">
    ${Array.from({ length: 16 }, (_, i) => `<line x1="${i * 50}" y1="0" x2="${i * 50}" y2="480"/>`).join('')}
    ${Array.from({ length: 10 }, (_, i) => `<line x1="0" y1="${i * 50}" x2="800" y2="${i * 50}"/>`).join('')}
  </g>
  <text x="24" y="34" fill="#00e68a" font-size="20" font-weight="700">${esc(summary.title)}</text>
  <text x="24" y="54" fill="#94a3b8" font-size="12">${esc(summaryLine)}</text>
  <polygon points="${radarBg.map((p) => `${p.x},${p.y}`).join(' ')}" fill="none" stroke="#334155" stroke-width="1"/>
  <polygon points="${radar.map((p) => `${p.x},${p.y}`).join(' ')}" fill="rgba(0,230,138,0.18)" stroke="#00e68a" stroke-width="2"/>
  <text x="150" y="280" text-anchor="middle" fill="#cbd5e1" font-size="11">${radarLine1}</text>
  <text x="150" y="296" text-anchor="middle" fill="#cbd5e1" font-size="11">${radarLine2}</text>
  <text x="330" y="46" fill="#00e68a" font-size="14" font-weight="700">${heatTitle}</text>
  ${heatRows}
  <text x="24" y="330" fill="#f8fafc" font-size="12" font-weight="700">${verdictTitle}</text>
  <text x="24" y="350" fill="#22c55e" font-size="11">+ ${esc(summary.verdict.plus.slice(0, 52))}</text>
  <text x="24" y="368" fill="#F59E0B" font-size="11">! ${esc(summary.verdict.loss.slice(0, 52))}</text>
  <text x="24" y="386" fill="#38bdf8" font-size="11">→ ${esc(summary.verdict.cue.slice(0, 56))}</text>
  ${defects}
  <text x="24" y="462" fill="#64748b" font-size="10">BodyBuildHealth · Biomechanics Lab · Offline report · ${new Date(summary.generatedAt ?? Date.now()).toISOString().slice(0, 16)}</text>
</svg>`;
}

/** SVG → PNG data URL в браузере (в Node/jsdom вернёт null без canvas). */
export async function svgToPngDataUrl(svg: string, width = 800, height = 480): Promise<string | null> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') return null;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const img = new Image();
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    try {
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('svg load failed'));
        img.src = url;
      });
      ctx.drawImage(img, 0, 0, width, height);
      return canvas.toDataURL('image/png');
    } finally {
      URL.revokeObjectURL(url);
    }
  } catch {
    return null;
  }
}

/** Кириллица → латиница для стандартных PDF-шрифтов WinAnsi (ASCII-совместимый отчёт). */
function transliterate(text: string): string {
  const map: Record<string, string> = {
    А: 'A',
    Б: 'B',
    В: 'V',
    Г: 'G',
    Д: 'D',
    Е: 'E',
    Ё: 'E',
    Ж: 'Zh',
    З: 'Z',
    И: 'I',
    Й: 'J',
    К: 'K',
    Л: 'L',
    М: 'M',
    Н: 'N',
    О: 'O',
    П: 'P',
    Р: 'R',
    С: 'S',
    Т: 'T',
    У: 'U',
    Ф: 'F',
    Х: 'H',
    Ц: 'C',
    Ч: 'Ch',
    Ш: 'Sh',
    Щ: 'Sch',
    Ъ: '',
    Ы: 'Y',
    Ь: '',
    Э: 'E',
    Ю: 'Yu',
    Я: 'Ya',
    а: 'a',
    б: 'b',
    в: 'v',
    г: 'g',
    д: 'd',
    е: 'e',
    ё: 'e',
    ж: 'zh',
    з: 'z',
    и: 'i',
    й: 'j',
    к: 'k',
    л: 'l',
    м: 'm',
    н: 'n',
    о: 'o',
    п: 'p',
    р: 'r',
    с: 's',
    т: 't',
    у: 'u',
    ф: 'f',
    х: 'h',
    ц: 'c',
    ч: 'ch',
    ш: 'sh',
    щ: 'sch',
    ъ: '',
    ы: 'y',
    ь: '',
    э: 'e',
    ю: 'yu',
    я: 'ya',
    '·': '-',
    '≈': '~',
    '—': '-',
    '–': '-',
    '№': '#',
    '×': 'x',
    '≤': '<=',
    '≥': '>=',
    '°': ' deg',
    '±': '+/-',
    '−': '-',
    '→': '->',
    '²': '2',
    '³': '3',
    '«': '"',
    '»': '"',
    '“': '"',
    '”': '"',
    '‘': "'",
    '’': "'",
    '…': '...',
    Δ: 'd',
  };
  let out = '';
  for (const ch of text) out += map[ch] ?? ch;
  return out.replace(/[^\x20-\x7E]/g, '?');
}

function pdfEsc(text: string): string {
  return transliterate(text).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

/**
 * Генератор локального PDF-отчёта (без библиотек): титул, метрики, радар-полигон,
 * Heatmap-бары, вердикт, дефекты. Опционально — встроенный JPEG кадра (DCTDecode).
 */
export function buildBiomechanicsPdf(summary: ReportSummary, jpegBytes?: Uint8Array): Uint8Array {
  const lines: string[] = [];
  lines.push(
    `Score: ${summary.totalScore} (${summary.grade})   MCV ${summary.vbt.mcv} m/s   PCV ${summary.vbt.pcv} m/s   VL ${summary.vbt.velocityLossPct}%   RIR ${summary.vbt.rir}   1RM~${summary.vbt.oneRmKg} kg`,
  );
  lines.push(
    `Trajectory ${summary.components.trajectory} | Safety ${summary.components.safety} | ROM ${summary.components.rom} | Load ${summary.components.loadDistribution} | Tempo ${summary.components.tempo}`,
  );
  lines.push(`PLUS: ${summary.verdict.plus}`);
  lines.push(`LOSS: ${summary.verdict.loss}`);
  lines.push(`CUE: ${summary.verdict.cue}`);
  for (const h of summary.muscleHeat) lines.push(`Heat ${h.name}: ${h.activationPct}%`);
  for (const d of summary.defects.slice(0, 8)) lines.push(`[${d.severity}] ${d.message} -> ${d.cue}`);

  const contentParts: string[] = [];
  // Фон Dark Blueprint.
  contentParts.push('0.043 0.059 0.098 rg 0 0 595 842 re f');
  contentParts.push('0 0.9 0.54 rg BT /F1 18 Tf 36 800 Td (' + pdfEsc(summary.title) + ') Tj ET');
  contentParts.push(
    '0.58 0.64 0.72 rg BT /F1 9 Tf 36 782 Td (' +
      pdfEsc(`${summary.discipline} | BodyBuildHealth Biomechanics Lab | offline PDF`) +
      ') Tj ET',
  );
  // Радар (центр 150, 700, радиус 80).
  const comps = [
    summary.components.trajectory,
    summary.components.safety,
    summary.components.rom,
    summary.components.loadDistribution,
    summary.components.tempo,
  ];
  const poly = radarPolygon(comps, 150, 700, 80);
  contentParts.push(
    '0.75 0.85 0.95 RG 0.8 w ' +
      poly.map((p, i) => `${i === 0 ? '' : ''}${p.x.toFixed(1)} ${p.y.toFixed(1)} ${i === 0 ? 'm' : 'l'}`).join(' ') +
      ' h S',
  );
  // Heatmap-бары.
  summary.muscleHeat.forEach((h, i) => {
    const w = Math.max(2, (h.activationPct / 100) * 180);
    contentParts.push(`0.25 0.6 0.85 rg 340 ${735 - i * 18} ${w.toFixed(1)} 10 re f`);
    contentParts.push(
      `0.8 0.85 0.9 rg BT /F1 8 Tf 340 ${720 - i * 18} Td (${pdfEsc(h.name)} ${h.activationPct}%) Tj ET`,
    );
  });
  // Текстовые строки.
  let y = 560;
  for (const line of lines) {
    const wrapped = wrapText(line, 110);
    for (const part of wrapped) {
      contentParts.push(`0.92 0.95 0.98 rg BT /F1 9 Tf 36 ${y} Td (${pdfEsc(part)}) Tj ET`);
      y -= 13;
      if (y < 60) break;
    }
    if (y < 60) break;
  }
  // Изображение кадра (JPEG) — если передано.
  const objects: string[] = [];
  // Object 1: Catalog, 2: Pages, 3: Page, 4: Font, 5: Contents, (6: Image, 7: Image XObject content stream).
  const jpegInfo = jpegBytes && jpegBytes.length > 0 ? parseJpegInfo(jpegBytes) : null;
  const hasImg = !!jpegBytes && jpegBytes.length > 0;
  let contentStream = contentParts.join('\n');
  let pageResources = '/Font << /F1 4 0 R >>';
  if (hasImg) {
    pageResources += ' /XObject << /Im1 6 0 R >>';
    // Вписываем изображение в бокс 280x210 (низ страницы) с сохранением реальных пропорций JPEG.
    const iw = Math.max(1, jpegInfo?.width ?? 280);
    const ih = Math.max(1, jpegInfo?.height ?? 210);
    const scale = Math.min(280 / iw, 210 / ih);
    const dw = Math.round(iw * scale * 10) / 10;
    const dh = Math.round(ih * scale * 10) / 10;
    const dx = Math.round((36 + (280 - dw) / 2) * 10) / 10;
    const dy = Math.round((36 + (210 - dh) / 2) * 10) / 10;
    contentStream += `\nq ${dw} 0 0 ${dh} ${dx} ${dy} cm /Im1 Do Q`;
  }
  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[2] = '<< /Type /Pages /Kids [3 0 R] /Count 1 >>';
  objects[3] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << ${pageResources} >> /Contents 5 0 R >>`;
  objects[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
  objects[5] = `<< /Length ${contentStream.length} >>\nstream\n${contentStream}\nendstream`;
  if (hasImg && jpegBytes) {
    let imgLatin = '';
    for (let i = 0; i < jpegBytes.length; i++) imgLatin += String.fromCharCode(jpegBytes[i]);
    const iw = Math.max(1, jpegInfo?.width ?? 280);
    const ih = Math.max(1, jpegInfo?.height ?? 210);
    const cs = jpegInfo?.components === 1 ? '/DeviceGray' : '/DeviceRGB';
    objects[6] = `<< /Type /XObject /Subtype /Image /Width ${iw} /Height ${ih} /ColorSpace ${cs} /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n${imgLatin}\nendstream`;
  }
  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [];
  const count = hasImg ? 6 : 5;
  for (let i = 1; i <= count; i++) {
    offsets[i] = pdf.length;
    pdf += `${i} 0 obj\n${objects[i]}\nendobj\n`;
  }
  const xrefStart = pdf.length;
  pdf += `xref\n0 ${count + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= count; i++) pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  pdf += `trailer\n<< /Size ${count + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  const bytes = new Uint8Array(pdf.length);
  for (let i = 0; i < pdf.length; i++) bytes[i] = pdf.charCodeAt(i) & 0xff;
  return bytes;
}

/** Читает реальные Width/Height/Components из SOF-маркера JPEG (для корректного встраивания в PDF). */
export function parseJpegInfo(bytes: Uint8Array): { width: number; height: number; components: number } | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let i = 2;
  while (i + 3 < bytes.length) {
    if (bytes[i] !== 0xff) {
      i += 1;
      continue;
    }
    // Пропускаем байты-заполнители 0xFF.
    while (i < bytes.length && bytes[i] === 0xff) i += 1;
    if (i >= bytes.length) break;
    const marker = bytes[i];
    i += 1;
    // Маркеры без длины.
    if (marker === 0xd8 || marker === 0xd9 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (i + 1 >= bytes.length) break;
    const len = (bytes[i] << 8) | bytes[i + 1];
    if (len < 2) break;
    const isSof =
      (marker >= 0xc0 && marker <= 0xc3) ||
      (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) ||
      (marker >= 0xcd && marker <= 0xcf);
    if (isSof && i + 7 < bytes.length) {
      const height = (bytes[i + 3] << 8) | bytes[i + 4];
      const width = (bytes[i + 5] << 8) | bytes[i + 6];
      const components = bytes[i + 7] || 3;
      if (width > 0 && height > 0) return { width, height, components };
      return null;
    }
    if (marker === 0xda) break; // начало сжатых данных (SOS) — SOF уже должен был встретиться
    i += len;
  }
  return null;
}

function wrapText(text: string, maxChars: number): string[] {
  const ascii = transliterate(text);
  const words = ascii.split(/\s+/);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    if ((cur + ' ' + w).trim().length > maxChars) {
      if (cur) lines.push(cur);
      cur = w;
    } else cur = (cur ? cur + ' ' : '') + w;
  }
  if (cur) lines.push(cur);
  return lines;
}

/**
 * Кандидаты MIME для локальной записи canvas. Только видео-кодеки (без аудио): связка
 * `video/mp4;codecs=avc1…,mp4a…` на video-only потоке в Chromium/WebView создаёт пустой файл.
 */
const VIDEO_MIME_CANDIDATES = [
  'video/mp4;codecs=avc1.42E01E',
  'video/mp4',
  'video/webm;codecs=vp9',
  'video/webm;codecs=vp8',
  'video/webm',
] as const;

/** Предпочитаемый MIME для локального видеоэкспорта (mp4, если поддерживается WebView/браузером). */
export function preferredVideoMime(): string {
  if (typeof MediaRecorder === 'undefined') return 'video/webm';
  for (const c of VIDEO_MIME_CANDIDATES) {
    try {
      if (typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(c)) return c;
    } catch {
      /* ignore */
    }
  }
  return 'video/webm';
}

function videoMimeSupported(mime: string): boolean {
  try {
    return typeof MediaRecorder.isTypeSupported !== 'function' || MediaRecorder.isTypeSupported(mime);
  } catch {
    return false;
  }
}

/** Одна попытка записи canvas в выбранном MIME; пустой blob возвращается вызывающему для перебора. */
function recordCanvasOnce(
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
  drawFrame: (ctx: CanvasRenderingContext2D, timeMs: number) => void,
  mime: string | null,
  opts?: { durationMs?: number; fps?: number; audioTracks?: MediaStreamTrack[] },
): Promise<{ blob: Blob; mime: string; durationMs: number } | null> {
  const fps = opts?.fps ?? 30;
  const durationMs = Math.max(1, opts?.durationMs ?? 3000);
  let stream: MediaStream;
  try {
    stream = canvas.captureStream(fps);
  } catch {
    return Promise.resolve(null);
  }
  // Останавливаем только собственные видеодорожки canvas; внешние аудиодорожки — собственность вызывающего.
  const ownTracks = stream.getVideoTracks();
  if (opts?.audioTracks?.length) {
    try {
      for (const tr of opts.audioTracks) {
        if (tr.readyState === 'live') stream.addTrack(tr);
      }
    } catch {
      /* без аудио */
    }
  }
  const chunks: BlobPart[] = [];
  let recorder: MediaRecorder;
  try {
    recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
  } catch {
    ownTracks.forEach((t) => {
      try {
        t.stop();
      } catch {
        /* ignore */
      }
    });
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    let settled = false;
    let rafId: number | null = null;
    let timerId: ReturnType<typeof setTimeout> | null = null;
    const cleanup = () => {
      if (rafId != null && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(rafId);
      if (timerId != null) clearTimeout(timerId);
      rafId = null;
      timerId = null;
      for (const t of ownTracks) {
        try {
          t.stop();
        } catch {
          /* ignore */
        }
      }
    };
    const finish = (value: { blob: Blob; mime: string; durationMs: number } | null) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(value);
    };
    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };
    recorder.onstop = () => {
      const usedMime = recorder.mimeType || mime || 'video/webm';
      finish({ blob: new Blob(chunks, { type: usedMime }), mime: usedMime, durationMs });
    };
    recorder.onerror = () => {
      try {
        if (recorder.state !== 'inactive') recorder.stop();
      } catch {
        /* ignore */
      }
      finish(null);
    };
    try {
      recorder.start();
    } catch {
      finish(null);
      return;
    }
    const start = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const tick = () => {
      if (settled) return;
      const elapsed = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - start;
      try {
        drawFrame(ctx, Math.min(elapsed, durationMs));
      } catch {
        /* кадр не отрисован — запись продолжается без падения */
      }
      if (elapsed >= durationMs) {
        try {
          if (recorder.state !== 'inactive') recorder.stop();
        } catch {
          finish(null);
        }
        return;
      }
      if (typeof requestAnimationFrame === 'function') rafId = requestAnimationFrame(tick);
      else timerId = setTimeout(tick, 1000 / fps);
    };
    tick();
  });
}

/**
 * Локальный burn-in видеоэкспорт (canvas.captureStream + MediaRecorder): оверлей
 * отрисовывается на каждом кадре через переданную функцию; аудио опционально.
 * Перебирает видео-MIME-кандидаты и отбраковывает пустой blob (например, mp4-кодек с
 * отсутствующей аудиодорожкой) → эмпирически рабочий контейнер. Возвращает Blob или null,
 * если платформа не поддерживает запись (честный fallback).
 */
export async function recordBurnInVideo(
  canvas: HTMLCanvasElement,
  drawFrame: (ctx: CanvasRenderingContext2D, timeMs: number) => void,
  opts?: { durationMs?: number; fps?: number; audioTracks?: MediaStreamTrack[] },
): Promise<{ blob: Blob; mime: string; durationMs: number } | null> {
  if (typeof MediaRecorder === 'undefined' || typeof canvas.captureStream !== 'function') return null;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const mimes: string[] = VIDEO_MIME_CANDIDATES.filter((m) => videoMimeSupported(m));
  if (!mimes.length) mimes.push(preferredVideoMime());
  for (const mime of mimes) {
    const res = await recordCanvasOnce(canvas, ctx, drawFrame, mime, opts);
    if (res && res.blob && res.blob.size > 0) return res;
  }
  // Последняя попытка: без явного mime — конструктор выберет контейнер сам.
  const fallback = await recordCanvasOnce(canvas, ctx, drawFrame, null, opts);
  return fallback && fallback.blob && fallback.blob.size > 0 ? fallback : null;
}

/** Отрисовка оверлея телеметрии на кадре (burn-in / экспорт PNG-кадра). */
export function drawTelemetryOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  frame: CvTelemetryRow,
): void {
  ctx.save();
  ctx.fillStyle = 'rgba(11,15,25,0.72)';
  ctx.fillRect(8, 8, Math.min(300, width - 16), 76);
  ctx.fillStyle = '#00e68a';
  ctx.font = 'bold 12px sans-serif';
  ctx.fillText(`PTS ${frame.pts_ms} ms · bar ${frame.bar_velocity_mps} m/s`, 16, 26);
  ctx.fillStyle = '#f8fafc';
  ctx.font = '11px sans-serif';
  ctx.fillText(`Knee ${frame.knee_deg}° Hip ${frame.hip_deg}° Ankle ${frame.ankle_deg}°`, 16, 44);
  ctx.fillText(`L4-L5 ${frame.l4l5_moment_nm} N·m · shear ${frame.l4l5_shear_n} N · PFJ ${frame.pfj_n} N`, 16, 60);
  ctx.fillText(`Power ${frame.bar_power_w} W`, 16, 76);
  ctx.restore();
}

/** Сравнительная сводка «До/После» для Side-by-Side Sync Export (ТЗ 7.6). */
export function buildSideBySideCompare(input: {
  before: { score: number; mcv: number; drift: number; loadKg: number; label: string };
  after: { score: number; mcv: number; drift: number; loadKg: number; label: string };
}): { title: string; rows: Array<{ metric: string; before: string; after: string; delta: string }>; dtwNote: string } {
  const d = (a: number, b: number, digits = 1) => {
    const diff = b - a;
    return `${diff >= 0 ? '+' : ''}${diff.toFixed(digits)}`;
  };
  return {
    title: 'До / После · синхронизация DTW',
    rows: [
      {
        metric: 'Оценка техники',
        before: String(input.before.score),
        after: String(input.after.score),
        delta: d(input.before.score, input.after.score),
      },
      {
        metric: 'Mean Concentric Velocity, м/с',
        before: input.before.mcv.toFixed(2),
        after: input.after.mcv.toFixed(2),
        delta: d(input.before.mcv, input.after.mcv, 2),
      },
      {
        metric: 'Дрейф грифа, см',
        before: input.before.drift.toFixed(1),
        after: input.after.drift.toFixed(1),
        delta: d(input.before.drift, input.after.drift),
      },
      {
        metric: 'Рабочий вес, кг',
        before: input.before.loadKg.toFixed(1),
        after: input.after.loadKg.toFixed(1),
        delta: d(input.before.loadKg, input.after.loadKg),
      },
    ],
    dtwNote: 'Временные шкалы выровнены DTW; сравнивайте при сопоставимом весе/ракурсе.',
  };
}

/** Сохранение файла через APK-мост (Documents + Share) или web-скачивание. */
export async function shareBiomechFile(
  filename: string,
  content: string | Blob | Uint8Array,
  mime = 'application/octet-stream',
): Promise<boolean> {
  try {
    // APK WebView: Documents + Share (saveBlobApk/saveTextFileApk); web — обычное скачивание.
    const { saveBlobApk, saveTextFileApk } = await import('../../core/apk-share');
    if (typeof content === 'string') {
      const outcome = await saveTextFileApk(filename, content, mime);
      return outcome === 'saved' || outcome === 'shared' || outcome === 'copied';
    }
    if (typeof Blob === 'undefined') return false;
    const blob = content instanceof Blob ? content : new Blob([content.slice().buffer as ArrayBuffer], { type: mime });
    const outcome = await saveBlobApk(filename, blob);
    return outcome === 'saved' || outcome === 'shared';
  } catch {
    return false;
  }
}

/** Настройки синхронизации по умолчанию (для UI-панели). */
export const SYNC_EXPORT_NOTE =
  'Видео по умолчанию не выгружается в сеть; синхронизируются только JSON-метаданные сессии (≤30 КБ).';
export const DEFAULT_SYNC_SETTINGS_FOR_UI: Pick<
  BiomechanicsSyncSettings,
  'enabled' | 'videoBackupEnabled' | 'wifiOnlyVideo'
> = {
  enabled: false,
  videoBackupEnabled: false,
  wifiOnlyVideo: true,
};
