/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script; Playwright is the copy preinstalled on the test machine */
// Browser test of the Claude engine: AI observations as levels, photo notes, the PDF report,
// a comparison, and the monthly limit. Needs:
//   node tests/e2e/mock-anthropic.cjs   (a stand-in for the Anthropic API, port 8799)
//   an app built and started with SKIN_ENGINE=claude ANTHROPIC_API_KEY=test-key-not-real
//   ANTHROPIC_BASE_URL=http://127.0.0.1:8799, local Supabase, and portrait.jpg in FACES_DIR.
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");
const { chromium } = require("playwright");
const NOTICE_VERSION = require("./notice-version.cjs");
const { createClient } = require("@supabase/supabase-js");

for (const line of fs.readFileSync(path.join(__dirname, "../../.env.local"), "utf8").split("\n")) {
  const m = line.match(/^([A-Z_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
}
const BASE = "http://localhost:3000";
const FACES = process.env.FACES_DIR || "/tmp/faces";
const OUT = process.env.E2E_OUT || "test-results/e2e";
const SHARE = process.env.E2E_SHARE || OUT;
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(SHARE, { recursive: true });
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(url)) throw new Error("Local Supabase only");
const admin = createClient(url, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });

const results = [];
const ok = (name, cond, extra = "") => results.push(`${cond ? "PASS" : "FAIL"} ${name}${extra ? " — " + extra : ""}`);
const seen = (p, text, timeout = 8000) => p.getByText(text).first().waitFor({ timeout }).then(() => true).catch(() => false);
const BLUR = 'img[alt*="photo"],img[alt*="Photo"]{filter:blur(40px)}';

async function customer() {
  const email = `ai.${Date.now()}@example.com`;
  const password = "Aevoro-Test-2026";
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  const client = createClient(url, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } });
  await client.auth.signInWithPassword({ email, password });
  const reg = await client.rpc("register_customer", {
    p_full_name: "Test AI Customer", p_age_years: 31, p_mobile: "+60 12-345 6789", p_country: "MY",
    p_main_concerns: ["pores"], p_notice_version: NOTICE_VERSION, p_consent_privacy: true,
    p_consent_image_processing: true, p_consent_report_storage: true, p_consent_overseas_transfer: true,
  });
  if (reg.error) throw reg.error;
  return { id: data.user.id, email, password };
}

async function scan(page) {
  await page.goto(BASE + "/portal/scan");
  await page.getByLabel("Your age today").fill("31");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Choose photo", exact: true }).and(page.locator(":enabled")).waitFor({ timeout: 30000 });
  await page.getByTestId("photo-input").setInputFiles(path.join(FACES, "portrait.jpg"));
  await page.getByRole("button", { name: "Use this photo" }).waitFor({ timeout: 15000 });
  await page.getByRole("button", { name: "Use this photo" }).click();
  await page.waitForURL(/\/portal\/assessments\?id=[0-9a-f-]+&new=1/, { timeout: 30000 });
  return page.url().match(/assessments\?id=([0-9a-f-]+)/)[1];
}

