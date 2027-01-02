/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script; Playwright is the copy preinstalled on the test machine */
// Phase 2 browser test: guided capture, photo checks, DEMO DATA results.
// Needs the app running (npm run build && npm start), local Supabase, and test photos in
// FACES_DIR: portrait.jpg, dark.jpg, blurry.jpg, noface.jpg, camera.y4m, and hands.jpg / hands.y4m
// (MediaPipe's public hand sample photo, and a camera video made from it). Not committed.
// Run with ENGINE_DOWN=1 against a server started with AEVORO_DEMO_ENGINE=down to test an outage.
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");
const NOTICE_VERSION = require("./notice-version.cjs");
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
const ENGINE_DOWN = process.env.ENGINE_DOWN === "1";
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(SHARE, { recursive: true });
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(url)) throw new Error("Local Supabase only");
const admin = createClient(url, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });

const results = [];
const ok = (name, cond, extra = "") => results.push(`${cond ? "PASS" : "FAIL"} ${name}${extra ? " — " + extra : ""}`);
const seen = (p, text, timeout = 8000) => p.getByText(text).first().waitFor({ timeout }).then(() => true).catch(() => false);

async function customer() {
  const email = `scan.${Date.now()}@example.com`;
  const password = "Aevoro-Test-2026";
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  const client = createClient(url, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } });
  await client.auth.signInWithPassword({ email, password });
  const reg = await client.rpc("register_customer", {
    p_full_name: "Test Scan Customer", p_age_years: 34, p_mobile: "+60 12-345 6789", p_country: "MY",
    p_main_concerns: ["pores"], p_notice_version: NOTICE_VERSION, p_consent_privacy: true,
    p_consent_image_processing: true, p_consent_report_storage: true, p_consent_overseas_transfer: true,
  });
  if (reg.error) throw reg.error;
  return { id: data.user.id, email, password };
}

const count = async (id) =>
  (await admin.from("skin_assessments").select("id", { count: "exact", head: true }).eq("customer_id", id)).count;

async function upload(page, file) {
  await page.getByTestId("photo-input").setInputFiles(path.join(FACES, file));
}

