import { useCallback, useEffect, useMemo, useState } from "react";
import { API_BASE_URL } from "../../config";
import { formatIndianCottonCgValue } from "./indianCottonReportConfig";

const PARAMETER_COLUMNS = [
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
  "CG",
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
  "Afis Testing   Date",
] as const;

type ParameterColumn = typeof PARAMETER_COLUMNS[number];
type ParameterInputType = "number" | "text" | "date";

interface ParameterRecord {
  bargainNo: string;
  category: string;
  categoryType: string;
  values: Record<ParameterColumn, unknown>;
}

interface ParameterCategory {
  key: string;
  category: string;
  categoryType: string;
  records: ParameterRecord[];
}

const NUMERIC_COLUMNS = new Set<ParameterColumn>([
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

const FIELD_TYPES: Record<ParameterColumn, ParameterInputType> = Object.fromEntries(
  PARAMETER_COLUMNS.map((column) => [
    column,
    NUMERIC_COLUMNS.has(column) ? "number" : column.includes("Date") ? "date" : "text",
  ])
) as Record<ParameterColumn, ParameterInputType>;

const isBlank = (value: unknown) =>
  value === null || value === undefined || (typeof value === "string" && value.trim() === "");

const displayValue = (value: unknown, column: ParameterColumn) => {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (column === "CG") return formatIndianCottonCgValue(value);
  return value === null || value === undefined ? "" : String(value);
};

export default function IndianCottonParameterUpdateModal({
  onClose,
  onUpdated,
}: {
  onClose: () => void;
  onUpdated: () => void;
}) {
  const [records, setRecords] = useState<ParameterRecord[]>([]);
  const [selectedCategoryKey, setSelectedCategoryKey] = useState<string | null>(null);
  const [selectedParameters, setSelectedParameters] = useState<ParameterColumn[]>([]);
  const [drafts, setDrafts] = useState<Record<string, Partial<Record<ParameterColumn, string>>>>({});
  const [loading, setLoading] = useState(true);
  const [savingBargainNo, setSavingBargainNo] = useState<string | null>(null);
  const [filterOpen, setFilterOpen] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const loadRecords = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const response = await fetch(`${API_BASE_URL}/api/indian-cotton-results/parameters`);
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.error || "Failed to load Indian cotton parameters.");
      }
      setRecords(result.data);
    } catch (loadError) {
      console.error("Failed to load Indian cotton parameter records:", loadError);
      setError(loadError instanceof Error ? loadError.message : "Failed to load Indian cotton parameters.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRecords();
  }, [loadRecords]);

  const categories = useMemo(() => {
    const groups = new Map<string, ParameterCategory>();
    for (const record of records) {
      const key = JSON.stringify([record.category, record.categoryType]);
      const group = groups.get(key) ?? {
        key,
        category: record.category,
        categoryType: record.categoryType,
        records: [],
      };
      group.records.push(record);
      groups.set(key, group);
    }

    return [...groups.values()].sort((left, right) =>
      left.category.localeCompare(right.category) || left.categoryType.localeCompare(right.categoryType)
    );
  }, [records]);

  const selectedCategory = categories.find((category) => category.key === selectedCategoryKey) ?? null;
  const availableParameters = useMemo(
    () => selectedCategory
      ? PARAMETER_COLUMNS.filter((column) =>
        selectedCategory.records.some((record) => isBlank(record.values[column]))
      )
      : [],
    [selectedCategory]
  );
  const visibleParameters = selectedParameters.filter((column) => availableParameters.includes(column));

  const toggleParameter = (column: ParameterColumn) => {
    setSelectedParameters((current) =>
      current.includes(column) ? current.filter((value) => value !== column) : [...current, column]
    );
  };

  const saveRecord = async (record: ParameterRecord) => {
    const draft = drafts[record.bargainNo] ?? {};
    const changedEntries = Object.entries(draft).filter(([, value]) => value?.trim());
    if (changedEntries.length === 0) return;

    const values: Partial<Record<ParameterColumn, string | number>> = {};
    for (const [column, value] of changedEntries as Array<[ParameterColumn, string]>) {
      const inputType = FIELD_TYPES[column];
      if (inputType === "number") {
        const numericValue = Number(value.trim());
        if (!Number.isFinite(numericValue)) {
          setError(`${column} must be a valid number for BARGAINNO ${record.bargainNo}.`);
          return;
        }
        values[column] = numericValue;
      } else {
        values[column] = value.trim();
      }
    }

    setSavingBargainNo(record.bargainNo);
    setError("");
    setMessage("");

    try {
      const response = await fetch(
        `${API_BASE_URL}/api/indian-cotton-results/parameters/${encodeURIComponent(record.bargainNo)}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ values }),
        }
      );
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.error || "Failed to save parameter values.");
      }

      const updatedValues = { ...record.values, ...values };
      setRecords((current) =>
        current
          .map((item) => item.bargainNo === record.bargainNo ? { ...item, values: updatedValues } : item)
          .filter((item) => PARAMETER_COLUMNS.some((column) => isBlank(item.values[column])))
      );
      setDrafts((current) => {
        const next = { ...current };
        delete next[record.bargainNo];
        return next;
      });
      setMessage(`Saved parameter values for ${record.bargainNo}.`);
      onUpdated();
    } catch (saveError) {
      console.error("Failed to update Indian cotton parameters:", saveError);
      setError(saveError instanceof Error ? saveError.message : "Failed to save parameter values.");
    } finally {
      setSavingBargainNo(null);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-3 backdrop-blur-sm sm:p-5">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="indian-cotton-parameter-update-title"
        className={`flex max-h-[94vh] w-full flex-col overflow-hidden rounded-2xl bg-white shadow-2xl ${
          selectedCategory ? "max-w-7xl" : "max-w-2xl"
        }`}
      >
        <div className="flex items-center justify-between gap-3 border-b border-gray-100 bg-gray-50 p-5">
          <div className="flex min-w-0 items-center gap-3">
            {selectedCategory && (
              <button
                type="button"
                onClick={() => {
                  setSelectedCategoryKey(null);
                  setFilterOpen(false);
                  setError("");
                }}
                className="shrink-0 rounded-lg px-2 py-1 text-sm font-semibold text-gray-600 hover:bg-gray-200"
              >
                Back
              </button>
            )}
            <div className="min-w-0">
              <h3 id="indian-cotton-parameter-update-title" className="truncate text-lg font-bold text-gray-800">
                {selectedCategory
                  ? `${selectedCategory.category} (${selectedCategory.categoryType})`
                  : "Parameter wise update"}
              </h3>
              <p className="mt-1 text-xs text-gray-500">
                {selectedCategory
                  ? `${selectedCategory.records.length} bargains with blank parameters`
                  : "Select a category and type to update blank result parameters."}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close parameter update dialog"
            className="shrink-0 text-2xl leading-none text-gray-400 hover:text-gray-600"
          >
            &times;
          </button>
        </div>

        {(error || message) && (
          <div
            role={error ? "alert" : "status"}
            className={`mx-5 mt-4 rounded-lg border p-3 text-sm ${
              error ? "border-red-200 bg-red-50 text-red-700" : "border-green-200 bg-green-50 text-green-700"
            }`}
          >
            {error || message}
          </div>
        )}

        {selectedCategory ? (
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 p-4">
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setFilterOpen((open) => !open)}
                  aria-expanded={filterOpen}
                  className="flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50"
                >
                  Filter Parameters
                  <span className="rounded-full bg-red-50 px-2 py-0.5 text-xs text-red-700">
                    {visibleParameters.length}
                  </span>
                  <svg className="h-4 w-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                    <path fillRule="evenodd" d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.09 1.032l-4.25 4.5a.75.75 0 01-1.09 0l-4.25-4.5a.75.75 0 01.02-1.06z" clipRule="evenodd" />
                  </svg>
                </button>
                {filterOpen && (
                  <div className="absolute left-0 top-full z-20 mt-2 max-h-80 w-72 overflow-y-auto rounded-xl border border-gray-200 bg-white p-3 shadow-xl">
                    <div className="mb-2 flex justify-between border-b border-gray-100 pb-2">
                      <button
                        type="button"
                        onClick={() => setSelectedParameters(availableParameters)}
                        className="text-xs font-semibold text-red-700 hover:underline"
                      >
                        Select all
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedParameters([])}
                        className="text-xs font-semibold text-gray-500 hover:underline"
                      >
                        Clear
                      </button>
                    </div>
                    <div className="space-y-1">
                      {availableParameters.map((column) => (
                        <label key={column} className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm text-gray-700 hover:bg-gray-50">
                          <input
                            type="checkbox"
                            checked={visibleParameters.includes(column)}
                            onChange={() => toggleParameter(column)}
                            className="h-4 w-4 accent-red-700"
                          />
                          {column}
                        </label>
                      ))}
                    </div>
                  </div>
                )}
              </div>
              <p className="text-xs text-gray-500">Blank cells are editable; populated values are read-only.</p>
            </div>

            <div className="min-h-0 flex-1 overflow-auto">
              {loading ? (
                <p className="p-8 text-center text-sm text-gray-500">Loading bargain results...</p>
              ) : selectedCategory.records.length > 0 ? (
                visibleParameters.length > 0 ? (
                  <table className="min-w-full border-separate border-spacing-0 text-left text-sm">
                    <thead className="sticky top-0 z-10 bg-gray-100">
                      <tr>
                        <th className="whitespace-nowrap border-b border-gray-200 px-3 py-3 font-bold text-gray-700">Index</th>
                        <th className="whitespace-nowrap border-b border-gray-200 px-3 py-3 font-bold text-gray-700">BARGAINNO</th>
                        {visibleParameters.map((column) => (
                          <th key={column} className="min-w-40 whitespace-nowrap border-b border-gray-200 px-3 py-3 font-bold text-gray-700">
                            {column}
                          </th>
                        ))}
                        <th className="sticky right-0 border-b border-gray-200 bg-gray-100 px-3 py-3 text-right font-bold text-gray-700">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedCategory.records.map((record, index) => {
                        const draft = drafts[record.bargainNo] ?? {};
                        const hasDraft = Object.values(draft).some((value) => Boolean(value?.trim()));
                        const isSaving = savingBargainNo === record.bargainNo;

                        return (
                          <tr key={record.bargainNo} className="hover:bg-gray-50">
                            <td className="whitespace-nowrap border-b border-gray-100 px-3 py-3 text-gray-500">{index + 1}</td>
                            <td className="whitespace-nowrap border-b border-gray-100 px-3 py-3 font-semibold text-gray-800">
                              {record.bargainNo}
                            </td>
                            {visibleParameters.map((column) => {
                              const originalValue = record.values[column];
                              const blank = isBlank(originalValue);
                              return (
                                <td key={column} className="border-b border-gray-100 px-3 py-2">
                                  {blank ? (
                                    <input
                                      type={FIELD_TYPES[column]}
                                      step={FIELD_TYPES[column] === "number" ? "any" : undefined}
                                      value={draft[column] ?? ""}
                                      onChange={(event) => {
                                        const value = event.target.value;
                                        setDrafts((current) => ({
                                          ...current,
                                          [record.bargainNo]: {
                                            ...current[record.bargainNo],
                                            [column]: value,
                                          },
                                        }));
                                      }}
                                      disabled={isSaving}
                                      aria-label={`${column} for BARGAINNO ${record.bargainNo}`}
                                      className="w-36 rounded-md border border-gray-300 px-2 py-1.5 text-sm outline-none focus:border-red-500 focus:ring-2 focus:ring-red-100 disabled:bg-gray-100"
                                    />
                                  ) : (
                                    <span className="block min-w-24 px-2 py-1.5 text-gray-600">
                                      {displayValue(originalValue, column)}
                                    </span>
                                  )}
                                </td>
                              );
                            })}
                            <td className="sticky right-0 whitespace-nowrap border-b border-gray-100 bg-white px-3 py-2 text-right">
                              <button
                                type="button"
                                onClick={() => void saveRecord(record)}
                                disabled={!hasDraft || isSaving}
                                className="rounded-md bg-red-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-800 disabled:cursor-not-allowed disabled:bg-gray-300"
                              >
                                {isSaving ? "Saving..." : "Save"}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                ) : (
                  <p className="p-8 text-center text-sm text-gray-500">Select one or more parameters to show them in the table.</p>
                )
              ) : (
                <p className="p-8 text-center text-sm text-gray-500">No bargains with blank parameters in this category.</p>
              )}
            </div>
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
                    onClick={() => {
                      setSelectedCategoryKey(category.key);
                      setSelectedParameters(
                        PARAMETER_COLUMNS.filter((column) =>
                          category.records.some((record) => isBlank(record.values[column]))
                        )
                      );
                      setMessage("");
                    }}
                    className="rounded-xl border border-red-100 bg-white p-4 text-left transition hover:border-red-300 hover:bg-red-50"
                  >
                    <p className="text-xs font-bold uppercase tracking-wide text-red-600">{category.category}</p>
                    <div className="mt-1 flex items-center justify-between gap-2">
                      <span className="font-semibold text-gray-800">{category.categoryType}</span>
                      <span className="text-xs font-medium text-gray-500">
                        {category.records.length} {category.records.length === 1 ? "bargain" : "bargains"}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              <p className="py-8 text-center text-sm text-gray-500">No bargains have blank parameters.</p>
            )}
          </div>
        )}

        {!selectedCategory && (
          <div className="flex justify-end border-t border-gray-100 bg-gray-50 p-4">
            <button type="button" onClick={onClose} className="rounded-lg px-5 py-2 text-sm font-semibold text-gray-600 hover:text-gray-800">
              Close
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
