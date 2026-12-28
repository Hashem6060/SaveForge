// Everything that talks to the browser: files, downloads, folders, theme and the SQLite engine.
// The desktop app runs this too; what differs there is in desktop.ts.
import {
  createDefaultRegistry,
  type Folder,
  type FormatRegistry,
  type SaveFile,
} from "@saveforge/core";
import initSqlJs from "sql.js";
import wasmUrl from "sql.js/dist/sql-wasm-browser.wasm?url";
import { isDesktop, save } from "./desktop";

let registry: Promise<FormatRegistry> | undefined;

/** Loads SQLite on first use; a failed load is retried next time. */
export function loadRegistry(): Promise<FormatRegistry> {
  registry ??= initSqlJs({ locateFile: () => wasmUrl }).then(createDefaultRegistry, (error) => {
    registry = undefined;
    throw error;
  });
  return registry;
}

export function readFiles(files: Iterable<File>): Promise<SaveFile[]> {
  return Promise.all(
    Array.from(files, async (file) => ({
      name: file.name,
      bytes: new Uint8Array(await file.arrayBuffer()),
    })),
  );
}

/**
 * Hands the bytes to the user: a download in the browser; on the desktop, into the project
 * folder or wherever they choose. Resolves to where they went, or undefined on cancel.
 */
export async function download(name: string, bytes: Uint8Array): Promise<string | undefined> {
  if (isDesktop) return (await save(name, bytes))?.path;
  const url = URL.createObjectURL(new Blob([bytes as BlobPart]));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  // Revoking at once can cancel the download before it starts.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return name;
}

/** The desktop shell replaces `confirm` with a dialog that answers later, so always await it. */
export async function confirmed(question: string): Promise<boolean> {
  return await confirm(question);
}

export const canSaveOver = "showDirectoryPicker" in window;

export async function pickFolder(): Promise<Folder> {
  const directory = await window.showDirectoryPicker({ id: "saveforge", mode: "readwrite" });
  return {
    async read(name) {
      try {
        const file = await (await directory.getFileHandle(name)).getFile();
        return new Uint8Array(await file.arrayBuffer());
      } catch (error) {
        if ((error as DOMException).name === "NotFoundError") return undefined;
        throw error;
      }
    },
    async write(name, bytes) {
      const handle = await directory.getFileHandle(name, { create: true });
      // The browser writes a temporary file and swaps it in on close.
      const writer = await handle.createWritable();
      await writer.write(bytes as FileSystemWriteChunkType);
      await writer.close();
    },
    async list() {
      const names: string[] = [];
      for await (const name of directory.keys()) names.push(name);
      return names;
    },
    remove: (name) => directory.removeEntry(name),
  };
}

export type Theme = "dark" | "light";

export function setTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
  localStorage.setItem("theme", theme);
}

export function initialTheme(): Theme {
  const stored = localStorage.getItem("theme");
  if (stored === "dark" || stored === "light") return stored;
  return matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
}
