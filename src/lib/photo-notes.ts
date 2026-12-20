// What the AI noticed about the photo itself (light, make-up, filters, focus). These notes
// explain the limits of each set of AI observations, and stop unfair comparisons.

export type PhotoNotes = {
  lighting?: "even" | "uneven" | "dim" | "harsh";
  makeup?: "none_seen" | "light" | "heavy" | "unsure";
  filter_or_retouching?: "none_seen" | "possible" | "likely";
  focus?: "sharp" | "soft";
};

const ALLOWED: { [K in keyof PhotoNotes]-?: readonly NonNullable<PhotoNotes[K]>[] } = {
  lighting: ["even", "uneven", "dim", "harsh"],
  makeup: ["none_seen", "light", "heavy", "unsure"],
  filter_or_retouching: ["none_seen", "possible", "likely"],
  focus: ["sharp", "soft"],
};

/** Reads the notes stored with an assessment's engine result, keeping only known values. */
export function photoNotesFrom(providerResult: unknown): PhotoNotes | null {
  const photo = (providerResult as { photo?: Record<string, unknown> } | null)?.photo;
  if (!photo || typeof photo !== "object") return null;
  const notes: Record<string, string> = {};
  for (const [key, values] of Object.entries(ALLOWED)) {
    const value = photo[key];
    if (typeof value === "string" && (values as readonly string[]).includes(value)) notes[key] = value;
  }
  return Object.keys(notes).length ? (notes as PhotoNotes) : null;
}

/** Plain sentences about anything in the photo that limits what it can show. */
export function photoCautions(n: PhotoNotes | null): string[] {
  if (!n) return [];
  const out: string[] = [];
  if (n.lighting === "uneven") out.push("The light was uneven across the face, which can change how some signs look.");
  if (n.lighting === "dim") out.push("The light was dim, so fine detail may be hard to see.");
  if (n.lighting === "harsh") out.push("The light was harsh, which can add shine and shadows.");
  if (n.makeup === "light") out.push("Light make-up may soften or hide some signs.");
  if (n.makeup === "heavy") out.push("Make-up may hide many signs, so this photo says less about the skin.");
  if (n.filter_or_retouching === "possible") out.push("The photo may be filtered or retouched, which smooths skin detail.");
  if (n.filter_or_retouching === "likely") out.push("The photo looks filtered or retouched, which hides skin detail.");
  if (n.focus === "soft") out.push("The photo was slightly soft, so fine detail may be missed.");
  return out;
}

/** Heavy make-up or a filter makes a photo unfair to compare with another. */
export function notesBlockComparison(n: PhotoNotes | null) {
  return n?.makeup === "heavy" || n?.filter_or_retouching === "likely";
}
