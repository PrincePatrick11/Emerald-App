//! The automatic backup while the app is closed: the app itself, started by
//! the system with [`ARG`], without a window. It backs up the vaults that are
//! due — the setting, the rule and the raw backup of `auto_backup.rs` — and
//! ends. Nothing else of the app runs in that process.
//!
//! The system starts it through a task of the logged-in user, set up and
//! taken away by the switch on the start page: a scheduled task on Windows, a
//! launchd agent on macOS, at logon and every hour. Neither needs admin
//! rights or a stored password; neither runs while nobody is logged in. Linux
//! has none.
//!
//! Two locks keep the app and a background run apart, both files below
//! `{appDataDir}/auto-backup-locks/`, held by an open file and so released by
//! the system when a process ends, however it ends:
//!
//! - `app.lock` is held by the running app for its whole life. A background
//!   run that finds it held does nothing — the app backs up on its own — and
//!   checks it again before every vault, so a run in progress stops at the
//!   next vault once the app is started.
//! - `{vault id}.lock` is held by whoever backs that vault up, app or
//!   background run. Whoever does not get it leaves that vault for this run.
//!
//! What a background run came to is written to `{appDataDir}/auto-backup-background.json`
//! and shown on the start page when the app is next opened.

use std::collections::BTreeMap;
use std::fs::File;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use tauri::Manager;

use crate::auto_backup::{self, Outcome};
use crate::vault;

/// The argument the task starts the app with.
pub const ARG: &str = "--background-backup";

const LOCK_DIR: &str = "auto-backup-locks";
const APP_LOCK: &str = "app.lock";
const REPORT_FILE: &str = "auto-backup-background.json";
const REPORT_TEMP_FILE: &str = "auto-backup-background.json.tmp";

/// Set in the process of a background run. It then only reads the list of
/// encrypted vaults (`vault_marks.rs`) and never writes it: that file's write
/// lock reaches one process, and the app may be started during a run.
static HEADLESS: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

pub fn is_headless() -> bool {
    HEADLESS.load(std::sync::atomic::Ordering::Relaxed)
}

/// Whether this process was started as a background run.
pub fn requested() -> bool {
    std::env::args_os().skip(1).any(|arg| arg == ARG)
}

/// Whether this system has a task to start the background run.
pub const SUPPORTED: bool = cfg!(any(target_os = "windows", target_os = "macos"));

// ── locks ────────────────────────────────────────────────────────────────────

/// A lock held for as long as this lives.
pub struct Held(#[allow(dead_code)] File);

/// Takes the lock in `path` if nobody holds it: `None` when someone does. The
/// file stays — an empty file, it costs nothing and saves a race on removal.
pub fn try_hold(path: &Path) -> Result<Option<Held>, String> {
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir).map_err(|e| format!("create {}: {e}", dir.display()))?;
    }
    let file = std::fs::OpenOptions::new()
        .read(true)
        .write(true)
        .create(true)
        .truncate(false)
        .open(path)
        .map_err(|e| format!("open {}: {e}", path.display()))?;
    match file.try_lock() {
        Ok(()) => Ok(Some(Held(file))),
        Err(std::fs::TryLockError::WouldBlock) => Ok(None),
        Err(std::fs::TryLockError::Error(e)) => Err(format!("lock {}: {e}", path.display())),
    }
}

fn lock_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    Ok(app.path().app_data_dir().map_err(|e| e.to_string())?.join(LOCK_DIR))
}

/// The lock of one vault's backup. Vault ids are checked before they become
/// a path (`vault::is_valid_vault_id`).
pub fn hold_vault(app: &tauri::AppHandle, vault_id: &str) -> Result<Option<Held>, String> {
    if !vault::is_valid_vault_id(vault_id) {
        return Err("invalid vault id".to_string());
    }
    try_hold(&lock_dir(app)?.join(format!("{vault_id}.lock")))
}

/// How long a password change or a deletion waits for another process's
/// backup of the vault — a large vault on a slow disk takes minutes.
const VAULT_WAIT: std::time::Duration = std::time::Duration::from_secs(30 * 60);

