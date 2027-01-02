/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script; Playwright is the copy preinstalled on the test machine */
// Consent browser test: nothing is ticked in advance, the notice opens before anything is accepted, optional choices can
// be refused, an unsaved analysis says so, a clinic is named and gets only what was ticked, and the history shows it all.
// Needs the app running (npm run build && npm start), local Supabase, and portrait.jpg in FACES_DIR.
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");
const { createClient } = require("@supabase/supabase-js");

for (const line of fs.readFileSync(path.join(__dirname, "../../.env.local"), "utf8").split("\n")) {
  const m = line.match(/^([A-Z_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
}
const BASE = "http://localhost:3000";
const FACES = process.env.FACES_DIR || "/tmp/faces";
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

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const email = `consent.${stamp}@example.com`;
  const { data: made, error } = await admin.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
  if (error) throw error;
  const id = made.user.id;
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 })).newPage();
  page.setDefaultTimeout(20000);
  page.on("pageerror", (e) => errors.push(`${page.url()}: ${e.message}`));
  await page.goto(BASE + "/login?next=/register");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: /sign in/i }).click();
  await page.waitForURL(/\/register$/);

  // 1. Registration.
  await page.getByRole("button", { name: "Create my skin record" }).waitFor();
  const boxes = page.locator('input[type="checkbox"][name^="consent"]');
  ok("Five separate boxes, none ticked in advance", (await boxes.count()) === 5 && (await page.locator('input[name^="consent"]:checked').count()) === 0);
  const [notice] = await Promise.all([page.waitForEvent("popup"), page.getByRole("link", { name: "Read the AEVORO Privacy Notice" }).click()]);
  ok("The full notice opens before anything is accepted", await seen(notice, "Personal Data Protection Commissioner of Malaysia"));
  ok("The notice names the providers, the country and withdrawal", (await seen(notice, "Ohio, United States")) && (await seen(notice, "Anthropic:")) && (await seen(notice, "How do I withdraw a consent?")));
  await notice.screenshot({ path: `${OUT}/consent-notice.png`, fullPage: true });
  await notice.close();
  await page.getByLabel("Full name").fill("Test Consent Client");
  await page.getByLabel("Age", { exact: true }).fill("34");
  await page.getByLabel("Mobile number").fill("+60 12-345 6789");
  await page.getByLabel("Country").selectOption("MY");
  await page.getByText("Visible pores", { exact: true }).click();
  for (const n of ["consentPrivacy", "consentImages", "consentTransfer"]) await page.locator(`input[name="${n}"]`).check();
  await page.screenshot({ path: `${OUT}/consent-register.png`, fullPage: true });
  await page.getByRole("button", { name: "Create my skin record" }).click();
  await page.waitForURL(/welcome=1/);
  const rows = (await admin.from("customer_consents").select("consent_type, granted, wording").eq("customer_id", id)).data;
  ok("An account works without the optional choices", rows.length === 4 && rows.filter((r) => !r.granted).map((r) => r.consent_type).sort().join() === "marketing,report_storage");

  // 2. An analysis without saving.
  await page.goto(BASE + "/portal/scan");
  ok("The photo page says the report will not be kept", await seen(page, "You chose not to save photos and reports."));
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Choose photo", exact: true }).and(page.locator(":enabled")).waitFor({ timeout: 30000 });
  await page.getByTestId("photo-input").setInputFiles(path.join(FACES, "portrait.jpg"));
  await page.getByRole("button", { name: "Use this photo" }).click({ timeout: 30000 });
  await page.waitForURL(/\/portal\/assessments\?id=[0-9a-f-]+/, { timeout: 60000 });
  ok("The report opens and says when it closes", await seen(page, "This analysis is not saved."));
  const pdf = await callFunction(page, "report", { id: new URL(page.url()).searchParams.get("id"), kind: "report" });
  ok("Its PDF can be downloaded", pdf.status === 200 && pdf.start === "%PDF", String(pdf.status));
  await page.screenshot({ path: `${OUT}/consent-unsaved.png` });

  // 3. A clinic.
  const name = `Klinik Contoh ${stamp}`;
  const code = `K${String(stamp).slice(-7)}`;
  const clinic = await admin.from("clinics").insert({ name, country: "MY", code }).select("id").single();
  if (clinic.error) throw clinic.error;
  await page.goto(BASE + "/portal/privacy");
  ok("No clinic can see the record at first", await seen(page, "No clinic can see your record."));
  await page.getByLabel("Clinic code").fill(code);
  await page.getByRole("button", { name: "Find my clinic" }).click();
  ok("The clinic is named and nothing optional is ticked", (await seen(page, `What ${name} can see`)) && (await page.locator('input[name="share"]:checked').count()) === 1);
  ok("Finding a clinic shares nothing", (await admin.from("customers").select("clinic_id").eq("id", id).single()).data.clinic_id === null);
  await page.locator('input[value="reports"]').check();
  ok("The agreement names the clinic and only what is ticked", (await seen(page, `my skin results and PDF reports, which show the photograph they were made from) with ${name}`)) && (await page.getByText("my original photographs").count()) === 0);
  await page.locator("#clinic").screenshot({ path: `${OUT}/consent-clinic.png` });
  await page.getByRole("button", { name: `I agree, share with ${name}` }).click();
  await seen(page, `${name} can see what you ticked.`);
  const shared = (await admin.from("customers").select("clinic_id, shared_categories").eq("id", id).single()).data;
  ok("Exactly that is stored", shared.clinic_id === clinic.data.id && shared.shared_categories.join() === "profile,reports", shared.shared_categories.join());
  await page.getByRole("button", { name: `Stop sharing with ${name}` }).click();
  ok("Sharing stops at once", (await seen(page, "No clinic can see your record.")) && (await admin.from("customers").select("clinic_id").eq("id", id).single()).data.clinic_id === null);

  // 4. The history.
  await page.reload();
  const history = page.locator("section, div").filter({ has: page.getByRole("heading", { name: "History of your choices" }) }).last();
  const text = await history.innerText();
  ok("The history shows given, refused and withdrawn choices with results", /Clinic sharing, Klinik Contoh[^\n]* Withdrawn/.test(text) && /Agreed, replaced later/.test(text) && /Agreed, active now/.test(text) && /Not agreed/.test(text) && /The clinic's access has ended/.test(text));
  ok("Each choice has a date and time", (text.match(/\d{1,2} \w+ \d{4},? .*\d{1,2}[:.]\d{2}/g) ?? []).length >= 7, String((text.match(/\d{1,2} \w+ \d{4}/g) ?? []).length));
  ok("Reading the notice is listed as reading, not as a consent", /Privacy notice read/.test(text));
  await history.locator("summary").first().click();
  ok("The exact wording can be opened", await seen(page, /I authorise AEVORO to share the information I have selected/));
  await page.screenshot({ path: `${OUT}/consent-privacy-page.png`, fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  ok("No sideways scroll on a phone", await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));

  ok("No Bahasa Malaysia is left in the app", (await page.goto(BASE + "/privacy/ms")).status() === 404);
  ok("No page errors", errors.length === 0, errors.join(" | "));
  await browser.close();
  console.log(results.join("\n"));
  process.exit(results.some((r) => r.startsWith("FAIL")) ? 1 : 0);
})().catch((e) => {
  console.log(results.join("\n"));
  console.error(e);
  process.exit(1);
});
