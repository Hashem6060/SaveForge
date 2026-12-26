// JSON with source positions, so that saving rewrites only what was edited: whitespace,
// escapes, number spelling and integers beyond 2^53 survive untouched.
// Format notes: docs/formats/json.md
import { alignItems, equalValues } from "../diff";
import type { SaveValue } from "./save-format";

export interface JsonNode {
  readonly start: number;
  readonly end: number;
  readonly value: SaveValue;
  /** Entries of an object or array, in file order. */
  readonly children: readonly JsonChild[];
}

interface JsonChild {
  /** Start of the key in an object, of the value in an array. */
  readonly from: number;
  readonly keyEnd: number;
  readonly key: string | number;
  readonly node: JsonNode;
}

const WHITESPACE = /[ \t\n\r]*/y;
const NUMBER = /-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/y;
const LITERALS = [
  ["true", true],
  ["false", false],
  ["null", null],
] as const;

/** Strict RFC 8259, except that a leading BOM is skipped. Duplicate keys are rejected. */
export function parseJson(text: string): JsonNode {
  let pos = text.startsWith("\uFEFF") ? 1 : 0;

  function fail(): never {
    throw new SyntaxError(`Invalid JSON at character ${pos}`);
  }

  function skipWhitespace(): void {
    WHITESPACE.lastIndex = pos;
    WHITESPACE.exec(text);
    pos = WHITESPACE.lastIndex;
  }

  function string(): string {
    let close = pos;
    let escaped: boolean;
    do {
      close = text.indexOf('"', close + 1);
      if (close < 0) fail();
      let backslashes = 0;
      while (text[close - 1 - backslashes] === "\\") backslashes++;
      escaped = backslashes % 2 === 1;
    } while (escaped);
    // JSON.parse rejects bad escapes and raw control characters.
    const value = JSON.parse(text.slice(pos, close + 1)) as string;
    pos = close + 1;
    return value;
  }

  function container(start: number): JsonNode {
    const isObject = text[start] === "{";
    const closer = isObject ? "}" : "]";
    const object = new Map<string, SaveValue>();
    const array: SaveValue[] = [];
    const children: JsonChild[] = [];
    pos++;
    skipWhitespace();
    while (text[pos] !== closer) {
      if (children.length > 0) {
        if (text[pos] !== ",") fail();
        pos++;
        skipWhitespace();
      }
      const from = pos;
      let key: string | number = children.length;
      let keyEnd = from;
      if (isObject) {
        if (text[pos] !== '"') fail();
        key = string();
        keyEnd = pos;
        if (object.has(key)) fail();
        skipWhitespace();
        if (text[pos] !== ":") fail();
        pos++;
        skipWhitespace();
      }
      const node = parseValue();
      if (typeof key === "string") object.set(key, node.value);
      else array.push(node.value);
      children.push({ from, keyEnd, key, node });
      skipWhitespace();
    }
    pos++;
    return { start, end: pos, value: isObject ? object : array, children };
  }

  function parseValue(): JsonNode {
    const start = pos;
    const first = text[pos];
    if (first === "{" || first === "[") return container(start);
    if (first === '"') {
      const value = string();
      return { start, end: pos, value, children: [] };
    }
    for (const [word, value] of LITERALS) {
      if (text.startsWith(word, pos)) {
        pos += word.length;
        return { start, end: pos, value, children: [] };
      }
    }
    NUMBER.lastIndex = pos;
    const raw = NUMBER.exec(text)?.[0] ?? fail();
    pos = NUMBER.lastIndex;
    const number = Number(raw);
    const exact = /[.eE]/.test(raw) || Number.isSafeInteger(number);
    return { start, end: pos, value: exact ? number : BigInt(raw), children: [] };
  }

  skipWhitespace();
  const root = parseValue();
  skipWhitespace();
  if (pos !== text.length) fail();
  return root;
}

