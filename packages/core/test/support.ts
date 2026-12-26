import { readFileSync } from "node:fs";
import initSqlJs from "sql.js";
import { createDefaultRegistry, type SaveFormat } from "../src";

export const engine = await initSqlJs();
export const registry = createDefaultRegistry(engine);

export function format(id: string): SaveFormat {
  const found = registry.get(id);
  if (!found) throw new Error(`No format "${id}"`);
  return found;
}

export const FIXTURES = new URL("../../../fixtures/", import.meta.url);

export function fixture(path: string): Uint8Array {
  return new Uint8Array(readFileSync(new URL(path, FIXTURES)));
}

/** The id of the best match, or undefined when nothing recognises the bytes. */
export function detected(bytes: Uint8Array, fileName?: string): string | undefined {
  return registry.detect(bytes, fileName)[0]?.format.id;
}
