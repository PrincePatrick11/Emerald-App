//! Putting a vault under a new key: encrypting a plain vault, and changing
//! the password — which replaces the vault key, so that an old
//! copy of `vault.key` (cloud version history) plus the old password opens
//! nothing written since.
//!
//! Nothing in the vault is touched until a complete, checked copy under the
//! new key sits next to it. In order:
//!
//! 1. **Prepare** — `vault.key.pending`; the database exported into
//!    `emerald.db.reencrypting` (`sqlcipher_export`); every image sealed under
//!    its new keyed name into `images.reencrypting/`, every icon likewise into
//!    `icons.reencrypting/`; every image and icon name inside the copy
//!    rewritten; `drafts.json.reencrypting`; `settings.json.reencrypting` where
//!    the settings name an icon. Then the copy is
//!    checked: `integrity_check`, and the same row count in every table as
//!    the original.
//! 2. **Commit** — the marker `vault.reencrypting` is written, naming the
//!    images and icons to keep. Then database, `vault.key`, drafts,
//!    settings, images and icons are swapped in.
//! 3. **Clean up** — the old database, its migration backups, the import
//!    staging copy and every image or icon not named in the marker are deleted, then
//!    the marker.
//!
//! [`recover_interrupted`] makes a crash anywhere safe. Without the marker
//! the original is untouched: the half-made copy is thrown away. With it, the
//! swap is finished — every step of it can run again.
//!
//! Image and icon names are rewritten wherever they occur, in every text
//! column of every table: a name is 64 hex digits and an image extension,
//! unique enough that no schema knowledge is needed. The same bytes get the
//! same new name in either folder, so one map serves both.

use sqlx::sqlite::{SqliteConnectOptions, SqliteConnection};
use sqlx::{ConnectOptions, Connection, Executor, Row};
use std::collections::{HashMap, HashSet};
use std::path::Path;

use crate::crypto::{self, Context, Key, Purpose};
use crate::keys::{self, KdfParams, KeyFile};
use crate::{images, vault};

const MARKER: &str = "vault.reencrypting";
const MARKER_TEMP: &str = "vault.reencrypting.tmp";
const PENDING_KEY: &str = "vault.key.pending";
const PENDING_KEY_TEMP: &str = "vault.key.pending.tmp";
const DB_NEW: &str = "emerald.db.reencrypting";
const DB_OLD: &str = "emerald.db.old";
const DRAFTS_NEW: &str = "drafts.json.reencrypting";
const DRAFTS_NEW_TEMP: &str = "drafts.json.reencrypting.tmp";
/// `settings.json`, only staged when it names an icon (a group of the rail).
const SETTINGS_NEW: &str = "settings.json.reencrypting";
const SETTINGS_NEW_TEMP: &str = "settings.json.reencrypting.tmp";
const IMAGES_NEW: &str = "images.reencrypting";
const ICONS_NEW: &str = "icons.reencrypting";

/// The vault's two picture folders, each with its staging folder.
const FOLDERS: [(images::Store, &str); 2] = [(images::Store::Images, IMAGES_NEW), (images::Store::Icons, ICONS_NEW)];

/// SQLite's companions of a database file.
const DB_SIDE_FILES: [&str; 3] = ["-journal", "-wal", "-shm"];

/// What the vault is under now.
#[derive(Clone, Copy)]
enum Source<'a> {
    Plain,
    Key(&'a Key),
}

fn remove_db_file(dir: &Path, name: &str) {
    for suffix in std::iter::once("").chain(DB_SIDE_FILES) {
        std::fs::remove_file(dir.join(format!("{name}{suffix}"))).ok();
    }
}

/// Where a run is, for the dialog waiting on it. The database export and the
/// check have no steps to count (`done` 0 of 1); images count one by one.
#[derive(Clone, Copy, serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct Progress {
    phase: Phase,
    done: usize,
    total: usize,
}

#[derive(Clone, Copy, serde::Serialize)]
#[serde(rename_all = "camelCase")]
enum Phase {
    Database,
    Images,
    Checking,
}

type OnProgress<'a> = &'a (dyn Fn(Progress) + Send + Sync);

/// For runs no one watches: the dev seed and the tests.
#[cfg(any(debug_assertions, test))]
fn quiet(_: Progress) {}

/// The event the frontend listens to (`onReencryptProgress` in
/// `src/lib/vaultKeys.ts`); `vaultId` says which run.
const PROGRESS_EVENT: &str = "vault-reencrypt-progress";

#[derive(Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct ProgressEvent<'a> {
    vault_id: &'a str,
    #[serde(flatten)]
    progress: Progress,
}

/// Reports progress as events — at most ten a second, but always the start of
/// a phase and its last step.
fn progress_events(app: &tauri::AppHandle, vault_id: &str) -> impl Fn(Progress) + Send + Sync {
    use tauri::Emitter;
    let (app, vault_id) = (app.clone(), vault_id.to_string());
    let last = std::sync::Mutex::new(None::<std::time::Instant>);
    move |progress: Progress| {
        let mut last = last.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
        let edge = progress.done == 0 || progress.done == progress.total;
        if !edge && last.is_some_and(|at| at.elapsed() < std::time::Duration::from_millis(100)) {
            return;
        }
        *last = Some(std::time::Instant::now());
        app.emit(PROGRESS_EVENT, ProgressEvent { vault_id: &vault_id, progress }).ok();
    }
}

/// Not enough free space for the copy; the error carries `:<needed>:<free>`
/// in bytes.
pub const NOT_ENOUGH_SPACE: &str = "NOT_ENOUGH_SPACE";

/// A run writes a full copy of database, images and drafts next to the vault
/// before it deletes anything. Checked first, so a full disk does not end a
/// long run halfway — the original would survive that, but only after
/// minutes of work for nothing. Where free space cannot be read, the run
/// goes ahead and a full disk fails it as any write error would.
fn check_space(dir: &Path) -> Result<(), String> {
    let size = |path: &Path| std::fs::symlink_metadata(path).map_or(0, |m| if m.is_file() { local_need(&m) } else { 0 });
    let pictures: u64 = FOLDERS
        .iter()
        .map(|(kind, _)| {
            let folder = dir.join(kind.subdir());
            image_names(&folder).iter().map(|name| size(&folder.join(name))).sum::<u64>()
        })
        .sum();
    let copy = size(&dir.join(vault::DB_FILE)) + size(&dir.join(vault::DRAFTS_FILE)) + pictures;
    // Some headroom: the header of every sealed file, the page structure of
    // the new database, the journal while the image names are rewritten.
    let needed = copy + copy / 20 + 64 * 1024 * 1024;
    match free_space(dir) {
        Some(free) if free < needed => Err(format!("{NOT_ENOUGH_SPACE}:{needed}:{free}")),
        _ => Ok(()),
    }
}

/// What a file takes on the local disk during a run: its size, and twice that
/// for a cloud-only placeholder (OneDrive Files On-Demand), which reading it
/// downloads first.
fn local_need(meta: &std::fs::Metadata) -> u64 {
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        const FILE_ATTRIBUTE_OFFLINE: u32 = 0x1000;
        const FILE_ATTRIBUTE_RECALL_ON_DATA_ACCESS: u32 = 0x0040_0000;
        if meta.file_attributes() & (FILE_ATTRIBUTE_OFFLINE | FILE_ATTRIBUTE_RECALL_ON_DATA_ACCESS) != 0 {
            return meta.len() * 2;
        }
    }
    meta.len()
}

