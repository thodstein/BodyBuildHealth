/**
 * LabCompareLabel.tsx — «было → стало» в предпросмотре импорта анализов.
 *
 * Проход 144: подпись считала разность и процент прямо из чисел. «Ферритин:
 * >800 → >1000» превращалось в «↑ >800 → >1000 (+25%)»: обрезанные числа
 * выдавались за измерение, а процент — за доказанное изменение. Теперь правило
 * одно (`core/lab-bound`): у двух точных чисел есть стрелка и процент, у любой
 * границы — только сами записи со знаком, без вывода.
 */
import React from 'react';
import { labValueLabel } from '../../../core/lab-value-label';
import { labDelta, type LabBound } from '../../../core/lab-bound';
import { mapToUcumCode } from '../../../core/labs-mapping';
import { getMarkerMap } from '../../../data/lab-marker-map';

export interface LabCompareValue {
  value: number;
  bound?: LabBound;
  /** Код/имя маркера — из записи склада или OCR; по ним берётся направление. */
  code?: string;
  name?: string;
}

/**
 * Направление маркера — из канонической карты (higherIsWorse), без своего
 * списка низко-плохих маркеров. LDL/АЛТ/креатинин — высокое плохо; HDL, СКФ,
 * тестостерон — плохо низкое.
 */
function higherIsWorseFor(code?: string, name?: string): boolean | undefined {
  const raw = String(code || name || '').trim();
  if (!raw) return undefined;
  const mapped = mapToUcumCode(raw);
  const entry =
    getMarkerMap(raw) ?? getMarkerMap(raw.toUpperCase()) ?? getMarkerMap(mapped) ?? getMarkerMap(mapped.toUpperCase());
  return entry?.higherIsWorse;
}

export function LabCompareLabel({ existing, next }: { existing: LabCompareValue; next: LabCompareValue }) {
  const { arrow, pct } = labDelta(existing, next);
  const higherIsWorse = higherIsWorseFor(next.code || existing.code, next.name || existing.name);
  let color = 'var(--text, #f8fafc)';
  if (arrow === '↑' || arrow === '↓') {
    if (higherIsWorse === false) {
      // Низкое плохо: снижение — предупреждение, повышение — не красный.
      color = arrow === '↓' ? '#f97316' : '#22c55e';
    } else if (higherIsWorse === true) {
      color = arrow === '↑' ? '#ef4444' : '#22c55e';
    }
  }
  return (
    <span
      data-lab-compare={arrow || 'unknown'}
      style={{ fontSize: 11, color, fontWeight: 700, marginLeft: 6, whiteSpace: 'nowrap' }}
    >
      {arrow ? `${arrow} ` : ''}
      {labValueLabel(existing.value, existing.bound)} → {labValueLabel(next.value, next.bound)}
      {pct !== null ? ` (${pct > 0 ? '+' : ''}${pct}%)` : ''}
    </span>
  );
}
