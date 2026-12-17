//! The Rust half of the converter of Emerald 0.1.x data (`src/legacyConverter/`).
//!
//! 0.1.x kept a vault as a flat SQLite file in the app's data folder
//! (`emerald.db`, `emerald-{uuid}.db`, named by `dbName` in `vaults.json`) and
//! its pictures in one shared `images/` folder beside it. This version opens
//! neither. The converter reads such a vault — or an old `.emeralddb` backup or
//! `.emerald` file — into scratch databases, translates it, and writes a
//! current `.vault.emerald` / `.emerald`, which then goes through the ordinary
//! import. What this module offers for that:
//!
//! - copies of the old database and empty scratch databases, in a folder of
//!   its own (`legacy-convert/` in the app data folder), opened as plain pools
//!   under fixed handles — the old file itself is only ever copied, never opened;
//! - reading an old file the user chose for the import;
//! - the pictures of the old shared `images/` folder, by stored name;
//! - writing the converted archive into its folder, and clearing that folder.
//!
//! The page never names a path here except the import file it chose, and that
//! one goes through the import's own guard (`chosen_file`). What else the app
//! holds for the converter is listed under "Removing it" in
//! `Documentation/architecture/converter.md`.

use std::path::{Path, PathBuf};

use base64::{engine::general_purpose, Engine as _};
use serde::Deserialize;
use tauri::Manager;

use crate::emerald_file::Kind;
use crate::{db, images, vault};

/// The converter's folder in the app data directory.
const WORK_DIR: &str = "legacy-convert";
/// The copy of the old database, or an empty one for a backup or file.
const OLD_DB: &str = "old.sqlite";
/// The database in today's schema the translation is written into.
const NEW_DB: &str = "new.sqlite";
const OLD_HANDLE: &str = "legacy/old";
const NEW_HANDLE: &str = "legacy/new";
/// The converted files, read back by the import (`read_emerald_file`): each
/// conversion writes one of its own, `converted-{uuid}.vault.emerald` or
/// `converted-{uuid}.emerald`, so that two in a row never share a file.
const CONVERTED_PREFIX: &str = "converted-";
/// The scratch databases of this module — with the converted files, all it ever removes.
const SCRATCH_FILES: [&str; 4] = [OLD_DB, "old.sqlite-journal", NEW_DB, "new.sqlite-journal"];
/// An old backup holds its pictures as data URLs: generous, but bounded — and
/// below what a single string in the WebView can hold (about 512 Mi characters
/// in WebView2), so that a larger file gets the "too large" notice.
const MAX_SOURCE_BYTES: u64 = 450 * 1024 * 1024;

/// Whether `name` is the name of a converted file (or its unfinished `.part`).
fn is_converted_name(name: &str) -> bool {
    let Some(rest) = name.strip_prefix(CONVERTED_PREFIX) else { return false };
    let rest = rest.strip_suffix(".part").unwrap_or(rest);
    let Some(id) = rest.strip_suffix(".vault.emerald").or_else(|| rest.strip_suffix(".emerald")) else {
        return false;
    };
    id.len() == 36 && id.bytes().all(|b| b.is_ascii_hexdigit() || b == b'-')
}

/// Whether `name` is a database file name of 0.1.x: `emerald.db` or `emerald-{uuid}.db`.
fn is_legacy_db_name(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    if lower == "emerald.db" {
        return true;
    }
    let Some(id) = lower.strip_prefix("emerald-").and_then(|rest| rest.strip_suffix(".db")) else {
        return false;
    };
    id.len() == 36 && id.bytes().all(|b| b.is_ascii_hexdigit() || b == b'-')
}

