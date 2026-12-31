/**
 * profile-coach-tab.test.tsx — UI режима тренера в профиле.
 *
 * Проверяем продуктовые обещания, которые видит человек:
 *  • выключатель в профиле, включение не оставляет пустой экран;
 *  • количество атлетов не ограничено — форма добавления всегда доступна;
 *  • разделы можно снять/выбрать все, быстрый переход ведёт в раздел приложения;
 *  • удаление — через подтверждение, а не «одним тапом навсегда».
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act, render, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { setSpacePurgeHandler } from '../../../../core/space-purge';
import { runBackInterceptors } from '../../../../core/native-bridge';

/**
 * База IndexedDB подменена: тесту нужно управлять числом записей в пространстве
 * атлета, а глобальная заглушка делит хранилища между «базами» и не изолирует
 * тесты друг от друга. Остальные функции `core/db` берём настоящие.
 */
const dbCounts = vi.hoisted(() => ({
  counts: {} as Record<string, number | null>,
  disks: null as string[] | null,
  deleteFail: null as Error | null,
}));
vi.mock('../../../../core/db', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../core/db')>();
  return {
    ...actual,
    spaceDbRecordCount: vi.fn(async (sid: string) => dbCounts.counts[sid] ?? 0),
    // Список баз «на диске»: null — среда не даёт список (проверить нельзя).
    listSpaceDatabaseIds: vi.fn(async () => dbCounts.disks),
    deleteSpaceDatabases: vi.fn(async (ids: readonly string[]) => {
      if (dbCounts.deleteFail) throw dbCounts.deleteFail;
      return actual.deleteSpaceDatabases(ids);
    }),
  };
});

import { ProfileCoachTab } from '../ProfileCoachTab';
import {
  COACH_SECTIONS,
  COACH_STORE_KEY,
  addCoachAthlete,
  emptyCoachState,
  readCoachState,
  setCoachAthleteStatus,
  setCoachEnabled,
  writeCoachState,
  type CoachAthlete,
} from '../../../../engines/coach/coach-mode.engine';
import { COACH_NOTES_KEY, readCoachNotes } from '../../../../engines/coach/coach-notes.engine';
import {
  ATHLETE_SPACE_PREFIX,
  DATA_SPACE_KEY,
  HOME_SPACE_ID,
  _resetDataSpaceCache,
  athleteSpaceId,
  emptyRegistry,
  readRegistryFromStorage,
  touchSpaceOpened,
  toPhysicalKey,
  upsertSpace,
  writeRegistryToStorage,
} from '../../../../core/data-space';
import { _resetSpaceTokensCache, ensureSpaceToken, spaceTokenRecord } from '../../../../core/space-tokens';
import { readCoachLabOrders, writeCoachLabOrders } from '../../../../engines/coach/coach-lab-order.engine';
import {
  COACH_PROGRAMS_KEY,
  addCoachProgram,
  emptyCoachPrograms,
  readCoachPrograms,
  writeCoachPrograms,
} from '../../../../engines/coach/coach-program-library.engine';
import {
  COACH_ASSIGNMENTS_KEY,
  addCoachAssignment,
  emptyCoachAssignments,
  readCoachAssignments,
  writeCoachAssignments,
} from '../../../../engines/coach/coach-assignment-library.engine';
import { localIsoDate, shiftIsoDate } from '../../../../core/local-date';
import { weekStartOf } from '../../../../engines/coach/coach-adherence.engine';

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
  dbCounts.counts = {};
  dbCounts.disks = null;
  dbCounts.deleteFail = null;
  _resetDataSpaceCache();
  _resetSpaceTokensCache();
});
afterEach(() => {
  cleanup();
  setSpacePurgeHandler(null);
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
  _resetDataSpaceCache();
  _resetSpaceTokensCache();
});

const seed = (athletes: number) => {
  let s = setCoachEnabled(emptyCoachState(), true);
  for (let i = 1; i <= athletes; i++) {
    s = addCoachAthlete(s, { name: `Атлет ${i}` }, { id: `a${i}`, now: '2026-11-04T10:00:00.000Z' }).state;
  }
  writeCoachState(localStorage, s);
  return s;
};

const athleteCards = (c: HTMLElement): NodeListOf<HTMLElement> => c.querySelectorAll('[data-coach="athlete"]');

describe('переключатель', () => {
  it('по умолчанию выключен; включение показывает разделы и список атлетов', () => {
    const { container } = render(<ProfileCoachTab />);
    const toggle = container.querySelector('[data-coach="toggle"]') as HTMLElement;
    expect(toggle.getAttribute('aria-checked')).toBe('false');
    expect(container.querySelector('[data-coach="sections"]')).toBeNull();

    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-checked')).toBe('true');
    expect(container.querySelector('[data-coach="sections"]')).not.toBeNull();
    expect(container.querySelector('[data-coach="athletes"]')).not.toBeNull();
    // первое включение — все разделы, а не пусто
    expect(container.querySelectorAll('[data-coach="section"][data-on="true"]')).toHaveLength(COACH_SECTIONS.length);
  });

  it('выключение сохраняется в состоянии (режим не включается «сам»)', () => {
    const { container } = render(<ProfileCoachTab />);
    const toggle = container.querySelector('[data-coach="toggle"]') as HTMLElement;
    fireEvent.click(toggle);
    fireEvent.click(toggle);
    expect(readCoachState(localStorage).enabled).toBe(false);
  });
});

describe('телефон, подключённый к тренеру, при выключенном режиме', () => {
  const joinAsAthlete = () => {
    const joined = athleteSpaceId('coach-a');
    const reg = upsertSpace(emptyRegistry(), { id: joined, athleteId: null, label: 'Тренер' }).registry;
    writeRegistryToStorage({ ...reg, active: HOME_SPACE_ID });
    _resetDataSpaceCache();
    ensureSpaceToken(joined, {
      token: 'tk_' + '4'.repeat(48),
      role: 'athlete',
      migratedAt: '2026-11-06T10:00:00.000Z',
    });
    return joined;
  };

  it('из чужих данных есть выход даже без режима тренера', () => {
    joinAsAthlete();
    // Режим тренера НЕ включаем: атлет выключил его после подключения.
    const { container } = render(<ProfileCoachTab />);
    const card = container.querySelector('[data-coach="device-invite"]');
    expect(card).not.toBeNull();
    expect(card?.textContent).toContain('Данные тренера');
    // Кодов атлет не выдаёт — их выдаёт тренер.
    expect(container.querySelector('[data-coach="device-invite-create"]')).toBeNull();
    expect(container.querySelector('[data-coach="device-invite-rotate"]')).toBeNull();
    // А подключиться к другому и отключиться — может.
    expect(container.querySelector('[data-coach="device-join"]')).not.toBeNull();
    expect(container.querySelector('[data-coach="device-leave"]')).not.toBeNull();
  });

  it('без подключения карточки нет: чужой доступ не навязывается', () => {
    const { container } = render(<ProfileCoachTab />);
    expect(container.querySelector('[data-coach="device-invite"]')).toBeNull();
  });
});

