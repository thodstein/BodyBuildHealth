/**
 * combat-ped-adaptation.ts — изолированный PED адаптер для единоборств.
 * Кап ниже чем в ББ/стронге (масса не всегда плюс). Учитывает GH/ins, дисциплину.
 */
import { canonPedId, resolvePedAlias } from '../../data/ped-alias-map';
import { applyPedDiminishing } from '../shared/ped-diminishing.engine';
export type PedDoses = Record<string, number>;

/**
 * P2: «на курсе» для лимитов валидации/тестовой недели — единый канон:
 * фаза не pct/off И (непустой список веществ ИЛИ есть положительная доза).
 * Эквивалентно `combatPedContext(snapshot).activePeds.length > 0` для on/cruise.
 */
export function combatPedOnCourse(
  input:
    | {
        peds?: string[] | null;
        pedDoses?: Record<string, unknown> | null;
        pedPhase?: string | null;
      }
    | null
    | undefined,
): boolean {
  if (!input || typeof input !== 'object') return false;
  if (input.pedPhase === 'pct' || input.pedPhase === 'off') return false;
  if (Array.isArray(input.peds) && input.peds.some((p) => typeof p === 'string' && p.trim().length > 0)) {
    return true;
  }
  if (input.pedDoses && typeof input.pedDoses === 'object' && !Array.isArray(input.pedDoses)) {
    for (const [k, v] of Object.entries(input.pedDoses)) {
      if (!String(k).trim()) continue;
      const n = Number(v);
      if (Number.isFinite(n) && n > 0) return true;
    }
  }
  return false;
}

