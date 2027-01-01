import React, { useState, useMemo, useEffect } from "react";
import * as XLSX from "xlsx";
import ExcelJS from "exceljs";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { useRolePermissions, type Role } from "../../hooks/useRolePermissions";
import { API_BASE_URL } from "../../config";
import { calculateHviGradeDistribution, findHviInvoiceColumn } from "../../utils/hviGradeDistribution";

/* ====== CONFIG ====== */
const excludedCols = ["LEAF", "CG", "AREA", "COUNT", "MAT", "SCI", "CSP"];
const COTTON_DISTRIBUTION_PARAMETER_HEADERS = ["MIC", "LEN", "UNIF", "STR", "RD", "+B", "SFI", "ELG", "TRASH"] as const;
/* ==================== */

interface SectionData {
  header: string[];
  rows: any[][];
}

interface CottonCriterion {
  id: number;
  parameter: string;
  operator: string;
  criteria_value: number;
  percent_value: number | null;
}

interface CottonGrade {
  id: string;
  parameter: string | null;
  grade: string | null;
  limit: string | null;
}

function sortCottonGrades(grades: CottonGrade[]): CottonGrade[] {
  return [...grades].sort((left, right) =>
    (left.parameter || "").localeCompare(right.parameter || "", undefined, { numeric: true, sensitivity: "base" }) ||
    (left.grade || "").localeCompare(right.grade || "", undefined, { numeric: true, sensitivity: "base" })
  );
}

interface CottonDistributionProps {
  user: {
    role: Role;
    full_name: string;
    id: string;
  };
  onBack: () => void;
}

