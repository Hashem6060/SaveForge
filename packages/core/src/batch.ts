// One rule applied to many saves.
import { zipSync } from "fflate";
import { equalValues } from "./diff";
import { applyEdit, type Path } from "./edit";
import type { FormatRegistry } from "./formats/registry";
import type { SaveDocument } from "./formats/save-format";
import { leaves } from "./query";
import { textToValue } from "./values";

export interface BatchRule {
  /** Dot-separated path; `*` matches one step, `**` any number: `stores.wood`, `**.money`. */
  readonly path: string;
  /** As typed; read as the type of each value it replaces. */
  readonly value: string;
}

export interface SaveFile {
  readonly name: string;
  readonly bytes: Uint8Array;
}

export interface BatchResult {
  readonly name: string;
  readonly format?: string;
  readonly changed: number;
  /** The edited file, when something changed. */
  readonly bytes?: Uint8Array;
  readonly error?: string;
}

export function matchesPath(pattern: string, path: Path): boolean {
  const parts = pattern.split(".");
  function match(part: number, step: number): boolean {
    if (part === parts.length) return step === path.length;
    if (parts[part] === "**") {
      return match(part + 1, step) || (step < path.length && match(part, step + 1));
    }
    return (
      step < path.length &&
      (parts[part] === "*" || parts[part] === String(path[step])) &&
      match(part + 1, step + 1)
    );
  }
  return match(0, 0);
}

/** Sets every value matching the rule and returns how many changed. */
export function applyRule(doc: SaveDocument, rule: BatchRule): number {
  let changed = 0;
  for (const { path, value } of [...leaves(doc.root)]) {
    if (!matchesPath(rule.path, path)) continue;
    const next = textToValue(rule.value, value);
    if (equalValues(value, next)) continue;
    applyEdit(doc, { op: "set", path, value: next });
    changed++;
  }
  return changed;
}

/** Applies the rule to copies of the files. One file failing does not stop the others. */
export function batchEdit(
  registry: FormatRegistry,
  files: readonly SaveFile[],
  rule: BatchRule,
): BatchResult[] {
  return files.map(({ name, bytes }) => {
    const format = registry.detect(bytes, name)[0]?.format;
    if (!format) return { name, changed: 0, error: "Format not recognised" };
    try {
      const doc = format.parse(bytes);
      const changed = applyRule(doc, rule);
      const result = { name, format: format.name, changed };
      return changed > 0 ? { ...result, bytes: format.serialize(doc) } : result;
    } catch (error) {
      return { name, format: format.name, changed: 0, error: (error as Error).message };
    }
  });
}

export function zipFiles(files: readonly SaveFile[]): Uint8Array {
  const entries: Record<string, Uint8Array> = {};
  for (const { name, bytes } of files) {
    let unique = name;
    for (let copy = 2; Object.hasOwn(entries, unique); copy++) unique = `${copy}-${name}`;
    entries[unique] = bytes;
  }
  return zipSync(entries);
}
