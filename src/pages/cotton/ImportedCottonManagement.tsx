import { useCallback, useEffect, useState, type FormEvent } from "react";
import * as XLSX from "xlsx";
import { API_BASE_URL } from "../../config";
import { useRolePermissions, type PageAccessUser } from "../../hooks/useRolePermissions";

interface ImportedCottonFieldDefinition {
  name: string;
  label: string;
  type: "text" | "date" | "number" | "integer" | "checkbox";
  readOnly?: boolean;
  required?: boolean;
}

const IMPORTED_COTTON_VARIETY_FIELD: ImportedCottonFieldDefinition = {
  name: "variety",
  label: "Variety",
  type: "text",
  required: true,
};
const IMPORTED_COTTON_STATUS_FIELD: ImportedCottonFieldDefinition = {
  name: "status",
  label: "Status",
  type: "text",
  readOnly: true,
};

const IMPORTED_COTTON_SECTIONS: Array<{
  title: string;
  fields: ImportedCottonFieldDefinition[];
}> = [
  {
    title: "Import Details",
    fields: [
      IMPORTED_COTTON_VARIETY_FIELD,
      { name: "contract_no", label: "Contract No.", type: "text", required: true },
      { name: "invoice_no", label: "Invoice No.", type: "text", required: true },
      { name: "date_of_arrival", label: "Date of Arrival", type: "date", required: true },
      { name: "supplier", label: "Supplier", type: "text", required: true },
      { name: "scheme", label: "Scheme", type: "text", required: true },
      { name: "no_of_container", label: "No. of Containers", type: "integer" },
      { name: "original_stock", label: "Original Stock", type: "number" },
      { name: "current_stock", label: "Current Stock", type: "number" },
      { name: "planned_stock", label: "Planned Stock", type: "number" },
      { name: "balance", label: "Balance", type: "number", readOnly: true },
      IMPORTED_COTTON_STATUS_FIELD,
      { name: "crop_year", label: "Crop Year", type: "text" },
      { name: "godown_no", label: "Godown No.", type: "text" },
      { name: "lot_now", label: "Lot Now", type: "text" },
      { name: "variety_wt", label: "Variety WT", type: "text", required: true },
    ],
  },
  {
    title: "Grade Details",
    fields: [
      { name: "grade", label: "Grade", type: "text" },
      { name: "staple", label: "Staple", type: "text" },
      { name: "contractual_parameter", label: "Contractual Parameter", type: "text" },
    ],
  },
  {
    title: "Issue Details",
    fields: [
      { name: "issue_to_unit", label: "Issue to Unit", type: "text" },
      { name: "product", label: "Product", type: "text" },
    ],
  },
  {
    title: "Quality Parameters",
    fields: [
      { name: "mic", label: "MIC", type: "number" },
      { name: "max_mic", label: "Max MIC", type: "number" },
      { name: "min_mic", label: "Min MIC", type: "number" },
      { name: "mic_cv", label: "MIC CV", type: "number" },
      { name: "uhml", label: "UHML", type: "number" },
      { name: "ui", label: "UI", type: "number" },
      { name: "str", label: "STR", type: "number" },
      { name: "rd", label: "Rd", type: "number" },
      { name: "b", label: "B", type: "number" },
      { name: "max_b", label: "Max B", type: "number" },
      { name: "min_b", label: "Min B", type: "number" },
      { name: "b_cv_percent", label: "B CV %", type: "number" },
    ],
  },
  {
    title: "Additional Details",
    fields: [
      { name: "supplier_data_received", label: "Supplier Data Received", type: "checkbox" },
      { name: "usage_type", label: "Usage Type", type: "text" },
    ],
  },
  {
    title: "TC Details",
    fields: [{ name: "tc_number", label: "TC Number", type: "text" }],
  },
];

const IMPORTED_COTTON_FIELDS = IMPORTED_COTTON_SECTIONS.flatMap((section) => section.fields);
const IMPORTED_COTTON_SUMMARY_FILTER_FIELDS = [
  IMPORTED_COTTON_VARIETY_FIELD,
  IMPORTED_COTTON_STATUS_FIELD,
] as const;
const IMPORTED_COTTON_SUMMARY_GROUP_OPTIONS = [
  { value: "variety", label: "Variety" },
  { value: "contract_no", label: "Contract No." },
  { value: "invoice_no", label: "Invoice No." },
  { value: "supplier", label: "Supplier" },
  { value: "arrival_year", label: "Arrival Year" },
] as const;
type ImportedCottonSummaryGroupBy = typeof IMPORTED_COTTON_SUMMARY_GROUP_OPTIONS[number]["value"];
const HVI_DATA_FIELDS = new Set([
  "mic",
  "max_mic",
  "min_mic",
  "mic_cv",
  "uhml",
  "ui",
  "str",
  "rd",
  "b",
  "max_b",
  "min_b",
  "b_cv_percent",
]);
const OTHER_COLUMN_FIELDS = new Set([
  "grade",
  "staple",
  "contractual_parameter",
  "crop_year",
  "godown_no",
  "lot_now",
  "issue_to_unit",
  "product",
  "supplier_data_received",
  "usage_type",
  "variety_wt",
  "tc_number",
]);
type ImportedCottonFormValues = Record<string, string>;

interface ImportedCottonRecord extends Record<string, unknown> {
  id: string;
  created_at?: string;
  updated_at?: string;
}

interface ImportedCottonStockMismatch {
  invoiceNo: string;
  originalStock: number;
  noOfBales: number;
  recordIds: string[];
}

interface ImportedCottonResponse<T> {
  success: boolean;
  data?: T;
  error?: string;
}

