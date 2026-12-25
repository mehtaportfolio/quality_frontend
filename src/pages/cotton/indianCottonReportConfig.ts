export const INDIAN_COTTON_PARAMETER_GROUPS = [
  {
    key: "hvi",
    label: "HVI Data",
    columns: ["LEN", "UNF", "SCI", "MIC", "MIC CV%", "STR", "ELG", "SFI", "Rd", "B", "CG"],
  },
  {
    key: "trashMoisture",
    label: "Trash & Moisture",
    columns: ["TRASH%", "MC", "Probe Moisture"],
  },
  {
    key: "afis",
    label: "AFIS Data",
    columns: [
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
    ],
  },
] as const;

export const ALL_INDIAN_COTTON_PARAMETER_COLUMNS: string[] =
  INDIAN_COTTON_PARAMETER_GROUPS.flatMap((group) => group.columns);

export interface IndianCottonQualityLimit {
  parameter_name: string;
  condition_operator: "<" | "<=" | ">" | ">=";
  threshold: number;
  min_limit: number | null;
  max_limit: number | null;
  is_active: boolean | null;
  category: string | null;
}

export function matchesIndianCottonQualityThreshold(value: number, limit: IndianCottonQualityLimit): boolean {
  switch (limit.condition_operator) {
    case "<":
      return value < limit.threshold;
    case "<=":
      return value <= limit.threshold;
    case ">":
      return value > limit.threshold;
    case ">=":
      return value >= limit.threshold;
  }
}

export function matchesIndianCottonQualityBounds(value: number, limit: IndianCottonQualityLimit): boolean {
  return (limit.min_limit !== null && value < limit.min_limit)
    || (limit.max_limit !== null && value > limit.max_limit);
}

export function formatIndianCottonNumericValue(value: unknown): string {
  if (typeof value !== "number" && typeof value !== "string") return String(value);
  if (typeof value === "string" && value.trim() === "") return value;

  const numericValue = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numericValue)) return String(value);
  return numericValue.toFixed(2).replace(/\.?0+$/, "");
}

export function formatIndianCottonCgValue(value: unknown): string {
  if (value === null || value === undefined) return "";

  const text = String(value);
  if (typeof value === "string" && !/^\d+(?:\.0+)?$/.test(text.trim())) return text;

  const serial = Number(value);
  if (!Number.isSafeInteger(serial) || serial < 1000 || serial > 2_958_465) return text;

  const date = new Date(Date.UTC(1899, 11, 30) + serial * 24 * 60 * 60 * 1000);
  return Number.isNaN(date.getTime()) ? text : `${date.getUTCDate()}-${date.getUTCMonth() + 1}`;
}
