use base64::{engine::general_purpose, Engine as _};
use std::path::{Path, PathBuf};
use tauri::Manager;
// The `emit` call sites are the native menu's events and the mouse-navigation
// hooks — macOS and Windows only, so the trait is too.
#[cfg(any(target_os = "macos", target_os = "windows"))]
use tauri::Emitter;
#[cfg(target_os = "macos")]
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem, Submenu};

/// Native-webview PDF export. Each platform owns its own implementation
/// in `pdf_export/{windows,macos,linux}.rs`, all behind the same
/// `pub async fn export_pdf` signature; `mod.rs` does the
/// per-`#[cfg(target_os)]` re-export.
///
/// See `tmp/pdf-export-native-webview.md` for the design history (the
/// plan that replaced the old bundled `wkhtmltopdf.exe` subprocess with
/// driving the app's own webview).
mod pdf_export;

/// Content-addressed image storage plus the `emerald-img` URI scheme that
/// serves it to the webview.
mod images;
/// Vault directories and the id → path registry every storage command
/// resolves against.
mod vault;
/// The SQLite pools the frontend runs its SQL through, opened by vault id.
mod db;
/// Authenticated encryption for a vault's files.
mod crypto;
/// `vault.key`, unlocking, and the keys of unlocked vaults.
mod keys;
/// Which vaults were ever encrypted, kept outside every vault folder, so a
/// swapped-in plain vault does not open without a password.
mod vault_marks;
/// Putting a vault under a new key — encrypting an old one, changing the
/// password —, resumable after a crash.
mod reencrypt;
/// Raw backups: a vault's files packed as they lie on the disk, consistent while it is written.
mod raw_backup;
/// The sealed body of a `.emerald` file: encrypted in chunks, read and written as a stream.
mod emerald_seal;
/// `.emerald` files: entries and templates, or a whole vault (`.vault.emerald`), as a ZIP archive behind a header, optionally sealed.
mod emerald_file;
/// The automatic backup: which vaults, how often, where to, and its schedule.
mod auto_backup;
/// The automatic backup while the app is closed: the windowless run, its locks and the system task.
mod background_backup;
/// The file the user chose for the import — in its dialog or by a drop —, readable wherever it lies.
mod chosen_file;
/// The in-app updater: variable source, check, installation.
mod updates;
/// The family names of the installed fonts, for the font choices.
mod system_fonts;
/// Lets the MCP server in `tools/mcp` drive the app where the webview has no
/// debug port. Dev builds only, and only when asked for.
#[cfg(feature = "devbridge")]
mod devbridge;

#[cfg(all(feature = "devbridge", not(debug_assertions)))]
compile_error!("the `devbridge` feature opens the app to local scripting and must not be part of a release build");

// ── helpers ──────────────────────────────────────────────────────────────────

pub(crate) fn ext_for_path(path: &str) -> String {
    Path::new(path)
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("png")
        .to_lowercase()
}

/// The directories file access is confined to.
///
/// Deliberately *not* extended by the registered vault directories, even
/// though a vault may live outside all of them. The registry is filled by
/// `register_vaults`, an ordinary command the frontend calls — so a frontend
/// that could add its own roots would be handing itself the very boundary that
/// exists to contain it. The folder-dialog guarantee lives in TypeScript and
/// cannot be checked from here.
///
/// Vault storage does not need it: `vault_dir()` resolves an id against the
/// registry and never consults these roots. What stays out of reach is writing
/// or reading a *document* — a backup file, a Markdown export — inside a vault
/// folder that sits outside the user directories. That is the intended trade.
pub(crate) fn resolve_allowed_roots(app: &tauri::AppHandle) -> Result<Vec<PathBuf>, String> {
    // Cache against the six canonicalize syscalls per call (every file command
    // goes through here, `copy_image_file` once per image). ONLY a fully
    // canonicalized result is cached: a root for which canonicalize failed (the
    // directory does not exist yet, a Windows known folder sits on a network drive
    // that is not connected right now) falls back to the raw path — and on Windows
    // that never matches against canonicalized target paths with a verbatim
    // prefix. Frozen, that would be a permanent "access denied" until restart;
    // uncached, it heals itself on the next call.
    static ALLOWED_ROOTS: std::sync::OnceLock<Vec<PathBuf>> = std::sync::OnceLock::new();

    if let Some(cached) = ALLOWED_ROOTS.get() {
        return Ok(cached.clone());
    }

    let mut roots: Vec<PathBuf> = Vec::new();
    let mut all_canonical = true;

    let mut push_root = |root: Result<PathBuf, _>| {
        if let Ok(path) = root {
            match std::fs::canonicalize(&path) {
                Ok(canonical) => roots.push(canonical),
                Err(_) => {
                    all_canonical = false;
                    roots.push(path);
                }
            }
        }
    };

    push_root(app.path().home_dir());
    push_root(app.path().document_dir());
    push_root(app.path().download_dir());
    push_root(app.path().desktop_dir());
    push_root(app.path().app_data_dir());
    push_root(app.path().app_config_dir());

    if roots.is_empty() {
        return Err("no allowed storage roots available".to_string());
    }

    if all_canonical {
        Ok(ALLOWED_ROOTS.get_or_init(|| roots).clone())
    } else {
        Ok(roots)
    }
}

pub(crate) fn is_within_allowed_roots(path: &Path, allowed_roots: &[PathBuf]) -> bool {
    allowed_roots.iter().any(|root| path.starts_with(root))
}