async function requestImportedCotton<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE_URL}/api/imported-cotton/records${path}`, init);
  let result: ImportedCottonResponse<T> | null;
  try {
    result = await response.json() as ImportedCottonResponse<T>;
  } catch {
    if (response.status === 404) {
      throw new Error("Imported cotton records API was not found. Restart or update the backend service.");
    }
    throw new Error("The imported cotton API returned an invalid response.");
  }
  if (!result) throw new Error("The imported cotton API returned an invalid response.");
  if (!response.ok || !result.success || result.data === undefined) {
    throw new Error(result.error || "Imported cotton request failed.");
  }
  return result.data;
}

function createFormValues(record?: ImportedCottonRecord): ImportedCottonFormValues {
  return Object.fromEntries(IMPORTED_COTTON_FIELDS.map((field) => {
    const value = field.name === "balance" && record
      ? getCalculatedBalance(record.original_stock, record.planned_stock)
      : record?.[field.name];
    if (field.type === "checkbox") return [field.name, value === true ? "true" : "false"];
    if (value === null || value === undefined) return [field.name, ""];
    const textValue = String(value);
    return [field.name, field.type === "date" ? textValue.slice(0, 10) : textValue];
  })) as ImportedCottonFormValues;
}

function formatRecordValue(value: unknown, field: ImportedCottonFieldDefinition): string {
  if (value === null || value === undefined || value === "") return "—";
  if (field.type === "checkbox") return value === true ? "Yes" : "No";
  if (field.type === "date") {
    const isoDate = String(value).slice(0, 10);
    const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
    if (dateMatch) return `${dateMatch[3]}-${dateMatch[2]}-${dateMatch[1].slice(-2)}`;
  }
  return String(value);
}

interface ImportedCottonFilterOption {
  value: string;
  label: string;
}

function getCalculatedBalance(originalStock: unknown, plannedStock: unknown): number | null {
  const originalIsBlank = originalStock === null || originalStock === undefined || originalStock === "";
  const plannedIsBlank = plannedStock === null || plannedStock === undefined || plannedStock === "";
  if (originalIsBlank && plannedIsBlank) return null;

  const originalValue = originalIsBlank ? 0 : Number(originalStock);
  const plannedValue = plannedIsBlank ? 0 : Number(plannedStock);
  if (!Number.isFinite(originalValue) || !Number.isFinite(plannedValue)) return null;
  return originalValue - plannedValue;
}

function getImportedCottonStatus(
  originalStock: unknown,
  currentStock: unknown,
  plannedStock: unknown,
): "used" | "unused" | "remaining" | "running" {
  const getNumber = (value: unknown): number | null => {
    if (value === null || value === undefined || (typeof value === "string" && value.trim() === "")) {
      return null;
    }
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
  };

  const originalValue = getNumber(originalStock);
  const currentValue = getNumber(currentStock);
  const plannedValue = getNumber(plannedStock);
  if (originalValue === null && currentValue === null && plannedValue === null) return "unused";
  if (currentValue === 0) return "used";

  const balance = originalValue === null && plannedValue === null
    ? null
    : (originalValue ?? 0) - (plannedValue ?? 0);
  if (
    originalValue !== null &&
    currentValue !== null &&
    balance !== null &&
    originalValue === currentValue &&
    currentValue === balance
  ) {
    return "unused";
  }
  if (currentValue !== null && balance !== null && currentValue !== 0 && balance !== 0 && currentValue === balance) {
    return "remaining";
  }
  return "running";
}

function getImportedCottonFieldValue(
  record: ImportedCottonRecord,
  field: ImportedCottonFieldDefinition,
): unknown {
  if (field.name === "balance") return getCalculatedBalance(record.original_stock, record.planned_stock);
  return record[field.name];
}

function getStockAmount(value: unknown): number {
  if (value === null || value === undefined || value === "") return 0;
  const amount = Number(value);
  return Number.isFinite(amount) ? amount : 0;
}

function getSummaryGroupValue(record: ImportedCottonRecord, groupBy: ImportedCottonSummaryGroupBy): string {
  if (groupBy === "arrival_year") {
    const year = typeof record.date_of_arrival === "string"
      ? /^(\d{4})/.exec(record.date_of_arrival)?.[1]
      : undefined;
    return year || "(Blank)";
  }

  const value = record[groupBy];
  return value === null || value === undefined || String(value).trim() === ""
    ? "(Blank)"
    : String(value).trim();
}

function getExistingValues(records: ImportedCottonRecord[], fieldName: string): string[] {
  return [...new Set(records.flatMap((record) => {
    const value = record[fieldName];
    return typeof value === "string" && value.trim() ? [value.trim()] : [];
  }))].sort((left, right) =>
    left.localeCompare(right, undefined, { numeric: true, sensitivity: "base" })
  );
}

function formatStockAmount(value: number): string {
  return value.toLocaleString(undefined, { maximumFractionDigits: 2 });
}

const EMPTY_FILTER_VALUE = "__empty_value__";

function getImportedCottonFilterValue(
  record: ImportedCottonRecord,
  field: ImportedCottonFieldDefinition,
): string {
  const value = getImportedCottonFieldValue(record, field);
  if (value === null || value === undefined || value === "") return EMPTY_FILTER_VALUE;
  if (field.type === "checkbox") return value === true ? "true" : "false";
  return String(value).trim();
}

function getImportedCottonFilterLabel(
  value: string,
  field: ImportedCottonFieldDefinition,
): string {
  if (value === EMPTY_FILTER_VALUE) return "(Blank)";
  if (field.type === "checkbox") return value === "true" ? "Yes" : "No";
  return value;
}

type ImportedCottonNumericFilter = {
  operator: "gte" | "gt" | "lt" | "lte";
  value: number;
};

type ImportedCottonArrivalFilter =
  | { mode: "range"; from: string; to: string }
  | { mode: "months"; values: string[] }
  | { mode: "years"; values: string[] };

const IMPORTED_COTTON_NUMERIC_OPERATORS = [
  { value: "gte", label: "Greater than or equal to (≥)" },
  { value: "gt", label: "Greater than (>)" },
  { value: "lt", label: "Less than (<)" },
  { value: "lte", label: "Less than or equal to (≤)" },
] as const;

function FilterIcon({ active }: { active: boolean }) {
  return (
    <svg
      aria-hidden="true"
      className={`h-4 w-4 ${active ? "text-red-700" : "text-gray-500"}`}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M4 5h16l-6.5 7.5v5l-3 1.5v-6.5L4 5z" />
    </svg>
  );
}

function ColumnValueFilter({
  label,
  options,
  selectedValues,
  onChange,
}: {
  label: string;
  options: ImportedCottonFilterOption[];
  selectedValues: string[];
  onChange: (values: string[]) => void;
}) {
  const [search, setSearch] = useState("");
  const [isOpen, setIsOpen] = useState(false);
  const visibleOptions = options.filter((option) =>
    option.label.toLocaleLowerCase().includes(search.toLocaleLowerCase())
  );

  return (
    <div className="relative inline-block align-middle">
      <button
        type="button"
        aria-expanded={isOpen}
        aria-label={`Filter ${label}${selectedValues.length > 0 ? `, ${selectedValues.length} selected` : ""}`}
        title={`Filter ${label}`}
        onClick={() => setIsOpen((open) => !open)}
        className="rounded p-1 hover:bg-gray-200 focus:outline-none focus:ring-2 focus:ring-red-300"
      >
        <FilterIcon active={selectedValues.length > 0} />
      </button>
      {selectedValues.length > 0 && (
        <span className="ml-0.5 text-[10px] font-bold text-red-700">{selectedValues.length}</span>
      )}
      {isOpen && (
        <div className="absolute left-0 top-full z-30 mt-1 w-64 max-w-[80vw] rounded-lg border border-gray-200 bg-white p-3 text-left font-normal shadow-xl">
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
            className="mt-2 w-full rounded border border-gray-300 px-2 py-1.5 text-xs"
          />
          <div className="mt-2 max-h-56 overflow-y-auto">
            {visibleOptions.map((option) => (
              <label key={option.value} className="flex cursor-pointer items-start gap-2 py-1 text-xs text-gray-700">
                <input
                  type="checkbox"
                  checked={selectedValues.includes(option.value)}
                  onChange={(event) => onChange(event.target.checked
                    ? [...selectedValues, option.value]
                    : selectedValues.filter((value) => value !== option.value))}
                  className="mt-0.5 rounded border-gray-300 text-red-700 focus:ring-red-600"
                />
                <span className="break-all">{option.label}</span>
              </label>
            ))}
            {visibleOptions.length === 0 && <p className="py-2 text-xs text-gray-500">No matching values.</p>}
          </div>
        </div>
      )}
    </div>
  );
}

function ColumnMultiValueApplyFilter({
  label,
  options,
  selectedValues,
  onApply,
}: {
  label: string;
  options: ImportedCottonFilterOption[];
  selectedValues: string[];
  onApply: (values: string[]) => void;
}) {
  const [search, setSearch] = useState("");
  const [isOpen, setIsOpen] = useState(false);
  const [draftSelectedValues, setDraftSelectedValues] = useState<string[]>(selectedValues);
  const visibleOptions = options.filter((option) =>
    option.label.toLocaleLowerCase().includes(search.toLocaleLowerCase())
  );

  return (
    <div className="relative">
      <button
        type="button"
        aria-expanded={isOpen}
        aria-label={`Filter ${label}${selectedValues.length > 0 ? `, ${selectedValues.length} selected` : ""}`}
        onClick={() => {
          if (isOpen) {
            setIsOpen(false);
          } else {
            setDraftSelectedValues(selectedValues);
            setIsOpen(true);
          }
        }}
        className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
      >
        <FilterIcon active={selectedValues.length > 0} />
        {label} Filter
        {selectedValues.length > 0 && (
          <span className="text-xs font-bold text-red-700">{selectedValues.length}</span>
        )}
        <span aria-hidden="true">▾</span>
      </button>
      {isOpen && (
        <div className="absolute left-0 top-full z-30 mt-1 w-72 max-w-[85vw] rounded-lg border border-gray-200 bg-white p-3 shadow-xl">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-gray-700">Select {label.toLocaleLowerCase()} values</span>
            <button
              type="button"
              onClick={() => setDraftSelectedValues([])}
              disabled={draftSelectedValues.length === 0}
              className="text-xs font-medium text-red-700 disabled:text-gray-400"
            >
              Clear selection
            </button>
          </div>
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={`Search ${label.toLocaleLowerCase()}`}
            aria-label={`Search ${label.toLocaleLowerCase()} filter options`}
            className="mt-2 w-full rounded border border-gray-300 px-2 py-1.5 text-xs"
          />
          <div className="mt-2 max-h-56 overflow-y-auto">
            {visibleOptions.map((option) => (
              <label key={option.value} className="flex cursor-pointer items-start gap-2 py-1 text-xs text-gray-700">
                <input
                  type="checkbox"
                  checked={draftSelectedValues.includes(option.value)}
                  onChange={(event) => setDraftSelectedValues((current) => event.target.checked
                    ? [...current, option.value]
                    : current.filter((value) => value !== option.value))}
                  className="mt-0.5 rounded border-gray-300 text-red-700 focus:ring-red-600"
                />
                <span className="break-all">{option.label}</span>
              </label>
            ))}
            {visibleOptions.length === 0 && <p className="py-2 text-xs text-gray-500">No matching values.</p>}
          </div>
          <div className="mt-3 flex justify-end">
            <button
              type="button"
              onClick={() => {
                onApply(draftSelectedValues);
                setIsOpen(false);
              }}
              className="rounded bg-red-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-800"
            >
              Apply
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function ColumnNumericFilter({
  label,
  selectedFilter,
  onChange,
  onClear,
  step,
}: {
  label: string;
  selectedFilter?: ImportedCottonNumericFilter;
  onChange: (filter: ImportedCottonNumericFilter) => void;
  onClear: () => void;
  step: string;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [operator, setOperator] = useState<ImportedCottonNumericFilter["operator"]>("gte");
  const [value, setValue] = useState("");

  const openFilter = () => {
    if (!isOpen) {
      setOperator(selectedFilter?.operator ?? "gte");
      setValue(selectedFilter ? String(selectedFilter.value) : "");
    }
    setIsOpen((open) => !open);
  };

  const apply = () => {
    const numericValue = Number(value);
    if (!Number.isFinite(numericValue) || value.trim() === "") return;
    onChange({ operator, value: numericValue });
    setIsOpen(false);
  };

  return (
    <div className="relative inline-block align-middle">
      <button
        type="button"
        aria-expanded={isOpen}
        aria-label={`Filter ${label}${selectedFilter ? ", active" : ""}`}
        title={`Filter ${label}`}
        onClick={openFilter}
        className="rounded p-1 hover:bg-gray-200 focus:outline-none focus:ring-2 focus:ring-red-300"
      >
        <FilterIcon active={Boolean(selectedFilter)} />
      </button>
      {selectedFilter && <span className="ml-0.5 text-[10px] font-bold text-red-700">1</span>}
      {isOpen && (
        <div className="absolute left-0 top-full z-30 mt-1 w-64 max-w-[80vw] rounded-lg border border-gray-200 bg-white p-3 text-left font-normal shadow-xl">
          <p className="text-xs font-semibold text-gray-700">{label}</p>
          <select
            value={operator}
            onChange={(event) => {
              const selectedOperator = IMPORTED_COTTON_NUMERIC_OPERATORS.find((item) => item.value === event.target.value);
              if (selectedOperator) setOperator(selectedOperator.value);
            }}
            aria-label={`Comparison for ${label}`}
            className="mt-2 w-full rounded border border-gray-300 px-2 py-1.5 text-xs"
          >
            {IMPORTED_COTTON_NUMERIC_OPERATORS.map((item) => (
              <option key={item.value} value={item.value}>{item.label}</option>
            ))}
          </select>
          <input
            type="number"
            step={step}
            value={value}
            onChange={(event) => setValue(event.target.value)}
            aria-label={`Comparison value for ${label}`}
            placeholder="Enter value"
            className="mt-2 w-full rounded border border-gray-300 px-2 py-1.5 text-xs"
          />
          <div className="mt-3 flex justify-between">
            <button
              type="button"
              onClick={() => {
                onClear();
                setValue("");
              }}
              disabled={!selectedFilter && value === ""}
              className="rounded px-2 py-1 text-xs font-medium text-gray-600 hover:bg-gray-100 disabled:text-gray-400"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={apply}
              disabled={value.trim() === "" || !Number.isFinite(Number(value))}
              className="rounded bg-red-700 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
            >
              Apply
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function ColumnArrivalDateFilter({
  selectedFilter,
  monthOptions,
  yearOptions,
  onChange,
}: {
  selectedFilter: ImportedCottonArrivalFilter | null;
  monthOptions: ImportedCottonFilterOption[];
  yearOptions: ImportedCottonFilterOption[];
  onChange: (filter: ImportedCottonArrivalFilter | null) => void;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [mode, setMode] = useState<"all" | "range" | "months" | "years">("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [selectedMonths, setSelectedMonths] = useState<string[]>([]);
  const [selectedYears, setSelectedYears] = useState<string[]>([]);

  const openFilter = () => {
    if (!isOpen) {
      setMode(selectedFilter?.mode ?? "all");
      setDateFrom(selectedFilter?.mode === "range" ? selectedFilter.from : "");
      setDateTo(selectedFilter?.mode === "range" ? selectedFilter.to : "");
      setSelectedMonths(selectedFilter?.mode === "months" ? selectedFilter.values : []);
      setSelectedYears(selectedFilter?.mode === "years" ? selectedFilter.values : []);
    }
    setIsOpen((open) => !open);
  };

  const options = mode === "months" ? monthOptions : yearOptions;
  const selections = mode === "months" ? selectedMonths : selectedYears;
  const setSelections = mode === "months" ? setSelectedMonths : setSelectedYears;
  const dateRangeInvalid = mode === "range" && (!dateFrom || !dateTo || dateFrom > dateTo);

  const apply = () => {
    if (mode === "all") onChange(null);
    else if (mode === "range" && !dateRangeInvalid) onChange({ mode, from: dateFrom, to: dateTo });
    else if (mode === "months" && selectedMonths.length > 0) onChange({ mode, values: selectedMonths });
    else if (mode === "years" && selectedYears.length > 0) onChange({ mode, values: selectedYears });
    else return;
    setIsOpen(false);
  };

  return (
    <div className="relative inline-block align-middle">
      <button
        type="button"
        aria-expanded={isOpen}
        aria-label={`Filter Date of Arrival${selectedFilter ? ", active" : ""}`}
        title="Filter Date of Arrival"
        onClick={openFilter}
        className="rounded p-1 hover:bg-gray-200 focus:outline-none focus:ring-2 focus:ring-red-300"
      >
        <FilterIcon active={Boolean(selectedFilter)} />
      </button>
      {selectedFilter && <span className="ml-0.5 text-[10px] font-bold text-red-700">1</span>}
      {isOpen && (
        <div className="absolute right-0 top-full z-30 mt-1 w-72 max-w-[85vw] rounded-lg border border-gray-200 bg-white p-3 text-left font-normal shadow-xl">
          <p className="text-xs font-semibold text-gray-700">Date of Arrival</p>
          <select
            value={mode}
            onChange={(event) => {
              const selectedMode = event.target.value;
              if (selectedMode !== "all" && selectedMode !== "range" && selectedMode !== "months" && selectedMode !== "years") return;
              setMode(selectedMode);
            }}
            aria-label="Date of Arrival filter type"
            className="mt-2 w-full rounded border border-gray-300 px-2 py-1.5 text-xs"
          >
            <option value="all">All</option>
            <option value="range">Date range</option>
            <option value="months">Month + Year</option>
            <option value="years">Year</option>
          </select>
          {mode === "range" && (
            <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label className="min-w-0 text-xs text-gray-600">
                <span className="mb-1 block">From date</span>
                <input
                  type="date"
                  value={dateFrom}
                  max={dateTo || undefined}
                  onChange={(event) => setDateFrom(event.target.value)}
                  className="w-full min-w-0 rounded border border-gray-300 px-1 py-1.5"
                />
              </label>
              <label className="min-w-0 text-xs text-gray-600">
                <span className="mb-1 block">To date</span>
                <input
                  type="date"
                  value={dateTo}
                  min={dateFrom || undefined}
                  onChange={(event) => setDateTo(event.target.value)}
                  className="w-full min-w-0 rounded border border-gray-300 px-1 py-1.5"
                />
              </label>
            </div>
          )}
          {(mode === "months" || mode === "years") && (
            <div className="mt-2 max-h-40 overflow-y-auto">
              {options.map((option) => (
                <label key={option.value} className="flex cursor-pointer items-center gap-2 py-1 text-xs text-gray-700">
                  <input
                    type="checkbox"
                    checked={selections.includes(option.value)}
                    onChange={(event) => setSelections(event.target.checked
                      ? [...selections, option.value]
                      : selections.filter((value) => value !== option.value))}
                    className="rounded border-gray-300 text-red-700 focus:ring-red-600"
                  />
                  {option.label}
                </label>
              ))}
              {options.length === 0 && <p className="py-2 text-xs text-gray-500">No values available.</p>}
            </div>
          )}
          <div className="mt-3 flex justify-between">
            <button
              type="button"
              onClick={() => {
                onChange(null);
                setMode("all");
                setDateFrom("");
                setDateTo("");
                setSelectedMonths([]);
                setSelectedYears([]);
              }}
              disabled={!selectedFilter}
              className="rounded px-2 py-1 text-xs font-medium text-gray-600 hover:bg-gray-100 disabled:text-gray-400"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={apply}
              disabled={dateRangeInvalid || ((mode === "months" || mode === "years") && selections.length === 0)}
              className="rounded bg-red-700 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
            >
              Apply
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function ImportedCottonExistingValueField({
  field,
  value,
  options,
  onChange,
}: {
  field: ImportedCottonFieldDefinition;
  value: string;
  options: string[];
  onChange: (value: string) => void;
}) {
  const [isAddingNew, setIsAddingNew] = useState(false);
  const inputId = `imported-cotton-${field.name}`;

  return (
    <div className="block text-sm text-gray-700">
      <div className="mb-1 flex items-center justify-between gap-2">
        <label htmlFor={inputId}>{field.label}</label>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              onChange("");
              setIsAddingNew((current) => !current);
            }}
            className="text-xs font-semibold text-red-700 hover:text-red-900"
          >
            {isAddingNew ? "Choose existing" : "+ Add new"}
          </button>
          {field.required && <span aria-hidden="true" className="font-semibold text-red-600">*</span>}
        </div>
      </div>
      {isAddingNew ? (
        <input
          id={inputId}
          type="text"
          required={field.required}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={`Enter ${field.label.toLocaleLowerCase()}`}
          className="w-full rounded-lg border border-gray-300 px-3 py-2 outline-none focus:border-red-500 focus:ring-2 focus:ring-red-100"
        />
      ) : (
        <select
          id={inputId}
          required={field.required}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 outline-none focus:border-red-500 focus:ring-2 focus:ring-red-100"
        >
          <option value="">Select {field.label}</option>
          {options.map((option) => <option key={option} value={option}>{option}</option>)}
        </select>
      )}
    </div>
  );
}

export default function ImportedCottonManagement({
  user,
  onBack,
}: {
  user: PageAccessUser;
  onBack: () => void;
}) {
  const permissions = useRolePermissions(user.role);
  const [records, setRecords] = useState<ImportedCottonRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [activeTab, setActiveTab] = useState<"dashboard" | "summary" | "details">("dashboard");
  const [summaryGroupBy, setSummaryGroupBy] = useState<ImportedCottonSummaryGroupBy>("variety");
  const [showStockMatch, setShowStockMatch] = useState(false);
  const [stockMatches, setStockMatches] = useState<ImportedCottonStockMismatch[]>([]);
  const [stockMatchesLoading, setStockMatchesLoading] = useState(false);
  const [stockMatchesError, setStockMatchesError] = useState("");
  const [editingStockMatchInvoiceNo, setEditingStockMatchInvoiceNo] = useState<string | null>(null);
  const [editingStockMatchRecordId, setEditingStockMatchRecordId] = useState("");
  const [stockMatchOriginalStock, setStockMatchOriginalStock] = useState("");
  const [stockMatchSaving, setStockMatchSaving] = useState(false);
  const [stockMatchSaveError, setStockMatchSaveError] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formValues, setFormValues] = useState<ImportedCottonFormValues>(() => createFormValues());
  const [varietyWtSuggestions, setVarietyWtSuggestions] = useState<string[]>([]);
  const [varietyWtSuggestionsLoading, setVarietyWtSuggestionsLoading] = useState(false);
  const [varietyWtSuggestionsError, setVarietyWtSuggestionsError] = useState("");
  const [columnFilters, setColumnFilters] = useState<Record<string, string[]>>({});
  const [numericFilters, setNumericFilters] = useState<Record<string, ImportedCottonNumericFilter>>({});
  const [arrivalDateFilter, setArrivalDateFilter] = useState<ImportedCottonArrivalFilter | null>(null);
  const [sortBy, setSortBy] = useState<string | null>(null);
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");
  const [showHviData, setShowHviData] = useState(false);
  const [visibleOtherColumns, setVisibleOtherColumns] = useState<string[]>([]);
  const [showOtherColumnsMenu, setShowOtherColumnsMenu] = useState(false);
  const [showDownloadMenu, setShowDownloadMenu] = useState(false);
  const [exportError, setExportError] = useState("");

  const loadRecords = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError("");
    try {
      const data = await requestImportedCotton<ImportedCottonRecord[]>("", { signal });
      setRecords(data);
    } catch (loadError) {
      if (!signal?.aborted) {
        setError(loadError instanceof Error ? loadError.message : "Failed to load imported cotton records.");
      }
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadRecords(controller.signal);
    return () => controller.abort();
  }, [loadRecords]);

  useEffect(() => {
    const controller = new AbortController();
    const loadVarietyWtSuggestions = async () => {
      setVarietyWtSuggestionsLoading(true);
      setVarietyWtSuggestionsError("");
      try {
        const suggestions = await requestImportedCotton<string[]>("/variety-wt-suggestions", {
          signal: controller.signal,
        });
        setVarietyWtSuggestions(suggestions);
      } catch (suggestionError) {
        if (!controller.signal.aborted) {
          console.error("Imported cotton Variety WT suggestions failed:", suggestionError);
          setVarietyWtSuggestionsError(
            suggestionError instanceof Error ? suggestionError.message : "Failed to load Variety WT suggestions."
          );
        }
      } finally {
        if (!controller.signal.aborted) setVarietyWtSuggestionsLoading(false);
      }
    };

    void loadVarietyWtSuggestions();
    return () => controller.abort();
  }, []);

  const totalOriginalStock = records.reduce((total, record) => total + (Number(record.original_stock) || 0), 0);
  const totalCurrentStock = records.reduce((total, record) => total + (Number(record.current_stock) || 0), 0);
  const schemeBreakdown = records.reduce<Record<string, number>>((totals, record) => {
    const scheme = typeof record.scheme === "string" && record.scheme.trim() ? record.scheme : "Unspecified";
    totals[scheme] = (totals[scheme] || 0) + (Number(record.current_stock) || 0);
    return totals;
  }, {});
  const supplierDataReceivedCount = records.filter((record) => record.supplier_data_received === true).length;
  const getFilterOptions = (field: ImportedCottonFieldDefinition): ImportedCottonFilterOption[] => [...new Set(
    records.map((record) => getImportedCottonFilterValue(record, field))
  )].sort((left, right) => {
    if (left === EMPTY_FILTER_VALUE) return 1;
    if (right === EMPTY_FILTER_VALUE) return -1;
    return left.localeCompare(right, undefined, { numeric: true, sensitivity: "base" });
  }).map((value) => ({
    value,
    label: getImportedCottonFilterLabel(value, field),
  }));
  const arrivalDates = records.map((record) =>
    typeof record.date_of_arrival === "string" ? record.date_of_arrival.slice(0, 10) : ""
  ).filter(Boolean);
  const arrivalMonthOptions: ImportedCottonFilterOption[] = [...new Set(
    arrivalDates.map((date) => date.slice(0, 7))
  )].sort((left, right) => right.localeCompare(left)).map((value) => ({
    value,
    label: new Date(`${value}-01T00:00:00`).toLocaleDateString(undefined, { month: "long", year: "numeric" }),
  }));
  const arrivalYearOptions: ImportedCottonFilterOption[] = [...new Set(
    arrivalDates.map((date) => date.slice(0, 4))
  )].sort((left, right) => right.localeCompare(left)).map((value) => ({ value, label: value }));

  const filteredRecords = records.filter((record) => {
    return IMPORTED_COTTON_FIELDS.every((field) => {
      if (field.type === "date") {
        if (!arrivalDateFilter) return true;
        const date = typeof record[field.name] === "string" ? String(record[field.name]).slice(0, 10) : "";
        if (arrivalDateFilter.mode === "range") {
          return date >= arrivalDateFilter.from && date <= arrivalDateFilter.to;
        }
        if (arrivalDateFilter.mode === "months") return arrivalDateFilter.values.includes(date.slice(0, 7));
        return arrivalDateFilter.values.includes(date.slice(0, 4));
      }

      if (field.type === "number" || field.type === "integer") {
        const numericFilter = numericFilters[field.name];
        if (!numericFilter) return true;
        const rawValue = getImportedCottonFieldValue(record, field);
        if (rawValue === null || rawValue === undefined || rawValue === "") return false;
        const value = Number(rawValue);
        if (!Number.isFinite(value)) return false;
        if (numericFilter.operator === "gte") return value >= numericFilter.value;
        if (numericFilter.operator === "gt") return value > numericFilter.value;
        if (numericFilter.operator === "lt") return value < numericFilter.value;
        return value <= numericFilter.value;
      }

      const selectedValues = columnFilters[field.name] || [];
      return selectedValues.length === 0 ||
        selectedValues.includes(getImportedCottonFilterValue(record, field));
    });
  });
  const summaryByValue = filteredRecords.reduce<Record<string, {
    originalStock: number;
    currentStock: number;
    plannedStock: number;
    balance: number;
  }>>((summary, record) => {
    const groupValue = getSummaryGroupValue(record, summaryGroupBy);
    const totals = summary[groupValue] || { originalStock: 0, currentStock: 0, plannedStock: 0, balance: 0 };
    const originalStock = getStockAmount(record.original_stock);
    const plannedStock = getStockAmount(record.planned_stock);
    totals.originalStock += originalStock;
    totals.currentStock += getStockAmount(record.current_stock);
    totals.plannedStock += plannedStock;
    totals.balance += getCalculatedBalance(record.original_stock, record.planned_stock) ?? 0;
    summary[groupValue] = totals;
    return summary;
  }, {});
  const summaryRows = Object.entries(summaryByValue)
    .sort(([left], [right]) => left.localeCompare(right, undefined, { numeric: true, sensitivity: "base" }));
  const summaryTotal = summaryRows.reduce((total, [, values]) => ({
    originalStock: total.originalStock + values.originalStock,
    currentStock: total.currentStock + values.currentStock,
    plannedStock: total.plannedStock + values.plannedStock,
    balance: total.balance + values.balance,
  }), { originalStock: 0, currentStock: 0, plannedStock: 0, balance: 0 });
  const sortedRecords = [...filteredRecords];
  const sortField = IMPORTED_COTTON_FIELDS.find((field) => field.name === sortBy);
  if (sortField) {
    sortedRecords.sort((left, right) => {
      const leftValue = getImportedCottonFieldValue(left, sortField);
      const rightValue = getImportedCottonFieldValue(right, sortField);
      let comparison = 0;
      if (leftValue === null || leftValue === undefined || leftValue === "") comparison = rightValue === null || rightValue === undefined || rightValue === "" ? 0 : 1;
      else if (rightValue === null || rightValue === undefined || rightValue === "") comparison = -1;
      else if (sortField.type === "number" || sortField.type === "integer") comparison = Number(leftValue) - Number(rightValue);
      else if (sortField.type === "checkbox") comparison = Number(Boolean(leftValue)) - Number(Boolean(rightValue));
      else comparison = String(leftValue).localeCompare(String(rightValue), undefined, { numeric: true, sensitivity: "base" });
      return sortDirection === "asc" ? comparison : -comparison;
    });
  }

  const hasActiveFilters = Object.values(columnFilters).some((values) => values.length > 0) ||
    Object.keys(numericFilters).length > 0 ||
    arrivalDateFilter !== null;
  const displayedFields = showHviData
    ? IMPORTED_COTTON_FIELDS
    : IMPORTED_COTTON_FIELDS.filter((field) => !HVI_DATA_FIELDS.has(field.name));
  const fieldsAfterOtherToggle = displayedFields.filter((field) =>
    !OTHER_COLUMN_FIELDS.has(field.name) || visibleOtherColumns.includes(field.name)
  );

  const clearFilters = () => {
    setColumnFilters({});
    setNumericFilters({});
    setArrivalDateFilter(null);
  };
  const sortByColumn = (column: string) => {
    if (sortBy === column) {
      setSortDirection((direction) => direction === "asc" ? "desc" : "asc");
    } else {
      setSortBy(column);
      setSortDirection("asc");
    }
  };
  const getExportData = () => sortedRecords.map((record) =>
    Object.fromEntries(fieldsAfterOtherToggle.map((field) => [
      field.label,
      formatRecordValue(getImportedCottonFieldValue(record, field), field),
    ]))
  );
  const downloadExcel = () => {
    if (sortedRecords.length === 0) return;
    const worksheet = XLSX.utils.json_to_sheet(getExportData(), {
      header: fieldsAfterOtherToggle.map((field) => field.label),
    });
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Imported Cotton");
    XLSX.writeFile(workbook, `Imported_Cotton_${new Date().toISOString().slice(0, 10)}.xlsx`);
    setShowDownloadMenu(false);
    setExportError("");
  };
  const loadStockMatches = async () => {
    setStockMatches([]);
    setStockMatchesError("");
    setStockMatchesLoading(true);
    try {
      const data = await requestImportedCotton<ImportedCottonStockMismatch[]>("/stock-matches");
      setStockMatches(data);
    } catch (stockMatchError) {
      console.error("Imported cotton stock match failed:", stockMatchError);
      setStockMatchesError(
        stockMatchError instanceof Error ? stockMatchError.message : "Failed to load stock mismatches."
      );
    } finally {
      setStockMatchesLoading(false);
    }
  };
  const openStockMatch = async () => {
    setShowStockMatch(true);
    await loadStockMatches();
  };
  const startStockMatchEdit = (mismatch: ImportedCottonStockMismatch) => {
    const importedRows = records.filter((record) => mismatch.recordIds.includes(record.id));
    if (importedRows.length === 0) {
      setStockMatchSaveError("The imported record for this invoice is unavailable. Reload and try again.");
      return;
    }

    setStockMatchSaveError("");
    setEditingStockMatchInvoiceNo(mismatch.invoiceNo);
    setEditingStockMatchRecordId(importedRows[0].id);
    setStockMatchOriginalStock(String(importedRows[0].original_stock ?? ""));
  };
  const cancelStockMatchEdit = () => {
    setEditingStockMatchInvoiceNo(null);
    setEditingStockMatchRecordId("");
    setStockMatchOriginalStock("");
    setStockMatchSaveError("");
  };
  const saveStockMatchOriginalStock = async (mismatch: ImportedCottonStockMismatch) => {
    if (!editingStockMatchRecordId) {
      setStockMatchSaveError("Choose an imported record to edit.");
      return;
    }
    const originalStock = Number(stockMatchOriginalStock);
    if (stockMatchOriginalStock.trim() === "" || !Number.isFinite(originalStock)) {
      setStockMatchSaveError("Original Stock must be a valid number.");
      return;
    }

    setStockMatchSaving(true);
    setStockMatchSaveError("");
    try {
      const updatedRecord = await requestImportedCotton<ImportedCottonRecord>(
        `/${encodeURIComponent(editingStockMatchRecordId)}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ values: { original_stock: originalStock } }),
        },
      );
      setRecords((current) => current.map((record) =>
        record.id === updatedRecord.id ? updatedRecord : record
      ));
      setMessage(`Original Stock updated for invoice ${mismatch.invoiceNo}.`);
      cancelStockMatchEdit();
      await loadStockMatches();
    } catch (saveError) {
      console.error("Imported cotton stock match update failed:", saveError);
      setStockMatchSaveError(
        saveError instanceof Error ? saveError.message : "Failed to update Original Stock."
      );
    } finally {
      setStockMatchSaving(false);
    }
  };
  const openCreateForm = () => {
    setEditingId(null);
    setFormValues(createFormValues());
    setShowForm(true);
    setError("");
    setMessage("");
  };

  const openEditForm = (record: ImportedCottonRecord) => {
    setEditingId(record.id);
    setFormValues(createFormValues(record));
    setShowForm(true);
    setError("");
    setMessage("");
  };

  const handleSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setMessage("");
    const missingRequiredFields = IMPORTED_COTTON_FIELDS.filter((field) =>
      field.required && !String(formValues[field.name] ?? "").trim()
    );
    if (missingRequiredFields.length > 0) {
      setError(`Complete the required fields: ${missingRequiredFields.map((field) => field.label).join(", ")}.`);
      return;
    }
    setSaving(true);
    const values = Object.fromEntries(IMPORTED_COTTON_FIELDS.map((field) => [
      field.name,
      field.name === "balance"
        ? getCalculatedBalance(formValues.original_stock, formValues.planned_stock) ?? ""
        : field.name === "status"
          ? getImportedCottonStatus(formValues.original_stock, formValues.current_stock, formValues.planned_stock)
          : field.type === "checkbox" ? formValues[field.name] === "true" : formValues[field.name],
    ]));

    try {
      const record = await requestImportedCotton<ImportedCottonRecord>(
        editingId ? `/${encodeURIComponent(editingId)}` : "",
        {
          method: editingId ? "PUT" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ values }),
        },
      );
      setRecords((current) => editingId
        ? current.map((item) => item.id === record.id ? record : item)
        : [record, ...current]);
      setShowForm(false);
      setMessage(editingId ? "Imported cotton record updated." : "Imported cotton record added.");
    } catch (saveError) {
      console.error("Imported cotton save failed:", saveError);
      setError(saveError instanceof Error ? saveError.message : "Failed to save imported cotton record.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (record: ImportedCottonRecord) => {
    if (!window.confirm(`Delete imported cotton record ${record.id}? This cannot be undone.`)) return;
    setDeletingId(record.id);
    setError("");
    setMessage("");
    try {
      await requestImportedCotton<{ id: string }>(`/${encodeURIComponent(record.id)}`, { method: "DELETE" });
      setRecords((current) => current.filter((item) => item.id !== record.id));
      setMessage("Imported cotton record deleted.");
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "Failed to delete imported cotton record.");
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-xl font-bold text-red-700 sm:text-2xl">Imported Cotton Management</h2>
        <button
          type="button"
          onClick={onBack}
          className="shrink-0 text-sm font-medium text-red-700 hover:text-red-800"
        >
          Back to Cotton &rarr;
        </button>
      </div>

      {error && !showForm && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      )}
      {message && (
        <div role="status" className="rounded-lg border border-green-200 bg-green-50 p-4 text-sm text-green-700">
          {message}
        </div>
      )}
      {exportError && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {exportError}
        </div>
      )}

      <div className="flex gap-2 border-b border-gray-200" role="tablist" aria-label="Imported cotton views">
        {([
          { id: "dashboard", label: "Dashboard" },
          { id: "details", label: "Details" },
          { id: "summary", label: "Summary" },
        ] as const).map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`border-b-2 px-4 py-3 text-sm font-semibold transition-colors ${
              activeTab === tab.id
                ? "border-red-600 text-red-700"
                : "border-transparent text-gray-500 hover:border-gray-300 hover:text-gray-700"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === "summary" ? (
        <section className="space-y-4" role="tabpanel">
          {showStockMatch ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-lg font-semibold text-gray-800">Stock Match</h3>
                <button
                  type="button"
                  onClick={() => setShowStockMatch(false)}
                  className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
                >
                  Back to Summary
                </button>
              </div>
              {stockMatchesError && (
                <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
                  {stockMatchesError}
                </div>
              )}
              {stockMatchSaveError && (
                <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
                  {stockMatchSaveError}
                </div>
              )}
              <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white shadow-sm">
                <table className="min-w-full divide-y divide-gray-200 text-left text-sm">
                  <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-500">
                    <tr>
                      {["Invoice No.", "Original Stock", "No of Bales"].map((column) => (
                        <th key={column} className="whitespace-nowrap px-4 py-3 font-semibold">{column}</th>
                      ))}
                      <th className="whitespace-nowrap px-4 py-3 font-semibold">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {stockMatchesLoading ? (
                      <tr><td colSpan={4} className="px-4 py-8 text-center text-gray-500">Loading stock mismatches...</td></tr>
                    ) : stockMatchesError ? (
                      <tr><td colSpan={4} className="px-4 py-8 text-center text-gray-500">Stock mismatches could not be loaded.</td></tr>
                    ) : stockMatches.length === 0 ? (
                      <tr><td colSpan={4} className="px-4 py-8 text-center text-gray-500">No mismatched imported-cotton invoices found.</td></tr>
                    ) : stockMatches.map((record) => {
                      const isEditing = editingStockMatchInvoiceNo === record.invoiceNo;
                      const importedRows = records.filter((item) => record.recordIds.includes(item.id));
                      return (
                        <tr key={record.invoiceNo} className="text-gray-700">
                          <td className="whitespace-nowrap px-4 py-3">{record.invoiceNo}</td>
                          <td className="whitespace-nowrap px-4 py-3">
                            {isEditing ? (
                              <div className="space-y-2">
                                {importedRows.length > 1 && (
                                  <select
                                    aria-label={`Choose imported record for invoice ${record.invoiceNo}`}
                                    value={editingStockMatchRecordId}
                                    onChange={(event) => {
                                      const selectedRecord = importedRows.find((item) => item.id === event.target.value);
                                      if (!selectedRecord) return;
                                      setEditingStockMatchRecordId(selectedRecord.id);
                                      setStockMatchOriginalStock(String(selectedRecord.original_stock ?? ""));
                                    }}
                                    className="w-full rounded border border-gray-300 px-2 py-1.5 text-xs"
                                  >
                                    {importedRows.map((item, index) => {
                                      const label = [item.variety, item.lot_now]
                                        .filter((value) => typeof value === "string" && value.trim())
                                        .join(" · ");
                                      return (
                                        <option key={item.id} value={item.id}>
                                          {label || `Imported record ${index + 1}`}
                                        </option>
                                      );
                                    })}
                                  </select>
                                )}
                                <input
                                  type="number"
                                  step="any"
                                  aria-label={`Original Stock for invoice ${record.invoiceNo}`}
                                  value={stockMatchOriginalStock}
                                  onChange={(event) => setStockMatchOriginalStock(event.target.value)}
                                  className="w-full rounded border border-gray-300 px-2 py-1.5"
                                />
                              </div>
                            ) : (
                              formatStockAmount(record.originalStock)
                            )}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3">{formatStockAmount(record.noOfBales)}</td>
                          <td className="whitespace-nowrap px-4 py-3">
                            {permissions.canEdit && (
                              isEditing ? (
                                <div className="flex gap-3">
                                  <button
                                    type="button"
                                    onClick={() => void saveStockMatchOriginalStock(record)}
                                    disabled={stockMatchSaving}
                                    className="font-medium text-red-700 hover:text-red-900 disabled:text-gray-400"
                                  >
                                    {stockMatchSaving ? "Saving..." : "Save"}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={cancelStockMatchEdit}
                                    disabled={stockMatchSaving}
                                    className="font-medium text-gray-600 hover:text-gray-800 disabled:text-gray-400"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => startStockMatchEdit(record)}
                                  disabled={stockMatchesLoading || loading || importedRows.length === 0}
                                  className="font-medium text-blue-700 hover:text-blue-900 disabled:text-gray-400"
                                >
                                  Edit
                                </button>
                              )
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {IMPORTED_COTTON_SUMMARY_FILTER_FIELDS.map((field) => (
                <ColumnMultiValueApplyFilter
                  key={field.name}
                  label={field.label}
                  options={getFilterOptions(field)}
                  selectedValues={columnFilters[field.name] || []}
                  onApply={(values) => setColumnFilters((current) => ({
                    ...current,
                    [field.name]: values,
                  }))}
                />
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => void openStockMatch()}
                className="rounded-lg border border-red-200 bg-white px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-50"
              >
                Stock Match
              </button>
              <label className="flex items-center gap-2 text-sm font-medium text-gray-700">
                <span>Group by</span>
                <select
                  value={summaryGroupBy}
                  onChange={(event) => {
                    const selectedOption = IMPORTED_COTTON_SUMMARY_GROUP_OPTIONS.find(
                      (option) => option.value === event.target.value
                    );
                    if (selectedOption) setSummaryGroupBy(selectedOption.value);
                  }}
                  className="rounded-lg border border-gray-300 bg-white px-3 py-2"
                >
                  {IMPORTED_COTTON_SUMMARY_GROUP_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                </select>
              </label>
            </div>
          </div>
          <h3 className="text-lg font-semibold text-gray-800">
            Stock Summary by {IMPORTED_COTTON_SUMMARY_GROUP_OPTIONS.find((option) => option.value === summaryGroupBy)?.label}
          </h3>
          <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white shadow-sm">
            <table className="min-w-full divide-y divide-gray-200 text-left text-sm">
              <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-500">
                <tr>
                  <th className="whitespace-nowrap px-4 py-3 font-semibold">
                    {IMPORTED_COTTON_SUMMARY_GROUP_OPTIONS.find((option) => option.value === summaryGroupBy)?.label}
                  </th>
                  {["Original Stock", "Current Stock", "Planned Stock", "Balance"].map((column) => (
                    <th key={column} className="whitespace-nowrap px-4 py-3 font-semibold">{column}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {loading ? (
                  <tr><td colSpan={5} className="px-4 py-4 text-center text-gray-500">Loading summary...</td></tr>
                ) : error ? (
                  <tr><td colSpan={5} className="px-4 py-4 text-center text-gray-500">Summary is unavailable.</td></tr>
                ) : summaryRows.length === 0 ? (
                  <tr><td colSpan={5} className="px-4 py-4 text-center text-gray-500">No records to summarize.</td></tr>
                ) : (
                  <>
                    {summaryRows.map(([groupValue, totals]) => (
                      <tr key={groupValue} className="text-gray-700">
                        <td className="whitespace-nowrap px-4 py-3 font-medium">{groupValue}</td>
                        <td className="whitespace-nowrap px-4 py-3">{formatStockAmount(totals.originalStock)}</td>
                        <td className="whitespace-nowrap px-4 py-3">{formatStockAmount(totals.currentStock)}</td>
                        <td className="whitespace-nowrap px-4 py-3">{formatStockAmount(totals.plannedStock)}</td>
                        <td className="whitespace-nowrap px-4 py-3">{formatStockAmount(totals.balance)}</td>
                      </tr>
                    ))}
                    <tr className="bg-gray-50 font-semibold text-gray-800">
                      <td className="whitespace-nowrap px-4 py-3">Grand Total</td>
                      <td className="whitespace-nowrap px-4 py-3">{formatStockAmount(summaryTotal.originalStock)}</td>
                      <td className="whitespace-nowrap px-4 py-3">{formatStockAmount(summaryTotal.currentStock)}</td>
                      <td className="whitespace-nowrap px-4 py-3">{formatStockAmount(summaryTotal.plannedStock)}</td>
                      <td className="whitespace-nowrap px-4 py-3">{formatStockAmount(summaryTotal.balance)}</td>
                    </tr>
                  </>
                )}
              </tbody>
            </table>
          </div>
            </>
          )}
        </section>
      ) : activeTab === "dashboard" ? (
        <div className="space-y-6" role="tabpanel">
          <div className="grid gap-4 sm:grid-cols-3">
            {[
              { label: "Imported lots", value: records.length.toLocaleString() },
              { label: "Original stock", value: totalOriginalStock.toLocaleString() },
              { label: "Current stock", value: totalCurrentStock.toLocaleString() },
            ].map(({ label, value }) => (
              <div key={label} className="rounded-lg border border-gray-200 bg-white p-5 shadow-sm">
                <p className="text-sm text-gray-500">{label}</p>
                <p className="mt-2 text-2xl font-bold text-gray-800">{loading ? "..." : value}</p>
              </div>
            ))}
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <section className="rounded-lg border border-gray-200 bg-white p-5 shadow-sm">
              <h3 className="font-semibold text-gray-800">Current stock by scheme</h3>
              <div className="mt-4 space-y-4">
                {Object.entries(schemeBreakdown).map(([scheme, stock]) => (
                  <div key={scheme}>
                    <div className="mb-1 flex justify-between text-sm">
                      <span className="text-gray-600">{scheme}</span>
                      <span className="font-medium text-gray-800">{stock.toLocaleString()}</span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-gray-100">
                      <div
                        className="h-full rounded-full bg-red-500"
                        style={{ width: `${totalCurrentStock ? (stock / totalCurrentStock) * 100 : 0}%` }}
                      />
                    </div>
                  </div>
                ))}
                {!loading && Object.keys(schemeBreakdown).length === 0 && (
                  <p className="text-sm text-gray-500">No imported cotton records found.</p>
                )}
              </div>
            </section>

            <section className="rounded-lg border border-gray-200 bg-white p-5 shadow-sm">
              <h3 className="font-semibold text-gray-800">Supplier data</h3>
              <div className="mt-4 space-y-3">
                <div className="flex items-center justify-between rounded-md bg-gray-50 px-4 py-3">
                  <span className="text-sm text-gray-600">Data received</span>
                  <span className="font-semibold text-gray-800">{supplierDataReceivedCount}</span>
                </div>
                <div className="flex items-center justify-between rounded-md bg-gray-50 px-4 py-3">
                  <span className="text-sm text-gray-600">Awaiting data</span>
                  <span className="font-semibold text-gray-800">{records.length - supplierDataReceivedCount}</span>
                </div>
              </div>
            </section>
          </div>
        </div>
      ) : (
        <section className="space-y-4" role="tabpanel">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {IMPORTED_COTTON_SUMMARY_FILTER_FIELDS.map((field) => (
                <ColumnMultiValueApplyFilter
                  key={field.name}
                  label={field.label}
                  options={getFilterOptions(field)}
                  selectedValues={columnFilters[field.name] || []}
                  onApply={(values) => setColumnFilters((current) => ({
                    ...current,
                    [field.name]: values,
                  }))}
                />
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-4">
              <div className="relative">
                <button
                  type="button"
                  aria-expanded={showOtherColumnsMenu}
                  onClick={() => setShowOtherColumnsMenu((open) => !open)}
                  className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
                >
                  Other Columns
                  <span aria-hidden="true">▾</span>
                </button>
                {showOtherColumnsMenu && (
                  <div className="absolute right-0 z-30 mt-1 w-64 max-w-[calc(100vw-2rem)] rounded-lg border border-gray-200 bg-white p-3 shadow-xl">
                    <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">Show or hide columns</p>
                    <div className="max-h-64 space-y-1 overflow-y-auto">
                      {IMPORTED_COTTON_FIELDS.filter((field) => OTHER_COLUMN_FIELDS.has(field.name)).map((field) => (
                        <label key={field.name} className="flex cursor-pointer items-center gap-2 rounded px-1 py-1.5 text-sm text-gray-700 hover:bg-gray-50">
                          <input
                            type="checkbox"
                            checked={visibleOtherColumns.includes(field.name)}
                            onChange={(event) => {
                              const shouldShow = event.target.checked;
                              setVisibleOtherColumns((current) => shouldShow
                                ? [...current, field.name]
                                : current.filter((name) => name !== field.name));
                              if (!shouldShow) {
                                setColumnFilters((current) => {
                                  const next = { ...current };
                                  delete next[field.name];
                                  return next;
                                });
                                setNumericFilters((current) => {
                                  const next = { ...current };
                                  delete next[field.name];
                                  return next;
                                });
                                if (sortBy === field.name) setSortBy(null);
                              }
                            }}
                            className="rounded border-gray-300 text-red-600 focus:ring-red-500"
                          />
                          {field.label}
                        </label>
                      ))}
                    </div>
                  </div>
                )}
              </div>
              <label className="flex items-center gap-2 text-sm font-medium text-gray-700">
                <input
                  type="checkbox"
                  checked={showHviData}
                  onChange={(event) => {
                    const shouldShow = event.target.checked;
                    setShowHviData(shouldShow);
                    if (!shouldShow) {
                      setColumnFilters((current) => Object.fromEntries(
                        Object.entries(current).filter(([field]) => !HVI_DATA_FIELDS.has(field))
                      ));
                      setNumericFilters((current) => Object.fromEntries(
                        Object.entries(current).filter(([field]) => !HVI_DATA_FIELDS.has(field))
                      ));
                      if (sortBy && HVI_DATA_FIELDS.has(sortBy)) setSortBy(null);
                    }
                  }}
                  className="rounded border-gray-300 text-red-600 focus:ring-red-500"
                />
                HVI Data
              </label>
              {permissions.canAdd && (
                <button
                  type="button"
                  onClick={openCreateForm}
                  className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700"
                >
                  Add
                </button>
              )}
              <div className="relative">
                <button
                  type="button"
                  aria-label="Download imported cotton table"
                  aria-haspopup="menu"
                  aria-expanded={showDownloadMenu}
                  title="Download table"
                  onClick={() => setShowDownloadMenu((open) => !open)}
                  className="rounded-lg border border-gray-300 bg-white p-2 text-gray-700 hover:bg-gray-50"
                >
                  <svg
                    aria-hidden="true"
                    className="h-5 w-5"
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
                {showDownloadMenu && (
                  <div role="menu" className="absolute right-0 z-30 mt-1 w-44 rounded-lg border border-gray-200 bg-white p-1 shadow-xl">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={downloadExcel}
                      disabled={sortedRecords.length === 0}
                      className="w-full rounded px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:text-gray-400"
                    >
                      Download Excel
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="text-sm font-medium text-red-700 hover:text-red-900"
            >
              Clear filters
            </button>
          )}
          <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white shadow-sm">
            <table className="min-w-full divide-y divide-gray-200 text-left text-sm">
              <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-500">
                <tr>
                  {fieldsAfterOtherToggle.map((field) => {
                    const selectedValues = columnFilters[field.name] || [];
                    const numericFilter = numericFilters[field.name];
                    return (
                      <th
                        key={field.name}
                        aria-sort={sortBy === field.name
                          ? (sortDirection === "asc" ? "ascending" : "descending")
                          : "none"}
                        className="relative whitespace-nowrap px-4 py-3 font-semibold"
                      >
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => sortByColumn(field.name)}
                            className="inline-flex items-center gap-1 text-left hover:text-red-700 focus:outline-none focus:ring-2 focus:ring-red-300"
                          >
                            {field.label}
                            <span aria-hidden="true" className="text-gray-500">
                              {sortBy === field.name ? (sortDirection === "asc" ? "↑" : "↓") : "↕"}
                            </span>
                          </button>
                          {field.type === "date" ? (
                            <ColumnArrivalDateFilter
                              selectedFilter={arrivalDateFilter}
                              monthOptions={arrivalMonthOptions}
                              yearOptions={arrivalYearOptions}
                              onChange={setArrivalDateFilter}
                            />
                          ) : field.type === "number" || field.type === "integer" ? (
                            <ColumnNumericFilter
                              label={field.label}
                              selectedFilter={numericFilter}
                              step={field.type === "integer" ? "1" : "any"}
                              onChange={(filter) => setNumericFilters((current) => ({
                                ...current,
                                [field.name]: filter,
                              }))}
                              onClear={() => setNumericFilters((current) => {
                                const next = { ...current };
                                delete next[field.name];
                                return next;
                              })}
                            />
                          ) : field.name === "variety" || field.name === "status" ? null : (
                            <ColumnValueFilter
                              label={field.label}
                              options={getFilterOptions(field)}
                              selectedValues={selectedValues}
                              onChange={(values) => setColumnFilters((current) => ({
                                ...current,
                                [field.name]: values,
                              }))}
                            />
                          )}
                        </div>
                      </th>
                    );
                  })}
                  <th className="sticky right-0 bg-gray-50 px-4 py-3 font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {loading ? (
                  <tr><td colSpan={fieldsAfterOtherToggle.length + 1} className="px-4 py-8 text-center text-gray-500">Loading imported cotton...</td></tr>
                ) : error ? (
                  <tr><td colSpan={fieldsAfterOtherToggle.length + 1} className="px-4 py-8 text-center text-gray-500">Imported cotton records could not be loaded.</td></tr>
                ) : records.length === 0 ? (
                  <tr><td colSpan={fieldsAfterOtherToggle.length + 1} className="px-4 py-8 text-center text-gray-500">No imported cotton records found.</td></tr>
                ) : filteredRecords.length === 0 ? (
                  <tr><td colSpan={fieldsAfterOtherToggle.length + 1} className="px-4 py-8 text-center text-gray-500">No records match the selected filters.</td></tr>
                ) : sortedRecords.map((record) => (
                  <tr key={record.id} className="text-gray-700">
                    {fieldsAfterOtherToggle.map((field) => (
                      <td key={field.name} className="whitespace-nowrap px-4 py-3">
                        {formatRecordValue(getImportedCottonFieldValue(record, field), field)}
                      </td>
                    ))}
                    <td className="sticky right-0 whitespace-nowrap bg-white px-4 py-3">
                      <div className="flex gap-3">
                        {permissions.canEdit && (
                          <button
                            type="button"
                            onClick={() => openEditForm(record)}
                            className="font-medium text-blue-700 hover:text-blue-900"
                          >
                            Edit
                          </button>
                        )}
                        {permissions.canDelete && (
                          <button
                            type="button"
                            onClick={() => void handleDelete(record)}
                            disabled={deletingId === record.id}
                            className="font-medium text-red-700 hover:text-red-900 disabled:text-gray-400"
                          >
                            {deletingId === record.id ? "Deleting..." : "Delete"}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-left text-sm text-gray-500">
            Showing {filteredRecords.length} of {records.length} imported cotton record(s)
          </p>
        </section>
      )}

      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby="imported-cotton-form-title"
            noValidate
            onSubmit={(event) => void handleSave(event)}
            className="max-h-[90vh] w-full max-w-5xl overflow-y-auto rounded-xl bg-white p-6 shadow-xl"
          >
            <div className="mb-6 flex items-center justify-between gap-4">
              <h3 id="imported-cotton-form-title" className="text-xl font-bold text-red-700">
                {editingId ? "Edit Imported Cotton" : "Add Imported Cotton"}
              </h3>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  disabled={saving}
                  className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {saving ? "Saving..." : "Save"}
                </button>
              </div>
            </div>

            {error && (
              <div role="alert" className="mb-5 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                {error}
              </div>
            )}

            <div className="space-y-6">
              {IMPORTED_COTTON_SECTIONS.map((section) => (
                <fieldset key={section.title} className="space-y-3">
                  <legend className="mb-2 font-semibold text-gray-800">{section.title}</legend>
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {section.fields.map((field) => (
                      field.type === "checkbox" ? (
                        <label key={field.name} className="flex items-center gap-2 self-end pb-2 text-sm text-gray-700">
                          <input
                            type="checkbox"
                            checked={formValues[field.name] === "true"}
                            onChange={(event) => setFormValues((current) => ({
                              ...current,
                              [field.name]: event.target.checked ? "true" : "false",
                            }))}
                            className="rounded border-gray-300 text-red-600 focus:ring-red-500"
                          />
                          {field.label}
                        </label>
                      ) : field.name === "variety" || field.name === "supplier" || field.name === "scheme" ? (
                        <ImportedCottonExistingValueField
                          key={field.name}
                          field={field}
                          value={formValues[field.name]}
                          options={getExistingValues(records, field.name)}
                          onChange={(value) => setFormValues((current) => ({
                            ...current,
                            [field.name]: value,
                          }))}
                        />
                      ) : field.name === "contract_no" || field.name === "invoice_no" ? (
                        <label key={field.name} className="block text-sm text-gray-700">
                          <span className="mb-1 flex items-center justify-between">
                            <span>{field.label}</span>
                            {field.required && <span aria-hidden="true" className="font-semibold text-red-600">*</span>}
                          </span>
                          <input
                            id={`imported-cotton-${field.name}`}
                            type="text"
                            list={`imported-cotton-${field.name}-suggestions`}
                            required={field.required}
                            value={formValues[field.name]}
                            onChange={(event) => setFormValues((current) => ({
                              ...current,
                              [field.name]: event.target.value,
                            }))}
                            className="w-full rounded-lg border border-gray-300 px-3 py-2 outline-none focus:border-red-500 focus:ring-2 focus:ring-red-100"
                          />
                          <datalist id={`imported-cotton-${field.name}-suggestions`}>
                            {getExistingValues(records, field.name).map((option) => (
                              <option key={option} value={option} />
                            ))}
                          </datalist>
                        </label>
                      ) : field.name === "variety_wt" ? (
                        <label key={field.name} className="block text-sm text-gray-700">
                          <span className="mb-1 flex items-center justify-between">
                            <span>{field.label}</span>
                            {field.required && <span aria-hidden="true" className="font-semibold text-red-600">*</span>}
                          </span>
                          <input
                            id="imported-cotton-variety_wt"
                            type="text"
                            list="imported-cotton-variety_wt-suggestions"
                            required={field.required}
                            value={formValues[field.name]}
                            onChange={(event) => setFormValues((current) => ({
                              ...current,
                              [field.name]: event.target.value,
                            }))}
                            className="w-full rounded-lg border border-gray-300 px-3 py-2 outline-none focus:border-red-500 focus:ring-2 focus:ring-red-100"
                          />
                          <datalist id="imported-cotton-variety_wt-suggestions">
                            {varietyWtSuggestions.map((option) => (
                              <option key={option} value={option} />
                            ))}
                          </datalist>
                          {varietyWtSuggestionsLoading && (
                            <span className="mt-1 block text-xs text-gray-500">Loading weight-shortage varieties...</span>
                          )}
                          {varietyWtSuggestionsError && (
                            <span role="alert" className="mt-1 block text-xs text-red-700">
                              {varietyWtSuggestionsError}
                            </span>
                          )}
                        </label>
                      ) : (
                        <label key={field.name} className="block text-sm text-gray-700">
                          <span className="mb-1 flex items-center justify-between">
                            <span>{field.label}</span>
                            {field.required && <span aria-hidden="true" className="font-semibold text-red-600">*</span>}
                          </span>
                          <input
                            type={field.type === "integer" ? "number" : field.type}
                            step={field.type === "number" ? "any" : field.type === "integer" ? "1" : undefined}
                            required={field.required}
                            value={field.name === "balance"
                              ? String(getCalculatedBalance(formValues.original_stock, formValues.planned_stock) ?? "")
                              : field.name === "status"
                                ? getImportedCottonStatus(
                                  formValues.original_stock,
                                  formValues.current_stock,
                                  formValues.planned_stock,
                                )
                                : formValues[field.name]}
                            readOnly={field.readOnly}
                            onChange={(event) => setFormValues((current) => ({
                              ...current,
                              [field.name]: event.target.value,
                            }))}
                            className={`w-full rounded-lg border border-gray-300 px-3 py-2 outline-none focus:border-red-500 focus:ring-2 focus:ring-red-100 ${
                              field.readOnly ? "bg-gray-50 text-gray-500" : ""
                            }`}
                          />
                        </label>
                      )
                    ))}
                  </div>
                </fieldset>
              ))}
            </div>

          </form>
        </div>
      )}
    </div>
  );
}
