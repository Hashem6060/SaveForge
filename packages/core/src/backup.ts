// Replacing a save on disk without ever being able to lose it. The host supplies the folder.
import { equalBytes } from "./bytes";

export interface Folder {
  /** Undefined when there is no such file. */
  read(name: string): Promise<Uint8Array | undefined>;
  write(name: string, bytes: Uint8Array): Promise<void>;
  list(): Promise<string[]>;
  remove(name: string): Promise<void>;
}

export const BACKUPS_KEPT = 5;
const STAMP = String.raw`\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d-\d{3}Z`;

export function backupName(name: string, when: Date): string {
  return `${name}.${when.toISOString().replace(/[:.]/g, "-")}.bak`;
}

/**
 * Writes `name` into `folder` without replacing anything the caller has not seen: `known`
 * is what it believes is there. Undefined, with nothing written, when something else is.
 */
export async function saveInto(
  folder: Folder,
  name: string,
  known: Uint8Array | undefined,
  next: Uint8Array,
  when: Date,
): Promise<{ readonly backup: string | undefined } | undefined> {
  const current = await folder.read(name);
  if (!current) {
    await folder.write(name, next);
    const written = await folder.read(name);
    if (!written || !equalBytes(written, next)) throw new Error(`Writing "${name}" failed`);
    return { backup: undefined };
  }
  if (!known || !equalBytes(current, known)) return undefined;
  return { backup: await saveOver(folder, name, current, next, when) };
}

/**
 * Backs up `name`, writes `next` over it and prunes old backups. Refuses unless the file
 * still holds `expected`: it may have been saved again, or this may be another folder.
 * Returns the backup's name.
 */
export async function saveOver(
  folder: Folder,
  name: string,
  expected: Uint8Array,
  next: Uint8Array,
  when: Date,
): Promise<string> {
  const current = await folder.read(name);
  if (!current) throw new Error(`There is no "${name}" in that folder`);
  if (!equalBytes(current, expected)) {
    throw new Error(`"${name}" in that folder is not the file you opened, or has changed since`);
  }

  const backup = backupName(name, when);
  if (await folder.read(backup)) throw new Error(`"${backup}" already exists`);
  await folder.write(backup, current);
  const copied = await folder.read(backup);
  if (!copied || !equalBytes(copied, current)) {
    throw new Error("The backup could not be verified, so the save was left alone");
  }

  await folder.write(name, next);
  const written = await folder.read(name);
  if (!written || !equalBytes(written, next)) {
    throw new Error(`Writing "${name}" failed. Your original is in "${backup}"`);
  }

  const own = new RegExp(`^${STAMP}\\.bak$`);
  const backups = (await folder.list())
    .filter((file) => file.startsWith(`${name}.`) && own.test(file.slice(name.length + 1)))
    .sort();
  for (const old of backups.slice(0, -BACKUPS_KEPT)) await folder.remove(old);
  return backup;
}