describe('разделы', () => {
  it('чип снимается и возвращается, счётчик честный', () => {
    seed(0);
    const { container } = render(<ProfileCoachTab />);
    const chip = container.querySelector('[data-coach="section"][data-section="nutrition"]') as HTMLElement;
    expect(chip.getAttribute('data-on')).toBe('true');
    fireEvent.click(chip);
    expect(chip.getAttribute('data-on')).toBe('false');
    expect(container.querySelector('[data-coach="sections"]')?.textContent).toContain(
      `${COACH_SECTIONS.length - 1} из ${COACH_SECTIONS.length}`,
    );
    fireEvent.click(chip);
    expect(chip.getAttribute('data-on')).toBe('true');
  });

  it('«Снять все» оставляет предупреждение, «Выбрать все» возвращает выбор', () => {
    seed(0);
    const { container } = render(<ProfileCoachTab />);
    fireEvent.click(container.querySelector('[data-coach="select-none"]') as HTMLElement);
    expect(container.querySelectorAll('[data-coach="section"][data-on="true"]')).toHaveLength(0);
    expect(container.textContent).toContain('Выберите хотя бы один');
    fireEvent.click(container.querySelector('[data-coach="select-all"]') as HTMLElement);
    expect(container.querySelectorAll('[data-coach="section"][data-on="true"]')).toHaveLength(COACH_SECTIONS.length);
  });

  it('без обработчика навигации быстрые переходы не показываются (не мёртвые кнопки)', () => {
    seed(0);
    const { container } = render(<ProfileCoachTab />);
    expect(container.querySelector('[data-coach="section-link"]')).toBeNull();
    expect(container.querySelector('[data-coach="sections"]')?.textContent).not.toContain('Быстрый переход');
  });

  it('быстрый переход зовёт навигацию с реальным ключом раздела', () => {
    seed(0);
    const onNavigate = vi.fn();
    const { container } = render(<ProfileCoachTab onNavigate={onNavigate} />);
    fireEvent.click(container.querySelector('[data-coach="section-link"]') as HTMLElement);
    expect(onNavigate).toHaveBeenCalledWith('training');
  });

  it('выбор разделов применяется и к уже существующим атлетам', () => {
    seed(2);
    const { container } = render(<ProfileCoachTab />);
    fireEvent.click(container.querySelector('[data-coach="section"][data-section="nutrition"]') as HTMLElement);
    for (const a of readCoachState(localStorage).athletes) {
      expect(a.sections).not.toContain('nutrition');
      expect(a.sections).toHaveLength(COACH_SECTIONS.length - 1);
    }
    expect(athleteCards(container)[0].textContent).not.toContain('Питание');

    fireEvent.click(container.querySelector('[data-coach="select-none"]') as HTMLElement);
    expect(readCoachState(localStorage).athletes.every((a) => a.sections.length === 0)).toBe(true);

    fireEvent.click(container.querySelector('[data-coach="select-all"]') as HTMLElement);
    expect(readCoachState(localStorage).athletes.every((a) => a.sections.length === COACH_SECTIONS.length)).toBe(true);
    expect(athleteCards(container)[0].textContent).toContain('Питание');
  });

  it('редактор разделов конкретного атлета: меняет только его набор, не глобальные и не других', () => {
    seed(2);
    const { container } = render(<ProfileCoachTab />);
    const firstCard = athleteCards(container)[0];
    fireEvent.click(firstCard.querySelector('[data-coach="edit"]') as HTMLElement);

    const block = container.querySelector('[data-coach="athlete-sections"]') as HTMLElement;
    expect(block).not.toBeNull();
    expect(block.textContent).toContain('Разделы атлета');
    const chip = block.querySelector('[data-coach="athlete-section"][data-section="nutrition"]') as HTMLButtonElement;
    expect(chip.getAttribute('aria-pressed')).toBe('true');
    expect(chip.style.minHeight).toBe('44px');
    fireEvent.click(chip);
    expect(chip.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(container.querySelector('[data-coach="save"]') as HTMLElement);

    const st = readCoachState(localStorage);
    expect(st.sections).toContain('nutrition');
    expect(st.athletes.find((a) => a.id === 'a1')?.sections).not.toContain('nutrition');
    expect(st.athletes.find((a) => a.id === 'a2')?.sections).toContain('nutrition');
    expect(st.athletes.find((a) => a.id === 'a1')?.sections).toHaveLength(COACH_SECTIONS.length - 1);
    const cards = athleteCards(container);
    expect(cards[0].textContent).not.toContain('Питание');
    expect(cards[1].textContent).toContain('Питание');

    // Повторное открытие показывает сохранённый индивидуальный набор.
    fireEvent.click(cards[0].querySelector('[data-coach="edit"]') as HTMLElement);
    expect(
      container.querySelector('[data-coach="athlete-section"][data-section="nutrition"]')?.getAttribute('aria-pressed'),
    ).toBe('false');
  });

  it('подсказка говорит, что инструменты открываются отдельными экранами', () => {
    seed(0);
    const { container } = render(<ProfileCoachTab />);
    const hint = container.querySelector('[data-coach="corner-hint"]')?.textContent ?? '';
    expect(hint).toContain('отдельными экранами');
    expect(hint).not.toContain('внутри этого раздела');
  });
});

describe('атлеты', () => {
  it('добавление: карточка появляется, атлет становится активным, данные сохраняются', () => {
    seed(0);
    const { container } = render(<ProfileCoachTab />);
    fireEvent.change(container.querySelector('[data-coach="name"]') as HTMLInputElement, {
      target: { value: '  Иван  ' },
    });
    fireEvent.change(container.querySelector('[data-coach="age"]') as HTMLInputElement, { target: { value: '28' } });
    fireEvent.click(container.querySelector('[data-coach="save"]') as HTMLElement);

    const cards = athleteCards(container);
    expect(cards).toHaveLength(1);
    expect(cards[0].textContent).toContain('Иван');
    expect(cards[0].getAttribute('data-active')).toBe('true');
    const saved = readCoachState(localStorage);
    expect(saved.athletes[0]).toMatchObject({ name: 'Иван', age: 28 });
    expect(saved.activeAthleteId).toBe(saved.athletes[0].id);
    // форма очищена после сохранения
    expect((container.querySelector('[data-coach="name"]') as HTMLInputElement).value).toBe('');
  });

  it('пустое имя — ошибка, карточка не создаётся', () => {
    seed(0);
    const { container } = render(<ProfileCoachTab />);
    fireEvent.click(container.querySelector('[data-coach="save"]') as HTMLElement);
    expect(container.querySelector('[data-coach="error"]')?.textContent).toContain('Имя обязательно');
    expect(athleteCards(container)).toHaveLength(0);
  });

  it('количество атлетов не ограничено: 21-я карточка и форма на месте', () => {
    seed(21);
    const { container } = render(<ProfileCoachTab />);
    expect(athleteCards(container)).toHaveLength(21);
    expect(container.querySelector('[data-coach="limit"]')).toBeNull();
    expect(container.querySelector('[data-coach="form"]')).not.toBeNull();
    expect(container.querySelector('[data-coach="save"]')).not.toBeNull();
  });

  it('поиск фильтрует список по имени', () => {
    let s = setCoachEnabled(emptyCoachState(), true);
    s = addCoachAthlete(s, { name: 'Иван' }, { id: 'a1' }).state;
    s = addCoachAthlete(s, { name: 'Пётр' }, { id: 'a2' }).state;
    writeCoachState(localStorage, s);
    const { container } = render(<ProfileCoachTab />);
    fireEvent.change(container.querySelector('[data-coach="search"]') as HTMLInputElement, {
      target: { value: 'пётр' },
    });
    const cards = athleteCards(container);
    expect(cards).toHaveLength(1);
    expect(cards[0].textContent).toContain('Пётр');
  });

  it('переключение активного атлета', () => {
    seed(2);
    const { container } = render(<ProfileCoachTab />);
    // первый добавленный (a1) активен по умолчанию — переключаемся на второго
    const second = container.querySelector('[data-coach="athlete"][data-athlete-id="a2"]') as HTMLElement;
    fireEvent.click(second.querySelector('[data-coach="activate"]') as HTMLElement);
    expect(readCoachState(localStorage).activeAthleteId).toBe('a2');
    const activeAfter = container.querySelector('[data-coach="athlete"][data-athlete-id="a2"]') as HTMLElement;
    expect(activeAfter.getAttribute('data-active')).toBe('true');
    expect(container.querySelector('[data-coach="athlete"][data-athlete-id="a1"]')?.getAttribute('data-active')).toBe(
      'false',
    );
  });

  it('удаление требует подтверждения и сбрасывает активного', () => {
    seed(1);
    const { container } = render(<ProfileCoachTab />);
    const del = container.querySelector('[data-coach="delete"]') as HTMLElement;
    fireEvent.click(del);
    expect(readCoachState(localStorage).athletes).toHaveLength(1); // первый клик — только спрос
    expect(container.textContent).toContain('Точно удалить');
    fireEvent.click(container.querySelector('[data-coach="delete"]') as HTMLElement);
    expect(readCoachState(localStorage).athletes).toHaveLength(0);
    expect(readCoachState(localStorage).activeAthleteId).toBeNull();
    expect(athleteCards(container)).toHaveLength(0);
  });

  it('правка имени сохраняется в карточке и в пространстве данных (полоса не врёт)', () => {
    seed(1);
    // Пространство атлета уже существует: тренер входил в его данные.
    const sid = athleteSpaceId('a1');
    const reg = upsertSpace(emptyRegistry(), { id: sid, athleteId: 'a1', label: 'Атлет 1' }).registry;
    writeRegistryToStorage(reg);
    _resetDataSpaceCache();

    const { container } = render(<ProfileCoachTab />);
    fireEvent.click(container.querySelector('[data-coach="edit"]') as HTMLElement);
    fireEvent.change(container.querySelector('[data-coach="name"]') as HTMLInputElement, {
      target: { value: 'Иван П.' },
    });
    fireEvent.click(container.querySelector('[data-coach="save"]') as HTMLElement);
    expect((readCoachState(localStorage).athletes[0] as CoachAthlete).name).toBe('Иван П.');
    expect(container.textContent).toContain('Иван П.');
    // иначе полоса «Данные атлета» и «Сменить» показывали бы старое имя
    const space = readRegistryFromStorage().spaces.find((s) => s.id === sid);
    expect(space?.label).toBe('Иван П.');
    _resetDataSpaceCache();
  });

  it('переименование АКТИВНОГО атлета сразу меняет строку «Открыты данные»', () => {
    seed(1);
    const sid = athleteSpaceId('a1');
    const reg = upsertSpace(emptyRegistry(), { id: sid, athleteId: 'a1', label: 'Атлет 1' }).registry;
    writeRegistryToStorage({ ...reg, active: sid });
    _resetDataSpaceCache();

    const { container } = render(<ProfileCoachTab />);
    expect(container.querySelector('[data-coach="active"]')?.textContent).toContain('Атлет 1');
    fireEvent.click(container.querySelector('[data-coach="edit"]') as HTMLElement);
    fireEvent.change(container.querySelector('[data-coach="name"]') as HTMLInputElement, {
      target: { value: 'Иван П.' },
    });
    fireEvent.click(container.querySelector('[data-coach="save"]') as HTMLElement);
    const text = container.querySelector('[data-coach="active"]')?.textContent ?? '';
    expect(text).toContain('Иван П.');
    expect(text).not.toContain('Атлет 1');
    _resetDataSpaceCache();
  });

  it('переименование не создаёт пространство атлета, который ни разу не входил', () => {
    seed(1);
    const { container } = render(<ProfileCoachTab />);
    fireEvent.click(container.querySelector('[data-coach="edit"]') as HTMLElement);
    fireEvent.change(container.querySelector('[data-coach="name"]') as HTMLInputElement, { target: { value: 'Пётр' } });
    fireEvent.click(container.querySelector('[data-coach="save"]') as HTMLElement);
    // запись пространства = «его данные существуют»: выдумывать её нельзя
    expect(readRegistryFromStorage().spaces.filter((s) => s.id !== HOME_SPACE_ID)).toHaveLength(0);
  });

  it('в подтверждении удаления сказано, что заметки/задачи/журнал остаются, а данные — отдельная кнопка', () => {
    seed(1);
    const { container } = render(<ProfileCoachTab />);
    fireEvent.click(container.querySelector('[data-coach="delete"]') as HTMLElement);
    const hint = container.querySelector('[data-coach="delete-hint"]')?.textContent ?? '';
    expect(hint).toContain('только карточку');
    expect(hint).toContain('записи журнала');
    expect(hint).toContain('Удалить и его данные');
  });

  it('в подтверждении сказано, что данные уйдут и из облака, а телефон атлета потеряет доступ', () => {
    seed(1);
    const { container } = render(<ProfileCoachTab />);
    fireEvent.click(container.querySelector('[data-coach="delete"]') as HTMLElement);
    const hint = container.querySelector('[data-coach="delete-cloud-hint"]')?.textContent ?? '';
    // Без этого тренер не знает, что удаление дойдёт и до телефона атлета.
    expect(hint).toContain('из облака');
    expect(hint).toContain('потеряет');
    expect(hint).toContain('следующей синхронизации');
  });

  it('подтверждение показывает измеренный объём, а не выдуманный', () => {
    seed(1);
    const sid = athleteSpaceId('a1');
    localStorage.setItem(`${ATHLETE_SPACE_PREFIX}${sid}__he_profile_v2`, 'x'.repeat(2048));
    const { container } = render(<ProfileCoachTab />);
    fireEvent.click(container.querySelector('[data-coach="delete"]') as HTMLElement);
    const hint = container.querySelector('[data-coach="delete-hint"]')?.textContent ?? '';
    // 2048 символов профиля — это ровно 2,0 КБ текста; размер берём из хранилища
    expect(hint).toContain('2,0 КБ');
    expect(hint).toContain('настроек и планов');
  });

  it('кнопка «Удалить и его данные» есть, только если у атлета есть свои данные (в памяти или в базе)', async () => {
    seed(1);
    const first = render(<ProfileCoachTab />);
    fireEvent.click(first.container.querySelector('[data-coach="delete"]') as HTMLElement);
    // Пока объём неизвестен, кнопка видна: у атлета могут быть записи ТОЛЬКО
    // в базе IndexedDB (дневники тренировок, анализы), и спрятать кнопку значит
    // сделать эти данные неудаляемыми. Как только выяснили, что пусто — убираем.
    // Динамический импорт core/db в загруженном прогоне может занять >1с —
    // даём запас, чтобы не ловить ложный «кнопка ещё не исчезла».
    await waitFor(() => expect(first.container.querySelector('[data-coach="delete-with-data"]')).toBeNull(), {
      timeout: 5000,
    });
    cleanup();

    // имитируем «атлет вошёл»: его пространство содержит собственный профиль
    const sid = athleteSpaceId('a1');
    localStorage.setItem(`${ATHLETE_SPACE_PREFIX}${sid}__he_profile_v2`, '{"name":"Иван"}');

    const second = render(<ProfileCoachTab />);
    fireEvent.click(second.container.querySelector('[data-coach="delete"]') as HTMLElement);
    const btn = second.container.querySelector('[data-coach="delete-with-data"]');
    expect(btn).not.toBeNull();
    // в самой кнопке цифры нет: объём пишем в подсказке, где он посчитан честно
    expect(btn?.textContent).toBe('Удалить и его данные');
  });

  it('«Удалить и его данные» стирает данные атлета, но не трогает профиль тренера', () => {
    seed(1);
    localStorage.setItem('he_profile_v2', '{"name":"Тренер"}');
    const sid = athleteSpaceId('a1');
    localStorage.setItem(`${ATHLETE_SPACE_PREFIX}${sid}__he_profile_v2`, '{"name":"Иван"}');
    // синхронизация зарегистрирована — удаление должно унести и облачную копию
    const purged: string[][] = [];
    setSpacePurgeHandler((ids) => {
      purged.push([...ids]);
    });

    const { container } = render(<ProfileCoachTab />);
    fireEvent.click(container.querySelector('[data-coach="delete"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-coach="delete-with-data"]') as HTMLElement);

    expect(readCoachState(localStorage).athletes).toHaveLength(0);
    expect(localStorage.getItem(`${ATHLETE_SPACE_PREFIX}${sid}__he_profile_v2`)).toBeNull();
    expect(localStorage.getItem('he_profile_v2')).toBe('{"name":"Тренер"}');
    expect(purged.flat()).toContain(sid);
  });

  it('обычное удаление убирает из реестра ПУСТОЕ пространство атлета', async () => {
    seed(1);
    // Атлет заходил в приложение, но ничего не записал
    const sid = athleteSpaceId('a1');
    writeRegistryToStorage(upsertSpace(emptyRegistry(), { id: sid, athleteId: 'a1', label: 'Атлет 1' }).registry);
    const { container } = render(<ProfileCoachTab />);
    fireEvent.click(container.querySelector('[data-coach="delete"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-coach="delete"]') as HTMLElement);
    // запись уходит только после того, как доказано, что пусто и в базе тоже
    await waitFor(() => expect(readRegistryFromStorage().spaces.some((s) => s.id === sid)).toBe(false), {
      timeout: 5000,
    });
  });

  it('атлет с записями ТОЛЬКО в базе сохраняет запись пространства и попадает в «Данные без карточки»', async () => {
    seed(1);
    const sid = athleteSpaceId('a1');
    writeRegistryToStorage(upsertSpace(emptyRegistry(), { id: sid, athleteId: 'a1', label: 'Атлет 1' }).registry);
    // в localStorage пусто, а в его базе — три записи (дневник/анализы)
    dbCounts.counts[sid] = 3;

    const { container } = render(<ProfileCoachTab />);
    fireEvent.click(container.querySelector('[data-coach="delete"]') as HTMLElement);
    // объём в базе — единственное доказательство, что данные есть
    await waitFor(
      () => expect(container.querySelector('[data-coach="delete-hint"]')?.textContent).toContain('3 записи'),
      { timeout: 5000 },
    );
    fireEvent.click(container.querySelector('[data-coach="delete"]') as HTMLElement);
    await waitFor(() => expect(readCoachState(localStorage).athletes).toHaveLength(0), { timeout: 5000 });

    // карточки нет, но запись реестра обязана остаться: иначе база осиротеет
    expect(readRegistryFromStorage().spaces.some((s) => s.id === sid)).toBe(true);
    // и данные видны как висящие, а не «потерялись»
    await waitFor(() => expect(container.querySelector('[data-coach="orphan"]')).not.toBeNull(), { timeout: 5000 });
    delete dbCounts.counts[sid];
  });

  it('обычное удаление НЕ выбрасывает запись пространства, в котором есть данные', () => {
    seed(1);
    const sid = athleteSpaceId('a1');
    writeRegistryToStorage(upsertSpace(emptyRegistry(), { id: sid, athleteId: 'a1', label: 'Атлет 1' }).registry);
    localStorage.setItem(`${ATHLETE_SPACE_PREFIX}${sid}__he_profile_v2`, '{"name":"Иван"}');
    const { container } = render(<ProfileCoachTab />);
    fireEvent.click(container.querySelector('[data-coach="delete"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-coach="delete"]') as HTMLElement);
    // данные остались — значит запись должна остаться, иначе до них не добраться
    expect(readRegistryFromStorage().spaces.some((s) => s.id === sid)).toBe(true);
    expect(localStorage.getItem(`${ATHLETE_SPACE_PREFIX}${sid}__he_profile_v2`)).toBe('{"name":"Иван"}');
  });

  it('в карточке видно факты о данных атлета: есть ли данные и когда открывали', () => {
    seed(1);
    const sid = athleteSpaceId('a1');
    let reg = upsertSpace(emptyRegistry(), { id: sid, athleteId: 'a1', label: 'Атлет 1' }).registry;
    reg = touchSpaceOpened(reg, sid, '2026-11-03T09:00:00.000Z');
    writeRegistryToStorage(reg);
    localStorage.setItem(`${ATHLETE_SPACE_PREFIX}${sid}__he_profile_v2`, 'x'.repeat(2048));

    const { container } = render(<ProfileCoachTab />);
    const facts = container.querySelector('[data-coach="space-facts"]')?.textContent ?? '';
    expect(facts).toContain('свои данные: есть');
    expect(facts).toContain('открывался 03.11.26');
    // Объём не показываем: дневники и анализы лежат в IndexedDB, и размер только
    // по localStorage был бы занижен в разы — это было бы враньём о масштабе.
    expect(facts).not.toMatch(/КБ|МБ|записей/);
    // и никаких оценок «мало/пора заниматься» — только факты
    expect(facts).not.toMatch(/мало|пора|отстаёт|норма/i);
  });

  it('о пустом пространстве карточка не выдумывает данных: только «открывался»', () => {
    seed(1);
    const sid = athleteSpaceId('a1');
    let reg = upsertSpace(emptyRegistry(), { id: sid, athleteId: 'a1', label: 'Атлет 1' }).registry;
    reg = touchSpaceOpened(reg, sid, '2026-11-03T09:00:00.000Z');
    writeRegistryToStorage(reg);

    const { container } = render(<ProfileCoachTab />);
    const facts = container.querySelector('[data-coach="space-facts"]')?.textContent ?? '';
    expect(facts).toBe('открывался 03.11.26');
    expect(facts).not.toContain('свои данные');
  });

  it('граница режима сказана честно: черновики раздельные, а вкладка видна тому, кто держит телефон', () => {
    seed(1);
    const { container } = render(<ProfileCoachTab />);
    const text = container.querySelector('[data-coach="boundary"]')?.textContent ?? '';
    // то, что режим НЕ обещает, должно быть написано, а не подразумеваться
    expect(text).toContain('черновики');
    expect(text).toContain('IndexedDB');
    expect(text).toContain('кто держит телефон');
    expect(text).toContain('аккаунтов');
    // и то, что уже есть: у атлета свой телефон по коду, но только своё пространство
    expect(text).toContain('Телефон атлета');
    expect(text).toContain('только своё пространство');
  });

  it('«Войти в его данные» записывает пространство атлета и перезагружает приложение', () => {
    seed(1);
    const reload = vi.fn();
    const originalReload = window.location.reload;
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...window.location, reload },
    });

    const { container } = render(<ProfileCoachTab />);
    fireEvent.click(container.querySelector('[data-coach="enter-space"]') as HTMLElement);

    const reg = JSON.parse(localStorage.getItem(DATA_SPACE_KEY) as string);
    expect(reg.active).toBe(athleteSpaceId('a1'));
    const space = reg.spaces.find((s: { athleteId: string }) => s.athleteId === 'a1');
    expect(space).toBeTruthy();
    // Имя из карточки уходит в пространство: профиль атлета не будет пустым.
    expect(space.seed.name).toBe('Атлет 1');
    expect(reload).toHaveBeenCalled();

    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...window.location, reload: originalReload },
    });
  });

  it('выключение режима в данных атлета возвращает в свои данные, а не оставляет чужие', () => {
    seed(1);
    // Открыт профиль атлета: без возврата полоса «Данные атлета» исчезнет,
    // и его дневники будут выглядеть как данные тренера.
    const sid = athleteSpaceId('a1');
    const reg = upsertSpace(emptyRegistry(), { id: sid, athleteId: 'a1', label: 'Атлет 1' }).registry;
    writeRegistryToStorage({ ...reg, active: sid });
    _resetDataSpaceCache();

    const reload = vi.fn();
    const originalReload = window.location.reload;
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...window.location, reload },
    });

    const { container } = render(<ProfileCoachTab />);
    fireEvent.click(container.querySelector('[data-coach="toggle"]') as HTMLElement);

    const after = JSON.parse(localStorage.getItem(DATA_SPACE_KEY) as string);
    expect(after.active).toBe(HOME_SPACE_ID);
    expect(reload).toHaveBeenCalled();

    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...window.location, reload: originalReload },
    });
    _resetDataSpaceCache();
  });

  it('строка статуса говорит, чьи данные ОТКРЫТЫ, а не кто выбран в списке', () => {
    const at = '2026-01-01T00:00:00.000Z';
    // дома: «Открыты ваши данные», и выбранный атлет подписан отдельно
    seed(2);
    const home = render(<ProfileCoachTab />);
    const homeText = home.container.querySelector('[data-coach="active"]')?.textContent ?? '';
    expect(homeText).toContain('Открыты ваши данные');
    expect(homeText).toContain('выбран');
    cleanup();

    // в пространстве атлета: «Открыты данные: <имя>», без «выбран»
    const sid = athleteSpaceId('a1');
    const reg = upsertSpace(emptyRegistry(), { id: sid, athleteId: 'a1', label: 'Атлет 1' }).registry;
    writeRegistryToStorage({ ...reg, active: sid });
    _resetDataSpaceCache();
    const inSpace = render(<ProfileCoachTab />);
    const spaceText = inSpace.container.querySelector('[data-coach="active"]')?.textContent ?? '';
    expect(spaceText).toContain('Открыты данные:');
    expect(spaceText).toContain('Атлет 1');
    expect(spaceText).not.toContain('выбран');
    _resetDataSpaceCache();
  });

  it('переход к заметкам и задачам атлета передаёт id и цель', () => {
    seed(1);
    const onOpenAthlete = vi.fn();
    const { container } = render(<ProfileCoachTab onOpenAthlete={onOpenAthlete} />);
    fireEvent.click(container.querySelector('[data-coach="open-notes"]') as HTMLElement);
    expect(onOpenAthlete).toHaveBeenLastCalledWith('a1', 'notes');
    fireEvent.click(container.querySelector('[data-coach="open-planner"]') as HTMLElement);
    expect(onOpenAthlete).toHaveBeenLastCalledWith('a1', 'planner');
    fireEvent.click(container.querySelector('[data-coach="open-log"]') as HTMLElement);
    expect(onOpenAthlete).toHaveBeenLastCalledWith('a1', 'log');
  });

  it('без обработчика переходов кнопки не показываются (не мёртвые кнопки)', () => {
    seed(1);
    const { container } = render(<ProfileCoachTab />);
    expect(container.querySelector('[data-coach="open-notes"]')).toBeNull();
    expect(container.querySelector('[data-coach="open-planner"]')).toBeNull();
    expect(container.querySelector('[data-coach="open-log"]')).toBeNull();
  });
});

