/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script; Playwright is the copy preinstalled on the test machine */
// Phase 4 browser test: a customer links their clinic, a professional sets up two-step sign-in,
// records treatment visits with before and after photos, and both see the comparison.
// Needs the app running (npm run build && npm start), local Supabase, and portrait.jpg in FACES_DIR.
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");
const { chromium } = require("playwright");
const { createClient } = require("@supabase/supabase-js");
const sharp = require("sharp");

for (const line of fs.readFileSync(path.join(__dirname, "../../.env.local"), "utf8").split("\n")) {
  const m = line.match(/^([A-Z_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
}
const BASE = "http://localhost:3000";
const FACES = process.env.FACES_DIR || "/tmp/faces";
const OUT = process.env.E2E_OUT || "test-results/e2e";
const SHARE = process.env.E2E_SHARE || OUT;
const DEMO_CLINIC = "00000000-0000-4000-8000-000000000001";
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(SHARE, { recursive: true });
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(url)) throw new Error("Local Supabase only");
const admin = createClient(url, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });

const results = [];
const ok = (name, cond, extra = "") => results.push(`${cond ? "PASS" : "FAIL"} ${name}${extra ? " — " + extra : ""}`);
const seen = (p, text, timeout = 8000) => p.getByText(text).first().waitFor({ timeout }).then(() => true).catch(() => false);
// Shared screenshots never show the test face.
const BLUR = 'img[alt*="photo"],img[alt*="Photo"]{filter:blur(40px)}';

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
  const email = `${label}.${Date.now()}@example.com`;
  const password = "Aevoro-Test-2026";
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  return { id: data.user.id, email, password };
}

async function customer() {
  const a = await account("treated");
  const client = createClient(url, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } });
  await client.auth.signInWithPassword({ email: a.email, password: a.password });
  const reg = await client.rpc("register_customer", {
    p_full_name: "Test Treatment Client", p_age_years: 38, p_mobile: "+60 12-345 6789", p_country: "MY",
    p_main_concerns: ["pigmentation", "texture"], p_notice_version: "e2e", p_consent_privacy: true,
    p_consent_image_processing: true, p_consent_report_storage: true, p_sensitivities: "None known",
  });
  if (reg.error) throw reg.error;
  return { ...a, code: reg.data };
}

async function professional() {
  const a = await account("pro");
  const { error } = await admin.from("clinic_users").insert({ id: a.id, role: "clinic_professional", clinic_id: DEMO_CLINIC, full_name: "Dr Test Professional" });
  if (error) throw error;
  return a;
}

async function signIn(page, who) {
  await page.goto(BASE + "/login");
  await page.getByLabel("Email").fill(who.email);
  await page.getByLabel("Password").fill(who.password);
  await page.getByRole("button", { name: /sign in/i }).click();
}

async function clinicPhoto(page, sessionUrl, timing, file) {
  await page.goto(`${sessionUrl}/photo?timing=${timing}`);
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Choose photo", exact: true }).and(page.locator(":enabled")).waitFor({ timeout: 30000 });
  await page.getByTestId("photo-input").setInputFiles(path.join(FACES, file));
  await page.getByRole("button", { name: "Use this photo" }).waitFor({ timeout: 15000 });
  await page.getByRole("button", { name: "Use this photo" }).click();
  await page.waitForURL(new RegExp(`/clinic/sessions/[0-9a-f-]+\\?photo=${timing}`), { timeout: 30000 });
}