/// The only entries directly below the app data directory that a path-taking
/// command may write: the registry the frontend owns, and the folder of the
/// vaults that live there.
///
/// Everything else in that directory is the state of a Rust module — which
/// folder automatic backups go to (`auto-backup.json`), which server is asked
/// for updates (`update.json`) — and is written by that module alone. An
/// allow-list rather than a list of those names: a file system that folds case
/// or normalises Unicode (APFS, NTFS) knows more spellings of a name than a
/// comparison here could; another spelling of an *allowed* name (`VAULTS.JSON`)
/// is refused, which costs nothing.
const APP_DATA_WRITABLE_FILE: &str = "vaults.json";
/// See [`APP_DATA_WRITABLE_FILE`].
const APP_DATA_WRITABLE_DIR: &str = "vaults";

/// `path` with its deepest existing ancestor canonicalized and the rest
/// appended as written — the shape a path has before its folders exist.
/// `None` when the rest is not plain names (`..`), or nothing of it exists.
fn resolve_existing_part(path: &Path) -> Option<PathBuf> {
    let mut existing = path;
    while !existing.exists() {
        existing = existing.parent()?;
    }
    let rest = path.strip_prefix(existing).ok()?;
    if !rest.components().all(|part| matches!(part, std::path::Component::Normal(_))) {
        return None;
    }
    Some(std::fs::canonicalize(existing).ok()?.join(rest))
}

/// Whether a path-taking command may write `target`, as far as the app data
/// directory is concerned. Both paths resolved the same way.
fn app_data_write_allowed(target: &Path, app_data_dir: &Path) -> bool {
    let Ok(below) = target.strip_prefix(app_data_dir) else {
        return true;
    };
    let mut parts = below.components();
    match parts.next().and_then(|first| first.as_os_str().to_str()) {
        Some(APP_DATA_WRITABLE_FILE) => parts.next().is_none(),
        Some(APP_DATA_WRITABLE_DIR) => true,
        _ => false,
    }
}

/// Refuses `target` when it lies in the app data directory outside the two
/// allowed entries.
pub(crate) fn check_app_data_write(app: &tauri::AppHandle, target: &Path) -> Result<(), String> {
    let Some(app_data_dir) = app.path().app_data_dir().ok().and_then(|dir| resolve_existing_part(&dir)) else {
        // No app data folder, or none that can be resolved: then no target in it
        // resolves either, and the modules that keep their state there cannot read it
        // either. Nothing to protect.
        return Ok(());
    };
    if app_data_write_allowed(target, &app_data_dir) {
        Ok(())
    } else {
        Err("access denied: reserved for the app".to_string())
    }
}

/// Resolves a user-chosen destination and returns the path that may be written.
///
/// `write_file` and `export_image` ran the same sequence side by side, and the
/// read side had quietly drifted: `read_file` never checked for a symlink while
/// the image reader did. One function per direction is what keeps the two
/// halves of the same boundary from disagreeing again.
///
/// A relative or `..`-laden path has to be resolved before "is it inside an
/// allowed root?" means anything, so everything is canonicalized first. Any
/// symlink at the target is refused — including a dangling one, which is the
/// shape that used to slip past — so a prepared link cannot redirect the write
/// out of the allowed roots. A `..` behind a folder that does not exist yet is
/// refused: such a path cannot be resolved before it is created.
pub(crate) fn guarded_write_target(app: &tauri::AppHandle, path: &str) -> Result<PathBuf, String> {
    let allowed_roots = resolve_allowed_roots(app)?;
    let target = PathBuf::from(path);
    let parent = target.parent().ok_or("invalid path")?;

    // The deepest already existing ancestor is checked *before* anything is
    // created. The other way round, a rejected write would still create
    // directories outside the boundary.
    let mut existing = parent;
    while !existing.exists() {
        existing = existing.parent().ok_or("invalid path")?;
    }
    let canonical_existing =
        std::fs::canonicalize(existing).map_err(|_| "invalid path".to_string())?;
    if !is_within_allowed_roots(&canonical_existing, &allowed_roots) {
        return Err("access denied: path outside allowed directories".to_string());
    }
    // Also before creating: otherwise a folder would appear in the app data
    // folder under the name of a state file, and its module could never write it again.
    let resolved = resolve_existing_part(&target).ok_or("invalid path")?;
    check_app_data_write(app, &resolved)?;

    std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    let canonical_parent = std::fs::canonicalize(parent).map_err(|_| "invalid path".to_string())?;
    if !is_within_allowed_roots(&canonical_parent, &allowed_roots) {
        return Err("access denied: path outside allowed directories".to_string());
    }

    // `symlink_metadata` instead of `target.exists()`: `exists()` follows the
    // link and reports `false` for a *broken* symlink. The branch with the
    // symlink check was thereby skipped, and `fs::write` created the file at the
    // link target — outside the allowed roots.
    match std::fs::symlink_metadata(&target) {
        Ok(metadata) => {
            if metadata.file_type().is_symlink() {
                return Err("access denied: symlink targets are not allowed".to_string());
            }
            let canonical_target =
                std::fs::canonicalize(&target).map_err(|_| "invalid path".to_string())?;
            if !is_within_allowed_roots(&canonical_target, &allowed_roots) {
                return Err("access denied: path outside allowed directories".to_string());
            }
            // Once more at the final path: this one is returned, not the one
            // resolved before the folders were created.
            check_app_data_write(app, &canonical_target)?;
            Ok(canonical_target)
        }
        Err(_) => {
            let filename = target.file_name().ok_or("invalid path")?;
            let resolved_target = canonical_parent.join(filename);
            check_app_data_write(app, &resolved_target)?;
            Ok(resolved_target)
        }
    }
}

