import { useRef, useState, type ChangeEvent } from "react";
import * as XLSX from "xlsx";
import { API_BASE_URL } from "../../config";

type ImportedCottonUpdaterField = {
  name: string;
  label: string;
  type: "text" | "date" | "number" | "integer" | "checkbox";
};

type ImportedCottonUpdaterRecord = {
  id: string;
  invoice_no?: unknown;
  [column: string]: unknown;
};

type ModalMessage = { text: string; type: "success" | "error" | "info" };

const INVOICE_HEADER = "Invoice No.";

function isBlank(value: unknown): boolean {
  return value === null || value === undefined || (typeof value === "string" && value.trim() === "");
}

function normalizeDate(value: unknown, label: string, rowNumber: number): string {
  let year: number;
  let month: number;
  let day: number;

  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    year = value.getUTCFullYear();
    month = value.getUTCMonth() + 1;
    day = value.getUTCDate();
  } else if (typeof value === "number") {
    const parsed = XLSX.SSF.parse_date_code(value);
    if (!parsed) throw new Error(`Row ${rowNumber}: "${label}" must be a valid date.`);
    year = parsed.y;
    month = parsed.m;
    day = parsed.d;
  } else {
    const text = String(value).trim();
    const dayFirstMatch = /^(\d{1,2})-(\d{1,2})-(\d{2}|\d{4})$/.exec(text);
    const isoMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text);
    if (!dayFirstMatch && !isoMatch) {
      throw new Error(`Row ${rowNumber}: "${label}" must use dd-mm-yyyy or yyyy-mm-dd format.`);
    }
    if (dayFirstMatch) {
      day = Number(dayFirstMatch[1]);
      month = Number(dayFirstMatch[2]);
      const yearText = dayFirstMatch[3];
      year = yearText.length === 2 ? 2000 + Number(yearText) : Number(yearText);
    } else {
      year = Number(isoMatch![1]);
      month = Number(isoMatch![2]);
      day = Number(isoMatch![3]);
    }
  }

  const parsedDate = new Date(0);
  parsedDate.setUTCHours(0, 0, 0, 0);
  parsedDate.setUTCFullYear(year, month - 1, day);
  if (
    parsedDate.getUTCFullYear() !== year ||
    parsedDate.getUTCMonth() !== month - 1 ||
    parsedDate.getUTCDate() !== day
  ) {
    throw new Error(`Row ${rowNumber}: "${label}" must be a valid date.`);
  }

  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export default function ImportedCottonColumnUpdaterModal({
  records,
  fields,
  recordsLoading,
  onClose,
  onUploadSuccess,
}: {
  records: ImportedCottonUpdaterRecord[];
  fields: ImportedCottonUpdaterField[];
  recordsLoading: boolean;
  onClose: () => void;
  onUploadSuccess: () => void;
}) {
  const [selectedColumns, setSelectedColumns] = useState<string[]>([]);
  const [templateColumns, setTemplateColumns] = useState<string[]>([]);
  const [templateInvoices, setTemplateInvoices] = useState<string[]>([]);
  const [isDownloading, setIsDownloading] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [message, setMessage] = useState<ModalMessage | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const fieldsByName = new Map(fields.map((field) => [field.name, field]));
  const selectedFields = selectedColumns.flatMap((name) => {
    const field = fieldsByName.get(name);
    return field ? [field] : [];
  });
  const busy = recordsLoading || isDownloading || isUploading;

  const toggleColumn = (column: string) => {
    setSelectedColumns((current) =>
      current.includes(column)
        ? current.filter((selected) => selected !== column)
        : [...current, column],
    );
    setTemplateColumns([]);
    setTemplateInvoices([]);
  };

  const downloadTemplate = () => {
    if (selectedFields.length === 0 || recordsLoading) return;

    setIsDownloading(true);
    setTemplateColumns([]);
    setTemplateInvoices([]);
    setMessage({ text: "Preparing the column updater template...", type: "info" });
    try {
      const recordsByInvoice = new Map<string, ImportedCottonUpdaterRecord>();
      for (const record of records) {
        const invoiceNo = String(record.invoice_no ?? "").trim();
        if (!invoiceNo) continue;
        if (recordsByInvoice.has(invoiceNo)) {
          throw new Error(`Invoice number "${invoiceNo}" appears more than once. Invoice numbers must be unique to use this updater.`);
        }
        recordsByInvoice.set(invoiceNo, record);
      }

      const invoices = [...recordsByInvoice.entries()]
        .filter(([, record]) => selectedFields.some((field) => isBlank(record[field.name])))
        .map(([invoiceNo]) => invoiceNo)
        .sort((left, right) =>
          left.localeCompare(right, undefined, { numeric: true, sensitivity: "base" })
        );
      if (invoices.length === 0) {
        setMessage({ text: "No invoices have blank cells in the selected columns.", type: "info" });
        return;
      }

      const headers = [INVOICE_HEADER, ...selectedFields.map((field) => field.label)];
      const worksheet = XLSX.utils.aoa_to_sheet([
        headers,
        ...invoices.map((invoiceNo) => [invoiceNo, ...selectedFields.map(() => "")]),
      ]);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, "Column Updates");
      XLSX.writeFile(workbook, "imported_cotton_column_updater_template.xlsx");
      setTemplateColumns(selectedColumns);
      setTemplateInvoices(invoices);
      const invoicesWithAllSelectedValues = recordsByInvoice.size - invoices.length;
      const recordsWithoutInvoice = records.length - recordsByInvoice.size;
      setMessage({
        text: `Template downloaded with ${invoices.length} invoice numbers.` +
          (invoicesWithAllSelectedValues > 0
            ? ` ${invoicesWithAllSelectedValues} invoice(s) with all selected columns filled were omitted.`
            : "") +
          (recordsWithoutInvoice > 0
            ? ` ${recordsWithoutInvoice} record(s) without an invoice number were omitted.`
            : ""),
        type: "success",
      });
    } catch (downloadError) {
      console.error("Imported cotton column updater template download failed:", downloadError);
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
    try {
      const workbook = XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: true });
      const firstSheetName = workbook.SheetNames[0];
      if (!firstSheetName) throw new Error("The uploaded workbook has no worksheets.");

      const worksheet = workbook.Sheets[firstSheetName];
      const fields = templateColumns.flatMap((name) => {
        const field = fieldsByName.get(name);
        return field ? [field] : [];
      });
      const expectedHeaders = [INVOICE_HEADER, ...fields.map((field) => field.label)];
      const headerRows = XLSX.utils.sheet_to_json<unknown[]>(worksheet, { header: 1, blankrows: false });
      const headers = headerRows[0]?.map((header) => String(header ?? "")) ?? [];
      if (new Set(headers).size !== headers.length || headers.join("\u0000") !== expectedHeaders.join("\u0000")) {
        throw new Error("The uploaded file must use the downloaded template's Invoice No. and selected column headers.");
      }

      const invoiceRecordByNo = new Map<string, ImportedCottonUpdaterRecord>();
      for (const record of records) {
        const invoiceNo = String(record.invoice_no ?? "").trim();
        if (!invoiceNo) continue;
        if (invoiceRecordByNo.has(invoiceNo)) {
          throw new Error(`Invoice number "${invoiceNo}" appears more than once. Invoice numbers must be unique to use this updater.`);
        }
        invoiceRecordByNo.set(invoiceNo, record);
      }
      const allowedInvoices = new Set(templateInvoices);

      const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet, { defval: null });
      const populatedRows = rawRows.filter((row) =>
        fields.some((field) => !isBlank(row[field.label]))
      );
      if (populatedRows.length === 0) throw new Error("The uploaded file contains no column values to update.");

      const seenInvoices = new Set<string>();
      const rows = populatedRows.map((row, index) => {
        const rowNumber = index + 2;
        const invoiceNo = String(row[INVOICE_HEADER] ?? "").trim();
        if (!invoiceNo) throw new Error(`Row ${rowNumber}: Invoice No. is required when a column value is provided.`);
        if (seenInvoices.has(invoiceNo)) {
          throw new Error(`Invoice number "${invoiceNo}" appears more than once in the uploaded file.`);
        }
        seenInvoices.add(invoiceNo);
        if (!allowedInvoices.has(invoiceNo)) {
          throw new Error(`Row ${rowNumber}: invoice number "${invoiceNo}" was not included in the downloaded template.`);
        }
        const record = invoiceRecordByNo.get(invoiceNo);
        if (!record) throw new Error(`Row ${rowNumber}: invoice number "${invoiceNo}" was not found.`);

        const values: Record<string, string | number | boolean> = {};
        for (const field of fields) {
          const value = row[field.label];
          if (isBlank(value)) continue;

          if (field.type === "date") {
            values[field.name] = normalizeDate(value, field.label, rowNumber);
          } else if (field.type === "number" || field.type === "integer") {
            const numericValue = typeof value === "number" ? value : Number(String(value).trim());
            if (!Number.isFinite(numericValue) || (field.type === "integer" && !Number.isInteger(numericValue))) {
              throw new Error(`Row ${rowNumber}: "${field.label}" must contain a valid ${field.type === "integer" ? "whole " : ""}number.`);
            }
            values[field.name] = numericValue;
          } else if (field.type === "checkbox") {
            const booleanText = typeof value === "boolean" ? String(value) : String(value).trim().toLowerCase();
            if (booleanText !== "true" && booleanText !== "false") {
              throw new Error(`Row ${rowNumber}: "${field.label}" must be true or false.`);
            }
            values[field.name] = booleanText === "true";
          } else {
            values[field.name] = String(value).trim();
          }
        }
        return { invoiceNo, record, values };
      });

      for (let index = 0; index < rows.length; index += 1) {
        const row = rows[index];
        setMessage({
          text: `Updating ${index + 1} of ${rows.length} invoice numbers...`,
          type: "info",
        });
        const response = await fetch(`${API_BASE_URL}/api/imported-cotton/records/${encodeURIComponent(row.record.id)}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ values: row.values }),
        });
        let result: { success?: boolean; data?: unknown; error?: string };
        try {
          result = await response.json() as { success?: boolean; data?: unknown; error?: string };
        } catch {
          throw new Error("The imported cotton API returned an invalid response.");
        }
        if (!response.ok || !result.success || result.data === undefined) {
          throw new Error(result.error || `Failed to update invoice number "${row.invoiceNo}".`);
        }
        updated += 1;
      }

      setMessage({ text: `Updated ${updated} imported cotton record(s).`, type: "success" });
      onUploadSuccess();
    } catch (uploadError) {
      console.error("Imported cotton column updater upload failed:", uploadError);
      const detail = uploadError instanceof Error ? uploadError.message : "Failed to upload column updates.";
      setMessage({
        text: updated > 0 ? `Upload stopped after updating ${updated} record(s). ${detail}` : detail,
        type: "error",
      });
      if (updated > 0) onUploadSuccess();
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="imported-cotton-column-updater-title"
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-gray-100 bg-gray-50 p-5">
          <div>
            <h3 id="imported-cotton-column-updater-title" className="text-xl font-bold text-gray-800">
              Imported Cotton Column Updater
            </h3>
            <p className="mt-1 text-sm text-gray-500">
              The template includes only invoices missing values in at least one selected column. Fill in the blanks, then upload the workbook here.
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

        <div className="min-h-0 flex-1 space-y-4 overflow-auto p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-bold text-gray-800">Columns to update</p>
            <div className="flex gap-3 text-xs font-semibold">
              <button
                type="button"
                onClick={() => {
                  setSelectedColumns(fields.map((field) => field.name));
                  setTemplateColumns([]);
                  setTemplateInvoices([]);
                }}
                disabled={busy || fields.length === 0}
                className="text-red-700 hover:underline disabled:text-gray-400"
              >
                Select all
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedColumns([]);
                  setTemplateColumns([]);
                  setTemplateInvoices([]);
                }}
                disabled={busy || selectedColumns.length === 0}
                className="text-gray-600 hover:underline disabled:text-gray-400"
              >
                Clear
              </button>
            </div>
          </div>

          {recordsLoading ? (
            <p className="py-8 text-center text-sm text-gray-500">Loading imported cotton records...</p>
          ) : (
            <div className="max-h-64 overflow-y-auto rounded-lg border border-gray-200 p-3">
              <div className="grid gap-x-4 sm:grid-cols-2">
                {fields.map((field) => (
                  <label key={field.name} className="flex cursor-pointer items-center gap-2 py-1.5 text-sm text-gray-700">
                    <input
                      type="checkbox"
                      checked={selectedColumns.includes(field.name)}
                      onChange={() => toggleColumn(field.name)}
                      disabled={busy}
                      className="rounded border-gray-300 text-red-700 focus:ring-red-600"
                    />
                    <span>{field.label}</span>
                  </label>
                ))}
              </div>
              {fields.length === 0 && <p className="p-4 text-sm text-gray-500">No updatable columns were found.</p>}
            </div>
          )}

          <button
            type="button"
            onClick={downloadTemplate}
            disabled={busy || selectedFields.length === 0}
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
            Invoice numbers and headers must remain unchanged. Blank cells are ignored.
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
