/**
 * labs-panels.engine.ts — L1 «Панели анализов со статусом» студии «Здоровье» (HS-1).
 *
 * Группирует разобранные маркеры (`LabCompositeResult.interpretations` из interpretLabs)
 * в 12 клинических панелей: ОАК, липиды, печень, почки, щитовидка, гормоны (HPG),
 * железо/витамины, воспаление, углеводы, моча, коагуляция. Считает «N из M в норме»,
 * отклонения и критические — без собственных порогов: статусы берутся из разбора.
 *
 * Чистый модуль без React/localStorage.
 */
import type { LabInterpretation } from '../lab-analysis.engine';

export type LabPanelId =
  | 'cbc'
  | 'lipids'
  | 'liver'
  | 'renal'
  | 'thyroid'
  | 'hormones'
  | 'iron'
  | 'inflammation'
  | 'metabolic'
  | 'vitamins'
  | 'urine'
  | 'coag';

export type LabPanelStatus = 'normal' | 'watch' | 'alert' | 'empty';

export interface LabPanelMarker {
  code: string;
  value: number;
  status: LabInterpretation['status'];
}

export interface LabPanelRow {
  id: LabPanelId;
  label: string;
  total: number;
  inRange: number;
  outOfRange: number;
  critical: number;
  status: LabPanelStatus;
  markers: LabPanelMarker[];
}

export interface LabPanelsSummary {
  panels: LabPanelRow[];
  measuredPanels: number;
  totalPanels: number;
  totalMarkers: number;
  inRange: number;
  outOfRange: number;
  critical: number;
}

export interface LabPanelDef {
  id: LabPanelId;
  label: string;
  codes: string[];
  prefixes?: string[];
}

/** 12 панелей: коды — как в labs_log/`interpretLabs` (верхний регистр). */
export const LAB_PANEL_DEFS: LabPanelDef[] = [
  {
    id: 'cbc',
    label: 'Общий анализ крови',
    codes: ['HGB', 'HB', 'HCT', 'RBC', 'WBC', 'PLT', 'MCV', 'MCH', 'MCHC', 'RDW', 'NEUT', 'LYMPH', 'EOS'],
  },
  { id: 'lipids', label: 'Липиды', codes: ['LDL', 'HDL', 'TG', 'TC', 'APO_B', 'APOB', 'LP_A', 'LPA', 'NON_HDL'] },
  { id: 'liver', label: 'Печень', codes: ['ALT', 'AST', 'GGT', 'ALP', 'BIL', 'DBIL', 'TBIL', 'ALB', 'TP'] },
  {
    id: 'renal',
    label: 'Почки',
    codes: ['CREATININE', 'UREA', 'UA', 'EGFR', 'UACR', 'CYSTATIN_C', 'K', 'NA', 'CA', 'P', 'MG'],
  },
  { id: 'thyroid', label: 'Щитовидная железа', codes: ['TSH', 'FT3', 'FT4', 'T3', 'T4', 'TPO', 'AT_TPO'] },
  {
    id: 'hormones',
    label: 'Гормоны (HPG)',
    codes: ['TT', 'TESTOSTERONE', 'TEST', 'FT', 'E2', 'ESTRADIOL', 'PRL', 'LH', 'FSH', 'SHBG', 'DHT', 'INHB', 'AMH'],
  },
  { id: 'iron', label: 'Железо и кроветворение', codes: ['FERRITIN', 'IRON', 'TRANSFERRIN', 'UIBC', 'TSAT'] },
  {
    id: 'inflammation',
    label: 'Воспаление',
    codes: ['CRP', 'HSCRP', 'HOMOCYSTEINE', 'FIBRINOGEN', 'ESR', 'SOE'],
  },
  { id: 'metabolic', label: 'Углеводы', codes: ['GLU', 'INS', 'HOMA', 'HBA1C', 'HOMOGLOB'] },
  { id: 'vitamins', label: 'Витамины', codes: ['VITD', 'VIT_D', 'VITA', 'B12', 'FOLATE'] },
  { id: 'urine', label: 'Моча', codes: [], prefixes: ['URINE_'] },
  {
    id: 'coag',
    label: 'Коагуляция и сердце',
    codes: ['D_DIMER', 'FIBRINOGEN', 'INR', 'PT', 'APTT', 'TROPONIN', 'BNP'],
  },
];

function interpCode(interp: Pick<LabInterpretation, 'code'>): string {
  return String(interp.code || '')
    .toUpperCase()
    .trim();
}

/** Код маркера → панель (или null, если панель не определена). */
export function panelForCode(code: string): LabPanelId | null {
  const c = String(code || '').toUpperCase();
  if (!c) return null;
  for (const def of LAB_PANEL_DEFS) {
    if (def.codes.includes(c)) return def.id;
    if (def.prefixes && def.prefixes.some((p) => c.startsWith(p))) return def.id;
  }
  return null;
}

function panelStatus(out: number, critical: number): LabPanelStatus {
  if (critical > 0) return 'alert';
  if (out > 0) return 'watch';
  return 'normal';
}

/**
 * Строит панели по интерпретациям. Панели без единого маркера в выдачу не попадают
 * (но в `totalPanels` входят — «не сдано» видно по `measuredPanels / totalPanels`).
 * Сортировка: alert → watch → normal (внутри — по числу отклонений).
 */
export function buildLabPanels(
  interpretations: Array<Pick<LabInterpretation, 'code' | 'value' | 'status'>> | null | undefined,
): LabPanelsSummary {
  const byPanel = new Map<LabPanelId, LabPanelMarker[]>();
  for (const interp of interpretations || []) {
    const code = interpCode(interp);
    if (!code) continue;
    const panel = panelForCode(code);
    if (!panel) continue;
    if (!byPanel.has(panel)) byPanel.set(panel, []);
    byPanel.get(panel)!.push({
      code,
      value: Number(interp.value),
      status: interp.status,
    });
  }

  const panels: LabPanelRow[] = [];
  let totalMarkers = 0;
  let inRange = 0;
  let outOfRange = 0;
  let critical = 0;

  for (const def of LAB_PANEL_DEFS) {
    const markers = byPanel.get(def.id);
    if (!markers || markers.length === 0) continue;
    const inR = markers.filter((m) => m.status === 'normal').length;
    const crit = markers.filter((m) => m.status === 'critical_high').length;
    const out = markers.length - inR;
    totalMarkers += markers.length;
    inRange += inR;
    outOfRange += out;
    critical += crit;
    panels.push({
      id: def.id,
      label: def.label,
      total: markers.length,
      inRange: inR,
      outOfRange: out,
      critical: crit,
      status: panelStatus(out, crit),
      markers,
    });
  }

  const rank: Record<LabPanelStatus, number> = { alert: 0, watch: 1, normal: 2, empty: 3 };
  panels.sort(
    (a, b) => rank[a.status] - rank[b.status] || b.outOfRange - a.outOfRange || a.label.localeCompare(b.label, 'ru'),
  );

  return {
    panels,
    measuredPanels: panels.length,
    totalPanels: LAB_PANEL_DEFS.length,
    totalMarkers,
    inRange,
    outOfRange,
    critical,
  };
}