/// The `dbName` of the record `id` in `vaults.json` — only a record of 0.1.x:
/// one with a valid `dbName` and no `path` (a folder vault of this version).
fn legacy_db_name(registry: &str, id: &str) -> Result<String, String> {
    let doc: serde_json::Value = serde_json::from_str(registry).map_err(|e| e.to_string())?;
    let records = doc.get("vaults").and_then(|v| v.as_array()).ok_or("no vaults in the registry")?;
    let record = records
        .iter()
        .find(|r| r.get("id").and_then(|v| v.as_str()) == Some(id))
        .ok_or("no such vault")?;
    if record.get("path").is_some() {
        return Err("not a vault of 0.1.x".to_string());
    }
    let name = record.get("dbName").and_then(|v| v.as_str()).ok_or("not a vault of 0.1.x")?;
    if !is_legacy_db_name(name) {
        return Err("not a vault of 0.1.x".to_string());
    }
    Ok(name.to_string())
}

/// The app data and config folders, without the duplicate where they are one.
fn app_dirs(app: &tauri::AppHandle) -> Vec<PathBuf> {
    let mut dirs = Vec::new();
    for dir in [app.path().app_data_dir().ok(), app.path().app_config_dir().ok()].into_iter().flatten() {
        if !dirs.contains(&dir) {
            dirs.push(dir);
        }
    }
    dirs
}

/// A plain file at `path` — not a link, not a folder.
fn plain_file(path: &Path) -> bool {
    std::fs::symlink_metadata(path).is_ok_and(|m| m.file_type().is_file())
}

fn work_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?.join(WORK_DIR);
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

/// Removes a database file and its journal; only a file that is not there is no error.
fn remove_db_files(dir: &Path, name: &str) -> Result<(), String> {
    for file in [name.to_string(), format!("{name}-journal")] {
        match std::fs::remove_file(dir.join(file)) {
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => return Err(e.to_string()),
            _ => {}
        }
    }
    Ok(())
}

/// Removes this module's own files from `dir` — nothing else, and not the
/// folder. `converted`: every converted file too, not only the scratch databases.
fn clear_own_files(dir: &Path, converted: bool) {
    for name in SCRATCH_FILES {
        let path = dir.join(name);
        if plain_file(&path) {
            let _ = std::fs::remove_file(path);
        }
    }
    if !converted {
        return;
    }
    let Ok(entries) = std::fs::read_dir(dir) else { return };
    for entry in entries.flatten() {
        let path = entry.path();
        if entry.file_name().to_str().is_some_and(is_converted_name) && plain_file(&path) {
            let _ = std::fs::remove_file(path);
        }
    }
}

/// At start: whatever a conversion cut short by a crash left behind — copies
/// of old data, unprotected. No conversion runs yet, so all of it goes.
pub fn sweep_leftovers(app: &tauri::AppHandle) {
    let Ok(dir) = app.path().app_data_dir().map(|d| d.join(WORK_DIR)) else { return };
    clear_own_files(&dir, true);
    let _ = std::fs::remove_dir(&dir);
}

/// Opens a fresh copy of the 0.1.x vault `id` as the old scratch database.
#[tauri::command]
pub async fn legacy_open_vault(app: tauri::AppHandle, id: String) -> Result<String, String> {
    db::close_plain(&app, OLD_HANDLE).await;
    let copy = {
        let app = app.clone();
        tauri::async_runtime::spawn_blocking(move || -> Result<PathBuf, String> {
            let dirs = app_dirs(&app);
            let data_dir = dirs.first().ok_or("no app data folder")?;
            let registry = std::fs::read_to_string(data_dir.join(vault::VAULTS_FILE)).map_err(|e| e.to_string())?;
            let name = legacy_db_name(&registry, &id)?;
            let source = dirs.iter().map(|dir| dir.join(&name)).find(|p| plain_file(p)).ok_or("the old database is not there")?;
            let work = work_dir(&app)?;
            let target = work.join(OLD_DB);
            // A copy that cannot be replaced (held open by another program) would
            // leave the last conversion's data in place: that is a failure.
            remove_db_files(&work, OLD_DB)?;
            std::fs::copy(&source, &target).map_err(|e| e.to_string())?;
            // A journal left by a crash belongs to the database: with it,
            // SQLite rolls the copy back to its last committed state.
            let journal = source.with_file_name(format!("{name}-journal"));
            if plain_file(&journal) {
                std::fs::copy(&journal, work.join(format!("{OLD_DB}-journal"))).map_err(|e| e.to_string())?;
            }
            Ok(target)
        })
        .await
        .map_err(|e| e.to_string())??
    };
    db::load_plain(&app, OLD_HANDLE, &copy).await
}