/// Free space for `dir`, or `None` where it cannot be told. Some FUSE file
/// systems (GVFS network mounts) answer with zeros instead of an error — a
/// volume of size 0 is "unknown", not "full".
fn free_space(dir: &Path) -> Option<u64> {
    let stats = fs4::statvfs(dir).ok()?;
    if stats.total_space() == 0 {
        return None;
    }
    let free = stats.available_space();
    // APFS leaves purgeable space (local snapshots, iCloud caches) out of
    // `statvfs`; the system frees it on demand. Finder counts it, so do we.
    #[cfg(target_os = "macos")]
    let free = free.max(important_free_space(dir).unwrap_or(0));
    Some(free)
}

#[cfg(target_os = "macos")]
fn important_free_space(dir: &Path) -> Option<u64> {
    use objc2::rc::Retained;
    use objc2::runtime::AnyObject;
    use objc2_foundation::{NSNumber, NSString, NSURLVolumeAvailableCapacityForImportantUsageKey, NSURL};
    let url = NSURL::fileURLWithPath(&NSString::from_str(dir.to_str()?));
    let mut value: Option<Retained<AnyObject>> = None;
    // SAFETY: `value` receives an autoreleased object or nil; the key is a
    // Foundation constant.
    unsafe { url.getResourceValue_forKey_error(&mut value, NSURLVolumeAvailableCapacityForImportantUsageKey) }.ok()?;
    let number = value?.downcast::<NSNumber>().ok()?;
    u64::try_from(number.longLongValue()).ok()
}

/// The image files in `dir` — only names an image can have.
fn image_names(dir: &Path) -> Vec<String> {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return Vec::new();
    };
    entries
        .flatten()
        .filter(|entry| entry.file_type().is_ok_and(|t| t.is_file()))
        .filter_map(|entry| entry.file_name().to_str().map(str::to_string))
        .filter(|name| images::is_valid_image_name(name))
        .collect()
}

/// What the marker records: which key the run committed to, and which
/// images and icons the vault keeps.
#[derive(serde::Serialize, serde::Deserialize)]
struct Marker {
    /// `check` of the new key file. A marker whose key is neither pending nor
    /// in place does not belong here — nothing is touched for it.
    check: String,
    keep: Vec<String>,
    /// The icons to keep. Missing in a marker of a build without `icons/`:
    /// then the folder is left as it is.
    #[serde(default)]
    keep_icons: Option<Vec<String>>,
}

/// What a run keeps of either folder.
struct Kept {
    images: Vec<String>,
    icons: Vec<String>,
}

/// A regular file, not a link or a folder under that name.
fn is_regular_file(path: &Path) -> bool {
    std::fs::symlink_metadata(path).is_ok_and(|md| md.is_file())
}

/// A real directory, not a link or a junction to somewhere else.
fn is_real_dir(path: &Path) -> bool {
    std::fs::symlink_metadata(path).is_ok_and(|md| md.is_dir())
}

/// Writes the folder's entries to disk — a rename or removal is only durable
/// once its directory is. Windows does that with the operation itself.
fn sync_dir(_path: &Path) {
    #[cfg(unix)]
    if let Ok(dir) = std::fs::File::open(_path) {
        dir.sync_all().ok();
    }
}

/// Removes a file, patiently; a missing one is fine. Failures are collected,
/// not swallowed: plaintext that could not be deleted keeps the marker.
fn remove_checked(path: &Path, failed: &mut Vec<String>) {
    match vault::patiently(|| std::fs::remove_file(path)) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => failed.push(format!("{}: {e}", path.display())),
        _ => {}
    }
}

fn rename_patiently(dir: &Path, from: &str, to: &str) -> Result<(), String> {
    match vault::patiently(|| std::fs::rename(dir.join(from), dir.join(to))) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(format!("rename {from} → {to}: {e}")),
        _ => Ok(()),
    }
}

/// Everything a re-encryption may leave next to a vault — for deleting one.
pub fn remove_leftovers(dir: &Path) {
    for base in [DB_NEW, DB_OLD] {
        remove_db_file(dir, base);
    }
    for name in [MARKER, MARKER_TEMP, PENDING_KEY, PENDING_KEY_TEMP, DRAFTS_NEW, DRAFTS_NEW_TEMP, SETTINGS_NEW, SETTINGS_NEW_TEMP] {
        std::fs::remove_file(dir.join(name)).ok();
    }
    for (_, staged) in FOLDERS {
        if is_real_dir(&dir.join(staged)) {
            std::fs::remove_dir_all(dir.join(staged)).ok();
        }
    }
}

/// [`recover_interrupted`], unless a re-encryption is running right now — its
/// half-made copy is not a crash's leftover. Then nothing is touched. A raw
/// backup holding [`RUNNING`] is no reason to skip it: skipping would let the
/// vault open half swapped.
pub fn recover_if_idle(dir: &Path) -> Result<(), String> {
    if is_reencrypting() {
        return Ok(());
    }
    recover_interrupted(dir)
}

/// Whether a re-encryption runs right now.
pub(crate) fn is_reencrypting() -> bool {
    REENCRYPTING.load(std::sync::atomic::Ordering::SeqCst) > 0
}

/// Whether a re-encryption of the vault in `dir` was cut short and waits for
/// [`recover_interrupted`]: its database and `vault.key` may not belong together.
pub(crate) fn interrupted(dir: &Path) -> bool {
    dir.join(MARKER).exists() || dir.join(PENDING_KEY).exists()
}

/// Brings a vault directory back to a consistent state after a crash during
/// a re-encryption. Cheap when there is nothing to do. Fails only when the
/// swap itself cannot be finished — the vault cannot be opened then.
fn recover_interrupted(dir: &Path) -> Result<(), String> {
    if dir.join(MARKER).exists() {
        return finish_commit(dir).map(|_| ());
    }
    // Without a marker the original is untouched: only clear away what
    // step 1 can have created — junk under a key that never existed. What
    // cannot be deleted now is dealt with next time.
    remove_db_file(dir, DB_NEW);
    for name in [PENDING_KEY, PENDING_KEY_TEMP, DRAFTS_NEW, DRAFTS_NEW_TEMP, SETTINGS_NEW, SETTINGS_NEW_TEMP, MARKER_TEMP] {
        std::fs::remove_file(dir.join(name)).ok();
    }
    for (_, staged) in FOLDERS {
        match vault::patiently(|| std::fs::remove_dir_all(dir.join(staged))) {
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => eprintln!("[reencrypt] {staged} stays for now: {e}"),
            _ => {}
        }
    }
    Ok(())
}

