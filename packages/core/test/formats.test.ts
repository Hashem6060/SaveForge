import { gunzipSync, gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { applyEdit, type Edit, encodeUtf8, type SaveValue } from "../src";
import { detected, fixture, format } from "./support";

const decode = (bytes: Uint8Array) => new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes);

/** Parses `text` as `id`, applies the edits and returns the saved text. */
function rewrite(id: string, text: string, ...edits: Edit[]): string {
  const doc = format(id).parse(encodeUtf8(text));
  for (const edit of edits) applyEdit(doc, edit);
  return decode(format(id).serialize(doc));
}

describe("json", () => {
  const pretty = `{
  "gold": 100,
  "speed": 1.0,
  "guid": 12345678901234567890,
  "name": "Br\\u00f8k",
  "items": [
    "sword",
    "shield",
    "torch"
  ]
}
`;

  it("changes only the edited literal", () => {
    expect(rewrite("json", pretty, { op: "set", path: ["gold"], value: 5 })).toBe(
      pretty.replace("100", "5"),
    );
  });

  it("keeps a float a float", () => {
    expect(rewrite("json", pretty, { op: "set", path: ["speed"], value: 2 })).toBe(
      pretty.replace("1.0", "2.0"),
    );
  });

  it("reads and writes integers beyond 2^53 exactly", () => {
    const root = format("json").parse(encodeUtf8(pretty)).root as Map<string, SaveValue>;
    expect(root.get("guid")).toBe(12345678901234567890n);

    const saved = rewrite("json", pretty, {
      op: "set",
      path: ["guid"],
      value: 12345678901234567891n,
    });
    expect(saved).toBe(pretty.replace("12345678901234567890", "12345678901234567891"));
  });

  it("keeps the layout when a list item is removed or added", () => {
    expect(rewrite("json", pretty, { op: "remove", path: ["items", 1] })).toBe(
      pretty.replace('\n    "shield",', ""),
    );
    expect(rewrite("json", pretty, { op: "add", path: ["items", 3], value: "bow" })).toBe(
      pretty.replace('"torch"', '"torch",\n    "bow"'),
    );
  });

  it("adds and removes keys", () => {
    const added = rewrite("json", '{ "a": 1 }', { op: "add", path: ["b"], value: [true, null] });
    expect(added).toBe('{ "a": 1, "b": [true,null] }');
    expect(rewrite("json", '{"a":1}', { op: "remove", path: ["a"] })).toBe("{}");
  });

  it("keeps a BOM and surrounding whitespace", () => {
    const text = '\uFEFF\r\n{"a":1}\r\n';
    expect(detected(encodeUtf8(text))).toBe("json");
    expect(rewrite("json", text, { op: "set", path: ["a"], value: 2 })).toBe(
      text.replace("1", "2"),
    );
  });

  it("refuses to write what JSON cannot hold", () => {
    for (const value of [Number.NaN, new Uint8Array(1)]) {
      expect(() => rewrite("json", '{"a":1}', { op: "set", path: ["a"], value })).toThrow(
        "JSON cannot store",
      );
    }
  });

  it.each(['{"a":1,"a":2}', '{"a":1,}', '{"a":NaN}', '{"a":01}', '{"a":1} x', '{"a":"\t"}'])(
    "does not claim %j",
    (text) => {
      expect(format("json").detect(encodeUtf8(text))).toBe(0);
    },
  );
});

describe("base64 save codes", () => {
  it("accepts a pasted code with surrounding whitespace and keeps it", () => {
    const code = `  ${btoa('{"gold":1}')}\n`;
    expect(detected(encodeUtf8(code))).toBe("base64-json");
    expect(rewrite("base64-json", code, { op: "set", path: ["gold"], value: 7 })).toBe(
      `  ${btoa('{"gold":7}')}\n`,
    );
  });

  it("keeps the URL-safe alphabet without padding", () => {
    const urlSafe = (json: string) =>
      btoa(json).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
    const code = urlSafe('{"a":">>>???","n":1}');
    expect(code).toMatch(/[-_]/);
    expect(rewrite("base64-json", code, { op: "set", path: ["n"], value: 22 })).toBe(
      urlSafe('{"a":">>>???","n":22}'),
    );
  });

  it("keeps line wrapping", () => {
    const wrap = (json: string) => btoa(json).replace(/.{16}(?!$)/g, "$&\r\n");
    const json = '{"motto":"strike while the iron is hot","n":1}';
    expect(rewrite("base64-json", wrap(json), { op: "set", path: ["n"], value: 2 })).toBe(
      wrap(json.replace('"n":1', '"n":2')),
    );
  });

  it("reads a text code as text", () => {
    const code = encodeUtf8(btoa("gold=100;level=5"));
    expect(detected(code)).toBe("base64-text");
    expect(format("base64-text").parse(code).root).toBe("gold=100;level=5");
  });

  it("reads Base64 of a gzip save", () => {
    const gzip = fixture("gzip-json/bitburner.json.gz");
    const code = encodeUtf8(Buffer.from(gzip).toString("base64"));
    expect(detected(code)).toBe("base64-gzip-json");

    const doc = format("base64-gzip-json").parse(code);
    expect(format("base64-gzip-json").serialize(doc)).toBe(code);
    applyEdit(doc, { op: "set", path: ["data", "VersionSave"], value: "99" });
    const saved = Buffer.from(decode(format("base64-gzip-json").serialize(doc)), "base64");
    expect(JSON.parse(decode(gunzipSync(saved))).data.VersionSave).toBe("99");
  });

  it.each(["password", "abcd", "hello world, friend", "gold = 100"])(
    "leaves ordinary text %j as text",
    (text) => {
      expect(detected(encodeUtf8(text))).toBe("text");
    },
  );
});

describe("gzip", () => {
  const save = new Uint8Array(gzipSync('{"a":1}'));

  it("keeps the original header when it recompresses", () => {
    // FNAME header with a timestamp, as `gzip save.json` writes it.
    const named = Uint8Array.of(
      ...[0x1f, 0x8b, 8, 8, 1, 2, 3, 4, 0, 3],
      ...encodeUtf8("save.json\0"),
      ...save.subarray(10),
    );
    const doc = format("gzip-json").parse(named);
    applyEdit(doc, { op: "set", path: ["a"], value: 2 });
    const saved = format("gzip-json").serialize(doc);
    expect(saved.subarray(0, 20)).toEqual(named.subarray(0, 20));
    expect(decode(gunzipSync(saved))).toBe('{"a":2}');
  });

  it.each([
    ["a second member, which recompressing would drop", Uint8Array.of(...save, ...save)],
    ["a truncated file", save.subarray(0, save.length - 4)],
    ["a wrong checksum", save.map((byte, i) => (i === save.length - 8 ? byte ^ 1 : byte))],
    ["trailing padding", Uint8Array.of(...save, 0, 0, 0, 0)],
    ["content that is not JSON", new Uint8Array(gzipSync("\u0000\u0001"))],
  ])("does not claim %s", (_, bytes) => {
    expect(detected(bytes, "slot.gz")).toBeUndefined();
  });
});

it("claims nothing for unknown binary data", () => {
  expect(registryIds(Uint8Array.of(0, 159, 146, 150, 0, 1, 2, 3))).toBeUndefined();
  expect(registryIds(new Uint8Array())).toBeUndefined();
});

function registryIds(bytes: Uint8Array): string | undefined {
  return detected(bytes, "slot.sav");
}
