import { createClient } from "./supabase/client";

/** Calls one of AEVORO's server functions on Supabase as the signed-in person. */
export async function callFunction(name: "account" | "scan" | "report", body: FormData | Record<string, unknown>) {
  const { data } = await createClient().auth.getSession();
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
  const isForm = body instanceof FormData;
  return fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/${name}`, {
    method: "POST",
    headers: {
      apikey: key,
      ...(data.session ? { Authorization: `Bearer ${data.session.access_token}` } : {}),
      ...(isForm ? {} : { "Content-Type": "application/json" }),
      // Without this, Supabase runs the function near the visitor. The privacy notice says United States.
      "x-region": "us-east-1",
    },
    body: isForm ? body : JSON.stringify(body),
  });
}

/** A five-minute private link to the photo of an analysis, or null. */
export async function photoLink(assessmentId: string) {
  const res = await callFunction("account", { action: "photo-links", ids: [assessmentId] }).catch(() => null);
  if (!res?.ok) return null;
  const { links } = (await res.json()) as { links: Record<string, string> };
  return links[assessmentId] ? process.env.NEXT_PUBLIC_SUPABASE_URL + links[assessmentId] : null;
}

/** Fetches one of the PDFs. `kind` "insights" needs a mode. */
export async function fetchPdf(id: string, kind: "report" | "insights", mode?: "client" | "therapist") {
  let res = await callFunction("report", { id, kind, mode });
  if (res.status >= 500) {
    // The report may still be being made, or the function ran out of time: once more is usually enough.
    await new Promise((r) => setTimeout(r, 2000));
    res = await callFunction("report", { id, kind, mode });
  }
  if (!res.ok) throw new Error(`PDF ${res.status}`);
  const name = res.headers.get("content-disposition")?.match(/filename="([^"]+)"/)?.[1] ?? "AEVORO.pdf";
  return new File([await res.blob()], name, { type: "application/pdf" });
}

/** Hands a file to the browser's own download. */
export function saveFile(file: File) {
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  a.click();
  // Safari reads the file a moment after the click.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
