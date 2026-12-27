import { useRef, useState, type ChangeEvent } from "react";
import * as XLSX from "xlsx";
import { API_BASE_URL } from "../../config";
import { formatDateDdMmYy } from "../../utils/dateFormat";
import { formatIndianCottonCgValue } from "./indianCottonReportConfig";

const HVI_IMPORT_COLUMNS = [
  "LotBale",
  "LotID",
  "BaleID",
  "BaleGrade",
  "Operator",
  "Date",
  "Temperature",
  "Humidity",
  "Amount",
  "UHML",
  "UI",
  "Strength",
  "Elongation",
  "SFI",
  "Maturity",
  "Grade",
  "Moist",
  "Mic",
  "Rd",
  "PlusB",
  "ColorGrade",
  "TrashC",
  "TrashA",
  "TrashID",
  "SCI",
  "Nep",
  "UV",
] as const;

const HVI_RESULT_COLUMNS = [
  { source: "UHML", target: "LEN", kind: "number" },
  { source: "UI", target: "UNF", kind: "number" },
  { source: "Strength", target: "STR", kind: "number" },
  { source: "Elongation", target: "ELG", kind: "number" },
  { source: "SCI", target: "SCI", kind: "number" },
  { source: "SFI", target: "SFI", kind: "number" },
  { source: "Mic", target: "MIC", kind: "number" },
  { source: "Rd", target: "Rd", kind: "number" },
  { source: "PlusB", target: "B", kind: "number" },
  { source: "ColorGrade", target: "CG", kind: "text" },
  { source: "Date", target: "Testing Date", kind: "date" },
] as const;
const HVI_IMPORT_CHUNK_SIZE = 10;
const HVI_MAX_BARGAINS_PER_IMPORT = 200;

interface HviImportResult {
  success: boolean;
  error?: string;
  updated: number;
  unchanged: number;
  retested: number;
  retestedBargains: string[];
  duplicateBargains: string[];
  notFound: string[];
  invalidLotIds: Array<{ row: number; lotId: string }>;
  invalidBaleIds: Array<{ row: number; lotId: string; baleId: string }>;
  ambiguousBargains: string[];
  duplicateCandidates: Array<{
    bargainNo: string;
    options: Array<{
      runNumber: number;
      values: Record<string, string | number>;
      testingDate: string | null;
      isRetest: boolean;
    }>;
  }>;
  ignoredRetestValues: Array<{ bargainNo: string; columns: string[] }>;
  skippedRows: number;
}

interface HviResolutionResult {
  success: boolean;
  error?: string;
  updated: number;
  unchanged: number;
  retested: number;
  retestedBargains: string[];
  duplicateBargains: string[];
  notFound: string[];
  ambiguousBargains: string[];
}

type ImportMessage = { text: string; type: "success" | "error" | "info" };

const DUPLICATE_RESULT_COLUMNS = [
  { column: "LEN", label: "UHML" },
  { column: "UNF", label: "UI" },
  { column: "STR", label: "Strength" },
  { column: "ELG", label: "Elongation" },
  { column: "SCI", label: "SCI" },
  { column: "SFI", label: "SFI" },
  { column: "MIC", label: "Mic" },
  { column: "MIC CV%", label: "Mic CV%" },
  { column: "Rd", label: "Rd" },
  { column: "B", label: "PlusB" },
  { column: "CG", label: "ColorGrade" },
] as const;

function normalizeHeader(value: unknown): string {
  return String(value ?? "").trim().toLowerCase().replace(/[^a-z0-9]/g, "");
}

function isBlank(value: unknown): boolean {
  return value === null || value === undefined || (typeof value === "string" && value.trim() === "");
}

