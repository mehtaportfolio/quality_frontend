import { useRef, useState, type ChangeEvent } from "react";
import * as XLSX from "xlsx";
import { API_BASE_URL } from "../../config";

interface TrashUploadRow {
  lotId: string;
  trash: number;
}

interface TrashImportResult {
  success: boolean;
  error?: string;
  updatedBargains: string[];
  existingEntries: Array<{ bargainNo: string; trash: unknown }>;
  notFound: string[];
  ambiguousBargains: string[];
  duplicateUploadBargains: string[];
  concurrentChanges: string[];
}

type ModalMessage = { text: string; type: "success" | "error" | "info" };

function normalizeHeader(value: unknown): string {
  return String(value ?? "").trim().toLowerCase().replace(/[^a-z0-9]/g, "");
}

function isBlank(value: unknown): boolean {
  return value === null || value === undefined ||
    (typeof value === "string" && (value.trim() === "" || /^[-—]+$/.test(value.trim())));
}

function isBargainNo(value: unknown): value is string {
  return typeof value === "string" && /^0?(?:2[5-9]|30)[a-z0-9]*$/i.test(value.trim());
}

function parseTrashReport(worksheet: XLSX.WorkSheet): { rows: TrashUploadRow[]; blankTrashRows: number } {
  const sheetRows = XLSX.utils.sheet_to_json<unknown[]>(worksheet, {
    header: 1,
    blankrows: true,
    defval: null,
  });
  const headerRowIndex = sheetRows.findIndex((row) =>
    row.some((cell) => normalizeHeader(cell) === "lot") &&
    row.some((cell) => normalizeHeader(cell) === "totaltrash"),
  );
  if (headerRowIndex < 0) {
    throw new Error('The selected workbook must contain the report headers "Lot" and "Total Trash".');
  }

  const headerRow = sheetRows[headerRowIndex];
  const trashColumns = headerRow.flatMap((cell, index) =>
    normalizeHeader(cell) === "totaltrash" ? [index] : [],
  );
  const percentageColumn = trashColumns.find((column) => {
    const heading = String(headerRow[column] ?? "");
    if (heading.includes("%")) return true;
    return sheetRows
      .slice(headerRowIndex + 1, headerRowIndex + 9)
      .some((row) => String(row[column] ?? "").includes("%"));
  });
  if (percentageColumn === undefined) {
    throw new Error('The report does not contain a "Total Trash" percentage column.');
  }

  const rows: TrashUploadRow[] = [];
  let blankTrashRows = 0;
  for (let index = headerRowIndex + 1; index < sheetRows.length; index += 1) {
    const row = sheetRows[index];
    const lotIds = row
      .filter(isBargainNo)
      .map((lotId) => lotId.trim());
    if (lotIds.length === 0) continue;
    if (lotIds.length > 1) {
      throw new Error(`Report row ${index + 1} contains more than one Lot bargain number.`);
    }

    const rawTrash = row[percentageColumn];
    if (isBlank(rawTrash)) {
      blankTrashRows += 1;
      continue;
    }
    const trash = typeof rawTrash === "number"
      ? rawTrash
      : Number(String(rawTrash).trim().replace(/%$/, "").replace(/,/g, ""));
    if (!Number.isFinite(trash)) {
      throw new Error(`Report row ${index + 1}: Trash % must be a valid number.`);
    }
    rows.push({ lotId: lotIds[0], trash });
  }

  if (rows.length === 0) {
    throw new Error("The report contains no bargains with a nonblank Trash % value.");
  }
  return { rows, blankTrashRows };
}

function isTrashImportResult(value: unknown): value is TrashImportResult {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const result = value as Record<string, unknown>;
  return result.success === true &&
    Array.isArray(result.updatedBargains) &&
    Array.isArray(result.existingEntries) &&
    Array.isArray(result.notFound) &&
    Array.isArray(result.ambiguousBargains) &&
    Array.isArray(result.duplicateUploadBargains) &&
    Array.isArray(result.concurrentChanges) &&
    result.updatedBargains.every((bargainNo) => typeof bargainNo === "string") &&
    result.existingEntries.every((entry) =>
      Boolean(entry) &&
      typeof entry === "object" &&
      typeof (entry as Record<string, unknown>).bargainNo === "string"
    ) &&
    result.notFound.every((bargainNo) => typeof bargainNo === "string") &&
    result.ambiguousBargains.every((bargainNo) => typeof bargainNo === "string") &&
    result.duplicateUploadBargains.every((bargainNo) => typeof bargainNo === "string") &&
    result.concurrentChanges.every((bargainNo) => typeof bargainNo === "string");
}

