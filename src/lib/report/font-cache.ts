import { Font } from "@react-pdf/renderer";
import { registerFonts } from "./document";

// Working out letter shapes and spacing is most of the work in a PDF, and the library repeats it
// for the same words every time it measures, splits or draws a block. Remembering the answers keeps
// a report well inside the computing time a free server function gets. The PDF comes out the same.

type Position = Record<string, number>;
type GlyphRun = { glyphs: unknown[]; positions: Position[] };
type LoadedFont = { layout: (text: string, features?: unknown, ...rest: unknown[]) => GlyphRun; remembers?: true };
type Source = { load: () => Promise<void>; data: LoadedFont | null };

/** One line of text put together from its words. Its positions are copies: the PDF library scales them. */
function join(words: GlyphRun[]): GlyphRun {
  return Object.create(words[0], {
    glyphs: { value: words.flatMap((w) => w.glyphs), writable: true, enumerable: true },
    positions: { value: words.flatMap((w) => w.positions.map((p) => ({ ...p }))), writable: true, enumerable: true },
  });
}

const MOST = 5000; // words per font, so a long-lived server can't grow without end

function remember(font: LoadedFont) {
  if (font.remembers) return;
  const layout = font.layout.bind(font);
  const known = new Map<string, GlyphRun>();
  font.layout = (text, features, ...rest) => {
    const options = JSON.stringify([features ?? null, rest]);
    // A word keeps the space after it, so only the pull between a space and the next letter is left out.
    const words = (text.match(/[^ ]* |[^ ]+/g) ?? [text]).map((word) => {
      const key = word + options;
      let run = known.get(key);
      if (!run) {
        run = layout(word, features, ...rest);
        if (known.size >= MOST) known.clear();
        known.set(key, run);
      }
      return run;
    });
    return join(words);
  };
  font.remembers = true;
}

/** Loads the brand fonts and makes them remember their work. Call it before making a PDF. */
export async function readyFonts() {
  registerFonts();
  const families = Object.values(Font.getRegisteredFonts()) as unknown as { sources: Source[] }[];
  for (const source of families.flatMap((f) => f.sources)) {
    if (!(source.load instanceof Function)) continue;
    await source.load();
    if (source.data && typeof source.data.layout === "function") remember(source.data);
  }
}
