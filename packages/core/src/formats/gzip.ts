// Format notes: docs/formats/gzip.md
import { Gunzip, gzipSync } from "fflate";
import { crc32 } from "../checksums";
import type { Codec } from "./wrapped";

/** Header length including the optional extra, name, comment and header-CRC fields. */
function headerLength(bytes: Uint8Array): number {
  const flags = bytes[3] as number;
  let length = 10;
  if (flags & 4) length += 2 + (bytes[10] as number) + ((bytes[11] as number) << 8);
  for (let strings = ((flags >> 3) & 1) + ((flags >> 4) & 1); strings > 0; strings--) {
    const end = bytes.indexOf(0, length);
    length = end + 1;
  }
  return length + (flags & 2);
}

export const gzipCodec: Codec = {
  id: "gzip",
  name: "gzip",
  extensions: [".gz"],

  decode(bytes) {
    if (bytes.length < 18 || bytes[0] !== 0x1f || bytes[1] !== 0x8b || bytes[2] !== 8) return null;
    const chunks: Uint8Array[] = [];
    let members = 1;
    try {
      // The streaming reader reports further members; `gunzipSync` silently drops them.
      const reader = new Gunzip((chunk) => chunks.push(chunk));
      reader.onmember = () => members++;
      reader.push(bytes, true);
    } catch {
      return null;
    }
    if (members > 1) return null;

    const payload = new Uint8Array(chunks.reduce((total, chunk) => total + chunk.length, 0));
    let offset = 0;
    for (const chunk of chunks) {
      payload.set(chunk, offset);
      offset += chunk.length;
    }
    // fflate verifies neither the checksum nor the length.
    const trailer = new DataView(bytes.buffer, bytes.byteOffset + bytes.length - 8, 8);
    const intact =
      trailer.getUint32(0, true) === crc32(payload) &&
      trailer.getUint32(4, true) === payload.length;
    return intact ? payload : null;
  },

  // Keeps the original header (timestamp, file name, OS byte) and compression level hint.
  encode(payload, original) {
    const header = original.subarray(0, headerLength(original));
    const level = original[8] === 2 ? 9 : original[8] === 4 ? 1 : 6;
    const body = gzipSync(payload, { level }).subarray(10);
    const bytes = new Uint8Array(header.length + body.length);
    bytes.set(header);
    bytes.set(body, header.length);
    return bytes;
  },
};
