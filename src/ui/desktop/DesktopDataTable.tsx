/**
 * DesktopDataTable.tsx — таблица данных кита v3 Windows-оболочки:
 * сортируемые колонки (`aria-sort` + кнопка `.d-table-sort`), выбор строки
 * (`selectedKey` → `.is-selected`), активация строки клавиатурой (Enter/Space)
 * и мышью, числовые ячейки (`.d-table--num`), состояния загрузки (скелетон)
 * и пустоты. Обёртка `.d-table-wrap` прокручивает широкую таблицу.
 */

import React, { useMemo, useState } from 'react';
import { pick, useLocale } from '../../data/interactions-labels';
import { DesktopSkeleton } from './DesktopSkeleton';

export type DesktopDataTableAlign = 'left' | 'right';
export type DesktopDataTableSortDir = 'asc' | 'desc';

export interface DesktopDataTableColumn<T> {
  id: string;
  header: React.ReactNode;
  render: (row: T, index: number) => React.ReactNode;
  align?: DesktopDataTableAlign;
  numeric?: boolean;
  sortValue?: (row: T) => string | number;
}

export interface DesktopDataTableSort {
  id: string;
  dir: DesktopDataTableSortDir;
}

export interface DesktopDataTableProps<T> {
  columns: DesktopDataTableColumn<T>[];
  rows: T[];
  rowKey: (row: T, index: number) => string;
  ariaLabel: string;
  onRowActivate?: (row: T) => void;
  selectedKey?: string | null;
  loading?: boolean;
  empty?: React.ReactNode;
  initialSort?: DesktopDataTableSort;
}

const INTERACTIVE_TARGET_SELECTOR = 'button, a, input, select, textarea, label, [role="button"]';

function isInteractiveTarget(target: EventTarget | null): boolean {
  if (!target || typeof (target as HTMLElement).closest !== 'function') return false;
  return Boolean((target as HTMLElement).closest(INTERACTIVE_TARGET_SELECTOR));
}

function compareSortValues(a: string | number, b: string | number): number {
  if (typeof a === 'number' && typeof b === 'number') {
    if (Number.isNaN(a) && Number.isNaN(b)) return 0;
    if (Number.isNaN(a)) return 1;
    if (Number.isNaN(b)) return -1;
    return a - b;
  }
  return String(a).localeCompare(String(b), 'ru');
}

export function DesktopDataTable<T>({
  columns,
  rows,
  rowKey,
  ariaLabel,
  onRowActivate,
  selectedKey,
  loading = false,
  empty,
  initialSort,
}: DesktopDataTableProps<T>): React.ReactElement {
  const locale = useLocale();
  const [sort, setSort] = useState<DesktopDataTableSort | null>(() => {
    if (!initialSort) return null;
    const column = columns.find((col) => col.id === initialSort.id);
    if (!column || typeof column.sortValue !== 'function') return null;
    return { id: initialSort.id, dir: initialSort.dir === 'desc' ? 'desc' : 'asc' };
  });

  const sortedRows = useMemo(() => {
    const indexed = rows.map((row, index) => ({ row, index }));
    if (!sort) return indexed;
    const column = columns.find((col) => col.id === sort.id);
    if (!column || typeof column.sortValue !== 'function') return indexed;
    const sortValue = column.sortValue;
    const direction = sort.dir === 'desc' ? -1 : 1;
    indexed.sort((a, b) => {
      const diff = compareSortValues(sortValue(a.row), sortValue(b.row));
      if (diff !== 0) return diff * direction;
      return a.index - b.index;
    });
    return indexed;
  }, [columns, rows, sort]);

  const toggleSort = (column: DesktopDataTableColumn<T>) => {
    if (typeof column.sortValue !== 'function') return;
    setSort((current) => {
      if (current && current.id === column.id) {
        return { id: column.id, dir: current.dir === 'asc' ? 'desc' : 'asc' };
      }
      return { id: column.id, dir: 'asc' };
    });
  };

  const columnCount = Math.max(1, columns.length);
  const emptyContent = empty !== undefined ? empty : pick(locale, 'Нет данных', 'No data');

  return (
    <div className="d-table-wrap">
      <table className="d-table" aria-label={ariaLabel} aria-busy={loading ? true : undefined}>
        <thead>
          <tr>
            {columns.map((column) => {
              const sortable = typeof column.sortValue === 'function';
              const active = sort !== null && sort.id === column.id;
              const ariaSort = !sortable
                ? undefined
                : active
                  ? sort.dir === 'asc'
                    ? 'ascending'
                    : 'descending'
                  : 'none';
              const headerStyle: React.CSSProperties | undefined =
                column.align !== undefined
                  ? { textAlign: column.align }
                  : column.numeric
                    ? { textAlign: 'right' }
                    : undefined;
              return (
                <th key={column.id} scope="col" aria-sort={ariaSort} style={headerStyle}>
                  {sortable ? (
                    <button type="button" className="d-table-sort" onClick={() => toggleSort(column)}>
                      {column.header}
                      <span className="d-table-sort-ind" aria-hidden="true">
                        {active ? (sort.dir === 'asc' ? '↑' : '↓') : '↕'}
                      </span>
                    </button>
                  ) : (
                    column.header
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {loading ? (
            <tr className="d-table-row d-table-row--skeleton">
              <td colSpan={columnCount} className="d-table-skeleton">
                <DesktopSkeleton variant="text" rows={3} />
              </td>
            </tr>
          ) : sortedRows.length === 0 ? (
            <tr>
              <td colSpan={columnCount} className="d-table-empty">
                {emptyContent}
              </td>
            </tr>
          ) : (
            sortedRows.map(({ row }, displayIndex) => {
              const key = rowKey(row, displayIndex);
              const selected = selectedKey != null && key === selectedKey;
              return (
                <tr
                  key={key}
                  className={'d-table-row' + (selected ? ' is-selected' : '')}
                  tabIndex={0}
                  data-row-key={key}
                  aria-selected={selectedKey === undefined ? undefined : selected}
                  onClick={
                    onRowActivate
                      ? (event) => {
                          if (isInteractiveTarget(event.target)) return;
                          onRowActivate(row);
                        }
                      : undefined
                  }
                  onKeyDown={(event) => {
                    if (!onRowActivate) return;
                    if (event.key !== 'Enter' && event.key !== ' ' && event.key !== 'Spacebar') return;
                    if (event.target !== event.currentTarget && isInteractiveTarget(event.target)) return;
                    event.preventDefault();
                    onRowActivate(row);
                  }}
                >
                  {columns.map((column) => (
                    <td
                      key={column.id}
                      className={column.numeric ? 'd-table--num' : undefined}
                      style={column.align !== undefined ? { textAlign: column.align } : undefined}
                    >
                      {column.render(row, displayIndex)}
                    </td>
                  ))}
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
}