/// Steps 2 and 3. Each one checks what is still to do, so a second run after
/// a crash picks up where the first stopped. `Ok(false)`: swapped, but some
/// of the old state could not be deleted yet — the marker stays, and the next
/// open tries again.
fn finish_commit(dir: &Path) -> Result<bool, String> {
    let text = std::fs::read_to_string(dir.join(MARKER)).map_err(|e| format!("read {MARKER}: {e}"))?;
    let marker: Marker = serde_json::from_str(&text).map_err(|e| format!("{MARKER} is damaged, nothing was changed: {e}"))?;

    // The marker belongs to exactly one new key. If that key is neither
    // ready nor already in its place, there is nothing to do here — not
    // even when someone slipped in a marker.
    let pending = keys::read_key_file_named(dir, PENDING_KEY)?.is_some_and(|f| f.check() == marker.check);
    let in_place = keys::read_key_file(dir)?.is_some_and(|f| f.check() == marker.check);
    if !pending && !in_place {
        return Err(format!("{MARKER} does not belong to this vault's key, nothing was changed"));
    }
    for (kind, staged) in FOLDERS {
        for folder in [dir.join(kind.subdir()), dir.join(staged)] {
            if folder.exists() && !is_real_dir(&folder) {
                return Err(format!("{} is not a folder, nothing was changed", folder.display()));
            }
        }
    }

    if dir.join(DB_NEW).exists() {
        if dir.join(vault::DB_FILE).exists() && !dir.join(DB_OLD).exists() {
            rename_patiently(dir, vault::DB_FILE, DB_OLD)?;
        }
        remove_db_file(dir, vault::DB_FILE);
        rename_patiently(dir, DB_NEW, vault::DB_FILE)?;
    }
    if pending {
        rename_patiently(dir, PENDING_KEY, keys::KEY_FILE)?;
    }
    rename_patiently(dir, DRAFTS_NEW, vault::DRAFTS_FILE)?;
    rename_patiently(dir, SETTINGS_NEW, vault::SETTINGS_FILE)?;
    for (kind, staged) in FOLDERS {
        let (folder, staged) = (dir.join(kind.subdir()), dir.join(staged));
        if staged.exists() {
            std::fs::create_dir_all(&folder).map_err(|e| format!("create {}: {e}", folder.display()))?;
            for name in image_names(&staged) {
                let target = folder.join(&name);
                if target.exists() {
                    std::fs::remove_file(staged.join(&name)).ok();
                } else {
                    vault::patiently(|| std::fs::rename(staged.join(&name), &target)).map_err(|e| format!("move {name}: {e}"))?;
                }
            }
            vault::patiently(|| std::fs::remove_dir_all(&staged)).ok();
        }
        sync_dir(&folder);
    }
    sync_dir(dir);

    // From here on the vault is under the new key; what follows is the old
    // state — plain text, or under a key that no longer exists.
    let mut failed = Vec::new();
    for (kind, _) in FOLDERS {
        let keep = match kind {
            images::Store::Images => Some(&marker.keep),
            images::Store::Icons => marker.keep_icons.as_ref(),
        };
        let Some(keep) = keep else { continue };
        let keep: HashSet<&str> = keep.iter().map(String::as_str).filter(|n| images::is_valid_image_name(n)).collect();
        let folder = dir.join(kind.subdir());
        for name in image_names(&folder) {
            if !keep.contains(name.as_str()) {
                remove_checked(&folder.join(name), &mut failed);
            }
        }
    }
    // A raw backup's snapshot or unpacked database left by a crash is a copy
    // under the old key too.
    for base in [DB_OLD, vault::IMPORT_STAGING_FILE, vault::SNAPSHOT_FILE, vault::RAW_IMPORT_FILE] {
        for suffix in std::iter::once("").chain(DB_SIDE_FILES) {
            remove_checked(&dir.join(format!("{base}{suffix}")), &mut failed);
        }
    }
    // A vault from before the fresh start of the schema can still be
    // recovered ("Forgot password") before it is refused; the database copies
    // its old migrations left lie under the old key and must not outlive it.
    if let Ok(entries) = std::fs::read_dir(dir) {
        for entry in entries.flatten() {
            if entry.file_name().to_str().and_then(vault::migration_backup_version).is_some() {
                remove_checked(&entry.path(), &mut failed);
            }
        }
    }

    if !failed.is_empty() {
        eprintln!("[reencrypt] cleanup continues on the next open: {failed:?}");
        return Ok(false);
    }
    for (kind, _) in FOLDERS {
        sync_dir(&dir.join(kind.subdir()));
    }
    sync_dir(dir);
    std::fs::remove_file(dir.join(MARKER)).map_err(|e| format!("remove {MARKER}: {e}"))?;
    Ok(true)
}

/// Replaces every known image name in `text`. `None` when nothing changed.
fn rewrite_image_names(text: &str, renamed: &HashMap<String, String>) -> Option<String> {
    const EXTS: [&str; 6] = ["jpeg", "webp", "png", "jpg", "gif", "svg"];
    let bytes = text.as_bytes();
    let is_hex = |b: u8| b.is_ascii_digit() || (b'a'..=b'f').contains(&b);
    let mut out = String::new();
    let mut copied = 0;
    let mut i = 0;
    while i < bytes.len() {
        if !is_hex(bytes[i]) || (i > 0 && bytes[i - 1].is_ascii_alphanumeric()) {
            i += 1;
            continue;
        }
        let run = bytes[i..].iter().take_while(|&&b| is_hex(b)).count();
        let dot = i + run;
        if run == 64 && bytes.get(dot) == Some(&b'.') {
            let found = EXTS.iter().find(|ext| {
                let end = dot + 1 + ext.len();
                text.get(dot + 1..end) == Some(**ext) && !bytes.get(end).is_some_and(|b| b.is_ascii_alphanumeric())
            });
            if let Some(ext) = found {
                let end = dot + 1 + ext.len();
                if let Some(new) = renamed.get(&text[i..end]) {
                    out.push_str(&text[copied..i]);
                    out.push_str(new);
                    copied = end;
                }
                i = end;
                continue;
            }
        }
        i += run;
    }
    (copied > 0).then(|| {
        out.push_str(&text[copied..]);
        out
    })
}

fn quote_ident(name: &str) -> String {
    format!("\"{}\"", name.replace('"', "\"\""))
}

fn quote_str(value: &str) -> String {
    format!("'{}'", value.replace('\'', "''"))
}