export default function IndianCottonTrashUploadModal({
  onClose,
  onUploadSuccess,
}: {
  onClose: () => void;
  onUploadSuccess: () => void;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [message, setMessage] = useState<ModalMessage | null>(null);
  const [importResult, setImportResult] = useState<TrashImportResult | null>(null);

  const handleUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setIsUploading(true);
    setImportResult(null);
    setMessage({ text: "Reading the Trash report...", type: "info" });
    let updatedCount = 0;

    try {
      const workbook = XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: true });
      const firstSheetName = workbook.SheetNames[0];
      if (!firstSheetName) throw new Error("The uploaded workbook has no worksheets.");
      const parsed = parseTrashReport(workbook.Sheets[firstSheetName]);
      setMessage({ text: `Matching ${parsed.rows.length} bargains with Indian Cotton Results...`, type: "info" });

      const response = await fetch(`${API_BASE_URL}/api/indian-cotton-results/trash-import`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows: parsed.rows }),
      });
      const result = await response.json() as Partial<TrashImportResult>;
      if (Array.isArray(result.updatedBargains)) updatedCount = result.updatedBargains.length;
      if (!response.ok || !isTrashImportResult(result)) {
        throw new Error(result.error || "Failed to import the Trash report.");
      }

      setImportResult(result);
      setMessage({
        text:
          `Updated ${result.updatedBargains.length} blank Trash % values. ` +
          `${result.existingEntries.length} already had a value; ${result.notFound.length} were not found.` +
          (parsed.blankTrashRows > 0 ? ` ${parsed.blankTrashRows} report rows had blank Trash %.` : ""),
        type: "success",
      });
      onUploadSuccess();
    } catch (uploadError) {
      console.error("Indian cotton Trash report import failed:", uploadError);
      const detail = uploadError instanceof Error ? uploadError.message : "Failed to import the Trash report.";
      setMessage({
        text: updatedCount > 0
          ? `Import stopped after updating ${updatedCount} bargain(s). ${detail}`
          : detail,
        type: "error",
      });
      if (updatedCount > 0) onUploadSuccess();
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const resultLists = importResult
    ? [
        { title: "BARGAINNO not found", bargains: importResult.notFound },
        { title: "Trash % already populated", bargains: importResult.existingEntries.map(({ bargainNo }) => bargainNo) },
        { title: "Ambiguous Indian Cotton Results matches", bargains: importResult.ambiguousBargains },
        { title: "Duplicate Lots in report", bargains: importResult.duplicateUploadBargains },
        { title: "Changed during upload", bargains: importResult.concurrentChanges },
      ].filter((list) => list.bargains.length > 0)
    : [];

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="indian-cotton-trash-upload-title"
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-gray-100 bg-gray-50 p-6">
          <div>
            <h2 id="indian-cotton-trash-upload-title" className="text-xl font-bold text-gray-800">Trash Upload</h2>
            <p className="mt-1 text-sm text-gray-500">
              Match report Lot numbers to BARGAINNO. Only blank TRASH% values are filled; existing bargains are never overwritten or created.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isUploading}
            aria-label="Close Trash upload"
            className="text-2xl leading-none text-gray-400 transition hover:text-gray-600 disabled:opacity-50"
          >
            &times;
          </button>
        </div>

        <div className="min-h-0 space-y-4 overflow-y-auto p-6">
          <input
            ref={fileInputRef}
            type="file"
            accept=".xls,.xlsx,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            onChange={(event) => void handleUpload(event)}
            disabled={isUploading}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isUploading}
            className="w-full rounded-xl border-2 border-dashed border-red-200 bg-red-50 px-5 py-6 text-center font-semibold text-red-700 transition hover:border-red-400 hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isUploading ? "Uploading..." : "Choose Trash Report (.xls or .xlsx)"}
          </button>

          <p className="text-xs text-gray-500">
            The Total Trash percentage is read from the report, matched by its Lot value, and applied only to the Indian Cotton Results TRASH% column.
          </p>

          {message && (
            <p
              role={message.type === "error" ? "alert" : "status"}
              className={`rounded-lg border px-4 py-3 text-sm ${
                message.type === "error"
                  ? "border-red-200 bg-red-50 text-red-700"
                  : message.type === "success"
                    ? "border-green-200 bg-green-50 text-green-700"
                    : "border-blue-200 bg-blue-50 text-blue-700"
              }`}
            >
              {message.text}
            </p>
          )}

          {importResult && (
            <>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <div className="rounded-lg border border-green-100 bg-green-50 p-3 text-center">
                  <p className="text-2xl font-bold text-green-700">{importResult.updatedBargains.length}</p>
                  <p className="text-xs font-semibold text-green-800">Updated blank values</p>
                </div>
                <div className="rounded-lg border border-amber-100 bg-amber-50 p-3 text-center">
                  <p className="text-2xl font-bold text-amber-700">{importResult.existingEntries.length}</p>
                  <p className="text-xs font-semibold text-amber-800">Already populated</p>
                </div>
                <div className="rounded-lg border border-gray-200 bg-gray-50 p-3 text-center">
                  <p className="text-2xl font-bold text-gray-700">{importResult.notFound.length}</p>
                  <p className="text-xs font-semibold text-gray-700">Not found</p>
                </div>
              </div>

              {resultLists.map((list) => (
                <section key={list.title} className="rounded-lg border border-gray-200 p-4">
                  <h3 className="text-sm font-bold text-gray-800">
                    {list.title} ({list.bargains.length})
                  </h3>
                  <p className="mt-2 break-words text-sm text-gray-600">{list.bargains.join(", ")}</p>
                </section>
              ))}

              {importResult.existingEntries.length > 0 && (
                <details className="rounded-lg border border-amber-200 bg-amber-50 p-4">
                  <summary className="cursor-pointer text-sm font-semibold text-amber-800">
                    View existing TRASH% values
                  </summary>
                  <ul className="mt-2 space-y-1 text-sm text-amber-900">
                    {importResult.existingEntries.map(({ bargainNo, trash }) => (
                      <li key={bargainNo}>{bargainNo}: {String(trash)}</li>
                    ))}
                  </ul>
                </details>
              )}
            </>
          )}
        </div>

        <div className="flex justify-end border-t border-gray-100 bg-gray-50 p-4">
          <button
            type="button"
            onClick={onClose}
            disabled={isUploading}
            className="rounded-lg border border-gray-300 px-5 py-2 text-sm font-semibold text-gray-700 transition hover:bg-gray-100 disabled:opacity-50"
          >
            Close
          </button>
        </div>
      </section>
    </div>
  );
}
