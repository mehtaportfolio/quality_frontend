import { useCallback, useEffect, useState } from "react";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import * as XLSX from "xlsx";
import { API_BASE_URL } from "../../config";

interface TrackerCategory {
  key: string;
  label: string;
}

interface TrackerRow {
  period: string;
  values: Record<string, TrackerCell>;
}

interface TrackerCell {
  totalLots: number;
  totalBales: number;
}

interface TrackerOverallCell extends TrackerCell {
  hviTestedLots: number;
  hviTestedBales: number;
  trashLots: number;
  trashBales: number;
  moistureLots: number;
  moistureBales: number;
  afisLots: number;
  afisBales: number;
  sampledLots: number;
  sampledBales: number;
}

const TEST_GROUP_SUMMARY_ROWS: Array<{
  label: string;
  lotsKey: keyof TrackerOverallCell;
  balesKey: keyof TrackerOverallCell;
  className: string;
}> = [
  { label: "HVI Tested Lots", lotsKey: "hviTestedLots", balesKey: "hviTestedBales", className: "bg-blue-50 text-blue-900 border-blue-200" },
  { label: "Trash Lots", lotsKey: "trashLots", balesKey: "trashBales", className: "bg-amber-50 text-amber-900 border-amber-200" },
  { label: "Moisture Lots", lotsKey: "moistureLots", balesKey: "moistureBales", className: "bg-cyan-50 text-cyan-900 border-cyan-200" },
  { label: "AFIS Lots", lotsKey: "afisLots", balesKey: "afisBales", className: "bg-purple-50 text-purple-900 border-purple-200" },
  { label: "Sampling Lots", lotsKey: "sampledLots", balesKey: "sampledBales", className: "bg-green-50 text-green-900 border-green-200" },
];

