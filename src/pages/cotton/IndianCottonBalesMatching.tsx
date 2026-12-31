import { useEffect, useRef, useState, type FormEvent } from "react";
import * as XLSX from "xlsx";
import { API_BASE_URL } from "../../config";

const DATA_COLUMNS = [
  "PO CODE",
  "PO DATE",
  "MRN CODE",
  "MRN DATE",
  "INVOICE NO",
  "INVOICE DATE",
  "SUPPLIER",
  "VARIETY",
  "ITEM TYPE",
  "ITEM NAME",
  "INVOICE QTY",
  "INVOICE BALES",
  "quantity (kg)",
  "No of bales",
] as const;

const DISPLAY_COLUMNS = ["id", ...DATA_COLUMNS, "created_at"] as const;
const DATE_COLUMNS = new Set(["PO DATE", "MRN DATE", "INVOICE DATE"]);
const NUMERIC_COLUMNS = new Set(["INVOICE QTY", "INVOICE BALES", "quantity (kg)", "No of bales"]);

type WeightShortageField = (typeof DATA_COLUMNS)[number];
type SearchField = "PO CODE" | "INVOICE NO";
type WeightShortageRecord = Record<string, unknown> & { id: string };

interface BalesMismatchCategory {
  category: string;
  categoryType: string;
  checkedBargains: number;
  matchingBargains: number;
  mismatchedBargains: number;
  mismatches: Array<{
    bargainNo: string;
    unit: unknown;
    originalStock: number;
    noOfBales: number;
  }>;
  ignoredMismatches: Array<{
    bargainNo: string;
    unit: unknown;
    originalStock: number;
    noOfBales: number;
  }>;
}

interface BalesMismatchReport {
  categories: BalesMismatchCategory[];
  ignoredRows: number;
  skippedBargains: number;
  skippedRows: Array<Record<string, unknown> & { "Skip Reason": string }>;
  skippedBargainDetails: Array<{
    bargainNo: string;
    poCodes: string;
    weightShortageRowCount: number;
    totalNoOfBales: number | null;
    skipReason: string;
    resultMatches: number;
    matchingBargainNos: string;
    originalStock: string | number | null;
    category: string | null;
    categoryType: string | null;
  }>;
}

function toInputValue(column: string, value: unknown): string {
  if (value === null || value === undefined) return "";
  const text = String(value);
  return DATE_COLUMNS.has(column) ? text.slice(0, 10) : text;
}

function displayValue(value: unknown): string {
  return value === null || value === undefined || value === "" ? "—" : String(value);
}

interface WeightShortageSearchPage {
  data: WeightShortageRecord[];
  hasMore: boolean;
  nextOffset: number;
}

async function fetchWeightShortageSearchPage(
  field: SearchField,
  value: string,
  offset: number,
  signal?: AbortSignal,
): Promise<WeightShortageSearchPage> {
  const query = new URLSearchParams({ field, value, offset: String(offset), limit: "50" });
  const response = await fetch(`${API_BASE_URL}/api/weight-shortage-details/search?${query.toString()}`, { signal });
  const result = await response.json();
  if (!response.ok || !result.success || !Array.isArray(result.data)) {
    throw new Error(result.error || "Failed to search weight shortage records.");
  }
  return {
    data: result.data,
    hasMore: result.hasMore === true,
    nextOffset: Number(result.nextOffset) || offset + result.data.length,
  };
}