(async () => {
  const c = await customer();
  const browser = await chromium.launch({
    args: [
      "--use-fake-device-for-media-stream",
      "--use-fake-ui-for-media-stream",
      `--use-file-for-fake-video-capture=${path.join(FACES, "camera.y4m")}`,
    ],
  });
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, permissions: ["camera"] });
  const page = await ctx.newPage();
  global.__page = page;
  page.on("pageerror", (e) => errors.push(`${page.url()}: ${e.message}`));
  page.on("console", (m) => m.type() === "error" && !/Failed to load resource|TensorFlow Lite XNNPACK/.test(m.text()) && errors.push(`${page.url()}: ${m.text()}`));

  await page.goto(BASE + "/login");
  await page.getByLabel("Email").fill(c.email);
  await page.getByLabel("Password").fill(c.password);
  await page.getByRole("button", { name: /sign in/i }).click();
  await page.waitForURL(/\/portal$/);
  await page.getByRole("link", { name: "Start a new skin analysis" }).click();
  await page.waitForURL("**/portal/scan");
  ok("Dashboard opens the scan", true);
  ok("Scan page says DEMO DATA", await seen(page, "DEMO DATA."));
  ok("Step 1 asks to confirm the age", await seen(page, "Step 1 of 3") && (await page.getByLabel("Your age today").inputValue()) === "34");
  await page.screenshot({ path: `${OUT}/scan-age-desktop.png`, fullPage: true });
  // The age is confirmed for this scan before any photo: 17 is refused, 35 goes on to the photo step.
  await page.getByLabel("Your age today").fill("17");
  await page.getByRole("button", { name: "Continue" }).click();
  ok("Age under 18 refused", (await seen(page, "18 or over")) && (await seen(page, "Step 1 of 3")));
  await page.getByLabel("Your age today").fill("35");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Choose photo", exact: true }).and(page.locator(":enabled")).waitFor({ timeout: 30000 });
  ok("Photo checks load on step 2", await seen(page, "Step 2 of 3"));
  ok("Photo step shows the tips", await seen(page, "For the best result"));
  await page.screenshot({ path: `${OUT}/scan-intro-desktop.png`, fullPage: true });

  if (ENGINE_DOWN) {
    await upload(page, "portrait.jpg");
    await page.getByRole("button", { name: "Use this photo" }).click();
    ok("Engine outage shows a calm retry", await seen(page, "isn't responding right now. Nothing was saved", 20000));
    ok("Retry button offered", await page.getByRole("button", { name: "Try again" }).isVisible());
    ok("Nothing saved during the outage", (await count(c.id)) === 0);
  } else {
    // Poor photos are refused with a clear reason, before anything is sent.
    await upload(page, "noface.jpg");
    const noFace = await seen(page, "We can't see a face", 30000);
    if (!noFace) console.log("NOFACE TEXT:", await page.locator('[role=alert],[role=status]').allInnerTexts());
    ok("No face refused", noFace);
    await upload(page, "dark.jpg");
    ok("Dark photo refused", await seen(page, "It's too dark"));
    await upload(page, "blurry.jpg");
    ok("Blurry photo refused", await seen(page, "The photo is blurry"));
    await upload(page, "hands.jpg");
    ok("Photo with hands over the face refused", await seen(page, "Your face is partly covered"));
    ok("Refused photos saved nothing", (await count(c.id)) === 0);

    // A file over the size limit is refused before anything is read.
    await page.getByTestId("photo-input").setInputFiles({ name: "huge.jpg", mimeType: "image/jpeg", buffer: Buffer.alloc(21 * 1024 * 1024) });
    ok("Photo over 20 MB refused", await seen(page, "That photo is too large"));
    ok("Refused photo offers a way out", (await page.getByRole("button", { name: "Choose another" }).isVisible()) && (await page.getByRole("button", { name: "Use camera" }).isVisible()));
    await page.screenshot({ path: `${OUT}/scan-error-desktop.png`, fullPage: true });

    // Good photo, with the age confirmed as 35 at this scan.
    await upload(page, "portrait.jpg");
    await page.getByRole("button", { name: "Use this photo" }).waitFor({ timeout: 15000 });
    ok("Good photo passes the checks", (await seen(page, "Check your photo")) && (await seen(page, "Whole face in view")) && (await seen(page, "Step 3 of 3")));
    await page.addStyleTag({ content: 'img[alt="The photo you chose"]{filter:blur(18px)}' });
    await page.evaluate(() => scrollTo(0, 0));
    await page.screenshot({ path: `${SHARE}/scan-check-desktop.png`, fullPage: true });
    await page.getByRole("button", { name: "Use this photo" }).click();
    await page.waitForURL(/\/portal\/assessments\?id=[0-9a-f-]+&new=1/, { timeout: 30000 });
    await seen(page, "What the photo shows");
    ok("Results say DEMO DATA", await seen(page, "These numbers come from the test engine"));
    ok("Saved as assessment 1", await seen(page, "Skin analysis 1"));
    ok("Age at analysis is the confirmed 35", (await page.locator("dt:has-text('Age at analysis') + dd").innerText()) === "35");
    const cards = await page.locator("div:has(> div > h2:text-is('What the photo shows')) > ul.grid > li").count();
    ok("Shows only the engine's 10 measurements", cards === 10, String(cards));
    const body = await page.locator("main").innerText();
    ok("No hidden measurements shown", !/hydration|moisture|collagen|elastin|firmness|skin age/i.test(body));
    ok("No overall score invented", !/Overall/.test(body));
    ok("Facial map lists 6 zones", (await page.locator('div:has(> svg) + ol.space-y-3 > li, div:has(svg) ~ ol[class="space-y-3"] > li').count()) === 6);
    const assessmentId = page.url().match(/assessments\?id=([0-9a-f-]+)/)[1];
    const { data: areaRows } = await admin.from("face_areas").select("area, geometry").eq("assessment_id", assessmentId);
    ok("DERM IQ: all 12 face regions saved with the scan", (areaRows || []).length === 12 && areaRows.every((r) => r.geometry === "landmarks-v1"), String((areaRows || []).length));
    const { data: findingRows } = await admin.from("area_findings").select("area, grade, is_demo, engine").eq("assessment_id", assessmentId);
    ok(
      "DERM IQ: region findings saved for all 12 regions, marked DEMO DATA",
      new Set((findingRows || []).map((r) => r.area)).size === 12 && findingRows.every((r) => r.is_demo && r.engine === "demo"),
      String((findingRows || []).length),
    );
    const imgOk = await page.locator('img[alt="Your scan photo"]').evaluate((i) => i.complete && i.naturalWidth > 0).catch(() => false);
    ok("Photo loads through a private link", imgOk);
    await page.screenshot({ path: `${OUT}/results-desktop.png`, fullPage: true });

    // The PDF report: one per assessment, made on the day, unchanged by later profile edits.
    let pdfName = "";
    const pdfPath = async () => {
      const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download PDF" }).click()]);
      pdfName = download.suggestedFilename();
      return download.path();
    };
    const pdf1 = fs.readFileSync(await pdfPath());
    ok("PDF downloads", pdf1.subarray(0, 5).toString() === "%PDF-");
    ok("PDF file is named with the client's name, date and report number", /^AEVORO report - Test Scan Customer - \d{4}-\d{2}-\d{2} - AEVORO-R-\d{4}-\d{6}\.pdf$/.test(pdfName), pdfName);
    ok("PDF cover has the AEVORO wordmark, not the old name", !/AEVORA/.test(require("child_process").execFileSync("pdftotext", ["-", "-"], { input: pdf1 }).toString()));
    fs.writeFileSync(`${OUT}/report.pdf`, pdf1);
    const text = require("child_process").execFileSync("pdftotext", ["-layout", `${OUT}/report.pdf`, "-"]).toString();
    const pages = Number(/Pages:\s+(\d+)/.exec(require("child_process").execFileSync("pdfinfo", [`${OUT}/report.pdf`]).toString())[1]);
    ok("PDF has the cover and sections A to F", /Personalised Skin Analysis Report/.test(text) && ["SECTION A", "SECTION B", "SECTION C", "SECTION D", "SECTION E", "SECTION F"].every((x) => text.includes(x)));
    ok("PDF shows name, Customer ID, age and report number", text.includes("Test Scan Customer") && /AEVORO-\d{6}/.test(text) && /Age at assessment\s+35/.test(text) && /AEVORO-R-\d{4}-\d{6}/.test(text));
    // Read each page on its own: the rotated watermark comes out as its own line in raw mode.
    const pageText = (n) => require("child_process").execFileSync("pdftotext", ["-raw", "-f", String(n), "-l", String(n), `${OUT}/report.pdf`, "-"]).toString();
    const perPage = Array.from({ length: pages }, (_, i) => pageText(i + 1));
    ok("Every PDF page is watermarked DEMO DATA", pages > 0 && perPage.every((t) => t.split("\n").some((l) => l.trim() === "DEMO DATA")), `${pages} pages`);
    ok("Every PDF page has the footer and page number", perPage.every((t, i) => t.includes("not a medical diagnosis") && t.includes(`· ${i + 1}/${pages}`)));
    ok("PDF has no hidden measurements", !/hydration|moisture|collagen|elastin|firmness|skin age/i.test(text));
    await page.goto(BASE + "/portal/profile");
    await page.getByLabel("Full name").fill("Changed Name Later");
    await page.getByLabel("Age", { exact: true }).fill("40");
    await page.getByRole("button", { name: "Save changes" }).click();
    await seen(page, "Profile saved.");
    await page.goto(`${BASE}/portal/reports`);
    await seen(page, "Skin analysis 1");
    ok("Report history shows the name from the day of the scan", await seen(page, "Test Scan Customer · Skin analysis 1"));
    // Search by name, report number and date.
    const reportNo = (await page.locator(".data").filter({ hasText: /AEVORO-R-/ }).first().innerText()).split(" ")[0];
    const { data: first } = await admin.from("skin_assessments").select("assessed_at").eq("customer_id", c.id).single();
    const today = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Asia/Kuala_Lumpur" }).format(new Date(first.assessed_at));
    for (const [q, want] of [["test scan", 1], [reportNo, 1], [today, 1], ["nobody here", 0]]) {
      await page.getByLabel("Search your reports").fill(q);
      await page.getByRole("button", { name: "Search" }).click();
      await page.waitForURL((u) => u.searchParams.get("q") === q);
      await page.getByRole("button", { name: /Download PDF for/ }).or(page.getByText("No report matches")).first().waitFor({ timeout: 15000 });
      const n = await page.getByRole("button", { name: /Download PDF for/ }).count();
      ok(`Report search "${q}" finds ${want}`, n === want, String(n));
    }
    await page.getByRole("link", { name: "Clear search" }).click();
    await page.getByRole("link", { name: "Test Scan Customer", exact: true }).click();
    await seen(page, "What the photo shows");
    const pdf2 = fs.readFileSync(await pdfPath());
    ok("Old PDF unchanged byte for byte after profile edit", pdf2.equals(pdf1));
    ok("Old report still shows the old name and age", (await page.locator("dt:has-text('Age at analysis') + dd").innerText()) === "35" && (await seen(page, "Test Scan Customer")));

    // VYRA smart questionnaire: optional, chosen from the findings, health only with consent.
    await page.getByRole("link", { name: "Answer the questions" }).click();
    await page.waitForURL(/\/questions\?id=/);
    await seen(page, "A few questions about you");
    const asked = await page.locator("fieldset").count();
    ok("Questionnaire asks a short, chosen set (3 to 12)", asked >= 3 && asked <= 12, String(asked));
    ok("Questionnaire starts with what matters to the client", (await page.locator("fieldset legend").first().innerText()).includes("matter most to you"));
    ok("Every question stays locked before the client agrees", (await page.locator("fieldset:not([disabled])").count()) === 0);
    await page.getByText("I choose to provide answers to AEVORO's optional lifestyle questionnaire").click();
    ok("Health questions stay locked without their own consent", (await page.locator("fieldset[disabled]").count()) > 0);
    const concernsQ = page.locator("fieldset").first();
    await concernsQ.locator("label").nth(0).click();
    await concernsQ.locator("label").nth(1).click();
    const secondQ = page.locator("fieldset:not([disabled])").nth(1);
    await secondQ.locator("label").first().click();
    await page.getByText("I explicitly agree that AEVORO may collect and process the health information").click();
    const healthQ = page.locator("fieldset").last();
    ok("Consent unlocks the health questions", !(await healthQ.isDisabled()));
    await healthQ.locator("label").last().click();
    await page.evaluate(() => scrollTo(0, 0));
    await page.screenshot({ path: `${SHARE}/questionnaire-desktop.png`, fullPage: true });
    await page.getByRole("button", { name: "Save my answers" }).click();
    await page.waitForURL(/&answered=1/, { timeout: 15000 });
    ok("Answers saved, back on the results", await seen(page, "Your answers are saved"));
    const { data: consults } = await admin.from("consultations").select("id, form_version").eq("assessment_id", assessmentId);
    const { data: answerRows } = await admin.from("consultation_answers").select("question_key, answer, is_health").eq("customer_id", c.id);
    ok("One consultation saved with the form version", consults.length === 1 && consults[0].form_version === "vyra-q-1", JSON.stringify(consults));
    ok(
      "Three answers saved, one marked as health",
      answerRows.length === 3 && answerRows.filter((r) => r.is_health).length === 1 && answerRows.find((r) => r.question_key === "main_concerns")?.answer.value.length === 2,
      JSON.stringify(answerRows),
    );
    const { data: hc } = await admin.from("current_consents").select("granted").eq("customer_id", c.id).eq("consent_type", "health_information").single();
    ok("Health consent recorded", hc.granted === true);
    await page.getByRole("link", { name: "Change my answers" }).click();
    await page.waitForURL(/\/questions\?id=/);
    await page.locator("fieldset input:checked").first().waitFor();
    ok("Saved answers shown when coming back", (await page.locator("fieldset input:checked").count()) === 4);
    await page.getByRole("link", { name: "Skip for now" }).click();
    await page.waitForURL(/\/assessments\?id=[0-9a-f-]+$/);

    const { data: a } = await admin.from("skin_assessments").select("*").eq("customer_id", c.id).single();
    const { data: profiles } = await admin.from("customer_profiles").select("version, age_years").eq("customer_id", c.id).order("version");
    ok("Database stored age 35 with the assessment", a.age_at_assessment === 35 && a.status === "completed" && a.is_demo === true);
    // Versions: 1 from sign-up, 2 from the age confirmed at the scan, 3 from the later profile edit.
    ok("Age changes saved as new profile versions", profiles.length === 3 && profiles[1].age_years === 35 && profiles[2].age_years === 40, JSON.stringify(profiles));
    const { data: img } = await admin.from("assessment_images").select("storage_path").eq("assessment_id", a.id).single();
    const file = await admin.storage.from("assessment-images").download(img.storage_path);
    const meta = await sharp(Buffer.from(await file.data.arrayBuffer())).metadata();
    ok("Stored photo has no EXIF or location", !meta.exif);

    // Camera capture.
    await page.goto(BASE + "/portal/scan");
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByRole("button", { name: "Use camera" }).and(page.locator(":enabled")).click({ timeout: 30000 });
    ok("Camera opens with live guidance", await seen(page, "Looks good. Take the photo.", 30000));
    ok("Camera has Gallery and a shutter", (await page.getByRole("button", { name: "Gallery" }).isVisible()) && (await page.getByRole("button", { name: "Take photo" }).isEnabled()));
    await page.screenshot({ path: `${OUT}/camera-desktop.png` });
    await page.getByRole("button", { name: "Take photo" }).click();
    await page.getByRole("button", { name: "Use this photo" }).waitFor({ timeout: 10000 });
    ok("Camera photo shows the checks", (await seen(page, "Face centred")) && (await seen(page, "In focus")));
    await page.getByRole("button", { name: "Use this photo" }).click();
    await page.waitForURL(/\/portal\/assessments\?id=/, { timeout: 30000 });
    ok("Camera photo saved as assessment 2", await seen(page, "Skin analysis 2"));
    ok("Two assessments, none replaced", (await count(c.id)) === 2);

    await page.goto(BASE + "/portal");
    await page.goto(BASE + "/portal/reports");
    await seen(page, "Skin analysis 2");
    ok("Report history lists both reports with PDFs", (await page.getByRole("button", { name: /Download PDF for .+ skin analysis/ }).count()) === 2);
    await page.goto(BASE + "/portal");
    ok("Dashboard counts 2 reports", await seen(page, "Report history") && (await page.locator("text=Skin reports").locator("..").innerText()).includes("2"));
    ok("Dashboard shows progress across the two scans, with the cause disclaimer", (await seen(page, "Your progress")) && (await seen(page, "can't tell what caused them")));
    ok("Progress never claims improvement", !/improv|worse|better/i.test(await page.locator("main").innerText()));
    ok("History links to both analyses", (await page.locator('a[href^="/portal/assessments?id="]').count()) >= 2);

    // Phone sizes, with the test photo blurred in shared screenshots.
    const m = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, permissions: ["camera"], storageState: await ctx.storageState() });
    let p = await m.newPage();
    p.on("pageerror", (e) => errors.push(`mobile ${p.url()}: ${e.message}`));
    await p.goto(`${BASE}/portal/assessments?id=${a.id}`);
    await seen(p, "What the photo shows");
    ok("Results fit a phone screen", await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await p.addStyleTag({ content: 'img[alt="Your scan photo"]{filter:blur(18px)}' });
    await p.screenshot({ path: `${SHARE}/results-phone.png`, fullPage: true });
    // Report history with names, and a search, as a client sees it on a phone.
    await p.goto(`${BASE}/portal/reports`);
    await seen(p, "Skin analysis 2");
    await p.screenshot({ path: `${SHARE}/reports-phone.png`, fullPage: true });
    await p.goto(`${BASE}/portal/reports?q=${encodeURIComponent(reportNo)}`);
    await p.getByRole("button", { name: /Download PDF for/ }).first().waitFor({ timeout: 15000 });
    await p.screenshot({ path: `${SHARE}/reports-search-phone.png`, fullPage: true });
    // The scan gets a fresh phone page: after full-page screenshots of long pages, Chromium's phone
    // emulation reports a mouse instead of touch, which would show the desktop wording.
    await p.close();
    p = await m.newPage();
    p.on("pageerror", (e) => errors.push(`mobile ${p.url()}: ${e.message}`));
    await p.goto(`${BASE}/portal/scan`);
    await seen(p, "Confirm your age");
    await p.screenshot({ path: `${SHARE}/scan-age-phone.png`, fullPage: true });
    await p.getByRole("button", { name: "Continue" }).click();
    await p.getByRole("button", { name: "Choose photo", exact: true }).and(p.locator(":enabled")).waitFor({ timeout: 30000 });
    ok("Scan page fits a phone screen", await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    // Touch screens are asked to take or choose a photo; mouse users can also drag one in. Headless Chromium
    // sometimes reports a mouse even for an emulated phone, so check the wording against what the page reports.
    const touch = await p.evaluate(() => matchMedia("(pointer: coarse)").matches);
    const [shown, hidden] = touch ? ["Take a photo, or choose one", "Drag a photo here"] : ["Drag a photo here", "Take a photo, or choose one"];
    ok("Photo step wording suits the device", (await p.getByText(shown).isVisible()) && !(await p.getByText(hidden).isVisible()), touch ? "touch" : "mouse");
    await p.screenshot({ path: `${SHARE}/scan-phone.png`, fullPage: true });
    await p.getByRole("button", { name: "Use camera" }).and(p.locator(":enabled")).click({ timeout: 30000 });
    await seen(p, "Looks good. Take the photo.", 30000);
    ok("Camera fills a phone screen", await p.evaluate(() => {
      const d = document.querySelector('[role="dialog"]').getBoundingClientRect();
      return d.width === innerWidth && d.height === innerHeight && document.documentElement.scrollWidth <= innerWidth + 1;
    }));
    await p.addStyleTag({ content: "video{filter:blur(14px)}" });
    await p.screenshot({ path: `${SHARE}/camera-phone.png` });
    await p.getByRole("button", { name: "Photo tips" }).click();
    await p.screenshot({ path: `${SHARE}/camera-tips-phone.png` });
    await p.getByRole("button", { name: "Got it" }).click();
    await p.getByRole("button", { name: "Take photo" }).click();
    await p.getByRole("button", { name: "Use this photo" }).waitFor({ timeout: 10000 });
    await p.addStyleTag({ content: 'img[alt="The photo you just took"]{filter:blur(18px)}' });
    await p.evaluate(() => scrollTo(0, 0));
    await p.screenshot({ path: `${SHARE}/scan-check-phone.png`, fullPage: true });
    await m.close();

    // Live camera with hands in front of the face: guidance says so, and no photo can be taken.
    const handsBrowser = await chromium.launch({
      args: [
        "--use-fake-device-for-media-stream",
        "--use-fake-ui-for-media-stream",
        `--use-file-for-fake-video-capture=${path.join(FACES, "hands.y4m")}`,
      ],
    });
    const hctx = await handsBrowser.newContext({ permissions: ["camera"], storageState: await ctx.storageState() });
    const hp = await hctx.newPage();
    hp.on("pageerror", (e) => errors.push(`hands ${hp.url()}: ${e.message}`));
    await hp.goto(BASE + "/portal/scan");
    await hp.getByRole("button", { name: "Continue" }).click();
    await hp.getByRole("button", { name: "Use camera" }).and(hp.locator(":enabled")).click({ timeout: 30000 });
    ok("Live camera spots hands over the face", await seen(hp, "Your face is partly covered", 30000));
    await hp.waitForTimeout(1500);
    ok("No photo can be taken while hands cover the face", await hp.getByRole("button", { name: "Take photo" }).isDisabled());
    await handsBrowser.close();
  }

  ok("No browser errors", errors.length === 0, errors.slice(0, 4).join(" | "));
  console.log(results.join("\n"));
  await browser.close();
  process.exit(results.some((r) => r.startsWith("FAIL")) ? 1 : 0);
})().catch(async (e) => {
  console.log(results.join("\n"));
  console.error("CRASH", e.message.split("\n").slice(0, 12).join("\n"));
  try {
    const p = global.__page;
    console.log("URL", p.url());
    await p.screenshot({ path: `${OUT}/crash.png`, fullPage: true });
    console.log("TEXT", (await p.locator("main").innerText()).slice(0, 600));
  } catch {}
  process.exit(2);
});
