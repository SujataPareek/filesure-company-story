import { useMemo, useState } from 'react';
import { FileSearch, RotateCcw, Search, X } from 'lucide-react';
import type { ProcessedCompanyReport } from '../types/filings';
import { buildExplorerRows, type FilingExplorerRow } from '../utils/presentation';

interface SourceFilingExplorerProps {
  report: ProcessedCompanyReport;
  onInspectRow: (row: FilingExplorerRow) => void;
}

const PAGE_STEP = 12;

const TONE_CLASS: Readonly<Record<FilingExplorerRow['statusTone'], string>> = {
  active: 'text-[#237458] bg-[#F1F6F4] border-[#C8DDD5]',
  superseded: 'text-[#606B79] bg-[#F8F7F3] border-[#E5E2DB]',
  warning: 'text-[#96600E] bg-[#F2EBDF] border-[#DFC69B]',
  excluded: 'text-[#AD4046] bg-[#FAF1F1] border-[#E6C7C9]',
};

export function SourceFilingExplorer({ report, onInspectRow }: SourceFilingExplorerProps) {
  const [search, setSearch] = useState('');
  const [formFilter, setFormFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<
    'all' | FilingExplorerRow['filterBucket']
  >('all');
  const [visibleCount, setVisibleCount] = useState(PAGE_STEP);

  const allRows = useMemo(() => buildExplorerRows(report), [report]);

  const formTypes = useMemo(() => {
    const seen = new Set<string>();
    for (const row of allRows) seen.add(row.form);
    return [...seen].sort((a, b) => a.localeCompare(b));
  }, [allRows]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allRows.filter((row) => {
      if (formFilter !== 'all' && row.form !== formFilter) return false;
      if (statusFilter !== 'all' && row.filterBucket !== statusFilter) return false;
      if (q) {
        const matchId = row.filingId.toLowerCase().includes(q);
        const matchForm = row.form.toLowerCase().includes(q);
        const matchFy = (row.financialYear ?? '').toLowerCase().includes(q);
        if (!matchId && !matchForm && !matchFy) return false;
      }
      return true;
    });
  }, [allRows, search, formFilter, statusFilter]);

  const shownRows = filteredRows.slice(0, visibleCount);
  const remaining = Math.max(0, filteredRows.length - shownRows.length);

  const hasFilters = search.trim() !== '' || formFilter !== 'all' || statusFilter !== 'all';

  const resetFilters = () => {
    setSearch('');
    setFormFilter('all');
    setStatusFilter('all');
    setVisibleCount(PAGE_STEP);
  };

  return (
    <section
      id="filings"
      aria-labelledby="filings-heading"
      className="scroll-mt-20 border-t border-[#E5E2DB] pt-10"
    >
      <div className="mb-5 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <h2 id="filings-heading" className="font-serif text-2xl font-semibold text-[#182C44]">
            Source Filing Explorer
          </h2>
          <p className="text-sm text-[#606B79]">
            Inspect underlying filings including merged duplicates, superseded statements,
            conflicts, and excluded records.
          </p>
        </div>
        <p className="text-xs text-[#606B79] tabular-nums">
          {report.source.totalRawCount} raw source{' '}
          {report.source.totalRawCount === 1 ? 'record' : 'records'} · {allRows.length}{' '}
          reconciled/excluded {allRows.length === 1 ? 'entry' : 'entries'}
        </p>
      </div>

      {/* Search & Filters */}
      <div className="mb-4 flex flex-col gap-3 rounded-xl border border-[#E5E2DB] bg-white p-4 sm:flex-row sm:flex-wrap sm:items-center">
        <div className="relative min-w-0 flex-1 sm:min-w-[220px]">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#606B79]"
            aria-hidden="true"
          />
          <label htmlFor="filing-search" className="sr-only">
            Search filings by ID, form type, or financial year
          </label>
          <input
            id="filing-search"
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setVisibleCount(PAGE_STEP);
            }}
            placeholder="Search by filing ID, form, or FY…"
            className="w-full rounded-lg border border-[#E5E2DB] bg-[#F8F7F3] py-2 pl-9 pr-8 text-xs text-[#242A31] placeholder:text-[#606B79] focus:border-[#182C44] focus:bg-white"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#606B79] hover:text-[#182C44]"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="filing-form-filter" className="sr-only">
            Filter by form type
          </label>
          <select
            id="filing-form-filter"
            value={formFilter}
            onChange={(e) => {
              setFormFilter(e.target.value);
              setVisibleCount(PAGE_STEP);
            }}
            className="rounded-lg border border-[#E5E2DB] bg-white px-3 py-2 text-xs font-medium text-[#242A31] hover:border-[#182C44]"
          >
            <option value="all">All form types</option>
            {formTypes.map((form) => (
              <option key={form} value={form}>
                {form}
              </option>
            ))}
          </select>

          <label htmlFor="filing-status-filter" className="sr-only">
            Filter by processing status
          </label>
          <select
            id="filing-status-filter"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(
                e.target.value as 'all' | FilingExplorerRow['filterBucket'],
              );
              setVisibleCount(PAGE_STEP);
            }}
            className="rounded-lg border border-[#E5E2DB] bg-white px-3 py-2 text-xs font-medium text-[#242A31] hover:border-[#182C44]"
          >
            <option value="all">All statuses</option>
            <option value="active">Active</option>
            <option value="duplicate">Merged duplicate</option>
            <option value="superseded">Superseded</option>
            <option value="conflict">Conflict</option>
            <option value="excluded">Excluded / Invalid</option>
          </select>

          {hasFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-[#606B79] hover:text-[#182C44]"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              <span>Reset</span>
            </button>
          )}
        </div>
      </div>

      {/* Results */}
      {filteredRows.length === 0 ? (
        <div className="rounded-xl border border-[#E5E2DB] bg-white p-8 text-center text-sm text-[#606B79]">
          <p>
            {allRows.length === 0
              ? 'No source filings are present in this dataset.'
              : 'No filings match your current search or filters.'}
          </p>
          {hasFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="mt-3 rounded-lg border border-[#E5E2DB] bg-white px-3 py-1.5 text-xs font-medium text-[#182C44] hover:border-[#182C44]"
            >
              Reset search and filters
            </button>
          )}
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-[#E5E2DB] bg-white">
          {/* Desktop / Tablet Table */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full min-w-[740px] divide-y divide-[#E5E2DB] text-left text-xs">
              <thead className="bg-[#F8F7F3] text-[11px] font-semibold tracking-[0.04em] text-[#606B79] uppercase">
                <tr>
                  <th scope="col" className="px-4 py-3">Filing ID</th>
                  <th scope="col" className="px-4 py-3">Form</th>
                  <th scope="col" className="px-4 py-3">Filing date</th>
                  <th scope="col" className="px-4 py-3">FY</th>
                  <th scope="col" className="px-4 py-3">Original values</th>
                  <th scope="col" className="px-4 py-3">Unit</th>
                  <th scope="col" className="px-4 py-3">Status</th>
                  <th scope="col" className="px-4 py-3 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E2DB]">
                {shownRows.map((row) => (
                  <tr
                    key={row.rowKey}
                    className={
                      row.statusTone === 'superseded'
                        ? 'bg-[#F8F7F3]/50 text-[#606B79]'
                        : 'hover:bg-[#F8F7F3]/60'
                    }
                  >
                    <td className="whitespace-nowrap px-4 py-3 font-mono font-medium text-[#182C44]">
                      {row.filingId}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-[#242A31]">{row.form}</td>
                    <td className="whitespace-nowrap px-4 py-3 tabular-nums text-[#242A31]">
                      {row.filedDisplay}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 tabular-nums text-[#606B79]">
                      {row.financialYear ? `FY ${row.financialYear}` : '—'}
                    </td>
                    <td className="max-w-[260px] px-4 py-3 text-[#242A31] tabular-nums">
                      <span className="line-clamp-2">{row.originalSummary}</span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-[#606B79]">
                      {row.originalUnit ?? '—'}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <span
                        className={`inline-block rounded border px-2 py-0.5 text-[11px] font-medium ${TONE_CLASS[row.statusTone]}`}
                      >
                        {row.statusLabel}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => onInspectRow(row)}
                        className="inline-flex items-center gap-1 rounded-md border border-[#E5E2DB] bg-white px-2.5 py-1 font-medium text-[#182C44] hover:border-[#182C44]"
                      >
                        <FileSearch className="h-3 w-3 text-[#966533]" aria-hidden="true" />
                        <span>Inspect</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile Card List (< md) */}
          <ul className="divide-y divide-[#E5E2DB] md:hidden">
            {shownRows.map((row) => (
              <li key={row.rowKey} className="space-y-2 p-4 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-semibold text-[#182C44]">
                        {row.filingId}
                      </span>
                      <span className="font-medium text-[#242A31]">{row.form}</span>
                    </div>
                    <p className="mt-0.5 text-[#606B79] tabular-nums">
                      Filed {row.filedDisplay}
                      {row.financialYear ? ` · FY ${row.financialYear}` : ''}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded border px-2 py-0.5 text-[11px] font-medium ${TONE_CLASS[row.statusTone]}`}
                  >
                    {row.statusLabel}
                  </span>
                </div>

                <div className="flex items-end justify-between gap-3">
                  <p className="min-w-0 text-[#242A31] tabular-nums">
                    {row.originalSummary}
                    {row.originalUnit ? ` (${row.originalUnit})` : ''}
                  </p>
                  <button
                    type="button"
                    onClick={() => onInspectRow(row)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[#E5E2DB] bg-white px-2.5 py-1 font-medium text-[#182C44] hover:border-[#182C44]"
                  >
                    <span>Inspect</span>
                  </button>
                </div>
              </li>
            ))}
          </ul>

          {/* Progressive Pagination Footer */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E5E2DB] bg-[#F8F7F3] px-4 py-3 text-xs text-[#606B79]">
            <span className="tabular-nums">
              Showing {shownRows.length} of {filteredRows.length}{' '}
              {filteredRows.length === 1 ? 'entry' : 'entries'}
            </span>
            {remaining > 0 && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setVisibleCount((prev) => prev + PAGE_STEP)}
                  className="rounded-md border border-[#E5E2DB] bg-white px-3 py-1 font-medium text-[#182C44] hover:border-[#182C44]"
                >
                  Show {Math.min(PAGE_STEP, remaining)} more
                </button>
                {remaining > PAGE_STEP && (
                  <button
                    type="button"
                    onClick={() => setVisibleCount(filteredRows.length)}
                    className="px-2 py-1 font-medium text-[#606B79] hover:text-[#182C44]"
                  >
                    Show all
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