/// Waits until no other process backs the vault up and holds its lock: what a
/// password change and the deletion of a vault's files do first, beside
/// `reencrypt::RUNNING`, which covers this process only. A background run
/// that began before the app was started may still be copying the vault.
/// `AUTO_BACKUP_BUSY` when it is still held after [`VAULT_WAIT`].
pub async fn wait_for_vault(app: &tauri::AppHandle, vault_id: &str) -> Result<Held, String> {
    let deadline = std::time::Instant::now() + VAULT_WAIT;
    loop {
        if let Some(held) = hold_vault(app, vault_id)? {
            return Ok(held);
        }
        if std::time::Instant::now() >= deadline {
            return Err("AUTO_BACKUP_BUSY".to_string());
        }
        tokio::time::sleep(std::time::Duration::from_millis(500)).await;
    }
}

fn try_hold_app(app: &tauri::AppHandle) -> Result<Option<Held>, String> {
    try_hold(&lock_dir(app)?.join(APP_LOCK))
}

/// Taken by the running app at its start and held until it ends. `None` when
/// someone holds it already — another instance of the app, or a background
/// run looking at it this very moment; the schedule tries again on its next
/// pass (`auto_backup::start`).
pub fn hold_app(app: &tauri::AppHandle) -> Option<Held> {
    match try_hold_app(app) {
        Ok(held) => held,
        Err(e) => {
            eprintln!("[auto-backup] app lock: {e}");
            None
        }
    }
}

/// Whether the app is running — or the lock cannot be told, which counts the
/// same: a background run then does nothing rather than meet an open vault.
fn app_running(app: &tauri::AppHandle) -> bool {
    match try_hold_app(app) {
        Ok(Some(_probe)) => false,
        Ok(None) => true,
        Err(e) => {
            eprintln!("[auto-backup] app lock: {e}");
            true
        }
    }
}

// ── the report ───────────────────────────────────────────────────────────────

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Report {
    /// When a background run last looked, RFC 3339 in local time.
    #[serde(default)]
    pub last_run: Option<String>,
    /// Per vault, what its last background run came to.
    #[serde(default)]
    pub vaults: BTreeMap<String, VaultResult>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultResult {
    pub at: String,
    /// One of `auto_backup`'s failure codes; `None` when it went well.
    pub error: Option<String>,
}

fn report_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    app.path().app_data_dir().map_err(|e| e.to_string())
}

/// A missing or broken report reads as none.
pub fn load_report(app: &tauri::AppHandle) -> Report {
    report_dir(app)
        .ok()
        .and_then(|dir| std::fs::read_to_string(dir.join(REPORT_FILE)).ok())
        .and_then(|raw| serde_json::from_str(&raw).ok())
        .unwrap_or_default()
}

/// Forgets what background runs reported — when the switch goes off.
pub fn clear_report(app: &tauri::AppHandle) {
    if let Ok(dir) = report_dir(app) {
        match std::fs::remove_file(dir.join(REPORT_FILE)) {
            Ok(()) => {}
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
            Err(e) => eprintln!("[auto-backup] removing the report failed: {e}"),
        }
    }
}

fn write_report(app: &tauri::AppHandle, report: &Report) -> Result<(), String> {
    let dir = report_dir(app)?;
    let json = serde_json::to_vec_pretty(report).map_err(|e| e.to_string())?;
    vault::write_atomic(&dir, REPORT_FILE, REPORT_TEMP_FILE, &json)
}

/// Enters one vault's outcome. A busy vault keeps what it had: it was not
/// looked at, not found wanting.
fn record(report: &mut Report, vault_id: &str, outcome: &Outcome, at: &str) {
    let error = match outcome {
        Outcome::Written | Outcome::NotDue => None,
        Outcome::Failed(code) => Some(code.to_string()),
        Outcome::Busy => return,
    };
    report.vaults.insert(vault_id.to_string(), VaultResult { at: at.to_string(), error });
}

// ── the run ──────────────────────────────────────────────────────────────────

/// One background run: every chosen vault that is due, unless the app runs
/// or the background backup is switched off.
async fn run(app: &tauri::AppHandle) {
    let state = auto_backup::load_state(app);
    // Nothing to do: switched off (the app takes a task that stayed away at
    // its next start), no vault chosen, or the app runs and backs up itself.
    if !state.background || state.vaults.is_empty() || app_running(app) {
        return;
    }
    if let Err(e) = vault::register_from_vaults_file(app) {
        eprintln!("[auto-backup] reading the vault list failed: {e}");
        return;
    }
    let mut report = load_report(app);
    report.vaults.retain(|id, _| state.vaults.contains(id));
    for vault_id in &state.vaults {
        if app_running(app) {
            break;
        }
        let outcome = auto_backup::run_one(app, vault_id, false).await;
        record(&mut report, vault_id, &outcome, &now());
    }
    report.last_run = Some(now());
    if let Err(e) = write_report(app, &report) {
        eprintln!("[auto-backup] writing the report failed: {e}");
    }
}

