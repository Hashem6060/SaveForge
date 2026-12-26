// How values are shown to, and read back from, a person editing them.
import { bytesFromHex, encodeUtf8, printableText, toHex } from "./bytes";
import { parseJson } from "./formats/json-syntax";
import type { SaveValue } from "./formats/save-format";

export type Kind = "number" | "text" | "boolean" | "empty" | "binary" | "list" | "object";

export function kindOf(value: SaveValue): Kind {
  if (value === null) return "empty";
  if (typeof value === "boolean") return "boolean";
  if (typeof value === "string") return "text";
  if (value instanceof Uint8Array) return "binary";
  if (Array.isArray(value)) return "list";
  return value instanceof Map ? "object" : "number";
}

/** The editable text of a scalar. Binary data shows as text if it is text, else as hex. */
export function valueToText(value: SaveValue): string {
  if (value instanceof Uint8Array) return printableText(value) ?? toHex(value);
  return Object.is(value, -0) ? "-0" : String(value);
}

/** Reads `input` as the same type as `current`. Errors are worded for the person typing. */
export function textToValue(input: string, current: SaveValue): SaveValue {
  if (typeof current === "string") return input;
  const trimmed = input.trim();
  const whole = /^-?\d+$/.test(trimmed);

  if (typeof current === "boolean") {
    const word = trimmed.toLowerCase();
    if (word !== "true" && word !== "false") throw new Error("Enter true or false");
    return word === "true";
  }
  if (typeof current === "bigint") {
    if (!whole) throw new Error("Enter a whole number");
    return BigInt(trimmed);
  }
  if (typeof current === "number") {
    const number = Number(trimmed);
    if (trimmed === "" || !Number.isFinite(number)) throw new Error("Enter a number");
    return whole && !Number.isSafeInteger(number) ? BigInt(trimmed) : number;
  }
  if (current instanceof Uint8Array) {
    return printableText(current) === undefined ? bytesFromHex(input) : encodeUtf8(input);
  }
  if (current === null) {
    if (trimmed === "" || trimmed === "null") return null;
    // `bigint` keeps a whole number an integer where the format tells them apart.
    if (whole) return BigInt(trimmed);
    try {
      return parseJson(trimmed).value;
    } catch {
      return input;
    }
  }
  return parseJson(input).value;
}
