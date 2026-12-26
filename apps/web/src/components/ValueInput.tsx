import { type SaveValue, textToValue, valueToText } from "@saveforge/core";
import { useState } from "react";

interface Props {
  value: SaveValue;
  label: string;
  onCommit(next: SaveValue): void;
}

/** Edits one scalar, keeping its type. Commits on Enter or blur; Escape reverts. */
export function ValueInput({ value, label, onCommit }: Props) {
  if (typeof value !== "boolean") {
    return <TextInput value={value} label={label} onCommit={onCommit} />;
  }
  return (
    <label className="flex cursor-pointer items-center gap-2 font-mono text-sm">
      <input
        type="checkbox"
        className="size-5 accent-accent"
        aria-label={label}
        checked={value}
        onChange={() => onCommit(!value)}
      />
      {String(value)}
    </label>
  );
}

function TextInput({ value, label, onCommit }: Props) {
  const stored = valueToText(value);
  // A textarea turns CRLF into LF; show LF and put CRLF back when committing.
  const crlf = stored.includes("\r\n");
  const text = crlf ? stored.replaceAll("\r\n", "\n") : stored;

  const [draft, setDraft] = useState(text);
  const [shown, setShown] = useState(text);
  const [error, setError] = useState<string>();
  if (text !== shown) {
    setShown(text);
    setDraft(text);
    setError(undefined);
  }

  function commit() {
    if (draft === text) {
      setError(undefined);
      return;
    }
    try {
      onCommit(textToValue(crlf ? draft.replaceAll("\n", "\r\n") : draft, value));
      setError(undefined);
    } catch (problem) {
      setError((problem as Error).message);
    }
  }

  const multiline = text.length > 80 || text.includes("\n");
  const shared = {
    className: "field",
    value: draft,
    spellCheck: false,
    "aria-label": label,
    "aria-invalid": error !== undefined,
    "data-committed": text,
    onChange: (event: { target: { value: string } }) => setDraft(event.target.value),
    onBlur: commit,
    onKeyDown: (event: React.KeyboardEvent) => {
      if (event.key === "Escape") {
        setDraft(text);
        setError(undefined);
      } else if (event.key === "Enter" && (!multiline || event.ctrlKey)) {
        event.preventDefault();
        commit();
      }
    },
  };

  return (
    <div className="min-w-0">
      {multiline ? (
        <textarea rows={Math.min(20, text.split("\n").length + 1)} {...shared} />
      ) : (
        <input type="text" {...shared} />
      )}
      {error && (
        <p role="alert" className="problem mt-1">
          {error}
        </p>
      )}
    </div>
  );
}