describe('забыть всех атлетов', () => {
  it('первый клик только спрашивает: данные на месте', () => {
    seed(1);
    const sid = athleteSpaceId('a1');
    writeRegistryToStorage(upsertSpace(emptyRegistry(), { id: sid, athleteId: 'a1', label: 'Атлет 1' }).registry);
    localStorage.setItem(toPhysicalKey(sid, 'he_profile_v2'), '{"name":"Иван"}');

    const { container } = render(<ProfileCoachTab />);
    fireEvent.click(container.querySelector('[data-coach="forget-all"]') as HTMLElement);

    expect(container.querySelector('[data-coach="forget-all"]')?.textContent).toContain('Точно забыть');
    expect(readCoachState(localStorage).athletes).toHaveLength(1);
    expect(localStorage.getItem(toPhysicalKey(sid, 'he_profile_v2'))).toBe('{"name":"Иван"}');
  });

  it('подтверждение удаляет данные и карточки атлетов, свои данные и записи тренера — тоже его', async () => {
    seed(1);
    const sid = athleteSpaceId('a1');
    writeRegistryToStorage(upsertSpace(emptyRegistry(), { id: sid, athleteId: 'a1', label: 'Атлет 1' }).registry);
    localStorage.setItem('he_profile_v2', '{"name":"Тренер"}');
    localStorage.setItem(toPhysicalKey(sid, 'he_profile_v2'), '{"name":"Иван"}');
    localStorage.setItem(
      COACH_NOTES_KEY,
      JSON.stringify({ version: 1, items: [{ id: 'n1', title: 'Колено', athleteId: 'a1' }] }),
    );
    expect(readCoachNotes(localStorage).items).toHaveLength(1);

    // синхронизация: облачные копии всех атлетов тоже должны уйти
    const purged: string[][] = [];
    setSpacePurgeHandler((ids) => {
      purged.push([...ids]);
    });

    const { container } = render(<ProfileCoachTab />);
    fireEvent.click(container.querySelector('[data-coach="forget-all"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-coach="forget-all"]') as HTMLElement);

    // Удаление включает динамические импорты notifications/native-bridge — под нагрузкой
    // параллельных воркеров даём запас больше дефолтной секунды waitFor.
    await waitFor(() => expect(readCoachState(localStorage).athletes).toHaveLength(0), { timeout: 5000 });
    // данные атлета и запись его пространства ушли
    expect(localStorage.getItem(toPhysicalKey(sid, 'he_profile_v2'))).toBeNull();
    expect(readRegistryFromStorage().spaces.filter((s) => s.id !== HOME_SPACE_ID)).toHaveLength(0);
    expect(purged.flat()).toContain(sid);
    // заметки и журнал относились к людям, которых больше нет
    expect(readCoachNotes(localStorage).items).toHaveLength(0);
    // собственные данные тренера остались: это не полный сброс приложения
    expect(localStorage.getItem('he_profile_v2')).toBe('{"name":"Тренер"}');
    // режим не выключился сам — тренер может продолжить работу
    expect(readCoachState(localStorage).enabled).toBe(true);
    // и человек видит, что операция состоялась, а не пустое место вместо блока
    expect(container.querySelector('[data-coach="forget-all-done"]')).not.toBeNull();
  });

  it('сбой удаления базы не теряет ключи атлета и реестр, записи тренера восстановлены', async () => {
    seed(1);
    const sid = athleteSpaceId('a1');
    writeRegistryToStorage(upsertSpace(emptyRegistry(), { id: sid, athleteId: 'a1', label: 'Атлет 1' }).registry);
    localStorage.setItem(toPhysicalKey(sid, 'he_profile_v2'), '{"name":"Иван"}');
    localStorage.setItem(
      COACH_NOTES_KEY,
      JSON.stringify({ version: 1, items: [{ id: 'n1', title: 'Колено', athleteId: 'a1' }] }),
    );
    const purged: string[][] = [];
    setSpacePurgeHandler((ids) => {
      purged.push([...ids]);
    });
    dbCounts.deleteFail = new Error('deleteDatabase blocked');

    const { container } = render(<ProfileCoachTab />);
    fireEvent.click(container.querySelector('[data-coach="forget-all"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-coach="forget-all"]') as HTMLElement);

    await waitFor(
      () =>
        expect(container.querySelector('[data-coach="forget-all-error"]')?.textContent).toContain(
          'Не удалось завершить удаление',
        ),
      { timeout: 5000 },
    );
    expect(container.querySelector('[data-coach="forget-all-done"]')).toBeNull();
    // Пространство и его ключи на месте, реестр не тронут.
    expect(localStorage.getItem(toPhysicalKey(sid, 'he_profile_v2'))).toBe('{"name":"Иван"}');
    expect(readRegistryFromStorage().spaces.some((s) => s.id === sid)).toBe(true);
    // Записи тренера восстановлены после отката.
    expect(readCoachNotes(localStorage).items).toHaveLength(1);
    expect(readCoachState(localStorage).athletes).toHaveLength(1);
    expect(purged).toHaveLength(0);
  });

  it('«Оставить» после вопроса ничего не удаляет', () => {
    seed(1);
    const sid = athleteSpaceId('a1');
    writeRegistryToStorage(upsertSpace(emptyRegistry(), { id: sid, athleteId: 'a1', label: 'Атлет 1' }).registry);
    const { container } = render(<ProfileCoachTab />);
    fireEvent.click(container.querySelector('[data-coach="forget-all"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-coach="forget-all-cancel"]') as HTMLElement);
    expect(readCoachState(localStorage).athletes).toHaveLength(1);
    expect(readRegistryFromStorage().spaces.some((s) => s.id === sid)).toBe(true);
  });

  it('удаляет библиотеки программ и назначений: имён атлетов в них не остаётся', async () => {
    seed(1);
    const builtProgram = addCoachProgram(
      emptyCoachPrograms(),
      {
        name: 'База Ивана',
        bundle: {
          app: 'bodybuildhealth',
          kind: 'coach-program',
          version: 1,
          createdAt: '',
          keys: { he_pl_macro: JSON.stringify({ v: 7, b: ['жим'], t: 12 }) },
        },
        sourceLabel: 'Иван',
      },
      { id: 'p1', now: '2026-11-05T10:00:00.000Z' },
    );
    writeCoachPrograms(localStorage, builtProgram.store);
    const builtAssignment = addCoachAssignment(
      emptyCoachAssignments(),
      {
        name: 'Рацион Ивана',
        bundle: {
          app: 'bodybuildhealth',
          kind: 'coach-assignment',
          version: 1,
          assignmentKind: 'nutrition',
          createdAt: '',
          keys: { he_saved_nutrition_plans: '[]' },
        },
        sourceLabel: 'Иван',
      },
      { id: 'as1', now: '2026-11-05T10:00:00.000Z' },
    );
    expect(builtAssignment.error).toBeNull();
    writeCoachAssignments(localStorage, builtAssignment.store);
    expect(localStorage.getItem(COACH_PROGRAMS_KEY)).toContain('Иван');
    expect(localStorage.getItem(COACH_ASSIGNMENTS_KEY)).toContain('Иван');

    const { container } = render(<ProfileCoachTab />);
    expect(container.querySelectorAll('[data-coach="program"]')).toHaveLength(1);
    fireEvent.click(container.querySelector('[data-coach="forget-all"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-coach="forget-all"]') as HTMLElement);
    await waitFor(() => expect(container.querySelector('[data-coach="forget-all-done"]')).not.toBeNull(), {
      timeout: 5000,
    });

    expect(readCoachPrograms(localStorage).items).toHaveLength(0);
    expect(readCoachAssignments(localStorage).items).toHaveLength(0);
    expect(localStorage.getItem(COACH_PROGRAMS_KEY) ?? '').not.toContain('Иван');
    expect(localStorage.getItem(COACH_ASSIGNMENTS_KEY) ?? '').not.toContain('Иван');
    expect(container.querySelectorAll('[data-coach="program"]')).toHaveLength(0);
    expect(container.textContent).not.toContain('База Ивана');
    expect(container.textContent).not.toContain('Рацион Ивана');
  });

  it('сбой после очистки библиотек восстанавливает шаблоны и не трогает пространства атлетов', async () => {
    seed(1);
    const sid = athleteSpaceId('a1');
    writeRegistryToStorage(upsertSpace(emptyRegistry(), { id: sid, athleteId: 'a1', label: 'Иван' }).registry);
    localStorage.setItem(toPhysicalKey(sid, 'he_profile_v2'), '{"name":"Иван"}');
    const builtProgram = addCoachProgram(
      emptyCoachPrograms(),
      {
        name: 'База Ивана',
        bundle: {
          app: 'bodybuildhealth',
          kind: 'coach-program',
          version: 1,
          createdAt: '',
          keys: { he_pl_macro: JSON.stringify({ v: 7, b: ['жим'], t: 12 }) },
        },
        sourceLabel: 'Иван',
      },
      { id: 'p1', now: '2026-11-05T10:00:00.000Z' },
    );
    writeCoachPrograms(localStorage, builtProgram.store);
    const builtAssignment = addCoachAssignment(
      emptyCoachAssignments(),
      {
        name: 'Рацион Ивана',
        bundle: {
          app: 'bodybuildhealth',
          kind: 'coach-assignment',
          version: 1,
          assignmentKind: 'nutrition',
          createdAt: '',
          keys: { he_saved_nutrition_plans: '[]' },
        },
        sourceLabel: 'Иван',
      },
      { id: 'as1', now: '2026-11-05T10:00:00.000Z' },
    );
    writeCoachAssignments(localStorage, builtAssignment.store);
    const programsRaw = localStorage.getItem(COACH_PROGRAMS_KEY);
    const assignmentsRaw = localStorage.getItem(COACH_ASSIGNMENTS_KEY);

    const { container } = render(<ProfileCoachTab />);
    fireEvent.click(container.querySelector('[data-coach="forget-all"]') as HTMLElement);
    const real = window.localStorage;
    const fake = {
      getItem: (key: string) => real.getItem(key),
      setItem: (key: string, value: string) => {
        if (key === COACH_STORE_KEY) throw new Error('QuotaExceededError');
        real.setItem(key, value);
      },
      removeItem: (key: string) => real.removeItem(key),
      clear: () => real.clear(),
      key: (i: number) => real.key(i),
      get length() {
        return real.length;
      },
    } as unknown as Storage;
    const spy = vi.spyOn(globalThis, 'localStorage', 'get').mockReturnValue(fake);
    try {
      fireEvent.click(container.querySelector('[data-coach="forget-all"]') as HTMLElement);
      await waitFor(
        () =>
          expect(container.querySelector('[data-coach="forget-all-error"]')?.textContent).toContain('Не хватило места'),
        { timeout: 5000 },
      );
      expect(container.querySelector('[data-coach="forget-all-done"]')).toBeNull();
    } finally {
      spy.mockRestore();
    }
    // Откат вернул библиотеки как было, атлет и его данные на месте.
    expect(localStorage.getItem(COACH_PROGRAMS_KEY)).toBe(programsRaw);
    expect(localStorage.getItem(COACH_ASSIGNMENTS_KEY)).toBe(assignmentsRaw);
    expect(readCoachPrograms(localStorage).items[0]?.name).toBe('База Ивана');
    expect(readCoachAssignments(localStorage).items[0]?.name).toBe('Рацион Ивана');
    expect(readCoachState(localStorage).athletes).toHaveLength(1);
    expect(localStorage.getItem(toPhysicalKey(sid, 'he_profile_v2'))).toBe('{"name":"Иван"}');
    expect(readRegistryFromStorage().spaces.some((s) => s.id === sid)).toBe(true);
    expect(container.querySelectorAll('[data-coach="program"]')).toHaveLength(1);
  });

  it('чистит назначения анализов и отзывает токены удалённых пространств', async () => {
    seed(1);
    const sid = athleteSpaceId('a1');
    writeRegistryToStorage(upsertSpace(emptyRegistry(), { id: sid, athleteId: 'a1', label: 'Атлет 1' }).registry);
    ensureSpaceToken(sid, {
      token: 'tk_' + '7'.repeat(48),
      role: 'coach',
      migratedAt: '2026-11-06T10:00:00.000Z',
    });
    writeCoachLabOrders(localStorage, {
      version: 1,
      items: [
        {
          id: 'l1',
          athleteId: 'a1',
          markers: [{ code: 'ALT', name: 'АЛТ' }],
          dueDate: '',
          comment: '',
          createdAt: '2026-11-05T10:00:00.000Z',
          updatedAt: '2026-11-05T10:00:00.000Z',
          doneAt: null,
        },
      ],
    });
    expect(readCoachLabOrders(localStorage).items).toHaveLength(1);
    expect(spaceTokenRecord(sid)?.revokedAt).toBeFalsy();

    const { container } = render(<ProfileCoachTab />);
    fireEvent.click(container.querySelector('[data-coach="forget-all"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-coach="forget-all"]') as HTMLElement);
    await waitFor(() => expect(container.querySelector('[data-coach="forget-all-done"]')).not.toBeNull(), {
      timeout: 5000,
    });
    expect(readCoachLabOrders(localStorage).items).toHaveLength(0);
    expect(spaceTokenRecord(sid)?.revokedAt).toBeTruthy();
  });
});

