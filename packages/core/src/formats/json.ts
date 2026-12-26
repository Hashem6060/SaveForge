// Format notes: docs/formats/json.md
import { decodeUtf8, encodeUtf8 } from "../bytes";
import { parseJson, rewriteJson } from "./json-syntax";
import type { SaveFormat } from "./save-format";

export const jsonFormat: SaveFormat = {
  id: "json",
  name: "JSON",
  extensions: [".json"],

  detect(bytes) {
    try {
      const { value } = parseJson(decodeUtf8(bytes));
      // A lone number or string is valid JSON but weak evidence of a JSON save.
      return value instanceof Map || Array.isArray(value) ? 90 : 30;
    } catch {
      return 0;
    }
  },

  parse(bytes) {
    return { formatId: "json", source: bytes, root: parseJson(decodeUtf8(bytes)).value };
  },

  serialize(doc) {
    const text = decodeUtf8(doc.source);
    const edited = rewriteJson(text, doc.root);
    return edited === text ? doc.source : encodeUtf8(edited);
  },
};