(async () => {
  // The after photo: same person and light, a slightly different shot.
  await sharp(path.join(FACES, "portrait.jpg")).modulate({ brightness: 1.03 }).jpeg({ quality: 92 }).toFile(path.join(FACES, "portrait-after.jpg"));
  const c = await customer();
  const pro = await professional();
  const browser = await chromium.launch();
  const errors = [];
  const watch = (p, tag) => {
    p.on("pageerror", (e) => errors.push(`${tag} ${p.url()}: ${e.message}`));
    p.on("console", (m) => m.type() === "error" && !/Failed to load resource|TensorFlow Lite XNNPACK|404/.test(m.text()) && errors.push(`${tag} ${p.url()}: ${m.text()}`));
  };

  // 1. The customer links the clinic with its code.
  const cctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const cp = await cctx.newPage();
  global.__page = cp;
  watch(cp, "customer");
  await signIn(cp, c);
  await cp.waitForURL(/\/portal$/);
  await cp.goto(BASE + "/portal/treatments");
  ok("Customer sees no treatments yet", await seen(cp, "No treatments recorded yet."));
  await cp.goto(BASE + "/portal/profile#clinic");
  await cp.getByLabel("Clinic code").fill("nope99");
  await cp.getByRole("button", { name: "Link my clinic" }).click();
  ok("Unknown clinic code refused", await seen(cp, "We couldn't find a clinic with that code"));
  await cp.getByLabel("Clinic code").fill("demo01");
  await cp.getByRole("button", { name: "Link my clinic" }).click();
  ok("Customer links the clinic by code", await seen(cp, "Your record is now shared with AEVORO Demo Clinic."));
  ok("Profile shows the linked clinic", await seen(cp, "Linked to"));

  // 2. The professional must turn on two-step sign-in before any record opens.
  const sctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const sp = await sctx.newPage();
  global.__page = sp;
  watch(sp, "staff");
  await signIn(sp, pro);
  await sp.waitForURL("**/clinic/setup", { timeout: 15000 });
  ok("Staff sign-in goes to the clinic area", true);
  await sp.goto(`${BASE}/clinic/customers/${c.id}`);
  await sp.waitForURL("**/clinic/setup", { timeout: 15000 });
  ok("No client record opens without two-step sign-in", true);
  await sp.getByRole("button", { name: "Set up two-step sign-in" }).click();
  const secret = (await sp.locator(".data").first().innerText()).trim();
  await sp.getByLabel("6-digit code").fill(totp(secret));
  await sp.getByRole("button", { name: "Turn on" }).click();
  await sp.waitForURL(/\/clinic$/, { timeout: 15000 });
  ok("Two-step sign-in set up, then the client list opens", await seen(sp, "Test Treatment Client"));
  ok("Client list shows the clinic code", await seen(sp, "DEMO01"));
  await sp.getByPlaceholder("Name, Customer ID, report number or date").fill(c.code);
  await sp.getByRole("button", { name: "Search" }).click();
  await sp.waitForURL(/q=/);
  ok("Search by Customer ID finds the client", await seen(sp, "Test Treatment Client"));
  await sp.screenshot({ path: `${SHARE}/clinic-clients-desktop.png`, fullPage: true });

  // 3. Record the first VYRA visit.
  await sp.getByRole("link", { name: "Test Treatment Client" }).click();
  await sp.waitForURL(/\/clinic\/customers\//);
  await seen(sp, "Record a treatment visit");
  ok("Record shows the client's sensitivities", await seen(sp, "None known"));
  await sp.getByLabel("Treatment").selectOption({ label: "VYRA" });
  await sp.getByLabel("Forehead").check();
  await sp.getByLabel("Left cheek").check();
  await sp.getByLabel("Notes").fill("First VYRA session. Client comfortable throughout.");
  await sp.screenshot({ path: `${SHARE}/clinic-record-desktop.png`, fullPage: true });
  await sp.getByRole("button", { name: "Save visit" }).click();
  await sp.waitForURL(/\/clinic\/sessions\/[0-9a-f-]+$/, { timeout: 15000 });
  const session1 = sp.url();
  ok("First visit is VYRA, session 1", await seen(sp, "VYRA, session 1"));

  // 4. Before and after photos for the visit.
  await clinicPhoto(sp, session1, "before", "portrait.jpg");
  ok("Before photo saved and linked", await seen(sp, "Before treatment photo saved"));
  await clinicPhoto(sp, session1, "after", "portrait-after.jpg");
  ok("After photo saved and linked", await seen(sp, "After treatment photo saved"));
  ok("Visit shows the before-and-after comparison", await seen(sp, "Before and after this visit"));
  ok("Photos taken in similar conditions are comparable", await seen(sp, "Comparable photos."));
  const changes = await sp.locator("tbody td:last-child").allInnerTexts();
  ok("Comparison shows a change for every measurement", changes.length === 10 && changes.every((t) => /^(\+\d+|−\d+|0)$/.test(t.trim())), changes.join(" "));
  ok("After photo carries the treatment caution", await seen(sp, "straight after a treatment"));
  await sp.addStyleTag({ content: BLUR });
  await sp.screenshot({ path: `${SHARE}/clinic-visit-desktop.png`, fullPage: true });

  const { data: photos } = await admin.from("treatment_photos").select("assessment_id, timing, taken_by").order("created_at", { ascending: false }).limit(2);
  ok("Database links both photos, taken by the professional", photos.length === 2 && photos.every((p) => p.taken_by === pro.id) && photos.map((p) => p.timing).sort().join() === "after,before");
  const afterId = photos.find((p) => p.timing === "after").assessment_id;
  const { data: afterRow } = await admin.from("skin_assessments").select("created_by, age_at_assessment").eq("id", afterId).single();
  ok("Clinic photo stores who took it and the age that day", afterRow.created_by === pro.id && afterRow.age_at_assessment === 38);

  // Find reports by report number and by name and date, then send one to the client.
  const { data: afterReport } = await admin.from("skin_assessments").select("report_number, assessed_at").eq("id", afterId).single();
  await sp.goto(`${BASE}/clinic?q=${encodeURIComponent(afterReport.report_number)}`);
  ok("Clinic search by report number finds the report", await seen(sp, `Reports matching “${afterReport.report_number}”`) && (await sp.locator(`a[href="/clinic/assessments/${afterId}"]`).count()) === 1);
  await sp.screenshot({ path: `${SHARE}/clinic-search-desktop.png`, fullPage: true });
  const scanDay = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Asia/Kuala_Lumpur" }).format(new Date(afterReport.assessed_at));
  await sp.goto(`${BASE}/clinic?q=${encodeURIComponent("treatment client " + scanDay)}`);
  await seen(sp, "Reports matching");
  ok("Clinic search by name and date finds the client's reports", (await sp.locator('a[href^="/clinic/assessments/"]').count()) >= 2);
  await sp.goto(`${BASE}/clinic?q=${encodeURIComponent("nobody 01/01/2020")}`);
  ok("Clinic search with no match says so", await seen(sp, "No client matches that search."));
  await sp.goto(`${BASE}/clinic/assessments/${afterId}`);
  ok("Staff report page offers sending to the client", await seen(sp, "Send to the client"));
  ok(
    "Staff see the approved consultant-style report, without the draft banner",
    (await seen(sp, "Your skin at a glance")) && !(await sp.getByText("Draft wording").count()) && (await seen(sp, "Your three care priorities")) && (await seen(sp, "Area by area")),
  );
  await sp.getByText("Your skin at a glance").scrollIntoViewIfNeeded();
  await sp.screenshot({ path: `${SHARE}/staff-consult-report.png`, fullPage: true });
  const wa = await sp.getByRole("link", { name: "WhatsApp" }).getAttribute("href");
  const waText = decodeURIComponent(wa.split("?text=")[1] || "");
  ok("WhatsApp opens the client's number with a ready message and secure link", wa.startsWith("https://wa.me/60123456789?text=") && waText.startsWith("Hi Test, your AEVORO skin analysis report") && waText.includes(afterReport.report_number) && waText.includes(`/portal/assessments/${afterId}`), waText);
  const mail = await sp.getByRole("link", { name: "Email" }).getAttribute("href");
  ok("Email opens a message to the client's email", mail.startsWith(`mailto:${c.email}?subject=`), mail.slice(0, 90));
  await sp.addStyleTag({ content: BLUR });
  await sp.screenshot({ path: `${SHARE}/clinic-send-desktop.png`, fullPage: true });

  // Phase 6: the professional reviews the suggested Top 5 and saves it for the client.
  ok("Staff see the draft plan for the client", (await seen(sp, "Plan for the client")) && (await seen(sp, "Suggested routine (draft)")));
  const suggested = await sp.getByLabel("Action 1").inputValue();
  ok("Top 5 is prefilled from the rules", suggested.length >= 5, suggested);
  await sp.getByLabel("Action 2").fill("Book your next VYRA session in four weeks.");
  await sp.getByRole("button", { name: "Save Top 5 for the client" }).click();
  ok("Top 5 saved", await seen(sp, "The client now sees these actions"));
  const { data: plans } = await admin.from("action_plans").select("version, items, edited_by").eq("assessment_id", afterId);
  ok("Saved as version 1 by the professional", plans.length === 1 && plans[0].version === 1 && plans[0].edited_by === pro.id && plans[0].items[1] === "Book your next VYRA session in four weeks.", JSON.stringify(plans));
  await sp.screenshot({ path: `${SHARE}/clinic-top5-desktop.png`, fullPage: true });
  // Phase 7: insights on screen fold per concern; the therapist sheet downloads, marked DRAFT.
  ok("Staff see folding insights, marked draft", (await seen(sp, "Skin & lifestyle insights")) && (await seen(sp, "DRAFT wording")) && (await sp.locator("details").count()) >= 1);
  const [sheet] = await Promise.all([sp.waitForEvent("download"), sp.getByRole("link", { name: "Therapist sheet (PDF)" }).click()]);
  fs.copyFileSync(await sheet.path(), `${OUT}/therapist-sheet.pdf`);
  const sheetText = execFileSync("pdftotext", ["-layout", `${OUT}/therapist-sheet.pdf`, "-"]).toString();
  ok("Therapist sheet has the consultation guide and the saved Top 5, marked draft", sheetText.includes("Consultation guide") && sheetText.includes("Book your next VYRA session in four weeks.") && sheetText.includes("DRAFT CONTENT"));

  // Phase 9: Skin Coach preview, answers from reviewed blocks only.
  await sp.getByRole("link", { name: "Skin Coach preview" }).click();
  await sp.waitForURL(/\/coach$/);
  ok("Skin Coach preview is marked draft", await seen(sp, "DRAFT answers"));
  await sp.getByRole("link", { name: "What should I focus on first?" }).click();
  ok("Coach answers with the saved Top 5", await seen(sp, "Your skin professional's first action for you is"));
  await sp.getByLabel("Your question").fill("Is this rash an infection?");
  await sp.getByRole("button", { name: "Ask" }).click();
  ok("Coach sends health questions to a doctor", await seen(sp, "Please speak to a doctor or pharmacist"));
  await sp.goto(`${BASE}/clinic/assessments/${afterId}`);

  // Phase 10: a quotation from the clinic price list, issued only once every item is confirmed.
  const tag = Date.now();
  const { data: priceRows, error: priceErr } = await admin
    .from("price_items")
    .insert([
      { item_key: `consult_${tag}`, kind: "consultation", name: "Skin consultation", unit_price: 120 },
      { item_key: `package_${tag}`, kind: "package", name: "VYRA course of 4 sessions", unit_price: 1600 },
    ])
    .select();
  ok("Test prices added", !priceErr && priceRows.length === 2, priceErr?.message);
  await sp.goto(`${BASE}/clinic/customers/${c.id}`);
  await sp.getByRole("button", { name: "New quotation" }).click();
  await sp.waitForURL(/\/clinic\/quotes\/[0-9a-f-]+$/);
  ok("Draft quotation numbered", await seen(sp, /AEVORO-Q-\d{6} · version 1 · Draft/));
  await sp.getByLabel("Add from the price list").selectOption({ label: "Skin consultation · MYR 120.00" });
  await sp.getByLabel("Suits this client").check();
  await sp.getByRole("button", { name: "Add item" }).click();
  await seen(sp, "Confirmed");
  await sp.getByLabel("Add from the price list").selectOption({ label: "VYRA course of 4 sessions · MYR 1600.00" });
  await sp.getByRole("button", { name: "Add item" }).click();
  await sp.getByRole("button", { name: "Confirm VYRA course of 4 sessions" }).waitFor({ timeout: 10000 });
  await sp.getByLabel("Discount (MYR)").fill("100");
  await sp.getByRole("button", { name: "Issue quotation" }).click();
  ok("Can't issue until every item is confirmed for this client", await seen(sp, "must confirm every item suits this client"));
  await sp.getByRole("button", { name: "Confirm VYRA course of 4 sessions" }).click();
  await sp.getByRole("button", { name: "Unconfirm VYRA course of 4 sessions" }).waitFor({ timeout: 10000 });
  await sp.getByRole("button", { name: "Issue quotation" }).click();
  ok("Issued with totals from the price list", (await seen(sp, /version 1 · Issued/)) && (await seen(sp, "MYR 1620.00")));
  ok("An issued quotation can't be edited", (await sp.getByRole("button", { name: "Add item" }).count()) === 0);
  await sp.screenshot({ path: `${SHARE}/clinic-quotation-desktop.png`, fullPage: true });

  // 5. A second visit is numbered 2; a mistaken one is marked, not deleted.
  await sp.goto(`${BASE}/clinic/customers/${c.id}`);
  await sp.getByLabel("Treatment").selectOption({ label: "VYRA" });
  await sp.getByRole("button", { name: "Save visit" }).click();
  await sp.waitForURL(/\/clinic\/sessions\/[0-9a-f-]+$/, { timeout: 15000 });
  ok("Second visit is VYRA, session 2", await seen(sp, "VYRA, session 2"));
  await sp.getByLabel("Why is this visit wrong?").fill("Recorded twice by mistake");
  await sp.getByRole("button", { name: "Mark as entered in error" }).click();
  ok("A wrong visit is marked as entered in error", await seen(sp, "marked as entered in error"));
  const { count: sessions } = await admin.from("treatment_sessions").select("id", { count: "exact", head: true }).eq("customer_id", c.id);
  ok("Nothing was deleted", sessions === 2);
  const { count: views } = await admin.from("audit_logs").select("id", { count: "exact", head: true }).eq("actor_id", pro.id).eq("action", "view");
  ok("Every record the professional opened is audited", views >= 4, `${views} views`);

  // 6. The customer sees the visit, its photos and the comparison.
  global.__page = cp;
  await cp.goto(BASE + "/portal/treatments");
  ok("Customer sees VYRA, session 1", await seen(cp, "VYRA, session 1"));
  ok("Customer sees the clinic's notes", await seen(cp, "First VYRA session. Client comfortable throughout."));
  ok("Customer sees the visit marked in error", await seen(cp, "marked this visit as entered in error"));
  await cp.getByRole("link", { name: "Compare before and after" }).click();
  await cp.waitForURL(/\/portal\/compare\?a=/);
  ok("Customer comparison opens with both photos", await seen(cp, "Comparable photos."));
  ok("Comparison labels the photos with the visit", await seen(cp, "VYRA, session 1 · after treatment"));

  // 7. The PDF of the after photo names the visit on its cover.
  await cp.goto(`${BASE}/portal/assessments/${afterId}`);
  ok("Results page names the clinic visit", await seen(cp, "Clinic photo at AEVORO Demo Clinic"));
  ok("Client sees the Top 5 the professional saved", (await seen(cp, "Your Top 5 actions")) && (await seen(cp, "Book your next VYRA session in four weeks.")));
  ok("Client does not see the draft routine", !(await cp.getByText("Suggested routine (draft)").count()));
  ok("Client sees the approved consultant wording", (await seen(cp, "Your skin at a glance")) && (await seen(cp, "Your three care priorities")));
  await cp.goto(`${BASE}/portal`);
  ok("Client sees the issued quotation with its items", (await seen(cp, "Your quotations")) && (await seen(cp, "VYRA course of 4 sessions × 1")) && (await seen(cp, "MYR 1620.00")));
  await cp.goto(`${BASE}/portal/assessments/${afterId}`);
  ok("Client does not see draft insights", !(await cp.getByText("Skin & lifestyle insights").count()));
  const insightsRes = await cp.request.get(`${BASE}/portal/assessments/${afterId}/insights`);
  ok("Client insights PDF stays closed while the wording is a draft", insightsRes.status() === 404, String(insightsRes.status()));
  const coachRes = await cp.request.get(`${BASE}/portal/assessments/${afterId}/coach`);
  // The page streams, so a closed page shows "not found" text rather than a 404 status.
  const coachBody = await coachRes.text();
  ok("Client Skin Coach stays closed while the answers are drafts", !coachBody.includes("Ask about your results") && !coachBody.includes("DRAFT answers"), String(coachRes.status()));
  const [download] = await Promise.all([cp.waitForEvent("download"), cp.getByRole("link", { name: "Download PDF" }).click()]);
  fs.copyFileSync(await download.path(), `${OUT}/clinic-report.pdf`);
  ok("PDF file is named with the client's name, date and report number", /^AEVORO report - Test Treatment Client - \d{4}-\d{2}-\d{2} - AEVORO-R-\d{4}-\d{6}\.pdf$/.test(download.suggestedFilename()), download.suggestedFilename());
  const pdfText = execFileSync("pdftotext", ["-layout", `${OUT}/clinic-report.pdf`, "-"]).toString();
  ok("PDF cover names the clinic visit", /Clinic visit\s+VYRA, session 1, after treatment/.test(pdfText) && pdfText.includes("AEVORO Demo Clinic"));

  // Phone sizes, faces blurred.
  const m = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, storageState: await cctx.storageState() });
  const mp = await m.newPage();
  watch(mp, "phone");
  await mp.goto(BASE + "/portal/treatments");
  await seen(mp, "VYRA, session 1");
  ok("Treatments fit a phone screen", await mp.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await mp.screenshot({ path: `${SHARE}/treatments-phone.png`, fullPage: true });
  await mp.getByRole("link", { name: "Compare before and after" }).click();
  await seen(mp, "Comparable photos.");
  ok("Comparison fits a phone screen", await mp.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  ok("Comparison table needs no sideways scrolling on a phone", await mp.locator("table").evaluate((t) => t.parentElement.scrollWidth <= t.parentElement.clientWidth + 1));
  await mp.addStyleTag({ content: BLUR });
  await mp.screenshot({ path: `${SHARE}/compare-phone.png`, fullPage: true });
  await m.close();

  // 8. Unlinking ends the clinic's access at once.
  await cp.goto(BASE + "/portal/profile#clinic");
  await cp.getByRole("button", { name: "Stop sharing with this clinic" }).click();
  ok("Customer can stop sharing", await seen(cp, "Your clinic can no longer see your record."));
  global.__page = sp;
  await sp.goto(`${BASE}/clinic/customers/${c.id}`);
  ok("Clinic loses access once the customer stops sharing", await seen(sp, "could not be found"));

  ok("No browser errors", errors.length === 0, errors.slice(0, 4).join(" | "));
  console.log(results.join("\n"));
  await browser.close();
  process.exit(results.some((r) => r.startsWith("FAIL")) ? 1 : 0);
})().catch(async (e) => {
  console.log(results.join("\n"));
  console.error("CRASH", e.message.split("\n")[0]);
  try {
    const p = global.__page;
    console.log("URL", p.url());
    await p.screenshot({ path: `${OUT}/crash.png`, fullPage: true });
    console.log("TEXT", (await p.locator("main").innerText()).slice(0, 600));
  } catch {}
  process.exit(2);
});
