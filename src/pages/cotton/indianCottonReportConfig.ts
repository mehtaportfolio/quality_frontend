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