async fn tables(conn: &mut SqliteConnection) -> Result<Vec<String>, String> {
    let rows = conn
        .fetch_all("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
        .await
        .map_err(|e| e.to_string())?;
    Ok(rows.iter().map(|row| row.get::<String, _>(0)).collect())
}

async fn row_counts(conn: &mut SqliteConnection) -> Result<Vec<(String, i64)>, String> {
    let mut counts = Vec::new();
    for table in tables(conn).await? {
        let n: i64 = conn
            .fetch_one(format!("SELECT COUNT(*) FROM {}", quote_ident(&table)).as_str())
            .await
            .map_err(|e| e.to_string())?
            .get(0);
        counts.push((table, n));
    }
    Ok(counts)
}

/// Rewrites image names in every text value of every table, in one transaction.
async fn rewrite_database(conn: &mut SqliteConnection, renamed: &HashMap<String, String>) -> Result<(), String> {
    if renamed.is_empty() {
        return Ok(());
    }
    conn.execute("BEGIN").await.map_err(|e| e.to_string())?;
    for table in tables(conn).await? {
        let columns: Vec<String> = conn
            .fetch_all(format!("PRAGMA table_info({})", quote_ident(&table)).as_str())
            .await
            .map_err(|e| e.to_string())?
            .iter()
            .map(|row| row.get::<String, _>("name"))
            .collect();
        for column in columns {
            let select = format!(
                "SELECT rowid, {col} FROM {t} WHERE typeof({col}) = 'text'",
                col = quote_ident(&column),
                t = quote_ident(&table)
            );
            let rows = conn.fetch_all(select.as_str()).await.map_err(|e| e.to_string())?;
            for row in rows {
                let rowid: i64 = row.get(0);
                let value: String = row.get(1);
                if let Some(new) = rewrite_image_names(&value, renamed) {
                    let update = format!("UPDATE {} SET {} = ? WHERE rowid = ?", quote_ident(&table), quote_ident(&column));
                    sqlx::query(&update)
                        .bind(new)
                        .bind(rowid)
                        .execute(&mut *conn)
                        .await
                        .map_err(|e| e.to_string())?;
                }
            }
        }
    }
    conn.execute("COMMIT").await.map_err(|e| e.to_string())?;
    Ok(())
}

/// A connection without the authorizer `db.rs` puts on the webview's pools —
/// this one runs `sqlcipher_export`. `create_if_missing` although the file
/// exists ([`reencrypt`] checks): an `ATTACH` inherits the connection's open
/// flags, and without it SQLite would not create the new copy.
async fn open_source(file: &Path, source: Source<'_>) -> Result<SqliteConnection, String> {
    let mut options = SqliteConnectOptions::new()
        .filename(file)
        .create_if_missing(true)
        .disable_statement_logging();
    if let Source::Key(vault_key) = source {
        let db_key = crypto::subkey(vault_key, Purpose::Database);
        options = options.pragma("key", crate::db::sqlcipher_key(&db_key).to_string());
    }
    SqliteConnection::connect_with(&options).await.map_err(|e| e.to_string())
}

async fn open_keyed(file: &Path, key: &Key) -> Result<SqliteConnection, String> {
    let options = SqliteConnectOptions::new()
        .filename(file)
        .disable_statement_logging()
        .pragma("key", crate::db::sqlcipher_key(key).to_string());
    SqliteConnection::connect_with(&options).await.map_err(|e| e.to_string())
}

/// A file's plaintext: opened under the source key when sealed, as it is
/// when not (a plain vault, or the shared pre-0.2.1 pool's leftovers).
/// `None` for a sealed file this key does not open — one that arrived from
/// elsewhere, or is damaged. It must not stop the whole run.
fn plaintext(bytes: Vec<u8>, source: Source<'_>, context: Context<'_>) -> Option<Vec<u8>> {
    if !crypto::is_sealed(&bytes) {
        return Some(bytes);
    }
    match source {
        Source::Key(vault_key) => crypto::open(&crypto::subkey(vault_key, Purpose::Files), context, &bytes)
            .map(|plain| plain.to_vec())
            .ok(),
        Source::Plain => None,
    }
}

/// Writes a staged file and forces it to disk: the marker that follows says
/// it is there, and after a power cut it must be.
fn write_synced(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    use std::io::Write;
    let mut file = std::fs::File::create(path)?;
    file.write_all(bytes)?;
    file.sync_all()
}

/// Step 1: everything next to the vault, nothing in it. Returns the names of
/// the images and the icons the vault keeps.
async fn prepare(dir: &Path, source: Source<'_>, new_key: &Key, progress: OnProgress<'_>) -> Result<Kept, String> {
    let db_key = crypto::subkey(new_key, Purpose::Database);

    progress(Progress { phase: Phase::Database, done: 0, total: 1 });

    // The database.
    let new_file = dir.join(DB_NEW);
    let mut old = open_source(&dir.join(vault::DB_FILE), source).await?;
    let exported = async {
        let attach = format!(
            "ATTACH DATABASE {} AS reencrypted KEY {}",
            quote_str(&new_file.to_string_lossy()),
            crate::db::sqlcipher_key(&db_key).as_str()
        );
        old.execute(attach.as_str()).await.map_err(|e| e.to_string())?;
        old.execute("SELECT sqlcipher_export('reencrypted')").await.map_err(|e| e.to_string())?;
        old.execute("DETACH DATABASE reencrypted").await.map_err(|e| e.to_string())?;
        row_counts(&mut old).await
    }
    .await;
    // Close on failure too: on Windows the half-finished copy could not
    // be cleared away otherwise.
    old.close().await.ok();
    let expected = exported?;

    // The images and the icons: under a new name into the vault's own
    // folders. The progress counts both as one run.
    let mut renamed = HashMap::new();
    let mut kept = Kept { images: Vec::new(), icons: Vec::new() };
    let lists: Vec<(images::Store, &str, Vec<String>)> = FOLDERS
        .iter()
        .map(|&(kind, staged)| (kind, staged, image_names(&dir.join(kind.subdir()))))
        .collect();
    let total: usize = lists.iter().map(|(_, _, names)| names.len()).sum();
    let mut index = 0;
    for (kind, staged_name, names) in lists {
        let folder = dir.join(kind.subdir());
        let staged = dir.join(staged_name);
        std::fs::create_dir_all(&staged).map_err(|e| format!("create {staged_name}: {e}"))?;
        let keep = match kind {
            images::Store::Images => &mut kept.images,
            images::Store::Icons => &mut kept.icons,
        };
        for name in names {
            progress(Progress { phase: Phase::Images, done: index, total });
            index += 1;
            let bytes = std::fs::read(folder.join(&name)).map_err(|e| format!("read {name}: {e}"))?;
            let Some(bytes) = plaintext(bytes, source, kind.context(&name)) else {
                // Stays as it is — it cannot be opened any more than before.
                eprintln!("[reencrypt] {name} does not open under this vault's key, kept as it is");
                keep.push(name);
                continue;
            };
            let ext = name.rsplit_once('.').map(|(_, ext)| ext).expect("validated image name");
            let (new_name, contents) = images::seal_for_vault(new_key, kind, &bytes, ext);
            let target = staged.join(&new_name);
            if !target.exists() {
                write_synced(&target, &contents).map_err(|e| format!("write {new_name}: {e}"))?;
            }
            keep.push(new_name.clone());
            renamed.insert(name, new_name);
        }
        sync_dir(&staged);
    }
    progress(Progress { phase: Phase::Images, done: total, total });

    // The references in the copy, then the check.
    progress(Progress { phase: Phase::Checking, done: 0, total: 1 });
    let mut new_db = open_keyed(&new_file, &db_key).await?;
    let checked = async {
        rewrite_database(&mut new_db, &renamed).await?;
        let check: String = new_db
            .fetch_one("PRAGMA integrity_check")
            .await
            .map_err(|e| e.to_string())?
            .get(0);
        if check != "ok" {
            return Err(format!("new copy failed its integrity check: {check}"));
        }
        row_counts(&mut new_db).await
    }
    .await;
    new_db.close().await.ok();
    if checked? != expected {
        return Err("new copy does not match the original".into());
    }

    // The drafts. A link is not followed; drafts that cannot be opened
    // are lost, as they already were.
    let drafts = dir.join(vault::DRAFTS_FILE);
    if is_regular_file(&drafts) {
        let bytes = std::fs::read(&drafts).map_err(|e| format!("read drafts: {e}"))?;
        match plaintext(bytes, source, Context::Drafts).map(String::from_utf8) {
            Some(Ok(text)) => {
                let text = rewrite_image_names(&text, &renamed).unwrap_or(text);
                let files_key = crypto::subkey(new_key, Purpose::Files);
                let sealed = crypto::seal(&files_key, Context::Drafts, text.as_bytes());
                vault::write_atomic(dir, DRAFTS_NEW, DRAFTS_NEW_TEMP, &sealed)?;
            }
            _ => eprintln!("[reencrypt] drafts do not open under this vault's key, dropped"),
        }
    }

    // The settings stay plain; only the names of the icons they show change.
    let settings = dir.join(vault::SETTINGS_FILE);
    if is_regular_file(&settings) {
        // Without them the old names would stay, and their files go. Text that
        // is not UTF-8 is nothing the app reads either.
        let bytes = vault::patiently(|| std::fs::read(&settings)).map_err(|e| format!("read settings: {e}"))?;
        if let Some(text) = std::str::from_utf8(&bytes).ok().and_then(|text| rewrite_image_names(text, &renamed)) {
            vault::write_atomic(dir, SETTINGS_NEW, SETTINGS_NEW_TEMP, text.as_bytes())?;
        }
    }

    for keep in [&mut kept.images, &mut kept.icons] {
        keep.sort();
        keep.dedup();
    }
    Ok(kept)
}


/// What a finished run hands back.
struct Reencrypted {
    vault_key: Key,
    recovery_key: zeroize::Zeroizing<String>,
}

/// The whole run under a fresh vault key.
///
/// Once the marker is written the run is decided: whatever happens after,
/// the next open finishes it ([`recover_if_idle`]). So from there on the new
/// key and the recovery key are returned in any case — losing the recovery
/// key of a vault that is going to use it would be the worst outcome.
async fn reencrypt(dir: &Path, source: Source<'_>, password: &str, kdf: KdfParams, progress: OnProgress<'_>) -> Result<Reencrypted, String> {
    if !is_regular_file(&dir.join(vault::DB_FILE)) {
        return Err("no database to encrypt".into());
    }
    check_space(dir)?;
    let (key_file, vault_key, recovery_key) = KeyFile::create(password, kdf)?;
    vault::write_atomic(dir, PENDING_KEY, PENDING_KEY_TEMP, key_file.to_json().as_bytes())?;

    let keep = match prepare(dir, source, &vault_key, progress).await {
        Ok(keep) => keep,
        Err(e) => {
            recover_interrupted(dir).ok();
            return Err(e);
        }
    };

    let marker = Marker { check: key_file.check().to_string(), keep: keep.images, keep_icons: Some(keep.icons) };
    let marker = serde_json::to_string(&marker).map_err(|e| e.to_string())?;
    if let Err(e) = vault::write_atomic(dir, MARKER, MARKER_TEMP, marker.as_bytes()) {
        recover_interrupted(dir).ok();
        return Err(e);
    }
    if let Err(e) = finish_commit(dir) {
        eprintln!("[reencrypt] committed; the swap finishes on the next open: {e}");
    }
    Ok(Reencrypted { vault_key, recovery_key })
}

/// Encrypts the plain vault in `dir` under a new vault key and `password`.
async fn encrypt_dir(dir: &Path, password: &str, kdf: KdfParams, progress: OnProgress<'_>) -> Result<Reencrypted, String> {
    recover_interrupted(dir)?;
    if keys::is_encrypted_dir(dir) {
        return Err(keys::VAULT_ALREADY_ENCRYPTED.into());
    }
    reencrypt(dir, Source::Plain, password, kdf, progress).await
}

/// Moves an encrypted vault in `dir` from `old_key` to a new vault key under
/// `password`. The recovery key is new as well.
async fn rekey_dir(dir: &Path, old_key: &Key, password: &str, kdf: KdfParams, progress: OnProgress<'_>) -> Result<Reencrypted, String> {
    recover_interrupted(dir)?;
    if !keys::read_key_file(dir)?.is_some_and(|file| file.accepts(old_key)) {
        return Err(keys::VAULT_LOCKED.into());
    }
    reencrypt(dir, Source::Key(old_key), password, kdf, progress).await
}

/// One re-encryption at a time — across awaits, so not the `std` mutex. A
/// raw backup (`raw_backup.rs`) and deleting a vault's files hold it as well:
/// neither may meet a swap of database and `vault.key` half done. It reaches
/// this process only; against a background backup in another, a
/// re-encryption and a deletion also wait for the vault's backup lock
/// (`background_backup::wait_for_vault`). Whether a
/// re-encryption itself runs is [`REENCRYPTING`], which [`recover_if_idle`] asks.
pub(crate) static RUNNING: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

/// How many re-encryptions run right now — what [`recover_if_idle`] asks;
/// [`RUNNING`] alone may be held by a backup.
static REENCRYPTING: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);

