import {
  ArrowDownIcon,
  ArrowUpIcon,
  MagnifyingGlassIcon,
} from "@phosphor-icons/react";
import { useMemo, useState, type ReactNode } from "react";

export interface Column<T> {
  key: string;
  header: string;
  align?: "left" | "right";
  sortValue?: (row: T) => string | number;
  render: (row: T) => ReactNode;
}

export interface FilterTab {
  key: string;
  label: string;
}

interface FlatTableProps<T extends { id: string }> {
  rows: T[];
  columns: Column<T>[];
  searchPlaceholder?: string;
  searchFilter?: (row: T, query: string) => boolean;
  filters?: FilterTab[];
  activeFilter?: string;
  onFilterChange?: (key: string) => void;
  selectable?: boolean;
  bulkActions?: (selectedIds: string[], clear: () => void) => ReactNode;
  onRowClick?: (row: T) => void;
  emptyText?: string;
}

export function FlatTable<T extends { id: string }>({
  rows,
  columns,
  searchPlaceholder = "Filter rows...",
  searchFilter,
  filters,
  activeFilter,
  onFilterChange,
  selectable = false,
  bulkActions,
  onRowClick,
  emptyText = "No records found.",
}: FlatTableProps<T>) {
  const [query, setQuery] = useState("");
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const processed = useMemo(() => {
    let list = rows;
    const q = query.trim().toLowerCase();
    if (q && searchFilter) {
      list = list.filter((row) => searchFilter(row, q));
    }
    if (sortKey) {
      const col = columns.find((c) => c.key === sortKey);
      if (col?.sortValue) {
        const getter = col.sortValue;
        list = [...list].sort((a, b) => {
          const av = getter(a);
          const bv = getter(b);
          if (av < bv) return sortDir === "asc" ? -1 : 1;
          if (av > bv) return sortDir === "asc" ? 1 : -1;
          return 0;
        });
      }
    }
    return list;
  }, [rows, query, searchFilter, sortKey, sortDir, columns]);

  const toggleSort = (key: string) => {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir("desc");
    }
  };

  const toggleOne = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    if (selected.size === processed.length) setSelected(new Set());
    else setSelected(new Set(processed.map((r) => r.id)));
  };

  return (
    <div>
      {(searchFilter || filters) && (
        <div className="table-toolbar">
          {searchFilter ? (
            <div className="table-search">
              <MagnifyingGlassIcon />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={searchPlaceholder}
              />
            </div>
          ) : (
            <div />
          )}

          {filters && onFilterChange && (
            <div className="filter-pills">
              {filters.map((f) => (
                <button
                  key={f.key}
                  type="button"
                  className="filter-pill"
                  data-active={activeFilter === f.key}
                  onClick={() => onFilterChange(f.key)}
                >
                  {f.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {selectable && selected.size > 0 && bulkActions && (
        <div className="bulk-bar">
          <span className="tabular">{selected.size} selected</span>
          <div className="page-actions">
            {bulkActions(Array.from(selected), () => setSelected(new Set()))}
          </div>
        </div>
      )}

      <div className="flat-table-wrap">
        <table className="flat-table">
          <thead>
            <tr>
              {selectable && (
                <th style={{ width: 36 }}>
                  <input
                    type="checkbox"
                    checked={
                      processed.length > 0 && selected.size === processed.length
                    }
                    onChange={toggleAll}
                    aria-label="Select all rows"
                  />
                </th>
              )}
              {columns.map((col) => {
                const isSorted = sortKey === col.key;
                const ariaSort = isSorted
                  ? sortDir === "asc"
                    ? "ascending"
                    : "descending"
                  : undefined;
                return (
                  <th
                    key={col.key}
                    aria-sort={ariaSort}
                    style={{ textAlign: col.align ?? "left" }}
                  >
                    {col.sortValue ? (
                      <button
                        type="button"
                        className="sort-btn"
                        onClick={() => toggleSort(col.key)}
                      >
                        <span>{col.header}</span>
                        {isSorted &&
                          (sortDir === "asc" ? (
                            <ArrowUpIcon size={13} />
                          ) : (
                            <ArrowDownIcon size={13} />
                          ))}
                      </button>
                    ) : (
                      col.header
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {processed.length === 0 ? (
              <tr>
                <td
                  colSpan={columns.length + (selectable ? 1 : 0)}
                  className="table-empty"
                >
                  {emptyText}
                </td>
              </tr>
            ) : (
              processed.map((row) => (
                <tr
                  key={row.id}
                  data-clickable={Boolean(onRowClick)}
                  onClick={() => onRowClick?.(row)}
                >
                  {selectable && (
                    <td onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        checked={selected.has(row.id)}
                        onChange={() => toggleOne(row.id)}
                        aria-label={`Select ${row.id}`}
                      />
                    </td>
                  )}
                  {columns.map((col) => (
                    <td
                      key={col.key}
                      className="tabular"
                      style={{ textAlign: col.align ?? "left" }}
                    >
                      {col.render(row)}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
