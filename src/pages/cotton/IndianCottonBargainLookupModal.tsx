import { useCallback, useEffect, useState, type FormEvent } from "react";
import { API_BASE_URL } from "../../config";
import { formatDateDdMmYy } from "../../utils/dateFormat";
import {
  formatIndianCottonCgValue,
  formatIndianCottonNumericValue,
} from "./indianCottonReportConfig";

type BargainDetails = Record<string, unknown>;
type BargainDeleteTarget = "cotton_arrival" | "indian-cotton-results" | "both";

const BARGAIN_DELETE_TARGETS: Array<{ value: BargainDeleteTarget; label: string }> = [
  { value: "cotton_arrival", label: "Cotton Arrival table" },
  { value: "indian-cotton-results", label: "Indian Cotton Results table" },
  { value: "both", label: "Both tables" },
];

const NUMERIC_COLUMNS = new Set([
  "Original Stock",
  "Stock",
  "Sno",
  "Kg/Bale",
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

const DATE_COLUMNS = new Set(["Arrival date", "Testing Date", "Afis Testing   Date"]);

function toInputValue(column: string, value: unknown): string {
  if (value === null || value === undefined) return "";
  if (column === "CG") return formatIndianCottonCgValue(value);
  const stringValue = String(value);
  return DATE_COLUMNS.has(column) ? formatDateDdMmYy(stringValue) : stringValue;
}

export default function IndianCottonBargainLookupModal({
  onClose,
  onDeleted,
  onUpdated,
  initialBargainNo,
  startInEditMode = false,
}: {
  onClose: () => void;
  onDeleted: () => void;
  onUpdated?: () => void;
  initialBargainNo?: string;
  startInEditMode?: boolean;
}) {
  const [bargainNoInput, setBargainNoInput] = useState("");
  const [bargainNo, setBargainNo] = useState("");
  const [details, setDetails] = useState<BargainDetails | null>(null);
  const [columns, setColumns] = useState<string[]>([]);
  const [formValues, setFormValues] = useState<Record<string, string>>({});
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<BargainDeleteTarget | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const loadBargainByNo = useCallback(async (requestedBargainNo: string, enterEditing = false) => {
    const trimmedBargainNo = requestedBargainNo.trim();
    if (!trimmedBargainNo) {
      setError("Enter a bargain number.");
      return;
    }

    setLoading(true);
    setError("");
    setMessage("");
    setDetails(null);
    setEditing(false);
    setConfirmDelete(false);
    setDeleteTarget(null);
    setBargainNoInput(trimmedBargainNo);
    try {
      const response = await fetch(
        `${API_BASE_URL}/api/indian-cotton-results/bargain/${encodeURIComponent(trimmedBargainNo)}`,
      );
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.error || "Failed to load bargain details.");
      }

      setDetails(result.data);
      setColumns(result.columns);
      setBargainNo(String(result.data.BARGAINNO));
      setFormValues(
        Object.fromEntries(result.columns.map((column: string) => [column, toInputValue(column, result.data[column])])),
      );
      setEditing(enterEditing);
    } catch (loadError) {
      console.error("Failed to load Indian cotton bargain details:", loadError);
      setError(loadError instanceof Error ? loadError.message : "Failed to load bargain details.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (initialBargainNo) void loadBargainByNo(initialBargainNo, startInEditMode);
  }, [initialBargainNo, loadBargainByNo, startInEditMode]);

  const loadBargain = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    await loadBargainByNo(bargainNoInput);
  };

  const saveChanges = async () => {
    if (!details) return;
    const changedValues = Object.fromEntries(
      columns
        .filter((column) => formValues[column] !== toInputValue(column, details[column]))
        .map((column) => [column, formValues[column] ?? ""]),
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
        `${API_BASE_URL}/api/indian-cotton-results/bargain/${encodeURIComponent(bargainNo)}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ values: changedValues }),
        },
      );
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.error || "Failed to update bargain details.");
      }
      setDetails(result.data);
      setBargainNo(String(result.data.BARGAINNO));
      setBargainNoInput(String(result.data.BARGAINNO));
      setFormValues(
        Object.fromEntries(columns.map((column) => [column, toInputValue(column, result.data[column])])),
      );
      setEditing(false);
      setMessage(
        result.arrivalRecordMissing
          ? "Bargain details updated in Indian Cotton Results. No matching Cotton Arrival row was found, so it was not updated."
          : result.arrivalUpdated
            ? "Bargain details updated in both Indian Cotton Results and Cotton Arrival."
            : "Bargain details updated in Indian Cotton Results.",
      );
      onUpdated?.();
    } catch (saveError) {
      console.error("Failed to update Indian cotton bargain:", saveError);
      setError(saveError instanceof Error ? saveError.message : "Failed to update bargain details.");
    } finally {
      setSaving(false);
    }
  };

  const deleteBargain = async () => {
    if (!deleteTarget) {
      setError("Choose which table to delete this bargain from.");
      return;
    }

    setDeleting(true);
    setError("");
    try {
      const response = await fetch(
        `${API_BASE_URL}/api/indian-cotton-results/bargain/${encodeURIComponent(bargainNo)}`,
        {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            tables: deleteTarget === "both"
              ? ["cotton_arrival", "indian-cotton-results"]
              : [deleteTarget],
          }),
        },
      );
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.error || "Failed to delete bargain.");
      }
      onDeleted();
      onClose();
    } catch (deleteError) {
      console.error("Failed to delete Indian cotton bargain:", deleteError);
      setError(deleteError instanceof Error ? deleteError.message : "Failed to delete bargain.");
      setConfirmDelete(false);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/50 p-3 backdrop-blur-sm">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="indian-cotton-bargain-title"
        className="flex max-h-[94vh] w-full max-w-7xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
      >
        <div className="flex items-start justify-between gap-4 border-b border-gray-100 bg-gray-50 p-5">
          <div>
            <h2 id="indian-cotton-bargain-title" className="text-xl font-bold text-gray-800">
              {details ? `Bargain Details: ${String(details.BARGAINNO ?? "")}` : "Find Bargain"}
            </h2>
            {!details && <p className="mt-1 text-sm text-gray-500">Enter a bargain number to view its details.</p>}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {details && !editing && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setFormValues(
                      Object.fromEntries(columns.map((column) => [column, toInputValue(column, details[column])])),
                    );
                    setEditing(true);
                    setError("");
                    setMessage("");
                  }}
                  aria-label="Edit bargain details"
                  title="Edit bargain details"
                  className="rounded-lg p-2 text-blue-700 hover:bg-blue-50"
                >
                  <svg aria-hidden="true" className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 20h9" />
                    <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z" />
                  </svg>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDeleteTarget(null);
                    setConfirmDelete(true);
                  }}
                  aria-label="Delete bargain"
                  title="Delete bargain"
                  className="rounded-lg p-2 text-red-700 hover:bg-red-50"
                >
                  <svg aria-hidden="true" className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M3 6h18" />
                    <path d="M8 6V4h8v2" />
                    <path d="m19 6-1 14H6L5 6" />
                    <path d="M10 11v5M14 11v5" />
                  </svg>
                </button>
              </>
            )}
            {details && editing && (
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
                    setFormValues(
                      Object.fromEntries(columns.map((column) => [column, toInputValue(column, details[column])])),
                    );
                    setEditing(false);
                    setError("");
                  }}
                  disabled={saving}
                  className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-100 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDeleteTarget(null);
                    setConfirmDelete(true);
                  }}
                  aria-label="Delete bargain"
                  title="Delete bargain"
                  className="rounded-lg p-2 text-red-700 hover:bg-red-50"
                >
                  <svg aria-hidden="true" className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M3 6h18" />
                    <path d="M8 6V4h8v2" />
                    <path d="m19 6-1 14H6L5 6" />
                    <path d="M10 11v5M14 11v5" />
                  </svg>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close bargain details"
              className="rounded-lg p-2 text-gray-500 hover:bg-gray-200 hover:text-gray-800"
            >
              <span aria-hidden="true" className="text-2xl leading-none">&times;</span>
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-5">
          {!details ? (
            <form onSubmit={(event) => void loadBargain(event)} className="max-w-xl">
              <label htmlFor="bargain-lookup-number" className="block text-sm font-semibold text-gray-700">
                Bargain No
              </label>
              <div className="mt-2 flex gap-2">
                <input
                  id="bargain-lookup-number"
                  value={bargainNoInput}
                  onChange={(event) => setBargainNoInput(event.target.value)}
                  autoFocus
                  className="min-w-0 flex-1 rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-red-500 focus:outline-none focus:ring-2 focus:ring-red-100"
                  placeholder="Enter BARGAINNO"
                />
                <button
                  type="submit"
                  disabled={loading || !bargainNoInput.trim()}
                  className="rounded-lg bg-red-700 px-5 py-2 text-sm font-semibold text-white hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {loading ? "Searching..." : "Apply"}
                </button>
              </div>
            </form>
          ) : editing ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {columns.map((column) => (
                <label key={column} className="min-w-0">
                  <span className="mb-1 block truncate text-xs font-semibold text-gray-600" title={column}>
                    {column}
                  </span>
                  <input
                    type={DATE_COLUMNS.has(column) ? "date" : NUMERIC_COLUMNS.has(column) ? "number" : "text"}
                    step={NUMERIC_COLUMNS.has(column) ? "any" : undefined}
                    value={formValues[column] ?? ""}
                    onChange={(event) => setFormValues((current) => ({ ...current, [column]: event.target.value }))}
                    className="w-full rounded-lg border border-gray-300 px-2.5 py-2 text-sm text-gray-800 focus:border-red-500 focus:outline-none focus:ring-2 focus:ring-red-100"
                  />
                </label>
              ))}
            </div>
          ) : (
            <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {columns.map((column) => {
                const value = details[column];
                return (
                  <div key={column} className="min-w-0 rounded-lg border border-gray-100 bg-gray-50 px-3 py-2.5">
                    <dt className="truncate text-[11px] font-semibold uppercase tracking-wide text-gray-500" title={column}>
                      {column}
                    </dt>
                    <dd className="mt-1 break-words text-sm font-medium text-gray-800">
                      {value === null || value === undefined || value === ""
                        ? "—"
                        : NUMERIC_COLUMNS.has(column)
                          ? formatIndianCottonNumericValue(value)
                          : column === "CG"
                            ? formatIndianCottonCgValue(value)
                          : String(value)}
                    </dd>
                  </div>
                );
              })}
            </dl>
          )}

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
            <div className="mt-4 space-y-4 rounded-lg border border-red-200 bg-red-50 p-4">
              <div>
                <p className="text-sm font-medium text-red-800">
                  Where should bargain {bargainNo} be deleted from? This cannot be undone.
                </p>
                <fieldset className="mt-3 space-y-2">
                  <legend className="sr-only">Choose tables to delete the bargain from</legend>
                  {BARGAIN_DELETE_TARGETS.map((option) => (
                    <label key={option.value} className="flex items-center gap-2 text-sm text-gray-800">
                      <input
                        type="radio"
                        name="bargain-delete-target"
                        value={option.value}
                        checked={deleteTarget === option.value}
                        onChange={() => setDeleteTarget(option.value)}
                        disabled={deleting}
                      />
                      {option.label}
                    </label>
                  ))}
                </fieldset>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setConfirmDelete(false);
                    setDeleteTarget(null);
                  }}
                  disabled={deleting}
                  className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void deleteBargain()}
                  disabled={deleting || !deleteTarget}
                  className="rounded-lg bg-red-700 px-3 py-2 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-50"
                >
                  {deleting ? "Deleting..." : "Delete"}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
