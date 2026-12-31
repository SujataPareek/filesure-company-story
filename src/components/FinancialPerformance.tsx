import { useMemo, useState } from 'react';
import { AlertTriangle, BarChart3, FileSearch, Table2 } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { FinancialYearMetrics, ProcessedCompanyReport } from '../types/filings';
import {
  explainUnavailableMargin,
  formatAxisTick,
  formatCurrencyShort,
  formatExactCurrencyDisplay,
  formatPercentDisplay,
  getAccountsStatusLabel,
  paiseToChartNumber,
  pickChartScale,
} from '../utils/presentation';

interface FinancialPerformanceProps {
  report: ProcessedCompanyReport;
  onInspectFiling: (filingId: string) => void;
  onJumpToDataQuality: () => void;
}

interface ChartPoint {
  fy: string;
  axisLabel: string;
  revenueValue: number | null;
  profitValue: number | null;
  metrics: FinancialYearMetrics;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: ChartPoint }>;
  mode: 'revenue' | 'profit';
}

function FinancialTooltip({ active, payload, mode }: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0]?.payload;
  if (!point) return null;

  const { metrics } = point;
  const isMissing = metrics.accountsStatus === 'missing';
  const amount = mode === 'revenue' ? metrics.revenue : metrics.profit;
  const orig = mode === 'revenue' ? metrics.originalRevenue : metrics.originalProfit;

  return (
    <div className="max-w-[260px] rounded-lg border border-[#E5E2DB] bg-white p-3 text-xs text-[#242A31] shadow-sm">
      <div className="flex items-center justify-between gap-3 border-b border-[#E5E2DB] pb-1.5">
        <span className="font-semibold text-[#182C44]">FY {metrics.financialYear}</span>
        <span className="text-[11px] font-medium text-[#606B79]">
          {getAccountsStatusLabel(metrics.accountsStatus)}
        </span>
      </div>

      {isMissing || !amount ? (
        <p className="pt-2 text-[#606B79]">
          {metrics.accountsStatus === 'invalid_record' || metrics.accountsStatus === 'invalid_unit'
            ? 'Excluded from calculations pending data verification.'
            : metrics.accountsStatus === 'conflict'
              ? 'Unavailable because competing accounts conflict.'
              : 'Accounts not supplied for this financial year.'}
        </p>
      ) : (
        <div className="space-y-1.5 pt-2 tabular-nums">
          <div>
            <span className="text-[#606B79]">
              {mode === 'revenue' ? 'Revenue: ' : metrics.profitDirection === 'loss' ? 'Loss: ' : 'Profit: '}
            </span>
            <span
              className={`font-semibold ${
                mode === 'profit' && amount.paise < 0n
                  ? 'text-[#AD4046]'
                  : mode === 'profit' && amount.paise > 0n
                    ? 'text-[#237458]'
                    : 'text-[#182C44]'
              }`}
            >
              {formatExactCurrencyDisplay(amount.paise)}
            </span>
          </div>
          <div className="text-[#606B79]">
            ({formatCurrencyShort(amount.paise)})
          </div>
          {orig && (
            <div className="text-[#606B79]">
              Original: {orig.value} {orig.unit}
            </div>
          )}
          {mode === 'profit' && metrics.profitMarginPercent !== null && (
            <div className="text-[#606B79]">
              Margin: {formatPercentDisplay(metrics.profitMarginPercent)}
            </div>
          )}
          {metrics.traceability.selectedAccountsFilingId && (
            <div className="font-mono text-[11px] text-[#606B79]">
              Filing: {metrics.traceability.selectedAccountsFilingId}
            </div>
          )}
          {metrics.hasSuspiciousVariation && (
            <p className="rounded border border-[#E5E2DB] bg-[#F2EBDF] px-2 py-1 text-[11px] text-[#96600E]">
              Unusual reported figure — verify source unit.
            </p>
          )}
          {metrics.accountsStatus === 'revised' && (
            <p className="text-[11px] font-medium text-[#966533]">
              Uses revised accounts filing.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

interface CustomDotProps {
  cx?: number;
  cy?: number;
  index?: number;
  totalPoints?: number;
  payload?: ChartPoint;
  onSelectFy?: (fy: string) => void;
}

function RevenueDot({ cx, cy, index = 0, totalPoints = 1, payload, onSelectFy }: CustomDotProps) {
  if (cx === undefined || cy === undefined || !payload || payload.revenueValue === null) {
    return null;
  }
  const { metrics } = payload;

  if (metrics.hasSuspiciousVariation) {
    const anchor =
      index === 0 ? 'start' : index === totalPoints - 1 ? 'end' : 'middle';
    return (
      <g
        style={onSelectFy ? { cursor: 'pointer' } : undefined}
        onClick={() => onSelectFy?.(metrics.financialYear)}
        role="button"
        aria-label={`Inspect flagged FY ${metrics.financialYear}`}
      >
        <line
          x1={cx}
          y1={cy - 7}
          x2={cx}
          y2={cy - 18}
          stroke="#96600E"
          strokeWidth={1.25}
          strokeDasharray="2 2"
        />
        <circle cx={cx} cy={cy} r={6} fill="#FFFFFF" stroke="#96600E" strokeWidth={2.5} />
        <circle cx={cx} cy={cy} r={2} fill="#96600E" />
        <circle cx={cx} cy={cy - 22} r={5.5} fill="#F2EBDF" stroke="#96600E" strokeWidth={1.75} />
        <text
          x={cx}
          y={cy - 19}
          textAnchor="middle"
          fill="#96600E"
          fontSize={9}
          fontWeight={700}
        >
          !
        </text>
        <text
          x={cx}
          y={cy - 31}
          textAnchor={anchor}
          fill="#96600E"
          fontSize={10}
          fontWeight={600}
        >
          {shortenFyTick(metrics.financialYear)}
        </text>
      </g>
    );
  }
  if (metrics.accountsStatus === 'revised') {
    return (
      <circle
        cx={cx}
        cy={cy}
        r={5}
        fill="#FFFFFF"
        stroke="#966533"
        strokeWidth={2.5}
        style={onSelectFy ? { cursor: 'pointer' } : undefined}
        onClick={() => onSelectFy?.(metrics.financialYear)}
      />
    );
  }
  return (
    <circle
      cx={cx}
      cy={cy}
      r={4}
      fill="#182C44"
      stroke="#FFFFFF"
      strokeWidth={1.5}
      style={onSelectFy ? { cursor: 'pointer' } : undefined}
      onClick={() => onSelectFy?.(metrics.financialYear)}
    />
  );
}

function shortenFyTick(fy: string): string {
  // "2016-17" -> "16–17"
  const match = /^(\d{4})-(\d{2})$/.exec(fy);
  if (!match) return fy;
  return `${match[1]?.slice(2)}–${match[2]}`;
}

export function FinancialPerformance({
  report,
  onInspectFiling,
  onJumpToDataQuality,
}: FinancialPerformanceProps) {
  const [viewMode, setViewMode] = useState<'chart' | 'table'>('chart');
  const [selectedFy, setSelectedFy] = useState<string | null>(null);

  const { financialYears, coverage } = report.derived;
  const scaleMeta = useMemo(() => pickChartScale(financialYears), [financialYears]);

  const chartData = useMemo<ChartPoint[]>(
    () =>
      financialYears.map((fy) => ({
        fy: fy.financialYear,
        axisLabel: fy.hasSuspiciousVariation
          ? `${shortenFyTick(fy.financialYear)}*`
          : shortenFyTick(fy.financialYear),
        revenueValue: fy.revenue ? paiseToChartNumber(fy.revenue.paise, scaleMeta) : null,
        profitValue: fy.profit ? paiseToChartNumber(fy.profit.paise, scaleMeta) : null,
        metrics: fy,
      })),
    [financialYears, scaleMeta],
  );

  const hasAnyAccounts = coverage.reportedAccountsYears.length > 0;
  const gapYears = financialYears.filter((y) => y.revenue === null);
  const flaggedYears = financialYears.filter((y) => y.hasSuspiciousVariation);
  const revisedYears = financialYears.filter((y) => y.accountsStatus === 'revised');

  const activeDetailYear = useMemo(() => {
    if (!selectedFy) return null;
    return financialYears.find((y) => y.financialYear === selectedFy) ?? null;
  }, [financialYears, selectedFy]);

  return (
    <section
      id="financials"
      aria-labelledby="financials-heading"
      className="scroll-mt-20 border-t border-[#E5E2DB] pt-10 pb-10"
    >
      <div className="mb-5 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <h2
            id="financials-heading"
            className="font-serif text-2xl font-semibold text-[#182C44]"
          >
            Financial Performance
          </h2>
          <p className="text-sm text-[#606B79]">
            {viewMode === 'chart'
              ? `Figures converted into ${scaleMeta.axisLabel} for comparison. Original reported units remain available in tooltips and source inspection.`
              : 'Exact year-by-year figures converted to INR alongside originally reported values and units.'}
          </p>
        </div>

        {/* Chart / Table Toggle */}
        {financialYears.length > 0 && (
          <div
            className="inline-flex w-fit rounded-lg border border-[#E5E2DB] bg-white p-1"
            role="group"
            aria-label="Financial data view mode"
          >
            <button
              type="button"
              onClick={() => setViewMode('chart')}
              aria-pressed={viewMode === 'chart'}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                viewMode === 'chart'
                  ? 'bg-[#182C44] text-white'
                  : 'text-[#606B79] hover:text-[#182C44]'
              }`}
            >
              <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Charts</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              aria-pressed={viewMode === 'table'}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                viewMode === 'table'
                  ? 'bg-[#182C44] text-white'
                  : 'text-[#606B79] hover:text-[#182C44]'
              }`}
            >
              <Table2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Table</span>
            </button>
          </div>
        )}
      </div>

      {!hasAnyAccounts ? (
        <div className="rounded-xl border border-[#E5E2DB] bg-white p-6 text-sm text-[#606B79]">
          No valid financial accounts are available to chart. Any other filings remain visible in
          the timeline, data reliability report, and source filing explorer below.
        </div>
      ) : viewMode === 'chart' ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* A. Revenue Trend Line Chart */}
            <article className="min-w-0 rounded-xl border border-[#E5E2DB] bg-white p-5">
              <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-sm font-semibold text-[#182C44]">Revenue trend</h3>
                <span className="text-xs text-[#606B79]">{scaleMeta.axisLabel}</span>
              </div>

              <div className="h-[260px] w-full min-w-0 sm:h-[280px]" role="img" aria-label={`Revenue trend line chart in ${scaleMeta.axisLabel} across ${financialYears.length} financial years. Use Table view or the year selector below for exact accessible figures.`}>
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartData} margin={{ top: 44, right: 16, left: 4, bottom: 8 }}>
                    <CartesianGrid stroke="#E5E2DB" strokeDasharray="3 3" vertical={false} />
                    <XAxis
                      dataKey="axisLabel"
                      tick={{ fill: '#606B79', fontSize: 12 }}
                      axisLine={{ stroke: '#E5E2DB' }}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fill: '#606B79', fontSize: 12 }}
                      axisLine={false}
                      tickLine={false}
                      width={46}
                      tickFormatter={(v: number) => formatAxisTick(v, scaleMeta)}
                      domain={[0, 'auto']}
                    />
                    {gapYears.map((gap) => (
                      <ReferenceLine
                        key={`rev-gap-${gap.financialYear}`}
                        x={
                          gap.hasSuspiciousVariation
                            ? `${shortenFyTick(gap.financialYear)}*`
                            : shortenFyTick(gap.financialYear)
                        }
                        stroke="#D5CFC3"
                        strokeDasharray="4 4"
                      />
                    ))}
                    <Tooltip
                      content={<FinancialTooltip mode="revenue" />}
                      cursor={{ stroke: '#E5E2DB', strokeWidth: 1 }}
                    />
                    <Line
                      type="monotone"
                      dataKey="revenueValue"
                      stroke="#182C44"
                      strokeWidth={2.25}
                      connectNulls={false}
                      isAnimationActive={false}
                      dot={(dotProps) => (
                        <RevenueDot
                          key={`rev-dot-${dotProps.payload?.fy ?? dotProps.index}`}
                          cx={dotProps.cx}
                          cy={dotProps.cy}
                          index={dotProps.index}
                          totalPoints={chartData.length}
                          payload={dotProps.payload}
                          onSelectFy={(fy) => setSelectedFy(fy)}
                        />
                      )}
                      activeDot={{ r: 6, fill: '#182C44', stroke: '#FFFFFF', strokeWidth: 2 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </article>

            {/* B. Profit & Loss Bar Chart */}
            <article className="min-w-0 rounded-xl border border-[#E5E2DB] bg-white p-5">
              <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-sm font-semibold text-[#182C44]">Profit and loss</h3>
                <span className="text-xs text-[#606B79]">{scaleMeta.axisLabel}</span>
              </div>

              <div className="h-[260px] w-full min-w-0 sm:h-[280px]" role="img" aria-label={`Profit and loss bar chart in ${scaleMeta.axisLabel} with visible zero baseline across ${financialYears.length} financial years. Use Table view or the year selector below for exact accessible figures.`}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 44, right: 16, left: 4, bottom: 8 }}>
                    <CartesianGrid stroke="#E5E2DB" strokeDasharray="3 3" vertical={false} />
                    <XAxis
                      dataKey="axisLabel"
                      tick={{ fill: '#606B79', fontSize: 12 }}
                      axisLine={{ stroke: '#E5E2DB' }}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fill: '#606B79', fontSize: 12 }}
                      axisLine={false}
                      tickLine={false}
                      width={46}
                      tickFormatter={(v: number) => formatAxisTick(v, scaleMeta)}
                    />
                    <ReferenceLine y={0} stroke="#182C44" strokeWidth={1.25} />
                    {gapYears.map((gap) => (
                      <ReferenceLine
                        key={`prof-gap-${gap.financialYear}`}
                        x={
                          gap.hasSuspiciousVariation
                            ? `${shortenFyTick(gap.financialYear)}*`
                            : shortenFyTick(gap.financialYear)
                        }
                        stroke="#D5CFC3"
                        strokeDasharray="4 4"
                      />
                    ))}
                    <Tooltip
                      content={<FinancialTooltip mode="profit" />}
                      cursor={{ fill: '#F8F7F3' }}
                    />
                    <Bar
                      dataKey="profitValue"
                      maxBarSize={42}
                      isAnimationActive={false}
                      radius={[3, 3, 0, 0]}
                      label={(labelProps) => {
                        const idx = typeof labelProps.index === 'number' ? labelProps.index : -1;
                        const entry = chartData[idx];
                        if (!entry || !entry.metrics.hasSuspiciousVariation || entry.profitValue === null) {
                          return <g />;
                        }
                        const x = Number(labelProps.x ?? 0);
                        const y = Number(labelProps.y ?? 0);
                        const width = Number(labelProps.width ?? 0);
                        const height = Number(labelProps.height ?? 0);
                        const centerX = x + width / 2;
                        const topY = Math.min(y, y + height);
                        const anchor =
                          idx === 0
                            ? 'start'
                            : idx === chartData.length - 1
                              ? 'end'
                              : 'middle';
                        // Keep mathematically true bar height; place an elevated amber marker + FY label above it
                        return (
                          <g
                            style={{ cursor: 'pointer' }}
                            onClick={() => setSelectedFy(entry.fy)}
                            role="button"
                            aria-label={`Inspect flagged FY ${entry.fy}`}
                          >
                            <line
                              x1={centerX}
                              y1={topY - 2}
                              x2={centerX}
                              y2={topY - 18}
                              stroke="#96600E"
                              strokeWidth={1.25}
                              strokeDasharray="2 2"
                            />
                            <circle
                              cx={centerX}
                              cy={topY - 23}
                              r={6}
                              fill="#F2EBDF"
                              stroke="#96600E"
                              strokeWidth={1.75}
                            />
                            <text
                              x={centerX}
                              y={topY - 19.5}
                              textAnchor="middle"
                              fill="#96600E"
                              fontSize={9}
                              fontWeight={700}
                            >
                              !
                            </text>
                            <text
                              x={centerX}
                              y={topY - 33}
                              textAnchor={anchor}
                              fill="#96600E"
                              fontSize={10}
                              fontWeight={600}
                            >
                              {shortenFyTick(entry.fy)}
                            </text>
                          </g>
                        );
                      }}
                    >
                      {chartData.map((entry) => {
                        const isNeg = entry.profitValue !== null && entry.profitValue < 0;
                        const isFlagged = entry.metrics.hasSuspiciousVariation;
                        const isRevised = entry.metrics.accountsStatus === 'revised';
                        const fill = isFlagged
                          ? '#96600E'
                          : isNeg
                            ? '#AD4046'
                            : '#237458';
                        return (
                          <Cell
                            key={`cell-${entry.fy}`}
                            fill={fill}
                            stroke={isRevised ? '#966533' : fill}
                            strokeWidth={isRevised ? 2 : 0}
                            style={{ cursor: 'pointer' }}
                            onClick={() => setSelectedFy(entry.fy)}
                          />
                        );
                      })}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </article>
          </div>

          {/* Shared Legend */}
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-lg border border-[#E5E2DB] bg-white px-4 py-2.5 text-xs text-[#606B79]">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#182C44]" aria-hidden="true" />
              Revenue
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#237458]" aria-hidden="true" />
              Profit
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#AD4046]" aria-hidden="true" />
              Loss (below zero)
            </span>
            {revisedYears.length > 0 && (
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full border-2 border-[#966533] bg-white" aria-hidden="true" />
                Revised accounts
              </span>
            )}
            {flaggedYears.length > 0 && (
              <span className="inline-flex items-center gap-1.5 text-[#96600E]">
                <span className="inline-flex h-3.5 w-3.5 items-center justify-center rounded-full border border-[#96600E] bg-[#F2EBDF] text-[9px] font-bold leading-none text-[#96600E]" aria-hidden="true">
                  !
                </span>
                Flagged (*) — verify reported unit (bar height remains true to scale)
              </span>
            )}
            {gapYears.length > 0 && (
              <span className="inline-flex items-center gap-1.5">
                <span className="w-4 border-t border-dashed border-[#A69E8E]" aria-hidden="true" />
                Gap (missing or excluded — never plotted as zero)
              </span>
            )}
          </div>

          {/* Accessible Keyboard / Touch Year Inspector */}
          <div className="rounded-xl border border-[#E5E2DB] bg-white p-4">
            <p className="mb-2.5 text-xs font-medium text-[#606B79]">
              Select a financial year to inspect exact figures and source filing:
            </p>
            <div
              className="grid grid-cols-3 gap-2 sm:flex sm:flex-wrap sm:gap-1.5"
              role="group"
              aria-label="Inspect exact year figures"
            >
              {financialYears.map((fy) => {
                const isSelected = selectedFy === fy.financialYear;
                return (
                  <button
                    key={fy.financialYear}
                    type="button"
                    onClick={() =>
                      setSelectedFy((prev) => (prev === fy.financialYear ? null : fy.financialYear))
                    }
                    aria-pressed={isSelected}
                    className={`min-h-[38px] whitespace-nowrap rounded-md border px-2 py-2 text-center text-xs font-medium tabular-nums transition-colors sm:min-h-0 sm:px-2.5 sm:py-1 ${
                      isSelected
                        ? 'border-[#182C44] bg-[#182C44] text-white'
                        : fy.hasSuspiciousVariation
                          ? 'border-[#D9B886] bg-[#F2EBDF] text-[#96600E] hover:border-[#96600E]'
                          : fy.revenue === null
                            ? 'border-dashed border-[#CBC5B8] bg-[#F8F7F3] text-[#606B79] hover:border-[#182C44]'
                            : 'border-[#E5E2DB] bg-white text-[#242A31] hover:border-[#182C44]'
                    }`}
                  >
                    {fy.financialYear}
                    {fy.hasSuspiciousVariation ? '*' : ''}
                  </button>
                );
              })}
            </div>

            {activeDetailYear && (
              <div className="mt-3 flex flex-col gap-3 rounded-lg border border-[#E5E2DB] bg-[#F8F7F3] p-3.5 text-xs sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-1 tabular-nums">
                  <p className="font-semibold text-[#182C44]">
                    FY {activeDetailYear.financialYear} ·{' '}
                    <span className="font-normal text-[#606B79]">
                      {getAccountsStatusLabel(activeDetailYear.accountsStatus)}
                    </span>
                  </p>
                  {activeDetailYear.revenue && activeDetailYear.profit ? (
                    <p className="text-[#242A31]">
                      Revenue {formatExactCurrencyDisplay(activeDetailYear.revenue.paise)} ·{' '}
                      <span
                        className={
                          activeDetailYear.profit.paise < 0n
                            ? 'font-medium text-[#AD4046]'
                            : 'font-medium text-[#237458]'
                        }
                      >
                        {activeDetailYear.profit.paise < 0n ? 'Loss ' : 'Profit '}
                        {formatExactCurrencyDisplay(activeDetailYear.profit.paise)}
                      </span>{' '}
                      · Margin{' '}
                      {activeDetailYear.profitMarginPercent !== null
                        ? formatPercentDisplay(activeDetailYear.profitMarginPercent)
                        : explainUnavailableMargin(activeDetailYear.profitMarginUnavailableReason)}
                    </p>
                  ) : (
                    <p className="text-[#606B79]">
                      {activeDetailYear.accountsStatus === 'missing'
                        ? 'Accounts were not supplied for this financial year.'
                        : activeDetailYear.accountsStatus === 'conflict'
                          ? 'Figures unavailable until conflicting accounts filings are reviewed.'
                          : 'Figures excluded because the filing record requires verification.'}
                    </p>
                  )}
                  {activeDetailYear.originalRevenue && (
                    <p className="text-[#606B79]">
                      Original reported: revenue {activeDetailYear.originalRevenue.value}{' '}
                      {activeDetailYear.originalRevenue.unit}, profit{' '}
                      {activeDetailYear.originalProfit?.value}{' '}
                      {activeDetailYear.originalProfit?.unit}
                    </p>
                  )}
                </div>

                {(activeDetailYear.traceability.selectedAccountsFilingId ||
                  activeDetailYear.traceability.excludedAccountsFilingIds[0] ||
                  activeDetailYear.traceability.conflictingAccountsFilingIds[0]) && (
                  <button
                    type="button"
                    onClick={() => {
                      const targetId =
                        activeDetailYear.traceability.selectedAccountsFilingId ??
                        activeDetailYear.traceability.excludedAccountsFilingIds[0] ??
                        activeDetailYear.traceability.conflictingAccountsFilingIds[0];
                      if (targetId) onInspectFiling(targetId);
                    }}
                    className="inline-flex w-fit shrink-0 items-center gap-1.5 rounded-lg border border-[#E5E2DB] bg-white px-3 py-1.5 text-xs font-medium text-[#182C44] hover:border-[#182C44]"
                  >
                    <FileSearch className="h-3.5 w-3.5 text-[#966533]" aria-hidden="true" />
                    <span>Inspect source filing</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {flaggedYears.length > 0 && (
            <div className="flex flex-col gap-2 rounded-lg border border-[#E0CFAF] bg-[#F2EBDF]/70 p-3.5 text-xs text-[#242A31] sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-2">
                <AlertTriangle
                  className="mt-0.5 h-4 w-4 shrink-0 text-[#96600E]"
                  aria-hidden="true"
                />
                <p>
                  <strong>
                    {flaggedYears.map((y, idx) => (
                      <span key={y.financialYear}>
                        {idx > 0 ? ', ' : ''}
                        <span className="whitespace-nowrap">FY {y.financialYear}</span>
                      </span>
                    ))}{' '}
                    (*)
                  </strong>{' '}
                  displays figures strictly as reported pending manual verification. Reported units
                  were not altered automatically, so sharp dips or jumps may reflect scale or unit
                  differences.
                </p>
              </div>
              <button
                type="button"
                onClick={onJumpToDataQuality}
                className="w-fit shrink-0 font-medium text-[#96600E] underline underline-offset-2 hover:text-[#182C44]"
              >
                See explanation
              </button>
            </div>
          )}
        </div>
      ) : (
        /* Accessible Year-by-Year Table View */
        <div className="overflow-hidden rounded-xl border border-[#E5E2DB] bg-white">
          <div className="overflow-x-auto">
            <table className="min-w-[720px] w-full divide-y divide-[#E5E2DB] text-left text-sm">
              <thead className="bg-[#F8F7F3] text-xs font-semibold tracking-[0.03em] text-[#606B79] uppercase">
                <tr>
                  <th scope="col" className="px-4 py-3">Financial year</th>
                  <th scope="col" className="px-4 py-3 text-right">Revenue (INR)</th>
                  <th scope="col" className="px-4 py-3 text-right">Profit / Loss (INR)</th>
                  <th scope="col" className="px-4 py-3 text-right">Margin</th>
                  <th scope="col" className="px-4 py-3">Status</th>
                  <th scope="col" className="px-4 py-3 text-right">Source</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E2DB]">
                {financialYears.map((fy) => {
                  const sourceId =
                    fy.traceability.selectedAccountsFilingId ??
                    fy.traceability.conflictingAccountsFilingIds[0] ??
                    fy.traceability.excludedAccountsFilingIds[0] ??
                    null;

                  return (
                    <tr
                      key={fy.financialYear}
                      className={
                        fy.hasSuspiciousVariation
                          ? 'bg-[#F2EBDF]/50'
                          : fy.accountsStatus === 'missing'
                            ? 'bg-[#F8F7F3]/60'
                            : 'hover:bg-[#F8F7F3]/50'
                      }
                    >
                      <td className="whitespace-nowrap px-4 py-3 font-medium text-[#182C44] tabular-nums">
                        FY {fy.financialYear}
                        {fy.isPotentiallyPartialYear && (
                          <span className="ml-2 block text-[11px] font-normal text-[#606B79] sm:inline">
                            (potentially partial)
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">
                        {fy.revenue ? (
                          <div>
                            <div className="font-medium text-[#242A31]">
                              {formatExactCurrencyDisplay(fy.revenue.paise)}
                            </div>
                            <div className="text-[11px] text-[#606B79]">
                              {formatCurrencyShort(fy.revenue.paise)} · {fy.originalRevenue?.value}{' '}
                              {fy.originalRevenue?.unit}
                            </div>
                          </div>
                        ) : (
                          <span className="text-xs text-[#606B79]">
                            {fy.accountsStatus === 'missing' ? 'Not supplied' : 'Excluded'}
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">
                        {fy.profit ? (
                          <div>
                            <div
                              className={`font-medium ${
                                fy.profit.paise < 0n
                                  ? 'text-[#AD4046]'
                                  : fy.profit.paise > 0n
                                    ? 'text-[#237458]'
                                    : 'text-[#242A31]'
                              }`}
                            >
                              {formatExactCurrencyDisplay(fy.profit.paise)}
                            </div>
                            <div className="text-[11px] text-[#606B79]">
                              {fy.profitDirection === 'loss'
                                ? 'Loss'
                                : fy.profitDirection === 'profit'
                                  ? 'Profit'
                                  : 'Breakeven'}{' '}
                              · {fy.originalProfit?.value} {fy.originalProfit?.unit}
                            </div>
                          </div>
                        ) : (
                          <span className="text-xs text-[#606B79]">
                            {fy.accountsStatus === 'missing' ? 'Not supplied' : 'Excluded'}
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">
                        {fy.profitMarginPercent !== null ? (
                          <span
                            className={
                              fy.profitMarginPercent < 0 ? 'text-[#AD4046]' : 'text-[#242A31]'
                            }
                          >
                            {formatPercentDisplay(fy.profitMarginPercent)}
                          </span>
                        ) : (
                          <span className="text-xs text-[#606B79]">
                            {explainUnavailableMargin(fy.profitMarginUnavailableReason)}
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs">
                        <div className="flex flex-col gap-0.5">
                          <span
                            className={`font-medium ${
                              fy.hasSuspiciousVariation || fy.accountsStatus === 'conflict'
                                ? 'text-[#96600E]'
                                : fy.accountsStatus === 'revised'
                                  ? 'text-[#966533]'
                                  : 'text-[#242A31]'
                            }`}
                          >
                            {getAccountsStatusLabel(fy.accountsStatus)}
                            {fy.hasSuspiciousVariation ? ' · Review' : ''}
                          </span>
                          {fy.yoyRevenue.isPotentiallyNonComparable && (
                            <span className="text-[11px] text-[#606B79]">
                              Partial baseline
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        {sourceId ? (
                          <button
                            type="button"
                            onClick={() => onInspectFiling(sourceId)}
                            className="inline-flex items-center gap-1 rounded-md border border-[#E5E2DB] bg-white px-2.5 py-1 text-xs font-medium text-[#182C44] hover:border-[#182C44]"
                          >
                            <span>{sourceId}</span>
                          </button>
                        ) : (
                          <span className="text-xs text-[#606B79]">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
