# Templates

## Templates

A **template** (`templates` table, `store/templateStore.ts`) is a pre-filled entry: an optional title, a block stack (rows of `blocks` with `template_id` set, like an entry's) and tags.

Which template a new entry starts with is said by its category, not by the template: every category has at most one **start template** (`categories.template_id`), and the vault has one **default template** (setting `templates.defaultTemplateId`, `lib/vaultSettings.ts`) for entries without a category and categories without a start template of their own. `resolveStartTemplate` (`lib/blocks/templates.ts`) takes the category's, else the default — each only while it is active, so a template in the Trash counts as none and its categories fall back to the default meanwhile. Deleting a template for good clears it on its categories (`ON DELETE SET NULL`) and in the setting (`permanentlyDeleteTemplate`). All writes of `templateStore` run under one key (`serialKey('template', '*')`).

### Insertion is a copy

`instantiateTemplateBlocks` gives every block a fresh id (two insertions in one entry don't collide). Everything else comes as it is, a drawn or loaded sigil too (its charge names its parts by its own block's id, so the copy acts on its own parts). Nothing in the entry remembers the template, and changing a template never touches entries it already filled. The same holds one level down: a block copy in a template stays as it was when the block changes.

### Starting an entry

`createEntry` reads the start template of the entry's category from its row and starts from `startOfNewEntry(categoryTemplateId, blank)`, which resolves it with the vault's default and returns `{ title, content, tags, templateId }` via `templateStart`. Nothing applies with `blank` (imports and duplicates, which overwrite content anyway). The Sigils layout is no special case: `core-sigil` (`SIGIL_TEMPLATE_ID`) is a normal, editable, deletable template, seeded as the start template of the category Sigils (and likewise `core-altar`, `core-journal`, `core-dreams`, `core-ritual`, `core-bindrunes`, `core-deities` and `core-crystals` as those of Altars, Journal, Dream Journal, Ritual, Bindrunes, Deities and Crystals — what each holds is in [`database.md`](../database.md#templates)). `createItem` opens the new entry for editing, or for reading if the template's loaded sigil locks the whole entry.

`useTemplateNoticeStore` holds the "template applied" notice a new entry shows (Undo) — a store because the content stores set it and may not import a component. Undoing takes the template's title and tags back through `fieldsWithoutTemplate` (pure, no store reads); the view's start tag, passed as `keep`, stays.

Creation is the only moment a start template applies by itself. Changing an entry's category never touches its content.

### Manual insertion

`TemplateInsertion` (blocks sidebar) opens `TemplatePickerModal` (name search over all templates). The blocks go below the content; an empty stack is replaced.

`store/templateApply.ts` is the seam between the block stack (which inserts the blocks itself, `BlockStackApi.applyTemplate`) and the rest: the stack flushes the editor's pending saves first, so a title typed a moment ago isn't clobbered, then title and tags go through the entry's store (`fieldsWithTemplate`: the template's title if the entry has none of its own, its tags added).

`useSaveAsTemplateAction` is the reverse: "Save as template" creates a template from an entry's current (live, if being edited) content and opens it.

### The view and the template page

`TemplatesView` is a collection (`CollectionList`) of active templates under a collapsible `CollapsibleGroupHeader`, filtered by tag, with view and sort in `uiStore.collectionPrefs.templates` (per vault — see [Tabs and Workspace State](navigation.md#tabs-and-workspace-state)). A row shows icon, name and, while a draft is open, the `UnsavedDot`; clicking opens `{ type: 'templates', id }`.

`TemplateEditor` renders that page on `LibraryPageFrame`, the shell it shares with `BlockDefinitionEditor` and the view's page (back link and editing buttons in the row above, a `PageHead` with the icon, the name and what the page assigns, a floating properties window that only shows). Like an entry, the page shows nothing while the draft is untouched and the `UnsavedDot` beside Done and on its tab once it has changes. Its draft lifecycle is `useDraftPage`:

- The draft lives in a `DraftStore<T>` (`createDraftStore<T>()` in `store/draftStore.ts`, behind `useBlockDraftStore` and `useTemplateDraftStore`), so edits survive `MainArea` unmounting the view on a module switch.
- "Done" writes only the fields that changed since the page opened (names compared trimmed), so a tag renamed meanwhile isn't overwritten.

Templates have no description; the picker matches the name only. `useShrunkIcon` stores an image icon as a 128px file in `icons/` (last write wins) and is shared with the other pages.

The head holds the values the page edits: the icon, the name, the categories it is assigned to ("Assigned:" and a box with × per category, then a "+ Category" menu — `TemplateCategoriesHead`), and the tags inline with "+ Tag". The properties window shows the same values and adds the links the template's content holds (`LinkedEntriesSection`) and its building blocks, but has no field.

### Start and default template in the interface

A category's start template is chosen in three places, all writing `categories.template_id` through `categoryStore`, so each shows the others' changes at once:

- its dialog under Categories (`CategoryEditModal`: "Default template" or a template), saved on Save; the built-in categories have only the template to change there;
- `CategoryStartTemplatesSection` below the default template in `TemplatesView`: a `TemplateSelect` per category (`setStartTemplate`), applied at once, shown while there are templates and categories, with a note naming the categories on the default template, or starting empty while none is set;
- "Assigned" on a template's page (`TemplateCategoriesHead`, listed again in the window by `TemplateCategoriesSection`): shows the live state with the page's own changes on top; the menu offers the categories not yet assigned and names the template another one currently starts with ("Now: …"); the changes are part of the page's draft (`TemplateDraft.categories`, `{ add, remove }`), so a change made elsewhere meanwhile shows too, and Done writes only what was toggled (`setTemplateCategories`, one transaction) — an unticked category is only cleared while it still starts with this template, and a category in the Trash is never touched.

A start template in the Trash stays stored unless another one is picked, so it comes back with its category. The default template is a `TemplateSelect` below the template list (`DefaultTemplateSection`, a `ListSection`), shown while there are templates, and applies at once. `TemplateSelect` shows a template in the Trash as none, the rule `resolveStartTemplate` applies.
