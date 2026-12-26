// SugarCube (Twine) save data: the story history, delta-encoded. The document is the variables at
// the current point in the story. Format notes: docs/formats/sugarcube.md
import { decodeUtf8, encodeUtf8 } from "../bytes";
import type { SaveFormat, SaveValue } from "./save-format";

type Json = null | boolean | number | string | Json[] | JsonObject;
interface JsonObject {
  [key: string]: Json;
}
/** `0` deletes, `[op, ...]` splices or replaces, an object recurses (SugarCube's `Diff`). */
type Delta = { [key: string]: 0 | [number, ...Json[]] | Delta };

const SPLICE = 1;
const COPY = 2;
const COPY_DATE = 3;

interface Moment extends JsonObject {
  variables: JsonObject;
}

interface Save {
  readonly root: JsonObject;
  readonly state: JsonObject;
  /** Position of the point the player is at. */
  readonly index: number;
  readonly current: Moment;
  readonly moments: Moment[];
}

function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * An object or list that SugarCube's deltas can reach into. `Set`, `Map`, `Date` and class
 * instances are stored as `["(revive:…)", data]` and only ever replaced whole.
 */
function isContainer(value: Json): value is Json[] | JsonObject {
  if (typeof value !== "object" || value === null) return false;
  return !(Array.isArray(value) && typeof value[0] === "string" && value[0].startsWith("(revive:"));
}

function apply(target: Json[] | JsonObject, delta: Delta): void {
  const object = target as JsonObject;
  for (const [key, change] of Object.entries(delta)) {
    if (change === 0) {
      delete object[key];
    } else if (Array.isArray(change)) {
      const [op, first, last] = change;
      if (op === SPLICE && Array.isArray(target)) {
        target.splice(first as number, (last as number) - (first as number) + 1);
      } else if (op === COPY) {
        object[key] = structuredClone(first as Json);
      } else if (op === COPY_DATE) {
        object[key] = ["(revive:date)", new Date(first as number).toISOString()];
      } else {
        throw new Error(`Unknown history operation ${op}`);
      }
    } else {
      const child = object[key] as Json;
      // Changes inside a revived object cannot be replayed on its stored form.
      if (!isContainer(child)) throw new Error(`History changes "${key}" in an unsupported way`);
      apply(child, change);
    }
  }
}

function own(object: JsonObject, key: string): Json | undefined {
  return Object.hasOwn(object, key) ? object[key] : undefined;
}

/** Equality that ignores key order, which replaying deltas does not preserve. */
function same(a: Json | undefined, b: Json | undefined): boolean {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every((key) => same((a as JsonObject)[key], own(b as JsonObject, key)))
  );
}

/** The delta entry turning `before` into `after`; undefined when there is nothing to say. */
function entry(before: Json | undefined, after: Json | undefined): Delta[string] | undefined {
  if (same(before, after)) return undefined;
  if (after === undefined) return 0;
  if (!isObject(before) || !isObject(after)) {
    // Lists and revived objects are replaced whole, which every SugarCube version reads.
    return [COPY, after];
  }
  const delta: Delta = {};
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const change = entry(own(before, key), own(after, key));
    if (change !== undefined) delta[key] = change;
  }
  return delta;
}

/** Rewrites what one history step says about the edited variables, leaving the rest as written. */
function rewriteStep(
  step: Json | undefined,
  before: JsonObject,
  after: JsonObject,
  edited: string[],
): Json {
  const delta = { ...(step as JsonObject | null) };
  const variables = { ...(delta.variables as JsonObject | undefined) };
  for (const name of edited) {
    const written = variables[name];
    const next = own(after, name);
    // SugarCube up to 2.36 copies lists and sets even when unchanged; keep doing that.
    const change =
      Array.isArray(written) && written[0] === COPY && Array.isArray(next)
        ? [COPY, next]
        : entry(own(before, name), next);
    if (change === undefined) delete variables[name];
    else variables[name] = change as Json;
  }
  if (Object.keys(variables).length > 0) delta.variables = variables;
  else delete delta.variables;
  return Object.keys(delta).length > 0 ? delta : null;
}

