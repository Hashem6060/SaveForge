// SaveForge's desktop shell: the web app in a native window, plus the file access a
// browser cannot give it. Release builds run without a console window.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod files;

use tauri::{DragDropEvent, Emitter, Manager, WindowEvent};

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(files::Granted::default())
        .on_window_event(|window, event| {
            if let WindowEvent::DragDrop(DragDropEvent::Drop { paths, .. }) = event {
                let saves = window
                    .state::<files::Granted>()
                    .grant(paths.iter().cloned());
                // Emitting only fails once the window is gone, with nobody left to tell.
                let _ = window.emit("saves-dropped", saves);
            }
        })
        .invoke_handler(tauri::generate_handler![
            files::pick_saves,
            files::pick_save_path,
            files::project,
            files::pick_project,
            files::close_project,
            files::project_file,
            files::launch_saves,
            files::recent_saves,
            files::open_save,
            files::folder_read,
            files::folder_write,
            files::folder_list,
            files::folder_remove,
        ])
        .run(tauri::generate_context!())
        .expect("SaveForge could not start");
}
