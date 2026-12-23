// The enquiry form on aevoroscience.com. It emails the enquiry to AEVORO's own mailbox and stores none of it.
// The recipient is fixed, so the form can't be used to write to anyone else.
// Deployed with "Verify JWT" off, because visitors have no account. The only secret to set is ENQUIRY_SMTP_PASSWORD.
import nodemailer from "npm:nodemailer@7.0.11";

const env = (name: string, fallback = "") => Deno.env.get(name) || fallback;
const MAILBOX = env("ENQUIRY_MAILBOX", "info@aevoroscience.com");
const HOST = env("ENQUIRY_SMTP_HOST", "mail.spacemail.com");
const PORT = Number(env("ENQUIRY_SMTP_PORT", "465")); // Supabase blocks ports 25 and 587
const ORIGINS = env("ENQUIRY_ORIGINS", "https://aevoroscience.com,https://www.aevoroscience.com").split(",");

const FIELDS = [
  ["name", "Name", 120],
  ["email", "Email", 200],
  ["organisation", "Organisation", 200],
  ["phone", "Phone", 60],
  ["type", "I am a", 60],
  ["country", "Country", 80],
  ["volume", "Estimated units per year", 40],
  ["message", "Message", 4000],
] as const;

/** The mailbox also sends password resets and has an hourly limit, so enquiries may only use part of it. */
async function underHourlyLimit(): Promise<boolean> {
  const keys = JSON.parse(env("SUPABASE_SECRET_KEYS", "{}"));
  const key = keys.default ?? env("SUPABASE_SERVICE_ROLE_KEY");
  const headers: Record<string, string> = { apikey: key, "content-type": "application/json" };
  if (key.startsWith("ey")) headers.authorization = `Bearer ${key}`; // older keys are sent both ways
  const r = await fetch(`${env("SUPABASE_URL")}/rest/v1/rpc/claim_enquiry_slot`, { method: "POST", headers, body: "{}" });
  if (!r.ok) throw new Error(`Hourly limit check failed: ${r.status}`);
  return (await r.json()) === true;
}

Deno.serve(async (req) => {
  const origin = req.headers.get("origin") ?? "";
  const headers: Record<string, string> = { "content-type": "application/json", vary: "Origin" };
  if (ORIGINS.includes(origin)) {
    headers["access-control-allow-origin"] = origin;
    headers["access-control-allow-headers"] = "content-type";
    headers["access-control-allow-methods"] = "POST";
  }
  const answer = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers });

  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (req.method !== "POST") return answer(405, { error: "method" });
  if (!ORIGINS.includes(origin)) return answer(403, { error: "origin" });

  const raw = await req.text();
  if (raw.length > 20_000) return answer(413, { error: "too_long" });
  let input: Record<string, unknown>;
  try {
    input = JSON.parse(raw);
    if (!input || typeof input !== "object") throw 0;
  } catch {
    return answer(400, { error: "format" });
  }
  // A field people can't see. Only automatic form fillers complete it, and they are told it worked.
  if (input.website) return answer(200, { ok: true });

  const f: Record<string, string> = {};
  for (const [key, , max] of FIELDS) {
    const value = typeof input[key] === "string" ? (input[key] as string).trim() : "";
    if (value.length > max) return answer(400, { error: "too_long", field: key });
    f[key] = key === "message" ? value : value.replace(/[\r\n]+/g, " ");
  }
  if (!f.name || !f.message || !/^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/.test(f.email)) return answer(400, { error: "missing" });

  try {
    if (!(await underHourlyLimit())) return answer(429, { error: "busy" });
    const transport = nodemailer.createTransport({
      host: HOST,
      port: PORT,
      secure: PORT === 465,
      auth: env("ENQUIRY_SMTP_PASSWORD") ? { user: MAILBOX, pass: env("ENQUIRY_SMTP_PASSWORD") } : undefined,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
    });
    await transport.sendMail({
      from: { name: "AEVORO website", address: MAILBOX },
      to: MAILBOX,
      replyTo: { name: f.name, address: f.email },
      subject: `Website enquiry: ${f.organisation || f.name}`,
      text: FIELDS.map(([key, label]) => (key === "message" ? `\n${label}:\n${f[key]}` : `${label}: ${f[key] || "-"}`)).join("\n") +
        "\n\nSent from the form on aevoroscience.com. Reply to this email to answer.",
    });
    return answer(200, { ok: true });
  } catch (e) {
    // The error's own text only: never the enquiry.
    console.error("Enquiry not sent:", e instanceof Error ? e.message : "unknown error");
    return answer(502, { error: "not_sent" });
  }
});
