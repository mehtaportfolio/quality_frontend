import { useEffect, useState } from "react";
import * as XLSX from "xlsx";
import { API_BASE_URL } from "../../config";
import { formatDateDdMmYy } from "../../utils/dateFormat";

interface LotNowCurrentStockRecord extends Record<string, unknown> {
  id: string;
}

interface LotNowCurrentStockResponse {
  success: boolean;
  data?: LotNowCurrentStockRecord[];
  error?: string;
}

interface FilterOption {
  value: string;
  label: string;
}

const EMPTY_FILTER_VALUE = "__empty_value__";
const PAGE_SIZE = 20;
const FILTER_FIELDS = [
  { name: "article", label: "Article" },
  { name: "typr_i", label: "Typr I" },
  { name: "typr_ii", label: "Typr II" },
] as const;
type FilterField = typeof FILTER_FIELDS[number]["name"];
const AGEING_PERIOD_OPTIONS: FilterOption[] = [
  { value: "180-270", label: "180 to 270 days" },
  { value: "270-365", label: "270 days to 365 days" },
  { value: "365-plus", label: "More than 365 days" },
];
const TABLE_COLUMNS = [
  { name: "index", label: "Index" },
  { name: "godown_no", label: "Godown No." },
  { name: "article", label: "Article" },
  { name: "typr_i", label: "Typr I" },
  { name: "typr_ii", label: "Typr II" },
  { name: "lot_no", label: "Lot No." },
  { name: "no_of_elements", label: "No. of Elements" },
  { name: "avg_weight", label: "Avg WT" },
] as const;

function getFilterValue(record: LotNowCurrentStockRecord, field: FilterField): string {
  const value = record[field];
  return value === null || value === undefined || String(value).trim() === ""
    ? EMPTY_FILTER_VALUE
    : String(value).trim();
}

function formatStockAmount(value: number): string {
  return value.toLocaleString(undefined, { maximumFractionDigits: 2 });
}

function getArrivalAgeingPeriod(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.slice(0, 10));
  if (!match) return null;

  const [, yearText, monthText, dayText] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const arrivalTimestamp = Date.UTC(year, month - 1, day);
  const arrivalDate = new Date(arrivalTimestamp);
  if (
    arrivalDate.getUTCFullYear() !== year
    || arrivalDate.getUTCMonth() !== month - 1
    || arrivalDate.getUTCDate() !== day
  ) {
    return null;
  }

  const today = new Date();
  const todayTimestamp = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  const ageInDays = Math.floor((todayTimestamp - arrivalTimestamp) / 86_400_000);
  if (ageInDays >= 180 && ageInDays < 270) return "180-270";
  if (ageInDays >= 270 && ageInDays <= 365) return "270-365";
  if (ageInDays > 365) return "365-plus";
  return null;
}

