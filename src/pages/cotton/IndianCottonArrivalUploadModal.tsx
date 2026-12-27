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
] as const;

const NUMERIC_COLUMNS = new Set(["Original Stock", "Stock", "Sno", "Kg/Bale"]);
const VALID_BARGAIN_PREFIX = /^2[5-9]/;

type UploadMessage = { text: string; type: "success" | "error" | "info" };

function formatArrivalDate(value: unknown): string | null {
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

function mapArrivalRow(row: Record<string, unknown>, rowNumber: number) {
  const mapped: Record<string, string | number | null> = {};

  for (const column of COLUMNS) {
    const value = row[column];
    if (value === null || value === undefined || (typeof value === "string" && value.trim() === "")) {
      mapped[column] = null;
    } else if (column === "Arrival date") {
      try {
        mapped[column] = formatArrivalDate(value);
      } catch {
        throw new Error(`Row ${rowNumber}: "Arrival date" must contain a valid date.`);
      }
    } else if (NUMERIC_COLUMNS.has(column)) {
      const numericValue = typeof value === "number" ? value : Number(String(value).trim());
      if (!Number.isFinite(numericValue) || (column === "Sno" && !Number.isInteger(numericValue))) {
        throw new Error(`Row ${rowNumber}: "${column}" must contain a valid number.`);
      }
      mapped[column] = numericValue;
    } else {
      mapped[column] = String(value).trim();
    }
  }

  const bargainNo = String(mapped.BARGAINNO ?? "").trim();
  const normalizedBargainNo = bargainNo.replace(/^0+(?=2[5-9])/, "");
  if (!VALID_BARGAIN_PREFIX.test(normalizedBargainNo)) {
    throw new Error(`Row ${rowNumber}: BARGAINNO must start with a two-digit prefix from 25 through 29.`);
  }
  mapped.BARGAINNO = normalizedBargainNo;
  return mapped;
}

export default function IndianCottonArrivalUploadModal({
  onClose,
  onUploadSuccess,
}: {
  onClose: () => void;
  onUploadSuccess: () => void;
}) {
  const [isUploading, setIsUploading] = useState(false);
  const [message, setMessage] = useState<UploadMessage | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const downloadTemplate = () => {
    const worksheet = XLSX.utils.aoa_to_sheet([[...COLUMNS]]);
    const instructions = XLSX.utils.aoa_to_sheet([
      ["Cotton Arrival Upload Instructions"],
      ["Fill in the Cotton Arrival worksheet and keep all column headers unchanged."],
      ["BARGAINNO must start with a two-digit prefix from 25 through 29 and be unique within this upload."],
      ["Leading zeroes before a valid 25-29 prefix are removed automatically (for example, 026GJ123456 becomes 26GJ123456)."],
      ["Existing BARGAINNO records will be replaced by the uploaded row."],
      ["Enter Arrival date in dd-mm-yy format (example: 26-12-26)."],
      ["Enter numeric fields as numbers and leave empty values blank."],
    ]);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Cotton Arrival");
    XLSX.utils.book_append_sheet(workbook, instructions, "Instructions");
    XLSX.writeFile(workbook, "cotton_arrival_upload_template.xlsx");
  };

  const handleUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setIsUploading(true);
    setMessage({ text: "Processing file...", type: "info" });

    try {
      const workbook = XLSX.read(await file.arrayBuffer(), { type: "array" });
      const firstSheetName = workbook.SheetNames[0];
      if (!firstSheetName) throw new Error("The uploaded workbook has no worksheets.");

      const worksheet = workbook.Sheets[firstSheetName];
      const headerRows = XLSX.utils.sheet_to_json<unknown[]>(worksheet, { header: 1, blankrows: false });
      const headers = headerRows[0]?.map((header) => String(header ?? "")) ?? [];
      const missingColumns = COLUMNS.filter((column) => !headers.includes(column));
      if (missingColumns.length > 0) {
        throw new Error(`Template is missing columns: ${missingColumns.join(", ")}`);
      }

      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet, { defval: null });
      const nonEmptyRows = rows.filter((row) =>
        COLUMNS.some((column) => {
          const value = row[column];
          return value !== null && value !== undefined && !(typeof value === "string" && value.trim() === "");
        })
      );
      if (nonEmptyRows.length === 0) throw new Error("The uploaded file contains no data rows.");

      const data = nonEmptyRows.map((row, index) => mapArrivalRow(row, index + 2));
      const response = await fetch(`${API_BASE_URL}/api/cotton-arrival/bulk`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows: data }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.error || "Failed to upload cotton arrival data.");
      }

      setMessage({ text: `Successfully uploaded ${result.uploaded} arrival records.`, type: "success" });
      onUploadSuccess();
    } catch (error) {
      console.error("Cotton arrival upload failed:", error);
      setMessage({
        text: error instanceof Error ? error.message : "Failed to upload cotton arrival data.",
        type: "error",
      });
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="cotton-arrival-upload-title"
        className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-gray-100 bg-gray-50 p-6">
          <h3 id="cotton-arrival-upload-title" className="text-xl font-bold text-gray-800">
            Upload Cotton Arrival Data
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

          <button
            type="button"
            onClick={downloadTemplate}
            className="flex items-center justify-center rounded-xl border-2 border-red-700 px-5 py-4 font-bold text-red-700 transition hover:bg-red-50"
          >
            Download Arrival Template
          </button>

          <label
            className={`flex cursor-pointer items-center justify-center rounded-xl border-2 px-5 py-4 font-bold transition ${
              isUploading
                ? "cursor-not-allowed border-gray-200 bg-gray-100 text-gray-400"
                : "border-red-700 bg-red-700 text-white hover:bg-red-800"
            }`}
          >
            {isUploading ? "Uploading..." : "Choose Arrival File to Upload"}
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
            BARGAINNO must start with 25-29; leading zeroes before a valid prefix are removed automatically. Existing matching records are updated.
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
    </div>
  );
}
