/**
 * coach-planner-user-lists.test.ts — пользовательские списки/проекты планёра:
 * реестр he_coach_planner_lists (CRUD, лимит 30, дубли имён, id не переиспользуются,
 * read-back/квота), задачи в ul_-списках нормализуются/фильтруются/группируются,
 * удаление списка возвращает задачи во «Входящие».
 */
import { beforeEach, describe, expect, it } from 'vitest';
import {
  COACH_LIST_NAME_MAX,
  COACH_USER_LISTS_KEY,
  COACH_USER_LISTS_MAX,
  addCoachTask,
  addCoachUserList,
  clearCoachTaskList,
  coachTaskList,
  coachTaskListLabel,
  emptyCoachPlanner,
  emptyCoachUserLists,
  filterCoachTasks,
  groupCoachTasks,
  isUserCoachListId,
  isValidCoachListId,
  normalizeList,
  parseCoachUserLists,
  readCoachUserLists,
  removeCoachUserList,
  renameCoachUserList,
  writeCoachUserListsChecked,
} from '../coach/coach-planner.engine';

function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    key: (i: number) => [...map.keys()][i] ?? null,
    removeItem: (k: string) => void map.delete(k),
    setItem: (k: string, v: string) => void map.set(k, v),
  };
}

beforeEach(() => {
  localStorage.clear();
});

