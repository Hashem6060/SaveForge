import type { Session } from "@saveforge/core";
import { byteRows, type Row, rowKey, valueRows } from "./diffRows";

const SHOWN = 500;

/** What differs from the file as it was opened. */
export function ChangesView({ session, original }: { session: Session; original: Uint8Array }) {
  let rows: Row[];
  try {
    rows =
      session.kind === "fields"
        ? valueRows(session.format.parse(original).root, session.doc.root)
        : byteRows(original, session.buffer.bytes);
  } catch (error) {
    return (
      <p role="alert" className="problem">
        The opened file cannot be compared in this view: {(error as Error).message}
      </p>
    );
  }
  if (rows.length === 0) {
    return <p className="border border-edge bg-panel p-4 text-sm">No changes yet.</p>;
  }
  return (
    <div className="space-y-2">
      <ul className="divide-y divide-edge border border-edge bg-panel">
        {rows.slice(0, SHOWN).map((row) => (
          <li key={rowKey(row)} className="px-3 py-2 text-sm">
            <p className="font-medium break-words">{row.where}</p>
            <p className="font-mono break-all">
              {row.before === undefined ? (
                <span className="opacity-60">added </span>
              ) : (
                <del className="border-l-4 border-danger pl-2 decoration-danger">{row.before}</del>
              )}
              {row.before !== undefined && row.after !== undefined && " → "}
              {row.after === undefined ? (
                <span className="opacity-60"> removed</span>
              ) : (
                <ins className="border-l-4 border-success pl-2 no-underline">{row.after}</ins>
              )}
            </p>
          </li>
        ))}
      </ul>
      {rows.length > SHOWN && (
        <p className="text-sm opacity-70">{rows.length - SHOWN} more changes not listed.</p>
      )}
    </div>
  );
}
