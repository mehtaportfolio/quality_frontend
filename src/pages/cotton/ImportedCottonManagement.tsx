import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import * as XLSX from "xlsx";
import { API_BASE_URL } from "../../config";
import { canAccessPage, useRolePermissions, type PageAccessUser } from "../../hooks/useRolePermissions";
import { type HviGradeDistributionRow, type HviGradeRule } from "../../utils/hviGradeDistribution";
import ImportedCottonColumnUpdaterModal from "./ImportedCottonColumnUpdaterModal";
import LotNowCurrentStockUploadModal from "./LotNowCurrentStockUploadModal";
import LotNowCurrentStockTable, { ColumnMultiValueApplyFilter } from "./LotNowCurrentStockTable";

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
const IMPORTED_COTTON_SCHEME_FIELD: ImportedCottonFieldDefinition = {
  name: "scheme",
  label: "Scheme",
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
      { name: "date_of_arrival", label: "Date of Arrival", type: "date" },
      { name: "supplier", label: "Supplier", type: "text", required: true },
      IMPORTED_COTTON_SCHEME_FIELD,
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
const IMPORTED_COTTON_SUMMARY_SUPPLIER_FIELD = {
  name: "supplier",
  label: "Supplier",
  type: "text",
} as const;
const IMPORTED_COTTON_AUTO_POPULATED_FIELDS = new Set([
  "no_of_container",
  "original_stock",
  "current_stock",
  "planned_stock",
  "balance",
]);
const IMPORTED_COTTON_ADD_HIDDEN_SECTIONS = new Set(["Issue Details", "Quality Parameters"]);
const IMPORTED_COTTON_SUMMARY_DIMENSIONS = [
  { value: "variety", label: "Variety", field: IMPORTED_COTTON_VARIETY_FIELD },
  { value: "scheme", label: "Scheme", field: IMPORTED_COTTON_SCHEME_FIELD },
  { value: "supplier", label: "Supplier", field: IMPORTED_COTTON_SUMMARY_SUPPLIER_FIELD },
  { value: "contract_no", label: "Contract No.", field: { name: "contract_no", label: "Contract No.", type: "text" } },
  { value: "invoice_no", label: "Invoice No.", field: { name: "invoice_no", label: "Invoice No.", type: "text" } },
] as const;
type ImportedCottonSummaryDimension = typeof IMPORTED_COTTON_SUMMARY_DIMENSIONS[number]["value"];

interface ImportedCottonSummaryTotals {
  originalStock: number;
  currentStock: number;
  plannedStock: number;
  balance: number;
}

interface ImportedCottonSummaryNode {
  dimension: ImportedCottonSummaryDimension;
  value: string;
  pathKey: string;
  totals: ImportedCottonSummaryTotals;
  children: ImportedCottonSummaryNode[];
}

interface MutableImportedCottonSummaryNode extends Omit<ImportedCottonSummaryNode, "children"> {
  children: Map<string, MutableImportedCottonSummaryNode>;
}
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

interface CottonApiResponse<T> {
  success?: boolean;
  data?: T;
  error?: string;
}

interface SupplierHviResult extends Record<string, unknown> {
  lot_no: string;
  "invoice no": string | null;
}

interface HviGradeDistributionRecord extends HviGradeDistributionRow {
  id?: string;
  created_at?: string;
}

interface LotPlanningDraft {
  plannedStock: string;
  issueToUnit: string;
  product: string;
}

interface SupplierHviLotPlanningUploadRow {
  invoice_no: string;
  lot_no: string;
  planned_stock: number;
  issue_to_unit: string;
  product: string;
}

const SUPPLIER_HVI_LOT_PLANNING_UPLOAD_COLUMNS = [
  "invoice_no",
  "lot_no",
  "planned_stock",
  "issue_to_unit",
  "product",
] as const;

const SUPPLIER_HVI_RESULT_COLUMNS = [
  { key: "lot_no", label: "Lot No." },
  { key: "invoice no", label: "Invoice No." },
  { key: "no of bales", label: "No. of Bales" },
  { key: "planned_stock", label: "Planned Stock" },
  { key: "balance", label: "Balance" },
  { key: "issue_to_unit", label: "Issue to Unit" },
  { key: "product", label: "Product" },
  { key: "fine_mic_below_3.8", label: "Fine MIC Below 3.8" },
  { key: "avg_mic", label: "Avg MIC" },
  { key: "max_mic", label: "Max MIC" },
  { key: "min_mic", label: "Min MIC" },
  { key: "mic_cv", label: "MIC CV" },
  { key: "len", label: "Length" },
  { key: "ui", label: "UI" },
  { key: "str", label: "STR" },
  { key: "rd", label: "Rd" },
  { key: "avg plus_b", label: "Avg +B" },
  { key: "max_b", label: "Max B" },
  { key: "min_b", label: "Min B" },
  { key: "plus_b_cv", label: "+B CV" },
  { key: "sfi", label: "SFI" },
  { key: "elong", label: "Elongation" },
  { key: "trash", label: "Trash" },
] as const;
const SUPPLIER_HVI_PARAMETER_COLUMNS = SUPPLIER_HVI_RESULT_COLUMNS.filter(
  (column) =>
    column.key !== "lot_no" &&
    column.key !== "invoice no" &&
    column.key !== "no of bales" &&
    column.key !== "planned_stock" &&
    column.key !== "balance"
);
const SUPPLIER_HVI_VALUE_COLUMNS = SUPPLIER_HVI_RESULT_COLUMNS.filter(
  (column) => column.key !== "lot_no" && column.key !== "invoice no"
);
const SUPPLIER_HVI_INTEGER_COLUMNS = new Set([
  "no of bales",
  "planned_stock",
  "balance",
  "fine_mic_below_3.8",
]);
const SUPPLIER_HVI_TOTAL_COLUMNS = new Set([
  "no of bales",
  "fine_mic_below_3.8",
  "planned_stock",
  "balance",
]);
const SUPPLIER_HVI_HIDDEN_BY_DEFAULT = new Set([
  "issue_to_unit",
  "product",
  "sfi",
  "elong",
  "trash",
]);

async function requestCottonApi<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, init);
  let result: CottonApiResponse<T>;
  try {
    result = await response.json() as CottonApiResponse<T>;
  } catch {
    throw new Error("The cotton HVI API returned an invalid response.");
  }
  if (!response.ok || !result.success || result.data === undefined) {
    throw new Error(result.error || "Cotton HVI request failed.");
  }
  return result.data;
}

function formatSupplierHviValue(column: string, value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (SUPPLIER_HVI_INTEGER_COLUMNS.has(column)) {
    const numericValue = getSupplierHviNumber(value);
    return numericValue === null ? String(value) : String(Math.round(numericValue));
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return value.toFixed(2);
  }
  return String(value);
}

function formatSupplierHviExportValue(column: string, value: unknown): unknown {
  if (value === null || value === undefined || value === "") return "";
  if (SUPPLIER_HVI_INTEGER_COLUMNS.has(column)) {
    const numericValue = getSupplierHviNumber(value);
    return numericValue === null ? value : Math.round(numericValue);
  }
  return typeof value === "number" && Number.isFinite(value)
    ? Number(value.toFixed(2))
    : value;
}

function getSupplierHviBalance(row: SupplierHviResult): number | null {
  const bales = getSupplierHviNumber(row["no of bales"]);
  if (bales === null) return null;
  const plannedStockValue = row.planned_stock;
  const plannedStock = plannedStockValue === null || plannedStockValue === undefined || plannedStockValue === ""
    ? 0
    : getSupplierHviNumber(plannedStockValue);
  return plannedStock === null ? null : bales - plannedStock;
}

function getSupplierHviNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string" || value.trim() === "") return null;
  const numericValue = Number(value);
  return Number.isFinite(numericValue) ? numericValue : null;
}

function getSupplierHviValue(row: SupplierHviResult, column: string): unknown {
  return column === "balance" ? getSupplierHviBalance(row) : row[column];
}

function getLotPlanningPlannedStock(row: SupplierHviResult, draft?: LotPlanningDraft): number | null {
  if (draft) {
    return draft.plannedStock.trim() === "" ? 0 : getSupplierHviNumber(draft.plannedStock);
  }
  return row.planned_stock === null || row.planned_stock === undefined || row.planned_stock === ""
    ? 0
    : getSupplierHviNumber(row.planned_stock);
}

function getLotPlanningBalance(row: SupplierHviResult, draft?: LotPlanningDraft): number | null {
  const bales = getSupplierHviNumber(row["no of bales"]);
  const plannedStock = getLotPlanningPlannedStock(row, draft);
  return bales === null || plannedStock === null ? null : bales - plannedStock;
}

function normalizeHviGradeParameter(value: string | null): string {
  const normalized = String(value ?? "").trim().toUpperCase().replace(/[^A-Z0-9+]/g, "");
  return normalized === "PLUSB" ? "+B" : normalized;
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
    return [field.name, field.type === "date" ? formatDateForInput(textValue) : textValue];
  })) as ImportedCottonFormValues;
}

function formatDateForInput(value: string): string {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.slice(0, 10));
  return dateMatch ? `${dateMatch[3]}-${dateMatch[2]}-${dateMatch[1]}` : value;
}

function parseArrivalDate(value: string): string | null {
  if (!value.trim()) return "";

  const dateMatch = /^(\d{2})-(\d{2})-(\d{4})$/.exec(value.trim());
  if (!dateMatch) return null;

  const [, dayText, monthText, yearText] = dateMatch;
  const day = Number(dayText);
  const month = Number(monthText);
  const year = Number(yearText);
  const date = new Date(0);
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCFullYear(year, month - 1, day);
  if (
    year < 1
    || date.getUTCFullYear() !== year
    || date.getUTCMonth() !== month - 1
    || date.getUTCDate() !== day
  ) {
    return null;
  }

  return `${yearText}-${monthText}-${dayText}`;
}

