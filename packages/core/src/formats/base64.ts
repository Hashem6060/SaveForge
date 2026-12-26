// Base64 files and pasted save codes. Format notes: docs/formats/base64.md
import { decodeUtf8, encodeUtf8 } from "../bytes";
import type { Codec } from "./wrapped";

const ALPHABET = /^(?:[A-Za-z0-9+/]+|[A-Za-z0-9_-]+)={0,2}$/;

/** The text split into surrounding whitespace and Base64 body, or null if it is not Base64. */
function read(bytes: Uint8Array) {
  let text: string;
  try {
    text = decodeUtf8(bytes);
  } catch {
    return null;
  }
  const body = text.trim();
  const compact = body.replace(/\r?\n/g, "");
  if (compact.length < 8 || !ALPHABET.test(compact)) return null;
  if (compact.endsWith("=") ? compact.length % 4 !== 0 : compact.length % 4 === 1) return null;
  return {
    body,
    compact,
    leading: text.slice(0, text.length - text.trimStart().length),
    trailing: text.slice(text.trimEnd().length),
  };
}

export const base64Codec: Codec = {
  id: "base64",
  name: "Base64",
  extensions: [],

  decode(bytes) {
    const parts = read(bytes);
    if (!parts) return null;
    const binary = atob(parts.compact.replaceAll("-", "+").replaceAll("_", "/"));
    const payload = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) payload[i] = binary.charCodeAt(i);
    return payload;
  },

  // Keeps the original's alphabet, padding, line wrapping and surrounding whitespace.
  encode(payload, original) {
    const parts = read(original);
    if (!parts) throw new Error("Not Base64 data");
    const { body, compact, leading, trailing } = parts;

    let binary = "";
    for (let i = 0; i < payload.length; i += 0x8000) {
      binary += String.fromCharCode(...payload.subarray(i, i + 0x8000));
    }
    let encoded = btoa(binary);

    const urlSafe = /[-_]/.test(compact);
    if (urlSafe) encoded = encoded.replaceAll("+", "-").replaceAll("/", "_");
    const padded = compact.endsWith("=") || (!urlSafe && compact.length % 4 === 0);
    if (!padded) encoded = encoded.replace(/=+$/, "");

    const newline = /\r?\n/.exec(body);
    if (newline) {
      const lines = encoded.match(new RegExp(`.{1,${newline.index}}`, "g")) ?? [];
      encoded = lines.join(newline[0]);
    }
    return encodeUtf8(leading + encoded + trailing);
  },
};
