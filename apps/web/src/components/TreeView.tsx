// The save's structure: expand objects and lists, copy or remove entries.
import {
  type Edit,
  expandJson,
  kindOf,
  type Path,
  parseJson,
  type SaveValue,
} from "@saveforge/core";
import { type ReactNode, useState } from "react";
import { Pager } from "./Pager";
import { ValueInput } from "./ValueInput";

const PAGE = 100;

interface Context {
  onEdit(edit: Edit): void;
  /** Database columns and tables cannot be added or removed; rows can. */
  fixedKeys: boolean;
}

type Container = SaveValue[] | Map<string, SaveValue>;

export function TreeView({ root, ...context }: Context & { root: SaveValue }) {
  const inner = typeof root === "string" ? (expandJson(root) ?? root) : root;
  return (
    <div className="overflow-x-auto border border-edge bg-panel p-2">
      {inner instanceof Map || Array.isArray(inner) ? (
        <Children value={inner} path={[]} {...context} />
      ) : (
        <ValueInput
          value={root}
          label="Whole file"
          onCommit={(value) => context.onEdit({ op: "set", path: [], value })}
        />
      )}
    </div>
  );
}

function Entry(
  props: Context & { name: string | number; value: SaveValue; path: Path; actions: ReactNode },
) {
  const { name, value, path, actions, ...context } = props;
  const [open, setOpen] = useState(false);
  // A string holding JSON opens like any other object or list.
  const inner = typeof value === "string" ? (expandJson(value) ?? value) : value;

  if (!(inner instanceof Map || Array.isArray(inner))) {
    return (
      <li className="flex flex-wrap items-start gap-2 py-1">
        <span className="w-48 shrink-0 pt-1 text-sm break-words">{name}</span>
        <div className="min-w-48 flex-1">
          <ValueInput
            value={value}
            label={path.join(" › ")}
            onCommit={(next) => context.onEdit({ op: "set", path, value: next })}
          />
        </div>
        {actions}
      </li>
    );
  }

  const size = inner instanceof Map ? inner.size : inner.length;
  return (
    <li className="py-1">
      <div className="flex items-center gap-2">
        <button
          type="button"
          className="flex-1 cursor-pointer py-1 text-left text-sm"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <span className="inline-block w-5 text-accent-text">{open ? "▾" : "▸"}</span>
          <span className="font-medium">{name}</span>
          <span className="ml-2 font-mono text-xs text-data-text">
            {kindOf(inner)} · {size}
            {typeof value === "string" && " · JSON inside text"}
          </span>
        </button>
        {actions}
      </div>
      {open && (
        <div className="ml-2 border-l border-edge pl-3">
          <Children value={inner} path={path} {...context} />
        </div>
      )}
    </li>
  );
}

/** Columns when every item of the list is a flat record with the same keys. */
function recordColumns(list: SaveValue[]): string[] | undefined {
  const [first] = list;
  if (!(first instanceof Map)) return undefined;
  const columns = [...first.keys()];
  const uniform = list.every(
    (item) =>
      item instanceof Map &&
      item.size === columns.length &&
      columns.every((column) => item.has(column)) &&
      [...item.values()].every((value) => !(value instanceof Map) && !Array.isArray(value)),
  );
  return uniform ? columns : undefined;
}

function Children({ value, path, ...context }: Context & { value: Container; path: Path }) {
  const [page, setPage] = useState(0);
  const size = value instanceof Map ? value.size : value.length;
  const pages = Math.max(1, Math.ceil(size / PAGE));
  const current = Math.min(page, pages - 1);
  const start = current * PAGE;
  const columns = Array.isArray(value) ? recordColumns(value) : undefined;

  const itemActions = (index: number, item: SaveValue) => (
    <span className="flex gap-1">
      <button
        type="button"
        className="btn"
        aria-label={`Duplicate ${[...path, index].join(" › ")}`}
        onClick={() =>
          context.onEdit({ op: "add", path: [...path, index + 1], value: structuredClone(item) })
        }
      >
        Duplicate
      </button>
      <button
        type="button"
        className="btn"
        aria-label={`Remove ${[...path, index].join(" › ")}`}
        onClick={() => context.onEdit({ op: "remove", path: [...path, index] })}
      >
        Remove
      </button>
    </span>
  );

  return (
    <>
      {columns && Array.isArray(value) ? (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr>
                {columns.map((column) => (
                  <th key={column} scope="col" className="border border-edge px-2 py-1 text-left">
                    {column}
                  </th>
                ))}
                <th scope="col" className="border border-edge px-2 py-1 text-left">
                  Row
                </th>
              </tr>
            </thead>
            <tbody>
              {(value.slice(start, start + PAGE) as Map<string, SaveValue>[]).map((row, offset) => {
                const index = start + offset;
                return (
                  <tr key={index}>
                    {columns.map((column) => (
                      <td key={column} className="min-w-32 border border-edge p-1 align-top">
                        <ValueInput
                          value={row.get(column) as SaveValue}
                          label={[...path, index, column].join(" › ")}
                          onCommit={(next) =>
                            context.onEdit({
                              op: "set",
                              path: [...path, index, column],
                              value: next,
                            })
                          }
                        />
                      </td>
                    ))}
                    <td className="border border-edge p-1 align-top">{itemActions(index, row)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <ul>
          {(value instanceof Map ? [...value] : [...value.entries()])
            .slice(start, start + PAGE)
            .map(([key, item]) => (
              <Entry
                key={key}
                name={key}
                value={item}
                path={[...path, key]}
                actions={
                  typeof key === "number"
                    ? itemActions(key, item)
                    : !context.fixedKeys && (
                        <button
                          type="button"
                          className="btn"
                          aria-label={`Remove ${[...path, key].join(" › ")}`}
                          onClick={() => context.onEdit({ op: "remove", path: [...path, key] })}
                        >
                          Remove
                        </button>
                      )
                }
                {...context}
              />
            ))}
        </ul>
      )}
      <Pager page={current} pages={pages} onPage={setPage} />
      {(value instanceof Map ? !context.fixedKeys : value.length === 0) && (
        <AddForm value={value} path={path} onEdit={context.onEdit} />
      )}
    </>
  );
}

function AddForm(props: { value: Container; path: Path; onEdit(edit: Edit): void }) {
  const { value, path, onEdit } = props;
  const [name, setName] = useState("");
  const [json, setJson] = useState("");
  const [error, setError] = useState<string>();
  const isObject = value instanceof Map;

  return (
    <details className="py-1 text-sm">
      <summary className="cursor-pointer opacity-70">
        Add {isObject ? "a field" : "an item"}
      </summary>
      <form
        className="mt-1 flex flex-wrap gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          try {
            if (isObject && value.has(name)) throw new Error(`"${name}" already exists`);
            const added = parseJson(json).value;
            onEdit({ op: "add", path: [...path, isObject ? name : 0], value: added });
            setName("");
            setJson("");
            setError(undefined);
          } catch (problem) {
            setError((problem as Error).message);
          }
        }}
      >
        {isObject && (
          <input
            className="field w-48!"
            aria-label="New field name"
            placeholder="name"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        )}
        <input
          className="field flex-1"
          aria-label="New value as JSON"
          placeholder={'value as JSON: 5, true, "text"'}
          value={json}
          onChange={(event) => setJson(event.target.value)}
        />
        <button type="submit" className="btn">
          Add
        </button>
      </form>
      {error && (
        <p role="alert" className="problem mt-1">
          {error}
        </p>
      )}
    </details>
  );
}