/** JSON for values that have no original text: compact, or indented when `pad` is given. */
export function formatJson(value: SaveValue, pad?: string): string {
  if (value instanceof Map || Array.isArray(value)) {
    const inner = pad === undefined ? undefined : `${pad}  `;
    const colon = pad === undefined ? ":" : ": ";
    const items =
      value instanceof Map
        ? [...value].map(
            ([key, item]) => `${JSON.stringify(key)}${colon}${formatJson(item, inner)}`,
          )
        : value.map((item) => formatJson(item, inner));
    const [open, close] = value instanceof Map ? ["{", "}"] : ["[", "]"];
    if (inner === undefined || items.length === 0) return `${open}${items.join(",")}${close}`;
    return `${open}\n${inner}${items.join(`,\n${inner}`)}\n${pad}${close}`;
  }
  if (value instanceof Uint8Array) throw new Error("JSON cannot store binary data");
  if (typeof value === "bigint") return value.toString();
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error(`JSON cannot store ${value}`);
    return Object.is(value, -0) ? "-0" : String(value);
  }
  return JSON.stringify(value);
}

/** Text for `value` in place of `node`, reusing the original text of everything unchanged. */
export function printJson(text: string, node: JsonNode, value: SaveValue): string {
  const original = text.slice(node.start, node.end);
  if (equalValues(node.value, value)) return original;

  const isObject = value instanceof Map && node.value instanceof Map;
  if (!isObject && !(Array.isArray(value) && Array.isArray(node.value))) {
    const written = formatJson(value);
    // Keep a float a float: some games reject "2" where they wrote "2.0".
    const wasFloat = typeof node.value === "number" && /[.eE]/.test(original);
    return wasFloat && typeof value === "number" && !/[.eE]/.test(written)
      ? `${written}.0`
      : written;
  }

  const { children } = node;
  let entries: (readonly [string | number, SaveValue, JsonChild | undefined])[];
  if (value instanceof Map) {
    const byKey = new Map(children.map((child) => [child.key, child]));
    entries = [...value].map(([key, item]) => [key, item, byKey.get(key)]);
  } else {
    const items = value as SaveValue[];
    const partners = alignItems(node.value as SaveValue[], items);
    entries = items.map((item, i) => {
      const partner = partners[i];
      return [i, item, partner === undefined ? undefined : children[partner]];
    });
  }

  const [open, close] = value instanceof Map ? ["{", "}"] : ["[", "]"];
  if (entries.length === 0) return `${open}${close}`;

  const first = children[0];
  const last = children.at(-1);
  const prefix = first ? text.slice(node.start + 1, first.from) : "";
  const suffix = last ? text.slice(last.node.end, node.end - 1) : "";

  let out = `${open}${prefix}`;
  entries.forEach(([key, item, child], i) => {
    if (i > 0) {
      const at = Math.min(i, children.length - 1);
      const previous = children[at - 1];
      const next = children[at];
      out += previous && next ? text.slice(previous.node.end, next.from) : `,${prefix}`;
    }
    if (child) {
      out += text.slice(child.from, child.node.start) + printJson(text, child.node, item);
    } else {
      if (typeof key === "string") {
        const colon = first ? text.slice(first.keyEnd, first.node.start) : ":";
        out += JSON.stringify(key) + colon;
      }
      out += formatJson(item);
    }
  });
  return `${out}${suffix}${close}`;
}

/** `text` with its JSON changed to hold `value`, keeping the layout of unchanged parts. */
export function rewriteJson(text: string, value: SaveValue): string {
  const tree = parseJson(text);
  return text.slice(0, tree.start) + printJson(text, tree, value) + text.slice(tree.end);
}

/** The tree inside a string holding a JSON object or array, or undefined for other strings. */
export function expandJson(text: string): SaveValue | undefined {
  const first = /\S/.exec(text)?.[0];
  if (first !== "{" && first !== "[") return undefined;
  try {
    return parseJson(text).value;
  } catch {
    return undefined;
  }
}
