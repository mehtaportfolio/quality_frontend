import { useEffect, useState } from "react";
import * as XLSX from "xlsx";
import { API_BASE_URL } from "../../config";
import { formatDateDdMmYy } from "../../utils/dateFormat";
import {
  formatIndianCottonCgValue,
  formatIndianCottonNumericValue,
  INDIAN_COTTON_PARAMETER_GROUPS,
  matchesIndianCottonQualityBounds,
  matchesIndianCottonQualityThreshold,
  type IndianCottonQualityLimit,
} from "./indianCottonReportConfig";

interface CategoryTypeOption {
  category: string;
  categoryType: string;
}

const ALL_CATEGORY_TYPE_PAIRS = "__all_category_type_pairs__";

type AnalysisDateColumn = "Arrival date" | "Testing Date";

interface AnalysisDateFilter {
  column: AnalysisDateColumn;
  from: string;
  to: string;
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

const SUMMARY_ROWS = [
  { key: "average", label: "Average", className: "bg-sky-50 text-sky-900" },
  { key: "min", label: "Min", className: "bg-emerald-50 text-emerald-900" },
  { key: "max", label: "Max", className: "bg-orange-50 text-orange-900" },
  { key: "range", label: "Range", className: "bg-red-100 font-extrabold text-red-900" },
] as const;

function pairKey(option: CategoryTypeOption): string {
  return JSON.stringify([option.category, option.categoryType]);
}

function CategoryTypeMultiSelect({
  options,
  selectedKeys,
  onChange,
}: {
  options: CategoryTypeOption[];
  selectedKeys: string[];
  onChange: (keys: string[]) => void;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState("");
  const allSelected = selectedKeys.includes(ALL_CATEGORY_TYPE_PAIRS)
    || (options.length > 0 && options.every((option) => selectedKeys.includes(pairKey(option))));
  const selectedCount = allSelected ? options.length : selectedKeys.length;
  const matchingOptions = options.filter((option) =>
    `${option.category} ${option.categoryType}`.toLowerCase().includes(search.toLowerCase()),
  );

  const toggleAll = () => onChange(allSelected ? [] : [ALL_CATEGORY_TYPE_PAIRS]);
  const toggleOption = (option: CategoryTypeOption) => {
    const next = new Set(allSelected ? options.map(pairKey) : selectedKeys);
    const key = pairKey(option);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    onChange(next.size === options.length ? [ALL_CATEGORY_TYPE_PAIRS] : [...next]);
  };

  return (
    <div className="relative min-w-64 text-sm">
      <button
        type="button"
        aria-expanded={isOpen}
        aria-label="Choose category and type filters"
        onClick={() => setIsOpen((open) => !open)}
        className="flex w-full items-center justify-between gap-3 rounded-lg border border-gray-300 bg-white px-3 py-2 text-left text-gray-700"
      >
        <span>
          {allSelected
            ? "All"
            : selectedCount > 0
              ? `${selectedCount} selected`
              : "Select category + type"}
        </span>
        <span aria-hidden="true">{isOpen ? "▲" : "▼"}</span>
      </button>
      {isOpen && (
        <div className="absolute z-20 mt-1 max-h-80 w-full overflow-hidden rounded-lg border border-gray-300 bg-white shadow-lg">
          <div className="border-b border-gray-200 p-2">
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              aria-label="Search category and type options"
              placeholder="Search..."
              className="w-full rounded border border-gray-300 px-2 py-1.5 text-sm"
            />
          </div>
          <div className="max-h-64 overflow-y-auto p-2">
            <label className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 font-semibold text-gray-800 hover:bg-gray-50">
              <input
                type="checkbox"
                checked={allSelected}
                onChange={toggleAll}
                className="rounded border-gray-300 text-red-700 focus:ring-red-600"
              />
              All
            </label>
            {matchingOptions.map((option) => {
              const key = pairKey(option);
              return (
                <label key={key} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-gray-700 hover:bg-gray-50">
                  <input
                    type="checkbox"
                    checked={allSelected || selectedKeys.includes(key)}
                    onChange={() => toggleOption(option)}
                    className="rounded border-gray-300 text-red-700 focus:ring-red-600"
                  />
                  <span>{option.category} — {option.categoryType}</span>
                </label>
              );
            })}
            {matchingOptions.length === 0 && (
              <p className="px-2 py-3 text-center text-xs text-gray-500">No matching category + type values.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function addAnalysisDateFilter(query: URLSearchParams, dateFilter: AnalysisDateFilter | null) {
  if (!dateFilter) return;
  query.set("dateColumn", dateFilter.column);
  query.set("dateFrom", dateFilter.from);
  query.set("dateTo", dateFilter.to);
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
  const [selectedPairKeys, setSelectedPairKeys] = useState<string[]>([]);
  const [selectedGroupKeys, setSelectedGroupKeys] = useState<string[]>([]);
  const [appliedPairSelection, setAppliedPairSelection] = useState<{
    pairs: CategoryTypeOption[];
    all: boolean;
  } | null>(null);
  const [appliedGroupKeys, setAppliedGroupKeys] = useState<string[]>([]);
  const [draftDateColumn, setDraftDateColumn] = useState<AnalysisDateColumn>("Arrival date");
  const [draftDateFrom, setDraftDateFrom] = useState("");
  const [draftDateTo, setDraftDateTo] = useState("");
  const [dateFilter, setDateFilter] = useState<AnalysisDateFilter | null>(null);
  const [dateFilterError, setDateFilterError] = useState("");
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<AnalysisRow[]>([]);
  const [totalRows, setTotalRows] = useState(0);
  const [loadingRows, setLoadingRows] = useState(false);
  const [rowsError, setRowsError] = useState("");
  const [parameterSummary, setParameterSummary] = useState<ParameterSummary | null>(null);
  const [loadingSummary, setLoadingSummary] = useState(false);
  const [summaryError, setSummaryError] = useState("");
  const [downloadingExcel, setDownloadingExcel] = useState(false);
  const [downloadError, setDownloadError] = useState("");
  const [limits, setLimits] = useState<IndianCottonQualityLimit[]>([]);
  const [limitsError, setLimitsError] = useState("");

  const categoryPairs = Array.from(
    new Map(categoryTypeOptions.map((option) => [pairKey(option), option])).values(),
  );
  const appliedParameters = INDIAN_COTTON_PARAMETER_GROUPS
    .filter((group) => appliedGroupKeys.includes(group.key))
    .flatMap((group) => group.columns);
  const appliedCategories = new Set(appliedPairSelection?.pairs.map((option) => option.category) ?? []);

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
    if (!appliedPairSelection) {
      setRows([]);
      setTotalRows(0);
      return;
    }

    let active = true;
    const loadRows = async () => {
      setLoadingRows(true);
      setRowsError("");
      try {
        const query = new URLSearchParams({
          page: String(page),
          pageSize: "100",
          filters: JSON.stringify({}),
          numericFilters: "{}",
        });
        if (!appliedPairSelection.all) {
          query.set("categoryTypePairs", JSON.stringify(appliedPairSelection.pairs));
        }
        addAnalysisDateFilter(query, dateFilter);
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
  }, [appliedPairSelection, dateFilter, page, year]);

  useEffect(() => {
    if (!appliedPairSelection) {
      setParameterSummary(null);
      return;
    }

    let active = true;
    const loadSummary = async () => {
      setLoadingSummary(true);
      setSummaryError("");
      try {
        const query = new URLSearchParams({
          filters: JSON.stringify({}),
          numericFilters: "{}",
        });
        if (!appliedPairSelection.all) {
          query.set("categoryTypePairs", JSON.stringify(appliedPairSelection.pairs));
        }
        addAnalysisDateFilter(query, dateFilter);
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
  }, [appliedPairSelection, dateFilter, year]);

  const downloadExcel = async () => {
    if (!appliedPairSelection || !parameterSummary) return;

    setDownloadingExcel(true);
    setDownloadError("");
    try {
      const exportPageSize = 250;
      const fetchPage = async (requestedPage: number) => {
        const query = new URLSearchParams({
          page: String(requestedPage),
          pageSize: String(exportPageSize),
          filters: JSON.stringify({}),
          numericFilters: "{}",
        });
        if (!appliedPairSelection.all) {
          query.set("categoryTypePairs", JSON.stringify(appliedPairSelection.pairs));
        }
        addAnalysisDateFilter(query, dateFilter);
        if (year) query.set("year", year);

        const response = await fetch(`${API_BASE_URL}/api/indian-cotton-results/report?${query.toString()}`);
        const result = await response.json();
        if (!response.ok || !result.success || !Array.isArray(result.data)) {
          throw new Error(result.error || "Failed to fetch analysis report data.");
        }
        return result as { data: AnalysisRow[]; totalRows: number };
      };

      const firstPage = await fetchPage(1);
      const maxExcelRows = 1_048_575;
      if (firstPage.totalRows > maxExcelRows) {
        throw new Error(`The analysis report exceeds Excel's ${maxExcelRows.toLocaleString()}-row limit.`);
      }

      const exportRows = [...firstPage.data];
      const totalPages = Math.ceil(firstPage.totalRows / exportPageSize);
      for (let requestedPage = 2; requestedPage <= totalPages; requestedPage += 1) {
        const result = await fetchPage(requestedPage);
        exportRows.push(...result.data);
      }

      const detailHeaders = [
        "Index No.",
        "BARGAINNO",
        "STATION",
        "Testing Date",
        ...appliedParameters,
      ];
      const detailsWorksheet = XLSX.utils.json_to_sheet(
        exportRows.map((row, index) => ({
          "Index No.": index + 1,
          BARGAINNO: row.BARGAINNO ?? "",
          STATION: row.STATION ?? "",
          "Testing Date": formatDateDdMmYy(row["Testing Date"]),
          ...Object.fromEntries(appliedParameters.map((column) => [
            column,
            column === "CG" ? formatIndianCottonCgValue(row[column]) : row[column] ?? "",
          ])),
        })),
        { header: detailHeaders },
      );

      const summaryHeaders = ["Statistic", "Total Lots", "Total Bales", ...appliedParameters];
      const summaryWorksheet = XLSX.utils.json_to_sheet(
        SUMMARY_ROWS.map(({ key, label }) => ({
          Statistic: label,
          "Total Lots": parameterSummary.totalLots,
          "Total Bales": parameterSummary.totalBales,
          ...Object.fromEntries(
            appliedParameters.map((column) => [column, parameterSummary.data[column]?.[key] ?? ""]),
          ),
        })),
        { header: summaryHeaders },
      );

      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, detailsWorksheet, "Analysis Results");
      XLSX.utils.book_append_sheet(workbook, summaryWorksheet, "Parameter Summary");
      XLSX.writeFile(
        workbook,
        `indian_cotton_analysis_${year || new Date().toISOString().slice(0, 10)}.xlsx`,
      );
    } catch (error) {
      console.error("Failed to download Indian cotton analysis:", error);
      setDownloadError(error instanceof Error ? error.message : "Failed to download the Excel file.");
    } finally {
      setDownloadingExcel(false);
    }
  };

  const applyFilters = () => {
    if (selectedPairKeys.length === 0 || selectedGroupKeys.length === 0) return;
    const all = selectedPairKeys.includes(ALL_CATEGORY_TYPE_PAIRS);
    const pairs = all
      ? categoryPairs
      : categoryPairs.filter((option) => selectedPairKeys.includes(pairKey(option)));
    setPage(1);
    setAppliedPairSelection({ pairs, all });
    setAppliedGroupKeys(selectedGroupKeys);
  };

  const applyDateFilter = () => {
    if (!draftDateFrom || !draftDateTo) {
      setDateFilterError("Choose both a start date and an end date.");
      return;
    }
    if (draftDateFrom > draftDateTo) {
      setDateFilterError("The start date must be on or before the end date.");
      return;
    }
    setPage(1);
    setDateFilter({ column: draftDateColumn, from: draftDateFrom, to: draftDateTo });
    setDateFilterError("");
  };

  const clearDateFilter = () => {
    setDraftDateFrom("");
    setDraftDateTo("");
    setDateFilter(null);
    setDateFilterError("");
    setPage(1);
  };

  return (
    <section className="space-y-5 rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-gray-800">Analysis</h2>
          <p className="mt-1 text-sm text-gray-500">
            Filter one or more category + type pairs to review results and configured quality limits.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void downloadExcel()}
            disabled={!appliedPairSelection || loadingRows || loadingSummary || Boolean(summaryError) || !parameterSummary || totalRows === 0 || downloadingExcel}
            className="rounded-lg bg-green-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-green-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {downloadingExcel ? "Preparing Excel..." : "Excel"}
          </button>
          <button
            type="button"
            onClick={onBack}
            className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-semibold text-gray-700 transition hover:bg-gray-50"
          >
            Back
          </button>
          <button
            type="button"
            onClick={onOpenLimits}
            className="rounded-lg border border-indigo-200 bg-indigo-50 px-4 py-2 text-sm font-semibold text-indigo-700 transition hover:bg-indigo-100"
          >
            Limits
          </button>
        </div>
      </div>

      <div className="grid gap-4 rounded-xl border border-gray-200 bg-gray-50 p-4 lg:grid-cols-[minmax(16rem,1fr)_2fr_auto] lg:items-end">
        <div>
          <label className="mb-1 block text-sm font-semibold text-gray-700">Category + Type</label>
          <CategoryTypeMultiSelect
            options={categoryPairs}
            selectedKeys={selectedPairKeys}
            onChange={setSelectedPairKeys}
          />
        </div>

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
          disabled={selectedPairKeys.length === 0 || selectedGroupKeys.length === 0 || loadingRows}
          className="rounded-lg bg-red-700 px-5 py-2 text-sm font-semibold text-white transition hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Apply
        </button>
      </div>

      <div className="flex flex-wrap items-end gap-3 rounded-lg border border-gray-200 bg-gray-50 p-3">
        <label className="min-w-44">
          <span className="mb-1 block text-sm font-semibold text-gray-700">Date field</span>
          <select
            value={draftDateColumn}
            onChange={(event) => setDraftDateColumn(event.target.value as AnalysisDateColumn)}
            aria-label="Choose analysis date field"
            className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700"
          >
            <option value="Arrival date">Arrival date</option>
            <option value="Testing Date">Testing Date</option>
          </select>
        </label>
        <label>
          <span className="mb-1 block text-sm font-semibold text-gray-700">From</span>
          <input
            type="date"
            value={draftDateFrom}
            onChange={(event) => setDraftDateFrom(event.target.value)}
            aria-label="Analysis start date"
            className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700"
          />
        </label>
        <label>
          <span className="mb-1 block text-sm font-semibold text-gray-700">To</span>
          <input
            type="date"
            value={draftDateTo}
            onChange={(event) => setDraftDateTo(event.target.value)}
            aria-label="Analysis end date"
            className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700"
          />
        </label>
        <button
          type="button"
          onClick={applyDateFilter}
          disabled={loadingRows || !draftDateFrom || !draftDateTo}
          className="rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Apply date filter
        </button>
        <button
          type="button"
          onClick={clearDateFilter}
          disabled={!dateFilter && !draftDateFrom && !draftDateTo}
          className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Clear dates
        </button>
        {dateFilter && (
          <p className="w-full text-xs text-gray-600">
            Applied: {dateFilter.column} from {formatDateDdMmYy(dateFilter.from)} to {formatDateDdMmYy(dateFilter.to)}
          </p>
        )}
        {dateFilterError && (
          <p role="alert" className="w-full text-sm text-red-700">{dateFilterError}</p>
        )}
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
      {downloadError && (
        <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{downloadError}</p>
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
                      : column === "Testing Date"
                        ? formatDateDdMmYy(row[column])
                        : String(row[column])}
                  </td>
                ))}
                {appliedParameters.map((column) => {
                  const rawValue = row[column];
                  const numericValue = typeof rawValue === "number" ? rawValue : Number(rawValue);
                  const matchingLimits = rawValue !== null
                    && rawValue !== undefined
                    && rawValue !== ""
                    && Number.isFinite(numericValue)
                    ? limits.filter((limit) =>
                      limit.parameter_name === column
                      && limit.is_active !== false
                      && (!limit.category || appliedCategories.has(limit.category)),
                    )
                    : [];
                  const hasMatchingBounds = matchingLimits.some((limit) =>
                    matchesIndianCottonQualityBounds(numericValue, limit),
                  );
                  const hasMatchingThreshold = matchingLimits.some((limit) =>
                    matchesIndianCottonQualityThreshold(numericValue, limit),
                  );
                  return (
                    <td
                      key={column}
                      title={hasMatchingBounds
                        ? "Outside configured min/max limits"
                        : hasMatchingThreshold ? "Matches a configured quality threshold" : undefined}
                      className={`whitespace-nowrap border-r border-gray-100 px-3 py-2 ${
                        hasMatchingBounds
                          ? "bg-red-700 font-bold text-white"
                          : hasMatchingThreshold ? "bg-yellow-200 font-bold text-red-700" : "text-gray-700"
                      }`}
                    >
                      {rawValue === null || rawValue === undefined || rawValue === ""
                        ? "—"
                        : column === "CG"
                          ? formatIndianCottonCgValue(rawValue)
                          : formatIndianCottonNumericValue(rawValue)}
                    </td>
                  );
                })}
              </tr>
            ))}
            {!appliedPairSelection && (
              <tr>
                <td colSpan={appliedParameters.length + 4} className="px-4 py-8 text-center text-sm text-gray-500">
                  Choose one or more category + type values and at least one parameter group, then click Apply.
                </td>
              </tr>
            )}
            {appliedPairSelection && !loadingRows && !rowsError && rows.length === 0 && (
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

      {appliedPairSelection && (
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
                  Statistics across all matching selected category + type rows.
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