/// Counts a re-encryption for as long as it lives.
struct Reencrypting;

/// What a re-encryption holds while it runs.
struct ReencryptionGuard {
    _guard: tokio::sync::MutexGuard<'static, ()>,
    /// The vault's backup lock, against a background backup in another
    /// process (`background_backup.rs`), which `RUNNING` does not reach.
    _vault: crate::background_backup::Held,
    _count: Reencrypting,
}

impl ReencryptionGuard {
    /// The locks and the count together, so none is taken without the others.
    async fn begin(app: &tauri::AppHandle, vault_id: &str) -> Result<ReencryptionGuard, String> {
        let guard = RUNNING.lock().await;
        let vault = crate::background_backup::wait_for_vault(app, vault_id).await?;
        Ok(ReencryptionGuard { _guard: guard, _vault: vault, _count: Reencrypting::start() })
    }
}

impl Reencrypting {

    fn start() -> Reencrypting {
        REENCRYPTING.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
        Reencrypting
    }
}

impl Drop for Reencrypting {
    fn drop(&mut self) {
        REENCRYPTING.fetch_sub(1, std::sync::atomic::Ordering::SeqCst);
    }
}

/// Remembers the new key where the old one was remembered, or as asked. A
/// keychain that refuses the new key loses the old one too: it no longer
/// opens anything, and would only make the switch in Settings lie.
async fn remember_new(vault_id: &str, key: &Key, wanted: Option<bool>) -> bool {
    let (id, key) = (vault_id.to_string(), key.clone());
    tauri::async_runtime::spawn_blocking(move || {
        // An entry a lock could not delete is no wish to remember the new key.
        if wanted != Some(true) && keys::forget_if_pending(&id) {
            return false;
        }
        let wanted = wanted.or_else(|| keys::is_remembered(&id).then_some(true));
        let remembered = keys::apply_remember(&id, &key, wanted);
        if wanted == Some(true) && !remembered {
            keys::forget(&id).ok();
        }
        remembered
    })
    .await
    .unwrap_or(false)
}

/// The common end of every run: the new key goes into memory and, if wanted,
/// into the keychain.
async fn adopt(app: &tauri::AppHandle, vault_id: &str, done: Reencrypted, wanted: Option<bool>) -> keys::CreatedKey {
    use tauri::Manager;
    let remembered = remember_new(vault_id, &done.vault_key, wanted).await;
    app.state::<keys::VaultKeys>().insert(vault_id, done.vault_key);
    keys::CreatedKey { recovery_key: done.recovery_key, remembered }
}

fn vault_dir_checked(app: &tauri::AppHandle, vault_id: &str) -> Result<std::path::PathBuf, String> {
    let dir = vault::vault_dir(app, vault_id)?;
    vault::directory_state(&dir)?;
    Ok(dir)
}

/// Moves an unlocked or unlockable vault to a new key under `new_password`.
/// The old key leaves memory for the run, so nothing seals under it in the
/// meantime; it comes back only if the run fails before its commit.
async fn rekey_command(app: &tauri::AppHandle, vault_id: &str, old_key: Key, new_password: &str, wanted: Option<bool>) -> Result<keys::CreatedKey, String> {
    use tauri::Manager;
    keys::check_password(new_password)?;
    let dir = vault_dir_checked(app, vault_id)?;
    let was_unlocked = app.state::<keys::VaultKeys>().get(vault_id).is_some();
    app.state::<keys::VaultKeys>().remove(vault_id);
    crate::db::close_vault(app, vault_id).await;
    match rekey_dir(&dir, &old_key, new_password, keys::DEFAULT_KDF, &progress_events(app, vault_id)).await {
        Ok(done) => Ok(adopt(app, vault_id, done, wanted).await),
        Err(e) => {
            if was_unlocked {
                app.state::<keys::VaultKeys>().insert(vault_id, old_key);
            }
            Err(e)
        }
    }
}

/// Encrypts a plain vault: everything is copied under a new vault key, checked,
/// then swapped in (see the module comment). Returns the recovery key. There
/// is no way back — no command decrypts a vault. The frontend reopens the
/// vault afterwards.
#[tauri::command]
pub async fn vault_encrypt(
    app: tauri::AppHandle,
    vault_id: String,
    password: zeroize::Zeroizing<String>,
    remember_key: Option<bool>,
) -> Result<keys::CreatedKey, String> {
    keys::check_password(&password)?;
    let _running = ReencryptionGuard::begin(&app, &vault_id).await?;
    let dir = vault_dir_checked(&app, &vault_id)?;
    // A vault known as encrypted that turns up plain is not taken as the
    // user's own and encrypted as it lies: it may have been swapped.
    crate::vault_marks::refuse_if_swapped(crate::vault_marks::mark_of(&app, &vault_id), &dir)?;
    crate::db::close_vault(&app, &vault_id).await;
    let done = encrypt_dir(&dir, &password, keys::DEFAULT_KDF, &progress_events(&app, &vault_id)).await?;
    // Only now: a run that failed before its swap leaves the vault plain, and
    // marked it would no longer open. One cut short after the swap is marked
    // when it is next opened and found with `vault.key`.
    crate::vault_marks::mark(&app, &vault_id);
    Ok(adopt(&app, &vault_id, done, remember_key).await)
}