async fn open_fresh(app: &tauri::AppHandle, handle: &str, file: &str) -> Result<String, String> {
    db::close_plain(app, handle).await;
    let dir = work_dir(app)?;
    remove_db_files(&dir, file)?;
    db::load_plain(app, handle, &dir.join(file)).await
}

/// Opens an empty old scratch database — for a backup or file of 0.1.x.
#[tauri::command]
pub async fn legacy_open_empty(app: tauri::AppHandle) -> Result<String, String> {
    open_fresh(&app, OLD_HANDLE, OLD_DB).await
}

/// Opens an empty database for today's schema, the translation's target.
#[tauri::command]
pub async fn legacy_open_target(app: tauri::AppHandle) -> Result<String, String> {
    open_fresh(&app, NEW_HANDLE, NEW_DB).await
}

/// Whether `path` ends in an ending of an old file: `.emeralddb` or `.emerald`.
fn is_source_ending(path: &str) -> bool {
    matches!(crate::ext_for_path(path).as_str(), "emeralddb" | "emerald")
}

/// Reads an old `.emeralddb` or `.emerald` (JSON) the user chose for the import, as text.
#[tauri::command]
pub async fn legacy_read_source(app: tauri::AppHandle, path: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        if !is_source_ending(&path) {
            return Err("unsupported file type".to_string());
        }
        let file = crate::chosen_file::guarded_import_read(&app, &path)?;
        if std::fs::metadata(&file).map_err(|e| e.to_string())?.len() > MAX_SOURCE_BYTES {
            return Err(crate::emerald_file::EMERALD_TOO_LARGE.to_string());
        }
        source_text(std::fs::read(file).map_err(|e| e.to_string())?)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// The bytes of an old file as text. 0.1.x wrote only JSON; a backup sealed
/// under a vault key (`EMRB`) came from a 0.2.0 test build and is answered as
/// an old format, anything else that is no text as unreadable.
fn source_text(bytes: Vec<u8>) -> Result<String, String> {
    if bytes.starts_with(b"EMRB") {
        return Err(crate::emerald_file::EMERALD_OLD_FORMAT.to_string());
    }
    let text = String::from_utf8(bytes).map_err(|_| crate::emerald_file::EMERALD_UNREADABLE.to_string())?;
    Ok(text.strip_prefix('\u{feff}').map(str::to_string).unwrap_or(text))
}

/// The file of a stored name in the old shared `images/` folder (the adopted
/// copy in the app data or config folder), if it is there.
fn old_picture(dirs: &[PathBuf], name: &str) -> Option<PathBuf> {
    if !images::is_valid_image_name(name) {
        return None;
    }
    dirs.iter().map(|dir| dir.join(vault::IMAGES_SUBDIR).join(name)).find(|p| plain_file(p))
}

/// Which of `names` the old `images/` folder holds.
#[tauri::command]
pub async fn legacy_images_present(app: tauri::AppHandle, names: Vec<String>) -> Result<Vec<String>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let dirs = app_dirs(&app);
        Ok(names.into_iter().filter(|name| old_picture(&dirs, name).is_some()).collect())
    })
    .await
    .map_err(|e| e.to_string())?
}

/// A picture of the old `images/` folder as a data URL, `None` when it is not there.
#[tauri::command]
pub async fn legacy_image(app: tauri::AppHandle, name: String) -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let Some(path) = old_picture(&app_dirs(&app), &name) else { return Ok(None) };
        let bytes = std::fs::read(path).map_err(|e| e.to_string())?;
        let ext = name.rsplit_once('.').map_or("png", |(_, ext)| ext);
        Ok(Some(format!("data:{};base64,{}", images::mime_for_ext(ext), general_purpose::STANDARD.encode(bytes))))
    })
    .await
    .map_err(|e| e.to_string())?
}

