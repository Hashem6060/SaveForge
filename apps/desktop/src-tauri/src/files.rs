//! File access for the window. It never names a path of its own accord: Rust hands out
//! the saves the user picked, dropped, passed on the command line or opened before, plus
//! plain file names inside the project folder the user chose. Next to each of those only
//! that save's backups can be touched.

use std::collections::HashSet;
use std::ffi::OsStr;
use std::fs::{self, File};
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use percent_encoding::percent_decode_str;
use tauri::ipc::{InvokeBody, Request, Response};
use tauri::{AppHandle, Manager, State};
use tauri_plugin_dialog::DialogExt;

const RECENT_KEPT: usize = 8;
/// Opening several saves at once must not interleave updates of the recent list.
static RECENT: Mutex<()> = Mutex::new(());

#[derive(Default)]
pub struct Granted(Mutex<HashSet<PathBuf>>);

impl Granted {
    /// Allows the files that exist and returns them as the window will name them.
    pub fn grant(&self, paths: impl IntoIterator<Item = PathBuf>) -> Vec<String> {
        paths
            .into_iter()
            .filter(|path| path.is_file())
            .filter_map(|path| self.allow(path))
            .collect()
    }

    fn allow(&self, path: PathBuf) -> Option<String> {
        let text = path.to_str()?.to_owned();
        self.0.lock().unwrap().insert(path);
        Some(text)
    }

    /// The file `name` next to the granted `save`: the save itself or one of its backups.
    fn sibling(&self, save: &str, name: &str) -> Result<PathBuf, String> {
        let save = Path::new(save);
        if !self.0.lock().unwrap().contains(save) {
            return Err("That file was not opened in SaveForge".into());
        }
        if !belongs(save, name) {
            return Err(format!("\"{name}\" is not this save or one of its backups"));
        }
        Ok(save.with_file_name(name))
    }
}

fn belongs(save: &Path, name: &str) -> bool {
    let Some(own) = save.file_name().and_then(|own| own.to_str()) else {
        return false;
    };
    name == own
        || name.strip_prefix(own).is_some_and(|rest| {
            rest.starts_with('.') && rest.ends_with(".bak") && !rest.contains(['/', '\\', ':'])
        })
}

/// Writes a temporary file and swaps it in, so a crash never leaves half a save.
fn write_atomic(path: &Path, bytes: &[u8]) -> io::Result<()> {
    let mut temp = path.as_os_str().to_owned();
    temp.push(".saveforge-tmp");
    let temp = PathBuf::from(temp);
    let written = File::create(&temp).and_then(|mut file| {
        file.write_all(bytes)?;
        file.sync_all()?;
        drop(file);
        fs::rename(&temp, path)
    });
    if written.is_err() {
        // Best effort: the error worth reporting is the one from writing.
        let _ = fs::remove_file(&temp);
    }
    written
}

/// One of SaveForge's own small settings files.
fn data_file(app: &AppHandle, name: &str) -> Result<PathBuf, String> {
    let directory = app
        .path()
        .app_data_dir()
        .map_err(|error| error.to_string())?;
    Ok(directory.join(name))
}

fn write_data<T: serde::Serialize>(file: &Path, value: &T) -> io::Result<()> {
    if let Some(directory) = file.parent() {
        fs::create_dir_all(directory)?;
    }
    write_atomic(file, &serde_json::to_vec(value)?)
}

/// The chosen project folder, if there is one and it still exists.
fn project_dir(app: &AppHandle) -> Option<PathBuf> {
    let bytes = fs::read(data_file(app, "project.json").ok()?).ok()?;
    let folder: PathBuf = serde_json::from_slice(&bytes).ok()?;
    folder.is_dir().then_some(folder)
}

/// A bare file name: no folders, no drive and no alternate data stream.
fn is_plain(name: &str) -> bool {
    !name.contains(':') && Path::new(name).file_name() == Some(OsStr::new(name))
}

fn read_recent(list: &Path) -> Vec<PathBuf> {
    // No list yet, or a damaged one, means starting over.
    fs::read(list)
        .ok()
        .and_then(|bytes| serde_json::from_slice(&bytes).ok())
        .unwrap_or_default()
}

fn remember(list: &Path, save: PathBuf) -> io::Result<()> {
    let _guard = RECENT.lock().unwrap();
    let mut recent = read_recent(list);
    recent.retain(|other| *other != save);
    recent.insert(0, save);
    recent.truncate(RECENT_KEPT);
    write_data(list, &recent)
}

