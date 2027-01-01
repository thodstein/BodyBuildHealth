/**
 * health-actions.engine.ts — P4 «Что делать» студии «Здоровье» (HS-волна 1).
 *
 * 3–5 карточек-действий с приоритетом из статусов систем, ленты изменений,
 * линзы ААС и наличия анализов. Действия ведут в разделы студии — никаких
 * выдуманных дозировок/назначений: только «сдать / пересдать / проверить / открыть».
 *
 * Хранение: `he_health_actions_v1` — скрытые пользователем id (`dismissed`).
 */
import type { HealthSystemRow } from './health-system-status.engine';
import type { HealthWatchEvent } from './health-watch.engine';
import type { HealthAasLens } from './health-lens';

export type HealthActionSection = 'pulse' | 'labs' | 'body' | 'supps' | 'prevention';

export interface HealthAction {
  id: string;
  /** Чем больше — тем выше в списке. */
  priority: number;
  title: string;
  why: string;
  /** Куда ведёт действие в студии. */
  section: HealthActionSection;
  /** Подпись кнопки. */
  cta: string;
}

export interface HealthActionsInput {
  systems: HealthSystemRow[];
  watch: HealthWatchEvent[];
  lens: HealthAasLens;
  /** Есть ли хоть один разобранный анализ. */
  hasLabs: boolean;
  /** Сколько систем-просрочек в анализе. */
  overdueCount?: number;
  /** Просроченных маркеров всего (для текста). */
  overdueMarkers?: number;
}

export const HEALTH_ACTIONS_KEY = 'he_health_actions_v1';

/** Строит 3–5 действий по приоритету (при нехватке поводов — меньше, но не пусто). */
export function buildHealthActions(input: HealthActionsInput): HealthAction[] {
  const out: HealthAction[] = [];

  if (!input.hasLabs) {
    out.push({
      id: 'baseline-labs',
      priority: 100,
      title: 'Сдать базовую панель анализов',
      why: 'Анализов ещё нет — статусы систем и скрины риска пустые, пока нет ни одного бланка.',
      section: 'labs',
      cta: 'Открыть анализы',
    });
  }

  if ((input.overdueCount || 0) > 0) {
    const markers = input.overdueMarkers || 0;
    out.push({
      id: 'overdue-labs',
      priority: 95,
      title: markers > 0 ? `Досдать просроченные анализы (${markers})` : 'Досдать просроченные анализы',
      why: `По текущей фазе не хватает маркеров в ${input.overdueCount} ${input.overdueCount === 1 ? 'системе' : 'системах'} — список в разделе «Профилактика».`,
      section: 'prevention',
      cta: 'Открыть календарь',
    });
  }

  const bad = input.systems.filter((s) => s.tone === 'danger');
  for (const s of bad.slice(0, 3)) {
    out.push({
      id: `system:${s.id}`,
      priority: s.status === 'high' ? 90 : 80,
      title: `Проверить: ${s.label.toLowerCase()}`,
      why: `${s.detail}. Сверьте динамику маркеров и обсудите с врачом, если отклонение держится.`,
      section: 'labs',
      cta: 'Открыть анализы',
    });
  }

  const warnSystems = input.systems.filter((s) => s.status === 'watch');
  for (const s of warnSystems.slice(0, 2)) {
    out.push({
      id: `watch-system:${s.id}`,
      priority: 60,
      title: `Понаблюдать: ${s.label.toLowerCase()}`,
      why: `${s.detail}. Повторите панель по графику и сравните динамику.`,
      section: 'prevention',
      cta: 'График анализов',
    });
  }

  const pain = input.systems.find((s) => s.id === 'musculoskeletal');
  if (pain && (pain.status === 'elevated' || pain.status === 'high' || pain.status === 'watch')) {
    out.push({
      id: 'pain-map',
      priority: pain.status === 'watch' ? 55 : 75,
      title: 'Отметить боль на карте тела',
      why: `${pain.detail}. Карта покажет, какие зоны горят и куда смещается боль.`,
      section: 'body',
      cta: 'Открыть карту боли',
    });
  }

  const highWatch = input.watch.filter((w) => w.severity === 'high').slice(0, 2);
  for (const w of highWatch) {
    out.push({
      id: `watch:${w.id}`,
      priority: 70,
      title: w.title,
      why: w.detail,
      section: w.section,
      cta: 'Разобрать',
    });
  }

  if (input.lens.id === 'on_cycle') {
    out.push({
      id: 'lens-on-cycle',
      priority: 45,
      title: 'Контроль на курсе: панель по графику',
      why: `${input.lens.detail} На курсе контрольные точки — каждые 4 недели.`,
      section: 'prevention',
      cta: 'Календарь анализов',
    });
  }

  if (out.length === 0) {
    out.push({
      id: 'keep-rhythm',
      priority: 10,
      title: 'Держать ритм',
      why: 'Статусы систем в норме — повторите панель по графику и следите за лентой «Что изменилось».',
      section: 'prevention',
      cta: 'Открыть профилактику',
    });
  }

  // Дедуп по id, сортировка по приоритету и максимум 5 карточек.
  const seen = new Set<string>();
  return out
    .sort((a, b) => b.priority - a.priority)
    .filter((a) => {
      if (seen.has(a.id)) return false;
      seen.add(a.id);
      return true;
    })
    .slice(0, 5);
}

/** Скрытые пользователем действия (localStorage). */
export function getDismissedHealthActions(): string[] {
  try {
    const raw = localStorage.getItem(HEALTH_ACTIONS_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    const list = parsed && typeof parsed === 'object' ? (parsed as { dismissed?: unknown }).dismissed : null;
    if (Array.isArray(list)) return list.filter((x): x is string => typeof x === 'string');
  } catch {
    /* битый JSON / приватный режим */
  }
  return [];
}

export function dismissHealthAction(id: string): string[] {
  const next = Array.from(new Set([...getDismissedHealthActions(), id]));
  try {
    localStorage.setItem(HEALTH_ACTIONS_KEY, JSON.stringify({ dismissed: next }));
  } catch {
    /* квота */
  }
  return next;
}

export function restoreHealthActions(): string[] {
  try {
    localStorage.removeItem(HEALTH_ACTIONS_KEY);
  } catch {
    /* ignore */
  }
  return [];
}