describe('данные без карточки', () => {
  /** Пространство атлета, карточки которого в списке тренера уже нет. */
  const makeOrphan = (athleteId: string, label: string, opts: { active?: boolean } = {}) => {
    const sid = athleteSpaceId(athleteId);
    const reg = upsertSpace(emptyRegistry(), { id: sid, athleteId, label }).registry;
    writeRegistryToStorage({ ...reg, active: opts.active ? sid : HOME_SPACE_ID });
    _resetDataSpaceCache();
    return sid;
  };

  it('висящие данные видны отдельным блоком, а не теряются после удаления карточки', () => {
    seed(1);
    makeOrphan('a9', 'Без карточки');
    localStorage.setItem(toPhysicalKey(athleteSpaceId('a9'), 'he_profile_v2'), '{"name":"Пётр"}');

    const { container } = render(<ProfileCoachTab />);
    const box = container.querySelector('[data-coach="orphans"]');
    expect(box).not.toBeNull();
    const rows = container.querySelectorAll('[data-coach="orphan"]');
    expect(rows).toHaveLength(1);
    expect(rows[0].textContent).toContain('Без карточки');
    // факты — только проверяемое: ключи есть, а не «сколько всего»
    expect(rows[0].querySelector('[data-coach="orphan-facts"]')?.textContent).toContain('свои данные: есть');
    // и прямо сказано, почему это важно: новая карточка = новое пространство
    expect(container.querySelector('[data-coach="orphans-hint"]')?.textContent).toContain('новое');
  });

  it('подключённое к тренеру пространство — не «данные без карточки» и не в «забыть всех»', () => {
    seed(1);
    // Своё пространство с карточкой + чужое, к которому телефон подключился по коду:
    // у подключённого карточки нет никогда, но стирать его «забыть всех» нельзя.
    const own = athleteSpaceId('a1');
    const joined = athleteSpaceId('a2');
    let reg = upsertSpace(emptyRegistry(), { id: own, athleteId: 'a1', label: 'Атлет 1' }).registry;
    reg = upsertSpace(reg, { id: joined, athleteId: null, label: 'Данные тренера' }).registry;
    writeRegistryToStorage({ ...reg, active: HOME_SPACE_ID });
    _resetDataSpaceCache();
    ensureSpaceToken(joined, {
      token: 'tk_' + '5'.repeat(48),
      role: 'athlete',
      migratedAt: '2026-11-06T10:00:00.000Z',
    });

    const { container } = render(<ProfileCoachTab />);
    // Не сирота: «Удалить данные» здесь стёрло бы чужую облачную копию.
    expect(container.querySelector('[data-coach="orphans"]')).toBeNull();
    // И в счётчике «забыть всех» только своё пространство.
    expect(container.querySelector('[data-coach="forget-all-hint"]')?.textContent).toContain('(1');
  });

  it('пространство с живой карточкой в этот блок не попадает', () => {
    seed(1);
    const sid = athleteSpaceId('a1');
    const reg = upsertSpace(emptyRegistry(), { id: sid, athleteId: 'a1', label: 'Атлет 1' }).registry;
    writeRegistryToStorage(reg);
    _resetDataSpaceCache();

    const { container } = render(<ProfileCoachTab />);
    expect(container.querySelector('[data-coach="orphans"]')).toBeNull();
  });

  it('«Открыть данные» переключает приложение в это пространство', () => {
    seed(1);
    const sid = makeOrphan('a9', 'Без карточки');
    const reload = vi.fn();
    const originalReload = window.location.reload;
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...window.location, reload },
    });

    const { container } = render(<ProfileCoachTab />);
    fireEvent.click(container.querySelector('[data-coach="orphan-open"]') as HTMLElement);
    expect(readRegistryFromStorage().active).toBe(sid);
    expect(reload).toHaveBeenCalled();

    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...window.location, reload: originalReload },
    });
  });

  it('«Удалить данные» — два шага, и удаляет не только карточку реестра', () => {
    seed(1);
    const sid = makeOrphan('a9', 'Без карточки');
    localStorage.setItem(toPhysicalKey(sid, 'he_profile_v2'), '{"name":"Пётр"}');

    const { container } = render(<ProfileCoachTab />);
    fireEvent.click(container.querySelector('[data-coach="orphan-delete"]') as HTMLElement);
    // первый клик только спрашивает: данные атлета стереть случайно нельзя
    expect(container.querySelector('[data-coach="orphan-delete-confirm"]')).not.toBeNull();
    expect(readRegistryFromStorage().spaces.some((s) => s.id === sid)).toBe(true);
    expect(localStorage.getItem(toPhysicalKey(sid, 'he_profile_v2'))).not.toBeNull();

    fireEvent.click(container.querySelector('[data-coach="orphan-delete-confirm"]') as HTMLElement);
    expect(readRegistryFromStorage().spaces.some((s) => s.id === sid)).toBe(false);
    expect(localStorage.getItem(toPhysicalKey(sid, 'he_profile_v2'))).toBeNull();
    expect(container.querySelector('[data-coach="orphans"]')).toBeNull();
  });

  it('«Оставить» возвращает блок в исходное состояние и ничего не удаляет', () => {
    seed(1);
    const sid = makeOrphan('a9', 'Без карточки');
    const { container } = render(<ProfileCoachTab />);
    fireEvent.click(container.querySelector('[data-coach="orphan-delete"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-coach="orphan-delete-cancel"]') as HTMLElement);
    expect(container.querySelector('[data-coach="orphan-delete-confirm"]')).toBeNull();
    expect(readRegistryFromStorage().spaces.some((s) => s.id === sid)).toBe(true);
  });
});

