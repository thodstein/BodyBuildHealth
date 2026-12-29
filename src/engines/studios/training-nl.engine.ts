/**
 * training-nl.engine.ts — X-05: локальный natural-language / shorthand ввод подходов.
 *
 * Поддерживает компактные записи вида:
 *  - `100x8@9` (вес × повторы @ RPE)
 *  - `100 x 8 @ 9`, `100кг 8@RPE 9`, `100x8 rir2`, `100*8@8.5`
 *  - `жим лёжа 100x8@9` (название упражнения перед весом)
 *  - `подтягивания x10@8` / `брусья 10` (без веса — вес null)
 * Строки разделяются переводом строки, `;` или `|`. Без eval/сети; детерминировано.
 */
export interface ParsedSetLine {
  exerciseName: string | null;
  weightKg: number | null;
  reps: number;
  rpe?: number;
  rir?: number;
}

const NUM = '(\\d+(?:[.,]\\d+)?)';

function toNum(s: string): number {
  return Math.round(Number(s.replace(',', '.')) * 100) / 100;
}

function clampRpe(v: number): number | null {
  return Number.isFinite(v) && v >= 1 && v <= 10 ? Math.round(v * 10) / 10 : null;
}

function clampRir(v: number): number | null {
  return Number.isFinite(v) && v >= 0 && v <= 10 ? Math.round(v) : null;
}

function parseOne(line: string): ParsedSetLine | null {
  const raw = line.trim().replace(/\s+/g, ' ');
  if (!raw) return null;
  // Отрицательный вес/мусорный знак в начале строки — не подход.
  if (/^[-−]/.test(raw)) return null;
  let name: string | null = null;
  let body = raw;

  // Отделяем название упражнения (всё до первой числовой части/«x10»).
  const named = raw.match(/^(.*?)\s*((?:x\s*)?\d.*)$/i);
  if (named) {
    const candidate = named[1].trim();
    const rest = named[2].trim();
    // Не считаем названием слово RPE/RIR/кг/повторы.
    if (candidate && !/^(rpe|rir|кг|kg|повт|повторов|раз|x)$/i.test(candidate) && rest) {
      name = candidate;
      body = rest;
    }
  }

  // Убираем единицы измерения.
  body = body.replace(/кг|kg/gi, ' ').replace(/\s+/g, ' ').trim();

  // RPE / @ / RIR
  let rpe: number | undefined;
  let rir: number | undefined;
  const rpeMatch = body.match(new RegExp(`(?:@\\s*rpe|rpe\\s*@?|@)\\s*${NUM}`, 'i'));
  if (rpeMatch) {
    const v = clampRpe(toNum(rpeMatch[1]!));
    if (v != null) rpe = v;
    body = body.replace(rpeMatch[0], ' ').trim();
  }
  const rirMatch = body.match(new RegExp(`(?:@\\s*rir|rir\\s*@?)\\s*${NUM}`, 'i'));
  if (rirMatch) {
    const v = clampRir(toNum(rirMatch[1]!));
    if (v != null) rir = v;
    body = body.replace(rirMatch[0], ' ').trim();
  }
  body = body.replace(/\s+/g, ' ').trim();

  let weightKg: number | null = null;
  let reps: number | null = null;

  // weight x reps (x может стоять до веса в формате x10@8 = только повторы).
  const wxr = body.match(new RegExp(`^${NUM}\\s*(?:x|×|\\*)\\s*${NUM}$`, 'i'));
  if (wxr) {
    weightKg = toNum(wxr[1]!);
    reps = Math.round(toNum(wxr[2]!));
  } else {
    const onlyReps = body.match(new RegExp(`^(?:x|×|\\*)\\s*${NUM}$`, 'i'));
    const weightThenReps = body.match(new RegExp(`^${NUM}\\s+${NUM}$`));
    const repsOnly = body.match(new RegExp(`^${NUM}$`));
    if (onlyReps) {
      reps = Math.round(toNum(onlyReps[1]!));
    } else if (weightThenReps) {
      weightKg = toNum(weightThenReps[1]!);
      reps = Math.round(toNum(weightThenReps[2]!));
    } else if (repsOnly) {
      reps = Math.round(toNum(repsOnly[1]!));
    }
  }

  if (reps == null || !Number.isFinite(reps) || reps <= 0 || reps > 100) return null;
  if (weightKg != null && (!Number.isFinite(weightKg) || weightKg < 0 || weightKg > 1000)) return null;
  return { exerciseName: name, weightKg, reps, rpe, rir };
}

export function parseSetLine(line: string): ParsedSetLine | null {
  if (typeof line !== 'string') return null;
  return parseOne(line);
}

export function parseSetLines(text: string): ParsedSetLine[] {
  if (typeof text !== 'string') return [];
  const parts = text.split(/[\n\r;|]+/);
  const out: ParsedSetLine[] = [];
  for (const part of parts) {
    const parsed = parseOne(part);
    if (parsed) out.push(parsed);
  }
  return out;
}
