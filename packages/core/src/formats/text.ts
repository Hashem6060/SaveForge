// The whole file as one editable string. Format notes: docs/formats/text.md
import { decodeUtf8, encodeUtf8, equalBytes, printableText } from "../bytes";
import type { SaveFormat } from "./save-format";

const BOM = "\uFEFF";

export const textFormat: SaveFormat = {
  id: "text",
  name: "Plain text",
  extensions: [".txt"],

  detect(bytes) {
    return printableText(bytes) ? 20 : 0;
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
