import { useRef, useState, type ChangeEvent } from "react";
import * as XLSX from "xlsx";
import { API_BASE_URL } from "../../config";

const COLUMNS = [
  "BARGAINNO",
  "Category",
  "Category Type",
  "STATION",
  "Arrival date",
  "Original Stock",
  "Stock",
  "Godwn",
  "Lotno",
  "Remarks",
  "Remark 2",
  "Sno",
  "PSN",
  "Kg/Bale",
  "Unit",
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
  "Testing Date",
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
  "Supplier",
] as const;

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

const HVI_COLUMNS = [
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
  "Testing Date",
] as const;

const TRASH_MOISTURE_COLUMNS = ["Probe Moisture", "MC", "TRASH%", "Testing Date"] as const;
const AFIS_COLUMNS = [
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
  "Testing Date",
] as const;

const TEMPLATE_OPTIONS = [
  { key: "hvi", label: "HVI data", columns: HVI_COLUMNS },
  { key: "trash-moisture", label: "Trash & Moisture data", columns: TRASH_MOISTURE_COLUMNS },
  { key: "afis", label: "AFIS data", columns: AFIS_COLUMNS },
  { key: "all", label: "All data", columns: COLUMNS.slice(1) },
] as const;

const RESULT_TEMPLATE_COLUMNS: ReadonlySet<string> = new Set(TEMPLATE_OPTIONS.flatMap((option) => option.columns));
const isBlank = (value: unknown) =>
  value === null || value === undefined || (typeof value === "string" && value.trim() === "");

type UploadMessage = { text: string; type: "success" | "error" | "info" };
interface UploadOutcome {
  duplicateBargains: string[];
  retestedBargains: string[];
  ignoredRetestValues: Array<{ bargainNo: string; columns: string[] }>;
}

function formatDate(value: unknown): string | null {
  if (value === null || value === undefined || value === "") return null;

  if (typeof value === "number") {
    const parsed = XLSX.SSF.parse_date_code(value);
    if (!parsed) throw new Error("Invalid Excel date");
    return `${String(parsed.y).padStart(4, "0")}-${String(parsed.m).padStart(2, "0")}-${String(parsed.d).padStart(2, "0")}`;
  }

  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }

  const dateText = String(value).trim();
  const ddMmYyMatch = /^(\d{1,2})-(\d{1,2})-(\d{2}|\d{4})$/.exec(dateText);
  if (ddMmYyMatch) {
    const day = Number(ddMmYyMatch[1]);
    const month = Number(ddMmYyMatch[2]);
    const yearText = ddMmYyMatch[3];
    const year = yearText.length === 2 ? 2000 + Number(yearText) : Number(yearText);
    const parsed = new Date(Date.UTC(year, month - 1, day));
    if (
      parsed.getUTCFullYear() === year &&
      parsed.getUTCMonth() === month - 1 &&
      parsed.getUTCDate() === day
    ) {
      return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    }
    throw new Error("Invalid date");
  }
  const isoMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(dateText);
  if (isoMatch) {
    const [, year, month, day] = isoMatch;
    const parsed = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
    if (
      parsed.getUTCFullYear() === Number(year) &&
      parsed.getUTCMonth() === Number(month) - 1 &&
      parsed.getUTCDate() === Number(day)
    ) {
      return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
    }
    throw new Error("Invalid date");
  }

  const parsed = new Date(dateText);
  if (Number.isNaN(parsed.getTime())) throw new Error("Invalid date");
  return parsed.toISOString().slice(0, 10);
}

function mapRow(row: Record<string, unknown>, rowNumber: number) {
  const mapped: Record<string, string | number | null> = {};

  for (const column of COLUMNS) {
    const value = row[column];
    if (
      value === null ||
      value === undefined ||
      (typeof value === "string" && value.trim() === "")
    ) {
      mapped[column] = null;
    } else if (DATE_COLUMNS.has(column)) {
      try {
        mapped[column] = formatDate(value);
      } catch {
        throw new Error(`Row ${rowNumber}: "${column}" must contain a valid date.`);
      }
    } else if (NUMERIC_COLUMNS.has(column)) {
      const numericValue = typeof value === "number" ? value : Number(String(value).trim());
      if (!Number.isFinite(numericValue) || (column === "Sno" && !Number.isInteger(numericValue))) {
        throw new Error(`Row ${rowNumber}: "${column}" must contain a valid number.`);
      }
      mapped[column] = numericValue;
    } else {
      mapped[column] = String(value);
    }
  }

  return mapped;
}

