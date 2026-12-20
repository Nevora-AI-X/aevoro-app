// Finding reports by the client's name, Customer ID, report number or date.
// Search runs on rows the signed-in person may already see (row-level security decides that).

export type SearchableReport = {
  report_number: string;
  assessed_at: string;
  full_name_at_assessment?: string | null;
  customer_code?: string | null;
};

/** Lower case, without accents, single spaces, so "Siti Aishah", "siti  AISHAH" and "Siti Äishah" all match. */
function fold(text: string) {
  return text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** The search box value, cleaned. Empty when there is no search. */
export function cleanQuery(value: unknown) {
  return typeof value === "string"
    ? value.replace(/\s+/g, " ").trim().slice(0, 80)
    : "";
}

/** The date of a report in the forms people type: 20 December 2026, 20 Dec 2026, 2026-12-20, 20/12/2026, 20-12-2026. */
function dateForms(iso: string) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "Asia/Kuala_Lumpur",
  }).formatToParts(new Date(iso));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  const dd = get("day");
  const mm = get("month");
  const yyyy = get("year");
  const long = new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Kuala_Lumpur",
  }).format(new Date(iso));
  const short = new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kuala_Lumpur",
  }).format(new Date(iso));
  const d = String(Number(dd));
  const m = String(Number(mm));
  return [
    long,
    short,
    `${yyyy}-${mm}-${dd}`,
    `${dd}/${mm}/${yyyy}`,
    `${d}/${m}/${yyyy}`,
    `${dd}-${mm}-${yyyy}`,
    `${d}-${m}-${yyyy}`,
    `${dd}.${mm}.${yyyy}`,
  ];
}

/** Every word typed must appear in the report's name, Customer ID, report number or date. */
export function reportMatches(report: SearchableReport, query: string) {
  const words = fold(query).split(" ").filter(Boolean);
  if (!words.length) return true;
  const text = fold(
    [
      report.full_name_at_assessment ?? "",
      report.customer_code ?? "",
      report.report_number,
      ...dateForms(report.assessed_at),
    ].join(" "),
  );
  return words.every((w) => text.includes(w));
}

/** Every word typed must appear in the client's name or Customer ID. */
export function clientMatches(
  client: { full_name: string; customer_code: string },
  query: string,
) {
  const words = fold(query).split(" ").filter(Boolean);
  const text = fold(`${client.full_name} ${client.customer_code}`);
  return words.every((w) => text.includes(w));
}
