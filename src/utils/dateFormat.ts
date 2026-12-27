export function formatDateDdMmYy(value: unknown): string {
  if (value === null || value === undefined || value === "") return "";

  const text = String(value).trim();
  if (!text) return "";

  let year: number;
  let month: number;
  let day: number;

  const isoMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s].*)?$/.exec(text);
  const ddMmYyMatch = /^(\d{1,2})-(\d{1,2})-(\d{2}|\d{4})$/.exec(text);

  if (isoMatch) {
    year = Number(isoMatch[1]);
    month = Number(isoMatch[2]);
    day = Number(isoMatch[3]);
  } else if (ddMmYyMatch) {
    day = Number(ddMmYyMatch[1]);
    month = Number(ddMmYyMatch[2]);
    const shortOrFullYear = ddMmYyMatch[3];
    year = shortOrFullYear.length === 2
      ? 2000 + Number(shortOrFullYear)
      : Number(shortOrFullYear);
  } else if (value instanceof Date && !Number.isNaN(value.getTime())) {
    year = value.getFullYear();
    month = value.getMonth() + 1;
    day = value.getDate();
  } else {
    const parsed = new Date(text);
    if (Number.isNaN(parsed.getTime())) return text;
    year = parsed.getFullYear();
    month = parsed.getMonth() + 1;
    day = parsed.getDate();
  }

  const parsedDate = new Date(year, month - 1, day);
  if (
    parsedDate.getFullYear() !== year
    || parsedDate.getMonth() !== month - 1
    || parsedDate.getDate() !== day
  ) {
    return text;
  }

  return `${String(day).padStart(2, "0")}-${String(month).padStart(2, "0")}-${String(year).slice(-2)}`;
}