function mapResultRow(row: Record<string, unknown>, rowNumber: number, headers: string[]) {
  const mapped: Record<string, string | number | null> = {};

  for (const column of headers) {
    const value = row[column];
    if (isBlank(value)) {
      mapped[column] = null;
    } else if (DATE_COLUMNS.has(column)) {
      try {
        mapped[column] = formatDate(value);
      } catch {
        throw new Error(`Row ${rowNumber}: "${column}" must contain a valid date.`);
      }
    } else if (NUMERIC_COLUMNS.has(column)) {
      const numericValue = typeof value === "number" ? value : Number(String(value).trim());
      if (!Number.isFinite(numericValue)) {
        throw new Error(`Row ${rowNumber}: "${column}" must contain a valid number.`);
      }
      mapped[column] = numericValue;
    } else {
      mapped[column] = String(value).trim();
    }
  }

  if (isBlank(mapped.BARGAINNO)) throw new Error(`Row ${rowNumber}: BARGAINNO is required.`);
  mapped.BARGAINNO = String(mapped.BARGAINNO).trim();
  return mapped;
}

export default function IndianCottonUploadModal({
  onClose,
  onUploadSuccess,
}: {
  onClose: () => void;
  onUploadSuccess: () => void;
}) {
  const [isUploading, setIsUploading] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [showTemplateOptions, setShowTemplateOptions] = useState(false);
  const [message, setMessage] = useState<UploadMessage | null>(null);
  const [uploadOutcome, setUploadOutcome] = useState<UploadOutcome | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const downloadTemplate = async (option: typeof TEMPLATE_OPTIONS[number]) => {
    setIsDownloading(true);
    setMessage({ text: "Finding bargains with missing data...", type: "info" });

    try {
      const includeAllColumns = option.key === "all";
      const query = new URLSearchParams({ includeTestingDate: "true" });
      if (includeAllColumns) query.set("includeAllColumns", "true");
      const response = await fetch(
        `${API_BASE_URL}/api/indian-cotton-results/parameters?${query.toString()}`,
      );
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.error || "Failed to find bargains with missing data.");
      }

      const missingBargains = result.data.filter((record: {
        values: Record<string, unknown>;
      }) => option.columns.some((column) => isBlank(record.values[column])));

      if (missingBargains.length === 0) {
        setMessage({ text: `No bargains have missing ${option.label.toLowerCase()}.`, type: "info" });
        return;
      }

      const headers = ["BARGAINNO", ...option.columns];
      const data = [
        headers,
        ...missingBargains.map((record: { bargainNo: string; values: Record<string, unknown> }) => [
          record.bargainNo,
          ...option.columns.map((column) => {
            const value = record.values[column];
            return isBlank(value) ? "" : value;
          }),
        ]),
      ];
      const worksheet = XLSX.utils.aoa_to_sheet(data);
      const instructions = XLSX.utils.aoa_to_sheet([
        ["Indian Cotton Results Upload Instructions"],
        [
          includeAllColumns
            ? "Existing bargains get missing values filled; new BARGAINNO values add new bargains."
            : "Fill only the missing result values and keep BARGAINNO unchanged.",
        ],
        [
          includeAllColumns
            ? "Populated values on existing bargains will not be overwritten."
            : "Existing populated result values will not be overwritten during upload.",
        ],
        ["Enter Arrival and Testing dates in dd-mm-yy format (example: 26-12-26). Numeric fields must be numbers."],
      ]);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, includeAllColumns ? "All Data" : "Results");
      XLSX.utils.book_append_sheet(workbook, instructions, "Instructions");
      XLSX.writeFile(workbook, `indian_cotton_${option.key}_template.xlsx`);
      setMessage({ text: `Template downloaded with ${missingBargains.length} bargains.`, type: "success" });
      setShowTemplateOptions(false);
    } catch (error) {
      console.error("Indian cotton template download failed:", error);
      setMessage({
        text: error instanceof Error ? error.message : "Failed to download the template.",
        type: "error",
      });
    } finally {
      setIsDownloading(false);
    }
  };

  const handleUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setIsUploading(true);
    setUploadOutcome(null);
    setMessage({ text: "Processing file...", type: "info" });

    try {
      const workbook = XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: false });
      const firstSheetName = workbook.SheetNames[0];
      if (!firstSheetName) throw new Error("The uploaded workbook has no worksheets.");

      const worksheet = workbook.Sheets[firstSheetName];
      const headerRows = XLSX.utils.sheet_to_json<unknown[]>(worksheet, { header: 1, blankrows: false });
      const headers = headerRows[0]?.map((header) => String(header ?? "")) ?? [];
      const isAllDataTemplate = firstSheetName === "All Data";
      if (
        isAllDataTemplate &&
        (headers.length !== COLUMNS.length || !COLUMNS.every((column, index) => headers[index] === column))
      ) {
        throw new Error("The All Data template must include all Indian Cotton Results columns in their original order.");
      }
      const isFullResultsTemplate = !isAllDataTemplate && COLUMNS.every((column) => headers.includes(column));
      if (!isFullResultsTemplate) {
        if (!headers.includes("BARGAINNO")) {
          throw new Error("The results template must include BARGAINNO.");
        }
        const unsupportedColumns = headers.filter((column) =>
          column !== "BARGAINNO" && !RESULT_TEMPLATE_COLUMNS.has(column)
        );
        if (unsupportedColumns.length > 0) {
          throw new Error(`Unsupported result columns: ${unsupportedColumns.join(", ")}.`);
        }
        if (headers.every((column) => column === "BARGAINNO")) {
          throw new Error("The results template must include at least one result parameter.");
        }
      }

      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet, { defval: null });
      const nonEmptyRows = rows.filter((row) =>
        headers.some((column) => {
          const value = row[column];
          return !isBlank(value);
        })
      );
      if (nonEmptyRows.length === 0) throw new Error("The uploaded file contains no data rows.");

      const data = isFullResultsTemplate
        ? nonEmptyRows.map((row, index) => mapRow(row, index + 2))
        : nonEmptyRows.map((row, index) => mapResultRow(row, index + 2, headers));
      const response = await fetch(
        `${API_BASE_URL}/api/indian-cotton-results/${isFullResultsTemplate ? "bulk" : "update-bulk"}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            rows: data,
            insertMissing: isAllDataTemplate,
            overwriteExisting: isAllDataTemplate,
          }),
        }
      );
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.error || "Failed to upload Indian cotton data.");
      }

      setUploadOutcome({
        duplicateBargains: result.duplicateBargains ?? [],
        retestedBargains: result.retestedBargains ?? [],
        ignoredRetestValues: result.ignoredRetestValues ?? [],
      });
      setMessage({
        text: isFullResultsTemplate
          ? `Upload complete: ${result.inserted} new, ${result.updated} updated, ${result.retested ?? 0} saved as retests, and ${result.duplicateBargains?.length ?? 0} existing-result bargains skipped.`
          : isAllDataTemplate
            ? `Added ${result.inserted} new bargains, updated ${result.updated} existing bargains, saved ${result.retested ?? 0} retests, and skipped ${result.duplicateBargains?.length ?? 0} bargains with existing results.`
            : `Updated ${result.updated} bargains, saved ${result.retested ?? 0} retests, and skipped ${result.duplicateBargains?.length ?? 0} bargains with existing results. ${result.unchanged} bargains had no new blank values to update.`,
        type: "success",
      });
      onUploadSuccess();
    } catch (error) {
      console.error("Indian cotton upload failed:", error);
      setMessage({
        text: error instanceof Error ? error.message : "Failed to upload Indian cotton data.",
        type: "error",
      });
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="indian-cotton-upload-title"
        className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-gray-100 bg-gray-50 p-6">
          <h3 id="indian-cotton-upload-title" className="text-xl font-bold text-gray-800">
            Upload Indian Cotton Data
          </h3>
          <button
            type="button"
            onClick={onClose}
            disabled={isUploading}
            aria-label="Close upload dialog"
            className="text-2xl leading-none text-gray-400 transition hover:text-gray-600 disabled:opacity-50"
          >
            &times;
          </button>
        </div>

        <div className="flex flex-col gap-5 p-6">
          {message && (
            <div
              role="status"
              className={`rounded-lg border p-3 text-sm ${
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
          {uploadOutcome && (
            <div className="space-y-3 text-sm">
              {uploadOutcome.duplicateBargains.length > 0 && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-900">
                  <h3 className="font-bold">
                    Bargains skipped because results are already available ({uploadOutcome.duplicateBargains.length})
                  </h3>
                  <ul className="mt-1 max-h-32 list-inside list-disc overflow-y-auto">
                    {uploadOutcome.duplicateBargains.map((bargainNo, index) => (
                      <li key={`${bargainNo}-${index}`}>{bargainNo}</li>
                    ))}
                  </ul>
                </div>
              )}
              {uploadOutcome.retestedBargains.length > 0 && (
                <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-blue-900">
                  <h3 className="font-bold">Retest results saved ({uploadOutcome.retestedBargains.length})</h3>
                  <p className="mt-1">{uploadOutcome.retestedBargains.join(", ")}</p>
                </div>
              )}
              {uploadOutcome.ignoredRetestValues.length > 0 && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-900">
                  <h3 className="font-bold">These retest fields are not in the retest table and were not saved</h3>
                  <ul className="mt-1 max-h-32 list-inside list-disc overflow-y-auto">
                    {uploadOutcome.ignoredRetestValues.map(({ bargainNo, columns }, index) => (
                      <li key={`${bargainNo}-${index}`}>{bargainNo}: {columns.join(", ")}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => setShowTemplateOptions(true)}
            disabled={isDownloading}
            className="flex items-center justify-center gap-2 rounded-xl border-2 border-red-700 px-5 py-4 font-bold text-red-700 transition hover:bg-red-50"
          >
            {isDownloading ? "Preparing Template..." : "Download Excel Template"}
          </button>

          <label
            className={`flex cursor-pointer items-center justify-center gap-2 rounded-xl border-2 px-5 py-4 font-bold transition ${
              isUploading
                ? "cursor-not-allowed border-gray-200 bg-gray-100 text-gray-400"
                : "border-red-700 bg-red-700 text-white hover:bg-red-800"
            }`}
          >
            {isUploading ? "Uploading..." : "Choose Excel File to Upload"}
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls"
              className="hidden"
              onChange={handleUpload}
              disabled={isUploading}
            />
          </label>

          <p className="text-center text-xs text-gray-500">
            Use the downloaded template and keep all column headers unchanged.
          </p>
        </div>

        <div className="flex justify-end border-t border-gray-100 bg-gray-50 p-4">
          <button
            type="button"
            onClick={onClose}
            disabled={isUploading}
            className="rounded-lg px-5 py-2 font-semibold text-gray-600 transition hover:text-gray-800 disabled:opacity-50"
          >
            Close
          </button>
        </div>
      </div>
      {showTemplateOptions && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="indian-cotton-template-type-title"
            className="w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-gray-100 bg-gray-50 p-5">
              <div>
                <h3 id="indian-cotton-template-type-title" className="text-lg font-bold text-gray-800">
                  Choose Missing Data
                </h3>
                <p className="mt-1 text-xs text-gray-500">The template will include bargains missing selected data.</p>
              </div>
              <button
                type="button"
                onClick={() => setShowTemplateOptions(false)}
                disabled={isDownloading}
                aria-label="Close template type dialog"
                className="text-2xl leading-none text-gray-400 hover:text-gray-600 disabled:opacity-50"
              >
                &times;
              </button>
            </div>
            <div className="grid gap-3 p-5">
              {TEMPLATE_OPTIONS.map((option) => (
                <button
                  key={option.key}
                  type="button"
                  onClick={() => void downloadTemplate(option)}
                  disabled={isDownloading}
                  className="rounded-xl border border-red-100 bg-white p-4 text-left transition hover:border-red-300 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <span className="block font-bold text-red-700">{option.label}</span>
                  <span className="mt-1 block text-xs text-gray-500">{option.columns.join(", ")}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
