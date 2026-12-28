export { BACKUPS_KEPT, backupName, type Folder, saveInto, saveOver } from "./backup";
export {
  applyRule,
  type BatchResult,
  type BatchRule,
  batchEdit,
  matchesPath,
  type SaveFile,
  zipFiles,
} from "./batch";
export { bytesFromHex, decodeUtf8, encodeUtf8, equalBytes, printableText, toHex } from "./bytes";
export { type ByteChange, type Change, diffBytes, diffValues, equalValues } from "./diff";
export { applyEdit, type Edit, type Path } from "./edit";
export { createDefaultRegistry } from "./formats/default-registry";
export { expandJson, formatJson, parseJson } from "./formats/json-syntax";
export { type Detection, FormatRegistry } from "./formats/registry";
export type { SaveDocument, SaveFormat, SaveValue } from "./formats/save-format";
export type { SqliteEngine } from "./formats/sqlite";
export {
  applySplice,
  type ByteBuffer,
  findBytes,
  type HexCell,
  hexRows,
  ROW_LENGTH,
  type SearchKind,
  type Splice,
  searchBytes,
} from "./hex";
export { History } from "./history";
export { findValues, type Leaf, leaves } from "./query";
export {
  fieldSession,
  hexSession,
  type Opened,
  openSave,
  type Session,
  sessionBytes,
} from "./session";
export { type Kind, kindOf, textToValue, valueToText } from "./values";