/// The read-side counterpart. Same roots, same symlink rule.
pub(crate) fn guarded_read_path(app: &tauri::AppHandle, path: &str) -> Result<PathBuf, String> {
    let allowed_roots = resolve_allowed_roots(app)?;
    let metadata = std::fs::symlink_metadata(path).map_err(|_| "file not found".to_string())?;
    if metadata.file_type().is_symlink() {
        return Err("access denied: symlink targets are not allowed".to_string());
    }
    let canonical = std::fs::canonicalize(path).map_err(|_| "invalid path".to_string())?;
    if !is_within_allowed_roots(&canonical, &allowed_roots) {
        return Err("access denied: path outside allowed directories".to_string());
    }
    Ok(canonical)
}

// ── commands ──────────────────────────────────────────────────────────────────
//
// The file commands are `async` and wrap their `std::fs` work in
// `spawn_blocking`: a large export or import is hundreds of MB
// and used to block the window for its duration. `async` alone is not enough —
// without `spawn_blocking` the blocking work would sit on a runtime worker and
// could occupy all workers on small machines (SQL plugin, PDF export and IPC
// responses would then starve). The four menu commands further down stay
// synchronous on purpose: they mutate NSMenu, and that is main-thread-only on macOS.

/// Writes text content to a user-selected file path.
/// Only .md, .html, .json, and .txt extensions are permitted. `.emerald` and
/// `.vault.emerald` files go through `emerald_file::write_emerald_file`,
/// which seals them as the export asked.
#[tauri::command]
async fn write_file(app: tauri::AppHandle, path: String, content: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let ext = ext_for_path(&path);
        if !matches!(ext.as_str(), "md" | "html" | "json" | "txt") {
            return Err("unsupported file type".to_string());
        }

        let target = guarded_write_target(&app, &path)?;
        std::fs::write(target, content.as_bytes()).map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Exports a base64 data-URL image to a user-chosen path on disk.
/// Only .png, .jpg, .jpeg, .webp and .svg extensions are permitted.
/// Path must resolve to within the allowed user directories.
#[tauri::command]
async fn export_image(app: tauri::AppHandle, path: String, data_url: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let ext = ext_for_path(&path);
        if !matches!(ext.as_str(), "png" | "jpg" | "jpeg" | "webp" | "svg") {
            return Err("unsupported file type".to_string());
        }

        let (_mime_part, b64) = data_url
            .strip_prefix("data:")
            .and_then(|s| s.split_once(','))
            .ok_or("Invalid data URL")?;
        // Rust decodes the payload, so no text encoding or newline handling can
        // alter the bytes that reach disk.
        let bytes = general_purpose::STANDARD.decode(b64).map_err(|e| e.to_string())?;

        let target = guarded_write_target(&app, &path)?;
        std::fs::write(target, &bytes).map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Reads a text file and returns its contents as a UTF-8 string.
/// Only .md, .json, and .txt extensions are permitted; `.emerald` files are
/// read through `emerald_file::read_emerald_file`. A Markdown file is the
/// import's, so the file the user chose for it may lie outside the roots
/// (`chosen_file`).
#[tauri::command]
async fn read_file(app: tauri::AppHandle, path: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let ext = ext_for_path(&path);
        let file = match ext.as_str() {
            "md" => chosen_file::guarded_import_read(&app, &path)?,
            "json" | "txt" => guarded_read_path(&app, &path)?,
            _ => return Err("unsupported file type".to_string()),
        };

        std::fs::read_to_string(file).map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Ensures platform-specific app storage directories exist before frontend
/// code writes vault metadata or opens SQLite databases.
#[tauri::command]
async fn ensure_app_storage_dirs(app: tauri::AppHandle) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let app_data_dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
        std::fs::create_dir_all(app_data_dir).map_err(|e| e.to_string())?;

        let app_config_dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
        std::fs::create_dir_all(app_config_dir).map_err(|e| e.to_string())?;

        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Renders the given HTML to a PDF file at `path` by driving the
/// platform's own webview. See `pdf_export::{windows,macos,linux}.rs`
/// for the per-platform implementation; `pdf_export::mod.rs` does the
/// `#[cfg(target_os = "…")]` re-export so this is a one-liner.
///
/// The frontend first prompts the user for a save location via the
/// `dialog` plugin and passes the chosen path here. The earlier
/// implementation bundled a `wkhtmltopdf.exe` subprocess (~42 MB, LGPL,
/// 2015-era Qt WebKit, no working macOS build); it was replaced because
/// the app's own WebView2 / WKWebView / WebKitGTK does the same job
/// with smaller install, modern CSS, and native color emoji.
///
/// `page_size`, when present, is `(width_in, height_in)` in inches and
/// overrides the default A4 page with a custom size, edge to edge — on
/// Windows only; the frontend passes none at present.
#[tauri::command]
async fn export_pdf(app: tauri::AppHandle, html: String, path: String, page_size: Option<(f64, f64)>) -> Result<(), String> {
    pdf_export::export_pdf(&app, html, path, page_size).await
}

/// Builds and installs the native application menu.
///
/// macOS only: there the menu lives in the system menu bar at the top of the
/// screen, where it belongs — the app menu (About, Check for Updates, Switch
/// Vault, Hide, Quit), Edit and View. On Windows and Linux `set_menu` would
/// attach an in-window menu bar (HMENU / GTK menubar) that would collide with
/// the title bar's own menu, which holds the same items in HTML
/// (`src/components/layout/titlebar/useTitleBarMenus.ts`) and runs the same
/// actions. Export and Import are title-bar buttons on every platform.
///
/// `update_menu_labels` bails out on `app.menu()` returning `None`, so
/// it becomes a no-op on the platforms that never get here.
#[cfg(target_os = "macos")]
fn install_native_menu(app: &tauri::App) -> tauri::Result<()> {
    // The application's name in the macOS menu bar. Tied to `productName` in
    // `tauri.conf.json` — the two must be changed together. Deliberately without
    // the suffix from `tauri.dev.conf.json`: in the dev build the app is called
    // "Emerald App Dev", but the menu here is still just "Emerald App".
    let app_submenu = Submenu::with_items(app, "Emerald App", true, &[
        // Not `PredefinedMenuItem::about`: About, like the updates, is a
        // section of the start page (`openVaultPicker` in the frontend).
        &MenuItem::with_id(app, "show-about", "About Emerald App", true, None::<&str>)?,
        &MenuItem::with_id(app, "check-updates", "Check for Updates…", true, None::<&str>)?,
        &PredefinedMenuItem::separator(app)?,
        // Opens the start page in this same window (`openVaultPicker`).
        &MenuItem::with_id(app, "switch-vault", "Switch Vault…", true, None::<&str>)?,
        &PredefinedMenuItem::separator(app)?,
        &PredefinedMenuItem::hide(app, None)?,
        &PredefinedMenuItem::hide_others(app, None)?,
        &PredefinedMenuItem::separator(app)?,
        // No `PredefinedMenuItem::quit`: it ends the app past the window
        // (`terminate:`), and the question about unsaved edits would never come. Our
        // own item closes the window — see "quit" in `on_menu_event` below. Untested
        // on real hardware.
        &MenuItem::with_id(app, "quit", "Quit Emerald App", true, Some("CmdOrCtrl+Q"))?,
    ])?;
    let edit_submenu = Submenu::with_id_and_items(app, "edit-submenu", "Edit", true, &[
        &PredefinedMenuItem::cut(app, None)?,
        &PredefinedMenuItem::copy(app, None)?,
        &PredefinedMenuItem::paste(app, None)?,
        &PredefinedMenuItem::separator(app)?,
        &PredefinedMenuItem::select_all(app, None)?,
    ])?;
    let reset_item = MenuItem::with_id(
        app,
        "reset-layout",
        "Reset Layout",
        true,
        None::<&str>,
    )?;
    // Check items rather than plain ones: the rail, the side areas and the
    // properties window are a visible-or-not state, and a tick reads better
    // than a label that flips between "Show …" and "Hide …".
    // `set_view_menu_checked` keeps them in sync with the frontend, where a
    // vault switch brings its own layout.
    //
    // All four start ticked because the frontend's default layout
    // (`defaultLayout` in `areaLayout.ts`) shows all of them. That is a second
    // copy of a frontend default — each vault restores its own layout, which
    // can start otherwise — and what keeps it honest is `AppShell`'s mount-time
    // `set_view_menu_checked`, which corrects it on the first render regardless.
    let toggle_rail_item = CheckMenuItem::with_id(
        app,
        "toggle-rail",
        "Navigation Rail",
        true,
        true,
        None::<&str>,
    )?;
    let toggle_left_item = CheckMenuItem::with_id(
        app,
        "toggle-left-list",
        "Entry List",
        true,
        true,
        None::<&str>,
    )?;
    let toggle_right_item = CheckMenuItem::with_id(
        app,
        "toggle-right-sidebar",
        "Right Sidebar",
        true,
        true,
        None::<&str>,
    )?;
    let toggle_properties_item = CheckMenuItem::with_id(
        app,
        "toggle-properties",
        "Properties",
        true,
        true,
        None::<&str>,
    )?;
    // The tab strip of the area one works in.
    let toggle_tab_bar_item = CheckMenuItem::with_id(
        app,
        "toggle-tab-bar",
        "Tab Bar",
        true,
        true,
        None::<&str>,
    )?;
    // Starts unchecked, the frontend's default; `set_view_menu_checked`
    // corrects it on the first render like the five above.
    let lock_view_item = CheckMenuItem::with_id(
        app,
        "toggle-view-lock",
        "Lock View",
        true,
        false,
        None::<&str>,
    )?;
    // Shows the loading screen once more until something is clicked.
    // Not a check item: there is no state that would stay visible — the preview
    // closes itself and does not report back to the menu.
    let show_splash_item = MenuItem::with_id(
        app,
        "show-splash",
        "Show Loading Screen",
        true,
        None::<&str>,
    )?;
    let view_submenu = Submenu::with_id_and_items(app, "view-submenu", "View", true, &[
        &toggle_rail_item,
        &toggle_left_item,
        &toggle_right_item,
        &toggle_properties_item,
        &toggle_tab_bar_item,
        &PredefinedMenuItem::separator(app)?,
        &reset_item,
        &lock_view_item,
        &show_splash_item,
    ])?;
    let menu = Menu::with_items(app, &[&app_submenu, &edit_submenu, &view_submenu])?;
    app.set_menu(menu)?;

    app.on_menu_event(|app, event| {
        match event.id().as_ref() {
            "reset-layout"         => { app.emit("reset-layout", ()).ok(); }
            "show-splash"          => { app.emit("show-splash", ()).ok(); }
            "switch-vault"         => { app.emit("switch-vault", ()).ok(); }
            "show-about"           => { app.emit("show-about", ()).ok(); }
            "check-updates"        => { app.emit("check-updates", ()).ok(); }
            "toggle-rail"          => { app.emit("toggle-rail", ()).ok(); }
            "toggle-left-list"     => { app.emit("toggle-left-list", ()).ok(); }
            "toggle-right-sidebar" => { app.emit("toggle-right-sidebar", ()).ok(); }
            "toggle-properties"    => { app.emit("toggle-properties", ()).ok(); }
            "toggle-tab-bar"       => { app.emit("toggle-tab-bar", ()).ok(); }
            "toggle-view-lock"     => { app.emit("toggle-view-lock", ()).ok(); }
            // Via the window: `close()` triggers the close request, which the
            // frontend answers. The app ends with the last window.
            "quit" => match app.get_webview_window("main") {
                Some(window) => { window.close().ok(); }
                None => app.exit(0),
            },
            _ => {}
        }
    });
    Ok(())
}

// ── macOS Dock icon of a custom theme ─────────────────────────────────────────

/// Far above the 512 px icon the frontend draws (`src/themes/dockIcon.ts`).
const MAX_DOCK_ICON_BYTES: usize = 4 * 1024 * 1024;

/// Shows a PNG as the Dock icon, or with `None` the icon the app started with.
/// Lasts only while the app runs. macOS only in effect.
#[tauri::command]
fn set_dock_icon(app: tauri::AppHandle, png: Option<Vec<u8>>) -> Result<(), String> {
    if png.as_ref().is_some_and(|bytes| bytes.len() > MAX_DOCK_ICON_BYTES) {
        return Err("dock icon too large".into());
    }
    #[cfg(target_os = "macos")]
    app.run_on_main_thread(move || apply_dock_icon(png.as_deref()))
        .map_err(|e| e.to_string())?;
    #[cfg(not(target_os = "macos"))]
    let _ = (app, png);
    Ok(())
}

#[cfg(target_os = "macos")]
fn apply_dock_icon(png: Option<&[u8]>) {
    use objc::rc::autoreleasepool;
    use objc::runtime::Object;
    use objc::{class, msg_send, sel, sel_impl};
    use std::sync::atomic::{AtomicUsize, Ordering};

    // Copied on the first change and kept for the app's lifetime: the getter
    // hands out the one image that every later set overwrites.
    static ORIGINAL: AtomicUsize = AtomicUsize::new(0);

    autoreleasepool(|| unsafe {
        let ns_app: *mut Object = msg_send![class!(NSApplication), sharedApplication];
        if ORIGINAL.load(Ordering::Relaxed) == 0 {
            let current: *mut Object = msg_send![ns_app, applicationIconImage];
            let copy: *mut Object = msg_send![current, copy];
            ORIGINAL.store(copy as usize, Ordering::Relaxed);
        }
        match png {
            Some(bytes) => {
                let data: *mut Object = msg_send![class!(NSData), dataWithBytes: bytes.as_ptr() length: bytes.len()];
                let image: *mut Object = msg_send![class!(NSImage), alloc];
                let image: *mut Object = msg_send![image, initWithData: data];
                if !image.is_null() {
                    let _: () = msg_send![ns_app, setApplicationIconImage: image];
                    let _: () = msg_send![image, release];
                }
            }
            None => {
                let original = ORIGINAL.load(Ordering::Relaxed) as *mut Object;
                let _: () = msg_send![ns_app, setApplicationIconImage: original];
            }
        }
    });
}

// ── macOS mouse back/forward button support ───────────────────────────────────

#[cfg(target_os = "macos")]
fn install_mouse_nav_monitor(app_handle: tauri::AppHandle) {
    use block::ConcreteBlock;
    use objc::{class, msg_send, sel, sel_impl};
    use objc::runtime::Object;

    unsafe {
        let block = ConcreteBlock::new(move |event: *mut Object| -> *mut Object {
            let event_type: u64 = msg_send![event, type];
            match event_type {
                // NSEventTypeSwipe (31) — drivers like Logitech Options+ convert
                // side buttons to swipe gestures; deltaX arrives at PhaseEnded (8)
                31 => {
                    let phase: u32 = msg_send![event, phase];
                    if phase == 8 {
                        let delta_x: f64 = msg_send![event, deltaX];
                        if delta_x > 0.0 { app_handle.emit("navigate-back", ()).ok(); }
                        else if delta_x < 0.0 { app_handle.emit("navigate-forward", ()).ok(); }
                    }
                }
                // NSEventTypeOtherMouseDown (25) — standard mice send raw button events
                // buttonNumber 3 = back, 4 = forward
                25 => {
                    let button: i64 = msg_send![event, buttonNumber];
                    if button == 3 { app_handle.emit("navigate-back", ()).ok(); }
                    else if button == 4 { app_handle.emit("navigate-forward", ()).ok(); }
                }
                _ => {}
            }
            event
        });
        let block = block.copy();
        // NSEventMaskSwipe (1<<31) | NSEventMaskOtherMouseDown (1<<25)
        let mask: u64 = (1 << 31) | (1 << 25);
        let monitor: *mut Object = msg_send![
            class!(NSEvent),
            addLocalMonitorForEventsMatchingMask: mask
            handler: &*block
        ];
        // Retain the monitor manually — the returned object is autoreleased,
        // so without an explicit retain it is released at the next run-loop
        // drain and the monitor silently stops working.
        if !monitor.is_null() {
            let _: () = msg_send![monitor, retain];
        }
        // block can be dropped here; the monitor already copied/retained it.
    }
}

// ── Windows mouse back/forward via app commands ───────────────────────────────

/// Mouse drivers such as Logi Options+ or the Microsoft mouse software often
/// send the thumb buttons as `WM_APPCOMMAND` (browser back/forward) instead of
/// a button press. WebView2 ignores those, and they bubble up from the focused
/// child window to the top-level one — so it is caught there and emitted as
/// the same `navigate-back`/`navigate-forward` the macOS monitor sends. A raw
/// thumb-button press reaches the page as a mouse event and is handled there;
/// WebView2 marks it (and the `BrowserBack` key) handled, so it produces no
/// app command here as well and still steps only once.
#[cfg(target_os = "windows")]
fn install_app_command_hook(window: &tauri::WebviewWindow) {
    use std::sync::OnceLock;
    use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, WPARAM};
    use windows::Win32::UI::Shell::{DefSubclassProc, SetWindowSubclass};
    use windows::Win32::UI::WindowsAndMessaging::WM_APPCOMMAND;

    const APPCOMMAND_BROWSER_BACKWARD: u32 = 1;
    const APPCOMMAND_BROWSER_FORWARD: u32 = 2;
    /// The device bits in the high word of `lParam` (mouse, key, OEM).
    const FAPPCOMMAND_MASK: u32 = 0xF000;
    const SUBCLASS_ID: usize = 1;
    static APP: OnceLock<tauri::AppHandle> = OnceLock::new();

    unsafe extern "system" fn app_command_proc(hwnd: HWND, msg: u32, wparam: WPARAM, lparam: LPARAM, _id: usize, _data: usize) -> LRESULT {
        if msg == WM_APPCOMMAND {
            // GET_APPCOMMAND_LPARAM: the high word without the device bits.
            let command = ((lparam.0 as u32) >> 16) & !FAPPCOMMAND_MASK;
            let event = match command {
                APPCOMMAND_BROWSER_BACKWARD => Some("navigate-back"),
                APPCOMMAND_BROWSER_FORWARD => Some("navigate-forward"),
                _ => None,
            };
            if let (Some(event), Some(app)) = (event, APP.get()) {
                app.emit(event, ()).ok();
                // Handled: nothing further up should act on it.
                return LRESULT(1);
            }
        }
        unsafe { DefSubclassProc(hwnd, msg, wparam, lparam) }
    }

    let _ = APP.set(window.app_handle().clone());
    match window.hwnd() {
        Ok(hwnd) => unsafe {
            if !SetWindowSubclass(HWND(hwnd.0), Some(app_command_proc), SUBCLASS_ID, 0).as_bool() {
                eprintln!("[mouse-nav] could not subclass the window for app commands");
            }
        },
        Err(e) => eprintln!("[mouse-nav] no window handle for app commands: {e}"),
    }
}

/// Mirrors the frontend's layout — rail, side areas, properties window, the
/// focused area's tab strip — and view lock onto the View menu's check items;
/// "Properties" is enabled only while the focused area shows a properties window. Called on every change, because
/// a vault switch or the properties window's own button can flip the same
/// state without the menu ever being opened.
// One argument per check item: the frontend passes them by name.
#[allow(clippy::too_many_arguments)]
#[tauri::command]
fn set_view_menu_checked(app: tauri::AppHandle, rail: bool, left_list: bool, right_sidebar: bool, properties: bool, properties_available: bool, tab_bar: bool, view_locked: bool) {
    use tauri::menu::MenuItemKind;
    let Some(menu) = app.menu() else { return };

    for kind in menu.items().unwrap_or_default() {
        if let MenuItemKind::Submenu(sub) = &kind {
            if sub.id().0.as_str() != "view-submenu" { continue; }
            for child in sub.items().unwrap_or_default() {
                if let MenuItemKind::Check(item) = &child {
                    match item.id().0.as_str() {
                        "toggle-rail" => { item.set_checked(rail).ok(); }
                        "toggle-left-list" => { item.set_checked(left_list).ok(); }
                        "toggle-right-sidebar" => { item.set_checked(right_sidebar).ok(); }
                        "toggle-properties" => {
                            item.set_checked(properties).ok();
                            item.set_enabled(properties_available).ok();
                        }
                        "toggle-tab-bar" => { item.set_checked(tab_bar).ok(); }
                        "toggle-view-lock" => { item.set_checked(view_locked).ok(); }
                        _ => {}
                    }
                }
            }
        }
    }
}

// One argument per menu label: the frontend passes them by name.
#[allow(clippy::too_many_arguments)]
#[tauri::command]
fn update_menu_labels(
    app: tauri::AppHandle,
    edit: String,
    view: String,
    reset_layout: String,
    lock_view: String,
    show_splash: String,
    rail: String,
    entry_list: String,
    right_sidebar: String,
    properties: String,
    tab_bar: String,
    switch_vault: String,
    about: String,
    check_updates: String,
    quit: String,
) {
    use tauri::menu::MenuItemKind;
    let Some(menu) = app.menu() else { return };

    // Update top-level submenus by ID
    for kind in menu.items().unwrap_or_default() {
        if let MenuItemKind::Submenu(sub) = &kind {
            let id = sub.id().0.as_str().to_owned();
            let new_text = match id.as_str() {
                "edit-submenu"   => Some(edit.as_str()),
                "view-submenu"   => Some(view.as_str()),
                _ => None,
            };
            if let Some(text) = new_text {
                sub.set_text(text).ok();
            }
            // Update items inside this submenu
            for child in sub.items().unwrap_or_default() {
                // The View menu's toggles are `Check` items, not plain
                // ones — without their own arm they would keep the English
                // labels they were built with.
                if let MenuItemKind::Check(item) = &child {
                    let new_check_text = match item.id().0.as_str() {
                        "toggle-rail" => Some(rail.as_str()),
                        "toggle-left-list" => Some(entry_list.as_str()),
                        "toggle-right-sidebar" => Some(right_sidebar.as_str()),
                        "toggle-properties" => Some(properties.as_str()),
                        "toggle-tab-bar" => Some(tab_bar.as_str()),
                        "toggle-view-lock" => Some(lock_view.as_str()),
                        _ => None,
                    };
                    if let Some(text) = new_check_text {
                        item.set_text(text).ok();
                    }
                } else if let MenuItemKind::MenuItem(item) = &child {
                    let child_id = item.id().0.as_str().to_owned();
                    let new_child_text = match child_id.as_str() {
                        "reset-layout"         => Some(reset_layout.as_str()),
                        "show-splash"          => Some(show_splash.as_str()),
                        "switch-vault"         => Some(switch_vault.as_str()),
                        "show-about"           => Some(about.as_str()),
                        "check-updates"        => Some(check_updates.as_str()),
                        "quit"                 => Some(quit.as_str()),
                        _ => None,
                    };
                    if let Some(text) = new_child_text {
                        item.set_text(text).ok();
                    }
                }
            }
        }
    }
}

/// When the window should last have been closed without the frontend
/// having confirmed the request.
///
/// The frontend asks about unsaved edits before closing
/// (`onCloseRequested` in `AppShell.tsx`), and as long as it has registered a
/// listener for that, Tauri holds back every close. If the UI hangs or has
/// crashed, nobody answers any more — and without system decorations, Alt+F4
/// and the taskbar would lead nowhere either. That is why the frontend
/// confirms every request immediately (`close_request_seen`); if that does not
/// happen, the next request after [`CLOSE_ANSWER_TIMEOUT`] closes the window
/// directly.
#[derive(Default)]
struct CloseWatch(std::sync::Mutex<Option<std::time::Instant>>);

const CLOSE_ANSWER_TIMEOUT: std::time::Duration = std::time::Duration::from_secs(3);

impl CloseWatch {
    /// A close request arrived. `true`: the previous one went unanswered, the
    /// window should now close without asking.
    fn requested(&self, now: std::time::Instant) -> bool {
        let mut pending = self.0.lock().unwrap_or_else(|e| e.into_inner());
        match *pending {
            Some(since) if now.duration_since(since) >= CLOSE_ANSWER_TIMEOUT => {
                *pending = None;
                true
            }
            Some(_) => false,
            None => {
                *pending = Some(now);
                false
            }
        }
    }

    fn seen(&self) {
        *self.0.lock().unwrap_or_else(|e| e.into_inner()) = None;
    }
}

/// The frontend has received the close request and is taking care of it.
#[tauri::command]
fn close_request_seen(watch: tauri::State<'_, CloseWatch>) {
    watch.seen();
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let context = tauri::generate_context!();
    // Started by the system task while the app is closed: back up and end.
    if background_backup::requested() {
        background_backup::run_headless(context);
        return;
    }
    let builder = tauri::Builder::default()
        // Take over the data of an installation that still lives under the
        // previous identifier.
        //
        // As a plugin and not in the `setup` below, although it belonged there:
        // Tauri's own `setup` first builds the windows from the configuration and only
        // then calls our hook. With the first window, the webview profile is created
        // on Linux and Windows under `LocalData/{identifier}` — and on Linux that is
        // the same directory as `app_data_dir`. The takeover would thus find it
        // already occupied. A plugin `setup` still runs inside `Builder::build()`,
        // before the event loop and before any window.
        .plugin(
            tauri::plugin::Builder::<tauri::Wry, ()>::new("emerald-adopt")
                .setup(|app, _api| {
                    vault::adopt_previous_identifier_dirs(app);
                    Ok(())
                })
                .build(),
        )
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        // Used only from `updates.rs`, never from the frontend — which is why
        // there is no `updater:` permission in the capability.
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(vault::VaultRegistry::default())
        .manage(db::Databases::default())
        .manage(keys::VaultKeys::default())
        .manage(emerald_file::EmeraldTickets::default())
        .manage(auto_backup::AutoBackup::default())
        .manage(updates::PendingUpdate::default())
        .manage(CloseWatch::default())
        .manage(chosen_file::ChosenFile::default())
        .on_window_event(|window, event| match event {
            tauri::WindowEvent::CloseRequested { .. } => {
                // Only the main window asks; the hidden PDF window has no listener.
                if window.label() == "main" && window.state::<CloseWatch>().requested(std::time::Instant::now()) {
                    window.destroy().ok();
                }
            }
            // The operating system's drop, before the page hears of it: the
            // import's file among it is one the user chose.
            tauri::WindowEvent::DragDrop(tauri::DragDropEvent::Drop { paths, .. }) if window.label() == "main" => {
                chosen_file::note_drop(window.app_handle(), paths);
            }
            _ => {}
        });

    #[cfg(feature = "devbridge")]
    let builder = builder.plugin(devbridge::plugin());

    // The command list as a macro, so the dev bridge can add its two commands
    // without the list existing twice.
    macro_rules! commands {
        ($($extra:tt)*) => {
            tauri::generate_handler![
            db::db_load,
            db::db_close,
            db::db_execute,
            db::db_select,
            db::db_batch,
            keys::vault_key_status,
            keys::keychain_available,
            reencrypt::vault_change_password,
            reencrypt::vault_encrypt,
            reencrypt::vault_recover,
            emerald_file::store_emerald_files,
            emerald_file::close_emerald_file,
            emerald_file::write_emerald_file,
            emerald_file::read_emerald_file,
            auto_backup::auto_backup_status,
            auto_backup::pick_auto_backup_dir,
            auto_backup::reset_auto_backup_dir,
            auto_backup::auto_backup_settings,
            auto_backup::set_auto_backup_settings,
            auto_backup::set_auto_backup_background,
            auto_backup::back_up_vault_now,
            chosen_file::pick_import_file,
            emerald_file::open_raw_backup_db,
            emerald_file::discard_raw_backup_db,
            keys::vault_create_key,
            keys::vault_create_plain,
            keys::vault_unlock,
            keys::vault_unlock_remembered,
            keys::vault_set_remembered,
            keys::vault_is_remembered,
            keys::vault_lock,
            images::save_image,
            images::copy_image_file,
            images::read_image_file,
            images::read_image_as_base64,
            images::list_image_files,
            images::delete_image_files,
            images::save_icon,
            images::read_icon_as_base64,
            images::list_icon_files,
            images::delete_icon_files,
            vault::register_vaults,
            vault::ensure_vault_dirs,
            vault::create_vault_dirs,
            vault::discard_new_vault_dirs,
            vault::default_vault_dir,
            vault::new_vault_base_dir,
            vault::ensure_export_dir,
            vault::probe_vault_dir,
            vault::delete_vault_files,
            vault::discard_import_staging,
            vault::read_vault_settings,
            vault::write_vault_settings,
            vault::read_device_settings,
            vault::write_device_settings,
            vault::read_vault_drafts,
            vault::write_vault_drafts,
            export_image,
            write_file,
            read_file,
            ensure_app_storage_dirs,
            export_pdf,
            set_view_menu_checked,
            set_dock_icon,
            update_menu_labels,
            close_request_seen,
            updates::update_settings,
            updates::set_update_settings,
            updates::check_for_update,
            updates::install_update,
            system_fonts::system_font_families,
            $($extra)*
            ]
        };
    }
    let builder = images::register(builder);
    #[cfg(not(feature = "devbridge"))]
    let builder = builder.invoke_handler(commands!());
    #[cfg(feature = "devbridge")]
    let builder = builder.invoke_handler(commands!(devbridge::devbridge_reply, devbridge::devbridge_event,));

    builder
        .setup(|_app| {
            keys::init_keychain(&_app.config().identifier);
            // What a crashed PDF export left in the temp folder — an entry would
            // sit there in plain text.
            tauri::async_runtime::spawn_blocking(pdf_export::sweep_leftovers);
            // Every chosen vault, on schedule, as long as the app runs.
            auto_backup::start(_app.handle());
            // The next two blocks are macOS- and Windows-only; `_app` keeps the
            // parameter from reading as unused on Linux, where both are empty.
            #[cfg(target_os = "macos")]
            {
                install_mouse_nav_monitor(_app.handle().clone());
                install_native_menu(_app)?;
            }
            #[cfg(target_os = "windows")]
            match _app.get_webview_window("main") {
                Some(window) => install_app_command_hook(&window),
                None => eprintln!("[mouse-nav] no main window for app commands"),
            }
            Ok(())
        })
        .run(context)
        .expect("error while running tauri application");
}

#[cfg(test)]
mod app_data_write_tests {
    use super::*;

    #[test]
    fn only_the_registry_and_the_vaults_folder_are_writable_in_the_app_data_dir() {
        let data = Path::new("/home/u/.local/share/emerald");
        for allowed in ["vaults.json", "vaults/1a2b/backups/emerald-backup-2026-10-06.vault.emerald", "vaults/1a2b/export/Journal_2026-11-23.pdf", "vaults/update.json"] {
            assert!(app_data_write_allowed(&data.join(allowed), data), "{allowed}");
        }
        for refused in [
            "auto-backup.json",
            "auto-backup.json.tmp",
            // What a background run reports, and the locks it shares with the app.
            "auto-backup-background.json",
            "auto-backup-background.json.tmp",
            "auto-backup-locks/app.lock",
            "auto-backup-locks/1a2b.lock",
            "update.json",
            // Which vaults were encrypted (`vault_marks.rs`): the webview must
            // not be able to take a vault off that list.
            "encrypted-vaults.json",
            "encrypted-vaults.json.tmp",
            // Spellings that a file system maps to the same name.
            "AUTO-BACKUP.JSON",
            "auto-bac\u{212A}up.json",
            // A folder under the name of a state file.
            "auto-backup.json/x.json",
            "vaults.json/x.json",
            "notes.json",
            "VAULTS.JSON",
        ] {
            assert!(!app_data_write_allowed(&data.join(refused), data), "{refused}");
        }
        assert!(!app_data_write_allowed(data, data));
        // Outside the app data folder the rule does not apply.
        assert!(app_data_write_allowed(Path::new("/home/u/Documents/auto-backup.json"), data));
        assert!(app_data_write_allowed(Path::new("/home/u/.local/share/emerald-other/update.json"), data));
    }

    #[test]
    fn a_path_resolves_through_its_existing_part() {
        let dir = std::env::temp_dir().join(format!("emerald-resolve-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let canonical = std::fs::canonicalize(&dir).unwrap();
        assert_eq!(resolve_existing_part(&dir.join("a").join("b.json")), Some(canonical.join("a").join("b.json")));
        assert_eq!(resolve_existing_part(&dir), Some(canonical));
        // `..` behind something that does not exist cannot be resolved.
        assert_eq!(resolve_existing_part(&dir.join("a").join("b").join("..").join("c.json")), None);
        let _ = std::fs::remove_dir_all(&dir);
    }
}

#[cfg(test)]
mod close_watch_tests {
    use super::*;
    use std::time::{Duration, Instant};

    #[test]
    fn an_answered_request_never_closes_by_itself() {
        let watch = CloseWatch::default();
        let start = Instant::now();
        assert!(!watch.requested(start));
        watch.seen();
        // Arbitrarily later: the previous request was answered.
        assert!(!watch.requested(start + CLOSE_ANSWER_TIMEOUT * 10));
    }

    #[test]
    fn an_unanswered_request_lets_the_next_one_close_after_the_timeout() {
        let watch = CloseWatch::default();
        let start = Instant::now();
        assert!(!watch.requested(start));
        // An impatient second click does not count yet ...
        assert!(!watch.requested(start + Duration::from_millis(500)));
        // ... after the deadline it does, measured from the first request.
        assert!(watch.requested(start + CLOSE_ANSWER_TIMEOUT));
        // After that it starts over.
        assert!(!watch.requested(start + CLOSE_ANSWER_TIMEOUT * 2));
    }
}
