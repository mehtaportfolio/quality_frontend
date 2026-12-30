import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import * as XLSX from "xlsx";
import { API_BASE_URL } from "../../config";
import { formatDateDdMmYy } from "../../utils/dateFormat";

export type IndianCottonStatusKey = "pendingResults" | "trashMoisture" | "probeMoisture" | "afis";

type IndianCottonField =
  | "SCI"
  | "MIC"
  | "MIC CV%"
  | "LEN"
  | "UNF"
  | "SFI"
  | "STR"
  | "ELG"
  | "Rd"
  | "B"
  | "CG"
  | "TRASH%"
  | "MC"
  | "Probe Moisture"
  | "NEP CNT/G"
  | "NEP(UM)"
  | "SCN CNT/G"
  | "SCN(UM)"
  | "SFC(W)"
  | "UQL"
  | "L(N)"
  | "SFC(N)"
  | "FINE"
  | "IFC%"
  | "MAT RATIO"
  | "Afis Testing   Date";

interface PendingBargain {
  bargainNo: string;
  category: string;
  categoryType: string;
  arrivalDate: string | null;
  godownNo: string;
  missingFields: IndianCottonField[];
}

interface PendingCategory {
  key: string;
  category: string;
  categoryType: string;
  bargains: PendingBargain[];
}

const STATUS_TITLES: Record<IndianCottonStatusKey, string> = {
  pendingResults: "Pending Results",
  trashMoisture: "Trash & Moisture",
  probeMoisture: "Probe Moisture",
  afis: "AFIS",
};

const FIELD_TYPES: Record<IndianCottonField, "number" | "text" | "date"> = {
  SCI: "number",
  MIC: "number",
  "MIC CV%": "number",
  LEN: "number",
  UNF: "number",
  SFI: "number",
  STR: "number",
  ELG: "number",
  Rd: "number",
  B: "number",
  CG: "text",
  "TRASH%": "number",
  MC: "number",
  "Probe Moisture": "number",
  "NEP CNT/G": "number",
  "NEP(UM)": "number",
  "SCN CNT/G": "number",
  "SCN(UM)": "number",
  "SFC(W)": "number",
  UQL: "number",
  "L(N)": "number",
  "SFC(N)": "number",
  FINE: "number",
  "IFC%": "number",
  "MAT RATIO": "number",
  "Afis Testing   Date": "date",
};

