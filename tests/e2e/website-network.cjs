/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script; Playwright is the copy preinstalled on the test machine */
// SITE_ROOT: folder of the website (default: the copy in public). FACES_DIR: see README.
// Website free scan: records every request while a synthetic photo is analysed, live from the published source.
const http = require("http"),
  fs = require("fs"),
  path = require("path");
const { chromium } = require("playwright");
const ROOT = process.env.SITE_ROOT || path.join(__dirname, "../../public");
const FACES = process.env.FACES_DIR || "/tmp/faces";
const T = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".wasm": "application/wasm",
  ".json": "application/json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
};
const srv = http
  .createServer((q, r) => {
    let p = path.join(ROOT, decodeURIComponent(q.url.split("?")[0]));
    if (p.endsWith("/")) p += "index.html";
    fs.readFile(p, (e, d) => {
      if (e) {
        r.writeHead(404);
        return r.end();
      }
      r.writeHead(200, { "content-type": T[path.extname(p)] || "application/octet-stream" });
      r.end(d);
    });
  })
  .listen(4173);
(async () => {
  const b = await chromium.launch({
    args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--use-file-for-fake-video-capture=" + path.join(FACES, "camera.y4m")],
  });
  const c = await b.newContext({ permissions: ["camera"], viewport: { width: 1280, height: 900 } });
  const p = await c.newPage();
  const reqs = [];
  let phase = "page load";
  const ws = [];
  c.on("request", (r) => reqs.push({ phase, m: r.method(), u: r.url().slice(0, 120), body: r.postDataBuffer()?.length || 0, type: r.resourceType() }));
  p.on("websocket", (w) => ws.push(w.url()));
  await p.addInitScript(() => {
    window.__out = [];
    const w = (o, n) => {
      const f = o[n];
      o[n] = function (...a) {
        window.__out.push(n + " " + String(a[0]?.url || a[0]).slice(0, 100));
        return f.apply(this, a);
      };
    };
    w(window, "fetch");
    w(navigator, "sendBeacon");
    w(XMLHttpRequest.prototype, "send");
    window.RTCPeerConnection = new Proxy(RTCPeerConnection, {
      construct() {
        window.__out.push("RTC");
        throw 1;
      },
    });
  });
  await p.goto("http://localhost:4173/#skin");
  await p.waitForTimeout(1500);
  const words = await p
    .locator("label:has(#sConsent)")
    .innerText()
    .catch(() => p.locator("#sConsent").evaluate((e) => e.parentElement.innerText));
  await p.locator("#sConsent").check();
  phase = "upload photo and analyse";
  await p.locator("#sFile").setInputFiles(path.join(FACES, "portrait.jpg"));
  await p.locator("#sReview").waitFor({ state: "visible", timeout: 40000 });
  await p.locator("#sGo").click();
  await p.locator("#sOut").waitFor({ state: "visible", timeout: 30000 });
  phase = "camera photo and analyse";
  await p.locator("#sAgain").click();
  await p.locator("#sCam").click();
  await p
    .waitForFunction(() => document.getElementById("sGuide").textContent.includes("Looks good"), null, { timeout: 40000 })
    .catch(async (e) => {
      console.log("GUIDE", await p.locator("#sGuide").textContent(), await p.locator("#sCamNote").textContent());
      throw e;
    });
  await p.locator("#sShoot").click();
  await p.locator("#sReview").waitFor({ state: "visible" });
  await p.locator("#sGo").click();
  await p.locator("#sOut").waitFor({ state: "visible", timeout: 30000 });
  await p.waitForTimeout(3000);
  phase = "leaving the page";
  const stored = await p.evaluate(async () => ({
    local: Object.keys(localStorage),
    session: Object.keys(sessionStorage),
    cookies: document.cookie,
    idb: (await indexedDB.databases()).map((d) => d.name),
    caches: await caches.keys(),
    sw: (await navigator.serviceWorker.getRegistrations()).length,
    calls: window.__out,
  }));
  await p.close({ runBeforeUnload: true });
  await new Promise((r) => setTimeout(r, 800));
  console.log("Consent wording on the page now:", words.trim());
  for (const ph of ["page load", "upload photo and analyse", "camera photo and analyse", "leaving the page"]) {
    const x = reqs.filter((r) => r.phase === ph);
    console.log(`\n${ph}: ${x.length} requests, methods ${[...new Set(x.map((r) => r.m))]}, bytes sent in bodies ${x.reduce((a, r) => a + r.body, 0)}`);
    for (const r of x.filter((r) => ph !== "page load" || !r.u.startsWith("http://localhost:4173"))) console.log("  ", r.m, r.u);
  }
  console.log(
    "\nWebSockets",
    ws.length,
    "\nScript calls",
    JSON.stringify(stored.calls),
    "\nStored in browser",
    JSON.stringify({ ...stored, calls: undefined }),
  );
  const bad = reqs.filter((r) => r.m !== "GET" || r.body || (r.phase !== "page load" && !/^(http:\/\/localhost:4173|blob:http:\/\/localhost|data:)/.test(r.u)));
  const outside = reqs.filter((r) => !/^(http:\/\/localhost:4173|blob:|data:)/.test(r.u));
  console.log(outside.length ? "FAIL" : "PASS", "No other company is contacted");
  console.log(bad.length || ws.length ? "FAIL" : "PASS", "No request carried a photo or any other data");
  console.log(JSON.stringify(bad));
  await b.close();
  srv.close();
  process.exit(bad.length || ws.length || outside.length ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