(async () => {
  const c = await customer();
  const browser = await chromium.launch();
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  global.__page = page;
  page.on("pageerror", (e) => errors.push(`${page.url()}: ${e.message}`));

  await page.goto(BASE + "/login");
  await page.getByLabel("Email").fill(c.email);
  await page.getByLabel("Password").fill(c.password);
  await page.getByRole("button", { name: /sign in/i }).click();
  await page.waitForURL(/\/portal$/);

  await page.goto(BASE + "/portal/scan");
  ok("Scan page has no DEMO DATA notice", !(await seen(page, "DEMO DATA.", 3000)));
  ok("Scan page names the AI provider", await seen(page, "an AI model run by Anthropic, outside Malaysia"));
  ok("Scan page shows the analyses left this month", await seen(page, "You have 5 of 5 skin analyses left this month."));

  const first = await scan(page);
  await seen(page, "AI observations");
  ok("Results are labelled AI observations", await seen(page, "AI observations"));
  ok("Results say they are observations, not measurements", await seen(page, "An AI model's observations, not measurements."));
  const cards = page.locator("ul.grid > li");
  // The page groups signs by level, then by face area, then explains each one, so a sign can appear more than once.
  const SIGNS = ["Blemishes", "Dark circles", "Evenness of tone", "Lines and wrinkles", "Shine", "Visible pores", "Radiance", "Redness", "Spots and pigmentation", "Texture"];
  const names = (await cards.allInnerTexts()).map((t) => t.split("\n")[0].replace("Your concern", ""));
  ok("Shows the 10 signs the AI observed", SIGNS.every((n) => names.includes(n)), SIGNS.filter((n) => !names.includes(n)).join(", "));
  const cardText = (await cards.allInnerTexts()).join("\n");
  ok("Each sign has a level in words", /More visible signs/.test(cardText) && /Some visible signs/.test(cardText) && /Few visible signs/.test(cardText));
  ok("No scores: no numbers on the cards", !/\b\d{1,3}\b/.test(cardText.replaceAll("SPF 30 to 50", "SPF")), (cardText.match(/.{0,40}\b\d{1,3}\b.{0,20}/g) ?? []).join(" / "));
  ok("Photo note from the AI is shown", await seen(page, "The light was uneven across the face"));
  const body = await page.locator("main").innerText();
  ok("No hidden measurements or diagnoses", !/hydration|moisture|collagen|elastin|firmness|skin age|rosacea|melasma|acne/i.test(body));
  ok("Facial map lists levels by area", /Visible pores: more visible signs/.test(body));
  ok("Footer names Claude Haiku 5.5", body.includes("Claude Haiku 5.5 by Anthropic (AI observations), version claude-haiku-5-5"));
  await page.addStyleTag({ content: BLUR });
  await page.screenshot({ path: `${SHARE}/ai-results-desktop.png`, fullPage: true });

  // The PDF: AI observations as levels, no DEMO DATA watermark.
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download PDF" }).click()]);
  const pdf = fs.readFileSync(await download.path());
  fs.writeFileSync(`${OUT}/ai-report.pdf`, pdf);
  const text = execFileSync("pdftotext", ["-layout", `${OUT}/ai-report.pdf`, "-"]).toString();
  ok("PDF says AI observations", /AI observations/.test(text));
  ok("PDF has levels, not scores", /More visible signs/.test(text) && !/Scores run from 0 to 100/.test(text));
  ok("PDF has no DEMO DATA watermark", !/DEMO DATA/.test(text));
  ok("PDF carries the photo note", /About this photo: The light was uneven/.test(text.replace(/\s+/g, " ")));

  // A second scan, then compare: levels side by side with a change in words.
  const second = await scan(page);
  await page.goto(`${BASE}/portal/compare?a=${first}&b=${second}`);
  await page.locator("table").first().waitFor({ timeout: 15000 });
  const table = await page.locator("table").first().innerText();
  ok("Comparison shows levels", /Visible pores\s+More\s+Some/.test(table), table.split("\n").slice(0, 6).join(" | "));
  ok("Comparison writes level changes in words", /Fewer signs/.test(table) && /More signs/.test(table) && /Same/.test(table));
  ok("Comparison explains levels", await seen(page, "Levels are an AI model's observations"));

  // Usage and cost recorded for both scans.
  const { data: usage } = await admin.from("ai_usage").select("outcome, input_tokens, output_tokens, cost_usd, assessment_id").eq("customer_id", c.id);
  ok("Usage recorded for each scan, linked to its assessment", usage.length === 2 && usage.every((u) => u.outcome === "ok" && u.assessment_id));
  ok("Cost per scan recorded", usage.every((u) => Math.abs(Number(u.cost_usd) - (3400 * 0.1 + 520 * 0.5) / 1e6) < 1e-6), usage.map((u) => u.cost_usd).join(", "));

  // The monthly limit: with 2 used and a limit of 2, the scan page says so.
  await admin.from("retention_settings").update({ value: 2 }).eq("key", "monthly_ai_scan_limit");
  await page.goto(BASE + "/portal/scan");
  ok("Scan page stops at the monthly limit", await seen(page, "You've used all 2 skin analyses for this month."));
  ok("No photo can be chosen at the limit", (await page.getByTestId("photo-input").count()) === 0);
  await admin.from("retention_settings").update({ value: 5 }).eq("key", "monthly_ai_scan_limit");

  // Phone screenshot of the results, photo blurred.
  const m = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, storageState: await ctx.storageState() });
  const p = await m.newPage();
  await p.goto(`${BASE}/portal/assessments?id=${first}`);
  await seen(p, "AI observations");
  ok("Results fit a phone screen", await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await p.addStyleTag({ content: BLUR });
  await p.screenshot({ path: `${SHARE}/ai-results-phone.png`, fullPage: true });
  await m.close();

  ok("No browser errors", errors.length === 0, errors.join(" | "));
  await browser.close();
  console.log(results.join("\n"));
  process.exit(results.some((r) => r.startsWith("FAIL")) ? 1 : 0);
})().catch(async (e) => {
  console.log(results.join("\n"));
  console.error("CRASH", e.message.split("\n")[0]);
  try {
    await global.__page.screenshot({ path: `${OUT}/crash.png`, fullPage: true });
    console.log("URL", global.__page.url());
  } catch (x) {
    console.log(x.message);
  }
  await admin.from("retention_settings").update({ value: 5 }).eq("key", "monthly_ai_scan_limit");
  process.exit(2);
});
