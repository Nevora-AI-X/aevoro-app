// Files bundled into the server functions as bytes (see scripts/asset-bytes.mjs).
declare module "*.wasm" {
  const bytes: Uint8Array<ArrayBuffer>;
  export default bytes;
}
declare module "*.woff" {
  /** Bytes in the server functions, an address in the browser. */
  const font: Uint8Array<ArrayBuffer> | string;
  export default font;
}

// These ship without types.
declare module "pdfkit";
declare module "pdfkit/standard-fonts/*" {
  const font: unknown;
  export default font;
}