export default function IndianCottonPendingModal({
  status,
  cropYear,
  onClose,
  onUpdated,
}: {
  status: IndianCottonStatusKey;
  cropYear: string;
  onClose: () => void;
  onUpdated: () => void;
}) {
  const [bargains, setBargains] = useState<PendingBargain[]>([]);
  const [selectedBargain, setSelectedBargain] = useState<PendingBargain | null>(null);
  const [selectedCategoryKey, setSelectedCategoryKey] = useState<string | null>(null);
  const [values, setValues] = useState<Partial<Record<IndianCottonField, string>>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const categories = useMemo(() => {
    const groups = new Map<string, PendingCategory>();
    for (const bargain of bargains) {
      const key = JSON.stringify([bargain.category, bargain.categoryType]);
      const group = groups.get(key) ?? {
        key,
        category: bargain.category,
        categoryType: bargain.categoryType,
        bargains: [],
      };
      group.bargains.push(bargain);
      groups.set(key, group);
    }

    return [...groups.values()].sort((left, right) =>
      left.category.localeCompare(right.category) || left.categoryType.localeCompare(right.categoryType)
    );
  }, [bargains]);

  const selectedCategory = categories.find((category) => category.key === selectedCategoryKey) ?? null;

  const downloadExcel = () => {
    const bargainsToExport = selectedCategory?.bargains ?? bargains;
    setError("");
    setMessage("");

    try {
      const rows = bargainsToExport.map((bargain, index) => ({
        Index: index + 1,
        BARGAINNO: bargain.bargainNo,
        Category: bargain.category,
        "Category Type": bargain.categoryType,
        "Arrival date": formatDateDdMmYy(bargain.arrivalDate),
        "Godown No.": bargain.godownNo,
        "Pending Fields": bargain.missingFields.join(", "),
        "Pending Field Count": bargain.missingFields.length,
      }));
      const worksheet = XLSX.utils.json_to_sheet(rows, {
        header: ["Index", "BARGAINNO", "Category", "Category Type", "Arrival date", "Godown No.", "Pending Fields", "Pending Field Count"],
      });
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, "Pending Results");
      const categoryName = selectedCategory
        ? `_${selectedCategory.category}_${selectedCategory.categoryType}`.replace(/[^a-z0-9_-]+/gi, "_")
        : "";
      XLSX.writeFile(
        workbook,
        `indian_cotton_${status}${categoryName}_${cropYear || new Date().toISOString().slice(0, 10)}.xlsx`,
      );
      setMessage(`Exported ${bargainsToExport.length} bargains to Excel.`);
    } catch (downloadError) {
      console.error("Failed to download Indian cotton pending results:", downloadError);
      setError(downloadError instanceof Error ? downloadError.message : "Failed to download the Excel file.");
    }
  };

  const loadBargains = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const query = new URLSearchParams();
      if (cropYear) query.set("year", cropYear);
      const queryString = query.toString();
      const response = await fetch(
        `${API_BASE_URL}/api/indian-cotton-results/pending/${status}${queryString ? `?${queryString}` : ""}`,
      );
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.error || "Failed to load pending bargains.");
      }
      setBargains(result.data);
    } catch (loadError) {
      console.error("Failed to load Indian cotton pending bargains:", loadError);
      setError(loadError instanceof Error ? loadError.message : "Failed to load pending bargains.");
    } finally {
      setLoading(false);
    }
  }, [cropYear, status]);

  useEffect(() => {
    void loadBargains();
  }, [loadBargains]);

  const openEntry = (bargain: PendingBargain) => {
    setSelectedBargain(bargain);
    setValues({});
    setMessage("");
    setError("");
  };

  const openCategory = (category: PendingCategory) => {
    setSelectedCategoryKey(category.key);
    setMessage("");
    setError("");
  };

  const saveValues = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedBargain) return;

    setSaving(true);
    setError("");
    setMessage("");

    try {
      const entries = selectedBargain.missingFields.map((field) => {
        const value = values[field]?.trim() ?? "";
        if (!value) throw new Error(`Enter a value for ${field}.`);
        return [field, FIELD_TYPES[field] === "number" ? Number(value) : value] as const;
      });

      const invalidNumber = entries.find(([field, value]) =>
        FIELD_TYPES[field] === "number" && (typeof value !== "number" || !Number.isFinite(value))
      );
      if (invalidNumber) throw new Error(`${invalidNumber[0]} must be a valid number.`);

      const response = await fetch(
        `${API_BASE_URL}/api/indian-cotton-results/pending/${status}/${encodeURIComponent(selectedBargain.bargainNo)}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ values: Object.fromEntries(entries) }),
        }
      );
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.error || "Failed to save the pending result.");
      }

      onUpdated();
      setSelectedBargain(null);
      setValues({});
      setMessage(`Results saved for ${selectedBargain.bargainNo}.`);
      await loadBargains();
    } catch (saveError) {
      console.error("Failed to save Indian cotton pending result:", saveError);
      setError(saveError instanceof Error ? saveError.message : "Failed to save the pending result.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="indian-cotton-pending-title"
        className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-gray-100 bg-gray-50 p-5">
          <div className="flex items-center gap-3">
            {(selectedBargain || selectedCategory) && (
              <button
                type="button"
                onClick={() => {
                  if (selectedBargain) {
                    setSelectedBargain(null);
                    setValues({});
                    setError("");
                  } else {
                    setSelectedCategoryKey(null);
                    setMessage("");
                  }
                }}
                disabled={saving}
                className="rounded-lg px-2 py-1 text-sm font-semibold text-gray-600 hover:bg-gray-200 disabled:opacity-50"
              >
                Back
              </button>
            )}
            <div>
              <h3 id="indian-cotton-pending-title" className="text-lg font-bold text-gray-800">
                {selectedBargain
                  ? "Enter Pending Results"
                  : selectedCategory
                    ? `${selectedCategory.category} (${selectedCategory.categoryType})`
                    : STATUS_TITLES[status]}
              </h3>
              {selectedBargain && (
                <p className="mt-1 text-xs font-medium text-gray-500">Bargain No: {selectedBargain.bargainNo}</p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Close dialog"
            className="text-2xl leading-none text-gray-400 hover:text-gray-600 disabled:opacity-50"
          >
            &times;
          </button>
        </div>

        {error && (
          <div role="alert" className="mx-5 mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {error}
          </div>
        )}
        {message && (
          <div role="status" className="mx-5 mt-4 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-700">
            {message}
          </div>
        )}

        {selectedBargain ? (
          <form onSubmit={saveValues} className="flex min-h-0 flex-1 flex-col">
            <div className="flex-1 space-y-4 overflow-y-auto p-5">
              {selectedBargain.missingFields.map((field) => (
                <label key={field} className="block">
                  <span className="mb-1.5 block text-sm font-semibold text-gray-700">{field}</span>
                  <input
                    type={FIELD_TYPES[field]}
                    step={FIELD_TYPES[field] === "number" ? "any" : undefined}
                    value={values[field] ?? ""}
                    onChange={(event) => setValues((current) => ({ ...current, [field]: event.target.value }))}
                    required
                    disabled={saving}
                    className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm outline-none transition focus:border-red-500 focus:ring-2 focus:ring-red-100 disabled:bg-gray-100"
                  />
                </label>
              ))}
            </div>
            <div className="flex justify-end gap-3 border-t border-gray-100 bg-gray-50 p-4">
              <button
                type="button"
                onClick={() => {
                  setSelectedBargain(null);
                  setValues({});
                  setError("");
                }}
                disabled={saving}
                className="rounded-lg bg-gray-200 px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-300 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-red-700 px-5 py-2 text-sm font-semibold text-white hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {saving ? "Saving..." : "Save Results"}
              </button>
            </div>
          </form>
        ) : selectedCategory ? (
          <div className="min-h-0 flex-1 overflow-y-auto p-5">
            {loading ? (
              <p className="py-8 text-center text-sm text-gray-500">Loading bargains...</p>
            ) : selectedCategory.bargains.length > 0 ? (
              <div className="space-y-2">
                {selectedCategory.bargains.map((bargain, index) => (
                  <button
                    key={bargain.bargainNo}
                    type="button"
                    onClick={() => openEntry(bargain)}
                    className="flex w-full items-center gap-4 rounded-xl border border-gray-200 bg-white p-4 text-left transition hover:border-red-200 hover:bg-red-50"
                  >
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-red-50 text-sm font-bold text-red-700">
                      {index + 1}
                    </span>
                    <span className="font-semibold text-gray-800">{bargain.bargainNo}</span>
                    <span className="ml-auto text-xs text-gray-500">
                      {bargain.missingFields.length} pending {bargain.missingFields.length === 1 ? "field" : "fields"}
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <p className="py-8 text-center text-sm text-gray-500">
                No pending bargains for this status.
              </p>
            )}
          </div>
        ) : (
          <div className="min-h-0 flex-1 overflow-y-auto p-5">
            {loading ? (
              <p className="py-8 text-center text-sm text-gray-500">Loading categories...</p>
            ) : categories.length > 0 ? (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {categories.map((category) => (
                  <button
                    key={category.key}
                    type="button"
                    onClick={() => openCategory(category)}
                    className="rounded-xl border border-red-100 bg-white p-4 text-left transition hover:border-red-300 hover:bg-red-50"
                  >
                    <p className="text-xs font-bold uppercase tracking-wide text-red-600">{category.category}</p>
                    <div className="mt-1 flex items-center justify-between gap-2">
                      <span className="font-semibold text-gray-800">{category.categoryType}</span>
                      <span className="text-xs font-medium text-gray-500">
                        {category.bargains.length} {category.bargains.length === 1 ? "bargain" : "bargains"}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              <p className="py-8 text-center text-sm text-gray-500">
                No pending categories for this status.
              </p>
            )}
          </div>
        )}

        {!selectedBargain && (
          <div className="flex justify-between border-t border-gray-100 bg-gray-50 p-4">
            <button
              type="button"
              onClick={downloadExcel}
              disabled={loading || (selectedCategory?.bargains.length ?? bargains.length) === 0}
              className="rounded-lg bg-green-700 px-5 py-2 text-sm font-semibold text-white hover:bg-green-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Download Excel
            </button>
            {!selectedCategory && (
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg px-5 py-2 text-sm font-semibold text-gray-600 hover:text-gray-800"
              >
                Close
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
