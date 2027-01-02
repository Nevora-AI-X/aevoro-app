/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script; Playwright is the copy preinstalled on the test machine */
// Privacy browser test: a customer accepts a new notice, sees who opened their record and downloads their data;
// a customer withdraws health consent and asks for deletion on their profile,
// and AEVORO's administrator finishes the deletion. Also checks sign-in never leads to another site.
// Needs the app running (npm run build && npm start) and local Supabase.
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");
const NOTICE_VERSION = require("./notice-version.cjs");
const { createClient } = require("@supabase/supabase-js");

for (const line of fs.readFileSync(path.join(__dirname, "../../.env.local"), "utf8").split("\n")) {
  const m = line.match(/^([A-Z_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
}
const BASE = "http://localhost:3000";
const OUT = process.env.E2E_OUT || "test-results/e2e";
fs.mkdirSync(OUT, { recursive: true });
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
/** Calls one of the server functions with this page's own sign-in, going around the buttons. */
const callFunction = (page, name, body) =>
  page.evaluate(
    async ([url, body]) => {
      const key = Object.keys(localStorage).find((k) => k.endsWith("-auth-token"));
      const token = key ? JSON.parse(localStorage[key]).access_token : "none";
      const res = await fetch(url, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(body) });
      return { status: res.status, start: (await res.text()).slice(0, 4) };
    },
    [`${url}/functions/v1/${name}`, body],
  );
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(url)) throw new Error("Local Supabase only");
const admin = createClient(url, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });

const results = [];
const ok = (name, cond, extra = "") => results.push(`${cond ? "PASS" : "FAIL"} ${name}${extra ? " — " + extra : ""}`);
const seen = (p, text, timeout = 8000) => p.getByText(text).first().waitFor({ timeout }).then(() => true).catch(() => false);
const PASSWORD = "Aevoro-Test-2026";
const stamp = Date.now();

function totp(secret) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const c of secret.replace(/=+$/, "").toUpperCase()) bits += alphabet.indexOf(c).toString(2).padStart(5, "0");
  const key = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 1000 / 30)));
  const h = crypto.createHmac("sha1", key).update(counter).digest();
  const o = h[h.length - 1] & 0xf;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, "0");
}

async function account(label) {
  const email = `${label}.${stamp}@example.com`;
  const { data, error } = await admin.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
  if (error) throw error;
  return { id: data.user.id, email };
}

async function customer(label = "client") {
  const a = await account(label);
  const client = createClient(url, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } });
  await client.auth.signInWithPassword({ email: a.email, password: PASSWORD });
  const reg = await client.rpc("register_customer", {
    p_full_name: "Test Linked Client", p_age_years: 38, p_mobile: "+60 12-345 6789", p_country: "MY",
    p_main_concerns: ["texture"], p_notice_version: NOTICE_VERSION, p_consent_privacy: true,
    p_consent_image_processing: true, p_consent_report_storage: true, p_consent_overseas_transfer: true,
  });
  if (reg.error) throw reg.error;
  return { ...a, client, code: reg.data };
}