function formatRecordValue(value: unknown, field: ImportedCottonFieldDefinition): string {
  if (value === null || value === undefined || value === "") return "—";
  if (field.type === "checkbox") return value === true ? "Yes" : "No";
  if (field.type === "date") {
    return formatDateForInput(String(value));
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
  if (field.name === "balance") {
    return record.status === "upcoming"
      ? null
      : getCalculatedBalance(record.original_stock, record.planned_stock);
  }
  return record[field.name];
}

function getStockAmount(value: unknown): number {
  if (value === null || value === undefined || value === "") return 0;
  const amount = Number(value);
  return Number.isFinite(amount) ? amount : 0;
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

function normalizeSummaryFilterValues(values: string[], options: ImportedCottonFilterOption[]): string[] {
  return options.length > 0 && options.every((option) => values.includes(option.value)) ? [] : values;
}

function getSummaryFilterSelection(values: string[], options: ImportedCottonFilterOption[]): string[] {
  return values.length === 0 ? options.map((option) => option.value) : values;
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
  onOpenCottonDistribution,
}: {
  user: PageAccessUser;
  onBack: () => void;
  onOpenCottonDistribution: () => void;
}) {
  const permissions = useRolePermissions(user.role);
  const [records, setRecords] = useState<ImportedCottonRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [activeTab, setActiveTab] = useState<"dashboard" | "summary" | "details" | "lot-stock" | "hvi-results">("dashboard");
  const [activeTabRefreshReady, setActiveTabRefreshReady] = useState(true);
  const previousActiveTab = useRef(activeTab);
  const [summaryVarietyFilters, setSummaryVarietyFilters] = useState<string[]>([]);
  const [summarySchemeFilters, setSummarySchemeFilters] = useState<string[]>([]);
  const [summarySupplierFilters, setSummarySupplierFilters] = useState<string[]>([]);
  const [summaryContractFilters, setSummaryContractFilters] = useState<string[]>([]);
  const [expandedSummaryNodes, setExpandedSummaryNodes] = useState<Set<string>>(() => new Set());
  const [dashboardVarietyFilters, setDashboardVarietyFilters] = useState<string[]>([]);
  const [dashboardSchemeFilters, setDashboardSchemeFilters] = useState<string[]>([]);
  const [showAwaitingSupplierInvoices, setShowAwaitingSupplierInvoices] = useState(false);
  const [showStockMatch, setShowStockMatch] = useState(false);
  const [refreshingImportedCurrentStock, setRefreshingImportedCurrentStock] = useState(false);
  const [stockMatches, setStockMatches] = useState<ImportedCottonStockMismatch[]>([]);
  const [stockMatchesLoading, setStockMatchesLoading] = useState(false);
  const [stockMatchesError, setStockMatchesError] = useState("");
  const [editingStockMatchInvoiceNo, setEditingStockMatchInvoiceNo] = useState<string | null>(null);
  const [editingStockMatchRecordId, setEditingStockMatchRecordId] = useState("");
  const [stockMatchOriginalStock, setStockMatchOriginalStock] = useState("");
  const [stockMatchSaving, setStockMatchSaving] = useState(false);
  const [stockMatchSaveError, setStockMatchSaveError] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [showLotNowStockModal, setShowLotNowStockModal] = useState(false);
  const [showColumnUpdaterModal, setShowColumnUpdaterModal] = useState(false);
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
  const [showAddMenu, setShowAddMenu] = useState(false);
  const [showDownloadMenu, setShowDownloadMenu] = useState(false);
  const [exportError, setExportError] = useState("");
  const [hviVarietyFilter, setHviVarietyFilter] = useState("");
  const [hviContractFilters, setHviContractFilters] = useState<string[]>([]);
  const [supplierHviInvoiceFilter, setSupplierHviInvoiceFilter] = useState("");
  const [supplierHviBalanceFilter, setSupplierHviBalanceFilter] = useState<"all" | "balance">("all");
  const [hviDistributionInvoiceFilter, setHviDistributionInvoiceFilter] = useState("");
  const [selectedHviParameters, setSelectedHviParameters] = useState<string[]>(
    () => SUPPLIER_HVI_PARAMETER_COLUMNS
      .filter((column) => !SUPPLIER_HVI_HIDDEN_BY_DEFAULT.has(column.key))
      .map((column) => column.key)
  );
  const [supplierHviExportError, setSupplierHviExportError] = useState("");
  const [supplierHviResults, setSupplierHviResults] = useState<SupplierHviResult[]>([]);
  const [supplierHviLoading, setSupplierHviLoading] = useState(false);
  const [supplierHviError, setSupplierHviError] = useState("");
  const [showLotPlanningModal, setShowLotPlanningModal] = useState(false);
  const [showLotPlanningUpload, setShowLotPlanningUpload] = useState(false);
  const [lotPlanningUploadSaving, setLotPlanningUploadSaving] = useState(false);
  const [lotPlanningUploadError, setLotPlanningUploadError] = useState("");
  const [lotPlanningUploadMessage, setLotPlanningUploadMessage] = useState("");
  const [lotPlanningVarietyFilter, setLotPlanningVarietyFilter] = useState("");
  const [lotPlanningContractFilters, setLotPlanningContractFilters] = useState<string[]>([]);
  const [lotPlanningSchemeFilters, setLotPlanningSchemeFilters] = useState<string[]>([]);
  const [lotPlanningBalanceFilter, setLotPlanningBalanceFilter] = useState<"all" | "zero" | "remaining">("all");
  const [lotPlanningInvoice, setLotPlanningInvoice] = useState("");
  const [lotPlanningResults, setLotPlanningResults] = useState<SupplierHviResult[]>([]);
  const [lotPlanningLoading, setLotPlanningLoading] = useState(false);
  const [lotPlanningError, setLotPlanningError] = useState("");
  const [lotPlanningMessage, setLotPlanningMessage] = useState("");
  const [isLotPlanningEditing, setIsLotPlanningEditing] = useState(false);
  const [lotPlanningDraft, setLotPlanningDraft] = useState<Record<string, LotPlanningDraft>>({});
  const [lotPlanningCopySource, setLotPlanningCopySource] = useState("");
  const [selectedLotPlanningLots, setSelectedLotPlanningLots] = useState<string[]>([]);
  const [lotPlanningSaving, setLotPlanningSaving] = useState(false);
  const [hviDistributionRows, setHviDistributionRows] = useState<HviGradeDistributionRecord[]>([]);
  const [hviDistributionLoading, setHviDistributionLoading] = useState(false);
  const [hviDistributionError, setHviDistributionError] = useState("");
  const [hviGradeMaster, setHviGradeMaster] = useState<HviGradeRule[]>([]);
  const [hviGradeMasterLoading, setHviGradeMasterLoading] = useState(false);
  const [hviGradeMasterError, setHviGradeMasterError] = useState("");
  const detailsHeaderCellRefs = useRef<Array<HTMLTableCellElement | null>>([]);
  const [detailsColumnWidths, setDetailsColumnWidths] = useState<number[]>([]);
  const lotPlanningUploadInputRef = useRef<HTMLInputElement>(null);

  const hviVarietyOptions = useMemo(() => [...new Set(
    records.map((record) => String(record.variety ?? "").trim()).filter(Boolean)
  )].sort((left, right) => left.localeCompare(right, undefined, { numeric: true, sensitivity: "base" })), [records]);
  const hviContractOptions = useMemo(() => [...new Set(
    records
      .filter((record) => !hviVarietyFilter || String(record.variety ?? "").trim() === hviVarietyFilter)
      .map((record) => String(record.contract_no ?? "").trim())
      .filter(Boolean)
  )].sort((left, right) => left.localeCompare(right, undefined, { numeric: true, sensitivity: "base" })), [records, hviVarietyFilter]);
  const hviContractFilterOptions = hviContractOptions.map((value) => ({ value, label: value }));
  const supplierHviInvoiceOptions = useMemo(() => [...new Set(
    records
      .filter((record) =>
        (!hviVarietyFilter || String(record.variety ?? "").trim() === hviVarietyFilter) &&
        (hviContractFilters.length === 0 || hviContractFilters.includes(String(record.contract_no ?? "").trim()))
      )
      .map((record) => String(record.invoice_no ?? "").trim())
      .filter(Boolean)
  )].sort((left, right) => left.localeCompare(right, undefined, { numeric: true, sensitivity: "base" })), [
    records,
    hviVarietyFilter,
    hviContractFilters,
  ]);
  const lotPlanningVarietyOptions = useMemo(
    () => getExistingValues(records, "variety"),
    [records]
  );
  const lotPlanningContractOptions = useMemo(() => getExistingValues(
    records.filter((record) =>
      !lotPlanningVarietyFilter || String(record.variety ?? "").trim() === lotPlanningVarietyFilter
    ),
    "contract_no"
  ), [records, lotPlanningVarietyFilter]);
  const lotPlanningSchemeOptions = useMemo(() => getExistingValues(
    records.filter((record) =>
      (!lotPlanningVarietyFilter || String(record.variety ?? "").trim() === lotPlanningVarietyFilter) &&
      (lotPlanningContractFilters.length === 0 ||
        lotPlanningContractFilters.includes(String(record.contract_no ?? "").trim()))
    ),
    "scheme"
  ), [records, lotPlanningVarietyFilter, lotPlanningContractFilters]);
  const lotPlanningInvoiceOptions = useMemo(() => getExistingValues(
    records.filter((record) =>
      (!lotPlanningVarietyFilter || String(record.variety ?? "").trim() === lotPlanningVarietyFilter) &&
      (lotPlanningContractFilters.length === 0 ||
        lotPlanningContractFilters.includes(String(record.contract_no ?? "").trim())) &&
      (lotPlanningSchemeFilters.length === 0 ||
        lotPlanningSchemeFilters.includes(String(record.scheme ?? "").trim()))
    ),
    "invoice_no"
  ), [records, lotPlanningVarietyFilter, lotPlanningContractFilters, lotPlanningSchemeFilters]);
  const filteredLotPlanningResults = useMemo(() => lotPlanningResults.filter((row) => {
    const balance = getLotPlanningBalance(row);
    if (lotPlanningBalanceFilter === "zero") return balance === 0;
    if (lotPlanningBalanceFilter === "remaining") return balance !== null && balance > 0;
    return true;
  }), [lotPlanningBalanceFilter, lotPlanningResults]);
  const lotPlanningOverall = useMemo(() => {
    let noOfBalesTotal = 0;
    let plannedStockTotal = 0;
    let hasValidBaleCounts = true;
    let hasValidPlannedStock = true;

    for (const row of filteredLotPlanningResults) {
      const noOfBales = getSupplierHviNumber(row["no of bales"]);
      const plannedStock = getLotPlanningPlannedStock(row, lotPlanningDraft[row.lot_no]);
      if (noOfBales === null) hasValidBaleCounts = false;
      else noOfBalesTotal += noOfBales;
      if (plannedStock === null) hasValidPlannedStock = false;
      else plannedStockTotal += plannedStock;
    }

    return {
      noOfBales: hasValidBaleCounts ? noOfBalesTotal : null,
      plannedStock: hasValidPlannedStock ? plannedStockTotal : null,
      balance: hasValidBaleCounts && hasValidPlannedStock
        ? noOfBalesTotal - plannedStockTotal
        : null,
    };
  }, [filteredLotPlanningResults, lotPlanningDraft]);
  const visibleSupplierHviColumns = SUPPLIER_HVI_RESULT_COLUMNS.filter((column) =>
    column.key === "lot_no" ||
    column.key === "invoice no" ||
    column.key === "no of bales" ||
    column.key === "planned_stock" ||
    column.key === "balance" ||
    selectedHviParameters.includes(column.key)
  );
  const filteredSupplierHviResults = useMemo(() => supplierHviBalanceFilter === "balance"
    ? supplierHviResults.filter((row) => (getSupplierHviBalance(row) ?? 0) > 0)
    : supplierHviResults, [supplierHviBalanceFilter, supplierHviResults]);
  const supplierHviOverall = useMemo(() => Object.fromEntries(
    SUPPLIER_HVI_VALUE_COLUMNS.map(({ key }) => {
      const values = filteredSupplierHviResults.map((row) => ({
        value: getSupplierHviValue(row, key),
        weight: row["no of bales"],
      })).filter((entry): entry is { value: number; weight: unknown } =>
        typeof entry.value === "number" && Number.isFinite(entry.value)
      );

      if (values.length === 0) return [key, null];
      if (SUPPLIER_HVI_TOTAL_COLUMNS.has(key)) {
        return [key, values.reduce((total, entry) => total + entry.value, 0)];
      }

      const weightedValues = values.filter(
        (entry): entry is { value: number; weight: number } =>
          typeof entry.weight === "number" && Number.isFinite(entry.weight) && entry.weight > 0
      );
      if (weightedValues.length === 0) {
        return [key, values.reduce((total, entry) => total + entry.value, 0) / values.length];
      }
      const totalBales = weightedValues.reduce((total, entry) => total + entry.weight, 0);
      const weightedTotal = weightedValues.reduce(
        (total, entry) => total + entry.value * entry.weight,
        0
      );
      return [key, weightedTotal / totalBales];
    })
  ), [filteredSupplierHviResults]);
  const hviGradeLimitByParameter = useMemo(() => hviGradeMaster.reduce((limits, grade) => {
    const gradeName = grade.grade?.trim();
    if (gradeName) {
      limits.set(
        JSON.stringify([normalizeHviGradeParameter(grade.parameter), gradeName]),
        grade.limit?.trim() || "—"
      );
    }
    return limits;
  }, new Map<string, string>()), [hviGradeMaster]);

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

  const refreshImportedCurrentStock = async () => {
    setRefreshingImportedCurrentStock(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch(`${API_BASE_URL}/api/lot-now-current-stock/sync-imported-current-stock`, {
        method: "POST",
      });
      let result: { success?: boolean; updated?: number; error?: string } | null;
      try {
        result = await response.json() as { success?: boolean; updated?: number; error?: string };
      } catch {
        throw new Error("The Lot Now Stock API returned an invalid response.");
      }
      if (
        !result ||
        !response.ok ||
        !result.success ||
        typeof result.updated !== "number" ||
        !Number.isFinite(result.updated)
      ) {
        throw new Error(result?.error || "Failed to refresh Current Stock in Imported Cotton Details.");
      }

      const updatedRecords = await requestImportedCotton<ImportedCottonRecord[]>("");
      setRecords(updatedRecords);
      setMessage(`Current Stock refreshed for ${result.updated} imported-cotton row(s).`);
    } catch (refreshError) {
      console.error("Imported cotton Current Stock refresh failed:", refreshError);
      setError(
        refreshError instanceof Error
          ? refreshError.message
          : "Failed to refresh Current Stock in Imported Cotton Details."
      );
    } finally {
      setRefreshingImportedCurrentStock(false);
    }
  };

  const loadSupplierHviResults = useCallback(async (invoiceNo: string, signal?: AbortSignal) => {
    setSupplierHviLoading(true);
    setSupplierHviError("");
    try {
      const data = await requestCottonApi<SupplierHviResult[]>(
        `/api/cotton/supplier-hvi-results?invoice_no=${encodeURIComponent(invoiceNo)}`,
        { signal },
      );
      if (!signal?.aborted) setSupplierHviResults(data);
    } catch (loadError) {
      if (!signal?.aborted) {
        console.error("Supplier HVI results fetch failed:", loadError);
        setSupplierHviError(loadError instanceof Error ? loadError.message : "Failed to load supplier HVI results.");
      }
    } finally {
      if (!signal?.aborted) setSupplierHviLoading(false);
    }
  }, []);

  const loadHviGradeDistribution = useCallback(async (invoiceNo: string, signal?: AbortSignal) => {
    setHviDistributionLoading(true);
    setHviDistributionError("");
    try {
      const data = await requestCottonApi<HviGradeDistributionRecord[]>(
        `/api/cotton/hvi-grade-distribution?invoice_no=${encodeURIComponent(invoiceNo)}`,
        { signal },
      );
      if (!signal?.aborted) setHviDistributionRows(data);
    } catch (loadError) {
      if (!signal?.aborted) {
        console.error("HVI grade distribution fetch failed:", loadError);
        setHviDistributionError(loadError instanceof Error ? loadError.message : "Failed to load HVI grade distribution.");
      }
    } finally {
      if (!signal?.aborted) setHviDistributionLoading(false);
    }
  }, []);

  const loadHviGradeMaster = useCallback(async (signal?: AbortSignal) => {
    setHviGradeMasterLoading(true);
    setHviGradeMasterError("");
    try {
      const grades = await requestCottonApi<HviGradeRule[]>("/api/cotton/grades", { signal });
      if (!signal?.aborted) setHviGradeMaster(grades);
    } catch (loadError) {
      if (!signal?.aborted) {
        console.error("HVI grade limit fetch failed:", loadError);
        setHviGradeMasterError(loadError instanceof Error ? loadError.message : "Failed to load HVI grade limits.");
      }
    } finally {
      if (!signal?.aborted) setHviGradeMasterLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadRecords(controller.signal);
    return () => controller.abort();
  }, [loadRecords]);

  useEffect(() => {
    if (previousActiveTab.current === activeTab) return;
    previousActiveTab.current = activeTab;
    setActiveTabRefreshReady(false);
    const controller = new AbortController();
    const timeout = window.setTimeout(async () => {
      await loadRecords(controller.signal);
      if (!controller.signal.aborted) setActiveTabRefreshReady(true);
    }, 5000);
    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [activeTab, loadRecords]);

  useEffect(() => {
    const invoiceNo = supplierHviInvoiceFilter.trim();
    if (
      activeTab !== "hvi-results" ||
      !activeTabRefreshReady ||
      !supplierHviInvoiceOptions.includes(invoiceNo)
    ) {
      setSupplierHviResults([]);
      setSupplierHviLoading(false);
      setSupplierHviError("");
      return;
    }
    const controller = new AbortController();
    void loadSupplierHviResults(invoiceNo, controller.signal);
    return () => controller.abort();
  }, [activeTab, activeTabRefreshReady, supplierHviInvoiceFilter, supplierHviInvoiceOptions, loadSupplierHviResults]);

  useEffect(() => {
    const invoiceNo = hviDistributionInvoiceFilter.trim();
    if (
      activeTab !== "hvi-results" ||
      !activeTabRefreshReady ||
      !supplierHviInvoiceOptions.includes(invoiceNo)
    ) {
      setHviDistributionRows([]);
      setHviDistributionLoading(false);
      setHviDistributionError("");
      return;
    }
    const controller = new AbortController();
    void loadHviGradeDistribution(invoiceNo, controller.signal);
    return () => controller.abort();
  }, [activeTab, activeTabRefreshReady, hviDistributionInvoiceFilter, supplierHviInvoiceOptions, loadHviGradeDistribution]);

  useEffect(() => {
    if (activeTab !== "hvi-results" || !activeTabRefreshReady) return;
    const controller = new AbortController();
    void loadHviGradeMaster(controller.signal);
    return () => controller.abort();
  }, [activeTab, activeTabRefreshReady, loadHviGradeMaster]);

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

  const getFilterOptions = (
    field: ImportedCottonFieldDefinition,
    sourceRecords: ImportedCottonRecord[] = records,
  ): ImportedCottonFilterOption[] => [...new Set(
    sourceRecords.map((record) => getImportedCottonFilterValue(record, field))
  )].sort((left, right) => {
    if (left === EMPTY_FILTER_VALUE) return 1;
    if (right === EMPTY_FILTER_VALUE) return -1;
    return left.localeCompare(right, undefined, { numeric: true, sensitivity: "base" });
  }).map((value) => ({
    value,
    label: getImportedCottonFilterLabel(value, field),
  }));
  const dashboardFilteredRecords = records.filter((record) =>
    (dashboardVarietyFilters.length === 0 ||
      dashboardVarietyFilters.includes(getImportedCottonFilterValue(record, IMPORTED_COTTON_VARIETY_FIELD))) &&
    (dashboardSchemeFilters.length === 0 ||
      dashboardSchemeFilters.includes(getImportedCottonFilterValue(record, IMPORTED_COTTON_SCHEME_FIELD)))
  );
  const dashboardOriginalStock = dashboardFilteredRecords.reduce(
    (total, record) => total + (Number(record.original_stock) || 0),
    0
  );
  const dashboardCurrentStock = dashboardFilteredRecords.reduce(
    (total, record) => total + (Number(record.current_stock) || 0),
    0
  );
  const dashboardPlannedStock = dashboardFilteredRecords.reduce(
    (total, record) => total + (Number(record.planned_stock) || 0),
    0
  );
  const dashboardBalance = dashboardFilteredRecords.reduce((total, record) =>
    total + (record.status === "upcoming"
      ? 0
      : getCalculatedBalance(record.original_stock, record.planned_stock) ?? 0),
  0);
  const schemeBreakdown = dashboardFilteredRecords.reduce<Record<string, number>>((totals, record) => {
    const scheme = typeof record.scheme === "string" && record.scheme.trim() ? record.scheme : "Unspecified";
    totals[scheme] = (totals[scheme] || 0) + (Number(record.current_stock) || 0);
    return totals;
  }, {});
  const dashboardReceivedInvoices = new Set(
    dashboardFilteredRecords
      .filter((record) => record.supplier_data_received === true)
      .map((record) => String(record.invoice_no ?? "").trim())
      .filter(Boolean)
  );
  const awaitingInvoiceMetadata = new Map<string, { variety: string; contractNo: string }>();
  for (const record of dashboardFilteredRecords) {
    const invoiceNo = String(record.invoice_no ?? "").trim();
    if (invoiceNo && !dashboardReceivedInvoices.has(invoiceNo) && !awaitingInvoiceMetadata.has(invoiceNo)) {
      awaitingInvoiceMetadata.set(invoiceNo, {
        variety: String(record.variety ?? "").trim(),
        contractNo: String(record.contract_no ?? "").trim(),
      });
    }
  }
  const awaitingSupplierInvoices = [...awaitingInvoiceMetadata.entries()]
    .sort(([left], [right]) => left.localeCompare(right, undefined, { numeric: true, sensitivity: "base" }))
    .map(([invoiceNo, details]) => ({ invoiceNo, ...details }));
  const supplierDataReceivedCount = dashboardReceivedInvoices.size;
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
  const [
    summaryVarietyDimension,
    summarySchemeDimension,
    summarySupplierDimension,
    summaryContractDimension,
  ] = IMPORTED_COTTON_SUMMARY_DIMENSIONS;
  const summaryVarietyOptions = getFilterOptions(summaryVarietyDimension.field);
  const summaryVarietySelection = summaryVarietyFilters.length === 0
    ? null
    : new Set(summaryVarietyFilters);
  const recordsForSummaryVariety = records.filter((record) =>
    !summaryVarietySelection ||
    summaryVarietySelection.has(getImportedCottonFilterValue(record, summaryVarietyDimension.field))
  );
  const summarySchemeOptions = getFilterOptions(summarySchemeDimension.field, recordsForSummaryVariety);
  const summarySchemeSelection = summarySchemeFilters.length === 0
    ? null
    : new Set(summarySchemeFilters);
  const recordsForSummaryScheme = recordsForSummaryVariety.filter((record) =>
    !summarySchemeSelection ||
    summarySchemeSelection.has(getImportedCottonFilterValue(record, summarySchemeDimension.field))
  );
  const summarySupplierOptions = getFilterOptions(summarySupplierDimension.field, recordsForSummaryScheme);
  const summarySupplierSelection = summarySupplierFilters.length === 0
    ? null
    : new Set(summarySupplierFilters);
  const recordsForSummarySupplier = recordsForSummaryScheme.filter((record) =>
    !summarySupplierSelection ||
    summarySupplierSelection.has(getImportedCottonFilterValue(record, summarySupplierDimension.field))
  );
  const summaryContractOptions = getFilterOptions(summaryContractDimension.field, recordsForSummarySupplier);
  const summaryContractSelection = summaryContractFilters.length === 0
    ? null
    : new Set(summaryContractFilters);
  const summaryFilteredRecords = recordsForSummarySupplier.filter((record) =>
    !summaryContractSelection ||
    summaryContractSelection.has(getImportedCottonFilterValue(record, summaryContractDimension.field))
  );
  const summaryRootGroups = summaryFilteredRecords.reduce((groups, record) => {
    let childGroups = groups;
    const path: Array<[ImportedCottonSummaryDimension, string]> = [];
    for (const dimension of IMPORTED_COTTON_SUMMARY_DIMENSIONS) {
      const groupKey = getImportedCottonFilterValue(record, dimension.field);
      path.push([dimension.value, groupKey]);
      let node = childGroups.get(groupKey);
      if (!node) {
        node = {
          dimension: dimension.value,
          value: getImportedCottonFilterLabel(groupKey, dimension.field),
          pathKey: JSON.stringify(path),
          totals: { originalStock: 0, currentStock: 0, plannedStock: 0, balance: 0 },
          children: new Map(),
        };
        childGroups.set(groupKey, node);
      }

      const originalStock = getStockAmount(record.original_stock);
      const plannedStock = getStockAmount(record.planned_stock);
      node.totals.originalStock += originalStock;
      node.totals.currentStock += getStockAmount(record.current_stock);
      node.totals.plannedStock += plannedStock;
      if (record.status !== "upcoming") {
        node.totals.balance += getCalculatedBalance(record.original_stock, record.planned_stock) ?? 0;
      }
      childGroups = node.children;
    }
    return groups;
  }, new Map<string, MutableImportedCottonSummaryNode>());
  const finalizeSummaryNodes = (
    groups: Map<string, MutableImportedCottonSummaryNode>,
  ): ImportedCottonSummaryNode[] => [...groups.values()]
    .sort((left, right) =>
      left.value.localeCompare(right.value, undefined, { numeric: true, sensitivity: "base" })
    )
    .map((node) => ({
      ...node,
      children: finalizeSummaryNodes(node.children),
    }));
  const summaryRows = finalizeSummaryNodes(summaryRootGroups);
  const collectExpandableSummaryNodes = (nodes: ImportedCottonSummaryNode[]): string[] =>
    nodes.flatMap((node) => node.children.length > 0
      ? [node.pathKey, ...collectExpandableSummaryNodes(node.children)]
      : []);
  const expandableSummaryNodeKeys = collectExpandableSummaryNodes(summaryRows);
  const areAllSummaryNodesExpanded = expandableSummaryNodeKeys.length > 0 &&
    expandableSummaryNodeKeys.every((key) => expandedSummaryNodes.has(key));
  const visibleSummaryRows: ImportedCottonSummaryNode[] = [];
  const appendVisibleSummaryRows = (nodes: ImportedCottonSummaryNode[]) => {
    nodes.forEach((node) => {
      visibleSummaryRows.push(node);
      if (expandedSummaryNodes.has(node.pathKey)) {
        appendVisibleSummaryRows(node.children);
      }
    });
  };
  appendVisibleSummaryRows(summaryRows);
  const visibleSummaryDimensionCount = visibleSummaryRows.reduce(
    (depth, node) => Math.max(
      depth,
      IMPORTED_COTTON_SUMMARY_DIMENSIONS.findIndex((dimension) => dimension.value === node.dimension) + 1
    ),
    1
  );
  const summaryTotal = summaryRows.reduce((total, { totals }) => ({
    originalStock: total.originalStock + totals.originalStock,
    currentStock: total.currentStock + totals.currentStock,
    plannedStock: total.plannedStock + totals.plannedStock,
    balance: total.balance + totals.balance,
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

  const selectedHviDistributionRows = hviDistributionRows.filter(
    (row) => row.invoice_no === hviDistributionInvoiceFilter.trim()
  );
  const hviMicGrades = [...new Set(selectedHviDistributionRows.map((row) => row.mic_grade))]
    .sort((left, right) => left.localeCompare(right, undefined, { numeric: true, sensitivity: "base" }));
  const hviPlusBGrades = [...new Set(selectedHviDistributionRows.map((row) => row.plus_b_grade))]
    .sort((left, right) => left.localeCompare(right, undefined, { numeric: true, sensitivity: "base" }));
  const hviDistributionCounts = new Map(
    selectedHviDistributionRows.map((row) => [
      JSON.stringify([row.mic_grade, row.plus_b_grade]),
      row.no_of_bales,
    ])
  );
  const hviDistributionRowTotals = new Map(hviMicGrades.map((micGrade) => [
    micGrade,
    hviPlusBGrades.reduce((total, plusBGrade) =>
      total + (hviDistributionCounts.get(JSON.stringify([micGrade, plusBGrade])) || 0), 0
    ),
  ]));
  const hviDistributionColumnTotals = new Map(hviPlusBGrades.map((plusBGrade) => [
    plusBGrade,
    hviMicGrades.reduce((total, micGrade) =>
      total + (hviDistributionCounts.get(JSON.stringify([micGrade, plusBGrade])) || 0), 0
    ),
  ]));
  const hviDistributionGrandTotal = [...hviDistributionRowTotals.values()]
    .reduce((total, rowTotal) => total + rowTotal, 0);

  const hasActiveFilters = Object.values(columnFilters).some((values) => values.length > 0) ||
    Object.keys(numericFilters).length > 0 ||
    arrivalDateFilter !== null;
  const displayedFields = useMemo(() => showHviData
    ? IMPORTED_COTTON_FIELDS
    : IMPORTED_COTTON_FIELDS.filter((field) => !HVI_DATA_FIELDS.has(field.name)), [showHviData]);
  const fieldsAfterOtherToggle = useMemo(() => displayedFields.filter((field) =>
    !OTHER_COLUMN_FIELDS.has(field.name) || visibleOtherColumns.includes(field.name)
  ), [displayedFields, visibleOtherColumns]);
  useLayoutEffect(() => {
    if (activeTab !== "details") return;

    const updateWidths = () => {
      const cells = detailsHeaderCellRefs.current.slice(0, fieldsAfterOtherToggle.length + 1);
      if (cells.length !== fieldsAfterOtherToggle.length + 1 || cells.some((cell) => !cell)) return;
      const widths = cells.map((cell) => cell?.getBoundingClientRect().width || 0);
      if (widths.some((width) => width <= 0)) return;
      setDetailsColumnWidths((current) =>
        current.length === widths.length &&
        current.every((width, index) => Math.abs(width - widths[index]) < 0.5)
          ? current
          : widths
      );
    };

    updateWidths();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(updateWidths);
    detailsHeaderCellRefs.current.forEach((cell) => {
      if (cell) observer?.observe(cell);
    });
    window.addEventListener("resize", updateWidths);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", updateWidths);
    };
  }, [activeTab, fieldsAfterOtherToggle]);
  const detailsNumericAggregates = new Map<string, string>();
  for (const field of fieldsAfterOtherToggle) {
    if (field.type !== "number" && field.type !== "integer") continue;

    const values = filteredRecords.reduce<number[]>((numbers, record) => {
      const rawValue = getImportedCottonFieldValue(record, field);
      if (rawValue === null || rawValue === undefined || rawValue === "") return numbers;
      const numericValue = Number(rawValue);
      if (Number.isFinite(numericValue)) numbers.push(numericValue);
      return numbers;
    }, []);
    if (HVI_DATA_FIELDS.has(field.name)) {
      detailsNumericAggregates.set(
        field.name,
        values.length > 0
          ? formatStockAmount(values.reduce((total, value) => total + value, 0) / values.length)
          : "—"
      );
    } else {
      detailsNumericAggregates.set(
        field.name,
        formatStockAmount(values.reduce((total, value) => total + value, 0))
      );
    }
  }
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
  const downloadSummaryExcel = () => {
    try {
      const summaryDimensions = IMPORTED_COTTON_SUMMARY_DIMENSIONS.slice(0, visibleSummaryDimensionCount);
      const exportData = [
        ...visibleSummaryRows.map((node) => Object.fromEntries([
          ...summaryDimensions.map(({ value, label }) => [
            label,
            node.dimension === value ? node.value : "",
          ]),
          ["Original Stock", node.totals.originalStock],
          ["Current Stock", node.totals.currentStock],
          ["Planned Stock", node.totals.plannedStock],
          ["Balance", node.totals.balance],
        ])),
        Object.fromEntries([
          ...summaryDimensions.map(({ label }, index) => [label, index === 0 ? "Grand Total" : ""]),
          ["Original Stock", summaryTotal.originalStock],
          ["Current Stock", summaryTotal.currentStock],
          ["Planned Stock", summaryTotal.plannedStock],
          ["Balance", summaryTotal.balance],
        ]),
      ];
      const worksheet = XLSX.utils.json_to_sheet(exportData);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, "Stock Summary");
      XLSX.writeFile(workbook, `Imported_Cotton_Summary_${new Date().toISOString().slice(0, 10)}.xlsx`);
      setExportError("");
    } catch (downloadError) {
      console.error("Failed to download imported cotton summary:", downloadError);
      setExportError(
        downloadError instanceof Error ? downloadError.message : "Failed to download the summary Excel file."
      );
    }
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
    const arrivalDate = parseArrivalDate(formValues.date_of_arrival);
    if (arrivalDate === null) {
      setError("Date of Arrival must be a valid date in dd-mm-yyyy format.");
      return;
    }
    const isUpcoming = !editingId && !formValues.date_of_arrival.trim();
    setSaving(true);
    const values = Object.fromEntries(IMPORTED_COTTON_FIELDS.map((field) => [
      field.name,
      field.name === "balance"
        ? isUpcoming ? "" : getCalculatedBalance(formValues.original_stock, formValues.planned_stock) ?? ""
        : field.name === "status"
          ? isUpcoming
            ? "upcoming"
            : getImportedCottonStatus(formValues.original_stock, formValues.current_stock, formValues.planned_stock)
          : field.name === "date_of_arrival"
            ? arrivalDate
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

  const refreshHviResults = () => {
    const supplierInvoice = supplierHviInvoiceFilter.trim();
    const distributionInvoice = hviDistributionInvoiceFilter.trim();
    void loadHviGradeMaster();
    if (supplierHviInvoiceOptions.includes(supplierInvoice)) {
      void loadSupplierHviResults(supplierInvoice);
    }
    if (supplierHviInvoiceOptions.includes(distributionInvoice)) {
      void loadHviGradeDistribution(distributionInvoice);
    }
  };

  const clearLotPlanningResults = () => {
    setLotPlanningInvoice("");
    setLotPlanningResults([]);
    setLotPlanningDraft({});
    setIsLotPlanningEditing(false);
    setLotPlanningCopySource("");
    setSelectedLotPlanningLots([]);
    setLotPlanningError("");
    setLotPlanningMessage("");
  };

  const loadLotPlanningResults = async () => {
    const invoiceNo = lotPlanningInvoice.trim();
    if (!lotPlanningInvoiceOptions.includes(invoiceNo)) {
      setLotPlanningError("Select an invoice number from imported cotton details.");
      return;
    }

    setLotPlanningLoading(true);
    setLotPlanningError("");
    setLotPlanningMessage("");
    setLotPlanningResults([]);
    setLotPlanningDraft({});
    setIsLotPlanningEditing(false);
    setSelectedLotPlanningLots([]);
    setLotPlanningCopySource("");
    try {
      const data = await requestCottonApi<SupplierHviResult[]>(
        `/api/cotton/supplier-hvi-results?invoice_no=${encodeURIComponent(invoiceNo)}`
      );
      setLotPlanningResults(data);
      setLotPlanningDraft(Object.fromEntries(data.map((row) => [row.lot_no, {
        plannedStock: row.planned_stock === null || row.planned_stock === undefined
          ? ""
          : String(row.planned_stock),
        issueToUnit: String(row.issue_to_unit ?? ""),
        product: String(row.product ?? ""),
      }])));
      setLotPlanningCopySource(data[0]?.lot_no ?? "");
    } catch (loadError) {
      console.error("Supplier HVI lot planning fetch failed:", loadError);
      setLotPlanningError(
        loadError instanceof Error ? loadError.message : "Failed to load lots for this invoice."
      );
    } finally {
      setLotPlanningLoading(false);
    }
  };

  const copyLotPlanningValuesToSelected = () => {
    const sourceDraft = lotPlanningDraft[lotPlanningCopySource];
    if (!sourceDraft) {
      setLotPlanningError("Choose a source lot to copy from.");
      return;
    }

    const targetLots = selectedLotPlanningLots.filter((lotNo) => lotNo !== lotPlanningCopySource);
    if (targetLots.length === 0) {
      setLotPlanningError("Select one or more target lots other than the source lot.");
      return;
    }

    setLotPlanningDraft((current) => {
      const next = { ...current };
      for (const lotNo of targetLots) {
        const targetDraft = next[lotNo];
        if (targetDraft) {
          next[lotNo] = {
            ...targetDraft,
            issueToUnit: sourceDraft.issueToUnit,
            product: sourceDraft.product,
          };
        }
      }
      return next;
    });
    setLotPlanningError("");
  };

  const cancelLotPlanningEdit = () => {
    setLotPlanningDraft(Object.fromEntries(lotPlanningResults.map((row) => [row.lot_no, {
      plannedStock: row.planned_stock === null || row.planned_stock === undefined
        ? ""
        : String(row.planned_stock),
      issueToUnit: String(row.issue_to_unit ?? ""),
      product: String(row.product ?? ""),
    }])));
    setIsLotPlanningEditing(false);
    setSelectedLotPlanningLots([]);
    setLotPlanningError("");
  };

  const saveAllLotPlanning = async () => {
    if (lotPlanningResults.length === 0) return;

    const planningRows: Array<{
      lot_no: string;
      planned_stock: number;
      issue_to_unit: string;
      product: string;
    }> = [];
    for (const row of lotPlanningResults) {
      const draft = lotPlanningDraft[row.lot_no];
      const plannedStockText = draft?.plannedStock.trim() ?? "";
      const plannedStock = Number(plannedStockText);
      if (!plannedStockText || !Number.isFinite(plannedStock) || plannedStock < 0) {
        setLotPlanningError(`Enter a non-negative Planned Stock for lot ${row.lot_no}.`);
        return;
      }
      if (!draft) {
        setLotPlanningError(`Planning details for lot ${row.lot_no} are missing.`);
        return;
      }
      planningRows.push({
        lot_no: row.lot_no,
        planned_stock: plannedStock,
        issue_to_unit: draft.issueToUnit,
        product: draft.product,
      });
    }

    setLotPlanningSaving(true);
    setLotPlanningError("");
    setLotPlanningMessage("");
    try {
      const updatedPlanning = await requestCottonApi<{
        lotsUpdated: number;
      }>("/api/cotton/supplier-hvi-lot-planning/bulk", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          invoice_no: lotPlanningInvoice.trim(),
          rows: planningRows,
        }),
      });
      if (updatedPlanning.lotsUpdated !== planningRows.length) {
        throw new Error("Not all lot planning rows were saved.");
      }

      const updatedValuesByLot = new Map(planningRows.map((row) => [row.lot_no, {
        planned_stock: row.planned_stock,
        issue_to_unit: row.issue_to_unit.trim() || null,
        product: row.product.trim() || null,
      }]));
      const applyUpdatedPlanning = (rows: SupplierHviResult[]) => rows.map((row) => {
        const updatedValues = updatedValuesByLot.get(row.lot_no);
        return updatedValues ? { ...row, ...updatedValues } : row;
      });
      setLotPlanningResults(applyUpdatedPlanning);
      setSupplierHviResults(applyUpdatedPlanning);
      setLotPlanningDraft(Object.fromEntries(planningRows.map((row) => [row.lot_no, {
        plannedStock: String(row.planned_stock),
        issueToUnit: row.issue_to_unit,
        product: row.product,
      }])));
      setIsLotPlanningEditing(false);
      setSelectedLotPlanningLots([]);
      setMessage(`Saved planning for ${updatedPlanning.lotsUpdated} lot(s).`);
      setLotPlanningMessage(`Saved planning for ${updatedPlanning.lotsUpdated} lot(s).`);
      await loadRecords();
    } catch (saveError) {
      console.error("Bulk supplier HVI lot planning update failed:", saveError);
      setLotPlanningError(
        saveError instanceof Error ? saveError.message : "Failed to save lot planning details."
      );
    } finally {
      setLotPlanningSaving(false);
    }
  };

  const downloadLotPlanningUploadTemplate = () => {
    setLotPlanningUploadError("");
    try {
      const worksheet = XLSX.utils.aoa_to_sheet([[
        ...SUPPLIER_HVI_LOT_PLANNING_UPLOAD_COLUMNS,
      ]]);
      const instructions = XLSX.utils.aoa_to_sheet([
        ["Supplier HVI Lot Planning Upload Instructions"],
        ["Keep all column headers unchanged. Invoice and lot numbers must match existing Supplier HVI rows."],
        ["Planned Stock is added to the existing Planned Stock value."],
        ['Nonblank Issue to Unit and Product values are appended to existing values using " & ".'],
      ]);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, "Lot Planning");
      XLSX.utils.book_append_sheet(workbook, instructions, "Instructions");
      XLSX.writeFile(workbook, "supplier_hvi_lot_planning_template.xlsx");
    } catch (downloadError) {
      console.error("Supplier HVI lot planning template download failed:", downloadError);
      setLotPlanningUploadError(
        downloadError instanceof Error ? downloadError.message : "Failed to download the upload template."
      );
    }
  };

  const handleLotPlanningExcelUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setLotPlanningUploadSaving(true);
    setLotPlanningUploadError("");
    setLotPlanningUploadMessage("");
    try {
      const workbook = XLSX.read(await file.arrayBuffer(), { type: "array" });
      const firstSheetName = workbook.SheetNames[0];
      if (!firstSheetName) throw new Error("The uploaded workbook has no worksheets.");
      const worksheet = workbook.Sheets[firstSheetName];
      const headerRows = XLSX.utils.sheet_to_json<unknown[]>(worksheet, {
        header: 1,
        blankrows: false,
      });
      const headers = headerRows[0]?.map((header) => String(header ?? "")) ?? [];
      const duplicateHeaders = headers.filter((header, index) => headers.indexOf(header) !== index);
      if (duplicateHeaders.length > 0) {
        throw new Error(`The template contains duplicate columns: ${[...new Set(duplicateHeaders)].join(", ")}`);
      }
      const missingColumns = SUPPLIER_HVI_LOT_PLANNING_UPLOAD_COLUMNS.filter(
        (column) => !headers.includes(column)
      );
      if (missingColumns.length > 0) {
        throw new Error(`The template is missing columns: ${missingColumns.join(", ")}`);
      }
      const unsupportedColumns = headers.filter((header) =>
        !SUPPLIER_HVI_LOT_PLANNING_UPLOAD_COLUMNS.some((column) => column === header)
      );
      if (unsupportedColumns.length > 0) {
        throw new Error(`The template contains unsupported columns: ${unsupportedColumns.join(", ")}`);
      }

      const sourceRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet, {
        defval: null,
        raw: true,
      }).filter((row) => SUPPLIER_HVI_LOT_PLANNING_UPLOAD_COLUMNS.some((column) => {
        const value = row[column];
        return value !== null && value !== undefined && !(typeof value === "string" && value.trim() === "");
      }));
      if (sourceRows.length === 0) throw new Error("The uploaded file contains no data rows.");

      const seenInvoiceLots = new Set<string>();
      const uploadRows: SupplierHviLotPlanningUploadRow[] = sourceRows.map((row, index) => {
        const rowNumber = index + 2;
        const readText = (column: "invoice_no" | "lot_no" | "issue_to_unit" | "product") => {
          const value = row[column];
          if (value === null || value === undefined || value === "") return "";
          if (typeof value !== "string" && typeof value !== "number") {
            throw new Error(`Row ${rowNumber}: "${column}" must be text.`);
          }
          return String(value).trim();
        };

        const invoiceNo = readText("invoice_no");
        const lotNo = readText("lot_no");
        if (!invoiceNo) throw new Error(`Row ${rowNumber}: "invoice_no" is required.`);
        if (!lotNo) throw new Error(`Row ${rowNumber}: "lot_no" is required.`);

        const plannedStockValue = row.planned_stock;
        const plannedStock = typeof plannedStockValue === "number"
          ? plannedStockValue
          : typeof plannedStockValue === "string" && plannedStockValue.trim() !== ""
            ? Number(plannedStockValue)
            : Number.NaN;
        if (!Number.isFinite(plannedStock) || plannedStock < 0) {
          throw new Error(`Row ${rowNumber}: "planned_stock" must be a non-negative number.`);
        }

        const invoiceLotKey = JSON.stringify([invoiceNo, lotNo]);
        if (seenInvoiceLots.has(invoiceLotKey)) {
          throw new Error(`Row ${rowNumber}: lot "${lotNo}" appears more than once for invoice "${invoiceNo}".`);
        }
        seenInvoiceLots.add(invoiceLotKey);

        return {
          invoice_no: invoiceNo,
          lot_no: lotNo,
          planned_stock: plannedStock,
          issue_to_unit: readText("issue_to_unit"),
          product: readText("product"),
        };
      });

      const uploadedPlanning = await requestCottonApi<{ rowsUpdated: number }>(
        "/api/cotton/supplier-hvi-lot-planning/upload",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ rows: uploadRows }),
        }
      );
      if (uploadedPlanning.rowsUpdated !== uploadRows.length) {
        throw new Error("The upload did not update every lot planning row.");
      }

      const affectedInvoiceNumbers = new Set(uploadRows.map((row) => row.invoice_no));
      setLotPlanningUploadMessage(`Updated planning for ${uploadedPlanning.rowsUpdated} uploaded row(s).`);
      await loadRecords();

      const currentLotPlanningInvoice = lotPlanningInvoice.trim();
      if (affectedInvoiceNumbers.has(currentLotPlanningInvoice)) {
        await loadLotPlanningResults();
      }
      const currentHviInvoice = supplierHviInvoiceFilter.trim();
      if (
        affectedInvoiceNumbers.has(currentHviInvoice) &&
        supplierHviInvoiceOptions.includes(currentHviInvoice)
      ) {
        await loadSupplierHviResults(currentHviInvoice);
      }
    } catch (uploadError) {
      console.error("Supplier HVI lot planning Excel upload failed:", uploadError);
      setLotPlanningUploadError(
        uploadError instanceof Error ? uploadError.message : "Failed to upload lot planning data."
      );
    } finally {
      setLotPlanningUploadSaving(false);
      if (lotPlanningUploadInputRef.current) lotPlanningUploadInputRef.current.value = "";
    }
  };

  const downloadSupplierHviExcel = () => {
    try {
      const supplierExportRows: unknown[][] = [
        visibleSupplierHviColumns.map((column) => column.label),
        ...filteredSupplierHviResults.map((row) => visibleSupplierHviColumns.map((column) =>
          formatSupplierHviExportValue(column.key, getSupplierHviValue(row, column.key))
        )),
        visibleSupplierHviColumns.map((column) => {
          const value = column.key === "lot_no"
            ? "Overall Avg / Total"
            : column.key === "invoice no"
              ? "—"
              : supplierHviOverall[column.key];
          return formatSupplierHviExportValue(column.key, value);
        }),
      ];
      const worksheet = XLSX.utils.aoa_to_sheet(supplierExportRows);
      const distributionExportRows: (string | number)[][] = [
        ["MIC Grade", "MIC Limit", ...hviPlusBGrades, "Row Total"],
        [
          "+B Limit",
          "",
          ...hviPlusBGrades.map((grade) =>
            hviGradeLimitByParameter.get(JSON.stringify(["+B", grade])) || "—"
          ),
          "—",
        ],
      ];
      if (hviMicGrades.length === 0) {
        distributionExportRows.push([
          `No HVI grade distribution found for invoice ${hviDistributionInvoiceFilter.trim() || "—"}.`,
        ]);
      } else {
        hviMicGrades.forEach((micGrade) => distributionExportRows.push([
          micGrade,
          hviGradeLimitByParameter.get(JSON.stringify(["MIC", micGrade])) || "—",
          ...hviPlusBGrades.map((plusBGrade) =>
            hviDistributionCounts.get(JSON.stringify([micGrade, plusBGrade])) || 0
          ),
          hviDistributionRowTotals.get(micGrade) || 0,
        ]));
        distributionExportRows.push([
          "Column Total",
          "",
          ...hviPlusBGrades.map((grade) => hviDistributionColumnTotals.get(grade) || 0),
          hviDistributionGrandTotal,
        ]);
      }
      const distributionWorksheet = XLSX.utils.aoa_to_sheet(distributionExportRows);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, "Supplier HVI Results");
      XLSX.utils.book_append_sheet(workbook, distributionWorksheet, "HVI Grade Distribution");
      const supplierInvoiceSuffix = supplierHviInvoiceFilter.trim().replace(/[^\w.-]+/g, "_");
      const distributionInvoiceSuffix = hviDistributionInvoiceFilter.trim().replace(/[^\w.-]+/g, "_");
      XLSX.writeFile(
        workbook,
        `HVI_Results_${supplierInvoiceSuffix || "Filtered"}_${distributionInvoiceSuffix || "Filtered"}.xlsx`
      );
      setSupplierHviExportError("");
    } catch (downloadError) {
      console.error("HVI results export failed:", downloadError);
      setSupplierHviExportError(
        downloadError instanceof Error ? downloadError.message : "Failed to download HVI results and grade distribution."
      );
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-xl font-bold text-red-700 sm:text-2xl">Imported Cotton Management</h2>
        <div className="flex shrink-0 items-center gap-3">
          {(permissions.canAdd || permissions.canEdit) && (
            <div className="relative">
            <button
              type="button"
              aria-label="Add imported cotton"
              aria-haspopup="menu"
              aria-expanded={showAddMenu}
              onClick={() => setShowAddMenu((open) => !open)}
              title="Add"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-red-700 text-white shadow-sm hover:bg-red-800 focus:outline-none focus:ring-2 focus:ring-red-300"
            >
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-5 w-5">
                <path d="M12 5v14M5 12h14" />
              </svg>
            </button>
            {showAddMenu && (
              <div role="menu" className="absolute right-0 z-30 mt-1 w-52 rounded-lg border border-gray-200 bg-white p-1 shadow-xl">
                {permissions.canAdd && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setShowAddMenu(false);
                      openCreateForm();
                    }}
                    className="w-full rounded px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-50"
                  >
                    Add Row
                  </button>
                )}
                {permissions.canAdd && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setShowAddMenu(false);
                      setShowLotNowStockModal(true);
                    }}
                    className="w-full rounded px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-50"
                  >
                    Lot Now Stock Upload
                  </button>
                )}
                {permissions.canEdit && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setShowAddMenu(false);
                      setShowColumnUpdaterModal(true);
                    }}
                    className="w-full rounded px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-50"
                  >
                    Imported Cotton Column Updater
                  </button>
                )}
                {permissions.canEdit && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setShowAddMenu(false);
                      clearLotPlanningResults();
                      setShowLotPlanningModal(true);
                    }}
                    className="w-full rounded px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-50"
                  >
                    Supplier HVI Lot Planning
                  </button>
                )}
              </div>
            )}
            </div>
          )}
          <button
            type="button"
            onClick={onBack}
            className="text-sm font-medium text-red-700 hover:text-red-800"
          >
            Back to Cotton &rarr;
          </button>
        </div>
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

      <div className="flex flex-wrap gap-2 border-b border-gray-200" role="tablist" aria-label="Imported cotton views">
        {([
          { id: "dashboard", label: "Dashboard" },
          { id: "details", label: "Details" },
          { id: "summary", label: "Summary" },
          { id: "lot-stock", label: "Lot Current Stock" },
          { id: "hvi-results", label: "HVI Results" },
        ] as const).map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            onClick={() => {
              if (activeTab === tab.id) return;
              setActiveTabRefreshReady(false);
              setActiveTab(tab.id);
            }}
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

      {activeTab === "hvi-results" ? (
        <section className="space-y-6" role="tabpanel" aria-label="HVI Results">
          <section className="space-y-4 rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
            <h3 className="text-lg font-semibold text-gray-800">Supplier HVI Results</h3>
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="space-y-1 text-sm font-medium text-gray-700">
                <span>Variety</span>
                <select
                  value={hviVarietyFilter}
                  onChange={(event) => {
                    setHviVarietyFilter(event.target.value);
                    setHviContractFilters([]);
                    setSupplierHviInvoiceFilter("");
                    setHviDistributionInvoiceFilter("");
                  }}
                  className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2"
                >
                  <option value="">All varieties</option>
                  {hviVarietyOptions.map((variety) => <option key={variety} value={variety}>{variety}</option>)}
                </select>
              </label>
              <div className="space-y-1 text-sm font-medium text-gray-700">
                <span className="block">Contract No.</span>
                <ColumnMultiValueApplyFilter
                  label="Contract No."
                  options={hviContractFilterOptions}
                  selectedValues={hviContractFilters}
                  includeAllOption
                  onApply={(values) => {
                    setHviContractFilters(values);
                    setSupplierHviInvoiceFilter("");
                    setHviDistributionInvoiceFilter("");
                  }}
                />
              </div>
              <label className="space-y-1 text-sm font-medium text-gray-700">
                <span>Invoice No.</span>
                <input
                  type="text"
                  list="supplier-hvi-invoice-suggestions"
                  value={supplierHviInvoiceFilter}
                  onChange={(event) => {
                    setSupplierHviInvoiceFilter(event.target.value);
                    setHviDistributionInvoiceFilter(event.target.value);
                  }}
                  placeholder="Type an invoice number"
                  className="w-full rounded-lg border border-gray-300 px-3 py-2"
                />
                <datalist id="supplier-hvi-invoice-suggestions">
                  {supplierHviInvoiceOptions.map((invoiceNo) => <option key={invoiceNo} value={invoiceNo} />)}
                </datalist>
              </label>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-end gap-3">
                <ColumnMultiValueApplyFilter
                  label="Parameters"
                  options={SUPPLIER_HVI_PARAMETER_COLUMNS.map((column) => ({
                    value: column.key,
                    label: column.label,
                  }))}
                  selectedValues={selectedHviParameters}
                  includeAllOption
                  onApply={setSelectedHviParameters}
                />
                <label className="space-y-1 text-sm font-medium text-gray-700">
                  <span className="block">Balance</span>
                  <select
                    aria-label="Filter HVI results by balance"
                    value={supplierHviBalanceFilter}
                    onChange={(event) => setSupplierHviBalanceFilter(
                      event.target.value === "balance" ? "balance" : "all"
                    )}
                    className="rounded-lg border border-gray-300 bg-white px-3 py-2"
                  >
                    <option value="all">All lots</option>
                    <option value="balance">Balance lots</option>
                  </select>
                </label>
              </div>
              <button
                type="button"
                aria-label="Download HVI results and grade distribution as Excel"
                title="Download both HVI tables in Excel"
                onClick={downloadSupplierHviExcel}
                disabled={supplierHviResults.length === 0 && hviDistributionRows.length === 0}
                className="inline-flex items-center gap-2 rounded-lg border border-green-700 bg-white px-3 py-2 text-sm font-semibold text-green-800 hover:bg-green-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="h-5 w-5"
                >
                  <path d="M4 3h11l5 5v13H4z" />
                  <path d="M15 3v6h5" />
                  <path d="m7 12 5 7m0-7-5 7" />
                </svg>
                Excel
              </button>
            </div>
            {supplierHviExportError && (
              <p role="alert" className="rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {supplierHviExportError}
              </p>
            )}
            {supplierHviError && (
              <p role="alert" className="rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {supplierHviError}
              </p>
            )}
            <div className="overflow-x-auto rounded-lg border border-gray-200">
              <table className="min-w-full divide-y divide-gray-200 text-center text-sm">
                <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-500">
                  <tr>
                    {visibleSupplierHviColumns.map((column) => (
                      <th key={column.key} className="whitespace-nowrap px-3 py-2 font-semibold">{column.label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {supplierHviLoading ? (
                    <tr><td colSpan={visibleSupplierHviColumns.length} className="px-4 py-6 text-center text-gray-500">Loading supplier HVI results...</td></tr>
                  ) : !supplierHviInvoiceOptions.includes(supplierHviInvoiceFilter.trim()) ? (
                    <tr><td colSpan={visibleSupplierHviColumns.length} className="px-4 py-6 text-center text-gray-500">Select an invoice number from imported cotton details to view results.</td></tr>
                  ) : supplierHviResults.length === 0 ? (
                    <tr><td colSpan={visibleSupplierHviColumns.length} className="px-4 py-6 text-center text-gray-500">No supplier HVI results found for this invoice.</td></tr>
                  ) : filteredSupplierHviResults.length === 0 ? (
                    <tr><td colSpan={visibleSupplierHviColumns.length} className="px-4 py-6 text-center text-gray-500">No balance lots found for this invoice.</td></tr>
                  ) : filteredSupplierHviResults.map((row) => (
                    <tr key={row.lot_no} className="text-gray-700">
                      {visibleSupplierHviColumns.map((column) => {
                        const value = getSupplierHviValue(row, column.key);
                        return (
                          <td key={column.key} className="whitespace-nowrap px-3 py-2">
                            {formatSupplierHviValue(column.key, value)}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
                {!supplierHviLoading &&
                  supplierHviInvoiceOptions.includes(supplierHviInvoiceFilter.trim()) &&
                  filteredSupplierHviResults.length > 0 && (
                    <tfoot className="border-t-2 border-sky-200 bg-sky-50 font-bold text-sky-900">
                      <tr>
                        {visibleSupplierHviColumns.map((column) => {
                          const value = column.key === "lot_no"
                            ? "Overall Avg / Total"
                            : column.key === "invoice no"
                              ? "—"
                              : supplierHviOverall[column.key];
                          return (
                            <td key={column.key} className="whitespace-nowrap px-3 py-2">
                              {typeof value === "string"
                                ? value
                                : formatSupplierHviValue(column.key, value)}
                            </td>
                          );
                        })}
                      </tr>
                    </tfoot>
                  )}
              </table>
            </div>
          </section>

          <section className="space-y-4 rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h3 className="text-lg font-semibold text-gray-800">HVI Grade Distribution</h3>
                <p className="text-sm text-gray-600">Bale counts by MIC and +B grade.</p>
              </div>
              <div className="flex flex-wrap items-end gap-2">
                <label className="space-y-1 text-sm font-medium text-gray-700">
                  <span>Invoice No.</span>
                  <input
                    type="text"
                    list="hvi-distribution-invoice-suggestions"
                    value={hviDistributionInvoiceFilter}
                    onChange={(event) => setHviDistributionInvoiceFilter(event.target.value)}
                    placeholder="Select invoice"
                    className="block rounded-lg border border-gray-300 px-3 py-2"
                  />
                  <datalist id="hvi-distribution-invoice-suggestions">
                    {supplierHviInvoiceOptions.map((invoiceNo) => <option key={invoiceNo} value={invoiceNo} />)}
                  </datalist>
                </label>
                <button
                  type="button"
                  onClick={refreshHviResults}
                  disabled={
                    hviDistributionLoading ||
                    !supplierHviInvoiceOptions.includes(hviDistributionInvoiceFilter.trim())
                  }
                  className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Refresh
                </button>
              </div>
            </div>
            {hviDistributionError && (
              <p role="alert" className="rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {hviDistributionError}
              </p>
            )}
            {hviGradeMasterError && (
              <p role="alert" className="rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {hviGradeMasterError}
              </p>
            )}
            {hviGradeMasterLoading && (
              <p role="status" className="text-sm text-gray-600">Loading grade limits...</p>
            )}
            <div className="overflow-x-auto rounded-lg border border-gray-200">
              <table className="min-w-full border-collapse text-center text-sm">
                <thead>
                  <tr className="bg-gray-50 text-center text-gray-700">
                    <th className="whitespace-nowrap border border-gray-300 px-3 py-2 text-center">MIC Grade</th>
                    <th className="whitespace-nowrap border border-gray-300 px-3 py-2 text-center">MIC Limit</th>
                    {hviPlusBGrades.map((grade) => (
                      <th key={grade} className="whitespace-nowrap border border-gray-300 px-3 py-2 text-center">{grade}</th>
                    ))}
                    <th className="whitespace-nowrap border border-gray-300 px-3 py-2 text-center">Row Total</th>
                  </tr>
                  <tr className="bg-gray-50 text-gray-600">
                    <th colSpan={2} className="whitespace-nowrap border border-gray-300 px-3 py-2 text-center">+B Limit</th>
                    {hviPlusBGrades.map((grade) => (
                      <th key={grade} className="whitespace-nowrap border border-gray-300 px-3 py-2 text-center font-normal">
                        {hviGradeLimitByParameter.get(JSON.stringify(["+B", grade])) || "—"}
                      </th>
                    ))}
                    <th className="border border-gray-300 px-3 py-2 text-center">—</th>
                  </tr>
                </thead>
                <tbody>
                  {!supplierHviInvoiceOptions.includes(hviDistributionInvoiceFilter.trim()) ? (
                    <tr>
                      <td colSpan={hviPlusBGrades.length + 3} className="border border-gray-300 px-3 py-6 text-center text-gray-500">
                        Select an invoice number to view its grade distribution.
                      </td>
                    </tr>
                  ) : hviDistributionLoading ? (
                    <tr>
                      <td colSpan={hviPlusBGrades.length + 3} className="border border-gray-300 px-3 py-6 text-center text-gray-500">
                        Loading grade distribution...
                      </td>
                    </tr>
                  ) : hviMicGrades.length === 0 ? (
                    <tr>
                      <td colSpan={hviPlusBGrades.length + 3} className="border border-gray-300 px-3 py-6 text-center text-gray-500">
                        No HVI grade distribution found for this invoice.
                      </td>
                    </tr>
                  ) : (
                    <>
                      {hviMicGrades.map((micGrade) => (
                        <tr key={micGrade} className="text-gray-700">
                          <th scope="row" className="whitespace-nowrap border border-gray-300 bg-gray-50 px-3 py-2 text-center font-semibold">{micGrade}</th>
                          <td className="whitespace-nowrap border border-gray-300 px-3 py-2 text-center">
                            {hviGradeLimitByParameter.get(JSON.stringify(["MIC", micGrade])) || "—"}
                          </td>
                          {hviPlusBGrades.map((plusBGrade) => (
                            <td key={plusBGrade} className="border border-gray-300 px-3 py-2 text-center">
                              {hviDistributionCounts.get(JSON.stringify([micGrade, plusBGrade])) || 0}
                            </td>
                          ))}
                          <td className="border border-gray-300 bg-gray-50 px-3 py-2 text-center font-semibold">
                            {hviDistributionRowTotals.get(micGrade) || 0}
                          </td>
                        </tr>
                      ))}
                      <tr className="bg-gray-100 font-bold">
                        <th scope="row" colSpan={2} className="whitespace-nowrap border border-gray-300 px-3 py-2 text-center">Column Total</th>
                        {hviPlusBGrades.map((grade) => (
                          <td key={grade} className="border border-gray-300 px-3 py-2 text-center">
                            {hviDistributionColumnTotals.get(grade) || 0}
                          </td>
                        ))}
                        <td className="border border-gray-300 px-3 py-2 text-center">{hviDistributionGrandTotal}</td>
                      </tr>
                    </>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </section>
      ) : activeTab === "summary" ? (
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
                <table className="min-w-full divide-y divide-gray-200 text-center text-sm">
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
              {[
                {
                  dimension: summaryVarietyDimension,
                  options: summaryVarietyOptions,
                  selectedValues: summaryVarietyFilters,
                  onApply: (values: string[]) => {
                    setSummaryVarietyFilters(normalizeSummaryFilterValues(values, summaryVarietyOptions));
                    setSummarySchemeFilters([]);
                    setSummarySupplierFilters([]);
                    setSummaryContractFilters([]);
                    setExpandedSummaryNodes(new Set());
                  },
                },
                {
                  dimension: summarySchemeDimension,
                  options: summarySchemeOptions,
                  selectedValues: summarySchemeFilters,
                  onApply: (values: string[]) => {
                    setSummarySchemeFilters(normalizeSummaryFilterValues(values, summarySchemeOptions));
                    setSummarySupplierFilters([]);
                    setSummaryContractFilters([]);
                    setExpandedSummaryNodes(new Set());
                  },
                },
                {
                  dimension: {
                    value: "supplier",
                    label: IMPORTED_COTTON_SUMMARY_SUPPLIER_FIELD.label,
                  },
                  options: summarySupplierOptions,
                  selectedValues: summarySupplierFilters,
                  onApply: (values: string[]) => {
                    setSummarySupplierFilters(normalizeSummaryFilterValues(values, summarySupplierOptions));
                    setSummaryContractFilters([]);
                    setExpandedSummaryNodes(new Set());
                  },
                },
                {
                  dimension: summaryContractDimension,
                  options: summaryContractOptions,
                  selectedValues: summaryContractFilters,
                  onApply: (values: string[]) => {
                    setSummaryContractFilters(normalizeSummaryFilterValues(values, summaryContractOptions));
                    setExpandedSummaryNodes(new Set());
                  },
                },
              ].map(({ dimension, options, selectedValues, onApply }) => (
                <ColumnMultiValueApplyFilter
                  key={dimension.value}
                  label={dimension.label}
                  options={options}
                  selectedValues={getSummaryFilterSelection(selectedValues, options)}
                  includeAllOption
                  onApply={onApply}
                />
              ))}
              <button
                type="button"
                onClick={downloadSummaryExcel}
                disabled={loading || Boolean(error) || summaryRows.length === 0}
                aria-label="Download imported cotton summary as Excel"
                title="Download summary as Excel"
                className="flex h-10 w-10 items-center justify-center rounded-lg border border-green-200 bg-white text-green-700 hover:bg-green-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="h-5 w-5"
                >
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                  <path d="M14 2v6h6M8 13l4 5m0-5-4 5m8-5v5" />
                </svg>
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => setExpandedSummaryNodes(new Set(expandableSummaryNodeKeys))}
                disabled={expandableSummaryNodeKeys.length === 0 || areAllSummaryNodesExpanded}
                className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Expand all
              </button>
              <button
                type="button"
                onClick={() => setExpandedSummaryNodes(new Set())}
                disabled={expandedSummaryNodes.size === 0}
                className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Collapse all
              </button>
              <button
                type="button"
                onClick={() => void openStockMatch()}
                className="rounded-lg border border-red-200 bg-white px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-50"
              >
                Stock Match
              </button>
            </div>
          </div>
          <h3 className="text-lg font-semibold text-gray-800">Imported Cotton Stock Summary</h3>
          <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white shadow-sm">
            <table className="min-w-full divide-y divide-gray-200 text-left text-sm">
              <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-500">
                <tr>
                  {IMPORTED_COTTON_SUMMARY_DIMENSIONS.slice(0, visibleSummaryDimensionCount).map((dimension) => (
                    <th key={dimension.value} className="whitespace-nowrap px-4 py-3 font-semibold">
                      {dimension.label}
                    </th>
                  ))}
                  {["Original Stock", "Current Stock", "Planned Stock", "Balance"].map((column) => (
                    <th key={column} className="whitespace-nowrap px-4 py-3 font-semibold">{column}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {loading ? (
                  <tr><td colSpan={visibleSummaryDimensionCount + 4} className="px-4 py-4 text-center text-gray-500">Loading summary...</td></tr>
                ) : error ? (
                  <tr><td colSpan={visibleSummaryDimensionCount + 4} className="px-4 py-4 text-center text-gray-500">Summary is unavailable.</td></tr>
                ) : summaryRows.length === 0 ? (
                  <tr><td colSpan={visibleSummaryDimensionCount + 4} className="px-4 py-4 text-center text-gray-500">No records to summarize.</td></tr>
                ) : (
                  <>
                    {visibleSummaryRows.map((node) => {
                      const hasChildren = node.children.length > 0;
                      const isExpanded = expandedSummaryNodes.has(node.pathKey);
                      return (
                      <tr
                        key={node.pathKey}
                        className={hasChildren ? "bg-gray-50 font-semibold text-gray-800" : "text-gray-700"}
                      >
                        {IMPORTED_COTTON_SUMMARY_DIMENSIONS.slice(0, visibleSummaryDimensionCount).map((dimension) => (
                          <td key={dimension.value} className="whitespace-nowrap px-4 py-3">
                            {node.dimension === dimension.value && (
                              <div className="flex items-center gap-2">
                                {hasChildren ? (
                                  <button
                                    type="button"
                                    aria-label={`${isExpanded ? "Collapse" : "Expand"} ${node.value}`}
                                    aria-expanded={isExpanded}
                                    onClick={() => setExpandedSummaryNodes((current) => {
                                      const next = new Set(current);
                                      if (next.has(node.pathKey)) next.delete(node.pathKey);
                                      else next.add(node.pathKey);
                                      return next;
                                    })}
                                    className="inline-flex h-5 w-5 items-center justify-center rounded border border-gray-300 bg-white text-xs hover:bg-gray-100"
                                  >
                                    {isExpanded ? "−" : "+"}
                                  </button>
                                ) : <span className="inline-block w-5" />}
                                {node.value}
                              </div>
                            )}
                          </td>
                        ))}
                        <td className="whitespace-nowrap px-4 py-3">{formatStockAmount(node.totals.originalStock)}</td>
                        <td className="whitespace-nowrap px-4 py-3">{formatStockAmount(node.totals.currentStock)}</td>
                        <td className="whitespace-nowrap px-4 py-3">{formatStockAmount(node.totals.plannedStock)}</td>
                        <td className="whitespace-nowrap px-4 py-3">{formatStockAmount(node.totals.balance)}</td>
                      </tr>
                    );
                    })}
                    <tr className="bg-gray-50 font-semibold text-gray-800">
                      {IMPORTED_COTTON_SUMMARY_DIMENSIONS.slice(0, visibleSummaryDimensionCount).map((dimension, index) => (
                        <td key={dimension.value} className="whitespace-nowrap px-4 py-3">
                          {index === 0 ? "Grand Total" : ""}
                        </td>
                      ))}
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
          <div className="flex flex-wrap items-center gap-2">
            <ColumnMultiValueApplyFilter
              label="Variety"
              options={getFilterOptions(IMPORTED_COTTON_VARIETY_FIELD)}
              selectedValues={dashboardVarietyFilters}
              includeAllOption
              onApply={setDashboardVarietyFilters}
            />
            <ColumnMultiValueApplyFilter
              label="Scheme"
              options={getFilterOptions(IMPORTED_COTTON_SCHEME_FIELD)}
              selectedValues={dashboardSchemeFilters}
              includeAllOption
              onApply={setDashboardSchemeFilters}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { label: "Original Stock", value: formatStockAmount(dashboardOriginalStock) },
              { label: "Current Stock", value: formatStockAmount(dashboardCurrentStock) },
              { label: "Planned Stock", value: formatStockAmount(dashboardPlannedStock) },
              { label: "Balance", value: formatStockAmount(dashboardBalance) },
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
                        style={{ width: `${dashboardCurrentStock ? (stock / dashboardCurrentStock) * 100 : 0}%` }}
                      />
                    </div>
                  </div>
                ))}
                {!loading && Object.keys(schemeBreakdown).length === 0 && (
                  <p className="text-sm text-gray-500">No records match the selected filters.</p>
                )}
              </div>
            </section>

            <section className="rounded-lg border border-gray-200 bg-white p-5 shadow-sm">
              <h3 className="font-semibold text-gray-800">Supplier data</h3>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <div className="flex items-center justify-between rounded-md bg-gray-50 px-4 py-3">
                  <span className="text-sm text-gray-600">Invoices received</span>
                  <span className="font-semibold text-gray-800">{supplierDataReceivedCount}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAwaitingSupplierInvoices(true)}
                  disabled={awaitingSupplierInvoices.length === 0}
                  aria-haspopup="dialog"
                  className="flex items-center justify-between rounded-md bg-gray-50 px-4 py-3 text-left hover:bg-gray-100 disabled:cursor-default disabled:hover:bg-gray-50"
                >
                  <span>
                    <span className="block text-sm text-gray-600">Awaiting data</span>
                    <span className="mt-1 block text-xs text-gray-500">Click to view invoices</span>
                  </span>
                  <span className="font-semibold text-gray-800">{loading ? "..." : awaitingSupplierInvoices.length}</span>
                </button>
              </div>
            </section>
          </div>
          {showAwaitingSupplierInvoices && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
              <section
                role="dialog"
                aria-modal="true"
                aria-labelledby="awaiting-supplier-invoices-title"
                className="max-h-[85vh] w-full max-w-3xl overflow-hidden rounded-xl bg-white shadow-xl"
              >
                <div className="flex items-start justify-between gap-4 border-b border-gray-200 px-5 py-4">
                  <div>
                    <h3 id="awaiting-supplier-invoices-title" className="text-lg font-semibold text-gray-800">
                      Invoices Awaiting Supplier HVI Results
                    </h3>
                    <p className="mt-1 text-sm text-gray-600">
                      These imported invoices do not have Supplier Data Received checked. Matching Supplier HVI Results are marked automatically.
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label="Close awaiting invoices"
                    onClick={() => setShowAwaitingSupplierInvoices(false)}
                    className="rounded px-2 py-1 text-xl leading-none text-gray-500 hover:bg-gray-100 hover:text-gray-800"
                  >
                    &times;
                  </button>
                </div>
                <div className="max-h-[65vh] overflow-auto p-5">
                  <table className="min-w-full divide-y divide-gray-200 text-left text-sm">
                    <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-500">
                      <tr>
                        {["Invoice No.", "Variety", "Contract No."].map((column) => (
                          <th key={column} className="whitespace-nowrap px-4 py-3 font-semibold">{column}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {awaitingSupplierInvoices.length === 0 ? (
                        <tr>
                          <td colSpan={3} className="px-4 py-6 text-center text-gray-500">
                            All filtered invoices have supplier HVI results.
                          </td>
                        </tr>
                      ) : awaitingSupplierInvoices.map((invoice) => (
                        <tr key={invoice.invoiceNo} className="text-gray-700">
                          <td className="px-4 py-3 font-medium">{invoice.invoiceNo}</td>
                          <td className="px-4 py-3">{invoice.variety || "—"}</td>
                          <td className="px-4 py-3">{invoice.contractNo || "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="flex justify-end gap-2 border-t border-gray-200 px-5 py-4">
                  <button
                    type="button"
                    onClick={() => setShowAwaitingSupplierInvoices(false)}
                    className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
                  >
                    Close
                  </button>
                  {canAccessPage(user, "cotton-distribution") && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowAwaitingSupplierInvoices(false);
                        onOpenCottonDistribution();
                      }}
                      className="rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800"
                    >
                      Go to Cotton Distribution
                    </button>
                  )}
                </div>
              </section>
            </div>
          )}
        </div>
      ) : activeTab === "lot-stock" ? (
        activeTabRefreshReady ? (
          <LotNowCurrentStockTable
            includeArrivalDate
            arrivalDateMatch="invoice-no"
            onRefreshImportedCurrentStock={() => void refreshImportedCurrentStock()}
            refreshingImportedCurrentStock={refreshingImportedCurrentStock}
          />
        ) : (
          <p role="status" className="rounded-lg border border-gray-200 bg-white p-4 text-sm text-gray-600">
            Refreshing this view in 5 seconds...
          </p>
        )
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
            {!loading && !error && filteredRecords.length > 0 && (
              <div role="group" aria-label="Filtered subtotals and HVI averages" className="border-b border-yellow-300 bg-yellow-100">
                <div
                  className="grid divide-x divide-yellow-200 text-center text-sm font-semibold text-gray-800"
                  style={{
                    gridTemplateColumns: detailsColumnWidths.length === fieldsAfterOtherToggle.length + 1
                      ? detailsColumnWidths.map((width) => `${width}px`).join(" ")
                      : `repeat(${fieldsAfterOtherToggle.length + 1}, minmax(9rem, 1fr))`,
                  }}
                >
                  {fieldsAfterOtherToggle.map((field) => (
                    <div key={field.name} className="whitespace-nowrap px-4 py-3">
                      {detailsNumericAggregates.get(field.name) || ""}
                    </div>
                  ))}
                  <div className="px-4 py-3" />
                </div>
              </div>
            )}
            <table className="min-w-full divide-y divide-gray-200 text-left text-sm">
              <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-500">
                <tr>
                  {fieldsAfterOtherToggle.map((field, index) => {
                    const selectedValues = columnFilters[field.name] || [];
                    const numericFilter = numericFilters[field.name];
                    return (
                      <th
                        key={field.name}
                        ref={(cell) => {
                          detailsHeaderCellRefs.current[index] = cell;
                        }}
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
                  <th
                    ref={(cell) => {
                      detailsHeaderCellRefs.current[fieldsAfterOtherToggle.length] = cell;
                    }}
                    className="sticky right-0 bg-gray-50 px-4 py-3 font-semibold"
                  >
                    Actions
                  </th>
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
                      <td key={field.name} className="whitespace-nowrap px-4 py-3 text-center">
                        {formatRecordValue(getImportedCottonFieldValue(record, field), field)}
                      </td>
                    ))}
                    <td className="sticky right-0 whitespace-nowrap bg-white px-4 py-3">
                      <div className="flex justify-center gap-3">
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

      {showLotNowStockModal && (
        <LotNowCurrentStockUploadModal
          onClose={() => setShowLotNowStockModal(false)}
          onUploadSuccess={() => void loadRecords()}
        />
      )}

      {showColumnUpdaterModal && (
        <ImportedCottonColumnUpdaterModal
          records={records}
          fields={IMPORTED_COTTON_FIELDS.filter((field) => field.name !== "invoice_no" && !field.readOnly)}
          recordsLoading={loading}
          onClose={() => setShowColumnUpdaterModal(false)}
          onUploadSuccess={() => void loadRecords()}
        />
      )}

      {showLotPlanningModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="lot-planning-modal-title"
            className="max-h-[90vh] w-full max-w-6xl overflow-y-auto rounded-xl bg-white p-6 shadow-xl"
          >
            <div className="mb-5 flex items-center justify-between gap-4">
              <h3 id="lot-planning-modal-title" className="text-xl font-bold text-red-700">
                Supplier HVI Lot Planning
              </h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-label="Upload Supplier HVI Lot Planning Excel"
                  title="Upload planning from Excel"
                  onClick={() => {
                    setLotPlanningUploadError("");
                    setLotPlanningUploadMessage("");
                    setShowLotPlanningUpload(true);
                  }}
                  disabled={lotPlanningSaving || lotPlanningLoading || lotPlanningUploadSaving || isLotPlanningEditing}
                  className="inline-flex items-center justify-center rounded-lg border border-gray-300 p-2 text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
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
                    <path d="M12 16V4" />
                    <path d="m7 9 5-5 5 5" />
                    <path d="M20 16.5v2A1.5 1.5 0 0 1 18.5 20h-13A1.5 1.5 0 0 1 4 18.5v-2" />
                  </svg>
                </button>
                {lotPlanningResults.length > 0 && (isLotPlanningEditing ? (
                  <>
                    <button
                      type="button"
                      onClick={() => void saveAllLotPlanning()}
                      disabled={lotPlanningSaving || lotPlanningLoading}
                      className="rounded-lg bg-green-700 px-4 py-2 text-sm font-semibold text-white hover:bg-green-800 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {lotPlanningSaving ? "Saving..." : "Save All"}
                    </button>
                    <button
                      type="button"
                      onClick={cancelLotPlanningEdit}
                      disabled={lotPlanningSaving}
                      className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-60"
                    >
                      Cancel
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    aria-label="Edit all lot planning rows"
                    title="Edit all rows"
                    onClick={() => {
                      setIsLotPlanningEditing(true);
                      setLotPlanningError("");
                    }}
                    disabled={lotPlanningSaving || lotPlanningLoading}
                    className="inline-flex items-center justify-center rounded-lg border border-gray-300 p-2 text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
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
                      <path d="M12 20h9" />
                      <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z" />
                    </svg>
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    setShowLotPlanningModal(false);
                    setShowLotPlanningUpload(false);
                  }}
                  disabled={lotPlanningSaving || lotPlanningUploadSaving}
                  className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-60"
                >
                  Close
                </button>
              </div>
            </div>

            <div className="mb-5 grid items-end gap-3 sm:grid-cols-2 xl:grid-cols-6">
              <label className="space-y-1 text-sm font-medium text-gray-700">
                <span>Variety</span>
                <select
                  value={lotPlanningVarietyFilter}
                  disabled={lotPlanningLoading || lotPlanningSaving}
                  onChange={(event) => {
                    clearLotPlanningResults();
                    setLotPlanningVarietyFilter(event.target.value);
                    setLotPlanningContractFilters([]);
                    setLotPlanningSchemeFilters([]);
                  }}
                  className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2"
                >
                  <option value="">All varieties</option>
                  {lotPlanningVarietyOptions.map((variety) => (
                    <option key={variety} value={variety}>{variety}</option>
                  ))}
                </select>
              </label>
              <ColumnMultiValueApplyFilter
                label="Contract"
                options={lotPlanningContractOptions.map((contractNo) => ({
                  value: contractNo,
                  label: contractNo,
                }))}
                selectedValues={lotPlanningContractFilters}
                includeAllOption
                disabled={lotPlanningLoading || lotPlanningSaving}
                onApply={(values) => {
                  clearLotPlanningResults();
                  setLotPlanningContractFilters(values);
                  setLotPlanningSchemeFilters([]);
                }}
              />
              <ColumnMultiValueApplyFilter
                label="Scheme"
                options={lotPlanningSchemeOptions.map((scheme) => ({
                  value: scheme,
                  label: scheme,
                }))}
                selectedValues={lotPlanningSchemeFilters}
                includeAllOption
                disabled={lotPlanningLoading || lotPlanningSaving}
                onApply={(values) => {
                  clearLotPlanningResults();
                  setLotPlanningSchemeFilters(values);
                }}
              />
              <label className="space-y-1 text-sm font-medium text-gray-700">
                <span>Invoice No.</span>
                <input
                  type="text"
                  list="lot-planning-invoice-suggestions"
                  value={lotPlanningInvoice}
                  disabled={lotPlanningLoading || lotPlanningSaving}
                  onChange={(event) => {
                    setLotPlanningInvoice(event.target.value);
                    setLotPlanningResults([]);
                    setLotPlanningDraft({});
                    setLotPlanningError("");
                    setLotPlanningMessage("");
                    setIsLotPlanningEditing(false);
                    setLotPlanningCopySource("");
                    setSelectedLotPlanningLots([]);
                  }}
                  placeholder="Search or select invoice"
                  className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2"
                />
                <datalist id="lot-planning-invoice-suggestions">
                  {lotPlanningInvoiceOptions.map((invoiceNo) => (
                    <option key={invoiceNo} value={invoiceNo} />
                  ))}
                </datalist>
              </label>
              <label className="space-y-1 text-sm font-medium text-gray-700">
                <span>Balance</span>
                <select
                  value={lotPlanningBalanceFilter}
                  disabled={lotPlanningLoading || lotPlanningSaving}
                  onChange={(event) => {
                    const filter = event.target.value;
                    setLotPlanningBalanceFilter(
                      filter === "zero" || filter === "remaining" ? filter : "all"
                    );
                    setSelectedLotPlanningLots([]);
                  }}
                  className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2"
                >
                  <option value="all">All balances</option>
                  <option value="zero">Zero balance</option>
                  <option value="remaining">Remaining balance</option>
                </select>
              </label>
              <button
                type="button"
                onClick={() => void loadLotPlanningResults()}
                disabled={lotPlanningLoading || lotPlanningSaving || !lotPlanningInvoice.trim()}
                className="h-10 rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {lotPlanningLoading ? "Loading..." : "Load Lots"}
              </button>
            </div>

            {lotPlanningError && (
              <p role="alert" className="mb-4 rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {lotPlanningError}
              </p>
            )}
            {lotPlanningMessage && (
              <p role="status" className="mb-4 rounded border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-700">
                {lotPlanningMessage}
              </p>
            )}

            {isLotPlanningEditing && filteredLotPlanningResults.length > 0 && (
              <div className="mb-4 flex flex-wrap items-end gap-3 rounded-lg border border-gray-200 bg-gray-50 p-3">
                <label className="min-w-56 flex-1 space-y-1 text-sm font-medium text-gray-700">
                  <span>Copy Issue to Unit and Product from</span>
                  <select
                    value={lotPlanningCopySource}
                    onChange={(event) => setLotPlanningCopySource(event.target.value)}
                    className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2"
                  >
                    {filteredLotPlanningResults.map((row) => (
                      <option key={row.lot_no} value={row.lot_no}>{row.lot_no}</option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  onClick={copyLotPlanningValuesToSelected}
                  disabled={lotPlanningSaving || selectedLotPlanningLots.length === 0}
                  className="rounded-lg border border-blue-700 bg-white px-4 py-2 text-sm font-semibold text-blue-800 hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Paste to selected ({selectedLotPlanningLots.length})
                </button>
                <span className="text-xs text-gray-600">
                  Select target lots in the table; only Issue to Unit and Product are copied.
                </span>
              </div>
            )}

            <div className="overflow-x-auto rounded-lg border border-gray-200">
              <table className="min-w-full divide-y divide-gray-200 text-center text-sm">
                <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-500">
                  {filteredLotPlanningResults.length > 0 && (
                    <tr
                      className="border-b border-sky-200 bg-sky-50 text-center text-sm font-bold normal-case tracking-normal text-sky-950"
                    >
                      {isLotPlanningEditing && <th className="px-3 py-3" />}
                      <th scope="row" className="whitespace-nowrap px-3 py-3">Overall</th>
                      <td className="whitespace-nowrap px-3 py-3">
                        {formatSupplierHviValue("no of bales", lotPlanningOverall.noOfBales)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3">
                        {formatSupplierHviValue("planned_stock", lotPlanningOverall.plannedStock)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3">
                        {formatSupplierHviValue("balance", lotPlanningOverall.balance)}
                      </td>
                      <td className="px-3 py-3" />
                      <td className="px-3 py-3" />
                    </tr>
                  )}
                  <tr>
                    {isLotPlanningEditing && (
                      <th className="whitespace-nowrap px-3 py-3 font-semibold">
                        <input
                          type="checkbox"
                          aria-label="Select all lot planning rows"
                          checked={filteredLotPlanningResults.length > 0 &&
                            filteredLotPlanningResults.every((row) => selectedLotPlanningLots.includes(row.lot_no))}
                          onChange={(event) => setSelectedLotPlanningLots(event.target.checked
                            ? filteredLotPlanningResults.map((row) => row.lot_no)
                            : [])}
                          className="rounded border-gray-300 text-red-700 focus:ring-red-600"
                        />
                      </th>
                    )}
                    {["Lot No.", "No. of Bales", "Planned Stock", "Balance", "Issue to Unit", "Product"].map((label) => (
                      <th key={label} className="whitespace-nowrap px-3 py-3 font-semibold">{label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {lotPlanningLoading ? (
                    <tr><td colSpan={isLotPlanningEditing ? 7 : 6} className="px-4 py-8 text-center text-gray-500">Loading invoice lots...</td></tr>
                  ) : !lotPlanningInvoice.trim() || lotPlanningResults.length === 0 ? (
                    <tr>
                      <td colSpan={isLotPlanningEditing ? 7 : 6} className="px-4 py-8 text-center text-gray-500">
                        {lotPlanningInvoice.trim()
                          ? "No supplier HVI lots were found for this invoice."
                          : "Select variety, contract, scheme, and invoice to view its lots."}
                      </td>
                    </tr>
                  ) : filteredLotPlanningResults.length === 0 && lotPlanningResults.length > 0 ? (
                    <tr>
                      <td colSpan={isLotPlanningEditing ? 7 : 6} className="px-4 py-8 text-center text-gray-500">
                        No lots match the selected balance filter.
                      </td>
                    </tr>
                  ) : filteredLotPlanningResults.map((row) => {
                    const draft = lotPlanningDraft[row.lot_no] ?? {
                      plannedStock: row.planned_stock === null || row.planned_stock === undefined
                        ? ""
                        : String(row.planned_stock),
                      issueToUnit: String(row.issue_to_unit ?? ""),
                      product: String(row.product ?? ""),
                    };
                    const balance = getLotPlanningBalance(row, draft);
                    return (
                      <tr key={row.lot_no} className="text-gray-700">
                        {isLotPlanningEditing && (
                          <td className="whitespace-nowrap px-3 py-3">
                            <input
                              type="checkbox"
                              aria-label={`Select lot ${row.lot_no} as a copy target`}
                              checked={selectedLotPlanningLots.includes(row.lot_no)}
                              onChange={(event) => setSelectedLotPlanningLots((current) => event.target.checked
                                ? [...current, row.lot_no]
                                : current.filter((lotNo) => lotNo !== row.lot_no))}
                              className="rounded border-gray-300 text-red-700 focus:ring-red-600"
                            />
                          </td>
                        )}
                        <td className="whitespace-nowrap px-3 py-3">{row.lot_no}</td>
                        <td className="whitespace-nowrap px-3 py-3">{formatSupplierHviValue("no of bales", row["no of bales"])}</td>
                        <td className="min-w-36 px-3 py-3">
                          {isLotPlanningEditing ? (
                            <input
                              type="number"
                              min="0"
                              step="any"
                              required
                              aria-label={`Planned Stock for lot ${row.lot_no}`}
                              value={draft.plannedStock}
                              onChange={(event) => setLotPlanningDraft((current) => ({
                                ...current,
                                [row.lot_no]: {
                                  ...draft,
                                  plannedStock: event.target.value,
                                },
                              }))}
                              className="w-full rounded border border-gray-300 px-2 py-1.5 text-center"
                            />
                          ) : formatSupplierHviValue("planned_stock", row.planned_stock)}
                        </td>
                        <td className="whitespace-nowrap px-3 py-3">
                          {formatSupplierHviValue("balance", balance)}
                        </td>
                        <td className="min-w-44 px-3 py-3">
                          {isLotPlanningEditing ? (
                            <input
                              type="text"
                              aria-label={`Issue to Unit for lot ${row.lot_no}`}
                              value={draft.issueToUnit}
                              onChange={(event) => setLotPlanningDraft((current) => ({
                                ...current,
                                [row.lot_no]: {
                                  ...draft,
                                  issueToUnit: event.target.value,
                                },
                              }))}
                              className="w-full rounded border border-gray-300 px-2 py-1.5 text-center"
                            />
                          ) : formatSupplierHviValue("issue_to_unit", row.issue_to_unit)}
                        </td>
                        <td className="min-w-44 px-3 py-3">
                          {isLotPlanningEditing ? (
                            <input
                              type="text"
                              aria-label={`Product for lot ${row.lot_no}`}
                              value={draft.product}
                              onChange={(event) => setLotPlanningDraft((current) => ({
                                ...current,
                                [row.lot_no]: {
                                  ...draft,
                                  product: event.target.value,
                                },
                              }))}
                              className="w-full rounded border border-gray-300 px-2 py-1.5 text-center"
                            />
                          ) : formatSupplierHviValue("product", row.product)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {showLotPlanningUpload && showLotPlanningModal && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="lot-planning-upload-title"
            className="w-full max-w-xl rounded-xl bg-white p-6 shadow-xl"
          >
            <div className="mb-5 flex items-center justify-between gap-4">
              <h3 id="lot-planning-upload-title" className="text-lg font-bold text-red-700">
                Upload Supplier HVI Lot Planning
              </h3>
              <button
                type="button"
                onClick={() => setShowLotPlanningUpload(false)}
                disabled={lotPlanningUploadSaving}
                className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-60"
              >
                Close
              </button>
            </div>
            <p className="mb-4 text-sm text-gray-600">
              Planned Stock will be added to its existing value. Nonblank Issue to Unit and Product values will be appended with “&amp;”.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={downloadLotPlanningUploadTemplate}
                disabled={lotPlanningUploadSaving}
                className="rounded-lg border border-green-700 bg-white px-4 py-2 text-sm font-semibold text-green-800 hover:bg-green-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Download Template
              </button>
              <label className="flex-1 space-y-1 text-sm font-medium text-gray-700">
                <span className="sr-only">Upload lot planning Excel file</span>
                <input
                  ref={lotPlanningUploadInputRef}
                  type="file"
                  accept=".xlsx,.xls"
                  aria-label="Upload lot planning Excel file"
                  disabled={lotPlanningUploadSaving}
                  onChange={(event) => void handleLotPlanningExcelUpload(event)}
                  className="block w-full text-sm text-gray-700 file:mr-3 file:rounded-lg file:border-0 file:bg-red-700 file:px-4 file:py-2 file:font-semibold file:text-white hover:file:bg-red-800 disabled:opacity-50"
                />
              </label>
            </div>
            {lotPlanningUploadSaving && (
              <p role="status" className="mt-4 text-sm text-gray-600">Uploading lot planning data...</p>
            )}
            {lotPlanningUploadError && (
              <p role="alert" className="mt-4 rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {lotPlanningUploadError}
              </p>
            )}
            {lotPlanningUploadMessage && (
              <p role="status" className="mt-4 rounded border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-700">
                {lotPlanningUploadMessage}
              </p>
            )}
          </section>
        </div>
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
              {IMPORTED_COTTON_SECTIONS
                .filter((section) => editingId || !IMPORTED_COTTON_ADD_HIDDEN_SECTIONS.has(section.title))
                .map((section) => (
                <fieldset key={section.title} className="space-y-3">
                  <legend className="mb-2 font-semibold text-gray-800">{section.title}</legend>
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {section.fields
                      .filter((field) => editingId || !IMPORTED_COTTON_AUTO_POPULATED_FIELDS.has(field.name))
                      .map((field) => (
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
                      ) : field.name === "variety" || field.name === "supplier" || field.name === "scheme" || field.name === "grade" ? (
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
                      ) : field.name === "date_of_arrival" ? (
                        <label key={field.name} className="block text-sm text-gray-700">
                          <span className="mb-1 block">{field.label}</span>
                          <input
                            id="imported-cotton-date_of_arrival"
                            type="text"
                            inputMode="numeric"
                            placeholder="dd-mm-yyyy"
                            value={formValues[field.name]}
                            onChange={(event) => setFormValues((current) => ({
                              ...current,
                              [field.name]: event.target.value,
                            }))}
                            className="w-full rounded-lg border border-gray-300 px-3 py-2 outline-none focus:border-red-500 focus:ring-2 focus:ring-red-100"
                          />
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
                              ? !editingId && !formValues.date_of_arrival.trim()
                                ? ""
                                : String(getCalculatedBalance(formValues.original_stock, formValues.planned_stock) ?? "")
                              : field.name === "status"
                                ? !editingId && !formValues.date_of_arrival.trim()
                                  ? "upcoming"
                                  : getImportedCottonStatus(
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
