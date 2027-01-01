/**
 * training-open-tab.ts — контракт события `training-open-tab` (TrainingScreen).
 *
 * Detail обратно совместим:
 *  - строка — прежняя цель (`'volume_hub'`, `'runtime'`, ...), без контекста;
 *  - объект — `{ tab, division? }`: `division` учитывается только для `volume_hub`
 *    и только из белого списка `'bb' | 'pl' | 'general'`. Для остальных вкладок
 *    контекст отбрасывается, чтобы он не «залипал» между программами.
 */
export type TrainingOpenTabDivision = 'bb' | 'pl' | 'general';

export interface TrainingOpenTabEventDetail {
  tab: string;
  division?: TrainingOpenTabDivision;
}

export interface ParsedTrainingOpenTab {
  tab: string | null;
  division: TrainingOpenTabDivision | undefined;
}

const VOLUME_HUB_DIVISIONS: ReadonlySet<string> = new Set<TrainingOpenTabDivision>(['bb', 'pl', 'general']);

/** Разбор detail события `training-open-tab` (строка или объект). */
export function parseTrainingOpenTabDetail(detail: unknown): ParsedTrainingOpenTab {
  if (typeof detail === 'string') {
    return { tab: detail.length > 0 ? detail : null, division: undefined };
  }
  if (!detail || typeof detail !== 'object') {
    return { tab: null, division: undefined };
  }
  const rawTab = (detail as { tab?: unknown }).tab;
  if (typeof rawTab !== 'string' || rawTab.length === 0) {
    return { tab: null, division: undefined };
  }
  if (rawTab !== 'volume_hub') {
    return { tab: rawTab, division: undefined };
  }
  const rawDivision = (detail as { division?: unknown }).division;
  const division =
    typeof rawDivision === 'string' && VOLUME_HUB_DIVISIONS.has(rawDivision)
      ? (rawDivision as TrainingOpenTabDivision)
      : undefined;
  return { tab: rawTab, division };
}

/** Отправка deep-link в TrainingScreen (единый формат detail для строки и объекта). */
export function dispatchTrainingOpenTab(detail: string | TrainingOpenTabEventDetail): void {
  try {
    window.dispatchEvent(new CustomEvent('training-open-tab', { detail }));
  } catch {
    /* нет window — тест/SSR */
  }
}

/**
 * Мост для экранов ВНЕ TrainingScreen («Питание», «Здоровье»…): экран просит App открыть
 * модуль тренировок и прислать `training-open-tab` уже после монтирования TrainingScreen
 * (слушает App.tsx → openTrainingEvent). Detail — строка-алиас (например `'metabolic_hub'`)
 * или объект `TrainingOpenTabEventDetail`.
 */
export const TRAINING_STUDIO_REQUEST_EVENT = 'he-open-training-tab';

export function requestTrainingStudio(detail: string | TrainingOpenTabEventDetail): void {
  try {
    window.dispatchEvent(new CustomEvent(TRAINING_STUDIO_REQUEST_EVENT, { detail }));
  } catch {
    /* нет window — тест/SSR */
  }
}
