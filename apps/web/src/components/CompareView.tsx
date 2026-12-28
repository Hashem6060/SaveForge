// Two open saves side by side, listing only what differs between them.
import { type Session, sessionBytes } from "@saveforge/core";
import { useMemo, useState } from "react";
import { byteRows, type Row, rowKey, valueRows } from "./diffRows";
import { Pager } from "./Pager";

const PAGE = 100;

export interface Comparable {
  readonly id: number;
  readonly label: string;
  readonly session: Session;
}

interface Props {
  choices: readonly Comparable[];
  left: number;
  right: number;
  onPick(left: number, right: number): void;
}

export function CompareView({ choices, left, right, onPick }: Props) {
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  // A closed tab's place goes to another open one.
  const first = choices.find((choice) => choice.id === left) ?? choices[0];
  const second =
    choices.find((choice) => choice.id === right) ?? choices.find((choice) => choice !== first);
  const a = first?.session;
  const b = second?.session;

  const result = useMemo((): { rows: Row[]; problem?: string } => {
    if (!a || !b) return { rows: [] };
    try {
      // Values where both have them, whatever the formats; otherwise the raw bytes.
      const rows =
        a.kind === "fields" && b.kind === "fields"
          ? valueRows(a.doc.root, b.doc.root)
          : byteRows(sessionBytes(a), sessionBytes(b));
      return { rows };
    } catch (error) {
      return { rows: [], problem: (error as Error).message };
    }
  }, [a, b]);

  if (!first || !second) {
    return (
      <p className="border border-edge bg-panel p-4 text-sm">Open two saves to compare them.</p>
    );
  }

  const needle = query.toLowerCase();
  const found = needle
    ? result.rows.filter((row) =>
        `${row.where}\n${row.before}\n${row.after}`.toLowerCase().includes(needle),
      )
    : result.rows;
  const pages = Math.max(1, Math.ceil(found.length / PAGE));
  const current = Math.min(page, pages - 1);

  const picker = (label: string, value: number, pick: (id: number) => void) => (
    <select
      className="field w-auto! max-w-full"
      aria-label={label}
      value={value}
      onChange={(event) => {
        pick(Number(event.target.value));
        setPage(0);
      }}
    >
      {choices.map((choice) => (
        <option key={choice.id} value={choice.id}>
          {choice.label}
        </option>
      ))}
    </select>
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <h1 className="mr-1 text-lg font-bold">Compare</h1>
        {picker("First save", first.id, (id) => onPick(id, second.id))}
        <span>with</span>
        {picker("Second save", second.id, (id) => onPick(first.id, id))}
        <button type="button" className="btn" onClick={() => onPick(second.id, first.id)}>
          Swap
        </button>
      </div>
      <p className="text-sm opacity-70">
        Shows what each tab holds now, including changes you have not saved.
      </p>

      {result.problem ? (
        <p role="alert" className="problem">
          These cannot be compared: {result.problem}
        </p>
      ) : result.rows.length === 0 ? (
        <p role="status" className="border border-edge bg-panel p-4 text-sm">
          {first === second ? "Pick two different tabs." : "No differences."}
        </p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              className="field flex-1"
              aria-label="Search differences"
              placeholder="Search differences"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setPage(0);
              }}
            />
            <span role="status" className="font-mono text-sm opacity-70">
              {found.length} {found.length === 1 ? "difference" : "differences"}
            </span>
          </div>
          <div className="overflow-x-auto border border-edge bg-panel">
            <table className="w-full table-fixed border-collapse text-sm">
              <thead>
                <tr>
                  {["Value", first.label, second.label].map((heading, column) => (
                    <th
                      // biome-ignore lint/suspicious/noArrayIndexKey: two tabs may share a label.
                      key={column}
                      scope="col"
                      className="border-b border-edge px-3 py-2 text-left break-words"
                    >
                      {heading}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {found.slice(current * PAGE, (current + 1) * PAGE).map((row) => (
                  <tr key={rowKey(row)} className="border-t border-edge align-top">
                    <th scope="row" className="px-3 py-2 text-left font-medium break-words">
                      {row.where}
                    </th>
                    {[row.before, row.after].map((value, column) => (
                      <td
                        // biome-ignore lint/suspicious/noArrayIndexKey: fixed two columns.
                        key={column}
                        className="px-3 py-2 font-mono break-all"
                      >
                        {value ?? <span className="font-sans opacity-50">not there</span>}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager page={current} pages={pages} onPage={setPage} />
        </>
      )}
    </div>
  );
}