describe('базы на диске', () => {
  it('до нажатия ничего не спрашиваем — проверка только по просьбе', () => {
    seed(1);
    const { container } = render(<ProfileCoachTab />);
    expect(container.querySelector('[data-coach="disk-scan"]')).not.toBeNull();
    expect(container.querySelector('[data-coach="disk-scan-run"]')).not.toBeNull();
    // результата нет: список баз не запрашивали
    expect(container.querySelector('[data-coach="disk-scan-clean"]')).toBeNull();
    expect(container.querySelector('[data-coach="disk-orphan"]')).toBeNull();
  });

  it('база без записи в реестре видна и удаляется в два шага', async () => {
    seed(1);
    const zombie = athleteSpaceId('zombie');
    dbCounts.disks = [HOME_SPACE_ID, zombie];

    const { container } = render(<ProfileCoachTab />);
    fireEvent.click(container.querySelector('[data-coach="disk-scan-run"]') as HTMLElement);

    await waitFor(() => expect(container.querySelector('[data-coach="disk-orphan"]')).not.toBeNull());
    const row = container.querySelector('[data-coach="disk-orphan"]') as HTMLElement;
    expect(row.getAttribute('data-space-id')).toBe(zombie);

    fireEvent.click(container.querySelector('[data-coach="disk-orphan-delete"]') as HTMLElement);
    expect(container.querySelector('[data-coach="disk-orphan-confirm"]')).not.toBeNull();

    fireEvent.click(container.querySelector('[data-coach="disk-orphan-confirm"]') as HTMLElement);
    expect(container.querySelector('[data-coach="disk-orphan"]')).toBeNull();
    expect(container.querySelector('[data-coach="disk-scan-clean"]')).not.toBeNull();
  });

  it('пространства из реестра и домашняя база не считаются лишними', async () => {
    seed(1);
    const sid = athleteSpaceId('a1');
    writeRegistryToStorage(upsertSpace(emptyRegistry(), { id: sid, athleteId: 'a1', label: 'Атлет 1' }).registry);
    dbCounts.disks = [HOME_SPACE_ID, sid];

    const { container } = render(<ProfileCoachTab />);
    fireEvent.click(container.querySelector('[data-coach="disk-scan-run"]') as HTMLElement);

    await waitFor(() => expect(container.querySelector('[data-coach="disk-scan-clean"]')).not.toBeNull());
    expect(container.querySelector('[data-coach="disk-orphan"]')).toBeNull();
  });

  it('если среда не даёт список баз — это сказано прямо, а не «всё чисто»', async () => {
    seed(1);
    dbCounts.disks = null;

    const { container } = render(<ProfileCoachTab />);
    fireEvent.click(container.querySelector('[data-coach="disk-scan-run"]') as HTMLElement);

    await waitFor(() => expect(container.querySelector('[data-coach="disk-scan-unavailable"]')).not.toBeNull());
    expect(container.querySelector('[data-coach="disk-scan-clean"]')).toBeNull();
  });
});
describe('карточка v2: статусы, группа, метки, контакт', () => {
  it('архив скрыт по умолчанию, но открывается переключателем и возвращается', () => {
    let s = seed(2);
    s = setCoachAthleteStatus(s, 'a2', 'archived');
    writeCoachState(localStorage, s);

    const { container } = render(<ProfileCoachTab />);
    // По умолчанию в списке только «в работе».
    expect(athleteCards(container)).toHaveLength(1);
    expect(container.querySelector('[data-coach="status-live"]')?.textContent).toContain('В работе (1)');
    expect(container.querySelector('[data-coach="status-archived"]')?.textContent).toContain('Архив (1)');

    fireEvent.click(container.querySelector('[data-coach="status-archived"]') as HTMLElement);
    expect(athleteCards(container)).toHaveLength(1);
    expect(container.querySelector('[data-coach="athlete-status"]')?.textContent).toBe('архив');

    // «Вернуть из архива» — данные и программа остаются, меняется только статус.
    fireEvent.click(container.querySelector('[data-coach="unarchive"]') as HTMLElement);
    expect(readCoachState(localStorage).athletes.find((a) => a.id === 'a2')?.status).toBe('active');
    expect(container.querySelector('[data-coach="status-archived"]')?.textContent).toContain('Архив (0)');
  });

  it('«В паузу» сохраняет статус, а «Снять с паузы» возвращает в работу', () => {
    seed(1);
    const { container } = render(<ProfileCoachTab />);

    fireEvent.click(container.querySelector('[data-coach="pause"]') as HTMLElement);
    expect(readCoachState(localStorage).athletes[0].status).toBe('paused');
    // Пауза не прячет карточку: тренер должен видеть, с кем перерыв.
    expect(athleteCards(container)).toHaveLength(1);

    fireEvent.click(container.querySelector('[data-coach="resume"]') as HTMLElement);
    expect(readCoachState(localStorage).athletes[0].status).toBe('active');
  });

  it('группа, метки, контакт и дата старта вводятся и видны на карточке', () => {
    seed(0);
    const { container } = render(<ProfileCoachTab />);

    fireEvent.change(container.querySelector('[data-coach="name"]') as HTMLElement, { target: { value: 'Иван' } });
    fireEvent.change(container.querySelector('[data-coach="group"]') as HTMLElement, { target: { value: 'Вечерняя' } });
    fireEvent.change(container.querySelector('[data-coach="tags"]') as HTMLElement, {
      target: { value: 'сила, спина' },
    });
    fireEvent.change(container.querySelector('[data-coach="contact"]') as HTMLElement, { target: { value: '@ivan' } });
    fireEvent.change(container.querySelector('[data-coach="started-at"]') as HTMLElement, {
      target: { value: '2026-09-01' },
    });
    fireEvent.click(container.querySelector('[data-coach="save"]') as HTMLElement);

    const a = readCoachState(localStorage).athletes[0];
    expect(a.group).toBe('Вечерняя');
    expect(a.tags).toEqual(['сила', 'спина']);
    expect(a.contact).toBe('@ivan');
    expect(a.startedAt).toBe('2026-09-01');

    const card = container.querySelector('[data-coach="athlete"]') as HTMLElement;
    expect(card.textContent).toContain('Вечерняя');
    expect(card.textContent).toContain('#сила');
    expect(card.textContent).toContain('#спина');
    expect(card.querySelector('[data-coach="athlete-contacts"]')?.textContent).toContain('@ivan');
  });

  it('клик по «Архив» при пустом рабочем списке объясняет, где искать людей', () => {
    let s = seed(1);
    s = setCoachAthleteStatus(s, 'a1', 'archived');
    writeCoachState(localStorage, s);

    const { container } = render(<ProfileCoachTab />);
    expect(container.querySelector('[data-coach="athletes-empty"]')?.textContent).toContain('1 в архиве');
  });
});
describe('недельный вид в вкладке', () => {
  it('«Неделя» показывается в режиме тренера и считает задачи', () => {
    seed(1);
    const { container } = render(<ProfileCoachTab />);
    const week = container.querySelector('[data-coach="week"]');
    expect(week).not.toBeNull();
    expect(week?.querySelectorAll('[data-coach="week-day"]')).toHaveLength(7);
    expect(week?.textContent).toContain('задач: 0');
    // Напоминания по умолчанию выключены — никакого «мы уже включили».
    expect(week?.querySelector('[data-coach="reminders-toggle"]')?.textContent).toContain('Напоминать о задачах');
  });

  it('стрелки листают неделю назад и возвращают к текущей, шапка с датами меняется', () => {
    seed(1);
    const today = localIsoDate();
    const currentStart = weekStartOf(today);
    const prevStart = shiftIsoDate(currentStart, -7);
    const header = (start: string) => {
      const end = shiftIsoDate(start, 6);
      return `${start.slice(8, 10)}.${start.slice(5, 7)}–${end.slice(8, 10)}.${end.slice(5, 7)}`;
    };
    const { container } = render(<ProfileCoachTab />);
    const root = () => container.querySelector('[data-coach="week"]') as HTMLElement;
    expect(root().getAttribute('data-week-start')).toBe(currentStart);
    expect(root().textContent).toContain(header(currentStart));
    expect((container.querySelector('[data-coach="week-next"]') as HTMLButtonElement).disabled).toBe(true);
    expect(container.querySelector('[data-coach="reminders-toggle"]')).not.toBeNull();

    fireEvent.click(container.querySelector('[data-coach="week-prev"]') as HTMLElement);
    expect(root().getAttribute('data-week-start')).toBe(prevStart);
    expect(root().getAttribute('data-week-offset')).toBe('-1');
    expect(root().textContent).toContain(header(prevStart));
    // В прошлой неделе напоминания не показываем — они про текущую неделю.
    expect(container.querySelector('[data-coach="reminders-toggle"]')).toBeNull();
    expect(container.querySelector('[data-coach="week-past-hint"]')).not.toBeNull();
    expect((container.querySelector('[data-coach="week-next"]') as HTMLButtonElement).disabled).toBe(false);

    fireEvent.click(container.querySelector('[data-coach="week-next"]') as HTMLElement);
    expect(root().getAttribute('data-week-start')).toBe(currentStart);
    expect(root().getAttribute('data-week-offset')).toBe('0');
    expect(root().textContent).toContain(header(currentStart));
    expect(container.querySelector('[data-coach="reminders-toggle"]')).not.toBeNull();
  });

  it('комментарий к неделе сохраняется за просматриваемой неделей, а не за текущей', () => {
    seed(1);
    const prevStart = shiftIsoDate(weekStartOf(localIsoDate()), -7);
    const { container } = render(<ProfileCoachTab />);
    fireEvent.click(container.querySelector('[data-coach="week-prev"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-coach="week-comment-open"]') as HTMLElement);
    fireEvent.change(container.querySelector('[data-coach="week-comment-input"]') as HTMLTextAreaElement, {
      target: { value: 'Прошлая неделя: недосып' },
    });
    fireEvent.click(container.querySelector('[data-coach="week-comment-save"]') as HTMLElement);
    const saved = readCoachNotes(localStorage).items;
    expect(saved).toHaveLength(1);
    expect(saved[0].week).toBe(prevStart);
    expect(container.querySelector('[data-coach="week-comment-has"]')).not.toBeNull();

    // Возврат на текущую неделю: комментарий прошлой недели не выдаётся за текущий.
    fireEvent.click(container.querySelector('[data-coach="week-next"]') as HTMLElement);
    expect(container.querySelector('[data-coach="week-comment-has"]')).toBeNull();
  });
});

