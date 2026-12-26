import LZString from "lz-string";
import { describe, expect, it } from "vitest";
import { applyEdit, type Edit, encodeUtf8, type SaveValue } from "../src";
import { detected, fixture, format } from "./support";

const sugarcube = format("lzstring-sugarcube");
const decode = (bytes: Uint8Array) => new TextDecoder().decode(bytes);
const state = (bytes: Uint8Array) =>
  JSON.parse(LZString.decompressFromBase64(decode(bytes).trim())).state;

/** A save code holding the given history, as `compressToBase64` writes it. */
function save(history: object): Uint8Array {
  return encodeUtf8(LZString.compressToBase64(JSON.stringify({ id: "test", state: history })));
}

function edit(bytes: Uint8Array, ...edits: Edit[]): Uint8Array {
  const doc = sugarcube.parse(bytes);
  for (const change of edits) applyEdit(doc, change);
  return sugarcube.serialize(doc);
}

/** Gold goes 1, 2, 3 over three points; the player has stepped back to the middle one. */
const rewound = save({
  index: 1,
  delta: [
    { title: "a", variables: { gold: 1, bag: ["x", "y", "z"], seen: ["(revive:set)", ["a"]] } },
    { title: [2, "b"], variables: { gold: [2, 2], bag: { "~": [1, 0, 0] } } },
    { title: [2, "c"], variables: { gold: [2, 3], seen: [2, ["(revive:set)", ["a", "c"]]] } },
  ],
});

describe("sugarcube history", () => {
  it("shows the variables at the current point, replaying deletions from lists", () => {
    const root = sugarcube.parse(rewound).root as Map<string, SaveValue>;
    expect(root.get("gold")).toBe(2);
    expect(root.get("bag")).toEqual(["y", "z"]);
  });

  it("changes only the current point, not the steps before or after it", () => {
    const saved = edit(rewound, { op: "set", path: ["gold"], value: 500 });
    const { delta, index } = state(saved);
    expect(index).toBe(1);
    expect(delta[0]).toEqual(state(rewound).delta[0]);
    expect(delta[1].variables.gold).toEqual([2, 500]);
    // The later point set gold itself, so it still says 3.
    expect(delta[2].variables.gold).toEqual([2, 3]);
  });

  it("keeps a later point unchanged when it relied on the edited value", () => {
    const inherited = save({
      index: 0,
      delta: [{ title: "a", variables: { gold: 1 } }, { title: [2, "b"] }],
    });
    const { delta } = state(edit(inherited, { op: "set", path: ["gold"], value: 9 }));
    expect(delta[0].variables.gold).toBe(9);
    expect(delta[1].variables.gold).toEqual([2, 1]);
  });

  it("replaces a Set whole, as SugarCube cannot patch inside it", () => {
    const saved = edit(rewound, { op: "add", path: ["seen", 1, 1], value: "b" });
    expect(state(saved).delta[1].variables.seen).toEqual([2, ["(revive:set)", ["a", "b"]]]);
  });

  it("edits a save written without delta encoding", () => {
    const plain = save({ index: 0, history: [{ title: "a", variables: { gold: 1 } }] });
    const saved = edit(plain, { op: "set", path: ["gold"], value: 2 });
    expect(state(saved).history[0].variables).toEqual({ gold: 2 });
  });

  it.each([
    ["binary data", new Uint8Array(1)],
    ["a number beyond 2^53", 2n ** 60n],
    ["NaN", Number.NaN],
  ])("refuses %s", (_, value) => {
    expect(() => edit(rewound, { op: "set", path: ["gold"], value })).toThrow();
  });

  it("leaves a history it cannot replay to the plain LZString JSON view", () => {
    const custom = save({
      index: 1,
      delta: [
        { title: "a", variables: { npc: ["(revive:)", ["new Person()", null]] } },
        { variables: { npc: { name: [2, "Bo"] } } },
      ],
    });
    expect(detected(custom)).toBe("lzstring-json");
  });
});

describe("lzstring", () => {
  /** LZString 1.3 (SugarCube up to 2.36) Base64-encodes its 16-bit words. */
  function legacy(text: string): string {
    const words = Buffer.from(LZString.compress(text), "utf16le").swap16();
    return words.toString("base64");
  }

  it.each([
    ["forge-2.36.1.save", legacy],
    ["forge-2.37.3.save", LZString.compressToBase64],
  ])("writes %s in the variant it came in", (name, compress) => {
    const bytes = fixture(`lzstring-sugarcube/${name}`);
    const json = LZString.decompressFromBase64(decode(bytes));
    expect(decode(bytes)).toBe(compress(json));

    const saved = decode(edit(bytes, { op: "set", path: ["gold"], value: 1 }));
    expect(saved).toBe(compress(LZString.decompressFromBase64(saved)));
  });

  it("keeps surrounding whitespace", () => {
    const code = encodeUtf8(`${decode(save({ index: 0, history: [{ variables: { a: 1 } }] }))}\n`);
    expect(detected(code)).toBe("lzstring-sugarcube");
    expect(decode(edit(code, { op: "set", path: ["a"], value: 2 })).endsWith("\n")).toBe(true);
  });
});
