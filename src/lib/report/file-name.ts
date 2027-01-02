/** A client's name without the characters that file names can't hold. */
export const safeName = (name: string) =>
  name
    .replace(/[\\/:*?"<>|\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80) || "client";

/**
 * "AEVORO report - Siti Aishah - 2026-12-20 - AEVORO-R-2026-000001.pdf": the client's name on the day
 * of the scan, the date (Malaysia time) and the report number, so saved files are easy to find.
 */
export function reportFileName(r: { full_name_at_assessment: string; assessed_at: string; report_number: string }) {
  const date = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kuala_Lumpur" }).format(new Date(r.assessed_at));
  return `AEVORO report - ${safeName(r.full_name_at_assessment)} - ${date} - ${r.report_number}.pdf`;
}

/** A download header that keeps the name as written (RFC 5987), with a plain-letters copy for older browsers. */
export function attachmentHeader(fileName: string) {
  const plain = fileName
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/[^\x20-\x7e]/g, "_")
    .replace(/[";\\]/g, "_");
  const encoded = encodeURIComponent(fileName).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `attachment; filename="${plain}"; filename*=UTF-8''${encoded}`;
}
