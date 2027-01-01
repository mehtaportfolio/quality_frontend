import { useCallback, useEffect, useRef, useState } from "react";
import * as XLSX from "xlsx";
import { API_BASE_URL } from "../../config";
import IndianCottonUploadModal from "./IndianCottonUploadModal";
import IndianCottonArrivalUploadModal from "./IndianCottonArrivalUploadModal";
import { formatDateDdMmYy } from "../../utils/dateFormat";
import IndianCottonWeightShortageUploadModal from "./IndianCottonWeightShortageUploadModal";
import IndianCottonColumnUpdaterModal from "./IndianCottonColumnUpdaterModal";
import IndianCottonHviImportModal from "./IndianCottonHviImportModal";
import IndianCottonTrashUploadModal from "./IndianCottonTrashUploadModal";
import IndianCottonPendingModal, { type IndianCottonStatusKey } from "./IndianCottonPendingModal";
import IndianCottonParameterUpdateModal from "./IndianCottonParameterUpdateModal";
import IndianCottonSamplingModal from "./IndianCottonSamplingModal";
import IndianCottonBargainLookupModal from "./IndianCottonBargainLookupModal";
import IndianCottonAnalysis from "./IndianCottonAnalysis";
import IndianCottonBalesMatching from "./IndianCottonBalesMatching";
import IndianCottonLimits from "./IndianCottonLimits";
import IndianCottonTrendReport from "./IndianCottonTrendReport";
import IndianCottonTracker from "./IndianCottonTracker";
import LotNowCurrentStockTable from "./LotNowCurrentStockTable";
import {
  formatIndianCottonCgValue,
  formatIndianCottonNumericValue,
  matchesIndianCottonQualityBounds,
  matchesIndianCottonQualityThreshold,
  type IndianCottonQualityLimit,
} from "./indianCottonReportConfig";

interface IndianCottonSummary {
  totalRows: number;
  pendingResults: number;
  trashMoisture: number;
  probeMoisture: number;
  afis: number;
  categories: Array<{ category: string; categoryType: string; count: number; bales: number }>;
  years: string[];
  latestResultsCropYear: string | null;
}

interface ArrivalSyncResult {
  inserted: number;
  updated: number;
  unchanged: number;
  duplicates: number;
  arrivalCount: number;
}

interface SamplingSummary {
  totalPending: number;
  totalCompleted: number;
  categories: SamplingCategory[];
}

interface SamplingCategory {
  category: string;
  categoryType: string;
  count: number;
}

type IndianCottonReportRow = Record<string, unknown>;
type IndianCottonParameterStat = {
  average: number | null;
  min: number | null;
  max: number | null;
  range: number | null;
};

const REPORT_FILTER_COLUMNS = [
  { column: "BARGAINNO", label: "BARGAINNO" },
  { column: "Category", label: "Category" },
  { column: "Category Type", label: "Category Type" },
  { column: "STATION", label: "STATION" },
  { column: "Arrival date", label: "Arrival date" },
  { column: "Testing Date", label: "Testing Date" },
  { column: "Godwn", label: "Godwn" },
  { column: "Lotno", label: "Lotno" },
  { column: "Remarks", label: "Remarks" },
  { column: "Remark 2", label: "Remark 2" },
  { column: "Unit", label: "Unit" },
  { column: "Supplier", label: "Supplier" },
  { column: "Afis Testing   Date", label: "Afis Testing Date" },
] as const;

const REPORT_NUMERIC_FILTER_COLUMNS = new Set([
  "Probe Moisture",
  "MC",
  "TRASH%",
  "SCI",
  "MIC",
  "MIC CV%",
  "LEN",
  "UNF",
  "SFI",
  "STR",
  "ELG",
  "Rd",
  "B",
  "CSP",
  "NEP CNT/G",
  "NEP(UM)",
  "SCN CNT/G",
  "SCN(UM)",
  "SFC(W)",
  "UQL",
  "L(N)",
  "SFC(N)",
  "FINE",
  "IFC%",
  "MAT RATIO",
]);

const REPORT_DECIMAL_COLUMNS = new Set([
  ...REPORT_NUMERIC_FILTER_COLUMNS,
  "Original Stock",
  "Stock",
  "Sno",
  "Kg/Bale",
]);

const REPORT_DATE_FILTER_COLUMNS = new Set([
  "Arrival date",
  "Testing Date",
  "Afis Testing   Date",
]);

type NumericFilterOperator = "gte" | "gt" | "lt" | "lte";
interface NumericReportFilter {
  operator: NumericFilterOperator;
  value: number;
}

type ReportDateColumn = "Arrival date" | "Testing Date";
interface ReportDateFilter {
  column: ReportDateColumn;
  from: string;
  to: string;
}

const ALL_REPORT_FILTER_VALUE = "__all_report_values__";

function getAppliedReportFilters(filters: Record<string, string[]>) {
  const appliedFilters: Record<string, string[]> = {};
  for (const [column, values] of Object.entries(filters)) {
    if (values.length > 0 && !values.includes(ALL_REPORT_FILTER_VALUE)) {
      appliedFilters[column] = values;
    }
  }
  return appliedFilters;
}

function addReportDateFilter(query: URLSearchParams, dateFilter: ReportDateFilter | null) {
  if (!dateFilter) return;
  query.set("dateColumn", dateFilter.column);
  query.set("dateFrom", dateFilter.from);
  query.set("dateTo", dateFilter.to);
}

const NUMERIC_FILTER_OPERATORS: Array<{ value: NumericFilterOperator; label: string }> = [
  { value: "gte", label: "Greater than or equal to (≥)" },
  { value: "gt", label: "Greater than (>)" },
  { value: "lt", label: "Less than (<)" },
  { value: "lte", label: "Less than or equal to (≤)" },
];

