// The forms on aevoroscience.com.
// - Enquiries: emailed to AEVORO's own mailbox, and none of it is stored. The recipient is fixed.
// - Newsletter ("action" is join, check or stop): keeps the address in newsletter_subscribers and emails its owner
//   a personal code for 6% off VYRA on a first order, valid for 12 hours. The email's words are fixed, with one email a day per address.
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

const EMAIL = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/;
const SITE = "https://aevoroscience.com";

/** Calls a database function that only the server may run. */
async function rpc(name: string, args: Record<string, unknown> = {}) {
  const keys = JSON.parse(env("SUPABASE_SECRET_KEYS", "{}"));
  const key = keys.default ?? env("SUPABASE_SERVICE_ROLE_KEY");
  const headers: Record<string, string> = { apikey: key, "content-type": "application/json" };
  if (key.startsWith("ey")) headers.authorization = `Bearer ${key}`; // older keys are sent both ways
  const r = await fetch(`${env("SUPABASE_URL")}/rest/v1/rpc/${name}`, { method: "POST", headers, body: JSON.stringify(args) });
  if (!r.ok) throw new Error(`${name} failed: ${r.status}`);
  const text = await r.text();
  return text ? JSON.parse(text) : null;
}

const mailer = () =>
  nodemailer.createTransport({
    host: HOST,
    port: PORT,
    secure: PORT === 465,
    auth: env("ENQUIRY_SMTP_PASSWORD") ? { user: MAILBOX, pass: env("ENQUIRY_SMTP_PASSWORD") } : undefined,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });

const malaysiaTime = (at: string) =>
  new Date(at).toLocaleString("en-GB", { timeZone: "Asia/Kuala_Lumpur", day: "numeric", month: "long", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true }) + " (Malaysia time)";

