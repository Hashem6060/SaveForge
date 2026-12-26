import { type Edit, equalValues, formatJson, parseJson, type SaveValue } from "@saveforge/core";
import { useState } from "react";

interface Props {
  root: SaveValue;
  onEdit(edit: Edit): void;
}

/** The whole save as indented JSON. The file keeps its own layout when saved. */
export function RawView({ root, onEdit }: Props) {
  const text = formatJson(root, "");
  const [draft, setDraft] = useState(text);
  const [shown, setShown] = useState(text);
  const [error, setError] = useState<string>();
  if (text !== shown) {
    setShown(text);
    setDraft(text);
    setError(undefined);
  }

  return (
    <div className="space-y-2">
      <textarea
        className="field h-[60vh] whitespace-pre"
        aria-label="Raw JSON"
        aria-invalid={error !== undefined}
        spellCheck={false}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
      />
      <div className="flex gap-2">
        <button
          type="button"
          className="btn btn-primary"
          disabled={draft === text}
          onClick={() => {
            try {
              const value = parseJson(draft).value;
              if (equalValues(value, root)) setDraft(text);
              else onEdit({ op: "set", path: [], value });
              setError(undefined);
            } catch (problem) {
              setError((problem as Error).message);
            }
          }}
        >
          Apply
        </button>
        <button
          type="button"
          className="btn"
          disabled={draft === text}
          onClick={() => {
            setDraft(text);
            setError(undefined);
          }}
        >
          Reset
        </button>
      </div>
      {error && (
        <p role="alert" className="problem">
          {error}
        </p>
      )}
    </div>
  );
}
