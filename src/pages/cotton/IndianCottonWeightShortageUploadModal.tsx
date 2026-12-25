import { useRef, useState, type ChangeEvent } from "react";
import * as XLSX from "xlsx";
import { API_BASE_URL } from "../../config";

const COLUMNS = [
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

const DATE_COLUMNS = new Set(["PO DATE", "MRN DATE", "INVOICE DATE"]);
const NUMERIC_COLUMNS = new Set(["INVOICE QTY", "INVOICE BALES", "quantity (kg)", "No of bales"]);

type UploadMessage = { text: string; type: "success" | "error" | "info" };

function isBlank(value: unknown): boolean {
  return value === null || value === undefined || (typeof value === "string" && value.trim() === "");
}

function formatDate(value: unknown): string | null {
  if (isBlank(value)) return null;

  if (typeof value === "number") {
    const parsed = XLSX.SSF.parse_date_code(value);
    if (!parsed) throw new Error("Invalid Excel date");
    return `${String(parsed.y).padStart(4, "0")}-${String(parsed.m).padStart(2, "0")}-${String(parsed.d).padStart(2, "0")}`;
  }

  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }

  const dateText = String(value).trim();
  const match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(dateText);
  if (!match) throw new Error("Date must use YYYY-MM-DD format.");

  const [, year, month, day] = match;
  const parsed = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  if (
    parsed.getUTCFullYear() !== Number(year)
    || parsed.getUTCMonth() !== Number(month) - 1
    || parsed.getUTCDate() !== Number(day)
  ) {
    throw new Error("Invalid date");
  }
  return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
}

function mapWeightShortageRow(row: Record<string, unknown>, rowNumber: number) {
  const mapped: Record<string, string | number | null> = {};

  for (const column of COLUMNS) {
    const value = row[column];
    if (isBlank(value)) {
      mapped[column] = null;
    } else if (DATE_COLUMNS.has(column)) {
      try {
        mapped[column] = formatDate(value);
      } catch {
        throw new Error(`Row ${rowNumber}: "${column}" must contain a valid date in YYYY-MM-DD format.`);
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

  return mapped;
}

export default function IndianCottonWeightShortageUploadModal({
  onClose,
}: {
  onClose: () => void;
}) {
  const [isUploading, setIsUploading] = useState(false);
  const [message, setMessage] = useState<UploadMessage | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const downloadTemplate = () => {
    const worksheet = XLSX.utils.aoa_to_sheet([[...COLUMNS]]);
    const instructions = XLSX.utils.aoa_to_sheet([
      ["Weight Shortage Upload Instructions"],
      ["Fill in the Weight Shortage worksheet and keep all column headers unchanged."],
      ["Enter PO DATE, MRN DATE, and INVOICE DATE in YYYY-MM-DD format."],
      ["Enter quantity fields as numbers and leave empty values blank."],
      ["The id and created_at fields are generated automatically and are not included in this template."],
    ]);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Weight Shortage");
    XLSX.utils.book_append_sheet(workbook, instructions, "Instructions");
    XLSX.writeFile(workbook, "weight_shortage_upload_template.xlsx");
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
      const nonEmptyRows = rows.filter((row) => COLUMNS.some((column) => !isBlank(row[column])));
      if (nonEmptyRows.length === 0) throw new Error("The uploaded file contains no data rows.");

      const data = nonEmptyRows.map((row, index) => mapWeightShortageRow(row, index + 2));
      const response = await fetch(`${API_BASE_URL}/api/weight-shortage-details/bulk`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows: data }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.error || "Failed to upload weight shortage data.");
      }

      setMessage({
        text: `Uploaded ${result.uploaded} weight shortage records; skipped ${result.duplicatesSkipped} duplicates.`,
        type: "success",
      });
    } catch (error) {
      console.error("Weight shortage upload failed:", error);
      setMessage({
        text: error instanceof Error ? error.message : "Failed to upload weight shortage data.",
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
        aria-labelledby="weight-shortage-upload-title"
        className="w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-gray-100 bg-gray-50 p-6">
          <h3 id="weight-shortage-upload-title" className="text-xl font-bold text-gray-800">
            Upload Weight Shortage Details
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
              role={message.type === "error" ? "alert" : "status"}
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
            Download Template
          </button>

          <label
            className={`flex cursor-pointer items-center justify-center rounded-xl border-2 px-5 py-4 font-bold transition ${
              isUploading
                ? "cursor-not-allowed border-gray-200 bg-gray-100 text-gray-400"
                : "border-red-700 bg-red-700 text-white hover:bg-red-800"
            }`}
          >
            {isUploading ? "Uploading..." : "Choose Weight Shortage File"}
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
            Download the template, fill in weight shortage details, then upload the completed file.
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
