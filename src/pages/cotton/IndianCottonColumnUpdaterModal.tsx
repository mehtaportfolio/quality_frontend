import { useCallback, useEffect, useRef, useState, type ChangeEvent } from "react";
import * as XLSX from "xlsx";
import { API_BASE_URL } from "../../config";
import { formatIndianCottonCgValue } from "./indianCottonReportConfig";

const KEY_COLUMN = "BARGAINNO";
const ARRIVAL_DATE_COLUMN = "Arrival date";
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
const DATE_COLUMNS = new Set([ARRIVAL_DATE_COLUMN, "Testing Date", "Afis Testing   Date"]);
const isBlank = (value: unknown) =>
  value === null || value === undefined || (typeof value === "string" && value.trim() === "");

type ModalMessage = { text: string; type: "success" | "error" | "info" };
type ColumnUpdaterTemplateRecord = { bargainNo: string; values: Record<string, unknown> };

function isColumnUpdaterTemplateRecord(value: unknown): value is ColumnUpdaterTemplateRecord {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.bargainNo === "string" &&
    record.values !== null &&
    typeof record.values === "object" &&
    !Array.isArray(record.values)
  );
}

function normalizeDate(value: unknown, column: string, rowNumber: number) {
  let year: number;
  let month: number;
  let day: number;

  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    year = value.getUTCFullYear();
    month = value.getUTCMonth() + 1;
    day = value.getUTCDate();
  } else if (typeof value === "number") {
    const parsed = XLSX.SSF.parse_date_code(value);
    if (!parsed) throw new Error(`Row ${rowNumber}: "${column}" must be a valid date.`);
    year = parsed.y;
    month = parsed.m;
    day = parsed.d;
  } else {
    const text = String(value).trim();
    const ddMmYyMatch = /^(\d{1,2})-(\d{1,2})-(\d{2}|\d{4})$/.exec(text);
    const isoMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text);
    const match = ddMmYyMatch || isoMatch;
    if (!match) throw new Error(`Row ${rowNumber}: "${column}" must use dd-mm-yy format.`);
    if (ddMmYyMatch) {
      day = Number(ddMmYyMatch[1]);
      month = Number(ddMmYyMatch[2]);
      const yearText = ddMmYyMatch[3];
      year = yearText.length === 2 ? 2000 + Number(yearText) : Number(yearText);
    } else {
      year = Number(isoMatch![1]);
      month = Number(isoMatch![2]);
      day = Number(isoMatch![3]);
    }
  }

  const parsedDate = new Date(Date.UTC(year, month - 1, day));
  if (
    parsedDate.getUTCFullYear() !== year ||
    parsedDate.getUTCMonth() !== month - 1 ||
    parsedDate.getUTCDate() !== day
  ) {
    throw new Error(`Row ${rowNumber}: "${column}" must be a valid date.`);
  }
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export default function IndianCottonColumnUpdaterModal({
  onClose,
  onUploadSuccess,
}: {
  onClose: () => void;
  onUploadSuccess: () => void;
}) {
  const [columns, setColumns] = useState<string[]>([]);
  const [selectedColumns, setSelectedColumns] = useState<string[]>([]);
  const [templateColumns, setTemplateColumns] = useState<string[]>([]);
  const [loadingColumns, setLoadingColumns] = useState(true);
  const [isDownloading, setIsDownloading] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState<ModalMessage | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const selectableColumns = columns.filter((column) => column !== KEY_COLUMN);

  const loadColumns = useCallback(async () => {
    setLoadingColumns(true);
    setError("");
    try {
      const response = await fetch(`${API_BASE_URL}/api/indian-cotton-results/column-updater/columns`);
      const result = await response.json();
      if (!response.ok || !result.success || !Array.isArray(result.data)) {
        throw new Error(result.error || "Failed to load Indian Cotton Results columns.");
      }
      if (!result.data.includes(KEY_COLUMN)) {
        throw new Error("Indian Cotton Results columns are missing BARGAINNO.");
      }
      setColumns(result.data);
    } catch (loadError) {
      console.error("Failed to load Indian Cotton Results columns:", loadError);
      setError(loadError instanceof Error ? loadError.message : "Failed to load result columns.");
    } finally {
      setLoadingColumns(false);
    }
  }, []);

  useEffect(() => {
    void loadColumns();
  }, [loadColumns]);

  const toggleColumn = (column: string) => {
    setSelectedColumns((current) =>
      current.includes(column)
        ? current.filter((selected) => selected !== column)
        : [...current, column],
    );
  };

  const downloadTemplate = async () => {
    if (selectedColumns.length === 0) return;

    setIsDownloading(true);
    setMessage({ text: "Preparing the column updater template...", type: "info" });
    try {
      const response = await fetch(`${API_BASE_URL}/api/indian-cotton-results/column-updater/template`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ columns: selectedColumns }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.error || "Failed to prepare the column updater template.");
      }

      const requestedColumns = result.data?.columns;
      const records = result.data?.records;
      if (
        !Array.isArray(requestedColumns) ||
        requestedColumns.some((column: unknown) => typeof column !== "string") ||
        !Array.isArray(records) ||
        records.some((record: unknown) => !isColumnUpdaterTemplateRecord(record))
      ) {
        throw new Error("The template service returned invalid bargain or column data.");
      }
      if (records.length === 0) {
        setMessage({ text: "No bargains were found in Indian Cotton Results.", type: "info" });
        return;
      }

      const worksheetColumns = requestedColumns.includes(ARRIVAL_DATE_COLUMN)
        ? requestedColumns
        : [ARRIVAL_DATE_COLUMN, ...requestedColumns];
      const headers = [KEY_COLUMN, ...worksheetColumns];
      const templateRecords = records as ColumnUpdaterTemplateRecord[];
      const worksheet = XLSX.utils.aoa_to_sheet([
        headers,
        ...templateRecords.map((record) => [
          record.bargainNo,
          ...worksheetColumns.map((column) => column === "CG"
            ? formatIndianCottonCgValue(record.values[column])
            : record.values[column] ?? ""),
        ]),
      ]);
      const instructions = XLSX.utils.aoa_to_sheet([
        ["Indian Cotton Results Column Updater Instructions"],
        ["Keep BARGAINNO and all column headers unchanged."],
        ["Current values are included for every bargain. Edit selected columns as needed."],
        ["Arrival date is included for reference; it is updated only if selected under Columns to update."],
        ["Selected columns shared with Cotton Arrival are updated in both tables."],
        ["Blank cells are ignored; nonblank values replace the current values."],
        ["Enter dates in dd-mm-yy format (example: 26-12-26). Numeric fields must be numbers."],
      ]);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, "Column Updates");
      XLSX.utils.book_append_sheet(workbook, instructions, "Instructions");
      XLSX.writeFile(workbook, "indian_cotton_column_updater_template.xlsx");
      setTemplateColumns(requestedColumns);
      setMessage({ text: `Template downloaded with ${templateRecords.length} bargains.`, type: "success" });
    } catch (downloadError) {
      console.error("Indian cotton column updater template download failed:", downloadError);
      setMessage({
        text: downloadError instanceof Error ? downloadError.message : "Failed to download the template.",
        type: "error",
      });
    } finally {
      setIsDownloading(false);
    }
  };

  const handleUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (templateColumns.length === 0) {
      setMessage({ text: "Select columns and download a template before uploading.", type: "error" });
      event.target.value = "";
      return;
    }

    setIsUploading(true);
    setMessage({ text: "Validating the uploaded workbook...", type: "info" });
    let updated = 0;
    let unchanged = 0;
    let arrivalUpdated = 0;
    let arrivalRecordMissing = 0;

    try {
      const workbook = XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: true });
      const firstSheetName = workbook.SheetNames[0];
      if (!firstSheetName) throw new Error("The uploaded workbook has no worksheets.");

      const worksheet = workbook.Sheets[firstSheetName];
      const headerRows = XLSX.utils.sheet_to_json<unknown[]>(worksheet, { header: 1, blankrows: false });
      const headers = headerRows[0]?.map((header) => String(header ?? "")) ?? [];
      const worksheetColumns = templateColumns.includes(ARRIVAL_DATE_COLUMN)
        ? templateColumns
        : [ARRIVAL_DATE_COLUMN, ...templateColumns];
      const expectedHeaders = [KEY_COLUMN, ...worksheetColumns];
      if (new Set(headers).size !== headers.length || headers.join("\u0000") !== expectedHeaders.join("\u0000")) {
        throw new Error("The uploaded file must use the downloaded template's BARGAINNO and selected column headers.");
      }

      const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet, { defval: null });
      const populatedRows = rawRows.filter((row) =>
        !isBlank(row[KEY_COLUMN]) || templateColumns.some((column) => !isBlank(row[column]))
      );
      if (populatedRows.length === 0) {
        throw new Error("The uploaded file contains no bargain rows.");
      }

      const seenBargainNos = new Set<string>();
      const rows = populatedRows.map((row, index) => {
        const rowNumber = index + 2;
        const bargainNo = String(row[KEY_COLUMN] ?? "").trim();
        if (!bargainNo) throw new Error(`Row ${rowNumber}: BARGAINNO is required.`);
        if (seenBargainNos.has(bargainNo)) {
          throw new Error(`BARGAINNO "${bargainNo}" appears more than once in the uploaded file.`);
        }
        seenBargainNos.add(bargainNo);

        const normalized: Record<string, string | number> = { [KEY_COLUMN]: bargainNo };
        for (const column of templateColumns) {
          const value = row[column];
          if (isBlank(value)) continue;

          if (DATE_COLUMNS.has(column)) {
            normalized[column] = normalizeDate(value, column, rowNumber);
          } else if (NUMERIC_COLUMNS.has(column)) {
            const numericValue = typeof value === "number" ? value : Number(String(value).trim());
            if (!Number.isFinite(numericValue) || (column === "Sno" && !Number.isInteger(numericValue))) {
              throw new Error(`Row ${rowNumber}: "${column}" must contain a valid number.`);
            }
            normalized[column] = numericValue;
          } else {
            normalized[column] = String(value).trim();
          }
        }
        return normalized;
      });

      const batchSize = 100;
      const totalBatches = Math.ceil(rows.length / batchSize);
      let uploadedRows = 0;
      setMessage({ text: `Upload progress: 0% (0 of ${rows.length} bargains).`, type: "info" });

      for (let offset = 0; offset < rows.length; offset += batchSize) {
        const batch = rows.slice(offset, offset + batchSize);
        const batchNumber = Math.floor(offset / batchSize) + 1;
        setMessage({
          text: `Uploading batch ${batchNumber} of ${totalBatches} · ${Math.round((uploadedRows / rows.length) * 100)}% complete.`,
          type: "info",
        });
        const response = await fetch(`${API_BASE_URL}/api/indian-cotton-results/column-updater/upload`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ columns: templateColumns, rows: batch }),
        });
        const result = await response.json();
        if (!response.ok || !result.success) {
          throw new Error(result.error || "Failed to upload column updates.");
        }
        updated += result.updated;
        unchanged += result.unchanged;
        arrivalUpdated += result.arrivalUpdated ?? 0;
        arrivalRecordMissing += result.arrivalRecordMissing ?? 0;
        uploadedRows += batch.length;
        setMessage({
          text: `Upload progress: ${Math.round((uploadedRows / rows.length) * 100)}% (${uploadedRows} of ${rows.length} bargains).`,
          type: "info",
        });
      }

      setMessage({
        text: `Updated ${updated} bargains and synced ${arrivalUpdated} Cotton Arrival rows. ` +
          `${arrivalRecordMissing} bargains had no Cotton Arrival row to sync. ` +
          `${unchanged} bargains had no values to update.`,
        type: "success",
      });
      onUploadSuccess();
    } catch (uploadError) {
      console.error("Indian cotton column updater upload failed:", uploadError);
      const detail = uploadError instanceof Error ? uploadError.message : "Failed to upload column updates.";
      setMessage({
        text: updated > 0
          ? `Upload stopped after updating ${updated} bargains and syncing ${arrivalUpdated} Cotton Arrival rows. ${detail}`
          : detail,
        type: "error",
      });
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const busy = loadingColumns || isDownloading || isUploading;

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="indian-cotton-column-updater-title"
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-gray-100 bg-gray-50 p-5">
          <div>
            <h3 id="indian-cotton-column-updater-title" className="text-xl font-bold text-gray-800">
              Indian Cotton Column Updater
            </h3>
            <p className="mt-1 text-sm text-gray-500">
              Choose columns, download current values for every bargain, then upload your changes. Shared fields are updated in Cotton Arrival too.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="Close column updater"
            className="text-2xl leading-none text-gray-400 hover:text-gray-600 disabled:opacity-50"
          >
            &times;
          </button>
        </div>

        {message && (
          <div
            role={message.type === "error" ? "alert" : "status"}
            className={`mx-5 mt-4 rounded-lg border p-3 text-sm ${
              message.type === "success"
                ? "border-green-200 bg-green-50 text-green-700"
                : message.type === "error"
                  ? "border-red-200 bg-red-50 text-red-700"
                  : "border-blue-200 bg-blue-50 text-blue-700"
            }`}
          >
            {message.text}
          </div>
        )}
        {error && (
          <div role="alert" className="mx-5 mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {error}
            <button type="button" onClick={() => void loadColumns()} className="ml-2 font-semibold underline">
              Retry
            </button>
          </div>
        )}

        <div className="min-h-0 flex-1 space-y-4 overflow-auto p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-bold text-gray-800">Columns to update</p>
            <div className="flex gap-3 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setSelectedColumns(selectableColumns)}
                disabled={busy || selectableColumns.length === 0}
                className="text-red-700 hover:underline disabled:text-gray-400"
              >
                Select all
              </button>
              <button
                type="button"
                onClick={() => setSelectedColumns([])}
                disabled={busy || selectedColumns.length === 0}
                className="text-gray-600 hover:underline disabled:text-gray-400"
              >
                Clear
              </button>
            </div>
          </div>

          {loadingColumns ? (
            <p className="py-8 text-center text-sm text-gray-500">Loading result columns...</p>
          ) : (
            <div className="max-h-64 overflow-y-auto rounded-lg border border-gray-200">
              <div className="flex items-center gap-3 border-b border-gray-100 bg-gray-50 px-3 py-2 text-sm">
                <input type="checkbox" checked disabled aria-label="BARGAINNO is always included" />
                <span className="font-semibold text-gray-800">{KEY_COLUMN}</span>
                <span className="text-xs text-gray-500">Required identifier</span>
              </div>
              <div className="grid gap-x-4 p-3 sm:grid-cols-2">
                {selectableColumns.map((column) => (
                  <label key={column} className="flex cursor-pointer items-center gap-2 py-1.5 text-sm text-gray-700">
                    <input
                      type="checkbox"
                      checked={selectedColumns.includes(column)}
                      onChange={() => toggleColumn(column)}
                      disabled={busy}
                      className="rounded border-gray-300 text-red-700 focus:ring-red-600"
                    />
                    <span>{column}</span>
                  </label>
                ))}
              </div>
              {selectableColumns.length === 0 && (
                <p className="p-4 text-sm text-gray-500">No updatable columns were found.</p>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => void downloadTemplate()}
            disabled={busy || selectedColumns.length === 0}
            className="w-full rounded-xl border-2 border-red-700 px-5 py-3 font-bold text-red-700 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isDownloading ? "Preparing Template..." : "Download Template"}
          </button>

          <label
            className={`flex items-center justify-center rounded-xl border-2 px-5 py-3 font-bold transition ${
              busy || templateColumns.length === 0
                ? "cursor-not-allowed border-gray-200 bg-gray-100 text-gray-400"
                : "cursor-pointer border-red-700 bg-red-700 text-white hover:bg-red-800"
            }`}
          >
            {isUploading ? "Uploading..." : "Choose Filled Template to Upload"}
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls"
              className="hidden"
              onChange={handleUpload}
              disabled={busy || templateColumns.length === 0}
            />
          </label>

          <p className="text-center text-xs text-gray-500">
            BARGAINNO and headers must remain unchanged. Blank cells are ignored; nonblank values replace the existing value.
          </p>
        </div>

        <div className="flex justify-end border-t border-gray-100 bg-gray-50 p-4">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="rounded-lg px-5 py-2 text-sm font-semibold text-gray-600 hover:text-gray-800 disabled:opacity-50"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
