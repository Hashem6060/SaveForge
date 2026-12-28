// The window: a row of tabs, each holding its own save, batch edit or comparison.
import { encodeUtf8, type FormatRegistry, openSave, type SaveFile } from "@saveforge/core";
import { useCallback, useEffect, useRef, useState } from "react";
import { confirmed, initialTheme, loadRegistry, readFiles, setTheme, type Theme } from "./browser";
import { BatchScreen } from "./components/BatchScreen";
import { type Comparable, CompareView } from "./components/CompareView";
import { type DocState, Editor, type OpenFile } from "./components/Editor";
import { Logo } from "./components/Logo";
import { OpenScreen } from "./components/OpenScreen";
import { ProjectBar } from "./components/ProjectBar";
import { TabStrip } from "./components/TabStrip";
import { Updates } from "./components/Updates";
import {
  baseName,
  closeProject,
  type DiskSave,
  isDesktop,
  launchSaves,
  onCloseRequested,
  onSavesDropped,
  openSaves,
  pickProject,
  projectFolder,
} from "./desktop";

type Tab =
  | { readonly id: number; readonly kind: "open" }
  | { readonly id: number; readonly kind: "editor"; readonly file: OpenFile }
  | {
      readonly id: number;
      readonly kind: "batch";
      readonly registry: FormatRegistry;
      readonly files: readonly SaveFile[];
    }
  | {
      readonly id: number;
      readonly kind: "compare";
      readonly left: number;
      readonly right: number;
    };

interface Workspace {
  readonly tabs: readonly Tab[];
  readonly active: number;
}

const TITLES = { open: "New tab", batch: "Batch edit", compare: "Compare" };

let lastId = 0;
const newOpenTab = (): Tab => ({ id: ++lastId, kind: "open" });
/** Files named on the command line are opened once, however often React mounts. */
let launched = false;

/** Lets the field being typed in commit, so nothing typed is closed away unnoticed. */
async function commitTyping(): Promise<void> {
  (document.activeElement as HTMLElement | null)?.blur();
  const { promise, resolve } = Promise.withResolvers<void>();
  setTimeout(resolve);
  await promise;
}

