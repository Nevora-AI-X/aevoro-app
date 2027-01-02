/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script; Playwright is the copy preinstalled on the test machine */
// Email confirmation browser test: addresses at the big providers are accepted and get the email, the account can't be
// used before it is confirmed, the link works once and for a limited time, and no link can send anyone to another site.
// Emails go to the local test mailbox (Mailpit), never to a real provider.
// Needs the app running (npm run build && npm start) and local Supabase with email confirmation on.
const { execFileSync } = require("child_process");
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");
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
const DB = process.env.TEST_DB_URL || "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const sql = (text) => execFileSync("psql", ["-X", "-q", "-At", "-v", "ON_ERROR_STOP=1", "-d", DB, "-c", text]).toString().trim();
const admin = createClient(url, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
const anon = () => createClient(url, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } });

const results = [];
const ok = (name, cond, extra = "") => results.push(`${cond ? "PASS" : "FAIL"} ${name}${extra ? " — " + extra : ""}`);
const seen = (p, text, timeout = 8000) => p.getByText(text).first().waitFor({ timeout }).then(() => true).catch(() => false);
const PASSWORD = "Aevoro-Test-2026";
const stamp = Date.now();

async function mails(email, atLeast = 1) {
  for (let i = 0; i < 24; i++) {
    const found = (await (await fetch(`${MAIL}/search?query=${encodeURIComponent(`to:"${email}"`)}`)).json()).messages ?? [];
    if (found.length >= atLeast) return found;
    await new Promise((r) => setTimeout(r, 250));
  }
  return [];
}
async function newest(email, atLeast) {
  const [latest] = await mails(email, atLeast);
  if (!latest) return {};
  const mail = await (await fetch(`${MAIL}/message/${latest.ID}`)).json();
  return { subject: mail.Subject, html: mail.HTML, link: mail.HTML.match(/href="([^"]*\/auth\/v1\/verify[^"]*)"/)?.[1]?.replace(/&amp;/g, "&") };
}
async function signUp(page, email) {
  await page.goto(BASE + "/signup");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: /create|sign up/i }).click();
  await page.waitForURL(/\/check-email$/, { timeout: 15000 });
}
const confirmed = (email) => sql(`select email_confirmed_at is not null from auth.users where email = '${email}'`) === "t";
/** Where Supabase sends the browser after a link, without following it. */
const target = async (link) => (await fetch(link, { redirect: "manual" })).headers.get("location") ?? "";

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const fresh = async () => {
    const p = await (await browser.newContext()).newPage();
    p.setDefaultTimeout(15000);
    p.on("pageerror", (e) => errors.push(`${p.url()}: ${e.message}`));
    return p;
  };

  // 1. The big providers: sign-up is accepted, the email arrives in the test mailbox, and the link finishes sign-up.
  const providers = ["gmail.com", "outlook.com", "hotmail.com", "yahoo.com", "icloud.com", "example.com.my"];
  await Promise.all(providers.map(async (domain) => {
    const email = `aevoro.synthetic.${stamp}@${domain}`;
    const page = await fresh();
    await signUp(page, email);
    const mail = await newest(email);
    const before = confirmed(email);
    if (mail.link) await page.goto(mail.link);
    await page.waitForURL(/\/register$/).catch(() => {});
    ok(`${domain}: account made, email sent, link opens the profile step`, !before && confirmed(email) && page.url() === BASE + "/register", `"${mail.subject}"`);
    await page.context().close();
  }));

  // 2. Before confirming, nothing works: not the page, and not a direct call to the database service.
  const email = `aevoro.unconfirmed.${stamp}@example.com`;
  const page = await fresh();
  await signUp(page, email);
  const first = await newest(email);
  ok("The email is branded and explains itself", /AEVORO/.test(first.html) && /ignore this email/.test(first.html), first.subject);
  await page.goto(BASE + "/register");
  await page.waitForURL(/\/login/, { timeout: 10000 }).catch(() => {});
  ok("An unconfirmed visitor is sent to sign in", /\/login/.test(page.url()), page.url());
  await page.goto(BASE + "/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: /sign in/i }).click();
  ok("Sign-in before confirming is refused with a way to get a new link", (await seen(page, "Please confirm your email first")) && (await page.getByRole("link", { name: "Send a new link" }).isVisible()));
  const direct = await anon().auth.signInWithPassword({ email, password: PASSWORD });
  ok("A direct sign-in call is refused too", direct.error?.code === "email_not_confirmed" && !direct.data.session, direct.error?.code);
  const again = await anon().auth.signUp({ email, password: "Another-Pass-2026" });
  ok("Signing up again gives no session", !again.data.session);

  // 3. An expired link confirms nothing and offers a new one.
  sql(`update auth.users set confirmation_sent_at = now() - interval '2 hours' where email = '${email}'`);
  // The first email: signing up again above sent another, without the return address.
  const old = first.link;
  await page.goto(old);
  await page.waitForURL((u) => u.pathname !== "/auth/callback", { timeout: 10000 }).catch(() => {});
  ok("An expired link confirms nothing", !confirmed(email));
  ok("An expired link says so and offers a new one", /\/confirm-email\?link=expired/.test(page.url()) && (await seen(page, "already used or is too old")), page.url().replace(BASE, ""));
  await page.screenshot({ path: `${OUT}/email-expired.png` });
  const had = (await mails(email)).length;
  await new Promise((r) => setTimeout(r, 1100));
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Send a new link" }).click();
  await seen(page, "a new link is on its way");
  const second = await newest(email, had + 1);
  ok("A new link arrives", Boolean(second.link) && second.link !== old);
  const unknown = await fresh();
  await unknown.goto(BASE + "/confirm-email");
  await unknown.getByLabel("Email").fill(`nobody.${stamp}@example.com`);
  await unknown.getByRole("button", { name: "Send a new link" }).click();
  ok("An unknown address gets the same answer and no email", (await seen(unknown, "a new link is on its way")) && (await (await fetch(`${MAIL}/search?query=${encodeURIComponent(`to:"nobody.${stamp}@example.com"`)}`)).json()).messages.length === 0);

  // 4. The link works in another browser, and only once.
  const other = await fresh();
  await other.goto(second.link);
  await other.waitForURL((u) => u.pathname !== "/auth/callback", { timeout: 10000 }).catch(() => {});
  ok("Opened in another browser, the email is confirmed and they are asked to sign in", confirmed(email) && /\/login\?confirmed=1/.test(other.url()) && (await seen(other, "Your email is confirmed")), other.url().replace(BASE, ""));
  const reuse = await fresh();
  await reuse.goto(second.link);
  await reuse.waitForURL((u) => u.pathname !== "/auth/callback", { timeout: 10000 }).catch(() => {});
  ok("A used link signs nobody in", /\/confirm-email\?link=expired/.test(reuse.url()) && (await reuse.evaluate(() => Object.keys(localStorage).every((k) => !k.endsWith("-auth-token")))), reuse.url().replace(BASE, ""));

  // 5. Links can't be bent to another site.
  const evil = `aevoro.redirect.${stamp}@example.com`;
  for (const to of ["https://evil.example/steal", "http://localhost:3000.evil.example/", "//evil.example", "javascript:alert(1)"]) {
    await anon().auth.signUp({ email: evil.replace("@", `${Math.random().toString(36).slice(2, 7)}@`), password: PASSWORD, options: { emailRedirectTo: to } });
  }
  const bent = (await (await fetch(`${MAIL}/search?query=${encodeURIComponent(`to:"aevoro.redirect.${stamp}"`)}&limit=10`)).json()).messages ?? [];
  const places = [];
  for (const m of bent) {
    const html = (await (await fetch(`${MAIL}/message/${m.ID}`)).json()).HTML;
    places.push(new URL(await target(html.match(/href="([^"]*\/auth\/v1\/verify[^"]*)"/)[1].replace(/&amp;/g, "&"))).host);
  }
  ok("Four forged return addresses all fall back to AEVORO", bent.length === 4 && places.every((h) => /^(127\.0\.0\.1|localhost):3000$/.test(h)), places.join(", "));
  const swapped = await fresh();
  for (const next of ["https://evil.example", "//evil.example", "/\\evil.example", "/%09/evil.example"]) {
    await swapped.goto(`${BASE}/auth/callback?code=made-up&next=${encodeURIComponent(next)}`);
    await swapped.waitForURL((u) => u.pathname !== "/auth/callback", { timeout: 10000 }).catch(() => {});
    ok(`The return page ignores next=${next}`, new URL(swapped.url()).origin === BASE, swapped.url().replace(BASE, ""));
  }

  ok("No page errors", errors.length === 0, errors.join(" | "));
  const { data } = await admin.auth.admin.listUsers({ perPage: 1000 });
  await Promise.all(data.users.filter((u) => u.email?.includes(String(stamp))).map((u) => admin.auth.admin.deleteUser(u.id)));
  await browser.close();
  console.log(results.join("\n"));
  process.exit(results.some((r) => r.startsWith("FAIL")) ? 1 : 0);
})().catch((e) => {
  console.log(results.join("\n"));
  console.error(e);
  process.exit(1);
});
