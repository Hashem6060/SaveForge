import { equalBytes } from "../bytes";
import type { SaveFormat } from "./save-format";

/** A reversible encoding around another format, e.g. Base64 or gzip. */
export interface Codec {
  readonly id: string;
  readonly name: string;
  readonly extensions: readonly string[];
  /** The payload, or null when `bytes` are not in this encoding. */
  decode(bytes: Uint8Array): Uint8Array | null;
  /** Encodes `payload` in the style of `original`. */
  encode(payload: Uint8Array, original: Uint8Array): Uint8Array;
}

export function wrapped(codec: Codec, inner: SaveFormat): SaveFormat {
  const id = `${codec.id}-${inner.id}`;

  function open(bytes: Uint8Array): Uint8Array {
    const payload = codec.decode(bytes);
    if (!payload) throw new Error(`Not ${codec.name} data`);
    return payload;
  }

  return {
    id,
    name: `${codec.name} ${inner.name}`,
    extensions: codec.extensions,

    detect(bytes) {
      const payload = codec.decode(bytes);
      const confidence = payload ? inner.detect(payload) : 0;
      // Decoding successfully is extra evidence on top of the payload's own.
      return confidence && Math.min(100, confidence + 5);
    },

    parse(bytes) {
      return { formatId: id, source: bytes, root: inner.parse(open(bytes)).root };
    },

    serialize(doc) {
      const payload = open(doc.source);
      const edited = inner.serialize({ formatId: inner.id, source: payload, root: doc.root });
      return equalBytes(edited, payload) ? doc.source : codec.encode(edited, doc.source);
    },
  };
}