describe('комментарий к неделе', () => {
  it('нехватка места не съедает комментарий молча', () => {
    seed(1);
    const { container } = render(<ProfileCoachTab />);

    fireEvent.click(container.querySelector('[data-coach="week-comment-open"]') as HTMLElement);
    fireEvent.change(container.querySelector('[data-coach="week-comment-input"]') as HTMLTextAreaElement, {
      target: { value: 'Сон 6 часов, колено ноет' },
    });

    // localStorage, который отказывает только на ключе заметок (квота/приватный режим).
    const real = window.localStorage;
    const fake = {
      getItem: (key: string) => real.getItem(key),
      setItem: (key: string, value: string) => {
        if (key === COACH_NOTES_KEY) throw new Error('QuotaExceededError');
        real.setItem(key, value);
      },
      removeItem: (key: string) => real.removeItem(key),
      clear: () => real.clear(),
      key: (i: number) => real.key(i),
      get length() {
        return real.length;
      },
    } as unknown as Storage;
    const spy = vi.spyOn(globalThis, 'localStorage', 'get').mockReturnValue(fake);
    try {
      fireEvent.click(container.querySelector('[data-coach="week-comment-save"]') as HTMLElement);
    } finally {
      spy.mockRestore();
    }

    expect(container.textContent).toContain('Не хватило места');
    // Заметка не создана и «комментарий есть» не показан — обещаний без записи нет.
    expect(readCoachNotes(localStorage).items).toHaveLength(0);
    expect(container.querySelector('[data-coach="week-comment-input"]')).not.toBeNull();
  });
});