/// Changes the password: checks the current one, then re-encrypts the vault
/// under a new vault key with a new recovery key. A remembered key is
/// replaced by the new one. The frontend reopens the vault afterwards.
#[tauri::command]
pub async fn vault_change_password(
    app: tauri::AppHandle,
    vault_id: String,
    current_password: zeroize::Zeroizing<String>,
    new_password: zeroize::Zeroizing<String>,
) -> Result<keys::CreatedKey, String> {
    let _running = ReencryptionGuard::begin(&app, &vault_id).await?;
    let dir = vault_dir_checked(&app, &vault_id)?;
    let old_key = tauri::async_runtime::spawn_blocking(move || {
        let file = keys::read_key_file(&dir)?.ok_or_else(|| keys::VAULT_NOT_ENCRYPTED.to_string())?;
        file.unlock_with_password(&current_password)
    })
    .await
    .map_err(|e| e.to_string())??;
    rekey_command(&app, &vault_id, old_key, &new_password, None).await
}

/// Dev builds only: the seed vault of an Emerald-Devtools MCP slot opens
/// without a person at the keyboard. The launcher names the vault folder and a
/// test password (`EMERALD_DEV_SEED_VAULT`, `EMERALD_DEV_SEED_PASSWORD`); the
/// plain seed it provisions is encrypted with that password on first sight,
/// and unlocked with it afterwards. Any other folder, and every release
/// build, goes through the normal password dialog.
#[cfg(debug_assertions)]
pub async fn dev_seed(app: &tauri::AppHandle, vault_id: &str) {
    use tauri::Manager;
    let (Ok(seed), Ok(password)) = (std::env::var("EMERALD_DEV_SEED_VAULT"), std::env::var("EMERALD_DEV_SEED_PASSWORD")) else {
        return;
    };
    let Ok(dir) = vault::vault_dir(app, vault_id) else { return };
    if crate::db::normalize_path(&dir.to_string_lossy()) != crate::db::normalize_path(&seed) {
        return;
    }
    let _running = match ReencryptionGuard::begin(app, vault_id).await {
        Ok(running) => running,
        Err(e) => {
            eprintln!("[dev-seed] seed vault busy: {e}");
            return;
        }
    };
    recover_interrupted(&dir).ok();
    let vault_keys = app.state::<keys::VaultKeys>();
    if !keys::is_encrypted_dir(&dir) {
        if is_regular_file(&dir.join(vault::DB_FILE)) {
            match encrypt_dir(&dir, &password, keys::DEFAULT_KDF, &quiet).await {
                Ok(done) => {
                    crate::vault_marks::mark(app, vault_id);
                    vault_keys.insert(vault_id, done.vault_key);
                }
                Err(e) => eprintln!("[dev-seed] could not encrypt the seed vault: {e}"),
            }
        }
        return;
    }
    if vault_keys.get(vault_id).is_none() {
        match keys::read_key_file(&dir).and_then(|file| file.ok_or_else(|| "no key file".to_string())?.unlock_with_password(&password)) {
            Ok(key) => vault_keys.insert(vault_id, key),
            Err(e) => eprintln!("[dev-seed] seed vault does not open with the test password: {e}"),
        }
    }
}