const formatTrackerValue = (lots: number, bales: number) =>
  `${lots.toLocaleString()} / ${bales.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;

const getOverallTrackerValue = (values: Record<string, TrackerCell>) =>
  formatTrackerValue(
    Object.values(values).reduce((total, value) => total + value.totalLots, 0),
    Object.values(values).reduce((total, value) => total + value.totalBales, 0),
  );

export default function IndianCottonTracker({ onBack }: { onBack: () => void }) {
  const [categories, setCategories] = useState<TrackerCategory[]>([]);
  const [rows, setRows] = useState<TrackerRow[]>([]);
  const [overall, setOverall] = useState<Record<string, TrackerOverallCell>>({});
  const [asOfDate, setAsOfDate] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadTracker = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const now = new Date();
      const asOf = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
      const query = new URLSearchParams({ asOf });
      const response = await fetch(`${API_BASE_URL}/api/indian-cotton-results/cotton-tracker?${query.toString()}`);
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.error || "Failed to load Cotton Tracker.");
      }
      setCategories(result.categories);
      setRows(result.rows);
      setOverall(result.overall);
      setAsOfDate(result.asOf);
    } catch (loadError) {
      console.error("Failed to load Indian Cotton Tracker:", loadError);
      setError(loadError instanceof Error ? loadError.message : "Failed to load Cotton Tracker.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadTracker();
  }, [loadTracker]);

  const getExportRows = () => [
    ["Arrival Period", "Overall", ...categories.map((category) => category.label)],
    ...rows.map((row) => [
      row.period,
      getOverallTrackerValue(row.values),
      ...categories.map((category) => formatTrackerValue(
        row.values[category.key]?.totalLots ?? 0,
        row.values[category.key]?.totalBales ?? 0,
      )),
    ]),
    [
      "Overall",
      getOverallTrackerValue(overall),
      ...categories.map((category) => formatTrackerValue(
        overall[category.key]?.totalLots ?? 0,
        overall[category.key]?.totalBales ?? 0,
      )),
    ],
    ...TEST_GROUP_SUMMARY_ROWS.map((summaryRow) => [
      summaryRow.label,
      formatTrackerValue(
        Object.values(overall).reduce((total, value) => total + value[summaryRow.lotsKey], 0),
        Object.values(overall).reduce((total, value) => total + value[summaryRow.balesKey], 0),
      ),
      ...categories.map((category) => formatTrackerValue(
        overall[category.key]?.[summaryRow.lotsKey] ?? 0,
        overall[category.key]?.[summaryRow.balesKey] ?? 0,
      )),
    ]),
  ];

  const downloadExcel = () => {
    const worksheet = XLSX.utils.aoa_to_sheet(getExportRows());
    worksheet["!cols"] = [{ wch: 28 }, { wch: 20 }, ...categories.map(() => ({ wch: 20 }))];
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Cotton Tracker");
    XLSX.writeFile(workbook, `indian_cotton_tracker_${asOfDate || "today"}.xlsx`);
  };

  const downloadPdf = () => {
    const doc = new jsPDF("l", "mm", "a4");
    const pageWidth = doc.internal.pageSize.getWidth();
    doc.setFontSize(15);
    doc.setFont("helvetica", "bold");
    doc.text("Cotton Tracker", pageWidth / 2, 12, { align: "center" });
    doc.setFontSize(9);
    doc.setFont("helvetica", "normal");
    doc.text(`Arrival stock as of ${asOfDate || "today"} (bargains / bales)`, 10, 19);

    const exportRows = getExportRows();
    autoTable(doc, {
      head: [exportRows[0]],
      body: exportRows.slice(1),
      startY: 23,
      margin: { left: 10, right: 10 },
      theme: "grid",
      styles: { fontSize: 7, cellPadding: 1.5, halign: "center" },
      headStyles: { fillColor: [31, 78, 83], textColor: [255, 255, 255] },
      columnStyles: { 0: { halign: "left", cellWidth: 35 } },
      horizontalPageBreak: true,
      horizontalPageBreakRepeat: 0,
      didParseCell: (cellData) => {
        if (cellData.section === "body" && cellData.row.index >= rows.length) {
          cellData.cell.styles.fontStyle = "bold";
          cellData.cell.styles.fillColor = cellData.row.index === rows.length
            ? [204, 235, 231]
            : [243, 244, 246];
        }
      },
    });
    doc.save(`indian_cotton_tracker_${asOfDate || "today"}.pdf`);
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
            <h2 className="text-xl font-bold text-gray-800">Cotton Tracker</h2>
            <p className="mt-1 text-sm text-gray-500">
              Cells show bargain count / Original Stock bales · As of {asOfDate || "today"}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={downloadPdf}
            disabled={loading || Boolean(error) || rows.length === 0}
            aria-label="Download Cotton Tracker as PDF"
            title="Download PDF"
            className="inline-flex items-center gap-2 rounded-lg border border-red-200 px-3 py-2 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <svg aria-hidden="true" className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M6 2h9l5 5v15H6z" />
              <path d="M14 2v6h6M9 14h6M9 17h4" />
            </svg>
            PDF
          </button>
          <button
            type="button"
            onClick={downloadExcel}
            disabled={loading || Boolean(error) || rows.length === 0}
            aria-label="Download Cotton Tracker as Excel"
            title="Download Excel"
            className="inline-flex items-center gap-2 rounded-lg border border-green-200 px-3 py-2 text-sm font-semibold text-green-700 hover:bg-green-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <svg aria-hidden="true" className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 3h11l5 5v13H4z" />
              <path d="M15 3v5h5M8 12l5 6M13 12l-5 6" />
            </svg>
            Excel
          </button>
          <button
            type="button"
            onClick={() => void loadTracker()}
            disabled={loading}
            className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading ? "Loading..." : "Refresh"}
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
          <span>{error}</span>
          <button type="button" onClick={() => void loadTracker()} className="font-semibold underline">
            Retry
          </button>
        </div>
      )}

      <div className="max-h-[70vh] overflow-auto rounded-lg border border-gray-200">
        <table className="min-w-max border-collapse text-left text-xs">
          <thead className="sticky top-0 z-10 bg-gray-100 text-gray-700">
            <tr>
              <th scope="col" className="sticky left-0 z-20 whitespace-nowrap border-b border-r border-gray-200 bg-gray-100 px-3 py-3 font-bold">
                Arrival Period
              </th>
              <th scope="col" className="min-w-36 whitespace-nowrap border-b border-r border-gray-200 px-3 py-3 text-center font-bold">
                Overall
              </th>
              {categories.map((category) => (
                <th key={category.key} scope="col" className="min-w-36 whitespace-nowrap border-b border-r border-gray-200 px-3 py-3 text-center font-bold">
                  {category.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {rows.map((row) => (
              <tr key={row.period} className="hover:bg-gray-50">
                <th scope="row" className="sticky left-0 z-10 whitespace-nowrap border-r border-gray-100 bg-white px-3 py-2 text-center font-semibold text-gray-800">
                  {row.period}
                </th>
                <td className="whitespace-nowrap border-r border-gray-100 px-3 py-2 text-center font-semibold text-gray-700">
                  {getOverallTrackerValue(row.values)}
                </td>
                {categories.map((category) => (
                  <td key={category.key} className="whitespace-nowrap border-r border-gray-100 px-3 py-2 text-center text-gray-700">
                    {formatTrackerValue(
                      row.values[category.key]?.totalLots ?? 0,
                      row.values[category.key]?.totalBales ?? 0,
                    )}
                  </td>
                ))}
              </tr>
            ))}
            {!loading && !error && rows.length === 0 && (
              <tr>
                <td colSpan={Math.max(categories.length + 2, 1)} className="px-4 py-10 text-center text-sm text-gray-500">
                  No arrival stock data found.
                </td>
              </tr>
            )}
          </tbody>
          {rows.length > 0 && (
            <tfoot className="sticky bottom-0 z-10 bg-teal-50 font-bold text-teal-900">
              <tr>
                <th scope="row" className="sticky left-0 z-20 whitespace-nowrap border-r border-t border-teal-200 bg-teal-50 px-3 py-3 text-center">
                  Overall
                </th>
                <td className="whitespace-nowrap border-r border-t border-teal-200 px-3 py-3 text-center">
                  {getOverallTrackerValue(overall)}
                </td>
                {categories.map((category) => (
                  <td key={category.key} className="whitespace-nowrap border-r border-t border-teal-200 px-3 py-3 text-center">
                    {formatTrackerValue(
                      overall[category.key]?.totalLots ?? 0,
                      overall[category.key]?.totalBales ?? 0,
                    )}
                  </td>
                ))}
              </tr>
              {TEST_GROUP_SUMMARY_ROWS.map((summaryRow) => (
                <tr key={summaryRow.label} className={summaryRow.className}>
                  <th scope="row" className={`sticky left-0 z-20 whitespace-nowrap border-r border-t px-3 py-3 text-center ${summaryRow.className}`}>
                    {summaryRow.label}
                  </th>
                  <td className={`whitespace-nowrap border-r border-t px-3 py-3 text-center ${summaryRow.className}`}>
                    {formatTrackerValue(
                      Object.values(overall).reduce((total, value) => total + value[summaryRow.lotsKey], 0),
                      Object.values(overall).reduce((total, value) => total + value[summaryRow.balesKey], 0),
                    )}
                  </td>
                  {categories.map((category) => (
                    <td key={category.key} className={`whitespace-nowrap border-r border-t px-3 py-3 text-center ${summaryRow.className}`}>
                      {formatTrackerValue(
                        overall[category.key]?.[summaryRow.lotsKey] ?? 0,
                        overall[category.key]?.[summaryRow.balesKey] ?? 0,
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tfoot>
          )}
        </table>
        {loading && <p className="px-4 py-8 text-center text-sm text-gray-500">Loading arrival stock data...</p>}
      </div>
    </section>
  );
}
