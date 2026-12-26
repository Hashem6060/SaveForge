// LZString-compressed Base64 text, as written by SugarCube (Twine) and other JavaScript games.
// Format notes: docs/formats/lzstring.md
import LZString from "lz-string";
import { decodeUtf8, encodeUtf8 } from "../bytes";
import type { Codec } from "./wrapped";

const BASE64 = /^[A-Za-z0-9+/]+={0,3}$/;

/** LZString before 1.4 (SugarCube up to 2.36) Base64-encodes its 16-bit output words. */
function legacyBase64(text: string): string {
  const words = LZString.compress(text);
  let binary = "";
  for (let i = 0; i < words.length; i++) {
    const word = words.charCodeAt(i);
    binary += String.fromCharCode(word >> 8, word & 0xff);
  }
  return btoa(binary);
}

export const lzStringCodec: Codec = {
  id: "lzstring",
  name: "LZString",
  extensions: [],

  decode(bytes) {
    let body: string;
    try {
      body = decodeUtf8(bytes).trim();
    } catch {
      return null;
    }
    if (!BASE64.test(body)) return null;
    const text = LZString.decompressFromBase64(body);
    // Lone surrogates would not survive the trip through UTF-8.
    return text?.isWellFormed() ? encodeUtf8(text) : null;
  },

  // Writes the same LZString variant and surrounding whitespace as the original.
  encode(payload, original) {
    const source = decodeUtf8(original);
    const body = source.trim();
    const previous = LZString.decompressFromBase64(body);
    const legacy = LZString.compressToBase64(previous) !== body && legacyBase64(previous) === body;
    const text = decodeUtf8(payload);
    const encoded = legacy ? legacyBase64(text) : LZString.compressToBase64(text);
    return encodeUtf8(source.replace(body, encoded));
  },
};