fn now() -> String {
    chrono::Local::now().to_rfc3339_opts(chrono::SecondsFormat::Secs, false)
}

/// The longest a background run may take — a share that never answers must
/// not hold up every run after it. launchd has no limit of its own; the
/// Windows task says the same (`ExecutionTimeLimit`).
const RUN_LIMIT: std::time::Duration = std::time::Duration::from_secs(2 * 60 * 60);

/// The process of a background run: the app without windows, plugins or
/// commands — only what a backup needs — that ends when the run is done.
pub fn run_headless(mut context: tauri::Context<tauri::Wry>) {
    HEADLESS.store(true, std::sync::atomic::Ordering::Relaxed);
    context.config_mut().app.windows.clear();
    let builder = tauri::Builder::default();
    // No menu bar for a process nobody sees.
    #[cfg(target_os = "macos")]
    let builder = builder.enable_macos_default_menu(false);
    let built = builder
        .manage(vault::VaultRegistry::default())
        .manage(crate::db::Databases::default())
        .manage(crate::keys::VaultKeys::default())
        .manage(auto_backup::AutoBackup::default())
        .setup(|app| {
            // No Dock icon, and never the active app: the keyboard stays where
            // the user is typing.
            #[cfg(target_os = "macos")]
            app.set_activation_policy(tauri::ActivationPolicy::Prohibited);
            let handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                run(&handle).await;
                handle.exit(0);
            });
            let limit = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                tokio::time::sleep(RUN_LIMIT).await;
                eprintln!("[auto-backup] background run took too long, ending it");
                limit.exit(0);
            });
            Ok(())
        })
        .build(context);
    match built {
        Ok(app) => app.run(|_app, _event| {
            // macOS hands a click on the app's icon to the running instance
            // of the bundle — this one, which has no window. The app proper is
            // started instead, and this run ends: the app backs up itself.
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Reopen { .. } = _event {
                open_app_proper();
                _app.exit(0);
            }
        }),
        Err(e) => eprintln!("[auto-backup] background run could not start: {e}"),
    }
}

/// Starts the app's bundle as a new instance, with its window.
#[cfg(target_os = "macos")]
fn open_app_proper() {
    let bundle = std::env::current_exe()
        .ok()
        .and_then(|exe| exe.ancestors().nth(3).map(Path::to_path_buf))
        .filter(|bundle| bundle.extension().is_some_and(|ext| ext == "app"));
    match bundle {
        Some(bundle) => {
            if let Err(e) = std::process::Command::new("/usr/bin/open").arg("-n").arg(&bundle).spawn() {
                eprintln!("[auto-backup] could not open {}: {e}", bundle.display());
            }
        }
        None => eprintln!("[auto-backup] not inside an app bundle, nothing to open"),
    }
}

// ── the task ─────────────────────────────────────────────────────────────────

/// The name of the task, per installation: a development build and the
/// installed app each keep their own.
#[cfg(any(target_os = "windows", test))]
fn task_name(identifier: &str) -> String {
    format!("Emerald automatic backup ({identifier})")
}

#[cfg(any(target_os = "windows", target_os = "macos", test))]
fn escape_xml(text: &str) -> String {
    text.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;").replace('"', "&quot;").replace('\'', "&apos;")
}

/// Sets the task up for the program running now, replacing one that is there.
/// Called on switching on and at every start of the app while it is on: after
/// an update or a move the task names this program again.
pub fn install(app: &tauri::AppHandle) -> Result<(), String> {
    let exe = std::env::current_exe().map_err(|e| format!("current exe: {e}"))?;
    let exe = exe.to_str().ok_or("program path is not valid UTF-8")?.to_string();
    platform::install(&app.config().identifier, &exe)
}

/// Takes the task away and makes sure it is gone. Fine when there is none.
pub fn remove(app: &tauri::AppHandle) -> Result<(), String> {
    platform::remove(&app.config().identifier)
}

