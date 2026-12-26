// File System Access API, not yet in TypeScript's DOM library. Chromium only.
interface Window {
  showDirectoryPicker(options: {
    id: string;
    mode: "readwrite";
  }): Promise<FileSystemDirectoryHandle>;
}
