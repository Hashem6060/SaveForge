import type { Path } from "./edit";
import { expandJson } from "./formats/json-syntax";
import type { SaveValue } from "./formats/save-format";
import { type Kind, kindOf, valueToText } from "./values";

export interface Leaf {
  readonly path: Path;
  readonly value: SaveValue;
}

/** Every scalar in the tree, including those inside strings that hold JSON. */
export function* leaves(value: SaveValue, path: Path = []): Generator<Leaf> {
  const inner = typeof value === "string" ? expandJson(value) : value;
  if (inner instanceof Map) {
    for (const [key, item] of inner) yield* leaves(item, [...path, key]);
  } else if (Array.isArray(inner)) {
    for (const [index, item] of inner.entries()) yield* leaves(item, [...path, index]);
  } else {
    yield { path, value };
  }
}

/**
 * Scalars whose path or text contains `query` (ignoring case), optionally of one kind.
 * Paths in `keep` (as `JSON.stringify(path)`) are included whether or not they still match,
 * so a value does not vanish from a result list by being edited.
 */
export function findValues(
  root: SaveValue,
  query: string,
  kind?: Kind,
  keep?: ReadonlySet<string>,
): Leaf[] {
  const needle = query.trim().toLowerCase();
  const found: Leaf[] = [];
  for (const leaf of leaves(root)) {
    if (!(keep?.size && keep.has(JSON.stringify(leaf.path)))) {
      if (kind && kindOf(leaf.value) !== kind) continue;
      if (
        needle &&
        !leaf.path.join(".").toLowerCase().includes(needle) &&
        !valueToText(leaf.value).toLowerCase().includes(needle)
      ) {
        continue;
      }
    }
    found.push(leaf);
  }
  return found;
}
