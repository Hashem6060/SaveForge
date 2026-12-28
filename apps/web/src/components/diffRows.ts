// The differences between two states of a save, as text a person can read.
import { diffBytes, diffValues, kindOf, type SaveValue, toHex, valueToText } from "@saveforge/core";

export interface Row {
  readonly where: string;
  /** Undefined when only the second has it. */
  readonly before: string | undefined;
  /** Undefined when only the first has it. */
  readonly after: string | undefined;
}

function preview(value: SaveValue): string {
  if (value instanceof Map) return `object · ${value.size}`;
  if (Array.isArray(value)) return `list · ${value.length}`;
  const text = valueToText(value);
  const quoted = kindOf(value) === "text" ? `“${text}”` : text;
  return quoted.length > 200 ? `${quoted.slice(0, 200)}…` : quoted;
}

export function valueRows(before: SaveValue, after: SaveValue): Row[] {
  return diffValues(before, after).map((change) => ({
    where: change.path.join(" › ") || "Whole file",
    before: change.before === undefined ? undefined : preview(change.before),
    after: change.after === undefined ? undefined : preview(change.after),
  }));
}

export function byteRows(before: Uint8Array, after: Uint8Array): Row[] {
  return diffBytes(before, after).map((change) => ({
    where: `offset 0x${change.offset.toString(16)}`,
    before: change.before.length > 0 ? toHex(change.before, 32) : undefined,
    after: change.after.length > 0 ? toHex(change.after, 32) : undefined,
  }));
}

/** Unique within one list of rows: a removal and an addition can share a path. */
export function rowKey(row: Row): string {
  return `${row.where}:${row.before === undefined}:${row.after === undefined}`;
}
