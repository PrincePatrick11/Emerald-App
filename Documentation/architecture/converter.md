# Converter for 0.1.x data

Emerald 0.2.0 starts its database afresh and refuses everything older (see [`database.md`](../database.md#opening-a-vault)). The converter is the one way back in for data of the released 0.1.x versions — every GitHub release from v0.1.0 to v0.1.3.6: their vaults, their `.emeralddb` backups and their `.emerald` files. Data of the unreleased 0.2.0 test builds is not converted: a backup of another format than `'1'` (also a sealed one) and an `.emerald` file of version 2 are refused with the notice that the file comes from a test build (`emeraldImport.oldVersion`), nothing is changed.

It is walled off so that it can be removed in one go: the frontend in `src/legacyConverter/`, the Rust side in `src-tauri/src/legacy_convert.rs`. Nothing else in the app imports from them except the entry points listed under [Where the app reaches it](#where-the-app-reaches-it); what else the app holds for it is listed under [Removing it](#removing-it).

## One way, three sources

The old data is only ever read. Every source ends in an ordinary current file, which the ordinary import then reads with all its checks:

1. **Into an old scratch database.** A vault is copied (`legacy_open_vault`), a backup or file goes into an empty one (`legacy_open_empty`). `oldSchema.ts` then runs 0.1.3.6's own migration chain v1–v31 on it, verbatim — the chain that lifted the schema-less databases of 0.1.0–0.1.2 and the v29 ones of 0.1.3–0.1.3.3 in its day. A backup's rows (`intake/backup.ts`) and an `.emerald` file's item (`intake/emeraldFile.ts`) are written into the lifted scratch as that release's own import would have.
2. **Translated** (`translate/`) from the v31 tables into today's model (`types.ts`): journal, wiki, operations, creations and altars become entries; HTML content becomes blocks; journal fields, operation status, sigil columns, custom properties and altars become today's blocks; routines become templates; tags, categories, tasks and their links, pictures and icons follow. The names the converter introduces itself come from a frozen table in `translate/strings.ts`, in the app's language.
3. **Written out.** For a vault or a backup, the model goes into a fresh scratch database made exactly like a new vault (`output/vaultFile.ts`, through the same `createFreshVault` as `runMigrations`), and `collectVaultContent` turns that into a `.vault.emerald`; for an `.emerald` file, `output/itemsFile.ts` builds an items manifest. `legacy_write_archive` writes the file unprotected into `{appData}/legacy-convert/`, under a name of its own for each conversion (`converted-{uuid}.…`), the pictures streamed from the old `images/` folder or taken from the backup's data URLs.

A vault is then imported as a new vault (`importDatabase(…, 'add-vault')`) right away; a backup or file is shown in the import window as if the user had chosen a current one. The scratch databases are deleted as soon as the file is written, the converted file once the import is done with it or the import window lets go of it (`legacy_cleanup`, which removes only the file it is given). Conversions run one at a time (they share the scratch databases), and letting go of a converted file waits its turn behind them (`releaseConverted`), since `legacy_cleanup` also closes the scratch databases. What a crash leaves in the folder is removed at the next start.

## Where the app reaches it

- **The vault list** shows each record of `vaults.json` that still names a flat 0.1.x database (`dbName`) as a tile with *Convert* (`ui/LegacyVaultTiles.tsx`, found through `unreadVaultRecords()` in `vaultManager.ts`); the dialog asks for the new vault's name and folder (`ui/ConvertVaultModal.tsx`).
- **The import window** takes `.emeralddb` and, for an `.emerald` that Rust refuses as `EMERALD_OLD_FORMAT`, asks the converter (`openImportFile` in `lib/importFile.ts`); a converted source carries the path of its converted file as `converted`, and the window says so. A file that is not of 0.1.x either — not text, not JSON, or not version `'1'` — keeps the old-format notice.

## Mapping decisions

The rule: converted data looks as it did in 0.1.x, only on today's model — the converter adds nothing and reinterprets nothing.

- **Categories.** Every old category becomes a category of its own, with the name 0.1.3.6 showed and its emoji — "Other", "General", Ritual and Deity included. Only categories of the same name (`categoryKey`) become one: across the old tables, with the old modules that are categories today (Journal, Sigils, Altars), and with a seeded row of the new vault. An old category whose ID a seeded row of another name holds (the old built-in `ritual`) takes a new ID. A merged category keeps the old emoji. Empty categories come along too, as with any file whose Categories are ticked, and for a converted file also those in its trash. The converted vault manifest carries `converted: true`: replacing or into a new vault the import then takes the file's emoji for a category it shares; merged into a vault of the user's, the seeded rows of the converter's new vault (built-ins, starters) come along only where a converted entry or task is in them, and local emoji stay (`importCategories`, `withoutUnusedSeededRows`, `resolveImportedCategories`).
- **Journal.** An entry gets the moon block only when it had a moon phase — the ordinary block, on the entry's creation date and today's calculation. The old stored phase is not kept: 0.1.x computed it differently (unequal sections of the month), so about a third of the entries show another phase than before; that is decided so.
- **Creations.** A creation becomes a sigil entry in "Sigils".
- **The old sidebar as fields.** What 0.1.x showed in the sidebar becomes one fields block in the text, with the old sidebar's names, not again in the properties (decided, F210): a journal entry's mood, paradigm, banishing, meditation, duration and linked operations and articles (one link field each), an operation's or a creation's notes, and custom properties. An operation's status is a copy of the custom block "Status" beside it, likewise in the text only; the definition itself stays as any "Status" block, so one added later shows in the properties. Both come first in the entry (decided), before the moon or sigil block and the text. Views offer all of them to filter and sort by, as for a field added by hand: the Status fields by their definition, the others by name and kind under "Fields" (see [Values to filter and sort by](blocks.md#values-to-filter-and-sort-by)) — "Mood" in one converted entry is the same value as in another, and as a field of that name and kind made later. One old name can come out as two kinds, and then stands twice: paradigm, banishing and meditation are a link where the article exists and a choice where only the mark was set, a duration that was no number is a short text. The linked operations and articles are several link fields of one name; a "links to" condition matches any of them, a sort reads the first (`entryBlockValue`, see `blocks.md`). Their switches are those of a single field added by hand: info line and properties off, filter and sort as the kind says. A yes/no with words of its own ("Active"/"Inactive") becomes a choice of those words; a checkbox stays a yes/no.
- **Cover images** are left out: today's entries have none. The picture comes along only where the content names it too.
- **Sigils.** An operation of the old "Sigils" category gets a charging technique only when the article was a live one of "Sigil Charging", as the old dropdown offered.
- **Numbers.** Entries are numbered afresh by creation date. A converted backup keeps its own export date.
- **The tile.** A converted 0.1.x vault keeps its tile, marked as converted (remembered by the app, not in the old record); converting again stays possible.
- **New vault.** A converted vault is an ordinary new vault — its starter categories, templates and views — with the converted data merged onto it; the mood stays a field.
- **Subtasks.** Today's tasks have none: each old subtask becomes a task of its own with a hand-set link (`task_links`, target `task`) to the task it hung under, so it stands there under "Linked from". A parent in the trash keeps the link.
- **Due dates.** Today's tasks have none: an old one becomes the first line of the description, "Due: May 12, 2026", in the app's language (`dueLine`); the description follows unchanged.
- **Altars.** An altar is an entry with the altar block and a text below it: the altar's intention, then (on the first altar) the daily intentions and the library's emoji items that stand on no altar, as a list.

## What is lost

Altar grid and snap settings, the priority of tasks, the old per-table entry numbers (entries are numbered afresh by creation date), the stored moon phase (the moon block computes it), a checkbox property's own labels, and pictures whose files are gone (their reference stays and shows as missing).

## Removing it

Besides the two folders, the converter is reached or served from these places, which go with it:

- `VaultPicker.tsx` (the tiles), `ImportModal.tsx` (the note line), `lib/importFile.ts` (`openConverted`, `ImportSource.converted`), the `.emeralddb` ending in `lib/importPaths.ts` and `chosen_file.rs` (both together), `unreadVaultRecords` in `vaultManager.ts`, the `.picker-tile-static` rule in `index.css`, and in `dbBackup.ts` the `converted` mark (`VaultContent.converted`, its rules in `importCategories`, `withoutUnusedSeededRows` and the `fileEmoji` option of `resolveImportedCategories`) with `EmeraldVaultManifest.converted`;
- in Rust: `mod legacy_convert`, its eight commands and its start-up sweep in `lib.rs`, `db::load_plain`/`close_plain`, `emerald_file::write_plain_file`, `vault::VAULTS_FILE` being `pub(crate)`;
- the `check:legacy` script (also in `npm run check`), the `legacyConverter` locale keys, and the links to this page in `database.md`, `storage.md`, `blocks.md`, `security.md`, `architecture.md` and `features.md`.

`EmeraldNotice.code` and `lib/freshVault.ts` are general and stay.

## Checking it

`npm run check:legacy` converts the test data of every release in `src/legacyConverter/fixtures/` — a vault, a backup and the `.emerald` files each release could write, built by that release's own code (`fixtures/build.mjs`) — re-imports the result into a fresh vault (and merges it into one) and checks counts, pictures, numbers, blocks, links and categories, and that the source files are unchanged. It also runs the app's other old test files in `tools/mcp/seed/imports/`: `altar-v1.emerald` (0.1.x's own format) is converted; the backups "v12"/"v13" and `entry-v2-sigils.emerald` carry format versions of unreleased 0.2.0 development builds and must be refused with the converter's notice.
