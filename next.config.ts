import type { NextConfig } from "next";

// The app is built into plain files. They hold no client data: each page loads its own in the browser,
// straight from Supabase. Cloudflare's settings are in wrangler.jsonc and public/_headers.
const nextConfig: NextConfig = {
  output: "export",
  turbopack: {
    rules: {
      // The PDF fonts become files the browser fetches when someone makes a PDF.
      "*.woff": { type: "asset" },
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
