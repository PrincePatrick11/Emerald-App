# Encryption and the SQL Layer

Encryption is chosen when a vault is created, and on by default. A plain vault can be encrypted later; an encrypted vault is never decrypted. This file describes how: the key hierarchy, what is sealed and how, the SQL layer that opens the database, the unlock gate in the frontend, re-encryption, and encrypted `.emerald` files and backups.

A **plain vault** has no `vault.key` and no key: its `emerald.db` is an ordinary SQLite file, its images and icons lie unsealed under the SHA-256 of their bytes, `drafts.json` is plain, and its raw backups are as plain as it is. Everything below about keys and sealing applies to encrypted vaults; where a plain vault differs, it says so. What the encryption protects against, and what it does not, is in [`security.md`](../security.md#vault-encryption); the user's view is in [`features.md`](../features.md#vault-encryption).

## Keys

A vault has one random 256-bit **vault key**. It is never derived from the password and never leaves Rust: `VaultKeys` (`keys.rs`) holds `vault id → key` for every unlocked vault, commands take a vault id and look the key up, and nothing returns it to the webview. Keys are `Zeroizing`, so they are wiped when dropped.

`vault.key` in the vault folder holds the vault key twice, each copy sealed (see [Sealed files](#sealed-files)) under a different wrapping key:

- **The password wrap.** The wrapping key is derived from the password with Argon2id (64 MiB, three passes, one lane; the parameters are stored in the file, so raising them later leaves existing vaults readable). A file that asks for more than 256 MiB, eight passes or four lanes is refused as damaged — a copied file must not be able to make unlocking take minutes.
- **The recovery wrap.** The wrapping key is 32 random bytes shown to the user once, as 52 base32 characters in groups of four. Parsing forgives case, dashes, spaces and the digits that look like letters (0/O, 1/I, 8/B).

A `check` value — an HMAC of a fixed label under the vault key — lets a key be verified before anything is opened with it: a key from the OS keychain, one held in memory after the vault was relocated, an unwrapped candidate. A password has no minimum length — its strength is the user's choice; only an empty one is refused (`keys::check_password`, `PASSWORD_EMPTY`), when a vault is created or encrypted, when the password changes, and for an own `.emerald` password.

The vault key is not used by any cipher directly. `crypto::subkey` derives one key per purpose — `Database` (SQLCipher's raw key), `Files` (sealed files) and `ImageNames` (the keyed hash that names images) — so no key ever serves two algorithms.

`vault.key` is written atomically (temp file, `fsync`, rename, and on Unix an `fsync` of the folder): an empty file under the real name after a power loss would mean a lost vault. A link is never read as `vault.key`, and a vault whose `vault.key` is a link still counts as encrypted.

### The OS keychain

"Remember on this device" stores the vault key in the OS keychain (`keyring` crate: Credential Manager, macOS Keychain, Secret Service) under the service `Emerald (<app identifier>)` and the account `vault:<id>`. The identifier is part of the service because the release build, the dev build and every MCP slot are separate apps whose vault ids (`default`) repeat — a shared name would let one overwrite, or wrongly delete, another's entry.

A key held in memory belongs to the folder it was unlocked in: `register_vaults` forgets it when its id now points at another folder or is gone, so images and drafts are never sealed under a key the new folder's `vault.key` does not know.

A remembered key is checked against `check` before it is used, and a keychain that does not answer is not an error: the password dialog follows. `vault_key_status` never touches the keychain; `vault_unlock_remembered` does, once, when it matters: the frontend shares a read in progress (`vaultKeyStore.ts`), because StrictMode runs the boot effect twice and concurrent reads would add prompts on macOS, where a build an entry does not trust yet may ask for a read ([security.md](../security.md)). One read can still show two prompts there. While it is pending the loading screen's fallback timer gets a 2 minute limit. The `rememberKey` argument of the unlock and create commands is tri-state — `undefined` leaves the keychain alone, so a keychain that failed to answer once cannot cost a valid entry. Every command that changes a key answers whether the key is remembered afterwards, so the dialog can say when the keychain refused. Deleting a vault's files forgets its key too, and so does locking: `vault_lock` with `forget` removes the keychain entry after the key has left memory (see [The unlock gate](#the-unlock-gate)).

## Sealed files

One format seals everything outside the database: images, `drafts.json` and the wrapped vault keys. A `.emerald` file has a streamed format of its own (see [Encrypted files](#encrypted-files)).

```text
"EMRC" | version (1 byte) | nonce (24 bytes) | XChaCha20-Poly1305 ciphertext + tag
```

The nonce is random per seal. The header, a **context** (vault key, image, icon, drafts, backup) and — for an image or an icon — its file name are bound as associated data. A blob sealed as one thing cannot be passed off as another, and an image cannot be swapped in under a different name: it fails to open. `crypto::is_sealed` tells a sealed file from a plain one by its magic bytes.

- **Images** are sealed and named by a keyed hash (HMAC under the `ImageNames` subkey) instead of the SHA-256 of their bytes: the plain hash would let anyone holding a copy of a known picture confirm it is in the vault. The name stays 64 hex digits plus the extension, so nothing that reads names changes, and identical images still share one file. `images.rs` has two functions that touch image bytes, `store` and `load`. `load` returns an unsealed file as it is, and opens a sealed one only with the vault's key.
- **Icons** (`icons/`) are sealed and named the same way, under the context `Icon`: an icon does not open as an image, nor an image as an icon, so a file moved between the two folders fails to open.
- **`drafts.json`** is sealed under the `Files` subkey; a plain one written before the vault was encrypted is still read.
- **`settings.json` stays plaintext.** It holds appearance, editor, image and tab choices, the rail's arrangement with the names of its groups, limits and the auto-lock time, no entry content, and the boot path reads it before any vault is unlocked.

## The SQL layer

`db.rs` is an own SQL layer rather than `tauri-plugin-sql`, which would open any path the webview named and offers no hook to key a connection. A database is named by **vault id plus a `DbFile`** — `main` (`emerald.db`) or `importStaging` (`emerald.db.import`) — and Rust resolves the path through the vault registry; the webview never names a path. `src/lib/sqlite.ts` keeps the plugin's interface (`load`, `execute`, `select`, `close`) and adds `batch`, so call sites are plain `execute`/`select` calls: `execute` returns `rowsAffected` and `lastInsertId`, `select` returns rows as objects in column order, and values bind and decode the way the plugin did. Like the plugin, each pool hands every statement to whichever connection is free, so a transaction holds only inside a single `execute` string (see [Foreign Keys](../database.md#foreign-keys)) — or in `batch` (`db_batch`), which runs its statements with bound values in one transaction on one connection. Loops that write many rows use it (backup import's `insertRows` in chunks of 500, tag rewrites, the trash expiry on open): in the default rollback journal every lone statement is a commit of its own, with a file sync.

- **`db_load(vaultId, file)`** returns the handle (`{vaultId}/{file}`) the other three commands take. For a vault without `vault.key` it opens the database as plain SQLite, but never creates `emerald.db`: only `vault_create_plain` makes one, for a new vault with neither key nor database — so a vault whose `vault.key` went missing never gets a fresh plain database under it; and a key-less vault whose `emerald.db` is not plain SQLite is refused with `VAULT_KEY_MISSING` (`keys::plain_database_or_none`), which the vault picker explains (`vault.keyMissing`) — the automatic backup refuses it too, rather than pack a backup nobody could restore. While a re-encryption of any vault runs, a plain vault's database is refused (`VAULT_REENCRYPTING`): it may be about to be replaced. `keys::key_for`, which images and drafts ask before they write, answers the same for a plain vault then, and `VAULT_LOCKED` while its encryption waits to finish its swap (`reencrypt::interrupted`) — anything written in the clear meanwhile would be thrown away by that swap.
- **Vaults known as encrypted.** A key-less vault this installation has known as encrypted (`vault_marks.rs`: `encrypted-vaults.json` in the app data directory, vault ids, written by Rust only, never shortened) is refused with `VAULT_TAMPERED` when its database is plain or missing — by `vault_key_status`, `key_for` (and so `db_load`, images and drafts), `vault_create_plain`, `vault_encrypt` and the automatic backup (`autoBackup.errorTampered`); the picker shows `vault.tampered`. While the list cannot be read, every key-less vault is refused with `VAULT_MARKS_UNREADABLE` instead (`vault.marksUnreadable`, `autoBackup.errorMarksUnreadable`). A vault is marked by `vault_create_key`, by `vault_encrypt` after its swap, and by `vault_marks::mark_if_encrypted` whenever `vault_key_status` or the automatic backup finds its `vault.key`. Why and where it stops: [security.md](../security.md#vault-encryption).
- **The key** of an encrypted vault is applied as SQLCipher's raw key (`PRAGMA key = "x'…'"`, from the `Database` subkey) on every connection of the pool before anything else, so SQLCipher skips its own key derivation.
- **An authorizer** (`sqlite3_set_authorizer`) runs on every connection, because the webview executes arbitrary SQL here. It refuses the key pragmas (`key`, `rekey` and their `hex`/`text` variants, `kdf_iter`, `hmac_*`), every `cipher_*` pragma but `cipher_version`, and `sqlcipher_export` — those would let SQL re-key the vault out from under `vault.key`, or write a plaintext copy anywhere. `ATTACH` is allowed only for the vault's own `emerald.db.import` (and the empty name `VACUUM` uses); `VACUUM INTO` attaches its target internally, so the import's working copy passes, and a `VACUUM INTO` anywhere else is refused. An attached file without a `KEY` inherits the main key, so the copy stays encrypted.
- **Locking** closes every pool of the vault (`close_vault`).
- **Dev builds only**: `reencrypt::dev_seed` encrypts, and afterwards unlocks, the MCP instance's test vault with a test password named by `EMERALD_DEV_SEED_VAULT` and `EMERALD_DEV_SEED_PASSWORD` (set by the launcher in `tools/mcp`, see [`mcp.md`](../mcp.md)). It is compiled out of release builds, and any other folder goes through the normal dialog.

`libsqlite3-sys` is a direct dependency only for its `bundled-sqlcipher-vendored-openssl` feature: feature unification swaps the bundled SQLite under sqlx for SQLCipher with OpenSSL built from source (native build requirements: [`build.md`](../build.md#native-build-requirements)).

## The unlock gate

`ensureVaultReady` (`store/vaultKeyStore.ts`) is the one gate in front of every database. Every path that opens a vault — start, switching, creating, opening an existing folder, importing a backup as a new vault — runs through `openActiveVault` in `vaultStore.ts` or the start in `AppShell`, and so through the gate. Rust enforces the same on its side: `db_load` opens nothing without a key.

It asks `vault_key_status` (`hasDatabase`, `encrypted`, `unlocked`) and then:

- **encrypted and unlocked** — nothing to ask;
- **encrypted, locked** — tries the remembered key (`vault_unlock_remembered`), then asks for the password;
- **plain, with a database** — nothing to ask: a plain vault opens without a question;
- **known as encrypted, but without `vault.key`** — refused before any of the others (`VAULT_TAMPERED`, or `VAULT_KEY_MISSING` with an encrypted database), see [The SQL layer](#the-sql-layer);
- **no database** — a new vault (`create`): the dialog's switch **Encrypt vault** is on by default and asks for a password, which creates the key (`vault_create_key`); switched off, it hides the password fields, says that the data will lie readable on the disk, and makes a plain vault (`vault_create_plain`).

Once the vault is unlocked, the gate opens its database and checks the schema (`openVaultDb`), before anything reads or writes the vault's settings or drafts. A vault from before the fresh start (`VAULT_OUTDATED`) or from a newer app (`VAULT_TOO_NEW`) is locked again and the error goes up; the vault picker and the boot notice show `vault.outdated` / `vault.tooNew` (`vaultOpenErrorKey` in `db.ts`).

`VaultKeyDialog` renders the question and has a third form, `recover` ("forgot password": recovery key plus a new password, which re-encrypts like a password change and returns a new recovery key). It sits above everything, the vault picker included, and it calls `hideSplash` on mount so the loading screen does not cover it. Once the question is answered the loading screen returns (`resumeSplash`) until the vault has loaded; after Cancel it does not. Cancelling rejects with `VAULT_KEY_CANCELLED`; `switchVault` goes back to the previous vault, and when a vault's successor cannot be unlocked the app falls back to the vault picker (`closeToSetup`). The question is a promise held in module state, so the boot effect that React StrictMode starts twice waits on one dialog instead of cancelling the first.

Every question that creates a key ends on the new **recovery key** (`RecoveryKeyBox`, shown with Copy until the user confirms it is stored), and the recovery key comes back from a command exactly when it is created — after a commit it is always returned, even if reloading fails afterwards.

Leaving a vault locks it (`vault_lock`): its key does not stay in memory while another is open; its keychain entry stays.

**Removing ends remembering too.** Taking a vault off the list without its files (`removeVault`) locks it with `forget`, so its keychain entry goes with it; deleting its files does the same in Rust (`keys::discard`). A keychain that refuses the delete does not stop the removal — it is only logged: the app never uses the orphaned entry again, because the folder, added again, gets a new vault id — but the entry still holds the key to the folder left on disk, so it can be removed by hand in the OS keychain. A Windows-only Rust test (`forgetting_a_removed_vault_leaves_no_keychain_entry` in `keys.rs`) checks the entry is gone; on macOS this is untested.

**Locking ends remembering.** Locking a vault on purpose — `lockActive`, behind **Lock now**, the lock on the vault tile and locking automatically — passes `forget`, which ends "remember on this device": the keychain entry goes, and the password is needed again, after a restart too. A keychain that does not answer fails only that part; the lock and the password question go ahead, and the vault is noted (`FORGET_PENDING` in `keys.rs`): every way back in — `vault_unlock_remembered`, the password unlock and the recovery with the switch left alone or off — tries the delete again first (`forget_if_pending`) and does not use or re-remember the old entry; turning remembering on clears the note. `vault_set_remembered` and the lock's delete share a mutex, and the switch reads the key under it, so a keychain write still running when the vault is locked cannot land after the delete; the **Lock** button waits while the switch is busy. The note lives in memory only: an app quit before the vault is opened again leaves the entry for the next start. The Security page shows the switch off while the password is asked and reads it afresh once the vault is unlocked again.

`vaultStore.locked` is true while a lock-and-ask is in progress; `AppShell` then renders only the frame, so no content stands behind the password question.

**Locking automatically.** `security.autoLockMinutes` (`null` = off, or 5/15/30/60) is a vault setting, drawn by the Security page in its first card (`drawnBy: 'section'`). `useAutoLock`, mounted once in `AppShell`, arms only while an encrypted vault (`vaultKeyStore.encrypted`) is open and the loaded settings are that vault's; `watchIdle` (`lib/autoLock.ts`) restarts the clock on every mouse, key, wheel or touch event and checks every 10 seconds, so a sleeping machine locks at its first check after waking. When the time is up it calls `lockActive({ askAboutEdits: false })`: instead of the leave question, `saveOpenEdits` (`lib/openEdits.ts`) saves every open edit — a leave question already open is answered "Keep editing", so the flow that asked drops its plan, and its page is saved with every other one with unsaved changes; a dialog's question likewise, but what an open dialog holds is not saved — before the vault locks and the password dialog opens. Long work nobody types during runs inside `withoutAutoLock`: the re-encryption (`reencryptActive`), the imports and the exports; a lock due meanwhile, or one that failed, starts the clock afresh (`useAutoLock`). The dev build's test vault unlocks itself straight away again (`reencrypt::dev_seed`).

`Modal` keeps a stack of open modals and gives Escape to the topmost only, since the unlock dialog can open over another dialog and one key press must not close both; a non-dismissible modal on top swallows Escape for those below.

## Re-encrypting a vault

`reencrypt.rs` puts a vault under a new key. Encrypting a plain vault needs it (`vault_encrypt`, from Settings → Security), and so do changing the password and setting a new one from the recovery key — both replace the vault key as well, so that an old copy of `vault.key` (cloud version history) plus the old password opens nothing written since. Rewrapping alone would not give that. There is no command that decrypts a vault.

A re-encryption first waits for a backup of the vault that is running — in the app (`RUNNING`) or in a background run in another process (the vault's backup lock, `background_backup::wait_for_vault`); after 30 minutes it gives up with `AUTO_BACKUP_BUSY`, which the dialog shows as a background backup still running.

Nothing in the vault is touched until a complete, checked copy under the new key sits next to it:

1. **Prepare.** `vault.key.pending`; the database exported into `emerald.db.reencrypting` with `sqlcipher_export`; every image sealed under its new keyed name into `images.reencrypting/`, every icon likewise into `icons.reencrypting/` (under the icons' own sealing context); every image and icon name inside the copy rewritten; `drafts.json.reencrypting`; `settings.json.reencrypting` where the settings name an icon (a rail group's picture). Image names are rewritten in every text column of every table — a name is 64 hex digits plus an image extension, unique enough that no schema knowledge is needed. The copy is then verified: `integrity_check` and the same row count in every table as the original.
2. **Commit.** The marker `vault.reencrypting` is written, naming the new key by its `check` value and the images and icons to keep (`keep`, `keep_icons`; a marker without `keep_icons` leaves `icons/` alone). Then database, `vault.key`, drafts, settings, images and icons are swapped in.
3. **Clean up.** The old database, the import staging copy, a raw backup's snapshot or unpacked database, any `emerald.db.pre-vNN.bak` an earlier version's migrations left (a vault from before the fresh start can still be recovered before it is refused) and every image or icon not named in the marker are deleted, then the marker.

Encrypting runs the same steps from a plain folder (`encrypt_dir`): images and icons are read as they lie and get their keyed names, `drafts.json` is sealed. Backups the plain vault made before stay plain — the Security page says so. Debug builds' `dev_seed` uses the same run for the MCP instance's test vault.

A run first checks free space (`fs4::statvfs`; on macOS the larger of that and the volume's capacity for important usage, which counts purgeable space): database, drafts and images once more, plus 5 % and 64 MB. Cloud-only placeholders (OneDrive Files On-Demand) count twice, since reading them downloads them first, and a volume that reports size 0 (some FUSE network mounts) counts as unknown. Too little fails with `NOT_ENOUGH_SPACE:<needed>:<free>` before anything is written, and the dialog names both sizes. Where free space cannot be read, the run goes ahead.

A run reports progress as the event `vault-reencrypt-progress` (`vaultId`, `phase` `database`/`images`/`checking`, `done`, `total`), at most ten a second. `ReencryptProgressLine` (`vaultKeyParts.tsx`) shows it in `VaultKeyDialog` while recovering, and on the Security page while the vault is encrypted or the password changes. On a large vault a run takes minutes, and without it the app would look hung.

`recover_interrupted` makes a crash anywhere safe: without the marker the original is untouched and the half-made copy is thrown away; with it, the swap is finished, every step of it being repeatable. It runs from `vault_key_status` — the first call on every open — and is skipped while a re-encryption runs (`REENCRYPTING`); a raw backup holding the same lock does not count, so a vault never opens half swapped.

Before the commit the frontend closes the vault's connections (`withDbClosed`) and settles open edits and drafts (`resolveOpenEdits`, `detachDrafts`); afterwards it reloads everything, because image names changed. A change that fails before the commit leaves the vault as it was.

## Encrypted files

A `.emerald` file — entries and templates, or a vault's content as `.vault.emerald` — carries its protection in its header (layout in [The `.emerald` file](editing.md#the-emerald-file)), written and read by `emerald_file.rs`:

- **`none`.** The archive follows the header in the clear. The export menu writes it when asked to, and a template's **Export as Emerald…** always.
- **`password`.** An own password, any but an empty one. The key is derived with Argon2id (`DEFAULT_KDF`); parameters, a 16-byte salt and the nonce prefix stand in the header, and parameters out of the bounds `vault.key`'s are read within are refused as damaged. A missing password is `EMERALD_LOCKED`, a wrong one `WRONG_PASSWORD`.
- **`vaultKey`.** The header carries the vault's `vault.key` as it was at export, so the file opens with the password (or recovery key) the vault had **then** — after a later password change, which replaces the vault key, and on another machine. The file's key is `HMAC(Files subkey of the vault key, "emerald/emerald-file/" + salt)`, one per file. Opening tries the keys of the vaults unlocked right now first and opens without asking when one fits; otherwise it answers `EMERALD_VAULT_LOCKED`, and the frontend (`openArchiveAsking` in `lib/emerald/file.ts`) asks through `BackupUnlockDialog` for that vault's password or recovery key, repeating after `WRONG_PASSWORD` / `WRONG_RECOVERY_KEY` until the file opens or the user cancels. The export menu's default for `.emerald` and `.vault.emerald` — in an encrypted vault; a plain vault has no vault key, so its menu offers only an own password or none, and none is its default.

A protected body is sealed in 64 KiB chunks (`emerald_seal.rs`):

```text
chunk i = XChaCha20-Poly1305(file key, nonce prefix (16) | i (u64 LE), plain chunk,
                             associated data: whole header | last-chunk flag)
```

The header — kind, protection, salt, nonce prefix — is bound into every chunk, the counter keeps the chunks in their order, and the flag on the last one makes a file cut off at a chunk boundary fail instead of reading as a shorter archive. Writing never holds the whole file in memory; reading decrypts only the chunk the ZIP reader asks for (a seekable reader), so the clear archive never touches the disk. With a password, a first chunk that does not open is `WRONG_PASSWORD`; with a vault key, whose `check` has already confirmed the key, it is damage (`EMERALD_UNREADABLE`).

`read_emerald_file` keeps the derived key in Rust state with the file's path under a ticket (`EmeraldTickets`, at most four, the oldest given up), so `store_emerald_files` can read the pictures later without asking again; `close_emerald_file` forgets it.

### Raw backups

The automatic backup writes a `.vault.emerald` of the kind `raw` (`raw_backup.rs`, read by `emerald_file.rs`): the vault's files as they lie on the disk, packed as stored ZIP members behind the header — `emerald.db` (SQLCipher), its `emerald.db-journal` where one was left, `vault.key`, `settings.json`, `images/*` and `icons/*`. Everything but the settings is encrypted already, so the archive is not sealed again and no password is asked when one is written; the header's protection is `none` and it carries the vault's `vault.key` under `keyFile`. A plain vault's raw backup is plain like the vault: no `keyFile`, no `vault.key` member, unsealed pictures; an open plain vault is snapshotted the same way, without a key. Only a raw backup carries a key file and only a raw backup may hold the vault's own files; a header that names a key file the archive lacks, or the other way round, or a sealed picture in a plain backup, is damage.

- **Opening** unwraps that key file like a `vaultKey` file: with the key of a vault unlocked right now (no question), or that vault's password or recovery key through `BackupUnlockDialog`. The vault key stays in Rust state under the ticket.
- **The database** is unpacked beside the active vault as `emerald.db.raw` (`open_raw_backup_db`; with no vault open — the vault picker's **From backup** — into `{appDataDir}/raw-import/`) and opened under the backup's own database key — never through `db_load`, which knows only the vault's own key. The frontend brings it to this version's schema (`prepareRawDatabase`: one without `schema_version` or from a newer app is refused before anything is written), reads it whole (`collectVaultContent`), and `discard_raw_backup_db` closes and removes it. From there on it is the content of any `.vault.emerald`: Add vault, Merge or Replace.
- **The pictures** are opened under the backup's `Files` subkey as `store_emerald_files` reads them, and stored under this vault's key and names; one that does not open is damage.
- **A plain vault's raw backup** asks nothing: there is no key file to unwrap, its database is opened as plain SQLite, its pictures are taken as they are. Restored into an encrypted vault, they are sealed under that vault's key like any import.

## Leftovers outside the vault

The PDF export writes the entry as an HTML file in the OS temp folder (see [PDF Export](shell.md#pdf-export)). `TempHtml` owns that file: created readable by its user only (mode `0600` on Unix), never logged by path, and deleted when it is dropped, however the export ends. `sweep_leftovers` runs at startup and removes `emerald-export-*.html` older than an hour — a second Emerald, such as the dev build beside the release, may be exporting right now.
