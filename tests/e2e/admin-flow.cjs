/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script; Playwright is the copy preinstalled on the test machine */
// Clinic access browser test: AEVORO's administrator adds a clinic, the professional joins with the
// one-time link, and switching the clinic off and on takes effect on the professional's open session.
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

async function customer() {
  const a = await account("client");
  const client = createClient(url, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } });
  await client.auth.signInWithPassword({ email: a.email, password: PASSWORD });
  const reg = await client.rpc("register_customer", {
    p_full_name: "Test Linked Client", p_age_years: 38, p_mobile: "+60 12-345 6789", p_country: "MY",
    p_main_concerns: ["texture"], p_notice_version: NOTICE_VERSION, p_consent_privacy: true,
    p_consent_image_processing: true, p_consent_report_storage: true, p_consent_overseas_transfer: true,
  });
  if (reg.error) throw reg.error;
  return { ...a, client };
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
  // The administrator is also a customer, like AEVORO's owner.
  const owner = createClient(url, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } });
  await owner.auth.signInWithPassword({ email: boss.email, password: PASSWORD });
  await owner.rpc("register_customer", {
    p_full_name: "AEVORO Owner", p_age_years: 40, p_mobile: "+60 12-345 6789", p_country: "MY", p_main_concerns: ["texture"],
    p_notice_version: NOTICE_VERSION, p_consent_privacy: true, p_consent_image_processing: true, p_consent_report_storage: true, p_consent_overseas_transfer: true,
  });
  const { error } = await admin.from("clinic_users").insert({ id: boss.id, role: "super_admin", full_name: "AEVORO Owner" });
  if (error) throw error;
  const c = await customer();
  const clinicName = `Glow Skin Clinic ${stamp}`;
  const proEmail = `dr.${stamp}@example.com`;

  const browser = await chromium.launch();
  const errors = [];
  const open = async (tag, options = { viewport: { width: 1440, height: 900 } }) => {
    const p = await (await browser.newContext(options)).newPage();
    p.setDefaultTimeout(15000);
    global.__page = p;
    p.on("pageerror", (e) => errors.push(`${tag} ${p.url()}: ${e.message}`));
    p.on("console", (m) => m.type() === "error" && !/Failed to load resource/.test(m.text()) && errors.push(`${tag} ${p.url()}: ${m.text()}`));
    return p;
  };

  // 1. Only the administrator gets in, and only with two-step sign-in.
  const out = await open("signed-out");
  await out.goto(BASE + "/admin");
  await out.waitForURL(/\/login/, { timeout: 10000 }).catch(() => {});
  ok("Signed-out visitor is sent to sign in", /\/login\?next=%2Fadmin/.test(out.url()), out.url());
  const cp = await open("customer");
  await signIn(cp, c.email);
  await cp.waitForURL(/\/portal$/);
  await cp.goto(BASE + "/admin");
  await cp.waitForURL(/\/portal$/);
  ok("A customer can't open the admin page", true);

  const ap = await open("admin", { viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2 });
  await signIn(ap, boss.email);
  await ap.waitForURL(/\/portal$/);
  await ap.goto(BASE + "/admin");
  await ap.waitForURL(/\/clinic\/setup$/);
  ok("The administrator needs two-step sign-in first", true);
  await setUpTwoStep(ap);
  await ap.waitForURL(/\/admin$/);
  ok("After two-step sign-in the admin page opens", await seen(ap, "Add a clinic"));

  // 2. Add a clinic.
  await ap.getByRole("button", { name: "Add clinic" }).click();
  ok("Empty form is refused with reasons", await seen(ap, "Enter the clinic's name"));
  await ap.getByLabel("Clinic name").fill(clinicName);
  await ap.getByLabel("Purchase reference").fill("INV-1001");
  await ap.getByLabel("Professional's full name").fill("Dr Test Buyer");
  await ap.getByLabel("Professional's email").fill(c.email);
  await ap.getByRole("button", { name: "Add clinic" }).click();
  ok("An email that already has an account is refused", await seen(ap, "This email already has an AEVORO account."));
  ok("The rest of the form is kept", (await ap.getByLabel("Clinic name").inputValue()) === clinicName);
  await ap.getByLabel("Professional's email").fill(proEmail);
  await ap.getByRole("button", { name: "Add clinic" }).click();
  const link = await ap.getByLabel("Set-up link").inputValue();
  ok("A one-time link is shown", /^http:\/\/localhost:3000\/join#[A-Za-z0-9_-]{43}$/.test(link));
  const wa = await ap.getByRole("link", { name: "WhatsApp" }).getAttribute("href");
  ok("WhatsApp button carries the link", decodeURIComponent(wa).includes(link));
  ok("The clinic is on the list", await seen(ap, clinicName));
  await ap.screenshot({ path: `${OUT}/admin-clinics.png`, fullPage: true });

  // 3. The professional joins on a phone.
  const pp = await open("pro", { viewport: { width: 390, height: 844 } });
  await pp.goto(link);
  ok("The link names the clinic", await seen(pp, clinicName));
  await pp.reload();
  ok("Only opening the link doesn't use it up", await seen(pp, "Create professional account"));
  await pp.screenshot({ path: `${OUT}/admin-join-phone.png`, fullPage: true });
  await pp.getByLabel("Choose a password").fill(PASSWORD);
  await pp.getByLabel("Type the password again").fill(PASSWORD + "x");
  await pp.getByRole("button", { name: "Create professional account" }).click();
  ok("Two different passwords are refused", await seen(pp, "The two passwords don't match"));
  await pp.getByLabel("Choose a password").fill(PASSWORD);
  await pp.getByLabel("Type the password again").fill(PASSWORD);
  await pp.getByRole("button", { name: "Create professional account" }).click();
  await pp.waitForURL(/\/clinic\/setup$/);
  await setUpTwoStep(pp);
  await pp.waitForURL(/\/clinic$/);
  const { data: clinic } = await admin.from("clinics").select("id, code").eq("name", clinicName).single();
  ok("The professional reaches the clinic area with the clinic's code", await seen(pp, clinic.code));
  await out.goto(link);
  ok("The used link no longer works", await seen(out, "This link is no longer valid."));
  await out.goto(BASE + "/join#not-a-real-link");
  ok("A made-up link doesn't work", await seen(out, "This link is no longer valid."));
  await pp.goto(BASE + "/admin");
  await pp.waitForURL(/\/clinic$/);
  ok("A professional can't open the admin page", true);

  // 4. Switch the clinic off and on while the professional is signed in.
  await c.client.rpc("link_clinic", { p_code: clinic.code, p_notice_version: NOTICE_VERSION, p_categories: ["reports", "photos", "lifestyle", "health", "history"] });
  await pp.goto(BASE + "/clinic");
  ok("The professional sees the linked client", await seen(pp, "Test Linked Client"));
  await ap.goto(BASE + "/admin");
  await ap.getByRole("link", { name: clinicName }).click();
  await ap.waitForURL(/\/admin\/clinics\?id=/);
  ok("Clinic page shows the professional", await seen(ap, proEmail));
  await ap.screenshot({ path: `${OUT}/admin-clinic-detail.png`, fullPage: true });
  await ap.getByRole("button", { name: "Switch off clinic" }).click();
  await ap.getByRole("button", { name: "Keep as is" }).click();
  ok("Keep as is changes nothing", (await admin.from("clinics").select("active").eq("id", clinic.id).single()).data.active === true);
  await ap.getByRole("button", { name: "Switch off clinic" }).click();
  await ap.getByRole("button", { name: "Yes, switch off" }).click();
  await ap.getByRole("button", { name: "Switch on clinic" }).waitFor();
  ok("The clinic shows as off", await seen(ap, "Access off"));
  await ap.screenshot({ path: `${OUT}/admin-clinic-off.png`, fullPage: true });
  await pp.goto(`${BASE}/clinic/customers?id=${c.id}`);
  await pp.waitForURL(/\/clinic\/setup$/);
  ok("The signed-in professional is stopped at once, with the reason", await seen(pp, "Your access to the clinic area is switched off"));
  await cp.goto(BASE + "/portal");
  ok("The client still has their own record", await seen(cp, "Test"));
  await ap.getByRole("button", { name: "Switch on clinic" }).click();
  await ap.getByRole("button", { name: "Yes, switch on" }).click();
  await ap.getByRole("button", { name: "Switch off clinic" }).waitFor();
  await pp.goto(BASE + "/clinic");
  ok("Switched on again, the client is back", await seen(pp, "Test Linked Client"));

  // 5. One professional, and a second invitation.
  await ap.getByRole("button", { name: "Switch off", exact: true }).click();
  await ap.getByRole("group", { name: "Switch off" }).getByRole("button", { name: "Switch off" }).click();
  await ap.getByRole("button", { name: "Switch on", exact: true }).waitFor();
  await pp.goto(BASE + "/clinic");
  await pp.waitForURL(/\/clinic\/setup$/);
  ok("One professional can be switched off", true);
  await ap.getByLabel("Professional's full name").fill("Second Therapist");
  await ap.getByLabel("Professional's email").fill(`second.${stamp}@example.com`);
  await ap.getByRole("button", { name: "Make set-up link" }).click();
  const second = await ap.getByLabel("Set-up link").inputValue();
  await ap.getByRole("button", { name: "Cancel link" }).click();
  await ap.getByRole("group", { name: "Cancel link" }).getByRole("button", { name: "Cancel link" }).click();
  await ap.getByText("Set-up link not used yet").waitFor({ state: "detached" }); // the row goes once it is saved
  await out.goto(second);
  ok("A cancelled link stops working", await seen(out, "This link is no longer valid."));

  // 6. Phone layout.
  await ap.setViewportSize({ width: 390, height: 844 });
  for (const p of ["/admin", `/admin/clinics?id=${clinic.id}`]) {
    await ap.goto(BASE + p);
    await seen(ap, clinicName);
    const wide = await ap.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    ok(`No sideways scrolling on a phone: ${p.split("/").slice(0, 3).join("/")}`, wide <= 0, `${wide}px`);
  }
  ok("No page errors", errors.length === 0, errors.join(" | "));
  await browser.close();
})()
  .catch(async (e) => {
    results.push(`FAIL stopped early — ${e.message.split("\n")[0]} at ${global.__page?.url()}`);
    await global.__page?.screenshot({ path: `${OUT}/admin-failure.png` }).catch(() => {});
  })
  .finally(() => {
    console.log(results.join("\n"));
    const failed = results.filter((r) => r.startsWith("FAIL")).length;
    console.log(`${results.length - failed} passed, ${failed} failed`);
    process.exit(failed ? 1 : 0);
  });
