// Raw byte editor: arrows move, two hex digits overwrite, Insert and Delete change the length.
import {
  bytesFromHex,
  findBytes,
  hexRows,
  ROW_LENGTH,
  type SearchKind,
  type Splice,
  searchBytes,
} from "@saveforge/core";
import { useEffect, useRef, useState } from "react";
import { Pager } from "./Pager";

const ROWS = 32;
const PAGE = ROWS * ROW_LENGTH;

interface Props {
  bytes: Uint8Array;
  original: Uint8Array;
  onSplice(splice: Splice): void;
}

export function HexView({ bytes, original, onSplice }: Props) {
  const [selected, setSelected] = useState(0);
  const [digit, setDigit] = useState("");
  const [kind, setKind] = useState<SearchKind>("text");
  const [needle, setNeedle] = useState("");
  const [target, setTarget] = useState("");
  const [message, setMessage] = useState<string>();
  const grid = useRef<HTMLTableElement>(null);

  const last = Math.max(0, bytes.length - 1);
  const cursor = Math.min(selected, last);
  const page = Math.floor(cursor / PAGE);
  const rows = hexRows(bytes, original, page * PAGE, ROWS);

  // Keep keyboard focus on the selected byte while moving around the grid.
  useEffect(() => {
    if (grid.current?.contains(document.activeElement)) {
      grid.current.querySelector<HTMLButtonElement>(`[data-offset="${cursor}"]`)?.focus();
    }
  });

  function select(offset: number) {
    setSelected(Math.max(0, Math.min(offset, last)));
    setDigit("");
  }

  function splice(deleteCount: number, hex: string) {
    onSplice({ offset: cursor, deleteCount, insert: bytesFromHex(hex) });
    setDigit("");
  }

  function type(key: string) {
    if (!digit) {
      setDigit(key);
      return;
    }
    splice(bytes.length > 0 ? 1 : 0, digit + key);
    setSelected(cursor + 1);
  }

  function onKeyDown(event: React.KeyboardEvent) {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const moves: Record<string, number> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -ROW_LENGTH,
      ArrowDown: ROW_LENGTH,
      PageUp: -PAGE,
      PageDown: PAGE,
    };
    const move = moves[event.key];
    if (move !== undefined) select(cursor + move);
    else if (/^[\da-f]$/i.test(event.key)) type(event.key);
    else if (event.key === "Insert") splice(0, "00");
    else if (event.key === "Delete" && bytes.length > 0) splice(1, "");
    else return;
    event.preventDefault();
  }

  function find() {
    try {
      const at = findBytes(bytes, searchBytes(kind, needle), cursor + 1);
      setMessage(at < 0 ? "Not found" : `Found at 0x${at.toString(16)}`);
      if (at >= 0) select(at);
    } catch (problem) {
      setMessage((problem as Error).message);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            find();
          }}
        >
          <select
            className="field w-auto!"
            aria-label="Search as"
            value={kind}
            onChange={(event) => setKind(event.target.value as SearchKind)}
          >
            <option value="text">Text</option>
            <option value="int32">Number (32-bit)</option>
            <option value="hex">Hex bytes</option>
          </select>
          <input
            data-search
            className="field w-44!"
            aria-label="Find in file"
            placeholder="Find ( / )"
            value={needle}
            onChange={(event) => setNeedle(event.target.value)}
          />
          <button type="submit" className="btn" disabled={!needle}>
            Find next
          </button>
        </form>
        <form
          className="flex items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            const offset = Number(target.trim());
            if (Number.isInteger(offset) && offset >= 0 && offset < bytes.length) {
              select(offset);
              setMessage(undefined);
            } else {
              setMessage("No such offset");
            }
          }}
        >
          <input
            className="field w-36!"
            aria-label="Go to offset"
            placeholder="Offset or 0x…"
            value={target}
            onChange={(event) => setTarget(event.target.value)}
          />
          <button type="submit" className="btn" disabled={!target}>
            Go
          </button>
        </form>
        <button type="button" className="btn" onClick={() => splice(0, "00")}>
          Insert byte
        </button>
        <button
          type="button"
          className="btn"
          disabled={!bytes.length}
          onClick={() => splice(1, "")}
        >
          Delete byte
        </button>
        <span role="status" className="font-mono opacity-70">
          {message}
        </span>
      </div>

      <p className="font-mono text-sm">
        Byte 0x{cursor.toString(16)} ({cursor}) of {bytes.length}
        {digit && <span className="text-accent-text"> · typing {digit}_</span>}
      </p>

      <div className="overflow-x-auto border border-edge bg-panel p-2">
        {/* biome-ignore lint/a11y/noNoninteractiveElementToInteractiveRole: arrow keys move between cells, which is the ARIA grid pattern. */}
        <table ref={grid} role="grid" aria-label="File bytes" className="font-mono text-sm">
          <tbody>
            {rows.map((row) => (
              <tr key={row.offset}>
                <th scope="row" className="pr-3 text-right font-normal opacity-50">
                  {row.offset.toString(16).padStart(8, "0")}
                </th>
                {row.cells.map((cell) => (
                  <td key={cell.offset} className="p-0">
                    <button
                      type="button"
                      data-offset={cell.offset}
                      tabIndex={cell.offset === cursor ? 0 : -1}
                      aria-label={`Offset ${cell.offset}: ${cell.hex}${cell.changed ? ", changed" : ""}`}
                      aria-pressed={cell.offset === cursor}
                      className={`w-7 cursor-pointer text-center ${
                        cell.offset === cursor ? "bg-accent text-onaccent" : ""
                      } ${cell.changed ? "border-b-2 border-data font-bold" : ""}`}
                      onClick={() => select(cell.offset)}
                      onKeyDown={onKeyDown}
                    >
                      {cell.hex}
                    </button>
                  </td>
                ))}
                <td
                  colSpan={ROW_LENGTH - row.cells.length + 1}
                  className="pl-3 text-left whitespace-pre text-data-text"
                >
                  {row.cells.map((cell) => cell.char).join("")}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pager
        page={page}
        pages={Math.ceil(bytes.length / PAGE)}
        onPage={(next) => select(next * PAGE)}
      />
    </div>
  );
}
