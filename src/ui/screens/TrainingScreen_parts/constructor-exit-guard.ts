/**
 * constructor-exit-guard.ts — единая точка «можно ли закрыть окно конструктора».
 *
 * Верхняя панель конструктора (`← К выбору` / `✕`) живёт в TrainingScreen, а
 * несохранённые правки ручного редактора — в ProgramManagerPanel. Панель
 * регистрирует guard, пока открыт редактор; TrainingScreen перед закрытием
 * спрашивает его. Нет guard (другие конструкторы, список программ) — выходим
 * как раньше.
 */
export type ConstructorExitGuard = () => Promise<boolean> | boolean;

let activeGuard: ConstructorExitGuard | null = null;

/** Зарегистрировать (или снять — `null`) проверку выхода из конструктора. */
export function setConstructorExitGuard(guard: ConstructorExitGuard | null): void {
  activeGuard = guard;
}

/**
 * Спросить активный guard. Нет guard / guard упал → выход разрешён (true);
 * явный `false` — пользователь передумал, остаёмся в конструкторе.
 */
export async function requestConstructorExit(): Promise<boolean> {
  const guard = activeGuard;
  if (!guard) return true;
  try {
    return (await guard()) !== false;
  } catch {
    return true;
  }
}