describe('быстрое переключение атлета', () => {
  /**
   * Перезагрузка — единственный способ применить смену пространства, поэтому
   * подменяем её на счётчик, а не на настоящий reload.
   */
  const withReloadSpy = (run: (reload: ReturnType<typeof vi.fn>) => void) => {
    const reload = vi.fn();
    const original = Object.getOwnPropertyDescriptor(window, 'location');
    Object.defineProperty(window, 'location', { configurable: true, value: { ...window.location, reload } });
    try {
      run(reload);
    } finally {
      if (original) Object.defineProperty(window, 'location', original);
    }
  };

  /** «Тренер уже входил в данные этого атлета»: реестр знает его пространство. */
  const openAthleteSpace = (athleteId: string, label: string) => {
    const sid = athleteSpaceId(athleteId);
    const reg = upsertSpace(emptyRegistry(), { id: sid, athleteId, label }).registry;
    writeRegistryToStorage(reg);
    _resetDataSpaceCache();
    return sid;
  };

  const chips = (c: HTMLElement): HTMLElement[] =>
    Array.from(c.querySelectorAll('[data-coach="switch-athlete"]')) as HTMLElement[];

  it('показывает всех и помечает открытого; тап по другому выбирает его и входит в данные', () => {
    seed(2);
    // Открыто пространство первого, активен по умолчанию тоже первый.
    const sidA = openAthleteSpace('a1', 'Атлет 1');
    writeRegistryToStorage({ ...readRegistryFromStorage(), active: sidA });
    _resetDataSpaceCache();

    withReloadSpy((reload) => {
      const { container } = render(<ProfileCoachTab />);
      expect(container.querySelector('[data-coach="switch"]')).not.toBeNull();

      const list = chips(container);
      expect(list).toHaveLength(2);
      // data-space-id — тот же id, что у пространства в реестре (а не выдуманный)
      expect(list.map((chip) => chip.getAttribute('data-space-id'))).toEqual([sidA, athleteSpaceId('a2')]);

      const a = container.querySelector('[data-coach="switch-athlete"][data-athlete-id="a1"]') as HTMLElement;
      const b = container.querySelector('[data-coach="switch-athlete"][data-athlete-id="a2"]') as HTMLElement;
      expect(a.getAttribute('aria-pressed')).toBe('true');
      expect(a.getAttribute('data-open')).toBe('true');
      expect(b.getAttribute('aria-pressed')).toBe('false');
      expect(b.getAttribute('data-open')).toBe('false');
      expect(reload).not.toHaveBeenCalled();

      fireEvent.click(b);

      // выбор записан в состояние режима и виден на карточке
      expect(readCoachState(localStorage).activeAthleteId).toBe('a2');
      expect(container.querySelector('[data-coach="athlete"][data-athlete-id="a2"]')?.getAttribute('data-active')).toBe(
        'true',
      );
      expect(container.querySelector('[data-coach="athlete"][data-athlete-id="a1"]')?.getAttribute('data-active')).toBe(
        'false',
      );
      // вошли в его данные штатным путём: реестр + перезагрузка
      expect((JSON.parse(localStorage.getItem(DATA_SPACE_KEY) as string) as { active: string }).active).toBe(
        athleteSpaceId('a2'),
      );
      expect(reload).toHaveBeenCalledTimes(1);
    });
    _resetDataSpaceCache();
  });

  it('тап по уже открытому атлету только выбирает: реестр не переписывается, перезагрузки нет', () => {
    seed(2);
    const sidA = openAthleteSpace('a1', 'Атлет 1');
    writeRegistryToStorage({ ...readRegistryFromStorage(), active: sidA });
    _resetDataSpaceCache();
    // Выбран второй, но открыты данные первого — ровно тот случай, где тап
    // по чипу не должен дёргать перезагрузку.
    writeCoachState(localStorage, { ...readCoachState(localStorage), activeAthleteId: 'a2' });
    const registryBefore = localStorage.getItem(DATA_SPACE_KEY);

    withReloadSpy((reload) => {
      const { container } = render(<ProfileCoachTab />);
      const a = container.querySelector('[data-coach="switch-athlete"][data-athlete-id="a1"]') as HTMLElement;
      expect(a.getAttribute('data-open')).toBe('true');
      expect(a.getAttribute('aria-pressed')).toBe('false');

      fireEvent.click(a);

      expect(readCoachState(localStorage).activeAthleteId).toBe('a1');
      expect(container.querySelector('[data-coach="athlete"][data-athlete-id="a1"]')?.getAttribute('data-active')).toBe(
        'true',
      );
      // реестр пространств не тронут: входить в данные не пришлось
      expect(localStorage.getItem(DATA_SPACE_KEY)).toBe(registryBefore);
      expect(reload).not.toHaveBeenCalled();
    });
    _resetDataSpaceCache();
  });

  it('архив в строку переключения не попадает', () => {
    let s = seed(3);
    s = setCoachAthleteStatus(s, 'a2', 'archived');
    writeCoachState(localStorage, s);

    const { container } = render(<ProfileCoachTab />);
    expect(chips(container).map((chip) => chip.getAttribute('data-athlete-id'))).toEqual(['a1', 'a3']);
  });
});