describe('пользовательские списки планёра', () => {
  it('add: id ul_*, имя 1..40, дубли со встроенными/своими отклоняются, лимит 30', () => {
    const empty = emptyCoachUserLists();
    expect(addCoachUserList(empty, { name: '   ' })).toMatchObject({ ok: false, error: 'name' });
    expect(addCoachUserList(empty, { name: 'x'.repeat(COACH_LIST_NAME_MAX + 1) }).list?.name).toHaveLength(
      COACH_LIST_NAME_MAX,
    );
    expect(addCoachUserList(empty, { name: 'Работа' })).toMatchObject({ ok: false, error: 'duplicate' });
    expect(addCoachUserList(empty, { name: 'РАБОТА' })).toMatchObject({ ok: false, error: 'duplicate' });
    const first = addCoachUserList(empty, { name: 'Проект А' }, { now: '2026-12-20T10:00:00.000Z' });
    expect(first.ok).toBe(true);
    expect(isUserCoachListId(first.list!.id)).toBe(true);
    expect(first.list).toMatchObject({ name: 'Проект А' });
    const dup = addCoachUserList(first.store, { name: 'проект а' });
    expect(dup).toMatchObject({ ok: false, error: 'duplicate' });

    let store = empty;
    for (let i = 0; i < COACH_USER_LISTS_MAX; i++) {
      const r = addCoachUserList(
        store,
        { name: `Список ${i}` },
        { now: `2026-12-20T10:00:${String(i).padStart(2, '0')}.000Z` },
      );
      expect(r.ok).toBe(true);
      store = r.store;
    }
    expect(store.items).toHaveLength(COACH_USER_LISTS_MAX);
    expect(addCoachUserList(store, { name: 'Ещё один' })).toMatchObject({ ok: false, error: 'limit' });
  });

  it('id не переиспользуются и коллизии разводятся; невалидный id генерируется', () => {
    const a = addCoachUserList(
      emptyCoachUserLists(),
      { name: 'A' },
      { id: 'ul_custom', now: '2026-12-20T10:00:00.000Z' },
    );
    expect(a.list?.id).toBe('ul_custom');
    const b = addCoachUserList(a.store, { name: 'B' }, { id: 'ul_custom', now: '2026-12-20T10:00:00.000Z' });
    expect(b.list?.id).not.toBe('ul_custom');
    expect(b.list?.id.startsWith('ul_custom_')).toBe(true);
    const c = addCoachUserList(emptyCoachUserLists(), { name: 'C' }, { id: 'inbox' });
    expect(c.list?.id).not.toBe('inbox');
    expect(isUserCoachListId(c.list?.id)).toBe(true);
  });

  it('rename: пустое/дубль/not_found; успешное меняет имя и updatedAt', () => {
    const a = addCoachUserList(emptyCoachUserLists(), { name: 'A' }, { id: 'ul_a', now: '2026-12-20T10:00:00.000Z' });
    const b = addCoachUserList(a.store, { name: 'B' }, { id: 'ul_b', now: '2026-12-20T10:00:00.000Z' });
    expect(renameCoachUserList(b.store, 'ul_a', '   ')).toMatchObject({ ok: false, error: 'name' });
    expect(renameCoachUserList(b.store, 'ul_a', 'B')).toMatchObject({ ok: false, error: 'duplicate' });
    expect(renameCoachUserList(b.store, 'ul_a', 'Личное')).toMatchObject({ ok: false, error: 'duplicate' });
    expect(renameCoachUserList(b.store, 'ul_x', 'X')).toMatchObject({ ok: false, error: 'not_found' });
    const r = renameCoachUserList(b.store, 'ul_a', 'Новое имя', { now: '2026-12-21T10:00:00.000Z' });
    expect(r.ok).toBe(true);
    expect(r.list).toMatchObject({ id: 'ul_a', name: 'Новое имя', updatedAt: '2026-12-21T10:00:00.000Z' });
  });

  it('read/write checked: читает только валидные, битый JSON → пусто, квота/read-back → false', () => {
    const st = memoryStorage();
    const a = addCoachUserList(
      emptyCoachUserLists(),
      { name: 'Проект' },
      { id: 'ul_p', now: '2026-12-20T10:00:00.000Z' },
    );
    expect(writeCoachUserListsChecked(st, a.store)).toBe(true);
    expect(readCoachUserLists(st)).toEqual(a.store);
    st.setItem(COACH_USER_LISTS_KEY, '{broken');
    expect(readCoachUserLists(st).items).toEqual([]);
    st.setItem(
      COACH_USER_LISTS_KEY,
      JSON.stringify({
        version: 1,
        items: [
          { id: 'inbox', name: 'Нельзя' },
          { id: 'ul_ok', name: 'Ок' },
          { id: 'ul_ok', name: 'Дубль id' },
          { id: 'ul_bad', name: '' },
        ],
      }),
    );
    expect(readCoachUserLists(st).items.map((l) => l.id)).toEqual(['ul_ok']);
    expect(parseCoachUserLists('not json').items).toEqual([]);
    const quota = {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    } as unknown as Storage;
    expect(writeCoachUserListsChecked(quota, a.store)).toBe(false);
    const silent = {
      getItem: () => 'old',
      setItem: () => {},
    } as unknown as Storage;
    expect(writeCoachUserListsChecked(silent, a.store)).toBe(false);
  });

  it('задачи в ul_-списках: normalizeList/filter/group/label; удаление списка → inbox', () => {
    expect(normalizeList('ul_proj')).toBe('ul_proj');
    expect(normalizeList('inbox')).toBe('inbox');
    expect(normalizeList('unknown')).toBe('inbox');
    expect(isValidCoachListId('ul_proj')).toBe(true);
    expect(isValidCoachListId('all')).toBe(false);

    let store = emptyCoachPlanner();
    store = addCoachTask(store, { title: 'Задача проекта', date: '2026-12-20', list: 'ul_proj' }, { id: 't1' }).store;
    store = addCoachTask(store, { title: 'Входящая', date: '2026-12-20', list: 'inbox' }, { id: 't2' }).store;
    expect(coachTaskList(store.items[0])).toBe('ul_proj');
    expect(filterCoachTasks(store, { list: 'ul_proj' }).map((t) => t.id)).toEqual(['t1']);
    const groups = groupCoachTasks(store.items, 'list');
    expect(groups.map((g) => g.key)).toContain('ul_proj');
    const labels = [{ id: 'ul_proj', name: 'Проект', createdAt: '', updatedAt: '' }];
    expect(coachTaskListLabel('ul_proj', labels)).toBe('Проект');
    expect(coachTaskListLabel('ul_proj')).toBe('Входящие');
    expect(coachTaskListLabel('work')).toBe('Работа');

    const cleared = clearCoachTaskList(store, 'ul_proj');
    expect(cleared).not.toBe(store);
    expect(coachTaskList(cleared.items.find((t) => t.id === 't1')!)).toBe('inbox');
    expect(coachTaskList(cleared.items.find((t) => t.id === 't2')!)).toBe('inbox');
    // Встроенные списки clearCoachTaskList не трогает.
    expect(clearCoachTaskList(store, 'inbox')).toBe(store);
    // remove: not_found / ok
    expect(removeCoachUserList(emptyCoachUserLists(), 'ul_x')).toMatchObject({ ok: false, error: 'not_found' });
    const removed = removeCoachUserList({ version: 1, items: labels }, 'ul_proj');
    expect(removed.ok).toBe(true);
    expect(removed.store.items).toEqual([]);
  });
});
