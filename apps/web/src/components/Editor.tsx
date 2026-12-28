// One tab's save: format choice, views, undo/redo and the ways to get it back out.
import {
  backupName,
  decodeUtf8,
  type Edit,
  equalBytes,
  type Folder,
  fieldSession,
  hexSession,
  type Opened,
  printableText,
  type Session,
  saveOver,
  sessionBytes,
} from "@saveforge/core";
import { memo, useEffect, useId, useRef, useState } from "react";
import { canSaveOver, confirmed, download, pickFolder } from "../browser";
import { baseName, isDesktop, saveAs, save as saveToProject } from "../desktop";
import { ChangesView } from "./ChangesView";
import { HexView } from "./HexView";
import { RawView } from "./RawView";
import { TreeView } from "./TreeView";
import { ValuesView } from "./ValuesView";

export type OpenFile = Opened & {
  readonly name: string;
  readonly bytes: Uint8Array;
  readonly pasted: boolean;
  /** Where the file lives. Only the desktop app knows. */
  readonly path?: string;
};

type Tab = "values" | "browse" | "raw" | "hex" | "changes";

const TABS: Record<Tab, string> = {
  values: "Values",
  browse: "Browse",
  raw: "Raw JSON",
  hex: "Hex",
  changes: "Changes",
};

interface Status {
  readonly tone: "good" | "bad";
  readonly text: string;
}

/** What the window needs to know about a tab: for its marker, closing and comparing. */
export interface DocState {
  readonly session: Session;
  readonly dirty: boolean;
  /** Desktop: the file this tab saves to. */
  readonly path: string | undefined;
}

interface Props {
  id: number;
  file: OpenFile;
  /** Only the shown tab answers the keyboard. */
  active: boolean;
  /** Desktop only: the folder saves go into. */
  project: string | undefined;
  onState(id: number, state: DocState): void;
}