#[cfg(any(target_os = "windows", test))]
fn windows_task_xml(exe: &str, user: &str) -> String {
    let (exe, user, arg) = (escape_xml(exe), escape_xml(user), escape_xml(ARG));
    // At logon (a little later, the desktop first) and every hour; a start
    // missed while the computer slept is made up; on battery too; never two at
    // once; only while the user is logged on, with the user's own rights.
    format!(
        r#"<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <RegistrationInfo>
    <Description>Emerald: automatic backup while the app is closed. Switched on and off on the app's start page.</Description>
  </RegistrationInfo>
  <Triggers>
    <LogonTrigger>
      <Enabled>true</Enabled>
      <UserId>{user}</UserId>
      <Delay>PT2M</Delay>
    </LogonTrigger>
    <TimeTrigger>
      <Enabled>true</Enabled>
      <StartBoundary>2026-01-01T00:00:00</StartBoundary>
      <Repetition>
        <Interval>PT1H</Interval>
      </Repetition>
    </TimeTrigger>
  </Triggers>
  <Principals>
    <Principal id="Author">
      <UserId>{user}</UserId>
      <LogonType>InteractiveToken</LogonType>
      <RunLevel>LeastPrivilege</RunLevel>
    </Principal>
  </Principals>
  <Settings>
    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>
    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>
    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>
    <StartWhenAvailable>true</StartWhenAvailable>
    <RunOnlyIfNetworkAvailable>false</RunOnlyIfNetworkAvailable>
    <IdleSettings>
      <StopOnIdleEnd>false</StopOnIdleEnd>
      <RestartOnIdle>false</RestartOnIdle>
    </IdleSettings>
    <Enabled>true</Enabled>
    <Hidden>false</Hidden>
    <ExecutionTimeLimit>PT2H</ExecutionTimeLimit>
    <Priority>7</Priority>
  </Settings>
  <Actions Context="Author">
    <Exec>
      <Command>{exe}</Command>
      <Arguments>{arg}</Arguments>
    </Exec>
  </Actions>
</Task>
"#
    )
}

#[cfg(any(target_os = "macos", test))]
fn launchd_plist(label: &str, exe: &str) -> String {
    let (label, exe, arg) = (escape_xml(label), escape_xml(exe), escape_xml(ARG));
    // At login and every hour; launchd makes up a start missed during sleep
    // once, and never starts a second while one runs.
    format!(
        r#"<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>{label}</string>
  <key>ProgramArguments</key>
  <array>
    <string>{exe}</string>
    <string>{arg}</string>
  </array>
  <key>RunAtLoad</key>
  <true/>
  <key>StartInterval</key>
  <integer>3600</integer>
  <key>ProcessType</key>
  <string>Background</string>
</dict>
</plist>
"#
    )
}

/// A macOS program that will not be there again: started from the disk
/// image, or from where macOS moved an app it does not trust yet (App
/// Translocation). An agent naming it would fail every hour unseen.
#[cfg(any(target_os = "macos", test))]
fn is_passing_path(exe: &str) -> bool {
    exe.contains("/AppTranslocation/") || exe.starts_with("/Volumes/")
}

#[cfg(target_os = "windows")]
mod platform {
    use std::os::windows::process::CommandExt;
    use std::process::{Command, Output};

    /// No console window flashing up for `schtasks`.
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;

    fn schtasks(args: &[&str]) -> Result<Output, String> {
        Command::new("schtasks")
            .args(args)
            .creation_flags(CREATE_NO_WINDOW)
            .output()
            .map_err(|e| format!("schtasks: {e}"))
    }

    fn exists(name: &str) -> Result<bool, String> {
        Ok(schtasks(&["/Query", "/TN", name])?.status.success())
    }

    fn user() -> Result<String, String> {
        let name = std::env::var("USERNAME").map_err(|_| "no USERNAME")?;
        Ok(match std::env::var("USERDOMAIN") {
            Ok(domain) if !domain.is_empty() => format!("{domain}\\{name}"),
            _ => name,
        })
    }

    pub fn install(identifier: &str, exe: &str) -> Result<(), String> {
        let name = super::task_name(identifier);
        let xml = super::windows_task_xml(exe, &user()?);
        // `schtasks /XML` reads UTF-16 with its byte order mark.
        let mut bytes = vec![0xFF, 0xFE];
        bytes.extend(xml.encode_utf16().flat_map(u16::to_le_bytes));
        let file = std::env::temp_dir().join(format!("emerald-backup-task-{}.xml", std::process::id()));
        std::fs::write(&file, bytes).map_err(|e| format!("write {}: {e}", file.display()))?;
        let created = schtasks(&["/Create", "/TN", &name, "/XML", &file.to_string_lossy(), "/F"]);
        std::fs::remove_file(&file).ok();
        let created = created?;
        if !created.status.success() {
            return Err(format!("schtasks /Create failed: {}", String::from_utf8_lossy(&created.stderr).trim()));
        }
        Ok(())
    }