function IndianCottonReportFilter({
  label,
  options,
  selectedValues,
  onChange,
  includeAll = false,
}: {
  label: string;
  options: string[];
  selectedValues: string[];
  onChange: (values: string[]) => void;
  includeAll?: boolean;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState("");
  const matchingOptions = options.filter((option) => option.toLowerCase().includes(search.toLowerCase()));
  const visibleOptions = matchingOptions.slice(0, 100);

  const toggleOption = (option: string) => {
    const values = selectedValues.filter((value) => value !== ALL_REPORT_FILTER_VALUE);
    onChange(values.includes(option) ? values.filter((value) => value !== option) : [...values, option]);
  };
  const allSelected = selectedValues.includes(ALL_REPORT_FILTER_VALUE);

  return (
    <div className="relative ml-1 inline-block align-middle">
      <button
        type="button"
        aria-expanded={isOpen}
        aria-label={`Filter ${label}${selectedValues.length > 0 ? `, ${selectedValues.length} selected` : ""}`}
        title={`Filter ${label}`}
        onClick={() => setIsOpen((open) => !open)}
        className={`inline-flex items-center gap-1 rounded p-1 align-middle ${
          selectedValues.length > 0 ? "text-red-700" : "text-gray-500"
        } hover:bg-gray-200`}
      >
        <svg
          aria-hidden="true"
          className="h-4 w-4"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M4 5h16l-6.5 7.5v5l-3 1.5v-6.5L4 5z" />
        </svg>
        {selectedValues.length > 0 && (
          <span className="text-[10px] font-bold">{selectedValues.length}</span>
        )}
      </button>
      {isOpen && (
        <div className="absolute left-0 top-full z-30 mt-1 w-64 rounded-lg border border-gray-200 bg-white p-3 text-left shadow-xl">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-gray-700">{label}</span>
            <button
              type="button"
              onClick={() => onChange([])}
              disabled={selectedValues.length === 0}
              className="text-xs font-medium text-red-700 disabled:text-gray-400"
            >
              Clear
            </button>
          </div>
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={`Search ${label}`}
            aria-label={`Search ${label} filter options`}
            className="mt-2 w-full rounded border border-gray-300 px-2 py-1.5 text-xs font-normal"
          />
          <div className="mt-2 max-h-56 overflow-y-auto">
          {includeAll && (
            <label className="flex cursor-pointer items-start gap-2 border-b border-gray-100 py-1.5 text-xs font-semibold text-gray-700">
              <input
                type="checkbox"
                checked={allSelected}
                onChange={() => onChange(allSelected ? [] : [ALL_REPORT_FILTER_VALUE])}
                className="mt-0.5 rounded border-gray-300 text-red-700 focus:ring-red-600"
              />
              <span>All</span>
            </label>
          )}
            {visibleOptions.map((option) => (
              <label key={option} className="flex cursor-pointer items-start gap-2 py-1 text-xs font-normal text-gray-700">
                <input
                  type="checkbox"
                checked={allSelected || selectedValues.includes(option)}
                  onChange={() => toggleOption(option)}
                  className="mt-0.5 rounded border-gray-300 text-red-700 focus:ring-red-600"
                />
                <span className="break-all">{option}</span>
              </label>
            ))}
            {matchingOptions.length === 0 && (
              <p className="py-2 text-xs font-normal text-gray-500">No matching values.</p>
            )}
            {matchingOptions.length > visibleOptions.length && (
              <p className="py-2 text-xs font-normal text-gray-500">Search to narrow the list of values.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function IndianCottonReportDateFilter({
  label,
  selectedValues,
  onChange,
}: {
  label: string;
  selectedValues: string[];
  onChange: (values: string[]) => void;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [date, setDate] = useState("");

  const addDate = () => {
    if (!date || selectedValues.includes(date)) return;
    onChange([...selectedValues, date].sort());
    setDate("");
  };

  return (
    <div className="relative ml-1 inline-block align-middle">
      <button
        type="button"
        aria-expanded={isOpen}
        aria-label={`Choose ${label}${selectedValues.length > 0 ? `, ${selectedValues.length} selected` : ""}`}
        title={`Choose ${label}`}
        onClick={() => setIsOpen((open) => !open)}
        className={`inline-flex items-center gap-1 rounded p-1 align-middle ${
          selectedValues.length > 0 ? "text-red-700" : "text-gray-500"
        } hover:bg-gray-200`}
      >
        <svg
          aria-hidden="true"
          className="h-4 w-4"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <rect x="3" y="5" width="18" height="16" rx="2" />
          <path d="M16 3v4M8 3v4M3 11h18" />
        </svg>
        {selectedValues.length > 0 && (
          <span className="text-[10px] font-bold">{selectedValues.length}</span>
        )}
      </button>
      {isOpen && (
        <div className="absolute left-0 top-full z-30 mt-1 w-64 rounded-lg border border-gray-200 bg-white p-3 text-left shadow-xl">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-gray-700">{label}</span>
            <button
              type="button"
              onClick={() => onChange([])}
              disabled={selectedValues.length === 0}
              className="text-xs font-medium text-red-700 disabled:text-gray-400"
            >
              Clear
            </button>
          </div>
          <div className="mt-2 flex items-center gap-2">
            <input
              type="date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
              aria-label={`Choose ${label}`}
              className="min-w-0 flex-1 rounded border border-gray-300 px-2 py-1.5 text-xs font-normal"
            />
            <button
              type="button"
              onClick={addDate}
              disabled={!date || selectedValues.includes(date)}
              className="rounded bg-red-700 px-2 py-1.5 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
            >
              Add
            </button>
          </div>
          {selectedValues.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1">
              {selectedValues.map((value) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => onChange(selectedValues.filter((selected) => selected !== value))}
                  aria-label={`Remove ${value} from ${label} filter`}
                  className="rounded-full bg-red-50 px-2 py-1 text-xs text-red-800 hover:bg-red-100"
                >
                  {value} ×
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function IndianCottonNumericReportFilter({
  label,
  selectedFilter,
  onApply,
  onClear,
}: {
  label: string;
  selectedFilter?: NumericReportFilter;
  onApply: (filter: NumericReportFilter) => void;
  onClear: () => void;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [operator, setOperator] = useState<NumericFilterOperator>(selectedFilter?.operator || "gte");
  const [value, setValue] = useState(selectedFilter ? String(selectedFilter.value) : "");
  const parsedValue = Number(value);
  const canApply = value.trim() !== "" && Number.isFinite(parsedValue);

  const clearFilter = () => {
    setValue("");
    setOperator("gte");
    onClear();
  };

  return (
    <div className="relative ml-1 inline-block align-middle">
      <button
        type="button"
        aria-expanded={isOpen}
        aria-label={`Numeric filter ${label}${selectedFilter ? `: ${selectedFilter.operator} ${selectedFilter.value}` : ""}`}
        title={`Numeric filter ${label}`}
        onClick={() => setIsOpen((open) => !open)}
        className={`inline-flex items-center gap-1 rounded p-1 ${
          selectedFilter ? "text-red-700" : "text-gray-500"
        } hover:bg-gray-200`}
      >
        <svg
          aria-hidden="true"
          className="h-4 w-4"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M4 5h16l-6.5 7.5v5l-3 1.5v-6.5L4 5z" />
        </svg>
      </button>
      {isOpen && (
        <div className="absolute left-0 top-full z-30 mt-2 w-72 rounded-xl border border-gray-200 bg-white p-4 text-left shadow-xl">
          <div className="text-sm font-semibold text-gray-800">Filter {label}</div>
          <p className="mt-1 text-xs text-gray-500">Choose a comparison and enter a number.</p>
          <select
            value={operator}
            onChange={(event) => setOperator(event.target.value as NumericFilterOperator)}
            aria-label={`Comparison for ${label}`}
            className="mt-3 block w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-normal text-gray-700 focus:border-red-500 focus:outline-none focus:ring-2 focus:ring-red-100"
          >
            {NUMERIC_FILTER_OPERATORS.map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </select>
          <input
            type="number"
            step="any"
            value={value}
            onChange={(event) => setValue(event.target.value)}
            aria-label={`Comparison value for ${label}`}
            placeholder="Enter value"
            className="mt-2 block w-full rounded-lg border border-gray-300 px-3 py-2 text-sm font-normal text-gray-700 focus:border-red-500 focus:outline-none focus:ring-2 focus:ring-red-100"
          />
          <div className="mt-4 flex items-center justify-between">
            <button
              type="button"
              onClick={clearFilter}
              disabled={!selectedFilter && value === ""}
              className="rounded px-2 py-1.5 text-sm font-medium text-gray-600 hover:bg-gray-100 disabled:cursor-not-allowed disabled:text-gray-400"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={() => {
                onApply({ operator, value: parsedValue });
                setIsOpen(false);
              }}
              disabled={!canApply}
              className="rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Apply
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

const EMPTY_SUMMARY: IndianCottonSummary = {
  totalRows: 0,
  pendingResults: 0,
  trashMoisture: 0,
  probeMoisture: 0,
  afis: 0,
  categories: [],
  years: [],
  latestResultsCropYear: null,
};

const EMPTY_SAMPLING_SUMMARY: SamplingSummary = {
  totalPending: 0,
  totalCompleted: 0,
  categories: [],
};

const STATUS_CARDS: Array<{ key: IndianCottonStatusKey; title: string; description: string }> = [
  { key: "pendingResults", title: "Pending Results", description: "Rows with one or more pending HVI results" },
  { key: "trashMoisture", title: "Trash & Moisture", description: "Rows missing Trash % or MC" },
  { key: "probeMoisture", title: "Probe Moisture", description: "Rows missing Probe Moisture" },
  { key: "afis", title: "AFIS", description: "Rows with one or more missing AFIS values" },
] as const;

export default function IndianCottonManagement({
  onBack,
}: {
  onBack: () => void;
}) {
  const [activeTab, setActiveTab] = useState<"dashboard" | "report" | "longTermReport">("dashboard");
  const [showUploadChoice, setShowUploadChoice] = useState(false);
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [showArrivalUploadModal, setShowArrivalUploadModal] = useState(false);
  const [showWeightShortageUploadModal, setShowWeightShortageUploadModal] = useState(false);
  const [showHviImportModal, setShowHviImportModal] = useState(false);
  const [showTrashUploadModal, setShowTrashUploadModal] = useState(false);
  const [showColumnUpdaterModal, setShowColumnUpdaterModal] = useState(false);
  const [syncingArrivals, setSyncingArrivals] = useState(false);
  const [arrivalSyncError, setArrivalSyncError] = useState("");
  const [arrivalSyncResult, setArrivalSyncResult] = useState<ArrivalSyncResult | null>(null);
  const [downloadingArrivalCategory, setDownloadingArrivalCategory] = useState<string | null>(null);
  const [arrivalCategoryDownloadError, setArrivalCategoryDownloadError] = useState("");
  const [selectedReportBargainNo, setSelectedReportBargainNo] = useState<string | null>(null);
  const [confirmReportBargainDelete, setConfirmReportBargainDelete] = useState(false);
  const [deletingReportBargain, setDeletingReportBargain] = useState(false);
  const [reportBargainActionError, setReportBargainActionError] = useState("");
  const [editingReportBargainNo, setEditingReportBargainNo] = useState<string | null>(null);
  const [selectedCropYear, setSelectedCropYear] = useState("");
  const hasAppliedDefaultCropYear = useRef(false);
  const [summary, setSummary] = useState<IndianCottonSummary>(EMPTY_SUMMARY);
  const [loadingSummary, setLoadingSummary] = useState(true);
  const [summaryError, setSummaryError] = useState("");
  const [activeStatus, setActiveStatus] = useState<IndianCottonStatusKey | null>(null);
  const [showParameterUpdate, setShowParameterUpdate] = useState(false);
  const [showSamplingModal, setShowSamplingModal] = useState(false);
  const [samplingModalMode, setSamplingModalMode] = useState<"pending" | "completed">("pending");
  const [samplingCategoryFilter, setSamplingCategoryFilter] = useState<SamplingCategory | null>(null);
  const [categoryExpanded, setCategoryExpanded] = useState(true);
  const [statusExpanded, setStatusExpanded] = useState(false);
  const [samplingExpanded, setSamplingExpanded] = useState(false);
  const [samplingSummary, setSamplingSummary] = useState<SamplingSummary>(EMPTY_SAMPLING_SUMMARY);
  const [loadingSamplingSummary, setLoadingSamplingSummary] = useState(true);
  const [samplingSummaryError, setSamplingSummaryError] = useState("");
  const [downloadingSamplingTable, setDownloadingSamplingTable] = useState(false);
  const [samplingDownloadError, setSamplingDownloadError] = useState("");
  const [reportRows, setReportRows] = useState<IndianCottonReportRow[]>([]);
  const [reportQualityLimits, setReportQualityLimits] = useState<IndianCottonQualityLimit[]>([]);
  const [reportQualityLimitsError, setReportQualityLimitsError] = useState("");
  const [reportColumns, setReportColumns] = useState<string[]>([]);
  const [reportPage, setReportPage] = useState(1);
  const [reportSortBy, setReportSortBy] = useState<string | null>(null);
  const [reportSortDirection, setReportSortDirection] = useState<"asc" | "desc">("asc");
  const [reportTotalRows, setReportTotalRows] = useState(0);
  const [loadingReport, setLoadingReport] = useState(false);
  const [reportError, setReportError] = useState("");
  const [reportFilters, setReportFilters] = useState<Record<string, string[]>>({});
  const [draftReportCategories, setDraftReportCategories] = useState<string[]>([]);
  const [draftReportCategoryTypes, setDraftReportCategoryTypes] = useState<string[]>([]);
  const [draftReportDateColumn, setDraftReportDateColumn] = useState<ReportDateColumn>("Arrival date");
  const [draftReportDateFrom, setDraftReportDateFrom] = useState("");
  const [draftReportDateTo, setDraftReportDateTo] = useState("");
  const [reportDateFilter, setReportDateFilter] = useState<ReportDateFilter | null>(null);
  const [reportDateFilterError, setReportDateFilterError] = useState("");
  const [reportNumericFilters, setReportNumericFilters] = useState<Record<string, NumericReportFilter>>({});
  const [reportFilterResetKey, setReportFilterResetKey] = useState(0);
  const [reportFilterOptions, setReportFilterOptions] = useState<Record<string, string[]>>({});
  const [loadingReportFilterOptions, setLoadingReportFilterOptions] = useState(false);
  const [reportFilterOptionsLoaded, setReportFilterOptionsLoaded] = useState(false);
  const [reportFilterOptionsError, setReportFilterOptionsError] = useState("");
  const [downloadingReport, setDownloadingReport] = useState(false);
  const [downloadReportError, setDownloadReportError] = useState("");
  const [parameterSummary, setParameterSummary] = useState<Record<string, IndianCottonParameterStat>>({});
  const [parameterSummaryColumns, setParameterSummaryColumns] = useState<string[]>([]);
  const [reportTotals, setReportTotals] = useState({ totalLots: 0, totalBales: 0 });
  const [loadingParameterSummary, setLoadingParameterSummary] = useState(false);
  const [parameterSummaryError, setParameterSummaryError] = useState("");
  const [downloadingTestingHistory, setDownloadingTestingHistory] = useState(false);
  const [testingHistoryError, setTestingHistoryError] = useState("");
  const [showTestingHistoryMonthPicker, setShowTestingHistoryMonthPicker] = useState(false);
  const [showBargainLookupModal, setShowBargainLookupModal] = useState(false);
  const [showTrendReport, setShowTrendReport] = useState(false);
  const [showCottonTracker, setShowCottonTracker] = useState(false);
  const [showAnalysisPage, setShowAnalysisPage] = useState(false);
  const [showBalesMatchingPage, setShowBalesMatchingPage] = useState(false);
  const [showCurrentStockNow, setShowCurrentStockNow] = useState(false);
  const [showLimitsModal, setShowLimitsModal] = useState(false);
  const [analysisLimitsRefreshKey, setAnalysisLimitsRefreshKey] = useState(0);
  const [testingHistoryMonth, setTestingHistoryMonth] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  });
  const reportPageSize = 100;
  const hasReportCategorySelection = (reportFilters.Category?.length ?? 0) > 0
    || (reportFilters["Category Type"]?.length ?? 0) > 0;
  const reportCategoryOptions = [...new Set(summary.categories.map(({ category }) => category))]
    .filter(Boolean)
    .sort((left, right) => left.localeCompare(right));
  const reportCategoryTypeOptions = [...new Set(summary.categories.map(({ categoryType }) => categoryType))]
    .filter(Boolean)
    .sort((left, right) => left.localeCompare(right));
  const reportParameterOptions = (
    reportColumns.length > 0
      ? reportColumns.filter((column) => REPORT_NUMERIC_FILTER_COLUMNS.has(column))
      : [...REPORT_NUMERIC_FILTER_COLUMNS]
  ).sort((left, right) => left.localeCompare(right));

  const fetchSummary = useCallback(async (silent = false) => {
    if (!silent) setLoadingSummary(true);
    setSummaryError("");

    try {
      const query = new URLSearchParams();
      if (selectedCropYear) query.set("year", selectedCropYear);
      const queryString = query.toString();
      const response = await fetch(
        `${API_BASE_URL}/api/indian-cotton-results/summary${queryString ? `?${queryString}` : ""}`,
      );
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.error || "Failed to load Indian cotton summary.");
      }
      setSummary(result.data);
      if (!hasAppliedDefaultCropYear.current) {
        hasAppliedDefaultCropYear.current = true;
        if (result.data.latestResultsCropYear) {
          setSelectedCropYear(result.data.latestResultsCropYear);
        }
      }
    } catch (error) {
      console.error("Failed to fetch Indian cotton summary:", error);
      setSummaryError(error instanceof Error ? error.message : "Failed to load Indian cotton summary.");
    } finally {
      if (!silent) setLoadingSummary(false);
    }
  }, [selectedCropYear]);

  const downloadArrivalCategoryTemplate = async (item: IndianCottonSummary["categories"][number]) => {
    const categoryKey = JSON.stringify([item.category, item.categoryType]);
    setDownloadingArrivalCategory(categoryKey);
    setArrivalCategoryDownloadError("");
    try {
      const query = new URLSearchParams({
        category: item.category,
        categoryType: item.categoryType,
      });
      if (selectedCropYear) query.set("year", selectedCropYear);
      const response = await fetch(`${API_BASE_URL}/api/cotton-arrival/category-template?${query.toString()}`);
      const result = await response.json();
      if (!response.ok || !result.success || !Array.isArray(result.columns) || !Array.isArray(result.data)) {
        throw new Error(result.error || "Failed to download the category arrival template.");
      }
      if (result.data.length === 0) {
        throw new Error("No Cotton Arrival records were found for this category.");
      }
      if (result.data.length > 1_048_575) {
        throw new Error("This category exceeds Excel's 1,048,575 data-row limit.");
      }

      const templateRows = result.data.map((row: Record<string, unknown>) => ({
        ...row,
        "Arrival date": formatDateDdMmYy(row["Arrival date"]),
      }));
      const worksheet = XLSX.utils.json_to_sheet(templateRows, { header: result.columns });
      const instructions = XLSX.utils.aoa_to_sheet([
        ["Cotton Arrival Category Template"],
        ["Edit the Cotton Arrival worksheet and keep all column headers unchanged."],
        ["Upload the completed file using the Arrival upload button."],
        ["Existing BARGAINNO rows are updated; new BARGAINNO rows are inserted."],
        ["BARGAINNO must start with a two-digit prefix from 25 through 29."],
        ["Leading zeroes before a valid 25-29 prefix are removed automatically."],
      ]);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, "Cotton Arrival");
      XLSX.utils.book_append_sheet(workbook, instructions, "Instructions");
      const filePart = `${item.category}_${item.categoryType}_${selectedCropYear || "all_years"}`
        .replace(/\s+/g, "_")
        .replace(/[^a-zA-Z0-9_-]/g, "_");
      XLSX.writeFile(workbook, `cotton_arrival_${filePart}.xlsx`);
    } catch (error) {
      console.error("Failed to download Cotton Arrival category template:", error);
      setArrivalCategoryDownloadError(
        error instanceof Error ? error.message : "Failed to download the category arrival template.",
      );
    } finally {
      setDownloadingArrivalCategory(null);
    }
  };

  const fetchSamplingSummary = useCallback(async (silent = false) => {
    if (!silent) setLoadingSamplingSummary(true);
    setSamplingSummaryError("");

    try {
      const query = new URLSearchParams();
      if (selectedCropYear) query.set("year", selectedCropYear);
      const queryString = query.toString();
      const response = await fetch(
        `${API_BASE_URL}/api/cotton/lot-sampling/pending-summary${queryString ? `?${queryString}` : ""}`,
      );
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.error || "Failed to load pending sampling summary.");
      }
      setSamplingSummary(result.data);
    } catch (error) {
      console.error("Failed to fetch pending sampling summary:", error);
      setSamplingSummaryError(error instanceof Error ? error.message : "Failed to load pending sampling summary.");
    } finally {
      if (!silent) setLoadingSamplingSummary(false);
    }
  }, [selectedCropYear]);

  const downloadSamplingTable = useCallback(async () => {
    setDownloadingSamplingTable(true);
    setSamplingDownloadError("");
    try {
      const query = new URLSearchParams();
      if (selectedCropYear) query.set("year", selectedCropYear);
      const queryString = query.toString();
      const response = await fetch(
        `${API_BASE_URL}/api/cotton/lot-sampling/pending${queryString ? `?${queryString}` : ""}`,
      );
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.error || "Failed to load the sampling table.");
      }

      const rows = result.data.map(
        (bargain: {
          bargainNo: string;
          arrivalDate: string | null;
          category: string;
          categoryType: string;
          godown: string;
        }, index: number) => ({
          Index: index + 1,
          BARGAINNO: bargain.bargainNo,
          "Arrival date": formatDateDdMmYy(bargain.arrivalDate),
          Category: bargain.category,
          "Category Type": bargain.categoryType,
          Godown: bargain.godown,
          Sampled: "No",
        }),
      );
      const worksheet = XLSX.utils.json_to_sheet(rows, {
        header: ["Index", "BARGAINNO", "Arrival date", "Category", "Category Type", "Godown", "Sampled"],
      });
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, "Pending Sampling");
      XLSX.writeFile(workbook, `indian_cotton_sampling_${new Date().toISOString().slice(0, 10)}.xlsx`);
    } catch (error) {
      console.error("Failed to download Indian cotton sampling table:", error);
      setSamplingDownloadError(
        error instanceof Error ? error.message : "Failed to download the sampling table.",
      );
    } finally {
      setDownloadingSamplingTable(false);
    }
  }, [selectedCropYear]);

  const downloadTestingHistory = useCallback(async (month: string) => {
    setDownloadingTestingHistory(true);
    setTestingHistoryError("");
    try {
      const query = new URLSearchParams({ month });
      const response = await fetch(
        `${API_BASE_URL}/api/indian-cotton-results/testing-history?${query.toString()}`,
      );
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.error || "Failed to load testing history.");
      }

      const rows = result.data.map(
        (item: {
          date: string;
          arrivalLots: number;
          testedLots: number;
        }) => ({
          Date: formatDateDdMmYy(item.date),
          "Lots as per Arrival": item.arrivalLots,
          "Lots Tested": item.testedLots,
        }),
      );
      const worksheet = XLSX.utils.json_to_sheet(rows, {
        header: ["Date", "Lots as per Arrival", "Lots Tested"],
      });
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, "Testing History");
      XLSX.writeFile(workbook, `indian_cotton_testing_history_${month}.xlsx`);
      return true;
    } catch (error) {
      console.error("Failed to download Indian cotton testing history:", error);
      setTestingHistoryError(
        error instanceof Error ? error.message : "Failed to download testing history.",
      );
      return false;
    } finally {
      setDownloadingTestingHistory(false);
    }
  }, []);

  const fetchReport = useCallback(async () => {
    if (!hasReportCategorySelection) {
      setReportRows([]);
      setReportColumns([]);
      setReportTotalRows(0);
      setReportError("");
      setLoadingReport(false);
      return;
    }

    setLoadingReport(true);
    setReportError("");

    try {
      const query = new URLSearchParams({
        page: String(reportPage),
        pageSize: String(reportPageSize),
        filters: JSON.stringify(getAppliedReportFilters(reportFilters)),
        numericFilters: JSON.stringify(reportNumericFilters),
      });
      addReportDateFilter(query, reportDateFilter);
      if (selectedCropYear) query.set("year", selectedCropYear);
      if (reportSortBy) {
        query.set("sortBy", reportSortBy);
        query.set("sortDirection", reportSortDirection);
      }
      const response = await fetch(`${API_BASE_URL}/api/indian-cotton-results/report?${query.toString()}`);
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.error || "Failed to load Indian cotton results.");
      }
      setReportRows(result.data);
      setReportColumns(result.columns);
      setReportTotalRows(result.totalRows);
    } catch (error) {
      console.error("Failed to fetch Indian cotton report:", error);
      setReportError(error instanceof Error ? error.message : "Failed to load Indian cotton results.");
    } finally {
      setLoadingReport(false);
    }
  }, [hasReportCategorySelection, reportDateFilter, reportFilters, reportNumericFilters, reportPage, reportSortBy, reportSortDirection, selectedCropYear]);

  const sortReportByColumn = (column: string) => {
    setReportPage(1);
    if (reportSortBy === column) {
      setReportSortDirection((direction) => direction === "asc" ? "desc" : "asc");
    } else {
      setReportSortBy(column);
      setReportSortDirection("asc");
    }
  };

  const applyReportDateFilter = () => {
    if (!draftReportDateFrom || !draftReportDateTo) {
      setReportDateFilterError("Choose both a start date and an end date.");
      return;
    }
    if (draftReportDateFrom > draftReportDateTo) {
      setReportDateFilterError("The start date must be on or before the end date.");
      return;
    }
    setReportPage(1);
    setReportDateFilter({
      column: draftReportDateColumn,
      from: draftReportDateFrom,
      to: draftReportDateTo,
    });
    setReportDateFilterError("");
  };

  const clearReportDateFilter = () => {
    setDraftReportDateFrom("");
    setDraftReportDateTo("");
    setReportDateFilter(null);
    setReportDateFilterError("");
    setReportPage(1);
  };

  const fetchReportFilterOptions = useCallback(async () => {
    setLoadingReportFilterOptions(true);
    setReportFilterOptionsError("");
    try {
      const query = new URLSearchParams({
        filters: JSON.stringify(getAppliedReportFilters(reportFilters)),
        numericFilters: JSON.stringify(reportNumericFilters),
      });
      addReportDateFilter(query, reportDateFilter);
      const response = await fetch(`${API_BASE_URL}/api/indian-cotton-results/report/filters?${query.toString()}`);
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.error || "Failed to load report filter options.");
      }
      setReportFilterOptions(result.data);
    } catch (error) {
      console.error("Failed to fetch Indian cotton report filter options:", error);
      setReportFilterOptionsError(error instanceof Error ? error.message : "Failed to load report filter options.");
    } finally {
      setLoadingReportFilterOptions(false);
      setReportFilterOptionsLoaded(true);
    }
  }, [reportDateFilter, reportFilters, reportNumericFilters]);

  const fetchParameterSummary = useCallback(async () => {
    if (!hasReportCategorySelection) {
      setParameterSummary({});
      setParameterSummaryColumns([]);
      setReportTotals({ totalLots: 0, totalBales: 0 });
      setParameterSummaryError("");
      setLoadingParameterSummary(false);
      return;
    }

    setLoadingParameterSummary(true);
    setParameterSummaryError("");
    try {
      const query = new URLSearchParams({
        filters: JSON.stringify(getAppliedReportFilters(reportFilters)),
        numericFilters: JSON.stringify(reportNumericFilters),
      });
      addReportDateFilter(query, reportDateFilter);
      if (selectedCropYear) query.set("year", selectedCropYear);
      const response = await fetch(
        `${API_BASE_URL}/api/indian-cotton-results/report/parameter-summary?${query.toString()}`,
      );
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.error || "Failed to load parameter summary.");
      }
      setParameterSummary(result.data);
      setParameterSummaryColumns(result.columns);
      setReportTotals({ totalLots: result.totalLots, totalBales: result.totalBales });
    } catch (error) {
      console.error("Failed to fetch Indian cotton parameter summary:", error);
      setParameterSummaryError(error instanceof Error ? error.message : "Failed to load parameter summary.");
    } finally {
      setLoadingParameterSummary(false);
    }
  }, [hasReportCategorySelection, reportDateFilter, reportFilters, reportNumericFilters, selectedCropYear]);

  const downloadFilteredReport = useCallback(async () => {
    setDownloadingReport(true);
    setDownloadReportError("");
    try {
      const exportPageSize = 250;
      const fetchPage = async (page: number) => {
        const query = new URLSearchParams({
          page: String(page),
          pageSize: String(exportPageSize),
          filters: JSON.stringify(getAppliedReportFilters(reportFilters)),
          numericFilters: JSON.stringify(reportNumericFilters),
        });
        addReportDateFilter(query, reportDateFilter);
        if (selectedCropYear) query.set("year", selectedCropYear);
        const response = await fetch(`${API_BASE_URL}/api/indian-cotton-results/report?${query.toString()}`);
        const result = await response.json();
        if (!response.ok || !result.success) {
          throw new Error(result.error || "Failed to fetch filtered report data.");
        }
        return result;
      };

      const firstPage = await fetchPage(1);
      const maxExcelRows = 1_048_575;
      if (firstPage.totalRows > maxExcelRows) {
        throw new Error(`The filtered report exceeds Excel's ${maxExcelRows.toLocaleString()}-row limit.`);
      }

      const rows: IndianCottonReportRow[] = [...firstPage.data];
      const totalPages = Math.ceil(firstPage.totalRows / exportPageSize);
      for (let page = 2; page <= totalPages; page += 1) {
        const result = await fetchPage(page);
        rows.push(...result.data);
      }

      const exportRows = rows.map((row, index) => ({
        "Index No.": index + 1,
        ...row,
        "Arrival date": formatDateDdMmYy(row["Arrival date"]),
        "Testing Date": formatDateDdMmYy(row["Testing Date"]),
        "Afis Testing   Date": formatDateDdMmYy(row["Afis Testing   Date"]),
        ...(row.CG === null || row.CG === undefined ? {} : { CG: formatIndianCottonCgValue(row.CG) }),
      }));
      const worksheet = XLSX.utils.json_to_sheet(exportRows, {
        header: ["Index No.", ...firstPage.columns],
      });
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, "Indian Cotton Results");
      XLSX.writeFile(
        workbook,
        `indian_cotton_results_${selectedCropYear || "all_years"}_${new Date().toISOString().slice(0, 10)}.xlsx`,
      );
    } catch (error) {
      console.error("Failed to download filtered Indian cotton report:", error);
      setDownloadReportError(error instanceof Error ? error.message : "Failed to download filtered report.");
    } finally {
      setDownloadingReport(false);
    }
  }, [reportDateFilter, reportFilters, reportNumericFilters, selectedCropYear]);

  useEffect(() => {
    void fetchSummary();
  }, [fetchSummary]);

  useEffect(() => {
    let active = true;
    const loadQualityLimits = async () => {
      setReportQualityLimitsError("");
      try {
        const response = await fetch(`${API_BASE_URL}/api/cotton/quality-parameter-limits`);
        const result = await response.json();
        if (!response.ok || !result.success || !Array.isArray(result.data)) {
          throw new Error(result.error || "Failed to load quality parameter limits.");
        }
        if (active) setReportQualityLimits(result.data);
      } catch (error) {
        console.error("Failed to load Report quality parameter limits:", error);
        if (active) {
          setReportQualityLimitsError(
            error instanceof Error ? error.message : "Failed to load quality parameter limits.",
          );
        }
      }
    };
    void loadQualityLimits();
    return () => {
      active = false;
    };
  }, [analysisLimitsRefreshKey]);

  useEffect(() => {
    void fetchSamplingSummary();
  }, [fetchSamplingSummary]);

  useEffect(() => {
    if (activeTab !== "dashboard") return;

    const intervalId = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      void fetchSummary(true);
      void fetchSamplingSummary(true);
    }, 5000);

    return () => window.clearInterval(intervalId);
  }, [activeTab, fetchSamplingSummary, fetchSummary]);

  useEffect(() => {
    if (activeTab === "report") void fetchReport();
  }, [activeTab, fetchReport, hasReportCategorySelection]);

  useEffect(() => {
    if (activeTab === "report") void fetchParameterSummary();
  }, [activeTab, fetchParameterSummary, hasReportCategorySelection]);

  useEffect(() => {
    if (
      activeTab === "report"
      && hasReportCategorySelection
      && !reportFilterOptionsLoaded
      && !loadingReportFilterOptions
    ) {
      void fetchReportFilterOptions();
    }
  }, [
    activeTab,
    fetchReportFilterOptions,
    hasReportCategorySelection,
    loadingReportFilterOptions,
    reportFilterOptionsLoaded,
  ]);

  const syncArrivalToResults = async () => {
    setSyncingArrivals(true);
    setArrivalSyncError("");
    setArrivalSyncResult(null);

    try {
      const response = await fetch(`${API_BASE_URL}/api/indian-cotton-results/sync-arrivals`, {
        method: "POST",
      });
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.error || "Failed to copy arrival data to results.");
      }

      setArrivalSyncResult({
        inserted: result.inserted,
        updated: result.updated,
        unchanged: result.unchanged,
        duplicates: result.duplicates,
        arrivalCount: result.arrivalCount,
      });
      void fetchSummary();
      void fetchSamplingSummary();
    } catch (error) {
      console.error("Failed to copy cotton arrival data to results:", error);
      setArrivalSyncError(error instanceof Error ? error.message : "Failed to copy arrival data to results.");
    } finally {
      setSyncingArrivals(false);
    }
  };

  const deleteSelectedReportBargain = async () => {
    if (!selectedReportBargainNo) return;
    setDeletingReportBargain(true);
    setReportBargainActionError("");
    try {
      const response = await fetch(
        `${API_BASE_URL}/api/indian-cotton-results/bargain/${encodeURIComponent(selectedReportBargainNo)}`,
        { method: "DELETE" },
      );
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.error || "Failed to delete the report row.");
      }

      setSelectedReportBargainNo(null);
      setConfirmReportBargainDelete(false);
      const deletedLastRowOnPage = reportPage > 1
        && (reportPage - 1) * reportPageSize >= reportTotalRows - 1;
      if (deletedLastRowOnPage) setReportPage((page) => Math.max(1, page - 1));
      else void fetchReport();
      void fetchParameterSummary();
      void fetchSummary();
      void fetchSamplingSummary();
    } catch (error) {
      console.error("Failed to delete Indian cotton report row:", error);
      setReportBargainActionError(error instanceof Error ? error.message : "Failed to delete the report row.");
    } finally {
      setDeletingReportBargain(false);
    }
  };

  const hasReportFilters = Object.values(reportFilters).some((values) => values.length > 0)
    || Object.keys(reportNumericFilters).length > 0
    || reportDateFilter !== null;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <nav aria-label="Indian Cotton Management tabs" className="flex gap-3 border-b border-gray-200">
        <button
          type="button"
          onClick={() => setActiveTab("dashboard")}
          aria-pressed={activeTab === "dashboard"}
          className={`border-b-2 px-4 py-3 text-sm font-semibold transition ${
            activeTab === "dashboard"
              ? "border-red-700 text-red-700"
              : "border-transparent text-gray-500 hover:border-red-200 hover:text-red-700"
          }`}
        >
          Dashboard
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("report")}
          aria-pressed={activeTab === "report"}
          className={`border-b-2 px-4 py-3 text-sm font-semibold transition ${
            activeTab === "report"
              ? "border-red-700 text-red-700"
              : "border-transparent text-gray-500 hover:border-red-200 hover:text-red-700"
          }`}
        >
          Report
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("longTermReport")}
          aria-pressed={activeTab === "longTermReport"}
          className={`border-b-2 px-4 py-3 text-sm font-semibold transition ${
            activeTab === "longTermReport"
              ? "border-red-700 text-red-700"
              : "border-transparent text-gray-500 hover:border-red-200 hover:text-red-700"
          }`}
        >
          Long Term Report
        </button>
      </nav>

      {activeTab === "dashboard" ? (
      <>
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-red-100 pb-4">
        <div>
          <p className="text-sm font-semibold uppercase tracking-wide text-red-500">
            Cotton Details &amp; Its Mixing Analysis
          </p>
          <h2 className="mt-1 text-2xl font-bold text-red-700">
            Indian Cotton Management
          </h2>
        </div>
        <div className="flex items-center gap-3">
          <label className="sr-only" htmlFor="indian-cotton-crop-year">
            Filter dashboard by crop year
          </label>
          <select
            id="indian-cotton-crop-year"
            value={selectedCropYear}
            onChange={(event) => {
              setReportPage(1);
              setSelectedCropYear(event.target.value);
            }}
            aria-label="Filter dashboard by crop year"
            className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-semibold text-gray-700 focus:border-red-500 focus:outline-none focus:ring-2 focus:ring-red-100"
          >
            <option value="">All crop years</option>
            {summary.years.map((year) => (
              <option key={year} value={year}>{year}</option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => void syncArrivalToResults()}
            disabled={syncingArrivals}
            aria-label="Copy Arrival data to Results"
            title="Copy Arrival data to Results"
            className="rounded-lg border border-red-200 p-2 text-red-700 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <svg
              className={`h-5 w-5 ${syncingArrivals ? "animate-spin" : ""}`}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <path d="M20 7v5h-5" />
              <path d="M4 17v-5h5" />
              <path d="M5.64 9a7 7 0 0 1 11.5-2L20 12M4 12l2.86 5a7 7 0 0 0 11.5-2" />
            </svg>
          </button>
          <button
            onClick={() => setShowUploadChoice(true)}
            disabled={syncingArrivals}
            className="rounded-lg bg-red-700 px-4 py-2 font-semibold text-white transition hover:bg-red-800"
          >
            Upload
          </button>
          <button
            onClick={onBack}
            className="rounded-lg bg-gray-100 px-4 py-2 font-semibold text-gray-700 transition hover:bg-gray-200"
          >
            Back to Cotton
          </button>
        </div>
      </div>

      {summaryError && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          <span>{summaryError}</span>
          <button
            type="button"
            onClick={() => void fetchSummary()}
            className="font-semibold underline underline-offset-2"
          >
            Retry
          </button>
        </div>
      )}
      {arrivalSyncError && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          <span>{arrivalSyncError}</span>
          <button
            type="button"
            onClick={() => setArrivalSyncError("")}
            aria-label="Dismiss sync error"
            className="font-semibold"
          >
            &times;
          </button>
        </div>
      )}

      <section className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="text-lg font-bold text-gray-800">
              Cotton by Category
              {!loadingSummary && (
                <span className="ml-1">
                  ({summary.categories
                    .reduce((total, item) => total + item.bales, 0)
                    .toLocaleString("en-IN", { maximumFractionDigits: 2 })} bales)
                </span>
              )}
            </h3>
            <p className="mt-1 text-sm text-gray-500">Record counts grouped by category and category type.</p>
          </div>
          <div className="flex shrink-0 items-center gap-3">
            <span className="hidden text-sm font-semibold text-gray-500 sm:inline">
              {loadingSummary ? "Loading..." : `${summary.totalRows.toLocaleString()} total rows`}
            </span>
            <button
              type="button"
              onClick={() => setCategoryExpanded((expanded) => !expanded)}
              aria-expanded={categoryExpanded}
              aria-controls="cotton-by-category-cards"
              aria-label={categoryExpanded ? "Hide Cotton by Category cards" : "Show Cotton by Category cards"}
              className="rounded-lg p-2 text-gray-500 transition hover:bg-gray-100 hover:text-red-700 focus:outline-none focus:ring-2 focus:ring-red-300"
            >
              <svg
                className={`h-5 w-5 transition-transform ${categoryExpanded ? "rotate-0" : "-rotate-90"}`}
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                aria-hidden="true"
              >
                <path d="m6 9 6 6 6-6" />
              </svg>
            </button>
          </div>
        </div>

        {categoryExpanded && (
          <div id="cotton-by-category-cards">
            <span className="mb-3 block text-sm font-semibold text-gray-500 sm:hidden">
              {loadingSummary ? "Loading..." : `${summary.totalRows.toLocaleString()} total rows`}
            </span>
            {loadingSummary ? (
              <div className="rounded-xl border border-gray-200 bg-white p-8 text-center text-sm text-gray-500">
                Loading category counts...
              </div>
            ) : summary.categories.length > 0 ? (
              <div className="space-y-3">
                {arrivalCategoryDownloadError && (
                  <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
                    {arrivalCategoryDownloadError}
                  </p>
                )}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {summary.categories.map((item) => {
                    const categoryKey = JSON.stringify([item.category, item.categoryType]);
                    const isDownloading = downloadingArrivalCategory === categoryKey;
                    return (
                      <button
                        key={`${item.category}\u0000${item.categoryType}`}
                        type="button"
                        onClick={() => void downloadArrivalCategoryTemplate(item)}
                        disabled={downloadingArrivalCategory !== null}
                        aria-label={`${isDownloading ? "Downloading" : "Download"} Cotton Arrival template for ${item.category} ${item.categoryType}`}
                        className="flex items-center justify-between gap-4 rounded-xl border border-red-100 bg-white p-5 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md disabled:cursor-wait disabled:opacity-70"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold uppercase tracking-wide text-red-600">{item.category}</p>
                          <div className="mt-1 flex items-center gap-2">
                            <h4 className="font-semibold text-gray-800">{item.categoryType}</h4>
                            <svg
                              aria-hidden="true"
                              className={`h-4 w-4 shrink-0 text-blue-700 ${isDownloading ? "animate-bounce" : ""}`}
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            >
                              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                              <path d="m7 10 5 5 5-5" />
                              <path d="M12 15V3" />
                            </svg>
                          </div>
                        </div>
                        <div className="shrink-0 text-right">
                          <p className="text-xl font-bold text-red-700">{item.count.toLocaleString()} Lots</p>
                          <p className="mt-1 text-sm font-semibold text-gray-600">
                            {item.bales.toLocaleString(undefined, { maximumFractionDigits: 2 })} Bales
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-gray-300 bg-gray-50 p-8 text-center text-sm text-gray-500">
                No Indian cotton records found. Upload a template to get started.
              </div>
            )}
          </div>
        )}
      </section>

      <section className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="text-lg font-bold text-gray-800">Results Status</h3>
            <p className="mt-1 text-sm text-gray-500">Number of rows with missing test results or measurements.</p>
          </div>
          <button
            type="button"
            onClick={() => setStatusExpanded((expanded) => !expanded)}
            aria-expanded={statusExpanded}
            aria-controls="results-status-cards"
            aria-label={statusExpanded ? "Hide Results Status cards" : "Show Results Status cards"}
            className="shrink-0 rounded-lg p-2 text-gray-500 transition hover:bg-gray-100 hover:text-red-700 focus:outline-none focus:ring-2 focus:ring-red-300"
          >
            <svg
              className={`h-5 w-5 transition-transform ${statusExpanded ? "rotate-0" : "-rotate-90"}`}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <path d="m6 9 6 6 6-6" />
            </svg>
          </button>
        </div>
        {statusExpanded && (
          <div id="results-status-cards" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {STATUS_CARDS.map((card) => (
              <button
                key={card.key}
                type="button"
                onClick={() => setActiveStatus(card.key)}
                className="rounded-xl border border-gray-200 bg-white p-5 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-red-200 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-red-300"
              >
                <p className="text-sm font-semibold text-gray-700">{card.title}</p>
                <p className="mt-1 min-h-10 text-xs leading-5 text-gray-500">{card.description}</p>
                <p className="mt-3 text-3xl font-bold text-gray-900">
                  {loadingSummary ? <span className="text-lg text-gray-400">Loading...</span> : summary[card.key].toLocaleString()}
                </p>
                <p className="mt-1 text-xs font-medium text-gray-500">rows</p>
              </button>
            ))}
            <button
              type="button"
              onClick={() => setShowParameterUpdate(true)}
              className="rounded-xl border border-red-100 bg-white p-5 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-red-200 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-red-300"
            >
              <p className="text-sm font-semibold text-gray-700">Parameter wise update</p>
              <p className="mt-1 min-h-10 text-xs leading-5 text-gray-500">
                Review and fill blank result parameters.
              </p>
              <p className="mt-3 text-sm font-bold text-red-700">Open updater</p>
            </button>
          </div>
        )}
      </section>

      <section className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="text-lg font-bold text-gray-800">Sampling Status</h3>
            <p className="mt-1 text-sm text-gray-500">Arrival bargains not yet recorded in lot sampling.</p>
          </div>
          <button
            type="button"
            onClick={() => setSamplingExpanded((expanded) => !expanded)}
            aria-expanded={samplingExpanded}
            aria-controls="sampling-status-content"
            aria-label={samplingExpanded ? "Hide Sampling Status" : "Show Sampling Status"}
            className="shrink-0 rounded-lg p-2 text-gray-500 transition hover:bg-gray-100 hover:text-red-700 focus:outline-none focus:ring-2 focus:ring-red-300"
          >
            <svg
              className={`h-5 w-5 transition-transform ${samplingExpanded ? "rotate-0" : "-rotate-90"}`}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <path d="m6 9 6 6 6-6" />
            </svg>
          </button>
        </div>
        {samplingExpanded && (
          <div id="sampling-status-content">
            {samplingSummaryError ? (
              <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
                <span>{samplingSummaryError}</span>
                <button
                  type="button"
                  onClick={() => void fetchSamplingSummary()}
                  className="font-semibold underline underline-offset-2"
                >
                  Retry
                </button>
              </div>
            ) : (
              <div className="w-full rounded-xl border border-red-100 bg-white p-5 shadow-sm">
                <button
                  type="button"
                  onClick={() => {
                    setSamplingCategoryFilter(null);
                    setSamplingModalMode("pending");
                    setShowSamplingModal(true);
                  }}
                  className="mb-4 flex w-full flex-wrap items-center justify-between gap-2 border-b border-gray-100 pb-3 text-left focus:outline-none focus:ring-2 focus:ring-red-300"
                >
                  <h4 className="font-bold text-gray-800">Pending Sampling</h4>
                  <span className="text-sm font-bold text-red-700">
                    {loadingSamplingSummary ? "Loading..." : `${samplingSummary.totalPending.toLocaleString()} pending samples`}
                  </span>
                </button>
                {loadingSamplingSummary ? (
                  <p className="py-4 text-center text-sm text-gray-500">Loading category counts...</p>
                ) : (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    <button
                      type="button"
                      onClick={() => {
                        setSamplingCategoryFilter(null);
                        setSamplingModalMode("completed");
                        setShowSamplingModal(true);
                      }}
                      className="flex min-h-24 items-center justify-between gap-3 rounded-lg border border-green-100 bg-green-50 px-4 py-3 text-left transition hover:border-green-200 hover:bg-green-100 focus:outline-none focus:ring-2 focus:ring-green-300"
                    >
                      <div>
                        <p className="text-xs font-bold uppercase tracking-wide text-green-700">Completed Sampling</p>
                        <p className="mt-1 text-sm font-semibold text-gray-700">
                          {samplingSummary.totalCompleted.toLocaleString()} bargains sampled
                        </p>
                      </div>
                      <svg
                        aria-hidden="true"
                        className="h-6 w-6 shrink-0 text-green-700"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="m5 12 4 4L19 6" />
                        <circle cx="12" cy="12" r="10" />
                      </svg>
                    </button>
                    <button
                      type="button"
                      onClick={() => void downloadSamplingTable()}
                      disabled={downloadingSamplingTable}
                      className="flex min-h-24 items-center justify-between gap-3 rounded-lg border border-red-100 bg-red-50 px-4 py-3 text-left transition hover:border-red-200 hover:bg-red-100 disabled:cursor-wait disabled:opacity-60"
                    >
                      <div>
                        <p className="text-xs font-bold uppercase tracking-wide text-red-700">Sampling Table</p>
                        <p className="mt-1 text-sm font-semibold text-gray-700">
                          {downloadingSamplingTable ? "Preparing Excel..." : "Download pending list"}
                        </p>
                      </div>
                      <svg
                        aria-hidden="true"
                        className="h-6 w-6 shrink-0 text-red-700"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                        <path d="m7 10 5 5 5-5" />
                        <path d="M12 15V3" />
                      </svg>
                    </button>
                    {samplingSummary.categories.map((item) => (
                      <button
                        type="button"
                        key={`${item.category}\u0000${item.categoryType}`}
                        onClick={() => {
                          setSamplingCategoryFilter(item);
                          setSamplingModalMode("pending");
                          setShowSamplingModal(true);
                        }}
                        className="flex items-center justify-between gap-3 rounded-lg bg-gray-50 px-4 py-3 text-left transition hover:bg-red-50 focus:outline-none focus:ring-2 focus:ring-red-300"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-xs font-bold uppercase tracking-wide text-red-600">{item.category}</p>
                          <p className="mt-1 truncate text-sm font-semibold text-gray-700">{item.categoryType}</p>
                        </div>
                        <span className="shrink-0 text-sm font-bold text-gray-900">
                          {item.count.toLocaleString()} {item.count === 1 ? "sample" : "samples"}
                        </span>
                      </button>
                    ))}
                    {samplingSummary.categories.length === 0 && (
                      <p className="py-4 text-sm text-gray-500">No pending sampling bargains.</p>
                    )}
                  </div>
                )}
                {samplingDownloadError && (
                  <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
                    {samplingDownloadError}
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </section>
      </>
      ) : activeTab === "report" ? (
        <section className="space-y-4 rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold text-gray-800">Indian Cotton Results</h2>
              <p className="mt-1 text-sm text-gray-500">
                {hasReportCategorySelection
                  ? `All result columns · ${reportTotalRows.toLocaleString()} rows`
                  : "Select a category or category type to load results."}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <label className="sr-only" htmlFor="indian-cotton-report-crop-year">
                Filter report by crop year
              </label>
              <select
                id="indian-cotton-report-crop-year"
                value={selectedCropYear}
                onChange={(event) => {
                  setReportPage(1);
                  setSelectedCropYear(event.target.value);
                }}
                aria-label="Filter report by crop year"
                className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-semibold text-gray-700 focus:border-red-500 focus:outline-none focus:ring-2 focus:ring-red-100"
              >
                <option value="">All crop years</option>
                {summary.years.map((year) => (
                  <option key={year} value={year}>{year}</option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => void fetchReport()}
                disabled={loadingReport || !hasReportCategorySelection}
                className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {loadingReport ? "Loading..." : "Refresh"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setReportFilters({});
                  setDraftReportCategories([]);
                  setDraftReportCategoryTypes([]);
                  setDraftReportDateFrom("");
                  setDraftReportDateTo("");
                  setReportDateFilter(null);
                  setReportDateFilterError("");
                  setReportNumericFilters({});
                  setReportPage(1);
                  setReportFilterResetKey((key) => key + 1);
                  setReportFilterOptionsLoaded(false);
                  setReportRows([]);
                  setReportColumns([]);
                  setReportTotalRows(0);
                }}
                disabled={!hasReportFilters}
                className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Reset Filters
              </button>
              <button
                type="button"
                onClick={() => void downloadFilteredReport()}
                disabled={downloadingReport || !hasReportCategorySelection || reportTotalRows === 0}
                className="rounded-lg bg-green-700 px-3 py-2 text-sm font-semibold text-white hover:bg-green-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {downloadingReport ? "Preparing Excel..." : "Excel"}
              </button>
            </div>
          </div>

          {reportError && (
            <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
              {reportError}
            </p>
          )}
          {reportQualityLimitsError && (
            <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
              {reportQualityLimitsError}
            </p>
          )}
          {reportFilterOptionsError && (
            <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
              {reportFilterOptionsError}
            </p>
          )}
          {downloadReportError && (
            <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
              {downloadReportError}
            </p>
          )}
          {loadingReportFilterOptions && (
            <p className="text-sm text-gray-500">Loading filter values...</p>
          )}

          <div className="flex flex-wrap items-end gap-3 rounded-lg border border-gray-200 bg-gray-50 p-3">
            <label className="min-w-44">
              <span className="mb-1 block text-sm font-semibold text-gray-700">Date field</span>
              <select
                value={draftReportDateColumn}
                onChange={(event) => setDraftReportDateColumn(event.target.value as ReportDateColumn)}
                aria-label="Choose report date field"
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
                value={draftReportDateFrom}
                onChange={(event) => setDraftReportDateFrom(event.target.value)}
                aria-label="Report start date"
                className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700"
              />
            </label>
            <label>
              <span className="mb-1 block text-sm font-semibold text-gray-700">To</span>
              <input
                type="date"
                value={draftReportDateTo}
                onChange={(event) => setDraftReportDateTo(event.target.value)}
                aria-label="Report end date"
                className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700"
              />
            </label>
            <button
              type="button"
              onClick={applyReportDateFilter}
              disabled={loadingReport || !draftReportDateFrom || !draftReportDateTo}
              className="rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Apply date filter
            </button>
            <button
              type="button"
              onClick={clearReportDateFilter}
              disabled={!reportDateFilter && !draftReportDateFrom && !draftReportDateTo}
              className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Clear dates
            </button>
            {reportDateFilter && (
              <p className="w-full text-xs text-gray-600">
                Applied: {reportDateFilter.column} from {reportDateFilter.from} to {reportDateFilter.to}
              </p>
            )}
            {reportDateFilterError && (
              <p role="alert" className="w-full text-sm text-red-700">{reportDateFilterError}</p>
            )}
          </div>

          <div className="flex flex-wrap items-end gap-3 rounded-lg border border-gray-200 bg-gray-50 p-3">
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-gray-700">Category</span>
              <IndianCottonReportFilter
                label="Category"
                options={reportCategoryOptions}
                selectedValues={draftReportCategories}
                onChange={setDraftReportCategories}
                includeAll
              />
            </div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-gray-700">Category Type</span>
              <IndianCottonReportFilter
                label="Category Type"
                options={reportCategoryTypeOptions}
                selectedValues={draftReportCategoryTypes}
                onChange={setDraftReportCategoryTypes}
                includeAll
              />
            </div>
            <button
              type="button"
              onClick={() => {
                setReportPage(1);
                setReportFilters((current) => ({
                  ...current,
                  Category: draftReportCategories,
                  "Category Type": draftReportCategoryTypes,
                }));
                setReportFilterOptionsLoaded(false);
              }}
              disabled={
                loadingReport
                || (draftReportCategories.length === 0 && draftReportCategoryTypes.length === 0)
              }
              className="rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Apply
            </button>
            <button
              type="button"
              onClick={() => setShowLimitsModal(true)}
              className="ml-auto rounded-lg border border-indigo-200 bg-indigo-50 px-4 py-2 text-sm font-semibold text-indigo-700 transition hover:bg-indigo-100"
            >
              Limits
            </button>
          </div>

          <div className="max-h-[70vh] overflow-auto rounded-lg border border-gray-200">
            <table className="min-w-max border-collapse text-left text-xs">
              <thead className="sticky top-0 z-10 bg-gray-100 text-gray-700">
                <tr>
                  <th scope="col" className="whitespace-nowrap border-b border-r border-gray-200 px-3 py-2 font-semibold">
                    Index No.
                  </th>
                  {reportColumns.map((column) => {
                    const filterDefinition = REPORT_FILTER_COLUMNS.find((item) => item.column === column);
                    const hasNumericFilter = REPORT_NUMERIC_FILTER_COLUMNS.has(column);
                    return (
                      <th
                        key={column}
                        scope="col"
                        aria-sort={reportSortBy === column
                          ? (reportSortDirection === "asc" ? "ascending" : "descending")
                          : "none"}
                        className="relative whitespace-nowrap border-b border-r border-gray-200 px-3 py-2 font-semibold"
                      >
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => sortReportByColumn(column)}
                            className="inline-flex items-center gap-1 text-left hover:text-red-700 focus:outline-none focus:ring-2 focus:ring-red-300"
                          >
                            {filterDefinition?.label ?? column}
                            <span aria-hidden="true" className="text-gray-500">
                              {reportSortBy === column ? (reportSortDirection === "asc" ? "↑" : "↓") : "↕"}
                            </span>
                          </button>
                          {filterDefinition && REPORT_DATE_FILTER_COLUMNS.has(column) ? (
                            <IndianCottonReportDateFilter
                              label={filterDefinition.label}
                              selectedValues={reportFilters[column] || []}
                              onChange={(values) => {
                                setReportPage(1);
                                setReportFilters((current) => ({ ...current, [column]: values }));
                                if (column === "Category" || column === "Category Type") {
                                  setReportFilterOptionsLoaded(false);
                                }
                                if (column === "Category") setDraftReportCategories(values);
                                if (column === "Category Type") setDraftReportCategoryTypes(values);
                              }}
                            />
                          ) : filterDefinition ? (
                            <IndianCottonReportFilter
                              label={filterDefinition.label}
                              options={reportFilterOptions[column] || []}
                              selectedValues={reportFilters[column] || []}
                              includeAll={column === "Category" || column === "Category Type"}
                              onChange={(values) => {
                                setReportPage(1);
                                setReportFilters((current) => ({ ...current, [column]: values }));
                              }}
                            />
                          ) : hasNumericFilter ? (
                            <IndianCottonNumericReportFilter
                              key={`${column}-${reportFilterResetKey}`}
                              label={column}
                              selectedFilter={reportNumericFilters[column]}
                              onApply={(filter) => {
                                setReportPage(1);
                                setReportNumericFilters((current) => ({ ...current, [column]: filter }));
                              }}
                              onClear={() => {
                                setReportPage(1);
                                setReportNumericFilters((current) => {
                                  const next = { ...current };
                                  delete next[column];
                                  return next;
                                });
                              }}
                            />
                          ) : null}
                        </div>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {hasReportCategorySelection && reportRows.map((row, rowIndex) => (
                  <tr key={`${String(row.BARGAINNO ?? "")}-${rowIndex}`} className="hover:bg-gray-50">
                    <td className="whitespace-nowrap border-r border-gray-100 px-3 py-2 text-gray-700">
                      <button
                        type="button"
                        onClick={() => {
                          const bargainNo = String(row.BARGAINNO ?? "").trim();
                          if (!bargainNo) return;
                          setSelectedReportBargainNo(bargainNo);
                          setConfirmReportBargainDelete(false);
                          setReportBargainActionError("");
                        }}
                        disabled={!String(row.BARGAINNO ?? "").trim()}
                        aria-label={`Edit or delete report row ${String(row.BARGAINNO ?? "")}`}
                        className="font-semibold text-blue-700 underline decoration-dotted underline-offset-2 hover:text-blue-900 disabled:cursor-not-allowed disabled:text-gray-400"
                      >
                        {(reportPage - 1) * reportPageSize + rowIndex + 1}
                      </button>
                    </td>
                    {reportColumns.map((column) => {
                      const value = row[column];
                      const numericValue = typeof value === "number" ? value : Number(value);
                      const category = String(row.Category ?? "");
                      const matchingLimits = value !== null
                        && value !== undefined
                        && value !== ""
                        && Number.isFinite(numericValue)
                        ? reportQualityLimits.filter((limit) =>
                          limit.parameter_name === column
                          && limit.is_active !== false
                          && (!limit.category || limit.category === category),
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
                          {value === null || value === undefined || value === ""
                            ? "—"
                            : column === "CG"
                              ? formatIndianCottonCgValue(value)
                              : REPORT_DATE_FILTER_COLUMNS.has(column)
                              ? formatDateDdMmYy(value) || "—"
                              : REPORT_DECIMAL_COLUMNS.has(column)
                              ? formatIndianCottonNumericValue(value)
                              : String(value)}
                        </td>
                      );
                    })}
                  </tr>
                ))}
                {!hasReportCategorySelection && (
                  <tr>
                    <td colSpan={reportColumns.length + 1} className="px-4 py-8 text-center text-sm text-gray-500">
                      Select a category or category type above, then click Apply to load the report.
                    </td>
                  </tr>
                )}
                {hasReportCategorySelection && !loadingReport && !reportError && reportRows.length === 0 && (
                  <tr>
                    <td colSpan={reportColumns.length + 1} className="px-4 py-8 text-center text-sm text-gray-500">
                      No Indian cotton results found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
            {loadingReport && (
              <p className="px-4 py-8 text-center text-sm text-gray-500">Loading Indian cotton results...</p>
            )}
          </div>

          <div className="flex items-center justify-between gap-3 text-sm">
            <span className="text-gray-500">
              {reportTotalRows === 0
                ? "No rows"
                : `Showing ${(reportPage - 1) * reportPageSize + 1}-${Math.min(reportPage * reportPageSize, reportTotalRows)} of ${reportTotalRows.toLocaleString()}`}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setReportPage((page) => Math.max(1, page - 1))}
                disabled={reportPage === 1 || loadingReport}
                className="rounded-lg border border-gray-300 px-3 py-2 font-semibold text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Previous
              </button>
              <button
                type="button"
                onClick={() => setReportPage((page) => page + 1)}
                disabled={reportPage * reportPageSize >= reportTotalRows || loadingReport}
                className="rounded-lg border border-gray-300 px-3 py-2 font-semibold text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Next
              </button>
            </div>
          </div>

          {hasReportCategorySelection && <section className="space-y-3 rounded-xl border border-gray-200 bg-gray-50 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-bold text-gray-800">Filtered Parameter Summary</h3>
                <p className="mt-1 text-xs text-gray-500">Statistics are calculated across all matching rows.</p>
              </div>
              {loadingParameterSummary && (
                <span className="text-xs font-medium text-gray-500">Calculating...</span>
              )}
            </div>
            {parameterSummaryError && (
              <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
                {parameterSummaryError}
              </p>
            )}
            <div className="overflow-auto rounded-lg border border-gray-200 bg-white">
              <table className="min-w-max border-collapse text-left text-xs">
                <thead className="bg-gray-100 text-gray-700">
                  <tr>
                    <th scope="col" className="sticky left-0 border-b border-r border-gray-200 bg-gray-100 px-3 py-2 font-semibold">
                      Statistic
                    </th>
                    <th scope="col" className="whitespace-nowrap border-b border-r border-gray-200 px-3 py-2 font-semibold">
                      Total No. of Lots
                    </th>
                    <th scope="col" className="whitespace-nowrap border-b border-r border-gray-200 px-3 py-2 font-semibold">
                      Total Bales
                    </th>
                    {parameterSummaryColumns.map((column) => (
                      <th key={column} scope="col" className="whitespace-nowrap border-b border-r border-gray-200 px-3 py-2 font-semibold">
                        {column}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {([
                    { key: "average", label: "Average", className: "bg-sky-50 text-sky-900" },
                    { key: "min", label: "Min", className: "bg-emerald-50 text-emerald-900" },
                    { key: "max", label: "Max", className: "bg-orange-50 text-orange-900" },
                    { key: "range", label: "Range", className: "bg-red-100 font-extrabold text-red-900" },
                  ] as const).map((summaryRow) => (
                    <tr key={summaryRow.key} className={summaryRow.className}>
                      <th scope="row" className={`sticky left-0 whitespace-nowrap border-r border-gray-200 px-3 py-2 text-left ${summaryRow.className}`}>
                        {summaryRow.label}
                      </th>
                      {summaryRow.key === "average" && (
                        <>
                          <td rowSpan={4} className="whitespace-nowrap border-r border-gray-200 bg-white px-3 py-2 text-center align-middle font-bold text-gray-800">
                            {reportTotals.totalLots.toLocaleString()}
                          </td>
                          <td rowSpan={4} className="whitespace-nowrap border-r border-gray-200 bg-white px-3 py-2 text-center align-middle font-bold text-gray-800">
                            {reportTotals.totalBales.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                          </td>
                        </>
                      )}
                      {parameterSummaryColumns.map((column) => {
                        const value = parameterSummary[column]?.[summaryRow.key];
                        return (
                          <td key={column} className="whitespace-nowrap border-r border-gray-200 px-3 py-2">
                            {value === null || value === undefined ? "—" : value.toFixed(2)}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>}
        </section>
      ) : (
        showAnalysisPage ? (
          <IndianCottonAnalysis
            onBack={() => setShowAnalysisPage(false)}
            onOpenLimits={() => setShowLimitsModal(true)}
            categoryTypeOptions={summary.categories}
            year={selectedCropYear}
            limitsRefreshKey={analysisLimitsRefreshKey}
          />
        ) : showTrendReport ? (
          <IndianCottonTrendReport onBack={() => setShowTrendReport(false)} />
        ) : showCottonTracker ? (
          <IndianCottonTracker onBack={() => setShowCottonTracker(false)} />
        ) : showBalesMatchingPage ? (
          <IndianCottonBalesMatching onBack={() => setShowBalesMatchingPage(false)} />
        ) : showCurrentStockNow ? (
          <LotNowCurrentStockTable
            title="Current Stock (Now)"
            onBack={() => setShowCurrentStockNow(false)}
            defaultTyprII="D"
            includeArrivalDate
          />
        ) : (
        <section className="space-y-5 rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
          <div>
            <h2 className="text-xl font-bold text-gray-800">Long Term Report</h2>
            <p className="mt-1 text-sm text-gray-500">Historical arrivals and testing activity.</p>
          </div>
          <div className="grid max-w-5xl grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            <button
              type="button"
              onClick={() => {
                setTestingHistoryError("");
                setShowTestingHistoryMonthPicker(true);
              }}
              className="flex min-h-28 items-center justify-between gap-4 rounded-xl border border-red-100 bg-red-50 p-5 text-left transition hover:border-red-200 hover:bg-red-100"
            >
              <div>
                <p className="text-sm font-bold text-red-700">Testing History</p>
                <p className="mt-1 text-sm text-gray-600">
                  Download date-wise arrival and tested lot counts
                </p>
              </div>
              <svg
                aria-hidden="true"
                className="h-7 w-7 shrink-0 text-red-700"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <path d="m7 10 5 5 5-5" />
                <path d="M12 15V3" />
              </svg>
            </button>
            <button
              type="button"
              onClick={() => setShowBargainLookupModal(true)}
              className="flex min-h-28 items-center justify-between gap-4 rounded-xl border border-blue-100 bg-blue-50 p-5 text-left transition hover:border-blue-200 hover:bg-blue-100"
            >
              <div>
                <p className="text-sm font-bold text-blue-700">Bargain No</p>
                <p className="mt-1 text-sm text-gray-600">Find, view, edit, or delete bargain details</p>
              </div>
              <svg
                aria-hidden="true"
                className="h-7 w-7 shrink-0 text-blue-700"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-4-4M8 11h6M11 8v6" />
              </svg>
            </button>
            <button
              type="button"
              onClick={() => setShowTrendReport(true)}
              className="flex min-h-28 items-center justify-between gap-4 rounded-xl border border-purple-100 bg-purple-50 p-5 text-left transition hover:border-purple-200 hover:bg-purple-100"
            >
              <div>
                <p className="text-sm font-bold text-purple-700">Trend Report</p>
                <p className="mt-1 text-sm text-gray-600">Filter lots and choose visible parameter groups</p>
              </div>
              <svg
                aria-hidden="true"
                className="h-7 w-7 shrink-0 text-purple-700"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M3 3v18h18" />
                <path d="m7 14 4-4 4 4 6-7" />
              </svg>
            </button>
            <button
              type="button"
              onClick={() => setShowCottonTracker(true)}
              className="flex min-h-28 items-center justify-between gap-4 rounded-xl border border-teal-100 bg-teal-50 p-5 text-left transition hover:border-teal-200 hover:bg-teal-100"
            >
              <div>
                <p className="text-sm font-bold text-teal-700">Cotton Tracker</p>
                <p className="mt-1 text-sm text-gray-600">View daily arrival Original Stock by category</p>
              </div>
              <svg
                aria-hidden="true"
                className="h-7 w-7 shrink-0 text-teal-700"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M3 3v18h18" />
                <path d="M7 14h3v4H7zM11 9h3v9h-3zM15 5h3v13h-3z" />
              </svg>
            </button>
            <button
              type="button"
              onClick={() => setShowAnalysisPage(true)}
              className="flex min-h-28 items-center justify-between gap-4 rounded-xl border border-amber-100 bg-amber-50 p-5 text-left transition hover:border-amber-200 hover:bg-amber-100"
            >
              <div>
                <p className="text-sm font-bold text-amber-700">Analysis</p>
                <p className="mt-1 text-sm text-gray-600">Open the analysis page</p>
              </div>
              <svg
                aria-hidden="true"
                className="h-7 w-7 shrink-0 text-amber-700"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M3 3v18h18" />
                <path d="M7 14h3v4H7zM11 9h3v9h-3zM15 5h3v13h-3z" />
              </svg>
            </button>
            <button
              type="button"
              onClick={() => setShowBalesMatchingPage(true)}
              className="flex min-h-28 items-center justify-between gap-4 rounded-xl border border-cyan-100 bg-cyan-50 p-5 text-left transition hover:border-cyan-200 hover:bg-cyan-100"
            >
              <div>
                <p className="text-sm font-bold text-cyan-700">Bales Matching</p>
                <p className="mt-1 text-sm text-gray-600">Open the Bales Matching page</p>
              </div>
              <svg
                aria-hidden="true"
                className="h-7 w-7 shrink-0 text-cyan-700"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M4 7h13l-3-3" />
                <path d="m17 4 3 3-3 3" />
                <path d="M20 17H7l3 3" />
                <path d="m7 20-3-3 3-3" />
              </svg>
            </button>
            <button
              type="button"
              onClick={() => setShowCurrentStockNow(true)}
              className="flex min-h-28 items-center justify-between gap-4 rounded-xl border border-green-100 bg-green-50 p-5 text-left transition hover:border-green-200 hover:bg-green-100"
            >
              <div>
                <p className="text-sm font-bold text-green-700">Current Stock (Now)</p>
                <p className="mt-1 text-sm text-gray-600">View current Lot Now Stock records</p>
              </div>
              <svg
                aria-hidden="true"
                className="h-7 w-7 shrink-0 text-green-700"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M3 7h18v13H3z" />
                <path d="M7 7V4h10v3M7 12h10M7 16h6" />
              </svg>
            </button>
          </div>
          {testingHistoryError && (
            <p role="alert" className="max-w-sm rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
              {testingHistoryError}
            </p>
          )}
        </section>
        )
      )}

      {showLimitsModal && (
        <IndianCottonLimits
          onClose={() => {
            setShowLimitsModal(false);
            setAnalysisLimitsRefreshKey((key) => key + 1);
          }}
          parameterOptions={reportParameterOptions}
          categoryOptions={reportCategoryOptions}
        />
      )}
      {showUploadChoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="indian-cotton-upload-choice-title"
            className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-gray-100 bg-gray-50 p-6">
              <h3 id="indian-cotton-upload-choice-title" className="text-xl font-bold text-gray-800">
                Choose Upload Type
              </h3>
              <button
                type="button"
                onClick={() => setShowUploadChoice(false)}
                aria-label="Close upload type dialog"
                className="text-2xl leading-none text-gray-400 transition hover:text-gray-600"
              >
                &times;
              </button>
            </div>
            <div className="grid max-h-[70vh] gap-3 overflow-y-auto p-6">
              <button
                type="button"
                onClick={() => {
                  setShowUploadChoice(false);
                  setShowArrivalUploadModal(true);
                }}
                className="rounded-xl border-2 border-red-700 px-5 py-4 text-left font-bold text-red-700 transition hover:bg-red-50"
              >
                Arrival
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowUploadChoice(false);
                  setShowWeightShortageUploadModal(true);
                }}
                className="rounded-xl border-2 border-red-700 px-5 py-4 text-left font-bold text-red-700 transition hover:bg-red-50"
              >
                Weight Shortage
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowUploadChoice(false);
                  setShowUploadModal(true);
                }}
                className="rounded-xl border-2 border-red-700 px-5 py-4 text-left font-bold text-red-700 transition hover:bg-red-50"
              >
                Avg Results
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowUploadChoice(false);
                  setShowHviImportModal(true);
                }}
                className="rounded-xl border-2 border-red-700 px-5 py-4 text-left font-bold text-red-700 transition hover:bg-red-50"
              >
                HVI Import
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowUploadChoice(false);
                  setShowTrashUploadModal(true);
                }}
                className="rounded-xl border-2 border-red-700 px-5 py-4 text-left font-bold text-red-700 transition hover:bg-red-50"
              >
                Trash Upload
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowUploadChoice(false);
                  setShowColumnUpdaterModal(true);
                }}
                className="rounded-xl border-2 border-red-700 px-5 py-4 text-left font-bold text-red-700 transition hover:bg-red-50"
              >
                Column Updater
              </button>
            </div>
          </div>
        </div>
      )}
      {arrivalSyncResult && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="arrival-sync-result-title"
            className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl"
          >
            <div className="border-b border-gray-100 bg-gray-50 p-6">
              <h3 id="arrival-sync-result-title" className="text-xl font-bold text-gray-800">
                Arrival Sync Complete
              </h3>
              <p className="mt-1 text-sm text-gray-500">
                New bargains were inserted and existing arrival values were synchronized.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3 p-6">
              <div className="rounded-xl border border-green-100 bg-green-50 p-4 text-center">
                <p className="text-2xl font-bold text-green-700">{arrivalSyncResult.inserted.toLocaleString()}</p>
                <p className="mt-1 text-xs font-semibold text-green-800">New bargains inserted</p>
              </div>
              <div className="rounded-xl border border-blue-100 bg-blue-50 p-4 text-center">
                <p className="text-2xl font-bold text-blue-700">{arrivalSyncResult.updated.toLocaleString()}</p>
                <p className="mt-1 text-xs font-semibold text-blue-800">Existing bargains updated</p>
              </div>
              <div className="rounded-xl border border-gray-200 bg-gray-50 p-4 text-center">
                <p className="text-2xl font-bold text-gray-700">{arrivalSyncResult.unchanged.toLocaleString()}</p>
                <p className="mt-1 text-xs font-semibold text-gray-700">Already up to date</p>
              </div>
              <div className="rounded-xl border border-amber-100 bg-amber-50 p-4 text-center">
                <p className="text-2xl font-bold text-amber-700">{arrivalSyncResult.duplicates.toLocaleString()}</p>
                <p className="mt-1 text-xs font-semibold text-amber-800">Duplicates skipped</p>
              </div>
              <p className="col-span-2 text-center text-xs text-gray-500">
                {arrivalSyncResult.arrivalCount.toLocaleString()} arrival bargains checked.
              </p>
            </div>
            <div className="flex justify-end border-t border-gray-100 bg-gray-50 p-4">
              <button
                type="button"
                onClick={() => setArrivalSyncResult(null)}
                className="rounded-lg bg-red-700 px-5 py-2 text-sm font-semibold text-white transition hover:bg-red-800"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
      {showArrivalUploadModal && (
        <IndianCottonArrivalUploadModal
          onClose={() => setShowArrivalUploadModal(false)}
          onUploadSuccess={() => {
            void fetchSummary();
            void fetchSamplingSummary();
          }}
        />
      )}
      {showWeightShortageUploadModal && (
        <IndianCottonWeightShortageUploadModal
          onClose={() => setShowWeightShortageUploadModal(false)}
        />
      )}
      {showHviImportModal && (
        <IndianCottonHviImportModal
          onClose={() => setShowHviImportModal(false)}
          onUploadSuccess={() => {
            void fetchSummary();
            void fetchSamplingSummary();
          }}
        />
      )}
      {showTrashUploadModal && (
        <IndianCottonTrashUploadModal
          onClose={() => setShowTrashUploadModal(false)}
          onUploadSuccess={() => {
            void fetchSummary();
            void fetchSamplingSummary();
          }}
        />
      )}
      {showColumnUpdaterModal && (
        <IndianCottonColumnUpdaterModal
          onClose={() => setShowColumnUpdaterModal(false)}
          onUploadSuccess={() => {
            void fetchSummary();
            void fetchSamplingSummary();
          }}
        />
      )}
      {showUploadModal && (
        <IndianCottonUploadModal
          onClose={() => setShowUploadModal(false)}
          onUploadSuccess={() => {
            void fetchSummary();
            void fetchSamplingSummary();
          }}
        />
      )}
      {activeStatus && (
        <IndianCottonPendingModal
          status={activeStatus}
          cropYear={selectedCropYear}
          onClose={() => setActiveStatus(null)}
          onUpdated={() => {
            void fetchSummary();
            void fetchSamplingSummary();
          }}
        />
      )}
      {showParameterUpdate && (
        <IndianCottonParameterUpdateModal
          onClose={() => setShowParameterUpdate(false)}
          onUpdated={() => {
            void fetchSummary();
            void fetchSamplingSummary();
          }}
        />
      )}
      {showSamplingModal && (
        <IndianCottonSamplingModal
          categoryFilter={samplingCategoryFilter}
          cropYear={selectedCropYear}
          mode={samplingModalMode}
          onClose={() => setShowSamplingModal(false)}
          onMarked={() => void fetchSamplingSummary()}
        />
      )}
      {showTestingHistoryMonthPicker && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="testing-history-month-title"
            className="w-full max-w-md rounded-2xl bg-white shadow-2xl"
          >
            <div className="border-b border-gray-100 bg-gray-50 p-5">
              <h3 id="testing-history-month-title" className="text-lg font-bold text-gray-800">
                Download Testing History
              </h3>
              <p className="mt-1 text-sm text-gray-500">Choose the month and year for the Excel report.</p>
            </div>
            <div className="p-5">
              <label htmlFor="testing-history-month" className="block text-sm font-semibold text-gray-700">
                Month and year
              </label>
              <input
                id="testing-history-month"
                type="month"
                value={testingHistoryMonth}
                onChange={(event) => setTestingHistoryMonth(event.target.value)}
                className="mt-2 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-700 focus:border-red-500 focus:outline-none focus:ring-2 focus:ring-red-100"
              />
              {testingHistoryError && (
                <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
                  {testingHistoryError}
                </p>
              )}
            </div>
            <div className="flex justify-end gap-2 border-t border-gray-100 bg-gray-50 p-4">
              <button
                type="button"
                onClick={() => setShowTestingHistoryMonthPicker(false)}
                disabled={downloadingTestingHistory}
                className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-100 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const downloaded = await downloadTestingHistory(testingHistoryMonth);
                  if (downloaded) setShowTestingHistoryMonthPicker(false);
                }}
                disabled={!testingHistoryMonth || downloadingTestingHistory}
                className="rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {downloadingTestingHistory ? "Preparing Excel..." : "Download Excel"}
              </button>
            </div>
          </div>
        </div>
      )}
      {selectedReportBargainNo && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="report-row-actions-title"
            className="w-full max-w-md space-y-4 rounded-xl bg-white p-6 shadow-2xl"
          >
            <div>
              <h2 id="report-row-actions-title" className="text-lg font-bold text-gray-800">
                {confirmReportBargainDelete ? "Confirm row deletion" : "Report row actions"}
              </h2>
              <p className="mt-1 text-sm text-gray-600">
                BARGAINNO: <span className="font-semibold">{selectedReportBargainNo}</span>
              </p>
            </div>
            {reportBargainActionError && (
              <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
                {reportBargainActionError}
              </p>
            )}
            {confirmReportBargainDelete ? (
              <>
                <p className="text-sm text-red-800">
                  Delete this row from Indian Cotton Results? This cannot be undone. The Cotton Arrival row will not be deleted.
                </p>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmReportBargainDelete(false)}
                    disabled={deletingReportBargain}
                    className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => void deleteSelectedReportBargain()}
                    disabled={deletingReportBargain}
                    className="rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-50"
                  >
                    {deletingReportBargain ? "Deleting..." : "Confirm delete"}
                  </button>
                </div>
              </>
            ) : (
              <div className="flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const bargainNo = selectedReportBargainNo;
                    setSelectedReportBargainNo(null);
                    setEditingReportBargainNo(bargainNo);
                  }}
                  className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800"
                >
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setReportBargainActionError("");
                    setConfirmReportBargainDelete(true);
                  }}
                  className="rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800"
                >
                  Delete
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedReportBargainNo(null)}
                  className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50"
                >
                  Cancel
                </button>
              </div>
            )}
          </section>
        </div>
      )}
      {editingReportBargainNo && (
        <IndianCottonBargainLookupModal
          initialBargainNo={editingReportBargainNo}
          startInEditMode
          onClose={() => setEditingReportBargainNo(null)}
          onDeleted={() => {
            void fetchReport();
            void fetchParameterSummary();
            void fetchSummary();
            void fetchSamplingSummary();
          }}
          onUpdated={() => {
            void fetchReport();
            void fetchParameterSummary();
            void fetchSummary();
            void fetchSamplingSummary();
          }}
        />
      )}
      {showBargainLookupModal && (
        <IndianCottonBargainLookupModal
          onClose={() => setShowBargainLookupModal(false)}
          onDeleted={() => {
            void fetchSummary();
            void fetchSamplingSummary();
          }}
        />
      )}
    </div>
  );
}
