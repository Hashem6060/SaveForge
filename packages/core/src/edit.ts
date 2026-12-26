import { expandJson, rewriteJson } from "./formats/json-syntax";
import type { SaveDocument, SaveValue } from "./formats/save-format";

export type Path = readonly (string | number)[];

/**
 * `set` replaces an existing value, `add` inserts a list item or a new key (at position
 * `index`, default last), `remove` deletes one. The document takes ownership of `value`.
 */
export type Edit =
  | { readonly op: "set"; readonly path: Path; readonly value: SaveValue }
  | { readonly op: "add"; readonly path: Path; readonly value: SaveValue; readonly index?: number }
  | { readonly op: "remove"; readonly path: Path };

/**
 * Applies `edit` to the document in place and returns the edit that reverts it. A path may
 * continue into a string that holds JSON; the string is then rewritten as a whole.
 */
export function applyEdit(doc: SaveDocument, edit: Edit): Edit {
  const { op, path } = edit;
  const key = path.at(-1);

  if (key === undefined) {
    if (op !== "set") throw new Error(`Cannot ${op} the document root`);
    const previous = doc.root;
    doc.root = edit.value;
    return { op: "set", path, value: previous };
  }

  let parent: SaveValue | undefined = doc.root;
  for (const [depth, step] of path.entries()) {
    if (typeof parent === "string") {
      const inner = expandJson(parent);
      if (inner === undefined) break;
      const nested: SaveDocument = { ...doc, root: inner };
      applyEdit(nested, { ...edit, path: path.slice(depth) });
      const value = rewriteJson(parent, nested.root);
      return applyEdit(doc, { op: "set", path: path.slice(0, depth), value });
    }
    if (depth === path.length - 1) break;
    if (parent instanceof Map && typeof step === "string") parent = parent.get(step);
    else if (Array.isArray(parent) && typeof step === "number") parent = parent[step];
    else parent = undefined;
  }

  if (Array.isArray(parent) && typeof key === "number" && Number.isInteger(key) && key >= 0) {
    if (op === "add" && key <= parent.length) {
      parent.splice(key, 0, edit.value);
      return { op: "remove", path };
    }
    if (op !== "add" && key < parent.length) {
      const previous = parent[key] as SaveValue;
      if (op === "set") {
        parent[key] = edit.value;
        return { op: "set", path, value: previous };
      }
      parent.splice(key, 1);
      return { op: "add", path, value: previous };
    }
  }

  if (parent instanceof Map && typeof key === "string") {
    const previous = parent.get(key);
    if (op === "add" && previous === undefined) {
      if (edit.index === undefined) {
        parent.set(key, edit.value);
      } else {
        const entries = [...parent];
        entries.splice(edit.index, 0, [key, edit.value]);
        parent.clear();
        for (const [name, value] of entries) parent.set(name, value);
      }
      return { op: "remove", path };
    }
    if (op === "set" && previous !== undefined) {
      parent.set(key, edit.value);
      return { op: "set", path, value: previous };
    }
    if (op === "remove" && previous !== undefined) {
      const index = [...parent.keys()].indexOf(key);
      parent.delete(key);
      return { op: "add", path, value: previous, index };
    }
  }

  throw new Error(`Cannot ${op} at ${JSON.stringify(path)}`);
}
