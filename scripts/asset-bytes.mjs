// Loads .wasm and .woff imports as bytes, for the server functions' bundle (esbuild) and the tests (Vite).
import { readFileSync } from "node:fs";

export const vitePlugin = {
  name: "asset-bytes",
  enforce: "pre",
  load(id) {
    if (!/\.(wasm|woff)$/.test(id)) return;
    return `export default new Uint8Array(Buffer.from("${readFileSync(id).toString("base64")}", "base64"));`;
  },
};

export const esbuildLoader = { ".wasm": "binary", ".woff": "binary" };
