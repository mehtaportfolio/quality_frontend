export interface HviGradeRule {
  parameter: string | null;
  grade: string | null;
  limit: string | null;
}

export interface HviGradeDistributionRow {
  invoice_no: string;
  mic_grade: string;
  plus_b_grade: string;
  no_of_bales: number;
}

export interface HviGradeDistributionSummary {
  rows: HviGradeDistributionRow[];
  inputError: string;
  missingInvoiceBales: number;
  unclassifiedMicBales: number;
  unclassifiedPlusBBales: number;
  ambiguousMicBales: number;
  ambiguousPlusBBales: number;
  invalidGradeRules: string[];
  missingGradeParameters: string[];
}

type GradeMatcher =
  | { kind: "range"; lower: number; upper: number }
  | { kind: "comparison"; operator: "<" | "<=" | ">" | ">="; value: number }
  | { kind: "exact"; value: number };

interface ParsedGradeRule {
  grade: string;
  matcher: GradeMatcher;
}

type GradeMatch = { grade: string; status: "classified" | "unclassified" | "ambiguous" };

const NUMBER_PATTERN = "-?\\d+(?:\\.\\d+)?";

function normalizeHeader(value: unknown): string {
  return String(value ?? "").trim().toUpperCase().replace(/[^A-Z0-9+]/g, "");
}

export function findHviInvoiceColumn(headers: string[]): number {
  const invoiceHeaders = ["INVOICENO", "INVOICE", "INVOICENUMBER"];
  return headers.findIndex((header) => invoiceHeaders.includes(normalizeHeader(header)));
}

function parseGradeMatcher(limit: string | null): GradeMatcher | null {
  if (typeof limit !== "string") return null;
  const normalized = limit.trim();
  const rangePattern = new RegExp(`^(${NUMBER_PATTERN})\\s*(?:-|–|—|to)\\s*(${NUMBER_PATTERN})$`, "i");
  const rangeMatch = rangePattern.exec(normalized);
  if (rangeMatch) {
    const lower = Number(rangeMatch[1]);
    const upper = Number(rangeMatch[2]);
    return Number.isFinite(lower) && Number.isFinite(upper) && lower < upper
      ? { kind: "range", lower, upper }
      : null;
  }

  const comparisonMatch = new RegExp(`^(<=|>=|<|>)\\s*(${NUMBER_PATTERN})$`).exec(normalized);
  if (comparisonMatch) {
    const value = Number(comparisonMatch[2]);
    return Number.isFinite(value)
      ? { kind: "comparison", operator: comparisonMatch[1] as "<" | "<=" | ">" | ">=", value }
      : null;
  }

  if (new RegExp(`^${NUMBER_PATTERN}$`).test(normalized)) {
    const value = Number(normalized);
    return Number.isFinite(value) ? { kind: "exact", value } : null;
  }
  return null;
}

function matchesGrade(value: number, matcher: GradeMatcher): boolean {
  if (matcher.kind === "range") return value > matcher.lower && value <= matcher.upper;
  if (matcher.kind === "exact") return value === matcher.value;
  if (matcher.operator === "<") return value < matcher.value;
  if (matcher.operator === "<=") return value <= matcher.value;
  if (matcher.operator === ">") return value > matcher.value;
  return value >= matcher.value;
}

function classifyValue(value: number | null, rules: ParsedGradeRule[]): GradeMatch {
  if (value === null) return { grade: "UNCLASSIFIED", status: "unclassified" };
  const matchingRules = rules.filter((rule) => matchesGrade(value, rule.matcher));
  if (matchingRules.length === 0) return { grade: "UNCLASSIFIED", status: "unclassified" };
  if (matchingRules.length > 1) return { grade: "AMBIGUOUS", status: "ambiguous" };
  return { grade: matchingRules[0].grade, status: "classified" };
}

function toNumericValue(value: unknown): number | null {
  if (value === null || value === undefined || String(value).trim() === "") return null;
  const numericValue = Number(value);
  return Number.isFinite(numericValue) ? numericValue : null;
}

