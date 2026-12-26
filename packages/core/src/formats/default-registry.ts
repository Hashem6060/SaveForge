import { base64Codec } from "./base64";
import { gzipCodec } from "./gzip";
import { jsonFormat } from "./json";
import { lzStringCodec } from "./lzstring";
import { FormatRegistry } from "./registry";
import { type SqliteEngine, sqliteFormat } from "./sqlite";
import { sugarcubeFormat } from "./sugarcube";
import { textFormat } from "./text";
import { wrapped } from "./wrapped";

/** Every built-in format. SQLite needs an initialised sql.js. */
export function createDefaultRegistry(sqlite: SqliteEngine): FormatRegistry {
  const gzipJson = wrapped(gzipCodec, jsonFormat);
  const formats = [
    jsonFormat,
    textFormat,
    gzipJson,
    wrapped(base64Codec, jsonFormat),
    wrapped(base64Codec, textFormat),
    wrapped(base64Codec, gzipJson),
    wrapped(lzStringCodec, sugarcubeFormat),
    wrapped(lzStringCodec, jsonFormat),
    sqliteFormat(sqlite),
  ];
  const registry = new FormatRegistry();
  for (const format of formats) registry.register(format);
  return registry;
}
