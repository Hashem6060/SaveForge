// The whole file as one editable string. Format notes: docs/formats/text.md
import { decodeUtf8, encodeUtf8, equalBytes } from "../bytes";
import type { SaveFormat } from "./save-format";

const BOM = "\uFEFF";
// biome-ignore lint/suspicious/noControlCharactersInRegex: control characters mark binary files.
const BINARY = /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/;

export const textFormat: SaveFormat = {
  id: "text",
  name: "Plain text",
  extensions: [".txt"],

  detect(bytes) {
    try {
      const text = decodeUtf8(bytes);
      return text.length > 0 && !BINARY.test(text) ? 20 : 0;
    } catch {
      return 0;
    }
  },

  parse(bytes) {
    const text = decodeUtf8(bytes);
    return { formatId: "text", source: bytes, root: text.startsWith(BOM) ? text.slice(1) : text };
  },

  serialize(doc) {
    if (typeof doc.root !== "string") throw new Error("A text save must stay a string");
    const bom = decodeUtf8(doc.source).startsWith(BOM) ? BOM : "";
    const bytes = encodeUtf8(bom + doc.root);
    return equalBytes(bytes, doc.source) ? doc.source : bytes;
  },
};