export function App() {
  const [{ tabs, active }, setWorkspace] = useState<Workspace>(() => {
    const first = newOpenTab();
    return { tabs: [first], active: first.id };
  });
  const [problem, setProblem] = useState<string>();
  const [theme, setThemeState] = useState<Theme>(initialTheme);
  const [project, setProject] = useState<string>();
  /** What each editor tab holds, as it last reported. */
  const docs = useRef(new Map<number, DocState>());
  const [, setDrawn] = useState(0);

  const onState = useCallback((id: number, state: DocState) => {
    docs.current.set(id, state);
    setDrawn((count) => count + 1);
  }, []);

  const report = (error: unknown) => setProblem((error as Error).message);

  // Tabs can share a file name, so later ones are numbered.
  const seen = new Map<string, number>();
  const labels = tabs.map((tab) => {
    const doc = docs.current.get(tab.id);
    let name = tab.kind === "editor" ? tab.file.name : TITLES[tab.kind];
    if (doc?.path) name = baseName(doc.path);
    const count = (seen.get(name) ?? 0) + 1;
    seen.set(name, count);
    const label = count === 1 ? name : `${name} (${count})`;
    return { id: tab.id, label, title: doc?.path ?? label, dirty: doc?.dirty ?? false };
  });

  /** May the whole window go, for closing or updating? */
  async function canClose(): Promise<boolean> {
    await commitTyping();
    const count = [...docs.current.values()].filter((doc) => doc.dirty).length;
    if (count === 0) return true;
    const what = count === 1 ? "A tab has" : `${count} tabs have`;
    return confirmed(`${what} unsaved changes. Close SaveForge anyway?`);
  }

  function activate(id: number) {
    (document.activeElement as HTMLElement | null)?.blur();
    setWorkspace((workspace) => ({ ...workspace, active: id }));
  }

  /** Puts new tabs where the active "New tab" is, or at the end, and shows the first. */
  function place(made: readonly Tab[]) {
    const [first] = made;
    if (!first) return;
    setWorkspace((workspace) => {
      const at = workspace.tabs.findIndex(
        (tab) => tab.id === workspace.active && tab.kind === "open",
      );
      const next = at < 0 ? [...workspace.tabs, ...made] : workspace.tabs.toSpliced(at, 1, ...made);
      return { tabs: next, active: first.id };
    });
  }

  function update(changed: Tab) {
    setWorkspace((workspace) => ({
      ...workspace,
      tabs: workspace.tabs.map((tab) => (tab.id === changed.id ? changed : tab)),
    }));
  }

  /** Each file gets its own tab, even one that is already open. */
  async function openFiles(files: readonly (SaveFile | DiskSave)[], pasted: boolean) {
    try {
      const registry = await loadRegistry();
      setProblem(undefined);
      place(
        files.map((file) => ({
          id: ++lastId,
          kind: "editor",
          file: { ...file, pasted, ...openSave(registry, file.bytes, file.name) },
        })),
      );
    } catch (error) {
      report(error);
    }
  }

  async function openBatch() {
    try {
      const registry = await loadRegistry();
      setProblem(undefined);
      place([{ id: ++lastId, kind: "batch", registry, files: [] }]);
    } catch (error) {
      report(error);
    }
  }

  /** Dropped or picked files: into the batch being shown, otherwise into new tabs. */
  async function addFiles(loading: Promise<readonly SaveFile[]>) {
    try {
      const files = await loading;
      const shown = tabs.find((tab) => tab.id === active);
      if (shown?.kind === "batch") update({ ...shown, files: [...shown.files, ...files] });
      else await openFiles(files, false);
    } catch (error) {
      report(error);
    }
  }

  async function close(id: number) {
    await commitTyping();
    if (docs.current.get(id)?.dirty) {
      const label = labels.find((tab) => tab.id === id)?.label;
      if (!(await confirmed(`Close ${label} and discard its changes?`))) return;
    }
    docs.current.delete(id);
    const spare = newOpenTab();
    setWorkspace((workspace) => {
      const at = workspace.tabs.findIndex((other) => other.id === id);
      const rest = workspace.tabs.filter((other) => other.id !== id);
      if (rest.length === 0) return { tabs: [spare], active: spare.id };
      const neighbour = rest[Math.min(at, rest.length - 1)] ?? spare;
      return { tabs: rest, active: workspace.active === id ? neighbour.id : workspace.active };
    });
  }

  function newTab() {
    (document.activeElement as HTMLElement | null)?.blur();
    place([newOpenTab()]);
  }

  /** The logo goes to a "New tab", reusing one that is already open. */
  function home() {
    const existing = tabs.find((tab) => tab.kind === "open");
    if (existing) activate(existing.id);
    else newTab();
  }

  const editors = tabs.filter((tab) => tab.kind === "editor");

  function compare() {
    (document.activeElement as HTMLElement | null)?.blur();
    const at = Math.max(
      0,
      editors.findIndex((tab) => tab.id === active),
    );
    const left = editors[at];
    const right = editors[(at + 1) % editors.length];
    if (!left || !right) return;
    const existing = tabs.find((tab) => tab.kind === "compare");
    const tab: Tab = {
      id: existing?.id ?? ++lastId,
      kind: "compare",
      left: left.id,
      right: right.id,
    };
    if (existing) {
      update(tab);
      activate(tab.id);
    } else place([tab]);
  }

  // The desktop listeners are set up once but must see the current tabs.
  const latest = useRef({ addFiles, canClose });
  latest.current = { addFiles, canClose };

  useEffect(() => {
    if (!isDesktop) return;
    if (!launched) {
      launched = true;
      latest.current.addFiles(launchSaves());
      projectFolder().then(
        (folder) => setProject(folder ?? undefined),
        (error) => setProblem((error as Error).message),
      );
    }
    const listening = [
      onSavesDropped((paths) => latest.current.addFiles(openSaves(paths))),
      onCloseRequested(() => latest.current.canClose()),
    ];
    return () => {
      for (const stop of listening) stop.then((unlisten) => unlisten());
    };
  }, []);

  // A file dropped anywhere opens in its own tab.
  useEffect(() => {
    const allow = (event: DragEvent) => event.preventDefault();
    const drop = (event: DragEvent) => {
      event.preventDefault();
      addFiles(readFiles(event.dataTransfer?.files ?? []));
    };
    const leave = (event: BeforeUnloadEvent) => {
      if ([...docs.current.values()].some((doc) => doc.dirty)) event.preventDefault();
    };
    const keys = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return;
      const key = event.key.toLowerCase();
      if (key === "t") newTab();
      else if (key === "w") close(active);
      else if (key === "tab") {
        const at = tabs.findIndex((tab) => tab.id === active);
        const next = tabs[(at + (event.shiftKey ? -1 : 1) + tabs.length) % tabs.length];
        if (next) activate(next.id);
      } else return;
      event.preventDefault();
    };
    window.addEventListener("dragover", allow);
    window.addEventListener("drop", drop);
    window.addEventListener("beforeunload", leave);
    window.addEventListener("keydown", keys);
    return () => {
      window.removeEventListener("dragover", allow);
      window.removeEventListener("drop", drop);
      window.removeEventListener("beforeunload", leave);
      window.removeEventListener("keydown", keys);
    };
  });

  const comparable: Comparable[] = labels.flatMap(({ id, label }) => {
    const doc = docs.current.get(id);
    return doc ? [{ id, label, session: doc.session }] : [];
  });

  return (
    <div className="mx-auto flex min-h-screen max-w-6xl flex-col px-4 sm:px-6">
      <header className="flex items-center gap-3 border-b border-edge py-3">
        <button type="button" className="flex cursor-pointer items-center gap-2" onClick={home}>
          <Logo />
          <span className="text-xl font-bold tracking-tight">
            Save<span className="text-accent-text">Forge</span>
          </span>
        </button>
        <span className="hidden text-sm opacity-60 sm:inline">
          Your files stay on this computer
        </span>
        <span className="ml-auto" />
        {isDesktop && <Updates mayRestart={canClose} />}
        <button
          type="button"
          className="btn"
          onClick={() => {
            const next = theme === "dark" ? "light" : "dark";
            setTheme(next);
            setThemeState(next);
          }}
        >
          {theme === "dark" ? "Light theme" : "Dark theme"}
        </button>
      </header>

      {isDesktop && (
        <ProjectBar
          project={project}
          onChoose={() => pickProject().then((folder) => folder && setProject(folder), report)}
          onCloseProject={() => closeProject().then(() => setProject(undefined), report)}
        />
      )}

      <TabStrip
        tabs={labels}
        active={active}
        canCompare={editors.length > 1}
        onSelect={activate}
        onClose={close}
        onNew={newTab}
        onCompare={compare}
      />

      <main className="flex-1 py-5">
        {problem && (
          <p role="alert" className="problem mb-4">
            {problem}
          </p>
        )}
        {/* Hidden tabs stay mounted: their search, open branches and undo survive. */}
        {tabs.map((tab) => (
          <div
            key={tab.id}
            id={`file-panel-${tab.id}`}
            role="tabpanel"
            aria-labelledby={`file-tab-${tab.id}`}
            hidden={tab.id !== active}
          >
            {tab.kind === "open" && tab.id === active && (
              <OpenScreen
                onFiles={(files) => openFiles(files, false)}
                onDisk={addFiles}
                onPaste={(code) =>
                  openFiles([{ name: "save-code.txt", bytes: encodeUtf8(code) }], true)
                }
                onBatch={openBatch}
              />
            )}
            {tab.kind === "editor" && (
              <Editor
                id={tab.id}
                file={tab.file}
                active={tab.id === active}
                project={project}
                onState={onState}
              />
            )}
            {tab.kind === "batch" && (
              <BatchScreen
                registry={tab.registry}
                files={tab.files}
                onFiles={(files) => update({ ...tab, files })}
              />
            )}
            {tab.kind === "compare" && tab.id === active && (
              <CompareView
                choices={comparable}
                left={tab.left}
                right={tab.right}
                onPick={(left, right) => update({ ...tab, left, right })}
              />
            )}
          </div>
        ))}
      </main>
    </div>
  );
}
