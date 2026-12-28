// Desktop only: says when a newer SaveForge is out and installs it on request.
import { getVersion } from "@tauri-apps/api/app";
import { relaunch } from "@tauri-apps/plugin-process";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { useEffect, useState } from "react";

interface Props {
  /** Asked before the app closes to update: false keeps unsaved work on screen. */
  mayRestart(): Promise<boolean>;
}

export function Updates({ mayRestart }: Props) {
  const [version, setVersion] = useState("");
  const [update, setUpdate] = useState<Update>();
  const [message, setMessage] = useState<string>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getVersion().then(setVersion);
    check().then(
      (found) => setUpdate(found ?? undefined),
      // Being offline at startup is normal; "Check for updates" reports why.
      () => {},
    );
  }, []);

  async function look() {
    setBusy(true);
    setMessage("Checking…");
    try {
      const found = await check();
      setUpdate(found ?? undefined);
      setMessage(found ? undefined : "You have the newest version.");
    } catch (error) {
      setMessage(`Couldn't check for updates: ${error}`);
    } finally {
      setBusy(false);
    }
  }

  async function install(found: Update) {
    if (!(await mayRestart())) return;
    setBusy(true);
    let total = 0;
    let received = 0;
    try {
      await found.downloadAndInstall((event) => {
        if (event.event === "Started") total = event.data.contentLength ?? 0;
        else if (event.event === "Progress") {
          received += event.data.chunkLength;
          const percent = total ? ` ${Math.floor((received / total) * 100)}%` : "";
          setMessage(`Downloading${percent}`);
        } else setMessage("Installing…");
      });
      // Windows has already closed the app for its installer by now.
      await relaunch();
    } catch (error) {
      setMessage(`The update failed: ${error}`);
      // Back to "Check for updates", so a retry reads the release afresh.
      setUpdate(undefined);
      setBusy(false);
    }
  }

  return (
    <div className="flex items-center gap-2">
      <span role="status" className="text-xs opacity-70">
        {message ?? (version && `Version ${version}`)}
      </span>
      {update ? (
        <button
          type="button"
          className="btn btn-primary"
          disabled={busy}
          onClick={() => install(update)}
        >
          Update to {update.version}
        </button>
      ) : (
        <button type="button" className="btn" disabled={busy} onClick={look}>
          Check for updates
        </button>
      )}
    </div>
  );
}
