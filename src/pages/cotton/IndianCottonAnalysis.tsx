import { useEffect, useState } from "react";
import { API_BASE_URL } from "../../config";
import { INDIAN_COTTON_PARAMETER_GROUPS } from "./indianCottonReportConfig";

interface CategoryTypeOption {
  category: string;
  categoryType: string;
}

interface AnalysisRow {
  BARGAINNO?: unknown;
  STATION?: unknown;
  "Testing Date"?: unknown;
  [column: string]: unknown;
}

interface ParameterStat {
  average: number | null;
  min: number | null;
  max: number | null;
  range: number | null;
}

interface ParameterSummary {
  data: Record<string, ParameterStat>;
  columns: string[];
  totalLots: number;
  totalBales: number;
}

interface CottonQualityLimit {
  parameter_name: string;
  condition_operator: "<" | "<=" | ">" | ">=";
  threshold: number;
  is_active: boolean | null;
  category: string | null;
}

const SUMMARY_ROWS = [
  { key: "average", label: "Average", className: "bg-sky-50 text-sky-900" },
  { key: "min", label: "Min", className: "bg-emerald-50 text-emerald-900" },
  { key: "max", label: "Max", className: "bg-orange-50 text-orange-900" },
  { key: "range", label: "Range", className: "bg-red-100 font-extrabold text-red-900" },
] as const;

function pairKey(option: CategoryTypeOption): string {
  return JSON.stringify([option.category, option.categoryType]);
}

function matchesLimit(value: number, limit: CottonQualityLimit): boolean {
  switch (limit.condition_operator) {
    case "<":
      return value < limit.threshold;
    case "<=":
      return value <= limit.threshold;
    case ">":
      return value > limit.threshold;
    case ">=":
      return value >= limit.threshold;
  }
}

function formatStat(value: number | null | undefined): string {
  return value === null || value === undefined || !Number.isFinite(value) ? "—" : value.toFixed(2);
}

