// Bundles the server functions (functions/*.ts) into single files that Supabase can run:
// supabase/functions/<name>/index.js. They are built, not committed: `npm run build:functions`.
import { mkdirSync, statSync } from "node:fs";
import { builtinModules } from "node:module";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { esbuildLoader } from "./asset-bytes.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const LIMIT = 5 * 1024 * 1024; // what Supabase accepts for one function through its web API

/** Supabase's runtime (Deno) wants Node's own modules written as node:fs, not fs. */
const nodeModules = {
  name: "node-modules",
  setup(b) {
    const names = new Set(builtinModules.filter((m) => !m.startsWith("_")));
    b.onResolve({ filter: /^[a-z_/]+$/ }, (a) => (names.has(a.path) ? { path: `node:${a.path}`, external: true } : undefined));
    b.onResolve({ filter: /^node:/ }, (a) => ({ path: a.path, external: true }));
    // Its Node version reads a data file from disk, which a bundle doesn't have. The browser version carries the data.
    b.onLoad({ filter: /unicode-properties\/binaryTrie\.node\.js$/ }, (a) => ({
      contents: 'export * from "./binaryTrie.browser.js";',
      resolveDir: dirname(a.path),
    }));
    b.onResolve({ filter: /^server-only$/ }, () => ({ path: "server-only", namespace: "empty" }));
    b.onLoad({ filter: /.*/, namespace: "empty" }, () => ({ contents: "" }));
  },
};

for (const name of ["account", "scan", "report", "daily"]) {
  const outfile = `${root}supabase/functions/${name}/index.js`;
  mkdirSync(`${root}supabase/functions/${name}`, { recursive: true });
  await build({
    entryPoints: [`${root}functions/${name}.ts`],
    outfile,
    bundle: true,
    minify: true,
    format: "esm",
    platform: "node",
    target: "es2023",
    jsx: "automatic",
    tsconfig: `${root}tsconfig.json`,
    define: { "process.env.NODE_ENV": '"production"' },
    loader: esbuildLoader,
    plugins: [nodeModules],
    legalComments: "none",
    // Some packages expect Node's globals and require().
    banner: {
      js: [
        'import{createRequire as __cr}from"node:module";import __p from"node:process";import{Buffer as __b}from"node:buffer";',
        "const require=__cr(import.meta.url);globalThis.process??=__p;globalThis.Buffer??=__b;",
      ].join("\n"),
    },
  });
  const { size } = statSync(outfile);
  console.log(`${name}: ${(size / 1024 / 1024).toFixed(2)} MB`);
  if (size > LIMIT) throw new Error(`${name} is larger than Supabase accepts`);
}
