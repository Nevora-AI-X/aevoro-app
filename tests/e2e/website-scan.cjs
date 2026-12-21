/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script; Playwright is the copy preinstalled on the test machine */
// Browser test for the marketing website's simple skin scan (public/index.html, served at "/").
// It checks that a photo is only taken when the whole face is inside the oval and nothing covers it,
// and the photo step from the design: drop zone states, the full-screen camera, and the photo check.
// Needs the app running on localhost:3000 and test photos in FACES_DIR:
// portrait.jpg, noface.jpg, dark.jpg, blurry.jpg, hands.jpg, and the camera videos camera.y4m, hands.y4m,
// far.y4m (the face small in the picture) and side.y4m (the face off to one side). See README. Not committed.
const path = require("path");
const { chromium } = require("playwright");

const BASE = process.env.SITE_URL || "http://localhost:3000";
const FACES = process.env.FACES_DIR || "/tmp/faces";
const OUT = process.env.E2E_OUT || "test-results/e2e";
const SHARE = process.env.E2E_SHARE || OUT;
const results = [];
const errors = [];
const ok = (name, cond, extra = "") => results.push(`${cond ? "PASS" : "FAIL"} ${name}${extra ? " — " + extra : ""}`);

async function open(video, viewport = { width: 1280, height: 900 }) {
  const browser = await chromium.launch({
    args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", `--use-file-for-fake-video-capture=${path.join(FACES, video)}`],
  });
  const ctx = await browser.newContext({ viewport, permissions: ["camera"] });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`${video}: ${e.message}`));
  // MediaPipe writes its own start-up notes ("INFO: ...") to the error console; those aren't errors.
  page.on("console", (m) => m.type() === "error" && !/^INFO:/.test(m.text()) && errors.push(`${video} console: ${m.text().slice(0, 160)}`));
  await page.goto(BASE + "/#skin");
  await page.locator("#sConsent").check();
  return { browser, page };
}

const guideSays = (page, text, timeout = 45000) =>
  page.waitForFunction((t) => (document.getElementById("sGuide")?.textContent || "").includes(t), text, { timeout }).then(() => true, () => false);
const messageSays = (page, text, timeout = 45000) =>
  page.waitForFunction((t) => (document.getElementById("sMsg")?.textContent || "").includes(t), text, { timeout }).then(() => true, () => false);
const blur = (page) => page.addStyleTag({ content: "#sVid,#sImg{filter:blur(40px)}" });
const fillsScreen = (page) =>
  page.evaluate(() => {
    const d = document.getElementById("sCamBox").getBoundingClientRect();
    return d.width === innerWidth && d.height === innerHeight && document.documentElement.scrollWidth <= innerWidth + 1;
  });

