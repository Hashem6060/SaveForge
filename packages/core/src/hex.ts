// Raw byte editing, for files no format recognises.
import { bytesFromHex, encodeUtf8 } from "./bytes";
import { diffBytes } from "./diff";

/** Raw byte editing, for files no format recognises. */
export interface ByteBuffer {
  /** Edited in place: pass a copy of the file, never the original. */
  bytes: Uint8Array;
}

/** Replaces `deleteCount` bytes at `offset` with `insert`. */
export interface Splice {
  readonly offset: number;
  readonly deleteCount: number;
  readonly insert: Uint8Array;
}

/** Applies `splice` to the buffer and returns the splice that reverts it. */
export function applySplice(buffer: ByteBuffer, splice: Splice): Splice {
  const { offset, deleteCount, insert } = splice;
  const { bytes } = buffer;
  const end = offset + deleteCount;
  if (
    !Number.isInteger(offset) ||
    !Number.isInteger(deleteCount) ||
    offset < 0 ||
    deleteCount < 0
  ) {
    throw new RangeError(`Invalid splice at offset ${offset}, deleting ${deleteCount}`);
  }
  if (end > bytes.length) {
    throw new RangeError(`Splice ends at ${end}, past the ${bytes.length}-byte file`);
  }

  const removed = bytes.slice(offset, end);
  if (insert.length === deleteCount) {
    bytes.set(insert, offset);
  } else {
    const next = new Uint8Array(bytes.length - deleteCount + insert.length);
    next.set(bytes.subarray(0, offset));
    next.set(insert, offset);
    next.set(bytes.subarray(end), offset + insert.length);
    buffer.bytes = next;
  }
  return { offset, deleteCount: insert.length, insert: removed };
}

export const ROW_LENGTH = 16;

export interface HexCell {
  readonly offset: number;
  readonly hex: string;
  /** The byte as ASCII, or "." when it has no printable character. */
  readonly char: string;
  readonly changed: boolean;
}

/** Up to `count` rows of 16 bytes from `start`, marking what differs from `original`. */
export function hexRows(
  bytes: Uint8Array,
  original: Uint8Array,
  start: number,
  count: number,
): { offset: number; cells: HexCell[] }[] {
  const changes = diffBytes(original, bytes);
  const rows: { offset: number; cells: HexCell[] }[] = [];
  const end = Math.min(bytes.length, start + count * ROW_LENGTH);
  for (let offset = start; offset < end; offset += ROW_LENGTH) {
    const cells = Array.from(bytes.subarray(offset, offset + ROW_LENGTH), (byte, i) => {
      const at = offset + i;
      return {
        offset: at,
        hex: byte.toString(16).padStart(2, "0"),
        char: byte >= 0x20 && byte < 0x7f ? String.fromCharCode(byte) : ".",
        changed: changes.some((c) => at >= c.offset && at < c.offset + c.after.length),
      };
    });
    rows.push({ offset, cells });
  }
  return rows;
}

export type SearchKind = "text" | "hex" | "int32";

/** The bytes to look for: UTF-8 text, hex digits, or a little-endian 32-bit integer. */
export function searchBytes(kind: SearchKind, input: string): Uint8Array {
  if (kind === "text") return encodeUtf8(input);
  if (kind === "hex") return bytesFromHex(input);
  const number = Number(input.trim());
  if (!Number.isInteger(number) || number < -0x80000000 || number > 0xffffffff) {
    throw new Error("Enter a whole number that fits in 32 bits");
  }
  const bytes = new Uint8Array(4);
  new DataView(bytes.buffer).setInt32(0, number, true);
  return bytes;
}

/** Offset of the next match at or after `from`, wrapping around; -1 when there is none. */
export function findBytes(bytes: Uint8Array, needle: Uint8Array, from: number): number {
  const last = bytes.length - needle.length;
  if (needle.length === 0 || last < 0) return -1;
  for (let step = 0; step <= last; step++) {
    const at = (from + step) % (last + 1);
    if (needle.every((byte, i) => bytes[at + i] === byte)) return at;
  }
  return -1;
}