function read(text: string): Save {
  const root: unknown = JSON.parse(text);
  if (!isObject(root) || typeof root.id !== "string" || !isObject(root.state)) {
    throw new Error("Not a SugarCube save");
  }
  const { state } = root;
  const { index, delta, history } = state;
  let moments: unknown[];
  if (Array.isArray(delta)) {
    moments = [delta[0]];
    for (let i = 1; i < delta.length; i++) {
      const moment = structuredClone(moments[i - 1]) as JsonObject;
      if (delta[i]) apply(moment, delta[i] as unknown as Delta);
      moments.push(moment);
    }
  } else if (Array.isArray(history)) {
    moments = history;
  } else {
    throw new Error("Not a SugarCube save");
  }
  const current: unknown = moments[index as number];
  if (!isObject(current) || !isObject(current.variables)) {
    throw new Error("The save has no variables at its current point");
  }
  const at = index as number;
  return { root, state, index: at, current: current as Moment, moments: moments as Moment[] };
}

function toValue(json: Json): SaveValue {
  if (Array.isArray(json)) return json.map(toValue);
  if (!isObject(json)) return json;
  return new Map(Object.entries(json).map(([key, item]) => [key, toValue(item)]));
}

function toJson(value: SaveValue): Json {
  if (Array.isArray(value)) return value.map(toJson);
  if (value instanceof Map) {
    return Object.fromEntries([...value].map(([key, item]) => [key, toJson(item)]));
  }
  if (value instanceof Uint8Array) throw new Error("SugarCube saves cannot store binary data");
  if (typeof value === "bigint") throw new Error(`${value} is too large for this game`);
  if (typeof value === "number" && !Number.isFinite(value)) {
    throw new Error(`SugarCube saves cannot store ${value}`);
  }
  return value;
}

export const sugarcubeFormat: SaveFormat = {
  id: "sugarcube",
  name: "SugarCube save",
  extensions: [".save"],

  detect(bytes) {
    try {
      read(decodeUtf8(bytes));
      // More specific than "some JSON", which also matches.
      return 94;
    } catch {
      return 0;
    }
  },

  parse(bytes) {
    const { current } = read(decodeUtf8(bytes));
    return { formatId: "sugarcube", source: bytes, root: toValue(current.variables) };
  },

  serialize(doc) {
    const { root, state, index, current, moments } = read(decodeUtf8(doc.source));
    const variables = toJson(doc.root);
    if (!isObject(variables)) throw new Error("The variables must stay an object");
    const names = new Set([...Object.keys(current.variables), ...Object.keys(variables)]);
    const changed = [...names].filter(
      (name) => !same(own(current.variables, name), own(variables, name)),
    );
    if (changed.length === 0) return doc.source;

    const edited: Moment = { ...current, variables };
    const expected = moments.with(index, edited);
    if (Array.isArray(state.delta)) {
      // Only the steps into and out of the current point mention it.
      const { delta } = state;
      const previous = moments[index - 1];
      delta[index] = previous
        ? rewriteStep(delta[index], previous.variables, variables, changed)
        : edited;
      const next = moments[index + 1];
      if (next) {
        delta[index + 1] = rewriteStep(delta[index + 1], variables, next.variables, changed);
      }
    } else {
      (state.history as Json[])[index] = edited;
    }

    const text = JSON.stringify(root);
    // Replay what will be written: the edit must be there and every other point untouched.
    const written = read(text).moments;
    if (written.length !== expected.length || !written.every((m, i) => same(m, expected[i]))) {
      throw new Error("This change cannot be written into the story history; nothing was saved");
    }
    return encodeUtf8(text);
  },
};