function toIsoDate(value: unknown): string {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;
  }

  if (typeof value === "number") {
    const date = XLSX.SSF.parse_date_code(value);
    if (date) {
      return `${String(date.y).padStart(4, "0")}-${String(date.m).padStart(2, "0")}-${String(date.d).padStart(2, "0")}`;
    }
  }

  const text = String(value).trim();
  const isoMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text);
  if (isoMatch) {
    const [, year, month, day] = isoMatch;
    const date = new Date(Number(year), Number(month) - 1, Number(day));
    if (
      date.getFullYear() === Number(year) &&
      date.getMonth() === Number(month) - 1 &&
      date.getDate() === Number(day)
    ) {
      return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
    }
  }

  const ddMmYyMatch = /^(\d{1,2})-(\d{1,2})-(\d{2}|\d{4})$/.exec(text);
  if (ddMmYyMatch) {
    const day = Number(ddMmYyMatch[1]);
    const month = Number(ddMmYyMatch[2]);
    const yearText = ddMmYyMatch[3];
    const year = yearText.length === 2 ? 2000 + Number(yearText) : Number(yearText);
    const parsedDate = new Date(year, month - 1, day);
    if (parsedDate.getFullYear() === year && parsedDate.getMonth() === month - 1 && parsedDate.getDate() === day) {
      return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    }
  }

  const parsed = new Date(text);
  if (!Number.isNaN(parsed.getTime())) {
    return `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, "0")}-${String(parsed.getDate()).padStart(2, "0")}`;
  }

  throw new Error("Date must be a valid Excel date or dd-mm-yy value.");
}

function bargainGroupKey(value: unknown): string {
  const match = /(?:^|[^A-Za-z0-9])(0?(?:2[5-9]|30)[A-Za-z0-9]*)/.exec(String(value ?? "").trim());
  if (!match) return "__invalid_lot_id__";
  return match[1].startsWith("0") ? match[1].slice(1) : match[1];
}

function chunkRowsByBargain<T>(rows: T[], getBargainNo: (row: T) => unknown): T[][] {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const key = bargainGroupKey(getBargainNo(row));
    const group = groups.get(key) ?? [];
    group.push(row);
    groups.set(key, group);
  }

  const chunks: T[][] = [];
  const allGroups = [...groups.values()];
  for (let index = 0; index < allGroups.length; index += HVI_IMPORT_CHUNK_SIZE) {
    chunks.push(allGroups.slice(index, index + HVI_IMPORT_CHUNK_SIZE).flat());
  }
  return chunks;
}

function emptyImportResult(): HviImportResult {
  return {
    success: true,
    updated: 0,
    unchanged: 0,
    retested: 0,
    retestedBargains: [],
    duplicateBargains: [],
    notFound: [],
    invalidLotIds: [],
    invalidBaleIds: [],
    ambiguousBargains: [],
    duplicateCandidates: [],
    ignoredRetestValues: [],
    skippedRows: 0,
  };
}

function mergeImportResult(total: HviImportResult, batch: HviImportResult): void {
  total.updated += batch.updated;
  total.unchanged += batch.unchanged;
  total.retested += batch.retested;
  total.retestedBargains.push(...batch.retestedBargains);
  total.duplicateBargains.push(...batch.duplicateBargains);
  total.notFound.push(...batch.notFound);
  total.invalidLotIds.push(...batch.invalidLotIds);
  total.invalidBaleIds.push(...batch.invalidBaleIds);
  total.ambiguousBargains.push(...batch.ambiguousBargains);
  total.duplicateCandidates.push(...batch.duplicateCandidates);
  total.ignoredRetestValues.push(...batch.ignoredRetestValues);
  total.skippedRows += batch.skippedRows;
}

