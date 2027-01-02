/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script; Playwright is the copy preinstalled on the test machine */
// Password reset browser test: the emailed link works on another device, survives being opened by a
// mail scanner, works once, and does not get past two-step sign-in.
// Needs the app running (npm run build && npm start) and local Supabase with Mailpit.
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
const MAIL = "http://127.0.0.1:54324/api/v1";
const OUT = process.env.E2E_OUT || "test-results/e2e";
fs.mkdirSync(OUT, { recursive: true });
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(url)) throw new Error("Local Supabase only");
const admin = createClient(url, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
const anon = () => createClient(url, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } });

const results = [];
const ok = (name, cond, extra = "") => results.push(`${cond ? "PASS" : "FAIL"} ${name}${extra ? " — " + extra : ""}`);
const seen = (p, text, timeout = 8000) => p.getByText(text).first().waitFor({ timeout }).then(() => true).catch(() => false);
const OLD = "Aevoro-Test-2026";
const NEW = "Aevoro-New-2027";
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
  const { error } = await admin.auth.admin.createUser({ email, password: OLD, email_confirm: true });
  if (error) throw error;
  const client = anon();
  await client.auth.signInWithPassword({ email, password: OLD });
  const reg = await client.rpc("register_customer", {
    p_full_name: "Test Reset Client", p_age_years: 38, p_mobile: "+60 12-345 6789", p_country: "MY",
    p_main_concerns: ["texture"], p_notice_version: NOTICE_VERSION, p_consent_privacy: true,
    p_consent_image_processing: true, p_consent_report_storage: true, p_consent_overseas_transfer: true,
  });
  if (reg.error) throw reg.error;
  return { email, client };
}

const canSignIn = async (email, password) => !(await anon().auth.signInWithPassword({ email, password })).error;

async function inbox(email) {
  const res = await fetch(`${MAIL}/search?query=${encodeURIComponent(`to:"${email}"`)}`);
  return (await res.json()).messages ?? [];
}

async function resetLink(email) {
  for (let i = 0; i < 20; i++) {
    const [latest] = await inbox(email);
    if (latest) {
      const mail = await (await fetch(`${MAIL}/message/${latest.ID}`)).json();
      const link = mail.HTML.match(/href="([^"]*\/reset-password[^"]*)"/)?.[1]?.replace(/&amp;/g, "&");
      return { link, subject: mail.Subject, html: mail.HTML };
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  return {};
}

async function ask(page, email) {
  await page.goto(BASE + "/forgot-password");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Send reset link" }).click();
  return seen(page, /a reset link is on its way/);
}

async function choose(page, password, confirm = password) {
  await page.getByLabel("New password").fill(password);
  await page.getByLabel("Type the password again").fill(confirm);
  await page.getByRole("button", { name: "Save new password" }).click();
}

(async () => {
  const browser = await chromium.launch();
  const laptop = await (await browser.newContext()).newPage();
  const phoneContext = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const phone = await phoneContext.newPage();
  let clean;
  try {
    // A customer asks on a laptop and opens the email on a phone.
    const client = await account("reset");
    ok("reset can be requested", await ask(laptop, client.email));
    const mail = await resetLink(client.email);
    ok("branded email arrives with a link", Boolean(mail.link) && /AEVORO/.test(mail.subject), mail.subject);
    fs.writeFileSync(path.join(OUT, "reset-email.html"), mail.html);

    ok("an unknown address gets the same answer", await ask(laptop, `nobody.${stamp}@example.com`));
    ok("and no email", (await inbox(`nobody.${stamp}@example.com`)).length === 0);

    await fetch(mail.link);
    await fetch(mail.link, { method: "HEAD" });
    await phone.goto(mail.link);
    await phone.screenshot({ path: path.join(OUT, "reset-phone.png") });
    await choose(phone, NEW, "Something-Else-1");
    ok("mismatched passwords are refused", await seen(phone, "The two passwords don't match"));
    await choose(phone, OLD);
    ok("the old password is refused", await seen(phone, "Choose a password you haven't used here before"));
    await choose(phone, NEW);
    ok("new password saved on another device, after a scanner opened the link", await seen(phone, "Your password has been updated."));
    ok("new password signs in", await canSignIn(client.email, NEW));
    ok("old password no longer signs in", !(await canSignIn(client.email, OLD)));
    ok("other devices are signed out", Boolean((await client.client.auth.refreshSession()).error));

    await laptop.goto(mail.link);
    await choose(laptop, "Aevoro-Third-2028");
    ok("a used link is refused", await seen(laptop, "This reset link is no longer valid"));
    ok("and changes nothing", await canSignIn(client.email, NEW));
    await laptop.goto(BASE + "/reset-password");
    ok("the page without a link offers a new one", await seen(laptop, "Get a new link"));

    // An account with two-step sign-in, like every clinic's.
    const secure = await account("secure");
    const { data: factor } = await secure.client.auth.mfa.enroll({ factorType: "totp" });
    const enrolled = await secure.client.auth.mfa.challengeAndVerify({ factorId: factor.id, code: totp(factor.totp.secret) });
    if (enrolled.error) throw enrolled.error;
    await ask(laptop, secure.email);
    const second = await resetLink(secure.email);
    clean = await (await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })).newPage();
    await clean.goto(second.link);
    await choose(clean, NEW);
    ok("two-step account is asked for its code", await seen(clean, /Your account has two-step sign-in/));
    await clean.screenshot({ path: path.join(OUT, "reset-two-step-phone.png"), fullPage: true });
    ok("password unchanged before the code", await canSignIn(secure.email, OLD));
    await clean.goto(BASE + "/portal");
    await clean.waitForURL(/\/login\/verify/, { timeout: 10000 }).catch(() => {});
    ok("the link alone doesn't open the account", /\/login\/verify/.test(clean.url()), clean.url());

    // Leaving part-way uses the link up, so ask again.  The server allows one email a second per address.
    await new Promise((r) => setTimeout(r, 1500));
    await ask(laptop, secure.email);
    let third = {};
    for (let i = 0; i < 20 && (!third.link || third.link === second.link); i++) {
      await new Promise((r) => setTimeout(r, 250));
      third = await resetLink(secure.email);
    }
    await clean.goto(third.link);
    await choose(clean, NEW);
    await clean.getByLabel("Authentication code").fill("000000");
    await clean.getByRole("button", { name: "Save new password" }).click();
    ok("a wrong code is refused", await seen(clean, /That code didn't work/));
    // Each code works once, so wait for one newer than the enrolment's if needed.
    let saved = false;
    for (let i = 0; i < 2 && !saved; i++) {
      await clean.getByLabel("Authentication code").fill(totp(factor.totp.secret));
      await clean.getByRole("button", { name: "Save new password" }).click();
      saved = await seen(clean, "Your password has been updated.", 5000);
      if (!saved && i === 0) await new Promise((r) => setTimeout(r, 30000 - (Date.now() % 30000) + 500));
    }
    ok("the right code saves the new password", saved);
    ok("two-step account: new password signs in", await canSignIn(secure.email, NEW));
  } catch (e) {
    ok("script finished", false, e.message);
    await clean?.screenshot({ path: path.join(OUT, "reset-failed.png"), fullPage: true });
  }
  await browser.close();
  console.log(results.join("\n"));
  process.exit(results.some((r) => r.startsWith("FAIL")) ? 1 : 0);
})();