/// Raw bytes arrive as the request body, so the names travel in percent-encoded headers.
fn header(request: &Request<'_>, key: &str) -> Result<String, String> {
    let value = request
        .headers()
        .get(key)
        .and_then(|value| value.to_str().ok())
        .ok_or_else(|| format!("Missing {key}"))?;
    let decoded = percent_decode_str(value).decode_utf8();
    Ok(decoded.map_err(|error| error.to_string())?.into_owned())
}

#[tauri::command(async)]
pub fn pick_saves(app: AppHandle, granted: State<'_, Granted>) -> Vec<String> {
    let mut dialog = app.dialog().file();
    if let Some(folder) = project_dir(&app) {
        dialog = dialog.set_directory(folder);
    }
    let picked = dialog.blocking_pick_files().unwrap_or_default();
    granted.grant(picked.into_iter().filter_map(|file| file.into_path().ok()))
}

/// Asks where to write. The file does not have to exist yet. The dialog starts in the
/// project folder, or else next to `beside`, the file the data came from.
#[tauri::command(async)]
pub fn pick_save_path(
    app: AppHandle,
    granted: State<'_, Granted>,
    name: String,
    beside: Option<String>,
) -> Option<String> {
    let mut dialog = app.dialog().file().set_file_name(name);
    let start =
        project_dir(&app).or_else(|| Some(Path::new(beside.as_deref()?).parent()?.to_path_buf()));
    if let Some(folder) = start {
        dialog = dialog.set_directory(folder);
    }
    let chosen = dialog.blocking_save_file()?;
    granted.allow(chosen.into_path().ok()?)
}

#[tauri::command(async)]
pub fn project(app: AppHandle) -> Option<String> {
    project_dir(&app)?.to_str().map(str::to_owned)
}

/// Lets the user choose the folder that saves go into. None when they cancel.
#[tauri::command(async)]
pub fn pick_project(app: AppHandle) -> Result<Option<String>, String> {
    let Some(chosen) = app.dialog().file().blocking_pick_folder() else {
        return Ok(None);
    };
    let folder = chosen.into_path().map_err(|error| error.to_string())?;
    let file = data_file(&app, "project.json")?;
    write_data(&file, &folder).map_err(|error| error.to_string())?;
    Ok(folder.to_str().map(str::to_owned))
}

#[tauri::command(async)]
pub fn close_project(app: AppHandle) -> Result<(), String> {
    match fs::remove_file(data_file(&app, "project.json")?) {
        Err(error) if error.kind() != io::ErrorKind::NotFound => Err(error.to_string()),
        _ => Ok(()),
    }
}

/// Where `name` would be in the project folder. None without a project.
#[tauri::command(async)]
pub fn project_file(
    app: AppHandle,
    granted: State<'_, Granted>,
    name: String,
) -> Result<Option<String>, String> {
    if !is_plain(&name) {
        return Err(format!("\"{name}\" is not a file name"));
    }
    Ok(project_dir(&app).and_then(|folder| granted.allow(folder.join(name))))
}

/// Files given on the command line, which is how "Open with" passes them.
#[tauri::command(async)]
pub fn launch_saves(granted: State<'_, Granted>) -> Vec<String> {
    let arguments = std::env::args_os().skip(1);
    granted.grant(arguments.filter_map(|argument| std::path::absolute(argument).ok()))
}

#[tauri::command(async)]
pub fn recent_saves(app: AppHandle, granted: State<'_, Granted>) -> Result<Vec<String>, String> {
    Ok(granted.grant(read_recent(&data_file(&app, "recent.json")?)))
}

/// Reads a granted save and moves it to the top of the recent list.
#[tauri::command(async)]
pub fn open_save(
    app: AppHandle,
    granted: State<'_, Granted>,
    path: String,
) -> Result<Response, String> {
    let name = Path::new(&path).file_name().and_then(|name| name.to_str());
    let save = granted.sibling(&path, name.unwrap_or_default())?;
    let bytes = fs::read(&save).map_err(|error| format!("{path}: {error}"))?;
    // The recent list is a convenience: failing to update it must not stop the open.
    let _ = remember(&data_file(&app, "recent.json")?, save);
    Ok(Response::new(bytes))
}

#[tauri::command(async)]
pub fn folder_read(
    granted: State<'_, Granted>,
    save: String,
    name: String,
) -> Result<Response, String> {
    match fs::read(granted.sibling(&save, &name)?) {
        Ok(bytes) => Ok(Response::new(bytes)),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Err("NotFound".into()),
        Err(error) => Err(format!("{name}: {error}")),
    }
}