export default function IndianCottonBalesMatching({ onBack }: { onBack: () => void }) {
  const [searchOpen, setSearchOpen] = useState(false);
  const [mismatchOpen, setMismatchOpen] = useState(false);
  const [searchField, setSearchField] = useState<SearchField>("PO CODE");
  const [searchValue, setSearchValue] = useState("");
  const [records, setRecords] = useState<WeightShortageRecord[]>([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [hasMoreRecords, setHasMoreRecords] = useState(false);
  const [recordsOffset, setRecordsOffset] = useState(0);
  const [loadingSuggestions, setLoadingSuggestions] = useState(false);
  const [loadingMoreRecords, setLoadingMoreRecords] = useState(false);
  const [suggestionMode, setSuggestionMode] = useState(false);
  const searchQueryRef = useRef({ field: "PO CODE" as SearchField, value: "" });
  const [selectedRecord, setSelectedRecord] = useState<WeightShortageRecord | null>(null);
  const [formValues, setFormValues] = useState<Record<WeightShortageField, string>>(
    Object.fromEntries(DATA_COLUMNS.map((column) => [column, ""])) as Record<WeightShortageField, string>,
  );
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [mismatchReport, setMismatchReport] = useState<BalesMismatchReport | null>(null);
  const [loadingMismatch, setLoadingMismatch] = useState(false);
  const [syncingSuppliers, setSyncingSuppliers] = useState(false);
  const [mismatchError, setMismatchError] = useState("");
  const [selectedMismatchCategoryKey, setSelectedMismatchCategoryKey] = useState<string | null>(null);
  const [editingMismatchBargainNo, setEditingMismatchBargainNo] = useState<string | null>(null);
  const [mismatchOriginalStockInput, setMismatchOriginalStockInput] = useState("");
  const [savingMismatchBargainNo, setSavingMismatchBargainNo] = useState<string | null>(null);
  const [mismatchEditError, setMismatchEditError] = useState("");
  const [mismatchEditMessage, setMismatchEditMessage] = useState("");
  const [showIgnoredMismatches, setShowIgnoredMismatches] = useState(false);

  useEffect(() => {
    const value = searchValue.trim();
    if (!searchOpen || searchField !== "INVOICE NO" || !suggestionMode || !value) return;

    const controller = new AbortController();
    const timeoutId = window.setTimeout(async () => {
      setLoadingSuggestions(true);
      setError("");
      try {
        const page = await fetchWeightShortageSearchPage(searchField, value, 0, controller.signal);
        if (controller.signal.aborted) return;
        setRecords(page.data);
        setHasMoreRecords(page.hasMore);
        setRecordsOffset(page.nextOffset);
      } catch (suggestionError) {
        if (controller.signal.aborted) return;
        console.error("Invoice number suggestions failed:", suggestionError);
        setError(suggestionError instanceof Error ? suggestionError.message : "Failed to search invoice numbers.");
      } finally {
        if (!controller.signal.aborted) setLoadingSuggestions(false);
      }
    }, 250);

    return () => {
      window.clearTimeout(timeoutId);
      controller.abort();
    };
  }, [searchField, searchOpen, searchValue, suggestionMode]);

  const fetchMismatchReport = async (): Promise<BalesMismatchReport> => {
    const response = await fetch(`${API_BASE_URL}/api/weight-shortage-details/mismatches`);
    const result = await response.json();
    if (!response.ok || !result.success || !Array.isArray(result.categories)) {
      throw new Error(result.error || "Failed to load bales mismatch counts.");
    }
    return result;
  };

  const downloadSkippedMismatchData = () => {
    if (!mismatchReport) return;

    const workbook = XLSX.utils.book_new();
    if (mismatchReport.skippedRows.length > 0) {
      XLSX.utils.book_append_sheet(
        workbook,
        XLSX.utils.json_to_sheet(mismatchReport.skippedRows),
        "Skipped Rows",
      );
    }
    if (mismatchReport.skippedBargainDetails.length > 0) {
      const skippedBargainRows = mismatchReport.skippedBargainDetails.map((bargain) => ({
        BARGAINNO: bargain.bargainNo,
        "PO CODEs": bargain.poCodes,
        "Weight Shortage Row Count": bargain.weightShortageRowCount,
        "Total No of bales": bargain.totalNoOfBales,
        "Skip Reason": bargain.skipReason,
        "Matching Results Count": bargain.resultMatches,
        "Matching BARGAINNOs": bargain.matchingBargainNos,
        "Original Stock": bargain.originalStock,
        Category: bargain.category,
        "Category Type": bargain.categoryType,
      }));
      XLSX.utils.book_append_sheet(
        workbook,
        XLSX.utils.json_to_sheet(skippedBargainRows),
        "Skipped Bargains",
      );
    }

    XLSX.writeFile(
      workbook,
      `weight_shortage_mismatch_skipped_${new Date().toISOString().slice(0, 10)}.xlsx`,
    );
  };

  const openMismatchReport = async () => {
    setMismatchOpen(true);
    setLoadingMismatch(true);
    setMismatchError("");
    setMismatchReport(null);
    setError("");
    setMessage("");
    try {
      setMismatchReport(await fetchMismatchReport());
    } catch (mismatchLoadError) {
      console.error("Bales mismatch report load failed:", mismatchLoadError);
      setMismatchError(
        mismatchLoadError instanceof Error ? mismatchLoadError.message : "Failed to load bales mismatch counts.",
      );
    } finally {
      setLoadingMismatch(false);
    }
  };

  const saveMismatchOriginalStock = async (bargainNo: string) => {
    const originalStock = Number(mismatchOriginalStockInput.trim());
    if (mismatchOriginalStockInput.trim() === "" || !Number.isFinite(originalStock)) {
      setMismatchEditError("Enter a valid Original Stock number.");
      return;
    }

    setSavingMismatchBargainNo(bargainNo);
    setMismatchEditError("");
    setMismatchEditMessage("");
    try {
      const response = await fetch(
        `${API_BASE_URL}/api/weight-shortage-details/mismatches/${encodeURIComponent(bargainNo)}/original-stock`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ originalStock }),
        },
      );
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.error || "Failed to update Original Stock.");
      }

      setEditingMismatchBargainNo(null);
      setMismatchEditMessage("Original Stock updated in Indian Cotton Results and Cotton Arrival.");
      try {
        setMismatchReport(await fetchMismatchReport());
      } catch (refreshError) {
        console.error("Failed to refresh bales mismatch counts:", refreshError);
        setMismatchEditError("Original Stock was updated, but mismatch counts could not be refreshed.");
      }
    } catch (saveError) {
      console.error("Failed to update bargain Original Stock:", saveError);
      setMismatchEditError(saveError instanceof Error ? saveError.message : "Failed to update Original Stock.");
    } finally {
      setSavingMismatchBargainNo(null);
    }
  };

  const setMismatchIgnored = async (bargainNo: string, ignored: boolean) => {
    setSavingMismatchBargainNo(bargainNo);
    setMismatchEditError("");
    setMismatchEditMessage("");
    try {
      const response = await fetch(
        `${API_BASE_URL}/api/weight-shortage-details/mismatches/${encodeURIComponent(bargainNo)}/ignore`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ignored }),
        },
      );
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.error || "Failed to update ignored mismatch.");
      }

      setMismatchEditMessage(ignored ? "Mismatch ignored." : "Mismatch restored to active mismatches.");
      try {
        setMismatchReport(await fetchMismatchReport());
      } catch (refreshError) {
        console.error("Failed to refresh bales mismatch counts:", refreshError);
        setMismatchEditError("Ignore setting was updated, but mismatch counts could not be refreshed.");
      }
    } catch (ignoreError) {
      console.error("Failed to update ignored mismatch:", ignoreError);
      setMismatchEditError(ignoreError instanceof Error ? ignoreError.message : "Failed to update ignored mismatch.");
    } finally {
      setSavingMismatchBargainNo(null);
    }
  };

  const syncSuppliers = async () => {
    setSyncingSuppliers(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch(`${API_BASE_URL}/api/weight-shortage-details/sync-suppliers`, {
        method: "POST",
      });
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.error || "Failed to sync suppliers to Indian Cotton Results.");
      }

      setMessage(
        `Supplier sync complete: ${result.updatedBargains} bargain(s) updated; ` +
        `${result.alreadyFilledBargains} already had a supplier, ` +
        `${result.conflictingBargains} skipped due to conflicting suppliers, ` +
        `${result.missingResultBargains} without a Results match, ` +
        `${result.duplicateResultBargains} with duplicate Results rows, and ` +
        `${result.ignoredRows} source row(s) ignored for missing PO Code or Supplier.`,
      );
    } catch (syncError) {
      console.error("Supplier sync failed:", syncError);
      setError(syncError instanceof Error ? syncError.message : "Failed to sync suppliers.");
    } finally {
      setSyncingSuppliers(false);
    }
  };

  const selectedMismatchCategory = mismatchReport?.categories.find((category) =>
    JSON.stringify([category.category, category.categoryType]) === selectedMismatchCategoryKey,
  ) ?? null;
  const mismatchCategories = mismatchReport?.categories.filter((category) =>
    category.mismatchedBargains > 0 || category.ignoredMismatches.length > 0
  ) ?? [];

  const search = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = searchValue.trim();
    if (!value) {
      setError("Enter a PO Code or Invoice No.");
      return;
    }

    setLoading(true);
    setError("");
    setMessage("");
    setSuggestionMode(false);
    setLoadingSuggestions(false);
    setLoadingMoreRecords(false);
    setRecords([]);
    setSelectedRecord(null);
    setHasSearched(false);
    setHasMoreRecords(false);
    searchQueryRef.current = { field: searchField, value };
    try {
      const page = await fetchWeightShortageSearchPage(searchField, value, 0);
      setRecords(page.data);
      setHasMoreRecords(page.hasMore);
      setRecordsOffset(page.nextOffset);
      setHasSearched(true);
      if (page.data.length === 1) setSelectedRecord(page.data[0]);
    } catch (searchError) {
      console.error("Weight shortage search failed:", searchError);
      setError(searchError instanceof Error ? searchError.message : "Failed to search weight shortage records.");
    } finally {
      setLoading(false);
    }
  };

  const loadMoreSearchResults = async () => {
    if (!hasMoreRecords || loadingMoreRecords) return;
    const field = searchField;
    const value = searchValue.trim();
    const queryOffset = recordsOffset;
    setLoadingMoreRecords(true);
    setError("");
    try {
      const page = await fetchWeightShortageSearchPage(field, value, queryOffset);
      if (searchQueryRef.current.field !== field || searchQueryRef.current.value !== value) return;
      setRecords((current) => [...current, ...page.data]);
      setHasMoreRecords(page.hasMore);
      setRecordsOffset(page.nextOffset);
    } catch (searchError) {
      console.error("Loading more weight shortage search results failed:", searchError);
      setError(searchError instanceof Error ? searchError.message : "Failed to load more search results.");
    } finally {
      setLoadingMoreRecords(false);
    }
  };

  const selectSearchRecord = (record: WeightShortageRecord) => {
    setSuggestionMode(false);
    setLoadingSuggestions(false);
    setSelectedRecord(record);
    setEditing(false);
    setConfirmDelete(false);
    setError("");
    setMessage("");
  };

  const startEditing = () => {
    if (!selectedRecord) return;
    setFormValues(
      Object.fromEntries(DATA_COLUMNS.map((column) => [column, toInputValue(column, selectedRecord[column])])) as
        Record<WeightShortageField, string>,
    );
    setEditing(true);
    setConfirmDelete(false);
    setError("");
    setMessage("");
  };

  const saveChanges = async () => {
    if (!selectedRecord) return;
    const changedValues = Object.fromEntries(
      DATA_COLUMNS
        .filter((column) => formValues[column] !== toInputValue(column, selectedRecord[column]))
        .map((column) => {
          const value = formValues[column].trim();
          return [column, value === "" ? null : NUMERIC_COLUMNS.has(column) ? Number(value) : value];
        }),
    );
    if (Object.keys(changedValues).length === 0) {
      setEditing(false);
      setMessage("No changes to save.");
      return;
    }

    setSaving(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch(
        `${API_BASE_URL}/api/weight-shortage-details/${encodeURIComponent(selectedRecord.id)}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ values: changedValues }),
        },
      );
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.error || "Failed to update weight shortage record.");
      }

      setSelectedRecord(result.data);
      setRecords((current) => current.map((record) => record.id === result.data.id ? result.data : record));
      setFormValues(
        Object.fromEntries(DATA_COLUMNS.map((column) => [column, toInputValue(column, result.data[column])])) as
          Record<WeightShortageField, string>,
      );
      setEditing(false);
      setMessage("Weight shortage record updated.");
    } catch (saveError) {
      console.error("Weight shortage update failed:", saveError);
      setError(saveError instanceof Error ? saveError.message : "Failed to update weight shortage record.");
    } finally {
      setSaving(false);
    }
  };

  const deleteRecord = async () => {
    if (!selectedRecord) return;
    setDeleting(true);
    setError("");
    try {
      const response = await fetch(
        `${API_BASE_URL}/api/weight-shortage-details/${encodeURIComponent(selectedRecord.id)}`,
        { method: "DELETE" },
      );
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.error || "Failed to delete weight shortage record.");
      }

      setRecords((current) => current.filter((record) => record.id !== selectedRecord.id));
      setSelectedRecord(null);
      setEditing(false);
      setConfirmDelete(false);
      setMessage("Weight shortage record deleted.");
    } catch (deleteError) {
      console.error("Weight shortage delete failed:", deleteError);
      setError(deleteError instanceof Error ? deleteError.message : "Failed to delete weight shortage record.");
      setConfirmDelete(false);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <section className="space-y-5 rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-gray-800">Bales Matching</h2>
          <p className="mt-1 text-sm text-gray-500">Find weight shortage details and compare bargain bale counts.</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={syncSuppliers}
            disabled={syncingSuppliers}
            className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-semibold text-gray-700 transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {syncingSuppliers ? "Updating..." : "Supplier"}
          </button>
          <button
            type="button"
            onClick={onBack}
            className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-semibold text-gray-700 transition hover:bg-gray-50"
          >
            Back
          </button>
        </div>
      </div>

      {message && !selectedRecord && (
        <p role="status" className="rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">
          {message}
        </p>
      )}
      {error && !selectedRecord && (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </p>
      )}

      {!searchOpen && !mismatchOpen ? (
        <div className="grid max-w-3xl grid-cols-1 gap-4 md:grid-cols-2">
          <button
            type="button"
            onClick={() => {
              setSearchOpen(true);
              setMessage("");
              setError("");
            }}
            className="flex min-h-28 items-center justify-between gap-4 rounded-xl border border-cyan-100 bg-cyan-50 p-5 text-left transition hover:border-cyan-200 hover:bg-cyan-100"
          >
            <div>
              <p className="text-sm font-bold text-cyan-700">Find</p>
              <p className="mt-1 text-sm text-gray-600">Search by PO Code or Invoice No.</p>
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
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-4-4M8 11h6" />
            </svg>
          </button>
          <button
            type="button"
            onClick={() => void openMismatchReport()}
            className="flex min-h-28 items-center justify-between gap-4 rounded-xl border border-amber-100 bg-amber-50 p-5 text-left transition hover:border-amber-200 hover:bg-amber-100"
          >
            <div>
              <p className="text-sm font-bold text-amber-700">Mismatch</p>
              <p className="mt-1 text-sm text-gray-600">Compare weight shortage bale totals with Original Stock.</p>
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
              <path d="M12 3 2.8 19a1.2 1.2 0 0 0 1 1.8h16.4a1.2 1.2 0 0 0 1-1.8L12 3z" />
              <path d="M12 9v4M12 17h.01" />
            </svg>
          </button>
        </div>
      ) : mismatchOpen ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-lg font-bold text-gray-800">Bale Count Mismatches</h3>
              <p className="mt-1 text-sm text-gray-500">
                Weight Shortage totals compared with Original Stock in Indian Cotton Results.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setMismatchOpen(false)}
              className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50"
            >
              Back
            </button>
          </div>
          {mismatchError && (
            <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {mismatchError}
            </p>
          )}
          {loadingMismatch ? (
            <p className="py-8 text-center text-sm text-gray-500">Comparing weight shortage and result records...</p>
          ) : mismatchReport && (
            <>
              {(mismatchReport.skippedRows.length > 0 || mismatchReport.skippedBargainDetails.length > 0) && (
                <div className="flex flex-col gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-sm text-amber-800">
                    Skipped {mismatchReport.ignoredRows} weight shortage rows with an invalid PO Code or bale count,
                    and {mismatchReport.skippedBargains} bargains without a unique result and valid Original Stock.
                  </p>
                  <button
                    type="button"
                    onClick={downloadSkippedMismatchData}
                    className="shrink-0 rounded-lg bg-amber-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-amber-800"
                  >
                    Download Skipped Data (Excel)
                  </button>
                </div>
              )}
              {mismatchCategories.length > 0 ? (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {mismatchCategories.map((category) => (
                    <button
                      type="button"
                      key={JSON.stringify([category.category, category.categoryType])}
                      onClick={() => {
                        setSelectedMismatchCategoryKey(JSON.stringify([category.category, category.categoryType]));
                        setEditingMismatchBargainNo(null);
                        setShowIgnoredMismatches(false);
                        setMismatchEditError("");
                        setMismatchEditMessage("");
                      }}
                      className="rounded-xl border border-amber-100 bg-white p-5 text-left shadow-sm transition hover:border-amber-300 hover:bg-amber-50 focus:outline-none focus:ring-2 focus:ring-amber-300"
                    >
                      <p className="text-xs font-bold uppercase tracking-wide text-amber-700">
                        {category.category}
                      </p>
                      <h4 className="mt-1 text-lg font-bold text-gray-800">{category.categoryType}</h4>
                      <p className="mt-4 text-3xl font-bold text-red-700">
                        {category.mismatchedBargains.toLocaleString()}
                      </p>
                      <p className="text-sm font-semibold text-gray-600">mismatched bargains</p>
                      <p className="mt-2 text-xs text-gray-500">
                        {category.matchingBargains.toLocaleString()} matching of {category.checkedBargains.toLocaleString()} checked
                      </p>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="rounded-lg bg-gray-50 px-4 py-6 text-center text-sm text-gray-500">
                  {mismatchReport.categories.length > 0
                    ? "No bale mismatches were found."
                    : "No comparable weight shortage and Indian Cotton Results records were found."}
                </p>
              )}
            </>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <form onSubmit={(event) => void search(event)} className="flex flex-wrap items-end gap-3 rounded-xl border border-gray-200 bg-gray-50 p-4">
            <label className="min-w-48 flex-1">
              <span className="mb-1 block text-sm font-semibold text-gray-700">Search by</span>
              <select
                value={searchField}
                onChange={(event) => {
                  const field = event.target.value as SearchField;
                  setSearchField(field);
                  searchQueryRef.current = { field, value: searchValue.trim() };
                  setSuggestionMode(field === "INVOICE NO" && Boolean(searchValue.trim()));
                  setRecords([]);
                  setHasSearched(false);
                  setHasMoreRecords(false);
                  setLoadingSuggestions(false);
                  setLoadingMoreRecords(false);
                  setError("");
                }}
                className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700"
              >
                <option value="PO CODE">Bargain No</option>
                <option value="INVOICE NO">Invoice No</option>
              </select>
            </label>
            <label className="min-w-56 flex-[2]">
              <span className="mb-1 block text-sm font-semibold text-gray-700">
                {searchField === "PO CODE" ? "Bargain No" : "Invoice No"}
              </span>
              <input
                value={searchValue}
                onChange={(event) => {
                  const value = event.target.value;
                  searchQueryRef.current = { field: searchField, value: value.trim() };
                  setSearchValue(value);
                  setSuggestionMode(searchField === "INVOICE NO" && Boolean(value.trim()));
                  setRecords([]);
                  setHasSearched(false);
                  setHasMoreRecords(false);
                  setLoadingSuggestions(false);
                  setLoadingMoreRecords(false);
                  setError("");
                }}
                required
                className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700"
                placeholder={`Enter ${searchField === "PO CODE" ? "Bargain No" : "Invoice No"}`}
              />
            </label>
            <button
              type="submit"
              disabled={loading || !searchValue.trim()}
              className="rounded-lg bg-cyan-700 px-5 py-2 text-sm font-semibold text-white hover:bg-cyan-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading ? "Searching..." : "Search"}
            </button>
            <button
              type="button"
              onClick={() => {
                setSearchOpen(false);
                setSearchValue("");
                searchQueryRef.current = { field: searchField, value: "" };
                setSuggestionMode(false);
                setLoadingSuggestions(false);
                setLoadingMoreRecords(false);
                setRecords([]);
                setHasSearched(false);
                setHasMoreRecords(false);
                setError("");
                setMessage("");
              }}
              disabled={loading}
              className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-100 disabled:opacity-50"
            >
              Back
            </button>
          </form>

          {loadingSuggestions && (
            <p role="status" className="text-sm text-gray-500">Searching invoice suggestions...</p>
          )}
          {records.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-sm font-semibold text-gray-700">
                {searchField === "INVOICE NO" && !hasSearched ? "Invoice suggestions" : "Matching records"}
                {" "}({records.length}{hasMoreRecords ? "+" : ""})
              </h3>
              {records.map((record) => (
                <button
                  key={record.id}
                  type="button"
                  onClick={() => selectSearchRecord(record)}
                  className="flex w-full flex-wrap items-center justify-between gap-3 rounded-lg border border-gray-200 bg-white px-4 py-3 text-left hover:border-cyan-300 hover:bg-cyan-50"
                >
                  <span className="font-semibold text-gray-800">
                    {displayValue(record[searchField])}
                  </span>
                  <span className="text-sm text-gray-600">
                    {displayValue(record["PO CODE"])} · {displayValue(record["INVOICE NO"])}
                  </span>
                  <span className="text-xs text-gray-500">{displayValue(record.created_at)}</span>
                </button>
              ))}
              {hasMoreRecords && (
                <button
                  type="button"
                  onClick={() => void loadMoreSearchResults()}
                  disabled={loadingMoreRecords || loading}
                  className="w-full rounded-lg border border-cyan-200 px-4 py-2 text-sm font-semibold text-cyan-700 hover:bg-cyan-50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {loadingMoreRecords ? "Loading..." : "Load more"}
                </button>
              )}
            </div>
          )}
          {hasSearched && records.length === 0 && !loading && (
            <p className="rounded-lg bg-gray-50 px-4 py-5 text-center text-sm text-gray-500">
              No matching weight shortage records found.
            </p>
          )}
          {suggestionMode && searchField === "INVOICE NO" && searchValue.trim() &&
            !loadingSuggestions && records.length === 0 && !error && (
              <p className="rounded-lg bg-gray-50 px-4 py-5 text-center text-sm text-gray-500">
                No matching invoices found.
              </p>
            )}
        </div>
      )}

      {selectedMismatchCategory && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="bales-mismatch-details-title"
            className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between gap-4 border-b border-gray-100 bg-gray-50 p-5">
              <div>
                <h3 id="bales-mismatch-details-title" className="text-lg font-bold text-gray-800">
                  {selectedMismatchCategory.category} — {selectedMismatchCategory.categoryType}
                </h3>
                <p className="mt-1 text-sm text-gray-500">Bargains with different bale totals and Original Stock</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowIgnoredMismatches((showing) => !showing)}
                  className="rounded-lg border border-amber-200 px-3 py-2 text-sm font-semibold text-amber-800 hover:bg-amber-100"
                >
                  {showIgnoredMismatches
                    ? `Show active (${selectedMismatchCategory.mismatches.length})`
                    : `Show ignored (${selectedMismatchCategory.ignoredMismatches.length})`}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedMismatchCategoryKey(null);
                    setEditingMismatchBargainNo(null);
                    setMismatchEditError("");
                    setMismatchEditMessage("");
                  }}
                  aria-label="Close mismatch details"
                  className="rounded-lg p-2 text-gray-500 hover:bg-gray-200 hover:text-gray-800"
                >
                  <span aria-hidden="true" className="text-2xl leading-none">&times;</span>
                </button>
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-auto p-5">
              {mismatchEditError && (
                <p role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                  {mismatchEditError}
                </p>
              )}
              {mismatchEditMessage && (
                <p role="status" className="mb-4 rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-700">
                  {mismatchEditMessage}
                </p>
              )}
              {(showIgnoredMismatches
                ? selectedMismatchCategory.ignoredMismatches
                : selectedMismatchCategory.mismatches).length > 0 ? (
                <table className="w-full border-collapse text-left text-sm">
                  <thead className="bg-gray-100 text-gray-700">
                    <tr>
                      <th scope="col" className="border-b border-gray-200 px-3 py-2 font-semibold">BARGAINNO</th>
                      <th scope="col" className="border-b border-gray-200 px-3 py-2 font-semibold">Unit</th>
                      <th scope="col" className="border-b border-gray-200 px-3 py-2 font-semibold">Original Stock</th>
                      <th scope="col" className="border-b border-gray-200 px-3 py-2 font-semibold">No of bales</th>
                      <th scope="col" className="border-b border-gray-200 px-3 py-2 font-semibold">Ignore</th>
                      <th scope="col" className="border-b border-gray-200 px-3 py-2 font-semibold">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {(showIgnoredMismatches
                      ? selectedMismatchCategory.ignoredMismatches
                      : selectedMismatchCategory.mismatches).map((mismatch) => {
                      const rowEditing = editingMismatchBargainNo === mismatch.bargainNo;
                      const rowSaving = savingMismatchBargainNo === mismatch.bargainNo;
                      return (
                        <tr key={mismatch.bargainNo}>
                          <td className="whitespace-nowrap px-3 py-2 font-medium text-gray-800">{mismatch.bargainNo}</td>
                          <td className="px-3 py-2">{displayValue(mismatch.unit)}</td>
                          <td className="px-3 py-2">
                            {rowEditing ? (
                              <input
                                type="number"
                                step="any"
                                value={mismatchOriginalStockInput}
                                onChange={(event) => setMismatchOriginalStockInput(event.target.value)}
                                disabled={rowSaving}
                                aria-label={`Edit Original Stock for ${mismatch.bargainNo}`}
                                className="w-36 rounded-lg border border-gray-300 px-2.5 py-1.5 text-sm focus:border-red-500 focus:outline-none focus:ring-2 focus:ring-red-100 disabled:bg-gray-100"
                              />
                            ) : (
                              mismatch.originalStock.toLocaleString(undefined, { maximumFractionDigits: 2 })
                            )}
                          </td>
                          <td className="px-3 py-2">
                            {mismatch.noOfBales.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                          </td>
                          <td className="px-3 py-2">
                            <label className="inline-flex items-center gap-2">
                              <input
                                type="checkbox"
                                checked={showIgnoredMismatches}
                                onChange={(event) => void setMismatchIgnored(mismatch.bargainNo, event.target.checked)}
                                disabled={Boolean(savingMismatchBargainNo)}
                                aria-label={showIgnoredMismatches
                                  ? `Stop ignoring mismatch for ${mismatch.bargainNo}`
                                  : `Ignore mismatch for ${mismatch.bargainNo}`}
                                className="h-4 w-4 rounded border-gray-300 text-amber-700 focus:ring-amber-500 disabled:opacity-50"
                              />
                              <span className="text-xs text-gray-600">Ignore</span>
                            </label>
                          </td>
                          <td className="px-3 py-2">
                            {rowEditing ? (
                              <div className="flex gap-2">
                                <button
                                  type="button"
                                  onClick={() => void saveMismatchOriginalStock(mismatch.bargainNo)}
                                  disabled={Boolean(savingMismatchBargainNo)}
                                  className="rounded-lg bg-green-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-green-800 disabled:opacity-50"
                                >
                                  {rowSaving ? "Saving..." : "Save"}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingMismatchBargainNo(null)}
                                  disabled={Boolean(savingMismatchBargainNo)}
                                  className="rounded-lg border border-gray-300 px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingMismatchBargainNo(mismatch.bargainNo);
                                  setMismatchOriginalStockInput(String(mismatch.originalStock));
                                  setMismatchEditError("");
                                  setMismatchEditMessage("");
                                }}
                                disabled={Boolean(savingMismatchBargainNo)}
                                className="rounded-lg border border-blue-200 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-50 disabled:opacity-50"
                              >
                                Edit
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              ) : (
                <p className="rounded-lg bg-gray-50 px-4 py-6 text-center text-sm text-gray-500">
                  {showIgnoredMismatches
                    ? "No ignored mismatches in this category and type."
                    : "No mismatched bargains remain in this category and type."}
                </p>
              )}
            </div>
          </section>
        </div>
      )}

      {selectedRecord && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="weight-shortage-details-title"
            className="flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-xl bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between gap-4 border-b border-gray-100 bg-gray-50 p-5">
              <h3 id="weight-shortage-details-title" className="text-lg font-bold text-gray-800">
                Weight Shortage Details
              </h3>
              <div className="flex shrink-0 items-center gap-1">
                {!editing ? (
                  <button
                    type="button"
                    onClick={startEditing}
                    aria-label="Edit weight shortage details"
                    title="Edit"
                    className="rounded-lg p-2 text-blue-700 hover:bg-blue-50"
                  >
                    <svg aria-hidden="true" className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M12 20h9" />
                      <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z" />
                    </svg>
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => void saveChanges()}
                      disabled={saving}
                      className="rounded-lg bg-green-700 px-3 py-2 text-sm font-semibold text-white hover:bg-green-800 disabled:opacity-50"
                    >
                      {saving ? "Saving..." : "Save"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditing(false);
                        setError("");
                      }}
                      disabled={saving}
                      className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-100 disabled:opacity-50"
                    >
                      Cancel
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setConfirmDelete(true);
                    setError("");
                  }}
                  aria-label="Delete weight shortage details"
                  title="Delete"
                  className="rounded-lg p-2 text-red-700 hover:bg-red-50"
                >
                  <svg aria-hidden="true" className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M3 6h18" />
                    <path d="M8 6V4h8v2" />
                    <path d="m19 6-1 14H6L5 6" />
                    <path d="M10 11v5M14 11v5" />
                  </svg>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedRecord(null);
                    setConfirmDelete(false);
                    setEditing(false);
                    setError("");
                  }}
                  aria-label="Close weight shortage details"
                  className="rounded-lg p-2 text-gray-500 hover:bg-gray-200 hover:text-gray-800"
                >
                  <span aria-hidden="true" className="text-2xl leading-none">&times;</span>
                </button>
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {DISPLAY_COLUMNS.map((column) => (
                  <div key={column} className="min-w-0">
                    <label className="block">
                      <span className="mb-1 block truncate text-xs font-semibold text-gray-600" title={column}>
                        {column}
                      </span>
                      {editing && DATA_COLUMNS.includes(column as WeightShortageField) ? (
                        <input
                          type={DATE_COLUMNS.has(column) ? "date" : NUMERIC_COLUMNS.has(column) ? "number" : "text"}
                          step={NUMERIC_COLUMNS.has(column) ? "any" : undefined}
                          value={formValues[column as WeightShortageField] ?? ""}
                          onChange={(event) =>
                            setFormValues((current) => ({ ...current, [column]: event.target.value }))
                          }
                          disabled={saving || deleting}
                          className="w-full rounded-lg border border-gray-300 px-2.5 py-2 text-sm text-gray-800 focus:border-cyan-500 focus:outline-none focus:ring-2 focus:ring-cyan-100 disabled:bg-gray-100"
                        />
                      ) : (
                        <div className="min-h-10 break-words rounded-lg border border-gray-100 bg-gray-50 px-3 py-2 text-sm font-medium text-gray-800">
                          {displayValue(selectedRecord[column])}
                        </div>
                      )}
                    </label>
                  </div>
                ))}
              </div>

              {error && (
                <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                  {error}
                </p>
              )}
              {message && (
                <p role="status" className="mt-4 rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-700">
                  {message}
                </p>
              )}
              {confirmDelete && (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 p-4">
                  <p className="text-sm font-medium text-red-800">
                    Delete this weight shortage record? This cannot be undone.
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      disabled={deleting}
                      className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => void deleteRecord()}
                      disabled={deleting}
                      className="rounded-lg bg-red-700 px-3 py-2 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-50"
                    >
                      {deleting ? "Deleting..." : "Confirm delete"}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </section>
        </div>
      )}
    </section>
  );
}
