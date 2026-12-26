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