#[tauri::command(async)]
pub fn folder_write(granted: State<'_, Granted>, request: Request<'_>) -> Result<(), String> {
    let name = header(&request, "name")?;
    let target = granted.sibling(&header(&request, "save")?, &name)?;
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err("Expected the file's bytes".into());
    };
    write_atomic(&target, bytes).map_err(|error| format!("{name}: {error}"))
}

/// The save and its backups, nothing else in the folder.
#[tauri::command(async)]
pub fn folder_list(granted: State<'_, Granted>, save: String) -> Result<Vec<String>, String> {
    let own = Path::new(&save).file_name().and_then(|name| name.to_str());
    let path = granted.sibling(&save, own.unwrap_or_default())?;
    let directory = path.parent().ok_or("That file has no folder")?;
    let entries = fs::read_dir(directory).map_err(|error| error.to_string())?;
    Ok(entries
        .filter_map(|entry| entry.ok()?.file_name().into_string().ok())
        .filter(|name| belongs(&path, name))
        .collect())
}

/// Only for pruning old backups.
#[tauri::command(async)]
pub fn folder_remove(
    granted: State<'_, Granted>,
    save: String,
    name: String,
) -> Result<(), String> {
    let target = granted.sibling(&save, &name)?;
    if target == Path::new(&save) {
        return Err("SaveForge never deletes a save".into());
    }
    fs::remove_file(target).map_err(|error| format!("{name}: {error}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn scratch(name: &str) -> PathBuf {
        let directory =
            std::env::temp_dir().join(format!("saveforge-{name}-{}", std::process::id()));
        fs::create_dir_all(&directory).unwrap();
        directory
    }

    #[test]
    fn only_the_save_and_its_backups_can_be_named() {
        let save = Path::new("saves/slot1.sav");
        for name in ["slot1.sav", "slot1.sav.2026-01-02T03-04-05-006Z.bak"] {
            assert!(belongs(save, name), "{name}");
        }
        for name in [
            "slot2.sav",
            "slot1.savx.bak",
            "slot1.sav.exe",
            "slot1.sav./../../x.bak",
            "slot1.sav.x\\..\\y.bak",
            "slot1.sav.x:stream.bak",
            "..",
        ] {
            assert!(!belongs(save, name), "{name}");
        }
    }

    #[test]
    fn a_file_that_was_never_opened_is_refused() {
        let directory = scratch("grant");
        let (opened, other) = (directory.join("a.sav"), directory.join("b.sav"));
        fs::write(&opened, b"a").unwrap();
        fs::write(&other, b"b").unwrap();

        let granted = Granted::default();
        assert_eq!(
            granted
                .grant([opened.clone(), directory.join("missing.sav")])
                .len(),
            1
        );
        assert!(granted.sibling(opened.to_str().unwrap(), "a.sav").is_ok());
        assert!(granted.sibling(other.to_str().unwrap(), "b.sav").is_err());
        assert!(granted.sibling(opened.to_str().unwrap(), "b.sav").is_err());

        fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn a_project_file_name_cannot_leave_the_project() {
        for name in ["slot.sav", "my save (2).json", "é.save"] {
            assert!(is_plain(name), "{name}");
        }
        for name in [
            "",
            "..",
            ".",
            "a/b.sav",
            "..\\b.sav",
            "C:\\b.sav",
            "a.sav:stream",
        ] {
            assert!(!is_plain(name), "{name}");
        }
    }

    #[test]
    fn writing_replaces_the_file_and_leaves_nothing_behind() {
        let directory = scratch("write");
        let save = directory.join("slot.sav");
        fs::write(&save, b"old and longer").unwrap();

        write_atomic(&save, b"new").unwrap();

        assert_eq!(fs::read(&save).unwrap(), b"new");
        assert_eq!(fs::read_dir(&directory).unwrap().count(), 1);
        fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn the_recent_list_keeps_the_newest_first_without_repeats() {
        let directory = scratch("recent");
        let list = directory.join("data").join("recent.json");
        for number in 0..10 {
            remember(&list, PathBuf::from(format!("{number}.sav"))).unwrap();
        }
        remember(&list, PathBuf::from("5.sav")).unwrap();

        let recent = read_recent(&list);
        assert_eq!(recent.len(), RECENT_KEPT);
        assert_eq!(recent[0], PathBuf::from("5.sav"));
        assert_eq!(recent[1], PathBuf::from("9.sav"));
        assert_eq!(
            recent.iter().filter(|path| path.ends_with("5.sav")).count(),
            1
        );
        fs::remove_dir_all(directory).unwrap();
    }
}
