// One open save, edited either as fields or as raw bytes.
import { applyEdit, type Edit } from "./edit";
import type { FormatRegistry } from "./formats/registry";
import type { SaveDocument, SaveFormat } from "./formats/save-format";
import { applySplice, type ByteBuffer, type Splice } from "./hex";
import { History } from "./history";

export type Session =
  | {
      readonly kind: "fields";
      /** The bytes this session started from. */
      readonly source: Uint8Array;
      readonly format: SaveFormat;
      readonly doc: SaveDocument;
      readonly history: History<Edit>;
    }
  | {
      readonly kind: "hex";
      readonly source: Uint8Array;
      readonly buffer: ByteBuffer;
      readonly history: History<Splice>;
    };

export function fieldSession(format: SaveFormat, bytes: Uint8Array): Session {
  const doc = format.parse(bytes);
  const history = new History<Edit>((edit) => applyEdit(doc, edit));
  return { kind: "fields", source: bytes, format, doc, history };
}

export function hexSession(bytes: Uint8Array): Session {
  const buffer = { bytes: bytes.slice() };
  const history = new History<Splice>((splice) => applySplice(buffer, splice));
  return { kind: "hex", source: bytes, buffer, history };
}

export interface Opened {
  readonly session: Session;
  /** Every format that recognises the file, best first. */
  readonly candidates: SaveFormat[];
  /** Why the file opened as raw bytes. */
  readonly notice?: string;
}

export function openSave(registry: FormatRegistry, bytes: Uint8Array, fileName: string): Opened {
  const candidates = registry.detect(bytes, fileName).map((detection) => detection.format);
  const [best] = candidates;
  if (!best) {
    const notice = "No format recognised this file, so it is open as raw bytes.";
    return { session: hexSession(bytes), candidates, notice };
  }
  try {
    return { session: fieldSession(best, bytes), candidates };
  } catch (error) {
    const notice = `${best.name} could not read this file: ${(error as Error).message}`;
    return { session: hexSession(bytes), candidates, notice };
  }
}

/** The file as it would be saved now. Throws if the edits cannot be written faithfully. */
export function sessionBytes(session: Session): Uint8Array {
  return session.kind === "hex" ? session.buffer.bytes : session.format.serialize(session.doc);
}