/// A picture for the converted archive: from the old `images/` folder by its
/// name there, or from a data URL.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LegacyPicture {
    name: String,
    legacy_file: Option<String>,
    data_url: Option<String>,
}

type ByteSource = Box<dyn FnMut() -> Option<Vec<u8>>>;

fn byte_sources(dirs: &[PathBuf], pictures: Vec<LegacyPicture>) -> Result<Vec<(String, ByteSource)>, String> {
    let mut sources: Vec<(String, ByteSource)> = Vec::with_capacity(pictures.len());
    for picture in pictures {
        if !images::is_valid_image_name(&picture.name) {
            return Err("invalid image name".to_string());
        }
        match (picture.legacy_file, picture.data_url) {
            (Some(file), None) => {
                // Missing now: left out, as an export leaves out a picture the vault lost.
                let path = old_picture(dirs, &file);
                sources.push((picture.name, Box::new(move || path.as_ref().and_then(|p| std::fs::read(p).ok()))));
            }
            (None, Some(data_url)) => {
                let (_, bytes) = images::decode_data_url(&data_url)?;
                let mut bytes = Some(bytes);
                sources.push((picture.name, Box::new(move || bytes.take())));
            }
            _ => return Err("a picture needs one source".to_string()),
        }
    }
    Ok(sources)
}