type Joined = { code: string; stop_token: string; expires_at: string; valid: boolean };
function welcomeEmail({ code, stop_token: stopToken, expires_at, valid }: Joined) {
  const ends = malaysiaTime(expires_at);
  const use = `${SITE}/#welcome=${code}`, stop = `${SITE}/#stop=${stopToken}`;
  const row = (style: string, content: string) => `<tr><td style="padding:${style}">${content}</td></tr>`;
  const page = (rows: string) => `<!doctype html><html lang="en"><body style="margin:0;padding:0;background:#f5f8fc;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f5f8fc;"><tr><td align="center" style="padding:32px 16px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border:1px solid #e3e8ee;border-radius:18px;font-family:Inter,Helvetica,Arial,sans-serif;color:#101c2c;">
${row("32px 32px 0;font-size:18px;letter-spacing:6px;", "AEVORO")}
${rows}
</table></td></tr></table></body></html>`;
  const button = (label: string) => row("20px 32px 0;", `<a href="${use}" style="display:inline-block;background:#0b66d0;color:#ffffff;text-decoration:none;font-size:16px;line-height:24px;padding:12px 24px;border-radius:10px;">${label}</a>`);
  // This address joined before and its 12 hours have passed: it can confirm the newsletter again, without a discount.
  if (!valid) {
    return {
      subject: "Confirm your AEVORO newsletter",
      text: `Welcome back to AEVORO

Please confirm that you want our newsletter: ${use}

Your 6% code for a first VYRA ended on ${ends}. Each email address gets it once.

If you didn't ask for this, you can ignore this email.
Stop newsletters: ${stop}
Questions: ${MAILBOX}`,
      html: page([
        row("24px 32px 0;font-size:24px;line-height:32px;", "Confirm your newsletter"),
        row("12px 32px 0;font-size:16px;line-height:24px;", "Welcome back. Please confirm that you want the AEVORO newsletter."),
        button("Confirm"),
        row("20px 32px 32px;font-size:14px;line-height:22px;color:#56657a;", `Your 6% code for a first VYRA ended on ${ends}. Each email address gets it once. If you didn't ask for this, you can ignore this email. <a href="${stop}" style="color:#0b66d0;">Stop newsletters</a>`),
      ].join("\n")),
    };
  }
  return {
    subject: "Your 6% off your first VYRA: valid for 12 hours",
    text: `Welcome to AEVORO

Thank you for joining our newsletter. Here is your personal code for 6% off VYRA on your first order:

${code}

It is valid for 12 hours, until ${ends}. Send us your order list before then.

Confirm your email and use it: ${use}
Or type the code in your cart on aevoroscience.com.

The discount is for the VYRA device only, not for cartridges.

You get this email because this address joined the newsletter on aevoroscience.com. We send newsletters only after you use the code or the button. If you didn't join, you can ignore this email.
Stop newsletters: ${stop}
Questions: ${MAILBOX}`,
    html: page(`${row("24px 32px 0;font-size:24px;line-height:32px;", "Your 6% off your first VYRA")}
${row("12px 32px 0;font-size:16px;line-height:24px;", "Thank you for joining our newsletter. This is your personal code for 6% off VYRA on your first order.")}
${row("20px 32px 0;", `<div style="background:#f5f8fc;border:1px solid #e3e8ee;border-radius:10px;padding:16px;text-align:center;font-family:Menlo,Consolas,monospace;font-size:22px;letter-spacing:2px;">${code}</div>`)}
${row("12px 32px 0;font-size:16px;line-height:24px;font-weight:600;", `Valid for 12 hours, until ${ends}. Send us your order list before then.`)}
${button("Confirm and use my 6%")}
${row("20px 32px 0;font-size:14px;line-height:22px;color:#56657a;", "You can also type the code in your cart on aevoroscience.com. The discount is for the VYRA device only, not for cartridges.")}
${row("20px 32px 32px;font-size:14px;line-height:22px;color:#56657a;", `You get this email because this address joined the newsletter on aevoroscience.com. We send newsletters only after you use the code or the button. If you didn't join, you can ignore this email. <a href="${stop}" style="color:#0b66d0;">Stop newsletters</a>`)}`),
  };
}

async function newsletter(input: Record<string, unknown>, answer: (status: number, body: unknown) => Response) {
  const text = (key: string, max: number) => (typeof input[key] === "string" ? (input[key] as string).trim().slice(0, max + 1) : "");
  try {
    if (input.action === "check") {
      const code = text("code", 20);
      const found = code.length <= 20 ? await rpc("newsletter_check", { p_code: code }) : null;
      return answer(200, { ok: found?.valid === true, expired: found?.valid === false, expires: found?.expires_at });
    }
    if (input.action === "stop") {
      const token = text("token", 36);
      if (!/^[0-9a-f-]{36}$/i.test(token)) return answer(400, { error: "format" });
      return answer(200, { ok: (await rpc("newsletter_stop", { p_token: token })) === true });
    }
    if (input.action !== "join") return answer(400, { error: "format" });

    const email = text("email", 200), notice = text("notice", 40);
    if (email.length > 200 || !EMAIL.test(email) || input.agreed !== true || !notice) return answer(400, { error: "missing" });
    const joined = await rpc("newsletter_join", { p_email: email, p_notice_version: notice });
    if (joined.busy) return answer(429, { error: "busy" });
    if (joined.send) {
      try {
        await mailer().sendMail({ from: { name: "AEVORO", address: MAILBOX }, to: { name: "", address: email }, ...welcomeEmail(joined) });
      } catch (e) {
        await rpc("newsletter_not_sent", { p_email: email });
        throw e;
      }
    }
    // The same answer for new and known addresses, so nobody can test who has joined.
    return answer(200, { ok: true });
  } catch (e) {
    console.error("Newsletter:", e instanceof Error ? e.message.replace(/\S+@\S+/g, "[address]") : "unknown error");
    return answer(502, { error: "not_sent" });
  }
}

/** What the database knows about the newsletter code on an order list, for whoever answers it. */
async function codeNote(code: string, sender: string): Promise<string> {
  const found = await rpc("newsletter_order", { p_code: code }).catch(() => undefined);
  if (found === undefined) return `${code}: could not be checked. Please check it before giving the discount.`;
  if (found === null) return `${code}: NOT a real code. Do not give the discount.`;
  const lines = [found.valid
    ? `${code}: real code, and this list came in time (it ends on ${malaysiaTime(found.expires_at)}). 6% off VYRA only (not cartridges), first order only.`
    : `${code}: EXPIRED${found.expires_at ? ` on ${malaysiaTime(found.expires_at)}` : ""}. The 6% no longer applies to this list.`];
  if (found.email !== sender.toLowerCase()) lines.push(`It was sent to ${found.email}, not to the address on this enquiry.`);
  lines.push(found.earlier
    ? `It already came with an earlier list on ${malaysiaTime(found.earlier)}. If that became an order, the discount is used.`
    : "This is the first list sent with it.");
  return lines.join("\n");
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

  if (input.action) return await newsletter(input, answer);

  const f: Record<string, string> = {};
  for (const [key, , max] of FIELDS) {
    const value = typeof input[key] === "string" ? (input[key] as string).trim() : "";
    if (value.length > max) return answer(400, { error: "too_long", field: key });
    f[key] = key === "message" ? value : value.replace(/[\r\n]+/g, " ");
  }
  if (!f.name || !f.message || !EMAIL.test(f.email)) return answer(400, { error: "missing" });

  try {
    if ((await rpc("claim_enquiry_slot")) !== true) return answer(429, { error: "busy" });
    const code = typeof input.code === "string" ? input.code.trim().toUpperCase() : "";
    const note = /^[A-Z0-9-]{4,20}$/.test(code) ? `\n\nNewsletter code\n${await codeNote(code, f.email)}` : "";
    await mailer().sendMail({
      from: { name: "AEVORO website", address: MAILBOX },
      to: MAILBOX,
      replyTo: { name: f.name, address: f.email },
      subject: `Website enquiry: ${f.organisation || f.name}`,
      text: FIELDS.map(([key, label]) => (key === "message" ? `\n${label}:\n${f[key]}` : `${label}: ${f[key] || "-"}`)).join("\n") +
        note + "\n\nSent from the form on aevoroscience.com. Reply to this email to answer.",
    });
    return answer(200, { ok: true });
  } catch (e) {
    // The error's own text only: never the enquiry.
    console.error("Enquiry not sent:", e instanceof Error ? e.message : "unknown error");
    return answer(502, { error: "not_sent" });
  }
});
