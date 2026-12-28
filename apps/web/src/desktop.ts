// The desktop app's side of things: files with real paths, the window's close button
// and dropped files. Nothing here runs in a browser.
import { type Folder, type SaveFile, saveOver } from "@saveforge/core";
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

/** Writes where the user chooses, backing up what was there. Undefined when cancelled. */
export async function saveAs(name: string, bytes: Uint8Array): Promise<string | undefined> {
  const path = await call<string | null>("pick_save_path", { name });
  if (!path) return undefined;
  const folder = diskFolder(path);
  const chosen = baseName(path);
  const current = await folder.read(chosen);
  if (current) await saveOver(folder, chosen, current, bytes, new Date());
  else await folder.write(chosen, bytes);
  return path;
}

export function onSavesDropped(handle: (paths: string[]) => void): Promise<() => void> {
  return listen<string[]>("saves-dropped", (event) => handle(event.payload));
}

export function onCloseRequested(mayClose: () => Promise<boolean>): Promise<() => void> {
  return getCurrentWindow().onCloseRequested(async (event) => {
    if (!(await mayClose())) event.preventDefault();
  });
}
