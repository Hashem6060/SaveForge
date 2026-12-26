import {
  diffBytes,
  diffValues,
  kindOf,
  type SaveValue,
  type Session,
  toHex,
  valueToText,
} from "@saveforge/core";

const SHOWN = 500;

function preview(value: SaveValue): string {
  if (value instanceof Map) return `object · ${value.size}`;
  if (Array.isArray(value)) return `list · ${value.length}`;
  const text = valueToText(value);
  const quoted = kindOf(value) === "text" ? `“${text}”` : text;
  return quoted.length > 200 ? `${quoted.slice(0, 200)}…` : quoted;
}

interface Row {
  readonly where: string;
  readonly before: string | undefined;
  readonly after: string | undefined;
}

function changedRows(session: Session, original: Uint8Array): Row[] {
  if (session.kind === "fields") {
    const before = session.format.parse(original).root;
    return diffValues(before, session.doc.root).map((change) => ({
      where: change.path.join(" › ") || "Whole file",
      before: change.before === undefined ? undefined : preview(change.before),
      after: change.after === undefined ? undefined : preview(change.after),
    }));
  }
  return diffBytes(original, session.buffer.bytes).map((change) => ({
    where: `offset 0x${change.offset.toString(16)}`,
    before: change.before.length > 0 ? toHex(change.before, 32) : undefined,
    after: change.after.length > 0 ? toHex(change.after, 32) : undefined,
  }));
}

/** What differs from the file as it was opened. */
export function ChangesView({ session, original }: { session: Session; original: Uint8Array }) {
  let rows: Row[];
  try {
    rows = changedRows(session, original);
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
          <li key={`${row.where}:${row.before === undefined}`} className="px-3 py-2 text-sm">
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