const CottonDistribution: React.FC<CottonDistributionProps> = ({ user, onBack }) => {
  const permissions = useRolePermissions(user.role);
  const [rows, setRows] = useState<any[][]>([]);
  const [header, setHeader] = useState<string[]>([]);
  const [uniqueLots, setUniqueLots] = useState<string[]>([]);
  const [uniqueInvoices, setUniqueInvoices] = useState<string[]>([]);
  const [selectedLots, setSelectedLots] = useState<Set<string>>(new Set());
  const [selectedInvoices, setSelectedInvoices] = useState<Set<string>>(new Set());
  const [pdfHeader, setPdfHeader] = useState("Bale Summary Report");
  const [pdfRemarks, setPdfRemarks] = useState("");
  const [showPdfModal, setShowPdfModal] = useState(false);
  const [activeView, setActiveView] = useState<"distribution" | "averages" | "hvi-grade-distribution">("distribution");
  const [criteria, setCriteria] = useState<CottonCriterion[]>([]);
  const [criteriaDraft, setCriteriaDraft] = useState<CottonCriterion[]>([]);
  const [criteriaLoaded, setCriteriaLoaded] = useState(false);
  const [criteriaError, setCriteriaError] = useState("");
  const [isEditingCriteria, setIsEditingCriteria] = useState(false);
  const [isSavingCriteria, setIsSavingCriteria] = useState(false);
  const [isUpdatingAverageResults, setIsUpdatingAverageResults] = useState(false);
  const [averageResultsUpdateMessage, setAverageResultsUpdateMessage] = useState("");
  const [averageResultsUpdateError, setAverageResultsUpdateError] = useState("");
  const [showGradeLimitModal, setShowGradeLimitModal] = useState(false);
  const [gradeRows, setGradeRows] = useState<CottonGrade[]>([]);
  const [gradeLoading, setGradeLoading] = useState(false);
  const [gradeError, setGradeError] = useState("");
  const [selectedGradeParameter, setSelectedGradeParameter] = useState("");
  const [gradeSaveError, setGradeSaveError] = useState("");
  const [gradeMessage, setGradeMessage] = useState("");
  const [isSavingGrade, setIsSavingGrade] = useState(false);
  const [gradeForm, setGradeForm] = useState({ parameter: "", grade: "", limit: "" });
  const [editingGradeId, setEditingGradeId] = useState<string | null>(null);
  const [editingGradeForm, setEditingGradeForm] = useState({ parameter: "", grade: "", limit: "" });
  const [isUpdatingGrade, setIsUpdatingGrade] = useState(false);
  const [gradeUpdateError, setGradeUpdateError] = useState("");
  const [gradeUpdateMessage, setGradeUpdateMessage] = useState("");
  const [deletingGradeId, setDeletingGradeId] = useState<string | null>(null);
  const [gradeDeleteError, setGradeDeleteError] = useState("");
  const [gradeDeleteMessage, setGradeDeleteMessage] = useState("");
  const [hviGradeRules, setHviGradeRules] = useState<CottonGrade[]>([]);
  const [isLoadingHviGradeRules, setIsLoadingHviGradeRules] = useState(false);
  const [hviGradeRulesError, setHviGradeRulesError] = useState("");
  const [isSavingHviDistribution, setIsSavingHviDistribution] = useState(false);
  const [hviDistributionSaveError, setHviDistributionSaveError] = useState("");
  const [hviDistributionSaveMessage, setHviDistributionSaveMessage] = useState("");
  
  const [sectionBlocks, setSectionBlocks] = useState<Record<string, any[][]>>({});
  const [sectionOrder, setSectionOrder] = useState<string[]>([]);
  const [selectedSections, setSelectedSections] = useState<Set<string>>(new Set());
  const [showSectionDropdown, setShowSectionDropdown] = useState(false);
  const [showLotDropdown, setShowLotDropdown] = useState(false);
  const [showInvoiceDropdown, setShowInvoiceDropdown] = useState(false);

  const gradeParameters = [...new Set(
    gradeRows.map((row) => row.parameter?.trim()).filter((parameter): parameter is string => Boolean(parameter))
  )].sort((left, right) => left.localeCompare(right, undefined, { numeric: true, sensitivity: "base" }));
  const filteredGradeRows = selectedGradeParameter
    ? gradeRows.filter((row) => row.parameter === selectedGradeParameter)
    : gradeRows;

  const availableLots = useMemo(() => {
    const invoiceLots = new Set(
      rows
        .filter((row) => selectedInvoices.has(String(row[0] ?? "").trim()))
        .map((row) => String(row[1] ?? "").trim())
        .filter(Boolean)
    );
    return uniqueLots.filter((lot) => invoiceLots.has(lot));
  }, [rows, selectedInvoices, uniqueLots]);

  const resetState = () => {
    setRows([]);
    setHeader([]);
    setUniqueLots([]);
    setUniqueInvoices([]);
    setSelectedLots(new Set());
    setSelectedInvoices(new Set());
    setActiveView("distribution");
    setSectionBlocks({});
    setSectionOrder([]);
    setSelectedSections(new Set());
    setAverageResultsUpdateMessage("");
    setAverageResultsUpdateError("");
    setHviGradeRules([]);
    setHviGradeRulesError("");
    setHviDistributionSaveError("");
    setHviDistributionSaveMessage("");
  };

  const roundTo = (num: number, decimals: number) => {
    return Math.round(num * Math.pow(10, decimals)) / Math.pow(10, decimals);
  };

  const computeDecimalsForStep = (step: number) => {
    if (step >= 1) return 0;
    const s = String(step);
    if (s.includes(".")) return s.split(".")[1].length;
    return 0;
  };

  const cleanNumericValue = (val: any): number | null => {
    if (val === null || val === undefined || (typeof val === "string" && val.trim() === "")) return null;
    const n = Number(val);
    return Number.isFinite(n) ? n : null;
  };

  const formatNum = (n: number) => {
    return n.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 4 });
  };

  const formatAverageParameterHeader = (name: string) => {
    const aliases: Record<string, string> = {
      MIC: "MIC",
      MICRON: "MIC",
      LEN: "LEN",
      LENGTH: "LEN",
      UNIF: "UNIF",
      STR: "STR",
      STRENGTH: "STR",
      ELONG: "ELG",
      ELG: "ELG",
    };
    return aliases[name.trim().toUpperCase()] || name;
  };

  const summarizeParameterValues = (values: number[]) => {
    if (values.length === 0) return { max: null, min: null, cv: null };
    const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
    const variance = values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length;
    return {
      max: Math.max(...values),
      min: Math.min(...values),
      cv: mean === 0 ? null : (Math.sqrt(variance) / Math.abs(mean)) * 100,
    };
  };

  const averageResults = useMemo(() => {
    const filtered = rows.filter((row) =>
      selectedLots.has(String(row[1]).trim()) &&
      selectedInvoices.has(String(row[0]).trim())
    );
    const parameterColumns = header
      .map((name, index) => ({ name: String(name).trim(), index }))
      .filter(({ name, index }) => index >= 2 && name && filtered.some((row) => cleanNumericValue(row[index]) !== null));
    const micColumnIndex = header.findIndex((name) => {
      const normalizedName = String(name).trim().toUpperCase();
      return normalizedName === "MIC" || normalizedName === "MICRON";
    });
    const byLot = new Map<string, Map<number, number[]>>();
    const baleCounts = new Map<string, number>();
    const belowMicThresholdCounts = new Map<string, number>();

    filtered.forEach((row) => {
      const lot = String(row[1] ?? "").trim();
      if (!lot) return;
      baleCounts.set(lot, (baleCounts.get(lot) || 0) + 1);
      if (micColumnIndex >= 0 && (cleanNumericValue(row[micColumnIndex]) ?? Infinity) < 3.8) {
        belowMicThresholdCounts.set(lot, (belowMicThresholdCounts.get(lot) || 0) + 1);
      }
      if (!byLot.has(lot)) byLot.set(lot, new Map());
      const lotParameters = byLot.get(lot)!;
      parameterColumns.forEach(({ index }) => {
        const value = cleanNumericValue(row[index]);
        if (value === null) return;
        const values = lotParameters.get(index) || [];
        values.push(value);
        lotParameters.set(index, values);
      });
    });

    const lots = Array.from(byLot, ([lot, valuesByColumn]) => ({
      lot,
      totalBales: baleCounts.get(lot) || 0,
      belowMicThresholdBales: belowMicThresholdCounts.get(lot) || 0,
      averages: parameterColumns.map(({ index }) => {
        const values = valuesByColumn.get(index) || [];
        return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
      }),
      statistics: parameterColumns.map(({ index }) => summarizeParameterValues(valuesByColumn.get(index) || [])),
    }));
    const overall = parameterColumns.map(({ index }) => {
      const values = filtered.map((row) => cleanNumericValue(row[index])).filter((value): value is number => value !== null);
      return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
    });
    const overallStatistics = parameterColumns.map(({ index }) => summarizeParameterValues(
      filtered.map((row) => cleanNumericValue(row[index])).filter((value): value is number => value !== null)
    ));
    const overallBelowMicThresholdBales = micColumnIndex < 0
      ? 0
      : filtered.filter((row) => (cleanNumericValue(row[micColumnIndex]) ?? Infinity) < 3.8).length;

    return {
      parameterColumns,
      lots,
      overall,
      overallStatistics,
      totalBales: filtered.length,
      overallBelowMicThresholdBales,
    };
  }, [header, rows, selectedLots, selectedInvoices]);

  const hviGradeDistribution = useMemo(
    () => calculateHviGradeDistribution(header, rows, hviGradeRules, selectedInvoices),
    [header, rows, hviGradeRules, selectedInvoices]
  );

  const updateAverageResults = async () => {
    if (averageResults.lots.length === 0) return;

    setIsUpdatingAverageResults(true);
    setAverageResultsUpdateMessage("");
    setAverageResultsUpdateError("");
    try {
      const normalizeHeader = (name: string) =>
        name.trim().toUpperCase().replace(/[._-]+/g, " ").replace(/\s+/g, " ").trim();
      const findParameterIndex = (aliases: string[]) => averageResults.parameterColumns.findIndex(
        ({ name }) => aliases.includes(normalizeHeader(name))
      );
      const parameterIndexes = {
        mic: findParameterIndex(["MIC", "MICRON"]),
        len: findParameterIndex(["LEN", "LENGTH"]),
        ui: findParameterIndex(["UI", "UNIF"]),
        str: findParameterIndex(["STR", "STRENGTH"]),
        rd: findParameterIndex(["RD"]),
        plusB: findParameterIndex(["+B", "PLUS B"]),
        sfi: findParameterIndex(["SFI"]),
        elong: findParameterIndex(["ELG", "ELONG", "ELONGATION"]),
        trash: findParameterIndex(["TRASH", "TRASH%"]),
      };
      const getAverage = (averages: Array<number | null>, index: number) =>
        index < 0 ? null : averages[index] ?? null;
      const getStatistic = (
        statistics: Array<{ max: number | null; min: number | null; cv: number | null }>,
        index: number,
        kind: "max" | "min" | "cv"
      ) => index < 0 ? null : statistics[index]?.[kind] ?? null;
      const invoiceColumnIndex = header.findIndex((name) =>
        ["INVOICE NO", "INVOICE NUMBER", "INVOICE"].includes(normalizeHeader(name))
      );
      const results = averageResults.lots.map((lotResult) => {
        const invoiceNumbers = invoiceColumnIndex < 0
          ? []
          : [...new Set(rows
            .filter((row) =>
              String(row[1] ?? "").trim() === lotResult.lot &&
              selectedInvoices.has(String(row[0] ?? "").trim())
            )
            .map((row) => String(row[invoiceColumnIndex] ?? "").trim())
            .filter(Boolean))];

        return {
          lot_no: lotResult.lot,
          "no of bales": lotResult.totalBales,
          "fine_mic_below_3.8": lotResult.belowMicThresholdBales,
          avg_mic: getAverage(lotResult.averages, parameterIndexes.mic),
          max_mic: getStatistic(lotResult.statistics, parameterIndexes.mic, "max"),
          min_mic: getStatistic(lotResult.statistics, parameterIndexes.mic, "min"),
          mic_cv: getStatistic(lotResult.statistics, parameterIndexes.mic, "cv"),
          len: getAverage(lotResult.averages, parameterIndexes.len),
          ui: getAverage(lotResult.averages, parameterIndexes.ui),
          str: getAverage(lotResult.averages, parameterIndexes.str),
          rd: getAverage(lotResult.averages, parameterIndexes.rd),
          "avg plus_b": getAverage(lotResult.averages, parameterIndexes.plusB),
          max_b: getStatistic(lotResult.statistics, parameterIndexes.plusB, "max"),
          min_b: getStatistic(lotResult.statistics, parameterIndexes.plusB, "min"),
          plus_b_cv: getStatistic(lotResult.statistics, parameterIndexes.plusB, "cv"),
          "invoice no": invoiceNumbers.length > 0 ? invoiceNumbers.join(", ") : null,
          sfi: getAverage(lotResult.averages, parameterIndexes.sfi),
          elong: getAverage(lotResult.averages, parameterIndexes.elong),
          trash: getAverage(lotResult.averages, parameterIndexes.trash),
        };
      });
      const response = await fetch(`${API_BASE_URL}/api/cotton/supplier-hvi-results`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ results }),
      });
      let result: {
        success?: boolean;
        updated?: number;
        importedCottonUpdated?: number;
        error?: string;
      };
      try {
        result = await response.json() as {
          success?: boolean;
          updated?: number;
          importedCottonUpdated?: number;
          error?: string;
        };
      } catch {
        throw new Error("The supplier HVI results API returned an invalid response.");
      }
      if (!response.ok || !result.success) {
        throw new Error(result.error || "Failed to update supplier HVI results.");
      }
      setAverageResultsUpdateMessage(
        `Updated ${result.updated ?? results.length} lot results and synchronized HVI data for ${result.importedCottonUpdated ?? 0} imported cotton records.`
      );
    } catch (error) {
      console.error("Failed to update supplier HVI results:", error);
      setAverageResultsUpdateError(
        error instanceof Error ? error.message : "Failed to update supplier HVI results."
      );
    } finally {
      setIsUpdatingAverageResults(false);
    }
  };

  const averageDisplayColumns = averageResults.parameterColumns.flatMap(({ name }, parameterIndex) => {
    const normalizedName = name.trim().toUpperCase();
    const isMic = normalizedName === "MIC" || normalizedName === "MICRON";
    const isPlusB = normalizedName === "+B";
    const columns: Array<{ parameterIndex: number; kind: "average" | "max" | "min" | "cv"; label: string; highlightAbove?: number }> = [
      { parameterIndex, kind: "average", label: formatAverageParameterHeader(name) },
    ];
    if (isMic || isPlusB) {
      const metricLabel = isMic ? "MIC" : "+B";
      columns.push(
        { parameterIndex, kind: "max", label: `${metricLabel} MAX` },
        { parameterIndex, kind: "min", label: `${metricLabel} MIN` },
        { parameterIndex, kind: "cv", label: `${metricLabel} CV%`, highlightAbove: isMic ? 4.5 : 5 },
      );
    }
    return columns;
  });

  const formatAverageRow = (averages: Array<number | null>, statistics: Array<{ max: number | null; min: number | null; cv: number | null }>) =>
    averageDisplayColumns.map(({ parameterIndex, kind }) => {
      const value = kind === "average" ? averages[parameterIndex] : statistics[parameterIndex]?.[kind];
      if (value === null || value === undefined) return "N/A";
      const parameterName = averageResults.parameterColumns[parameterIndex].name.trim().toUpperCase();
      const isMic = parameterName === "MIC" || parameterName === "MICRON";
      const decimalPlaces = isMic && kind !== "cv" ? 2 : 1;
      return kind === "cv" ? `${value.toFixed(decimalPlaces)}%` : value.toFixed(decimalPlaces);
    });

  const formatOverallStatisticRow = (kind: "min" | "max" | "range" | "cv") =>
    averageDisplayColumns.map(({ parameterIndex, kind: displayKind }) => {
      if (displayKind !== "average") return "";
      const statistics = averageResults.overallStatistics[parameterIndex];
      const value = kind === "range"
        ? statistics.max !== null && statistics.min !== null ? statistics.max - statistics.min : null
        : statistics[kind];
      if (value === null) return "N/A";
      const parameterName = averageResults.parameterColumns[parameterIndex].name.trim().toUpperCase();
      const isMic = parameterName === "MIC" || parameterName === "MICRON";
      const decimalPlaces = isMic && (kind === "min" || kind === "max") ? 2 : 1;
      return kind === "cv" ? `${value.toFixed(decimalPlaces)}%` : value.toFixed(decimalPlaces);
    });

  const overallStatisticRows = [
    { label: "Overall Min", kind: "min" as const },
    { label: "Overall Max", kind: "max" as const },
    { label: "Overall Range", kind: "range" as const },
    { label: "Overall CV%", kind: "cv" as const },
  ];

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    resetState();

    const data = await file.arrayBuffer();
    const workbook = XLSX.read(data, { type: "array" });

    const combined: any[][] = [];
    let headerCopied = false;
    workbook.SheetNames.forEach((name) => {
      const sheetAOA = XLSX.utils.sheet_to_json<any[]>(workbook.Sheets[name], { header: 1, defval: "" });
      if (!sheetAOA || sheetAOA.length === 0) return;
      if (!headerCopied) {
        combined.push(sheetAOA[0]);
        headerCopied = true;
      }
      for (let r = 1; r < sheetAOA.length; r++) {
        const row = sheetAOA[r];
        if (!row || row.every((v) => String(v).trim() === "")) continue;
        if (row.some((v) => String(v).toLowerCase().includes("total"))) continue;
        combined.push(row);
      }
    });

    if (combined.length < 2) {
      alert("No data rows found after merging sheets.");
      return;
    }

    const h = combined[0].map(val => String(val || "").trim());
    const r = combined.slice(1);

    setHeader(h);
    setRows(r);

    const lots = [...new Set(r.map((row) => String(row[1] || "").trim()).filter(Boolean))];
    const invoiceColumn = findHviInvoiceColumn(h);
    const invoices = [...new Set(
      r.map((row) => String(row[invoiceColumn] ?? "").trim()).filter(Boolean)
    )];

    setUniqueLots(lots);
    setUniqueInvoices(invoices);
    setSelectedLots(new Set(lots));
    setSelectedInvoices(new Set(invoices));
  };

  const downloadTemplate = () => {
    const headers = ["Invoice No", "Lot No", ...COTTON_DISTRIBUTION_PARAMETER_HEADERS];
    const aoa = [headers];
    for (let i = 0; i < 5; i++) {
      aoa.push(new Array(headers.length).fill(""));
    }
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Template");
    XLSX.writeFile(wb, "Sample_Template.xlsx");
  };

  const fetchCottonGrades = async () => {
    const response = await fetch(`${API_BASE_URL}/api/cotton/grades`);
    let result: { success?: boolean; data?: CottonGrade[]; error?: string };
    try {
      result = await response.json() as { success?: boolean; data?: CottonGrade[]; error?: string };
    } catch {
      throw new Error("The cotton grades API returned an invalid response.");
    }
    if (!response.ok || !result.success || !Array.isArray(result.data)) {
      throw new Error(result.error || "Failed to load cotton grades.");
    }
    return sortCottonGrades(result.data);
  };

  const openGradeLimitModal = async () => {
    setShowGradeLimitModal(true);
    setSelectedGradeParameter("");
    setGradeLoading(true);
    setGradeError("");
    setGradeSaveError("");
    setGradeMessage("");
    try {
      const grades = await fetchCottonGrades();
      setGradeRows(grades);
      setHviGradeRules(grades);
    } catch (error) {
      console.error("Cotton grades fetch failed:", error);
      setGradeError(error instanceof Error ? error.message : "Failed to load cotton grades.");
    } finally {
      setGradeLoading(false);
    }
  };

  const openHviGradeDistribution = async () => {
    setActiveView("hvi-grade-distribution");
    setIsLoadingHviGradeRules(true);
    setHviGradeRulesError("");
    setHviDistributionSaveError("");
    setHviDistributionSaveMessage("");
    try {
      setHviGradeRules(await fetchCottonGrades());
    } catch (error) {
      console.error("HVI grade distribution grade master fetch failed:", error);
      setHviGradeRulesError(error instanceof Error ? error.message : "Failed to load HVI grade rules.");
    } finally {
      setIsLoadingHviGradeRules(false);
    }
  };

  const updateHviGradeDistribution = async () => {
    setIsSavingHviDistribution(true);
    setHviDistributionSaveError("");
    setHviDistributionSaveMessage("");
    try {
      const response = await fetch(`${API_BASE_URL}/api/cotton/hvi-grade-distribution/replace`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows: hviGradeDistribution.rows }),
      });
      let result: { success?: boolean; updated?: number; error?: string };
      try {
        result = await response.json() as { success?: boolean; updated?: number; error?: string };
      } catch {
        throw new Error("The HVI grade distribution API returned an invalid response.");
      }
      if (!response.ok || !result.success) {
        throw new Error(result.error || "Failed to update the HVI grade distribution.");
      }
      const invoiceCount = new Set(hviGradeDistribution.rows.map((row) => row.invoice_no)).size;
      setHviDistributionSaveMessage(
        `Replaced ${result.updated ?? hviGradeDistribution.rows.length} grade groups across ${invoiceCount} invoice(s).`
      );
    } catch (error) {
      console.error("HVI grade distribution update failed:", error);
      setHviDistributionSaveError(
        error instanceof Error ? error.message : "Failed to update the HVI grade distribution."
      );
    } finally {
      setIsSavingHviDistribution(false);
    }
  };

  const addCottonGrade = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setIsSavingGrade(true);
    setGradeSaveError("");
    setGradeMessage("");
    try {
      const response = await fetch(`${API_BASE_URL}/api/cotton/grades`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(gradeForm),
      });
      let result: { success?: boolean; data?: CottonGrade; error?: string };
      try {
        result = await response.json() as { success?: boolean; data?: CottonGrade; error?: string };
      } catch {
        throw new Error("The cotton grades API returned an invalid response.");
      }
      if (!response.ok || !result.success || !result.data) {
        throw new Error(result.error || "Failed to add the cotton grade.");
      }
      const addedGrade = result.data;
      setGradeRows((current) => sortCottonGrades([...current, addedGrade]));
      setHviGradeRules((current) => sortCottonGrades([...current, addedGrade]));
      setSelectedGradeParameter(addedGrade.parameter || "");
      setGradeForm({ parameter: "", grade: "", limit: "" });
      setGradeMessage("Grade added successfully.");
    } catch (error) {
      console.error("Cotton grade creation failed:", error);
      setGradeSaveError(error instanceof Error ? error.message : "Failed to add the cotton grade.");
    } finally {
      setIsSavingGrade(false);
    }
  };

  const startGradeEdit = (row: CottonGrade) => {
    setEditingGradeId(row.id);
    setEditingGradeForm({
      parameter: row.parameter || "",
      grade: row.grade || "",
      limit: row.limit || "",
    });
    setGradeUpdateError("");
    setGradeUpdateMessage("");
  };

  const saveGradeEdit = async (id: string) => {
    setIsUpdatingGrade(true);
    setGradeUpdateError("");
    setGradeUpdateMessage("");
    try {
      const response = await fetch(`${API_BASE_URL}/api/cotton/grades/${encodeURIComponent(id)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editingGradeForm),
      });
      let result: { success?: boolean; data?: CottonGrade; error?: string };
      try {
        result = await response.json() as { success?: boolean; data?: CottonGrade; error?: string };
      } catch {
        throw new Error("The cotton grades API returned an invalid response.");
      }
      if (!response.ok || !result.success || !result.data) {
        throw new Error(result.error || "Failed to update the cotton grade.");
      }
      const updatedGrade = result.data;
      setGradeRows((current) => sortCottonGrades(
        current.map((row) => row.id === id ? updatedGrade : row)
      ));
      setHviGradeRules((current) => sortCottonGrades(
        current.map((row) => row.id === id ? updatedGrade : row)
      ));
      setEditingGradeId(null);
      setGradeUpdateMessage("Grade updated successfully.");
    } catch (error) {
      console.error("Cotton grade update failed:", error);
      setGradeUpdateError(error instanceof Error ? error.message : "Failed to update the cotton grade.");
    } finally {
      setIsUpdatingGrade(false);
    }
  };

  const deleteCottonGrade = async (row: CottonGrade) => {
    if (user.role !== "Admin" || !window.confirm(
      `Delete grade ${row.grade || ""} for ${row.parameter || ""}?`
    )) {
      return;
    }

    setDeletingGradeId(row.id);
    setGradeDeleteError("");
    setGradeDeleteMessage("");
    try {
      const response = await fetch(`${API_BASE_URL}/api/cotton/grades/${encodeURIComponent(row.id)}`, {
        method: "DELETE",
      });
      let result: { success?: boolean; error?: string };
      try {
        result = await response.json() as { success?: boolean; error?: string };
      } catch {
        throw new Error("The cotton grades API returned an invalid response.");
      }
      if (!response.ok || !result.success) {
        throw new Error(result.error || "Failed to delete the cotton grade.");
      }

      setGradeRows((current) => current.filter((grade) => grade.id !== row.id));
      setHviGradeRules((current) => current.filter((grade) => grade.id !== row.id));
      if (
        selectedGradeParameter === row.parameter &&
        gradeRows.filter((grade) => grade.id !== row.id && grade.parameter === row.parameter).length === 0
      ) {
        setSelectedGradeParameter("");
      }
      setGradeDeleteMessage("Grade deleted successfully.");
    } catch (error) {
      console.error("Cotton grade deletion failed:", error);
      setGradeDeleteError(error instanceof Error ? error.message : "Failed to delete the cotton grade.");
    } finally {
      setDeletingGradeId(null);
    }
  };

  const recomputeSections = () => {
    if (rows.length === 0) return;

    const filtered = rows.filter((r) =>
      selectedLots.has(String(r[1]).trim()) &&
      selectedInvoices.has(String(r[0]).trim())
    );
    const totalBales = filtered.length;

    const newSectionBlocks: Record<string, any[][]> = {};
    const newSectionOrder: string[] = [];

    // === Lot vs Bale ===
    const lotCounts: Record<string, number> = {};
    filtered.forEach((r) => {
      const lot = r[1] !== undefined ? String(r[1]).trim() : "";
      if (!lot) return;
      lotCounts[lot] = (lotCounts[lot] || 0) + 1;
    });
    const lotAOA: any[][] = [["Lot No", "No. of Bales"]];
    Object.entries(lotCounts).forEach(([lot, count]) => lotAOA.push([lot, count]));
    lotAOA.push(["Total", totalBales]);

    newSectionBlocks["Lot vs No. of Bales"] = lotAOA;
    newSectionOrder.push("Lot vs No. of Bales");

    // === Criteria Summary ===
    const sourceParameters: Record<string, string[]> = {
      MIC: ["MIC", "MICRON"],
      UHML: ["LEN", "LENGTH", "UHML"],
      UI: ["UNIF", "UI"],
      STR: ["STR", "STRENGTH"],
      SFI: ["SFI"],
      RD: ["RD"],
      "+B": ["+B"],
    };

    const criteriaAOA = [["Parameter", "Criteria", "% Value"]];
    criteria.forEach((criterion) => {
      const parameterAliases = sourceParameters[criterion.parameter.toUpperCase()] || [criterion.parameter];
      const colIdx = header.findIndex((h) => parameterAliases.includes(String(h).trim().toUpperCase()));
      if (colIdx !== -1) {
        const values = filtered.map((r) => cleanNumericValue(r[colIdx])).filter((v): v is number => v !== null);
        if (values.length === 0) return;

        const threshold = Number(criterion.criteria_value);
        const count = values.filter((v) => {
          const value = roundTo(v, 8);
          switch (criterion.operator) {
            case "<": return value < threshold;
            case "<=": return value <= threshold;
            case ">": return value > threshold;
            case ">=": return value >= threshold;
            case "=": return value === threshold;
            default: return false;
          }
        }).length;
        const pct = (count / values.length) * 100;
        criteriaAOA.push([criterion.parameter, `${criterion.operator}${formatNum(Number(criterion.criteria_value))}`, pct.toFixed(1) + "%"]);
      }
    });
    newSectionBlocks["Criteria Summary"] = criteriaAOA;
    newSectionOrder.push("Criteria Summary");

    // === Parameters ===
    for (let c = 2; c < header.length; c++) {
      const paramName = String(header[c]).trim();
      if (!paramName) continue;
      if (excludedCols.includes(paramName.toUpperCase())) continue;

      const values = filtered.map((r) => cleanNumericValue(r[c])).filter((v): v is number => v !== null);
      if (values.length === 0) continue;

      const minVal = Math.min(...values);
      const maxVal = Math.max(...values);

      let stepSize = 1;
      switch (paramName.toUpperCase()) {
        case "MICRON": stepSize = 0.1; break;
        case "LENGTH": stepSize = 1; break;
        case "RD": stepSize = 2; break;
        case "SCI": stepSize = 10; break;
        case "CSP": stepSize = 100; break;
      }

      const decimals = computeDecimalsForStep(stepSize);
      const lowerBound = Math.floor(minVal / stepSize) * stepSize - stepSize;
      const upperBound = Math.ceil(maxVal / stepSize) * stepSize + stepSize;

      const bins: any[][] = [];
      const upperThresholds: Record<string, number> = {
        "MICRON": 4.2,
        "LENGTH": 31,
        "UNIF": 82,
        "STRENGTH": 31,
        "RD": 78
      };
      const pName = paramName.toUpperCase();
      const threshold = upperThresholds[pName];

      for (let i = roundTo(lowerBound + stepSize, decimals); i <= roundTo(upperBound + 1e-12, decimals); i = roundTo(i + stepSize, decimals)) {
        const lower = roundTo(i - stepSize, decimals);
        const upper = roundTo(i, decimals);

        if (threshold !== undefined && lower >= threshold) break;

        let count = 0;
        for (let v of values) {
          const rv = roundTo(v, 8);
          if (rv > lower && rv <= upper) count++;
        }
        if (count > 0) {
          const displayLower = (lower + stepSize / 10).toFixed(decimals + 1);
          const displayUpper = upper.toFixed(decimals + 1);
          const label = `${displayLower} - ${displayUpper}`;
          bins.push([label, count]);
        }
      }

      if (threshold !== undefined) {
        const overThresholdCount = values.filter((v) => roundTo(v, 8) > threshold).length;
        if (overThresholdCount > 0) {
          bins.push(["> " + threshold, overThresholdCount]);
        }
      }

      const rangedTotal = bins.reduce((s, b) => s + b[1], 0);
      const binsWithPct = bins.map((b) => {
        const pct = (rangedTotal > 0) ? ((b[1] / rangedTotal) * 100) : 0;
        return [b[0], b[1], pct.toFixed(1) + "%"];
      });
      binsWithPct.push(["Total", rangedTotal, "100%"]);

      newSectionBlocks[paramName] = [["Range", "No. of Bales", "%"], ...binsWithPct];
      newSectionOrder.push(paramName);
    }

    setSectionBlocks(newSectionBlocks);
    setSectionOrder(newSectionOrder);
    if (selectedSections.size === 0) {
      setSelectedSections(new Set(newSectionOrder));
    }
  };

  useEffect(() => {
    const loadCriteria = async () => {
      try {
        const response = await fetch(`${API_BASE_URL}/api/cotton/criteria`);
        const result = await response.json().catch(() => null);
        if (!response.ok || !result?.success) {
          throw new Error(result?.error || `Backend request failed (HTTP ${response.status})`);
        }

        setCriteria((result.data || []).map((row: CottonCriterion) => ({
          ...row,
          criteria_value: Number(row.criteria_value),
          percent_value: row.percent_value === null ? null : Number(row.percent_value),
        })));
      } catch (error) {
        setCriteriaError(`Unable to load criteria: ${error instanceof Error ? error.message : "Request failed"}`);
      } finally {
        setCriteriaLoaded(true);
      }
    };

    void loadCriteria();
  }, []);

  useEffect(() => {
    recomputeSections();
  }, [rows, selectedLots, selectedInvoices, criteria]);

  const applyCriteria = async () => {
    if (criteriaDraft.some((criterion) => !Number.isFinite(criterion.criteria_value))) {
      setCriteriaError("Enter a valid numeric value for every criterion.");
      return;
    }

    setIsSavingCriteria(true);
    setCriteriaError("");
    try {
      const response = await fetch(`${API_BASE_URL}/api/cotton/criteria`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          criteria: criteriaDraft.map(({ id, operator, criteria_value }) => ({ id, operator, criteria_value })),
        }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.success) {
        throw new Error(result?.error || `Backend request failed (HTTP ${response.status})`);
      }

      setCriteria((result.data || []).map((row: CottonCriterion) => ({
        ...row,
        criteria_value: Number(row.criteria_value),
        percent_value: row.percent_value === null ? null : Number(row.percent_value),
      })));
      setIsEditingCriteria(false);
    } catch (error) {
      setCriteriaError(`Unable to save criteria: ${error instanceof Error ? error.message : "Request failed"}`);
    } finally {
      setIsSavingCriteria(false);
    }
  };

  const toggleSelection = (set: Set<string>, val: string, updater: (s: Set<string>) => void) => {
    const newSet = new Set(set);
    if (newSet.has(val)) newSet.delete(val);
    else newSet.add(val);
    updater(newSet);
  };

  const toggleAll = (all: string[], currentSet: Set<string>, updater: (s: Set<string>) => void) => {
    if (currentSet.size === all.length) updater(new Set());
    else updater(new Set(all));
  };

  const downloadExcel = async () => {
    if (activeView === "averages") {
      const averageAOA: any[][] = [
        ["Lot No", "Total Bales", "<3.8", ...averageDisplayColumns.map(({ label }) => label)],
        ...averageResults.lots.map(({ lot, totalBales, belowMicThresholdBales, averages, statistics }) => [
          lot,
          totalBales,
          belowMicThresholdBales,
          ...formatAverageRow(averages, statistics),
        ]),
        ["Overall Average", averageResults.totalBales, averageResults.overallBelowMicThresholdBales, ...formatAverageRow(averageResults.overall, averageResults.overallStatistics)],
        ...overallStatisticRows.map(({ label, kind }) => [label, "", "", ...formatOverallStatisticRow(kind)]),
      ];
      const wb = new ExcelJS.Workbook();
      const ws = wb.addWorksheet("Average Results");
      averageAOA.forEach((row) => ws.addRow(row));
      ws.columns = [
        { width: 22 },
        { width: 14 },
        { width: 10 },
        ...averageDisplayColumns.map(() => ({ width: 14 })),
      ];

      for (const metric of metricChartConfigs) {
        const distributionSheet = wb.addWorksheet(metric.sheetName);
        distributionSheet.addRow([metric.axisLabel, "No. of Bales"]);
        metric.data.forEach(({ value, count }) => distributionSheet.addRow([value, count]));
        distributionSheet.columns = [{ width: 24 }, { width: 16 }];
      }

      const workbookBuffer = await wb.xlsx.writeBuffer();
      const workbookBlob = new Blob([workbookBuffer], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      const downloadUrl = URL.createObjectURL(workbookBlob);
      const downloadLink = document.createElement("a");
      downloadLink.href = downloadUrl;
      downloadLink.download = "Average_Results.xlsx";
      downloadLink.click();
      URL.revokeObjectURL(downloadUrl);
      return;
    }

    const exportAOA: any[][] = [];
    const setExportCell = (r: number, c: number, v: any) => {
      if (!exportAOA[r]) exportAOA[r] = [];
      exportAOA[r][c] = v;
    };

    // Lot vs Bales
    const lotAOA = sectionBlocks["Lot vs No. of Bales"];
    if (lotAOA) {
      lotAOA.forEach((row, rIdx) => {
        setExportCell(rIdx, 0, row[0]);
        setExportCell(rIdx, 1, row[1]);
      });
    }

    // Criteria Summary
    const critAOA = sectionBlocks["Criteria Summary"];
    if (critAOA) {
      critAOA.forEach((row, rIdx) => {
        setExportCell(rIdx, 3, row[0]);
        setExportCell(rIdx, 4, row[1]);
        setExportCell(rIdx, 5, row[2]);
      });
    }

    // Parameters
    let colOffset = 7;
    sectionOrder.forEach(name => {
      if (name === "Lot vs No. of Bales" || name === "Criteria Summary") return;
      const aoa = sectionBlocks[name];
      if (!aoa) return;

      setExportCell(0, colOffset, name + " Range");
      setExportCell(0, colOffset + 1, "No. of Bales");
      setExportCell(0, colOffset + 2, "%");

      aoa.slice(1).forEach((row, rIdx) => {
        setExportCell(rIdx + 1, colOffset, row[0]);
        setExportCell(rIdx + 1, colOffset + 1, row[1]);
        setExportCell(rIdx + 1, colOffset + 2, row[2]);
      });
      colOffset += 4;
    });

    const ws = XLSX.utils.aoa_to_sheet(exportAOA);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Bale Summary");
    XLSX.writeFile(wb, "Bale_Summary.xlsx");
  };

  const downloadPDF = async () => {
    const doc = new jsPDF("l", "mm", "a4");
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const margin = 10;
    const gutter = 4;
    const columnCount = 4;
    const colWidth = (pageWidth - 2 * margin - (columnCount - 1) * gutter) / columnCount;
    
    let columnY = Array(columnCount).fill(25);

    const drawHeaderFooter = (pageDoc: jsPDF, pageNum: number) => {
      // Header
      pageDoc.setFontSize(16);
      pageDoc.setTextColor(185, 28, 28); // red-700
      pageDoc.setFont("helvetica", "bold");
      pageDoc.text(pdfHeader, pageWidth / 2, 12, { align: "center" });

      pageDoc.setFontSize(8);
      pageDoc.setTextColor(0);
      pageDoc.setFont("helvetica", "normal");
      const now = new Date();
      const dateStr = `${String(now.getDate()).padStart(2, "0")}-${String(now.getMonth() + 1).padStart(2, "0")}-${now.getFullYear()}`;
      pageDoc.text(`Date: ${dateStr}`, pageWidth - margin, 10, { align: "right" });

      // Page Number
      pageDoc.setFontSize(8);
      pageDoc.setTextColor(100);
      pageDoc.text(`Page ${pageNum}`, pageWidth - margin, pageHeight - 8, { align: "right" });
    };

    // Initial Header/Footer
    drawHeaderFooter(doc, 1);
    let currentPage = 1;

    if (activeView === "averages") {
      const averageHead = [["Lot No", "Total Bales", "<3.8", ...averageDisplayColumns.map(({ label }) => label)]];
      const averageBody = [
        ...averageResults.lots.map(({ lot, totalBales, belowMicThresholdBales, averages, statistics }) => [
          lot,
          totalBales,
          belowMicThresholdBales,
          ...formatAverageRow(averages, statistics),
        ]),
        ["Overall Average", averageResults.totalBales, averageResults.overallBelowMicThresholdBales, ...formatAverageRow(averageResults.overall, averageResults.overallStatistics)],
        ...overallStatisticRows.map(({ label, kind }) => [label, "", "", ...formatOverallStatisticRow(kind)]),
      ];

      autoTable(doc, {
        head: averageHead,
        body: averageBody,
        startY: 25,
        margin: { left: margin, right: margin },
        styles: { fontSize: 7.5, cellPadding: 1, textColor: [0, 0, 0], halign: "center" },
        headStyles: { fillColor: [185, 28, 28], halign: "center", textColor: [255, 255, 255] },
        theme: "grid",
        didDrawPage: () => drawHeaderFooter(doc, doc.getNumberOfPages()),
        didParseCell: (cellData) => {
          const rawRow = cellData.row.raw as any[];
          if (cellData.row.section === "body" && String(rawRow[0]).startsWith("Overall ")) {
            cellData.cell.styles.fontStyle = "bold";
            cellData.cell.styles.fillColor = rawRow[0] === "Overall Average" ? [254, 242, 242] : [243, 244, 246];
          }
        },
      });

      currentPage = doc.getNumberOfPages();
      let contentBottomY = (doc as any).lastAutoTable.finalY;
      for (const metric of metricChartConfigs) {
        const tableStartY = contentBottomY + 10;
        if (tableStartY + 20 > pageHeight - 12) {
          doc.addPage();
          currentPage++;
          drawHeaderFooter(doc, currentPage);
        }

        doc.setFontSize(10);
        doc.setFont("helvetica", "bold");
        const titleY = tableStartY + 4 > pageHeight - 12 ? 25 : tableStartY;
        doc.text(metric.title, margin, titleY);
        autoTable(doc, {
          head: [[metric.axisLabel, "No. of Bales"]],
          body: metric.data.map(({ value, count }) => [value, count]),
          startY: titleY + 3,
          margin: { left: margin, right: margin },
          tableWidth: 100,
          styles: { fontSize: 8, cellPadding: 2, textColor: [0, 0, 0] },
          headStyles: { fillColor: [185, 28, 28], textColor: [255, 255, 255] },
          theme: "grid",
          didDrawPage: () => drawHeaderFooter(doc, doc.getNumberOfPages()),
        });
        currentPage = doc.getNumberOfPages();
        contentBottomY = (doc as any).lastAutoTable.finalY;
      }

      if (pdfRemarks.trim()) {
        let remarksY = contentBottomY + 5;
        if (remarksY > pageHeight - 25) {
          doc.addPage();
          currentPage++;
          drawHeaderFooter(doc, currentPage);
          remarksY = 25;
        }
        doc.setFontSize(10);
        doc.setFont("helvetica", "bold");
        doc.text("Remarks:", margin, remarksY);
        doc.setFontSize(9);
        doc.setFont("helvetica", "normal");
        doc.text(doc.splitTextToSize(pdfRemarks, pageWidth - 2 * margin), margin, remarksY + 5);
      }

      doc.save("Average_Results.pdf");
      return;
    }

    const sectionsToRender = sectionOrder.filter(name => selectedSections.has(name));
    
    sectionsToRender.forEach((name, index) => {
      const data = sectionBlocks[name];
      if (!data) return;

      const minY = Math.min(...columnY);
      const colIndex = columnY.indexOf(minY);
      const xPos = margin + colIndex * (colWidth + gutter);
      let currentY = minY;

      if (currentY > 175) {
        doc.addPage();
        currentPage++;
        drawHeaderFooter(doc, currentPage);
        columnY = Array(columnCount).fill(25);
        currentY = 25;
      }

      doc.setFontSize(10);
      doc.setTextColor(0);
      doc.setFont("helvetica", "bold");
      doc.text(name, xPos, currentY + 3);
      
      autoTable(doc, {
        head: [data[0]],
        body: data.slice(1),
        startY: currentY + 4,
        styles: { fontSize: 7.5, cellPadding: 0.5, textColor: [0, 0, 0] },
        headStyles: { fillColor: [185, 28, 28], halign: 'center', textColor: [255, 255, 255] },
        columnStyles: {
          1: { halign: 'center' },
          2: { halign: 'center' },
        },
        margin: { left: xPos },
        tableWidth: colWidth,
        theme: "grid",
        didParseCell: (data) => {
          const rawRow = data.row.raw as any[];
          if (data.row.section === "body" && rawRow[0] === "Total") {
            data.cell.styles.fontStyle = "bold";
            data.cell.styles.textColor = [0, 0, 0];
          }
        }
      });

      // 3. Update the height tracker for this specific column
      const finalY = (doc as any).lastAutoTable.finalY;
      columnY[colIndex] = finalY + 8;
    });

    // Add Remarks below the tables
    if (pdfRemarks.trim()) {
      const maxY = Math.max(...columnY);
      let finalY = maxY + 5;

      // Check for page overflow
      if (finalY > 185) {
        doc.addPage();
        currentPage++;
        drawHeaderFooter(doc, currentPage);
        finalY = 25;
      }

      doc.setFontSize(10);
      doc.setFont("helvetica", "bold");
      doc.setTextColor(0);
      doc.text("Remarks:", margin, finalY);
      
      doc.setFontSize(9);
      doc.setFont("helvetica", "normal");
      const splitRemarks = doc.splitTextToSize(pdfRemarks, pageWidth - 2 * margin);
      doc.text(splitRemarks, margin, finalY + 5);
    }

    doc.save("Bale_Summary.pdf");
  };

  const metricChartConfigs = [
    { title: "MIC Value Distribution", sheetName: "MIC Distribution", axisLabel: "MIC Value", aliases: ["MIC", "MICRON"], rangeWidth: 0.3, thresholdRanges: true },
    { title: "+b Value Distribution", sheetName: "+b Distribution", axisLabel: "+b Value", aliases: ["+B"], rangeWidth: 0.5 },
  ].flatMap(({ title, sheetName, axisLabel, aliases, rangeWidth, thresholdRanges = false }) => {
    const columnIndex = header.findIndex((name) => aliases.includes(String(name).trim().toUpperCase()));
    if (columnIndex === -1) return [];
    const countByValue = new Map<number, number>();
    rows.forEach((row) => {
      if (!selectedLots.has(String(row[1]).trim()) || !selectedInvoices.has(String(row[0]).trim())) return;
      const rawValue = cleanNumericValue(row[columnIndex]);
      if (rawValue === null) return;
      const value = roundTo(rawValue, 2);
      countByValue.set(value, (countByValue.get(value) || 0) + 1);
    });
    const values = Array.from(countByValue.keys()).sort((left, right) => left - right);
    let data: Array<{ value: string | number; count: number }>;
    if (rangeWidth !== undefined && values.length > 0) {
      const min = values[0];
      const max = values[values.length - 1];
      const bins: Array<{ lower: number; upper: number; count: number }> = [];
      if (thresholdRanges) {
        const addIntervals = (start: number, end: number, width: number) => {
          for (let lower = start; lower < end - 1e-8; lower = roundTo(lower + width, 8)) {
            bins.push({ lower, upper: Math.min(roundTo(lower + width, 8), end), count: 0 });
          }
        };

        if (min < 4) addIntervals(Math.floor(min * 10 + 1e-8) / 10, 4, 0.1);
        addIntervals(4, 5, 0.3);
        if (max >= 5) {
          for (let lower = 5; lower <= max + 1e-8; lower = roundTo(lower + 0.2, 8)) {
            bins.push({ lower, upper: roundTo(lower + 0.2, 8), count: 0 });
          }
        }
      } else if (min === max) {
        bins.push({ lower: min, upper: max, count: 0 });
      } else {
        for (let lower = min; lower < max; lower = roundTo(lower + rangeWidth, 8)) {
          bins.push({ lower, upper: Math.min(roundTo(lower + rangeWidth, 8), max), count: 0 });
        }
      }

      countByValue.forEach((count, value) => {
        const binIndex = bins.findIndex((bin, index) =>
          value >= bin.lower && (value < bin.upper || (index === bins.length - 1 && value <= bin.upper))
        );
        if (binIndex >= 0) bins[binIndex].count += count;
      });

      data = bins
        .filter(({ count }) => count > 0)
        .map(({ lower, upper, count }) => ({
          value: thresholdRanges
            ? `${lower.toFixed(2)} - ${Math.max(lower, upper - 0.01).toFixed(2)}`
            : `${lower.toFixed(1)} - ${upper.toFixed(1)}`,
          count,
        }));
    } else {
      data = Array.from(countByValue, ([value, count]) => ({ value, count }));
    }
    return data.length ? [{ title, sheetName, axisLabel, data }] : [];
  });

  return (
    <div className="max-w-6xl mx-auto p-4 space-y-6">
      <div className="flex items-center justify-between border-b pb-4 border-red-100">
        <h1 className="text-2xl font-bold text-red-700">Bale Summary — Fixed Counting</h1>
        <button
          onClick={onBack}
          className="px-4 py-2 bg-gray-100 text-gray-700 font-semibold rounded hover:bg-gray-200 transition"
        >
          ← Back
        </button>
      </div>

      <div className="space-y-4 rounded-lg bg-red-50 p-4">
        <div className="flex flex-wrap items-center gap-4">
          {permissions.canUpload && (
            <>
              <input
                type="file"
                id="fileInput"
                accept=".xlsx,.xls,.xlsm"
                onChange={handleFile}
                className="text-sm text-gray-600 file:mr-4 file:py-2 file:px-4 file:rounded file:border-0 file:text-sm file:font-semibold file:bg-red-600 file:text-white hover:file:bg-red-700"
              />
              <button
                onClick={downloadTemplate}
                className="px-4 py-2 bg-green-600 text-white text-sm font-bold rounded hover:bg-green-700 transition"
              >
                ⬇ Download Sample Template
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => void openGradeLimitModal()}
            aria-haspopup="dialog"
            className="ml-auto shrink-0 rounded bg-blue-600 px-4 py-2 text-sm font-bold text-white transition hover:bg-blue-700"
          >
            Grade Limit
          </button>
        </div>
        {rows.length > 0 && (
          <div className="flex flex-wrap items-center gap-4">
            {permissions.canUpload && (
              <button
                onClick={() => {
                  document.getElementById("fileInput") && ((document.getElementById("fileInput") as HTMLInputElement).value = "");
                  resetState();
                }}
                className="px-4 py-2 bg-orange-500 text-white text-sm font-bold rounded hover:bg-orange-600 transition"
              >
                Reset File
              </button>
            )}
            <button
              onClick={() => {
                setSelectedLots(new Set(uniqueLots));
                setSelectedInvoices(new Set(uniqueInvoices));
              }}
              className="px-4 py-2 bg-blue-500 text-white text-sm font-bold rounded hover:bg-blue-600 transition"
            >
              Reset Filters
            </button>
            {activeView !== "hvi-grade-distribution" && (
              <>
                <button
                  onClick={downloadExcel}
                  className="px-4 py-2 bg-indigo-600 text-white text-sm font-bold rounded hover:bg-indigo-700 transition"
                >
                  Download Excel
                </button>
                <button
                  onClick={() => setShowPdfModal(true)}
                  className="px-4 py-2 bg-red-600 text-white text-sm font-bold rounded hover:bg-red-700 transition"
                >
                  Download PDF
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {showPdfModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50 p-4">
          <div className="bg-white rounded-lg shadow-xl w-full max-w-md overflow-hidden animate-in fade-in zoom-in duration-200">
            <div className="bg-red-600 px-6 py-4 flex justify-between items-center">
              <h3 className="text-white font-bold text-lg">PDF Configuration</h3>
              <button 
                onClick={() => setShowPdfModal(false)}
                className="text-white hover:text-red-100 transition"
              >
                ✕
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Header Title</label>
                <input
                  type="text"
                  value={pdfHeader}
                  onChange={(e) => setPdfHeader(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded focus:ring-2 focus:ring-red-500 focus:border-red-500 outline-none transition"
                  placeholder="Enter header title..."
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Remarks</label>
                <textarea
                  value={pdfRemarks}
                  onChange={(e) => setPdfRemarks(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded focus:ring-2 focus:ring-red-500 focus:border-red-500 outline-none transition"
                  placeholder="Enter remarks..."
                  rows={3}
                />
              </div>
              <div className="pt-4 flex gap-3">
                <button
                  onClick={() => setShowPdfModal(false)}
                  className="flex-1 px-4 py-2 bg-gray-100 text-gray-700 font-bold rounded hover:bg-gray-200 transition"
                >
                  Cancel
                </button>
                <button
                  onClick={async () => {
                    await downloadPDF();
                    setShowPdfModal(false);
                  }}
                  className="flex-1 px-4 py-2 bg-red-600 text-white font-bold rounded hover:bg-red-700 transition"
                >
                  Generate PDF
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {showGradeLimitModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="cotton-grade-limit-title"
            className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-lg bg-white shadow-xl"
          >
            <div className="flex items-center justify-between bg-red-700 px-6 py-4">
              <h2 id="cotton-grade-limit-title" className="text-lg font-bold text-white">Grade Limits</h2>
              <button
                type="button"
                aria-label="Close grade limits"
                onClick={() => setShowGradeLimitModal(false)}
                className="text-xl text-white hover:text-red-100"
              >
                ×
              </button>
            </div>
            <div className="space-y-5 p-6">
              {permissions.canAdd && (
                <form onSubmit={(event) => void addCottonGrade(event)} className="space-y-3 rounded-lg border border-gray-200 bg-gray-50 p-4">
                  <h3 className="font-semibold text-gray-800">Add New Grade</h3>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <label className="space-y-1 text-sm font-medium text-gray-700">
                      <span>Parameter</span>
                      <select
                        required
                        value={gradeForm.parameter}
                        onChange={(event) => setGradeForm((current) => ({ ...current, parameter: event.target.value }))}
                        className="w-full rounded border border-gray-300 bg-white px-3 py-2"
                      >
                        <option value="">Select parameter</option>
                        {COTTON_DISTRIBUTION_PARAMETER_HEADERS.map((parameter) => (
                          <option key={parameter} value={parameter}>{parameter}</option>
                        ))}
                      </select>
                    </label>
                    <label className="space-y-1 text-sm font-medium text-gray-700">
                      <span>Grade</span>
                      <input
                        type="text"
                        required
                        value={gradeForm.grade}
                        onChange={(event) => setGradeForm((current) => ({ ...current, grade: event.target.value }))}
                        className="w-full rounded border border-gray-300 bg-white px-3 py-2"
                      />
                    </label>
                    <label className="space-y-1 text-sm font-medium text-gray-700">
                      <span>Limit</span>
                      <input
                        type="text"
                        required
                        value={gradeForm.limit}
                        onChange={(event) => setGradeForm((current) => ({ ...current, limit: event.target.value }))}
                        className="w-full rounded border border-gray-300 bg-white px-3 py-2"
                      />
                    </label>
                  </div>
                  {gradeSaveError && <p role="alert" className="text-sm text-red-700">{gradeSaveError}</p>}
                  {gradeMessage && <p role="status" className="text-sm text-green-700">{gradeMessage}</p>}
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={isSavingGrade}
                      className="rounded bg-green-700 px-4 py-2 text-sm font-semibold text-white hover:bg-green-800 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {isSavingGrade ? "Adding..." : "Add Grade"}
                    </button>
                  </div>
                </form>
              )}

              {gradeError && <p role="alert" className="rounded bg-red-50 p-3 text-sm text-red-700">{gradeError}</p>}
              {gradeUpdateError && <p role="alert" className="rounded bg-red-50 p-3 text-sm text-red-700">{gradeUpdateError}</p>}
              {gradeUpdateMessage && <p role="status" className="rounded bg-green-50 p-3 text-sm text-green-700">{gradeUpdateMessage}</p>}
              {gradeDeleteError && <p role="alert" className="rounded bg-red-50 p-3 text-sm text-red-700">{gradeDeleteError}</p>}
              {gradeDeleteMessage && <p role="status" className="rounded bg-green-50 p-3 text-sm text-green-700">{gradeDeleteMessage}</p>}
              <div className="flex justify-end">
                <label className="flex items-center gap-2 text-sm font-medium text-gray-700">
                  <span>Filter by Parameter</span>
                  <select
                    aria-label="Filter grades by parameter"
                    value={selectedGradeParameter}
                    onChange={(event) => setSelectedGradeParameter(event.target.value)}
                    className="rounded border border-gray-300 bg-white px-3 py-2"
                  >
                    <option value="">All Parameters</option>
                    {gradeParameters.map((parameter) => (
                      <option key={parameter} value={parameter}>{parameter}</option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="overflow-x-auto rounded-lg border border-gray-200">
                <table className="min-w-full divide-y divide-gray-200 text-left text-sm">
                  <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-500">
                    <tr>
                      {[
                        "Parameter",
                        "Grade",
                        "Limit",
                        ...(user.role === "Admin" ? ["Actions"] : []),
                      ].map((column) => (
                        <th key={column} className="whitespace-nowrap px-4 py-3 font-semibold">{column}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {gradeLoading ? (
                      <tr><td colSpan={user.role === "Admin" ? 4 : 3} className="px-4 py-6 text-center text-gray-500">Loading grades...</td></tr>
                    ) : gradeError ? (
                      <tr><td colSpan={user.role === "Admin" ? 4 : 3} className="px-4 py-6 text-center text-gray-500">Grades could not be loaded.</td></tr>
                    ) : filteredGradeRows.length === 0 ? (
                      <tr>
                        <td colSpan={user.role === "Admin" ? 4 : 3} className="px-4 py-6 text-center text-gray-500">
                          {selectedGradeParameter ? "No grades found for this parameter." : "No grades have been added."}
                        </td>
                      </tr>
                    ) : filteredGradeRows.map((row) => {
                      const isEditing = editingGradeId === row.id;
                      return (
                        <tr key={row.id} className="text-gray-700">
                          <td className="px-4 py-3">
                            {isEditing ? (
                              <select
                                required
                                aria-label="Parameter"
                                value={editingGradeForm.parameter}
                                onChange={(event) => setEditingGradeForm((current) => ({ ...current, parameter: event.target.value }))}
                                className="w-full rounded border border-gray-300 bg-white px-2 py-1.5"
                              >
                                <option value="">Select parameter</option>
                                {COTTON_DISTRIBUTION_PARAMETER_HEADERS.map((parameter) => (
                                  <option key={parameter} value={parameter}>{parameter}</option>
                                ))}
                              </select>
                            ) : row.parameter || "—"}
                          </td>
                          <td className="px-4 py-3">
                            {isEditing ? (
                              <input
                                type="text"
                                required
                                aria-label="Grade"
                                value={editingGradeForm.grade}
                                onChange={(event) => setEditingGradeForm((current) => ({ ...current, grade: event.target.value }))}
                                className="w-full rounded border border-gray-300 px-2 py-1.5"
                              />
                            ) : row.grade || "—"}
                          </td>
                          <td className="px-4 py-3">
                            {isEditing ? (
                              <input
                                type="text"
                                required
                                aria-label="Limit"
                                value={editingGradeForm.limit}
                                onChange={(event) => setEditingGradeForm((current) => ({ ...current, limit: event.target.value }))}
                                className="w-full rounded border border-gray-300 px-2 py-1.5"
                              />
                            ) : row.limit || "—"}
                          </td>
                          {user.role === "Admin" && (
                            <td className="whitespace-nowrap px-4 py-3">
                              {isEditing ? (
                                <div className="flex items-center gap-3">
                                  <button
                                    type="button"
                                    onClick={() => void saveGradeEdit(row.id)}
                                    disabled={isUpdatingGrade}
                                    className="font-medium text-green-700 hover:text-green-900 disabled:opacity-50"
                                  >
                                    {isUpdatingGrade ? "Saving..." : "Save"}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingGradeId(null)}
                                    disabled={isUpdatingGrade}
                                    className="font-medium text-gray-600 hover:text-gray-800 disabled:opacity-50"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    aria-label={`Edit grade ${row.grade || ""} for ${row.parameter || ""}`}
                                    title="Edit grade limit"
                                    onClick={() => startGradeEdit(row)}
                                    disabled={editingGradeId !== null || deletingGradeId !== null}
                                    className="inline-flex h-8 w-8 items-center justify-center rounded text-gray-600 hover:bg-gray-100 hover:text-blue-700 disabled:cursor-not-allowed disabled:opacity-40"
                                  >
                                    <svg
                                      aria-hidden="true"
                                      viewBox="0 0 24 24"
                                      fill="none"
                                      stroke="currentColor"
                                      strokeWidth="2"
                                      strokeLinecap="round"
                                      strokeLinejoin="round"
                                      className="h-4 w-4"
                                    >
                                      <path d="M12 20h9" />
                                      <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z" />
                                    </svg>
                                  </button>
                                  <button
                                    type="button"
                                    aria-label={`Delete grade ${row.grade || ""} for ${row.parameter || ""}`}
                                    title="Delete grade limit"
                                    onClick={() => void deleteCottonGrade(row)}
                                    disabled={editingGradeId !== null || deletingGradeId !== null}
                                    className="inline-flex h-8 w-8 items-center justify-center rounded text-gray-600 hover:bg-red-50 hover:text-red-700 disabled:cursor-not-allowed disabled:opacity-40"
                                  >
                                    <svg
                                      aria-hidden="true"
                                      viewBox="0 0 24 24"
                                      fill="none"
                                      stroke="currentColor"
                                      strokeWidth="2"
                                      strokeLinecap="round"
                                      strokeLinejoin="round"
                                      className="h-4 w-4"
                                    >
                                      <path d="M3 6h18" />
                                      <path d="M8 6V4h8v2" />
                                      <path d="m19 6-1 14H6L5 6" />
                                      <path d="M10 11v5M14 11v5" />
                                    </svg>
                                  </button>
                                </div>
                              )}
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        </div>
      )}

      {rows.length > 0 && (
        <div className="inline-flex overflow-hidden rounded border border-gray-300" role="group" aria-label="Cotton results view">
          <button
            type="button"
            onClick={() => setActiveView("distribution")}
            aria-pressed={activeView === "distribution"}
            className={`px-4 py-2 text-sm font-semibold transition ${activeView === "distribution" ? "bg-red-700 text-white" : "bg-white text-gray-700 hover:bg-gray-50"}`}
          >
            Distribution Summary
          </button>
          <button
            type="button"
            onClick={() => setActiveView("averages")}
            aria-pressed={activeView === "averages"}
            className={`border-l border-gray-300 px-4 py-2 text-sm font-semibold transition ${activeView === "averages" ? "bg-red-700 text-white" : "bg-white text-gray-700 hover:bg-gray-50"}`}
          >
            Average Results
          </button>
          <button
            type="button"
            onClick={() => void openHviGradeDistribution()}
            disabled={isLoadingHviGradeRules}
            aria-pressed={activeView === "hvi-grade-distribution"}
            className={`border-l border-gray-300 px-4 py-2 text-sm font-semibold transition ${activeView === "hvi-grade-distribution" ? "bg-red-700 text-white" : "bg-white text-gray-700 hover:bg-gray-50"} disabled:cursor-wait disabled:opacity-60`}
          >
            {isLoadingHviGradeRules ? "Loading HVI Grades..." : "HVI Grade Distribution"}
          </button>
        </div>
      )}

      {rows.length > 0 && (
        <div className="flex flex-wrap gap-4 items-start">
          {/* Lots Dropdown */}
          {activeView !== "hvi-grade-distribution" && (
          <div className="relative">
            <button
              onClick={() => setShowLotDropdown(!showLotDropdown)}
              className="px-4 py-2 bg-white border border-gray-300 rounded shadow-sm text-sm font-medium hover:bg-gray-50 flex items-center gap-2"
            >
              Select Lots ({availableLots.filter((lot) => selectedLots.has(lot)).length}) <span className="text-[10px]">▼</span>
            </button>
            {showLotDropdown && (
              <div className="absolute z-20 mt-1 w-56 bg-white border border-gray-200 rounded shadow-xl max-h-64 overflow-y-auto p-2">
                <label className="flex items-center gap-2 px-2 py-1 hover:bg-gray-100 rounded cursor-pointer font-bold">
                  <input
                    type="checkbox"
                    checked={availableLots.length > 0 && availableLots.every((lot) => selectedLots.has(lot))}
                    onChange={() => setSelectedLots((current) => {
                      const allAvailableSelected = availableLots.every((lot) => current.has(lot));
                      const next = new Set(current);
                      availableLots.forEach((lot) => {
                        if (allAvailableSelected) next.delete(lot);
                        else next.add(lot);
                      });
                      return next;
                    })}
                  />
                  All
                </label>
                {availableLots.map((lot) => (
                  <label key={lot} className="flex items-center gap-2 px-2 py-1 hover:bg-gray-100 rounded cursor-pointer text-sm">
                    <input
                      type="checkbox"
                      checked={selectedLots.has(lot)}
                      onChange={() => toggleSelection(selectedLots, lot, setSelectedLots)}
                    />
                    {lot}
                  </label>
                ))}
              </div>
            )}
          </div>
          )}

          {/* Invoice Number Dropdown */}
          <div className="relative">
            <button
              onClick={() => setShowInvoiceDropdown(!showInvoiceDropdown)}
              className="px-4 py-2 bg-white border border-gray-300 rounded shadow-sm text-sm font-medium hover:bg-gray-50 flex items-center gap-2"
            >
              Select Invoice Nos ({selectedInvoices.size}) <span className="text-[10px]">▼</span>
            </button>
            {showInvoiceDropdown && (
              <div className="absolute z-20 mt-1 w-56 bg-white border border-gray-200 rounded shadow-xl max-h-64 overflow-y-auto p-2">
                <label className="flex items-center gap-2 px-2 py-1 hover:bg-gray-100 rounded cursor-pointer font-bold">
                  <input
                    type="checkbox"
                    checked={selectedInvoices.size === uniqueInvoices.length}
                    onChange={() => toggleAll(uniqueInvoices, selectedInvoices, setSelectedInvoices)}
                  />
                  All
                </label>
                {uniqueInvoices.map((invoice) => (
                  <label key={invoice} className="flex items-center gap-2 px-2 py-1 hover:bg-gray-100 rounded cursor-pointer text-sm">
                    <input
                      type="checkbox"
                      checked={selectedInvoices.has(invoice)}
                      onChange={() => toggleSelection(selectedInvoices, invoice, setSelectedInvoices)}
                    />
                    {invoice}
                  </label>
                ))}
              </div>
            )}
          </div>

          {activeView === "averages" && permissions.canUpload && (
            <button
              type="button"
              onClick={() => void updateAverageResults()}
              disabled={isUpdatingAverageResults || averageResults.lots.length === 0}
              className="rounded bg-green-700 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-green-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isUpdatingAverageResults ? "Updating..." : "Update"}
            </button>
          )}

          {/* Sections Dropdown */}
          {activeView === "distribution" && <div className="relative">
            <button
              onClick={() => setShowSectionDropdown(!showSectionDropdown)}
              className="px-4 py-2 bg-white border border-gray-300 rounded shadow-sm text-sm font-medium hover:bg-gray-50 flex items-center gap-2"
            >
              Select Sections ({selectedSections.size}) <span className="text-[10px]">▼</span>
            </button>
            {showSectionDropdown && (
              <div className="absolute z-20 mt-1 w-56 bg-white border border-gray-200 rounded shadow-xl max-h-64 overflow-y-auto p-2">
                <label className="flex items-center gap-2 px-2 py-1 hover:bg-gray-100 rounded cursor-pointer font-bold">
                  <input
                    type="checkbox"
                    checked={selectedSections.size === sectionOrder.length}
                    onChange={() => toggleAll(sectionOrder, selectedSections, setSelectedSections)}
                  />
                  All
                </label>
                {sectionOrder.map((sec) => (
                  <label key={sec} className="flex items-center gap-2 px-2 py-1 hover:bg-gray-100 rounded cursor-pointer text-sm">
                    <input
                      type="checkbox"
                      checked={selectedSections.has(sec)}
                      onChange={() => toggleSelection(selectedSections, sec, setSelectedSections)}
                    />
                    {sec}
                  </label>
                ))}
              </div>
            )}
          </div>}
        </div>
      )}

      {rows.length > 0 && activeView === "averages" && (
        <div className="space-y-6">
          {averageResultsUpdateError && (
            <p role="alert" className="rounded border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {averageResultsUpdateError}
            </p>
          )}
          {averageResultsUpdateMessage && (
            <p role="status" className="rounded border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">
              {averageResultsUpdateMessage}
            </p>
          )}
          <div className="overflow-x-auto rounded border border-gray-200 bg-white shadow-sm">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="bg-gray-100 text-left text-gray-700">
                  <th className="whitespace-nowrap border border-gray-300 px-3 py-2">Lot No</th>
                  <th className="whitespace-nowrap border border-gray-300 px-3 py-2 text-right">Total Bales</th>
                  <th className="whitespace-nowrap border border-gray-300 px-3 py-2 text-right">&lt;3.8</th>
                  {averageDisplayColumns.map(({ label, parameterIndex, kind }) => (
                    <th key={`${parameterIndex}-${kind}`} className="border border-gray-300 px-3 py-2 text-right">{label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {averageResults.lots.map(({ lot, totalBales, belowMicThresholdBales, averages, statistics }) => (
                  <tr key={lot} className="hover:bg-gray-50">
                    <td className="whitespace-nowrap border border-gray-300 px-3 py-2 font-medium">{lot}</td>
                    <td className="border border-gray-300 px-3 py-2 text-center">{totalBales}</td>
                    <td className="border border-gray-300 px-3 py-2 text-center">{belowMicThresholdBales}</td>
                    {formatAverageRow(averages, statistics).map((value, index) => {
                      const column = averageDisplayColumns[index];
                      const cv = column.kind === "cv" ? statistics[column.parameterIndex]?.cv : null;
                      const isHighlighted = column.highlightAbove !== undefined && cv !== null && cv > column.highlightAbove;
                      return (
                        <td
                          key={index}
                          className={`border border-gray-300 px-3 py-2 text-right ${isHighlighted ? "bg-yellow-200 font-bold text-red-700" : ""}`}
                        >
                          {value}
                        </td>
                      );
                    })}
                  </tr>
                ))}
                <tr className="bg-red-50 font-bold">
                  <td className="whitespace-nowrap border border-gray-300 px-3 py-2">Overall Average</td>
                  <td className="border border-gray-300 px-3 py-2 text-center">{averageResults.totalBales}</td>
                  <td className="border border-gray-300 px-3 py-2 text-center">{averageResults.overallBelowMicThresholdBales}</td>
                  {formatAverageRow(averageResults.overall, averageResults.overallStatistics).map((value, index) => {
                    const column = averageDisplayColumns[index];
                    const cv = column.kind === "cv" ? averageResults.overallStatistics[column.parameterIndex]?.cv : null;
                    const isHighlighted = column.highlightAbove !== undefined && cv !== null && cv > column.highlightAbove;
                    return (
                      <td
                        key={index}
                        className={`border border-gray-300 px-3 py-2 text-right ${isHighlighted ? "bg-yellow-200 font-bold text-red-700" : ""}`}
                      >
                        {value}
                      </td>
                    );
                  })}
                </tr>
                {overallStatisticRows.map(({ label, kind }) => (
                  <tr key={label} className="bg-gray-50 font-semibold">
                    <td className="whitespace-nowrap border border-gray-300 px-3 py-2">{label}</td>
                    <td className="border border-gray-300 px-3 py-2"></td>
                    <td className="border border-gray-300 px-3 py-2"></td>
                    {formatOverallStatisticRow(kind).map((value, index) => (
                      <td key={index} className="border border-gray-300 px-3 py-2 text-right">
                        {value}
                      </td>
                    ))}
                  </tr>
                ))}
                {averageResults.parameterColumns.length === 0 && (
                  <tr>
                    <td colSpan={averageDisplayColumns.length + 3} className="border border-gray-300 px-3 py-4 text-center text-gray-500">No numeric parameters in the selected data.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {metricChartConfigs.length > 0 && (
            <div className="grid grid-cols-1 gap-6">
              {metricChartConfigs.map(({ title, axisLabel, data }) => (
                <section key={title} className="rounded border border-gray-200 bg-white p-4 shadow-sm">
                  <div className="mb-3">
                    <h2 className="text-sm font-bold text-gray-700">{title}</h2>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full max-w-xl border-collapse text-sm">
                      <thead>
                        <tr className="bg-gray-100 text-left text-gray-700">
                          <th className="border border-gray-300 px-3 py-2">{axisLabel}</th>
                          <th className="border border-gray-300 px-3 py-2 text-center">No. of Bales</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.map(({ value, count }) => (
                          <tr key={String(value)} className="hover:bg-gray-50">
                            <td className="border border-gray-300 px-3 py-2">{value}</td>
                            <td className="border border-gray-300 px-3 py-2 text-center">{count}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              ))}
            </div>
          )}
        </div>
      )}

      {rows.length > 0 && activeView === "hvi-grade-distribution" && (
        <section className="space-y-4" aria-label="HVI Grade Distribution">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-gray-800">HVI Grade Distribution</h2>
              <p className="text-sm text-gray-600">
                Uses all uploaded lots for selected invoices. Grade ranges exclude the lower bound and include the upper bound.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void updateHviGradeDistribution()}
              disabled={
                !permissions.canUpload ||
                isLoadingHviGradeRules ||
                isSavingHviDistribution ||
                Boolean(hviGradeRulesError) ||
                Boolean(hviGradeDistribution.inputError) ||
                hviGradeDistribution.rows.length === 0 ||
                hviGradeDistribution.missingInvoiceBales > 0 ||
                hviGradeDistribution.invalidGradeRules.length > 0 ||
                hviGradeDistribution.ambiguousMicBales + hviGradeDistribution.ambiguousPlusBBales > 0
              }
              className="rounded bg-green-700 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-green-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isSavingHviDistribution ? "Updating..." : "Update"}
            </button>
          </div>

          {hviGradeRulesError && (
            <p role="alert" className="rounded border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {hviGradeRulesError}
            </p>
          )}
          {hviDistributionSaveError && (
            <p role="alert" className="rounded border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {hviDistributionSaveError}
            </p>
          )}
          {hviDistributionSaveMessage && (
            <p role="status" className="rounded border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">
              {hviDistributionSaveMessage}
            </p>
          )}
          {isLoadingHviGradeRules && (
            <p role="status" className="text-sm text-gray-600">Loading MIC and +B grade limits...</p>
          )}
          {hviGradeDistribution.inputError && (
            <p role="alert" className="rounded border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {hviGradeDistribution.inputError}
            </p>
          )}
          {hviGradeDistribution.missingInvoiceBales > 0 && (
            <p role="alert" className="rounded border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {hviGradeDistribution.missingInvoiceBales} bale row(s) have no Invoice No and cannot be saved. Correct the file and upload it again.
            </p>
          )}
          {!isLoadingHviGradeRules && !hviGradeRulesError && hviGradeDistribution.invalidGradeRules.length > 0 && (
            <div role="alert" className="rounded border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              <p>Fix these MIC or +B grade limits before updating the distribution:</p>
              <ul className="mt-1 list-inside list-disc">
                {hviGradeDistribution.invalidGradeRules.map((rule) => <li key={rule}>{rule}</li>)}
              </ul>
            </div>
          )}
          {!isLoadingHviGradeRules &&
            !hviGradeRulesError &&
            hviGradeDistribution.ambiguousMicBales + hviGradeDistribution.ambiguousPlusBBales > 0 && (
            <p role="alert" className="rounded border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              Ambiguous ranges matched {hviGradeDistribution.ambiguousMicBales} MIC and {hviGradeDistribution.ambiguousPlusBBales} +B bale reading(s). Fix overlapping grade limits before updating.
            </p>
          )}
          {!isLoadingHviGradeRules &&
            !hviGradeRulesError &&
            (hviGradeDistribution.missingGradeParameters.length > 0 ||
              hviGradeDistribution.unclassifiedMicBales > 0 ||
              hviGradeDistribution.unclassifiedPlusBBales > 0) && (
            <p role="status" className="rounded border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
              Unclassified readings: {hviGradeDistribution.unclassifiedMicBales} MIC and {hviGradeDistribution.unclassifiedPlusBBales} +B.
              {hviGradeDistribution.missingGradeParameters.length > 0 &&
                ` No grade limits configured for ${hviGradeDistribution.missingGradeParameters.join(" and ")}.`}
              {" "}They appear as UNCLASSIFIED in the distribution.
            </p>
          )}

          <div className="overflow-x-auto rounded border border-gray-200 bg-white shadow-sm">
            <table className="min-w-full border-collapse text-sm">
              <thead>
                <tr className="bg-gray-100 text-left text-gray-700">
                  {["Invoice No", "MIC Grade", "+B Grade", "No. of Bales"].map((column) => (
                    <th key={column} className="whitespace-nowrap border border-gray-300 px-3 py-2">{column}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {isLoadingHviGradeRules ? (
                  <tr><td colSpan={4} className="border border-gray-300 px-3 py-6 text-center text-gray-500">Preparing grade distribution...</td></tr>
                ) : hviGradeDistribution.rows.length === 0 ? (
                  <tr><td colSpan={4} className="border border-gray-300 px-3 py-6 text-center text-gray-500">No selected invoice rows to classify.</td></tr>
                ) : (
                  <>
                    {hviGradeDistribution.rows.map((row) => (
                      <tr key={`${row.invoice_no}-${row.mic_grade}-${row.plus_b_grade}`} className="hover:bg-gray-50">
                        <td className="whitespace-nowrap border border-gray-300 px-3 py-2">{row.invoice_no}</td>
                        <td className="border border-gray-300 px-3 py-2">{row.mic_grade}</td>
                        <td className="border border-gray-300 px-3 py-2">{row.plus_b_grade}</td>
                        <td className="border border-gray-300 px-3 py-2 text-right">{row.no_of_bales}</td>
                      </tr>
                    ))}
                    <tr className="bg-gray-50 font-bold">
                      <td colSpan={3} className="border border-gray-300 px-3 py-2 text-right">Total Bales</td>
                      <td className="border border-gray-300 px-3 py-2 text-right">
                        {hviGradeDistribution.rows.reduce((total, row) => total + row.no_of_bales, 0)}
                      </td>
                    </tr>
                  </>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {rows.length > 0 && activeView === "distribution" && <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
        {sectionOrder.map((name) => {
          if (!selectedSections.has(name)) return null;
          const data = sectionBlocks[name];
          if (!data) return null;

          return (
            <div key={name} className="border border-gray-200 rounded-lg overflow-hidden shadow-sm bg-white">
              <div className="bg-gray-50 px-4 py-2 border-b border-gray-200 flex items-center justify-between gap-3">
                <span className="font-bold text-gray-700 text-sm uppercase tracking-wider">{name}</span>
                {name === "Criteria Summary" && permissions.canEdit && (
                  <div className="flex items-center gap-2">
                    {isEditingCriteria ? (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setIsEditingCriteria(false);
                            setCriteriaError("");
                          }}
                          disabled={isSavingCriteria}
                          className="px-2 py-1 text-xs font-semibold text-gray-600 hover:text-gray-900 disabled:opacity-50"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={applyCriteria}
                          disabled={isSavingCriteria}
                          className="px-3 py-1 bg-red-600 text-white text-xs font-semibold rounded hover:bg-red-700 disabled:opacity-50"
                        >
                          {isSavingCriteria ? "Applying..." : "Apply"}
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        aria-label="Edit criteria"
                        title="Edit criteria"
                        onClick={() => {
                          setCriteriaDraft(criteria.map((criterion) => ({ ...criterion })));
                          setCriteriaError("");
                          setIsEditingCriteria(true);
                        }}
                        disabled={!criteriaLoaded || criteria.length === 0}
                        className="inline-flex h-7 w-7 items-center justify-center rounded text-gray-600 hover:bg-gray-200 hover:text-gray-900 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        ✎
                      </button>
                    )}
                  </div>
                )}
              </div>
              {name === "Criteria Summary" && criteriaError && (
                <p role="alert" className="px-4 py-2 text-xs text-red-700">{criteriaError}</p>
              )}
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-gray-100 text-gray-600 font-semibold">
                      {data[0].map((h, i) => (
                        <th key={i} className="border-b border-r px-3 py-2 text-left last:border-r-0">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {data.slice(1).map((row, rIdx) => {
                      const isTotal = row[0] === "Total";
                      return (
                        <tr key={rIdx} className={`${isTotal ? "bg-red-50 font-bold" : "hover:bg-gray-50"} transition-colors`}>
                          {row.map((cell, cIdx) => {
                            let cellContent = cell;
                            let cellClass = "border-b border-r px-3 py-2 last:border-r-0";

                            if (name === "Criteria Summary" && isEditingCriteria && cIdx === 1) {
                              const draft = criteriaDraft[rIdx];
                              if (draft) {
                                cellContent = (
                                  <div className="flex min-w-36 items-center gap-1">
                                    <select
                                      aria-label={`${draft.parameter} operator`}
                                      value={draft.operator}
                                      onChange={(event) => setCriteriaDraft((current) => current.map((item) =>
                                        item.id === draft.id ? { ...item, operator: event.target.value } : item
                                      ))}
                                      className="w-16 rounded border border-gray-300 bg-white px-1 py-1"
                                    >
                                      {["<", "<=", ">", ">=", "="].map((operator) => (
                                        <option key={operator} value={operator}>{operator}</option>
                                      ))}
                                    </select>
                                    <input
                                      aria-label={`${draft.parameter} criteria value`}
                                      type="number"
                                      step="any"
                                      value={Number.isFinite(draft.criteria_value) ? draft.criteria_value : ""}
                                      onChange={(event) => setCriteriaDraft((current) => current.map((item) =>
                                        item.id === draft.id ? {
                                          ...item,
                                          criteria_value: event.target.value === "" ? Number.NaN : Number(event.target.value),
                                        } : item
                                      ))}
                                      className="w-20 rounded border border-gray-300 px-2 py-1"
                                    />
                                  </div>
                                );
                              }
                            }
                            
                            // Color coding for Criteria Summary
                            if (name === "Criteria Summary" && cIdx === 2 && !isTotal) {
                              const pct = parseFloat(String(cell));
                              if (pct > 0) cellClass += " text-red-600 font-bold";
                              else cellClass += " text-green-600 font-bold";
                            }

                            return (
                              <td key={cIdx} className={cellClass}>
                                {cellContent}
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })}
      </div>}
    </div>
  );
};

export default CottonDistribution;