/// "Forgot password": opens with the recovery key and, like a password
/// change, moves the vault to a new key — a leaked old password together with
/// an old `vault.key` copy must not open what is written from now on. Returns
/// the new recovery key; the one just used is spent.
#[tauri::command]
pub async fn vault_recover(
    app: tauri::AppHandle,
    vault_id: String,
    recovery_key: zeroize::Zeroizing<String>,
    new_password: zeroize::Zeroizing<String>,
    remember_key: Option<bool>,
) -> Result<keys::CreatedKey, String> {
    let _running = ReencryptionGuard::begin(&app, &vault_id).await?;
    let dir = vault_dir_checked(&app, &vault_id)?;
    let old_key = tauri::async_runtime::spawn_blocking(move || {
        let file = keys::read_key_file(&dir)?.ok_or_else(|| keys::VAULT_NOT_ENCRYPTED.to_string())?;
        file.unlock_with_recovery_key(&recovery_key)
    })
    .await
    .map_err(|e| e.to_string())??;
    rekey_command(&app, &vault_id, old_key, &new_password, remember_key).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use sha2::{Digest, Sha256};

    const TEST_KDF: KdfParams = KdfParams { memory_kib: 64, iterations: 1, parallelism: 1 };
    const PNG: &[u8] = b"\x89PNG\r\n\x1a\nnot really a png";

    fn plain_name(bytes: &[u8], ext: &str) -> String {
        format!("{:x}.{ext}", Sha256::digest(bytes))
    }

    /// A plain vault: a database whose content and a column refer to an
    /// image, the image itself, drafts, and a migration backup.
    async fn plain_vault() -> (std::path::PathBuf, String) {
        let dir = std::env::temp_dir().join(format!("emerald-enc-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(dir.join(vault::IMAGES_SUBDIR)).unwrap();
        let image = plain_name(PNG, "png");
        std::fs::write(dir.join(vault::IMAGES_SUBDIR).join(&image), PNG).unwrap();

        let options = SqliteConnectOptions::new().filename(dir.join(vault::DB_FILE)).create_if_missing(true);
        let mut conn = SqliteConnection::connect_with(&options).await.unwrap();
        conn.execute("CREATE TABLE entries (id TEXT PRIMARY KEY, content TEXT, cover TEXT, n INTEGER)").await.unwrap();
        conn.execute("CREATE TABLE tags (id TEXT PRIMARY KEY, name TEXT)").await.unwrap();
        sqlx::query("INSERT INTO entries VALUES ('e1', ?, ?, 7)")
            .bind(format!("<p>GEHEIM-MIGRATION</p><img src=\"{image}\"><img src=\"{image}\">"))
            .bind(image.clone())
            .execute(&mut conn)
            .await
            .unwrap();
        conn.execute("INSERT INTO entries VALUES ('e2', 'no image', NULL, 1)").await.unwrap();
        conn.execute("INSERT INTO tags VALUES ('t1', 'Ritual')").await.unwrap();
        conn.close().await.unwrap();

        std::fs::write(dir.join(vault::DRAFTS_FILE), format!("{{\"img\":\"{image}\",\"text\":\"GEHEIM-ENTWURF\"}}")).unwrap();
        (dir, image)
    }

    fn contains(file: &Path, needle: &str) -> bool {
        std::fs::read(file).unwrap().windows(needle.len()).any(|w| w == needle.as_bytes())
    }

    fn stored_images(dir: &Path) -> Vec<String> {
        image_names(&dir.join(vault::IMAGES_SUBDIR))
    }

    /// The cover column of e1, opened under `vault_key`.
    async fn cover(dir: &Path, vault_key: &Key) -> Result<String, String> {
        let db_key = crypto::subkey(vault_key, Purpose::Database);
        let mut conn = open_keyed(&dir.join(vault::DB_FILE), &db_key).await?;
        let cover = conn
            .fetch_one("SELECT cover FROM entries WHERE id = 'e1'")
            .await
            .map_err(|e| e.to_string())?
            .get(0);
        conn.close().await.ok();
        Ok(cover)
    }

    fn assert_no_leftovers(dir: &Path) {
        let names: Vec<String> = std::fs::read_dir(dir).unwrap().flatten().map(|e| e.file_name().to_string_lossy().into_owned()).collect();
        for leftover in [MARKER, PENDING_KEY, DB_NEW, DB_OLD, DRAFTS_NEW, SETTINGS_NEW, IMAGES_NEW, ICONS_NEW] {
            assert!(!names.iter().any(|n| n == leftover), "{leftover} left behind: {names:?}");
        }
    }

    #[tokio::test]
    async fn a_plain_vault_ends_up_fully_encrypted() {
        let (dir, image) = plain_vault().await;
        let Reencrypted { vault_key, recovery_key: recovery, .. } = encrypt_dir(&dir, "correct horse", TEST_KDF, &quiet).await.unwrap();

        // vault.key opens with password and recovery key alike.
        let file = keys::read_key_file(&dir).unwrap().unwrap();
        assert!(file.accepts(&vault_key));
        assert_eq!(*file.unlock_with_recovery_key(&recovery).unwrap(), *vault_key);

        // Nothing plain is left.
        assert_no_leftovers(&dir);
        assert!(!contains(&dir.join(vault::DB_FILE), "GEHEIM-MIGRATION"));
        assert!(!contains(&dir.join(vault::DRAFTS_FILE), "GEHEIM-ENTWURF"));
        let stored = stored_images(&dir);
        assert_eq!(stored.len(), 1);
        let new_name = &stored[0];
        assert_ne!(new_name, &image, "image kept its plain hash name");
        assert!(crypto::is_sealed(&std::fs::read(dir.join(vault::IMAGES_SUBDIR).join(new_name)).unwrap()));

        // The database opens with the key, and every reference follows the image.
        let db_key = crypto::subkey(&vault_key, Purpose::Database);
        let mut conn = open_keyed(&dir.join(vault::DB_FILE), &db_key).await.unwrap();
        let row = conn.fetch_one("SELECT content, cover, n FROM entries WHERE id = 'e1'").await.unwrap();
        let content: String = row.get(0);
        let cover: String = row.get(1);
        assert_eq!(content.matches(new_name.as_str()).count(), 2);
        assert!(!content.contains(&image));
        assert_eq!(&cover, new_name);
        assert_eq!(row.get::<i64, _>(2), 7);
        let tags: i64 = conn.fetch_one("SELECT COUNT(*) FROM tags").await.unwrap().get(0);
        assert_eq!(tags, 1);
        conn.close().await.unwrap();

        // Drafts follow too.
        let files_key = crypto::subkey(&vault_key, Purpose::Files);
        let drafts = crypto::open(&files_key, Context::Drafts, &std::fs::read(dir.join(vault::DRAFTS_FILE)).unwrap()).unwrap();
        let drafts = String::from_utf8(drafts.to_vec()).unwrap();
        assert!(drafts.contains(new_name.as_str()) && drafts.contains("GEHEIM-ENTWURF"));
        std::fs::remove_dir_all(&dir).ok();
    }

    #[tokio::test]
    async fn a_new_password_means_a_new_key_for_everything() {
        let (dir, _) = plain_vault().await;
        let Reencrypted { vault_key: old_key, recovery_key: old_recovery, .. } = encrypt_dir(&dir, "correct horse", TEST_KDF, &quiet).await.unwrap();
        let old_file = keys::read_key_file(&dir).unwrap().unwrap();
        let old_image = stored_images(&dir).remove(0);

        let Reencrypted { vault_key: new_key, recovery_key: new_recovery, .. } = rekey_dir(&dir, &old_key, "battery staple", TEST_KDF, &quiet).await.unwrap();
        assert_ne!(*new_key, *old_key);
        assert_no_leftovers(&dir);

        // The old vault.key — say, from cloud history — no longer opens anything.
        assert!(cover(&dir, &old_file.unlock_with_password("correct horse").unwrap()).await.is_err());
        let file = keys::read_key_file(&dir).unwrap().unwrap();
        assert!(file.unlock_with_password("correct horse").is_err());
        assert!(file.unlock_with_recovery_key(&old_recovery).is_err());
        assert_eq!(*file.unlock_with_recovery_key(&new_recovery).unwrap(), *new_key);

        // Images moved to new names, references with them, drafts resealed.
        let images = stored_images(&dir);
        assert_eq!(images.len(), 1);
        assert_ne!(images[0], old_image);
        assert_eq!(cover(&dir, &new_key).await.unwrap(), images[0]);
        let files_key = crypto::subkey(&new_key, Purpose::Files);
        let drafts = crypto::open(&files_key, Context::Drafts, &std::fs::read(dir.join(vault::DRAFTS_FILE)).unwrap()).unwrap();
        assert!(String::from_utf8(drafts.to_vec()).unwrap().contains(images[0].as_str()));
        std::fs::remove_dir_all(&dir).ok();
    }

    #[tokio::test]
    async fn a_crash_before_the_commit_leaves_the_original() {
        let (dir, image) = plain_vault().await;
        let (file, new_key, _) = KeyFile::create("correct horse", TEST_KDF).unwrap();
        vault::write_atomic(&dir, PENDING_KEY, PENDING_KEY_TEMP, file.to_json().as_bytes()).unwrap();
        prepare(&dir, Source::Plain, &new_key, &quiet).await.unwrap();
        // Crash here: no marker. The next open cleans up.
        recover_interrupted(&dir).unwrap();
        assert!(!keys::is_encrypted_dir(&dir));
        assert_no_leftovers_except_backup(&dir);
        assert_eq!(stored_images(&dir), vec![image]);
        assert!(contains(&dir.join(vault::DB_FILE), "GEHEIM-MIGRATION"));
        // And it can be encrypted normally afterwards.
        encrypt_dir(&dir, "correct horse", TEST_KDF, &quiet).await.unwrap();
        assert!(keys::is_encrypted_dir(&dir));
        std::fs::remove_dir_all(&dir).ok();
    }

    fn assert_no_leftovers_except_backup(dir: &Path) {
        for leftover in [MARKER, PENDING_KEY, DB_NEW, DRAFTS_NEW, SETTINGS_NEW, IMAGES_NEW, ICONS_NEW] {
            assert!(!dir.join(leftover).exists(), "{leftover} left behind");
        }
    }

    #[tokio::test]
    async fn a_crash_during_the_commit_is_finished_on_recovery() {
        let (dir, _) = plain_vault().await;
        let (file, new_key, _) = KeyFile::create("correct horse", TEST_KDF).unwrap();
        vault::write_atomic(&dir, PENDING_KEY, PENDING_KEY_TEMP, file.to_json().as_bytes()).unwrap();
        let keep = prepare(&dir, Source::Plain, &new_key, &quiet).await.unwrap().images;
        write_marker(&dir, &file, &keep);
        // Crash in the middle of the swap: the database is already set aside.
        std::fs::rename(dir.join(vault::DB_FILE), dir.join(DB_OLD)).unwrap();
        recover_interrupted(&dir).unwrap();
        assert!(keys::read_key_file(&dir).unwrap().unwrap().accepts(&new_key));
        assert_no_leftovers(&dir);
        assert_eq!(stored_images(&dir), keep);
        assert_eq!(cover(&dir, &new_key).await.unwrap(), keep[0]);
        std::fs::remove_dir_all(&dir).ok();
    }

    fn write_marker(dir: &Path, file: &KeyFile, keep: &[String]) {
        let marker = Marker { check: file.check().to_string(), keep: keep.to_vec(), keep_icons: None };
        vault::write_atomic(dir, MARKER, MARKER_TEMP, serde_json::to_string(&marker).unwrap().as_bytes()).unwrap();
    }

    #[tokio::test]
    async fn a_marker_without_its_key_touches_nothing() {
        // A crash leftover without the new key — or a planted marker: no
        // swap, no deletion.
        let (dir, image) = plain_vault().await;
        let (file, new_key, _) = KeyFile::create("correct horse", TEST_KDF).unwrap();
        vault::write_atomic(&dir, PENDING_KEY, PENDING_KEY_TEMP, file.to_json().as_bytes()).unwrap();
        let keep = prepare(&dir, Source::Plain, &new_key, &quiet).await.unwrap().images;
        std::fs::remove_file(dir.join(PENDING_KEY)).unwrap();
        write_marker(&dir, &file, &keep);
        assert!(recover_interrupted(&dir).is_err());
        assert!(!keys::is_encrypted_dir(&dir));
        assert!(contains(&dir.join(vault::DB_FILE), "GEHEIM-MIGRATION"));
        assert_eq!(stored_images(&dir), vec![image.clone()]);

        let (other, _, _) = KeyFile::create("other horse!", TEST_KDF).unwrap();
        write_marker(&dir, &other, &[]);
        assert!(recover_interrupted(&dir).is_err());
        assert_eq!(stored_images(&dir), vec![image]);
        std::fs::write(dir.join(MARKER), "not json").unwrap();
        assert!(recover_interrupted(&dir).is_err());
        assert!(contains(&dir.join(vault::DB_FILE), "GEHEIM-MIGRATION"));
        std::fs::remove_dir_all(&dir).ok();
    }

    #[tokio::test]
    async fn the_status_check_leaves_a_running_reencryption_alone() {
        let (dir, _) = plain_vault().await;
        let (file, new_key, _) = KeyFile::create("correct horse", TEST_KDF).unwrap();
        vault::write_atomic(&dir, PENDING_KEY, PENDING_KEY_TEMP, file.to_json().as_bytes()).unwrap();
        prepare(&dir, Source::Plain, &new_key, &quiet).await.unwrap();
        {
            let _active = Reencrypting::start();
            recover_if_idle(&dir).unwrap();
            assert!(dir.join(PENDING_KEY).exists() && dir.join(IMAGES_NEW).exists() && dir.join(DB_NEW).exists());
        }
        // Without a run in progress it is a crash remnant and gets cleared away.
        recover_if_idle(&dir).unwrap();
        assert!(!dir.join(PENDING_KEY).exists() && !dir.join(IMAGES_NEW).exists());
        std::fs::remove_dir_all(&dir).ok();
    }

    #[tokio::test]
    async fn a_foreign_sealed_image_does_not_block_a_new_key() {
        let (dir, _) = plain_vault().await;
        let done = encrypt_dir(&dir, "correct horse", TEST_KDF, &quiet).await.unwrap();
        let foreign = format!("{}.png", "c".repeat(64));
        let sealed = crypto::seal(&crypto::random_key(), Context::Image(&foreign), b"from elsewhere");
        std::fs::write(dir.join(vault::IMAGES_SUBDIR).join(&foreign), sealed).unwrap();
        rekey_dir(&dir, &done.vault_key, "battery staple", TEST_KDF, &quiet).await.unwrap();
        assert!(stored_images(&dir).contains(&foreign));
        assert_eq!(stored_images(&dir).len(), 2);
        std::fs::remove_dir_all(&dir).ok();
    }

    #[tokio::test]
    async fn icons_are_sealed_in_their_own_folder_and_renamed_in_the_rows() {
        let (dir, _) = plain_vault().await;
        const ICON: &[u8] = b"\x89PNG\r\n\x1a\na small icon";
        let icon = plain_name(ICON, "png");
        std::fs::create_dir_all(dir.join(vault::ICONS_SUBDIR)).unwrap();
        std::fs::write(dir.join(vault::ICONS_SUBDIR).join(&icon), ICON).unwrap();
        // A template naming it, so the rename has a row to reach.
        let options = SqliteConnectOptions::new().filename(dir.join(vault::DB_FILE));
        let mut conn = SqliteConnection::connect_with(&options).await.unwrap();
        conn.execute("CREATE TABLE templates (id TEXT PRIMARY KEY, icon TEXT)").await.unwrap();
        sqlx::query("INSERT INTO templates VALUES ('t1', ?)").bind(icon.clone()).execute(&mut conn).await.unwrap();
        conn.close().await.unwrap();
        // A group of the rail naming it too, in the settings.
        std::fs::write(dir.join(vault::SETTINGS_FILE), format!(r#"{{"icon":"{icon}"}}"#)).unwrap();
        let settings_name = |name: &str| std::fs::read_to_string(dir.join(vault::SETTINGS_FILE)).unwrap() == format!(r#"{{"icon":"{name}"}}"#);

        let done = encrypt_dir(&dir, "correct horse", TEST_KDF, &quiet).await.unwrap();
        assert_no_leftovers(&dir);
        let icons = image_names(&dir.join(vault::ICONS_SUBDIR));
        assert_eq!(icons.len(), 1);
        let new_icon = &icons[0];
        assert_ne!(new_icon, &icon, "icon kept its plain hash name");
        // Sealed as an icon, not as an image: the pictures' context does not open it.
        let files_key = crypto::subkey(&done.vault_key, Purpose::Files);
        let sealed = std::fs::read(dir.join(vault::ICONS_SUBDIR).join(new_icon)).unwrap();
        assert_eq!(crypto::open(&files_key, Context::Icon(new_icon), &sealed).unwrap().as_slice(), ICON);
        assert!(crypto::open(&files_key, Context::Image(new_icon), &sealed).is_err());
        assert_eq!(stored_images(&dir).len(), 1, "the icon landed among the pictures");

        let db_key = crypto::subkey(&done.vault_key, Purpose::Database);
        let mut conn = open_keyed(&dir.join(vault::DB_FILE), &db_key).await.unwrap();
        let stored: String = conn.fetch_one("SELECT icon FROM templates WHERE id = 't1'").await.unwrap().get(0);
        assert_eq!(&stored, new_icon);
        assert!(settings_name(new_icon));
        conn.close().await.unwrap();

        // A second key renames it again, the old file goes.
        let again = rekey_dir(&dir, &done.vault_key, "battery staple", TEST_KDF, &quiet).await.unwrap();
        let icons = image_names(&dir.join(vault::ICONS_SUBDIR));
        assert_eq!(icons.len(), 1);
        assert_ne!(&icons[0], new_icon);
        assert!(settings_name(&icons[0]));
        let files_key = crypto::subkey(&again.vault_key, Purpose::Files);
        let sealed = std::fs::read(dir.join(vault::ICONS_SUBDIR).join(&icons[0])).unwrap();
        assert!(crypto::open(&files_key, Context::Icon(&icons[0]), &sealed).is_ok());
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn image_names_are_rewritten_only_where_whole() {
        let old = format!("{}.png", "a".repeat(64));
        let new = format!("{}.png", "b".repeat(64));
        let map = HashMap::from([(old.clone(), new.clone())]);
        assert_eq!(rewrite_image_names(&format!("src=\"{old}\" x {old}"), &map), Some(format!("src=\"{new}\" x {new}")));
        // Longer hex sequences, other extensions and unknown names stay.
        assert_eq!(rewrite_image_names(&format!("f{old}"), &map), None);
        assert_eq!(rewrite_image_names(&format!("{}.pngx", "a".repeat(64)), &map), None);
        assert_eq!(rewrite_image_names(&format!("{}.png", "c".repeat(64)), &map), None);
        assert_eq!(rewrite_image_names("nothing here", &map), None);
    }
}
