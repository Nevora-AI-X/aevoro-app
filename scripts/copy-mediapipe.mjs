// Serves MediaPipe's face-check runtime from our own site, so customers' browsers
// never fetch it from a third-party CDN. Runs before dev and build.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const from = join(root, "node_modules/@mediapipe/tasks-vision/wasm");
const to = join(root, "public/mediapipe");
mkdirSync(to, { recursive: true });
for (const file of ["vision_wasm_internal.js", "vision_wasm_internal.wasm"]) {
  copyFileSync(join(from, file), join(to, file));
}
// The marketing website's simple scan loads MediaPipe as a plain script (it has no bundler).
// The source map comment is dropped because the map isn't shipped.
const bundle = readFileSync(join(root, "node_modules/@mediapipe/tasks-vision/vision_bundle.js"), "utf8");
writeFileSync(join(to, "vision_bundle.js"), bundle.replace(/^\/\/# sourceMappingURL=.*$/m, ""));
console.log("MediaPipe runtime copied to public/mediapipe");