function compareText(left: string, right: string): number {
  return left.localeCompare(right, undefined, { numeric: true, sensitivity: "base" });
}

export function calculateHviGradeDistribution(
  headers: string[],
  rows: unknown[][],
  gradeMaster: HviGradeRule[],
  selectedInvoices: Set<string>
): HviGradeDistributionSummary {
  const findColumn = (aliases: string[]) =>
    headers.findIndex((header) => aliases.includes(normalizeHeader(header)));
  const invoiceColumn = findHviInvoiceColumn(headers);
  const micColumn = findColumn(["MIC", "MICRON"]);
  const plusBColumn = findColumn(["+B", "PLUSB"]);
  const summary: HviGradeDistributionSummary = {
    rows: [],
    inputError: "",
    missingInvoiceBales: 0,
    unclassifiedMicBales: 0,
    unclassifiedPlusBBales: 0,
    ambiguousMicBales: 0,
    ambiguousPlusBBales: 0,
    invalidGradeRules: [],
    missingGradeParameters: [],
  };

  if (invoiceColumn < 0 || micColumn < 0 || plusBColumn < 0) {
    summary.inputError = "The uploaded file must contain Invoice No, MIC, and +B columns.";
    return summary;
  }

  const micRules: ParsedGradeRule[] = [];
  const plusBRules: ParsedGradeRule[] = [];
  const parameterRules = [
    { normalized: "MIC", label: "MIC", target: micRules },
    { normalized: "+B", label: "+B", target: plusBRules },
  ];
  for (const gradeRule of gradeMaster) {
    const parameter = normalizeHeader(gradeRule.parameter);
    const target = parameterRules.find((item) => item.normalized === parameter || (
      item.normalized === "+B" && parameter === "PLUSB"
    ));
    if (!target) continue;

    const matcher = parseGradeMatcher(gradeRule.limit);
    if (!matcher || !gradeRule.grade?.trim()) {
      summary.invalidGradeRules.push(
        `${target.label} / ${gradeRule.grade || "(blank grade)"}: ${gradeRule.limit || "(blank limit)"}`
      );
      continue;
    }
    target.target.push({ grade: gradeRule.grade.trim(), matcher });
  }

  if (micRules.length === 0) summary.missingGradeParameters.push("MIC");
  if (plusBRules.length === 0) summary.missingGradeParameters.push("+B");

  const groupedCounts = new Map<string, HviGradeDistributionRow>();
  for (const row of rows) {
    const invoiceNo = String(row[invoiceColumn] ?? "").trim();
    if (!invoiceNo) {
      summary.missingInvoiceBales += 1;
      continue;
    }
    if (!selectedInvoices.has(invoiceNo)) continue;

    const micMatch = classifyValue(toNumericValue(row[micColumn]), micRules);
    const plusBMatch = classifyValue(toNumericValue(row[plusBColumn]), plusBRules);
    if (micMatch.status === "unclassified") summary.unclassifiedMicBales += 1;
    if (plusBMatch.status === "unclassified") summary.unclassifiedPlusBBales += 1;
    if (micMatch.status === "ambiguous") summary.ambiguousMicBales += 1;
    if (plusBMatch.status === "ambiguous") summary.ambiguousPlusBBales += 1;

    const key = JSON.stringify([invoiceNo, micMatch.grade, plusBMatch.grade]);
    const existing = groupedCounts.get(key);
    if (existing) {
      existing.no_of_bales += 1;
    } else {
      groupedCounts.set(key, {
        invoice_no: invoiceNo,
        mic_grade: micMatch.grade,
        plus_b_grade: plusBMatch.grade,
        no_of_bales: 1,
      });
    }
  }

  summary.rows = [...groupedCounts.values()].sort((left, right) =>
    compareText(left.invoice_no, right.invoice_no) ||
    compareText(left.mic_grade, right.mic_grade) ||
    compareText(left.plus_b_grade, right.plus_b_grade)
  );
  return summary;
}
