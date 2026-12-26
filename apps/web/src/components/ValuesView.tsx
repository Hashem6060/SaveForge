import { type Edit, findValues, type Kind, kindOf, type SaveValue } from "@saveforge/core";
import { useDeferredValue, useState } from "react";
import { Pager } from "./Pager";
import { ValueInput } from "./ValueInput";

const PAGE = 100;

const FILTERS: Record<string, string> = {
  all: "All values",
  number: "Numbers",
  boolean: "True / false",
  text: "Text",
  binary: "Binary",
  empty: "Empty",
};

interface Props {
  root: SaveValue;
  onEdit(edit: Edit): void;
}

/** Every value in the save as one searchable list. */
export function ValuesView({ root, onEdit }: Props) {
  const [query, setQuery] = useState("");
  // Numbers are what people usually came for: gold, levels, counts.
  const [filter, setFilter] = useState(() =>
    findValues(root, "", "number").length > 0 ? "number" : "all",
  );
  const [page, setPage] = useState(0);
  const deferred = useDeferredValue(query);
  /** Edited since the search last changed; these stay listed. */
  const [edited, setEdited] = useState<ReadonlySet<string>>(new Set());

  const kind = filter === "all" ? undefined : (filter as Kind);
  const found = findValues(root, deferred, kind, edited);
  const pages = Math.max(1, Math.ceil(found.length / PAGE));
  const current = Math.min(page, pages - 1);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <select
          className="field w-auto!"
          aria-label="Show"
          value={filter}
          onChange={(event) => {
            setFilter(event.target.value);
            setEdited(new Set());
            setPage(0);
          }}
        >
          {Object.entries(FILTERS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <input
          type="search"
          data-search
          className="field flex-1"
          aria-label="Search names and values"
          placeholder="Search names and values ( / )"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setEdited(new Set());
            setPage(0);
          }}
        />
        <span role="status" className="font-mono text-sm opacity-70">
          {found.length} found
        </span>
      </div>

      {found.length === 0 ? (
        <p className="border border-edge bg-panel p-4 text-sm">
          Nothing matches. Try “All values” or a shorter search.
        </p>
      ) : (
        <ul className="divide-y divide-edge border border-edge bg-panel">
          {found.slice(current * PAGE, (current + 1) * PAGE).map(({ path, value }) => {
            const name = path.join(" › ") || "Whole file";
            return (
              <li
                key={JSON.stringify(path)}
                className={`grid items-start gap-x-4 gap-y-1 px-3 py-2 ${
                  path.length > 0 ? "sm:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]" : ""
                }`}
              >
                <span className="pt-1 text-sm break-words">
                  <span className="opacity-60">{path.slice(0, -1).join(" › ")}</span>
                  {path.length > 1 && <span className="opacity-60"> › </span>}
                  <span className="font-medium">{path.at(-1) ?? name}</span>
                  <span className="ml-2 font-mono text-xs text-data-text">{kindOf(value)}</span>
                </span>
                <ValueInput
                  value={value}
                  label={name}
                  onCommit={(next) => {
                    setEdited((before) => new Set(before).add(JSON.stringify(path)));
                    onEdit({ op: "set", path, value: next });
                  }}
                />
              </li>
            );
          })}
        </ul>
      )}
      <Pager page={current} pages={pages} onPage={setPage} />
    </div>
  );
}