export default function IndianCottonAnalysis({
  onBack,
  onOpenLimits,
  categoryTypeOptions,
  year,
  limitsRefreshKey,
}: {
  onBack: () => void;
  onOpenLimits: () => void;
  categoryTypeOptions: CategoryTypeOption[];
  year: string;
  limitsRefreshKey: number;
}) {
  const [selectedPairKey, setSelectedPairKey] = useState("");
  const [selectedGroupKeys, setSelectedGroupKeys] = useState<string[]>([]);
  const [appliedPair, setAppliedPair] = useState<CategoryTypeOption | null>(null);
  const [appliedGroupKeys, setAppliedGroupKeys] = useState<string[]>([]);
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<AnalysisRow[]>([]);
  const [totalRows, setTotalRows] = useState(0);
  const [loadingRows, setLoadingRows] = useState(false);
  const [rowsError, setRowsError] = useState("");
  const [parameterSummary, setParameterSummary] = useState<ParameterSummary | null>(null);
  const [loadingSummary, setLoadingSummary] = useState(false);
  const [summaryError, setSummaryError] = useState("");
  const [limits, setLimits] = useState<CottonQualityLimit[]>([]);
  const [limitsError, setLimitsError] = useState("");

  const categoryPairs = Array.from(
    new Map(categoryTypeOptions.map((option) => [pairKey(option), option])).values(),
  );
  const selectedPair = categoryPairs.find((option) => pairKey(option) === selectedPairKey) || null;
  const appliedParameters = INDIAN_COTTON_PARAMETER_GROUPS
    .filter((group) => appliedGroupKeys.includes(group.key))
    .flatMap((group) => group.columns);

  useEffect(() => {
    let active = true;
    const loadLimits = async () => {
      setLimitsError("");
      try {
        const response = await fetch(`${API_BASE_URL}/api/cotton/quality-parameter-limits`);
        const result = await response.json();
        if (!response.ok || !result.success) {
          throw new Error(result.error || "Failed to load quality parameter limits.");
        }
        if (active) setLimits(result.data);
      } catch (error) {
        console.error("Failed to load analysis quality parameter limits:", error);
        if (active) {
          setLimitsError(error instanceof Error ? error.message : "Failed to load quality parameter limits.");
        }
      }
    };
    void loadLimits();
    return () => {
      active = false;
    };
  }, [limitsRefreshKey]);

  useEffect(() => {
    if (!appliedPair) {
      setRows([]);
      setTotalRows(0);
      return;
    }

    let active = true;
    const loadRows = async () => {
      setLoadingRows(true);
      setRowsError("");
      try {
        const filters = {
          Category: [appliedPair.category],
          "Category Type": [appliedPair.categoryType],
        };
        const query = new URLSearchParams({
          page: String(page),
          pageSize: "100",
          filters: JSON.stringify(filters),
          numericFilters: "{}",
        });
        if (year) query.set("year", year);
        const response = await fetch(`${API_BASE_URL}/api/indian-cotton-results/report?${query.toString()}`);
        const result = await response.json();
        if (!response.ok || !result.success) {
          throw new Error(result.error || "Failed to load category analysis.");
        }
        if (active) {
          setRows(result.data);
          setTotalRows(result.totalRows);
        }
      } catch (error) {
        console.error("Failed to load Indian cotton analysis rows:", error);
        if (active) setRowsError(error instanceof Error ? error.message : "Failed to load category analysis.");
      } finally {
        if (active) setLoadingRows(false);
      }
    };
    void loadRows();
    return () => {
      active = false;
    };
  }, [appliedPair, page, year]);

  useEffect(() => {
    if (!appliedPair) {
      setParameterSummary(null);
      return;
    }

    let active = true;
    const loadSummary = async () => {
      setLoadingSummary(true);
      setSummaryError("");
      try {
        const filters = {
          Category: [appliedPair.category],
          "Category Type": [appliedPair.categoryType],
        };
        const query = new URLSearchParams({
          filters: JSON.stringify(filters),
          numericFilters: "{}",
        });
        if (year) query.set("year", year);
        const response = await fetch(
          `${API_BASE_URL}/api/indian-cotton-results/report/parameter-summary?${query.toString()}`,
        );
        const result = await response.json();
        if (!response.ok || !result.success) {
          throw new Error(result.error || "Failed to load category parameter summary.");
        }
        if (active) setParameterSummary(result);
      } catch (error) {
        console.error("Failed to load Indian cotton analysis summary:", error);
        if (active) {
          setSummaryError(error instanceof Error ? error.message : "Failed to load category parameter summary.");
        }
      } finally {
        if (active) setLoadingSummary(false);
      }
    };
    void loadSummary();
    return () => {
      active = false;
    };
  }, [appliedPair, year]);

  const applyFilters = () => {
    if (!selectedPair || selectedGroupKeys.length === 0) return;
    setPage(1);
    setAppliedPair(selectedPair);
    setAppliedGroupKeys(selectedGroupKeys);
  };

  const selectedCategory = appliedPair?.category;

  return (
    <section className="space-y-5 rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
      <button
        type="button"
        onClick={onBack}
        className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-semibold text-gray-700 transition hover:bg-gray-50"
      >
        Back to Long Term Report
      </button>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-gray-800">Analysis</h2>
          <p className="mt-1 text-sm text-gray-500">
            Filter a category and type to review results and configured quality limits.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenLimits}
          className="rounded-lg border border-indigo-200 bg-indigo-50 px-4 py-2 text-sm font-semibold text-indigo-700 transition hover:bg-indigo-100"
        >
          Limits
        </button>
      </div>

      <div className="grid gap-4 rounded-xl border border-gray-200 bg-gray-50 p-4 lg:grid-cols-[minmax(16rem,1fr)_2fr_auto] lg:items-end">
        <label className="text-sm font-semibold text-gray-700">
          Category + Type
          <select
            value={selectedPairKey}
            onChange={(event) => setSelectedPairKey(event.target.value)}
            className="mt-1 block w-full rounded-lg border border-gray-300 bg-white px-3 py-2 font-normal"
          >
            <option value="">Select a category + type</option>
            {categoryPairs.map((option) => (
              <option key={pairKey(option)} value={pairKey(option)}>
                {option.category} — {option.categoryType}
              </option>
            ))}
          </select>
        </label>

        <fieldset>
          <legend className="mb-2 text-sm font-semibold text-gray-700">Parameter groups</legend>
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            {INDIAN_COTTON_PARAMETER_GROUPS.map((group) => (
              <label key={group.key} className="inline-flex items-center gap-2 text-sm text-gray-700">
                <input
                  type="checkbox"
                  checked={selectedGroupKeys.includes(group.key)}
                  onChange={() => setSelectedGroupKeys((current) =>
                    current.includes(group.key)
                      ? current.filter((key) => key !== group.key)
                      : [...current, group.key],
                  )}
                  className="rounded border-gray-300 text-red-700 focus:ring-red-600"
                />
                {group.label}
              </label>
            ))}
          </div>
        </fieldset>

        <button
          type="button"
          onClick={applyFilters}
          disabled={!selectedPair || selectedGroupKeys.length === 0 || loadingRows}
          className="rounded-lg bg-red-700 px-5 py-2 text-sm font-semibold text-white transition hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Apply
        </button>
      </div>

      {limitsError && (
        <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{limitsError}</p>
      )}
      {rowsError && (
        <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{rowsError}</p>
      )}
      {summaryError && (
        <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{summaryError}</p>
      )}

      <div className="overflow-auto rounded-lg border border-gray-200">
        <table className="min-w-max border-collapse text-left text-xs">
          <thead className="sticky top-0 z-10 bg-gray-100 text-gray-700">
            <tr>
              <th scope="col" className="whitespace-nowrap border-b border-r border-gray-200 px-3 py-2 font-semibold">
                Index No.
              </th>
              {(["BARGAINNO", "STATION", "Testing Date"] as const).map((column) => (
                <th key={column} scope="col" className="whitespace-nowrap border-b border-r border-gray-200 px-3 py-2 font-semibold">
                  {column}
                </th>
              ))}
              {appliedParameters.map((column) => (
                <th key={column} scope="col" className="whitespace-nowrap border-b border-r border-gray-200 px-3 py-2 font-semibold">
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {rows.map((row, rowIndex) => (
              <tr key={`${String(row.BARGAINNO ?? "")}-${rowIndex}`} className="hover:bg-gray-50">
                <td className="whitespace-nowrap border-r border-gray-100 px-3 py-2 text-gray-500">
                  {(page - 1) * 100 + rowIndex + 1}
                </td>
                {(["BARGAINNO", "STATION", "Testing Date"] as const).map((column) => (
                  <td key={column} className="whitespace-nowrap border-r border-gray-100 px-3 py-2 text-gray-700">
                    {row[column] === null || row[column] === undefined || row[column] === ""
                      ? "—"
                      : String(row[column])}
                  </td>
                ))}
                {appliedParameters.map((column) => {
                  const rawValue = row[column];
                  const numericValue = typeof rawValue === "number" ? rawValue : Number(rawValue);
                  const hasMatchingLimit = Number.isFinite(numericValue) && limits.some((limit) =>
                    limit.parameter_name === column
                    && limit.is_active !== false
                    && (!limit.category || limit.category === selectedCategory)
                    && matchesLimit(numericValue, limit),
                  );
                  return (
                    <td
                      key={column}
                      title={hasMatchingLimit ? "Matches a configured quality limit" : undefined}
                      className={`whitespace-nowrap border-r border-gray-100 px-3 py-2 ${
                        hasMatchingLimit ? "bg-yellow-200 font-bold text-red-700" : "text-gray-700"
                      }`}
                    >
                      {rawValue === null || rawValue === undefined || rawValue === ""
                        ? "—"
                        : String(rawValue)}
                    </td>
                  );
                })}
              </tr>
            ))}
            {!appliedPair && (
              <tr>
                <td colSpan={appliedParameters.length + 4} className="px-4 py-8 text-center text-sm text-gray-500">
                  Choose a category + type and at least one parameter group, then click Apply.
                </td>
              </tr>
            )}
            {appliedPair && !loadingRows && !rowsError && rows.length === 0 && (
              <tr>
                <td colSpan={appliedParameters.length + 4} className="px-4 py-8 text-center text-sm text-gray-500">
                  No matching results found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
        {loadingRows && <p className="px-4 py-8 text-center text-sm text-gray-500">Loading analysis results...</p>}
      </div>

      {appliedPair && (
        <>
          <div className="flex items-center justify-between gap-3 text-sm">
            <span className="text-gray-500">
              {totalRows === 0
                ? "No rows"
                : `Showing ${(page - 1) * 100 + 1}-${Math.min(page * 100, totalRows)} of ${totalRows.toLocaleString()}`}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setPage((current) => Math.max(1, current - 1))}
                disabled={page === 1 || loadingRows}
                className="rounded-lg border border-gray-300 px-3 py-2 font-semibold text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Previous
              </button>
              <button
                type="button"
                onClick={() => setPage((current) => current + 1)}
                disabled={page * 100 >= totalRows || loadingRows}
                className="rounded-lg border border-gray-300 px-3 py-2 font-semibold text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Next
              </button>
            </div>
          </div>

          <section className="space-y-3 rounded-xl border border-gray-200 bg-gray-50 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-bold text-gray-800">Parameter Summary</h3>
                <p className="mt-1 text-xs text-gray-500">
                  Statistics across all matching {appliedPair.category} — {appliedPair.categoryType} rows.
                </p>
              </div>
              {loadingSummary && <span className="text-xs font-medium text-gray-500">Calculating...</span>}
            </div>
            <div className="overflow-auto rounded-lg border border-gray-200 bg-white">
              <table className="min-w-max border-collapse text-left text-xs">
                <thead className="bg-gray-100 text-gray-700">
                  <tr>
                    <th scope="col" className="sticky left-0 border-b border-r border-gray-200 bg-gray-100 px-3 py-2 font-semibold">
                      Statistic
                    </th>
                    <th scope="col" className="whitespace-nowrap border-b border-r border-gray-200 px-3 py-2 font-semibold">
                      Total Lots
                    </th>
                    <th scope="col" className="whitespace-nowrap border-b border-r border-gray-200 px-3 py-2 font-semibold">
                      Total Bales
                    </th>
                    {appliedParameters.map((column) => (
                      <th key={column} scope="col" className="whitespace-nowrap border-b border-r border-gray-200 px-3 py-2 font-semibold">
                        {column}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {SUMMARY_ROWS.map((summaryRow) => (
                    <tr key={summaryRow.key} className={summaryRow.className}>
                      <th scope="row" className={`sticky left-0 whitespace-nowrap border-r border-gray-200 px-3 py-2 text-left ${summaryRow.className}`}>
                        {summaryRow.label}
                      </th>
                      {summaryRow.key === "average" && (
                        <>
                          <td rowSpan={4} className="whitespace-nowrap border-r border-gray-200 bg-white px-3 py-2 text-center align-middle font-bold text-gray-800">
                            {parameterSummary?.totalLots.toLocaleString() ?? "—"}
                          </td>
                          <td rowSpan={4} className="whitespace-nowrap border-r border-gray-200 bg-white px-3 py-2 text-center align-middle font-bold text-gray-800">
                            {parameterSummary?.totalBales.toLocaleString(undefined, { maximumFractionDigits: 2 }) ?? "—"}
                          </td>
                        </>
                      )}
                      {appliedParameters.map((column) => (
                        <td key={column} className="whitespace-nowrap border-r border-gray-200 px-3 py-2">
                          {formatStat(parameterSummary?.data[column]?.[summaryRow.key])}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </section>
  );
}
