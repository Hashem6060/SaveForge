import type { SaveFile } from "@saveforge/core";
import { useState } from "react";
import { readFiles } from "../browser";

interface Props {
  onFiles(files: SaveFile[]): void;
  onPaste(code: string): void;
  onBatch(): void;
}

export function OpenScreen({ onFiles, onPaste, onBatch }: Props) {
  const [code, setCode] = useState("");

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-3xl font-bold">Open any save. Forge it into whatever you want.</h1>
        <p className="mt-2 opacity-70">
          Twine (SugarCube) saves, JSON, Base64 and LZString save codes, gzip saves, SQLite
          databases and plain text open as editable values. Anything else opens in the hex editor.
        </p>
      </div>

      <label className="block cursor-pointer border-2 border-dashed border-edge bg-panel px-6 py-10 text-center hover:border-accent focus-within:border-accent">
        <span className="btn btn-primary pointer-events-none">Choose a save file</span>
        <span className="mt-3 block text-sm opacity-70">or drop it anywhere on this page</span>
        <input
          type="file"
          multiple
          className="sr-only"
          onChange={async (event) => {
            const input = event.currentTarget;
            onFiles(await readFiles(input.files ?? []));
            input.value = "";
          }}
        />
      </label>

      <form
        className="space-y-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (code.trim()) onPaste(code);
        }}
      >
        <label htmlFor="code" className="font-medium">
          Or paste a save code
        </label>
        <textarea
          id="code"
          rows={4}
          className="field"
          spellCheck={false}
          value={code}
          onChange={(event) => setCode(event.target.value)}
        />
        <button type="submit" className="btn" disabled={!code.trim()}>
          Open code
        </button>
      </form>

      <p className="border-t border-edge pt-4 text-sm">
        <button type="button" className="btn mr-3" onClick={onBatch}>
          Batch edit several saves
        </button>
        <span className="opacity-70">Set one value across many files at once.</span>
      </p>
    </div>
  );
}
