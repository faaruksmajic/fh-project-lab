/**
 * Company stamp and the director's signature as transparent PNGs. They are
 * served only to a signed-in session (see /api/pecati), never from public/,
 * because anyone holding them could stamp a document in the company's name.
 */
export const STAMPS = {
  "pecat": { file: "pecat.png", label: "Pečat FH Project Lab", downloadName: "FH Project Lab pecat.png" },
  "potpis": { file: "potpis.png", label: "Potpis direktora", downloadName: "Potpis.png" },
} as const;

export type StampKey = keyof typeof STAMPS;

export function isStampKey(value: string): value is StampKey {
  return Object.hasOwn(STAMPS, value);
}
