import { describe, expect, it } from "vitest";
import { FormatRegistry, type SaveFormat } from "../src";

function format(id: string, confidence: number, extensions: string[] = []): SaveFormat {
  return {
    id,
    name: id,
    extensions,
    detect: () => confidence,
    parse: (bytes) => ({ formatId: id, source: bytes, root: bytes }),
    serialize: (doc) => doc.root as Uint8Array,
  };
}

function registryOf(...formats: SaveFormat[]): FormatRegistry {
  const registry = new FormatRegistry();
  for (const entry of formats) registry.register(entry);
  return registry;
}

function detectedIds(registry: FormatRegistry, fileName?: string): string[] {
  return registry.detect(new Uint8Array(), fileName).map((detection) => detection.format.id);
}

describe("FormatRegistry.detect", () => {
  it("ranks content confidence above a matching extension", () => {
    const registry = registryOf(format("by-name", 40, [".sav"]), format("by-content", 90));

    expect(detectedIds(registry, "slot1.sav")).toEqual(["by-content", "by-name"]);
  });

  it("breaks equal confidence by extension, ignoring case", () => {
    const registry = registryOf(format("first", 50, [".dat"]), format("second", 50, [".es3"]));

    expect(detectedIds(registry, "SaveFile.ES3")).toEqual(["second", "first"]);
    expect(detectedIds(registry)).toEqual(["first", "second"]);
  });

  it("never reports a format on extension alone", () => {
    const registry = registryOf(format("rejects", 0, [".sav"]));

    expect(detectedIds(registry, "slot1.sav")).toEqual([]);
  });
});

describe("FormatRegistry.register", () => {
  it("rejects a duplicate id and keeps the original", () => {
    const original = format("json", 10);
    const registry = registryOf(original);

    expect(() => registry.register(format("json", 99))).toThrow('"json" is already registered');
    expect(registry.list()).toEqual([original]);
    expect(registry.get("json")).toBe(original);
  });
});