    pub fn remove(identifier: &str) -> Result<(), String> {
        let name = super::task_name(identifier);
        if !exists(&name)? {
            return Ok(());
        }
        let deleted = schtasks(&["/Delete", "/TN", &name, "/F"])?;
        // Gone is what counts, whatever `/Delete` said.
        if exists(&name)? {
            return Err(format!("schtasks /Delete failed: {}", String::from_utf8_lossy(&deleted.stderr).trim()));
        }
        Ok(())
    }
}

#[cfg(target_os = "macos")]
mod platform {
    use std::path::PathBuf;
    use std::process::Command;

    fn label(identifier: &str) -> String {
        format!("{identifier}.auto-backup")
    }

    fn plist_path(identifier: &str) -> Result<PathBuf, String> {
        let home = std::env::var_os("HOME").ok_or("no HOME")?;
        Ok(PathBuf::from(home).join("Library/LaunchAgents").join(format!("{}.plist", label(identifier))))
    }

    fn domain() -> Result<String, String> {
        let out = Command::new("id").arg("-u").output().map_err(|e| format!("id: {e}"))?;
        let uid = String::from_utf8_lossy(&out.stdout).trim().to_string();
        if !out.status.success() || uid.is_empty() || !uid.bytes().all(|b| b.is_ascii_digit()) {
            return Err("no user id".to_string());
        }
        Ok(format!("gui/{uid}"))
    }

    fn launchctl(args: &[&str]) -> Result<std::process::Output, String> {
        Command::new("launchctl").args(args).output().map_err(|e| format!("launchctl: {e}"))
    }

    fn loaded(domain: &str, label: &str) -> Result<bool, String> {
        Ok(launchctl(&["print", &format!("{domain}/{label}")])?.status.success())
    }

    /// Unloads the agent and waits until launchd has let it go: `bootout`
    /// may return while a running job is still on its way out.
    fn boot_out(domain: &str, label: &str) -> Result<(), String> {
        launchctl(&["bootout", &format!("{domain}/{label}")]).ok();
        for _ in 0..50 {
            if !loaded(domain, label)? {
                return Ok(());
            }
            std::thread::sleep(std::time::Duration::from_millis(100));
        }
        Err("launchd agent still loaded".to_string())
    }

    pub fn install(identifier: &str, exe: &str) -> Result<(), String> {
        if super::is_passing_path(exe) {
            return Err(format!("the app runs from a passing location, move it to Applications first: {exe}"));
        }
        let (label, path, domain) = (label(identifier), plist_path(identifier)?, domain()?);
        let plist = super::launchd_plist(&label, exe);
        let current = std::fs::read_to_string(&path).ok();
        if current.as_deref() == Some(plist.as_str()) && loaded(&domain, &label)? {
            return Ok(());
        }
        // Another program path, or not loaded: out with the old one, in with this.
        boot_out(&domain, &label)?;
        let dir = path.parent().ok_or("no LaunchAgents folder")?;
        std::fs::create_dir_all(dir).map_err(|e| format!("create {}: {e}", dir.display()))?;
        let name = path.file_name().and_then(|n| n.to_str()).ok_or("plist name")?.to_string();
        crate::vault::write_atomic(dir, &name, &format!("{name}.tmp"), plist.as_bytes())?;
        let out = launchctl(&["bootstrap", &domain, &path.to_string_lossy()])?;
        if !out.status.success() && !loaded(&domain, &label)? {
            return Err(format!("launchctl bootstrap failed: {}", String::from_utf8_lossy(&out.stderr).trim()));
        }
        Ok(())
    }

    pub fn remove(identifier: &str) -> Result<(), String> {
        let (label, path, domain) = (label(identifier), plist_path(identifier)?, domain()?);
        // The file first: a login before launchd let go finds nothing to load.
        match std::fs::remove_file(&path) {
            Ok(()) => {}
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
            Err(e) => return Err(format!("remove {}: {e}", path.display())),
        }
        boot_out(&domain, &label)
    }
}

#[cfg(not(any(target_os = "windows", target_os = "macos")))]
mod platform {
    pub fn install(_identifier: &str, _exe: &str) -> Result<(), String> {
        Err("background backup is not supported on this system".to_string())
    }

    /// Nothing can have been set up here.
    pub fn remove(_identifier: &str) -> Result<(), String> {
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicUsize, Ordering};

