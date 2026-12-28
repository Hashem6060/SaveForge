import type { SaveFile } from "@saveforge/core";
import { useEffect, useState } from "react";
import { readFiles } from "../browser";
import { baseName, type DiskSave, isDesktop, openSaves, pickSaves, recentSaves } from "../desktop";

interface Props {
  onFiles(files: SaveFile[]): void;
  /** Desktop only: saves being read from disk. */
  onDisk(loading: Promise<DiskSave[]>): void;
  onPaste(code: string): void;
  onBatch(): void;
}

export function OpenScreen({ onFiles, onDisk, onPaste, onBatch }: Props) {
  const [code, setCode] = useState("");
  const [recent, setRecent] = useState<string[]>([]);

  useEffect(() => {
    // Without a readable list there is simply nothing to offer.
    if (isDesktop) recentSaves().then(setRecent, () => setRecent([]));
  }, []);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-3xl font-bold">Open any save. Forge it into whatever you want.</h1>
        <p className="mt-2 opacity-70">
          Twine (SugarCube) saves, JSON, Base64 and LZString save codes, gzip saves, SQLite
          databases and plain text open as editable values. Anything else opens in the hex editor.
        </p>
      </div>

      {isDesktop ? (
        <div className="border-2 border-dashed border-edge bg-panel px-6 py-10 text-center">
          <button type="button" className="btn btn-primary" onClick={() => onDisk(pickSaves())}>
            Choose a save file
          </button>
          <span className="mt-3 block text-sm opacity-70">or drop it anywhere on this window</span>
        </div>
      ) : (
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
      )}

      {recent.length > 0 && (
        <section aria-labelledby="recent">
          <h2 id="recent" className="font-medium">
            Recent
          </h2>
          <ul className="mt-2 divide-y divide-edge border border-edge bg-panel">
            {recent.map((path) => (
              <li key={path}>
                <button
                  type="button"
                  className="block w-full cursor-pointer px-3 py-2 text-left hover:text-accent-text"
                  onClick={() => onDisk(openSaves([path]))}
                >
                  <span className="font-medium break-all">{baseName(path)}</span>
                  <span className="block font-mono text-xs break-all opacity-60">{path}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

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