async function signIn(page, email) {
  await page.goto(BASE + "/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: /sign in/i }).click();
}

async function setUpTwoStep(page) {
  await page.getByRole("button", { name: "Set up two-step sign-in" }).click();
  const secret = (await page.locator(".data").first().innerText()).trim();
  await page.getByLabel("6-digit code").fill(totp(secret));
  await page.getByRole("button", { name: "Turn on" }).click();
}

(async () => {
  const boss = await account("boss");
  const { error } = await admin.from("clinic_users").insert({ id: boss.id, role: "super_admin", full_name: "AEVORO Owner" });
  if (error) throw error;
  const c = await customer();
  const consent = async (type) => (await admin.from("current_consents").select("granted").eq("customer_id", c.id).eq("consent_type", type).maybeSingle()).data?.granted === true;
  const browser = await chromium.launch();
  const errors = [];
  const open = async (tag, options) => {
    const p = await (await browser.newContext(options)).newPage();
    p.setDefaultTimeout(15000);
    p.on("pageerror", (e) => errors.push(`${tag} ${p.url()}: ${e.message}`));
    return p;
  };

  // 1. Sign-in with a crafted address stays on this site.
  const cp = await open("customer", { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  await cp.goto(BASE + "/login?next=" + encodeURIComponent("/\\evil.example"));
  await cp.getByLabel("Email").fill(c.email);
  await cp.getByLabel("Password").fill(PASSWORD);
  await cp.getByRole("button", { name: /sign in/i }).click();
  await cp.waitForURL(/\/portal$/);
  ok("A crafted sign-in link stays on AEVORO", cp.url() === BASE + "/portal", cp.url());

  // 2. Health consent on the privacy page.
  await cp.goto(BASE + "/portal/privacy");
  const health = cp.locator('input[name="health_information"]');
  ok("Health answers start switched off", !(await health.isChecked()));
  await health.check();
  await cp.getByRole("button", { name: "Save choices" }).click();
  ok("Switching it on is saved", (await seen(cp, "Your choices are saved.")) && (await consent("health_information")));
  const { data: cons } = await c.client.from("consultations").insert({ customer_id: c.id, form_version: "e2e-1", started_by: c.id }).select("id").single();
  const ins = await c.client.from("consultation_answers").insert({ consultation_id: cons.id, customer_id: c.id, question_key: "health_allergies", answer: "yes", is_health: true, answered_by: c.id });
  if (ins.error) throw ins.error;

  // A page left open from before must not undo the newer choice.
  const stale = await cp.context().newPage();
  await stale.goto(BASE + "/portal/privacy");
  await stale.locator('input[name="marketing"]').check();
  await cp.reload();
  await cp.locator("form:has(input[name=health_information])").screenshot({ path: `${OUT}/privacy-choices.png` });
  await cp.locator('input[name="health_information"]').uncheck();
  await cp.getByRole("button", { name: "Save choices" }).click();
  await seen(cp, "Your choices are saved.");
  const left = (await admin.from("consultation_answers").select("id").eq("customer_id", c.id)).data.length;
  ok("Switching it off deletes the health answers", !(await consent("health_information")) && left === 0, `${left} left`);
  await stale.getByRole("button", { name: "Save choices" }).click();
  await seen(stale, "Your choices are saved.");
  ok("An older open page doesn't switch it back on", !(await consent("health_information")) && (await consent("marketing")));
  ok("Photo consent was not touched", await consent("image_processing"));

  // 3. A new notice: nothing new can be analysed until it is accepted.
  const older = await admin.from("customer_consents").insert([
    { customer_id: c.id, consent_type: "overseas_transfer", granted: false, notice_version: "older" },
  ]);
  if (older.error) throw older.error;
  await cp.goto(BASE + "/portal/scan");
  ok("The photo page asks to accept the new notice first", (await seen(cp, "We have a new privacy notice.")) && (await cp.getByText("Before you take a photo").count()) === 0);
  await cp.goto(BASE + "/portal");
  ok("The dashboard shows the new notice", await seen(cp, "We have a new privacy notice."));
  await cp.getByRole("link", { name: "Review the new notice" }).click();
  await cp.waitForURL(/\/portal\/privacy\/notice$/);
  await cp.locator('input[name="consentPrivacy"]').check();
  await cp.screenshot({ path: `${OUT}/privacy-new-notice.png`, fullPage: true });
  await cp.getByRole("button", { name: "Accept" }).click();
  ok("Overseas transfer must be ticked too", await seen(cp, "This consent is needed"));
  await cp.locator('input[name="consentTransfer"]').check();
  await cp.getByRole("button", { name: "Accept" }).click();
  await cp.waitForURL(/\/portal\/privacy\?accepted=1$/);
  ok("Accepting is saved", (await seen(cp, "Thank you. Your choices are saved.")) && (await consent("overseas_transfer")));
  await cp.goto(BASE + "/portal/scan");
  ok("The photo page opens with the photo and AI notes", await seen(cp, "Before you take a photo"));
  await cp.screenshot({ path: `${OUT}/privacy-photo-page.png`, fullPage: true });

  // 4. Who opened my record, and my data.
  const clinicName = `Klinik Contoh ${stamp}`;
  const clinic = await admin.from("clinics").insert({ name: clinicName, country: "MY", code: `E${String(stamp).slice(-7)}` }).select("id").single();
  if (clinic.error) throw clinic.error;
  const pro = await account("pro");
  await admin.from("clinic_users").insert({ id: pro.id, role: "clinic_professional", clinic_id: clinic.data.id, full_name: "Hidden Staff Name" });
  await admin.from("audit_logs").insert({ actor_id: pro.id, actor_kind: "staff", action: "view", target_table: "customers", target_id: c.id, customer_code: c.code, detail: { page: "record" } });
  await admin.storage.from("assessment-images").upload(`${c.id}/photo.jpg`, Buffer.from([255, 216, 255, 224]), { contentType: "image/jpeg" });
  const profile = (await admin.from("current_profiles").select("id").eq("customer_id", c.id).single()).data;
  const scan = await admin.from("skin_assessments").insert({ customer_id: c.id, profile_id: profile.id, age_at_assessment: 38, provider: "demo", provider_model_version: "demo-1", is_demo: true, capture_quality: {} }).select("id").single();
  if (scan.error) throw scan.error;
  const image = await admin.from("assessment_images").insert({ assessment_id: scan.data.id, customer_id: c.id, kind: "capture", storage_path: `${c.id}/photo.jpg`, width: 600, height: 800, sha256: "0".repeat(64), location_data_removed: true }).select("id").single();
  if (image.error) throw image.error;
  await cp.goto(BASE + "/portal/privacy");
  ok("The clinic that opened the record is listed", await seen(cp, clinicName));
  ok("The staff member's name is not shown", (await cp.getByText("Hidden Staff Name").count()) === 0);
  await cp.screenshot({ path: `${OUT}/privacy-page.png`, fullPage: true });
  ok("No sideways scroll on a phone", await cp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  const [file] = await Promise.all([cp.waitForEvent("download"), cp.getByRole("button", { name: "Download my data" }).click()]);
  const copy = JSON.parse(fs.readFileSync(await file.path(), "utf8"));
  ok("The data file holds the profile, consents and record views", copy.about.email === c.email && copy.profile_versions[0].full_name === "Test Linked Client" && copy.consents.length > 6 && copy.privacy_notices_read.length === 1 && copy.record_opened_by_staff.length === 1, file.suggestedFilename());
  const [photo] = await Promise.all([cp.waitForEvent("download"), cp.getByRole("button", { name: /^Download the photo/ }).click()]);
  ok("A photo downloads", fs.readFileSync(await photo.path()).length === 4, photo.suggestedFilename());
  const stranger = await open("stranger");
  const other = await customer("stranger");
  await signIn(stranger, other.email);
  await stranger.waitForURL(/\/portal$/);
  const peek = await callFunction(stranger, "account", { action: "photo-file", id: image.data.id });
  ok("Another customer can't download it", peek.status === 404, String(peek.status));
  const signedOut = await open("signed out");
  await signedOut.goto(BASE + "/portal/privacy");
  await signedOut.waitForURL(/\/login\?next=/);
  const refused = await callFunction(signedOut, "account", { action: "photo-file", id: image.data.id });
  ok("Signed-out visitors are sent to sign in and get no photo", refused.status === 401, String(refused.status));

  // 5. The notice.
  await cp.goto(BASE + "/privacy");
  ok("The English notice states the United States", await seen(cp, "are stored in Ohio, United States."));
  await cp.screenshot({ path: `${OUT}/privacy-notice.png`, fullPage: true });

  // 6. The customer asks for deletion.
  await cp.goto(BASE + "/portal/profile");
  await cp.locator('input[name="confirm"]').check();
  await cp.getByRole("button", { name: "Request account deletion" }).click();
  ok("The request is confirmed on the page", await seen(cp, "Your clinic can no longer see your record."));

  // 7. The administrator finishes it.
  const ap = await open("admin", { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  await signIn(ap, boss.email);
  await ap.waitForURL(/\/(clinic|portal|register|admin)/);
  await ap.goto(BASE + "/admin");
  await ap.waitForURL(/\/clinic\/setup$/);
  await setUpTwoStep(ap);
  await ap.waitForURL(/\/admin$/);
  await ap.getByRole("link", { name: "Deletions" }).click();
  await ap.waitForURL(/\/admin\/deletions$/);
  ok("Unused accounts are listed on the same page", await seen(ap, "No unused accounts."));
  const row = ap.getByRole("listitem").filter({ hasText: c.email });
  ok("The request is on the list", await row.waitFor().then(() => true));
  await row.getByRole("button", { name: "Delete permanently" }).click();
  await row.screenshot({ path: `${OUT}/privacy-deletion.png` });
  await row.getByRole("button", { name: "Keep as is" }).click();
  ok("Keep as is deletes nothing", (await admin.from("customers").select("id").eq("id", c.id)).data.length === 1);
  await row.getByRole("button", { name: "Delete permanently" }).click();
  await row.getByRole("button", { name: "Yes, delete" }).click();
  await row.waitFor({ state: "detached" });
  const gone = {
    records: (await admin.from("customers").select("id").eq("id", c.id)).data.length,
    files: (await admin.storage.from("assessment-images").list(c.id)).data.length,
    signIn: (await admin.auth.admin.getUserById(c.id)).data.user ? 1 : 0,
  };
  ok("Records, photo and sign-in are all gone", !gone.records && !gone.files && !gone.signIn, JSON.stringify(gone));
  const again = await open("again");
  await signIn(again, c.email);
  ok("The deleted customer can't sign in", (await again.getByRole("alert").first().waitFor().then(() => true).catch(() => false)) && /\/login/.test(again.url()));

  ok("No page errors", errors.length === 0, errors.join(" | "));
  await browser.close();
  console.log(results.join("\n"));
  process.exit(results.some((r) => r.startsWith("FAIL")) ? 1 : 0);
})().catch((e) => {
  console.log(results.join("\n"));
  console.error(e);
  process.exit(1);
});
