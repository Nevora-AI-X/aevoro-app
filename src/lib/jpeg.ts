import "server-only";
import decodeJpeg,{ init as initDecoder } from "@jsquash/jpeg/decode.js";
import encodeJpeg,{ init as initEncoder } from "@jsquash/jpeg/encode.js";
import decoderWasm from "@jsquash/jpeg/codec/dec/mozjpeg_dec.wasm";
import encoderWasm from "@jsquash/jpeg/codec/enc/mozjpeg_enc.wasm";

// Photo work in WebAssembly: Supabase Edge Functions can't run native image libraries.

/** Pixels, four bytes each (red, green, blue, unused). */
export type Pixels = { data: Uint8ClampedArray<ArrayBuffer>; width: number; height: number };

let ready: Promise<void> | undefined;
const codecs = () =>
  (ready ??= (async () => {
    await initDecoder(await WebAssembly.compile(decoderWasm));
    await initEncoder(await WebAssembly.compile(encoderWasm));
  })());

/** Width and height from the file's own header, read before any pixels are unpacked. Null when it is not a JPEG. */
export function jpegSize(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  for (let i = 2; i + 9 < bytes.length; ) {
    if (bytes[i] !== 0xff) return null;
    const marker = bytes[i + 1];
    if (marker === 0xff) {
      i++;
      continue;
    }
    // SOF0 to SOF15 carry the size. C4, C8 and CC in that range are other kinds of segment.
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { height: (bytes[i + 5] << 8) | bytes[i + 6], width: (bytes[i + 7] << 8) | bytes[i + 8] };
    }
    i += 2 + ((bytes[i + 2] << 8) | bytes[i + 3]);
  }
  return null;
}

/** Unpacks a JPEG, turned upright. */
export async function readJpeg(bytes: Uint8Array): Promise<Pixels> {
  await codecs();
  const { data, width, height } = await decodeJpeg(new Uint8Array(bytes).buffer, { preserveOrientation: true });
  return { data: data as Pixels["data"], width, height };
}

/** Packs pixels as a new JPEG. Only the picture is written, so nothing from the original file's metadata remains. */
export async function writeJpeg(pixels: Pixels, quality: number): Promise<Uint8Array<ArrayBuffer>> {
  await codecs();
  // A plain JPEG: the encoder's progressive kind looks the same and is 6% smaller, but takes twice the computing.
  return new Uint8Array(await encodeJpeg(pixels as ImageData, { quality, baseline: true, progressive: false }));
}

/** Cuts out a rectangle and, if it is larger than allowed, shrinks it by averaging the pixels each new one covers. */
export function cropAndShrink(
  src: Pixels,
  box: { left: number; top: number; width: number; height: number },
  max: { width: number; height: number },
): Pixels {
  const scale = Math.min(1, max.width / box.width, max.height / box.height);
  const width = Math.max(1, Math.round(box.width * scale));
  const height = Math.max(1, Math.round(box.height * scale));
  const stepX = box.width / width;
  const stepY = box.height / height;
  const out = new Uint8ClampedArray(width * height * 4);

  // Across first, then down: each pass weighs a source pixel by how much of it the new pixel covers.
  const across = new Float32Array(width * box.height * 3);
  for (let x = 0; x < width; x++) {
    const from = x * stepX;
    const to = from + stepX;
    for (let sx = Math.floor(from); sx < Math.min(box.width, Math.ceil(to - 1e-6)); sx++) {
      const weight = (Math.min(to, sx + 1) - Math.max(from, sx)) / stepX;
      for (let y = 0; y < box.height; y++) {
        const s = ((box.top + y) * src.width + box.left + sx) * 4;
        const d = (y * width + x) * 3;
        across[d] += src.data[s] * weight;
        across[d + 1] += src.data[s + 1] * weight;
        across[d + 2] += src.data[s + 2] * weight;
      }
    }
  }
  const row = new Float32Array(width * 3);
  for (let y = 0; y < height; y++) {
    const from = y * stepY;
    const to = from + stepY;
    row.fill(0);
    for (let sy = Math.floor(from); sy < Math.min(box.height, Math.ceil(to - 1e-6)); sy++) {
      const weight = (Math.min(to, sy + 1) - Math.max(from, sy)) / stepY;
      const start = sy * width * 3;
      for (let i = 0; i < row.length; i++) row[i] += across[start + i] * weight;
    }
    for (let x = 0; x < width; x++) {
      const d = (y * width + x) * 4;
      out[d] = row[x * 3];
      out[d + 1] = row[x * 3 + 1];
      out[d + 2] = row[x * 3 + 2];
      out[d + 3] = 255;
    }
  }
  return { data: out, width, height };
}

/** Average brightness (0 to 255), and sharpness as the spread of an edge filter over the grey picture. */
export function lightAndSharpness({ data, width, height }: Pixels) {
  const grey = new Float32Array(width * height);
  let total = 0;
  for (let i = 0; i < grey.length; i++) {
    grey[i] = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
    total += grey[i];
  }
  let sum = 0;
  let squares = 0;
  let n = 0;
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const edge = (grey[i - 1] + grey[i + 1] + grey[i - width] + grey[i + width] - 4 * grey[i]) / 9;
      sum += edge;
      squares += edge * edge;
      n++;
    }
  }
  return { brightness: total / grey.length, sharpness: n ? Math.sqrt(Math.max(0, squares / n - (sum / n) ** 2)) : 0 };
}
