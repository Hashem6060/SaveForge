import { equalBytes } from "./bytes";
import type { Path } from "./edit";
import { expandJson } from "./formats/json-syntax";
import type { SaveValue } from "./formats/save-format";

/** Deep equality. Map entry order counts, because it is file order. */
export function equalValues(a: SaveValue, b: SaveValue): boolean {
  if (Object.is(a, b)) return true;
  if (a instanceof Uint8Array) return b instanceof Uint8Array && equalBytes(a, b);
  if (Array.isArray(a)) {
    return (
      Array.isArray(b) &&
      a.length === b.length &&
      a.every((item, i) => equalValues(item, b[i] as SaveValue))
    );
  }
  if (a instanceof Map) {
    if (!(b instanceof Map) || a.size !== b.size) return false;
    const others = b.entries();
    for (const [key, value] of a) {
      const [otherKey, otherValue] = others.next().value as [string, SaveValue];
      if (key !== otherKey || !equalValues(value, otherValue)) return false;
    }
    return true;
  }
  return false;
}

/**
 * For each item of `after`, the index in `before` it corresponds to. Unchanged items at
 * both ends keep their partner, so one insertion or removal does not shift every later item.
 */
export function alignItems(before: SaveValue[], after: SaveValue[]): (number | undefined)[] {
  const limit = Math.min(before.length, after.length);
  const shift = before.length - after.length;
  let lead = 0;
  while (lead < limit && equalValues(before[lead] as SaveValue, after[lead] as SaveValue)) lead++;
  let tail = 0;
  while (
    tail < limit - lead &&
    equalValues(
      before[before.length - 1 - tail] as SaveValue,
      after[after.length - 1 - tail] as SaveValue,
    )
  ) {
    tail++;
  }
  return after.map((_, i) => {
    if (i >= after.length - tail) return i + shift;
    return i < before.length - tail ? i : undefined;
  });
}

/** `before` is absent for an addition, `after` for a removal. */
export interface Change {
  /** Indexes `before` for a removal, `after` otherwise. */
  readonly path: Path;
  readonly before?: SaveValue;
  readonly after?: SaveValue;
}

export function diffValues(before: SaveValue, after: SaveValue): Change[] {
  const changes: Change[] = [];

  function walk(a: SaveValue, b: SaveValue, path: Path): void {
    if (a instanceof Map && b instanceof Map) {
      for (const [key, value] of a) {
        const other = b.get(key);
        if (other === undefined) changes.push({ path: [...path, key], before: value });
        else walk(value, other, [...path, key]);
      }
      for (const [key, value] of b) {
        if (!a.has(key)) changes.push({ path: [...path, key], after: value });
      }
    } else if (Array.isArray(a) && Array.isArray(b)) {
      const partners = alignItems(a, b);
      const kept = new Set(partners);
      a.forEach((value, i) => {
        if (!kept.has(i)) changes.push({ path: [...path, i], before: value });
      });
      b.forEach((value, i) => {
        const partner = partners[i];
        if (partner === undefined) changes.push({ path: [...path, i], after: value });
        else walk(a[partner] as SaveValue, value, [...path, i]);
      });
    } else if (!equalValues(a, b)) {
      // Report what changed inside a JSON string rather than two walls of text.
      const before = typeof a === "string" ? expandJson(a) : undefined;
      const after = typeof b === "string" ? expandJson(b) : undefined;
      const count = changes.length;
      if (before !== undefined && after !== undefined) walk(before, after, path);
      if (changes.length === count) changes.push({ path, before: a, after: b });
    }
  }

  walk(before, after, []);
  return changes;
}

export interface ByteChange {
  readonly offset: number;
  readonly before: Uint8Array;
  readonly after: Uint8Array;
}

/**
 * Differing runs when the length is unchanged. Otherwise one run spanning from the first
 * to the last difference. The returned arrays are views into the inputs.
 */
export function diffBytes(before: Uint8Array, after: Uint8Array): ByteChange[] {
  const changes: ByteChange[] = [];
  const limit = Math.min(before.length, after.length);
  if (before.length === after.length) {
    for (let i = 0; i < limit; i++) {
      if (before[i] === after[i]) continue;
      const offset = i;
      while (i < limit && before[i] !== after[i]) i++;
      changes.push({
        offset,
        before: before.subarray(offset, i),
        after: after.subarray(offset, i),
      });
    }
    return changes;
  }
  let lead = 0;
  while (lead < limit && before[lead] === after[lead]) lead++;
  let tail = 0;
  while (
    tail < limit - lead &&
    before[before.length - 1 - tail] === after[after.length - 1 - tail]
  ) {
    tail++;
  }
  changes.push({
    offset: lead,
    before: before.subarray(lead, before.length - tail),
    after: after.subarray(lead, after.length - tail),
  });
  return changes;
}
