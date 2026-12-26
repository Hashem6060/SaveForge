/**
 * Value tree of a parsed save. Objects are `Map`s because plain JS objects move
 * integer-like keys ("10") ahead of the others, which would reorder a save on write.
 */
export type SaveValue =
  null | boolean | number | bigint | string | Uint8Array | SaveValue[] | Map<string, SaveValue>;

export interface SaveDocument {
  /** `SaveFormat.id` of the format that parsed it, the only one that may serialize it. */
  readonly formatId: string;
  root: SaveValue;
}

export interface SaveFormat {
  /** Stable and unique, e.g. "rpgmaker-mv". */
  readonly id: string;
  /** Human label, e.g. "RPG Maker MV (.rpgsave)". */
  readonly name: string;
  /** Lowercase, with leading dot. Only ever breaks ties between equal confidences. */
  readonly extensions: readonly string[];
  /** Confidence 0-100 from magic bytes or structure; 0 means "not this format". */
  detect(bytes: Uint8Array): number;
  parse(bytes: Uint8Array): SaveDocument;
  /** For an unmodified document the result is byte-identical to the parsed input. */
  serialize(doc: SaveDocument): Uint8Array;
  fixChecksums?(bytes: Uint8Array): Uint8Array;
}