export const Editor = memo(function Editor({ id, file, active, project, onState }: Props) {
  const [session, setSession] = useState<Session>(file.session);
  const [tab, setTab] = useState<Tab>(file.session.kind === "hex" ? "hex" : "values");
  const [status, setStatus] = useState<Status | undefined>(
    file.notice ? { tone: "bad", text: file.notice } : undefined,
  );
  // Sessions change in place, so React has to be told to draw again.
  const [, setDrawn] = useState(0);
  const revision = useRef(0);
  const [savedRevision, setSavedRevision] = useState(0);
  /** What the file on disk is believed to hold. */
  const disk = useRef(file.bytes);
  /** Desktop: where that was last read from or written to. */
  const location = useRef(file.path);
  const folder = useRef<Folder>(undefined);
  /** Other tabs have the same controls, so lookups stay inside this one. */
  const root = useRef<HTMLDivElement>(null);
  const ids = useId();
  /** A held Ctrl+S must not start a second write over the first. */
  const writing = useRef(false);

  const changed = session.history.canUndo || session.source !== file.bytes;
  // After a save-over, undoing everything still leaves the disk out of date.
  const dirty = (changed || disk.current !== file.bytes) && revision.current !== savedRevision;
  // Follows "Save as", so the tab is always named for the file it writes.
  const path = location.current;
  const name = path ? baseName(path) : file.name;
  useEffect(() => {
    onState(id, { session, dirty, path });
  }, [id, session, dirty, path, onState]);

  function attempt(action: () => void) {
    try {
      action();
      setStatus(undefined);
      setDrawn((count) => count + 1);
    } catch (error) {
      setStatus({ tone: "bad", text: (error as Error).message });
    }
  }

  const change = (action: () => void) =>
    attempt(() => {
      action();
      revision.current++;
    });

  const onEdit = (edit: Edit) =>
    change(() => {
      if (session.kind === "fields") session.history.apply(edit);
    });

  const undo = () => change(() => session.history.undo());
  const redo = () => change(() => session.history.redo());

  /** Switches between raw bytes and the formats that recognise the file. */
  async function openAs(id: string, next: Tab) {
    const format = file.candidates.find((candidate) => candidate.id === id);
    // Leaving one format for another starts from the file again.
    if (format && session.kind === "fields" && changed) {
      if (!(await confirmed(`Reopen as ${format.name} and discard your changes?`))) return;
    }
    attempt(() => {
      if (id === "hex") {
        setSession(hexSession(sessionBytes(session)));
        setTab(next);
        return;
      }
      if (!format) return;
      let bytes = file.bytes;
      // Carry the byte edits over.
      if (session.kind === "hex" && !equalBytes(session.buffer.bytes, bytes)) {
        bytes = session.buffer.bytes.slice();
      }
      setSession(fieldSession(format, bytes));
      setTab(next);
    });
  }

  function show(next: Tab) {
    if (next === "hex" && session.kind === "fields") openAs("hex", next);
    else if (next !== "hex" && next !== "changes" && session.kind === "hex") {
      openAs(file.candidates[0]?.id ?? "", next);
    } else setTab(next);
  }

  /** The bytes to save, after committing the field being typed in. */
  function output(): Uint8Array | undefined {
    (document.activeElement as HTMLElement | null)?.blur();
    if (root.current?.querySelector('[aria-invalid="true"]')) {
      setStatus({ tone: "bad", text: "Fix the highlighted value first." });
      return undefined;
    }
    try {
      return sessionBytes(session);
    } catch (error) {
      setStatus({ tone: "bad", text: (error as Error).message });
      return undefined;
    }
  }

  function done(text: string, saved = revision.current) {
    setSavedRevision(saved);
    setStatus({ tone: "good", text });
  }

  /** One write at a time, with whatever goes wrong shown. */
  async function write(action: () => Promise<void>) {
    if (writing.current) return;
    writing.current = true;
    try {
      await action();
    } catch (error) {
      if ((error as Error).name !== "AbortError") {
        setStatus({ tone: "bad", text: (error as Error).message });
      }
    } finally {
      writing.current = false;
    }
  }

  const known = location.current ? { path: location.current, bytes: disk.current } : undefined;

  /** Desktop: `to` is the project-or-ask save, or "Save as", which always asks. */
  function saveFile(to: typeof saveAs) {
    const bytes = output();
    if (!bytes) return;
    const saved = revision.current;
    write(async () => {
      const result = await to(name, bytes, known);
      if (!result) return;
      location.current = result.path;
      disk.current = bytes.slice();
      const backup = result.backup ? `. Backup: ${result.backup}` : "";
      done(`Saved to ${result.path}${backup}`, saved);
    });
  }

  function downloadCopy() {
    const bytes = output();
    if (!bytes) return;
    const saved = revision.current;
    write(async () => {
      await download(file.name, bytes);
      done(`Downloaded ${file.name}.`, saved);
    });
  }

  function replaceOriginal() {
    const bytes = output();
    if (!bytes) return;
    const saved = revision.current;
    write(async () => {
      try {
        folder.current ??= await pickFolder();
        const backup = await saveOver(folder.current, file.name, disk.current, bytes, new Date());
        disk.current = bytes.slice();
        done(`Saved over ${file.name}. Backup: ${backup}`, saved);
      } catch (error) {
        folder.current = undefined;
        throw error;
      }
    });
  }

  function keepOriginal() {
    write(async () => {
      const name = backupName(file.name, new Date());
      if (isDesktop) await saveAs(name, file.bytes, known);
      else await download(name, file.bytes);
    });
  }

  const save = isDesktop ? () => saveFile(saveToProject) : downloadCopy;

  async function copy() {
    const bytes = output();
    if (!bytes) return;
    try {
      await navigator.clipboard.writeText(decodeUtf8(bytes));
      done("Copied the save code.");
    } catch (error) {
      setStatus({ tone: "bad", text: (error as Error).message });
    }
  }

  useEffect(() => {
    if (!active) return;
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target;
      const typing = target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement;
      const key = event.key.toLowerCase();
      if (event.ctrlKey || event.metaKey) {
        if (key === "s") {
          event.preventDefault();
          save();
        } else if (key === "z" || key === "y") {
          // Leave text undo to the browser while a field holds uncommitted typing.
          if (typing && target.value !== target.dataset.committed) return;
          event.preventDefault();
          if (key === "y" || event.shiftKey) redo();
          else undo();
        }
      } else if (key === "/" && !typing) {
        event.preventDefault();
        root.current?.querySelector<HTMLInputElement>("[data-search]")?.focus();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  const format = session.kind === "fields" ? session.format : undefined;
  const tabs = (Object.keys(TABS) as Tab[]).filter((id) => {
    if (id === "hex" || id === "changes") return true;
    if (file.candidates.length === 0) return false;
    const opened = (format ?? file.candidates[0])?.id;
    // Databases hold binary data, and a text file is already raw.
    return id !== "raw" || (opened !== "sqlite" && !opened?.endsWith("text"));
  });
  const textual =
    (file.pasted || /^(base64|lzstring)/.test(format?.id ?? "")) &&
    printableText(session.kind === "hex" ? session.buffer.bytes : session.source) !== undefined;

  return (
    <div ref={root} className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="mr-1 text-lg font-bold break-all">{name}</h1>
        <select
          className="field w-auto!"
          aria-label="Open as"
          value={format?.id ?? "hex"}
          onChange={(event) =>
            openAs(event.target.value, event.target.value === "hex" ? "hex" : "values")
          }
        >
          {file.candidates.map((candidate) => (
            <option key={candidate.id} value={candidate.id}>
              {candidate.name}
            </option>
          ))}
          <option value="hex">Raw bytes (hex)</option>
        </select>
        <span className="font-mono text-xs opacity-70">
          {dirty ? "● unsaved changes" : changed ? "saved" : "unchanged"}
        </span>
        {path && <span className="w-full font-mono text-xs break-all opacity-50">{path}</span>}
      </div>

      <div className="flex flex-wrap items-center gap-2 border border-edge bg-panel p-2">
        <button
          type="button"
          className="btn"
          disabled={!session.history.canUndo}
          aria-keyshortcuts="Control+Z"
          onClick={undo}
        >
          Undo
        </button>
        <button
          type="button"
          className="btn"
          disabled={!session.history.canRedo}
          aria-keyshortcuts="Control+Y"
          onClick={redo}
        >
          Redo
        </button>
        <span className="ml-auto flex flex-wrap gap-2">
          {!file.pasted && (
            <button type="button" className="btn" onClick={keepOriginal}>
              {isDesktop ? "Save original as…" : "Download backup"}
            </button>
          )}
          {textual && (
            <button type="button" className="btn" onClick={copy}>
              Copy code
            </button>
          )}
          {isDesktop && project && (
            <button type="button" className="btn" onClick={() => saveFile(saveAs)}>
              Save as…
            </button>
          )}
          {!isDesktop && canSaveOver && !file.pasted && (
            <button type="button" className="btn" onClick={replaceOriginal}>
              Save over original
            </button>
          )}
          <button
            type="button"
            className="btn btn-primary"
            aria-keyshortcuts="Control+S"
            onClick={save}
          >
            {!isDesktop ? "Download" : project ? "Save to project" : "Save…"}
          </button>
        </span>
      </div>

      {format?.id === "sqlite" && (
        <p className="border-l-4 border-accent bg-panel px-3 py-1 text-sm">
          Close the game first: only the database file itself is read and written.
        </p>
      )}
      {format?.id === "lzstring-sugarcube" && (
        <p className="border-l-4 border-accent bg-panel px-3 py-1 text-sm">
          These are the game variables at the point where you saved. If a value snaps back after
          loading, that scene sets it itself.
        </p>
      )}
      <p
        role="status"
        className={
          status
            ? `border-l-4 bg-panel px-3 py-1 text-sm ${
                status.tone === "good"
                  ? "border-success text-success-text"
                  : "border-danger text-danger-text"
              }`
            : "sr-only"
        }
      >
        {status?.text}
      </p>

      <div role="tablist" aria-label="Views" className="flex flex-wrap border-b border-edge">
        {tabs.map((view) => (
          <button
            key={view}
            type="button"
            role="tab"
            id={`${ids}-${view}`}
            aria-selected={tab === view}
            aria-controls={`${ids}-view`}
            className={`cursor-pointer border-b-4 px-4 py-2 text-sm font-medium ${
              tab === view ? "border-accent" : "border-transparent opacity-60 hover:opacity-100"
            }`}
            onClick={() => show(view)}
          >
            {TABS[view]}
          </button>
        ))}
      </div>

      <div id={`${ids}-view`} role="tabpanel" aria-labelledby={`${ids}-${tab}`}>
        {tab === "changes" && <ChangesView session={session} original={file.bytes} />}
        {tab === "hex" && session.kind === "hex" && (
          <HexView
            bytes={session.buffer.bytes}
            original={file.bytes}
            onSplice={(splice) => change(() => session.history.apply(splice))}
          />
        )}
        {session.kind === "fields" && tab === "values" && (
          <ValuesView root={session.doc.root} onEdit={onEdit} />
        )}
        {session.kind === "fields" && tab === "browse" && (
          <TreeView
            root={session.doc.root}
            onEdit={onEdit}
            fixedKeys={session.format.id === "sqlite"}
          />
        )}
        {session.kind === "fields" && tab === "raw" && (
          <RawView root={session.doc.root} onEdit={onEdit} />
        )}
      </div>
    </div>
  );
});
