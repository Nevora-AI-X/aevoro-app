// Files bundled into the server functions as bytes (see scripts/asset-bytes.mjs).
declare module "*.wasm" {
  const bytes: Uint8Array<ArrayBuffer>;
  export default bytes;
}
declare module "*.woff" {
  const bytes: Uint8Array<ArrayBuffer>;
  export default bytes;
}

// These ship without types.
declare module "pdfkit";
declare module "pdfkit/standard-fonts/*" {
  const font: unknown;
  export default font;
}
