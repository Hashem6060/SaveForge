import {
  type BatchResult,
  batchEdit,
  type FormatRegistry,
  type SaveFile,
  zipFiles,
} from "@saveforge/core";
import { useMemo, useState } from "react";
import { download, readFiles } from "../browser";
import { isDesktop } from "../desktop";

interface Props {
  registry: FormatRegistry;
  files: readonly SaveFile[];
  onFiles(files: readonly SaveFile[]): void;
  onClose(): void;
}

/** One rule, many saves. The originals are never written; the results come as a zip. */
export function BatchScreen({ registry, files, onFiles, onClose }: Props) {
  const [path, setPath] = useState("");
  const [value, setValue] = useState("");
  const [preview, setPreview] = useState<{ files: readonly SaveFile[]; results: BatchResult[] }>();
  const [outcome, setOutcome] = useState<{ tone: "good" | "bad"; text: string }>();
  // Detection reads the whole file, so not on every keystroke.
  const formats = useMemo(
    () => files.map(({ name, bytes }) => registry.detect(bytes, name)[0]?.format.name),
    [files, registry],
  );
  // A preview only describes the files it was made from.
  const results = preview?.files === files ? preview.results : undefined;
  const edited = results?.flatMap(({ name, bytes }) => (bytes ? [{ name, bytes }] : [])) ?? [];

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex items-center gap-2">
        <h1 className="text-2xl font-bold">Batch edit</h1>
        <button type="button" className="btn ml-auto" onClick={onClose}>
          Back
        </button>
      </div>

      <label className="btn focus-within:border-accent">
        Add save files
        <input
          type="file"
          multiple
          className="sr-only"
          onChange={async (event) => {
            const input = event.currentTarget;
            onFiles([...files, ...(await readFiles(input.files ?? []))]);
            input.value = "";
          }}
        />
      </label>

      {files.length === 0 ? (
        <p className="text-sm opacity-70">Choose or drop the saves you want to change.</p>
      ) : (
        <ul className="divide-y divide-edge border border-edge bg-panel text-sm">
          {files.map((file, index) => {
            const result = results?.[index];
            return (
              // biome-ignore lint/suspicious/noArrayIndexKey: two files may share a name.
              <li key={index} className="flex flex-wrap items-center gap-2 px-3 py-2">
                <span className="font-medium break-all">{file.name}</span>
                <span className="font-mono text-xs text-data-text">
                  {formats[index] ?? "not recognised"}
                </span>
                {result && (
                  <span className={result.error ? "problem" : "font-mono"}>
                    {result.error ??
                      `${result.changed} ${result.changed === 1 ? "value changes" : "values change"}`}
                  </span>
                )}
                <button
                  type="button"
                  className="btn ml-auto"
                  aria-label={`Remove ${file.name}`}
                  onClick={() => onFiles(files.filter((_, i) => i !== index))}
                >
                  Remove
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <form
        className="space-y-3 border border-edge bg-panel p-3"
        onSubmit={(event) => {
          event.preventDefault();
          setPreview({ files, results: batchEdit(registry, files, { path, value }) });
          setOutcome(undefined);
        }}
      >
        <label className="block text-sm">
          <span className="font-medium">Which value</span>
          <input
            className="field mt-1"
            placeholder="stores.wood"
            required
            value={path}
            onChange={(event) => {
              setPath(event.target.value);
              setPreview(undefined);
            }}
          />
          <span className="mt-1 block opacity-70">
            Names joined by dots. <code>*</code> stands for one name and <code>**</code> for any
            number: <code>auth.*.last_login</code>, <code>**.money</code>.
          </span>
        </label>
        <label className="block text-sm">
          <span className="font-medium">New value</span>
          <input
            className="field mt-1"
            value={value}
            onChange={(event) => {
              setValue(event.target.value);
              setPreview(undefined);
            }}
          />
        </label>
        <div className="flex flex-wrap gap-2">
          <button type="submit" className="btn" disabled={files.length === 0}>
            Preview
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={edited.length === 0}
            onClick={async () => {
              try {
                const target = await download("saveforge-batch.zip", zipFiles(edited));
                if (target) setOutcome({ tone: "good", text: `Saved ${target}` });
              } catch (error) {
                setOutcome({ tone: "bad", text: (error as Error).message });
              }
            }}
          >
            {isDesktop ? "Save" : "Download"} {edited.length} edited (.zip)
          </button>
        </div>
        <p
          role="status"
          className={outcome?.tone === "bad" ? "problem" : "text-sm text-success-text"}
        >
          {outcome?.text}
        </p>
      </form>
    </div>
  );
}
