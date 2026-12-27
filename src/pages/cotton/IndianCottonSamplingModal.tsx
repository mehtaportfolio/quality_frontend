import { useCallback, useEffect, useMemo, useState } from "react";
import * as XLSX from "xlsx";
import { API_BASE_URL } from "../../config";
import { formatDateDdMmYy } from "../../utils/dateFormat";

interface PendingSamplingBargain {
  bargainNo: string;
  arrivalDate: string | null;
  category: string;
  categoryType: string;
  godown: string;
}

interface SamplingCategoryFilter {
  category: string;
  categoryType: string;
}

type SamplingSortColumn = "index" | "bargainNo" | "arrivalDate" | "category" | "categoryType" | "sampled";

export default function IndianCottonSamplingModal({
  categoryFilter,
  cropYear,
  mode,
  onClose,
  onMarked,
}: {
  categoryFilter: SamplingCategoryFilter | null;
  cropYear: string;
  mode: "pending" | "completed";
  onClose: () => void;
  onMarked: () => void;
}) {
  const [bargains, setBargains] = useState<PendingSamplingBargain[]>([]);
  const [loading, setLoading] = useState(true);
  const [markingBargainNo, setMarkingBargainNo] = useState<string | null>(null);
  const [sortColumn, setSortColumn] = useState<SamplingSortColumn | null>(null);
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const sortedBargains = useMemo(() => {
    const indexedBargains = bargains.map((bargain, index) => ({ bargain, index }));
    if (!sortColumn) return indexedBargains;

    return indexedBargains.sort((left, right) => {
      if (sortColumn === "index") {
        return (sortDirection === "asc" ? 1 : -1) * (left.index - right.index);
      }

      let comparison = 0;
      if (sortColumn === "sampled") {
        const leftStatus = markingBargainNo === left.bargain.bargainNo ? "Saving" : mode === "completed" ? "Done" : "No";
        const rightStatus = markingBargainNo === right.bargain.bargainNo ? "Saving" : mode === "completed" ? "Done" : "No";
        comparison = leftStatus.localeCompare(rightStatus);
      } else {
        const leftValue = left.bargain[sortColumn];
        const rightValue = right.bargain[sortColumn];
        if (sortColumn === "arrivalDate" && (!leftValue || !rightValue)) {
          if (!leftValue && rightValue) return 1;
          if (leftValue && !rightValue) return -1;
        }
        comparison = String(leftValue ?? "").localeCompare(String(rightValue ?? ""), undefined, {
          numeric: sortColumn === "bargainNo",
          sensitivity: "base",
        });
      }

      return comparison === 0
        ? left.index - right.index
        : (sortDirection === "asc" ? 1 : -1) * comparison;
    });
  }, [bargains, markingBargainNo, mode, sortColumn, sortDirection]);

  const loadBargains = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const query = new URLSearchParams();
      if (cropYear) query.set("year", cropYear);
      const queryString = query.toString();
      const response = await fetch(
        `${API_BASE_URL}/api/cotton/lot-sampling/${mode}${queryString ? `?${queryString}` : ""}`,
      );
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.error || `Failed to load ${mode} sampling bargains.`);
      }
      const pendingBargains: PendingSamplingBargain[] = result.data;
      setBargains(
        categoryFilter
          ? pendingBargains.filter(
              (bargain) =>
                bargain.category === categoryFilter.category &&
                bargain.categoryType === categoryFilter.categoryType
            )
          : pendingBargains
      );
    } catch (loadError) {
      console.error("Failed to load pending sampling bargains:", loadError);
      setError(loadError instanceof Error ? loadError.message : `Failed to load ${mode} sampling bargains.`);
    } finally {
      setLoading(false);
    }
  }, [categoryFilter, cropYear, mode]);

  useEffect(() => {
    void loadBargains();
  }, [loadBargains]);

  const downloadExcel = () => {
    setError("");
    setMessage("");

    try {
      const rows = sortedBargains.map(({ bargain }, index) => ({
        Index: index + 1,
        BARGAINNO: bargain.bargainNo,
        "Arrival date": formatDateDdMmYy(bargain.arrivalDate) || "—",
        Category: bargain.category,
        "Category Type": bargain.categoryType,
        Godown: bargain.godown,
        Sampled: mode === "completed" ? "Done" : "No",
      }));
      const worksheet = XLSX.utils.json_to_sheet(rows, {
        header: ["Index", "BARGAINNO", "Arrival date", "Category", "Category Type", "Godown", "Sampled"],
      });
      const workbook = XLSX.utils.book_new();
      const samplingStatus = mode === "completed" ? "Completed" : "Pending";
      XLSX.utils.book_append_sheet(workbook, worksheet, `${samplingStatus} Sampling`);
      const categoryName = categoryFilter
        ? `_${categoryFilter.category}_${categoryFilter.categoryType}`.replace(/[^a-z0-9_-]+/gi, "_")
        : "";
      XLSX.writeFile(
        workbook,
        `indian_cotton_${samplingStatus.toLowerCase()}_sampling${categoryName}_${new Date().toISOString().slice(0, 10)}.xlsx`,
      );
      setMessage(`${samplingStatus} sampling list downloaded.`);
    } catch (downloadError) {
      console.error(`Failed to download ${mode} sampling list:`, downloadError);
      setError(downloadError instanceof Error ? downloadError.message : "Failed to download the Excel file.");
    }
  };

  const markSampled = async (bargainNo: string) => {
    setMarkingBargainNo(bargainNo);
    setError("");
    setMessage("");

    try {
      const response = await fetch(`${API_BASE_URL}/api/cotton/lot-sampling/mark`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bargainNo }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.error || "Failed to save sampling status.");
      }

      setBargains((current) => current.filter((bargain) => bargain.bargainNo !== bargainNo));
      setMessage(`Sampling marked done for ${bargainNo}.`);
      onMarked();
    } catch (saveError) {
      console.error("Failed to save cotton sampling status:", saveError);
      setError(saveError instanceof Error ? saveError.message : "Failed to save sampling status.");
    } finally {
      setMarkingBargainNo(null);
    }
  };

  const toggleSort = (column: SamplingSortColumn) => {
    if (sortColumn === column) {
      setSortDirection((current) => current === "asc" ? "desc" : "asc");
    } else {
      setSortColumn(column);
      setSortDirection("asc");
    }
  };

  const sortHeader = (column: SamplingSortColumn, label: string) => (
    <button
      type="button"
      onClick={() => toggleSort(column)}
      className="inline-flex items-center gap-1 font-bold hover:text-red-700 focus:outline-none focus:ring-2 focus:ring-red-300"
    >
      {label}
      <span aria-hidden="true" className="text-gray-500">
        {sortColumn === column ? (sortDirection === "asc" ? "↑" : "↓") : "↕"}
      </span>
    </button>
  );

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="sampling-list-title"
        className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-gray-100 bg-gray-50 p-5">
          <div>
            <h3 id="sampling-list-title" className="text-xl font-bold text-gray-800">
              {mode === "completed" ? "Completed Sampling" : "Pending Sampling"}
              {categoryFilter ? `: ${categoryFilter.category} (${categoryFilter.categoryType})` : ""}
            </h3>
            <p className="mt-1 text-xs text-gray-500">
              {mode === "completed"
                ? "Includes bargains marked as sampled or with HVI results."
                : "Tick a bargain to record that sampling is complete."}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-3">
            {mode === "completed" && (
              <button
                type="button"
                onClick={downloadExcel}
                disabled={loading || bargains.length === 0}
                className="rounded-lg bg-green-700 px-4 py-2 text-sm font-semibold text-white hover:bg-green-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Download Excel
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close pending sampling dialog"
              className="text-2xl leading-none text-gray-400 hover:text-gray-600"
            >
              &times;
            </button>
          </div>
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

        <div className="min-h-0 flex-1 overflow-auto p-5">
          {loading ? (
            <p className="py-8 text-center text-sm text-gray-500">Loading pending bargains...</p>
          ) : bargains.length > 0 ? (
            <table className="min-w-full border-separate border-spacing-0 text-left text-sm">
              <thead className="sticky top-0 bg-gray-100">
                <tr>
                  {([
                    ["index", "Index"],
                    ["bargainNo", "BARGAINNO"],
                    ["arrivalDate", "Arrival date"],
                    ["category", "Category"],
                    ["categoryType", "Category Type"],
                  ] as const).map(([column, label]) => (
                    <th
                      key={column}
                      aria-sort={sortColumn === column ? (sortDirection === "asc" ? "ascending" : "descending") : "none"}
                      className="whitespace-nowrap border-b border-gray-200 px-3 py-3 font-bold text-gray-700"
                    >
                      {sortHeader(column, label)}
                    </th>
                  ))}
                  <th
                    aria-sort={sortColumn === "sampled" ? (sortDirection === "asc" ? "ascending" : "descending") : "none"}
                    className="whitespace-nowrap border-b border-gray-200 px-3 py-3 text-center font-bold text-gray-700"
                  >
                    <span className="inline-flex justify-center">
                      {sortHeader("sampled", mode === "completed" ? "Status" : "Sampled")}
                    </span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {sortedBargains.map(({ bargain }, index) => {
                  const isSaving = markingBargainNo === bargain.bargainNo;
                  return (
                    <tr key={bargain.bargainNo} className="hover:bg-gray-50">
                      <td className="whitespace-nowrap border-b border-gray-100 px-3 py-3 text-gray-500">{index + 1}</td>
                      <td className="whitespace-nowrap border-b border-gray-100 px-3 py-3 font-semibold text-gray-800">
                        {bargain.bargainNo}
                      </td>
                      <td className="whitespace-nowrap border-b border-gray-100 px-3 py-3 text-gray-700">
                        {formatDateDdMmYy(bargain.arrivalDate) || "—"}
                      </td>
                      <td className="whitespace-nowrap border-b border-gray-100 px-3 py-3 text-gray-700">{bargain.category}</td>
                      <td className="whitespace-nowrap border-b border-gray-100 px-3 py-3 text-gray-700">{bargain.categoryType}</td>
                      <td className="border-b border-gray-100 px-3 py-3 text-center">
                        {mode === "completed" ? (
                          <span className="font-semibold text-green-700">Done</span>
                        ) : (
                          <input
                            type="checkbox"
                            checked={isSaving}
                            onChange={() => void markSampled(bargain.bargainNo)}
                            disabled={markingBargainNo !== null}
                            aria-label={`Mark BARGAINNO ${bargain.bargainNo} as sampled`}
                            className="h-5 w-5 cursor-pointer accent-green-600 disabled:cursor-wait"
                          />
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <p className="py-8 text-center text-sm text-gray-500">
              No {mode === "completed" ? "completed" : "pending"} sampling bargains.
            </p>
          )}
        </div>

        <div className="flex justify-between border-t border-gray-100 bg-gray-50 p-4">
          {mode === "pending" && (
            <button
              type="button"
              onClick={downloadExcel}
              disabled={loading || bargains.length === 0}
              className="rounded-lg bg-green-700 px-5 py-2 text-sm font-semibold text-white hover:bg-green-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Download Excel
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-5 py-2 text-sm font-semibold text-gray-600 hover:text-gray-800"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
