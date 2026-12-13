/**
 * engines/support-hub/profile-bridge.ts — «по параметрам»: профиль → параметры расчёта.
 *
 * Источник — `getProfile().settings.personal` (`core/profile-manager.ts`,
 * `core/types.ts:485-514`), а не корневой `profile.personal`: такого поля в профиле
 * нет. `getProfile()` оборачивает `settings` в Proxy с плоскими алиасами
 * (`settings.weight` → `settings.personal.weight`, `FLAT_TO_NESTED`), поэтому
 * плоская форма принимается как запасная, но вложенная всегда главнее.
 *
 * Модуль чистый: `getProfile()` здесь не вызывается, React не импортируется —
 * вызывающий передаёт объект профиля (тесты передают обычные литералы).
 * Никаких дефолтов (80 кг / male / 30 лет): отсутствующее или невалидное поле
 * остаётся `undefined` и называется в `missing`, а UI говорит «нет данных».
 */

export type ParamSource = 'profile' | 'manual' | 'none';

export interface ProfilePerson {
  weightKg?: number;
  heightCm?: number;
  age?: number;
  sex?: 'male' | 'female';
  bodyFat?: number;
  goal?: string;
  phase?: string;
}

export interface ProfileRead {
  values: ProfilePerson;
  missing: Array<'weight' | 'height' | 'age' | 'sex' | 'bodyFat'>;
  source: ParamSource;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/** Положительное конечное число — единственная валидная форма антропометрии. */
function positiveNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined;
}

/** Пол — только два значения (`core/types.ts`: `'male' | 'female'`), без догадок. */
function sexValue(value: unknown): 'male' | 'female' | undefined {
  if (typeof value !== 'string') return undefined;
  const normalized = value.trim().toLowerCase();
  return normalized === 'male' || normalized === 'female' ? normalized : undefined;
}

/** Текстовая настройка (цель/фаза); пустая строка — «нет данных», не значение. */
function nonEmptyText(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() !== '' ? value : undefined;
}

/**
 * Первое валидное значение из кандидатов: `settings.personal` главнее плоского
 * алиаса, но невалидное вложенное поле не прячет валидный алиас.
 */
function firstNumber(candidates: unknown[]): number | undefined {
  for (const candidate of candidates) {
    const value = positiveNumber(candidate);
    if (value !== undefined) return value;
  }
  return undefined;
}

function firstSex(candidates: unknown[]): 'male' | 'female' | undefined {
  for (const candidate of candidates) {
    const value = sexValue(candidate);
    if (value !== undefined) return value;
  }
  return undefined;
}

function firstText(candidates: unknown[]): string | undefined {
  for (const candidate of candidates) {
    const value = nonEmptyText(candidate);
    if (value !== undefined) return value;
  }
  return undefined;
}

export function readProfilePerson(profile: unknown): ProfileRead {
  const settings = isRecord(profile) && isRecord(profile.settings) ? profile.settings : {};
  const personal = isRecord(settings.personal) ? settings.personal : {};
  const training = isRecord(settings.training) ? settings.training : {};
  const pharma = isRecord(settings.pharma) ? settings.pharma : {};

  const values: ProfilePerson = {};
  const missing: ProfileRead['missing'] = [];
  let fromProfile = false;

  const weight = firstNumber([personal.weight, settings.weight]);
  if (weight === undefined) missing.push('weight');
  else {
    values.weightKg = weight;
    fromProfile = true;
  }

  const height = firstNumber([personal.height, settings.height]);
  if (height === undefined) missing.push('height');
  else {
    values.heightCm = height;
    fromProfile = true;
  }

  const age = firstNumber([personal.age, settings.age]);
  if (age === undefined) missing.push('age');
  else {
    values.age = age;
    fromProfile = true;
  }

  const sex = firstSex([personal.sex, settings.sex]);
  if (sex === undefined) missing.push('sex');
  else {
    values.sex = sex;
    fromProfile = true;
  }

  const bodyFat = firstNumber([personal.bodyFat, settings.bodyFat]);
  if (bodyFat === undefined) missing.push('bodyFat');
  else {
    values.bodyFat = bodyFat;
    fromProfile = true;
  }

  const goal = firstText([training.primaryGoal, settings.primaryGoal, settings.goal]);
  if (goal !== undefined) values.goal = goal;
  const phase = firstText([pharma.phase, settings.phase]);
  if (phase !== undefined) values.phase = phase;

  return {
    values,
    missing,
    // `manual` — состояние вызывающего (правка поля руками); сам читатель профиля
    // его не выставляет. Источник — профиль, только если прочитано хоть одно
    // телесное поле: одна цель без веса/пола/возраста расчёт не заполняет.
    source: fromProfile ? 'profile' : 'none',
  };
}