    static NEXT: AtomicUsize = AtomicUsize::new(0);

    fn scratch() -> PathBuf {
        let n = NEXT.fetch_add(1, Ordering::Relaxed);
        let dir = std::env::temp_dir().join(format!("emerald-background-{}-{n}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn a_held_lock_is_not_given_twice_and_free_again_once_dropped() {
        let dir = scratch();
        let path = dir.join(LOCK_DIR).join("v1.lock");
        let first = try_hold(&path).unwrap();
        assert!(first.is_some(), "the folder is made, the lock taken");
        assert!(try_hold(&path).unwrap().is_none(), "a second holder must not get it");
        // Another vault's lock is another lock.
        assert!(try_hold(&dir.join(LOCK_DIR).join("v2.lock")).unwrap().is_some());
        drop(first);
        assert!(try_hold(&path).unwrap().is_some(), "free once the holder is gone");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn the_report_keeps_a_busy_vaults_last_result() {
        let mut report = Report::default();
        record(&mut report, "a", &Outcome::Failed("dirMissing"), "t1");
        record(&mut report, "b", &Outcome::Written, "t1");
        assert_eq!(report.vaults["a"].error.as_deref(), Some("dirMissing"));
        assert_eq!(report.vaults["b"].error, None);
        // Busy: not looked at, so what it had stays.
        record(&mut report, "a", &Outcome::Busy, "t2");
        assert_eq!(report.vaults["a"], VaultResult { at: "t1".into(), error: Some("dirMissing".into()) });
        // A success clears the failure.
        record(&mut report, "a", &Outcome::NotDue, "t3");
        assert_eq!(report.vaults["a"].error, None);
        // A broken file reads as none; the written shape reads back.
        let json = serde_json::to_string(&report).unwrap();
        assert_eq!(serde_json::from_str::<Report>(&json).unwrap(), report);
        assert_eq!(serde_json::from_str::<Report>(r#"{"vaults":{}}"#).unwrap(), Report::default());
    }

    #[test]
    fn the_task_starts_this_program_in_the_background_as_the_user() {
        let xml = windows_task_xml(r"C:\Program Files\Emerald & Co\emerald.exe", r"PC\Anna");
        assert!(xml.contains(r"<Command>C:\Program Files\Emerald &amp; Co\emerald.exe</Command>"));
        assert!(xml.contains(&format!("<Arguments>{ARG}</Arguments>")));
        assert!(xml.contains(r"<UserId>PC\Anna</UserId>"));
        assert!(xml.contains("<LogonType>InteractiveToken</LogonType>"), "only while logged on, no stored password");
        assert!(xml.contains("<RunLevel>LeastPrivilege</RunLevel>"), "no admin rights");
        assert!(xml.contains("<Interval>PT1H</Interval>"));
        assert!(xml.contains("<LogonTrigger>"));
        assert!(xml.contains("<MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>"));
        // The same limit as the run sets itself (`RUN_LIMIT`).
        assert_eq!(RUN_LIMIT.as_secs(), 2 * 60 * 60);
        assert!(xml.contains("<ExecutionTimeLimit>PT2H</ExecutionTimeLimit>"));

        let plist = launchd_plist("com.emerald.app.auto-backup", "/Applications/Emerald <App>.app/Contents/MacOS/emerald");
        assert!(plist.contains("<string>/Applications/Emerald &lt;App&gt;.app/Contents/MacOS/emerald</string>"));
        assert!(plist.contains(&format!("<string>{ARG}</string>")));
        assert!(plist.contains("<integer>3600</integer>"));
        assert!(plist.contains("<key>RunAtLoad</key>"));
    }

    #[test]
    fn a_mac_app_started_from_a_passing_place_gets_no_agent() {
        assert!(is_passing_path("/private/var/folders/x/T/AppTranslocation/ABC/d/Emerald App.app/Contents/MacOS/emerald"));
        assert!(is_passing_path("/Volumes/Emerald App/Emerald App.app/Contents/MacOS/emerald"));
        assert!(!is_passing_path("/Applications/Emerald App.app/Contents/MacOS/emerald"));
        assert!(!is_passing_path("/Users/u/Applications/Emerald App.app/Contents/MacOS/emerald"));
    }

    #[test]
    fn each_installation_has_a_task_of_its_own() {
        assert_ne!(task_name("com.emerald.app"), task_name("com.emerald.app.dev"));
    }
}