describe('нативные безопасные контролы и аппаратная «назад»', () => {
  const pressBack = () => {
    let handled = false;
    act(() => {
      handled = runBackInterceptors();
    });
    return handled;
  };

  it('нет нативных select/checkbox; импорт файлов — кнопки с клавиатурным фокусом; переключатель 44px', () => {
    seed(1);
    const { container } = render(<ProfileCoachTab />);
    const root = container.querySelector('[data-coach="root"]') as HTMLElement;
    expect(root.querySelector('select')).toBeNull();
    expect(root.querySelectorAll('input[type="checkbox"]')).toHaveLength(0);

    for (const hook of ['athlete-copy-import-label', 'program-import-label']) {
      const trigger = root.querySelector(`[data-coach="${hook}"]`) as HTMLElement;
      expect(trigger.tagName).toBe('BUTTON');
      expect(trigger.getAttribute('type')).toBe('button');
    }
    // Скрытые input'ы остались в DOM (выбор файла и тестовые change-события).
    expect(root.querySelector('[data-coach="athlete-copy-import"]')).not.toBeNull();
    expect(root.querySelector('[data-coach="program-import"]')).not.toBeNull();

    const toggle = root.querySelector('[data-coach="toggle"]') as HTMLElement;
    expect(
      Math.max(parseFloat(toggle.style.minHeight) || 0, parseFloat(toggle.style.height) || 0),
    ).toBeGreaterThanOrEqual(44);

    // Все кнопки вкладки — тап-цели ≥44px.
    for (const btn of Array.from(root.querySelectorAll('button'))) {
      const size = Math.max(parseFloat(btn.style.minHeight) || 0, parseFloat(btn.style.height) || 0);
      expect(size, btn.outerHTML.slice(0, 100)).toBeGreaterThanOrEqual(44);
    }
  });

  it('пол и статус выбираются listbox-ом (без select) и сохраняются в карточке', () => {
    const { container } = render(<ProfileCoachTab />);
    fireEvent.click(container.querySelector('[data-coach="toggle"]') as HTMLElement);
    fireEvent.change(container.querySelector('[data-coach="name"]') as HTMLInputElement, {
      target: { value: 'Анна' },
    });
    const sex = container.querySelector('[data-coach="sex"]') as HTMLButtonElement;
    expect(sex.getAttribute('aria-haspopup')).toBe('listbox');
    fireEvent.click(sex);
    fireEvent.click(container.querySelector('[data-coach="sex-option"][data-value="female"]') as HTMLElement);
    expect(sex.value).toBe('female');
    const status = container.querySelector('[data-coach="status"]') as HTMLButtonElement;
    fireEvent.click(status);
    fireEvent.click(container.querySelector('[data-coach="status-option"][data-value="paused"]') as HTMLElement);
    expect(status.value).toBe('paused');
    fireEvent.click(container.querySelector('[data-coach="save"]') as HTMLElement);

    const stored = readCoachState(localStorage).athletes.find((a) => a.name === 'Анна');
    expect(stored).toMatchObject({ sex: 'female', status: 'paused' });
  });

  it('выбор атлета для выдачи — кнопка role=checkbox 44px с aria-checked, без нативного checkbox', () => {
    seed(2);
    const built = addCoachProgram(
      emptyCoachPrograms(),
      {
        name: 'База',
        bundle: {
          app: 'bodybuildhealth',
          kind: 'coach-program',
          version: 1,
          createdAt: '',
          keys: { he_pl_macro: JSON.stringify({ v: 7, b: ['жим'], t: 12 }) },
        },
        sourceLabel: 'Атлет 1',
      },
      { id: 'p1', now: '2026-11-05T10:00:00.000Z' },
    );
    writeCoachPrograms(localStorage, built.store);
    const { container } = render(<ProfileCoachTab />);
    fireEvent.click(container.querySelector('[data-coach="program-issue"]') as HTMLElement);
    const boxes = Array.from(container.querySelectorAll('[data-coach="issue-athlete"]')) as HTMLButtonElement[];
    expect(boxes).toHaveLength(2);
    expect(container.querySelectorAll('input[type="checkbox"]')).toHaveLength(0);
    for (const box of boxes) {
      expect(box.getAttribute('role')).toBe('checkbox');
      expect(box.getAttribute('aria-checked')).toBe('false');
      expect(parseFloat(box.style.minHeight) || 0).toBeGreaterThanOrEqual(44);
    }
    fireEvent.click(boxes[1]);
    expect(boxes[1].getAttribute('aria-checked')).toBe('true');
    expect(container.querySelector('[data-coach="issue-ask"]')?.textContent).toContain('(1)');

    // Второй шаг подтверждения: назад снимает только подтверждение, панель остаётся.
    fireEvent.click(container.querySelector('[data-coach="issue-ask"]') as HTMLElement);
    expect(container.querySelector('[data-coach="issue-warning"]')).not.toBeNull();
    expect(pressBack()).toBe(true);
    expect(container.querySelector('[data-coach="issue-warning"]')).toBeNull();
    expect(container.querySelector('[data-coach="issue"]')).not.toBeNull();
    expect(pressBack()).toBe(true);
    expect(container.querySelector('[data-coach="issue"]')).toBeNull();
  });

  it('аппаратная «назад» снимает подтверждение удаления программы из библиотеки', () => {
    seed(1);
    const built = addCoachProgram(
      emptyCoachPrograms(),
      {
        name: 'База',
        bundle: {
          app: 'bodybuildhealth',
          kind: 'coach-program',
          version: 1,
          createdAt: '',
          keys: { he_pl_macro: JSON.stringify({ v: 7, b: ['жим'], t: 12 }) },
        },
        sourceLabel: 'Атлет 1',
      },
      { id: 'p1', now: '2026-11-05T10:00:00.000Z' },
    );
    expect(built.error).toBeNull();
    writeCoachPrograms(localStorage, built.store);
    const { container } = render(<ProfileCoachTab />);
    fireEvent.click(container.querySelector('[data-coach="program-delete"]') as HTMLElement);
    expect(container.querySelector('[data-coach="program-delete-confirm"]')).not.toBeNull();
    expect(pressBack()).toBe(true);
    expect(container.querySelector('[data-coach="program-delete-confirm"]')).toBeNull();
    expect(container.querySelectorAll('[data-coach="program"]')).toHaveLength(1);
  });

  it('аппаратная «назад» закрывает комментарий недели, отчёт и подтверждение удаления по одному слою', async () => {
    seed(1);
    const { container } = render(<ProfileCoachTab />);

    // Комментарий к неделе.
    fireEvent.click(container.querySelector('[data-coach="week-comment-open"]') as HTMLElement);
    expect(container.querySelector('[data-coach="week-comment-editor"]')).not.toBeNull();
    expect(pressBack()).toBe(true);
    expect(container.querySelector('[data-coach="week-comment-editor"]')).toBeNull();
    expect(container.querySelector('[data-coach="week-comment-open"]')).not.toBeNull();

    // Подтверждение удаления карточки: назад снимает только подтверждение.
    fireEvent.click(container.querySelector('[data-coach="delete"]') as HTMLElement);
    expect(container.querySelector('[data-coach="delete-hint"]')).not.toBeNull();
    expect(pressBack()).toBe(true);
    expect(container.querySelector('[data-coach="delete-hint"]')).toBeNull();
    expect(athleteCards(container)).toHaveLength(1);

    // Отчёт.
    await waitFor(() => expect(container.querySelector('[data-coach="report-open"]')).not.toBeNull());
    fireEvent.click(container.querySelector('[data-coach="report-open"]') as HTMLElement);
    await waitFor(() => expect(container.querySelector('[data-coach="report"]')).not.toBeNull());
    expect(pressBack()).toBe(true);
    expect(container.querySelector('[data-coach="report"]')).toBeNull();
  });

  it('аппаратная «назад» отменяет правку карточки и подтверждение «Забыть всех»', () => {
    seed(1);
    const { container } = render(<ProfileCoachTab />);
    fireEvent.click(container.querySelector('[data-coach="edit"]') as HTMLElement);
    expect(container.querySelector('[data-coach="form"]')?.textContent).toContain('Правка карточки');
    expect(pressBack()).toBe(true);
    expect(container.querySelector('[data-coach="form"]')?.textContent).toContain('Новый атлет');

    fireEvent.click(container.querySelector('[data-coach="forget-all"]') as HTMLElement);
    expect(container.querySelector('[data-coach="forget-all-cancel"]')).not.toBeNull();
    expect(pressBack()).toBe(true);
    expect(container.querySelector('[data-coach="forget-all-cancel"]')).toBeNull();
    expect(athleteCards(container)).toHaveLength(1);
  });
});