/// Writes the converted archive into the converter's folder and returns its path.
#[tauri::command]
pub async fn legacy_write_archive(
    app: tauri::AppHandle,
    kind: Kind,
    manifest: String,
    images: Vec<LegacyPicture>,
    icons: Vec<LegacyPicture>,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let ending = match kind {
            Kind::Vault => "vault.emerald",
            Kind::Items => "emerald",
            Kind::Raw => return Err("unsupported kind".to_string()),
        };
        let name = format!("{CONVERTED_PREFIX}{}.{ending}", uuid::Uuid::new_v4());
        let dirs = app_dirs(&app);
        let images = byte_sources(&dirs, images)?;
        let icons = byte_sources(&dirs, icons)?;
        let target = work_dir(&app)?.join(name);
        crate::emerald_file::write_plain_file(&target, kind, manifest, images, icons)?;
        target.to_str().map(str::to_string).ok_or("path is not valid UTF-8".to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Closes the scratch databases and removes them — with `converted`, that
/// converted file too (a path `legacy_write_archive` returned), once the
/// import has read it. Any other path is left alone.
#[tauri::command]
pub async fn legacy_cleanup(app: tauri::AppHandle, converted: Option<String>) -> Result<(), String> {
    db::close_plain(&app, OLD_HANDLE).await;
    db::close_plain(&app, NEW_HANDLE).await;
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?.join(WORK_DIR);
    tauri::async_runtime::spawn_blocking(move || {
        clear_own_files(&dir, false);
        if let Some(path) = converted.map(PathBuf::from) {
            let ours = path.parent() == Some(dir.as_path())
                && path.file_name().and_then(|n| n.to_str()).is_some_and(is_converted_name);
            if ours && plain_file(&path) {
                let _ = std::fs::remove_file(path);
            }
        }
        // Only once empty: anything else in it is not ours to remove.
        let _ = std::fs::remove_dir(&dir);
    })
    .await
    .map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_sealed_test_build_backup_is_an_old_format() {
        assert_eq!(source_text(b"EMRB\x01\xff\xfe".to_vec()).unwrap_err(), crate::emerald_file::EMERALD_OLD_FORMAT);
        assert_eq!(source_text(vec![0xff, 0xfe, 0x00]).unwrap_err(), crate::emerald_file::EMERALD_UNREADABLE);
        assert_eq!(source_text("\u{feff}{\"version\":\"1\"}".as_bytes().to_vec()).unwrap(), "{\"version\":\"1\"}");
    }

    #[test]
    fn db_names_of_0_1() {
        assert!(is_legacy_db_name("emerald.db"));
        assert!(is_legacy_db_name("emerald-2c81d4de-1450-43c7-9714-8027b4854b9e.db"));
        assert!(is_legacy_db_name("Emerald-2C81D4DE-1450-43C7-9714-8027B4854B9E.DB"));
        assert!(!is_legacy_db_name("../emerald.db"));
        assert!(!is_legacy_db_name("emerald-x.db"));
        assert!(!is_legacy_db_name("emerald-2c81d4de-1450-43c7-9714-8027b4854b9e.db.bak"));
        assert!(!is_legacy_db_name("other.db"));
        assert!(!is_legacy_db_name("emerald-2c81d4de/1450-43c7-9714-8027b4854b9e.db"));
    }

    #[test]
    fn only_a_record_of_0_1_is_found() {
        let registry = r#"{"version":2,"vaults":[
            {"id":"old","name":"Alt","dbName":"emerald-2c81d4de-1450-43c7-9714-8027b4854b9e.db"},
            {"id":"new","name":"Neu","path":"C:\\Vaults\\Neu"},
            {"id":"both","dbName":"emerald.db","path":"C:\\x"},
            {"id":"bad","dbName":"../../secret.db"}
        ]}"#;
        assert_eq!(legacy_db_name(registry, "old").unwrap(), "emerald-2c81d4de-1450-43c7-9714-8027b4854b9e.db");
        assert!(legacy_db_name(registry, "new").is_err());
        assert!(legacy_db_name(registry, "both").is_err());
        assert!(legacy_db_name(registry, "bad").is_err());
        assert!(legacy_db_name(registry, "missing").is_err());
    }

    #[test]
    fn source_endings() {
        assert!(is_source_ending("C:\\x\\backup.emeralddb"));
        assert!(is_source_ending("/x/entry.emerald"));
        assert!(is_source_ending("/x/BACKUP.EMERALDDB"));
        assert!(!is_source_ending("/x/notes.md"));
        assert!(!is_source_ending("/x/emerald.db"));
    }

    #[test]
    fn cleanup_only_takes_its_own_files() {
        let dir = std::env::temp_dir().join(format!("emerald-legacy-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let converted = format!("{CONVERTED_PREFIX}{}.vault.emerald", uuid::Uuid::new_v4());
        for name in [OLD_DB, NEW_DB, converted.as_str(), "converted.emerald", "keep.txt"] {
            std::fs::write(dir.join(name), b"x").unwrap();
        }
        let folder = format!("{CONVERTED_PREFIX}{}.emerald", uuid::Uuid::new_v4());
        std::fs::create_dir(dir.join(&folder)).unwrap();
        clear_own_files(&dir, false);
        assert!(!dir.join(OLD_DB).exists() && !dir.join(NEW_DB).exists());
        assert!(dir.join(&converted).exists());
        clear_own_files(&dir, true);
        assert!(!dir.join(&converted).exists());
        assert!(dir.join("keep.txt").exists() && dir.join("converted.emerald").exists());
        // A folder under an own file's name is not removed.
        assert!(dir.join(&folder).is_dir());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn converted_names() {
        let id = "2c81d4de-1450-43c7-9714-8027b4854b9e";
        assert!(is_converted_name(&format!("converted-{id}.vault.emerald")));
        assert!(is_converted_name(&format!("converted-{id}.emerald")));
        assert!(is_converted_name(&format!("converted-{id}.emerald.part")));
        assert!(!is_converted_name("converted.emerald"));
        assert!(!is_converted_name(&format!("converted-{id}.db")));
        assert!(!is_converted_name(&format!("converted-../{id}.emerald")));
    }

    #[test]
    fn pictures_need_valid_names_and_one_source() {
        let name = format!("{}.png", "a".repeat(64));
        let ok = vec![LegacyPicture { name: name.clone(), legacy_file: Some(name.clone()), data_url: None }];
        assert!(byte_sources(&[], ok).is_ok());
        let bad = vec![LegacyPicture { name: "../x.png".into(), legacy_file: Some(name.clone()), data_url: None }];
        assert!(byte_sources(&[], bad).is_err());
        let both = vec![LegacyPicture { name: name.clone(), legacy_file: Some(name), data_url: Some("data:image/png;base64,AA==".into()) }];
        assert!(byte_sources(&[], both).is_err());
    }
}
