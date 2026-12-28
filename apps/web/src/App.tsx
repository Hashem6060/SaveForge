import {
  encodeUtf8,
  type FormatRegistry,
  type Opened,
  openSave,
  type SaveFile,
} from "@saveforge/core";
import { useEffect, useRef, useState } from "react";
import { confirmed, initialTheme, loadRegistry, readFiles, setTheme, type Theme } from "./browser";
import { BatchScreen } from "./components/BatchScreen";
import { Editor, type OpenFile } from "./components/Editor";
import { Logo } from "./components/Logo";
import { OpenScreen } from "./components/OpenScreen";
import { Updates } from "./components/Updates";
import {
  type DiskSave,
  isDesktop,
  launchSaves,
  onCloseRequested,
  onSavesDropped,
  openSaves,
} from "./desktop";

type View =
  | { readonly screen: "open" }
  | { readonly screen: "editor"; readonly id: number; readonly file: OpenFile }
  | {
      readonly screen: "batch";
      readonly registry: FormatRegistry;
      readonly files: readonly SaveFile[];
    };

export function App() {
  const [view, setView] = useState<View>({ screen: "open" });
  const [problem, setProblem] = useState<string>();
  const [theme, setThemeState] = useState<Theme>(initialTheme);
  const unsaved = useRef(false);
  const opened = useRef(0);

  const canDiscard = async () =>
    !unsaved.current || (await confirmed("Discard your unsaved changes?"));

  async function open(files: readonly (SaveFile | DiskSave)[], pasted: boolean) {
    const [first] = files;
    if (!first || !(await canDiscard())) return;
    try {
      const registry = await loadRegistry();
      setProblem(undefined);
      unsaved.current = false;
      if (files.length > 1) {
        setView({ screen: "batch", registry, files });
        return;
      }
      const result: Opened = openSave(registry, first.bytes, first.name);
      opened.current++;
      setView({ screen: "editor", id: opened.current, file: { ...first, pasted, ...result } });
    } catch (error) {
      setProblem((error as Error).message);
    }
  }

  async function openBatch(files: readonly SaveFile[]) {
    try {
      setView({ screen: "batch", registry: await loadRegistry(), files });
      setProblem(undefined);
    } catch (error) {
      setProblem((error as Error).message);
    }
  }

  async function home() {
    if (!(await canDiscard())) return;
    unsaved.current = false;
    setView({ screen: "open" });
  }

  async function openFromDisk(loading: Promise<DiskSave[]>) {
    try {
      await open(await loading, false);
    } catch (error) {
      setProblem((error as Error).message);
    }
  }

  async function addDropped(loading: Promise<readonly SaveFile[]>) {
    try {
      const files = await loading;
      if (view.screen === "batch") setView({ ...view, files: [...view.files, ...files] });
      else await open(files, false);
    } catch (error) {
      setProblem((error as Error).message);
    }
  }

  // The desktop listeners are set up once but must see the current screen.
  const latest = useRef({ addDropped, openFromDisk, canDiscard });
  latest.current = { addDropped, openFromDisk, canDiscard };

  useEffect(() => {
    if (!isDesktop) return;
    latest.current.openFromDisk(launchSaves());
    const listening = [
      onSavesDropped((paths) => latest.current.addDropped(openSaves(paths))),
      onCloseRequested(() => latest.current.canDiscard()),
    ];
    return () => {
      for (const stop of listening) stop.then((unlisten) => unlisten());
    };
  }, []);

  // A file dropped anywhere opens; several go to batch edit.
  useEffect(() => {
    const allow = (event: DragEvent) => event.preventDefault();
    const drop = (event: DragEvent) => {
      event.preventDefault();
      addDropped(readFiles(event.dataTransfer?.files ?? []));
    };
    const leave = (event: BeforeUnloadEvent) => {
      if (unsaved.current) event.preventDefault();
    };
    window.addEventListener("dragover", allow);
    window.addEventListener("drop", drop);
    window.addEventListener("beforeunload", leave);
    return () => {
      window.removeEventListener("dragover", allow);
      window.removeEventListener("drop", drop);
      window.removeEventListener("beforeunload", leave);
    };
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
        {isDesktop && <Updates mayRestart={canDiscard} />}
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

      <main className="flex-1 py-5">
        {problem && (
          <p role="alert" className="problem mb-4">
            {problem}
          </p>
        )}
        {view.screen === "open" && (
          <OpenScreen
            onFiles={(files) => open(files, false)}
            onDisk={openFromDisk}
            onPaste={(code) => open([{ name: "save-code.txt", bytes: encodeUtf8(code) }], true)}
            onBatch={() => openBatch([])}
          />
        )}
        {view.screen === "editor" && (
          <Editor key={view.id} file={view.file} unsaved={unsaved} onClose={home} />
        )}
        {view.screen === "batch" && (
          <BatchScreen
            registry={view.registry}
            files={view.files}
            onFiles={(files) => setView({ ...view, files })}
            onClose={home}
          />
        )}
      </main>
    </div>
  );
}
