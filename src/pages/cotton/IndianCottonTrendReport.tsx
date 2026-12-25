import { useCallback, useEffect, useState } from "react";
import { API_BASE_URL } from "../../config";
import {
  ALL_INDIAN_COTTON_PARAMETER_COLUMNS,
  INDIAN_COTTON_PARAMETER_GROUPS,
  formatIndianCottonCgValue,
} from "./indianCottonReportConfig";

interface TrendReportRow {
  firstColumn: string;
  totalLots: number;
  totalBales: number;
  averages: Record<string, number | string | null>;
}

const REPORT_FILTERS = [
  { column: "Category", label: "Category" },
  { column: "Category Type", label: "Category Type" },
  { column: "Arrival date", label: "Date of Arrival" },
  { column: "STATION", label: "Station" },
  { column: "Remark 2", label: "Remark 2" },
] as const;

const FIRST_COLUMN_OPTIONS = [
  { value: "categoryType", label: "Category & Category Type" },
  { value: "BARGAINNO", label: "Bargain No" },
  { value: "STATION", label: "Station" },
  { value: "Remark 2", label: "Remark 2" },
  { value: "Godwn", label: "Godwn" },
] as const;

function MultiSelectDropdown({
  label,
  options,
  selectedValues,
  onChange,
}: {
  label: string;
  options: string[];
  selectedValues: string[];
  onChange: (values: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const matchingOptions = options.filter((option) => option.toLowerCase().includes(search.toLowerCase()));
  const visibleOptions = matchingOptions.slice(0, 100);

  const toggleOption = (option: string) => {
    onChange(
      selectedValues.includes(option)
        ? selectedValues.filter((value) => value !== option)
        : [...selectedValues, option],
    );
  };

  return (
    <div className="relative min-w-44">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
        className="flex w-full items-center justify-between gap-2 rounded-lg border border-gray-300 bg-white px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-50"
      >
        <span className="truncate">{label}{selectedValues.length > 0 ? ` (${selectedValues.length})` : ""}</span>
        <svg aria-hidden="true" className={`h-4 w-4 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} viewBox="0 0 20 20" fill="currentColor">
          <path fillRule="evenodd" d="M5.23 7.21a.75.75 0 0 1 1.06.02L10 11.168l3.71-3.938a.75.75 0 1 1 1.09 1.032l-4.25 4.51a.75.75 0 0 1-1.09 0l-4.25-4.51a.75.75 0 0 1 .02-1.06Z" clipRule="evenodd" />
        </svg>
      </button>
      {open && (
        <div className="absolute left-0 top-full z-30 mt-1 w-64 rounded-xl border border-gray-200 bg-white p-3 shadow-xl">
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="truncate text-xs font-semibold text-gray-700">{label}</p>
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
            aria-label={`Search ${label} values`}
            className="w-full rounded-lg border border-gray-300 px-2.5 py-2 text-xs"
          />
          <div className="mt-2 max-h-56 overflow-y-auto">
            {visibleOptions.map((option) => (
              <label key={option} className="flex cursor-pointer items-start gap-2 py-1.5 text-xs text-gray-700">
                <input
                  type="checkbox"
                  checked={selectedValues.includes(option)}
                  onChange={() => toggleOption(option)}
                  className="mt-0.5 rounded border-gray-300 text-red-700 focus:ring-red-600"
                />
                <span className="break-all">{option}</span>
              </label>
            ))}
            {matchingOptions.length === 0 && <p className="py-2 text-xs text-gray-500">No matching values.</p>}
            {matchingOptions.length > visibleOptions.length && (
              <p className="py-2 text-xs text-gray-500">Search to narrow the list of values.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function IndianCottonTrendReport({ onBack }: { onBack: () => void }) {
  const [filterOptions, setFilterOptions] = useState<Record<string, string[]>>({});
  const [selectedFilters, setSelectedFilters] = useState<Record<string, string[]>>({});
  const [selectedFirstColumn, setSelectedFirstColumn] = useState<string>("categoryType");
  const [selectedGroups, setSelectedGroups] = useState<string[]>(INDIAN_COTTON_PARAMETER_GROUPS.map((group) => group.key));
  const [selectedParameters, setSelectedParameters] = useState<string[]>(ALL_INDIAN_COTTON_PARAMETER_COLUMNS);
  const [sortBy, setSortBy] = useState<string | null>(null);
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");
  const [rows, setRows] = useState<TrendReportRow[]>([]);
  const [page, setPage] = useState(1);
  const [totalRows, setTotalRows] = useState(0);
  const [loadingOptions, setLoadingOptions] = useState(true);
  const [loadingRows, setLoadingRows] = useState(true);
  const [optionsError, setOptionsError] = useState("");
  const [rowsError, setRowsError] = useState("");
  const [retryCount, setRetryCount] = useState(0);
  const [selectedStations, setSelectedStations] = useState<string[]>([]);
  const [showStationMergeDialog, setShowStationMergeDialog] = useState(false);
  const [parentStation, setParentStation] = useState("");
  const [correctedStation, setCorrectedStation] = useState("");
  const [mergingStations, setMergingStations] = useState(false);
  const [stationMergeError, setStationMergeError] = useState("");
  const [stationMergeNotice, setStationMergeNotice] = useState("");
  const pageSize = 100;

  const availableParameterColumns: string[] = INDIAN_COTTON_PARAMETER_GROUPS
    .filter((group) => selectedGroups.includes(group.key))
    .flatMap((group) => group.columns);
  const visibleColumns = availableParameterColumns.filter((column) => selectedParameters.includes(column));

  const fetchFilterOptions = useCallback(async () => {
    setLoadingOptions(true);
    setOptionsError("");
    try {
      const response = await fetch(`${API_BASE_URL}/api/indian-cotton-results/report/filters`);
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.error || "Failed to load trend report filter values.");
      }
      setFilterOptions(result.data);
    } catch (error) {
      console.error("Failed to load Indian cotton trend report filters:", error);
      setOptionsError(error instanceof Error ? error.message : "Failed to load trend report filter values.");
    } finally {
      setLoadingOptions(false);
    }
  }, []);

  useEffect(() => {
    void fetchFilterOptions();
  }, [fetchFilterOptions]);

  useEffect(() => {
    let active = true;
    const fetchRows = async () => {
      setLoadingRows(true);
      setRowsError("");
      try {
        const query = new URLSearchParams({
          page: String(page),
          pageSize: String(pageSize),
          filters: JSON.stringify(selectedFilters),
          groupBy: selectedFirstColumn,
        });
        if (sortBy) {
          query.set("sortBy", sortBy);
          query.set("sortDirection", sortDirection);
        }
        const response = await fetch(`${API_BASE_URL}/api/indian-cotton-results/trend-report?${query.toString()}`);
        const result = await response.json();
        if (!response.ok || !result.success) {
          throw new Error(result.error || "Failed to load trend report.");
        }
        if (active) {
          setRows(result.data);
          setTotalRows(result.totalRows);
        }
      } catch (error) {
        console.error("Failed to load Indian cotton trend report:", error);
        if (active) setRowsError(error instanceof Error ? error.message : "Failed to load trend report.");
      } finally {
        if (active) setLoadingRows(false);
      }
    };
    void fetchRows();
    return () => {
      active = false;
    };
  }, [page, retryCount, selectedFilters, selectedFirstColumn, sortBy, sortDirection]);

  const changeFilter = (column: string, values: string[]) => {
    setPage(1);
    setSelectedStations([]);
    setSelectedFilters((current) => ({ ...current, [column]: values }));
  };

  const toggleStation = (station: string) => {
    setSelectedStations((current) =>
      current.includes(station)
        ? current.filter((value) => value !== station)
        : [...current, station],
    );
  };

  const mergeSelectedStations = async () => {
    const stationsToMerge = selectedStations.filter((station) => station !== parentStation);
    if (!parentStation || stationsToMerge.length === 0) return;

    setMergingStations(true);
    setStationMergeError("");
    setStationMergeNotice("");
    try {
      const response = await fetch(`${API_BASE_URL}/api/indian-cotton-results/station-merge`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stationValues: selectedStations, parentStation }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.error || "Failed to merge stations.");
      }

      setStationMergeNotice(
        `Merged ${stationsToMerge.length} station names into "${parentStation}" across ${result.updatedRows.toLocaleString()} result rows.`,
      );
      setSelectedStations([]);
      setParentStation("");
      setShowStationMergeDialog(false);
      setSelectedFilters((current) => {
        const stationFilters = current.STATION || [];
        if (!stationFilters.some((station) => stationsToMerge.includes(station))) return current;
        return {
          ...current,
          STATION: [
            ...new Set([
              ...stationFilters.filter((station) => !stationsToMerge.includes(station)),
              parentStation,
            ]),
          ],
        };
      });
      setRetryCount((current) => current + 1);
      void fetchFilterOptions();
    } catch (error) {
      console.error("Indian cotton station merge failed:", error);
      setStationMergeError(error instanceof Error ? error.message : "Failed to merge stations.");
    } finally {
      setMergingStations(false);
    }
  };

  const correctSelectedStation = async () => {
    const stationValue = selectedStations[0];
    const nextStation = correctedStation.trim();
    if (!stationValue || !nextStation || stationValue === nextStation) return;

    setMergingStations(true);
    setStationMergeError("");
    setStationMergeNotice("");
    try {
      const response = await fetch(`${API_BASE_URL}/api/indian-cotton-results/station-correct`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stationValue, correctedStation: nextStation }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.error || "Failed to correct station spelling.");
      }

      setStationMergeNotice(
        `Corrected "${stationValue}" to "${nextStation}" across ${result.updatedRows.toLocaleString()} result rows.`,
      );
      setSelectedStations([]);
      setCorrectedStation("");
      setShowStationMergeDialog(false);
      setSelectedFilters((current) => {
        const stationFilters = current.STATION || [];
        if (!stationFilters.includes(stationValue)) return current;
        return {
          ...current,
          STATION: [
            ...new Set([
              ...stationFilters.filter((station) => station !== stationValue),
              nextStation,
            ]),
          ],
        };
      });
      setRetryCount((current) => current + 1);
      void fetchFilterOptions();
    } catch (error) {
      console.error("Indian cotton station spelling correction failed:", error);
      setStationMergeError(error instanceof Error ? error.message : "Failed to correct station spelling.");
    } finally {
      setMergingStations(false);
    }
  };

  const changeGroups = (values: string[]) => {
    const previousAvailableColumns: string[] = INDIAN_COTTON_PARAMETER_GROUPS
      .filter((group) => selectedGroups.includes(group.key))
      .flatMap((group) => group.columns);
    const nextAvailableColumns: string[] = INDIAN_COTTON_PARAMETER_GROUPS
      .filter((group) => values.includes(group.key))
      .flatMap((group) => group.columns);

    setSelectedGroups(values);
    setSelectedParameters((current) => [
      ...current.filter((column) => nextAvailableColumns.includes(column)),
      ...nextAvailableColumns.filter((column) => !previousAvailableColumns.includes(column)),
    ]);
  };

  const firstColumnLabel = FIRST_COLUMN_OPTIONS.find((option) => option.value === selectedFirstColumn)?.label ?? selectedFirstColumn;
  const tableColumns = [
    { label: firstColumnLabel, sortKey: "firstColumn" },
    { label: "Total No. of Lots", sortKey: "totalLots" },
    { label: "Total Bales", sortKey: "totalBales" },
    ...visibleColumns.map((column) => ({
      label: column === "CG" ? "CG (most common)" : column,
      sortKey: column,
    })),
  ];

  const sortByColumn = (column: string) => {
    setPage(1);
    if (sortBy === column) {
      setSortDirection((direction) => direction === "asc" ? "desc" : "asc");
    } else {
      setSortBy(column);
      setSortDirection("asc");
    }
  };

  return (
    <section className="space-y-5 rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50"
          >
            Back
          </button>
          <div>
            <h2 className="text-xl font-bold text-gray-800">Trend Report</h2>
            <p className="mt-1 text-sm text-gray-500">Filter arrival lots and choose which parameter groups to show.</p>
          </div>
        </div>
        {loadingRows && <span className="text-sm text-gray-500">Loading results...</span>}
      </div>

      <div className="grid grid-cols-1 gap-4 rounded-xl border border-gray-200 bg-gray-50 p-4 xl:grid-cols-2">
        <div>
          <h3 className="mb-2 text-sm font-bold text-gray-700">Filters</h3>
          <div className="flex flex-wrap gap-2">
            {REPORT_FILTERS.map((filter) => (
              <MultiSelectDropdown
                key={filter.column}
                label={filter.label}
                options={filterOptions[filter.column] || []}
                selectedValues={selectedFilters[filter.column] || []}
                onChange={(values) => changeFilter(filter.column, values)}
              />
            ))}
          </div>
          {loadingOptions && <p className="mt-2 text-xs text-gray-500">Loading filter values...</p>}
          {optionsError && (
            <div role="alert" className="mt-2 flex items-center gap-3 text-sm text-red-700">
              <span>{optionsError}</span>
              <button type="button" onClick={() => void fetchFilterOptions()} className="font-semibold underline">Retry</button>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-start gap-4">
          <label className="min-w-52 flex-1">
            <span className="mb-2 block text-sm font-bold text-gray-700">First Column</span>
            <select
              value={selectedFirstColumn}
              onChange={(event) => {
                setSelectedFirstColumn(event.target.value);
                setPage(1);
                setSelectedStations([]);
              }}
              className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700"
            >
              {FIRST_COLUMN_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          </label>
          <div className="min-w-52 flex-1">
            <span className="mb-2 block text-sm font-bold text-gray-700">Parameter Groups</span>
            <MultiSelectDropdown
              label="Choose parameter groups"
              options={INDIAN_COTTON_PARAMETER_GROUPS.map((group) => group.label)}
              selectedValues={INDIAN_COTTON_PARAMETER_GROUPS.filter((group) => selectedGroups.includes(group.key)).map((group) => group.label)}
              onChange={(labels) => changeGroups(
                INDIAN_COTTON_PARAMETER_GROUPS.filter((group) => labels.includes(group.label)).map((group) => group.key),
              )}
            />
          </div>
          <div className="min-w-52 flex-1">
            <span className="mb-2 block text-sm font-bold text-gray-700">Parameters</span>
            <MultiSelectDropdown
              label={availableParameterColumns.length > 0 ? "Choose parameters" : "Select a parameter group first"}
              options={[...availableParameterColumns]}
              selectedValues={visibleColumns}
              onChange={setSelectedParameters}
            />
            <p className="mt-1 text-xs text-gray-500">
              {visibleColumns.length} of {availableParameterColumns.length} visible
            </p>
          </div>
        </div>
      </div>

      {rowsError && (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
          <span>{rowsError}</span>
          <button type="button" onClick={() => setRetryCount((current) => current + 1)} className="font-semibold underline">Retry</button>
        </div>
      )}

      {stationMergeNotice && (
        <p role="status" className="rounded-lg bg-green-50 px-4 py-3 text-sm text-green-700">
          {stationMergeNotice}
        </p>
      )}

      {selectedFirstColumn === "STATION" && selectedStations.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3">
          <span className="text-sm font-semibold text-amber-900">
            {selectedStations.length} station rows selected
          </span>
          <button
            type="button"
            onClick={() => {
              setParentStation("");
              setCorrectedStation(selectedStations.length === 1 ? selectedStations[0] : "");
              setStationMergeError("");
              setShowStationMergeDialog(true);
            }}
            disabled={loadingRows}
            className="rounded-lg bg-amber-700 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {selectedStations.length === 1 ? "Correct spelling" : "Merge selected stations"}
          </button>
        </div>
      )}

      <div className="max-h-[65vh] overflow-auto rounded-lg border border-gray-200">
        <table className="min-w-max border-collapse text-left text-xs">
          <thead className="sticky top-0 z-10 bg-gray-100 text-gray-700">
            <tr>
              <th scope="col" className="whitespace-nowrap border-b border-r border-gray-200 px-3 py-2 font-semibold">
                Index No.
              </th>
              {selectedFirstColumn === "STATION" && (
                <th scope="col" className="whitespace-nowrap border-b border-r border-gray-200 px-3 py-2 font-semibold">
                  Select
                </th>
              )}
              {tableColumns.map((column) => (
                <th
                  key={column.sortKey}
                  scope="col"
                  aria-sort={sortBy === column.sortKey ? (sortDirection === "asc" ? "ascending" : "descending") : "none"}
                  className="whitespace-nowrap border-b border-r border-gray-200 px-3 py-2 font-semibold"
                >
                  <button
                    type="button"
                    onClick={() => sortByColumn(column.sortKey)}
                    className="inline-flex items-center gap-1 text-left hover:text-red-700 focus:outline-none focus:ring-2 focus:ring-red-300"
                  >
                    {column.label}
                    <span aria-hidden="true" className="text-gray-500">
                      {sortBy === column.sortKey ? (sortDirection === "asc" ? "↑" : "↓") : "↕"}
                    </span>
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {rows.map((row, rowIndex) => {
              const isSelectedStation = selectedStations.includes(row.firstColumn);
              const isUnspecifiedStation = row.firstColumn === "Unspecified";
              return (
                <tr
                  key={`${row.firstColumn}-${rowIndex}`}
                  className={isSelectedStation ? "bg-amber-50" : "hover:bg-gray-50"}
                >
                  <td className="whitespace-nowrap border-r border-gray-100 px-3 py-2 text-gray-500">
                    {(page - 1) * pageSize + rowIndex + 1}
                  </td>
                  {selectedFirstColumn === "STATION" && (
                    <td className="border-r border-gray-100 px-3 py-2 text-center">
                      <input
                        type="checkbox"
                        checked={isSelectedStation}
                        onChange={() => toggleStation(row.firstColumn)}
                        disabled={loadingRows || isUnspecifiedStation}
                        aria-label={`Select station ${row.firstColumn} for spelling correction or merge`}
                        title={isUnspecifiedStation ? "Unspecified station cannot be changed." : undefined}
                        className="h-4 w-4 cursor-pointer accent-amber-700 disabled:cursor-not-allowed"
                      />
                    </td>
                  )}
                  <td className="whitespace-nowrap border-r border-gray-100 px-3 py-2 font-medium text-gray-800">
                    {row.firstColumn || "—"}
                  </td>
                  <td className="whitespace-nowrap border-r border-gray-100 px-3 py-2 font-semibold text-gray-800">
                    {row.totalLots.toLocaleString()}
                  </td>
                  <td className="whitespace-nowrap border-r border-gray-100 px-3 py-2 font-semibold text-gray-800">
                    {row.totalBales.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                  </td>
                  {visibleColumns.map((column) => {
                    const value = row.averages[column];
                    return (
                      <td key={column} className="whitespace-nowrap border-r border-gray-100 px-3 py-2 text-gray-700">
                        {value === null || value === undefined
                          ? "—"
                          : column === "CG"
                            ? formatIndianCottonCgValue(value)
                            : typeof value === "number" ? value.toFixed(2) : value}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
            {!loadingRows && !rowsError && rows.length === 0 && (
              <tr>
                <td
                  colSpan={Math.max(tableColumns.length + 1 + (selectedFirstColumn === "STATION" ? 1 : 0), 1)}
                  className="px-4 py-8 text-center text-sm text-gray-500"
                >
                  No matching lots found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {showStationMergeDialog && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="station-merge-title"
            className="w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-2xl"
          >
            <div className="border-b border-gray-100 bg-gray-50 p-5">
              <h3 id="station-merge-title" className="text-lg font-bold text-gray-800">
                {selectedStations.length === 1 ? "Correct station spelling" : "Merge stations"}
              </h3>
              <p className="mt-1 text-sm text-gray-600">
                {selectedStations.length === 1
                  ? "All Indian Cotton Results rows using this station name will be updated."
                  : "All Indian Cotton Results rows using the selected station names will be changed to the parent station."}
              </p>
            </div>
            <div className="space-y-4 p-5">
              <div>
                <p className="mb-2 text-sm font-semibold text-gray-700">Selected stations</p>
                <ul className="flex flex-wrap gap-2">
                  {selectedStations.map((station) => (
                    <li key={station} className="rounded-full bg-amber-50 px-3 py-1 text-sm text-amber-900">
                      {station}
                    </li>
                  ))}
                </ul>
              </div>
              {selectedStations.length === 1 ? (
                <label className="block">
                  <span className="mb-1 block text-sm font-semibold text-gray-700">Corrected station name</span>
                  <input
                    type="text"
                    value={correctedStation}
                    onChange={(event) => setCorrectedStation(event.target.value)}
                    disabled={mergingStations}
                    className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700"
                  />
                </label>
              ) : (
                <label className="block">
                  <span className="mb-1 block text-sm font-semibold text-gray-700">Parent station to keep</span>
                  <select
                    value={parentStation}
                    onChange={(event) => setParentStation(event.target.value)}
                    disabled={mergingStations}
                    className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700"
                  >
                    <option value="">Choose parent station</option>
                    {selectedStations.map((station) => (
                      <option key={station} value={station}>{station}</option>
                    ))}
                  </select>
                </label>
              )}
              {stationMergeError && (
                <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
                  {stationMergeError}
                </p>
              )}
            </div>
            <div className="flex justify-end gap-2 border-t border-gray-100 bg-gray-50 p-4">
              <button
                type="button"
                onClick={() => setShowStationMergeDialog(false)}
                disabled={mergingStations}
                className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-100 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  if (selectedStations.length === 1) void correctSelectedStation();
                  else void mergeSelectedStations();
                }}
                disabled={
                  mergingStations
                  || (selectedStations.length === 1
                    ? !correctedStation.trim() || correctedStation.trim() === selectedStations[0]
                    : !parentStation)
                }
                className="rounded-lg bg-amber-700 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {mergingStations
                  ? "Applying..."
                  : selectedStations.length === 1
                    ? "Update spelling"
                    : "Apply merge"}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <span className="text-gray-500">
          {totalRows === 0
            ? "No groups"
            : `Showing ${(page - 1) * pageSize + 1}-${Math.min(page * pageSize, totalRows)} of ${totalRows.toLocaleString()} groups`}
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
            disabled={page * pageSize >= totalRows || loadingRows}
            className="rounded-lg border border-gray-300 px-3 py-2 font-semibold text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Next
          </button>
        </div>
      </div>
    </section>
  );
}