export default function IndianCottonHviImportModal({
  onClose,
  onUploadSuccess,
}: {
  onClose: () => void;
  onUploadSuccess: () => void;
}) {
  const [isUploading, setIsUploading] = useState(false);
  const [message, setMessage] = useState<ImportMessage | null>(null);
  const [importResult, setImportResult] = useState<HviImportResult | null>(null);
  const [selectedDuplicateRuns, setSelectedDuplicateRuns] = useState<Record<string, number>>({});
  const fileInputRef = useRef<HTMLInputElement>(null);

  const downloadTemplate = () => {
    const worksheet = XLSX.utils.aoa_to_sheet([[...HVI_IMPORT_COLUMNS]]);
    worksheet["!cols"] = HVI_IMPORT_COLUMNS.map((column) => ({ wch: Math.max(column.length + 3, 12) }));
    const instructions = XLSX.utils.aoa_to_sheet([
      ["Indian Cotton HVI Import Instructions"],
      ["Fill the LotID and available result values, then upload this workbook."],
      ["LotID must contain a token beginning with 025-030 or 25-30. The token can include letters and numbers and is extracted from LotID."],
      ["Mapped HVI parameters: UHML to LEN, UI to UNF, Strength to STR, Elongation to ELG, SCI to SCI, SFI to SFI, Mic to MIC, Rd to Rd, PlusB to B, ColorGrade to CG. Date is imported separately into Testing Date."],
      ["Readings are averaged within each bargain until BaleID serials restart at 1; each restart begins a new reading batch."],
      ["The earliest Date in each reading batch is used for Testing Date, which is not an HVI parameter."],
      ["MIC CV% uses population standard deviation divided by average MIC, multiplied by 100."],
      ["ColorGrade uses the most frequent value; ties use the lowest grade."],
      ["Existing results are skipped; changed testing dates or LotID values containing retest are saved as retest results."],
      ["Other template columns are retained for reference and are not imported."],
    ]);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "HVI Import");
    XLSX.utils.book_append_sheet(workbook, instructions, "Instructions");
    XLSX.writeFile(workbook, "indian_cotton_hvi_import_template.xlsx");
  };

  const handleUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setIsUploading(true);
    setImportResult(null);
    setSelectedDuplicateRuns({});
    setMessage({ text: "Processing HVI import...", type: "info" });

    try {
      const workbook = XLSX.read(await file.arrayBuffer(), { type: "array" });
      const firstSheetName = workbook.SheetNames[0];
      if (!firstSheetName) throw new Error("The uploaded workbook has no worksheets.");

      const worksheet = workbook.Sheets[firstSheetName];
      const headerRow = XLSX.utils.sheet_to_json<unknown[]>(worksheet, { header: 1, blankrows: false })[0] ?? [];
      const headers = headerRow.map((header) => String(header ?? ""));
      const headerLookup = new Map<string, string>();
      for (const header of headers) {
        const normalized = normalizeHeader(header);
        if (!normalized) continue;
        if (headerLookup.has(normalized)) {
          throw new Error(`The uploaded file contains duplicate column headers: "${header}".`);
        }
        headerLookup.set(normalized, header);
      }

      const requiredHeaders = ["LotID", "BaleID", ...HVI_RESULT_COLUMNS.map((column) => column.source)];
      const missingHeaders = requiredHeaders.filter((header) => !headerLookup.has(normalizeHeader(header)));
      if (missingHeaders.length > 0) {
        throw new Error(`The HVI template is missing required columns: ${missingHeaders.join(", ")}.`);
      }

      const sourceRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet, { defval: null });
      const nonEmptyRows = sourceRows.filter((row) => headers.some((header) => !isBlank(row[header])));
      if (nonEmptyRows.length === 0) throw new Error("The uploaded file contains no data rows.");

      const rows = nonEmptyRows.map((row, index) => {
        const values: Record<string, string | number> = {};
        for (const column of HVI_RESULT_COLUMNS) {
          const header = headerLookup.get(normalizeHeader(column.source));
          const value = header ? row[header] : null;
          if (isBlank(value)) continue;

          if (column.kind === "number") {
            const numericValue = typeof value === "number" ? value : Number(String(value).trim());
            if (!Number.isFinite(numericValue)) {
              throw new Error(`Row ${index + 2}: "${column.source}" must be a valid number.`);
            }
            values[column.target] = numericValue;
          } else if (column.kind === "date") {
            try {
              values[column.target] = toIsoDate(value);
            } catch (error) {
              throw new Error(`Row ${index + 2}: "${column.source}" ${error instanceof Error ? error.message : "is invalid."}`);
            }
          } else {
            values[column.target] = String(value).trim();
          }
        }

        const lotIdHeader = headerLookup.get(normalizeHeader("LotID"));
        const baleIdHeader = headerLookup.get(normalizeHeader("BaleID"));
        const lotBaleHeader = headerLookup.get(normalizeHeader("LotBale"));
        return {
          lotId: lotIdHeader ? row[lotIdHeader] : null,
          baleId: baleIdHeader ? row[baleIdHeader] : null,
          lotBale: lotBaleHeader ? row[lotBaleHeader] : null,
          values
        };
      });

      const bargainCount = new Set(
        rows
          .map((row) => bargainGroupKey(row.lotId))
          .filter((bargainNo) => bargainNo !== "__invalid_lot_id__")
      ).size;
      if (bargainCount > HVI_MAX_BARGAINS_PER_IMPORT) {
        throw new Error(`An HVI import can contain up to ${HVI_MAX_BARGAINS_PER_IMPORT} bargains.`);
      }

      const chunks = chunkRowsByBargain(rows, (row) => row.lotId);
      const totalResult = emptyImportResult();
      let completedChunks = 0;
      for (let index = 0; index < chunks.length; index += 1) {
        setMessage({
          text: `Uploading bargain batch ${index + 1} of ${chunks.length}...`,
          type: "info",
        });
        try {
          const response = await fetch(`${API_BASE_URL}/api/indian-cotton-results/hvi-import`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ rows: chunks[index] }),
          });
          const result = await response.json() as HviImportResult;
          if (!response.ok || !result.success) {
            throw new Error(result.error || "Failed to import HVI results.");
          }
          mergeImportResult(totalResult, result);
          completedChunks += 1;
        } catch (error) {
          onUploadSuccess();
          if (completedChunks > 0) setImportResult(totalResult);
          const reason = error instanceof Error ? error.message : "Failed to import HVI results.";
          throw new Error(
            `Bargain batch ${index + 1} of ${chunks.length} failed. ` +
            `${completedChunks} earlier batch(es) completed. ${reason}`
          );
        }
      }

      setImportResult(totalResult);
      setSelectedDuplicateRuns({});
      setMessage({
          text: `Import complete: ${totalResult.updated} bargains updated; ${totalResult.retested} retests saved; ${totalResult.duplicateBargains.length} existing results skipped; ${totalResult.unchanged} unchanged.${
          totalResult.duplicateCandidates.length > 0
            ? ` Select an average for each of the ${totalResult.duplicateCandidates.length} duplicate bargains below.`
            : ""
        }`,
        type: "success",
      });
      onUploadSuccess();
    } catch (error) {
      console.error("Indian cotton HVI import failed:", error);
      setMessage({
        text: error instanceof Error ? error.message : "Failed to import HVI results.",
        type: "error",
      });
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const uploadSelectedDuplicateResults = async () => {
    if (!importResult || isUploading) return;

    const selectedRows: Array<{
      bargainNo: string;
      values: Record<string, string | number>;
      testingDate: string | null;
      isRetest: boolean;
    }> = [];
    for (const group of importResult.duplicateCandidates) {
      const selectedOption = group.options[selectedDuplicateRuns[group.bargainNo]];
      if (!selectedOption) return;
      selectedRows.push({
        bargainNo: group.bargainNo,
        values: selectedOption.values,
        testingDate: selectedOption.testingDate,
        isRetest: selectedOption.isRetest
      });
    }

    setIsUploading(true);
    const chunks = chunkRowsByBargain(selectedRows, (row) => row.bargainNo);
    const totals: HviResolutionResult = {
      success: true,
      updated: 0,
      unchanged: 0,
      retested: 0,
      retestedBargains: [],
      duplicateBargains: [],
      notFound: [],
      ambiguousBargains: []
    };
    const resolvedBargains = new Set<string>();
    let completedChunks = 0;

    try {
      for (let index = 0; index < chunks.length; index += 1) {
        setMessage({
          text: `Saving duplicate selections, batch ${index + 1} of ${chunks.length}...`,
          type: "info",
        });
        try {
          const response = await fetch(`${API_BASE_URL}/api/indian-cotton-results/hvi-import/resolve`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ rows: chunks[index] }),
          });
          const result = await response.json() as HviResolutionResult;
          if (!response.ok || !result.success) {
            throw new Error(result.error || "Failed to save the selected HVI results.");
          }

          totals.updated += result.updated;
          totals.unchanged += result.unchanged;
          totals.retested += result.retested;
          totals.retestedBargains.push(...result.retestedBargains);
          totals.duplicateBargains.push(...result.duplicateBargains);
          totals.notFound.push(...result.notFound);
          totals.ambiguousBargains.push(...result.ambiguousBargains);
          chunks[index].forEach((row) => resolvedBargains.add(row.bargainNo));
          completedChunks += 1;
        } catch (error) {
          onUploadSuccess();
          if (resolvedBargains.size > 0) {
            setImportResult((previous) => previous ? {
              ...previous,
              updated: previous.updated + totals.updated,
              unchanged: previous.unchanged + totals.unchanged,
              retested: previous.retested + totals.retested,
              retestedBargains: [...new Set([...previous.retestedBargains, ...totals.retestedBargains])],
              duplicateBargains: [...new Set([...previous.duplicateBargains, ...totals.duplicateBargains])],
              notFound: [...new Set([...previous.notFound, ...totals.notFound])],
              ambiguousBargains: [...new Set([...previous.ambiguousBargains, ...totals.ambiguousBargains])],
              duplicateCandidates: previous.duplicateCandidates.filter(
                (group) => !resolvedBargains.has(group.bargainNo)
              )
            } : previous);
          }
          const reason = error instanceof Error ? error.message : "Failed to save the selected HVI results.";
          throw new Error(
            `Duplicate selection batch ${index + 1} of ${chunks.length} failed. ` +
            `${completedChunks} earlier batch(es) completed. ${reason} ` +
            "You can retry safely; completed bargains follow the duplicate and retest rules."
          );
        }
      }

      setImportResult((previous) => previous ? {
        ...previous,
        updated: previous.updated + totals.updated,
        unchanged: previous.unchanged + totals.unchanged,
        retested: previous.retested + totals.retested,
        retestedBargains: [...new Set([...previous.retestedBargains, ...totals.retestedBargains])],
        duplicateBargains: [...new Set([...previous.duplicateBargains, ...totals.duplicateBargains])],
        notFound: [...new Set([...previous.notFound, ...totals.notFound])],
        ambiguousBargains: [...new Set([...previous.ambiguousBargains, ...totals.ambiguousBargains])],
        duplicateCandidates: previous.duplicateCandidates.filter(
          (group) => !resolvedBargains.has(group.bargainNo)
        )
      } : previous);
      setSelectedDuplicateRuns({});
      setMessage({
        text: `Selected results processed: ${totals.updated} bargains updated; ${totals.retested} retests saved; ${totals.duplicateBargains.length} existing results skipped.`,
        type: "success",
      });
      onUploadSuccess();
    } catch (error) {
      console.error("Indian cotton HVI duplicate resolution failed:", error);
      setMessage({
        text: error instanceof Error ? error.message : "Failed to save the selected HVI results.",
        type: "error",
      });
    } finally {
      setIsUploading(false);
    }
  };

  const duplicateCandidates = importResult?.duplicateCandidates ?? [];
  const selectedDuplicateCount = duplicateCandidates.filter(
    (group) => selectedDuplicateRuns[group.bargainNo] !== undefined
  ).length;

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="indian-cotton-hvi-import-title"
        className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-gray-100 bg-gray-50 p-6">
          <div>
            <h2 id="indian-cotton-hvi-import-title" className="text-xl font-bold text-gray-800">HVI Import</h2>
            <p className="mt-1 text-sm text-gray-500">Average BaleID reading batches, match LotID to a bargain, and import HVI parameters.</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isUploading}
            aria-label="Close HVI import"
            className="text-2xl leading-none text-gray-400 transition hover:text-gray-600 disabled:opacity-50"
          >
            &times;
          </button>
        </div>

        <div className="space-y-4 p-6">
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
            disabled={isUploading}
            className="w-full rounded-xl border-2 border-red-700 px-5 py-3 font-bold text-red-700 transition hover:bg-red-50 disabled:opacity-50"
          >
            Download HVI Import Template
          </button>

          <label
            className={`flex items-center justify-center rounded-xl border-2 px-5 py-3 font-bold transition ${
              isUploading
                ? "cursor-not-allowed border-gray-200 bg-gray-100 text-gray-400"
                : "cursor-pointer border-red-700 bg-red-700 text-white hover:bg-red-800"
            }`}
          >
            {isUploading ? "Uploading..." : "Choose HVI Excel File"}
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
            Imports support up to 200 bargains, processed in batches of 10.
          </p>

          {importResult && (
            <div className="space-y-3 rounded-xl border border-gray-200 bg-gray-50 p-4 text-sm">
              <p>
                <span className="font-semibold">{importResult.updated}</span> bargains updated;{" "}
                <span className="font-semibold">{importResult.retested}</span> retests saved;{" "}
                <span className="font-semibold">{importResult.duplicateBargains.length}</span> existing results skipped;{" "}
                <span className="font-semibold">{importResult.unchanged}</span> unchanged.
              </p>
              {importResult.duplicateBargains.length > 0 && (
                <div>
                  <h3 className="font-bold text-amber-800">
                    Bargains skipped because results are already available ({importResult.duplicateBargains.length})
                  </h3>
                  <ul className="mt-1 max-h-32 list-inside list-disc overflow-y-auto text-amber-900">
                    {importResult.duplicateBargains.map((bargainNo, index) => (
                      <li key={`${bargainNo}-${index}`}>{bargainNo}</li>
                    ))}
                  </ul>
                </div>
              )}
              {importResult.retestedBargains.length > 0 && (
                <div>
                  <h3 className="font-bold text-blue-800">Retest results saved</h3>
                  <p className="text-blue-900">{importResult.retestedBargains.join(", ")}</p>
                </div>
              )}
              {importResult.notFound.length > 0 && (
                <div>
                  <h3 className="font-bold text-amber-800">Bargain numbers not found ({importResult.notFound.length})</h3>
                  <ul className="mt-1 max-h-32 list-inside list-disc overflow-y-auto text-amber-900">
                    {importResult.notFound.map((bargainNo, index) => <li key={`${bargainNo}-${index}`}>{bargainNo}</li>)}
                  </ul>
                </div>
              )}
              {importResult.invalidLotIds.length > 0 && (
                <div>
                  <h3 className="font-bold text-red-700">Invalid LotID values ({importResult.invalidLotIds.length})</h3>
                  <ul className="mt-1 max-h-32 list-inside list-disc overflow-y-auto text-red-700">
                    {importResult.invalidLotIds.map((item, index) => (
                      <li key={`${item.row}-${index}`}>Row {item.row}: {item.lotId || "(blank)"}</li>
                    ))}
                  </ul>
                </div>
              )}
              {importResult.invalidBaleIds.length > 0 && (
                <div>
                  <h3 className="font-bold text-red-700">Invalid BaleID values ({importResult.invalidBaleIds.length})</h3>
                  <ul className="mt-1 max-h-32 list-inside list-disc overflow-y-auto text-red-700">
                    {importResult.invalidBaleIds.map((item, index) => (
                      <li key={`${item.row}-${index}`}>Row {item.row}: {item.baleId || "(blank)"} ({item.lotId})</li>
                    ))}
                  </ul>
                </div>
              )}
              {importResult.ambiguousBargains.length > 0 && (
                <div>
                  <h3 className="font-bold text-red-700">Bargains with multiple matching records skipped</h3>
                  <p className="text-red-700">{importResult.ambiguousBargains.join(", ")}</p>
                </div>
              )}
            </div>
          )}

          {duplicateCandidates.length > 0 && (
            <section className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
              <div>
                <h3 className="font-bold text-amber-900">Choose results for duplicate reading batches</h3>
                <p className="mt-1 text-xs text-amber-800">
                  Select one averaged batch for each bargain. Other bargains have already been processed.
                  ({selectedDuplicateCount} of {duplicateCandidates.length} selected)
                </p>
              </div>
              <div className="max-h-80 overflow-auto rounded-lg border border-amber-200 bg-white">
                <table className="min-w-max text-left text-xs">
                  <thead className="sticky top-0 bg-gray-100 text-gray-700">
                    <tr>
                      <th className="px-3 py-2">Select</th>
                      <th className="px-3 py-2">Bargain No</th>
                      <th className="px-3 py-2">Reading batch</th>
                      <th className="px-3 py-2">Testing Date</th>
                      <th className="px-3 py-2">Retest</th>
                      {DUPLICATE_RESULT_COLUMNS.map((column) => (
                        <th key={column.column} className="px-3 py-2">{column.label}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {duplicateCandidates.flatMap((group, groupIndex) =>
                      group.options.map((option, optionIndex) => (
                        <tr key={`${group.bargainNo}-${option.runNumber}`}>
                          <td className="px-3 py-2">
                            <input
                              type="radio"
                              name={`hvi-duplicate-${groupIndex}`}
                              aria-label={`Select reading batch ${option.runNumber} for bargain ${group.bargainNo}`}
                              checked={selectedDuplicateRuns[group.bargainNo] === optionIndex}
                              onChange={() => setSelectedDuplicateRuns((current) => ({
                                ...current,
                                [group.bargainNo]: optionIndex
                              }))}
                            />
                          </td>
                          <td className="px-3 py-2 font-semibold">{group.bargainNo}</td>
                          <td className="px-3 py-2">Batch {option.runNumber}</td>
                          <td className="px-3 py-2">{formatDateDdMmYy(option.testingDate) || "-"}</td>
                          <td className="px-3 py-2">{option.isRetest ? "Yes" : "No"}</td>
                          {DUPLICATE_RESULT_COLUMNS.map((column) => (
                            <td key={column.column} className="px-3 py-2">
                              {column.column === "CG"
                                ? formatIndianCottonCgValue(option.values[column.column]) || "-"
                                : option.values[column.column] ?? "-"}
                            </td>
                          ))}
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
              <button
                type="button"
                onClick={() => void uploadSelectedDuplicateResults()}
                disabled={isUploading || selectedDuplicateCount !== duplicateCandidates.length}
                className="rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isUploading ? "Saving..." : "Upload Selected Results"}
              </button>
            </section>
          )}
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