(async () => {
  // Camera with a clear, centred face: guidance turns green and the photo is analysed.
  const a = await open("camera.y4m");
  await a.page.locator("#sCam").click();
  const ready = await guideSays(a.page, "Looks good. Take the photo.");
  if (!ready) console.log("GUIDE:", await a.page.locator("#sGuide").textContent());
  ok("Camera guidance turns ready for a face inside the oval", ready);
  ok("Shutter works once the face is ready", await a.page.locator("#sShoot").isEnabled());
  ok("Oval turns green when ready", await a.page.locator("#sBox.ready").count() === 1);
  ok("Camera opens full screen, with Gallery and photo tips", (await fillsScreen(a.page)) && (await a.page.locator("#sGallery").isVisible()) && (await a.page.locator("#sTipsBtn").isVisible()));
  await a.page.locator("#sTipsBtn").click();
  ok("Photo tips open over the camera", await a.page.getByRole("button", { name: "Got it" }).isVisible());
  await a.page.getByRole("button", { name: "Got it" }).click();
  await blur(a.page);
  await a.page.screenshot({ path: `${SHARE}/website-scan-ready.png` });
  await a.page.locator("#sShoot").click();
  ok("Shutter closes the camera and shows the photo check", await a.page.locator("#sReview").waitFor({ state: "visible", timeout: 20000 }).then(() => true, () => false) && (await a.page.locator("#sCamBox").isHidden()));
  ok("Photo check says the face was centred", (await a.page.locator("#sChecks").textContent()).includes("Face centred"));
  ok("Camera is switched off after the photo", await a.page.evaluate(() => document.getElementById("sVid").srcObject === null));
  await a.page.locator("#sGo").click();
  ok("Photo is analysed after Analyse this photo", await a.page.locator("#sOut").waitFor({ state: "visible", timeout: 20000 }).then(() => true, () => false));
  ok("Report shows a score", /^\d+$/.test((await a.page.locator("#sScore").textContent()) || ""));
  const full = a.page.locator("#sFull");
  ok("Result asks people to register free for the full report", (await a.page.locator("#sNext").isVisible()) && (await full.isVisible()) && (await full.getAttribute("href")) === "/signup" && /Register free/.test(await full.textContent()));
  const login = a.page.locator("#sLogin");
  ok("Result lets registered people sign in instead", (await login.isVisible()) && (await login.getAttribute("href")) === "/login");
  await a.page.locator("#sReport").screenshot({ path: `${SHARE}/website-scan-register.png` });

  // Uploads are checked the same way before anything is analysed.
  await a.page.locator("#sAgain").click();
  for (const [file, text, name] of [
    ["noface.jpg", "We can't see a face", "Photo without a face refused"],
    ["dark.jpg", "too dark", "Dark photo refused"],
    ["blurry.jpg", "blurry", "Blurry photo refused"],
    ["hands.jpg", "Your face is partly covered", "Photo with hands over the face refused"],
  ]) {
    await a.page.locator("#sFile").setInputFiles(path.join(FACES, file));
    const seen = await messageSays(a.page, text);
    if (!seen) console.log(file, "MSG:", await a.page.locator("#sMsg").textContent());
    ok(name, seen);
    ok(`${name}: nothing analysed`, (await a.page.locator("#sOut").isHidden()) && (await a.page.locator("#sReview").isHidden()));
  }
  ok("A refused photo offers Choose another and Use camera", (await a.page.locator("#sChoose2").isVisible()) && (await a.page.locator("#sCam2").isVisible()));
  await a.page.locator("#sFile").setInputFiles({ name: "big.jpg", mimeType: "image/jpeg", buffer: Buffer.alloc(21 * 1024 * 1024, 1) });
  ok("Photo over 20 MB refused", await messageSays(a.page, "Photos can be up to 20 MB"));
  await a.page.locator("#sFile").setInputFiles(path.join(FACES, "portrait.jpg"));
  await a.page.locator("#sReview").waitFor({ state: "visible", timeout: 20000 });
  ok("Uploaded photo check says the whole face is in view", (await a.page.locator("#sChecks").textContent()).includes("Whole face in view"));
  ok("Uploaded photo can be swapped for another", (await a.page.locator("#sRetake").textContent()) === "Choose another");
  await a.page.locator("#sGo").click();
  ok("Good uploaded photo is analysed", await a.page.locator("#sOut").waitFor({ state: "visible", timeout: 20000 }).then(() => true, () => false));
  // Escape closes the camera and switches it off.
  await a.page.locator("#sAgain").click();
  await a.page.locator("#sCam").click();
  await guideSays(a.page, "Looks good");
  await a.page.keyboard.press("Escape");
  ok("Escape closes the camera and switches it off", (await a.page.locator("#sCamBox").isHidden()) && (await a.page.evaluate(() => document.getElementById("sVid").srcObject === null)));
  // Without the consent tick, nothing opens: the page asks for it first.
  await a.page.locator("#sConsent").uncheck();
  await a.page.locator("#sChoose").click();
  ok("Choose photo asks for consent first", /tick the box/.test(await a.page.locator("#sCamNote").textContent()) && (await a.page.evaluate(() => document.activeElement.id)) === "sConsent");
  await a.page.locator("#sCam").click();
  ok("Use camera asks for consent first", (await a.page.locator("#sCamBox").isHidden()) && /tick the box/.test(await a.page.locator("#sCamNote").textContent()));
  await a.page.evaluate(() => scrollTo(0, 0));
  await a.page.locator("#skin .scan").screenshot({ path: `${SHARE}/website-scan-start.png` });
  await a.browser.close();

  // Camera with hands over the face: guidance says so and the shutter stays off.
  const b = await open("hands.y4m");
  await b.page.locator("#sCam").click();
  ok("Live camera spots hands over the face", await guideSays(b.page, "Your face is partly covered"));
  await b.page.waitForTimeout(1500);
  ok("No photo can be taken while hands cover the face", await b.page.locator("#sShoot").isDisabled());
  await blur(b.page);
  await b.page.screenshot({ path: `${SHARE}/website-scan-hands.png` });
  await b.browser.close();

  // A face too small for the oval, or off to one side, gets guidance instead of a photo.
  for (const [video, text, name] of [
    ["far.y4m", "Move a little closer", "Small face is asked to come closer"],
    ["side.y4m", "Move your face into the middle", "Off-centre face is asked to move into the oval"],
  ]) {
    const v = await open(video);
    await v.page.locator("#sCam").click();
    const seen = await guideSays(v.page, text);
    if (!seen) console.log(video, "GUIDE:", await v.page.locator("#sGuide").textContent());
    ok(name, seen);
    ok(`${name}: shutter stays off`, await v.page.locator("#sShoot").isDisabled());
    await v.browser.close();
  }

  // Phone size: the camera fills the screen, with the shutter in reach.
  const c = await open("camera.y4m", { width: 390, height: 844 });
  await c.page.locator("#sCam").click();
  await guideSays(c.page, "Looks good");
  ok("Camera fills a phone screen", await fillsScreen(c.page));
  ok("Shutter and Gallery are on a phone screen", await c.page.evaluate(() => ["sShoot", "sGallery"].every((id) => { const r = document.getElementById(id).getBoundingClientRect(); return r.bottom <= innerHeight && r.height >= 44; })));
  await blur(c.page);
  await c.page.screenshot({ path: `${SHARE}/website-scan-camera-phone.png` });
  await c.browser.close();

  // Touch screens are asked to take or choose a photo; mouse users can also drag one in.
  const t = await chromium.launch();
  for (const [name, opts, shown, hidden] of [
    ["phone", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, "Take a photo, or choose one", "Drag a photo here"],
    ["laptop", { viewport: { width: 1280, height: 900 } }, "Drag a photo here", "Take a photo, or choose one"],
  ]) {
    const tp = await (await t.newContext(opts)).newPage();
    await tp.goto(BASE + "/#skin");
    const touch = await tp.evaluate(() => matchMedia("(pointer: coarse)").matches);
    const [want, not] = touch ? ["Take a photo, or choose one", "Drag a photo here"] : ["Drag a photo here", "Take a photo, or choose one"];
    ok(`Photo step wording suits the ${name}`, want === shown && (await tp.getByText(want).isVisible()) && !(await tp.getByText(not).isVisible()), touch ? "touch" : "mouse");
    ok(`Scan fits a ${name} screen`, await tp.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  }
  await t.close();

  // Phone size: the report and the register step fit, with buttons big enough to tap.
  const d = await open("camera.y4m", { width: 390, height: 844 });
  await d.page.locator("#sFile").setInputFiles(path.join(FACES, "portrait.jpg"));
  await d.page.locator("#sReview").waitFor({ state: "visible", timeout: 20000 });
  ok("Photo check fits a phone screen, with buttons big enough to tap", (await d.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)) && (await d.page.evaluate(() => ["sGo", "sRetake"].every((id) => document.getElementById(id).getBoundingClientRect().height >= 44))));
  await d.page.locator("#sGo").click();
  await d.page.locator("#sNext").waitFor({ state: "visible", timeout: 20000 });
  ok("Register step fits a phone screen", await d.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  const tap = await d.page.evaluate(() => ["sFull", "sLogin", "sAgain"].map((id) => document.getElementById(id).getBoundingClientRect().height));
  ok("Register, sign-in and scan-again are easy to tap on a phone", tap.every((h) => h >= 44), tap.join(","));
  await d.page.locator("#sReport").screenshot({ path: `${SHARE}/website-scan-register-phone.png` });
  await d.browser.close();

  // The GitHub Pages copy of the website sends people to the app's own address.
  const g = await chromium.launch();
  const gctx = await g.newContext();
  await gctx.route("https://nevora-ai-x.github.io/aevora-website/**", async (route) => {
    const u = new URL(route.request().url());
    const response = await route.fetch({ url: BASE + u.pathname.replace("/aevora-website", "") + u.search });
    await route.fulfill({ response });
  });
  const gp = await gctx.newPage();
  await gp.goto("https://nevora-ai-x.github.io/aevora-website/#skin");
  ok(
    "GitHub Pages copy links Register and Sign in to the app",
    (await gp.locator("#sFull").getAttribute("href")) === "https://aevoro.netlify.app/signup" &&
      (await gp.locator("#sLogin").getAttribute("href")) === "https://aevoro.netlify.app/login",
  );
  await g.close();

  ok("No browser errors", errors.length === 0, errors.slice(0, 4).join(" | "));
  console.log(results.join("\n"));
  process.exit(results.some((r) => r.startsWith("FAIL")) ? 1 : 0);
})().catch((e) => {
  console.log(results.join("\n"));
  console.error("CRASH", e.message.split("\n")[0]);
  process.exit(2);
});
