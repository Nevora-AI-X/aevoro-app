/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script; Playwright is the copy preinstalled on the test machine */
const { chromium } = require("playwright");
const crypto = require("crypto");
const BASE = "http://localhost:3000";
const MAIL = "http://127.0.0.1:54324";
// Runs against the local app (npm run build && npm start) and local Supabase with Mailpit.
const fs = require("fs");
const OUT = process.env.E2E_OUT || "test-results/e2e";
const SHARE = process.env.E2E_SHARE || OUT;
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(SHARE, { recursive: true });
const results = [];
const ok = (name, cond, extra = "") => { results.push(`${cond ? "PASS" : "FAIL"} ${name}${extra ? " — " + extra : ""}`); };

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

async function confirmLink(email) {
  for (let i = 0; i < 20; i++) {
    const list = await (await fetch(`${MAIL}/api/v1/search?query=${encodeURIComponent("to:" + email)}`)).json();
    if (list.messages?.length) {
      const msg = await (await fetch(`${MAIL}/api/v1/message/${list.messages[0].ID}`)).json();
      const m = (msg.HTML || msg.Text).match(/href="([^"]+)"/) || msg.Text.match(/(http\S+verify\S+)/);
      return m[1].replace(/&amp;/g, "&");
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("no email");
}

// Wrong passwords and codes: the sign-in service answers the browser with a refusal, which it logs.
const refused = (m) => /status of (400|403|422)/.test(m.text()) && m.location().url.includes("/auth/v1/");
const seen = (p, text, opts = {}) => p.getByText(text, opts).first().waitFor({ timeout: 6000 }).then(() => true).catch(() => false);

async function noOverflow(page) {
  return page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
}

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  global.__page = page;
  page.on("console", (m) => m.type() === "error" && !refused(m) && errors.push(`${page.url()}: ${m.text()}`));
  page.on("pageerror", (e) => errors.push(`${page.url()}: ${e.message}`));

  // Website still served at "/"
  await page.goto(BASE + "/");
  ok("Website home page loads at /", (await page.title()).includes("AEVORO"), await page.title());

  // Signed-out portal goes to login
  await page.goto(BASE + "/portal");
  await page.waitForURL(/\/login/, { timeout: 10000 }).catch(() => {});
  ok("Signed-out visitor sent to login", page.url().includes("/login?next=%2Fportal"), page.url());

  // Sign-up validation and sign-up
  const email = `e2e.${Date.now()}@example.com`;
  const password = "Aevoro-Test-2026";
  await page.goto(BASE + "/signup");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("short");
  await page.getByRole("button", { name: /create|sign up|continue/i }).click();
  await page.waitForTimeout(800);
  ok("Weak password refused", await seen(page, "Use at least 10 characters"));
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: /create|sign up|continue/i }).click();
  await page.waitForURL("**/check-email");
  ok("Sign-up asks to confirm email", true);

  // Confirm email
  const link = await confirmLink(email);
  await page.goto(link);
  await page.waitForURL("**/register");
  ok("Email link opens registration", true);

  // Registration validation
  await page.getByRole("button", { name: "Create my skin record" }).click();
  await page.waitForTimeout(800);
  ok("Empty form shows errors", await seen(page, "Please check the highlighted fields."));
  ok("Age is required", await seen(page, "Enter your age in years"));
  ok("Privacy consent is required", await seen(page, "Please tick this once you have read the privacy notice"));

  await page.getByLabel("Full name").fill("Aisyah Rahman");
  await page.getByLabel("Age", { exact: true }).fill("17");
  await page.getByLabel("Mobile number").fill("+60 12-345 6789");
  await page.getByLabel("Country").selectOption("MY");
  await page.getByText("Visible pores", { exact: true }).click();
  await page.locator('input[name="consentPrivacy"]').check();
  await page.locator('input[name="consentImages"]').check();
  await page.locator('input[name="consentReports"]').check();
  await page.locator('input[name="consentTransfer"]').check();
  await page.getByRole("button", { name: "Create my skin record" }).click();
  await page.waitForTimeout(800);
  ok("Under-18 refused", await seen(page, "aged 18 and over"));
  ok("Ticked consents kept after an error", await page.locator('input[name="consentPrivacy"]').isChecked());
  await page.getByLabel("Age", { exact: true }).fill("34");
  await page.screenshot({ path: `${OUT}/register-desktop.png`, fullPage: true });
  await page.getByRole("button", { name: "Create my skin record" }).click();
  await page.waitForURL("**/portal?welcome=1");
  const welcome = await page.getByRole("status").first().innerText();
  const code = (welcome.match(/AEVORO-\d{6}/) || [])[0];
  ok("Customer ID created", Boolean(code), code);
  ok("Dashboard shows name and age", (await page.getByRole("heading", { level: 1 }).innerText()).includes("Aisyah") && (await seen(page, "34", { exact: true })));
  ok("Dashboard shows no reports yet", await seen(page, "No reports yet."));
  await seen(page, "Report history");
  ok("No horizontal scroll (desktop dashboard)", await noOverflow(page));
  await page.screenshot({ path: `${OUT}/dashboard-desktop.png`, fullPage: true });

  // Registered user can't register twice
  await page.goto(BASE + "/register");
  await page.waitForURL(/\/portal$/, { timeout: 5000 }).catch(() => {});
  ok("Registered user sent from /register to portal", page.url().endsWith("/portal"), page.url());

  // Profile edit creates a version
  await page.goto(BASE + "/portal/profile");
  await page.getByLabel("Full name").fill("Aisyah binti Rahman");
  await page.getByLabel("Age", { exact: true }).fill("35");
  await page.getByRole("button", { name: "Save changes" }).click();
  await page.getByText("Profile saved.").waitFor();
  ok("Profile saved", true);
  ok("History shows version 2 as current", await seen(page, "Version 2") && (await page.getByText("(current)").count()) === 1);
  ok("History keeps version 1 details", await seen(page, "Aisyah Rahman, age 34"));
  ok("Form shows new values", (await page.getByLabel("Full name").inputValue()) === "Aisyah binti Rahman");
  await page.screenshot({ path: `${OUT}/profile-desktop.png`, fullPage: true });

  // Consents
  await page.goto(BASE + "/portal/privacy");
  await page.locator('input[name="image_processing"]').uncheck();
  await page.locator('input[name="marketing"]').check();
  await page.getByRole("button", { name: "Save choices" }).click();
  await page.getByText("Your choices are saved.").waitFor();
  await page.reload();
  ok("Photo consent off after reload", !(await page.locator('input[name="image_processing"]').isChecked()));
  ok("Marketing on after reload", await page.locator('input[name="marketing"]').isChecked());
  await page.goto(BASE + "/portal");
  ok("Dashboard explains photo consent is off", await seen(page, "Photo processing consent is switched off"));
  await page.goto(BASE + "/portal/privacy");
  await page.locator('input[name="image_processing"]').check();
  await page.getByRole("button", { name: "Save choices" }).click();
  await page.getByText("Your choices are saved.").waitFor();

  // Two-step sign-in
  await page.goto(BASE + "/portal/security");
  await page.getByRole("button", { name: "Set up two-step sign-in" }).click();
  const secret = (await page.locator(".data").first().innerText()).trim();
  ok("QR code shown", await page.getByAltText("QR code for your authenticator app").isVisible());
  await page.getByLabel("6-digit code").fill("000000");
  await page.getByRole("button", { name: "Turn on" }).click();
  await page.waitForTimeout(800);
  ok("Wrong code refused", await seen(page, "That code didn't work"));
  await page.getByLabel("6-digit code").fill(totp(secret));
  await page.getByRole("button", { name: "Turn on" }).click();
  ok("Two-step sign-in turned on", await seen(page, /^On$/));
  await page.screenshot({ path: `${OUT}/security-desktop.png`, fullPage: true });

  // Sign out, sign in needs the code
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.waitForURL("**/login");
  await page.goto(BASE + "/portal/profile");
  await page.waitForURL(/\/login\?/, { timeout: 10000 }).catch(() => {});
  ok("Signed out", page.url().includes("/login"));
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("Wrong-Password-1");
  await page.getByRole("button", { name: /sign in/i }).click();
  await page.waitForTimeout(800);
  ok("Wrong password refused", page.url().includes("/login") && !page.url().includes("verify"));
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: /sign in/i }).click();
  await page.waitForURL("**/login/verify**");
  ok("Sign-in asks for the code", true);
  await page.goto(BASE + "/portal");
  await page.waitForURL(/\/login\/verify/, { timeout: 10000 }).catch(() => {});
  ok("Portal locked until code entered", page.url().includes("/login/verify"), page.url());
  await new Promise((r) => setTimeout(r, Math.max(0, 31000 - (Date.now() / 1000 % 30) * 1000))); // fresh code window
  await page.getByLabel("Authentication code").fill(totp(secret));
  await page.getByRole("button", { name: "Continue" }).click();
  await page.waitForURL(/\/portal/);
  ok("Code completes sign-in", true, page.url());

  // Password change
  await page.goto(BASE + "/portal/security");
  await page.getByLabel("New password", { exact: true }).fill("Aevoro-New-2026x");
  await page.getByLabel("Confirm new password").fill("Aevoro-New-2026y");
  await page.getByRole("button", { name: "Change password" }).click();
  await page.waitForTimeout(800);
  ok("Mismatched passwords refused", await seen(page, "The two passwords don't match"));
  await page.getByLabel("New password", { exact: true }).fill("Aevoro-New-2026x");
  await page.getByLabel("Confirm new password").fill("Aevoro-New-2026x");
  await page.getByRole("button", { name: "Change password" }).click();
  await page.waitForTimeout(1200);
  const pwMsg = await page.getByRole("status").or(page.getByRole("alert")).first().innerText().catch(() => "");
  ok("Password changed", pwMsg.includes("changed"), pwMsg);

  // Mobile views with the same session
  const state = await ctx.storageState();
  const mctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, storageState: state });
  const m = await mctx.newPage();
  m.on("pageerror", (e) => errors.push(`mobile ${m.url()}: ${e.message}`));
  for (const [path, name] of [["/portal", "dashboard"], ["/portal/profile", "profile"], ["/portal/privacy", "privacy-choices"], ["/portal/security", "security"], ["/privacy", "privacy"], ["/signup", "signup"]]) {
    await m.goto(BASE + path);
    await m.waitForLoadState("networkidle");
    await m.waitForFunction(() => !document.body.innerText.includes("Loading"), null, { timeout: 6000 }).catch(() => {});
    ok(`No horizontal scroll on phone: ${path}`, await noOverflow(m));
    await m.screenshot({ path: `${OUT}/${name}-mobile.png`, fullPage: true });
  }
  await m.goto(BASE + "/portal");
  await seen(m, "Report history");
  await m.screenshot({ path: `${SHARE}/dashboard-phone.png` });
  await mctx.close();

  // Shareable desktop shots
  const sctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, storageState: await ctx.storageState() });
  const s = await sctx.newPage();
  await s.goto(BASE + "/portal");
  await seen(s, "Report history");
  await s.screenshot({ path: `${SHARE}/dashboard-desktop.png` });
  await s.goto(BASE + "/portal/profile");
  await seen(s, "Profile history");
  await s.screenshot({ path: `${SHARE}/profile-desktop.png`, fullPage: true });
  await sctx.close();

  // Deletion request (last, as it changes the account)
  await page.goto(BASE + "/portal/profile");
  await page.getByRole("button", { name: "Request account deletion" }).click();
  await page.waitForTimeout(800);
  ok("Deletion needs confirmation tick", await seen(page, "Tick the box to confirm"));
  await page.locator('input[name="confirm"]').check();
  await page.getByRole("button", { name: "Request account deletion" }).click();
  await page.getByText("Your request is in progress.").waitFor();
  await page.reload();
  ok("Deletion request shown as in progress", await seen(page, "Your request is in progress."));

  ok("No browser errors", errors.length === 0, errors.slice(0, 5).join(" | "));
  console.log(results.join("\n"));
  console.log("EMAIL", email, "CODE", code);
  await browser.close();
  process.exit(results.some((r) => r.startsWith("FAIL")) ? 1 : 0);
})().catch(async (e) => { console.log(results.join("\n")); console.error("CRASH", e.message.split("\n")[0]); try { const p = global.__page; console.log("URL", p.url()); await p.screenshot({ path: `${OUT}/crash.png`, fullPage: true }); console.log("ALERTS", await p.locator('[role=alert],[role=status],.text-error').allInnerTexts()); } catch (x) { console.log(x.message); } process.exit(2); });