export function ColumnMultiValueApplyFilter({
  label,
  options,
  selectedValues,
  onApply,
  includeAllOption = false,
  disabled = false,
}: {
  label: string;
  options: FilterOption[];
  selectedValues: string[];
  onApply: (values: string[]) => void;
  includeAllOption?: boolean;
  disabled?: boolean;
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
        disabled={disabled}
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
        <svg
          aria-hidden="true"
          className={`h-4 w-4 ${selectedValues.length > 0 ? "text-red-700" : "text-gray-500"}`}
          viewBox="0 0 20 20"
          fill="currentColor"
        >
          <path d="M3 4a1 1 0 0 1 .8-.4h12.4a1 1 0 0 1 .8 1.6l-4.8 6.4v4.2a1 1 0 0 1-1.45.9l-2-1A1 1 0 0 1 8.2 14.8v-3.2L3.2 5.6A1 1 0 0 1 3 4Z" />
        </svg>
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
              disabled={disabled || draftSelectedValues.length === 0}
              className="text-xs font-medium text-red-700 disabled:text-gray-400"
            >
              Clear selection
            </button>
          </div>
          <input
            type="search"
            value={search}
            disabled={disabled}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={`Search ${label.toLocaleLowerCase()}`}
            aria-label={`Search ${label.toLocaleLowerCase()} filter options`}
            className="mt-2 w-full rounded border border-gray-300 px-2 py-1.5 text-xs"
          />
          {includeAllOption && (
            <label className="mt-2 flex cursor-pointer items-start gap-2 border-b border-gray-100 pb-2 text-xs font-medium text-gray-700">
              <input
                type="checkbox"
                checked={options.length > 0 && options.every((option) => draftSelectedValues.includes(option.value))}
                disabled={disabled || options.length === 0}
                onChange={(event) => setDraftSelectedValues(event.target.checked
                  ? options.map((option) => option.value)
                  : [])}
                className="mt-0.5 rounded border-gray-300 text-red-700 focus:ring-red-600"
              />
              All
            </label>
          )}
          <div className="mt-2 max-h-56 overflow-y-auto">
            {visibleOptions.map((option) => (
              <label key={option.value} className="flex cursor-pointer items-start gap-2 py-1 text-xs text-gray-700">
                <input
                  type="checkbox"
                  checked={draftSelectedValues.includes(option.value)}
                  disabled={disabled}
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
              disabled={disabled}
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

export default function LotNowCurrentStockTable({
  onBack,
  onRefreshImportedCurrentStock,
  refreshingImportedCurrentStock = false,
  title,
  defaultTyprII = "I",
  includeArrivalDate = false,
  arrivalDateMatch = "po-code",
}: {
  onBack?: () => void;
  onRefreshImportedCurrentStock?: () => void;
  refreshingImportedCurrentStock?: boolean;
  title?: string;
  defaultTyprII?: string;
  includeArrivalDate?: boolean;
  arrivalDateMatch?: "po-code" | "invoice-no";
}) {
  const [records, setRecords] = useState<LotNowCurrentStockRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filters, setFilters] = useState<Record<FilterField, string[]>>({
    article: [],
    typr_i: [],
    typr_ii: [defaultTyprII],
  });
  const [ageingPeriods, setAgeingPeriods] = useState<string[]>([]);
  const [exportError, setExportError] = useState("");
  const [lotNoFilter, setLotNoFilter] = useState("");
  const [page, setPage] = useState(1);

  useEffect(() => {
    const controller = new AbortController();
    const loadRecords = async () => {
      setLoading(true);
      setError("");
      try {
        const arrivalDateQuery = includeArrivalDate
          ? `?includeArrivalDate=true&arrivalDateMatch=${arrivalDateMatch}`
          : "";
        const response = await fetch(`${API_BASE_URL}/api/lot-now-current-stock/records${arrivalDateQuery}`, {
          signal: controller.signal,
        });
        let result: LotNowCurrentStockResponse | null;
        try {
          result = await response.json() as LotNowCurrentStockResponse;
        } catch {
          throw new Error("The Lot Now Stock API returned an invalid response.");
        }
        if (!result || !response.ok || !result.success || result.data === undefined) {
          throw new Error(result?.error || "Failed to load Lot Now Stock records.");
        }
        setRecords(result.data);
      } catch (loadError) {
        if (!controller.signal.aborted) {
          setError(loadError instanceof Error ? loadError.message : "Failed to load Lot Now Stock records.");
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };

    void loadRecords();
    return () => controller.abort();
  }, [arrivalDateMatch, includeArrivalDate]);

  const showTyprIIFilter = records.length === 0
    || new Set(records.map((record) => getFilterValue(record, "typr_ii"))).size > 1;
  const filterOptions = FILTER_FIELDS.map((field) => {
    const values = [...new Set(records.map((record) => getFilterValue(record, field.name)))]
      .sort((left, right) => {
        if (left === EMPTY_FILTER_VALUE) return 1;
        if (right === EMPTY_FILTER_VALUE) return -1;
        return left.localeCompare(right, undefined, { numeric: true, sensitivity: "base" });
      });
    return {
      ...field,
      options: values.map((value) => ({
        value,
        label: value === EMPTY_FILTER_VALUE ? "(Blank)" : value,
      })),
    };
  }).filter((field) => field.name !== "typr_ii" || showTyprIIFilter);
  const lotNoOptions = [...new Set(records.flatMap((record) => {
    const lotNo = record.lot_no;
    return typeof lotNo === "string" && lotNo.trim() ? [lotNo.trim()] : [];
  }))].sort((left, right) =>
    left.localeCompare(right, undefined, { numeric: true, sensitivity: "base" })
  );
  const selectedLotNo = lotNoFilter.trim();
  const normalizedSelectedLotNo = selectedLotNo.toLocaleLowerCase();
  const hasExactLotNoSelection = lotNoOptions.some((lotNo) =>
    lotNo.toLocaleLowerCase() === normalizedSelectedLotNo
  );
  const filteredRecords = records.filter((record) => {
    if (selectedLotNo) {
      const lotNo = typeof record.lot_no === "string" ? record.lot_no.trim().toLocaleLowerCase() : "";
      if (hasExactLotNoSelection
        ? lotNo !== normalizedSelectedLotNo
        : !lotNo.includes(normalizedSelectedLotNo)) {
        return false;
      }
    }
    return FILTER_FIELDS.every((field) => {
      if (field.name === "typr_ii" && !showTyprIIFilter) return true;
      const selectedValues = filters[field.name];
      return selectedValues.length === 0 || selectedValues.includes(getFilterValue(record, field.name));
    })
      && (!includeArrivalDate || ageingPeriods.length === 0
        || ageingPeriods.includes(getArrivalAgeingPeriod(record.arrival_date) || ""));
  });
  const pageCount = Math.max(1, Math.ceil(filteredRecords.length / PAGE_SIZE));
  const pagedRecords = filteredRecords.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const firstRow = filteredRecords.length === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const lastRow = Math.min(page * PAGE_SIZE, filteredRecords.length);
  const asOnDate = records
    .map((record) => typeof record.as_on_date === "string" ? record.as_on_date.slice(0, 10) : "")
    .filter(Boolean)
    .sort((left, right) => right.localeCompare(left))[0] || "";
  const elementsSubtotal = filteredRecords.reduce(
    (total, record) => total + (Number(record.no_of_elements) || 0),
    0,
  );
  const showTyprIIColumn = filteredRecords.length === 0
    ? showTyprIIFilter
    : new Set(filteredRecords.map((record) => getFilterValue(record, "typr_ii"))).size > 1;
  const tableColumns = TABLE_COLUMNS.flatMap((column) => {
    if (column.name === "typr_ii" && !showTyprIIColumn) return [];
    if (includeArrivalDate && column.name === "lot_no") {
      return [column, { name: "arrival_date", label: "Arrival Date" }];
    }
    return [column];
  });

  const downloadExcel = () => {
    setExportError("");
    try {
      const headers = tableColumns.map((column) => column.label);
      const subtotalRow = Object.fromEntries(tableColumns.map((column) => [
        column.label,
        column.name === "index"
          ? "Subtotal"
          : column.name === "no_of_elements"
            ? elementsSubtotal
            : "",
      ]));
      const exportRows = filteredRecords.map((record, rowIndex) => Object.fromEntries(
        tableColumns.map((column) => {
          const value = column.name === "index"
            ? rowIndex + 1
            : column.name === "arrival_date"
              ? formatDateDdMmYy(record.arrival_date)
              : record[column.name];
          return [column.label, value ?? ""];
        }),
      ));
      const worksheet = XLSX.utils.json_to_sheet([subtotalRow, ...exportRows], { header: headers });
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, "Current Stock");
      XLSX.writeFile(workbook, `Current_Stock_Now_${new Date().toISOString().slice(0, 10)}.xlsx`);
    } catch (downloadError) {
      setExportError(downloadError instanceof Error
        ? downloadError.message
        : "Failed to download the current stock table.");
    }
  };

  useEffect(() => {
    setPage((currentPage) => Math.min(currentPage, pageCount));
  }, [pageCount]);

  return (
    <section className="space-y-4" role="tabpanel" aria-label={title || "Lot Current Stock"}>
      {onBack && (
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-xl font-bold text-gray-800">{title || "Current Stock (Now)"}</h2>
          <button
            type="button"
            onClick={onBack}
            className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
          >
            Back
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {filterOptions.map((field) => (
            <ColumnMultiValueApplyFilter
              key={field.name}
              label={field.label}
              options={field.options}
              selectedValues={filters[field.name]}
              includeAllOption
              onApply={(values) => {
                setFilters((current) => ({ ...current, [field.name]: values }));
                setPage(1);
              }}
            />
          ))}
          <label className="flex items-center gap-2 text-sm text-gray-700">
            <span className="whitespace-nowrap">Lot No.</span>
            <input
              type="search"
              list="lot-now-current-stock-lot-options"
              value={lotNoFilter}
              onChange={(event) => {
                setLotNoFilter(event.target.value);
                setPage(1);
              }}
              placeholder="Search or select lot"
              aria-label="Search or select Lot No."
              className="w-48 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm"
            />
            <datalist id="lot-now-current-stock-lot-options">
              {lotNoOptions.map((lotNo) => <option key={lotNo} value={lotNo} />)}
            </datalist>
          </label>
          {(Object.entries(filters).some(([field, values]) =>
            (field !== "typr_ii" || showTyprIIFilter) && values.length > 0
          )
            || ageingPeriods.length > 0
            || lotNoFilter.trim() !== "") && (
            <button
              type="button"
              onClick={() => {
                setFilters({ article: [], typr_i: [], typr_ii: [defaultTyprII] });
                setAgeingPeriods([]);
                setLotNoFilter("");
                setPage(1);
              }}
              className="text-sm font-medium text-red-700 hover:text-red-900"
            >
              Clear filters
            </button>
          )}
        </div>
      </div>
      {includeArrivalDate && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <ColumnMultiValueApplyFilter
            label="Ageing Period"
            options={AGEING_PERIOD_OPTIONS}
            selectedValues={ageingPeriods}
            includeAllOption
            onApply={(values) => {
              setAgeingPeriods(values);
              setPage(1);
            }}
          />
          <div className="ml-auto flex items-center gap-2">
            {onRefreshImportedCurrentStock && (
              <button
                type="button"
                aria-label="Refresh Current Stock in Imported Cotton Details"
                title="Refresh Current Stock in Imported Cotton Details"
                onClick={onRefreshImportedCurrentStock}
                disabled={refreshingImportedCurrentStock}
                className="inline-flex items-center justify-center rounded-lg border border-gray-300 bg-white p-2 text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <svg
                  aria-hidden="true"
                  className={`h-5 w-5${refreshingImportedCurrentStock ? " animate-spin" : ""}`}
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M20 7v5h-5" />
                  <path d="M4 17v-5h5" />
                  <path d="M5.6 9a7 7 0 0 1 11.6-2L20 12" />
                  <path d="M18.4 15a7 7 0 0 1-11.6 2L4 12" />
                </svg>
              </button>
            )}
            <button
              type="button"
              onClick={downloadExcel}
              disabled={loading || Boolean(error)}
              className="inline-flex items-center gap-2 rounded-lg border border-green-700 bg-green-700 px-4 py-2 text-sm font-semibold text-white hover:bg-green-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <svg
                aria-hidden="true"
                className="h-4 w-4"
                viewBox="0 0 20 20"
                fill="currentColor"
              >
                <path d="M4 2.5A1.5 1.5 0 0 1 5.5 1h6.586L17 5.914V17.5a1.5 1.5 0 0 1-1.5 1.5h-10A1.5 1.5 0 0 1 4 17.5v-15ZM12 2.5V6h3.5L12 2.5ZM7 9a.75.75 0 0 0-.6 1.2L8.25 12.5 6.4 14.8a.75.75 0 1 0 1.2.9l1.6-2 1.6 2a.75.75 0 1 0 1.2-.9l-1.85-2.3L12 10.2a.75.75 0 1 0-1.2-.9l-1.6 2-1.6-2A.75.75 0 0 0 7 9Z" />
              </svg>
              Download Excel
            </button>
          </div>
        </div>
      )}
      {exportError && (
        <p role="alert" className="text-sm text-red-700">{exportError}</p>
      )}

      {error && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white shadow-sm">
        <table className="min-w-full divide-y divide-gray-200 text-left text-sm" aria-label="Lot Now Stock records">
          <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-500">
            <tr className="bg-yellow-100 text-gray-900">
              {tableColumns.map((column) => (
                <th
                  key={`subtotal-${column.name}`}
                  className={`whitespace-nowrap py-2 font-bold ${column.name === "index" ? "w-px px-2" : "px-4"}`}
                >
                  {column.name === "index"
                    ? "Subtotal"
                    : column.name === "godown_no"
                      ? (
                        <span className="text-xs font-medium text-gray-700">
                          As on: {asOnDate ? formatDateDdMmYy(asOnDate) : "—"}
                        </span>
                      )
                      : column.name === "no_of_elements"
                        ? formatStockAmount(elementsSubtotal)
                        : ""}
                </th>
              ))}
            </tr>
            <tr>
              {tableColumns.map((column) => (
                <th
                  key={column.name}
                  className={`whitespace-nowrap py-3 font-semibold ${column.name === "index" ? "w-px px-2" : "px-4"}`}
                >
                  {column.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {loading ? (
              <tr>
                <td colSpan={tableColumns.length} className="px-4 py-8 text-center text-gray-500">
                  Loading Lot Now Stock records...
                </td>
              </tr>
            ) : error ? (
              <tr>
                <td colSpan={tableColumns.length} className="px-4 py-8 text-center text-gray-500">
                  Lot Now Stock records could not be loaded.
                </td>
              </tr>
            ) : filteredRecords.length === 0 ? (
              <tr>
                <td colSpan={tableColumns.length} className="px-4 py-8 text-center text-gray-500">
                  No Lot Now Stock records match the selected filters.
                </td>
              </tr>
            ) : pagedRecords.map((record, rowIndex) => (
              <tr key={record.id} className="text-gray-700">
                {tableColumns.map((column) => {
                  const value = column.name === "index"
                    ? (page - 1) * PAGE_SIZE + rowIndex + 1
                    : column.name === "arrival_date"
                      ? record.arrival_date
                      : record[column.name];
                  const displayValue = column.name === "arrival_date"
                    ? formatDateDdMmYy(value) || "—"
                    : value === null || value === undefined || value === ""
                    ? "—"
                    : typeof value === "number"
                      ? formatStockAmount(value)
                      : String(value);
                  return (
                    <td
                      key={column.name}
                      className={`whitespace-nowrap py-3 ${column.name === "index" ? "w-px px-2" : "px-4"}`}
                    >
                      {displayValue}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-gray-500">
          Showing {filteredRecords.length === 0 ? 0 : `${firstRow}-${lastRow}`} of {filteredRecords.length}
        </p>
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => setPage((currentPage) => Math.max(1, currentPage - 1))}
            disabled={loading || page <= 1}
            className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Prev
          </button>
          <span className="whitespace-nowrap text-sm text-gray-600">Page {page} of {pageCount}</span>
          <button
            type="button"
            onClick={() => setPage((currentPage) => Math.min(pageCount, currentPage + 1))}
            disabled={loading || page >= pageCount}
            className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Next
          </button>
        </div>
      </div>
    </section>
  );
}
