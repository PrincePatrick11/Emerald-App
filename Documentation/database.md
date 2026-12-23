# Database

Emerald uses one SQLite file per vault, always named `emerald.db`, inside the vault's own directory. Where that directory sits is the user's choice — see [Multi-Vault System](#multi-vault-system) and [Vault Layout](architecture/storage.md#vault-layout).

## Where the schema lives

`src/lib/schema.ts` holds the complete, current schema as `CREATE TABLE` and `CREATE INDEX` strings (`TABLE_DDL`, `INDEX_DDL`). It is the only record of the schema: a fresh vault is created straight from it, and reading it tells you what every vault this version opens looks like.

`npm run check:schema` (`scripts/schema-check.mjs`, needs `esbuild` from `devDependencies`) builds a fresh vault under `node:sqlite` and checks what the app and its import rely on: exactly the tables of `schema.ts`, the foreign keys, `checkIntegrity` and the sweep, deleting a category, the seeds, the block rows and their readers, the indexes the lists use, a backup's round trip in every mode — and that a vault or a backup from an older version is refused without being changed. It also compares constants mirrored across languages (see [Rules for Future Schema Changes](#rules-for-future-schema-changes)).

## Opening a Vault

`src/lib/db.ts` exports `openVaultDb(vaultId)` and `getDb()`. `openVaultDb` loads the database and runs `runMigrations(db)`; the unlock gate (`ensureVaultReady`, see [encryption](architecture/encryption.md#the-unlock-gate)) calls it right after unlocking, before the vault's settings or drafts are read or written. `getDb()` returns the active vault's connection and runs the periodic cleanup once per session (it needs the vault's trash retention, which is loaded after the gate). The database uses `PRAGMA journal_mode = DELETE` (not WAL) for robustness across unclean shutdowns.

`runMigrations` first reads the highest version in `schema_version` — before it writes anything — and then takes one of these routes:

- **Empty file** — a new vault. It runs the DDL from `schema.ts`, seeds the built-in categories, the starter categories, the four starting views and the `core-journal`, `core-dreams`, `core-sigil`, `core-altar`, `core-ritual`, `core-bindrunes`, `core-deities` and `core-crystals` templates (one as the start template of each of the eight categories) — in the language active at first open, since `main.tsx` waits for the stored language before anything touches the database — and stamps one `baseline` row at `BASELINE_VERSION`, last. A new vault whose creation was cut short before the stamp — tables of `schema.ts` only, no entries or tasks — is dropped and created again on the next open.
- **Below `FRESH_START_VERSION`** (111), or tables without a version that are not such an unfinished new vault — a vault from before the fresh start of the schema, built by the old migration chain v1–v66 that this version no longer has, or by one of the fresh schemas before (v100, entries with a type; v101, tags as JSON and icons as data URLs in the rows; v102/v103, tasks without description, due date and tags; v104, the views still in a table `dashboards`; v105 to v107, views with one filter and a fixed "All entries" instead of sections and a start view; v108, entries with a cover image and pictures with a `detached` list; v109/v110, tasks with a priority, a due date and subtasks; none of them released). It is refused with `VAULT_OUTDATED` and left exactly as it was; the vault picker says so (`vault.outdated`). A vault of Emerald 0.1.x is not even opened here: its record in `vaults.json` names a flat database file instead of a folder, the list leaves it out, and the [converter](architecture/converter.md) turns it into a new vault through the ordinary import.
- **Above `BASELINE_VERSION`** — a vault of a newer app: refused with `VAULT_TOO_NEW` (`vault.tooNew`), unchanged too.
- **Between the two** — the steps of `MIGRATIONS` above the stored version run in order, each in one batch with its stamp in `schema_version` (version, name and ISO timestamp), so a step cut short leaves nothing behind and runs again on the next open. 112 drops the `description` of the views; 113 builds [`task_links`](#task_links) anew with `incoming` (existing links stay the task's own) and writes the directory rows of these links again, which go with the dropped table. A step carries its own DDL, so it never changes with `schema.ts`, and `runMigrations` throws at startup if the last step and `BASELINE_VERSION` disagree.

Encryption does not decide this: an unencrypted vault (one created without it, see [Vault Encryption](features.md#vault-encryption)) runs through the same routes as an encrypted one. Its database starts as an empty file made by `vault_create_plain` and is then a new vault like any other.

`runPeriodicCleanup(db)` is **not** a migration — idempotent, time-dependent, and run on the first `getDb()` of a session. It purges trashed rows older than the vault's trash retention (`trash.retentionDays` in `vaultSettings.ts`, default 30 days, or never). If the loaded settings belong to another vault it purges nothing (`null` = never), so one vault's retention can never empty another's trash. An expired tag takes its links with it (`ON DELETE CASCADE`) and is first dropped from the views' filters (`replaceTagsInViews`). Afterwards it sweeps dangling `task_links`.

## Foreign Keys

Foreign keys are **enforced on every connection**: the SQL layer (`db.rs`) runs an sqlx pool, and sqlx sets `foreign_keys = ON` as a default pragma on each connection it opens. No application code turns them on. Each connection also gets `cache_size = -32768` (32 MB): SQLCipher decrypts a page whenever it enters the page cache, and with SQLite's default of 2 MB a scan over `entries` evicts its own pages, so every repeat decrypts everything again (repeat full scans run about six times faster with the larger cache). The pool is capped at 4 connections, since every connection has its own cache; memory is only used for pages actually read. The busy timeout is 60 s instead of sqlx's 5: a raw backup copies the open database in one read transaction (`raw_backup.rs`), and a write waits for it rather than failing.

Two consequences shape how this schema is changed:

- A constraint takes effect the moment it is declared. There is no grace period.
- `PRAGMA foreign_keys = OFF` and `BEGIN` are **not usable across separate `execute()` calls** — each call reaches one pooled connection, and which one serves the next call is not controllable. That rules out the SQLite documentation's table-rebuild recipe spread over several calls. A *single* call is different: sqlx runs the `;`-separated statements of one string in order on the one connection it picked, so one multi-statement `execute()` can hold a real `BEGIN … COMMIT`. `importStaging.ts`'s `swapIn` does this — see [DB Backup / Restore](#db-backup--restore-vaultemerald). The other way is `Database.batch` (`db_batch` in `db.rs`): a list of statements with bound values, run as one transaction on one connection, all or none. Write loops use it; it cannot wrap a whole import, whose statements are built from reads in between.

Twenty-one relations are declared, each with a deliberately chosen delete behaviour:

| Relation | ON DELETE | Reason |
|---|---|---|
| `task_links.task_id` → `tasks.id` | CASCADE | a link without its task is meaningless |
| `blocks.entry_id` → `entries.id` | CASCADE | a block is part of its entry |
| `blocks.template_id` → `templates.id` | CASCADE | likewise for a template |
| `block_refs.block_row` → `blocks.row_id` | CASCADE | a reference is part of its block |
| `links.block_row` → `blocks.row_id`, `links.task_id` → `tasks.id`, `links.task_link_id` → `task_links.id` | CASCADE | a row of the link directory goes with what it was read from |
| `lexicon_entries.language_id` → `languages.id` | CASCADE | a word without its language is nothing |
| `entry_tags.entry_id` → `entries.id`, `template_tags.template_id` → `templates.id`, `task_tags.task_id` → `tasks.id`, `image_tags.image_id` → `images.id` | CASCADE | a tag link is part of its owner |
| `entry_tags.tag_id`, `template_tags.tag_id`, `task_tags.tag_id`, `image_tags.tag_id` → `tags.id` | CASCADE | a tag deleted for good leaves every owner |
| `template_tasks.template_id` → `templates.id` | CASCADE | a task a template brings is part of it |
| `categories.template_id` → `templates.id` | SET NULL | a category whose start template goes falls back to the default |
| `entries.category_id` → `categories.id` | RESTRICT | content must never vanish with its category |
| `tasks.category_id` → `categories.id` | RESTRICT | likewise |

Both `category_id` columns point at the one `categories` table and are nullable — `NULL` means no category, which is what a new entry starts with.

### What foreign keys cannot cover

`task_links.target_id` is **polymorphic** — `target_type` (`'entry' | 'task'`) decides what kind of row the target is, and SQL has no polymorphic foreign key. So is `links.target_id`, but the link directory needs no guard: it is rebuilt from the content, and a link to a gone target is what the content still holds (a chip showing its stored title). The same applies to the JSON references in the filters of `views.sections` (category and tag ids, in an entries section's rule and as `tag:`/`cat:` chips of a collection section). Tags themselves are links with foreign keys ([entry_tags, template_tags, task_tags, image_tags](#entry_tags-template_tags-task_tags-image_tags)).

These are exactly the places where orphans accumulate. Three things stand in for the missing constraints:

- **`checkIntegrity(db)`** in `schema.ts` reports `task_links` rows whose target is missing from the table `target_type` names, and category and tag ids in the filters of `views.sections` — chips of collection sections included — without a row (parsed in JavaScript, since SQL cannot; trashed rows count as existing). It scans whole tables and is a diagnostic only, not called on the production path.
- **`sweepDanglingTaskLinks(db)`** in `db.ts` deletes `task_links` rows whose target does not exist in the table its `target_type` names (`LINK_TARGET_EXISTS`: `entries` or `tasks`, by `id`). Its rule and `checkIntegrity`'s map of target kinds are kept in step by hand. Soft-deleted targets count as valid — trashed content isn't an orphan yet. It runs in the periodic cleanup, when the trash is emptied, and at the end of every backup import (a partial restore or an imported link row can point at something the import didn't bring).
- **Permanent deletes clean up directly.** `taskStore.permanentlyDeleteTask` deletes both directions. A task's *soft* delete removes no `task_links` row — `taskStore` only loads the links of tasks outside the Trash, and restoring the task brings them back.

An entry has no type, so nothing ever rewrites `target_type`: a link to an entry says `entry`, whatever the entry's category is (see [Changing an entry's category](architecture/editing.md#changing-an-entrys-category)).

### Deleting a category never deletes its content

`RESTRICT` deletes nothing; it refuses a delete that would leave a dangling reference. `reassignCategoryContent(db, categoryId)` in `schema.ts` is the other half: it sets `category_id` to `NULL` across `CATEGORIZED_TABLES` (`entries`, `tasks`) so the delete becomes permissible, and strips the category out of every view's `filter` (trashed ones too; `replaceCategoryInViews`). A filter left with an empty category list keeps it: an empty list matches nothing, only a filter without the rule shows everything (`matchesFilter`); a category in the trash lets no entry pass either. `viewStore`'s `reassignViewCategoriesInMemory` mirrors that trim in the loaded store. A category's own start template (`template_id`) goes with its row.

When a category is merged into a namesake instead (`reassignCategoryContent(db, from, to)`, via `mergeCategory` from `categoryStore.restoreCategory` and `updateCategory`), content and the views' filters move to `to`, which names it once; `to` keeps its own start template. Block settings that name `from` (a link field's category filter) follow too, in copies in entries and templates (`recategorizeBlocks`) and in custom blocks, the trash included (`recategorizeDefinitionRows`): each type says which of its config values are categories (`refs`, kind `category`), so neither knows a block type; position and `updated_at` stay.

Only a **permanent** deletion reassigns: `categoryStore.permanentlyDeleteCategory`, `trashStore.emptyTrash`, and the periodic cleanup for an expired category (`purgeCategory`). That is why `categories` is **not in `CLEANUP_TABLES`** — it is purged separately, after its content is released. A *soft* delete never reassigns: content keeps pointing at the trashed category, the UI groups it under "Uncategorized", and restoring the category brings everything back. `reassignCategoriesInMemory` in `categoryStore.ts` applies the same move to the loaded content stores, so an in-memory row doesn't write back a `category_id` the foreign key would reject.

The built-ins, `journal`, `sigils` and `altars`, cannot be deleted: the journal's entries are what the Journal shows, and a new one starts with a moon phase block and a text through `core-journal`; an entry in `sigils` is a sigil, and a new one starts with a sigil block and a text for notes through its start template, the built-in `core-sigil`; an entry in `altars` is an altar and starts with an altar block and a text for notes through `core-altar`.

## Tables

Twenty-one tables. `TABLES` in `schema.ts` declares the dependency order, parents before children; the sections below group related tables. The order is not cosmetic: inserts are checked against foreign keys immediately, so it governs the creation of the schema and the import swap.

### schema_version

Which state of the schema the vault is at — what `runMigrations` reads first (see [Opening a Vault](#opening-a-vault)). A fresh vault has one `baseline` row; each later migration step adds its own. The import swap leaves it alone.

| Column | Type | Notes |
|---|---|---|
| version | INTEGER PK | `BASELINE_VERSION` for a fresh vault, or the version of a migration step |
| name | TEXT | `'baseline'`, or the migration step's name |
| applied_at | TEXT | ISO 8601 |

### tags

| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | UUID |
| name | TEXT UNIQUE | unique across trashed rows too; a rename touches only this row |
| color | TEXT | hex, default `'#8347ff'` |
| deleted_at | TEXT | NULL = active |

Entries, templates, tasks and pictures carry tags through the link tables [entry_tags, template_tags, task_tags, image_tags](#entry_tags-template_tags-task_tags-image_tags) (`src/lib/tagRefs.ts`). A trashed tag stays linked, merely hidden, and comes back with its restore. A tag that disappears for good (permanent delete, empty trash, retention purge) takes its links with it (`ON DELETE CASCADE`), its references in [block_refs](#block_refs) (`dropBlockTagStatements`) and leaves the views' filters (`replaceTagsInViews`); one that merges into a live namesake on restore hands its links over (`replaceTagId`). Neither touches `updated_at`.

### entry_tags, template_tags, task_tags, image_tags

The tags of an entry, a template, a task and a picture of "Images", one row per tag.

| Column | Type | Notes |
|---|---|---|
| entry_id / template_id / task_id / image_id | TEXT | NOT NULL, **FK → entries.id / templates.id / tasks.id / images.id**, CASCADE |
| tag_id | TEXT | NOT NULL, **FK → tags.id**, CASCADE |

`PRIMARY KEY (owner, tag_id)`, with a `rowid`: the tags of an owner are in the order they were given, which is the `rowid` order — writing an owner's tags deletes its rows and inserts them anew (`tagStatements`, in the same batch as the owner's row; an id without a `tags` row is skipped, `INSERT … SELECT`). `idx_entry_tags_tag`, `idx_template_tags_tag`, `idx_task_tags_tag` and `idx_image_tags_tag` on `tag_id` answer "what carries this tag". The stores read every owner's tags in one query (`readTagLinks`) and keep them in memory as `tags: string[]`; the views' filters are still evaluated there (`matchesFilter` in `lib/views.ts`).

### categories

One list shared by entries and tasks; an entry has at most one.

| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | `'journal'`, `'sigils'` and `'altars'` for the built-ins; the key for a starter category (`'ritual'`, …); UUID otherwise |
| name | TEXT | NOT NULL; ignored for the built-ins — their display name comes from `categories.builtin.<id>` in the active locale |
| emoji | TEXT | NOT NULL DEFAULT `'📁'` |
| sort_order | INTEGER | NOT NULL DEFAULT 0 |
| is_builtin | INTEGER | boolean 0/1; true only for `journal`, `sigils` and `altars` |
| template_id | TEXT | nullable **FK → templates.id**, ON DELETE SET NULL; the start template of a new entry in the category — `NULL`, or a template in the Trash: the vault's default template (setting `templates.defaultTemplateId`), see [Starting an entry](architecture/templates.md#starting-an-entry) |
| deleted_at | TEXT | NULL = active |

There is no `UNIQUE` on `name`: uniqueness is enforced by the store (`categoryKey`: trimmed, case-insensitive), because a `UNIQUE` index would block restoring a trashed category whenever an active one shares its name. `JOURNAL_CATEGORY_ID`, `SIGIL_CATEGORY_ID` and `ALTAR_CATEGORY_ID` are the categories with behaviour (see above). A fresh vault also seeds five ordinary starter categories, `dreams`, `ritual`, `bindrunes`, `deities` and `crystals` (`STARTER_CATEGORIES`, named in the app's language at creation), freely renamable and deletable. Their IDs (`STARTER_CATEGORY_IDS`) are how an import recognises them; any other category ID in a file, a former starter's included, is found or created by name like any other. `templates` comes before `categories` in `TABLES`, since a category names its template.

### views

Views over entries by filter rules (`lib/views.ts`, `store/viewStore.ts`, see [Views](architecture/modules.md#views)). A view is an object of its own, edited on its page in the Views collection; every view shows its entries as `{ type: 'view', id }`, and `{ type: 'view' }` without an id is the start view.

| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | UUID — the four views of a fresh vault too, so two vaults never share a view by id |
| name | TEXT | NOT NULL DEFAULT `''`; written in the app's language at creation, freely renamable |
| icon | TEXT | a line symbol (`symbol:<name>`), an emoji or an icon file (see [Icons](#icons)), NOT NULL DEFAULT `''`; empty or an unknown symbol shows the generic view glyph |
| color | TEXT | a colour of the tab colour palette that tints the symbol, `NULL` for none |
| in_rail | INTEGER | NOT NULL DEFAULT 1 — the view has a button in the rail; the collection groups by it ("In the rail" / "More"); the start view always has 1 (`setStartView`, a replacing import) |
| is_start | INTEGER | NOT NULL DEFAULT 0 — the start view; the partial unique index `idx_views_start` allows only one live row with 1 |
| position | INTEGER | order in the rail and the collection |
| sections | TEXT | JSON array of sections, NOT NULL DEFAULT `'[]'`: an entries section is `{ id, kind: 'entries', title, filter, sort, display }`, a collection section `{ id, kind: 'collection', title, collection: 'tasks' \| 'tags' \| 'images', view: 'list' \| 'cards', openOnly, filter }` whose `filter` is a list of chip values (`tag:<id>`, `cat:<id>`, tag-usage values; see [Views](architecture/modules.md#views)). An entries section's `filter` is `{ categories?: string[], tags?: string[], blocks?: { mode, items } }` — a missing key does not narrow, so `{}` shows every entry; an empty list is kept and matches nothing (a rule whose categories or tags were all deleted); `blocks` are the conditions on block values (`ConditionTree`): `mode` `'and'` (all hold) or `'or'` (one is enough), `items` each a condition `{ key, op, arg? }` or a group `{ mode, items: { key, op, arg? }[] }` — one level, no groups in groups; at most 50 conditions and 20 groups, an incomplete condition and an empty group kept but not filtering; categories, tags and `blocks` hold together. Only this form is read — a bare list of conditions is none ([Values to filter and sort by](architecture/blocks.md#values-to-filter-and-sort-by)). `sort` is `{ by: 'created' \| 'title' \| 'updated', dir }` or `{ by: 'block', key, dir }` (a block value's key), `display` `{ view: 'list' \| 'cards' \| 'cards_wide' \| 'timeline', grouping: 'grouped' \| 'flat', info: 'short' \| 'long' }`. `parseViewSections` reads at most 50, drops what is not a section and falls back to one section showing everything; the entries of a view are those of all its entries sections, and the one-section settings use the first (`mainSection`) |
| created_at / updated_at | TEXT | ISO 8601 |
| deleted_at | TEXT | NULL = active; a view in the Trash is purged after the retention period (`CLEANUP_TABLES`) and removed when the Trash is emptied — the start view never gets there |

A fresh vault gets four views (`SEED_VIEWS` in `schema.ts`, named in the app's language): All entries (no filter; list, flat; the start view), Journal (`journal`, `dreams`; list, flat), Practice (`sigils`, `altars`, `ritual`, `bindrunes`; list, grouped) and Knowledge (`deities`, `crystals`; cards, grouped), all in the rail and all sorted newest first by the entry's date (`created_at`). They are ordinary rows: none is special afterwards. A view made by hand starts in the rail with one section without filter, list/flat, newest first by the entry's date (`DEFAULT_SORT` in `src/lib/views.ts`, also for a sort that is missing or broken). The start view cannot be deleted (`deleteView` refuses it) until another view is the start view (`setStartView` moves the mark in one batch); a restored view is never the start view. The category ids in the filters have no foreign key (see [What foreign keys cannot cover](#what-foreign-keys-cannot-cover)).

### block_definitions

The user-built blocks of the Blocks view. A row is only the template — an inserted block is a **copy** among the entry's blocks (a `core.fields` section carrying its own elements, display rules, name and icon, with no link back). Nothing references this table by foreign key, and deleting a row touches no entry.

| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | UUID |
| name | TEXT | NOT NULL |
| icon | TEXT | emoji or an icon file (see [Icons](#icons)), NOT NULL DEFAULT `'🧩'`; a copy carries it in its config |
| elements | TEXT | JSON array of `ElementDef` (`id`, `kind`, `label`, `hideWhenEmpty`, `uses`, `defaultValue`, the kind's own settings — a choice's `options`, a link's `linkCategories` — and `v`, the kind's data version, only above 1), NOT NULL DEFAULT `'[]'`; read through the same validation as a copy in content |
| display | TEXT | JSON `{ readHideEmpty, readOnly }`, NOT NULL DEFAULT `'{}'` (missing keys fall back to their defaults) |
| sort_order | INTEGER | NOT NULL DEFAULT 0 |
| created_at / updated_at | TEXT | ISO 8601 |
| deleted_at | TEXT | NULL = active; purged after the retention period (`CLEANUP_TABLES`) |

An element's kind never changes — the builder adds a new element instead.

An element's `defaultValue` (the builder's "Prefill") is what a new copy starts with. Its shape is the kind's, checked by the kind on reading. A scalar (checklist, choice, …) is stored as the value itself; a `link` element stores `{id, targetKind, label}`; an `image` element stores the filename. Nothing here is markup — `instantiateDefinition` turns a default into a link chip or `<img>` only inside the copy it creates, so the definition row never needs the link or image machinery to understand it.

### templates

The templates view's rows, behind every entry's "insert a template" flow — see [Templates](architecture/templates.md#templates) for start and default templates. Like `block_definitions`, a row is only ever copied into an entry's blocks with no link back, so deleting a row touches no entry. Its own block stack is rows of [blocks](#blocks) with `template_id` set.

| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | UUID (or `'core-journal'`, `'core-dreams'`, `'core-sigil'`, `'core-altar'`, `'core-ritual'`, `'core-bindrunes'`, `'core-deities'`, `'core-crystals'` for the built-ins) |
| name | TEXT | NOT NULL |
| icon | TEXT | emoji or an icon file (see [Icons](#icons)), NOT NULL DEFAULT `'📄'` |
| title | TEXT | NOT NULL DEFAULT `''`; the title a new entry gets — empty means the entry starts untitled |
| sort_order | INTEGER | NOT NULL DEFAULT 0 |
| created_at / updated_at | TEXT | ISO 8601 |
| deleted_at | TEXT | NULL = active; purged after the retention period (`CLEANUP_TABLES`) |

The built-in templates are seeded by `seedBuiltinTemplates` (`BUILTIN_TEMPLATES` in `lib/templateRows.ts`), each as the start template of its category:

- `core-journal` (`journal`): moon phase; text (`moonBlockSet()`).
- `core-dreams` (`dreams`): moon phase; field block Dream (text), Feeling/Mood (short text), Interpretation (text).
- `core-sigil` (`sigils`): sigil; text for notes.
- `core-altar` (`altars`): altar on a dark night; text (`altarBlockSet()`).
- `core-ritual` (`ritual`): moon phase; field block Intention (short text), Materials (checklist), Procedure (text), Outcome (text).
- `core-bindrunes` (`bindrunes`): bindrune; text (`bindruneBlockSet()`).
- `core-deities` (`deities`): field block Image (image), Pantheon/Tradition, Domains, Symbols and offerings (short texts); text.
- `core-crystals` (`crystals`): field block Image (image), Colour, Effect, Element/Chakra (short texts); text.

The field names are written in the app's language at creation (`templates.fields.*`), each field with its kind's start uses (`createNamedFieldsBlock`); otherwise each template is an ordinary row — editable, deletable. Which categories start with a template is said by the categories (`template_id`); deleting a template for good clears it there (`ON DELETE SET NULL`), and a template in the Trash counts as none. Older blocks may still carry `data-block-origin`, `data-block-rev` and `data-template-origin`, which nothing reads.

### template_tasks

The tasks a template brings (`lib/templateTasks.ts`), in memory as `Template.tasks`. They are not rows of [tasks](#tasks): the Tasks list, the search and the link directory know nothing of them. Each becomes a new, open task linked from the entry made from the template, in that entry's category (see [Tasks of a template](architecture/templates.md#tasks-of-a-template)).

| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | UUID; a duplicated or imported template gets new ones |
| template_id | TEXT | NOT NULL, **FK → templates.id**, CASCADE |
| title | TEXT | NOT NULL, never empty |
| position | INTEGER | NOT NULL DEFAULT 0; the order in the template |

Writing a template's tasks deletes its rows and inserts them anew (`templateTaskStatements`, in the same batch as the template's row). `idx_template_tasks_template` on `(template_id, position)` reads them in order.

### languages

The Lexicon's languages, each with its alphabet here and its words in [`lexicon_entries`](#lexicon_entries). Nothing outside the module references a language and a language references nothing.

| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | UUID |
| name | TEXT | NOT NULL |
| icon | TEXT | emoji or an icon file (see [Icons](#icons)), NOT NULL DEFAULT `'🗣️'` (`DEFAULT_LANGUAGE_ICON`) |
| alphabet | TEXT | JSON array of `{from, to}`, NOT NULL DEFAULT `'[]'` — the transliteration table, read by `parseAlphabet` in `src/lib/lexicon.ts`. `from` may be several characters (`th` → `ᚦ`); the longest match wins |
| sort_order | INTEGER | NOT NULL DEFAULT 0 |
| created_at / updated_at | TEXT | ISO 8601 |
| deleted_at | TEXT | NULL = active; purged after the retention period (`CLEANUP_TABLES`) |

### images

The details of pictures in "Images", the place of their own next to tags and categories. A row gives a stored file a name, tags and a note; every other file of the vault's `images/` folder is listed too, unnamed, when a text, a field, a canvas or a block default shows it (`isShownUse`). Icons live in `icons/` and are never listed. A file used only as a drawing, a canvas's render or a background is not, nor one nothing shows (such as a render left behind while painting): the image cleanup takes those. Where a picture is used comes from `collectImageUses` (`src/lib/imageUsage.ts`), which reads the block stacks of entries and templates, the custom blocks' defaults and the canvases' backgrounds. Deleting a picture rewrites no content: a text, an image field or a task's description keeps it and shows "Image no longer available" while it is gone (see [Deleted pictures](architecture/editing.md#deleted-pictures)). A row keeps its file from the image cleanup (`collectUsedImageFilenames`), in the trash too, until it is deleted for good; every picture taken in from the disk (the add dialog, the picture picker, a drop on a canvas) gets one through `takeIn` in `imageStore.ts`, which keeps the name of a row already there for that file and adds the tags; a row in the trash comes back from it. A `.emerald` import of entries and templates writes rows by the same rule through `importImageDetails` (`src/lib/emerald/imageDetails.ts`), an empty name or note taking the file's.

| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | UUID |
| file | TEXT | NOT NULL UNIQUE — the stored file name (`storedImageName`); one row per file |
| name | TEXT | NOT NULL DEFAULT `''` — a picture added from the disk starts with the file's name without its extension |
| note | TEXT | NOT NULL DEFAULT `''` |
| created_at / updated_at | TEXT | ISO 8601 |
| deleted_at | TEXT | NULL = active; its file is hidden from "Images" meanwhile. Deleted for good — from the Trash (`dropPurgedFiles` in `imageStore.ts`) or after the retention period (`CLEANUP_TABLES`, `runPeriodicCleanup`) — the file goes too unless the vault still needs it as a picture (`filesStillNeeded` in `imageUsage.ts`: a drawing, a canvas, a background, a block default, a block it cannot read); a text, an image field or a task's description that names it keeps showing "Image no longer available" |

### lexicon_entries

The words of a language. `ON DELETE CASCADE` on `language_id` means permanently deleting a language takes its words along — from the trash view, "Empty trash" and the retention purge, which lists `languages` and never this table. There is no `deleted_at`: a word is deleted when the language page's "Done" saves the draft (`lexiconStore.saveLanguage`, `wordChanges` in `lexiconRows.ts`) — only words the page opened with, so words a merge import added in the meantime stay — and "Cancel" is the way back; single vocabulary rows in the Trash would be noise.

| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | UUID |
| language_id | TEXT | NOT NULL, **FK → languages.id**, CASCADE |
| term | TEXT | NOT NULL DEFAULT `''`; the word in the language |
| translation | TEXT | NOT NULL DEFAULT `''`; what it means in your own tongue |
| pronunciation | TEXT | NOT NULL DEFAULT `''` |
| note | TEXT | NOT NULL DEFAULT `''` |
| sort_order | INTEGER | NOT NULL DEFAULT 0 |
| created_at / updated_at | TEXT | ISO 8601 |

How words are matched when translating lives in `src/lib/lexicon.ts` — see [Lexicon](architecture/modules.md#lexicon).

### symbols

The vault's own symbols for the canvas editor's library, made from drawings. An element on a canvas keeps its own copy of the path data, so removing a symbol here changes nothing already placed. There is no `deleted_at`: removing one is immediate, with an undo toast that writes the same row back (`symbolStore`'s `removeSymbol`/`restoreSymbol`). `removeSymbolWithUndo` (`src/store/symbolActions.ts`) adds the toast; `renameSymbol` changes the name. Rows are read through `readUserSymbol` (`src/lib/userSymbols.ts`), which drops one without an id or usable path data.

| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | UUID; in the library `own.<id>` |
| name | TEXT | NOT NULL DEFAULT `''`; at most 80 characters (`SYMBOL_NAME_MAX`) |
| d | TEXT | NOT NULL DEFAULT `''`; the lines, path data in a box of 100 × 100 (commands and numbers only, `isSymbolPath`) |
| solid | TEXT | NOT NULL DEFAULT `''`; the filled parts, in the same box |
| weight | REAL | NOT NULL DEFAULT 5; the lines' width in that box, 1–16 |
| created_at | TEXT | ISO 8601; the library lists the newest first |

### entries

All entries in one table, without a type. What an entry is follows from its category — which views show it (see [views](#views)) and which template it started with — and its [blocks](#blocks).

| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | UUID |
| title | TEXT | NOT NULL DEFAULT `''`; empty for a new entry — see "Titles" under [Key Conventions](#key-conventions) |
| category_id | TEXT | nullable **FK → categories.id**, RESTRICT; at most one category, `NULL` = none. A new entry from a module starts in the first category of its view |
| entry_number | INTEGER | stable per row, **one count over all entries**, unique — see [Key Conventions](#key-conventions) |
| icon | TEXT | an emoji or an icon file, NULL = the category's — see [Icons](#icons) |
| created_at | TEXT | ISO 8601 — **the entry's date**: set on creation, changeable by the user (`updateEntry` with `created_at`, `setEntryDate`); views sort and show by it by default, and the moon phase and astrology follow it |
| updated_at | TEXT | ISO 8601 — last changed, see [Key Conventions](#key-conventions) |
| deleted_at | TEXT | NULL = active |

Tags in [entry_tags](#entry_tags-template_tags-task_tags-image_tags). Indexes: `idx_entries_category`, the unique `idx_entries_number` (any number of `NULL`s) and `idx_entries_list` on `(deleted_at, title, category_id, entry_number, icon, created_at, updated_at, id)`, which answers the start-up list query (`fetchEntries`, first stage) from the index alone; an icon is an emoji or a short file name, never a data URL.

### blocks

The blocks of entries and templates, one row each. An entry or a template is the owner; the row is its block as `BlockInstance` holds it, without the section around it (`toBlockRow`/`fromBlockRow` in `src/lib/blocks/blockRows.ts`).

| Column | Type | Notes |
|---|---|---|
| row_id | INTEGER PK | the row's key; block IDs are unique per owner only (a duplicated entry, a template saved from an entry and a merge import keep them) |
| id | TEXT | NOT NULL; the block's ID (`data-block-id`) |
| entry_id | TEXT | **FK → entries.id**, CASCADE |
| template_id | TEXT | **FK → templates.id**, CASCADE; exactly one of the two is set (`CHECK`) |
| position | TEXT | NOT NULL; sorts as a string (`lib/blocks/position.ts`): base-62 fraction digits, so a key fits between any two and moving or inserting a block writes that one row |
| type | TEXT | NOT NULL; `core.text`, `core.fields`, … or a type this version does not know |
| version | INTEGER | `data-block-v`; NULL = absent (version 1) |
| hidden | INTEGER | NOT NULL DEFAULT 0; `data-block-hidden="1"` |
| title | TEXT | `data-block-title`; NULL = absent |
| config / data | TEXT | the block's JSON as written (`data-block-config`/`-data`), NULL when absent; field values sit in `data` by element ID, for filters through SQLite's JSON functions |
| attrs | TEXT | NOT NULL DEFAULT `'{}'`; JSON object of every other `data-*` attribute, in order — older copies' `data-block-origin`, a newer type's own, and an instance attribute whose value the app does not write that way (`hidden="0"`) |
| html | TEXT | NOT NULL DEFAULT `''`; the inner HTML. For now every type keeps it, the pictures a canvas or drawing lists included, so the block HTML of `.emerald` files can be written from the rows; a backup carries it as it is |
| text | TEXT | NOT NULL DEFAULT `''`; plain text, written for a later search over the rows — the search reads the stores' in-memory content today (see below) — without a DOM — the block's search text (`blockSearchText`, its type's `searchText`): tags gone, block elements and chips as word boundaries; empty for a canvas and a drawing. A concealed sigil's text is in it (read with `revealAll`) — concealing depends on the date, so whoever searches applies it then |
| updated_at | TEXT | NOT NULL; ISO 8601, when the block was last written by a save that changed it (a move does not count). A rebuild from a whole block stack (a seed) writes all of its owner's blocks anew, with new positions and this stamp; a backup restores each block with its own position and stamp |

`UNIQUE (entry_id, id)` and `UNIQUE (template_id, id)` (NULL is distinct, so each covers only its owner kind); indexes `idx_blocks_entry` and `idx_blocks_template` on `(owner, position)`.

**Writing (`src/lib/blockStore.ts`).** The stores keep an owner's blocks in memory as one string, `content` (`contentOf`: the block HTML of `serializeBlocks`, loaded from the rows). The stores (`createEntry`, `updateEntry`, `createTemplate`, `updateTemplate`) and "Images" write through `planContentWrite` (that string → blocks → `planBlockWrite`), which compares the blocks to what was last saved (kept per owner in memory, read from the rows when missing, forgotten with `resetDbCache`/`markDbReplaced`) and write only blocks that are new, changed or moved (a move writes `position` alone), delete removed ones, and rewrite each written block's [block_refs](#block_refs) and, for an entry's block, its rows of the [link directory](#links) (`planBlockWrite`). A keystroke thus writes its own block. A single plain text block carries no ID in `content` (`serializeBlocks`, rule 2); it keeps the ID it was saved under (`blocksOfContent`).

**Whole stacks.** A path that has a whole block stack and nothing saved to compare with — the seeded templates of a fresh vault (`insertTemplateRow` in `templateRows.ts`), the MCP seed — replaces the owner's rows in its own batch (`replaceOwnerBlocks`). `serializeBlocks` writes the instance attributes in a fixed order (`orderedBlockAttrs`), so the same block written from its row or from the stack is the same string. The `entries` and `templates` tables have no `content` column; a backup brings the rows themselves (`copyBlockStatements`: each block with its position and `updated_at`, its references written from it; see [Import](#import)). A backup import forgets what was saved (`clearSavedBlocks`).


### block_refs

What a block points at besides links — pictures, icons and tags; its links are in the [link directory](#links) —, rewritten whenever its block is written (`blockRefs` in `src/lib/blocks/blockRefs.ts`; each block type reports its own, see [Blocks](architecture/blocks.md#registry-and-interfaces)).

| Column | Type | Notes |
|---|---|---|
| block_row | INTEGER | NOT NULL, **FK → blocks.row_id**, CASCADE |
| target_kind | TEXT | NOT NULL, `'image'`, `'icon'` or `'tag'` (a block's links go to `links`, its category filter is reported but not stored) |
| target | TEXT | NOT NULL; the tag's ID, or the stored file name of the picture or the icon. A tag is written only while a row in `tags` has that ID (in the trash too) |
| role | TEXT | NOT NULL; `content` (a picture in a text, an image field, a picture on a canvas), `render` (a canvas's or drawing's rendered picture), `layer` (a drawing layer's picture), `background` (a canvas's or a sigil drawing's background), `default` (a custom block's prefill), `icon` (a custom block copy's icon, kind `icon` — every copy names the same file), `tag` (a tag the block gives its entry while it is there, kind `tag` — never in `entry_tags`) |

`PRIMARY KEY (block_row, target_kind, target, role)` — with a `rowid`, since re-encrypting a vault renames pictures in every table by it (`reencrypt.rs`); `idx_block_refs_target` on `(target_kind, target)` answers "who points at this". A drawing without a vector document has its render as its only layer, as `parseDrawing` reads it. Who reads it: "Images" (`collectImageUses` in `imageUsage.ts`, whose roles are these — `render` and `layer` are the drawing itself, not pictures of their own, so "Images" does not list them), the image cleanup (`collectUsedImageFilenames`, every role, the trash included — and, since deleting a file is for good, every image name in the rows of `blocks` as well, so a block `blockRefs` cannot fully read keeps its pictures), the backup, and the entry list, which reads the block tags with the entries (`readBlockTags`; view filters and the tags view count them, `entryTagIds`). The search asks the same block interfaces over the open stores' content instead: it must see what is being typed.

**The tags blocks give, when tags change.** No foreign key ties a `tag` reference to `tags`; the blocks name their tags by ID in their own data, so the rows follow the blocks: a tag merging into another (`retagBlocks`, `blockStore.ts`) rewrites the data of the blocks that give it and their references (the same way, in place with references and links, `rewriteBlocksOfType` takes a custom block's changed "Filter" into its copies when asked); a tag deleted for good drops its references (`dropBlockTagStatements`, with every purge: `purgeTags` in `tagStore.ts`, `runPeriodicCleanup` in `db.ts`), and a block still naming it gives nothing on its next write. An import rebuilds the references from the blocks after pointing them at the tags here — see [Import](#import) and the `.emerald` file's `blockTags`.

### links

The link directory: every link of the vault, one row per source and target, with the kind of both (`src/lib/linkDirectory.ts`). It is derived, never edited — `rebuildLinks` makes it anew from the content at any time — and holds four sources:

- **An entry's blocks** (`via = 'block'`, `block_row` set): the chips in its texts and the link fields of its blocks, whatever the block type — each type reports its links through `refs` (`blockLinksOf` in `blocks/blockRefs.ts`, the same rule as "Linked entries": shown links only, not a prefill, of a hidden block only where its type says so). Written with the block (`blockLinkStatements`, from `blockStatements` in `blockStore.ts`) and gone with it.
- **A task's description** (`via = 'description'`, `task_id` set): its link chips with a valid target. Written whenever the task's description is (`taskLinkStatements` from `taskStore`).
- **A task's hand-set links** (`via = 'manual'`, `task_link_id` set): one row per [task_links](#task_links) row, written with it and gone with it. An `incoming` row starts at the entry and points at the task.

Templates are no source. A link of a source to itself is left out.

| Column | Type | Notes |
|---|---|---|
| source_kind | TEXT | NOT NULL, `'entry'` or `'task'` |
| source_id | TEXT | NOT NULL; the entry's or task's ID |
| target_kind | TEXT | NOT NULL, `'entry'` or `'task'` — the chip's `data-target-kind`, a hand-set link's `target_type` |
| target_id | TEXT | NOT NULL; polymorphic, no foreign key — a link to a gone target stays, as its chip does |
| via | TEXT | NOT NULL, `'block'`, `'description'` or `'manual'` |
| block_row | INTEGER | **FK → blocks.row_id**, CASCADE; set for `block` only |
| task_id | TEXT | **FK → tasks.id**, CASCADE; set for `description` only |
| task_link_id | TEXT | **FK → task_links.id**, CASCADE; set for `manual` only |

A CHECK ties the three owner columns to `via`. Indexes on the target (`idx_links_target`, "Linked from"), the source (`idx_links_source`, the export) and each owner column.

Who reads it: "Linked from" of an entry and of a task and an entry's "Tasks" section (`linkSourcesOf`, `hooks/useLinkSources.ts`: sources outside the trash, so a trashed source disappears and comes back on restore), the HTML export's "Links to"/"Linked from" (`entryLinkTargets`) and "include linked entries" (`linkedEntriesOf`). "Linked entries" itself reads the same rule over the content being edited (`linkedIdsOf`), so it shows a link while it is typed.

**Rebuilt, not carried.** No backup or `.emerald` file brings it: every import rebuilds it at its end (`doReplace`, `doMerge`), as the MCP seed does; the `.emerald` import writes through the stores. A sync must not transfer it either — each device builds its own from the content it holds (`rebuildLinks` after applying incoming rows).

### Moon phase

Not stored — a moon phase block (`core.moon`, one row in `blocks`) shows the phase of its entry's `created_at`; see [Moon Phase](architecture/modules.md#moon-phase). Only with an own moment does it keep `{"moment":"yyyy-MM-ddTHH:mm"}` in `data`, as the astrology block (`core.astro`) does; see [The moment of a block](architecture/blocks.md#the-moment-of-a-block).

### tasks

| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | UUID |
| title | TEXT | empty for a new task (the DDL default `'Untitled Task'` is never used — see "Titles" under [Key Conventions](#key-conventions)) |
| category_id | TEXT | nullable **FK → categories.id**, RESTRICT; `NULL` = no category (the default) |
| completed | INTEGER | boolean 0/1 |
| completed_at | TEXT | unused — the code neither writes nor reads it |
| sort_order | INTEGER | NOT NULL DEFAULT 0; unused — tasks sort by `created_at` |
| description | TEXT | NOT NULL DEFAULT `''`; HTML like a text block's, written by the app's editor; pictures in it by stored name (`html` in `IMAGE_FIELDS`) |
| created_at | TEXT | ISO 8601 — the task's date: set on creation, changeable by the user (`updateTask` with `created_at`); lists sort by it |
| updated_at | TEXT | ISO 8601 |
| deleted_at | TEXT | NULL = active |

Tasks have no `entry_number`. Tags in [task_tags](#entry_tags-template_tags-task_tags-image_tags). Indexes: `idx_tasks_category` and `idx_tasks_deleted`.

A creation call site that omits `category_id` leaves the row without a category — the state it is meant to start in, in both categorized tables.

### task_links

Links a task to an entry or another task — or, with `incoming` = 1, the entry to the task: a task created in an entry or brought by its template is linked *from* that entry. `target_id` is polymorphic — no foreign key possible (see [What foreign keys cannot cover](#what-foreign-keys-cannot-cover)).

Rows here are the links set by hand and, `incoming`, the entry a task was created in — content, which a backup carries; the link chips in a task's description count as its links too but are read from the text (`linksOfTask` in `lib/tasks.ts`), so the sweep and the integrity check never see them — a chip to a gone target keeps its stored title, struck through, like any chip. Both are in the [link directory](#links), each row of this table as one `manual` row that goes with it.

A task in the Trash keeps its rows, so restoring it brings its links back; `taskStore` loads only the links of tasks outside the Trash. They go when the task is deleted for good (`ON DELETE CASCADE`).

| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | UUID |
| task_id | TEXT | NOT NULL, **FK → tasks.id**, CASCADE |
| target_id | TEXT | NOT NULL; polymorphic |
| target_type | TEXT | NOT NULL, `CHECK (target_type IN ('entry','task'))` |
| incoming | INTEGER | NOT NULL, default 0; 1 = `target_id` links to the task, only for an entry (CHECK) |

`UNIQUE (task_id, target_id, target_type, incoming)`: a task may link back to the entry it was created in.

## Indexes

Declared in `INDEX_DDL` in `schema.ts`: one on every foreign-key column, one on each side of `task_links` and `links`, one on every `deleted_at` column (for `entries` the leading column of `idx_entries_list`), `idx_categories_template`, the unique `idx_entries_number`, the list index `idx_entries_list` — see [entries](#entries) —, the tag links' `tag_id` and the block indexes (an owner's blocks in order, references by target) — see [blocks](#blocks).

The `deleted_at` indexes matter because `runPeriodicCleanup` runs a range scan across every soft-delete table each time a vault is opened.

## Key Conventions

**Reading and writing rows.** `src/lib/row.ts` is the only place that converts between SQLite rows and the types in `src/types`. Read with `fromRow.*`, write with `toInt`. SQLite has no booleans: they come back as `0`/`1`.

**Tags.** Entries, templates, tasks and pictures carry tag **ids** through the link tables, in memory as `tags: string[]`. The ids of trashed tags stay linked and are simply not shown (`visibleTags`); exports write names (`.emerald` through `liveTagNames`; PDF, HTML and Markdown through `liveTags`, PDF and HTML with the tag's colour), and imports map names back to ids.

**entry_number.** A stable, compact, human-readable number, shown in the search and the link picker as `#12`. `nextEntryNumber(db)` in `db.ts` assigns it at insert time — one count over all entries, trashed rows included, so a restored entry never duplicates a number; `idx_entries_number` makes it unique. It is a stored value, never derived from `ROWID`, so a replace import cannot shift it, and a change of category keeps it. An import numbers what it brings behind the vault's (see [Import](#import)).

**Titles.** A new entry or task is stored with an **empty** title. What the user sees is `displayTitle(t, 'entry' | 'task', title)` from `src/lib/entryTitle.ts`: the title if it has text, otherwise the translated "Untitled entry" or "Untitled task" — in lists, cards, tabs, search, the Trash, link chips and pickers, task links and exports. `hasOwnTitle(title)` is the one test for "has a title of its own"; nothing compares against a magic string. The one exception is where data comes in: a `.emerald` or Markdown import reads the app-language "Untitled …" a Markdown/PDF export writes for an empty title as no title. The DDL default of `tasks.title` still says `'Untitled Task'`, but no insert relies on it.

**Timestamps.** ISO 8601 text produced by `nowIso()`, sorted and compared lexicographically. No column holds a date-only value; dates inside blocks are `YYYY-MM-DD`.

**`updated_at` means "last changed by you".** It moves only when someone changes that very row. The store update methods (`updateEntry`, `updateTask`, `updateTemplate`) take `{ touch }` from `src/lib/stamp.ts`:

- `true` (the default) stamps now;
- `false` keeps the stamp for writes that are a consequence of something elsewhere (a tag id stripped from or merged into a list);
- a timestamp sets exactly that one (Cancel puts back the stamp from before editing).

A patch that changes nothing is not written at all (`needsWrite`). Checking a checklist item in read mode is a change and does stamp. An imported entry's `updated_at` is its creation date (the file knows no other), so an old entry does not jump to the top of a list sorted by last change.

**No Base64 in SQLite.** Image data lives in files (see [Rules for Future Schema Changes](#rules-for-future-schema-changes)); no column holds a data URL. A picture is a file of `images/`, an uploaded icon a file of `icons/`.

### Icons

The `icon` columns of `ICON_FIELDS` in `schema.ts` — `entries`, `templates`, `block_definitions`, `languages`, `views` — hold an emoji or the stored name of a file in the vault's `icons/` folder. An uploaded icon is first cut to a square by the user in `IconCropDialog`, at most 128px (`ICON_MAX_EDGE`); `saveIcon` (`src/lib/icons.ts`, through `useShrunkIcon`) keeps it within that size, and `save_icon` stores it like a picture by `save_image`: named after a hash of its bytes, sealed in an encrypted vault — under a context of its own, so a file of one folder does not open as one of the other. `isImageIcon` (`lib/helpers.ts`) tells a file name from an emoji, `iconSrc` builds its URL (`emerald-img` under `/{vaultId}/icons/{name}`). A custom block's copies carry the definition's icon in their config JSON and name it in [block_refs](#block_refs) (`target_kind` `icon`), so every copy points at the same file. `views.icon` may also hold a line symbol, `symbol:` plus a name of `VIEW_SYMBOLS` (`src/lib/viewSymbols.ts`) — no file, so the cleanup and the backup's icon files pass it by; a restore keeps a known symbol on a view and drops one this version does not have, or one on any other row. A group of the rail has an icon of the same three kinds in the vault's `settings.json` (`rail.layout`, [navigation](architecture/navigation.md)), outside the database: `railIconFiles` names its files for the cleanup and the export, `renameRailIconFiles` points them at the names an import stored them under, and a re-encryption rewrites them. Categories and tags know only emoji; a vault has a sign and a colour instead, in `vaults.json` (see [Vault Layout](architecture/storage.md#vault-layout)). Icons are not pictures of "Images": `collectImageUses` never sees them, and their own cleanup is `collectUsedIconFilenames` (the icon columns, the icon references and every stored name in the block rows' `config`/`attrs`, the trash included) behind the same action in Settings → Images.

## Sigil Workflow

A sigil is one block of an entry, `core.sigil` (`src/lib/blocks/sigil.ts`), in any category; a new entry in `sigils` starts with it via the built-in `core-sigil` template (see [templates](#templates)). Its calculator, drawing and charge are parts that the block's settings switch on and off (`data-block-settings`, one toggle each, all on to start with). A part switched off keeps its data. Each part keeps its data JSON under its name in the block's `data-block-data`, and its markup in a slot of the inner HTML, `<div data-sigil-part="calc|drawing|charge">`:

1. **Calculator** (`calc`) — the intention, the letter bank (each letter once) and the letters already implemented; the slot holds the readable version.
2. **Drawing** (`drawing`) — the vector strokes as data JSON (layers of strokes, see [Editors](architecture/editors.md#canvas-editor)), and as slot markup the rendered image first (`<img src="{sha}.png" data-paint="render">`), then the image of every layer that has one (`data-paint="<layer ID>"`), so backups, exports and the image cleanup see them. A block whose first image is not marked as the render (one from before the vector format) opens with that image as its only layer. No base64 in content; rendered images saved while drawing become unused files that "Delete unused images" removes.
3. **Charge** (`charge`) — `loaded`, `revealDate` and `lock` (`entry` — the whole entry — or `sigil` — only this sigil's calculator and drawing) as JSON; the charging technique as a real link chip in the markup, so the "Linked entries" field, the link directory ([`links`](#links), "Linked from") and import remapping see it.

Beside the parts, `background` in the same data JSON is the drawing's background (the canvas editor's `CanvasBackground`: a colour, a gradient or a picture, with a tint; missing: none). Its picture is a `background` reference of the block, and the drawing's rendered image is drawn on it, so whatever shows the drawing shows the background.

The entry's state comes from the loaded charges (`entryEffects`, see [Blocks](architecture/blocks.md#sigils)). A charge acts on its own block's calculator and drawing only, by the IDs `<block ID>:calc` and `<block ID>:drawing`. Loaded and before the target date, the sigil is *concealed*: calculator and drawing hidden in both modes, left out of search and of PDF and Markdown exports, and in HTML covered under their headings with a switch to uncover them; a loaded charge stays shown even if its part is switched off. Loaded, it is *locked* in any entry: `lock: 'entry'` hides Edit and blocks read-mode writes except unloading, `'sigil'` makes the two parts read-only; date and lock scope are fixed while loaded. The `.emerald` and `.vault.emerald` files carry the block whole, so it arrives concealed.

## Image Storage

Handled natively in `src-tauri/src/images.rs`. Images live in `{vaultDir}/images/`, uploaded icons beside them in `{vaultDir}/icons/` (see [Icons](#icons)), sealed, and are named after a keyed hash of their own bytes (HMAC under a key derived from the vault key), so the same image is stored once per vault however many entries reference it. The plain SHA-256 would let anyone holding a known picture confirm it is in the vault.

**The database stores the bare filename** — `{hash}.{ext}` (64 hex digits), no directory and no drive letter. Rendering goes through the `emerald-img` URI scheme rather than IPC; the details are in [Image Storage System](architecture/storage.md#image-storage-system).

The image commands (`save_image`, `copy_image_file`, `read_image_as_base64`, `list_image_files`, `delete_image_files`) and their icon counterparts (`save_icon`, `read_icon_as_base64`, `list_icon_files`, `delete_icon_files`) are listed in [IPC Command Surface](architecture.md#ipc-command-surface).

## Multi-Vault System

A vault is a **directory** holding `emerald.db` (SQLCipher), `vault.key`, `images/`, `backups/`, `export/` (once something was exported), `settings.json` (the vault's own settings, read and written by `read_vault_settings`/`write_vault_settings`) and, while a block, template or language page holds unsaved edits, `drafts.json`. Vault metadata lives outside SQLite in `{appDataDir}/vaults.json`. The directory layout, `vaults.json`'s shape, first-launch behaviour and the default location for new vaults are described in [Vault Layout](architecture/storage.md#vault-layout); what matters for the database:

- `getDb()` opens the database by vault id (`Database.load(vaultId)` in `src/lib/sqlite.ts`); Rust resolves the path, so folder names with `?`, `#` or `%` need no encoding. It throws `NO_ACTIVE_VAULT` rather than fall back to another vault, and Rust refuses to open a vault whose key is not unlocked — the gate in front of `getDb()` is described in [`architecture/encryption.md`](architecture/encryption.md#the-unlock-gate). All data is encrypted at rest; there is no unencrypted database.
- Every write to `vaults.json` calls `register_vaults`, mirroring `id → path` into Rust. Storage commands resolve a vault *id* against that registry and never accept a path — see [`security.md`](security.md).
- `resetDbCache()` in `db.ts` must be called before switching vaults; it clears the per-vault `Map<vaultId, Database>` cache and advances `dbEpoch()`, by which a reader spanning several awaits (the automatic backup) notices that the database was closed or — `markDbReplaced()` after an import — replaced under it. It first awaits any load still in flight: `getDb()` only caches a connection once `Database.load` resolves, so a reset racing a load could otherwise leak that connection unclosed, keeping the file locked on Windows.
- `withDbClosed(fn)` runs `fn` with every connection closed and blocks `getDb()` for its duration (throwing `DB_CLOSED`); vault deletion uses it so a debounced autosave can't reopen the very file being removed.
- `runMigrations()` runs whenever `openVaultDb` loads a vault that is not cached yet, and is safe on existing and empty files (see [Opening a Vault](#opening-a-vault)). A new vault's `.db` file is only written the first time the app switches to it, which is why `newVaultRecord(name)` does not create it up front. All vaults share the same schema.
- `newVaultRecord(name, opts?)` in `vaultManager.ts` is the single place that builds a new vault's record; the vault picker (see [Vaults](features.md#vaults)) and the add-vault import both use it. `addVault`/`updateVault`/`removeVault`/`setActiveVaultId`/`relocateVault` read-modify-write `vaults.json` by copying, never mutating the cached object before the write lands. `removeVault` hands off the active role in the same write that removes the record, so `vaults.json` never names an active vault missing from its own list.

## DB Backup / Restore (`.vault.emerald`)

A vault's content is exported (title bar → Export → Whole database) and imported (title bar → Import, the import window) as a `.emerald` file of the kind `vault`, named `….vault.emerald`. A raw backup of the automatic backup — the kind `raw`, also `….vault.emerald` — imports the same way: its database is read into this same content first (see [Raw backups](#raw-backups)). The code is `src/lib/dbBackup.ts` for the content and `src-tauri/src/emerald_file.rs` for the file; header, archive and protection are described in [The `.emerald` file](architecture/editing.md#the-emerald-file) and [Encrypted files](architecture/encryption.md#encrypted-files). The export menu protects the file with the vault key (`vaultKey`) unless the user picks an own password or none; with the vault key it opens with the password or recovery key the vault had at export, even after a later password change and on another machine.

**File format** — the manifest (`manifest.json` in the archive) is the vault's content (`VaultContent`) in the frame every `.emerald` manifest has; the pictures and icons it names are members of the archive (`images/{name}`, `icons/{name}`), not part of the JSON:

```json
{
  "format": "emerald",
  "version": 10,
  "kind": "vault",
  "exportedAt": "2026-04-18T...",
  "filters": { "categoryIds": null, "includeUncategorized": true, "includeTasks": true, "..." : "..." },
  "data": {
    "entries": [], "tags": [],
    "templates": [], "blocks": [],
    "tasks": [], "taskLinks": [],
    "categories": [], "views": [],
    "blockDefinitions": [], "vaultImages": [], "symbols": [],
    "languages": [], "lexiconEntries": []
  },
  "settings": { "version": 1, "appearance": { "…": "…" }, "trash": { "…": "…" }, "…": "…" }
}
```

**Settings.** `settings` is an optional field beside `data`, since it is independent of every date and type filter. Export writes the vault's current settings when `includeSettings` is ticked. Replace import applies them outright (`replaceSettings`); add-vault writes them into the new vault before switching to it, so it opens with the backup's fonts and sizes — the pictures of the rail's groups follow once their files are stored; Merge applies only the settings groups picked in the import dialog (`withSettingsGroups(current, incoming, groups, raw)` in `vaultSettings.ts`), and of those only the groups and fields the backup's file actually holds — a setting newer than the backup keeps its local value instead of arriving as a default — so merging a backup from elsewhere doesn't overwrite local settings nobody asked to change. A file without `settings` leaves the target's settings untouched. Reading them goes through `importableSettings()`, which discards any key the current build doesn't recognise.

**Converted.** `converted: true`, an optional field beside `data`, is written only by the [converter](architecture/converter.md) of 0.1.x data: with Categories ticked the import then also brings the file's trashed categories, on Replace or add-vault takes the file's emoji for a category it shares with the vault, and on Merge leaves out the converter's unused built-in and starter rows (see the category rule below). It needs no format bump: such a file never leaves the converter's own folder, and a build without the field would only leave the trashed old categories and the emoji out.

### Raw backups

The automatic backup writes the vault's files rather than its content (see [Raw backups](architecture/encryption.md#raw-backups) and [Automatic Backup](architecture/storage.md#automatic-backup)). Importing one unpacks its database beside the active vault (`emerald.db.raw`; with none open, in `{appDataDir}/raw-import/`), opened under the backup's own key; `prepareRawDatabase` refuses one without `schema_version` or from a newer app and otherwise runs `runMigrations` on the copy, which is thrown away afterwards; `collectVaultContent(db, FULL_BACKUP_OPTIONS, { settings })` reads it whole, with the backup's `settings.json` as its settings and its date as `exportedAt`. From there it is the content of any `.vault.emerald`: the same modes, the same checks, starter categories by id. The schema check writes a raw copy of an open vault (`VACUUM INTO`) and of a closed one and imports both with Replace and Merge.

### Format versions

The content is versioned by `EMERALD_FORMAT_VERSION` (`src/lib/emerald/manifest.ts`, mirrored as `FORMAT_VERSION` in `emerald_file.rs`), shared with the `.emerald` files of entries. Version 10: all entries in one `data.entries` array, without a type; categories with their start template (`template_id`); the [views](#views) in `data.views`, with their sections (entries sections with filters by category, tag and building-block value and a sort; collection sections with their chips), colour, `in_rail` and `is_start`; the blocks of the exported entries and of the templates as the rows of [blocks](#blocks) in `data.blocks` (without `row_id` and `text`; entries and templates carry no `content`); the rows of [images](#images) in `data.vaultImages`. The rows of entries, templates, tasks and pictures carry their tags as an array of ids in `tags`, in their order (the link tables do not travel as tables); pictures and [icons](#icons) — of the rows and of the block copies — are stored names, their files members of the archive.

Only this version is read. Rust checks the manifest's `format`, `version` and `kind` (header and manifest must agree) and that `data` is an object before a single picture is stored; `parseVaultManifest` checks the frame again. An older file — format 9 (views with one filter and a fixed "All entries"), format 8 (views still as `data.dashboards`) and before — is refused (`EMERALD_OLD_FORMAT`, `emeraldImport.oldVersion`); the version is one for every kind, so an automatic (raw) backup written before format 10 is refused the same way — the database inside it is at schema 107 or below, under the fresh start of 111, so it would be refused there too; one written at schema 108 to 110 passes the format check, and `runMigrations` then refuses its database as too old (`emeraldImport.oldVersion`). A newer one asks for an update (`EMERALD_NEWER`, `emeraldImport.newVersion`). A `.emeralddb` of 0.1.x, and an `.emerald` of 0.1.x that Rust refuses as old, go to the [converter](architecture/converter.md), which writes a current file for the import; nothing else is converted, and the vault stays as it was. `entryRowsForInsert` projects the file's rows onto the columns of `entries`, de-duplicating ids and numbers (a second holder of a number gets none and is numbered after the import, `numberUnnumbered`).

The version is bumped whenever an older build would otherwise import a file *wrongly* rather than fail: `insertRows` filters every row against `PRAGMA table_info` (to guard against crafted files), so an older build would silently drop a column it doesn't know. Dropping a column needs no bump: an older build fills a column the file lacks with its default (`NULL` for a nullable one) or refuses the row, so the file loses nothing. Nor did `task_links.incoming`: 0.2.0 is unreleased, a file without it reads as links of the task's own, and an earlier test build that drops it only turns the link of a task created in an entry round (or refuses the file, its vault unchanged, where such a task also links back).

### Export

`collectVaultContent(db, options)` builds the content and lists the stored names of the pictures and icons it names. `writeVaultFile(path, options, protection)` writes it as a `.vault.emerald` (`vaultManifestOf`, then `write_emerald_file`, which reads every picture from the vault itself, one at a time), and `exportDatabase()` adds the save dialog — in the vault's `export/` folder (`exportDefaultPath`), default name `emerald-backup-YYYY-MM-DD.vault.emerald` (`vaultFileName`) — and the `vaultKey` protection. A raw backup's import reads with `FULL_BACKUP_OPTIONS` (every category and the uncategorized entries, every other kind, the Trash and settings, no date range). A `category_id` whose category is missing from the categories list read in the same run is exported as `null`: deleting or merging a category runs over several statements, and a payload caught in between would be refused on import.

**Export filters (`BackupOptions`):** the entries by category — `categoryIds` (`null`: every category, also one created later) and `includeUncategorized` (entries without a category, and those whose category is in the trash), the `EntrySelection` shared with the import (`entrySelected`) — then one switch per kind, `KindSelection` (`includeTasks / Categories / Templates / Views / Blocks / Tags / Images / Lexicon`, listed in that order as `KINDS`), `dateFrom`, `dateTo`, `includeDeleted`, `includeSettings`. The export and import dialogs show them as cards (`KindCards`), counted by `vaultKindCounts` (export) and `previewOf` (import). What the chosen entries need of the other kinds — categories, tags, pictures — is worked out from their facts (`EntryFact`: category, tag ids, whether it shows a picture, date, trash) by `chosenFacts` and `entryNeeds` in `kindNeeds.ts`.

- Entries and tasks are date-filtered on `created_at`. Entries are one `SELECT`, narrowed by category afterwards.
- Each kind travels only when its switch is on. The "library" tables travel complete, trashed rows included and without a date filter: `categories` (with `includeCategories` — trashed categories too, or their exported content could not be restored; without it every entry's and task's `category_id` is `null`), `templates` with their blocks and, in the row as `tasks: [{ title }]`, their tasks (`includeTemplates`), `block_definitions` (`includeBlocks`), `images` and the picture files (`includeImages` — without it no picture file is in the archive at all, also none an entry names), `languages` and `lexicon_entries` (with `includeLexicon`; a word is nothing without its language).
- `symbols` travels complete in every backup, whatever is ticked; the import adds the ones missing by id (`INSERT OR IGNORE`); a merge therefore never removes one, while "Replace vault" empties the vault before and takes the file's set.
- `views` travel with `includeViews`, trashed ones only with `includeDeleted`, like the entries.
- `includeDeleted` applies to entries, tasks, views and `tags` — a trashed tag travels with the Trash, since the trashed entries carrying its id come along too.
- `task_links` is scoped to the exported task ids. A task row carries its tags as `tags` (ids) and its description; the pictures in the description travel as files.
- `blocks` is scoped to the exported entries and templates (`exportBlockRows`). `block_refs` and `links` do not travel: the import writes the one from the blocks and rebuilds the other (`rebuildLinks`). The pictures of the blocks are taken from the blocks themselves (`blockRefs`) plus every stored name anywhere in the row, so a picture that only stands in a block's JSON — a copy's image prefill — travels too, and a block `blockRefs` cannot fully read keeps its pictures.

ID lists for `IN (...)` clauses are bound as parameters, never concatenated into the SQL string. The ids are not necessarily app-generated — an import takes them verbatim from the file — and sqlx splits a statement on `;`, so concatenating them would let a crafted backup run arbitrary SQL during a later export.

### Import

**Opening the file** (the import window's `openImportFile`) asks for a secret only when no unlocked vault's key fits it. A `.vault.emerald` stays open in the window as a vault's content (`openedVaultFile`, which reads a raw backup's database first) and is imported through `useVaultImport`. Everything below runs on the manifest. The pictures and icons stay in the file until the import really starts; then `store_emerald_files` stores them — for add-vault into the new vault — and returns, per member, the name stored here. With Pictures unticked it is called with `images: false` and stores only the icons. `importDatabase` leaves the file open: whoever opened it closes it (`closeImportSource`), so after a cancelled password for a new vault it stays chosen.

**The import runs against a staging copy of the vault, never the vault itself** (`importViaStaging` in `src/lib/importStaging.ts`). `doReplace` and `doMerge` write over many separate statements, built from reads in between, which a transaction cannot wrap — `batch` covers only a prepared list (see [Foreign Keys](#foreign-keys)) — so they write into a copy:

1. Discard any copy a crashed import left behind — `discard_import_staging(vaultId)` in `vault.rs`, scoped to that vault's directory and the fixed filename `emerald.db.import` (`IMPORT_STAGING_FILE`, mirrored in `vaultManager.ts`).
2. `VACUUM INTO` that filename, next to `emerald.db`.
3. Open the copy as its own connection (`Database.load(vaultId, 'importStaging')`, keyed like the vault) and run `doReplace`/`doMerge` against it. The live vault is untouched, however far the import gets. The file brings its blocks as rows: after their owners, `insertImportedBlocks` writes the blocks of every owner the import actually inserted (an entry the category filter left out, or a template that already existed here, gets none), each through `remapBlock` (`lib/blocks/blockRemap.ts`: the pictures under the names they were stored under here, the tags the block gives onto the tags here — the same ID, else the tag of the same name, as `importTagsAndRemap` maps the rows' own — and on a merge every chip's `data-id` and every ID in the config and data JSON — a link prefill — onto the merged entry's new id) and `copyBlockStatements` (its position and `updated_at` kept, its [block_refs](#block_refs) written from it; positions that are not valid keys in ascending order are replaced by fresh ones in the file's order).
4. Swap the copy in with one multi-statement `execute()` on the vault's connection: `ATTACH DATABASE`, `BEGIN IMMEDIATE`, `PRAGMA defer_foreign_keys = ON` (the vault is briefly empty mid-swap), `DELETE FROM` every table in `TABLES` except `schema_version` (children first), `INSERT INTO … SELECT` with explicit columns (parents first), `COMMIT`, `DETACH DATABASE`. One `execute()` stays on one pooled connection, so this is a real transaction that survives a crash. If the string aborts after `BEGIN`, `resetDbCache()` closes the whole pool, which makes SQLite roll back and detach — the connection would otherwise sit in the pool with an open transaction and lock every later write.
5. Delete the staging copy, on success and on failure.

A failure in steps 1–4 leaves the vault exactly as it was. The database briefly exists twice on disk — worth knowing on a nearly-full disk. Images are written straight into the vault's `images/` (content-addressed, so a repeat write is a no-op); an aborted import leaves them unused until the *Unused images* cleanup finds them.

All three modes go through `importViaStaging`, and automatic editor saves are suspended for the whole import in all three: every mode ends in the swap, which would discard a save made between the copy and the swap.

**Import modes:**

| Mode | Behaviour |
|---|---|
| `replace` | First `back_up_before_replace` writes a raw backup of the vault as it is (`emerald-before-replace-…`, see [Automatic Backup](architecture/storage.md#automatic-backup)); if it fails, nothing happens. Then, on the staging copy, `emptyVault` deletes every row of every table but `schema_version` and seeds what a new vault starts with (`seedBuiltins`, `seedBuiltinTemplates`), and `fillVault` writes the chosen part of the file into it (`doReplace`). Settings unticked keep the vault's own. |
| `merge` | Every entry and task gets a fresh UUID (`generateId`), so a copy is an ordinary entry — a `.emerald` export of it reads back; cross-references are remapped. `entry_number` is offset past the highest existing one, since it is a stored, unique value and would otherwise collide. Views the vault already has stay as they are; missing ones are added. `categories` and `tags` are resolved against the vault's own, not copied. Nothing of a kind that is not ticked is written. |
| `add-vault` | Creates a new vault → `switchVault()` → `fillVault` against the fresh vault, on a staging copy too. |

The selection (`ImportTypeFilters`) is the same as the export's — the entries by category, the kinds, the settings — plus the settings groups for Merge. `applyTypeFilters` empties every kind that is not ticked before anything is written (blocks stay for the chosen entries, and for the templates with Templates); the file's `categories` stay in the data for matching. Both `doReplace` and `doMerge` finish with `sweepDanglingTaskLinks`.

**Task rows** are brought into the table's shape (`taskRowsOf`): every column, an id only once, a description that is no text as empty. On a merge the link chips in a description point at the copies (`rewriteInternalLinkIds`), as the entries' blocks do.

**Tasks of an earlier build** may carry a due date, a priority or a parent task, which have no column any more. `vaultContentOf` writes them into the description (`foldOldTasks` in `lib/oldTaskFields.ts`, shared with the [converter](architecture/converter.md#mapping-decisions)): "Due: …" and "Priority: …" as its first lines, the subtasks as a ticked list below it, their own due date and priority behind the title, their description under it, their tags and links with the task. `VaultContent.foldedTasks` names the task each former subtask is now in; links to it in texts, link fields and view conditions go there. A subtask stays a task, linked to its parent, where only one of the two is in the trash. A view's chips by due date or priority are dropped (`mapCollectionChips`).

**Reading the file** (`vaultContentOf`) clears the `category_id` of an entry whose category the file does not carry: the selection by category, the preview counts and the deletion of a replace then all agree, and no file can reach a category of this vault it does not name. An entry number outside 1 to 10⁹ is given afresh (`entryRowsForInsert`); view rows are read with `parseViewSections`. A replace or a new vault with Views ticked puts the file's live views in place of the fresh vault's four and keeps the file's start view (else its first live view); without them the four stay; a merge adds the views whose id and name (case-insensitive, live) the vault does not have yet, never as start view — so a vault always has exactly one.

**Before anything is written**, `assertPayloadReferencesResolve` checks that every category a payload references exists — in the file, or among the target vault's own categories (an import never deletes those; for entries only the file's count, see above). It rejects an unresolvable payload with a message that names the category; the staging copy is what protects the vault.

**Rows are inserted parents-first**; foreign keys are active during import. The order is hard-coded per import path (`doReplace` and `doMerge` each have their own) and does *not* follow `TABLES`.

**Categories are resolved, never deleted by a merge or an import of entries** — `resolveImportedCategories`. "Replace vault" and a new vault, which start from a fresh vault, take the file's categories as they are when Categories is ticked (`exact`): nothing is matched by name; a seeded built-in or starter, matched by id, takes the file's name, emoji, place and trash state (a built-in never goes to the trash); every other category, trashed ones included, is made under its own id and place; and a starter the fresh vault seeded but the file lacks (deleted for good there) is purged again (`dropSeededStartersNotIn`, only when the file carries categories). The rest of this paragraph is the merge and entries rule. A category matches a local one by id or by case-insensitive name (`categoryKey`). By id applies to built-ins and to starters (`STARTER_CATEGORY_IDS`): their id is the same in every vault while the name may be renamed or translated, and the seeded views name starters; a starter falls back to its name when another category of the file claims the local starter by that name, so two categories stay two. In either case a match is revived from the trash if the local row is trashed and the imported one active. Anything left over is inserted, with a new id if the payload's id is taken — when Categories is ticked (`createCategories`); then every live category of the file comes along, and a trashed one something chosen still names. Unticked, only the categories the chosen content names are matched (`resolveImportedCategories(…, { create: false })`) — live ones only, and none is changed: no category comes back from the trash, none gets a start template — and a row whose category finds no match here lands without one. `fillVault` puts the fresh vault's start templates back where its built-in templates were swapped for the file's and the file does not carry the category. The content arrays are then remapped onto the local ids. The import of a `.emerald` file of entries resolves its categories through the same function, from the `{id, name, icon, builtin}` each entry carries and the categories the blocks' settings name (`blockCategories`, both through `categoryRowsOf`). A category the file brings its start template for gets it once the templates are in (`applyStartTemplates`), unless it already has one; the views' category ids are remapped the same way (`importViews`), and one that points nowhere here drops out. A converted old vault (`converted`, see the [converter](architecture/converter.md#mapping-decisions)) brings every old category, the trashed ones too (with Categories ticked); on Replace or as a new vault a matched category takes the file's emoji; on Merge the seeded rows of the converter's new vault (built-ins, starters) come only where a converted entry or task is in them, and the vault's own emoji stay.

**Tags are resolved the same way, never deleted by an import itself** ("Replace vault" empties the vault before) — `importTagsAndRemap`, before anything else is written. A view's tag filter follows: a tag that exists neither in the file nor locally drops out of it, and a filter left with none shows nothing (as one whose categories are gone). A tag with a local tag's id is that tag; otherwise a case-insensitive name match (`tagNameKey`) maps it onto the local tag — a trashed local namesake is revived if the imported one is live, after its links are removed (`unlinkTags`; the same rule as typing the name, see [Tags](architecture/modules.md#tags)). Anything left over is inserted with its own id, name trimmed to 100 characters and colour validated; rows without a valid id (`isTagId`) or name are skipped. In entry, template, task and picture rows and in the views' tag filters, an id the file has no tag row for (Tags unticked) survives only if that tag exists locally. The links are written for the owners the import actually inserted (`insertTagLinks`): an entry, template, task or picture that already exists keeps its own tags.

**Block definitions are added, never replaced or deleted by an import itself** ("Replace vault" empties the vault before; unticked, none come back) — `insertBlockDefinitions`, `INSERT OR IGNORE` by id, keeping the file's id on a merge too, so a block arriving twice stays one. It runs on the staging copy after `emptyVault`, before `doReplace` writes anything and normalises every row to the full column set (ids must pass `isDefinitionId`), so a malformed array in a crafted file can neither abort a half-done replace nor slip a partial row past `insertRows`, which takes its column list from the first row. A definition that exists locally (even trashed) keeps its local version.

A definition's prefills and settings need their own remap, since nothing else touches `elements` JSON: `remapDefinitionRows(rows, pathMap, { link, category })` rewrites a link field's category filter onto the vault's categories (`remapDefinitionCategories`: settings only, a prefill's `defaultValue` stays) and, through `remapDefinitionDefaults`, rewrites an image default onto the image's local filename and a link default onto the imported entry — by the merge's new id in `doMerge`, by id-or-title (`resolveImportedTarget`, shared with the `.emerald` chip resolver) in replace and add-vault. A link default that resolves to nothing is dropped, so a fresh copy never starts with a chip into the void.

**Templates are added, never replaced or deleted by an import itself** ("Replace vault" empties the vault before; unticked, the fresh vault's start templates stand) — `insertTemplates`, `INSERT OR IGNORE` by id, in `doReplace` and after the merge's id remap in `doMerge`. A local template (including trashed) keeps its local version; new ones land at the end of the sort order. Their blocks go through `insertImportedBlocks`/`remapBlock` like an entry's, and only for templates that were actually inserted.

A fresh vault (add-vault, or a replace after `emptyVault`) seeds its own built-in templates (`core-journal`, `core-dreams`, `core-sigil`, `core-altar`, `core-ritual`, `core-bindrunes`, `core-deities`, `core-crystals`) before the import runs. If the file carries its own `templates` and Templates is ticked, `fillVault` deletes those seeded rows first, so the file's version of them — edited, deleted or otherwise — wins.

**The Lexicon is added, never replaced or deleted** — `insertLexicon`, `INSERT OR IGNORE` by id; a word is inserted only when its language exists in the target vault, since `lexicon_entries.language_id` is a real foreign key.

### Image references

Pictures are stored from the archive by `store_emerald_files` (through `images::store`, like a picture inserted by hand), which returns the filename in the importing vault; `doReplace(db, content, files)` and `doMerge(db, content, files)` take these maps (`ImportedFiles`). The name is a keyed hash of the content, so a picture the vault already holds keeps its file. The remap covers the columns of `IMAGE_FIELDS` in `schema.ts` (via `imageColumns(table)`), the inventory shared by the importer and `collectUsedImageFilenames`. It groups the columns by how they are rewritten:

Every column in it is markup whose `src` attributes name pictures (group `html`). The list has to be complete: `collectUsedImageFilenames` decides which file the cleanup may delete, so a missing column would be a reference nobody sees.

`IMAGE_FIELDS` lists `tasks.description` (group `html`). Icons are stored the same way into `icons/` (with `save_icon`'s rules: no SVG, nothing larger than an icon may be), and `remapIconColumns` points the icon columns of the file's rows at the names here; a value that is neither an emoji nor an icon the file brings is dropped, so the row falls back to its default. A block copy names its icon in its config beside its pictures; the blocks are remapped with one map for both (the same bytes have the same name in either folder). The blocks are not in `IMAGE_FIELDS`: on import they are remapped by `remapBlock`, and in the vault `collectUsedImageFilenames` reads the pictures of every block, of entries and templates, from [block_refs](#block_refs), and every image name in the rows of `blocks` as well. `block_definitions.elements` is scanned directly too. All of their images travel with a `.vault.emerald` export.

## Rules for Future Schema Changes

- **Change `schema.ts`, append a step to `MIGRATIONS` and raise `BASELINE_VERSION`.** All three, always. The DDL in `schema.ts` is what fresh vaults get; the step — a `version` above the current baseline, a `name` and an `up(db)` returning its statements — is what vaults created before get. `BASELINE_VERSION` must equal the last step's version — `runMigrations` refuses to start otherwise. Steps are never removed or rewritten once released; a vault below `FRESH_START_VERSION` stays refused.
- **Before a release, a new fresh start instead of a step.** While a version is unreleased (0.2.0 never was), a schema change may raise `FRESH_START_VERSION` together with `BASELINE_VERSION` instead of adding a step, and drop the unreleased steps below it: vaults made at the versions in between are then refused like any older one; the converter takes only 0.1.x data. Say so under [Opening a Vault](#opening-a-vault), and extend `check:schema` with the versions now refused.
- **Run `npm run check:schema`.** It checks the fresh vault against `schema.ts` (tables, stamp, foreign keys, indexes), that old and newer vaults are refused unchanged, and that the migration mechanism runs an injected step; extend it with a vault at the previous baseline brought up by the new step and compared with a fresh one.
- **Constants mirrored across languages must change together.** The check compares the image-extension list, vault file names and the `emerald-img` scheme name across `images.rs`, `schema.ts`, `vault.rs`, `vaultManager.ts` and `tauri.conf.json`. Changing one side alone fails `check:schema`, not the compiler.
- Prefer additive changes. A rename or a type change means rebuilding the table inside one multi-statement `execute()` or `batch` (see [Foreign Keys](#foreign-keys)).
- New boolean fields: `INTEGER NOT NULL DEFAULT 0` (or `1` where the safe default is true). New array fields: `TEXT NOT NULL DEFAULT '[]'`.
- New references: name them `<thing>_id`, store the id and never the name, declare the foreign key, and index the column.
- New image-backed fields: reuse the file pipeline through `src/lib/images.ts` (`saveImage` / `copyImageFile`), store the returned **filename**, and add the column to `IMAGE_FIELDS` (markup with `src` attributes goes into `html`; a column holding the bare name needs a group of its own there, handled by the import remap and the cleanup) in `schema.ts` so import and cleanup both see it. A new icon column goes through `saveIcon` (`src/lib/icons.ts`) and into `ICON_FIELDS` (and `ICON_DATA_KEYS` in `dbBackup.ts`). Do not store base64 in SQLite, and do not store a path.
- New tagged things get a link table like `entry_tags` (owner and `tag_id`, both CASCADE, with a `rowid`) and an entry in `TAG_LINKS` (`tagRefs.ts`), never a JSON list of ids.
- Never swallow errors in a migration step (`try { ALTER TABLE … } catch {}`) — steps must fail loudly.
- **`$N` placeholders must appear in ascending order in the SQL text.** SQLite treats `$N` as a *named* parameter and assigns bind indexes by order of first appearance, not by the digit — `SELECT $21, $23, $22` binds them as 1, 2, 3 (verified against the SQLite C API). `db.rs` binds the values array purely positionally, so a `$23` written before a `$22` silently swaps two values. Every query in this codebase works only because its placeholders ascend; reusing a placeholder (`WHERE id IN ($1, $3)`) is fine, skipping ahead is not.
- If a change alters the shape of exported rows or of a manifest so that an older build would import a file wrongly, bump `EMERALD_FORMAT_VERSION` in `src/lib/emerald/manifest.ts` and `FORMAT_VERSION` in `emerald_file.rs` together (see [Format versions](#format-versions)). Only the current version is read (`check_manifest`, `parseVaultManifest`, `parseManifest`): older files are refused, not lifted — only 0.1.x files go through the [converter](architecture/converter.md).