function parseDose(v: any): number {
  if (typeof v === 'number') return v;
  if (typeof v === 'string') {
    const n = parseFloat(v.replace(',', '.').replace(/[^0-9.]/g, ''));
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}
function curveAAS(mg: number): number {
  if (mg <= 0) return 1.0;
  if (mg < 300) return 1.0 + (mg / 300) * 0.1;
  if (mg < 700) return 1.1 + ((mg - 300) / 400) * 0.1;
  if (mg < 1500) return 1.2 + ((mg - 700) / 800) * 0.1;
  if (mg < 3000) return 1.3 + ((mg - 1500) / 1500) * 0.05;
  return 1.35;
}
function curveGH(iu: number): number {
  if (iu <= 0) return 1.0;
  if (iu < 4) return 1.0 + (iu / 4) * 0.04;
  if (iu < 8) return 1.04 + ((iu - 4) / 4) * 0.03;
  return 1.07;
}
function curveInsulin(iu: number): number {
  if (iu <= 0) return 1.0;
  if (iu < 10) return 1.0 + (iu / 10) * 0.03;
  return 1.03;
}

export function adaptForPEDsCombat(
  peds: string[] | undefined,
  pedDoses: PedDoses | undefined,
  courseIntensity?: string,
  discipline?: string,
  goal?: string,
): { mrvMult: number; details: string } {
  const doses = pedDoses || {};
  const resolvedPeds = (peds || []).map((p) => {
    try {
      const c = resolvePedAlias(canonPedId(p));
      return c || p.toLowerCase();
    } catch {
      return p.toLowerCase();
    }
  });
  const has = (k: string) =>
    resolvedPeds.some((p) => p.includes(k.toLowerCase())) ||
    (peds || []).some((p) => p.toLowerCase().includes(k.toLowerCase()));
  // doses keys тоже каноникализуем для aasTeq проверки
  const doseKeysCanon = Object.keys(doses).map((k) => {
    try {
      return resolvePedAlias(canonPedId(k)) || k.toLowerCase();
    } catch {
      return k.toLowerCase();
    }
  });
  const hasDose = (k: string) => doseKeysCanon.some((dk) => dk.includes(k.toLowerCase()));
  const aasTeq =
    has('tren') || hasDose('tren')
      ? 2.5
      : has('nand') || has('deca') || hasDose('nand') || hasDose('deca')
        ? 1.3
        : has('bold') || has('eq') || hasDose('bold') || hasDose('bold_undec')
          ? 1.1
          : 1.0;
  let aasDose = 0;
  const aasKeys = [
    'aas',
    'test',
    'tren',
    'deca',
    'nand',
    'bold',
    'eq',
    'primo',
    'mast',
    'drol',
    'anavar',
    'winstrol',
    'oxan',
    'stan',
    'bold_undec',
    'tren_acet',
    'tren_enan',
    'deca',
    'npp',
    'drostanolone',
  ];
  for (const [k, v] of Object.entries(doses)) {
    let lk: string;
    try {
      lk = resolvePedAlias(canonPedId(k)) || String(k).toLowerCase();
    } catch {
      lk = String(k).toLowerCase();
    }
    if (aasKeys.some((x) => lk.includes(x))) aasDose += parseDose(v);
    else if (['test', 'sustanon', 'enanthate', 'cypionate', 'propionate'].some((x) => lk.includes(x)))
      aasDose += parseDose(v);
  }
  if (aasDose === 0) aasDose = parseDose((doses as any)['mg'] ?? doses['aas'] ?? doses['AAS'] ?? 0);
  const ghDose = parseDose((doses as any)['gh'] ?? (doses as any)['hgh'] ?? 0);
  const insDose = parseDose((doses as any)['insulin'] ?? (doses as any)['ins'] ?? 0);
  const mgfDose = parseDose((doses as any)['mgf'] ?? 0);
  const igfDose = parseDose((doses as any)['igf1'] ?? (doses as any)['igf'] ?? 0);

  const hasAasClass =
    has('aas') ||
    has('tren') ||
    has('deca') ||
    has('nand') ||
    has('test') ||
    has('sust') ||
    has('enanthate') ||
    has('cyp') ||
    has('primo') ||
    has('mast') ||
    has('bold') ||
    has('eq') ||
    aasDose > 0;
  const hasGh = has('gh') || ghDose > 0;
  const hasInsulin = has('insulin') || insDose > 0;
  const hasMgf = has('mgf') || mgfDose > 0;
  const hasIgf = has('igf') || igfDose > 0;

  let mult = 1.0;
  const parts: string[] = [];
  if (hasAasClass) {
    if (aasDose > 0) {
      const eff = Math.round(aasDose * aasTeq);
      const m = curveAAS(eff);
      mult *= m;
      parts.push(`AAS ${aasDose}mg${aasTeq !== 1 ? ` ×tEq${aasTeq}→${eff}mg` : ''} → ×${m.toFixed(2)}`);
    } else {
      // Класс без дозы: не выдумываем мг и не даём надбавку объёма.
      parts.push('AAS (доза не указана) → ×1.00');
    }
  }
  if (hasGh) {
    if (ghDose > 0) {
      const m = curveGH(ghDose);
      mult *= m;
      parts.push(`GH ${ghDose}IU → ×${m.toFixed(2)}`);
    } else {
      parts.push('GH (доза не указана) → ×1.00');
    }
  }
  if (hasInsulin) {
    if (insDose > 0) {
      const m = curveInsulin(insDose);
      mult *= m;
      parts.push(`Ins ${insDose}IU → ×${m.toFixed(2)}`);
    } else {
      parts.push('Ins (доза не указана) → ×1.00');
    }
  }
  if (mgfDose > 0) mult *= 1.02;
  else if (hasMgf) parts.push('MGF (доза не указана) → ×1.00');
  if (igfDose > 0) mult *= 1.02;
  else if (hasIgf) parts.push('IGF-1 (доза не указана) → ×1.00');
  // GH+IGF синергия — лёгкий буст 2% но с diminishing 0.90 (как в tz-spec);
  // только при реальных дозах обоих (класс без дозы не даёт синергии).
  if (ghDose > 0 && igfDose > 0) mult *= 1.01;

  // courseIntensity — множитель только при реально заданном PED-контексте
  // (вещества/дозы); без них «тяжёлый курс» не даёт выдуманной надбавки.
  if (hasAasClass || hasGh || hasInsulin || hasMgf || hasIgf) {
    if (courseIntensity === 'heavy') mult *= 1.03;
    else if (courseIntensity === 'mild') mult *= 0.97;
  }

  const count = [hasAasClass, hasGh, hasInsulin, hasMgf, hasIgf].filter(Boolean).length;
  mult = applyPedDiminishing(mult, count, goal === 'weight_cut');

  // cap по дисциплине: борьба выигрывает от массы чуть больше
  let cap = 1.35;
  const d = (discipline || '').toLowerCase();
  if (d.includes('wrest')) cap = 1.45;
  else if (d.includes('mma')) cap = 1.38;
  else if (d.includes('box')) cap = 1.32;
  else if (d.includes('kick')) cap = 1.33;
  if (goal === 'weight_cut') cap = Math.min(cap, 1.18);

  mult = Math.min(cap, Math.max(1.0, Math.round(mult * 100) / 100));
  return { mrvMult: mult, details: parts.join(', ') || 'natural' };
}
