import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { formatFaNumber } from '../utils/formatters';
import LoadingSpinner from './LoadingSpinner';

const ALIGN_CLS = {
  right: 'text-right',
  center: 'text-center',
  left: 'text-left',
};

function getPageNumbers(currentPage, totalPages) {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const pages = [1];
  const start = Math.max(2, currentPage - 1);
  const end = Math.min(totalPages - 1, currentPage + 1);
  if (start > 2) pages.push('ellipsis-start');
  for (let p = start; p <= end; p++) pages.push(p);
  if (end < totalPages - 1) pages.push('ellipsis-end');
  pages.push(totalPages);
  return pages;
}

export default function DataTable({
  columns,
  data = [],
  keyField = 'id',
  loading = false,
  loadingLabel = 'در حال بارگذاری...',
  emptyMessage = 'موردی یافت نشد.',
  emptyIcon = null,
  pageSize = 20,
  stickyHeader = true,
  tableClassName = 'w-full text-sm text-right',
  headClassName = 'text-xs',
  sortField = null,
  sortDir = 'asc',
  onSort = null,
  onRowClick = null,
  rowClassName = null,
  wrapperClassName = 'bg-white border border-slate-200 rounded-xl',
}) {
  const [page, setPage] = useState(1);

  const totalItems = data.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));

  // Clamp or reset to page 1 when data length shrinks below current page
  useEffect(() => {
    if (page > totalPages) {
      setPage(1);
    }
  }, [page, totalPages]);

  const paginatedData = useMemo(() => {
    const start = (page - 1) * pageSize;
    return data.slice(start, start + pageSize);
  }, [data, page, pageSize]);

  const startIdx = totalItems === 0 ? 0 : (page - 1) * pageSize + 1;
  const endIdx = Math.min(totalItems, page * pageSize);

  const goToPage = (nextPage) => {
    const clamped = Math.max(1, Math.min(totalPages, nextPage));
    setPage(clamped);
    const mainEl = document.querySelector('.app-main');
    mainEl?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const renderSortIcon = (colKey) => {
    const isActive = sortField === colKey;
    return (
      <span className="inline-flex flex-col leading-none gap-0.5">
        <svg
          viewBox="0 0 10 6"
          className={`w-2 h-1.5 ${
            isActive && sortDir === 'asc' ? 'text-blue-600' : 'text-slate-300'
          }`}
          fill="currentColor"
          aria-hidden="true"
        >
          <path d="M5 0L10 6H0L5 0Z" />
        </svg>
        <svg
          viewBox="0 0 10 6"
          className={`w-2 h-1.5 ${
            isActive && sortDir === 'desc' ? 'text-blue-600' : 'text-slate-300'
          }`}
          fill="currentColor"
          aria-hidden="true"
        >
          <path d="M5 6L0 0H10L5 6Z" />
        </svg>
      </span>
    );
  };

  const pageNumbers = getPageNumbers(page, totalPages);

  return (
    <div className={wrapperClassName}>
      <div className="overflow-x-auto lg:overflow-x-visible">
        <table className={tableClassName}>
          <thead
            className={`bg-slate-50 border-b border-slate-200 text-slate-600 ${headClassName} ${
              stickyHeader
                ? 'lg:sticky lg:-top-6 lg:z-10 lg:shadow-[0_1px_0_0_#e2e8f0]'
                : ''
            }`}
          >
            <tr>
              {columns.map((col, colIdx) => {
                const alignCls = ALIGN_CLS[col.align || 'right'] || 'text-right';
                const cornerCls =
                  colIdx === 0
                    ? 'first:rounded-tr-xl'
                    : colIdx === columns.length - 1
                    ? 'last:rounded-tl-xl'
                    : '';
                return (
                  <th
                    key={col.key}
                    className={`py-3.5 px-4 font-semibold whitespace-nowrap ${alignCls} ${cornerCls} ${
                      col.headerClassName || ''
                    }`}
                  >
                    {col.sortable && onSort ? (
                      <button
                        type="button"
                        onClick={() => onSort(col.sortKey || col.key)}
                        className="inline-flex items-center gap-1.5 font-semibold text-slate-600 hover:text-slate-900 select-none"
                      >
                        <span>{col.label}</span>
                        {renderSortIcon(col.sortKey || col.key)}
                      </button>
                    ) : (
                      col.label
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr>
                <td colSpan={columns.length} className="p-0">
                  <LoadingSpinner variant="section" label={loadingLabel} />
                </td>
              </tr>
            ) : paginatedData.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="py-10 text-center text-slate-400">
                  {emptyIcon ? (
                    <div className="flex flex-col items-center gap-2">
                      {emptyIcon}
                      <span>{emptyMessage}</span>
                    </div>
                  ) : (
                    emptyMessage
                  )}
                </td>
              </tr>
            ) : (
              paginatedData.map((row, idx) => {
                const rowKey = row[keyField] ?? `${page}-${idx}`;
                const customCls =
                  typeof rowClassName === 'function' ? rowClassName(row) : rowClassName || '';
                return (
                  <tr
                    key={rowKey}
                    onClick={onRowClick ? () => onRowClick(row) : undefined}
                    className={`hover:bg-slate-50 transition-colors ${
                      onRowClick ? 'cursor-pointer' : ''
                    } ${customCls}`}
                  >
                    {columns.map((col) => {
                      const alignCls = ALIGN_CLS[col.align || 'right'] || 'text-right';
                      return (
                        <td
                          key={col.key}
                          className={`py-3.5 px-4 ${alignCls} ${col.className || ''}`}
                        >
                          {col.render ? col.render(row, idx) : row[col.key]}
                        </td>
                      );
                    })}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination Bar — shown when totalItems exceeds pageSize */}
      {!loading && totalPages > 1 && (
        <div className="px-4 py-3 border-t border-slate-200 bg-slate-50/70 rounded-b-xl flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
          <span>
            نمایش{' '}
            <span className="font-semibold text-slate-800">
              {formatFaNumber(startIdx)} تا {formatFaNumber(endIdx)}
            </span>{' '}
            از{' '}
            <span className="font-semibold text-slate-800">
              {formatFaNumber(totalItems)}
            </span>{' '}
            مورد
          </span>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => goToPage(page - 1)}
              disabled={page === 1}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              aria-label="صفحه قبلی"
            >
              <ChevronRight className="w-3.5 h-3.5" />
              <span>قبلی</span>
            </button>

            {pageNumbers.map((num) =>
              typeof num === 'string' ? (
                <span key={num} className="px-1.5 text-slate-400">
                  …
                </span>
              ) : (
                <button
                  key={num}
                  type="button"
                  onClick={() => goToPage(num)}
                  className={`min-w-[30px] h-[30px] px-2 rounded-lg border text-xs font-medium transition-colors ${
                    num === page
                      ? 'bg-blue-600 border-blue-600 text-white'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {formatFaNumber(num)}
                </button>
              )
            )}

            <button
              type="button"
              onClick={() => goToPage(page + 1)}
              disabled={page === totalPages}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              aria-label="صفحه بعدی"
            >
              <span>بعدی</span>
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
