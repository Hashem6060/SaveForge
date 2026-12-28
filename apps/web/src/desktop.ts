// The desktop app's side of things: files with real paths, the project folder, the
// window's close button and dropped files. Nothing here runs in a browser.
import { equalBytes, type Folder, type SaveFile, saveInto, saveOver } from "@saveforge/core";
import { type InvokeArgs, type InvokeOptions, invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";

export const isDesktop = isTauri();

/** A save that knows where it lives, so it can be written back. */
export type DiskSave = SaveFile & { readonly path: string };

export function baseName(path: string): string {
  return path.slice(Math.max(path.lastIndexOf("\\"), path.lastIndexOf("/")) + 1);
}

async function call<T>(command: string, args?: InvokeArgs, options?: InvokeOptions): Promise<T> {
  try {
    return await invoke<T>(command, args, options);
  } catch (error) {
    // Rust commands reject with plain text.
    throw new Error(String(error));
  }
}

export function openSaves(paths: readonly string[]): Promise<DiskSave[]> {
  return Promise.all(
    paths.map(async (path) => ({
      path,
      name: baseName(path),
      bytes: new Uint8Array(await call<ArrayBuffer>("open_save", { path })),
    })),
  );
}

export const pickSaves = () => call<string[]>("pick_saves").then(openSaves);
export const launchSaves = () => call<string[]>("launch_saves").then(openSaves);
export const recentSaves = () => call<string[]>("recent_saves");

/** The folder around an opened save. Rust only allows that save and its backups. */
export function diskFolder(save: string): Folder {
  return {
    async read(name) {
      try {
        return new Uint8Array(await call<ArrayBuffer>("folder_read", { save, name }));
      } catch (error) {
        if ((error as Error).message === "NotFound") return undefined;
        throw error;
      }
    },
    write: (name, bytes) =>
      call("folder_write", bytes, {
        headers: { save: encodeURIComponent(save), name: encodeURIComponent(name) },
      }),
    list: () => call("folder_list", { save }),
    remove: (name) => call("folder_remove", { save, name }),
  };
}

export const projectFolder = () => call<string | null>("project");
export const pickProject = () => call<string | null>("pick_project");
export const closeProject = () => call<void>("close_project");

/** A file as SaveForge last read or wrote it. */
export interface OnDisk {
  readonly path: string;
  readonly bytes: Uint8Array;
}

export interface Saved {
  readonly path: string;
  /** Name of the copy of what was there before, kept next to it. */
  readonly backup: string | undefined;
}

/** Asks where to write, backing up whatever is there. Undefined when cancelled. */
export async function saveAs(
  name: string,
  bytes: Uint8Array,
  known?: OnDisk,
): Promise<Saved | undefined> {
  const path = await call<string | null>("pick_save_path", { name, beside: known?.path ?? null });
  if (!path) return undefined;
  const folder = diskFolder(path);
  const chosen = baseName(path);
  const current = await folder.read(chosen);
  if (!current) {
    await folder.write(chosen, bytes);
    return { path, backup: undefined };
  }
  // The game may have saved again since. The dialog's own "replace?" cannot know that.
  const stale = path === known?.path && !equalBytes(current, known.bytes);
  const question = `"${chosen}" has changed since SaveForge read it. Replace it? A backup is kept.`;
  // The desktop shell's confirm answers later.
  if (stale && !(await confirm(question))) return undefined;
  return { path, backup: await saveOver(folder, chosen, current, bytes, new Date()) };
}

/**
 * Writes into the project folder. Asks instead when there is no project, or when the file
 * there is not the one `known` describes.
 */
export async function save(
  name: string,
  bytes: Uint8Array,
  known?: OnDisk,
): Promise<Saved | undefined> {
  const path = await call<string | null>("project_file", { name });
  if (path) {
    const expected = known?.path === path ? known.bytes : undefined;
    const written = await saveInto(diskFolder(path), name, expected, bytes, new Date());
    if (written) return { path, ...written };
  }
  return saveAs(name, bytes, known);
}

export function onSavesDropped(handle: (paths: string[]) => void): Promise<() => void> {
  return listen<string[]>("saves-dropped", (event) => handle(event.payload));
}

export function onCloseRequested(mayClose: () => Promise<boolean>): Promise<() => void> {
  return getCurrentWindow().onCloseRequested(async (event) => {
    if (!(await mayClose())) event.preventDefault();
  });
}
